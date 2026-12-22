# B04.3 · 第九树 `67b32f69` 原封存独立预期全量交叉复验报告（新独立审计尚未合入）

- **综合裁决（原封存开发自测批次）**：**PASS（100% 全量通过，0 产品失败、0 原审计分歧、0 双侧同错、0 相对第八树 `a908e44d` 倒退；新独立审计增量尚未合入，待合入后再做最终合并核验）**
  - **123 / 123 唯一 `(focus, question, notes)` 三元组 PASS**（**243 / 243 三端双范围执行 PASS**：真实 HTTP 177 次、真实 CLI `src/cli.ts` 33 次、真实 stdio MCP `src/mcp.ts` 33 次；`selection` 189 次、`whole` 54 次）
  - **原失败 5 组 7 执行回归（`repro-5-remaining-failures.ts`）**：**7 / 7 PASS（退出码 `0`）**
  - **写入、重放与冷开**：原键幂等重放 **30 / 30 PASS**，冷重启复读 **17 / 17 PASS**，14 张业务表行增量（含纯复核 0 增版、clarify 与越权/越界全表 0 写）与完整答复理由断言 **243 / 243 PASS**
  - **7 / 7 T22 历史旧库冷切与独立植错 PASS** + **5 / 5 单表纯语义审计断言行核对 PASS**（`line 51`/`95`/`96`/`98` 按真实业务语义拦截，无行号偏移）
  - **6 / 6 授权与无效选区控制（`authControls`）PASS**
