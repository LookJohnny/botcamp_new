# B04.3 第十树 · 旧 v8 单段会话与取消历史

**本次结论**　九树两条真实历史均复现迟到 A 误写 V6。十树同样的两条路径均返回 HTTP 409 stale，原因短语为 Uncertain Preview，保留 V5 且业务零增量。扩展 19 组逐字 A、2 组曾生成的改写 A 全部符合先验。再从三个精确树全新导出复跑一次，结果一致。本范围内未发现需退修的差异。

## 身份、版本与边界

Orca 任务 task-redacted，派发 ctx-redacted。Codex 独立复核，未继续分派。worker-show 的 configured、runtime 均为 gpt-6.3-astra / ultra，runtime 来源 admitted，见 logs/dispatch.txt。可核实到平台接纳设置，未独立测量底层推理执行。核对当前 AGENTS.md、team/Dev.md、team/当前任务.md、F52、S17、S03，依据 msg-redacted 与 S03 R07、R15–20 判断。

- 父版 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 只核对对象。单段 v8 的真实签发方用 7cca40e7a04d80a2472e488ae9d710d8327d8b0c，共 102 文件。
- 九树 67b32f69f2bda22e08940a174f274bff88e32600、十树 4782d3e79b773593743d533e7a92618696c7562e 各 112 文件。git archive 单独导出，逐文件 Git blob 与清单一致，九至十树的 b043 审计相关文件均未变。见 logs/trees.txt、logs/exports.log。未执行独立审计。
- 本机 Node v24.23.0，已安装依赖，127.0.0.1 隔离动态端口。真实建站、重开、登录凭据、HTTP、公用客户端、只读独立 SQLite 观察。只用合成身份和正文，模拟适配器计数。无直接改库或产品补丁。旧 A 来自 V3 表情后的第二处重复句，当前 V5。B 为不同键，除所标差异外同主体、许可、代次、会话、任务、底稿、预期头版、文件、偏移和原句。明确请求后单独确认。
- tdd 先验在 EXPECT.md，原九树红例在 logs/red-nine.jsonl。diagnosing-bugs 的拆分对照在 PREDICTIONS.md 与 REWRITE-EXPECT.md。code-review 的规格与规范复核见下。保留全部先验及旧证据。

## 逐项结果

下表中“交付 A”均为 HTTP 200 completed，提交一次、冷开同键仅重放。“歧义”均为 HTTP 409 stale / Uncertain Preview，“失效”均为 HTTP 409 stale / Stale Revision。每个被挡的 A 在新键 C 发出前均无增版、消息、复核或回执增量。表中样本名对应 logs/compat-01.jsonl 每行的 name，最后两行对应 logs/rewrite.jsonl。

|样本|手工期望|实测|
|---|---|---|
|old-early、old-accepted|旧 B 提前取消、预览后取消均歧义|两路均歧义，同毫秒相同正期限。前者并发两请求均被挡|
|old-early-rewrite|改写在预览前取消，无作业，歧义|歧义，零生成零查询|
|old-nochange|九树原样返回再取消，有生成作业可证，失效|空串和 0 变为 NULL 和 0，原 failed 作业匹配输入、头版及原调用，A 失效。模拟生成一次|
|new-early|新提前取消保留 A|NULL 和 9007199254740990。两进程一交付一重放，回执相同|
|new-accepted|新受理后取消让 A 失效|NULL 和 9007199254740991，失效|
|new-nochange|新改写原样返回后取消属已受理|空串和 0 变为 NULL 和 9007199254740991，失效。模拟生成一次|
|before-early、before-accepted、before-marked|B 可证早于 A，保留 A|三组均交付 A。前两组正期限与 A 相等，第三组受理取消标记早于 A|
|same-instruction、same-instruction-marked|同要求换键不挡 A|九树与十树 B 均交付 A|
|first-duplicate、other-session|另一选区或另一会话不挡 A|第一处同文、原本人新会话均交付 A|
|single-b-early、single-b-accepted|B 也仅单段，范围不可证，不挡 A|两组均交付 A|
|replaced-negative|被取代 B 保留负号，A 失效|B 重复取消仍 409 stale，负值不动，A 失效|
|single-a-cancel|明确取消 A 后不可交付|重复取消 200 cancelled，旧确认 422 clarify，新键成功|
|already-delivered|旧 A 已交付，按现权重放|旧版确实提交 V6，十树仅重放同一回执，无额外写入|
|rewrite / same=false|A 先生成，九树 B 异要求确认前取消，旧 A 重新预览及确认均歧义|两次 409，累计仍仅一次生成。用户主动新键 C 才产生第二次，冷开重放不再生成|
|rewrite / same=true|改写同要求换键，A 可复用结果|A、B 各生成一次，A 返回原预览 ID，确认和冷开重放均无新增调用|

