# S05 第二轮 Mac mini 正式独立复验与默认 WAL 千并发核账总报告（`1e6cc801`）

- **复验对象**：S05（机主暂停本机后，站点一受理即阻止后续新派发，设备实际确认与在途结果分别如实显示），第二轮正式独立复验（回单：`msg-redacted`）
- **总裁决**：**通过（PASS）** — **0 项 S05 阻断缺陷**。原卡全部七行（`S05-A1` 至 `S05-A6`、`S05-R01`）、开工查重、首轮退修项 `S05-A5-01`、默认 SQLite WAL 独占千并发持续 62 秒压测、以及双独立三源逐笔核账均在全新隔离副本上独立复验通过。另按纪律原样如实报告 4 遍完整全量 `pnpm test:e2e` 结果（2/4 全绿、2/4 各偶发 1 例失败），两处失败均已代码级+复现级实锤为 **B04.3 基线既有非 S05 竞态**（1 项纯测试设施竞态 `tests/network-site.ts:63`，1 项 B04.3 既有前端 `rAF` 抢焦观察 `web/SelectionReply.tsx:322–326`），详见第 3 节与第 6 节。
- **复验时间**：`2026-12-22 21:16–22:10 +08:00`
- **唯一工程（全程只读零修改）**：`../../../..`
- **新冻结提交核验**：
  - `HEAD`：`1e6cc8016600d233459b68fcaac7034bc1840cad`
  - 唯一父提交：`62809ee1a0f71cab17e99e49abbfd48982d1f466`（首轮冻结版）
  - 原起跑基线：`98e7166a190db83f119c0b7f0bfc030d76882893`（B04.3 签收版）
  - 冻结树：`7b678e19a4bbe0d6145aa00a5f70aa863321f0b5`
  - 增量差异（`62809ee1..1e6cc801`）：经逐字节核实**仅**修改 `tests/b042.browser.ts` 净增 3 行（`+import { initialObservation } from './b043-browser-observer.ts'` 及两处 `+await initialObservation(site.db)`），0 删改产品代码，0 放宽核账断言。
  - 治理与口径校验：`team/当前任务.md` SHA-256 `02d96e95772997f193909e53909778577dd816466750471a3e44c86977c87075`；`prep/s05/INDEX.md`（含 `msg-redacted` 附记）SHA-256 `5d6598188d3973239fab60c4add9a05f5ca2dcaf893f7d59aa8cdc0f69ea6e01ce`。
- **隔离运行根目录**：`../../s05-1e6cc801-r2-macmini/`（首轮目录 `../../s05-62809ee1-macmini/` 原样保留零触碰）
- **运行环境**：Mac mini（macOS arm64），`source $BOTCAMP_ENV`，Node `v24.23.0`，pnpm `10.34.9`，SQLite `3.51.0`，Google Chrome `159.0.8154.113`，外层无网无密钥替身（`/usr/bin/sandbox-exec (deny network*)`）。全程禁用真实外部大模型、真实账号/凭据、外发、付费与部署。

---

## 1. 并行执行模式、分工与模型档位核实

- **实际执行模式**：因邮件唤醒会话下原生 `/swarm` 工具受平台策略约束不可无提示调用，严格依 `QA-交验执行约定.md` 降级采用**同档 Orca 托管并行**（`orca orchestration worker-start --worktree current --agent antigravity --model gemini-4-neon-xhigh`），不复用首轮成绩，不扩项、不重复开组。
- **参与规模与并发结构**：总计 **8 个角色**（常驻 QA 1 名 + 独立托管复核成员 `r2-rev1` 至 `r2-rev7` 共 7 名）；
  - Phase 1（并行功能/静态/双屏/升级/回归）：`r2-rev1..6` **峰值同时并发 6 名**；
  - Phase 2（常驻 QA 独占压测）：确认全部 6 名成员退出、宿主机 0 竞争进程后，常驻 QA **独占**执行默认 SQLite WAL 分档发压与首轮核账；
  - Phase 3（独立零复用只读核账）：压测完全停服落盘后启动 `r2-rev7` 独立从零编写只读复算脚本交叉核账。
- **全部 7 名托管成员有效档位核实**（已落盘 `evidence/worker-show-r2-rev1..7.json` 并与 `worker_done` 载荷一致确认均为 **`antigravity / gemini-4-neon / xhigh`**）：

