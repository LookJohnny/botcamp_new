# S05 第二轮独立复核 #2（r2-rev2）验收报告

## 1. 复核元数据与只读隔离证明

- **复核任务**：S05 第二轮独立复核 #2（`r2-rev2`）—— `S05-A1` 整卡集成、`S05-R01` 双进程并发竞态（≥25 轮）与 `tests/architecture-runner.test.ts` 等效复验
- **验收结论**：**PASS（全部 16 项核心检查点通过，0 阻断缺陷，0 漏派，0 迟答交付，0 历史丢失，替身见证与 `launched` 租约 197:197 严格 1:1 闭合）**
- **唯一冻结提交**：`1e6cc8016600d233459b68fcaac7034bc1840cad`（父版 `62809ee1a0f71cab17e99e49abbfd48982d1f466`，树 `7b678e19a4bbe0d6145aa00a5f70aa863321f0b5`）
- **复核模型与推理档**：`gemini-4-neon` / `xhigh`（任务 `task-redacted`，派发 `ctx-redacted`）
- **专属只读隔离副本**：`../../s05-1e6cc801-r2-macmini/repo-r2-rev2`
  - 运行前源码/测试指纹（SHA-256）：`3306d6fec2130a4462d1751047712b3949f089743623e7685d9021f3ff7fc1ce`
  - 运行后源码/测试指纹（SHA-256）：`3306d6fec2130a4462d1751047712b3949f089743623e7685d9021f3ff7fc1ce`（**未修改任何源码字节**）
- **专属证据目录**：`../../s05-1e6cc801-r2-macmini/r2-rev2-evidence`
- **运行环境**：macOS (Mac mini)、Node `v24.23.0`、pnpm `10.34.9`、`/usr/bin/sandbox-exec`（经 `source $BOTCAMP_ENV`）
- **基准口径**：`../../../qa-prep/s05/INDEX.md`（含 Lead `msg-redacted` 附记）、`01-原卡七行与S05-R01判定基准.md`、`02-核心边界与独立账本核对方法.md`

---

## 2. 真实环境、进程替身与未测边界分列

1. **真实业务与持久化层（已实测）**：
   - 全部 4 个隔离测试站点均由真实 `repo-r2-rev2/src/setup.ts` 初始化，未经测试脚本手工执行 `PRAGMA journal_mode=WAL`；建站后与冷重启后实查 `PRAGMA journal_mode = wal`、`PRAGMA user_version = 10`、`PRAGMA integrity_check = ok`、`PRAGMA foreign_key_check = 0`。
   - 全部验证均使用双独立 `repo-r2-rev2/src/server.ts` 进程（A 进程控制面 / 无 watcher，B 进程执行面 / 挂载真实 `nativeAgent` 750ms watcher 与受控执行器），监听本机回环随机端口（`127.0.0.1:0`），共享同一隔离 SQLite WAL 数据库，无共享内存。
2. **外层无网无密钥进程替身层（已实测，仅证协议与控制链路）**：
   - 执行替身经 `/usr/bin/sandbox-exec -p '(version 1) (allow default) (deny network*)'` 包装运行；每次受控启动均核验 8 项隔离启动参数（`--print`、`--bare`、`--safe-mode`、`--no-session-persistence`、`--restricted`、`--disable-slash-commands`、`--strict-mcp-config`、`--no-chrome`、`--tools ''`、`--permission-prompts none`）、`HOME === cwd`、环境变量零 `BC_*`/`*TOKEN*`/`*API_KEY*`/`*SECRET*` 泄露，并在 `Suite 01` 与 `architecture-runner` 等效复验中实时探针实证 `net.connect('127.0.0.1:80')` 被内核拒绝返回 `EPERM`。
   - `BC_AGENT_CLAUDE_AUTH_HELPER` 指向带陷阱日志的惰性脚本（`exit 1`），全程实测调用次数 `helperTrapCalls = 0`。
   - 替身独立写入 `witness.ndjson`（`start` / `signal_ignored` / `exit`），不依赖服务端统计。
