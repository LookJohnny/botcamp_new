# B04.3 N12 独立事实核账原样复验交付报告（无改代码、无另叠补丁）

- **任务 / 分派**: `task-redacted` / `ctx-redacted`
- **协调者 / 执行者**: `orca_session_id:ref-redacted` / `orca_session_id:ref-redacted`（单人独立复验，未启用子代理或并发助手）
- **模型与推理档依据**: 系统派工注入 `Configured model=gemini-4-neon effort=xhigh`（本机 Mac mini 终端无后端运行时自省接口，如实引用派工配置）。
- **唯一工程根目录**: `../../../..`（`HEAD` 保持 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，原 42 个暂存文件、治理文件与历史证据未动）
- **独占证据目录**: `.evidence/B043-audit-3ca4333a/verify-n12-d8bdefbe/`（保留全部旧版失败与前序证据未动，**未生成任何新补丁**）
- **适用方法技能**: 已核 `~/.agents/skills/` 可读（`tdd`、`diagnosing-bugs`），本次按原样复验执行，无偏差、零改动、零退修。

---

## 一、治理、查重与 N12 精确树及清单校验

### 1.1 治理与生效施工包校验（`logs/00-governance-sha256.log`）
| 文件 | SHA-256 | 结果 |
|---|---|---|
| `AGENTS.md` | `5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d` | 一致 |
| `team/Dev.md` | `031106185d0791e3d0bc41c01d62c7f1871ef600d210a0ac37b3d06a2874c8b2` | 一致 |
| `team/当前任务.md` | `5c0ab10a5a7608e60579bf889cee11bd34ee3c0cb5ced277bbb4e4a8812e3a25` | 一致 |
| `BotCamp-施工与技能约定.md` | `83a80fb4e7c9466eaf2eead67edd09891d0f234607d3a7747c61450b0e4a2f04` | 一致 |
| `B04.3-Agent-Network-移除重复能力.md` | `3eda83d46ee4719af19009953e6c58dd7a8b837f50304c5e797081c2bea5a48a` | 一致 |
| `全切片去重-校验值.txt`（9/9 项） | `a39ba537c720c35ec7a1f6895e235e1fd7978151c76335b0f3405bb18a3d394d` | 9/9 OK |
| `~/.agents/skills/{tdd,diagnosing-bugs}/SKILL.md` | — | 均可读 |

### 1.2 N12 清单、模式、Git 对象与落地哈希核验（`logs/00-n12-*.log`）
- **目标精确树**: `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`（与 `.evidence/B043-agent-network-f4e0c81e/n12/tree` 精确一致）。
- **`tree.sha256` 校验**: 自摘要为 `f0a875216b3e9ca03579efb28c43e876c2137f8630152b998f60a90f20b6d72f`（精确匹配），在 `n12/` 目录内执行 `shasum -a 256 -c tree.sha256` 全部 6/6 OK（`tree`、`delta-files`、`files`、`from-parent`、`delta.patch`、`from-n11.patch`）。
- **相对 N11 (`a2cc97e1c705ceaa53e07616de9fe12b57857201`) 增量核验**:
  - `n12/delta-files` 与 `git diff --name-status a2cc97e1 d8bdefbe` 逐行精确一致，仅 2 件：`M tests/b043-audit-semantics.test.ts`、`M tests/b043-audit.ts`。
  - `n12/from-n11.patch` SHA-256 为 `db4d6032eb51da75f69216ebd27d7a49bada2f053387e2daa2050dcda8d8a0a7`，与 `git diff a2cc97e1 d8bdefbe` 及本组前轮封存补丁 `verify-n11-a2cc97e1/audit-rework-n11-expiry-reissue.patch` 逐字节完全一致。
  - `n12/files`（116 项相对 `d7b1c1d8`）、`n12/from-parent`（相对 `4a2460d3`）、`n12/delta.patch`（相对 `d7b1c1d8`）均逐字节精确一致。
- **Git 树对象与模式**: `git ls-tree -r d8bdefbe` 共 `139` 个对象，全部为有效 `blob` 且模式全为 `100644`；`tests/b043-audit-semantics.ts` 不存在。
- **干净导出 N12 成品 SHA-256（零补丁叠加）**:
  - `tests/b043-audit.ts`: `235694718bc8525118cee6ab7a71df97b807e23360fa4bdd903c8640ad7b316d`（精确匹配）
  - `tests/b043-audit-semantics.test.ts`: `50fca720412af2f4e0046b88bb663ce188d318a25e71377206889cced70ebef1`（精确匹配）
