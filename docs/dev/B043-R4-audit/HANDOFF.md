# B04.3 第四轮独立核账组交接报告（R3-04a–d、OBS-05、R3-03 P1）

- **任务与派工**：`task-redacted` / `ctx-redacted` / worker `orca_session_id:ref-redacted`（单兵执行，无子代理或新增写入者）
- **配置模型与推理档依据**：`Configured model=gemini-4-neon effort=xhigh`（本机终端无供应商后台推理档查询接口，按派工实配置如实报告）
- **唯一工程根路径**：`../../..`（仅在 `/tmp` 精确树隔离导出中修改与验证；主仓、索引、治理、产品代码、`b042-audit.ts`、`b03-audit.ts`、既有证据及 QA 目录均未触碰）
- **授权修改范围（仅两文件）**：`tests/b043-audit.ts`、`tests/b043-audit-semantics.test.ts`（`tests/b043-audit.ts` 保持零 `src/`/`packages/` 产品导入，零自建语义/词表/正则判断器）

---

## 1. 治理、查重与裁定文件核验

| 文件 | SHA-256 / 核验结论 |
| --- | --- |
| `AGENTS.md` | `5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d`（已核读，未改） |
| `team/当前任务.md` | 已核读查重记录：独立事实核账仅校验确定性结构、引用、授权、版本与账本，自然语言与生成由用户本地 Agent CLI 完成，零重复语义判断器 |
| `B04.3-R3-联合复审与第四轮退修.md`（`msg-redacted`） | `cd4b0fb0c39e530506919eab15e644cbd31b0893bb4c392a20df0faf01016c7a`（精确一致） |
| `B04.3-R4-改写失效与重新预览.md`（`msg-redacted`） | `d25c0e81f1f8e74ce8626796b3cd50d7a33a55b9c629cd2c34aac7a883a98345`（精确一致） |
| 父版 `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | 树 `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`（`139 × 100644 blob`） |
| 首棵产品树 `1aab773fb77e151b13792de19f854ae7b012d161` | `17-product/manifest` SHA-256 `ec93b3a32b3b96854233efc35d6dc3f11bd7b408d345dc133d83dc991f142ee1`（140 行与 `git ls-tree -r` 逐字一致） |
| 合并树 `8515b97a22e1f3f73375b0e03ee266de80c7c80f` | `21-combined/manifest` SHA-256 `ed27410c04a69bbc212be65e3c07bccefa3bdab8b2c64e444424041d95f6f993`（与 `git ls-tree -r` 逐字一致） |
| 最新预合并树 `3cac285f7fe2e33d94073a510fdae52ea6aadc7f` | `40-renew/increment.patch` SHA-256 `444bea3390c7bc7457a0aee294edcf14c2c2650b36b6ea56ef7345ce4a074912`；`40-renew/manifest` SHA-256 `b4187ae006bf2fecab1d3a0f47ef362638c16ae058bfda826fdc75fdaf2f2061`（与 `git ls-tree -r` 逐字一致） |

---

## 2. 唯一增量补丁与精确哈希

- **唯一补丁路径**：b043-audit-r4.patch（本地附件）
- **补丁统计**：`2 files changed, 1273 insertions(+), 88 deletions(-)`（仅 `tests/b043-audit.ts`、`tests/b043-audit-semantics.test.ts`）
- **补丁适用性**：经 `git apply --check`、`git apply` 与 `cmp -s` 逐字节核实，可干净应用于全部四棵精确树且产出逐字节一致：
  - `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`（`bb0c52de` 父版）
  - `1aab773fb77e151b13792de19f854ae7b012d161`（`17-product`）
  - `8515b97a22e1f3f73375b0e03ee266de80c7c80f`（`21-combined`）
  - `3cac285f7fe2e33d94073a510fdae52ea6aadc7f`（`40-renew`）

| 制品 | Git Blob / 路径 | SHA-256 |
| --- | --- | --- |
| 输入 `tests/b043-audit.ts`（四树一致） | `c0007b6c107be974e53814a99dfb6d992ed0a45c` | `235694718bc8525118cee6ab7a71df97b807e23360fa4bdd903c8640ad7b316d` |
| 输入 `tests/b043-audit-semantics.test.ts`（四树一致） | `a98968a04f8d2eda6652fb30744353676715ab18` | `50fca720412af2f4e0046b88bb663ce188d318a25e71377206889cced70ebef1` |
| 补后 `tests/b043-audit.ts` | 补丁应用产物 | `8ba3931a2498f39372ffe263dc72486ade51f9c6e7fab55e6f078bf850ddcc53` |
| 补后 `tests/b043-audit-semantics.test.ts` | 补丁应用产物 | `ef8e0c37d2eb62928a60ba97bd9648dcc07eef8f3b3a1f2e9fc2b1127b16a867` |
| 唯一增量补丁 | `.evidence/B043-R4-audit/b043-audit-r4.patch` | `2c9e209fb944ffd1ddfd814801c8c996f3004842de4c842af0cda47a931ae021` |

哈希清单见 deliverables.sha256（本地附件）。

---

## 3. 封存原版首败 vs 补后实测对照（按树分列）

### 3.1 R3-04a–d 与 OBS-05（真服务器 `pnpm site:init` + `pnpm start` + 禁网 `sandbox-exec` 进程替身）

- **原版 `bb0c52de`/`d8bdefbe` 首败封存**（未改原件）：repro-r4-first-failure.mjs（本地附件）、first-failure-repro.log（本地附件）、first-failure-repro.json（本地附件）（SHA-256 `6b26beda0460191c3e5d616212e236ad606c41d79edf78cfcdcbec9f12164e99`）、repro-f03-reviews-lines.log（本地附件）
- **补后实测**（verify-r4-post-fix.mjs（本地附件））：
  - `d8bdefbe` + 补丁：post-fix-d8bdefbe.log（本地附件） / `.json`（SHA-256 `15691a0622da4a5a1af1bf4e4f2228b2df02742df5069abe43382c9cd87d5628`）
  - `3cac285f` + 补丁：post-fix-3cac285f.log（本地附件） / `.json`（SHA-256 `5fde82ca721af4e2824c6b005f6b68f5f1d740f7992a8792de0b9c117c611130`）

| 编号与场景 | 原版 `bb0c52de` 实测（单库 / 基线 / 严格增量 / 账本） | 补后 `d8bdefbe` & `3cac285f`（CLI 与 API 100% 一致） |
| --- | --- | --- |
| `R3-04-CTRL-clean` 正常全链路 | `0 / 0 / 0 / -` | `0 / 0 / 0 / -` |
| `R3-04a-1` `save` 篡改 `messages.text` | **漏放 `0`** / `1` / `1` | **`1 (audit_conflict)`** / `1` / `1` |
| `R3-04a-2` `organize` 删 `agent_calls` 伪造 `saveDigest`（`msgText≠body`） | **漏放 `0`** / `1` / `1` | **`1 (audit_conflict)`** / `1` / `1` |
| `R3-04a-3` `organize` 删调用并同步改写 `msgText=body` 与 `saveDigest`（单快照边界） | `0` / `1 (audit_conflict)` / `1` | `0`（单快照不可区分边界） / **`1 (audit_conflict)`**（`--history-only` 与 API 一致） / `1` |
| `R3-04a-4` `save` 非本人 `actor='writer', grant_id=NULL` | **漏放 `0`** / `1` / `1` | **`1 (audit_conflict)`** / `1` / `1` |
| `R3-04b-1/2/3` 复核 `agent_calls.epoch=999` 或与 `approvals.epoch` 不符 | **3/3 漏放 `0`** / `1` / `1` | **3/3 `1 (audit_conflict)`** / `1` / `1` |
| `R3-04c-1/2/3/4` `shorten` 更长/等长、`continue` 未变/纯空白 | **4/4 漏放 `0`** / `1` / `1` | **4/4 `1 (audit_conflict)`** / `1` / `1` |
| `R3-04d-1..5` 定稿版本漂移(`F-01`/`MV-07a`)、代次跳号、非本人空委托、摘要错、回复错 | **5/5 漏放 `0`** / `1` / `1` | **5/5 `1 (audit_conflict)`** / `1` / `1` |
| `OBS-05-F02` 基线后合法 `message.move`（含移出再移回） | `0` / **误报 `1`**(`messages`) / `1` / `1` | 单库 `0` / `--history-only` **`0`** / 严格增量 `1` / 未见证账本 `1` / 显式见证账本 **`0`** |
| `OBS-05-F03` 基线后复核→合法 `assistant.switch`→复核（含原无 `assistants` 行任务） | `0` / **误报 `1`**(`assistants`, `L166`, `L198`) / `1` / `1` | 单库 `0` / `--history-only` **`0`** / 严格增量 `1` / 未见证账本 `1` / 零新许可本人切换显式见证 **`0`**（新增 6 条未见证 `approvals` 的受托分支仍严格拒 `1`） |
| `OBS-05-NEG-1` 同代静默篡改 `assistants.helper` | `0` / `1` / `1` | 单库 **`1`** / `--history-only` **`1`** / 严格增量 **`1`** |
| `OBS-05-NEG-2` 合法改归同时篡改基线笔记正文 | `1` / `1` / `1` | 单库 **`1`** / `--history-only` **`1`** / 严格增量 **`1`** |

### 3.2 R3-03 P1（`expires = 9007199254740989`）与旧格式识别边界（真 `1aab773f` 服务器）

- **脚本**：repro-1aab773f-p1.mjs（本地附件）（`1aab773f` 真实 `pnpm site:init` + `pnpm start` + 可控门禁禁网进程替身 + `SIGTERM` 冷重启）
- **原树未修改核账封存**：unmodified-1aab773f-p1.log（本地附件） / `.json`（SHA-256 `0efb2bb8f456434e9b628213f476c7d782cdbb8e8232a8c5a64b4116c61afa58`）
- **补后核账实测**：patched-1aab773f-p1.log（本地附件） / `.json`（SHA-256 `446b18a6bd948cf9c9c8ed3b3e5fae610baa33167335d541340bddc354d4ac61`）

| 场景 | `1aab773f` 实产库与 HTTP 事实（含冷重启） | 未改原版 `b043-audit.ts` | 补后 `b043-audit.ts`（CLI/API 一致） |
| --- | --- | --- | --- |
| 在途停用 / 本人就绪停用 / 受托已批就绪停用 / 取代后 B 停用 | `revision_previews.expires=9007199254740989`、`value_digest=NULL`、`mode=rewrite`、`job=failed/NULL`、`call=cancelled/NULL`、`agent_approvals.expires` 原时间戳未改；复开后确认仍 `503 disconnected`，`revision.status` 为 `409 stale` | `0`，**全部误归 `cancelKind: "legacy"`** | **`0`，精确识别 `cancelKind: "consent_revoked"`**，基线 `--history-only` 通过 |
| 先主动取消后停用 / 先本人拒绝后停用 / 先取代后停用 / 先交付后停用 | 依次保留 `expires=9007199254740991`（`422 clarify`/`cancelled`）、`9007199254740991 + decision=denied`、负时间戳（`409 stale`）、已交付零预览（`200 completed` 原回执重放），冷重启一致 | `0`（`post_preview` / `superseded`） | **`0`**（`post_preview` / `superseded` 不倒推历史） |
| `ADV-1` 未知高位标记 `9007199254740988`（`MAX-3`） | 伪造哨兵段未知值 | **漏放 `0`（误归 `"legacy"`）** | **`1 (audit_conflict)`**（禁止默许为旧记录） |
| `ADV-2` `MAX-2` 写到 `mode='replace'` | 路径越界 | **漏放 `0`** | **`1 (audit_conflict)`** |
| `ADV-3` `MAX-2` 写到活动 `pending`（`value_digest≠NULL`） | 已撤回哨兵伪装未过期期限 | **漏放 `0`** | **`1 (audit_conflict)`** |
| `ADV-4` `MAX-2` 覆盖本人拒绝（`decision='denied'`） | 篡改先提交拒绝事实 | **漏放 `0`** | **`1 (audit_conflict)`** |
| `ADV-5a/b` 基线后双向翻转 `post_preview <-> consent_revoked` | 篡改首次终止原因 | `1`（旧版把 `MAX-2` 误作 `legacy`） | **`1 (audit_conflict)`**（精确对比 `post_preview` vs `consent_revoked`） |
| `ADV-6` `MAX-2` 污染 `agent_approvals.expires` | 破坏真实期限边界 | **漏放 `0`** | **`1 (audit_conflict)`** |
| `ADV-7` `MAX-2` 伴随 `agent_calls.state='ready'` | 仅凭标记跳过同笔调用核对 | **漏放 `0`** | **`1 (audit_conflict)`** |
| `ADV-8` `MAX-2` 与已交付回执并存 | 交付与作废并存 | `1` | **`1 (audit_conflict)`** |

### 3.3 全量回归套件（`3cac285f` 干净导出 + 补丁）

- 命令：`npx tsc --noEmit && node --test tests/b043-audit-semantics.test.ts tests/b043-audit-r2.test.ts tests/b043-extra-audit.test.ts tests/b043-extra.test.ts tests/b043-recovery.test.ts tests/b043-success.test.ts tests/b043-job-ledger.test.ts tests/b043-questions-r2.test.ts tests/b043-evidence.test.ts tests/network-supersede.test.ts tests/network-approval.test.ts tests/network-renew.test.ts`
- 结果：**`npx tsc --noEmit` 退出 0**，**12 套共 357/357 用例全绿（0 失败）**，其中 `tests/b043-audit-semantics.test.ts` 23/23 通过（含新增 R3-04a–d、OBS-05 四模式+非连续 rowid 边界、R3-03 P1 与 `MAX-3` 哨兵带拒受三套单测）。日志见 final-3cac285f-suites.log（本地附件）。

---

## 4. 四模式 CLI/API 契约与可证边界

1. **单库模式**：`node tests/b043-audit.ts <site.sqlite>` ↔ `audit(file)`
2. **仅历史基线模式**：`node tests/b043-audit.ts <site.sqlite> <before.json> --history-only` ↔ `audit(file, before, { checkDelta: false })`（校验不可变历史前缀、基于已验证 `baselineReceiptCutoffRowid`/`baselineProgressCutoffRowid` 内存还原 `messages` 与 `assistants` 基线前缀、合法改归与切换、状态单调性；与 `success.jsonl` 互斥，误用报 `witness_invalid`）
3. **默认严格增量模式**：`node tests/b043-audit.ts <site.sqlite> <before.json>` ↔ `audit(file, before, { checkDelta: true })`（默认闭世界：`moved=0, switched=0`，任何未见证改归、换助手或新增许可均报 `audit_conflict`，零放宽）
4. **独立客户端账本模式**：`node tests/b043-audit.ts <site.sqlite> <before.json> <success.jsonl>` ↔ `audit(file, before, { journal })`（保留严格 `grantIdHash` 与 `--legacy-journal`；新增可选显式客户端见证行 `{"moved":receiptId,"messageId":msgId,"fromTaskId":from,"targetTaskId":to}` 与 `{"switched":taskId,"helper":helper,"epoch":epoch}`，未见证仍严格拒收）

**明确可证边界（不夸大证明力）**：
- **原样保存 vs 助手整理**：单库下若将本人 `organize` 同时删 `agent_calls` 且把 `messages.text` 改为正文、`request_digest` 改为 `saveDigest`，单快照无法与原生 `save` 区分；带基线即报 `audit_conflict`。
- **同窗口多次 `assistant.switch`**：若单次基线窗口内同一任务发生 `>=2` 次切换且无中间快照或 `switched` 见证，仅终态可证 `minEpoch <= epoch <= currentEpoch` 以及起止两端 `beforeHelper`/`currentHelper`，不能独自证明中间代次归属哪位助手。
- **历史 `MAX`（`9007199254740991`）**：对照主集成 `logs/20-terminal-pair.log`，父版 `bb0c52de` 下“先取消再停用”与“仅停用”22 表逐字一致；新核账保持历史 `MAX` 为关闭态 `post_preview`，绝不倒推或回填，同时对 `> 8_640_000_000_300_000`（JS 日期上界加 5 分钟）的哨兵段严格只认 `MAX-2`/`MAX-1`/`MAX` 三枚举，拒绝任何未知标记（如 `MAX-3`）落入 `legacy`。
- **P1 停用与在途热换断开**：因在途进程失效可不递增 `agent_consent.generation`，单库核验不强求 `call.generation < consent.generation`，仅校验 `mode=rewrite`、`value_digest IS NULL`、同笔 `revision_jobs`（`failed`, `replacement=NULL`, `model`）、同笔 `agent_calls`（`cancelled`, 零回执/提案/期限）、零交付、非历史作业及不得覆盖 `agent_approvals.decision='denied'`。

---

## 5. 编号对照（QA 栏留空）与中止任务分列

| 编号 / 项目 | 本组证据（均限 `b043-audit` 两文件范围，禁网替身） | QA 栏 |
| --- | --- | --- |
| X05 / X10 / X11 / X12 / X14 / X18 / X19 | 保留原 `tests/b043-audit-semantics.test.ts` 1–20 项全绿；新增 R3-04a–d（Test 21）、OBS-05（Test 22）、R3-03 P1（Test 23）全绿 | |
| Y01–Y13 | Y11（`agent_calls.expires` 原期限与 `-1` 取代不受 P1 污染）、Y12（`P1->P2` 重签及取消/取代）、`agent_approvals` 18 元组重签隔离、会话注销留行均在 `final-3cac285f-suites.log` 357/357 全绿 | |
| R3-04a / b / c / d | `first-failure-repro.json` 15/15 漏放封存 → `post-fix-{d8bdefbe,3cac285f}.json` 15/15 转 `audit_conflict` + 边界分列 | |
| OBS-05（F-02 / F-03） | `first-failure-repro.json` + `repro-f03-reviews-lines.log` 误报封存 → `post-fix-{d8bdefbe,3cac285f}.json` 四模式全过、严格增量未放宽、反例全拒 | |
| R3-03 P1 | `unmodified-1aab773f-p1.json` 6/8 漏放与误归 `legacy` 封存 → `patched-1aab773f-p1.json` 真实 P1 精确识别 `consent_revoked` + 9/9 反例全拒 | |

- **已中止任务单列（未重启、未代作、未以静态/QA 替代）**：
  - `N9 Spec` 审查：按原停止指令未重启。
  - 平台中止的材料读取任务及分代核账成员 `ctx-redacted`（`b042-audit.ts` / `b03-audit.ts`）：不在本组授权两文件范围内，未触碰、未代跑、未补写原版首败。
- **未测缺口**：未运行浏览器双屏用例、真实外网 Claude 认证/模型推理、正式并发压测及 QA 盲题；正式合并后整库复验由 QA 独立完成。

---

## 6. 清理与停写确认

- 全部隔离临时目录（`$TMPDIR/b043-r4-*`）已使用 `chmod -R u+w && rm -r` 彻底清理（核验零残留）。
- 全部本轮测试 `pnpm start` 进程已优雅 `SIGTERM` 停止且端口释放（`ps` 核验零 `b043-r4`/`offline-claude-double` 进程）。
- 主仓 `HEAD` 保持 `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15`，`git diff -- tests/b043-audit.ts tests/b043-audit-semantics.test.ts` 为 0 字节；现已停写。
