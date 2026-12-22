# S05 第二轮独立复核 #4（r2-rev4）：`1e6cc801` S05-A3 冷重启/故障恢复幂等与 S05-A6 真实升级及回退演练报告

## 1. 复核结论与固定上下文

- **综合裁决**：**通过（PASS）** — S05-A3 与 S05-A6 本任务全部验收项在 `1e6cc801` 全新独立重跑均通过，**0 项阻断缺陷**。
- **执行配置**：独立复核工单 `task-redacted`（`ctx-redacted`），执行模型配置 `gemini-4-neon` / 推理档 `xhigh`（未复用任何首轮证据或首轮脚本）。
- **运行环境**：Mac mini（macOS），`source $BOTCAMP_ENV`，Node `v24.23.0`，SQLite `3.51.0`；全程禁用真实账号、外发与付费调用，使用外层无网沙盒替身（`/usr/bin/sandbox-exec -p '(version 1) (allow default) (deny network*)'`）。
- **冻结提交与只读目录逐字节核验**（测试前与测试后各核验一次，与 `git-mirror.git` 100% 一致）：
  - 冻结副本 `../../s05-1e6cc801-r2-macmini/repo-r2-rev4`：提交 `1e6cc8016600d233459b68fcaac7034bc1840cad`（父版 `62809ee1a0f71cab17e99e49abbfd48982d1f466`，树 `7b678e19a4bbe0d6145aa00a5f70aa863321f0b5`），150/150 文件 `mismatches=0`。
  - 真实父基线 v9 `../../s05-1e6cc801-r2-macmini/parent-v9-base`：提交 `98e7166a190db83f119c0b7f0bfc030d76882893`（树 `4e427e5c3beb69a765ab4fac8a7d4884449893ff`），143/143 文件 `mismatches=0`。
- **专属证据目录**：`../../s05-1e6cc801-r2-macmini/r2-rev4-evidence`（独立脚本位于 `scripts/`，结构化 JSON 原始证据位于 `artifacts/`）。

---

## 2. 执行命令、退出码与证据文件哈希

所有命令均先执行 `source $BOTCAMP_ENV`：

| 序号 | 执行命令 | 耗时 | 退出码 | 证据文件与 SHA-256 |
|---|---|---:|---:|---|
| 1 | `node ../../s05-1e6cc801-r2-macmini/r2-rev4-evidence/scripts/01-s05-a3-wal-cold-restart.mjs` | 16s | `0` | `artifacts/01-s05-a3-wal-cold-restart.json`<br>`f9e3512890ebdd1bbaf9f2310b56de16080709d70337e4cf58a2db2036509cb1` |
| 2 | `node ../../s05-1e6cc801-r2-macmini/r2-rev4-evidence/scripts/02-s05-a3-drop-concurrency.mjs` | 18s | `0` | `artifacts/02-s05-a3-drop-concurrency.json`<br>`ba8b6e4533dfc3d46eeacc97d5cc9d9a607844761a5702a7c4edbfada316304f` |
| 3 | `node ../../s05-1e6cc801-r2-macmini/r2-rev4-evidence/scripts/03-s05-a3-binding-faults-sigkill.mjs` | 41s | `0` | `artifacts/03-s05-a3-binding-faults-sigkill.json`<br>`8bea3792d5f5a22589f5bd4a6d3fd9da8d37cf56ab3ac73a051e33f2b6c207d9` |
| 4 | `node ../../s05-1e6cc801-r2-macmini/r2-rev4-evidence/scripts/04-s05-a6-v9-upgrade-and-rollback.mjs` | 18s | `0` | `artifacts/04-s05-a6-v9-upgrade-and-rollback.json`<br>`2e129527c20629bb73348339e61ce1057f71484e2daf3a87a4fec89273f0d418` |

---

## 3. 任务 1：S05-A3 默认 SQLite WAL 与三态冷重启

通过正式建站入口 `node src/setup.ts` 与 `node src/server.ts` 启动隔离站点（严禁手工补打 `PRAGMA journal_mode=WAL`），在**单进程**与**双进程（A/B 共享同一 SQLite WAL）**两种拓扑下分别完整验证三态冷重启：

