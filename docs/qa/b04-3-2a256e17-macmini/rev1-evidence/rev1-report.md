# B04.3 独立初验 · 复核员 #1 验收报告

**最终结论：PASS（0 阻塞缺陷）**

---

## 1. 元信息、冻结版本与技能记录

- **角色与任务**：B04.3 独立复核员 #1（F52/S17 双屏真实 Chrome 全路径、语义边界与 B04.2 界面回归），`task-redacted` / `ctx-redacted`
- **实际运行配置**：模型 `gemini-4-neon`，推理档 `xhigh`；执行模式为**单人托管独立复核**（未派生子代理，0 子任务残留）
- **冻结提交核对**：
  - 待验提交：`2a256e1760c9abe80fab19e6372631c710c1886b`
  - 直接父提交：`b295e7f2bd1062c0ea70a55df5b40713c59bdd61`
  - 冻结树：`d79598b09ba47fb837ac03d6b917d3feeb277304`
  - B04.2 基线：`ed2c703e0c77c6e55f036d225349065657870b11`
- **隔离运行环境**：
  - 专属副本：`../../b04-3-2a256e17-macmini/repo-rev1`（`src/`、`web/`、`packages/` 共 27 个源码文件逐字节核对 **0 改动**）
  - 证据目录：`../../b04-3-2a256e17-macmini/rev1-evidence`
  - 工具链与浏览器：Node `v24.23.0`、pnpm `10.34.9`、真实 Google Chrome `159.0.8154.108`（`channel: 'chrome'`）、回环随机端口 `127.0.0.1:0`
  - 双屏视口：桌面 `1440×900`（真实鼠标拖拽/点击） + 窄屏 `375×812`（Chrome 移动端触控模拟 `hasTouch/isMobile/dpr=2` + CDP `Input.dispatchTouchEvent` 长按拖选与触控点击）
- **必读依据与实际采用技能**：
  - 开测前已核实可读并逐项对照：`BotCamp-施工与技能约定.md`、`QA-交验执行约定.md`、`team/当前任务.md`、`product/F52.md`、`执行卡/S17-只复核，不改稿.md`、`验收记录.csv`（F52-A1..A3、S17-A1..A6）、原始需求第 83 行与原图 `52-01` / `52-02`、`B04.2-已验收-原任务.md` 及 B04.2 复验报告观察项。
  - **采用技能 1 — `code-review`**（`$HOME/.agents/skills/code-review/SKILL.md`）：针对 `ed2c703e..2a256e17` 的前端与复核语义变更（`web/`、`src/review.ts`、`packages/contracts/review.ts`、`src/history.ts`）执行 Standards 与 Spec 双轴独立审查（见第 5 节）。
  - **采用技能 2 — `diagnosing-bugs`**（`$HOME/.agents/skills/diagnosing-bugs/SKILL.md`）：Run 3 窄屏在 `S6c` 遇一次超时后，按定位循环读取只读 SQLite 快照、构建最小 `S6b→S6c` 复现（6/6 PASS）、补充 15 轮连续窄屏触控长按+点击探针（`tapCollapsedBeforeClick: 0, quoteLostOnSubmit: 0`），并在独立全量复跑中 68/68 全通；原始失败日志均完整保留。

---

## 2. 执行命令与结果总览

| 序号 | 检查项 | 命令 | 退出码 | 结果摘要 | 证据日志 |
| --- | --- | --- | --- | --- | --- |
| 1 | 类型检查与生产构建 | `cd repo-rev1 && pnpm build` | `0` | `tsc --noEmit` 0 错误；`vite build` 610ms | — |
| 2 | F52/S17 双屏全路径与语义边界 | `node rev1-evidence/scripts/rev1-f52-s17-dual-viewport.mjs` | `0` | **68/68 PASS**（桌面 34/34 + 窄屏 34/34） | `logs/rev1-f52-s17.log`、`logs/rev1-f52-s17-result.json` |
| 3 | B04.2 关键界面回归与三项小入口 | `node rev1-evidence/scripts/rev1-b042-regression-dual-viewport.mjs` | `0` | **16/16 PASS**（桌面 8/8 + 窄屏 8/8） | `logs/rev1-b042.log`、`logs/rev1-b042-result.json` |
| 4 | 失权迟到响应（401 登出）与切页重读 | `node rev1-evidence/scripts/rev1-revocation-races-dual-viewport.mjs` | `0` | **6/6 PASS**（桌面 3/3 + 窄屏 3/3） | `logs/rev1-races.log`、`logs/rev1-races-result.json` |

