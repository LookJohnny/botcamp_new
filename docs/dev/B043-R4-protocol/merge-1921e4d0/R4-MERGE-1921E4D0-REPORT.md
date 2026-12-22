# B04.3 第四轮 · 原样合并树 `1921e4d0`（`merge-854058e6`）独立复验报告

- **会话配置与依据**：`Configured model=gemini-4-neon effort=xhigh`（仅开发与独立黑盒复核会话档位，不作为产品端 Agent 或真实推理能力证据）
- **派工标识**：`task-redacted` / `ctx-redacted` / `orca_session_id:ref-redacted`
- **独占新子目录**：`../../B043-R4-protocol/merge-1921e4d0/`（完整保留 `.evidence/B043-R4-protocol/` 下 `d8bdefbe`/`1aab773f`/`8515b97a` 59 项及 `40-renew-3cac285f/` 36 项既有失败与复验记录，零覆盖、零删改）
- **执行边界**：全程仅基于合并树 `1921e4d0b1dea46073bcf82791e8f6e00a3329e8` 的干净隔离导出（不叠加任何补丁、不改代码），走正式 `pnpm build` / `pnpm site:init` / `pnpm start`，启用本树随附的合并版 `tests/b043-audit.ts`，仅最外层用户助手进程使用禁网、无密钥、无用户配置、纯合成协议替身与无密钥认证哨兵（`sentinelExecutionCount = 0`）。未触及 QA 站点或盲题；未执行真实模型、真实认证/Keychain、外发网络、付费、提交、推送、部署或正式压测；未重启或转派 N9 Spec 及平台已停的材料读取和分代复现任务；QA 栏留空。

---

## 1. 合并树清单、对象、`source.sha256`、治理与技能核验

