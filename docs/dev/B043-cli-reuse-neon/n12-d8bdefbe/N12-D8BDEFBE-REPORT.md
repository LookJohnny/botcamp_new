# B04.3 N12 (`d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`) 正式入口全组复验与随树新核账报告

- **受测精确树**：`d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`（`git cat-file -t` = `tree`；全树 `100644`，`N12_NON_100644=0`；不改代码、不叠补丁、不沿用旧树结果）
- **清单与成品摘要核实（全部逐字节一致）**：
  - `.evidence/B043-agent-network-f4e0c81e/n12/tree.sha256` 自摘要：`f0a875216b3e9ca03579efb28c43e876c2137f8630152b998f60a90f20b6d72f`，内含 6 项（`tree`/`delta-files`/`files`/`from-parent`/`delta.patch`/`from-n11.patch`）全 `OK`
  - 相对 N11 `a2cc97e1c705ceaa53e07616de9fe12b57857201` 仅变 2 文件（`N12_DELTA_MATCH=0`，`N12_FILES_VS_BASE_MATCH=0`）：
    - `tests/b043-audit.ts`：`235694718bc8525118cee6ab7a71df97b807e23360fa4bdd903c8640ad7b316d`
    - `tests/b043-audit-semantics.test.ts`：`50fca720412af2f4e0046b88bb663ce188d318a25e71377206889cced70ebef1`
  - `from-n11.patch` 与实际 `git diff N11 N12` 摘要一致：`db4d6032eb51da75f69216ebd27d7a49bada2f053387e2daa2050dcda8d8a0a7`
- **治理、施工包与技能核验**：`AGENTS.md`（`5bdd5c00...`）、`team/Dev.md`（`03110618...`）、`team/当前任务.md`（`5c0ab10a...`）、`BotCamp-施工与技能约定.md`（`83a80fb4...`）、`B04.3-Agent-Network-移除重复能力.md`（`3eda83d4...`）、`全切片去重-校验值.txt`（`a39ba537...` 及所列九件全 `OK`）；`~/.agents/skills/{tdd,diagnosing-bugs}/SKILL.md` 可读并按先验红绿与隔离故障对照执行。
- **派单与先验封存**：`task-redacted` / `ctx-redacted`；先验封存 `.evidence/B043-cli-reuse-neon/n12-d8bdefbe/pre-test-n12-seal.sha256`（`181eae3ed5aedd4cb62375dc4e25a5884e4c980a94f1708f7db89f7e5caef280`，先于 N12 全部实跑锁定）。
- **开发会话模型档位依据（仅开发会话配置，不作为产品 Agent 能力证明）**：`Configured model=gemini-4-neon effort=xhigh`（来自派工会话参数）。
- **严格边界**：仅使用 N12 随树新核账，不重复独立核账组 71 组，不重试或转派已停止的 N9 Spec，不做真实助手/认证/网络/Keychain/付费/正式压测，不改主仓、治理或前序 `n1..n11` 证据；全程零密钥哨兵 `sentinelExecutionCount=0`；模拟时钟（Layer A）与真实壁钟时间（Layer B）严格分列。

## 1. N12 本次实测 vs N11 旧版结果分列对照

