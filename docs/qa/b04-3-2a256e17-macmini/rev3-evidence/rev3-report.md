# B04.3 独立初验 · 复核任务 #3 报告（默认 SQLite WAL、真实旧库升级/回退、故障保护与停服排空）

- **执行角色与模式**：常驻 QA 分派的独立复核员 #3（Orca 托管任务 `task-redacted` / `ctx-redacted`，无嵌套派工）
- **实际模型与推理档**：`model=gemini-4-neon`，`effort=xhigh`
- **受测冻结版本**：commit `2a256e1760c9abe80fab19e6372631c710c1886b`（tree `d79598b09ba47fb837ac03d6b917d3feeb277304`）
- **只读对照版本**：父版 `b295e7f2bd1062c0ea70a55df5b40713c59bdd61`（schema 7 DELETE）、祖父版 B04.2 `ed2c703e0c77c6e55f036d225349065657870b11`（schema 6 DELETE）
- **工具链环境**：macOS（Mac mini 本机回环）、Node `v24.23.0`（内置 `node:sqlite`）、`pnpm 10.34.9`、系统 `sqlite3 3.51.0`
- **隔离副本与证据目录**：`../../b04-3-2a256e17-macmini/repo-rev3`（已校验与 `git-mirror.git` 树完全一致，仅执行 `pnpm build`，未改产品代码）、`../../b04-3-2a256e17-macmini/rev3-evidence`

## 总体裁决建议

- **核心 WAL 持久化、真实旧库升级/隔离回退、双进程首启竞争、异常预检/失败保护、长读并发写与活跃 WAL 强杀恢复**：**全部通过（PASS）**。
- **优雅停服 `SIGTERM`（`src/server.ts:66-70`）**：空 TCP 预连接（5 ms）、空闲 HTTP keep-alive（4 ms）、`Connection: close` 在途写排空（23 ms 完成后退出）均通过；但独立对抗验证发现 **1 项中等严重度运维边界缺陷（非数据损坏）**：当标准 HTTP/1.1 `Connection: keep-alive` 在途请求遭遇 `SIGTERM` 时，服务端虽能完成写入并完整落盘，但响应仍返回 `Connection: keep-alive`（未切 `Connection: close` 也未在响应结束后调用 `closeIdleConnections()`），导致停服在 `200 OK` 后额外滞留 **6,021 ms**（`keepAliveTimeout` 5s + `keepAliveTimeoutBuffer` 1s），且该连接在 `SIGTERM` 后继续发出的第 2 笔请求仍返回 `200 OK` 并重置倒计时。建议常驻 QA 在总裁决中明确登记（若本轮不退修则列入已知残余风险；若安排退修建议顺带补齐 `src/server.ts` 关闭态响应头 `Connection: close`，同时避免千并发压测停服被 keep-alive 拖慢）。
- **另发现 3 项低严重度/观察性代码审查说明**（无阻塞）：带尾斜杠符号链接目录 `lstatSync` 解析行为、失败快照遗留 `.partial`、schema 6 DELETE 遇 DDL 冲突修复重跑后产生第 2 份有效快照。

---

## 必读依据核实与实际采用技能

开测前已逐一读取并核实以下文档可读：
1. `../../../handoffs/BotCamp-施工与技能约定.md`
2. `../../../handoffs/QA-交验执行约定.md`
3. `$HOME/.agents/skills/code-review/SKILL.md` 与 `$HOME/.agents/skills/diagnosing-bugs/SKILL.md`
4. `../../../../AGENTS.md`、`team/QA.md`、`team/当前任务.md`、`BotCamp-施工指南.md` 第 02/03 节、`B04.3-Dev-补齐个人版默认WAL.md`、`B04.3-QA-独立初验-2a256e17.md`，以及 `src/site.ts`、`src/storage.ts`、`src/schema.ts`、`src/server.ts`、`src/review.ts`、`README.md`。

