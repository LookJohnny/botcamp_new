# B04.3 第 2/2 轮最终独立复验报告 · 复核员 #3（r2-rev3）

- **结论**：**PASS（全部实测项通过，0 缺陷，0 阻塞）**
- **验证范围**：默认 WAL 建站与冷开、保活 HTTP/1.1 `SIGTERM`/`SIGINT` 优雅排空、三类真实旧库升级与隔离回退、>100KB 未合并活跃 WAL 迁移、12 轮双进程首启竞争、全量预检与存储保护、长读并发写、活跃 WAL `SIGKILL` 崩溃恢复，以及仓库内置 WAL/恢复/历代升级测试套件。
- **冻结提交**：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`
- **冻结树哈希**：`e42064823bed7320c9fa00ab7105dd4b01d44757`
- **隔离测试副本**：`../../b04-3-4a2460d3-r2-macmini/repo-r2-rev3`（与镜像 96/96 文件字节一致）
- **历史只读副本（均已核对 0 改动）**：
  - `repo-parent-ffe7a5fc`（`ffe7a5fc396f72448320d87beb44b765c08ce346`，树 `10b19eee20d260b39cfc7387c2245332f3df9049`，93/93 文件一致）
  - `repo-init-2a256e17`（`2a256e1760c9abe80fab19e6372631c710c1886b`，树 `d79598b09ba47fb837ac03d6b917d3feeb277304`，87/87 文件一致）
  - `repo-schema7-del-b295e7f2`（`b295e7f2bd1062c0ea70a55df5b40713c59bdd61`，树 `1096b3379430520d6d3ebd320cb94d71f52c16c2`，82/82 文件一致）
  - `repo-b042-ed2c703e`（`ed2c703e0c77c6e55f036d225349065657870b11`，树 `6501d562ecc7e3be808c58cb32745ab3dc8e918d`，71/71 文件一致）
- **实测环境**：macOS (Mac mini)、Node `v24.23.0`、pnpm `10.34.9`、系统 `sqlite3 3.51.0`（均经 `source $BOTCAMP_ENV` 加载）
- **复核员执行配置**：独立托管 Worker（模型 `gemini-4-neon`，推理档 `xhigh`），未修改源目录及任何隔离副本产品代码，未使用 `immutable=1`，默认建站与旧 DELETE 升级路径均未手动预设 WAL。

---

## 一、技能执行记录（`code-review` 与 `diagnosing-bugs`）

### 1.1 `code-review` 双轴独立审查（范围：`b295e7f..4a2460d`，聚焦 `src/storage.ts`、`src/server.ts`、`src/site.ts`、`src/schema.ts`、`src/api.ts`）

> 说明：因派工单禁止再派子 Agent，本轮按 `code-review` 技能规则在本地严格分轴执行并独立列报，不合并、不跨轴重排结论。

#### Standards
- **核对基线**：`AGENTS.md`、`tsconfig.json`（`strict`、`noUncheckedIndexedAccess`、`erasableSyntaxOnly`，已通过 `pnpm check` 零错误验证）、`README.md`（仅监听 `127.0.0.1`、`NODE_ENV=production` 拒绝启动、不记录令牌凭据）以及 Fowler 代码异味基线。
- **文档规范硬违规**：**0 项**。
- **Fowler 基线异味观察（仅判断参考，非阻塞）**：
  1. *Possible Primitive Obsession*（`src/storage.ts` L13-L25、L97-L102）：`synchronous !== 2`、`foreign_keys !== 1`、`busy_timeout=200` 与 `(error.errcode & 0xff) === SQLITE_BUSY` 直接使用 SQLite 数值字面量；上下文语义清晰、代码极简，可接受。
  2. *Possible Long Function*（`src/storage.ts` L115-L160）：`openExisting` 集中了文件系统 `lstat`/权限预检、只读结构核查、DELETE→WAL 转换与 schema 升级；作为单一受保护入口保持防绕过内聚性，合理。
- **Standards 小结**：0 项硬违规，2 项轻微非阻塞异味观察（最重为常量与启动函数宽度）。

#### Spec
- **核对基线**：`README.md`（「个人版 SQLite WAL 与安全恢复」「依据、权限与退路」）及 `r2-rev3-spec.md`。
- **缺失需求**：**0 项**。
- **范围蔓延 / 越界行为**：**0 项**。
- **实现偏差**：**0 项**。
  - `initSite` / `openExisting` 默认启用 WAL 并强制校验 `synchronous=2`、`foreign_keys=1`、`user_version=7`；健康重开不触发快照且不改写库（`data_version` 不变）。
  - `src/server.ts` 使用 `connections: Map<Socket, ServerResponse | undefined>` 追踪每个套接字最后一个已受理响应：停服时立即销毁空闲/预连接/半发头套接字，对在途保活响应设置 `Connection: close`（已发头则于 `finish` 后 `socket.end()`），并对停服后流水线/复用新请求返回 `503` + `Connection: close` 且禁止新写。
  - `src/storage.ts` 修复了尾斜杠目录符号链接（`lstatSync(dirname(path))`）、扩展忙码低字节掩码重试（`errcode & 0xff === 5`）及 `.partial` 失败清理。
- **Spec 小结**：0 项缺失、0 项越界、0 项实现偏差。

### 1.2 `diagnosing-bugs` 实证诊断记录

1. **监听前早到信号竞态排查（Phase 1-2 验证排除假阳性）**：
   - 审查 `src/server.ts` 发现 `shutdown()` 首行检查 `if (!server.listening) return`，而 `server.listen(port, '127.0.0.1')` 返回瞬间 `server.listening` 同步值为 `false`。
   - 为验证是否存在“信号已注册但 `server.listening` 仍为 `false` 导致吞掉信号挂起”的缺陷，在 Node 24.23.0 构造确定性反馈探针与 `--import` 钩子脚本（`scripts/02b-early-signal-and-double-signal.mjs`），在 `process.on('SIGTERM'/'SIGINT', shutdown)` 注册瞬间同步触发 `process.kill(process.pid, sig)`（日志证实触发时 `listeningSync: false`）。
   - 实测证实：因 `server.listen` 固定绑定 IP 字面量 `'127.0.0.1'`（不经异步 DNS），Node 24 在 `nextTick` 阶段即完成绑定并将 `server.listening` 置 `true`，先于 libuv 轮询分发 POSIX 信号；因此 `SIGTERM`/`SIGINT` 均正常触发 `server.close(() => site.db.close())` 并以退出码 `0` 在 `<100ms` 内退出，确认**无挂起缺陷**。
2. **保活停服流水线测试 `ECONNRESET` 定位**：
   - 首跑 `02-keepalive-shutdown-drain.mjs` 时客户端套接字抛出未捕获 `ECONNRESET`。定位原因为：向在途保活连接追加发送第二笔流水线写入 `late-pipelined` 后，服务端按 `Connection: close` 关闭连接时内核接收缓冲区仍有未读的后续请求字节，触发标准 TCP RST，而 Node `events.once(sock, 'close')` 会在 `'error'` 事件时拒绝 Promise。
   - 修正测试脚本为直接监听 `sock.once('close')` 并显式记录 `sockErrors`，既消除了测试脚本异常，又从 TCP 层佐证服务端拒绝读取停服后的后续流水线请求。

---

## 二、全量独立实测结果汇总

### 2.1 仓库内置 WAL / 停服 / 恢复 / 读锁 / 历代升级测试

执行目录：`repo-r2-rev3`；历史升级测试显式传入 `GIT_DIR=../../b04-3-4a2460d3-r2-macmini/git-mirror.git`；日志见 `logs/repo-tests.log`。

| 套件 | 命令 | 结果 | 用时 |
| --- | --- | --- | --- |
| TypeScript 类型检查 | `pnpm check` | **PASS**（0 错误） | — |
| WAL / 停服 / 崩溃恢复 / 读锁 | `node --test tests/wal.test.ts tests/wal-shutdown.test.ts tests/b043-recovery.test.ts tests/b043-read-lock.test.ts` | **PASS（36/36）** | 6.68s |
| 历代真实旧库升级（B01→B04.3） | `GIT_DIR=git-mirror.git node --test tests/wal-legacy-upgrade.ts tests/b043-upgrade.ts tests/b042-upgrade.ts tests/b041-upgrade.ts tests/b03-upgrade.ts tests/b02-upgrade.ts` | **PASS（7/7）** | 1.38s |

---

### 2.2 第 1 项：默认公开建站与冷开 WAL（`scripts/01-default-wal-init-and-reopen.mjs`）

日志：`logs/01-default-wal.json`。全程通过真实 `pnpm site:init` 与 `pnpm start` 执行，覆盖常规路径与特殊字符路径，零手动 WAL 预设，零 `immutable=1`。

| 路径场景 | `pnpm site:init` 后（Node `readOnly` / `sqlite3 -readonly`） | 首次 `pnpm start` 运行中 | 服务连接 PRAGMA（`openSite`） | 健康冷开 `data_version` | 额外 `before-*` 快照 | 三端冷重放（HTTP/CLI/MCP） | 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 常规路径 `site-normal` | `wal` / `v1` / `ok` / `fk=0`（两者均 exit 0） | `wal` / `v7` / `ok` / `fk=0`（两者均 exit 0） | `wal`、`synchronous=2`、`foreign_keys=1`、`v7`、`ok`、`fk=0` | `2 → 2 → 2`（不变） | `0` | 一致 | **PASS** |
| 特殊路径 `site #1? 中文` | `wal` / `v1` / `ok` / `fk=0`（两者均 exit 0） | `wal` / `v7` / `ok` / `fk=0`（两者均 exit 0） | `wal`、`synchronous=2`、`foreign_keys=1`、`v7`、`ok`、`fk=0` | `2 → 2 → 2`（不变） | `0` | 一致 | **PASS** |

