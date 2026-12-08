import { isPublicOutfit } from '@dw/shared';

/** 判定穿搭可见性所需的最小字段集 */
export interface OutfitVisibilityInput {
  userId: string;
  isPublished: boolean;
  auditStatus: string;
}

/**
 * 某用户能否读取该穿搭
 *
 * - 本人：任何状态都可读（含未发布、待审核、被拒绝），保证自己的草稿可见
 * - 他人：仅「已发布 + 审核通过」可读，其余一律不可见
 *
 * 不可见时上层统一返回 404，不暴露穿搭是否存在。
 */
export function canViewOutfit(
  viewerId: string,
  outfit: OutfitVisibilityInput,
): boolean {
  if (outfit.userId === viewerId) {
    return true;
  }
  return isPublicOutfit(outfit);
}
