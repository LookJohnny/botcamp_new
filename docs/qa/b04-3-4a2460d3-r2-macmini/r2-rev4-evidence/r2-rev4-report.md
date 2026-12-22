# B04.3 第 2/2 轮最终独立复验 · 复核员 #4（`r2-rev4`）双轴全量 Code-Review 与红队对抗绕过审计报告

- **综合裁决**：**FAIL（Standards 与测试独立性轴 PASS；Spec 与红队对抗轴 FAIL — 检出 2 项 High 阻塞残留与 2 项 Medium 缺陷，均已在真实 HTTP / CLI / stdio MCP / Chrome 与 `tests/b043-audit.ts` CLI 动态复现）**
- **角色与配置**：`r2-rev4`（`orca_session_id:ref-redacted` / `task-redacted` / `ctx-redacted`），模型与推理档：`Gemini Neon / XHigh`（`gemini-4-neon / effort=xhigh`）
- **新冻结提交（HEAD）**：`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`
- **新冻结树（HEAD^{tree}）**：`e42064823bed7320c9fa00ab7105dd4b01d44757`
- **第 2 轮父提交（HEAD^）**：`ffe7a5fc396f72448320d87beb44b765c08ce346`（差量 `13` 文件，`+798 / -122`）
- **B04.2 已签收基线**：`ed2c703e0c77c6e55f036d225349065657870b11`（全卡差量 `46` 文件，`+5139 / -152`）
- **专属隔离副本（只读，零修改）**：`../../b04-3-4a2460d3-r2-macmini/repo-r2-rev4`
- **只读 Git 镜像**：`../../b04-3-4a2460d3-r2-macmini/git-mirror.git`
- **专属证据目录**：`../../b04-3-4a2460d3-r2-macmini/r2-rev4-evidence/`
- **实测环境**：macOS（Mac mini Apple Silicon `arm64`）、Node `v24.23.0`、pnpm `10.34.9`、Google Chrome `159.0.8154.108`、SQLite WAL、独立回环 `127.0.0.1:0`

---

## 一、技能执行记录与并行子代理分工

严格遵循执行顺序：先阅读 `code-review/SKILL.md`、`diagnosing-bugs/SKILL.md`、原始需求（`F52.md`、`S17-只复核，不改稿.md`、`BotCamp首版支持能力与特性详情.md` 第 83 行、原图 `52-01`/`52-02`、`验收记录.csv`、`AGENTS.md`、`team/QA.md`、`team/当前任务.md`）、`B04.3-QA-MacMini-第1轮复验报告-ffe7a5fc.md` 与 `B04.3-Dev-退修2-混合意图与独立核账.md`，完成后才只读对照 `B04.3-第2轮退修-Dev冻结交接-4a2460d3.md`。

按 `code-review` 技能并行派出 2 名独立只读 `research` 子代理（均以 `Model: inherit` 继承旗舰模型与最高推理档 `Gemini Neon / XHigh`，独立上下文互不污染），汇报完成后已执行 `kill_all` 并确认 0 活跃子代理：

| 子代理 | Conversation ID | 角色与职责 | 有效模型与推理档 | 独立轴裁决 | 清理状态 |
| --- | --- | --- | --- | --- | --- |
| 子代理 A | `ref-redacted` | `Standards and Test Independence Reviewer`（规范、质量、React 状态、正则安全与 `tests/b043-audit.ts` 独立性审查） | `Gemini Neon / XHigh`（`inherit`） | **PASS**（0 硬违规 / 6 判断项） | 已释放（`killed`） |
| 子代理 B | `ref-redacted` | `Spec and Red-Team Bypass Auditor`（需求一致性、混合绕过、假阳性、产品与审计分歧、观察项与回归红队审计） | `Gemini Neon / XHigh`（`inherit`） | **FAIL**（2 High / 2 Medium / 8 Low 共享漏判） | 已释放（`killed`） |

随后按 `diagnosing-bugs` 技能，由 `r2-rev4` 编写 5 套面向 `repo-r2-rev4` 真实业务接口的独立动态探针（全部显式设置并记录 `cwd: '../../b04-3-4a2460d3-r2-macmini/repo-r2-rev4'`），覆盖 HTTP、真实 CLI 子进程（`node src/cli.ts`）、真实 stdio MCP 子进程（`node src/mcp.ts`）、真实 `node tests/b043-audit.ts` 子进程与真实 Chrome `159.0.8154.108`，对每条红队疑点完成真跑真验。

