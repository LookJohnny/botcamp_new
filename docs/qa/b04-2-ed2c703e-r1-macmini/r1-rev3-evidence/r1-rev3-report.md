# B04.2 第 1 轮复验 · 独立复核任务 #3 报告（新冻结提交 `ed2c703e`）

## 1. 结论与执行摘要

- **裁决**：**PASS（全部通过，0 阻断缺陷，0 页面异常，0 外部请求，0 业务误写）**
- **受测冻结提交**：`ed2c703e0c77c6e55f036d225349065657870b11`（唯一父提交 `6229ca853283db442dacc4eb7e17c3c6f0cc041c`，树 `6501d562ecc7e3be808c58cb32745ab3dc8e918d`）
- **隔离副本核验**：`../../b04-2-ed2c703e-r1-macmini/repo-r1-rev3` 全部 71 个受跟踪文件逐一与冻结树比对 **0 差异**；`pnpm build`（`tsc --noEmit && vite build`）退出码 `0`。
- **执行角色与配置**：独立复核员 #3，实际模式为托管独立复核单员直跑（未派生额外子任务），模型 `gemini-4-neon`，推理档 `xhigh`。
- **真实运行环境**：macOS（Mac mini），Node `v24.23.0`，pnpm `10.34.9`，真实 Google Chrome `159.0.8154.108`（`channel: 'chrome'`），双屏配置为桌面 `1440×900`（鼠标）与窄屏 `375×812`（触控模拟 `isMobile: true, hasTouch: true`），全部站点绑定 `127.0.0.1:0`、本机一次性 SQLite WAL，并加载 `tests/b041-observer.ts` 验证服务端 0 对外连接。

## 2. 必读依据与技能记录

开测前已逐一核实可读并遵守：
1. `../../../handoffs/BotCamp-施工与技能约定.md`
2. `../../../handoffs/QA-交验执行约定.md`
3. `$HOME/.agents/skills/code-review/SKILL.md`
4. 初验缺陷只读参考：`../../b04-2-6229ca85-macmini/evidence/bug-repro-b042-f53-01/qa-repro-result.json` 与工作区 `../../../../team/当前任务.md`

**实际采用技能**：
- **`code-review`**：对 `6229ca85..ed2c703e` 全部 6 个变更文件执行 **Standards（规范与代码味道）** 与 **Spec（需求覆盖与边界）** 双轴审查：
  - **Standards 轴**：`web/Compare.tsx`（+2/-1）、`web/EditDialog.tsx`（+2）、`web/Workspace.tsx`（+5/-2）及 3 个浏览器测试文件风格与原仓一致，改动最小且无多余抽象或重复代码，0 规范违背，0 需修正坏味道。
  - **Spec 轴**：完整覆盖 BUG-B042-F53-01（同版禁用互换 + `change()` 同对早退守卫）、`BC_CONTINUE_READONLY=1` 保留旧版追加正文入口、`EditDialog` `choose()`/`select()` 真实 401 清理会话退出并区分 403/断网；0 缺漏、0 越界重构。同时借由静态审查额外派生出 `V3 → V3` 加载中与 403 态互换对抗、以及 `EditDialog.choose()` 中 `task.list`（补充资料入口）的 401/403 实测用例。
- 未触发异常，故未调用 `diagnosing-bugs`。

## 3. 独立复核清单实测结果

所有测试均在全新隔离脚本中从零执行，不复用初验结果。

| 复核项 | 独立脚本 / 交叉验证命令 | 桌面 1440×900 | 窄屏 375×812 | 退出码 | 关键量化证据 |
| --- | --- | --- | --- | --- | --- |
| 0. 隔离副本构建 | `pnpm build` | N/A | N/A | `0` | `tsc --noEmit` 与 `vite build`（445ms）均 0 错误 |
| 1. BUG-B042-F53-01 双屏正向修复与对比安全 | `scripts/01-bug-f53-01-dual-screen.ts` | PASS | PASS | `0` | 见 3.1 节；对比与拒绝窗口 SQLite 业务表 **0 写入** |
| 2. `BC_CONTINUE_READONLY=1` 双屏复验 | `scripts/02-readonly-dual-screen.ts` | PASS | PASS | `0` | 见 3.2 节；V3→V6 与空号 V1→V2 均仅 **1 次 `task.append`、0 次 `task.continue`** |
| 3. `EditDialog choose/select` 401 vs 403/断网 | `scripts/03-editdialog-auth-dual-screen.ts` | PASS | PASS | `0` | 见 3.3 节；3 条真实 401 均即时清 DOM 退登，7 组 403/abort/503 均不误退且恢复 |
| 4. F50 三入口与 F53 其余界面全边界 | `scripts/04-f50-f53-boundaries-dual-screen.ts` | PASS | PASS | `0` | 见 3.4 节；404 处差异长稿逐字节无损还原，0 横向溢出 |
| 5. 仓库浏览器回归交叉复核 | `node --test tests/b042-guards.browser.ts tests/b042.browser.ts` | PASS | PASS | `0` | 6/6 全通过，服务端 observer 0 对外连接 |

