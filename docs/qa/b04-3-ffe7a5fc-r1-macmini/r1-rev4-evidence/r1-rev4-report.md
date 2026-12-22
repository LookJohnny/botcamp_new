# BotCamp B04.3 第 1 轮独立复验 · 复核员 #4 报告（r1-rev4：双轴全量 code-review + 独立对抗边界审计）

## 1. 审查元数据、总体裁决与治理核验

| 项目 | 实测记录 |
| --- | --- |
| 复核任务 | B04.3 第 1 轮复验 · 独立复核员 #4（`r1-rev4`：双轴全量 `code-review` + 升级版动态对抗边界审计） |
| 独立裁决 | **FAIL（2 项高危阻断缺陷仍未彻底闭环：`BUG-B043-F52-01` 28 组自然混合问改绕过静默写新版、`BUG-B043-F52-02` 5 类/11 组自然复核触发产品误判与 `tests/b043-audit.ts` 退出码 1 崩溃；`BUG-B043-S17-01`、`BUG-B043-F52-03`、`BUG-B043-WAL-01` 与 `SPEC-C8` 均已验证闭环）** |
| 新冻结提交与树 | `ffe7a5fc396f72448320d87beb44b765c08ce346`（树 `10b19eee20d260b39cfc7387c2245332f3df9049`） |
| 第 1 轮退修基线（父提交） | `2a256e1760c9abe80fab19e6372631c710c1886b`（退修差量 `2a256e17..ffe7a5fc`：17 文件，`+1273 / -102`） |
| B04.2 已签收基线 | `ed2c703e0c77c6e55f036d225349065657870b11`（整卡累计差量 `ed2c703e..ffe7a5fc`：43 文件，`+4460 / -149`） |
| 隔离副本 / 只读镜像 | `../../b04-3-ffe7a5fc-r1-macmini/repo-r1-rev4`（0 处产品源码改动）<br>`../../b04-3-ffe7a5fc-r1-macmini/git-mirror.git` |
| 专属证据目录 | `../../b04-3-ffe7a5fc-r1-macmini/r1-rev4-evidence/`（`scripts/`、`logs/`、`r1-rev4-report.md`、`r1-rev4-summary.json`） |
| 实际并行模式 | **托管主复核员 #4 + 2 名只读 `research` 子代理严格按 `code-review` 技能并行拆分 Standards / Spec 双轴（非原生 Swarm，已如实标注）** |
| 实际生效模型与档位 | 主复核员 #4：`antigravity / gemini-4-neon / xhigh`（会话 `orca_session_id:ref-redacted`，`task-redacted` / `ctx-redacted`）<br>子代理 A（Standards 轴）：`ref-redacted`（`Model: "inherit"` -> `gemini-4-neon / xhigh`，只读）<br>子代理 B（Spec 与安全对抗轴）：`ref-redacted`（`Model: "inherit"` -> `gemini-4-neon / xhigh`，只读） |
| 子代理释放证明 | 2 名子代理交付完整报告后均已通过 `manage_subagents(kill_all)` 终止释放，`manage_subagents(list)` 实核活跃子代理数 **`0`** |
| 必读依据与独立顺序 | 先读 `code-review/SKILL.md`、`diagnosing-bugs/SKILL.md`、`AGENTS.md`、`team/QA.md`、`team/当前任务.md`、`F52.md`、`S17-只复核，不改稿.md`、`验收记录.csv`（161–169 行）、`BotCamp首版支持能力与特性详情.md:83`、`BotCamp-施工指南.md`（§02–03）、`BotCamp-施工与技能约定.md`、`B04.3-Dev-退修1-授权与复核完整性.md`、`B04.3-QA-第1轮复验-ffe7a5fc.md`、`B04.3-Dev-补齐个人版默认WAL.md`、初验报告与 `rev4-report.md`；**全部静态审查与动态对抗实测定稿后，最后才只读对照 Dev 交接 `B04.3-第1轮退修-Dev冻结交接-ffe7a5f.md` 与 `双轴复核.md`** |
| 实际采用技能 | 1) **`code-review`**：锁定 `2a256e17..ffe7a5fc` 与 `ed2c703e..ffe7a5fc` 双基线差量，导出完整补丁，派发 2 名全新上下文只读 `research` 子代理独立分审 Standards 与 Spec 双轴，**严格分列、不合并条目、不跨轴重排**。<br>2) **`diagnosing-bugs`**：按 Phase 1–2 构造 5 组确定性、自清理、可置红动态验证与升级版对抗脚本，实测闭环原缺陷、证实新绕过与审计崩溃，并实证证伪 Standards N1 挂起假设。 |

> **双轴独立声明（遵循 `code-review` 技能）**：下文 `## Standards` 与 `## Spec` 独立呈现，**不合并发现、不跨轴重排、不设跨轴唯一最严重项**；第 4 节单列初验 5 缺陷 + 8 观察项闭环对照表；第 5 节单列动态对抗探针与最小复现；第 6 节为事后对照 Dev 交接差异说明。

---

## Standards

*独立 Standards 轴审查（由只读子代理 `ref-redacted` 对照 `AGENTS.md`、`README.md`、`tsconfig.json`、`package.json`、`BotCamp-施工指南.md` §02–03、`BotCamp-施工与技能约定.md` 与 Fowler《Refactoring》ch.3 异味基线完成；覆盖 `2a256e17..ffe7a5fc` 与 `ed2c703e..ffe7a5fc` 全量差量；跳过 `tsc --noEmit` 已覆盖项，不含产品需求裁决）。*

### (a) 文档化规范硬性违规（Documented Standard Hard Violations）

**0 项硬性规范违规。**

