# B04.3 跨版本 v8 预览索引与取代裁定独立核查报告（`4642221b` vs `9186e83a`）

## 1. 环境、规则与模型档核实

- **任务与派工标识**：`task-redacted` / `ctx-redacted` / `orca_session_id:ref-redacted`（向协调者 `orca_session_id:ref-redacted` 回报）。
- **直接核实的模型与推理档及依据**：
  - **模型与推理档**：**Gemini Neon (XHigh)**。
  - **直接依据**：Orca 派工会话运行时配置明确声明 `Configured model=gemini-4-neon effort=xhigh`。本机终端无额外上游遥测探针，不作额外猜测。
- **物理路径与受测精确树核实**（先 `source $BOTCAMP_ENV` 再进入工程根）：
  - 物理路径 `pwd -P` 与 Git 根：`../../../..`
  - 主仓 `HEAD`：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（零修改），暂存区保持原 `42` 个文件零变更
  - 既有 v8 旧树：`4642221b61414a96c41fd4a8a062c6cf78f40950`（`git --no-optional-locks cat-file -t` = `tree`）
  - 调整新建 v8 预览索引新树：`9186e83a7440aa1a1a59ef8fc44ab7580519eb5c`（`git --no-optional-locks cat-file -t` = `tree`）
  - 两树差异范围（经 `git --no-optional-locks diff` 核实共 6 文件）：`src/schema.ts` 将新建 v8 的 `CREATE INDEX preview_expiry ON revision_previews(expires)` 替换为部分索引 `CREATE INDEX preview_scope ON revision_previews(actor,task,grant_id,epoch,session_digest) WHERE value_digest IS NOT NULL`（两树 `latest` 均为 `8`，`src/revision.ts` 与 `src/storage.ts` 完全一致）；另含 `packages/contracts/edit.ts`、`packages/contracts/review.ts` 及 3 个测试文件增量。
  - 规则与裁定依据：已核读 `AGENTS.md`、`team/Dev.md`、`team/当前任务.md` 及 Lead 裁定 `../../../handoffs/B04.3-预览取代与并发裁定.md`。未读任何 QA 资料，未触碰主仓、索引、原证据或其他成员副本。

---

## 2. 证据路径、命令与退出码

- **本次专属证据目录**：`../../B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/`
  - 本报告：`report.md`
  - 跨版本对照测试脚本：`b043-v8-index-crossver.test.ts`
  - 跨版本测试运行日志：`logs/v8-crossver.log`
  - 结构化全量实测指标（含 WAL、SHA-256、DDL、索引列表、`EXPLAIN QUERY PLAN` 与表计数）：`logs/crossver-evidence.json`
  - 未修改原探针只读复跑 `9186e83a` 日志：`logs/original-probe-on-9186e83a.log`
- **保留原探针确认**：上一轮 `.evidence/B043-intent-a908b0aa-neon-crosscheck/` 下的 `report.md`、`repro/b043-neon-crosscheck.test.ts`、`repro/run-crosscheck.ts` 及 `logs/` 全部原样保留、零修改、未放宽任何旧断言。

### 执行命令与退出码

