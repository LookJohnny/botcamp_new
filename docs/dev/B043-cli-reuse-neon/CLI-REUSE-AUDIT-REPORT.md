# B04.3 · 本地 Agent CLI 复用实证、B00–B04.3 重复实现盘点与正式入口协议黑盒先验报告

- **任务与分工**：Orca 派工 `task-redacted` / `ctx-redacted`（独立黑盒与 CLI 实证成员 `orca_session_id:ref-redacted`），关联指令 `msg-redacted`、`msg-redacted`、`msg-redacted` / `msg-redacted`、`msg-redacted` / `msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`。
- **治理基线核对（SHA-256 精确吻合，单列未改不提交）**：
  - `AGENTS.md`：`f88c736b06f60ace5fa5c929f11c9070c92d6ed5270cd56e755ad183caa42e22`（精确吻合）
  - `team/当前任务.md`：`8d3f3fd4b155501cc21fab2ec6a518e4b64f15f11c7695225709685557a5a04b`（精确吻合）
  - `team/Dev.md`：`031106185d0791e3d0bc41c01d62c7f1871ef600d210a0ac37b3d06a2874c8b2`
  - 只读核阅 `.evidence/B043-agent-network-f4e0c81e/baseline/agent-ddl.txt`、`B04.3-Agent-Network-移除重复能力.md`、`BotCamp-施工与技能约定.md` 及 `B04.3-QA-合并版补充核验.md` 的「从正式入口核实助手连接」一节（第 9–16 行）。
