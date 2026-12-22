# B04.3 N2 (`bf58f8d3`) 认证联调树正式入口与直接工具黑盒报告

- **受测树**：`bf58f8d3b35bf378d68f4b44a657dcd7fb7eee90`（相对 `ef742eaf` 变更 71 文件，主要在 `src/{agent,assisted,native,revision,server}.ts`、`web/{AgentSettings,Review,SelectionReply}.tsx` 与测试；独立审计三文件未变，目标提议 `task.choose` 与新候选本人批准尚未合入，非冻结树）。
- **独立证据目录**：`.evidence/B043-cli-reuse-neon/n2-bf58f8d3/`（`n1-ef742eaf` 全部原始结果与所有历史封存完整保留未动）。
- **先验封存**：实跑前已独立锁定 `pre-test-n2-seal.sha256`（含 `sealed-n2-and-candidate-approval-expectations.json` `a946446e...` 与 `sealed-candidate-approval-18item-contract.json` `1a10c7c7...`），完整固化 `msg-redacted` 的 `task.choose` 契约及 `msg-redacted` 的最终 18 项 `candidateDigest` 契约。
- **严格边界**：全部运行均使用真实 `pnpm site:init` + `pnpm start`、真实 `src/cli.ts`、真实 stdio `src/mcp.ts`、未修改的 `src/client.ts`（15 秒超时）、无密钥合成哨兵（`fake-auth-helper-sentinel.mjs`）及禁网最外层协议替身（`fake-claude-n2.mjs`）。**零真实 CLI 推理、零真实 helper 执行、零网络、零 Keychain/OAuth/私人目录读取、零费用。**

## 1. 可复跑命令与结果总览

- **命令**：`node .evidence/B043-cli-reuse-neon/n2-bf58f8d3/run-n2-bf58f8d3-blackbox.ts --tree bf58f8d3b35bf378d68f4b44a657dcd7fb7eee90 --out .evidence/B043-cli-reuse-neon/n2-bf58f8d3/n2-bf58f8d3-results.json`
- **退出码**：`N2_BF58F8D3_EXIT=1`
- **总计**：**8/10 PASS，2 FAIL**（均为真实未合入/产品差异：`N2-07` 预期留红——N2 尚未合入新生成候选本人批准；`N2-08` 仅重复引用 `[1,0,1]` 仍返 `422 clarify`）。

