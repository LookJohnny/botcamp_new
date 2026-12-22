# B04.3 · 精确树 `2927fb20` 原封存独立预期全量交叉复验报告

- **综合裁决（原封存开发自测批次）**：**PASS（100% 全量通过，0 失败、0 倒退、0 审计分歧、0 双侧同错）**
  - **123 / 123 唯一 `(focus, question, notes)` 三元组 PASS**（**243 / 243 多范围与三端执行 PASS**：真实 HTTP 177 次、真实 CLI `src/cli.ts` 33 次、真实 stdio MCP `src/mcp.ts` 33 次；`selection` 189 次、`whole` 54 次；原键重放 30/30 PASS、冷重启复读 17/17 PASS、全部 14 张业务表行增量与 0 增版通过、独立进程 `node tests/b043-audit.ts <site.sqlite>` 全部退出 `0`）
  - **7 / 7 T22 历史旧库冷切与独立植错 PASS** + **5 / 5 纯语义植错行号核对 PASS**（逐项实核 `line 51`/`95`/`96`/`98` 按真实业务语义拦截）
  - **6 / 6 授权与无效选区控制 PASS**
  - **先前失败 5 组 7 执行回归检查（`U33`、`U44a`×2、`U44b`×2、`U45a`、`U23`）**：**7 / 7 产品+审计双通过（退出码 `0`）**
- **受测精确树**：`2927fb207b43fbbda004dca7f7c1aea02d2e4da6`（经 `git --no-optional-locks ls-tree -r` 核对精确 **110 文件**，全程仅由 `git --no-optional-locks archive` 导出到临时隔离目录实测，未读活动源码）
- **父提交**：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`
- **分工与实际模型档位**：B04.3 Gemini 独立预期成员（`task-redacted` / `ctx-redacted`），**Gemini Neon (XHigh)**（配置 `model=gemini-4-neon effort=xhigh`）
- **范围与封存纪律**：
  - 仅核对原封存预期批次，不重复审计成员独立处理的五组新公开问题；手工预期零修改。
  - 测前与测后均复核全部 5 份既往 SHA-256 清单（`manifests/stage1-pre-export-hashes.sha256`、`manifests/final-hashes.sha256`、`crossval-1016010b/crossval-hashes.sha256`、`crossval-4642221b/crossval-4642221b-hashes.sha256`、`crossval-d8e58dcf/crossval-d8e58dcf-hashes.sha256`）**100% OK**；旧证据、主代码与 Git 索引零改动。
  - **全部 50 组未公开通过的封存样本继续保持封存独立，不披露其题面。**

---

## 1. 受理/澄清、产品与审计结果、双侧同错与历代回归对比

| 指标（按唯一三元组 / 专项分母） | `7cca40e7` | `1016010b` | `4642221b` | `d8e58dcf` | **本轮 `2927fb20`** |
| --- | ---: | ---: | ---: | ---: | ---: |
| 唯一三元组总数（全部执行数） | 123（243） | 123（243） | 123（243） | 123（243） | **123（243）** |
| 未受理 · 预期 `422 clarify`（全表 0 写） | 6 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | **10 / 10（16 / 16 次）** |
| 未受理 · 意外拒绝 / 应 clarify 却误受理 | 0 / 4 | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** |
| **实际受理分母（`200 ok reviewed`）** | **117（232）** | **113（227）** | **113（227）** | **113（227）** | **113（227）** |
| 产品 vs 审计 · 结论差异 | 24 | 3 | 1（`U23` 未合入） | 0 | **0** |
| 产品 vs 审计 · 仅完整答复差异 | 8 | 1 | 0 | 0 | **0** |
| 产品 vs 审计 · 其他分歧 | 0 | 0 | 0 | 0 | **0** |
| 两侧一致 · 符合手工预期与完整理由 | 61 | 108 | 112 | 113 | **113 / 113（227 / 227 次）** |
| 两侧同错（结论错 / 仅答复理由错） | 7 / 13 | 1 / 0 | 0 / 0 | 0 / 0 | **0 / 0** |
| **全量联合通过（唯一三元组 / 执行）** | **67 / 123（126 / 243）** | **118 / 123（236 / 243）** | **122 / 123（242 / 243）** | **123 / 123（243 / 243）** | **123 / 123（243 / 243）** |
| `t01_t22`（43 三元组 / 106 执行） | 22 / 43 | 43 / 43 | 43 / 43 | 43 / 43 | **43 / 43（106 / 106）** |
| `supplement_c5571a55`（20 三元组 / 36 执行） | 6 / 20 | 20 / 20 | 20 / 20 | 20 / 20 | **20 / 20（36 / 36）** |
| `retained_positives`（X03/X04/B22，5 三元组 / 14 执行） | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | **5 / 5（14 / 14）** |
| `unseen_sealed`（55 三元组 / 87 执行） | 34 / 55 | 50 / 55 | 54 / 55 | 55 / 55 | **55 / 55（87 / 87）** |
| `T22`（旧库冷切 + 5 项植错） | 6 / 7 | 7 / 7 | 未重跑 | 7 / 7 | **7 / 7 PASS** |
| `authControls`（授权与选区控制） | 6 / 6 | 6 / 6 | 未重跑 | 6 / 6 | **6 / 6 PASS** |
| 先前 5 组 7 执行回归（`U33`/`U44a`×2/`U44b`×2/`U45a`/`U23`） | 1 / 7 | 0 / 7 | 6 / 7 | 7 / 7 | **7 / 7 PASS（exit 0）** |
| 相对 `d8e58dcf` 回归数 / 新失败数 | — | — | — | — | **0 / 0** |

---

## 2. 实际命令、退出码与新版审计行号业务语义核对

> 全部命令均先执行 `source $BOTCAMP_ENV && cd ../../../..`。

1. **先前 5 组 7 执行回归复测**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/repro-5-remaining-failures.ts \
     --tree 2927fb207b43fbbda004dca7f7c1aea02d2e4da6
   ```
   - **退出码**：**`0`**（7 / 7 PASS，证据 `crossval-2927fb20/repro5-2927fb20.json`）。
