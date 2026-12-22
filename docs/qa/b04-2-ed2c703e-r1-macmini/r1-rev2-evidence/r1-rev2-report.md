# B04.2 第 1 轮复验 · 独立复核 #2 报告（提交 `ed2c703e`）

## 1. 复核结论与运行配置

- **最终结论**：**PASS（全部复核项通过，0 缺陷，0 阻断）**
- **复核范围**：S16-A3 `task.continue` 双进程同步栅栏竞写与 4 点故障注入恢复、幂等冲突矩阵与 V10 旧键重放；B03 历史缺陷修复（暂停模型回调期并发推进后 `revision.status` 返回 `409 stale`、撤权/换助手/过期先于 `stale` 及 6 轮 `b03-recovery.test.ts` 连跑）；四代真实旧库升级（2/3/4/5 → 6）、双点 DDL 回滚、活 WAL 快照、双进程并发启动升级、隔离回退 v5、`BC_CONTINUE_READONLY=1` 与跨切片三端一致性回归。
- **目标冻结提交**：`ed2c703e0c77c6e55f036d225349065657870b11`（父提交 `6229ca853283db442dacc4eb7e17c3c6f0cc041c`，树 `6501d562ecc7e3be808c58cb32745ab3dc8e918d`，B04.1 基线 `99253dd46f845ede318ad71ec2e33a19adbd8ec7`）。
- **副本一致性核验**：开测前与收尾后均以 `git --git-dir=.../git-mirror.git archive` 逐文件比对：
  - `repo-r1-rev2` 与 `ed2c703e` 完全一致（`diff -rq` 退出码 `0`）。
  - `repo-b041-parent` 与 `99253dd4` 完全一致（`diff -rq` 退出码 `0`）。
  - 未触碰正式目录 `../../../..` 及产品代码。
- **执行模式与模型档位**：Orca 独立托管复核成员（单员独立执行，未再拆分下级子任务；未标作原生 Swarm）；实际生效模型 `gemini-4-neon`，推理档 `xhigh`。
- **本机环境**：macOS（Mac mini），Node `v24.23.0`，pnpm `10.34.9`，SQLite `3.51.0`；全部服务绑定 `127.0.0.1:0` 随机回环端口，零外网/真实模型/私人数据接触。

## 2. 必读依据核实与采用技能

开测前已逐一读取并核实以下文档可读：
1. `../../../handoffs/BotCamp-施工与技能约定.md`
2. `../../../handoffs/QA-交验执行约定.md`
3. `$HOME/.agents/skills/code-review/SKILL.md`
4. `../../../../AGENTS.md`、`team/QA.md`、`team/当前任务.md`

**实际采用技能**：`code-review`（`$HOME/.agents/skills/code-review/SKILL.md`）。本轮未触发异常失败，无需调用 `diagnosing-bugs`。
- **Spec 轴核对（`6229ca85..ed2c703e`）**：0 缺陷。`web/Compare.tsx` 对无变化 `(a === baseline && b === target)` 早退并禁用同版互换按钮，且关闭再打开同版仍通过 `open` 状态变化正常请求对比；`web/EditDialog.tsx` 在 `choose` 与 `select` 对 `401 unauthenticated` 立即调用 `logout()` 清空私稿，保留 `403` 等非失权分支；`web/Workspace.tsx` 在 `continuationPaused=true` 时提供「追加正文」直达 `kind: 'append'`；后端 `src/continuation.ts`、`src/revision.ts`、`src/schema.ts` 未受回退改动影响。
- **Standards 轴核对（`6229ca85..ed2c703e`）**：0 硬性规范违规，改动克制且无夹带重构。结合对 `src/schema.ts` 升级路径的审查，明确补充了活 WAL 未 checkpoint 页与双进程同时调用 `openSite()` 的实测用例并全部验证通过。

## 3. 基线校验与官方四代升级套件（全新重跑）

