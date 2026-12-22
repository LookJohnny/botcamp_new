# B04.3 N8 (`0fd9f0acfbdd7d03341bde64140216f198f6655b`) 正式三端黑盒与持久受理取代复验报告

- **受测精确树**：`0fd9f0acfbdd7d03341bde64140216f198f6655b`（相对 N7 `7e60c37e7c19753b7ed354588b025093bb275d48` 改 15 件；父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`；全树 `100644`，`N8_NON_100644=0`；核心独立核账 `tests/b043-audit.ts` 与 N7 一致，`N8_CORE_AUDIT_DIFF=0`）
- **关联派单**：`task-redacted` / `ctx-redacted`；覆盖 `msg-redacted`（整稿预览取代，Lead `msg-redacted`）、`msg-redacted`（S03 选区改写受理边界，Lead `msg-redacted`）、`msg-redacted`（N8 正式三端复验）
- **先验封存**：
  - 取代先验（先于 N7/N8 运行锁定）：`.evidence/B043-cli-reuse-neon/n7-7e60c37e/pre-test-supersede-seal.sha256`（`0912b7cabbb8775eb02a210c19a93d1617d2127112941968d956db33b7d50530`）
  - N8 增量先验（先于 N8 运行锁定）：`.evidence/B043-cli-reuse-neon/n8-0fd9f0ac/pre-test-n8-seal.sha256`（`26b3e16955ebeb580f19dfdc704bc76e1d4ad1ea49723a44754b90598a793bc8`）
- **开发会话档位（仅开发会话配置，不作为产品 Agent 能力证明）**：`Configured model=gemini-4-neon effort=xhigh`
- **严格边界**：仅经干净导出 + `pnpm site:init` + `pnpm start` 正式进程与 HTTP / `src/cli.ts` / stdio `src/mcp.ts` 三端，配禁网、无密钥、无用户配置的最外层协议替身与零密钥哨兵；未运行真实助手/认证/网络/Keychain/付费接口/正式压测；不改主仓、治理文件或历史 `n1..n7` 证据。

## 1. N7 -> N8 对比总览与可复跑命令

| 套件 | 命令 | N7 (`7e60c37e`) 结果 | N8 (`0fd9f0ac`) 结果 | 说明 |
| --- | --- | --- | --- | --- |
| **N8-S1（原样复跑取代组）** | `node .evidence/B043-cli-reuse-neon/n7-7e60c37e/run-n7-whole-preview-supersede.ts --tree 0fd9f0acfbdd7d03341bde64140216f198f6655b --out .evidence/B043-cli-reuse-neon/n8-0fd9f0ac/n8-whole-and-s03-supersede-results.json` | 5/8 PASS，3 RED（`SUP-01`, `SUP-02`, `SUP-06`），`exit 1` | 6/8 PASS，2 条为旧 N7 脚本断言口径差（`SUP-03`, `SUP-06 caseC`），`exit 1`（见 P1/P2 逐字实证，产品语义全通过） | `SUP-01`/`SUP-02`/`SUP-06` 全部由 N7 误交付 `200 / versionsDelta=1` 转为 N8 `409 stale / versionsDelta=0` |
| **N8-S2（原样复跑 N3 三端组）** | `node .evidence/B043-cli-reuse-neon/n3-1394f05d/run-n3-1394f05d-blackbox.ts --tree 0fd9f0acfbdd7d03341bde64140216f198f6655b --out .evidence/B043-cli-reuse-neon/n8-0fd9f0ac/n3-suite-on-n8-results.json` | 产品 6/6 PASS，`N3-07` 随树 `tests/b043-audit.ts` **FAIL (`line 1302 exit 1`)** | 产品 **6/6 PASS** 且 **`N3-07` 随树 `tests/b043-audit.ts` FLIP -> `exit 0`**，`N8_S2_EXIT=0` | 真实 N7 `line 1302` 缺陷在 N8 修复 |
| **N8-S3（N8 定向补充）** | `node .evidence/B043-cli-reuse-neon/n8-0fd9f0ac/run-n8-targeted-extra.ts` | N7：`N7-AUD-05` 停用预览 `b043-audit.ts` `exit 1`；`task.choose` 换授权重放旧键 `503 disconnected` | **3/3 PASS**（`N8-EX-01`, `N8-EX-02`, `N8-EX-03`），`N8_S3_EXIT=0` | 停用/换 helper 遗留预览核账 `exit 0`；换授权选稿旧键 `409 stale`（0 调用、0 写入）；跨 `session.open` 会话三操作互不取代 |
| **N8-P1..P3（线缆级对照探针）** | `node .evidence/B043-cli-reuse-neon/n8-0fd9f0ac/run-n8-delta-probes.ts` | N7 `task.choose` 换授权旧键 `503 disconnected` | 逐字落盘 `n8-delta-probes-results.json`（`exit 0`），`b043-audit.ts` 均 `exit 0` | 逐项澄清 `SUP-03`、`SUP-06 caseC` 及 N7 vs N8 `task.choose` 差异 |

## 2. 逐项关键实证

1. **整稿预览取代（`SUP-01..05` + `P1`，X06 / X08 / X18）**：
   - `SUP-01`（`task.shorten`）：B 延迟 2500ms 在途并最终失败 `503`；B 在途 400ms 窗口确认 A 立即返回 **`409 stale`**（N7 曾误交付 `200`）；B 失败后经 CLI 确认 A 仍 `stale`，冷重启后再确认仍 `409 stale`，`versionsDelta=0`。
   - `SUP-02`（`task.continue`）：B 在途确认 A 立即 **`409 stale`**，随后取消 B（`200`），取消后确认 A 仍 `409 stale` 不复活，`versionsDelta=0`。
   - `SUP-03` + `P1`（同范围并发 A/B 预览）：保留未改原脚本运行记录（`cA.status=0`），经 `P1` 线缆实证，N8 在 `pA`（250ms 在途）期间受理 `pB` 即直接令在途 `pA` 返回 **`409 stale`**（无 `previewId`，比 N7 旧脚本假设更严格），仅后受理的 `pB` 获签预览并成功确认 `200`（`spawns=2`，交付版本仅 1 份）。
   - `SUP-04` / `SUP-05`：越权 `403`、同键幂等重试、同键异参 `409 conflict` 不取代 A，A 确认后同键重放返回原回执；`shorten` 与 `continue` 各自独立互不取代，跨操作复用 `previewId` 被拒 `422`，一方交付换头后另一方 `409 stale`。
2. **S03 选区改写受理边界（`SUP-06..08` + `P2`）**：
   - `caseA`（在途失败 B）：B 在途时 A 确认、预览重试与 `revision.status` 均 **`409 stale`**；B 失败后 CLI 确认 A 仍 `stale`，`versionsDelta=0`（N7 曾误交付 `200`）。
   - `caseB`（受理后助手返回 `{clarify:true}`）：B 返回 `422 clarify`，A 确认、预览重试、`revision.status` 及冷重启后确认均 **`409 stale`**，`versionsDelta=0`（N7 曾误交付 `200`）。
   - `caseC` + `P2`（受理后助手输出畸形 JSON）：保留未改原脚本记录，经 `P2` 实证，N8 对畸形 B 返回 **`200 {ok:true, status:"unknown", callId}`**（`has_preview=0`、无非法候选签发，`revision_jobs.state='unknown'`、`agent_calls.state='unknown'`），同时 A 的确认与 `revision.status` 立即 **`409 stale`**，`versionsDelta=0`，随树 `b043-audit.ts` `exit 0`（原未改 N7 脚本仅因写了 `pB3.status >= 400` 触发断言差，非产品故障）。
   - `SUP-07` / `SUP-08`：受理前越权 `403`、错选区 `reselect`、只读问答 `readonly`、只读复核 `200`、同键异参 `409 conflict` 均不取代 A；逆序（先 B 后 A）时早受理 B 经 CLI 确认 `stale` 而后受理 A 成功 `200`。
3. **停用助手与切换 helper 遗留预览（`N8-EX-01` & `N3-07`）**：
   - 创建待确认 `rewrite`/`shorten`/`continue` 预览后停用助手（`agent.configure({enabled:false})`）：`revision.status` 返回 `cancelled`，三类确认及冷重启后确认全部被拒（`422 clarify` / `503 disconnected`），业务零写入；数据库中 `revision_previews.value_digest` 已置空（`digest_is_null=1`）、`revision_jobs.state='failed'`、`agent_calls.state='cancelled'`；停用后与轮换 helper 后随树 `tests/b043-audit.ts` 均 **`exit 0`**（彻底修复 N7 `line 1302` 缺陷）。
4. **换授权后选稿重试（`N8-EX-02` & `P3`）**：
   - `helper1` 下完成 `task.choose`（`kDone`）并留一笔失败键（`kFail`）后轮换 `helper2`：未同意前调用返回 `503 disconnected` 且 `spawns=0`；本人重新同意 `helper2` 后，此前未同意被拦的键 `kBlocked` 重试 `200`（`spawns=1`）、新键 `kFresh` `200`（`spawns=1`）；而复用旧授权已登记键 `kDone`/`kFail` 在 N7 误报 `503 disconnected`，在 **N8 改为 `409 stale`（`spawns=0`，业务零写入）**；停用再重开（同 helper 升代次）复试旧键亦 `409 stale`（`spawns=0`），`b043-audit.ts` `exit 0`。
5. **跨会话不误伤（`N8-EX-03`）**：
   - 同一本人 `a` 通过 `session.open` 开启两枚独立 64 位十六进制会话令牌；在 `shorten`、`continue`、`rewrite`（同选区）三项独立任务上两会话分别建预览后，会话 1 的 `revision.status` 仍为 `ready` 且三项均成功确认 `200`，随后会话 2 对旧头版确认均返回 `409 stale`，`b043-audit.ts` `exit 0`。

## 3. X01–X20 与 Y01 对照更新（QA 栏留空）

| 编号 | N8 (`0fd9f0ac`) 证据状态 | 证据路径 | QA |
| --- | --- | --- | --- |
| X06 / X08 / X18（持久受理取代、跨会话、三类本人批准） | PASS（`SUP-01..08` + `P1/P2` + `N3-02..05` + `N8-EX-03`；原脚本 `SUP-03`/`SUP-06 caseC` 断言口径差由 `P1/P2` 线缆证实） | `n8-whole-and-s03-supersede-results.json`, `n8-delta-probes-results.json`, `n3-suite-on-n8-results.json`, `n8-targeted-extra-results.json` | |
| X16 / X17 / X01 / X03 / X07 / X09 / X10 / X20（自由表达、双候选、双方向无站点助手、认证与轮换、`task.choose` 换授权） | PASS（`N3-01`, `N3-05`, `N3-06`, `N8-EX-02`, `P3`；`sentinelExecutionCount=0`） | `n3-suite-on-n8-results.json`, `n8-targeted-extra-results.json`, `n8-delta-probes-results.json` | |
| Y01（新发现：停用/换助手遗留预览 `line 1302`、持久受理取代、换授权 `task.choose` 旧键 `503->409 stale`） | N8 已修复验通过（`N3-07 exit 0`, `N8-EX-01 exit 0`, `N8-EX-02`, `P1..P3`） | `n8-0fd9f0ac/*`（并保留 `n7-7e60c37e/*` 原 RED 证据） | |

## 4. 未验边界与清理停写声明

- **真实未验**：真实 Claude Code CLI 推理、真实 OAuth/Keychain/apiKeyHelper 执行、联网、真实账单与外部工具、双屏浏览器与正式 1,000 并发压测均未执行。
- **清理与停写**：所有运行临时目录均已随 `finally` 删除，仅保留 `.evidence/B043-cli-reuse-neon/n8-0fd9f0ac/` 脱敏产物，主仓与历史证据零改动。