| 成员 | Task ID / Dispatch ID | 有效档位 | 独立复核范围 | 结论 | 专属报告 |
|---|---|---|---|---|---|
| `r2-rev1` | `task-redacted` / `ctx-redacted` | `gemini-4-neon / xhigh` | 增量与整卡 46 文件双轴审查、开工查重、`pnpm check`、双态与 5 类对抗动态实测（259 断言） | **PASS** | `r2-rev1-evidence/REPORT.md` |
| `r2-rev2` | `task-redacted` / `ctx-redacted` | `gemini-4-neon / xhigh` | `S05-A1` 受理/确认先后与完整控制状态机、30 轮 `S05-R01` 双进程竞态、`architecture-runner` 等效 | **PASS** | `r2-rev2-evidence/REPORT.md` |
| `r2-rev3` | `task-redacted` / `ctx-redacted` | `gemini-4-neon / xhigh` | `S05-A2` HTTP/CLI/stdio MCP 三端同构等价、权限矩阵与动态机主、旧代次受托阻断、四类隔离与脱敏 | **PASS** | `r2-rev3-evidence/REPORT.md` |
| `r2-rev4` | `task-redacted` / `ctx-redacted` | `gemini-4-neon / xhigh` | `S05-A3` 默认 WAL 三态冷重启、丢响应幂等、16 路并发、13 类密钥故障/SIGKILL 与 `S05-A6` v9 真实升级及 4 步回退 | **PASS** | `r2-rev4-evidence/REPORT.md` |
| `r2-rev5` | `task-redacted` / `ctx-redacted` | `gemini-4-neon / xhigh` | `S05-A4` 真实 Chrome 1280×800（鼠标+键盘）与 390×844（`hasTouch+tap` 触控模拟）双屏 8 项全路径与 B 进程探针 | **PASS** | `r2-rev5-evidence/REPORT.md` |
| `r2-rev6` | `task-redacted` / `ctx-redacted` | `gemini-4-neon / xhigh` | `S05-A5` 构建、708 无界面回归、10 升级套件、3 历史审计器 v10 篡改抽检、`S05-A5-01` 复验及 4 遍全量 `pnpm test:e2e`（含 `F52 Chrome 1440` 根因实证） | **S05 项全绿**（原样披露 2 项 B04.3 既有全量竞态） | `r2-rev6-evidence/REPORT.md` |
| 常驻 QA | 协调与独占发压裁决 | 常驻旗舰最高档 | 冻结基线与隔离导出、独占默认 SQLite WAL 千并发持续 62s 发压、首轮核账、最终裁决与资源清理 | **PASS** | `loadtest-evidence/qa-s05-loadtest-report.json` / `ledger-audit/` |
| `r2-rev7` | `task-redacted` / `ctx-redacted` | `gemini-4-neon / xhigh` | 从零独立编写只读复算脚本对第二轮 381,212 条三源压测账本、71,992 条替身见证与双 WAL 终态库逐笔交叉核账 | **PASS (9/9)** | `r2-rev7-ledger-evidence/REPORT.md` |

---

## 2. 原卡七行（`S05-A1` 至 `S05-A6`、`S05-R01`）与开工查重逐项结论

