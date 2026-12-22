# S05 独立验收报告（Mac mini · 冻结提交 `62809ee1`）

- **验收角色**：常驻 QA（统筹、独占默认 WAL 分档并发压测、首次核账、分歧复验与最终裁决）+ 7 名独立 `Gemini Neon XHigh` Orca 托管并行复核成员（`s05-rev1` 至 `s05-rev7`）
- **验收日期**：2026-12-22
- **唯一工程**：`../../../..`（全程只读未改动源码、审批或用户数据）
- **冻结基线核验**：
  - 冻结提交：`62809ee1a0f71cab17e99e49abbfd48982d1f466`
  - 唯一父版：`98e7166a190db83f119c0b7f0bfc030d76882893`
  - 受测树：`35cb63fac6b133b61854c42245fcaf54c1801f45`
  - `team/当前任务.md` SHA-256：`02d96e95772997f193909e53909778577dd816466750471a3e44c86977c87075`
  - `prep/s05/INDEX.md` SHA-256：`5d6598188d93239fab60c4add9a05f5ca2dcaf893f7d59aa8cdc0f69ea6e01ce`（含 `msg-redacted` 附记）
- **总证据目录**：`../../s05-62809ee1-macmini/`

---

## 一、最终裁决：**不通过（FAIL · 仅 1 项 `S05-A5` 既有回归测试适配缺陷，产品运行时与千并发核账 0 缺陷）**

| 验收维度 | 结论 | 关键实测依据 |
|---|---|---|
| `S05-A1` · 整卡集成 | **PASS** | 暂停前 7 路 `assisted`/`revision` 全通；无 watcher 未确认窗（`confirmedAt=null`）进程 B 100% 拒派（零替身启动）；真实确认严格晚于受理序；暂停不自动取消在途；显式取消、恢复新代次、解绑旧权失效、重绑保持暂停、租约过期、三阶段重验、授权开关与设备暂停分离全部通过（`rev1`/`rev2`）。 |
| `S05-A2` · 无界面与授权 | **PASS** | HTTP / 真实 CLI（`src/cli.ts`） / 受限 stdio MCP（`src/mcp.ts`）31 步同构等价 100% 一致；跨入口同键幂等与 27 次异载荷冲突全过；非机主/助手/未登录/过期会话/受托自批/旧代次候选交付全部拒收（0 写入、0 泄露）；`BC_DEVICE_OWNER=b` 动态机主与四类操作隔离全过（`rev3` 20/20 全绿）。 |
| `S05-A3` · 中断与恢复 | **PASS** | 默认 WAL 单/双进程三态（未确认暂停、已确认暂停、已解绑）冷重启约束不解除、历史 7 表 SHA-256 不变；强断 socket 丢响应跨 A/B/CLI/MCP/冷重启原键幂等零重复；16 路同键/异载荷并发通过；`binding.ts` 11 类密钥故障/篡改全 fail-closed；写失败回滚与 `SIGKILL` 无半写（`rev4`）。 |
| `S05-A4` · 界面与独立观察 | **PASS** | 真实 Google Chrome `159.0.8154.113` 桌面 1280×800（鼠标+键盘）与窄屏 390×844（`hasTouch: true` 触控模拟，明确非物理真机）从空账号 8/8 路径全过，32 张脱敏截图、进程 B 探针与只读 SQLite 交叉核对一致，未确认暂停绝不显示已确认或进程强杀（`rev5`）。 |
| **`S05-A5` · 已有与新增回归及查重** | **FAIL（1 项回归测试适配阻断）** | 开工查重 45 文件 **PASS**（0 重复实现，正常/暂停/解绑/断开 10 项确定性操作全可用）；`pnpm check` / `pnpm build` / `pnpm test:headless`（44 文件 **708/708**） / 10 个升级套件（**113/113**） / 34 项历史审计器 schema v10 篡改抽检（**34/34**）全绿；**阻断项 `S05-A5-01`**：冻结提交内既有回归 `tests/b042.browser.ts:344-433` 漏加 `await initialObservation(site.db)`，独立复现 **8/8 必现失败**（`rev6` 5/5 + 常驻 QA 3/3）。 |
| `S05-A6` · 回退 | **PASS** | 真实父版 `98e7166a`（schema v9 WAL 与 DELETE）升级至 v10 WAL 均通过只读预检并生成逐字节一致 `before-s05-*.sqlite` 备份，历史零损、`ready` 保留、`processing` 零二次执行；6 类异常拒启防静默建空库；双进程“先停派发→保留控制记录→核清在途至 0→再恢复→旧迟答拒污染”回退演练全过（`rev4`）。 |
| `S05-R01` · 撤权与派发竞争（含 `architecture-runner` 等效项） | **PASS** | 30 轮双进程并发竞争（720 笔请求，10 轮真实半截分裂）：240/240 严格后发拒派、275/275 停用前预领迟答全部丢弃零落账、278:278 替身见证 1:1 闭合、30/30 轮历史零损；另在压测 Burst C 经 10 轮 240 笔并发 + 保证未确认窗实证零违例（`rev2` + 常驻 QA）。 |
| **默认 WAL 千并发压测与三源逐笔核账** | **PASS** | 常驻 QA 独占执行：预热(10s) → 50(16s) → 200(16s) → 500(16s) → **1,000 实际同时在途持续 62.002s**（完成 `205,623` 请求，3,316.4 RPS，P95 `964.93ms`，0 超时，0 非预期错误），累计 **`373,910` 业务请求**（客户端账本 **`380,451`** 笔）；4 项同步突发、CLI(60)/MCP(60) 交叉、停压恢复(`66ms`)与冷重启三端复读全过；常驻 QA 与 `s05-rev7` 双重独立三源核账 **0 违例**。 |

