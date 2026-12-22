# B04.3 第十六树（`9a8a7278`）`msg-redacted` 原样八项与查询期过期专项黑盒复验报告

## 1. 复验范围、基线核实与模型档可证程度

- **任务与裁定依据**：`task-redacted` / `ctx-redacted`（`orca_session_id:ref-redacted`），对第十六树 `9a8a7278a9d6f45e18711897eee164c650307b3e`（115 文件，父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）按 Lead 裁定 `msg-redacted` 原样复跑既有 8 项黑盒断言（`C1..C7`），并补充覆盖查询期间过期、零续期、先查状态再确认重试、两段后缀追加保留首段、独立选区与跨会话、以及 `f13fd9e7` 审计单点 vs 两点差异分离（`T16-01..T16-05`）。
- **配置与实际模型档可证程度**：派工会话配置明确声明 **`Configured model=gemini-4-neon effort=xhigh`**（**Gemini Neon XHigh**）；唯一直接核实依据为 Orca 派工运行配置元数据，本机 Mac mini shell 无独立上游遥测接口可做二次反查，已如实注明、不做猜测。
- **工程与树基线核实**（先 `source $BOTCAMP_ENV` 再进入 `../../../..`）：
  - 物理路径 `pwd -P`：`../../../..`
  - 主仓 `HEAD`：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（零改动），原 `42` 个暂存文件零改动；
  - 第十六树：`9a8a7278a9d6f45e18711897eee164c650307b3e`（`git cat-file -t` = `tree`，`115` 文件；较第十四树 `160a0690` 变动 14 文件 `+725/-50`，独立审计三文件仍为 `f13fd9e7`）；
  - 实跑前封存先验：`sealed-tree16-expectations.json`（SHA-256 `e7c133da177173dda1df60104db2a01c37eb0a8f74d701ddc97b5cd8a0b6c899`，校验 `OK`）。
  - 完整保留第十四树 `6/8` 失败证据及更早所有先验、脚本与日志；所有新产出独占写入 `.evidence/B043-legacy-boundary-neon/tree16-9a8a7278/`，全部基于干净 `git archive` 导出，包装脚本仅对自有 `mktemp -d` 目录使用普通 `rm -r`，**无强制清理动作**。

---

## 2. 执行命令、退出码与总览

- **统一复跑命令**（先 `source $BOTCAMP_ENV && cd ../../../..`）：
  ```sh
  bash .evidence/B043-legacy-boundary-neon/tree16-9a8a7278/run-tree16.sh 9a8a7278a9d6f45e18711897eee164c650307b3e
  ```
- **退出码与分母**：
  - **既有原样 8 项（`C1..C7`，脚本 `.evidence/B043-legacy-boundary-neon/tree14-160a0690/t10-02-ruling-2927de69/t10-02-ruling-2927de69.test.ts`）**：**`RULING_EXIT=0`**，**`8 / 8 PASS`**（`2.25s`）——较第十四树 `6/8`（`C3c`、`C6` 报红）**全部转绿！**
  - **第十六树专项 5 项（`T16-01..T16-05`，脚本 `tree16-9a8a7278/tree16-extra.test.ts`）**：**`EXTRA_EXIT=0`**，**`5 / 5 PASS`**（`1.28s`）！
  - **总退出码**：**`TREE16_EXIT=0`**（**`13 / 13` 全绿**）。
- **脱敏证据**：
  - 原样 8 项日志与指标：`logs/tree16-t10-02-ruling.log`、`logs/tree16-t10-02-ruling-metrics.json`
  - 专项 5 项日志与指标：`logs/tree16-extra.log`、`logs/tree16-extra-metrics.json`

---

## 3. 原样 8 项（`C1..C7`）第十四树 vs 第十六树实测对照

| 用例 | 核心覆盖点（`msg-redacted`） | 第十四树 `160a0690` | 第十六树 `9a8a7278` | 第十六树关键计数与表增量 |
| --- | --- | --- | --- | --- |
| **C1** | 迁移明确未签发 A（本人 & 受托 `G1`）+ 第九树歧义旧 B：首次预览 → 冷开 #1（跨会话 `403`）→ 单次确认 V2 → 冷开 #2 重放 | PASS | **PASS** | 本人/受托均 `gen=0, look=1`；预览后零交付增量（`versions=1, messages=1, receipts=1, revisions=0`），旧 B 行不变；确认后精确增量 `+1/+1/+2/+1/+1`，重放 `replayed=true`，单点审计 `exit 0` |
| **C2** | 缺行/空值不可证（原生 v8 删行 / 迁移 `expected IS NULL` / 删 `revision_recovery` / 旧取消 `value_digest IS NULL`） | PASS | **PASS** | 前三者 `403 forbidden`，第四者 `422 clarify`；均 `gen=0, look=0`，全库表哈希逐字节不变 |
| **C3a & C3b** | 有效旧空留位（`value_digest=''`, `expires > now`）+ 歧义旧 B：跨会话 `T2` `403`、原会话 `T1` 首次签发 + 冷开确认 V2 + 冷重放 | PASS | **PASS** | `T2` 全 `403`；`T1` `200 preview`（`gen=0, look=1`）→ V2 → 冷重放 `replayed=true`，旧 B 不变，单点审计 `exit 0` |
| **C3c** | **已过期旧空留位（`expires <= now`）+ 歧义旧 B（`unknown` & `ready` 两路）** | **FAIL**（均返 `200 preview` 并续期） | **PASS（已修！）** | 两路均严格返回 **`409 stale`（HTTP `Uncertain Preview`）**，**`gen=0, look=0`**，`versions=1`，旧 B 不变 |
| **C4** | 同范围 B 可证后来获受理（新写受理后取消 / 第九树 `rewrite` 受理后取消 / 活跃 B / 有效旧空留位遇受理后取消 B） | PASS | **PASS** | 四路全 **`409 stale`（`Stale Revision`）**，`gen=0, look=0`，单点审计 `exit 0` |
| **C5** | 已签发旧单段 A + 第九树歧义旧 B（HTTP / CLI / stdio MCP 三端阻断 + 零回填 + 新键 C 交付 V2） | PASS | **PASS** | 三端全 **`409 stale`（`Uncertain Preview`）**，`gen=0, look=0`，旧 B 零回填，新键 C 确认 V2，单点审计 `exit 0` |
| **C6** | **首次签发后新要求 C 取代 A**（`migrated-v7` 与 `valid-empty-tokenOnly` 两路） | **FAIL**（`tokenOnly` `revision.status` 返 `200 ready`） | **PASS（已修！）** | 两路 `aConfirm`、`aRetry`、**`aStatus` 全严格 `409 stale`**，`cConfirmRev=2` 且正文为 C，旧 B 不变，`gen=0, look=1`，单点审计 `exit 0` |
| **C7** | T10-02 样本重验身份、许可、代次、输入与头版守卫 | PASS | **PASS** | 未登录 `401`、跨号/换委托/换代次/撤权 `403`、头版推进 `409 stale`，均 `gen=0, look=0`，全库零写入 |

