# B04.3 全切片去重与确定性保护核销

当前候选 **N11 a2cc97e1c705ceaa53e07616de9fe12b57857201**。父提交 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0，首个联调树 ef742eaf82b6969699972452f612d7d9f2618179。较父版 117 文件、较保全现场 d7b1c1d8 共 116 文件、本次增量 2 文件。最终提交尚未获准，QA 栏留空。此记录只描述 Dev 自测与已交回的独立证据，不是验收结论。

## 范围与复现

根目录为 BotCampHost/botcamp_new。本文相对路径从 .evidence/B043-agent-network-f4e0c81e 起。先 source $BOTCAMP_ENV 再进入项目。主分支 main，原暂存 42 文件，树 7cca40e7a04d80a2472e488ae9d710d8327d8b0c，原索引 SHA-256 48d55b6deea6de3fdae1598680285789681e37242cd047d4a85b0f678e21380f。保全索引 baseline/original.index，治理清单 baseline/protected-lead-15f64748.sha256。原用户变更与旧证据不归入应用改动。AGENTS.md 5bdd5c00、当前任务 5c0ab10a 取代 f88c736b、8d3f3fd4，保留较早记录。Dev.md 03110618。共享约定 83a80fb4e7c9466eaf2eead67edd09891d0f234607d3a7747c61450b0e4a2f04。

基准校验清单 a39ba537c720c35ec7a1f6895e235e1fd7978151c76335b0f3405bb18a3d394d，清单内九件全部按原 SHA-256 核对。以生效施工清单第 39–58 行和同名 CSV 逐一比对，80 卡、20 项、58 组正反唯一映射一致。记录只覆盖本轮现有代码和既定切片，未落地的卡保留排期。

候选由独立 GIT_INDEX_FILE 从上棵树 read-tree 后仅加入 packages、src、web、tests、README 的本卡修改，再 write-tree。n11/tree、index、files、from-parent、delta-files 与 delta.patch 可复核，补丁相对 d7b1c1d8。独立空目录解包 git archive a2cc97e1c705ceaa53e07616de9fe12b57857201，只链接项目现有 node_modules。使用 macOS 26.3、Node 24.23.0、pnpm 10.34.9、Chrome 159.0.8154.113。1440×900 桌面与 375×812 触控模拟，不是真机。截图位于 n11/screens。

