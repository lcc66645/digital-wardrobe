# 数字衣橱 后端代码修正日志

仓库：https://github.com/lcc66645/digital-wardrobe （main）
运行环境：本地电脑 LICC-BG-N1，Node v22.23.2

---

## 第 1 轮 · 2026-12-08 12:40

### 任务前提修正（重要）

任务描述中「device 模块只有管理侧只读视图，缺用户侧流程」与仓库实际不符。核对结果：

`apps/api/src/device/` 已有完整用户侧接口——`POST devices/bind`（按 SN 幂等绑定）、`GET devices/me`、`GET devices/:id`、`PATCH devices/:id/report`（电量/固件/在线上报）、`DELETE devices/:id`（解绑）。软硬一体的**配网绑定链路后端已闭环**，本轮不重复建设。

### 本轮问题

**问题 1：OTA 固件升级链路后端完全缺失**

Figma 原型有「㉙ OTA升级」画板（节点 `2:203`），实际读取画板内容为：标题「固件更新」、目标版本「新版本 v1.3.0」、更新内容 3 条（「优化拍照识别准确率」「修复蓝牙偶发断连问题」「降低待机功耗」）、进度「60%」、操作按钮「稍后」「立即更新」。

但后端 `Device` 模型只有 `firmwareVersion` 一个字段，无固件发布包、无升级任务、无进度、无强制升级标记、无管理端发布入口。App 端该页面无接口可接，整条 OTA 链路是断的。

**问题 2：固件版本升级判定无可靠比较逻辑**

即使补齐接口，也需要判断「设备当前版本是否低于可升级版本」。仓库原先无任何版本比较工具，若用字符串比较会导致 `1.10.0 < 1.9.0` 的错误判定。

### 已修正

**数据模型**（`apps/api/prisma/schema.prisma` + 新增迁移 `20261208123000_add_firmware_ota`）

- 新增 `FirmwareRelease` 表：version（唯一）、changelog（JSON 文本）、fileUrl、fileSize、checksum、isForced、isPublished、releasedAt
- 新增 `DeviceUpgradeTask` 表：deviceId、releaseId、fromVersion、toVersion、status、progress、errorMessage、startedAt、finishedAt，用于升级留痕与失败排查
- `Device` 新增 5 个字段：upgradeStatus（默认 IDLE）、targetFirmwareVersion、upgradeProgress、upgradeError、upgradeUpdatedAt
- 迁移仅含 `ADD COLUMN`（可空或带默认值）与 `CREATE TABLE`，**不删除、不改写既有数据**

**共享类型**（`packages/shared/src`）

- 新增枚举 `DeviceUpgradeStatus`（IDLE/PENDING/DOWNLOADING/INSTALLING/SUCCESS/FAILED）与常量 `UPGRADE_IN_PROGRESS_STATUSES`
- 新增接口 `FirmwareRelease`、`DeviceUpgradeTask`、`DeviceUpgradeCheckVo`
- `Device`、`AdminDeviceVo` 补充 5 个升级字段

**版本比较工具**（新增 `apps/api/src/device/utils/version.util.ts`）

- `compareVersion(a, b)` 按主次修订号数值比较，忽略预发布后缀，`1.3` 与 `1.3.0` 等价
- `isValidVersion(v)` 用于创建固件时的格式校验

**用户侧接口**（新增 `device-upgrade.service.ts`，4 个路由）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `devices/:id/upgrade` | 检查可升级版本，返回当前版本、目标版本、是否强制、当前状态 |
| POST | `devices/:id/upgrade` | 发起升级，生成任务记录；设备离线拒绝、升级中拒绝重复发起、强制版本不可跳过 |
| PATCH | `devices/:id/upgrade/progress` | 设备端上报进度；SUCCESS 时写回固件版本，FAILED 时留痕且不污染当前版本 |
| GET | `devices/:id/upgrade/tasks` | 升级任务历史（最近 20 条） |

