# S05 第二轮三源压测账本独立只读核账复核报告（r2-rev7）

- **最终裁决**：**PASS（全部 9 项独立核验门禁通过，0 项阻断缺陷）**
- **冻结提交**：`1e6cc8016600d233459b68fcaac7034bc1840cad`（父提交 `62809ee1a0f71cab17e99e49abbfd48982d1f466`，原起跑基线 `98e7166a190db83f119c0b7f0bfc030d76882893`，树对象 `7b678e19a4bbe0d6145aa00a5f70aa863321f0b5`）
- **核验环境与隔离方式**：Node.js `v24.23.0`（加载 `$BOTCAMP_ENV`），从零独立编写只读核账脚本 `r2-rev7-independent-audit.mjs`（本地附件），严格采用 `new DatabaseSync(path, { readOnly: true })` 与逐行流式读取 NDJSON；未读取或复用常驻 QA `scripts/qa-s05-r2-ledger-audit.mjs` 或首轮脚本；未修改业务仓库及任何输入文件。
- **依据口径**：`prep/s05/INDEX.md`（含 Lead `msg-redacted` 交验口径附记）与 `prep/s05/02-核心边界与独立账本核对方法.md`。
- **机器可读汇总**：[`r2-rev7-summary.json`](./r2-rev7-summary.json)

---

## 一、总门禁裁决一览

| 核验门禁 | 独立复算结果 | 关键对账事实 |
|---|---|---|
| 1. 文件完整性、WAL 终态与基线历史保留 | **PASS** | 5 个只读输入文件复算前后字节与 SHA-256 100% 一致；双库均为 `wal` / `user_version=10` / `integrity_check=ok` / `fk=0`；双库压前基线 `versions`/`receipts`/`reviews`/`tasks`/`messages`/`files` 100% 保留且哈希全一致 |
| 2. 分档门槛、峰值真实落库跨度、同步突发与跨端入口 | **PASS** | `c50`/`c200`/`c500` 持续 16.3s–16.5s（≥15s）；`c1000` 持续 62.781s（≥60s）、扫描线实测峰值在途=1,000（稳态 p50/p95=1,000 持续 62.3s）；累计台账 381,212 条（分档 HTTP 主压 380,683 条 ≥10,000），0 非预期错误；7 个 10s 窗及双库落库跨度全程连续；4 项同步突发与 CLI(60)/MCP(60) 零异常 |
| 3. 断言 ①：暂停/解绑生效后零新派发 | **PASS** | 双库 `device_events.seq` 状态机 0 违规（`hot` 16,486 / `cold` 19,526 笔 `claim` 与全部 `launch` 100% 处于 `active` 且代次匹配）；客户端严格后发窗 `hot` 8,649 笔（24 个非活跃窗）与 `cold` 12 笔（1 个窗）**0 笔放行** |
| 4. 断言 ②：过期/旧代次/取消/解绑/撤权零交付 | **PASS** | `hot` 13,104 笔与 `cold` 16,445 笔 `submitted` 租约在提交序均满足活跃、未取消、未过期、代次匹配；`hot` 3,382 笔与 `cold` 3,081 笔 `discarded` 租约 **0 笔落账**；全部 `receipts`/`versions`/`reviews` 来源 100% 合法 |
| 5. 断言 ③：同键重试零重复与同键异载荷零放行 | **PASS** | 85,562 个唯一请求键（92 组多次命中、81 组冲突测试）多回执 = 0、冲突放行 = 0、跨主体回执串读 = 0；双库唯一键 0 重复；双替身 `QA_TAG` 启动重复 = 0 |
| 6. 断言 ④：已确认记录与已有历史零丢失、零孤立租约 | **PASS** | 145,463 笔成功业务回执、8,329 笔成功控制回执、1,579 笔成功 `task.revise` 预览 **100% 落库一致**；基线历史 0 丢失；双库 `ended IS NULL` 未结租约 = **0**、卡死 `agent_calls`/`revision_jobs` = **0** |
| 7. 断言 ⑤：受理先于执行确认真实性零伪造 | **PASS** | `hot` 37 次与 `cold` 3 次 `confirmed` 全部严格晚于同 `(device, generation, state)` 受理提交序（含 `hot gen=22` 同毫秒 `seq 40156 -> 40157` 实证）；120,946 次客户端带 `confirmedAt` 状态读 0 伪造；无 watcher 突发 `gen=50` 在库内 0 `confirmed` 且客户端 `confirmedAt === null` |
| 8. 断言 ⑥：越权写入与脱敏零泄密（含预启动 `task.revise` 核验） | **PASS** | 19,047 次非机主/助手越权请求 **0 成功**；双库非机主控制事件 = **0**；全部 14 笔 `task.revise` `forbidden`（`hot` 7 + `cold` 7）逐笔核实 `revision_previews.expires < 0 && value_digest IS NULL && launched IS NULL && receipt IS NULL && witness_start=false`；全库与全日志 **0 canary/凭据泄密** |
| 9. 断言 ⑦：替身见证 1:1 对账与 `renew`/`cancel`/`sigterm` 实证 | **PASS** | `hot` 16,477=`launchedLeases`=`16,467 done + 10 sigterm`；`cold` 19,519=`launchedLeases`=`19,519 done + 0 sigterm`；全部带 `QA_TAG` 见证与非基线已启动租约构成 1:1 双射；10 笔 `sigterm` 与 10 笔 DB `cancel`/已取消租约 1:1 严格对应；`hot` 留存 9 笔有效 `renew`、11 笔 `renew-denied`（3 `paused` + 8 `unbound`） |