**实际采用技能及产出**：
- **`code-review`**：针对 `b295e7f2..2a256e17` 变更（15 文件，+788/-56）按 Standards（规范与代码异味基线）与 Spec（原始 WAL 要求与施工指南第 02/03 节）双轴独立审查并分列结论（因工单要求本成员不派生子 Agent，两轴在同一成员内分轴独立记录、不混排）。识别出 `src/server.ts` 停服 keep-alive 滞留隐患、`src/storage.ts` 尾斜杠符号链接目录边界与 `.partial` 残留行为，并据此设计了对应动态对抗测试。
- **`diagnosing-bugs`**：在执行 4C-(c) 真实 HTTP/1.1 `Connection: keep-alive` 在途写入停服测试时触发首次失败（`SIGTERM hang > 5000ms`，原始现场已保留于 `logs/04-runtime-first-fail-keepalive-drain.log`）。按技能第 1–4 阶段构建最小双对照复现（`Connection: close` vs `Connection: keep-alive` 与 `SIGTERM` 后二次请求探针），精确测定滞留时间（6,021 ms）并定位根因至 `src/server.ts:66-70`，严守 QA 边界未修改任何产品代码。

---

## 分项实测结果与证据

### 0. 冻结副本一致性与离线构建

| 检查项 | 命令/方法 | 退出码 | 结果 |
|---|---|---:|---|
| 冻结副本比对 | `git archive 2a256e17` 与 `repo-rev3`（除 `node_modules`/`dist`）逐文件 `diff -rq` | 0 | 完全一致 |
| 对照旧版比对 | `git archive b295e7f2` / `ed2c703e` 与 `repo-parent-b295e7f2` / `repo-b042-ed2c703e` | 0 | 完全一致 |
| 隔离构建 | `repo-rev3` 执行 `pnpm build`（含 `tsc --noEmit` 与 `vite build`） | 0 | 通过（618ms，仅原有 lucide-react `"use client"` 提示） |

### 1. 真实公开入口 `pnpm site:init` 与 `pnpm start` 默认建站与冷开观测（PASS）

- **脚本与日志**：`scripts/01-default-wal.mjs`、`logs/01-default-wal.log`、`logs/01-default-wal.json`（退出码 `0`）。
- **边界声明**：全程未手工执行 `PRAGMA journal_mode=WAL`，全程未使用 `immutable=1`。同时覆盖标准路径（`site-std`）与特殊字符路径（`site #1? 中文`）。
- **六节点双路只读对照（先执行系统 `sqlite3 -readonly`，再执行独立 Node 24 `DatabaseSync(path, { readOnly: true })`）**：

| 阶段 | 检查前伴随文件 (`-wal` / `-shm`) | 系统 `sqlite3 -readonly` | 独立 Node 24 `readOnly` | `before-*` 快照数 |
|---|---|---|---|---:|
| `after_site_init` | 无 / 无 | 退出码 `14`（`unable to open database file (14)`，WAL 无伴随文件时已知行为） | `wal` / schema `1` / `ok` / fk `0` | 0 |
| `first_start_running` | 226,632 B / 32,768 B | 退出码 `0`：`wal` / `7` / `ok` | `wal` / schema `7` / `ok` / fk `0` | 0 |
| `after_writes_running`（HTTP/CLI 整理+追加V2/V3+资料+选句/整稿复核） | 708,672 B / 32,768 B | 退出码 `0`：`wal` / `7` / `ok` | `wal` / schema `7` / `ok` / fk `0` | 0 |
| `after_first_stop`（`SIGTERM` 退出码 `0`） | 无 / 无（正常关库已 checkpoint 清理） | 退出码 `14` | `wal` / schema `7` / `ok` / fk `0` | 0 |
| `cold_reopen_running`（`pnpm start` 冷开 + HTTP/CLI/stdio MCP 三端核对） | 0 B / 32,768 B | 退出码 `0`：`wal` / `7` / `ok` | `wal` / schema `7` / `ok` / fk `0` | 0 |
| `after_second_stop`（`SIGTERM` 退出码 `0`） | 无 / 无 | 退出码 `14` | `wal` / schema `7` / `ok` / fk `0` | 0 |

- **服务连接实测与健康重开零写检查**：通过 `openSite` 实测服务连接实际值 `journal_mode=wal`、`synchronous=2`（FULL）、`foreign_keys=1`、`user_version=7`；独立只读连接观测 `PRAGMA data_version` 在健康重开前后保持不变（`dataVersionUnchanged=true`），零多余快照。标准路径与 `site #1? 中文` 路径结果完全一致。

### 2. 真实旧库转换、升级链、未合并 WAL 与双进程首启竞争（PASS）

- **脚本与日志**：`scripts/02a-legacy-parent-and-b042.mjs`（`logs/02a-legacy.log`、`logs/02a-legacy.json`，退出码 `0`）、`scripts/02b-dual-process-race.mjs`（`logs/02b-race.log`、`logs/02b-race.json`，退出码 `0`）、历代升级回归（`logs/02e-legacy-chain.log`，退出码 `0`）。

