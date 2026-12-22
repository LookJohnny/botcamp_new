# BotCamp B04.3 独立复核报告 #4：全量 `ed2c703e..2a256e17` 双轴静态代码审查与对抗边界审计

## 1. 审查元数据与治理核验

| 项目 | 实测记录 |
| --- | --- |
| 复核任务 | B04.3 独立初验 · 复核任务 #4（全量双轴静态代码审查 + 最小动态对抗探针） |
| 审查基线与目标 | `ed2c703e0c77c6e55f036d225349065657870b11..2a256e1760c9abe80fab19e6372631c710c1886b` |
| 覆盖提交 | 1) `b295e7f2bd1062c0ea70a55df5b40713c59bdd61`（只复核不改稿，30 files, +2515/-107）<br>2) `2a256e1760c9abe80fab19e6372631c710c1886b`（默认 SQLite WAL 与停服恢复，15 files, +788/-56；树 `d79598b09ba47fb837ac03d6b917d3feeb277304`） |
| 隔离代码副本 | `../../b04-3-2a256e17-macmini/repo-rev4`（只读审查，0 处产品源码改动） |
| 只读 Git 镜像 | `../../b04-3-2a256e17-macmini/git-mirror.git` |
| 专属证据目录 | `../../b04-3-2a256e17-macmini/rev4-evidence` |
| 实际并行模式 | 托管主复核员 #4 + 2 名只读 `research` 子代理严格按 `code-review` 技能并行拆分 Standards / Spec 双轴（**非原生 Swarm**，已如实标注） |
| 实际生效模型与档位 | 主复核员 #4：`gemini-4-neon`，推理档 `xhigh`（会话 `orca_session_id:ref-redacted`）<br>Standards 子代理：`ref-redacted`（`Model: "inherit"` -> `gemini-4-neon` / `xhigh`，只读）<br>Spec 子代理：`ref-redacted`（`Model: "inherit"` -> `gemini-4-neon` / `xhigh`，只读） |
| 子代理释放状态 | 2 名子代理交付后均已通过 `manage_subagents(kill_all)` 退出释放，最终核查活跃子代理数 `0` |
| 必读依据核实 | 全部可读：`BotCamp-施工与技能约定.md`、`QA-交验执行约定.md`、`code-review/SKILL.md`、`diagnosing-bugs/SKILL.md`、`AGENTS.md`、`team/QA.md`、`team/当前任务.md`、`BotCamp-施工指南.md`（§02–03）、`F52.md`、`S17-只复核，不改稿.md`、`BotCamp首版支持能力与特性详情.md:83` + 原图 `52-01`/`52-02`、`验收记录.csv`（F52-A1..A3、S17-A1..A6）、`B04.3-Dev-补齐个人版默认WAL.md`、`B04.3-QA-独立初验-2a256e17.md`、`B04.2-已验收-原任务.md` |
| 实际采用技能 | 1) **`code-review`**（`~/.agents/skills/code-review/SKILL.md`）：锁定固定点与完整差异、盘点文档化规范与需求源、并行派发独立只读 Standards/Spec 子代理、保留双轴分列不合并重排。<br>2) **`diagnosing-bugs`**（`~/.agents/skills/diagnosing-bugs/SKILL.md`）：对静态审查发现的每处可疑边界构造确定性、最小化、可置红动态复现脚本（Phase 1–2），区分真产品缺陷与安全/证伪边界，全程不修改产品代码。 |

> **双轴独立声明**：下文 `## Standards` 与 `## Spec` 严格遵循 `code-review` 技能独立呈现，**不合并条目、不跨轴重排、不设跨轴唯一最严重项**；第 4 节单列最小动态对抗探针与退出码证据。

---

## Standards

*独立 Standards 轴审查（由只读子代理 `ref-redacted` 对照 `AGENTS.md`、`tsconfig.json`、`package.json`、`README.md`、`BotCamp-施工指南.md` §02–03、`BotCamp-施工与技能约定.md` 及 Fowler《Refactoring》ch.3 代码异味基线完成；已跳过 `tsc --noEmit` 工具已强制检查项，不含产品需求判定）。*

### (a) 硬性规范违规（Documented Standard Hard Violations）

**0 项硬性规范违规。**

