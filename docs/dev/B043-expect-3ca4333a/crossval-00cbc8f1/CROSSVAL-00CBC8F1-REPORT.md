# B04.3 · 第十五树 `00cbc8f1` 原封存独立预期全量交叉复验报告（三审计文件仍为十四树版本）

- **综合裁决（原封存开发自测批次）**：**PASS（100% 全量通过，0 产品失败、0 对十四树审计分歧、0 双侧同错、0 相对第十四树 `160a0690` 差异；三审计文件仍为十四树 `f13fd9e7` 版本，合法消息移动、离线见证与第 17 题的新审计尚未合入，迁移与新审计增量待合入后由对应专项核验）**
  - **123 / 123 唯一 `(focus, question, notes)` 三元组 PASS**（**243 / 243 三端双范围执行 PASS**：真实 HTTP 177 次、真实 CLI `src/cli.ts` 33 次、真实 stdio MCP `src/mcp.ts` 33 次；`selection` 189 次、`whole` 54 次）
  - **原 7 项回归（`repro-5-remaining-failures.ts`）**：**7 / 7 PASS（退出码 `0`）**
  - **写入、重放与冷开**：原键幂等重放 **30 / 30 PASS**，冷重启复读 **17 / 17 PASS**，表行增量与完整答复理由断言 **243 / 243 PASS**（全部 243 次执行中 `draft_actions`、`revision_jobs`、`versions` 增量均为 `0`），十四树版本独立审计进程 `node tests/b043-audit.ts <site.sqlite>` **243 / 243 退出 `0`**
  - **7 / 7 T22 历史旧库冷切与独立植错 PASS** + **5 / 5 单表纯语义审计断言行核对 PASS**（`line 51`/`95`/`96`/`98` 无偏移，退出码 `0`）
  - **6 / 6 授权与无效选区控制（`authControls`）PASS**
