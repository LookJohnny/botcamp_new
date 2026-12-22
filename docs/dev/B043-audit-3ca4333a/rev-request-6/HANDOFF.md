# B04.3 独立审计增量交接（rev-request-6 · 基准 2927fb20 · 集成复验 e9aba3f1）

- **分工与身份**：Dev 独立审计唯一修订者（`orca_session_id:ref-redacted`，`task_id: task-redacted`，`dispatch_id: ctx-redacted`）
- **实核模型与推理档**：`model=gemini-4-neon effort=xhigh`
- **隔离边界与独立性**：全程仅写入 `.evidence/B043-audit-3ca4333a/rev-request-6/`，零产品解析导入（`grep` 检出 `ZERO_PRODUCT_IMPORTS`），未触碰主工作区、Git 索引、产品实现、历史补丁或封存测试集；仅使用本机回环合成站点与隔离端口，无外发/真实模型/付费/QA 库/正式压测/提交/推送。
- **涵盖回执**：`msg-redacted`（2927fb20 基准）、`msg-redacted`（待确认记录/会话绑定/过期保留）、`msg-redacted`（受托回执授权与同主体跨操作键冲突）、`msg-redacted`（FORM13 连续时间限定与否定）、`msg-redacted`（第七树 e9aba3f1 定向集成验证）、`msg-redacted`（独立客户端账本与历史授权代次）。

---

## 1. 交付补丁与文件清单（SHA-256）

权威增量补丁（仅相对 `2927fb207b43fbbda004dca7f7c1aea02d2e4da6`，仅含 3 个独立审计文件，`+521 / -122`）：

- **增量补丁**：`.evidence/B043-audit-3ca4333a/rev-request-6/audit-inc-2927fb20.patch`
  - SHA-256：`a983cbf363ea028f09f7aa53a8c79279c33f53f60c7c6ffacb712455bc17b0dc`
  - 干净应用：`git apply --check` 在 `2927fb207b43fbbda004dca7f7c1aea02d2e4da6` 退出 `0`（`APPLY_29=OK`），在 `e9aba3f12aabb5c180dadff672cb25b2b07987db` 退出 `0`（`APPLY_E9=OK`）。
- **修改文件（补丁内全部 3 个文件，SHA-256 见 `patch-files.sha256`）**：
  1. `tests/b043-audit.ts` — `732d7cfd05e0aaebb2473fef4299f212411f080750754d85398345ed34f443dd`
  2. `tests/b043-audit-semantics.ts` — `dc02a6fe46cdaeb9451ea1bc4cc12dcabc0b360f04fde62d7dcd5a5a2e3f31ef`
  3. `tests/b043-audit-semantics.test.ts` — `38ec6f4d00e9d912445d4cb5536ea2eaa240f43bb6beefba8ab200307f1abb36`
- **历史补丁原样保留（已核哈希未改）**：
  - `.evidence/B043-audit-3ca4333a/audit.patch`: `1d5e2ab0924422d16e34065ee072cacdd1d948c7422d14b28c7277b59345fa31`
  - `.evidence/B043-audit-3ca4333a/rev-1016010b/audit-inc-1016010b.patch`: `4fa2f97611ba69a7bc373b4245192e1d504b309107dccee79095fed749bf8ea4`
  - `.evidence/B043-audit-3ca4333a/rev-d8e58dcf/audit-inc-d8e58dcf.patch`: `6c27d43c6ba281d142b6446c0d7b7411f5275eae98afcdb37afdf44f25c18d54`

---

## 2. 先封存的独立业务预期（先写定再对照联合日志）

