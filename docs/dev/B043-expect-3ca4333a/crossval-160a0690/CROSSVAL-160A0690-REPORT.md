# B04.3 · 第十四树 `160a0690`（首棵合入 `f13fd9e7` 新独立审计）原封存独立预期全量交叉复验报告

- **综合裁决（原封存开发自测批次 · 产品 + 新独立审计 `f13fd9e7` 双侧交叉实测）**：**PASS（100% 全量通过，0 产品失败、0 新审计分歧、0 双侧同错、0 相对第十二树 `fc298eb7` 差异、0 审计断言行号偏移；已知项“v4 已交付作业新增列缺值”在本树尚未修正，已单独列出且不在本批只复核回归覆盖范围内）**
  - **123 / 123 唯一 `(focus, question, notes)` 三元组 PASS**（**243 / 243 三端双范围执行 PASS**：真实 HTTP 177 次、真实 CLI `src/cli.ts` 33 次、真实 stdio MCP `src/mcp.ts` 33 次；`selection` 189 次、`whole` 54 次）
  - **原 7 项最小回归（`repro-5-remaining-failures.ts`）**：**7 / 7 PASS（退出码 `0`）**
  - **写入、重放与冷开**：原键幂等重放 **30 / 30 PASS**，冷重启复读 **17 / 17 PASS**，表行增量与完整答复理由断言 **243 / 243 PASS**（全部 243 次执行中 `draft_actions`、`revision_jobs`、`versions` 增量均为 `0`），新版独立审计子进程 `node tests/b043-audit.ts <site.sqlite>`（959 行、16 张审计表）**243 / 243 退出 `0`**
  - **7 / 7 T22 历史旧库冷切与独立植错 PASS** + **5 / 5 单表纯语义新审计断言行核对 PASS**（`160a0690:tests/b043-audit.ts` 中 `line 51`/`95`/`96`/`98` 与原版位置完全一致，无行号偏移，无需放宽或改写任何断言）
  - **6 / 6 授权与无效选区控制（`authControls`）PASS**