---

### 2.3 第 2 项：保活 HTTP/1.1 `SIGTERM` 与 `SIGINT` 优雅排空（`scripts/02-keepalive-shutdown-drain.mjs`、`scripts/02b-early-signal-and-double-signal.mjs`）

日志：`logs/02-shutdown-drain.json`、`logs/02b-early-double-signal.json`。

#### A. 在途保活排空矩阵（含空 TCP、空闲 keep-alive、半发头、同连接流水线/复用、新连接拒绝与冷开三端重放）

| 启动入口 | 信号 | 退出码/信号 | 排空耗时 | 边缘套接字释放（空TCP/空闲KA/半发头） | 两路在途响应 | 同连接流水线/复用与新连接新写 | 延迟写残留 | 冷开 HTTP/CLI/MCP 原键重放 | 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `node src/server.ts` | `SIGTERM` | `0 / null` | 12 ms | 1 ms 全关闭（0 字节） | 均 `200 OK` + `Connection: close` | 均被拒绝（新连接 `ECONNREFUSED`） | `0` | 三端 `receiptId`/`reviewId` 全一致 | **PASS** |
| `node src/server.ts` | `SIGINT` | `0 / null` | 12 ms | 0 ms 全关闭（0 字节） | 均 `200 OK` + `Connection: close` | 均被拒绝（新连接 `ECONNREFUSED`） | `0` | 三端 `receiptId`/`reviewId` 全一致 | **PASS** |
| `pnpm start` | `SIGTERM` | `0 / null` | 16 ms | 1 ms 全关闭（0 字节） | 均 `200 OK` + `Connection: close` | 均被拒绝（新连接 `ECONNREFUSED`） | `0` | 三端 `receiptId`/`reviewId` 全一致 | **PASS** |
| `pnpm start` | `SIGINT` | `0 / null` | 16 ms | 1 ms 全关闭（0 字节） | 均 `200 OK` + `Connection: close` | 均被拒绝（新连接 `ECONNREFUSED`） | `0` | 三端 `receiptId`/`reviewId` 全一致 | **PASS** |

