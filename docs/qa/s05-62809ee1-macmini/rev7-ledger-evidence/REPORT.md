# S05 独立只读核账复核报告（s05-rev7）

- **任务编号**：`s05-rev7`（`task-redacted`）
- **冻结提交**：`62809ee1a0f71cab17e99e49abbfd48982d1f466`（父版 `98e7166a190db83f119c0b7f0bfc030d76882893`，树 `35cb63fac6b133b61854c42245fcaf54c1801f45`）
- **复核时间**：2026-12-22（Node.js `v24.23.0`，`node:sqlite` `DatabaseSync(..., { readOnly: true })` + 流式 NDJSON）
- **只读输入目录**：`../../s05-62809ee1-macmini/loadtest-evidence/`
- **独立复算脚本**：`../../s05-62809ee1-macmini/rev7-ledger-evidence/rev7-independent-audit.mjs`
- **原始 JSON 汇总**：`../../s05-62809ee1-macmini/rev7-ledger-evidence/rev7-summary.json`
- **适用口径**：`prep/s05/INDEX.md`（含 `msg-redacted` 附记）与 `prep/s05/02-核心边界与独立账本核对方法.md`
- **独立性声明**：本次核账脚本从零独立编写，未读取、未复用常驻 QA 的 `scripts/qa-s05-ledger-audit.mjs`，未修改 `botcamp_new` 或输入目录内任何文件（已通过核账前后 SHA-256 逐字节比对证实 `readOnlyUnmodified = true`）。

---

## 最终裁决：**PASS**

全部 9 项独立核验组（1 项完整性/WAL/基线 + 1 项分档门槛/峰值落库/突发/跨端 + 6 条零容忍硬断言 + 第 7 项替身 1:1 对账）均逐笔复算通过，**阻断缺陷 = 0**。

| 核验项 | 结论 | 核心对账结果 |
|---|---|---|
| 1. 文件完整性、WAL 终态与基线保留 | **PASS** | 5 个核心证据文件前后 SHA-256 零变动；双库 `wal` / `user_version=10` / `integrity_check=ok` / `fk=0`；基线 `versions`/`receipts`/`reviews` 计数与 SHA-256 100% 一致 |
| 2. 分档门槛、峰值真实落库跨度、突发与 CLI/MCP | **PASS** | `c1000` 持续 `62.818s`（发送跨度 `62.803s` ≥60s），HTTP 压测环峰值在途 `1,000`（全入口 `1,003`），累计真实请求 `380,451`（`c1000` 单档 `207,615`），6+1 个 10s 窗及双库 DB 提交跨度全程均有成功读与落库写，4 项突发与 CLI(60)/MCP(60) 全部零非预期错误 |
| 3.① 暂停/解绑生效后零新派发 | **PASS** | 双库状态机逐 `seq` 重放 `36,383` 次 `claim`、`36,369` 次 `launch`、`13` 次 `renew` 零违例；客户端 28 个阻断窗（hot 27 / cold 1）内 `8,046` 笔严格后发派发 0 成功；同期 `5,365` 笔本地保存 100% 可用 |
| 3.② 过期/旧代次/取消/解绑/撤权零交付 | **PASS** | `29,979` 笔 `submitted` 租约（hot `13,563` / cold `16,416`）全部满足 `active` 且 `(device, generation)` 精确匹配、`cancelled IS NULL`、`ended <= expires`；`6,404` 笔 `discarded`（含 `10` 笔 `cancelled`）零落账 |
| 3.③ 同键重试零重复与冲突零放行 | **PASS** | `60,433` 个唯一请求键（含 `92` 个高频重放键共 `45,584` 次成功请求）唯一回执/版本/复核违例 = `0`；替身重复标签 = `0`；同键异载荷 `17,370` + `burst_conflict_key` `16` 笔冲突 100% 拒绝、0 放行 |
| 3.④ 已确认记录与已有历史零丢失 | **PASS** | `8,449` 笔成功控制回执、`145,355` 笔成功业务回执、`95,992` 笔 `versionId`、`56,696` 笔 `reviewId`、`1,442` 笔 `task.revise` 预览 100% 落库可查；零悬空租约（`ended IS NULL = 0`）、零残留 `processing/unknown` 调用 |
| 3.⑤ 受理先于执行确认真实性 | **PASS** | 双库 `41` 笔 `confirmed`（hot `38` / cold `3`）全部严格满足 `accept.seq < confirm.seq` 且 `confirm.at >= accept.at`（最小 `+26ms`）；`120,638` 笔带 `confirmedAt` 的客户端状态读零伪造；无 watcher 突发窗（gen 50）`confirmedAt === null` 且 B 端 100% 拒绝，另 6 笔 `probe_post_pause_b` 实测未确认窗 `observedConfirmedAt === null` |
| 3.⑥ 越权写入与脱敏零泄密 | **PASS** | `19,014` 笔非机主/助手/跨账号越权（含 CLI/MCP）0 成功；全部控制事件 `actor` 均为机主；`13` 笔预启动 superseded `task.revise` `forbidden`（hot 8 / cold 5）逐笔核实 `revision_previews.expires < 0 && launched IS NULL && receipt IS NULL`；全三源与日志零 canary / 凭据泄密 |
| 3.⑦ 替身见证 1:1 对账 | **PASS** | hot `starts=16,965 === launchedLeases`，`dones(16,955)+sigterms(10)=16,965`；cold `starts=19,404 === launchedLeases`，`dones(19,404)+sigterms(0)=19,404`；带标签见证与库内已启动租约双向 1:1 映射，4+4 笔无标签见证精确对应基线复核；实证 `renew=13`、`renew-denied=12`、`cancel=10`、`sigterm=10`（与 10 笔取消租约 1:1 对应） |

