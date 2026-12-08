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

---

## 第 3 轮 · 2026-12-08 14:40

### 运行环境

云主机 `vm`（Linux，Node v22.23.4）完成开发与全部验证。云主机无 GitHub git 凭据，
本地电脑 LICC-BG-N1 本轮离线，因此通过 GitHub 连接器 `push_files` 分 4 次提交推送
（入参校验与单测、设备服务与升级服务、管理端解绑、本轮日志），推完后 fetch 回本地逐字节比对。

### 本轮问题

1. **解绑不清空设备凭证，进行中的升级任务会悬挂**（承接第 2 轮下轮计划第 1 条）
   `unbind` 只置 `userId = null` 与离线，`deviceToken` 原样保留。凭证长期有效且不随绑定关系失效，
   设备转手或丢失后，旧持有者仍可凭 `X-Device-SN + X-Device-Token` 上报状态、拉取固件包地址、
   改写升级进度。同时未结束的升级任务会一直悬挂，新属主绑定后发起升级恒为 409，只能等超时回收。
   管理端 `DELETE admin/devices/:id/binding` 存在同一缺口。
2. **固件版本号入参无格式校验，脏版本号会永久锁死升级**
   `ReportDeviceDto.firmwareVersion` 与 `ReportUpgradeProgressDto.firmwareVersion` 只有长度校验。
   版本号无法解析时 `compareVersion` 恒返回 0，设备会被判定为「无可升级版本」且无法自愈；
   成功态还可把与升级目标无关的版本写回设备当前版本。管理端创建固件包时已用 `isValidVersion` 拦截，
   设备上报侧却漏了，同一套规则只覆盖了一半入口。
3. **无自动化单元测试**（承接第 2 轮下轮计划第 2 条）
   仓库无测试框架，状态机与版本比较等纯函数只能靠手工实测。

### 已修正

**问题 1：解绑收尾统一（`device.service.ts`、`admin.service.ts`）**

- 新增 `DeviceService.releaseDevice(device)`，用户解绑与管理端强制解绑共用：
  - 同一事务内清空 `deviceToken` / `deviceTokenIssuedAt`、置 `userId = null`、置离线；
  - 若设备处于 `PENDING / DOWNLOADING / INSTALLING`，升级状态置 `FAILED` 并写入原因
    `设备已解绑，升级任务已自动终止`；
  - 未结束的升级任务统一置 `FAILED` 并写 `finishedAt`。
- `bind` 绑定空闲设备时作废可能残留的历史凭证，由新属主重新签发。
- `verifyDeviceCredentials` 增加「未绑定设备一律 401」判定，覆盖老数据里无主但仍带凭证的设备。
- `AdminService.unbindDevice` 改为调用 `releaseDevice` 后回查，注入 `DeviceService`
  （`AdminModule` 原本已引入 `DeviceModule`，无需改模块依赖）。
- `DELETE devices/:id` 的 Swagger 摘要同步更新。

**问题 2：版本号与 SN 入参校验**

- 新增 `device/validators/is-firmware-version.ts`：基于 `class-validator` 的 `registerDecorator`，
  复用 `version.util.isValidVersion`，与升级判定共用同一套解析规则。
- `ReportDeviceDto.firmwareVersion`、`ReportUpgradeProgressDto.firmwareVersion` 增加 `@IsFirmwareVersion()`。
- `device-upgrade.service.ts`：升级成功时上报的固件版本必须与任务目标版本一致
  （按 `compareVersion` 比较，容忍 `v` 前缀与预发布后缀），不一致返回 400。
- `findUpgradableRelease`：设备版本为空**或无法解析**时均给出最新发布版，历史脏版本号不再锁死升级。
- `BindDeviceDto.sn` 增加字符集校验（字母/数字/连字符/下划线，且以字母或数字开头），
  首尾空格由 `@Transform` 在校验前去除，保持既有「服务端去首尾空格」契约不变。

**问题 3：最小测试框架**

- 使用 Node 内置 `node:test` + `node:assert/strict`，配合已有 `ts-node`，**未引入任何新依赖**。
- 新增 3 个测试文件（均位于 `src/` 下，随 `tsc --noEmit` 一并类型检查）：
  - `device/utils/version.util.spec.ts`：`isValidVersion` / `compareVersion` 边界与语义；
  - `device/upgrade-state-machine.spec.ts`：升级状态机 6×6 全矩阵、终态不可上报、刷写不可回退、状态集合断言；
  - `device/dto/device-dto.spec.ts`：用 `plainToInstance` + `validate` 复现运行时 ValidationPipe 参数，
    覆盖版本号、电量边界、SN 字符集、失败态必填原因、未声明字段拒绝。
- `apps/api/package.json` 新增 `test` 脚本（三个文件顺序执行，任一失败即非零退出）。

### 修改文件

