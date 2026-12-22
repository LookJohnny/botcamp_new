# B04.3 第 1 轮复验 · 独立只读核账复核报告 #5（r1-rev5）

## 1. 复核结论与元信息

- **最终裁决**：**PASS（全部核账与独立复算项 0 偏差、0 漂移、0 篡改）**
- **复核角色**：B04.3 第 1 轮独立复验只读核账复核员 #5（`r1-rev5-ledger-audit`）
- **复核模型与档位**：`gemini-4-neon effort=xhigh`
- **协作模式与边界**：常驻 QA 派出的独立只读托管核账成员（未启动子任务或服务进程、未修改任何产品文件/源仓库/初验目录/被核账 SQLite 库与账本文件）
- **核查目标提交**：`ffe7a5fc396f72448320d87beb44b765c08ce346`（父版 `2a256e1760c9abe80fab19e6372631c710c1886b`）
- **运行环境**：macOS（Mac mini），Node `v24.23.0`，系统 `sqlite3 3.51.0`
- **核账耗时**：`15,839 ms`（含全量 150,101 条复核独立重算、16 表前缀字节哈希复算与独立复跑 `tests/b043-audit.ts`）
- **采用方法与技能说明**：按 `BotCamp-施工与技能约定.md`、`QA-交验执行约定.md`、`team/当前任务.md` 与 `team/并发压测验收.md` 独立编写零业务导入的只读流式核账脚本，未调用外部技能模板。
- **交付产物**：
  - 独立只读核账脚本：`../../b04-3-ffe7a5fc-r1-macmini/r1-rev5-evidence/scripts/r1-independent-ledger-reconcile.ts`
  - 机器可读汇总 JSON：`../../b04-3-ffe7a5fc-r1-macmini/r1-rev5-evidence/r1-rev5-summary.json`
  - 本复核报告：`../../b04-3-ffe7a5fc-r1-macmini/r1-rev5-evidence/r1-rev5-report.md`

---

## 2. 数据库 WAL 与物理完整性双通道只读实查

对停压冷开后的隔离数据库 `../../b04-3-ffe7a5fc-r1-macmini/site-qa-b043-r1-loadtest/site.sqlite` 分别使用 **Node 24 `DatabaseSync(..., { readOnly: true })`** 与系统 **`sqlite3 -readonly`** 独立检查，两通道结果完全一致：

| 检查项 | Node 24 `DatabaseSync(readOnly: true)` | 系统 `sqlite3 -readonly` | 判定 |
| --- | --- | --- | --- |
| `PRAGMA journal_mode` | `wal` | `wal` | PASS |
| `PRAGMA user_version` | `7` | `7` | PASS |
| `PRAGMA integrity_check` | `ok` | `ok` | PASS |
| `PRAGMA foreign_key_check` | `0` 条违例 | `0` 行违例（退出码 `0`） | PASS |
| 业务表数量与清单 | 精确 `16` 张表 | 精确 `16` 张表 | PASS |

精确 16 张业务表（字典序一致）：`approvals`, `assistants`, `draft_actions`, `files`, `grants`, `identities`, `messages`, `progress`, `receipts`, `reviews`, `revision_jobs`, `revisions`, `sessions`, `site`, `tasks`, `versions`。

---

## 3. 全量流式核对客户端复核账本 vs SQLite 与压测报告

### 3.1 账本唯一性与结构完整性（`client-unique-ledger.jsonl`）

以流式读取解析全部 `149,841` 行（112,581,253 字节）：

- JSON 解析错误：`0`
- 重复 `reviewId`：`0`
- 重复 `receiptId`：`0`
- 重复 `messageId`：`0`
- 重复 `replyId`：`0`
- 重复 `(actor, requestKey)`：`0`
- 账本内部 `expectedOutcome !== actualOutcome`：`0`
- 引用范围分布：`selection = 74,918`，`whole = 74,923`（合计 `149,841`）
- 特殊语义样本覆盖统计（全部已纳入逐笔核对与独立重算）：
  - 原句含「上线/发布」：`37,193` 笔（其中显式引号问法 `「预约功能已经上线。」属实吗？` 共 `4,559` 笔）
  - 原句含「发送/字数」（`确认发送前核对字数。`）：`37,833` 笔（其中非上线问法走验证规则的共 `19,175` 笔，含基线；0 误判为上线类）
  - 多行原句（`离线播放免流量。\n支持自动缓存。`）：`37,288` 笔（含多行引号问法 `4,670` 笔）
  - 无依据资料（`materialIds = []`）：`18,703` 笔；多条资料（`materialIds.length > 1`）：`18,753` 笔

### 3.2 按阶段、入口、主体与结论独立聚合（`warmup` 单独列出，不混入 4 档）

