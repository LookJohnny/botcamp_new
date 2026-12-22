# B04.2 独立复核报告 #2 · 竞写、多点故障恢复、B03旧修与真实升级回归

- **结论**：**通过（PASS）** —— 复核清单 1/2/3 及补充边界、B00–B04.1 全量无界面与升级链回归全部通过，未发现阻塞或功能性产品缺陷；记录 3 条非阻塞代码审查/实现观察项供后续演进参考。
- **复核时间**：2026-12-22（CST）
- **冻结待验提交**：`6229ca853283db442dacc4eb7e17c3c6f0cc041c`（父提交 `99253dd46f845ede318ad71ec2e33a19adbd8ec7`，树 `0071d9541d251864925a2ab6a5b7441ff0801765`）
- **复核员身份与配置**：独立复核员 #2（托管并行 worker，未再派生子任务），实际生效模型 `gemini-4-neon`，推理档 `xhigh`
- **隔离环境**：
  - Node `v24.23.0` · pnpm `10.34.9` · sqlite3 `3.51.0` · macOS（本机回环随机端口 `127.0.0.1:0`）
  - 冻结待验隔离副本：`../../b04-2-6229ca85-macmini/repo-reviewer-2`（只读零改动）
  - B04.1 父提交只读对照副本：`../../b04-2-6229ca85-macmini/repo-b041-parent`（只读零改动）
  - 证据与脚本目录：`../../b04-2-6229ca85-macmini/reviewer2-evidence`

---

## 1. 必读依据核实与实际采用技能

开测前已全部核实可读：
1. `../../../handoffs/BotCamp-施工与技能约定.md`
2. `../../../handoffs/QA-交验执行约定.md`
3. `$HOME/.agents/skills/code-review/SKILL.md`
4. 工作副本及项目权威文档：`repo-reviewer-2/AGENTS.md`、`repo-reviewer-2/team/QA.md`、`../../../../team/当前任务.md`（说明：`team/当前任务.md` 为 gitignored 文件，未随导出树进入 `repo-reviewer-2`，已只读核对主仓权威副本）、`packages/contracts/draft.ts`、`packages/contracts/index.ts`、`src/continuation.ts`、`src/revision.ts`、`src/difference.ts`、`src/schema.ts`、`src/service.ts`、`src/history.ts`、`src/delivery.ts`、`src/mcp.ts`、`src/site.ts`、`tests/b03-recovery.test.ts`、`tests/b042-upgrade.ts`。

**实际采用技能**：
- **`code-review`**：对 `99253dd4..6229ca85` 改动执行 **Standards（规范与代码异味）** 与 **Spec（需求契合度）** 双轴分离审查，识别出 `revision.ts` 事务间隙缓存卫生、`site.ts` 默认 journal_mode 与 `schema.ts` 并发升级保护等关键静态核对点，并据此设计了 T2 Case 2.5 与 T4 WAL/并发启动升级动态对抗用例。
- 未遇产品故障或复现阻塞，故未调用 `diagnosing-bugs`。

---

## 2. 逐项独立实测结果（全新合成身份与全新合成数据）

全部自建脚本位于 `reviewer2-evidence/scripts/`，均使用独立 `initSite` 临时站点和全新合成任务文本/请求键，不复用 Dev 或 QA 既有夹具数据。

### 清单 1：`task.continue` 双进程竞写与多点故障恢复（对抗验证）

脚本：`scripts/t1_continue_race_and_faults.ts` + `scripts/r2_gateway.ts`，日志：`logs/t1-run.log`，退出码 `0`。