| 序号 | 用途 | 命令（均在 `source $BOTCAMP_ENV && cd ../../../..` 下执行） | 退出码 | 结果摘要 |
| --- | --- | --- | --- | --- |
| 1 | 导出两棵精确只读树 | `git --no-optional-locks archive 4642221b61414a96c41fd4a8a062c6cf78f40950 \| tar -x -C .../tmp-exports/old-4642221b` 与 `git --no-optional-locks archive 9186e83a7440aa1a1a59ef8fc44ab7580519eb5c \| tar -x -C .../tmp-exports/new-9186e83a` | `0` | 两棵树均完整隔离导出 |
| 2 | 跨版本 v8 对照实测（Path A 既有 v8 重开/回退 + Path B 新建 v8/回退） | `BOTCAMP_TMP_DIR=.evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/tmp-runtime node --test .evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/b043-v8-index-crossver.test.ts` | `0` | `tests 2, pass 2, fail 0`（耗时 12.37s），全部断言通过 |
| 3 | 原探针不改不放宽，只读复跑新树 `9186e83a` | `BOTCAMP_ROOT=.evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/tmp-exports/new-9186e83a BOTCAMP_TMP_DIR=.evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/tmp-runtime node --test .evidence/B043-intent-a908b0aa-neon-crosscheck/repro/b043-neon-crosscheck.test.ts` | `1`（预期 2 项裁定码差异） | `tests 16, pass 14, fail 2`（耗时 9.78s）：原 9 项业务缺陷全绿，仅 `NC-13`/`NC-14` 因原断言 `'clarify'` vs 新裁定 `'stale'` 报差 |

---

## 3. 核心跨版本对照结果（既有 v8 重开 vs 新建 v8）

### 3.1 存储模式（默认 WAL）、旧库重写检查、实际索引与同一绑定取代查询计划

| 核查维度 | Path A · `4642221b` 正常建站 → 换 `9186e83a` 冷开 | Path B · `9186e83a` 直接新建站 | 结论与差异说明 |
| --- | --- | --- | --- |
| **默认 WAL 与完整性** | 重开前：`journal_mode=wal`, `user_version=8`, `integrity_check=ok`, `foreign_key_check=0`<br>冷开后：`journal_mode=wal`, `synchronous=2`, `foreign_keys=1`, `user_version=8`, `integrity_check=ok`, `foreign_key_check=0` | `journal_mode=wal`, `synchronous=2`, `foreign_keys=1`, `user_version=8`, `integrity_check=ok`, `foreign_key_check=0` | 两条路径均默认启用 SQLite WAL、严格外键与 FULL 同步，完整无损。 |
| **旧库是否被意外重写** | 空转冷开前后对比：`site.sqlite` 字节数均为 `266240`，SHA-256 均为 `6078d347c9c17062c9a3e74ce327ba78472ca60bd6cf4754582557cbd122ebbc`，`schema_version=32` 未变，`backups=[]`（未生成意外 `before-*.sqlite` 备份），17 张表全部行计数与哈希逐一相等 | 新建站 `backups=[]`，`schema_version=32`，`sqliteBytes=290816`（写入测试样本后） | **旧库未被意外重写**。因两树 `latest` 同为 `8`，`upgrade()` 在 `previous === latest` 直接返回，零结构改写、零多余备份。 |
| **`revision_previews` 实际索引** | 保留旧索引：`preview_expiry (expires)` + `sqlite_autoindex_revision_previews_2 (actor, request_key)` + `sqlite_autoindex_revision_previews_1 (id)`；**无 `preview_scope`** | 生效新索引：`preview_scope (actor, task, grant_id, epoch, session_digest) WHERE value_digest IS NOT NULL`（`partial=1`）+ `sqlite_autoindex_revision_previews_2` + `sqlite_autoindex_revision_previews_1`；**无 `preview_expiry`** | **关键跨版本差异**：既有 v8 站点换新树重开后不会自动补建 `preview_scope` 索引，仍沿用建站时的 `preview_expiry`。 |
| **同一绑定取代查询计划（`EXPLAIN QUERY PLAN`）** | 对 `src/revision.ts:231-233` 实际 `UPDATE ... RETURNING`（本人 `grant_id IS NULL` 与受托 `grant_id IS 'g1'` 均测）：<br>`SEARCH revision_previews USING INDEX sqlite_autoindex_revision_previews_2 (actor=?)` | 同条 `UPDATE ... RETURNING`（本人 `grant_id IS NULL` 与受托 `grant_id IS 'g1'` 均测）：<br>`SEARCH revision_previews USING INDEX preview_scope (actor=? AND task=? AND grant_id=? AND epoch=? AND session_digest=?)` | **新站命中 5 列部分索引 `preview_scope`（精准定位未退役活跃预览）；既有 v8 站退化为按 `actor=?` 扫唯一索引前缀**。行为语义完全一致，仅性能索引覆盖存在版本分界。 |

