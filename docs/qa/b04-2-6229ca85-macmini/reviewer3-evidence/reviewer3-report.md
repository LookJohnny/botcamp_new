# B04.2 独立复核报告 #3 · 真实 Chrome 三入口与 F53 界面边界对抗验证

## 1. 复核元数据与总体结论

- **复核员**：独立复核员 #3（常驻 QA 并行托管分派，非原生 Swarm；单员独立执行，未再派生子任务）
- **模型与推理档**：`gemini-4-neon`，推理档 `xhigh`（已按当前会话配置核实）
- **目标冻结提交**：`6229ca853283db442dacc4eb7e17c3c6f0cc041c`
  - 父提交：`99253dd46f845ede318ad71ec2e33a19adbd8ec7`
  - 树对象：`0071d9541d251864925a2ab6a5b7441ff0801765`
- **隔离工作副本**：`../../b04-2-6229ca85-macmini/repo-reviewer-3`（只读未改动源码，仅执行 `pnpm build`）
- **证据目录**：`../../b04-2-6229ca85-macmini/reviewer3-evidence`
- **运行环境**：macOS（Mac mini），Node `v24.23.0`，pnpm `10.34.9`，Playwright `1.66.1`，真实 Google Chrome `159.0.8154.108`（`channel: 'chrome'`），纯本机回环随机端口 `127.0.0.1:0`
- **总体裁决**：**发现 1 项真实产品缺陷（不建议直接签收，需退修 `web/Compare.tsx`）**
  - **F50 三条真实入口与交互保护（桌面 1440×900）**：**全部通过（7/7）**。入口 A、入口 B（同源多版选择）、入口 C（正常指令 / 同名任务歧义 / 不存在版本 第九版 & V9 / 切版与过期重选输入保留）及整稿续改与选区改稿区分均通过实测与 SQLite 逐笔核账。
  - **F53 改动对比界面对抗边界（桌面 1440×900 + 窄屏触控 375×812）**：**1 项真实产品缺陷（桌面与窄屏均 100% 复现）**，其余核心边界（无原底稿 V1、同版显示零改动、多行+空行+表情+末尾换行长稿渲染与无损还原、零横向溢出/零裁切/零重叠、关闭/Esc/退出登录零残留、对比全程 0 数据库写入、0 外部请求、0 pageerror）均通过。

---

## 2. 必读依据核实与实际采用技能

### 2.1 必读依据核实（开测前全部可读并核对）
1. `../../../handoffs/BotCamp-施工与技能约定.md` — 可读。
2. `../../../handoffs/QA-交验执行约定.md` — 可读。
3. `$HOME/.agents/skills/code-review/SKILL.md` 与 `$HOME/.agents/skills/diagnosing-bugs/SKILL.md` — 均已读取并实际应用。
4. 工作副本 `AGENTS.md`、`team/QA.md`、`web/Workspace.tsx`、`web/EditDialog.tsx`、`web/Compare.tsx`、`packages/contracts/draft.ts`（及关联 `web/SelectionReply.tsx`、`web/DraftActions.tsx`、`web/style.css`、`src/continuation.ts`、`src/difference.ts`）— 全部可读。
   - **路径说明**：`repo-reviewer-3` 为提交树导出副本，`team/当前任务.md` 属于 `.gitignore` 忽略文件因此未随树导出；已只读核阅 `../../../../team/当前任务.md` 并核对源仓库 `HEAD`/`HEAD^`/`HEAD^{tree}` 与冻结哈希完全一致（未做任何写入）。

