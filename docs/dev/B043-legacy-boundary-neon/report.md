# B04.3 旧库未决作业有条件首次绑定与迟到次序黑盒回归报告（第八树 `a908e44d` 红例 + 第九树 `67b32f69` + 第十树 `4782d3e7` 交叉复验）

## 1. 环境、规则、模型档可证程度与工作边界

- **任务与交接范围**：
  - 原工单：`task-redacted` / `ctx-redacted`（`orca_session_id:ref-redacted`），基于 Lead 裁定 `msg-redacted`（S03-R07、R15–R20、S17-A2/A3、F52）；
  - 后续交接：`msg-redacted`（第九树 `67b32f69f2bda22e08940a174f274bff88e32600` 交叉复验，区分产品实测、原审计差异与待合并核验）、`msg-redacted`（迁移黑盒补核 · 原调用迟到与已受理新要求）、`msg-redacted`（Lead 裁定 `msg-redacted` 旧取消歧义与两类取消预期）、`msg-redacted`（第十树 `4782d3e79b773593743d533e7a92618696c7562e` 旧请求迟到、两种取消和首次绑定黑盒复验）。
- **配置与实际模型档可证程度**：
  - **配置档位**：**Gemini Neon (XHigh)**（派工会话配置明确声明 `Configured model=gemini-4-neon effort=xhigh`）。
  - **可证程度说明**：可直接核实的唯一权威依据为 Orca 派工会话运行配置元数据；本机 Mac mini 终端环境变量及工作区文件不提供独立的上游推理服务遥测接口，无法做二次外部反查，已如实注明，不作猜测。
- **工程路径与精确树核实**（均先 `source $BOTCAMP_ENV` 再进入工程根）：
  - 物理路径 `pwd -P` 与 Git 根：`../../..`
  - 主仓 `HEAD`：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（真实 schema v7 父版，零改动）；暂存区保持原 `42` 个文件零变动
  - 第八树：`a908e44d74e22b83a2d458ccc3c8339d6c6e19f3`（`git cat-file -t` = `tree`）
  - 第九树：`67b32f69f2bda22e08940a174f274bff88e32600`（`git cat-file -t` = `tree`，112 文件，较第八树变更 11 文件，新增 `src/recovery.ts` 与 `revision_recovery` 表，尚未合入新独立审计）
  - 第十树：`4782d3e79b773593743d533e7a92618696c7562e`（`git cat-file -t` = `tree`，112 文件，较第九树变更 13 文件 `+289/-32`，落地 `laterChoice`、两类取消哨兵与 `Uncertain Preview`，三份独立审计文件未变；详报见 `tree10-4782d3e7/report-tree10.md`）
- **合规边界**：仅写入 `.evidence/B043-legacy-boundary-neon/`（含专属子目录 `tree9-67b32f69/` 与 `tree10-4782d3e7/`），全程只用干净 `git archive` 临时导出与本机合成 SQLite WAL 站点、本机回环随机端口；零修改主仓产品、审计、治理、暂存或其他证据，未读 QA 题、未做压测、未接真实模型或外部服务。

---

## 2. 预期先封存记录（实跑前定锚）

1. **原黑盒回归先验（`LB-01` ~ `LB-09`，10 项）**：
   - 文件：`.evidence/B043-legacy-boundary-neon/sealed-expectations.json`
   - 实跑前封存 SHA-256：`4b2382ceb886e54ebb4bb20493e518482ca9bdabf21501ec6ca89351486586c6`（见 `sealed-expectations.sha256`）
2. **迟到与已受理新要求补核先验（`LB-10a` ~ `LB-10h`，8 项，纳入 `msg-redacted` 与 `msg-redacted`）**：
   - 文件：`.evidence/B043-legacy-boundary-neon/tree9-67b32f69/sealed-addendum-lb10.json`
   - 实跑前封存 SHA-256：`3b622ff90dda1e6b62dd0b4401933fc0293fe46ada600b43f6be619c83cb7abd`（见 `tree9-67b32f69/sealed-addendum-lb10.sha256`）

---

## 3. 执行命令、退出码与证据索引

