/**
 * 数字衣橱全局枚举定义
 * 前后端共享，保持与 Prisma schema 字段口径一致
 */

/** 用户状态 */
export enum UserStatus {
  ACTIVE = 'ACTIVE',
  BANNED = 'BANNED',
}

/** 用户角色：管理端接口鉴权依据，普通用户一律不得访问 /admin/* */
export enum UserRole {
  USER = 'USER',
  ADMIN = 'ADMIN',
}

/** 性别 */
export enum Gender {
  MALE = 'MALE',
  FEMALE = 'FEMALE',
  UNKNOWN = 'UNKNOWN',
}

/** 衣物生命周期状态 */
export enum ClothingStatus {
  IN_USE = 'IN_USE',
  STORED = 'STORED',
  DONATED = 'DONATED',
  RESOLD = 'RESOLD',
  DISCARDED = 'DISCARDED',
}

/**
 * 已处理（离开在用状态）的衣物状态集合
 *
 * 与原型 ㉝ 衣物生命周期的四种去向一一对应：收纳 / 捐赠 / 二手转卖 / 丢弃。
 * 衣橱列表默认不含这些状态的衣物，需显式传 includeDisposed 才返回。
 */
export const DISPOSED_CLOTHING_STATUSES: readonly ClothingStatus[] = [
  ClothingStatus.STORED,
  ClothingStatus.DONATED,
  ClothingStatus.RESOLD,
  ClothingStatus.DISCARDED,
];

/**
 * 衣物是否已离开在用状态
 * 已处理的衣物不再参与穿着记录、闲置统计与推荐候选。
 */
export function isDisposedClothing(status: ClothingStatus | string): boolean {
  return DISPOSED_CLOTHING_STATUSES.includes(status as ClothingStatus);
}

/** 衣物品类 */
export enum ClothingCategory {
  TOP = 'TOP',
  BOTTOM = 'BOTTOM',
  OUTERWEAR = 'OUTERWEAR',
  DRESS = 'DRESS',
  SHOES = 'SHOES',
  BAG = 'BAG',
  ACCESSORY = 'ACCESSORY',
  OTHER = 'OTHER',
}

/** 适用季节（可多选，用位/数组承载） */
export enum Season {
  SPRING = 'SPRING',
  SUMMER = 'SUMMER',
  AUTUMN = 'AUTUMN',
  WINTER = 'WINTER',
}

/** 穿着场合 */
export enum Occasion {
  CASUAL = 'CASUAL',
  WORK = 'WORK',
  DATE = 'DATE',
  SPORT = 'SPORT',
  FORMAL = 'FORMAL',
  HOME = 'HOME',
  OTHER = 'OTHER',
}

/** 穿搭心情 */
export enum Mood {
  HAPPY = 'HAPPY',
  CALM = 'CALM',
  ENERGETIC = 'ENERGETIC',
  LAZY = 'LAZY',
  CONFIDENT = 'CONFIDENT',
  SAD = 'SAD',
  OTHER = 'OTHER',
}

/** 内容审核状态 */
export enum AuditStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

/**
 * 穿搭是否对外公开可见
 *
 * 社区流、他人穿搭详情、评论、点赞与收藏统一以本规则为准：
 * 仅「已发布 + 审核通过」的穿搭对外可见，未发布、待审核、被拒绝一律不可见。
 * 集中定义避免各模块各写一份判断导致口径漂移。
 */
export function isPublicOutfit(o: {
  isPublished: boolean;
  auditStatus: AuditStatus | string;
}): boolean {
  return o.isPublished === true && o.auditStatus === AuditStatus.APPROVED;
}

/** 通知类型 */
export enum NotificationType {
  RECOMMEND = 'RECOMMEND',
  WARDROBE = 'WARDROBE',
  INTERACTION = 'INTERACTION',
  DEVICE = 'DEVICE',
  REPORT = 'REPORT',
  SYSTEM = 'SYSTEM',
}