| 核验项 | 精确值 / 校验和 | 结果 |
| --- | --- | --- |
| 主仓 `HEAD`（父版） | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15`（树 `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`） | 未改动 |
| 合并树对象（`merge-854058e6/tree`） | `1921e4d0b1dea46073bcf82791e8f6e00a3329e8`（`git cat-file -t == tree`） | 干净隔离导出 |
| `merge-854058e6/manifest` | SHA-256 `bd1dc25e739c00eaac5c720d979939ace47179ca71b8bb74ac0171388a5c7633`；共 **140** 件，全部 `100644`（`NON_100644 = 0`）；与 `git ls-tree -r 1921e4d0` `diff = 0` | 逐项一致 |
| `merge-854058e6/changes`（相对父版 `bb0c52de`） | 共 **15** 项，与 `git diff-tree -r --name-status d8bdefbe 1921e4d0` 完全一致 | 逐项一致 |
| `merge-854058e6/increment`（相对 `3cac285f`） | 仅 **3** 件：`README.md`、`tests/b043-audit.ts`、`tests/b043-audit-semantics.test.ts`，与 `git diff-tree -r --name-status 3cac285f 1921e4d0` 完全一致 | 逐项一致 |
| `merge-854058e6/source.sha256` | `tree` / `changes` / `manifest` / `increment` / `changes.patch` / `increment.patch` **6/6 OK** | 逐项一致 |
| 治理与施工约定 | `AGENTS.md`（`5bdd5c00...`）、`team/Dev.md`（`03110618...`）、`team/当前任务.md`（`84966701a05d2a7f94f1be9d45b003cb0738c293e2610649f25a550190a772fb`）、`B04.3-R3-联合复审与第四轮退修.md`（`cd4b0fb0...`）、`B04.3-R4-改写失效与重新预览.md`（`d25c0e81...`）、`BotCamp-施工与技能约定.md`（`83a80fb4...`） | 只读核验一致 |
| 共享技能（`~/.agents/skills/`） | `tdd`（原样复跑此前全部封存先验与回归脚本，零篡改）、`diagnosing-bugs`（前版/隔离补丁/合并树逐项对照及脚本参数问题透明分列） | 实际采用并留证 |

---

## 2. 前版、隔离补丁树与原样合并树 `1921e4d0` 分列对照（QA 栏留空）

| 复验组与 X/Y 关联 | 父版 `d8bdefbe`（前版首败） | 隔离阶段树 `1aab773f` / `8515b97a` | 隔离合并前 `3cac285f`（旧随树核账） | **原样合并树 `1921e4d0`（启用本树随附新版 B043 核账）** | QA 栏 |
| --- | --- | --- | --- | --- | --- |
| 原封存三端矩阵 `ACC-01..10`（`R3-02`/`R3-03`/`X03`/`X06`/`X08`/`X09`/`X18`/`Y02`/`Y09`） | 4/10 FAIL（exit `1`） | 9/10 FAIL（`ACC-05` FAIL） | 10/10 PASS（exit `0`） | **10/10 PASS**（exit `0`，Site A & Site B 新版 `b043-audit` 均 exit `0`） | |
| 原反例组 `CX-01..04`（本人拒批 `shorten`/`continue`/`rewrite` + 已完成 `ask`） | 0/4 FAIL（exit `1`） | 2/4 FAIL（`CX-01/02` FAIL） | 4/4 PASS（exit `0`） | **4/4 PASS**（exit `0`，新版 `b043-audit` exit `0`） | |
| 补充边界组 `SUP-01/02/04/05/07`（已交付改写重放、受托新候选不继承旧批、预签前取消、真实期限与 `9007199254740989` 检查） | 3/7 FAIL（`SUP-04/05` 实败） | 5/7（`SUP-01/02/04/05/07` PASS） | — | **有效业务 5/5 PASS**（`SUP-01/02/04/05/07` PASS，`p1NamedSentinelMatched=true`，新版 `b043-audit` exit `0`；注：原封存脚本中 `SUP-03` 缺 `sourceId` 与 `SUP-06` 多传 `mode:'rewrite'` 两项历史脚本缺陷已由 `CX-02`/`CX-03` 取代通过，此处原样保留未改旧脚本） | |
| 三端+冷开区分拒批与未拒批 `DEEP-V2-01..03`（HTTP/CLI/stdio MCP + 冷开 + 撤权 + 跨号错传 `previewId`） | — | 2/3 FAIL（`8515b97a` `DEEP-V2-01` FAIL） | 3/3 PASS（exit `0`） | **3/3 PASS**（exit `0`，拒批全阶段 `422 clarify`、撤权 `403 forbidden`、`pending`/`approved` 停用 `503 disconnected` 重授权与冷开 `409 stale`、跨号 `422 clarify`，新版 `b043-audit` exit `0`） | |
| 非受托本人候选与在途迟到先后 `DEEP-P03`/`P04`/`P05`（在途停用 vs 主动取消 vs 同范围取代） | — | PASS | PASS | **有效业务 3/3 PASS**（`DEEP-P03`/`P04`/`P05` PASS，新版 `b043-audit` exit `0`；注：原封存 `verify-40-renew-protocol-deep.ts` 中 `DEEP-P01/02` 历史下划线 MCP 名称已由 `DEEP-V2-01/02` 点号版本取代通过） | |
| 双屏主回归 `UI-01..07` + `UI-06b`（`d25c0e81` 重预览/重选/失败留原键 + 跨会话停用顶栏刷新） | 1/5 FAIL（exit `1`） | `1aab773f` 5/8；`8515b97a` 7/8（`UI-07` FAIL） | 8/8 PASS（exit `0`） | **8/8 PASS**（exit `0`，桌面 `1440×900` 与窄屏 `375×812` 触控模拟均 `0` 溢出、`externalIssues=[]`，新版 `b043-audit` exit `0`） | |
| 双屏深度独立性 `DEEP-UI01..05`（桌面 & 窄屏停用+推进头版、`revision.status`/`task.read` 读取失败独立刷顶栏、同代 `unknown` 与重启用对照） | — | `8515b97a` 1/5 FAIL（4/5 红） | 5/5 PASS（exit `0`） | **5/5 PASS**（exit `0`，桌面与窄屏均 `0` 溢出、`0` 误写，新版 `b043-audit` exit `0`） | |
| 双屏设置迟到顺序 `DEEP-LATE-SETTINGS-1440` & `375`（`agent.info` 先到 `true` 后到 `false` 不倒覆顶栏） | — | — | 2/2 PASS（exit `0`） | **2/2 PASS**（exit `0`，桌面与窄屏均保持 `助手设置 · 已启用`，`0` 进程、`0` 写入、`0` 溢出，新版 `b043-audit` exit `0`） | |

---

## 3. 业务增量、进程调用、独立见证、触控模拟与真机分列明细（`1921e4d0`）

| 复验组 | 命令退出码 | 业务增量（版本/消息/复核/回执） | 助手替身进程增量 & 哨兵 | 独立见证（本树随附新版 `tests/b043-audit.ts`） | 证据文件 |
| --- | --- | --- | --- | --- | --- |
| `ACC-01..10` | **`0`** | 重授权/冷开重试业务误增 **`0`**；已交付重放不增行；`ACC-01` 明确新键正常落库 | 重试/取消/停用/拒批/取代阶段 `spawnsDelta = 0`；明确新键 `+2`；哨兵 **`0`** | Site A `exit 0`、Site B `exit 0` | `r4-acceptance-matrix-1921e4d0.json` |
| `CX-01..04` | **`0`** | 停用中/重授权/冷开业务增量 **`0`** | `spDis = 0, spRe = 0`；哨兵 **`0`** | `exit 0` | `r4-counterexamples-1921e4d0.json` |
| `SUP-01/02/04/05/07` | `1`（仅历史脚本 `SUP-03`/`06` 参数旧缺口；有效 5 项全过） | `SUP-01` 已交付重放保持 `V2`；`SUP-02` 未获新批前保持 `V1`、新批后推进 `V2`；`SUP-05` 真实 `agent_calls.expires` 与 `agent_approvals.expires` 未变、`revision_previews.expires = 9007199254740989` | 停用重放 `0` 进程；哨兵 **`0`** | `exit 0` | `r4-supplement-1921e4d0.json` |
| `DEEP-V2-01..03` | **`0`** | 停用中/重授权/冷开/撤权/跨号错传全程 `zeroBiz = true`（业务增量 **`0`**） | `spDis = 0, spRe = 0, spCold = 0`；哨兵 **`0`** | `exit 0` | `r4-protocol-deep-v2-1921e4d0.json` |
| `DEEP-P03`/`P04`/`P05` | `1`（仅历史脚本 `P01`/`02` 下划线 MCP 旧缺口；`P03`/`P04`/`P05` 全过） | 在途停用/取消/取代迟到及非受托候选重放全程 `zeroBizWrites = true`（业务增量 **`0`**） | 停用/重授权/冷开阶段 `0` 进程；哨兵 **`0`** | `exit 0` | `r4-protocol-deep-late-order-1921e4d0.json` |
| `UI-01..07` + `UI-06b` | **`0`** | 恢复设置/首击只读核对/跨会话停用均 `0` 误改；明确重预览再确认正常写 `V2`；头版变化场景 `V2` 未增写 | 恢复设置与只读核对 `0` 进程；明确重预览 `+1`、另确认 `0`；哨兵 **`0`** | `exit 0`；Chrome `159.0.8154.113` 桌面 `1440×900` + 窄屏 `375×812` `isMobile/hasTouch` **触控模拟**（非物理真机），`overflow = false`、`externalIssues = []` | `r4-dual-screen-browser-1921e4d0.json`、`screenshots-ui-1921e4d0/` |
| `DEEP-UI01..05` | **`0`** | 停用+推进头版保持 `V2` 未增写；`revision.status`/`task.read` 读取失败保持 `V1` 未增写 | 全部 5 项均 `spawnsDelta = 0`；哨兵 **`0`** | `exit 0`；桌面 + 窄屏 `375×812` 触控模拟均 `overflow = false`、`externalIssues = []` | `r4-dual-screen-deep-1921e4d0.json`、`screenshots-deep-1921e4d0/` |
| `DEEP-LATE-SETTINGS-1440` & `375` | **`0`** | 迟到 `agent.info(false)` 到达后保持 `V1` 未增写 | `spDelta = 0`；哨兵 **`0`** | `exit 0`；桌面 + 窄屏 `375×812` 触控模拟均 `overflow = false`、`externalIssues = []` | `r4-late-settings-1921e4d0.json`、`screenshots-late-1921e4d0/` |

- **汇总结论**：在原样合并树 `1921e4d0b1dea46073bcf82791e8f6e00a3329e8` 上，全部 9 个独立合成站点均通过随树合并版 `tests/b043-audit.ts`（9/9 退出码 `0`），零新增差异、零退化、零哨兵执行、零外部网络或页面错误。

---

## 4. 未验证边界与清理停写声明

- **未验证边界**：
  1. **真实外部链条**：未执行真实本地 Claude Code CLI 推理、真实 OAuth/Keychain/apiKeyHelper 认证、真实外发网络或真实付费调用。
  2. **物理真机**：窄屏验证为 Playwright Chromium `159.0.8154.113` 桌面宿主下的 `375×812` `isMobile/hasTouch` 触控模拟，**未在物理真机移动端浏览器实测**。
  3. **独立范围之外**：未执行正式 1,000 并发 60 秒压测、未触及 QA 站点或盲题、未执行外围核账专项，未重启或转派 N9 Spec、材料读取或分代复现任务。
- **证据校验清单**：本目录全部文件 SHA-256 见 `merge-1921e4d0-hashes.sha256`；原版与前序 95 项哈希清单（`r4-protocol-hashes.sha256` 59 项 + `40-renew-3cac285f/40-renew-hashes.sha256` 36 项）完整保持不变。
