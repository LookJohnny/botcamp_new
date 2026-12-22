# S05 独立复核报告 #4（s05-rev4）：S05-A3 中断/冷重启/故障恢复幂等与 S05-A6 真实升级及回退演练

- **复核日期**：2026-12-22（Mac mini 本地回环隔离环境）
- **冻结提交**：`62809ee1a0f71cab17e99e49abbfd48982d1f466`（父版 `98e7166a190db83f119c0b7f0bfc030d76882893`，树 `35cb63fac6b133b61854c42245fcaf54c1801f45`）
- **运行环境**：Node.js `v24.23.0`（`node:sqlite`）、默认 SQLite WAL（经正式 `src/setup.ts` 建站，无手工补打 `PRAGMA journal_mode=WAL`）、隔离副本 `../../s05-62809ee1-macmini/repo-rev4`（只读未改）、父版只读导出 `../../s05-62809ee1-macmini/parent-base`（只读未改）
- **复核范围**：原卡 `S05-A3`（中断与恢复）与 `S05-A6`（真实父版升级与完整回退演练），严格按 `prep/s05/01-原卡七行与S05-R01判定基准.md`、`02-核心边界与独立账本核对方法.md` 与 `msg-redacted` 附记口径判定。

---

## 一、总体结论与证据分层

| 条款 | 结论 | 阻断缺陷数 | 非阻断观察数 | 缺证数 | 覆盖进程与存储 |
|---|---|---:|---:|---:|---|
| **S05-A3（中断与恢复）** | **通过（PASS）** | 0 | 2 | 0 | 默认 SQLite WAL；单进程（1）与双独立服务进程（2）+ HTTP / CLI / stdio MCP |
| **S05-A6（升级与回退）** | **通过（PASS）** | 0 | 1（测试环境瞬态） | 0 | 真实父版 v9（WAL 与 DELETE）→ 冻结版 v10（WAL）；双独立服务进程（2）完整回退演练 |

### 实测层与未测边界分列（不跨层代签）
1. **真实业务与持久化层（已实测）**：真实 `src/setup.ts` 建站、真实 `src/server.ts` 单/双独立进程、真实 `src/cli.ts` 与 `src/mcp.ts` 入口、真实 `parent-base`（schema v9）数据生产与冻结版（schema v10）升级/备份、真实 SQLite WAL 持久化与完整性校验、真实 `src/binding.ts` 文件系统权限/软硬链/长度/内容校验。
2. **协议与无网进程替身层（已实测，仅证控制与派发链路）**：本地无网无密钥可执行替身（`scripts/stub-claude.mjs` + `scripts/stub-auth.sh`，`0o700`）+ 独立见证日志 `stub-witness.ndjson`，支持按标签延迟、信号阻塞及忽略 `SIGTERM` 迟答测试；**不代表**真实外部大模型质量或真实云端账号。
3. **本项未覆盖边界（不代签）**：真实外部 LLM 推理与计费、真实云端/CLI 登录凭据、物理真机触控、云端 PostgreSQL、千并发独占压测（由常驻 QA 另行独占执行）。

---

## 二、独立实测命令与退出码汇总

全部脚本均独立编写于 `../../s05-62809ee1-macmini/rev4-evidence/scripts/`，命令前均 `source $BOTCAMP_ENV`：

| 套件 | 命令 | 退出码 | 覆盖条目 | 原始证据 |
|---|---|---:|---|---|
| Suite 1 | `node .../scripts/suite1-a3-cold-restart.mjs` | `0` | S05-A3 默认 WAL 建站、单/双进程三态冷重启 | `suite1.log`, `suite1-result.json` |
| Suite 2 | `node .../scripts/suite2-a3-retry-concurrency-faults.mjs` | `0` | S05-A3 丢响应重试（A/B/CLI/MCP/冷重启）、16 路同键并发、密钥 11 类篡改、回滚与 SIGKILL | `suite2.log`, `suite2-result.json` |
| Suite 2b | `node .../scripts/suite2b-readonly-db.mjs` | `0` | S05-A3 只读库文件（0444）拒启、SQLite `query_only=ON` / 只读句柄写入回滚与 `bind` 核查 | `suite2b.log`, `suite2b-result.json` |
| Suite 3 | `node .../scripts/suite3-a6-upgrade-and-rollback.mjs` | `0` | S05-A6 真实父版 v9 产数、WAL/DELETE v9→v10 升级、DELETE v10→WAL、中断保护、双进程回退演练 | `suite3.log`, `suite3-result.json` |

