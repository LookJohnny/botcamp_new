# B04.3 第 1 轮复验 · 独立复核员 #3（r1-rev3）报告

- **裁决**：**PASS（全部实测通过，0 阻塞缺陷，0 中等缺陷）**
- **执行角色与模式**：常驻 QA 分派的第 1 轮独立复核员 #3（`r1-rev3`，Orca 托管任务 `task-redacted` / `ctx-redacted`，本成员独立执行、无派生子 Agent）
- **模型与有效推理档**：`gemini-4-neon` / `xhigh`
- **受测新冻结提交**：`ffe7a5fc396f72448320d87beb44b765c08ce346`（树 `10b19eee20d260b39cfc7387c2245332f3df9049`）
- **历史对照隔离版本（只读造库与隔离回退）**：
  - B04.3 初验版（schema 7 WAL）：`2a256e1760c9abe80fab19e6372631c710c1886b`（树 `d79598b09ba47fb837ac03d6b917d3feeb277304`）
  - B04.3 父版（schema 7 DELETE）：`b295e7f2bd1062c0ea70a55df5b40713c59bdd61`（树 `1096b3379430520d6d3ebd320cb94d71f52c16c2`）
  - B04.2 已签收版（schema 6 DELETE）：`ed2c703e0c77c6e55f036d225349065657870b11`（树 `6501d562ecc7e3be808c58cb32745ab3dc8e918d`）
- **实测环境**：macOS（Mac mini Apple Silicon `arm64`，Darwin）、Node `v24.23.0`（内置 `node:sqlite`）、`pnpm 10.34.9`、系统 `sqlite3 3.51.0`、本地回环 `127.0.0.1:0`
- **隔离副本与证据目录**：`../../b04-3-ffe7a5fc-r1-macmini/repo-r1-rev3`（已校验与 `git-mirror.git` 树完全一致，0 改动）、`../../b04-3-ffe7a5fc-r1-macmini/r1-rev3-evidence/`

---

## 一、阅读顺序、采用技能与总览

### 1.1 阅读顺序核实
按任务铁律严格先读原始需求（`AGENTS.md`、`team/QA.md`、`team/当前任务.md`、`BotCamp-施工指南.md` 第 01–04 节、`F52.md`、`S17-只复核，不改稿.md`、`验收记录.csv`、`BotCamp-施工与技能约定.md`、`QA-交验执行约定.md`、`B04.3-Dev-补齐个人版默认WAL.md`、`B04.3-Dev-退修1-授权与复核完整性.md`、`B04.3-QA-第1轮复验-ffe7a5fc.md`）、初验报告（`B04.3-QA-MacMini-初验报告-2a256e17.md`）及 `rev3-evidence/rev3-summary.json`、`rev3-report.md`、`rev4-evidence/probe3-wal-storage-server.json`，完成全部独立代码审查、测试设计与动态实测之后，**最后**才对照 Dev 交接 `B04.3-第1轮退修-Dev冻结交接-ffe7a5f.md`。

### 1.2 实际采用技能及产出
- **`code-review`**：针对 `2a256e17..ffe7a5fc` 中 `src/server.ts`、`src/storage.ts`、`README.md` 及配套测试改动，因本成员约束为不派生子 Agent，在同一成员内严格分离 **Standards** 与 **Spec** 两轴独立记录（不合并、不重排），详见第五节。
- **`diagnosing-bugs`**：
  1. 先在父版 `repo-parent-2a256e17` 上运行同一套独立 raw TCP HTTP/1.1 `Connection: keep-alive` 复现脚本，确证探针可稳定抓出红灯（`SIGTERM` 滞留 `6,114 ms` 且第 2 笔写返回 `200 OK`；`SIGINT` 被信号直接终止 `code=null/sig=SIGINT`，丢弃在途写并残留 `-wal`），并在 `SPEC-C7`、`REV3-O2`、`REV3-O1` 中均对照父版红灯与新版绿灯；
  2. 对 `src/server.ts` 新增的 `headersSent=true` 分支构造 15 MB 背压对抗探针，实测发现 `bytesRead` 停在 `1.9–2.6 MB` 后，按假设→单变量隔离探针验证，确证该截断源于 Node 24 原生 `http.Server.prototype.close()` 内部调用 `closeIdleConnections()` 的已知行为（纯 `createServer` 不含 `server.ts` 逻辑亦同），避免误报产品回归。

