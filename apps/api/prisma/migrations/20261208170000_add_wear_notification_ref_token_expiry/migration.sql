-- 第 5 轮：补齐衣物穿着数据、通知跳转字段与设备凭证有效期
-- 全部为可空列的 ADD COLUMN 与一条索引创建，不删除、不改写既有数据

-- AlterTable
ALTER TABLE "Clothing" ADD COLUMN "purchaseDate" DATETIME;
ALTER TABLE "Clothing" ADD COLUMN "lastWornAt" DATETIME;
ALTER TABLE "Notification" ADD COLUMN "refType" TEXT;
ALTER TABLE "Notification" ADD COLUMN "refId" TEXT;
ALTER TABLE "Device" ADD COLUMN "deviceTokenExpiresAt" DATETIME;

-- CreateIndex
CREATE INDEX "Clothing_userId_lastWornAt_idx" ON "Clothing"("userId", "lastWornAt");