| 文件 | 变更 |
|---|---|
| `apps/api/src/device/device.service.ts` | 解绑收尾、绑定作废残留凭证、未绑定设备拒绝鉴权 |
| `apps/api/src/admin/admin.service.ts` | 强制解绑改用 `releaseDevice`，注入 `DeviceService` |
| `apps/api/src/device/device-upgrade.service.ts` | 成功态版本一致性校验、脏版本号兜底 |
| `apps/api/src/device/device.controller.ts` | 解绑接口摘要 |
| `apps/api/src/device/dto/bind-device.dto.ts` | SN 字符集校验 + 去空格 |
| `apps/api/src/device/dto/report-device.dto.ts` | 固件版本格式校验 |
| `apps/api/src/device/dto/report-upgrade-progress.dto.ts` | 固件版本格式校验 |
| `apps/api/src/device/validators/is-firmware-version.ts` | 新增 |
| `apps/api/src/device/utils/version.util.spec.ts` | 新增 |
| `apps/api/src/device/upgrade-state-machine.spec.ts` | 新增 |
| `apps/api/src/device/dto/device-dto.spec.ts` | 新增 |
| `apps/api/package.json` | 新增 `test` 脚本 |

### 验证结果

**编译与类型检查**

| 项 | 结果 |
|---|---|
| `npm run build --workspace @dw/shared` | 通过 |
| `npm run prisma:generate --workspace @dw/api` | 通过 |
| `npm run typecheck --workspace @dw/api` | 通过，退出码 0 |
| `npm run build --workspace @dw/api` | 通过，`dist/src/main.js` 产出 |

**单元测试（`npm run test --workspace @dw/api`）**

| 文件 | 用例 | 通过 | 失败 |
|---|---|---|---|
| `version.util.spec.ts` | 5 | 5 | 0 |
| `upgrade-state-machine.spec.ts` | 6 | 6 | 0 |
| `device-dto.spec.ts` | 11 | 11 | 0 |
| 合计 | 22 | 22 | 0 |

**运行时端到端实测（51 项断言，全部通过）**

临时库 `/tmp/dw-verify/round3.db` 执行 `prisma migrate deploy`（5 个迁移全部应用）与 `npm run seed`，
以 `PORT=3999`、`UPGRADE_TIMEOUT_MINUTES=30` 启动服务后用真实 HTTP 请求验证。仓库既有 `dev.db` 未触碰。

| 分组 | 场景 | 结果 |
|---|---|---|
| 凭证不外泄 | 绑定响应、解绑响应均不含 `deviceToken` | 通过 |
| 版本入参校验 | `abc`、`1.2.3.4` 被拒 400；`1.3.0` 写入成功 | 通过 |
| 回归 | 电量 101 仍被拒 400 | 通过 |
| 升级链路 | 检查升级得 1.4.2、发起升级、下载中 60%、重复发起 409 | 通过 |
| 成功态一致性 | 上报 `1.2.0`（与目标不符）400、`latest`（格式非法）400、`1.4.2` 通过并写回 | 通过 |
| 解绑 | 置离线、升级置 FAILED、原因含「解绑」、响应不含凭证 | 通过 |
| 解绑后旧凭证 | 上报 401、查升级 401、报进度 401 | 通过 |
| 解绑后重绑 | 用户 B 绑定成功、历史任务均已结束、重新发起升级 201（不再 409） | 通过 |
| 凭证轮换 | 旧凭证 401、新凭证上报成功 | 通过 |
| 管理端解绑 | 强制解绑成功、`userId` 置空、凭证失效 401 | 通过 |
| 残留凭证 | 未绑定设备持残留凭证 401；重新绑定后残留凭证 401；重新签发后上报成功 | 通过 |
| 脏版本号 | 库内版本置 `unknown-build` 后仍判定可升级并给出 1.4.2 | 通过 |
| SN 校验 | 含空格被拒 400；首尾空格通过且已去除 | 通过 |

### 未完成项

- **管理端接口无角色校验（本轮新发现，未修）**：`AdminController` 仅挂 `JwtAuthGuard`，
  任意登录用户都可调用 `/admin/*`，包括强制解绑他人设备、发布固件、审核穿搭。
  本轮为控制范围未改动，需先确认管理端鉴权设计（角色字段或管理员名单），列为下轮最高优先级。
- **设备凭证仍无过期与吊销机制**：解绑与重绑已能作废凭证，但凭证本身长期有效，
  缺少独立吊销入口与有效期字段。
- **单测仅覆盖纯函数与 DTO**：`releaseDevice` 事务、状态流转等 service 层逻辑仍依赖运行时端到端实测。
- **超时回收仍为惰性触发**：无人访问升级接口时超时任务不会被清理。
- **固件包实际下发未做**：仍只存 `fileUrl`。
- **SN 字符集收紧的兼容性**：若真实硬件 SN 含点号等字符，需按实际编码放宽 `SN_PATTERN`。
- **设备数据同步接口仍缺**：原型中无对应界面，本轮未臆造接口与数据模型。