| 原卡验收项 | 第二轮独立结论 | 核心事实与原始实测指标（全部基于 `1e6cc801` 新隔离副本，0 复用首轮） |
|---|---|---|
| **开工查重与防重复造轮子** | **PASS**（0 阻断） | `r2-rev1` 覆盖 `98e7166a..1e6cc801` 全部 46 个变更文件（45 首轮 + `tests/b042.browser.ts`）：0 重命名/复制/删除，0 本地 Agent CLI 重复能力，0 语义正则/词典推理（唯一新增正则为 `src/binding.ts:9` UUID 文件名格式防穿越），`requestCandidate` 唯一受控于 `src/lease.ts:153`，`src/native.ts` 严格隔离，账号授权开关与设备暂停严格分离，解绑仅撤销本站设备关系。 |
| **`S05-A1` 机主控制顺序、状态机与多态边界** | **PASS**（0 阻断） | `r2-rev1`（259/259 断言通过）+ `r2-rev2`（16/16 检查点通过，197:197 替身-租约严格 1:1 闭合）：① 暂停前 7 路派发全通；② 无 watcher 未确认窗口内 14/14 拒绝进程 B（含 7 路 `Expect: 100-continue` 半发体），`confirmedAt` 保持 `null`；③ 真实 watcher 确认按 `device_events.seq` 严序落库（`pause seq=31 < confirmed seq=32`），冷重启保留；④ 暂停不自动取消在途，显式 `cancel` 下忽略 `SIGTERM` 的迟答 100% 拒交（`discarded`、0 交付）；⑤ `pause→resume` 跨代旧在途与 4 类已就绪旧预览全返 `409 stale`；⑥ `unbind` 清空凭据且保留全部历史，`bind` 生成新 ID/新密钥且保持 `paused`，旧密钥 `resume` 返 `503 disconnected`；⑦ 真实 >6s `SIGSTOP/SIGCONT` 租约过期报 `uncertain/expired` 且迟答返 `409 expired`；⑧ 29 项三阶段（`claim` 8 / `renew` 10 / 纯 `submit` 11，纯 `submit` 硬断言 `renew=0`）失权矩阵 0 交付；⑨ 暂停/解绑/断开三态均 0 替身启动、0 误写、16 项非派发确定性操作全可用；⑩ 账号授权开关与设备暂停严格独立。 |
| **`S05-A2` 三端等价（HTTP/CLI/MCP）与权限/职责隔离** | **PASS**（0 阻断） | `r2-rev3` 4 大板块全通（退出码 0）：① stdio MCP `tools/list` 30/30 工具及 JSON Schema 与 `packages/contracts/index.ts` 零差异；② 13 类（19 组）非法业务输入 + 7 项传输层非法请求在 HTTP/CLI/MCP 统一拒收 `invalid`（0 写入、0 替身）；③ 三套独立默认 WAL 同构站点 50 步全流程（含全部 5 类控制、7 路派发与确定性操作）三端响应、25 张表最终行数与 10 次替身分布 100% 一致；④ 跨 6 方向同键幂等、8 组异载荷冲突 `409 conflict`、4 非机主防探测 `403 forbidden` 字节不可区分；⑤ 8 类未认证/设备密钥冒用拒 `401`，动态机主 `BC_DEVICE_OWNER=b` 下 `a` 被拒、`b` 全生命周期可控；⑥ 未批与**已预批**旧代次受托候选跨 `pause`/`resume`/`unbind`/`bind` 在三端 100% 阻断；⑦ `assisted.ts` + `revision.ts` 10 项在途逐点核权全过；⑧ 四类操作隔离、13 类金丝雀 × 17 表面 0 泄密、`service.ts` 13 项同步路由边界全过。 |
| **`S05-A3` 默认 SQLite WAL 持久化、冷重启、丢响应幂等与故障恢复** | **PASS**（0 阻断） | `r2-rev4` Suite 1–3 全通（退出码 0）：① 官方 `setup.ts` 原生建站默认 `wal/user_version=10/synchronous=FULL/fk=1/ok`，单/双进程未确认暂停、已确认暂停、已解绑三态冷重启全保留且历史 7 表 SHA-256 100% 一致；② TCP RST 强断丢响应覆盖全部 5 类控制与 4 类业务派发，跨 A/B/CLI/MCP/冷重启原键重放回执一致且替身仅执行 1 次；③ 16 路双进程（8A+8B）同键同/异载荷并发均仅落 1 份回执、1 次替身；④ 13 类 `binding.ts` 密钥故障/篡改（缺失/翻 bit/0B/31B/33B/软链/硬链/目录/FIFO 2ms 防阻塞/`0640`/`0604`/`0000`/路径穿越）及在途改密均 Fail-Closed 拒派/拒 `resume`/零伪确认且恢复密钥自愈；⑤ 只读库、写锁超时、3 类触发器写失败全原子回滚、在途与 30 路并发写中真实 `SIGKILL` 零半份状态。 |
| **`S05-A4` 桌面鼠标/键盘与窄屏触控模拟真实 Chrome 界面验证** | **PASS**（0 阻断） | `r2-rev5` 真实 Google Chrome `159.0.8154.113` 在独立双进程 WAL 站点上分别以桌面 1280×800（鼠标+键盘）与窄屏 390×844（`hasTouch: true, tap`，明确标注非物理真机）走通全部 8 项路径（0 `pageerror`、0 外发、0 水平溢出，产出 28 张脱敏截图）：① 设备区与 Claude Code 授权区分离及暂停前成稿；② 未确认窗口仅显「站点已受理」「等待设备确认」（零假确认、零强杀文案），进程 B 7ms/14ms 即返 `409 paused` 且只读库 `confirmed IS NULL`；③ 真实确认后刷新重开一致，暂停态读历史与原样保存可用、派发拒阻保留原文；④ 长耗时在途暂停不自动取消，显式取消收到 `SIGTERM` 后迟答仍拒交归「未交付」；⑤ 恢复新代次成功派发；⑥ 解绑二次确认（保留零写入、确认解绑历史保留、重绑保持暂停）；⑦ 断网未达与已提交丢回执「核对原请求」原键幂等复放；⑧ 切号 `b` 完全隔离且进程 B 4 项越权全 `403`。 |
| **`S05-A5` 构建、历史审计器、回归与 `S05-A5-01` 复验** | **PASS**（0 项 S05 阻断；原样披露 2 项 B04.3 既有全量并发竞态） | `r2-rev6` 实证：① `pnpm check`（0）、`pnpm build`（0）；② `pnpm test:headless` **44 文件 / 708/708 PASS**（0 跳过）；③ 全部 10 个 `tests/*-upgrade.ts`（只读 `GIT_DIR`）**113/113 PASS**；④ 历史审计器 `b041`/`b042`/`b043` schema v10 正向全通 + **15/15 篡改拒收**（含向 `b042-audit.ts` 注入 1 行多余 `device_events` 精确拒收，证明未放宽核账）；⑤ **`S05-A5-01` 已关闭**：`tests/b042.browser.ts` 仅增 3 行 `initialObservation(site.db)`，原失败命令连续 5 遍单跑 **5/5 全通**，2 并发 18 浏览器文件 **193/193 全通**，4 遍全量中 `tests/b042.browser.ts` 与 `tests/s05.browser.ts` 均 **4/4 全绿**；⑥ 4 遍原样全量 `pnpm test:e2e`（`availableParallelism=10`）结果如实报告见第 3 节（Run 1/4 全绿 193/193，Run 2/3 各败 1 例且均实锤为 B04.3 既有竞态，0 项 S05 回归）。 |
| **`S05-A6` v9 真实升级与 4 步回退演练** | **PASS**（0 阻断） | `r2-rev4` Suite 4 全通（退出码 0）：① 用真实 `parent-v9-base`（`98e7166a`）造齐历史 7 表、`completed=3`/`ready=2`/`processing=3` 三态；② WAL v9→v10 WAL 与 DELETE v9→v10 WAL 双并发升级均生成 `0600` 自动备份 `before-s05-*.sqlite`（SHA-256 100% 匹配且隔离回读通过），22/22 张 v9 表 SHA-256 100% 一致，仅 `ready` 预览补登 `device_leases`，3 条遗留 `processing` 复放返回 `unknown/processing` 且 **0 次二次执行**；③ 12 项升级失败防护（覆盖 8 大类）全部拒启且零静默建空库；④ 双进程 4 步回退演练（停派发 → 留控制与历史 → 核清在途至 0 → 恢复新代次且 `gen3→4→5` 跨代存活迟答零污染）全通。 |
| **`S05-R01` 双进程竞态、千并发压测核账与 `architecture-runner` 等效** | **PASS**（0 阻断、0 违规） | ① `r2-rev2` 30 轮双进程并发竞态（10 `pause` + 10 `unbind` + 10 `agent_consent_off`，480 笔派发）：严格后发区 261/261 零放行、预领迟答 148/148 零交付、替身 151:151 精确闭合；`architecture-runner` 等效复验（异节点暂停拒领、解绑旧凭据与迟答失效、双节点冷重启）全通；② 常驻 QA 独占默认 WAL 分档压测（`c1000` 62.000s 稳态 / 62.781s 全跨度、峰值在途 1,000、累计 374,674 / 台账 381,212、0 超时、0 非预期错）+ 常驻 QA 与零复用 `r2-rev7` 双独立三源核账均 **0 违规 PASS**，详见第 4 节。 |