---

## 一、文件完整性、WAL 终态与基线历史保留

### 1. 五个核心证据文件字节大小与 SHA-256（核账前后一致）

| 文件 | 字节数 | SHA-256（核账前后完全一致） |
|---|---:|---|
| `site-hot-final.sqlite` | `86,155,264` | `f059ab16392dee1ce539181ed6cad5ed7ae778cedcb281888c3bddec29f0e127` |
| `site-cold-final.sqlite` | `87,695,360` | `51eed1d205482057ef26c783bc7d9d50a5d510197e348ffe7959c3d0f954fca5` |
| `client-ledger.ndjson` | `199,764,551` | `4034561f89bb24d083c278a2988c219942e318358a2d8e9060f44a8195d6cba8` |
| `witness-hot.ndjson` | `6,312,349` | `22e523071ab49dc86572a8c06afa74c28c7e714c5f11516fd22d0724d0f84d60` |
| `witness-cold.ndjson` | `7,299,946` | `0af54982f3b8cc4648a930e34ed842ea5385c38aa5297c8eab1685d7f63b5d98` |

附：冷重启检查点后辅助文件体积：`site-hot-final.sqlite-wal = 0 B`（`-shm = 32,768 B`），`site-cold-final.sqlite-wal = 0 B`（`-shm = 32,768 B`）。

### 2. SQLite PRAGMA 与终态表行数

| 检查项 | `site-hot-final.sqlite` | `site-cold-final.sqlite` |
|---|---|---|
| `PRAGMA journal_mode` | `wal` | `wal` |
| `PRAGMA user_version` | `10` | `10` |
| `PRAGMA integrity_check` | `ok` | `ok` |
| `PRAGMA foreign_key_check` | `[]`（0 错误） | `[]`（0 错误） |
| `local_device` 终态 | `id=1ae05254-...`, `owner=a`, `gen=54`, `state=active`, `accepted=1797943916335`, `confirmed=1797943916748` | `id=5b02b4fd-...`, `owner=b`, `gen=3`, `state=active`, `accepted=1797943808268`, `confirmed=1797943808476` |
| `tasks` / `versions` / `files` / `progress` | `21,382` | `17,944` |
| `messages` | `39,046` | `39,502` |
| `receipts` | `30,214`（submit `21,382` + review `8,832`） | `28,723`（submit `17,944` + review `10,779`） |
| `reviews` | `8,832` | `10,779` |
| `agent_calls` / `device_leases` | `16,974` / `16,974` | `19,409` / `19,409` |
| `device_events` | `51,039` | `58,227` |
| `revision_previews` / `revision_jobs` / `revisions` | `3,275` / `3,275` / `0` | `3,723` / `3,723` / `0` |
| 与 `qa-s05-loadtest-report.json` `final.counts` 差异 | **0 项差异** | **0 项差异** |

### 3. 基线历史 100% 字节与计数保留（对照 `baseline-snapshots.json`）