- **默认存储与耐久校验**：建站后 `schema=1, mode=wal`，首次启动后 `schema=10, mode=wal, synchronous=2 (FULL), foreign_keys=1, integrity_check=ok, foreign_key_check=[]`；每次冷重启前后均复核为 `wal`。
- **三态冷重启结果（单进程与双进程完全一致）**：
  1. **未确认暂停（`state='paused', generation=2, confirmedAt=null`）**：暂停落库后关闭全部服务，冷盘查证 `local_device.state='paused', confirmed=NULL`；冷重启无 watcher 服务等待 `1.2s` 后，`confirmedAt` 仍严格为 `null`（**不伪造确认**）；接入执行端后单/双进程（含进程 B）尝试新派发均 100% 返回 `409 paused`，替身新增启动 `0`。
  2. **已确认暂停（`state='paused', generation=2, confirmedAt!==null`）**：执行端真实回报确认（单进程 `confirmedAt=1797946049435`，双进程 `confirmedAt=1797946055208`，均满足 `confirmedAt >= acceptedAt` 且 `device_events` 落有 `event='confirmed'`）后冷重启，单/双进程 `confirmedAt` 毫秒级完全保留、不回退为未确认或 `active`，`task.submit(organize)` 与 `task.revise(rewrite)` 均返回 `409 paused`，替身新增启动 `0`。
  3. **已解绑（`state='unbound', generation=3, credential=null`）**：解绑后冷重启并等待 watcher 轮询 `1.0s`，`credential` 仍为 `NULL`、`confirmedAt` 仍为 `null`；单/双进程与 CLI 读出均为 `unbound`，新派发拒交 `409 unbound`，`resume` 拒交 `409 conflict`，旧 `ready` 预览拒交 `409 stale`，历史 `task.read` 保持可读；重新 `bind` 后生成新 `deviceId` 与新 32 字节密钥并处于 `paused`，再次冷重启仍保持 `paused`（不自动恢复派发）。

- **历史 7 表冷重启前后 SHA-256 100% 一致证据**（全部 7 表均含非空真实数据，含额外 `revisions`/`draft_actions` 均一致）：

| 历史核心表 | 行数 | 单进程冷重启前/后 SHA-256（100% 一致） | 双进程冷重启前/后 SHA-256（100% 一致） |
|---|---:|---|---|
| `tasks` | 2 | `d7d1da9fd3dc9017eaeeab41e1ed371c38b757912f3140084cc1eddcb9618d4c` | `2f8b5b04600d89dca3bb14443035c1ddb5fbc4c5d52f452a9ec65d9a85d47831` |
| `messages` | 10 | `c0b92c26f04d8f3d43729537edcd50198a1237178bcdc6192d5519fd07a50bbe` | `1dfe4f6a3e6d5866658c59fdf132008a50ddc2df49aec83d4f08ff7df57c7a76` |
| `versions` | 4 | `f84f4d705dc9862afa0b561dc9d5cc57087884eec2fda1ea9089fd4d2f4b351a` | `cfe74ac76440bf8d6b1dea7fe9357739f3331b6cee7ce48679b2cc198078e510` |
| `receipts` | 7 | `e92a3b24616324479d650e98617b10bca17572cf33788fd16ab25788285d7a67` | `12e3bf133cc6edab80a65555859896ecf31af8240ec91c0e9e13cea83719bb46` |
| `progress` | 5 | `bb0203bab57343019dbdfca99b3747d02bd30ce6f85ae000113b83c754617271` | `19edaf945bc5a844227421797d22b35703746e522481278d3743197d5b2924ca` |
| `files` | 4 | `915828bb1d157e3eaa9a93b60b2cf9f543d8d63084ec0fbf7c60527e136bde3f` | `4ee546b8ff8f07db5c9d37af8865ec16a15828131276bcb26a42c055c7f4b83d` |
| `reviews` | 1 | `42c769645fd639dfbc3c10918a34a5e4e5b3ebcfc54e57dce9f91dc4a7ddcefe` | `57f3cfce17e53078aae923b41d2d6ba1f7455acb37b1af36bd89e9e5cef97abf` |

---

## 4. 任务 2：S05-A3 丢响应重试、16 路并发与故障注入

### 4.1 强断 Socket 丢响应跨 A/B/CLI/MCP/冷重启幂等

