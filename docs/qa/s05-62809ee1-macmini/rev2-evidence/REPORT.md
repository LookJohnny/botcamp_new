# S05 独立复核报告 #2（s05-rev2）：S05-A1 整卡集成、S05-R01 双进程竞态与 `architecture-runner` 等效实测

## 0. 复核元数据与裁决结论

- **结论**：**通过（PASS）— 本项复核范围内未发现阻断缺陷（0 项阻断缺陷，2 项非阻断观察）**
- **复核范围**：原卡 `S05-A1`（站点受理与设备确认先后、完整控制状态机、三阶段鉴权与授权开关分离）、`S05-R01`（双进程撤权与派发竞争 30 轮线性化逐笔审计）及历史审查缺失路径 `tests/architecture-runner.test.ts` 等效实证。
- **冻结基线**：
  - 交付提交：`62809ee1a0f71cab17e99e49abbfd48982d1f466`
  - 父提交：`98e7166a190db83f119c0b7f0bfc030d76882893`
  - 树对象：`35cb63fac6b133b61854c42245fcaf54c1801f45`
- **隔离路径**：
  - 只读待测副本：`../../s05-62809ee1-macmini/repo-rev2`（全程零修改，经时间戳与只读校验核实）
  - 独立证据目录：`../../s05-62809ee1-macmini/rev2-evidence`
- **判定基准与附记**：`prep/s05/INDEX.md`（含 `msg-redacted` 附记）、`prep/s05/01-原卡七行与S05-R01判定基准.md`、`prep/s05/02-核心边界与独立账本核对方法.md`。
- **执行环境**：macOS（Mac mini 本机回环 `127.0.0.1` 随机端口），Node `v24.23.0`，双独立未修改 `src/server.ts` 进程共享经正式 `src/setup.ts` 初始化的默认 SQLite WAL 站点（`PRAGMA journal_mode = wal`，`user_version = 10`，`PRAGMA integrity_check = ok`，`PRAGMA foreign_key_check = 0`）；外层执行替身由 `/usr/bin/sandbox-exec -p '(version 1) (allow default) (deny network*)'` 强制无网隔离并搭配不可执行/退出码为 1 的惰性 `inert-auth-helper`，独立追加见证日志 `shim-witness.ndjson`。
- **复核配置**：`model=gemini-4-neon`，`effort=xhigh`（任务 ID `task-redacted`）。

---

## 1. 可重跑脚本、执行命令与原始证据索引

### 1.1 一键重跑命令

```bash
source $BOTCAMP_ENV
node ../../s05-62809ee1-macmini/rev2-evidence/run-all.mjs
```

### 1.2 执行结果汇总（来自 `run-all-summary.json`）

| 套件 | 可重跑脚本路径 | 退出码 | 耗时 | 结果 | 原始 JSON 证据 | 外层替身见证日志 |
|---|---|---:|---:|---|---|---|
| Suite 1 | `rev2-evidence/run-suite1-site-vs-device.mjs` | `0` | 13,905 ms | `SUITE 1 PASSED` | `suite1-evidence.json` | `runtime/suite1-site-vs-device-1797942612713-05720bb8/shim-witness.ndjson`（14 行，0 错误） |
| Suite 2 | `rev2-evidence/run-suite2-state-machine.mjs` | `0` | 77,184 ms | `SUITE 2 PASSED` | `suite2-evidence.json` | `runtime/suite2-state-machine-1797942626623-b53e2d15/shim-witness.ndjson`（70 行，0 错误） |
| Suite 3 | `rev2-evidence/run-suite3-r01-race.mjs` | `0` | 19,926 ms | `SUITE 3 PASSED` | `suite3-evidence.json` | `runtime/suite3-r01-race-1797942703810-42a783c6/shim-witness.ndjson`（556 行，278 启动，0 错误） |
| 公共框架 | `rev2-evidence/lib/harness.mjs` | — | — | 无网替身、双进程管理、只读 WAL 核对器 | `run-all-summary.json` | 所有见证记录均验证 `envIsolated: true` 且无 `BC_*`/`TOKEN`/`API_KEY` 泄漏 |

---

## 2. 任务 1 实测结果：站点受理与设备确认先后（S05-A1）

原始证据：`suite1-evidence.json`。

