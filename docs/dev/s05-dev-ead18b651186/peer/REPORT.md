# S05 固定基线双进程取证

仅 Dev 自测资料。工作根目录 ../../../..。任务 task-redacted，临时成员 ref-redacted。Orca agent read 本会话派工行原文为 `Configured model=gpt-6.3-astra effort=ultra. If asked, quote these settings without guessing.`，见 settings.txt。没有独立的平台推理运行时回执，不推断其他成员档位。没有继续派工。

## 边界及查重

- 依次读根准则、Dev、当前任务。开工及收尾时任务卡 SHA-256 均为 02d96e95772997f193909e53909778577dd816466750471a3e44c86977c87075，main 和 HEAD 为 98e7166a190db83f119c0b7f0bfc030d76882893，树 4e427e5c3beb69a765ab4fac8a7d4884449893ff。baseline.txt 列开工改动及 Git blob。并行状态另存 concurrent-status.txt。所有代码结论来自 git archive 固定提交，verified.txt 记录逐文件哈希核对。只读现有依赖，无项目源码、索引、工作树、构建或提交写入。
- 对照原执行卡、验收记录 69–75、追加用例索引 42、路径核对 12/142/151/189/275、施工指南事务边界 87 和 S05、生效清单第 6 行、团队约定。旧 tests/architecture-runner.test.ts 是缺失项。基线已有 tests/network-site.ts、network-process.test.ts、network-renew.test.ts 和 driver.ts 可复用。现有用例侧重同键、授权撤销、迟答以及预览过期，未提供设备租约。
- duplicates.txt 核对当前四个本地命令路径及原始资料散列。版本和接口来自本卡所附离线 cli.log、subcommands.log，未运行任何真实助手。Claude Code 2.1.319 单次结构化执行和后台 stop，Codex 0.174.0 remote-control 与 queue，agy 1.6.1 remote-control/pair/unpair，Gemini CLI 0.31.0 非交互及会话管理。只复用现有授权 Claude Code 路径和隔离边界。上述能力不管理本站跨进程业务写入顺序、机主授权与交付资格，无须复制会话、停进程、队列、配对、推理或语义回退。无新重复实现待删。
- 使用 tdd 技能从任务卡指定的业务入口取反例，scope.txt 列观测边界。使用 orca-cli 核对本人配置和交接。未接触真实数据、远端、外部模型、生产、付费、正式压测或 QA。

## 复现与结果

在本机新终端先加载项目环境。每条命令自行导出固定基线，使用 Node v24.23.0、临时 HOME、无凭据替身、独立临时目录和随机回环端口，运行结束清理。保留本目录全部脚本才能复现。

```sh
source $BOTCAMP_ENV
cd ../../../..
zsh $TMPDIR/bcs05-c59199c4.dsNWPyXL/run.zsh pause
zsh $TMPDIR/bcs05-c59199c4.dsNWPyXL/run.zsh leases
zsh $TMPDIR/bcs05-c59199c4.dsNWPyXL/run.zsh controls
```

| 最终复跑原始证据 | 退出码 | 实测 |
|---|---:|---|
| 05-repeat-pause.log | 1 | 2/2 红。B 已收到未完成 HTTP，A 探测独立暂停，B 才收到最后一个字节。共同契约 28 个操作中只有 agent.info/configure 管助手。示例 device.pause 返回 400 invalid，整理、改写各启动 1 次替身。A 没有受理，不能据此称已受理后仍派发。 |
| 05-repeat-leases.log | 1 | 2/2 红。实际表、字段列在日志。两路 processing 都无执行租约。替身收到 stdin 后两台站点的 Date.now 同步前移 24 小时再放行。整理产生 1 个新版本和 1 张新回执，改写状态查询已是 unknown 却仍生成 ready 候选并交付预览。另一服务及重启后仍取回同一结果，均只有 1 次调用。时钟跳变只用作缺失截止校验的反例，不代表实等 24 小时、指定 24 小时租期或已测试真实过期租约。 |
| 05-repeat-controls.log | 0 | 7/7 绿。两路各覆盖先停助手授权再完整收包，零领取、零启动、重开双服务仍拒绝。两路分别覆盖在途同键重试、HTTP 发起、CLI 停授权、stdio MCP 查看或请求、受托者不能停、再启授权代次 1→2→3、迟答与重放无新增交付。另两例在委托过期等号处均返回 forbidden，整理调用仍留 processing，改写取消。另有一例按 B 领取提交 → A 撤销助手授权 → 放开 trace，原调用仍启动替身 1 次，迟答 disconnected，无新增回执或候选。它已在撤权前领取，不能误归为撤权后新领。 |

早期 01-pause 的父进程等待 IPC close，两个服务已退出，手动停止仅该测试进程并清理，退出 1，作为夹具故障排除。改等 exit 后 02-pause/03-leases 退出 1，04-controls 的首批 5 项退出 0。最终以 05-repeat 三组和各自 .exit 为准。脚本语法及 fixtures.sha256 校验通过。执行端使用 src/native.ts 真实 execFile 及 /usr/bin/sandbox-exec 拒绝网络与站点文件读取，helper 只会失败，脚本检查 HOME、无 BC_/KEY/TOKEN 及受限参数，按固定回复返回。未测试真实模型。两个独立 Node 服务进程同站 SQLite WAL，第三个进程只读观察。重开指两服务均关闭再启动新进程，独立只读观察连接保留。未声称断电恢复。

## 基线落点及竞态