| 编号 | 结果 | 关键实测证据 |
|---|---|---|
| `N2-01` | **PASS** | 8 类非法双路径配置全被拒（缺 `helper`、缺 `claude`、相对路径、非可执行 `0644`、组可写 `0775`、其他可写 `0777`、含空格路径、含 `;` 特殊字符路径均返 `available=false`、`organize=disconnected`）；合法双路径默认 `enabled=false` 且 64 位 `agentId`，未启用时 `0` 调用、`0` 传资料；`sentinelExecutionCount=0` |
| `N2-02` | **PASS** | 合法双路径启用后，子进程实际收到 `--bare` + `--settings '{"apiKeyHelper":"<BC_AGENT_CLAUDE_AUTH_HELPER>"}'`（内联 JSON，无多余顶层键）及完整隔离参数；环境仅 `["HOME","PATH","TMPDIR","__CF_USER_TEXT_ENCODING"]`（无 `ANTHROPIC_API_KEY`、无宿主密钥），`HOME` 与 `cwd` 均为隔离临时目录；严格 `--bare` 认证前提通过；**哨兵执行次数 `0`（证实 BotCamp 服务端未直接执行 helper）** |
| `N2-03` | **PASS** | 仅替换 `BC_AGENT_CLAUDE_AUTH_HELPER` 文件字节 OR 仅替换 `BC_AGENT_CLAUDE` 文件字节，均导致 `agentId` 变更、`enabled` 重置为 `false`、旧 `agentId` 返 `disconnected`、业务调用阻断且 `0` 进程启动、`sentinelExecutionCount=0` |
| `N2-04` | **PASS** | 启动后模拟 `apiKeyHelper` 认证失败：`review`/`organize` 返 `503 unknown`，业务表增量 `tasks/versions/reviews/receipts` 全 `0`，无回退、无漏密，原稿逐字保留且确定性 `save` 可用，`sentinelExecutionCount=0` |
| `N2-05` | **PASS** | 未配置任何站点助手（两环境变量皆空）时，直接经 `src/cli.ts` 与 stdio `src/mcp.ts` 完成按权读（`b` 与撤权后 `writer` 均 `forbidden`）、`literal=true` 预览（`engine="direct"`，保留空格/换行/引文命令）、本人确认、CLI↔MCP 跨端同键重放与冷开重放，`agent_calls=0`（零出站） |
| `N2-06` | **PASS** | 单持本人 `previewId` 确认返 `forbidden`；本人已精确预批的 `literal=true` 委托可确认一次，**撤权后受托同键重放返 `forbidden`（失权优先于重放）**；预览后撤权确认返 `forbidden`（0 增版）；本人无 `confirmed:true` 定稿、受托无权定稿及受托 `agent.configure` 均被拦 |
| `N2-07` | **FAIL（预期留红）** | 针对 Lead `msg-redacted` / `msg-redacted`：N2 在受托 `revise (mode=rewrite)` 预览中虽隐藏了候选正文（`delegatePreviewHiddenCandidate=true`），但受托仅凭 `previewId` 调用 `confirm` 仍直接成功并写入新版本（`versionsDelta=1, status="completed"`）。N2 尚未合入 `grant.preview` / `grant.decide` 18 项变体 / `agent_approvals`，如实留红待后续树复验 |
| `N2-08` | **FAIL（仅重复引用项）** | 2 资料双候选可见改善（候选 A `supported [0]` vs 候选 B `conflict [1,0]`，`versionsDelta=0`）**PASS**；两份非前缀缩写与进程见证及 `agent_calls.output_digest` 逐字一致 **PASS**；**但重复引用 `[1,0,1]` 在 N2 仍返 `422 clarify`（未去重保序为 `[1,0]`，同 N1 遗留差异）** |
| `N2-09` | **PASS** | 未改 `src/client.ts` 实跨 15 秒等待上限（`15,106 ms`，返 `unavailable`），同键 `revision.status` 返 `processing`，延迟后恢复 `preview` 且 `spawnsDuring=1, spawnsAfterRecovery=1`（零重发）；17 秒内取消返 `cancelled`（`cancelVersionsDelta=0`）；17 秒在途复核（`spawnsDuringRevDelay=1`）中撤权写 `reviews=0, receipts=0` |
| `N2-10` | **PASS** | 实测 N2 的 stdio MCP 工具列表仅含旧手工标题消歧 `task.choose({title?,instruction})`；按新提议契约发送 `{instruction,requestKey,targets}` 返 `400 invalid`，`grant.preview` 不存在，如实确认两项尚未合入 N2 |

## 2. 需提请集成注意的参数观察与真实未测边界

1. **实测 N2 实际启动参数同时包含 `--bare` 与 `--safe-mode`**：
   - `N2-02` 实测 `sanitizedFlags`：`--print --input-format text --output-format json --json-schema <provided> --system-prompt <static> --tools "" --strict-mcp-config --no-session-persistence --disable-slash-commands --permission-prompts none --restricted --bare --safe-mode --no-chrome --settings <inspected>`。
   - **未验证风险**：离线帮助与禁网替身无法证明真实 Claude Code `2.1.319` 在同时传入 `--bare`、`--safe-mode`、`--restricted` 与 `--settings '{"apiKeyHelper":"..."}'` 时无参数冲突或静默忽略；且此模式仅覆盖已有获准 `apiKeyHelper` 的用户，不等于可沿用普通 OAuth/Keychain 登录或订阅额度。
2. **两项已知未闭环项（非本次 N2 范围，已留红与先验封存）**：
   - 重复引用 `[1, 0, 1]` 在 N1 与 N2 均返 `422 clarify`（如需按原约定去重保序为 `[1, 0]`，待确认或修正）。
   - 三类新受托候选本人批准（最终 18 项 `candidateDigest`、`grant.preview`、`grant.decide` 新变体、`agent_approvals`）及 `task.choose` 助手提议均已先验封存于 `n2-bf58f8d3/sealed-candidate-approval-18item-contract.json` 与 `sealed-n2-and-candidate-approval-expectations.json`，待正式合入树号下发后按客户端独立见证 + 离线核账分离口径复验。
3. **四阶段与未测边界**：安装（离线帮助）、配置（双路径与权限/字符校验）、站内同意（本人 `agent.configure` 与双指纹重签）、真实调用（**未测**——未执行真实 Claude Code 推理、真实 `apiKeyHelper`、真实登录态或网络调用，仅验证最外层无密钥协议替身）。