### 下轮计划

1. 为管理端补角色校验，并补越权用例（普通用户访问 `/admin/*` 应 403）
2. 设备凭证增加有效期与吊销入口，鉴权时判定过期
3. 为 service 层补单测（解绑事务、升级状态流转、版本兜底）
4. 评估超时回收改为定时任务

---

## 第 4 轮 · 2026-12-08 15:40

### 运行环境

本地电脑 LICC-BG-N1（Windows，Node v22.23.2），本地已装依赖且有 GitHub git 凭据，
本轮开发、验证、提交、推送全部在本地完成。仓库既有 `dev.db` 未触碰，验证用临时库
`%TEMP%\dw-verify\round4.db`。

### 本轮问题

**问题 1：管理端接口无角色校验，任意登录用户可操作后台**（承接第 3 轮下轮计划第 1 条）

`AdminController` 仅挂 `JwtAuthGuard`，任何登录用户都能调用 `/admin/*`：
强制解绑他人设备、发布固件、审核穿搭、封禁用户。原型审查第 5 轮（`docs/audit_log.md`）
把它标为「与 Web-⑨ 角色权限画板承诺完全相反，且属越权风险」。

**问题 2：首页穿搭墙、他人穿搭详情、博主主页三个接口不存在**（原型审查第 5 轮阻塞级缺口）

- `GET /outfit` 的 where 固定为 `{ userId }`，只返回本人；全站没有任何「公开穿搭流」接口，
  原型 ① 首页穿搭墙无数据来源；
- `GET /outfit/:id` 走 `getOwned`，非本人一律 404，原型 ⑦ 穿搭详情（他人穿搭）打不开；
- 无 `GET /users/:id`，原型 ㉘ 博主主页（资料 / 穿搭数 / 粉丝数 / 关注数 / 是否已关注）无接口。

评论、点赞、收藏已支持他人已发布穿搭（`comment.service` 只校验发布与审核状态，不校验归属），
因此补齐读取侧即可打通社区链路。

### 已修正

**问题 1：角色模型 + 角色守卫**

- `packages/shared/src/enums.ts` 新增 `UserRole`（USER / ADMIN）
- `packages/shared/src/models.ts` 的 `User` 增加 `role: UserRole`
- `schema.prisma` 的 `User` 增加 `role String @default("USER")`；新增迁移
  `20261208154500_add_user_role`，仅一条 `ADD COLUMN ... NOT NULL DEFAULT 'USER'`，
  既有用户一律为普通用户，不删除、不改写既有数据
- 新增 `auth/roles.decorator.ts`（`@Roles(...)`）与 `auth/roles.guard.ts`（`RolesGuard`）：
  未声明角色时放行；已登录但角色不匹配返回 403；未登录返回 401
- `auth/jwt.strategy.ts` 的 `RequestUser` 增加 `role`，**每次请求回查数据库取角色**，
  管理员被降权后旧 token 立即失效，无需等 token 过期
- `admin.controller.ts` 改为 `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(UserRole.ADMIN)`，
  覆盖全部 17 个管理端路由
- `prisma/seed.ts` 新增管理员账号 `13900000000`（角色 ADMIN，密码与其余 seed 用户一致），
  并纳入 seed 清理作用域

**问题 2：公开读取链路**

- `packages/shared/src/enums.ts` 新增 `isPublicOutfit()`：统一「已发布 + 审核通过」判定，
  避免各模块各写一份导致口径漂移；`comment.service` 的同类判断本轮未改动（保持既有行为）
- 新增 `outfit/outfit-visibility.ts` 的 `canViewOutfit(viewerId, outfit)`：
  本人任意状态可读，他人仅公开可读
- `outfit.service.ts`：
  - `findOne` 改为「本人任意状态可读，他人仅公开可读」，不可见统一 404，不暴露存在性；
    `update` / `remove` 仍用 `getOwned`，**放宽读取的同时写操作权限不变**
  - 新增 `findPublicFeed`：强制 `isPublished=true + auditStatus=APPROVED`，
    **忽略入参中的 `isPublished` / `auditStatus`**，防止客户端越权拉取未审核内容；
    按 `createdAt` 倒序，返回带作者摘要的 `PublicOutfitVo`
- `outfit.controller.ts` 新增 `GET /outfit/feed`，声明在 `@Get(':id')` 之前，避免被当成 id 匹配
- `users.service.ts` / `users.controller.ts` 新增：
  - `GET /users/:id` 公开资料：昵称、头像、签名、城市、风格、注册时间 + 公开穿搭数、粉丝数、
    关注数、是否已关注；**不含手机号、密码哈希、微信/Apple 标识、账号状态**；查看自己时
    `isFollowing` 恒为 false
  - `GET /users/:id/outfits` 他人公开穿搭分页（含作者摘要）
  - `:id` 路由声明在 `profile` 之后，`/users/profile` 不被抢占
