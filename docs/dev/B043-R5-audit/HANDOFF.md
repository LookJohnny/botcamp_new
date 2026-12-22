# B04.3 第五轮独立核账交付报告（R4-01、R4-02）

## 1. 任务身份、模型档位与基准

- **任务与派工**：`task-redacted` / `ctx-redacted`（单兵，无子代理或新增写入者；响应协调者 `msg-redacted`，按 1A + 1B-2、2A 落实）
- **Worker**：`orca_session_id:ref-redacted`
- **模型档位依据**：`Configured model=gemini-4-neon effort=xhigh`（本机终端无供应商后台推理档查询接口，按派工实配置如实声明）
- **唯一工程根**：`../../..`
- **父提交 / 基准树**：`dd954b9c35d72544563328d7d019c53a86775b08` / `1921e4d0b1dea46073bcf82791e8f6e00a3329e8`
- **治理与任务头核对**：
  - `AGENTS.md`：`5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d`
  - `team/Dev.md`：`031106185d0791e3d0bc41c01d62c7f1871ef600d210a0ac37b3d06a2874c8b2`
  - `team/当前任务.md`：`77a552b9c4c7ec08f748d9950d81a2d63ae851f52b796b2eacab92349fcf7e86`（仅核读第 1–14 行；未读取任何 QA 文件、历史复现材料或站点）
- **独立边界**：零导入 `src/` 或 `packages/`；零磁盘业务库、零实站、零旧复现材料、零真实推理/认证/外发/压测；未改动主仓库、暂存区、治理文件或他人材料。

---

## 2. 交付补丁与 SHA-256 清单

唯一最小补丁（相对基准树 `1921e4d0b1dea46073bcf82791e8f6e00a3329e8`，限 4 文件：`+1730 / -34`）：
- **补丁文件**：`.evidence/B043-R5-audit/b043-r5-audit.patch`
  - SHA-256：`086239034c1f1715a13096fddd78c87ca1feb4aec55ff891d24a116dd2cbcded`
- **干净应用校验**：在全新独立导出的 `1921e4d0` 目录上执行 `git apply --check` 与 `git apply` 退出 `0`，4 文件与工作副本逐字节一致（`cmp` 4/4 `IDENTICAL`），无任何 `src/` 或 `packages/` 导入（`ZERO_PRODUCT_IMPORTS_OK`）。

| 文件 | 输入 SHA-256（`1921e4d0`） | 成品 SHA-256（打补丁后） |
| --- | --- | --- |
| `tests/b042-audit.ts` | `de3ab1af3a2fcd5ae428219df291c56c25c6c924bf0269669c05847e51b0f8fd` | `552e8350b315908c1c1f25e7cd645fcaf98b8d4a068d0afa60d075477bf85e5d` |
| `tests/b042-audit.test.ts` | *(新增纯内存单测)* | `4434e5ad05b57f280e5bb2099e6fef29739978019997e3c0bfee6ecaaad16b51` |
| `tests/b043-audit.ts` | `8ba3931a2498f39372ffe263dc72486ade51f9c6e7fab55e6f078bf850ddcc53` | `66a07e97c08572f2f4b84731be0a1cbce08073536e08fdf6df73197d3e2f38b3` |
| `tests/b043-audit-semantics.test.ts` | `ef8e0c37d2eb62928a60ba97bd9648dcc07eef8f3b3a1f2e9fc2b1127b16a867` | `776c36d31271780bc89a3ff7925eac36467add53ab254a0f809c9e5716068e11` |

同期证据 SHA-256 见 `.evidence/B043-R5-audit/deliverables.sha256`：
- `DESIGN-R5-GEMINI.md`：`be56960218a66c7f31467b2f6a9368e090ff98662ae34526139188311f7c6bcc`
- `r5-inmem-red-check.log`：`8b53bddd082d245bf374636d8cf7a1cd03c24201a05a82914858ab1d2b1fb713`
- `r5-inmem-tdd-red.log`：`26dcf679c793e5fec0854973fe9f7522463dd5078383265bdc8aa7d0df51733c`
- `r5-inmem-tdd-green.log`：`bb72ab0d9daa8add9a53d6a83395563e0e7903023c8441b84a22a86eb2b1bf66`
- `r5-inmem-legacy5-green.log`：`2d7761bd47452e623dc1effdb3fe10a552b0f64866d6b4fd20852e5729090a50`