已逐文件核实符合项目文档化工程规范的核心基线：
- **事务边界与原子回执**（`BotCamp-施工指南.md` §03 数据和并发 #1–2）：`src/review.ts` 在 `execute()` 单事务 `BEGIN IMMEDIATE` 内依次写入 `messages`（×2）、`reviews`（含 `DEFERRABLE INITIALLY DEFERRED` 外键）与最终 `receipts`，事务内无外部 I/O；`src/schema.ts` 以 `BEGIN IMMEDIATE` / `ROLLBACK` 保护迁移并在 `COMMIT` 前执行 `checkSchema` 与 `PRAGMA foreign_key_check`。
- **位置参数 SQL 与防注入**（`BotCamp-施工指南.md` §03）：所有运行时值均使用位置参数 `?`；`src/storage.ts:51-53` 唯一动态表名源自 `sqlite_schema` 且做双引号转义；`PRAGMA user_version=` 仅拼接编译期常量 `latest = 7`。
- **日志与诊断脱敏白名单**（`BotCamp-施工指南.md` §03 前端、质量和运维）：`packages/`、`src/`、`web/` 未新增任何 `console.*` 日志；API 拒绝只返回受控错误枚举；`tests/b043-audit.ts` 对敏感 ID/正文/键全部哈希并剥离错误堆栈中的原始输入。
- **SQLite WAL 持久化与只读预检**（`BotCamp-施工指南.md` §02–03 #6、`README.md`）：`initSite` 默认启用 WAL + `synchronous=FULL` + `foreign_keys=ON`；`openExisting` 预检文件/目录/伴随文件类型与硬链接、校验 `site.id` 与 `identities`，以 `?mode=rw` 打开杜绝静默建空库。
- **严格契约与薄入口**（`BotCamp-施工指南.md` §02）：`packages/contracts/index.ts` 全量采用 `z.strictObject`；`src/api.ts`、`src/mcp.ts` 保持薄传输封装。

### (b) 判断性工程风险与代码异味（Judgement Calls — Baseline Smells & Quality Risks）

1. **只读 `review.read` 持有全局 `BEGIN IMMEDIATE` 写锁 + 同快照内冗余重检**（工程并发风险；疑似 **Duplicated Code**）
   - 位置：`src/service.ts:238-241, 255-259`；`src/review.ts:160-175, 182-190`
   - 说明：`review.read` 未列入 `BEGIN` 列表，导致每次只读详情均抢占 SQLite 全局写锁，破坏 WAL 读写并发，并被前端 `web/Review.tsx:76, 110` 单次打开连续两次 `review.read` 放大 2 倍。同时，在同一活跃事务快照内二次调用 `identify()` 和 `access()`（8 份资料时单次 `review.read` 最多执行 21 次授权与 `assistant()` 查询）只能观察 `Date.now()` 推进，无法观察并行的外部撤权提交；且 `readReview` 与 `concludeSubmission` 重复了 `if (d.grantId) { const live = access(...); ... }` 代码块。
2. **`selectionchange` 未检查 `busy` 即调用 `reset()`，冲毁在途表单与离线 `retry` 状态**（React 状态与竞态风险；疑似 **Divergent Change**）
   - 位置：`web/SelectionReply.tsx:101-115`
   - 说明：不完整选区从原先仅 `setSelected(undefined)` 改为直接调用 `reset()`，无条件清空 `quote`、`explicit`、`focus`、`ids`、`retry` 与 `feedback`，且未判断 `busy`。`web/SelectionReply.tsx`（293 行）同时承担触控选区、`task.revise`、整稿/选句 `task.review`、显式模式门控和历史挂载，职责耦合导致选区清理波及表单与重试键。
3. **`convert()` 锁重试严格比较 `errcode === 5`（遗漏扩展忙码）及未收窄 `as` 断言**（竞态防护健壮性；疑似 **Primitive Obsession**）
   - 位置：`src/storage.ts:92-97, 121-123`
   - 说明：`node:sqlite` 返回 SQLite 扩展错误码（如 `SQLITE_BUSY_RECOVERY = 261`、`SQLITE_BUSY_SNAPSHOT = 517`），严格比较 `=== 5` 无法按 `((errcode ?? 0) & 0xff) === 5` 重试；两处 `catch` 使用未经类型守卫收窄的 `as` 断言和魔数 `5`。
4. **`snapshot()` 异常时遗留 `*.sqlite.partial` 临时文件，且全库两次无事务 `fingerprint()` 受限于 5s 超时**（资源清理与错误隔离风险）
   - 位置：`src/storage.ts:47-75, 143`
   - 说明：`README.md:45` 说明不会用 `.partial` 恢复故不构成硬违规，但 `VACUUM INTO`、`fsyncSync` 或校验失败时未清理 `temp`，多次失败会持续累积 `.partial` 垃圾文件；且 `fingerprint()` 全表 `JSON.stringify` 扫描两次，大库易突破 5,000 ms `timeout`。
5. **`convert()` 名称与职责分裂（同时执行 WAL 切换与全量 schema 迁移）**（疑似 **Mysterious Name** / **Divergent Change**）
   - 位置：`src/storage.ts:82-106, 135-144`
   - 说明：`convert()` 在排他锁下既切 WAL 又调用 `upgrade()`，而已是 WAL 的库则在 `openExisting()` 单独走 `upgrade()`，迁移入口一分为二。
6. **停服仅监听 `SIGTERM` 缺失 `SIGINT`（Ctrl+C），且启动早期 `SIGTERM` 被静默忽略**（资源清理与停服健壮性）
   - 位置：`src/server.ts:67-71`
   - 说明：`README.md:55` 指导操作者使用 `Ctrl+C` 停服，但代码未注册 `SIGINT` 处理器；用 `!server.listening` 作为重入守卫也会丢弃 `listening` 事件前到达的 `SIGTERM`。