### 2.2 实际采用技能及带来的检查/证据
- **`code-review`**：针对 `99253dd4..6229ca85` 的界面与契约变更（`web/Workspace.tsx`、`web/EditDialog.tsx`、`web/Compare.tsx`、`web/style.css`、`packages/contracts/draft.ts`）分 **Standards** 与 **Spec** 两轴独立静态审查（见第 3 节）。
- **`diagnosing-bugs`**：动态实测首次遇到两处异常后立即启用该技能：
  1. 针对首次失败（点击「关闭对比」瞬间断言计数为 7），构建 3 秒独立诊断脚本 `scripts/diag-compare-close.ts` 验证假设 H1 vs H2，证实为 HTML `<dialog>.close()` 按规范异步派发 `close` 事件触发 React `onClose`（50ms 内 DOM 彻底清空至 `innerHTML === ""`），排除假缺陷。
  2. 针对第二次失败（同版对比点击「互换左右版本」8 秒超时），定位到 `web/Compare.tsx:53,93` 真实缺陷，编写独立最小复现脚本 `scripts/repro-same-version-swap-bug.ts`，在真实 Chrome 159 中 100% 稳定复现并保存桌面/窄屏/独立复现 3 张截图证据。

---

## 3. 双轴代码审查（`code-review`：Standards / Spec 分轴报告）

### Standards
- **类型与构建规范**：`pnpm check`（`tsc --noEmit`）与 `vite build` 0 错误通过；组件均遵守项目既有的契约调用（`call`）、严格 Zod 校验、无障碍标签（`aria-label`、`role="alert"`/`role="status"`）和防竞态取消标记（`active`）。
- **启发式气味（判断项，非硬性违规）**：
  1. *Divergent Change / Repeated Switches*（`web/EditDialog.tsx`）：单个 `EditDialog` 组件通过 `whole`/`writing`/`moving`/`command`/`replacing` 布尔派生变量同时承接 5 类弹窗流程（`append`/`whole`/`note`/`move`/`command`），取消回填与条件渲染分支较密集。
  2. *Duplicated Handler / Label Ambiguity*（`web/Workspace.tsx:296-297`）：私聊记录中同一消息的「回复」与「继续修改 V{n}」绑定同一处理器 `open(message.originTaskId, message.versionId!, message.messageId)`；当历史消息关联多版（V4/V5）时，按钮文案显示「继续修改 V5」，点击后仍弹出多版本选择器要求显式选 V4 或 V5（安全地阻止了静默选错，但按钮文案略显误导）。

### Spec
- **硬性 Spec 缺陷（1 项）**：
  - 对应 `team/当前任务.md` F53 验收要求「独立切换左右版号……显示新增、删除、替换与无改动……比较、切换和退出均不得……异常」及本次边界要求「同版对比（如 V3 → V3）：明确展示零改动/无差异说明，无崩溃、无假高亮、零写库」。
  - `web/Compare.tsx:53-57` 的 `change(a, b)` 在 `a === baseline && b === target` 时仍无条件执行 `setAnswer(undefined)`，且第 93 行「互换左右版本」按钮仅在 `!left` 时禁用而未在 `baseline === target` 时禁用或跳过。用户在同版对比下点击「互换左右版本」会导致界面永久卡死在「正在核对两版…」且隐藏 `.pair-caption` 与「与原稿对比」按钮（详见第 4 节）。
- **细微 Spec 观察项（非阻断）**：
  1. `web/EditDialog.tsx:216`：入口 A 打开弹窗时，`.base pre` 立即展示 V3 完整正文，而 `.previous-ending`（「原结尾 · ...」）仅在用户输入匹配 `newEnding(ending)` 句式后才出现，未输入前不单独高亮原结尾预览。
  2. `web/Compare.tsx:85-88`：点击「关闭对比」按钮调用 `dialog.current?.close()`，依赖浏览器排队派发 `close` 事件后再通过 `onClose` 卸载内部 DOM（约一个事件循环任务后 `innerHTML` 归零），而非在按钮 `onClick` 中同步清空。
  3. 浏览器控制台遥测：由于站点响应头 `Content-Security-Policy: default-src 'self'` 未开启 `'unsafe-eval'`，`zod@4.2.0` 初始化时内部 `try { Function("") } catch {}` 探测会触发 1 条 Chrome CSP 控制台提示，且站点未提供 `/favicon.ico` 导致 1 条 404 资源提示；均为无害浏览器级遥测，0 未捕获异常。