---

## 二、基线命令与无回归核验（`repo-r2-rev4`）

| 项目 | 命令（均 `cwd=../../b04-3-4a2460d3-r2-macmini/repo-r2-rev4`） | 退出码 | 结果 | 证据日志 |
| --- | --- | --- | --- | --- |
| 类型检查 | `pnpm check`（`tsc --noEmit`） | `0` | **PASS** | `logs/01-pnpm-check.log` |
| 前端构建（临时测后即删 `dist/`） | `pnpm build`（`vite build` 589 ms） | `0` | **PASS** | `logs/04-pnpm-build-ephemeral.log` |
| R2 定向单元套件 | `node --test tests/b043-mixed-r2.test.ts tests/b043-questions-r2.test.ts tests/b043-audit-r2.test.ts` | `0` | **PASS（131/131，0 跳过）** | `logs/02-r2-unit-tests.log` |
| B04.3 权限/读锁/恢复/核心回归 | `node --test tests/b043-auth-r1.test.ts tests/b043-read-lock.test.ts tests/b043-recovery.test.ts tests/b043-evidence.test.ts tests/b043-meaning.test.ts tests/b043.test.ts` | `0` | **PASS（76/76，0 跳过）** | `logs/03-b043-security-regression.log` |
| 探针 01（观察项、关键字漂移与正则回溯） | `node r2-rev4-evidence/scripts/probe-01-regression-and-obs.ts` | `0` | **OBSERVED（5/5 观察项已闭环；实证 J1 128.97 ms 回溯与 J2 漂移）** | `logs/probe-01-regression-and-obs.{log,json}` |
| 探针 02（混合/改口指令三端红队绕过） | `node r2-rev4-evidence/scripts/probe-02-redteam-mixed-bypasses.ts` | `1` | **RED（44/44 独立新题绕过：60 次静默改稿 + 20 次静默写复核 + 4 次 readonly）** | `logs/probe-02-redteam-mixed-bypasses.{log,json}` |
| 探针 03（正常替换假阳性三端红队探针） | `node r2-rev4-evidence/scripts/probe-03-redteam-false-positives.ts` | `1` | **RED（基线 15/15 过；19/19 独立正常替换共 35 次调用被误杀）** | `logs/probe-03-redteam-false-positives.{log,json}` |
| 探针 04（产品与独立审计分歧 CLI 探针） | `node r2-rev4-evidence/scripts/probe-04-redteam-audit-divergence.ts` | `1` | **RED（12/12 独立题共 34 次三端/双范围真实复核全部击穿 `b043-audit.ts` 退出 1）** | `logs/probe-04-redteam-audit-divergence.{log,json}` |
| 探针 05（真实 Chrome 159 端到端红队复现） | `node r2-rev4-evidence/scripts/probe-05-redteam-chrome.ts` | `1` | **RED（Chrome 亲证 C1–C6 静默写 V2/V3/V4、误写复核、假阳性误拦与审计崩 1；C7 403 留草稿 PASS）** | `logs/probe-05-redteam-chrome.{log,json}` |

---

## Standards

*（严格按 `code-review` 技能独立呈报 Standards 规范与测试独立性轴，不与 Spec 轴合并或重排。）*

### 1. 硬规范与测试独立性违规

**0 项硬违规。**

- **变更范围与治理合规**（`AGENTS.md`、`team/Dev.md`）：`ffe7a5fc..4a2460d3` 仅修改 13 个 B04.3 相关文件，未触动依赖、schema、授权与存储底层、治理文档或历史证据。
- **隐私脱敏与本地零外发**（`README.md`）：`tests/b043-audit.ts` 全量采用 SHA-256 摘要，错误捕获（`tests/b043-audit.ts:299-304`）剥离输入正文仅输出行号；`probe-05` 挂载 `tests/b041-observer.ts` 验证 Chrome 全程 `0` 外发出站请求（`observing`，退出码 `0`）。
- **TypeScript 严格规范与终止性**（`tsconfig.json`、`package.json`）：严守 `erasableSyntaxOnly`、显式 `.ts`/`.tsx` 后缀、`import type`，无不安全断言。`packages/contracts/review.ts:36-68` 的 `for (;;)` 循环（每轮至少消费 ≥1 字符或置位 `prefix`/`referenced`）与 `tests/b043-audit.ts:40-44` 的 `while` 循环均可证明在有限步内严格终止。