- **受测精确树**：`160a0690599a5ea553b73246bf4b36aef7412aaa`（经 `git --no-optional-locks ls-tree -r` 核对精确 **112 文件**，全程仅由 `git --no-optional-locks archive` 导出至独立临时目录实测，未触动主仓、暂存区或原补丁）
- **父提交与对照树**：父提交 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`；对照第十二树 `fc298eb7eb36837ae750c4a9e191157777ff36d7`（112 文件）。经 `git diff-tree` 与 blob 哈希核实，第十四树已合入 `f13fd9e7` 新独立审计三文件：
  - `tests/b043-audit.ts`：`8f5f5284` → **`138438dd`**（扩展至 959 行，覆盖 16 张审计表含 `draft_actions`、`revision_jobs`）
  - `tests/b043-audit-semantics.ts`：`59eee417` → **`d7f85ed3`**
  - `tests/b043-audit-semantics.test.ts`：`63b1c6eb` → **`aa4583e5`**
  - 同期变更还包含 `packages/contracts/{edit,quotation,review}.ts`、`src/revision.ts`、`tests/b043-{cancel.browser,intent,recovery-upgrade,subject}.ts`、`web/{SelectionReply,Workspace}.tsx`。
- **可核实的模型与推理档位**：B04.3 Gemini 独立预期成员（`task-redacted` / `ctx-redacted`）。Orca 派工上下文显式声明配置为 **`model=gemini-4-neon effort=xhigh`**（**Gemini Neon XHigh**）；本机沙盒内无额外远端推理服务端回执接口可供二次校验，如实按派工配置声明记录、不作猜测。
- **独立边界、技能流程与封存纪律**：
  - 核对 `AGENTS.md`、`team/Dev.md`、`team/当前任务.md`、`F52`/`S17`/`S03` 无改动，按 `~/.agents/skills` 下 `tdd`、`diagnosing-bugs`、`code-review` 沿用未修改的手工封存预期批次实跑，测前与测后均复核全部 **12 份既往 SHA-256 清单 100% OK**。
  - **0 失败案例需要披露，全部 50 组通过的隐藏样例继续严格封存，不披露其题面。**

---

## 1. 逐项分母、新独立审计 `f13fd9e7` 实测结果、行号核查与已知项单列

### 1.1 逐项分母与通过明细

1. **原封存 123 组 / 243 执行（`runner-line95-fixed.ts --suite all`，原样未改运行）**：
   - **未受理 / 预期 `422 clarify` 全表零写**：`10 / 10` 唯一三元组（`16 / 16` 次执行），意外拒绝 `0`，应 clarify 却误受理 `0`。
   - **实际受理分母（`200 ok reviewed`）**：**`113` 唯一三元组（`227` 次执行）**；其中 `t01_t22` 42/43（105/106 次）、`supplement_c5571a55` 18/20（34/36 次）、`retained_positives`（X03/X04/B22）5/5（14/14 次）、`unseen_sealed` 48/55（74/87 次）。
   - **受理结论分布（227 次受理 + 16 次零写澄清 = 243 次）**：`supported = 94`、`contradicted = 21`、`conflict = 11`、`unverified = 101`、`clarify_zero_write_pass = 16`。
   - **产品 vs 新独立审计 `f13fd9e7` 核对**：结论差异 **`0`**、仅答复差异 **`0`**、其他分歧 **`0`**、双侧同错（结论错 / 仅答复理由错）**`0 / 0`**；全部 243 次执行的新审计独立进程均退出 **`0`**。
   - **重放、冷开与表增量**：原键幂等重放 **`30 / 30`** PASS、冷重启复读 **`17 / 17`** PASS、全部 14 张业务表检查（含 `draft_actions = 0`、`revision_jobs = 0`、`versions = 0`）与完整答复理由断言 **`243 / 243`** PASS。
2. **原 7 项最小回归（`repro-5-remaining-failures.ts`）**：**`7 / 7` PASS**（`U33`、`U44a`×2、`U44b`×2、`U45a`、`U23`，产品与新审计全为 exit `0`）。
3. **T22 七组历史旧库冷切与植错**：**`7 / 7` PASS**（`T22a` 父版合法旧库冷切审计 exit `0`；`T22b` 父版真实历史错账保留且新审计 exit `1` 检出，新键复核产出 `supported`；`T22c-1..5` 五项植错均由干净 exit `0` 检出为 exit `1`）。
4. **授权与无效选区控制（`authControls`）**：**`6 / 6` PASS**（合法 `writer` 委托 `200 supported` + 新审计 exit `0`；跨号 `b` `403`、未登录 `401`、撤权资料 `403`、过期委托 `403`、越界选区 `422 reselect` 均 0 写入）。
5. **新审计行号偏移核查与五项单表纯语义断言（`verify-t22c-semantic-lines.ts`）**：
   - 经 `git --no-optional-locks show 160a0690599a5ea553b73246bf4b36aef7412aaa:tests/b043-audit.ts | nl -ba` 实核，新审计扩展部分位于 `reviews()` 之后（第 109–959 行），**复核关键断言行号零偏移**：
     - `line 51`：`row.prompt === '请复核 V' + number + '。' && row.response === 'V' + number + ' 复核记录可查看，原稿未改动。'`
     - `line 95`：`assert.equal(row.outcome, outcome, 'outcome disagrees with review evidence')`
     - `line 96`：`assert.equal(row.answer, answer, 'review answer disagrees with question or evidence')`
     - `line 98`：`assert.equal(note.request_digest, fingerprint(taskId, note.text), 'source disagrees with note receipt')`
   - 原样未改运行 `runner-line95-fixed.ts` 与 `verify-t22c-semantic-lines.ts` 均原生退出 **`0`**（5/5 精准命中 `line 95`、`line 96`、`line 95`、`line 98`、`line 51`），**不存在行号偏移，亦无需另建行号重映射脚本**。
6. **已知未修正项单列（v4 已交付作业新增列缺值）**：
   - 本树尚未修正 **v4 已交付作业（`revision_jobs` delivered）新增列缺值**。本批次为“只复核”主链路与历史复核旧库（`T22a`/`T22b` 仅含父版复核记录，不含 v4 已交付改稿作业迁移记录），未触发该路径；因此本批次 100% 通过**不代表**该已知 v4 缺值项已修复或已验证，须单独列为已知未修/未测项，待后续修复树由相应专项验证。

### 1.2 历代树对比（重点对比第十二树 `fc298eb7`）

| 指标（按唯一三元组 / 专项分母） | `7cca40e7` | `1016010b` | `d8e58dcf` | `a908e44d` | `67b32f69` | `4782d3e7` | `c499543c` | 第十二树 `fc298eb7` | **第十四树 `160a0690`（合入 `f13fd9e7` 新审计）** |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 独立审计版本 | 初版 | 第一轮合并 | 补丁合并 | 增量合并 | 同第八树 | 同第八树 | 同第八树 | 同第八树 | **新独立审计 `f13fd9e7`（`138438dd`）** |
| 唯一三元组（全部执行） | 123（243） | 123（243） | 123（243） | 123（243） | 123（243） | 123（243） | 123（243） | 123（243） | **123（243）** |
| 预期 `422 clarify` 全表零写 | 6 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | **10 / 10（16 / 16 次）** |
| 实际受理分母（`200 ok`） | 117（232） | 113（227） | 113（227） | 113（227） | 113（227） | 113（227） | 113（227） | 113（227） | **113（227）** |
| 产品 vs 审计（结论 / 答复 / 其他） | 24 / 8 / 0 | 3 / 1 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | **0 / 0 / 0** |
| 两侧一致匹配手工预期 / 双侧同错 | 61 / 20 | 108 / 1 | 113 / 0 | 113 / 0 | 113 / 0 | 113 / 0 | 113 / 0 | 113 / 0 | **113 / 0** |
| 原 7 项最小回归（`repro5`） | 1 / 7 | 0 / 7 | 7 / 7 | 7 / 7 | 7 / 7 | 7 / 7 | 7 / 7 | 7 / 7 | **7 / 7 PASS** |
| `T22`（7 组）/ 纯语义行号（5 项） | 6 / 7 / — | 7 / 7 / — | 7 / 7 / 5/5 | 7 / 7 / 5/5 | 7 / 7 / 5/5 | 7 / 7 / 5/5 | 7 / 7 / 5/5 | 7 / 7 / 5/5 | **7 / 7 PASS · 5 / 5 PASS（0 偏移）** |
| `authControls`（6 组） | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 | **6 / 6 PASS** |
| 相对第十二树 `fc298eb7` 差异（结论/答复/错误码/T22/授权） | — | — | — | — | — | — | — | — | **0 / 0 / 0 / 0 / 0** |

---

## 2. 执行命令与实测退出码

> 全部命令均先执行 `source $BOTCAMP_ENV && cd ../../../..`。

1. **精确树、新审计文件行号与 12 份既往 SHA-256 清单预检**：
   - `git --no-optional-locks ls-tree -r 160a0690599a5ea553b73246bf4b36aef7412aaa | wc -l` → **`112`**，退出码 **`0`**；全部 12 份既往清单 `shasum -a 256 -c` 均 **`OK`**，退出码 **`0`**。
2. **原 7 项最小回归（`U33`、`U44a`×2、`U44b`×2、`U45a`、`U23`）**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/repro-5-remaining-failures.ts \
     --tree 160a0690599a5ea553b73246bf4b36aef7412aaa \
     > .evidence/B043-expect-3ca4333a/crossval-160a0690/repro5-160a0690.json
   ```
   - **退出码**：**`0`**（`7 / 7` PASS）。
