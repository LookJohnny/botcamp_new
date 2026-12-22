# B04.3 N10 (`3dc43aca05e6921d36173170df39539ccf644a0f`) Y01 四项业务回滚与重新同意明示失效复验报告

- **受测精确树**：`3dc43aca05e6921d36173170df39539ccf644a0f`（相对 N9 `56f81e583ea145b747be381d8ff6832104269332` 共改 11 文件；相对基准 `d7b1c1d8` 与父版 `4a2460d3` 清单全零差异；全树 `100644`，`N10_NON_100644=0`；核心独立核账 `tests/b043-audit.ts` 未变，`N10_CORE_AUDIT_DIFF=0`）
- **关联派单**：`task-redacted` / `ctx-redacted`；对应 `msg-redacted`（并承接 `msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`）
- **先验封存**：`.evidence/B043-cli-reuse-neon/n10-3dc43aca/pre-test-n10-seal.sha256`（`92d1a256e71486bf883e814f77f1e0aa35e57c6262a491f40c64feb6c73c3ef0`，先于所有 N10 运行锁定）
- **开发会话档位（仅开发会话配置，不作为产品 Agent 能力证明）**：`Configured model=gemini-4-neon effort=xhigh`
- **严格边界**：仅本机禁网合成业务验证，配无密钥最外层协议替身与零密钥哨兵；注入时钟（Layer A）与真实壁钟等待 / 正式入口（Layer B）严格分列；绝不把实际执行一次的 `organize` 算作零调用；不运行真实助手或认证，不涉及已停止的 Spec 审查，不改主仓、治理或前序 `n1..n9` 证据。

## 1. N9 -> N10 对比总览与可复跑命令

| 套件 | 可复跑命令 | N9 (`56f81e58`) | N10 (`3dc43aca`) | 关键变化 |
| --- | --- | --- | --- | --- |
| **N10-S1（精准 `client grant must` 八表逐行回滚）** | 隔离导出内执行 `node --test --test-name-pattern="client grant must" tests/network-approval.test.ts`（经 `node .evidence/B043-cli-reuse-neon/n10-3dc43aca/run-n10-reconsent-and-client-grant.ts` 驱动） | **4/4 RED FAIL (`exit 1`)**：四项均 `delivered`，八表均出现误落库增量 | **4/4 GREEN PASS (`exit 0`)**：四项均 `forbidden`，八表逐行增量全 `[0,0,0,0,0,0,0,0]` | `submit`（`calls=1`）、`note`/`append`/`move`（`calls=0`）回执写入点到期均原子整笔回滚 |
| **N10-S2（原样复跑独立 `run-n9-y01-four-ops-expiry.ts`）** | `node .evidence/B043-cli-reuse-neon/n9-56f81e58/run-n9-y01-four-ops-expiry.ts --tree 3dc43aca05e6921d36173170df39539ccf644a0f --out .evidence/B043-cli-reuse-neon/n10-3dc43aca/n10-y01-four-ops-expiry-results.json` | Layer A 2/6 PASS（`Y01-A1..A4` 4 项 RED），Layer B 3/3 PASS，`exit 1` | **Layer A 6/6 PASS + Layer B 3/3 PASS = 9/9 PASS，`N10_S2_EXIT=0`** | 正式 `pnpm start` 进程下四项全由 N9 `200` 误交付转为 N10 `403 forbidden` + 八表零变 + 冷开稳定 |
| **N10-S3（正式入口重新同意后旧整理/整稿失效明示、零自动重发）** | `node .evidence/B043-cli-reuse-neon/n10-3dc43aca/run-n10-reconsent-and-client-grant.ts` | 停用再同意后重试旧整理/旧缩短/旧续改/受托旧缩短全部返回 **`503 disconnected`** | 全部 5 路均改为明示 **`409 stale`**，`spawnsOnOldRetries=0`（零自动重发），冷开零写入；新键整理与缩短均 `200`（`spawns=2`），`b043-audit.ts exit 0`，`N10_S13_EXIT=0` | 彻底消除重同意后误报 `disconnected`，不自动重发、不写错库、允许新键明示发起 |

## 2. 分层实证明细（注入时钟 vs 真实等待、进程与业务增量严格分列）

### 2.1 Layer A：注入时钟（`BEFORE INSERT ON receipts` 写入点跨过 `grant.expires`）

1. **精准 `node --test --test-name-pattern="client grant must" tests/network-approval.test.ts`（`n10-targeted-results.json`）**：
   - **N9 基准（`exit 1`, `pass=0, fail=4`）**：
     - `submit receipt boundary delivered tables delta [ 1, 1, 1, 1, 1, 1, 0, 0 ] calls 1`
     - `note receipt boundary delivered tables delta [ 0, 0, 1, 0, 1, 1, 0, 0 ] calls 0`
     - `append receipt boundary delivered tables delta [ 0, 1, 1, 1, 1, 1, 0, 0 ] calls 0`
     - `move receipt boundary delivered tables delta [ 0, 0, 0, 0, 2, 1, 0, 0 ] calls 0`
   - **N10 修复（`exit 0`, `pass=4, fail=0`）**：
     - `submit receipt boundary forbidden tables delta [ 0, 0, 0, 0, 0, 0, 0, 0 ] calls 1`
     - `note receipt boundary forbidden tables delta [ 0, 0, 0, 0, 0, 0, 0, 0 ] calls 0`
     - `append receipt boundary forbidden tables delta [ 0, 0, 0, 0, 0, 0, 0, 0 ] calls 0`
     - `move receipt boundary forbidden tables delta [ 0, 0, 0, 0, 0, 0, 0, 0 ] calls 0`