### 3.2 按 Lead 裁定（`B04.3-预览取代与并发裁定.md`）的行为与原始计数核查

以下 6 类行为均在 **Path A（既有 `4642221b` v8 重开于 `9186e83a`）** 与 **Path B（`9186e83a` 新建 v8）** 上通过 HTTP、真实 CLI（`src/cli.ts`）和真实 stdio MCP（`src/mcp.ts`）双路径实测通过，行为 100% 一致：

1. **冷开与重启后状态持续性**：
   - Path A：在 `4642221b` 建站并提交本人 V4、受托 `writer` V5 及保留 1 条未确认活跃预览 `old-active-preview-a`（此时库计数：`versions=5, files=5, messages=9, receipts=6, revisions=2, revision_previews=1`）。换 `9186e83a` 冷开后，原活跃预览 `revision.status` 仍为 `ready`；在 `9186e83a` 发起同绑定新预览 `B` 后，确认旧预览 `A` 返回 **`409 stale`**；**再次冷重启 `9186e83a` 后**，被取代的 `A` 在确认和 `revision.status` 中仍持续返回 **`409 stale`**（不复活），而 `B` 仍可单独确认生成 V6。
   - Path B：新建站触发取代后冷重启 `9186e83a`，旧 `A` 仍为 `409 stale`，新 `B` 确认生成 V4。
2. **换正文取代（`replace → replace`，CLI 预览 `A` → MCP 预览 `B`）**：
   - 确认 `A` 在 HTTP 返回 `409 / stale`、CLI 返回退出码 `1 / stale`、MCP 重试预览 `A` 返回 `isError=true / stale`、`revision.status(A)` 返回 `stale`，期间全表哈希零变化；
   - 确认 `B` 返回 `200 completed`（V3→V4，仅第二处被替换为「周日下午」，V3 原文未动）；再续改 V4→V5 验证原计数精确增量：
     - Path A 原始计数变化：`versions 8→10 (+2)`、`files 8→10 (+2)`、`messages 14→18 (+4)`、`receipts 10→12 (+2)`、`revisions 2→4 (+2)`、`reviews 0→0`、`revision_jobs 0→0`、`revision_previews 2→3 (+1 保留被取代记录)`；
     - Path B 原始计数变化：`versions 3→5 (+2)`、`files 3→5 (+2)`、`messages 5→9 (+4)`、`receipts 4→6 (+2)`、`revisions 0→2 (+2)`、`reviews 0→0`、`revision_jobs 0→0`、`revision_previews 0→1 (+1)`。
3. **换模式取代（`rewrite → replace` 与 `replace → rewrite`）与显式取消隔离**：
   - `rewrite(A)` 调模拟模型 1 次后被 `replace(B)` 取代：`A` 关联的 `revision_jobs` 原子置为 `state='failed', replacement=NULL`，模型调用数保持不变；确认 `A` 返回 **`409 stale`**；
   - 显式取消 `B` 后：迟到确认 `B` 返回 **`422 clarify`**（区别于被取代的 `409 stale`），且 **再次确认 `A` 仍为 `409 stale`**（取消 `B` 不恢复被取代的 `A`）；
   - 反向 `replace(C) → rewrite(D)`：`C` 返回 `409 stale`，`D` 确认生成 V4，全程两轮合法 `rewrite` 预览总计 `modelCallsDelta=2`（确认零重复调用）。