### 1.3 分项裁决总览

| 验证模块 | 关键结论 | 退出码 / 通过数 | 裁决 |
|---|---|---|---|
| **0. 基线树核对与类型/构建** | 4 份隔离副本 100% 匹配对应冻结提交；`pnpm check`、`pnpm build`（511 ms）通过（清理阶段已移除临时 `dist/` 使副本 0 差异） | `0` / `0` | **PASS** |
| **1. 专项复验 `BUG-B043-WAL-01`** | 父版 `2a256e17` 稳定复现红灯；新版 `ffe7a5fc` 在直连 `node src/server.ts` 及真实 `pnpm start`（进程组与直发 PID）下，对 `SIGTERM` 与 `SIGINT` 均 16–22 ms 正常退出 `code=0`、在途保活 `task.review` 返回 `200 OK` + `Connection: close`、停服后同连接管线/复用第 2 笔与新 TCP 连接均被拒且 0 库残留、冷开 HTTP/CLI/MCP 三端重放 100% 一致；空 TCP/半发头/4 类空闲保活/`Connection: close` 双信号/早到信号（含 `convert()` 持锁期）零挂死 | `0`（全项通过） | **FIXED / PASS** |
| **2. 初验存储/预检观察项复核** | **`SPEC-C7`**（扩展忙码）、**`REV3-O2`**（失败 `.partial` 清理）、**`REV3-O1`**（尾斜杠符号链接 `BC_DATA`）**3 项全部已修并通过**；DDL 升级失败模式态与 `site.id` 硬链接**保留未改**（有明确设计边界/文档说明，回滚与恢复安全） | `0`（全项通过） | **PASS** |
| **3A. 默认 WAL（常规 + 特殊路径）** | 真实 `pnpm site:init` + `pnpm start`（零手动设 WAL、零 `immutable=1`），`site-std` 与 `site #1? 中文` 六时点双路只读核查通过，`wal / schema=7 / synchronous=2 / foreign_keys=1 / integrity=ok / fk=0`，健康重开 0 快照、`data_version` 不变 | `0`（2/2 路径） | **PASS** |
| **3B. 三类真实旧库升级/回退 + 活跃 WAL** | B04.2 schema 6 DELETE（1 快照、零扩权、隔离 HTTP 读写回退）、父版 schema 7 DELETE（1 快照、16 表哈希守恒、三端重放、隔离 HTTP 读写回退）、初验版 `2a256e17` schema 7 WAL（0 额外快照、`data_version` 不变、三端重放）、3.52 MB 未合并活跃 WAL（`VACUUM INTO` 完整捕获并隔离回退 B04.2） | `0`（4/4 场景） | **PASS** |
| **3C. 12 轮双进程竞争首启** | 6 轮 schema 7 DELETE + 6 轮 schema 6 DELETE（每类 3 轮无门控栅栏 + 3 轮 80 ms `BEGIN IMMEDIATE` 门控）：每轮严格 1 份可恢复快照、0 `.partial`、0 死锁、双 PID HTTP 重放一致 | `0`（12/12 轮） | **PASS** |
| **3D–3E. 全量预检/故障保护、长读并发、活跃 WAL `SIGKILL` 与仓库回归套件** | 独立预检/故障矩阵 28/28 组（45+ 断言）通过；长读快照隔离并发写 4 ms 通过；活跃 WAL 61,832 B `SIGKILL` 保前笔且次笔 0 半写、冷开三端重放通过；仓库 `tests/wal.test.ts` + `wal-shutdown.test.ts` + `b043-recovery.test.ts` **34/34**、历代升级链 + `b043-read-lock.test.ts` **9/9** 全部通过 | `0`（独立全过 + 43/43 仓库套件） | **PASS** |