---

## 3. 改动摘要（按 1A + 1B-2、2A）

### R4-01（`tests/b042-audit.ts` + `tests/b042-audit.test.ts`）
1. **抽取 `auditDatabase(db: DatabaseSync)`**：`audit(file)` 只读打开后直接委托 `auditDatabase(db)`；支持纯内存 `:memory:` 单测复用同一核账主干。
2. **新增 `checkContinueCalls(db)`（单库形成脱敏事实前逐笔复算）**：
   - 覆盖全部 `operation='continue'` 调用（`processing`/`unknown`/`failed`/尚未签发 `ready`/已签发 `ready`/`cancelled`/合法重签/`completed`）及关联 `agent_approvals`（含当前号及历次早期重签行），不误伤同库共存的非 `continue` 操作（如 `ask`/`rewrite`/`shorten`）。
   - **候选内容**：`ready` 校验 `proposal` 严格 `{body}` 结构、`validDraftText(body, 8000)`、`output_digest === sha(JSON.stringify({body})) === sha(proposal)`、与 `baseBody` 不等（受托及 2 段本人）；受托 `ready`/`completed` 对同调用全部审批（含早期重签）独立重算 18 元组 `candidate_digest`；受托已取消（`proposal=NULL`）不回填缺失正文，仍严格核对 `context_digest`、`request_digest`、`grants.source_digest`、`base/expected` 与审批时限；非 `ready` 禁止残留 `proposal`，`processing`/`unknown`/`failed` 须 `output_digest/preview_id/expires/receipt` 全空且 0 审批。
   - **代次与许可**：核 `agent_consent` 存在、同 `(owner, generation)` 内 `agent_id` 一致；活跃态（`processing`/`unknown`/`ready`）强制 `call.generation === consent.generation && call.agent_id === consent.agentId`，终态核 `1 <= generation <= consent.generation`（同代仍核 `agent_id`）；受托核 `grants JOIN approvals`（`owner`/`helper`/`permission='continue'`/`request_key`/`v1:` 摘要/`state='approved'`/`approval.epoch === call.epoch <= taskEpoch`、`session_digest === identities.digest`，允许预览后撤权或换助手）；本人 2 段核 `session_digest` 归属及真实 `(task, base, expected)` 范围与 `epoch <= taskEpoch`，1 段旧行仅核 `epoch <= maxOwnerEpoch` 不倒推范围；`expires=-1` 仅限 2 段本人 `cancelled` 且存在更晚同范围 `continue` 调用。
   - **审批结果与状态联动**：核 `decision ∈ {'pending','approved','denied'}`、`pending <=> decided===null`、`created <= decided <= ap.expires <= 8_640_000_000_300_000`、同调用 `expires` 互异且早期重签行 `ap.expires < call.expires` 且不为 `denied`、`start/end` 为空、`base/expected/instruction` 跨重签一致；当前预览须命中对应审批行且 `ap.expires === call.expires`；`ready` 禁止 `denied`；`denied` 仅允许匹配 `call.preview_id` 且 `call.state === 'cancelled'`、`proposal === null`、`receipt === null`；本人及未签发 `ready` 须 0 审批。
