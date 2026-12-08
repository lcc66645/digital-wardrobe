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
  isUpgradeTransitionAllowed,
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
import { compareVersion, isValidVersion } from './utils/version.util';

/** 升级任务默认超时阈值（分钟）：超过该时长未收到设备上报即判定失败并回收 */
const DEFAULT_UPGRADE_TIMEOUT_MINUTES = 30;

/** 读取升级超时阈值，环境变量非法时回退默认值，避免配置错误导致回收失效或立即误杀 */
function resolveUpgradeTimeoutMinutes(): number {
  const raw = process.env.UPGRADE_TIMEOUT_MINUTES;
  if (!raw) return DEFAULT_UPGRADE_TIMEOUT_MINUTES;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_UPGRADE_TIMEOUT_MINUTES;
  }
  return parsed;
}

/**
 * 设备 OTA 固件升级服务
 *
 * 链路：App 检查更新 → 发起升级（生成任务）→ 设备端分阶段回调进度 → 成功写回固件版本
 * 设计要点：
 * - 仅已发布（isPublished）版本对用户侧可见，避免未就绪固件被下发
 * - 升级进行中禁止重复发起，避免设备端并发刷写
 * - 进度上报以任务为载体，失败原因留痕便于排查
 * - 进度上报受状态机约束，设备不可把进行中的任务改回空闲
 * - 长期无上报的任务按超时阈值自动回收，避免设备永久卡在「升级中」无法再次发起
 */
@Injectable()
export class DeviceUpgradeService {
  constructor(private readonly prisma: PrismaService) {}

  /** 查询设备可升级版本：取已发布版本中高于当前固件的最新一版 */
  async checkUpgrade(
    userId: string,
    deviceId: string,
  ): Promise<DeviceUpgradeCheckVo> {
    await this.reapStaleTasks();
    const device = await this.requireOwned(userId, deviceId);
    return this.checkUpgradeForDevice(device);
  }