- `packages/shared/src/models.ts` 新增 `UserBrief`、`PublicUserProfileVo`、`PublicOutfitVo`

**新增单测（2 个文件，11 例）**

- `auth/roles.guard.spec.ts`：未声明角色放行、角色不匹配 403、未登录 401、多角色放行、空数组不限制
- `outfit/outfit-visibility.spec.ts`：`isPublicOutfit` 6 组合矩阵、本人任意状态可读、
  他人仅公开可读、待审核/被拒/未发布均不可读
- `apps/api/package.json` 的 `test` 脚本串入上述两个文件

### 修改文件

| 文件 | 变更 |
|---|---|
| `packages/shared/src/enums.ts` | 新增 `UserRole`、`isPublicOutfit()` |
| `packages/shared/src/models.ts` | `User.role`；新增 `UserBrief` / `PublicUserProfileVo` / `PublicOutfitVo` |
| `apps/api/prisma/schema.prisma` | `User.role` |
| `apps/api/prisma/migrations/20261208154500_add_user_role/migration.sql` | 新增 |
| `apps/api/prisma/seed.ts` | 管理员账号 + 清理作用域 |
| `apps/api/src/auth/roles.decorator.ts` | 新增 |
| `apps/api/src/auth/roles.guard.ts` | 新增 |
| `apps/api/src/auth/roles.guard.spec.ts` | 新增 |
| `apps/api/src/auth/jwt.strategy.ts` | `RequestUser.role`，角色回查数据库 |
| `apps/api/src/admin/admin.controller.ts` | 挂 `RolesGuard` + `@Roles(ADMIN)` |
| `apps/api/src/outfit/outfit-visibility.ts` | 新增 |
| `apps/api/src/outfit/outfit-visibility.spec.ts` | 新增 |
| `apps/api/src/outfit/outfit.service.ts` | `findOne` 可见性放宽、新增 `findPublicFeed` |
| `apps/api/src/outfit/outfit.controller.ts` | 新增 `GET /outfit/feed` |
| `apps/api/src/users/users.service.ts` | 新增公开资料与他人穿搭列表 |
| `apps/api/src/users/users.controller.ts` | 新增 `GET /users/:id`、`GET /users/:id/outfits` |
| `apps/api/package.json` | `test` 脚本新增 2 个文件 |

### 验证结果

**编译与类型检查**

| 项 | 结果 |
|---|---|
| `npm run build --workspace @dw/shared` | 通过 |
| `npm run prisma:generate --workspace @dw/api` | 通过（Prisma Client v5.22.0） |
| `npm run typecheck --workspace @dw/api` | 通过，退出码 0 |
| `npm run build --workspace @dw/api` | 通过，`dist/src/main.js`、`auth/roles.guard.js`、`outfit/outfit-visibility.js` 均产出 |

**单元测试（`npm run test --workspace @dw/api`）**

| 文件 | 用例 | 通过 | 失败 |
|---|---|---|---|
| `version.util.spec.ts` | 5 | 5 | 0 |
| `upgrade-state-machine.spec.ts` | 6 | 6 | 0 |
| `device-dto.spec.ts` | 11 | 11 | 0 |
| `roles.guard.spec.ts` | 6 | 6 | 0 |
| `outfit-visibility.spec.ts` | 5 | 5 | 0 |
| 合计 | 33 | 33 | 0 |

**迁移可执行性**

临时库 `%TEMP%\dw-verify\round4.db` 执行 `prisma migrate deploy`，6 个迁移全部成功应用
（含本轮 `20261208154500_add_user_role`）；随后 `npm run seed` 成功，用户计数 6（含管理员）。

**运行时端到端实测（39 项断言，全部通过）**

以 `PORT=3999`、`JWT_SECRET=verify-secret-round4` 启动服务后用真实 HTTP 请求验证。
启动日志确认新增路由 `/api/outfit/feed`、`/api/users/:id`、`/api/users/:id/outfits` 均已映射。