---

## 三、S05-A3 独立验收明细（中断、冷重启、幂等与故障注入）

### 3.1 默认 SQLite WAL 与三态冷重启（Suite 1，单进程=1 / 双进程=2）

1. **正式建站默认 WAL（T1.1a / T1.1b）**：
   - 运行 `BC_DATA=.../runs/s1-cold-restart node .../repo-rev4/src/setup.ts` 后即刻只读核查：`PRAGMA journal_mode = wal`、`user_version = 1`、`integrity_check = ok`、`foreign_key_check = []`。
   - 首次单进程 `server.ts` 启动后自动初始化至 `user_version = 10`、`journal_mode = wal`、`integrity_check = ok`、`foreign_key_check = []`，`local_device` 为 `state='active', generation=1`。
   - 双进程（A + B）基线交付覆盖 `assisted`（`task.submit organize`、`task.review`）与 `revision`（`task.revise rewrite`）双路径（T1.2，各 1 次替身见证）。
2. **态 1：`paused` 且 `confirmedAt === null` 冷重启（T1.3a 单进程 / T1.3b 双进程）**：
   - 进程 A 暂停后 `state='paused', generation=2, acceptedAt=1797942371801, confirmedAt=null`。
   - **单进程冷重启**并等待 1.2s：仍保持 `paused`、同 `generation=2`、同 `acceptedAt`、`confirmedAt=null`（不伪造确认）。
   - **双进程（A 无执行端 + B 挂执行端）冷重启**：在 B 启动后首轮 750ms `watch` 触发前同时查询 A/B 状态并向 B 发起 `task.submit organize` 与 `task.revise rewrite` → 确认派发前后 `confirmedAt` 均为 `null`，B 立即返回 `409 paused`，替身执行增量 = **0**。
3. **态 2：`paused` 且 `confirmedAt !== null` 冷重启（T1.4，单进程 & 双进程）**：
   - 待执行端确认后记录 `confirmedAt = 1797942374102`（`>= acceptedAt`），`device_events` 仅 1 条 `confirmed` 事件。
   - 彻底关闭双进程并核实 PID 退出后，分别执行**双进程冷重启**（等待 1.6s 覆盖 2+ 个 `watch` 周期）与**单进程冷重启**：重启前后 `state='paused'`、`generation=2`、`acceptedAt=1797942371801`、`confirmedAt=1797942374102` **完全一致**，`confirmed` 事件仍为 1 条，A/B 均拒派 `409 paused`（替身增量 = 0），已确认约束绝不解除或回退。
4. **态 3：`unbound` 冷重启与历史字节保留（T1.5，双进程）**：
   - 恢复至 `gen=3` 后先创建一个 `ready` 未确认预览（`task.continue`）并发起一笔在途 `organize` 调用，同时计算历史 7 表（`tasks/messages/versions/files/reviews/receipts/progress`）SHA-256 = `b71a214a325573d4a3047a8bb7624b8fb6f8589243c1ede533733bced175d775`。
   - 进程 B 执行 `unbind`（`gen=4`）：在途调用释放后被拒 `unbound` 且租约落入 `outcome='discarded'`，解绑前 `ready` 预览无法确认（`stale`），`local_device.credential = NULL`。
   - 彻底关闭双进程并冷重启（等待 1.6s）：A/B 均保持 `state='unbound', generation=4, confirmedAt=null`，未静默新建 `.token` 文件；新派发被拒 `409 unbound`，`resume` 被拒 `409 conflict`，旧 `ready` 预览继续被拒 `stale`，替身增量 = 0；冷重启后历史 7 表 SHA-256 仍为 **`b71a214a325573d4a3047a8bb7624b8fb6f8589243c1ede533733bced175d775`**（字节与行数完全一致：`tasks=2, messages=8, versions=4, files=4, reviews=1, receipts=6, progress=5`），且 `task.read`/`review.read`/本地 `save` 保持可用；`journal_mode=wal`、`integrity_check=ok`、`foreign_key_check=[]`。

