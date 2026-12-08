/**
 * 衣物穿着时间相关的纯函数
 *
 * 抽成独立模块以便单测：时间计算与入参解析不依赖 Prisma 与 Nest 运行时。
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** 允许的时钟偏差：客户端与服务端时间差在此范围内不视为「未来时间」 */
const CLOCK_SKEW_MS = 60 * 1000;

/**
 * 「至少 N 天没穿」的时间分界点
 * lastWornAt 早于该时间点的衣物即为「N 天没穿」。
 */
export function idleCutoff(idleDays: number, now: Date): Date {
  return new Date(now.getTime() - idleDays * DAY_MS);
}

/**
 * 解析「过去时间」入参（穿着时间 / 购入时间）
 *
 * - 未传：取 now（由调用方决定是否允许缺省）
 * - 非法日期字符串：返回 null
 * - 晚于 now（超出时钟偏差）：返回 null，穿着与购入都不允许记到未来
 */
export function parsePastDate(
  input: string | undefined,
  now: Date,
): Date | null {
  if (input === undefined) return now;
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return null;
  if (parsed.getTime() > now.getTime() + CLOCK_SKEW_MS) return null;
  return parsed;
}