| 文件与符号，行号按 98e7166a | 应复用或防止遗漏 |
|---|---|
| packages/contracts/index.ts:3–7,43–97，src/api.ts:21–58，src/client.ts:8–32，src/cli.ts:4–17，src/mcp.ts:9–51 | 真实 HTTP、CLI、stdio MCP 共用契约。MCP 目前枚举全部 input，禁止把执行端领取、续租、确认或设备凭据作为普通业务工具自动公开。受托助手不得代机主操作，机主 b 也不能改 a 的已有绑定。 |
| src/site.ts:13–19 identify，src/service.ts:66–89,105–136,199–249,287–338，src/delivery.ts:69–85，src/review.ts:85–107,177–221，src/continuation.ts:72–104，src/revision.ts:29–42,67–86 | 复用真实 token 与未过期 session、对象 owner、助手/epoch、grant 状态与过期、版本及请求摘要。review 还逐份检查稿件和资料许可。区分账号、执行者、设备和调用所有者。助手受托执行按业务 owner 绑定，不能仅凭 actor 选设备。授权复检应覆盖 logout、switch、grant.revoke、授予到期、资料失权和版本变化。 |
| src/agent.ts:70–125 preference/permission/recordCall，src/schema.ts:216–247，src/native.ts:17–65 | agent_consent.generation 是账号授权，停用会清候选和撤销在途。assistants.epoch 是任务助手，draft_actions.generation 是定稿。指纹只标记可执行文件和 helper，不能当机主、设备凭据或确认。agent_calls.expires 在草稿预览使用，包含 -1 终态哨兵。revision_jobs.created+30 秒仅影响状态展示，原生 60 秒超时也不等于执行租约。按 call_id 单独关联设备、绑定代次、执行凭据、租约截止和控制顺序。 |
| src/assisted.ts:68–141,148–211,214–238 assisted.step/inspect，src/agent.ts:45–48 requestCandidate | organize、continue、shorten、review、choose、ask。BEGIN IMMEDIATE 下检查并 recordCall，提交后才执行。phase=cancel 可在没有派发时占键，勿把所有 recordCall 算成领取。返回后在 156–161 先提交 ready 再递归交付，期间可发生暂停、解绑或撤权。ready 消费、ask/choose 直接响应、草稿预览再签、确认和异常后同键恢复均须防旧代次越权。inspect 先拒绝会导致 processing 留存，勿把它直接当活跃执行。 |
| src/revision.ts:314–425,449–498,501–618 advance/revise/step/publish，src/approval.ts:18–75,78–91,94–158 | rewrite 额外关联 revision_jobs、revision_previews。首次 reserve/supersede、recordCall、插入 job 必须与成功领取同事务，拒绝须全回滚。511–538 提交与 CLI 之间可停顿。554–611 在缓存 replacement 前复检，未授权结果不得写 ready。旧预览续签、本人审稿/决定、委托确认和最终回执须保持同一代次，不能凭当前 consent 复活。已有历史回执优先按业务许可复用。原样保存、直接替换、历史查询和旧 lookup 不应新领。 |
| src/storage.ts:115–155，src/schema.ts:249–365 checkSchema/upgrade，tests/b04{1,2,3}-audit.ts、各升级用例、wal-shutdown.test.ts | 跨进程站点使用短 BEGIN IMMEDIATE 事务排序，远程调用和等候置于锁外。读取确认须防 WAL 旧快照，可参考 approval.ts 的 data_version。若升版要纳入旧版 9 的升级入口、快照和结构校验，避免重放原 network DDL。老客户端不应悄悄忽略暂停继续派单，降级先停派并保留控制记录。 |

## 接入后可复用的反例

- 保留 fixture.mjs、peer.mjs、double.mjs、pause.mjs、leases.mjs、inflight.mjs。run.zsh 专门固定修前版本。集成时从获准的独立集成副本运行 Node，并用 S05_ADAPTER 指向本地绝对路径，接真实边界。按最终绑定方式补 peer.mjs 中 start 所需参数。不要为测试暴露外部租约入口。当前无正式接口，不提供虚假成功适配器。
- pause.mjs 的 bind(f)、pause(f) 返回实际绑定与控制响应，pause 返回 {status,body}。assertPausedWithoutAck 在放行 B 前验证受理已提交且无执行端确认，assertNoClaim 同独立执行账本核对。还需由真实执行侧按设备、控制序号和代次确认，验证旧确认、重复确认与读取状态不会冒充当前确认。
- leases.mjs 的 lease(f,key) 从实际领取结果读 until，renew(f,lease) 走真实受限续租边界返回 {ok}，assertExpired 复核未获续租、旧回调和重放无交付。建议另用 until−1 测有效续租、until 和 until+1 断言拒绝，续租不能复活租约。只读 db 仅取证。时钟前移采用同站共享测试时间，未改系统时间。
- inflight.mjs 为集成模板，已 node --check，未接入运行。覆盖两条路径各自取消、解绑、暂停再恢复，检查旧续租、迟答、同键重放、历史不变、非机主解绑失败、旧凭据拒绝与新任务按生效代次执行。所需适配函数见各调用点。建议形成真实对照，分别仅替换 session、设备、租约持有者、call_id、控制代次或读诊断权限，合法对照先能续租，再断言每一处不匹配均拒绝。
- 站点控制与领取以同一权威写入提交顺序判定。控制先提交时检查状态后零新领，即使设备尚未确认。领取先提交时单列真实在途、执行启动和结果，不能用受理冒充执行确认或程序终止。暂停不代请求取消。每次续租、结果写入及交付前，在持锁后重新取时并检查权限、绑定、调用状态、所有者、租约与代次，检查条件更新影响行数。确认窗口和执行租期各自独立，历史已交付回执不得重复执行。

没有测试集成版、真实设备确认、稳定的设备凭据路径、过期租约实际续租接口、UI、升级回退、整套回归或压力验收。仅回交 Dev。