7. **`chat()` 在 `.map()` 内 N+1 次 `db.prepare()` 及非空断言链**（SQLite 查询效率与防御性）
   - 位置：`src/history.ts:41-51`
   - 说明：每页最多 12 条 `review`/`review_reply` 消息逐条重新 `prepare` 并查询 `reviews`，且 `link.get(message.messageId!)!.id` 缺少空值保护。
8. **`ReviewDetail` 与 `ReviewHistory` React 生命周期与异常处理缺口**（React 健壮性）
   - 位置：`web/Review.tsx:68-123, 146-189`
   - 说明：`await digest(version.body)` 无 `try/catch`；`logout`/`denied` 未列入 `useEffect` 依赖数组；每次打开与切标签页触发 3 次串行请求（含 2 次写锁 `review.read`）；`ReviewHistory` 折叠时自增 `ticket.current` 导致进行中的 `load()` 跳过 `setBusy(false)`，且 `setList` 读取闭包 `list` 而非函数式更新。
9. **`Workspace` 的 `generation` ref 未串行化重叠 `refresh()`，且 `organize()` 未在两次请求间复检**（React 异步竞态风险）
   - 位置：`web/Workspace.tsx:169-182, 224-248, 273-277`
   - 说明：`generation.current` 仅在 `denied()` 和卸载时递增，未在每次新 `refresh()` 启动时递增，慢请求后回可覆盖新列表；`organize()` 在 `task.submit` 与 `task.read` 之间未复检 `generation`。
10. **事实核对关键词正则在 `packages/contracts/review.ts` 与 `src/review.ts` 之间重复且已漂移**（疑似 **Duplicated Code**）
    - 位置：`packages/contracts/review.ts:1, 19-22` 与 `src/review.ts:100-105`
    - 说明：`src/review.ts:101` 漏掉 `可靠`、`可信`、`正确`、`核对`、`查证`、`复核`、`依据`、`证据`、`资料`、`事实` 等词，与契约层定义不一致。
11. **`unauthenticated` / `forbidden` 错误分发在前端复核组件中重复 8 处以上**（疑似 **Duplicated Code**）
    - 位置：`web/Review.tsx:79-80, 91-92, 113-114, 163-164`、`web/SelectionReply.tsx:146-147, 156-157, 213-214, 234-235`、`web/Workspace.tsx:229-230`
    - 说明：相同二分支权限处理散落多处，适合抽取共享辅助函数统一维护。
12. **`src/review.ts` 对持久化 JSON 列使用未收窄 `JSON.parse(String(...))`**（疑似 **Primitive Obsession** / 类型收窄）
    - 位置：`src/review.ts:146-148, 166`
    - 说明：`JSON.parse()` 返回 `any` 直接传入 `sources()` / `access()`，未做 Zod 或运行时数组/字符串守卫收窄。

### (c) 逐文件覆盖清单（18 份目标生产/文档文件 + 测试增量）

全部 18 份目标文件均已完整审阅：
- 清洁文件（8 份）：`packages/contracts/index.ts`、`src/schema.ts`、`src/site.ts`、`src/api.ts`、`src/mcp.ts`、`src/revision.ts`、`web/EditDialog.tsx`、`web/style.css`、`README.md`（共 9 份，含 `README.md`）。
- 含判断性风险文件（9 份）：`packages/contracts/review.ts`（#10）、`src/review.ts`（#1, #10, #12）、`src/storage.ts`（#3, #4, #5）、`src/server.ts`（#6）、`src/history.ts`（#7）、`src/service.ts`（#1）、`web/Review.tsx`（#8, #11）、`web/SelectionReply.tsx`（#2, #11）、`web/Workspace.tsx`（#9, #11）。
- 测试与审计文件增量（`tests/b043*.ts`、`tests/wal*.ts`、`tests/b041-gateway.ts`）：脱敏和资源清理规范。

**Standards 轴单行总结**：**0 项硬性规范违规，12 项判断性代码异味/工程风险**；轴内最严重项为 **#1（`src/service.ts:238-241` + `src/review.ts:160-175` + `web/Review.tsx:76, 110` 只读 `review.read` 持有 SQLite 全局 `BEGIN IMMEDIATE` 写锁并在锁内重复执行最多 21 次授权查询）**。

---

## Spec

*独立 Spec 轴审查（由只读子代理 `ref-redacted` 对照 `team/当前任务.md`、`B04.3-Dev-补齐个人版默认WAL.md`、`B04.3-QA-独立初验-2a256e17.md`、`F52.md`、`S17-只复核，不改稿.md`、原表第 83 行及原图 `52-01`/`52-02`、`验收记录.csv` F52-A1..A3 / S17-A1..A6、`BotCamp-施工指南.md` §02–03 及 B04.2 3 项小观察完成；不含代码风格评估）。*

### (a) 需求缺失或部分实现（Missing or Partial Requirements）

