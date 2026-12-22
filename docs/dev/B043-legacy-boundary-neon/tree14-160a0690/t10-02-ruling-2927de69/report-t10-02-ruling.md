# B04.3 第十四树（`160a0690`）T10-02 新裁定（`msg-redacted`）定向严格黑盒复验报告

## 1. 范围、保留基线与模型档可证程度

- **工单与裁定依据**：`task-redacted` / `ctx-redacted`（`orca_session_id:ref-redacted`），仅负责第一项——按 Lead 裁定 `msg-redacted` 对第十四树 `160a0690599a5ea553b73246bf4b36aef7412aaa`（112 文件，父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，合入 `f13fd9e7` 新独立审计）做 `T10-02` 首次预览与旧空留位边界的定向严格黑盒复验（不涉第二项第 17 题）。
- **配置与实际模型档可证程度**：当前常驻会话 `orca_session_id:ref-redacted` 启动派工配置元数据声明 `Configured model=gemini-4-neon effort=xhigh`（**Gemini Neon XHigh**）；本轮追加派工未重印模型行且本机 Mac mini shell 无独立上游遥测接口可做二次反查，已如实注明、不做猜测。
- **保留原证与独占目录**：
  - 全部新先验、可复跑脚本、日志、脱敏指标及本报告独占写入 `.evidence/B043-legacy-boundary-neon/tree14-160a0690/t10-02-ruling-2927de69/`；
  - 原第十四树 `28/29` 实测结果（含 `../logs/tree14-t10-extra.log` 中 `T10-02` 原探针失败记录）、全部既有封存先验、脚本及主仓 `HEAD 4a2460d3` 与 `42` 暂存文件均零改动保留；
  - 本轮独立先验在实跑前封存于 `sealed-t10-02-ruling-2927de69.json`（SHA-256 `6950276819a6609ed1c64b4e33d9c019dda934291f48142addc40424585b5a37`，校验 `OK`）。

---

## 2. 执行命令、退出码与总览

- **一键复跑命令**（先 `source $BOTCAMP_ENV && cd ../../../../..`）：
  ```sh
  bash .evidence/B043-legacy-boundary-neon/tree14-160a0690/t10-02-ruling-2927de69/run-t10-02-ruling.sh 160a0690599a5ea553b73246bf4b36aef7412aaa t10-02-ruling-160a0690
  ```
- **退出码**：**`1`**（`tests 8, pass 6, fail 2`，耗时 `1.84s`）
- **脱敏日志与指标**：`logs/t10-02-ruling-160a0690.log`、`logs/t10-02-ruling-160a0690-metrics.json`

---

## 3. 逐项实测结果（严格对照 `msg-redacted`）

| 用例 | 覆盖要求 | 第十四树 `160a0690` 实测 | 新审计 `b043-audit.ts` | 关键计数、增量与说明 |
| --- | --- | --- | --- | --- |
| **C1** | **迁移明确未签发 A（本人 & 受托 `G1`）+ 真实第九树旧歧义 B**：首次预览 → 冷开 #1（跨会话 `T2` 403）→ 单次确认 V2 → 冷开 #2 重放 | **PASS** | **`exit 0`**（本人 & 受托） | 首次预览 `200 preview`，`gen=0, look=1`，`versions/messages/receipts/revisions` **全零增量**，旧 B 行逐字节不变，受托零泄露；冷开确认 V2 精确增量 `+1/+1/+2/+1/+1`，冷开 CLI 重放 `replayed=true` 且 `gen=0, look=0`、零增量。 |
| **C2** | **缺行 / 空值不可证不得推定从未签发**：(a) 原生 v8 删 `revision_previews` 行；(b) 迁移 v7 `expected IS NULL`；(c) 删 `revision_recovery` 行；(d) 旧行 `value_digest IS NULL`（已取消） | **PASS** | — | (a)(b)(c) 全 **`403 forbidden`**，(d) **`422 clarify`**；四者均 `gen=0, look=0`，全库表哈希逐字节不变。 |
| **C3a & C3b** | **旧空留位仍有效（`value_digest=''`, `expires > now`, 单段 `session_digest`）+ 歧义 B**：跨会话 `T2` 与原会话 `T1` | **PASS** | **`exit 0`** | `T2`（preview/confirm/cancel）全 **`403 forbidden`**（0 调用，DB 不变）；`T1` 首次签发 `200 preview`（`gen=0, look=1`，旧 B 不变，0 交付增量）→ 冷开确认 V2 → 冷开重放 `replayed=true`。 |
| **C3c** | **旧空留位已过期（`value_digest=''`, `expires <= now`）+ 歧义 B**：原会话 `T1` 分别测 `job='unknown'` 与 `job='ready'` | **FAIL（产品缺陷）** | — | **违背 `msg-redacted` “仅在旧留位明确证明尚未签发且仍有效时”限定**：`unknown`（`look=1`）与 `ready`（`look=0`）均返回 **`200 OK / preview`**（静默续期已过期空留位并越过歧义旧 B 签发预览！详见第 4 节）。 |
| **C4** | **同范围 B 可证后来获受理（即使已取消）**：(a) 新写受理后取消；(b) 第九树 `rewrite` 受理后取消（含 `revision_jobs`）；(c) 活跃预览 B；(d) 有效旧空留位 A 遇新写受理后取消 B | **PASS** | **`exit 0`**（四路全过） | 四路全严格返回 **`409 stale`（`Stale Revision`）**，`gen=0, look=0`，`versions=1`（(c) 中 B 确认交付 V2）。 |
| **C5** | **已签发旧单段 A（`value_digest` 非空）+ 真实第九树歧义 B**：HTTP / CLI / stdio MCP 阻断旧确认与旧预览 + 新键 C 交付 | **PASS** | **`exit 0`** | 三端严格返回 **`409 stale`（HTTP `Uncertain Preview`）**，CLI `exit 1`，MCP `isError=true`，`gen=0, look=0`，全库零写入、旧 B 零回填；新键 C 一次预览确认交付 V2。 |
| **C6** | **首次签发后新要求 C 取代 A**：分测 `(1) migrated-v7` 与 `(2) valid-empty-tokenOnly` | **部分 FAIL（`valid-empty-tokenOnly` 的 `revision.status` 差）** | **`exit 0`**（两路全过） | `(1) migrated-v7` 全通过：`aConfirm=409 stale, aRetry=409 stale, aStatus=409 stale`，C 确认 V2 且正文为 C；<br>`(2) valid-empty-tokenOnly`：`aConfirm=409 stale, aRetry=409 stale`，C 确认 V2，**但 `revision.status(A)` 返回 `200 { ok: true, status: 'ready' }`**（详见第 4 节）。 |
| **C7** | **T10-02 样本重验原身份、许可、输入、助手代次、选区及头版** | **PASS** | — | 未登录 `401`、他号/读助手/换委托 `G2`/代次变更/撤权全 `403`、改要求/换模式 `409 conflict`、裸请求/无预览确认 `422 clarify`、头版推进 `409 stale`，均 `gen=0, look=0`，全表零增量、受托零泄露。 |