---

## 二、阻断缺陷（集中汇总，仅 1 项）

### `S05-A5-01` · 冻结提交内既有回归测试 `tests/b042.browser.ts` 漏适配初始设备确认导致 100% 稳定失败

- **原卡条款**：`S05-A5`（已有与新增回归：`验收记录.csv` L73；`team/当前任务.md`「回归、默认 WAL 压测及逐笔核账同版通过再签收」）。
- **定位**：`tests/b042.browser.ts:344-433`（`F50/F53 · shared source, duplicate titles, stale reselect, long text, revoked live session`，L373 捕获 `baseline = inspect()`，L401 或 L433 触发 `delta(baseline, inspect(), ...)` 失败；同文件 L115 `S16-A1/A4` 亦未显式等待 `initialObservation`，仅因前序 UI 建稿耗时 >750ms 未暴露）。
- **最小复现与原始证据（8/8 必现，100% 复现率）**：
  ```bash
  source $BOTCAMP_ENV
  cd ../../s05-62809ee1-macmini/repo-qa-loadtest
  pnpm build && node --test tests/b042.browser.ts
  ```
  - `s05-rev6` 连续 5 轮独立复现：**5/5 失败**（退出码 `1`，每次均在 `tests/b042.browser.ts:401` 抛 `AssertionError [ERR_ASSERTION]: device_events: 1 !== 0`，日志 `rev6-evidence/09-b042-browser-race-repro.log`），2 并发逐文件执行 `tests/*.browser.ts` 同样失败（`rev6-evidence/08-per-file-matrix.json`）。
  - 常驻 QA 独立再跑 3 轮：**3/3 失败**（第 1、3 轮在 L401 抛 `device_events: 1 !== 0`，第 2 轮在 L433 抛 `device_events: 7 !== 6`）。