2. **全量 123 三元组（243 执行）+ 7 项 T22 + 6 项授权与选区控制**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts \
     --tree 2927fb207b43fbbda004dca7f7c1aea02d2e4da6 \
     --parent-commit 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 \
     --suite all \
     --out-public .evidence/B043-expect-3ca4333a/crossval-2927fb20/public-summary.json \
     --out-sealed .evidence/B043-expect-3ca4333a/crossval-2927fb20/full-results.json
   ```
   - **退出码**：**`0`**（123/123 三元组、243/243 执行、7/7 T22、6/6 授权选区、30/30 原键重放、17/17 冷重启全部 PASS；受理结论分布：`accepted_supported_audit0 = 94`、`accepted_contradicted_audit0 = 21`、`accepted_conflict_audit0 = 11`、`accepted_unverified_audit0 = 101`、`clarify_zero_write_pass = 16`；证据 `crossval-2927fb20/public-summary.json`、`full-results.json`、`runner-stdout.log`）。
3. **新版 `2927fb20:tests/b043-audit.ts` 行号与真实业务断言语义核对**：
   - 经 `git --no-optional-locks show 2927fb207b43fbbda004dca7f7c1aea02d2e4da6:tests/b043-audit.ts` 核实，关键断言行与 `d8e58dcf` 一致：`line 51`（`row.prompt`/`row.response`）、`line 95`（`assert.equal(row.outcome, outcome, 'outcome disagrees with review evidence')`）、`line 96`（`assert.equal(row.answer, answer, 'review answer disagrees with question or evidence')`）、`line 98`（`assert.equal(note.request_digest, fingerprint(taskId, note.text), 'source disagrees with note receipt')`）。
   - 执行单表纯语义植错验证：
     ```sh
     node .evidence/B043-expect-3ca4333a/crossval-2927fb20/verify-t22c-semantic-lines.ts
     ```
   - **退出码**：**`0`**（5 / 5 PASS，证据 `crossval-2927fb20/t22c-semantic-lines.json`）：纯改 `reviews.outcome` 命中 `line 95`、纯改 `reviews.answer` 依据标签（不改 `outcome` 与 `messages`）命中 `line 96`、纯改 `reviews.question` 换主语并重算 `receipts.request_digest`（不改 `messages`）命中 `line 95`、纯改源笔记 `messages.text`（保持规范化 `claim` 不变）命中 `line 98`、纯改助手回复消息命中 `line 51`。

---

## 3. 证据路径、未测边界与清理确认

- **本轮专属证据目录**：`.evidence/B043-expect-3ca4333a/crossval-2927fb20/`（全部文件 SHA-256 见 `crossval-2927fb20-hashes.sha256`）：
  - `CROSSVAL-2927FB20-REPORT.md`（本报告）
  - `repro5-2927fb20.json`
  - `public-summary.json`、`full-results.json`、`runner-stdout.log`
  - `verify-t22c-semantic-lines.ts`、`t22c-semantic-lines.json`
  - `crossval-2927fb20-hashes.sha256`
- **未测范围**：仅限原封存预期开发自测（本机 SQLite WAL、独立回环、合成数据），不含审计成员独立处理的五组新公开问题、Chrome UI、全仓构建、QA 独立封存题、千并发正式压测、PG/云端、真实模型、付费、外发、提交、推送或部署。
- **清理与完整性**：临时导出目录、临时 SQLite 库、`*.token`、凭据扫描与残留进程均为 `0`；主仓库 `HEAD`（`4a2460d3`）与主索引零改动；全部 5 份既往 SHA-256 清单复核 `OK`；现已停写回交 Dev。