通过原始 `node:net` TCP Socket 在服务端提交或执行中调用 `socket.resetAndDestroy()`（发送 TCP RST 强断丢响应），随后使用原 `requestKey` 跨**进程 A（HTTP）、进程 B（HTTP）、真实 CLI（`src/cli.ts`）、真实 stdio MCP（`src/mcp.ts`）以及冷重启后 A/B/CLI/MCP** 复放核验：

- **5 类设备控制（`device.control`）**：

| 动作 | 代次变化 | 强断方式 | 跨端与冷重启回执一致性 | `device_events` 行数 | 同键异载荷 | 非机主探测（`b`/`writer`） |
|---|---|---|---|---:|---|---|
| `pause` | `1 → 2` | `rst_on_first_response_byte` | A/B/CLI/MCP/冷重启完全一致（`ref-redacted`） | 1 | `409 conflict` | `403 forbidden` |
| `resume` | `2 → 3` | `rst_on_first_response_byte` | A/B/CLI/MCP/冷重启完全一致（`ref-redacted`） | 1 | `409 conflict` | `403 forbidden` |
| `cancel` | `3 → 3` | `rst_on_first_response_byte` | A/B/CLI/MCP/冷重启完全一致（`ref-redacted`） | 1 | `409 conflict` | `403 forbidden` |
| `unbind` | `3 → 4` | `rst_on_first_response_byte` | A/B/CLI/MCP/冷重启完全一致（`ref-redacted`） | 1 | `409 conflict` | `403 forbidden` |
| `bind` | `4 → 5` | `rst_on_first_response_byte` | A/B/CLI/MCP/冷重启完全一致（`ref-redacted`），仅生成 1 个新 `.token` | 1 | `409 conflict` | `403 forbidden` |

- **业务派发与提交（替身执行中途无响应字节前强断 TCP RST + 确认阶段首字节强断）**：
  - `task.submit(organize)`：在途强断（`receivedAnyBytes=false`）→ 放行替身落库后跨 A/B/CLI/MCP/冷重启均返回同一 `receiptId=ref-redacted`，替身总执行 **1 次**，同键改文本返回 `409 conflict`。
  - `task.review`：在途强断 → 跨 A/B/CLI/MCP/冷重启返回同一 `reviewId=ref-redacted`、`replayed=true`，替身总执行 **1 次**。
  - `task.revise(rewrite preview + confirm)`：预览在途强断 + 确认首字节强断 → 跨 A/B/CLI/MCP/冷重启分别返回同一 `previewId=ref-redacted` 与同一 `receiptId=ref-redacted`（`replayed=true`），替身总执行 **1 次**。
  - `task.shorten(preview + confirm)`：预览在途强断 + 确认首字节强断 → 跨 A/B/CLI/MCP/冷重启返回同一 `previewId=ref-redacted` 与同一 `receiptId=ref-redacted`，替身总执行 **1 次**。

### 4.2 16 路同键同/异载荷双进程并发（8 路发往 A + 8 路发往 B 同步屏障并发）

| 场景 | 并发路数 | 结果分布 | 替身执行次数 / DB 写入 | 结论 |
|---|---:|---|---|---|
| `device.control(pause)` 同键同载荷 | 16（8A+8B） | 16/16 成功，仅 1 份唯一回执，`gen 1→2` | `device_events=1` | PASS |
| `device.control(resume)` 同键同载荷 | 16（8A+8B） | 16/16 成功，仅 1 份唯一回执，`gen 2→3` | `device_events=1` | PASS |
| `device.control` 同键异载荷（8 `pause`@A vs 8 `unbind`@B） | 16（8A+8B） | `pause` 胜出：8 成功（同回执）+ 8 `409 conflict`，`gen 3→4` | `device_events=1` | PASS |
| `task.submit(organize)` 同键同载荷（替身延迟 250ms） | 16（8A+8B） | 16/16 成功返回同一回执 | 替身 **1 次**，`calls=1, leases=1, receipts=1` | PASS |
| `task.submit(organize)` 同键 16 份不同载荷 | 16（8A+8B） | 1 成功 + 15 `409 conflict` | 替身 **1 次**，`calls=1, leases=1, receipts=1` | PASS |
| `task.revise(rewrite preview)` 同键同载荷（延迟 250ms） | 16（8A+8B） | 1 `preview` + 15 `processing`，完结后复放同预览 | 替身 **1 次** | PASS |
| `task.revise(rewrite preview)` 同键 16 份不同载荷 | 16（8A+8B） | 1 成功 + 15 `409 conflict` | 替身 **1 次** | PASS |