| 编号 | 验证项 | 关键断言与观测结果 | 结果 |
| --- | --- | --- | --- |
| 1.1 | 双进程同步栅栏同 key 竞写（2 路精确栅栏 + 8 路双进程突发） | 独立双进程（PID `26702`/`26703`）共享单 SQLite 库，同时释放指向 V3（当时最新 V5）的同 `requestKey` 请求；所有响应均为 `200 completed`，原始 JSON 字节与 `receiptId`/`versionId`/`messageId`/`replyId` 逐字节一致；只读核账精准增 1 版（V6 / V7），V1–V5 字节 SHA-256 及 `personalFinal=V2` 零改动 | PASS |
| 1.2 | 双进程同步栅栏异 key 竞写（2 路精确栅栏 + 6 路突发） | 双进程（PID `26769`/`26770`）竞争同一 `expectedLatestVersionId`；2 路恰好 1 胜（`200`）+ 1 败（`409 stale`），6 路恰好 1 胜 + 5 败（均 `409 stale`），库内严格仅新增 1 版/1 回执，零重复写与半写 | PASS |
| 1.3 | 双进程同步栅栏同 key 异参竞写 + 读写混合（`continue` vs `compare`） | 同 key 不同改稿指令：严格 1 胜（`200`）+ 1 冲突（`409 conflict`）；并发 `task.continue` 与 `task.compare` 同栅栏双 `200`，零锁错，差异无损还原 V2/V5 原文 | PASS |
| 1.4 | 故障注入：写回执前中止（`abort_before_receipt`） | SQLite `BEFORE INSERT ON receipts` 触发器在已暂存 2 消息 + V6 + 文件 + 进度 + `draft_actions` 后 `RAISE(ABORT)`；触发器内外部只读连接观测到零未提交泄漏；客户端得 `503 unavailable`；**重启前**只读 `sqlite3` CLI + `DatabaseSync` 确认零半写/零孤立消息/版本数不变、`integrity_check=ok`、`foreign_key_check=[]`；冷重启原库用同一 `requestKey` 重放成功生成 V6，二次重放字节一致 | PASS |
| 1.5 | 故障注入：写版本前 SIGKILL（`kill_before_version`） | 2 条消息暂存后、写 `versions` 前进程收 `SIGKILL` 立即中止；客户端连接断开；**重启前**只读 `sqlite3` 确认零孤立消息、零残缺版本、完整性与外键正常；冷重启同 key 重放安全恢复生成唯一 V6 | PASS |
| 1.6 | 故障注入：提交/写回执前 SIGKILL（`kill_before_receipt`） | 消息/版本/文件/进度/`draft_actions` 全部暂存后、写 `receipts` 前 `SIGKILL`；触发器内外部观测零泄漏；**重启前**只读审计确认全部回滚、零残缺记录；冷重启同 key 重放安全恢复生成唯一 V6 | PASS |
| 1.7 | 故障注入：已提交但响应首字节前丢包（`loss_after_commit`） | 网关确认 `200` 提交后销毁 socket；客户端连接断开；**重启前**只读 `sqlite3` 确认 V6 与回执已完整原子落盘；冷重启原库用同一 `requestKey` 重放返回与落盘完全一致的 `receiptId`/`versionId`，**绝不增版**（仍为 V6） | PASS |
| 1.8 | 幂等冲突矩阵、跨操作键冲突、后续新版本（V7–V10）重放与 `personalFinal` 保护 | 同 `requestKey` 更换 `baseVersionId` / `instruction` / `taskId` / `fileId` / `sourceId` / `expectedLatestVersionId` 全部 `409 conflict`；复用 `task.append`/`task.shorten`/`task.finalize` 已用键全部 `409 conflict`；推进至 V10 且将 `personalFinal` 升至 V4（`generation=2`）后，重放旧 V6（本人）与旧 V9（受托 `writer`）原 key，均返回逐字节一致旧回执，零覆盖 V7–V10，不移动 `personalFinal`，库增量 0；所有网关进程干净退出，无句柄残留 | PASS |

### 清单 2：B03 历史缺陷修复独立验证

脚本：`scripts/t2_b03_stale_fix.ts`（日志：`logs/t2-run.log`，退出码 `0`） + 连续 6 轮 `tests/b03-recovery.test.ts`（日志：`logs/b03-recovery-round-{1..6}.log`，每轮退出码 `0`）。

