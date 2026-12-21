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
