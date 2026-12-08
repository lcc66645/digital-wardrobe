import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { idleCutoff, parsePastDate } from './clothing-wear.util';
import { QueryClothingDto } from './dto/query-clothing.dto';
import { WearClothingDto } from './dto/wear-clothing.dto';

/** 与 main.ts 全局 ValidationPipe 保持一致的转换与校验参数 */
const TRANSFORM_OPTIONS = { enableImplicitConversion: true };
const VALIDATE_OPTIONS = { whitelist: true, forbidNonWhitelisted: true };

async function validateDto<T extends object>(
  cls: new () => T,
  payload: Record<string, unknown>,
): Promise<{ dto: T; props: string[] }> {
  const dto = plainToInstance(cls, payload, TRANSFORM_OPTIONS);
  const errors = await validate(dto, VALIDATE_OPTIONS);
  return { dto, props: errors.map((e) => e.property) };
}

// ---------------- 闲置分界点 ----------------

test('闲置分界点：按天数向前推算', () => {
  const now = new Date('2026-12-08T00:00:00.000Z');
  assert.equal(
    idleCutoff(30, now).toISOString(),
    '2026-11-08T00:00:00.000Z',
  );
  assert.equal(idleCutoff(1, now).toISOString(), '2026-12-07T00:00:00.000Z');
  // 边界：0 天即当前时间
  assert.equal(idleCutoff(0, now).getTime(), now.getTime());
});

// ---------------- 过去时间解析 ----------------

test('过去时间解析：未传取当前时间', () => {
  const now = new Date('2026-12-08T00:00:00.000Z');
  assert.equal(parsePastDate(undefined, now)?.getTime(), now.getTime());
});

test('过去时间解析：合法 ISO 字符串按原值返回', () => {
  const now = new Date('2026-12-08T00:00:00.000Z');
  assert.equal(
    parsePastDate('2026-12-01T08:30:00.000Z', now)?.toISOString(),
    '2026-12-01T08:30:00.000Z',
  );
});

test('过去时间解析：非法字符串返回 null', () => {
  const now = new Date('2026-12-08T00:00:00.000Z');
  for (const bad of ['', 'not-a-date', '2026-13-45']) {
    assert.equal(parsePastDate(bad, now), null, `input=${bad} 应返回 null`);
  }
});

test('过去时间解析：未来时间返回 null，1 分钟内时钟偏差放行', () => {
  const now = new Date('2026-12-08T00:00:00.000Z');
  // 超前 30 秒：客户端时钟略快，放行
  assert.ok(parsePastDate('2026-12-08T00:00:30.000Z', now));
  // 超前 2 分钟：视为未来，拒绝
  assert.equal(parsePastDate('2026-12-08T00:02:00.000Z', now), null);
  // 恰好等于当前时间：放行
  assert.ok(parsePastDate('2026-12-08T00:00:00.000Z', now));
});

// ---------------- 记录穿着入参 ----------------

test('记录穿着：空入参通过（缺省按当前时间记录）', async () => {
  const { props } = await validateDto(WearClothingDto, {});
  assert.deepEqual(props, []);
});

test('记录穿着：合法 ISO 时间通过，非法格式被拒', async () => {
  const ok = await validateDto(WearClothingDto, {
    wornAt: '2026-12-08T08:30:00.000Z',
  });
  assert.deepEqual(ok.props, []);

  const bad = await validateDto(WearClothingDto, { wornAt: '昨天' });
  assert.ok(bad.props.includes('wornAt'));
});

test('记录穿着：未声明字段被拒（forbidNonWhitelisted）', async () => {
  const { props } = await validateDto(WearClothingDto, {
    wornAt: '2026-12-08T08:30:00.000Z',
    wearCount: 999,
  });
  assert.ok(props.includes('wearCount'));
});

// ---------------- 衣物筛选入参 ----------------

test('衣物筛选：idleDays 边界 1/3650 通过，越界与非整数被拒', async () => {
  for (const ok of [1, 30, 3650]) {
    const { props } = await validateDto(QueryClothingDto, { idleDays: ok });
    assert.deepEqual(props, [], `idleDays=${ok} 应通过`);
  }
  for (const bad of [0, -1, 3651, 1.5]) {
    const { props } = await validateDto(QueryClothingDto, { idleDays: bad });
    assert.ok(props.includes('idleDays'), `idleDays=${bad} 应被拒绝`);
  }
});

test('衣物筛选：idleDays 字符串按数字转换（查询串场景）', async () => {
  const { dto, props } = await validateDto(QueryClothingDto, {
    idleDays: '30',
  });
  assert.deepEqual(props, []);
  assert.equal(dto.idleDays, 30);
});

test('衣物筛选：颜色筛选入参可用', async () => {
  const { dto, props } = await validateDto(QueryClothingDto, {
    color: '米白',
  });
  assert.deepEqual(props, []);
  assert.equal(dto.color, '米白');
});