1. `prior-expectations.md` (`0571b146...`) / `prior-expectations.json` (`07d91982...`) — UTC `2026-12-22T03:02:36Z`（`prior-expectations.sha256`）：DENY3/DENY6/ASK6–ASK8、无问号明确求证 vs 声明/引号内请求词/软引导、组合副词+否定边界。
2. `prior-binding-expectations.md` (`68070213...`) — UTC `2026-12-22T03:03:07Z`（`prior-binding-expectations.sha256`）：依 `README.md` 第 500 行核实过期保留行/键/取消标记/会话绑定，与不可变绑定、交付删除条件和历史快照边界。
3. `prior-grant-and-form13-expectations.md` (`77de4c00...`) — UTC `2026-12-22T03:06:23Z`（`prior-grant-and-form13-expectations.sha256`）：受托回执撤权/再签/交付后撤权、同主体跨操作 `(actor, request_key)` 排斥、FORM13 连续时间限定+否定。
4. `prior-grant-client-expectations.md` (`41d6fb8b...`) — UTC `2026-12-22T03:09:52Z`（`prior-grant-client-expectations.sha256`）：独立客户端 V4 账本与历史授权代次单调边界（`baselineTaskEpoch <= grantEpoch <= currentTaskEpoch`）。

---

## 3. 根因与独立实现要点

1. **组合副词 + 否定谓词边界（`tests/b043-audit-semantics.ts`）**：
   - 以封闭类否定算子组合规则 `computeBareClaimPolicy` 替换原先的副词词表枚举：识别独立否定词、任意副词修饰+多字否定尾（`没有/尚未/还没有/仍未/不再/未曾/不是/并非/...`）以及单字 `不/没/未` 与后接谓词的衔接，从而自然覆盖 `迄今尚未`（DENY3）、`过去一直没有`（FORM13）及未见长链（`迄今为止尚未`/`截至目前仍未`/`从来都没有`/`过去三年一直还没有`/`迄今未`/`一直没`/`完全不`/`根本就不是`/`似乎不太`）。
   - 同时保留值引入完整命题（`VALUE_INTRO_NEG_RE`：如 `界面初始值为无`、`默认字段值为没有`、`审批状态记为未`、`记录字段为从来没有`（FORM14）、`状态显示为过去一直没有`），并对非值用法 `迄今为止尚未`、`因为从来没有`、`认为尚未`、`他为什么没有`、`是不是没有` 加前后断言防护；保留 `本轮覆盖南非`、`南非` 及所有引号/指代正例。
2. **引号外显式求证请求力度（`tests/b043-audit-semantics.ts`）**：
   - 将引导动词区分为显式核验请求动词（`VERIFICATION_REQUEST_VERBS`: `复核/核对/核实/核验/核查/查证/查一查/查查/查/确认`，置 `isRequest=true`）与礼貌/软引导（`SOFT_CHECK_VERBS`: `请问/看一看/看看`，不单独构成无问号求证）。
   - `parseFactOrRelease` 升级为 16 状态 `Uint16Array` 线性 `O(n)` DAG（8 基础状态 × 2 请求力度位），正确受理无问号的 `请核实「不是」属实`（DENY6）、`请核实这个功能有上线记录`（ASK6）、`请核实这句话有证据`（ASK7）、`请核实资料支持这句话`（ASK8），同时严格拒绝普通陈述（`「不是」属实`、`这个功能有上线记录`、`这句话有证据`、`资料支持这句话`）、引号内请求词（`「请核实支持离线使用」这句话属实。`）及软引导陈述（`请问，这句话属实。`、`看看，这句话属实。`）。
3. **待确认预览保留与会话绑定不可变（`tests/b043-audit.ts`）**：
   - 新增脱敏字段 `PreviewRecord.sessionBinding = fingerprint('preview-session', actor, request_key, session_digest)`（零原始 `session_digest`/令牌/键泄漏）。
   - 依 `README.md` 第 500 行（「五分钟后只关闭确认窗口，保留请求键、取消和会话绑定」），在 `verifyPreviewHistory` 中收紧：
     - 跨状态迁移时 `binding` 与 `sessionBinding`（若基线含该字段）必须严格不变；
     - `pending`/`generating`/`unknown` 仅在存在同 `(actor, keyHash)` 且 `inputHash` 与 `grantIdHash` 一致的已交付 `revise` 账目时允许消失；
     - `cancelled`/`superseded`/`failed`/`unchanged` 永不允许无故消失。
     - 兼容未含 `sessionBinding` 的 `2927fb20` 基线及更早无 `previewRecords` / schema-7 基线。
