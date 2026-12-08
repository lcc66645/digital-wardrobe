-- 第 6 轮后端修正：衣物生命周期处理、账号注销冷静期、通知设置
-- 全部为增量变更（ADD COLUMN / CREATE TABLE / CREATE INDEX），不删除、不改写任何既有数据。

-- 衣物：二手转卖价与处理时间（原型 ㉝ 衣物生命周期）
ALTER TABLE "Clothing" ADD COLUMN "resalePrice" REAL;
ALTER TABLE "Clothing" ADD COLUMN "disposedAt" DATETIME;

-- 衣橱列表默认排除已处理衣物，按「用户 + 生命周期状态」查询
CREATE INDEX "Clothing_userId_status_idx" ON "Clothing"("userId", "status");

-- 用户：注销申请时间与软删除标记（原型 ㉛ 账号注销，7 天冷静期）
ALTER TABLE "User" ADD COLUMN "deletionRequestedAt" DATETIME;
ALTER TABLE "User" ADD COLUMN "deletedAt" DATETIME;

-- 支撑「到期的注销申请」惰性扫描
CREATE INDEX "User_deletionRequestedAt_idx" ON "User"("deletionRequestedAt");

-- 通知设置（原型 ㊵ 通知设置：六项开关 + 免打扰时段）
CREATE TABLE "NotificationSetting" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "recommendEnabled" BOOLEAN NOT NULL DEFAULT true,
    "wardrobeEnabled" BOOLEAN NOT NULL DEFAULT true,
    "interactionEnabled" BOOLEAN NOT NULL DEFAULT true,
    "deviceEnabled" BOOLEAN NOT NULL DEFAULT true,
    "reportEnabled" BOOLEAN NOT NULL DEFAULT true,
    "systemEnabled" BOOLEAN NOT NULL DEFAULT true,
    "quietHoursEnabled" BOOLEAN NOT NULL DEFAULT false,
    "quietHoursStart" TEXT NOT NULL DEFAULT '22:00',
    "quietHoursEnd" TEXT NOT NULL DEFAULT '08:00',
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "NotificationSetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
