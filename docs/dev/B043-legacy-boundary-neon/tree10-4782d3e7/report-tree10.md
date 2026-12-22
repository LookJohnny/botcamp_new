# B04.3 第十树（`4782d3e7`）旧请求迟到、两类取消与首次绑定黑盒交叉复验报告

## 1. 复验范围、模型档可证程度与基线核实

- **任务与交接依据**：
  - 主派工：`task-redacted` / `ctx-redacted`（`orca_session_id:ref-redacted`）；
  - 关联裁定与交接：`msg-redacted`（旧库未决首次绑定裁定）、`msg-redacted`（第九树复验）、`msg-redacted`（迟到与已受理新要求补核）、`msg-redacted` / Lead `msg-redacted`（两类取消与旧取消歧义裁定）、`msg-redacted`（第十树黑盒复验）。
- **配置与实际模型档可证程度**：
  - **配置档位**：**Gemini Neon (XHigh)**（Orca 派工会话配置声明 `Configured model=gemini-4-neon effort=xhigh`）。
  - **可证程度**：唯一直接核实依据为 Orca 派工会话配置元数据；本机 Mac mini shell 环境与工作区无独立上游推理服务遥测接口，无法二次核实实际路由端，按准则如实注明、不做猜测。
- **精确树与主仓核实**（先 `source $BOTCAMP_ENV` 再进入 `../../../..`）：
  - 主仓 `HEAD`：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（真实 schema v7 父版，零改动），暂存区原 `42` 文件零改动；
  - 第十树：`4782d3e79b773593743d533e7a92618696c7562e`（`git cat-file -t` = `tree`，112 文件；较第九树 `67b32f69` 变动 13 文件 `+289/-32`，独立审计三文件未变）；
  - 第八树 `a908e44d` 红例日志、两份先验封存文件（SHA-256 均 `OK`）与第九树 `67b32f69` 全套实测日志均原样保留、零修改。
- **分工边界**：仅写入 `.evidence/B043-legacy-boundary-neon/tree10-4782d3e7/` 及总览报告补充，全部基于 `git archive` 干净导出、本机合成 SQLite WAL 站点与本机回环随机端口。不重复原 Codex 负责的旧 v8 单段历史物理编码核对，不改主仓/审计/治理/暂存，不读 QA 题、不做正式压测、不接真实模型、不付费、不提交或部署。

---

## 2. 执行命令、退出码与总览结论

| 序号 | 测试集与模式 | 命令（均先 `source $BOTCAMP_ENV && cd ../../../..`） | 退出码 | 结果摘要 | 证据日志与指标 |
| --- | --- | --- | --- | --- | --- |
| 1 | **第十树含未更新原审计**（`SKIP_AUDIT=0`，主集 `LB-01..09` + 补核 `LB-10a..h`） | `bash .evidence/B043-legacy-boundary-neon/tree9-67b32f69/rerun-all.sh 4782d3e79b773593743d533e7a92618696c7562e tree10-with-old-audit .evidence/B043-legacy-boundary-neon/tree10-4782d3e7/logs` | 主集 `1`<br>`LB-10` **`0`** | 主集：`tests 10, pass 5, fail 5`（6.10s；其中 `LB-01..04` 仅在未更新原 `b043-audit.ts line 161` 报红，`LB-08b` 为 `403` 协议码边界差）；**`LB-10`：`tests 8, pass 8, fail 0`（0.61s）全绿！** | `logs/tree10-with-old-audit-main.{log,json}`<br>`logs/tree10-with-old-audit-lb10.{log,json}` |
| 2 | **第十树纯产品实测**（`SKIP_AUDIT=1`，分离未更新原审计差异） | `SKIP_AUDIT=1 bash .evidence/B043-legacy-boundary-neon/tree9-67b32f69/rerun-all.sh 4782d3e79b773593743d533e7a92618696c7562e tree10-product-only .evidence/B043-legacy-boundary-neon/tree10-4782d3e7/logs` | 主集 `1`<br>`LB-10` **`0`** | 主集：**`tests 10, pass 9, fail 1`**（4.65s；`LB-01..07, LB-08a, LB-09` 全绿，仅 `LB-08b` 边界差）；**`LB-10`：`tests 8, pass 8, fail 0`（0.45s）全绿！** | `logs/tree10-product-only-main.{log,json}`<br>`logs/tree10-product-only-lb10.{log,json}` |
| 3 | **第十树专项补测**（`T10-01..T10-04`：两类取消冷开与重复取消、真实第九树旧歧义取消切第十树、双进程冷开仅预览与交付增量、受托迁入 vs 本人同选区） | `bash .evidence/B043-legacy-boundary-neon/tree10-4782d3e7/rerun-tree10-extra.sh 4782d3e79b773593743d533e7a92618696c7562e tree10-extra` | **`0`** | **`tests 4, pass 4, fail 0`**（1.18s）全绿！ | `logs/tree10-extra.log`<br>`logs/tree10-extra-metrics.json` |