---

## 3. `S05-A5-01` 复验与 4 遍完整全量 `pnpm test:e2e`（含 `F52 Chrome 1440`）专项核实与裁决说明

严守“**勿将单跑冲抵全量，若确有失败先排除测试设施再按原条件集中裁决，不新增门槛、场景或评审轮次**”纪律，完整保留并列举 4 遍原样全量 `pnpm test:e2e`（Mac mini `availableParallelism=10`，只读 `GIT_DIR`）的逐遍实测结果：

| 遍次 | 退出码 | 通过 / 总数 | `F52 Chrome 1440` | `F52 Chrome 375` | `tests/b042.browser.ts` & `tests/s05.browser.ts` | 原始日志（`r2-rev6-evidence/`） |
|---:|---:|---|---|---|---|---|
| **Run 1** | `0` | **193 / 193** | **PASS** (26.0s) | **PASS** (31.0s) | PASS / PASS | `04-full-pnpm-test-e2e.log` |
| **Run 2** | `1` | 192 / 193 | **PASS** (25.4s) | **FAIL** (`tests/network-site.ts:63`) | PASS / PASS | `04-full-pnpm-test-e2e-run2.log` |
| **Run 3** | `1` | 192 / 193 | **FAIL** (`tests/b043.browser.ts:265`) | **PASS** (30.3s) | PASS / PASS | `04-full-pnpm-test-e2e-run3.log` |
| **Run 4** | `0` | **193 / 193** | **PASS** (24.2s) | **PASS** (27.2s) | PASS / PASS | `04-full-pnpm-test-e2e-run4.log` |