- **旧工作停工与下级核实**：收到 `msg-redacted` 后立即停止全部旧语义/正则扩写、旧题扩充及追逐语义新树；名下 **0** 个在途或写入下级；主仓 `HEAD`（`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）、暂存区与全部 28 份既往 SHA-256 清单原样保留未改。
- **开发会话模型档位来源与产品分离声明**：
  - 本次 Orca 派工头显式配置：**`model=gemini-4-neon effort=xhigh`**（Gemini Neon XHigh）。
  - **严格分离**：该配置仅属于当前 Orca 开发会话，**严禁作为 BotCamp 产品已接入本地 Agent CLI 或完成真实推理的证明**。
- **共享技能核实与实际采用**：已核实 `~/.agents/skills/` 可读（共 29 个技能目录）。本次实际采用：
  - **`codebase-design`**：用于评估模块深度（Depth）、单一深接口（`AssistantPort` Seam / Adapter）与消除浅层散落正则分支；
  - **`tdd`**：用于先独立封存业务不变量与协议先验（3 份 `chmod 444` 测前封存 JSON + SHA-256），再于保全基准 `d7b1c1d8` 实跑可执行红灯基线。
  - 未动生产/审计代码，故未调用 `diagnosing-bugs` 或 `code-review`。

---

## 1. 本机已安装 Agent CLI 离线实证（严格区分本机入口、本地推理与开发工具）

> 全部探测均附加 `NO_UPDATE_NOTIFIER=1 DISABLE_AUTOUPDATER=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`，仅执行路径发现、`file`、`--version` 与离线 `--help`；**零登录、零读取密钥/个人配置/会话、零推理、零联网、零付费、零起服**。完整结构化记录见 `cli-offline-help-evidence.json`。

### 1.1 四款本机已装、产品可调用的 Agent CLI（官方 `--version` / `--help` 均 exit `0`）

| CLI | 实际二进制与类型 | 实测版本命令与退出码 | 官方 `--help` 实证可复用接口 | 原生限制与安全缺口 | 推理去向（本机入口≠本地推理） |
| --- | --- | --- | --- | --- | --- |
| **`claude`** | `$HOME/.local/bin/claude` → `~/.local/share/claude/versions/2.1.319`（Mach-O arm64） | `claude --version` → `2.1.319 (Claude Code)`（exit `0`） | 非交互 `-p/--print`；`--input-format text\|stream-json`；`--output-format text\|json\|stream-json`；**`--json-schema`**；**最强隔离组合**：`--tools ""`（全禁内置工具）、`--restricted`、`--safe-mode`、`--strict-mcp-config`、`--disable-slash-commands`、`--no-chrome`、`--permission-prompts none`、`--no-session-persistence`、`--max-budget-usd`；`claude mcp serve` | `--bare` 跳过 keychain/OAuth（仅限 API Key/`apiKeyHelper`），订阅态需用 `--safe-mode --restricted --tools ""`；无原生 BotCamp `requestKey` 幂等 `lookup(callId)` | **纯云端**（Anthropic API / Bedrock / Vertex / Foundry） |
| **`codex`** | `$HOME/.local/bin/codex` → `local-tools/packages/standalone/releases/0.174.0-aarch64-apple-darwin/bin/codex`（Mach-O arm64） | `codex --version` → `codex-cli 0.174.0`（exit `0`） | 非交互 `codex exec`（stdin/`-`）；**`--output-schema <FILE>`**；`--json`（JSONL）；`-o/--output-last-message`；`-s read-only`；`-C <emptyDir>`；`--skip-git-repo-check`；`--ephemeral`；`--ignore-user-config`；`--ignore-rules`；`exec resume/fork`；`app-server --stdio`（`[experimental]`） | `exec --help` **无 `--tools ""` 全禁工具开关**（须实测确认 `-s read-only` 与配置覆盖是否完全禁工具）；`app-server` 标明 `[experimental]`；无原生 `requestKey` 幂等 `lookup` | **默认云端**（OpenAI/ChatGPT）；虽声明 `--oss --local-provider lmstudio\|ollama`，但**本机无 `ollama` / `lms`** |
| **`agy`** | `$HOME/.local/bin/agy`（Mach-O arm64，300 MB） | `agy --version` → `1.6.1`（exit `0`） | `-p/--print`；`--output-format text\|json\|stream-json`；**`--json-schema`**；`--print-timeout`；`--mode plan`；`--sandbox`；`--disable-slash-commands`；`--no-server`；`--settings`（单次不落盘）；`agy acp --stdio --process-per-session` | 顶层 `--help` **无 `--tools ""`**、**无 `--no-session-persistence`**；`acp --help` 明确默认云端端点 `https://daily-cloudcode-pa.googleapis.com` | **云端**（Google Antigravity）；Orca 开发会话 `gemini-4-neon effort=xhigh` 不证明产品 `agy -p` 可用 |
| **`gemini`** | `$HOMEBREW_PREFIX/bin/gemini` → `Cellar/gemini-cli/0.31.0/.../dist/index.js`（Node 脚本，Apache-2.0） | `gemini --version` → `0.31.0`（exit `0`） | `-p/--prompt`（拼接 stdin）；`-o json\|stream-json`（`README.md` L245–255 亦印证）；`-s/--sandbox`；`--approval-mode plan`；`--policy`；`--allowed-mcp-server-names`；`--experimental-acp` | 0.31.0 `--help` **无 `--json-schema`/`--output-schema`**、**无 `--tools ""`**、**无 `--no-session-persistence`** | **云端**（`@google/genai 1.41.0`） |

### 1.2 辅助、非产品工具与本地推理运行时核查

