# B04.3 N11 独立事实核账原样核验与定向退修交付报告

- **任务 / 分派**: `task-redacted` / `ctx-redacted`（含增补指令 `msg-redacted`、`msg-redacted`）
- **协调者 / 执行者**: `orca_session_id:ref-redacted` / `orca_session_id:ref-redacted`（单人串行完成，未启用子代理或并发助手）
- **模型与推理档依据**: 系统派工注入 `Configured model=gemini-4-neon effort=xhigh`（本机 Mac mini 终端无后端运行时自省接口，如实引用派工配置）。
- **唯一工程根目录**: `../../../..`（`HEAD` 保持 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，原 42 个暂存文件、治理文件与历史证据未动）
- **独占证据目录**: `.evidence/B043-audit-3ca4333a/verify-n11-a2cc97e1/`
- **适用方法技能**: 已核 `~/.agents/skills/` 可读，按 `tdd`（先封存预期与原样红例，再定向退修并全量复测）与 `diagnosing-bugs`（原样复现、根因定位、反例验证）执行。

---

## 一、治理、查重与 N11 清单及输入/成品/补丁校验

### 1.1 治理与生效施工包 SHA-256（`logs/00-governance-sha256.log`）
| 文件 | SHA-256 | 结果 |
|---|---|---|
| `AGENTS.md` | `5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d` | 一致 |
| `team/Dev.md` | `031106185d0791e3d0bc41c01d62c7f1871ef600d210a0ac37b3d06a2874c8b2` | 一致 |
| `team/当前任务.md` | `5c0ab10a5a7608e60579bf889cee11bd34ee3c0cb5ced277bbb4e4a8812e3a25` | 一致 |
| `BotCamp-施工与技能约定.md` | `83a80fb4e7c9466eaf2eead67edd09891d0f234607d3a7747c61450b0e4a2f04` | 一致 |
| `B04.3-Agent-Network-移除重复能力.md` | `3eda83d46ee4719af19009953e6c58dd7a8b837f50304c5e797081c2bea5a48a` | 一致 |
| `全切片去重-校验值.txt`（9/9 项） | `a39ba537c720c35ec7a1f6895e235e1fd7978151c76335b0f3405bb18a3d394d` | 9/9 OK |
| `~/.agents/skills/{tdd,diagnosing-bugs}/SKILL.md` | — | 均可读 |

