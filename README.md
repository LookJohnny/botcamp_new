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

## 个人版 SQLite WAL 与安全恢复

使用本机支持 SQLite 文件锁和共享内存的目录。显式固定同一个 `BC_DATA`，HTTP、CLI、MCP 通过同站服务访问一份权威库。首次建站即使用 WAL。服务每次打开都校验实际模式，并在服务连接上启用同步写入 FULL 和外键约束。不要在验收脚本里设置日志模式。

以下操作只用于全新隔离开发站。先构建，再在同一终端执行。建站后、服务运行中（另开终端用同一路径）、所有进程停止后及再次启动后都可重复只读查询。应依次看到 wal、版本号、ok，最后一项为空数组。本机系统 sqlite3 的 -readonly 在 WAL 伴随文件尚未创建时可能报错 14，以下使用 Node 24 的独立只读连接。新站首次启动前版本号为 1，启动后为 7。

```sh
export BC_DATA="$(mktemp -d)/site"
pnpm site:init
node --input-type=module -e '
import {DatabaseSync} from "node:sqlite"
const db = new DatabaseSync(process.env.BC_DATA + "/site.sqlite", {readOnly:true})
try {
  db.exec("BEGIN")
  for (const p of ["journal_mode","user_version","integrity_check","foreign_key_check"])
    console.log(p, JSON.stringify(db.prepare("PRAGMA " + p).all()))
} finally { db.close() }
'
pnpm start
```

1. **升级前停服。** 停止所有使用该站的实例和写入者，核对原路径及 site.id。将整个目录、相应附件、身份文件、数据库和所有 SQLite 日志一同备份到新的私有位置。在独立副本上核对身份、完整性、外键、版本、个人定稿和回执。带日志的库不能只复制主文件，也不能用忽略 WAL 的 immutable 读法。
2. **首次打开。** 只读预检身份、完整性、外键与表结构。旧 DELETE 库取得独占锁后复查，先生成一致快照并验证行内容及行号，再切到 WAL。已有 WAL 的旧业务库在写锁保护下备份，包含尚未写回主文件的已提交记录。schema 2 至 6 使用下文各代的备份名，schema 7 的 DELETE 库和旧版尚未启动的 schema 1 使用 `before-wal-<uuid>.sqlite`。健康的 schema 7 WAL 库重开不重复迁移。SQLite 在只读查询时也可能维护共享内存文件。
3. **失败时暂停。** 找不到原库、身份不符、权限不足、锁超时、备份或切换失败均停止，检查目录、磁盘空间、权限与占用后再重试。保留现场和日志，不能重复建站或用 `.partial` 文件恢复。日志模式切换独立于结构升级，升级失败会回滚结构和数据，原库可能已是 WAL。先在副本上复查实际模式和账本。遇到回滚日志需恢复而只读预检无法继续时，保留原件，在完整隔离副本用 SQLite 的 `mode=rw` 打开已有库、读取后关闭，让 SQLite 自行回滚未提交事务。再只读复查，禁止手删日志或把不同时点的文件混用。
4. **隔离回退。** 停服并另存新版完整现场，用升级前的整套备份再建独立副本，或将验证过的一致快照命名为 site.sqlite，配齐同站同一时点的身份与附件，不带其他库的日志。使用对应旧程序、独立目录与端口复读。schema 7 的旧程序为 `b295e7f2bd1062c0ea70a55df5b40713c59bdd61`。回退只包含备份时已有的写入。用新版单独核对后续回执，不能同时启用两个权威写入目标。

运行 `node --test tests/wal.test.ts tests/b043-recovery.test.ts` 检查正式路径、故障与重放。保留本地历史提交后执行 `node --test tests/*-upgrade.ts` 验证真实旧库、双进程升级与隔离回退。

## B01 · 体验一次整理与找回

1. 确认 node -v 是 v24。若新终端默认不是，先用 nvm use 或将 Node 24 的 bin 加到 PATH 最前。首次在项目根执行 pnpm install --frozen-lockfile、pnpm site:init、pnpm dev。已有站点只需 pnpm dev；已经构建过可直接 pnpm start。首次安装需要获取依赖，缓存齐全后可加 --offline。不要重复建站。
2. 另开同目录终端，在 macOS 用 pbcopy < .local/a.token 复制甲的开发登录码，在 http://127.0.0.1:4317 粘贴并进入「我的 Agent」。使用自定义 BC_DATA 时替换路径。登录码在内存中使用，刷新需重登；只在自己的测试机操作，粘贴后清空剪贴板，不在聊天、截图、共享终端或日志里展示凭据。
3. 在「新私聊」分别输入「周五前交第一版」「下周一复核」。只按回车换行，不会写入。点击「整理成稿」才提交。按行去空、编号，标题取首个非空行前 48 个码点，原消息原样保留。成功后可点「查看原文」和展开「版本记录与回执」。每次新提交产生独立的私人任务，只有 V1。
4. 关闭页面，用 Ctrl+C 停服，在同一目录、同一 BC_DATA 运行 pnpm start，重登甲。选「最近在做」里的原任务（窄屏点左上角菜单），按时间和标识核对原稿。退出登录后切到 b.token 不能看到甲的内容。只有已提交的内容会持久化。
5. 断网时不要刷新或编辑原文，恢复连接后点「重试整理」复用请求键。若已关页，先重登核对最近任务再决定是否新建。更改内容是新请求。服务中断时直接用原目录重启，保留 SQLite 日志，不要手工删除。发现损坏、目录不符或未知库版本时停服并核对路径；必要时在独立目录恢复同一时点的整套备份。本版在首次打开时将 schema 1 至 6 事务升级到 7。旧程序不能读新版库，回退须隔离使用原备份。

## 三个入口与授权

