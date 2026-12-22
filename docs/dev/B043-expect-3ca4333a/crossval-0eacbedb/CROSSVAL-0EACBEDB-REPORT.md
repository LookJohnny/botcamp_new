# B04.3 · 第十八树 `0eacbedb`（已合入 `fbf29931` 三份新独立审计）原封存独立预期全量交叉复验报告

- **综合裁决（原封存开发自测批次 · 真实合并成品，未叠加任何外部补丁）**：**业务语义 100% PASS（0 产品失败、0 新审计语义分歧、0 双侧同错、0 相对第十六树 `9a8a7278` 差异）；原样位置式语义探针按预期红灯（exit `1`，0/5）并完整保留，系 `fbf29931` 审计顶部新增 38 行代码致复核断言整体顺移 +38 行及新增 `(audit_conflict)` 分类后缀所致，独占副本按同一业务断言严格映射到新行号复验 5/5 PASS（exit `0`）**
  - **123 / 123 唯一 `(focus, question, notes)` 三元组 PASS**（**243 / 243 三端双范围执行 PASS**：真实 HTTP 177 次、真实 CLI `src/cli.ts` 33 次、真实 stdio MCP `src/mcp.ts` 33 次；`selection` 189 次、`whole` 54 次）
  - **原 7 次回归（`repro-5-remaining-failures.ts`）**：**7 / 7 PASS（退出码 `0`）**
  - **重放、冷开与表增量**：原键幂等重放 **30 / 30 PASS**，冷重启复读 **17 / 17 PASS**，表增量（含全部 243 次 `draft_actions = 0`、`revision_jobs = 0`、`versions = 0`）与完整答复理由断言 **243 / 243 PASS**，`fbf29931` 新独立审计进程（1,501 行、16 张审计表）**243 / 243 退出 `0`**
  - **7 / 7 T22 历史旧库冷切与独立植错 PASS** + **5 / 5 严格语义映射单表植错断言 PASS**（原样位置式探针 `0 / 5` 红例保留在 `raw-t22c-semantic-lines.json`）
  - **6 / 6 授权与选区控制（`authControls`）PASS**
