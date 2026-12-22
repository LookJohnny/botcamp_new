# B04.3 第十四树（`160a0690`，合入 `f13fd9e7` 新独立审计）`SKIP_AUDIT=0` 全量黑盒复验报告

## 1. 复验范围、基线核实与模型档可证程度

- **任务依据**：`task-redacted` / `ctx-redacted`（`orca_session_id:ref-redacted`），对首棵合入 `f13fd9e7` 新独立审计的第十四树 `160a0690599a5ea553b73246bf4b36aef7412aaa`（112 文件，父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）开启新审计（`SKIP_AUDIT=0`）原样复跑全部既有黑盒套件。
- **配置与实际模型档可证程度**：当前常驻会话 `orca_session_id:ref-redacted` 启动派工元数据明确声明 `Configured model=gemini-4-neon effort=xhigh`（**Gemini Neon XHigh**）；本轮追加派工前导文本未重复打印模型行，且本机 Mac mini shell 无独立上游遥测接口可做二次反查，已如实注明、不作猜测。
- **工程与树基线核实**（先 `source $BOTCAMP_ENV` 再进入 `../../../..`）：
  - 物理路径 `pwd -P`：`../../../..`
  - 主仓 `HEAD`：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（零改动），暂存区保持原 `42` 个文件零改动；
  - 第十四树：`160a0690599a5ea553b73246bf4b36aef7412aaa`（`git cat-file -t` = `tree`，`112` 文件；较第十二树 `fc298eb7` 变动 13 文件 `+1153/-124`，含 `tests/b043-audit.ts`、`tests/b043-audit-semantics.ts`、`tests/b043-audit-semantics.test.ts` 新审计合入）；
  - 实跑前封存先验：`sealed-tree14-expectations.json`（SHA-256 `4868bc94ee86edb3b21ab8f0865f4ff69207d13dda3bc7189c2b5cac2e52c907`，校验 `OK`）。
  - 全部既有脚本、先验、旧日志均原样保留、零修改；仅写入 `.evidence/B043-legacy-boundary-neon/tree14-160a0690/`，全部基于干净 `git archive` 导出与本机合成 WAL 站点。

---

## 2. 执行命令、退出码与逐项分母总览

| 序号 | 复验套件（原样脚本，零放宽） | 命令（均先 `source $BOTCAMP_ENV && cd ../../../..`） | 退出码 | 实测分母与通过数 | 与第十二树 `fc298eb7` 对比 | 证据路径 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **主黑盒集 `LB-01..LB-09`（`SKIP_AUDIT=0`，开启 `f13fd9e7` 新独立审计）** | `SKIP_AUDIT=0 bash .evidence/B043-legacy-boundary-neon/tree9-67b32f69/rerun-all.sh 160a0690599a5ea553b73246bf4b36aef7412aaa tree14-full-audit .evidence/B043-legacy-boundary-neon/tree14-160a0690/logs` | **`0`** | **`10 / 10 PASS`**（4.14s） | 由第十二树 `6/10`（旧审计 L161 报红 4 项）**转 `10/10` 全绿！** | `logs/tree14-full-audit-main.log`<br>`logs/tree14-full-audit-main-metrics.json` |
| 2 | **迟到与两类取消补核 `LB-10a..LB-10h`** | （同上 `rerun-all.sh` 第二段） | **`0`** | **`8 / 8 PASS`**（0.52s） | 保持 `8/8` 全绿 | `logs/tree14-full-audit-lb10.log`<br>`logs/tree14-full-audit-lb10-metrics.json` |
| 3 | **LB-08b 严格裁定集 `R1..R7`（`msg-redacted`，含三端）** | `bash .evidence/B043-legacy-boundary-neon/lb08b-4782d3e7/run-lb08b-ruling.sh 160a0690599a5ea553b73246bf4b36aef7412aaa tree14-ruling .evidence/B043-legacy-boundary-neon/tree14-160a0690/logs` | **`0`** | **`7 / 7 PASS`**（4.30s） | 保持 `7/7` 全绿 | `logs/tree14-ruling.log`<br>`logs/tree14-ruling-metrics.json` |
| 4 | **T10 新旧取消与双进程冷开专项 `T10-01..T10-04`（原样脚本）** | `bash .evidence/B043-legacy-boundary-neon/tree14-160a0690/run-tree14-t10.sh 160a0690599a5ea553b73246bf4b36aef7412aaa tree14-t10-extra` | **`1`** | **`3 / 4 PASS, 1 FAIL`**（1.46s；仅 `T10-02` 失败：`200 !== 409`） | 较第十树 `4/4` 发生 1 项行为变化（详见第 4 节最小复现与根因） | `logs/tree14-t10-extra.log`<br>`logs/tree14-t10-extra-metrics.json` |
| 5 | **`T10-02` 最小复现诊断 + 新审计对两类新取消哨兵核账**（`DIAG-1..DIAG-2`） | `bash .evidence/B043-legacy-boundary-neon/tree14-160a0690/run-tree14-t10-diag.sh 160a0690599a5ea553b73246bf4b36aef7412aaa` | **`0`** | **`2 / 2 PASS`**（0.59s） | 精准复现 Tree-9 三路旧取消在第十四树的行为与新审计 `exit=0` | `logs/tree14-t10-02-diag.log`<br>`logs/tree14-t10-02-diag-metrics.json` |