**按 `stage` 与入口拆分（与 `qa-b043-r1-loadtest-report.json` 42/42 项交叉比对 0 偏差）：**

| 阶段 | 主压测池 (`http` + `http-delegated`) | 跨入口穿插 (`cli` + `cli-delegated`) | 双进程/停压恢复 (`dual-proc` / `post-load`) | 阶段合计 | `supported` | `unverified` | `contradicted` | `conflict` | 与压测报告偏差 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `warmup`（单列，不计入 4 档） | 5,638 | 0 | 0 | 5,638 | 1,410 | 2,115 | 1,409 | 704 | 单列隔离 |
| `c50`（15s 档） | 23,857 (`http` 23,657 + `http-delegated` 200) | 0 | 0 | 23,857 | 5,964 | 8,921 | 5,965 | 3,007 | **0** |
| `c200`（15s 档） | 20,313 | 0 | 0 | 20,313 | 5,078 | 7,617 | 5,078 | 2,540 | **0** |
| `c500`（15s 档） | 20,550 | 5 (`cli` 1 + `cli-delegated` 4) | 0 | 20,555 | 5,142 (主池 5,138 + 跨端 4) | 7,708 (主池 7,707 + 跨端 1) | 5,137 | 2,568 | **0** |
| `c1000`（60s 目标档） | 79,468 | 5 (`cli` 1 + `cli-delegated` 4) | 0 | 79,473 | 19,872 (主池 19,868 + 跨端 4) | 29,800 (主池 29,799 + 跨端 1) | 19,867 | 9,934 | **0** |
| `burst`（双进程突发） | 0 | 0 | 4 (`dual-proc`) | 4 | 3 | 1 | 0 | 0 | **0** |
| `post-load`（停压正常复核） | 0 | 0 | 1 (`http`) | 1 | 0 | 1 | 0 | 0 | **0** |
| **合计（全部新增复核）** | **149,826** | **10** | **5** | **149,841** | **37,469** | **56,163** | **37,456** | **18,753** | **0** |

- **按入口（`channel`）**：`http = 149,627`，`http-delegated = 200`，`cli = 2`，`cli-delegated = 8`，`dual-proc = 4`（总计 `149,841`）。
- **按主体（`actor`）**：`b = 74,941`，`a = 74,692`，`writer = 208`（总计 `149,841`）。
- **1,000 并发 6 个 10 秒切片汇总核对**：`peakC1000TimeSlices.per10sSlices` 6 段合计 `newReviewSucceeded = 79,468`（`supported 19,868` / `unverified 29,799` / `contradicted 19,867` / `conflict 9,934`），与 `c1000` 主压测池账本精确一致，0 偏差。
- **跨入口委托与撤权核对**：`c500` 与 `c1000` 各 1 笔 `cli`（`unverified`）+ 各 4 笔 `cli-delegated`（`supported`），8 笔委托复核对应任务 ID 与报告 `crossChannelInterleave`、SQLite 新增 8 条 `grants`/`approvals` 及后续撤销的 8 条 `review_source` 授权 1-to-1 精确一致。
- **双进程突发与停压恢复核对**：`burst` 4 笔含同键并发复核（`reviewId=ref-redacted`, `receiptId=ref-redacted`）与复核/显式改稿交错（复核仍锁定 V3、显式改稿生成 V4 `ref-redacted`）；`post-load` 1 笔落在恢复任务 `ref-redacted`，5 个冷开抽检任务库内状态 100% 吻合。

### 3.3 SQLite 逐笔全字段交叉核对（`reviews` + `receipts` + `messages`）

核查 SQLite 全部 `150,101` 条复核记录（压前基线 `260` 条 + 压测新增 `149,841` 条）：

| 核对指标 | 实测结果 | 期望值 | 判定 |
| --- | ---: | ---: | --- |
| `dbBaselineReviewsMatched` / `dbBaselineReviewMismatches` | `260` / `0` | `260` / `0` | PASS |
| `missing`（账本有而库中缺失） | `0` | `0` | PASS |
| `extra`（库中新增而账本缺失） | `0` | `0` | PASS |
| `fieldMismatch`（`scope`/`focus`/`question`/`materials`/`outcome`/`actor`/`requestKey`/`receiptId`/`messageId`/`replyId` 等任一字段不一致） | `0` | `0` | PASS |
| `orphanReceipt`（孤立 `operation='review'` 回执） | `0` | `0` | PASS |
| `orphanMessage`（孤立 `kind='review'` 或 `kind='review_reply'` 消息） | `0` | `0` | PASS |
| `reviewReceiptWithVersion`（复核回执非空 `version`） | `0` | `0` | PASS |
| `scopeIntegrityErrors`（选区切片或整稿 SHA-256 校验异常） | `0` | `0` | PASS |
| `digestMismatches`（`request_digest` 重算不一致） | `0` | `0` | PASS |
| `authorityErrors`（本人/委托授权链、epoch、过期与未用预撤权校验异常） | `0` | `0` | PASS |
| `materialNoteErrors`（依据消息归属、时间序、类型或去重超限异常） | `0` | `0` | PASS |
| `messageConventionErrors`（对话归属/文案/时间戳约定异常） | `0` | `0` | PASS |
| `answerMarkerErrors`（回复文本结论标记不匹配） | `0` | `0` | PASS |
| `reviewsNotV3`（复核未指向 V3） | `0` | `0` | PASS |