API 为 POST /api/v1/动作名，Content-Type: application/json，Authorization: Bearer 后接站点签发的原始登录码。只认服务端查出的实际主体，拒绝额外字段。CLI 从 stdin 读 JSON，退出 0 表示成功，1 表示拒绝或错误；MCP 使用标准 stdio 初始化、tools/list 和 tools/call，返回 structuredContent 与 isError。两者只调用 API，不直接读库。BC_URL 默认为 http://127.0.0.1:4317，只接受本机 127.0.0.1 的 HTTP 端口。修改 PORT 时同步设置 BC_URL。

在可信终端运行以下示例（默认站点；仅合成数据；读码操作是测试管理员模拟切换主体，禁止将本人令牌、目录访问权或管理员 shell 交给助手）：

```sh
printf '%s' '{"text":"周五前交第一版\n下周一复核","action":"organize","requestKey":"sample-1"}' | BC_TOKEN="$(cat .local/a.token)" node src/cli.ts task.submit
printf '{}' | BC_TOKEN="$(cat .local/a.token)" node src/cli.ts task.list
printf '%s' '{"taskId":"替换为返回的任务号"}' | BC_TOKEN="$(cat .local/a.token)" node src/cli.ts task.read
```

本人明确核对后，通过 CLI 发放或撤销授权。expiresAt 是未来 24 小时内的 Unix 毫秒数。只读权限绑定已有的本人任务，不含回执；单次整理授权预留一个新 taskId，绑定 helper、grantId、原文摘要与键，不允许追加到其他任务或读取内容。助手不能自批、撤销、遍历任务或无目标新建。普通整理不提供待批队列，选区改稿的单次申请见 B03。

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

确认备份为版本 2 且完整性为 ok 后才用新版启动原测试目录。程序在迁移前额外生成独立的 `before-b02-<uuid>.sqlite` 一致快照，事务迁移至 7。损坏、路径不符、备份或迁移失败时停止，保留现场，不换库或重复初始化。校验原消息、V1 字节、授权和回执后再写入。系统不会自动归类，可一直使用显式任务和底稿选择。

回退时停服，另存整个新版目录和日志，禁止就地降级。用 B01 冻结代码 `c5a85cd5eebd387dbf2b30f52b6179f09afa1116` 和原备份的新副本启动，指定其独立路径及端口。也可在全新目录只复制同站点升级时的 site.id、*.token 和一致快照，将快照命名为 site.sqlite，禁止混入其他数据库的日志。回退只恢复升级前的状态，新写入保留在停用的新版目录。自动复验使用 `node --test tests/b02-upgrade.ts`，需本地 Git 对象中有上述 SHA。脚本只在临时目录读取冻结版的建站和业务模块，校验迁移故障、两种回退和旧权限。

### 可重跑夹具、测试与独立核账

- `node tests/b02-fixture.ts <新目录> v5 1000` 为两个本人各生成 1,000 个早期任务和四项指定任务。末参数可省略，默认 0，模式默认 v5。固定输入和键，随机身份凭据与记录 ID。重跑须另用空路径。脚本只接受不存在的目录，会核对来源链并输出不含令牌的清单。visit 为到店稿，live 为直播稿，versions 按顺序列出 V1 至 V5，V3 有两行完全相同的「到店请带邀请函」。这是 B02 的真实业务历史，每条续稿含一条要求消息、一版和一张回执，未创建选区操作。
- `node --test tests/b02.test.ts tests/b02-upgrade.ts` 跑定向无界面及旧库复验。构建后可执行 `BC_EVIDENCE=.evidence/new-run node --test --test-name-pattern=B02 tests/workspace.browser.ts`。全量用 `pnpm test`，另跑依赖旧 Git 对象的升级测试。开发自测不替代独立压测。
- B02-08 使用冻结提交、独立进程、端口、合成身份和新目录。夹具准备量不计入业务请求。按验收卡预热、分档并做同步突发，记录连接、在途、排队、完成、超时和资源。按返回的 ID 更新每个任务的预期最新版本。每个请求单独记录实际主体、操作、键、授权、输入、预期任务和底稿、返回的消息、版本、回执和时间，不记录令牌。重放只认同一结果，拒绝、冲突和待选择的写入增量为零。跨入口调用和撤权也记入账本。
- 停压后做正常续写，重开原目录并逐笔比对。停服后执行 `sqlite3 -readonly "$BC_DATA/site.sqlite" < tests/b02-audit.sql`。完整性应为 ok，无外键异常，各 broken 计数应为 0。用 receipts 的 (actor, request_key) 对照独立账本，连接 messages.id=receipts.message、versions.id=receipts.version，比对消息、署名、要求、正文、底稿和新版本 ID。messages.task 为原权限范围，assigned 为当前归属。按时间核对 grants 的限定输入、撤销结果和请求时是否仍有效。结构检查不能替代客户端账本。
- 以任务、消息、版本、回执、进展的顺序，整理增加 1/1/1/1/1，续稿增加 0/1/1/1/1，补充增加 0/1/0/1/1，纠正增加 0/0/0/1/2。另核对授权表的新增与撤销。目录只取摘要，单个任务详情返回该任务完整版本历史和可见讨论，大量长稿的成本需按实测报告。

## B03 · 回看旧稿，只改选中的一处

### 首次体验和重开

在 Mac mini 的每个新终端先执行前两行。已装依赖可直接构建。只在全新隔离路径使用合成账号，记下命令显示的 BC_DATA 以便重开。

```sh
source /Users/lovelyjoy/Developer/BotCampHost/env.sh
cd /Users/lovelyjoy/Developer/BotCampHost/botcamp_new
umask 077
pnpm build
mkdir -p .evidence
export BC_DATA="$(mktemp -d "$PWD/.evidence/b03-demo.XXXXXXXX")/site"
printf '%s\n' "$BC_DATA"
node tests/b03-fixture.ts "$BC_DATA"
pnpm start
```