3. **单一 `reconcile` 比较函数（1A + 1B-2 严格窗口）**：
   - `calls[]` 仅增脱敏散列/标记 `id`（`sha(call_id)`）与 `delegated`（布尔），`approvals[]` 仅增 `call`（`sha(call_id)`）与 `expires`（整数），不扩协议、表或隐私面，兼容缺新字段的旧基线快照。
   - 新增 `validateSnapshotCalls(snap)` 对 `before` 和 `after` 双侧做内部状态与联动校验（阻断存量未变脏快照绕过），同时容纳合法未变存量 `cancelled+denied` 及早期重签行。
   - 窗口内：禁同 `preview` 下 `ready` 原位改 `proposal`；重签 `P1 -> P2` 强制 `call.expires > old.expires`；严格维持 **1B-2**（不因显式传 `0` 计数接收跨窗口拒批或取消：`old.decision='pending'` 仅可转 `'approved'`、新增审批仅可 `'pending'/'approved'`、变更调用仅可 `'ready'` 或已交付 `'completed'`、早期重签行不可跨窗改决）。
   - **CLI 与直接调用共用核查（静态确认，未实跑 CLI）**：`tests/b042-audit.ts` 命令行入口直接调用 `audit(file)`（即 `auditDatabase`）与 `reconcile(prior, current, entries, ...)`，`delta()` 亦直接委托 `reconcile()`，三者共用唯一比较逻辑。

### R4-02（`tests/b043-audit.ts` + `tests/b043-audit-semantics.test.ts`）
1. **抽取 `auditDatabase(db, before?, options?)`**：`audit(file, ...)` 只读打开后直接委托 `auditDatabase(db, ...)`。
2. **单库 `verifyConsentRevokedPreviews` 按 `call_id` 精细分流（2A）**：
   - `AgentNetworkInternal` 暴露 `consentByOwner`。
   - 对每条 `expires = 9007199254740989`（`MAX_SAFE_INTEGER - 2`）记录，按 `call_id` 汇总 `approvalsByCallId`（涵盖当前及历次重签审批）并结合 `call.output_digest !== null` 判断：
     - **已有输出摘要或任一审批**：强制当事人 `ownerConsent.generation > call.generation`（不要求当前 `agent_id === null`，兼容停用后重新启用 `gen 1→2→3` 与直接切换助手 `gen 1→2`；多所有者按 `call.owner` 隔离，同所有者混杂多笔逐笔独立判断）。
     - **无输出且无审批（处理期间终止）**：保留合法在途热换断开可同代（`call.generation <= ownerConsent.generation`）。
     - 既有保护保持不变：拒批不可被 `MAX-2` 覆盖（即使代次递增）、历史 `MAX`（`9007199254740991`）保持兼容不倒推、未知哨兵 `MAX-3` 仍报 `audit_conflict`。
3. **跨基线 `verifyPreviewHistory`（`auditDatabase` 与 `delta` 共用）**：
   - 基线未终止预览在窗口内转入 `consent_revoked` 时，若基线或现状任一侧证实存在输出或审批（`prior.state === 'pending'`、任一侧 `outputDigest !== null` 或任一侧存在该 `call_id` 审批），强制当事人 `afterConsent.generation > beforeConsent.generation`；仍属在途且双侧无产出无审批时不额外强制后移。
4. **校正原单元断言并补纯内存单测**：
   - 校正 `tests/b043-audit-semantics.test.ts` Test 23：将原未增代次撤回已产出 `c-act` 的错误通过断言改为 `p1Faults` 反例（单库及基线窗口均须拒受 `audit_conflict`），合法撤回用例显式递增 `agent_consent.generation`（同时覆盖停用态 `gen=2` 与重启用态 `gen=3`），保留 `c-revoked`（无产出无审批同代）合法在途正例。
   - 新增 Test 24（纯 `:memory:` SQLite，零磁盘文件/零子进程），覆盖处理期间同代、已产出/已审批/重签审批停用与重启用、历史 `MAX`、多所有者隔离、同所有者混杂、跨窗口预增代次与删产出伪造等全部分支。
   - **CLI 与直接调用共用核查（静态确认，未实跑 CLI）**：`tests/b043-audit.ts` CLI 入口直接调用 `audit(file, before, ...)` -> `auditDatabase(db, before, ...)`。

---

## 4. 实测命令、退出码与红绿对照（纯内存）