| 序号 | 测试目标与模式 | 命令（均在 `source $BOTCAMP_ENV && cd ../../..` 下执行） | 退出码 | 结果摘要 | 证据文件 |
| --- | --- | --- | --- | --- | --- |
| 1 | **第八树 `a908e44d` 红例基线**（`LB-01..LB-09`，全量含 `b043-audit`） | `bash .evidence/B043-legacy-boundary-neon/rerun.sh a908e44d74e22b83a2d458ccc3c8339d6c6e19f3 tree8-a908e44d-red .evidence/B043-legacy-boundary-neon/logs` | `1`（预期红例） | `tests 10, pass 3, fail 7`（2.21s），与封存预期 **10/10 精确吻合**：3 项旧拒绝/重放正例全绿，7 项新恢复/协议护栏报红 | `logs/tree8-a908e44d-red.log`<br>`logs/tree8-a908e44d-red-metrics.json` |
| 2 | **第九树 `67b32f69` 完整跑（含未更新原 `b043-audit.ts`）** | `bash .evidence/B043-legacy-boundary-neon/tree9-67b32f69/rerun-all.sh 67b32f69f2bda22e08940a174f274bff88e32600 tree9-with-old-audit .evidence/B043-legacy-boundary-neon/tree9-67b32f69/logs` | `1`（原审计+缺口） | 主集：`tests 10, pass 5, fail 5`（其中 4 项仅因原审计 `line 161` 不识 `revision_recovery` 报红）；补核 `LB-10`：`tests 8, pass 5, fail 3` | `tree9-67b32f69/logs/tree9-with-old-audit-main.log`<br>`tree9-67b32f69/logs/tree9-with-old-audit-lb10.log` |
| 3 | **第九树 `67b32f69` 纯产品实测（`SKIP_AUDIT=1`，分离原审计差异）** | `SKIP_AUDIT=1 bash .evidence/B043-legacy-boundary-neon/tree9-67b32f69/rerun-all.sh 67b32f69f2bda22e08940a174f274bff88e32600 tree9-product-only .evidence/B043-legacy-boundary-neon/tree9-67b32f69/logs` | `1`（产品边界差） | 主集：**`tests 10, pass 9, fail 1`**（仅 `LB-08b` 错误码边界差异）；补核 `LB-10`：**`tests 8, pass 5, fail 3`**（精准抓出 `LB-10b`/`LB-10c`/`LB-10g` 三处产品缺口） | `tree9-67b32f69/logs/tree9-product-only-main.log`<br>`tree9-67b32f69/logs/tree9-product-only-main-metrics.json`<br>`tree9-67b32f69/logs/tree9-product-only-lb10.log`<br>`tree9-67b32f69/logs/tree9-product-only-lb10-metrics.json` |
| 4 | **第十树 `4782d3e7` 含未更新原审计**（`SKIP_AUDIT=0`） | `bash .evidence/B043-legacy-boundary-neon/tree9-67b32f69/rerun-all.sh 4782d3e79b773593743d533e7a92618696c7562e tree10-with-old-audit .evidence/B043-legacy-boundary-neon/tree10-4782d3e7/logs` | 主集 `1` / `LB-10` **`0`** | 主集：`tests 10, pass 5, fail 5`（`LB-01..04` 仅旧审计 L161，`LB-08b` 边界差）；**`LB-10`：`tests 8, pass 8, fail 0` 全绿！** | `tree10-4782d3e7/logs/tree10-with-old-audit-{main,lb10}.{log,json}` |
| 5 | **第十树 `4782d3e7` 纯产品实测**（`SKIP_AUDIT=1`） | `SKIP_AUDIT=1 bash .evidence/B043-legacy-boundary-neon/tree9-67b32f69/rerun-all.sh 4782d3e79b773593743d533e7a92618696c7562e tree10-product-only .evidence/B043-legacy-boundary-neon/tree10-4782d3e7/logs` | 主集 `1` / `LB-10` **`0`** | 主集：**`tests 10, pass 9, fail 1`**（仅 `LB-08b` 边界差，含双进程 PID `36707`/`36712`）；**`LB-10`：`tests 8, pass 8, fail 0` 全绿！**（`LB-10b`/`LB-10c`/`LB-10g` 全部由红转绿） | `tree10-4782d3e7/logs/tree10-product-only-{main,lb10}.{log,json}` |
| 6 | **第十树 `4782d3e7` 专项补测**（`T10-01..T10-04`） | `bash .evidence/B043-legacy-boundary-neon/tree10-4782d3e7/rerun-tree10-extra.sh 4782d3e79b773593743d533e7a92618696c7562e tree10-extra` | **`0`** | **`tests 4, pass 4, fail 0`**（两类取消冷开+重复取消、真实第九树旧歧义取消切第十树 `Uncertain Preview` 零回填+新键 C 成功、双进程 PID `41240`/`41241` 未确认冷开与交付表增量、受托 vs 本人同选区） | `tree10-4782d3e7/logs/tree10-extra.{log,json}`<br>`tree10-4782d3e7/report-tree10.md` |