**管理端接口**（`admin.controller.ts` / `admin.service.ts`，3 个路由）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `admin/firmware` | 固件版本列表（含未发布） |
| POST | `admin/firmware` | 创建固件发布包，版本号格式与唯一性校验 |
| PATCH | `admin/firmware/:id/publish` | 发布/下线固件版本 |

**DTO**（新增 4 个）

`report-upgrade-progress.dto.ts`、`start-upgrade.dto.ts`、`create-firmware-release.dto.ts`、`update-firmware-publish.dto.ts`

### 验证结果

**编译与类型检查**

| 项 | 结果 |
|---|---|
| `npm run build --workspace @dw/shared` | 通过 |
| `prisma generate` | 通过（Prisma Client v5.22.0） |
| `npm run typecheck`（apps/api） | 通过，退出码 0 |
| `npm run build`（apps/api） | 通过，`dist/src/main.js` 与 `dist/src/device/device-upgrade.service.js` 均产出 |

**迁移可执行性**

在临时库 `%TEMP%\ota-verify\verify.db` 执行 `prisma migrate deploy`，4 个迁移全部成功应用（含新增 OTA 迁移）。未触碰仓库既有数据库。

**运行时端到端实测（21 项，全部符合预期）**

启动服务后以真实 HTTP 请求验证：

| # | 场景 | 结果 |
|---|---|---|
| 1-2 | 注册、登录取 token | 成功 |
| 3 | 绑定设备 | upgradeStatus=IDLE，onlineStatus=ONLINE |
| 4 | 无发布版本时检查升级 | hasUpgrade=false |
| 5 | 创建固件 v1.3.0（对齐原型） | published=true，changelog 3 条 |
| 6 | 重复版本号 | 400 拒绝 |
| 7 | 非法版本号 `abc` | 400 拒绝 |
| 8 | 设备 1.2.0 检查升级 | hasUpgrade=true，target=1.3.0 |
| 9 | 发起升级 | 任务 PENDING，from=1.2.0 to=1.3.0 |
| 10 | 升级中重复发起 | 409 拒绝 |
| 11 | 上报下载中 60% | DOWNLOADING，progress=60，任务未结束 |
| 12 | 上报成功 | SUCCESS，progress 固定 100，finishedAt 已写入 |
| 13 | 成功后设备状态 | firmwareVersion=1.3.0，upgradeError 已清空 |
| 14 | 升级后再次检查 | hasUpgrade=false |
| 15 | 无进行中任务上报进度 | 404 拒绝 |
| 16 | 任务历史 | 1 条，status=SUCCESS |
| 17 | 另一用户越权访问 | 404，不暴露设备存在性 |
| 18 | 上报失败 | FAILED，progress=45，errorMessage 留痕 |
| 19 | 失败后固件版本 | 仍为 1.3.0，**未被污染** |
| 20 | 失败后重新发起 | 成功，新任务 PENDING |
| 21 | 下线固件后检查 | hasUpgrade=false，未发布版本用户侧不可见 |

### 未完成项

- **设备端上报鉴权**：当前进度上报复用用户 JWT。真实场景应由设备端用设备凭证（SN + 密钥）上报，而非用户 token，否则任何登录用户都可伪造任意设备的升级状态。需引入设备侧鉴权机制。
- **固件包实际下发**：当前只存 fileUrl，未做固件包上传与存储。需接入对象存储。
- **升级超时回收**：设备发起升级后长期不上报（如断电）时，任务会永久停留在 PENDING/DOWNLOADING，缺少超时置失败机制。
- **固件升级单元测试**：仓库无测试框架，本轮以运行时端到端实测替代，未补自动化测试。
- **seed 未补固件数据**：`prisma/seed.ts` 未加入固件发布包样例，本轮未改动 seed。

### 下轮计划

1. 引入设备侧鉴权（设备 token / SN 签名），将进度上报接口与用户 JWT 解耦
2. 补升级任务超时回收逻辑（定时扫描超时任务置 FAILED）
3. 评估固件包上传与对象存储接入方案
4. 补 seed 中的固件发布包样例数据
