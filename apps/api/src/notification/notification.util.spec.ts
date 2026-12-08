import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shouldNotify } from './notification.util';

test('通知判定：正常接收者应发送', () => {
  assert.equal(shouldNotify('u1', 'u2'), true);
  assert.equal(shouldNotify('u1'), true);
  assert.equal(shouldNotify('u1', null), true);
});

test('通知判定：自发自收不发送', () => {
  assert.equal(shouldNotify('u1', 'u1'), false);
});

test('通知判定：接收者为空不发送', () => {
  assert.equal(shouldNotify(null, 'u2'), false);
  assert.equal(shouldNotify(undefined, 'u2'), false);
  assert.equal(shouldNotify('', 'u2'), false);
});