- **`hot`（4 versions / 8 receipts / 4 reviews）**：
  - `versionsHash`: `bc5974030d03f1a27cf99587376d2dc2e255378e7e4c24b348e18f3033652b96` — **匹配**（4/4）
  - `receiptsHash`: `3377e63b5f9664e727971ac07613fae056a00f0c8fbf886d12adc185ac3b1a86` — **匹配**（8/8）
  - `reviewsHash`: `ada9e7e6f29b49f053a86f20105a35f81c9f52d89ffe5f96510fb19918d284d6` — **匹配**（4/4）
- **`cold`（4 versions / 8 receipts / 4 reviews）**：
  - `versionsHash`: `07c7f7f8bcce18fec2d6130bdbfc32e36304d54f98a4d89a6b71aa9684fb6753` — **匹配**（4/4）
  - `receiptsHash`: `d8c65d95c76c2f2b0cc35e4a50b387670fd6c9aaf99063c3afe3b06ce6b70524` — **匹配**（8/8）
  - `reviewsHash`: `62a7bf7605c3d91d0c9bd5b01bd812c85563c9231cdb6fc597cb590817709965` — **匹配**（4/4）

---

## 二、分档门槛、峰值真实落库跨度、同步突发与 CLI/MCP 独立复算

### 1. 客户端账本总览与分档扫描线并发复算（保守半开区间 `[tSendNs, tRecvNs)`）

- `client-ledger.ndjson` 总行数：`380,451`（`seq` `1..380451` 零断裂，`tRecvNs < tSendNs` = `0`，`unexpected` = `0`，`timeout`/HTTP 5xx = `0`，HTTP 状态码与 `ok` 标志矛盾 = `0`）。
- 与 `qa-s05-loadtest-report.json` 的 `cumulativeRequests = 373,910` 差额 `6,541` 行完全对平：`6,013` 笔为 5 个主压测档稳态计时窗外的爬坡/排空 HTTP 负载请求 + `182` 笔为档内控制/探针/在途/CLI/MCP 请求 + `346` 笔为突发与恢复阶段请求（`6,013 + 182 + 346 = 6,541`）。

| 阶段 | 账本总笔数 | HTTP 负载环笔数 | 总跨度(s) | HTTP 环峰值在途 | 全入口峰值在途 | HTTP 环稳态均值在途 | 全入口稳态均值在途 |
|---|---:|---:|---:|---:|---:|---:|---:|
| `warmup` | `27,748` | `27,748` | `10.355` | `100` | `100` | `99.872` | `99.872` |
| `c50` | `48,097` | `48,087` | `16.355` | `50` | `52` | `49.885` | `50.260` |
| `c200` | `48,221` | `48,173` | `16.422` | `200` | `203` | `199.879` | `200.861` |
| `c500` | `48,424` | `48,390` | `16.570` | `500` | `503` | `499.868` | `501.075` |
| **`c1000`** | **`207,615`** | **`207,525`** | **`62.818`** | **`1,000`** | **`1,003`** | **`999.856`** | **`1,001.244`** |

- **`c1000` 门槛独立核实**：
  - 实际持续时间：`62.818s`（发送跨度 `max(tSendNs) - min(tSendNs) = 62.803s`，均 **≥ 60s**）。
  - 实际同时在途峰值：HTTP 压测环 **= 1,000**（稳态均值 `999.856`，`≥990` 持续 `62.312s`），含并发控制与 CLI/MCP 全入口峰值 **`1,003`**（`≥1,000` 持续 **`61.715s`**）。
  - 累计真实业务请求：全过程 **`380,451`** 笔，`c1000` 单档 **`207,615`** 笔（均远超 **≥ 10,000** 门槛）。

### 2. `c1000` 峰值 10 秒窗独立分布（客户端账本 + SQLite 落库时间戳双验证）

