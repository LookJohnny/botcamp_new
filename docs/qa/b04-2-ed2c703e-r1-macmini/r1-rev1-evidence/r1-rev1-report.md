# B04.2 第 1 轮复验 · 独立复核员 #1 验收报告（冻结提交 `ed2c703e`）

## 1. 复核元数据、环境与技能记录

- **角色与配置**：独立复核员 #1（Orca 会话 `orca_session_id:ref-redacted`，任务 `task-redacted`，分派 `ctx-redacted`）；实际生效模型 `gemini-4-neon`，推理档 `xhigh`。
- **并行方式与子任务释放**：本复核员自身为 Orca 托管独立复核员；在静态双轴审查阶段按 `code-review` 技能约定，启动 2 名同档只读研究子代理（`TypeName: research`，`Model: inherit` -> `gemini-4-neon` / `xhigh`）独立执行 Standards 轴（`ref-redacted`）与 Spec 轴（`ref-redacted`）审查（标注为托管子代理并行，不标作原生 Swarm）。两子代理回报后已调用 `manage_subagents(kill_all)` 全部释放退出，确认 0 活跃子代理。
- **冻结提交与树核对**：
  - 冻结提交：`ed2c703e0c77c6e55f036d225349065657870b11`
  - 唯一父提交：`6229ca853283db442dacc4eb7e17c3c6f0cc041c`
  - 树 SHA：`6501d562ecc7e3be808c58cb32745ab3dc8e918d`
  - B04.1 基线：`99253dd46f845ede318ad71ec2e33a19adbd8ec7`
  - 隔离副本：`../../b04-2-ed2c703e-r1-macmini/repo-r1-rev1`（复核前后两次与 `git archive ed2c703e` 逐文件比对 0 差异，`botcamp_new` 正式目录严格只读未修改）
- **运行环境**：macOS（Mac mini）、Node `v24.23.0`、pnpm `10.34.9`、Google Chrome `159.0.8154.108`（`channel: 'chrome'`）、本地回环 `127.0.0.1:0`、一次性合成 SQLite WAL。
- **已核实可读的必读依据与实际采用技能**：
  - 已核实可读：`BotCamp-施工与技能约定.md`、`QA-交验执行约定.md`、`~/.agents/skills/code-review/SKILL.md`、`botcamp_new/AGENTS.md`、`botcamp_new/team/QA.md`、`botcamp_new/team/当前任务.md`、`B04.2-QA-退修1-复验-ed2c703.md`、`B04.2-Dev-退修1-同版互换.md`、`F50.md`、`F53.md`、`S16-从旧稿续写并与真实底稿比较.md`、`BotCamp首版支持能力与特性详情.md`（第 75–100 行）。
  - 实际采用技能：`code-review`（严格执行双轴并行只读审查，Standards 与 Spec 分别独立评估并分列汇总，未合并重排）。因未遇阻断性产品缺陷，未触发 `diagnosing-bugs`。
- **构建结果**：`pnpm build`（`tsc --noEmit && vite build`）退出码 `0`（482ms，仅含上游 `lucide-react` 的 `"use client"` 打包提示，0 编译错误）。
- **总体裁决**：**PASS（全部 5 项独立复核与收尾要求全部通过；0 项阻断缺陷，记录 3 项非阻断 Spec 边缘观察与 6 项 Standards 工程判断/代码气味供后续参考）**。

---

## 2. 双轴静态代码审查（`code-review`）

按 `code-review` 技能约定，Standards 与 Spec 两轴由独立上下文窗口并行完成，以下保持两轴独立分列。

### Standards

- **审查范围**：重点覆盖 `6229ca85..ed2c703e`（`web/Compare.tsx`、`web/EditDialog.tsx`、`web/Workspace.tsx`、`tests/b042.browser.ts`、`tests/b042-guards.browser.ts`、`tests/chrome-service.ts`），并交叉核验 `99253dd4..ed2c703e` 整体契约与权限边界规范一致性。
- **(a) 文档规范违规（硬违规：0 项；工程判断：1 项）**：
  - 全部 v1 三端严格契约（`z.strictObject`）、授权先于重放、`BC_CONTINUE_READONLY=1` 边界、双侧对比单快照先鉴权后取正文、单 SQLite 事务迁移与 `VACUUM INTO` 快照、回环零外连、日志与核账脱敏均符合 `AGENTS.md`、`BotCamp-施工与技能约定.md`、`tsconfig.json` 与 `README.md`。
  - **判断 #1（仅位于父提交 `6229ca85`，不在本轮退修 `ed2c703e`）**：`tests/b03-gateway.ts:48` 与 `tests/b03-recovery.test.ts:105-161` 新增了断连 `gate.resolve()` 与 `observer-error` 夹具测试模式，属测试收尾加固，无产品影响；退修 `6229ca85..ed2c703e` 零范围外改动。