- **SPEC-A1（部分实现：F52-A1, F52-A2）**：自然复核措辞（含需求原话）覆盖缺口。
  - 需求依据：`F52.md`「引用整篇或选中一句，请主助手在你允许的范围里核实」；`team/当前任务.md` #1–2「只问意见、真假或资料与明确改稿各自独立受理」「另用非示例内容复验」。
  - 代码：`packages/contracts/review.ts:19-22`、`src/review.ts:109-116`。
  - 问题：`isReviewQuestion` 漏掉 `对不对`/`对吗`（而 `replacementCommand` 第 13 行含 `对不对`），导致 `"这句话对不对？"` 误路由至 `task.revise` 且显式 `task.review` 返回 `422 clarify`；`conclude()` 未剥离 `主助手`/`助手`/`请问`/`有上线记录吗`/`是否支持`，导致 `"请主助手查一下，这个功能上线了吗？"`、`"资料是否支持这句话？"`、`"有上线记录吗？"` 等在具备精确匹配记录时仍被判 `unverified`。
- **SPEC-A2（部分实现：S17-A1）**：切分 UTF-16 代理对或空 `excerpt` 返回 `400 invalid` 而非 `422 reselect`。
  - 需求依据：`team/当前任务.md` #1「越界、原文不符、错文件、丢失或失效选区必须提示重选，不可扩大到全文或跟随最新版本」。
  - 代码：`packages/contracts/index.ts:10-11, 32`、`src/service.ts:249-253`（对照 `src/revision.ts:206-207`）。
  - 问题：`excerpt` 经 Zod `text` 校验（要求非空且 `isWellFormed()`），切分表情代理对（如 `"\uD83C"`）或空选区在 `service.ts` 抛出 `ZodError` 映射为 `400 invalid` 而非 `422 reselect`，且 `web/SelectionReply.tsx:164-166` 对 `invalid` 不触发重选刷新。
- **SPEC-A3（部分实现：WAL 补充 #2–3）**：停服连接排空仅处理 `SIGTERM`，未处理 `SIGINT`（`Ctrl+C`）。
  - 需求依据：`B04.3-QA-独立初验-2a256e17.md` #3「停服空连接不挂死且在途写请求可完成」；`README.md:52`「用 Ctrl+C 停服」。
  - 代码：`src/server.ts:67-71` 仅监听 `SIGTERM`，无 `SIGINT` 处理器。

### (b) 未要求行为 / 范围蔓延（Unrequested Behavior / Scope Creep）

- **0 项未要求产品特性**（无外部模型、无 S19 审批界面、无外发连接、无无关重构）。
- **1 项轻微行为外溢**：`web/Workspace.tsx:153-167, 229` 与 `web/SelectionReply.tsx:214, 235` 在非复核的 `task.read`/`task.revise` 遇 `403 forbidden` 时调用 `denied()`，清空未发送的私聊输入框并显示复核专用文案「权限不足，无法核实……」。

### (c) 实现错误 / 缺陷 / 漏洞（Incorrect / Buggy / Vulnerable Implementations）

- **SPEC-C1【严重 / 安全漏洞】`src/review.ts:79-93, 150-163` 待批/无权优先级倒置与私有资料数量预言机（Oracle）**
  - 需求依据：`team/当前任务.md` #3「分别核稿件、所用资料、执行动作及历史记录的读取权……资料未授权或中途失权时停止读取，不能用旧缓存、历史、重放或迟到响应泄露证据、给出肯定结论。失去稿件权限时连存在性和引用片段也不泄露」；`BotCamp-施工指南.md` §03「每一层都校验资源归属，不能凭另一次成功的请求推断这次已获准」。
  - 缺陷机制：
    1. `readReview()` 第 151–152 行先查 `review_history`，若为 `pending` 立即返回 `200 { ok: true, status: 'pending' }`，**完全跳过** `draftGrantId`、`sourceGrantIds` 以及资料是否被移出任务的核验（哪怕未传 `draftGrantId`、稿件/资料权已撤销或资料已移出）。
    2. `access()` 第 83–91 行对 `review_draft`、`review`/`review_history` 和每个 `sourceGrantIds[i]` 只要遇到任一 `pending` 即提前返回 `200 pending`，不再检查后续已被撤销、过期或伪造的委托（与 B04.2 `src/continuation.ts:118-127` 先全量拦截 `!ok` 再返 `pending` 的安全实现相背）。
    3. **私有资料数量预言机**：助手仅持有已批准 `review_history` + 待批 `review_draft`（0 份 `review_source` 授权），向 `review.read` 枚举传入长度 `0..8` 的随机 UUID `sourceGrantIds`，长度不等于实际 `materials.length` 时第 82 行返 `403 forbidden`，相等时第 84 行返 `200 pending`，精确泄露该复核引用的私有资料条数。
- **SPEC-C2【高危 / 数据篡改】`packages/contracts/review.ts:8-15` 混合问改指令绕过过滤并静默新增篡改稿件版本**
  - 需求依据：`team/当前任务.md` #1「只问意见、真假或资料与明确改稿各自独立受理，歧义先澄清」；#4「所有复核均不得新增稿件版本……先问再改使用两个独立请求」。
  - 缺陷机制：`replacementCommand()` 第 13 行无引号分支的拦截正则漏掉 `资料`、`证据`、`依据`、`上线`、`了没`、`准确`、`可靠`、`确认`、`字数`、`原意` 等关键词；混合指令如 `"改为周六，请先帮我确认资料"`、`"改为周六，顺便看看上线了没"`、`"改为周六，先看下证据"`、`"改为周六，顺便看下字数"` 返回非空替换串且 `isReviewQuestion === false`，被 `SelectionReply` 路由至 `task.revise` 并**静默提交新版本**，把提问内容直接写入正文。