- **`cagent`**（`/usr/local/bin/cagent` → Docker `cli-plugins/docker-agent`，`cagent --version` exit `1`，`cagent version` → `v1.29.0` exit `0`）：通用容器/YAML Agent 运行器（支持 `run --exec --json --models-gateway --fake/--record`、`serve acp|mcp|a2a|api`），需自备 `agent.yaml` 与模型网关，非用户预绑助手。
- **`orca`**（`/Applications/Orca.app/Contents/Resources/bin/orca`，`1.4.316`，exit `0`）：**开发期 IDE/Bot 编排 CLI，严禁产品运行时调用或冒充产品接入证明**。
- **`cursor`**（`/Applications/Cursor.app/Contents/Resources/app/bin/cursor`，`3.11.19`，不在 `PATH`）：仅编辑器窗口/diff 启动器，无无头 Agent 接口。
- **`mcporter`**（`$HOMEBREW_PREFIX/bin/mcporter`，`0.7.3`）：MCP 客户端/生成工具，非大模型 Agent CLI。
- **本地推理运行时**：本机 **未安装 `ollama` 与 `lms`（LM Studio）**（`PATH`、`$HOMEBREW_PREFIX/bin`、`/usr/local/bin`、`$HOME/.lmstudio/bin` 均不存在）。**结论：本机 CLI 入口 ≠ 本地推理**；默认调用四款主 CLI 均会将传入上下文发往云端服务商，产品必须做显式数据去向与费用授权，并严格最小化传入字段。
- **明确标记为「未测」的运行时边界**：登录态/凭据有效性、真实推理语义质量、真实耗时与限流、错误退出码细分、实际扣费/额度、以及 `--tools ""` / `--sandbox read-only` 在真实运行时的防副作用实效，本次均严格未触发。

---

## 2. 项目源码盘点：应立即停用/移除的 B00–B04.3 重复语义实现 vs 保留的确定性保护

### 2.1 应移除的重复语义/规则引擎（精确位置）

| 切片 | 文件与行号 | 重复能力说明 | 替代路径 |
| --- | --- | --- | --- |
| **B01** | `src/service.ts:138-141` | `task.submit` 用首行截断 48 字拟题 + `1. / 2.` 按行编号冒充 `本地规则整理` | `action: "save"`（显式 `title` + `text` 逐字保存，零助手调用）；`action: "organize"` 走获准本地 CLI 返回 `{title, body}` |
| **B02** | `web/EditDialog.tsx:25-33` | 前端正则猜 `补一句/加一句/追加`、`fromVersion`、`把结尾` | 显式操作入口 + 自由文本交获准助手 |
| **B03** | `src/revision.ts:160-170, 384, 396, 488` | 7 条硬编码 `spokenRules` / `colloquial()` 正则表冒充 `engine: "builtin"` 口语改写 | 移除 `builtin` 词典回退；`mode: "rewrite"` 仅走获准助手（`engine: "model"`），未授权/断开则显式报错并保留输入 |
| **B04.1** | `packages/contracts/draft.ts:36-52`、`src/delivery.ts:21-35, 45-56`、`web/DraftActions.tsx:53, 79, 85` | `finalNumber()` / `isShortening()` 正则 + `shorten()` 机械删除末句/末行冒充缩写 | 显式定稿选择；`task.shorten` 交获准助手 `{operation:"shorten", body:base.body, instruction}` → `{body}` |
| **B04.2** | `packages/contracts/draft.ts:3-34`、`src/continuation.ts:30-36`、`web/EditDialog.tsx:31-33, 124, 222` | `newEnding()` / `endingRange()` / `fromVersion()` / `replaceEnding()` 中文句式正则 | `task.continue` 交获准助手 `{operation:"continue", body:base.body, instruction}` → `{body}` |
| **B04.3 产品** | `packages/contracts/edit.ts`（157 行）、`packages/contracts/review.ts`（266 行）、`packages/contracts/quotation.ts`（26 行）、`src/review.ts:60, 113-138`、`web/SelectionReply.tsx:21, 364, 367, 468` | 整套中文意图/撤回/控件/问号/谓词/否定正则状态机 + `conclude()` 固定前缀资料判定 + 浏览器端正则预拦截 | 移除全部正则意图/语义判定；`task.review` 异步化走获准助手（`method: "用户授权助手"`，校验 `citations` 索引边界）；字面替换走 `mode: "replace", literal: true` 逐字原样保存 |
| **B04.3 独立审计** | `tests/b043-audit-semantics.ts`（1,032 行）、`tests/b043-audit-semantics.test.ts`（2,370 行）、`tests/b043-audit.ts:10, 41-50, 135-137, 396, 1378` | 1,032 行独立中文 NLP 状态机 `evaluateReview()` + 重复 `builtinColloquial()` 规则表 | 停用并移除独立语义重算；审计改为按 `agent_history`、`agent_calls`、`agent_consent`、`agent_grants`、22/25 字段 `success.jsonl` 及 `context_digest` / `output_digest` / `citations` 做确定性事实核账 |