- **(b) Fowler 基线代码气味（工程判断：5 项）**：
  1. **Duplicated Code / Shotgun Surgery**（`web/EditDialog.tsx:81,100,148`、`web/Compare.tsx:66`、`web/Workspace.tsx:196-205`）：`unauthenticated -> logout()` 逐调用点重复检查且需要层层透传 `logout`，导致 `Workspace.open()` 等早期调用点仍缺少 401 登出清理；若在会话层统一封装 `call()` 可根治重复与遗漏。
  2. **Divergent Change / Repeated Switches**（`web/EditDialog.tsx:11-16,45-68,79,129-133,181-239`、`web/Workspace.tsx:94-98`）：`EditDialog` 同时承载 5 种模式（`append`/`whole`/`note`/`move`/`command`）与多处布尔/三元分支，`Workspace.tsx` 需按 `draft.continuationPaused` 分派 `append`/`whole`。
  3. **Mysterious Name**（`web/Compare.tsx:48-60,95`）：`change(a, b)` 参数名 `a`/`b` 与组件内 `baseline`/`target`、`left`/`right` 混用，可读性一般。
  4. **Mysterious Name**（`src/history.ts:59-68`、`src/continuation.ts:12`）：SQL 别名 `previous` 实际指 `draft_actions.expected` 且隐式充当 `'改写结尾'` 判定器；`src/continuation.ts` 局部类型 `type File` 遮蔽全局 `File`。
  5. **Shotgun Surgery / Duplicated Code**（`src/continuation.ts:43,90,103`、`src/delivery.ts:52,121,142`、`src/revision.ts:195`）：多处位置参数 SQL `INSERT` 随加列同步修改，且最新头版本与跨操作键冲突查询存在重复。
- **Standards 轴小结**：**0 项硬违规，6 项工程判断**；本轴最显著问题为 **Smell #1（401 登出逻辑逐点重复导致 `Workspace.open()` 遗漏）**。

### Spec

- **退修 1 核心目标核对**：
  - **BUG-B042-F53-01（同版互换）**：**满足**。`web/Compare.tsx:54-59,95` 禁用 `!left || baseline === target` 的互换按钮并在 `change(a, b)` 对 `a === baseline && b === target` 早退，保持无改动摘要、加载态、错误重试态与失权态不擦除，0 多余请求，异版互换与回真实底稿、关闭重开均正常。
  - **`EditDialog` `choose`/`select` 401 vs 403/503**：**满足**。`web/EditDialog.tsx:81,100,148` 仅在 `error === 'unauthenticated'` 时触发 `logout()`，403/503 留在弹窗内并可恢复。
  - **`BC_CONTINUE_READONLY=1` 详情卡片入口**：**满足**。`web/Workspace.tsx:94-98` 在暂停期切换为「追加正文」（`kind: 'append'`），保留 B02 追加同时阻断新续改与新续改授权。
  - **后端契约、双侧权限、无损差异、恢复与迁移**：与 F50-A1..A3、F53-A1..A3、S16-A1..A6 一致。
- **(a) 缺失或部分实现（非阻断：1 项）**：
  1. `web/Workspace.tsx:196-205`：`Workspace.open()`（用于目录点击和私聊消息「回复」/「继续修改 Vn」）在收到 `401 unauthenticated` 时仅提示「无法打开任务，请重试」而未调用 `logout()`，不会清空页面此前已渲染的私人标题/消息 DOM（服务端仍严格 401 拒绝、无新数据泄露；与 `Compare.tsx:68` 和 `EditDialog.tsx:81,100,148` 不一致）。