- **SPEC-C3【高危 / 逻辑与审计崩溃】`src/review.ts:101-116` `conclude()` 在剥离 `d.focus` 前判定 `asksRelease` 且未规范化 `d.focus`**
  - 需求依据：`team/当前任务.md` #2「能说明依据能支持到哪一步……另用非示例内容复验」；并发压测「逐笔对账复核、版本、范围、结论」。
  - 缺陷机制：
    1. 当 `focus` 自身含 `上线`/`发布`（如 `"预约功能已经上线"`）且提问引用原句（如 `"「预约功能已经上线」属实吗？"`）并附精确 `"上线记录：预约功能已经上线"` 时，第 101 行先在原始 `d.question` 命中 `asksRelease = true`，第 109 行剥离 `focus` 后 `subject = "属实吗"` 无法匹配 `上线|发布` 支路，错判 `unverified`；而独立核账器 `tests/b043-audit.ts:20-32` 先替换 `focus` 再判定，期望 `supported`，导致 `b043-audit.ts` 崩溃失败（退出码 1）。
    2. 选中带句号原句 `"支持离线使用。"` 并问 `"「支持离线使用」属实吗？"` 时，`d.question.replace(d.focus, '这句')` 因句号不匹配而失败，错判 `unverified`。
- **SPEC-C4【高危 / 非示例可用性】`src/review.ts:57` 与 `packages/contracts/review.ts:20` 未剥离 `d.focus` 即校验禁用改稿词与快捷问答词**
  - 需求依据：`team/当前任务.md` #1–2「另用非示例内容复验」「只问意见、真假或资料与明确改稿各自独立受理」。
  - 缺陷机制：当待复核原文含 `发送`、`外发`、`修改`、`定稿`、`追加`、`缩短`、`字数`、`原意`（如 `"支持定时发送周报"`、`"支持统计字数"`）且用户在问题中引用该句时，`task.review` 误以 `422 clarify` 拒收，且含 `字数` 的句子被误判为 `isReviewQuestion === false` 路由到字数快捷回答。
- **SPEC-C5【中高危 / 逻辑与审计不一致】`src/review.ts:96, 113, 119` 意见捷径压制反证、空主题正则过宽与多行资料核账分歧**
  - 需求依据：`team/当前任务.md` #1–2「材料相互矛盾或范围不符」「换行与表情」。
  - 缺陷机制：
    1. 第 96 行意见捷径排除正则漏掉 `可靠`/`真的`/`正确`/`可信`/`依据`/`证据`/`资料`/`核对`/`复核`，问 `"你觉得这句话可靠吗？"` 并勾选 `"验证未通过：支持离线使用"` 时返回 `"仅看措辞……事实未核实"`（`unverified`），静默掩盖矛盾反证。
    2. 第 113 行三个正则分组全部可选，导致残缺提问 `"请复核这句话有没有"`、`"请核对这句话吗？"` 匹配空/残片主题返回 `supported`。
    3. 第 119 行 `(.+)$` 无 `/s` 修饰符不匹配多行资料，而 `tests/b043-audit.ts:29-31` 用 `slice(i + 1)` 匹配多行，导致多行资料复核落库 `unverified` 后触发 `b043-audit.ts` 崩溃（退出码 1）。
- **SPEC-C6【高危 / 前端状态与幂等重试破坏】`web/SelectionReply.tsx:101-115` `selectionchange` 跨边界触发 `reset()` 冲毁整稿引用、已选资料与离线 `requestKey`**
  - 需求依据：`team/当前任务.md` #1, #5「整稿与选句都能通过真实界面完成，能取消、重选……错误恢复、重试」；F51-A3「取消引用后仍保留已输入的要求」。
  - 缺陷机制：`selection()` 在选区触及 `<pre>` 但起止落出文本节点时未检查 `busy`，直接调用 `reset()`，导致：1) `引用整稿` 过程中拖选正文稍越界或三击复制即清空整稿引用、已填 `核对原句` 与全部已勾资料；2) 断网/丢响应进入 `原请求重试` 后误触跨边界选区直接销毁 `retry` 与原 `requestKey`，破坏幂等重试；3) 请求在途（`busy === true`）仍可清空界面引用状态。
- **SPEC-C7【中危 / 存储转换与故障隔离】`src/storage.ts:59-68, 90-99` 扩展忙码漏判、未恢复 `busy_timeout`、DDL 失败前已切 WAL 及 `.partial` 残留**
  - 需求依据：`B04.3-Dev-补齐个人版默认WAL.md` #2–3「锁竞争、切换失败、升级失败均不得新建空库、误改他站、静默降级或丢失记录」。
  - 缺陷机制：`convert()` 第 91 行严格判断 `errcode === 5` 遗漏 `node:sqlite` 扩展忙码（如 `517`）；`busy_timeout=200` 未恢复；先 `enableWal(db)` 再 `upgrade()` 使旧库 DDL 失败后磁盘已永久变为 WAL 且重试产生第二份备份；`snapshot()` 失败后不删除 `before-*.sqlite.partial`。
