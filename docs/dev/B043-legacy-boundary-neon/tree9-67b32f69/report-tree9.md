# 第九树 `67b32f69f2bda22e08940a174f274bff88e32600` 交叉复验索引

本目录保留针对第九树 `67b32f69f2bda22e08940a174f274bff88e32600`（112 文件，父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）及补核交接 `msg-redacted` / `msg-redacted`（Lead 裁定 `msg-redacted`）的全部独立实测日志、封存先验与一键复跑脚本；完整综合分析与逐表计数见上级 [report.md](../report.md)。

- **先验封存**：`sealed-addendum-lb10.json`（SHA-256 `3b622ff90dda1e6b62dd0b4401933fc0293fe46ada600b43f6be619c83cb7abd`，见 `sealed-addendum-lb10.sha256`）
- **补核黑盒脚本**：`b043-legacy-late-order.test.ts`（`LB-10a` ~ `LB-10h`）
- **联跑复测入口**：`rerun-all.sh`（自动隔离导出父版 `4a2460d3` 与任意新树，支持 `SKIP_AUDIT=0/1`）
- **三路结果区分**：
  1. **产品实测（`SKIP_AUDIT=1`）**：
     - 主集 `LB-01..LB-09`：**9 过 1 差**（退出码 `1`，见 `logs/tree9-product-only-main.log` 与 `logs/tree9-product-only-main-metrics.json`）——本人/受托旧未决恢复、`ready` 复用、`processing` 等待与超时恢复、MCP 隐私零泄露、双会话与双 OS 进程竞态（`dualGenerateCalls=0`）、查询中途失权/换助手/注销/头版推进、失败查询保持 `unknown`、旧拒绝正例与已交付重放均通过；仅 `LB-08b` 中 `wrongMode`/`bareLegacy`/`directConfirm` 返回 `403 forbidden`（`changedInst='conflict'`、`staleHead='stale'` 已过）。
     - 补核 `LB-10a..LB-10h`：**5 过 3 差**（退出码 `1`，见 `logs/tree9-product-only-lb10.log` 与 `logs/tree9-product-only-lb10-metrics.json`）——`LB-10a/d/e/f/h` 通过；复现 3 项明确产品缺口：`LB-10b`（已受理 `B` 后重试旧 `A` 反向挤废 `B` 为 `stale`）、`LB-10c`（`B` 取消后重试旧 `A` 复活 `A`）、`LB-10g`（第九树未持久区分未预览取消与预览后取消，导致未受理取消 `B` 在 `A` 查询在途时误将 `A` 置 `409 stale`）。
  2. **原审计差异（`SKIP_AUDIT=0`）**：
     - 见 `logs/tree9-with-old-audit-main.log`：凡存在未决 v7 作业触发创建 `revision_recovery` 表的用例（`LB-01/02/03/04`），原 `tests/b043-audit.ts` 均唯一报 `B04.3 audit failed at line 161`（不识别新增表）；无未决作业的 `LB-09` 原审计 `exit=0`。
  3. **待合并与后续新树核验**：待新独立审计合入后重跑 `SKIP_AUDIT=0`，并在实现 `msg-redacted`（区分两类取消 + 修复 `LB-10b/c/g` + 两路旧歧义样本/两路新写/`B` 先于 `A`/重启并发/提示文案）的新树上用 `rerun-all.sh` 复测。