| 编号 | 验证项 | 关键断言与观测结果 | 结果 |
| --- | --- | --- | --- |
| 2.1 | 暂停/延迟模型回调期间发生 `task.continue` 并发覆盖 | 暂停期间推进前：`revision.status` 返回 `200 processing`，只读核查 `revision_jobs.expected === V5`、`state='processing'`、`replacement=NULL`；并发 `task.continue` 产生 V6 后，**暂停未返回期间**查询 `revision.status` 立即返回 `409 stale`（重试 `task.revise` 亦 `409 stale`）；放行延迟模型回调后 `task.revise` 返回 `409 stale`，落库 `revision_jobs` 为 `state='failed'`、`replacement=NULL`、`expected=V5`（迟到文本已丢弃，未生成 V7），再次查询 `revision.status` 准确返回 `409 stale`（彻底修复原 B03 误报 `422 clarify` 缺陷） | PASS |
| 2.2 | 暂停模型回调期间发生 `task.append` 并发覆盖 | 放行前后 `task.revise` 与 `revision.status` 均准确返回 `409 stale`，零误写 | PASS |
| 2.3 | 受托 `writer` 暂停回调过期与撤权优先级 | 授权有效但头指针前移时 `revision.status` 返回 `409 stale`；撤销授权后立即返回 `403 forbidden`（权限校验先于过期判断，零信息泄漏） | PASS |
| 2.4 | 对照组：未过期但模型输出无效 | 头指针未变时模型返回纯空白，`task.revise` 与 `revision.status` 均正常返回 `422 clarify`，`revision_jobs.expected` 落库准确，未误判为 `stale` | PASS |
| 2.5 | 事务间隙 `state='ready'` 过期防护 + 升级遗留 `expected=NULL` 兼容 | 人为构造 `state='ready'` 且 `expected=V5` 而头已到 V6 的行：`revision.status` 与 `task.revise` 均返回 `409 stale`（绝不返回 `ready` 或写入 V7）；升级遗留 `expected IS NULL, state='failed'` 安全降级返回 `422 clarify` | PASS |
| 2.6 | `tests/b03-recovery.test.ts` 独立连续 6 轮回归 | 6/6 轮全部退出码 `0`（总计 36/36 用例通过，单轮耗时 `1,389–1,433 ms`），覆盖 R18/R19/R26 及 R11/R12 双进程 `same`/`changed`/`different`/`observer-error`，每轮结束后 0 超时、0 残留 `b03-gateway` 进程 | PASS |

### 清单 3：真实旧库升级、失败保护、回退与跨切片 B00–B04.1 边界交互

脚本：`scripts/t3_upgrade_rollback_readonly_crossslice.ts` + `scripts/r2_b041_server.ts`（日志：`logs/t3-run.log`，退出码 `0`） + 补充对抗 `scripts/t4_wal_upgrade_and_edge_cases.ts`（日志：`logs/t4-run.log`，退出码 `0`） + 全量无界面与升级链回归。