### 2.1 暂停前全路径正常派发与交付（覆盖 `assisted.ts` 与 `revision.ts` 共 7 条路径）
- 正式 `src/setup.ts` 建站，双进程 A、B 启动后核实 `PRAGMA journal_mode=wal`、`integrity=ok`、`foreignKeyViolations=0`、`userVersion=10`。
- 非机主与未认证访问前置验证：`b`、`writer`、`reader`、`none` 访问 `device.status` 与 `device.control`（`pause`/`unbind`）全部返回 HTTP `403 forbidden`；无令牌返回 HTTP `401 unauthenticated`；`device_events` 新增写入为 `0`。
- 暂停前跨进程 A、B 实测全部 7 条进入 `requestCandidate` 的业务路径，**7/7 正常派发并交付**，外层替身见证新增启动 `witnessDelta = 7`（精确 1:1）：
  1. `assisted.ts` · `task.submit (organize)` → `ok: true`，交付 `versionId` + `receiptId`
  2. `assisted.ts` · `task.review` → `ok: true`，`outcome: "supported"`，`method: "用户授权助手"`
  3. `assisted.ts` · `task.continue (preview → confirm)` → `ok: true`，交付 `versionId` + `receiptId`
  4. `assisted.ts` · `task.shorten (preview → confirm)` → `ok: true`，交付 `versionId` + `receiptId`
  5. `assisted.ts` · `task.choose (targets)` → `ok: true`，返回 `suggestions: 1`
  6. `assisted.ts` · `task.revise (phase: 'ask')` → `ok: true`，返回 `status: "readonly"`
  7. `revision.ts` · `task.revise (mode: 'rewrite', preview → confirm)` → `ok: true`，交付 `versionId` + `receiptId`

### 2.2 执行端未确认窗口（`confirmedAt === null`）100% 阻断新派发
- **场景 1.2a（无 watcher 进程 A 受理暂停 + 进程 B 并发冲击全部 7 条路径）**：
  - 进程 A 以无 `BC_AGENT_CLAUDE` 模式运行（无 watcher），进程 B 带真实 `nativeAgent` 与 750ms watcher；在进程 B 刚完成上一轮 tick 后由进程 A 提交 `device.control pause`（`generation = 4`）。
  - 派发前 `device.status` 返回 `confirmedAt: null`；立即向进程 B 并发发送上述全部 **7 条** `assisted` + `revision` 派发请求 → **7/7 返回 HTTP `409` `{ ok: false, error: "paused" }`**。
  - 全部 7 笔拒绝返回后立刻在进程 A、B 复读 `device.status`：**两端均仍为 `confirmedAt: null`**（严格证实全部拒绝均发生在设备确认之前），外层替身新增启动 `0`，`device_leases` / `agent_calls` / `revision_jobs` 新增行数为 `0`，响应中无任何虚假已确认或已强杀进程宣称。
  - 同期非派发操作（`task.submit action:'save'`、`task.read`、`agent.info`）均保持可用（`ok: true`）。
- **场景 1.2b（HTTP `Expect: 100-continue` 在途请求体半发边界）**：
  - 在进程 B 上对 `task.submit (organize)` 与 `task.revise (rewrite)` 先发送除最后 1 字节外的全部请求体并保持挂起；进程 A 提交 `pause`（`generation = 6`，`confirmedAt === null`）后放行最后 1 字节 → 两路均返回 HTTP `409 paused`，替身启动增量为 `0`，放行完成后 `confirmedAt` 仍为 `null`。
- **场景 1.2c（无 watcher 持续轮询不伪造确认 + 补挂 watcher 真实确认 + 冷重启持久化）**：
  - 停止进程 B 后仅保留无 watcher 的进程 A，受理 `pause`（`generation = 8`）后间隔 350ms 连续轮询 `device.status` + `agent.info` 共 6 次（>2.1s），6/6 次均维持 `confirmedAt: null`（状态读取、诊断接口与时间推移均不伪造设备确认）。
  - 重新启动带真实 watcher 的进程 B 后，watcher 才回报确认：`device_events` 记录 `pause (seq=34, at=1797942618319)` → `confirmed (seq=35, at=1797942621300)`（差值 `+2981 ms`）。
  - 停止并冷重启双进程 A、B 后，`state: "paused"`、`generation: 8`、`confirmedAt: 1797942621300` 完整保留，进程 B 新派发仍返回 `409 paused`。

