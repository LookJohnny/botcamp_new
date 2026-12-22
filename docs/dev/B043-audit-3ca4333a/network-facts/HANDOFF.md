# B04.3 独立事实核账（Agent Network 纯事实切换）交接报告

**生成时间**：2026-12-22  
**角色与会话**：独立审计独占成员（solo worker，无子派工）`orca_session_id:ref-redacted`，`task_id: task-redacted`，`dispatch_id: ctx-redacted`  
**模型与推理档核实**：本持久会话早先派工前文配置为 `model=gemini-4-neon effort=xhigh`，后续派工前文未含模型行；本机 Mac mini 终端无运行时后端模型/档位自省接口，以上按实际可见配置据实报告，未作猜测。  
**唯一工作根目录**：`../../../..`（每次执行先加载 `$BOTCAMP_ENV`）。

---

## 1. 可直接应用的单一累计补丁与完整哈希清单

**唯一交付补丁**：`.evidence/B043-audit-3ca4333a/network-facts/audit-network-facts-6098aaee.patch`  
- **SHA-256**：`9049b48dc23b99e55fda7d8a061a88e1b81c13e1a9f0f94748ad3aab0b875cd7`
- **适用基准**：与以下 6 棵精确树的审计三文件完全一致，均通过 `git apply --check`（退出码 `0`）且 `git diff --check` 无告警：
  - `4b77c17bd0c73b25aef6e2ced27d9f8bbc0846d7`（第二十八树）
  - `d7b1c1d8e6fa573ba08a1fa92315508338cd810d`（保全基准）
  - `ef742eaf82b6969699972452f612d7d9f2618179`（N1）
  - `bf58f8d3b35bf378d68f4b44a657dcd7fb7eee90`（N2）
  - `1394f05de462ddc344c30562cb1c205890958e68`（N3）
  - `6098aaeed68b382b5a3e9ce5fadbe096f8e96b8c`（N5，最新目标树）
- **落地方式**：在主集成工作区执行 `git apply .evidence/B043-audit-3ca4333a/network-facts/audit-network-facts-6098aaee.patch`（零 `src/` 或 `packages/` 导入，零外围文件改动）。

### 变更范围（严格限定原三文件）

| 文件 | 变更 | 输入 Git Blob | 成品 SHA-256 | 说明 |
|---|---|---|---|---|
| `tests/b043-audit-semantics.ts` | **删除（-1,032 行）** | `89de9b3d29bbe3a821ff776ced5ee49aa33f0d33` | （已删除） | 彻底移除自建复核语义分类器、规则表、标准答复生成器与 `expectedOutcome` |
| `tests/b043-audit.ts` | **修改（+1,673 / -~100）** | `a96d49bd820fac75d2a9e2cd575a606c4e19fb45` | `e0eb0ff7ec10d68abd2a9d9cd7bb80204fab6629e784143bf14064c8efe58f7e` | 删除语义裁决与历史口语词典复算；补齐 Schema 9 五张 `agent_*` 表（含 `agent_approvals` 18 项摘要）、`task.choose`、字面 10 元组、`v1:` 委托前缀、22/25 字段复核账本、严格 `grantIdHash` / `--legacy-journal` / `--legacy-witness` / `--legacy-deliveries`、统一 `AuditFailure` 分类与全局优先级 `audit_conflict > witness_invalid > insufficient_evidence` |
| `tests/b043-audit-semantics.test.ts` | **重写（17 项纯事实/协议测试）** | `d003c8bbf3dc4578e8497107ee4eae0517e83023` | `564c7289626c909a0765f3aa1930136247688d2456ebe9f77204837c76eacf8b` | 删除全部语义裁决/速度断言，改验删除证明、双助手合法输出并存、字面 10 元组、Schema 9、`--legacy-deliveries`、`task.choose`、`agent_approvals` 18 项及全部既有确定性保护回归 |

### 现行治理与输入清单校验记录（主仓只读，未改动）