- **SPEC-C8【中危 / WAL 读并发阻塞】`src/service.ts:240` `review.read` 走 `BEGIN IMMEDIATE` 写锁序列化只读请求**
  - 需求依据：`B04.3-Dev-补齐个人版默认WAL.md` #1, #3 与 `team/当前任务.md` 千并发压测（35% 读 + 35% 复核写）。
  - 缺陷机制：`review.read` 是纯读操作却占用全局写锁，高并发或跨进程写入期间与写事务互斥阻塞（甚至触发 5s 超时 `503 unavailable`），丧失 SQLite WAL 的并发读优势。

### (d) 需求可追溯矩阵

| 编号 / 范围 | 对应代码路径 | 结论 |
| --- | --- | --- |
| `F52-A1` 引用与意图 | `packages/contracts/review.ts`, `src/review.ts:47-60`, `web/SelectionReply.tsx` | **部分失败 / 存在缺陷**（C2 混合问改落库新版；C4 原文关键词拒收；C6 `reset()` 毁态；A1/A2） |
| `F52-A2` 依据与结论 | `src/review.ts:95-167`, `src/history.ts:41-51`, `web/Review.tsx` | **部分失败 / 存在缺陷**（示例主路径通，但 C3 引述上线句误判且毁审计、C5 压制反证/空主题、A1 原话未识别） |
| `F52-A3` 无权/撤权零编造 | `src/review.ts:35-45, 79-93, 153-216`, `web/Review.tsx:66-123` | **存在缺陷**（失权阻断正文和写入成立，但 C1 在并存待批委托时错返 `200 pending`） |
| `S17-A1` 先问后改与选区边界 | `src/review.ts:170-216`, `src/revision.ts`, `web/SelectionReply.tsx` | **部分失败 / 存在缺陷**（分步先问后改与失效选区不扩全文成立；C2 混合指令直接改稿；C6 毁态） |
| `S17-A2` 三端与分层权限 | `src/review.ts:62-93, 144-216`, `src/service.ts`, `src/api.ts`, `src/cli.ts`, `src/mcp.ts` | **失败（高危安全）**（三端等价和撤权先于重放成立，但 **C1 优先级倒置 + 资料条数预言机**跨三端复现） |
| `S17-A3` 原子事务与恢复 | `src/review.ts:170-216`, `src/schema.ts:179-198`, `src/service.ts:235-265` | **通过（附并发风险 C8）**（单事务回执置末、同键冲突与冷恢复完整；C8 影响 WAL 并发读） |
| `S17-A4` 双屏体验与独立核账 | `web/Review.tsx`, `web/SelectionReply.tsx`, `web/Workspace.tsx`, `tests/b043-audit.ts` | **存在缺陷**（C6 前端毁态；C3/C5 导致 `b043-audit.ts` 与服务端分歧退出码 1） |
| `S17-A5` 历史回归 | `src/revision.ts`, `src/history.ts`, `web/EditDialog.tsx`, `web/SelectionReply.tsx` | **存在缺陷**（C2 混合指令改稿；C6 边界选区从清 `selected` 退化为全清 `reset()`） |
| `S17-A6` 回退开关与升级回退 | `src/history.ts:90`, `web/SelectionReply.tsx:80-81`, `src/schema.ts`, `src/storage.ts` | **通过**（`BC_REVIEW_EXPLICIT_ONLY=1` 与 `BC_CONTINUE_READONLY=1` 组合实测正常） |
| WAL 补充 #1 默认 WAL | `src/site.ts:24-53`, `src/storage.ts:15-26, 134-144` | **通过** |
| WAL 补充 #2 旧库兼容与失败保护 | `src/storage.ts:15-151`, `src/schema.ts:201-303` | **部分通过（附缺陷 C7）**（预检/防软硬链接/防空库/不重复迁移成立；存在 C7 四项边界瑕疵） |
| WAL 补充 #3 并发恢复与停服 | `src/storage.ts:79-103`, `src/server.ts:60-71`, `src/service.ts:240` | **部分通过（附缺陷 A3/C7/C8）**（`SIGTERM` 清理预连接与闲置 keep-alive 成立；缺 `SIGINT`；半发请求滞留；C8 写锁阻塞） |
| 上一卡 3 项小观察 | `web/Workspace.tsx:224-228`, `web/EditDialog.tsx:53-54, 80, 134, 187, 227` | **全部已修复**（另记：前序 B04.1 未改动的 `DownloadDraft`/`DraftCommand` 遇 401 仍不登出，属存量基线非本卡回归） |