3. **本复核明确未测边界（单列不代签）**：
   - 真实外部 LLM 推理质量、真实云端账号/API 密钥、付费外部调用；桌面/窄屏浏览器 UI 实操（属 `S05-A4`）、CLI/stdio MCP 三端等价专项（属 `S05-A2`）、独占 ≥1,000 并发持续 ≥60 秒正式压测（由常驻 QA 另行独占执行）；多机发现/远程配对（S18）与云端 PostgreSQL。

---

## 3. 可重跑命令与退出码汇总

| 序号 | 脚本 / 命令 | 退出码 | 耗时 | 原始 JSON 证据 | 结果 |
|---|---|---|---|---|---|
| 全量入口 | `../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/run-all.sh` | `0` | 82s | 含以下全部 JSON + `repo_sha256` 前后比对 | **ALL_SUITES_PASSED (16/16)** |
| Suite 01 | `source $BOTCAMP_ENV && node .../r2-rev2-evidence/01-s05-a1-accept-confirm.mjs` | `0` | ~11s | `json/01-s05-a1-accept-confirm.json` | **PASS (7/7)** |
| Suite 02 | `source $BOTCAMP_ENV && node .../r2-rev2-evidence/02-s05-a1-state-machine.mjs` | `0` | ~49s | `json/02-s05-a1-state-machine.json` | **PASS (7/7)** |
| Suite 03 | `source $BOTCAMP_ENV && node .../r2-rev2-evidence/03-s05-r01-race-arch.mjs` | `0` | ~22s | `json/03-s05-r01-race-arch.json`、`json/03-client-ledger.ndjson` | **PASS (2/2)** |

> 公共隔离夹具脚本：`../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/lib/harness.mjs`

---

## 4. 任务逐项验收结果与原始事实数据

### 4.1 任务 1：S05-A1 站点受理与设备确认先后（Suite 01）

隔离站点：`sites/s05-a1-accept-confirm-1797946401343-f1e37919/site`（`setup.ts` 初始 `journal_mode=wal`、`user_version=1`，首启升级至 `user_version=10`）。

| 检查项 | 结论 | 关键实测证据 |
|---|---|---|
| `initial_setup_wal_and_no_fake_confirm` | PASS | 仅启动无 watcher 进程 A（`port=50827`）时，`device.status` 返回 `state='active', generation=1, confirmedAt=null`，未伪造确认；`journal_mode=wal, integrity=ok, foreignKeyErrors=0`。 |
| `watcher_confirms_gen1_without_spawning_stub` | PASS | 启动带真实 `nativeAgent` watcher 的进程 B（`port=50834`）后，自动确认 gen 1（`acceptedAt=1797946401546`, `confirmedAt=1797946402496`），`witnessStarts=0`（watcher 绝不启动替身探针）。 |
| `pre_pause_all_7_paths_pass_1_to_1_witness` | PASS | 暂停前 7 路全通：`assisted:organize`、`assisted:choose`、`assisted:continue`（preview+confirm）、`assisted:shorten`（preview+confirm）、`assisted:ask`、`assisted:review`、`revision:rewrite`（preview+confirm）。`witnessStarts=7`, `witnessExits=7`, `leasesSubmitted=7`（全部 `generation=1`），7/7 替身网络阻断探针 `EPERM`，`helperTrapCalls=0`。 |
| `unconfirmed_pause_window_100pct_reject_and_100_continue_boundary` | PASS | 同步对齐 B 的 750ms watcher 周期后，在 B 上以 `Expect: 100-continue` 扣留全部 7 路请求末字节 `}`；由无 watcher 进程 A 受理 `pause`（`gen 5 → 6`, `acceptedAt=1797946405512`），`confirmedAt` 保持 `null`；随即释放 7 路半发体 + 另发 7 路新请求共 14 笔打向进程 B：**14/14 全部返回 HTTP 409 `{"version":1,"ok":false,"error":"paused"}`**；全部拒绝完毕后进程 A 与 B 的 `device.status.confirmedAt` 仍严格为 `null`；`witnessStartsDelta=0`, `leasesDelta=0`, `agentCallsDelta=0`, `revisionJobsDelta=0`；期间不派发操作（`task.submit save`、`task.read`、`task.list`、`agent.info`）均正常成功且不伪造确认。 |
| `cold_restart_while_unconfirmed_preserves_paused_and_null_confirm` | PASS | 在 gen 6 尚未确认前停止 B 与 A，再单独冷重启无 watcher 进程 A：`state='paused', generation=6, acceptedAt=1797946405512, confirmedAt=null` 原样保留。 |
| `real_watcher_confirms_strict_seq_after_site_accept` | PASS | 冷重启进程 B 后确认前派发仍 409 `paused`；待 B 真实 watcher 确认后查 `device_events`：`pause` 位于 `seq=31 (at=1797946405512)`，`confirmed` 位于 `seq=32 (at=1797946406515)`，严格满足 `seq_pause < seq_confirmed`（`seqDelta=1`）且 `at_confirmed >= at_pause`（`atDeltaMs=1003`），`local_device.accepted/confirmed` 完全一致，`witnessStarts` 仍为 `7`。 |
| `cold_restart_after_confirmed_pause_preserves_constraint` | PASS | 停服冷重启双进程 A/B 并静置 >1000ms 后，A/B 均保持 `state='paused', generation=6, confirmedAt=1797946406515`，`device_events` 中 gen 6 `confirmed` 计数仍为 `1`（无重复确认），`task.submit:organize` 与 `task.revise:rewrite` 均返回 409 `paused`，`witnessStarts=7`。 |

