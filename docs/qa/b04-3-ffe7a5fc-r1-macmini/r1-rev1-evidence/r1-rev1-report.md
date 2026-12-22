# B04.3 第 1 轮复验 · 独立复核员 #1（r1-rev1）验收报告

- **分项裁决**：**PASS（无阻塞缺陷；1 项非阻塞低危观察项 `OBS-R1-REV1-B1` 已如实记录）**
- **复核员身份**：B04.3 第 1 轮独立复验复核员 #1（`r1-rev1`，`task-redacted` / `ctx-redacted` / `orca_session_id:ref-redacted`）
- **实际模型与推理档**：`antigravity / gemini-4-neon / xhigh`（Gemini Neon，最高推理档 `xhigh`）
- **新冻结提交（HEAD）**：`ffe7a5fc396f72448320d87beb44b765c08ce346`
- **新冻结树（HEAD^{tree}）**：`10b19eee20d260b39cfc7387c2245332f3df9049`
- **唯一父提交**：`2a256e1760c9abe80fab19e6372631c710c1886b`（B04.3 初验版）
- **B04.2 已签收基线**：`ed2c703e0c77c6e55f036d225349065657870b11`
- **隔离代码副本（严格只读，0 产品改动）**：`../../b04-3-ffe7a5fc-r1-macmini/repo-r1-rev1`
- **专属证据目录**：`../../b04-3-ffe7a5fc-r1-macmini/r1-rev1-evidence/`
- **实测环境**：macOS Apple Silicon（Mac mini），先执行 `source $BOTCAMP_ENV`，Node `v24.23.0`、pnpm `10.34.9`、系统 `sqlite3` `3.51.0`、真实 Google Chrome `159.0.8154.108`（Playwright `1.66.1`，`channel: 'chrome'`）、本地回环 `127.0.0.1:0`、个人版 SQLite（默认 WAL）
- **执行原则与未测边界**：严格先读原始需求（`AGENTS.md`、`team/QA.md`、`team/当前任务.md`、`F52.md`、`S17-只复核，不改稿.md`、原图 `52-01`/`52-02`、`BotCamp-施工与技能约定.md`、`QA-交验执行约定.md`）与初验报告及复现证据（`B04.3-QA-MacMini-初验报告-2a256e17.md`、`repro-c6.json`、`repro-c2.json`），独立编写双屏正向与对抗实测脚本并跑完所有实测后，才只读对照 Dev 交接（`B04.3-第1轮退修-Dev冻结交接-ffe7a5f.md`）。本报告覆盖桌面 `1440×900` 真实鼠标交互与窄屏 `375×812` Chrome 触控模拟（`hasTouch: true, isMobile: true` + CDP `Input.dispatchTouchEvent` 长按 470ms 拖拽）；**真机 iOS/Android 触控硬件未测**，三端权限矩阵、默认 WAL 深度运维、正式千并发压测及云端 PG 17 不属本复核员范围。

---

## 一、技能实际使用情况与双轴静态核查结论

### 1.1 `code-review` 技能使用记录
围绕冻结差量 `2a256e1760c9abe80fab19e6372631c710c1886b..ffe7a5fc396f72448320d87beb44b765c08ce346` 中本复核员负责的 UI 与意图合同文件（`web/SelectionReply.tsx`、`web/Workspace.tsx`、`packages/contracts/review.ts`、`src/review.ts`、`tests/b043-audit.ts`），沿 Standards 与 Spec 双轴分别核查（本成员未派发子代理，按双轴清单独立完成）：
- **Standards 轴**：**0 项硬违规**，**1 项低危判断项**：
  - *Possible Duplicated / Over-broad Error Handler*（判断项）：`web/Workspace.tsx:153-167` 为 `denied(origin: 'review' | 'open' = 'review')` 区分了 `Workspace.open` 的非复核 403（保留主聊天框未发送草稿 `text`），但 `web/SelectionReply.tsx:231` 中 `task.revise`（非复核改稿）遇到 403 仍调用默认 `denied()`（`'review'` 分支），会清空主聊天框 `text` 并显示“权限不足，无法核实”文案。因 `SelectionReply` 处于任务详情页内、主聊天框此时未展示，属于非阻塞低危体验观察项（记为 `OBS-R1-REV1-B1`）。
