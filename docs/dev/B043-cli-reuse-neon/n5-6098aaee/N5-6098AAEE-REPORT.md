# B04.3 N5 (`6098aaee`) 到期边界与整笔回滚定向对照报告

- **旧树 / 新树**：N4 `6bf393f19312e242df363519df452a4b87b24fe8` → N5 `6098aaeed68b382b5a3e9ce5fadbe096f8e96b8c`（与 `.evidence/B043-agent-network-f4e0c81e/n5/tree` 精确一致；`n5/delta-files` 精确 5 文件 `src/{approval,assisted,continuation,delivery}.ts` 与 `tests/network-approval.test.ts`；核心审计三文件与 `d7b1c1d8` 零差异，非冻结树）。
- **清单归类**：归入 **X18**（生成后本人批准）及 **X06**（缩短与个人定稿）、**X08**（选底稿续写）关联项；QA 裁决栏留空。
- **本会话可核模型档位**：`Configured model=gemini-4-neon effort=xhigh`（仅为开发侧会话配置，非产品推理证明）。
- **先验封存**：实跑前已锁定 `pre-test-n5-seal.sha256`（`sealed-n5-expiry-boundary-expectations.json` `5819a0f5...`）。
- **可复跑命令与退出码**：`node .evidence/B043-cli-reuse-neon/n5-6098aaee/run-n5-expiry-boundary.ts` → **`N5_EXPIRY_EXIT=0`**。

## 1. 两层验证严格分列（绝不将合成时钟写作真实等待）

### 层 A · SQLite 合成时钟与最后写入点竞争（`TEMP TRIGGER` + `node:test mock.timers`）
- **方法**：将 N5 精确树原件 `tests/network-approval.test.ts` 不加修改地分别在干净导出的 N4 与 N5 上运行（仅测试文件复用，未改任何 `src/` 正式代码）。
- **N4 (`6bf393f1`) 复现红**：退出码 **`1`**（19 项通过，**6 项最后写入点到期边界测试失败**，含 Node 汇总共 13 行 `✖`）：
  - `task.continue · final approval at receipt boundary · grant`
  - `task.continue · final approval at receipt boundary · preview`
  - `task.shorten · final approval at receipt boundary · grant`
  - `task.shorten · final approval at receipt boundary · preview`
  - `owner cannot approve a candidate as the originating grant expires`
  - `specific finalization permission must still be live at receipt insertion`
- **N5 (`6098aaee`) 修复绿**：退出码 **`0`**（**25/25 全部通过，0 失败**），证实最后写入点到期或回执异常时整笔原子回滚、`versions/messages/receipts` 增量 `[0,0,0]`、`agent_approvals` 与 `agent_calls` 无部分落库，且全程仅 1 次助手调用（不重启生成）。

### 层 B · 真实墙钟等待正式 `pnpm start` 进程验证（零注入时钟、零 SQLite 触发器）
- **方法**：在干净导出的 N5 上执行真实 `pnpm site:init` + `pnpm start`（配禁网无密钥外层替身 `fake-claude-n4.mjs` 与零密钥哨兵 `fake-auth-helper-sentinel.mjs`），以真实 `setTimeout` 等待超过真实短 `expiresAt`，并执行冷重启复验。
- **结果**：**4/4 全部 PASS**：
  - `N5-REAL-01`（批准到期，真实等待 `2,001 ms`）：`grant.decide` 返 `forbidden`，`agent_approvals` 保持 `{ decision: "pending", decided: null }`，受托确认返 `forbidden`，`spawnsTotal=1`（不重生），`zeroBusinessWrites=true`。
  - `N5-REAL-02`（批后续改与缩短到期，真实等待 `2,685 ms`）：两者确认均返 `forbidden`，`spawnsTotal=2`（零重发），`zeroBusinessWrites=true`。
  - `N5-REAL-03`（受托个人定稿到期 + 冷开，真实等待 `1,452 ms`）：冷开前后均返 `forbidden`，`coldLateWritesZero=true`，`spawnsDelta=0`。
  - `N5-REAL-04`（未到期正常有效对照）：受托 `shorten`、`continue`、`finalize` 均一次交付成功，冷开重放回执一致且增量 `0`，`sentinelExecutionCount=0`。

## 2. 未测边界
- 本轮按最小定向要求未重跑全套历史矩阵；真实 Claude Code 推理、真实认证/个人订阅及新版合并审计均未在本轮验证。