### 3.1 BUG-B042-F53-01 双屏正向修复断言（桌面 1440×900 鼠标 + 窄屏 375×812 触控）
- **空账号真实分叉版本链构建**：在双屏分别从空账号（SQLite 0 任务）通过真实 UI 生成含多行、空行、表情（`🎬`）、末尾换行（`\n`）的精确分叉稿件：
  - `V1 → V2 → V3[个人定稿] → V4[基于 V3 选区改稿：河边→山顶] → V5[基于 V2 追加正文] → V6[基于 V3 改写结尾：周五，一起开拍！]`，并在 SQLite 逐版校验 `base` 与 SHA-256 哈希完全吻合。
- **同版 `V2 → V2` 与 `V3 → V3` 严苛互换断言**：
  - `V2 → V2`：`.pair-caption` 显式显示 `自选 V2 → V2 · V2 基于 V1`，`.diff-summary` 显示 `正文无改动`，「与原稿对比」按钮可见，「互换左右版本」按钮 `isDisabled() === true`。连续 3 次尝试（`click({ force: true })` / `tap({ force: true })` 与真实坐标 `mouse.click` / `touchscreen.tap` 交替执行）：**额外 `task.compare` 请求 = 0**、`正在核对两版…` 出现次数 = 0、摘要/标题栏/「与原稿对比」按钮全部完整保留。点击「与原稿对比」立即恢复 `原底稿 V1 → V2 · V2 基于 V1` 且互换按钮重新启用。
  - `V3 → V3`：`.pair-caption` 显式显示 `自选 V3 → V3 · V3 基于 V2`，`.diff-summary` 显示 `正文无改动`，「与原稿对比」按钮可见，「互换左右版本」按钮 `isDisabled() === true`。初态、断网进入 `V3 → V3` 后「重试对比」恢复态、以及从 `V3 → V3` 断网切换至 V6 重试后再切回 `V3 → V3` 态下，每轮连续 3 次强制/真实坐标互换尝试均产生 **0 次 `task.compare` 请求**、0 卡加载态、全部元素保留。另额外验证了 `V3 → V3` **加载中** 与 **真实 403 拒绝态** 下的禁用与互换 0 请求安全。点击「与原稿对比」恢复 `原底稿 V2 → V3 · V3 基于 V2`。
- **异版互换反向增删与重开核权**：
  - 切换 `V3 → V6`：互换按钮重新启用（`isDisabled() === false`），原删 `收镜留白，等你的故事。↵\n`、原增 `周五，一起开拍！↵\n`；点击互换变为 `自选 V6 → V3 · V3 基于 V2`，删除变为 `周五，一起开拍！↵\n`、新增变为 `收镜留白，等你的故事。↵\n`（反向增删逐字精确互换）；点击「与原稿对比」回到 `原底稿 V2 → V3 · V3 基于 V2`。
  - 关闭弹窗再点「改动对比」：恢复默认 `原底稿 V3 → V6 · V6 基于 V3`，且真实新增 `1` 次 `task.compare` 核权请求。
