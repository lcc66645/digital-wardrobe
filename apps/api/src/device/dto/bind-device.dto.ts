import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/**
 * 设备 SN 允许的字符：字母、数字、连字符与下划线，且必须以字母或数字开头。
 * 首尾空格在校验前由 @Transform 去除，保持「服务端去除首尾空格」的既有契约。
 */
const SN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{3,49}$/;

/** 设备绑定入参：通过硬件序列号 SN 配对 */
export class BindDeviceDto {
  @ApiProperty({
    description:
      '硬件序列号 SN，4–50 字符，仅限字母/数字/连字符/下划线，服务端去除首尾空格',
    example: 'DW-2026-0001',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: '设备 SN 必须为字符串' })
  @MinLength(4, { message: '设备 SN 至少 4 个字符' })
  @MaxLength(50, { message: '设备 SN 最多 50 个字符' })
  @Matches(SN_PATTERN, {
    message: '设备 SN 只能包含字母、数字、连字符与下划线，且以字母或数字开头',
  })
  sn!: string;
}