1. 在 http://127.0.0.1:4317 用该目录 a.token 登录。窄屏点左上角菜单，在「最近在做」打开「拍摄邀请稿 1」。确认当前 V5，再点「查看 V3」。
2. 鼠标拖选第二个「BotCamp 能为你匹配具有互补技能的创作者。」。触屏可从首字前长按约半秒再拖到句号后。点「回复」，核对「邀请稿.txt · 引用 V3」和原句。输入 `改为『BotCamp 会帮你找到技能互补的搭档。』`，点叉取消，要求保留。重新选第二处，点「回复」「发送」。
3. V6 应基于 V3，保留第一句、空行、尾段、末尾换行和附注 keep 3。展开「版本记录与回执」核对底稿、当时最新、选区、回复和回执。点「查看 V3」可回读原文。停服重开时设回相同的 BC_DATA，只执行 `pnpm start`，重登原身份再开这项任务。不要再次初始化。另用乙的独立样本体验「这句改得口语一点」。也能从空账号整理「周五 / 周五」，选第二处回复「改为周六」。
4. 选区失效或版本过期时重新选择，输入保留。断线时在原页面点「原请求重试」，不改指令或换键。若已关页，先在历史中核对结果。只问字数或核实原意不写消息、不增版。内置助手仅做有限的中文措辞替换，不能识别时请直接给出新句。没有联网、计费或真实模型配置。

浏览器用登录码创建最长 24 小时的临时会话，只在内存中持有会话令牌。在线退出调用 session.logout，旧会话不能再重放或查询。关页会尝试撤销，离线时无法确认服务端注销。本机开发登录码仍可用于重新登录和可信 CLI。不要交给受限工具。

### 三入口和核账

HTTP、CLI 和 stdio MCP 均用同一契约。获取 `task.read` 的 history 和 files，按 versionId 匹配底稿和文件。下面示例用本机合成站点的甲读取最近任务并生成独立请求文件，适用于尚在 V5 的新夹具。只在可信终端操作，文件包含合成引文，不写入日志或版本库。

```sh
umask 077
node --input-type=module -e '
import { readFileSync, writeFileSync } from "node:fs"
import { call } from "./src/client.ts"
const dir = process.env.BC_DATA
const token = readFileSync(dir + "/a.token", "utf8")
const url = process.env.BC_URL || "http://127.0.0.1:4317"
const list = await call("task.list", {}, token, url)
const taskId = list.tasks[0].taskId
const read = await call("task.read", { taskId }, token, url)
if (read.history.length !== 5) throw Error("Use a fresh V5 fixture")
const base = read.history[2], file = read.files.find(f => f.versionId === base.versionId)
const excerpt = "BotCamp 能为你匹配具有互补技能的创作者。"
const start = base.body.lastIndexOf(excerpt)
if (start <= base.body.indexOf(excerpt)) throw Error("Missing second occurrence")
writeFileSync(dir + "/edit.json", JSON.stringify({ taskId, requestKey: crypto.randomUUID(),
  baseVersionId: base.versionId, expectedLatestVersionId: read.history[4].versionId,
  fileId: file.fileId, filename: file.filename, start, end: start + excerpt.length, excerpt,
  instruction: "改为「BotCamp 会帮你找到技能互补的搭档。」" }), { flag: "wx" })'
BC_TOKEN="$(cat "$BC_DATA/a.token")" node src/cli.ts task.revise < "$BC_DATA/edit.json"
```

- 只能使用原文 UTF-16 左闭右开偏移。服务核对底稿所属任务、正文文件 ID、文件名、区间和引文，不按字符串搜索定位。每个引文或指令上限 8,000 UTF-16 单元，HTTP 请求上限 65,536 字节。给定替换句可使用「改为」「改成」「替换为」「换成」，保留引号内的换行和空格。
- 仅 `status=completed` 表示已提交。核对 requestKey、sourceRevision、resultRevision、versionId、messageId、replyId、receiptId 和 replayed。即使后续有新版，相同授权原样重试仍指向原结果。查询 `revision.status` 要 taskId、requestKey，受托者另带原 grantId。只读回答为 readonly，待批为 pending，处理中为 processing，执行结果待核对为 unknown。reselect 要重选，stale 要刷新后重选，conflict 表示编号已用于其他输入，clarify 要补充明确新句。未认证或失权时不返回历史结果。
- 默认主助手为 writer。仅本人可用 `grant.issue` 将完整原请求加 helper、expiresAt 和 permission（revise 或 request）绑定为一次许可。revise 可直接使用。request 只准提交申请，助手携 grantId 调用 task.revise，得到申请编号和所需范围。本人按原授权记录核对，用 `grant.decide` 传 grantId 和 approve 布尔值，拒绝后该许可失效。批准后同一助手原样重试。撤销用 `grant.revoke`。本人用 `assistant.switch` 传 taskId 和 helper 会更新主助手并使旧选区许可和在途结果失效。助手只有指定标识与状态，读权另授。
- 给定新句直接在事务内拼接。改写先持久认领，事务外只传调用编号、片段与要求。服务内注入的测试适配器见 tests/b03-gateway.ts 和 tests/b03.test.ts，正式启动仅有本地规则。断联时保留 callId，原样重试仅按编号 lookup，未确认不再次生成。长时间未结束的认领在 30 秒后按未知处理，没有查询能力时保持待核对。确认后再核对会话、授权、主助手、原文和预期最新，短事务内一起保存要求、回复、版本、文件、来源、进展与最终回执。生成结果已确定而回执提交失败时原键重用已生成文字。可选 `BC_TRACE=1` 只记录关联摘要、阶段、分类和耗时，不记录引文、指令、文件内容或凭据。

### 升级、回退与独立复验