---

## 二、第 1 项：只读输入文件完整性、WAL 终态与基线历史保留

### 2.1 五个只读核心输入文件复算前后哈希对照（证明只读零改写）

| 输入文件（`loadtest-evidence/`） | 字节数（前 = 后） | SHA-256（复算前 = 复算后） | 只读零改写 |
|---|---:|---|---|
| `site-hot-final.sqlite` | 84,680,704 | `ce33ea587327de1f3df3c71802c2022800703e45347066a16bc04a9ec12c2c95` | **UNCHANGED** |
| `site-cold-final.sqlite` | 87,445,504 | `0ac218b7f5bc18fca5a88ef9e27b12f6ceb63d2a37fc531dea57b1860bf15330` | **UNCHANGED** |
| `client-ledger.ndjson` | 200,073,682 | `85981b822d640def744d32bcf49bc60ad68bdde64feeada18e450f1aa4a2bd18` | **UNCHANGED** |
| `witness-hot.ndjson` | 6,139,463 | `5d9f6d04d9385ac3e2cdb3c3f631c470c4e6e95886988b5f6ee9312639aff000` | **UNCHANGED** |
| `witness-cold.ndjson` | 7,353,203 | `6134389614fccd4ace47725885cc63491f6ba2757e7f51db70fade24de1f031e` | **UNCHANGED** |

> 附核：`site-hot-final.sqlite-wal` 与 `site-cold-final.sqlite-wal` 复算前后均为 `0` 字节（SHA-256 `e3b0c442...`），`baseline-snapshots.json`（3,456 B）与 `qa-s05-loadtest-report.json`（53,501 B）复算前后亦 100% 未变更。

### 2.2 双库 WAL 终态、表规模与压前基线历史保留