---

## 4. 逐项实测对照：第八树红例 vs 第九树产品实测 vs 原审计差异

### 4.1 主黑盒回归集（`LB-01` ~ `LB-09`）

| 用例 | 覆盖核心要求（`msg-redacted`） | 第八树 `a908e44d` | 第九树 `67b32f69` 产品实测 | 第九树原 `b043-audit.ts` | 实测合成数据增量与关键调用计数（第九树） |
| --- | --- | --- | --- | --- | --- |
| **LB-01** | 本人迁入 v7 `unknown`：只读 `status` 三端不认领 → `T1` 改写预览 `lookup=1`/`generate=0` 原子绑会话 → `T2` 接手/取消/确认全 `403` → `T1` 确认交 V2 → 冷开重放 | **RED**（`403 forbidden`, `lookup=0`） | **GREEN** | **FAIL at line 161**（多出 `revision_recovery` 表） | v7: `versions=1, messages=1, receipts=1, revision_jobs=1` → 升级 v8 留 1 份 `before-b043-confirm-*.sqlite` 备份、WAL、`revision_previews=0` → 确认冷开后：`versions=2 (+1), files=2 (+1), messages=3 (+2), receipts=2 (+1), revisions=1 (+1), revision_previews=0`；`v8Generate=0, v8Lookup=1`。 |
| **LB-02** | 本人迁入 v7 `ready`（真实回执写失败故障构造）直接复用缓存（`generate=0, lookup=0`）；v7 新鲜 `processing` 等待（不误报取消/无权）→ 满 30s 超时后 `lookup=1` 恢复 | **RED**（`403 forbidden`） | **GREEN** | **FAIL at line 161**（仅因 `revision_recovery`） | `ready`: `genReady=0, lookReady=0`, V1→V2；`processing`: 30s 内返 `status='processing'`, 35s 后 `genProc=0, lookProc=1` 返 `preview`。另证实 `src/recovery.ts` 对 `revision_jobs.created` 具防篡改哈希保护。 |
| **LB-03** | 受托 `writer` 迁入 v7 `unknown`（`grantId=G1`）：本人代领/他号/无授权/自批全 `403`、换新委托 `G2` 拒且 `lookup=0`；MCP `status` 零泄露不认领；MCP `preview` 零正文/替换文泄露且 `lookup=1, generate=0`；CLI 确认 V2 零泄露；重放后 `grant.revoke` 立转 `403` | **RED**（`403 forbidden`, `lookup=0`） | **GREEN** | **FAIL at line 161**（仅因 `revision_recovery`） | `writerPrevNoReplacement=true`（响应不含 `replacement`/`excerpt`/机密段），`resultRevision=2`，撤权后 `replayAfterRevoke='forbidden'`，`v8Generate=0, v8Lookup=1`。 |
| **LB-04** | 双会话 `T1`/`T2` 竞态（1 胜 1 败 `403`，败方不能覆写或取消赢家）；`T2` 查询中途注销返 `401` 不破坏未绑旧作业令 `T1` 仍胜；**真实双 OS 进程共享 WAL 站竞态**（PID `30871` vs `30872`） | **RED**（`403 forbidden`） | **GREEN** | **FAIL at line 161**（仅因 `revision_recovery`） | Part A: `winnerCount=1, loserCount=1, genA=0, lookA=2`；Part B: `tb2Error='unauthenticated', tb1Status='preview'`；Part C 双进程: `pids=[30871,30872], dualGenerateCalls=0, dualLookupCalls=2`，赢家经另一 OS 进程确认 V2 成功。 |
| **LB-05** | 查询中途失权/变态丢弃迟到结果零泄露零写入：(a) `grant.revoke`→`403`；(b) `assistant.switch`→`403`；(c) `session.logout`→`401`；(d) 头版推进→`409 stale` | **RED**（未入 `lookup` 即 `403`） | **GREEN** | （未触发交付） | 四子场景全 `v8Generate=0, v8Lookup=1`，`replacement=NULL`，`versions` 除 `head-advance` 正常为 2 外其余保持 1，响应零敏感泄露。 |
| **LB-06** | 确属未决旧作业 `lookup` 仍失败/超时 → 返 `status='unknown'`（不误报 `cancelled`/`forbidden`，0 预览，0 生成）；后续 `lookup` 成功即恢复 `preview` | **RED**（`403 forbidden`） | **GREEN** | — | `firstStatus='unknown'`, `secondStatus='preview'`, `v8Generate=0, v8Lookup=2`。 |
| **LB-07** | **旧拒绝正例**：原生 v8 丢失 `revision_previews` 绑定（`ready` 与 `unknown` 两类）严禁借道恢复，`preview` 与 `cancel` 均 `403 forbidden` | **GREEN** | **GREEN** | — | `ready` 与 `unknown` 均 `previewError='forbidden', cancelError='forbidden', gen=1(仅初次), look=0`，全表哈希零变化。 |
| **LB-08a** | **旧拒绝正例**：升级前已撤权/过期/换助手、`expected IS NULL` 范围不可证、未鉴权/乙/读助手、旧 `failed` 终结作业均不可恢复 | **GREEN** | **GREEN** | — | `revoked/expired/switched/nullExpectedScope/otherB/reader/legacyFailed` 均 `forbidden`，`badTok` 为 `unauthenticated`，全部 `gen=0, look=0`，全表零写入。 |
| **LB-08b** | 合格迁入旧未决作业的严格协议错误码护栏：改要求 `conflict`、错模式 `conflict`、裸旧请求/无预览直确认 `clarify`、头版已推进 `stale` | **RED**（全 `forbidden`） | **部分差异（1 项差）** | — | 第九树实测：`changedInst='conflict'`（合预期）、`staleHead='stale'`（合预期）、`gen=0, look=0`；但 `wrongMode`/`bareLegacy`/`directConfirm` 因 `src/revision.ts:297` 前置门控返回 `403 forbidden`（零写入，详见第 5 节建议）。 |
| **LB-09** | **旧已交付重放正例**：真实父版 v7 本人（V2）与受托（V3）已交付回执在推进至 V4 并冷升 v8 后按现权重放，撤权优先，冷开核账 | **GREEN** | **GREEN** | **PASS（exit=0）** | `v7Gen=2, v8Gen=0, v8Look=0`；三端重放 `replayed=true`，撤权立转 `403`；最终 `versions=4, messages=6, receipts=4, revisions=2, revision_previews=0`（无未决旧作业故未建 `revision_recovery` 表，原审计 `exit=0`）。 |

