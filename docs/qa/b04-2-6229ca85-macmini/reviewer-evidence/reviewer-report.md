# BotCamp B04.2 独立初验复核报告

## 1. 复核元数据与执行边界

| 字段 | 实际记录 |
| --- | --- |
| 复核版本 / 冻结提交 | `6229ca853283db442dacc4eb7e17c3c6f0cc041c`（对比基线 `99253dd46f845ede318ad71ec2e33a19adbd8ec7`） |
| 复核模式与身份 | 本机 Orca 托管独立复核员（`orca_session_id:ref-redacted`，`task-redacted`，`ctx-redacted`） |
| 实际模型与推理档 | `model=gemini-4-neon`，`effort=xhigh`（Gemini Neon XHigh） |
| 并发/子代理拆分 | 0（全程独立单人完成，未派生任何子代理或 Swarm 成员，不与另外两名独立复核员范围重叠） |
| 隔离代码副本 | `../../b04-2-6229ca85-macmini/repo-reviewer`（未改动任何产品源码） |
| 源仓库保护 | 未读写 `../../../..` |
| 实测运行环境 | Node `v24.23.0`、pnpm `10.34.9`、真实 Google Chrome `159.0.8154.108`（Playwright `channel: 'chrome'`） |
| 综合复核结论 | **通过（无阻塞性产品缺陷；记录 5 项 Standards 判断性建议与 3 项非阻塞 Spec/契约观察项）** |

## 2. 实际查阅与运用的约定及技能清单

1. `../../../handoffs/BotCamp-施工与技能约定.md`：开工前核实可读；按约定严格保持只读不改产品代码、限定 SQLite 个人版范围、记录实际调用技能。
2. `../../../handoffs/QA-交验执行约定.md`：开工前核实可读；如实登记模型/推理档、隔离目录、独立核账、退出清理与零残留进程证据。
3. `$HOME/.agents/skills/code-review/SKILL.md`：开工前核实可读；按双轴（`Standards` / `Spec`）对 `99253dd4..6229ca85` 关键生产改动执行静态核对，严格遵守不额外派两名子代理、不合并或跨轴重排的纪律。
4. `$HOME/.agents/skills/diagnosing-bugs/SKILL.md`：在 `verify-continue-ledger.mjs` 首次运行失败时按需查阅；通过最小独立复现（直接探测 `endingRange`/`replaceEnding`）快速隔离并证实产品实现无误、失败系测试脚本自身断言缺陷。

---

## 3. 双轴静态代码核对（`99253dd4..6229ca85`）

重点核对文件：`src/continuation.ts`、`src/difference.ts`、`packages/contracts/draft.ts`、`packages/contracts/index.ts`、`src/schema.ts`、`src/revision.ts`、`web/Compare.tsx`、`web/EditDialog.tsx`（及联动的 `src/service.ts`、`src/delivery.ts`、`src/history.ts`、`src/mcp.ts`、`web/Workspace.tsx`）。

依据仓库文档标准（`AGENTS.md`、`README.md`、`tsconfig.json`）与 `code-review` 技能的 Fowler 坏味道基线，两轴独立报告如下（不合并、不跨轴重排）：

### Standards

未发现违反仓库文档标准的硬性违规（0 hard violations）；识别以下 5 项判断性代码味道 / 维护性建议（judgement calls）：

1. **[Duplicated Code — Judgement Call]** `packages/contracts/draft.ts:11-22` 与 `src/delivery.ts:22-34`：
   - `endingRange()` 与 `shorten()` 重复实现了末句边界扫描循环（`/([。！？!?；;]+[”’」』）"]*)|[\p{L}\p{N}]+/gu` 与 `/([\n。！？!?；;]+[”’」』）]*)|[\p{L}\p{N}]+/gu`），且闭合引号字符集存在轻微差异（`endingRange` 包含 ASCII `"` 而 `shorten` 不含）。
2. **[Positional INSERT Coupling — Judgement Call]** `src/continuation.ts:101`、`src/revision.ts:195`（对比 `src/delivery.ts:142`）：
   - `INSERT INTO draft_actions VALUES (?,?,?,?,NULL,?)` 与 `INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,'processing',NULL,?)` 隐式依赖 `src/schema.ts:218-219` 通过 `ALTER TABLE ... ADD COLUMN expected` 将 `expected` 置于末列；而 `src/delivery.ts:142` 已显式列名插入。后续 schema 演进时显式列名更稳健。