**总判定**：第十树产品实现已彻底修复第九树在 `LB-10` 暴露的全部 3 项产品缺陷（`LB-10b`、`LB-10c`、`LB-10g` 均由红转绿），并通过全部 4 项第十树专项验证（`T10-01..T10-04`）；纯产品侧在全部 22 个黑盒用例中 **21/22 通过**，仅余 1 项既有协议码边界差异（`LB-08b` 中 `wrongMode`/`bareLegacy`/`directConfirm` 返回 `403 forbidden`）及 4 项已知未更新原独立审计 `b043-audit.ts line 161` 对 `revision_recovery` 表的预期差异。

---

## 3. 三版本演进对照（第八树 `a908e44d` → 第九树 `67b32f69` → 第十树 `4782d3e7`）

### 3.1 主黑盒回归集（`LB-01` ~ `LB-09`，先验 SHA-256 `4b2382ce...`）

| 用例 | 核心覆盖点 | 第八树 | 第九树产品 | 第十树产品 | 第十树原审计 | 第十树关键实测数据 |
| --- | --- | --- | --- | --- | --- | --- |
| **LB-01** | 本人迁入 v7 `unknown`：只读三端不认领 → `T1` 绑定 → `T2` 阻塞 → 确认 V2 → 冷开重放 | RED | GREEN | **GREEN** | FAIL L161 | `v8Generate=0, v8Lookup=1`；表增量：`versions 1→2 (+1), files 1→2 (+1), messages 1→3 (+2), receipts 1→2 (+1), revisions 0→1 (+1), revision_previews 0→0` |
| **LB-02** | 本人迁入 v7 `ready` 复用缓存（`0 gen / 0 look`）+ 新鲜 `processing` 等待后满 30s 超时 `lookup=1` | RED | GREEN | **GREEN** | FAIL L161 | `ready`: `genReady=0, lookReady=0, rev=2`；`processing`: `waitStatus='processing'`, 35s 后 `genProc=0, lookProc=1, recoveredStatus='preview'` |
| **LB-03** | 受托 `writer` 迁入 v7 `unknown`（`grantId=G1`）：防本人/他号/换委托/自批、stdio MCP 零泄露、CLI 确认 V2、撤权立转 `403` | RED | GREEN | **GREEN** | FAIL L161 | `writerPrevNoReplacement=true`, `resultRevision=2`, `replayAfterRevoke='forbidden'`, `v8Generate=0, v8Lookup=1` |
| **LB-04** | 双会话 `T1/T2` 竞态、中途注销 `401` 不毒害他会话、**真双 OS 进程 WAL 竞态** | RED | GREEN | **GREEN** | FAIL L161 | Part A: `1 win / 1 lose (403)`, `genA=0, lookA=2`；Part B: `tb2='unauthenticated', tb1='preview'`；Part C: PIDs `[36707, 36712]`, `dualGenerateCalls=0, dualLookupCalls=2` |
| **LB-05** | 查询中途失权/变态丢弃迟到结果零泄露零写入（`revoke` / `switch` / `logout` / `head-advance`） | RED | GREEN | **GREEN** | — | 四场景全 `v8Generate=0, v8Lookup=1`，`jobState='unknown'`，错误码精确对应 `forbidden / forbidden / unauthenticated / stale` |
| **LB-06** | 确属未决旧作业 `lookup` 仍失败 → 返 `status='unknown'`（不误报 `cancelled`/`forbidden`，`0 gen`），后续恢复 | RED | GREEN | **GREEN** | — | `firstStatus='unknown'`, `secondStatus='preview'`, `v8Generate=0, v8Lookup=2` |
| **LB-07** | 旧拒绝正例：原生 v8 丢失 `revision_previews` 绑定（`ready` 与 `unknown`）严禁恢复 | GREEN | GREEN | **GREEN** | — | 两者 `preview` 与 `cancel` 均 `403 forbidden`，`look=0`，全表哈希零变化 |
| **LB-08a** | 旧拒绝正例：升级前已撤权/过期/换助手、`expected IS NULL`、未鉴权/乙/读助手、旧 `failed` 终结作业 | GREEN | GREEN | **GREEN** | — | 全部精确拒（`forbidden` / `unauthenticated`），`gen=0, look=0`，全表零写入 |
| **LB-08b** | 合格迁入旧作业协议码边界（改要求 / 错模式 / 裸旧请求 / 无预览直确认 / 头版推进） | RED | 1 项边界差 | **1 项边界差** | — | `changedInst='conflict'`、`staleHead='stale'`、`gen=0, look=0`；`wrongMode`/`bareLegacy`/`directConfirm` 因 `src/revision.ts:327` 门控返 `403 forbidden`（零写入，见第 4 节） |
| **LB-09** | 旧已交付回执按现权重放（本人 V2 + 受托 V3，推进至 V4 后冷升 v8）、撤权优先、冷开核账 | GREEN | GREEN | **GREEN** | **PASS (0)** | `v7Gen=2, v8Gen=0, v8Look=0`, `ownerReplayRevision=2`, `writerRevokedReplay='forbidden'`, `versions=4, receipts=4, revisions=2`，原审计 `exit=0` |

