# B04.3 N9 (`56f81e583ea145b747be381d8ff6832104269332`) 公共入口定向复验与 Y01 四项到期基准报告

- **受测精确树**：`56f81e583ea145b747be381d8ff6832104269332`（相对 N8 `0fd9f0acfbdd7d03341bde64140216f198f6655b` 改 13 件；相对基准 `d7b1c1d8` 与父版 `4a2460d3` 清单均零差异；全树 `100644`，`N9_NON_100644=0`；核心独立核账 `tests/b043-audit.ts` 未变，`N9_CORE_AUDIT_DIFF=0`）
- **关联派单**：`task-redacted` / `ctx-redacted`；覆盖 `msg-redacted`（N9 注销、重新同意与三类本人批准）与 `msg-redacted`（Y01 四项到期边界基准）
- **先验封存**：`.evidence/B043-cli-reuse-neon/n9-56f81e58/pre-test-n9-seal.sha256`（`e3dcf16ef38e33c42743a28af9fbfe2ec96607cfc00f7206bb77359218726075`，先于所有 N9 运行锁定）
- **开发会话档位（仅开发会话配置，不作为产品 Agent 能力证明）**：`Configured model=gemini-4-neon effort=xhigh`
- **严格边界**：仅经干净导出 + `pnpm site:init` + `pnpm start` 正式入口及 HTTP / `src/cli.ts` / stdio `src/mcp.ts` 三端，配禁网、无密钥、无用户配置的最外层协议替身与零密钥哨兵；注入时钟（Layer A）与真实壁钟等待（Layer B）严格分列；不改主仓、治理或 `n1..n8` 历史证据；不代验历史七库迁移或双屏。

## 1. 可复跑命令与结果总览

| 套件 | 命令 | 退出码 | 结果摘要 |
| --- | --- | --- | --- |
| **N9-S1（公共入口注销/重同意/三类批准）** | `node .evidence/B043-cli-reuse-neon/n9-56f81e58/run-n9-public-entry-targeted.ts` | `0` | **4/4 PASS**（`N9-01..04` 全通过，四座站点随树 `tests/b043-audit.ts` 均 `exit 0`，`sentinelExecutionCount=0`） |
| **N9-S2（持久受理取代复跑对照）** | `node .evidence/B043-cli-reuse-neon/n7-7e60c37e/run-n7-whole-preview-supersede.ts --tree 56f81e583ea145b747be381d8ff6832104269332 --out .evidence/B043-cli-reuse-neon/n9-56f81e58/n9-supersede-repro-results.json` | `1` | 与 N8 完全一致（6/8 PASS，`SUP-01/02/04/05/07/08` PASS，`SUP-03`/`SUP-06 caseC` 为同前旧 N7 脚本断言口径差，零退化） |
| **N9-S3（Y01 四项到期边界：Layer A 注入时钟 RED 基准 + Layer B 真实等待）** | `node .evidence/B043-cli-reuse-neon/n9-56f81e58/run-n9-y01-four-ops-expiry.ts` | `1` | **Layer A 注入时钟**：有效对照 `Y01-A0` PASS，冷开 `Y01-A5` PASS，**四项竞态 `Y01-A1..A4`（受托 `organize`/`note`/`append`/`move`）按预期全复现 N9 RED 误交付（`200` + 八表增量非零）**；**Layer B 真实等待**：**3/3 PASS**（含 `organize` 实钟在途到期 `403` + `spawns=1` + 八表零变更，`note`/`append`/`move` 过期 `403` + `spawns=0` + 冷开零变 + `b043-audit.ts exit 0`） |

## 2. 逐项实证（按版与进程/业务差额分列）

1. **`N9-01`（注销防重登、未交付隔离与新会话重放/新办）**：
   - 活跃会话重复 `session.open` 被拒 `403`；`session.logout` 返回 `200`，SQLite `sessions` 原行 `expires=0`，库文件不含令牌明文（`rawTokenStoredInSqlite=false`）。
   - 已注销摘要重新 `session.open` 返回 `403 forbidden`；旧令牌确认未交付预览返回 `401`；全新合法会话 `S2` 无法继承 `S1` 未交付的 `shorten`/`continue`/`rewrite` 预览（三项均 `403 forbidden`，版本与回执增量均为 `0`）。
   - `S2` 在 HTTP / CLI / MCP 三端重放注销前已交付回执均返回原 `receiptId`（`spawnsDelta=0`，`versionsDelta=0`），并可新办并确认新缩短稿（`200`），`b043-audit.ts exit 0`。
