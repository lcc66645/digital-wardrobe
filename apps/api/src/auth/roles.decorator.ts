import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '@dw/shared';

/** 角色元数据键，供 RolesGuard 读取 */
export const ROLES_KEY = 'dw_roles';

/**
 * 声明访问该路由所需的角色，例如 @Roles(UserRole.ADMIN)
 * 未声明时 RolesGuard 不做角色限制
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