### 4.2 补核黑盒集：`A` 迟到与已受理新要求 `B` / 两类取消对照（`LB-10a` ~ `LB-10h`，对应 `msg-redacted` & `msg-redacted`）

| 用例 | 场景 | 封存预期（`msg-redacted` + `msg-redacted`） | 第九树 `67b32f69` 实测结果 | 定性与根因 |
| --- | --- | --- | --- | --- |
| **LB-10a** | `A` 查询在途期间，同槽位受理新要求 `B` → `A` 迟到查询返回 | `A` 返 `409 stale`（`gen=0, look=1`），`B` 保持 `ready` 并成功确认 V2 | **PASS**：`lateA=409 stale`，`statusB=ready`，`confB=V2`，`gen=0, look=1` | 通过：`lastChoice` 检测到查询期间槽位从 `null` 变为 `id_B`。 |
| **LB-10b** | 同槽位已受理新要求 `B` **之后**，未绑定旧作业 `A`（分别测 `unknown` 与 `ready`）**重试预览** | `A` 重试必须返回 `409 stale`，**绝不能取代已受理的 `B`**；`B` 保持 `ready` 可确认 | **FAIL（产品缺陷）**：`unknown`（`look=1`）与 `ready`（`look=0`）两条路径的 `retryA` 均返回 **`200 preview`**，且**把已受理的 `B` 反向挤废为 `409 stale`（`statusBAfter=stale, confB=409 stale`）！** | `67b32f69:src/revision.ts:349-367` 仅比较查询前后 `lastChoice !== priorSlot`，重启重试时 `priorSlot` 直接采纳 `id_B`，导致 `id_B === id_B` 放行并调用 `reserve()` 覆杀 `B`；`ready` 路径更完全未查 `lastChoice`。 |
| **LB-10c** | 同槽位已受理 `B` 并显式取消后，旧作业 `A`（`unknown` 与 `ready`）重试预览 | `B` 已取消**绝不能复活 `A`**，`A` 应返 `409 stale` | **FAIL（产品缺陷）**：`unknown` 与 `ready` 均返回 **`200 preview`**，复活了旧作业 `A`！ | 同 `LB-10b` 根因：`priorSlot` 采纳了已取消 `B` 的 `id_B`，未拦截“同槽位已存在后继受理/歧义记录”。 |
| **LB-10d** | 同会话独立选区（重复句第一处 `B` vs 第二处旧 `A`） | 互不阻塞，可并存 `ready` 预览，提交竞争败方 `409 stale` | **PASS**：`resA=preview`，`stOther=ready`，`B` 确认后 `A` 返 `409 stale` | 通过（`slot()` 绑定选区摘要）。 |
| **LB-10e** | 换会话 `T2` 新要求 `B` vs 会话 `T1` 旧 `A`，且 `T1` 绑定后 `T2` 尝试接手/取消/确认 | `T2` 不阻 `T1` 绑定 `A`；绑定后 `T2` 全部 `403 forbidden`；`T1` 确认 V2 后 `T2` 的 `B` 返 `409 stale` | **PASS**：`resAT1=preview`，`T2` 三操作全 `403`，`confA=V2`，`confBStale=409 stale` | 通过。 |
| **LB-10f** | 同键异文 `409 conflict`（针对旧 `A` 的 `requestKey`） | `409 conflict` 不污染/不取代 `A`；原样 `A` 仍可绑定并确认 V2 | **PASS**：`changedInst='conflict'`（`look=0`），随后 `A` 绑定并确认 V2（注：错模式 `mode='replace'` 当前返 `forbidden`） | 通过。 |
| **LB-10g** | 未曾预览直接取消 `B`（未受理 `B`）发生在 `A` 查询在途，且重复取消 | 按 `msg-redacted`：新写应区分两类取消，能证明 `B` 未受理则**保留 `A`**（不误判 `stale`） | **FAIL（第九树尚未实现两类取消区分）**：未预览取消写入 `revision_previews { value_digest: null, expires: 1797911248987 }`（与预览后取消落盘形态完全相同），导致 `A` 被误判 **`409 stale`** | 精确印证 `msg-redacted`：第九树尚未持久区分“预览后取消”与“未预览取消”，留待后续新树实现并复测。 |
| **LB-10h** | `A` 报 `stale` 且 `B` 已取消后，用户主动用新键 `C` 重新预览并确认 | 旧记录不能永久挡住后续操作，`C` 一次预览确认成功 V2，`0` 自动重发生成 | **PASS**：`lateA='stale'`，随后新键 `C` 预览确认成功 V2，`gen=0, look=1` | 通过。 |