3. **[Repeated Switches / Divergent Change — Judgement Call]** `web/EditDialog.tsx:45-68, 120-165, 180-238`：
   - 单个弹窗组件通过 `command`、`moving`、`whole`、`writing`、`replacing`、`replying` 六个交叉布尔旗标和多层三元表达式复用 5 种动作类型，状态分支耦合度上升。
4. **[Minor Boundary Guard — Judgement Call]** `src/difference.ts:21`：
   - `while (start < endA && a[start] === b[start]) start++` 省略了 `start < endB` 检查；因 `a[start]` 恒为非空字符串且 JS 越界读取返回 `undefined`，当前运行安全，但补齐 `start < endB` 更清晰直观。
5. **[Minor Resource Hygiene — Judgement Call]** `web/Compare.tsx:58-76`：
   - `useEffect` 通过闭包变量 `active = false` 严密屏蔽了迟到响应覆盖 UI（实测完全有效），但未向 `call()` 传递 `AbortController` 主动中止已被替代的在途 `fetch`。

### Spec

未发现阻塞验收的规格缺失或错误实现（0 blocking failures）；识别以下 2 项低优先级非阻塞规格差异与 1 项契约样例说明：

1. **[Partial Behaviour — Non-blocking]** `web/Workspace.tsx:84`（对照 `README.md` B04.2：「旧有追加、选区修改和个人定稿分别沿用已有规则」）：
   - 当设置 `BC_CONTINUE_READONLY=1` 时，`task.read` 返回 `continuationPaused: true`。`web/EditDialog.tsx:207-219` 本身已能优雅停用「整稿修改要求」同时保留「或追加的正文」（`task.append`）；但 `web/Workspace.tsx:84` 在任务详情卡片中直接隐藏了 `{!draft.continuationPaused && <button ...>继续修改</button>}`，导致只读暂停改结尾期间无法从任务详情页直接发起 B02 追加（私聊侧「续写原稿」按钮及 `task.append` 接口不受影响）。
2. **[Inconsistent Error Handling — Non-blocking]** `web/EditDialog.tsx:82-104`（对照 `web/EditDialog.tsx:145` 与 `web/Compare.tsx:66`）：
   - `EditDialog.confirm()` 与 `Compare.tsx` 在收到 `error: 'unauthenticated'` 时都会触发 `logout()` 退回登录页，而 `EditDialog.choose()` 与 `EditDialog.select()` 收到 `unauthenticated` 时仅显示通用连接/过期错误，未统一退出登录。
3. **[Contract Sample Coverage — Info]** `packages/contracts/index.ts:151`：
   - `samples['task.compare'].success` 使用的是 `{ ...ok, status: 'no_base' }` 而非 `compared` 投影样例（`compared` 的运行时 Zod 契约校验完整且已在三入口实测通过）。

**One-line summary:** Standards: 0 hard violations, 5 judgement calls (worst: Repeated Switches / Divergent Change in `web/EditDialog.tsx`); Spec: 0 blocking failures, 3 non-blocking/info notes (worst: `web/Workspace.tsx:84` hiding task-detail `继续修改` button during `BC_CONTINUE_READONLY=1`, masking task-detail B02 append entry).

---

## 4. 独立动态复核结果与证据

所有复核脚本均完全独立编写（不复跑或依赖 Dev `tests/`），保存在 `../../b04-2-6229ca85-macmini/reviewer-evidence/scripts/`，使用全新合成数据与一次性隔离 SQLite 站点，仅监听 `127.0.0.1` 随机端口。

### 4.1 构建验证

- 命令：`cd ../../b04-2-6229ca85-macmini/repo-reviewer && pnpm build`
- 退出码：`0`
- 结果：`tsc --noEmit` 零错误，`vite build` 483ms 产成 `dist/index.html` 与资源包。

### 4.2 双侧对比授权与失权零泄露（F53-A1..A3、S16-A2，HTTP + 真实 CLI + 真实 stdio MCP）