### 2.3 真实执行确认先后（按 `msg-redacted` 附记口径）
- 针对 `generation = 4` 暂停：SQLite `device_events` 记录 `pause`（`seq = 27`, `at = 1797942616066`, `state = 'paused'`）严格先于 `confirmed`（`seq = 28`, `at = 1797942616794`, `state = 'paused'`），`seq_pause < seq_confirmed` 且 `delta = +728 ms`，同时核实 watcher 确认期间**未启动外层替身二进制**（`shimInvokedForAck = 0`，遵循 `native.ts` 不以探测请求启动子进程的设计）。

---

## 3. 任务 2 实测结果：完整状态机、租约过期、三阶段重验与授权开关隔离（S05-A1）

原始证据：`suite2-evidence.json`。

| 验证项 | 实测设计（双进程 A/B + 无网替身） | 关键实测结果与证据 | 判定 |
|---|---|---|---|
| **2.1 暂停不自动取消在途 + 迟交拒收** | 进程 B 并发启动 `assisted`（`task.submit organize`）与 `revision`（`task.revise rewrite`）各 4.2s 长耗时替身；确认双子进程启动后由进程 A 暂停 | 暂停后等待 1.2s：A/B `device.status` 如实显示 `inFlight=2, cancelled=0`，两笔 `cancelRequested=false`；见证日志 **`SIGTERM = 0`**；跨越续租后记录 `renew-denied(paused) = 2`；自然完成后两笔迟到提交均返回 `paused`，`discarded(paused) = 2`，历史表整体 SHA-256 **100% 不变**；重放作废键返回 `stale` | **PASS** |
| **2.2 显式 `cancel`（含退出态与抗 SIGTERM 迟交态）** | (a) 先暂停再显式 `cancel`（`sigterm=exit`）；(b) 活跃态显式 `cancel`（`sigterm=late-submit`，收到 SIGTERM 后滞留 2.6s 仍吐出合法 JSON）；(c) 先暂停再显式 `cancel`（`sigterm=late-submit`）；另测伪造确认载荷 | (a) `cancel` 同代次受理、进程 B 同键重放幂等、`SIGTERM` 收到并终止；(b)(c) 均实时可见 `cancelRequested=true, cancelled=1`、见证日志同时记录 `sigterm` 与 `late-stdout`、取消后 `renew=0` 且 `device_leases.expires` 零延长、迟到提交 100% 拒绝（(b) `forbidden` / (c) `paused`）、`outcome=discarded`、历史 SHA-256 不变；伪造 `action:'confirm'`/`confirmed:true`/`credential`/缺 `callId` 均返回 `400 invalid` | **PASS** |
| **2.3 暂停再恢复新代次（`gen 7 → 8 → 9`）代次隔离** | 在 `gen 7` 生成 4 份 `ready` 未确认预览（`continue`、`shorten`、`rewrite`、受托 `writer` `rewrite`）+ 启动 2 笔 3.6s 在途调用（`assisted` + `revision`）；进程 A 暂停至 `gen 8` 并立即恢复至 `gen 9` | 4 份旧 `ready` 预览在 `gen 9` 确认全部被拒（`continue/shorten/rewrite/revision.status` 均为 `stale`，受托 `grant.preview`/`grant.decide` 为 `forbidden`）；2 笔旧在途迟答返回时均被拒（`assisted: stale`, `revision: stale`），`outcome=discarded`、`receipt=NULL`；同期 `gen 9` 新派发（`assisted` + `revision`）正常交付且 `device_leases.generation = [9, 9]` | **PASS** |
| **2.4 解绑（`unbind`）→ 历史保留 → 重绑（`bind` 保持 `paused`）→ 恢复（`resume`）** | 记录全库历史 SHA-256 与旧 `device-<oldId>.token`；保留就绪预览 + 4.2s 在途调用后由进程 A 执行 `unbind`（`gen 10`）→ 检查双进程失效与冷态 → 执行 `bind`（`gen 11`）→ 用旧凭据覆盖密钥文件测试 `resume` → 还原新密钥并 `resume`（`gen 12`） | `unbind` 后 A/B 新派发均返回 `unbound`，`resume` 返回 `conflict`，`cancel` 返回 `stale`，旧预览确认返回 `stale`，在途调用触发 `renew-denied(unbound)` 与 `discarded(unbound)`；等待 >1s 后 `confirmedAt` 维持 `null`、`local_device.credential IS NULL`；历史 SHA-256 **100% 一致**；`bind` 生成全新 `deviceId` 与密钥且初始保持 `state: "paused"`（A/B 新派发返回 `paused`）；旧凭据尝试 `resume` 返回 `disconnected`；还原新密钥并 `resume` 后新 `deviceId` 在 `gen 12` 正常派发交付，解绑前历史版本与复核仍完整可读 | **PASS** |
| **2.5a 租约过期实测（>6s 不续租）** | 进程 B 启动 2 笔 8.5s 替身（`assisted` + `revision`），子进程启动后仅向进程 B 发送 `SIGSTOP` 冻结 6.4s（>6s 租期），由健康对端进程 A 观测后再向进程 B 发送 `SIGCONT` | 冻结 6.4s 后进程 A `device.status` 准确报告 `inFlight=2, uncertain=2, calls[*].expired=true`，`revision.status` 返回 `unknown`；恢复进程 B 后心跳记入 `renew-denied(expired)`、`expires` 零延长，两笔迟交均返回 `expired` 并 `discarded(expired)`，历史 SHA-256 零变更 | **PASS** |
| **2.5b 续租阶段失权矩阵（7 项）** | 4.6s 替身：确认 `claim` → 2.35s 核实第 1 次 `renew` 成功 → 进程 A 注入失权 → 观测第 2 次续租与迟交 | 全部 **7/7** 均在续租阶段拦截并记录 `renew-denied` 且迟交拒绝、`outcome=discarded`、零业务写入：`pause`（`renew-denied: paused` / 提交 `paused`）、`unbind`（`unbound`/`unbound`）、`agent_consent_off`（`forbidden`/`disconnected`）、`grant_revoke_submit`（`forbidden`/`forbidden`）、`grant_revoke_revise`（`forbidden`/`forbidden`）、`session_logout`（`unauthenticated`/`unauthenticated`）、`assistant_switch`（`forbidden`/`forbidden`） | **PASS** |
| **2.5c 提交阶段独立重验矩阵（5 项，零续租）** | 1.1s 替身（<2s 首次续租间隔），启动 0.25s 后进程 A 注入失权，确保全程 `renew=0` 且 `renew-denied=0`，迫使 `submit()` 自身独立拦截 | 全部 **5/5** 在零心跳续租下由提交阶段独立拦截、零业务写入：`pause`（`paused`）、`unbind`（`unbound`）、`agent_consent_off`（`disconnected`）、`grant_revoke`（`forbidden`）、`session_logout`（`unauthenticated`） | **PASS** |
| **2.5d 领取阶段独立重验矩阵（5 项）** | 失权后再发起新请求，核实 `device_leases` 与替身启动增量均为 0 | 全部 **5/5** 拒绝且租约与替身增量为 `0`：`paused (409)`、`unbound (409)`、`agent_consent_off (503 disconnected)`、`grant_revoke (403 forbidden)`、`session_logout (401 unauthenticated)` | **PASS** |
| **2.6 账号助手授权（`agent.configure`）与设备暂停（`device.control`）互不混淆** | 用机主 `a` 与同站第二账号 `b` 逐格实测 2×2 状态矩阵及交叉切换 | ① 设备活跃+双授权开：`a/b` 均成功；② 设备暂停+双授权开：`a/b` 的 `agent.info.enabled` 均保持 `true`，但 `a/b` 派发均被 `paused` 阻断；③ 设备活跃+`a` 关授权+`b` 开授权：`device.status.state` 保持 `active`，`a` 返回 `disconnected` 而 `b` **正常派发成功**；④ 设备暂停时开启 `a` 授权不解除暂停（仍 `paused`），`a` 关授权时恢复设备不开启授权（仍 `disconnected`） | **PASS** |