- **加载态、迟到响应、403/401、换号乙零泄露与零写入**：
  - 加载态下清空旧差异并显示 `正在核对两版…`；挂起 `V2 → V6` 后切至 `V2 → V5` 待其返回再放行旧请求，`原底稿 V2 → V5 · V5 基于 V2` 未被迟到响应覆盖。
  - 对比内真实服务端 `403 forbidden` 显示拒绝告警、0 差异泄露、保持登录态且切版可恢复；真实 `session.logout` 引发的 `401` 立即退出至登录页，0 弹窗与 0 私稿残留；主动退出并重登本人乙后，页面为初始欢迎态，0 本人甲私稿/标题残留。
  - 对比及所有拒绝流程前后核查 SQLite 全部 11 张业务表（`tasks`/`versions`/`files`/`messages`/`progress`/`receipts`/`draft_actions`/`grants`/`approvals`/`revisions`/`revision_jobs`）计数与全表行哈希 **0 变更**。

### 3.2 `BC_CONTINUE_READONLY=1` 双屏界面复验
- **(a) 已有 V5 任务查看旧版 V3**：双屏任务详情卡片底栏清晰展示「追加正文」（而非隐藏，且无「继续修改」按钮）；点击打开「续写原稿」弹窗后无「整稿修改要求」输入框（`count === 0`）、保留「追加的正文」输入框；提交生成 V6 时全链路仅发出 **1 次 `task.append`、0 次 `task.continue`**，界面显示 `基于 V3 追加文字`，正文精确等于 `V3 正文 + "\n" + 追加正文`，个人定稿保持 V3。
- **(b) 空账号新建 V1 后直接追加生成 V2**：双屏均从 0 任务空账号提交首稿 V1，卡片展示「追加正文」，点击后无「整稿修改要求」，直接追加生成 V2（1 次 `task.append`、0 次 `task.continue`，来源为 V1）。
- **(c) 私聊改结尾被阻断与只读能力可用**：私聊输入 `「宣传片口播」第三版，把结尾改为『周五，一起开拍！』` 选定任务后，明确提示 `改写结尾已暂停，仍可查看历史与下载。`，确认按钮禁用且强点发出 0 次 `task.continue`；历史版本切换（V1/V3/V5/V6）、稿件下载（字节逐位校验一致）及改动对比（`原底稿 V3 → V6`，0 SQLite 写入）全部正常。

### 3.3 `EditDialog choose/select` 真实 401 vs 403 / 断网区分（双屏实测）
- **真实 401 组（真实 `POST /api/v1/session.logout` 令当前会话失效）**：
  - `choose()` 触发 `task.choose`（私聊「选择底稿」）：HTTP `401` → 立即退至登录页，弹窗数 0，DOM 零私稿/标题残留。
  - `choose()` 触发 `task.list`（私聊「补充资料」）：HTTP `401` → 立即退至登录页，弹窗数 0，DOM 零残留。
  - `select()` 触发 `task.read`（候选任务点击）：HTTP `401` → 立即退至登录页，弹窗数 0，DOM 零私稿/标题/弹窗残留。
- **对照组（不误退登录且可恢复）**：
  - `task.choose` 真实服务端 `403 forbidden`、网络 `abort`、HTTP `503 unavailable`：均在弹窗内显示 `暂时无法读取任务，请检查连接后重新选择。`，不退出登录，点击「重新选择」后恢复候选列表。
  - `task.read`（`select()`）真实服务端 `403 forbidden`（跨账号任务 ID 触发）、网络 `abort`、HTTP `503 unavailable`：均在弹窗内显示 `任务不可用或版本已更新，请重新选择。`，不退出登录，点击「重新选择」并重新点选候选任务后正常进入 V3 预览。
  - `task.list` 真实服务端 `403 forbidden`：不退出登录，显示告警并可通过「重新选择」恢复。
  - 全过程 SQLite 业务表 **0 写入**。