停掉所有使用该隔离站点的进程，核对 site.id、目录和数据库版本。按 B01 备份方法将完整目录复制到不存在的私有路径，备份名改为 backup-b02。检查 `PRAGMA user_version` 为 3 且完整性为 ok。新版首次打开 B02 库自动生成 before-b03-*.sqlite 一致快照，事务升级至 7，为旧正文分配文件 ID 和空附注，保留任务、版本、消息、归类、授权及历史回执。失败时停止写入、保留失败副本，用旧代码在独立备份副本复查。不要覆盖或混用数据库日志。

回退前停服并封存整个新版站点及日志。只在独立目录恢复升级前的整套备份，或复制同一时点的 site.id、*.token 和一致快照，将快照命名为 site.sqlite。用 B02 冻结代码 `5db5700b3db89a3ae59fd34f6652e25d76e52d03` 隔离复读，旧入口保持只读。新版历史、回执和未决调用留在封存库，需要时用相同新版在隔离副本核查。旧版不能直接打开新版库。

```sh
node --test tests/b03.test.ts tests/b03-recovery.test.ts
node --test tests/b02-upgrade.ts tests/b03-upgrade.ts
pnpm build
BC_EVIDENCE=.evidence/b03-browser node --test tests/b03.browser.ts
pnpm test
```

升级测试另跑，需本地 Git 对象中有 B01 和 B02 冻结版本。浏览器测试用 Chrome 鼠标和 375px 触控模拟，未覆盖真机。R23 未授权不执行。这里只支持 SQLite，不提供 PostgreSQL 结论。

并发准备可用 `node tests/b03-fixture.ts "$BC_DATA" 1000`，每名本人各 1,000 个任务，固定正文和索引，输出角色与随机记录 ID。每个任务有五版、五组文件、四条原消息和零份回执，末两版共享一次历史要求。夹具初始化不计入业务负载。加压时固定请求种子，轮换任务和底稿，保留热点。用多个独立 PORT 和同一 BC_DATA 做双进程竞争。读、有效改稿、重放、过期或竞争、越权分别约占 50%、20%、10%、10%、10%。记录各档实际连接、在途、排队、耗时、错误、资源与恢复，CLI 和 MCP 交叉请求单独记账。

对每笔请求在客户端保存主体、授权和撤销时序、请求摘要、预期底稿、选区、结果摘要和响应标识。预期正文由客户端从原底稿切片拼接后取 SHA-256，不能用服务返回的正文倒推。每次成功只增加一版、一对消息、一份回执、一条进展、一组文件和一条选区来源。重放和拒绝不增业务行，改写调用按独立 callId 逐笔核实。停压后正常修改并重启原库，三端复读。停服后运行 `node tests/b03-audit.ts "$BC_DATA/site.sqlite" [成功账本路径]`。只用于上述纯 B03 夹具，省略账本只做结构核对。可选 JSONL 每个唯一成功一行，含 receiptId、taskId、versionId、baseVersionId、messageId、replyId 和客户端预期 bodyHash（UTF-8 SHA-256 小写十六进制）。另核对每次拒绝、重放、原版哈希、实际调用、未决项、逐笔权限和时间线。正式分档压测及签收由独立验收执行。

## B04.1 · 下载、个人定稿与继续缩短

仅限本机私聊文字稿。个人定稿只记录本人的选择。任务保持开放，客户在原渠道确认。没有发布、对外消息、签收、交易、付款或结算动作。

### 从空账号体验

在新的隔离目录启动，记住同一目录供冷启动使用。若默认端口已占用，为本次实例另设空闲端口，不要操作正在运行的站点。

```sh
source /Users/lovelyjoy/Developer/BotCampHost/env.sh
cd /Users/lovelyjoy/Developer/BotCampHost/botcamp_new
umask 077
export BC_DATA="$(mktemp -d)/site"
pnpm build
pnpm site:init
pnpm start
```

1. 用新目录的 a.token 在 http://127.0.0.1:4317 登录，在「我的 Agent」分两行写下「宣传片口播」「脚本写好了，谁来一起拍？」并点「整理成稿」。
2. 点「继续修改」，填入下方文字并确认生成 V2。再点「继续修改」，填「来吧，今天就开拍！」并在末尾换行，确认生成 V3。

```text
🎬 把想法告诉你的搭档。

你们聊聊剧本，一起拍出第一条短片。
```

3. 直接点「下载稿件」，打开 UTF-8 的 `宣传片口播-V3-e10ea722.txt`。在版本按钮下的「任务要求」输入「第三版定稿」或「第三版就定稿吧」，点「发送要求」。确认 V3 有「已定稿」。继续输入「把文稿再缩短一点」，得到 V4。用顶部的「个人定稿 V3」「最新 V4」切换，或在稿件下选择任一版本。每版均可独立下载。
4. 关闭页面、停服，清空浏览器缓存。在原终端用同一 `BC_DATA` 运行 `pnpm start`，重登后从「最近在做」打开任务。最新 V4 与个人定稿 V3 应并存。用 `shasum -a 256` 比较重新下载前后的 V3。断网恢复后可重新下载。写入回执不明时保留页面，用「原请求重试」核对，关页后先重读再决定是否再次操作。
5. 也可在私聊输入「第三版定稿」或 `「宣传片口播」第三版就定稿吧`，明确选择任务后再发送。同名时核对时间、节选和标识。已有 V5 时仍可指定 V3。问句、否定、引述和版本不匹配均不改标记。换定稿前核对当前选择，另一端已更新时先重读，要求会保留。
6. 本地规则识别完整指令。版号支持「第三版」「第3版」或「V3」，中文数字支持一至九十九。缩短只针对当前最新版，按换行、中文句号、问号、叹号或分号删去最后一句或末行并保留末尾换行。无法再删时请选中文字修改。没有联网生成、任意旧稿缩写或对比功能。

### 服务契约和权限

