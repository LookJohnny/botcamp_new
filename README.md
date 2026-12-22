# BotCamp 本机开发站

**项目导航**　[完整施工包](BotCamp-整合施工包/) · [开发顺序](docs/handoffs/开发顺序/BotCamp-开发顺序.md) · [当前任务](team/当前任务.md) · [验收和压测](docs/qa/README.md) · [全部资料](docs/README.md)

**开发快照**　S07 改稿重试追踪，采集于 2026-12-22 22:31:17 +0800。尚未完成独立验收。[返回主分支](https://github.com/LookJohnny/botcamp_new) · [S05 验收版本](https://github.com/LookJohnny/botcamp_new/tree/1e6cc8016600d233459b68fcaac7034bc1840cad)

这是仅供本机合成数据使用的开发站。服务只监听 `127.0.0.1`，同一进程提供 React 页面和业务 API。不要把站点、目录或登录码发布到公网。设置 `NODE_ENV=production` 会拒绝建站和启动。

## 从空站开始

使用 Node 24、pnpm 10.34.9 和本机 Chrome。依赖已安装时从检查开始。首次安装依赖使用 `pnpm install --frozen-lockfile`，缓存齐全时可加 `--offline`。

```sh
pnpm check
pnpm build
export BC_DATA="$(mktemp -d)/site"
pnpm site:init
pnpm start
```

记下所选目录和服务打印的回环地址。默认地址为 `http://127.0.0.1:4317`，可用 `PORT` 换端口，设为 0 可自动选择空闲端口。访问 `GET /api/v1/health` 核对站点编号。重开时再次指定相同的 `BC_DATA` 并执行 `pnpm start`。没有设置时默认使用 `.local`。`pnpm site:init` 只用于路径尚不存在的新站，已有站点不要重建。`pnpm dev` 先构建再启动。

开发身份 a、b 各有独立的私聊空间，reader、writer、none 为受限助手身份。macOS 本人可在私有终端用 `pbcopy < "$BC_DATA/a.token"` 复制本次合成站的开发登录码，在网页点击「进入我的 Agent」。用后清空剪贴板。不要把站点文件、令牌、会话信息或助手配置贴进消息、截图、日志和 Git。本人通过 `session.open` 建立临时会话，退出时用 `session.logout` 注销。每次登录须生成全新的随机会话令牌。登记与查重同事务执行，已登记的摘要不能再次使用。注销后原行的有效期归零，自然到期的行保留原到期时间。数据库只留已有身份标识、摘要和期限，不保存令牌原文。旧版已删除的会话若仍有关联预览或助手调用，也不能用原摘要重登。若旧站已删掉所有相关证据，则无法追溯其曾用摘要。换号后须重新登录。

## 先使用已有客户端与受限业务工具

用户已有的 Agent 可作为客户端，按获准的身份调用业务 CLI 或 stdio MCP。只给它本次需要的受限身份及许可。**不要给受托者本人登录码**。服务按凭据识别实际主体，模型输出和请求字段都不能替代批准。读历史、保存原文、追加、精确替换、比较、下载和个人定稿不要求安装其他助手，也不会二次启动模型。

下面的示例在另一个终端使用同一合成站的目录与地址。只在本人的终端运行本人操作。实际受托客户端的进程仅配置它自己的 `BC_TOKEN` 及 `BC_URL`。

```sh
export BC_URL=http://127.0.0.1:4317
printf '%s' '{"action":"save","title":"放映安排","text":"周末放映。","requestKey":"draft-1"}' |
  BC_TOKEN="$(cat "$BC_DATA/a.token")" node src/cli.ts task.submit
printf '{}' | BC_TOKEN="$(cat "$BC_DATA/a.token")" node src/cli.ts task.list
BC_TOKEN="$(cat "$BC_DATA/writer.token")" node src/mcp.ts
```

- HTTP 使用 `POST /api/v1/<操作名>`、`Content-Type: application/json` 和 `Authorization: Bearer <本站凭据>`。业务 CLI 从标准输入读一个 JSON，成功退出 0，拒绝或错误退出 1。MCP 走 stdio 初始化、`tools/list` 与 `tools/call`，读取 `structuredContent` 和 `isError`。两种客户端只访问同站回环 API。完整字段、枚举、成功和拒绝样例见 `packages/contracts/index.ts`。
- 本人用 `grant.issue` 指定权限、助手、过期时间及所需目标和请求，到期时间为未来 24 小时内的 UTC 毫秒。委托只对其覆盖的操作有效。`task.read` 按当前身份和有效 read 权限读取任务，不在请求中补传授权号。私人资料、下载、比较两侧、复核和写入分别校验。本人可 `grant.revoke` 撤权，`assistant.switch` 改变当前任务助手代次，换回同名助手也不能恢复原代许可。
- 本人可以从新私聊原样保存标题和正文，打开相同标题的任务时核对编号、时间、节选和版本。通过「选择底稿」手动选择目标。勾选「请助手建议底稿」下最多八个任务并明确发送，才会调用站点助手。建议仅帮助定位，点击时重新读任务和版本，随后操作仍须本人选择。`task.choose` 的手选目录使用精确标题或分页，建议请求另带 `targets`、`instruction` 和 `requestKey`。不能用建议直接定稿或改稿。
- `task.append` 按明确底稿追加换行和完整正文。`task.note` 保存文字记录。`message.move` 更正消息归类，保留原始来源和原权限。`task.compare` 默认对比真实底稿，也可指定两版。选中旧版修改时，底稿和当时最新版本都要核对。例如最新是 V5 时选择 V3，下一版为 V6，来源仍是 V3。`task.download` 只下载获准的指定文件及版本的 UTF-8 正文。
- `task.finalize` 标记已有版本为个人定稿，须显式提供 `confirmed:true` 和 `expectedGeneration`，首次填 0。新增版本不改变定稿。本人已精确委托指定版本时，原助手可在有效权限内执行。重放旧定稿回执不会移动当前定稿，也不会外发。

## 可选的站点助手

站点只有在处理整理、目标建议、自由续写、缩短、选句改写、提问或复核时才需要助手。先核对现有 CLI、认证来源、传输目的地和可能费用。未准备好时保留关闭状态，继续使用上述明确操作。无需为建站、读历史或保存原文另购凭据。

1. **安装与配置**。目前站点主动连接支持 Claude Code 的非交互结构化输出。核对过本机 2.1.319 的离线帮助。管理员仅在启动服务时设置 `BC_AGENT_CLAUDE` 和 `BC_AGENT_CLAUDE_AUTH_HELPER`，分别指向受信的 CLI 和已获准的 CLI 原生认证程序。两者须为绝对路径、普通可执行文件，且组和其他用户不可写。认证程序按命令语义处理，仅允许路径字符 `A-Z a-z 0-9 _ . / -`，不能带空格、引号、参数或 shell 展开。路径所在目录也应由可信管理员控制。服务不接收请求传入的路径，不编写取密程序。
2. **本人授权**。启动后在「助手设置」查看当前标识，核对数据去向和费用，明确点击「授权并启用 Claude Code」。`agent.info` 报告启动配置和当前账号同意状态。`agent.configure` 启用时带 `enabled:true` 和该次查询得到的 `agentId`。各账号默认关闭。可随时停用或撤销此前授权。运行中发现可执行文件或认证程序已更换会停用连接，未确认的候选不能继续提交。更换后需重启并重新取得同意。所有使用同一站点的实例应使用相同配置。
3. **认证与隔离**。`--bare` 跳过普通 OAuth 登录和钥匙串。站点用 `--settings` 将已配置的 `apiKeyHelper` 命令交给 CLI。BotCamp 不执行该命令取密，不继承开发环境或管理用户密钥。每次以全新工作目录和临时 HOME 启动，输入只走 stdin，关闭通用工具、Chrome、扩展命令和会话保留，使用严格 MCP 配置及 JSON Schema。站点自己不提供通用工具、模型路由或对话续接。已有组织级管理策略及认证程序的可信性须由管理员核实。
4. **真实调用边界**。配置可用和本人同意只说明站点允许尝试调用。它们都不能证明认证、网络、额度、费用、供应商或模型效果。本项目自动测试仅用禁网的本机合成进程替身或定向协议替身。实际 CLI 可能将内容发往云端并产生费用，真实认证和推理未经本轮验证。未授权、缺少可用配置、启动或认证失败时保留输入，不改用其他模型或本地语义规则。

| 用户选择 | 交给获准站点助手的内容 | 站点处理 |
| --- | --- | --- |
| 整理成稿 | 本次原文 | 校验助手返回的标题和正文，保留原消息，生成 V1 |
| 建议底稿 | 本次要求、勾选的标题与最新版号 | 校验索引、版号、操作和重复项，手选后再核实 |
| 续写、缩短 | 指定版本完整正文与本次要求 | 预览整稿，缩短后须更短，确认后另存 |
| 助手改写、只问 | 选中原文与本次要求 | 前者预览替换文字，后者只读 |
| 只复核 | 选句或指定整篇、焦点、问题与获准资料原文 | 校验引用、保存实际结论与回执，不写稿 |

助手仅得到操作类别和表中所列上下文。站点凭据、授权号、调用号、请求键、其他任务、未选资料和其他版本均不传给助手。自由表达的含义和文字由助手判断。站点不按词表、句式、资料标签或固定例句代答。结构不合法或要求澄清时不写业务记录。

## 暂停本机派发

每个开发站绑定一台本机。首次启动或首次升级到 schema 10 时，管理员可用 `BC_DEVICE_OWNER=a` 或 `b` 指定合成机主，默认是甲（a）。站点写入机主与设备编号，在私有数据目录生成仅本人可读写的随机设备凭据。改环境变量和重启都不会换机主。机主以外的账号和受托助手无权读取设备明细或控制本机。各账号仍需各自授权助手。

在「我的 Agent → 助手设置 → 本机设备」操作。暂停对本站所有账号生效，原样保存、阅读和已有业务回执不受影响。

- **暂停本机**一经站点受理，使用同一站点的所有进程都停止新派发。执行端可能仍未确认，在途程序可能继续运行。旧代次的未交付结果无法再交付。恢复派发会进入新代次，不会自动重发原任务。
- **取消在途工作**只作用于指定调用，立即阻止该调用交付。执行端收到后尝试停止对应的一次性子进程。站点收到请求不代表程序已经退出。面板按当前绑定和未取消优先列出至多 50 项，不展示内容。租约过期仍未收到返回时显示待核实。
- **解除绑定**使本站的旧设备凭据与租约失效，不操作其他客户端的会话或配对。重新绑定会创建新编号和凭据，保持暂停，待机主另行恢复。保留的旧凭据文件无法恢复原绑定。

HTTP、业务 CLI、stdio MCP 共用 `device.status` 和 `device.control`。先以空对象读状态，再带 `deviceId`、当前的 `expectedGeneration`、新 `requestKey` 和 `action`（`pause`、`resume`、`cancel`、`unbind` 或 `bind`）请求控制。取消还需该项 `callId`。丢失回执时重发原键和原内容可得原回执，再读状态确认现状。诊断、状态查询和控制请求都不能代替执行确认。

本机执行适配器与站点进程同机运行。它核对本机凭据和已配置程序，应用当前代次的派发限制后回报。未连接时可受理暂停，面板保留「等待设备确认」。确认只表示适配器已接收该状态，不保证助手登录、模型可用或在途工作终止。领取、启动、续租和结果提交都在站点事务内核实身份、权限、设备与代次。租期 6 秒，通常约每 2 秒续租。超时或失权后迟答不能交付。可按 `device_events.seq` 查看站点顺序，用 `call_id` 关联 `device_leases` 与 `agent_calls`，实际交付另核业务回执。

## 引用、预览与本人批准

1. 在正文里选中文字并点「回复」，明确选择只复核、改稿或提问。复核整稿时给出原文焦点和版本正文 SHA-256。选区使用 UTF-16 左闭右开偏移、原文、任务、版本与文件。资料须为本人在同一任务明确选取、仍在原范围的文字记录。最多八条，按授权顺序送出。`citations` 是资料数组从零开始的不重复序号，保留助手首次引用各条资料的顺序。原始回复最多八个序号，每项都要在授权范围内且为整数，全部有效后才去重。保存、回执和重放使用同一顺序。没有资料时只接受未核实和空引用。支持、反证或冲突须引用至少一项，引用数量不能代替语义判断。一次复核只增加一条复核、两条配套消息和一张回执。查历史使用 `review.list` 和 `review.read`，每次重新核对权限。
2. `task.revise` 逐字替换使用 `mode:"replace"`、`literal:true`，`instruction` 只填新正文，保留首尾空白、换行和标点。即使内容像指令也不执行。自由要求使用 `mode:"rewrite"`，省略 literal。只问问题使用 `phase:"ask"`，不提交改稿。旧无标记替换不能用来申请新预览。
3. 改稿、`task.continue` 和 `task.shorten` 先用 `phase:"preview"`。核对候选后用同一身份、会话、请求键、许可和完整输入，另带 `previewId` 与 `phase:"confirm"`。取消使用 `phase:"cancel"`。有效期为五分钟。预览或批准都不写稿。过期先查原结果，需要新预览时重新查看并再次明确确认。取消或修改要求时不能继续使用旧确认。不同会话、许可、选区不能互相接手。
4. 本人自己的预览只能本人确认。精确指定全部替换内容和范围的逐字委托允许原受托按预览、确认两步执行。仅预批自由改写、续写、缩短要求时，原助手收到预览号和状态，不返回候选正文。本人打开私聊「查看待审批稿件」，查看底稿、实际新稿和要求，明确批准或拒绝。受托者此后用原键和获批预览号确认，不能代批。未批准前提交返回 `pending`。拒绝、撤权、过期、换候选或换助手后不能沿用原批准。
5. 本人用 `grant.preview` 传 `{taskId}` 列待批项，再传 `{taskId,grantId,previewId}` 取完整底稿、候选与 `candidateDigest`。`grant.decide` 传 `{grantId,previewId,candidateDigest,approve}` 决定本次候选。仅带 `grantId` 和 `approve` 的原授权决定不能代替此步。审批记录绑定原主体、许可、代次、会话、调用、完整请求、底稿和头版、预览号、期限、原文及拟交付正文。交付事务重验。重签留存旧决定，须重新批准新号。
6. 本人预览后的「确认」只增一版。受托复核另需逐项有效的操作、稿件和资料许可，读历史另核历史许可。复核永远不能授权写稿。

待审批列表和详情各用一次短只读快照。默认 WAL 下，其他连接尚未提交的变更不会显示。有并发提交时，站点在快照外核对同连接的 `data_version`，丢弃旧结果并重新读取，合计最多三次。连续变化时返回 `unavailable`，请刷新。看到候选不等于已经批准。批准和交付分别在各自的写事务里复核身份、有效期、助手、底稿与候选。

## 故障、取消与原键重试

客户端等待上限为 15 秒。提交后超时不代表失败。使用原键和原输入核对结果。改稿可先用 `revision.status` 查询，不会认领任务或代确认。原键已交付时按现权返回原回执，旧版历史、原署名和原错误答复均保留。相同键更改输入且授权可比时返回 `conflict`。头版变化时重新选择，原预览失效则保留要求并重新预览。更改要求须另用新键。服务在同一事务中受理新预览请求并取代同范围、不同要求的旧预览。原账号、会话、许可、助手代次、任务、底稿、文件来源与预期头版都须相同。选句改稿还须选区相同，切换逐字替换和改写也算改变要求。续写和缩短各自独立，任何一项交付后都须重新核对头版。

新要求受理后，哪怕助手还在处理、请求澄清、输出无效或结果未知，或用户取消了新要求，旧确认也不能写稿。此时 `stale` 也可能表示旧预览失效。界面先复读所选版本，未变化时保留要求并提示重新预览。校验前被拒、仅提前取消、受理事务回滚、同键重试或冲突、只问和复核均不会取代现有预览。

早期联调站中，本人的部分未交付整稿预览只记录会话，无法证明原底稿范围。此类续写和缩短在原会话可取消，继续预览或确认会提示原预览失效。请保留原要求，用新键重新预览后再确认。已交付回执、精确委托及旧选区作业仍按各自的授权与恢复规则处理。

未连接时返回 `disconnected`。处理状态不明时可能返回 `unknown`，只查原调用或等待，不能换键自动重新生成。站点先持久登记调用，锁外运行助手，结果到达和落库时复核现权及版本。CLI 未提供可证明原调用结果的通用找回接口。若站点没有留存结果且无法按原调用核实，不推测成功。网络断开时取消可能尚未送达，界面保留要求并提示核对。收到明确取消后迟到确认不能交付。若提交已先完成，按现权返回原回执。

重新授权助手后，旧授权下未完成的整理、底稿建议、整稿预览、提问和复核原键返回 `409 stale`。只问或只复核可点「原请求重试」核对原键。已经交付的复核会取回原回执。若原请求失效，核对保留的选句或整稿原句、问题和已选资料，可编辑后再点「发送」。站点重新检查引用与许可。暂时断开或结果未知时保留原键。「放弃原请求」只退出本页重试，不会取消已送达的复核。恢复设置不会自动发送。

选句助手改写按先落库的终止事实处理。HTTP、业务 CLI 和 stdio MCP 使用相同错误代码。主动取消或本人拒绝后旧确认返回 `422 clarify`，`revision.status` 为 `cancelled`。被新要求取代返回 `409 stale`。助手停用导致作废时，在途答复、原预览、确认和再取消均为 `503 disconnected`，即使再次启用也不恢复。此时只读 `revision.status` 返回 `409 stale`，表示旧号不能再用。界面首次遇到即只读核对状态和原稿。头版、底稿、文件、原句和选区未变时，可保留引用和要求，必要时打开顶部「助手设置」启用助手，再点「预览改稿」，看到新候选后另行确认。只有目标确已变化才需重新选择。状态或原稿读取失败时保留原键，先核对结果。新受托候选需要本人另行批准。

整稿续写和缩短时，本人已拒绝的受托候选在原许可仍有效时，原号确认固定返回 `422 clarify`。停用、重新启用或重启均不改变该决定。没有这份拒绝记录的候选仍按实际连接及授权状态处理。其他会话停用助手后，本页遇到改写断开会单独刷新顶部助手设置。稿件换版仍需重选，状态核对失败仍保留原请求。

旧站仍按原记录读取。自 schema 9 起，仅对 `revision_previews` 的改写行在 `value_digest IS NULL` 时以 `expires=9007199254740989` 标记助手停用等造成的作废。该值不表示日期，不改签发时的审批期限或整稿期限。旧记录若只有关闭标记，无法独证当时原因，保持关闭，不从当前授权倒推。

本机 HTTP/1.1 的 409 状态说明只用于显示取代或历史歧义提示。说明丢失时使用中性提示。JSON、CLI 和 MCP 仍返回 `stale`，不能据文案代替版本检查。可在所有实例统一设置 `BC_CONTINUE_READONLY=1` 暂停新续写，或用 `BC_FINAL_READONLY=1` 暂停新定稿，重启后生效。既有合法回执与历史按当前权限复读。

## 在本机追查一次选区改稿

在「我的 Agent」打开稿件，选中文字，点「回复」→「改稿」→「助手改写」。在已获准的站点输入要求，点「预览改稿」，核对候选后点「确认改稿」。如提交中断，保留原要求，点「原请求重试」。页面先用原键查询 `revision.status`。预览仍有效时重发原确认，已交付时按当前许可核实原回执。重开稿件核对版本、原选区外的文字和附注。逐字替换不调用助手。

只有获准查看站点进程输出的本机操作人可排查。默认关闭明细，临时启用时在私有终端分进程保存标准错误，勿转发。以下用已初始化的隔离站，保留原站点目录与执行配置。

```sh
umask 077
TRACE_DIR="$(mktemp -d)"
BC_TRACE=1 pnpm start 2>"$TRACE_DIR/revision.jsonl"
```

每次请求有独立的 OpenTelemetry `traceId`，阶段用 `parentSpanId` 指向请求的 `spanId`。同站点、同主体、同请求键在重启及不同入口沿用一个 `correlation`。可以从本机记录的时间和结果定位该编号，也可用成功回执的 `receiptId` 原字节 SHA-256 前 24 位十六进制查 `receipt`。不把请求键、回执原号、身份或正文写入追踪。以下在保存文件的终端查看，以实际关联编号替换示例值。多进程时合并各自文件。

```sh
jq -R 'fromjson? | select(.stage=="request") | [.startMs,.correlation,.phase,.category]' "$TRACE_DIR"/*.jsonl
jq -R --arg id '填入关联编号' 'fromjson? | select(.correlation==$id)' "$TRACE_DIR"/*.jsonl |
  jq -s 'sort_by(.startMs)[] | [.traceId,.phase,.stage,.category,.elapsedMs,.source,.call,.receipt]'
```

- 按 `startMs`（Unix 毫秒）看先后，`elapsedMs` 是该阶段耗时。并行或嵌套阶段不能相加。`auth` 核身份与输入，`authorize` 核稿件或委托范围。只按 `stage=request` 且 `phase=confirm` 数确认请求，区分预览、查状态、取消及拒绝。
- `claim` 记录租约事务，`handoff` 记录最终派发检查和交接，`execute` 覆盖助手适配器调用，`process` 表示已取得实际子进程，`settle` 是返回后复核与保存候选。看 `lease` 核对租约结束结果。`call` 是调用号摘要，可与租约及执行见证核对。助手退出和候选可用都不能证明交付。
- 预览的 `source` 可区分本次生成（`generated`）、已有候选（`cached`）、逐字替换（`literal`）和查询旧作业（`lookup`）。确认的 `auth` 记录在进入写事务前送出，单独出现只能说明请求已到达。
- 确认写入后看 `delivery` 的 `rolled_back` 或 `committed`，再看 `response`。服务端写完不保证客户端收到了答复。`replay` 指找回已提交的回执，不另计交付。用客户端原键、输入和回执逐笔核对版本、消息、`receipts` 与 `device_events`。进程被强杀、管道断开或背压时明细可能缺失，按业务记录与客户端实收查证，不据缺行重发新任务。

`GET /api/v1/live` 只测进程应答。`GET /api/v1/ready` 检查站点标记、核心表、WAL 和连接只读开关，未就绪返回 503，不探发模型请求。`/api/v1/health` 仍供页面核对站点。仅本机设备机主可用原 Bearer 凭据读取 `GET /api/v1/diagnostics`，只返回当前进程累计计数与单项状态。执行状态表示本机设备和程序配置，不能证明助手已登录、获授权或模型服务可用。遥测状态为 `off`、`available` 或 `degraded`。导出失败累计在 `dropped`，恢复写出后状态更新。计数随进程重启归零。

回退时在所有实例取消 `BC_TRACE` 并正常重启，仍有本地计数，原权限、设备代次、租约及业务审计照常保留。无需迁库。隔离复现用 `pnpm build` 后执行 `node --test tests/s07*.test.ts tests/s07.browser.ts tests/b03-recovery.test.ts`，使用无网进程替身，勿把故障触发器装到日常站点。

## 个人版 SQLite 升级、备份与隔离回退

使用支持 SQLite 文件锁和共享内存的本机目录。三个入口使用同一个服务和一份权威库。服务连接启用外键、WAL 和同步写入 FULL。新站初始版本为 1，首次启动后为 10。以下只读查询适用于建站后、服务运行中和停服后的副本。应看到 wal、版本号、ok 和空的外键错误列表。

```sh
node --input-type=module -e '
import {DatabaseSync} from "node:sqlite"
const db = new DatabaseSync(process.env.BC_DATA + "/site.sqlite", {readOnly:true})
try {
  db.exec("BEGIN")
  for (const p of ["journal_mode","user_version","integrity_check","foreign_key_check"])
    console.log(p, JSON.stringify(db.prepare("PRAGMA " + p).all()))
} finally { db.close() }
'
```

1. **升级前停服**。停止该站所有写入者。核对目录、站点标记和身份。在新私有位置完整备份数据库、SQLite 日志、身份和附件。用独立副本核对完整性、外键、版本、定稿与回执。带 WAL 的活动库不能只复制主文件，不能用忽略日志的 immutable 方式读取。
2. **首次打开**。预检站点、身份、结构和完整性。旧 DELETE 站先在独占锁下复查、制作一致快照再切换。原 WAL 站在写锁下备份，包含尚未写回主文件的已提交记录。源版本 2、3、4、5、6、7、8、9 的备份依次用 `before-b02-`、`before-b03-`、`before-b041-`、`before-b042-`、`before-b043-`、`before-b043-confirm-`、`before-b043-agent-`、`before-s05-` 前缀，后接唯一编号与 `.sqlite`。仅转换日志模式时可见 `before-wal-`。健康的现版库重开不重复迁移。
3. **历史边界**。从 schema 9 升级时保留原有助手调用，仅将已持久化的就绪候选登记为首代已提交结果，不会给旧请求补发有效租约或重新执行。从更早版本升级时把既有回执和改写作业登记到 `agent_history`，保留历史方法、文本、授权、消息、文件和原回执。旧许可不增加新助手调用权。早期 schema 4 或 5 物理缺少 `revision_jobs.expected`，仅在首次建列的同一事务对已完成、原调用与完整交付链唯一一致的作业从 `revisions.expected` 派生。例如 V3 为底稿、V5 为当时头版、交付 V6，保存 V5。未决不补，已有列的 6、7、8 旧空值不回填。迁移只核原始关系、引擎、选区和未改动的上下文等可证事实，不重建历史生成逻辑，不读取外部见证。
4. **未决作业**。只有真实 6、7 升级时可证明原范围、头版、主体及许可且从未交付的作业可登记为首次预览来源。无预览绑定的已有 8 站不据此恢复。原主体以原授权、键、完整输入显式请求改写预览，核对许可及版本后才可能绑定当前会话。仅查看状态不认领。可复用真实缓存；没有原结果且无法按原号查回则保持待核对，不重发。站点启动未配置旧模型查询器。已签发的预览继续遵守原会话。历史歧义仅在完整范围和不同要求可证时阻断旧确认，并提示重新预览。新记录区分受理前撤回、受理后取消和被取代。
5. **遇错保护**。身份不符、权限不足、目录缺失、锁超时、快照失败或已完成交付链存在确证矛盾时停止。结构升级失败回滚，日志模式可能已切至 WAL。保留原库、备份和日志，不用 `.partial` 文件恢复，不删日志、不混用不同时点的文件。若旧站有待恢复的回滚日志，在完整隔离副本中以 SQLite 的 `mode=rw` 打开已有库并读取，让 SQLite 恢复后重新只读核查。
6. **回退**。机主先暂停新派发，核对在途和回执，停服后保留新版完整现场，包括设备控制记录和私有设备凭据。旧程序无法执行新版设备约束，回退副本应断开助手，仅作隔离复读。待回到新版并核清在途后由机主显式恢复。复读时使用同站升级前成套副本，或将验证过的一致快照作为独立目录的 `site.sqlite`，配齐同一时点的身份与附件。用对应版本、独立端口复读。不要把旧程序指向新库。回退不含备份后产生的数据，另在新版核对这些回执。不要并行启用两个权威写入目标。

## 独立核对业务记录

停服后在获准的合成副本上运行。单库快照可核对内部事实，不能证明客户端当时实际使用的许可、模型的理解质量或未留存的原始输出。成功账本来自发请求的独立客户端。先准备身份和许可并保存基线，再运行所测业务，最后用相同副本和独立账本复核。

```sh
RUN_DIR="$(mktemp -d)"
node tests/b043-audit.ts "$BC_DATA/site.sqlite" > "$RUN_DIR/before.json"
# 在隔离站执行业务，客户端独立记录 success.jsonl，停服后核对
node tests/b043-audit.ts "$BC_DATA/site.sqlite" "$RUN_DIR/before.json" "$RUN_DIR/success.jsonl" > "$RUN_DIR/after.json"
```

按核对目的选择入口。下表的 `file` 是停服副本的 SQLite 路径，`before` 是用同版工具在同站事先封存的快照，`journal` 是客户端逐行解析的独立记录。

| 核对范围 | 在 `node tests/b043-audit.ts` 后传入 | 直接调用 |
| --- | --- | --- |
| 单库内部事实 | `site.sqlite` | `audit(file)` |
| 仅复查历史 | `site.sqlite before.json --history-only` | `audit(file, before, {checkDelta:false})`，也可省略第三参 |
| 严格核对增量 | `site.sqlite before.json` | `audit(file, before, {checkDelta:true})` |
| 按独立客户端账本逐笔核对 | `site.sqlite before.json success.jsonl` | `audit(file, before, {journal})` |

带基线的命令行默认检查严格增量。B04.3 窗口限复核与选区改稿，额外整稿交付、未申报的改归、换助手或新增许可均会被拒。缩短和续写另用下文的对应工具。仅核历史时，工具核实改归回执、进度和任务代次，在内存中还原历史归属并比较不可变字段。两次快照无法独证中间每次换助手的身份。`--history-only` 必须带基线，与成功账本互斥，误用报 `witness_invalid`。仅验历史或表增量均不能证明客户端收到的结果及实际许可。逐笔交验须提供独立账本，不能在严格核对失败后改用仅验历史替代。

若窗口内有已计划的消息改归或换助手，客户端另记每次成功的事实。改归行形如 `{"moved":"回执号","messageId":"消息号","fromTaskId":"原任务号","targetTaskId":"目标任务号"}`。换助手行形如 `{"switched":"任务号","helper":"reader","epoch":2}`，按任务从基线下一代起连续记录，助手值取实际的 `writer`、`reader` 或 `none`。保留当时的独立请求和响应，不能用待验库倒填。

新成功回执按 `receiptId` 对齐，每笔只记一行。响应丢失后首次找回且基线未含该笔时记一次。预览、拒绝、取消和重复重放不另记。主动撤权按 `{"revoked":"许可原字符串的 SHA-256"}` 单列。所有散列均基于 UTF-8 原字节，为 64 位小写十六进制。不要在账本中写业务令牌或原许可。

- **改稿**。见 `tests/b043-success.ts`。用发送前完整输入计算 `inputHash`，顺序为 `[taskId,baseVersionId,expectedLatestVersionId,fileId,filename,start,end,excerpt,instruction]`，新逐字替换末尾再加布尔值 true。新受托成功行另附 `grantIdHash`，在发送前对实用的原始 `grantId` 直接取摘要。本人行省略。客户端按预先留存的底稿、候选与范围计算完整交付摘要，不从事后数据库填充。
- **缩短、定稿和续写**。外围核账 `tests/b041-audit.ts` 和 `tests/b042-audit.ts` 对受托操作仅输出 `grantIdHash`。向后者提交成功清单时，客户端用发送前实际许可原字节独立计算此摘要。本人操作省略该项，清单不含原许可。按 `tests/b042-success.ts` 在发送前计算请求键和输入的 `keyHash`、`inputHash`，确认前按实收预览号计算 `previewIdHash`，成功后按回执号记录成功响应、实际作者与交付正文字节摘要。三项摘要在有助手调用的续写增量中必填。旧版无预览协议的交付按历史来源区分，仍逐项核对原请求键、指令和署名。基线须来自同站，使用同一版核账工具。清单属于本机私密证据，不能外发。
- **复核**。见 `tests/b043-evidence.test.ts`。旧记录保留原 22 项，新增记录另外给出 `citations`、`contextDigest`、`outputDigest`。授权摘要按 `{grantId,draftGrantId,sourceGrantIds}` 取 JSON，缺省项省略，资料许可默认空数组。上下文按 `{operation:"review",excerpt,focus,question,materials}` 取 JSON，excerpt 是选句或整稿，materials 是获准原文数组。输出按实收 `{outcome,answer,citations}` 顺序取 JSON。资料与实际引用分开核对。不能把某个结论或固定措辞当作唯一正确答案。
- **旧成功账**。仅在明确复查可信旧账时加 `--legacy-journal`。缺失实用许可摘要须有同笔事前预览或恢复绑定，或完整的事前许可与不变约束能独证唯一可能许可。不能用事后仅剩的一份许可、事后撤权或待验回执反推。已提供字段始终严格。正式交验不开兼容。
- **旧缺列来源**。可显式传 `--legacy-witness "$LEGACY_WITNESS"`，要求受信、同站、物理缺列的完整 schema 4/5 备份。仅可证明完全对应的历史作业新增列原本缺失。事前不包含该笔的备份不能补证。合法后续改归另核回执。
- **旧交付实物**。另传 `--legacy-deliveries "$SEALED_JSONL"`，每站独立，逐笔按 `siteId` 和 `receiptId` 唯一对齐。与新增列见证及新成功账分开，三者不互代。历史内置及旧模型的选区内原始输出无法只凭当前快照或同源副本独证。须用当时独立封存的原始交付记录，不能用待验稿截取一段自证。缺证不影响合法读取及现权原键重放。
- **结果**。核账失败退出 1，按优先级报告 `audit_conflict`（可证明矛盾或提供的许可摘要出错）、`witness_invalid`（见证无效、重复、错站或损坏）、`insufficient_evidence`（证明不足）。负例检出错误只说明测试符合预期。不能据此把异常库签为通过。服务、迁移和核账均不自动搜索旧库。

旧交付清单使用 `tests/b043-legacy.ts` 中的 `planLegacyDelivery` 和 `sealLegacyDeliveries`。本人 20 项，受托另加一项。各字段来源如下。

| 采集时点 | 字段及来源 |
| --- | --- |
| 调用前 | 健康接口的 site 为 `siteId`。实用身份和请求提供 `actor, taskId, baseVersionId, expectedLatestVersionId, fileId, start, end`。fileId 是底稿文件。原键取 `keyHash`，旧九元组取 `inputHash`，仅受托另取 `grantIdHash`。本人获准读取的底稿原文取 `sourceBodyHash` |
| 收到回执 | `receiptId, versionId, messageId, replyId` 和 `number`，其中 number 来自 resultRevision |
| 交付当时本人复读 | 按交付 versionId 找到历史 selection.engine 和交付稿正文，保存 `engine, bodyHash`。按同一交付版本找到文件名和附注，保存 `filenameHash, noteHash`。调用号、助手代次和会话须另看原作业、授权及独立记录 |

直接调用可用 `audit(file, before, {journal, legacyWitness, legacyDeliveries})`，其中 legacyDeliveries 传受信清单路径或已解析数组。复查旧账时显式加 `legacyJournal:true`，所用依据见 `legacyJournalProvenance`。已有快照可用 `reconcile(before, after, journal)`，仅复查旧账才传第四项 `{legacyJournal:true}`。用 `classifyAuditError(error)` 取脱敏分类。

### 按业务范围复核旧接口

仅在相应的独立合成站执行。B03 的选区改稿夹具用 `node tests/b03-audit.ts site.sqlite unique-success.jsonl`，或 `audit(db, journalPath)`。按回执号核交付字节及发送前实用许可的 `grantIdHash`，逐字委托同样必填。本人行须省略许可摘要。受托的新助手改写还要附本人所见的 `previewId` 和 `candidateDigest`。缺证报 `insufficient_evidence`，已提供但不符报 `audit_conflict`。不带客户端清单时只检查库内事实，`verifiedClientGrants` 为零。

只核续写时，用同一版 `node tests/b042-audit.ts site.sqlite` 保存基线。窗口结束后用 `node tests/b042-audit.ts site.sqlite before.json success.jsonl`，或调用 `reconcile(before, after, entries, expected)`。同站、版本、历史前缀和固定表均须匹配，每笔新增交付都要有对应的业务记录。已在基线中取得的候选再次确认不新增调用。受托重签可以单独新增批准记录。可以按事先确定的预览、交付范围传 `--edits`、`--new-calls`、`--new-approvals`，分别对应 `expected` 的 `edits`、`newCalls`、`newApprovals`。例如只新增一份受托预览且尚未交付，使用 `--edits 0 --new-calls 1 --new-approvals 1`。只核基线且无客户端记录时，不能证明客户端实收数量或当时实用许可。不可从事后表增量反填预期。

## 开发自测

```sh
pnpm build
pnpm test:headless
pnpm test:e2e
node --test tests/*-upgrade.ts tests/b042-smoke.ts
```

构建后可用 `node --test tests/s05.test.ts tests/s05.browser.ts tests/s05-upgrade.ts` 单独验证本机控制、跨进程派发、真实页面、升级与隔离回退。

`pnpm test` 包含构建、无界面和浏览器，升级及冒烟另跑。历史测试需要本地 Git 可读对应发行对象，见 `tests/b043-legacy.ts`。其中 schema 8 使用未发布的开发阶段树 `d7b1c1d8e6fa573ba08a1fa92315508338cd810d`，独立克隆可能缺该对象。测试使用合成账号、独立临时站点与回环端口。可设 `BC_EVIDENCE` 到新的本机私有目录保存界面证据。

`tests/network-site.ts` 从 `pnpm start` 启动，使用 macOS `sandbox-exec` 禁网的合成外层进程。协议测试通过 `tests/protocol-site.ts` 使用已预设的结构化结果。测试核对原请求、传输范围、调用次数、用户看到的内容、批准、保存结果和回执。桌面和窄屏 Chrome 使用模拟触控。未覆盖真实设备、真实模型语义、真实账户、费用、生产部署或正式并发验收。