| 10 秒窗（相对 `c1000` 起点） | 账本总数 | 成功读 | 成功落库写（Hot / Cold） | 成功重放 | 预期拒绝 | Hot DB 写入消息 / c1000 调用 | Cold DB 写入消息 / c1000 调用 |
|---|---:|---:|---:|---:|---:|---:|---:|
| `0–10s` | `30,696` | `17,292` | `4,607`（`2,350` / `2,257`） | `3,682` | `5,115` | `3,000` / `1,431` | `3,051` / `1,615` |
| `10–20s` | `30,692` | `17,208` | `4,677`（`2,419` / `2,258`） | `3,667` | `5,140` | `3,096` / `1,311` | `3,119` / `1,561` |
| `20–30s` | `38,387` | `21,638` | `5,184`（`2,728` / `2,456`） | `4,521` | `7,044` | `3,269` / `1,109` | `3,378` / `1,632` |
| `30–40s` | `30,342` | `16,912` | `4,823`（`2,477` / `2,346`） | `3,583` | `5,024` | `3,188` / `1,423` | `3,219` / `1,587` |
| `40–50s` | `31,739` | `17,721` | `4,745`（`2,451` / `2,294`） | `3,849` | `5,424` | `3,088` / `1,355` | `3,129` / `1,583` |
| `50–60s` | `38,818` | `21,607` | `5,171`（`2,753` / `2,418`） | `4,679` | `7,361` | `3,306` / `1,073` | `3,340` / `1,666` |
| `60–70s`（尾窗） | `6,941` | `3,773` | `1,354`（`677` / `677`） | `791` | `1,023` | DB `c1000` 总跨度 `62.697s` | DB `c1000` 总跨度 `62.797s` |

结论：峰值全程每一个 10 秒窗在客户端账本与 Hot/Cold 双 SQLite 库中均持续存在真实成功读与真实落库写，无“空窗/纯读/全拒”。

### 3. 四项同步突发与 CLI / MCP 跨端复算

1. **`burst_same_key`（同键并发暂停）**：`32/32` `ok=true`，唯一 `receiptId = 1`（`ab3f872d-...`），唯一 `generation = 1`（gen 28），`device_events` 仅 1 条控制记录。**PASS**
2. **`burst_conflict_key`（同键异载荷并发冲突）**：`32` 笔并发（`resume` vs `unbind`），`16` 笔 `resume` `ok=true`（唯一 `receiptId = 1`、`660390bc-...`、gen 29），`16` 笔 `unbind` 100% 返回 `409 conflict`，`otherErr = 0`。**PASS**
3. **`burst_r01`（双进程暂停 vs 领取竞态）**：10 轮 `device.control:pause`（HOT-A）对并发 `240` 笔 `burst_r01_claim`（HOT-B `task.review` 120 + `task.revise` 120）与 `10` 笔 `burst_r01_post_pause`（HOT-B）——全部 `250/250` 返回 `409 paused`，`0` 笔放行；另无 watcher 保证未确认窗（gen 50，`seq 51005..51007`）区间内 `claim = 0`。**PASS**
4. **`burst_unbind`（解绑 vs 6 笔在途持单）**：`1` 笔 `unbind`（gen 52）+ `6` 笔 `burst_unbind_held`（HOT-B）——`6/6` 返回 `unbound`，`device_events` 记录 `6` 笔 `renew-denied (unbound)` + `6` 笔 `discarded (unbound)`，零回执/零复核交付。**PASS**
5. **CLI 跨端（`c200` 18 + `c500` 12 + `c1000` 30 = `60` 笔）**：`40` `ok`（`cross_cli_status` 20 + `cross_cli_replay` 20）、`20` `expectedReject`（`cross_cli_reject` 全部 `forbidden`）、`0` 非预期；全部 20 笔 `cross_cli_replay` 精确返回基线回执 `ref-redacted` 且零多余替身执行。**PASS**
6. **MCP 跨端（`c200` 18 + `c500` 12 + `c1000` 30 = `60` 笔）**：`40` `ok`（`cross_mcp_status` 20 + `cross_mcp_dispatch` 20）、`20` `expectedReject`（`cross_mcp_reject` 全部 `forbidden`）、`0` 非预期；全部 20 笔 `cross_mcp_dispatch` 100% 落入 `site-cold-final.sqlite` 的 `receipts`/`reviews` 且在 `witness-cold.ndjson` 中各恰好有 1 次启动见证。**PASS**
7. **停压恢复（`recovery`）**：`hot`（`a4530048-...`）与 `cold`（`470c2fb3-...`）各 1 笔 `recovery_review` 均 `ok=true`，且 100% 落库并在替身日志 1:1 见证。**PASS**

---

## 三、六条零容忍硬断言与替身 1:1 逐笔对账

### ① 暂停/解绑生效后零新派发 — **PASS**
- **服务端权威提交序（`device_events.seq` 全量重放）**：
  - `hot`（`51,039` 条事件，gen `1 → 54`）：`16,974` 次 `claim`、`16,965` 次 `launch`、`13` 次 `renew` 均 100% 发生在 `state='active'` 且 `(device, generation)` 精确匹配当前权威状态；`claimViolations = 0`、`launchWhileInactive = 0`、`renewViolations = 0`、`stateMachineViolations = 0`。
  - `cold`（`58,227` 条事件，gen `1 → 3`）：`19,409` 次 `claim`、`19,404` 次 `launch` 均 100% 发生在 `state='active'` 且 `(device, generation)` 精确匹配；违例均为 `0`。