### 3.4 完全独立结论重算（零导入产品代码与 `b043-audit.ts`）

从 SQLite 直接读取每条复核引用的全部 `materialIds` 对应的原始 `messages.text`（`kind='note'`），严格按原始需求规则（支持跨行匹配、忽略首尾空白与末尾单个句号；`focus` 含 `上线`/`发布` 或问题问上线状态时仅采纳 `上线记录`/`未上线记录`，否则仅采纳 `验证通过`/`验证未通过`；正反兼有为 `conflict`；无匹配或仅 `功能说明` 为 `unverified`）逐笔重算全部 `150,101` 条复核结论（含新增 `149,841` 条与基线 `260` 条）：

- **`independentOutcomeMismatches`（全量 150,101 条）**：**`0`**（新增 `0`，基线 `0`）
- **规则分支统计（全量 150,101 条）**：
  - 上线类规则（`上线记录`/`未上线记录`）：`93,487` 条（含引号问法 `「预约功能已经上线。」属实吗？` `4,559` 条）
  - 验证类规则（`验证通过`/`验证未通过`）：`56,614` 条（含 `确认发送前核对字数。` 非上线问法 `19,175` 条）
  - 跨行资料命中重算：`32,745` 条（多行原句复核 `37,353` 条）
  - 仅 `功能说明` 资料判 `unverified`：`18,756` 条；空资料判 `unverified`：`18,703` 条
- **重算结论分布**：
  - 全量 150,101 条：`supported = 37,729`，`unverified = 56,163`，`contradicted = 37,456`，`conflict = 18,753`
  - 新增 149,841 条：`supported = 37,469`，`unverified = 56,163`，`contradicted = 37,456`，`conflict = 18,753`

---

## 4. 显式授权改稿、纯复核不增版、历史防篡改与 16 表守恒

### 4.1 显式授权改稿 1-to-1 核对（`client-edits-ledger.jsonl` vs SQLite）

全部 `11` 笔显式授权改稿（`c500` 5 笔 + `c1000` 5 笔 + `burst` 1 笔）均在 `versions`、`files`、`revisions`、`receipts`、`messages`、`progress` 精确 1-to-1 存在：

- 账本重复检查：重复 `newVersionId = 0`、重复 `receiptId = 0`、重复 `(actor, requestKey) = 0`、重复 `taskId = 0`
- `missingEdits = 0`，`extraEditsInDb = 0`，`editFieldMismatches = 0`，`editShaMismatches = 0`，`editBodyIntegrityErrors = 0`
- 全部 11 笔均为本人直接改稿（`engine='direct'`、`call_id IS NULL`、`grant_id IS NULL`、`base.number=3 -> new.number=4`），前后缀原文保留完整、新正文 UTF-8 SHA-256 与账本 `expectedBodySha256` 100% 一致，且最新 `progress` 指向 V4。

### 4.2 纯复核不增版、历史字节与定稿核对

- **300 个非 `explicit_edit` 任务版本漂移**：全部 `300` 个任务（`rowid` 1–240 及 261–320）严格仅有 `3` 个版本，**`pureReviewVersionDrift = 0`**；全部 `11` 个 4 版本任务均位于 `explicitEditPool`（`rowid` 241–260，共 20 个任务，其中 11 个有 4 版、9 个保持 3 版），`editedTaskOutsideExplicitPool = 0`，`versionNumberGapTasks = 0`。
- **压前 960 个历史版本 SHA-256 防篡改**：逐一重算 `versions.body` 字节 SHA-256、字节长度、`files.note`/`files.filename` 哈希及元数据，**`historicalVersionMissing = 0`、`historicalBodyShaMismatches = 0`、`historicalMetadataMismatches = 0`**。
- **个人定稿（`draft_actions`）与复核版本锁定**：全部 `320` 条个人定稿 100% 指向 V3（**`finalsNotV3 = 0`**，与压前基线 `finalsChangedFromBaseline = 0`）；全部 `150,101` 条 `reviews.version` 100% 指向 V3（**`reviewsNotV3 = 0`**）。

### 4.3 16 张表增减行守恒与历史前缀字节哈希校验