- `AGENTS.md`：`5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d`（已由 Lead 更新取代早先 `f88c736b`）
- `team/当前任务.md`：`5c0ab10a5a7608e60579bf889cee11bd34ee3c0cb5ced277bbb4e4a8812e3a25`（已由 Lead 更新取代早先 `8d3f3fd4`）
- `BotCamp-施工与技能约定.md`：`796bc0e4c703cf2b07f128b8b374262ac55f823b0eee6ae28a9241ec9b2a77b0`
- `全切片去重-校验值.txt`：`a39ba537c720c35ec7a1f6895e235e1fd7978151c76335b0f3405bb18a3d394d`（所列 9 份文件全部 `OK`）
- 历史四站对齐清单 `.evidence/B043-legacy-migration-codex/network/run-n2-history/run-EzFfVw/aligned/manifest.json`：`43c0ab766769e6a4910497ccecf95f48b4a6b1ab82ab2fd9c6fb744bc040c745`
- 本轮先验封存 `.evidence/B043-audit-3ca4333a/network-facts/prior-network-facts.md`：`e6efcf34596feff2a68223fbaaa9b323c9bf786007f1bce110062bdb26bf9089`
- 既有纯事实基线保全 `.evidence/B043-audit-3ca4333a/rework-05389b7e/audit-fact-only-05389b7e.patch`：`2b1bf11097e405f5186c3190e526041a4687e07f25648b92ce7486bba2e45ab0`（原样保留未改动）

---

## 2. 生效施工清单原编号映射（仅原三文件范围，QA 栏留空）

| 编号与关联 | 处置状态 | 变更位置与核验事实 | 最短证据索引 | QA 裁决 |
|---|---|---|---|---|
| **X05** · S03 | 移除有证 | 彻底删除 `tests/b043-audit.ts` 中 `verifyHistoricalBuiltinReplacement` 历史口语词典复算；改用显式只读 `--legacy-deliveries <sealed.jsonl>`（20/21 严格字段）核对历史 `builtin`/预 v9 `model` 交付字节、UTF-16 选区内外、交付版文件名与附注及引擎；无独立实物报脱敏逐笔 `insufficient_evidence`（不自证、不重生成） | `green-logs/11-n5-final-unit-tsc.log`（Test 10）、`green-logs/10-n5-6098aaee-live-audit.log`（Suite 2 四站 + 6 故障）、`green-logs/07-n4-6bf393f1-suite.log`（`b043-completed-upgrade.ts` 52/52） | （留空） |
| **X10** · S17 | 移除有证 | 彻底删除 `tests/b043-audit-semantics.ts`（1,032 行）及 `tests/b043-audit.ts` 中的 `evaluateReview`/`expectedOutcome`；同构建接受两份不同合法助手结论与措辞，不比较两次答案是否相同；替换答案/结论、越界/重复/错序/空引用、零资料肯定结论、错授权或额外增版全报 `audit_conflict`；审计不对入库或账本做引用二次去重 | `red-logs/01-red-dual-assistant.log`、`green-logs/11-n5-final-unit-tsc.log`（Test 1）、`green-logs/06-n3-audit-r2-extra-sem.log`（`b043-audit-r2` 1/1、`b043-extra-audit` 113/113）、`green-logs/10-n5-6098aaee-live-audit.log`（Suite 1 & F03–F05, F14） | （留空） |
| **X11** · S03/S15/S16/S17 | 已补齐有证 | 分代（schema 7/8/9）与分表校验 `agent_history`、`agent_consent`、`agent_grants`、`agent_calls` 与 `agent_approvals`；单核技术状态（预览、取消、取代、失败、`clarify`、`ask`、`choose`、重放均为零业务写入）；`agent_history` 基线不可变且防无调用伪装旧账；取消标记被删或翻转为被取代均检出 `audit_conflict` | `red-logs/02..05-*.log`、`green-logs/11-n5-final-unit-tsc.log`（Test 3, 4, 5, 8, 16, 17）、`green-logs/10-n5-6098aaee-live-audit.log`（Suite 1, 3, 4） | （留空） |
| **X12** · S03/S15/S16/S17 | 已补齐有证 | 独立 UTF-8 SHA-256 复算字面 10 元组（`[..., true]` 含前后空白与换行）、`v1:` 委托前缀（`submit`/`continue`/`shorten`/`finalize`）、22 vs 25 字段复核成功行、严格 `grantIdHash`（双有效许可互换拒 `audit_conflict`，缺字段拒 `insufficient_evidence`）、显式 `--legacy-journal`/`--legacy-witness`/`--legacy-deliveries`、CLI 与直接调用 `AuditFailure.category` 一致、全局优先级 `audit_conflict > witness_invalid > insufficient_evidence` | `green-logs/11-n5-final-unit-tsc.log`（Test 2, 3, 10, 13, 15）、`green-logs/07-n4-6bf393f1-suite.log`（`b043-success.test.ts` 3/3、`network-citations.test.ts` 3/3）、`green-logs/05-n3-1394f05d-suite.log`（`b043-evidence.test.ts` 36/36）、`green-logs/10-n5-6098aaee-live-audit.log`（F07–F08, F14–F15） | （留空） |
| **X14** · S03/S15/S16/S17 | 已补齐有证 | 重写 `tests/b043-audit-semantics.test.ts`（17 项纯事实/协议测试），移除全部语义判题与速度断言，保留所有反例与拒写回归；全仓 `npx tsc --noEmit` 在 N3/N4/N5 均为 `0`（无外部残留 `expectedOutcome` 编译错误） | `green-logs/11-n5-final-unit-tsc.log`（`FINAL_N5_TSC=0`, 17/17） | （留空） |
| **X18** · S03/S15/S16 | 已补齐有证 | 独立核对 `agent_approvals` STRICT 表与 18 项 `candidate_digest`（含 `H(baseBody)` 与 `H(proposedBody)`）、`continue`/`shorten` 按 `agent_calls.preview_id` 与 `rewrite` 按回执号第 15 位 `8→4` 精确 `(call_id, preview_id)` 关联、重签旧行保留不可复用、批准时序 `created <= decided <= expires` 与 `decided <= commit`、委托 `grant.expires > commit`、基线追加不可变；本人/字面/定稿/旧恢复不入表 | `green-logs/09-n5-6098aaee-verify.log`（N5 `network-approval.test.ts` 25/25）、`green-logs/11-n5-final-unit-tsc.log`（Test 17）、`green-logs/10-n5-6098aaee-live-audit.log`（Suite 1 & F09–F12, F15–F16） | （留空） |
| **X19** · S03 | 已补齐有证 | 保留可选 STRICT `revision_recovery` 溯源（仅 6/7 未签发作业、头版变化有效、单次认领、单向 1→3 会话扩展首段不变）、`agent_history` 不可变、schema 4/5 缺列 `--legacy-witness` 与历史实物 `--legacy-deliveries` 分用且互不替代、旧引擎不改署不重答 | `green-logs/11-n5-final-unit-tsc.log`（Test 7, 10, 11, 13, 14）、`green-logs/07-n4-6bf393f1-suite.log`（`b043-confirm-upgrade.ts` 3/3、`b043-completed-upgrade.ts` 52/52）、`green-logs/10-n5-6098aaee-live-audit.log`（Suite 2） | （留空） |