已逐文件核实 `ed2c703e..ffe7a5fc`（含本次退修 `ffe7a5fc`）符合项目文档化工程标准：
- **单事务原子性与无事务内外部 I/O**（`BotCamp-施工指南.md` §03 数据和并发 #1–2）：`src/review.ts:201-243` 在单一 `BEGIN IMMEDIATE` 事务中依次写 `messages`（×2）、`reviews` 与末位 `receipts`；`src/schema.ts:238-303` 用 `BEGIN IMMEDIATE`/`ROLLBACK` 保护迁移并在 `COMMIT` 前执行 `checkSchema` 与 `PRAGMA foreign_key_check`。
- **参数化 SQL 与防注入**（`BotCamp-施工指南.md` §03）：运行时值全部使用参数绑定；唯一动态 SQL 标识符为经双引号转义的 `sqlite_schema` 表名（`src/storage.ts:51-53`）与编译期常量 `latest = 7`（`src/schema.ts:292`）。
- **日志与诊断脱敏白名单**（`BotCamp-施工指南.md` §03 前端、质量和运维）：`packages/`、`src/`、`web/` 未新增任何 `console.*` 输出；`src/server.ts:61` `BC_TRACE=1` 仅输出 `{ correlation, stage, elapsedMs, category }`；`tests/b043-audit.ts:274-277` 对敏感字段哈希且异常仅输出行号。
- **SQLite WAL 持久性与只读预检**（`BotCamp-施工指南.md` §02–03 #6、`README.md`）：`initSite` 默认启用 WAL + `synchronous=FULL` + `foreign_keys=ON`；`openExisting` 校验目录（新增 `dirname(path)` 覆盖尾斜杠/末尾点符号链接，`src/storage.ts:119`）、主库、伴随文件类型与硬链接，并以 `?mode=rw` 打开杜绝静默建空库。注：`README.md:45` 明确文档化「日志模式切换独立于结构升级，升级失败会回滚结构和数据，原库可能已是 WAL」，按规则覆盖基线异味判定。
- **严格契约与薄入口**（`BotCamp-施工指南.md` §02）：`packages/contracts/index.ts` 全量采用 `z.strictObject`；`src/api.ts`、`src/cli.ts`、`src/mcp.ts` 保持薄传输封装。

### (b) 判断性工程风险与代码异味（Judgement Calls — 4 项新增 + 12 项存量/部分解决）

#### 本轮 `2a256e17..ffe7a5fc` 新增（4 项）

1. **N1. `src/server.ts:74-88` — 后置 `'request'` 监听注册顺序脆弱性与 `shutdown()` 半关闭 `socket.end()`** *(生命周期 / 并发健壮性)*
   - `createServer(handler)` 将主业务处理器注册为监听 #1，而连接跟踪 `server.on('request', ...)` 在行 74 注册为监听 #2。对于同步响应路径（`GET /api/v1/health`、`GET /`、`403`、`404` 及 `src/api.ts:18-21` 提前返回 `401`/`400`），`response.end()` 先于监听 #2 执行（注：实测 Node 24 下 `'finish'` 为异步触发，未造成 `verify-05` 挂起，见第 5 节，但代码未改用 `prependListener` 且未检查 `response.writableFinished || response.destroyed`，属于脆弱生命周期假设）。
   - 行 87 在 `headersSent` 分支调用 `socket.end()`（TCP 半关闭），若对端拒发 FIN 会等待直至超时。
2. **N2. `src/service.ts:266-272` — 仅按 `issue.path` 收窄 `ZodError` 将非法类型/超长载荷误归为 `422 reselect`** *(类型收窄 / 错误分类)*
   - `badSelection` 仅判定 `paths.includes('scope.excerpt') && paths.every(...)`，未检查 `issue.code` 或字符串类型，实测 `{ scope: { ..., excerpt: 123 } }` 与 `excerpt: 'a'.repeat(8001)` 均返回 `422 reselect` 而非 `400 invalid`。
3. **N3. `web/SelectionReply.tsx:104-131, 157, 209, 224, 245` — `useEffect` 依赖抖动、未捕获 `await digest()` 与 `denied()` 来源不一致** *(React 生命周期与异常处理)*
   - 将 `busy, retry, active` 放入 `touchSelection` / `selectionchange` 所在 `useEffect` 依赖数组，每次状态变化都会卸载并重建长按计时器与全局监听（改用 ref 可避免抖动）。
   - 行 209 `await digest(revision.body)` 处于 `try { ... } finally { ... }` 中缺少 `catch` 保护。
   - `web/Workspace.tsx:153, 233` 新增 `denied('open')` 保护非复核 403 不清空私聊草稿，但 `web/SelectionReply.tsx:157, 224, 245` 在 `task.read`/`task.revise` 遇 403 仍调用默认 `denied()`（即 `'review'`）。
4. **N4. `src/storage.ts:74-77` — `catch` 块中未包裹 `rmSync(temp)` 可能掩盖原始快照异常** *(异常隔离)*
   - 若 `rmSync` 因 `EACCES`/`EROFS` 抛错会覆盖原 `VACUUM INTO` 或校验失败异常，应加 `try { rmSync(...) } catch {}`。

#### 存量项 `ed2c703e..2a256e17` 演进跟踪（12 项，对应初验 Standards #1–#12）