---

### 4.2 任务 2：S05-A1 完整控制状态机、租约过期与三阶段失权矩阵（Suite 02）

隔离站点：`sites/s05-a1-state-machine-1797946412867-640be42a/site`（默认 WAL，`witnessStarts = witnessExits = launchedLeases = launchEvents = 37`，`unendedLeases = 0`，`helperTrapCalls = 0`）。

1. **暂停不自动取消在途 + 显式 `cancel`（含替身忽略 `SIGTERM` 迟交）**（`2.1`，PASS）：
   - 同时启动 1 路 `assisted`（`task.submit organize`）与 1 路 `revision`（`task.revise rewrite`）在途替身（配置 `ignoreSigterm=true`）；先验证 2.45s 正常心跳续租（`renewCountBeforePause=2`，`expires - claimed > 6000`）。
   - 进程 A 暂停并经 B 确认后：`device.status` 实报 `state='paused', inFlight=2, cancelled=0`，全部 `cancelRequested=false`，0 `SIGTERM` 发出（**暂停绝不自动替机主取消在途**）；暂停期新派发 409 `paused`。
   - 机主显式对两笔在途执行 `device.control cancel`（含跨进程 B 同键重放幂等返回相同回执，`generation` 不推进）；两替身均实测收到并忽略 `SIGTERM`（`sigtermIgnoredWitnessCount=2`）；在替身存活期间 `device.status` 仍据实报告 `inFlight=2, cancelled=2, cancelRequested=true`（**不宣称 OS 进程已杀死**）。
   - 放行两替身输出合法 `structured_output` 正常退出（`exitsWithEmittedOutputAndSigterm=2`）：两笔迟交均被拒（`paused`），`receiptsDelta=0, versionsDelta=0`，`device_leases.outcome='discarded'`，`agent_calls.proposal=NULL`，`revision_jobs.replacement=NULL`；恢复后同键重试返回 `stale` 且 0 重复启动。
