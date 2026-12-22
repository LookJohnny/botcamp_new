# B04.3 N3 (`1394f05d`) 正式入口复验报告 · 自由表达提议、18 项候选本人批准与跨端超时并发

- **受测树**：`1394f05de462ddc344c30562cb1c205890958e68`（与 `.evidence/B043-agent-network-f4e0c81e/n3/tree` 精确一致；相对 N2 `bf58f8d3` 改 24 文件；随树独立审计三文件 `tests/b043-audit.ts`、`tests/b043-audit-semantics.ts`、`tests/b043-audit-semantics.test.ts` 与 `d7b1c1d8` 零差异，非冻结树）。
- **独立证据目录**：`.evidence/B043-cli-reuse-neon/n3-1394f05d/`（N1 `n1-ef742eaf/`、N2 `n2-bf58f8d3/` 及所有旧封存与主仓治理原件完整保留未改）。
- **先验封存**：全部核心预期在读取 N3 实现前已独立锁定，见 `n2-bf58f8d3/pre-test-n2-seal.sha256`（`sealed-n2-and-candidate-approval-expectations.json` `a946446e...`、`sealed-candidate-approval-18item-contract.json` `1a10c7c7...`）及 `n3-1394f05d/pre-test-n3-seal.sha256`（`sealed-n3-blackbox-plan.json` `7d7f151d...`）。
- **版本区分**：N1（`ef742eaf`）无 `BC_AGENT_CLAUDE_AUTH_HELPER`、无 `task.choose` 助手提议、无新候选本人批准；N2（`bf58f8d3`）落双路径 `AUTH_HELPER` 及严格路径/权限/字符校验，仍无 `task.choose` 提议与新候选本人批准；**N3（`1394f05d`）完整合入 `task.choose` 助手提议、三类受托生成候选 18 项本人批准（`grant.preview`/`grant.decide` 新变体/`agent_approvals`）并保留 N2 认证与无站点助手直接工具闭环**。
- **严格边界与四阶段分离**：安装（离线 `claude 2.1.319 --help`）、配置（双路径与权限/字符校验）、站内同意（本人 `agent.configure` 与双指纹重签）、真实调用（**未测**——本轮仅用真实 `pnpm site:init` + `pnpm start`、真实 `src/cli.ts`、真实 stdio `src/mcp.ts`、未改 `src/client.ts`、无密钥合成哨兵与禁网最外层协议替身，**零真实 CLI 推理、零真实 `apiKeyHelper` 执行、零 Keychain/OAuth/私人配置读取、零网络、零费用**）。N2/N3 子进程实测同时传 `--bare` 与 `--safe-mode` 及 `--settings '{"apiKeyHelper":"..."}'`，该组合在真实 Claude Code `2.1.319` 中的运行时兼容仍属未测边界。
- **本会话可核模型与治理核对**：本派工未打印 `Configured model=... effort=...`（同 Orca 会话前一次派工 `task-redacted` 声明 `model=gemini-4-neon effort=xhigh`，无远端回执接口，绝非产品能力证明）。主仓治理文件保持只读精确一致：`AGENTS.md` `5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d`、`team/当前任务.md` `5c0ab10a5a7608e60579bf889cee11bd34ee3c0cb5ced277bbb4e4a8812e3a25`。

## 1. 可复跑命令与结果总览

- **命令**：`node .evidence/B043-cli-reuse-neon/n3-1394f05d/run-n3-1394f05d-blackbox.ts --tree 1394f05de462ddc344c30562cb1c205890958e68 --out .evidence/B043-cli-reuse-neon/n3-1394f05d/n3-1394f05d-results.json`
- **退出码**：`N3_1394F05D_EXIT=1`
- **总计**：**5/6 产品检查组 PASS，1 组仅因 N1/N2 遗留的重复引用 `[1,0,1]` 差异失败**（N3 新增全部功能、并发、超时、认证与无站点助手回归均 PASS）；`N3-07` 随树未补丁旧审计退出 `1` 单列。

