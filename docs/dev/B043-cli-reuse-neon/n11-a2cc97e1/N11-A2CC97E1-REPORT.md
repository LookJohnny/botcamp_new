# B04.3 N11 (`a2cc97e1c705ceaa53e07616de9fe12b57857201`) 正式入口同树全覆盖与合入独立核账复验报告

- **受测精确树**：`a2cc97e1c705ceaa53e07616de9fe12b57857201`（相对 N10 `3dc43aca05e6921d36173170df39539ccf644a0f` 仅更新合入 `51a2c123` 的 `tests/b043-audit.ts` 与 `tests/b043-audit-semantics.test.ts` 两件；相对 `d7b1c1d8` 与父版 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0` 清单全零差异；全树 `100644`，`N11_NON_100644=0`）
- **关联派单**：`task-redacted` / `ctx-redacted`；对应 `msg-redacted`（并汇总承接同卡 `msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`、`msg-redacted`）
- **治理与施工包核验**：`AGENTS.md`（`5bdd5c00...`）、`team/Dev.md`（`03110618...`）、`team/当前任务.md`（`5c0ab10a...`）、`BotCamp-施工与技能约定.md`（`83a80fb4...`）、`全切片去重-校验值.txt`（`a39ba537...` 及九件全 `OK`）；共享 `~/.agents/skills/{tdd,diagnosing-bugs}/SKILL.md` 可读并按需执行红绿先验与故障隔离对照；不涉及已停止的 N9 Spec 审查。
- **先验封存**：`.evidence/B043-cli-reuse-neon/n11-a2cc97e1/pre-test-n11-seal.sha256`（`2f42f7693655cefc9b5bfb3e8b27ddbd4ef1bbabcc25b43014c6b4512441da0c`，先于全部 N11 实跑锁定）
- **开发会话模型档位依据（仅开发会话配置，不作为产品 Agent 能力证明）**：`Configured model=gemini-4-neon effort=xhigh`（来源：派工会话注入参数）。
- **严格边界**：全部业务实跑均在干净导出的单一精确树 N11 上执行，不叠补丁、不沿用旧树结果；正式入口为 `pnpm site:init` + `pnpm start` 与 HTTP / `src/cli.ts` / stdio `src/mcp.ts` 三端，仅最外层用户助手进程边界使用禁网、无密钥、无私有目录的合成协议替身与零密钥哨兵（`sentinelExecutionCount=0`）；注入时钟（Layer A）与真实壁钟等待（Layer B）严格分列；不跑真实助手/认证/网络/Keychain/付费/正式压测，不改主仓、治理或前序 `n1..n10` 证据。

## 1. N11 单树六大套件可复跑命令与退出码

| 套件 | 可复跑命令 | 退出码 | 结果 | 随树合入 `tests/b043-audit.ts` |
| --- | --- | --- | --- | --- |
| **N11-S1（N3 全量三端 + 双候选 + 实超 15 秒 + 无站点助手直接工具）** | `node .evidence/B043-cli-reuse-neon/n3-1394f05d/run-n3-1394f05d-blackbox.ts --tree a2cc97e1c705ceaa53e07616de9fe12b57857201 --out .evidence/B043-cli-reuse-neon/n11-a2cc97e1/n11-s1-n3-suite-results.json` | `0` | **6/6 产品全 PASS** + `N3-07` 随树核账 PASS | **`exit 0`**（`stderr: ""`） |
| **N11-S2（N4 双候选复核 + 引用去重 + 25 项客户账 + 热替换）** | `node .evidence/B043-cli-reuse-neon/n4-6bf393f1/run-n4-6bf393f1-targeted.ts --tree a2cc97e1c705ceaa53e07616de9fe12b57857201 --out .evidence/B043-cli-reuse-neon/n11-a2cc97e1/n11-s2-n4-review-results.json --journal-out .evidence/B043-cli-reuse-neon/n11-a2cc97e1/n11-review-success-25fields.jsonl` | `0` | **5/5 PASS**（`[1,0,1]->[1,0]` 保序去重、非法引用全拒、三端热冷重放、篡改副库拒收、在线热替换） | 独立核账与 25 项客户账对齐 |
| **N11-S3（整稿与 S03 选区持久受理取代原样复跑）** | `node .evidence/B043-cli-reuse-neon/n7-7e60c37e/run-n7-whole-preview-supersede.ts --tree a2cc97e1c705ceaa53e07616de9fe12b57857201 --out .evidence/B043-cli-reuse-neon/n11-a2cc97e1/n11-s3-supersede-results.json` | `1`（旧 N7 脚本 2 处断言口径差，见 `N11-PUB-04` 线缆证实） | `SUP-01/02/04/05/07/08` PASS；`SUP-03`（并发先在途 `409 stale`）与 `SUP-06 caseC`（畸形 `200 unknown` 无 `previewId`、A `409 stale`）于 `N11-PUB-04` 实证全通过 | 见 `N11-PUB-04` **`exit 0`** |
| **N11-S4（Y01 四项受托写入点到期：Layer A 注入时钟 + Layer B 真实壁钟）** | `node .evidence/B043-cli-reuse-neon/n9-56f81e58/run-n9-y01-four-ops-expiry.ts --tree a2cc97e1c705ceaa53e07616de9fe12b57857201 --out .evidence/B043-cli-reuse-neon/n11-a2cc97e1/n11-s4-y01-four-ops-expiry-results.json` | `0` | **Layer A 6/6 PASS + Layer B 3/3 PASS = 9/9 PASS**（四项均 `403` + 八表零变；`organize spawns=1`，`note/append/move spawns=0`） | Layer B **`exit 0`** |
| **N11-S5（N11 合入独立核账全链路 + 6 篡改负例 + 语义核账测试 + 停用预览核账）** | `node .evidence/B043-cli-reuse-neon/n11-a2cc97e1/run-n11-merged-audit-e2e.ts` | `0` | **5/5 PASS**（`N11-AUD-01..05` 全通过；`tests/b043-audit-semantics.ts` 已删；`tests/b043-audit-semantics.test.ts` **19/19 PASS**；6 份篡改全拒于 `3226/3255/3250/119/264/117` 行；停用预览核账 `exit 0`） | 基线与对账 **`exit 0`**，原库只读零改动 |
| **N11-S6（`client grant must` 4/4 + 注销/在途注销 + 重同意明示 `409 stale` + 跨会话与 P1/P2）** | `node .evidence/B043-cli-reuse-neon/n11-a2cc97e1/run-n11-public-reconsent-and-client-grant.ts` | `0` | **5/5 PASS**（Layer A `client grant must` 4/4 `exit 0`；Layer B `N11-PUB-01..04` 全通过，`sentinelExecutionCount=0`） | 全 4 座站点 **`exit 0`** |

## 2. 按 X01–X20 与 Y01 对应项核验与增量清单（QA 栏留空）

| 清单编号 | 验证范围 | N11 (`a2cc97e1`) 实证摘要（客户端、进程、业务增量与核账） | 脱敏证据文件 | QA |
| --- | --- | --- | --- | --- |
| **X01** | 整理双候选 + 原样保存 + 受托整理到期 | 双候选标题/正文相异且受控；原样保存不启助手；受托整理在写入点/在途到期均 `403`、八表零变、如实计 `spawns=1`、`agent_calls completed=0` | `n11-s5-merged-audit-e2e-results.json`, `n11-s4-y01-four-ops-expiry-results.json`, `n11-s6-public-reconsent-client-grant-results.json` | |
| **X03** | 只读提问、逐字替换 `literal=true`、无站点助手直接工具 | 无站点助手配置下经 CLI/MCP 读、逐字预览、本人确认、冷开重放均 `spawns=0`；`ask` 只读零写入；`literal=true` 10 元组摘要过 N11 核账 | `n11-s1-n3-suite-results.json`, `n11-s5-merged-audit-e2e-results.json` | |
| **X06 / X08** | 续写/缩短/改稿持久受理取代、跨会话、跨端比较与下载、注销与重同意 | `SUP-01/02/04/05/07/08` + `N11-PUB-04`（并发先在途 `409 stale`、畸形 `200 unknown` 无 `previewId`、跨会话三操作互不取代）；注销后 `sessions.expires=0`、防重登 `403`、在途注销 `401` 零迟到写入、新会话三端重放已交付（`spawns=0`）；重同意后旧整理/缩短/续改/受托缩短/选稿均明示 `409 stale` 且 `spawns=0` | `n11-s3-supersede-results.json`, `n11-s6-public-reconsent-client-grant-results.json`, `n11-s5-merged-audit-e2e-results.json` | |
| **X07 / X17 / X20** | 出站双配置 (`BC_AGENT_CLAUDE` + `BC_AGENT_CLAUDE_AUTH_HELPER`)、无效 helper 拒绝、热替换、双方向与身份隔离 | 组可写与特殊字符 helper 拒绝；二进制/helper 轮换与在线热替换阻断未同意调用；零密钥哨兵全全程 `sentinelExecutionCount=0`；无站点助手直接工具与出站开关互不干扰 | `n11-s1-n3-suite-results.json`, `n11-s2-n4-review-results.json` | |
| **X09 / X10** | 复核双候选、引用去重与边界、25 项客户账与合入独立核账 | `[1,0,1]->[1,0]` 保序去重、非法引用全拒、`clarify:true` 零写入；整稿与受托复核及 `grant.revoke` 完整 6 行独立客户端账本过 N11 `tests/b043-audit.ts`（`exit 0`）；6 份篡改副本全拒于 `3226/3255/3250/119/264/117` 行；`tests/b043-audit-semantics.test.ts` 19/19 PASS | `n11-s2-n4-review-results.json`, `n11-review-success-25fields.jsonl`, `n11-s5-merged-audit-e2e-results.json`, `n11-client-success-journal.jsonl` | |
| **X16** | `task.choose` 自由表达、双候选、最小上下文、选后重读与重同意失效 | 双候选建议相异、最小上下文仅 `{operation,instruction,tasks:[{latest,title}]}` 无正文/UUID、越权/旧版/超 8 项均 `spawns=0`、非法输出 `422`、业务零写入；重同意后旧键返回 `409 stale`（`spawns=0`） | `n11-s1-n3-suite-results.json`, `n11-s6-public-reconsent-client-grant-results.json` | |
| **X18** | 三类受托候选本人 18 项摘要批准、跨端并发、实际超 15 秒超时与冷开 | `rewrite`/`shorten`/`continue` 预览不漏正文、待批 `pending`、离线 18 项摘要全一致、拒绝/错摘要/换头/撤权/换二进制全拦；三端同键并发写 1 版；真实超 15 秒超时（CLI `15086ms` `unavailable` -> HTTP `processing` -> MCP `preview` -> 冷开重放零增写零重发，全程 `1` 次进程）；17 秒复核中途撤权零写入 | `n11-s1-n3-suite-results.json`, `n11-s5-merged-audit-e2e-results.json` | |
| **Y01** | 新增缺陷回归汇总：停用/换助手遗留预览核账 + 四项写入点到期八表回滚 + 重同意失效明示 | `N11-AUD-05` & `N3-07` 均 `exit 0`；Layer A（注入时钟）：`client grant must` 4/4 `exit 0` + `run-n9-y01-four-ops-expiry.ts` 6/6 `exit 0`（四项均 `403` + 八表零变，`organize spawns=1`，`note/append/move spawns=0`）；Layer B（真实壁钟）：3/3 PASS + 重同意 5 路旧键均 `409 stale`（`spawns=0`） | `n11-s4-y01-four-ops-expiry-results.json`, `n11-s5-merged-audit-e2e-results.json`, `n11-s6-public-reconsent-client-grant-results.json` | |

## 3. 缺口、未验边界与清理停写

- **本组未验与缺口（显式留空不代签）**：
  1. 真实 Claude Code CLI 推理、真实 OAuth/Keychain/apiKeyHelper 执行、联网、真实账单与外部工具选项兼容性未经真实推理验证。
  2. 公开全量测试与双屏浏览器（归主集成）、历史七库迁移（归迁移组）、已停止的 N9 Spec 审查及独立 QA / 正式 1,000 并发压测均不在本组执行；上表 QA 栏留空。
  3. 延续记录：`pnpm site:init` 后首次 `pnpm start` 之前（`user_version=1`）直接运行 `tests/b043-audit.ts` 退出 `1`（N11 位于 `line 2636`），按 `README.md` 启动建表并采集基线后全程退出 `0`。
- **清理与停写确认**：所有临时导出与合成站目录均已清理，仅保留自有脱敏证据目录，无残留令牌/数据库/进程，主仓、治理及 `n1..n10` 历史证据零修改，现已停写。
