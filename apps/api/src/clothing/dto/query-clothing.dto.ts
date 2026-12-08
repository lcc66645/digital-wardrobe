import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ClothingCategory,
  ClothingStatus,
  Occasion,
  Season,
} from '@dw/shared';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

/** 衣物分页+筛选查询参数 */
export class QueryClothingDto extends PaginationDto {
  @ApiPropertyOptional({ description: '按品类筛选', enum: ClothingCategory })
  @IsOptional()
  @IsEnum(ClothingCategory, { message: '品类取值不合法' })
  category?: ClothingCategory;

  @ApiPropertyOptional({ description: '按生命周期状态筛选', enum: ClothingStatus })
  @IsOptional()
  @IsEnum(ClothingStatus, { message: '状态取值不合法' })
  status?: ClothingStatus;

  @ApiPropertyOptional({ description: '按场合筛选', enum: Occasion })
  @IsOptional()
  @IsEnum(Occasion, { message: '场合取值不合法' })
  occasion?: Occasion;

  @ApiPropertyOptional({ description: '按单个季节筛选', enum: Season })
  @IsOptional()
  @IsEnum(Season, { message: '季节取值不合法' })
  season?: Season;

  @ApiPropertyOptional({ description: '关键词：匹配名称/颜色/标签', example: '针织' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  keyword?: string;

  @ApiPropertyOptional({ description: '按颜色精确筛选（原型 ⑭ 颜色筛选）', example: '米白' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string;

  @ApiPropertyOptional({
    description:
      '只返回至少 N 天没穿的衣物（原型 ⑭ 穿着频率筛选 / ⑬⑰㊴「30 天没穿」）；从未穿过（lastWornAt 为空）的衣物一并计入',
    minimum: 1,
    maximum: 3650,
    example: 30,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3650)
  idleDays?: number;
}