### 3.4 F50 三条真实入口与 F53 其余界面边界（双屏全量复跑）
- **入口 A（目录/版本列表「继续修改」）**：打开弹窗填要求后点击「取消」确认 SQLite **0 落库**；重新提交生成新版，确认 `method = '改写结尾'` 且含 `continuation`、不含 `selection`。
- **整稿续改 vs 选区改稿严格区分**：桌面鼠标拖选与窄屏 600ms 触控长按拖选均精确选中目标选区并经「回复」生成 `method = '选区改稿'`（含 `selection`、不含 `continuation`），与整稿改结尾严格区分。
- **入口 B（同源多版本消息「回复」）**：`准备最后两版`（关联 V4/V5）点击「回复」强制弹出 `这条原消息关联多版，请明确选择。`，下拉项 `['请选择','V4','V5']` 默认空值不猜选，未选版时确认按钮禁用，选 V4 后预览与原结尾提示同步切至 V4；单版本消息 `准备稿件 3`「回复」自动锁定 V3 并提交生成 V6，完整保留 `keep 3` 附注。
- **入口 C（自然语言指令）**：同名双任务 `宣传片口播` 完整展示两项候选不猜选；不存在版本 `第九版` 与 `V9` 均明确报错 `未找到第 9 版，请重新选择。`、下拉保持空值且**保留整稿修改要求**；并发另端抢先提交 V6 导致版本过期时，前端报 `底稿或最新版本已变化，要求已保留，请重新选择。` 且保留输入，点击「重新选择」后输入仍保留并顺利生成 V7。
- **F53 其余边界与布局**：V1 无底稿显示 `这是第一版，没有可比底稿。可在左侧自选一版。` 且互换禁用；200+ 段重复文本、空行、表情、末尾双换行长稿对比（404 处改动、>100 个删除块）经 API `changes` 逐字节无损还原左右两侧正文，界面不含附注 `keep `；全部 44 张截图在 `1440×900` 与 `375×812` 均通过 `documentElement.scrollWidth <= innerWidth` 及容器非溢出断言，且对 12 张代表性双屏截图进行目视复核，确认无溢出、无裁切、无重叠。`Esc` 关闭弹窗焦点正确回落，退出登录清空 DOM 与 `sessions` 表，全程 **0 外部请求、0 `pageerror`、0 服务端外连**。

## 4. 双屏截图清单与目视抽检

全部 44 张截图位于 `../../b04-2-ed2c703e-r1-macmini/r1-rev3-evidence/screenshots/`（桌面 1440×900 与窄屏 375×812 各 22 张，已对 12 张核心状态图执行目视检查，均无溢出/裁切/重叠）：

- **套件 01（BUG-B042-F53-01 双屏，12 张）**：`01-{desktop-1440,narrow-touch-375}-{01-default-v3-v6,02-v2-v2-after-3-swaps,03-v3-v3-after-offline-retry,04-v6-v3-reversed,05-compare-401-logged-out,06-actor-b-zero-leak}.png`
- **套件 02（`BC_CONTINUE_READONLY=1` 双屏，12 张）**：`02-{desktop-1440,narrow-touch-375}-{ro-01-v3-card,ro-02-append-dialog,ro-03-v6-created,ro-04-chat-continue-blocked,ro-05-compare-ok,ro-06-empty-v1-to-v2}.png`
- **套件 03（`EditDialog` 401 vs 403/503 双屏，10 张）**：`03-{desktop-1440,narrow-touch-375}-{auth-01-choose-401,auth-02-select-401,auth-03-choose-403-stay,auth-04-select-403-stay,auth-05-select-503-stay}.png`
- **套件 04（F50/F53 全边界与长稿对比双屏，10 张）**：`04-{desktop-1440,narrow-touch-375}-{edge-00-v1-no-base,edge-01-shared-source,edge-02-duplicate-titles,edge-03-stale-preserved,edge-04-long-diff}.png`

## 5. 资源清理、脱敏核查与未测边界

- **临时资源清理**：`r1-rev3-evidence/tmp-sites/` 已彻底删除；`r1-rev3-evidence` 与 `repo-r1-rev3` 下 `*.token` 与 `*.sqlite*` 文件均为 **0**；无残留 Chrome 或 Node 进程。
- **源码与正式目录保护**：`../../../..` 未发生任何写操作；`repo-r1-rev3` 全部 71 个受跟踪文件与提交 `ed2c703e` 0 差异。
- **脱敏扫描**：对 `r1-rev3-report.md`、`r1-rev3-summary.json` 及全部 `result-*.json` 扫描认证头与令牌环境变量关键字及 64 位十六进制凭据，**0 命中**。
- **未测范围声明**：本任务仅承担真实 Google Chrome 双屏修复与 F50/F53 界面对抗复核（本机 SQLite WAL），未包含千并发压测、CLI/MCP 跨端全量矩阵、四代升级回退及云标准版 PostgreSQL 17（由常驻 QA 及其他并行复核员覆盖）。