继续使用 v1 的 POST、CLI 与 stdio MCP，三个入口采用相同的动作名和 JSON。先由本人 `task.read`，按版本号取 `history` 中的 versionId，再匹配 `files` 中的 fileId。没有个人定稿时无 `personalFinal` 字段，有时包含 versionId、number 和 generation。只读授权维持原有任务范围，不含成功回执。

| 动作 | 必填字段 | 结果与限制 |
| --- | --- | --- |
| `task.download` | taskId、versionId、fileId | status 为 ready 时只附 filename 和 body。保存 body 的原始 UTF-8 字节。每次 POST 重新鉴权，无可复用下载链接，不缓存，不写进度。文件名含清理后的标题、版号和正文 SHA-256 前八位，同名同版异文可区分。核账用完整摘要和获准的任务、文件标识。 |
| `task.finalize` | taskId、versionId、instruction、requestKey、expectedGeneration | instruction 指名的实际版本必须和 versionId 对应。expectedGeneration 用读取时的 generation，无定稿填 0。仅比较定稿序号，独立于最新版。 |
| `task.shorten` | taskId、versionId、instruction、requestKey | versionId 必须仍是最新稿。例句为「再短一点」。成功另存一版，底稿 ID、来源要求、署名和文件可重读。 |

- 写入仅在 status 为 completed 时完成，返回 versionId、number 和 receiptId。按站点、实际主体和请求键去重，跨动作共用键空间。原许可、原输入重放得到原结果，当前状态另查 `task.read`。冲突返回 conflict，过时底稿为 stale，错版为 reselect，意图不明确或无法再缩短为 clarify。
- 本人通过 `grant.issue` 传上表某一动作的全部必填字段，并加 permission（download、finalize 或 shorten）、当前主助手 helper（默认 writer）和未来 24 小时内的 expiresAt（毫秒）。若再传 `pending:true`，助手用完全一致的输入加 grantId 调用时只得 pending 和申请号。本人用 `grant.decide` 传 grantId 和 approve 布尔值。拒绝即失效。另可使用 `grant.revoke`。助手不得自批。下载限指定文件，可重复，写入限定一次原键。读、下载、缩短、选区修改、定稿分别授权。换主助手后即使换回，原有下载、定稿、缩短和选区委托均失效。注销会话不能重放。
- 仅本人用临时会话登录页面。助手验证走三入口。所有测试材料与凭据限隔离站点，开发登录码由本机管理员保管，不在日志中打印。

### B03 旧库与回退

先停止使用该隔离目录的所有进程，按上文方式将含 site.id、数据库、日志和开发身份的整个目录复制到全新私有路径，检查备份 `PRAGMA user_version` 为 4、`PRAGMA integrity_check` 为 ok。首次启动会额外生成 `before-b041-*.sqlite` 一致快照，事务升级到 7，保留原许可、行号、消息、文件、版本、进展和回执。历史版本不会自动定稿。失败时停止，保留现场，不重建目录。停写定稿可在所有实例启动时设置 `BC_FINAL_READONLY=1`，保留授权查询、下载与旧回执重放。完整回退须在另一隔离目录中用原 B03 代码打开升级前整套备份的副本。不要降级或覆盖新库，升级后新增的记录留在新版库中。

### 独立准备与核账

以下命令使用 Git 中的冻结版旧代码验证升级与回退。浏览器测试用本机 Google Chrome，窄屏为触控模拟。测试脚本创建临时站点并在退出时清理。证据输出目录应独立且不入库。

```sh
pnpm build
node --test tests/b041.test.ts tests/b041-recovery.test.ts
node --test tests/b02-upgrade.ts tests/b03-upgrade.ts tests/b041-upgrade.ts
BC_EVIDENCE="$(mktemp -d)" node --test tests/b041.browser.ts
pnpm test
```

独立压测可用以下固定输入生成合成站点。参数 100 表示每位本人 100 个同名任务，逐项交替止于 V3 与 V5，每次生成新的身份和 ID。清单仅含合成标识、版号、正文长度和摘要。授权须由测试本人通过实际服务另发。预建阶段不计入业务流量。

```sh
umask 077
RUN="$(mktemp -d)"
export BC_DATA="$RUN/site"
node tests/b041-fixture.ts "$BC_DATA" 100 > "$RUN/manifest.json"
node tests/b041-audit.ts "$BC_DATA/site.sqlite" > "$RUN/before.json"
PORT=0 pnpm start
# 记录服务实际打印的回环地址。调用三入口时将 BC_URL 设为该地址。
# 停服后核账
node tests/b041-audit.ts "$BC_DATA/site.sqlite" > "$RUN/after.json"
```

- 只读检查器限上述夹具及整理、追加、定稿、缩短场景。检查完整性、外键、版本链、进展、署名、回执、有效委托与选择序号。输出 versions 的 UTF-8 字节数与 SHA-256、actions 的授权、请求键摘要与回执、当前 choices 及全表计数。独立客户端仍须记录每次尝试、授权与撤回时序、预期文件和哈希、冲突、拒绝、实际状态与唯一回执。按 actor 和原请求键的 SHA-256 逐笔配对，勿仅对总数。
- 一次新定稿增加 2 条消息、1 条 draft_actions 和 1 条 receipts。generation 每任务从 1 起递增，最大值是当前定稿，回执的 version 为空，指定版本在 draft_actions.version。缩短同样增加两条消息、一个动作和一份回执，另增加版本、文件、进度各 1，generation 为空，两个 version 字段都指新稿。下载、拒绝、原键重放各项业务增量为零。核对 `grants`、`approvals`、`assistants`、`sessions` 的变化时分开统计授权和登录操作。
- 并发写用同一目录不同端口的进程。测试用网关只在临时库注入回执失败、SIGKILL 或提交后断连，双进程先各收到请求头再同时发请求体。正式服务无故障入口。S15-R01 结合页面请求、服务进程出站事件、SQLite 消息、动作、回执与表清单核对。正式分档压测、独立账本与验收由 QA 在冻结版另行执行。

