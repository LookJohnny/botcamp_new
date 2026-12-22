# B04.3 N1 (`ef742eaf`) 正式入口联调、认证前提控制、直接工具与升级对照报告

- **受测树**：`ef742eaf82b6969699972452f612d7d9f2618179`（124 项，父提交 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`，相对保全基准 `d7b1c1d8e6fa573ba08a1fa92315508338cd810d` 共 39 处差异；已删旧 `packages/contracts/{draft,edit,quotation,review}.ts`，旧三审计文件未补丁，非冻结树）。
- **独立证据目录**：`.evidence/B043-cli-reuse-neon/n1-ef742eaf/`（未改主仓、治理文件、旧封存或旧清单）。
- **本会话可核配置与角色边界**：本轮派工未打印 `Configured model=... effort=...`，同 Orca 会话紧邻前一次派工 `task-redacted`（`ctx-redacted`）声明 `model=gemini-4-neon effort=xhigh`，本机沙箱无远端模型回执接口；此项仅为开发侧会话配置，绝不作为产品侧 Agent CLI 推理或能力证明。
- **使用技能与实证**：`tdd`（全部新增检查先封存独立预期哈希 `pre-test-auth-helper-seal.sha256`、`pre-test-direct-tools-seal.sha256`，再实跑红绿）、`codebase-design`（核对无站点助手与有站点助手边界分离）。未改产品代码，未调用 `diagnosing-bugs`/`code-review`。

## 1. 现行治理文件核对（单列，不纳入产品差异）

| 文件 | 要求摘要 | 实测 SHA-256 | 状态 |
|---|---|---|---|
| `AGENTS.md` | `5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d`（`msg-redacted`） | `5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d` | 精确一致，只读未改 |
| `team/当前任务.md` | `5c0ab10a5a7608e60579bf889cee11bd34ee3c0cb5ced277bbb4e4a8812e3a25`（`msg-redacted`） | `5c0ab10a5a7608e60579bf889cee11bd34ee3c0cb5ced277bbb4e4a8812e3a25` | 精确一致，只读未改 |
| `BotCamp-施工与技能约定.md` | `msg-redacted` 援引 `c4dc1d304de3410f5b27a3415a456827433ca3ee25c89bcd8ee238743ff73eba` | `796bc0e4c703cf2b07f128b8b374262ac55f823b0eee6ae28a9241ec9b2a77b0` | Lead 后续更新（新增“开发前查重”与“用户 Agent 智能提升”），两值如实并列 |

## 2. 四阶段严格分层（安装 / 配置 / 站内同意 / 真实调用）

1. **安装（仅离线静态版本与帮助核实）**：本机 `claude --version` 为 `2.1.319 (Claude Code)`；空 `HOME` + `env -i` 离线 `claude --help` 已存盘 `claude-2.1.319-bare-auth-help.json`（SHA-256 `78caa9a6...`）。
2. **配置（真实 `pnpm site:init` + `pnpm start`）**：`ef742eaf` 仅识别 `BC_AGENT_CLAUDE`；未配置时 `agent.info` 为 `available=false, enabled=false`，所有语义操作返 `disconnected`，确定性操作仍完整可用。
3. **站内同意（与 CLI 自身认证严格分开）**：默认 `enabled=false`，仅本人 `agent.configure({ enabled: true, agentId })` 可启用；错 `agentId`、缺 `agentId`、受托调用（`403`）、二进制内容变更后旧 `agentId` 均拒绝且 0 进程调用。
4. **真实调用与未测边界**：本轮仅使用禁网、无密钥、无宿主配置的**最外层 Claude Code 协议替身**，未执行真实 Claude Code 推理、未读 Keychain/OAuth/用户账号/私人配置、未联网、未产生费用；因此**未验证真实 CLI 认证、参数运行时兼容与真实模型语义质量**。

## 3. 执行命令与结果总览

| 套件 | 可复跑命令 | 退出码 | 结果摘要 | 产物 |
|---|---|---|---|---|
| 正式 `pnpm start` 协议黑盒 | `node .evidence/B043-cli-reuse-neon/n1-ef742eaf/run-n1-pnpm-start-blackbox.ts --tree ef742eaf82b6969699972452f612d7d9f2618179 --out .evidence/B043-cli-reuse-neon/n1-ef742eaf/n1-ef742eaf-results.json --journal-out .evidence/B043-cli-reuse-neon/n1-ef742eaf/review-success-25fields.jsonl` | `1` | **17/18 PASS，1 FAIL**（`N1-10` 重复引用 `[1,0,1]` 返 `422 clarify`）；`N1-15` 随树未补丁旧审计退出 `1` 单列 | `n1-ef742eaf-results.json`、`review-success-25fields.jsonl` |
| `--bare` 无密钥失败控制与升级可见对照 | `node .evidence/B043-cli-reuse-neon/n1-ef742eaf/run-n1-auth-prereq-control.ts --mode current-tree --tree ef742eaf82b6969699972452f612d7d9f2618179 --out .evidence/B043-cli-reuse-neon/n1-ef742eaf/auth-prereq-current-tree-results.json` | `0` | **4/4 PASS**（完整实证 `ef742eaf` `--bare` 无认证源缺口、失败零误写、哨兵 0 执行及 2 资料双候选升级对比） | `auth-prereq-current-tree-results.json` |
| 双路径 `AUTH_HELPER` 预期在 N1 的红基线 | `node .evidence/B043-cli-reuse-neon/n1-ef742eaf/run-n1-auth-prereq-control.ts --mode next-tree --tree ef742eaf82b6969699972452f612d7d9f2618179 --out .evidence/B043-cli-reuse-neon/n1-ef742eaf/auth-helper-next-tree-red-on-ef742eaf.json` | `1` | **3/7 PASS，4 FAIL**（`AUTH-NEXT-01/03/04/05` 红，证实 `ef742eaf` 尚未接入 `BC_AGENT_CLAUDE_AUTH_HELPER`） | `auth-helper-next-tree-red-on-ef742eaf.json` |
| 无站点助手直接 CLI/MCP 与越权/非前缀缩写 | `node .evidence/B043-cli-reuse-neon/n1-ef742eaf/run-n1-direct-tools-and-bounds.ts --tree ef742eaf82b6969699972452f612d7d9f2618179 --out .evidence/B043-cli-reuse-neon/n1-ef742eaf/direct-tools-and-bounds-results.json` | `1` | **4/5 PASS，1 FAIL**（`DIR-03` 实证 `ef742eaf` 受托仅凭 `previewId` 仍可确认隐藏改写候选） | `direct-tools-and-bounds-results.json` |

## 4. 关键分项实测明细

### 4.1 正式 `pnpm start` 核心 18 项（`n1-ef742eaf-results.json`）
- **通过（17 项）**：`N1-01`（未配 `BC_AGENT_CLAUDE` 拦语义保确定性）、`N1-02`（默认关闭/错 `agentId`/受托 `403`）、`N1-03`（原样保存摘要与 0 调用）、`N1-04`（替换二进制旧 `agentId` 失效 0 调用）、`N1-05`（双候选复核三端 HTTP/CLI/MCP + 整稿 + `review-success-25fields.jsonl` 4 条 25 字段精确匹配 `agent_calls`）、`N1-06`（双候选未列词改写 `engine=model`、共享 `call_id`、单次确认与冷开重放 0 增写）、`N1-07`（`{clarify:true}` 返 `422 clarify` 零业务写）、`N1-08`（引文命令不执行 & 尝试自动确认 0 改稿）、`N1-09`（越权/错选区拒绝 0 传资料 0 调用）、`N1-11`（`organize`/`shorten`/`continue` 取非头版 `base.body`/`ask` 只读零写/`literal=true` 10 元组摘要与 0 调用）、`N1-12`（`v1:` 前缀委托与 `agent_grants`）、`N1-13a/b/c/d/e`（未改 `src/client.ts` 实跨 15 秒超时：`15,145 ms` 改写与 `15,112 ms` 复核均返 `unavailable`，同键状态 `processing`，恢复 `callCount=1` 零二次生成；17 秒等待内取消丢弃迟到结果；17 秒等待内撤权 0 暗写；停用后历史与确定性操作可用）、`N1-14`（30 次调用 0 泄漏，隔离临时 `HOME`）。
- **失败 / 真实产品差异（1 项，`N1-10`）**：单份资料冲突 `[0]`、两份保序 `[1,0]`、空资料 `unverified` 及 8 类非法/畸形输出拦截全部通过；**但两份有效资料下助手返回重复下标 `citations: [1, 0, 1]` 时，`ef742eaf` 直接返 `422 clarify`（而非去重保序为 `[1, 0]`）**。
- **随树未补丁旧审计（`N1-15`，单列不混入产品通过率）**：`node tests/b043-audit.ts <sqlite>` 退出 `1`，stderr `B04.3 audit failed at line 720 (audit_conflict)`（旧审计仅认 schema 7/8，预期未补丁）。

### 4.2 助手升级可见改善与业务权益分列（`msg-redacted`）
- **同一 `ef742eaf` 构建、完全相同输入与相同 `context_digest` 下，用户直接获得可见差异，不受旧词表/正则限制**：
  - **2 份资料复核（`UPG-01`，`contextDigest = ac25abbcb79039fb974636f100f7355c43c1877ec28710f6d095910756c9b0ff`）**：
    - 候选 A：`outcome="supported"`，`citations=[0]`，答复 `"基线候选 A 仅依据首份获准离线验收记录得出支持结论，原稿未改动。"`。
    - 候选 B：`outcome="conflict"`，`citations=[1, 0]`，答复 `"升级候选 B 交叉核对两份获准记录：第二份复测记录指出旧设备离线导出需二次确认，与第一份全量支持记录存在范围冲突；因此按冲突处理且原稿未作改动。"`。
  - **1 份资料复核（`N1-05`）**：候选 A 与候选 B 对同一选句产出两段不同原文依据，均落库 `method="用户授权助手"`。
  - **未列口语改写（`N1-06`）**：候选 A `"你随时都能把本地文稿直接导出来。"` vs 候选 B `"本地文稿想什么时候导出都可以。"`。
  - **非前缀缩短（`DIR-04`，同一 27 字原稿）**：候选 A `"核心要点：本端支持离线读写与本地导出。"` vs 候选 B `"离线与导出能力说明：断网可正常读写并随时导出。"`，两份均非原稿前缀，与进程见证及 `agent_calls.output_digest` 逐字一致（注：随树旧 `tests/b041-audit.ts` 仍强制前缀缩写，单列）。
- **业务权益严格不变**：两次复核传入进程的 `stdinSha256` 完全一致、授权资料集合未扩大、草稿 `versionsDelta=0`（绝不自动改稿）、任务 `tasksDelta=0`、无权限扩展。

### 4.3 `ef742eaf` 原生认证前提与进程隔离核查（`msg-redacted`）
- **实际进程参数（`AUTH-CUR-01`）**：`--print --input-format text --output-format json --json-schema <provided> --system-prompt <static> --tools "" --strict-mcp-config --no-session-persistence --disable-slash-commands --permission-prompts none --restricted --bare --no-chrome`，**未传 `--settings`**。
- **实际环境与工作目录**：仅 `["HOME","PATH","TMPDIR","__CF_USER_TEXT_ENCODING"]`（无 `ANTHROPIC_API_KEY`、无业务令牌、无 64 位十六进制密钥）；`homeIsIsolatedTemp=true`（非 `$HOME`），`cwdIsIsolatedTemp=true`（非仓根、非宿主家目录）。
- **缺口实证（`AUTH-CUR-02` / `AUTH-CUR-03`）**：依 Claude Code `2.1.319` 离线 `--help`，`--bare` 明确不读 OAuth 与 Keychain，Anthropic 认证仅接受 `ANTHROPIC_API_KEY` 或 `--settings` 的 `apiKeyHelper`。外层无密钥替身按该前提拒放行（`bare_missing_auth_source`）时，`ef742eaf` 的 `review`/`organize` 返 `503 unknown`、`rewrite` 返 `200 {status:"unknown", callId}`，业务表 `tasks/versions/reviews/receipts` 增量全为 `0`，原稿逐字保留且确定性 `save` 可用；即使传入 `BC_AGENT_CLAUDE_AUTH_HELPER` 哨兵，服务端执行次数 `0` 且未转发 `--settings`。

### 4.4 无站点助手直接工具、越权与自由提议边界（`msg-redacted`）
- **无站点助手闭环（`DIR-01`、`DIR-02` PASS）**：`BC_AGENT_CLAUDE` 缺省时，`src/cli.ts` 与 stdio `src/mcp.ts` 完成按权读/下载（`b` 与未授权/撤权 `writer` 均 `forbidden`）、`literal=true` 替换预览（保留前后空格、换行与引文撤回命令，`engine="direct"`）、本人确认、`task.compare`、跨 CLI/MCP 同键重放及冷开重放，`agent_calls=0`。
- **操作分层**：无需站点助手的直接操作包括 `agent.info/configure`、`session.*`、`task.list/read/download/compare/append/note/finalize(confirmed:true)/submit(action:save)/revise(mode:replace,literal:true)`、`message.move`、`grant.issue/revoke/decide`、`review.read/list`、`revision.status`、`assistant.switch`；仍须站点调助手的操作为 `task.submit(action:organize)`、`task.revise(mode:rewrite|phase:ask)`、`task.shorten`、`task.continue`、`task.review`。
- **受托仅凭 `previewId` 越权缺口（`DIR-03` FAIL，保留原树实证）**：
  - 偷取本人 `previewId` -> `forbidden`；撤权后确认 -> `forbidden`（0 增版）；本人无 `confirmed:true` 定稿/受托无权定稿/受托改助手配置 -> 均被拦。
  - **缺口**：预授权 `revise (mode=rewrite)` 下，`ef742eaf` 在 `preview` 阶段已对 `writer` 隐藏 `replacement`，但 `writer` 仅凭该 `previewId` 调用 `confirm` 仍直接成功（`status="completed", createdNewVersion=true`），缺少对新生成内容的独立本人批准。
- **自由表达提议边界（`DIR-05` PASS）**：同名两篇“产品说明”下，缺 `taskId`/`versionId` 均返 `400` 且 0 写入；`ef742eaf` 仅含手工按标题消歧 `task.choose({title?,instruction})`，尚未提供助手提议可见任务/版本的接口。
