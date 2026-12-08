import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Device } from '@prisma/client';
import type { RequestWithDevice } from './device-auth.guard';

/** 取当前请求已通过设备凭证鉴权的设备（需配合 DeviceAuthGuard 使用） */
export const CurrentDevice = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Device => {
    const request = ctx.switchToHttp().getRequest<RequestWithDevice>();
    return request.device;
  },
);