---

## 4. 任务 3 实测结果：S05-R01 双进程撤权与派发竞争（30 轮自动化实测与线性化逐笔审计）

原始证据：`suite3-evidence.json`。

### 4.1 竞态模型与实测规模
- **轮次**：共 **30 轮**（超过 ≥25 轮要求），覆盖 3 类撤权触发器：`pause`（12 轮，jitter 0–15 ms）、`unbind`（10 轮，jitter 0–12 ms）、`agent_consent_off`（8 轮，jitter 0–10 ms）。
- **单轮冲击**：进程 A 触发撤权的同时，进程 B 以 **16 并发**冲击派发领取（8 笔 `assisted.ts` `task.submit organize` + 8 笔 `revision.ts` `task.revise rewrite`，替身延迟 250 ms 以构造真实在途窗口）；待进程 A 撤权响应返回（`t_ctrl_recv_ns`）后，立即再向进程 B 发送 **8 笔严格后发请求**（4 `assisted` + 4 `revision`，满足 `t_send_ns > t_ctrl_recv_ns`）。
- **总请求量**：并发重叠波 **480 笔** + 严格后发波 **240 笔** = **720 笔**竞争请求。

### 4.2 线性化逐笔审计结果（全零违例）

| 审计维度 | 实测计数 | 违例数 | 结论 |
|---|---:|---:|---|
| 严格后发区（`t_send_ns > t_ctrl_recv_ns`）新派发/领取 | 240 笔（100% 按触发器返回 `paused`/`unbound`/`disconnected`，0 租约、0 回执） | **0** | **PASS** |
| 并发重叠区产生真实半截分裂竞争（同一轮内既有停用前成功领取又有停用后拒领） | **10 轮**（`pause` 5 轮、`unbind` 4 轮含 Round 16 的 8/8 正中分裂、`agent_consent_off` 1 轮） | **0** | **PASS** |
| 重叠区获批租约提交序核验（`claim_seq < ctrl_seq`、`launch_seq < ctrl_seq`、`lease.generation < ctrl_gen` 或旧授权代次） | 275 笔停用前合法领取（其余 205 笔在 claim 阶段即被拒绝） | **0** | **PASS** |
| 停用前旧代次在途任务迟到回调核验（250ms 后返回，核查 `ok=false`、`outcome='discarded'`、零 `receipts`、零就绪 `revision_previews`） | **275 / 275 笔 100% 拒绝并丢弃**（零旧权绕过） | **0** | **PASS** |
| 停用前已有历史保留核验（基线 `tasks`、`versions` 正文与版本号、`reviews`、`receipts` 每轮逐行全量比对） | 30 / 30 轮 100% 完整保留 | **0** | **PASS** |
| 外层无网替身见证启动数 ↔ SQLite `device_leases (launched IS NOT NULL)` 1:1 对账 | 见证 `278` 次 === 数据库 `278` 条（含基线 2 + 竞态 275 + `architecture-runner` 专项 1） | **0 差额** | **PASS** |
| 压后 SQLite WAL 完整性 | `journal_mode=wal`、`integrity_check=ok`、`foreign_key_check=0` | **0** | **PASS** |

