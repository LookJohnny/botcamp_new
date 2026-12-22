# B04.3 实用许可与丢响应记账独立复核

本轮只做同卡开发侧隔离验证。Orca 派工 task-redacted，独立成员 Codex，settings.configured 与 settings.runtime.source=admitted 均显示 gpt-6.3-astra、ultra，见 logs/worker.json。没有启动其他成员。使用 tdd 封存预期和红例，diagnosing-bugs 缩至回执一格差异，code-review 由本人分别按文档和实际实现核对。按 AGENTS、Dev、当前任务及 F52、S17、S03 执行。只测本机 127.0.0.1 合成站点，Node v24.23.0，依赖取本机现有安装。未触及主仓内容、暂存、治理、旧证据或在途补丁。

按最新指令仅交回确定性授权与落库核查。下列实跑均完成于停测指示前，旧行为仅作历史实证，不作语义判定、冻结或验收结论。

## 发现

1. 第 23 树逐字改稿的原成功账和交付后单快照无法独证当时实用 G2。G1 与 G2 同一主体、助手、用途、原键、原输入、代次 0、期限，公开 HTTP 逐次签发，两笔均获批。预览 G2 和另行确认均实际成功。V3 有两处相同原句和一个 emoji，按 UTF-16 只替换第二处，预期头版 V5，写成 V6。17 张表逐行核对，预览仅加 1 条 revision_previews，交付后不保留该条，也没有改写作业。总增量为版本、文件、进度、回执、revisions 各 1，消息 2，复核 0。原站未改，植错副本只改 receipts 行 6 的 grant_id。DDL、行数、另外所有字段均相同，完整性与外键正常。
2. 同一预置站点的两条真实分支分别合法使用 G2 或 G1。两支共同的压前快照、主体、键、输入相等。请求和响应中各自新生成的标识可以不同。对同一交付的单格植错前后，旧账 15 项逐字相同，快照仅 hashes.receipts 和 editGrants[0].grantIdHash 不同，两项都来自当前回执。完整压前清单显示两份等效许可，当前回执无法证明当时客户端发送了哪份。原封存 G2 指纹前缀 bc0bc98f9f85，另一份 74f82d9f2872。两笔互换方向都实测。独立保存的同笔待确认绑定、交付后原始基线、客户端原许可指纹均有辨别力。真实内置与模拟改写另有原作业可比对，单字段替换即出现作业与回执矛盾。
3. 第 26 树客户端同一独立夹具 27/27 符合新预期。真实 HTTP 确认提交后，由一次性回环代理截断整份 200 响应，消费端未读到响应内容。冷开 CLI 以 G1 重试得 conflict，G2 首次取得 replayed=true，记 1 行。MCP、HTTP 再试及再次冷开均不重复。已保存成功行、已有基线和共享集合各自挡住重复。其他回执不挡本笔。新客户端不能代替尚未合入的审计。第 25、26 树随附旧审计仍接受缺字段的原账，拒绝正确带字段的新账。
4. 第 26 树 tests/b043-success.ts 中 planEdit 在调用时以 UTF-8 对请求 grantId 取摘要并保存输入预期，响应只补交付标识并核对任务、原键、底稿、预期头版与交付版号，主体沿用调用方预置值。它要求调用方在请求发出前传实用原对象、保留匹配的请求和预期、共享 knownEdits，并在重启后从基线和已保存行重建。它没有持久化客户端状态，不能从受托响应自行还原或鉴别 G1/G2。单元字节对照以带空白、组合字符与 emoji 的值检查原字节，不把这种输入说成公开接口签发的许可。已审批实际许可均另用真实 HTTP 测。

## 原树实证

| 旧审计输入 | 原库 | 单格互换副本 |
|---|---|---|
| 逐字单快照或预览前差量 | 0 接受 | 0 接受 |
| 预览前加旧成功账 | 0 接受 | 0 接受 |
| 同一笔 pending 加旧账 | 0 接受 | 1 audit_conflict，976 行 |
| 交付后原始基线加空账 | 0 接受 | 1 audit_conflict，1307 行 |
| 预览前加正确 grantIdHash | 1 audit_conflict，1534 行 | 1 audit_conflict，1534 行 |
| 内置或模拟改写单快照 | 0 接受 | 1 audit_conflict，1419 行 |

1534 行对原库正确新字段也拒绝。单靠该拒绝无法确认它识别了错绑。预览前仅一份的单许可曾独立核对完整清单，同笔 pending 也已单独封存。原二十三树上均未实现显式兼容模式。