- **Spec 轴**：**0 项阻塞缺陷**，**0 项范围蔓延**；所有退修需求（`BUG-B043-F52-03` `selectionchange`/`touchSelection` 不清空已确认引用、`busy` 与 `retry` 原键；`BUG-B043-F52-01` 混合意图前后双端澄清且保留引号字面量；`BUG-B043-F52-02` 剥离带尾句号引用与多行依据 `/s` 匹配并同步 `b043-audit.ts`；`SPEC-B1` `Workspace.open` 403 保留私聊草稿）均与原始规范逐项吻合，并已通过下方全量动态双屏实测验证。

### 1.2 `diagnosing-bugs` 技能使用记录
严格遵循 Phase 1–6 方法论，在动读 Dev 交接前先围绕初验 3 项 UI/意图阻塞缺陷构建独立可红灯触发的双屏 Chrome 闭环脚本（`01-f52-03`、`02-f52-01`、`03-f52-02-and-regression`、`04-adversarial`），强制每次路由拦截、SQLite 读库核账、0 外发阻断、0 `pageerror` 与 0 横向溢出校验。
- **产品本身首次实测零失败**：全部 **61 项独立双屏/HTTP 断言**与 **38 项仓库内置浏览器 E2E** 均一次性验证产品行为符合预期，无产品缺陷复现，亦无“重试掩盖偶发故障”。
- **测试脚本首跑定位记录（仅测试脚手架适配，如实留痕）**：
  1. `01-f52-03` 首次启动因脚手架预先 `mkdirSync(dataDir)` 触发 `src/setup.ts` 保护性 `EEXIST`（证明 `site:init` 拒绝覆盖既有目录）；移除预建目录后通过。
  2. `01-f52-03` 首次桌面跨边界拖拽因 `scrollIntoViewIfNeeded()` 使 `article h2` 位于 70px 吸顶 `header` 之下，改用 `scrollIntoView({ block: 'center' })` 后真实鼠标跨边界选区精准触发 `invalidate()`。
  3. `01-f52-03` 在 `page.unroute` 前等待挂起路由处理器完成 `continue/fulfill`，并在窄屏 `375×812` 点击侧栏 `button.historyError` 前展开移动端抽屉；`03-f52-02` 在翻页查找 `review.list` 前等待首屏加载并向 `tests/b043-audit.ts` 显式传入 `<site.sqlite>` 路径。
  4. 为确保 28 张截图中 `s3a-retry-preserved` 与 `f52-01-desktop-mixed-selection-blocked` 同时展示红字提示与 `原请求重试` 按钮，增加 `scrollIntoViewIfNeeded()` 后重跑 `01`/`02` 并逐张目检确认。

---

## 二、执行命令、退出码与全局不变量总览

所有命令均先执行 `source $BOTCAMP_ENV`，在回环 `127.0.0.1:0` 独立临时站点执行，全程启用 Playwright 非回环请求拦截器与服务端 `tests/b041-observer.ts` 出站监控。

| 序号 | 套件 / 命令 | 退出码 | 通过/总数 | 截图数 | 非回环请求 / 服务端出站 / `pageerror` | 日志与结果文件 |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | `cd repo-r1-rev1 && pnpm build`（含 `tsc --noEmit` + `vite build`） | `0` | PASS（619 ms） | — | — | `logs/00-build.log` |
| 1 | `node r1-rev1-evidence/scripts/01-f52-03-selectionchange-retry.ts` | `0` | **10 / 10**（桌面 5 + 窄屏 5） | 6（双屏各 3） | `0 / 0 / 0` | `logs/01-f52-03.log`、`logs/01-f52-03-result.json` |
| 2 | `node r1-rev1-evidence/scripts/02-f52-01-mixed-intent.ts` | `0` | **11 / 11**（HTTP 1 + 桌面 5 + 窄屏 5） | 4（双屏各 2） | `0 / 0 / 0` | `logs/02-f52-01.log`、`logs/02-f52-01-result.json` |
| 3 | `node r1-rev1-evidence/scripts/03-f52-02-full-ui-and-b042-regression.ts` | `0` | **30 / 30**（桌面 15 + 窄屏 15，含两次 `b043-audit.ts` 退出 0） | 18（双屏各 9） | `0 / 0 / 0` | `logs/03-f52-02-and-regression.log`、`logs/03-f52-02-and-regression-result.json` |
| 4 | `node r1-rev1-evidence/scripts/04-adversarial-edge-cases.ts` | `0` | **10 / 10**（桌面 5 + 窄屏 5） | — | `0 / 0 / 0` | `logs/04-adversarial.log`、`logs/04-adversarial-result.json` |
| 5 | `cd repo-r1-rev1 && pnpm test:e2e`（仓库内置浏览器全套复跑） | `0` | **38 / 38**（0 fail / 0 skip） | — | 0 服务端出站 | `logs/05-repo-test-e2e.log` |