## B04.2 · 从第三版改出第六版，直接对比两版改动

### 在隔离站体验

先加载本机环境，在项目根目录运行。下例新建一次性合成站，甲乙各有两项同名的「宣传片口播」。每项都有五个版本，V3 是个人定稿，V4 与 V5 共用一条历史消息，V5 直接源自 V2。目录仅供本地测试，凭据不进日志或 Git。

```sh
source /Users/lovelyjoy/Developer/BotCampHost/env.sh
cd /Users/lovelyjoy/Developer/BotCampHost/botcamp_new
export BC_RUN="$(mktemp -d)"
export BC_DATA="$BC_RUN/site"
node tests/b042-fixture.ts "$BC_DATA" 2 > "$BC_RUN/manifest.json"
node tests/b042-audit.ts "$BC_DATA/site.sqlite" > "$BC_RUN/before.json"
pnpm build && pnpm start
```

1. 在 Chrome 打开服务打印的回环地址。用该隔离目录内的甲登录码进入「我的 Agent」，从「最近在做」打开其中一项。点「查看 V3」再点「继续修改」。核对私聊中的任务名、短编号、版号和原文，可以换版或取消。
2. 在「整稿修改要求」输入 `把结尾改为『周五，一起开拍！』`，核对原结尾后确认生成 V6。也可返回私聊点原稿消息下的「回复」，或在私聊输入 `「宣传片口播」第三版，把结尾改为『周五，一起开拍！』`。同名时按短编号、时间和节选选任务。一条消息关联多版时另选具体版本。缺稿或过期时保留要求，点「重新选择」。断网后保留原页面，恢复连接后用原请求重试。
3. 在「版本记录与回执」核对 V3 底稿、当时最新 V5、署名及回执。最新稿是 V6，个人定稿仍是 V3。点「改动对比」默认看 V3 → V6。「对比基准」改成第二版，「查看版本」改成第五版。可互换左右、与原稿对比、展开相同正文，用 Esc 退出。重新打开历史稿也能对比。重启时仅在同一 BC_DATA 上再运行 `pnpm start`，清浏览器缓存后重新登录。
4. 从空站体验可把夹具和核账两行换成 `pnpm site:init`。输入两行「宣传片口播」「昨晚，我写完了一个剧本。」整理成 V1。分别在「继续修改」的「追加的正文」加入中段、旧结尾形成 V2、V3。回到 V1，选中开场句点「回复」改成另一句得 V4，再追加另一个结尾得 V5。在任务要求中发送「第三版定稿」，随后按上面步骤修改。选中文字时的「回复」可先复核，明确改稿只改选区。空站新稿附注为空，夹具另外覆盖各版附注不同的情形。

改结尾使用确定性本地文字规则。指令为「把结尾改为『新句』」，也接受「将」、改成、换成、替换为，以及成对的「」、双引号。只接收单行非空新句。最后一个非空行按句号、问号、感叹号和分号分句，英文句点不分句。末尾表情和引号随最后一句一起替换。保留前文、缩进、整理器的行首编号、尾随空白、换行与附注。无法确认或新旧句相同不写入。选「追加的正文」会另起一行追加，要求与正文分开输入。全程不接外部模型、签收、发布、收费或外发。

### 三入口与精确授权

HTTP POST `/api/v1/动作名`、`node src/cli.ts 动作名` 和 `node src/mcp.ts` 的 stdio 工具共享 v1 契约。先用本人的 `task.read` 获取 `history` 和 `files`，按 versionId 匹配正文 fileId。文件名相同也不能混用不同任务或版本的 ID，附注 noteId 不可当正文。

| 动作 | 输入及返回 |
|---|---|
| `task.continue` | 传 taskId、baseVersionId、该版 sourceId 和 fileId、expectedLatestVersionId、instruction、requestKey。成功返回 completed、任务、底稿、原来最新版本、新版本、版号、指令、作者、消息、回复及回执标识。旧键同输入重放原结果，同键异文或换目标冲突。异键争同一预期最新版只允许一次成功。 |
| `task.compare` | 传 taskId、right，可选 left。每侧含 versionId、fileId。省略 left 时沿 right 的真实 base 查找，首版返回 no_base。成功返回 compared、两侧标识与版号、可见的 sourceNumber 及 changes。逐项拼接 before 或 after 可重建对应正文，含原始行尾。类型为 same、insert、delete、replace。仅展示正文，附注不参与。 |
| `grant.issue` | 本人指定当前助手 helper、expiresAt。permission 为 continue 时带上完整续改输入。compare 每份正文各发一项，带 taskId、versionId、fileId。可加 pending=true 由本人再用 grant.decide 批准或拒绝。 |
| 助手调用 | 续改加 grantId。自选对比时左右各带自己的 grantId。默认对比只给 right 的 grantId 和顶层 baseGrantId。换任一侧重新核验。旧 read、download、revise 等许可不能代替。grant.revoke、换助手、到期后连同原键一起失效。本人会话注销后原会话不能使用。 |

对比在同一 SQLite 读快照完成，不新建回执或进度。按行找公共子序列，首尾相同内容先剥离。中间矩阵超过一百万格时把剩余部分作为一整块呈现，仍可逐字还原两侧。新版选区执行记录会保存预期最新版本，失效后提交及 `revision.status` 均提示 stale。旧库没有记录该字段的未决执行无法推断当时最新版本。

### 旧库升级、暂停与隔离回退

停掉所有使用该测试站点的进程。确认站点目录和 site.id 后，把完整目录复制到全新私有备份路径，含身份文件与 SQLite 日志。在备份运行 `sqlite3 -readonly "$BACKUP/site.sqlite" 'PRAGMA user_version; PRAGMA integrity_check; PRAGMA foreign_key_check;'`，B04.1 应为 5、ok、外键检查无行。首次用新版打开原隔离站时，先生成 `before-b042-*.sqlite` 快照，再事务升级到 7，保留行号及来源。出错即停，保留现场。在独立目录用 B04.1 原代码读取升级前整套备份的副本，切勿用旧程序覆盖新版库。升级后记录保留在新版库。