| 阶段 | 命令（均在隔离导出执行，零磁盘业务库/零实站） | 退出码 | 结果 |
| --- | --- | --- | --- |
| 基线红例（旧快照 5 绕过） | `node .evidence/B043-R5-audit/r5-inmem-red-check.mjs` | `0`（探测） | 5/5 `BYPASSED`（`r5-inmem-red-check.log`） |
| TDD 红跑（补丁前，仅抽 `auditDatabase`） | `node --test tests/b042-audit.test.ts` | `1` | `pass 1 / fail 2`（单库 `proposal-output-digest-mismatch` 与窗口绕过均漏放） |
| TDD 红跑（补丁前，仅抽 `auditDatabase`） | `node --test --test-name-pattern='24\. R4-02 in-memory' tests/b043-audit-semantics.test.ts` | `1` | `pass 0 / fail 1`（`same-gen-produced-owner-consent-revoked` 漏放） |
| 补丁验证（全新 `1921e4d0` 干净应用后） | `./node_modules/.bin/tsc --noEmit` | `0` | 0 错误 |
| 补丁验证（全新 `1921e4d0` 干净应用后） | `node --test tests/b042-audit.test.ts` | `0` | `3/3 pass`（138ms，纯 `:memory:` + 内存对象） |
| 补丁验证（全新 `1921e4d0` 干净应用后） | `node --test --test-name-pattern='24\. R4-02 in-memory' tests/b043-audit-semantics.test.ts` | `0` | `1/1 pass`（108ms，纯 `:memory:`） |
| 旧快照 5 绕过复测（全新 `1921e4d0` 干净应用后） | 纯内存调用 `reconcile` 对照原 5 组旧格式对象 | `0` | `5/5 REJECTED`（`r5-inmem-legacy5-green.log`） |

---

## 5. 映射与边界说明

- **对应编号**：`R4-01`（X10/X11/X18 外围续写预览与审批核账一致性）、`R4-02`（X18/R3-03 P1 停用关闭代次边界）；**QA 栏留空**（独立 QA 另验）。
- **未实跑范围与边界（如实声明）**：
  1. 本轮严格遵守内存单测边界，**未在磁盘业务库、实站、浏览器或历史复现材料上运行**；`tests/b042-audit.ts` 与 `tests/b043-audit.ts` 的 CLI 入口仅为静态确认共用同一内部函数，未执行 CLI 子进程实跑；`tests/b043-audit-semantics.test.ts` Test 23（含磁盘临时库与 CLI `spawnSync`）已同步校正并通过 `tsc --noEmit`，待唯一集成人合入后于常规回归中实跑验证。
  2. 对 `b043-audit.ts` 中 `output_digest IS NULL` 且 0 审批的 `MAX-2` 在途终止，单库仍无法脱离进程见证独证断开原因为热换而非人工伪造（由产品在途断开不递增 `agent_consent.generation` 的既定契约决定）。
  3. 对 `b042-audit.ts` 中 1 段旧本人预览（缺范围段）及已取消受托调用（已清除 `proposal`），按可证事实核验而不倒推缺失范围或原文。

---

## 6. 清理与停写确认

- 所有隔离导出目录与临时脚本（`chat-scratch/redacted-id/{r5-audit-export,r5-orig-1921e4d0,r5-verify-apply,recheck-legacy5.mjs}` 及早期 `$TMPDIR/b043-r5-rework.091W30`）均已按 `chmod -R u+w && rm -r` 彻底清理，无残留临时目录或后台进程。
- 主仓库 `HEAD` 仍为 `dd954b9c35d72544563328d7d019c53a86775b08`（树 `1921e4d0b1dea46073bcf82791e8f6e00a3329e8`），`tests/b042-audit.ts`、`tests/b043-audit.ts`、`tests/b043-audit-semantics.test.ts` 均无任何主仓改动，`tests/b042-audit.test.ts` 未写入主仓。
- 本成员已停写，交由唯一集成人按 `.evidence/B043-R5-audit/b043-r5-audit.patch` 合入并复验。