| 检查项 | 执行命令（在 `repo-r1-rev2` 下） | 退出码 | 结果计数 / 耗时 | 日志文件 |
| --- | --- | --- | --- | --- |
| 类型检查 | `pnpm check` | `0` | 无报错 | `logs/pnpm-check.log` |
| 全量无头单测 | `pnpm test:headless` | `0` | `76/76 pass`（0 fail，9305.9ms） | `logs/pnpm-test-headless.log` |
| 官方四代升级链 | `GIT_DIR=.../git-mirror.git node --test tests/b02-upgrade.ts tests/b03-upgrade.ts tests/b041-upgrade.ts tests/b042-upgrade.ts` | `0` | `4/4 pass`（schema 2/3/4/5 → 6，344.9ms） | `logs/upgrade-4gen-tests.log` |

## 4. 独立复核项 #1：`task.continue` 双进程同步栅栏、4 点故障注入、幂等矩阵与 V10 重放（S16-A3）

执行命令：`node r1-rev2-evidence/scripts/s16-a3-verify.ts`（退出码 `0`，详单见 `logs/s16-a3-result.json` 与 `logs/s16-a3-verify.log`）。

### 4.1 双进程同步栅栏竞写（8 组场景，跨 2 个真实 OS 进程指向同一 SQLite 库）

| 场景 | 双进程 PID | 并发请求数 | HTTP 响应分布 | SQLite 增量 | 校验结论 |
| --- | --- | --- | --- | --- | --- |
| 同 key 2 路同步栅栏 | 43552 / 43553 | 2 | `200 completed` × 2 | versions+1, receipts+1, messages+2, draft_actions+1 | 逐字节一致回执、只增 1 版、定稿 V3 不动 |
| 同 key 16 路突发 | 43619 / 43620 | 16 | `200 completed` × 16 | versions+1, receipts+1, messages+2, draft_actions+1 | 16 路逐字节一致、只增 1 版 |
| 异 key 同预期最新头 2 路 | 43686 / 43687 | 2 | `200 completed` × 1, `409 stale` × 1 | versions+1, receipts+1, messages+2, draft_actions+1 | 严格 1 胜 + 1 `stale` |
| 异 key 同预期最新头 16 路突发 | 43752 / 43754 | 16 | `200 completed` × 1, `409 stale` × 15 | versions+1, receipts+1, messages+2, draft_actions+1 | 严格 1 胜 + 15 `stale` |
| 同 key 异参 2 路 | 43832 / 43833 | 2 | `200 completed` × 1, `409 conflict` × 1 | versions+1, receipts+1, messages+2, draft_actions+1 | 严格 1 胜 + 1 `conflict` |
| 同 key 异参 8 路突发 | 43898 / 43899 | 8 | `200 completed` × 1, `409 conflict` × 7 | versions+1, receipts+1, messages+2, draft_actions+1 | 严格 1 胜 + 7 `conflict` |
| `continue` × `compare` 2 路交错 | 43964 / 43965 | 2 | `continue 200` × 1, `compare 200` × 1 | versions+1（compare 0 写入） | 双成功且 diff 无损还原 V2/V5 |
| `continue` × `compare` 16 路交错 | 44030 / 44031 | 16 | `continue 200` × 8, `compare 200` × 8 | versions+1（compare 0 写入） | 8 路 continue 一致，8 路 compare 全无损还原 |

### 4.2 4 点故障注入（注入后、重启前只读审计 + 冷重启原键三端重放恢复）

每次注入均使用独立新库，重启前同时用 Node `DatabaseSync({ readOnly: true })` 与 `sqlite3 -readonly` 核验 `integrity_check=ok`、`foreign_key_check=[]`、零孤立消息/版本/文件/动作记录：

1. **点 1 · 写回执前中止（`BEFORE INSERT ON receipts` ABORT）**：
   - 触发点观测：事务内已 staged `messages+2 / versions+1 / files+1 / progress+1 / draft_actions+1 / receipts+0`，外部只读读者 0 可见，HTTP 返回 `503 unavailable`。
   - **重启前只读核验**：全表行数增量 `{}`、表哈希与故障前逐字节一致、0 孤立记录、`integrity_check=ok`、`foreign_key_check=[]`。
   - **冷重启原键重放**：HTTP/CLI/stdio MCP 三端返回完全一致的 V6 回执（`ref-redacted`），默认对比为 `V3→V6`，`personalFinal` 保持 V3。
