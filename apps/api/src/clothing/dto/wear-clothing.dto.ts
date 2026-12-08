import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional } from 'class-validator';

/** 记录穿着入参：全部可选，缺省按当前时间记录 */
export class WearClothingDto {
  @ApiPropertyOptional({
    description: '穿着时间（ISO 8601），缺省取当前时间；不得晚于当前时间',
    example: '2026-12-08T08:30:00.000Z',
  })
  @IsOptional()
  @IsDateString({}, { message: '穿着时间格式不正确，需为 ISO 8601 日期字符串' })
  wornAt?: string;
}