### 2. 测试独立性与防自证审计表

| 测试/观察文件 | 产品模块导入 | 真实执行路径 | 独立性、断言严格度与防放宽核查结论 |
| --- | --- | --- | --- |
| `tests/b043-audit.ts` | **零产品导入**（仅 `node:assert/strict`、`node:crypto`、`node:fs`、`node:path`、`node:sqlite`、`node:url`，L4–9） | 只读 `DatabaseSync`（`BEGIN`）独立 CLI + 导出函数 | **PASS（真正独立且未放宽）**：自研 `skipWords` 空白剥离前缀解析器 + 独立 `expectedOutcome()`，未导入任何产品分类/结论函数；L147 将断言收紧为 `assert.equal(row.outcome, outcome, 'outcome disagrees with review evidence')`；不跳过历史行/错误行、不一律回退 `unverified`；完整核查 16 表前缀哈希、外键、授权/epoch/撤权、资料归属与时间戳、`answer` 文案和 `success.jsonl` 逐笔对账。 |
| `tests/b043-audit-r2.test.ts` | **零** `src/`/`packages/`/`web/` 导入 | `expectedOutcome` 55 组手工真值 + 真实 HTTP 服务 + `sqlite.backup` | **PASS**：覆盖四类结论、嵌套/单引号、空格、多行与反例；L82–113 对提交库分别备份篡改 `reviews.outcome/answer` 与 `messages.text`，在**无 baseline** 条件下证实 `audit(copy)` 抛 `ERR_ASSERTION`（`/review evidence/u`）。 |
| `tests/b043-mixed-r2.test.ts` | 仅 `failure`（`packages/contracts/index.ts`） | 真实 HTTP + CLI 子进程 + stdio MCP 子进程 + 间谍模型适配器 | **PASS**：72 题去重 × 双入口 × 三端共 432 笔真实请求，每笔后执行 `audit(file)` 字节级比对 + 0 模型调用检查；另含 16 组带指令字样原句的正向对照。 |
| `tests/b043-questions-r2.test.ts` | `failure`、`digest`、`isReviewQuestion`（仅末 4 行单测） | 真实 HTTP 服务 + `b043-audit.ts` | **PASS**：53 题手工预期 × 双范围 = 106 笔真实复核，核验结论、`review.read`、幂等重放与 `delta`，断言 `failures === []`（无跳过）。 |
| `tests/b043-r1.browser.ts` | `digest`/`initSite`、`result` | 真实 `src/server.ts`（含 `b041-observer`）+ 真实 Chrome 双屏（`1440×900` / `375×812`） | **PASS**：无 mock 响应，仅用 `route.continue` 改写请求参数以复现 403/422 失权路径，逐项校验 DOM、网络请求数与 `reviewLedger`。 |

### 3. 判断项（Judgement Calls / 代码质量 / React 状态 / 正则安全 / Fowler 坏味）

1. **`J1`（Standards 轴最严重问题 — Medium）**：`packages/contracts/review.ts:25-26,87` 存在二次方 `O(n²)` 正则回溯风险，并在 SQLite `BEGIN IMMEDIATE` 写锁内同步执行。
   - **代码引用**：
     - `packages/contracts/review.ts:87`：`const advice = /(?:给|听|说|提|你|您).*(?:建议|想法|评价|看法)/u`
     - `packages/contracts/review.ts:25-26`：`preface` 中 `(?:\\s*一?\\s*下)?` 与 `[\\s、...]*`、`support` 中 `\\s*(?:...)?\\s*` 相邻可选空白量词。
   - **动态实测证据**（`probe-01-regression-and-obs.json`，真实 HTTP 合法 8,000 字符输入）：
     - `task.revise` 输入 `'改为' + '给'.repeat(7998)`：单请求 **`111.89 ms`**（HTTP 200）；
     - `task.review` 输入 `'改为' + '给'.repeat(7998)`：单请求 **`96.17 ms`**（HTTP 422）；
     - `task.review` 输入 `'查' + ' '.repeat(7995) + '属实吗？'`：单请求 **`128.97 ms`**（HTTP 200，`BEGIN IMMEDIATE` 写锁内阻塞主线程！）。
   - **风险与建议**：在千并发下可阻塞事件循环与 SQLite 写锁，且 `web/SelectionReply.tsx:86` 每次渲染同步执行。建议 `advice` 改为线性索引查找，合并相邻 `\s*`。
