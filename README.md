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
5. 断网时不要刷新或编辑原文，恢复连接后点「重试整理」复用请求键。若已关页，先重登核对最近任务再决定是否新建。更改内容是新请求。服务中断时直接用原目录重启，保留 SQLite 日志，不要手工删除。发现损坏、目录不符或未知库版本时停服并核对路径；必要时在独立目录恢复同一时点的整套备份。首次打开基准空库时从 schema 1 事务升级至 2，旧程序不能读新版库；回退 B00 须隔离使用原备份，不覆盖交付库。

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
- 新项目无历史站点，S01-R02、S02-R01 不适用。仅实现本地文字整理，不含附件、V2、联网模型、定稿、对外发送。无真机、云端、多站点部署或完整 S14、S15 验收结论。