**双轴汇总**：Standards 轴 0 项硬违规 / 2 项启发式判断项；Spec 轴 **1 项硬性缺陷**（最重：`web/Compare.tsx:53,93` 同版互换永久卡死） / 3 项非阻断观察项。

---

## 4. 真实产品缺陷完整记录（未修改任何产品代码）

### 缺陷 ID：`BUG-B042-F53-01`（高可见交互卡死）
- **标题**：F53 改动对比处于同版对比（如 `V3 → V3` / `V2 → V2`）时，点击「互换左右版本」按钮导致弹窗永久卡死在「正在核对两版…」
- **定位**：`web/Compare.tsx` 第 53–57 行（`change`）与第 93 行（`互换左右版本` 按钮）
- **根因分析**：
  ```tsx
  function change(a: string, b: string) {
    setAnswer(undefined)
    setBaseline(a)
    setTarget(b)
  }
  // 第 93 行：
  <button disabled={!left} aria-label="互换左右版本" onClick={() => change(target, baseline)}>
  ```
  当左右两侧为同一版本（`baseline === target`）时，`left` 非空故按钮仍处于可点击状态；点击后 `change(target, baseline)` 先调用 `setAnswer(undefined)` 清空当前对比结果使界面切到 `<p role="status">正在核对两版…</p>`，随后 `setBaseline(target)` 与 `setTarget(baseline)` 传入与原值完全相等的字符串。React 认为依赖 `[open, taskId, files, token, target, baseline, manual, left, right, source, retry, logout]` 全部未变，**不会重新执行 `useEffect`**，因此不再发起 `task.compare` 请求，界面永久卡在「正在核对两版…」，连「与原稿对比」按钮也随 `!answer` 分支一起消失（除非用户手工切换下拉框或关闭弹窗）。Dev 自测脚本 `tests/b042.browser.ts` 仅对不同版本（V2→V5）测过互换、未在同版状态测互换，故漏测。
- **最小复现步骤**：
  1. 启动回环站点并登录本人甲，打开任意含 ≥2 版的任务（如 V1→V2 或 V1→V6）。
  2. 打开 V2（或 V3）的「改动对比」，将左侧「对比基准」选为同一版本（如 `第 3 版`），此时正常显示「正文无改动」。
  3. 点击中间仍处于启用状态的「互换左右版本」（`⇄`）按钮。
- **预期结果**：按钮在同版时禁用，或点击后保持「正文无改动」与标题栏正常展示，不清空已渲染结果、不陷入加载态。
- **实际结果**：界面立即变为「正在核对两版…」，0 次 `task.compare` 请求发出，等待 1.5s–3.0s 仍永久卡死；在桌面 `1440×900` 与窄屏触控 `375×812` 下均 **100% 稳定复现**。
- **最小复现脚本与证据**：
  - 独立复现命令：`source $BOTCAMP_ENV && node ../../b04-2-6229ca85-macmini/reviewer3-evidence/scripts/repro-same-version-swap-bug.ts`（退出码 `0`，输出 `"reproduced": true, "compareRequestsAfterSwap": 0, "statusAfter3s": "正在核对两版…"`）
  - 首次失败原始日志：`scripts/second-failure-same-version-swap-stuck.log`
  - 缺陷截图：
    - `screenshots/bug-repro-same-version-swap-stuck.png`
    - `screenshots/bug-same-version-swap-stuck-desktop.png`
    - `screenshots/bug-same-version-swap-stuck-mobile.png`

---

## 5. 独立复核清单逐项实测结果

全部测试均使用全新合成账号（`a`/`b`）、全新合成中文多行含表情含空行含末尾换行稿件（`独立演播稿`、`同源多版测试稿`、`年度发布稿` ×2、`长稿对比压验稿`）在真实 Google Chrome `159.0.8154.108` 上完成。

