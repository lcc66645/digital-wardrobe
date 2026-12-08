import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

/** 管理端切换固件发布状态入参（PATCH admin/firmware/:id/publish） */
export class UpdateFirmwarePublishDto {
  @ApiProperty({ description: '是否发布；false 时下线该版本', example: true })
  @IsBoolean()
  isPublished!: boolean;
}