---

## 3. CLI / 直接 API 接口与独立验证命令

- **CLI 完整命令**：
  ```bash
  node tests/b043-audit.ts <site.sqlite> [before.json [success.jsonl]] \
    [--legacy-journal] \
    [--legacy-witness <schema4-or-5.sqlite>] \
    [--legacy-deliveries <sealed.jsonl>]
  ```
- **直接调用 API**：
  `audit(file, before?, { legacyWitness?, legacyDeliveries?, legacyJournal?, journal?, checkDelta? })`、`delta(...)`、`reconcile(before, after, journal, { legacyJournal? })`、`AuditFailure`（`.category`: `'audit_conflict' | 'witness_invalid' | 'insufficient_evidence'`，`.details?`: 脱敏缺证数组）、`classifyAuditError(error)`。
- **脱敏要求验证**：CLI `stdout` 绝不输出原始 `call_id`、`agent_id`、`session_digest`、`grant_id`、`preview_id`、`proposal` 或路径；`insufficient_evidence` 的 `stderr` 仅输出脱敏关联项 `unwitnessed=[{"receiptId","taskId","versionId","engine","missing","reason"}]`，不含 `actor`、路径、原键或授权值。
- **可重跑入口（保留在独占目录）**：
  - 双助手红例探针：`node .evidence/B043-audit-3ca4333a/network-facts/red-probe-dual-assistant.mjs`
  - 实跑联调 + 四站历史 + 故障副本 + 离线协议闭环：`node .evidence/B043-audit-3ca4333a/network-facts/run-n4-6bf393f1-live-audit.mjs 6098aaeed68b382b5a3e9ce5fadbe096f8e96b8c`

---

## 4. 实测矩阵（未补原件 RED vs 补后 GREEN，分列来源与范围）

