-- 为 Device 增加设备端上报凭证字段，用于设备侧（SN + token）独立鉴权
-- 仅新增可空列，不删除、不改写既有数据；既有设备凭证为空，需重新签发后才能走设备端上报接口

-- AlterTable
ALTER TABLE "Device" ADD COLUMN "deviceToken" TEXT;
ALTER TABLE "Device" ADD COLUMN "deviceTokenIssuedAt" DATETIME;