| 初验编号 | 原问题描述 | `ffe7a5fc` 状态 | 当前定位与详情 |
| :---: | --- | --- | --- |
| #1 | 只读 `review.read` 占全局 `BEGIN IMMEDIATE` 写锁 + 同快照重复重检与 `live` 块重复 *(Duplicated Code)* | **部分解决（R1）** | `src/service.ts:238-248` 已改为 `PRAGMA data_version` 乐观 `BEGIN` + 外部提交回退写锁；但 `src/review.ts:194-200` 与 `207-215` 仍重复 `if (d.grantId) { const live = access(...); }`，且单次 `readReview` 同快照内仍调 2 次 `access()`（8 资料时约 45 条 SQL，叠加 `web/Review.tsx:76, 110` 两次请求约 90 条）。 |
| #2 | `selectionchange` 无视 `busy` 调 `reset()` + `SelectionReply` 职责耦合 *(Divergent Change)* | **部分解决（R2）** | 选区清态缺陷已改由 `invalidate()` 修复；`web/SelectionReply.tsx` 增至 304 行，**Divergent Change** 仍在，且新增 N3 依赖抖动。 |
| #3 | `convert()` 严格 `errcode === 5` 漏扩展忙码 + 未收窄 `as` 断言 | **部分解决（R3）** | `src/storage.ts:12, 99-103` 已改用 `SQLITE_BUSY = 5`、`instanceof Error` 收窄与 `(errcode & 0xff) === 5`；行 131 仍留 `as NodeJS.ErrnoException`，行 97 `busy_timeout=200` 未恢复为 `5000`，行 121 `site.id` 未查 `nlink !== 1`。 |
| #4 | `snapshot()` 遗留 `.partial` + 两次全库 `JSON.stringify` `fingerprint()` | **部分解决（R4）** | 行 74-77 已补 `.partial` 清理（见 N4）；行 48-58 全库两次扫描仍在。 |
| #5 | `convert()` 职责与名称分裂（WAL 切换 + `upgrade()` 双入口）*(Mysterious Name / Divergent Change)* | **未改（R5）** | `src/storage.ts:86-113, 151` 结构不变。 |
| #6 | 缺 `SIGINT` + 启动前 `SIGTERM` 被 `!server.listening` 丢弃 | **部分解决（R6）** | 已接入 `SIGINT` 与保活排空；行 82 `if (!server.listening) return` 在监听就绪前到达信号时仍静默忽略。 |
| #7 | `src/history.ts:41-51` `.map()` 内 N+1 `db.prepare()` + `!` 非空断言链 | **未改（R7）** | 文件未改动。 |
| #8 | `web/Review.tsx` 未保护 `digest()`、effect 缺依赖、3 串行请求、`ReviewHistory` 闭包与 `busy` 漏复位 | **未改（R8）** | 文件未改动。 |
| #9 | `web/Workspace.tsx` 重叠 `refresh()` 未串行化、`organize()` 两次请求间未复检 `generation`、`earlier()` 闭包 | **未改（R9）** | 相关函数未改动。 |
| #10 | 意图/核对正则在多文件间重复且漂移 *(Duplicated Code / Shotgun Surgery)* | **未改且恶化（R10）** | 扩展至 4 处文件：`packages/contracts/review.ts:6-26, 54`、`src/review.ts:112-125`、`src/revision.ts:116-123`、`tests/b043-audit.ts:18-52`。`src/review.ts:123` 与 `b043-audit.ts:39` 漏 `材料`（`contracts/review.ts:54` 与 `src/review.ts:116` 含 `材料`）；`src/revision.ts:118` 未透传 `d.excerpt` 给 `replacementCommand(value)` 且重复 `shortcut` 正则；`src/review.ts` 与 `tests/b043-audit.ts` 因去标点/去前缀/引号锚定顺序不一致在多类合法问题上直接冲突崩溃。 |
| #11 | 前端 9 处重复 `unauthenticated` / `forbidden` 分发 *(Duplicated Code)* | **未改（R11）** | 仍散落于 `Review.tsx`、`SelectionReply.tsx`、`Workspace.tsx` 共 9 处，直接诱发 N3 `denied()` 不一致。 |
| #12 | `src/review.ts` 未收窄 `JSON.parse(String(...))` *(Primitive Obsession / Data Clumps)* | **未改且恶化（R12）** | 原 3 处 `any` 均在，行 188 新增第 4 处 `const original = JSON.parse(String(row.authority))`；`access()` 增至 6 参数且含 DB I/O 默认参数 `auth = authorize(...)`。 |

### (c) 测试独立性与 `tests/b043-audit.ts` 完整性专项审计

对 `2a256e17..ffe7a5fc` 涉及的全部 9 份新增/修改测试文件逐一核查：
1. **是否存在把产品错误输出抄成预期**：**0 处**。全部用例均为执行前手工硬编码常量预期（错误码、结论、拼接正文）。
2. **是否存在复用同源产品结论/解析函数自证**：**无直接导入复用**（`tests/b043-audit.ts` 保持 0 应用导入；`tests/b043-evidence.test.ts:6` 仅直接单测 `isReviewQuestion` 布尔值，未用于推导期望结论）。*工程提示*：`tests/b043-audit.ts:18-52` 的 `expected()` 结构与 `src/review.ts:112-125` 高度镜像（连漏掉 `材料` 也同步出现），独立性主要依赖外部预写账本 `reconcile()`；且由于正则顺序细微差异，反而在合法输入上引发 `b043-audit.ts` 崩溃（见 R10 与 Spec C2）。
3. **是否存在放宽旧断言或改动 `tests/b043-audit.ts` 掩盖问题**：**0 处**。`tests/wal.test.ts` 与 `tests/b043-browser-guards.browser.ts` 均为纯增量追加；`tests/b043-audit.ts:18-52` 实质上是**收紧**了 `expected()`（去掉旧版全可选正则，补齐异主语引号拒绝与多行切片）；`tests/b043-evidence.test.ts:108` 显式加入负向篡改校验 `assert.throws(() => reconcile(..., outcome: 'invented'))`。
4. **测试隔离与清理**：全部 9 份文件使用独立临时目录、随机端口与 `t.after`/`AsyncDisposableStack` 清理。仅一处轻微健壮性提示：`tests/wal-shutdown.test.ts:98-99` 的 `finally` 仅发 `SIGTERM` 后无超时 `await exit`，若未来回归导致 `SIGTERM` 挂起可能卡住清理。

