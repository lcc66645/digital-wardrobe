/**
 * 语义化版本号工具
 * 固件版本形如 1.3.0 / 2.0.1-beta，升级判定需要可靠的版本先后比较
 */

/** 解析版本号为数字三元组，无法解析时返回 null */
function parse(version: string): [number, number, number] | null {
  // 忽略预发布后缀（-beta 等），仅比较主次修订号
  const core = version.trim().replace(/^v/i, '').split('-')[0];
  const parts = core.split('.');
  if (parts.length === 0 || parts.length > 3) return null;

  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    nums.push(Number(part));
  }
  // 缺省段补 0，使 1.3 与 1.3.0 等价
  while (nums.length < 3) nums.push(0);
  return [nums[0], nums[1], nums[2]];
}

/** 版本号是否可解析 */
export function isValidVersion(version: string): boolean {
  return parse(version) !== null;
}

/**
 * 比较两个版本号
 * @returns 正数表示 a 新于 b，负数表示 a 旧于 b，0 表示相同；任一无法解析时返回 0
 */
export function compareVersion(a: string, b: string): number {
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}