2. **独立正式 `pnpm start` 进程八表逐行对照（`n10-y01-four-ops-expiry-results.json`，`tasks/versions/messages/files/progress/receipts/grants/approvals`）**：
   - **有效许可对照 `Y01-A0`**：`organize` `200`（`spawns=1`）、`note`/`append`/`move` 均 `200`（`directOpsSpawns=0`）。
   - **四项到期竞态 `Y01-A1..A4`**（全部验证 `triggerFired=1`）：
     - `Y01-A1`（受托 `organize`）：返回 `403 forbidden`、重放 `403`，**`spawnsObserved=1`**（不误算 0），八表 `eightTablesIdentical=true`，`agentCallsTotalDelta=1`、`agentCallsCompletedDelta=0`。
     - `Y01-A2`（受托 `note`）：`403 forbidden`、重放 `403`，`spawnsObserved=0`，八表 `eightTablesIdentical=true`。
     - `Y01-A3`（受托 `append`）：`403 forbidden`、重放 `403`，`spawnsObserved=0`，八表 `eightTablesIdentical=true`。
     - `Y01-A4`（受托 `move`）：`403 forbidden`、重放 `403`，`spawnsObserved=0`，八表 `eightTablesIdentical=true`（归属未变）。
   - **冷开 `Y01-A5`**：重启后八表逐行完全不变（`tasks=3, versions=4, messages=7, files=4, progress=9, receipts=8, grants=8, approvals=0`）。

### 2.2 Layer B：真实壁钟等待与正式 `pnpm start`（零注入时钟、零 preload）

1. **Y01 四项真实壁钟对照（`n10-y01-four-ops-expiry-results.json` Layer B，3/3 PASS）**：
   - `Y01-B1` 有效许可四项均 `200`（`organize spawns=1`, `note`/`append`/`move` `0`）。
   - `Y01-B2` `organize` 真实壁钟在途到期（许可 TTL 1300ms、替身延迟 2100ms、实耗时 2143ms）：`403 forbidden`，`spawnsObserved=1`，八表 `eightTablesIdentical=true`，`agentCallsCompletedDelta=0`。
   - `Y01-B3` `note`/`append`/`move` 真实壁钟等待过期（1100ms TTL、实等 1400ms）：三项均 `403`，`spawnsObserved=0`，八表与冷开均零变更，随树 `b043-audit.ts exit 0`，`sentinelExecutionCount=0`。
2. **正式入口停用并重新同意后的失效明示与零自动重发（`n10-targeted-results.json` Layer B）**：
   - 停用助手中断在途整理后，重新同意同 `agentId`（授权代次递增）。随后以原请求键重试 5 路旧请求：
     - 旧整理 `task.submit(organize)`：N9 `503 disconnected` -> **N10 `409 stale`**
     - 本人旧缩短 `confirm`：N9 `503 disconnected` -> **N10 `409 stale`**
     - 本人旧缩短 `preview` 重试：N9 `503 disconnected` -> **N10 `409 stale`**
     - 本人旧续改 `confirm`（经 `src/cli.ts`）：N9 `disconnected` -> **N10 `stale`**
     - 受托已批旧缩短 `confirm`：N9 `503 disconnected` -> **N10 `409 stale`**
   - **进程与业务增量**：5 路旧键重试 **`spawnsOnOldRetries=0`**（零自动重发）、`zeroWritesOnOldRetriesAndCold=true`（冷开零写入）；随后以新请求键明示发起整理与缩短确认均 `200`（`spawnsUsed=2`），`sentinelExecutionCount=0`，随树 `tests/b043-audit.ts exit 0`。

## 3. X/Y 生效清单映射（QA 栏留空）

| 编号 | N10 (`3dc43aca`) 状态 | 证据路径 | QA |
| --- | --- | --- | --- |
| Y01（受托 `submit`/`note`/`append`/`move` 回执写入点到期八表回滚 + 重新同意后旧整理/整稿明示 `409 stale` 与零自动重发） | **PASS（N9 RED -> N10 GREEN 全修复：Layer A 4/4 + 6/6 PASS，Layer B 3/3 + 5/5 PASS，`b043-audit.ts exit 0`）** | `n10-targeted-results.json`, `n10-y01-four-ops-expiry-results.json`（保留 `n9-56f81e58/*` 原 RED 证据） | |
| X06 / X08 / X16 / X17 / X18 / X01 / X03 / X07 / X09 / X10 / X20 | 延续 N7/N8/N9 全套实测，本轮未触及项无需重复 | `n7-7e60c37e/*`, `n8-0fd9f0ac/*`, `n9-56f81e58/*`, `n10-3dc43aca/*` | |

## 4. 未验边界与清理停写

- **真实未验**：真实 Claude Code CLI 推理、真实 OAuth/Keychain/apiKeyHelper 执行、联网、付费接口、已停止的 Spec 审查、历史七库升级（迁移组）、双屏浏览器（主集成）及正式 1,000 并发压测均未执行。
- **清理与停写**：所有隔离导出与合成站临时目录均已随 `finally` 删除，仅保留 `.evidence/B043-cli-reuse-neon/{n7-7e60c37e,n8-0fd9f0ac,n9-56f81e58,n10-3dc43aca}/` 脱敏证据，主仓、治理文件及历史证据零改动，现已停写。