---

## 二、专项复验 `BUG-B043-WAL-01` 实测详情

脚本：`scripts/01-wal01-keepalive-shutdown.mjs`；日志：`logs/01-wal01-shutdown.log`、`logs/01-wal01-shutdown.json`（退出码 `0`）。

### 2.1 父版 `2a256e17` 红灯对照（证明复现脚本当场可抓红）

| 信号 | 退出码 / 信号 | 耗时 | 响应 `200 OK` 次数 | 首响 `Connection` 头 | 停服后第 2 笔写是否落库 | 退出后 `-wal` 残留 |
|---|---|---:|---:|---|---|---|
| `SIGTERM` | `0 / null` | **6,114 ms** | **2**（含第 2 笔！） | **`keep-alive`** | **是（`true`）** | 否 |
| `SIGINT` | **`null / SIGINT`** | 82 ms | **0**（在途写丢失） | `null` | 否 | **是（`true`）** |

### 2.2 新冻结版 `ffe7a5fc` 保活在途写入对称实测（`SIGTERM` vs `SIGINT`）

每组同时开启 3 条 raw TCP 连接：`u0`（空预连接作停服栅栏）、`s1`（`Expect: 100-continue` + `Connection: keep-alive` 选句 `task.review`）、`s2`（无 `Expect: 100-continue` 的慢发半包正文 + `Connection: keep-alive` 整稿 `task.review`）。发信号并等待 `u0` 关闭确认进入 `shutdown()` 后，立刻执行三项拒绝探针：（a1）在 `s1` 补发正文并紧接管线化发送第 2 笔 `task.review`；（a2）在 `s2` 补发剩余正文并在收到首包响应后尝试复发第 2 笔 `task.review`；（b）新建 TCP 连接发 `task.review`。

| 入口与信号方式 | 退出码 / 信号 | 栅栏 / 总退出耗时 | `s1` 状态 / 头 / 管线次笔 | `s2` 状态 / 头 / 复用次笔 | 新建 TCP 探针 | 停服后库残留 / 退出后 `-wal` | 冷开三端（HTTP/CLI/MCP）同键重放 |
|---|---|---:|---|---|---|---|---|
| 直连 `node src/server.ts` · **`SIGTERM`** | `0 / null` | `1 ms / 16 ms` | `200` / `close` / 0 响应 | `200` / `close` / `ECONNRESET` (0 响应) | `ECONNREFUSED` | `0` / 无 | **PASS**（双键 `replayed=true`，`reviewId`/`receiptId` 逐字一致，列表共 2 条） |
| 直连 `node src/server.ts` · **`SIGINT`** | `0 / null` | `1 ms / 16 ms` | `200` / `close` / 0 响应 | `200` / `close` / 0 响应 | `ECONNREFUSED` | `0` / 无 | **PASS**（同上） |
| 真实 `pnpm start`（进程组）· **`SIGTERM`** | `0 / null` | `0 ms / 20 ms` | `200` / `close` / 0 响应 | `200` / `close` / 0 响应 | `ECONNREFUSED` | `0` / 无 | **PASS**（同上） |
| 真实 `pnpm start`（直发 PID）· **`SIGTERM`** | `0 / null` | `1 ms / 20 ms` | `200` / `close` / 0 响应 | `200` / `close` / 0 响应 | `ECONNREFUSED` | `0` / 无 | **PASS**（同上） |
| 真实 `pnpm start`（进程组）· **`SIGINT`** | `0 / null` | `1 ms / 22 ms` | `200` / `close` / 0 响应 | `200` / `close` / 0 响应 | `ECONNREFUSED` | `0` / 无 | **PASS**（同上） |
| 真实 `pnpm start`（直发 PID）· **`SIGINT`** | `0 / null` | `1 ms / 20 ms` | `200` / `close` / 0 响应 | `200` / `close` / 0 响应 | `ECONNREFUSED` | `0` / 无 | **PASS**（同上） |

### 2.3 空连接、空闲保活、`Connection: close` 与早到信号（`SIGTERM` 与 `SIGINT` 对称）

