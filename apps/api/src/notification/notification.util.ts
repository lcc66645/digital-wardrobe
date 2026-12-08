/**
 * 通知发送前置判定的纯函数
 *
 * 抽成独立模块以便单测：不依赖 Prisma 与 Nest 运行时。
 */

/**
 * 是否需要为该事件发送通知
 *
 * - 接收者为空（目标已被删除）时不发
 * - 触发者与接收者为同一人时不发：自己给自己点赞、评论、关注都不应产生通知
 */
export function shouldNotify(
  receiverId: string | null | undefined,
  actorId?: string | null,
): boolean {
  if (!receiverId) return false;
  if (actorId && actorId === receiverId) return false;
  return true;
}