2. **`pause → resume` 新代次隔离**（`2.2`，PASS）：
   - 在旧代次 `gen=3` 生成 4 个已就绪预览（`task.revise rewrite`、`task.continue`、`task.shorten`、受托 `writer` 的 `task.continue`）并同时保持 2 笔在途（`assisted` + `revision`）。
   - 执行 `pause (3→4) → resume (4→5)` 后，放行 2 笔旧在途迟答：两路均返回 409 `stale`，0 交付、0 提案残留。
   - 在新代次 `gen=5` 尝试确认全部 4 个旧代次就绪预览：`task.revise confirm`、`revision.status`、`task.continue confirm`、`task.shorten confirm`、受托 `writer confirm` 全部返回 409 `stale`，`grant.preview` 列表返回 `0` 项且详情返回 403 `forbidden`（0 交付）。
   - 新代次 `gen=5` 新发起的 `assisted` + `revision` 正常成功交付，`device_events` `launch` 均记录 `generation=5`。
3. **`unbind` / `bind` / 旧密钥拒 `resume` 与历史保留**（`2.3`，PASS）：
   - 非机主矩阵（`b`、`writer`、`reader`、`none`）访问 `device.status`、`device.control (pause/unbind)` 100% 返回 403 `forbidden`，代次不变。
   - 机主 `unbind` 后：`local_device.credential=NULL, state='unbound'`；在途迟答返回 409 `unbound`（`discarded`，0 交付）；新派发 409 `unbound`；直接 `resume` 返回 409 `conflict`；冷重启后仍保持 `unbound` 且解绑前 5 张业务历史表（`tasks`/`versions`/`messages`/`receipts`/`reviews`）SHA-256 100% 一致。
   - `bind` 生成全新 `deviceId` 与全新 32 字节密钥，**初始状态严格保持 `paused`**（暂停期派发 409 `paused`）。
   - 将旧密钥写入新密钥文件后尝试 `resume` → 返回 HTTP 503 `disconnected`；删除密钥文件尝试 `resume` → 503 `disconnected`；用旧 `deviceId` 尝试 `resume` → 409 `stale`；恢复新密钥后 `resume` 成功进入 `active` 并正常派发，解绑前全部历史行 100% 保留。
4. **真实租约过期（>6s 不续租，零 mock timer）**（`2.4`，PASS）：
   - 在 `assisted`（`task.submit organize`）与 `revision`（`task.revise rewrite`）两条链路上，启动在途替身后仅对进程 B PID 发送 `SIGSTOP` 冻结真实墙钟 `6607ms` / `6609ms`（>6000ms 租期）。
   - 冻结超 6s 期间经进程 A 观测：`device.status` 实报 `inFlight=1, uncertain=1, calls[0].expired=true`；`revision.status` 实报 `status='unknown'`。
   - 放行替身输出并 `SIGCONT` 唤醒进程 B：两路均返回 HTTP 409 `expired`，`device_events` 记录 `renew-denied (expired)` 与 `discarded (expired)`，0 回执、0 新版本、0 提案残留，同键重试返回 `stale` 且 0 重跑。
5. **领取 / 续租 / 提交三阶段全量失权矩阵**（`2.5`，PASS，共 **29** 个独立用例，0 交付、0 提案泄露、0 回执泄露）：
   - **Claim 阶段（8 项，0 租约 / 0 替身启动）**：`invalid_bearer (401 unauthenticated)`、`session_logout (401 unauthenticated)`、`device_paused (409 paused)`、`device_unbound (409 unbound)`、`device_key_mismatch (503 disconnected)`、`agent_consent_off (503 disconnected)`、`grant_revoked (403 forbidden)`、`assistant_switched (403 forbidden)`。
   - **Renew 阶段（10 项，实等心跳触发 `renew-denied` 且 `expires` 不推进，随后迟交拒收 + `discarded`；另加 `2.1` 显式取消与 `2.4` 超时过期）**：
     - `session_logout`（`renew-denied: unauthenticated` → 401 `unauthenticated`）
     - `device_paused`（`renew-denied: paused` → 409 `paused`）
     - `device_generation_moved`（`pause→resume`，`renew-denied: stale` → 409 `stale`）
     - `device_unbound`（`renew-denied: unbound` → 409 `unbound`）
     - `device_key_mismatch`（`renew-denied: disconnected` → 503 `disconnected`）
     - `agent_consent_off`（`renew-denied: forbidden` → 503 `disconnected`，注：`agent.configure` 同步将 `agent_calls.state` 置为 `cancelled`，故心跳校验先命中 reservation 失效记 `forbidden`，迟交阶段再由 `assisted.ts` 返回 `disconnected`）
     - `agent_consent_bounce`（`off→on` 换授权代次，`renew-denied: forbidden` → 409 `stale`）
     - `grant_revoked`（`renew-denied: forbidden` → 403 `forbidden`）
     - `assistant_switched`（`epoch` 推进，`renew-denied: forbidden` → 403 `forbidden`）
     - `head_moved_stale`（`task.append` 推进头版本，`renew-denied: forbidden` → 409 `stale`）
   - **纯 Submit 阶段（11 项，全部在首轮 2000ms 心跳前完成，硬断言该 `call_id` 下 `renew` 与 `renew-denied` 事件数严格为 `0`，证明 `submit()`/`settle()` 独立重查权威库不依赖心跳缓存）**：覆盖上述全部 10 项 + `explicit_cancel`（忽略 `SIGTERM` 迟交 → 403 `forbidden`），11/11 均 `renewEventCount=0`、`leaseOutcome='discarded'`、0 回执、0 版本。
