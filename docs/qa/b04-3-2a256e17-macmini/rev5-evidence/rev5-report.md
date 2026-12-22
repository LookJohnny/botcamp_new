# B04.3 独立只读复核 #5 报告 · 压测停压后逐笔核账与 WAL 完整性交叉复算

## 1. 复核元数据与执行边界

| 项目 | 实测记录 |
| --- | --- |
| 角色与任务 | 独立只读核账复核员 #5（`rev5-ledger-audit`，`task-redacted` / `ctx-redacted`） |
| 协作模式 | Orca 托管独立只读复核成员（非原生 Swarm） |
| 实际生效模型与推理档 | Gemini Neon (XHigh)（配置 `model=gemini-4-neon`，`effort=xhigh`） |
| 被验收冻结提交 | `2a256e1760c9abe80fab19e6372631c710c1886b` |
| 运行环境 | macOS（Mac mini），Node `v24.23.0`，系统 `sqlite3` `3.51.0` |
| 独立复算脚本 | `../../b04-3-2a256e17-macmini/rev5-evidence/scripts/independent-ledger-reconcile.ts`（零产品/测试代码导入） |
| 结构化摘要输出 | `../../b04-3-2a256e17-macmini/rev5-evidence/rev5-summary.json` |
| 总体结论 | **PASS（全部核账、WAL 完整性、独立结论重算、显式改稿与不增版/不定稿漂移、只读复跑校验 0 偏差）** |
| 技能调用说明 | 本任务为独立只读账本与数据库交叉核验，未调用外部或仓库写技能，亦未启动服务器、发压或改动产品/源项目/库文件 |

### 只读边界确认
- 全程仅通过 Node 24 `DatabaseSync(dbPath, { readOnly: true, timeout: 5000 })` 与系统 `sqlite3 -readonly` 访问停压冷开后的隔离数据库 `site-qa-b043-loadtest/site.sqlite`。
- 未启动任何 HTTP/CLI/MCP 进程，未向数据库执行任何写入，未触碰源项目 `../../../..` 或隔离副本 `repo/`。

---

## 2. 执行命令与退出码

| 序号 | 命令 | 退出码 | 关键输出 / 耗时 |
| --- | --- | --- | --- |
| 1 | `source $BOTCAMP_ENV && node -v && which sqlite3 && sqlite3 --version` | `0` | Node `v24.23.0`，`/usr/bin/sqlite3` `3.51.0` |
| 2 | `sqlite3 -readonly ../../b04-3-2a256e17-macmini/site-qa-b043-loadtest/site.sqlite "PRAGMA journal_mode; PRAGMA user_version; PRAGMA integrity_check; PRAGMA foreign_key_check; SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name;"` | `0` | `wal` / `7` / `ok` / 0 外键错误 / 精确 16 张表 |
| 3 | `source $BOTCAMP_ENV && node ../../b04-3-2a256e17-macmini/rev5-evidence/scripts/independent-ledger-reconcile.ts` | `0` | `verdict=PASS`，`elapsedMs=18290`，`reviews=153453/153713`，`edits=11`，`independentOutcomeMismatches=0`，`fieldMismatches=0`，`authBindingMismatches=0`，`historicalByteMismatches=0`，`b043AuditExit=0` |
| 4 | `set -o pipefail && node ../../b04-3-2a256e17-macmini/repo/tests/b043-audit.ts ../../b04-3-2a256e17-macmini/site-qa-b043-loadtest/site.sqlite \| node -e '...'` | `0` | `integrity="ok"`，`journalMode="wal"`，`reviewsLen=153713`，`editsLen=11`，`versionsLen=971`，`stdoutBytes=147536413`（脚本内子进程亦以 `exitCode=0` 复验，耗时 `7376ms`） |
| 5 | 脱敏与只读哈希复查命令（见第 8 节） | `0` | 敏感凭据扫描命中 `0`；核心库及 WAL 字节哈希 100% 不变；无残留子进程 |

---

## 3. 数据库 WAL 与物理完整性只读实查

