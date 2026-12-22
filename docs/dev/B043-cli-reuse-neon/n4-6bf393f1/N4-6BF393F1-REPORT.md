# B04.3 N4 (`6bf393f1`) 正式入口定向复验与生效施工清单（X16–X18 及关联项）证据报告

- **受测树**：`6bf393f19312e242df363519df452a4b87b24fe8`（与 `.evidence/B043-agent-network-f4e0c81e/n4/tree` 一致；相对 N3 `1394f05d` 精确变更 **31 项**与 `n4/delta-files` 零差异，相对保全基准 `d7b1c1d8` 精确 **111 项**与 `n4/files` 零差异；核心审计三文件 `tests/b043-audit.ts`、`tests/b043-audit-semantics.ts`、`tests/b043-audit-semantics.test.ts` 与 `d7b1c1d8` 零差异，未合入新版审计，非冻结树）。
- **本会话可核模型档位**：`Configured model=gemini-4-neon effort=xhigh`（本轮派工前导明示；仅为开发侧会话配置，绝不作为产品侧 Agent CLI 推理或认证证明）。
- **治理与施工约定核对（只读未改，单列）**：
  - `AGENTS.md`：`5bdd5c006582878ed9ef2d29872d447f7c427840d1d49a791749da7fa259f44d`
  - `team/Dev.md`：`031106185d0791e3d0bc41c01d62c7f1871ef600d210a0ac37b3d06a2874c8b2`
  - `team/当前任务.md`：`5c0ab10a5a7608e60579bf889cee11bd34ee3c0cb5ced277bbb4e4a8812e3a25`（已核对现卡查重记录，无新重叠）
  - `B04.3-Agent-Network-移除重复能力.md`：`3eda83d46ee4719af19009953e6c58dd7a8b837f50304c5e797081c2bea5a48a`
  - `BotCamp-施工与技能约定.md`：派工援引 `796bc0e4c703cf2b07f128b8b374262ac55f823b0eee6ae28a9241ec9b2a77b0`，磁盘现行实测 `83a80fb4e7c9466eaf2eead67edd09891d0f234607d3a7747c61450b0e4a2f04`（Lead 新增数据库范围与生效清单链接，两值并列如实记录）
  - `全切片去重-校验值.txt`：`a39ba537c720c35ec7a1f6895e235e1fd7978151c76335b0f3405bb18a3d394d`（精确匹配，其内 9 件文件 `shasum -a 256 -c` 全部 `OK`）。
- **使用技能与实证**：已读 `~/.agents/skills/tdd/SKILL.md` 并按红绿封存原则先锁定 `pre-test-n4-seal.sha256`（`73100975...`）后实跑；未改产品代码，未调用 `diagnosing-bugs`/`code-review`。
- **严格边界**：全部测试使用真实 `pnpm site:init` + `pnpm start`、真实 `src/cli.ts`、真实 stdio `src/mcp.ts`、无密钥哨兵与禁网最外层协议替身，**零真实助手、零真实认证/订阅/Keychain/私人配置读取、零网络、零费用**。

## 1. N4 可复跑命令与结果总览

| 套件 | 可复跑命令 | 退出码 | 结果摘要 | 产物 |
|---|---|---|---|---|
| 无改 N3 套件原样复跑（含原失败项 `N3-06`） | `node .evidence/B043-cli-reuse-neon/n3-1394f05d/run-n3-1394f05d-blackbox.ts --tree 6bf393f19312e242df363519df452a4b87b24fe8 --out .evidence/B043-cli-reuse-neon/n4-6bf393f1/n3-repro-on-n4-results.json` | **`0`** | **6/6 产品检查组全部 PASS**（原 N3 唯一失败 `N3-06` `[1,0,1]` 由 N3 的 `422 clarify` 红转为 N4 的 `200 [1,0]` 绿）；`N3-07` 随树未补丁旧审计退出 `1` 单列 | `n3-repro-on-n4-results.json` |
| N4 定向套件（去重、全负例、三端冷热重放、三故障副本、运行中热替换） | `node .evidence/B043-cli-reuse-neon/n4-6bf393f1/run-n4-6bf393f1-targeted.ts --tree 6bf393f19312e242df363519df452a4b87b24fe8 --out .evidence/B043-cli-reuse-neon/n4-6bf393f1/n4-6bf393f1-targeted-results.json --journal-out .evidence/B043-cli-reuse-neon/n4-6bf393f1/review-success-25fields-n4.jsonl` | **`0`** | **5/5 全部 PASS**；5 条 25 字段成功账全对齐，哨兵执行 `0` 次 | `n4-6bf393f1-targeted-results.json`、`review-success-25fields-n4.jsonl` |