### 4.1 未打补丁原件 RED 留证
- `red-logs/01-red-dual-assistant.log`：旧语义核账对两份合法助手输出均报错退出 `1`（`b043-audit.ts:136/137`）。
- `red-logs/02-ef742eaf-unpatched-evidence.log`、`03-ef742eaf-live-unpatched-audit.log`、`04-n3-1394f05d-unpatched-audit.log`、`05-n4-6bf393f1-live-unpatched-audit.log`、`05-n5-6098aaee-live-unpatched-audit.log`：原 `tests/b043-audit.ts` 在 N1/N3/N4/N5 均因仅接受 schema 7/8 退出 `1`（`previewState` line 720）。

### 4.2 打补丁后 N3 / N4 / N5 实测结果（隔离导出 + 禁网合成进程替身）

| 测试项 / 目标树 | 结果与退出码 | 证据日志 | 性质 |
|---|---|---|---|
| **N5 (`6098aaee`)** `npx tsc --noEmit` | `0`（全仓零错） | `green-logs/11-n5-final-unit-tsc.log` | 确定性编译校验 |
| **N5 (`6098aaee`)** `tests/b043-audit-semantics.test.ts` | **17/17 PASS** (`0`) | `green-logs/11-n5-final-unit-tsc.log` | 独立核账单测 |
| **N5 (`6098aaee`)** `tests/network-approval.test.ts` | **25/25 PASS** (`0`) | `green-logs/09-n5-6098aaee-verify.log` | 禁网替身 + 审批边界（含到期写入边界） |
| **N5 (`6098aaee`)** `tests/b043-audit-r2.test.ts` | **1/1 PASS** (`0`) | `green-logs/09-n5-6098aaee-verify.log` | 协议校验 + `AuditFailure.category` |
| **N5 (`6098aaee`)** `run-n4-6bf393f1-live-audit.mjs`（4 套件） | **4/4 套件 PASS** (`0`) | `green-logs/10-n5-6098aaee-live-audit.log` | 正式 `pnpm start` + 禁网双可执行替身 + 4 历史站 + 16 故障 + 离线 CLI/MCP |
| **N4 (`6bf393f1`)** `tsc` + 10 项套件（`network-citations` 3/3、`network-counterparty` 4/4、`b043-success` 3/3、`b043-confirm-upgrade` 3/3、`b043-completed-upgrade` 52/52、`b043-audit-r2` 1/1、`network-approval` 14/14、`network-targets` 4/4、`network-process` 7/7、`native` 6/6） | **全部 PASS** (`0`) | `green-logs/07-n4-6bf393f1-suite.log` | 正式启动 + 禁网替身 + 真实 4/5/7 升级 |
| **N3 (`1394f05d`)** `b043-evidence.test.ts` (36/36)、`b043-extra-audit.test.ts` (113/113)、`network-direct.test.ts` (2/2)、`network.test.ts` (2/2)、`network-draft.test.ts` (7/7) | **全部 PASS** (`0`) | `green-logs/05-n3-1394f05d-suite.log`, `06-n3-audit-r2-extra-sem.log` | 正式启动 + 禁网替身 + 25 字段核账 |
| **外围测试既有问题（非三文件范围内）**：N3/N4 `tests/b043-recovery.test.ts` | 6/10 PASS，4 FAIL (`1`) | `green-logs/05-n3-1394f05d-suite.log`, `07-n4-6bf393f1-suite.log` | 失败点为 `tests/b043-recovery.test.ts:167`（Node 24 `DatabaseSync.get()` 返回 `[Object: null prototype]` 与普通对象字面量 `assert.deepEqual` 原型不匹配）；所有调用 `b043-audit.ts` 的 6 项均通过 |

### 4.3 四站真实历史取证分列（`run-EzFfVw/aligned/`，只读来源，隔离升级至 N5）