4. **同键异文 `409 conflict` 不取消原预览**：
   - 对 CLI 预览原键 `sk-orig`（`改为「方案甲」`）连续发送 5 路冲突请求（改正文预览、改正文确认、改正文取消、换 `mode='rewrite'` 预览、换选区到重复句第一处预览），HTTP/CLI/MCP 全部返回 **`409 conflict`**，期间全表哈希零变化；
   - 随后 `revision.status` 仍为 `ready`，MCP 原样确认 `sk-orig` 成功生成 V4。
5. **原回执有权重放与失权优先**：
   - 本人在 V5 推进后重放 V4 回执（携带原 `phase='confirm'` + 原 `previewId`，及不带 `phase`/`mode` 的旧式请求）均返回 `200 completed, replayed=true` 且 `receiptId` 精确一致；错 `previewId` 返回 `422 clarify`，改正文返回 `409 conflict`；
   - Path A 中 `4642221b` 阶段提交的本人 V4 与受托 `writer` V5 回执在冷开到 `9186e83a` 后均可有权重放；执行 `grant.revoke` 后，受托 `writer` 重放立即转为 **`403 forbidden`**（失权优先于重放）。
6. **不同选区与不同会话互不取代**：
   - 同会话选重复句第一处与第二处、及独立 `session.open` 临时会话令牌同时预览互不取代（均 `ready`）；跨会话代确认返回 `403 forbidden`；提交竞争时胜方落库 V4、两个败方均收到 `409 stale`。
7. **双向隔离旧站回退（回退到 `4642221b`）**：
   - **Path A 回退**（`4642221b` 建 → `9186e83a` 读写 → 回退 `4642221b`）：WAL 保持 `wal`、`user_version=8`、`integrity=ok`、`fkErrorCount=0`、`backups=[]`、`preview_expiry` 原样保留；`9186e83a` 阶段提交的 V6 回执可在 `4642221b` 正常重放（`replayed=true`），被取代旧预览 `A` 仍返回 `409 stale`，并在 `4642221b` 上继续新预览确认生成 V7。
   - **Path B 回退**（`9186e83a` 新建含 `preview_scope` → 回退 `4642221b`）：`4642221b` 可直接正常打开（`checkSchema` 仅检表列与外键、不硬要求索引名为 `preview_expiry`），零结构改写（`afterRollbackSchemaUnchanged=true`、`preview_scope` 保留、`backups=[]`、`journal_mode=wal`），正常重放 `9186e83a` 回执并保持被取代 `A` 返回 `409 stale`。

---

## 4. 保留原探针与 `409 stale` 调整依据说明

- **原探针未改、未放宽**：上一轮提交的 `.evidence/B043-intent-a908b0aa-neon-crosscheck/repro/b043-neon-crosscheck.test.ts` 未作任何修改。
- **只读复跑 `9186e83a` 结果**（见 `logs/original-probe-on-9186e83a.log`）：
  - `tests 16, pass 14, fail 2`（退出码 `1`）；
  - 上一轮在 `7cca40e7` 报红的 `NC-01`、`NC-02`、`NC-03`、`NC-06`、`NC-07`、`NC-08`、`NC-09`、`NC-10b`、`NC-16b` 共 9 项已全部转绿；
  - 仅剩 `NC-13` 与 `NC-14` 报红，且两项均已通过 `assert.equal(staleConfirm.ok, false)`（确认旧预览被成功拒绝），**唯一断言差异为 `AssertionError: 'stale' !== 'clarify'`**。
- **`409 stale` 调整依据（对照 `B04.3-预览取代与并发裁定.md`）**：
  1. **对齐 S03-R12 并发竞争语义**：双进程或多请求键竞争（含同会话 16 键竞态）要求输家明确收到版本/状态过期冲突 **`409 stale`**（严格 1 成功、15 `stale`），而非语义表示“需澄清指令”的 `422 clarify`；
  2. **严格区分“显式取消”与“被新预览取代”**：显式 `cancel`（`value_digest=NULL, expires>0`）继续返回 **`422 clarify`**，被合法新键取代（`value_digest=NULL, expires<0`）明确返回 **`409 stale`**，避免将两种不同用户态/系统态混为单一错误码，也避免测试放宽为多错误码任选；
  3. **前端与三端提示可精准分流**：三端失败结构保持严格不变，服务端对被取代预览在确认、重试和 `revision.status` 均统一返回 `409 stale`，让调用方在不误判为网络错误或指令语法错误的前提下提示“原预览已失效，要求已保留，请重新预览后确认”。