6. **账号授权开关与设备暂停独立性**（`2.6`，PASS）：
   - 设备暂停后，`a` 与 `b` 的 `agent.info.enabled` 均保持 `true`，两账号派发均返回 409 `paused`（非 `disconnected`），不派发原样存稿可用，`b` 访问 `device.*` 返回 403 `forbidden`。
   - 设备暂停期间 `a` 关闭再重开账号授权开关，设备状态与代次/确认时间保持 `paused` 不变，派发仍被 409 `paused` 拦截（重开账号授权绝不自动解除设备暂停）。
   - 设备 `active` 时 `a` 关闭账号授权：设备保持 `active` 且代次不变，`a` 派发返回 503 `disconnected`，而账号 `b` 正常派发成功；`a` 重开授权后在同设备代次（`gen=29`）即刻恢复派发。

---

### 4.3 任务 3：S05-R01 双进程并发竞争（30 轮）与 `architecture-runner.test.ts` 等效复验（Suite 03）

#### A. S05-R01 双进程并发竞争 30 轮三源线性化逐笔审计（`3.1`，PASS）

隔离站点：`sites/s05-r01-race-30r-1797946461853-a1847703/site`（默认 WAL，进程 A 控制面 + 进程 B 并发派发面，30 轮交替冲击：`10 pause + 10 unbind + 10 agent_consent_off`，共 **480** 笔派发请求 + **30** 笔停用控制，独立账本 `json/03-client-ledger.ndjson`）。

| 线性化与账本审计断言 | 实测结果 | 门槛 | 判定 |
|---|---|---|---|
| 并发竞争总轮数（`pause` / `unbind` / `agent_consent_off`） | **30 轮**（10 / 10 / 10），总派发 480 笔 | ≥25 轮 | **PASS** |
| `pause` 轮次在未确认窗口（`confirmedAt === null`）完成 Wave 2 拒派 | **10 / 10 轮** | — | **PASS** |
| 严格后发区（`tSendNs > tCtrlRecvNs`）总请求数 / 放行数 / 租约泄露 / 替身泄露 / 错误码偏差 | **261 笔 / 0 / 0 / 0 / 0** | 全 0 | **PASS** |
| 服务端权威提交序违规（`device_events` 停用后 `claim`/`launch`） | **0** | 0 | **PASS** |
| 并发重叠区真实双侧命中（Wave 1 锁前预领 vs 锁后拒派） | 锁前预领 **88** 笔 / 锁后拒派 **71** 笔（零放行、零未领替身） | 互斥合法序列化 | **PASS** |
| 停用前预领在途迟答总计（Wave 0 60 笔 + Wave 1 锁前 88 笔） | **148 笔**，全部 `discarded`（`pause=49`, `unbind=48`, `agent_consent_off=51`），`submittedViolations=0`, `receiptLeaks=0`, `proposalLeaks=0` | 0 交付 | **PASS** |
| 替身见证 ↔ `launched` 租约 1:1 闭合（含 3 笔基线交付） | `witnessStarts=151` === `witnessExits=151` === `launchedLeases=151` === `launchEvents=151`，`unendedLeases=0`, `helperTrapCalls=0` | 严格 1:1 | **PASS** |
| 停用前基线历史保留（30 轮 + 冷重启后） | `tasks`/`versions`/`messages`/`receipts`/`reviews` 5 表前缀 SHA-256 **100% 一致** | 100% 保留 | **PASS** |
| 冷重启后 SQLite WAL 完整性 | `journalMode=wal`, `userVersion=10`, `integrity=ok`, `foreignKeyErrors=0` | 完整无损 | **PASS** |

