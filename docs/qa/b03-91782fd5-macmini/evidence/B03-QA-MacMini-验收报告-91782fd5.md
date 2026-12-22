# BotCamp B03 在 Mac mini 独立初验报告（S03-R01 至 R27、双进程争用深查、故障恢复、真实 Chrome 双端手势与千并发压测核账）

- **验收结论**：**B03 本机路径通过（PASS，附明确未测范围与 2 条非阻断观察项）**（关联 Lead「B03 独立初验 · 旧稿选区改写、双进程争用和千并发核账」工单；全程不修改产品代码，不开 B04，不调用临时任务）
- **常驻 QA 平台与模型档位**：Google Antigravity（`bot.json` `agent: "antigravity"`），本会话生效模型与推理档由当前会话配置核实确认为 **`Gemini Neon`（最高推理档 `XHigh`）**；临时 Agent / 子任务调用数：`0`
- **唯一正式源项目目录**：`../../../..`（物理路径与 Git 根一致，全程严格只读，`.local` 不存在，保留原有 `AGENTS.md` 修改、未跟踪 `team/并发压测验收.md` 及忽略项 `team/当前任务.md`，测试前后快照 `diff -u` 为零）
- **被测候选冻结提交（`main` `HEAD`）**：`91782fd5100d304ae3298bb58826586e2c8a1767`
- **唯一父提交（已验收 B02 `HEAD^`）**：`5db5700b3db89a3ae59fd34f6652e25d76e52d03`（B01 基线：`c5a85cd5eebd387dbf2b30f52b6179f09afa1116`）
- **QA 独立隔离根目录**：`../../b03-91782fd5-macmini`（干净检出副本 `repo/`、`repo-b02-parent/`、`repo-b01-parent/`，独立回环端口、新合成身份与一次性 SQLite；未触碰私人站点、Dev 数据、历史库、生产或任何外发/付费模型）
- **Mac mini 硬件、系统与工具链**：
  - 机器与芯片：Mac mini，**Apple M4**（10 核 CPU），**16 GB** 内存（`17,179,869,184` B）
  - 操作系统：**macOS 26.3**（Build `25D125`，Darwin `25.3.0` `RELEASE_ARM64_T8132 arm64`）
  - 系统限制（未修改任何全局限制）：`ulimit -n = 1048575`，`kern.ipc.somaxconn = 128`
  - 工具链（`source $BOTCAMP_ENV`）：Node **`v24.23.0`**、pnpm **`10.34.9`**、Python **`3.14.3`**、SQLite3（Node 内置 `node:sqlite` + `/usr/bin/sqlite3`）
  - 真实浏览器：Google Chrome **`159.0.8154.108`**
  - 本机 PostgreSQL 核查：`$HOMEBREW_PREFIX/bin/{psql,postgres,pg_isready}` 存在，但本交付仓库仅实现 SQLite（无 PostgreSQL 适配器/驱动），故 R26 仅签收 SQLite、PostgreSQL 记未测/未实现。

---

## 一、真实执行命令、退出码与耗时汇总

所有命令均在 `source $BOTCAMP_ENV` 后于隔离副本中执行：