| 套件 | 可复跑命令 | N11 (`a2cc97e1`) 历史结果 | **N12 (`d8bdefbe`) 本次实测** | 时间口径与随树新核账变化 |
| --- | --- | --- | --- | --- |
| **N12-S1（N3 全量三端 + 无助手直接工具 + 双配置哨兵 + 实超 15 秒）** | `node .evidence/B043-cli-reuse-neon/n3-1394f05d/run-n3-1394f05d-blackbox.ts --tree d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc --out .evidence/B043-cli-reuse-neon/n12-d8bdefbe/n12-s1-n3-suite-results.json` | 6/6 产品 PASS，`N3-07` 退出 `0`（CLI 超时 `15086ms`），`exit 0` | **6/6 产品 PASS，`N3-07` 随树 N12 `tests/b043-audit.ts` 退出 `0`（`stderr: ""`），`N12_S1_EXIT=0`** | **真实壁钟**：CLI 首调 `15156ms` `unavailable` -> HTTP `processing` -> MCP `preview` -> 冷开零增写零重发（全程 1 进程）；17 秒复核中途撤权零写入 |
| **N12-S2（N4 双候选复核 + 引用去重 + 25 项客户账 + 在线热替换）** | `node .evidence/B043-cli-reuse-neon/n4-6bf393f1/run-n4-6bf393f1-targeted.ts --tree d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc --out .evidence/B043-cli-reuse-neon/n12-d8bdefbe/n12-s2-n4-review-results.json --journal-out .evidence/B043-cli-reuse-neon/n12-d8bdefbe/n12-review-success-25fields.jsonl` | 5/5 PASS，`exit 0` | **5/5 PASS，`N12_S2_EXIT=0`** | **真实壁钟**：`[1,0,1]->[1,0]`、非法引用全拒、三端热冷重放、篡改副库拒收、在线热替换 |
| **N12-S3（整稿与 S03 持久受理取代原样复跑）** | `node .evidence/B043-cli-reuse-neon/n7-7e60c37e/run-n7-whole-preview-supersede.ts --tree d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc --out .evidence/B043-cli-reuse-neon/n12-d8bdefbe/n12-s3-supersede-results.json` | `SUP-01/02/04/05/07/08` PASS（`SUP-03`/`SUP-06 caseC` 旧 N7 脚本口径差由 `PUB-04` 线缆证实），`exit 1` | **`SUP-01/02/04/05/07/08` PASS，零退化（`N12_S3_EXIT=1`，并发 P1 与畸形 P2 线缆与核账于 `N12-PUB-04` 证实全过）** | **真实壁钟**：在途 2500ms/2200ms 窗口确认 A 均 `409 stale`、冷开不复活、零错误交付 |
| **N12-S4（Y01 四项受托写入点到期：`organize`/`note`/`append`/`move`）** | `node .evidence/B043-cli-reuse-neon/n9-56f81e58/run-n9-y01-four-ops-expiry.ts --tree d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc --out .evidence/B043-cli-reuse-neon/n12-d8bdefbe/n12-s4-y01-four-ops-expiry-results.json` | Layer A 6/6 PASS + Layer B 3/3 PASS，`exit 0` | **Layer A 6/6 PASS + Layer B 3/3 PASS = 9/9 PASS，`N12_S4_EXIT=0`** | **Layer A 模拟写入点时钟**：四项均 `403` + 八表零变（`organize` 如实计 1 次调用、`note/append/move` 0 次）+ 冷开不变；**Layer B 真实壁钟**：`organize` `2188ms` 在途到期 `403`（1 调用八表零变）、`note/append/move` 实等过期 `403`（0 调用冷开零变）、随树 N12 `b043-audit.ts` 退出 `0` |
| **N12-S5（N12 随树新核账全链路 + 原独立客户端账 + 6 份故障副本 + 语义测试 + 停用预览）** | `node .evidence/B043-cli-reuse-neon/n12-d8bdefbe/run-n12-merged-audit-e2e.ts` | 5/5 PASS（`semantics.test` **19/19**，6 篡改拒于 `3226/3255/3250/119/264/117` 行），`exit 0` | **5/5 PASS，`N12_S5_EXIT=0`**：6 行独立客户端账过 N12 `b043-audit.ts` 退出 `0` 且原库只读不变；6 份篡改全拒于 N12 新行号 **`3340/3369/3364/119/264/117`**；N12 `tests/b043-audit-semantics.test.ts` **20/20 PASS**；停用遗留预览核账 `exit 0` | **真实壁钟**：行号与 20/20 用例数直接证实实际运行的是 N12 新核账成品（非 N11） |
| **N12-S6（`client grant must` 4/4 + 注销/在途注销 + 重同意明示 `409 stale` + 跨会话与 P1/P2）** | `node .evidence/B043-cli-reuse-neon/n12-d8bdefbe/run-n12-public-reconsent-and-client-grant.ts` | 5/5 PASS，`exit 0` | **5/5 PASS，`N12_S6_EXIT=0`**：Layer A `client grant must` 4/4 `exit 0`（八表全 `[0,0,0,0,0,0,0,0]`，`submit` calls=1，其余 calls=0）；Layer B `N12-PUB-01..04` 全通过，全 4 座站点随树 N12 `tests/b043-audit.ts` 均 **`exit 0`** | **Layer A 模拟时钟 / Layer B 真实壁钟分列**；验证注销防重登、在途注销零迟到交付、重同意 5 路明示 `409 stale` 零自动重发、跨会话与并发 P1/畸形 P2 合法过渡均过 N12 新核账 |

## 2. X01–X20 与 Y01 对应项摘要（QA 栏留空）