| 场景 | `SIGTERM` 结果（码 / 信号 / 耗时） | `SIGINT` 结果（码 / 信号 / 耗时） | 说明 |
|---|---|---|---|
| 3 条空 TCP 预连接（`bytesRead===0`） | `0 / null / 5 ms` | `0 / null / 5 ms` | 立即销毁，无挂死 |
| 半发 HTTP 请求头（未发送 `\r\n\r\n`） | `0 / null / 5 ms` | `0 / null / 5 ms` | 对比初验 `probe3` 滞留 `2,503 ms`，现已立即释放 |
| 4 类空闲 `keep-alive`（同步 `200 health`、异步 `200 POST`、同步 `404`、同步 `403`） | `0 / null / 5 ms` | `0 / null / 5 ms` | 均立即关闭退出，无滞留 |
| `Connection: close` 在途 `task.review` + 连发两次信号（间隔 15 ms） | `0 / null / 136 ms`（含 100 ms 窗口，`200 OK`） | `0 / null / 129 ms`（含 100 ms 窗口，`200 OK`） | 幂等排空，写入持久 |
| 早到信号（监听前 `0/5/15/30/60 ms` 发信号，共 10 次） | 5/5 立即退出（`0–2 ms`，0 挂死） | 5/5 立即退出（`0–1 ms`，0 挂死） | 库保持 `wal / ok / fk=0` |
| 早到信号（在 DELETE 库 `convert()` 真正持锁阻塞 300 ms 期间发信号） | `null / SIGTERM / 12 ms`（0 挂死） | `null / SIGINT / 10 ms`（0 挂死） | 原 DELETE 库逐字节不变、0 快照、0 `.partial` |

---

## 三、初验存储/预检观察项逐项复核（明确区分已修 vs 保留未改）

脚本：`scripts/02-storage-preflight-observations.mjs`；日志：`logs/02-observations-preflight.log`、`logs/02-observations-preflight.json`（退出码 `0`）。

| 编号与项目 | 处置状态 | 实测证据与对比 |
|---|---|---|
| **`SPEC-C7` 扩展忙码（`src/storage.ts:98-102`）** | **已修复（FIXED / PASS）** | 代码已改为 `(error.errcode & 0xff) === SQLITE_BUSY` 并加类型守卫。实测 `5`（`SQLITE_BUSY`）、`261`（`SQLITE_BUSY_RECOVERY`）、`517`（`SQLITE_BUSY_SNAPSHOT` 连掷 3 次）、`773`（`SQLITE_BUSY_TIMEOUT` 连掷 2 次）均正确重试并转入 WAL（严格 1 快照、0 `.partial`）；持续 `517` 在 `5,000 ms` 到期时安全抛出、0 快照且原库字节不变；非忙码 `266`（`SQLITE_IOERR_READ`）、`6`（`SQLITE_LOCKED`）、`262`（`SQLITE_LOCKED_SHAREDCACHE`）均在 `0 ms` 仅 1 次尝试后立即传播；真实外部读锁竞争实测 `errcode=5`（`database is locked`）于 `5,013 ms` 拒绝，释放后重试正常切至 WAL。 |
| **`REV3-O2` 失败临时快照 `.partial` 清理（`src/storage.ts:74-77`）** | **已修复（FIXED / PASS）** | 父版 `2a256e17` 在 `snapshot()` 失败后遗留 `1` 份 `.partial`；新版 `ffe7a5fc` 在 3 种失败点（`VACUUM` SQL 溢出错误、空文件致 `inspect()` 报 `no such table: site`、删行篡改致 `fingerprint` 报 `Incomplete backup`）均自动清理自身 `.partial`（**0 残留**），且完好保留目录下既有的无关 `before-wal-preexisting-keep.sqlite.partial`，原 DELETE 库逐字节不变，撤除故障重试成功。 |
| **`REV3-O1` 尾斜杠符号链接 `BC_DATA`（`src/storage.ts:119`）** | **已修复（FIXED / PASS）** | 父版 `2a256e17` 接受带尾斜杠符号链接目录 `symlink-dir/`；新版改用 `lstatSync(dirname(join(dir, 'site.sqlite'))).isDirectory()`，对 `openSite` 与 `openExisting` 实测 5 种路径（无斜杠、`/`、`///`、`/.`、`/./`）**100% 拒绝**（`Missing site database`，0 快照，原库不变），同时正常接受真实目录带尾斜杠 `real-dir/`。 |
| **DDL 升级失败前模式状态（`src/storage.ts:105-108`）** | **保留未改（符合设计文档，回滚安全）** | 在真实 B04.2 schema 6 DELETE 与 schema 6 WAL 两类库上注入 `CREATE INDEX review_history ON tasks(title)`：升级失败抛出 `index review_history already exists`，**全部 DDL 与 15 张表 `rowid` 哈希 100% 回滚守恒**、`user_version=6`、`integrity=ok`、`fk=0`。因 `enableWal` 仍在 `upgrade` 前执行（与 `README.md` 第 3 条一致），DELETE 库失败后活库变为 schema 6 WAL，但首份 `before-b043-*.sqlite`（DELETE 模式、schema 6）及失败活库均可在真实 B04.2 中正常打开与重放；删除冲突索引重试均成功升至 schema 7 WAL（产生第 2 份有效快照，0 `.partial`）。 |
| **`site.id` 硬链接（`probe3` 附带观察，`src/storage.ts:121`）** | **保留未改（低风险已知行为）** | `site.id` 符号链接已明确拒绝（`Missing site database`）；`site.id` 硬链接因文件只读不写，未检查 `nlink !== 1`，实测仍为 `ACCEPTED`（Dev 交接已明示保持不变）。 |