---

## 4. 检出的两项精确问题与根因（仅证据与建议，不改产品）

### 问题一：`C3c` 旧空留位已过期仍越过歧义旧 B 签发 `200 preview`（确属产品缺陷）
- **最小复现**：单段 `session_digest` 的旧空留位 `planA`（`value_digest=''`，`expires = now - 60_000 <= Date.now()`）+ 同槽位真实第九树旧歧义取消行 `old-ambig-b` → 原会话 `T1` 发 `{ ...reqA, phase: 'preview', mode: 'rewrite' }`。
- **实测事实**：`job.state='unknown'` 触发 `lookup=1` 并返回 `200 preview`；`job.state='ready'`（`look=0`）同样返回 `200 preview`。两者均在 `planA` 已过期失效的情况下绕过了 `uncertainPreview` 阻断，并自动刷新了过期时间。
- **根因（对照第十四树 `src/revision.ts:352` 与 `:416`）**：
  - `L352`: `if (displaced && (displaced !== uncertainPreview || plan?.value_digest)) return displaced` 仅判断 `plan?.value_digest` 是否真值，未核对旧空留位是否仍然未过期（`Number(plan.expires) > Date.now()`）；
  - `L416`: `if (Number(plan.expires) <= Date.now()) { if (recovered) return clarify; UPDATE revision_previews SET id=?,expires=? ... }` 仅拦截 `recovered`（迁移旧作业），导致 `tokenOnly` 的已过期空留位被直接续期出稿。
- **修复建议**：仅当 `legacy`（有迁移登记）或 `tokenOnly && plan.value_digest === '' && Number(plan.expires) > Date.now()` 时才允许不被 `uncertainPreview` 单独阻断；对已过期旧空留位（`Number(plan.expires) <= Date.now()`）遇歧义 B 应直接拦截返回 `409 stale`（`Uncertain Preview`，`lookup=0`，零续期）。

### 问题二：`C6(valid-empty-tokenOnly)` 首次出稿被新要求 C 取代后 `revision.status(A)` 仍返 `200 ready`
- **实测事实**：有效旧空留位 `A` 首次出稿后，同会话同选区新要求 `C` 发起预览取代 `A`。随后 `task.revise` 确认 `A` 与重试 `A` 均正确拦截为 **`409 stale`**，`C` 正常交付 V2 且新审计 `exit 0`；**但只读 `revision.status(A)` 返回 `200 { ok: true, status: 'ready' }`**（而 `migrated-v7` 分支的 `revision.status(A)` 正确返回 `409 stale`）。
- **根因（对照 `src/revision.ts:424`）**：`tokenOnly` 首次出稿仅重写 `value_digest` 与 `rowid`，保留了单段 `session_digest`（未升级为三段 `slot(token, d)`），因此后续 `reserve(C)` 按三段 `session_digest` 批量置 `superseded` 时不会命中 `planA`，而 `revision.status` 缺少完整选区输入无法执行 `laterChoice`。
- **判定建议**：请 Dev / Lead 核定——若要求旧空留位在首次出稿并已核实完整选区后与 `migrated-v7` 一致支持 `revision.status` 立即见 `409 stale`，需在首次签发时同步固化三段绑定（并同步适配 `b043-audit.ts` 的 `verifyPreviewHistory`）；若按旧单段物理编码不改 `session_digest` 且不让只读状态猜选区，则须在契约中明示此差异。

---

## 5. 清理与未测项核验

- **未测项**：按任务限定仅负责第一项（`T10-02` / `msg-redacted`），未测第二项（原第 17 题“请复核这句话吗”）、v4 历史库补列、双屏 Chrome 与 QA 压测。
- **清理与完好性**：脚本临时目录（`tmp-t1002-*`）已随 `trap cleanup EXIT` 自动清理，无残留临时文件或后台进程；脱敏检查通过；全部 6 份封存先验 SHA-256 校验 `OK`；主仓 `HEAD 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`、原 `42` 暂存及所有既有证据零改动。