2. **点 2 · 写版本前 `SIGKILL`（`BEFORE INSERT ON versions` 立即自杀）**：
   - 触发点观测：2 条消息（`continue` + `reply`）已写入未提交事务（`messages: 12→14, versions: 10`），外部读者 0 可见，进程以 `SIGKILL` 退出，HTTP 请求断连（`fetch failed`）。
   - **重启前只读核验**：2 条未提交消息完全回滚消失（`deltaFromBefore={}`，0 孤立消息，全表哈希与故障前一致，`integrity_check=ok`、`foreign_key_check=[]`）。
   - **冷重启原键重放**：HTTP/CLI/stdio MCP 三端安全提交 V6（`ref-redacted`），仅增 1 版。
3. **点 3 · 写回执前 `SIGKILL`（`BEFORE INSERT ON receipts` 立即自杀）**：
   - 触发点观测：`messages+2 / versions+1 / files+1 / progress+1 / draft_actions+1` 均已进入未提交事务后被 `SIGKILL` 终止，客户端断连。
   - **重启前只读核验**：全事务原子回滚（`deltaFromBefore={}`，0 半写、0 孤立记录、`integrity_check=ok`、`foreign_key_check=[]`）。
   - **冷重启原键重放**：HTTP/CLI/stdio MCP 三端安全提交 V6（`ref-redacted`），仅增 1 版。
4. **点 4 · 已提交丢响应（HTTP 200 提交后、响应字节发出前 `response.destroy()`）**：
   - 触发点观测：服务端已落库并准备返回 `200` 时销毁连接，客户端收到 `fetch failed`。
   - **重启前只读核验**：SQLite 已完整提交 1 版（`versions+1, messages+2, receipts+1, draft_actions+1, files+1, progress+1`），0 孤立记录、`integrity_check=ok`、`foreign_key_check=[]`。
   - **冷重启原键重放**：HTTP/CLI/stdio MCP 三端精确返回已落库的原回执 `ref-redacted` 与原版本 `ref-redacted`，**绝不重复增版**。

### 4.3 幂等冲突矩阵（13 项）与推进至 V10 后旧键重放

- **幂等冲突矩阵（13/13 通过）**：同 `requestKey` 变更 `instruction`、`baseVersionId`、`sourceId`、`fileId`、`taskId`、`expectedLatestVersionId`，跨操作复用同键于 `task.append` / `task.note` / `task.shorten` / `task.finalize` / `task.revise`，以及受托同键换不同 `grantId` 共 12 项全部返回 `409 conflict`；受托缺 `grantId` 返回 `403 forbidden`；全程 0 业务写入。
- **推进至 V10 后旧键重放**：顺序推进 V5 → V6（本人 `continue`）→ V7（助手 `continue`）→ V8（`append`）→ V9（`shorten`）→ V10（`continue`），随后经 HTTP / CLI / stdio MCP 重放 V6 旧键与受托 V7 旧键：全部严格返回各自原回执，V10 不被覆盖、不增 V11、`personalFinal` 始终停留在 V3、V1..V10 全量正文 SHA-256 与 SQLite 全表哈希 0 变化。

## 5. 独立复核项 #2：B03 历史缺陷修复与 6 轮恢复稳定性

执行命令：`node r1-rev2-evidence/scripts/b03-stale-verify.ts`（退出码 `0`，详单见 `logs/b03-stale-and-6x-result.json` 与 `logs/b03-stale-verify.log`）。

### 5.1 暂停模型回调期间并发推进与 `revision.status` 校验（6/6 通过）

- 本人并发 `task.continue` / 并发 `task.append`、受托助手并发 `task.continue`：
  - 核查 SQLite `revision_jobs.expected` 准确记录请求时 V5 头 ID；并发推进至 V6 后，模型暂停期通过 HTTP / CLI / stdio MCP 查询 `revision.status` **三端均准确返回 `409 stale`**；放行迟到模型回调后返回 `409 stale`，`revision_jobs.state = 'failed'`、`replacement = NULL`（零缓存迟到文本），释放后再查 `revision.status` 仍为 `409 stale`（不会误报 `422 clarify`）。