### 3.2 丢响应重试、16 路同键并发、密钥篡改保护与异常回滚（Suite 2 + Suite 2b）

1. **服务端已提交但客户端强断 socket 丢响应重试（T2.1a / T2.1b）**：
   - **5 类 `device.control`（`pause`/`resume`/`cancel`/`unbind`/`bind`）**：全部通过原始 HTTP socket 发送后强制 `destroy()` 断连，核实 SQLite 已落库后，分别经 **同进程 A、另一进程 B、真实业务 CLI（`src/cli.ts`）、受限 stdio MCP（`src/mcp.ts`）以及双进程冷重启后** 以原 `requestKey` 重试 → 6 端返回完全一致原回执（同 `deviceId/generation/state/acceptedAt/receiptId`），`device_events` 仅 1 条、代次零重复推进、`bind` 仅生成 1 个新 `device-*.token`；同键异载荷一律 `409 conflict`；非机主（`b`/`writer`）借机主原键探测一律 `403 forbidden` 零泄露。
   - **合法业务派发/提交**：`task.submit(organize)`（运行 350ms、60ms 时强断 socket）、`task.revise(rewrite)`（`preview` 与 `confirm` 分别强断）、`task.review`（运行中强断）、`task.submit(save)` → 跨 A/B/CLI/MCP/冷重启重试均返回原 `receiptId/taskId/versionId`，独立替身见证各仅 **1 次启动**（`organize=1, rewrite=1, review=1`），零重复版本/复核/回执。
2. **16 路双进程 A/B 同键并发（T2.2a / T2.2b / T2.2c）**：
   - **同键同载荷（8 路打 A + 8 路打 B）**：依次对 `pause`/`resume`/`cancel`/`unbind`/`bind` 各发 16 路并发 → 每组 16/16 均返回 `200` 且响应体完全一致，代次仅推 1 次（`cancel` 不推代次），`device_events` 仅 1 条，`bind` 仅新建 1 个 `.token` 文件。
   - **同键异载荷（8 路打 A + 8 路打 B）**：
     - 轮次 1（8 路有效 `pause` + 8 路有效 `unbind` 同键）：`pause` 胜出，8 路 `pause` 返回一致原回执（1 次提交 + 7 次重放），8 路 `unbind` 全部返回 `409 conflict`，代次仅推 +1（6→7），事件仅 1 条。
     - 轮次 2（16 个互异载荷同键）：严格 1 路成功（`pause`），其余 15 路全部 `409 conflict`，代次仅推 +1，事件仅 1 条。
   - **16 路同键同载荷业务派发（`task.submit organize` 打 A/B）**：16/16 返回一致成功结果，独立替身见证严格仅启动 **1 次**，仅 1 条 `receipt`、1 条 `agent_calls`、1 条 `device_leases`。
3. **本机绑定密钥故障与篡改保护（`src/binding.ts`，T2.3）**：
   - 在隔离站点逐一注入 **11 类故障/篡改**：文件丢失（`missing_file`）、权限过宽（`0o644`、`0o640`）、长度不符（`0B`、`31B`、`33B`、`64B hex`）、替换为指向真实有效 32B `0o600` 密钥的软链接（`symlink`）、硬链接（`nlink=2`）、内容翻转 1 bit（`content_tampered_1bit`）、同名目录占位（`directory_in_place_of_key`）。
   - **全部 11 类结果完全一致**：
     - 活跃态 `task.submit(organize)` 与 `task.revise(rewrite)` 均 fail-closed 返回 **`503 disconnected`**；
     - 暂停后等待 >900ms，`watch()` 拒绝伪造确认（`confirmedAt === null`）；
     - `device.control(resume)` 均 fail-closed 返回 **`503 disconnected`**；
     - 独立替身启动增量 = **0**，丢失文件绝不静默重建；恢复原始完整 `0o600` 32B 文件后 `resume` 与派发正常恢复。