---

## 四、默认 WAL、三类真实旧库升级/回退、双进程竞争与恢复全量重跑

### 4.1 真实 `pnpm site:init` 与 `pnpm start` 默认建站与冷开（PASS）
脚本：`scripts/03-default-wal-and-legacy-upgrades.mjs`；日志：`logs/03-default-wal-and-legacy.log`、`logs/03-default-wal-and-legacy.json`（退出码 `0`）。全程零手动设置 WAL，零使用 `immutable=1`。常规路径 `site-std` 与特殊字符路径 `site #1? 中文` 实测结果完全一致：

| 阶段 | 检查前 `-wal` / `-shm` | 系统 `sqlite3 -readonly` | 独立 Node 24 `readOnly` | `before-*` 快照 / `.partial` |
|---|---|---|---|---:|
| `after_site_init` | 无 / 无 | 退出码 `14`（WAL 无伴随文件时已知行为） | `wal / schema=1 / ok / fk=0` | `0 / 0` |
| `first_start_running` | `226,632 B / 32,768 B` | 退出码 `0`：`wal \| 7 \| ok` | `wal / schema=7 / ok / fk=0` | `0 / 0` |
| `after_writes_running`（HTTP/CLI 写入+选句/整稿复核） | `708,672 B / 32,768 B` | 退出码 `0`：`wal \| 7 \| ok` | `wal / schema=7 / ok / fk=0` | `0 / 0` |
| `after_first_stop`（`SIGTERM`） | 无 / 无 | 退出码 `14` | `wal / schema=7 / ok / fk=0` | `0 / 0` |
| `cold_reopen_running`（`pnpm start` + HTTP/CLI/MCP 三端核对） | `0 B / 32,768 B` | 退出码 `0`：`wal \| 7 \| ok` | `wal / schema=7 / ok / fk=0` | `0 / 0` |
| `after_second_stop`（`SIGTERM`） | 无 / 无 | 退出码 `14` | `wal / schema=7 / ok / fk=0` | `0 / 0` |

- 服务连接实查：`journal_mode=wal`、`synchronous=2`（FULL）、`foreign_keys=1`、`user_version=7`；健康重开前后独立只读连接观测 `PRAGMA data_version` 严格不变（`true`），0 额外快照。

### 4.2 三类真实旧库升级/回退 + 未合并活跃 WAL（>100 KB）迁移（PASS，4/4）