| 子项 | 实测内容与观测证据 | 结果 |
|---|---|---|
| **2A. 真实父版 schema 7 DELETE (`b295e7f2`)** | 用父版真实 `setup.ts` + HTTP `server.ts` 建站，写入 V1..V3、个人定稿 V3、5 条资料、3 条复核（`supported`/`unverified`/`conflict`）、全部 4 类新授权（`review`、`review_draft`、`review_source`、`review_history`）+ `read` 授权与 12 条回执。升级前双路实测 `delete` / schema `7` / `ok` / fk `0`。用冻结新版 `pnpm start` 打开后：自动生成唯一快照 `before-wal-*.sqlite`，转为 `wal` / schema `7`，全部 16 张表含 `rowid` 的 SHA-256 逐行无损；原键 HTTP/CLI/stdio MCP 三端重放及受托 `review.read` 一致；再次冷开不新增快照；将快照拷入隔离目录由真实父版 HTTP 服务重开成功回退至 `delete` / schema `7` 并完整重放。 | **PASS** |
| **2B. 真实 B04.2 schema 6 DELETE (`ed2c703e`)** | 用真实 B04.2 HTTP 服务建立含 V1..V6 分叉（V4 选区改稿自 V3、V5 分叉自 V2、个人定稿 V3、V6 `task.continue` 自 V3）、资料与旧授权（`read`/`compare`/`download`）的真实 `delete` / schema `6` 库。新版 `pnpm start` 打开后：生成唯一 `before-b043-*.sqlite`，升至 schema `7` 且为 `wal`，原 15 张表 `rowid` 哈希全量无损、`reviews=0`；旧 `read`/`compare`/`download` 授权用于 `task.review` 均返回 `403 forbidden`（零扩权）；默认 `task.compare`（V6 对比真实底稿 V3）、`task.download` 与 `task.continue` 重放逐字节不变；新发 B04.3 复核成功且版本/定稿不变；快照在隔离目录由真实 B04.2 HTTP 服务成功回退。 | **PASS** |
| **2C. 原 WAL 未合并提交迁移** | 用真实 B04.2 建 schema 6 合成旧站并启用 `wal_autocheckpoint=0`，以独立只读事务钉住 checkpoint 窗口后提交 V6 与带唯一标记的 `task.note`。升级前实测 `-wal` 大小 `160,712` B，字节级证明唯一标记在主文件 `site.sqlite` 中不存在（`markerInMainFile=false`）且仅存在于活跃 `-wal`（`markerInWalFile=true`）。新版 `pnpm start` 升级至 schema 7 WAL 后，`VACUUM INTO` 生成的 `before-b043-*.sqlite` 完整捕获该未合并提交（字节与表哈希双核实），且隔离回退至 B04.2 HTTP 服务可读回 V6 与该条资料。 | **PASS** |
| **2D. 双进程竞争首启（共 12 轮）** | 父版 schema 7 DELETE 跑 6 轮、B04.2 schema 6 DELETE 跑 6 轮（每类 3 轮无门控同步栅栏 + 3 轮 80ms `BEGIN IMMEDIATE` 门控强竞争）。12/12 轮两端独立 PID 均以 `wal` / schema `7` / `synchronous=2` / `foreign_keys=1` 成功监听并通过 HTTP 原键重放；**每轮严格仅生成 1 份快照**（`before-wal-*` 或 `before-b043-*`）、0 份 `.partial`、0 死锁、0 损坏，且 12 份快照全部通过对应旧版代码独立恢复校验。 | **PASS (12/12)** |
| **2E. 全量历代升级链回归** | `GIT_DIR=.../git-mirror.git node --test tests/b02-upgrade.ts tests/b03-upgrade.ts tests/b041-upgrade.ts tests/b042-upgrade.ts tests/b043-upgrade.ts tests/wal-legacy-upgrade.ts tests/wal.test.ts`（覆盖 schema 1/2/3/4/5/6/7） | **PASS (21/21)** |

### 3. 异常预检拒绝、失败保护与静默建库/降级防护（PASS，42/42）