**Standards 轴单行总结**：**0 项文档化规范硬性违规，16 项判断性工程风险/代码异味（4 项本轮新增、12 项存量/部分解决，其中 2 项恶化）；轴内最严重项为 R10（`packages/contracts/review.ts`、`src/review.ts:112-125`、`src/revision.ts:118`、`tests/b043-audit.ts:18-52` 正则规则跨 4 文件扩散漂移，致 `src/revision.ts` 漏传 `focus` 且产品与核账器在多类有效问句上分歧崩溃）**。

---

## Spec

*独立 Spec 与安全对抗轴审查（由只读子代理 `ref-redacted` 严格对照 `team/当前任务.md`、`F52.md`、`S17-只复核，不改稿.md`、`验收记录.csv`、`BotCamp首版支持能力与特性详情.md:83`、`BotCamp-施工指南.md` §02–03、退修与复验工单及初验报告完成；审查全程未读 Dev 交接文档，不含代码风格评判）。*

### (a) 需求缺失或部分实现（Missing or Partial Requirements）

- **A1（部分实现：F52-A1, S17-A1, `BUG-B043-F52-01`）**：混合“改稿+复核”拦截仍存在大量自然中文漏网变体。
  - 需求依据：`team/当前任务.md` #1「只问意见、真假或资料与明确改稿各自独立受理，歧义先澄清」；`B04.3-Dev-退修1-授权与复核完整性.md` #2「含无标点、不同问法。前端与服务端都要识别不明确要求，提示澄清、保留输入，不能把问题写入正文或静默生成版本、成功回执……不能只过滤示例」。
  - 问题：`packages/contracts/review.ts:6-26` 仅拦住旧示例与紧邻连接词+动词形态，28 组自然中文混合变体仍绕过拦截静默改稿（详见下节 **C1**）。
- **A2（部分实现：F52-A1, F52-A2, `SPEC-A1`, `SPEC-C4`）**：前缀后无引号原句及若干自然复核问法仍有覆盖缺口。
  - 需求依据：`F52.md`「说明要查什么。引用整篇或选中一句，请主助手在你允许的范围里核实」；`team/当前任务.md` #2「另用非示例内容复验」。
  - 问题：`packages/contracts/review.ts:45` 仅在位置 0 检查 `question.startsWith(claim)`，未在剥离前缀后匹配，导致 `"请查一下，入馆需出示纸质票属实吗？"`、`"资料是否支持入馆需出示纸质票？"` 落为 `unverified` 并致 `b043-audit.ts` 崩溃（见 **C2**），`"请核实「支持定时发送周报」属实吗？"` 在未绑定 `focus` 路由提示下返回 `false`；另 `"这个功能上线了没有？"`、`"这句话有没有材料？"`、`"主助手，请问这个功能上线了吗？"`、`"这句话靠谱吗？"` 仍保守退回 `unverified`/`clarify`（无误判 `supported` 或误改稿）。
- **A3（部分实现：`SPEC-B1`）**：`web/SelectionReply.tsx` 中 `task.revise` / `reselect` 遇 `403 forbidden` 仍调用默认 `denied()`，会清空 `Workspace` 私聊未发送草稿并展示复核专用文案「权限不足，无法核实……」（仅 `Workspace.open` 改用 `denied('open')`）。

### (b) 未要求行为 / 范围蔓延（Unrequested Behavior / Scope Creep）

- **0 项未要求产品特性**（无外部模型、无 S19 审批界面、无外发连接、无无关重构）。
- **1 项温和交互/文档权衡**：无引号纯改稿正文含 `确认`/`验证`/`检查`/`字数`/`原意`/`先看`/`请查`（如 `改为请确认收货信息`、`改为自动检查字数`、`改为先看使用说明`、`改为请查看附件`、`改为保留原意`）现返回 `422 clarify`，需加完整引号（`改为「请确认收货信息」`）方可通过；`README.md:400` 仅说明「替换正文中确实有问句时」需加引号，但该策略偏保守（fail-safe，零误改）且加引号全部正常写入。

### (c) 实现错误 / 缺陷 / 漏洞（Incorrect / Buggy / Vulnerable Implementations）

#### 1. **C1【High / 阻断 — `BUG-B043-F52-01` 未彻底闭环】28 组自然中文混合“改稿+复核”指令绕过拦截并静默写入被污染新版**
- **需求依据**：`team/当前任务.md` #1、#4；`B04.3-Dev-退修1-授权与复核完整性.md` #2；`B04.3-QA-第1轮复验-ffe7a5fc.md`「无引号、无标点、改稿与核对混合、含‘先、再、顺便’等变体都不得静默改稿」。
- **代码位置**：`packages/contracts/review.ts:6-10, 14-26`、`src/revision.ts:119`、`web/SelectionReply.tsx:197`。
- **缺陷根因**：
  1. `secondRequest` 强制连接词与动作词紧邻（`(?:先|再|帮忙)?`），中间出现 **`主助手` / 逗号 / 空格 / 介词短语（`把资料...`/`从资料里...`）** 即全部失效（如 `改为周六，请主助手查上线记录`、`改为周六，另外，查资料`、`改为周六，同时 查资料`、`改为周六，先从资料里找依据`）。
  2. `checkRequest` 遗漏 `顺带`（`顺便`/`顺手` 同义词）、直接查核短语（`查资料`/`查上线记录`/`看证据`/`帮忙查阅资料`）、`结论`（`先给结论`/`并给个结论`）及独立核查动词（`列出相关证据`/`告诉我这句的依据`/`说明上线情况`/`评估一下真实性`）。
  3. `query` 遗漏无标点常见问法 `上线没有`/`发布没有`/`真的假的`/`有上线记录没`/`有依据没` 以及反问语气词 `呢`（`上线记录呢`/`证据呢`/`你认为呢`）。