### 首次失败原始日志保留说明（透明归档）
1. `logs/rev1-f52-s17-run1-script-selector.log`：仅测试辅助选择器问题（`hasText` 子串匹配将纯正文资料「断网巡检模式支持离线使用。」误匹配到带前缀的「功能说明：断网巡检模式支持离线使用。」），改为精确 DOM 文本节点匹配后消除。
2. `logs/rev1-f52-s17-run2-script-wait.log`：仅测试脚本步 9 打开「复核记录」后未等待首屏列表加载即进入分页循环，补齐加载等待后消除。
3. `logs/rev1-f52-s17-run3-mobile-s6c-timeout.log`：与另一套并行 headless Chrome 同跑时，窄屏在 `S6c` 出现 1 次等待结论超时（SQLite 确认请求未发出）。按 `diagnosing-bugs` 独立隔离复现 `S6b→S6c`（6/6 PASS）及 15 轮窄屏连续触控探针（0 次选区折叠、0 次提交丢失），独立复跑完整双屏脚本 68/68 全通，排除产品确定性缺陷。

---

## 3. F52-A1..A3 与 S17-A1..A6 双屏独立对抗验证（桌面 + 窄屏）

全部使用**全新合成身份与全新非示例多行含表情中文稿件**（主题：「云仓巡检终端发版说明」，含 `🎬`/`🚀`、空行、跨行段落、V3 内两处完全相同重复句「断网巡检模式支持离线使用。」、硬件保修/财务审批句、V3 个人定稿，以及同名歧义任务 A2），严禁复用 Dev 夹具。