- **脚本与日志**：`scripts/03-preflight-and-faults.mjs`、`logs/03-preflight.log`、`logs/03-preflight.json`（退出码 `0`，42 项断言全通过）。
- **验证覆盖清单**：
  - **缺库/空目录/损坏**：缺失 `site.sqlite`、缺失 `site.id`、空目录、不存在目录、0 字节 `site.sqlite`、损坏乱码 `site.sqlite` —— `openSite` 与真实 `node src/server.ts` 均明确拒绝（退出码 `1`），零静默建库、零快照、原文件字节不变。
  - **身份与结构异常**：`site.id` 错配、空 `site.id`、`site` 表多行、缺少 `identities` 表、缺少角色、非法摘要格式、多余未知角色、`user_version=0/8`、schema 1 含业务表、缺 `reviews` 表、悬空外键 —— 均在转换前拒绝，原库字节不变、零快照。
  - **权限与链接保护**：目录只读 `0o500`（DELETE 与 WAL 双测）、`site.sqlite` 只读 `0o400`（DELETE 与 WAL 双测）、`-wal`/`-shm`/`-journal` 只读 `0o400`、主库与 `-wal`/`-shm` 硬链接（`nlink>1`）、目录（无尾斜杠）/`site.sqlite`/`site.id`/`-wal`/`-shm`/`-journal` 符号链接 —— 均明确拒绝，不降级为只读或 DELETE，不写入符号链接悬空目标。
  - **外部长锁竞争超时**：独立只读连接持有 `BEGIN; SELECT * FROM receipts;` 时启动 `openSite`，经 **5,056 ms** 报 `database is locked`，期间零快照、原 DELETE 库字节完全不变；释放锁后重试正常生成唯一 `before-wal-*.sqlite` 并切至 WAL。
  - **升级中途 DDL 冲突失败**：分别在 **schema 6 DELETE** 与 **schema 6 WAL** 站点注入 `CREATE INDEX review_history ON tasks(title)`，触发 `index review_history already exists`；失败后两者的表结构 DDL、`user_version=6` 与全部表行哈希 100% 保留，且真实 B04.2 代码可直接重开并重放原请求；删除冲突索引后重试均成功升至 schema 7 WAL。（注：schema 6 DELETE 路径因 `enableWal` 先于 `upgrade`，失败后原库处于 schema 6 WAL、且已留下 1 份 DELETE 快照，与 `README.md` 第 3 条说明一致。）
  - **快照不完整与 WAL 切换拒绝（语句级故障注入模拟）**：(a) `VACUUM INTO ?` 失效（空文件）；(b) `VACUUM INTO ?` 产出缺行但 schema 合法的副本（验证行级 `fingerprint` 捕获并抛 `Incomplete backup`）；(c) `PRAGMA journal_mode=WAL` 被拒绝返回 `delete`（抛 `WAL unavailable`）。三者均 fail-closed、绝不发布坏 `.partial` 为 `before-*.sqlite`、绝不降级启动、原 DELETE 库逐字节无损、撤除故障后重试成功切至 WAL。
  - **生产环境护栏**：`NODE_ENV=production` 明确拒绝启动（`Development identities disabled`）。

### 4. WAL 并发读写、强杀保前笔与优雅停服排空（核心通过 + 1 项停服 keep-alive 实测发现）

- **脚本与日志**：`scripts/04-concurrency-kill-shutdown.mjs`（`logs/04-runtime.log`、`logs/04-runtime.json`，退出码 `0`）、首次失败现场保留于 `logs/04-runtime-first-fail-keepalive-drain.log`、仓库恢复回归 `tests/b043-recovery.test.ts`（`logs/04d-b043-recovery.log`，**10/10 PASS**）。