2. **`N9-02`（在途注销无迟到交付）**：
   - `shorten` 与 `rewrite` 预览延迟 1800ms 在途时于 350ms 调用 `session.logout`（`200`）；两路在途请求均返回 `401 unauthenticated` 且 `hasPreviewId=false`（`spawnsUsed=2`）；旧摘要重登 `403`，新会话无预览可继承，冷重启后业务增量仍为 `0`，旧会话仍 `401`，`b043-audit.ts exit 0`。
3. **`N9-03`（停用并重新同意后旧三类本人批准不复活，含 N9->N10 错误码观测）**：
   - 本人批准受托 `rewrite`/`shorten`/`continue` 后执行 `agent.configure(false -> true)`，受托者经 HTTP / CLI / MCP 确认旧预览均被拒（N9 返回 `503 disconnected`，见 N10 报告改为明示 `409 stale`），`spawnsOnOldConfirms=0`，冷重启后业务增量为 `0`；重同意后新许可+新预览+本人批准+CLI 确认与 MCP 重放一致（`spawnsUsed=1`），`b043-audit.ts exit 0`。
4. **`N9-04`（三类本人批准：注销旧会话 vs 新会话跨 HTTP/CLI/MCP）**：
   - 注销后的 `sOld` 调用 `grant.decide` 返回 `401`，三端受托确认保持 `pending`（`versionsDelta=0`）；新会话 `sNew` 跨 HTTP/CLI/MCP 批准后，受托三端均一次性交付（`versionsDelta=3`, `receiptsDelta=3`, `spawnsTotal=3`, `sentinelExecutionCount=0`, `b043-audit.ts exit 0`）。
5. **Y01 四项到期边界 N9 基准（`n9-y01-four-ops-expiry-results.json`）**：
   - **Layer A（合成写入点时钟 `BEFORE INSERT ON receipts` 跨过 `grant.expires`）**：
     - 有效对照 `Y01-A0`：`organize`（`200`, `spawns=1`）、`note`/`append`/`move`（`200`, `directOpsSpawns=0`）。
     - **`Y01-A1` 受托整理 (`submit`/`organize`)**：`triggerFired=1`，**N9 误交付 `200`**，`spawnsObserved=1`（如实计 1 次已启动调用，不误算 0），八表增量 `tasks:+1, versions:+1, messages:+1, files:+1, progress:+1, receipts:+1`，`agentCallsCompletedDelta=1`。
     - **`Y01-A2` 受托备注 (`note`)**：`triggerFired=1`，**N9 误交付 `200`**，`spawnsObserved=0`，八表增量 `messages:+1, progress:+1, receipts:+1`。
     - **`Y01-A3` 受托追加 (`append`)**：`triggerFired=1`，**N9 误交付 `200`**，`spawnsObserved=0`，八表增量 `versions:+1, messages:+1, files:+1, progress:+1, receipts:+1`。
     - **`Y01-A4` 受托纠正归类 (`move`)**：`triggerFired=1`，**N9 误交付 `200`**，`spawnsObserved=0`，八表增量 `changedTables=["messages","progress","receipts"]`, `progress:+2, receipts:+1`。
   - **Layer B（真实壁钟 `pnpm start`，零注入时钟）**：
     - `Y01-B1` 有效实钟对照四项 `200`（`organize spawns=1`, 直接三项 `0`）。
     - `Y01-B2` `organize` 真实壁钟在途到期（许可 1300ms、替身延迟 2100ms、实耗时 2142ms）：返回 `403 forbidden`，`spawnsObserved=1`，八表完全不变（`eightTablesIdentical=true`），`agentCallsCompletedDelta=0`。
     - `Y01-B3` `note`/`append`/`move` 真实等待过期（1100ms 许可、等待 1400ms）：三项均 `403`，`spawnsObserved=0`，八表与冷开均零变更，随树 `b043-audit.ts exit 0`，`sentinelExecutionCount=0`。

## 3. X/Y 映射更新（QA 栏留空）

| 编号 | N9 (`56f81e58`) 状态 | 证据路径 | QA |
| --- | --- | --- | --- |
| X06 / X08 / X18（注销防重登、在途注销、三类本人批准、持久受理取代） | PASS（`N9-01..04` 4/4 PASS + `N9-S2` 与 N8 一致） | `n9-public-entry-results.json`, `n9-supersede-repro-results.json` | |
| Y01（四项受托写入点到期：`submit`/`note`/`append`/`move`） | **N9 Layer A 4/4 复现 RED 误交付基准**；Layer B 真实等待 3/3 PASS | `n9-y01-four-ops-expiry-results.json`（修复验证见 N10 报告） | |

## 4. 未验边界与停写

- 真实 CLI/认证/网络/Keychain/付费、历史七库升级（归迁移组）、双屏浏览器（归主集成）及正式压测未在本组执行。所有运行临时目录已清理。