- run-full23-xGcIiO/ 内 results.jsonl 记录各阶段、逐表增量及调用。bindings.tsv 列 10 笔实用许可和回执，checks.tsv 列 205 条核账结果，replay.tsv 列 156 个请求，summary.log 汇总。六条单笔分支加一组合成混合账，含 8 笔受托、2 笔本人、1 次复核、1 次主动撤权。成功行仅由发送前请求、预期正文及成功响应生成。事后另用 Python 只读库对照。
- 默认 136 组的 CLI 与 audit 分类一致，93 组还实跑单独 reconcile。相符 102 组，包括 43 组接受、59 组按预期分类拒绝。其余 34 组中，19 组缺字段被接受，13 组合法新账被拒，2 组混合缺字段被报冲突。相符的拒绝包括旧版按额外字段一概拒绝的情况，不能据此判定已支持新契约。另 69 组兼容命令全部在未知参数处报 witness_invalid，直接传 legacyJournal 也没有启用兼容语义，观察到 22 接受、47 冲突。均列未支持。总脚本因此返回 1。
- 冷开 14 个副本，每个端 52 个请求，HTTP、真实 CLI、stdio MCP 各 24 个 completed、19 个 forbidden、9 个 conflict。原库 G1 重试 409、查状态 403，G2 原回执重放及查状态均 200。互换后反转，连原作业已可证明冲突的改写副本也按当前回执响应。此为受控离线变更后的观察，未见正常业务路径会产生该单格变更。撤销实用许可后无权，撤销另一份后实用许可仍可重放，换助手后两者均拒。授权表或助手表以外未改变。全部冷开重放前后 17 表逐行相同，生成与查询均为 0，无受托正文。整轮可见 2 次内置生成及 2 次模拟生成，无模型查询和外部调用。
- run-red-l2LMTd、run-base22-T6Tb0Y 与 run-retest-TkeaAw 保留两版最小对照。二十二与二十三树最小 40 条 checks.tsv 字节相同，默认 26 条有 5 条偏差，另 14 条兼容尚未支持。各检测脚本退出 1，独立复核 summary.py 退出 0。首轮 run-minimal-PeKaPP/err 另保留夹具诊断，SQLite 只读打开可产生共享内存及零字节 WAL，原夹具拒绝任何旁文件而退出 1。随后只修正自有旁文件检查，停服确认无非空 WAL、完整性通过、逐表一致。原失败和先验均保留。

## 客户端红绿

| 树及目录 | 最小 probe.mjs | 完整 cross.mjs | 独立 Python 复核 |
|---|---|---|---|
| 25，twenty-fifth | run-loss-BecbU2，13/22，退出 1 | run-full-WdJJkz，18/27，退出 1 | 退出 1，首次重放漏记 |
| 26，twenty-sixth | run-loss-LxZToC，22/22，退出 0 | run-full-vFPGlt，27/27，退出 0 | 退出 0，逐笔与原库相符 |

两版脚本逐字相同。独立客户端先于随树客户端封存，见 EXPECT.md、EXPECT-2e2df2783325.md、twenty-fifth/EXPECT.md、twenty-sixth/EXPECT.md 和 logs/client-seal.txt。两版均逐字段复现原 10/10 笔，包括同一输入 G1/G2 不同许可摘要，调用后修改请求对象不改变先取值。第 25 树对所有 replayed 无条件跳过，真实丢响应后首次返回仍是 0 行。九项差异含无共享已知集合能力的控制项及重复收到同一非重放成功响应的模拟项，不代表九次真实丢稿。

第 26 树完整实跑首张找回回执指纹前缀 7f8b8e695393，发送前 G2 指纹前缀 a0e2386c9255。独立 SQL 核对原授权、主键、原键、原消息、回复、版本、来源、选区、原文和完整正文。独立复算可见同目录 offline.tsv。混合站实跑三笔受托逐字、内置、模拟和一笔本人，另有真实复核与撤权。先后交付的响应按模型、复核、撤权、本人、逐字、内置次序送入账本，四笔 edit 行按 receiptId 对齐，受托均 16 项、本人 15 项，复核 authorityHash、撤权行保持原结构。复核与撤权行由独立客户端记录，planEdit 对这些响应不生成改稿行。预览、撤回、撤回后再确认、歧义请求、错许可均无新增成功行。混合站计量从已完成取消的基线开始，四次交付及一次复核合计版本、文件、进度和 revisions 各 +4，消息 +10，回执 +5，作业 +2，复核 +1。模拟生成 1 次，查询 0 次，其后四次重放均零新增。每份 results.jsonl 分列旧审计的真实退出码。另用新导出复跑 twenty-sixth/run-client-nBJ0X3，27/27，退出 0。

## 独立核账接口及先验变化

provenance/EXPECT.md 先行，provenance/blackbox.mjs 在原夹具外覆盖实际 CLI、audit(file,before,options)、reconcile(before,after,journal,options) 和可用时的 classifyAuditError。默认严格不传第 4 参。显式兼容时，成功快照 legacyJournalProvenance 与独立 reconcile 返回的证据需按 receiptId 一一对齐。12 个预期兼容成功场景共 14 条需要证明的历史改稿，覆盖 pending 绑定、完整预置清单唯一以及两项都能独证的情况。未造旧版恢复事实，不能以 baseline_recovery_binding 冒充其他证据。