**Spec 轴单行总结**：**(a) 缺失/部分实现 3 项，(b) 范围蔓延 0 项（1 项轻微行为外溢），(c) 错误/缺陷/漏洞 8 项**；轴内最严重项为 **SPEC-C1（`src/review.ts:79-93, 150-163` 待批覆盖无权/撤权优先级倒置与私有资料数量预言机漏洞，已跨 HTTP/CLI/stdio MCP 动态复现）**。

---

## 4. 最小动态对抗探针实证（真缺陷 vs 安全/证伪边界）

所有脚本均在 `rev4-evidence/scripts/` 下针对隔离临时站点执行，运行结束自动清理临时站点目录和 `*.token`，未改动 `repo-rev4` 任何源码。

### 4.1 已实证真缺陷与最小复现脚本（均在 `2a256e17` 稳定复现并退出码 `1`）

| 缺陷编号 | 严重度 | 最小复现脚本（相对 `rev4-evidence/`） | 退出码 | 实测输出摘要 |
| --- | --- | --- | --- | --- |
| **BUG-REV4-C1**（Spec C1） | **Critical（阻断）** | `scripts/repro-c1-auth-precedence-and-oracle.ts` | **`1`** | 1) `review.read` 仅传待批 `review_history`（省略 `draftGrantId`/`sourceGrantIds`）在 HTTP/CLI/stdio MCP 三端均返回 `200 { ok: true, status: "pending" }`；<br>2) 持已批 `review_history` + 待批 `review_draft`（0 资料权）枚举 `sourceGrantIds` 长度 `0..4` 依次返回 `forbidden, forbidden, pending, forbidden, forbidden`，精确泄露 `materials.length = 2`；<br>3) `task.review` 资料权已撤销或动作/资料委托完全伪造时仍返回 `200 pending`（另见 `probe2-auth-leak.json`：资料已移出任务后仍返 `200 pending`）。 |
| **BUG-REV4-C2**（Spec C2） | **High（阻断）** | `scripts/repro-c2-mixed-edit-writes-version.ts` | **`1`** | HTTP API 对 4 条混合指令（`改为周六，请先帮我确认资料` / `顺便看看上线了没` / `先看下证据` / `顺便看下字数`）全部返回 `200 completed` 并写入 V2–V5（正文被改写为 `2. 周六，请先帮我确认资料见。`）；真实 Chrome `SelectionReply` 选句发送 `改为周六，请先帮我确认资料` 同样直达 `/api/v1/task.revise`（HTTP 200）生成被污染的 V2。 |
| **BUG-REV4-C3 / C4 / C5 / A1 / A2** | **High（C3 阻断审计；C4/C5/A1 中高）** | `scripts/repro-c3-c4-c5-conclude-and-audit.ts` | **`1`** | 1) `focus="预约功能已经上线"` + `question="「预约功能已经上线」属实吗？"` + `上线记录` -> 服务端返 `unverified`，独立核账 `tests/b043-audit.ts` **崩溃退出码 `1`**（`B04.3 audit failed at line 104`）；<br>2) 多行 `focus="1. 标题\n2. 第二行"` + `验证通过` -> 服务端返 `unverified`，`tests/b043-audit.ts` **崩溃退出码 `1`**；<br>3) 选区含句号 `"支持离线使用。"` 问 `"「支持离线使用」属实吗？"` -> `unverified`；<br>4) `"「支持定时发送周报」这句话属实吗？"` -> `422 clarify`，`"「支持统计字数」这句话属实吗？"` -> `isReviewQuestion=false` + `clarify`；<br>5) `"你觉得这句话可靠吗？"` + `验证未通过` -> 返回 `unverified` 压制反证；<br>6) `"请复核这句话有没有"` -> 误返 `supported`；<br>7) `"这句话对不对？"` -> `isReviewQuestion=false` / `clarify`；`"请主助手查一下，这个功能上线了吗？"` -> `unverified`；<br>8) 切分代理对 `"\uD83C"` / 空 `excerpt` -> 返回 `400 invalid` 而非 `422 reselect`。 |
| **BUG-REV4-C6**（Spec C6 / Standards #2） | **High（阻断）** | `scripts/repro-c6-selectionchange-wipes-quote-retry.ts` | **`1`** | 真实 Chrome 实测：跨边界选区触及 `<pre>` 时：1) 活跃 `引用整稿` 的 `.quotation` 归 0、`核对原句` 消失、已勾资料清零；2) 离线恢复态 `原请求重试` 按钮和原 `requestKey` 被销毁；3) 请求在途（`busy=true`）期间 `.quotation` 被直接清空。 |
| **BUG-REV4-C8 / C7**（Spec C8 / C7 / Standards #1, #3） | **Medium（性能与锁边界）** | `scripts/repro-c8-review-read-wal-lock.ts` | **`1`** | WAL 模式下另一连接持 `BEGIN IMMEDIATE` 1,200 ms 时：`task.read` 耗时 **1 ms**、`review.list` 耗时 **1 ms**，而只读 `review.read` 被写锁阻塞 **1,253 ms**；同时实测 `node:sqlite` 在 `SQLITE_BUSY_SNAPSHOT` 时返回扩展码 **`errcode: 517`**（`strictEq5: false`, `maskedEq5: true`）。 |