---

## 5. 历史审查缺失路径 `tests/architecture-runner.test.ts` 等效行为实证映射

依据《原施工包路径与历史审查对照》（`审查/版本与路径.md`），历史缺失路径 `tests/architecture-runner.test.ts`（关联 S01、S05、S21）在 S05 的替代验收目标为：**「异节点暂停后禁止新领取，解绑后旧凭据和迟到结果失效」**，并按 `S05-A3` 留存进程数、存储模式、输入输出及冷重启前后快照。

| 历史验证子目标 | 本次独立等效实证位置 | 存储与进程配置 | 实测结果 |
|---|---|---|---|
| 异节点暂停后禁止新领取（含执行端未确认窗口） | `run-suite1-site-vs-device.mjs`（1.2a/1.2b）+ `run-suite3-r01-race.mjs`（`pause` 12 轮 + `architectureRunnerEquivalence`） | 2 个独立 `src/server.ts` 进程共享默认 SQLite WAL（`src/setup.ts` 初始化） | 进程 A 暂停后进程 B 新领取 100% 返回 `409 paused`（含 `confirmedAt === null` 窗口与 `100-continue` 边界），零新租约与零替身启动 |
| 暂停约束经冷重启不解除 | `run-suite1-site-vs-device.mjs`（1.2c）+ `run-suite3-r01-race.mjs`（`architectureRunnerEquivalence`） | 停服双进程后重新冷启双进程 A、B | 冷启后保持 `state: "paused"` 与原 `confirmedAt`，进程 B 新派发仍返回 `paused` |
| 异节点解绑后旧凭据失效（含冷重启与重绑后旧密钥防复活性） | `run-suite2-state-machine.mjs`（2.4）+ `run-suite3-r01-race.mjs`（`unbind` 10 轮 + `architectureRunnerEquivalence`） | 2 个独立 `src/server.ts` 进程共享默认 SQLite WAL | 进程 A `unbind` 后 `local_device.credential` 置 `NULL`；双进程及冷重启后新派发返回 `unbound`；重绑生成新 `deviceId` 与新密钥后，旧密钥字节替换尝试 `resume` 返回 `disconnected` |
| 解绑后在途与迟到结果失效且历史保留 | `run-suite2-state-machine.mjs`（2.4）+ `run-suite3-r01-race.mjs`（`unbind` 10 轮 121 笔预领迟交 + `architectureRunnerEquivalence`） | 2 个独立 `src/server.ts` 进程 + 外层无网延迟替身 | 解绑前已在途调用触发 `renew-denied(unbound)`，迟到提交返回 `unbound` 并 `discarded`，零业务写入，解绑前已有任务/版本/复核/回执 100% 保留 |