4. **异常中止与事务回滚（T2.4 / Suite 2b）**：
   - **只读数据库保护**：`chmod 0o444 site.sqlite` 后启动服务直接拒启（`exit=1`），原库哈希零变化；对数据库句柄置 `PRAGMA query_only=ON` 或只读句柄执行 `pause`/`unbind`/`bind`/`save` 全部返回 `unavailable` 且事务干净回滚（`isTransaction=false`），库零变化。
   - **`bind` 失败核查**：目录只读（`chmod 0o555`）时 `provision(db)` 失败，`bind` 返回 `503 unavailable`，`local_device` 维持 `unbound` 原代次，零新事件，零新 `.token` 文件；使用 SQLite `BEFORE INSERT` 触发器在 `provision(db)` 之后注入失败时，DB 事务原子回滚（维持 `unbound`、原 `deviceId`、原 `generation`、`device_events` 零新增），去除故障后以原 `requestKey` 重试 `bind` 与后续 `resume` 均成功（磁盘孤立未引用 `.token` 详见第五节非阻断观察 #1）。
   - **写事件/写回执注入失败**：对 `device_events`（`pause`）与 `receipts`（`save`/`organize`）注入 `ABORT` 触发器均返回 `503 unavailable`，零半份状态（零无回执任务/版本、零无事件控制变更）；且 `organize` 已落库 `ready` 候选后在写回执失败重试时直接复用 `ready` 候选完成交付，替身总执行仍为 **1 次**。
   - **在途硬杀 `SIGKILL`（T2.4e）**：在途租约进行中强杀进程 A 后重启，`journal_mode=wal`、`integrity_check=ok`、`foreign_key_check=[]`，零半份回执/任务；原 `requestKey` 重试返回 `503 unknown` 且替身增量 = 0；6s 租约超时后 `device.status` 如实呈报 `uncertain=1, expired=true`，且机主可补记 `cancel`（详见非阻断观察 #2）。

---

## 四、S05-A6 独立验收明细（真实父版升级与完整回退演练，Suite 3）

### 4.1 真实父版（`98e7166a` schema v9）造数与升级实测（T3.1 – T3.5）

1. **真实父版造数（T3.1）**：使用 `parent-base/src/setup.ts` 与 `parent-base/src/server.ts` 建立隔离站点 `runs/s3-v9-master`（`user_version=9, journal_mode=wal, integrity_check=ok, foreign_key_check=[]`），经真实 HTTP 接口产出：
   - 2 个任务、5 个版本（含 `save`/`append`/`replace`/`rewrite`/`organize`）、1 份带引证的已交付复核、7 份回执、10 条消息（历史 7 表 SHA-256 = `150cdd8e8accc13d2110616a95ea26be79999102f457e642ddf7e4848cc84104`，全库 22 表行级 SHA-256 = `57291f48ed31c9351b365256f93d02b30b5a51d4f46b73cfb6a75019bf873477`）；
   - 2 笔已提交 `ready` 未确认预览（`task.continue` on Task 1 V4、`task.revise rewrite` on Task 2 V1）；
   - 2 笔处于 `processing` 的真实遗留调用（`assisted` `organize` 与 `revision` `rewrite`，经在途强杀父版服务留存）。
2. **WAL 模式 v9 → 冻结版 v10（T3.2）** 与 **DELETE 模式 v9 → 冻结版 v10 WAL（T3.3）**：
   - 两者升级结果完全一致：
     - **只读预检与完整校验备份**：分别自动生成 `0o600` 备份文件（无残留 `.partial`）：
       - WAL v9 备份：`before-s05-ref-redacted.sqlite`（文件 SHA-256 = `8dc44bed686516b3d69489ea30020b030e73757325a48343cc0381f92aa0ddb7`，库内容 SHA-256 = `57291f48ed31c9351b365256f93d02b30b5a51d4f46b73cfb6a75019bf873477`，`user_version=9, integrity_check=ok`）
       - DELETE v9 备份：`before-s05-ref-redacted.sqlite`（文件 SHA-256 与上完全逐字节一致 = `8dc44bed686516b3d69489ea30020b030e73757325a48343cc0381f92aa0ddb7`，库内容 SHA-256 = `57291f48ed31c9351b365256f93d02b30b5a51d4f46b73cfb6a75019bf873477`）
     - **升级后状态**：均为默认 `journal_mode=wal`、`user_version=10`、`integrity_check=ok`、`foreign_key_check=[]`，`local_device` 初始化为 `active, generation=1` 且生成 32B `0o600` `device-<id>.token`。
     - **历史零损**：历史 7 表 SHA-256 升级前后完全一致（`150cdd8e8accc13d2110616a95ea26be79999102f457e642ddf7e4848cc84104`），`task.read`/`review.read` 正常可读。
     - **遗留 `processing` 调用零二次执行**：仅对 `state='ready'` 预建 `device_leases(outcome='submitted')`，未对 `state='processing'` 建租约；以原 `requestKey` 重试 2 笔遗留 `processing` 调用（`v9-proc-org` 返回 `503 unknown`，`v9-proc-rev` 返回 `200 processing`、头版推进后返回 `409 stale`），**替身启动增量 = 0**。
     - **`ready` 未确认预览保留可继续确认**：2 笔 v9 `ready` 预览（`task.continue` 产 Task 1 V5、`task.revise` 产 Task 2 V2）均确认成功，**替身启动增量 = 0**；随后发起的升级后新派发正常执行（替身启动 = 1）。