| 编号 | 结果 | 关键实测证据 |
|---|---|---|
| `N3-01` | **PASS** | `task.choose` 双候选不同合法输出（HTTP 候选 A `[{index:1,number:1,action:"continue"}]` vs stdio MCP 候选 B `[{index:0,number:2,action:"finalize"},{index:1,number:1,action:"shorten"}]`）+ CLI 同键重放 `0` 新进程；手工 `task.choose` `0` 进程；越权目标 `403`、旧版 `409`、9 项目标 `400` 均 `0` 进程；越界索引与非法动作均 `422`；进程入参严格仅含 `["instruction","operation","tasks"]` 与 `["latest","title"]`，**`hasBodyOrTextInTasks=false, stdinHasUuid=false`**；`agent_calls` 核实 `operation="choose", epoch=0, authority_digest=H("{}")` 及精确 `request_digest`/`context_digest`；业务表零写入；选后 `task.read` 复读通过 |
| `N3-02` | **PASS** | 受托 `rewrite` 完整两身份三端闭环（含前后空格与换行替换文 `"  保留前后空格与\n换行的合法改写句  "`）：受托 CLI 预览隐藏正文（`previewHiddenFromDelegate=true`）；未批确认返 `status="pending", grantId, scope="revise"` 且 `0` 写入；受托调 `grant.preview` 与 `grant.decide` 自批均 `forbidden`；本人经 HTTP 列待批、经 stdio MCP 读 `grant.preview`，所见 `body`/`proposedBody` 与客户端底稿 + 进程替身原文 UTF-16 拼接逐字一致；**离线独立 18 项 `candidateDigest` 复算与 DB 及 API 精确一致（`start=18, end=32`）**；`grant.decide` 仅返 `grantId,ok,version`；本人冒用受托 `grantId` 确认被拒；受托 CLI 确认交付与进程见证逐字一致、回执第 15 位 `8→4` 精确还原 `previewId`、MCP 重放 `replayed=true`、`spawnsUsed=1` |
| `N3-03` | **PASS** | 受托非前缀 `shorten`（`baseEqualsExpected=true, start=null, end=null`，CLI 预览→本人批→MCP 交付，18 项摘要精确一致且非前缀正文逐字落地）与受托非头版 `V1` `continue`（`baseEqualsExpected=false, start=null, end=null`，MCP 预览→本人批→CLI 交付，18 项摘要精确一致且正文逐字落地）全部通过 |
| `N3-04` | **PASS** | 全量负例与排除项通过：错摘要 `grant.decide` 返 `409`；串用旧 `previewId` 返 `403` 且原 `denied` 行不可变（`priorApprovalRowImmutable=true`）；拒批后确认被拒且 `0` 增版；批后撤权返 `forbidden`（`0` 增版）；批后头版变更返 `stale`（`0` 增版）；批后更换 `AUTH_HELPER` 重启重授权后旧批准返 `disconnected`（`0` 增版）；本人自发与受托精确 `literal=true` 均不写入 `agent_approvals` |
| `N3-05` | **PASS** | 同键三端并发确认（HTTP + CLI + stdio MCP 同时 `Promise.all`）：三端均成功，**`uniqueVersionCount=1, versionsWritten=1, spawnsUsed=1`**；未改 `src/client.ts` 实跨 15 秒超时（CLI 耗时 `15,100 ms` 返 `unavailable`）→ HTTP `revision.status` 返 `processing` → MCP 恢复 `preview`（`spawnsTotal=1`，不将超时当未受理、零二次生成）→ 确认并冷开重启后 CLI 重放 `replayed=true, coldVersionsDelta=0, coldSpawnsDelta=0`；17 秒在途复核（`spawnsUsed=1`）中撤权写 `reviewsDelta=0, receiptsDelta=0` |
| `N3-06` | **FAIL（仅重复引用探针）** | N2 双路径校验回归（组可写 `0775` 与含 `;` 特殊字符 helper 均 `available=false`，`sentinelExecutionCount=0`）**PASS**；无站点助手直接 CLI/MCP 按权读 + `literal=true` 预览/确认/冷开重放（`agent_calls=0`）**PASS**；**仅重复引用 `[1,0,1]` 探针在 N3 仍返 `422 clarify`（未去重保序为 `[1,0]`，与 N1/N2 一致）** |
| `N3-07` | **单列（退出 `1`）** | 随树未补丁旧审计 `node tests/b043-audit.ts <sqlite>` 退出 `1`（`B04.3 audit failed at line 720 (audit_conflict)`），未代签新版审计 |

## 2. 客户端可见核对 vs 离线独立核账分离声明

- **客户端独立见证**（不要求服务端开放任何内部字段，不从服务端摘要反推预期）：以本人（`a`）与受托（`writer`）两套独立合成身份，直接对照客户端持有的 `baseBody`、最外层协议替身独立账本记录的原文输出、本人经 `grant.preview` 看到的 `body`/`proposedBody` 与决定，以及最终 `task.read`/数据库落库正文。
- **离线独立 18 项 `candidateDigest` 核账**（单列）：仅客户端不可见的内部字段（`call_id`、`session_digest`、`agent_id`、`generation`、`request_digest`、`output_digest`）不要求客户端接口暴露，改由独立离线审计函数直接读取 SQLite `agent_calls` + `agent_approvals` 与客户端 `H(baseBody)`、`H(proposedBody)` 复算 18 元组 SHA-256，在 `rewrite`、`shorten`、`continue` 三类操作上全部精确匹配。

## 3. 剩余差异与未测边界汇总

1. **跨 N1/N2/N3 唯一残留产品差异**：两份有效资料下助手输出重复下标 `citations: [1, 0, 1]` 时，N1/N2/N3 均返 `422 clarify`（而唯一保序 `[1, 0]` 返回 `200`）；若原契约要求服务侧去重保序为 `[1, 0]` 需补齐，或明确规定助手侧去重。
2. **随树旧审计未合入**：`tests/b043-audit.ts` 等三文件在 N3 仍为 `d7b1c1d8` 原件，退出 `1`，不代签新版审计。
3. **真实 CLI 运行时未测**：本轮未执行真实 Claude Code 推理、真实 `apiKeyHelper` 或真实登录态，`--bare` + `--safe-mode` + `--restricted` + `--settings apiKeyHelper` 组合的真实运行时兼容性尚未验证；此模式仅覆盖已有获准 helper 的用户，不等同于复用普通 OAuth/Keychain 登录或订阅额度。