| 序号 | 执行命令 | 退出码 | 耗时 / 实测摘要 | 脱敏日志路径 |
|---|---|---|---|---|
| 1 | `cd .../repo && pnpm install --frozen-lockfile` | `0` | `1.18s`，锁定依赖完整解析 | `../../b03-91782fd5-macmini/evidence/logs/01-pnpm-install.log` |
| 1b | `cd .../repo-b02-parent && pnpm install --frozen-lockfile --offline` | `0` | `0.95s`，B02 父提交隔离环境就绪 | `../../b03-91782fd5-macmini/evidence/logs/01b-b02-parent-install.log` |
| 1c | `cd .../repo-b01-parent && pnpm install --frozen-lockfile --offline` | `0` | `0.92s`，B01 基线隔离环境就绪 | `../../b03-91782fd5-macmini/evidence/logs/01c-b01-parent-install.log` |
| 2 | `cd .../repo && pnpm check`（`tsc --noEmit`） | `0` | `2.11s`，严格 TypeScript 零错误 | `../../b03-91782fd5-macmini/evidence/logs/02-pnpm-check.log` |
| 3 | `cd .../repo && pnpm build`（`pnpm check && vite build`） | `0` | `3.71s`，构建产出 `dist/index.html` 与资源包 | `../../b03-91782fd5-macmini/evidence/logs/03-pnpm-build.log` |
| 4 | `cd .../repo && pnpm test:headless`（交付回归） | `0` | `5.18s`，`41/41` 无界面测试通过（含 B00–B03） | `../../b03-91782fd5-macmini/evidence/logs/04-shipped-headless.log` |
| 5a | `cd .../repo && node --test tests/b02-upgrade.ts` | `0` | `0.23s`，交付 B01→B03 升级测试 `1/1` 通过 | `../../b03-91782fd5-macmini/evidence/logs/05a-shipped-b02-upgrade.log` |
| 5b | `cd .../repo && node --test tests/b03-upgrade.ts` | `0` | `0.26s`，交付 B02→B03 升级测试 `1/1` 通过 | `../../b03-91782fd5-macmini/evidence/logs/05b-shipped-b03-upgrade.log` |
| 6 | `cd .../repo && BC_EVIDENCE=.../shipped-e2e pnpm test:e2e` | `0` | `12.79s`，交付 Chrome E2E `11/11` 通过 | `../../b03-91782fd5-macmini/evidence/logs/06-shipped-e2e.log` |
| 7 | `node .../qa-scripts/qa-b03-headless-audit.mjs` | `0` | `18.23s`，QA 独立设计的 `7/7` 章节（B00–B02 回归、R01–R22/R26–R27、10 轮双进程 R11/R12 深查、两项真旧服升级与回退）全通过 | `../../b03-91782fd5-macmini/evidence/logs/07-qa-headless-audit.log` |
| 7b | 连续 `20` 轮 `node --test --test-name-pattern='R11/R12' tests/b03-recovery.test.ts` | `0` | `11s` 总耗时，每轮 `0.51–0.59s`，`20/20` 通过、`0` 超时 | `../../b03-91782fd5-macmini/evidence/logs/07b-r11-r12-soak-20x.log` |
| 8 | `node .../qa-scripts/qa-b03-browser-audit.mjs` | `0` | `20.00s`，真实 Chrome 桌面鼠标（`1440×960`）与窄屏触控模拟（`375×812`）独立实测全通过，留存 `20` 张全页截图，`0` 未预期控制台/页面报错 | `../../b03-91782fd5-macmini/evidence/logs/08-qa-browser-audit.log` |
| 9a | 首跑（归档）`node .../qa-scripts/qa-b03-loadtest.mjs`（建连过猛触顶 `somaxconn=128`） | `1` | `115.30s`，记录 `858` 次客户端 SYN 重传超时（`7.78s`/`15.0s`），即便断连仍 `31,696/31,696` 笔 `100%` 账目一致、零坏账；保留首次证据不覆盖 | `../../b03-91782fd5-macmini/evidence/logs/09a-qa-b03-loadtest-first-run-syn-ramp.log` |
| 9 | 正式压测 `node .../qa-scripts/qa-b03-loadtest.mjs`（按 `CONNECT_BATCH=50 <= somaxconn` 预建持久连接） | `0` | `124.41s`，分档至 `1,000` 并发持续 `61.51s`，累计 **`257,411`** 次真实业务请求，`0` 超时、`0` 非预期错误、`0` 双进程 `503`，`56,003` 笔写入 `100%` 逐笔核账通过 | `../../b03-91782fd5-macmini/evidence/logs/09-qa-b03-loadtest.log` |
| 10 | `node .../repo/tests/b03-audit.ts .../site-qa-b03-loadtest/site.sqlite .../client-unique-success-ledger.jsonl` | `0` | `tasks=2000, writes=56003, checked=56003, messages=120006, jobs=10188, unresolved=0, clientLedger=true, integrity=ok` | `../../b03-91782fd5-macmini/evidence/qa-loadtest/b03-audit-cli.txt` |

---

## 二、S03-R01 至 S03-R27 及回归逐项验收表

状态严格区分：**通过**、**失败**、**受阻**、**未执行**、**仅模拟**（模拟模型或浏览器触控模拟）。

