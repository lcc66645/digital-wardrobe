import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  Device as DeviceVo,
  DeviceCredentialVo,
  DeviceOnlineStatus,
} from '@dw/shared';
import {
  DeviceOnlineStatus as OnlineStatus,
  DeviceUpgradeStatus,
  UPGRADE_IN_PROGRESS_STATUSES,
} from '@dw/shared';
import type { Device } from '@prisma/client';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { BindDeviceDto } from './dto/bind-device.dto';
import { ReportDeviceDto } from './dto/report-device.dto';
import {
  isDeviceTokenExpired,
  resolveTokenTtlDays,
  tokenExpiresAt,
} from './utils/token-ttl.util';

/** 设备端凭证字节数：32 字节随机数，hex 编码后为 64 字符 */
const DEVICE_TOKEN_BYTES = 32;

/** 解绑时终止进行中升级任务的原因，同时写入任务与设备状态，便于排查 */
export const DEVICE_RELEASE_REASON = '设备已解绑，升级任务已自动终止';

@Injectable()
export class DeviceService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 绑定设备（幂等）：
   * - SN 不存在：首次配对即激活，创建并绑定当前用户；
   * - SN 已存在且空闲：绑定当前用户；
   * - 已绑定当前用户：幂等返回；
   * - 已被其他用户绑定：409 冲突。
   */
  async bind(userId: string, dto: BindDeviceDto): Promise<DeviceVo> {
    const sn = dto.sn.trim();
    const existing = await this.prisma.device.findUnique({ where: { sn } });

    if (!existing) {
      const created = await this.prisma.device.create({
        data: {
          sn,
          userId,
          onlineStatus: OnlineStatus.ONLINE,
          lastOnlineAt: new Date(),
        },
      });
      return this.toVo(created);
    }

    if (existing.userId === userId) {
      return this.toVo(existing);
    }
    if (existing.userId !== null) {
      throw new ConflictException('该设备已被其他账号绑定');
    }

    const bound = await this.prisma.device.update({
      where: { id: existing.id },
      data: {
        userId,
        onlineStatus: OnlineStatus.ONLINE,
        lastOnlineAt: new Date(),
        // 空闲设备可能残留历史凭证（老数据或异常解绑路径），新属主绑定时必须作废，
        // 由新属主重新签发，避免上一任持有者的凭证继续可用
        deviceToken: null,
        deviceTokenIssuedAt: null,
        deviceTokenExpiresAt: null,
      },
    });
    return this.toVo(bound);
  }

  /** 解绑设备：仅能解绑自己名下设备 */
  async unbind(userId: string, id: string): Promise<DeviceVo> {
    const device = await this.requireOwned(userId, id);
    return this.toVo(await this.releaseDevice(device));
  }

  /**
   * 解绑收尾（用户解绑与管理端强制解绑共用）
   *
   * 除置空 userId、置为离线外，还必须做两件事，否则会留下安全与状态隐患：
   * 1. 清空设备凭证：凭证长期有效且不随绑定关系失效，若保留，设备转手或丢失后
   *    旧持有者仍可凭 X-Device-SN + X-Device-Token 上报状态、拉取固件包地址、
   *    改写升级进度，直接污染新属主的设备数据。
   * 2. 终止进行中的升级任务：否则任务永久停留在未结束状态，新属主绑定后
   *    发起升级会一直 409，只能等超时回收（默认 30 分钟）。
   */
  async releaseDevice(device: Device): Promise<Device> {
    const now = new Date();
    const inProgress = UPGRADE_IN_PROGRESS_STATUSES.includes(
      device.upgradeStatus as DeviceUpgradeStatus,
    );

    const [updated] = await this.prisma.$transaction([
      this.prisma.device.update({
        where: { id: device.id },
        data: {
          userId: null,
          onlineStatus: OnlineStatus.OFFLINE,
          deviceToken: null,
          deviceTokenIssuedAt: null,
          deviceTokenExpiresAt: null,
          // 仅在进行中时改写升级状态，保留 SUCCESS/FAILED 等历史结果供排查
          ...(inProgress
            ? {
                upgradeStatus: DeviceUpgradeStatus.FAILED,
                upgradeError: DEVICE_RELEASE_REASON,
                upgradeUpdatedAt: now,
              }
            : {}),
        },
      }),
      this.prisma.deviceUpgradeTask.updateMany({
        where: { deviceId: device.id, finishedAt: null },
        data: {
          status: DeviceUpgradeStatus.FAILED,
          errorMessage: DEVICE_RELEASE_REASON,
          finishedAt: now,
        },
      }),
    ]);

    return updated;
  }

  /** 当前用户绑定的全部设备，按最后在线时间倒序 */
  async listMine(userId: string): Promise<DeviceVo[]> {
    const rows = await this.prisma.device.findMany({
      where: { userId },
      orderBy: [{ lastOnlineAt: 'desc' }, { sn: 'asc' }],
    });
    return rows.map((d) => this.toVo(d));
  }

  /** 设备详情（校验归属） */
  async detail(userId: string, id: string): Promise<DeviceVo> {
    return this.toVo(await this.requireOwned(userId, id));
  }

  /** 设备状态上报（用户侧代报，校验归属） */
  async report(
    userId: string,
    id: string,
    dto: ReportDeviceDto,
  ): Promise<DeviceVo> {
    const device = await this.requireOwned(userId, id);
    return this.reportForDevice(device, dto);
  }

  /**
   * 设备状态上报（设备侧，已通过凭证鉴权）
   * 仅更新传入字段，同时刷新最后在线时间；返回视图不含设备凭证
   */
  async reportForDevice(
    device: Device,
    dto: ReportDeviceDto,
  ): Promise<DeviceVo> {
    const updated = await this.prisma.device.update({
      where: { id: device.id },
      data: {
        ...(dto.battery !== undefined ? { battery: dto.battery } : {}),
        ...(dto.firmwareVersion !== undefined
          ? { firmwareVersion: dto.firmwareVersion }
          : {}),
        ...(dto.onlineStatus !== undefined
          ? { onlineStatus: dto.onlineStatus }
          : {}),
        lastOnlineAt: new Date(),
      },
    });
    return this.toVo(updated);
  }

  // ---------------- 设备端凭证 ----------------

  /**
   * 签发/轮换设备端上报凭证
   * - 凭证为 32 字节随机数的 hex 编码，明文仅本次返回，服务端不做二次可逆存储
   * - 重复调用即轮换，旧凭证立即失效（设备端需同步更新，否则上报被拒）
   * - 凭证带有效期（默认 90 天，环境变量 DEVICE_TOKEN_TTL_DAYS 覆盖），到期后需重新签发
   */
  async issueDeviceToken(
    userId: string,
    id: string,
  ): Promise<DeviceCredentialVo> {
    const device = await this.requireOwned(userId, id);
    const deviceToken = randomBytes(DEVICE_TOKEN_BYTES).toString('hex');
    const issuedAt = new Date();
    const expiresAt = tokenExpiresAt(
      resolveTokenTtlDays(process.env.DEVICE_TOKEN_TTL_DAYS),
      issuedAt,
    );

    await this.prisma.device.update({
      where: { id: device.id },
      data: {
        deviceToken,
        deviceTokenIssuedAt: issuedAt,
        deviceTokenExpiresAt: expiresAt,
      },
    });

    return {
      deviceId: device.id,
      sn: device.sn,
      deviceToken,
      issuedAt,
      expiresAt,
    };
  }

  /**
   * 吊销设备端凭证（幂等）
   *
   * 设备丢失或疑似泄露时，属主可主动吊销；吊销后设备端上报一律 401，
   * 需重新签发。已无凭证时直接返回当前设备视图，不报错。
   */
  async revokeDeviceToken(userId: string, id: string): Promise<DeviceVo> {
    const device = await this.requireOwned(userId, id);
    if (!device.deviceToken) {
      return this.toVo(device);
    }
    const updated = await this.prisma.device.update({
      where: { id: device.id },
      data: {
        deviceToken: null,
        deviceTokenIssuedAt: null,
        deviceTokenExpiresAt: null,
      },
    });
    return this.toVo(updated);
  }

  /**
   * 校验设备端凭证（SN + token）
   * 校验失败统一返回 401，不区分「SN 不存在」「凭证不匹配」与「凭证已过期」，
   * 避免枚举设备 SN 与探测凭证状态。
   * 使用 timingSafeEqual 做定长比较，避免按字节比较带来的时序侧信道。
   * 未绑定设备一律拒绝：即使库中残留历史凭证（老数据），也不允许无主设备上报。
   */
  async verifyDeviceCredentials(sn: string, token: string): Promise<Device> {
    const device = await this.prisma.device.findUnique({
      where: { sn: sn.trim() },
    });
    if (!device || !device.deviceToken || device.userId === null) {
      throw new UnauthorizedException('设备凭证无效');
    }

    // 过期凭证与错误凭证同样返回 401，不向设备端暴露「已过期」细节
    if (isDeviceTokenExpired(device.deviceTokenExpiresAt, new Date())) {
      throw new UnauthorizedException('设备凭证无效');
    }

    const expected = Buffer.from(device.deviceToken, 'utf8');
    const provided = Buffer.from(token, 'utf8');
    // 长度不同直接失败：timingSafeEqual 要求两段长度一致
    if (
      expected.length !== provided.length ||
      !timingSafeEqual(expected, provided)
    ) {
      throw new UnauthorizedException('设备凭证无效');
    }
    return device;
  }

  // ---------------- 内部工具 ----------------

  /** 校验设备存在且归当前用户所有，否则 404（不暴露设备是否存在给非属主） */
  private async requireOwned(userId: string, id: string): Promise<Device> {
    const device = await this.prisma.device.findFirst({
      where: { id, userId },
    });
    if (!device) {
      throw new NotFoundException('设备不存在或未绑定到当前账号');
    }
    return device;
  }

  /**
   * Prisma 实体转对外视图
   * - SQLite 以字符串存枚举，统一断言为枚举类型
   * - 显式剔除 deviceToken / deviceTokenIssuedAt，凭证不得随设备视图外泄
   */
  private toVo(d: Device): DeviceVo {
    return {
      id: d.id,
      sn: d.sn,
      userId: d.userId,
      firmwareVersion: d.firmwareVersion,
      battery: d.battery,
      onlineStatus: d.onlineStatus as DeviceOnlineStatus,
      lastOnlineAt: d.lastOnlineAt,
      upgradeStatus: d.upgradeStatus as DeviceUpgradeStatus,
      targetFirmwareVersion: d.targetFirmwareVersion,
      upgradeProgress: d.upgradeProgress,
      upgradeError: d.upgradeError,
      upgradeUpdatedAt: d.upgradeUpdatedAt,
    };
  }
}