| 场景 | 升级前实查 | 升级/冷开后实查 | 快照与 `.partial` | 核心守恒与隔离回退验证 | 结果 |
|---|---|---|---|---|---|
| **1. 真实 B04.2（`repo-b042-ed2c703e`）schema 6 DELETE** | `delete / schema=6 / ok / fk=0`（V1..V6、定稿 V3、对比/下载、`read`/`compare`/`download` 旧授权） | `wal / schema=7 / ok / fk=0` | 严格 `1` 份 `before-b043-*` / `0` `.partial` | 原 15 表 `rowid`+SHA-256 全守恒；旧授权调 `task.review` 均返回 `403 forbidden`（零扩权）；对比/下载/续写重放不变；新发复核不增版不定稿漂移；隔离复制快照用 `repo-b042-ed2c703e` 真实 HTTP 读写正常 | **PASS** |
| **2. 真实父版（`repo-schema7-del-b295e7f2`）schema 7 DELETE** | `delete / schema=7 / ok / fk=0`（本人+受托复核、4 类复核授权与回执） | `wal / schema=7 / ok / fk=0` | 严格 `1` 份 `before-wal-*` / `0` `.partial`（再冷开 0 新增） | 全部 16 表 `rowid`+SHA-256 全守恒；HTTP/CLI/MCP 三端重放及 `review.read` 一致；隔离复制快照用 `repo-schema7-del-b295e7f2` 真实 HTTP 读写正常 | **PASS** |
| **3. 真实 B04.3 初验版（`repo-parent-2a256e17`）schema 7 WAL** | `wal / schema=7 / ok / fk=0`（V1..V3、定稿 V3、本人+受托复核及授权） | `wal / schema=7 / ok / fk=0` | **`0` 额外快照** / `0` `.partial` | `openSite` 前后 `PRAGMA data_version` 不变（零写）；全部 16 表 `rowid`+SHA-256 全守恒；HTTP/CLI/MCP 三端重放及 `review.read` 原样保留 | **PASS** |
| **4. 未合并活跃 WAL（`3,518,512 B` > 100 KB）迁移** | 真实 B04.2 schema 6 挂读事务钉住 checkpoint，唯一标记不在主库（`false`）仅在 `-wal`（`true`） | `wal / schema=7 / ok / fk=0` | 严格 `1` 份 `before-b043-*` / `0` `.partial` | `VACUUM INTO` 快照完整捕获唯一标记且表哈希 100% 吻合；活库升级保留全部 20 版与标记资料；隔离复制快照回退 `repo-b042-ed2c703e` 真实 HTTP 可读回 V20 与标记资料 | **PASS** |

### 4.3 12 轮双进程竞争首启、预检/故障保护、长读并发、活跃 WAL `SIGKILL` 与仓库回归套件（PASS）

- **12 轮双进程竞争首启**（`scripts/04-races-concurrency-sigkill.mjs`，`logs/04-races-concurrency-sigkill.log`、`logs/04-races-concurrency-sigkill.json`，退出码 `0`）：
  - 6 轮 schema 7 DELETE（3 轮并发栅栏 + 3 轮 80 ms `BEGIN IMMEDIATE` 门控）+ 6 轮 schema 6 DELETE（同上），全部 **12/12 PASS**；每轮双 PID 均成功启动并通过 HTTP 重放校验，严格生成 **1 份**可由对应旧版代码恢复的快照，0 `.partial`、0 死锁、全表哈希无损。
