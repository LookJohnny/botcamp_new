# B04.3 · 第十九树 `9198d3dc` 原封存独立预期全量交叉复验报告（独立审计仍为 `fbf29931`，未叠加在途审计）

- **综合裁决（原封存开发自测批次）**：**业务语义 100% PASS（0 产品失败、0 `fbf29931` 审计分歧、0 双侧同错、0 相对第十八树 `0eacbedb` 旧题偏差）**。第十九树针对新撤回、夹带优化、字段外推论、问动作与问事实的 4 项合约/测试改动，未在原封存 123 三元组 / 243 执行、7 次回归、7 个 T22 与 6 个授权选区控制上引入任何旧题偏差或回退。原样位置式语义探针因 `fbf29931` 既有的 +38 行号偏移与 `(audit_conflict)` 后缀按预期红灯（exit `1`，0/5）并完整保留，独占副本按已核实的严格语义映射复验 **5 / 5 PASS（exit `0`）**。
  - **123 / 123 唯一 `(focus, question, notes)` 三元组 PASS**（**243 / 243 三端双范围执行 PASS**：真实 HTTP 177 次、真实 CLI `src/cli.ts` 33 次、真实 stdio MCP `src/mcp.ts` 33 次；`selection` 189 次、`whole` 54 次）
  - **原 7 次回归（`repro-5-remaining-failures.ts`）**：**7 / 7 PASS（退出码 `0`）**
  - **重放、冷开与表增量**：原键幂等重放 **30 / 30 PASS**，冷重启复读 **17 / 17 PASS**，表增量（全部 243 次 `draft_actions = 0`、`revision_jobs = 0`、`versions = 0`）与完整答复理由 **243 / 243 PASS**，`fbf29931` 独立审计进程 **243 / 243 退出 `0`**
  - **7 / 7 T22 历史旧库冷切与独立植错 PASS** + **5 / 5 严格语义映射单表植错断言 PASS**（原样位置式探针 `0 / 5` 红例保留在 `raw-t22c-semantic-lines.json`）
  - **6 / 6 授权与选区控制（`authControls`）PASS**
- **受测精确树**：`9198d3dc452ac0183d64873d129e87f723930770`（经 `git --no-optional-locks ls-tree -r` 核对精确 **115 文件**，唯一父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`；全程仅由 `git --no-optional-locks archive` 导出至独立临时目录实测，未叠加在途审计，未触动主仓、暂存区或已有证据）
- **相对第十八树 `0eacbedb` 的变更核实**：
  - 仅 4 文件变更：`packages/contracts/edit.ts`、`packages/contracts/review.ts`、`tests/b043-intent.test.ts`、`tests/b043-subject.test.ts`。
  - 三份独立审计文件 blob 与第十八树 `fbf29931` 完全一致：`tests/b043-audit.ts`（`932a637b`）、`tests/b043-audit-semantics.ts`（`89de9b3d`）、`tests/b043-audit-semantics.test.ts`（`95d0fe46`）。
- **可核实的模型与推理档信息**：B04.3 Gemini 独立预期成员（`task-redacted` / `ctx-redacted`）。Orca 派工上下文显式声明配置为 **`model=gemini-4-neon effort=xhigh`**（**Gemini Neon XHigh**）；本机沙盒内无额外远端推理服务端回执接口可供二次校验，如实记录、不作猜测。
- **独立边界、技能流程与封存纪律**：
  - 核对 `AGENTS.md`、`team/Dev.md`、`team/当前任务.md`、`F52`/`S17`/`S03` 无变动，按 `~/.agents/skills` 下 `tdd`、`diagnosing-bugs`、`code-review` 沿用未修改的手工封存预期批次实跑，测前与测后均复核全部 **16 份既往 SHA-256 清单 100% OK**。
  - **0 业务失败需要披露，全部 50 组隐藏通过题继续严格封存，不披露其题面。**

---

## 1. 分项结果、旧题无偏差核验与第十八树 `0eacbedb` 逐笔对比

### 1.1 原样跑与严格语义映射汇总

| 套件 / 探针 | 实际分母 | 通过 / 失败 | 退出码 | 相对第十八树 `0eacbedb` 差异 |
| --- | --- | ---: | ---: | --- |
| 原样 `runner-line95-fixed.ts --suite all`（123 三元组 / 243 执行） | 10 预期 `422 clarify` 零写（16 次）+ **113 实际受理（227 次）** | **123 / 123（243 / 243），0 失败** | **`0`** | **0（结论/答复/错误码/审计退出码逐笔 0 差异）** |
| 其中：重放 / 冷开 / 表增量 / 完整答复 / 审计退出 0 | 30 重放 · 17 冷开 · 243 表增量与答复与审计 | **30/30 · 17/17 · 243/243** | **`0`** | **0（`draft_actions`/`revision_jobs`/`versions` 全 0）** |
| 原 7 次回归（`repro-5-remaining-failures.ts`） | 5 组 7 执行（`U33`/`U44a`×2/`U44b`×2/`U45a`/`U23`） | **7 / 7，0 失败** | **`0`** | **0** |
| `T22` 历史旧库冷切与植错 | 7 组（`T22a`/`T22b`/`T22c-1..5`） | **7 / 7，0 失败** | **`0`** | **0（`T22b` 与 `T22c-1..5` 均非零拒绝 exit `1`）** |
| `authControls` 授权与选区控制 | 6 组（`AUTH-01..06`） | **6 / 6，0 失败** | **`0`** | **0** |
| 原样位置式语义探针（旧行号 `51/95/96/98`） | 5 项单表植错 | 0 / 5（保留原样红例） | **`1`** | 与第十八树一致（纯因 `fbf29931` +38 行偏移与分类后缀） |
| 独占副本严格语义重映射（新行号 `89/133/134/136` + `(audit_conflict)`） | 5 项单表植错（精确全等匹配 stderr） | **5 / 5，0 失败** | **`0`** | **0（5/5 精准命中 `line 133/134/133/136/89 (audit_conflict)`）** |

- **123 三元组（243 执行）各子集与四桶核对**：
  - `t01_t22`：43/43（106/106 次，1 clarify + 42 受理）
  - `supplement_c5571a55`：20/20（36/36 次，2 clarify + 18 受理）
  - `retained_positives`（X03/X04/B22）：5/5（14/14 次，5 受理）
  - `unseen_sealed`：55/55（87/87 次，7 clarify + 48 受理）
  - 受理结论分布：`supported = 94`、`contradicted = 21`、`conflict = 11`、`unverified = 101`、`clarify_zero_write_pass = 16`；产品 vs `fbf29931` 审计结论/仅答复/其他差异均为 **`0`**，双侧同错为 **`0`**。

---

## 2. 执行命令与实测退出码

> 全部命令均先执行 `source $BOTCAMP_ENV && cd ../../../..`。

1. **精确树、文件变更与 16 份既往 SHA-256 清单预检**：`git --no-optional-locks ls-tree -r 9198d3dc452ac0183d64873d129e87f723930770 | wc -l` → **`115`**（exit **`0`**）；相对 `0eacbedb` 仅 4 文件变更、三审计文件仍为 `fbf29931`；16 份既往清单 `shasum -a 256 -c` 全 **`OK`**（exit **`0`**）。
2. **原 7 次回归**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/repro-5-remaining-failures.ts \
     --tree 9198d3dc452ac0183d64873d129e87f723930770 \
     > .evidence/B043-expect-3ca4333a/crossval-9198d3dc/repro5-9198d3dc.json
   ```
   - 退出码：**`0`**（7 / 7 PASS）。
