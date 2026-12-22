# B04.3 · 三项最终合并精确树 `d8e58dcf` 完整独立交叉复验报告

- **综合裁决（开发自测独立预期）**：**PASS（100% 全部通过，0 失败、0 倒退、0 审计分歧、0 双侧同错）**
  - **123 / 123 唯一 `(focus, question, notes)` 三元组 PASS**（**243 / 243 多范围与三端执行 PASS**，覆盖真实 HTTP 177 次 + 真实 CLI `src/cli.ts` 33 次 + 真实 stdio MCP `src/mcp.ts` 33 次、`selection` 189 次 + `whole` 54 次、原键幂等重放 30/30 PASS、冷重启复读 17/17 PASS、全部 14 张业务表行增量与 0 增版全通过、独立子进程 `node tests/b043-audit.ts <site.sqlite>` 全部退出 `0`）
  - **7 / 7 T22 历史旧库冷切与独立植错场景 PASS** + **5 / 5 纯语义行号植错专项验证 PASS**（实核 `line 51`/`95`/`96`/`98` 各司其职、零掩盖）
  - **6 / 6 授权与无效选区对照 PASS**
  - **原失败 5 组 7 执行（`U33`、`U44a`×2、`U44b`×2、`U45a`、`U23`）**：**7 / 7 产品+审计双通过（退出码 `0`）**
  - **`msg-redacted` 补证 20 组（36 次执行）**：**20 / 20（36 / 36）产品+审计双通过（退出码 `0`）**
- **受测精确树**：`d8e58dcf44eedf8169dad8a92ba93b618aa63309`（经 `git --no-optional-locks ls-tree -r` 核对精确 **110 文件**，全程仅由 `git --no-optional-locks archive` 导出到临时隔离目录实测，未读活动源码）
- **父提交**：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`
- **分工与实际模型档位**：B04.3 Gemini 独立预期成员（`task-redacted` / `ctx-redacted`），**Gemini Neon (XHigh)**（配置 `model=gemini-4-neon effort=xhigh`）
- **封存与独立边界**：
  - 测前与测后均复核全部既有 4 份 SHA-256 清单（`manifests/stage1-pre-export-hashes.sha256`、`manifests/final-hashes.sha256`、`crossval-1016010b/crossval-hashes.sha256`、`crossval-4642221b/crossval-4642221b-hashes.sha256`）**100% OK**；原预期、旧证据、主代码与 Git 索引零改动。
  - **其余 50 组未公开通过的未见样本继续保持封存独立，不披露其题面。**

---

## 1. 四版本全链路演进对照（`7cca40e7` → `1016010b` → `4642221b` → `d8e58dcf`）

> 所有版本均在同一批零改动封存期望上独立实测产出，不沿用旧成绩。

| 维度（按唯一三元组 / 专项分母） | 旧基线 `7cca40e7` | 联合树 `1016010b` | 产品修复树 `4642221b`（审计补丁前） | **最终合并树 `d8e58dcf`** |
| --- | ---: | ---: | ---: | ---: |
| 唯一三元组总数（多范围/三端执行总数） | 123（243） | 123（243） | 123（243） | **123（243）** |
| 未受理 · 预期 `422 clarify`（全表 0 写） | 6 / 10 | 10 / 10 | 10 / 10 | **10 / 10（16 / 16 次）** |
| 未受理 · 意外拒绝 / 应 clarify 却误受理 | 0 / 4 | 0 / 0 | 0 / 0 | **0 / 0** |
| **实际受理分母（`200 ok reviewed`）** | **117（232）** | **113（227）** | **113（227）** | **113（227）** |
| 实际受理 · 产品判定与完整理由通过 | 86 / 117 | 108 / 113 | **113 / 113** | **113 / 113（227 / 227 次）** |
| 实际受理 · 独立审计 `b043-audit.ts` 通过（exit 0） | 85 / 117 | 109 / 113 | 112 / 113（`U23` 未合入） | **113 / 113（227 / 227 次）** |
| 产品 vs 审计结论不同 / 仅答复不同 / 其他分歧 | 24 / 8 / 0 | 3 / 1 / 0 | 1 / 0 / 0（仅 `U23`） | **0 / 0 / 0** |
| 双侧一致但结论错 / 仅答复理由错 | 7 / 13 | 1 / 0 | 0 / 0 | **0 / 0** |
| **全量三元组联合通过（执行通过）** | **67 / 123（126 / 243）** | **118 / 123（236 / 243）** | **122 / 123（242 / 243）** | **123 / 123（243 / 243）** |
| `t01_t22`（43 三元组 / 106 执行） | 22 / 43 | 43 / 43 | 43 / 43 | **43 / 43（106 / 106）** |
| `supplement_c5571a55`（20 三元组 / 36 执行） | 6 / 20 | 20 / 20 | 20 / 20 | **20 / 20（36 / 36）** |
| `retained_positives`（X03/X04/B22，5 三元组 / 14 执行） | 5 / 5 | 5 / 5 | 5 / 5 | **5 / 5（14 / 14）** |
| `unseen_sealed`（55 三元组 / 87 执行） | 34 / 55 | 50 / 55 | 54 / 55（产品 55/55） | **55 / 55（87 / 87）** |
| `T22`（父版合法旧账 + 父版真实错账 + 5 项植错） | 6 / 7（`T22a` FAIL） | 7 / 7 | 未重跑 | **7 / 7 PASS** |
| `authControls`（合法 `writer` 委托 + 5 项拒绝/越界） | 6 / 6 | 6 / 6 | 未重跑 | **6 / 6 PASS** |
| 原失败 5 组 7 执行复测（`U33`/`U44a`×2/`U44b`×2/`U45a`/`U23`） | 1 / 7 | 0 / 7 | 6 / 7（产品 7/7） | **7 / 7 PASS（exit 0）** |
| 新失败 / 倒退数 | — | 1（`U33`） | 0 | **0** |

---

## 2. 实际命令、退出码与审计行号语义核实

### 2.1 三项实跑命令与退出码（均先 `source $BOTCAMP_ENV && cd ../../../..`）
1. **原失败 5 组 7 执行复测**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/repro-5-remaining-failures.ts \
     --tree d8e58dcf44eedf8169dad8a92ba93b618aa63309
   ```
   - **退出码**：**`0`**（7/7 PASS，原始输出 `crossval-d8e58dcf/repro5-d8e58dcf.json`）。