## 2. N4 定向实测明细（`n4-6bf393f1-targeted-results.json`）

1. **`N4-01` 引用校验与首次出现稳定去重（PASS）**：
   - 两份资料原输出 `[1,0,1]`：进程账独立保留原始 `[1,0,1]`；API、`agent_calls.citations`、`output_digest` 与 25 字段成功账统一为确定性 `[1,0]`（不排序），授权/资料/结论/答复正文不变。
   - 单份重复 `[0,0,0]` → `[0]`；8 份资料保序 `[7,2,0,5,3,1,6,4]` 原序保持；8 份资料 8 元重复 `[7,2,7,0,5,2,3,1]` → `[7,2,0,5,3,1]`；空资料 `unverified []` → `200 []`，空资料带 `[0]` 或强行 `supported []` → `422 clarify` 且 0 写入。
   - **原始数组上限观察**：探针 `rawLength=12`（12 项原始数组去重后 8 项）返 `422 clarify`，表明 N4 对助手原始 `citations` 数组本身执行 `maxItems: 8` 校验后再去重（不丢弃超长元素）。
2. **`N4-02` 严拒非法元素且不丢弃凑成功（PASS）**：2 份资料下 `[0,2]`、`[0,-1]`、`[0,1.5]`、`[0,"1"]`、`[0,null]`、`[0,true]`、`[5]` 全部返 `422 clarify`，`reviews/receipts/versions` 增量全为 `0`。
3. **`N4-03` 三端冷热重放统一（PASS）**：热重放（CLI/MCP）与冷重启后重放（HTTP/CLI/MCP）及 `review.read`（HTTP/CLI）全部返回 `citations=[1,0]` 与原 `reviewId`/`receiptId`，`spawnsHot=0`、`spawnsCold=0`、冷开增量 `0`。
4. **`N4-04` 三份隔离故障副本严格拒绝（PASS）**：在自有临时副本分别将已入库 `agent_calls.citations` 篡改为重复 `[1,0,1]`、错序 `[0,1]`、错值越界 `[0,9]`，实测活服务对三副本的 `review.read` 与同键 `task.review` 重放全部返 **`503 unavailable`**，`spawnsDelta=0`（零重发），`reviews/receipts/versions` 增量全 `0`（零交付），独立 25 字段核账器同样逐一拒绝（`duplicate_stored_citation` / `order_or_value_mismatch_vs_journal` / `oob_or_non_int_stored_citation`）。
5. **`N4-05` 实际运行中热替换合成 helper 与 CLI 文件（PASS）**：
   - 运行中原子替换 `BC_AGENT_CLAUDE_AUTH_HELPER`（不重启）：`agent.info` 立即 fail-closed 变为 `available=false, enabled=false`；未重同意的 `task.review`/`organize` 返 `disconnected` 且 `spawns=0`；旧 `agentId` 返 `disconnected`；确定性 `save`/`literal=true`/`review.read` 全可用；重启后 `agent.info` 现新 64 位 `agentId` 且仍 `enabled=false`、`spawns=0`；仅本人用新 `agentId` 重新同意后复核成功（`spawns=1`，入参仅含 1 份获准资料，未选私密资料零传入）。
   - 运行中原子替换 `BC_AGENT_CLAUDE`：完全复现同等 fail-closed → 重启未同意 0 调用 → 本人重同意后单次成功闭环；全程 `sentinelExecutionCount=0`。

## 3. 生效施工清单（`全切片去重-生效施工清单.md` L33–71）原编号证据映射（`msg-redacted`）

> 说明：仅映射本分工已测范围；**QA 独立裁决栏一律留空**；输出变化与业务权限不变严格分列；N3 与 N4 分列；合并树前未重跑项列明缺口。

