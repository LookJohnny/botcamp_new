# BotCamp · 本机开发站

只用合成文字和隔离开发身份，非生产登录。一个仅监听 127.0.0.1 的 Node 服务同时提供构建后的 React 页面和 API，不把 Vite 目录服务暴露给客户端。禁止将开发目录挂到公网。NODE_ENV=production 时拒绝建站和启动。

## 从干净目录复现

使用 Node 24（实测 24.23.0，nvm use）和 pnpm 10.34.9，安装 Google Chrome。若使用 Playwright 自带 Chromium，先运行 pnpm exec playwright install chromium 再设置 BC_BROWSER=chromium。

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm test:headless
pnpm test:e2e
pnpm site:init
pnpm start
```

也可用 pnpm test 顺序构建、跑无界面及浏览器测试；pnpm dev 先构建再启动。打开 http://127.0.0.1:4317 观察页面读取 GET /api/v1/health 的状态；PORT 可换端口。测试使用独立临时目录、随机端口，不需要预建站。

pnpm site:init 只用于首次创建不存在的 .local 目录。切换目录须从建站起一直设置相同的 BC_DATA，重开只运行 pnpm start。站点标记及 SQLite 文件必须匹配，异常停止，不自动换库。停服后成套备份和恢复整个目录；损坏时先保留现场，不重复建站覆盖。a、b 为测试本人，reader、writer、none 为独立助手，各有随机 *.token，目录只许站点管理员访问，不共享、不入库到 Git。packages/contracts/index.ts 定义 v1 的严格请求、最小成功投影与拒绝样例。S01-R01 自检见 tests/base.*，历史项目核对不适用。

## B01 · 体验一次整理与找回

1. 确认 node -v 是 v24。若新终端默认不是，先用 nvm use 或将 Node 24 的 bin 加到 PATH 最前。首次在项目根执行 pnpm install --frozen-lockfile、pnpm site:init、pnpm dev。已有站点只需 pnpm dev；已经构建过可直接 pnpm start。首次安装需要获取依赖，缓存齐全后可加 --offline。不要重复建站。
2. 另开同目录终端，在 macOS 用 pbcopy < .local/a.token 复制甲的开发登录码，在 http://127.0.0.1:4317 粘贴并进入「我的 Agent」。使用自定义 BC_DATA 时替换路径。登录码在内存中使用，刷新需重登；只在自己的测试机操作，粘贴后清空剪贴板，不在聊天、截图、共享终端或日志里展示凭据。
3. 在「新私聊」分别输入「周五前交第一版」「下周一复核」。只按回车换行，不会写入。点击「整理成稿」才提交。按行去空、编号，标题取首个非空行前 48 个码点，原消息原样保留。成功后可点「查看原文」和展开「版本记录与回执」。每次新提交产生独立的私人任务，只有 V1。
4. 关闭页面，用 Ctrl+C 停服，在同一目录、同一 BC_DATA 运行 pnpm start，重登甲。选「最近在做」里的原任务（窄屏点左上角菜单），按时间和标识核对原稿。退出登录后切到 b.token 不能看到甲的内容。只有已提交的内容会持久化。
5. 断网时不要刷新或编辑原文，恢复连接后点「重试整理」复用请求键。若已关页，先重登核对最近任务再决定是否新建。更改内容是新请求。服务中断时直接用原目录重启，保留 SQLite 日志，不要手工删除。发现损坏、目录不符或未知库版本时停服并核对路径；必要时在独立目录恢复同一时点的整套备份。本版在首次打开时将 schema 1 或 2 事务升级到 3。旧程序不能读新版库，回退须隔离使用原备份。

## 三个入口与授权

API 为 POST /api/v1/动作名，Content-Type: application/json，Authorization: Bearer 后接站点签发的原始登录码。只认服务端查出的实际主体，拒绝额外字段。CLI 从 stdin 读 JSON，退出 0 表示成功，1 表示拒绝或错误；MCP 使用标准 stdio 初始化、tools/list 和 tools/call，返回 structuredContent 与 isError。两者只调用 API，不直接读库。BC_URL 默认为 http://127.0.0.1:4317，只接受本机 127.0.0.1 的 HTTP 端口。修改 PORT 时同步设置 BC_URL。

在可信终端运行以下示例（默认站点；仅合成数据；读码操作是测试管理员模拟切换主体，禁止将本人令牌、目录访问权或管理员 shell 交给助手）：

```sh
printf '%s' '{"text":"周五前交第一版\n下周一复核","action":"organize","requestKey":"sample-1"}' | BC_TOKEN="$(cat .local/a.token)" node src/cli.ts task.submit
printf '{}' | BC_TOKEN="$(cat .local/a.token)" node src/cli.ts task.list
printf '%s' '{"taskId":"替换为返回的任务号"}' | BC_TOKEN="$(cat .local/a.token)" node src/cli.ts task.read
```

本人明确核对后，通过 CLI 发放或撤销授权。expiresAt 是未来 24 小时内的 Unix 毫秒数。只读权限绑定已有的本人任务，不含回执；单次整理授权预留一个新 taskId，绑定 helper、grantId、原文摘要与键，不允许追加到其他任务或读取内容。助手不能自批、撤销、遍历任务或无目标新建。拒绝采用 forbidden，不提供待批队列。

```sh
node -e 'console.log(JSON.stringify({permission:"read",helper:"reader",taskId:"替换为本人任务号",expiresAt:Date.now()+600000}))' | BC_TOKEN="$(cat .local/a.token)" node src/cli.ts grant.issue
node -e 'console.log(JSON.stringify({permission:"submit",helper:"writer",text:"整理测试",requestKey:"once-1",expiresAt:Date.now()+600000}))' | BC_TOKEN="$(cat .local/a.token)" node src/cli.ts grant.issue
printf '%s' '{"action":"organize","text":"整理测试","requestKey":"once-1","taskId":"替换为本次预留任务号","grantId":"替换为本次授权号"}' | BC_TOKEN="$(cat .local/writer.token)" node src/cli.ts task.submit
printf '%s' '{"grantId":"替换为要撤销的授权号"}' | BC_TOKEN="$(cat .local/a.token)" node src/cli.ts grant.revoke
```

本机 MCP 客户端工作目录设为本项目，命令 node，参数 src/mcp.ts，环境仅传对应测试助手的 BC_TOKEN 与 BC_URL，不要把凭据写进项目配置。none.token 为未授权助手。设备管理员可读所有开发凭据，不能用来隔离同一系统账号下的非受信进程；测试仅模拟不同令牌请求，不提供生产认证或加密存储。

重放先校验当前授权再查同站点同主体的请求键。保持内容、动作和委托目标一致才返回原标识；失权拒绝、内容冲突不覆盖。授权撤回不删除本人的已交稿。任务、原文、版本与回执在同一 SQLite 事务写入。

## 自测边界

- S01-R01：pnpm check、pnpm build，tests/base.test.ts 和 tests/base.browser.ts。B00 为 0b7db0b2a23dc216b483f52a2ae51573d4cab41a。
- S02-R02 至 R09：node --test tests/service.test.ts。真实 HTTP、CLI 子进程和 MCP SDK 客户端连接 stdio 服务，对比成功/拒绝投影、重放与授权；到期边界用测试时钟。
- S02-R10：node --test tests/fault.test.ts。收到响应头后丢弃响应体、临时 SQLite 触发器拒写回执、子进程在写回执前被 SIGKILL。仅在临时夹具注入故障；不模拟物理断电或介质损坏。
- S02-R02、R03、R11：构建后 BC_EVIDENCE=.evidence node --test tests/workspace.browser.ts。Chrome 桌面、窄屏，离线、提交后丢响应、重试、换号，关闭浏览上下文和进程后用原库重开。截图只使用合成材料。pnpm test 顺序覆盖全套。
- 新项目无历史站点，S01-R02、S02-R01 不适用。B01 覆盖本地文字整理，B02 的文字续稿及归类见下节。无真机、云端、多站点部署或完整 S14、S15 验收结论。

## B02 · 找回同名任务并续写

在 Mac mini 的每个新终端先加载环境再进入工程。首次体验用未占用的新目录，避免影响已有站点。下例以四项 V1 为起点，显式选择站点后用站点默认的回环地址。若 4317 已占用，请为隔离实例另设空闲 PORT，并在命令行客户端同步设置 BC_URL。

```sh
source /Users/lovelyjoy/Developer/BotCampHost/env.sh
cd /Users/lovelyjoy/Developer/BotCampHost/botcamp_new
pnpm build
export BC_DATA="$PWD/.evidence/demo-b02/site"
mkdir -p "$PWD/.evidence/demo-b02"
node tests/b02-fixture.ts "$BC_DATA" v1
pnpm start
```

1. 用同目录 a.token 登录 http://127.0.0.1:4317 。空站点体验可将创建夹具的命令换成 `pnpm site:init`，然后在私聊分别整理四段文字。每段首行和次行依次为「春季口播／周五到店」「夏季预告／海报」「春季口播／周一直播」「拍摄清单／场记」，斜线处换行。每次点「整理成稿」再「返回私聊」。
2. 在「最近在做」核对前三项，窄屏点左上角菜单。展开「查看全部任务」找第四项。试着在私聊留一句未发文字，滚动后打开任务再返回，确认草稿和阅读位置。展开后可继续加载，点「收起」重新读取最近三项。
3. 输入 `给「春季口播」补一句「到店请带邀请函」`，点「选择底稿」或「续写原稿」。本地界面识别“补一句”“加一句”“追加”这几种说法。其他说法可直接点「续写原稿」浏览并明确选择，核对「追加的正文」只含要加的字。普通「整理成稿」会新建任务。候选按标题精确匹配，可切换到全部任务。取消保留私聊原要求，未确认不写库。
4. 核对「周五到店」、V1 和追加文字，点「确认生成 V2」。本地只在指定底稿末尾换行追加正文。查看 V1、原文、任务讨论和版本回执，直播稿仍是 V1。也可从私聊原消息的「继续修改 V1」或任务详情的「继续修改」选底稿。选择历史版时，新稿只基于所选版，最新版本号继续递增。若另一端已更新，先重新选择并复核，冲突不写入。
5. 点「补充文字资料」只归档。对该条消息点「纠正归类」，选择夏季预告并确认。归入新任务后可在任务讨论中找到它。纠正不改消息 ID、内容、创建者、历史稿或原权限。目标任务的只读助手看不到移入的私密材料。
6. 断网或请求回执丢失时，恢复后在弹窗点「原请求重试」，勿刷新页面。关闭页面并停服后，重新进入工程并设置相同的 `BC_DATA`，只运行 `pnpm start`，清缓存、重登甲后从目录找回。换号和关页会丢弃登录态、草稿和未确认操作，换号前先核对不确定的提交。

### 共享接口与授权

所有动作仍走上文的 POST、CLI、MCP 同一契约。本人身份由令牌确定。严格字段及样例见 `packages/contracts/index.ts`。可在第二个可信测试终端复用上面的环境和 BC_DATA，执行以下只读查询。

```sh
printf '{}' | BC_TOKEN="$(cat "$BC_DATA/a.token")" node src/cli.ts task.list
printf '%s' '{"title":"春季口播","instruction":"给春季口播补一句到店请带邀请函"}' | BC_TOKEN="$(cat "$BC_DATA/a.token")" node src/cli.ts task.choose
```

| 动作 | 输入与写入语义 |
| --- | --- |
| task.list | 默认 3 项，可选 limit 1 至 50，后续将 next 对象原样作为 cursor。按进展序号倒序，首屏固定快照，更新不挤掉后页旧项。返回节选最多 120 个码点。 |
| task.choose | instruction 和可选 title，与目录共用翻页方式。只返回本人可见候选、原要求和 choose 状态，无成功回执。翻页保持相同标题。 |
| chat.list | 本人私聊，倒序每页 12 条。把 next 传给 before 继续向前读。 |
| task.read | taskId。message、author、receiptId 和 history 第 1 项对应 B01。后续版本带 baseVersionId、sourceId、instruction、author 等，discussion 反映当前归属。只读助手不见回执。 |
| task.append | taskId、baseVersionId、expectedLatestVersionId、instruction、text、requestKey。底稿必须属于该任务，预期最新 ID 必须等于当前最新 ID。要求单独入消息，只有 text 追加到正文。 |
| task.note | taskId、text、requestKey。只添加文字消息和回执。 |
| message.move | taskId 为当前归属，另传 targetTaskId、messageId、requestKey。仅改变指定消息的 assigned，回执 taskId 为新归属。两项任务记录进展。 |

本人发放精确委托时，用相同写入字段，加上 helper、expiresAt 和 permission（append、note 或 move）调用 grant.issue。助手执行时用原写入字段加 grantId，不能更改任何绑定字段。只读和 B01 整理授权无法代替续稿授权。助手没有全局目录或私聊遍历权。撤权动作沿用 grant.revoke。受托写入不隐含读权。重试保持同站点、主体、动作、键和全部字段，授权先于历史回执判断。目标、正文或底稿不同会冲突或拒绝。失败时检查 error，conflict 需要重新核对最新状态，unavailable 先按原键恢复。

### B01 升级与安全回退

停掉所有使用该库的服务，确认路径和 site.id，先把整个站点复制到不存在的私有备份目录，包括原令牌和数据库日志。仅在授权的隔离站点或副本操作，备份不要入 Git，不将快照放到静态目录。以下命令中的路径须替换为实际测试目录。

```sh
umask 077
test -d "$BC_DATA" && test ! -e "$BC_DATA.backup-b01" && cp -pR "$BC_DATA" "$BC_DATA.backup-b01"
sqlite3 -readonly "$BC_DATA.backup-b01/site.sqlite" 'PRAGMA user_version; PRAGMA integrity_check;'
```

确认备份为版本 2 且完整性为 ok 后才用新版启动原测试目录。程序在迁移前额外生成独立的 `before-b02-<uuid>.sqlite` 一致快照，事务迁移至 3。损坏、路径不符、备份或迁移失败时停止，保留现场，不换库或重复初始化。校验原消息、V1 字节、授权和回执后再写入。系统不会自动归类，可一直使用显式任务和底稿选择。

回退时停服，另存整个新版目录和日志，禁止就地降级。用 B01 冻结代码 `c5a85cd5eebd387dbf2b30f52b6179f09afa1116` 和原备份的新副本启动，指定其独立路径及端口。也可在全新目录只复制同站点升级时的 site.id、*.token 和一致快照，将快照命名为 site.sqlite，禁止混入其他数据库的日志。回退只恢复升级前的状态，新写入保留在停用的新版目录。自动复验使用 `node --test tests/b02-upgrade.ts`，需本地 Git 对象中有上述 SHA。脚本只在临时目录读取冻结版的建站和业务模块，校验迁移故障、两种回退和旧权限。

### 可重跑夹具、测试与独立核账

- `node tests/b02-fixture.ts <新目录> v5 1000` 为两个本人各生成 1,000 个早期任务和四项指定任务。末参数可省略，默认 0，模式默认 v5。固定输入和键，随机身份凭据与记录 ID。重跑须另用空路径。脚本只接受不存在的目录，会核对来源链并输出不含令牌的清单。visit 为到店稿，live 为直播稿，versions 按顺序列出 V1 至 V5，V3 有两行完全相同的「到店请带邀请函」。这是 B02 的真实业务历史，每条续稿含一条要求消息、一版和一张回执，未创建选区操作。
- `node --test tests/b02.test.ts tests/b02-upgrade.ts` 跑定向无界面及旧库复验。构建后可执行 `BC_EVIDENCE=.evidence/new-run node --test --test-name-pattern=B02 tests/workspace.browser.ts`。全量用 `pnpm test`，另跑依赖旧 Git 对象的升级测试。开发自测不替代独立压测。
- B02-08 使用冻结提交、独立进程、端口、合成身份和新目录。夹具准备量不计入业务请求。按验收卡预热、分档并做同步突发，记录连接、在途、排队、完成、超时和资源。按返回的 ID 更新每个任务的预期最新版本。每个请求单独记录实际主体、操作、键、授权、输入、预期任务和底稿、返回的消息、版本、回执和时间，不记录令牌。重放只认同一结果，拒绝、冲突和待选择的写入增量为零。跨入口调用和撤权也记入账本。
- 停压后做正常续写，重开原目录并逐笔比对。停服后执行 `sqlite3 -readonly "$BC_DATA/site.sqlite" < tests/b02-audit.sql`。完整性应为 ok，无外键异常，各 broken 计数应为 0。用 receipts 的 (actor, request_key) 对照独立账本，连接 messages.id=receipts.message、versions.id=receipts.version，比对消息、署名、要求、正文、底稿和新版本 ID。messages.task 为原权限范围，assigned 为当前归属。按时间核对 grants 的限定输入、撤销结果和请求时是否仍有效。结构检查不能替代客户端账本。
- 以任务、消息、版本、回执、进展的顺序，整理增加 1/1/1/1/1，续稿增加 0/1/1/1/1，补充增加 0/1/0/1/1，纠正增加 0/0/0/1/2。另核对授权表的新增与撤销。目录只取摘要，单个任务详情返回该任务完整版本历史和可见讨论，大量长稿的成本需按实测报告。