3. **原样全量 123 三元组（243 执行）+ 7 组 T22 + 6 组授权选区**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts \
     --tree 9198d3dc452ac0183d64873d129e87f723930770 \
     --parent-commit 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 \
     --suite all \
     --out-public .evidence/B043-expect-3ca4333a/crossval-9198d3dc/raw-public-summary.json \
     --out-sealed .evidence/B043-expect-3ca4333a/crossval-9198d3dc/raw-full-results.json \
     > .evidence/B043-expect-3ca4333a/crossval-9198d3dc/raw-runner-stdout.log
   ```
   - 退出码：**`0`**（`stage1HashesVerifiedBeforeAndAfter: true`；123/123、243/243、30/30 重放、17/17 冷开、7/7 T22、6/6 授权选区全 PASS）。
4. **原样位置式语义探针（保留原样红例）**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-9198d3dc/verify-t22c-semantic-lines-raw.ts \
     > .evidence/B043-expect-3ca4333a/crossval-9198d3dc/raw-t22c-semantic-lines.json
   ```
   - 退出码：**`1`**（0 / 5 PASS，纯因 `fbf29931` +38 行号偏移与 `(audit_conflict)` 后缀）。
5. **独占副本严格语义重映射复验（不改预期、不放宽断言）**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-9198d3dc/verify-t22c-semantic-lines-mapped.ts \
     > .evidence/B043-expect-3ca4333a/crossval-9198d3dc/mapped-t22c-semantic-lines.json
   ```
   - 退出码：**`0`**（5 / 5 PASS）。
6. **相对第十八树 `0eacbedb` 逐笔程序化比对**：243 条执行记录、7 组 T22、6 组授权控制差异全为 **`0`**（exit **`0`**）。

---

## 3. 脱敏证据路径、覆盖与未测边界及清理停写确认

- **本轮独占证据目录**：`.evidence/B043-expect-3ca4333a/crossval-9198d3dc/`（SHA-256 见 `crossval-9198d3dc-hashes.sha256`）：
  - `CROSSVAL-9198D3DC-REPORT.md`（本报告）
  - `repro5-9198d3dc.json`
  - `raw-public-summary.json`（脱敏汇总，不含未公开样本题面与原文）
  - `raw-full-results.json`、`raw-runner-stdout.log`
  - `verify-t22c-semantic-lines-raw.ts`、`raw-t22c-semantic-lines.json`
  - `verify-t22c-semantic-lines-mapped.ts`、`mapped-t22c-semantic-lines.json`
  - `crossval-9198d3dc-hashes.sha256`
- **覆盖与未测边界**：
  - **已覆盖**：原封存 123 三元组 / 243 三端双范围执行、原 7 次回归、7 个 T22、6 个授权选区控制、30 重放、17 冷开、5 项单表纯语义断言（原样 + 严格映射）及相对第十八树逐笔无偏差验证。
  - **未测边界**：本树独立审计仍为 `fbf29931` 且未叠加在途审计，针对第十九树新撤回、夹带优化、字段外推论、问动作与问事实的新增专项用例及在途审计同步项不在原封存旧题批次中；亦不含 `--legacy-witness` / `builtinColloquial` 专项、Chrome UI、QA 封存题、千并发正式压测、真实数据/真实模型、付费、外发、推送或部署。
- **清理与停写确认**：未执行强制清理，仅核实本轮隔离临时导出与临时库已正常释放；自有临时目录、残留进程、`*.token`、`*.sqlite*` 与脱敏凭据扫描命中均为 `0`；主仓 `HEAD`（`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）、暂存区、治理、其他成员副本及全部 16 份既往 SHA-256 清单复核无改动；现已停写并回交 `worker_done`。