3. **DELETE 模式 v10 → WAL 转换备份（T3.4）**：
   - 将 v10 站点切为 `DELETE` 后启动冻结版 → 自动生成 `before-wal-ref-redacted.sqlite`（文件 SHA-256 = `4a3f78ab640fe5af11dc5e60ee1c9bcadd2aee8edcf848a05ca0faf5c95ddd60`，内容 SHA-256 = `e641c45e3036b65d7d6fe85d9282ce149d429a5409f9a020a326e0342e634de6`），转换后 `journal_mode=wal`、`integrity_check=ok`、`foreign_key_check=[]`、数据 SHA-256 零变化。
4. **升级异常中断与防静默建空库保护（T3.5）**：
   - 6 类反例全部拒绝启动（`exit=1`）并完好保护原库：`BC_DEVICE_OWNER=invalid`（保持 v9 原哈希，修复为 `a` 后顺利升至 v10）、只读目录 `0o555`（保持 v9 原哈希且无 `.partial` 残留）、缺失 `site.sqlite`（仅留 `site.id` 时拒绝启动且**未创建空 `site.sqlite`**）、损坏字节 `site.sqlite`、未来版本 `user_version=99`、篡改 `site.id`。

### 4.2 双进程隔离站点完整回退演练（T3.6，2 进程共享默认 WAL）

基线：在双进程（RB-A、RB-B）运行站点建立已确认控制历史（`gen=1 active confirmed` → `gen=2 pause confirmed` → `gen=3 resume confirmed`，8 条 `device_events`）与基线业务交付（任务 1 + 复核 1），同时挂起 2 笔真实在途任务（Call 1：`organize` on RB-A；Call 2：`rewrite` on RB-B，`inFlight=2, cancelled=0`）：

1. **① 先暂停派发**：RB-A 提交 `pause`（`gen=4`）；在 `confirmedAt === null` 窗口内立即向 RB-B 并发冲击 3 笔新派发（`organize`/`rewrite`/`review`），并在确认后再次冲击 RB-B → **4/4 全部返回 `409 paused`**，替身增量 = **0**；暂停期间 `inFlight=2, cancelled=0`（绝不自动替机主取消在途）。
2. **② 核对全部控制记录与业务历史留存**：`device_events` 前 8 条既有已确认记录逐条一致，历史 7 表 SHA-256 与演练前完全一致（`step2_historyHashMatched = true`）。
3. **③ 逐笔核清在途至 `inFlight=0`**：
   - 对 Call 1 执行 `device.control(cancel)` → 替身收 `SIGTERM` 终止，租约落入 `ended IS NOT NULL, outcome='discarded', cancelled IS NOT NULL`，零业务交付；
   - 放行 Call 2 在暂停态下返回有效改写文本 → RB-B `submit()` 拒绝（`409 paused`），租约落入 `ended IS NOT NULL, outcome='discarded'`，零业务交付；
   - 核清后 RB-A/RB-B 的 `device.status` 均为 `inFlight=0, cancelled=0, uncertain=0, calls=[]`，`device_leases` 全部行均具非空 `ended` 与明确终态，零孤立半份记录，历史 7 表 SHA-256 仍零变化。
