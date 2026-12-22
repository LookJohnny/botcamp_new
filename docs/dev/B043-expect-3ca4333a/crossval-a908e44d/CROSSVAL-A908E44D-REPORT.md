# B04.3 · 第八树 `a908e44d` 原封存独立预期全量交叉复验报告（合入上一独立审计增量）

- **综合裁决（原封存开发自测批次）**：**PASS（100% 全量通过，0 失败、0 产品/审计分歧、0 双侧同错、0 相对第七树 `e9aba3f1` 及第六树 `2927fb20` 回退）**
  - **123 / 123 唯一 `(focus, question, notes)` 三元组 PASS**（**243 / 243 三端双范围执行 PASS**：真实 HTTP 177 次、真实 CLI `src/cli.ts` 33 次、真实 stdio MCP `src/mcp.ts` 33 次；`selection` 189 次、`whole` 54 次）
  - **写入、重放与冷开**：原键幂等重放 **30 / 30 PASS**，冷重启复读 **17 / 17 PASS**，全部 243 次执行的 14 张业务表增量（含纯复核 0 增版、clarify 全表 0 写）与完整答复理由断言 **243 / 243 PASS**，独立进程 `node tests/b043-audit.ts <site.sqlite>` **243 / 243 退出 `0`**
  - **7 / 7 T22 历史旧库冷切与独立植错 PASS** + **5 / 5 单表纯语义植错行号核对 PASS**（逐项确认 `line 51`/`95`/`96`/`98` 按真实业务语义拦截，无测试设施行号偏移）
  - **6 / 6 授权与无效选区控制（`authControls`）PASS**（合法 `writer` 委托 `200 supported` + 审计 exit `0`，跨号 `b` `403`、未登录 `401`、撤权资料 `403`、过期委托 `403`、越界选区 `422 reselect` 全部 0 写入）
- **受测精确树**：`a908e44d74e22b83a2d458ccc3c8339d6c6e19f3`（经 `git --no-optional-locks ls-tree -r` 核对精确 **110 文件**，全程仅由 `git --no-optional-locks archive` 导出到临时隔离目录实测，未读活动源码）
- **父提交**：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（对照基线：第七树 `e9aba3f12aabb5c180dadff672cb25b2b07987db`、第六树 `2927fb207b43fbbda004dca7f7c1aea02d2e4da6`）
- **分工与实际模型档位**：B04.3 Gemini 独立预期成员（`task-redacted` / `ctx-redacted`），**Gemini Neon (XHigh)**（配置 `model=gemini-4-neon effort=xhigh`）
- **独立边界与保密纪律**：
  - 测前与测后均复核全部 **7 份既往 SHA-256 清单**（`manifests/stage1-pre-export-hashes.sha256`、`manifests/final-hashes.sha256`、`crossval-1016010b/crossval-hashes.sha256`、`crossval-4642221b/crossval-4642221b-hashes.sha256`、`crossval-d8e58dcf/crossval-d8e58dcf-hashes.sha256`、`crossval-2927fb20/crossval-2927fb20-hashes.sha256`、`crossval-e9aba3f1/crossval-e9aba3f1-hashes.sha256`）**100% OK**；原预期、旧证据、主代码与 Git 索引零改动。
  - **0 失败案例需要披露，全部 50 组未公开通过的封存样本继续保持封存独立，不披露其题面。**
  - 按分工跳过正由专人独立修订的 `SPAN7`/`LOOK6`，不重复该部分工作。

---

## 1. 受理/澄清、产品与审计语义、完整答复及历代回归对比