- **独立边界检查**: 两份核账文件零 `src/` 或 `packages/` 导入，零旧语义/正则判定器或历史词典残留。

---

## 二、N12 本次原样实测与 N11 旧版结果分列

本次所有命令均在干净导出的未修改 N12 副本上运行，仅调用随树 `tests/b043-audit.ts`，零代码改动、零另叠补丁。

| 检查项 | 执行命令（在干净 N12 导出目录） | N11 原样历史结果（已封存于 `verify-n11-a2cc97e1/logs/`） | **N12 本次原样实测结果** | N12 证据日志 |
|---|---|---|---|---|
| TypeScript 检查 | `npx tsc --noEmit` | 退出 `0` | **退出 `0`** | `logs/01-n12-tsc.log` |
| 独立核账单测 | `node --test tests/b043-audit-semantics.test.ts` | 19/19 PASS | **退出 `0`（20/20 PASS）** | `logs/02-n12-b043-audit-semantics.log` |
| 外围及关联 9 套件 | `node --test tests/{b043-audit-r2,b043-extra-audit,b043-extra,b043-recovery,network-supersede,network-approval,b041,b042,b043-success}.test.ts` | 294/294 PASS（合计 313/313） | **全部退出 `0`（294/294 PASS，十套件合计 314/314 PASS）** | `logs/02-n12-*.log` |
| 147 对照（隔离副本） | `node --test .probe-scripts/linked-snapshots.mjs` | **退出 `1`（红）**：`cancel instead of supersede` 相对 `ready` 基线误退 `0` | **退出 `0`（1/1 PASS）**：`cancel instead of supersede` 退 `1 (audit_conflict)`；活会话缺行退 `0`；注销留行缺行退 `1 (audit_conflict)` | `logs/03-n12-147-148-149.log` |
| 148 对照（隔离副本） | `node --test .probe-scripts/linked-deadline.mjs` | **退出 `1`（红）**：同号改为 `+1ms`、`1000`、`NULL` 相对 `ready` 基线均误退 `0` | **退出 `0`（1/1 PASS）**：精确匹配 `[[0,1],[1,1],[1,1],[1,1]]`（CLI 与 API 一致） | `logs/03-n12-147-148-149.log` |
| 149 对照（隔离副本） | `node --test .probe-scripts/resign.mjs` | **退出 `1`（红）**：`continue`/`shorten` `P1->P2->supersede` 相对 `P1` 基线于 L2188 误拒 | **退出 `0`（4/4 PASS）**：`continue`/`shorten` × `supersede`/`cancel` 在单库、`P2`、`P1` 全退 `0`（`cancel` 1 次调用、`supersede` 2 次调用，0 业务增量） | `logs/03-n12-147-148-149.log` |
| 71 项期限/重签/会话探针 | `node verify-n11-a2cc97e1/run-n11-expiry-reissue-probe.mjs rework <WORK12>` | **48/71 匹配、23 项偏差（红）** | **退出 `0`（71/71 PASS，0 偏差，CLI/API 100% 一致）** | `logs/04-n12-expiry-reissue-71.log` |
| 正式入口实跑 R1–R9 | `node verify-n7-7e60c37e/run-n7-verify.mjs verify-fixed <WORK12>` | 退出 `0`（26/26 PASS） | **退出 `0`（26/26 PASS，CLI/API 一致）** | `logs/05-n12-live-r1-r9.log` |
| 正式入口实跑 S1–S4 | `node verify-n8-0fd9f0ac/run-n8-supersede-probe.mjs verify-fixed <WORK12>` | 退出 `0`（12/12 PASS） | **退出 `0`（12/12 PASS，CLI/API 一致）** | `logs/06-n12-live-s1-s4.log` |
| 正式入口实跑 N11 会话/取代 | `node verify-n11-a2cc97e1/run-n11-session-as-is.mjs <WORK12>` | 退出 `0`（13/13 PASS） | **退出 `0`（13/13 PASS，CLI/API 一致）** | `logs/07-n12-live-session.log` |