- **受测精确树**：`00cbc8f1b5263a7a6518d901c96d7228bae0fd47`（经 `git --no-optional-locks ls-tree -r` 核对精确 **115 文件**，全程仅由 `git --no-optional-locks archive` 导出至独立临时目录实测，未触动主仓、暂存区或治理文件）
- **父提交与对照树**：父提交 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`；对照第十四树 `160a0690599a5ea553b73246bf4b36aef7412aaa`（112 文件）。第十五树新增 `src/legacy-delivery.ts`、`tests/b043-completed-upgrade.ts`、`tests/b043-legacy.ts`，修改 `README.md`、`packages/contracts/review.ts`、`src/review.ts`、`src/schema.ts`、`tests/b043-recovery-upgrade.ts`、`tests/b043-subject.test.ts`、`tests/wal-legacy-upgrade.ts`；核对 blob 哈希确认三审计文件（`tests/b043-audit.ts` `138438dd`、`tests/b043-audit-semantics.ts` `d7f85ed3`、`tests/b043-audit-semantics.test.ts` `aa4583e5`）与第十四树完全一致。
- **模型与推理档依据**：B04.3 Gemini 独立预期成员（`task-redacted` / `ctx-redacted`）。依据 Orca 派工上下文显式配置声明 **`model=gemini-4-neon effort=xhigh`**（**Gemini Neon XHigh**）；本机沙盒内无额外远端推理服务端回执接口可供二次校验，如实记录、不作猜测。
- **独立边界、技能流程与封存纪律**：
  - 核对 `AGENTS.md`、`team/Dev.md`、`team/当前任务.md`、`F52`/`S17`/`S03` 无变动，按 `~/.agents/skills` 下 `tdd`、`diagnosing-bugs`、`code-review` 沿用未修改的手工封存预期批次实跑，测前与测后均复核全部 **13 份既往 SHA-256 清单 100% OK**。
  - **0 失配例需要披露，全部 50 组通过的隐藏样例继续严格封存，不披露其题面。**

---

## 1. 产品实测、十四树审计基线与未合入新核账边界区分

### 1.1 三层明确区分

1. **产品实测（对照未改封存手工预期）**：**123 / 123 唯一三元组（243 / 243 执行）PASS，7 / 7 原回归 PASS，6 / 6 授权与选区控制 PASS**。
   - **未受理 / 预期 `422 clarify` 全表零写**：`10 / 10` 三元组（`16 / 16` 次执行），意外拒绝 `0`，应 clarify 却误受理 `0`。
   - **实际受理分母（`200 ok reviewed`）**：**`113` 唯一三元组（`227` 次执行）**；受理结论分布 `supported = 94`、`contradicted = 21`、`conflict = 11`、`unverified = 101`（合计 `227`）；原键重放 `30 / 30`、冷开 `17 / 17`、表增量（含全部 243 次 `draft_actions = 0`、`revision_jobs = 0`、`versions = 0`）与完整答复理由 `243 / 243` 全部通过。
   - 第十五树新增的 schema 4/5 直升补列与第 17 题动作疑问处理，未在原封存 123 组 / 243 次只复核批次上引入任何产品退化或预期偏离。
2. **当前树内置审计（十四树 `f13fd9e7` 版本）实测**：
   - 独立进程 `node tests/b043-audit.ts <site.sqlite>` 在全部 `243` 次执行均退出 **`0`**；产品 vs 十四树审计结论差异 `0`、仅答复差异 `0`、其他分歧 `0`、双侧同错 `0 / 0`。
   - `T22` 七组 **`7 / 7` PASS**；单表纯语义断言 **`5 / 5` PASS**（`line 51`/`95`/`96`/`98` 精准拦截，零行号偏移）。
3. **未合入新核账与外部专项边界（单列）**：
   - 三审计文件相对第十四树未变更，**合法消息移动、离线见证及第 17 题的新审计尚未合入**；
   - 因此本批次全绿仅证明第十五树产品改动在原封存 123 组 / T22 / 授权基线上对**产品与十四树版本审计均无回退、无分歧**，不代表未合入的新审计增量或 schema 4/5 迁移专项已通过（由迁移与审计成员分别独立验证）。

### 1.2 历代树对比（重点对比第十四树 `160a0690`）

| 指标（按唯一三元组 / 专项分母） | `7cca40e7` | `1016010b` | `d8e58dcf` | `a908e44d` | `fc298eb7` | 第十四树 `160a0690` | **本轮第十五树 `00cbc8f1`** |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 文件数 / 审计版本 | 42 改 / 初版 | 110 / 一合 | 110 / 补丁合 | 110 / 增量合 | 112 / 同八树 | 112 / 新审计 `f13fd9e7` | **115 / 同十四树审计（新增量未合）** |
| 唯一三元组（全部执行） | 123（243） | 123（243） | 123（243） | 123（243） | 123（243） | 123（243） | **123（243）** |
| 预期 `422 clarify` 全表零写 | 6 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | 10 / 10 | **10 / 10（16 / 16 次）** |
| 实际受理分母（`200 ok`） | 117（232） | 113（227） | 113（227） | 113（227） | 113（227） | 113（227） | **113（227）** |
| 产品 vs 当前树审计（结论 / 答复 / 其他） | 24 / 8 / 0 | 3 / 1 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | **0 / 0 / 0** |
| 两侧一致匹配手工预期 / 双侧同错 | 61 / 20 | 108 / 1 | 113 / 0 | 113 / 0 | 113 / 0 | 113 / 0 | **113 / 0** |
| 原 7 项回归（`repro5`） | 1 / 7 | 0 / 7 | 7 / 7 | 7 / 7 | 7 / 7 | 7 / 7 | **7 / 7 PASS** |
| `T22`（7 组）/ 纯语义断言（5 项） | 6 / 7 / — | 7 / 7 / — | 7 / 7 / 5/5 | 7 / 7 / 5/5 | 7 / 7 / 5/5 | 7 / 7 / 5/5 | **7 / 7 PASS · 5 / 5 PASS** |
| `authControls`（6 组） | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 | **6 / 6 PASS** |
| 相对第十四树 `160a0690` 差异（结论/答复/错误码/T22/授权） | — | — | — | — | — | — | **0 / 0 / 0 / 0 / 0** |

---

## 2. 执行命令与实测退出码

> 全部命令均先执行 `source $BOTCAMP_ENV && cd ../../../..`。

1. **精确树、审计文件哈希与 13 份既往 SHA-256 清单预检**：
   - `git --no-optional-locks ls-tree -r 00cbc8f1b5263a7a6518d901c96d7228bae0fd47 | wc -l` → **`115`**，退出码 **`0`**；全部 13 份既往清单 `shasum -a 256 -c` 均 **`OK`**，退出码 **`0`**。
2. **原 7 项回归（`U33`、`U44a`×2、`U44b`×2、`U45a`、`U23`）**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/repro-5-remaining-failures.ts \
     --tree 00cbc8f1b5263a7a6518d901c96d7228bae0fd47 \
     > .evidence/B043-expect-3ca4333a/crossval-00cbc8f1/repro5-00cbc8f1.json
   ```
   - **退出码**：**`0`**（`7 / 7` PASS）。