| 子项 | 实测观测数据 | 结果 |
|---|---|---|
| **4A. 长读事务 vs 并发写** | 独立只读连接持有 `BEGIN` 快照事务（`versions=3, reviews=0`）期间，另一端经真实 HTTP 提交 `task.review` 与 `task.append` 均返回 `200 OK`（两笔合计 **4 ms**，无锁阻塞）；长读事务内仍见 `3/0`，新只读连接与 HTTP 立即可见 `4/1`，长读 `COMMIT` 后可见 `4/1`。 | **PASS** |
| **4B. 活跃 WAL 强杀保前笔** | 第 1 笔整稿复核提交进入活跃 WAL（`-wal` 61,832 B）；第 2 笔选句复核在事务内已写入 `reviews+1` 与 `messages+2`、在写 `receipts` 前触发 `SIGKILL` 强杀，强杀后 `-wal` 仍为 61,832 B。冷启真实 `pnpm start` 恢复后：`wal` / `ok` / fk `0`，第 1 笔完好无损，第 2 笔零半写；原键重放第 2 笔安全补成（`replayed=false`），二次冷开三端（HTTP/CLI/stdio MCP）重放两笔均一致。 | **PASS** |
| **4C-(a). 空 TCP 预连接 `SIGTERM`** | 同时建立 3 条 `bytesRead === 0` 空 TCP 连接后发 `SIGTERM`：连接立即销毁，服务在 **5 ms** 内退出（`code=0, signal=null`），库完整可冷开。 | **PASS** |
| **4C-(b). 空闲 HTTP keep-alive `SIGTERM`** | 2 条 TCP 连接分别完成 `GET /api/v1/health` 与 `POST /api/v1/task.read`（均 `200 OK`，`Connection: keep-alive`，`bytesRead > 0`）后保持空闲，发 `SIGTERM`：连接立即关闭，服务在 **4 ms** 内退出（`code=0, signal=null`）。 | **PASS** |
| **4C-(c1). 在途写请求（`Expect: 100-continue` + `Connection: close`）** | 与空 TCP + 空闲 keep-alive 同时并发；服务端返回 `100 Continue` 后收到 `SIGTERM`，立即清理空 TCP 与空闲 keep-alive 并保持存活等待在途写（250 ms 验证未早退）；补发正文后返回 `200 OK` JSON，于补发后 **23 ms**（总 **277 ms**）关库退出 `code=0`；冷开核实复核记录与唯一回执完整落盘。 | **PASS** |
| **4C-(c2/c3). 在途写请求（标准 HTTP/1.1 `Connection: keep-alive`）** | **实测缺陷发现**：当在途 `Expect: 100-continue` 写请求使用默认 HTTP/1.1 `Connection: keep-alive` 时，服务端在 `SIGTERM` 后仍正常完成写入返回 `200 OK` 且数据/回执完整落盘，但响应头仍为 `Connection: keep-alive` + `Keep-Alive: timeout=5`，导致服务端在返回 `200 OK` 后额外滞留 **6,021 ms**（总 6,232 ms）才关库退出 `code=0`；若客户端在 `SIGTERM` 后继续复用该 keep-alive 连接发第 2 笔请求（实测 +400 ms 发 `GET /api/v1/health`），服务端仍返回 `HTTP/1.1 200 OK` 并重置超时。 | **FINDING (Medium / 非数据损坏)** |

---

## Code Review（按 `code-review` 技能分轴独立报告）

审查基线：`b295e7f2bd1062c0ea70a55df5b40713c59bdd61..2a256e1760c9abe80fab19e6372631c710c1886b`（`src/site.ts`、`src/storage.ts`、`src/schema.ts`、`src/server.ts`、`README.md`）。

### Standards

1. **[判断项 / 运维资源卫生]** `src/storage.ts:55-68`（`snapshot()`）：当 `VACUUM INTO ?` 失败或 `inspect`/`fingerprint` 抛 `Incomplete backup` 时，已创建的私有临时文件 `before-*.sqlite.partial` 未在 `catch` 中清理，会残留在站点目录。虽不会被重命名为正式快照且 `README.md` 已提醒勿用 `.partial` 恢复，但多次失败可能积累无用 `.partial` 文件。
2. **[判断项 / 健壮性]** `src/storage.ts:106-111`（`openExisting()`）：使用 `lstatSync(dir).isDirectory()` 拒绝符号链接目录，但未先去除尾部路径分隔符；若 `BC_DATA` 末尾带有 `/`（如 `$TMPDIR/symlink-dir/`），POSIX `lstat` 会自动跟随符号链接导致校验被绕过（已通过 `03-preflight-and-faults.mjs` 实测确认 `observation_symlink_dir_trailing_slash accepted=true`）。
3. **[判断项 / 代码异味 · 轻度重复逻辑]** `src/storage.ts:15-19` 与 `src/storage.ts:137-138`：`durable(db)` 已经校验 `foreign_keys === 1`，`openExisting()` 末尾在 `upgrade()` 之后再次检查 `foreign_keys !== 1` 属于有意防御性断言（防 `upgrade()` 的 `rebuild` 路径未恢复外键），建议保留，不构成违规。
4. **Standards 轴结论**：未发现违反项目硬性编码规范的问题；存在 2 项低风险健壮性/卫生改进建议（尾斜杠符号链接、`.partial` 清理）。

### Spec