- 命令：`node ../../b04-2-6229ca85-macmini/reviewer-evidence/scripts/verify-compare-auth.mjs`
- 退出码：`0`（10/10 断言组通过）
- 覆盖与证据：
  1. `mcp-tools-list`：真实 stdio MCP `tools/list` 暴露全部 22 项工具，含 `task.compare`、`task.continue`。
  2. `single-side-missing-auth`：基于全新合成 6 版分叉任务（`V1 -> V2 -> V3(个人定稿) -> V4(选区改稿) -> V5(源自 V2) -> V6(源自 V3 改结尾)`，各版正文与附注独立哨兵），测试仅授右侧缺左侧/缺 `baseGrantId`、仅授左侧缺右侧、传入相邻版 V5 授权冒充 V6 底稿 —— 三入口全部返回 `forbidden`，绝不退回相邻版，零正文/附注/`sourceNumber` 泄露，DB 零写。
  3. `dual-side-positive-and-no-parent-leak`：双侧均授 `compare` 后，默认对比（`right=V6 + baseGrantId=V3`）返回 `compared` 且 `sourceNumber=3`、UTF-8 SHA-256 逐字节还原一致；助手自选对比 `V2 -> V6` 成功返回 `compared` 且不返回未授权真实底稿 `sourceNumber`（防止泄露 V3），附注哨兵零出现，DB 零写。
  4. `revoke-left-and-right`：`grant.revoke` 撤左侧、撤右侧后，显式与 `baseGrantId` 模式在三入口全部即刻 `forbidden`，零泄露、0 写。
  5. `expiry-left-and-right`：左侧过期 + 右侧有效、右侧过期 + 左侧有效，三入口全部 `forbidden`，零泄露、0 写。
  6. `assistant-switch-invalidation`：`assistant.switch` 将主助手由 `writer` 换为 `reader` 再换回 `writer`，原 epoch 授权永久 `forbidden`，零泄露、0 写。
  7. `pending-grant-lifecycle`：一侧 `pending:true` + 另一侧已批 -> 三入口返回 `pending` 且零泄露；一侧 `pending:true` + 另一侧无权或已撤销 -> 三入口先返 `forbidden`（不暴露 `pending`）；助手自批 `grant.decide` 被拒；本人拒绝（`approve:false`）后永久失效且不可再批；本人批准（`approve:true`）后方可执行对比。
  8. `no-privilege-escalation`：`read`/`download`/`finalize`/`shorten`/`revise`/`append`/`continue` 7 类授权均无法用于 `task.compare`（右侧或 `baseGrantId` 均 `forbidden`）；`compare` 授权亦无法用于 `task.read`/`task.download`/`task.continue`。
  9. `isolation-spoofing-invalid-logout`：跨账号甲乙隔离、未授权 `none` 冒用 `writer` 授权、错配 `fileId`、`noteId` 冒充 `fileId`（含 `grant.issue` 阶段）、跨任务 `versionId`/`fileId`、同任务不同 `filename`（`正文.txt` vs `分镜.txt`）全部拒绝；同时传 `left` 与 `baseGrantId` 三入口返 `invalid`；本人临时会话 `session.logout` 后三入口全 `unauthenticated`。
  10. `sqlite-zero-business-delta`：全阶段对比及所有拒绝操作前后，SQLite 全部 9 张业务表行增量为 `0` 且逐表 SHA-256 完全一致，`PRAGMA integrity_check=ok`，`PRAGMA foreign_key_check=[]`。

### 4.3 差异算法无损还原与边界对抗（F53-A2..A3，HTTP + 真实 CLI + 真实 stdio MCP）

