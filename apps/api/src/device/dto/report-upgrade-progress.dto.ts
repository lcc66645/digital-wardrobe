import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DeviceUpgradeStatus } from '@dw/shared';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

/**
 * 设备升级进度上报入参（PATCH devices/:id/upgrade/progress）
 * 设备端在下载/刷写各阶段回调，status=SUCCESS 时必须携带 firmwareVersion
 */
export class ReportUpgradeProgressDto {
  @ApiProperty({
    description: '升级状态',
    enum: DeviceUpgradeStatus,
    example: DeviceUpgradeStatus.DOWNLOADING,
  })
  @IsEnum(DeviceUpgradeStatus, { message: '升级状态取值不合法' })
  status!: DeviceUpgradeStatus;

  @ApiPropertyOptional({ description: '升级进度百分比，0–100 的整数', example: 60 })
  @IsOptional()
  @IsInt({ message: '进度必须为整数' })
  @Min(0, { message: '进度不能小于 0' })
  @Max(100, { message: '进度不能大于 100' })
  progress?: number;

  @ApiPropertyOptional({
    description: '升级成功后设备实际运行的固件版本号',
    example: '1.3.0',
  })
  @IsOptional()
  @IsString()
  @MaxLength(30, { message: '固件版本号最多 30 个字符' })
  firmwareVersion?: string;

  @ApiPropertyOptional({ description: '升级失败原因', example: '固件包校验失败' })
  // 仅在 status=FAILED 时校验；其余状态传入将由 service 层显式拒绝，而非静默丢弃
  @ValidateIf((o: ReportUpgradeProgressDto) => o.status === DeviceUpgradeStatus.FAILED)
  @IsString()
  @MaxLength(200, { message: '失败原因最多 200 个字符' })
  errorMessage?: string;
}