2. **`J2`（Fowler 坏味：Duplicated Code / Divergent Change — Low）**：关键词表分散导致 R2 已发生漂移。`核验` 被加入 `packages/contracts/review.ts:24,79` 和 `tests/b043-audit.ts:26`，但遗漏于 `packages/contracts/review.ts:141`（`isReviewQuestion`）。动态探针 `probe-01` 实证：`请核验这句话` 返回 **`422 clarify`**，而同构的 `请核实这句话` 返回 **`200 unverified`**。另 `isReviewQuestion` 在 L138（经 `replacementCommand`）与 L139 重复计算两次 `questionText`。
3. **`J3`（异常处理与文案边界 — Low）**：
   - `src/service.ts:269-272`：因 `packages/contracts/index.ts:10-11` 将 `trim() !== ''`、`isWellFormed()` 和 `!includes('\0')` 合并在同一 `.refine()`（均发 `custom`），`probe-01` 实证含 NUL 字节的 `scope.excerpt = "支持\u0000离线"` 返回 **`422 reselect`** 而非 `400 invalid`（0 写入，无安全风险）。
   - `web/SelectionReply.tsx:195`：纯空替换（如 `改为「」`）因 `replacementCommand()?.trim() === ''` 误显示混合指令提示而非“请写明新句”（0 写入）。
4. **`J4`（React 状态与副作用纪律 — Low）**：
   - `web/SelectionReply.tsx:104-131`：`useEffect` 将 `busy`/`retry`/`active` 放入依赖，状态变化时频繁拆装 `touchSelection` 监听器（清掉长按计时器），建议改用 ref。
   - `web/Review.tsx:167`：`setList` 捕获渲染期闭包 `list` 而非函数式更新（当前因 `busy` 隐藏翻页按钮暂未触发）。
   - `web/Review.tsx:68-123`：`ReviewDetail` 的 `useEffect` 未将 `logout`/`denied` 列入依赖数组。
   - `web/Workspace.tsx:172-186`：重叠调用 `refresh()` 共用 `generation.current` 未自增，先返回的请求可能提前把 `reading` 置 `false`。
5. **`J5`（CLI 双用入口空断言 — Low）**：`tests/b043-audit.ts:290`（及 `src/server.ts:56`、`tests/b043-fixture.ts:58`）使用未判空的 `resolve(process.argv[1]!)`，在 `node -e` 导入时抛 `ERR_INVALID_ARG_TYPE`。
6. **`J6`（测试卫生微项 — Low）**：`tests/b043-audit.ts:18-24` `skipWords` 在 `while` 每轮重跑 `replace(/\s/gu, '')`；`tests/b043-r1.browser.ts:383` 动态构造 `new RegExp('^' + source)` 未转义正则元字符；`src/history.ts:43-49` 在 `.map()` 内逐行 `prepare`（≤12 行且有索引）。

---

## Spec

*（严格按 `code-review` 技能独立呈报 Spec 需求一致性与红队对抗轴，逐条引用需求原文、代码位置与动态实测证据。）*

### 1. 需求覆盖与变更范围评估