- 命令：`node ../../b04-2-6229ca85-macmini/reviewer-evidence/scripts/verify-diff-edges.mjs`
- 退出码：`0`（9/9 断言组通过）
- 覆盖与证据：
  1. `v1-no-base`：V1 省略 `left` 在三入口稳定返回 `status: 'no_base'`。
  2. `emoji-zwj-repeated-paragraphs`：含 `🏕️👨‍👩‍👧‍👦🏳️‍🌈`、连续空行 `\n\n`、重复段落文本，三入口还原 UTF-8 字节 SHA-256 100% 匹配，无代理对截断。
  3. `trailing-newline-variants`：无末尾换行 / 单 `\n` / 双 `\n\n` 两两对比逐字节精确还原。
  4. `pure-insert-lines`、`pure-delete-lines`、`replace-and-swapped-sides`：纯新增、纯删除、替换（含 `\r\n` 与 `\r`）及左右互换对比均逐字节 SHA-256 一致。
  5. `identical-versions-same`：V3 vs V3 返回单个 `kind: 'same'` 片段，SHA-256 一致。
  6. `large-matrix-fallback-and-lcs`：1,060 行大文稿（5 行公共前缀 + 1,050 行差异中段 + 5 行公共后缀，矩阵 `1051×1051 = 1,104,601 > 1,000,000` 格）精确触发 3 块回退 `[same, replace, same]`，三入口 SHA-256 逐字节还原一致；300 行中等文稿正常走 LCS 且精确还原。
  7. `zero-side-effects-after-all-diffs`：全部 `files.note` 哨兵零泄露至 `changes`；对比前后历史版本、来源、署名、`personalFinal` 及 SQLite 全部 15 表 SHA-256 零变动。

### 4.4 旧稿续改、独立只读核账、只读开关与 S16 零外部副作用（F50-A1..A3、S16-A3/A6）

- 命令：`node ../../b04-2-6229ca85-macmini/reviewer-evidence/scripts/verify-continue-ledger.mjs`
- 退出码：`0`（8/8 断言组通过）
- 覆盖与证据：
  1. `continue-exact-grant-binding`：对 `continue` 授权逐一篡改 `taskId`/`baseVersionId`/`sourceId`/`fileId`/`noteId`/`expectedLatestVersionId`/`instruction`/`requestKey` 共 8 项，三入口全部 `forbidden` 且业务表 0 写。
  2. `continue-replay-cross-entry-and-after-v7`：助手从 V3 改结尾生成 V6，验证英文句点 `Version 2.0`、整理器编号 `1. `、上文重复句、尾随空格与 `\n\n` 及 V3 附注完全保留；单次续改精确行增量 `messages +2, versions +1, files +1, progress +1, draft_actions +1, receipts +1`；同键跨 HTTP/CLI/MCP 重放及推进到 V7 后重放 V6 原键均返回原回执且 0 写，`personalFinal` 保持 V3。
  3. `continue-same-key-conflict`：同 `requestKey` 改指令、换底稿、跨动作（`task.note`）均在三入口返回 `conflict` 且 0 写。
  4. `revoked-and-logged-out-replay-refused`：撤销授权后原键重放返 `forbidden`、临时会话 `session.logout` 后原键重放返 `unauthenticated`，三入口一致且零回执/正文泄露。
  5. `clarify-and-invalid-instructions`：问句、空引号、引号内换行、附加额外文本、模糊要求、与原结尾相同 7 类输入全返 `clarify`；纯空白字符串由契约层返 `invalid`，均 0 写。
  6. `continue-readonly-toggle`：`BC_CONTINUE_READONLY=1` 重启后，`task.read` 带 `continuationPaused: true`；新续改（含本人及暂停前预发但未执行的助手授权）与新 `continue` 授权全部被拒 `forbidden`；既有 V7/V9 回执重放、历史读取、下载、对比、新 `compare` 授权与 `task.finalize` 全部正常可用。
  7. `independent-readonly-sqlite-audit`：停服后独立只读检查 `PRAGMA integrity_check=ok`、`PRAGMA foreign_key_check=[]`、仅 15 张业务表（无任何影子/外发/计费表）、全部 4 笔 `continue` 写入与客户端独立预期 SHA-256 账本逐笔精确一致。
  8. `s16-zero-outbound-network`：服务进程挂接被动出站观测钩子（`net.connect`/`dns.lookup`/`http(s).request`/`fetch`）并做 2 次 `lsof -nP -a -p <pid> -i` 快照，全程非回环出站事件为 `0`。

### 4.5 快速换版与迟到响应隔离（F53、S16-A4，真实 Google Chrome）