| 指标（按唯一三元组 / 专项分母） | `7cca40e7` | `1016010b` | `4642221b` | `d8e58dcf` | `2927fb20` | `e9aba3f1` | **本轮 `a908e44d`** |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 唯一三元组总数（全部执行数） | 123（243） | 123（243） | 123（243） | 123（243） | 123（243） | 123（243） | **123（243）** |
| 未受理 · 预期 `422 clarify`（全表 0 写） | 6 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | **10 / 10（16 / 16 次）** |
| 未受理 · 意外拒绝 / 应 clarify 却误受理 | 0 / 4 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** |
| **实际受理分母（`200 ok reviewed`）** | **117（232）** | **113（227）** | **113（227）** | **113（227）** | **113（227）** | **113（227）** | **113（227）** |
| 产品 vs 审计 · 结论差异 | 24 | 3 | 1（`U23` 未合入） | 0 | 0 | 0 | **0** |
| 产品 vs 审计 · 仅完整答复差异 | 8 | 1 | 0 | 0 | 0 | 0 | **0** |
| 产品 vs 审计 · 其他分歧 | 0 | 0 | 0 | 0 | 0 | 0 | **0** |
| 两侧一致 · 符合手工预期与完整理由 | 61 | 108 | 112 | 113 | 113 | 113 | **113 / 113（227 / 227 次）** |
| 两侧同错（结论错 / 仅答复理由错） | 7 / 13 | 1 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** |
| **全量联合通过（唯一三元组 / 执行）** | **67 / 123（126 / 243）** | **118 / 123（236 / 243）** | **122 / 123（242 / 243）** | **123 / 123（243 / 243）** | **123 / 123（243 / 243）** | **123 / 123（243 / 243）** | **123 / 123（243 / 243）** |
| `t01_t22`（43 三元组 / 106 执行） | 22 / 43 | 43 / 43 | 43 / 43 | 43 / 43 | 43 / 43 | 43 / 43 | **43 / 43（106 / 106）** |
| `supplement_c5571a55`（20 三元组 / 36 执行） | 6 / 20 | 20 / 20 | 20 / 20 | 20 / 20 | 20 / 20 | 20 / 20 | **20 / 20（36 / 36）** |
| `retained_positives`（X03/X04/B22，5 三元组 / 14 执行） | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | **5 / 5（14 / 14）** |
| `unseen_sealed`（55 三元组 / 87 执行） | 34 / 55 | 50 / 55 | 54 / 55 | 55 / 55 | 55 / 55 | 55 / 55 | **55 / 55（87 / 87）** |
| `T22`（旧库冷切 + 5 项独立植错） | 6 / 7 | 7 / 7 | 未重跑 | 7 / 7 | 7 / 7 | 未重跑 | **7 / 7 PASS** |
| `authControls`（6 项授权与选区控制） | 6 / 6 | 6 / 6 | 未重跑 | 6 / 6 | 6 / 6 | 6 / 6 | **6 / 6 PASS** |
| 相对第七树 `e9aba3f1` 回归 / 完整答复差异 | — | — | — | — | — | — | **0 / 0（243 / 243 逐笔一致）** |
| 相对第六树 `2927fb20` 回归 / 完整答复差异 | — | — | — | — | — | 0 / 0 | **0 / 0（243 / 243 逐笔一致）** |

- **243 次执行的完整结论与理由分布**（与 `e9aba3f1`、`2927fb20`、`d8e58dcf` 完全一致）：
  - `PASS_ALL_MATCH :: accepted_supported_audit0` = **`94`**
  - `PASS_ALL_MATCH :: accepted_contradicted_audit0` = **`21`**
  - `PASS_ALL_MATCH :: accepted_conflict_audit0` = **`11`**
  - `PASS_ALL_MATCH :: accepted_unverified_audit0` = **`101`**
  - `PASS_ALL_MATCH :: clarify_zero_write_pass` = **`16`**
- **T22 历史旧库冷切与植错明细（7 / 7 PASS）**：
  - `T22a-legacy-valid-cold-reopen`：父版 `4a2460d3` 合法旧库冷切至 `a908e44d`，旧记录保留、原键重放一致、独立审计 exit **`0`**。
  - `T22b-legacy-real-bug-cold-reopen`：父版真实历史错账保留且旧库审计 exit **`1`** 检出，新键复核在 `a908e44d` 产出正确结论 `supported` 且新表增量与新记录核对通过。
  - `T22c-1..5`（5 项植错）：干净副本审计均 exit **`0`**，植错副本审计均 exit **`1`** 拦截。

---

## 2. 实际命令、退出码与审计行号/测试设施语义核对

> 全部命令均先执行 `source $BOTCAMP_ENV && cd ../../../..`。