- **独立脚本合计**：**61 / 61 PASS**，**28 张双屏截图 0 溢出**，**0 非回环请求**，**0 服务端出站事件**，**0 `pageerror`**，全部只读/拒绝操作均经 SQLite 前后行计数比对证实 **0 业务写入**。

---

## 三、逐项专项复验结论

### 3.1 专项复验 `BUG-B043-F52-03`（`selectionchange` 状态保护与重试幂等）—— **PASS**
全部 4 类必测场景 + 3 类扩展对抗场景，在桌面 `1440×900` 真实鼠标与窄屏 `375×812` CDP 长按触控模拟双屏均 100% 正向通过：

1. **场景 1（整稿引用 + 已勾选 2 条资料保护与正向落库）**：点击 `引用整稿`、填 `核对原句`、勾选 2 条资料、键入问题后，依次点击草稿外空白区（header）、选区侧栏/草稿外文本、执行跨草稿边界拖拽（桌面鼠标自 `h2` 拖入 `<pre>`，窄屏长按 `<pre>` 470ms 拖出至 `h2`）。验证 `.quotation`、焦点文本、2 条已勾选资料与问题全部原样保留，仅提示“新选区不完整，已保留原引用。请在正文内重新选择。”；随后直接点击 `发送` 成功提交，SQLite 核对严格落盘 1 笔 `scope.kind='whole'`、`materials.length=2`、`outcome='supported'`、1 条 `version IS NULL` 回执、0 增版。
2. **场景 2（在途提交 `busy` 保护）**：用 Playwright 路由挂起 `task.review` 期间，确认按钮处于禁用态 `正在核对…`，同时执行稿外点击、稿外选字与跨边界拖拽；验证 `busy` 态、引用卡片、已勾选资料均未被 `reset()` 清空，且未注入误报 alert；放行后精确落盘 1 笔复核并正确渲染 `复核结论`。
3. **场景 3（断网中止与已落库丢响应后 `原请求重试` 原键幂等）**：
   - **3a 请求发出前断网 `abort`**：截获首次 `requestKey`（桌面 `e3db635b…` / 窄屏 `3c986377…`），确认 DB 0 写入，UI 显示 `原请求重试` 与断网提示；故意触发稿外点击、稿外选字与跨边界拖拽，验证引用、2 条已勾选资料、原错误提示（未被选区提示覆盖）与 `原请求重试` 按钮完好保留；恢复连接点击重试，验证第二次发出 `requestKey` 与首次**逐字符完全一致**，`materialIds` 一致，`replayed=false`，SQLite 严格 1 复核、1 回执、0 增版。
   - **3b 服务端已落库后丢响应**：先放行至真实服务端确认 200 OK 且 SQLite 已落盘 1 笔，再 `route.abort('failed')` 丢弃响应；在重试态下再次触发稿外点击、稿外选字与跨边界拖拽，确认重试态完好无损；点击 `原请求重试` 后，验证发出 `requestKey` 与首次**完全一致**（桌面 `fc2a5f60…` / 窄屏 `de0317dc…`），服务端命中 `replayed=true` 且返回相同 `reviewId`/`receiptId`，SQLite 最终严格保持 **1 条复核、1 条回执、0 增版**，全部复核回执 `version IS NULL`。