### 两处全量偶发失败的代码级 + 独立复现级根因实锤
1. **Run 2 `F52 Chrome 375`（`tests/b043.browser.ts:196` → `tests/network-site.ts:63`）—— 100% B04.3 既有测试设施竞态**：
   - `git diff 98e7166a..1e6cc801 -- tests/network-site.ts` 为空（代码源自 B04.3 前提交 `bb0c52d`）。
   - `tests/network-site.ts:63` 每 25ms 轮询 `existsSync(file) ? readFileSync(file,'utf8').trim().split('\n').map(s=>JSON.parse(s)) : []`。高并发 I/O 下子进程刚 `O_CREAT` 创建 0 字节 `.calls` 文件尚未 `write()` 落盘时，主进程读得 `""`，`"".trim().split('\n')` 返回 `[""]`，致 `JSON.parse("")` 抛 `SyntaxError: Unexpected end of JSON input`。
   - **归类**：**既有测试设施/测试桩竞态**（非产品代码，非 S05 改动）。修复方向：仅解析以 `\n` 结尾的非空完整行。
2. **Run 3 `F52 Chrome 1440 离线点击发送`（`tests/b043.browser.ts:265` `<button disabled>` 超时）—— 100% 实锤为 B04.3 既有前端 `rAF` 抢焦竞态（与离线及 S05 无关）**：
   - `git diff 98e7166a..1e6cc801 -- web/SelectionReply.tsx` 为空；`tests/b043.browser.ts` 该离线发送段亦为 B04.3 基线既有代码。
   - **精确触发链**：`web/SelectionReply.tsx:314–326` 在点击「引用整稿」后无条件异步调度 `requestAnimationFrame(() => { focusField.current?.focus(); ... })`。`tests/b043.browser.ts:252–254` 紧接着依次执行 `press('引用整稿')` → `核对原句.fill(phrase)` → `改稿要求.fill(launchQuestion)`。在 9–10 并发 Chrome 重载下，延迟的 `rAF` 恰好落在 Playwright `fill()` 两步（先 `focus`、后 CDP `insertText`）之间，将焦点从「改稿要求」抢回「核对原句」，把问题拼进「核对原句」（`"支持离线使用请 Codex 查一下，这个功能上线了吗？"`），使「改稿要求」保持 `""`、「发送」按钮按业务规则安全维持 `disabled`；因 L255 本就断言「发送」此时应禁用，问题潜伏至 L265（`setOffline(true)` 后的 `press('发送')`）才表现为 6500ms 超时。
   - **独立复现证据**：`r2-rev6` 未改动任何仓库代码，用 `diagnose-f52-1440.ts` 启动 8 并发 Chrome 直接 **2/8 复现出完全一致 DOM 状态并截屏取证**（`r2-rev6-evidence/diag-repro-w5-i1.png`、`diag-repro-w7-i1.png`），同时完整解释了开发侧此前“全量超时、隔离单跑一次通过”的原因。
   - **归类与裁决依据**：该现象**不是 S05 回归、与 `setOffline(true)` 及暂停/代次逻辑无关、不造成误写/失权/不可恢复状态或账本失真**；按原卡 `S05-A5`（“本卡不破坏 B00–B04.3 已有构建、无界面与浏览器回归，历史审计脚本仍可通过”）、`team/当前任务.md`（“此前观察另存，不并入本卡”）及既有不扩界规则，**不构成本卡阻断项**，将其单列为 **既有 B04.3 非 S05 观察**（修复方向：`web/SelectionReply.tsx:322–326` 改用 `useLayoutEffect` 或聚焦前检查焦点未被切走），建议 Lead 另案跟踪处理。

---

## 4. 第二轮独占默认 SQLite WAL 千并发压测与双独立三源逐笔核账结果

由常驻 QA 在 `1e6cc801` 专属冻结副本 `repo-r2-loadtest`（无其他并发任务干扰）上**全新独占重跑**默认 SQLite WAL 双站四进程真实业务混合压测（`SEED=2026122206`，`HOT owner=a` 进程 A/B + `COLD owner=b` 进程 A/B，每虚拟客户预热 1:1 固定连接避免本机 `somaxconn=128` 建连雪崩，外层 `sandbox-exec (deny network*)` 编译型 C 替身 + 惰性 helper）。随后分别由常驻 QA 审计脚本（`qa-s05-r2-ledger-audit.mjs`）与**零复用独立只读成员 `r2-rev7`**（`r2-rev7-independent-audit.mjs`，严格 `DatabaseSync(..., { readOnly: true })` + 流式 NDJSON，5 个核心输入文件前后 SHA-256 零改写）完成双独立三源交叉核账。

### 4.1 分档实测指标（来源：`loadtest-evidence/qa-s05-loadtest-report.json` 与 `r2-rev7-summary.json`）