2. **全量 123 唯一三元组（243 次执行）+ 7 项 T22 + 6 项授权选区控制**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts \
     --tree d8e58dcf44eedf8169dad8a92ba93b618aa63309 \
     --parent-commit 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 \
     --suite all \
     --out-public .evidence/B043-expect-3ca4333a/crossval-d8e58dcf/public-summary.json \
     --out-sealed .evidence/B043-expect-3ca4333a/crossval-d8e58dcf/full-results.json
   ```
   - **退出码**：**`0`**（123/123 三元组、243/243 执行、7/7 T22、6/6 授权对照全 PASS，30/30 重放与 17/17 冷重启全 PASS；输出 `crossval-d8e58dcf/public-summary.json`、`full-results.json`、`runner-stdout.log`）。
   - 受理结论明细（243 执行）：`accepted_supported_audit0 = 94`、`accepted_contradicted_audit0 = 21`、`accepted_conflict_audit0 = 11`、`accepted_unverified_audit0 = 101`、`clarify_zero_write_pass = 16`。
3. **审计断言行号语义专项核对（不靠硬编码行号掩盖）**：
   - 先用 `git --no-optional-locks show d8e58dcf44eedf8169dad8a92ba93b618aa63309:tests/b043-audit.ts` 核对当前树真实断言行：
     - `line 51`：`assert.ok(row.prompt === '请复核 V' + number + '。' && row.response === 'V' + number + ' 复核记录可查看，原稿未改动。')`
     - `line 95`：`assert.equal(row.outcome, outcome, 'outcome disagrees with review evidence')`
     - `line 96`：`assert.equal(row.answer, answer, 'review answer disagrees with question or evidence')`
     - `line 98`：`assert.equal(note.request_digest, fingerprint(taskId, note.text), 'source disagrees with note receipt')`
   - 在通用 T22 中，由于 `T22c-2`/`T22c-4` 同步改动了 `messages.text` 从而先触发 `line 51` 检出，本轮追加单表隔离植错脚本 `crossval-d8e58dcf/verify-t22c-semantic-lines.ts`（不触碰 `messages` 摘要句），实证：
     ```sh
     node .evidence/B043-expect-3ca4333a/crossval-d8e58dcf/verify-t22c-semantic-lines.ts
     ```
     - **退出码**：**`0`**（5/5 PASS，输出 `crossval-d8e58dcf/t22c-semantic-lines.json`）：
       - 仅篡改 `reviews.outcome` → 精准命中 **`line 95`**（exit `1`）；
       - 仅篡改 `reviews.answer` 依据标签（`验证通过`→`上线记录`，保持 `outcome='supported'` 与 `messages` 不变）→ 精准命中 **`line 96`**（exit `1`）；
       - 仅篡改 `reviews.question` 为异主语并重算 `receipts.request_digest`（保持 `messages` 不变）→ 精准命中 **`line 95`**（exit `1`，证实摘要不能单独证明原请求）；
       - 仅篡改源笔记 `messages.text`（保持规范化后 `claim` 与 `outcome`/`answer` 一致）→ 精准命中 **`line 98`**（exit `1`，证实源笔记摘要核查独立生效）；
       - 仅篡改助手消息 `messages.text` → 精准命中 **`line 51`**（exit `1`）。

---

## 3. 未测范围、证据路径与清理确认

- **未测范围（明示边界，不代签）**：本轮仅限开发自测独立预期交叉核验（本机合成数据、SQLite WAL、独立回环端口、HTTP/CLI/stdio MCP 与独立进程审计），**未包含**桌面/窄屏 Chrome UI 实测、仓库全量构建/类型检查/其他历史切片测试、QA 独立封存盲题、正式千并发 60 秒压测与逐笔核账、PostgreSQL/云端多实例、真实外部模型、真实付费或外发、提交/推送/部署（独立验收与正式压测留交常驻 QA）。
- **本轮专属证据目录**：`.evidence/B043-expect-3ca4333a/crossval-d8e58dcf/`（全部文件 SHA-256 见 `crossval-d8e58dcf-hashes.sha256`）：
  - `CROSSVAL-D8E58DCF-REPORT.md`（本报告）
  - `repro5-d8e58dcf.json`（5 组 7 执行全绿日志）
  - `public-summary.json`、`full-results.json`、`runner-stdout.log`（123 唯一三元组 / 243 执行 + 7 T22 + 6 授权全绿日志）
  - `verify-t22c-semantic-lines.ts`、`t22c-semantic-lines.json`（5 项纯语义行号植错验证）
  - `crossval-d8e58dcf-hashes.sha256`（本轮新增产物 SHA-256 清单）
- **清理与完整性**：全部临时导出目录、临时 SQLite 库、`*.token` 文件、凭据扫描与残留进程均为 `0`；主仓库 `HEAD`（`4a2460d3`）与主索引零改动；全部 4 份既往哈希清单复核 `OK`；现已停写回交 Dev。