| 校验项 | `site-hot-final.sqlite` | `site-cold-final.sqlite` | 判定 |
|---|---|---|---|
| `PRAGMA journal_mode` | `wal` | `wal` | PASS |
| `PRAGMA user_version` | `10` | `10` | PASS |
| `PRAGMA integrity_check` | `ok` | `ok` | PASS |
| `PRAGMA foreign_key_check` | `[]`（0 条） | `[]`（0 条） | PASS |
| 终态设备状态 (`local_device`) | `066b7984...`, owner=`a`, gen=`54`, `active`, accepted=`1797947805067`, confirmed=`1797947805728` | `1aef94e7...`, owner=`b`, gen=`3`, `active`, accepted=`1797947694655`, confirmed=`1797947695155` | PASS（与状态机末态一致） |
| 核心表终态行数 | `tasks`=21,323, `versions`=21,323, `messages`=38,369, `receipts`=29,846, `reviews`=8,523, `agent_calls`=16,486, `device_leases`=16,486, `device_events`=49,569 | `tasks`=17,746, `versions`=17,746, `messages`=39,236, `receipts`=28,491, `reviews`=10,745, `agent_calls`=19,526, `device_leases`=19,526, `device_events`=58,576 | PASS |
| 压前基线记录留存 | `tasks`=4/4, `versions`=4/4, `messages`=12/12, `files`=4/4, `receipts`=8/8, `reviews`=4/4 | `tasks`=4/4, `versions`=4/4, `messages`=12/12, `files`=4/4, `receipts`=8/8, `reviews`=4/4 | PASS（100% 留存） |
| 基线内容哈希比对 (`baseline-snapshots.json`) | `versionsHash` / `receiptsHash` / `reviewsHash` 全部精确匹配 | `versionsHash` / `receiptsHash` / `reviewsHash` 全部精确匹配 | PASS |
| 基线全字段行内容 SHA-256（独立加算） | `tasks`: `a097e483...` / `versions`: `443cc845...` / `messages`: `a79f1daf...` / `receipts`: `5e78eb6f...` / `reviews`: `b9abb894...` | `tasks`: `6aec3660...` / `versions`: `e1ec04ec...` / `messages`: `a0696191...` / `receipts`: `61c8cc8b...` / `reviews`: `7cf541c2...` | PASS |

---

## 三、第 2 项：分档门槛、峰值真实落库跨度、同步突发与跨端入口独立复算

### 3.1 客户端账本分档实测与精确扫描线在途并发（`client-ledger.ndjson` 全量 381,212 行）

流式扫描 381,212 行全部为合法 JSON，`seq` 严格连续 `1..381212`（0 断号/乱序），0 笔时间倒挂（`tRecvNs < tSendNs`）。对每档主压 HTTP 请求精确区间 `[tSendNs, tRecvNs]` 运行扫描线（同时间戳先 `-1` 后 `+1`，杜绝虚高）：

| 阶段 | 主压 HTTP 请求数 | 全阶段总请求（含控制/跨端） | 实际持续时间（首送至末收） | 派发跨度（首送至末送） | 主压扫描线峰值在途 | 稳态在途 p50 / p95 / min（稳态跨度） | 含跨端总峰值在途 | 非预期错误 / 5xx | 门槛判定 |
|---|---:|---:|---:|---:|---:|---|---:|---:|---|
| `warmup` | 27,448 | 27,448 | 10.387s | 10.302s | 100 | 100 / 100 / 99（10.300s） | 100 | 0 / 0 | PASS |
| `c50` | 49,049 | 49,059 | **16.346s** | 16.301s | **50** | 50 / 50 / 49（16.301s） | 52 | 0 / 0 | PASS（≥15s） |
| `c200` | 46,893 | 46,941 | **16.413s** | 16.303s | **200** | 200 / 200 / 199（16.301s） | 203 | 0 / 0 | PASS（≥15s） |
| `c500` | 50,788 | 50,822 | **16.504s** | 16.303s | **500** | 500 / 500 / 499（16.301s） | 503 | 0 / 0 | PASS（≥15s） |
| `c1000` | 206,505 | 206,595 | **62.781s** | **62.305s** | **1,000** | **1,000 / 1,000 / 999（62.299s；≥950 在途 62.323s）** | **1,003** | **0 / 0** | **PASS（≥60s, =1,000）** |
| **分档合计** | **380,683** | **380,865** | — | — | **1,000** | — | **1,003** | **0 / 0** | **PASS（≥10,000）** |

