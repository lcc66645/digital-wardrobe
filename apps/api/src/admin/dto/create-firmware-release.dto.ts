import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** 管理端创建固件发布包入参（POST admin/firmware） */
export class CreateFirmwareReleaseDto {
  @ApiProperty({ description: '语义化版本号', example: '1.3.0' })
  @IsString()
  @MaxLength(30, { message: '版本号最多 30 个字符' })
  version!: string;

  @ApiProperty({
    description: '更新内容条目',
    example: ['优化拍照识别准确率', '修复蓝牙偶发断连问题'],
    type: [String],
  })
  @IsArray({ message: '更新内容必须为数组' })
  @ArrayMaxSize(20, { message: '更新内容最多 20 条' })
  @IsString({ each: true })
  @MaxLength(200, { each: true, message: '单条更新内容最多 200 个字符' })
  changelog!: string[];

  @ApiProperty({
    description: '固件包下载地址',
    example: 'https://cdn.example.com/firmware/dw-1.3.0.bin',
  })
  @IsString()
  @IsUrl({ require_protocol: true }, { message: '固件包地址必须为合法 URL' })
  @MaxLength(500, { message: '固件包地址最多 500 个字符' })
  fileUrl!: string;

  @ApiPropertyOptional({ description: '固件包字节数', example: 1048576 })
  @IsOptional()
  @IsInt({ message: '固件包大小必须为整数' })
  @Min(1, { message: '固件包大小必须大于 0' })
  fileSize?: number;

  @ApiPropertyOptional({ description: '固件包 SHA-256 校验值' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: '校验值长度过短' })
  @MaxLength(128, { message: '校验值最多 128 个字符' })
  checksum?: string;

  @ApiPropertyOptional({
    description: '是否强制升级（App 端不可选「稍后」）',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isForced?: boolean;

  @ApiPropertyOptional({
    description: '是否立即发布；未发布版本对用户侧不可见',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}