- **受测精确树**：`67b32f69f2bda22e08940a174f274bff88e32600`（经 `git --no-optional-locks ls-tree -r` 核对精确 **112 文件**，全程仅由 `git --no-optional-locks archive` 导出至独立临时目录实测，未触动主仓与活动代码）
- **父提交与对照树**：父提交 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`；对照第八树 `a908e44d74e22b83a2d458ccc3c8339d6c6e19f3`（110 文件；第九树新增 `src/recovery.ts` 与 `tests/b043-recovery-upgrade.ts`，修改 `README.md`、`packages/contracts/review.ts`、`src/mcp.ts`、`src/review.ts`、`src/revision.ts`、`src/schema.ts`、`tests/b03-gateway.ts`、`tests/b043-cancel.test.ts`、`tests/b043-subject.test.ts`，`tests/b043-audit.ts` 与 `tests/b043-audit-semantics.ts` 相对第八树未改动）
- **分工与核实档位**：B04.3 Gemini 独立预期成员（`task-redacted` / `ctx-redacted`）。Orca 派工运行配置明确为 **`model=gemini-4-neon effort=xhigh`**（**Gemini Neon XHigh**）；本机沙盒内无额外远端推理服务端回执接口可供二次查询，如实按派工实配档位记录、不作猜测。
- **独立边界、技能流程与封存纪律**：
  - 按 `AGENTS.md`、`team/Dev.md`、`team/当前任务.md` 及 `~/.agents/skills` 下 `tdd`（独立封存先验、公有接口边界实跑）、`diagnosing-bugs`（可复现红例与脱敏留证）、`code-review`（规格与标准双轴核对）的适用阶段工作；沿用未修改的 Dev 封存手工预期批次，测前与测后均复验全部 **8 份既往 SHA-256 清单 100% OK**。
  - **0 失配样例需要披露，全部 50 组未公开通过的隐藏样例继续严格封存，不披露其题面。**
  - 迁移与新裁定由其他成员独立复核，本报告不重复该部分，亦不触碰 QA 封存题与正式压测。

---

## 1. 产品实测、原审计差异、待合并核验与第八树对照

### 1.1 三层区分结论

1. **产品实测（对照未改封存手工预期）**：**123 / 123 唯一三元组（243 / 243 执行）PASS，6 / 6 授权与选区控制 PASS，7 / 7 原失败回归 PASS**。
   - **未受理 / 预期 `422 clarify` 全表零写**：`10 / 10` 三元组（`16 / 16` 次执行），意外拒绝 `0`，应 clarify 却误受理 `0`。
   - **实际受理分母（`200 ok reviewed`）**：**`113` 唯一三元组（`227` 次执行）**；其中结论分布为 `supported = 94`、`contradicted = 21`、`conflict = 11`、`unverified = 101`（合计 `227`），完整答复理由与 14 张业务表增量（纯复核 0 增版）`243 / 243` 全过；幂等重放 `30 / 30`、冷重启复读 `17 / 17` 全过。
2. **原审计实测与产品/审计差异（当前树 `67b32f69:tests/b043-audit.ts`，与第八树相同）**：
   - 全部 `243` 次执行（含 `227` 次受理写入与 `16` 次零写澄清）独立子进程 `node tests/b043-audit.ts <site.sqlite>` 全部退出 **`0`**。
   - 受理分母内：**产品 vs 原审计结论差异 = `0`**、**仅完整答复差异 = `0`**、**其他分歧 = `0`**、**双侧同错（结论错 / 仅答复理由错） = `0 / 0`**。
   - 历史旧库冷切与独立植错 `T22`：**`7 / 7` PASS**（`T22a` 父版合法旧库冷切保留且审计 exit `0`；`T22b` 父版真实错账保留且旧库审计 exit `1` 检出，新键复核产出 `supported`；`T22c-1..5` 五项植错均由干净 exit `0` 检出为 exit `1`）。
   - 单表纯语义植错行号验证：**`5 / 5` PASS**（`line 51`/`95`/`96`/`98` 逐项按真实业务语义拦截，无行号偏移）。
3. **待合并核验项（新独立审计尚未合入）**：
   - 经文件差异核实，第九树 `67b32f69` 尚未合入新独立审计增量（`tests/b043-audit.ts`、`tests/b043-audit-semantics.ts` 相对第八树 `a908e44d` 无变化）。因此本轮仅证实第九树产品改动在原封存 123 组 / T22 / 授权基线上对**产品与原审计均无回退、无分歧**；**新独立审计增量合入后的跨树交叉复验**，以及专人负责的**迁移与新裁定复核**，均列为待合并后继续核验项，不把当前原审计通过冒充为新独立审计已验。

### 1.2 历代树对比（重点对比第八树 `a908e44d`）

| 指标（按唯一三元组 / 专项分母） | `7cca40e7` | `1016010b` | `4642221b` | `d8e58dcf` | `2927fb20` | `e9aba3f1` | 第八树 `a908e44d` | **本轮第九树 `67b32f69`** |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 唯一三元组总数（全部执行数） | 123（243） | 123（243） | 123（243） | 123（243） | 123（243） | 123（243） | 123（243） | **123（243）** |
| 预期 `422 clarify` 全表零写 | 6 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10（16 次） | **10 / 10（16 / 16 次）** |
| 意外拒绝 / 应 clarify 却误受理 | 0 / 4 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** |
| **实际受理分母（`200 ok reviewed`）** | **117（232）** | **113（227）** | **113（227）** | **113（227）** | **113（227）** | **113（227）** | **113（227）** | **113（227）** |
| 产品 vs 原审计（结论 / 仅答复 / 其他差异） | 24 / 8 / 0 | 3 / 1 / 0 | 1 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | **0 / 0 / 0** |
| 两侧一致 · 符合手工预期与完整理由 | 61 | 108 | 112 | 113 | 113 | 113 | 113 / 113 | **113 / 113（227 / 227 次）** |
| 两侧同错（结论错 / 仅答复理由错） | 7 / 13 | 1 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** |
| `t01_t22`（43 三元组 / 106 执行） | 22 / 43 | 43 / 43 | 43 / 43 | 43 / 43 | 43 / 43 | 43 / 43 | 43 / 43 | **43 / 43（106 / 106）** |
| `supplement_c5571a55`（20 三元组 / 36 执行） | 6 / 20 | 20 / 20 | 20 / 20 | 20 / 20 | 20 / 20 | 20 / 20 | 20 / 20 | **20 / 20（36 / 36）** |
| `retained_positives`（X03/X04/B22，5 / 14） | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | **5 / 5（14 / 14）** |
| `unseen_sealed`（55 三元组 / 87 执行） | 34 / 55 | 50 / 55 | 54 / 55 | 55 / 55 | 55 / 55 | 55 / 55 | 55 / 55 | **55 / 55（87 / 87）** |
| 原失败回归（`repro5`，5 组 7 执行） | 1 / 7 | 0 / 7 | 6 / 7 | 7 / 7 | 7 / 7 | 7 / 7 | 7 / 7 | **7 / 7 PASS** |
| `T22`（7 项历史旧库与植错） | 6 / 7 | 7 / 7 | 未重跑 | 7 / 7 | 7 / 7 | 未重跑 | 7 / 7 | **7 / 7 PASS** |
| `authControls`（6 项授权与选区控制） | 6 / 6 | 6 / 6 | 未重跑 | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 | **6 / 6 PASS** |
| 相对第八树 `a908e44d` 逐笔差异（结论/答复/错误码/T22/授权） | — | — | — | — | — | — | — | **0 / 0 / 0 / 0 / 0** |

---

## 2. 执行命令与实测退出码

> 全部命令均先执行 `source $BOTCAMP_ENV && cd ../../../..`。

1. **精确树与 8 份既往 SHA-256 清单预检**：
   - `git --no-optional-locks ls-tree -r 67b32f69f2bda22e08940a174f274bff88e32600 | wc -l` → **`112`**，退出码 **`0`**；8 份既往清单 `shasum -a 256 -c` 全部 **`OK`**，退出码 **`0`**。
2. **原失败 5 组 7 执行回归复测（`U33`、`U44a`×2、`U44b`×2、`U45a`、`U23`）**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/repro-5-remaining-failures.ts \
     --tree 67b32f69f2bda22e08940a174f274bff88e32600 \
     > .evidence/B043-expect-3ca4333a/crossval-67b32f69/repro5-67b32f69.json
   ```
   - **退出码**：**`0`**（`7 / 7` PASS，产品与原审计均为 exit `0`）。