| 分组 | 场景 | 结果 |
|---|---|---|
| 角色校验 | 未登录 401；普通用户访问 dashboard / users / firmware / 强制解绑 均 403；管理员 200 | 通过 |
| 角色实时性 | 管理员降权后同一 token 立即 403，恢复角色后重新可用 | 通过 |
| 社区流 | 返回 3 条公开穿搭、含作者摘要、不含密码哈希、全部为已发布且审核通过 | 通过 |
| 社区流越权 | 传 `isPublished=false&auditStatus=PENDING` 仍只返回公开内容 | 通过 |
| 他人详情 | 公开 200（含单品明细）、待审核 404、未发布 404、不存在 404 | 通过 |
| 本人详情 | 本人读取自己未发布穿搭 200 | 通过 |
| 写权限未放宽 | 他人删除 / 修改他人穿搭仍 404 | 通过 |
| 回归 | 个人穿搭列表仍只返回本人 3 条 | 通过 |
| 博主主页 | 公开资料 200、穿搭数只统计公开（1）、粉丝/关注数、isFollowing、不含手机号与密码哈希 | 通过 |
| 博主主页 | 查看自己 isFollowing=false；他人穿搭列表只返回公开 1 条；分页生效 | 通过 |
| 路由顺序 | `/users/profile` 未被 `:id` 抢占；不存在的用户与其穿搭列表均 404 | 通过 |
| 边界 | 封禁用户主页仍可读公开资料 | 通过 |

### 未完成项

- **登录契约冲突未处理**（原型审查第 5 轮阻塞级）：原型 ⑳ 为「手机号 + 验证码」，
  后端 `LoginDto` 为「手机号 + 密码」且无发验证码接口。补验证码登录需短信网关方案，
  属产品与基础设施决策，本轮未臆造接口。
- **Web 管理端需改用管理员账号登录**：`apps/web-admin` 本轮不可改（任务限定仅 `apps/api`
  与 `packages/shared`），若仍用普通账号登录，管理端全部接口将返回 403，需前端任务配合。
  seed 管理员账号为 `13900000000`，密码与其余 seed 用户一致。
- **角色只有 USER / ADMIN 两档**，无原型 Web-⑨ 画出的细粒度权限矩阵；无审计日志（Web-⑩）。
- **社区流仅按发布时间倒序**，无推荐排序、无游标分页；原型 ③ AI 穿搭推荐仍无接口。
- **字段缺口未补**（原型审查第 5 轮第一节）：`Clothing.lastWornAt`、`wearCount` 写入口、
  `purchaseDate`、转卖价、`Notification.refId`、通知设置、账号注销与绑定、评论点赞等。
- **设备凭证仍无有效期与吊销入口**（第 3 轮遗留）。
- **单测仍只覆盖纯函数、DTO 与守卫**，service 层事务逻辑依赖运行时端到端实测。
- **超时回收仍为惰性触发**；固件包实际下发未做。

### 下轮计划

1. 与产品确认登录方式后补齐：验证码登录接口（需短信网关）或将原型改为密码登录并补注册页
2. 补 `Clothing.lastWornAt` 与 `wearCount` 递增入口，支撑原型 ⑥⑬⑰㊴ 的「没穿」类统计
3. 设备凭证增加有效期与吊销入口，鉴权时判定过期
4. 为 service 层补单测（解绑事务、升级状态流转、公开流过滤）

---

## 第 5 轮 · 2026-12-08 16:40

### 运行环境

本地电脑 LICC-BG-N1（Windows，Node v22.23.2），本地已装依赖且有 GitHub git 凭据，
开发、验证、提交、推送全部在本地完成。仓库既有 `dev.db` 未触碰，验证用临时库
`%TEMP%\dw-verify\round5.db`（本轮重新 `migrate deploy` + `seed` 重建）。

### 本轮问题

**问题 1：通知模块只有读接口，全站没有任何业务写入方；且无跳转字段（原型审查 #11 + 本轮新发现）**

`NotificationService` 只有列表、未读数、单条已读、全部已读四个读接口。全仓搜索
`prisma.notification.create*` 只命中 `prisma/seed.ts`——评论、点赞、收藏、关注、审核
结果都不产生通知。也就是说除 seed 造的数据外，线上 ⑬ 通知页永远是空的，未读数恒为 0，
「全部已读」也没有意义。同时 `Notification` 无 `refType` / `refId`，原型 ⑬ 四条通知
即使有数据也点不动（原型审查第 5 轮第 11 项、第 6 轮未修正项均记为「后端亦无字段」）。

**问题 2：衣物穿着数据链路缺失（原型审查 #12 / #13 / #14 / #16）**

- `Clothing` 无 `lastWornAt`：⑬⑰㊴ 的「30 天没穿」「超 60 天没穿」无法计算；
- `wearCount` 只读：`CreateClothingDto` / `UpdateClothingDto` 都没有该字段，也没有递增入口，
  ⑥ 显示的「穿着 12 次」永远是初始值；
- 无 `purchaseDate`：⑥ 的「购入时间 2025-03」无字段可存；
- `QueryClothingDto` 无颜色与穿着频率筛选：⑭ 筛选页的「颜色」「穿着频率」两组条件无接口支撑。

**问题 3：设备凭证无有效期与吊销入口（第 3、4 轮连续遗留，安全）**

凭证自签发后长期有效，只能靠重新签发轮换。设备丢失或疑似泄露时，属主没有任何主动
作废手段；凭证也没有到期时间，无法做周期性强制重签。