/**
 * 通知跳转目标类型
 *
 * 与 Notification.refId 组合，指明点击通知后应打开的页面：
 * OUTFIT → 穿搭详情、COMMENT → 评论区、CLOTHING → 衣物详情、
 * DEVICE → 硬件连接、USER → 博主主页、FEEDBACK → 意见反馈。
 * refType 为 null 表示该通知无跳转目标（如系统公告、推荐提醒）。
 */
export enum NotificationRefType {
  OUTFIT = 'OUTFIT',
  COMMENT = 'COMMENT',
  CLOTHING = 'CLOTHING',
  DEVICE = 'DEVICE',
  USER = 'USER',
  FEEDBACK = 'FEEDBACK',
}

/** 硬件设备在线状态 */
export enum DeviceOnlineStatus {
  ONLINE = 'ONLINE',
  OFFLINE = 'OFFLINE',
}

/** 设备 OTA 升级状态 */
export enum DeviceUpgradeStatus {
  /** 无升级任务 */
  IDLE = 'IDLE',
  /** 已下发升级指令，设备尚未开始 */
  PENDING = 'PENDING',
  /** 设备下载固件包中 */
  DOWNLOADING = 'DOWNLOADING',
  /** 设备刷写固件中 */
  INSTALLING = 'INSTALLING',
  /** 升级成功 */
  SUCCESS = 'SUCCESS',
  /** 升级失败 */
  FAILED = 'FAILED',
}

/** 升级进行中的状态集合（前端据此显示进度条并禁用重复发起） */
export const UPGRADE_IN_PROGRESS_STATUSES: readonly DeviceUpgradeStatus[] = [
  DeviceUpgradeStatus.PENDING,
  DeviceUpgradeStatus.DOWNLOADING,
  DeviceUpgradeStatus.INSTALLING,
];

/**
 * 设备端允许上报的升级状态
 * IDLE 与 PENDING 由服务端维护：IDLE 表示无任务，PENDING 表示已下发指令但设备尚未开始，
 * 若允许设备上报这两个状态，设备可把进行中的任务「改回」空闲，从而绕过重复发起保护。
 */
export const UPGRADE_REPORTABLE_STATUSES: readonly DeviceUpgradeStatus[] = [
  DeviceUpgradeStatus.DOWNLOADING,
  DeviceUpgradeStatus.INSTALLING,
  DeviceUpgradeStatus.SUCCESS,
  DeviceUpgradeStatus.FAILED,
];

/**
 * 升级状态机：校验「任务当前状态 → 设备上报状态」是否为合法转换
 *
 * - PENDING：指令已下发，设备可开始下载、直接刷写，也可直接判定成功/失败
 * - DOWNLOADING / INSTALLING：允许同状态重复上报（进度刷新）与向后推进
 * - SUCCESS / FAILED 为终态，任务已结束，不接受任何后续上报
 *
 * 非法转换一律由服务端拒绝，避免设备端异常上报污染升级状态。
 */
export function isUpgradeTransitionAllowed(
  from: DeviceUpgradeStatus,
  to: DeviceUpgradeStatus,
): boolean {
  if (!UPGRADE_REPORTABLE_STATUSES.includes(to)) return false;

  switch (from) {
    case DeviceUpgradeStatus.PENDING:
    case DeviceUpgradeStatus.DOWNLOADING:
      return true;
    case DeviceUpgradeStatus.INSTALLING:
      // 刷写阶段不可回退到下载
      return to !== DeviceUpgradeStatus.DOWNLOADING;
    default:
      // IDLE / SUCCESS / FAILED 均不接受上报
      return false;
  }
}

/** 意见反馈类型 */
export enum FeedbackType {
  BUG = 'BUG',
  SUGGESTION = 'SUGGESTION',
  COMPLAINT = 'COMPLAINT',
  OTHER = 'OTHER',
}

/** 反馈处理状态 */
export enum FeedbackHandleStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  RESOLVED = 'RESOLVED',
}
