import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_DEVICE_TOKEN_TTL_DAYS,
  isDeviceTokenExpired,
  resolveTokenTtlDays,
  tokenExpiresAt,
} from './token-ttl.util';

test('有效期配置：缺省与空串回退默认值', () => {
  assert.equal(resolveTokenTtlDays(undefined), DEFAULT_DEVICE_TOKEN_TTL_DAYS);
  assert.equal(resolveTokenTtlDays(''), DEFAULT_DEVICE_TOKEN_TTL_DAYS);
  assert.equal(resolveTokenTtlDays('   '), DEFAULT_DEVICE_TOKEN_TTL_DAYS);
});

test('有效期配置：合法正数按原值取整', () => {
  assert.equal(resolveTokenTtlDays('30'), 30);
  assert.equal(resolveTokenTtlDays('1'), 1);
  assert.equal(resolveTokenTtlDays('7.9'), 7);
});

test('有效期配置：非法值回退默认值（不能导致永不过期或立即过期）', () => {
  for (const bad of ['0', '-1', 'abc', 'NaN', 'Infinity', '1e400']) {
    assert.equal(
      resolveTokenTtlDays(bad),
      DEFAULT_DEVICE_TOKEN_TTL_DAYS,
      `raw=${bad} 应回退默认值`,
    );
  }
});

test('过期时间：按天数向后推算', () => {
  const now = new Date('2026-12-08T00:00:00.000Z');
  assert.equal(
    tokenExpiresAt(90, now).toISOString(),
    '2027-03-08T00:00:00.000Z',
  );
  assert.equal(tokenExpiresAt(1, now).toISOString(), '2026-12-09T00:00:00.000Z');
});

test('过期判定：null 视为长期有效（兼容历史凭证）', () => {
  const now = new Date('2026-12-08T00:00:00.000Z');
  assert.equal(isDeviceTokenExpired(null, now), false);
  assert.equal(isDeviceTokenExpired(undefined, now), false);
});

test('过期判定：到期时刻即视为过期', () => {
  const now = new Date('2026-12-08T00:00:00.000Z');
  assert.equal(isDeviceTokenExpired(new Date('2026-12-07T23:59:59Z'), now), true);
  assert.equal(isDeviceTokenExpired(now, now), true);
  assert.equal(isDeviceTokenExpired(new Date('2026-12-08T00:00:01Z'), now), false);
});
