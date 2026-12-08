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

---

## 第 2 轮 · 2026-12-08 13:40

### 运行环境变更

本轮执行环境由本地电脑切换为云主机（Linux，Node v22.23.4）。原 Windows 本地路径不可用，已在云主机重新克隆仓库（HEAD `0e4bc63`）并安装依赖（979 packages）。代码改动与验证全部在云主机完成。

**环境限制**：Figma Desktop Bridge 桥接运行在本地 Windows，云主机无法访问，因此本轮无法核对原型字段。原型审查第 2 轮遗留的「㉑设备配对页字段与 `POST devices/bind` 是否一致」未在本轮核实，留待原型任务在本地环境补齐。

### 本轮问题

**问题 1：升级任务无超时回收，设备会永久卡在「升级中」（第 1 轮遗留，死锁）**

设备发起升级后若断电或失联，任务永久停留在 PENDING / DOWNLOADING / INSTALLING，`Device.upgradeStatus` 也随之永久处于进行中。而 `startUpgrade` 对进行中状态一律返回 409，结果是该设备**再也无法发起任何升级**——用户侧没有任何自救途径，只能后台手工改库。

这是功能性死锁，优先级高于第 1 轮遗留的其他项。

**问题 2：升级进度上报无状态机校验，可绕过重复发起保护**

`reportProgress` 对上报的 `status` 不做任何转换校验，直接写入设备与任务。设备端可以：

- 上报 `IDLE` 或 `PENDING`，把进行中的任务「改回」空闲。设备 `upgradeStatus` 变为 IDLE 后 `isInProgress` 判定为否，`startUpgrade` 的 409 保护失效，**可以在同一设备上并发存在多个未结束的升级任务**，设备端并发刷写固件。
- 在 INSTALLING（刷写）阶段回退上报 DOWNLOADING，污染进度语义。

另外发现一处注释与实现不符：`ReportUpgradeProgressDto.errorMessage` 的注释写「其余状态传入将被拒绝」，但 `@ValidateIf` 在条件不成立时会**跳过全部校验**，非 FAILED 状态传入 `errorMessage` 实际是被静默丢弃，而非拒绝。

**问题 3：设备端上报缺设备侧鉴权（第 1 轮遗留，安全）**

电量、固件版本、升级进度三类上报全部复用用户 JWT。真实场景中这些数据由设备自身产生，用户 token 意味着：

- 用户可以伪造自己设备的升级状态（把失败上报为成功）与任意固件版本；
- 设备必须持有用户 token 才能上报，用户未登录或 token 过期时设备即失联；
- 设备之间没有独立身份，无法区分「哪个设备在说话」。

### 已修正

**超时回收**（`device-upgrade.service.ts`）

- 新增 `reapStaleTasks()`：扫描 `finishedAt IS NULL AND startedAt < now - 阈值` 的任务，统一置 `FAILED`、写入 `finishedAt` 与失败原因；对应设备若仍处于进行中状态则同步置 `FAILED`
- 阈值默认 30 分钟，可用环境变量 `UPGRADE_TIMEOUT_MINUTES` 覆盖；环境变量非法（非数字、≤0）时回退默认值，避免配置错误导致回收失效或立即误杀
- 惰性触发：`checkUpgrade` / `startUpgrade` / `reportProgress` / `listTasks` 入口先回收，不引入 `@nestjs/schedule` 依赖
- 设备状态同步用 `updateMany` 且限定 `upgradeStatus IN (进行中状态)`，**不会覆盖已完成或已被后续任务接管的设备**
- 管理端新增 `POST admin/upgrade-tasks/reap` 手动触发，返回回收条数

**状态机校验**（`packages/shared/src/enums.ts` + `device-upgrade.service.ts`）

- 新增 `UPGRADE_REPORTABLE_STATUSES`：设备只允许上报 DOWNLOADING / INSTALLING / SUCCESS / FAILED，IDLE 与 PENDING 由服务端维护
- 新增 `isUpgradeTransitionAllowed(from, to)`：
  - PENDING / DOWNLOADING → 允许任意可上报状态
  - INSTALLING → 禁止回退到 DOWNLOADING
  - SUCCESS / FAILED / IDLE → 不接受任何上报
- `reportProgressForDevice` 非法转换返回 409
- 非 FAILED 状态携带 `errorMessage` 显式返回 400，修正原先「静默丢弃」的行为，并同步修正 DTO 注释

**设备侧鉴权**（新增 3 个文件 + 迁移）

数据模型（`schema.prisma` + 迁移 `20261208140000_add_device_token`）：

- `Device` 新增 `deviceToken`（可空）与 `deviceTokenIssuedAt`；迁移仅两条 `ADD COLUMN`，既有设备凭证为空，需重新签发

用户侧（`device.controller.ts` / `device.service.ts`）：

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `devices/:id/credentials` | 签发/轮换设备端凭证；32 字节随机数 hex（64 字符），明文仅本次返回，重复调用旧凭证立即失效 |

设备侧（新增 `device-auth.guard.ts` / `current-device.decorator.ts` / `device-self.controller.ts`，4 个路由）：

| 方法 | 路径 | 说明 |
|---|---|---|
| PATCH | `device/report` | 设备端上报电量/固件/在线状态 |
| GET | `device/upgrade` | 设备端查询可升级固件（含下载地址与当前状态） |
| PATCH | `device/upgrade/progress` | 设备端上报升级进度 |
| GET | `device/upgrade/tasks` | 设备端查询自身升级任务历史 |

