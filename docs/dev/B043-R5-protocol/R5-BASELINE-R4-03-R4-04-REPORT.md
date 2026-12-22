# B04.3 第五轮 · R4-03 / R4-04 独立分析与父版修前基线报告

- **会话配置与依据**：`Configured model=gemini-4-neon effort=xhigh`（仅开发分析与独立黑盒复核会话档位，不作为产品端 Agent 或真实推理能力证据）
- **派工标识**：`task-redacted` / `ctx-redacted` / `orca_session_id:ref-redacted`
- **协同回执**：已先发方案分析 handoff `msg-redacted`（3A/4A 获 Dev `msg-redacted` 确认）
- **独占证据目录**：`../B043-R5-protocol/`
- **严守收窄边界**：
  - 全程未读取或运行任何历史复现材料、旧脚本、QA 文件或 QA 站点；本目录脚本全部全新编写。
  - 按 `msg-redacted` 仅走正常应用三端与两屏路径，**未运行** `b043-audit`、`b042-audit` 或任何实站核账（`liveSiteAuditRun = false`）；1、2 项由核账组纯内存单测。
  - 仅基于父版 `dd954b9c35d72544563328d7d019c53a86775b08` / 树 `1921e4d0b1dea46073bcf82791e8f6e00a3329e8` 的干净隔离导出，走正式 `pnpm build` / `pnpm site:init` / `pnpm start`，仅最外层用户助手使用禁网、无密钥、无用户配置、纯合成协议替身与无密钥认证哨兵（`sentinelExecutionCount = 0`）。
  - 未改动主仓、产品代码、核账、索引、治理、用户改动或既有证据；未调用真实助手/认证/外网/付费/部署；未做正式压测、QA、提交或推送；未重启或转派任何历史中止项；QA 栏留空。

---

## 1. 路径、基线、治理与技能核验

| 核验项 | 精确值 / SHA-256 | 结果 |
| --- | --- | --- |
| 物理路径与 Git 根 | `../../..` | 一致 |
| 父版 `HEAD` 与树对象 | `dd954b9c35d72544563328d7d019c53a86775b08` / `1921e4d0b1dea46073bcf82791e8f6e00a3329e8` | 只读核验一致 |
| `AGENTS.md` | `5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d` | 只读核验一致 |
| `team/Dev.md` | `031106185d0791e3d0bc41c01d62c7f1871ef600d210a0ac37b3d06a2874c8b2` | 只读核验一致 |
| `team/当前任务.md`（全文 / 第 1–14 行） | `77a552b9c4c7ec08f748d9950d81a2d63ae851f52b796b2eacab92349fcf7e86` / `0f33e20dd4aa78eb096d81550c0e389704816ba77ce55ca4ed4dec48a25e4a30` | 只读核验一致 |
| 共享技能与先验封存 | `tdd`（先写定并锁定 `pre-test-r5-seal.sha256` 后再跑父版红灯）、`diagnosing-bugs`（分项对照定位精确行号与反例） | 实际采用并留证 |

---

## 2. 独立根因分析与方案取舍（已获 Dev 确认沿用 3A / 4A）

### 条件 3（`R4-03` · `web/SelectionReply.tsx`）
- **根因**：
  1. 重授权后只问重试返回 `409 stale` 进入 `checkStale`（`web/SelectionReply.tsx:253–283, 461`），复核重试返回 `409 stale` 落在 `check`（`web/SelectionReply.tsx:349`），两处均未派发 `agent-settings-changed`，导致此前 `503 disconnected` 刷成 `未授权` 的顶栏「助手设置」不会只读刷新回 `已启用`。
  2. 复核 `web/SelectionReply.tsx:349` 仅 `setFeedback` 返回，未调用 `task.read` 与工作区 `refresh(read)`，导致新增资料不出现、已移出任务的失效资料仍勾选、头版推进未刷出新版本且不提示重选。
- **方案取舍（采用 3A）**：
  - `ask` 与 `review` 遇 `409 stale` 立即派发 `agent-settings-changed`（沿用 `AgentSettings.tsx` 序号防迟到覆写）。
  - `review` 复用工作区 `task.read` 与 `refresh(read)`：读失败（非 `401`/`403`）保留原 `retry`、引用、勾选与输入不误判重选；读成功区分原头版与所选历史版，核对 `taskId`、原 `head`、所引 `versionId`/`fileId`、选句或整稿 `bodyDigest`/`focus`——目标未变时按最新 `materials(read, actor)` 仅保留仍有效的勾选（新增资料不代选，已移走资料取消勾选并提示）、保留有效引用与可编辑输入，不自动发送；目标已变时刷新到最新稿件并提示重选，保留可编辑输入，不自动发送。