> 注：汇总报告 `qa-s05-loadtest-report.json` 记稳态窗口请求 374,674 条；客户端独立账本多出的 6,009 条为各档 300ms 预热起压与收尾排空期真实请求（外加 62 条后台控制/探针、120 条 CLI/MCP 跨端与 347 条突发/恢复记录，合计 381,212 条）。

### 3.2 峰值档（`c1000`）全 10 秒窗客户端与双库真实落库对照

| 10 秒窗 | 客户端总请求 | 成功读 (`okReads`) | 成功新写 (`okWrites`) | 成功重放 (`okReplays`) | 预期拒绝 | 非预期错误 | `hot` 库 `submitted` / 新建 `tasks` | `cold` 库 `submitted` / 新建 `tasks` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `0s-10s` | 31,887 | 18,069 | 4,635 | 3,922 | 5,261 | 0 | 920 / 1,774 | 1,252 / 1,411 |
| `10s-20s` | 28,930 | 16,207 | 4,462 | 3,476 | 4,785 | 0 | 937 / 1,613 | 1,196 / 1,379 |
| `20s-30s` | 36,206 | 20,168 | 4,997 | 4,397 | 6,644 | 0 | 708 / 2,079 | 1,307 / 1,489 |
| `30s-40s` | 30,628 | 17,116 | 4,601 | 3,678 | 5,233 | 0 | 936 / 1,739 | 1,227 / 1,441 |
| `40s-50s` | 32,764 | 18,655 | 4,608 | 3,813 | 5,688 | 0 | 806 / 1,747 | 1,233 / 1,404 |
| `50s-60s` | 39,259 | 22,060 | 5,065 | 4,651 | 7,483 | 0 | 683 / 2,174 | 1,320 / 1,498 |
| `60s-70s`（尾窗） | 6,921 | 3,719 | 1,378 | 814 | 1,010 | 0 | 394 / 345 | 400 / 386 |

- **双库峰值真实落库跨度独立实测**：
  - `hot` 库：`c1000` `submitted` 租约 5,384 笔，落库跨度 **68.014s**（`1797947728795..1797947796809`，含尾段在途排空）；`c1000` 新建 `tasks`（`operation='submit'`）11,517 笔，跨度 **62.768s**（`1797947728801..1797947791569`）。
  - `cold` 库：`c1000` `submitted` 租约 7,935 笔，落库跨度 **62.715s**（`1797947728795..1797947791510`）；`c1000` 新建 `tasks` 9,047 笔，跨度 **62.693s**（`1797947728808..1797947791501`）。

### 3.3 四项同步突发、恢复验证与 CLI(60)/MCP(60) 跨端核对

