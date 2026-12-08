/**
 * 设备端凭证有效期相关的纯函数
 *
 * 抽成独立模块以便单测：不依赖 Prisma 与 Nest 运行时。
 */

/** 凭证默认有效期（天） */
export const DEFAULT_DEVICE_TOKEN_TTL_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 解析凭证有效期配置（环境变量 DEVICE_TOKEN_TTL_DAYS）
 *
 * 非法值（非数字、≤0、NaN）一律回退默认值：配置写错既不能导致凭证永不过期，
 * 也不能导致刚签发就立即过期。
 */
export function resolveTokenTtlDays(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_DEVICE_TOKEN_TTL_DAYS;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_DEVICE_TOKEN_TTL_DAYS;
  }
  return Math.floor(parsed);
}

/** 按有效期天数计算凭证过期时间 */
export function tokenExpiresAt(ttlDays: number, now: Date): Date {
  return new Date(now.getTime() + ttlDays * DAY_MS);
}

/**
 * 凭证是否已过期
 *
 * expiresAt 为 null 视为长期有效（兼容本轮之前签发的历史凭证）。
 */
export function isDeviceTokenExpired(
  expiresAt: Date | null | undefined,
  now: Date,
): boolean {
  if (!expiresAt) return false;
  return expiresAt.getTime() <= now.getTime();
}