### 4.3 `binding.ts` 密钥故障/篡改 Fail-Closed（13 类实测 + 1 类非 root 静态核验 + 在途篡改）

在活跃态与暂停未确认态下，逐类核验 `task.submit(organize)`、`task.revise(rewrite)`、已有 `ready` 预览确认、`resume` 与 watcher 自动确认（等待 `900ms > 750ms` 周期）：

| 编号 | 故障/篡改类别 | 派发(`organize`/`revise`) | `ready` 确认 | `resume` | watcher 伪确认 | 替身/租约增量 | 恢复原密钥后自愈 |
|---|---|---|---|---|---|---:|---|
| F01 | 密钥文件缺失（`ENOENT`） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F02 | 32B 内容篡改（翻转 1 bit） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F03 | 空文件 0 字节（`size!==32`） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F04 | 截断 31 字节（`size!==32`） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F05 | 过长 33 字节（`size!==32`） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F06 | 符号链接指向合法 32B 密钥（`O_NOFOLLOW`） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F07 | 硬链接 `nlink=2`（`file.nlink!==1`） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F08 | 同路径目录（`!file.isFile()`） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F09 | 命名管道 FIFO（`O_NONBLOCK` 防阻塞，实测 `2ms` 返回） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F10 | 组可读权限 `0640`（`mode & 0o077`） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F11 | 全局可读权限 `0604`（`mode & 0o077`） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F12 | 不可读权限 `0000`（`EACCES`） | `503 disconnected` | `409 stale` | `503 disconnected` | 否（`null`） | `0 / 0` | 是 |
| F13 | 非法 `device.id` 路径穿越（`../escape` / 非小写 UUID） | `localKey()` 返回 `undefined`，`device.control` 返回 `invalid` | — | — | — | `0 / 0` | — |

- **UID 校验说明**：`src/binding.ts:26` 的 `file.uid !== process.getuid!()` 因非 root 运行账户在 macOS 上不可 `chown` 至异属主，列为静态核验通过（非实测项不冒充实测）。
- **在途篡改验证**：在替身执行中途翻转密钥末字节 → 心跳续租 `2.4s` 后落库 `renew-denied (disconnected)`，放行替身后提交返回 `503 disconnected`，业务回执增量 **0**。

### 4.4 只读库、写失败回滚与 `SIGKILL` 零半份状态

- **只读库与写锁超时（4 项）**：
  - `RO-1`：`chmod 0400 site.sqlite` 启动服务 → 进程退出码 `1` 拒绝启动，文件 SHA-256 零变动。
  - `RO-2`：运行期 `chmod 0500` 站点目录后调用 `bind` → `provision(db)` 抛 `EACCES` 触发事务回滚，返回 `503 unavailable`，`local_device` 维持 `unbound` 与原代次，全表哈希零变动。
  - `RO-3`：只读 SQLite 句柄直接调用 `deviceRequest(control)`、`assisted`、`revise` → 均返回 `unavailable`，替身执行 `0`，全表哈希零变动；只读 `device.status` 正常返回。
  - `RO-4`：外部连接持 `BEGIN EXCLUSIVE` 锁超过 5s 超时阈值 → 在线 `device.control(pause)` 与 `task.submit(organize)` 均返回 `503 unavailable`，替身执行 `0`，全表哈希零变动。
- **写失败原子回滚（3 项触发器注入，隔离库副本验证）**：
  - `WF-1`：`UPDATE local_device` 后在 `BEFORE INSERT ON device_events` 触发 `RAISE(ABORT)` → `pause`/`unbind` 均返回 `503 unavailable`，`local_device` 与全表哈希 100% 回滚无半份状态。
  - `WF-2`：在 `BEFORE INSERT ON device_leases` 触发 `RAISE(ABORT)` → `organize`/`revise` 均返回 `503 unavailable`，`agent_calls`/`revision_jobs`/`revision_previews` 100% 回滚，替身增量 `0`。
  - `WF-3`：在 `BEFORE INSERT ON receipts` 触发 `RAISE(ABORT)` → `save` 与 `revise(confirm)` 均返回 `503 unavailable`，`versions`/`messages`/`files`/`progress`/`revisions` 100% 回滚（无“有版本无回执”），移除故障后原预览槽位完好并可成功确认。