### 已修正

**问题 1：通知写入链路 + 跳转字段**

- `packages/shared/src/enums.ts` 新增 `NotificationRefType`
  （OUTFIT / COMMENT / CLOTHING / DEVICE / USER / FEEDBACK）
- `schema.prisma` 的 `Notification` 增加 `refType`、`refId`（均可空）；
  `packages/shared/src/models.ts` 的 `Notification` 同步两字段
- `notification.service.ts` 新增 `create()`（内部写入）与 `notify()`（业务事件触发）：
  - `notify` 先用 `shouldNotify()` 过滤自发自收（自己给自己点赞、评论、关注不通知）
  - 写入失败只记 `Logger.error`、不抛异常：通知是附属数据，不能因其失败让已提交成功的
    评论、点赞整体报错
- 新增 `notification/notification.util.ts` 的 `shouldNotify()` 纯函数
- 接入 4 个业务触发点（均在主事务提交后发送）：

| 触发点 | 接收者 | 标题 | refType / refId |
|---|---|---|---|
| `comment.service.create` | 穿搭作者 | `{昵称} 评论了你的穿搭` | OUTFIT / outfitId |
| `comment.service.create`（回复） | 父评论作者 | `{昵称} 回复了你的评论` | OUTFIT / outfitId |
| `interaction.service.like` | 穿搭作者 | `{昵称} 赞了你的穿搭` | OUTFIT / outfitId |
| `interaction.service.favorite` | 穿搭作者 | `{昵称} 收藏了你的穿搭` | OUTFIT / outfitId |
| `interaction.service.follow` | 被关注者 | `{昵称} 关注了你` | USER / 关注者 id |
| `admin.service.auditOutfit` | 穿搭作者 | `你的穿搭已通过审核` / `未通过审核` | OUTFIT / outfitId |

- 幂等与去重：点赞、收藏、关注仅在**首次**建立关系时通知（重复调用不重复发）；
  审核仅在 `auditStatus` **真正变化**时通知；回复时若父评论作者就是穿搭作者，只发 1 条
- `NotificationModule` 导出 `NotificationService`；`CommentModule` / `InteractionModule` /
  `AdminModule` 引入该模块
- `interaction.service.ts` 的 `requireOutfit` 改为 `requireOutfitAuthor`（返回作者 id），
  新增 `actorName()` 取触发者昵称（用户已不存在时兜底「有人」）

**问题 2：衣物穿着数据链路**

- `schema.prisma` 的 `Clothing` 增加 `purchaseDate`、`lastWornAt`（均可空）与
  `@@index([userId, lastWornAt])`；`packages/shared` 的 `Clothing` / `AdminClothingVo` 同步
- 新增 `POST /clothing/:id/wear`（`WearClothingDto`）：`wearCount + 1` 并写 `lastWornAt`；
  `wornAt` 缺省取当前时间，不允许记到未来（容忍 1 分钟客户端时钟偏差）；
  **不接受客户端传 `wearCount`**（`forbidNonWhitelisted` 拦截），穿着次数只能由该接口增长
- 新增 `clothing/clothing-wear.util.ts` 纯函数：`idleCutoff()`（N 天没穿的分界点）、
  `parsePastDate()`（过去时间解析，穿着与购入共用）
- `QueryClothingDto` 新增 `idleDays`（1–3650，返回「至少 N 天没穿」的衣物，
  `lastWornAt` 为空即从未穿过的一并计入）与 `color`（精确筛选）
- `CreateClothingDto` 新增 `purchaseDate`（`UpdateClothingDto` 经 `PartialType` 继承）；
  service 侧拒绝未来时间
- `admin.service.toAdminClothingVo` 补两个新字段

**问题 3：设备凭证有效期与吊销**

- `schema.prisma` 的 `Device` 增加 `deviceTokenExpiresAt`（可空，null 视为长期有效以兼容历史凭证）
- 新增 `device/utils/token-ttl.util.ts` 纯函数：`resolveTokenTtlDays()`（环境变量
  `DEVICE_TOKEN_TTL_DAYS`，默认 90 天，非法值回退默认）、`tokenExpiresAt()`、
  `isDeviceTokenExpired()`
- 签发凭证时写入 `deviceTokenExpiresAt` 并在 `DeviceCredentialVo` 返回 `expiresAt`
- `verifyDeviceCredentials` 增加过期判定：过期与错误凭证**同样返回 401**，
  不向设备端暴露「已过期」细节
- 新增 `DELETE /devices/:id/credentials` 吊销接口（幂等）：清空 token / 签发时间 / 过期时间
- 解绑（`releaseDevice`）与重新绑定空闲设备时同步清空 `deviceTokenExpiresAt`

### 修改文件

