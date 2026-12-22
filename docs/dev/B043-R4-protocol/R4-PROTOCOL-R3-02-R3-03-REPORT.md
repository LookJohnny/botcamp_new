# B04.3 第四轮 · R3-02 / R3-03 协议三端、双屏黑盒与三树对照报告

- **会话配置**：`Configured model=gemini-4-neon effort=xhigh`（仅开发与独立复核会话档位，不作为产品端 Agent 或真实推理能力证据）
- **派工标识**：`task-redacted` / `ctx-redacted` / `orca_session_id:ref-redacted`
- **独占证据目录**：`../B043-R4-protocol/`
- **执行边界**：全程仅使用精确树干净隔离导出 + 正式 `pnpm build` / `pnpm site:init` / `pnpm start`，仅最外层用户助手进程采用禁网、无密钥、无用户配置、纯合成的协议替身与无密钥认证哨兵（`sentinelExecutionCount = 0`）。未改动主仓、产品代码、治理文件、已有暂存或其他证据目录；未执行 QA 脚本、未碰 QA 站点或盲题；未执行真实模型、真实认证/Keychain、外发网络、真实付费、提交、推送、部署或正式压测；未重启或转派 N9 Spec 及平台已停任务；QA 栏留空。

---

## 1. 基线、树清单、治理文件与施工包核验