**汇总**：既有四套原样黑盒回归共 **`29` 项分母**，实测 **`28 / 29` 通过、`1 / 29` 失败（`T10-02`）**；另加 2 项诊断与新取消哨兵新审计验证 **`2 / 2` 通过**。

---

## 3. 核心验收点逐项核对（含第十二树旧审计 L161 修复确认）

1. **第十二树 `LB-01..LB-04` 旧版 `tests/b043-audit.ts line 161` 问题已彻底解决**：
   - `LB-01`（本人迁入 v7 `unknown` 首次绑定确认冷开）：`auditStatus=0, auditStderr=""`，`v8Generate=0, v8Lookup=1`，冷开增量 `versions 1→2, files 1→2, messages 1→3, receipts 1→2, revisions 0→1, revision_previews 0→0`；
   - `LB-02`（本人迁入 v7 `ready` 复用 `genReady=0, lookReady=0` + `processing` 等待后超时 `lookProc=1`）：`auditStatus=0, auditStderr=""`；
   - `LB-03`（受托 `writer` 迁入 v7 `unknown`，stdio MCP 零泄露、CLI 确认 V2、撤权优先）：`auditStatus=0, auditStderr=""`，`writerPrevNoReplacement=true`，`v8Generate=0, v8Lookup=1`；
   - `LB-04`（双会话竞态 + 中途注销不毒害 + **真双 OS 进程 PID `88803`/`88808` WAL 竞态**）：`auditStatus=0, auditStderr=""`，`dualGenerateCalls=0, dualLookupCalls=2`；
   - `LB-09`（已交付 v7 本人+受托回执推进至 V4 后冷重放、撤权优先）：`auditStatus=0, auditStderr=""`，`v8Gen=0, v8Look=0`；
   - `DIAG-2`（新独立审计直跑 `T10-01` 两类新取消哨兵 `9007199254740990` / `9007199254740991` 站点）：两分支均 `status=0, stderr=""`。
2. **三端、授权、双进程、查询中途失权、零新生成、冷开确认与拒绝逐表零增量**：
   - `R1..R7`（7/7，`exit 0`）：HTTP、真实 CLI、stdio MCP 三端对本人与受托在绑定前/后三类输入（`409 conflict` / `422 clarify`，含缺编号与未签发 UUIDv4）、非法结构 `400 invalid`、未登录 `401`、无权/受托越界/换委托 `G2`/代次变更/来源不明/跨会话/未绑定取消 `403`、头版推进 `409 stale` 与撤权 `403` 分列且撤权优先、已交付重放全绿；所有拒绝前后全表哈希**逐字节零增量**，受托零泄露，拒绝后合法恢复一次交付 V2。
   - `LB-05`（查询中途 `revoke`/`switch`/`logout`/`head-advance` 丢弃迟到结果零泄露零写入）、`LB-06`（失败查询保持 `unknown` 不误报取消/无权）、`LB-07` / `LB-08a`（原生 v8 丢绑定、历史失权/过期/换助手/`expected IS NULL`/终结失败全 `403` 零写入）、`LB-10a..LB-10h`（8/8）、`T10-01` / `T10-03`（双 OS 进程 PID `89238`/`89243` 未确认冷开仅预览零交付表增量 + 确认交付 V2 + 冷重放）/ `T10-04`（受托 vs 本人同选区）全部通过。

---

## 4. 失败最小例与根因分析：`T10-02`（`200 !== 409`）