| 文件 | 变更 |
|---|---|
| `packages/shared/src/enums.ts` | 新增 `NotificationRefType` |
| `packages/shared/src/models.ts` | `Clothing` / `AdminClothingVo` 加两字段；`Notification` 加 `refType` / `refId`；`DeviceCredentialVo` 加 `expiresAt` |
| `apps/api/prisma/schema.prisma` | `Clothing.purchaseDate` / `lastWornAt` + 索引；`Notification.refType` / `refId`；`Device.deviceTokenExpiresAt` |
| `apps/api/prisma/migrations/20261208170000_add_wear_notification_ref_token_expiry/migration.sql` | 新增（5 条 ADD COLUMN + 1 条 CREATE INDEX） |
| `apps/api/prisma/seed.ts` | 新增未穿过的「驼色羊毛大衣」；补 15 件衣物的 `lastWornAt` / `purchaseDate`；设备凭证补 `deviceTokenExpiresAt`；通知补 `refType` / `refId` |
| `apps/api/src/clothing/clothing-wear.util.ts` | 新增 |
| `apps/api/src/clothing/clothing-wear.spec.ts` | 新增（11 例） |
| `apps/api/src/clothing/dto/wear-clothing.dto.ts` | 新增 |
| `apps/api/src/clothing/dto/create-clothing.dto.ts` | 新增 `purchaseDate` |
| `apps/api/src/clothing/dto/query-clothing.dto.ts` | 新增 `idleDays` / `color` |
| `apps/api/src/clothing/clothing.service.ts` | 穿着记录、闲置与颜色筛选、购入时间校验 |
| `apps/api/src/clothing/clothing.controller.ts` | 新增 `POST :id/wear` |
| `apps/api/src/notification/notification.util.ts` | 新增 |
| `apps/api/src/notification/notification.util.spec.ts` | 新增（3 例） |
| `apps/api/src/notification/notification.service.ts` | 新增 `create` / `notify`，视图补 `refType` / `refId` |
| `apps/api/src/notification/notification.module.ts` | 导出 `NotificationService` |
| `apps/api/src/comment/comment.module.ts` / `comment.service.ts` | 引入通知模块；评论与回复通知 |
| `apps/api/src/interaction/interaction.module.ts` / `interaction.service.ts` | 引入通知模块；点赞 / 收藏 / 关注通知 |
| `apps/api/src/admin/admin.module.ts` / `admin.service.ts` | 引入通知模块；审核结果通知；管理端衣物视图补字段 |
| `apps/api/src/device/utils/token-ttl.util.ts` | 新增 |
| `apps/api/src/device/utils/token-ttl.spec.ts` | 新增（6 例） |
| `apps/api/src/device/device.service.ts` | 凭证有效期、过期判定、吊销接口 |
| `apps/api/src/device/device.controller.ts` | 新增 `DELETE devices/:id/credentials` |
| `apps/api/package.json` | `test` 脚本新增 3 个 spec |

### 验证结果

**编译与类型检查**

| 项 | 结果 |
|---|---|
| `npm run build --workspace @dw/shared` | 通过 |
| `npm run prisma:generate --workspace @dw/api` | 通过（Prisma Client v5.22.0） |
| `npm run typecheck --workspace @dw/api` | 通过，退出码 0 |
| `npm run build --workspace @dw/api` | 通过，`dist/src/main.js`、`clothing-wear.util.js`、`token-ttl.util.js`、`notification.util.js` 均产出 |

**单元测试（`npm run test --workspace @dw/api`）**

| 文件 | 用例 | 通过 | 失败 |
|---|---|---|---|
| `version.util.spec.ts` | 5 | 5 | 0 |
| `upgrade-state-machine.spec.ts` | 6 | 6 | 0 |
| `device-dto.spec.ts` | 11 | 11 | 0 |
| `token-ttl.spec.ts`（本轮新增） | 6 | 6 | 0 |
| `roles.guard.spec.ts` | 6 | 6 | 0 |
| `outfit-visibility.spec.ts` | 5 | 5 | 0 |
| `clothing-wear.spec.ts`（本轮新增） | 11 | 11 | 0 |
| `notification.util.spec.ts`（本轮新增） | 3 | 3 | 0 |
| 合计 | 53 | 53 | 0 |

**迁移可执行性**

临时库 `%TEMP%\dw-verify\round5.db` 执行 `prisma migrate deploy`，7 个迁移全部成功应用
（含本轮 `20261208170000_add_wear_notification_ref_token_expiry`）；随后 `npm run seed` 成功，
衣物计数 9（seed 原有 8 件 + 新增未穿 1 件）。

**运行时端到端实测（57 项断言，全部通过）**

以 `PORT=3999`、`JWT_SECRET=verify-secret-round5`、`UPGRADE_TIMEOUT_MINUTES=30` 启动服务后
用真实 HTTP 请求验证。启动日志确认新增路由 `/api/clothing/:id/wear`（POST）、
`/api/devices/:id/credentials`（DELETE）均已映射；服务日志中无「通知写入失败」记录。

