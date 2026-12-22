# B04.3 第 2/2 轮最终独立复验 · 独立只读核账复核报告（r2-rev5）

- **角色**：B04.3 第 2/2 轮最终复验只读核账复核员 #5（`r2-rev5-ledger-audit`）
- **模型配置**：`gemini-4-neon` / 推理档 `xhigh`（单体独立执行，未派子成员）
- **被核验提交**：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（树 `e42064823bed7320c9fa00ab7105dd4b01d44757`，唯一父版 `ffe7a5fc396f72448320d87beb44b765c08ce346`）
- **随机种子**：`2026122246`
- **执行环境**：macOS（Mac mini），Node `v24.23.0`，系统 `sqlite3 3.51.0`，已先执行 `source $BOTCAMP_ENV`
- **核账时间**：`2026-12-21T21:35:04.390Z` ~ `2026-12-21T21:35:21.215Z`（耗时 `16,824 ms`）
- **总体裁决**：**PASS（全部 5 大项独立核账 0 偏差、0 误差、0 篡改、0 泄露、退出码 0）**

## 0. 约束遵守与输入核对

- 遵循 `AGENTS.md`、`team/QA.md`、`team/当前任务.md`、`team/并发压测验收.md`、`BotCamp-施工与技能约定.md`、`QA-交验执行约定.md` 及原始需求 `F52.md`、`S17-只复核，不改稿.md`、原表第 83 行与示意图 `52-01` / `52-02`。
- 全程**零写入**任何产品代码、源项目 `../../../..`、前两轮目录、压测隔离库 `site-qa-b043-r2-loadtest/site.sqlite` 与账本文件；未启动任何服务器或发压；未导入任何产品源码或 `tests/b043-audit.ts`。
- 产出严格写入 `../../b04-3-4a2460d3-r2-macmini/r2-rev5-evidence/`：
  1. 独立只读脚本：`r2-rev5-evidence/scripts/r2-independent-ledger-reconcile.ts`
  2. 结构化汇总：`r2-rev5-evidence/r2-rev5-summary.json`
  3. 本复核报告：`r2-rev5-evidence/r2-rev5-report.md`

---

## 1. 数据库 WAL 与物理完整性只读实查

对停压冷开后的隔离数据库 `../../b04-3-4a2460d3-r2-macmini/site-qa-b043-r2-loadtest/site.sqlite` 分别使用 Node 24 `DatabaseSync(..., { readOnly: true })` 与系统 `sqlite3 -readonly` 交叉核查：

| 核查项 | Node 24 `DatabaseSync(readOnly: true)` | 系统 `sqlite3 -readonly` | 期望值 | 结论 |
| --- | --- | --- | --- | --- |
| 退出码 / 报错 | 正常返回 | exit `0`（stderr 空） | `0` | PASS |
| `PRAGMA journal_mode` | `wal` | `wal` | `wal` | PASS |
| `PRAGMA user_version` | `7` | `7` | `7` | PASS |
| `PRAGMA integrity_check` | `ok` | `ok` | `ok` | PASS |
| `PRAGMA foreign_key_check` | `0` 条违规 | `0` 条违规 | `0` | PASS |
| 业务表数量与集合 | 精确 `16` 张 | 精确 `16` 张 | 精确 16 表 | PASS |

16 张业务表逐一匹配：`approvals`、`assistants`、`draft_actions`、`files`、`grants`、`identities`、`messages`、`progress`、`receipts`、`reviews`、`revision_jobs`、`revisions`、`sessions`、`site`、`tasks`、`versions`。

---

## 2. 全量流式交叉核对客户端复核账本（`client-unique-ledger.jsonl`）vs SQLite

### 2.1 唯一性与句式覆盖统计（全量 147,697 行）

全量流式解析 `client-unique-ledger.jsonl`（113,267,263 字节，147,697 行）：