- **全量预检与故障保护矩阵**（`logs/02-observations-preflight.json`，**28/28 组 PASS**）：覆盖缺库、缺 `site.id`、空目录、不存在目录、0 字节库、损坏乱码库（`openSite` + 真实 `node src/server.ts` 退出码 `1`，零静默建库）、11 类 SQL 身份/表结构/外键破坏、`site.id` 错配/置空、只读目录/主库/伴随文件（DELETE 与 WAL 双测）、主库与伴随文件硬链接与符号链接（不写悬空目标）、WAL 切换拒绝（不降级启动）、`NODE_ENV=production` 护栏。
- **长读事务 vs 并发 HTTP 写**：独立只读事务持 `BEGIN` 快照（`versions=3, reviews=0`）期间，真实 HTTP 提交 `task.review` 与 `task.append` 共耗时 **`4 ms`** 即 `200 OK`；长读事务内仍见 `3/0`，新只读连接即见 `4/1`，长读 `COMMIT` 后见 `4/1`。
- **活跃 WAL `SIGKILL` 保前笔**：第 1 笔整稿复核提交留在活跃 `-wal`（`61,832 B`），第 2 笔选句复核在事务内已写入 `reviews=2, messages=6` 于写 `receipts` 前触发 `SIGKILL`（`-wal` 仍 `61,832 B`）。冷启真实 `pnpm start` 恢复后 `wal / schema=7 / ok / fk=0`，第 1 笔完整保留，第 2 笔 0 半写；原键重试第 2 笔成功补成（`replayed=false`），二次冷开三端（HTTP/CLI/MCP）重放两笔均一致。
- **仓库定向与历代升级回归套件**：
  - `node --test tests/wal.test.ts tests/wal-shutdown.test.ts tests/b043-recovery.test.ts`（`logs/05-repo-wal-and-recovery.log`）：退出码 `0`，**34/34 PASS**；
  - `GIT_DIR=.../git-mirror.git node --test tests/b02-upgrade.ts tests/b03-upgrade.ts tests/b041-upgrade.ts tests/b042-upgrade.ts tests/b043-upgrade.ts tests/wal-legacy-upgrade.ts tests/b043-read-lock.test.ts`（`logs/06-legacy-upgrade-chain.log`）：退出码 `0`，**9/9 PASS**（含 `b043-read-lock` 实测写锁持留期间只读 `review.read` 4 ms 返回且快照期间撤权立即失效）。

---

## 五、Code Review（按 `code-review` 技能分轴独立报告）

审查基线：`2a256e1760c9abe80fab19e6372631c710c1886b..ffe7a5fc396f72448320d87beb44b765c08ce346`（范围：`src/server.ts`、`src/storage.ts`、`README.md` 及 `tests/wal*.ts`）。

### Standards

1. **[判断项 / 可能的 Speculative Generality / 边界可维护性]** `src/server.ts:87`（`else response.once('finish', () => socket.end())`）：当前所有路由（`api.ts:send`、`health`、静态资源、`403`/`404`）均以单次同步 `writeHead + end` 完成响应，不存在流式分块发送；且在实测 Node 24 下，一旦 `res.end()` 返回，即使客户端背压暂停，`server.close()` 内部调用的 `closeIdleConnections()` 也会直接回收连接。若未来引入流式响应且客户端不发 FIN，单靠 `socket.end()` 存在半关闭滞留可能。当前路径下无功能风险，仅作低风险判断项记录。
2. **[判断项 / 一致性]** `src/storage.ts:121`：`site.id` 校验了 `!lstatSync(marker).isFile()`（防符号链接），未像主库和伴随文件一样检查 `nlink !== 1`（因 `site.id` 只读不写，不会误改他站文件，属合理取舍）。
3. **Standards 轴结论**：**0 项硬违规**，2 项低风险判断项（最重：`src/server.ts:87` 在潜在未来流式响应下的半关闭收尾分支）。

### Spec

1. **`BUG-B043-WAL-01`（`src/server.ts:16-20, 65-91`）**：已按退修要求对称监听 `SIGTERM` 与 `SIGINT`；停服后立即关闭监听、对既有在途连接注入 `Connection: close`、销毁空闲/预连接/半发请求头套接字，并在 `!server.listening` 时以 `503 unavailable` + `Connection: close` 拒绝管线化后续请求，完整保留已受理事务并及时关闭 SQLite（实测 16–22 ms）。**符合规格**。
2. **存储与预检加固（`src/storage.ts:63-77, 98-102, 118-120`）**：扩展忙码 `(errcode & 0xff) === 5`、失败快照仅删自身 `.partial`、`dirname(join(dir, 'site.sqlite'))` 拒绝带尾斜杠/末尾点号的符号链接目录，以及 `README.md` 同步更新均**符合规格**。
3. **Spec 轴结论**：**0 项缺失、0 项范围蔓延、0 项实现错误**。