#### B. 监听前早到信号与连续双信号验证

- **时序扫描（`node src/server.ts` & `pnpm start`，`SIGTERM`/`SIGINT`，0/15/45 ms 及 `pnpm` 80/160/240 ms 窗口，共 18 组）**：0 超时挂起、0 孤儿 `src/server.ts` 进程、数据库全部保持健康 WAL（`integrity_check=ok`、`foreign_key_check=0`）。
- **确定性监听前钩子（`nextTick` 早到 + 注册处理函数瞬间 `listeningSync=false` 同步发信号，共 4 组 `SIGTERM`/`SIGINT`）**：全部正常触发优雅关闭并退出 `0 / null`（耗时 93–98 ms），库完整无损。
- **排空期双信号幂等（`SIGTERM` 后 10 ms 追加 `SIGINT`）**：在途请求正常完成 `200 OK` + `Connection: close`，退出码 `0 / null`（32 ms），无二次关闭异常。

---

### 2.4 第 3 项：真实旧库升级、>100KB 活跃 WAL 迁移、12 轮双进程竞争与隔离回退（`scripts/03-legacy-upgrades-races-rollback.mjs`）

日志：`logs/03-legacy-upgrades-races.json`。

| 子项 | 源版本与模式 | 升级/重开结果 | 快照与 `.partial` | 隔离回退验证 | 结论 |
| --- | --- | --- | --- | --- | --- |
| 3a. 真实 B04.2 升级与回退 | `ed2c703e`（schema 6 DELETE，真实 HTTP 造数） | 升级至 schema 7 WAL；原 V6/对比/读历史三端重放一致；新 B04.3 复核写入与重放成功；旧版拒开新版库 | 唯一 `before-b043-*.sqlite`（1 份）、0 `.partial` | 独立目录仅用快照+原身份启动真实 `ed2c703e` HTTP 服务：读、重放与**新 HTTP 写 V7 及冷重开**全部成功 | **PASS** |
| 3b. 真实 schema 7 DELETE 转换与回退 | `b295e7f2`（schema 7 DELETE，真实 HTTP 写入 2 笔复核） | 转换至 schema 7 WAL；HTTP/CLI/MCP 三端原键重放与 `review.read` 一致；账本全表哈希一致 | 唯一 `before-wal-*.sqlite`（1 份）、0 `.partial` | 独立目录启动真实 `b295e7f2` HTTP 服务：原复核重放与**新 HTTP 写笔记**均成功 | **PASS** |
| 3c. 真实旧 WAL 重开（`2a256e17` & `ffe7a5fc`） | 两个真实旧版各自建站并写入后停服（schema 7 WAL） | `4a2460d3` 重开均保持 schema 7 WAL；`data_version` 均 `2 → 2` 不变；三端原键重放一致 | 均为 **0 份**额外快照、0 `.partial` | 无需回退（健康免迁移） | **PASS** |
| 3d. >100KB 未合并活跃 WAL 升级与回退 | 真实 `ed2c703e` schema 6 造库并模拟既有活跃未合并 WAL（40 笔大笔记+V6，`-wal` 实测 **2,678,032 字节 ≈ 2.55 MB**） | 在活跃读锁阻止 checkpoint 状态下由 `4a2460d3` 升至 schema 7 WAL，全表哈希 100% 一致 | 唯一一致快照 `before-b043-*.sqlite`（483,328 字节，含全部 WAL 已提交记录）、0 `.partial` | 仅复制快照与原身份（不带 `-wal`/`-shm`）由真实 `ed2c703e` HTTP 服务读取全部 40 笔大笔记+V6 并完成新写 | **PASS** |
| 3e. 12 轮双进程首次启动竞争 | 6 轮真实 `b295e7f2`（schema 7 DELETE）+ 6 轮真实 `ed2c703e`（schema 6 DELETE），各含 3 轮纯并发 + 3 轮门控高冲突 | 12/12 轮双进程均成功监听（`wal`、`v7`、`sync=2`、`fk=1`），0 死锁，双服务端均可重放原业务 | 12/12 轮**严格 1 份**对应前缀快照（`before-wal-*` / `before-b043-*`）、**0 `.partial`** | 12/12 轮快照均经对应旧版程序独立恢复验证通过 | **PASS** |