| 阶段 | 目标并发 | 稳态时长 / 账本全跨度 | 峰值在途（扫描线实测） | 稳态请求 / 账本 HTTP 请求 | 吞吐 (RPS) | 成功 / 预期拒收 / 非预期 / 超时 | P50 / P95 / P99 / Max (ms) | 门槛 |
|---|---:|---|---:|---:|---:|---|---|---|
| `warmup` | 100 | 10.001s / 10.387s | 100 | 26,640 / 27,448 | 2,663.7 | 23,221 / 3,419 / **0** / **0** | 14.97 / 141.30 / 341.61 / 897.10 | PASS |
| `c50` | 50 | **16.000s** / 16.346s | **50** | 48,159 / 49,049 | 3,009.9 | 41,489 / 6,670 / **0** / **0** | 5.52 / 64.68 / 171.03 / 1,109.41 | PASS (≥15s) |
| `c200` | 200 | **16.002s** / 16.413s | **200** | 45,831 / 46,893 | 2,864.1 | 38,836 / 6,995 / **0** / **0** | 35.29 / 240.87 / 475.23 / 1,330.36 | PASS (≥15s) |
| `c500` | 500 | **15.999s** / 16.504s | **500** | 49,501 / 50,788 | 3,094.0 | 41,577 / 7,924 / **0** / **0** | 108.54 / 498.99 / 740.94 / 1,276.06 | PASS (≥15s) |
| **`c1000`** | **1,000** | **62.000s / 62.781s** | **1,000**（全入口 1,003；稳态 p50/p95=1,000 持续 62.3s） | **204,543 / 206,505** | **3,299.1** | 168,731 / 35,812 / **0** / **0** | 214.72 / **974.22** / 1,488.28 / 2,245.31 | **PASS (≥60s, =1,000)** |
| **合计** | — | — | **1,000** | **374,674 / 380,683**（总台账 **381,212**） | — | **0 非预期 / 0 超时** | 队列 P95 `0.06ms`；4 进程 RSS 稳定 302–335 MB | **PASS (≥10,000)** |

- **峰值连续真实读写**：`c1000` 全部 7 个 10 秒窗持续产生成功读（2,884–22,060/窗）与成功落库写（884–5,065/窗），`hot` 库提交跨度 68.014s（新建 `tasks` 11,517 笔）、`cold` 库提交跨度 62.715s（新建 `tasks` 9,047 笔），0 假高并发。
- **跨端入口与 4 项同步突发 + 恢复冷重启**：
  - 穿插 CLI **60** 笔（40 ok、20 预期 `forbidden`、0 非预期）与 stdio MCP **60** 笔（39 ok、21 预期拒收、0 非预期），全部回执落库一致。
  - 突发 ① 同键控制 32/32 ok，1 个唯一 `receiptId`，1 个唯一 `generation=28`；
  - 突发 ② 同键异载荷 16 `resume` ok + 16 `unbind` `conflict`，唯一 `receiptId`；
  - 突发 ③ `S05-R01` 10 轮双进程暂停竞态 240 笔并发派发 + 10 笔 B 进程探针 100% 拒派 `paused`，无 watcher 突发 `gen=50` `confirmedAt === null` 且库内 0 `confirmed`；
  - 突发 ④ `unbind` 在途 6 笔 6/6 拒交 `unbound`（0 泄漏交付，与 6 笔 `renew-denied(unbound)` 一一对应）；
  - 停压后 **68ms** 即恢复正常读写（`inFlight=0`），双站冷重启后 HTTP/CLI/MCP 三端验证一致，压前/压后/冷重启/终态双库均为 `journal_mode=wal`、`user_version=10`、`integrity_check=ok`、`foreign_key_check=[]`。

### 4.2 双独立三源逐笔核账结果（常驻 QA + 零复用只读 `r2-rev7`，全部 0 违规）