- **`SIGKILL` 零半份状态（2 项真实强杀）**：
  - `SK-1`（在途派发中强杀）：同时启动 `organize` 与 `revise(rewrite)` 两笔受控租约任务，确认两替身已启动且库内存在 2 条 `launched IS NOT NULL` 租约后对服务进程（PID `85068`）发 `SIGKILL` → 冷库 `integrity_check=ok`、`foreign_key_check=[]`、`mode=wal`，半份 `versions`/`receipts`/`messages`/`files`/`progress` 增量为 **0**；冷重启后 `device.status` 如实呈现 `inFlight=2`，复放两旧键均不触发二次替身启动（增量 **0**），新请求正常执行。
  - `SK-2`（双进程并发写风暴中强杀进程 A）：30 路并发 `save` 分发至 A/B，中途强杀进程 A（16 路成功、14 路因 A 断连报传输异常）→ 进程 B 持续存活可写，最终冷库核账 `tasks=versions=files=progress=receipts=messages=17`，`versionsWithoutReceipt=0`、`receiptsWithoutVersion=0`、`orphanFiles=0`、`integrity_check=ok`。

---

## 5. 任务 3：S05-A6 真实 v9 升级与双进程回退演练

### 5.1 真实 `parent-v9-base`（`98e7166a`）造数基线

完全使用 `parent-v9-base` 的 `src/setup.ts` 与 `src/server.ts` + 无网沙盒替身真实造数（不手工拼表）：
- 升级前存储：`schema=9, mode=wal, integrity_check=ok, foreign_key_check=[]`（共 22 张 v9 表）。
- 历史数据覆盖全部 7 张历史核心表（`tasks=2, messages=10, versions=4, receipts=7, progress=5, files=4, reviews=1`）及 `revisions=1, draft_actions=1, grants=1, agent_consent=1`。
- `agent_calls` 三态齐备：`completed=3`、`ready=2`（`v9-ready-shorten` 与 `v9-ready-revise`）、`processing=3`（`v9-legacy-proc-org`、`v9-legacy-proc-short`、`v9-legacy-proc-rev`，经真实在途强杀 v9 服务端留存）。

### 5.2 WAL v9 → v10 WAL 与 DELETE v9 → v10 WAL 双进程并发升级核验

两条升级路径均使用**双并发 `1e6cc801` 服务进程同时首次打开**（DELETE 路径另加 `120ms` 锁门制造并发转换竞争），并在升级与复放期间将替身配置为 `failIfCalled: true`（若发生任何二次执行即报警并记录见证）：

| 核验维度 | 路径 A：WAL v9 → v10 WAL | 路径 B：DELETE v9 → v10 WAL |
|---|---|---|
| 升级前状态 | `schema=9, mode=wal` | `schema=9, mode=delete`（无 `-wal`/`-shm`） |
| 升级后状态 | `schema=10, mode=wal, integrity=ok, fk=0` | `schema=10, mode=wal, integrity=ok, fk=0` |
| 自动备份文件名与权限 | `before-s05-ref-redacted.sqlite` (`0600`) | `before-s05-ref-redacted.sqlite` (`0600`) |
| 备份文件 SHA-256（与升级前全表 100% 一致） | `bc7ec87d77e2e54fccbd6c6c609f469940d56f1ddeff7a258b1e240c295ae1ca` | `bc7ec87d77e2e54fccbd6c6c609f469940d56f1ddeff7a258b1e240c295ae1ca` |
| 备份隔离恢复给 `parent-v9-base` 回读 | 100% 一致通过 | 100% 一致通过 |
| `parent-v9-base` 直开升级后 v10 库 | 拒绝（`Incompatible site`） | 拒绝（`Incompatible site`） |
| 全部 22 张 v9 表 SHA-256（含历史 7 表） | 22/22 100% 一致 | 22/22 100% 一致 |
| 升级写入 `device_leases` 分布 | 仅 `ready` 预览 `2` 条（`gen=1, outcome=submitted`）；遗留 `processing` **`0` 条** | 仅 `ready` 预览 `2` 条（`gen=1, outcome=submitted`）；遗留 `processing` **`0` 条** |
| 复放 `ready` 预览与确认 `v9-ready-revise` | 全部成功，替身调用 **`0` 次** | 全部成功，替身调用 **`0` 次** |
| 复放 3 条遗留 `processing`（`organize`/`shorten`/`revise` + `revision.status`） | 返回 `unknown` / `processing`，**零二次执行（替身 `0` 次）** | 返回 `unknown` / `processing`，**零二次执行（替身 `0` 次）** |
| 冷重启后复检 | 备份仍为 1 个，`PRAGMA data_version` 零多余写入 | 备份仍为 1 个，`PRAGMA data_version` 零多余写入 |