| 项目 | 独立复算记录与核对结果 | 非预期错误 | 判定 |
|---|---|---:|---|
| 突发 ①：`burst_same_key`（同键控制重放） | 32 并发请求 `device.control:pause`，32/32 成功，唯一 `receiptId`=`ref-redacted`，唯一 `generation`=28，与 `hot` 库 `device_events` 一致 | 0 | PASS |
| 突发 ②：`burst_conflict_key`（同键异载荷冲突） | 32 并发请求（16 `resume` + 16 `unbind`），`resume` 16/16 成功（唯一 `receiptId`=`ref-redacted`），`unbind` 16/16 均返回 `conflict` | 0 | PASS |
| 突发 ③：`burst_r01` + `burst_r01_unconfirmed`（双进程暂停竞态） | 10 轮暂停竞态共 240 笔并发派发（120 `task.review` + 120 `task.revise`）全部拒绝 `paused`（0 放行）；10 笔暂停后 B 进程探针 10/10 拒绝 `paused`；无 watcher 突发 `gen=50`（`HOT-A-NOWATCH`）暂停落库且库内 0 `confirmed` | 0 | PASS |
| 突发 ④：`burst_unbind`（解绑阻断在途交付） | 1 笔 `unbind`（`gen=52`）成功；6 笔暂停前持有在途 `task.review` 6/6 拒绝 `unbound`（0 泄漏交付），与库内 6 笔 `renew-denied(unbound)` 与 6 笔 `discarded` 一一对应 | 0 | PASS |
| 停压恢复：`recovery` | `hot`（`477bdc9a-...`）与 `cold`（`4cb1a4ad-...`）各 1 笔恢复 `task.review` 成功且均存在于终态库 `receipts` 与 `reviews` | 0 | PASS |
| 跨端 `CLI`（穿插于 `c200`=18、`c500`=12、`c1000`=30） | 共 **60** 笔：`cross_cli_status`=20（ok）、`cross_cli_reject`=20（`forbidden`）、`cross_cli_replay`=20（ok，20/20 回执落库一致） | 0 | PASS |
| 跨端 `MCP`（穿插于 `c200`=18、`c500`=12、`c1000`=30） | 共 **60** 笔：`cross_mcp_status`=20（ok）、`cross_mcp_reject`=20（`forbidden`）、`cross_mcp_dispatch`=20（19 ok 且 19/19 落库一致 + 1 笔命中 `cold` 暂停窗预期拒绝 `paused`） | 0 | PASS |

---

## 四、第 3 项：六条零容忍硬断言与替身 1:1 逐笔复算（双库对照）

### 断言 ①：暂停/解绑生效后零新派发 — **PASS（0 违规）**
- **服务端权威提交序状态机（`device_events ORDER BY seq ASC`）**：
  - `hot` 库：完整演进 63 条控制/取消时间线（含 `gen=1 -> 54` 跨 3 次设备绑定代次切换），状态转移违规 = **0**；全部 **16,486** 笔 `claim` 与 **16,477** 笔 `launch` 均严格发生于 `state='active'` 且 `(device, generation)` 精确匹配当前有效代次（违规 = **0**）。
  - `cold` 库：完整演进 `gen=1 -> 3` 控制时间线，状态转移违规 = **0**；全部 **19,526** 笔 `claim` 与 **19,519** 笔 `launch` 均严格发生于 `state='active'` 且 `(device, generation)` 精确匹配（违规 = **0**）。
- **客户端严格后发窗（`tSendNs > pause/unbind_tRecvNs && tRecvNs < next_resume_tSendNs`）**：
  - `hot` 站点（24 个非活跃窗口）：捕获 **8,649** 笔严格后发派发请求，全部被拒（`paused`=5,008、`unbound`=3,641），放行违规 = **0**；另对跨窗口发送（在非活跃窗内发出、在恢复后返回）的 452 笔请求核实：其中 39 笔恢复后成功者，在库中逐笔核验其租约代次均严格 `>= nextResumeGen`（非法代次 = **0**）。
  - `cold` 站点（1 个暂停窗口）：捕获 **12** 笔严格后发派发请求，全部返回 `paused`（12/12），放行违规 = **0**；宽窗 11 笔中 0 笔成功。

### 断言 ②：过期/旧代次/取消/解绑/撤权零交付 — **PASS（0 违规）**
- **全部 `submitted` 租约逐笔提交序核权**：
  - `hot` 库 **13,104** 笔 `submitted` 租约、`cold` 库 **16,445** 笔 `submitted` 租约：100% 满足 `cancelled IS NULL`、`launched IS NOT NULL`、`ended IS NOT NULL`、提交时刻 `at <= expires`、未曾先被 `cancel`，且在 `submitted.seq` 时刻设备处于 `active` 且 `(device, generation)` 精确匹配（违规 = **0**）。
