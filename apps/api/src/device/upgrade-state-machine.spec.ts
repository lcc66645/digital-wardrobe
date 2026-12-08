import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DeviceUpgradeStatus,
  isUpgradeTransitionAllowed,
  UPGRADE_IN_PROGRESS_STATUSES,
  UPGRADE_REPORTABLE_STATUSES,
} from '@dw/shared';

const {
  IDLE,
  PENDING,
  DOWNLOADING,
  INSTALLING,
  SUCCESS,
  FAILED,
} = DeviceUpgradeStatus;

const ALL_STATUSES = Object.values(DeviceUpgradeStatus);

/** 期望的合法转换表：任务当前状态 → 设备可上报的状态 */
const EXPECTED: Record<DeviceUpgradeStatus, DeviceUpgradeStatus[]> = {
  [IDLE]: [],
  [PENDING]: [DOWNLOADING, INSTALLING, SUCCESS, FAILED],
  [DOWNLOADING]: [DOWNLOADING, INSTALLING, SUCCESS, FAILED],
  [INSTALLING]: [INSTALLING, SUCCESS, FAILED],
  [SUCCESS]: [],
  [FAILED]: [],
};

test('升级状态机：6×6 全矩阵与期望表一致', () => {
  for (const from of ALL_STATUSES) {
    for (const to of ALL_STATUSES) {
      assert.equal(
        isUpgradeTransitionAllowed(from, to),
        EXPECTED[from].includes(to),
        `${from} → ${to} 判定不符合预期`,
      );
    }
  }
});

test('设备不可上报 IDLE / PENDING，避免把进行中的任务改回空闲而绕过重复发起保护', () => {
  for (const from of ALL_STATUSES) {
    assert.equal(isUpgradeTransitionAllowed(from, IDLE), false);
    assert.equal(isUpgradeTransitionAllowed(from, PENDING), false);
  }
});

test('终态任务（SUCCESS / FAILED）不接受任何后续上报', () => {
  for (const to of ALL_STATUSES) {
    assert.equal(isUpgradeTransitionAllowed(SUCCESS, to), false);
    assert.equal(isUpgradeTransitionAllowed(FAILED, to), false);
  }
});

test('刷写阶段不可回退到下载阶段', () => {
  assert.equal(isUpgradeTransitionAllowed(INSTALLING, DOWNLOADING), false);
  assert.equal(isUpgradeTransitionAllowed(INSTALLING, INSTALLING), true);
  assert.equal(isUpgradeTransitionAllowed(INSTALLING, SUCCESS), true);
  assert.equal(isUpgradeTransitionAllowed(INSTALLING, FAILED), true);
});

test('进行中状态集合恰好为 PENDING / DOWNLOADING / INSTALLING', () => {
  assert.deepEqual(
    [...UPGRADE_IN_PROGRESS_STATUSES].sort(),
    [PENDING, DOWNLOADING, INSTALLING].sort(),
  );
  // 终态与空闲不得出现在进行中集合，否则会误判「升级中」而拒绝重新发起
  for (const terminal of [IDLE, SUCCESS, FAILED]) {
    assert.equal(UPGRADE_IN_PROGRESS_STATUSES.includes(terminal), false);
  }
});

test('可上报状态集合不含 IDLE / PENDING', () => {
  assert.equal(UPGRADE_REPORTABLE_STATUSES.includes(IDLE), false);
  assert.equal(UPGRADE_REPORTABLE_STATUSES.includes(PENDING), false);
  assert.deepEqual(
    [...UPGRADE_REPORTABLE_STATUSES].sort(),
    [DOWNLOADING, INSTALLING, SUCCESS, FAILED].sort(),
  );
});