## 4.3 第十树 `4782d3e7` 复验结论速览（详见 `tree10-4782d3e7/report-tree10.md`）

- **已全部修复第九树暴露的 3 项产品缺陷**：`LB-10a..LB-10h` **8/8 全绿**（`LB-10b` 未绑定旧 `A` 重试不再取代已受理 `B` 且 `look=0`；`LB-10c` 已受理后取消的 `B` 不再复活 `A` 且 `look=0`；`LB-10g` 提前取消落盘 `expires=9007199254740990` 并保留 `A`）；
- **主集 `LB-01..LB-09` 纯产品 9/10 通过**：本人/受托首次绑定、防接手与零隐私泄露、真双 OS 进程竞态（`36707/36712` 与 `41240/41241`）、查询中途失权、旧拒绝正例与旧回执冷重放均全绿；仅余既有 `LB-08b`（`wrongMode`/`bareLegacy`/`directConfirm` 返回 `403 forbidden`）及未更新原 `b043-audit.ts line 161`（`LB-01..04`）差异；
- **第十树专项 `T10-01..T10-04` 4/4 全绿**：证实两类取消哨兵（`9007199254740990` vs `9007199254740991`）经重复取消和冷开不改事实、真实第九树旧歧义取消行切第十树返回 `409 stale`（HTTP `Uncertain Preview`，三端 wire JSON 一致，零回填，新键 `C` 交付 V2）、严格区分仅预览增量（零版本/消息/回执增量）与真实交付增量（`+1/+2/+1`）、受托迁入作业与本人同选区预览互不覆写且提交竞争 `409 stale`。

