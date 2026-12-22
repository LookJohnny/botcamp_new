# B04.3 · 第二十二树 `05389b7e`（合入 `556ddb44` 审计）三端新撤回对照与原封存集全量回归报告

- **综合裁决（第二十二树实际成品，不叠补丁）**：
  1. **原封存只复核回归集（123 三元组 / 243 执行 + 原 7 次回归 + 7 个 T22 + 6 个授权选区 + 5 项语义断言）**：**业务语义 100% PASS（0 产品失败、0 `556ddb44` 新审计分歧、0 双侧同错、0 相对第十九树 `9198d3dc` 差异）**。原样位置式语义探针因 `556ddb44` 审计行号顺移（相对原版 +41 行、相对 `fbf29931` +3 行：`51/95/96/98` → `89/133/134/136` → **`92/136/137/139`**）与 `(audit_conflict)` 后缀按预期红灯（exit `1`，0/5）并保留原结果，独占副本严格语义映射 **5 / 5 PASS（exit `0`）**。
  2. **三端改稿撤回专项（复用 `intent-749fd619/` 封存主批次 54 次 + 补充批次 27 次，均联跑 `556ddb44` 合并后审计）**：**主批次 54 / 54 PASS（exit `0`），既存口语预览 A 保护与冷开重放 `L03` 3 / 3 PASS（`556ddb44` 审计全部 exit `0`）；补充批次 21 / 27（exit `1`），存在 2 项 × 3 端 = 6 次真实产品业务偏差（继承自第二十一树 `55fb3e00`，因第二十二树未改动 `packages/contracts/edit.ts`）**。