仅暂停改结尾时，所有实例设置 `BC_CONTINUE_READONLY=1` 后重启。拒绝新续改和相关新委托，保留原回执重放、来源、历史、定稿、下载和比较。恢复时移除此变量后重启。旧有追加、选区修改和个人定稿分别沿用已有规则。

### 自测与独立核账

```sh
pnpm build
node --test tests/b042.test.ts tests/b042-recovery.test.ts tests/b042-smoke.ts
node --test tests/b02-upgrade.ts tests/b03-upgrade.ts tests/b041-upgrade.ts tests/b042-upgrade.ts
BC_EVIDENCE="$BC_RUN/chrome" node --test tests/b042.browser.ts
pnpm test
```

压测用全新隔离站，把上面夹具数量改为每人 1,000 项，记录固定客户端种子、清单和起始核账结果。清单中的 grants 对应 writer 的 V2、V3、V5 比较权，reader 有任务读权，none 无权限。合成内容与任务次序确定，真实标识和凭据每次随机。客户端按任务串行更新 edit.expectedLatestVersionId，保留 V3 的 baseVersionId、sourceId、fileId，用新键和新结尾持续另存。预期字节由清单 prefix、新句和 suffix 拼接。分散任务与热点分开，争用时只按成功结果更新预期，复用同键验证重放。独立记录每次发起、完成、冲突、拒绝、撤权、授权变化与实际在途，预建数据不计入请求量。测试脚本 b042-smoke 只做 8 个任务、64 次续改的可重复性检查。

每次唯一成功向客户端 JSONL 写一行 receiptId、taskId、versionId、baseVersionId、expectedLatestVersionId、messageId、replyId、actor、bodyHash，最后一项为客户端独立预期正文的 UTF-8 SHA-256 小写十六进制。停压并完成恢复请求和原库冷重启复读后，在停服库运行以下命令。

```sh
node tests/b042-audit.ts "$BC_DATA/site.sqlite" "$BC_RUN/before.json" "$BC_RUN/success.jsonl" > "$BC_RUN/after.json"
```

每次新续改增加 messages 两行，versions、files、progress、draft_actions、receipts 各一行。历史版本、来源、文件字节与个人定稿不变。对比、拒绝、冲突及重放均不写业务行。核对 before 与 after 的 counts、hashes、versions、finals 和 writes，登录、换助手、授权和撤权另按客户端时间线核实。只提供数据库路径可生成基准快照。核账脚本不接收令牌，不输出正文，不代替正式压测和逐笔授权审查。

## B04.3 · 引用整稿或一句话先复核，决定后再改稿

### 从空账号体验

在项目目录建独立的本机合成站。以下操作不使用已有站点。

```sh
source /Users/lovelyjoy/Developer/BotCampHost/env.sh
cd /Users/lovelyjoy/Developer/BotCampHost/botcamp_new
export RUN_DIR="$(mktemp -d)"
export BC_DATA="$RUN_DIR/site" PORT=0
pnpm build
pnpm site:init
pnpm start
```

1. 打开终端显示的回环地址。按 B01 的方式用此目录的甲登录码进入「我的 Agent」。新私聊输入两行「宣传片口播」「🎬 现在出发」，点「整理成稿」得到 V1。
2. 在「继续修改」追加「支持离线使用。」得到 V2。再按相同路径分两行追加「☕ 明天见。」「支持离线使用。」得到 V3。可发「第三版定稿」。用「补充文字资料」分次保存 `功能说明：支持离线使用` 和 `验证通过：支持离线使用`。文字资料不增加稿件版本。
3. 在 V3 正文中选中第二处「支持离线使用」，点「回复」。核对引用栏的任务、短编号、版本和位置。选错时取消后重选。问「这句话属实吗？」，只勾选第二条资料并发送。答复显示原句、结论、所用本地记录和回执。只问措辞时可发「这句怎么样？」，只给本地文字提示。字数和核实原意仍走原来的只读问答。
4. 点「引用整稿」，在「核对原句」填 `支持离线使用`，问「这个功能上线了吗？」，只勾选功能说明。应显示未核实，缺上线记录。再试不选资料、选错主题，以及另存 `验证未通过：支持离线使用` 并同时勾选两条相反的验证记录。四种情况都不产生新版。
5. 退出再登录或重启服务后，在原任务打开「复核记录」，也能从私聊里的复核消息找回。此时仍为 V3。重新选第二处点「回复」，单独发送 `改为「计划支持离线使用」`。只生成 V4，个人定稿和原复核仍指向 V3。查看 V3 时可再次引用该历史版。

### 依据、权限与退路