---

### 2.5 第 4 项：预检、存储保护、长读并发写与崩溃恢复（`scripts/04-preflight-protection-recovery.mjs`）

日志：`logs/04-preflight-recovery.json`。

| 子项 | 覆盖范围与实测指标 | 结论 |
| --- | --- | --- |
| 4a. 扩展忙码重试与错误透传 | `5`、`261`、`517`、`773` 全部成功重试转为 WAL 并生成 1 份有效快照；`266`（`SQLITE_IOERR_READ`）原样透传异常、0 快照、原 DELETE 库无损 | **PASS** |
| 4b. 失败 `.partial` 清理 | 写入期失败（`integer overflow`）与校验期空文件失败（`no such table`）均精准删除自身 `.partial`，完整保留无关历史 `.partial`，随后重试一次通过 | **PASS** |
| 4c. 符号链接与存储保护 | 目录符号链接 `""` / `"/"` / `"//"` / `"/."` 全部拒绝（`Missing site database`），真实目录尾斜杠 `"/"` 放行；主库硬链接、主库文件符号链接、sidecar 符号链接及只读 `-wal`/`-shm` 均拒绝 | **PASS** |
| 4d. DDL 冲突回滚与恢复 | schema 6 DELETE 与 schema 6 WAL 两种起点注入同名索引 `review_history` 冲突：升级报错 `/already exists/` 后 DDL 与数据精确回滚至 schema 6，快照可被 B04.2 读取；清除冲突索引后干净恢复至 schema 7 WAL | **PASS** |
| 4e. 全量预检矩阵（16 项） | 持读锁竞争与释放后转换、目录 `0500`、库文件 `0400`、`site.id` 错配、缺 `site.id`、`NODE_ENV=production`、0 字节空库、缺库不自动建库、`user_version=8/0/伪装v1`、缺 `reviews` 表、缺 `sessions.actor`、悬空外键、坏身份摘要、缺身份行——16/16 均失败保护且原库字节 0 变更、0 快照 | **PASS** |
| 4f. 长读事务并发写 | 固定只读事务期间双进程经 HTTP/CLI/MCP 并发写入 4 笔（150 ms 完成，活跃 `-wal` 达 251,352 字节），长读保持旧快照隔离，`COMMIT` 后立见新提交；独立 `BEGIN IMMEDIATE` 持写锁期间 `review.read` 耗时仅 **2 ms**（不阻塞） | **PASS** |
| 4g. 活跃 WAL `SIGKILL` 崩溃恢复 | 对端提交第 1 笔复核并固定读快照保持活跃 WAL；第 2 笔复核事务中途 `SIGKILL` 后 `-wal` 残留 **74,192 字节**；冷审确认第 1 笔完整保留、未提交第 2 笔 0 残留；冷启重试第 2 笔并在二次冷启后经 HTTP/CLI/MCP 三端重放两笔全部一致 | **PASS** |

