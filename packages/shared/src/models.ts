/**
 * 核心实体 TS 接口
 * 字段与 Prisma 模型保持一致，供前后端共享
 */
import {
  UserStatus,
  UserRole,
  Gender,
  ClothingStatus,
  ClothingCategory,
  Season,
  Occasion,
  Mood,
  AuditStatus,
  NotificationType,
  NotificationRefType,
  DeviceOnlineStatus,
  DeviceUpgradeStatus,
  FeedbackType,
  FeedbackHandleStatus,
} from './enums';

export interface User {
  id: string;
  nickname: string;
  phone: string | null;
  wechatOpenId: string | null;
  appleId: string | null;
  avatar: string | null;
  gender: Gender;
  signature: string | null;
  city: string | null;
  height: number | null;
  style: string | null;
  passwordHash: string | null;
  status: UserStatus;
  /** 角色，管理端接口鉴权依据；默认 USER */
  role: UserRole;
  /** 账号注销申请时间；非空表示处于冷静期，可随时撤销 */
  deletionRequestedAt: Date | null;
  /** 冷静期届满后的软删除标记；非空即账号已注销 */
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * 账号注销状态（GET/POST/DELETE users/me/deletion）
 *
 * 冷静期内账号功能不受影响，可随时撤销；届满后账号转为已注销，
 * 不再允许登录与访问，历史数据保留（软删除），不做物理清除。
 */
export interface AccountDeletionStatusVo {
  /** 是否已提交注销申请（处于冷静期） */
  requested: boolean;
  /** 申请时间，未申请为 null */
  requestedAt: Date | null;
  /** 冷静期届满时间，未申请为 null */
  scheduledAt: Date | null;
  /** 距离届满剩余天数（向上取整）；未申请或已届满为 0 */
  remainingDays: number;
  /** 冷静期总天数 */
  cooldownDays: number;
}

/** 用户简要信息：社区场景下挂在穿搭、评论、关注关系上的作者摘要 */
export interface UserBrief {
  id: string;
  nickname: string;
  avatar: string | null;
}

/**
 * 他人主页公开资料（GET users/:id）
 * 只暴露社区可见字段，不含手机号、微信/Apple 标识、密码哈希与账号状态
 */
export interface PublicUserProfileVo {
  id: string;
  nickname: string;
  avatar: string | null;
  signature: string | null;
  city: string | null;
  style: string | null;
  createdAt: Date;
  /** 已发布且审核通过的穿搭数 */
  outfitCount: number;
  followerCount: number;
  followingCount: number;
  /** 当前登录用户是否已关注该用户；查看自己时恒为 false */
  isFollowing: boolean;
}

export interface Clothing {
  id: string;
  userId: string;
  name: string;
  category: ClothingCategory;
  color: string | null;
  seasons: Season[];
  occasion: Occasion | null;
  imageUrl: string | null;
  purchasePrice: number | null;
  /** 购入时间，未填写为 null */
  purchaseDate: Date | null;
  wearCount: number;
  /** 最近一次穿着时间，从未穿过为 null（由 POST clothing/:id/wear 维护） */
  lastWornAt: Date | null;
  status: ClothingStatus;
  /** 二手转卖成交价（元）；仅 status=RESOLD 时有值 */
  resalePrice: number | null;
  /** 处理时间：离开在用状态时写入，恢复在用时清空 */
  disposedAt: Date | null;
  /**
   * 单次穿着成本（元）= 购入价 ÷ 穿着次数，保留 1 位小数
   * 未填购入价或从未穿过时为 null（原型 ㉝「单次成本 ¥13.0」）
   */
  costPerWear: number | null;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

/** 管理端衣物视图：在衣物字段基础上附带所属用户摘要（昵称/手机号），seasons/tags 已解析为数组 */
export interface AdminClothingVo {
  id: string;
  userId: string;
  ownerName: string;
  ownerPhone: string | null;
  name: string;
  category: ClothingCategory;
  color: string | null;
  seasons: Season[];
  occasion: Occasion | null;
  imageUrl: string | null;
  purchasePrice: number | null;
  purchaseDate: Date | null;
  wearCount: number;
  lastWornAt: Date | null;
  status: ClothingStatus;
  resalePrice: number | null;
  disposedAt: Date | null;
  costPerWear: number | null;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface Outfit {
  id: string;
  userId: string;
  date: Date;
  mood: Mood | null;
  imageUrl: string | null;
  content: string | null;
  tags: string[];
  isPublished: boolean;
  auditStatus: AuditStatus;
  likeCount: number;
  commentCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/** 社区流中的穿搭视图：穿搭字段 + 作者摘要（GET outfit/feed、GET users/:id/outfits） */
export interface PublicOutfitVo extends Outfit {
  user: UserBrief;
}

/** 管理端穿搭视图：在穿搭字段基础上附带作者摘要（昵称/手机号），tags 已解析为数组 */
export interface AdminOutfitVo {
  id: string;
  userId: string;
  ownerName: string;
  ownerPhone: string | null;
  date: Date;
  mood: Mood | null;
  imageUrl: string | null;
  content: string | null;
  tags: string[];
  isPublished: boolean;
  auditStatus: AuditStatus;
  likeCount: number;
  commentCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface OutfitItem {
  id: string;
  outfitId: string;
  clothingId: string;
}

export interface Comment {
  id: string;
  outfitId: string;
  userId: string;
  content: string;
  parentId: string | null;
  likeCount: number;
  createdAt: Date;
}

/** 管理端评论视图：在评论字段基础上附带作者摘要（昵称/手机号） */
export interface AdminCommentVo {
  id: string;
  outfitId: string;
  userId: string;
  ownerName: string;
  ownerPhone: string | null;
  content: string;
  parentId: string | null;
  likeCount: number;
  createdAt: Date;
}

export interface Like {
  userId: string;
  outfitId: string;
}

export interface Favorite {
  userId: string;
  outfitId: string;
}

export interface Follow {
  followerId: string;
  followingId: string;
}

export interface Device {
  id: string;
  sn: string;
  userId: string | null;
  firmwareVersion: string | null;
  battery: number | null;
  onlineStatus: DeviceOnlineStatus;
  lastOnlineAt: Date | null;
  upgradeStatus: DeviceUpgradeStatus;
  targetFirmwareVersion: string | null;
  upgradeProgress: number | null;
  upgradeError: string | null;
  upgradeUpdatedAt: Date | null;
}

/**
 * 设备端凭证签发结果（POST devices/:id/credentials）
 * deviceToken 明文仅在签发时返回一次，服务端只存其本身（用于比对），
 * 该字段不出现在任何设备列表/详情视图中，避免随接口泄漏。
 */
export interface DeviceCredentialVo {
  deviceId: string;
  sn: string;
  /** 设备端上报凭证，需与 SN 组合使用 */
  deviceToken: string;
  issuedAt: Date;
  /** 凭证过期时间，到期后设备端上报一律 401，需重新签发 */
  expiresAt: Date;
}

/** 管理端设备视图：设备字段 + 绑定用户摘要（未绑定时 ownerName/ownerPhone 为 null） */
export interface AdminDeviceVo {
  id: string;
  sn: string;
  userId: string | null;
  ownerName: string | null;
  ownerPhone: string | null;
  firmwareVersion: string | null;
  battery: number | null;
  onlineStatus: DeviceOnlineStatus;
  lastOnlineAt: Date | null;
  upgradeStatus: DeviceUpgradeStatus;
  targetFirmwareVersion: string | null;
  upgradeProgress: number | null;
  upgradeError: string | null;
  upgradeUpdatedAt: Date | null;
}

// ---------------- OTA 固件升级 ----------------

/** 固件发布包（changelog 已解析为数组） */
export interface FirmwareRelease {
  id: string;
  version: string;
  changelog: string[];
  fileUrl: string;
  fileSize: number | null;
  checksum: string | null;
  isForced: boolean;
  isPublished: boolean;
  releasedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

/** 设备升级任务记录 */
export interface DeviceUpgradeTask {
  id: string;
  deviceId: string;
  releaseId: string;
  fromVersion: string | null;
  toVersion: string;
  status: DeviceUpgradeStatus;
  progress: number;
  errorMessage: string | null;
  startedAt: Date;
  finishedAt: Date | null;
}

/**
 * 升级检查结果（GET devices/:id/upgrade）
 * hasUpgrade=false 时 release 为 null，前端据此决定是否展示升级弹窗
 */
export interface DeviceUpgradeCheckVo {
  deviceId: string;
  /** 设备当前固件版本，未上报过为 null */
  currentVersion: string | null;
  /** 是否有可升级版本 */
  hasUpgrade: boolean;
  /** 可升级到的目标版本（hasUpgrade=false 时为 null） */
  release: FirmwareRelease | null;
  /** 设备当前升级状态 */
  upgradeStatus: DeviceUpgradeStatus;
  /** 升级进度百分比，未开始为 null */
  upgradeProgress: number | null;
  /** 是否强制升级（true 时 App 端不可选「稍后」） */
  isForced: boolean;
  /** 最近一次升级失败原因 */
  upgradeError: string | null;
}

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  content: string | null;
  isRead: boolean;
  /** 点击通知后的跳转目标类型，无跳转目标时为 null */
  refType: NotificationRefType | null;
  /** 跳转目标主键，与 refType 组合定位页面；无跳转目标时为 null */
  refId: string | null;
  createdAt: Date;
}

/**
 * 用户通知设置（原型 ㊵ 通知设置）
 *
 * 六项开关与 NotificationType 一一对应；免打扰时段按本地时间判断，
 * 起止相同视为全天免打扰，起大于止视为跨零点时段（如 22:00–08:00）。
 */
export interface NotificationSetting {
  userId: string;
  recommendEnabled: boolean;
  wardrobeEnabled: boolean;
  interactionEnabled: boolean;
  deviceEnabled: boolean;
  reportEnabled: boolean;
  systemEnabled: boolean;
  quietHoursEnabled: boolean;
  /** 免打扰开始时间，格式 HH:mm */
  quietHoursStart: string;
  /** 免打扰结束时间，格式 HH:mm */
  quietHoursEnd: string;
  updatedAt: Date;
}

export interface Feedback {
  id: string;
  userId: string;
  type: FeedbackType;
  content: string;
  screenshot: string | null;
  contact: string | null;
  handleStatus: FeedbackHandleStatus;
  createdAt: Date;
}

// ---------------- Web 管理后台聚合视图 ----------------

/** 看板总览计数 */
export interface DashboardOverview {
  /** 用户总数 */
  userTotal: number;
  /** 封禁用户数 */
  bannedUserCount: number;
  /** 衣物总数 */
  clothingTotal: number;
  /** 穿搭总数 */
  outfitTotal: number;
  /** 已发布穿搭数 */
  publishedOutfitCount: number;
  /** 待审核穿搭数 */
  pendingAuditCount: number;
  /** 设备总数 */
  deviceTotal: number;
  /** 在线设备数 */
  onlineDeviceCount: number;
  /** 待处理反馈数 */
  pendingFeedbackCount: number;
}

/** 枚举键值分布项 */
export interface DistributionItem {
  /** 枚举键（取值见对应枚举） */
  key: string;
  /** 数量 */
  count: number;
}

/** 近 7 天趋势单日数据 */
export interface DashboardTrendPoint {
  /** 日期，格式 yyyy-mm-dd */
  date: string;
  /** 当日新增用户数 */
  newUsers: number;
  /** 当日新增穿搭数 */
  newOutfits: number;
}

/** 数据看板聚合视图（GET admin/dashboard） */
export interface DashboardVo {
  overview: DashboardOverview;
  /** 近 7 天新增趋势（按天，含零值天） */
  trend: DashboardTrendPoint[];
  /** 衣物按品类分布（8 类，补全零值） */
  clothingByCategory: DistributionItem[];
  /** 衣物按生命周期状态分布（5 种，补全零值） */
  clothingByStatus: DistributionItem[];
  /** 穿搭按审核状态分布（3 种，补全零值） */
  outfitByAudit: DistributionItem[];
  /** 聚合生成时间 */
  generatedAt: Date;
}

// ---------------- 算法管理（推荐数据底座 + 策略口径） ----------------

/** 算法推荐数据底座核心计数（全部来自真实库聚合，不含估算的线上效果指标） */
export interface AlgorithmBaseMetrics {
  /** 全部衣物数 */
  clothingTotal: number;
  /** 可进入推荐候选池的在用衣物数（status=IN_USE） */
  inUseClothingCount: number;
  /** 在用衣物累计穿着次数（wearCount 求和） */
  totalWearCount: number;
  /** 在用衣物平均穿着次数（保留 1 位小数） */
  avgWearCount: number;
  /** 在用但从未穿着（wearCount=0）的闲置衣物数 */
  idleClothingCount: number;
  /** 穿搭组合总数 */
  outfitTotal: number;
  /** 已发布且审核通过、可进入社区/推荐内容池的穿搭数 */
  publicOutfitCount: number;
}

/** 品类完备度项：在用数量 + 是否必备 + 是否缺口 */
export interface CategoryCoverageItem {
  /** 衣物品类键（ClothingCategory） */
  category: string;
  /** 在用数量 */
  count: number;
  /** 是否为搭配必备品类 */
  required: boolean;
  /** 必备品类在用数量为 0 时为缺口 */
  gap: boolean;
}

/** 推荐策略规则口径项（只读产品规则说明，非运行时可调参数） */
export interface AlgorithmRuleItem {
  /** 规则环节，如 候选过滤 / 品类补齐 */
  stage: string;
  /** 规则名称 */
  name: string;
  /** 规则口径说明 */
  description: string;
  /** 落地状态：ACTIVE 已生效 / PLANNED 规划中（依赖外部数据或后续迭代） */
  status: 'ACTIVE' | 'PLANNED';
}

/** 算法管理聚合视图（GET admin/algorithm/overview） */
export interface AlgorithmOverviewVo {
  metrics: AlgorithmBaseMetrics;
  /** 在用衣物品类完备度（8 类，补全零值，含必备/缺口标记） */
  categoryCoverage: CategoryCoverageItem[];
  /** 在用衣物季节分布（4 季；一件多季会重复计入，按季节打标计数） */
  seasonDistribution: DistributionItem[];
  /** 在用衣物场合分布（7 种，补全零值；未设置场合不计入，见 occasionUnsetCount） */
  occasionDistribution: DistributionItem[];
  /** 未设置场合的在用衣物数 */
  occasionUnsetCount: number;
  /** 全量衣物生命周期分布（5 态，补全零值） */
  lifecycleDistribution: DistributionItem[];
  /** 当前推荐策略规则口径（只读） */
  rules: AlgorithmRuleItem[];
  /** 聚合生成时间 */
  generatedAt: Date;
}