| 零容忍核账断言 | 常驻 QA (`qa-s05-r2-ledger-audit.mjs`) | 独立只读 `r2-rev7` (`r2-rev7-independent-audit.mjs`) | 关键对账数字（双库合计 / 分库） |
|---|---|---|---|
| ① 暂停/解绑生效后零新派发 | **PASS (0)** | **PASS (0)** | `device_events.seq` 权威状态机 `hot` 16,486 + `cold` 19,526 笔 `claim` 与全部 `launch` 0 违规；客户端严格后发窗 `hot` 8,649（24 窗）+ `cold` 12（1 窗）0 放行 |
| ② 过期/旧代次/取消/解绑/撤权零交付 | **PASS (0)** | **PASS (0)** | `submitted`（`hot` 13,104 + `cold` 16,445）提交序全合法；`discarded`（`hot` 3,382 + `cold` 3,081）0 落账；含 `hot` 1 笔 34ms 竞态跨代 `call_id=a8752b18...` 被二阶段复核返 `409 stale` 0 落账实证 |
| ③ 同键重试零重复与同键冲突零放行 | **PASS (0)** | **PASS (0)** | 85,562 唯一请求键（常驻 QA 58,403 业务幂等键 + 控制/复放键）多回执 = 0、冲突放行 = 0、替身重复执行 = 0 |
| ④ 已确认记录与已有历史零丢失、零孤立租约 | **PASS (0)** | **PASS (0)** | 145,463 业务回执 + 8,329 控制回执 + 1,579 `task.revise` 预览 100% 落库一致；两库压前基线哈希 100% 保留；两库未结租约 `ended IS NULL` = **0** |
| ⑤ 受理先于执行确认真实性零伪造 | **PASS (0)** | **PASS (0)** | `hot` 37 + `cold` 3 次 `confirmed` 全部严格 `confirmed.seq > accept.seq`（含 `hot gen=22` 同毫秒 `seq 40156 → 40157` 实证）；120,946 次客户端状态读 0 伪造；无 watcher `gen=50` 0 `confirmed` |
| ⑥ 越权写入与脱敏零泄密 | **PASS (0)** | **PASS (0)** | 19,047 笔越权 0 成功；全部 14 笔预启动 superseded `task.revise` `forbidden`（`hot` 7 + `cold` 7）逐笔验证 `expires<0 && launched IS NULL && receipt IS NULL && witness_start=false`；全库全日志 0 canary/凭据泄密 |
| ⑦ 替身见证 1:1 双射与信号实证 | **PASS (0)** | **PASS (0)** | `hot` 16,477=`launchedLeases`=`16,467 done + 10 sigterm`（10 `sigterm` = 10 `cancel` 精确 1:1，含 9 `renew` + 11 `renew-denied`）；`cold` 19,519=`launchedLeases`=`19,519 done + 0 sigterm`；5 只读输入文件前后 SHA-256 零改写 |

---

## 5. 真实环境、进程替身与未测边界分列（严禁跨层代签）

1. **真实业务与持久化层（已实测）**：本机回环双独立服务进程（`src/server.ts`）、官方 `src/setup.ts` 初始化的默认 SQLite WAL（`user_version=10`）、真实 HTTP / 业务 CLI（`src/cli.ts`）/ 受限 stdio MCP（`src/mcp.ts`）、真实 `parent-v9-base`（`98e7166a`）WAL/DELETE 跨版本升级与备份恢复、真实设备密钥校验/代次状态机/租约心跳/权限隔离，以及 Google Chrome `159.0.8154.113` 桌面端交互。
2. **协议、无网进程替身与窄屏触控模拟层（已实测，仅证协议/控制链路/窄屏交互）**：
   - 外层 `/usr/bin/sandbox-exec (deny network*)` 无网无密钥编译型/脚本替身与惰性 helper（实证禁网 `EPERM`、环境变量脱敏、全套 Claude 隔离参数、真实 `SIGTERM` 取消与迟答拒交、1:1 见证闭合）；
   - Chrome 390×844（`hasTouch: true, isMobile: true, tap`）为桌面浏览器窄屏触控模拟，**非物理真机**。
3. **本卡未测与不代签范围**：
   - 真实外部 LLM 推理质量、语义准确度、真实账号 OAuth/API 凭据、外发与付费调用（替身层不代表真实大模型效果）；
   - 物理真机（iOS/Android）触控；
   - 多机发现与远程扫码配对（S18）、云端 PostgreSQL / 生产部署；
   - `src/binding.ts:26` 跨 UID 文件属主校验（非 root 运行账户下仅做静态代码核验，未 `chown` 实测）。

---

## 6. 既有非阻断观察与测试设施记录（单列，不并入本卡阻断门槛）