- **唯一性检查**：
  - `duplicateReviewIds = 0`
  - `duplicateReceiptIds = 0`
  - `duplicateActorRequestKeys = 0`（按 `(actor, requestKey)` 去重）
  - `duplicateMessageIds = 0`、`duplicateReplyIds = 0`
  - `ledgerExpectedVsActualMismatches = 0`
- **覆盖的句式与原句形态（全部 10 类要求全覆盖）**：

| 句式 / 原句类别 | 账本命中行数 | 说明 |
| --- | ---: | --- |
| 嵌套引号原句 `点击「离线模式」开关。` | 37,059 | 4 类原句之一 |
| 含“上线”原句 `预约功能已经上线。` | 36,837 | 4 类原句之一（需上线记录核实） |
| 含“发送/字数”原句 `确认发送前核对字数。` | 37,001 | 4 类原句之一 |
| 多行原句 `离线播放免流量。\n支持自动缓存。` | 36,800 | 4 类原句之一（4 类原句合计 147,697） |
| 引号内空白 `「 ... 」属实吗？` | 18,436 | 4 种原句均覆盖（4,546 / 4,584 / 4,630 / 4,676） |
| 称呼加逗号（`请问主助手，...` / `请 Codex 查一下，...`） | 36,871 | `18,436 + 18,435`（若含 `请核实一下，...` 礼貌前缀加逗号 18,435，共 55,306） |
| 前缀后无引号原句 `请核实一下，<原句>属实吗？` | 18,435 | 4 种原句均覆盖（4,603 / 4,590 / 4,612 / 4,630） |
| `这句「...」属实吗？` | 18,435 | 含嵌套引号与多行原句（4,490 / 4,670 / 4,652 / 4,623） |
| `这句话靠谱吗？` | 18,435 | 含 `靠谱吗` 问法 |
| `这个功能上线了没有？` | 18,435 | 含 `上线了没有` 问法 |

其余常规问法：`这个功能上线了吗？`（18,539）、`这句话属实吗？`（账本 111 + 压前基线 260 = 库内 371）。全账本共 18 种不重复问句、4 种不重复 focus。

### 2.2 分阶段 / 分通道 / 分主体 / 分结论独立聚合及与压测报告比对（0 偏差）

`warmup` 单独列出，**未混入** 4 个正式压力档位：

| 阶段（`stage`） | 通道细分（`channel`） | 账本行数 | `supported` | `unverified` | `contradicted` | `conflict` | 与 `qa-b043-r2-loadtest-report.json` 比对 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| **`warmup`（独立预热，不计入 4 档）** | `http` | **5,591** | 1,398 | 2,097 | 1,398 | 698 | 独立预热池，未混入 4 档 |
| **`c50`（正式档 1）** | `http` (23,241) + `http-delegated` (200) | **23,441** | 5,860 | 8,765 | 5,860 | 2,956 | **0 偏差**（报告 `new_review.ok=23,441`） |
| **`c200`（正式档 2）** | `http` | **21,017** | 5,255 | 7,881 | 5,254 | 2,627 | **0 偏差**（报告 `new_review.ok=21,017`） |
| **`c500`（正式档 3 · HTTP 主压）** | `http` | **19,434** | 4,859 | 7,288 | 4,858 | 2,429 | **0 偏差**（报告 `new_review.ok=19,434`） |
| `c500`（高压 CLI 穿插） | `cli` (1) + `cli-delegated` (4) | **5** | 4 | 1 | 0 | 0 | 与 `crossChannelInterleave[0]` 4 任务完全吻合 |
| **`c1000`（正式档 4 · HTTP 峰值）** | `http` | **78,199** | 19,550 | 29,324 | 19,550 | 9,775 | **0 偏差**（报告 `new_review.ok=78,199`） |
| `c1000`（高压 CLI 穿插） | `cli` (1) + `cli-delegated` (4) | **5** | 4 | 1 | 0 | 0 | 与 `crossChannelInterleave[1]` 4 任务完全吻合 |
| `burst`（双进程突发） | `dual-proc` | **4** | 3 | 1 | 0 | 0 | 与 `dualProcessBurst` 同键 ID/回执完全吻合 |
| `post-load`（停压恢复） | `http` | **1** | 0 | 1 | 0 | 0 | 与 `recovery` 恢复池任务完全吻合 |
| **账本总计（新提交复核）** | 全通道合计 | **147,697** | **36,933** | **55,359** | **36,920** | **18,485** | **与报告 `newReviewsCommitted=147,697` 0 偏差** |
| 压前基线复核（`b043-audit-before.json`） | 基线种子 | **260** | 260 | 0 | 0 | 0 | 全字段未篡改 |
| **SQLite `reviews` 库内总计** | 基线 + 压测 | **147,957** | **37,193** | **55,359** | **36,920** | **18,485** | 100% 守恒 |