### 3.2 迟到与已受理新要求 / 两类取消补核集（`LB-10a` ~ `LB-10h`，先验 SHA-256 `3b622ff9...`）

| 用例 | 场景 | 第九树实测 | 第十树实测 | 第十树关键计数与状态证据 |
| --- | --- | --- | --- | --- |
| **LB-10a** | `A` 查询在途时同槽位受理新要求 `B`，`A` 查询迟到返回 | PASS | **PASS** | `lateA=409 stale`, `statusB='ready'`, `confB=V2`, `gen=0, look=1` |
| **LB-10b** | 同槽位已受理 `B` **之后**，未绑定旧 `A`（`unknown` & `ready`）重试预览 | **FAIL**（`A` 返 `200` 挤废 `B`） | **PASS（已修）** | 两条路径均 `retryA=409 stale` 且 **`look=0, gen=0`**（前置拦截零查询），`statusBAfter='ready'`, `confB=200 (V2)` |
| **LB-10c** | 同槽位已受理 `B` 并显式取消后，旧 `A`（`unknown` & `ready`）重试预览 | **FAIL**（复活 `A`） | **PASS（已修）** | 两条路径均 `retryA=409 stale` 且 **`look=0, gen=0`**，`B` 取消绝不复活 `A` |
| **LB-10d** | 同会话独立选区（重复句第一处 `B` vs 第二处旧 `A`） | PASS | **PASS** | `resA='preview'`, `stOther='ready'`, `B` 确认 V2 后 `A` 返 `409 stale`, `gen=0, look=1` |
| **LB-10e** | 换会话 `T2` 新要求 `B` vs 会话 `T1` 旧 `A`，绑定后 `T2` 接手/取消/确认 | PASS | **PASS** | `resAT1='preview'`, `t2HijackAll403=true`, `confARev=2`, `confBStale='stale'`, `gen=0, look=1` |
| **LB-10f** | 同键异文 `409 conflict` 不污染旧 `A` | PASS | **PASS** | `conflictChangedInst='conflict'`（`look=0`），原样 `A` 仍恢复并确认 V2（`gen=0, look=1`） |
| **LB-10g** | 未曾预览直接取消 `B`（仅提前取消）发生在 `A` 查询在途 | **FAIL**（误判 `409 stale`） | **PASS（已修）** | 落盘 `value_digest=null, expires=9007199254740990`（`MAX_SAFE_INTEGER - 1`），`A` 保留并返 `200 preview`（`gen=0, look=1`） |
| **LB-10h** | `A` 报 `stale` 且 `B` 取消后，用户主动新键 `C` 预览并确认 | PASS | **PASS** | `lateAError='stale'`, `freshCConfirmedRev=2`, `gen=0, look=1`（0 自动重发生成） |