- **原始失败事实（原脚本未放宽）**：
  - 用例：`.evidence/B043-legacy-boundary-neon/tree10-4782d3e7/b043-tree10-extra.test.ts:257`（`T10-02`）
  - 复现步骤：父版 `4a2460d3` 造出未决 v7 作业 `A`（从未签发预览）→ 第九树 `67b32f69` 对同会话同选区执行 `phase='cancel', mode='replace'` 落盘旧格式取消行 `old-ambig-b { value_digest: null, expires: now+lifetime }` → 切第十四树 `160a0690` 重开并请求 `A` 改写预览（`phase='preview', mode='rewrite'`）。
  - 预期（按第十树行为封存）：返回 `409 stale`（HTTP `Uncertain Preview`），`lookup=0`。
  - 第十四树实测：返回 **`200 OK`（`status: 'preview'`）**，`lookup=1`，`versions=1`（未自动写稿，仍需另行 `confirm`），旧取消行未回填，新审计 `exit=0`。
- **精确代码变更定位（第十树 `4782d3e7` → 第十二/十四树 `160a0690`）**：
  - `src/revision.ts:352` 将 `if (displaced) return displaced` 收窄为：
    `if (displaced && (displaced !== uncertainPreview || plan?.value_digest)) return displaced`
    并注释 *"An ambiguous cancellation can block an issued old confirmation only. A job that never issued a preview still needs its first session."*
- **`DIAG-1` 三路最小对照（均从真实父版 v7 未决 `A` + 真实第九树旧取消 `B` → 第十四树重开）**：

| 第九树落盘的旧取消路径 | 是否有 `revision_jobs(B)` | 第十四树重试 `A` `preview` 返回 | `lookup` | `versions` | 旧行零回填 | 新审计 `b043-audit.ts` |
| --- | --- | --- | --- | --- | --- | --- |
| `t9-replace-cancel-before`（提前取消 `replace`） | `false` | **`200 OK` (`preview`)** | `1` | `1`（未交付） | `true` | `exit 0` |
| `t9-replace-cancel-after`（先预览 `replace` 再取消） | `false` | **`200 OK` (`preview`)** | `1` | `1`（未交付） | `true` | `exit 0` |
| `t9-rewrite-cancel-after`（先预览 `rewrite` 再取消） | `true` | **`409 Stale Revision` (`stale`)** | `0` | `1`（未交付） | `true` | `exit 0` |

- **定性供 Dev / Lead 确认**：
  - 该变更与 `B04.3-预览取代与并发裁定.md` 中的字面限定（*"阻止旧 A 直接交付...该兼容规则不适用于...从未签发过预览的旧作业"*）对齐：未曾签发预览的旧作业 `A` 不能直接交付，用户此处显式请求 `preview` 仅得到一份需另行 `confirm` 的新预览（零直接写稿），且新写的受理后取消（`T10-01` 分支 2、`LB-10c`）和含 `revision_jobs` 的旧 `rewrite` 取消（`t9-rewrite-cancel-after`）仍确定性拦截为 `409 stale`。
  - 需明示的剩余边界反例：仅当历史第九树站点曾对 `mode='replace'` 预览并取消 `B`（`hasJobB=false`，旧格式物理不可区分）时，切第十四树重开后重试未绑 v7 作业 `A` 会允许生成新预览（`200 preview`，`lookup=1`，无自动写入）而非保守拦截 `409 Uncertain Preview`。按本轮“不改既有断言、按实留证”要求，原样保留 `T10-02` 失败记录，交由 Dev/Lead 确认是否保持此收窄口径。

---

## 5. 已知单列项、未实测项与清理核验

- **已知待修项（按交接单列，本轮未触及）**：第十四树尚未修正 **v4 已交付作业新增列缺值**。
- **尚未实测项（按分工排除）**：
  1. 原 Codex 负责的旧 v8 单段 `session_digest` 历史物理编码（含本树 `src/revision.ts:424` `tokenOnly` 首次出稿重排 `rowid` 专项）；
  2. v4 历史库升级补齐新增列（待后续树修复后验证）；
  3. 双屏 Chrome UI（含本树 `web/SelectionReply.tsx` / `Workspace.tsx` 改动）、全仓测试、千并发压测与 QA 独立验收（未触碰 QA 题与 QA 资料）。
- **清理与完好性核验**：所有临时导出与运行时目录（`tmp-rerun-*`、`tmp-ruling-*`、`tmp-t10-*`、`tmp-diag-*`）均由正常授权的脚本 `trap cleanup EXIT` 自动清理，无强制清理动作，无残留临时目录或后台进程；全部 5 份封存先验 SHA-256 校验 `OK`；主仓 `HEAD 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`、原 `42` 暂存文件及既有证据零改动。