| 编号 | 结论 | QA 独立实测步骤、覆盖与反例 | 关键计数与独立证据 |
|---|---|---|---|
| **B00–B02 回归** | **通过** | 复验 `NODE_ENV=production` 拒建站（退出码 `1`，零文件）、站点目录 `0700` 与 `*.token` `0600`、安全响应头、跨源 `Origin` `403`、超 `64KB` `400`、额外 `actor` `400`；B02 `task.list` 默认 3 条无 `body` 及游标翻页、`task.choose` 同名消歧、`task.append` 延续 `files` 记录、`task.note`、`message.move` 目标读者零泄露、旧 `read/submit/append/note` 授权均不可用于 `task.revise`（`403`）、跨动作复用 `requestKey` 报 `409 conflict`。 | 交付回归 `41/41` + `11/11` E2E + QA 独立 S1 通过 |
| **S03-R01** | **通过** | 独立合成 V1–V5 稿件（附注 `keep 1`..`keep 5`、🎬 开头、两处重复句、空行、尾段、末尾 `\n`），选中 V3 第二处替换为「BotCamp 会帮你找到技能互补的搭档。」；另测非示例「本周五排练，下周五交片」改第二处为「周六」。V6 逐字符等于 `prefix + replacement + suffix`，来源 V3，附注 `keep 3`，独立只读库比对 V1–V5 共 10 个正文/附注文件 SHA-256、作者与来源全不变。 | 增量 `versions/messages/receipts/jobs`: `5/4/0/0 → 6/6/1/0`；V1–V5 10 份文件哈希零变更 |
| **S03-R02** | **通过** | 另造含 `🎬🚀` 前缀、`🌟`、空行 `\n\n` 与 `👨‍👩‍👧‍👦` ZWJ 组合表情尾段的新五版稿件，按 UTF-16 左闭右开区间跨行选区并替换为含首尾空格与换行的多行文字，正文严格等于原前缀+新句+原后缀拼接，表情完整、附注 `memo-3` 保留。 | HTTP 与桌面/窄屏 Chrome 双重实测通过 |
| **S03-R03** | **通过** | 注入模拟模型计数，在有权 V5 任务提交 15 类无效选区：空区间、反向区间、负偏移、越界、高/低半代理对（`[0,1)`/`[1,2)` 截断 `🎬` 及 `[0,3)` 截断 `🚀`）、浮点偏移、纯空格/纯换行、原句不符、缺偏移重复句、含 `\0`、超 8,000 字符、纯空白替换句（`422 clarify`）。其余 14 项均 `422 reselect`。 | 新增版本 `0`、消息 `0`、回执 `0`、模型调用 `0` |
| **S03-R04** | **通过** | 甲在自己任务内依次提交：甲另一任务 `fileId`、乙任务 `fileId`、本版 `noteId` 冒充 `fileId`、V5 `fileId` 搭 V3 底稿、错误文件名 `附注.txt`、不存在的 `baseVersionId`（以上均 `422 reselect`）以及乙 `taskId`（`403 forbidden`）。 | 零泄露乙内容，版本/消息/调用增量均 `0` |
| **S03-R05** | **通过** | V5 回看 V3，选中句子先问「这句有多少字？」（返回 `readonly` 且字符数准确 `24`）再问「请核实原意」（`readonly`）、再发模糊句「这段写的怎么样？」（`422 clarify`），三次均零写入零调用；随后明确给出替换句首次产生 V6。另验证受托助手问字数被拒 `403`。 | 提问后 `5/4/0/0`，明确替换后 `6/6/1/0` |
| **S03-R06** | **通过** | 三份独立 V5 任务以等价 `revise` 委托分别经真实 HTTP、真实 `node src/cli.ts` 子进程（退出码 `0`）与真实 `@modelcontextprotocol/sdk` stdio `node src/mcp.ts`（`17` 项工具 Schema，`structuredContent===JSON.parse(text)`）提交。14 个公共返回字段键集完全对齐，受限响应不含原文或附注。 | 三样本各自 `6/6/1`；受限返回泄密计数 `0` |
| **S03-R07** | **通过** | 同站点、同委托主体先经任一入口提交生成 V6，再以原 `requestKey` 与原输入经另两个入口重放及 `revision.status` 查询（共 6 轮跨入口校验），全部返回同一 V6 且 `replayed: true`。 | 重放后增量 `0`（仍 `6/6/1`） |
| **S03-R08** | **通过** | 完成 V3→V6（键 K1）后再提交 K2 生成 V7；当前有权主体经 CLI 与 MCP 重放 K1 及查询 `revision.status(K1)`，仍返回 `resultRevision: 6`、`versionId: V6`、`replayed: true`，最新保持 V7。 | 最新版保持 V7，无额外消息/版本/调用 |
| **S03-R09** | **通过** | 在 V5→V6 成功后复用原 `requestKey`，逐一篡改 7 个字段（`instruction`、`baseVersionId`、`expectedLatestVersionId`、`start/end`、`fileId`、`filename`、`taskId`），本人均 `409 conflict`，受托越界均 `403 forbidden`；另验暂停执行中同键换内容亦 `409 conflict`。 | 原 V6 与回执不变，额外调用 `0` |
| **S03-R10** | **通过** | V5 已被另一请求推进至 V6 后，甲用新键及旧预期 `expectedLatestVersionId=V5` 提交，服务端返回 `409 stale`；桌面与窄屏 Chrome 实测弹窗/提示重选、自动刷新最新为 V6 且保留已写要求，重选后生成 V7。 | 冲突写入增量 `0`，模型调用 `0` |
| **S03-R11** | **通过** | 独立双进程控制网关跑 `10` 轮 16 路并发同键暂停竞争（另含交付测试 `20` 轮连续浸泡及压测 120 路双进程突发）：跨进程仅调用 `1` 次生成，暂停期两端 `revision.status` 均见同一 `callId` `processing` 且只读库为 `[5,4,0]`；放行后全部收敛唯一 V6，零永久处理中、零重复计量。详见第三节。 | 独立 `10/10` 轮（`19–24ms/轮`）+ 浸泡 `20/20` + 120 路突发 `0` 错 |
| **S03-R12** | **通过** | 双进程 20 路异键同预期 V5 直接竞争严格 `1` 胜 `19` `409 stale`；另测双进程「暂停模型 K1 vs 直改 K2」交错：K2 先落 V6，K1 放行后明确收到 `409 stale` 且不生成 V7；压测 120 路双进程异键突发严格 `1` 胜 `119` `stale`。详见第三节（含 `revision.status` 观察项）。 | `[6,6,1]`，零 V7、零覆盖 |
| **S03-R13** | **通过** | 未登录（无头/错格式/随机 64-hex/跨站令牌全 `401`）、乙、`reader`（有读权）、`none`、`writer`（无授权或持旧 B01/B02 授权）提交 `task.revise` 与 `revision.status` 全 `403`，零原文/回执/存在性泄露。 | 越权写入 `0`、模型调用 `0` |
| **S03-R14** | **通过** | `grant.issue(permission:'request')` 后 `writer` 经 MCP 提交仅得 `{status:'pending', grantId, scope:'revise'}`；`writer`/`reader`/`none`/`b` 尝试 `grant.decide` 自批/代批全 `403`；本人拒绝后不能再改为批准、原键重试 `403`、零副作用；另发独立申请经本人 CLI 批准后，仅允许批准范围通过。 | 拒绝后 `5/4/0/0`；批准后精确范围 `6/6/1` |
| **S03-R15** | **通过** | 委托 `writer` 仅改 V3 第二处并接入模拟模型：截获 `generate(callId, fragment)` 实参键集合严格为 `['excerpt','instruction']`，无选区外正文/附注/他文；响应无正文；以同委托篡改首句/指令/文件/键全 `403` 且调用数仍 `0`→`1`；另以真实墙钟 `250ms` TTL 休眠 `350ms` 验证到期即 `403`。 | 模型调用 `1`，越界/到期调用 `0` |
| **S03-R16** | **通过** | 5 组独立暂停样本分别在模型暂停期间执行：① 撤销 `writer` 授权、② 更换主助手（受托请求）、③ 更换主助手（本人请求）、④ `session.logout` 注销临时会话、⑤ 另一请求推进至 V6，随后放行旧响应：前 4 组返回 `403`/`401` 且库停在 `5/4/0`，第 5 组返回 `409 stale` 且库停在 `6/6/1`（无 V7）；全部 `revision_jobs.state='failed'`、`replacement=NULL`、仅记录实际发生的 `1` 次调用。另在双进程下完成放行前撤权/过期复验。 | 迟到落库 `0`，缓存残留 `0`，按实计量 `1` |
| **S03-R17** | **通过** | 三组独立样本在成功保存 V6 后分别执行：① `grant.revoke`、② `assistant.switch`、③ `session.logout`（浏览器临时会话）。失权后凭原 `requestKey` 重试与查询 `revision.status` 均 `403`/`401` 零泄露；原 V6 与回执完整保留给甲。 | 失权泄密 `0`，新增消息/调用 `0` |
| **S03-R18** | **通过** | 全新合成样本注入 `BEFORE INSERT ON receipts` ABORT 触发器：① 触发器内由独立只读连接观测到事务未提交前对外仍为 `[5,4,0]`；② 请求返 `503` 后停服冷开仍严格 `[5,4,0]`、V1–V5 哈希不变；③ 撤去故障换第二网关以 CLI 原键重试得 `[6,6,1]`（`replayed: false`），再经 MCP 重放仍 `[6,6,1]`（`replayed: true`）。另用模拟模型复验：首轮生成 `1` 次遇回执失败回滚，冷开换网关原键重试复用已生成结果（第二网关调用 `0` 次）落库 `[6,6,1]`。 | 直改与模型缓存两组均精确 `[5,4,0] → [6,6,1]` |
| **S03-R19** | **通过** | 全新合成样本接入模拟模型，在事务提交后响应首字节前销毁连接：停服冷开直接观测 `[6,6,1]`（V6 来源 V3、附注 `keep 3`）；换第二网关经 CLI 与 MCP 原键重试均返 `replayed: true`，第二网关模型调用 `0` 次，库零增量。 | 冷开即 `[6,6,1]`，重放增量 `0` |
| **S03-R20** | **通过** | 模拟模型受理 `callId` 后断连抛错：HTTP/CLI 重试在 `lookup` 未确认前均返 `{status:'unknown', callId}`，停在 `[5,4,0]` 且 `generate=1`（绝不盲目重发）；冷重启后 `lookup(callId)` 确认结果，原键恢复仅落库 1 个 V6（`[6,6,1]`），重放零增量；另验双进程同时 `lookup` 收敛唯一回执、以及冷恢复前撤权/版本过期拒绝落库。 | `generate=1`，仅按原 `callId` 核对恢复 |
| **S03-R21** | **通过（附非阻断观察项）** | 真实服务（无模拟模型）对 V3 第二处仅发「这句改得口语一点」：输出 **`BotCamp 能帮你找个技能互补的搭档。`**（保留 BotCamp、找搭档、技能互补，明显更口语，其余字节与 `keep 3` 不变，引擎 `builtin`）。另测非示例正式句「我们可以为您匹配具有互补能力的合作伙伴，请于周五届时进行确认。」→「我们能帮你找个能力互补的搭档，请在周五到时候确认一下。」证明**未写死样本**。任意非规则句安全返 `422 clarify` 保持 V5。**观察项**：原图 `51-02` 话术「只把这一句改得口语一点。」因正则缺「这一句」返 `422 clarify`（安全不改稿，详见第五节）。 | 标准样本与非示例均生效；非规则句安全保 V5 |
| **S03-R22** | **仅模拟（链路通过）** | 模拟模型固定返回「BotCamp 会帮你找个技能互补的搭档。」对「这句改得口语一点」精确替换、保存并重放，调用次数严格为 `1`，引擎 `model`。仅计为模型接入、保存与重放链路通过，不代签真实模型质量。 | `generate=1`，重放一致 |
| **S03-R23** | **未执行** | 用户未授权真实外部模型、外发或费用，QA 严格未调用任何外部模型，网络外发为 `0`。 | 未执行（未授权） |
| **S03-R24** | **通过** | 真实桌面 Google Chrome **`159.0.8154.108`**（`1440×960`），使用真实 `page.mouse` 拖选（未以脚本写 `Selection`）：V5 回看 V3 → 选第二处 → 点「回复」核对「邀请稿.txt · 引用 V3」与原句 → 输入要求 → 取消引用保留要求且发送禁用 → 重选发送 → 校验页面、CLI/MCP 服务、独立只读 SQLite 三端一致 → 返回私聊、重开、清缓存重登展开回执 → 另造多表情跨行新稿测只读提问、过期重选、丢响应原键重试 → 退出（`session.logout=200`、旧会话即 `401`、Web 存储空）换号乙零泄露；另测空账号乙「周五→周六」与内置口语化。 | `11` 张桌面全页截图，零水平溢出，零未预期控制台/页面错 |
| **S03-R25** | **仅模拟通过（真机未测）** | 真实 Google Chrome `159.0.8154.108` 窄屏触控模拟（`375×812`, `hasTouch: true, isMobile: true`），通过真实 CDP `Input.dispatchTouchEvent` 长按 `550ms` + `16` 步拖动（未以脚本设置选区）完整执行与 R24 等价的全套主流程、跨行多表情新稿、只读提问、过期重选、丢响应原键重试、清缓存重登与退出换号，页面/服务/只读库三端一致。**手机真机系统浏览器未测**，分列不代签。 | `9` 张窄屏全页截图，零水平溢出，零未预期错 |
| **S03-R26** | **仅 SQLite 通过（PostgreSQL 未测）** | SQLite：独立全新库完成 R18（直改 + 模型缓存）回滚恢复、R19 提交后丢响应冷开重放，以及两项真旧服升级（B01 v2→v4、B02 v3→v4，含 DDL 冲突/只读目录备份失败保护与 2 条旧服回退路径）。PostgreSQL：本版代码未实现 PG 存储适配器，未执行，明确不签收。 | SQLite `integrity_check=ok` / `fk=0`；PG 未实现未测 |
| **S03-R27** | **通过** | 在 V3 正文、附注、`requestKey` 植入金丝雀标记（`CANARY_BODY_R18_99182`、`CANARY_NOTE_R18_3`、`CANARY_KEY_R18_*`）并采集全部 `*.token`，开启 `BC_TRACE=1` 走中断/断连与重试全链：同一 24 位 `correlation` 串起 `claimed/generate/settle/disconnected/unavailable/replay/completed` 各阶段、耗时与错误类别，追踪、日志、报错与全部证据目录脱敏扫描零命中。 | 金丝雀与凭据泄露命中数 **`0`** |