| 验收维度 | 桌面 1440×900 | 窄屏 375×812 | 关键核验事实与只读库核账 |
| --- | --- | --- | --- |
| 空账号建稿 V1→V3 + 定稿 V3 + 同名任务 | PASS | PASS | 两同名任务在侧栏清晰展示不同摘要与版号，个人定稿标定 V3 |
| 选句复核（V3 第二处重复句）与取消重选 | PASS | PASS | 桌面纯鼠标拖选、窄屏纯 CDP 长按拖选均 `exact: true` 命中 `[95, 108)`；发送前清晰展示 `正文.txt · 引用 V3`、任务名、8 位短编号、`选句 · 第 7 行第 1 字起` 及原文；取消引用再重选正常 |
| 跨行 + 表情选句复核 | PASS | PASS | 精准选中含 `🚀` 与 `\n` 的跨行区段 `[67, 108)`，库内 `scope.start/end/excerpt` 逐字节一致 |
| 4 类无效选区拒绝且不扩大/不跟最新 | PASS | PASS | 跨元素（`h2→pre`）、纯空白（`\n\n`）、孤代理（劈裂 `🚀` UTF-16 半码元）均本地提示「选区不完整，请在正文内重新选择。」且 0 请求；越界选区 `end > body.length` 服务端返回 `422 reselect`，前端清空引用、保留提问、0 写库、绝不扩为全文或切最新版 |
| 整稿复核与历史版 V2 vs 最新版 V3 | PASS | PASS | V2 上「引用整稿」填仅 V3 存在的句子被 `422 reselect` 拒绝且仍停在 V2（0 写库）；V2 合法句绑定 V2 `versionId` 与 `sha256(V2.body)`；V3 整稿绑定 V3 |
| 依据勾选上限（9 条资料测 8 条封顶） | PASS | PASS | 通过「补充文字资料」添加 9 条本地资料，勾选满 8 条时第 9 条自动禁用 |
| 无资料问真假（S1） | PASS | PASS | 返回 `unverified`（「未核实。没有指定本地资料…」），方法标明 `本地资料核对` |
| 原图 52-01/52-02：仅「功能说明」/「验证通过」/原稿原句问上线（S2a/b/c） | PASS | PASS | 问「请 Codex 查一下，这个功能上线了吗？」仅勾「功能说明」返回 `unverified`（「找到了功能说明，没有找到与原句对应的“上线记录”记录」）；仅勾「验证通过」或无前缀原句均返回 `unverified`；**绝不假冒 Codex/联网/模型** |
| 上线/未上线/正反冲突（S3/S4/S5） | PASS | PASS | 勾「上线记录」→ `supported`（标明仅核对记录未实测联网）；勾「未上线记录」→ `contradicted`；同时勾正反→ `conflict`（「未核实…相互矛盾」） |
| 非示例新主题与近义词反例（S6a/b/c/d） | PASS | PASS | 硬件保修→`supported`、财务审批→`contradicted`；近义反例（「支持断网缓存」核对「支持离线使用」、「主机整机保修期延长至3年」核对「硬件整机保修期延长至三年」）均严格返回 `unverified` |
| 否定问句与双条件自由问句（S7a/b/c） | PASS | PASS | 即使勾选正向依据，问「这句话不属实吗？」「这个功能还没上线吗？」「这句话属实吗？并且配件损坏也免费换新吗？」均返回 `unverified`，绝不误判 `supported` |
| 混合提问与模糊意图（S8） | PASS | PASS | 「这句话属实吗？顺便把它改成明天发布」与「把这句改成支持断网缓存，顺便核实属实吗？」均返回 `422 clarify`，**0 复核写入、0 版本写入** |
| 纯问意见（S9）与既有「字数」「原意」（S10） | PASS | PASS | 问「这句通顺吗？」返回 `unverified` 本地措辞提示（不改稿）；「这段有多少字？」「这句话什么意思？」走既有 B03 只读捷径，0 复核写入、0 版本写入 |
| 只问不改严格核账 + 先问后改生 V4 + 冷重启重登 | PASS | PASS | 每次已受理新复核严格满足 `Δreviews=+1, Δmessages=+2, Δreceipts=+1(version=NULL), Δversions=0, Δfiles=0, personalFinal=V3`；对同处第二重复句另发 `改为「断网巡检模式已支持离线缓存。」` 仅改第 2 处生成 V4（第 1 处与 V3 定稿不变）；冷重启服务端 + 新建无缓存 Context 重登甲，私聊与任务内「复核记录」（含「更多复核记录」分页）原复核仍精准指向 V3、第 7 行第 1 字起与原依据 |
| 断网/丢响应原键重试 | PASS | PASS | 触达前断网重试（同 `requestKey`，`replayed: false`，+1 条）与服务端已提交后丢响应重试（同 `requestKey`，`replayed: true`，0 重复行）双场景全部验证通过 |
| 资料移出（UI 纠正归类）、迟到响应与切页重读 | PASS | PASS | 移出依据资料后重看对应复核返回 `403` 清空界面且 0 写库 0 泄露；挂起 `200 OK` 迟到 `review.read` / `task.read` 期间移出资料或真执行 `session.logout` 撤权，MutationObserver 实测 **0 帧**泄露失权结论；切页 `visibilitychange` 触发重读同样即时擦除失权结论 |
| 退出登录换号乙零泄露 | PASS | PASS | 主动退出并登录乙，空工作区零甲标题/正文/任务编号残留 |
| 回退开关 `BC_REVIEW_EXPLICIT_ONLY=1` | PASS | PASS | 重启后选句直接提问本地拦截并提示「请点『只复核』确认核对资料」（0 请求、0 写库）；点「只复核」后正常提交；整稿复核与历史复核查询均保持可用 |

---

## 4. B04.2 关键界面回归与三处小入口实测记录（提交 `2a256e17`）

在独立全新隔离站点（主题：「港口调度看板改版脚本」，V1→V6 从 V3 改结尾分支 + V3 个人定稿）双屏复核：