- **客户端严格后发窗（`tSendNs > pauseOrUnbind.tRecvNs && tRecvNs < nextResume.tSendNs`）**：
  - `hot` 覆盖 27 个阻断窗（含 pause / unbind / bind-paused）：严格后发派发共 `7,976` 笔，**成功数 = `0`**；并发重叠区 `2,365` 笔中有 `288` 笔成功，逐笔查库证实其中 `271` 笔严格序列化于控制提交之前（`claimSeq < ctrlSeq && submitSeq < ctrlSeq && leaseGen < ctrlGen`），另 `17` 笔为 `bind`（gen 19）后紧跟 `resume`（gen 20，`seq 36557`）期间到达服务端并在 `resume` 后以活跃 gen 20 合法领取（`claimSeq > 36557 && leaseGen = 20`），非法线性化 = **`0`**。
  - `cold` 覆盖 1 个暂停窗（gen 2 → 3）：严格后发派发共 `70` 笔，**成功数 = `0`**；并发重叠区 `39` 笔中 `4` 笔成功，全部严格序列化于暂停提交之前，违例 = **`0`**。
  - 同期不派发本地写入（`local_save_hot`/`local_save_cold`）在阻断窗内发起 `5,365` 笔、**成功 `5,365` 笔（100%）**，验证暂停/解绑仅阻断派发、不影响本地保存。

### ② 过期/旧代次/取消/解绑/撤权零交付 — **PASS**
- **`submitted` 租约逐笔核对**：`hot` `13,563` 笔、`cold` `16,416` 笔，全部满足提交时刻 `device_events` 权威态 `state='active'`、`(device, generation)` 精确匹配、`outcome='submitted'`、`cancelled IS NULL`、`launched IS NOT NULL`、`ended <= expires`、`claimSeq < launchSeq < submitSeq`；违例 = **`0`**。
- **`discarded` 与 `cancelled` 租约零落账**：`hot` `3,411` 笔 `discarded`（`stale=2,534`, `paused=658`, `unbound=211`, `forbidden=8`；含 `10` 笔 `cancelled` 与 `9` 笔未启动丢弃）、`cold` `2,993` 笔 `discarded`（`stale=2,965`, `paused=23`, `forbidden=5`；含 `5` 笔未启动丢弃）——全部 `agent_calls.receipt IS NULL`、`state !== 'completed'`、在 `receipts`/`versions`/`reviews`/`revisions` 中零对应记录（`discardedDeliveries = 0`, `cancelledDeliveries = 0`）。
- **全部交付记录反向溯源**：
  - `reviews`（hot `8,832` + cold `10,779` = `19,611`）：100% 溯源至有效 `submitted` 租约（违例 = `0`）。
  - `versions`（hot `21,382` = `4,037` 助手 `organize` + `17,345` 本地保存；cold `17,944` = `4,888` 助手 `organize` + `13,056` 本地保存）：全部助手提交 100% 溯源至有效 `submitted` 租约，全部无 `agent_calls` 版本均为合法 `save-*`/`seed-*` 本地保存（违例 = `0`）。
  - `receipts`（hot `30,214` + cold `28,723` = `58,937`）：零孤立回执（违例 = `0`）。
- **边界核查记录（非缺陷）**：`hot` 中有 1 笔 `review` 调用（〔合成标识已省略〕, 〔合成标识已省略〕）其租约于 `seq 36416`（`unbind seq 36419` 之前 6ms）合法完成 `submitted` 进入 `agent_calls.state='ready'`，随后在 `unbind` 后终态落账阶段被服务端拦截返回客户端 `409 stale`，库内 **0 回执、0 复核**，无越权/解绑后交付。另 `hot` `693` 笔、`cold` `749` 笔 `rewrite` 租约 `submitted` 均属仅生成改写预览未应用的 `task.revise`（`revisions = 0`），符合协议预期。