---

## 三、R11–R12 双进程争用与历史 20 秒超时专题调查

针对上一轮 `R11/R12` 曾偶发一次双进程同键模拟暂停 20 秒超时的问题，QA 独立编写可控双进程网关 `qa-b03-mock-gateway.mjs`，从进程同步、SQLite 并发与状态机三层展开排查：

1. **QA 独立多轮与边界复现结果（保留首次证据，零覆盖）**：
   - **同键暂停竞争 10 轮连续独立复现**（每轮双进程 16 路并发，独立记录耗时、`callId`、胜出进程 PID 与返回分布）：**`10/10` 全部通过**，每轮仅耗时 **`19–24ms`**，胜出进程在 P1/P2 间各占 `5` 轮，跨进程模型调用严格为 **`1`**，15 路竞争方立即得 `200 processing`（同 `callId`），暂停期独立只读库始终 `[5,4,0]`，放行后两端重放与状态均收敛至唯一 V6（`[6,6,1]`），**无永久处理中、无额外生成、无多版、无错误冲突**。
   - **同键换内容交错**：暂停中 8 路改内容全 `409 conflict`、胜者放行后落 `[6,6,1]`；直改 16 路双变体竞争严格 `8` 路 `200`（唯一回执）+ `8` 路 `409 conflict`。
   - **异键同预期 V5 交错**：直改 20 路双进程竞争严格 `1` 胜 `19` `409 stale`；「P1 暂停模型 K1 vs P2 直改 K2」中 K2 先成 V6，K1 放行即收 `409 stale`、零 V7。
   - **双进程同步查未知结果（`unknown` lookup barrier）**：P1 生成受理后断连进 `unknown`，随后 P1 与 P2 同时进入 `lookup(callId)` 并卡在同步栅栏后同时放行，两端收敛到**同一 `receiptId`**（一 `replayed: false`、一 `replayed: true`），`[6,6,1]`，零报错。
   - **双进程放行前撤权/版本过期**：P1 暂停在 `generate` 或 `lookup` 期间，由 P2 撤销授权或抢先推进 V6，再放行 P1：撤权返 `403 forbidden`（`[5,4,0]`），过期返 `409 stale`（`[6,6,1]`），`replacement=NULL`。
   - **进程中途中止防永久处理中**：在 `generate` 暂停态 `SIGKILL` P1，新起 P2 在 30s 窗口内见 `processing`，逾 30s 窗口自动转为 `unknown` 并按原 `callId` 经 `lookup` 恢复唯一 V6（P2 `generate=0, lookup=1`）。
   - **交付测试 20 轮连续浸泡**（`tests/b03-recovery.test.ts` `R11/R12`）：**`20/20` 通过**，每轮 `0.51–0.59s`，未复现超时。
   - **双进程 120 路同步突发**（压测末段两独立服务共享已含 `6.6` 万版的大库）：同键 120 路 `29.85ms`（`120/120` `200` 唯一回执）、同键异文 120 路 `26.99ms`（`60` `200` + `60` `409`）、异键同预期 120 路 `25.49ms`（`1` `200` + `119` `409 stale`）、暂停模型撤权 40 路 `20.15ms`（`generate=1`, `[5,4,0]`），**`SQLITE_BUSY`/`503` 为 `0`**。