- **根因**：S05 在 `src/native.ts:99-111` 新增 `750ms` `watch(db)` 自动落库初始 `confirmed` 事件（`device_events +1`），并在 `tests/b042-audit.ts:683` 对 schema 10 严格校验 `device_events` 增量。Dev 在 `tests/b043.browser.ts:182`、`tests/b043-r1.browser.ts:82`、`tests/wal-shutdown.test.ts:60` 均同步加入了 `await initialObservation(site.db)` 等待初始确认落库后再抓基线，但**遗漏了 `tests/b042.browser.ts`**。由于 `F50/F53` 采用同步 `seed(dir)` 造数，单文件或低并发执行时 Chrome 登录快于 750ms，导致 `watch(db)` 在 `baseline` 之后写入 `confirmed` 使回归断言稳定失败（仅在高并发全量 `pnpm test:e2e` 下被 CPU 拖慢掩盖）。
- **实际影响定性**：**非产品运行时缺陷**（产品本身无误写、无失权、无不可恢复状态、无账本失真）；**属于冻结提交内既有回归套件适配缺失**，导致定向运行既有 B04.2 浏览器回归 100% 红灯。
- **最小修复建议**：在 `tests/b042.browser.ts` 取 `baseline = inspect()` 之前（L373 及 L115）与 `tests/b043.browser.ts:182` 一致补齐 `await initialObservation(site.db)`，无需修改产品运行时代码；修复冻结新提交后按同标准全量独立复验并独占重跑千并发压测与逐笔核账。

---

## 三、测试环境边界与非阻断观察（明确单列，不作阻断）

### 1. 隔离导出环境边界（非产品缺陷）
- `tests/network-legacy.browser.ts` 依赖 `git rev-parse --show-toplevel` 解包历史提交 `4a2460d3`；在剥离 `.git` 的纯归档导出目录直接跑 `pnpm test:e2e` 时失败 1 项，传入只读 `GIT_DIR=.../git-mirror.git GIT_WORK_TREE=...` 后 **1/1 PASS**（10 个 `tests/*-upgrade.ts` 同样 **113/113 PASS**）。

### 2. 非阻断观察（共 6 条，不涉及误写/失权/不可恢复状态/账本失真）
1. **OBS-1（`src/device.ts:53`、`src/schema.ts:393`）**：`bind` 或 schema 10 升级若在 `provision(db)` 写盘后遭遇 SQLite 写入回滚，数据库 100% 原子回滚且重试恢复正常，但磁盘会残留 1 个未被 `local_device` 引用的 `0o600` 孤儿 `device-<uuid>.token` 文件（不可被利用，建议后续回滚分支 `rmSync` 清理；`rev1`/`rev4` 复证）。
2. **OBS-2（`src/lease.ts:144-155`）**：`runLeased` 在 `BEGIN IMMEDIATE` 写锁内同步执行 `mkdtempSync` + `execFile` + `stdin.end` 以消除 TOCTOU 窗口；实测 1,000 并发下 P95 `964.93ms`、0 `SQLITE_BUSY`，功能与压测均通过，记作架构权衡观察（`rev1`）。
3. **OBS-3（`src/lease.ts:65` vs `src/revision.ts:606`）**：同会话并发 `task.revise` 预览若在 `claim` 提交与 `runLeased` 启动之间的 <1ms 窗口被新预览取代，`lease.ts` 拦截零启动并返回 `403 forbidden`（启动后取代则返回 `409 stale`）；压测中共出现 13 笔（hot 8 / cold 5），均经 `rev7` 逐笔核实 `revision_previews.expires < 0 && launched IS NULL && receipt IS NULL`，零误写（常驻 QA + `rev7`）。
4. **OBS-4（`src/agent.ts` 关授权与 `src/lease.ts` 续租事件原因字段）**：在途期间撤销账号助手授权会先将 `agent_calls.state='cancelled'`，续租日志 `device_events.reason` 记为 `forbidden`，而 HTTP 响应正确返回 `503 disconnected` 且零交付；同理，先暂停再显式取消在途时因 `check()` 优先检查设备暂停态，最终 HTTP 响应为 `409 paused` 且零交付（`rev2`/`rev3`）。
5. **OBS-5（`web/DeviceSettings.tsx` 全断网瞬间与弹窗滚动）**：`device.control` 丢回执且紧随的 `device.status` 刷新亦同时断网时，组件先提示「设备状态暂时无法核实，请刷新」，`pending` 原请求保持在内存中，网络恢复刷新后「核对原请求」按钮复现并复用原键幂等复核；390×844 窄屏展开解绑二次确认时底部「停用助手」需在弹窗内纵向滚动，所有设备控制按钮无遮挡且水平溢出为 0（`rev5`）。
6. **OBS-6（`src/client.ts` 15s 超时与 `src/native.ts` 60s 超时差值、`SIGKILL` 留空租约、`EditDialog.tsx` 重复错误码数组、`lucide-react` `"use client"` 打包提示）**：均不影响原卡正确性或恢复能力（`rev1`/`rev3`/`rev4`/`rev6`）。