双引擎（Node 24 `DatabaseSync(..., { readOnly: true })` 与系统 `sqlite3 -readonly`）交叉核验结果完全一致：

| 检查项 | 预期值 | Node 24 `DatabaseSync(readOnly)` | 系统 `sqlite3 -readonly` | 结论 |
| --- | --- | --- | --- | --- |
| `PRAGMA journal_mode` | `wal` | `wal` | `wal` | PASS |
| `PRAGMA user_version` | `7` | `7` | `7` | PASS |
| `PRAGMA integrity_check` | `ok`（仅 1 行） | `["ok"]` | `ok` | PASS |
| `PRAGMA foreign_key_check` | `0` 行 | `0` 行 | `0` 行（空输出） | PASS |
| 业务表数量 | `16` 张 | `16` 张（全部表 `16` 张） | `16` 张 | PASS |
| 业务表名集合精确匹配 | 既定 16 表 | 精确匹配，无异常/空商务表 | 精确匹配 | PASS |

既定 16 张表（字母序）：`approvals`, `assistants`, `draft_actions`, `files`, `grants`, `identities`, `messages`, `progress`, `receipts`, `reviews`, `revision_jobs`, `revisions`, `sessions`, `site`, `tasks`, `versions`。

---

## 4. 逐行全量流式核账：`client-unique-ledger.jsonl` vs SQLite

### 4.1 账本唯一性与全字段逐笔比对汇总

| 核账指标 | 实测结果 | 期望值 | 结论 |
| --- | ---: | ---: | --- |
| 客户端复核账本解析总行数 | `153,453` | `153,453` | PASS |
| JSON 畸形行（`malformedLines`） | `0` | `0` | PASS |
| 账本内重复 `reviewId` | `0` | `0` | PASS |
| 账本内重复 `receiptId` | `0` | `0` | PASS |
| 账本内重复 `(actor, requestKey)` | `0` | `0` | PASS |
| 账本内 `expectedOutcome != actualOutcome` | `0` | `0` | PASS |
| 压前基线复核数（`beforeCounts.reviews`） | `260` | `260` | PASS |
| 压前 260 条复核缺失 / 被改 / 与压测账本重叠 / 结论失配 | `0 / 0 / 0 / 0` | `0 / 0 / 0 / 0` | PASS |
| SQLite `reviews` 表总行数 | `153,713` | `260 + 153,453 = 153,713` | PASS |
| `missing`（账本存在但库缺失） | `0` | `0` | PASS |
| `extra`（库中多出记录：算术差 / 全表扫描差） | `0 / 0` | `0 / 0` | PASS |
| `fieldMismatch`（13 核心字段逐笔比对） | `0` | `0` | PASS |
| `digestMismatch`（`receipts.request_digest` 独立重算） | `0` | `0` | PASS |
| `scopeBindingMismatch`（`selection`/`whole` 绑定 `versions.body` 复算） | `0` | `0` | PASS |
| `messageEnvelopeMismatch`（问句 `kind=review` 与答复 `kind=review_reply`） | `0` | `0` | PASS |
| `authBindingMismatch`（本人 `grant_id=NULL`；委托 208 笔全核准绑定） | `0`（已核 208 笔委托） | `0` | PASS |
| `orphanReceipt`（孤儿 `operation='review'` 回执 / 缺回执复核） | `0 / 0` | `0 / 0` | PASS |
| `orphanMessage`（孤儿 `kind='review'` 问句 / `kind='review_reply'` 答复） | `0 / 0` | `0 / 0` | PASS |
| `reviewReceiptWithVersion`（`operation='review'` 且 `version IS NOT NULL`） | `0` | `0` | PASS |
| 引用范围分布（`selection` / `whole` / `other`） | `76,724 / 76,729 / 0` | 合计 `153,453` | PASS |

### 4.2 独立结论重算（不信代码自报）