- **动态实证结果**（`scripts/verify-02-f52-01-mixed-intent-adversarial.ts`，退出码 **`1`**）：
  - **28 / 28 组** HTTP `task.revise` 全部绕过 `clarify`，返回 `200 completed` 并静默生成被污染版本 **V2–V29**（如正文变成 `2. 周六，请主助手查上线记录见。`）；
  - 代表性 3 组在真实 **CLI** 与 **stdio MCP** 上 **6 / 6** 复现静默增版；
  - 6 组完全**无标点**变体（如 `改为周六请主助手查上线记录`、`改为周六顺带查资料`、`改为周六上线没有`、`改为周六先从资料里找依据`、`改为周六先给结论`、`把这句改成周六查上线记录`）同样 **6 / 6** 绕过；
  - 真实 **Chrome 界面**（`SelectionReply`）选中「周五」发送 `改为周六，请主助手查上线记录`，直接发起 `POST /api/v1/task.revise`（HTTP `200`）并生成被污染的 **V2**（`1. 界面混合测试\n2. 周六，请主助手查上线记录见。`）。

#### 2. **C2【High / 阻断 — `BUG-B043-F52-02` 未彻底闭环】5 类语义分歧致产品错判 `unverified` 并使独立核账器 `tests/b043-audit.ts` 崩溃（退出码 1）**
- **需求依据**：`team/当前任务.md` #2「另用非示例内容复验」、并发压测「逐笔对账复核、版本、范围、结论」；`B04.3-Dev-退修1-授权与复核完整性.md` #3。
- **代码位置**：`packages/contracts/review.ts:32-46`、`src/review.ts:111-145` vs `tests/b043-audit.ts:18-48, 120`。
- **动态实证结果**（`scripts/verify-03-f52-02-conclude-and-audit-adversarial.ts`，退出码 **`1`**）：**11 / 12 组**合法自然中文复核在服务端正常落库 `200 reviewed` 后，直接导致 `node tests/b043-audit.ts <site.sqlite>` **退出码 `1` 崩溃**（`B04.3 audit failed at line 120`），其中 **4 组**服务端自身也错判为 `unverified`：
  1. **前缀 + 无引号原句（服务端错判 `unverified` + 审计崩溃）**：
     - `请查一下，入馆需出示纸质票属实吗？`（含 `验证通过：入馆需出示纸质票`）→ 服务端 `unverified`，`b043-audit.ts` 预期 `supported` → **退出 1**；
     - `资料是否支持入馆需出示纸质票？` → 服务端 `unverified`，`b043-audit.ts` 预期 `supported` → **退出 1**；
     - `请核实一下，预约功能已经上线是否属实？`（含 `上线记录：预约功能已经上线`）→ 服务端 `unverified`，`b043-audit.ts` 预期 `supported` → **退出 1**。
  2. **前缀词间含标点（服务端 `supported`，审计崩溃）**：
     - `请主助手，查一下这句话属实吗？`、`主助手，帮我查一下这句话属实吗？`、`请问：主助手，这句话属实吗？`、`请问，你觉得这句话属实吗？` → 服务端 `supported`，`b043-audit.ts` 仅剥离 `\s*` 预期 `unverified` → **全部退出 1**。
  3. **引号内首尾含空格（服务端错判 `unverified` + 审计崩溃）**：
     - `「 支持离线使用 」属实吗？` → `questionText()` 未去引号内空格判 `unverified`，`b043-audit.ts` `plain()` 去空格判 `supported` → **退出 1**。
  4. **原句自身含 `「...」` 被外层 `「...」` 引用（服务端 `supported`，审计崩溃）**：
     - `focus = "点击「离线模式」开关"`，问 `「点击「离线模式」开关」属实吗？` → `b043-audit.ts:29` `[^」]*` 截断判 `unverified` → **退出 1**。
  5. **指示词 + 引号原句 / 重复指示词（服务端 `supported`，审计崩溃）**：
     - `这句「支持离线使用」属实吗？`、`这句，这句话属实吗？` → 服务端 `supported`，`b043-audit.ts` 因 `^` 锚定引号判 `unverified` → **退出 1**。

#### 3. **C3【Low / 非阻断 — `SPEC-C7` 残留】`convert()` 先切 WAL 后跑 DDL、未恢复 `busy_timeout` 及 `site.id` 未查硬链接**
- **位置**：`src/storage.ts:98, 107-109, 121`；已在 `verify-05` 实测确认（DDL 失败后磁盘已变 WAL、重试产生第 2 份备份，已在 `README.md:45` 声明；硬链接 `site.id` `nlink=2` 仍可打开）。

#### 4. **C4【Low / 非阻断 — `src/server.ts` 极窄边界】`listening` 就绪前信号守卫与 `headersSent` 半关闭**
- **位置**：`src/server.ts:81-87`；注：`verify-05` 5 轮早期 `SIGTERM` 探针中信号在注册前或监听后到达，0 次触发忽略；正常 `SIGTERM`/`SIGINT` 保活排空均为 `10 ms` 干净退出 0。

#### 5. **C5【Low / 非阻断 — `src/service.ts` 契约错误码】非字符串/超长 `scope.excerpt` 返回 `422 reselect` 而非 `400 invalid`**
- **位置**：`src/service.ts:268-270`；已在 `verify-03` 实测确认（`excerpt: 123` 与 `excerpt: 'a'.repeat(8001)` 均返 `reselect`）。

### (d) 经对抗实测确认【完全洁净 / 已闭环】的安全与高危边界

