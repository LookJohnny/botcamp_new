# B04.3 第四轮 · `40-renew` 产品树 `3cac285f` 复验与四树对照报告

- **会话配置与依据**：`Configured model=gemini-4-neon effort=xhigh`（仅开发与独立黑盒复核会话档位，不作为产品端 Agent 或真实推理能力证据）
- **派工标识**：`task-redacted` / `ctx-redacted` / `orca_session_id:ref-redacted`
- **独占新子目录**：`../../B043-R4-protocol/40-renew-3cac285f/`（父目录 `.evidence/B043-R4-protocol/` 中全部原版 `d8bdefbe`、`1aab773f`、`8515b97a` 原始红灯与 59 项哈希清单 `r4-protocol-hashes.sha256` 完整保留未改）
- **执行边界**：全程仅使用精确树干净隔离导出 + 正式 `pnpm build` / `pnpm site:init` / `pnpm start`，仅最外层用户助手进程使用禁网、无密钥、无用户配置、纯合成协议替身与无密钥认证哨兵（`sentinelExecutionCount = 0`）。未改主仓、暂存、治理文件、已有证据或其他成员材料；未触及 QA 站点或盲题；未执行真实模型、真实认证/Keychain、外发网络、付费、提交、推送、部署或正式压测；未重启或转派 N9 Spec 及平台已停的材料读取和分代复现任务；QA 栏留空。

---

## 1. 清单、对象、治理与技能核验