| 站点 | 证据来源性质（严禁混同） | 无 `--legacy-deliveries` | 传本站 `--legacy-deliveries` | 故障与跨站对照 |
|---|---|---|---|---|
| `v4-fresh` | **当时独立客户端现场封存**（schema 4，3 笔 `builtin`，含重复第二处与选区末尾） | `exit 1 (insufficient_evidence)`，逐笔脱敏列 `unwitnessed` | `exit 0`，`witnessed=3` | 选区内单字、选区外、错引擎全报 `exit 1 (audit_conflict)`；互换 `v5-fresh` 报 `exit 1 (witness_invalid)` |
| `v5-fresh` | **当时独立客户端现场封存**（schema 5，3 笔 `builtin`） | `exit 1 (insufficient_evidence)` | `exit 0`，`witnessed=3` | 选区内单字、选区外、错引擎全报 `exit 1 (audit_conflict)` |
| `v4-archive` | **原请求与预封存整库回读**（schema 4，含 `builtin`/`direct`/`model` 各 1 笔，非独立现场客户端取证） | `exit 1 (insufficient_evidence)` | `exit 0`，`witnessed=3` | 仅证明升级后库与预封存档案逐字段一致，不冒充当时客户端独立取证 |
| `v5-archive` | **原请求与预封存整库回读**（schema 5，含 `builtin`/`direct`/`model` 各 1 笔，非独立现场客户端取证） | `exit 1 (insufficient_evidence)` | `exit 0`，`witnessed=3` | 同上 |

---

## 5. 助手升级收益、业务权益边界与未测限制

1. **用户的 Agent 智能提升十倍时的可见改善与权益保护分列**：
   - **直接放大的能力**：删除 `tests/b043-audit-semantics.ts` 与历史口语词典后，同一构建下更强助手给出的更完整复核依据、非前缀重组缩短与更自然改写均可直接交付并通过独立事实核账（Suite 1 中初版助手与升级助手对同题分别输出 `unverified [0]` 与 `supported [1,0]` 均独立对账通过）。
   - **仍由确定性核账保障的业务权益**：任务/版本/文件/资料归属与零越权读写（保护本人私密资料）、复核零写稿与入口引用合法性（保护稿件完整性与防幻觉引用）、新生成稿 18 项候选摘要与本人批准门控（保护本人最终写入决定权，防止受托/模型代批）、逐字 10 元组与离线直连零外发（保护离线可控性）、`v1:` 委托前缀 / `grantIdHash` / 撤权与到期边界（保护最小授权与可撤销权）、`agent_history` / `--legacy-witness` / `--legacy-deliveries`（保护历史不可篡改与不自证）。
2. **明确区分三层验证与未覆盖项**：
   - **本机 CLI 离线能力勘查**（仅 `--help`/版本静态查看，无登录、无密钥、无真实调用）：`codex 0.174.0`、`claude 2.1.319`、`gemini 0.31.0`、`agy 1.6.1`、`orca 1.4.316`。
   - **禁网合成进程替身实测**（本报告已覆盖）：正式 `pnpm start` + `sandbox-exec (deny network*)` 双可执行（`BC_AGENT_CLAUDE` + `BC_AGENT_CLAUDE_AUTH_HELPER`）及完全无助手的离线 CLI/stdio MCP。
   - **未测与边界（不得据此代签）**：
     - 未连接真实模型、未执行真实登录/认证 helper、未评估真实大模型语义质量；
     - 单库快照无法独立证明 `ask`/`choose` 原始输入或 `agent_approvals` 的实际查看人与本人点击行为（需独立客户端见证，不得以 `decision='approved'` 自证）；
     - 未执行 UI/浏览器验收、正式 1,000 并发压测（交常驻 QA）及云端 PostgreSQL 17 验收；
     - 仅限原三文件，`tests/b043-recovery.test.ts:167`（Node 24 null-prototype 比较）及外围文档/观测器由主集成处理。

---

## 6. 技能使用、清理与停写确认

- **实际采用共享技能**（`~/.agents/skills/` 核实可读）：`tdd`（先封先验与双助手/未补 N1–N5 失败红例再实现修复）、`diagnosing-bugs`（定位 `continue` 误用交付 `fileId` 而非底稿 `baseFileId`、`b043-audit-r2`/`extra-audit` `AuditFailure.category` 包装、N3 `b043-success`/`b043-confirm-upgrade`/`b043-recovery` 根因隔离）、`codebase-design`（保持零 `src/`/`packages/` 依赖与单向只读边界）、`code-review`（双轴自查检出并清除单测中 10 处历史 `force: true` 清理调用）。
- **清理与停写确认**：
  - 已正常清理本轮全部临时工作副本（`network-facts/work/` 及 `$TMPDIR/b043-{pg,chk,n3,n4,n5,ef}*`，无 `rm -rf` 或 `force: true`），无遗留后台服务或端口；
  - 主工程 `HEAD` 仍为 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，42 项原暂存文件、主仓治理文件及历史 `.evidence/B043-audit-3ca4333a/rework-05389b7e/` 原样未动；
  - 本成员已全部停写，待主集成合入。