| 原编号 | 入口与对应项 | N3 (`1394f05d`) 证据 | N4 (`6bf393f1`) 证据 | 输出变化 vs 权限不变 | 合并树前缺口 | QA 裁决 |
|---|---|---|---|---|---|---|
| **X01** · S02 | 原样保存与整理 | `n1-ef742eaf/n1-ef742eaf-results.json`（`N1-03`/`N1-11`）、`n3-1394f05d/n3-1394f05d-results.json`（`N3-06`） | `n4-6bf393f1/n3-repro-on-n4-results.json`（`N3-06`）、`n4-6bf393f1-targeted-results.json`（`N4-05` 断开期 `save`） | `save` 零调用严格保标题/正文；`organize` 走获准助手可出不同合法稿，权限边界不变 | 双候选不同 `organize` 标题/正文仅在 N1 跑过，待合并树同树复跑 | （留空） |
| **X03** · S03 | 选句问答和精改 | `n1-ef742eaf/n1-ef742eaf-results.json`（`N1-06`/`N1-11`）、`n3-1394f05d/n3-1394f05d-results.json`（`N3-02`/`N3-04`/`N3-06`） | `n4-6bf393f1/n3-repro-on-n4-results.json`（`N3-02`/`N3-04`/`N3-06`）、`n4-6bf393f1-targeted-results.json`（`N4-05` 逐字替换） | 改写支持未列词多候选（含前后空格换行 UTF-16 拼接）；`ask` 零写、`literal=true` 零调用原样保引文命令 | 独立 `ask` 只读零写仅在 N1 验证，待合并树同树复跑 | （留空） |
| **X06** · S15 | 缩短与个人定稿 | `n1-ef742eaf/direct-tools-and-bounds-results.json`（`DIR-03`/`04`）、`n2-bf58f8d3/n2-bf58f8d3-results.json`（`N2-06`/`08`）、`n3-1394f05d/n3-1394f05d-results.json`（`N3-03`） | `n4-6bf393f1/n3-repro-on-n4-results.json`（`N3-03`） | 非前缀缩短双候选逐字落地且 `output_digest` 对齐；精确已有版定稿不加批、无 `confirmed=true` 或无权均被拦 | 定稿最后写入点到期边界归 N5 (`6098aaee`) 补核；`task.download` 字节核对仅在 N1 跑过，待合并树复跑 | （留空） |
| **X07** · S15 | 缩短审计形态假设 | `n1-ef742eaf/direct-tools-and-bounds-results.json`（`DIR-04`）、`n2-bf58f8d3/n2-bf58f8d3-results.json`（`N2-08`）、`n3-1394f05d/n3-1394f05d-results.json`（`N3-03`） | `n4-6bf393f1/n3-repro-on-n4-results.json`（`N3-03` 非前缀缩短通过） | 换开头与重组全文的两种非前缀缩稿均按进程见证逐字交付 | N4 含 `tests/b041-audit.ts` 改动，未跑新版独立审计器，待合并树核账 | （留空） |
| **X08** · S16 | 选底稿续写和比较 | `n1-ef742eaf/n1-ef742eaf-results.json`（`N1-11` 非头版 V1）、`n3-1394f05d/n3-1394f05d-results.json`（`N3-03` 非头版 V1 续改） | `n4-6bf393f1/n3-repro-on-n4-results.json`（`N3-03`） | 助手基于非头版 `V1` 生成新续写候选；父版与底稿字节不漂移、双侧鉴权不变 | 续改最后写入点到期边界归 N5 (`6098aaee`) 补核；`task.compare` 仅在 N1 跑过，待合并树复跑 | （留空） |
| **X09** · S17 | 只复核与引用去重 | `n3-1394f05d/n3-1394f05d-results.json`（`N3-06` 重复引用 `[1,0,1]` 仍返 `422 clarify` 红） | `n4-6bf393f1/n3-repro-on-n4-results.json`（`N3-06` 转绿）、`n4-6bf393f1-targeted-results.json`（`N4-01..04` 全绿） | 同一输入双候选产出不同依据与不同合法引用序（`[0]` vs `[1,0]`）；重复下标稳定保序去重且零改稿、零扩权、严拒越界/非整数 | 整稿复核与 `{clarify:true}` 仅在 N1 验证，待合并树复跑 | （留空） |
| **X10** · S17 | 复核审计去语义规则 | `n3-1394f05d/n3-1394f05d-results.json`（`N3-07` 旧审计退出 `1`） | `n4-6bf393f1/n3-repro-on-n4-results.json`（`N3-07` 旧审计退出 `1`）；`n4-6bf393f1-targeted-results.json`（`N4-01`/`N4-04` 25 字段客户端账本与三故障副本全拒） | 两合法输出各自对齐独立 25 字段见证，篡改重复/错序/越界必拒 | 随树 `tests/b043-audit.ts` 三文件仍为 `d7b1c1d8` 原件未合新版，待合并树验证 | （留空） |
| **X16** · S02/14/15/16 | 自由表达提议与手选 | `n3-1394f05d/n3-1394f05d-results.json`（`N3-01` PASS） | `n4-6bf393f1/n3-repro-on-n4-results.json`（`N3-01` PASS） | 双候选提议不同目标/动作（HTTP 候选 A vs MCP 候选 B）；进程仅见 `{title,latest}`（零正文零 UUID）、零写入、越权 `403`/旧版 `409`/超 8 项 `400`/越界 `422`，手选 `task.choose` 0 调用，选后 `task.read` 复读 | 双屏界面交互由主集成负责，未测真实模型提议质量 | （留空） |
| **X17** · S01–03/14–19 | 双向接入与身份 | `n2-bf58f8d3/n2-bf58f8d3-results.json`（`N2-01..05`）、`n3-1394f05d/n3-1394f05d-results.json`（`N3-06`） | `n4-6bf393f1/n3-repro-on-n4-results.json`（`N3-06`）、`n4-6bf393f1-targeted-results.json`（`N4-05` 运行中热替换 helper & CLI） | 站内助手开关与业务授权完全分离；无站点助手直接 CLI/MCP 零出站（`agent_calls=0`）；热替换即刻 fail-closed、重启仍未同意 0 调用、哨兵 0 执行 | 真实 Claude Code `2.1.319` 运行时参数兼容（`--bare --safe-mode --restricted --settings apiKeyHelper`）及真实认证未测 | （留空） |
| **X18** · S03/15/16 | 三类生成后本人批准 | `n2-bf58f8d3`（`N2-07` 历史红）、`n3-1394f05d/n3-1394f05d-results.json`（`N3-02..05` 全绿） | `n4-6bf393f1/n3-repro-on-n4-results.json`（`N3-02..05` 全绿） | 本人经 `grant.preview` 逐字核对改动并用最终 18 项 `candidateDigest` 批准；受托零正文泄漏、仅凭号 `pending`、拒批/错摘要/串号/撤权/头版变/换 helper/冒用全拒、三端并发 `versions=1 spawns=1`、本人及精确 `literal=true` 不入 `agent_approvals` | 最后写入点到期竞争在 N4 有缺陷，由 N5 (`6098aaee`) 补核；双进程 16 路争用与双屏界面待合并树/主集成覆盖 | （留空） |
| **X20** · S01–03/14–17 | 共享边界、超时与直接工具 | `n1-ef742eaf/direct-tools-and-bounds-results.json`（`DIR-01`/`02`）、`n2-bf58f8d3`（`N2-05`/`09`）、`n3-1394f05d`（`N3-05`/`06`） | `n4-6bf393f1/n3-repro-on-n4-results.json`（`N3-05`/`06`）、`n4-6bf393f1-targeted-results.json`（`N4-03`/`05`） | 三端同键只交付一次、未改 `src/client.ts` 实跨 15 秒超时恢复零重发（`spawns=1`）、撤权迟到零写入、冷开重放 0 增写、无站点助手直接工具与确定性操作全程可用 | 真实千并发压测与冻结版 WAL 迁移留 QA 独立执行 | （留空） |

## 4. 未测边界声明
- 本报告不涵盖真实 Claude Code 推理、真实 `apiKeyHelper` 执行、真实 OAuth/Keychain/个人订阅额度、新版独立审计（尚未合入 N4）或正式并发压测。