| 编号 | 验证项 | 关键断言与观测结果 | 结果 |
| --- | --- | --- | --- |
| 3.1 | B04.1 父提交（`99253dd4`，schema v5）真实 HTTP 建旧库 | 启动 `repo-b041-parent` 真实 HTTP 服务（核实 `PRAGMA user_version=5`），通过 HTTP 建完整历史链：V1（`task.submit`）→ 追加 V2（底稿 V1）→ 选区改稿 V3（非相邻底稿 V1）→ 缩短 V4（底稿 V3）→ 设 `personalFinal=V2` → 建 T2 并执行 3 次双向 `message.move`（迁入备忘、迁入 T2 V1 原消息、迁出 T1 V2 源消息）→ 创建 4 份旧授权（`read`/`download`/`shorten`/`revise`），随后冷停服 | PASS |
| 3.2 | 升级中途 DDL 冲突/失败保护（双故障点） | 分别预置 `revision_jobs.expected` 与 `draft_actions.expected` 重复列，触发升级在 `widenScopes` 重建 `grants`/`messages` 之后中途抛 `duplicate column`；核对两份失败库 `user_version` 均仍为 `5`、`widenScopes` 与 `draft_actions.expected` 完全回滚、`integrity_check=ok`、`foreign_key_check=[]`、全部 15 张表行与 `rowid` 毫发无损，且可被 B04.1 父代码重新正常打开读写 | PASS |
| 3.3 | 真实 schema 5 → 6 升级、历史底稿对比与旧授权零扩权 | `repo-reviewer-2` 自动生成 `before-b042-*.sqlite` 快照并事务升级至 `user_version=6`，`PRAGMA integrity_check=ok`、`PRAGMA foreign_key_check=[]`、15 张表行与 `rowid` 与升级前逐行一致；默认 `task.compare` 精准匹配真实底稿：V1=`no_base`、V2→V1、V3→V1（非相邻真实底稿）、V4→V3 且无损还原两侧字节；`personalFinal=V2` 不变；12 组旧授权越权探测（`read`/`download`/`shorten`/`revise` 用于 `task.continue` 或 `task.compare`）全部 `403 forbidden`，`reader` 仍不可见迁入私密消息 | PASS |
| 3.4 | 手动隔离回退至 `before-b042-*.sqlite` 快照 | 升级后新写 V5 时，B04.1 父代码正确拒绝打开 v6 库（`Incompatible site`）；在隔离目录使用 `site.id`、`*.token` 与自动备份 `before-b042-*.sqlite` 启动真实 B04.1 HTTP 服务：`user_version=5`、`integrity_check=ok`、`foreign_key_check=[]`、15 张表逐行一致、历史 `task.read` 与旧 `download` 授权全部恢复正常 | PASS |
| 3.5 | `BC_CONTINUE_READONLY=1` 暂停模式验证 | `task.read` 带 `continuationPaused: true`；新本人 `task.continue`（HTTP/CLI/MCP）、使用既有未用授权的受托 `task.continue`、新发 `grant.issue(continue)` 全部 `403 forbidden`；已有本人 V5 与受托 V6 回执重放（三端）均 `200 completed`；`task.compare`、`task.download`（本人与旧授权助手）、`task.read`/`task.list`/`chat.list` 及新发 `compare` 授权全部正常；暂停期只读操作库增量 0；补充验证（T4）暂停期已撤权受托重放仍返回 `403 forbidden` 绝不泄漏 | PASS |
| 3.6 | 跨切片 B00–B04.1 边界交互与三端（HTTP / 真实 CLI / 真实 stdio MCP）一致性 | ① `message.move` 迁入消息：`M_t2_v1`（`assigned=T1, originTaskId=T2`）在 T1 上作为 `sourceId` 续写被拒（`422 reselect`），在真实 `originTaskId=T2` 上成功续写 T2 V2；将助手 `replyId`（`kind='reply'`）作 `sourceId` 被拒（`422 reselect`）；原消息已迁出至 T2 的 T1 V2 仍可在 T1 上以不可变源消息成功续写 V7。② 同一源消息衍生多版（V2/V3 共享 `M_shared`）与 `fromVersion` 显式区分：错配 `baseVersionId` 与 `fileId` 返回 `422 reselect`，按 `fromVersion` 明确指定 V2/V3 后分别正确衍生 V4（底稿 V2、附注 `note-v2`）与 V5（底稿 V3、附注 `note-v3`）。③ 多次 `task.continue` 后原 `personalFinal=V2` 始终不移动。④ 同一任务三端（HTTP / `node src/cli.ts` / 真实 stdio `node src/mcp.ts`）对本人写与重放、受托 MCP 写与重放、`task.read`、3 种 `task.compare` 及 5 种错误投影（`conflict`/`stale`/`reselect`/`clarify`/`forbidden`）返回 JSON 严格 `deepStrictEqual` | PASS |
| 4.1–4.2 | 补充对抗：WAL 活页升级快照 + 双进程并发启动升级 + 5 类版本方式标签 | ① 活跃未 checkpoint WAL（`site.sqlite-wal` = `107,152` 字节）直接升级至 v6，`before-b042-*.sqlite` 独立单文件完整捕获全部 WAL 提交并可被 B04.1 单独打开。② 双进程（PID `27578`/`27579`）同时冷启动升级同一 schema-5 库均顺利就绪且库完整性 `ok`。③ 升级含已有 `revision_jobs`/`draft_actions` 行的库后，5 类版本 `method` 标签（`本地规则整理`/`本地文字追加`/`选区改稿`/`本地缩短`/`改写结尾`）全部准确 | PASS |