- **数据源说明**：SQLite `messages` 表中正文存储列为 `messages.text`（对应任务说明中的 `messages.body` 语义）。脚本直接从只读库读取全部 `kind='note'` 原始便签文本，校验每笔复核引用的 `materialIds` 均满足同任务、归属本人、`created <= 问句时间` 且无重复（`invalidMaterialRefCount = 0`）。
- **独立规则实现**：严格依据原始需求（F52-A2/A3、S17、图 52-01/52-02）独立编码，不导入任何 `repo/src/` 或 `repo/tests/`：
  - 区分“询问上线/发布状态”（需精确匹配 `上线记录` / `未上线记录`）与“询问事实属实”（需精确匹配 `验证通过` / `验证未通过`）；
  - `功能说明`、空资料或跨类别记录（例如问“是否上线”却只提供 `验证通过` 或 `功能说明`）一律判为 `unverified`；
  - 正反记录同时匹配判为 `conflict`，仅反面判为 `contradicted`，仅正面判为 `supported`。
- **复算结果**：
  - 全部 `153,453` 笔压测复核：`independentOutcomeMismatches = 0`，`answerMarkerMismatches = 0`。
  - 压前 `260` 笔基线复核：`preLoadIndependentOutcomeMismatches = 0`。
  - 合计 `153,713` 笔数据库复核 **100% 吻合，0 失配**。

#### 压测复核独立规则模式命中分布（合计 153,453 笔）

| 问句 | 引用资料标签集合 | 独立重算结论 | 笔数 |
| --- | --- | --- | ---: |
| `这句话属实吗？` | `[验证通过]` | `supported` | `19,216` |
| `这句话属实吗？` | `[验证未通过]` | `contradicted` | `19,205` |
| `这个功能上线了吗？` | `[上线记录]` | `supported` | `19,156` |
| `这句话属实吗？` | `[]`（无资料） | `unverified` | `19,155` |
| `请 Codex 查一下，这个功能上线了吗？` | `[功能说明]` | `unverified` | `19,155` |
| `这个功能上线了吗？` | `[验证通过]` | `unverified` | `19,155` |
| `这个功能上线了吗？` | `[未上线记录]` | `contradicted` | `19,154` |
| `这句话属实吗？` | `[验证未通过,验证通过]` | `conflict` | `19,154` |
| `这个功能上线了吗？` | `[功能说明]` | `unverified` | `53` |
| `这个功能上线了吗？` | `[上线记录,未上线记录]` | `conflict` | `50` |

---

## 5. 按阶段、入口、主体与结论独立聚合及报告交叉比对

### 5.1 按阶段 × 入口明细表（单独列出 `warmup`，未错并任何正式阶段）

| 阶段（`stage`） | 入口（`channel`） | 笔数 | `supported` | `unverified` | `contradicted` | `conflict` | 与 `qa-b043-loadtest-report.json` 对应项比对 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `warmup`（单独列出） | `http` | `5,663` | `1,416` | `2,124` | `1,416` | `707` | 预热阶段独立隔离池，未计入四档 `stages[]` |
| `c50` | `http` | `23,700` | `5,926` | `8,887` | `5,924` | `2,963` | 与 `c50::http-delegated` 合并 = `23,900` |
| `c50` | `http-delegated` | `200` | `50` | `50` | `50` | `50` | 合计 `23,900` = `c50.new_review.ok`（偏差 `0`）；4 结论完全一致 |
| `c200` | `http` | `22,157` | `5,538` | `8,309` | `5,540` | `2,770` | 合计 `22,157` = `c200.new_review.ok`（偏差 `0`）；4 结论完全一致 |
| `c500` | `http` | `21,038` | `5,260` | `7,890` | `5,259` | `2,629` | 合计 `21,038` = `c500.new_review.ok`（偏差 `0`）；4 结论完全一致 |
| `c500` | `cli` | `1` | `0` | `1` | `0` | `0` | 对应 `crossChannelInterleave[c500]` `cli task.review`（偏差 `0`） |
| `c500` | `cli-delegated` | `4` | `4` | `0` | `0` | `0` | 对应 `crossChannelInterleave[c500]` 4 个 `taskId` 精确一致（偏差 `0`） |
| `c1000` | `http` | `80,680` | `20,170` | `30,255` | `20,170` | `10,085` | 合计 `80,680` = `c1000.new_review.ok`（偏差 `0`）；4 结论完全一致 |
| `c1000` | `cli` | `1` | `0` | `1` | `0` | `0` | 对应 `crossChannelInterleave[c1000]` `cli task.review`（偏差 `0`） |
| `c1000` | `cli-delegated` | `4` | `4` | `0` | `0` | `0` | 对应 `crossChannelInterleave[c1000]` 4 个 `taskId` 精确一致（偏差 `0`） |
| `burst` | `dual-proc` | `4` | `4` | `0` | `0` | `0` | 对应 `dualProcessBurst` 4 笔（同键去重 ID/回执、异文冲突单胜、复核+改稿交错钉 V3、复核+列表并发）精确一致 |
| `post-load` | `http` | `1` | `0` | `1` | `0` | `0` | 对应 `recovery.coldChecks[0]`（`taskId=ref-redacted`，`unverified`）精确一致 |
| **总计** | **全部入口** | **`153,453`** | **`38,372`** | **`57,518`** | **`38,359`** | **`19,204`** | **`totals.newReviewsCommitted = 153,453`（偏差 `0`）** |