---

## 四、默认 SQLite WAL 独占并发压测与三源独立逐笔核账汇总

### 1. 压测环境、配置与压力抵达层级
- **隔离站点（默认 WAL，经正式 `src/setup.ts` 初始化，严禁手工补打 WAL）**：
  - 热设备站 `site-hot`（机主 `a`，双独立 `src/server.ts` 进程 `HOT-A` / `HOT-B`）：全程高频承受 `pause` / 未确认窗探针 / `confirmed` / `renew` / `cancel(SIGTERM)` / `resume` / `unbind` / `bind` 混合控制竞态与读写。
  - 冷设备站 `site-cold`（机主 `b`，`BC_DEVICE_OWNER=b`，双独立 `src/server.ts` 进程 `COLD-A` / `COLD-B`）：稳定保持高吞吐授权读写、派发、重放与越权拦截，并于 `c200` 穿插一次完整暂停/确认/恢复闭环。
- **执行替身与随机种子**：外层 `/usr/bin/sandbox-exec -p '(version 1) (allow default) (deny network*)'` 封装编译型 C 替身 `scripts/qa-s05-stub-bin` + 惰性 `inert-helper`；固定随机种子 `SEED=2026122205`；单虚拟客户端 1 对 1 预建保活连接（分批 40 条/批，每服务 10 条 ≪ macOS `kern.ipc.somaxconn=128`）。
- **每档压力实际抵达层级**：HTTP / 真实 CLI / 受限 stdio MCP → `api.ts`/`device.ts`/`assisted.ts`/`revision.ts` 鉴权与业务服务 → `lease.ts` 领取/续租/提交 → SQLite WAL（`BEGIN IMMEDIATE`）持久化 → 外层 `sandbox-exec` 禁网 C 进程替身。
- **压测设施诊断留痕（透明记录，不掩盖历史运行）**：
  - Run 1（`loadtest-evidence/run1-client-sockethop/`）：发压端随机在 A/B 间跳连导致空闲 socket 每 5s 触发 Node `keepAliveTimeout` 批量重连冲击 `somaxconn=128`，产生 532 次客户端 `ECONNRESET` 与 24 次 `ETIMEDOUT`（0 服务端崩溃、0 `SQLITE_BUSY`、12 项业务账本硬断言全 0 违例）。
  - Run 2（`loadtest-evidence/run2-ramp-syn-timeout/`）：固定节点映射清零全部 `ECONNRESET`，但在 800 并发已饱和时热拉起后 200 条新 TCP 连接触发 macOS SYN 退避超时（509 次，110/110 抽检在服务端均于连接完成后 677ms 内正常落库，13 项业务硬断言全 0 违例）。
  - **正式验收 Run 3（`loadtest-evidence/qa-s05-loadtest-report.json`）**：采用安静分批预建连接后释放 1,000 虚拟客户端，全程 **0 超时、0 连接重置、0 非预期错误、0 账本违例**。

### 2. 正式 Run 3 分档实测指标（累计 `373,910` 稳态请求 / `380,451` 客户端账本总笔数）