- 第 26 树 provenance/run-retest-9pc7L8 是停测指示前已完成的结果。239 组由原 205 组、24 组新增授权时序及 10 组无效见证优先级组成。独立原始账本检查 12 笔，退出 0。检测脚本退出 1。默认 155 组 CLI 与 audit 结果一致，114 组符合目标类别，再核无见证的单独 reconcile 及返回证据后 101 组符合。差别为 12 组旧 reconcile 成功返回 undefined，没有新接口要求的空数组，另 1 组传无效见证同时缺字段，CLI 已拒绝而单独 reconcile 仍接受缺字段。其余 41 组 CLI 分类偏差均保留。84 组兼容命令均在 1568 行报未知参数，明示未支持，没有一组据此通过。旧版没有 classifyAuditError，日志的旧直接调用观测按公开 category 或原断言错误标出，不能代替新分类函数。
- lateG1、lateG2 均先封存一份 G1，后发等效 G2，再分别用 G1 或 G2。两站单快照均接受，旧单授权基线做增量或加旧账都在 1502 行拒绝，授权清单不变条件已被打破。重新封存两许可后，该版仍接受缺字段旧账。当前回执、撤掉其中一份或只看剩余许可不能补足历史证据。受控无效见证仅使用自建非数据库文件。错字段、错误正文和错误 pending 等有可证冲突时应优先报 audit_conflict；正确强字段叠加无效见证的目标为 witness_invalid，旧版在字段比较时就误拒为 audit_conflict。
- 客户端实用许可与服务端授权是两项不同判断。预置授权与当时的批准、主体、范围、代次、时效约束决定能否办理。独立请求记录、预存同笔绑定、回执、作业、版本和消息才能按各自证据强度说明请求和最终交付。当前权限只决定此刻能否再读取或重放。证据存在歧义时保持缺证，不能以现权倒推历史。

## 覆盖与收尾

按 msg-redacted 和新版《BotCamp 施工与技能约定》停测后，只复核项目文件和已有授权证据，未再启动任何站点、追逐新树或补丁。共享技能可读，追加用 codebase-design 核对模块接口。最小分工是客户端先记实际发送依据并按回执去重，BotCamp 独立校验授权、引用、版本、预览、确认与事务，离线核账仅比对已封存请求和可查证落库事实。自然语言理解、语义复核和改写由获准助手承担。助手不可用或依据不足须说明限制、保留输入和明确操作。既有模拟样本只证明受控返回值与交付的对应关系，不能独证真实助手是否理解、访问了哪些材料、使用哪个模型、原始输出或结论是否正确。开发成员型号不代表产品接入。无新接入或语义验收。

已完成的精确树和命令记录如下。父版为 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0。四份独立 Git 导出验证的审计 blob 均为 a96d49bd820fac75d2a9e2cd575a606c4e19fb45。二十二与二十三树各 115 项，二十五与二十六树各 117 项，后二者只差 README 与两份客户端文件。明细见 logs/cleanup-blobs.txt、logs/diff22.txt 及 twenty-sixth/logs/diff.txt。树对象本身不记录提交父子关系，父版按派工指定。每次终端均先加载规定环境并确认物理根与 Git 根，临时资源独占。只保留以下历史复跑记录，不在当前停止服务的约束下执行。

```sh
source $BOTCAMP_ENV
cd ../../../..
cd .evidence/B043-legacy-migration-codex/equivalent-5528e10b
# 22/23 原测分别为 minimal 与 full，实测均为 1，独立 summary.py 均为 0
node evidence.mjs v22 run-base22-T6Tb0Y minimal
node evidence.mjs v23 run-full23-xGcIiO full
# 下列复跑入口自行从精确树导出至新目录，对应停测前记录
zsh rerun.zsh 5528e10be1fed2844ff7106d66cadac4d54010a1 minimal  # 1
zsh twenty-sixth/client.zsh e5874cb4486240bcbe5bc8b47c88e791440814f0 cross  # 0
zsh provenance/blackbox.zsh e5874cb4486240bcbe5bc8b47c88e791440814f0 full  # 1
# 下列命令为已完成的独立只读离线复核
python3 twenty-sixth/verify-client.py twenty-fifth/run-full-WdJJkz  # 1
python3 twenty-sixth/verify-client.py twenty-sixth/run-full-vFPGlt  # 0
```

各新目录下运行 node probe.mjs tree 新目录、node cross.mjs tree 新目录，实测码见上表和各目录 exit。历史 Node 原始命令中的站点目录已存在且不可覆盖，复跑入口一律另建目录。未执行依赖含强制清理的随树测试，独立夹具直接导入原始客户端模块。原二十二树 208 条校验及本轮 57 条客户端封存校验均原样通过。进程和站点均已正常关闭，临时导出和受控植错副本已清理。按要求保留自建合成原站和原账，私有目录请勿外发，查看脱敏 results.jsonl、checks.tsv、bindings.tsv、replay.tsv 和 offline.tsv 即可。清理记录见 logs/cleanup.txt。无下级成员。未读取在途审计、他人原失败或 QA 题，未测新审计最终版、真实助手与语义质量、云端或 PG、并发压测及 UI，未登录、付费、推送或部署。