### 5.2 按入口（`channel`）汇总

| 入口（`channel`） | 笔数 | `supported` | `unverified` | `contradicted` | `conflict` |
| --- | ---: | ---: | ---: | ---: | ---: |
| `http` | `153,239` | `38,310` | `57,466` | `38,309` | `19,154` |
| `http-delegated` | `200` | `50` | `50` | `50` | `50` |
| `cli` | `2` | `0` | `2` | `0` | `0` |
| `cli-delegated` | `8` | `8` | `0` | `0` | `0` |
| `dual-proc` | `4` | `4` | `0` | `0` | `0` |
| **合计** | **`153,453`** | **`38,372`** | **`57,518`** | **`38,359`** | **`19,204`** |

### 5.3 按主体（`actor`）汇总

| 主体（`actor`） | 笔数 | `supported` | `unverified` | `contradicted` | `conflict` |
| --- | ---: | ---: | ---: | ---: | ---: |
| `a` | `76,572` | `19,046` | `28,822` | `19,112` | `9,592` |
| `b` | `76,673` | `19,268` | `28,646` | `19,197` | `9,562` |
| `writer`（受托助手） | `208` | `58` | `50` | `50` | `50` |
| **合计** | **`153,453`** | **`38,372`** | **`57,518`** | **`38,359`** | **`19,204`** |

---

## 6. 显式授权改稿与纯复核不增版 / 历史字节 / 定稿与 V3 锚定验证

### 6.1 显式授权改稿账本（`client-edits-ledger.jsonl`，共 11 笔）逐笔核验

- 阶段分布：`c500` 5 笔、`c1000` 5 笔、`burst` 1 笔（`actor`: `a` 10 笔、`b` 1 笔）；无重复 `newVersionId`、`receiptId` 或 `(actor, requestKey)`。
- 1-to-1 落库核验：`versions`、`files`、`revisions`、`receipts`（及 `progress`、`messages`）全部存在，**0 缺失、0 字段偏差、0 正文 SHA-256 偏差**；数据库 `revisions` 总行数精确为 `11`。
- 池隔离核验：全部 11 笔均严格落在 `explicit_edit` 20 任务池（标题后缀 `-a-240` 至 `-b-250`），`editOutsideExplicitPool = 0`。