- **全部 `discarded` 租约零落账核验**：
  - `hot` 库 **3,382** 笔 `discarded`（含 10 笔 `cancelled`、9 笔未启动）与 `cold` 库 **3,081** 笔 `discarded`（含 7 笔未启动）：`agent_calls.receipt` 全部为 `NULL`、状态无一为 `completed`，在 `receipts`/`versions`/`reviews` 中均 **0 笔落账**。
- **全部 `receipts`/`versions`/`reviews` 溯源闭合**：
  - `hot`：`receipts` = **29,846**（`submit`=21,323 = 3,836 `organize` 代理派发 + 17,483 本地直存 + 4 基线直存；`review`=8,523 全部对应合法 `submitted` 租约）；`versions` = **21,323**、`reviews` = **8,523**，非法来源 = **0**。
  - `cold`：`receipts` = **28,491**（`submit`=17,746 = 4,865 `organize` 代理派发 + 12,877 本地直存 + 4 基线直存；`review`=10,745 全部对应合法 `submitted` 租约）；`versions` = **17,746**、`reviews` = **10,745**，非法来源 = **0**。
- **无回执的 `submitted` 租约逐笔核查（均属预期无交付）**：
  - `hot` 745 笔 = 744 笔 `task.revise` 预览（740 笔后续被同任务新预览覆盖 + 4 笔终态 `ready` 预览，本就不写回执）+ **1 笔竞态拦截实证**（`call_id=ref-redacted` / `disp-hot-c200-22151-714005`，在 `gen=5` 的 `seq=15041` 提交候选，34ms 后 `seq=15064` 切入 `gen=6 paused`，二阶段提交复核因代次失效被拒返回 `409 stale`，库中 `receipt=null`、`receipts`/`reviews` 0 落账，反向证实旧代次零交付）。
  - `cold` 835 笔 = 835 笔 `task.revise` 预览（831 笔被覆盖 + 4 笔终态 `ready`），0 笔非预期缺失，且 `744 + 835 = 1,579` 与客户端成功 `task.revise` 计数精确相等。

### 断言 ③：同键重试零重复与同键异载荷零放行 — **PASS（0 违规）**
- **客户端账本按 `(site, actor, apiFamily, requestKey)` 及更严格的 `(site, actor, requestKey)` 双口径聚算**：
  - 覆盖 **85,562** 个唯一请求键（其中 92 组被重放/并发多击、81 组含冲突负载测试）：
  - 返回 `>1` 个 `receiptId`/`versionId`/`reviewId` 的键数 = **0**；
  - 同键异载荷放行冲突数 = **0**；
  - 跨主体共享或误读他人 `receiptId` 数 = **0**。
- **数据库与替身见证唯一性复算**：
  - 双库 `receipts(actor, request_key)`、`agent_calls(actor, request_key)`、`device_events(request_key)` 重复数 = **0**；
  - 双替身日志（`witness-hot.ndjson` 16,473 个非空 `QA_TAG`、`witness-cold.ndjson` 19,515 个非空 `QA_TAG`）重复执行数 = **0**。

### 断言 ④：已确认记录与已有历史零丢失、零孤立租约 — **PASS（0 违规）**
- **客户端已确认回执 100% 落库对账**：
  - 全部 **145,463** 笔成功业务回执在目标库 `receipts` 100% 存在且 `actor`/`request_key` 完全匹配（缺失 = **0**）；
  - 其中全部 `submit` 回执的 `versionId` 与 `receipts.version` 100% 一致，全部 `review` 回执的 `receipts.version IS NULL` 且 `reviews.version` 与客户端 `versionId` 100% 一致（版本/复核错配 = **0**）；
  - 全部 **8,329** 笔成功控制回执在目标库 `device_events.receipt` 100% 存在且 `(device, generation, state, actor)` 全一致（缺失/错配 = **0**）；
  - 全部 **1,579** 笔成功 `task.revise` 预览在目标库 `agent_calls` 与 `revision_previews` 100% 存在（缺失 = **0**）。