### 条件 4（`R4-04` · `src/revision.ts`）
- **根因**：改写返回确定澄清或未改动时，`revise`（`src/revision.ts:576–594`）写入 `agent_calls.state='failed'`、`output_digest=NULL`、`revision_jobs.state='failed'`、`replacement=NULL`，`revision_previews.value_digest=''`（未改动 `expires=0`，澄清 `expires>0`），`agent.configure(false)` 未改动 `failed` 行。但重试进入 `advance`（`src/revision.ts:408–418`）时，第 409–410 行在检查 `if (job.state === 'failed')`（第 413 行）之前先执行 `permission()` 及代次检查，导致停用中、重授权后与冷开全部被改报为 `503 disconnected`。
- **方案取舍（采用 4A）**：在完成现权 `access`、回执、请求与会话绑定、`plan` 终态（`superseded`/`disconnected`/`cancelled`）及 `locate(db,d)` 之后，于 `if (call)` 内先核 `call_id`/`session_digest`/`owner`/`epoch`/`request_digest` 与 `call.state!=='cancelled'`，再于 `permission()` 前判断 `job.state==='failed' && call.state==='failed' && call.output_digest===null`，直接按原逻辑重放 `previewState(plan)==='unchanged' ? noChange(d) : clarify`。保留本人（`200 readonly`）与受托（`422 clarify`）原差异，不扩展 `revision.status` 协议，不改 schema 9 或 `src/agent.ts`，不破坏主动取消、取代、在途停用与活动预览停用边界。
- **非阻断观察（按范围只记不改）**：`src/assisted.ts:109–137` 对非改写操作（`organize`/`continue`/`shorten`）的 `prior.state==='failed'` 仍先检 `consent`（停用中 `503`、重授权 `409`），超出 R4-04 改写范围，仅记录不改。

---

## 3. 父版 `dd954b9c` / 树 `1921e4d0` 修前基线实测（QA 栏留空）

| 编号与 X/Y 关联 | 复验项与命令 | 父版退出码 | 修前实测结果（全部为真红/对照绿） | 调用与业务增量 | 产物 | QA 栏 |
| --- | --- | --- | --- | --- | --- | --- |
| `R4-04` / `X06` / `X08` / `X18` / `Y02` | `node .evidence/B043-R5-protocol/verify-r5-r404-protocol.ts --tree 1921e4d0...` | **`1`** | **3/6 对照 PASS，3/6 缺陷 RED**：`R5-P01`（本人澄清）、`R5-P02`（本人未改动 `200 readonly`）、`R5-P03`（受托澄清与未改动）在停用前均为原结果，**停用中、重授权后、冷开在 HTTP/CLI/stdio MCP 三端全部翻成 `503 disconnected`**（撤权仍返 `403 forbidden`，`revision.status` 仍 `422 clarify`）。对照 `R5-P04`（篡改要求 `409 conflict`、头版推进 `409 stale`）、`R5-P05`（主动取消 `422`/`cancelled`、取代 `409`、在途停用与活动预览停用 `503`/`status 409`、已交付重放 `200`）、`R5-P06`（哨兵 `0`、业务零漂移、未跑实站核账）均 **PASS**。 | 停用中/重授权/冷开重试 `spawns=0`，业务增量 `0`，哨兵 `0` | `r5-r404-baseline-red.json` | |
| `R4-03` / `X03` / `X09` / `Y09` | `node .evidence/B043-R5-protocol/verify-r5-r403-dual-screen.ts --tree 1921e4d0...` | **`1`** | Chrome `159.0.8154.113`，**1/4 对照 PASS，3/4 缺陷 RED**：`R5-UI-01`（桌面只问 `409 stale` 未调 `agent.info`，顶栏困在 `助手设置 · 未授权`）；`R5-UI-02`（桌面复核 `409 stale` A/B/C/D/E 五个子例全缺 `agent.info` 与 `task.read`：A 未同步新增资料、B 未移除已移走资料且仍勾选、C 未刷出 V2 且未提示重选、D 未尝试读稿、E 历史 V1 未刷顶栏）；`R5-UI-03`（窄屏 `375×812` 触控模拟同败）；对照 `R5-UI-04`（同代 `unknown` 维持顶栏 `已启用` 与 `"原请求重试"`）**PASS**；`externalIssues=[]`、`overflow=false`。 | 恢复设置与重试阶段 `spawns=0`，明确重发 `+1` 且版本增量 `0`，哨兵 `0` | `r5-r403-dual-screen-baseline-red.json`、`screenshots-baseline-1921e4d0/` | |

---

## 4. 限制、后续复用与清理声明

- **未验证与范围限制**：未执行真实 Claude Code CLI 推理、真实 OAuth/Keychain/apiKeyHelper 认证、外发网络或付费；窄屏为 Playwright Chromium `159.0.8154.113` `375×812` `isMobile/hasTouch` 触控模拟（非物理真机）；未运行随树 `b043-audit`/`b042-audit` 或任何实站核账；未做正式压测或 QA 验收。
- **后续复验入口**：待 Dev 下发第五轮修复合并树后，可直接原样复用已封存脚本 `verify-r5-r404-protocol.ts --tree <mergeTree>` 与 `verify-r5-r403-dual-screen.ts --tree <mergeTree>` 复验，并保留本次父版修前红灯记录不动。
- **校验清单**：先验封存见 `pre-test-r5-seal.sha256`，全目录 SHA-256 见 `r5-baseline-hashes.sha256`。