### 2.2 必须完整保留的确定性产品能力（`codebase-design` 深模块边界）

- **单点深接口（Seam）**：在 `src/server.ts` 正式入口经 `BC_AGENT_CLAUDE` 注入单一 `AssistantPort` 适配器（清空宿主环境、绝对路径执行、`--print --output-format json --json-schema --tools "" --no-session-persistence`），同时服务 `task.review` 与 `task.revise` / `submit(organize)` / `shorten` / `continue` / `ask`；外部 I/O 严格位于 SQLite `BEGIN IMMEDIATE` 事务之外。
- **确定性守门**：身份认证与委托权限（`src/delivery.ts`、`agent_consent`、`agent_grants`、新四类授权 `"v1:" + SHA256(JSON.stringify(["agent-network-v1", permission, oldRequestDigest]))` 防旧 `submit` 碰撞）、UTF-16 选区与 `bodyDigest` 锚点、两阶段预览/确认/撤回、幂等 `receipts` 与 `agent_calls`、WAL 与旧库历史回执（`agent_history`）不改旧账。

---

## 3. 原树红灯基线实证（保全基准 `d7b1c1d8`，真实 `node src/server.ts` 正式入口）

- **测前封存先验（均 `chmod 444`，零语义判题器）**：
  1. `sealed-protocol-invariants-and-expectations.json`（SHA-256 `4d9f4a3736edcb4ef1fe436315732a71e11bc0a99e6ba9856d28ea38f1c80214`）
  2. `sealed-claude-process-double-expectations.json`（SHA-256 `f0e97df7a34fb847f4405652738b5456a4843124564f49f0cd123c78b4974e13`）
  3. `sealed-schema9-success-journal-contract.json`（SHA-256 `cdd5655a9e98685471048ea6063352b81755ef948be3737ff62fd13ed27d7da9`）
- **实跑命令（零应用内导入，纯 `node src/setup.ts` + `node src/server.ts` + HTTP / `src/cli.ts` / stdio `src/mcp.ts`）**：
  ```sh
  source $BOTCAMP_ENV && cd ../../.. && \
  node .evidence/B043-cli-reuse-neon/run-red-baseline-old-tree.ts \
    --tree d7b1c1d8e6fa573ba08a1fa92315508338cd810d \
    --out .evidence/B043-cli-reuse-neon/red-baseline-old-tree.json
  ```
  退出码：**`RED_BASELINE_D7B1_EXIT=1`**（**7 / 7 项按预期全部红灯**，实证位于 `red-baseline-old-tree.json`）：
  - `RED-01`：`agent.info` / `agent.configure` 不存在（`400 invalid`），`src/server.ts` 仅传 `trace`；
  - `RED-02`：断开助手下 B01 `task.submit(action:'organize')` 仍运行规则拟题与 `1./2./3.` 编号（`method: "本地规则整理"`）；
  - `RED-03`：断开助手下 B03 `task.revise(mode:'rewrite')` 仍以 7 条 `spokenRules` 产出 `engine: "builtin"` 预览，而未列举口语表达 `"把这句说得更接地气、口语自然一点"` 返 `422 clarify`、未列举原句 `"本服务支持随时导出本地文稿。"` 返 `readonly 文字没有变化`；
  - `RED-04`：断开助手下 B04.1 `task.shorten` 仍删末行，B04.2 `task.continue` 仍走中文正则 `newEnding`；
  - `RED-05`：断开助手下 B04.3 `task.review` 在 HTTP / `src/cli.ts` / stdio `src/mcp.ts` 三端仍靠 `reviewIntent()+conclude()` 返回 `200 supported`（`method: "本地资料核对"`），而未列举自然问法 `"帮我看下这句说法跟手头记录对得上吗？"` 落为 `uncertain`；
  - `RED-06`：`literal: true` 逐字替换与 `action: "save"` 存稿均被拒（`400 invalid`）；
  - `RED-07`：库结构仍为 schema v8（无 `agent_calls`），`src/client.ts` 实核为 `AbortSignal.timeout(15000)`，`tests/b043-audit-semantics.ts` 仍保留 1,032 行独立语义重算。

