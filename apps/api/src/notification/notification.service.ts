import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Notification, Prisma } from '@prisma/client';
import type {
  Notification as NotificationVo,
  NotificationRefType,
  NotificationType,
  PaginatedResult,
} from '@dw/shared';
import { PrismaService } from '../prisma/prisma.service';
import { shouldNotify } from './notification.util';
import { QueryNotificationDto } from './dto/query-notification.dto';

/** 未读数结果 */
export interface UnreadCountVo {
  count: number;
}

/** 全部已读结果：实际被置为已读的条数 */
export interface MarkAllReadVo {
  updated: number;
}

/** 业务侧写入通知的入参 */
export interface CreateNotificationInput {
  /** 接收者用户 id */
  userId: string;
  type: NotificationType;
  title: string;
  content?: string | null;
  /** 点击通知后的跳转目标类型，缺省为无跳转 */
  refType?: NotificationRefType | null;
  /** 跳转目标主键，缺省为无跳转 */
  refId?: string | null;
}

/** 事件触发通知的入参：在写入入参基础上附带触发者，用于过滤自发自收 */
export interface NotifyInput extends CreateNotificationInput {
  /** 触发该事件的用户 id；与接收者相同时不发送 */
  actorId?: string | null;
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 写入一条通知（内部使用）
   * refType / refId 缺省时落库为 null，前端据此判断是否可跳转。
   */
  async create(input: CreateNotificationInput): Promise<NotificationVo> {
    const created = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        content: input.content ?? null,
        refType: input.refType ?? null,
        refId: input.refId ?? null,
      },
    });
    return this.toVo(created);
  }

  /**
   * 业务事件触发通知（评论 / 点赞 / 收藏 / 关注 / 审核结果）
   *
   * - 自发自收直接跳过（自己给自己点赞、评论不产生通知）
   * - 写入失败只记日志、不抛异常：通知属于附属数据，不能因为它失败而让
   *   已经提交成功的评论、点赞等主流程整体报错
   */
  async notify(input: NotifyInput): Promise<void> {
    if (!shouldNotify(input.userId, input.actorId)) return;
    try {
      await this.create(input);
    } catch (error) {
      this.logger.error(
        `通知写入失败：userId=${input.userId} type=${input.type} refType=${input.refType ?? 'null'} refId=${input.refId ?? 'null'}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** 通知列表（分页，按类型/已读状态过滤，按创建时间倒序） */
  async list(
    userId: string,
    q: QueryNotificationDto,
  ): Promise<PaginatedResult<NotificationVo>> {
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(q.type ? { type: q.type } : {}),
      ...(q.isRead !== undefined ? { isRead: q.isRead } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        skip: q.skip,
        take: q.pageSize,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      list: rows.map((r) => this.toVo(r)),
      total,
      page: q.page,
      pageSize: q.pageSize,
      totalPages: Math.ceil(total / q.pageSize),
    };
  }

  /** 未读通知数 */
  async unreadCount(userId: string): Promise<UnreadCountVo> {
    const count = await this.prisma.notification.count({
      where: { userId, isRead: false },
    });
    return { count };
  }

  /** 单条标记已读（幂等：已读则直接返回，校验归属） */
  async markRead(userId: string, id: string): Promise<NotificationVo> {
    const note = await this.requireOwned(userId, id);
    if (note.isRead) {
      return this.toVo(note);
    }
    const updated = await this.prisma.notification.update({
      where: { id: note.id },
      data: { isRead: true },
    });
    return this.toVo(updated);
  }

  /** 全部已读：仅更新当前用户的未读项，返回实际更新条数 */
  async markAllRead(userId: string): Promise<MarkAllReadVo> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { updated: result.count };
  }

  // ---------------- 内部工具 ----------------

  /** 校验通知存在且归属当前用户，否则 404 */
  private async requireOwned(userId: string, id: string): Promise<Notification> {
    const note = await this.prisma.notification.findFirst({
      where: { id, userId },
    });
    if (!note) {
      throw new NotFoundException('通知不存在');
    }
    return note;
  }

  /** Prisma 实体转对外视图：SQLite 以字符串存枚举，统一断言为枚举类型 */
  private toVo(n: Notification): NotificationVo {
    return {
      ...n,
      type: n.type as NotificationType,
      refType: (n.refType as NotificationRefType | null) ?? null,
      refId: n.refId ?? null,
    };
  }
}