| 分组 | 场景 | 结果 |
|---|---|---|
| 穿着数据 | 衣物列表 9 件均含 `lastWornAt` / `purchaseDate` | 通过 |
| 闲置筛选 | `idleDays=30` 返回 4 件（45/75/90 天未穿 + 从未穿），均满足早于分界点 | 通过 |
| 闲置筛选 | `idleDays=60` 返回 3 件；3 天前穿过的开衫不在 30 天结果内 | 通过 |
| 闲置筛选 | `idleDays=0` 被拒 400 | 通过 |
| 记录穿着 | 空入参 `wearCount` 0→1 且写 `lastWornAt`；穿过后退出 30 天没穿列表 | 通过 |
| 记录穿着 | 未来时间 400、非法格式 400、30 秒时钟偏差放行、未声明 `wearCount` 400 | 通过 |
| 记录穿着 | 越权穿他人衣物 404 | 通过 |
| 颜色筛选 | `color=米白` 精确返回 1 件 | 通过 |
| 购入时间 | 未来时间 400、合法值写入并可在详情读到 | 通过 |
| 点赞通知 | 首次点赞 +1（refType=OUTFIT、refId=o1、标题含昵称）；重复点赞不重复；自赞不通知 | 通过 |
| 评论通知 | 评论 +1 并带跳转字段；自评不通知；回复时父评论作者即穿搭作者只 +1 | 通过 |
| 评论通知 | 他人评论 u2 的穿搭，u2 通知 +1 | 通过 |
| 关注通知 | 首次关注 +1（refType=USER、refId=关注者）；重复关注不重复 | 通过 |
| 审核通知 | 通过 +1、重复审核同状态不再通知、驳回同样通知（type=SYSTEM） | 通过 |
| 通知读取 | 未读数、单条已读可用；他人标记我的通知 404 | 通过 |
| 凭证有效期 | 签发返回 64 位 hex 与 `expiresAt`（TTL 90 天）；有效凭证上报 200 | 通过 |
| 凭证有效期 | 库内过期时间改到昨天后，设备上报与查询升级均 401 | 通过 |
| 凭证吊销 | 吊销成功且响应不含凭证；吊销后上报 401；重复吊销幂等 200；越权吊销 404 | 通过 |
| 凭证轮换 | 重新签发后新凭证 200、旧凭证 401 | 通过 |
| 回归 | 解绑后凭证失效 401 | 通过 |

说明：首轮执行时有 1 项断言失败，原因是验证脚本把关注接口的返回码写成了 201，
而该接口带 `@HttpCode(HttpStatus.OK)` 实际返回 200；产品行为本身正确（通知数 8→9）。
修正断言后重置临时库重跑，57 项全部通过。

### 未完成项

- **登录契约冲突仍未处理**（原型审查第 5 轮第 1、2 项，阻塞级）：原型 ⑳ 为「手机号 + 验证码」，
  后端 `LoginDto` 为「手机号 + 密码」且无发验证码接口。需产品决策，本轮未臆造接口。
- **通知无推送通道**：本轮只补齐站内通知写入与跳转字段，未做推送（APNs / 厂商通道 / 短信）；
  也未做通知设置（原型 ㊵ 六项开关 + 免打扰时段）。
- **通知去重仅按事件**：同一用户对同一穿搭反复「取消再点赞」会产生多条通知，未做聚合。
- **`Clothing` 仍无转卖价**（原型 ㉝ 二手转卖价）、无 `wearCount` 手工修正入口（按设计只能递增）。
- **「N 天没穿」把从未穿过的衣物一并计入**：新购入当天的衣物也会出现在结果里，
  若产品要区分「新买未穿」与「闲置」，需增加 `purchaseDate` 参与判定。
- **设备凭证过期后无自动续期**：设备端需由属主重新签发，未做设备端自助续签流程。
- **单测仍只覆盖纯函数、DTO 与守卫**：service 层事务与通知写入依赖运行时端到端实测。
- **超时回收仍为惰性触发**；固件包实际下发未做。
- **角色只有 USER / ADMIN 两档**，无细粒度权限矩阵与审计日志（原型 Web-⑨ / Web-⑩）。
- **Web 管理端需改用管理员账号登录**（seed 管理员 `13900000000` / `123456`）。

### 下轮计划

1. 补原型 ㊵ 通知设置（用户级开关 + 免打扰时段）与通知聚合去重
2. 补 ㉝ 二手转卖价字段与 ㉛ 账号注销（7 天冷静期）接口
3. 为 service 层补单测（穿着记录、通知触发、凭证签发与吊销）
4. 继续与产品确认登录契约方向后补验证码登录或改造原型