- **受测精确树**：`0eacbedbc7ef30ae682165b937c00ebee226f6cc`（经 `git --no-optional-locks ls-tree -r` 核对精确 **115 文件**，唯一父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`；全程仅由 `git --no-optional-locks archive` 导出至独立临时目录实测，不叠加补丁，不改主仓、测试源或已有证据）
- **相对第十六树 `9a8a7278` 的变更核实**：
  - 变更文件（6 项）：`README.md`、`src/revision.ts`、`tests/b043-recovery-upgrade.ts` 以及合入 `fbf29931` 的三份审计文件：
    - `tests/b043-audit.ts`：`138438dd` → **`932a637b`**（1,501 行，新增 `AuditFailure`/`AuditFailureCategory`、`--legacy-witness`、历史内置改写复算 `builtinColloquial` 等，复核断言顺移 +38 行，stderr 格式升级为 `B04.3 audit failed at line <N> (<category>)`）
    - `tests/b043-audit-semantics.ts`：`d7f85ed3` → **`89de9b3d`**
    - `tests/b043-audit-semantics.test.ts`：`aa4583e5` → **`95d0fe46`**
- **可核实的模型与推理档位**：B04.3 Gemini 独立预期成员（`task-redacted` / `ctx-redacted`）。Orca 派工上下文显式声明配置为 **`model=gemini-4-neon effort=xhigh`**（**Gemini Neon XHigh**）；本机沙盒内无额外远端推理服务端回执接口可供二次校验，如实按派工配置记录、不作猜测。
- **独立边界、技能流程与封存纪律**：
  - 核对 `AGENTS.md`、`team/Dev.md`、`team/当前任务.md`、`F52`/`S17`/`S03` 无变动，按 `~/.agents/skills` 下 `tdd`、`diagnosing-bugs`、`code-review` 沿用未修改的手工封存预期批次实跑；检查旧脚本确认不含 `pkill`/`killall`/`SIGKILL`/`git clean`/`git reset` 等强制清理命令；测前与测后均复核全部 **15 份既往 SHA-256 清单 100% OK**。
  - **0 业务失败需要披露，全部 50 组通过的隐藏样例继续严格封存，不披露其题面。**

---

## 1. 三类结果严格区分：原样跑 / 严格语义重映射对照 / 实际故障库非零拒绝

### 1.1 原样跑结果（Unmodified Raw Runs — 完整保留）

1. **原样 `runner-line95-fixed.ts --suite all`（退出码 `0`）**：
   - **123 / 123 唯一三元组、243 / 243 执行 PASS**：
     - 未受理 / 预期 `422 clarify` 全表零写：**`10 / 10` 三元组（`16 / 16` 次执行）**，意外拒绝 `0`，应 clarify 却误受理 `0`。
     - **实际受理分母（`200 ok reviewed`）**：**`113` 唯一三元组（`227` 次执行）**，其中 `t01_t22` 42/43（105/106 次）、`supplement_c5571a55` 18/20（34/36 次）、`retained_positives`（X03/X04/B22）5/5（14/14 次）、`unseen_sealed` 48/55（74/87 次）。
     - 受理结论与理由分布：`supported = 94`、`contradicted = 21`、`conflict = 11`、`unverified = 101`、`clarify_zero_write_pass = 16`。
     - 产品 vs `fbf29931` 新审计：结论差异 **`0`**、仅完整答复差异 **`0`**、其他分歧 **`0`**、双侧同错（结论错 / 仅答复理由错）**`0 / 0`**；全部 243 次执行的新审计进程均退出 **`0`**。
     - 重放与冷开：**`30 / 30`** 原键幂等重放 PASS、**`17 / 17`** 冷重启复读 PASS、**`243 / 243`** 表增量（`draft_actions = 0`、`revision_jobs = 0`、`versions = 0`）与完整理由 PASS。
   - **授权与选区控制（`authControls`）**：**`6 / 6` PASS**（`AUTH-01` 合法 `writer` 委托 `200 supported` + 新审计 exit `0`，其余 5 项均预期拒绝且全表 0 写入）。
   - **T22 七组**：**`7 / 7` PASS**（注：`runner-line95-fixed.ts` 的 `classifyAuditError` 仍硬编码 `(?:158|95)`，故 `T22c-1`/`T22c-3` 在 `raw-public-summary.json` 中 `plantedAuditErrorKind` 记为 `audit_failed_line_133` 而非 `audit_outcome_mismatch`，属旧标签分类器未覆盖新行号 `133`，其真实退出码与 `line 133 (audit_conflict)` 均精确拦截）。
2. **原样 `repro-5-remaining-failures.ts`（退出码 `0`）**：**`7 / 7` PASS**（`U33`、`U44a`×2、`U44b`×2、`U45a`、`U23` 全部产品与新审计 exit `0`）。
3. **原样位置式语义探针 `verify-t22c-semantic-lines-raw.ts`（退出码 `1`，原样红例完整保留）**：
   - **`0 / 5` PASS**（证据 `raw-t22c-semantic-lines.json`），所有 5 个干净库均为 exit `0`、所有 5 个植错库均为 exit `1`；红灯的**唯一原因**是 `0eacbedb:tests/b043-audit.ts` 第 14–55 行新增 `AuditFailure`/`AuditFailureCategory`/`AuditOptions`/`builtinColloquial`/`isValidUtf16Range` 导致复核断言整体顺移 **+38 行**，同时第 1498 行新增分类后缀 `(<category>)`：

| 单表纯语义探针用例 | 篡改目标（业务断言） | 旧期望行号（原样红例） | 新树实核行号与完整 stderr（`0eacbedb`） | 语义对照结果 |
| --- | --- | --- | --- | --- |
| `T22c-sem-1-pure-outcome` | 仅改 `reviews.outcome` | `line 95`（原样 FAIL） | `line 133`: `B04.3 audit failed at line 133 (audit_conflict)` | **严格映射 PASS** |
| `T22c-sem-2-pure-answer-label-only` | 仅改 `reviews.answer` 依据标签 | `line 96`（原样 FAIL） | `line 134`: `B04.3 audit failed at line 134 (audit_conflict)` | **严格映射 PASS** |
| `T22c-sem-3-pure-switched-subject-rehashed-only` | 仅改 `reviews.question` 并重算回执摘要 | `line 95`（原样 FAIL） | `line 133`: `B04.3 audit failed at line 133 (audit_conflict)` | **严格映射 PASS** |
| `T22c-sem-4-pure-note-digest-tamper-same-claim` | 仅改源笔记 `messages.text`（保持规范化 `claim` 一致） | `line 98`（原样 FAIL） | `line 136`: `B04.3 audit failed at line 136 (audit_conflict)` | **严格映射 PASS** |
| `T22c-sem-5-pure-reply-message-text` | 仅改助手回复 `messages.text` | `line 51`（原样 FAIL） | `line 89`: `B04.3 audit failed at line 89 (audit_conflict)` | **严格映射 PASS** |

### 1.2 独占副本严格语义重映射对照 & Lead 裁定新增对照边界

- **独占副本 `verify-t22c-semantic-lines-mapped.ts`（退出码 `0`）**：不修改手工预期、不放宽断言，反而采用**精确全等匹配**（`planted.stderr === expectedStderr`，同时核实精确新行号与 `(audit_conflict)` 分类），**`5 / 5` PASS**（证据 `mapped-t22c-semantic-lines.json`），证实全部 4 条核心复核审计断言（`line 89`/`133`/`134`/`136`）在 `fbf29931` 新审计中语义完全等价且严格生效。
- **按 Lead 裁定新增的严格对照边界**：`fbf29931` 新增的历史内置改写复算（`builtinColloquial`，Lead `msg-redacted`）、`--legacy-witness` schema 4/5 离线见证、`witness_invalid`/`insufficient_evidence` 分类及合法消息移动属于迁移与审计专项验证范围；本只复核封存批次如实不将其计作已覆盖，仅确认上述新增逻辑未对只复核主链路、父版历史复核库及 16 张审计表引入任何误差。

### 1.3 实际故障库的非零拒绝汇总

- **`T22b-legacy-real-bug-cold-reopen`**（父版 `4a2460d3` 真实历史错账库冷开）：`fbf29931` 新审计返回 **exit `1`** 检出历史错账，旧记录与重放保持原样，新键复核在新树产出正确结论 `supported`（新增量核对通过）。
- **`T22c-1..5`（5 个植错故障库）与 `T22c-sem-1..5`（5 个单表纯语义植错故障库）**：全部 10/10 干净库 exit **`0`**，全部 10/10 实际故障库均返回 **exit `1`** 非零拒绝并准确命中对应业务断言行与 `(audit_conflict)` 分类。

### 1.4 相对第十六树 `9a8a7278` 对比

| 对比维度 | 第十六树 `9a8a7278`（`f13fd9e7` 审计） | 第十八树 `0eacbedb`（`fbf29931` 审计） | 误差 / 差异 |
| --- | ---: | ---: | ---: |
| 123 三元组 / 243 执行（含 30 重放、17 冷开） | 123 / 123 · 243 / 243 | **123 / 123 · 243 / 243** | **0（结论/答复/错误码/审计退出码逐笔 0 差异）** |
| 原 7 次回归（`repro5`） | 7 / 7（exit `0`） | **7 / 7（exit `0`）** | **0** |
| 授权与选区控制（`authControls`） | 6 / 6（exit `0`） | **6 / 6（exit `0`）** | **0** |
| `T22` 历史旧库冷切与植错（7 组） | 7 / 7（`line 51/95`） | **7 / 7（`line 89/133 (audit_conflict)`）** | 0 业务差异（+38 行号偏移 + 分类后缀） |
| 5 项单表纯语义断言 | 5 / 5（`line 51/95/96/98`） | 原样 **0 / 5**（exit `1`）；严格映射 **5 / 5**（exit `0`） | 0 业务差异（纯 +38 行号偏移 + `(audit_conflict)`） |

---

## 2. 执行命令、退出码与可复跑入口

> 全部命令均先执行 `source $BOTCAMP_ENV && cd ../../../..`。

1. **精确树、审计行号与 15 份既往 SHA-256 清单预检**：`git --no-optional-locks ls-tree -r 0eacbedbc7ef30ae682165b937c00ebee226f6cc | wc -l` → **`115`**（exit **`0`**）；15 份既往清单 `shasum -a 256 -c` 全 **`OK`**（exit **`0`**）。
2. **原 7 次回归**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/repro-5-remaining-failures.ts \
     --tree 0eacbedbc7ef30ae682165b937c00ebee226f6cc \
     > .evidence/B043-expect-3ca4333a/crossval-0eacbedb/repro5-0eacbedb.json
   ```
   - 退出码：**`0`**（7 / 7 PASS）。