| 表名 | 压前基线 (`before`) | 压后实测 (`after`) | 实测增量 | 理论守恒增量 | 判定 |
| --- | ---: | ---: | ---: | ---: | --- |
| `approvals` | 2,670 | 2,678 | +8 | +8（跨端委托授权） | PASS |
| `assistants` | 0 | 0 | 0 | 0 | PASS |
| `draft_actions` | 320 | 320 | 0 | 0 | PASS |
| `files` | 960 | 971 | +11 | +11（显式改稿） | PASS |
| `grants` | 2,670 | 2,678 | +8 | +8（跨端委托授权） | PASS |
| `identities` | 5 | 5 | 0 | 0 | PASS |
| `messages` | 4,040 | 303,744 | +299,704 | +299,704 (`2 × (149,841 + 11)`) | PASS |
| `progress` | 2,880 | 2,891 | +11 | +11（显式改稿） | PASS |
| `receipts` | 3,460 | 153,312 | +149,852 | +149,852 (`149,841 + 11`) | PASS |
| `reviews` | 260 | 150,101 | +149,841 | +149,841（新增复核） | PASS |
| `revision_jobs` | 0 | 0 | 0 | 0 | PASS |
| `revisions` | 0 | 11 | +11 | +11（显式改稿） | PASS |
| `sessions` | 0 | 0 | 0 | 0 | PASS |
| `site` | 1 | 1 | 0 | 0 | PASS |
| `tasks` | 320 | 320 | 0 | 0 | PASS |
| `versions` | 960 | 971 | +11 | +11（显式改稿） | PASS |

- 除 `grants` 外其余 15 张表基线前缀逐行字节哈希 100% 匹配（`prefixHashMismatches = []`），无新增表全表哈希 100% 不变（`unchangedTableHashMismatches = []`）。
- `grants` 变动精确对应 8 条新增 `review` 授权与 8 条在跨端压测中撤销的 `review_source` 授权（均落于报告记录的 8 个跨端委托任务），`unexpectedGrantMutations = 0`。

---

## 5. 独立复跑只读 `tests/b043-audit.ts`

执行命令（流式收集大缓冲输出）：
```sh
node ../../b04-3-ffe7a5fc-r1-macmini/repo/tests/b043-audit.ts \
  ../../b04-3-ffe7a5fc-r1-macmini/site-qa-b043-r1-loadtest/site.sqlite
```

- **退出码**：`0`（`stderr` 为空）
- **耗时与输出量**：`7,379 ms`，标准输出 `144,108,503` 字节
- **与 `b043-audit-after-summary.json` 比对**：`integrity = ok`、`journalMode = wal`、`reviewsLen = 150,101`、`editsLen = 11`、`versionsLen = 971` 及全部 16 张表计数 **100% 完全一致**。

---

## 6. 只读无修改、脱敏与资源清理确认

### 6.1 `site-qa-b043-r1-loadtest/` 核账前后 SHA-256 逐文件对比

| 文件名 | 大小（字节） | 核账前 SHA-256 | 核账后 SHA-256 | 一致性 |
| --- | ---: | --- | --- | --- |
| `site.id` | 36 | `f5fa3e38bc0f175cac665b18a49173aaf60d0022a7ce24b65e728c20f8267329` | `f5fa3e38bc0f175cac665b18a49173aaf60d0022a7ce24b65e728c20f8267329` | 不变 |
| `site.sqlite` | 274,235,392 | `30aba2007b05857a9827fc8680ead219ad2265caa217f4cf895befade2a061bf` | `30aba2007b05857a9827fc8680ead219ad2265caa217f4cf895befade2a061bf` | 不变 |
| `site.sqlite-shm` | 32,768 | `fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb` | `fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb` | 不变 |
| `site.sqlite-wal` | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | 不变 |

### 6.2 脱敏与残留清理

- `site-qa-b043-r1-loadtest/` 内 `*.token` 文件数：**`0`**（核账前后均为 0）。
- `r1-rev5-evidence/` 全目录敏感串扫描（鉴权头前缀与令牌环境变量名）：**`0` 命中**。
- 源仓库 `../../../..`、初验目录 `../../b04-3-2a256e17-macmini/` 及全部只读输入账本未发生任何写入。
- 后台残留进程检查：未启动任何服务/发压进程，无残留进程。

### 6.3 边界与未覆盖项说明

- 本轮核账角色（`r1-rev5`）聚焦于停压冷开后的静态只读 SQLite 落库、客户端账本交叉对账、独立规则结论重算、显式改稿/历史防篡改与官方审计脚本复跑；不覆盖动态发压过程、界面交互体验、旧站迁移或 PostgreSQL 云标准版（按范围约定个人版 SQLite WAL 结果不代签 PG/云端）。