2. **测试同步问题 vs 产品缺陷的明确区分**：
   - **产品并发控制未发现死锁或数据一致性缺陷**：`BEGIN IMMEDIATE` 配合 `timeout: 5000`、唯一约束 `UNIQUE(actor, request_key)`、版本条件写入和 `30s` 认领超时兜底在双进程与高负载下均稳定。
   - **确认交付测试 `tests/b03-recovery.test.ts`（第 124–128 行）存在两处测试同步脆弱点**：
     1. `await Promise.race(servers.map(s => once(s.child, 'message')))` 仅监听未来事件，无已达事件缓冲，且未与 `attempts` 失败竞态；一旦子进程事件先于监听到达或请求未进入 `generate()`，会空等至 `20s` 超时。
     2. `const check = await a!('revision.status', ...)` 与 `assert.ok(...)` 写在 `try { ... } finally { release }` 之外，若此前出现异常将跳过发送 `'release'`，令子进程暂停的 `gate.promise` 无法解除。
   - **附带发现一处非阻断产品细节观察项**（详见第五节 #2）：暂停模型任务因并发版本推进（`stale`）失败并写入 `revision_jobs.state='failed'` 后，若再调 `revision.status` 查询该键，返回 `422 clarify` 而非 `409 stale`（调 `task.revise` 本身仍正确返回 `409 stale`）。