1. **F53 同版互换（`V2→V2`、`V3→V3`）**：双屏下互换按钮均为 `disabled`，各执行 3 次强制点击 + 坐标点击/触控尝试均发出 **0 次** `task.compare` 请求、绝不卡在加载态，完整保留「正文无改动」、`.pair-caption` 与「与原稿对比」；点「与原稿对比」恢复 `原底稿 V1→V2` / `V2→V3`；切换至 `V3→V6` 后互换恢复启用，互换得 `自选 V6→V3` 且新增/删除段落精确反转；全程只读库 **0 业务写入**。
2. **`BC_CONTINUE_READONLY=1` 下 B02「追加正文」可用**：双屏任务卡片按钮变为「追加正文」，正常提交生成 V7（V3 个人定稿不变）。
3. **`EditDialog choose/select` 真实 `401` 即时登出与 `403` 区分**：对真实浏览器会话调用 `session.logout` 后触发 `task.choose`、`task.list`、`task.read` 均即时退出至登录页且 DOM 零残留；对照组注入 `403 forbidden` 时弹窗内报错、**绝不误登出**。
4. **B04.2 遗留三处小入口实测现状（均已在 B04.3 修复并通过双屏验证）**：
   - **打开任务遇 401（`Workspace.open()`）**：真执行 `session.logout` 后，从侧栏点击任务与从私聊点击「继续修改 Vn」均收到 401 并**即时退出至登录页，DOM 零泄露**（已修复）。
   - **空白结尾重选（`EditDialog.choose()`）**：在「整稿修改要求」仅输入 4 个空格后点「重新选择」，实际发出的 `task.choose` 载荷为 `instruction: "选择旧稿"`，返回 **HTTP 200**，任务列表正常加载（已修复，不再 `400 invalid`）。
   - **暂停改结尾时私聊输入保留（`BC_CONTINUE_READONLY=1`）**：私聊输入框有未发送文字时点击私聊记录中的「继续修改 Vn」，弹窗顶部 `.request` 完整展示保留的私聊输入、显示「改写结尾已暂停，仍可查看历史与下载。」警告、隐藏改结尾框的同时**保持「或追加的正文」输入框可见且可用**（实测成功生成 V8），点「取消」后私聊输入框原文字完整保留（已修复）。

---

## 5. 双轴代码审查摘要（按 `code-review/SKILL.md` 分轴独立报告）

审查基点与范围：`git diff ed2c703e0c77c6e55f036d225349065657870b11..2a256e1760c9abe80fab19e6372631c710c1886b` 中前端与复核语义模块（`web/Workspace.tsx`、`web/Review.tsx`、`web/SelectionReply.tsx`、`web/EditDialog.tsx`、`web/style.css`、`src/review.ts`、`packages/contracts/review.ts`、`src/history.ts`）。

### Standards
- **硬性违规（0 项）**：`pnpm check` 零错误，严格遵循 Node 24 / React 19 / 共享契约边界、单事务原子性与只读不写库规范。
- **启发式代码味（3 项低级别判断，均不阻塞）**：
  1. *Possible Duplicated Logic*：`web/Review.tsx:101-106` 复写了与 `src/review.ts:47-53` 一致的选区/整稿摘要校验，但此处属于浏览器端防篡改与防迟到错配的纵深防御，保留合理。
  2. *Possible Long Function / Inline Regex*：`src/review.ts:99-130`（`conclude`）将语气判断、主语剥离与记录匹配集中在单一函数内，逻辑紧凑清晰、易于审计，无语义缺陷。
  3. *Minor Touch Event Observation*：`web/SelectionReply.tsx:249` 的「回复」按钮使用 `onMouseDown={e => e.preventDefault()}` 防桌面鼠标失焦清选；Chrome 移动触控模拟 21/21 实测未出现选区折叠，真机 iOS Safari 留作后续真机实测观察项。

### Spec
- **需求缺失（0 项）**：F52-A1..A3、S17-A1..A6 及 B04.3 验收条件 1、2、4、5 涉及的界面与语义要求全部落实并通过动态实测。
- **范围蔓延（0 项）**：仅落地个人版「我的 Agent」私聊文字稿只读复核、历史查询、显式回退开关及 B04.2 三项小入口顺手修正，未越界引入外部连接、审批流或云端特性。
- **实现偏差（0 项）**：复核与改稿、意见与真假、功能说明/验证通过与上线记录、近义/否定/双条件、失效选区与历史版绑定均严格按规范执行。

