/**
 * 角色鉴权守卫单元测试
 * 覆盖：未声明角色放行、角色不匹配 403、未登录 401、多角色放行
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ForbiddenException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { UserRole } from '@dw/shared';
import { ROLES_KEY } from './roles.decorator';
import { RolesGuard } from './roles.guard';
import type { RequestUser } from './jwt.strategy';

const makeCtx = (user?: RequestUser): ExecutionContext =>
  ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext;

const makeReflector = (roles?: UserRole[]): Reflector =>
  ({
    getAllAndOverride: (key: string) =>
      key === ROLES_KEY ? roles : undefined,
  }) as unknown as Reflector;

const makeUser = (role: UserRole): RequestUser => ({
  userId: 'u1',
  phone: '13900000001',
  role,
});

test('未声明角色要求时一律放行（含未登录）', () => {
  const guard = new RolesGuard(makeReflector(undefined));
  assert.equal(guard.canActivate(makeCtx(undefined)), true);
  assert.equal(guard.canActivate(makeCtx(makeUser(UserRole.USER))), true);
});

test('要求 ADMIN：普通用户被拒 403', () => {
  const guard = new RolesGuard(makeReflector([UserRole.ADMIN]));
  assert.throws(
    () => guard.canActivate(makeCtx(makeUser(UserRole.USER))),
    (e: unknown) => e instanceof ForbiddenException,
  );
});

test('要求 ADMIN：管理员放行', () => {
  const guard = new RolesGuard(makeReflector([UserRole.ADMIN]));
  assert.equal(guard.canActivate(makeCtx(makeUser(UserRole.ADMIN))), true);
});

test('要求 ADMIN：未登录返回 401', () => {
  const guard = new RolesGuard(makeReflector([UserRole.ADMIN]));
  assert.throws(
    () => guard.canActivate(makeCtx(undefined)),
    (e: unknown) => e instanceof UnauthorizedException,
  );
});

test('声明多个角色时命中任一即放行', () => {
  const guard = new RolesGuard(makeReflector([UserRole.USER, UserRole.ADMIN]));
  assert.equal(guard.canActivate(makeCtx(makeUser(UserRole.USER))), true);
  assert.equal(guard.canActivate(makeCtx(makeUser(UserRole.ADMIN))), true);
});

test('角色要求为空数组时不做限制', () => {
  const guard = new RolesGuard(makeReflector([]));
  assert.equal(guard.canActivate(makeCtx(makeUser(UserRole.USER))), true);
});