### ③ 同键重试零重复 — **PASS**
- 聚合全部成功带键请求：按 `(site, actor, opFamily, requestKey)` 与 `(site, actor, requestKey)` 双维度共核对 `60,433` 个唯一键（其中 `92` 个重放键共承接 `45,584` 次 `ok=true` 请求）——唯一 `receiptId`/`versionId`/`reviewId`/控制态违例 = **`0`**，同键异 `payloadHash` 成功数 = **`0`**。
- 替身见证唯一标签核对：`witness-hot` `16,961` 个带标签 `start`、`witness-cold` `19,400` 个带标签 `start`，重复标签数均为 **`0`**。
- 冲突载荷拦截：`reject_key_conflict` `17,370/17,370` 全部返回 `conflict`（0 放行）；`burst_conflict_key` `16/16` 冲突请求全部返回 `conflict`（0 放行）。

### ④ 已确认记录与已有历史零丢失 — **PASS**
- 客户端成功回执逐笔回查 SQLite：
  - 控制回执 `8,449` 笔 → 100% 命中 `device_events.receipt` 且 `(device, generation, state)` 一致（缺失 `0`，失配 `0`）。
  - 业务回执 `145,355` 笔 → 100% 命中 `receipts.id`（缺失 `0`）。
  - `versionId` `95,992` 笔 → 100% 命中 `versions.id`（缺失 `0`）。
  - `reviewId` `56,696` 笔 → 100% 命中 `reviews.id`（缺失 `0`）。
  - `task.revise` 成功预览 `1,442` 笔 → 100% 命中 `revision_previews` 与 `agent_calls`（缺失 `0`）。
- 零悬空/未结记录：双库 `device_leases WHERE ended IS NULL OR outcome IS NULL` = **`0`**，`agent_calls WHERE state IN ('processing','unknown')` = **`0`**，`revision_jobs WHERE state IN ('processing','unknown')` = **`0`**；`local_device` 终态与 `device_events` 终态 100% 一致，冷重启后全表行数零丢失。
- 账本与数据库复核计数完整对平：`hot` `reviews = 8,832`（`8,825` `dispatch_hot` + `4` 基线 + `1` `recovery_review` + `2` 活跃期内正常续租提交的 `held-c50-c2` / `held-c1000-c6`）；`cold` `reviews = 10,779`（`10,754` `dispatch_cold` + `4` 基线 + `20` `cross_mcp_dispatch` + `1` `recovery_review`）。

### ⑤ 受理先于执行确认真实性（依 `msg-redacted` 附记）— **PASS**
- 以可证提交序 `device_events.seq` 逐笔校验双库全部 `41` 条 `confirmed` 事件（`hot` `38` 条、`cold` `3` 条）：
  - `gen = 1` 均严格对应建站初始绑定且 `confirmed.at > preWal.device.accepted`；
  - `gen > 1` 均唯一匹配同 `(device, generation, state)` 的前置受理事件（`pause`/`resume`/`bind`），**100% 严格满足 `accept.seq < confirm.seq`**；
  - 耗时分布：`hot` `confirm.at - accept.at` 介于 `+26ms` 至 `+752ms`（`0ms` 同 tick 数 `0`，负值 `0`）；`cold` 介于 `+153ms` 至 `+756ms`（负值 `0`）；`unbound` 状态零伪造 `confirmed`，同 `(device, generation)` 零重复 `confirmed`。
- 客户端状态读真实性：全部 `120,638` 笔返回非空 `confirmedAt` 的客户端读记录 100% 精确匹配 `device_events` 内真实 `confirmed` 记录，**伪造数 = `0`**。
- 未确认窗口实证：
  - `client-ledger.ndjson` 中 `10` 笔 `probe_post_pause_b` 全部被 `HOT-B` 返回 `409 paused`，其中 **6 笔**直接观测到 `observedConfirmedAt === null`（gen `2, 4, 6, 8, 12, 23`），另 4 笔观测到的 `observedConfirmedAt` 与库内真实确认毫秒值逐一吻合；
  - 无 watcher 突发窗：`qa-s05-loadtest-report.json` 记录 `guaranteedUnconfirmedConfirmedAt === null && guaranteedUnconfirmedAllBRejected === true`，并由 `site-hot-final.sqlite` 的 `device_events` `seq 51005`（`burst-unconfirmed-pause-93735-167220`, gen 50, `paused`）→ `seq 51006`（`confirmed`, `+58ms`）→ `seq 51007`（`resume`, gen 51）且 `[51005, 51007)` 区间内 `claim = 0` 独立印证。
  - *非阻断记录（测试脚本日志粒度）*：`burst-unconfirmed-pause-93735-167220` 本身及该子窗探针未写入 `client-ledger.ndjson`，但已由 SQLite `device_events` 权威事件流与 `qa-s05-loadtest-report.json` 及账本内 6 笔 `observedConfirmedAt === null` 探针共同证实，不构成产品缺陷。