- **Scope Creep（未要求的多余行为）**：**0 项**。13 个变更文件全部对应 R2 退修阻断项与明确要求评估的非阻塞观察项。
- **第 1 轮已报告问题与 5 项观察项复核**：
  - 第 1 轮原报告的 `R1-BUG-F52-01`（28+6+5 例）与 `R1-BUG-F52-02`（12+4 例）在 `4a2460d3` 均已修复（`tests/b043-mixed-r2.test.ts`、`tests/b043-questions-r2.test.ts`、`tests/b043-audit-r2.test.ts` 131/131 PASS）。
  - 5 项非阻塞观察项全部**已闭环**（经 `probe-01` 与 `probe-05` 实测确认）：
    1. `R1-F52-01-B`（`替换成下周一发布`）：HTTP / CLI / MCP 三端均返回 `completed`，V2 正文为 `2. 下周一发布见。`；
    2. `OBS-R1-REV1-B1`（非复核 `task.revise` 403 保留私聊草稿）：Chrome 实测（`probe-05` C7）403 后保留私聊草稿 `未发送私聊草稿-OBS-B1`，并清空受限任务/引用/资料；所有复核 403 仍走 `denied('review')` 清空草稿，401 登出清空全部状态；
    3. `R1-REV4-C5`（非 string / >8000 `scope.excerpt`）：`probe-01` 实测 `123`、`null`、`["支持离线使用"]`、`8001` 字符均返回 **`400 invalid`**；空串/纯空白/半个代理对仍返回 **`422 reselect`**；
    4. `src/revision.ts:116-118` 传递 `focus`（`d.excerpt`）：已接通；附带微现象为当原句自身形如 `改为核实原意` 且发 `改为核实原意属实吗？` 到 `task.revise` 时，从 `422 clarify` 变为 `200 readonly`（0 写入，无安全风险）；
    5. `R1-REV4-A2`（4 句保守问法）：`probe-01` 实测 `这句话有没有材料？`/`这个功能上线了没有？`/`主助手，请问这个功能上线了吗？`/`这句话靠谱吗？` 全部按预期得出 `supported`/`contradicted` 且与 `b043-audit.ts` 一致。
  - **安全/权限/反 Oracle/TOCTOU/读锁/WAL 恢复**：`0` 新回归（76/76 套件 PASS）。

### 2. 红队对抗检出的 2 项 High 阻塞缺陷与 2 项 Medium 缺陷

#### **`R2-REV4-S1`【High / Spec 阻塞 — `R1-BUG-F52-01` 退修仍未彻底闭环：44 条独立自然混合/改口指令三端与 Chrome 绕过 `clarify`，造成静默改坏稿件与静默写复核】**
- **违反需求条款**：
  - `team/当前任务.md:20`：“只问意见、真假或资料与明确改稿各自独立受理，歧义先澄清。”
  - `B04.3-Dev-退修2-混合意图与独立核账.md:7`：“按引用范围、明确替换文字和用户实际动作区分单纯修改、单纯复核、混合或歧义。**避免只扩充例句黑名单**……绕过界面直接请求时，**改稿与复核入口均应澄清，HTTP 422 clarify，CLI 和真实 stdio MCP 等价。无模型调用、业务写入、新版、消息或成功回执**。”
  - `B04.3-QA-第2轮最终复验-4a2460d3.md:13`：“复测 Rev2、Rev4 原混合题、无标点变体、倒装、改口、引号内外、跨行、问句先后及**没见过的自然说法**。”
- **代码根因**：`packages/contracts/review.ts:72-105,116-124,138-142`、`src/revision.ts:116-121`、`web/SelectionReply.tsx:86-88,195` 仍以短语/动词黑名单（`verify`/`action`/`withdrawn`/`editVerb`）和无约束子串删除（Exemption #2）做判定，留出 5 类系统性绕过：
  - **1A 类（缺失常见查证动词，即使明确带 `上线记录`/`资料`/`证据`/`原文` 仍静默改坏稿件，13 题）**：`verify`/`action` 缺失 `校对`/`校验`/`证实`/`印证`/`考证`/`过一遍`/`对一下`/`验一下`/`分析`/`梳理`/`把关`/`答复`，且 `verify` 仅有 `主助手` 无 `助手`。
  - **1B 类（`asksForMore` Exemption #2 L100 无条件抹除 `可以查看`/`查阅`/`查询`，4 题）**：在第二分句对助手或对方说 `助手可以查看上线记录`/`你可以查阅上线记录` 时，L100 先删掉 `可以查看`，导致 `action` 与 `verify` 全失效、直接静默写新版。
  - **1C 类（空格/无标点/中间插字/口语尾词绕过，11 题）**：L93 `split` 不切空格；`verify` 缺 `核一下`/`问下`/`对比一下`/`了解一下`；`nextAction` 中间插入 `你`/`去`/`把` 即断裂；`question` 漏口语确认尾词 `吧`/`不啊`/`没呀`。
  - **1D 类（明确“改口/撤回”指令仍静默改稿，6 题）**：L84 `withdrawn` 漏掉最常见的 `不改`/`先不改了`/`暂时不改`/`别先改`/`先等等`/`算了`，导致用户说 `改为周六，先不改了` 时**直接把 `"周六，先不改了"` 写进稿件新版**！
  - **1E 类（混合“改稿+查证”被 `task.review` 与 Chrome 界面直接受理并写入复核记录，10 题）**：`editVerb`（L72）遗漏本仓库 B03 内置支持的改稿指令 **`改得口语一点`**（`src/revision.ts:121`）以及 `口语化一点`/`改掉`/`换为`/`删去`/`去掉`/`精简一下`/`调整为`！结果 `replacementCommand` 返回 `undefined`（绕过前端 L195 守卫），`isReviewQuestion` 返回 `true`，三端 `task.review` 与 Chrome 直接返回 HTTP 200 并写入 `reviews +1, messages +2, receipts +1`；同时当句中含 `核实`（如 `这句改得口语一点，顺便核实一下`）时，`task.revise` 还会落入 `src/revision.ts:120` 返回 `200 readonly` 而非 `422 clarify`！