**双轴汇总一行**：Standards 轴 0 项硬违规、2 项低风险判断项（最重：`src/server.ts:87` 流式假设下的 `socket.end()`）；Spec 轴 0 项缺陷。

---

## 六、事后对照 Dev 冻结交接差异说明

全部实测完成后，对照 `../../../dev/B043-r1-c8a33c30/B04.3-第1轮退修-Dev冻结交接-ffe7a5f.md`：
- **结论一致**：Dev 交接中关于 `WAL-01`、`SPEC-C7`、`REV3-O2`、`REV3-O1` 的修复声明，以及对 `site.id` 硬链接与 DDL 升级失败模式态保留未改的说明，均与本轮独立实测结果 100% 吻合，未发现夸大或失实陈述。
- **本轮补充覆盖**：除覆盖 Dev 既有测试点外，本轮独立补证了真实 `pnpm start` 进程组与直发 PID 双路径信号排空、无 `Expect: 100-continue` 的慢发半包正文在途写入、`convert()` 真正持锁期早到信号、初验版 `2a256e17` schema 7 WAL 零快照健康冷开、3.52 MB 未合并活跃 WAL 迁移与 12 轮双进程首启竞争，全部通过。

---

## 七、实测、模拟与未测范围区分

- **真实执行（无模拟）**：公开 `pnpm site:init` / `pnpm start`、双路只读探测（`sqlite3 3.51.0` + Node 24）、raw TCP HTTP/1.1 保活 `SIGTERM`/`SIGINT` 排空与冷开三端重放、3 类真实旧版隔离副本建库/升级/隔离 HTTP 读写回退、3.52 MB 未合并活跃 WAL 迁移、12 轮真实多进程首启竞争、全量预检/权限/链接/真实读锁超时/DDL 冲突、长读并发写、活跃 WAL `SIGKILL` 强杀恢复与 43 项仓库套件。
- **语句级故障注入模拟**：`convert()` 扩展忙码 `261/517/773/266/6/262`、`snapshot()` 3 类失败（SQL 溢出、空文件、篡改行指纹失配）与 `PRAGMA journal_mode=WAL` 拒绝（仅替换目标语句，读写、清理与重试均走真实 SQLite）。
- **未测范围（不在本成员分工或本机不可测）**：PostgreSQL 17 云标准版、1,000 并发持续 60 秒正式压测（由常驻 QA 负责）、桌面/窄屏 Chrome UI 与真机触控、S17-01/F52-01/02/03 业务语义专项（由其他独立复核员负责）、物理断电与磁盘介质故障。

---

## 八、清理、脱敏与零改动核验

- **临时站点与文件清理**：全部临时站点目录已删除；`r1-rev3-evidence/` 下剩余 `*.token` 文件数 **`0`**、`*.sqlite*` 文件数 **`0`**。
- **进程核查**：残留测试/服务进程数 **`0`**。
- **源目录与隔离副本零改动**：`../../../..` `HEAD=ffe7a5fc396f72448320d87beb44b765c08ce346`、`TREE=10b19eee20d260b39cfc7387c2245332f3df9049` 未作任何修改；全部 4 份隔离副本（`repo-r1-rev3` 已清临时 `dist/`、`repo-parent-2a256e17`、`repo-schema7-del-b295e7f2`、`repo-b042-ed2c703e`）与 `git-mirror.git` 归档逐文件 `diff -rq`（除 `node_modules`）均 **0 差异**；初验目录 `../../b04-3-2a256e17-macmini/` 全程严格只读。
- **脱敏扫描**：对整个 `r1-rev3-evidence/`（含脚本、日志、本报告与 JSON 摘要）执行认证头前缀与令牌环境变量名正则扫描，命中数 **`0`**。
