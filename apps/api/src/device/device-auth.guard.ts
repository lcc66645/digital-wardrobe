import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Device } from '@prisma/client';
import type { Request } from 'express';
import { DeviceService } from './device.service';

/** 挂载在 request 上的已鉴权设备 */
export interface RequestWithDevice extends Request {
  device: Device;
}

/**
 * 设备端鉴权守卫
 *
 * 设备侧接口不走用户 JWT，改用设备凭证：请求头
 * - X-Device-SN：硬件序列号
 * - X-Device-Token：绑定后由 POST devices/:id/credentials 签发的凭证
 *
 * 这样设备端上报（电量、固件版本、升级进度）不再依赖用户 token，
 * 避免用户侧可伪造任意自己设备的升级状态，也让设备在用户未登录时仍可上报。
 */
@Injectable()
export class DeviceAuthGuard implements CanActivate {
  constructor(private readonly deviceService: DeviceService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithDevice>();
    const sn = request.headers['x-device-sn'];
    const token = request.headers['x-device-token'];

    if (typeof sn !== 'string' || typeof token !== 'string' || !sn || !token) {
      throw new UnauthorizedException(
        '缺少设备凭证，请携带 X-Device-SN 与 X-Device-Token 请求头',
      );
    }

    // 校验失败统一 401，不区分 SN 不存在与凭证不匹配
    request.device = await this.deviceService.verifyDeviceCredentials(sn, token);
    return true;
  }
}