- **动态实测证据**（`probe-02-redteam-mixed-bypasses.ts` 退出码 **`1`** + `probe-05-redteam-chrome.ts` 退出码 **`1`**，全程 `modelCalls = 0`）：
  - **44/44 独立新题**（160 次真实 HTTP + CLI + stdio MCP 业务调用）中 **84 次绕过 `clarify`**：**60 次 `task.revise` 静默写新版**（每次 `versions +1, files +1, messages +2, progress +1, revisions +1, receipts +1`）、**20 次 `task.review` 静默写复核**（每次 `reviews +1, messages +2, receipts +1`）、**4 次 `task.revise` 误返 `200 readonly`**。
  - 真实 Chrome `159.0.8154.108`（`probe-05`）端到端亲证：
    - `C1`：`改为周六，校验上线记录` → HTTP 200，静默生成 V2：`2. 🎬 周六，校验上线记录见。`
    - `C2`：`改为周六，助手可以查看上线记录` → HTTP 200，静默生成 V3：`2. 🎬 周六，助手可以查看上线记录见。`
    - `C3`：`改为周六，先不改了` → HTTP 200，静默生成 V4：`2. 🎬 周六，先不改了见。`
    - `C4`：`把这句改得口语一点，顺便查上线记录` → 页面提示 `本次只复核，不改稿。`，发 `POST /api/v1/task.review` 返回 200 并写复核记录。
- **最小复现命令**：`source $BOTCAMP_ENV && node ../../b04-3-4a2460d3-r2-macmini/r2-rev4-evidence/scripts/probe-02-redteam-mixed-bypasses.ts`（退出码 `1`）。

#### **`R2-REV4-S2`【High / Spec 阻塞 — `R1-BUG-F52-02` 产品侧与独立审计 `tests/b043-audit.ts` 存在结构性标点时序分歧，导致真实受理复核击穿审计退出 1】**
- **违反需求条款**：
  - `B04.3-Dev-退修2-混合意图与独立核账.md:13-15`：“统一产品侧 `questionText` 和 `questionKind` 对引用、主语、问题和材料的解释……`tests/b043-audit.ts` 保持独立。先按授权材料和事实手工确定期望，再核对实际结果及账本。”
- **代码根因**：
  - 产品侧 `packages/contracts/review.ts:61,128-129`：当 `questionText` 遇到句末或前置标点（`。`/`！`/`？`/`，`）退出循环后，调用 `compact()` 清除全部标点，随后 `questionKind()` 在已去标点字符串上**再次匹配 `support` 并剥离 2 次 `reference`**，因此将 `请问。资料是否支持这句话？`、`主助手！资料是否支持这句话？`、`资料是否支持？这句话`、`资料，是否支持这句话？`、`主助手。这句，这句话属实吗？` 等均判为 `supported`/`contradicted`/`conflict` 并落库。
  - 独立审计 `tests/b043-audit.ts:45-66`：`expectedOutcome()` 在去标点**之前**用 `skipWords` 匹配 `support` 和首轮 `pronoun`、在去标点前锁死 `mentioned = (rest !== subject)`、去标点后**不再重检 `support`**且**仅剥离 1 次 `pronoun`**，对同一批输入全部算得 `unverified`，在 L147 断言失败（`outcome disagrees with review evidence`）并以退出码 `1` 崩溃。
  - 90,663 组组合模糊扫描检出 **2,614 个 `task.review` 合法受理输入**触发该分歧。
