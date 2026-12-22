# B04.3 N7 (`7e60c37e`) 合并独立核账全套正式入口黑盒与取代红基线报告

- **受测树**：`7e60c37e7c19753b7ed354588b025093bb275d48`（父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`；与 `.evidence/B043-agent-network-f4e0c81e/n7/tree` 一致；Git 对象类型 `tree`，137 项全 `100644`，`from-parent` 115 项与 `git diff-tree 4a2460d3 7e60c37e` 零差异；相对 N6 改 7 文件，已**彻底删除 `tests/b043-audit-semantics.ts`** 旧语义判题器，合入新版 `tests/b043-audit.ts`，非冻结树）。
- **本会话可核模型档位**：`Configured model=gemini-4-neon effort=xhigh`（本轮派工前导明示；仅为开发侧会话配置，绝不作为产品侧 Agent CLI 推理或认证证明）。
- **治理与施工清单核对（只读未改，单列）**：
  - `AGENTS.md`：`5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d`
  - `team/Dev.md`：`031106185d0791e3d0bc41c01d62c7f1871ef600d210a0ac37b3d06a2874c8b2`
  - `team/当前任务.md`：`5c0ab10a5a7608e60579bf889cee11bd34ee3c0cb5ced277bbb4e4a8812e3a25`（已核现卡查重记录）
  - `BotCamp-施工与技能约定.md`：`83a80fb4e7c9466eaf2eead67edd09891d0f234607d3a7747c61450b0e4a2f04`
  - `B04.3-Agent-Network-移除重复能力.md`：`3eda83d46ee4719af19009953e6c58dd7a8b837f50304c5e797081c2bea5a48a`
  - `全切片去重-校验值.txt`：`a39ba537c720c35ec7a1f6895e235e1fd7978151c76335b0f3405bb18a3d394d`（其内 9 件文件 `shasum -a 256 -c` 全 `OK`）。
  - 共享技能 `~/.agents/skills/{tdd,diagnosing-bugs,code-review}/SKILL.md` 可读；本轮实际使用 `tdd`（先锁定 `pre-test-n7-seal.sha256` `d24c314d...` 与 `pre-test-supersede-seal.sha256` `0912b7ca...` 后实跑）与根因定位排查 N7 核账 `line 1302` 真实偏差，未改产品代码。
- **严格边界**：全部套件干净导出 `7e60c37e`，不叠补丁，走真实 `pnpm site:init` + `pnpm start`、真实 `src/cli.ts`、真实 stdio `src/mcp.ts`、未改 `src/client.ts`（15 秒超时）、无密钥哨兵与禁网最外层协议替身；**零真实助手、零真实认证/Keychain/私人配置读取、零网络、零费用、不代行 QA 或正式压测**。旧规则与行号敏感历史脚本单列不适用于新版，禁用旧语义判题。

## 1. 立即提报的 N7 真实产品/核账偏差（最小复现）

### 偏差 1（阻断级 · `N7-AUD-05` / `N3-07`）：挂起 `rewrite` 预览在停用或更换助手后导致随树 `tests/b043-audit.ts` 报 `line 1302 (audit_conflict)`
- **最小复现路径**（已固化于 `run-n7-merged-audit-e2e.ts` `N7-AUD-05`）：
  1. 干净 N7 站点 `pnpm start`，本人启用助手并创建一条合法待确认的 `task.revise(mode='rewrite', phase='preview')`；
  2. 本人调用 `agent.configure({ enabled: false })`（或更换 `BC_AGENT_CLAUDE_AUTH_HELPER` / `BC_AGENT_CLAUDE` 重启并重授权，均走同一作废路径）；
  3. 停服后运行 `node tests/b043-audit.ts <site.sqlite>`。
- **实测数据库状态与报错**：
  - SQLite 实测行：`revision_previews.mode='rewrite'`、`length(value_digest)=64`（非 NULL）、`expires=1797921373433`（> 0），而关联 `revision_jobs.state='failed'`、`agent_calls.state='cancelled'`。
  - `tests/b043-audit.ts` 退出码 **`1`**，stderr：`B04.3 audit failed at line 1302 (audit_conflict)`（第 1302 行断言 `if (row.mode === 'rewrite') assert.ok(job && job.state === 'ready', 'pending rewrite preview requires ready job')`）。
- **根因**：`agent.configure` 取消未决 `agent_calls` 并将 `revision_jobs.state` 置为 `'failed'` 时，未同步将 `revision_previews` 置为终止态（如清空 `value_digest` 或标为取消/失效），导致正常停用/换助手后的干净站点被随树核账器判为 `audit_conflict`。

### 偏差 2（文档/时序观察 · `N7-AUD-02`）：`pnpm site:init` 后首次 `pnpm start` 前直跑 `b043-audit.ts` 退出 `1`
- `pnpm site:init` 仅建 `identities`/`site` 两表（`user_version=1`），首次 `pnpm start` 才建 schema 9 全表；在首次启动前直接执行 `node tests/b043-audit.ts <site.sqlite>` 会因缺 `tasks` 表在 `line 2271` 报 `audit_conflict`（按 `README.md:102` 先准备身份/许可并停服后取 `before.json` 则退出 `0`）。

## 2. N7 五组可复跑命令与结果总览

| 套件 | 可复跑命令 | 退出码 | 结果摘要 | 产物 |
|---|---|---|---|---|
| **N7-S1** · 无改 N3 套件原样复跑 | `node .evidence/B043-cli-reuse-neon/n3-1394f05d/run-n3-1394f05d-blackbox.ts --tree 7e60c37e7c19753b7ed354588b025093bb275d48 --out .evidence/B043-cli-reuse-neon/n7-7e60c37e/n3-suite-on-n7-results.json` | **`0`** | **6/6 产品组 PASS**（`task.choose`、三类 18 项批准与全负例、三端同键并发 `versions=1 spawns=1`、实跨 `15,091 ms` 超时恢复与冷开、17 秒撤权零写、N2 认证回归、无助手 CLI/MCP、`[1,0,1]→[1,0]`）；`N3-07` 触发上述真实 `line 1302` 偏差 | `n3-suite-on-n7-results.json` |
| **N7-S2** · 无改 N4 定向套件复跑 | `node .evidence/B043-cli-reuse-neon/n4-6bf393f1/run-n4-6bf393f1-targeted.ts --tree 7e60c37e7c19753b7ed354588b025093bb275d48 --out .evidence/B043-cli-reuse-neon/n7-7e60c37e/n4-suite-on-n7-results.json --journal-out .evidence/B043-cli-reuse-neon/n7-7e60c37e/review-success-25fields-n4-on-n7.jsonl` | **`0`** | **5/5 PASS**（去重/单份/8项上限/空资料、7 类非法引用严拒、三端冷热重放、3 份故障副本全返 `503` 零重发零交付、运行中热更 helper/CLI fail-closed→重启→重同意且哨兵 `0` 执行） | `n4-suite-on-n7-results.json`、`review-success-25fields-n4-on-n7.jsonl` |
| **N7-S3** · N5 两层到期边界复跑 | `node .evidence/B043-cli-reuse-neon/n7-7e60c37e/run-n7-expiry-two-layer.ts` | **`0`** | **层 A（SQLite 合成时钟触发器）25/25 PASS（退出 `0`）** + **层 B（正式 `pnpm start` 真实墙钟等待 `1,452–2,685 ms`）4/4 PASS**（含冷开零迟到与停服随树 `b043-audit.ts` 退出 `0`，哨兵 `0` 执行） | `n7-expiry-two-layer-results.json` |
| **N7-S4** · N7 随树核账端到端与 6 故障副本 | `node .evidence/B043-cli-reuse-neon/n7-7e60c37e/run-n7-merged-audit-e2e.ts` | **`1`** | **4/5 PASS，1 真实偏差**：`N7-AUD-01`（X01–X20 同树补齐+已删 `b043-audit-semantics.ts`）PASS；`N7-AUD-02`（随树 `b043-audit.ts` 基线 `0` + 6 行独立客户端账本复核 **`0`**，原库 SHA-256 只读未变）PASS；`N7-AUD-03`（6 份篡改账本/SQLite 故障副本分别在行 `2847`/`2876`/`2871`/`119`/`253`/`117` 全拒）PASS；`N7-AUD-04`（随树 `b043-audit-semantics.test.ts` **17/17 PASS**）PASS；`N7-AUD-05` 实证上述 **`line 1302` 真实偏差** | `n7-merged-audit-e2e-results.json`、`n7-client-success-journal.jsonl` |
| **N7-S5** · 整稿与 S03 选区预览取代红基线 | `node .evidence/B043-cli-reuse-neon/n7-7e60c37e/run-n7-whole-preview-supersede.ts --tree 7e60c37e7c19753b7ed354588b025093bb275d48 --out .evidence/B043-cli-reuse-neon/n7-7e60c37e/n7-whole-preview-supersede-red.json` | **`1`** | **原树红基线（5/8 PASS，3/8 红）**：`SUP-01`（`shorten` B 在途失败时 A 仍 `200` 确认）、`SUP-02`（`continue` B 在途取消时 A 仍 `200` 确认）、`SUP-06`（S03 `rewrite` B 在途失败/受理后 `{clarify:true}`/畸形输出后 A 均仍 `200` 确认）如实留红；`SUP-03/04/05/07/08`（并发/未受理负例/跨操作独立/受理前拒绝与只读不取代/逆序）全 PASS | `n7-whole-preview-supersede-red.json` |

## 3. X01–X20 与 Y01 对照映射（N7 同树，QA 裁决栏留空）

| 编号 | 本组 N7 实测证据路径与状态 | 业务增量 / 进程与权限见证 | 剩余缺口 | QA 裁决 |
|---|---|---|---|---|
| **X01** | `n7-merged-audit-e2e-results.json`（`N7-AUD-01` 双候选 `organize` 异题异文 + `save`）、`n4-suite-on-n7-results.json`（`N4-05` 断开期 `save`） | `save` 零调用；双 `organize` 标题 `["离线方案（候选A）","离线架构说明（候选B）"]` 权限不变 | 无（本组范围） | （留空） |
| **X02** | `n3-suite-on-n7-results.json`（`N3-01` 同名/手选 `task.choose` 零调用） | 手工选择 0 进程调用，缺 `taskId` 零写入 | 资料仅归档与纠错不迁权由主集成单测覆盖 | （留空） |
| **X03** | `n7-merged-audit-e2e-results.json`（`N7-AUD-01` `ask` 只读、`literal=true` 10 元组摘要）、`n3-suite-on-n7-results.json`（`N3-02`/`04`/`06`）、`n7-whole-preview-supersede-red.json`（`SUP-06..08`） | `ask` 零写入；`literal=true` 零调用保空格换行引文；**S03 受理即取代（`SUP-06`）在 N7 尚红**，待修复树复验 | S03 `msg-redacted` 修复树待同步复验；挂起 `rewrite` 停用触发 `line 1302` 偏差 | （留空） |
| **X04–X05** | `n7-merged-audit-e2e-results.json`（`N7-AUD-04` 随树 `b043-audit-semantics.test.ts` 17/17 PASS；已删 `b043-audit-semantics.ts`） | 未见旧词典复算；旧 4/5 迁移与 `--legacy-witness` 未在本组单独造库 | 旧 schema 4/5 迁移升级测试由主集成负责 | （留空） |
| **X06–X07** | `n3-suite-on-n7-results.json`（`N3-03` 非前缀 `shorten`）、`n7-merged-audit-e2e-results.json`（`N7-AUD-01` `task.download` 字节精确一致）、`n7-expiry-two-layer-results.json`（层 A/B 定稿与缩短到期）、`n7-whole-preview-supersede-red.json`（`SUP-01`/`03`/`04`/`05`） | 非前缀缩稿逐字交付；下载字节一致；到期零落库；**整稿 `shorten` 受理即取代（`SUP-01`）在 N7 尚红** | `SUP-01` 待修复树复验；`tests/b041-audit.ts` 未单跑 | （留空） |
| **X08** | `n3-suite-on-n7-results.json`（`N3-03` 非头版 V1 `continue`）、`n7-merged-audit-e2e-results.json`（`N7-AUD-01` `task.compare`）、`n7-expiry-two-layer-results.json`（层 A/B 续改到期）、`n7-whole-preview-supersede-red.json`（`SUP-02`/`05`） | 非头版 V1 续改 `base!=expected`；`compare` 可还原；到期零落库；**`continue` 受理即取代（`SUP-02`）在 N7 尚红** | `SUP-02` 待修复树复验 | （留空） |
| **X09–X10** | `n4-suite-on-n7-results.json`（`N4-01..04`）、`n7-merged-audit-e2e-results.json`（`N7-AUD-01..04`） | 选句+整稿+`clarify:true`+受托复核+撤权+`[1,0,1]→[1,0]` 去重+7 类非法引用严拒+25 字段独立客户端账本经随树 `b043-audit.ts` 退出 `0`，6 份篡改故障副本全部拒绝 | 无（本组范围） | （留空） |
| **X11–X12** | `n7-merged-audit-e2e-results.json`（`N7-AUD-02`/`03`/`05`） | schema 9 `agent_calls`/`agent_approvals` 与业务表按 `before.json` + `success.jsonl` 精确核对（含 `grantIdHash` 与 `literal` 位） | **`N7-AUD-05` `line 1302` 真实偏差**待修；`--legacy-journal` 未单测 | （留空） |
| **X13–X15** | `n7-merged-audit-e2e-results.json`（`N7-AUD-02` 按 `README.md` L100–114 命令实跑退出 `0`） | 现行说明命令实测通过（记录首次 `pnpm start` 前直跑 `line 2271` 时序说明） | 全仓旧单测与浏览器断言归主集成 | （留空） |
| **X16** | `n3-suite-on-n7-results.json`（`N3-01` PASS） | `task.choose` HTTP/MCP 双合法输出、CLI 重放 0 新进程、入参仅 `{title,latest}`（0 正文 0 UUID）、零写入、手选 0 调用、选后 `task.read` 复读 | 双屏 UI 归主集成；真实模型提议质量未测 | （留空） |
| **X17** | `n3-suite-on-n7-results.json`（`N3-06`）、`n4-suite-on-n7-results.json`（`N4-05` 运行中热更） | 双路径校验、无站点助手直连 CLI/MCP 零出站（`agent_calls=0`）、运行中热更 helper/CLI 即刻 fail-closed→重启未同意 0 调用→重同意单次成功、哨兵 `0` 执行 | 真实 Claude Code `2.1.319`（`--bare --safe-mode --restricted --settings apiKeyHelper`）运行时兼容与真实认证未测 | （留空） |
| **X18** | `n3-suite-on-n7-results.json`（`N3-02..05`）、`n7-merged-audit-e2e-results.json`（`N7-AUD-01`/`02`）、`n7-expiry-two-layer-results.json`（层 A/B） | 三类（`rewrite`/`shorten`/`continue`）两身份三端 18 项 `candidateDigest` 批准与全负例、三端并发 `versions=1 spawns=1`、到期回滚全部 PASS | `SUP-01/02/06` 受理即取代与 `line 1302` 偏差待修 | （留空） |
| **X19** | 本组聚焦新协议与合并核账，未单独构造旧 schema 4/5 未决迁移库 | 历史不适用旧脚本未混入 | 旧未决恢复由主集成单测与 QA 覆盖 | （留空） |
| **X20** | `n3-suite-on-n7-results.json`（`N3-05`/`06`）、`n4-suite-on-n7-results.json`（`N4-03`/`05`） | 三端同键一次交付、未改 `src/client.ts` 跨真实 `15,091 ms` 超时恢复零重发（`spawns=1`）、17 秒撤权零暗写、冷开重放零增写、断开保确定性操作 | 正式千并发压测与 WAL 恢复留 QA | （留空） |
| **Y01** | `n4-suite-on-n7-results.json`（`N4-01..05`）、`n7-expiry-two-layer-results.json`（层 A 25/25 + 层 B 4/4） | 注：9 份生效清单文件未含字面 `Y01` 编号，按“新发现另编唯一号”覆盖 N4 重复引用/热更与 N5 最后写入点到期整笔回滚（两层严格分列） | 新发现 **`N7-AUD-05` `line 1302`** 建议单列追踪并修后复验 | （留空） |

## 4. 未测边界与不适用旧脚本声明
- **不适用旧脚本单列**：早期按旧正则/词表、旧代码行号或旧 schema 7/8 编写的历史脚本（`.evidence/B043-expect-3ca4333a/` 内历史旧树脚本）已封存留档，不适用于 N7，本轮零调用旧语义判题。
- **未测项**：真实 Claude Code 推理与 `apiKeyHelper` 执行、真实 OAuth/Keychain/订阅额度、双屏 Chrome 界面（主集成负责）、旧 schema 4/5 迁移恢复，以及正式 1,000 并发 60 秒压测（QA 负责）。