- 鉴权走请求头 `X-Device-SN` + `X-Device-Token`，不走用户 JWT
- 校验失败统一 401，不区分「SN 不存在」与「凭证不匹配」，避免枚举设备 SN
- 使用 `crypto.timingSafeEqual` 做定长比较，避免时序侧信道；长度不一致直接失败
- **凭证不外泄**：`DeviceService.toVo` 改为显式字段映射（原先是 `...d` 展开），剔除 `deviceToken` / `deviceTokenIssuedAt`；设备侧上报响应同样返回脱敏视图

**seed 补全**（`prisma/seed.ts`）

- 新增 3 个固件发布包：`1.3.0`（对齐 Figma ㉙OTA升级 画板的三条更新内容，已发布）、`1.4.2`（已发布）、`1.5.0`（强制升级 + 未发布草稿，用于验证发布/下线逻辑）
- 固件按 `version` upsert，属全局字典，不随用户作用域清理，重复执行不产生重复数据
- seed 设备补 `deviceToken`，并在控制台打印 `DW-SEED-001` 的凭证便于联调设备端接口
- 计数汇总新增 `firmwareRelease`

### 验证结果

**基线（改动前）**

| 项 | 结果 |
|---|---|
| `npm run build --workspace @dw/shared` | 通过 |
| `prisma generate` | 通过（Prisma Client v5.22.0） |
| `npm run typecheck --workspace @dw/api` | 通过，退出码 0 |
| `npm run build --workspace @dw/api` | 通过，`dist/src/main.js` 产出 |
| `git status` | 干净 |

**改动后编译**

| 项 | 结果 |
|---|---|
| `npm run build --workspace @dw/shared` | 通过 |
| `prisma generate` | 通过 |
| `npm run typecheck --workspace @dw/api` | 通过，退出码 0 |
| `npm run build --workspace @dw/api` | 通过，`dist/src/main.js`、`device-upgrade.service.js`、`device-auth.guard.js`、`device-self.controller.js` 均产出 |

**迁移可执行性**

临时库 `/tmp/dw-verify/verify.db` 执行 `prisma migrate deploy`，5 个迁移全部成功应用（含本轮 `20261208140000_add_device_token`）。未触碰仓库既有数据库。

**运行时端到端实测（47 项断言，全部通过）**

以 `DATABASE_URL=file:/tmp/dw-verify/verify.db`、`JWT_SECRET=verify-secret-round2`、`PORT=3999`、`UPGRADE_TIMEOUT_MINUTES=30` 启动服务后，用真实 HTTP 请求验证。服务启动日志确认 6 个新增路由全部映射。

| 分组 | 场景 | 结果 |
|---|---|---|
| 凭证签发 | 签发成功、凭证为 64 位 hex、含 SN、绑定响应不含凭证 | 通过 |
| 设备端鉴权 | 无凭证 401、错误凭证 401、不存在 SN 401、正确凭证 200 | 通过 |
| 凭证不外泄 | 设备端上报响应与用户侧设备列表均不含 `deviceToken` | 通过 |
| 凭证轮换 | 轮换后凭证变化、旧凭证 401、新凭证 200 | 通过 |
| 设备端升级 | 检查升级得 target=1.3.0、状态 IDLE | 通过 |
| 状态机 | 上报 IDLE 拒绝 409、上报 PENDING 拒绝 409 | 通过 |
| 状态机 | 下载中 60% 成功、非失败状态带失败原因 400、刷写中 90% 成功 | 通过 |
| 状态机 | 刷写阶段回退下载 409、成功后进度固定 100 | 通过 |
| 升级收尾 | 成功后固件版本写回 1.3.0、再次检查无可升级版本、终态任务再上报 404 | 通过 |
| 死锁复现 | 升级中重复发起 409（卡死前置态） | 通过 |
| 超时回收 | 任务开始时间改到 40 分钟前 → 管理端回收 1 条 → 设备置 FAILED、失败原因含「超时」 | 通过 |
| 死锁解除 | 回收后重新发起升级成功（201） | 通过 |
| 回收边界 | 未超时任务不被回收（reapedCount=0） | 通过 |
| 越权 | 另一用户访问设备 404、越权签发凭证 404 | 通过 |

**seed 验证**

临时库执行 `npm run seed` 成功，固件 3 条创建完成；连续执行两次，各表计数一致（`firmwareRelease: 3`），upsert 幂等性成立。

### 未完成项

- **固件包实际下发**：仍只存 `fileUrl`，未接入固件包上传与对象存储。
- **无自动化单元测试**：仓库无测试框架，本轮仍以运行时端到端实测替代。状态机与版本比较是纯函数，适合优先补单测。
- **原型字段未核对**：云主机无法访问 Figma 桥接，`㉑设备配对` 画板字段与 `POST devices/bind`、㉙OTA升级 画板与本轮设备端接口的一致性未核实。
- **设备凭证无过期与吊销机制**：当前凭证长期有效，仅能靠重新签发轮换；设备转手或丢失时缺少主动吊销入口（解绑未清空凭证）。
- **超时回收为惰性触发**：若无人访问升级接口，超时任务不会被清理，设备端状态会一直停留在进行中。生产环境建议补定时任务。

### 下轮计划

1. 解绑时清空设备凭证，避免设备转手后旧凭证仍可上报
2. 为 `isUpgradeTransitionAllowed` 与 `compareVersion` 补单元测试，引入最小测试框架
3. 评估固件包上传与对象存储接入方案
4. 待原型任务在本地环境补齐配对页字段核对后，对齐 `POST devices/bind` 入参