4. **受托回执授权关联（撤权 + 历史代次）与同主体跨操作键冲突（`tests/b043-audit.ts`）**：
   - `previewState` 将冲突检查从仅 `operation='revise'` 扩大为同 `(actor, request_key)` 的任意已提交 `receipts` 行，并在 `audit()` 补充检查 `receipts` 无重复 `(actor, request_key)` 且 `revision_jobs` 不与非 `revise` 回执冲突；保留不同主体合法同键与真实重放。
   - 保持 `edits[]` 结构体字段 100% 不变（直接兼容独立客户端构造的 V4 `success.jsonl`），在快照顶层新增脱敏字段 `taskEpochs: Record<string, number>` 与 `editGrants: { taskId, grantIdHash, grantEpoch }[]`。
   - `verifyEditGrants` 在 `audit(file, before)` 与 `delta(before, after, ...)` 均强制校验：相对基线新增的受托 `revise` 回执不得使用基线已撤权 `grantIdHash`，且必须满足 `baselineTaskEpoch <= grantEpoch <= currentTaskEpoch`（无 `taskEpochs` 的旧基线回退取 `before.grants` 中同任务最高 `epoch` 作下界），历史已提交回执的授权关联不可篡改；合法交付后的撤权（记入 `journal`）与合法交付后的切换助手（`epoch` 递增）均正常通过。

---

## 4. 红绿实测命令、退出码与证据位置

### 4.1 修前红例（未打补丁的 `2927fb20` 隔离副本）

| 场景 | 命令 / 脚本 | 退出码 | 症状 / 证据文件 |
| --- | --- | --- | --- |
| 语义 61 例 + 预览 6 植错 | `node rev-request-6/repro-request-6.ts rev-request-6/work` | `1` | 语义失败 `23/61`（DENY3/DENY6/ASK6–8/未见副词链），预览漏检 `4/6`（`drop-live-pending`、`mutate-live/superseded/cancelled-session`）；`logs/red-request-6.json` |
| 会话绑定与未确认删行探针 | `node .evidence/B043-joint-f4e0c81e/binding-probe.mjs` | `1` | `3/3` 失败（`drop-live`、`session-live`、`session-cancelled` 副本均错退 `0`）；`logs/red-binding-probe.log` |
| 受托撤权与跨操作键探针 | `node .evidence/B043-joint-f4e0c81e/grant-probe.mjs` | `1` | `2/2` 失败（`revoked`、`cross-operation` 副本均错退 `0`）；`logs/red-grant-probe.log` |
| 独立客户端 V4 + 旧代次探针（修完前两项后） | `node .evidence/B043-joint-f4e0c81e/grant-client.mjs` | `1` | `revoked` 检出、`cross-operation` 检出、`old-epoch` 漏检（`altered copy 0`）；`logs/red-grant-client-old-epoch.log` |
| `FORM14` 与 `认为尚未` 回归红例 | `node --test tests/b043-audit-semantics.test.ts` | `1` | 新增回归先检出 `NEG-NON-VALUE-RENWEI`（误放行）及 `FORM14-VALUE-CONGLAI-MEIYOU`（误拦） |

### 4.2 修后绿测 — 干净应用至 `2927fb20`（`mktemp -d` 隔离导出）

