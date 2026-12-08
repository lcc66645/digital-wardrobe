import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResult, PublicOutfitVo, PublicUserProfileVo } from '@dw/shared';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { RequestUser } from '../auth/jwt.strategy';
import { PaginationDto } from '../common/dto/pagination.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService, type SafeUser } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('profile')
  @ApiOperation({ summary: '获取当前登录用户资料（需 JWT）' })
  getProfile(@CurrentUser() current: RequestUser): Promise<SafeUser> {
    return this.usersService.getProfile(current.userId);
  }

  @Patch('profile')
  @ApiOperation({ summary: '更新当前登录用户资料（需 JWT，仅更新传入字段）' })
  updateProfile(
    @CurrentUser() current: RequestUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<SafeUser> {
    return this.usersService.updateProfile(current.userId, dto);
  }

  // :id 路由必须声明在 profile 之后，避免 profile 被当成用户 id

  @Get(':id')
  @ApiOperation({
    summary: '获取他人主页公开资料（博主主页，不含手机号等隐私字段）',
  })
  getPublicProfile(
    @CurrentUser() current: RequestUser,
    @Param('id') id: string,
  ): Promise<PublicUserProfileVo> {
    return this.usersService.getPublicProfile(current.userId, id);
  }

  @Get(':id/outfits')
  @ApiOperation({ summary: '分页查询他人已发布且审核通过的穿搭' })
  listPublicOutfits(
    @Param('id') id: string,
    @Query() query: PaginationDto,
  ): Promise<PaginatedResult<PublicOutfitVo>> {
    return this.usersService.listPublicOutfits(id, query);
  }
}