1. **（首轮保留）`src/device.ts:53` / `src/schema.ts:393` 孤立未引用密钥文件**：`bind` 先写 `0600` 新 `device-<uuid>.token` 再写 SQLite，若后续写库异常回滚，SQLite 原子回滚至 `unbound`（无半份状态/越权风险），但磁盘可能残留未引用文件。
2. **（首轮保留）`src/lease.ts:144–155` `BEGIN IMMEDIATE` 内同步拉起子进程**：消除 TOCTOU；本轮 1,000 并发压测实测队列 P95 `0.06ms`、整体 P95 `974.22ms`、0 超时。
3. **（首轮保留）`src/lease.ts:65` vs `src/revision.ts:606` 预启动 superseded `task.revise` 返 `403 forbidden`**：同任务极短竞态窗口下未启动预览已被后单置 `expires=-1` 时返 `403 forbidden` 而非 `409 stale`（0 启动、0 写入，本轮 14 笔全部逐笔核实闭合）。
4. **（首轮保留）`src/agent.ts` 关授权在途内部事件 reason**：HTTP 正确返 `503 disconnected` 且 0 交付，内部 `renew-denied` 记 `forbidden`；暂停后再取消返 `409 paused`（0 写入）。
5. **（首轮保留）`web/DeviceSettings.tsx` 持续全断网后刷新红字消失**：`pending` 与「核对原请求」按钮及禁用锁均完好保留、原键重试正常，仅红色说明文字在刷新后被清除。
6. **（首轮保留）其余微项**：`src/client.ts` 15s 与 `src/native.ts` 60s 超时差值；`SIGKILL` 后未结租约如实显示 `uncertain/expired`；`EditDialog.tsx` 少量错误映射重复；Vite 构建 `lucide-react` `"use client"` 常规提示。
7. **（本轮全量 E2E 新定位 · 既有测试设施竞态，非 S05）`tests/network-site.ts:63`**：25ms 轮询 0 字节 `.calls` 文件偶发 `JSON.parse("")`，致全量 Run 2 `F52 Chrome 375` 失败（`git diff 98e7166a..1e6cc801` 为空）。
8. **（本轮全量 E2E 新定位 · 既有 B04.3 非 S05 观察）`web/SelectionReply.tsx:322–326` + `tests/b043.browser.ts:252–254`**：点击「引用整稿」后异步 `rAF` 在高并发 Chrome 重载下偶发抢回焦点，致全量 Run 3 `F52 Chrome 1440` 发送按钮保持禁用超时（2/8 独立复现并截屏，与 `setOffline(true)` 及 S05 无关，0 误写/失权/账本失真；建议 Lead 另案跟踪修复）。

---

## 7. 证据清单、可重跑入口与资源清理核实

### 核心证据路径（`../../s05-1e6cc801-r2-macmini/`）
- 本总报告：`evidence/S05-QA-MacMini-第二轮独立复验报告-1e6cc801.md`
- 模型档位核实：`evidence/worker-show-r2-rev1.json` .. `evidence/worker-show-r2-rev7.json`
- 分组独立报告与原始证据：`r2-rev1-evidence/REPORT.md` .. `r2-rev6-evidence/REPORT.md`、`r2-rev7-ledger-evidence/REPORT.md`（含 `r2-rev7-summary.json`、`r2-rev7-independent-audit.mjs`）
- 第二轮压测与核账原件：`loadtest-evidence/{qa-s05-loadtest-report.json,client-ledger.ndjson,witness-hot.ndjson,witness-cold.ndjson,site-hot-final.sqlite,site-cold-final.sqlite,baseline-snapshots.json}`、`ledger-audit/qa-s05-ledger-audit-summary.json`

### 一键可重跑入口（保留唯一干净冻结副本 `repo-r2-loadtest` 与 `git-mirror.git`）
- 重跑第二轮千并发 WAL 压测与常驻 QA 核账：
  `source $BOTCAMP_ENV && node ../../s05-1e6cc801-r2-macmini/scripts/qa-s05-r2-loadtest.mjs && node ../../s05-1e6cc801-r2-macmini/scripts/qa-s05-r2-ledger-audit.mjs`
- 重跑 `r2-rev7` 独立只读三源复算：
  `source $BOTCAMP_ENV && node ../../s05-1e6cc801-r2-macmini/r2-rev7-ledger-evidence/r2-rev7-independent-audit.mjs`
- 重跑 `S05-A5-01` 专项与完整回归（在 `repo-r2-loadtest` 只读 `GIT_DIR` 下）：
  `source $BOTCAMP_ENV && cd ../../s05-1e6cc801-r2-macmini/repo-r2-loadtest && GIT_DIR=../../s05-1e6cc801-r2-macmini/git-mirror.git GIT_WORK_TREE=$PWD pnpm test:headless && node --test tests/b042.browser.ts`

### 资源清理与隔离完整性核实
- **进程与端口**：全部 7 名托管成员已 `finished`，全部自启服务、Chrome、MCP 与替身子进程均已关闭，`ps aux` 巡检 `s05-1e6cc801-r2-macmini|qa-s05-r2|r2-rev` 为 **0 残留**。
- **临时副本清理**：已移除 `repo-r2-rev1..6`、`base`、`parent-v9-base`、`site-qa-s05-hot`、`site-qa-s05-cold`、`loadtest-evidence/stubs`，仅保留结构化报告、只读证据、脚本、`git-mirror.git` 及 1 份干净冻结副本 `repo-r2-loadtest`。
- **源仓与首轮证据未触碰**：`../../../..` 仍位于 `1e6cc8016600d233459b68fcaac7034bc1840cad`（树 `7b678e19a4bbe0d6145aa00a5f70aa863321f0b5`），源码零改动；首轮目录 `../../s05-62809ee1-macmini/` 原样完好。GitHub 事宜留由 Lead 单独处理。