### B00–B04.2 全量无界面回归与历代升级链回归

| 命令 | 退出码 | 结果摘要 | 日志 |
| --- | --- | --- | --- |
| `pnpm check`（`tsc --noEmit`） | `0` | 0 TypeScript 错误 | `logs/pnpm-check.log` |
| `pnpm test:headless`（`node --test tests/*.test.ts`） | `0` | **76/76 pass, 0 fail**（8.78s，覆盖 B00–B04.2 全无界面及恢复套件） | `logs/test-headless.log` |
| `GIT_DIR=.../git-mirror.git node --test tests/b02-upgrade.ts tests/b03-upgrade.ts tests/b041-upgrade.ts tests/b042-upgrade.ts` | `0` | **4/4 pass, 0 fail**（schema 2→6、3→6、4→6、5→6 全链及回退） | `logs/upgrade-chain-tests.log` |
| 6 轮 `node --test tests/b03-recovery.test.ts` | 6×`0` | **36/36 pass, 0 fail**（每轮 ~1.4s，0 超时、0 进程泄漏） | `logs/b03-recovery-round-{1..6}.log` |
| `node .../scripts/t1_continue_race_and_faults.ts` | `0` | **8/8 pass** | `logs/t1-run.log` |
| `node .../scripts/t2_b03_stale_fix.ts` | `0` | **5/5 pass** | `logs/t2-run.log` |
| `node .../scripts/t3_upgrade_rollback_readonly_crossslice.ts` | `0` | **6/6 pass** | `logs/t3-run.log` |
| `node .../scripts/t4_wal_upgrade_and_edge_cases.ts` | `0` | **2/2 pass** + 独立 107KB 活 WAL 升级核验 `0` | `logs/t4-run.log` |

---

## 3. 双轴代码审查结果（`code-review` 技能，独立于动态测试）

基线：`git diff 99253dd46f845ede318ad71ec2e33a19adbd8ec7..6229ca853283db442dacc4eb7e17c3c6f0cc041c`（聚焦复核员 #2 职责范围）。

### Standards
- **违反项目明文规范（Hard Violations）**：**0 项**。严格 Zod 契约、单 `BEGIN IMMEDIATE` 事务落盘、无外网/真实模型/计费钩子、`tsc --noEmit` 零错误、追踪/核账无凭据与正文泄漏。
- **判断性代码异味与非阻塞观察（Judgement Calls / Observations）**：
  1. **SQLite `journal_mode` 默认值观察**（历史基线延续，非 B04.2 回归）：`src/site.ts` 初始化/打开站点时未显式执行 `PRAGMA journal_mode=WAL`，新建站点实测 `journal_mode=delete`（`synchronous=2`, `foreign_keys=1`, `busy_timeout=5000`），而施工约定提及个人版 SQLite WAL、`src/schema.ts:180` 注释亦提及 WAL 页。本次已实测 `delete` 与显式 `WAL` 两种模式下原子恢复、双进程竞写及 `VACUUM INTO` 快照均正常；如后续并发优化拟统一启用 WAL，建议在 `openSite`/`initSite` 显式声明。
  2. **可能存在微窗口缓存卫生异味**（`src/revision.ts:242-254`）：`revise()` 先提交 `UPDATE revision_jobs SET state='ready', replacement=?` 再于下一事务调用 `step(d, callId)` 提交 `publish()`。若两事务极短间隙内头指针被并发推进，`step()` 正确回滚返回 `409 stale` 且 `revision.status` 准确返回 `409 stale`（已在 Case 2.5 动态实测，零越权或错报），但 `revision_jobs.replacement` 不会像模型返回前检测路径那样同步清为 `NULL`。非阻塞。
  3. **轻度查询重复与迁移函数偏长**（`src/continuation.ts:43` 等重复最新版本号查询；`src/schema.ts:180-244` `upgrade()` 单函数覆盖 v1–v5→v6）：当前代码紧凑清晰且并发启动有 `previous === current` 守卫，后续若升级至 v7+ 建议按版本拆步。