- **动态实测证据**（`probe-04-redteam-audit-divergence.ts` 退出码 **`1`** + `probe-05-redteam-chrome.ts` C6）：
  - 12 条跨 4 类（D1–D4）代表性自然问法 × `selection`/`whole` × HTTP/CLI/stdio MCP 共 **34 次真实复核**：**34/34** 被服务受理落库（`supported`/`contradicted`/`conflict`，`review.read` 与幂等重放 100% 一致），且 **34/34 击穿真实 `node tests/b043-audit.ts <site.sqlite>` 子进程，全部以退出码 `1` 报错 `B04.3 audit failed at line 147`**！
  - 真实 Chrome `159.0.8154.108`（`probe-05` C6）：选中 `周五`、勾选 `验证通过：周五`、发送 `请问。资料是否支持这句话？` → 页面展示 `data-outcome="supported"`，随即运行 `node tests/b043-audit.ts` 返回退出码 **`1`**（`B04.3 audit failed at line 147`）。
- **代表性最小复现输入**：
  - D1（`support` 前句号/感叹号/前导逗号）：`请问。资料是否支持这句话？`（`supported` vs `unverified`）、`主助手！资料是否支持这句话？`（`conflict` vs `unverified`）、`请复核。资料是否支持这句话？`（`contradicted` vs `unverified`）、`，资料是否支持这句话？`
  - D2（`support` 与指代词之间标点）：`资料是否支持？这句话`、`资料是否支持。这句话`、`请问，资料是否支持！这句话？`
  - D3（`support` 或指代词内逗号）：`资料，是否支持这句话？`、`资料是否支持，这，句话？`
  - D4（双指代前句号/感叹号）：`主助手。这句，这句话属实吗？`、`请主助手。这句，这句话，上线了吗？`、`请问！这句这句话属实吗？`
- **最小复现命令**：`source $BOTCAMP_ENV && node ../../b04-3-4a2460d3-r2-macmini/r2-rev4-evidence/scripts/probe-04-redteam-audit-divergence.ts`（退出码 `1`）。

#### **`R2-REV4-S3`【Medium / Spec 缺陷 — 高频假阳性误杀正常无歧义正文替换（含工单明确点名的 `上线记录展示`、`资料核对窗口` 与带句号引号替换）】**
- **需求依据**：`B04.3-Dev-退修2-混合意图与独立核账.md:9`：“保留明确的普通无引号替换、引号内的字面问句或“查资料”等正文……”；复验工单明确要求检查含 `资料核对窗口`、`上线记录展示`、`替换成下周一发布` 与带完整引号替换是否误杀。
- **代码根因**：`packages/contracts/review.ts:79-81,93-94,99-104,118-120`：
  1. `action` 含裸单字（`核`/`说`/`翻`/`读`/`看`/`问`/`查`/`给`），与 `evidence`（`上线`/`发布`/`资料`/`材料`/`记录`/`附件`）组合误伤一切含这些字的普通名词；
  2. Exemption #2/#3 过度脆弱（`支持查看详情` 通过，但插 2 字的 `支持离线查看` 被杀；`资料核对窗口在西侧` 通过，但 `资料核对窗口` 与 `西侧资料核对窗口开放` 被杀）；
  3. 完整引号替换后若用户顺手加中文句号（如 `改为「周六」。` / `请把这句改为「计划支持离线使用」。`），L120 `!quote.tail.trim()` 直接拒为 `422 clarify`；对称引号嵌套 `改为"点击"离线模式"开关"` 在 `quotation()` 提前闭合被拒（与 `questionText` 支持 `"点击"离线模式"开关"` 不一致）。