### 3.3 第十树专项补测（`T10-01` ~ `T10-04`，全部 4/4 PASS）

| 用例 | 实测覆盖点 | 关键原始计数与分阶段增量（区分仅预览 vs 真实交付） |
| --- | --- | --- |
| **T10-01** | **两类新取消持久化 + 重复取消不改事实 + 冷重启 + 仅预览 vs 真实交付表增量** | **分支 1（提前取消 `b-before`）**：首次取消写入 `expires=9007199254740990`，重复取消不变；冷开后旧 `A` 预览前：`versions=1, files=1, messages=1, receipts=1, revisions=0, revision_previews=1` → **仅预览后**：`versions=1, files=1, messages=1, receipts=1, revisions=0, revision_previews=2`（**零版本/消息/回执增量**） → **另行确认真实交付后**：`versions=2 (+1), files=2 (+1), messages=3 (+2), receipts=2 (+1), revisions=1 (+1), revision_previews=1`；`gen1=0, look1=1`。<br>**分支 2（受理后取消 `b-after`）**：首次取消写入 `expires=9007199254740991`（`MAX_SAFE_INTEGER`），重复取消不变；冷开后旧 `A` 重试返 `409 stale`（HTTP reason `'Stale Revision'`），`gen2=0, look2=0`，`versions=1`（零写入）。 |
| **T10-02** | **真实第九树 `67b32f69` 旧格式歧义取消行切第十树 `4782d3e7` 重开** | 第九树落盘旧取消行 `old-ambig-b`: `{ value_digest: null, expires: 1797911550147 }`；切第十树重开后三端同时测旧 `A` 预览：HTTP `409` + `statusText='Uncertain Preview'` + `{version:1,ok:false,error:'stale'}`、CLI `exit=1` 同体、stdio MCP `isError=true` 同体；`oldRowAfter` 与 `oldRowBefore` 逐字段全等（**零回填**）；`gen=0, look=0`；随后用户用新键 `fresh-c-ambig` 一次预览确认交付 **V2**。 |
| **T10-03** | **冷开 + 真双 OS 进程 WAL 竞争（PID `41240` vs `41241`）+ 未确认即冷重启核增量与冷重放** | 升级后基线：`versions=1, receipts=1, revisions=0, revision_previews=0` → 双进程并发 `preview` 精确 1 胜 1 败（`403`），`dualGenerateCalls=0, dualLookupCalls=2` → **未确认即停机冷开**：`versions=1, receipts=1, revisions=0, revision_previews=1`（仅预览态零交付增量），败方会话确认仍 `403` → 赢家确认交付 V2：`versions=2 (+1), files=2 (+1), messages=3 (+2), receipts=2 (+1), revisions=1 (+1), revision_previews=0` → CLI 用静态 token 重放 `replayed=true` 且 `receiptId` 一致，`coldGen=0, coldLook=0`。 |
| **T10-04** | **受托 `writer` 迁入 v7 未决作业 vs 本人 `a` 同选区预览与提交竞争** | 本人 `a` 先对同一选区建新预览 `owner-b` → 受托 `writer`（独立主体与 `grant_id`）经 stdio MCP 恢复自己迁入的 v7 作业成功（`gen=0, look=1`），且响应不含 `replacement`/原文/机密段（`writerNoReplacementLeak=true`）→ 本人 `owner-b` 保持 `ready`（未被受托覆盖）并先确认交付 V2 → 受托 CLI 确认旧 `previewId` 精确返 `409 stale`（`exit=1`），`versions=2` 无覆写。 |