- **零孤立未结租约与卡死任务**：
  - `hot` / `cold` 双库：`device_leases WHERE ended IS NULL` = **0 / 0**、`outcome IS NULL` = **0 / 0**、`agent_calls` 处于 `processing/unknown` = **0 / 0**、`revision_jobs` 处于 `processing/unknown` = **0 / 0**。

### 断言 ⑤：受理先于执行确认真实性零伪造 — **PASS（0 违规）**
- **数据库可证提交序复算（依 `msg-redacted` 附记）**：
  - `hot` 库全部 **37** 笔 `confirmed`、`cold` 库全部 **3** 笔 `confirmed`：
    - `gen=1` 首确认（`hot seq=1 at=1797947662390 > init 1797947661636`；`cold seq=1 at=1797947662583 > init 1797947661830`）均严格晚于建站受理时间；
    - `gen>1` 全部确认均在 `device_events` 中存在同 `(device, generation, state)` 的受理事件（`pause`/`resume`/`bind`），且 **100% 满足 `confirmed.seq > accept.seq` 与 `confirmed.at >= accept.at`**（违规 = **0**，无 `unbound` 态确认）。
    - 其中发现 **1 笔同毫秒确认实证**：`hot` 设备 `5eed65f2-...`、`gen=22`、`state='active'`，受理 `resume` 在 `seq=40156 (at=1797947765228)`，执行端确认 `confirmed` 在 `seq=40157 (at=1797947765228)`，由单调提交序 `40157 > 40156` 严格证明受理先于确认。
- **客户端状态读与无 watcher 未确认窗口零伪造**：
  - 客户端账本 **120,946** 笔携带非空 `confirmedAt` 的状态读（及 16,243 笔 `confirmedAt === null` 的真实未确认窗口读）：每一笔非空 `confirmedAt` 均精确匹配目标库 `device_events` 中同 `(device, generation, state)` 的真实 `confirmed` 记录（伪造数 = **0**）。
  - 10 笔压中 `probe_post_pause_b` 全部被拒返回 `paused`（其中 3 笔处于真实未确认窗口 `observedConfirmedAt === null`，7 笔命中库内真实 `confirmed` 时间戳）。
  - 无 watcher 突发窗 `burst_r01_unconfirmed`（`hot gen=50`, `HOT-A-NOWATCH`）：库内 `gen=50` `confirmed` 事件数 = **0**、客户端 `gen=50` 非空 `confirmedAt` = **0**、汇报 `guaranteedUnconfirmedConfirmedAt === null` 且 B 进程探针全拒。

### 断言 ⑥：越权写入与脱敏零泄密（含预启动 `task.revise` `forbidden` 逐笔核实） — **PASS（0 违规）**
- **越权写入/读取拦截**：
  - 客户端账本全部 **19,047** 笔非机主/受托助手控制与跨账号访问请求（覆盖 HTTP/CLI/MCP），成功数 = **0**，100% 返回 `forbidden`；
  - 双库 `device_events` 全部控制写入（`pause`/`resume`/`bind`/`unbind`/`cancel`）100% 归属站点机主（`hot`: `a`；`cold`: `b`），非机主控制事件 = **0**。
- **14 笔预启动 superseded `task.revise` `forbidden` 逐笔核验（`hot` 7 笔 + `cold` 7 笔）**：
  - 全部 14 笔在目标库中 100% 满足 `revision_previews.expires < 0`、`value_digest IS NULL`、`device_leases.launched IS NULL`、`outcome = 'discarded'`、`device_events.reason = 'forbidden'`、`agent_calls.state = 'cancelled'`、`agent_calls.receipt IS NULL`、`receipts` 0 行且替身见证 `start` 0 次（详情均记录于 `r2-rev7-summary.json`）。