| 索引 | 复现命令 | 本树实际结果 | 原始日志 |
| --- | --- | --- | --- |
| B | pnpm build（包含 pnpm check） | 退出 0 | logs/138-n11-build.log |
| I | /bin/bash "$N/check-paths.sh" a2cc97e1c705ceaa53e07616de9fe12b57857201 | 退出 0 | logs/139-inventory-n11.log |
| H | pnpm test:headless | 670/670，失败 0，取消 0，退出 0 | logs/140-n11-headless.log |
| W | BC_EVIDENCE="$N/n11/screens" pnpm test:e2e | 157/157，失败 0，取消 0，退出 0 | logs/141-n11-browser.log |
| U | node --test tests/*-upgrade.ts tests/b042-smoke.ts | 113/113，失败 0，取消 0，退出 0 | logs/142-n11-upgrades.log |
| R | node --test "$N/readme.mjs" | 1/1，失败 0，取消 0，退出 0 | logs/143-n11-readme.log |

各项共同引用 B 和 I。下表 H/W/U/R 指上列同树公开入口和退出码。H 及 W 含本机 HTTP、真实业务 CLI、stdio MCP 和 Chrome，测试名在对应日志中搜索。R 走 pnpm site:init 和 pnpm start。进程级输出由 tests/network-site.ts 及协议替身提供；protocol-site.ts 用于固定返回、确定性故障及时序，单列为注入。真实 CLI 仅查离线版本与帮助，真实推理、认证、费用、外发、部署、正式压测和 QA 均未执行。

独立逐字节核对见 n11/archive.sha256 和 verify-candidate.py。抽取 H、W、U、R 的分母、逐笔竞争、时限和截图清单见 n11/stage-witness.json 与 screens.sha256。独立客户端 before-confirm.mjs 在确认前封存请求键、完整输入、实收预览号及实际候选的摘要，确认后才绑定回执。N10 日志 134 为 HTTP 预览、真实 CLI 确认、冷开 MCP 原键重放，助手替身只运行一次。原库核账退出 0，更换预览号的单独副本退出 1，再读原库仍为 0。

## 唯一逐项核销

移除有证 13｜保留有据 5｜仅改排期 0｜未解决 2。每项只计一次，待独立成员回交的项目不能按本机全量绿灯销账。

| 原编号和卡 | 入口 | 父版位置 | ef742eaf 位置或风险 | 现行实现、用户权益与保留依据 | 命令和见证 | 分表增量与边界 | 归类 | QA |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| X01 · S02 | 原样保存与整理 | src/service.ts:139–142 取首行、编号 | web/Workspace.tsx:319–342,421–441 与 src/service.ts:152–164 分 save 和 organize | src/service.ts 的原样保存走本地事务，web/Workspace.tsx 区分保存和整理。整理由 src/assisted.ts → agent → native 仅发送正文。创作者决定自己的标题和字节，失败不代拟。 | H W R · service.test、network-process.test、readme.mjs | 保存及整理各 tasks、versions、files、messages、progress、receipts +1，分别 agent_calls +0 和 +1。 | 移除有证 |  |
| X02 · S14 | 找任务和归档 | web/EditDialog.tsx:22–31、web/Workspace.tsx:359–371 猜标题和追加 | web/EditDialog.tsx:66–81,110–124,146–169、src/service.ts:165–172,219–223 转明选 | web/Workspace.tsx、EditDialog.tsx → task.choose 显式手选或授权建议。task.append 才追加，task.note 只记资料，message.move 只纠正归类。保护同名任务、原作者与原资料权限。 | H W · b02.test、workspace.browser、network-targets.browser | 手选不写，追加 versions/files/messages/progress/receipts 各 +1，资料零版本，纠错不新增授权。 | 移除有证 |  |
| X03 · S03 | 选句问答和精改 | src/revision.ts:115–130,189,225 词典、固定原意答复和旧回退 | src/revision.ts:149–159,375–395,422–459,499–505 与 web/SelectionReply.tsx:385,461–468,582–611 分操作 | 移除 packages/contracts/edit.ts、quotation.ts 等意图解析。src/revision.ts 只接受 mode、phase 及原偏移，literal:true 逐字保留空白、问号和撤回字样。ask 经助手只答，rewrite 仅出候选。作者保有最终写权。 | H W · b03.test、b03-recovery.test、b043-intent.test、network-supersede.test | 只问和预览无稿，首次生成 agent_calls、revision_jobs 各 +1，逐字无调用。确认 V+1、消息+2、回执+1、revisions+1。 | 移除有证 |  |
| X04 · S03 | 旧迁移词典 | 旧内置交付属于历史证据 | src/legacy-delivery.ts:32–40,59–76,109–118 经 src/schema.ts:340 升级 4/5 时复算 | src/schema.ts → legacy-delivery.ts 只在物理缺列的 4/5 首次加列事务验唯一完整交付链，以 revisions.expected 取证，不再复算旧口语词典。保护历史版本、回执和回退。 | H U · b043-completed-upgrade、b043-legacy、升级链 U | 合法 V3 底稿、V5 预期、V6 交付取 V5。原消息、版本、回执不增不改。错绑整事务回滚，未决和 6–8 旧空值不回填。 | 移除有证 |  |
| X05 · S03 | 旧核账词典 | 旧稿可重读，历史措辞无新约束 | tests/b043-audit.ts:38–49,395–396,1377–1385 对 builtin 再改写 | tests/b043-audit.ts 只读核对 --legacy-deliveries 与显式 --legacy-witness。旧输出按独立原件查，缺证不自证。保护作者免遭旧账改写或错误归责。 | H U · b043-completed-upgrade、b043-audit-semantics.test、49-aligned | 核账数据库只读，矛盾 audit_conflict、坏见证 witness_invalid、证据不足 insufficient_evidence 均非零。错库拒绝不等于库合格。 | 移除有证 |  |
| X06 · S15 | 缩短与个人定稿 | src/delivery.ts:22–54、packages/contracts/draft.ts:37–52、web/DraftActions.tsx:53–89 删尾猜版 | src/delivery.ts:33–47,115–144 与 web/DraftActions.tsx:98–114 改显式选择和预览 | 移除 contracts/draft.ts 的机械删尾与猜版。src/delivery.ts、web/DraftActions.tsx、EditDialog.tsx 按明确选择缩短、定稿、下载。作者决定哪一版算定稿，下载只给获准字节。 | H W · b041.test、b041-recovery.test、b041.browser、network-counterparty.test | 缩短确认 versions/files/progress/draft_actions/receipts 各 +1，messages +2。定稿只加决定、两条消息和回执，既有版本原样。 | 移除有证 |  |
| X07 · S15 | 缩短审计 | 旧删尾造成形态假设 | tests/b041-audit.ts:64–74 强制前缀，tests/b041.test.ts:73–89,265–276 固定指令及删尾预期 | tests/b041-audit.ts 取消前缀断言，以实际交付正文、长度、版本、许可摘要和本人决定核对。允许换开头和重组，保护作者采用更好表达的权利。 | H U · b041.test F48、b041-fixture、b041-audit | 非前缀预览及批准零交付。原受托确认一次，一版一回执。错误输出、错误授权、多增版独立副本拒绝。 | 移除有证 |  |
| X08 · S16 | 选底稿续写和比较 | packages/contracts/draft.ts:1–35 与 src/continuation.ts:28–36 猜版和机械改尾 | web/EditDialog.tsx:204–221,305–350、src/continuation.ts:71–130、src/difference.ts:3–53 为明确版本及差异 | src/continuation.ts、difference.ts 与 web/EditDialog.tsx 保留明选原版、文件和消息来源，去掉规则改尾。比较按两侧权限重建，避免用户选 V3 时误改 V5。 | H W U · b042.test、b042-recovery.test、b042.browser、network-supersede.test、b042-smoke | V5 头版选 V3 出 V6。确认的增量同缩短，比较零写，重放不动后续的 V7。 | 移除有证 |  |
| X09 · S17 | 只复核 | packages/contracts/review.ts:20–137、src/review.ts:60,112–145,215 和 web/SelectionReply.tsx:87,197 判意图拼回答 | src/review.ts:51–60,84–111,167–211、src/agent.ts:45–49、web/Review.tsx:137–149 为受限复核 | 移除 contracts/review.ts 等在线语义裁决。src/review.ts、agent.ts、web/Review.tsx 核对整稿或选句、获准资料和引用。逐项验证后首次保序去重，不允许助手把只复核变成写稿。 | H W · network-citations.test、network-process.test、network-direct.test、b043-evidence.test | 纯复核 reviews +1、messages +2、receipts +1、版本和文件 +0。引用 [1,0,1] → [1,0]，越界、非整数及空材料肯定拒绝。 | 移除有证 |  |
| X10 · S17 | 复核审计二次语义裁决 | tests/b043-audit.ts:18–79,146–149 旧词表 | tests/b043-audit-semantics.ts:26–135,193,263,710,894,938–1032 及 tests/b043-audit.ts:10–12,60–72,134–144,1433,1579–1589 调用比对 | 移除 tests/b043-audit-semantics.ts、expectedOutcome 依赖和速度断言。tests/b043-audit.ts 独立复算引用、上下文、完整答复和回执，不判断语言质量。保护用户选用不同助手的结果。 | H U · b043-audit-semantics.test、b043-audit-r2.test、b043-extra-audit.test | 只读核账零写入。合法双答按各自见证核，交换、错绑或追加版本须拒。语义需独立人工判断。 | 移除有证 |  |
| X11 · S03、S15、S16、S17 | schema 9 观察与核账 | 旧账按适用代际单读 | src/schema.ts:216–239,340–348 建四表。tests/b043-audit.ts:719–728,1294–1295 仅 7/8，tests/b041-audit.ts:9–18 固定表，tests/b042-audit.ts:78–85、tests/b043-browser-observer.ts:10–18 混计 | src/schema.ts 和 tests/b041-audit.ts、b042-audit.ts、b043-browser-observer.ts、b043-audit.ts 分代观察，不把技术记录算成交付。授权方有权追溯谁收到了什么。核账 51a2c123 已合入，Y11、Y12 待独立侧处理。 | H W U · b043-job-ledger.test、network-approval.test、b043-audit-semantics.test | 技术表 agent_history、agent_consent、agent_grants、agent_calls、agent_approvals 分列。委托生成新号待批新增一行决定，批准仅更新决定，无版本。 | 未解决 |  |
| X12 · S03、S15、S16、S17 | 摘要、许可与核账命令 | 旧协议须独立见证 | src/revision.ts:26–28、src/delivery.ts:16–18,60–65 与 tests/b03-audit.ts:59–60、tests/b041-audit.ts:62、tests/b042-audit.ts:62、tests/b043-audit.ts:1395–1397,1417,1524–1538,1552–1575 不齐 | tests/b03-audit.ts、b041-audit.ts、b042-audit.ts、b043-success.ts、b043-evidence.test.ts 由原输入和实收答复独算。保护用户的具体许可不被另一有效许可替换。已重跑严格许可与重放，整稿重签前后的核账约束见 Y11、Y12。 | H U · b043-success.test、b043-evidence.test、b042.test、b043-audit-semantics.test | 逐字替换十元组末项 true，改写九元组。复核旧 22 项，新加 citations/contextDigest/outputDigest。授权摘要取发送前实用原字节，重放不计新增。 | 未解决 |  |
| X13 · S02、S14、S15、S16、S17 | 夹具和旧编号要求 | 旧整理和定稿路径 | tests/service.test.ts:12–25、tests/workspace.browser.ts:163、tests/b02.test.ts:301 及 tests/b02-fixture.ts:23、tests/b041-fixture.ts:19、tests/b042-fixture.ts:24–26、tests/b043-fixture.ts:14–28 | tests/service.test.ts、b02-fixture、b041-fixture、b042-fixture、b043-fixture 在前置建稿用带标题 save，真实整理测试在进程替身边界。同步入口不自动整理。保护使用者明确选择和历史来源。 | H W · service.test、workspace.browser、network-process.test | 前置任务均单独建基线，不冒充整理。不同输出各一版一回执，失败时零误写。 | 移除有证 |  |
| X14 · S03、S15、S16、S17 | 改稿、复核及网页旧测试 | 旧内置、固定措辞、无预览提交 | tests/b03.test.ts:103,153–158、tests/b042.test.ts:14–44、tests/b043-success.test.ts:46–72，详见实现 L18 的意图、混合、浏览器和替身清单 | tests/b03.test、b042.test、b043-intent、meaning、mixed-r2 与浏览器改验明确动作、协议和批准。原对照留原树及 baseline/retired，模拟按固定结构回送，不做文本分类。保护作者免于被错误测试预期强改文案。 | H W · b043-intent.test、network-approval.browser、network-targets.browser、b043-cancel.browser | 拒绝、等待、取消均无交付。原始失败、裁定和新写分开记录。真实语义质量未测。 | 移除有证 |  |
| X15 · S01、S02、S03、S14、S15、S16、S17 | 现行契约与使用说明 | 指南旧例见附一、附二 | README.md:27,45,55,108,177,273,322–325,396,463,470–472、packages/contracts/index.ts:216–225,253–257、web/EditDialog.tsx:326 仍混旧能力 | README.md、packages/contracts/index.ts、web/AgentSettings.tsx 说明正式入口、安装与授权前提、停用、撤权、历史和复核范围。用户不必为读旧稿或原样保存开通外部助手。 | H W R · readme.mjs、network-consent.browser、network-direct.test | 空站未连接可原样保存，授权后另整理一篇，停用冷开重放。共 tasks/versions/files/messages/receipts 各 2、agent_calls 1、agent_consent 1、agent_approvals 0。 | 移除有证 |  |
| X16 · S02、S14、S15、S16 | 自由表达选择目标 | 原表 L66、80–81 和执行卡 S14 L24–31 要求口头指明任务或版本 | web/EditDialog.tsx:75 送固定选择，src/service.ts:219–223 明查标题，src/agent.ts:9–22 未见目标候选 | src/assisted.ts directory → 获准助手提议，web/EditDialog.tsx 和 Workspace.tsx 只对勾选目录发要求、标题与版号，不传原稿或 ID。用户自己消歧并选择，读回目标和版本，无自动执行。 | H W · network-targets.test、network-targets.browser | 最多八项，未授权零调用。建议一次调用，无稿表变化。丢响应原键复读。授权更换后重新勾选才新发。 | 保留有据 |  |
| X17 · S01、S02、S03、S14、S15、S16、S17、S18、S19 | 双向接入与身份 | 旧委托不含新增助手出站权 | src/server.ts:59–64 仅见 BC_AGENT_CLAUDE，src/native.ts:16–25,29–56,62–76 隔离环境，src/agent.ts:53–84、web/AgentSettings.tsx:44–64 的开关不证认证 | src/server.ts、native.ts、agent.ts、src/cli.ts、mcp.ts。用户 Agent 入站经业务工具，选配出站经独立进程。区分本人授权、站点认证和业务许可，防止密码泄露或无意计费。 | H W R · network-process.test、network-direct.test、network-counterparty.test、network-consent.browser | 未配置、未授权、路径替换无资料出站。直接业务操作零模型调用，失败无交付。S18/S19 只列后续边界。 | 保留有据 |  |
| X18 · S03、S15、S16 | 生成后本人批准 | 精确原文委托与概括生成许可的效力不同 | src/revision.ts:67–83,451–459 与 src/assisted.ts:62–65,105–115 可凭受托预览号走确认，生成后独立批准证据有缺口 | src/approval.ts、revision.ts、delivery.ts、continuation.ts、assisted.ts 和网页审批。受托只能见标识和状态，本人看完整候选后批准该号，原受托再确认。保护最终文案和本人决定。 | H W · network-approval.test、network-approval.browser、network-counterparty.test、network-supersede.test | 预览与批准各零交付。重签留旧决定，换号重批。确认 V+1、消息+2、回执+1。原键重放零增量。 | 保留有据 |  |
| X19 · S03 | 旧作业恢复和方法标识 | 父版旧留位、已受理或已交付须分流 | src/recovery.ts:15–49、src/revision.ts:18–22,336–346,398–425,499–513 仍有旧声明，查回可注入未证实正式接线，web/SelectionReply.tsx:461–468 有旧标签差异 | src/recovery.ts 只留可证的旧缓存与按原调用号查询。web/SelectionReply.tsx 保留原引擎署名。旧未决不能按缺行重绑或重发，保护已付出的调用与私密输入。 | H W U · network-legacy.browser、b043-recovery.test、b043-legacy、升级链 U | 状态查询不认领，可信缓存预览零新生成，头版不符或丢失绑定拒绝。正式入口没有旧模型查询器，未知保持待核对。 | 保留有据 |  |
| X20 · S01、S02、S03、S14、S15、S16、S17 | 共享边界、隐藏路径和依赖 | 旧站点与业务工具须保留 | src/cli.ts:4–17、src/mcp.ts:8–50、src/site.ts:13–52、src/storage.ts:61–71,115–151 和 package.json:10–36、pnpm-lock.yaml:7–42 无新增通用框架迹象 | src/site.ts、storage.ts、api.ts、client.ts、cli.ts、mcp.ts 和 package.json 保留站点、最小权限、WAL、备份、业务收据及入站工具。保护用户恢复权和数据边界，未建通用工具或编排层。 | H W U R · check-paths.sh、readme.mjs、network-direct.test、各升级脚本 | 失败回滚零交付。既有三端原键只交付一次。包、锁文件与两个比较点均无变化。 | 保留有据 |  |

## 查重与接口方向

I 日志含 4a2460d3、d7b1c1d8、ef742eaf 与本树逐路径检索、git diff -M --name-status、配置、脚本、协议、进程、网络、浏览器存储和 import 清单。相对前两交付比较点 package.json、pnpm-lock.yaml 无变更。未发现把已退役能力搬到新依赖、提示词例表、浏览器或通用代理层。具体变化按上表旧位置和 n11/from-parent 对照。

用户自己的 Agent 可按权从 src/cli.ts 或 src/mcp.ts 经 src/client.ts 到本站 HTTP。本人保留最终决定，受托助手只有有效精确委托才可独立确认已逐字批准内容或指定版本定稿。原生 Agent 的通用工具调用、搜索、文件处理、对话和记忆、继续会话、模型路由、编排没有在产品再建。逐项核查了工具注册、子进程、站点存储、网页会话和包脚本。业务操作列表、获准历史、同站下载与文本比较、私聊归档、身份会话和回执重放分别保证最小授权、原文件字节、原消息与恢复权，不承担通用搜索或语言推断。

可选反向连接由 src/server.ts → native.ts 启动，外发前先验授权与范围，写事务留位，锁外调用，提交再验身份、许可、代次、候选和版本。仅授权的整理、建议、语义复核、问答、改写、缩短、续写需要助手。无助手仍可手选、保存、逐字预览确认、定稿、追加、读取、对比和下载。预览只读候选，不能授予助手执行权。继续原生对话不能按 BotCamp 键找回，未知不重发。

logs/clis-agyclaude.log、clis-native.log 留有版本和接口证据。Claude Code 2.1.319 提供 --print、--json-schema、--tools 空集、--strict-mcp-config、--no-session-persistence、--bare。Codex 0.174.0、agy 1.6.1 的帮助未证明相同隔离组合。Gemini 本人环境创建目录受限已停止，独立成员另核 0.31.0。codex --version、codex exec --help、claude --version、claude --help、agy --version、agy --help 均退出 0。Codex 报 PATH 别名创建受限，未修改环境。gemini --version 和 --help 均退出 1，不重试。不假定任一入口已登录或免费。未使用 Orca 开发 Bot 替代用户助手。

BC_AGENT_CLAUDE 与 BC_AGENT_CLAUDE_AUTH_HELPER 只由本机站点启动者选配。工具与可信 helper 都要绝对可执行路径，helper 仅接受单一安全路径，不接受参数与 shell 扩展。路径或身份变更需重新同意。普通 OAuth 和 Keychain 登录不能视为 --bare 的认证来源。子进程无宿主环境和真实账号，独立临时 HOME、TMPDIR、工作目录与受限 PATH，关工具、MCP 继承、浏览器、扩展和会话持久化。仅合成替身进行禁网进程级测试。命令行声明和模拟成功均不足以证明真实认证。

同一构建的两种合法回复为“指定记录互相矛盾。”和“第二份资料验证未通过，第一份资料验证通过。两份记录相互矛盾，无法据此确认离线可用。”。对应引用可按 [0,1] 或 [1,0] 展示，资料未扩展。改稿“请先下载离线包”与“出发前，请在有网时下载离线包”在确认前不增版。用户可直接看到更具体的时间、条件和引用依据。样本只能证明透传能力和批准边界，不能推断真实助手回答质量。见 W 内 network-ui 与截图、N7 日志 79 的原始对照。

## 新发现与退修，按唯一编号并入原卡

表内数字为 logs/ 下的命令序号。每份日志含实际命令、原响应或断言、分母和退出码。失败用例与包含它的父测试可能分别计数，不能把测试总数当作缺陷数。

| 新增编号 | 原清单 | 原症状 | 修改与证据 |
| --- | --- | --- | --- |
| Y01 | X01、02、03、06、08、17、18 | 受托动作落库时跨过期限。63 只过 5/9，整稿续写与缩短的许可和预览期限 4 例误交付。66 批准、定稿 0/2。 | delivery、continuation、approval、assisted 和 revision 的回执及批准事务复核。64 为 9/9，67 为 124/124。N5 原独立 25/25 与真实等待 4/4 是阶段成绩。下节列 N9 新边界。 |
| Y02 | X03、11、18 | N7 停用助手遗留有效改写摘要，授权停用后预览与作业不符。N8 停用后错误被吞为 clarify。 | agent.ts 停用同时作废未交付改写和作业。revision.ts 将新旧授权代次分开，103 1/2 → 104 2/2，用户主动取消仍为 clarify。 |
| Y03 | X03、06、08、18 | N7 B 已受理但在途、报澄清或非法输出后 A 仍写入。89 原断言 3/3 实证误交付，90 新判据 6/24。 | 91 24/24、95 88/88、96 61/61。三类受理事务内令 A 失效。确认、重试和选区状态查询均 stale，B 不产生合法候选时无交付。 |
| Y04 | X08、14、20 | 手选进入私聊后切后台，取消遇取代时读取首次渲染的空任务。105 0/2。 | EditDialog 仅从当次请求读取目标，事件读取当前选择。109 对应 2/2，真实同会话竞争及旧号确认 409，双宽输入保留且可重开预览。隐藏事件由浏览器脚本触发。 |
| Y05 | X16、17 | 已返回建议和已失败建议换授权后仍复用原键。87、106 各 0/2。 | assisted.ts、Workspace、EditDialog 明确旧代失效，回到手选保留要求，重新勾选并明确发送才换键。88 10/10，109 对应 4/4。 |
| Y06 | X18、20 | 注销或自然过期后重登原摘要恢复旧预览。107 中含旧版已删行、生成在途与两进程，112 批准流程 0/3。 | service.ts 写锁下查重，注销 expires=0，不回收已用摘要；兼查 agent_calls、revision_previews 的裸摘要与首段。108 18/18，113 3/3。新令牌独立，旧摘要登记 403，注销凭据 401。旧站无任何留存事实的摘要不能反推。 |
| Y07 | X06、08、20 | N7 本人整稿缺范围的单段会话无法证明未被取代。 | 只对未交付本人无范围旧续写、缩短拒重览和确认，原会话可取消，已交付仍按当前权限重放。107→108 为格式对照，N7 真站由独立成员核。 |
| Y08 | X11、12 | B041、042 外围许可原号、实用委托和续写原键、要求、署名未独核，错站空账、错预览或响应矛盾可漏过。 | 83、84、110、124 原失败。86 41/41，111 31/31，125 74/74。b042-success 发送前采键与输入，客户端留确认号摘要，核账复算范围、状态和来源，旧无预览协议独核。 |
| Y09 | X01、06、08、17 | 整理未知或整稿确认遇旧代已撤回且新代可用，旧号持续 disconnected。121 双宽 0/4。 | 123 9/9 中四条重新授权对照。旧号 stale 后才解锁，新请求必须由本人操作，不借重试自动重新生成。 |
| Y10 | X10、11、12 | 原核账对合法资料改归、取消、许可删除、同代助手变更和会话范围的部分对照有误。 | 已合入原独立成员 51a2c123 两文件增量。140 中的技术账和历史定向核验通过。其报告局部 Y01 对应本表 Y10，原编号 Y01 仍为期限。 |
| Y11 | X11、12、18 | A 已签 ready 基线，同一预览号转普通取消时出现不可能的期限，三类未检出。 | 148。只改隔离副本。相同号不重签不得另改期限，明确取代另记 -1。已交 Dev，未改独立判据。 |
| Y12 | X06、08、11、12、18 | 本人整稿 P1→P2 合法重签再被新要求取代，旧 P1 基线误拒。 | 149。续写、缩短各一笔合法取代及一笔主动取消。原进程数和零交付均符合。独立核账第 2188 行，已交 Dev。 |

### Y01 补测

最小复现为 node --test --test-name-pattern="client grant must" tests/network-approval.test.ts。以合成时钟和临时 SQLite 触发器在 INSERT receipts 前推进 20 秒至该笔授权到期，真实本机 HTTP，助手仅固定协议返回。N9 原版 120 退出 1，4 条全部错误交付。123、126 退出 0。随后全文逐字段比较 tasks、versions、messages（含 assigned）、files、progress、receipts、grants、approvals；撤回到期点之后同键仍拒，授权不被改签。

| 动作 | 旧版错误增量，依次任务、版本、消息、文件、进度、回执 | 助手次数 | 修正后 |
| --- | --- | --- | --- |
| 受托整理 submit | 1 / 1 / 1 / 1 / 1 / 1 | 1 | 403，八表原样，未完成调用不重发 |
| 备注 note | 0 / 0 / 1 / 0 / 1 / 1 | 0 | 403，八表原样 |
| 追加 append | 0 / 1 / 1 / 1 / 1 / 1 | 0 | 403，八表原样 |
| 改归 move | 0 / 0 / 0 / 0 / 2 / 1，错误改变归属 | 0 | 403，归属与原回执不变 |

四项共用 src/service.ts 的 write。明确动作由 execute 回滚；整理外调后由 assisted 在原写事务回滚。许可到期和原子提交同时受检。其他路径各自复核，选区在 revision.expiry，续写在 continuation，缩短和定稿在 delivery，生成结果批准在 approval.stillValid，复核在 review.concludeSubmission 对动作、底稿、各资料逐一核权。126 含三类生成各 3 个回执边界、批准与定稿到期、三类复核权限到期、直接保存时临时会话到期。122 为原来拒绝被归为 unavailable 的回归，123 返回 unauthenticated。到期与故障注入为可控模拟，不等同现场时钟或真实模型。

### 事务与用户可见结果

B 持久受理前拒绝、提前取消、同键冲突、同文重放、只读问答、复核和回滚不挤掉 A。A 先交付只按现权重放。整稿本人 session_digest 由会话摘要和任务、底稿、预期头版数组的摘要组成。版本唯一关联来源消息和文件，另验传入 ID。有效精确委托固定一个键，续写与缩短不串用。受理时把同范围异要求的未交付旧调用置 cancelled，expires=-1，清空 proposal。选区按原会话、范围及头版段绑定，终态负期限表示取代；仅对 value_digest 为空的终态区分提前取消与受理后取消，不把历史零值当证据。

三个业务入口的实际进程见 H 的 tests/network-supersede、network-counterparty、network-process、b03-recovery。双进程并发同键同文 16 路一交付十五重放；同键两文各半一交付七重放八冲突；异键同头一交付十五 stale；独立会话先各获预览，再一交付十五 stale。核对 V6 唯一、原字符、新消息两条、回执一张。授权等待、拒绝、取消、写入回滚和重放零新增交付，回执丢失仍查原键。15 秒等待未缩短或放宽，进程外等待不持写锁。纯复核只增一复核两消息一回执。

本人可在本人设备之间核对同一具体候选后按摘要批准，不可用失效令牌。原助手按原授权和执行会话确认；预览号本身不授予权限。受托已精确获批的逐字替换与指定版本定稿保留原途径。旧未决只复用已存在的结果，不能因无记录补造授权。新授权恢复时需明确发送，不自动重跑未知调用。

## 历史对照与差异

对历史原件仅核已交还的 aligned/manifest.json 及四站各自的 legacy-deliveries.jsonl。49-aligned 退出 0，清单 43c0ab766769e6a4910497ccecf95f48b4a6b1ab82ab2fd9c6fb744bc040c745，站点 4、记录 12。v4-fresh 和 v5-fresh 各三笔为旧程序现场独立客户端证据，含重复第二处和选区末尾。两 archive 各一笔内置、直接、模型，来自原始请求及预封存整库回读，不等于独立输出见证。按 Dev 分工未重开四站原库。其逐站完整、缺证、错绑和迁移故障验证由原迁移成员交回，本记录不先行认定。

站号取 health.site，发送前取请求键、九元组、底稿文件、偏移和受托实用许可。回执按 receiptId、versionId、消息、回复及 resultRevision 对齐，交付前后凭本人 task.read 分别读取底稿与交付正文、文件名、附注及历史署名。旧 4/5 原引擎按原记录，不能用结果稿反推或重跑词典。旧未决、历史模型、单快照缺证与实证矛盾分开。离线核账的 --legacy-deliveries 清单、--legacy-witness 实物和正式基线后 success.jsonl 互不代替。缺证或冲突用例按预期报错仅说明检出，不能说该库通过。

### 原失败不覆盖

01、13、14、17、18、23、25、29、33 等保留断联还会本地生成、旧整稿/选择假设、认证模式、提示与本人批准等阶段红例。旧语义预期只供追溯，既不驱动生成也不充当审核。03 名称含 red 但实际退出 0，02 和 04 退出 2。所有原命令和退出码见下表日志，不将工具错误算业务失败。

N3 的 37 无界面 280/519、44 浏览器 136/141、45 升级 78/113。N4 的 57 无界面 346/570，失败 223、取消 1，56 浏览器 140/141。无界面中 219 项直接在旧 b043-audit.ts:720 拒绝 schema 9，另 3 项经子进程，同一根因；语义速度断言为原独立范围 tests/b043-audit-semantics.test.ts:793，未由产品方修改。混合授权超过 60 秒仅在并行首跑取消，62 单跑 3/3 仅作定位。Chrome 失败是嵌套导出内 git 路径，65 单跑 1/1，N6 70 查真实仓库根。N5 68 为定向，均未计成整套通过。

已交回的独立补丁 network-facts/audit-network-facts-6098aaee.patch SHA-256 9049b48dc23b99e55fda7d8a061a88e1b81c13e1a9f0f94748ad3aab0b875cd7。71–73 的检查中过宽检索触及测试中的缺失断言，退出 2；应用检查在真实写入前已成功。74 单独核删除语义模块、成品 e0eb0ff7 / 564c7289、无产品导入，退出 0，未二次应用。75 的 Node 24 SQLite 空原型差异按原型保留全部字段逐项严格比，76 保留确切审计错误类别。

N7 无界面 586/589，三条技术账判据偏差在 78 留证，浏览器 141/141，升级 113/113，空站 1/1。N8 无界面 623/624，停用助手拒绝码退回 103→104，浏览器 149/149，升级 113/113，空站 1/1。N9 无界面 650/650，浏览器 153/153，升级 113/113，空站 1/1。N9 全量之后另加 120、121、122、124 的业务边界，不把早期全绿当作覆盖新增条件。

## 复核与限制

主集成配置 gpt-6.3-astra ultra，子成员按调度配置，未取得独立遥测者的实际型号和档位未知。按现行施工约定先查重，codebase-design 确定业务与原生 CLI 边界，tdd 按公开入口先留红，diagnosing-bugs 用表前后差、同键和受理顺序排除重复生成，code-review 以 4a2460d3 为固定点开展独立审查。N7、N8 记录见 n7/、n8/ 下 standards.md、spec.md。N9 见 n9/standards.md 和 n9/spec-partial.md，后者记录已交三条观察和平台终止原文。平台停止的审查没有重试、改派或以自测代签，Spec 无最终结论，后续树不能沿用旧双轴结论。

旧强制清理和受限动作保持停止。仅本机合成站、独立目录和端口。公开测试脚本负责各自生成的站点、连接、临时 HOME 和浏览器退出。保留本轮树、独立索引、日志、截图、历史导出和原件，未动他人证据。未操作真实账户、私人站点、用户数据、真实模型、费用、推送或部署。核账新增项、同树历史黑盒回交、CLI 黑盒、复核缺口及冻结由 Dev 另核；此前的 n4-6bf393f1 和 n5-6098aaee 只代表早期树。

N4 的旧日志 58 曾在提取包名时出现 sed 表达式错误，外层命令仍为 0。保留其原输出，不把这一次检索视为完成。后续 59、60 及本树 I 提供更正后的清单。

## N11 两文件核账合并与现场核验

N10 旧版自测与本版分列。n10/CLEANUP.md 为阶段留档，127–135 对应 668/668、157/157、113/113、1/1。N11 应用前核对 .evidence/B043-audit-3ca4333a/verify-n10-3dc43aca/HANDOFF.md 与唯一差异 audit-rework-n7-to-n10.patch，SHA-256 51a2c1239b219397539e3b9a28e0679b96f9cea1fc355345a7d1dddcb2f365e7。成员报告配置 gemini-4-neon xhigh，实际运行档位无独立遥测。未采用其 N10 分母作为 N11 成绩。

136 与 137 分别验证隔离索引应用及主工程应用。tests/b043-audit.ts e0eb0ff7 → 315d1645，tests/b043-audit-semantics.test.ts 564c7289 → 34ae410a，完整摘要、导入和退出码均在原日志。语义模块仍为删除，未复用产品逻辑。独立索引、物理内容与导出再次逐字节对齐见 150。139 复查包、入口与退役路径。主索引和治理不变，未提交。

N11 的无界面 H 第 1055–1059 行涵盖严格许可摘要与旧账证明、task.choose、授权后重签、改归资料、失败作业、取消翻转、会话留行。第 1713、1715 行起追溯 N7 的三条旧原始红例。第 2056–2071 行四笔到期，2099 行客户端实际等候 15150 ms、同期写 3 ms、进程共 3 次、复核回执 2 条、撤权迟到交付 0。U 第 79、273、276、439、601、636、663、689 行含原始交付链、旧错账、WAL 事务、DDL 回滚、两个隔离恢复和首次打开争用。R 空站原样保存与助手整理各一笔，2 任务、2 版、2 文件、2 消息、2 回执、1 次助手进程、零批准、零复核、零改稿。

浏览器 W 第 747、749、770、772 行记录两组不同助手输出。检查 n11/screens/network-approval/375/approve.png 可见受托要求、完整底稿和拟交付正文，批准与拒绝分开，批准不直接生成新版。n11/screens/network-targets/1440/renew-organize.png 显示旧授权变更，保留两行原输入且需本人明确重新整理。355 张图已列摘要。公开入口全绿与下列自有额外联测分开。

### 对照方法与原始结果

均从 n11/run 执行。145 为 node --test "$N/before-confirm.mjs"，1/1。事前封存后走 HTTP → CLI → 冷开 MCP，核账原 0、换号副本 1、原 0。144、146–149 均为 node --test "$N/n11/文件名"。144、146、147、148 接 pnpm start 的禁网进程替身，149 在真实本机 HTTP 上用固定协议和可控时间，未对原库或其他成员证据作变更。

| 日志与文件 | 原始结果 | 可证结论 |
| --- | --- | --- |
| 144 linked-history.mjs | 0/1，退出 1 | 起初假设资料改归后仍可重放，实际 forbidden。src/review.ts 的个人资料必须仍归原任务。改归不影响原记录在写入时是否合法。 |
| 146 linked-active-scope.mjs | 0/1，退出 1 | 只有注销前活会话基线，末态丢整行仍返回 0。此时从端点不能区分早期物理删除。 |
| 147 linked-snapshots.mjs | 0/1，退出 1 | 补留注销后基线再删除或复活，CLI 和直接 API 均正确检出。随后发现保留预览号、期限换为 1000 却未拒。 |
| 148 linked-deadline.mjs | 0/1，退出 1 | Y11。已知取代终态后的四组改值均拒。仅 ready 基线，同号合法原期限 0，+1ms、早于创建、NULL 也均退出 0，缺少同号不换期限的判别。 |
| 149 resign.mjs | 2/4，退出 1 | Y12。两类重签后主动取消均过。先重签再取代时，单库和 P2 基线均通过，P1 基线误拒两组。 |

148 的额外分项为两个原始获准引用顺序 [1,0,1] → [1,0]，复核 +1、消息 +2、回执 +1、调用 +1、稿版 +0；移动资料和移回各回执 +1、进度 +2。A 已在 B 进程尚未返回时被取代，B 澄清只留技术记录。冷开改归未还时复核读取与重放拒绝，移回后原回执同文重放。总计 3 次进程。独立副本删同意、删批准表、删注销留行、复活该行、翻转已取证的取代、丢改归回执、调换引用顺序均由 CLI 退出 1 和 API audit_conflict 检出，每笔再读原库为 0。这七项通过没有抵销该脚本最后的红例。

### 单库可证范围

同一摘要若在两次采集间注销、按原期限恢复再注销，仅有两端快照无法还原瞬时切换。N7 未交付本人整稿仅单段会话时不能自行补底稿范围，须保留原客户端操作证据。整稿 B 提前取消与在途取消都可能只留下 cancelled 和空输出，须用持久受理、处理中快照或独立进程见证辨先后。已有 A 取代终态基线可检出终态篡改。孤立旧代次没有过程记录时也不能证明助手身份从未变更。不可将这些场景归为已经独证。

## 原编号反查

未映射的原卡仅记本次排期。S18、S19 在 X17 出现仅为后续边界，不声称实现新增授权系统或外部连接。原表描述按编号保留。

| 原卡 | 名称 | 核销引用 | 生效处置 | QA |
| --- | --- | --- | --- | --- |
| S01 | 建立产品、入口、权限和故障基线 | X15、X17、X20 | 冻结待证，复核契约与跨环境差额 |  |
| S02 | 统一站点、身份与许可边界 | X01、X13、X15、X16、X17、X20 | 冻结待证，存量与 PG 另验 |  |
| S03 | 选区改稿与成功回执同事务提交 | X03、X04、X05、X11、X12、X14、X15、X17、X18、X19、X20 | 冻结待证，跨库和真机另验 |  |
| S04 | 移动 MCP 跨节点授权与撤权 | 无 | 拟做 |  |
| S05 | 设备暂停立即阻断派发 | 无 | 拟做 |  |
| S06 | 发帖与回执原子提交 | 无 | 拟做 |  |
| S07 | 让一次投递可追查 | 无 | 拟做 |  |
| S08 | 首条 PG 热路径消除同步等待 | 无 | 拟做 |  |
| S09 | 附件经同一授权入口读回 | 无 | 拟做 |  |
| S10 | 一次业务提交产生一条可靠事件 | 无 | 拟做 |  |
| S11 | 后台任务崩溃后接管与回放 | 无 | 拟做 |  |
| S12 | Redis 通知与掉线补读 | 无 | 拟做 |  |
| S13 | 人和 Agent 共享额度与停止通道 | 无 | 拟做 |  |
| S14 | 把同一私聊里的要求归到正确任务 | X02、X13、X15、X16、X17、X20 | 冻结待证，补附件与完整归属 |  |
| S15 | 交稿即用和个人定稿 | X06、X07、X11、X12、X13、X14、X15、X16、X17、X18、X20 | 冻结待证，补附件及完整交稿 |  |
| S16 | 从旧稿续写并与真实底稿比较 | X08、X11、X12、X13、X14、X15、X16、X17、X18、X20 | 冻结待证，补附件与云端 |  |
| S17 | 只复核，不改稿 | X09、X10、X11、X12、X13、X14、X15、X17、X20 | 冻结待证，新资料审批联 S19 |  |
| S18 | 同一台电脑从设置或聊天接入 | X17 | 仅局部接线冻结待证，B05 设备接入仍属排期 |  |
| S19 | 按任务审批读取与花费 | X17 | 仅局部接线冻结待证，B05 文件与额度仍属排期 |  |
| S20 | 主助手分工且只给实际贡献者署名 | 无 | 拟做 |  |
| S21 | 断连后只恢复缺少的步骤 | 无 | 拟做 |  |
| S22 | 拉黑即时作用于双向关系和共同群 | 无 | 拟做 |  |
| S23 | 邀请收件箱与陌生人首条私信 | 无 | 拟做 |  |
| S24 | 手动建群与邀请进已有群 | 无 | 拟做 |  |
| S25 | 消息操作栏和附件真实写入 | 无 | 拟做 |  |
| S26 | 群置顶与个人提醒档位 | 无 | 拟做 |  |
| S27 | 只有本人明确点名才在群里公开回答 | 无 | 拟做 |  |
| S28 | 群里私问，选稿后亲自发送 | 无 | 拟做 |  |
| S29 | 收藏原消息并在失权时隐藏内容 | 无 | 拟做 |  |
| S30 | 把单条收藏插入未发送草稿 | 无 | 拟做 |  |
| S31 | 转发准确版本并核对收件人 | 无 | 拟做 |  |
| S32 | 限定群聊与跨页找回稿件 | 无 | 拟做 |  |
| S33 | 长期偏好和私人记忆的生命周期 | 无 | 拟做 |  |
| S34 | 从成果提炼专属助手 | 无 | 拟做 |  |
| S35 | 切换、交接、编辑和删除专属助手 | 无 | 拟做 |  |
| S36 | 创建与试跑定时任务 | 无 | 拟做 |  |
| S37 | 计划启停和外发单独撤销 | 无 | 拟做 |  |
| S38 | 定时结果、静默和补做对账 | 无 | 拟做 |  |
| S39 | 私聊顶部按真实使用进度开放 | 无 | 拟做 |  |
| S40 | 会议与本人承诺的私下提醒 | 无 | 拟做 |  |
| S41 | 从摘要起草、逐条发布与单帖私聊 | 无 | 拟做 |  |
| S42 | 把指定稿件作为固定副本发布 | 无 | 拟做 |  |
| S43 | 从空账号或交稿建立私人作品集 | 无 | 拟做 |  |
| S44 | 访客问答、回看与主页介绍确认 | 无 | 拟做 |  |
| S45 | 从主页联系本人或关注 | 无 | 拟做 |  |
| S46 | 根据实际共同工作找回搭档 | 无 | 拟做 |  |
| S47 | 举报与人工复核结果 | 无 | 拟做 |  |
| S48 | 分享助手和添加独立副本 | 无 | 拟做 |  |
| S49 | 跨页面搜索与精确回跳 | 无 | 拟做 |  |
| S50 | 手机带回需求，由本人决定何时匹配 | 无 | 拟做 |  |
| S51 | 寻找期限和持续补查 | 无 | 拟做 |  |
| S52 | BotRank 先过滤权限再召回和排序 | 无 | 拟做 |  |
| S53 | 解释为什么推荐及谁核实过 | 无 | 拟做 |  |
| S54 | 跳过、暂停推荐及逐项恢复 | 无 | 拟做 |  |
| S55 | 老搭档按本次需求重新参与 | 无 | 拟做 |  |
| S56 | 代聊授权与对方可见预览 | 无 | 拟做 |  |
| S57 | 回看双方原话与本人接手 | 无 | 拟做 |  |
| S58 | 双方合计八轮即停止自动协商 | 无 | 拟做 |  |
| S59 | 私人信息按字段和对象另行批准 | 无 | 拟做 |  |
| S60 | 私人文件预览、下载与逐人撤权 | 无 | 拟做 |  |
| S61 | 先聊再推荐与只找人两条完整旅程 | 无 | 拟做 |  |
| S62 | 条件变化、即时机会和每日简报 | 无 | 拟做 |  |
| S63 | 双方私下决定是否认识 | 无 | 拟做 |  |
| S64 | 条件建群与每个人的会话入口 | 无 | 拟做 |  |
| S65 | 暂停认识新人，恢复时重算 | 无 | 拟做 |  |
| S66 | 找到人后收尾，再找另开一轮 | 无 | 拟做 |  |
| S67 | 账号、设备会话、同步与导出 | 无 | 拟做 |  |
| S68 | 私人记忆中的资料核对与导入 | 无 | 拟做 |  |
| S69 | 归档 · 圈子与圈规兼容保护 | 无 | 归档不派工 |  |
| S70 | 自由协作与个人任务 · 无双人项目门槛 | 无 | 按条件评估 |  |
| S71 | 归档 · 历史商务记录兼容保护 | 无 | 归档不派工 |  |
| S72 | 可选部署 · 跨区域授权与中继 | 无 | 按条件评估 |  |
| S73 | 可选平台 · 系统分享、深链与离线恢复 | 无 | 按条件评估 |  |
| S74 | 旧站点迁移、核账与反向恢复 | 无 | 拟做 |  |
| S75 | 管理、治理与部署权限 | 无 | 拟做 |  |
| S76 | 个人版首版范围与本地恢复验收 | 无 | 拟做 |  |
| S77 | 云标准版无粘性与故障切换 | 无 | 拟做 |  |
| S78 | 单区容量、匹配质量和灾备实测 | 无 | 拟做 |  |
| S79 | 受控试点与正式放行 | 无 | 拟做 |  |
| S80 | 按数据决定是否接 Kafka 或拆服务 | 无 | 按条件评估 |  |

## 原始命令目录

各日志开头为执行命令或前置时间与命令，末段为退出码和分母。未报告退出码的日志只作过程记录。阶段子集可能与全量重叠。

| 日志 | 实际结果 |
| --- | --- |
| logs/01-offline-red.log | 0/2，失败 2，取消 0，退出 1 |
| logs/02-api.log | 2/2，失败 0，取消 0，退出 2 |
| logs/03-formal-red.log | 2/2，失败 0，取消 0，退出 0 |
| logs/04-type.log | 退出 2 |
| logs/05-build.log | 退出 0 |
| logs/06-joined.log | 16/16，失败 0，取消 0，退出 0 |
| logs/07-delay.log | 4/4，失败 0，取消 0，退出 0 |
| logs/08-auth.log | 5/5，失败 0，取消 0，退出 0 |
| logs/09-cancel-ui.log | 45/45，失败 0，取消 0，退出 0 |
| logs/10-type.log | 退出 2 |
| logs/11-b043.log | 15/15，失败 0，取消 0，退出 0 |
| logs/12-next-check.log | 退出 0 |
| logs/13-old-semantics-red.log | 1/57，失败 56，取消 0，退出 1 |
| logs/14-screen-red.log | 0/2，失败 2，取消 0，退出 1 |
| logs/15-screen.log | 2/2，失败 0，取消 0，退出 0 |
| logs/16-check.log | 退出 0 |
| logs/17-order-red.log | 0/2，失败 2，取消 0，退出 1 |
| logs/18-auth-mode-red.log | 4/6，失败 2，取消 0，退出 1 |
| logs/19-auth.log | 10/10，失败 0，取消 0，退出 0 |
| logs/20-build-screen.log | 2/2，失败 0，取消 0，退出 0 |
| logs/21-mixed.log | 39/41，失败 2，取消 0，退出 1 |
| logs/22-test.log | 3/6，失败 3，取消 0，退出 1 |
| logs/23-auth-replay-red.log | 1/2，失败 1，取消 0，退出 1 |
| logs/24-auth-replay.log | 2/2，失败 0，取消 0，退出 0 |
| logs/25-suggest-red.log | 0/4，失败 4，取消 0，退出 1 |
| logs/26-choose.log | 0/4，失败 4，取消 0，退出 1 |
| logs/27-types.log | 退出 0 |
| logs/28-suggest-green.log | 4/4，失败 0，取消 0，退出 0 |
| logs/29-approval-red.log | 0/3，失败 3，取消 0，退出 1 |
| logs/30-approval.log | 3/3，失败 0，取消 0，退出 0 |
| logs/31-approval-types.log | 退出 0 |
| logs/32-approval-adverse.log | 14/14，失败 0，取消 0，退出 0 |
| logs/33-direct.log | 0/2，失败 2，取消 0，退出 1 |
| logs/34-peer-measure.log | 1/2，失败 1，取消 0，退出 1 |
| logs/35-peer-retry.log | 2/2，失败 0，取消 0，退出 0 |
| logs/36-approval-all-types.log | 退出 0 |
| logs/37-n3-headless.log | 280/519，失败 239，取消 0，退出 1 |
| logs/38-two-process.log | 4/4，失败 0，取消 0，退出 0 |
| logs/39-paused-red.log | 0/1，失败 1，取消 0，退出 1 |
| logs/40-paused-consent.log | 4/10，失败 6，取消 0，退出 1 |
| logs/41-paused-consent.log | 10/10，失败 0，取消 0，退出 0 |
| logs/42-ui-legacy-red.log | 0/1，失败 1，取消 0，退出 1 |
| logs/43-ui-legacy-green.log | 1/1，失败 0，取消 0，退出 0 |
| logs/44-full-ui.log | 136/141，失败 5，取消 0，退出 1 |
| logs/45-upgrades.log | 78/113，失败 35，取消 0，退出 1 |
| logs/46-b03-soled.log | 1/4，失败 3，取消 0，退出 1 |
| logs/47-b03-raw.log | 4/4，失败 0，取消 0，退出 0 |
| logs/48-cite-red.log | 0/3，失败 3，取消 0，退出 1 |
| logs/49-aligned.log | 退出 0 |
| logs/50-cite-green.log | 3/3，失败 0，取消 0，退出 0 |
| logs/51-ui-resume.log | 2/2，失败 0，取消 0，退出 0 |
| logs/52-live-red.log | 0/1，失败 1，取消 0，退出 1 |
| logs/53-live-green.log | 3/3，失败 0，取消 0，退出 0 |
| logs/54-corrupt-red.log | 0/1，失败 1，取消 0，退出 1 |
| logs/55-cite-strict.log | 30/30，失败 0，取消 0，退出 0 |
| logs/56-n4-browser.log | 140/141，失败 1，取消 0，退出 1 |
| logs/57-n4-headless.log | 346/570，失败 223，取消 1，退出 1 |
| logs/58-cleanup.log | 退出 0 |
| logs/59-inventory.log | 退出 0 |
| logs/60-cleanup.log | 退出 0 |
| logs/61-readme.log | 1/1，失败 0，取消 0，退出 0 |
| logs/62-n4-auth-repro.log | 3/3，失败 0，取消 0，退出 0 |
| logs/63-receipt-red.log | 5/9，失败 4，取消 0，退出 1 |
| logs/64-receipt-green.log | 9/9，失败 0，取消 0，退出 0 |
| logs/65-n4-legacy-root.log | 1/1，失败 0，取消 0，退出 0 |
| logs/66-decision-red.log | 0/2，失败 2，取消 0，退出 1 |
| logs/67-decision-green.log | 124/124，失败 0，取消 0，退出 0 |
| logs/68-n5-focused.log | 170/170，失败 0，取消 0，1/1，失败 0，取消 0，退出 0 |
| logs/69-inventory-n5.log | 退出 0 |
| logs/70-n6-nested.log | 1/1，失败 0，取消 0，5/5，失败 0，取消 0，退出 0 |
| logs/71-audit-input.log | 退出 2 |
| logs/72-premerge.log | 退出 2 |
| logs/73-merge.log | 退出 2 |
| logs/74-audit-exact.log | 退出 0 |
| logs/75-prototype-red.log | 6/10，失败 4，取消 0，退出 1 |
| logs/76-outer-red.log | 13/14，失败 1，取消 0，退出 1 |
| logs/77-n7-build.log | 退出 0 |
| logs/78-n7-headless.log | 586/589，失败 3，取消 0，退出 1 |
| logs/79-n7-browser.log | 141/141，失败 0，取消 0，退出 0 |
| logs/80-n7-upgrades.log | 113/113，失败 0，取消 0，退出 0 |
| logs/81-n7-readme.log | 1/1，失败 0，取消 0，退出 0 |
| logs/82-inventory-n7.log | 退出 0 |
| logs/83-outer-review-red.log | 25/30，失败 5，取消 0，退出 1 |
| logs/84-client-red.log | 0/3，失败 3，取消 0，退出 1 |
| logs/85-outer-review-green.log | 40/41，失败 1，取消 0，退出 1 |
| logs/86-outer-rerun.log | 41/41，失败 0，取消 0，退出 0 |
| logs/87-ui-red.log | 0/2，失败 2，取消 0，退出 1 |
| logs/88-ui-verify.log | 10/10，失败 0，取消 0，退出 0 |
| logs/89-s03-boundary.log | 3/3，失败 0，取消 0，退出 0 |
| logs/90-retire-red.log | 6/24，失败 18，取消 0，退出 1 |
| logs/91-retire-green.log | 24/24，失败 0，取消 0，退出 0 |
| logs/92-types.log | 退出 0 |
| logs/93-stale-ui-red.log | 0/6，失败 6，取消 0，退出 1 |
| logs/94-stale-ui-green.log | 6/6，失败 0，取消 0，退出 0 |
| logs/95-s03-correct.log | 88/88，失败 0，取消 0，退出 0 |
| logs/96-next-check.log | 61/61，失败 0，取消 0，退出 0 |
| logs/97-n8-build.log | 退出 0 |
| logs/98-inventory-n8.log | 退出 0 |
| logs/99-n8-headless.log | 623/624，失败 1，取消 0，退出 1 |
| logs/100-n8-browser.log | 149/149，失败 0，取消 0，退出 0 |
| logs/101-n8-upgrades.log | 113/113，失败 0，取消 0，退出 0 |
| logs/102-n8-readme.log | 1/1，失败 0，取消 0，退出 0 |
| logs/103-disconnect-red.log | 1/2，失败 1，取消 0，退出 1 |
| logs/104-disconnect-green.log | 2/2，失败 0，取消 0，退出 0 |
| logs/105-hidden-red.log | 0/2，失败 2，取消 0，退出 1 |
| logs/106-renew-red.log | 0/2，失败 2，取消 0，退出 1 |
| logs/107-session-red.log | 0/18，失败 18，取消 0，退出 1 |
| logs/108-first-fix.log | 18/18，失败 0，取消 0，退出 0 |
| logs/109-ui-green-old-count.log | 6/7，失败 1，取消 0，退出 1 |
| logs/110-continuation-red.log | 11/17，失败 6，取消 0，退出 1 |
| logs/111-continuation-green.log | 31/31，失败 0，取消 0，退出 0 |
| logs/112-approval-red.log | 0/3，失败 3，取消 0，退出 1 |
| logs/113-approval-green.log | 3/3，失败 0，取消 0，退出 0 |
| logs/114-n9-build.log | 退出 0 |
| logs/115-inventory-n9.log | 退出 0 |
| logs/116-n9-headless.log | 650/650，失败 0，取消 0，退出 0 |
| logs/117-n9-browser.log | 153/153，失败 0，取消 0，退出 0 |
| logs/118-n9-upgrades.log | 113/113，失败 0，取消 0，退出 0 |
| logs/119-n9-readme.log | 1/1，失败 0，取消 0，退出 0 |
| logs/120-grant-edge-red.log | 0/4，失败 4，取消 0，退出 1 |
| logs/121-renew-flow-red.log | 0/4，失败 4，取消 0，退出 1 |
| logs/122-local-expiry-red.log | 0/1，失败 1，取消 0，退出 1 |
| logs/123-edge-green.log | 9/9，失败 0，取消 0，退出 0 |
| logs/124-scope-red.log | 36/48，失败 12，取消 0，退出 1 |
| logs/125-scope-green.log | 74/74，失败 0，取消 0，退出 0 |
| logs/126-grant-coverage.log | 54/54，失败 0，取消 0，退出 0 |
| logs/127-n10-build.log | 退出 0 |
| logs/128-inventory-n10.log | 退出 0 |
| logs/129-n10-headless.log | 668/668，失败 0，取消 0，退出 0 |
| logs/130-n10-browser.log | 157/157，失败 0，取消 0，退出 0 |
| logs/131-n10-upgrades.log | 113/113，失败 0，取消 0，退出 0 |
| logs/132-n10-readme.log | 1/1，失败 0，取消 0，退出 0 |
| logs/133-n10-byte-check.log | 退出 0 |
| logs/134-n10-presend.log | 1/1，失败 0，取消 0，退出 0 |
| logs/135-n10-witness.log | 退出 0 |
| logs/136-n11-check.log | 退出 0 |
| logs/137-n11-apply.log | 退出 0 |
| logs/138-n11-build.log | 退出 0 |
| logs/139-inventory-n11.log | 退出 0 |
| logs/140-n11-headless.log | 670/670，失败 0，取消 0，退出 0 |
| logs/141-n11-browser.log | 157/157，失败 0，取消 0，退出 0 |
| logs/142-n11-upgrades.log | 113/113，失败 0，取消 0，退出 0 |
| logs/143-n11-readme.log | 1/1，失败 0，取消 0，退出 0 |
| logs/144-n11-linked-history.log | 0/1，失败 1，取消 0，退出 1 |
| logs/145-n11-presend.log | 1/1，失败 0，取消 0，退出 0 |
| logs/146-n11-linked-active-scope.log | 0/1，失败 1，取消 0，退出 1 |
| logs/147-n11-linked-snapshots.log | 0/1，失败 1，取消 0，退出 1 |
| logs/148-n11-linked-deadline.log | 0/1，失败 1，取消 0，退出 1 |
| logs/149-n11-resign.log | 2/4，失败 2，取消 0，退出 1 |
| logs/150-n11-byte-check.log | 退出 0 |
| logs/151-n11-witness.log | 退出 0 |