| 项目 | 精确值 / 校验和 | 状态 |
| --- | --- | --- |
| 主仓 `HEAD`（父版） | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | 只读核验一致 |
| 父版树对象 | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`（`tree`, `NON_100644=0`） | 干净隔离导出 |
| R4 首棵产品树（`17-product`） | `1aab773fb77e151b13792de19f854ae7b012d161`（相对 `d8bdefbe` 仅 9 文件，`manifest` SHA-256 `ec93b3a32b3b96854233efc35d6dc3f11bd7b408d345dc133d83dc991f142ee1`，`diff=0`，`NON_100644=0`，独立与外围核账源均未改） | 干净隔离导出 |
| R4 合并树（`21-combined`） | `8515b97a22e1f3f73375b0e03ee266de80c7c80f`（`manifest` SHA-256 `ed27410c04a69bbc212be65e3c07bccefa3bdab8b2c64e444424041d95f6f993`，`diff=0`，`NON_100644=0`；较 `1aab773f` 仅 UI/外围测试变更，后端 `src/*`、DDL 与 `b043` 独立核账源均未变） | 干净隔离导出 |
| `AGENTS.md` | `5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d` | 核验一致（只读） |
| `team/Dev.md` | `031106187b92f01802f76747fc66376528f7f5f3b9861f849807c0d2331b605c` | 核验一致（只读） |
| `team/当前任务.md` | `84966701604fb7e6c90e48e6f4aa102a5f6f0fb9e86561b3957933146bc46722` | 核验一致（只读） |
| `BotCamp-施工与技能约定.md` | `83a80fb4...` | 核验一致（只读） |
| `B04.3-Agent-Network-移除重复能力.md` | `3eda83d4...` | 核验一致（只读） |
| `全切片去重-校验值.txt` + 九件施工包 | `a39ba537c720c35ec7a1f6895e235e1fd7978151c76335b0f3405bb18a3d394d`（9/9 OK） | 核验一致（只读） |
| `B04.3-R4-改写失效与重新预览.md` | `d25c0e81f1f8e74ce8626796b3cd50d7a33a55b9c629cd2c34aac7a883a98345` | 核验一致（只读） |
| 技能遵循（`~/.agents/skills/`） | `tdd`（先独立封存黑盒判据与预期哈希 `pre-test-r4-seal.sha256`、`pre-test-r4-browser-supplement-seal.sha256`、`pre-test-r4-supplement-seal.sha256`，先在父版跑红再在产品树/合并树原样复验）、`diagnosing-bugs`（多组对照定位根因与反例） | 实际采用并留证 |

---

## 2. X / Y / R4 编号映射与三树实测总表（QA 栏留空）

| 编号 | 对应要求 | 父版 `d8bdefbe`（原版首败保留） | 首棵产品树 `1aab773f` | 合并树 `8515b97a` | QA 栏 |
| --- | --- | --- | --- | --- | --- |
| `R3-02` / `X03` / `X09` / `Y09` | 助手重新授权后未交付旧代 `task.review`（选句/整稿/受托）与 `task.revise(phase:'ask')`（含旧代已完成 `ask`）返回 `409 stale`（0 进程、0 写库）；同代暂断/未知不自动换键；已交付 `review` 按现权重放；双屏保留原句/问题/所选资料并可明确重发，恢复设置零自动发送 | **FAIL**（`ACC-01` FAIL：`503 disconnected`；`CX-03` FAIL；`UI-01` FAIL 困死在 `"原请求重试"`；`ACC-02`/`ACC-03` PASS） | **PASS**（`ACC-01/02/03` PASS，`UI-01` PASS，HTTP/CLI/MCP/冷开与桌面/窄屏均通过） | **PASS**（`ACC-01/02/03` PASS，`CX-03` PASS，`UI-01` & `UI-05` 复核段 PASS） | |
| `R3-03` 选区改写（兼容 B + P1） / `Y02` / `X06` / `X08` / `X18` | 显式取消、本人拒批（`rewrite`）经停用/重授权/冷开稳定 `422 clarify`（状态 `cancelled`）；在途停用首答与重试及再取消均 `503 disconnected`、只读 `revision.status` 为 `409 stale`；已批受托改写停用作废旧确认稳定 `503 disconnected`、状态 `409 stale`（保留 `b03.test.ts:433-448` 且旧批不复活、新候选不继承旧批）；取消与取代按先提交事实锁定；真实 `agent_calls.expires`/`agent_approvals.expires` 不被覆写 | **FAIL**（`ACC-04/05/06/07/08` 全 FAIL；`SUP-04/05` FAIL；在途停用首答误返 `422 clarify`；取消与拒批在重授权后翻成 `503 disconnected`；`revision.status` 均误报 `200 cancelled`） | **PASS（选区改写）**（`ACC-04/06/07/08/09/10` PASS，`SUP-01/02/04/05/07` PASS，`p1NamedSentinelMatched=true`，`afterPreviewExpires=9007199254740989`） | **PASS（选区改写）**（`ACC-04/06/07/08/09/10` PASS，`CX-04` PASS） | |
| **新增偏差 `R4-DEV-01`（后端）** | **`R3-03` 本人拒批不可翻转覆盖三类受托生成：`task.shorten`（`ACC-05`/`CX-01`）与 `task.continue`（`CX-02`）** | **FAIL**（`clarify -> disconnected -> stale`） | **FAIL**（`ACC-05` `deniedShortenConfirm: "stale"`；与 `8515b97a` 同后端） | **FAIL**（`ACC-05` & `CX-01/02`：`grant.decide(approve=false)` 后，停用前 `422 clarify` -> 停用中 `503 disconnected` -> 重授权及冷开翻成 **`409 stale`**） | |
| `d25c0e81` 双屏重预览 vs 重选 vs 核对失败 | 首次点 `"确认改稿"` 即刻只读核对 `revision.status` + `task.read`（0 额外点击、0 生成进程）：未变保留引用与要求直回 `"预览改稿"`，明确点击后新预览(+1)再另确认(0)写 V2；目标真变化清引用提示重选并留要求；`revision.status`/`task.read` 失败留原键 `"原请求重试"` 不误判 | **FAIL**（`UI-02/03/05` FAIL：首击陷在 `"原请求重试"`，次击误报 `"预览已取消"`） | **PASS**（V2 校验脚本 `UI-01..05` 5/5 PASS；注：首版脚本 `r4-dual-screen-browser-1aab773f.json` 因读 `readFinal.json.body` 而非 `history.at(-1).body` 误报 `bodyUpdated=false`，已以未改产品代码的 `verify-r4-8515b97a-dual-screen-browser.ts` 在 `1aab773f` 复核证实 V2 正文确已更新） | **PASS**（`UI-01..05` 桌面 `1440×900` 与窄屏 `375×812` 触控模拟全 PASS，`overflow=false`，V2 正文逐字更新） | |
| `msg-redacted` 跨会话停用顶栏刷新（目标未变） | 本人另一会话停用助手，本页点 `"确认改稿"` 后顶栏只读刷新 `助手设置 · 已启用` -> `助手设置 · 未授权`，0 生成、0 误写 | N/A（父版困在 `503`） | **FAIL**（`UI-06` 桌面与 `UI-06b` 窄屏均未触发 `agent.info`，顶栏仍停在 `助手设置 · 已启用`） | **PASS**（`UI-06` 桌面与 `UI-06b` 窄屏均触发 `agent.info (200)`，顶栏刷新为 `助手设置 · 未授权`，0 生成、V1 未变、`overflow=false`） | |
| **新增偏差 `R4-DEV-02`（前端边界）** | **跨会话停用 + 并发头版推进（目标同时已变化）**（`UI-07`） | N/A | **FAIL**（未调用 `agent.info`） | **部分通过 / 顶栏刷新遗漏（FAIL `UI-07`）**：目标变化重选提示、输入保留、0 生成、0 误改稿（V2 未增写）均正确；**但顶栏未调用 `agent.info`，仍停留在 `助手设置 · 已启用`**（见截图 `screenshots-8515b97a/desktop-ui07-cross-session-disable-plus-target-change.png`） | |
| 独立核账与无密钥哨兵 | 随树 `tests/b043-audit.ts` 退出码 `0`、`sentinelExecutionCount = 0`、`externalIssues = []` | **PASS**（全部站点 `exit=0`, `sentinel=0`） | **PASS**（全部站点 `exit=0`, `sentinel=0`） | **PASS**（全部站点 `exit=0`, `sentinel=0`） | |

---

## 3. 原版（`bb0c52de` / `d8bdefbe`）原始首败证据（完整保留未覆盖）

1. **三端基线复现**（`node .evidence/B043-R4-protocol/repro-r3-02-r3-03-baseline.ts`，退出码 `1`，产物 `r4-baseline-first-fail.json`）：
   - `R3-02`：gen-1 未完成 `task.review`（选句/整稿/受托）与 `task.revise(phase:'ask')`（含在途停用与 gen-1 已完成 `ask`）在重授权 gen-3 后经 HTTP、CLI、stdio MCP 与冷开均返回 `503 disconnected`（0 进程、0 写库）；对照组 `task.submit(organize)` 返回 `409 stale`，已交付 `review` 回执在停用中、重授权后与冷开均 `200` 重放原回执。
   - `R3-03`：主动取消（`b1`）与本人拒批改写（`b2`）在重授权后从 `422 clarify` 翻成 `503 disconnected`；本人拒批缩短（`b2Sh`）在停用中翻成 `503 disconnected`、重授权后翻成 `409 stale`；在途停用改写（`b3`）首答返回 `422 clarify`、重试返 `503 disconnected`、`revision.status` 误返 `200 cancelled`；已批受托改写（`b5`）停用后 `revision.status` 误返 `200 cancelled`。
   - 随树 `tests/b043-audit.ts` 退出码均为 `0`，`sentinelExecutionCount = 0`，`totalDoubleSpawns = 22`。
2. **封存黑盒验收矩阵父版红灯**（先封存 `pre-test-r4-seal.sha256`，执行 `verify-r3-02-r3-03-acceptance-matrix.ts`，退出码 `1`，产物 `r4-acceptance-matrix-baseline-red.json`）：
   - `4/10` 对照 PASS（`ACC-02/03/09/10`），`6/10` 目标缺陷 RED（`ACC-01/04/05/06/07/08`）。
3. **补充黑盒基线红灯**（先封存 `pre-test-r4-supplement-seal.sha256`，执行 `verify-r4-r303-supplement.ts --tree d8bdefbe...`，退出码 `1`，产物 `r4-supplement-baseline-red.json`；及 `verify-r4-continue-and-completed-ask.ts --tree d8bdefbe...`，退出码 `1`，产物 `r4-counterexamples-d8bdefbe.json`）：
   - 父版 `SUP-04`（预签前取消翻成 `disconnected`）、`SUP-05`（`afterPreviewExpires = 9007199254740991` 与主动取消碰撞）、`CX-01..04`（4/4 FAIL）。
4. **双屏 Chrome `159.0.8154.113` 父版红灯**（先封存 `pre-test-r4-browser-supplement-seal.sha256`，执行 `verify-r3-02-r3-03-dual-screen-browser.ts --tree d8bdefbe...`，退出码 `1`，产物 `r4-dual-screen-browser-baseline-red.json` + 截图目录 `screenshots-d8bdefbe/`）：
   - `1/5` 对照 PASS（`UI-04`），`4/5` 缺陷 RED（`UI-01/02/03/05`）：复核/只问困死在 `buttons: ["原请求重试"]`；改写首击 `503` 滞留 `["取消预览","原请求重试"]`，次击 `revision.status -> 200 cancelled` 误提示 `"预览已取消，请重新预览后确认。"`。

---

## 4. `1aab773f` 与 `8515b97a` 新增偏差最小复现、根因与最小改法

### 偏差 1（`R4-DEV-01`，后端，同时存在于 `1aab773f` 与 `8515b97a`）

- **现象与最小复现**：
  - 复现入口：`node .evidence/B043-R4-protocol/verify-r4-continue-and-completed-ask.ts --tree 8515b97a22e1f3f73375b0e03ee266de80c7c80f`（退出码 `1`，产物 `r4-counterexamples-8515b97a.json`）及 `ACC-05`（`r4-acceptance-matrix-1aab773f.json` / `r4-acceptance-matrix-8515b97a.json`）。
  - 步骤：受托 `writer` 发起 `task.shorten`（`CX-01`）或 `task.continue`（`CX-02`）预览 -> 本人 `a` 调用 `grant.decide({ ..., approve: false })` 明确拒绝 -> 停用前确认返回 `422 clarify` -> 本人 `agent.configure(false)` 停用后确认翻成 **`503 disconnected`** -> 本人 `agent.configure(true)` 重授权及冷开后确认翻成 **`409 stale`**（0 进程、0 写库）。同次对照受托 `rewrite`（`CX-04`）四阶段均稳定 `422 clarify`。
- **根因**：`src/assisted.ts:109-118` 在检查 `agent_approvals.decision = 'denied'` 之前先检查 `consent`（停用时返回 `503 disconnected`，重授权换代时返回 `409 stale`），导致第 137 行的 `prior.state === 'cancelled'` 永远不可达。
- **最小安全改法（不改 schema 9、不改 `agent_calls.expires`、不影响 Y11/Y12 与独立核账）**：
  - 在 `src/assisted.ts` 第 109 行 `const consent = permission(...)` 之前增加：
    ```ts
    if (draft && prior?.state === 'cancelled' &&
        db.prepare("SELECT 1 FROM agent_approvals WHERE call_id=? AND decision='denied' LIMIT 1").get(prior.call_id)) {
      return seal(failure('clarify'))
    }
    ```
  - **附方案取舍说明（Schema 9 P1 vs Schema 10 P2）**：上述改法立即封闭全部三类受托本人拒批（`rewrite`/`shorten`/`continue`）的翻转；而本人对 `continue`/`shorten` 的主动 `phase:'cancel'` 无 `agent_approvals` 行，若坚持 Schema 9 且不动 `agent_calls.expires`（保护 Y11 期限语义），则无法与停用作废在数据库层面完全区分，须明确归入 Schema 9 P1 边界或另立显式状态字段（P2）。

### 偏差 2（`R4-DEV-02`，前端 `web/SelectionReply.tsx`，存在于 `8515b97a`）

- **现象与最小复现**：
  - 复现入口：`node .evidence/B043-R4-protocol/verify-r4-8515b97a-dual-screen-browser.ts --tree 8515b97a22e1f3f73375b0e03ee266de80c7c80f`（退出码 `1`，产物 `r4-dual-screen-browser-8515b97a.json`，截图 `screenshots-8515b97a/desktop-ui07-cross-session-disable-plus-target-change.png`）。
  - 对比：
    - **仅跨会话停用、目标未变**（`UI-06` 桌面 + `UI-06b` 窄屏 375px）：`8515b97a` **PASS**（相对 `1aab773f` 的 FAIL 已修复）。点击 `"确认改稿"` 后顺序发出 `task.revise (503) -> revision.status (409 stale) -> task.read (200) -> agent.info (200)`，顶栏只读刷新为 **`助手设置 · 未授权`**，保留引用和要求、0 生成、0 误改稿（V1 不变）。
    - **跨会话停用 + 并发推进头版 V1->V2（目标同时变化）**（`UI-07` 桌面）：点击 `"确认改稿"` 后顺序发出 `task.revise (503) -> revision.status (409 stale) -> task.read (200)`，正确清空过期选区、刷新为 `当前最新 V2`、保留要求并提示 `"稿件或选区已更新，请重新选择。要求已保留。"`（0 生成、0 误改稿）；**但未发出 `agent.info`，顶栏仍停留在旧值 `助手设置 · 已启用`**。
- **根因**：`web/SelectionReply.tsx:273` 将 `window.dispatchEvent(new Event('agent-settings-changed'))` 放在 `if (matchesSelection(read, request))` 内部，导致目标变化分支（280-282 行）与 `task.read` 失败分支（260-266 行）在 `retiredByAgent === true` 时漏刷顶栏状态。
- **最小改法**：在 `web/SelectionReply.tsx` `checkStale(...)` 中，于 `if (!current()) return` 之后、`if (!read.ok)` 与 `if (matchesSelection(read, request))` 之前统一执行 `if (retiredByAgent) window.dispatchEvent(new Event('agent-settings-changed'))`。

---

## 5. 目标状态迁移矩阵（R3-02 / R3-03 兼容 B + `d25c0e81` + `msg-redacted`）

| 先提交事实 | 停用中旧动作 | 重授权/冷开旧动作 | `revision.status` 只读 | 浏览器双屏首击与后续 |
| --- | --- | --- | --- | --- |
| 原操作已交付（`review`/`rewrite` 等） | `200` 按现权重放原回执 | `200` 按现权重放原回执 | `200 completed` | 展示原交付结果，0 新调用 |
| 旧代未完成 `review` / `ask`（含旧代已完成 `ask`） | `503 disconnected` | `409 stale`（0 进程） | N/A | 退出 `"原请求重试"` 回 `"发送"`，保留原句/问题/资料，不引去改稿；明确点击才发新键 |
| 同代暂断 / `unknown`（授权未换代） | `503 unknown` / `disconnected` | 不适用（同代） | 保留待核对态 | 保留原键与 `"原请求重试"`，绝不自动换键或二次生成 |
| 主动取消（`phase:'cancel'`）或本人拒批（`approve=false`） | `422 clarify`（`rewrite` 已达标；`shorten`/`continue` 见 `R4-DEV-01`） | `422 clarify`（同左） | `200 cancelled`（`rewrite`） | 明确告知已取消/结束，不复活原候选 |
| 同范围新要求受理取代 | `409 stale` | `409 stale`（后续取消/停用不覆写） | `409 stale` | 核对头版/底稿/文件/选区/原句：未变重预览，变化重选 |
| 在途或待确认改写因停用/换代作废（含已批受托） | `503 disconnected`（含首答与再取消） | `503 disconnected`（旧批不复活） | `409 stale` | 首击即查 `revision.status` + `task.read` + 只读刷顶栏 `agent.info`（0 额外点击、0 生成）：未变直回 `"预览改稿"`（明确点预览+1再另确认0）；真变化清选区提示重选并留要求；状态/原文读取失败留原键 `"原请求重试"` |

---

## 6. 建议改动范围（本阶段仅建议，未编辑任何主仓代码）

- 针对 `R4-DEV-01`：`src/assisted.ts`（+ 对应单测 `tests/network-approval.test.ts` 或 `tests/network-renew.test.ts`）
- 针对 `R4-DEV-02`：`web/SelectionReply.tsx`（+ 对应浏览器回归 `tests/b043-r1.browser.ts`）
- 独立审计适配提示：待 Dev 合并冻结前，若 Schema 9 P1 的 `cancelledByConsent = 9007199254740989` 纳入后续独立核账同步，`tests/b043-audit.ts` 的 `decodeCancelKind()` 宜显式识别 `9007199254740989 -> 'consent_revoked'`（同时保留历史 `9007199254740991` 原貌，不回填）；本轮三树上现行随树 `tests/b043-audit.ts` 均已以退出码 `0` 通过。

---

## 7. 未验证边界与证据清单

- **未验证边界**：未验证真实本地 Claude Code CLI 推理、真实 OAuth/Keychain/apiKeyHelper 认证与计费、真实云端网络、物理真机移动端（窄屏为 Playwright Chromium `159.0.8154.113` `375×812` `isMobile/hasTouch` 触控模拟）、正式 1,000 并发 60 秒压测、以及任何 QA 盲题或 QA 站点。
- **本目录主要证据文件**（校验和见 `r4-protocol-hashes.sha256`，先验封存见 `pre-test-r4-seal.sha256`、`pre-test-r4-browser-supplement-seal.sha256`、`pre-test-r4-supplement-seal.sha256`）：
  - 原版 `d8bdefbe`：`repro-r3-02-r3-03-baseline.ts`、`r4-baseline-first-fail.json`、`r4-acceptance-matrix-baseline-red.json`、`r4-supplement-baseline-red.json`、`r4-counterexamples-d8bdefbe.json`、`r4-dual-screen-browser-baseline-red.json`、`screenshots-d8bdefbe/*.png`
  - 产品树 `1aab773f`：`r4-acceptance-matrix-1aab773f.json`、`r4-supplement-1aab773f.json`、`r4-dual-screen-browser-1aab773f.json`、`r4-dual-screen-browser-1aab773f-cross-session-contrast.json`、`screenshots-1aab773f/*.png`、`screenshots-1aab773f-v2/*.png`
  - 合并树 `8515b97a`：`r4-acceptance-matrix-8515b97a.json`、`r4-counterexamples-8515b97a.json`、`r4-dual-screen-browser-8515b97a.json`、`screenshots-8515b97a/*.png`
  - 复验脚本：`verify-r3-02-r3-03-acceptance-matrix.ts`、`verify-r3-02-r3-03-dual-screen-browser.ts`、`verify-r4-r303-supplement.ts`、`verify-r4-continue-and-completed-ask.ts`、`verify-r4-8515b97a-dual-screen-browser.ts`