1. **全量 123 三元组（243 执行）+ 7 项 T22 + 6 项授权与选区控制**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts \
     --tree a908e44d74e22b83a2d458ccc3c8339d6c6e19f3 \
     --parent-commit 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 \
     --suite all \
     --out-public .evidence/B043-expect-3ca4333a/crossval-a908e44d/public-summary.json \
     --out-sealed .evidence/B043-expect-3ca4333a/crossval-a908e44d/full-results.json \
     | tee .evidence/B043-expect-3ca4333a/crossval-a908e44d/runner-stdout.log
   ```
   - **退出码**：**`0`**（`stage1HashesVerifiedBeforeAndAfter: true`；123/123 三元组、243/243 执行、30/30 原键重放、17/17 冷重启复读、7/7 T22、6/6 授权选区全部 PASS；证据 `crossval-a908e44d/public-summary.json`、`full-results.json`、`runner-stdout.log`）。
2. **第八树 `a908e44d:tests/b043-audit.ts` 断言行号与业务语义核对（无测试设施行号偏移）**：
   - 经 `git --no-optional-locks show a908e44d74e22b83a2d458ccc3c8339d6c6e19f3:tests/b043-audit.ts` 实核，关键断言行号与 `d8e58dcf` / `2927fb20` / `e9aba3f1` **完全一致，无行号偏移、无新增设施问题**：
     - `line 51`：`assert.ok(row.prompt === '请复核 V' + number + '。' && row.response === 'V' + number + ' 复核记录可查看，原稿未改动。')`
     - `line 95`：`assert.equal(row.outcome, outcome, 'outcome disagrees with review evidence')`
     - `line 96`：`assert.equal(row.answer, answer, 'review answer disagrees with question or evidence')`
     - `line 98`：`assert.equal(note.request_digest, fingerprint(taskId, note.text), 'source disagrees with note receipt')`
   - 独立执行单表纯语义植错验证（排除 `runner-line95-fixed.ts` 中 `T22c-2`/`T22c-4` 同步改 `messages.text` 先命中 `line 51` 的复合效应）：
     ```sh
     node .evidence/B043-expect-3ca4333a/crossval-a908e44d/verify-t22c-semantic-lines.ts
     ```
   - **退出码**：**`0`**（**5 / 5 PASS**，证据 `crossval-a908e44d/t22c-semantic-lines.json`）：
     - `T22c-sem-1-pure-outcome`（仅改 `reviews.outcome`）→ `line 95`（exit `1`）
     - `T22c-sem-2-pure-answer-label-only`（仅改 `reviews.answer` 依据标签，`outcome` 与 `messages` 不变）→ `line 96`（exit `1`）
     - `T22c-sem-3-pure-switched-subject-rehashed-only`（仅改 `reviews.question` 换主语并重算 `receipts.request_digest`，`messages` 不变）→ `line 95`（exit `1`）
     - `T22c-sem-4-pure-note-digest-tamper-same-claim`（仅改源笔记 `messages.text` 保持规范化 `claim` 一致）→ `line 98`（exit `1`）
     - `T22c-sem-5-pure-reply-message-text`（仅改助手回复 `messages.text`）→ `line 51`（exit `1`）
3. **跨树逐笔比对（`a908e44d` vs `e9aba3f1` / `2927fb20`）**：
   - 程序化核对全部 243 条执行记录的 `passed`、`classification`、`actualOutcome`、`actualAnswer`、`auditCli.exitCode`：`diffVs7 = 0`、`answerDiffVs7 = 0`、`diffVs6 = 0`、`answerDiffVs6 = 0`（退出码 `0`）。

---

## 3. 证据路径、未测边界与清理确认

- **本轮专属证据目录**：`.evidence/B043-expect-3ca4333a/crossval-a908e44d/`（全部文件 SHA-256 见 `crossval-a908e44d-hashes.sha256`）：
  - `CROSSVAL-A908E44D-REPORT.md`（本报告）
  - `public-summary.json`（脱敏汇总，不含未公开样本题面与原文）
  - `full-results.json`、`runner-stdout.log`
  - `verify-t22c-semantic-lines.ts`、`t22c-semantic-lines.json`
  - `crossval-a908e44d-hashes.sha256`
- **未测范围**：按分工不重复专人修订中的 `SPAN7`/`LOOK6`；不含 Chrome UI、全仓构建、QA 独立封存题、正式千并发压测、PG/云端、真实模型、付费、外发、提交、推送或部署。
- **清理与完整性**：全部临时导出目录、临时 SQLite 库、`*.token` 文件、凭据扫描与残留进程均为 `0`；主仓库 `HEAD`（`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）与主索引零改动；全部 7 份既往 SHA-256 清单测后复核 `OK`；现已停写回交 Dev。
