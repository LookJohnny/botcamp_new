# B04.3 第五轮 · 产品树 `2d79f144`（R4-03 / R4-04）独立复验报告

- **会话配置与依据**：`Configured model=gemini-4-neon effort=xhigh`（仅开发与独立黑盒复核会话档位，不作为产品端 Agent 或真实推理能力证据）
- **派工标识**：`task-redacted` / `ctx-redacted` / `orca_session_id:ref-redacted`
- **独占新子目录**：`../../B043-R5-protocol/product-2d79f144/`（父目录 `.evidence/B043-R5-protocol/` 既有父版 `1921e4d0` 修前红灯基线与 15 项哈希清单 `r5-baseline-hashes.sha256` 完整保留未改）
- **严守边界**：仅基于干净隔离导出的产品树 `2d79f14413b83aca0c6f2c87fc82ad32d204c93a`（未合入离线工具，不叠补丁），走正式 `pnpm build` / `pnpm site:init` / `pnpm start`，仅最外层使用禁网无密钥合成协议替身与无密钥认证哨兵（`sentinelExecutionCount = 0`）。**禁用任何实站核账**（`liveSiteAuditRun = false`），未读取或运行任何往轮复现材料或 QA 数据，未改任何产品、核账、治理或既有证据；未调用真实助手/认证/外网/付费/部署/压测/提交/推送；QA 栏留空。

---

## 1. 清单、对象、`source.sha256`、治理与技能核验

| 核验项 | 精确值 / 校验和 | 结果 |
| --- | --- | --- |
| 物理路径与 Git 根 | `../../../..` | 一致 |
| 主仓 `HEAD`（父版） | `dd954b9c35d72544563328d7d019c53a86775b08`（树 `1921e4d0b1dea46073bcf82791e8f6e00a3329e8`） | 未改动 |
| 目标产品树（`product/tree`） | `2d79f14413b83aca0c6f2c87fc82ad32d204c93a`（`git cat-file -t == tree`） | 干净隔离导出 |
| `.evidence/B043-R5-integration/product/source.sha256` | SHA-256 `e70250f15096f1a35eb331805ef430d1dc5be35ce413f58e40c52686e8749725`；内含 `tree`/`manifest`/`changes`/`paths`/`changes.patch`/`objects.sha256` **6/6 OK** | 逐项一致 |
| `product/manifest` | 共 **142** 项，全部 `100644`（`NON_100644 = 0`），与 `git ls-tree -r 2d79f144` `diff = 0` | 逐项一致 |
| 相对原父 `1921e4d0` 变更 | 仅 **5** 项：`M src/revision.ts`、`M web/Review.tsx`、`M web/SelectionReply.tsx`、`A tests/b043-consent.browser.ts`、`A tests/b043-feedback.test.ts`（无离线核账或模式变更） | 逐项一致 |
| 治理与先验封存 | `AGENTS.md`（`5bdd5c00...`）、`team/Dev.md`（`03110618...`）、`team/当前任务.md`（`77a552b9...`）、`pre-test-r5-seal.sha256`（3/3 OK）、`r5-baseline-hashes.sha256`（15/15 OK） | 只读核验一致 |

---

## 2. 父版 `1921e4d0` vs 产品树 `2d79f144` 实测对照与 X/Y 映射（QA 栏留空）