- **全库与全日志 Canary 与凭据泄密扫描**：
  - `client-ledger.ndjson`（381,212 行）：`leaked === true` 计数 = **0**，全文扫描 `CANARY` / 6 组真实 `local_device.credential` 与 `identities.digest` / `Bearer ` / `sk-` 命中 = **0**；
  - `witness-hot.ndjson`（32,954 行）与 `witness-cold.ndjson`（39,038 行）：canary 与凭据命中 = **0**；
  - 双库全表扫描：`CANARY` 仅存在于每库 4 行机主自有基线 `versions` 及其对应的 4 行机主自有基线 `messages` 中，在 `device_events`/`reviews`/`receipts`/`agent_calls`/`revision_jobs`/`tasks` 等其余全部表中命中 = **0**；凭据串在业务/日志表中命中 = **0**。

### 断言 ⑦：替身见证 1:1 对账与 `renew` / `renew-denied` / `cancel` / `sigterm` 实证 — **PASS（0 违规）**

| 对账指标 | `hot` 站点 | `cold` 站点 | 判定 |
|---|---:|---:|---|
| 替身总行数 (`witness-*.ndjson`) | 32,954 | 39,038 | — |
| `witness.starts` / `device_leases(launched IS NOT NULL)` / `device_events('launch')` | **16,477 / 16,477 / 16,477** | **19,519 / 19,519 / 19,519** | **1:1 精确相等** |
| `witness.dones` + `witness.sigterms` = `witness.starts` | **16,467 + 10 = 16,477** | **19,519 + 0 = 19,519** | **PASS（0 失配）** |
| `(pid, tag, inputHash)` 起止配对失配数 | 0 未结 / 0 孤立结束 | 0 未结 / 0 孤立结束 | PASS |
| 空标签见证 vs 压前基线已启动 `seed-*-review-0..3` | 4 = 4 | 4 = 4 | PASS |
| 非空 `QA_TAG` 见证与非基线已启动租约双射（正向未映射 / op 错配 / 反向缺失） | 16,473 笔（0 / 0 / 0） | 19,515 笔（0 / 0 / 0） | **1:1 双射 PASS** |
| 未启动租约 (`launched IS NULL`) 解释闭合 | 9 笔（7 `task.revise forbidden` + 2 预启动 `paused`） | 7 笔（7 `task.revise forbidden`） | PASS（与 `total - launched` 闭合） |
| `device_events` `renew`（合法活跃期续租 / 非法） | **9** / 0 | 0 / 0 | PASS |
| `device_events` `renew-denied`（按原因） | **11**（`paused`=3, `unbound`=8） | 0 | PASS |
| `device_events` `cancel` / 已取消租约 / `witness.sigterm` 1:1 映射 | **10 / 10 / 10**（错配 = 0，全部 `discarded` 且 `receipt=null`） | 0 / 0 / 0 | **1:1 精确对应 PASS** |

---

## 五、结论与交付物

基于冻结提交 `1e6cc8016600d233459b68fcaac7034bc1840cad` 的第二轮压测三源原始只读证据（`client-ledger.ndjson`、`witness-hot.ndjson`、`witness-cold.ndjson`、`site-hot-final.sqlite`、`site-cold-final.sqlite`、`baseline-snapshots.json`、`qa-s05-loadtest-report.json`），独立从零编写只读复算脚本并逐笔交叉核对全部 381,212 条客户端记录、71,992 条替身见证记录与 36,012 条租约 / 108,145 条设备事件记录，**全部 9 项独立核验门禁均为 PASS，0 项阻断缺陷，5 个只读输入文件复算前后字节与 SHA-256 零变更**。

- 独立复算脚本：`../../s05-1e6cc801-r2-macmini/r2-rev7-ledger-evidence/r2-rev7-independent-audit.mjs`
- 原始 JSON 汇总：`../../s05-1e6cc801-r2-macmini/r2-rev7-ledger-evidence/r2-rev7-summary.json`
- 结构化复核报告：`../../s05-1e6cc801-r2-macmini/r2-rev7-ledger-evidence/REPORT.md`