  /** 设备侧检查升级（已通过设备凭证鉴权） */
  async checkUpgradeForDevice(device: Device): Promise<DeviceUpgradeCheckVo> {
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
    // 先回收超时任务，否则失联设备会永久卡在「升级中」，本接口将一直返回 409
    await this.reapStaleTasks();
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

  /** 设备端上报升级进度（用户侧代报，校验归属） */
  async reportProgress(
    userId: string,
    deviceId: string,
    dto: ReportUpgradeProgressDto,
  ): Promise<DeviceUpgradeTask> {
    await this.reapStaleTasks();
    const device = await this.requireOwned(userId, deviceId);
    return this.reportProgressForDevice(device, dto);
  }

  /**
   * 设备端上报升级进度（设备侧，已通过设备凭证鉴权）
   * 以设备最近一条未结束任务为准；无进行中任务时拒绝，避免脏数据
   * status=SUCCESS 时同步写回固件版本
   */
  async reportProgressForDevice(
    device: Device,
    dto: ReportUpgradeProgressDto,
  ): Promise<DeviceUpgradeTask> {
    // 失败原因只允许与 FAILED 一起上报，避免脏数据被静默丢弃
    if (dto.errorMessage !== undefined && dto.status !== DeviceUpgradeStatus.FAILED) {
      throw new BadRequestException('仅升级失败时可上报失败原因');
    }

    const task = await this.prisma.deviceUpgradeTask.findFirst({
      where: { deviceId: device.id, finishedAt: null },
      orderBy: { startedAt: 'desc' },
    });
    if (!task) {
      throw new NotFoundException('设备没有进行中的升级任务');
    }

    // 状态机校验：拒绝 IDLE/PENDING 上报与非法回退，防止绕过重复发起保护
    const from = task.status as DeviceUpgradeStatus;
    if (!isUpgradeTransitionAllowed(from, dto.status)) {
      throw new ConflictException(
        `升级状态不允许从 ${from} 变更为 ${dto.status}`,
      );
    }

    const isSuccess = dto.status === DeviceUpgradeStatus.SUCCESS;
    const isFailed = dto.status === DeviceUpgradeStatus.FAILED;
    const isTerminal = isSuccess || isFailed;
    // 升级成功时设备上报的固件版本必须与升级目标一致（按语义化版本比较，容忍 v 前缀与预发布后缀），
    // 否则会把任意版本写回设备当前版本，污染后续升级判定
    if (
      isSuccess &&
      dto.firmwareVersion !== undefined &&
      compareVersion(dto.firmwareVersion, task.toVersion) !== 0
    ) {
      throw new BadRequestException(
        `上报的固件版本 ${dto.firmwareVersion} 与升级目标 ${task.toVersion} 不一致`,
      );
    }
    // 进度：成功固定 100，失败沿用上报值或保留原值，其余取上报值
    const progress = isSuccess ? 100 : (dto.progress ?? task.progress);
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
    await this.reapStaleTasks();
    const device = await this.requireOwned(userId, deviceId);
    return this.listTasksForDevice(device);
  }

  /** 设备侧查询自己的升级任务历史 */
  async listTasksForDevice(device: Device): Promise<DeviceUpgradeTask[]> {
    const rows = await this.prisma.deviceUpgradeTask.findMany({
      where: { deviceId: device.id },
      orderBy: { startedAt: 'desc' },
      take: 20,
    });
    return rows.map((t) => this.toTaskVo(t));
  }

  // ---------------- 超时回收 ----------------

  /**
   * 回收超时未上报的升级任务
   *
   * 设备发起升级后若断电/失联，任务会永久停留在 PENDING/DOWNLOADING/INSTALLING，
   * 设备 upgradeStatus 也随之卡在进行中，导致用户后续再也无法发起升级。
   * 本方法把这些任务统一置为 FAILED 并写入结束时间，设备状态同步置失败，
   * 使用户可以重新发起。
   *
   * 采用惰性触发（读写升级相关接口前调用）+ 管理端手动触发，不引入定时任务依赖。
   *
   * @returns 本次回收的任务条数
   */
  async reapStaleTasks(now: Date = new Date()): Promise<number> {
    const minutes = resolveUpgradeTimeoutMinutes();
    const cutoff = new Date(now.getTime() - minutes * 60 * 1000);

    const stale = await this.prisma.deviceUpgradeTask.findMany({
      where: { finishedAt: null, startedAt: { lt: cutoff } },
      select: { id: true, deviceId: true },
    });
    if (stale.length === 0) return 0;

    const taskIds = stale.map((t) => t.id);
    const deviceIds = [...new Set(stale.map((t) => t.deviceId))];
    const reason = `升级超时未上报（超过 ${minutes} 分钟），已自动回收`;

    await this.prisma.$transaction([
      this.prisma.deviceUpgradeTask.updateMany({
        where: { id: { in: taskIds } },
        data: {
          status: DeviceUpgradeStatus.FAILED,
          errorMessage: reason,
          finishedAt: now,
        },
      }),
      // 仅同步仍处于进行中的设备，避免覆盖已完成或已被后续任务接管的设备状态
      this.prisma.device.updateMany({
        where: {
          id: { in: deviceIds },
          upgradeStatus: { in: [...UPGRADE_IN_PROGRESS_STATUSES] },
        },
        data: {
          upgradeStatus: DeviceUpgradeStatus.FAILED,
          upgradeError: reason,
          upgradeUpdatedAt: now,
        },
      }),
    ]);

    return stale.length;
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
   * 设备固件版本为空（从未上报）或版本号无法解析（历史脏数据）时，均视为可升级到最新发布版，
   * 避免脏版本号把设备永久锁在「无可升级版本」
   */
  private async findUpgradableRelease(
    device: Device,
  ): Promise<FirmwareReleaseRow | null> {
    const releases = await this.prisma.firmwareRelease.findMany({
      where: { isPublished: true },
      orderBy: { releasedAt: 'desc' },
    });
    if (releases.length === 0) return null;

    // 设备未上报过版本，或历史版本号无法解析：直接给出最新发布版
    if (
      !device.firmwareVersion ||
      !isValidVersion(device.firmwareVersion)
    ) {
      return releases[0];
    }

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