- **v9 历史 7 表升级前后 SHA-256（两条路径均 100% 一致）**：
  - `tasks` (2): `7a79ccb605003c3ee10fad39aadebece777e66d592d7407d21e5aabfece043a2`
  - `messages` (10): `26411bf896c1dd5ce369361d8ab5c1cee096fccfb4237a92e119b0dce0a18cc3`
  - `versions` (4): `878b01ef7341621e9c008f8b7d3be9b55b23f475f284c644a8feaeda707b6e38`
  - `receipts` (7): `77a1bea3788e381d1c5dc37efecb171ced25ecdcb2c41ca954dd9d0632f0f3a8`
  - `progress` (5): `4a94df8b4d2f4fa0856a69c81f554cfe6f75ec54d22580da993e673ebf1452b8`
  - `files` (4): `1952043689aa5168d5e3f9b56c816bc868b802b2b44adfb47fc3deaa1195f4af`
  - `reviews` (1): `114bb605c7ca97ddd280e2ded1bc806f1cb19a61cb8b966221695adc993d67cb`

### 5.3 升级失败防静默建空库（实测 12 项，覆盖 8 大类 ≥ 6 类）

全部 12 项均使 `src/server.ts` 以退出码 `1` 失败关闭，**零静默新建空 `site.sqlite`**，既有库文件 SHA-256 零变动、零残留 `.partial`：

1. `U1_empty_dir`：空目录无 `site.sqlite` / `site.id` → 拒绝启动，`site.sqlite` 不存在。
2. `U2_site_id_without_db`：仅有 `site.id` 缺 `site.sqlite` → 拒绝启动，`site.sqlite` 不存在。
3. `U3_mismatched_site_id`：`site.id` 不匹配 → 抛 `Wrong site`，原库未改、0 备份。
4. `U4_corrupt_sqlite_bytes`：损坏的 `site.sqlite` 字节 → 拒绝启动，原文件未改、0 备份。
5. `U5_unsupported_user_version_0` & `U5_unsupported_user_version_11`：不受支持的 `user_version`（`0` 与 `11`）→ 抛 `Incompatible site`，原库未改、0 备份。
6. `U6a_broken_v9_missing_table` & `U6b_broken_foreign_key`：缺表（`agent_calls`）与外键损坏（`Broken site references`）→ 拒绝启动，原库未改、0 备份。
7. `U7a_symlink_site_sqlite` & `U7b_hardlink_wal_sidecar`：符号链接主库（`Missing site database`）与硬链接 `-wal` 侧文件（`Invalid SQLite sidecar`）→ 拒绝启动、0 备份。
8. `U8a_readonly_site_dir` & `U8b_invalid_device_owner_tx_rollback`：只读目录 `0500`（`EACCES`）与非法 `BC_DEVICE_OWNER=writer`（`Unknown local device owner` 事务完整回滚，保留 `schema=9`、无残留 `local_device` 表、无 `.partial`）。

### 5.4 双进程完整 4 步回退演练（基于真实 v9 升级后的 WAL v10 站点）

在双服务进程 A/B 与受控门阀无网替身上，预先保留 1 条代次 1 `ready` 预览（`v9-ready-shorten`）并启动 2 笔真实在途慢任务（`job1` `organize`@B、`job2` `revise`@A，`inFlight=2`），严格按 4 步完成演练：

