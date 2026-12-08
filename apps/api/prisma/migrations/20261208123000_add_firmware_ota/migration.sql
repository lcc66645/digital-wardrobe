-- 新增 OTA 固件升级链路：固件发布包表、设备升级任务表，并为 Device 补充升级状态字段
-- Device 仅新增可空列与带默认值的列，不删除、不改写既有数据

-- AlterTable
ALTER TABLE "Device" ADD COLUMN "upgradeStatus" TEXT NOT NULL DEFAULT 'IDLE';
ALTER TABLE "Device" ADD COLUMN "targetFirmwareVersion" TEXT;
ALTER TABLE "Device" ADD COLUMN "upgradeProgress" INTEGER;
ALTER TABLE "Device" ADD COLUMN "upgradeError" TEXT;
ALTER TABLE "Device" ADD COLUMN "upgradeUpdatedAt" DATETIME;

-- CreateTable
CREATE TABLE "FirmwareRelease" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "version" TEXT NOT NULL,
    "changelog" TEXT NOT NULL DEFAULT '[]',
    "fileUrl" TEXT NOT NULL,
    "fileSize" INTEGER,
    "checksum" TEXT,
    "isForced" BOOLEAN NOT NULL DEFAULT false,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "releasedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "DeviceUpgradeTask" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deviceId" TEXT NOT NULL,
    "releaseId" TEXT NOT NULL,
    "fromVersion" TEXT,
    "toVersion" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    CONSTRAINT "DeviceUpgradeTask_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeviceUpgradeTask_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "FirmwareRelease" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "FirmwareRelease_version_key" ON "FirmwareRelease"("version");

-- CreateIndex
CREATE INDEX "FirmwareRelease_isPublished_releasedAt_idx" ON "FirmwareRelease"("isPublished", "releasedAt");

-- CreateIndex
CREATE INDEX "Device_upgradeStatus_idx" ON "Device"("upgradeStatus");

-- CreateIndex
CREATE INDEX "DeviceUpgradeTask_deviceId_startedAt_idx" ON "DeviceUpgradeTask"("deviceId", "startedAt");

-- CreateIndex
CREATE INDEX "DeviceUpgradeTask_releaseId_idx" ON "DeviceUpgradeTask"("releaseId");

-- CreateIndex
CREATE INDEX "DeviceUpgradeTask_status_idx" ON "DeviceUpgradeTask"("status");
