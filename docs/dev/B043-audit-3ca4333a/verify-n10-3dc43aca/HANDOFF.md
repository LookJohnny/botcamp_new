# B04.3 独立事实核账 · N7 原样实证与 N7–N10 统一退修交接报告

- **任务与派工**：`task-redacted` / `ctx-redacted`（接续 `msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`）
- **成员与模型档位依据**：单人成员 `orca_session_id:ref-redacted`（零下级成员），派工配置声明 `Configured model=gemini-4-neon effort=xhigh`；本机 shell 无后端实际生效档位自省接口，如实声明未独立核实后端生效档位。
- **唯一物理根**：`../../../..`（父基线 `HEAD 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，42 项原暂存与原主仓均未改动）。
- **选用技能与产出**：核验 `~/.agents/skills/` 可读（27 项官方技能齐备）。实际使用 `tdd`（先立独立预期与红例，再最小修复转绿）、`diagnosing-bugs`（对 N7 九项静态线索、N8 取代双向翻转、N9 注销留行分别构造最小可复现闭环与脱敏证据）、`code-review`（双轴核查两份核账文件零产品导入、零语义/词典/速度断言残留与规范一致）。

---

## 1. 治理文件与查重校验

| 文件 | 实测 SHA-256 | 核对结论 |
|---|---|---|
| `AGENTS.md` | `5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d` | 一致未动 |
| `team/Dev.md` | `031106185d0791e3d0bc41c01d62c7f1871ef600d210a0ac37b3d06a2874c8b2` | 一致未动 |
| `team/当前任务.md` | `5c0ab10a5a7608e60579bf889cee11bd34ee3c0cb5ced277bbb4e4a8812e3a25` | 一致未动 |
| `BotCamp-施工与技能约定.md` | `83a80fb4e7c9466eaf2eead67edd09891d0f234607d3a7747c61450b0e4a2f04` | 匹配 `83a80fb4` |
| `B04.3-Agent-Network-移除重复能力.md` | `3eda83d46ee4719af19009953e6c58dd7a8b837f50304c5e797081c2bea5a48a` | 一致未动 |
| `全切片去重-校验值.txt` | `a39ba537c720c35ec7a1f6895e235e1fd7978151c76335b0f3405bb18a3d394d` | 9/9 `OK` |

---

## 2. N7 / N8 / N9 / N10 精确树清单、模式、对象与输入哈希核验

四棵精确树的 `tree`、`delta-files`、`files`、`from-parent`、`delta.patch` 均与 `git diff` 逐字节一致，所有对象均为有效 `100644` blob，且核心核账输入在四树间完全一致，与已合入补丁 `9049b48dc23b99e55fda7d8a061a88e1b81c13e1a9f0f94748ad3aab0b875cd7` 逐字节吻合：

| 精确树 | Tree SHA | 文件数/模式 | `tests/b043-audit-semantics.ts` | `tests/b043-audit.ts` SHA-256 | `tests/b043-audit-semantics.test.ts` SHA-256 | 补丁 `git apply --check` |
|---|---|---|---|---|---|---|
| N7 | `7e60c37e7c19753b7ed354588b025093bb275d48` | 137 × `100644` | 缺失（已删） | `e0eb0ff7ec10d68abd2a9d9cd7bb80204fab6629e784143bf14064c8efe58f7e` | `564c7289626c909a0765f3aa1930136247688d2456ebe9f77204837c76eacf8b` | `OK` |
| N8 | `0fd9f0acfbdd7d03341bde64140216f198f6655b` | 138 × `100644` | 缺失（已删） | 同上 | 同上 | `OK` |
| N9 | `56f81e583ea145b747be381d8ff6832104269332` | 139 × `100644` | 缺失（已删） | 同上 | 同上 | `OK` |
| N10 | `3dc43aca05e6921d36173170df39539ccf644a0f` | 139 × `100644` | 缺失（已删） | 同上 | 同上 | `OK` |

静态复核证据（`.evidence/B043-audit-3ca4333a/verify-n7-7e60c37e/logs/00-static-scan.log`）：`tests/b043-audit.ts` 与 `tests/b043-audit-semantics.test.ts` 对 `src/`、`packages/` 零导入；旧判题函数（`classifyReviewQuestion`、`evaluateReview`、`expectedOutcome`）、旧口语改写词典（`verifyHistoricalBuiltinReplacement`）及旧语义速度断言均无残留。

---

## 3. 唯一增量补丁与成品校验

- **唯一增量补丁**（仅改 `tests/b043-audit.ts` 和 `tests/b043-audit-semantics.test.ts`，禁恢复 `tests/b043-audit-semantics.ts`，2 files changed, 817 insertions, 86 deletions）：
  - 路径：`.evidence/B043-audit-3ca4333a/verify-n10-3dc43aca/audit-rework-n7-to-n10.patch`
  - 补丁 SHA-256：`51a2c1239b219397539e3b9a28e0679b96f9cea1fc355345a7d1dddcb2f365e7`
- **应用后成品 SHA-256**（`.evidence/B043-audit-3ca4333a/verify-n10-3dc43aca/logs/00-n10-patched-sha256.log`）：
  - `tests/b043-audit.ts`：`315d16457534e0bb813946cb0b491be02e26c916d9c2ba9a5441175b96b53ddd`
  - `tests/b043-audit-semantics.test.ts`：`34ae410a0fb23ae6eadcd8d5a049cec705b924d56ccbbc665562b7ce2b61a699`
  - 其余证据校验清单：`.evidence/B043-audit-3ca4333a/verify-n10-3dc43aca/deliverables.sha256`
- **独立预期封存**：`.evidence/B043-audit-3ca4333a/verify-n7-7e60c37e/prior-n7-rework-expectations.md`（SHA-256 `1577ffada295ff2227a98af9ea779f45842cfa419afd2cd3449673f77055e87c`，早于阅读 `s03-reservation.mjs`、`89-s03-boundary.log`、`90-retire-red.log` 封存）。

---

## 4. 分版本实跑对照（原样留红 vs 补丁转绿）

所有正式进程测试均通过隔离导出的 `pnpm start` + 禁网进程替身（`/usr/bin/sandbox-exec -p '(version 1) (allow default) (deny network*)'` 包装 `BC_AGENT_CLAUDE` 与 `0700` ASCII 路径 `BC_AGENT_CLAUDE_AUTH_HELPER`）完成，无真实外部推理/认证/网络/付费调用。

### 4.1 N7 原样实跑封存（`7e60c37e`，零补丁）

| 命令 / 测试 | 退出码 | 结果 | 证据日志 |
|---|---:|---|---|
| `npx tsc --noEmit` | 0 | 通过 | `verify-n7-7e60c37e/logs/01-tsc.log` |
| `node --test tests/b043-audit-semantics.test.ts` | 0 | 17/17 通过 | `verify-n7-7e60c37e/logs/01-audit-unit.log` |
| `node --test tests/b043-audit-r2.test.ts` | 0 | 1/1 通过（`AuditFailure` 分类） | `verify-n7-7e60c37e/logs/02-b043-audit-r2.log` |
| `node --test tests/b043-extra-audit.test.ts` | 0 | 113/113 通过（`AuditFailure` 分类） | `verify-n7-7e60c37e/logs/02-b043-extra-audit.log` |
| `node --test tests/b043-extra.test.ts` | 0 | 13/13 通过（`AuditFailure` 分类） | `verify-n7-7e60c37e/logs/02-b043-extra.log` |
| `node --test tests/b043-recovery.test.ts` | 0 | 10/10 通过（含 Node 24 null-prototype 修正） | `verify-n7-7e60c37e/logs/02-b043-recovery.log` |
| `b043-success` / `network-citations` / `network-approval` | 0 | 3/3、3/3、25/25 通过 | `verify-n7-7e60c37e/logs/02b-*.log` |
| `node run-n7-verify.mjs as-is` Part A（正式进程 5 表/18元组/去重/撤权/双许可/优先级/CLI&API 一致） | 0 | 12/12 通过（零凭据泄露） | `verify-n7-7e60c37e/logs/03-n7-as-is-live-and-red-probe.log` |

### 4.2 九项静态线索（R1–R9，N7 原样全部实证留红 → 补丁后 N8/N10 全绿）

| 项 | 场景（正/负例） | N7 原样结果（红例） | 补丁后结果（N8 & N10） | CLI/API 一致性 |
|---|---|---|---|---|
| **R1** | 单快照与带基线 `DELETE` 已用 `agent_consent` | 误退 `0`（漏检） | 退 `1 (audit_conflict)` | 一致（L1652） |
| **R2** | 同代换 `agent_id`、同代置 `NULL`、历史同代双调用不同 `agent_id`、基线同代换值 | 4/4 误退 `0`（漏检） | 4/4 退 `1 (audit_conflict)` | 一致（L1655/L1661） |
| **R3** | 基线删未用 `agent_grants`、等计数互换未用 `agent_grants`、单快照 `operation` 错配 `grants.permission` | 3/3 误退 `0`（漏检） | 3/3 退 `1 (audit_conflict)` | 一致（L2133/L1573） |
| **R4** | 基线同一 `call_id` 替换 `session_digest` | 误退 `0`（漏检） | 退 `1 (audit_conflict)` | 一致（L2144） |
| **R5** | 单快照 `DROP TABLE agent_approvals`（含 3 笔已交付库与 0 行空表库） | 2/2 误退 `0`（漏检） | 2/2 退 `1 (audit_conflict)` | 一致（表清单断言） |
| **R6** | 单快照单改 `ready ask` `proposal` 未同步 `output_digest` / 置 `NULL` / 改 `ready continue` `proposal` | 2/2 ask 误退 `0`（漏检） | 3/3 退 `1 (audit_conflict)` | 一致（L1716/L1773） |
| **R7** | 真实 HTTP `message.move` 移出复核已用资料（含移出→移回→复核→再移出）；负例无回执改 `assigned` 与复核前已移出 | 正例误拒退 `1`（L203）；负例退 `1` | 正例退 `0`；两负例均退 `1 (audit_conflict)` | 一致 |
| **R8** | 受托 `continue`/`shorten` 事务一后 `state=ready, preview_id=NULL, expires=NULL` 未签发；负例半签发、基线回退 `NULL`、删批准行 | 正例误拒退 `1`（L1742） | 正例退 `0`；三负例均退 `1 (audit_conflict)` | 一致（L1955/L1961） |
| **R9** | 真实 HTTP 失败后显式 `phase='cancel'`（`continue`/`shorten` `failed→cancelled`）；负例不可取消 `organize`、`failed→ready`、`cancelled→failed` | 正例误拒退 `1`（L1849） | 正例退 `0`；三负例均退 `1 (audit_conflict)` | 一致（L2204/L2207） |

### 4.3 持久受理取代、重签与授权切换（S1–S4，N8 原样留红 → 补丁后 N8/N10 全绿）

- **N8 原样内置验证**（`verify-n8-0fd9f0ac/logs/01..02-*.log`）：`tsc` 0、`b043-audit-semantics` 17/17、四外围全过、`network-supersede` 27/27、`b041` 29/29、`b042` 29/29、`b043-intent` 24/24、`b043-job-ledger` 9/9、`b043-success` 3/3。
- **N8 原样探针（`verify-n8-0fd9f0ac/logs/03-n8-as-is-supersede-red-probe.log`）→ 补丁转绿（`verify-n8-0fd9f0ac/logs/06-rework-n8-supersede-green.log`、`verify-n10-3dc43aca/logs/04-n10-patched-s1-s4-green.log`）**：
  - `S1-pos-transition` & `S1-pos-terminal-clean`：真实 N8 `continue` 双段 `session_digest` 被同范围失败 B 立即取代（`expires=-1`），独立 `shorten` 不受干扰并正常交付，原件退 `0`。
  - `S1-neg-cancel-to-superseded`（原样误退 `0` → 补丁退 `1 audit_conflict`）与 `S1-neg-superseded-to-cancel`（原样误退 `0` → 补丁退 `1 audit_conflict`）：整稿正常取消与取代双向翻转均检出。
  - `S1-neg-orphan-superseded`（原样误退 `0` → 补丁退 `1 audit_conflict`）：单快照孤立 `expires=-1` 无后续同范围 B 检出。
  - `S1-neg-wrong-2seg-scope`（原样误退 `0` → 补丁退 `1 audit_conflict`）：单快照已完成本人 `shorten`/`continue` 双段第二段范围摘要错误检出。
  - `S2-pos-s03-failed-then-B-accepted`（原样误拒 L1849 退 `1` → 补丁退 `0`）：真实 N8 选区 A 生成失败后同范围 B 受理使 A 从 `failed→cancelled` 且 `revision_previews` 置负期限取代。
  - `S3-pos-disable-reenable-no-revival`（退 `0`）与 `S3-neg-consent-gen-rollback`（原样误退 `0` → 补丁退 `1 audit_conflict`）：同会话停用重开（`gen 1→2→3`）旧 `gen=1` 不复活，代次回滚必拒。
  - `S4-pos-reissue-preserves-old-approval`（退 `0`）及两负例（删旧批准行、错绑过期 P1 均退 `1 audit_conflict`）：合法重签 `P1→P2` 保留旧决定且新号不继承旧批准。

### 4.4 N9 注销留行与历史会话兼容（`verify-n9-56f81e58/logs/`）

- **N9 原样留红（`02-n9-as-is-session-red-probe.log`）**：真实 N9 `session.logout` 写 `expires=0` 留行并开新会话 `S2` 重放已交付回执，原核账在基线表前缀哈希检查 L2297 误报 `audit_conflict`（退出 `1`）！
- **N9 补丁转绿（`03-n9-patched-session-green.log`，9/9 全绿）**：
  - 4/4 正例退 `0`：活会话+已注销 `expires=0` 基线、正常注销留行+新会话重放（无误报，且零暴露原始 `sessions.digest` 或令牌）、单快照兼容升级前已删会话历史、单快照过期留行。
  - 5/5 负例退 `1 (audit_conflict)`（CLI 与 API 全一致）：基线失效墓碑复活（`0→future`）、删除墓碑行、篡改墓碑 `actor`、活会话改写正期限重登记、升级前已删绑定会话摘要重新插入 `sessions`。

### 4.5 N10 补丁后综合复测（`verify-n10-3dc43aca/logs/`）

在干净导出 N10 (`3dc43aca`) 应用 `audit-rework-n7-to-n10.patch` 后：
- `npx tsc --noEmit`：exit `0`
- `tests/b043-audit-semantics.test.ts`：**19/19** pass（exit `0`）
- 四份外围核账：`b043-audit-r2` **1/1**、`b043-extra-audit` **113/113**、`b043-extra` **13/13**、`b043-recovery` **10/10**（均为 exit `0`）
- N8–N10 取代、批准与 B041/B042 外围对接：`network-supersede` **45/45**、`network-approval` **36/36**、`b041` **30/30**、`b042` **43/43**、`b043-success` **3/3**（均为 exit `0`）
- 正式进程 `run-n7-verify.mjs verify-fixed`（Part A 12/12 + R1–R9 26/26）与 `run-n8-supersede-probe.mjs verify-fixed`（S1–S4 12/12）：均为 exit `0`！

---

## 5. 单快照 / 基线 / 独立流程账可证边界与剩余缺口

1. **单快照无法独证、必须依赖基线或独立流程账的边界**：
   - **会话瞬时注销再重登记**：`sessions` 表无 `created` 或历史注销日志列；若注销、以原精确过期值恢复、交付、再注销全部发生在无中间快照的区间内，单快照与仅端点基线无法观测，需独立客户端会话时序见证。
   - **受理前取消 vs 受理后在途取消的 `agent_calls` 形态**：当新键 B 以 `phase='cancel'` 无先例写入 `state='cancelled', expires=NULL, output_digest=NULL` 时，与在途受理后立即取消的 B 在单快照中同形；单快照核验 `A.expires=-1` 只能证明存在后续同范围异键异参 B，不能单靠单快照区分 B 是受理前取消还是受理后取消，须靠基线（曾观测到 B 为 `processing`）或独立客户端受理记录。
   - **N7 旧单段本人整稿未交付行**：不凭裸单段摘要推定范围或回填；是否与后续同范围 B 冲突须靠独立客户端记录（N9+ 产品已对旧单段未交付整稿直接 `409 stale` 阻断确认与重签，仅允许原活会话取消）。
   - **孤立历史代次 `agent_id`**：单快照可证当前代次严格一致及同 `(owner, generation)` 多个调用互一致；若某已过旧代次仅存一条非审批调用且无基线/独立进程账，单快照无法独立证明其未在当年被换名。
2. **本分工外未测范围**：
   - 真实 Claude/Codex/Gemini 推理、真实登录/OAuth/计费与语义质量：未测（受禁网与禁真实助手约束）。
   - 原四站历史迁移专项与外层完整黑盒回归：按分工由另两组负责，本报告不代签。
   - 正式 QA 验收与 1,000 并发持续 60 秒压测：未执行（QA 栏留空）。

---

## 6. X01–X20 与 Y01 对应映射（QA 栏留空）

| 编号 | 本核账分工适用性 | 验证状态与证据摘要 | QA 独立结论 |
|---|---|---|---|
| X01 | 间接相关（`organize`/`save` 核账） | N7/N10 实跑证原样 `save` 零 `agent_calls`、`organize` 绑定 `agent_calls` 与 `v1:` 许可（`03-n7-as-is-*`、`03-n10-patched-r1-r9-green.log`） | |
| X02 | 间接相关（`message.move` 链） | N7/N10 实跑证合法移出复核已用资料及移出→移回→复核→再移出通过，无回执改 `assigned` 与复核前移出拒（R7） | |
| X03 | 间接相关（选区问答/逐字/生成预览） | N7/N10 实跑证 10 元组逐字保留空白换行且零调用、`ready ask` 核 `proposal↔output_digest`（R6） | |
| X04 | 非本文件写入范围（产品迁移） | 由历史迁移组与主集成验证；本核账保留与无词典迁移兼容 | |
| X05 | **直接主责** | N7–N10 `tests/b043-audit.ts` 零 `verifyHistoricalBuiltinReplacement` 词典，`--legacy-deliveries` 逐笔核验（`00-static-scan.log`、`01-rework-audit-unit-19.log`） | |
| X06 | 间接相关（缩短/定稿与取代核账） | N8/N10 实跑证非前缀缩短、2 段 `session_digest`、`expires=-1` 取代、独立定稿零 `agent_calls`、`b041.test.ts` 30/30 | |
| X07 | 间接相关（外围缩短测试对接） | N10 补丁后 `tests/b041.test.ts` 30/30 通过（`02-n10-patched-b041.log`） | |
| X08 | 间接相关（续写与取代核账） | N8/N10 实跑证 `continue` 2 段 `session_digest`、`expires=-1` 取代及与 `shorten` 隔离、`b042.test.ts` 43/43（`02-n10-patched-b042.log`） | |
| X09 | 间接相关（只复核事实约束） | N7/N10 实跑证 `clarify:true` 零写、入口引用去重 `[1,0,1]→[1,0]`、落库重复/错序/越界必拒 | |
| X10 | **直接主责** | `tests/b043-audit-semantics.ts` 在 N7–N10 均缺失；无旧判题与速度断言；19/19 核账单测与四外围（1/1、113/113、13/13、10/10）全绿 | |
| X11 | **直接主责** | schema 9 五表全核且单快照强校验 `agent_approvals`（R5）；分代/分表核对 `agent_consent`（R1/R2）、`agent_grants`（R3）、`agent_calls`（R4/R6/R8/R9）及 `sessions` 墓碑（N9 9/9） | |
| X12 | **直接主责** | 逐笔复算 10 元组、`v1:`、双段范围摘要、18 元组 `candidate_digest`、双许可严格 `grantIdHash` 与 `--legacy-journal`、全局优先级 `audit_conflict > witness_invalid > insufficient_evidence` 及 CLI/API `AuditFailure` 一致 | |
| X13 | 非本文件写入范围 | N10 联跑未见与本核账冲突 | |
| X14 | **直接主责**（核账单测及外围对接） | N7 四外围与 19 项独立核账事实单测在 N10 补丁后全绿，双不同合法输出均通过 | |
| X15 | 非本文件写入范围（README/说明） | 未改产品文档，保留现行核账 CLI 位置参数与开关契约一致 | |
| X16 | 间接相关（只读 `task.choose` 核账） | N7/N10 实跑与单测验证 `choose` 仅本人、`epoch=0`、零写稿、`choices` 结构及换代不复活 | |
| X17 | 间接相关（进程边界与断开） | 全程经 `pnpm start` + 禁网替身验证零环境变量泄露、冷开无助手 CLI/MCP 零进程重放 | |
| X18 | **直接主责**（候选批准与取代事实核账） | N7–N10 实证 `agent_approvals` 强制存在（R5）、18 元组与时序、受托未签发 `ready`（R8）、合法重签 `P1→P2`（S4）、`network-approval` 36/36、`network-supersede` 45/45 | |
| X19 | **直接主责**（旧未决/历史核账边界） | 保留 `revision_recovery`、`--legacy-witness`、`--legacy-deliveries` 及升级前已删会话历史兼容（N9 `N9-pos-historical-deleted-session-single`）；不靠缺行放宽 | |
| X20 | 间接相关（共享边界与零泄露） | 两文件零产品导入，脱敏校验确认 `stdout` 不含原始 `call_id`、`agent_id`、`preview_id`、`grant_id`、`session_digest`、`sessions.digest` 或令牌 | |
| **Y01** | **新发现增项**（`生效施工清单` L55 新编唯一号；只读治理包中无独立 Y01 原文条目，按本轮 N7–N10 新增实证归档） | 完整归档并修复：① N7 双轴 9 项静态实证（R1–R9 全红→全绿）；② N8 持久受理即取代与整稿取消/取代双向翻转（S1–S4）；③ N9 注销留 `expires=0` 墓碑行消除 L2297 误拒并检出 5 类复活/重登记篡改；④ N10 适用性与 `b041`/`b042`/`message.move` 全绿对齐 | |

---

## 7. 清理与停写确认

- 临时工作副本 `.evidence/B043-audit-3ca4333a/verify-n8-0fd9f0ac/work-rework` 已以 `chmod -R u+w && rm -r` 正常删除（零强制清理）。
- `$TMPDIR/b043-n7-*`、`$TMPDIR/b043-n8-*`、`$TMPDIR/b043-n9-*`、`$TMPDIR/b043-n10-*`、`$TMPDIR/b043-apply-check-*` 无残留，未触碰任何其他成员临时目录；本任务无残留 `pnpm`/`node` 服务进程。
- 主仓 `HEAD 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`、42 项暂存、治理文件及既往证据（含 `network-facts/audit-network-facts-6098aaee.patch` `9049b48d`）全部完好未动。
- 本成员已完全停写。