---

## 4. 正式入口隔离协议替身与双候选黑盒就绪状态（等待主集成新树即跑）

- **最外层 Claude Code 隔离协议替身**：`.evidence/B043-cli-reuse-neon/fake-claude-cli.mjs`（`chmod 755`，绝对解释器 `#!$BOTCAMP_HOST/toolchain/node24/bin/node`，零联网、零真实账号、零私有目录读取；通过 `import.meta.url` 同目录 `control.json` / `process-ledger.jsonl` 支持**清空宿主环境 `env={}`**；**日志绝不写入敏感值**，仅记脱敏布尔泄漏探测、`envKeyCount`、固定键序 `contextDigest` / `outputDigest`、`citations` 与场景）。
- **独立双候选与 25 字段成功账验证入口**：`.evidence/B043-cli-reuse-neon/run-formal-entry-blackbox.ts`：
  - **替身空环境自检已通过**（`DOUBLE_SELF_CHECK_EXIT=0`，`double-self-check.json`）：以绝对解释器 shebang 在 `env={}`（macOS 仅余内核 `__CF_USER_TEXT_ENCODING`）下实跑 **16 / 16 场景**（6 类操作 `review`/`rewrite`/`organize`/`shorten`/`continue`/`ask`、候选 A/B、单份资料自相矛盾 `conflict:[0]`、去重保序 `[1,0,1]`、空引用/越界引用/破损 JSON/错误外壳/企图代确认/非零退出、以及客户端独立构建 25 字段 schema-9 `success.jsonl` 并核对 `contextDigest`/`outputDigest` 全等）。
  - **待主集成交付新树后的一键正式入口实跑命令**（涵盖 `BC_AGENT_CLAUDE`、`agent.info`、错误/过时 `agentId`、`agent.configure` 仅本人授权与停用、同一构建双合法候选三端逐字比对、`literal: true` 与 `action: "save"` 零调用、新旧 22/25 字段 `success.jsonl`、`ask` 只读零写与单库边界说明、真实跨 15 秒客户端超时 `17000ms` 零二次生成与等待期停用/撤权/取消丢弃迟到输出）：
    ```sh
    source $BOTCAMP_ENV && cd ../../.. && \
    node .evidence/B043-cli-reuse-neon/run-formal-entry-blackbox.ts \
      --tree <INTEGRATED_TREE_SHA> \
      --out .evidence/B043-cli-reuse-neon/formal-entry-results.json \
      --journal-out .evidence/B043-cli-reuse-neon/review-success-journal.jsonl
    ```
- **三层严格分列口径**：① 正式产品入口可达（`pnpm start` + `BC_AGENT_CLAUDE` + `agent.info`/`agent.configure`）；② 最外层禁网进程协议模拟（`fake-claude-cli.mjs`）；③ 真实获准推理与语义效果（**本次未授权、未执行，模拟结果绝不代签真实效果**）。
- **清理与停写确认**：本次仅写入 `.evidence/B043-cli-reuse-neon/`（清单见 `cli-reuse-neon-hashes.sha256`），未改动任何产品源码、审计文件、暂存区或既有证据；全部自有临时目录与子进程已释放。