---

## 5. 发现的局限与复验方式

### 局限（如实记录）
1. **既有 v8 站点不会自动获得 `preview_scope` 索引**：因 `4642221b` 与 `9186e83a` 共享 `user_version = 8`，`4642221b` 正常创建的既有 v8 站点换 `9186e83a` 重开时安全保持零重写，但同绑定取代 SQL 仍走 `sqlite_autoindex_revision_previews_2 (actor=?)` 而非 `preview_scope`。考虑到 `revision_previews` 为保持 `reservedEditKey` 会长期保留已退役行，单 `actor` 长期累积大量预览记录时，旧 v8 站点该查询开销随该 `actor` 历史预览数线性增长（新建 v8 站点及从 `<= v7` 升级到 `v8` 的站点则完全命中 `preview_scope` 部分索引，无此问题）。该局限不影响功能正确性，亦无未预期改写风险，但若存在长生命周期旧 v8 站且高并发写入大量预览，需知晓此索引差异（本任务不自行改产品，仅如实上报）。
2. **本轮未测范围**：未重复主成员的全量测试、双进程故障注入、独立审计脚本全量跑、双屏 Chrome 交互、SQLite `v7 -> v8` 升级路径或千并发压测与 QA 独立验收。

### 复验方式
临时导出目录已清理，复验时重新只读导出两棵树并运行本目录脚本即可 100% 复现：
```sh
source $BOTCAMP_ENV
cd ../../../..
mkdir -p .evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/tmp-exports/{old-4642221b,new-9186e83a}
git --no-optional-locks archive 4642221b61414a96c41fd4a8a062c6cf78f40950 | tar -x -C .evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/tmp-exports/old-4642221b
git --no-optional-locks archive 9186e83a7440aa1a1a59ef8fc44ab7580519eb5c | tar -x -C .evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/tmp-exports/new-9186e83a
BOTCAMP_TMP_DIR=.evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/tmp-runtime node --test .evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/b043-v8-index-crossver.test.ts
rm -rf .evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/tmp-exports .evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/tmp-runtime
```

---

## 6. 临时资源清理与现场核验

- **已清理临时资源**：
  - 删除临时只读树导出目录 `.evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/tmp-exports/`（含 `old-4642221b/` 与 `new-9186e83a/`）；
  - 删除临时运行站点目录 `v8-9186e83a/tmp-runtime/`（全部隔离 SQLite 站点、令牌与本机随机端口 HTTP/MCP 进程已关闭释放）；
  - 进程核验：`ps aux | grep 'v8-9186e83a' | grep -v grep` 结果为 `NONE`，无残留进程。
- **保留证据清单（5 个文件，均位于 `.gitignore` 忽略目录内）**：
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/report.md`
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/b043-v8-index-crossver.test.ts`
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/logs/v8-crossver.log`
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/logs/crossver-evidence.json`
  - `.evidence/B043-intent-a908b0aa-neon-crosscheck/v8-9186e83a/logs/original-probe-on-9186e83a.log`
- **主仓与原证据完好性核验**：
  - `git --no-optional-locks rev-parse HEAD` = `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`（未变动）；
  - `git --no-optional-locks diff --cached --name-only | wc -l` = `42`（原 42 个暂存文件零变动）；
  - 原探针 `repro/b043-neon-crosscheck.test.ts`（10:00）与上轮报告 `report.md`（10:02）原样保留、零触碰；已全面停写。
