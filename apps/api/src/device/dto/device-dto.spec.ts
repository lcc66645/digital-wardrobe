import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DeviceOnlineStatus, DeviceUpgradeStatus } from '@dw/shared';
import { BindDeviceDto } from './bind-device.dto';
import { ReportDeviceDto } from './report-device.dto';
import { ReportUpgradeProgressDto } from './report-upgrade-progress.dto';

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

// ---------------- 设备状态上报 ----------------

test('设备上报：合法入参通过校验', async () => {
  const { props } = await validateDto(ReportDeviceDto, {
    battery: 86,
    firmwareVersion: '1.2.0',
    onlineStatus: DeviceOnlineStatus.ONLINE,
  });
  assert.deepEqual(props, []);
});

test('设备上报：非法固件版本号被拒（否则会锁死后续升级判定）', async () => {
  for (const bad of ['abc', '1.2.3.4', 'v', '']) {
    const { props } = await validateDto(ReportDeviceDto, {
      firmwareVersion: bad,
    });
    assert.ok(
      props.includes('firmwareVersion'),
      `firmwareVersion=${bad} 应被拒绝`,
    );
  }
});

test('设备上报：电量边界 0/100 通过，越界与小数被拒', async () => {
  for (const ok of [0, 100]) {
    const { props } = await validateDto(ReportDeviceDto, { battery: ok });
    assert.deepEqual(props, [], `battery=${ok} 应通过`);
  }
  for (const bad of [-1, 101, 50.5]) {
    const { props } = await validateDto(ReportDeviceDto, { battery: bad });
    assert.ok(props.includes('battery'), `battery=${bad} 应被拒绝`);
  }
});

test('设备上报：未声明字段被拒（forbidNonWhitelisted）', async () => {
  const { props } = await validateDto(ReportDeviceDto, {
    battery: 50,
    deviceToken: 'forged',
  });
  assert.ok(props.includes('deviceToken'));
});

// ---------------- 设备绑定 ----------------

test('设备绑定：合法 SN 通过，首尾空格被去除', async () => {
  const { dto, props } = await validateDto(BindDeviceDto, {
    sn: '  DW-2025-A3F2  ',
  });
  assert.deepEqual(props, []);
  assert.equal(dto.sn, 'DW-2025-A3F2');
});

test('设备绑定：非法 SN 被拒', async () => {
  const invalid = [
    'AB1', // 过短
    'DW 2025 A3F2', // 含空格
    '-DW-2025-A3F2', // 以连字符开头
    '设备-2025', // 非 ASCII 字母数字
    'DW-2025-A3F2!', // 含特殊字符
  ];
  for (const sn of invalid) {
    const { props } = await validateDto(BindDeviceDto, { sn });
    assert.ok(props.includes('sn'), `sn=${sn} 应被拒绝`);
  }
});

// ---------------- 升级进度上报 ----------------

test('升级进度：成功态携带合法版本号通过', async () => {
  for (const version of ['1.3.0', 'v1.3.0', '1.3.0-beta']) {
    const { props } = await validateDto(ReportUpgradeProgressDto, {
      status: DeviceUpgradeStatus.SUCCESS,
      firmwareVersion: version,
    });
    assert.deepEqual(props, [], `firmwareVersion=${version} 应通过`);
  }
});

test('升级进度：成功态携带非法版本号被拒', async () => {
  const { props } = await validateDto(ReportUpgradeProgressDto, {
    status: DeviceUpgradeStatus.SUCCESS,
    firmwareVersion: 'latest',
  });
  assert.ok(props.includes('firmwareVersion'));
});

test('升级进度：失败态必须携带失败原因', async () => {
  const missing = await validateDto(ReportUpgradeProgressDto, {
    status: DeviceUpgradeStatus.FAILED,
  });
  assert.ok(missing.props.includes('errorMessage'));

  const present = await validateDto(ReportUpgradeProgressDto, {
    status: DeviceUpgradeStatus.FAILED,
    errorMessage: '固件包校验失败',
  });
  assert.deepEqual(present.props, []);
});

test('升级进度：非失败态携带失败原因不在 DTO 层拦截，交由 service 显式拒绝', async () => {
  const { props } = await validateDto(ReportUpgradeProgressDto, {
    status: DeviceUpgradeStatus.DOWNLOADING,
    errorMessage: '不应出现',
  });
  assert.deepEqual(props, []);
});

test('升级进度：状态取值非法被拒', async () => {
  const { props } = await validateDto(ReportUpgradeProgressDto, {
    status: 'UNKNOWN',
  });
  assert.ok(props.includes('status'));
});