- **撤权 / 换助手 / 过期先于 `stale`（3/3 通过）**：
  - 受托助手在并发推进造成 `409 stale` 后，依次执行 `grant.revoke`、`assistant.switch`（换助手改变 epoch）、以及自然时钟过期（超过 `expiresAt`），三端重查 `revision.status` 与放行迟到回调全部返回 **`403 forbidden`**（严格优先于 `409 stale`），且 `replacement = NULL`。

### 5.2 独立连跑 6 轮 `tests/b03-recovery.test.ts`（6/6 轮全绿，0 超时，0 残留进程）

| 轮次 | 退出码 | 耗时 (ms) | 通过 / 失败 / 取消 | 轮后残留进程 | 日志 |
| --- | --- | --- | --- | --- | --- |
| Round 1 | `0` | 1413 | 6 / 0 / 0 | 0 | `logs/b03-recovery-round-1.log` |
| Round 2 | `0` | 1649 | 6 / 0 / 0 | 0 | `logs/b03-recovery-round-2.log` |
| Round 3 | `0` | 1524 | 6 / 0 / 0 | 0 | `logs/b03-recovery-round-3.log` |
| Round 4 | `0` | 1622 | 6 / 0 / 0 | 0 | `logs/b03-recovery-round-4.log` |
| Round 5 | `0` | 1788 | 6 / 0 / 0 | 0 | `logs/b03-recovery-round-5.log` |
| Round 6 | `0` | 1687 | 6 / 0 / 0 | 0 | `logs/b03-recovery-round-6.log` |

## 6. 独立复核项 #3：真实四代升级、失败保护、活 WAL、并发升级、`BC_CONTINUE_READONLY=1` 与跨切片回归

执行命令：`node r1-rev2-evidence/scripts/upgrade-readonly-parity-verify.ts`（退出码 `0`，详单见 `logs/upgrade-readonly-parity-result.json` 与 `logs/upgrade-readonly-parity-verify.log`）。

1. **B04.1（`repo-b041-parent`，`99253dd4`，schema 5）真实 HTTP 建链**：经独立 HTTP 服务顺序完成 V1(`submit`) → V2(`append`) → V3(`revise`) → V4(`shorten`)、`personalFinal=V2`（generation=1）、副稿件 `task.note` + `message.move` 至主任务（`originTaskId !== taskId`），并签发 4 类旧授权（`read`、`download`、`note`、`finalize`）。
2. **双点 DDL 冲突回滚**：
   - 点 1（`widenScopes` 建表冲突：`table new_grants already exists`）：事务回滚，schema 仍 5，15 张表全行/rowid 与备份逐行一致，`repo-b041-parent` 完整可读。
   - 点 2（`widenScopes` 完成后 `ALTER TABLE revision_jobs ADD COLUMN expected` 冲突：`duplicate column name: expected`）：整事务回滚，`draft_actions` 无 `expected` 列，schema 仍 5，`PRAGMA foreign_keys=1`，`repo-b041-parent` 完整可读。
3. **真实升级至 schema 6、默认对比、旧权零扩权与手动回退 v5**：
   - 升级后自动生成 1 个 `before-b042-*.sqlite` 快照，`user_version=6`、`integrity_check=ok`、`foreign_key_check=[]`。
   - 历史每版默认 `task.compare` 全部命中真实底稿并无损还原正文：V1→`no_base`、V2→`V1→V2`、V3→`V2→V3`、V4→`V3→V4`；升级后基于 V2 续改生成 V5，默认对比 `V2→V5`，`personalFinal` 仍在 V2。
   - 4 类旧授权（`read`/`download`/`note`/`finalize`）尝试调用 `task.continue` 与 `task.compare`（显式双侧及默认 `baseGrantId`）全部返回 `403 forbidden`（零扩权、0 写入）；合法旧 `read` 与 `download` 仍正常可用，且目标任务只读助手不可见移入的私密备注。
   - 确认 `repo-b041-parent` 拒绝直接打开 schema 6 库（`Incompatible site`）；经「手工目录备份」与「自动快照 `before-b042-*.sqlite` 隔离恢复」两种方式启动 `repo-b041-parent` 真实 HTTP 服务，均恢复至 schema 5、历史与 `personalFinal=V2` 逐字节一致、旧下载授权正常。