| 档位 | 目标并发 | 实测持续(s) | 峰值在途 | 均值在途 | 完成请求 | 吞吐(RPS) | 成功 | 预期拒绝 | 非预期/超时 | P50(ms) | P95(ms) | P99(ms) | Max(ms) | 排队 P95(ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `warmup` | 100 | 10.001 | 100 | 100.0 | 26,934 | 2,693.1 | 23,453 | 3,481 | **0 / 0** | 15.16 | 144.68 | 287.41 | 784.85 | 0.06 |
| `c50` | 50 | 16.000 | 50 | 50.0 | 47,241 | 2,952.6 | 40,650 | 6,591 | **0 / 0** | 5.77 | 70.78 | 175.32 | 628.52 | 0.06 |
| `c200` | 200 | 16.001 | 200 | 200.0 | 47,171 | 2,948.0 | 39,999 | 7,172 | **0 / 0** | 35.97 | 234.74 | 392.22 | 949.49 | 0.06 |
| `c500` | 500 | 16.000 | 500 | 500.0 | 46,941 | 2,933.8 | 39,571 | 7,370 | **0 / 0** | 105.01 | 509.85 | 873.47 | 1,930.85 | 0.06 |
| **`c1000`** | **1,000** | **62.002** | **1,000**（全入口 **1,003**） | **1,000.0**（扫描线 `999.86`） | **205,623** | **3,316.4** | **169,788** | **35,835** | **0 / 0** | **222.86** | **964.93** | **1,424.33** | **2,106.24** | **0.06** |

- **`c1000` 预期拒绝明细（全部符合业务契约）**：`forbidden: 10,339`、`conflict: 9,603`、`stale: 8,542`、`unbound: 3,708`、`paused: 3,643`。
- **`c1000` 峰值 10 秒窗持续读写**：6 个完整 10 秒窗 + 2s 尾窗中，每 10 秒均稳定完成 `16,899–21,637` 次成功读、`4,670–5,157` 次成功落库写、`3,561–4,670` 次成功重放、`5,019–7,352` 次预期拒绝，**0 非预期错误**。
- **资源与 WAL 稳态**：峰值期 4 台服务进程每进程 RSS 稳定于 `295–325 MB`（发压端 `336 MB`），单进程 CPU `14%–75%`；压前、压后、冷重启三次 `PRAGMA journal_mode=wal`、`integrity_check=ok`、`foreign_key_check=0`（压后库大小 `hot 82.12MB / WAL 5.44MB`，`cold 83.61MB / WAL 5.25MB`）。
- **高压三端交叉**：CLI `60/60`（`40 ok + 20 expectedReject + 0 unexpected`）、stdio MCP `60/60`（`40 ok + 20 expectedReject + 0 unexpected`）。
- **4 项同步突发全部通过**：① 同键暂停 32/32 → 唯一 `receiptId` 与唯一 `generation`；② 同键异载荷（16 `resume` vs 16 `unbind`）→ 16 胜出同回执 + 16 `conflict`；③ `S05-R01` 10 轮×24 并发（240 笔）+ 无 watcher 保证未确认窗（`confirmedAt=null`）→ 0 暂停后放行；④ 解绑 vs 6 笔在途持单 → 6/6 拒交 `unbound`、0 泄漏。
- **停压恢复与冷重启**：停压后 `inFlight = 0 / 0`，双站正常业务恢复耗时 **`66 ms`**；彻底停服冷重启 4 进程后，HTTP / CLI / MCP 三端复读恢复记录与基线 100% 一致。

### 3. 三源双重独立逐笔核账结果（常驻 QA + `s05-rev7` 独立只读复算均 **0 违例**）
- **数据源规模**：`client-ledger.ndjson`（`380,451` 行，`199.76 MB`）× `witness-hot.ndjson`（`33,930` 行）+ `witness-cold.ndjson`（`38,808` 行）× `site-hot-final.sqlite`（`86.16 MB`）+ `site-cold-final.sqlite`（`87.70 MB`），核账前后 5 文件 SHA-256 逐字节不变。
- **关键对账数字**：
  - 暂停/解绑后新派发：`0`（`36,383` 次 `claim` 与 `8,046` 笔严格后发窗零违例；同期 `5,365` 笔本地保存 100% 可用）。
  - 过期/旧代次/取消/解绑/撤权交付：`0`（`29,979` 笔 `submitted` 全合法；`6,404` 笔 `discarded` 含 `10` 笔取消零落账）。
  - 同键重试重复与冲突放行：`0`（`60,433` 唯一键零重复、`17,370 + 16` 冲突零放行）。
  - 已确认记录与已有历史丢失：`0`（`8,449` 控制回执 + `145,355` 业务回执 + `4+4` 基线版本/复核/回执 100% 留存，零悬空租约）。
  - 确认顺序与防伪造：`0` 违例（`41` 条 `confirmed` 全部 `accept.seq < confirm.seq`，`120,638` 笔状态读零伪造，6 笔热探针与 1 次无 watcher 突发窗实证 `confirmedAt === null` 仍 100% 拒派）。
  - 越权写入与泄密：`0`（`19,014` 笔越权 0 成功，13 笔预启动 superseded `revise` 全核实未启动未落账，零 canary/凭据泄露）。
  - 替身见证 1:1 闭合：hot `16,965 starts = 16,955 dones + 10 sigterms === 16,965 launchedLeases`（含 `renew=13`、`renew-denied=12`、`cancel=10` 与 `sigterm=10` 精确 1:1）；cold `19,404 starts = 19,404 dones === 19,404 launchedLeases`。

---

## 五、并行方式、参与人数、生效档位与分工明细

- **实际并行模式**：当前会话为邮件唤醒会话，平台原生 `/swarm` 不可用，严格按 `QA-交验执行约定.md` 采用 **同档 Orca 托管并行成员**（`orca orchestration worker-start --agent antigravity --model gemini-4-neon-xhigh`），全部 7 名成员均经 `orca orchestration worker-show --dispatch <id> --full --json` 逐一核实生效为 `antigravity / gemini-4-neon / xhigh`（留档于 `evidence/worker-show-rev1..7.json`）。
- **人数统计（严格区分累计与同时在跑）**：
  - 参与总人数：常驻 QA 1 名 + 独立托管复核成员 **7 名**（共 8 角色，两批执行：第一批功能/审查/回归 6 名同时并行，第二批独占压测后只读复算 1 名）。
  - 可核实的峰值同时在跑托管成员数：**6 名**（`rev1`–`rev6` 于 20:18–20:29 同时 `live / working`）。

| 成员 | Dispatch ID | 核验生效档位 | 职责分工 | 结论 | 证据报告 |
|---|---|---|---|---|---|
| `s05-rev1` | `ctx-redacted` | `gemini-4-neon / xhigh` | 开工查重（45 文件）、双轴静态审查、正常/暂停/解绑/断开多态动态验证 | PASS（0 阻断，3 观察） | `rev1-evidence/REPORT.md` |
| `s05-rev2` | `ctx-redacted` | `gemini-4-neon / xhigh` | `S05-A1` 整卡集成、`S05-R01` 30 轮双进程竞态、`architecture-runner` 等效实测 | PASS（0 阻断，2 观察） | `rev2-evidence/REPORT.md` |
| `s05-rev3` | `ctx-redacted` | `gemini-4-neon / xhigh` | `S05-A2` HTTP/CLI/stdio MCP 31 步等价、幂等、权限与 `BC_DEVICE_OWNER=b` | PASS（20/20，0 阻断） | `rev3-evidence/REPORT.md` |
| `s05-rev4` | `ctx-redacted` | `gemini-4-neon / xhigh` | `S05-A3` 三态冷重启/丢响应/16 路并发/11 类密钥故障 & `S05-A6` v9 升级与回退演练 | PASS（4/4，0 阻断） | `rev4-evidence/REPORT.md` |
| `s05-rev5` | `ctx-redacted` | `gemini-4-neon / xhigh` | `S05-A4` 真实 Chrome 桌面 1280×800 与窄屏 390×844 触控模拟及进程 B 独立观察 | PASS（8/8 双屏，32 截图） | `rev5-evidence/REPORT.md` |
| `s05-rev6` | `ctx-redacted` | `gemini-4-neon / xhigh` | `S05-A5` 构建、708 无界面/113 升级/193 浏览器回归与 34 项历史审计器篡改抽检 | **发现阻断 `S05-A5-01`** | `rev6-evidence/REPORT.md` |
| 常驻 QA | 当前会话 | `Gemini Neon (XHigh)` | 冻结核验、统筹、独占默认 WAL 千并发压测、首次核账、复现 `b042.browser.ts`（3/3 必败）与终裁 | **总裁决 FAIL（待修 `S05-A5-01`）** | `evidence/S05-QA-MacMini-独立验收报告-62809ee1.md` |
| `s05-rev7` | `ctx-redacted` | `gemini-4-neon / xhigh` | 独立零复用只读脚本交叉复算 380,451 客户端账本 + 72,738 见证 + 双 WAL 库 | PASS（0 违例） | `rev7-ledger-evidence/REPORT.md` |

---

## 六、真实链路、替身边界与未测范围分列

1. **真实业务与持久化层（已实测）**：本机回环隔离站点、官方 `src/setup.ts` 初始化的默认 SQLite WAL、真实 `src/server.ts` 单/双进程（压测 4 进程）、真实 HTTP / `src/cli.ts` / `src/mcp.ts` stdio MCP、真实 Google Chrome `159.0.8154.113` 渲染构建产物 `dist/`、真实 `parent-base`（v9）→ 冻结版（v10）升级与回退、真实 `SIGTERM`/`SIGSTOP` 与文件系统权限校验。
2. **协议与外层进程替身层（已实测，仅证协议与控制链路）**：macOS `sandbox-exec (deny network*)` 无网无密钥可执行替身（含 C 压测替身与 Node 专项替身）+ 惰性 `inert-helper`，独立见证日志 1:1 校验进程启动、隔离环境、延迟、中止与迟交拒收；**不代签**真实外部模型质量或云端账号登录。
3. **本卡未测范围（单列，不代签）**：真实外部 LLM 推理质量与计费、真实用户云端/CLI 登录凭据、物理手机真机（iOS/Android）触控（`rev5` 窄屏为桌面 Chrome 模拟触控）、多机发现与远程配对（S18）、云端 PostgreSQL 17 / 多区域部署。

---

## 七、可重跑入口与资源清理结果

### 1. 可重跑隔离入口（均保留于 `../../s05-62809ee1-macmini/`）
- 独占千并发压测 + 首次核账：`source $BOTCAMP_ENV && node ../../s05-62809ee1-macmini/scripts/qa-s05-loadtest.mjs && node ../../s05-62809ee1-macmini/scripts/qa-s05-ledger-audit.mjs`
- 独立只读复算：`source $BOTCAMP_ENV && node ../../s05-62809ee1-macmini/rev7-ledger-evidence/rev7-independent-audit.mjs`
- 阻断缺陷最小复现：`source $BOTCAMP_ENV && cd ../../s05-62809ee1-macmini/repo-qa-loadtest && pnpm build && node --test tests/b042.browser.ts`
- 各专项独立脚本与报告：`rev1-evidence/` 至 `rev6-evidence/`、`rev7-ledger-evidence/`、`loadtest-evidence/`、`ledger-audit/`。

### 2. 资源清理核实
- 7 名托管复核成员（`ctx-redacted`、`ctx-redacted`、`ctx-redacted`、`ctx-redacted`、`ctx-redacted`、`ctx-redacted`、`ctx-redacted`）全部已结束并释放资源。
- 已清理本次冗余隔离源码副本（`repo-rev1`–`repo-rev6`、`base`、`parent-base`、`worker-evidence`）及临时运行站点目录（`site-qa-s05-hot`、`site-qa-s05-cold`、`loadtest-evidence/stubs`、`rev5-evidence/site-*`），仅保留脱敏原始证据、报告、只读快照、`git-mirror.git` 与 1 份干净冻结副本 `repo-qa-loadtest` 供一键复现。
- 主仓 `../../../..` 全程只读未改动（`HEAD = 62809ee1a0f71cab17e99e49abbfd48982d1f466`，`tree = 35cb63fac6b133b61854c42245fcaf54c1801f45`）；本次验收自启服务、替身进程、浏览器与监听端口残留均为 **0**。