4. **场景 4（反向清除安全性，防残留/复活）**：
   - 主动点 `取消引用`：彻底清除 `.quotation`、`focus`、已勾选资料与重试态，再次点 `引用整稿` 时焦点与勾选均为初始空态；
   - 草稿内有效重选另一句并点 `回复`：立即替换引用、清空旧勾选与旧 `原请求重试` 键；
   - 切换任务：清空全部任务一引用/资料/复核结论，任务二 DOM 0 残留；
   - 退出换号（甲→乙）：乙视图 0 甲稿件标题/正文/引用/复核残留；
   - 资料移出/撤权：已勾选资料被移出任务后提交触发 `403` -> `denied()` 清屏且 DB 0 写入；
   - 3 类挂起迟到响应（切任务后返回、注销换号乙登录后返回、以及 1 次 `review.read` 200 OK 挂起期间移出所引资料后放行）：全部 **0 残留、0 复活、0 证据泄露**。
5. **扩展对抗加测（`04-adversarial`）**：整稿引用下在 `<pre>` 内划选候选但未点 `回复` 不破坏整稿引用；同任务内 V2→V1 切版后迟到 V2 复核响应 0 复活；`task.revise` 已落库丢响应后跨边界拖拽同样保护原 `requestKey` 并命中 `replayed=true` 严格 1 增版。

### 3.2 专项复验 `BUG-B043-F52-01`（双屏混合意图拦截与正反对照）—— **PASS**
- **7 条混合指令全拦截**（6 条必测 + 1 条带引号加尾问对抗：`改为周六，请先帮我确认资料`、`改为周六，顺便看看上线了没`、`改为周六先帮我确认资料`、`把这句改成周六并先看下证据`、`把这句改成周六顺便看下字数`、`请先帮我核对资料再改成周六`、`改为『周六』，顺便帮我确认资料`）：
  - 桌面 `1440×900` 选句路径 & 整稿路径：7/7 全部返回澄清提示（“请把复核和改稿分开发送，原稿未改动。”）、**严格保留用户输入**、**0 新版本**、**0 改稿回执**、**0 复核记录**；
  - 窄屏 `375×812` 选句路径 & 整稿路径：7/7 全部一致拦截、保留输入、0 落库；
  - 直调后端 HTTP `task.revise` 与 `task.review`：7×2=14 次全部返回 **`HTTP 422 clarify`** 且 SQLite 0 写入，证明后端不依赖前端单点防护。
- **3 类反向正常对照（双屏均通过）**：
  1. 明确引号替换含“资料/证据”正文：`改为『客户资料与验收证据已归档。』`（选句）→ 正常生成 V2，正文逐字等于期望替换结果；
  2. 明确无引号单纯改稿：`改为周六见`（选句）→ 正常生成 V3，正文逐字匹配；
  3. 原句含“上线”关键词纯复核提问（`「预约功能已经上线」属实吗？` 配 `上线记录`）→ 选句与整稿双路径均正常复核为 `supported`，0 增版。

### 3.3 专项复验 `BUG-B043-F52-02` UI 表现与双屏 F52-A1..A3 / S17-A1..A6 / B04.2 回归 —— **PASS**
从全新空账号（空态界面 `今天想整理什么？` / `还没有私人稿件`）完整实操桌面与窄屏双端：
- **基础与定位回归（F52-A1 / S17-A1）**：真实界面完成 V1→V3、同名双任务区分与 7 条文字资料归档；无效跨边界选区仅提示重选、不扩区为整稿且 0 写入；V3 整稿引用 `bodyDigest` 与正文 SHA-256 精确一致；V3 第 2 处重复句 `支持离线使用。` 精确定位 `[68,75)` 第 7 行（非第 1 处第 2 行）；历史版本 V1（选句）与 V2（整稿）复核均准确绑定各自版本。
- **语义边界与核账一致（`BUG-B043-F52-02` / F52-A2）**：
  - 跨行 + emoji 选区（`离线缓存🚀支持同步\n断网继续写作📝。`，UTF-16 `[47,67)`）配合多行依据笔记 `验证通过：离线缓存🚀支持同步\n断网继续写作📝` 精确判定 `supported`；
  - 带尾句号原句 `预约功能已经上线。` 提问 `「预约功能已经上线」属实吗？` 6 组依据边界全通过：无资料 `unverified`、仅 `功能说明` `unverified`（明示找到功能说明但无上线记录）、仅 `验证通过` `unverified`（不把普通验证当上线记录）、`上线记录` `supported`、`未上线记录` `contradicted`、`上线记录`+`未上线记录` `conflict`；另在 `04-adversarial` 复核原图 52-01/52-02 句式 `请主助手查一下，这个功能上线了吗？`（仅功能说明 → `unverified`）及引号内带尾句号 `「预约功能已经上线。」属实吗？`（→ `supported`）；
  - 非示例句 `夜间模式支持自动跟随系统。` 配反证准确判定 `contradicted`；
  - 对桌面与窄屏各自生成的真实 SQLite 数据库独立执行 `node tests/b043-audit.ts <site.sqlite>`，**均退出码 `0`**（各自 12 条复核含多行与尾标点全部 0 偏差）。
