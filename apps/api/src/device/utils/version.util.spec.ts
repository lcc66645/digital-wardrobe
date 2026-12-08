import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareVersion, isValidVersion } from './version.util';

test('isValidVersion 接受语义化版本号', () => {
  const valid = ['1.3.0', 'v1.3.0', '1.3', '1', '1.3.0-beta', ' 1.3.0 ', '10.20.30'];
  for (const v of valid) {
    assert.equal(isValidVersion(v), true, `${v} 应判定为合法版本号`);
  }
});

test('isValidVersion 拒绝无法解析的版本号', () => {
  const invalid = [
    '',
    'abc',
    'v',
    '1.2.3.4',
    '1.3.0.0',
    '1..0',
    '1.3.x',
    '-1.0.0',
    '1.-3.0',
  ];
  for (const v of invalid) {
    assert.equal(isValidVersion(v), false, `${v} 应判定为非法版本号`);
  }
});

test('compareVersion 按主次修订号数值比较', () => {
  assert.ok(compareVersion('1.3.0', '1.2.9') > 0);
  assert.ok(compareVersion('1.2.9', '1.3.0') < 0);
  assert.equal(compareVersion('1.3.0', '1.3.0'), 0);
  assert.ok(compareVersion('2.0.0', '1.99.99') > 0);
  // 数值比较而非字符串比较：1.10.0 新于 1.9.0
  assert.ok(compareVersion('1.10.0', '1.9.0') > 0);
  assert.ok(compareVersion('1.0.1', '1.0.0') > 0);
});

test('compareVersion 缺省段补 0，并忽略 v 前缀与预发布后缀', () => {
  assert.equal(compareVersion('1.3', '1.3.0'), 0);
  assert.equal(compareVersion('v1.3.0', '1.3.0'), 0);
  assert.equal(compareVersion('1.3.0-beta', '1.3.0'), 0);
  assert.ok(compareVersion('1.4', '1.3.9') > 0);
});

test('compareVersion 任一无法解析时返回 0（调用方须先判格式）', () => {
  assert.equal(compareVersion('abc', '1.3.0'), 0);
  assert.equal(compareVersion('1.3.0', 'abc'), 0);
  assert.equal(compareVersion('', ''), 0);
  // 这正是设备上报脏版本号会锁死升级的原因，故入参层必须先做格式校验
  assert.equal(compareVersion('1.5.0', 'unknown'), 0);
});
