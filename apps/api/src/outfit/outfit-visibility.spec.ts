/**
 * 穿搭可见性规则单元测试
 * 覆盖：公开判定 6 组合矩阵、本人任意状态可读、他人仅公开可读
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuditStatus, isPublicOutfit } from '@dw/shared';
import { canViewOutfit, type OutfitVisibilityInput } from './outfit-visibility';

const VIEWER = 'viewer-1';
const OWNER = 'owner-1';

const makeOutfit = (
  over: Partial<OutfitVisibilityInput> = {},
): OutfitVisibilityInput => ({
  userId: OWNER,
  isPublished: false,
  auditStatus: AuditStatus.PENDING,
  ...over,
});

test('isPublicOutfit：仅「已发布 + 审核通过」为 true', () => {
  const matrix: Array<[boolean, AuditStatus, boolean]> = [
    [true, AuditStatus.APPROVED, true],
    [true, AuditStatus.PENDING, false],
    [true, AuditStatus.REJECTED, false],
    [false, AuditStatus.APPROVED, false],
    [false, AuditStatus.PENDING, false],
    [false, AuditStatus.REJECTED, false],
  ];
  for (const [isPublished, auditStatus, expected] of matrix) {
    assert.equal(
      isPublicOutfit({ isPublished, auditStatus }),
      expected,
      `isPublished=${isPublished} auditStatus=${auditStatus}`,
    );
  }
});

test('canViewOutfit：本人任意状态均可读', () => {
  const states: Array<Partial<OutfitVisibilityInput>> = [
    { isPublished: false, auditStatus: AuditStatus.PENDING },
    { isPublished: true, auditStatus: AuditStatus.PENDING },
    { isPublished: true, auditStatus: AuditStatus.REJECTED },
    { isPublished: true, auditStatus: AuditStatus.APPROVED },
    { isPublished: false, auditStatus: AuditStatus.APPROVED },
  ];
  for (const s of states) {
    assert.equal(canViewOutfit(OWNER, makeOutfit(s)), true, JSON.stringify(s));
  }
});

test('canViewOutfit：他人仅可读已发布且审核通过的穿搭', () => {
  assert.equal(
    canViewOutfit(
      VIEWER,
      makeOutfit({ isPublished: true, auditStatus: AuditStatus.APPROVED }),
    ),
    true,
  );
});

test('canViewOutfit：他人不可读待审核、已拒绝、未发布的穿搭', () => {
  assert.equal(
    canViewOutfit(
      VIEWER,
      makeOutfit({ isPublished: true, auditStatus: AuditStatus.PENDING }),
    ),
    false,
  );
  assert.equal(
    canViewOutfit(
      VIEWER,
      makeOutfit({ isPublished: true, auditStatus: AuditStatus.REJECTED }),
    ),
    false,
  );
  assert.equal(
    canViewOutfit(
      VIEWER,
      makeOutfit({ isPublished: false, auditStatus: AuditStatus.APPROVED }),
    ),
    false,
  );
});

test('canViewOutfit：未审核通过时，即便已发布也不泄露给他人', () => {
  // 回归保护：曾出现「只看 isPublished」的口径漏洞
  const outfit = makeOutfit({
    isPublished: true,
    auditStatus: AuditStatus.PENDING,
  });
  assert.equal(canViewOutfit(VIEWER, outfit), false);
  assert.equal(canViewOutfit(OWNER, outfit), true);
});