4. **活 WAL 快照升级**：将 v5 库切为 `WAL` 模式并由独立只读连接持有读事务阻止 checkpoint，经 B04.1 HTTP 写入新 V5 与备注，确认升级瞬间 `site.sqlite-wal` 存在 **148,352 字节**未合入主库的活 WAL 页；`ed2c703e` 升级生成的独立 `before-b042-*.sqlite` 快照在不带 `-wal`/`-shm` 的全新隔离目录由 B04.1 打开即完整包含 WAL 中的 V5 与备注（`integrity_check=ok`），升级后主库 schema=6 数据完整。
5. **双进程并发启动升级**：两个真实进程（PID `45300`、`45301`）在同步栅栏处同时调用 `openSite()` 升级同一 schema 5 库：双进程均成功启动且均处于 `user_version=6`、`PRAGMA foreign_keys=1`；生成 2 份独立一致的 schema 5 快照（均通过 B04.1 只读与完整性校验）；升级后跨进程写读一致。
6. **`BC_CONTINUE_READONLY=1` 三端（HTTP / CLI / stdio MCP）一致性**：
   - `task.read` 返回 `continuationPaused: true`，历史与 `personalFinal=V3` 完整保留；
   - 新 `task.continue` 与新 `grant.issue(permission='continue')` 三端全返回 `403 forbidden`（0 写入）；
   - 暂停前已完成 V6 的原键重放三端仍成功且 `deepStrictEqual`；
   - B02 `task.append` 从**指定历史版 V3**（生成 V7，`base=V3`）及**首版 V1**（生成 V8，`base=V1`）均在三端正常写入与重放，默认对比准确指向 `V3→V7`、`V1→V8`；
   - `task.compare`、`task.download`、`task.read`、`grant.issue(permission='compare')` 全正常且三端一致。
7. **跨切片回归与三端 `deepStrictEqual`**：
   - `message.move` 移动 V4/V5 共享来源消息至任务 B 后，`chat.list` 与任务 B 讨论中 `taskId=taskB`、`originTaskId=taskA` 不变，任务 B 只读助手不可见该移入私密消息；
   - 同源多版精确指定 V4（与 V5 共享 `sourceId`）续改生成 V6，结果准确继承 V4 而非 V5，默认对比 `V4→V6`，`personalFinal` 始终停留在 V3；`fromVersion()` 7 组中英文/缺失版号/多行/非续改边界用例全通过；
   - `message.move`、`chat.list`、`task.read`(owner/reader)、`task.continue`、`task.list`、`task.choose`、`task.compare`、`task.download` 共 9 项操作在 HTTP / CLI / stdio MCP 三端严格 `assert.deepStrictEqual`。

## 7. 清理、脱敏与未测范围

- **临时资源清理**：已彻底删除 `r1-rev2-evidence/tmp-sites/`；全证据目录 `*.token` 计数 = `0`，`*.sqlite*` 计数 = `0`；本复核任务残留进程 = `0`；`repo-r1-rev2` 与 `repo-b041-parent` 复核前后逐文件一致。
- **脱敏扫描**：交付前对 `r1-rev2-evidence/` 全量日志与报告执行凭据脱敏扫描，0 真实令牌、0 凭据头、0 环境变量凭据值命中（详见最终校验记录）。
- **未测范围说明**（超出本复核员分工或受边界限制）：
  - 浏览器桌面/窄屏 UI、触控同版互换与 401/403 页面交互（由同批并行复核员覆盖）；
  - 1,000 并发 60 秒正式混合负载压测与独立账本核对（由常驻 QA 独立统筹执行）；
  - PostgreSQL 17 / 云端多实例存储实现（本轮仅验个人版 SQLite；云端 PG 须另行实测签收）；
  - 物理断电、存储介质损坏、真实外部模型与付费服务。