| 阶段 | 主体 | 任务标题（池） | `taskId` | 新版号 | `newVersionId` | SHA-256 与字段核验 |
| --- | --- | --- | --- | ---: | --- | --- |
| `c500` | `a` | `放映手册-a-240` (`explicit_edit`) | `ref-redacted` | V4 | `ref-redacted` | PASS |
| `c500` | `a` | `放映手册-a-241` (`explicit_edit`) | `ref-redacted` | V4 | `ref-redacted` | PASS |
| `c500` | `a` | `宣传片口播-a-242` (`explicit_edit`) | `ref-redacted` | V4 | `ref-redacted` | PASS |
| `c500` | `a` | `宣传片口播-a-243` (`explicit_edit`) | `ref-redacted` | V4 | `ref-redacted` | PASS |
| `c500` | `a` | `硬件保修清单-a-244` (`explicit_edit`) | `ref-redacted` | V4 | `ref-redacted` | PASS |
| `c1000` | `a` | `线下排期表-a-245` (`explicit_edit`) | `ref-redacted` | V4 | `ref-redacted` | PASS |
| `c1000` | `a` | `拍摄脚本-a-246` (`explicit_edit`) | `ref-redacted` | V4 | `ref-redacted` | PASS |
| `c1000` | `a` | `客户说明稿-a-247` (`explicit_edit`) | `ref-redacted` | V4 | `ref-redacted` | PASS |
| `c1000` | `a` | `放映手册-a-248` (`explicit_edit`) | `ref-redacted` | V4 | `ref-redacted` | PASS |
| `c1000` | `a` | `放映手册-a-249` (`explicit_edit`) | `ref-redacted` | V4 | `ref-redacted` | PASS |
| `burst` | `b` | `宣传片口播-b-250` (`explicit_edit`) | `ref-redacted` | V4 | `ref-redacted` | PASS |

### 6.2 不增版、历史字节零篡改、定稿与复核 V3 锚定

| 检查项 | 实测结果 | 期望值 | 结论 |
| --- | ---: | ---: | --- |
| 全部非 `explicit_edit` 任务数（纯复核/预热/跨入口/突发/恢复） | `300` | `300` | PASS |
| 非 `explicit_edit` 任务版本数偏离 `[1, 2, 3]` 的任务数 | `0` | `0` | PASS |
| `explicit_edit` 任务池（20 任务：11 已改 V1–V4，9 未改 V1–V3）异常数 | `0` | `0` | PASS |
| 压前 960 个历史版本检查数 | `960` | `960` | PASS |
| 历史版本正文字节长度 / SHA-256 篡改数（`historicalByteMismatches`） | `0` | `0` | PASS |
| 历史版本元数据（文件名/备注哈希/父版）失配数 | `0` | `0` | PASS |
| `draft_actions` 个人定稿总数 | `320` | `320` | PASS |
| 个人定稿未指向 V3 或与压前基线漂移数 | `0`（精确匹配 `before.finals`） | `0` | PASS |
| 全库 `153,713` 笔 `reviews` 中未指向 V3 的记录数 | `0` | `0` | PASS |
| 已产生 V4 的 `explicit_edit` 任务上的复核记录（1 笔，双进程交错 `宣传片口播-b-250`） | 仍精确指向 V3（`reviewsOnEditedTasksNotV3 = 0`） | 指向 V3 | PASS |
| 7 张未写入表（`assistants`, `draft_actions`, `identities`, `revision_jobs`, `sessions`, `site`, `tasks`）全表 SHA-256 哈希对比压前基线 | `7/7` 字节级一致（`0` 失配） | `0` 失配 | PASS |
| 跨入口 `cli+mcp` 8 笔委托复核后的 `review_source` 撤权验证 | `grants` 撤权数 `2 -> 10`（`+8`，精确命中 8 个跨入口任务） | `+8` | PASS |

### 6.3 全部 16 张表行数增量数学核账（压前 vs 压后）

