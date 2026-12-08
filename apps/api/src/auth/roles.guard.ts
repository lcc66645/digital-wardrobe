import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@dw/shared';
import { ROLES_KEY } from './roles.decorator';
import type { RequestUser } from './jwt.strategy';

/**
 * 角色鉴权守卫：必须与 JwtAuthGuard 同时使用（JwtAuthGuard 在前）
 *
 * - 路由未声明 @Roles 时不做限制，避免误伤普通接口
 * - 已登录但角色不匹配返回 403
 * - 未登录返回 401（正常情况下 JwtAuthGuard 已拦截，此处为兜底）
 *
 * 角色取自数据库（JwtStrategy.validate 每次请求回查），管理员被降权后
 * 旧 token 立即失效，无需等待 token 过期。
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<{ user?: RequestUser }>();
    const user = request.user;
    if (!user) {
      throw new UnauthorizedException('未登录或登录已失效');
    }
    if (!required.includes(user.role)) {
      throw new ForbiddenException('无管理员权限');
    }
    return true;
  }
}