#### B. `tests/architecture-runner.test.ts` 历史缺失项等效实证（`3.2`，PASS）

- **映射来源**：`BotCamp-整合施工包/审查/路径核对.csv` L189（建议验证目标：**异节点暂停后禁止新领取，解绑后旧凭据和迟到结果失效**）。
- **隔离站点**：`sites/s05-arch-runner-equiv-1797946473939-8353b462/site`；**进程数 = 2**（独立 `src/server.ts` 节点 A、B）；**存储模式 = `wal`**（由 `src/setup.ts` 原生建站）。
- **输入输出与冷重启前后快照**：
  1. 节点 B 交付 1 笔基线任务并落库快照（`tasks=1, versions=1, receipts=1, device_leases=1, witnessStarts=1`）。
  2. 节点 A 提交 `pause` → 节点 B 立即拒领（409 `paused`，0 新替身启动）；双节点冷重启后节点 B 仍保持 `paused` 且继续拒领（409 `paused`）。
  3. 恢复后节点 B 预领 1 笔在途任务（`witnessStarts=2`）→ 节点 A 执行 `unbind` → 节点 B 预领迟答返回 409 `unbound`（`outcome='discarded'`，0 回执/0 新版本），新领取返回 409 `unbound`；双节点冷重启后保持 `unbound`，基线历史 5 表哈希 `historyMatch=true`；重新 `bind` 初始保持 `paused`；旧密钥 `resume` 返回 503 `disconnected`；换回新密钥后 `resume` 返回 200 `active`。
  4. 收尾核对：`witnessStarts=2 === witnessExits=2 === launchedLeases=2`，`helperTrapCalls=0`，`journalMode=wal, integrity=ok, foreignKeyErrors=0`。

---

## 5. 进程与资源清理核实

- **各套件追踪服务 PID 清理**：Suite 01（`6/6` 已终止，`aliveAfterStop=0`）、Suite 02（`4/4` 已终止，`aliveAfterStop=0`）、Suite 03 竞态（`4/4` 已终止，`aliveAfterStop=0`）、Suite 03 architecture-runner 等效（`6/6` 已终止，`aliveAfterStop=0`）——累计 **20/20** 独立 `src/server.ts` 进程及 **197/197** `sandbox-exec` 替身进程全部正常退出。
- **宿主机残留扫描**：`ps aux | grep -E 'r2-rev2-evidence|repo-r2-rev2' | grep -v grep` 返回 `ZERO_LEAKED_PROCS`。
- **只读与隔离边界核实**：`repo-r2-rev2` 前后 SHA-256 严格一致；未改动源仓及任何首轮证据目录。

---

## 6. 证据文件清单

- `../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/run-all.sh`
- `../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/lib/harness.mjs`
- `../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/01-s05-a1-accept-confirm.mjs`
- `../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/02-s05-a1-state-machine.mjs`
- `../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/03-s05-r01-race-arch.mjs`
- `../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/json/01-s05-a1-accept-confirm.json`
- `../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/json/02-s05-a1-state-machine.json`
- `../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/json/03-s05-r01-race-arch.json`
- `../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/json/03-client-ledger.ndjson`
- `../../s05-1e6cc801-r2-macmini/r2-rev2-evidence/REPORT.md`