复现命令示例（在 `repo-rev4` 目录执行，先 `source $BOTCAMP_ENV`）：
```sh
node ../rev4-evidence/scripts/repro-c1-auth-precedence-and-oracle.ts
node ../rev4-evidence/scripts/repro-c2-mixed-edit-writes-version.ts
node ../rev4-evidence/scripts/repro-c3-c4-c5-conclude-and-audit.ts
node ../rev4-evidence/scripts/repro-c6-selectionchange-wipes-quote-retry.ts
node ../rev4-evidence/scripts/repro-c8-review-read-wal-lock.ts
```

### 4.2 边界探针实证（已确认安全边界 / 已证伪担忧 / 观察项）

| 探针脚本 | 验证方向 | 实测结论（安全 / 证伪 / 观察） |
| --- | --- | --- |
| `scripts/probe-intent-conclude.ts` | 否定问句（11 组）、复合/双条件句（5 组）、近义/子串/超串/多句号/仅功能说明/仅验证问上线（12 组）、大小写差异 | **安全边界成立**：所有否定问句、双条件句、近义/超串/子串、仅功能说明、仅验证通过问上线、大小写不匹配均返回 `unverified` 或 `clarify`，**0 例误判 `supported` 或上线证明**。 |
| `scripts/probe-auth-leak.ts` | 重复 `materialIds`、跨任务资料、助手自建 `note` 充当资料、无权者存在性探测、换 `draftGrantId` 重放、资料移出与移回 | **安全边界成立**：重复/跨任务/助手自建资料全返 `403 forbidden`；非本人探测真假 `reviewId` 统一 `403 forbidden`；换 `draftGrantId` 同键重放返 `409 conflict`；资料移出后本人读返 `403 forbidden`，移回原任务后恢复 `supported`。 |
| `scripts/probe-wal-storage-server.ts` | `.partial` 残留、DDL 失败后残留模式、软硬链接预检、锁争用重试、`SIGTERM` 闲置 keep-alive / 半发请求、`SIGINT` | **混合实证**：1) 600 ms 读锁竞争下 `convert()` 正常重试并在 643 ms 成功（**安全**）；2) `openExisting` 拒绝软链接目录与软链接 `site.id`（**安全**），但未校验 `site.id` 硬链接（`hardIdErr: "ACCEPTED"`，低风险观察）；3) `SIGTERM` 5 ms 关闭闲置 keep-alive 连接（**安全**），半发不完整请求头（`bytesRead > 0`）滞留 >2.5 s 直至连接关闭（**边界观察**），`SIGINT` 直接信号终止未排空且遗留 `-wal`/`-shm`（**SPEC-A3**）；4) `snapshot()` 失败遗留 `before-wal-*.sqlite.partial`；DDL 失败前库已切 WAL 且重试产生第二份备份（**SPEC-C7**）。 |
| `scripts/probe-wal-rowid-and-browser.ts` | `VACUUM INTO` 隐式 `rowid` 空洞假设、`BC_REVIEW_EXPLICIT_ONLY=1` + `BC_CONTINUE_READONLY=1` 组合、`visibilitychange`、存量 B04.1 组件 401 行为 | 1) **证伪原担忧**：2 次登录 + 1 次注销产生 `sessions.rowid = 2` 空洞后，Node 24 SQLite `VACUUM INTO` **完整保留 `rowid = 2`**，schema 7 DELETE 与 schema 6 WAL 均正常升级 `openErr: null`；<br>2) **安全边界成立**：双环境变量同时启用时界面与接口正常协同（显示「追加正文」且整稿复核 `200`）；`visibilitychange` 隐藏标签页即时清空结论、返回时重新 `review.read`（200）恢复；<br>3) **存量观察（非本卡回归）**：未在 B04.3 修改的 B04.1 组件 `DownloadDraft` 与 `DraftCommand` 遇 `401` 不触发 `logout()`，页面仍保留正文（而本卡全部复核组件及上一卡观察项 `Workspace.open` 均已正确在 401 登出清屏）。 |

---

## 5. 收尾清理、脱敏与环境完整性核查

- **源项目与副本只读校验**：`../../../..` 未发生任何写操作；`repo-rev4` 仅执行 `pnpm build` 生成 gitignored `dist/`，所有跟踪文件与 `2a256e1760c9abe80fab19e6372631c710c1886b` 逐字节一致（核查前已清理 `repo-rev4/dist` 或保留零源码改动状态，见最终核查命令输出）。
- **临时文件与凭据清理**：全部动态探针均在 `os.tmpdir()` 下临时目录运行并在 `finally` 中 `rmSync(..., { recursive: true, force: true })` 彻底删除；`rev4-evidence/` 下 `*.token` 数为 `0`。
- **脱敏扫描**：对 `rev4-evidence/` 全目录扫描认证头与令牌环境变量模式及 64 位十六进制开发凭据，均为 **0 命中**。
- **进程与子代理残留**：复核启动的测试服务与 Chrome 实例均在 `finally` 退出，残留进程 `0`；2 名只读子代理均已退出释放，活跃子代理 `0`。