| 编号与 X/Y 对应 | 实测入口与原始退出码 | 父版 `1921e4d0`（修前红） | **产品树 `2d79f144`** | 调用、重放、可见结果与业务增量 | 证据文件 | QA 栏 |
| --- | --- | --- | --- | --- | --- | --- |
| `R4-04` / `X06` / `X08` / `X18` / `Y02` | `node .evidence/B043-R5-protocol/verify-r5-r404-protocol.ts --tree 2d79f144...`（**exit `0`**） | **3/6 FAIL**（exit `1`：`R5-P01/02/03` 翻成 `503 disconnected`） | **6/6 PASS**（exit `0`） | 本人澄清 `422 clarify`、本人未改动 `200 readonly`（原答复逐字保留）、受托澄清与未改动 `422 clarify`（保留本人与受托原差异），在停用前/停用中/重授权后/冷开经 HTTP、CLI、stdio MCP 三端全阶段稳定重放（每阶段三端共重放 12 次/组，`spDis=0, spRe=0, spCold=0`，`zeroBiz=true`）；`revision.status` 未扩协议（仍 `422 clarify`）；撤权三端返 `403 forbidden`、篡改要求返 `409 conflict`、头版推进返 `409 stale`；主动取消/取代/在途停用/活动预览停用/已交付重放对照组全部无退化；哨兵 `0`、未跑实站核账。 | `r5-r404-2d79f144.json` | |
| `R4-03` 主套件 / `X03` / `X09` / `Y09` | `node .evidence/B043-R5-protocol/verify-r5-r403-dual-screen.ts --tree 2d79f144...`（原始 exit `1`，仅旧脚本 Subcase B 错写 `task.move` 见下行） | **1/4 FAIL**（exit `1`：`R5-UI-01/02/03` 全红） | **`R5-UI-01` PASS、`R5-UI-03`（窄屏 `375×812`）PASS、`R5-UI-04` PASS、`R5-UI-02` A/C/D/E 4/4 PASS** | Chrome `159.0.8154.113` 桌面 `1440×900` + 窄屏 `375×812` 触控模拟：只问与复核 `409 stale` 均触发 `agent.info` 使顶栏由 `未授权` 刷回 `已启用`（恢复设置与重试 `0` 进程、`0` 自动重发）。复核同步调 `task.read`：(A) 新增资料二刷新出现且**不代选**（`checked:false`），原选资料一、选句与问题保留，明确点击发送成功（`200`, `+1` 进程, `0` 写版）；(C) 原头版 V1 推进为 V2 时刷出 `V2最新`、清失效选区提示重选、保留问题；(D) `task.read` 断网失败仍刷顶栏为 `已启用` 且保留 `"原请求重试"`、引用、勾选与问题不误判重选；(E) 所选历史 V1（头版已是 V2 且未再变）保留 V1 引用与勾选，明确重发准确命中 V1（`targetsV1=true`, `200`, `+1` 进程）；窄屏 `R5-UI-03` 三组同过，`overflow=false`，`externalIssues=[]`，哨兵 `0`。 | `r5-r403-dual-screen-2d79f144.json`、`screenshots-2d79f144/` | |
| `R4-03` 资料移走补测（修正旧脚本 `task.move -> message.move`） | `node .evidence/B043-R5-protocol/product-2d79f144/verify-r5-subcaseB-message-move.ts --tree 2d79f144...`（**exit `0`**） | **2/6 FAIL**（exit `1`：B1 失权控制通过，B2/B3 在 1440 & 375 全红） | **6/6 PASS**（exit `0`） | 桌面 `1440×900` 与窄屏 `375×812` 触控模拟均通过：(B1 权限优先) 重试前移走已选资料，`task.review` 返回 `403 forbidden`（`0` 进程），失权优先于 `409 stale`；(B2 并发移走裁剪) `task.review(409 stale)` 后、`task.read` 前通过真实 `message.move(200)` 移走已选资料二，界面刷回 `助手设置 · 已启用`、移除资料二、裁剪失效勾选并保留资料一勾选+整稿引用+`focus`+问题、提示 `"已移除不可用的资料"`，随后明确重发返回 `200` 且仅传入 1 份有效资料（`resendSources=1, doubleMaterialCount=1`，零泄露移走资料）；(B3 未勾选资料移走) `409 stale` 同步移除未勾选资料并保留已选资料一与输入；`overflow=false`，`externalIssues=[]`，哨兵 `0`。 | `r5-subcaseB-message-move-baseline-red.json`、`r5-subcaseB-message-move-2d79f144.json`、`screenshots-subcaseB-2d79f144/` | |

---

## 3. 结论、脚本说明与限制

- **实测结论**：产品树 `2d79f14413b83aca0c6f2c87fc82ad32d204c93a` 在本组负责的 **R4-03 与 R4-04 全部常规三端与两屏路径上均已通过，未发现产品偏差**（无需另发偏差 handoff）。原封存脚本 `verify-r5-r403-dual-screen.ts` 的 Subcase B 因测试脚本自身误调 `task.move`（真实契约为 `message.move`）导致原运行退出码 `1`，已保留原文件与原退出输出不动，并经 `verify-r5-subcaseB-message-move.ts`（在 `1921e4d0` 跑红 2/6、在 `2d79f144` 跑绿 6/6）完整验证。
- **未验证与范围限制**：本树未合入离线核账工具且本轮禁用任何实站 `b043-audit`/`b042-audit`（`liveSiteAuditRun = false`）；未执行真实 Claude Code CLI 推理、真实 OAuth/Keychain/apiKeyHelper 认证、外发网络或付费；窄屏为 Playwright Chromium `159.0.8154.113` `375×812` `isMobile/hasTouch` 触控模拟（非物理真机）；未做正式压测或 QA 验收。
- **校验清单**：本子目录全部文件 SHA-256 见 `product-2d79f144-hashes.sha256`；父目录 15 项基线哈希 `r5-baseline-hashes.sha256` 完整未动。