1. **步骤 1 · 停派发**：经进程 A 提交 `pause`（`gen 1→2`）。在**设备未确认前**及**设备已确认后**（`acceptedAt=1797946230738`, `confirmedAt=1797946231186`），进程 A 与进程 B 全部新派发（`organize`/`revise`）均返回 `409 paused`，替身新增启动 **`0`**；暂停未自动替机主取消在途单（`cancelled=0, inFlight=2`）；`task.read` 保持可用。
2. **步骤 2 · 留控制与历史**：演练前/步骤 2 的历史 7 表 SHA-256 100% 匹配，全部 `device_events`（7 条）与 `before-s05-*.sqlite` 备份文件哈希（`bc7ec87d...`）完好；CLI `device.status` 与 MCP `task.read` 均一致可读。
3. **步骤 3 · 核清在途至 0**：
   - 经进程 B 显式 `cancel` `job1` → 替身终止，请求失败，`device_leases.outcome='discarded'` 且 `cancelled IS NOT NULL`。
   - 等待 `job2` 心跳记录 `renew-denied (paused)` 后放行替身 → 提交被拒（`paused`），`device_leases.outcome='discarded'`。
   - 进程 A 与进程 B 的 `device.status` 均回落至 `inFlight=0, cancelled=0, uncertain=0, calls=[]`，SQLite 未结束租约数 **`0`**，两笔丢弃单产生业务回执与版本增量均为 **`0`**。
4. **步骤 4 · 恢复新代次且旧迟答零污染**：
   - **子阶段 4A（核清后恢复 `gen 2→3`）**：恢复活跃并确认后，旧代次 1 `ready` 预览确认、已取消 `job1` 重放、已丢弃 `job2` 重放、旧 `expectedGeneration=1` 控制均 100% 返回 `409 stale`（替身增量 **`0`**）；新代次 3 在进程 A（`organize`）与进程 B（`revise` 预览+确认）均成功交付并登记于 `generation=3`。
   - **子阶段 4B（真实跨代次存活迟答零污染 `gen 3→4→5`）**：在 `gen 3` 经 B 启动门控慢任务 `job3`，随后暂停（`gen 4` 并确认）→ 恢复（`gen 5` 并确认），并在 `gen 5` 完成新任务 `job4` 后再放行 `job3` 替身返回合法结构化输出 → `job3` 被拒返回 `stale`，`device_leases.outcome='discarded'`、`proposal=NULL`、`receipt=NULL`，业务回执与版本污染增量均为 **`0`**；`job4` 与历史数据完好，冷重启 A/B 后 `state=active, generation=5, inFlight=0, integrity=ok, fkErrors=0`。

---

## 6. 实测分层边界、非阻断观察与资源清理核实

- **实测分层声明**：
  - **真实业务与持久化层（已实测）**：本机回环双进程服务（`src/server.ts`）、正式建站（`src/setup.ts`）、真实 CLI（`src/cli.ts`）与受限 stdio MCP（`src/mcp.ts`）、真实默认 SQLite WAL 与 `parent-v9-base`（`98e7166a`）跨版本升级及备份恢复。
  - **协议与外层进程替身层（已实测）**：无网无密钥沙盒替身（验证进程派发、门控在途、心跳续租/拒续、迟答拒交与 0 二次执行），不代表真实外部大模型推理质量或真实云端凭据通过。
  - **本轮未测边界**：真实外部 LLM 质量与计费、真实账号/外发、前端浏览器 UI 与压测（由其他复核通道覆盖）、`binding.ts` 的跨 UID 文件属主检查（非 root 环境下仅作静态核验）。
- **非阻断观察（0 项阻断，仅留档）**：
  - 静态核查 `src/device.ts:53-68`：`bind` 先调用 `provision(db)` 在磁盘写入新 UUID 密钥文件再执行 SQLite `UPDATE/INSERT`；若后续 `INSERT INTO device_events` 因极端库写故障回滚，SQLite 会完整回滚至 `unbound`（`credential=NULL`，零数据库半份状态、零越权风险，后续重试 `bind` 会生成全新 UUID 正常成功），但磁盘上可能遗留一个未被引用的孤立 `device-<unused-uuid>.token` 文件。不涉及误写、失权、不可恢复或账本失真，判为非阻断观察。
- **清理核实**：
  - 临时工作目录 `r2-rev4-evidence/work/` 已彻底清空并删除。
  - 进程巡检命令 `ps aux | grep -E "repo-r2-rev4|parent-v9-base|r2-rev4-evidence|claude-stub" | grep -v grep` 返回 **`ZERO_LINGERING_PROCESSES`**（全部自启服务、MCP 与替身子进程均已关闭）。
  - 两个只读仓库副本（`repo-r2-rev4` 150 文件、`parent-v9-base` 143 文件）在全部实测结束后再次与 `git-mirror.git` 逐字节比对均为 **`0 mismatches`**，未触碰任何源仓或首轮证据。