- **按通道汇总（147,697 笔）**：`http` = `147,483`、`http-delegated` = `200`、`cli` = `2`、`cli-delegated` = `8`、`dual-proc` = `4`。
- **按主体汇总（147,697 笔）**：`a` = `73,770`、`b` = `73,719`、`writer` = `208`（精确对应 200 笔预授权委托 + 8 笔 `c500`/`c1000` CLI 穿插委托）。
- **报告逐项比对结果**：`reportCrossCheck.zeroDeviation = true`，`diffs = []`（0 偏差）。

### 2.3 SQLite 全字段逐笔核对与完全独立结论重算

- **SQLite `reviews` + `receipts` + `messages` + `versions` + `files` + `grants` 全字段逐笔比对**：
  - `dbTotalReviews = 147,957`（基线匹配 `260/260`，压测账本匹配 `147,697/147,697`）
  - `missing = 0`、`extra = 0`、`fieldMismatch = 0`
  - `baselineReviewsMissing = 0`、`baselineReviewFieldMismatches = 0`
  - `orphanReceipt = 0`、`orphanMessage = 0`（含全表反连接验证：`receipts(operation='review') = 147,957`、`messages(kind='review') = 147,957`、`messages(kind='review_reply') = 147,957`）
  - `reviewReceiptWithVersion = 0`
  - `scopeValidationErrors = 0`（逐笔以 `versions.body` 复核选区起止字节与原文片段、整稿正文 SHA-256 与原句包含关系）
  - `digestValidationErrors = 0`（逐笔独立重算 `request_digest` 100% 吻合）
  - `authorityValidationErrors = 0`、`materialValidationErrors = 0`、`answerKeywordErrors = 0`
- **完全独立结论重算（零产品代码导入、零 `b043-audit.ts` 导入）**：
  - 先对独立评估器 `computeIndependentOutcome` 执行 14 项边界自检（覆盖“仅功能说明不证明上线”“仅验证通过不证明上线问句/含上线原句”“嵌套引号”“多行原句”“主语不符”“子串不匹配”“主观问句”），**14/14 通过**。
  - 直接从 SQLite `messages`（`kind='note'`）读取全部授权依据原文，按原始需求规则逐笔独立重算全库 **147,957** 笔复核（压前 260 + 压测 147,697）：
    - `independentOutcomeMismatchesBaseline = 0`（0 / 260）
    - `independentOutcomeMismatchesLoadtest = 0`（0 / 147,697）
    - **`independentOutcomeMismatchesTotal = 0`（0 / 147,957）**

---

## 3. 显式授权改稿、纯复核零漂移、历史字节、定稿与 16 表守恒

### 3.1 显式授权改稿账本（`client-edits-ledger.jsonl` vs SQLite）

- 11 笔显式改稿记录（`c500`: 5 笔，`c1000`: 5 笔，`burst`: 1 笔）全部落在 `explicitEditPool`（`tasks.rowid` 241–260），11 个唯一任务、11 个唯一 `newVersionId`、11 个唯一 `receiptId`、11 个唯一 `(actor, requestKey)`。
- 与 SQLite `versions` / `files` / `revisions` / `receipts` / `messages` / `progress` 严格 1-to-1 吻合：
  - `missingEdits = 0`、`extraEdits = 0`、`editFieldMismatches = 0`、`editProgressMismatches = 0`、`editOutsideExplicitPool = 0`
  - 正文字节 SHA-256 逐笔比对：**`editShaMismatches = 0`（11/11 精确一致）**
  - 全部 11 笔改稿均为 V3 → V4，`engine='direct'`、`call_id IS NULL`、`grant_id IS NULL`，且改稿前后切片及 `request_digest` 100% 吻合。