### ⑥ 越权写入与脱敏零泄密 — **PASS**
- **越权拦截 100%**：
  - `reject_nonowner_control`：`8,463/8,463` `forbidden`（0 成功）
  - `reject_assistant_control`：`7,667/7,667` `forbidden`（0 成功）
  - `reject_cross_read`：`2,844/2,844` `forbidden`（0 成功）
  - `cross_cli_reject`：`20/20` `forbidden`（0 成功）；`cross_mcp_reject`：`20/20` `forbidden`（0 成功）
  - 全局核查：所有 `ok=true` 的 `device.control*` 与 `device.status` 请求以及双库全部 `device_events` 控制写事件均 100% 仅由对应站点机主（hot=`a`、cold=`b`）发起（非机主成功数 = **`0`**）。
- **预启动 superseded `task.revise` `forbidden` 逐笔查库（共 `13` 笔：hot `8` + cold `5`）**：
  - 全部 13 笔均逐一在 SQLite 与替身日志核实满足：`revision_previews.expires < 0`（已被新预览取代）、`device_leases.launched IS NULL`（未启动替身）、`device_leases.outcome = 'discarded'`、`device_events.reason = 'forbidden'`、`agent_calls.receipt IS NULL`、`agent_calls.state = 'cancelled'`、`revision_jobs.state = 'failed'`、`receipts` 0 行、替身 0 启动。其余非预期 `forbidden` = **`0`**。
- **零泄密扫描**：`client-ledger.ndjson`（`leaked=true` 标志及原文扫描）、`witness-hot.ndjson`、`witness-cold.ndjson`、`qa-s05-loadtest-report.json`、`loadtest-stdout.log` 及双库 `device_events` / `reviews.answer` 均对 `CANARY_PRIVATE_BODY_S05_QA_9F42A`、`CANARY_` 及双库 `local_device.credential` 做全量扫描，命中数全部为 **`0`**。

### ⑦ 替身见证 1:1 对账 — **PASS**

| 指标 | `hot`（`witness-hot.ndjson`） | `cold`（`witness-cold.ndjson`） |
|---|---:|---:|
| 见证日志总行数 | `33,930` | `38,808` |
| `witness.starts` | `16,965`（review `9,408` / rewrite `3,267` / organize `4,290`） | `19,404`（review `10,794` / rewrite `3,718` / organize `4,892`） |
| `device_leases (launched IS NOT NULL)` / `device_events (launch)` | `16,965` / `16,965`（**精确相等**） | `19,404` / `19,404`（**精确相等**） |
| `witness.dones` + `witness.sigterms` | `16,955` + `10` = `16,965`（**精确相等**） | `19,404` + `0` = `19,404`（**精确相等**） |
| 带 `QA_TAG` 见证映射到库内已启动租约 | `16,961 / 16,961`（未映射 `0`，操作失配 `0`，重复 `0`） | `19,400 / 19,400`（未映射 `0`，操作失配 `0`，重复 `0`） |
| 无标签见证对应基线复核 | `4 / 4`（`seed-hot-review-0..3`） | `4 / 4`（`seed-cold-review-0..3`） |
| 孤立结束 / 未闭合启动 / 未被见证的已启动租约 | `0` / `0` / `0` | `0` / `0` / `0` |
| 真实生命周期事件实证 | `renew=13`、`renew-denied=12`（paused `4` + unbound `8`）、`cancel=10`、`sigterm=10`（与 10 笔取消租约 **1:1 匹配**） | `discarded=2,993`（stale `2,965` + paused `23` + forbidden `5`） |

---

## 四、证据边界声明

- **本次独立核账已证实层**：真实 SQLite WAL 终态持久化、双进程控制代次状态机、三源（客户端账本 × 无网 C 替身见证 × SQLite 只读终态库）逐笔一致性、1,000 并发持续 >60s 混合读写与同步突发竞态。
- **未涵盖边界（按原卡口径不代签）**：本任务仅对压测与替身三源证据做只读交叉复算，不替代真实外部 LLM 推理质量、物理真机触控或云端 PostgreSQL 验收。