---

## 5. 代码复审与架构建议（按 `code-review` 双轴，仅建议不改主仓）

### 5.1 Spec 轴（对照 `msg-redacted`、`msg-redacted`、`msg-redacted`）
1. **阻断未绑定旧作业 `A` 在同槽位已有后继受理/歧义取消时的重试取代与复活（修 `LB-10b` / `LB-10c`）**：
   - 在 `advance()` 进入 `lookup` 之前以及 `ready` 复用路径中，不能只比较 `lastChoice !== priorSlot`，而必须依据同槽位（同主体、许可、助手代次、会话、任务、底稿、预期头版、文件、偏移和原句）的既有 `revision_previews` 记录显式裁定：
     - 凡存在**曾获受理的新键不同要求 `B`**（活跃预览、已过期预览、被取代预览、或**预览后取消**）或**旧格式无法区分是否受理且可能晚于 `A` 的歧义取消记录**，均直接返回 **`409 stale`**（不调 `lookup`，不覆杀 `B`，不复活 `A`）；
     - 仅当槽位内无此类记录（或全部可证为“未曾受理的直接取消”或早于 `A`），才允许 `A` 首次绑定；
     - 并发在途期间同样重验上述条件，绝不覆盖或作废已受理的 `B`。
2. **新写持久区分两类取消（修 `LB-10g`，落实 `msg-redacted`）**：
   - 当前 `reserve(..., cancelled=true)`（未预览取消）与 `retire()`（预览后取消）均落盘 `value_digest=NULL, expires=now+lifetime`，无法区分；
   - 建议为新写提供显式且不可逆的持久区分（如未预览取消与预览后取消使用明确不同的状态标识，重复取消幂等保持原事实、不改写旧库既有记录），从而在无歧义新写下让“未受理取消”保留 `A`、让“受理后取消”永久作废 `A`，并对旧格式歧义记录保守返 `409 stale` 并由前端展示“无法确认旧预览是否仍有效，请重新预览后确认”（不声称 `B` 已受理、`A` 已取消或头版已变）。
3. **独立审计同步适配 `revision_recovery`（解决 `LB-01..LB-04` 原审计 `line 161` 报红）**：
   - 待合并的新独立审计须识别仅在 v6/v7 含未决作业升级时创建的可选表 `revision_recovery`，核对列结构、外键、`binding` 哈希、首次绑定后原子消费删除，以及 `verifyPreviewHistory` 允许迁入未决作业首次创建 `revision_previews` 行而不误报 `sessionBinding` 变更。
4. **明确 `LB-08b` 错误码边界（`src/revision.ts:297`）**：
   - 对已注册合法迁入旧作业，`changedInst` 已返 `409 conflict`、`staleHead` 已返 `409 stale`，而 `wrongMode`/`bareLegacy`/`directConfirm` 当前先命中 `L297` 返 `403 forbidden`。建议 Dev 与 Lead 确认是否将“已注册同主体旧作业的协议/模式误用”对齐为 `409 conflict` / `422 clarify`（同时对未注册/v8 丢失绑定继续严守 `403 forbidden`）。

### 5.2 Standards 轴（第九树改动质量判断）
- **优点**：`src/recovery.ts` 独立成模块、只读校验与升级登记职责清晰、`binding` 哈希防篡改严谨、`action.priorSlot` 避免了在途 `lookup` 锁外污染他会话状态（实测 `LB-04b` 注销不毒害他会话一次通过）。
- **需注意的代码味道（Primitive Obsession）**：`revision_previews` 的 `expires` 与 `value_digest` 现已通过正/零/负与 `null`/`''`/摘要承载 6 种状态，继续往同一组原始值塞入“两类取消”极易引入隐晦条件分支和审计分歧，建议集中封装到单一状态编解码模块并同步给审计。