3. **未改原 runner 全量 123 组（243 执行）+ 7 组 T22 + 6 组授权选区**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-1016010b/runner-line95-fixed.ts \
     --tree 00cbc8f1b5263a7a6518d901c96d7228bae0fd47 \
     --parent-commit 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 \
     --suite all \
     --out-public .evidence/B043-expect-3ca4333a/crossval-00cbc8f1/public-summary.json \
     --out-sealed .evidence/B043-expect-3ca4333a/crossval-00cbc8f1/full-results.json \
     > .evidence/B043-expect-3ca4333a/crossval-00cbc8f1/runner-stdout.log
   ```
   - **退出码**：**`0`**（`stage1HashesVerifiedBeforeAndAfter: true`；123/123 唯一三元组、243/243 执行、30/30 重放、17/17 冷开、7/7 T22、6/6 授权选区全部 PASS）。
4. **五项单表纯语义审计断言（`00cbc8f1:tests/b043-audit.ts` `line 51`/`95`/`96`/`98`）**：
   ```sh
   node .evidence/B043-expect-3ca4333a/crossval-00cbc8f1/verify-t22c-semantic-lines.ts \
     > .evidence/B043-expect-3ca4333a/crossval-00cbc8f1/t22c-semantic-lines.json
   ```
   - **退出码**：**`0`**（`5 / 5` PASS：`line 95`、`line 96`、`line 95`、`line 98`、`line 51` 精准拦截）。
5. **相对第十四树 `160a0690` 程序化逐笔比对**：
   - 243 条执行记录、7 组 T22、6 组授权控制差异全为 **`0`**，且全部 243 次执行 `draft_actions` 与 `revision_jobs` 增量均为 **`0`**（退出码 **`0`**）。

---

## 3. 证据路径、未测项与清理确认

- **本轮独占证据目录**：`.evidence/B043-expect-3ca4333a/crossval-00cbc8f1/`（SHA-256 见 `crossval-00cbc8f1-hashes.sha256`）：
  - `CROSSVAL-00CBC8F1-REPORT.md`（本报告）
  - `repro5-00cbc8f1.json`
  - `public-summary.json`（脱敏汇总，不含未公开样本题面与原文）
  - `full-results.json`、`runner-stdout.log`
  - `verify-t22c-semantic-lines.ts`、`t22c-semantic-lines.json`
  - `crossval-00cbc8f1-hashes.sha256`
- **未测项与分工边界**：
  - 合法消息移动、离线见证及第 17 题的新审计尚未合入，待合入后另行交叉验证；
  - schema 4/5 直升补列迁移增量与新审计增量由迁移与审计成员各自独立核验，本批次不代做；
  - 不含真实备份、Chrome UI、全仓构建、QA 独立封存题、正式千并发压测、PG/云端、外部/真实模型、付费、外发、推送或部署。
- **清理与完整性**：未做强制清理，仅核实本轮隔离临时导出与临时库无残留；自有进程与临时目录均为 `0`，`.evidence/B043-expect-3ca4333a` 下 `*.token`、`*.sqlite*`、`.tmp-*` 与脱敏凭据扫描命中均为 `0`；主仓 `HEAD`（`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）、暂存区、治理及全部 13 份既往 SHA-256 清单复核无改动；现已停写并回交 `worker_done`。