- **(b) 范围外改动（Scope Creep）**：**0 项**。`6229ca85..ed2c703e` 全部改动严格限定于退修 1 与两项非阻断观察。
- **(c) 实现边缘问题（非阻断：2 项）**：
  1. `web/EditDialog.tsx:79`：`instruction: whole ? ending || '选择旧稿' : instruction` 未对 `ending` 做 `.trim()`，若用户仅输入纯空格后点击「重新选择」，会向 `task.choose` 发送非法空白指令返回 `400 invalid`，因 `selected` 已清空且输入框卸载，弹窗内重复点「重新选择」将持续失败直至关闭弹窗。
  2. `web/Workspace.tsx:207-211,299-300` 与 `web/EditDialog.tsx:217-229,237`：在 `BC_CONTINUE_READONLY=1` 期间，若私聊输入框已有非空文本再点击历史消息条的「继续修改 Vn」，会以非空 `ending` 进入 `kind: 'whole'`，此时「整稿修改要求」与「或追加的正文」同时隐藏且确认按钮禁用，需取消并清空私聊框或从任务详情页点击「追加正文」。
- **Spec 轴小结**：**3 项非阻断观察（0 项阻断，1 项部分一致、0 项范围外、2 项边缘交互）**；本轴最显著问题为 **Finding (a)-1（`Workspace.open()` 未在 401 时调用 `logout()` 清理已渲染私稿 DOM）**。

> **双轴汇总一行结论**：Standards 轴 0 硬违规 / 6 判断（最显著：401 登出逐点重复），Spec 轴 0 阻断 / 3 非阻断观察（最显著：`Workspace.open()` 401 未登出清 DOM）；两轴均无阻断本轮退修签收的问题。

---

## 3. 独立动态实测结果（全新合成身份与数据，不复用初验结果）

| # | 独立复核项 | 脚本与证据文件 | 退出码 | 核心结果与计数 |
|---|---|---|---|---|
| 1 | **HTTP / 真实 CLI / 真实 stdio MCP 三端双侧对比授权与失权零泄露（F53-A1..A3、S16-A2）** | `scripts/rev1-auth-tri-entry.ts`<br>`rev1-auth-tri-entry.json`、`run-1-auth.log` | `0` | **PASS**。MCP `tools/list` 精确 22 项（与契约全对齐）；全新 6 版分叉任务（各版独立正文与附注哨兵）+ 同名任务 + 异文件名任务 + 跨账号任务；共 **79 次三端全对齐检查**（单侧缺权、左/右/隐式底稿撤权、真实挂钟 1,200ms 过期等待 1,350ms、换主助手 `writer->reader->writer` ABA、`forbidden > pending` 双向优先级、助手/他号自批拒绝、本人拒批永久失效、9 类非 compare 授权防扩权、compare 授权防 read/download/continue/shorten/finalize/append/revise、跨号/跨任务/错 `fileId`/`noteId` 冒充/异文件名/`left+baseGrantId` 返回 `invalid`、临时会话 `session.open` 与 `session.logout` 后 401），HTTP/CLI/MCP JSON 完全一致，**0 哨兵泄露**，**9 张业务表 0 写入**，服务出站观测 0 连接。 |
| 2 | **差异算法无损重建与 1M 单元边界（F53-A2..A3）** | `scripts/rev1-diff-lossless.ts`<br>`rev1-diff-lossless.json`、`run-2-diff.log` | `0` | **PASS**。覆盖 V1 `no_base`、同版 `same`（LF/CRLF）、无/单/双末尾换行、CRLF/CR 混合、Emoji 与 ZWJ 组合（`👨‍👩‍👧‍👦`/`👩‍🚀`/`🏳️‍🌈👍🏽`）、重复段、空行、纯增、纯删、替换、正反互换对称性、以及 **1,060 行（5 公共头 + 1,050 差异中段 + 5 公共尾，1,104,601 格 > 1,000,000）安全 3 块回退（`same` / `replace` / `same`）**。共 **17 组三端校验**，每组左右拼接后 UTF-8 SHA-256 逐字节精确还原，附注哨兵 **0 出现**，**全部 15 张 SQLite 表哈希与行数 0 改动**，0 外连。 |
| 3 | **`task.continue` 精确授权、`BC_CONTINUE_READONLY=1` 与 S16 零外部副作用** | `scripts/rev1-continue-readonly-s16.ts`<br>`rev1-continue-readonly-s16.json`、`run-3-continue.log` | `0` | **PASS**。8 字段篡改（`taskId`/`baseVersionId`/`sourceId`/`fileId`/`expectedLatestVersionId`/`instruction`/`requestKey`/`helper` 及本人借助手授权）全部三端 `403 forbidden` 且 0 写库；8 类模糊/无效指令（问句/否定/附带条件/无引号/同结尾无操作/纯空白/风格化模糊/引号内换行）全部三端 `422 clarify` 且 0 写库；同键跨三端重放（含推进至 V7 后重放 V6）返回原回执；同键异参/跨操作返回 `409 conflict`；撤权后重放 `403`、临时会话注销后重放 `401`；`BC_CONTINUE_READONLY=1` 重启后 `task.read.continuationPaused=true`，阻断本人与预签助手的新 `task.continue` 及新 `continue` 授权，同时完整保留旧回执重放、owner/helper `task.compare`、`task.download` 与 B02 `task.append`（从 V3 生成 V9，个人定稿保持 V3）。停服后独立只读 SQLite 核账：**15 张表、`integrity_check=ok`、`foreign_key_check=[]`、3 笔续改回执全一致、两次启动出站观测均 0 连接**。 |
| 4 | **真实 Chrome 迟到响应、失权状态与 `EditDialog choose/select` 401 vs 403/503 隔离** | `scripts/rev1-chrome-races-and-auth.ts`<br>`rev1-chrome-races-and-auth.json`、`run-4-chrome.log`、`chrome-shots/*.png`（6 张） | `0` | **PASS**（真实 Google Chrome `159.0.8154.108`，全部门控均设 ≤5s 超时保护）。验证：(a) 对比加载态（`正在核对两版…`、0 残留 `del`/`ins`），挂起显式 V2→V6 与**隐式底稿（POST 体省略 `left`）** V3→V6 后切换目标再放行，迟到成功响应均被丢弃；(b) HTTP 503 与 `route.abort('failed')` 均显示可重试提示、不登出且点击「重试对比」恢复；(c) 迟到 403 被忽略，活动 403 显示不可重试权限提示、与 503 清晰区分、不登出且换版可恢复；(d) 挂起 401 时按 `Esc` 关闭丢弃迟到 401 不误登出，活动状态下真实 `session.logout` 触发 401 立即登出且 DOM 0 私有标题/正文残留；(e) `EditDialog` 的 `choose()`（同时覆盖 `task.choose` 与 `task.list` 两条分支）与 `select()`（`task.read`）在收到 403/503/`abort` 时均保持登录、展示非登录失效告警并可恢复，在真实 `session.logout` 导致 401 时立即登出且私稿标题/DOM 清零。全程 **0 外部非回环请求、0 `pageerror`、9 张业务表 0 写入、0 服务出站连接**。 |