1. **[中等偏差 / 优雅停服排空边界]** 对应《B04.3 独立初验》停服要求及 `src/server.ts:66-70`：
   - 代码实现：`process.on('SIGTERM', () => { if (!server.listening) return; server.close(() => site.db.close()); for (const socket of connections) if (socket.bytesRead === 0) socket.destroy() })`。
   - 偏差详情：仅在 `SIGTERM` 当刻调用一次 `server.close()`（内部触发一次 `closeIdleConnections()`）并销毁 `bytesRead === 0` 套接字，未对停服期间仍在途的 HTTP/1.1 `Connection: keep-alive` 响应附加 `Connection: close`，也未在在途响应 `finish` 后关闭新变为空闲的连接。
   - 实测影响：对 `Connection: keep-alive` 在途请求，虽然最终写入完整、库完整且 6 秒后以 `code=0` 正常退出，但：(a) 停服多阻塞 **6,021 ms**，超出一般 `<3s`/`5s` 优雅停服超时阈值，易触发外部进程管理器提前 `SIGKILL`；(b) 客户端复用该连接在 `SIGTERM` 后继续发请求仍获 `200 OK` 并可无限延后停服。Dev 自身 `tests/wal.test.ts:250` 显式写死了 `Connection: close` 与 `active.end(payload)` 因而未覆盖该真实客户端默认路径。
2. **[合规但需说明的恢复行为]** `src/storage.ts:95-96`：旧 schema 6 DELETE 升级遇 DDL 冲突失败时，`enableWal(db)` 先于 `upgrade(db)` 执行，失败后原库处于 schema 6 WAL（结构和数据完整回滚、B04.2 仍可读可重放，且已有 1 份 DELETE 快照），修复 DDL 后重试会再产生第 2 份 schema 6 快照。该行为已在 `README.md` 第 3 条明确文档化，符合失败保护要求，但运维回退应优先使用最早的 DELETE 快照。
3. **Spec 轴结论**：1 项中等偏差（`src/server.ts` 在途 keep-alive `SIGTERM` 排空滞留 6s 且未发 `Connection: close`）；核心默认 WAL、预检拒绝、失败保护、旧库升级与隔离回退均符合规格。

**双轴汇总一行**：Standards 轴 2 项低风险判断项（最重：尾斜杠符号链接目录解析）；Spec 轴 1 项中等缺陷（最重：`src/server.ts` 在途 HTTP/1.1 keep-alive 请求遭遇 `SIGTERM` 时未切 `Connection: close` 致停服滞留 6,021 ms 且后续复用请求仍被受理）。

---

## 实测、模拟与未测范围区分

- **真实执行（无模拟）**：公开 `pnpm site:init` / `pnpm start`、双路只读探测（系统 `sqlite3 3.51.0` + Node 24）、真实 `b295e7f2` 与 `ed2c703e` HTTP 服务造库/升级/隔离回退、未合并 `-wal` 字节级验证、12 轮真实多进程竞争首启、21 项历史提交升级回归、权限/硬链接/符号链接/外部真实读锁超时/DDL 冲突、长读并发写、进程 `SIGKILL` 强杀恢复与 10 项恢复回归、`SIGTERM` 空 TCP/空闲 keep-alive/在途写排空。
- **语句级故障注入模拟**：`VACUUM INTO` 空快照、`VACUUM INTO` 缺行指纹失配、`PRAGMA journal_mode=WAL` 返回拒绝（均仅替换目标 SQL 语句，其余读写与重试均走真实 SQLite）。
- **未测范围（不在任务 #3 范围或本机不可测）**：PostgreSQL 17 云标准版路径、1,000 并发持续 60 秒正式压测（由常驻 QA 独立负责）、桌面/窄屏 Chrome UI 实操、物理断电、真实磁盘坏块与网络文件系统。

---

## 清理、脱敏与零残留核验

- **临时站点与凭据清理**：已删除全部 `rev3-evidence/tmp-sites/`；`find rev3-evidence -name '*.token'` 与 `find rev3-evidence -name '*.sqlite*'` 均 **0 命中**。
- **脱敏扫描**：对 `rev3-evidence/logs/` 执行正则扫描（认证头前缀、令牌环境变量名、64 位十六进制密钥）**0 命中**；本报告与 `rev3-summary.json` 同样无任何真实凭据或敏感头输出（注：`rev3-evidence/scripts/` 保留可复跑验证脚本源码，不含任何站点令牌值）。
- **进程与源仓核验**：`ps aux` 核查 **0 残留测试进程**；`repo-rev3`（除 `dist`）、`repo-parent-b295e7f2`、`repo-b042-ed2c703e` 及源项目 `../../../..` 均保持原状未作任何产品源码改动。
