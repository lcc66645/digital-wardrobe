import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

/** 发起 OTA 升级入参（POST devices/:id/upgrade） */
export class StartUpgradeDto {
  @ApiPropertyOptional({
    description:
      '是否接受强制升级版本；为 false 时若目标版本为强制升级则拒绝发起。默认 true',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  acceptForced?: boolean;
}