| 表名 | 压前行数 | 压后行数 | 实际增量 | 预期增量与业务来源 | 结论 |
| --- | ---: | ---: | ---: | --- | --- |
| `approvals` | `2,668` | `2,676` | `+8` | `+8`（`c500` 4 笔 + `c1000` 4 笔跨入口委托复核授权） | PASS |
| `assistants` | `0` | `0` | `0` | `0` | PASS |
| `draft_actions` | `320` | `320` | `0` | `0`（320 定稿全钉 V3） | PASS |
| `files` | `960` | `971` | `+11` | `+11`（11 笔显式授权改稿） | PASS |
| `grants` | `2,668` | `2,676` | `+8` | `+8`（同 `approvals`；另 8 笔 `review_source` 标记 `revoked=1`） | PASS |
| `identities` | `5` | `5` | `0` | `0` | PASS |
| `messages` | `4,040` | `310,968` | `+306,928` | `2 × (153,453 复核 + 11 改稿) = 306,928` | PASS |
| `progress` | `2,880` | `2,891` | `+11` | `+11`（仅 11 笔显式授权改稿；纯复核 0 写入） | PASS |
| `receipts` | `3,460` | `156,924` | `+153,464` | `153,453 复核 + 11 改稿 = 153,464` | PASS |
| `reviews` | `260` | `153,713` | `+153,453` | `+153,453`（精确等于客户端复核账本唯一行数） | PASS |
| `revision_jobs` | `0` | `0` | `0` | `0` | PASS |
| `revisions` | `0` | `11` | `+11` | `+11`（精确等于客户端显式改稿账本行数） | PASS |
| `sessions` | `0` | `0` | `0` | `0` | PASS |
| `site` | `1` | `1` | `0` | `0` | PASS |
| `tasks` | `320` | `320` | `0` | `0` | PASS |
| `versions` | `960` | `971` | `+11` | `+11`（纯复核池版本增量 = 0） | PASS |

---

## 7. 独立复跑只读 `tests/b043-audit.ts` 校验

- 命令：`node ../../b04-3-2a256e17-macmini/repo/tests/b043-audit.ts ../../b04-3-2a256e17-macmini/site-qa-b043-loadtest/site.sqlite`
- 结果（流式子进程复跑 + 独立命令行复跑均一致）：
  - 退出码：`0`，标准错误为空，标准输出 JSON 总字节数：`147,536,413` 字节（约 140.7 MB）。
  - `integrity = "ok"`、`journalMode = "wal"`、`reviewsLen = 153713`、`editsLen = 11`、`versionsLen = 971`，且 16 张表 `counts` 与 `evidence/qa-loadtest/b043-audit-after-summary.json` **100% 一致**。

---

## 8. 分歧项、只读完整性与脱敏清理确认

- **分歧项**：**无（0 项分歧）**。独立逐笔核账、独立结论重算、阶段/入口/主体聚合、显式改稿校验、960 历史版本字节核验、320 定稿核验与 `tests/b043-audit.ts` 复跑结果与常驻 QA 压测报告 `qa-b043-loadtest-report.json` 及 `b043-audit-after-summary.json` 全部完全吻合。
- **被测库只读零修改确认**：
  - `site-qa-b043-loadtest/` 目录 `*.token` 文件数：`0`。
  - 全部 4 个文件复核前后字节大小与 SHA-256 均 100% 保持一致：
    - `site.id`：`36` 字节，SHA-256 `ccb49bab92009e248c24c16357ce1aea64f27329bdea99a772cb861726cf15d9`（`mtime` 不变）
    - `site.sqlite`：`280,346,624` 字节，SHA-256 `0a7166c723828acbbc6a049b63399dedaa0263eb7f67494435956d46c20242a3`（`mtime` 不变）
    - `site.sqlite-wal`：`0` 字节，SHA-256 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`（`mtime` 不变）
    - `site.sqlite-shm`：`32,768` 字节，SHA-256 `fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb`（仅 `mtime` 因只读打开 WAL 时 SQLite WAL-index reader `mmap` 锁机制刷新，字节内容 0 改动）
- **源项目与隔离代码副本只读确认**：未修改 `../../../..` 或 `../../b04-3-2a256e17-macmini/repo` 任何文件。
- **脱敏与进程清理确认**：对 `rev5-evidence/` 全目录执行敏感凭据头与环境变量令牌关键字扫描，命中为 **0**；复核全程未拉起后台常驻进程，残留子进程数为 **0**。