| 验证项 | 退出码 | 实测摘要 / 证据文件 |
| --- | --- | --- |
| `git apply --check audit-inc-2927fb20.patch` + `npx tsc --noEmit` | `0` / `0` | 干净应用并通过类型检查 |
| `node --test tests/b043-audit-semantics.test.ts tests/b043-confirm-upgrade.ts`（含 `GIT_DIR` 只读） | `0` | `9/9` 通过（含 10×8,000 字长输入总耗时 `17.2 ms`、真实父提交 `4a2460d3` 升级 3/3）；`logs/green-2927fb20-suites.log` |
| `repro-request-6.ts` | `0` | 语义 `61/61` 通过、预览植错 `6/6` 检出、过期保留与合法迁移全过；`logs/green-request-6.json` |
| `grant-client.mjs` | `0` | `3/3` 通过：`revoked` 原库 `0`/故障副本 `1`（line 376）、`old-epoch` 原库 `0`/故障副本 `1`（line 379）、`cross-operation` 原库 `0`/故障副本 `1`（line 176）；`logs/green-grant-client.log` |
| `grant-probe.mjs` | `0` | `2/2` 通过：`revoked` `0`/`1`（line 376）、`cross-operation` `0`/`1`（line 176）；`logs/green-grant-probe.log` |
| `binding-probe.mjs` | `0` | `3/3` 通过：`drop-live` `0`/`1`（line 280）、`session-live` `0`/`1`（line 276）、`session-cancelled` `0`/`1`（line 276）；`logs/green-binding-probe.log` |
| `marker-probe.mjs` | `0` | `2/2` 通过：`drop` `0`/`1`（line 292）、`flip` `0`/`1`（line 294）；`logs/green-marker-probe.log` |

### 4.3 第七树 `e9aba3f12aabb5c180dadff672cb25b2b07987db` 定向集成复验（`verify-e9aba3f1.ts` → `logs/verify-e9aba3f1.json`）

| 验证项 | 退出码 | 实测摘要 |
| --- | --- | --- |
| `git apply --check` / `git apply` / `npx tsc --noEmit` | `0` / `0` / `0` | 补丁在 `e9aba3f1` 干净应用并编译通过 |
| 6 套测试集（`b043-subject`、`b043-intent`、`b043-audit-semantics`、`b043-job-ledger`、`b043-recovery`、`b043-cancel`） | `0` | **`58/58` 通过，0 失败**（`b043-subject` http/cli/mcp 各 308 尝试、252 热冷重放，`audit exit 0`，`semantic deviations 0`） |
| 4 套联合探针（`grant-client`、`grant-probe`、`binding-probe`、`marker-probe`） | `0`（全 4 套） | 合计 `10/10` 全部正常原库 `0`、故障副本 `1`（行号与 `2927fb20` 一致） |
| 6 项目标语义分歧（DENY3/FORM13/DENY6/ASK6/ASK7/ASK8）三端（http/cli/mcp）选区 + http 整稿 + 热重放 + 独立 OS 进程冷开（`launch`） + 独立审计 CLI + 核账 + 篡改 | `0`（正例）/ `1`（篡改） | 24/24 次真实写入与重放通过，独立进程冷开一致，审计 CLI `0`、reconcile `0`、6/6 篡改副本全部退出 `1` |
| 交付后撤权 & 交付后切换助手真实 HTTP 正例 | `0` | `postRevokeReconcileExit: 0`，`postSwitchStandaloneExit: 0`，`postSwitchBaselineCheckExit: 0` |
| 保留父提交 `4a2460d3` schema-7 真实库 | `0` / `1` | 合法旧库 `legacy-parent-legal/site.sqlite` 退出 `0`（2 条复核），真实错账 `legacy-parent-faulty/site.sqlite` 退出 `1`（line 95） |

---

## 5. `e9aba3f1` 上新检出的两项产品侧最小反例（待合并核验，审计保持严格未迎合）

在 `verify-e9aba3f1.ts` 的 16 组反例探针中，14 组双侧一致通过，另检出 **2 组产品侧残余偏差**（均在 `logs/verify-e9aba3f1.json` 完整留存）：