---

## 4. 未测范围、模拟说明与资源清理

- **本复核员未测/分工外范围**：
  - 高并发正式压测（由常驻 QA 在全部复核员释放后独占执行）。
  - 双进程写回执前故障/B03 旧修/四代旧库升级回退（属独立复核员 #2 专属范围）。
  - 桌面/窄屏双屏同版互换端到端与 F50 三入口全链路（属独立复核员 #3 专属范围）。
  - 云端 PostgreSQL、真实移动设备与外网/真实外部模型（本机仅 SQLite WAL 回环实测）。
- **模拟边界说明**：
  - 脚本 4 中使用 Playwright `page.route` 注入确定性的请求挂起、HTTP 503、`route.abort('failed')`、HTTP 403 以及 Esc 门控下的迟到 401，用于复现网络竞态与错误隔离；所有真实登出 401 测试均通过先向真实服务端调用 `POST /api/v1/session.logout` 使会话失效、再放行真实请求由服务端返回 HTTP 401 完成。
  - 脚本 1/2/3 中各版附注哨兵、异文件名及 1,060 行测试正文在建站后直接写入一次性隔离 SQLite 夹具（应用契约不提供直接改写历史附注或文件名的写接口）。
- **资源与凭据清理核实**：
  - 临时站点目录 `r1-rev1-evidence/tmp-sites/` 已彻底删除；`find` 扫描整个证据目录确认 **0 个 `*.token`、0 个 `*.sqlite*`**。
  - 脱敏扫描证据目录输出文件（`.json`、`.log`、`.md`）：凭据正则与敏感字样扫描均 **0 命中**。
  - 残留进程核对：0 个残留 Node/Chrome 进程；2 个 `code-review` 子代理已全部终止释放（0 活跃子代理）。
  - 正式仓库 `../../../..` 与隔离副本 `repo-r1-rev1` 经 `git archive ed2c703e` 复核均未被修改。