- **受测精确树**：`05389b7e629da7e92b81b8ecdc2584591c355d36`（经 `git --no-optional-locks ls-tree -r` 核对精确 **115 文件**，唯一父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`；全程由 `git --no-optional-locks archive` 干净隔离导出，不叠补丁）。
  - 相对第二十一树 `55fb3e00` 仅改 2 项（合入 `556ddb44`）：`tests/b043-audit.ts`（`932a637b` → **`a96d49bd`**）、`tests/b043-audit-semantics.test.ts`（`95d0fe46` → **`d003c8bb`**）；`tests/b043-audit-semantics.ts` 保持 `89de9b3d`。
  - 相对第十九树 `9198d3dc` 改 4 项：`packages/contracts/edit.ts`、`tests/b043-intent.test.ts`、`tests/b043-audit.ts`、`tests/b043-audit-semantics.test.ts`。
- **可核实模型与档位信息**：同 Orca 会话 `orca_session_id:ref-redacted`（`task-redacted` / `ctx-redacted`）。本会话此前历次派工上下文显式配置为 **`model=gemini-4-neon effort=xhigh`**（**Gemini Neon XHigh**）；本轮主派工头未重印该配置行，且本机沙盒内无额外远端推理服务端回执接口可供二次校验，如实记录不猜测。
- **保密与完整性纪律**：测前与测后均复核全部 **18 份既往 SHA-256 清单 100% OK**（含原 17 份封存/跨树清单及 `intent-749fd619/intent-749fd619-hashes.sha256`）；**原 123 组只复核批次 0 失败，50 组通过的隐藏题继续保密**；改稿专项仅披露 2 项真实失配最小实证。

---

## 1. 真实业务偏差最小实证 vs 纯审计码位变化（严格区分）

### 1.1 真实业务偏差（改稿撤回补充专项，`edit.ts` 继承自第二十一树 `55fb3e00` 的回归，非审计问题）

- **失配用例 `S02a-widget-prose-chexiao-biangeng-qingqiu-anniu`**（HTTP / CLI / stdio MCP 三端一致复现）：
  - 输入：`task.revise`，`phase: "preview"`，`mode: "replace"`，`instruction: "改为撤销变更请求按钮已恢复"`
  - 预期：`ok: true, status: "preview", engine: "direct", replacement: "撤销变更请求按钮已恢复"`（第二十树 `749fd619` 三端均 PASS）
  - 第二十二树 `05389b7e` 实测：**FAIL**——HTTP `422` / CLI `1` / MCP `isError: true`，`{"version":1,"ok":false,"error":"clarify"}`（零写入、0 调用）
- **失配用例 `S02b-widget-prose-chexiao-biangeng-qingqiu-rukou`**（HTTP / CLI / stdio MCP 三端一致复现）：
  - 输入：`task.revise`，`phase: "preview"`，`mode: "replace"`，`instruction: "改成撤销变更请求入口已重新启用"`
  - 预期：`ok: true, status: "preview", engine: "direct", replacement: "撤销变更请求入口已重新启用"`（第二十树 `749fd619` 三端均 PASS）
  - 第二十二树 `05389b7e` 实测：**FAIL**——三端均为 `{"version":1,"ok":false,"error":"clarify"}`
- **一键复现命令**：
  ```sh
  source $BOTCAMP_ENV && cd ../../../.. && \
  node .evidence/B043-expect-3ca4333a/intent-749fd619/run-tree21-supplement.ts \
    --tree 05389b7e629da7e92b81b8ecdc2584591c355d36
  ```
  退出码：**`1`**（21 / 27 PASS；`S01a..d` 12/12、`S03a..b` 6/6、`L03` 3/3 均 PASS，仅 `S02a`/`S02b` × 3 端失败）。

### 1.2 纯审计码位变化（零业务差异）

- 经 `git --no-optional-locks show 05389b7e629da7e92b81b8ecdc2584591c355d36:tests/b043-audit.ts | nl -ba` 实核，`556ddb44` 合入后复核断言行号相对 `fbf29931` 再顺移 **+3 行**（相对原版 **+41 行**），`line 1596` 保留 `(<category>)` 分类后缀：
  - `line 51` → `line 89` → **`line 92`**（`row.prompt` / `row.response`）
  - `line 95` → `line 133` → **`line 136`**（`assert.equal(row.outcome, outcome, 'outcome disagrees with review evidence')`）
  - `line 96` → `line 134` → **`line 137`**（`assert.equal(row.answer, answer, 'review answer disagrees with question or evidence')`）
  - `line 98` → `line 136` → **`line 139`**（`assert.equal(note.request_digest, fingerprint(taskId, note.text), 'source disagrees with note receipt')`）
- 原样位置式探针 `verify-t22c-semantic-lines-raw.ts`（硬编码旧行号 `51`/`95`/`96`/`98`）返回 **0 / 5（exit `1`）** 并完整保留于 `raw-t22c-semantic-lines.json`；独占副本严格语义映射 `verify-t22c-semantic-lines-mapped.ts`（精确全等匹配 `line 136`/`137`/`136`/`139`/`92 (audit_conflict)`）返回 **5 / 5 PASS（exit `0`）**。

---

## 2. 全量分项汇总与第十九树 `9198d3dc` 对比

| 套件 / 专项 | 实际分母 | 第二十二树 `05389b7e` 结果 | 退出码 | 相对第十九树 `9198d3dc` 对比 |
| --- | --- | ---: | ---: | --- |
| 改稿撤回主封存批次（`run-edit-intent-blackbox.ts`） | 16 项 × 3 端 + `L01`/`L02` × 3 端 = **54 次** | **54 / 54 PASS**（`556ddb44` 审计全 exit `0`） | **`0`** | 十九树 39/54（`I01c`/`I03c`/`I05a`/`L01`/`L02` 失败）→ **二十二树全修** |
| 改稿撤回补充批次（`run-tree21-supplement.ts`） | 8 项 × 3 端 + `L03`（口语预览 A 保护 + 冷开重放）× 3 端 = **27 次** | **21 / 27**（`S01a..d` 12/12、`S03a..b` 6/6、`L03` 3/3 全过且 `556ddb44` 审计 exit `0`；**`S02a`/`S02b` × 3 端 FAIL**） | **`1`** | 相对二十树 `749fd619`（27/27）退化，继承自二十一树 `55fb3e00` |
| 原封存 123 三元组 / 243 执行（`runner-line95-fixed.ts --suite all`） | 10 预期 `422 clarify` 零写（16 次）+ **113 实际受理（227 次）**；HTTP 177 / CLI 33 / MCP 33；`selection` 189 / `whole` 54；30 重放 / 17 冷开 | **123 / 123（243 / 243）PASS**（`draft_actions`/`revision_jobs`/`versions` 全 0，`556ddb44` 审计 243/243 exit `0`，0 审计分歧，0 双侧同错） | **`0`** | **0 差异**（243 条结论/答复/错误码/审计退出码逐笔 0 差异） |
| 原 7 次回归（`repro-5-remaining-failures.ts`） | 5 组 7 执行 | **7 / 7 PASS** | **`0`** | **0 差异** |
| `T22` 历史旧库冷切与植错（7 组） | `T22a`/`T22b`/`T22c-1..5` | **7 / 7 PASS**（故障库均 `line 136`/`92 (audit_conflict)` exit `1`） | **`0`** | 0 业务差异（纯 +3 行号偏移：`89→92`、`133→136`） |
| `authControls` 授权与选区控制（6 组） | `AUTH-01..06` | **6 / 6 PASS** | **`0`** | **0 差异** |
| 5 项单表纯语义审计断言（原样 / 严格映射） | 5 项单表植错 | 原样 **0 / 5**（exit `1`）；严格映射 **5 / 5 PASS**（exit `0`） | **`1` / `0`** | 0 业务差异（纯 +3 行号偏移：`89/133/134/136 → 92/136/137/139`） |

---

## 3. 执行命令、脱敏证据、未测边界与清理停写确认

> 全部命令均先执行 `source $BOTCAMP_ENV && cd ../../../..`。

1. `node .evidence/B043-expect-3ca4333a/intent-749fd619/run-edit-intent-blackbox.ts --tree 05389b7e629da7e92b81b8ecdc2584591c355d36 --out .../intent-primary-05389b7e.json` → **`INTENT_PRIMARY_05389B7E_EXIT=0`**（54/54）
2. `node .evidence/B043-expect-3ca4333a/intent-749fd619/run-tree21-supplement.ts --tree 05389b7e629da7e92b81b8ecdc2584591c355d36 --out .../intent-supplement-05389b7e.json` → **`INTENT_SUPPLEMENT_05389B7E_EXIT=1`**（21/27，仅 `S02a`/`S02b` × 3 端失败）
3. `node .evidence/B043-expect-3ca4333a/crossval-1016010b/repro-5-remaining-failures.ts --tree 05389b7e629da7e92b81b8ecdc2584591c355d36 > .../repro5-05389b7e.json` → **`REPRO5_05389B7E_EXIT=0`**（7/7）
4. `node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts --tree 05389b7e629da7e92b81b8ecdc2584591c355d36 --parent-commit 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 --suite all --out-public .../raw-public-summary.json --out-sealed .../raw-full-results.json > .../raw-runner-stdout.log` → **`RAW_FULL_CROSSVAL_05389B7E_EXIT=0`**（123/123、243/243、7/7 T22、6/6 授权）
5. `node .../crossval-05389b7e/verify-t22c-semantic-lines-raw.ts > .../raw-t22c-semantic-lines.json` → **`RAW_SEMANTIC_05389B7E_EXIT=1`**（0/5，保留旧位置探针原始结果）
6. `node .../crossval-05389b7e/verify-t22c-semantic-lines-mapped.ts > .../mapped-t22c-semantic-lines.json` → **`MAPPED_SEMANTIC_05389B7E_EXIT=0`**（5/5）

- **独占证据目录**：`.evidence/B043-expect-3ca4333a/crossval-05389b7e/`（SHA-256 见 `crossval-05389b7e-hashes.sha256`；原十九至二十一树证据在 `.evidence/B043-expect-3ca4333a/intent-749fd619/` 完整保留未覆盖）。
- **未测边界**：不含 `556ddb44` 新增的独立 `--legacy-witness` / `builtinColloquial` 专项故障库、Chrome UI、全仓构建、QA 独立封存题、千并发正式压测、PG/云端、真实数据/真实模型、付费、外发、推送或部署。
- **清理与停写确认**：未使用强制清理，仅核实本轮自有临时目录与进程已正常释放（`tokens_sqlite_tmp=0`、`secret_hits=0`、`own_procs=0`、`own_tmp_dirs=0`）；主仓 `HEAD`（`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）、暂存区、治理、产品/审计源码及全部 18 份既往 SHA-256 清单复核无改动；现已停写并回交。