1. **`BUG-B043-S17-01` 权限优先级与私密资料零 Oracle（HTTP / CLI / stdio MCP 全三端）**：**完全闭环（`verify-01` 30/30 通过）**。
   - `task.review` 与 `review.read` 全部混合（待批 + 撤销/过期/移出/伪造/跨任务/乱序/缺失）三端统一 `403 forbidden`、零写入；
   - 本人私密复核（0/1/2 条资料）无论是「已批历史 + 待批草稿 + 0..8 猜测」、「待批历史 + 已批草稿 + 真实已批资料子集/排列」还是「已批历史/草稿 + 待批资料」，三端均统一 `403 forbidden`，零条数/顺序/存在性泄露；
   - 仅原提交助手携带原已批准 `draftGrantId` 与完全一致的 `sourceGrantIds` 且资料仍在任务内时，可见 `review_history` 待批；换新草稿权/换序/假 `reviewId`/移出资料立即 `403 forbidden`。
2. **`SPEC-C8` WAL 只读 `review.read` 并发与 `PRAGMA data_version` 防 TOCTOU**：**完全闭环（`verify-01` 实测通过）**。
   - 独立 OS 进程持有 `BEGIN IMMEDIATE` 1,200 ms 时，`review.read`（本人/助手）均为 **`1 ms`**（初验为 `1,253–1,278 ms`）；
   - 读取快照提交前第二连接并发提交「撤销资料权」「移出资料」「切换助手」「注销会话」4 类变更，均被 `PRAGMA data_version` 100% 捕获并回退 `BEGIN IMMEDIATE` 重验，分别返回 `403 forbidden` / `401 unauthenticated`，零泄露。
3. **`BUG-B043-F52-03` 真实 Chrome 双屏状态机与幂等 `requestKey`**：**完全闭环（`verify-04` 1440×900 鼠标 + 375×812 触控模拟全通过）**。
   - 整稿引用、已勾资料、离线重试、`busy` 在途、丢响应待重试在跨边界拖选与稿内折叠点击后均完整保留，3 次发送共用唯一 `requestKey` 且仅记 1 笔回执（`replayed: true`）；换号后迟到响应零泄露。
4. **`BUG-B043-WAL-01` & `SPEC-A3` HTTP/1.1 保活 `SIGTERM` / `SIGINT` 优雅排空**：**完全闭环（`verify-05` 全通过）**。
   - `SIGTERM` 与 `SIGINT` 下在途 100-continue 保活写请求均在 **`10 ms`** 内完成 `200 OK` + `Connection: close` 并退出 `code=0, sig=null`（停服后 `-wal`/`-shm` 为空数组），同连接管线化第 2 笔请求被拒且库内零记录，冷开原键重放一致。

### (e) 需求可追溯矩阵

| 编号 / 范围 | 对应代码路径 | 复验裁决 | 备注 |
| --- | --- | --- | --- |
| `F52-A1` 引用与意图 | `packages/contracts/review.ts`, `src/review.ts:51-62`, `src/revision.ts:117-124`, `web/SelectionReply.tsx` | **FAIL（C1）** | `F52-03` 选区保护与 `A2` `422 reselect` 已修；受阻于 **C1**（28 组自然混合指令静默改稿）。 |
| `F52-A2` 依据与结论 | `packages/contracts/review.ts:28-55`, `src/review.ts:111-149`, `tests/b043-audit.ts:18-48`, `web/Review.tsx` | **FAIL（C2）** | 初验 15 项（引号上线、多行、尾句号、反证、空谓词、自然问法）已过；受阻于 **C2**（5 类/11 组触发错判与审计崩溃）。 |
| `F52-A3` 无权/撤权零编造与重开 | `src/review.ts:37-49, 84-109, 179-243`, `src/service.ts:238-246`, `web/Review.tsx` | **PASS** | `S17-01` 与 `C8` 彻底闭环，旧复核不可变性验证通过。 |
| `S17-A1` 先问后改与零增版 | `src/review.ts`, `src/revision.ts`, `web/SelectionReply.tsx` | **FAIL（C1）** | 分步先问后改正常；混合指令绕过 `clarify` 静默增版违反零误写。 |
| `S17-A2` 三端与分层授权 | `src/review.ts`, `src/delivery.ts`, `src/service.ts`, `src/api.ts`, `src/cli.ts`, `src/mcp.ts` | **PASS** | 30/30 三端授权、零 Oracle、4 类 TOCTOU 全通过。 |
| `S17-A3` 原子事务与恢复 | `src/review.ts`, `src/schema.ts`, `src/service.ts`, `web/SelectionReply.tsx` | **PASS** | 单事务、离线同键幂等重试、冷开复读均通过。 |
| `S17-A4` 双屏体验与独立核账 | `web/SelectionReply.tsx`, `web/Review.tsx`, `web/Workspace.tsx`, `tests/b043-audit.ts` | **FAIL（C1, C2）** | 状态机闭环；受阻于 Chrome 复现 **C1** 误改稿与 **C2** `b043-audit.ts` 崩溃。 |
| `S17-A5` 历史回归 | `web/Workspace.tsx`, `web/EditDialog.tsx`, `src/revision.ts` | **PASS（低危 A3）** | `Workspace.open` 403 保留草稿已修；留存 `SelectionReply` 403 轻微残留 A3。 |
| `S17-A6` 回退开关与升级 | `src/history.ts`, `web/SelectionReply.tsx`, `src/schema.ts`, `src/storage.ts` | **PASS** | 显式开关与升级路径完好。 |
| `WAL #1–#3` 默认 WAL、预检与排空 | `src/site.ts`, `src/storage.ts`, `src/server.ts`, `src/service.ts` | **PASS（低危 C3/C4）** | `WAL-01`、`SPEC-A3`、`SPEC-C8` 与 `C7` 扩展忙码/清理/尾斜杠符号链接均闭环。 |