| 编号 | N12 (`d8bdefbe`) 核验结论与增量 | 脱敏证据文件 | QA |
| --- | --- | --- | --- |
| **X01** | 双候选整理标题/正文相异且受控，原样保存零助手调用；受托整理写入点/在途到期均 `403`、八表零变、如实计 `spawns=1`、`agent_calls completed=0` | `n12-s5-merged-audit-e2e-results.json`, `n12-s4-y01-four-ops-expiry-results.json`, `n12-s6-public-reconsent-client-grant-results.json` | |
| **X03** | 无站点助手直接工具经 CLI/MCP 读、逐字替换预览、本人确认、冷开重放全程 `spawns=0`；`ask` 只读零写入；`literal=true` 10 元组过 N12 新核账 | `n12-s1-n3-suite-results.json`, `n12-s5-merged-audit-e2e-results.json` | |
| **X06 / X08** | 续写/缩短/改稿持久受理取代（含并发 P1、畸形 P2）、跨会话三操作互不取代、比较与下载精确字节、注销防重登（`sessions.expires=0` 无明文令牌）与在途注销 `401`、新会话三端重放（`spawns=0`）、重同意 5 路明示 `409 stale`（`spawns=0`），均过 N12 新核账 `exit 0` | `n12-s3-supersede-results.json`, `n12-s5-merged-audit-e2e-results.json`, `n12-s6-public-reconsent-client-grant-results.json` | |
| **X07 / X17 / X20** | 出站双配置 (`BC_AGENT_CLAUDE` + `BC_AGENT_CLAUDE_AUTH_HELPER`)、组可写/特殊字符拒绝、轮换与在线热替换阻断未同意调用；全程零密钥哨兵 `sentinelExecutionCount=0` | `n12-s1-n3-suite-results.json`, `n12-s2-n4-review-results.json` | |
| **X09 / X10** | 复核双候选、`[1,0,1]->[1,0]` 保序去重、非法引用全拒、`clarify:true` 零写入；6 行独立客户端账过 N12 新 `tests/b043-audit.ts`（`exit 0`）且原库零改动；6 份故障副本全拒于 `3340/3369/3364/119/264/117` 行；`tests/b043-audit-semantics.test.ts` 20/20 PASS | `n12-s2-n4-review-results.json`, `n12-review-success-25fields.jsonl`, `n12-s5-merged-audit-e2e-results.json`, `n12-client-success-journal.jsonl` | |
| **X16** | `task.choose` 双候选建议相异、最小上下文无正文/UUID、越权/旧版/超 8 项均 `spawns=0`、非法输出 `422`、选后重读零写入；重同意旧键 `409 stale`（`spawns=0`） | `n12-s1-n3-suite-results.json`, `n12-s6-public-reconsent-client-grant-results.json` | |
| **X18** | 三类受托候选本人 18 项摘要批准（HTTP/CLI/MCP）、拒绝/错摘要/换头/撤权/换二进制全拦；三端同键并发写 1 版；真实超 15 秒超时（`15156ms` -> HTTP `processing` -> MCP `preview` -> 冷开零重发，1 进程）；17 秒复核撤权零写入 | `n12-s1-n3-suite-results.json`, `n12-s5-merged-audit-e2e-results.json` | |
| **Y01** | 停用/换助手遗留预览核账 `N12-AUD-05` & `N3-07` 均 `exit 0`；四项写入点到期 Layer A 模拟时钟（`client grant must` 4/4 + `N12-S4` 6/6）与 Layer B 真实壁钟（3/3）及重同意 5 路 `409 stale`（0 调用、冷开零写入）全通过 | `n12-s4-y01-four-ops-expiry-results.json`, `n12-s5-merged-audit-e2e-results.json`, `n12-s6-public-reconsent-client-grant-results.json` | |

## 3. 缺口、未验边界与清理停写

- **未验与边界（显式保留，不代签）**：
  1. 真实 Claude Code CLI 推理、真实 OAuth/Keychain/apiKeyHelper 执行、联网、真实账单与外部工具兼容性未经真实推理验证。
  2. 未重复独立核账组的 71 组、不涉已停止的 N9 Spec 审查、不代验公开全量/双屏/历史七库迁移/独立 QA 或正式 1,000 并发压测；QA 栏留空。
  3. 延续记录：`pnpm site:init` 后首次 `pnpm start` 建表前（`user_version=1`）直接运行 `tests/b043-audit.ts` 退出 `1`（N12 位于 `line 2750`），按 `README.md` 正常启动建表并采集基线后全程退出 `0`。
- **清理与停写**：全部隔离临时目录已删除，无残留令牌/数据库/进程，主仓、治理及 `n1..n11` 历史证据零改动，现已停写。