**双轴汇总**：Standards 0 项硬违规 / 3 项低级别启发式观察（最重为刻意保留的纵深校验重复）；Spec 0 项问题（最重：无）。

---

## 6. 视觉、网络、写库纪律与截图清单

- **横向溢出检查**：全部 22 处双屏关键布局检查点均满足 `scrollWidth === innerWidth`（桌面 `1440 === 1440`，窄屏 `375 === 375`），**0 横向溢出**。
- **网络与脚本错误**：全部 3 套双屏脚本全程 **0 外部非回环请求**、**0 `pageerror`**。
- **SQLite 完整性与模式**：全部隔离测试库均为 `PRAGMA journal_mode = wal`、`integrity_check = ok`、`foreign_key_check = 0`、`review` 类回执 `version IS NULL` 100% 成立；只读查看与拒绝全程 **0 业务写库**。
- **截图清单（共 22 张，已直接目视抽检 16 张确认排版清晰无遮挡截断）**：
  - F52/S17 桌面（8 张）：`desktop-01-v3-2nd-dup-quote-preview.png`（目视）、`desktop-02-52-01-02-spec-only-unverified.png`（目视）、`desktop-03-release-supported.png`、`desktop-04-conflict-records.png`（目视）、`desktop-05-cold-restart-v3-review-on-v4.png`（目视）、`desktop-06-material-moved-out-denied.png`（目视）、`desktop-07-user-b-zero-leak.png`、`desktop-08-explicit-only-review.png`（目视）
  - F52/S17 窄屏（8 张）：`mobile-01-v3-2nd-dup-quote-preview.png`（目视）、`mobile-02-52-01-02-spec-only-unverified.png`（目视）、`mobile-03-release-supported.png`、`mobile-04-conflict-records.png`（目视）、`mobile-05-cold-restart-v3-review-on-v4.png`（目视）、`mobile-06-material-moved-out-denied.png`、`mobile-07-user-b-zero-leak.png`（目视）、`mobile-08-explicit-only-review.png`（目视）
  - B04.2 回归双屏（6 张）：`desktop-b042-01-f53-v3-v3-swap-disabled.png`（目视）、`desktop-b042-02-open-task-401-logout.png`、`desktop-b042-03-readonly-chat-input-preserved.png`（目视）、`mobile-b042-01-f53-v3-v3-swap-disabled.png`（目视）、`mobile-b042-02-open-task-401-logout.png`、`mobile-b042-03-readonly-chat-input-preserved.png`（目视）

---

## 7. 实测 / 模拟 / 未测边界与资源清理核验

- **真实执行**：本机 Mac mini、真实 Google Chrome `159.0.8154.108`、真实回环 HTTP 服务、真实 SQLite WAL 站点、真实鼠标交互、真实冷重启、真实会话注销 `401`、真实 UI 移出资料 `403`、真实开关重启（`BC_REVIEW_EXPLICIT_ONLY=1` / `BC_CONTINUE_READONLY=1`）。
- **模拟执行**：窄屏 `375×812` 采用 Chrome 移动触控模拟与 CDP 触摸事件；孤代理半码元选区经 Selection API 构造（因指针命中按字形簇对齐）；断网、投递后丢响应、挂起迟到 `review.read`/`task.read` 与 `403` 对照经 Playwright `page.route` 注入。
- **本任务未测范围**：物理 iOS/Android 真机、PostgreSQL 17/云端/多实例、真实外部模型/联网、大规模并发压测（由常驻 QA 独占执行）、CLI/stdio MCP 三端与旧库升级链（由同批并行复核员覆盖）。
- **收尾清理核验**：
  - `rev1-evidence/tmp-sites/` 已彻底清空，残余临时站点 `0` 个；
  - `rev1-evidence/` 与 `repo-rev1/` 下残余 `*.token` 文件 `0` 个、`*.sqlite*` 文件 `0` 个；
  - `repo-rev1` 的 27 个产品源码文件与冻结提交 `2a256e17` 逐字节比对 `0` 差异；
  - 残余 Chrome / Node 测试进程 `0` 个；
  - 全部日志与报告脱敏扫描敏感凭据头与环境变量令牌 `0` 命中。