---

## 4. 第十六树专项 5 项实测（`T16-01..T16-05`）与待合并核账分离

1. **`T16-01` · 过期旧空留位零续期与零额外操作（`unknown` & `ready`）**：
   - 两路均返 **`409 stale`（`Uncertain Preview`）**，**`gen=0, look=0`**，`planAfter === planBefore`（`expires`/`id`/`value_digest`/`session_digest` 逐字段零变动、严格不续期），全库表哈希**逐字节不变**；
   - 正常 `unknown` 样本单点审计 `exit 0`；对抗合成 `ready`+`value_digest=''` 样本（事务中正常不会产生）如实记录单点审计在 `b043-audit.ts:281` 报 `empty-digest preview requires unready generation job`（属预置对抗状态本身触发审计不变量，与产品拒绝零写入无冲突）。
2. **`T16-02` · 查询期间过期（mid-lookup expiry，初始有效 `expires=+120ms`，`lookup` 耗时 `240ms`）**：
   - **遇歧义旧 B（`withAmbiguousOldB`）**：`lookup` 返回时留位已过期，事务内重验正确拦截并回滚，返回 **`409 stale`（`Uncertain Preview`）**，`gen=0, look=1`，`versions=1`，**`planRenewed=false`**，`value_digest` 仍为 `''`，`session_digest` 仍单段，`job.state` 保持 `'unknown'`，旧 B 不变，单点审计 `exit 0`；
   - **无歧义旧 B 对照（`withoutOldB`）**：无竞争冲突时合法续期并首次出稿 `200 preview`（`planRenewed=true`，追加两段，单点审计 `exit 0`）。
3. **`T16-03` · 两段后缀追加保留原首段（旧已签发不补）+ 严格时序“先查状态、再确认、再重试”**：
   - 已签发旧单段 A 遇阻后 `session_digest` 保持原单段零改动（`issuedOldStayedSingleSegment=true`）；
   - 有效旧空留位 A 首次签发后 `session_digest` 由单段升级为 3 段且首段与原单段逐字符一致（`firstIssueAppendedTo3SegmentsPreservingPrefix=true`）；
   - 同槽位 C 受理后，按**先 `revision.status(A)` → 再 `confirm(A)` → 再 `preview(A)` 重试**顺序调用，三者依次均返 **`409 stale`**，全库表哈希零变化；随后 C 确认交付 V2 且冷开重放通过，单点审计 `exit 0`。
4. **`T16-04` · 独立选区、跨会话与冷开重放**：
   - 同会话第一处独立选区 `D`/`D2` 与跨会话 `T2` 同选区预览均不阻断、不取代 `T1` 的 `A`（`revision.status(A)` 保持 `ready`）；`T2` 尝试确认 `A` 返 `403`；冷开后 `T1` 确认 V2 并冷重放 `replayed=true`，单点审计 `exit 0`。
5. **`T16-05` · 原树产品结果 vs 待合并增量审计精确分离**：
   - **原树单点审计（`audit(site.sqlite)`）**：`singleSnapshotOk=true`（`exit 0`），证明第十六树静态落盘结构合法；
   - **当前 `f13fd9e7` 两点增量审计（`audit(site.sqlite, beforeBaseline)` 跨首次签发前后）**：实测 `twoPointOk=false`，报错 `preview session binding changed`（对比旧单段哈希与新三段哈希）。此为**已知待合并的独立审计增量项**（审计三文件在第十六树仍为 `f13fd9e7`，尚未合入允许首签后追加选区与头版两段的增量核账规则），与第十六树产品行为正确性明确分离。

---

## 5. 未测项与清理核验

- **未测项**：
  1. 待合并的独立审计增量合入后，对 `T16-05` 两点基线核账（`audit(file, before)`）复测转绿；
  2. 本树新增的 4/5 旧内置替换复算（`src/legacy-delivery.ts` / `tests/b043-completed-upgrade.ts`）与原第 17 题（由其他成员核对）；
  3. 双屏 Chrome UI、全仓测试、千并发压测与 QA 独立验收（未触碰 QA 资料与真实备份）。
- **清理与完好性**：所有临时导出目录（`tmp-t16-*`）已随普通 `rm -r` 自动清理，无强制清理动作、无残留目录或后台进程；脱敏检查通过；全部 7 份封存先验 SHA-256 均校验 `OK`；第十四树 `6/8` 与更早所有日志、脚本、主仓 `HEAD 4a2460d3` 及 `42` 暂存零改动。