---

## 6. 一键复跑入口与待测项（交后续新树与合并审计）

- **一键复跑脚本（自动导出父版 `4a2460d3` 与任意目标树/目录，跑完自动清理临时目录）**：
  - 仅跑主集（`LB-01..LB-09`）：
    ```sh
    bash .evidence/B043-legacy-boundary-neon/rerun.sh <target-tree-or-dir> [log-label] [out-dir]
    ```
  - 联跑主集 + 补核 `LB-10`（`LB-01..LB-10h`，支持 `SKIP_AUDIT=1` 分离审计）：
    ```sh
    bash .evidence/B043-legacy-boundary-neon/tree9-67b32f69/rerun-all.sh <target-tree-or-dir> [log-label] [out-dir]
    ```
  - 第十树专项补测（`T10-01..T10-04`）：
    ```sh
    bash .evidence/B043-legacy-boundary-neon/tree10-4782d3e7/rerun-tree10-extra.sh <target-tree-or-dir> [label]
    ```
- **留待后续合并与核验的未测项**：
  1. 新独立审计合入后，用 `SKIP_AUDIT=0` 全量复跑 `LB-01..LB-09` 确认 `revision_recovery` 核账 10/10 全绿；
  2. 旧 v8 单段 `session_digest` 历史物理编码由原 Codex 独立核对，本成员未重复；
  3. 明确 `LB-08b` 中 `wrongMode`/`bareLegacy`/`directConfirm` 返回码预期（`403 forbidden` vs `409 conflict`/`422 clarify`）；
  4. 本成员按分工未测双屏 Chrome UI（含前端提示文案交互实拍）、全仓回归、千并发压测与 QA 独立验收（未读 QA 资料）。

---

## 7. 临时资源清理与现场核验

- **已清理临时资源**：
  - 删除临时只读树导出目录 `.evidence/B043-legacy-boundary-neon/tmp-exports/`；所有 `rerun.sh` / `rerun-all.sh` / `rerun-tree10-extra.sh` 临时目录 `tmp-rerun-*` / `tmp-extra-*` 均随脚本 `trap cleanup EXIT` 自动清理；删除被取消中途任务的残留片段日志 `tree9-67b32f69-full.*`；
  - 进程核验：`ps aux | grep -E '(B043-legacy-boundary-neon|dual-gateway)' | grep -v grep` 结果为 `NONE`，无残留进程与监听端口。
- **保留证据清单（34 个文件，均在 `.gitignore` 忽略目录 `.evidence/B043-legacy-boundary-neon/` 内）**：
  - 封存先验与校验：`sealed-expectations.json`（SHA-256 `OK`）、`sealed-expectations.sha256`、`tree9-67b32f69/sealed-addendum-lb10.json`（SHA-256 `OK`）、`tree9-67b32f69/sealed-addendum-lb10.sha256`
  - 可复用回归脚本与复跑入口：`b043-legacy-boundary.test.ts`、`dual-gateway.mjs`、`rerun.sh`、`tree9-67b32f69/b043-legacy-late-order.test.ts`、`tree9-67b32f69/rerun-all.sh`、`tree10-4782d3e7/b043-tree10-extra.test.ts`、`tree10-4782d3e7/rerun-tree10-extra.sh`
  - 第八树、第九树与第十树完整日志和结构化指标：`logs/tree8-a908e44d-red.{log,json}`、`tree9-67b32f69/logs/tree9-{with-old-audit,product-only}-{main,lb10}.{log,json}`、`tree10-4782d3e7/logs/tree10-{with-old-audit,product-only}-{main,lb10}.{log,json}`、`tree10-4782d3e7/logs/tree10-extra.{log,json}`
  - 报告：`report.md`、`tree9-67b32f69/report-tree9.md`、`tree10-4782d3e7/report-tree10.md`
- **主仓与既有证据完好性核验**：
  - `git --no-optional-locks rev-parse HEAD` = `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（零变动）；
  - `git --no-optional-locks diff --cached --name-only | wc -l` = `42`（原 42 个暂存文件零变动）；
  - 主仓产品、审计、治理及先前所有 `.evidence/` 目录零触碰，已全部停写。