- **先问后改、冷重启清缓存与开关回退（F52-A3 / S17-A4..A6）**：
  - V3 复核后版本数严格维持 3 版；另行独立选中 V3 第 2 处重复句改写生成 V4（第 1 处保持原样）；冷停服（`SIGTERM`）+ 销毁整个浏览器上下文（清缓存/存储）+ 重启服务重登后，私聊流 `查看复核结论` 与任务 `复核记录`（含超过 10 条分页加载 `更多复核记录`）均证实原复核仍准确指向 **`V3 · 选句 · 第 7 行第 1 字起`**；
  - `BC_REVIEW_EXPLICIT_ONLY=1`：自动提问被拦截（提示先点「只复核」，DB 0 写入），显式点亮 `只复核` 后正常复核且历史可读；
  - `BC_CONTINUE_READONLY=1`：改写结尾入口被暂停（DB 0 写入），取消对话框后主聊天框保留用户输入，且 B02 `追加正文` 仍正常生成 V2。
- **B04.2 关键界面回归**：
  - 同版 V3→V3 对比显示 `正文无改动` 且 `互换左右版本` 按钮禁用不卡死，异版 V2↔V3 互换正常；
  - 空白结尾改写（`收尾保留空白测试句。   \n  ` → V6）逐字节保留尾部空格与换行；
  - 真实服务端 401（直接从 SQLite 删除活跃会话行）：`Workspace.open` 与 `EditDialog` 均立即登出至登录页、0 私稿残留、0 业务写入；
  - **非复核 403（观察项 `SPEC-B1` 核查结果）**：
    - `Workspace.open` 遇 403：**已修复**，显示“没有打开该任务的权限，请刷新任务列表。”，主聊天框未发送草稿 `未发送私聊草稿-SPEC-B1-PRESERVE` 完整保留，0 业务写入；
    - **`OBS-R1-REV1-B1`（非阻塞低危记录）**：`SelectionReply` 中非复核 `task.revise` 遇 403 仍复用默认 `denied('review')`，会清空主聊天框隐藏态草稿并显示“权限不足，无法核实”文案（0 业务写入、无泄露）。因正常操作下用户处于任务详情页且主框不可见，不构成阻塞缺陷，特此如实记录供后续打磨。

---

## 四、事后对照 Dev 交接说明

完成全部 4 套独立脚本与 28 张截图目检后，只读核对 `../../../dev/B043-r1-c8a33c30/B04.3-第1轮退修-Dev冻结交接-ffe7a5f.md`：
- 冻结提交 `ffe7a5fc396f72448320d87beb44b765c08ce346`、树 `10b19eee20d260b39cfc7387c2245332f3df9049`、17 文件差量及 UI/意图修复声明与本轮独立实测结果一致；
- Dev 交接声称 `pnpm test:e2e` 38/38 通过，本复核员在隔离副本 `repo-r1-rev1` 独立复跑同样为 38/38 退出码 `0`；
- Dev 交接第 5 条非阻断项提及已修复任务打开 403 保留私聊草稿，本复核员独立实测证实 `Workspace.open` 403 已修复，同时补充检出 `SelectionReply` `task.revise` 403 仍沿用 `denied('review')` 的低危边界（`OBS-R1-REV1-B1`）。

---

## 五、双屏截图清单与逐张目检结果（28 / 28 已目检，0 溢出，0 遮挡裁切）

全部截图位于 `../../b04-3-ffe7a5fc-r1-macmini/r1-rev1-evidence/screenshots/`，自动化布局断言（`scrollWidth <= innerWidth + 1` 且无主要按钮/弹窗越界）与人工目检结果如下：

