import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  DeviceUpgradeCheckVo,
  DeviceUpgradeTask,
  FirmwareRelease,
} from '@dw/shared';
import {
  DeviceUpgradeStatus,
  UPGRADE_IN_PROGRESS_STATUSES,
} from '@dw/shared';
import type {
  Device,
  DeviceUpgradeTask as DeviceUpgradeTaskRow,
  FirmwareRelease as FirmwareReleaseRow,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { parseArray } from '../common/utils/json-field.util';
import { ReportUpgradeProgressDto } from './dto/report-upgrade-progress.dto';
import { StartUpgradeDto } from './dto/start-upgrade.dto';
import { compareVersion } from './utils/version.util';

/**
 * 设备 OTA 固件升级服务
 *
 * 链路：App 检查更新 → 发起升级（生成任务）→ 设备端分阶段回调进度 → 成功写回固件版本
 * 设计要点：
 * - 仅已发布（isPublished）版本对用户侧可见，避免未就绪固件被下发
 * - 升级进行中禁止重复发起，避免设备端并发刷写
 * - 进度上报以任务为载体，失败原因留痕便于排查
 */
@Injectable()
export class DeviceUpgradeService {
  constructor(private readonly prisma: PrismaService) {}

  /** 查询设备可升级版本：取已发布版本中高于当前固件的最新一版 */
  async checkUpgrade(
    userId: string,
    deviceId: string,
  ): Promise<DeviceUpgradeCheckVo> {
    const device = await this.requireOwned(userId, deviceId);
    const release = await this.findUpgradableRelease(device);

    return {
      deviceId: device.id,
      currentVersion: device.firmwareVersion,
      hasUpgrade: release !== null,
      release: release ? this.toReleaseVo(release) : null,
      upgradeStatus: device.upgradeStatus as DeviceUpgradeStatus,
      upgradeProgress: device.upgradeProgress,
      isForced: release?.isForced ?? false,
      upgradeError: device.upgradeError,
    };
  }

  /**
   * 发起升级
   * - 设备离线时拒绝：离线设备无法接收指令
   * - 升级进行中拒绝重复发起
   * - 无可升级版本返回 400
   */
  async startUpgrade(
    userId: string,
    deviceId: string,
    dto: StartUpgradeDto,
  ): Promise<DeviceUpgradeTask> {
    const device = await this.requireOwned(userId, deviceId);

    if (device.onlineStatus !== 'ONLINE') {
      throw new BadRequestException('设备当前离线，无法发起升级');
    }
    if (this.isInProgress(device.upgradeStatus as DeviceUpgradeStatus)) {
      throw new ConflictException('设备正在升级中，请勿重复发起');
    }

    const release = await this.findUpgradableRelease(device);
    if (!release) {
      throw new BadRequestException('当前已是最新固件版本，无需升级');
    }
    // 强制升级版本不允许用户主动放弃
    if (release.isForced && dto.acceptForced === false) {
      throw new BadRequestException('该版本为强制升级，无法跳过');
    }

    const now = new Date();
    // 事务保证任务记录与设备状态一致
    const [, task] = await this.prisma.$transaction([
      this.prisma.device.update({
        where: { id: device.id },
        data: {
          upgradeStatus: DeviceUpgradeStatus.PENDING,
          targetFirmwareVersion: release.version,
          upgradeProgress: 0,
          upgradeError: null,
          upgradeUpdatedAt: now,
        },
      }),
      this.prisma.deviceUpgradeTask.create({
        data: {
          deviceId: device.id,
          releaseId: release.id,
          fromVersion: device.firmwareVersion,
          toVersion: release.version,
          status: DeviceUpgradeStatus.PENDING,
          progress: 0,
        },
      }),
    ]);

    return this.toTaskVo(task);
  }

  /**
   * 设备端上报升级进度
   * 以设备最近一条未结束任务为准；无进行中任务时拒绝，避免脏数据
   * status=SUCCESS 时同步写回固件版本，使设备回到 IDLE 之外的终态
   */
  async reportProgress(
    userId: string,
    deviceId: string,
    dto: ReportUpgradeProgressDto,
  ): Promise<DeviceUpgradeTask> {
    const device = await this.requireOwned(userId, deviceId);

    const task = await this.prisma.deviceUpgradeTask.findFirst({
      where: { deviceId: device.id, finishedAt: null },
      orderBy: { startedAt: 'desc' },
    });
    if (!task) {
      throw new NotFoundException('设备没有进行中的升级任务');
    }

    const isSuccess = dto.status === DeviceUpgradeStatus.SUCCESS;
    const isFailed = dto.status === DeviceUpgradeStatus.FAILED;
    const isTerminal = isSuccess || isFailed;
    // 进度：成功固定 100，失败沿用上报值或保留原值，其余取上报值
    const progress = isSuccess
      ? 100
      : dto.progress ?? task.progress;
    const now = new Date();

    const [, updatedTask] = await this.prisma.$transaction([
      this.prisma.device.update({
        where: { id: device.id },
        data: {
          upgradeStatus: dto.status,
          upgradeProgress: progress,
          upgradeError: isFailed ? (dto.errorMessage ?? '升级失败') : null,
          upgradeUpdatedAt: now,
          // 升级成功才写回固件版本，避免失败时污染当前版本
          ...(isSuccess
            ? {
                firmwareVersion: dto.firmwareVersion ?? task.toVersion,
                lastOnlineAt: now,
              }
            : {}),
        },
      }),
      this.prisma.deviceUpgradeTask.update({
        where: { id: task.id },
        data: {
          status: dto.status,
          progress,
          errorMessage: isFailed ? (dto.errorMessage ?? '升级失败') : null,
          ...(isTerminal ? { finishedAt: now } : {}),
        },
      }),
    ]);

    return this.toTaskVo(updatedTask);
  }

  /** 设备的升级任务历史，按开始时间倒序 */
  async listTasks(
    userId: string,
    deviceId: string,
  ): Promise<DeviceUpgradeTask[]> {
    const device = await this.requireOwned(userId, deviceId);
    const rows = await this.prisma.deviceUpgradeTask.findMany({
      where: { deviceId: device.id },
      orderBy: { startedAt: 'desc' },
      take: 20,
    });
    return rows.map((t) => this.toTaskVo(t));
  }

  // ---------------- 内部工具 ----------------

  /** 校验设备存在且归当前用户所有，否则 404（不向非属主暴露设备是否存在） */
  private async requireOwned(userId: string, id: string): Promise<Device> {
    const device = await this.prisma.device.findFirst({
      where: { id, userId },
    });
    if (!device) {
      throw new NotFoundException('设备不存在或未绑定到当前账号');
    }
    return device;
  }

  /** 状态是否处于升级进行中 */
  private isInProgress(status: DeviceUpgradeStatus): boolean {
    return UPGRADE_IN_PROGRESS_STATUSES.includes(status);
  }

  /**
   * 查找可升级的已发布版本
   * 设备固件版本为空（从未上报）时视为可升级到最新发布版
   */
  private async findUpgradableRelease(
    device: Device,
  ): Promise<FirmwareReleaseRow | null> {
    const releases = await this.prisma.firmwareRelease.findMany({
      where: { isPublished: true },
      orderBy: { releasedAt: 'desc' },
    });
    if (releases.length === 0) return null;

    // 设备未上报过版本：直接给出最新发布版
    if (!device.firmwareVersion) return releases[0];

    // 已发布版本中高于当前固件的最高版本
    const newer = releases.filter(
      (r) => compareVersion(r.version, device.firmwareVersion as string) > 0,
    );
    if (newer.length === 0) return null;

    return newer.reduce((max, r) =>
      compareVersion(r.version, max.version) > 0 ? r : max,
    );
  }

  /** Prisma 行转对外视图：changelog 解析为数组 */
  private toReleaseVo(r: FirmwareReleaseRow): FirmwareRelease {
    return {
      ...r,
      changelog: parseArray<string>(r.changelog),
    };
  }

  /** Prisma 行转对外视图：SQLite 以字符串存枚举，统一断言为枚举类型 */
  private toTaskVo(t: DeviceUpgradeTaskRow): DeviceUpgradeTask {
    return {
      ...t,
      status: t.status as DeviceUpgradeStatus,
    };
  }
}