- 只做本地规则核对。资料限本人在该任务亲自补充且仍归于原任务的文字，每次本人指定零至八条。每条资料只写一项记录，先写「功能说明」「验证通过」「验证未通过」「上线记录」或「未上线记录」，接中英文冒号和原句。原句可跨行，换行位置须一致。完整比对原句，忽略首尾空白和末尾单个句号。格式不明、近义或范围不同的资料不作肯定依据。正反记录冲突会单列。核实是否上线、核对含“上线”或“发布”的原句时，只采纳对应的上线或未上线记录。只看到功能说明或普通验证，不能证明已上线。提问示例为 `「预约功能已经上线」属实吗？`。范围不清或另有条件时请分开核对。回复只说明这些本地记录能支持什么，不联网、不独立实测、不调用模型或审批服务。
- 改稿和查证分开发送。选中第二处「支持离线使用」，发 `改为周六，请主助手查上线记录` 会保留选区和输入，提示澄清。单发 `替换成下周一发布` 可直接改稿。正文里若有问题或动作，用一对完整引号标明字面内容，例如 `改为「上线了吗？」` 或 `改为「查资料」`。只有引号里的文字属于这次替换，带着另一条要求要重新分开发送。
- 可问 `请核实一下，支持离线使用是否属实？` 或 `资料是否支持「 支持离线使用 」？`。称呼、引导词、引号两侧空白仅用于识别问题。核对依据时保留原句内部的空白、标点和换行。换了主语或增加条件时，原句的记录不足以得出肯定结论。重开与重放保留当时的原始记录。独立核账发现旧结论与材料不符时会报错，需保留原记录调查。
- 已确认引用后，在正文外拖动或跨界选择不会替换引用或丢掉重试。提交结果不明时点「原请求重试」。主动取消、切换版本或账号后不要沿用旧引用。改稿时权限失效会清除任务和引用，同账号私聊中未发送的输入保留。
- 三端使用同一 `packages/contracts/index.ts`。`task.review` 指定 taskId、versionId、fileId、question、focus、materialIds、requestKey 和 scope。选句用 `{kind:'selection',start,end,excerpt}`，起止按 UTF-16 左闭右开，focus 为原选句去首尾空白。整稿用 `{kind:'whole',bodyDigest}`，摘要为该版完整 UTF-8 正文 SHA-256 小写十六进制，focus 填本版待核原句。不能丢掉选区改查整稿。范围失效应重选。结果不明时原样同键重试。首次受理返回 `replayed: false`，重放为 `true`，复核与回执标识不变。改问题、资料或范围要用新键。
- 本人可通过 `review.list` 按 taskId 分页取索引，再以 taskId、reviewId 调 `review.read`。普通任务读取不返回复核对话或其他人私有的文字资料，私聊索引不携带原结论。资料移出原任务后，关联复核详情和原键重放也受限。在该条资料当前所在任务用「纠正归类」恢复正确归属后再核对。
- 助手用原有 `grant.issue` 委托。四种范围分别是 `review_draft`（任务、版本、文件）、`review_source`（任务及每条 messageId）、`review`（含请求键的完整复核输入）和 `review_history`（任务及 reviewId）。提交时提供动作 grantId、draftGrantId、与 materialIds 同序的 sourceGrantIds。读历史时 grantId 换为独立历史委托，同样验证稿件与全部资料。只撤销动作会禁止该动作重放，只撤销历史会禁止该历史查询。撤销稿件或资料、到期、切换助手均阻止依赖这些权限的访问。旧权限不代替上述授权。待批或拒绝不写复核。缺失、失效和撤权优先于待批。私密历史对缺少完整资料或草稿权限的助手统一拒绝。仅原提交助手同时持有原稿件及所有原资料的有效授权时，才可见该历史授权待批。
- 用 SIGTERM 或 SIGINT 停服后，等待已受理的请求结束和服务正常退出，再备份或重开。停服后不再受理新业务，原保活连接也不能提交第二笔。客户端未收到回执时，冷开后以原键和原内容重试，核对原复核与回执标识。
- 暂停自动识别时，所有服务进程以 `BC_REVIEW_EXPLICIT_ONLY=1` 重启，选句后点「只复核」再提问。整稿复核与历史仍可用。恢复正常启动后重新打开任务。
- 旧站先停服，核对站点标识，在全新私有路径备份整个目录及日志。真实父版 `ed2c703e0c77c6e55f036d225349065657870b11` 的库版本为 6。首次打开生成 `before-b043-*.sqlite` 一致快照，事务升级到 7。核实 `PRAGMA integrity_check` 返回 ok、`PRAGMA foreign_key_check` 无行。失败保留现场，切勿重建。回退要在另一目录用父版打开升级前完整备份的副本，或用同站点原身份、标识和一致快照另存为 site.sqlite。不要混用日志或原地降级。升级后的记录留在新版库，不会出现在父版中。

### 独立复验

下列夹具用空站公开业务动作生成两位本人、每人两份同名任务、每份三版、个人定稿 V3、两处重复句和六条文字资料。输出为合成请求清单，登录码只在独立站点目录。`ask` 是第二处选句，`whole` 是整稿核对上线，`edit` 是另发改稿。

```sh
export RUN_DIR="$(mktemp -d)"
export BC_DATA="$RUN_DIR/site" PORT=0
node tests/b043-fixture.ts "$BC_DATA" 2 > "$RUN_DIR/requests.json"
node tests/b043-audit.ts "$BC_DATA/site.sqlite" > "$RUN_DIR/before.json"
pnpm start
```

核账前先预置需要的委托，再生成 before.json。停服后执行 `node tests/b043-audit.ts "$BC_DATA/site.sqlite" "$RUN_DIR/before.json" "$RUN_DIR/success.jsonl" > "$RUN_DIR/after.json"`。success.jsonl 由客户端独立生成，按 reviews 或 edits 数组的脱敏字段，每个新受理回执一行，失败和重放不重复记。每次主动撤权另记一行 `{"revoked":"授权 ID 的 SHA-256 小写十六进制"}`，示例见 `tests/b043-recovery.test.ts`。这条核账路径限预置身份和授权的合成站点，期间只复核、直接改稿和撤权。单独传库路径只做结构快照。逐笔对照独立客户端记录的主体、授权时间、任务和版号、文件与原句、资料顺序、问题、预期结论及回执。每次新复核只增一条 reviews、两条 messages、一张 receipts，回执 version 为空。纯复核期间版本、文件字节、署名与来源、定稿和进展均不变。拒绝与重放增量均为零。单独改稿另计。定向运行 `node --test tests/b043*.test.ts`、`node --test tests/b043*.browser.ts` 和 `node --test tests/*-upgrade.ts`。正式分档压测和独立验收由 QA 执行。