| 文件名 | 视口 | 覆盖场景 | `scrollWidth / innerWidth` | 目检结论 |
| --- | --- | --- | --- | --- |
| `f52-03-desktop-s1-preserved.png` | `1440×900` | F52-03 S1 跨边界鼠标拖拽选区覆盖标题与正文后整稿引用卡片仍完好保留 | `1440 / 1440` | 通过：蓝色跨界选区清晰可见，引用框完整无裁切 |
| `f52-03-desktop-s3a-retry-preserved.png` | `1440×900` | F52-03 S3a 断网中止后跨边界拖拽，2 条已勾选资料、原错误提示与 `原请求重试` 按钮完好 | `1440 / 1440` | 通过：已选 `2 / 8`、`原请求重试` 与红字提示清晰对齐 |
| `f52-03-desktop-s4-denied-clean.png` | `1440×900` | F52-03 S4 移出资料后迟到响应触发 `denied()` 清屏无证据残留 | `1440 / 1440` | 通过：私稿与复核已清屏，仅留红字权限提示与刷新入口 |
| `f52-03-mobile-s1-preserved.png` | `375×812` | F52-03 S1 窄屏触控长按跨边界拖拽后整稿引用卡片完好保留 | `375 / 375` | 通过：无横向溢出，卡片边距均匀 |
| `f52-03-mobile-s3a-retry-preserved.png` | `375×812` | F52-03 S3a 窄屏断网重试态经跨边界拖拽后保留已选 2 资料、提示与 `原请求重试` | `375 / 375` | 通过：按钮与双勾选框清晰无遮挡 |
| `f52-03-mobile-s4-denied-clean.png` | `375×812` | F52-03 S4 窄屏失权清屏无残留 | `375 / 375` | 通过：居中提示排版自然，无旧稿信息 |
| `f52-01-desktop-mixed-selection-blocked.png` | `1440×900` | F52-01 桌面选句混合指令被澄清拦截并保留输入 | `1440 / 1440` | 通过：输入原样保留，红字澄清提示完整可见 |
| `f52-01-desktop-positive-quoted-edit.png` | `1440×900` | F52-01 桌面明确引号替换含“资料/证据”正文成功生成 V2 | `1440 / 1440` | 通过：V2 正文准确替换为“客户资料与验收证据已归档。” |
| `f52-01-mobile-mixed-selection-blocked.png` | `375×812` | F52-01 窄屏选句混合指令被澄清拦截并保留输入 | `375 / 375` | 通过：输入、按钮、澄清提示垂直排布无遮挡 |
| `f52-01-mobile-positive-quoted-edit.png` | `375×812` | F52-01 窄屏明确引号替换生成 V2 | `375 / 375` | 通过：V2 状态条、正文与底部工具栏换行整齐 |
| `f52-02-desktop-01-empty-account.png` | `1440×900` | 空账号首次进入“我的 Agent”初始界面 | `1440 / 1440` | 通过：侧栏“还没有私人稿件”与主空态插画清晰 |
| `f52-02-desktop-02-v3-second-occurrence-review.png` | `1440×900` | V3 第 2 处重复句精确定位第 7 行第 1 字起复核结论 | `1440 / 1440` | 通过：`V3 · 选句 · 第 7 行第 1 字起` 与 `只读复核 · 未改稿` 清晰 |
| `f52-02-desktop-03-release-claim-supported.png` | `1440×900` | `「预约功能已经上线」属实吗？` 配上线记录判定 `supported` | `1440 / 1440` | 通过：引用原文、提问、结论与资料卡片层次清晰 |
| `f52-02-desktop-04-release-claim-conflict.png` | `1440×900` | `「预约功能已经上线」属实吗？` 正反资料冲突判定 `conflict` | `1440 / 1440` | 通过：两条冲突资料卡片并列完整展示 |
| `f52-02-desktop-05-cold-restart-v3-review-on-v4.png` | `1440×900` | 先问后改生成 V4 并冷停服清缓存重登后原复核仍指向 V3 | `1440 / 1440` | 通过：上方为 V4 正文，下方复核历史与详情准确指 V3 第 7 行 |
| `f52-02-mobile-01-empty-account.png` | `375×812` | 窄屏空账号首次进入初始界面 | `375 / 375` | 通过：顶部汉堡菜单与输入框自适应完整 |
| `f52-02-mobile-02-v3-second-occurrence-review.png` | `375×812` | 窄屏 V3 第 2 处重复句复核结论 | `375 / 375` | 通过：无截断与横向滚动 |
| `f52-02-mobile-03-release-claim-supported.png` | `375×812` | 窄屏上线句 `supported` 复核结论 | `375 / 375` | 通过：结论、方法、资料与回执完整展示 |
| `f52-02-mobile-04-release-claim-conflict.png` | `375×812` | 窄屏上线句正反冲突 `conflict` 结论 | `375 / 375` | 通过：双资料卡纵向排布无裁切 |
| `f52-02-mobile-05-cold-restart-v3-review-on-v4.png` | `375×812` | 窄屏冷停服清缓存重登后在 V4 展开 V3 原复核 | `375 / 375` | 通过：高亮选中项与 V3 复核卡清晰 |
| `b042-desktop-01-compare-swap.png` | `1440×900` | B04.2 改动对比（同版 V3→V3 禁用互换后切 V3→V2） | `1440 / 1440` | 通过：弹窗居中，emoji 增删差异高亮无重叠 |
| `b042-desktop-02-real-401-logout-clean.png` | `1440×900` | B04.2 真实 401 后立即登出登录页 | `1440 / 1440` | 通过：干净登录态，0 私稿残留 |
| `b042-mobile-01-compare-swap.png` | `375×812` | 窄屏 B04.2 改动对比弹窗 | `375 / 375` | 通过：双下拉框与互换按钮不挤出屏幕 |
| `b042-mobile-02-real-401-logout-clean.png` | `375×812` | 窄屏真实 401 登出后登录页 | `375 / 375` | 通过：干净登录态，0 残留 |
| `f52-flag-desktop-explicit-only.png` | `1440×900` | `BC_REVIEW_EXPLICIT_ONLY=1` 桌面显式复核通过 | `1440 / 1440` | 通过：“自动识别已暂停”提示与复核结果完整 |
| `f52-flag-mobile-explicit-only.png` | `375×812` | `BC_REVIEW_EXPLICIT_ONLY=1` 窄屏显式复核通过 | `375 / 375` | 通过：按钮与提示折行清晰 |
| `b042-flag-desktop-continue-readonly.png` | `1440×900` | `BC_CONTINUE_READONLY=1` 桌面暂停改写结尾弹窗 | `1440 / 1440` | 通过：红字暂停提示与禁用确认按钮清晰，背后保留主输入 |
| `b042-flag-mobile-continue-readonly.png` | `375×812` | `BC_CONTINUE_READONLY=1` 窄屏暂停改写结尾弹窗 | `375 / 375` | 通过：弹窗适配 375px，无横向溢出 |