### 1.2 N11 精确树核验（`a2cc97e1c705ceaa53e07616de9fe12b57857201`）
- **树与父版**: `tree` = `a2cc97e1c705ceaa53e07616de9fe12b57857201`，父版 = `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，相对 N10 (`3dc43aca05e6921d36173170df39539ccf644a0f`) 仅改 2 件（`M tests/b043-audit-semantics.test.ts`、`M tests/b043-audit.ts`）。
- **清单与 Git 对象**: `.evidence/B043-agent-network-f4e0c81e/n11/{tree,delta-files,files,from-parent,delta.patch}` 全部逐字节精确匹配；全树 139 个 Git 对象全部为有效 `blob` 且权限模式全为 `100644`；`git diff 3dc43aca a2cc97e1` 与前轮补丁 `audit-rework-n7-to-n10.patch` (`51a2c123...`) 逐字节完全一致。
- **独立边界**: `tests/b043-audit-semantics.ts` 在 N11 与退修成品中均不存在；`tests/b043-audit.ts` 与 `tests/b043-audit-semantics.test.ts` 均零导入 `src/` 或 `packages/`，零旧语义判定器或历史内置词典。

### 1.3 唯一 N11 基准增量补丁及输入/成品 SHA-256（`deliverables.sha256`）
| 分类 | 文件路径 | SHA-256 |
|---|---|---|
| **N11 基准输入** (`a2cc97e1`) | `tests/b043-audit.ts` | `315d16457534e0bb813946cb0b491be02e26c916d9c2ba9a5441175b96b53ddd` |
| **N11 基准输入** (`a2cc97e1`) | `tests/b043-audit-semantics.test.ts` | `34ae410a0fb23ae6eadcd8d5a049cec705b924d56ccbbc665562b7ce2b61a699` |
| **退修后成品** | `tests/b043-audit.ts` | `235694718bc8525118cee6ab7a71df97b807e23360fa4bdd903c8640ad7b316d` |
| **退修后成品** | `tests/b043-audit-semantics.test.ts` | `50fca720412af2f4e0046b88bb663ce188d318a25e71377206889cced70ebef1` |
| **唯一 N11 基准补丁** | `.evidence/B043-audit-3ca4333a/verify-n11-a2cc97e1/audit-rework-n11-expiry-reissue.patch` | `db4d6032eb51da75f69216ebd27d7a49bada2f053387e2daa2050dcda8d8a0a7` |
| 事前预期封存 | `.evidence/B043-audit-3ca4333a/verify-n11-a2cc97e1/prior-n11-rework-expectations.md` | `257f58595994f94edb5c9ab4c19cfae1de14401820bca50c39c8e7ecda6804fe` |
| 实跑探针（N11 会话/取代） | `.evidence/B043-audit-3ca4333a/verify-n11-a2cc97e1/run-n11-session-as-is.mjs` | `f91f3a0f9e0d30256e2c1555503b45c10eca6ba6753a9f20742703a7088a04ed` |
| 实跑探针（71 项期限/重签/会话） | `.evidence/B043-audit-3ca4333a/verify-n11-a2cc97e1/run-n11-expiry-reissue-probe.mjs` | `84c268db045b63e46d3e27dcace682141855a8fab6149e577771e9d13862f3d6` |

- **补丁适用性实测**: 在全新干净导出的 N11 (`a2cc97e1`) 副本执行 `git apply --check` 与 `git apply` 均退出 `0`（仅触及上述 2 文件），成品与退修工作副本逐字节一致，且 `npx tsc --noEmit` + `node --test tests/b043-audit-semantics.test.ts`（20/20）通过（`rework-logs/08-patch-apply-smoke.log`）。

---

## 二、N11 原样独立复核与红例封存（零补丁，未复用旧树结果）

在独立干净导出的未修改 N11 (`a2cc97e1`) 上全量全新复跑：

| 检查项 | 原样 N11 结果 | 证据日志 |
|---|---|---|
| `npx tsc --noEmit` | 退出 `0` | `logs/01-n11-tsc.log` |
| 10 组内置套件（`b043-audit-semantics` 19、`b043-audit-r2` 1、`b043-extra-audit` 113、`b043-extra` 13、`b043-recovery` 10、`network-supersede` 45、`network-approval` 36、`b041` 30、`b042` 43、`b043-success` 3） | 全部退出 `0`（合计 **313/313 PASS**） | `logs/02-n11-*.log` |
| 正式入口实跑 Part A + R1–R9（`run-n7-verify.mjs verify-fixed`） | 退出 `0`（12/12 + 26/26） | `logs/03-n11-live-r1-r9.log` |
| 正式入口实跑 S1–S4（`run-n8-supersede-probe.mjs verify-fixed`） | 退出 `0`（12/12） | `logs/04-n11-live-s1-s4.log` |
| 正式入口实跑 N11 会话留行与取代（`run-n11-session-as-is.mjs`） | 退出 `0`（13/13，CLI/API 一致） | `logs/05-n11-live-session-supersede.log` |
| **原样留红 · 147 (`linked-snapshots.mjs` 隔离副本)** | **退出 `1`**：`cancel instead of supersede` 相对 `ready` 基线误退 `0`；`historical deletion without an observed tombstone` 退 `0` | `logs/07-n11-asis-147-148-149-red.log` |
| **原样留红 · 148 (`linked-deadline.mjs` 隔离副本)** | **退出 `1`**：同号改为 `old.expiresAt + 1`、`1000`、`NULL` 相对 `ready` 基线全误退 `0`（相对终态 `-1` 基线均退 `1`） | `logs/07-n11-asis-147-148-149-red.log` |
| **原样留红 · 149 (`resign.mjs` 隔离副本)** | **退出 `1`**：`continue` 与 `shorten` 的合法 `P1 -> P2 -> supersede` 相对 `P1` 基线均在 `tests/b043-audit.ts:2188` 误拒（`P2` 基线与 `cancel` 均退 `0`） | `logs/07-n11-asis-147-148-149-red.log` |
| **原样留红 · 71 项独立对照 (`run-n11-expiry-reissue-probe.mjs as-is`)** | **48/71 匹配预期、23 项偏差**：2 项 `P1->P2->supersede` 误拒 + 20 项同号/伪重签期限漏检 + 1 项注销后新增调用漏检 | `logs/06-n11-asis-counterexamples.log` |

---

## 三、根因、定向退修内容与视图分列验证结果

### 3.1 根因与不变量设计（仅改 `tests/b043-audit.ts` 与 `tests/b043-audit-semantics.test.ts`）
1. **单快照 `agent_calls` 期限与编号配对不变量**：
   - 非整稿操作（`ask`/`choose`/`organize`/`review`/`rewrite`）禁止携带 `preview_id` 或 `expires`。
   - `continue`/`shorten` 一旦 `preview_id !== null`：状态必须为 `ready|completed|cancelled`，**`expires` 不可为 `NULL`**，且正期限必须满足通用因果约束 **`expires > created`**（不特判 `1000`，同时保持 pre-N3 `completed` 且 `preview_id=NULL, expires=NULL` 历史兼容）。
   - `preview_id === null` 时不允许携带正期限（仅允许 `NULL` 或合规 2 段本人草稿的 `-1`）；`expires === -1` 单快照仍须存在后续同范围 `B`（`other.rowid > call.rowid && other.created >= call.created`）。
2. **`ready` 基线分叉校验（同时修复 147/148 漏检与 149 误拒，且防松弛）**：
   - `AgentCallRecord` 新增三个脱敏可选字段：`created`、`requestDigest`、`supersedeScopeHash`（仅 2 段本人 `continue`/`shorten` 以域分离哈希记录，不泄露原始会话摘要或键，兼容缺字段旧基线）。
   - 从 `ready` 基线出发，`outputDigest` 在 `ready|completed|cancelled` 下均不得被修改。
   - **同预览号 (`next.previewIdHash === prior.previewIdHash`)**：
     - 若 `next.state === 'cancelled'`：`next.expires` 必须等于 `prior.expires`（正常同号取消）或 `-1`（且必须存在**基线后新受理**的同范围 `B`）；改为 `+1ms`、`-5000ms`、`1000`、`NULL` 等任何其他值均判 `audit_conflict`。
     - 若 `next.state === 'ready' | 'completed'`：`next.expires` 必须严格等于 `prior.expires`。
   - **合法换号重签 (`next.previewIdHash !== prior.previewIdHash`)**：
     - 仅允许 `continue`/`shorten` 且目标状态为 `ready|completed|cancelled`（终态与已注销未交付调用永不允许换号）。
     - 若 `next.expires !== -1`（重签后仍 `ready`/`completed`/正常取消）：必须满足 **`next.expires > prior.expires`**（杜绝伪造换号并沿用/回退旧期限）。
     - 若 `next.expires === -1`（重签后被取代）：必须存在**基线后新受理**的同范围 `B` 且 **`B.created >= prior.expires`**（证明 `P1` 已过期后才可能重签 `P2` 并被 `B` 取代；在 `P1` 过期前被 `B` 取代后篡改 `preview_id`、或无基线后新 `B` 仅有基线前旧 `B0` 伪造 `-1`，均立即判 `audit_conflict`）。
3. **会话缺行与注销后复用**：
   - **可证收紧**：将 `before.sessionRecords` 中全部 `expires=0` 的注销留行一并纳入 `retiredSessionHashes`，并禁止基线后新增任何引用已注销/已缺失会话的 `agent_calls` 或 `revision_previews` 行。
   - **可证边界（如实保留不误拒历史）**：经核 `git diff 0fd9f0ac a2cc97e1 -- src/schema.ts src/service.ts`，`sessions(digest, actor, expires) STRICT` DDL 与 `PRAGMA user_version = 9` 在 N1–N8 与 N9–N11 完全相同，schema 6/7/8 与 N1–N8（schema 9）在 `session.logout` 和过期时均合法 `DELETE FROM sessions`。因此**活会话基线 (`expires > 0`) -> 末态缺行**无法凭当前版本号或双快照与合法旧站注销删行区分，必须保持退出 `0`；而**注销留行基线 (`expires = 0`) -> 末态缺行 / 复活 / 换 `actor`** 可直接证伪，退出 `1 (audit_conflict)`。

### 3.2 退修后按视图分列实测结果（全部 CLI 与直接 API `AuditFailure` 分类完全一致）

| 场景类别 | 单快照 | `P2` 基线 | `P1` / `ready` 基线 | 终态基线 | 说明与证据 |
|---|---|---|---|---|---|
| 合法同号取消（`continue`/`shorten`） | `0` | — | `0` | `0` | 保留原正期限（`rework-logs/04`） |
| 合法先取消再受理 `B`（`continue`/`shorten`） | `0` | — | `0` | `0` | 不凭 `B` 事后存在倒推 `A` 先后（`rework-logs/04`） |
| 合法持久受理取代（`continue`/`shorten`） | `0` | — | `0` | `0` | `A` 保留原号、`expires=-1` 且有新 `B`（`rework-logs/03,04`） |
| 合法 `P1 -> P2` 重签后取消（`continue`/`shorten`） | `0` | `0` | `0` | `0` | 0 二次调用，`P2.expires > P1.expires`（`149 resign.mjs` 4/4 + `rework-logs/04`） |
| 合法 `P1 -> P2` 重签后取代（`continue`/`shorten`） | `0` | `0` | **`0`（已修）** | `0` | 0 二次调用生成 `A`，新 `B.created >= P1.expires`（`149 resign.mjs` 4/4 + `rework-logs/04`） |
| 反例：同号 `-1` 改回**原正期限 `old.expiresAt`** | `0` | — | `0` | **`1 (audit_conflict)`** | 单库与 `ready` 基线不可区分“先取消再受理 `B`”；终态 `-1` 基线拒（`148 linked-deadline.mjs`） |
| 反例：同号 `-1` 改为 **`old.expiresAt + 1` / `-5000`** | `0` | — | **`1 (audit_conflict)`** | **`1 (audit_conflict)`** | 看似合理正期限，无特判，相对 `ready` 基线即拒（`148` + `rework-logs/04`） |
| 反例：同号 `-1` 改为 **`1000`** (`<= created`) | **`1 (audit_conflict)`** | — | **`1 (audit_conflict)`** | **`1 (audit_conflict)`** | 通用 `expires > created` 单快照即拒（`147`/`148` + `rework-logs/04`） |
| 反例：同号 `-1` 改为 **`NULL`** | **`1 (audit_conflict)`** | — | **`1 (audit_conflict)`** | **`1 (audit_conflict)`** | `preview_id != NULL => expires != NULL` 单快照即拒（`148` + `rework-logs/04`） |
| 反例：同号 `ready -> ready` 改 `expires + 1` | `0` | — | **`1 (audit_conflict)`** | — | 同号在未终态下也不允许改期限（`rework-logs/04`） |
| 防松弛：`P1` 未过期即被 `B` 取代后篡改假 `P2` | `0` | — | **`1 (audit_conflict)`** | — | 无 `B.created >= P1.expires` 新同范围 `B`（`rework-logs/04` + 单测第 20 项） |
| 防松弛：换号 `P2` 但期限沿用/回退至 `<= P1.expires` | `0` | **`1 (audit_conflict)`** | **`1 (audit_conflict)`** | — | 重签期限必须严格晚于 `P1.expires`（`rework-logs/04` + 单测第 20 项） |
| 防松弛：无新 `B` 或仅有基线前旧 `B0` 伪造 `expires=-1` | `0`（有旧 `B0`）/`1`（无 `B`） | — | **`1 (audit_conflict)`** | — | 取代须由基线后新受理同范围 `B` 支撑（`rework-logs/04` + 单测第 20 项） |
| 会话：活会话基线 -> 末态缺行 | `0` | — | `0`（活基线） | **`1 (audit_conflict)`**（注销后基线） | 活基线缺行属 schema-9 同构旧站边界；观测 `expires=0` 后缺行即拒（`147`/`148` + `rework-logs/04`） |
| 会话：观测 `expires=0` 后新增绑定该会话的调用 | `0` | — | — | **`1 (audit_conflict)`** | 已注销会话不得再产生新 `agent_calls`/`revision_previews`（`rework-logs/04` + 单测第 20 项） |

### 3.3 退修后全量回归汇总（`rework-logs/`）
- `npx tsc --noEmit`: 退出 `0`（`rework-logs/01-rework-tsc.log`）
- 全部 10 组内置套件: **314/314 PASS**（`b043-audit-semantics` **20/20**、`b043-audit-r2` 1/1、`b043-extra-audit` 113/113、`b043-extra` 13/13、`b043-recovery` 10/10、`network-supersede` 45/45、`network-approval` 36/36、`b041` 30/30、`b042` 43/43、`b043-success` 3/3；`rework-logs/02-rework-*.log`）
- 隔离复制运行主集成 3 组对照（未触碰 `n11/run` 或原脚本目录）：`147 linked-snapshots.mjs` **1/1 PASS**、`148 linked-deadline.mjs` **1/1 PASS**、`149 resign.mjs` **4/4 PASS**（`rework-logs/03-rework-147-148-149.log`）
- 独立 71 项实跑探针（`run-n11-expiry-reissue-probe.mjs rework`）: **71/71 PASS**（`mismatchCount: 0`，`rework-logs/04-rework-expiry-reissue-71.log`）
- 既定正式入口实跑回归：`run-n7-verify.mjs verify-fixed` 退出 `0`（`rework-logs/05`）、`run-n8-supersede-probe.mjs verify-fixed` 退出 `0`（`rework-logs/06`）、`run-n11-session-as-is.mjs` 退出 `0`（13/13，`rework-logs/07`）
- **脱敏核查**: 全部独立核账输出与报告均使用哈希/脱敏标识，未泄露原始 token、原始 `sessions.digest`、原始 `request_key` 或 `grantId`。

---

## 四、生效施工清单 X01–X20 与 Y01 映射表（QA 栏留空）

| 编号 | 本分工核验范围与结论 | N11 原样 / 退修证据 | 独立核账边界 / 缺口 | QA |
|---|---|---|---|---|
| **X01** | 非本分工直接实现项；核查清单及 B04.1 套件通过 | `logs/02-n11-b041.log`、`rework-logs/02-rework-b041.log` (30/30) | 产品入口/CLI 复核由兄弟组负责 | |
| **X02** | 非本分工直接实现项；B04.1/B04.2 外围套测通过 | `rework-logs/02-rework-b041.log`、`02-rework-b042.log` (43/43) | 真实助手/认证未启用 | |
| **X03** | 核查 `b043-audit.ts` 零旧语义/正则判断、零 `src/`/`packages/` 导入 | `logs/00-n11-export-sha256.log`、`rework-logs/08-patch-apply-smoke.log` | 独立核账仅核确定性事实与结构 | |
| **X04** | 核查无本地规则词典与旧语义复核器残留 | `rework-logs/02-rework-b043-audit-semantics.log` (20/20) | 产品侧文本生成质量不属核账范围 | |
| **X05** | 核查历史/新发分代 (`agent_history`)、`agent_consent` 不可删/代次单调/同代 `agent_id` 一致 | `logs/03`、`rework-logs/05` (R1–R2)、`rework-logs/02-rework-b043-audit-semantics.log` | 历史孤立代次单调用改名需基线或过程账 | |
| **X06** | 核查整稿 `continue`/`shorten` 2 段 `session_digest`、持久受理取代 (`expires=-1`)、同号期限与重签后取代 | `rework-logs/02-rework-network-supersede.log` (45/45)、`03-rework-147-148-149.log`、`04-rework-expiry-reissue-71.log` | 单库/ready 基线不凭 `B` 倒推 `A` 先后 | |
| **X07** | 核查 `ask`/`choose` 只读零写与 `proposal`↔`output_digest` 一致（R6） | `rework-logs/05` (R6)、`rework-logs/02-rework-b043-audit-semantics.log` | 只读语义质量由助手负责 | |
| **X08** | 核查 S03 `revision_previews` 持久受理取代、取消/取代双向翻转、首次签发单向扩展 | `rework-logs/02-rework-b043-recovery.log` (10/10)、`06-rework-live-s1-s4.log`、`07-rework-live-session.log` | 提前取消与在途取消在单快照中不可区分 | |
| **X09** | 核查 `task.review` 去重保序引用 `[1,0,1]->[1,0]`、`citations` 篡改拒账、`message.move` 合法改归与无回执拒账 | `rework-logs/03-rework-147-148-149.log`、`05` (R7)、`02-rework-b043-audit-semantics.log` | 独立核账不对待验库二次规范化 | |
| **X10** | 核查历史 4/5 离线显式见证、旧交付清单与新发分离（含无旧口语词典复算） | `rework-logs/02-rework-b043-audit-semantics.log`、`02-rework-b043-extra-audit.log` (113/113) | 4 站历史实库全迁移由历史迁移组独立覆盖 | |
| **X11** | 核查 `b043-audit.ts` 严格 `success.jsonl` 默认契约、显式 `--legacy-journal`、冲突优先于缺证/坏见证 | `rework-logs/02-rework-b043-success.log` (3/3)、`02-rework-b043-audit-r2.log` (1/1)、`02-rework-b043-audit-semantics.log` | 正式交验不开启旧兼容开关 | |
| **X12** | 核查 `agent_grants` 基线单调（R3）、双许可错绑、`grantIdHash` 校验、`v1:` 新授权前缀 | `rework-logs/05` (R3)、`02-rework-b043-success.log`、`02-rework-b043-audit-semantics.log` | 纯快照无法替代客户端实用 `grantIdHash` | |
| **X13** | 核查 `agent_calls` 绑定会话不可替换（R4）、`sessions.expires=0` 注销留行与缺行边界 | `rework-logs/05` (R4)、`07-rework-live-session.log`、`03-rework-147-148-149.log`、`04-rework-expiry-reissue-71.log` | 活会话基线至缺行受 schema-9 同构旧站所限，需注销后基线或客户端时序见证 | |
| **X14** | 核查单快照 `agent_approvals` 强制存在（R5）、18 项 `candidateDigest`、过期重签保留旧决定（S4） | `rework-logs/05` (R5)、`06` (S4)、`02-rework-network-approval.log` (36/36) | 非本分工改产品审批入口 | |
| **X15** | 非本分工直接实现项；确认外围 `b043-extra.test.ts` 与 `b043-extra-audit.test.ts` 通过 | `rework-logs/02-rework-b043-extra.log` (13/13)、`02-rework-b043-extra-audit.log` (113/113) | 宿主 CLI/MCP 外部联调由兄弟组负责 | |
| **X16** | 核查 `b043-audit.ts` 仅用合成/禁网替身验证，未引入真实模型依赖 | `rework-logs/01`–`08` | 真实 Claude/Codex 联调与付费未触及 | |
| **X17** | 核查 `b043-audit.ts` 不比较不同助手措辞是否相同，按各自请求与进程账验真 | `rework-logs/02-rework-b043-audit-semantics.log` | 真实智能提升对照由产品/联调组覆盖 | |
| **X18** | 核查预签发受托 `ready`（R8）、`failed->cancelled`（R9）、`agent_approvals` 与取消/取代闭环 | `rework-logs/05` (R8–R9)、`06` (S1–S4)、`02-rework-network-approval.log`、`02-rework-network-supersede.log` | 见单快照与基线边界说明 | |
| **X19** | 核查独立核账 CLI 与直接 API `AuditFailure` 分类一致性与零泄密 | `rework-logs/03`、`04`、`07`、`02-rework-b043-audit-semantics.log` | 含 `audit_conflict` / `insufficient_evidence` / `witness_invalid` 优先级 | |
| **X20** | 核查补丁仅两文件、无 `b043-audit-semantics.ts`、保留历史失败日志与隔离清理 | `deliverables.sha256`、`logs/`、`rework-logs/` | 正式 QA 验收与 1,000 并发 60 秒压测未执行 | |
| **Y01** | N7–N11 新增独立核账发现与定向退修（R1–R9、S1–S4、N9 会话留行与 N11 147/148/149 同号期限矛盾、合法 `P1->P2` 跨重签取代及防松弛） | `logs/06-n11-asis-counterexamples.log`、`07-n11-asis-147-148-149-red.log`、`rework-logs/03`、`04`、`08` | 与既有 X01–X20 并列归档，不越界触碰已停止的 N9 Spec 审查 | |

---

## 五、单快照 / 基线 / 独立过程账边界与未覆盖项

1. **单快照无法独证的边界**：
   - `A` 已签发预览被取消（保留原正期限）后再受理 `B` vs `A` 被 `B` 取代后把 `-1` 改回**原正期限**（单快照与 `ready` 基线均不可区分，必须依赖终态 `-1` 基线或客户端时序账）。
   - `A` 同号将期限改为看似合理的另一正期限（`+1ms` / `-5000ms` 且 `> created`）在单快照中无法识别，需 `ready` 或终态基线。
   - **活会话基线 (`expires > 0`) -> 末态缺行**：schema 6/7/8 与 N1–N8（schema 9）同构且均合法删除 `sessions` 行，无法仅凭版本号或活会话基线区分，需注销后基线（观测到 `expires=0`）或独立客户端会话时序见证。
   - 两次快照之间若发生完整的“注销 -> 同原期限重登 -> 交付 -> 再注销”，单靠双库快照无法独证，需独立客户端会话见证。
   - 受理前 `phase='cancel'` 的 `B` 与受理后在途取消的 `B` 在单快照下同形，需基线或客户端受理记录。
   - N7 遗留单段本人 `continue`/`shorten` 不编码范围，不回填也不凭裸摘要猜测。
2. **明确未覆盖项（不越界声称）**：
   - 未启用真实 Claude/Codex/Gemini 模型推理、真实登录/OAuth/计费或任何外网请求。
   - 未触碰已停止的 N9 Spec 审查。
   - 未执行兄弟组的 4 站历史迁移全量与外围黑盒回归。
   - 未代替正式 QA 验收，未执行 1,000 并发持续 60 秒正式压测（清单 QA 栏留空）。

---

## 六、清理与停写确认

- 所有临时导出目录（`$TMPDIR/b043-n11-*`）已以 `chmod -R u+w && rm -r` 彻底清理（未用 `rm -rf`），核验零残留。
- 本会话启动的所有测试服务与替身进程已全部退出（核验系统中另存的 5 个 `node src/server.ts` 均属 `$TMPDIR/oacp-501/f5e78bc3/` 兄弟会话，本会话未触碰）。
- 主仓 `HEAD 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`、42 个暂存文件、治理文件（`AGENTS.md`、`team/Dev.md`、`team/当前任务.md`）及既有前序证据（含 `audit-rework-n7-to-n10.patch` `51a2c123...`）均核验完好未动。
- 本角色已停写，等待协调者合入与后续安排。