**Spec 轴单行总结**：**(a) 部分实现 3 项，(b) 范围蔓延 0 项（1 项保守引号权衡），(c) 实现缺陷 5 项（2 项高危阻断 C1、C2；3 项低危 C3、C4、C5）；轴内最严重项为 C1（`packages/contracts/review.ts:6-26` + `src/revision.ts:119` + `web/SelectionReply.tsx:197` — `BUG-B043-F52-01` 修复不完整，28 组自然中文混合改稿+复核指令在 HTTP/CLI/MCP 与真实 Chrome 界面均绕过 `clarify` 并静默写入被污染新版）**。

---

## 4. 初验 5 项缺陷与 8 项观察项逐一闭环对照表

| 类别与编号 | 初验问题简述 | 本轮复验状态 | 实证脚本与核心数据 |
| --- | --- | :---: | --- |
| 阻断 #1 **`BUG-B043-S17-01`** | 待批遮蔽无权 + 私密资料条数 Oracle | **已闭环（PASS）** | `verify-01`（退出 0，30/30 通过；三端 0/1/2 条资料 0–8 猜测与排列均 `403`） |
| 阻断 #2 **`BUG-B043-F52-01`** | 无引号混合改稿+复核静默写新版 | **未闭环（FAIL — 阻断）** | `verify-02`（退出 1）：旧 6 组已拦，但 **28/28 新自然混合指令**（含 `改为周六，请主助手查上线记录`、`改为周六，顺带查资料`、`改为周六，上线没有` 及 6 组无标点变体）跨 HTTP/CLI/MCP 与真实 Chrome 静默增版污染正文 |
| 阻断 #3 **`BUG-B043-F52-02`** | 引号含上线/尾句号/多行误判并致 `b043-audit.ts` 崩溃 | **未闭环（FAIL — 阻断）** | `verify-03`（退出 1）：旧 15 组已过，但 **5 类/11 组自然问题**（含 `请查一下，入馆需出示纸质票属实吗？`、`资料是否支持入馆需出示纸质票？`、`主助手，帮我查一下这句话属实吗？`、`这句「支持离线使用」属实吗？`、`「 支持离线使用 」属实吗？`）致产品错判 `unverified`（4 组）与 `b043-audit.ts` 崩溃（11 组，退出码 1，line 120） |
| 阻断 #4 **`BUG-B043-F52-03`** | `selectionchange` 抹除整稿引用、已选资料与离线 `requestKey` | **已闭环（PASS）** | `verify-04`（退出 0）：1440×900 鼠标与 375×812 触控模拟全阶段保留，3 次发送唯一 `requestKey`、1 笔回执，换号迟到零泄露 |
| 运维 #5 **`BUG-B043-WAL-01`** | 保活连接在途 `SIGTERM` 滞留 6s 且受理第 2 笔 | **已闭环（PASS）** | `verify-05`（退出 0）：`SIGTERM` 10 ms、`SIGINT` 10 ms 均 `code=0`，仅成 1 笔（`Connection: close`），第 2 笔拒写，冷开同键重放一致 |
| 观察 **`SPEC-C4`** | 原句含 `发送`/`字数` 等词被拒或误分流 | **基本闭环（留轻微边界 A2）** | `verify-03`：带引号原句 `支持定时发送周报`/`支持统计字数` 已通过；前缀后无引号原句及未选区前带前缀引号仍有残留 |
| 观察 **`SPEC-C5`** | 意见捷径压制反证、空主语过宽、多行审计崩溃 | **原 3 项已闭环** | `verify-03`：`可靠`/`真的` 返 `contradicted`、`有没有`/`吗` 返 `unverified`、多行笔记审计通过（新审计分歧单列 C2） |
| 观察 **`SPEC-C7`** | 扩展忙码 517、`.partial` 清理、尾斜杠符号链接、DDL 后 WAL | **核心已闭环（留低危 C3）** | `verify-05`：真实 517 掩码、`.partial` 精准清理、尾斜杠/末尾点符号链接拒绝全通过；留低危 DDL 后 WAL（文档已说明）与 `site.id` 硬链接 |
| 观察 **`SPEC-C8`** | 只读 `review.read` 持 `BEGIN IMMEDIATE` 写锁 | **已闭环（PASS）** | `verify-01`：2 进程 1,200 ms 写锁下 `review.read` 耗时 `1 ms`，且 4 类快照中并发撤权/移出/换助手/注销 100% 拦回 |
| 观察 **`SPEC-A1`** | 5 组自然中文问法（`对不对`/`请主助手查一下` 等） | **原 5 组已闭环** | `verify-03`：5/5 通过；另记 `有没有材料`/`上线了没有`/`靠谱吗` 保守退回（低危 A2） |
| 观察 **`SPEC-A2`** | 代理对截断/空选区返 `400 invalid` 非 `422 reselect` | **已闭环（留低危 C5）** | `verify-03`：均返 `422 reselect`；另记非字符串/超长 `excerpt` 同返 `reselect`（低危 C5） |
| 观察 **`SPEC-A3`** | 缺失 `SIGINT` 优雅排空 | **已闭环（PASS）** | `verify-05`：`SIGINT` 10 ms 优雅完成在途并干净退出 0 |
| 观察 **`SPEC-B1`** | 非复核 403 清空私聊草稿并显复核文案 | **部分闭环（留低危 A3）** | `verify-04`：`Workspace.open` 403 已保留私聊草稿；`SelectionReply` `task.revise` 403 仍清空草稿并显复核文案 |

---

## 5. 动态对抗探针清单、命令、退出码与证伪记录

所有脚本位于 `../../b04-3-ffe7a5fc-r1-macmini/r1-rev4-evidence/scripts/`，均在隔离临时目录运行并自动清理。复现命令（先 `source $BOTCAMP_ENV`，进入 `repo-r1-rev4`；Chrome 探针需先 `pnpm build`）：