### 3.2 纯复核不增版、960 历史版本字节不变、320 定稿与全部复核指向 V3

- **300 个非 `explicit_edit` 任务**：全部严格 3 个版本 `[1, 2, 3]`，最新 `progress` 均指向 V3，**`pureReviewVersionDrift = 0`**、`latestProgressMismatchNonEdit = 0`。（另 20 个 `explicitEditPool` 任务中 11 个已改稿为 `[1, 2, 3, 4]`、9 个未改稿为 `[1, 2, 3]`，总版本 `309*3 + 11*4 = 971`。）
- **960 个压前历史版本字节完整性**：对照 `b043-audit-before.json` 的 960 项 `versions` 记录逐条读取 `CAST(body AS BLOB)` 复算 SHA-256 及文件名/备注哈希与全部元数据：**`historicalByteMismatches = 0`**、`historicalMetadataMismatches = 0`。
- **320 条个人定稿**：`draft_actions WHERE generation IS NOT NULL` 共 320 条（每任务 1 条），100% 指向 V3（**`finalsNotV3 = 0`**），其中 11 个已产生 V4 的显式改稿任务定稿仍牢牢指向 V3（`editedTasksFinalsStillV3 = 11`），与压前基线 `before.finals` 差异为 **0**。
- **全部 147,957 笔复核版本绑定**：100% 指向 V3（**`reviewsNotPointingToV3 = 0`**）。

### 3.3 全部 16 张业务表增减行守恒与前缀/全表 SHA-256 校验

| 表名 | 压前行数 | 压后行数 | 实际增量 | 期望增量 | 增量守恒 | 压前前缀/全表哈希校验 | 说明 |
| --- | ---: | ---: | ---: | ---: | :---: | :---: | --- |
| `approvals` | 2,670 | 2,678 | +8 | +8 | PASS | PASS | 新增 8 条已批准审批（对应 8 笔高压跨通道委托复核） |
| `assistants` | 0 | 0 | 0 | 0 | PASS | PASS | 全表零变更 |
| `draft_actions` | 320 | 320 | 0 | 0 | PASS | PASS | 全表哈希不变，320 定稿全指 V3 |
| `files` | 960 | 971 | +11 | +11 | PASS | PASS | 11 笔显式改稿新文件；前 960 行哈希不变 |
| `grants` | 2,670 | 2,678 | +8 | +8 | PASS | PASS | 8 条高压跨通道 `review` 授权新增 + 同 8 任务基线 `review_source` 授权按预期撤销（`revoked: 0->1`）；其余 2,662 行零变异 |
| `identities` | 5 | 5 | 0 | 0 | PASS | PASS | 全表哈希不变 |
| `messages` | 4,040 | 299,456 | +295,416 | +295,416 | PASS | PASS | `2 * (147,697 + 11) = 295,416`；前 4,040 行哈希不变 |
| `progress` | 2,880 | 2,891 | +11 | +11 | PASS | PASS | 11 笔显式改稿进度；前 2,880 行哈希不变 |
| `receipts` | 3,460 | 151,168 | +147,708 | +147,708 | PASS | PASS | `147,697 + 11 = 147,708`；前 3,460 行哈希不变 |
| `reviews` | 260 | 147,957 | +147,697 | +147,697 | PASS | PASS | 147,697 笔新复核；前 260 行哈希不变 |
| `revision_jobs` | 0 | 0 | 0 | 0 | PASS | PASS | 全表零变更 |
| `revisions` | 0 | 11 | +11 | +11 | PASS | PASS | 11 笔显式直改记录 |
| `sessions` | 0 | 0 | 0 | 0 | PASS | PASS | 全表零变更 |
| `site` | 1 | 1 | 0 | 0 | PASS | PASS | 全表哈希不变 |
| `tasks` | 320 | 320 | 0 | 0 | PASS | PASS | 全表哈希不变 |
| `versions` | 960 | 971 | +11 | +11 | PASS | PASS | 11 笔显式改稿 V4；前 960 行哈希不变 |