---

## 4. 分项差异、边界观察与未测范围

1. **已核实差异（非第十树新回归）**：
   - **原独立审计未更新（已知）**：第十树未修改三份独立审计文件，`SKIP_AUDIT=0` 时 `LB-01..04` 仅在原 `tests/b043-audit.ts line 161` 因未识别可选表 `revision_recovery` 报红；无未决旧作业的 `LB-09` 仍以 `exit=0` 通过原审计。待新独立审计合并后，可用同一套脚本一键复测 `SKIP_AUDIT=0`。
   - **`LB-08b` 错误码边界（同第九树）**：对已登记合格迁入旧作业，`changedInst` 返 `409 conflict`、`staleHead` 返 `409 stale`（均 `gen=0, look=0`），而 `wrongMode`（`mode='replace'`）、`bareLegacy`（无 `phase/mode`）、`directConfirm`（无预览直确认）先命中 `src/revision.ts:327` 前置门控返回 `403 forbidden`（零查询、零写入）。此属协议错误码粒度取舍（偏严防探测 vs 细分 `conflict`/`clarify`），供 Dev/Lead 按契约确认。
2. **代码边界观察（供参考，非缺陷）**：
   - `laterChoice()`（`src/revision.ts:271-287`）采用 `(request_digest<>? OR mode<>?)` 精准匹配“不同键不同要求”，与 Lead 裁定“不扩大到同要求重试或新预览”一致；`retire()` 以 `AND value_digest IS NOT NULL` 保证重复取消幂等且不改写提前取消或已被取代的既有事实；`web/SelectionReply.tsx:234-236` 与 `src/client.ts:20-23` 通过本地 HTTP/1.1 reason phrase `Uncertain Preview` 映射提示文案“无法确认旧预览是否仍有效，请重新预览后确认”，且三端 wire JSON 保持严格一致 `{version:1,ok:false,error:'stale'}`。
3. **明确未测范围（按分工排除）**：
   - 旧 v8 单段 `session_digest` 历史物理编码对照（由原 Codex 成员独立核对，本报告未重复）；
   - 新独立审计合并后的 `SKIP_AUDIT=0` 全绿验收（独立审计三文件在第十树尚未更新）；
   - 浏览器双屏 Chrome 视觉与文案交互（本轮未开浏览器，仅做 HTTP/CLI/stdio MCP 三端协议与代码核对）；
   - 全仓回归测试、正式千并发压测与 QA 独立验收（未触碰 QA 题与 QA 资料）。

---

## 5. 一键复跑入口与清理核验

- **可复跑脚本（均自动导出干净树并随退出清理临时目录）**：
  - 联跑主集 `LB-01..09` + 补核 `LB-10a..h`：
    `SKIP_AUDIT=1 bash .evidence/B043-legacy-boundary-neon/tree9-67b32f69/rerun-all.sh 4782d3e79b773593743d533e7a92618696c7562e <label> <out-dir>`
  - 跑第十树专项 `T10-01..T10-04`：
    `bash .evidence/B043-legacy-boundary-neon/tree10-4782d3e7/rerun-tree10-extra.sh 4782d3e79b773593743d533e7a92618696c7562e <label>`
- **临时资源清理与主仓核验**：
  - 所有临时导出与站点目录（`tmp-rerun-*`、`tmp-extra-*`）已随 `trap cleanup EXIT` 自动删除，无残留临时目录、无残留后台进程或监听端口；
  - 主仓 `HEAD` 保持 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`、暂存区保持原 `42` 文件零改动；两份先验封存 SHA-256 校验均 `OK`；第八树红例与第九树证据全部完好保留。