| 脚本 / 套件 | 退出码 | 核心结论 | 原始日志路径（相对 `r1-rev4-evidence/`） |
| --- | :---: | --- | --- |
| `pnpm build`（含 `tsc --noEmit`） | **`0`** | 类型检查与前端构建通过（593 ms） | `logs/00-build.log` |
| `node ../r1-rev4-evidence/scripts/verify-01-s17-01-auth-oracle-toctou.ts` | **`0`** | **30/30 PASS**：三端混合授权、零 Oracle、2 进程 WAL 并发读（1 ms）与 4 类 `PRAGMA data_version` TOCTOU 全部通过 | `logs/verify-01-s17-01-auth-oracle-toctou.json` |
| `node ../r1-rev4-evidence/scripts/verify-02-f52-01-mixed-intent-adversarial.ts` | **`1`** | **证实阻断 C1**：旧 6 组与 9 组纯改稿均过，但 **28/28 新自然混合指令**在 HTTP 静默增版（V2–V29）、CLI/MCP **6/6** 复现、真实 Chrome 界面复现污染 V2 | `logs/verify-02-f52-01-mixed-intent-adversarial.log` |
| 无标点混合指令校验（6 组） | **`0`** | **6/6 证实绕过**（`改为周六请主助手查上线记录` 等 `bypassesToWrite: true`） | `logs/verify-02b-unpunctuated-mixed.json` |
| `node ../r1-rev4-evidence/scripts/verify-03-f52-02-conclude-and-audit-adversarial.ts` | **`1`** | **证实阻断 C2**：旧 15 组、`A2`、旧复核不可变全过；**11/12 组对抗问句触发 `tests/b043-audit.ts` 崩溃（exit 1，line 120）**，4 组服务端错判 `unverified`；实证低危 N2/C5 与 R10 | `logs/verify-03-f52-02-conclude-and-audit-adversarial.json` |
| `node ../r1-rev4-evidence/scripts/verify-04-f52-03-browser-state-machine.ts` | **`0`** | **F52-03 双屏全过**（1440×900 鼠标 + 375×812 触控模拟，0 外发）；**证实 `SPEC-B1` 残留 A3**（`SelectionReply` 403 清空私聊草稿） | `logs/verify-04-f52-03-browser-state-machine.log` |
| `node ../r1-rev4-evidence/scripts/verify-05-wal-01-shutdown-and-storage.ts` | **`0`** | **WAL-01 & C7 核心全过**（`SIGTERM`/`SIGINT` 均 10 ms 干净退出 0）；**实证证伪 Standards N1 挂起假设**（Node 24 同步 `/health` 后半发请求 7 ms 正常退出）；证实低危 C3 残留 | `logs/verify-05-wal-01-shutdown-and-storage.json` |
| 仓库自带 6 组退修定向无界面套件（观测） | **`0`** | `75/75 pass, 0 fail`（`b043-auth-r1`、`b043-evidence`、`b043-meaning`、`b043-read-lock`、`wal-shutdown`、`wal`） | `logs/06-repo-r1-headless-tests.log` |

---

## 6. 事后只读对照 Dev 退修交接的差异说明

全部独立静态审查与动态探针定稿后，只读核对了 `../../../dev/B043-r1-c8a33c30/B04.3-第1轮退修-Dev冻结交接-ffe7a5f.md` 及 `双轴复核.md`：
- **一致部分**：Dev 交付的 `S17-01`（三端权限与零 Oracle）、`F52-03`（双屏选区保护与离线同键幂等重试）、`WAL-01`（保活 `SIGTERM`/`SIGINT` 优雅排空）、`SPEC-C8`（`PRAGMA data_version` 乐观只读锁）、`SPEC-A2` 及 `SPEC-C7`（扩展忙码/`.partial`/尾斜杠符号链接）经独立审查与升级对抗实测**均确认真实有效**；新增测试未发现造假、抄错或放宽旧断言。
- **差异与漏检根因**：
  1. **F52-01（C1）**：Dev 在 `双轴复核.md` 后仅扩充至 21 组「连接词紧邻核查动词」样例，未构造主语插隔（`请主助手查上线记录`）、同义词（`顺带查资料`）、标点/介词分隔（`另外，查资料`、`先从资料里找依据`）、直接动作（`查上线记录`/`看证据`）或无标点问句（`上线没有`/`真的假的`/`证据呢`），致 28 组自然混合指令在三端和真实 Chrome 仍静默污染稿件。
  2. **F52-02（C2）**：Dev 虽由独立成员 `r1_ledger` 维护 `tests/b043-audit.ts`，但仅在 35 题预制集与固定合成分布上互测，未覆盖「前缀后无引号原句」「前缀词间含标点」「引号内首尾空格」「含内嵌 `「...」` 的原句」「`这句「原句」` 结构」，导致产品与独立核账器出现 5 类系统性分歧并致 `b043-audit.ts` 直接退出码 `1`。

---

## 7. 清理、脱敏与零改动核验

- **子代理释放**：2 名只读 `research` 子代理均已 `kill_all` 终止，`manage_subagents(list)` 确认为 **`0`** 活跃子代理。
- **临时产物与凭据清理**：已移除 `repo-r1-rev4/dist` 临时构建目录与临时导出补丁文件；全部脚本临时站点均在 `finally` 彻底删除；`r1-rev4-evidence/` 下 `*.token` 计数 **`0`**、`*.sqlite*` 计数 **`0`**；全目录扫描认证头、令牌环境变量与 64 位开发令牌命中 **`0`**。
- **残留进程**：本复核员启动的临时 Node / Chrome 进程残留数 **`0`**。
- **隔离副本与源库零改动**：`repo-r1-rev4` 全部文件与 `ffe7a5fc396f72448320d87beb44b765c08ce346` 树（`10b19eee20d260b39cfc7387c2245332f3df9049`）逐字节一致（`0` 改动）；`../../../..` 与初验目录 `../../b04-3-2a256e17-macmini/` 严格只读零写入。