**计账**　主矩阵每组对 B 经九、十、十树三次冷开重复取消，比对整行和作业未变化。无权对照均 403 forbidden，同键异文在确认前后均 409 conflict。拒绝阶段按 versions、files、messages、reviews、receipts、revisions、progress 的增量为 [0,0,0,0,0,0,0]。每组最终唯一交付后为 [1,1,2,0,1,1,1]。实际读回检查 V6 来源 V3、选区外文字和回执。主矩阵还逐行核对 V1–V5 未变和 V6 所选位置，冷开 schema 8、WAL、integrity_check ok、外键异常 0。两组并发用同库两个 Node 进程和不同回环端口并发提交，未控制操作系统调度次序。四组同毫秒对照临时固定进程 Date.now，仅覆盖 A/B 创建，未手改存储。其余用正常时钟。21 组共 6 次显式模拟生成、0 次查询，实际重复请求及冷开重放均无自动生成。

## 规格与规范复核

- 九树旧直改的两种取消同样只留 NULL 和普通正期限，A 单段与新三段不会直接相等。九树没有回看同槽历史，两条最小红例均 200 completed，各增 1 版、1 修改和 1 个该键回执。十树 src/revision.ts 307–345 先查现权、已交付、会话、代次、原输入、预览 ID 和终态，再由 268–287 用完整输入补足 A 的选区条件并比对 B。相同行次序反向和同毫秒对照支持该路径，未用 UUID 或相同时间推断先后。
- src/revision.ts 206–230、249–260 在终态 NULL 下区分两个安全整数。旧普通期限与 0 都不能单独证明受理。零值对照另有可核实的真实生成作业。重复取消仅在原值非 NULL 时写新标记。两类新写经九树冷开并重复取消后仍能被十树正确读取。旧终态不回填，负值取代保留。九至十树范围 src/revision.ts、src/api.ts、src/client.ts、web/SelectionReply.tsx 的 git diff --check 退出 0。
- 本机 HTTP/1.1 仍按既有 JSON 返回 stale。src/api.ts 7–15 的短语经真实 src/client.ts 8–24 重试后得到 uncertain 或 stale。web/SelectionReply.tsx 216–240 的同底稿分支对应“无法确认旧预览是否仍有效，请重新预览后确认。”。此处仅核对源码和 HTTP 客户端。浏览器输入保留及渲染未实跑，丢失 HTTP 原因短语时源码回退通用提示。

## 命令、退出码和清理

项目根目录可执行 `zsh .evidence/B043-legacy-migration-codex/tenth/rerun.zsh`。脚本先 source 环境并核对路径，在本目录唯一新子目录重建三个固定导出，保留新日志，结束后移除本轮临时副本。实跑退出 0，二次证据见 retest-EEgwZa/ 和 logs/rerun.log。

|初次执行|退出码|证据|
|---|---:|---|
|node red.mjs nine|1，预期红|logs/red-nine.jsonl|
|node red.mjs ten|0|logs/red-ten.jsonl|
|node compat.mjs|0|logs/compat-01.jsonl|
|node rewrite.mjs|0|logs/rewrite.jsonl|
|python3 verify.py logs|0|logs/verify.log|

每次运行的 .exit 和 .err 单独保留。核算脚本要求红例确有 V6、修改、回执，避免将设施失败当作红例。运行日志未保存完整凭据、正文或完整摘要。首轮及复跑的服务、数据库连接、并发子进程均关闭，子进程退出 0。临时合成站点、令牌、数据库、导出均已移除，无强制清理，见 logs/cleanup.log。只留本证据目录内的先验、脚本、脱敏日志与报告。

本次只核对旧 v8 单段及取消编码。未做 6/7 跨会话、整套迁移矩阵、受托矩阵、独立审计合入后复验、CLI/MCP、浏览器、真实模型、正式压测或 QA 验收。未动主仓、索引、治理或既有证据。