1. **`UNSEEN-ADVERB-CHAIN`**（超过 2 词的连续时间/程度修饰+否定）：
   - 原句：`"过去三年一直还没有"`；问题：`"过去三年一直还没有上线吗？"`；资料：`"上线记录：过去三年一直还没有"`
   - `e9aba3f1` 产品实际返回：`reviewed / supported`
   - 独立审计判定：`uncertain / unverified` → 独立核账子进程退出 `1`（`B04.3 audit failed at line 95`）
2. **`TRAP-KANKAN-STMT`**（软引导动词 + 无问号无请求词陈述句）：
   - 原句：`"支持离线使用"`；问题：`"看看，这句话属实。"`；资料：`"验证通过：支持离线使用"`
   - `e9aba3f1` 产品实际返回：`reviewed / supported`
   - 独立审计判定：`uncertain / unverified`（`看看` 非显式核验请求动词，且句尾无问号/无疑问词）→ 独立核账子进程退出 `1`（`B04.3 audit failed at line 95`）

---

## 6. 核账入口可证明边界与历史兼容局限

| 入口 | 可独立证明的范围 | 不可仅靠该入口证明的边界 |
| --- | --- | --- |
| **单快照 `audit(db)`** | 数据库完整性、表结构、回执/正文/摘要/语义答案一致性、单快照内 `grantEpoch <= taskEpochs[taskId]`、无同主体重复 `(actor, request_key)`、无 `revision_previews`/`revision_jobs` 与已提交 `receipts` 跨操作键冲突、无脱敏泄漏。 | 无法断言单快照之前某行已被静默删除、某预览 `session_digest` 曾被改写、或某历史受托回执是在“撤权/切助手之前还是之后”交付（因此绝不按当前 `revoked=1` 或 `epoch < currentEpoch` 倒推否决历史回执）。 |
| **带基线 `audit(db, before)` / `delta(before, after, ...)`** | 除单快照全部项外，可证明：基线已有预览行未无交付消失、不可变 `binding`/`sessionBinding` 未改、不可逆终态（`cancelled`/`superseded`）按 `(actor, keyHash)` 保身份保状态、任务 `taskEpochs` 单调不降、相对基线新增受托回执未使用基线已撤权或过期代次授权、既有历史回执授权关联未被篡改。 | 若一次批处理期间同时“新签发授权 → 合法交付 → 又撤权”，仅凭首尾两快照无法判定窗口内部先后；单靠 `before` 也不能证明客户端实际收到哪些成功回执（需 `journal`）。 |
| **全量核账 `audit(db, before, journal)`** | 除上述全部项外，将独立客户端成功账 `journal`（含手算 `inputHash`/`bodyHash`/`keyHash` 与真实回执 ID）逐笔与库内新增 `reviews`/`edits` 及 `revoked` 精确对账，杜绝仅凭摘要替代原请求或漏记/错记交付。 | 旧库 schema-7 无 `revision_previews`/`revision_jobs` 表；`2927fb20` 等旧版基线快照无 `sessionBinding`/`editGrants`/`taskEpochs` 时：会话绑定不可变仅在基线含 `sessionBinding` 时校验，旧代次下界在无 `taskEpochs` 时回退取 `before.grants` 同任务最大 `epoch`（若基线内没有任何该任务更高代次授权记录，则只能依赖新版 `taskEpochs` 快照）。 |

---

## 7. 清理与停写确认

- 所有 `mktemp -d` 导出目录均在脚本 `finally` / `trap EXIT` 自动删除。
- `ps aux | grep -E "rev-request-6|b043-e9-verify|b041-gateway"` 结果：`ZERO_LINGERING_PROCS`。
- 主目录 `git status` / `git diff` 未被本成员修改；历史补丁与证据目录未改动。
- 已停止写入，等待主集成成员合并与后续全测。