- 命令：`node ../../b04-2-6229ca85-macmini/reviewer-evidence/scripts/verify-chrome-compare.mjs`
- 退出码：`0`（6/6 断言组通过，真实 Google Chrome `159.0.8154.108`）
- 覆盖与证据：
  1. `chrome-default-v3-to-v6`：打开 V6「改动对比」默认显示 `原底稿 V3 → V6 · V6 基于 V3`，差异正文精确展示 V3->V6 结尾替换且不含 `CHROME_NOTE_V*` 附注哨兵。
  2. `chrome-race-v2v5-held-then-v1v4`：触发 `V2 → V5` 并路由挂起响应（同时证实 `Compare.tsx` 因 V5 底稿为 V2 正确省略请求体 `left` 字段），加载期间清空旧差异显示「正在核对两版…」；挂起期间迅速切换至 `V1 → V4` 并立即放行确认显示 `自选 V1 → V4 · V4 基于 V3`；随后放行较早挂起的 `V2 → V5` 迟到响应并静置观察 450ms，界面严格维持 `V1 → V4`，无闪回、无残留 V5 差异。
  3. `chrome-race-return-v3v6-and-controls`：再次挂起 `V2 → V5` 后迅速切回 `V3 → V6` 并放行迟到响应，界面严格维持 `原底稿 V3 → V6`；另实测「与原稿对比」与「互换左右版本」按钮切换无误。
  4. `chrome-network-503-and-abort-retry`：先后注入 HTTP `503` 与 `route.abort('failed')`，均立即清空旧差异并显示「对比中断，请检查连接。」与「重试对比」按钮；恢复后点击「重试对比」正常呈现差异。
  5. `chrome-late-403-401-esc-and-logout`：挂起迟到 `403` 在切换到新版本后被安全忽略；活动 `403` 清空旧差异并展示权限提示；在挂起 `401` 期间按 `Escape` 关闭对比弹窗后放行迟到 `401`，页面稳定留在任务视图且弹窗保持关闭；活动 `401` 立即执行 `logout()` 退回登录页且 DOM 零残留稿件文本。
  6. `chrome-zero-side-effects-and-network`：浏览器全程 0 外部域名请求、0 `pageerror`，服务端 0 非回环出站事件，SQLite 9 张业务表行增量为 `0` 且逐表 SHA-256 与进站前完全一致。

---

## 5. 首次运行异常与根因隔离记录

复核期间共遇到 2 次首次运行失败，均已定位为独立测试脚本自身缺陷，**均非产品代码缺陷**：

1. **`verify-continue-ledger.mjs` 首次运行失败（退出码 1）**：
   - 现象：`Expected English period, numbering, trailing spaces & \n\n preserved` 断言失败。
   - 诊断（按 `diagnosing-bugs/SKILL.md` 构造最小单行复现）：直接执行 `endingRange`/`replaceEnding` 证实产品精确替换末行末句（`start=64, end=70`）并完整保留上文第 2 行重复句、英文句点、编号、尾随空格与 `\n\n`；失败原因是脚本初版使用 `String.prototype.replace` 误替换了上文首次出现的同句。
   - 修正与复跑：脚本改为 `lastIndexOf` 精确替换（并显式断言上文重复句未变），复跑退出码 `0`（8/8 通过）。
2. **`verify-chrome-compare.mjs` 首次运行在 `seenV2V5.promise` 挂起**：
   - 现象：脚本等待 `V2 → V5` 请求拦截句柄超 10 分钟未触发（协调者协助终止挂起进程）。
   - 根因：合成任务中 V5 的真实底稿即为 V2，`web/Compare.tsx` 按契约在 `manual=false` 时省略请求体中的 `left` 字段以触发服务端隐式底稿核验，而脚本初版硬编码匹配 `body.left?.versionId === verByNum[2]` 且未加超时保护。
   - 修正与复跑：修正拦截条件并显式断言 `body.left === undefined`，为全部异步门控补充 5 秒超时保护，清理残留临时站点后复跑 8 秒内完成、退出码 `0`（6/6 通过）。

---

## 6. 密钥脱敏、目录清理与零残留进程确认

- 临时 SQLite 站点目录（`site-auth-*`、`site-diff-*`、`site-continue-*`、`site-chrome-*`）与所有 `*.token` 文件已全部删除，经全量目录检索确认 0 残留。
- 经进程表检查（`ps -axo pid,ppid,command | grep -E 'repo-reviewer|reviewer-evidence'`）确认 0 残留 Node/Chrome/MCP/HTTP 子进程。
- 全量产物与脚本（`reviewer-report.md`、`reviewer-summary.json`、`scripts/*.mjs`、`result-*.json`）经密钥正则扫描（64 位十六进制 token / `Bearer ` / 开发登录码）确认 0 明文凭据泄露。
