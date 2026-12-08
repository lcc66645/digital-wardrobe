import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, User } from '@prisma/client';
import type { PaginatedResult, PublicOutfitVo, PublicUserProfileVo } from '@dw/shared';
import { PrismaService } from '../prisma/prisma.service';
import { parseArray } from '../common/utils/json-field.util';
import { PaginationDto } from '../common/dto/pagination.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

/** 不向客户端暴露密码哈希的用户结构 */
export type SafeUser = Omit<User, 'passwordHash'>;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** 按 id 获取用户资料（剥离密码哈希） */
  async getProfile(userId: string): Promise<SafeUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    return this.toSafeUser(user);
  }

  /** 按 id 更新用户资料，仅更新传入字段；字符串去除首尾空格 */
  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<SafeUser> {
    const data: Prisma.UserUpdateInput = {};

    if (dto.nickname !== undefined) data.nickname = dto.nickname.trim();
    if (dto.avatar !== undefined) data.avatar = dto.avatar.trim();
    if (dto.gender !== undefined) data.gender = dto.gender;
    if (dto.signature !== undefined) data.signature = dto.signature.trim();
    if (dto.city !== undefined) data.city = dto.city.trim();
    if (dto.height !== undefined) data.height = dto.height;
    if (dto.style !== undefined) data.style = dto.style.trim();

    const user = await this.prisma.user.update({
      where: { id: userId },
      data,
    });
    return this.toSafeUser(user);
  }

  /**
   * 他人主页公开资料（博主主页）
   *
   * 只返回社区可见字段，不含手机号、微信/Apple 标识、密码哈希与账号状态；
   * 穿搭数只统计「已发布 + 审核通过」，与社区流口径一致。
   * 查看自己时 isFollowing 恒为 false。
   */
  async getPublicProfile(
    viewerId: string,
    targetId: string,
  ): Promise<PublicUserProfileVo> {
    const user = await this.prisma.user.findUnique({
      where: { id: targetId },
    });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    const publicOutfitWhere = {
      userId: targetId,
      isPublished: true,
      auditStatus: 'APPROVED',
    };
    const [outfitCount, followerCount, followingCount, follow] =
      await Promise.all([
        this.prisma.outfit.count({ where: publicOutfitWhere }),
        this.prisma.follow.count({ where: { followingId: targetId } }),
        this.prisma.follow.count({ where: { followerId: targetId } }),
        viewerId === targetId
          ? Promise.resolve(null)
          : this.prisma.follow.findUnique({
              where: {
                followerId_followingId: {
                  followerId: viewerId,
                  followingId: targetId,
                },
              },
            }),
      ]);

    return {
      id: user.id,
      nickname: user.nickname,
      avatar: user.avatar,
      signature: user.signature,
      city: user.city,
      style: user.style,
      createdAt: user.createdAt,
      outfitCount,
      followerCount,
      followingCount,
      isFollowing: follow !== null,
    };
  }

  /** 分页查询他人「已发布 + 审核通过」的穿搭（含作者摘要） */
  async listPublicOutfits(
    targetId: string,
    q: PaginationDto,
  ): Promise<PaginatedResult<PublicOutfitVo>> {
    const exists = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true },
    });
    if (!exists) {
      throw new NotFoundException('用户不存在');
    }

    const where = {
      userId: targetId,
      isPublished: true,
      auditStatus: 'APPROVED',
    };
    const [total, rows] = await Promise.all([
      this.prisma.outfit.count({ where }),
      this.prisma.outfit.findMany({
        where,
        skip: q.skip,
        take: q.pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, nickname: true, avatar: true } },
        },
      }),
    ]);

    return {
      list: rows.map((r) => {
        const { user, ...base } = r;
        return {
          ...base,
          tags: parseArray<string>(base.tags),
          user,
        } as PublicOutfitVo;
      }),
      total,
      page: q.page,
      pageSize: q.pageSize,
      totalPages: Math.ceil(total / q.pageSize),
    };
  }

  /** 剥离密码哈希字段 */
  private toSafeUser(user: User): SafeUser {
    const { passwordHash: _passwordHash, ...safeUser } = user;
    return safeUser;
  }
}