3. **全量 123 三元组（243 执行）+ 7 项 T22 + 6 项授权与选区控制**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts \
     --tree 67b32f69f2bda22e08940a174f274bff88e32600 \
     --parent-commit 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 \
     --suite all \
     --out-public .evidence/B043-expect-3ca4333a/crossval-67b32f69/public-summary.json \
     --out-sealed .evidence/B043-expect-3ca4333a/crossval-67b32f69/full-results.json \
     > .evidence/B043-expect-3ca4333a/crossval-67b32f69/runner-stdout.log
   ```
   - **退出码**：**`0`**（`stage1HashesVerifiedBeforeAndAfter: true`；123/123 三元组、243/243 执行、30/30 重放、17/17 冷开、7/7 T22、6/6 授权选区全部 PASS）。
4. **单表纯语义审计断言行核对（`67b32f69:tests/b043-audit.ts` `line 51`/`95`/`96`/`98`）**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-67b32f69/verify-t22c-semantic-lines.ts \
     > .evidence/B043-expect-3ca4333a/crossval-67b32f69/t22c-semantic-lines.json
   ```
   - **退出码**：**`0`**（`5 / 5` PASS：纯改 `reviews.outcome` 命中 `line 95`、纯改 `reviews.answer` 标签命中 `line 96`、纯改 `reviews.question` 换主语并重算回执摘要命中 `line 95`、纯改源笔记 `messages.text` 保持规范化 `claim` 一致命中 `line 98`、纯改助手回复消息命中 `line 51`）。
5. **相对第八树 `a908e44d` 程序化逐笔比对**：
   - 对 243 条执行记录逐笔比对 `passed`、`classification`、`actualOutcome`、`actualAnswer`、`actualErrorCode`、`auditCli.exitCode` 及 `t22Results`/`authResults`，结果全为 **`0` 差异**（退出码 **`0`**）。

---

## 3. 证据路径、未测项与清理确认

- **本轮独占证据目录**：`.evidence/B043-expect-3ca4333a/crossval-67b32f69/`（SHA-256 见 `crossval-67b32f69-hashes.sha256`）：
  - `CROSSVAL-67B32F69-REPORT.md`（本报告）
  - `repro5-67b32f69.json`
  - `public-summary.json`（脱敏汇总，不含未公开样本题面与原文）
  - `full-results.json`、`runner-stdout.log`
  - `verify-t22c-semantic-lines.ts`、`t22c-semantic-lines.json`
  - `crossval-67b32f69-hashes.sha256`
- **未测项与待合并项**：
  - 待新独立审计增量合入后再执行合并后审计交叉核验；
  - 迁移（含 `src/recovery.ts` / `tests/b043-recovery-upgrade.ts` 专项升级路径）与新裁定由其他成员独立复核，本批次不重复；
  - 不含 Chrome UI、全仓构建、QA 独立封存题、千并发正式压测、PG/云端、真实数据/真实模型、付费、外发、推送或部署。
- **清理与完整性**：未做强制清理，仅确认本轮脚本自清理的隔离临时导出/临时库无残留；`.evidence/B043-expect-3ca4333a` 下 `*.token`、`*.sqlite*`、`.tmp-*` 均为 `0`，脱敏凭据扫描命中 `0`，本轮残留进程 `0`；主仓 `HEAD`（`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）、暂存区、治理/用户文件及全部 8 份既往 SHA-256 清单复验均完整无改动；现已停写并回交 `worker_done`。