---

## 六、资源清理、脱敏扫描与零改动证明

- **临时站点与凭据清理**：已删除全部 `.tmp-sites` 临时站点目录；`find r1-rev1-evidence/ -name '*.token' -o -name '*.sqlite*'` 命中 **`0`**。
- **敏感特征扫描**：全目录扫描认证头前缀与令牌环境变量名（`r1-rev1-evidence/` 含 `scripts/`、`logs/`、`screenshots/`、`r1-rev1-report.md`、`r1-rev1-summary.json`）命中 **`0`**。
- **进程清理**：`ps aux` 检查匹配本复核员隔离副本、脚本与临时 Chrome/Node 进程数 **`0`**。
- **副本与源库零改动证明**：
  - 专属副本 `repo-r1-rev1` 对照 `git-mirror.git` 冻结提交 `ffe7a5fc396f72448320d87beb44b765c08ce346` 逐文件字节比对：**`tracked_files_checked=93, diffs=0`**（仅保留 `pnpm build` 构建产物 `dist/`）；
  - 源目录 `../../../..` 严格只读未改动：`HEAD=ffe7a5fc396f72448320d87beb44b765c08ce346`、`HEAD^{tree}=10b19eee20d260b39cfc7387c2245332f3df9049`、原有治理文档状态完好未动；
  - 初验目录 `../../b04-3-2a256e17-macmini/` 严格只读未改动、未原地运行。