---

## 四、B03 独立并发压测、高压交叉、双进程突发与全量核账

### 1. 隔离实例、负载结构与 `somaxconn=128` 实测边界说明

- **隔离配置**：冻结提交 `91782fd5100d304ae3298bb58826586e2c8a1767`，回环 `127.0.0.1` 随机端口，一次性纯 B03 SQLite 库 `../../b03-91782fd5-macmini/site-qa-b03-loadtest`，固定随机种子 **`2026122103`**，单请求超时 `15,000ms`，虚拟客户端独占 `http.Agent({ keepAlive: true, maxSockets: 1 })`。
- **初始基线（不计入压测业务请求）**：`2,000` 项 V5 任务（甲乙各 `1,000` 项，每项含 V1–V5、5 组文件与附注、4 条消息、0 份回执，共 `10,000` 版、`10,000` 文件、`8,000` 消息），分池隔离分散改稿池（`1,700`）、预签委托池（`60`）、已撤/已换助手池（`40`）、热点争用池（`20`）、高压 CLI/MCP 交叉池（`20`）、双进程突发池（`20`）、停压恢复池（`10`）、只读/读权池（`130` 含 `40` 份 `reader` 读权）。
- **首跑连接突发边界留档（`09a`，不覆盖）**：本机 macOS 默认 `kern.ipc.somaxconn = 128`（严守规则不修改系统上限）。首次试跑以每 `20ms` 放 `50` 新 TCP 连接并立刻混发 SQLite 写入的方式冲高至 `500`/`1,000` 档时，突发新建连接速率撑满内核 `128` 监听队列，导致 `858` 次客户端 TCP SYN 重传超时（`7.78s`/`15.0s`）；但即使在客户端大量断连下，已落库的 `31,696/31,696` 笔写入仍 **`100%`** 与客户端账本吻合、零半份提交、零残余 `processing`。正式跑（`09`）按与 B02 一致的做法，在各档计时前以每批 `50`（`<= 128`）完成持久连接握手（不计入业务请求数），真实维持 `50/200/500/1,000` 条独立持久 TCP 与同时在途。
- **正式跑业务混合实测比例**（预热 + 4 档共 **`257,008`** 次业务请求）：
  - 授权读（`task.read` 本人/读权助手、`task.list`、`revision.status`、只读提问）：`128,224` 次（**`49.89%`**）
  - 不同任务有效选区改稿（直改 + `20%` 内置口语化 + 受托 `writer`）：`51,418` 次（**`20.01%`**）
  - 同键重放（含 V7+ 后重放历史 V6，逐笔核对 `replayed=true` 与 `receiptId`/`versionId`）：`25,816` 次（**`10.04%`**）
  - 过期/无效选区/同键异文/热点争用：`25,796` 次（**`10.04%`**）
  - 无权/未登录/撤权/换主助手拒绝：`25,754` 次（**`10.02%`**）

### 2. 分档吞吐、延迟、在途、拒绝与资源指标（Apple M4 实测）

| 档位 | 持续时长 | 活跃客户端 / 独立 TCP / 在途 (P50/P95/峰) / 排队峰 | 发起 / 完成 | 吞吐 (req/s) | 总延迟 P50 / P95 / P99 / Max (ms) | `task.read` P50 / P95 / P99 (ms) | `task.revise(direct)` P50 / P95 / P99 (ms) | 预期拒绝 (401/403/409/422) | 超时 / 非预期错 | 服务端 CPU(均/峰) & RSS 峰 / 发压端 RSS 峰 |
|---|---|---|---|---|---|---|---|---|---|---|
| 预热 `20` | `3.00s` | `20 / 20 / (20/20/20) / 0` | `8,180 / 8,180` | `2,726.7` | `6.46 / 13.81 / 18.56 / 35.11` | `6.37 / 13.81 / 18.56` | `6.65 / 14.05 / 18.90` | `1,420` | `0 / 0` | `78.1% / 84.4%`, `139.88 MB` / `218.66 MB` |
| 第一档 `50` | `15.52s` | `50 / 50 / (50/50/50) / 0` | `42,023 / 42,023` | `2,707.7` | `17.73 / 24.96 / 39.20 / 96.73` | `17.65 / 24.80 / 38.90` | `18.10 / 25.40 / 39.80` | `7,181` | `0 / 0` | `78.4% / 92.2%`, `187.22 MB` / `240.63 MB` |
| 第二档 `200` | `15.57s` | `200 / 200 / (200/200/200) / 0` | `39,463 / 39,463` | `2,534.6` | `77.99 / 91.22 / 107.91 / 195.09` | `77.90 / 91.10 / 107.80` | `78.30 / 91.60 / 108.50` | `7,053` | `0 / 0` | `80.1% / 83.8%`, `197.58 MB` / `307.83 MB` |
| 第三档 `500` | `15.71s` | `500 / 500 / (500/500/500) / 0` | `37,278 / 37,278` | `2,372.9` | `207.71 / 242.20 / 261.04 / 379.71` | `207.50 / 242.00 / 260.80` | `208.10 / 242.90 / 261.90` | `6,912` | `0 / 0` | `82.0% / 85.5%`, `199.59 MB` / `342.48 MB` |
| 目标档 `1,000` | `61.51s` | `1000 / 1000 / (1000/1000/1000) / 0` | `130,064 / 130,064` | `2,114.5` | `471.16 / 532.94 / 576.00 / 1,425.02` | `471.31 / 532.90 / 575.54` | `471.62 / 533.04 / 576.83` | `24,405` | `0 / 0` | `83.5% / 89.6%`, `279.92 MB` / `422.92 MB` |