- **十套件明细（N12 原样全绿 314/314）**:
  - `tests/b043-audit-semantics.test.ts`: 20/20 PASS
  - `tests/b043-audit-r2.test.ts`: 1/1 PASS
  - `tests/b043-extra-audit.test.ts`: 113/113 PASS
  - `tests/b043-extra.test.ts`: 13/13 PASS
  - `tests/b043-recovery.test.ts`: 10/10 PASS
  - `tests/network-supersede.test.ts`: 45/45 PASS
  - `tests/network-approval.test.ts`: 36/36 PASS
  - `tests/b041.test.ts`: 30/30 PASS
  - `tests/b042.test.ts`: 43/43 PASS
  - `tests/b043-success.test.ts`: 3/3 PASS

---

## 三、按 X11、X12 重点分列：CLI 与 API 一致性、单库与各基线可证边界

本次所有 147–149、71 项探针、R1–R9、S1–S4、会话/取代与单测第 20 项均同时校验 CLI（`node tests/b043-audit.ts <db> [before]`）与直接 API（`audit(db, before, { checkDelta: true })` + `classifyAuditError(err)`），退出码与 `AuditFailure` 分类（`audit_conflict` / `insufficient_evidence` / `witness_invalid`）**100% 一致**。

| 对照维度 | 单库（无基线） | `ready` / `P1` 基线 | `P2` 基线 | 终态 / 注销后基线 | 实证机制与边界理由 |
|---|---|---|---|---|---|
| **合法重签不增调用** (`P1->P2->cancel` / `P1->P2->supersede`，`continue` & `shorten`) | `0`（CLI=API） | `0`（CLI=API） | `0`（CLI=API） | `0`（CLI=API） | 时钟前进 300001ms 换号 `P2 != P1`，`A` 生成调用数保持 `1`（`cancel` 总调用 1，`supersede` 仅因 `B` 增至 2），零业务增量；`P1->P2->cancel` 满足 `P2.expires > P1.expires`；`P1->P2->supersede` 满足新 `B.created >= P1.expires`（`03`、`04`） |
| **未见新 B 伪造 `expires=-1`**（无任何 `B` 或仅有基线前已存在的旧 `B0`） | 无 `B` 退 `1 (audit_conflict)`；仅有旧 `B0` 退 `0`（单库不可分提前取消 `B0` 与在途取消） | **`1 (audit_conflict)`**（即使已有基线前旧 `B0`！） | — | **`1 (audit_conflict)`** | 取代仅发生于同范围新键 `B` 首次 `INSERT` 事务；基线后无新受理 `B` 即直接证伪（`04`、单测第 20 项） |
| **反松弛：伪造换号**（`P1` 过期前被 `B` 取代后改假 `P2`，或换号但期限 `<= P1.expires`） | `0`（若仍 `> created`） | **`1 (audit_conflict)`** | **`1 (audit_conflict)`**（若沿用/回退） | **`1 (audit_conflict)`** | 要求重签正期限 `> P1.expires` 或取代 `B.created >= P1.expires`，不以放开任意换号或任意负期限换通过（`04`、单测第 20 项） |
| **同号期限改值：`+1ms` / `-5000ms`**（看似合理正期限 `> created`） | `0`（单库不知原 `P1` 期限） | **`1 (audit_conflict)`** | **`1 (audit_conflict)`** | **`1 (audit_conflict)`** | 同一 `preview_id` 下取消只允许保留原 `expires` 或 `-1`，`ready`/`completed` 必须保留原 `expires`（`03` 148、`04`） |
| **同号期限改值：`1000` (`<= created`) 或 `NULL`** | **`1 (audit_conflict)`** | **`1 (audit_conflict)`** | **`1 (audit_conflict)`** | **`1 (audit_conflict)`** | 通用单快照不变量 `preview_id != NULL => expires != NULL` 且正期限 `> created`，不特判 `1000`（`03` 147/148、`04`） |
| **同号 `-1` 改回原正期限 `old.expiresAt`** vs **合法先取消再受理 `B`** | `0`（两者单库同形，不凭 `B` 存在倒推 `A` 先后） | `0`（两者从 `ready` 基线出发均合法可达） | — | **`1 (audit_conflict)`**（相对 `-1` 终态基线） | 避免误拒合法“先取消再受理 `B`”；终态 `-1` 基线已锁定取代事实，改回原正期限直接证伪（`03` 148、`04`） |
| **已见注销后删行 (`expires=0` 基线 -> `DELETE`)** vs **活会话基线至缺行** | `0`（兼容历史删行站） | `0`（活会话基线：schema 6/7/8 与 N1–N8 同为 schema 9 且 `sessions` DDL 同构，无法与旧站合法注销删行区分） | — | **`1 (audit_conflict)`**（已见 `expires=0` 留行基线被删/复活/换 `actor` 或其后新增引用调用） | 如实保留历史兼容边界，同时对已观测注销留行的删除、复活及后续新增绑定严格拒账（`03` 147/148、`04`、`07`） |
| **X11 严格过程账与冲突优先** / **X12 许可与 `agent_grants` 绑定** | 严格默认拒绝缺 `grantIdHash` (`insufficient_evidence`)，错值/错绑/基线矛盾优先 `audit_conflict` | 检测 `agent_grants` 删除/篡改（R3）、双许可错绑与 `v1:` 前缀核对 | — | CLI 与直接 API 退出码与 `AuditFailure` 分类完全一致 | 仅显式 `--legacy-journal` 才兼容旧无 `grantIdHash` 行，正式交验不开兼容（`02-n12-b043-success.log`、`02-n12-b043-audit-r2.log`、`05`） |