4. **④ 核清后恢复派发与旧在途迟答隔离**：
   - RB-A 执行 `resume`（`gen=5`）并确认后，RB-B 新派发 `rb-post-resume-g5` 正常交付（`receiptId = ref-redacted`，`device_leases.generation=5, outcome='submitted'`）。
   - **伴随旧在途迟答隔离验证**：在 `gen=5` 发起忽略 `SIGTERM` 的顽固在途调用 `rb-late-g5` → 经 `pause(gen=6)` → `cancel` → `resume(gen=7)` 并在 `gen=7` 交付新任务 `rb-fresh-g7` → 再放行旧 `gen=5` 调用迟答打入活跃 `gen=7` → 旧迟答被拒 **`stale`**、租约落为 `outcome='discarded'`，恢复后 `gen=7` 状态与历史 7 表 SHA-256 **零污染**，`journal_mode=wal`、`integrity_check=ok`、`foreign_key_check=[]`。

---

## 五、阻断缺陷与非阻断观察清单

- **阻断缺陷**：**0 项**（`S05-A3` 与 `S05-A6` 原卡通过条件全部满足）。
- **缺证项**：**0 项**。
- **非阻断观察（不涉及误写、失权、不可恢复状态或账本失真，不构成 S05 退修门槛）**：
  1. **[OBS-1 · `src/device.ts` `bind` 在 `provision(db)` 之后遭遇 SQLite 写入失败时的磁盘孤立密钥文件]**（T2.4c / T2.4a-3）：`control()` 在 `UPDATE local_device` 之前调用 `provision(db)` 写入 `0o600` 的 `device-<uuid>.token`。若紧随其后的 SQLite 写入失败（如只读库句柄或触发器回滚），数据库原子回滚至 `unbound` 原代次（零误写、零异常绑定，且原 `requestKey` 重试可正常生成新 UUID 并绑定恢复），但磁盘目录会遗留一个 `local_device` 未引用的孤立 `device-<unused-uuid>.token` 文件（如 `device-ref-redacted.token`）。该文件无法授权任何操作，不影响安全与功能恢复。
  2. **[OBS-2 · 服务进程在途被 `SIGKILL` 硬杀后的 `device_leases.ended` 留空行为]**（T2.4e）：当托管某笔在途调用的 Node 服务进程被 `SIGKILL` 强杀导致 `finally` 未执行时，重启后该笔租约 `ended` 保持 `NULL`，6s 租约超时后 `device.status` 如实持续显示 `inFlight=1, uncertain=1, expired=true`（机主可补记 `cancel` 使 `cancelled=1`，且重放原 `requestKey` 返回 `503 unknown` 绝不二次执行）。此为符合“不伪造已终止”原则的如实留痕行为，仅记录供后续运维参考。
  3. **[OBS-3 · 测试环境瞬态 HTTP keep-alive 复连竞态]**（Suite 3 复跑记录）：在一次测试执行中，Node `fetch`（undici）在复连空置约 5s 的本机连接时命中 `UND_ERR_SOCKET: other side closed`（服务端无崩溃退出；同脚本立即复跑 `SUITE3_EXIT=0` 全部通过，且产品客户端 `src/client.ts` 已捕获传输错误返回 `unavailable` 供安全幂等重试）。

---

## 六、资源清理与目录完整性核实

- **自启服务与替身进程清理**：全部脚本 `finally` 均执行 `stopAll()` 并断言 PID 已退出；终检 `ps aux | grep -E 'repo-rev4|parent-base|rev4-evidence|stub-claude' | grep -v grep` 返回 **`ZERO_STRAY_PROCESSES`**（0 残留服务或替身进程）。
- **只读目录未受污染核实**：
  - `find ../../s05-62809ee1-macmini/repo-rev4 -maxdepth 2 -newer .../harness.mjs` 输出为空（产品源码零改动）；
  - `find ../../s05-62809ee1-macmini/parent-base -maxdepth 2 -newer .../harness.mjs` 输出为空（父版只读导出零改动）；
  - `../../../..` 全程未写入。
- **证据留档路径**：`../../s05-62809ee1-macmini/rev4-evidence/`（含 `REPORT.md`、`scripts/`、`suite1/2/2b/3.log`、`suite1/2/2b/3-result.json`、`stub-witness.ndjson` 及隔离验证快照与备份库）。