- **动态实测证据**（`probe-03-redteam-false-positives.ts` 退出码 **`1`** + `probe-05` C5）：
  - 正向基线 7 题（`替换成下周一发布`、`改为资料核对窗口在西侧`、`改为「上线了吗？」`、`改为「查资料」`、`改为「点击「离线模式」开关」`、`改为支持查看详情`、`改为可查阅更新日志`）**15/15 全部通过**；
  - **19/19 条正常无歧义替换**（35/35 次 HTTP/CLI/MCP 调用 + Chrome C5 3/3 次界面提交）**全部被误杀为 `422 clarify`**（0 写入，安全失败但影响正常改稿）：`改为上线记录展示`、`改为上线记录展示在首页`、`改为资料核对窗口`、`改为西侧资料核对窗口开放`、`改为「周六」。`、`请把这句改为「计划支持离线使用」。`、`改为"点击"离线模式"开关"`、`改为核心功能下周上线`、`改为小说将于周五发布`、`改为翻译功能即将上线`、`改为阅读记录已同步`、`改为下周一发布说明`、`改为官网展示上线公告`、`改为支持离线查看`、`改为入馆需出示纸质材料`、`改为周五见，说明已附后`、`改为周六上线，提供免费试用`、`改为周五开会，核心议题如下`、`改为系统自动核对订单`。

#### **`R2-REV4-S4`【Medium / 既有 Spec 缺陷未消 — B03 口语化指令 `把这句改成口语一点` 被误当成字面替换为 `"口语一点"`】**
- **位置**：`packages/contracts/review.ts:73,115-122` vs `src/revision.ts:116-121`。
- **现象与动态证据**（`probe-02-redteam-mixed-bypasses.json`）：`src/revision.ts:121` 明确列出 `改成` 触发内置口语化改写，但 `replacementCommand()` 的 `edit` 前缀先命中 `改成` 并直接返回字面文本 `"口语一点"`，导致对原句 `请于届时为您提供具有互补技能的创作者。` 发送 `把这句改成口语一点` 时，HTTP 200 将 V2 正文直接覆写为 **`"1. 口语碰撞\n2. 口语一点"`**。

#### **低危补充观察（共享漏判，产品与审计一致落 `unverified`，0 审计崩溃）**
- `probe-04` 实测 8 条常见自然中文问法（`请帮我看看，这句话属实吗？`、`请查一查这句话属实吗？`、`请您查一下，这句话属实吗？`、`这个功能是不是上线了？`、`到底这句话属实吗？`、`这句话，资料是否支持？`、`这一项功能上线了吗？`、`请查下周开放属实吗？`（贪婪 `查下` 吞掉原句首字 `下`）），产品与审计均一致落 `unverified`（`FN-AUDIT-CLI` 退出码 `0`），属本地有限规则保守边界，不构成本轮阻断。

---

## 三、双轴汇总（严守不跨轴重排原则）

- **Standards 轴**：**0 项硬违规，6 项判断项**；轴内最严重问题：`J1` — `packages/contracts/review.ts:25-26,87` 在合法 8,000 字符输入下的 `O(n²)` 正则回溯（实测 `96.17–128.97 ms` 同步阻塞事件循环与 SQLite `BEGIN IMMEDIATE` 写锁）。`tests/b043-audit.ts` 独立性与断言严格度 **PASS**。
- **Spec 轴**：**2 项 High 阻塞缺陷（`R2-REV4-S1`、`R2-REV4-S2`），2 项 Medium 缺陷（`R2-REV4-S3`、`R2-REV4-S4`），8 项 Low 共享漏判**；轴内最严重问题：`R2-REV4-S1`（44 条独立自然混合/改口指令在 HTTP/CLI/stdio MCP/Chrome 绕过 `clarify`，造成 60 次静默改坏稿件与 20 次静默写复核）与 `R2-REV4-S2`（12 类代表题 / 34 次真实复核被服务受理落库却全部击穿独立审计 `tests/b043-audit.ts` 退出码 `1`）。

---

## 四、清理、脱敏与只读完整性核验

- **子代理释放**：2 名 `research` 子代理（`47eaeb50`、`60cf8b88`）已全部释放，活跃子代理数 **`0`**。
- **临时文件与进程清理**：全部临时站点已销毁，`r2-rev4-evidence/` 与 `repo-r2-rev4/` 残余 `*.token = 0`、`*.sqlite* = 0`、`dist/` 已清理、残留服务/浏览器进程 **`0`**。
- **脱敏扫描**：`r2-rev4-evidence/logs/`、`r2-rev4-report.md`、`r2-rev4-summary.json` 凭据头与令牌环境变量扫描命中 **`0`**。
- **只读完整性**：比对 `logs/00-before-snapshot.json` 与 `logs/99-after-snapshot.json`，`../../../..`（`HEAD`/`TREE`/`git status`）与 `repo-r2-rev4` 全部 96 个文件 SHA-256 差异均为 **`0`**。