| 项目 | 精确值 / SHA-256 | 结果 |
| --- | --- | --- |
| 主仓 `HEAD`（父版） | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15`（树 `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`） | 未改动 |
| 目标合并前产品树（`40-renew`） | `3cac285f7fe2e33d94073a510fdae52ea6aadc7f`（`git cat-file -t == tree`，`NON_100644 = 0`） | 干净隔离导出 |
| `40-renew/increment.patch` | `444bea3390c7bc7457a0aee294edcf14c2c2650b36b6ea56ef7345ce4a074912` | 与派工一致 |
| `40-renew/manifest` | `b4187ae006bf2fecab1d3a0f47ef362638c16ae058bfda826fdc75fdaf2f2061`（与 `git ls-tree -r 3cac285f` `diff = 0`） | 逐项一致 |
| 较 `8515b97a` 增量文件 | 仅 5 件：`README.md`、`src/assisted.ts`、`web/SelectionReply.tsx`、`tests/network-renew.test.ts`、`tests/b043-r1.browser.ts`（无 schema 或核账改动） | 逐项一致 |
| 治理与施工约定 | `AGENTS.md`（`5bdd5c00...`）、`team/Dev.md`（`03110618...`）、`team/当前任务.md`（`84966701a05d2a7f94f1be9d45b003cb0738c293e2610649f25a550190a772fb`）、`B04.3-R3-联合复审与第四轮退修.md`（`cd4b0fb0...`）、`B04.3-R4-改写失效与重新预览.md`（`d25c0e81...`）、`BotCamp-施工与技能约定.md`（`83a80fb4...`） | 只读核验一致 |
| 共享技能（`~/.agents/skills/`） | `tdd`（复跑既有先验封存 `pre-test-r4-seal.sha256` 并先在看补丁前封存本轮深度脚本 `pre-test-40-renew-seal.sha256`，先在 `8515b97a` 留红对照再在 `3cac285f` 原样复验）、`diagnosing-bugs`（对 MCP 工具名与跨会话并发时序做根因剥离） | 实际采用并留证 |

---

## 2. X / Y / R4 映射与四树实测总表（QA 栏留空）

| 编号 / 复验项 | 父版 `d8bdefbe` | 产品树 `1aab773f` | 合并树 `8515b97a`（原红保留） | `40-renew` `3cac285f` | QA 栏 |
| --- | --- | --- | --- | --- | --- |
| 原封存三端验收矩阵 `ACC-01..10`（`R3-02`/`R3-03`/`X03`/`X06`/`X08`/`X09`/`X18`/`Y02`/`Y09`） | **4/10 FAIL**（exit `1`） | **9/10 FAIL**（`ACC-05` FAIL，exit `1`） | **9/10 FAIL**（`ACC-05` FAIL，exit `1`） | **10/10 PASS**（exit `0`，`ACC-05` 转绿，0 哨兵，审计 exit `0`） | |
| 原反例组 `CX-01..04`（`R4-DEV-01` 本人拒批 `shorten`/`continue` + 已完成 `ask` + 拒批 `rewrite`） | **0/4 FAIL**（exit `1`） | 同后端（见 `ACC-05`） | **2/4 FAIL**（`CX-01`/`CX-02` 翻为 `disconnected`/`stale`，exit `1`） | **4/4 PASS**（exit `0`，`CX-01`/`CX-02` 全阶段稳定 `422 clarify`，审计 exit `0`） | |
| 原双屏回归 `UI-01..07`（桌面 `1440×900` + 窄屏 `375×812` 触控模拟，`d25c0e81` + `R4-DEV-02`） | **1/5 FAIL**（exit `1`） | **5/8 FAIL**（`UI-06`/`06b`/`07` FAIL，exit `1`） | **7/8 FAIL**（`UI-07` 跨会话停用+推进头版顶栏未刷，exit `1`） | **8/8 PASS**（exit `0`，`UI-07` 转绿，`overflow=false`，`externalIssues=[]`，审计 exit `0`） | |
| 深度三端与冷开区分同号同调用本人拒批 vs 未拒批普通候选（`DEEP-V2-01..03`） | — | — | **2/3 FAIL**（`DEEP-V2-01` FAIL，exit `1`） | **3/3 PASS**（exit `0`，HTTP/CLI/MCP 与冷开全通过，撤权返 `403 forbidden`，跨号错传 `previewId` 返 `422 clarify`，0 进程、0 业务写） | |
| 深度非受托本人候选 & 协议迟到先后（`DEEP-P03`/`DEEP-P04`/`DEEP-P05`） | — | — | **PASS**（`DEEP-P03`/`P04`/`P05` PASS） | **PASS**（在途停用/取消/取代迟到均按先提交事实锁定，0 业务写，审计 exit `0`） | |
| 深度双屏独立性（桌面 & 窄屏停用+推进头版、`revision.status`/`task.read` 读取失败独立刷顶栏、同代 `unknown` 与重启用对照 `DEEP-UI01..05`） | — | — | **1/5 FAIL**（`DEEP-UI01/02/03/05` 4 项 FAIL，exit `1`） | **5/5 PASS**（exit `0`，桌面与窄屏 `375×812` 均 `0` 进程、`0` 误写、`0` 溢出，审计 exit `0`） | |
| 深度浏览器 `agent.info` 迟到先后（`DEEP-LATE-SETTINGS-1440` & `375`） | — | — | — | **2/2 PASS**（exit `0`，先到 `true` 后到 `false` 不倒覆顶栏 `已启用`，0 进程、0 写库、0 溢出） | |

---

## 3. 命令、退出码、业务增量与进程调用明细（`3cac285f` vs `8515b97a`）

| 序号 | 命令（均在 `source $BOTCAMP_ENV && cd ../../../..` 下执行） | 退出码 | 核心增量与结果 | 产物路径 |
| --- | --- | --- | --- | --- |
| 1 | `node .evidence/B043-R4-protocol/verify-r3-02-r3-03-acceptance-matrix.ts --tree 3cac285f... --out .../r4-acceptance-matrix-3cac285f.json` | **`0`** | `10/10 PASS`（`ACC-05`: `deniedRewriteConfirm=clarify`, `deniedShortenConfirm=clarify`；重授权/冷开复核与改写重试 `spawnsDelta=0`、业务增量 `0`；随树 `b043-audit` exit `0`；哨兵 `0`） | `r4-acceptance-matrix-3cac285f.json` |
| 2 | `node .evidence/B043-R4-protocol/verify-r4-continue-and-completed-ask.ts --tree 3cac285f... --out .../r4-counterexamples-3cac285f.json` | **`0`** | `4/4 PASS`（`CX-01` `shorten` 与 `CX-02` `continue` 本人拒批停用前/中/重授权/冷开均稳定 `clarify`；`spDis=0, spRe=0`；`b043-audit` exit `0`；哨兵 `0`） | `r4-counterexamples-3cac285f.json` |
| 3 | `node .evidence/B043-R4-protocol/verify-r4-8515b97a-dual-screen-browser.ts --tree 3cac285f... --out .../r4-dual-screen-browser-3cac285f.json --shots .../screenshots-3cac285f` | **`0`** | Chrome `159.0.8154.113`，`8/8 PASS`（`UI-01..07` + `UI-06b` 全绿；`UI-07` 顶栏 `已启用 -> 未授权`，`spawns7=0`，`versionsAfter=2` 未增写；`externalIssues=[]`；`b043-audit` exit `0`；哨兵 `0`） | `r4-dual-screen-browser-3cac285f.json`、`screenshots-3cac285f/` |
| 4 | `node .../verify-40-renew-protocol-deep.ts --tree 8515b97a...` / `--tree 3cac285f...` | `1` / `1` | 首版脚本误将 MCP 工具名写为下划线导致 `mcp: invalid`（HTTP 与 CLI 在 `3cac285f` 均已全绿；`DEEP-P03/04/05` 在两树均 PASS：在途停用/取消/取代迟到顺序与本人非受托候选 `disconnected -> stale` 均无退化，业务增量 `0`）。原始封存脚本及输出完整保留未篡改。 | `contrast-8515b97a-protocol-deep.json`、`r4-40-renew-protocol-deep-3cac285f.json` |
| 5 | `node .../verify-40-renew-protocol-deep-mcp-fix.ts --tree 8515b97a...` / `--tree 3cac285f...` | `1`（8515红） / **`0`**（3cac绿） | 修正 MCP 点号工具名后：`8515b97a` 仍红 `DEEP-V2-01`（拒批在三端翻为 `disconnected -> stale`）；`3cac285f` **`3/3 PASS`**：同号同调用本人拒批 `shorten`/`continue` 在停用前/停用中/重授权/冷开 HTTP+CLI+MCP 均稳定 `422 clarify`，撤权后三端返 `403 forbidden`；未拒批普通受托候选（`pending` 与 `approved` 两组）在停用中三端返 `503 disconnected`、重授权与冷开三端返 `409 stale`；跨号错传 `previewId` 三端返 `422 clarify`；`spDis=0, spRe=0, spCold=0`，`zeroBiz=true`，`b043-audit` exit `0`，哨兵 `0`。 | `contrast-8515b97a-protocol-deep-v2.json`、`r4-40-renew-protocol-deep-v2-3cac285f.json` |
| 6 | `node .../verify-40-renew-dual-screen-deep.ts --tree 8515b97a...` / `--tree 3cac285f...` | `1`（8515 1/5） / **`0`**（3cac 5/5） | `8515b97a` 4/5 红灯（`DEEP-UI01/02/03/05` 顶栏均未刷）；`3cac285f` **`5/5 PASS`**：桌面 `1440×900`（`DEEP-UI01`）与窄屏 `375×812`（`DEEP-UI02`）停用+推进头版均刷新顶栏 `已启用 -> 未授权` 并提示重选留要求（`V2` 未增写、`0` 进程、`0` 溢出）；桌面 `revision.status` 断网（F1）与桌面/窄屏 `task.read` 断网（F2/`DEEP-UI05`）均独立刷新顶栏 `未授权` 且保留原键 `"原请求重试"` 与引用/要求（不误判重选、`0` 进程）；同代 `unknown`（I1）顶栏保持 `已启用` 且留原键；停用后重启用再点旧确认（I2）顶栏保持 `已启用` 而旧号照常退回 `"预览改稿"`。 | `contrast-8515b97a-dual-screen-deep.json`、`r4-40-renew-dual-screen-deep-3cac285f.json`、`screenshots-deep-3cac285f/` |
| 7 | `node .../verify-40-renew-late-settings-browser.ts --tree 3cac285f...` | **`0`** | `2/2 PASS`（桌面 `1440×900` 与窄屏 `375×812` 触控模拟）：跨会话停用触发的 `agent.info(enabled=false)` 故意滞后，用户重启用并点开「助手设置」的新 `agent.info(enabled=true)` 先到达（`infoArrivalOrder: [true, false]`），迟到的 `false` 到达后未倒覆顶栏，顶栏保持 `助手设置 · 已启用`，旧预览安全退回 `"预览改稿"`，`spDelta=0`、`vCount=1`、`overflow=false`、`b043-audit` exit `0`、哨兵 `0`。 | `r4-40-renew-late-settings-3cac285f.json`、`screenshots-late-3cac285f/` |

---

## 4. 关键边界记录与未验证范围

- **契约范围观察（已核对与 `README.md` 及 `d25c0e81` 一致）**：`src/assisted.ts:106` 严格按 `(call_id, preview_id, grant_id, decision='denied')` 锁定受托 `shorten`/`continue` 的**原号确认（`phase:'confirm'`）**在停用/重授权/冷开下稳定返回 `422 clarify`，且撤权优先返 `403 forbidden`，不误伤未拒批普通候选（`pending`/`approved`/本人非受托）。同时在 `r4-40-renew-protocol-deep-v2-3cac285f.json` 如实记录：若同一被拒键在重授权后不带 `previewId` 重试 `phase:'preview'`，按当前实现返回 `409 stale`（0 进程、0 写库），符合 `README.md`“原号确认固定返回 `422 clarify`”与 `d25c0e81`“旧确认 `422 clarify`”的表述，无回归或安全缺口。
- **原版 R3-02 / R3-03 约定无退化**：`ACC-01..10` 全绿、`UI-01..07` 全绿、`DEEP-P03/04` 全绿、`DEEP-UI04` 全绿；原版 `d8bdefbe`、`1aab773f`、`8515b97a` 失败记录完整保留。
- **未验证范围**：未验证真实本地 Claude Code CLI 推理、真实 OAuth/Keychain/apiKeyHelper 认证与计费、真实云端网络、物理真机移动端（窄屏为 Playwright Chromium `159.0.8154.113` `375×812` `isMobile/hasTouch` 触控模拟）、正式 1,000 并发 60 秒压测、外围核账专项、已停止的材料读取/分代复现/N9 Spec，以及任何 QA 盲题或 QA 站点。
- **证据校验清单**：本子目录全部文件 SHA-256 见 `40-renew-hashes.sha256`（本轮先验封存见 `pre-test-40-renew-seal.sha256`）。