### Spec
- **缺失或部分实现**：**0 项**（在复核员 #2 范围内）。
- **范围蔓延（Scope Creep）**：**0 项**。
- **实现错误**：**0 项**。
  - 附注：升级自 B03/B04.1 的既有 `revision_jobs` 旧行 `expected` 为 `NULL`，其历史失败状态按 `README.md` 明示降级为 `clarify`，属预期设计边界（已在 Case 2.5 验证安全）。

**双轴汇总**：Standards 0 项硬违规 / 3 项非阻塞观察（最值得关注：默认 `journal_mode=delete` 与文档 WAL 提法差异）；Spec 0 项缺失 / 0 项蔓延 / 0 项实现错误。

---

## 4. 实测、模拟与未覆盖边界说明

- **本机真实实测**：真实多进程 Node HTTP 服务（`127.0.0.1:0`）、真实 SQLite 磁盘库（含 rollback 与 WAL 活页）、真实 `sqlite3` CLI 只读审计、真实 `node src/cli.ts` 子进程、真实 stdio MCP（`@modelcontextprotocol/sdk` + `node src/mcp.ts`）、真实 B04.1 父代码（`99253dd4`）启动与升级回退、真实 `SIGKILL` 进程强杀与 socket 断连。
- **测试替身/模拟**：故障注入通过隔离网关脚本 `scripts/r2_gateway.ts` 的临时 SQLite 触发器与 `response.end` 截断完成（正式产品代码无故障入口）；B03 暂停回调使用本地进程内模拟 `model` 适配器，未接入任何真实外部模型。
- **未在本任务覆盖（分工明确）**：
  - 1,000 并发 60 秒正式分档压测（由常驻 QA 独占隔离执行，本复核严格避免发起高压）
  - 双侧授权细粒度矩阵 / Chrome 迟到响应 / 差异 1M 单元退化专项（由复核员 #1 负责）
  - Chrome 桌面/窄屏三入口与 F53 交互界面边界（由复核员 #3 负责）
  - PostgreSQL / 云标准版 / 真机 / 真实外部模型（不在本卡单机本机实测范围）

---

## 5. 清理、脱敏与零残留确认

- **临时站点与凭据清理**：已彻底删除 `reviewer2-evidence/tmp-sites/`；`find reviewer2-evidence -name '*.token'` 返回 **0 命中**。
- **Bearer 令牌脱敏扫描**：对整个 `reviewer2-evidence/` 执行 `Bearer [a-f0-9]{16,}` / `BC_TOKEN=[a-f0-9]{16,}` 扫描及对 `logs/` 执行 `Bearer` 扫描，均为 **0 命中**。
- **进程零残留**：确认所有测试网关与子进程均已退出，无任何残留 `node` 子进程；未派生任何子任务/辅助 worker。
- **源码只读边界**：`diff -rq` 对比 `repo-reviewer-2` 与原始冻结副本 `repo` 为 **0 差异**；`repo-b041-parent` 与 `../../../..` 零修改。