---

## 三、清理、脱敏与零改动核查

- **临时文件清理**：`r2-rev3-evidence/` 下 `*.token`、`*.sqlite`、`*.sqlite-wal`、`*.sqlite-shm`、`*.partial` 命中 **0**；`/tmp` 与 `/var/folders` 下 `qa-r2rev3-*` 残留目录 **0**。
- **进程核查**：与 `repo-r2-rev3`、`r2-rev3-evidence`、`03-race-child`、`qa-r2rev3-` 相关的残留进程 **0**。
- **脱敏扫描**：`logs/`、`r2-rev3-report.md`、`r2-rev3-summary.json` 中凭据头前缀与令牌环境变量名均 **0 命中**；整个 `r2-rev3-evidence/` 目录中真实 64 位十六进制开发令牌 **0 命中**。
- **源目录与隔离副本零改动**：
  - 源目录 `../../../..`：`git status --porcelain=v1` 摘要前后均为 `0d482890b72aa8e382000c9d8e5881b7151c55ef3e526a3965016b6c6f079c57`，`git diff` 摘要前后均为 `68a507bc54f2479705cb2fda53d38ef6715c9278adf75c18964ac0e80be6d0c2`（**0 改动**）。
  - 全部 5 个隔离副本（`repo-r2-rev3`、`repo-parent-ffe7a5fc`、`repo-init-2a256e17`、`repo-schema7-del-b295e7f2`、`repo-b042-ed2c703e`）与 `git-mirror.git` 对应提交逐文件字节比对均为 `extra: 0, missing: 0, changed: 0`（**0 改动**）。

## 四、交付物清单

- `r2-rev3-evidence/r2-rev3-report.md`
- `r2-rev3-evidence/r2-rev3-summary.json`
- `r2-rev3-evidence/scripts/`：
  - `01-default-wal-init-and-reopen.mjs`
  - `02-keepalive-shutdown-drain.mjs`
  - `02b-early-signal-and-double-signal.mjs`
  - `03-race-child.mjs`
  - `03-legacy-upgrades-races-rollback.mjs`
  - `04-preflight-protection-recovery.mjs`
- `r2-rev3-evidence/logs/`：
  - `repo-tests.log`
  - `01-default-wal.json`
  - `02-shutdown-drain.json`
  - `02b-early-double-signal.json`
  - `03-legacy-upgrades-races.json`
  - `04-preflight-recovery.json`