- **目标档 `1,000` 并发各细分操作分位延迟（ms，全零错误）**：
  - `task.list`（`13,135` 次）：P50 `471.52` / P95 `532.47` / P99 `575.86` / Max `1,077.96`
  - `task.read(reader)`（`13,041` 次）：P50 `471.15` / P95 `532.07` / P99 `576.92` / Max `1,025.02`
  - `revision.status`（`6,432` 次）：P50 `471.16` / P95 `532.79` / P99 `576.88` / Max `759.93`
  - `task.revise(readonly)`（`3,235` 次）：P50 `471.56` / P95 `532.80` / P99 `575.41` / Max `755.12`
  - `task.revise(builtin)`（`5,042` 次）：P50 `473.77` / P95 `534.40` / P99 `577.35` / Max `759.51`
  - `task.revise(replay)`（`13,127` 次）：P50 `470.19` / P95 `532.66` / P99 `574.75` / Max `764.36`
  - `task.revise(hotspot)`（`3,963` 次，其中 `2,388` 次预期 `409 stale`）：P50 `470.89` / P95 `532.98` / P99 `574.93` / Max `983.26`
  - `task.revise(stale)`（`3,288`）、`invalid_sel`（`3,161`）、`key_conflict`（`2,562`）、`revoked_grant`（`3,324`）、`switched_asst`（`3,228`）、`unauth`（`6,454`）：预期拒绝 `100%` 命中，P99 均在 `574–578ms`。
- **全程累计完成真实业务请求**：**`257,411`** 次（分档 `257,008` + 4 轮双进程突发 `400` + 停压恢复 `3`，另含 500 档与 1,000 档两套高压 CLI/MCP/撤权/换主助手全链路交叉），**超时 `0`、套接字错误 `0`、非预期失败 `0`**。

### 3. 高压期间 CLI/MCP/撤权交叉、恢复、冷重启与全量独立核账

- **高压 CLI + stdio MCP + 实时撤权/换主助手交叉**：
  - `500` 档（起止全程在途均稳定在 `500`，全流程 `6.22s`）：CLI 发 `revise` 许可（`607.88ms`）→ MCP `writer` 改稿落 V6（`606.77ms`，回执 `005ca299-...`）→ CLI `writer` 原键重放一致（`607.10ms`）→ MCP `reader` 拒读 → CLI 撤销许可（`683.27ms`）→ MCP/CLI 重放与查询立即 `403`；另对第二项任务 CLI 切换主助手使预签许可即刻 `403`。
  - `1,000` 档（起止全程在途均稳定在 `1,000`，全流程 `13.58s`）：同套全链路全部通过（CLI 发权 `1,246.05ms`，MCP 改稿 `1,293.14ms`，CLI 重放 `1,265.89ms`，CLI 撤权 `1,353.52ms`，撤权与换主助手后 MCP/CLI 均即刻 `403`）。
- **停压恢复与冷重启**：停压后在途瞬时排空（`0ms`），正常选区改稿三步全流程 **`2.67ms`**；`SIGTERM` 优雅关闭 **`10.13ms`**（退出码 `0`）；原目录冷重启就绪 **`606.93ms`**；重启后 HTTP、CLI、真实 stdio MCP 三端复读恢复任务与 3 组双进程突发任务 `100%` 字节一致。
- **独立账本与 `tests/b03-audit.ts` 双重全量核账**：
  - `PRAGMA integrity_check = ok`、`PRAGMA quick_check = ok`、`PRAGMA foreign_key_check = 0`。
  - 9 项表计数与客户端独立账本 **`100%` 逐笔吻合**：`tasks=2,000`、`versions=66,003`（`10,000` 原始 V1–V5 + `56,003` 唯一选区改稿）、`files=66,003`、`messages=120,006`（`8,000` 原始 + `112,006` 成对 `revise/reply`）、`receipts=56,003`、`revisions=56,003`、`progress=58,003`、`revision_jobs=10,188`（未决 `0`）。
  - 逐笔验证：**全部 `10,000` 份原始 V1–V5 正文与附注 SHA-256 零变动**；**全部 `56,003` 笔成功改稿**的选区外前后缀字节、客户端预计算正文 SHA-256（绝非用服务端结果倒推）、附注继承、底稿与预期版本链、署名与授权、消息对、回执及调用号全部匹配；已撤/已换助手池落库写入 **`0`**；按主体与引擎分布：`a:direct=22,856`、`b:direct=22,897`、`a:builtin=5,136`、`b:builtin=5,052`、`writer:direct=62`；账本全量聚合 SHA-256：**`102412ff1c6c8e813f9819f4f53670729e7c907858a533c152db684f5a116b41`**。

### 4. 与 B02 负载差异对照（仅陈述本机实测边界，不外推云端）