3. **原样全量 123 三元组（243 执行）+ 7 组 T22 + 6 组授权选区**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts \
     --tree 0eacbedbc7ef30ae682165b937c00ebee226f6cc \
     --parent-commit 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 \
     --suite all \
     --out-public .evidence/B043-expect-3ca4333a/crossval-0eacbedb/raw-public-summary.json \
     --out-sealed .evidence/B043-expect-3ca4333a/crossval-0eacbedb/raw-full-results.json \
     > .evidence/B043-expect-3ca4333a/crossval-0eacbedb/raw-runner-stdout.log
   ```
   - 退出码：**`0`**（`stage1HashesVerifiedBeforeAndAfter: true`；123/123、243/243、30/30 重放、17/17 冷开、7/7 T22、6/6 授权选区全 PASS）。
4. **原样位置式语义探针（保留红例）**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-0eacbedb/verify-t22c-semantic-lines-raw.ts \
     > .evidence/B043-expect-3ca4333a/crossval-0eacbedb/raw-t22c-semantic-lines.json
   ```
   - 退出码：**`1`**（0 / 5 PASS，纯因 +38 行号偏移，详见 `raw-t22c-semantic-lines.json`）。
5. **独占副本严格语义重映射复验（同一 5 项业务断言，不放宽期望）**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-0eacbedb/verify-t22c-semantic-lines-mapped.ts \
     > .evidence/B043-expect-3ca4333a/crossval-0eacbedb/mapped-t22c-semantic-lines.json
   ```
   - 退出码：**`0`**（5 / 5 PASS，详见 `mapped-t22c-semantic-lines.json`）。

---

## 3. 证据路径、未测边界与清理确认

- **本轮独占证据目录**：`.evidence/B043-expect-3ca4333a/crossval-0eacbedb/`（SHA-256 见 `crossval-0eacbedb-hashes.sha256`）：
  - `CROSSVAL-0EACBEDB-REPORT.md`（本报告）
  - `repro5-0eacbedb.json`
  - `raw-public-summary.json`（脱敏汇总，不含未公开样本题面与原文）
  - `raw-full-results.json`、`raw-runner-stdout.log`
  - `verify-t22c-semantic-lines-raw.ts`、`raw-t22c-semantic-lines.json`（保留原样红例）
  - `verify-t22c-semantic-lines-mapped.ts`、`mapped-t22c-semantic-lines.json`（严格语义重映射复验）
  - `crossval-0eacbedb-hashes.sha256`
- **未测边界**：
  - `fbf29931` 新增的 `--legacy-witness` schema 4/5 离线见证、`witness_invalid`/`insufficient_evidence` 专项故障库、`builtinColloquial` 历史内置替换复算及改稿生命周期/消息移动专项（由迁移与审计成员独立覆盖）；
  - Chrome UI、全仓构建、真实备份、QA 独立封存题、千并发正式压测、PG/云端、真实数据/真实模型、付费、外发、推送或部署。
- **清理与完整性**：未使用强制清理，仅确认本轮正常释放资源；自有临时目录、残留进程、`*.token`、`*.sqlite*` 与脱敏凭据扫描命中均为 `0`；主仓 `HEAD`（`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）、暂存区、测试源、治理及全部 15 份既往 SHA-256 清单复核无改动；现已停写并回交 `worker_done`。