| 编号 | 检查项 | 视口/模式 | 结论 | 关键实测证据与核账 |
|---|---|---|---|---|
| `F50-SEP` | 整稿续改 vs 选区改稿明确区分且互不串台 | 桌面 1440×900 | **PASS** | 选区改稿为正文卡片内联表单（`引用 V3`、`改稿要求`、`发送`，产出 `选区改稿` / `基于 V3 只改选中处`，保留 V3 结尾）；整稿续改为模态弹窗（`私聊 · 继续修改`、`整稿修改要求`、`确认生成 V6`）。整稿框内输入选区句式 `改为『...』` 被明确拒绝（0 落库）；弹窗取消后原有内联选区草稿完整保留。截图 `01` |
| `F50-ENTRY-A` | 入口 A（目录/版本列表「继续修改」） | 桌面 1440×900 | **PASS** | 侧栏打开「独立演播稿」切至 V3（已定稿）点「继续修改」，显示 V3 全文；输入结尾指令后显示 `原结尾 · 🌅 本期先聊到这里，我们下周五晚八点再见！🎬`；点「取消」SQLite 变更 `{}`（0 落库、不增版）；再次提交生成 V6（仅替换末尾句，保留前文空行表情与末尾 `\n\n`，`base=V3`，`expected=V5`，原 V3 与个人定稿 V3 均未被覆盖）。截图 `02`/`03`/`04` |
| `F50-ENTRY-B` | 入口 B（对话消息「回复」及同源多版本选择） | 桌面 1440×900 | **PASS** | 构造同一来源消息派生 V4/V5 的「同源多版测试稿」，点击该消息「回复」或「继续修改 V5」均弹出红色警示 `这条原消息关联多版，请明确选择。`，下拉框为 `['请选择','V4','V5']`，未选版前提交按钮禁用（取消 0 落库）；显式选择 V4 提交生成 V6 后，UI「改动对比」及 `task.compare` 实测响应均确认 `sourceNumber=4`、`原底稿 V4 → V6 · V6 基于 V4`；单源消息 V2 点「回复」直接预选 V2。截图 `05`/`06` |
| `F50-ENTRY-C1` | 入口 C（正常自然语言指令） | 桌面 1440×900 | **PASS** | 输入 `「独立演播稿」第三版，把结尾改为『明天上午十点准时开播！』`，主按钮变为「选择底稿」，选任务后自动绑定 V3 并保留指令、展示原结尾预览，确认生成 V7（`base=V3`，末尾 `\n\n` 与定稿 V3 均不变）。截图 `07` |
| `F50-ENTRY-C2` | 入口 C（同名任务歧义） | 桌面 1440×900 | **PASS** | 建立两份同名任务「年度发布稿」（春季华东专场 vs 秋季华南专场），发送同名第三版续改指令后弹出 2 个候选卡片（含任务 ID 前 8 位、时间与各自节选），无静默猜选，打开期间 0 落库；选中第 2 份后仅第 2 份新增 V4，SQLite 核验第 1 份任务 0 改动。截图 `08` |
| `F50-ENTRY-C3` | 入口 C（不存在版本号 第九版 / V9） | 桌面 1440×900 | **PASS** | 分别发送中文「第九版」与英文「V9」指令，选中任务后均明确提示 `未找到第 9 版，请重新选择。`，不回退至最新版，提交按钮禁用，SQLite 0 写入；点「取消」或按 `Escape` 后，私聊输入框原始输入完整保留未丢失。截图 `09` |
| `F50-ENTRY-C4` | 入口 C（切换版本与过期重选输入保留） | 桌面 1440×900 | **PASS** | 弹窗内切换底稿 V3→V2→V3 时正文与原结尾预览同步更新、输入要求不清空；并发用另一客户端提交 V8 使弹窗内 `expectedLatest` 过期后提交，明确提示 `底稿或最新版本已变化，要求已保留，请重新选择。`、0 额外落库、输入框要求完整保留；点击「重新选择」重选任务后顺利生成 V9。截图 `10` |
| `F53-DESKTOP` | F53 改动对比全边界（桌面） | 桌面 1440×900 | **PASS**（除同版互换缺陷外） | V1 显示 `这是第一版，没有可比底稿。可在左侧自选一版。` 且互换禁用，可手选 V3 对比并互换/恢复；V3→V3 与 V1→V1 均显示 `正文无改动` 且 0 `<del>`/`<ins>`；长稿 V3→V6、V3→V5 覆盖替换/新增/删除/未改四类与多行/空行/表情/长串/`\n\n`，`changes` 无损还原两侧原文，附注不泄露；`docScrollWidth(1440) <= innerWidth(1440)`，0 溢出/0 裁切/0 重叠；`Escape`（焦点回到「改动对比」）与「关闭对比」按钮关闭后弹窗 `innerHTML === ""`；退出登录后 DOM 0 残留且换号乙零可见；对比全程 SQLite 完整只读快照 100% 一致（**0 写入**）。截图 `11`–`15` |
| `F53-BUG-SAME-SWAP-DESKTOP` | F53 同版对比点击「互换左右版本」（桌面） | 桌面 1440×900 | **FAIL（产品缺陷）** | `V3 → V3` 下按钮未禁用，点击后 0 请求发出，永久卡死在「正在核对两版…」。截图 `bug-same-version-swap-stuck-desktop.png` |
| `F53-MOBILE` | F53 改动对比全边界（窄屏触控） | 窄屏触控 375×812 | **PASS**（除同版互换缺陷外） | 以真实 `isMobile: true, hasTouch: true` 触控交互完整复测 V1 无底稿、手选/互换/复原、V3→V3 & V1→V1 同版、V3→V6 & V3→V5 多行空行表情超长串无损还原；所有界面 `docScrollWidth(375) === 375`，容器/按钮 0 溢出、0 裁切、0 重叠，人工目视确认排版清晰；Esc/关闭按钮/退出登录 0 残留、换号乙隔离、对比全程 SQLite **0 写入**。截图 `16`–`20` |
| `F53-BUG-SAME-SWAP-MOBILE` | F53 同版对比点击「互换左右版本」（窄屏触控） | 窄屏触控 375×812 | **FAIL（产品缺陷）** | 同上，触控点击 `⇄` 后永久卡死在「正在核对两版…」。截图 `bug-same-version-swap-stuck-mobile.png` |
| `NET-ERR-ZERO` | 网络边界与运行错误监控 | 全程 | **PASS** | **0 外部非回环请求**，Node 服务端 `b041-observer.ts` 确认 **0 出网连接**，**0 `pageerror`**，**0 未捕获应用 `console.error`**（完整记录浏览器级 `/favicon.ico` 404、故意过期测试触发的 409 及 Zod CSP `Function("")` 探测提示）。 |

