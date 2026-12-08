-- 为 User 增加角色字段，用于管理端接口（/admin/*）鉴权
-- 仅新增带默认值的列，既有用户一律为普通用户 USER，不删除、不改写既有数据

-- AlterTable
ALTER TABLE "User" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'USER';