3. **未改原 runner 全量 123 组（243 执行）+ 7 组 T22 + 6 组授权选区**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts \
     --tree 160a0690599a5ea553b73246bf4b36aef7412aaa \
     --parent-commit 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 \
     --suite all \
     --out-public .evidence/B043-expect-3ca4333a/crossval-160a0690/raw-public-summary.json \
     --out-sealed .evidence/B043-expect-3ca4333a/crossval-160a0690/raw-full-results.json \
     > .evidence/B043-expect-3ca4333a/crossval-160a0690/raw-runner-stdout.log
   ```
   - **退出码**：**`0`**（`stage1HashesVerifiedBeforeAndAfter: true`；123/123 唯一三元组、243/243 执行、30/30 重放、17/17 冷开、7/7 T22、6/6 授权选区全部 PASS）。
4. **五项单表纯语义新审计断言行验证（`160a0690:tests/b043-audit.ts` `line 51`/`95`/`96`/`98`）**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-160a0690/verify-t22c-semantic-lines.ts \
     > .evidence/B043-expect-3ca4333a/crossval-160a0690/t22c-semantic-lines.json
   ```
   - **退出码**：**`0`**（`5 / 5` PASS：`line 95`、`line 96`、`line 95`、`line 98`、`line 51` 精准拦截）。
5. **相对第十二树 `fc298eb7` 程序化逐笔比对与额外表零写核验**：
   - 243 条执行记录、7 组 T22、6 组授权控制相对 `fc298eb7` 差异全为 **`0`**，且全部 243 次执行的 `draft_actions` 与 `revision_jobs` 增量均为 **`0`**（退出码 **`0`**）。

---

## 3. 证据路径、尚未实测项与清理确认

- **本轮专属证据目录**：`.evidence/B043-expect-3ca4333a/crossval-160a0690/`（SHA-256 见 `crossval-160a0690-hashes.sha256`）：
  - `CROSSVAL-160A0690-REPORT.md`（本报告）
  - `repro5-160a0690.json`
  - `raw-public-summary.json`（脱敏汇总，不含未公开样本题面与原文）
  - `raw-full-results.json`、`raw-runner-stdout.log`
  - `verify-t22c-semantic-lines.ts`、`t22c-semantic-lines.json`
  - `crossval-160a0690-hashes.sha256`
- **尚未实测项与已知单列项**：
  - **已知未修正项**：v4 已交付作业新增列缺值（本树尚未修正，且本批次只复核回归未覆盖 v4 已交付改稿作业升级路径）；
  - 新审计中新增的改稿预览/取消/确认生命周期与 `draft_actions`/`revision_jobs` 专项正反例、`LB-08b` 分流与新增字段对照由其他成员独立核验；
  - 不含 Chrome UI、全仓构建、QA 独立封存题、千并发正式压测、PG/云端、真实数据/真实模型、付费、外发、推送或部署。
- **清理与完整性**：未做强制清理，仅核实本轮隔离临时导出与临时库无残留；自有进程与临时目录均为 `0`，`.evidence/B043-expect-3ca4333a` 下 `*.token`、`*.sqlite*`、`.tmp-*` 与脱敏凭据扫描命中均为 `0`；主仓 `HEAD`（`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）、暂存区、原补丁、治理及全部 12 份既往 SHA-256 清单复核无改动；现已停写并回交 `worker_done`，不等后续树。