---

## 6. 命令、退出码与保留的首次失败日志

| 阶段 | 命令摘要 | 退出码 | 说明 |
|---|---|---|---|
| 构建检查 | `source env.sh && cd repo-reviewer-3 && pnpm build` | `0` | `tsc --noEmit` + `vite build` 成功（`dist/` 构建耗时 504ms） |
| 第 1 次运行（首次失败） | `node .../scripts/verify-f50-f53.ts` | `1` | 暴露按钮关闭 `<dialog>.close()` 异步 `close` 事件时序差异，原始日志已保留于 `scripts/first-failure-run.log` |
| 诊断验证 | `node .../scripts/diag-compare-close.ts` | `0` | 证实 `关闭对比` 50ms 内清空至 `innerHTML.length === 0`，`Escape` 即时清空 |
| 第 2 次运行（发现真实缺陷） | `node .../scripts/verify-f50-f53.ts` | `1` | 在同版 `V3 → V3` 点击「互换左右版本」处 8s 超时，原始日志已保留于 `scripts/second-failure-same-version-swap-stuck.log` |
| 缺陷独立最小复现 | `node .../scripts/repro-same-version-swap-bug.ts` | `0` | 100% 稳定复现 `BUG-B042-F53-01`（3s 后仍卡在「正在核对两版…」且 0 请求） |
| 全量桌面 + 窄屏收口运行 | `node .../scripts/verify-f50-f53.ts` | `0` | 完成全部 12 项检查（10 PASS，2 项同源缺陷 FAIL），输出 `scripts/raw-run.json` 与 22 张截图 |