---

## 四、生效施工清单 X01–X20 与 Y01 映射表（QA 栏留空）

| 编号 | 本分工 N12 原样核验结论 | N12 证据 | 边界 / 未覆盖说明 | QA |
|---|---|---|---|---|
| **X01** | 外围 B04.1 套件通过 | `logs/02-n12-b041.log` (30/30) | 产品入口由兄弟组覆盖 | |
| **X02** | 外围 B04.1/B04.2 套件通过 | `logs/02-n12-b041.log`、`02-n12-b042.log` (43/43) | 未接入真实助手或认证 | |
| **X03** | N12 核账文件零旧语义判定、零 `src/`/`packages/` 导入 | `logs/00-n12-export-sha256.log`、`logs/01-n12-tsc.log` | 仅核确定性事实 | |
| **X04** | 无旧规则词典与语义复核器残留 | `logs/02-n12-b043-audit-semantics.log` (20/20) | 文本质量不属核账范围 | |
| **X05** | `agent_history`、`agent_consent` 不可删/代次单调/同代 `agent_id` 一致 | `logs/05-n12-live-r1-r9.log` (R1–R2)、`02-n12-b043-audit-semantics.log` | 孤立旧代次单调用改名需基线或过程账 | |
| **X06** | 整稿 2 段 `session_digest`、持久受理取代、同号期限与 `P1->P2` 跨重签取代全绿 | `logs/02-n12-network-supersede.log` (45/45)、`03-n12-147-148-149.log`、`04-n12-expiry-reissue-71.log` | 单库与 `ready` 基线不凭 `B` 倒推 `A` 先后 | |
| **X07** | `ask`/`choose` 只读零写与 `proposal`↔`output_digest` 一致 | `logs/05-n12-live-r1-r9.log` (R6)、`02-n12-b043-audit-semantics.log` | 语义质量由助手负责 | |
| **X08** | S03 `revision_previews` 持久受理取代、取消/取代双向翻转、首签扩展 | `logs/02-n12-b043-recovery.log` (10/10)、`06-n12-live-s1-s4.log`、`07-n12-live-session.log` | 提前取消与在途取消在单库中同形 | |
| **X09** | `task.review` 去重保序引用 `[1,0,1]->[1,0]`、`citations` 篡改拒账、`message.move` 合法改归与无回执拒账 | `logs/03-n12-147-148-149.log`、`05-n12-live-r1-r9.log` (R7)、`02-n12-b043-audit-semantics.log` | 核账不对待验库二次规范化 | |
| **X10** | 历史 4/5 离线显式见证与旧交付清单分离核对 | `logs/02-n12-b043-audit-semantics.log`、`02-n12-b043-extra-audit.log` (113/113) | 4 站历史迁移全量由历史组独立覆盖 | |
| **X11** | 严格 `success.jsonl` 默认契约、显式 `--legacy-journal`、冲突优先、CLI/API 与多基线可证边界 | `logs/02-n12-b043-success.log` (3/3)、`02-n12-b043-audit-r2.log` (1/1)、`03`、`04`、`05` | 正式交验不开启旧兼容开关（详见第三节） | |
| **X12** | `agent_grants` 基线单调（R3）、双许可错绑、`grantIdHash`、`v1:` 前缀、单库与基线分界 | `logs/05-n12-live-r1-r9.log` (R3)、`02-n12-b043-success.log`、`02-n12-b043-audit-semantics.log` | 纯快照无法替代客户端实用 `grantIdHash`（详见第三节） | |
| **X13** | 绑定会话不可换（R4）、`sessions.expires=0` 留行、已见注销后删行/新调用拒账与活会话边界 | `logs/03-n12-147-148-149.log`、`04-n12-expiry-reissue-71.log`、`05` (R4)、`07-n12-live-session.log` | 活会话基线至缺行受 schema-9 同构旧站限制，需注销后基线或客户端时序见证 | |
| **X14** | 单快照 `agent_approvals` 强制存在（R5）、18 项 `candidateDigest`、过期重签保留旧决定（S4） | `logs/05` (R5)、`06` (S4)、`02-n12-network-approval.log` (36/36) | 未改产品审批代码 | |
| **X15** | 外围 `b043-extra.test.ts` 与 `b043-extra-audit.test.ts` 全通过 | `logs/02-n12-b043-extra.log` (13/13)、`02-n12-b043-extra-audit.log` (113/113) | 宿主 CLI/MCP 外部联调由兄弟组覆盖 | |
| **X16** | 全程仅本机合成与禁网进程替身，零真实模型依赖 | `logs/01`–`07` | 未接入真实 Claude/Codex 或付费接口 | |
| **X17** | 核账不比较两次措辞异同，仅按原请求与进程账核实 | `logs/02-n12-b043-audit-semantics.log` | 助手升级智能提升对照由产品组覆盖 | |
| **X18** | 预签发受托 `ready`（R8）、`failed->cancelled`（R9）、`agent_approvals` 与取消/取代闭环 | `logs/05` (R8–R9)、`06` (S1–S4)、`02-n12-network-approval.log`、`02-n12-network-supersede.log` | 见第三节基线边界 | |
| **X19** | CLI 与直接 API `AuditFailure` 分类完全一致、零敏感信息泄密 | `logs/03`、`04`、`05`、`06`、`07`、`02-n12-b043-audit-semantics.log` | 含脱敏输出与错误码校验 | |
| **X20** | N12 精确落地核验（`tree.sha256` 6/6、`from-n11.patch` `db4d6032`、两成品哈希、`139×100644`） | `logs/00-n12-*.log`、`logs.sha256` | 未代行正式 QA 或 1,000 并发 60 秒压测 | |
| **Y01** | N7–N12 独立核账全链落地复验（R1–R9、S1–S4、会话留行与 147–149 同号期限/合法重签后取代/防松弛） | `logs/03`–`07`、`02-n12-b043-audit-semantics.log` (20/20) | 未触碰已停止的 N9 Spec 审查，未新增补丁 | |