- B02（`5db5700b`，Apple M4 16 GB）1,000 并发 `61.42s` 实测 `3,211.7 req/s`、P50 `307.23ms` / P99 `414.26ms`、RSS 峰 `292.05 MB`；B03（`91782fd5`，同机）1,000 并发 `61.51s` 实测 **`2,114.5 req/s`**（`-34.2%`）、P50 **`471.16ms`** / P99 **`576.00ms`**、RSS 峰 **`279.92 MB`**（`-4.2%`），零超时零错误。
- **差异原因**：B03 单次选区改稿事务原子写 `6` 张表（2 条 `messages`、`versions`、`files`、`revisions`、`progress`、`receipts`，内置口语化另含 `revision_jobs` 认领与落账两段短事务），且每次请求均执行 UTF-16 切片与 `isWellFormed()` 校验、9 字段 SHA-256 摘要比对；`task.read` 额外关联 `files` 与 `revisions`（本轮单任务平均增长至 33 版、库总消息达 12 万条）。单机 SQLite 内存保持平稳且零退化，但不外推多节点或云端容量。

---

## 五、非阻断观察项（建议记录，供 Lead 决定是否留待后续微调）

1. **R21 原图话术兼容细节（`src/revision.ts:125`）**：原始需求图 `51-02-只改选中的文字.png` 输入框示例为「只把这一句改得口语一点。」；当前正则匹配「这句」「这段」，未包含「这一句」「这一段」，输入该句会安全返回 `422 clarify` 且不改动 V5。S03-R21 规定的「这句改得口语一点」及非示例正式句均正常通过。
2. **`revision.status` 在并发过期失败后的错误码细化（`src/revision.ts:109`）**：暂停模型任务若因另一请求抢先产出 V6 而落败，`task.revise` 正确返回 `409 stale` 并将 `revision_jobs.state` 置为 `failed`；后续若以同一 `requestKey` 调 `revision.status`，因表内未区分失败原因而统一返 `422 clarify`（重调 `task.revise` 仍正确返 `409 stale`）。无数据副作用，仅提示语义可进一步细化。
3. **交付测试 `tests/b03-recovery.test.ts:124-128` 同步健壮性**：见第三节，建议后续将 `check` 纳入 `try/finally` 并缓冲 IPC 事件，避免极端调度下重现测试级 20s 超时。

---

## 六、服务与凭据清理、脱敏扫描及源目录零改动核验

- **残留进程核查**：`ps -ef` 复检 `b03-91782fd5-macmini` / `qa-b03-mock-gateway` / `src/server.ts` / `src/mcp.ts` / `src/cli.ts` 残留进程数为 **`0`**。
- **脱敏与凭据清理**：汇聚本次全流程产生的全部合成 `*.token` 与临时会话令牌共 **`214`** 枚，对 `../../b03-91782fd5-macmini/evidence` 下全部 **`23`** 份文本日志、JSON、账本与本报告执行全量明文扫描，命中数为 **`0`**；扫描完成后清理全部临时运行目录与所有 `*.token` / 令牌清单文件（残留 `*.token` 数为 **`0`**，仅保留只读核账所需的停服 `site-qa-b03-loadtest/site.sqlite` 且已重新核账通过）。
- **源目录零改动**：`../../../../.local` 不存在；跳过首行时间戳后 `diff -u source-pre-snapshot.txt source-post-snapshot.txt` 为空，`HEAD`、`HEAD^`、原有工作区改动及全部关键文件 SHA-256 均原封不动。

---

## 七、证据文件绝对路径索引与未验证范围声明

- **完整验收报告**：`../../b03-91782fd5-macmini/evidence/B03-QA-MacMini-验收报告-91782fd5.md`
- **QA 独立审计与压测脚本**：
  - `../../b03-91782fd5-macmini/qa-scripts/qa-b03-mock-gateway.mjs`
  - `../../b03-91782fd5-macmini/qa-scripts/qa-b03-headless-audit.mjs`
  - `../../b03-91782fd5-macmini/qa-scripts/qa-b03-browser-audit.mjs`
  - `../../b03-91782fd5-macmini/qa-scripts/qa-b03-loadtest.mjs`
- **结构化统计与核账产物**：
  - `../../b03-91782fd5-macmini/evidence/qa-headless-report.json`
  - `../../b03-91782fd5-macmini/evidence/qa-browser/qa-browser-report.json`
  - `../../b03-91782fd5-macmini/evidence/qa-loadtest/qa-b03-loadtest-report.json`（及归档首跑 `qa-b03-loadtest-first-run-syn-ramp.json`）
  - `../../b03-91782fd5-macmini/evidence/qa-loadtest/client-unique-success-ledger.jsonl`
  - `../../b03-91782fd5-macmini/evidence/qa-loadtest/b03-audit-cli.txt`
  - 停服核账库（已清凭据）：`../../b03-91782fd5-macmini/site-qa-b03-loadtest/site.sqlite`
- **真实 Chrome 全页截图**：
  - QA 独立桌面 `11` 张 + 窄屏触控模拟 `9` 张（共 `20` 张）：`../../b03-91782fd5-macmini/evidence/qa-browser/`
  - 交付 E2E 回归截图（`48` 张）：`../../b03-91782fd5-macmini/evidence/shipped-e2e/`
- **脱敏命令日志与源目录前后快照**：`../../b03-91782fd5-macmini/evidence/logs/`（`01` 至 `09` + `09a` + `source-pre-snapshot.txt` / `source-post-snapshot.txt`）

### 未验证范围声明（绝不外推）
1. **S03-R23 真实外部模型**：未获授权，未执行。
2. **S03-R25 手机真机浏览器**：未测手机真机（仅完成桌面 Chrome `375×812` 触控模拟长按拖动）。
3. **S03-R26 PostgreSQL 数据库**：本版仓库仅支持 SQLite，未实现亦未测 PostgreSQL。
4. **公网、云端多节点、外部存储/缓存、物理断电、B04（版本对比/下载/定稿）**：未测，不据此宣称整张 S03、真机或云端已通过。