---

## 7. 截图路径清单（共 23 张，均已目视核对排版清晰）

基目录：`../../b04-2-6229ca85-macmini/reviewer3-evidence/screenshots/`

1. `01-desktop-selection-reply-inline.png` — 桌面选区改稿内联引用与输入框
2. `02-desktop-entryA-preview-before-cancel.png` — 入口 A：V3 继续修改弹窗与原结尾预览（取消前）
3. `03-desktop-entryA-whole-dialog.png` — 入口 A：V3 整稿改结尾确认前
4. `04-desktop-entryA-v6-result.png` — 入口 A：生成 V6 结果及版本记录与回执（定稿仍在 V3）
5. `05-desktop-entryB-shared-source-picker.png` — 入口 B：同源多版消息强制弹出 V4/V5 版本选择器且禁用提交
6. `06-desktop-entryB-v6-from-v4-compare.png` — 入口 B：选 V4 续改后改动对比确认 `原底稿 V4 → V6 · V6 基于 V4`
7. `07-desktop-entryC-normal-command.png` — 入口 C：正常自然语言指令自动绑定 V3 与原结尾预览
8. `08-desktop-entryC-duplicate-title.png` — 入口 C：同名任务「年度发布稿」双候选歧义选择弹窗
9. `09-desktop-entryC-missing-v9.png` — 入口 C：不存在版本号（第九版）报错、禁用提交、输入保留
10. `10-desktop-entryC-stale-reselect.png` — 入口 C：并发过期提示与输入保留引导重新选择
11. `11-desktop-compare-v1-nobase.png` — F53 桌面：V1 无原底稿状态提示与禁用互换
12. `12-desktop-compare-same-v3v3.png` — F53 桌面：同版 V3 → V3 展示「正文无改动」与展开相同正文
13. `13-desktop-compare-long-v3v6.png` — F53 桌面：长稿默认 `原底稿 V3 → V6` 替换与 `↵` 换行标记
14. `14-desktop-compare-long-v3v5.png` — F53 桌面：长稿 `自选 V3 → V5` 替换/删除/新增混合渲染
15. `15-desktop-logged-out.png` — F53 桌面：退出登录后登录页零残留
16. `16-mobile-compare-v1-nobase.png` — F53 窄屏 375×812 触控：V1 无原底稿状态
17. `17-mobile-compare-same-v3v3.png` — F53 窄屏 375×812 触控：同版 V3 → V3 零改动
18. `18-mobile-compare-long-v3v6.png` — F53 窄屏 375×812 触控：长稿 `原底稿 V3 → V6` 零溢出排版
19. `19-mobile-compare-long-v3v5.png` — F53 窄屏 375×812 触控：长稿 `自选 V3 → V5` 多区块零溢出排版
20. `20-mobile-logged-out.png` — F53 窄屏 375×812 触控：退出登录零残留
21. `bug-repro-same-version-swap-stuck.png` — 缺陷独立最小复现：V2 → V2 点击互换后卡死在「正在核对两版…」
22. `bug-same-version-swap-stuck-desktop.png` — 缺陷桌面复现（1440×900）：V3 → V3 点击互换后卡死
23. `bug-same-version-swap-stuck-mobile.png` — 缺陷窄屏复现（375×812）：V3 → V3 点击互换后卡死

---

## 8. 清理、脱敏与零残留确认

- **临时站点与凭证文件**：已彻底清理 `reviewer3-evidence/tmp-sites/`，全目录 `*.token` 文件计数为 **0**。
- **Bearer 令牌脱敏扫描**：对 `reviewer3-evidence/` 执行令牌正则与 `*.token` 扫描，真实 Bearer 令牌 / 64 位十六进制会话凭证命中为 **0**。
- **进程与子任务释放**：未派生额外子任务；清理核验确认本复核任务 **0 个残留 Chrome / Node 服务端进程**。
- **源码边界核对**：`repo-reviewer-3` 仅执行构建产出 `dist/`，未修改任何产品源码；`../../../..` 未做任何写操作。