**结论**：`tableConservationAllPassed = true`（16/16 表严格守恒，压前记录零篡改）。

---

## 4. 独立复跑只读 `tests/b043-audit.ts`

- **工作目录**：显式 `cwd=../../b04-3-4a2460d3-r2-macmini/repo`
- **命令**：`node tests/b043-audit.ts ../../b04-3-4a2460d3-r2-macmini/site-qa-b043-r2-loadtest/site.sqlite`（流式收集完整 stdout，避免小缓冲区截断）
- **实测结果**：
  - 退出码：**`0`**（stderr 为空）
  - 耗时：`7,476 ms`
  - 标准输出完整大小：`142,073,362` 字节（约 135.5 MiB）
  - 解析结果：`integrity="ok"`、`journalMode="wal"`、`reviewsLen=147957`、`editsLen=11`、`versionsLen=971`、`finalsLen=320`、`grantsLen=2678`，全部 16 张表计数与 `evidence/qa-loadtest/b043-audit-after-summary.json` **逐项 100% 吻合**。

---

## 5. 脱敏、只读不变性与环境清理确认

### 5.1 隔离站点文件前后 SHA-256 逐文件比对

对比任务启动初始、脚本核账前与全部核账（含 `DatabaseSync(readOnly)`、`sqlite3 -readonly` 及 `tests/b043-audit.ts`）结束后的 `site-qa-b043-r2-loadtest/` 全目录文件：

| 文件 | 大小（字节） | 核账前 SHA-256 | 核账后 SHA-256 | 变更 |
| --- | ---: | --- | --- | :---: |
| `site.id` | 36 | `fc9d9085f36c8b49270a7c30967018ddea2742277f0fdf17c831b2c9e91c180b` | `fc9d9085f36c8b49270a7c30967018ddea2742277f0fdf17c831b2c9e91c180b` | **无变更** |
| `site.sqlite` | 276,254,720 | `2d2713b9b54a2f7846310b46820d931ee35890c54e411306a3d5fc436863d44b` | `2d2713b9b54a2f7846310b46820d931ee35890c54e411306a3d5fc436863d44b` | **无变更** |
| `site.sqlite-shm` | 32,768 | `fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb` | `fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb` | **无变更** |
| `site.sqlite-wal` | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | **无变更** |

- `site-qa-b043-r2-loadtest/` 内 `*.token` 文件数：**`0`**（前后均为 0）。
- 全目录 `r2-rev5-evidence/` 凭据泄露关键字扫描（鉴权头前缀与令牌环境变量名）：**命中 `0`**（交付前已用外部 `grep` 复核）。
- 残留进程核查：本任务未启动任何服务端/后台进程，退出前核实无任何关联残留进程。
- 源工程 `../../../..`：全程只读，未做任何写入。

---

## 6. 最终核账裁决

- **核账结论**：**PASS**。
- 新提交 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0` 在默认 SQLite WAL 模式下经 50 / 200 / 500 / 1,000 并发压测、跨通道 CLI 穿插、双进程突发及停压冷开后，全库 `147,957` 笔复核（含 `147,697` 笔压测新复核与 `260` 笔压前基线）及 `11` 笔显式授权改稿均通过了零导入独立重算、逐笔全字段对账、历史版本字节校验、300 纯复核任务零增版检验、320 定稿 V3 锁定检验、16 表行守恒与前缀哈希检验及只读 `tests/b043-audit.ts` 复跑，全部 0 异常、0 偏差。