---

## 五、缺口与未覆盖项

1. 未触碰已停止的 N9 Spec 审查；未修改任何产品或测试代码，未生成新补丁。
2. 未运行真实 Claude/Codex/Gemini 推理、真实登录/OAuth/计费或任何外网访问。
3. 单库及活会话基线的固有证明界限详见第三节（两快照间完整“注销->同原期限重登->交付->再注销”、活会话基线至缺行、提前取消与在途取消单库同形、N7 单段遗留无范围编码、孤立历史代次单调用改名均需对应基线或独立客户端过程账）。
4. 兄弟组的 4 站历史迁移实库全量与外围黑盒回归、正式 QA 独立验收以及 1,000 并发持续 60 秒正式压测均未由本角色代做（清单 QA 栏留空）。

---

## 六、清理与停写确认

- 本次干净导出目录 `$TMPDIR/b043-n12-*` 已由 `chmod -R u+w && rm -r` 完整清理（未用 `rm -rf`），核验零残留。
- 本会话无任何残留测试服务或替身进程（`ZERO_OUR_PROCS`）。
- 主仓 `HEAD 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`、42 个暂存文件、治理文件（`AGENTS.md`、`team/Dev.md`、`team/当前任务.md`）及全部前序证据（含 `verify-n11-a2cc97e1/audit-rework-n11-expiry-reissue.patch` `db4d6032...`）均核验完好未动。
- 日志哈希清单已存 `.evidence/B043-audit-3ca4333a/verify-n12-d8bdefbe/logs.sha256`。本角色已停写，等待后续安排。