---

## 6. 阻断缺陷、非阻断观察与验证边界分列

### 6.1 阻断缺陷
- **无（0 项）**。

### 6.2 非阻断观察（不构成 S05 退修或阻断条件）
1. **`agent.configure { enabled: false }` 触发续租拒绝时的内部事件原因字面值**：撤销账号助手授权会先将 `agent_calls.state` 置为 `cancelled`，随后心跳续租 `check()` 先命中 `reservation()` 为空而将 `device_events.reason` 记为 `forbidden`，而最终迟交 HTTP 响应仍返回 `503 disconnected`。续租与提交均 100% 拦截且零误写，不影响任何业务语义或安全边界。
2. **先暂停再显式取消在途任务时的 HTTP 错误码优先级**：对已暂停设备下的在途任务再发 `device.control cancel` 时，系统准确置位 `cancelRequested=true`、发送 `SIGTERM` 并阻断续租/提交，因 `check()` 优先检查 `current.state !== 'active'`，最终 HTTP 响应为 `409 paused`（活跃态直接取消则为 `403 forbidden`）。两种路径均为确定性拒交且零业务写入。

### 6.3 真实环境、替身边界与本项未测范围（严禁跨层代签）
- **真实业务与持久化层（已实测）**：本机回环随机端口双未修改 `src/server.ts` 进程、官方 `src/setup.ts` 默认 SQLite WAL、`local_device` / `device_leases` / `device_events` / `agent_calls` / `revision_jobs` / `revision_previews` / `agent_approvals` 持久化状态机、真实 `SIGTERM` 进程信号、真实 `SIGSTOP`/`SIGCONT` 超时续租故障、冷重启恢复。
- **协议与外层进程替身层（已实测，仅证协议与控制链路）**：`/usr/bin/sandbox-exec` 无网隔离的无密钥可执行替身（校验全部 `native.ts` 安全 CLI 参数、目录与环境变量隔离、延迟/信号/迟交行为及 1:1 见证对账），**不代表**真实外部大模型推理质量或真实用户外部账号登录。
- **本项复核未覆盖（由同切片其他分工/常驻 QA 负责或属本卡不做）**：真实外部 LLM 质量与计费、真实云端/CLI 凭据、浏览器桌面/窄屏 UI 交互（S05-A4）、CLI/stdio MCP 三入口全量对照（S05-A2）、旧库升级回退（S05-A6）以及独占 ≥1,000 并发持续 ≥60 秒正式压测。

---

## 7. 资源清理与隔离核实

- **自启服务进程清理**：
  - Suite 1 派生 PID `[3169, 3189, 3262, 3496, 3548, 3552]` → 退出后存活残留 `0`（`residualAlivePids: []`）。
  - Suite 2 派生 PID `[4571, 4574]` → 退出后存活残留 `0`（`residualAlivePids: []`）。
  - Suite 3 派生 PID `[11625, 11626, 12141, 12147, 12205, 12206]` → 退出后存活残留 `0`（`residualAlivePids: []`）。
- **主机残留核查**：执行 `ps aux | grep -E "rev2-evidence|repo-rev2"` 返回 `NONE_RUNNING`；执行 `lsof +D ../../s05-62809ee1-macmini/rev2-evidence` 返回 `NO_OPEN_FILES`，确认无残留子进程、无监听端口、无打开句柄。
- **产品源码零修改核查**：`find .../repo-rev2 -not -path '*/node_modules/*' -newer .../rev2-evidence/lib/harness.mjs` 输出为空，确认 `repo-rev2` 与主仓 `../../../..` 全程未被修改。
