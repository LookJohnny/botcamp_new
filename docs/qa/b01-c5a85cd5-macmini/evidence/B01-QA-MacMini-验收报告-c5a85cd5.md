# BotCamp B01 在 Mac mini 独立复验报告（含 B00 前置、T01–T10 功能与故障注入、T11 大规模并发压测）

- **验收结论**：**通过（PASS）**（关联 Lead「BotCamp 迁移核验与 Mac mini 复验」事项；停在 B01，未开 B02）
- **常驻 QA 平台与模型档位**：Google Antigravity（`bot.json` `agent: "antigravity"`），当前会话模型与推理档为 **`Gemini Carbon`（高推理档 `High`）**；临时 Agent / 子任务调用数：`0`
- **唯一正式项目根目录**：`../../../..`（全程只读，未初始化 `.local`，保留原有 `AGENTS.md`、`team/当前任务.md`、`team/并发压测验收.md` 迁移状态，实测前后快照 diff 为零）
- **历史快照目录**：`$BOTCAMP_HOST/snapshot`（全程只读，未复用旧库或旧身份）
- **被测冻结提交（B01 `HEAD`）**：`c5a85cd5eebd387dbf2b30f52b6179f09afa1116`
- **父提交（B00 `HEAD~1`）**：`0b7db0b2a23dc216b483f52a2ae51573d4cab41a`
- **QA 独立运行根目录**：`../../b01-c5a85cd5-macmini`（干净检出副本 `repo/` 的 `git status --porcelain=v1` 为空）
- **Mac mini 硬件与系统环境**：
  - 机器与芯片：Mac mini，**Apple M4**（10 核物理 / 10 核逻辑），**16 GB** 内存（`17,179,869,184` B）
  - 操作系统：**macOS 26.3**（Build `25D125`，Darwin `25.3.0` `RELEASE_ARM64_T8132 arm64`）
  - 系统描述符与监听队列上限（未修改任何内核参数）：`ulimit -n = 1048575`，`kern.ipc.somaxconn = 128`
  - 工具链（`source $BOTCAMP_ENV`）：Node **`v24.23.0`**（`$BOTCAMP_HOST/toolchain/bin/node`）、pnpm **`10.34.9`**（`$BOTCAMP_HOST/toolchain/bin/pnpm`），与预期版本完全一致
  - 真实浏览器：Google Chrome **`159.0.8154.108`**

---

## 一、真实执行命令与退出码汇总

所有命令均在 `source $BOTCAMP_ENV` 后针对 QA 独立干净副本执行：

| 序号 | 执行命令 | 退出码 | 耗时 / 关键输出 | 日志路径 |
|---|---|---|---|---|
| 0 | B00 父提交 `0b7db0b2a23dc216b483f52a2ae51573d4cab41a` 独立干净检出 + `pnpm install --frozen-lockfile --offline && pnpm build && pnpm test:headless && pnpm test:e2e` | `0` | 构建 `66ms`，无界面 `2/2` 通过，Chrome E2E `1/1` 通过 | `../../b01-c5a85cd5-macmini/evidence/logs/00-b00-parent-verify.log` |
| 1 | `cd ../../b01-c5a85cd5-macmini/repo && pnpm install --frozen-lockfile` | `0` | `38.8s`，锁定解析 `120` 个依赖包 | `../../b01-c5a85cd5-macmini/evidence/logs/01-pnpm-install.log` |
| 2 | `cd ../../b01-c5a85cd5-macmini/repo && pnpm check`（`tsc --noEmit`） | `0` | 严格 TypeScript 零错误 | `../../b01-c5a85cd5-macmini/evidence/logs/02-pnpm-check.log` |
| 3 | `cd ../../b01-c5a85cd5-macmini/repo && pnpm build`（`pnpm check && vite build`） | `0` | `547ms`，产出 `dist/index.html` 与静态资源 | `../../b01-c5a85cd5-macmini/evidence/logs/03-pnpm-build.log` |
| 4 | `cd ../../b01-c5a85cd5-macmini/repo && pnpm test:headless` | `0` | `4.30s`，随附无界面测试 `11/11` 通过 | `../../b01-c5a85cd5-macmini/evidence/logs/04-shipped-headless.log` |
| 5 | `cd ../../b01-c5a85cd5-macmini/repo && BC_EVIDENCE=../../b01-c5a85cd5-macmini/evidence/shipped-e2e pnpm test:e2e` | `0` | `5.95s`，随附浏览器测试 `4/4` 通过 | `../../b01-c5a85cd5-macmini/evidence/logs/05-shipped-e2e.log` |
| 6 | `node ../../b01-c5a85cd5-macmini/qa-scripts/qa-headless-audit.mjs` | `0` | `5.63s`，QA 独立设计的 B00、T01–T09 全路径与反例/故障注入全部通过 | `../../b01-c5a85cd5-macmini/evidence/logs/06-qa-headless-audit.log` |
| 7 | `node ../../b01-c5a85cd5-macmini/qa-scripts/qa-browser-audit.mjs` | `0` | `3.93s`，真实 Chrome 桌面（`1440×900`）与窄屏（`375×812`）独立实测通过并留存 12 张全页截图 | `../../b01-c5a85cd5-macmini/evidence/logs/07-qa-browser-audit.log` |
| 8 | `node ../../b01-c5a85cd5-macmini/qa-scripts/qa-t11-loadtest.mjs` | `0` | `112s`，T11 逐档至 `1,000` 并发持续 `61.03s`，完成 `373,533` 次业务请求，停服重启逐笔核对 `74,930` 套记录 100% 一致 | `../../b01-c5a85cd5-macmini/evidence/logs/08-qa-t11-loadtest.log` |

---

## 二、逐项验收清单与实测证据（B00、T01–T11）

| 编号 | 状态 | 新机独立实测覆盖与反例验证 | 实际数据库计数与证据摘要 |
|---|---|---|---|
| B00 · S01-R01 | **通过** | `NODE_ENV=production` 拒建站（退出码 `1`，零落盘）；未建站先开库失败关闭；新建隔离站点目录权限 `0700`、5 份合成 `*.token`（`a`/`b`/`reader`/`writer`/`none`）权限 `0600`；首次启动 `PRAGMA user_version` 由 `1 -> 2`；`GET /api/v1/health` 返回 `200 {version:1,ok:true,site:"ref-redacted"}` 及 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`CSP`；伪造 `Host: localhost:<port>` 与跨域 `Origin` 均 `403`；超 `64KB` 请求体 `400`；关闭重开 `site.id` 与 `identities=5` 一致；重复建站、跨站换库、未知 `user_version=99`、截断 `0B`、删库重开全部失败关闭且不静默另建空库；`v1` 六项契约成功/拒绝样例通过，严拒自报 `actor`、未知字段、纯空白、NUL 字节与 `>8000` 字符。 | 正常站点 `identities=5`；全部异常场景新增库文件 `0` |
| T01 · S02-R02 | **通过** | 本人 `a` 输入两行「周五前交第一版\n下周一复核」并明确执行 `organize`：桌面与窄屏浏览器中验证仅按回车换行时数据库写入为 `0`；点击「整理成稿」后生成唯一任务（标题 `周五前交第一版`）、唯一标注 `V1` 与 `本地规则整理` 的稿件（正文 `1. 周五前交第一版\n2. 下周一复核`，`sourceId === messageId`）和唯一 `receiptId`；页面 DOM、“查看原文”焦点定位、“版本记录与回执”四项 UUID 与服务端 `task.read` 重读及只读 SQLite 完全一致。 | `tasks/messages/versions/receipts` 由 `0/0/0/0` → `1/1/1/1`（`+1`） |
| T02 · S02-R03 | **通过** | 无界面分别实测 `SIGINT`（Ctrl+C）与 `SIGTERM` 停服重启；真实 Chrome 桌面（端口 `55188`）与窄屏（端口 `55202`）实测关闭整个浏览器上下文清空内存与缓存、`SIGINT` 停服、原 `BC_DATA` 目录同端口重启、新上下文重登 `a` 并从「最近在做」找回原任务。 | 四项 ID 完全不变；`versions.body` UTF-8 字节数恒为 `43` B（SHA-256 `e48863ec71fcb38ed137b54df048acc8c503b3f4679681a7376ae9aeb2bc80a4`）；四表计数恒为 `1/1/1/1`（增量 `+0`） |
| T03 · S02-R04 | **通过** | 三套独立同构站点分别通过 HTTP `fetch`、`node src/cli.ts` 子进程（核对退出码 `0`/`1`）、真实 `@modelcontextprotocol/sdk` stdio `node src/mcp.ts`（核对 `tools/list` 6 项 Schema、`structuredContent`、`textContent` 与 `isError`），执行 `session.info`、`task.submit`、`task.list`、本人 `task.read`（含 `receiptId`）、`reader` 受托 `task.read`（不含 `receiptId`）、只读越权写 `403`、无权读 `403`、同键改文 `409`、自报 `actor` `400`、`grant.revoke` 及撤权后再读 `403`。 | 三入口规范化业务投影 `1:1:1` 完全一致；每站点计数均为 `tasks/messages/versions/receipts/grants = 1/1/1/1/1` |
| T04 · S02-R05 | **通过** | 同站点同主体 `a` 持同一 `requestKey` 同时发起 `18` 路跨端并发（`10` HTTP + `4` CLI + `4` MCP），随后再按 MCP → CLI → HTTP 顺序重放；另测受托 `writer` 持有效单次授权跨 MCP 与 HTTP 重放。 | 全部返回同一 `{taskId, messageId, versionId, receiptId}`；单主体业务写入仅 `+1` |
| T05 · S02-R06 | **通过** | 验证 5 类冲突与隔离反例：① 同键改第二行 → `409 conflict`；② 同键末尾多 `\n`（整理后正文虽同、原文不同）→ `409 conflict`；③ 本人同键重放夹带 `taskId/grantId` → `403 forbidden`；④ `writer` 获两份同键同文授权 `g1/g2`，交完 `g1` 后用同键切到 `g2` → `409 conflict`；⑤ 第二本人 `b` 使用与 `a` 相同 `requestKey` 提交 → 生成 `b` 独立任务与回执，读 `a` 原任务返回 `403`。 | 所有被拒/冲突请求写入增量 `+0`；`a`、`writer(g1)`、`b` 各自独立落库合计 `3/3/3/3` |
| T06 · S02-R07 | **通过** | `a` 创建 2 份私稿后，`b` 与 `none` 持已知 `taskId` 与随机 UUID 经 HTTP/CLI/MCP 读取均返回同样 `{version:1,ok:false,error:"forbidden"}`（`403`，无存在性侧信道、无标题/正文/计数/回执泄露）；请求体伪造 `actor`/`owner` 返回 `400 invalid`；跨站 `a.token`、非法格式与空令牌返回 `401 unauthenticated`；`b` 的 `task.list` 为 `[]`，助手 `task.list` 为 `403`。 | 全部攻击后五张业务表写入增量严格为 `+0` |
| T07 · S02-R08 | **通过** | `reader`/`writer`/`none` 自批 `grant.issue`、`b` 越权给 `a` 任务发授权均 `403`；过期或超 `24h` 的 `expiresAt` 均 `400`；`reader` 仅可读获准 `task1`（无 `receiptId`），读 `task2`、列目录、写稿、撤权均 `403`；`writer` 单次提交授权严格绑定 `(helper, taskId, grantId, requestKey, source_digest)`，缺 `grantId`、多一空格、换键、换 `taskId`、换 `reader` 代交均 `403`，合规提交后任务归 `a` 所有且 `writer` 自身不可读（`403`）。 | 越权尝试增量 `+0`；合规单次委托写入 `+1` |
| T08 · S02-R09 | **通过** | 本人 `a` 经 CLI 撤销 `reader` 读授权、已提交 `writer` 写授权及未提交 `lateGrant`（`b` 越权撤 `a` 授权 `403`）：跨 HTTP/CLI/MCP 验证 `reader` 重读 `403`、`writer` 原参数幂等重放 `403`（不泄露历史 `receiptId`）、`writer` 迟到首交 `403`；另以真实墙钟 `250ms` TTL 等待 `320ms` 实测自然到期后重读与重放均由 `200` 变为 `403`；`a` 重读原 V1 完好不变。 | 撤权与到期后所有重读/重放/迟到提交写入增量 `+0` |
| T09 · S02-R10 | **通过** | 9A：服务端提交后客户端立即销毁 HTTP 响应流模拟丢响应，随后 HTTP+CLI+MCP 并发同键重试，全部取回同一回执 `ref-redacted`（计数 `1/1/1/1`）；9B：SQLite 注入持久化 `BEFORE INSERT ON receipts` 抛错触发器，HTTP 返回 `503 unavailable`，四表回滚为 `0/0/0/0` 零孤稿，移除触发器后同键重试恢复为 `1/1/1/1`；9C：子进程写完 `tasks/messages/versions`、写 `receipts` 前触发 `SIGKILL`，不手工清理日志直接启动 `src/server.ts`，`integrity_check=ok` 且自动回滚为 `0/0/0/0`，同键重试后为 `1/1/1/1`。 | 故障期间零孤稿、零半份记录；恢复后严格 `1/1/1/1` |
| T10 · S02-R11 | **通过** | 真实 Chrome 桌面（`1440×900`）与窄屏（`375×812`）从空账号实测：拒绝错误登录码及 `reader`/`writer`/`none` 助手登录码（提示“助手不能登录私人工作区。”）；断网点「整理成稿」告警且保留两行原文、无假“已保存”、DB 为 `0`；恢复联网后拦截丢弃已落库响应仍提示“未能确认保存”并保留原文（DB 为 `1`）；再点「重试整理」确认三次请求复用同一 `requestKey` 且仅生成 `1` 份 V1；全程无横向溢出，`localStorage/sessionStorage/cookie` 均为空；在 `a` 留未发私密草稿并断网报错后退出登录，切换 `b` 登录，输入框为空、列表显示“还没有私人稿件”，整页 HTML 不含 `a` 的草稿、正文、标题或四项 UUID。 | 桌面与窄屏独立站点均为 `1/1/1/1`，切号后 `b` 零泄露、写入增量 `+0` |
| T11 · 并发压测 | **通过** | 按 `team/并发压测验收.md` 在新机独立逐档升至 `1,000` 个并发虚拟客户端（目标档持续 `61.03s`），全程完成 **`373,533`** 次真实业务请求，含高压 CLI/MCP 交叉与撤权、`120` 路同键争用与同键异文冲突、停压恢复与停服重启全量 SQLite 逐笔核账。详见第三节。 | `tasks/messages/versions/receipts` 均为 **`74,930`**，`grants = 1,034`，逐笔 `100%` 吻合 |
| S01-R02 / S02-R01 | **不适用** | 旧工程路径与历史差额核查，本项目为从零新建工程，按当前任务规定不适用（不记为通过）。 | — |

---

## 三、T11 · Mac mini（Apple M4）大规模并发压测与核账详情

- **隔离实例与连接策略**：
  - 回环地址与独立端口：`http://127.0.0.1:PORT`
  - 独立一次性站点目录：`../../b01-c5a85cd5-macmini/site-qa-t11`（`siteId: ref-redacted`）
  - 随机种子：`20261221`
  - 虚拟客户端与连接模型：`1,000` 个独立虚拟客户端，每客户端独占 1 个 `http.Agent({ keepAlive: true, maxSockets: 1 })`（对应 `1,000` 条真实并发 TCP 连接），按每批 `50`（`<= macOS kern.ipc.somaxconn=128`）建立长连接；闭环零人工思考延迟；单请求超时 `15,000ms`。
  - 初始种子数据：`32` 条任务（`a: 20, b: 12`）、`1,028` 条授权（含有效读 `8`、已撤读 `4`、已交后撤写 `8`、未交先撤写 `8` 及预签单次写授权池 `1,000`）。
  - 混合业务比例：约 `60%` 授权读取（`a`/`b` 读本人任务与 `task.list`、`reader` 读有效受托任务并校验无 `receiptId`）、`20%` 新键整理提交（`a`、`b` 与受托 `writer`）、`10%` 同键幂等重试（逐笔校验四项 ID 一致）、`10%` 跨账号/无权/撤权再读/撤权重放/撤权迟到提交/同键改文冲突（逐笔校验 `403`/`409` 及零多余字段）。

### 1. 分档并发、吞吐、延迟、拒绝与资源峰值（Mac mini Apple M4 实测）

| 档位 | 持续时间 | 活跃客户端 / 独立 TCP / 在途 (P50/P95/峰) | 发起 / 完成请求 | 吞吐 (req/s) | 总延迟 P50 / P95 / P99 / Max (ms) | 写提交 P50 / P95 / P99 (ms) | `task.list` P50 / P95 / Max (ms) | 预期拒绝 (403/409) | 超时 / 非预期失败 | 服务端 CPU(均/峰) & RSS 峰 / 发压端 RSS 峰 |
|---|---|---|---|---|---|---|---|---|---|---|
| 预热 `20` | `3.00s` | `20 / 20 / (20/20/20)` | `21,881 / 21,881` | `7,285.3` | `2.47 / 5.00 / 7.26 / 15.67` | `2.74 / 5.30 / 7.39` | `4.19 / 7.79 / 13.52` | `2,194` | `0 / 0` | `95.1% / 100.1%`, `151.9 MB` / `152.7 MB` |
| 第一档 `50` | `15.21s` | `50 / 50 / (50/50/50)` | `84,691 / 84,691` | `5,568.8` | `6.88 / 19.21 / 28.71 / 57.98` | `7.16 / 19.33 / 28.56` | `16.31 / 31.36 / 50.33` | `8,571` | `0 / 0` | `94.7% / 97.3%`, `302.5 MB` / `284.9 MB` |
| 第二档 `200` | `15.26s` | `200 / 200 / (200/200/200)` | `63,405 / 63,405` | `4,155.7` | `44.28 / 90.48 / 122.00 / 279.60` | `44.49 / 91.33 / 121.31` | `91.60 / 210.78 / 279.60` | `6,280` | `0 / 0` | `93.3% / 99.6%`, `463.5 MB` / `562.6 MB` |
| 第三档 `500` | `15.43s` | `500 / 500 / (500/500/500)` | `49,945 / 49,945` | `3,237.1` | `146.99 / 240.79 / 311.53 / 880.17` | `146.51 / 239.79 / 292.96` | `383.33 / 692.67 / 880.17` | `5,034` | `0 / 0` | `95.5% / 103.3%`, `536.2 MB` / `701.5 MB` |
| 目标档 `1,000` | `61.03s` | `1000 / 1000 / (1000/1000/1000)` | `153,369 / 153,369` | `2,512.9` | `379.19 / 585.46 / 795.26 / 2783.76` | `377.54 / 573.57 / 749.66` | `984.46 / 1997.86 / 2783.76` | `15,323` | `0 / 0` | `96.6% / 105.6%`, `998.7 MB` / `956.5 MB` |

- **全程累计完成真实业务请求数**：**`373,533` 次**（预热+四档 `373,291` 次 + 两轮 `120` 路同步突发 `240` 次 + 停压恢复提交与读取 `2` 次；另加高压交叉 CLI/MCP 业务操作），全程同时在途峰值 `globalInFlightPeak = 1,000`，客户端 Agent 排队峰值 `0`，**超时 `0`，套接字错误 `0`，非预期失败 `0`（`0.0000%`）**。
- **预期拒绝业务语义核验明细（预热+四档共 `37,402` 次）**：跨本人读 `403` 共 `6,284` 次、无权/只读越权助手 `403` 共 `6,172` 次、撤权后再读 `403` 共 `6,088` 次、撤权后重放已交稿 `403` 共 `6,369` 次、撤权后迟到提交 `403` 共 `6,319` 次、同键改文冲突 `409` 共 `6,170` 次，全部严格返回 `{version:1,ok:false,error}` 且零内容泄露、零业务落盘。

### 2. 高压期间真实 CLI / MCP 交叉访问与撤权、同步突发争用

- **高压 CLI / stdio MCP 实时交叉与撤权**：
  - `500` 并发档：CLI 本人提交 `606.33ms`（`taskId: ref-redacted`）→ MCP 读取 `333.96ms` & MCP 同键重放一致 → CLI 发放读/写/迟到三类授权 → MCP `reader` 读取（无 `receiptId`）与 MCP `writer` 提交 `396.14ms`（`taskId: ref-redacted`）→ 高压中途 CLI 执行三笔 `grant.revoke` → CLI 与 MCP 双端验证撤权后再读、撤权重放、撤权迟到提交（`ref-redacted`）全部 `403 forbidden`。
  - `1,000` 并发档：CLI 本人提交 `1,177.35ms`（`taskId: ref-redacted`）→ MCP 读取 `1,178.72ms` & MCP 重放一致 → MCP `writer` 受托提交 `1,105.03ms`（`taskId: ref-redacted`）→ 高压中途 CLI 执行三笔 `grant.revoke` → CLI 与 MCP 双端验证撤权后再读、撤权重放、撤权迟到提交（`ref-redacted`）全部 `403 forbidden`。
- **同步突发争用（`120` 条独立 TCP 连接同刻并发释放）**：
  1. 同合法新键 `sync-burst-same-1` 争用：总耗时 `7.88ms`（P50 `4.39ms` / P95 `6.75ms` / P99 `6.97ms`），`120/120` 全部返回完全相同的四项标识，数据库仅新增 `1` 套记录。
  2. 同新键双内容冲突 `sync-burst-conflict-1`（`60` 路 A vs `60` 路 B）：总耗时 `6.92ms`（P50 `3.74ms` / P95 `5.96ms` / P99 `6.18ms`），胜出方 A `60/60` 返回同一 `200` 回执，冲突方 B `60/60` 返回 `409 conflict`，数据库仅新增 `1` 套 A 的记录。

### 3. 停压恢复耗时与重启后 SQLite 逐笔核账依据

- **停压恢复与重启耗时**：
  - 停压后在途请求排空耗时：**`0ms`**
  - 停压后立即执行正常用户 `task.submit` + `task.read` 往返耗时：**`1.09ms`**
  - `SIGTERM` 优雅停服关闭耗时：**`28.91ms`**（退出码 `0`）
  - 原 `BC_DATA` 目录冷重启就绪耗时：**`140.28ms`**，重启后经 HTTP、CLI、MCP 三端复读停压恢复稿及同步突发稿均完全一致。
- **SQLite 数据库计数与逐笔对账依据**（停服后以 `DatabaseSync(..., { readOnly: true })` 直接核验 `../../b01-c5a85cd5-macmini/site-qa-t11/site.sqlite`）：
  - `PRAGMA integrity_check = ok`，`PRAGMA quick_check = ok`
  - 表计数：**`tasks = 74,930`**（其中 `owner='a'` 为 **`37,601`**，`owner='b'` 为 **`37,329`**）、**`messages = 74,930`**、**`versions = 74,930`**、**`receipts = 74,930`**、**`grants = 1,034`**
  - 四表内连接（`tasks JOIN messages JOIN versions JOIN receipts`）条数：**`74,930`**
  - QA 发压端独立账本已确认成功提交条数：**`74,930`**（逐笔比对每条记录的 `(actor, request_key)` 唯一性、`taskId`、`messageId`、`versionId`、`receiptId`、`owner`、`grantId`、`title`、两行原文 `text`、V1 整理正文 `body` 及正文 SHA-256 摘要，账本全量聚合 SHA-256 为 `ea99d49a1109001a4cb130a0ead5f13c7b85b9026cf758f4fd3132ce67df6e3f`）
  - 异常核查结果：重复键 **`0`**、已确认写入丢失 **`0`**、孤立或半份记录 **`0`**、已撤权未使用授权落库 **`0`**（逐一查库确认 `revokedUnusedGrants` 的预分配 `taskId` 在 `tasks` 表均不存在）、超时或状态未决请求 **`0`**。

### 4. 新机实测边界与观察（不外推云端）

1. **`task.list` 全量返回与尾延迟基线**：当前 B01 `task.list` 无分页且服务端对返回全量列表做 Zod 严格校验。在 Apple M4 上单账号累积约 `3.76` 万条任务时，目标 `1,000` 并发档的写提交最大延迟为 `1,171.74ms`（P99 `749.66ms`），而 `task.list` 的 P50 为 `984.46ms`、P99 为 `2,312.95ms`、最大尾延迟为 `2,783.76ms`，服务端 RSS 峰值 `998.7 MB`，作为后续目录分页优化的本机单实例基线。
2. **冷 TCP 连接突发探针（Mac mini Apple M4 独立观察）**：在不改系统默认 `kern.ipc.somaxconn = 128` 前提下，另在独立一次性站点（`site-qa-t11-coldsyn`，测后已销毁）实测无连接池单刻同时发起 `400` 条全新 TCP 冷连接提交：得益于 Apple M4 更高的单核事件循环 `accept()` 消费速度，`400/400` 全部 `200` 成功（超时 `0`，总耗时 `184.82ms`，P50 `97.87ms` / P99 `180.95ms`，停服核对 SQLite 四表 `400/400/400/400`、`integrity_check=ok`）。但受限于内核 `somaxconn = 128`，更高规模瞬时无池冷连接仍受 BSD SYN 队列上限约束，本报告仅记录本机实测表现，不外推更高无池冷连接或线上云端容量。
3. **非阻断交互细节观察**：窄屏（`375×812`）点击「打开任务列表」后因 `<main inert>` 使焦点落回 `document.body`，未将焦点移入抽屉前直接按 `Escape` 不会触发 `.workspace` 的 `onKeyDown`（`stillOpenBeforeFocus: true`）；点击抽屉关闭按钮、右侧遮罩、任务项或焦点进入抽屉后按 `Escape`（`closedAfterFocusEsc: true`）均可正常收起。

---

## 四、临时进程收尾、脱敏与源工程零改动核验

- **临时进程收尾**：压测与浏览器审计结束后执行 `ps -ef` 核查，所有临时 `node src/server.ts`、`node src/mcp.ts`、`node src/cli.ts` 及无头浏览器进程均已退出（残留进程数 `0`）。
- **源工程与快照零改动证据**：
  - `../../../../.local` 不存在（未初始化正式项目 `.local`）。
  - 实测前后对比 `source-pre-snapshot.txt` 与 `source-post-snapshot.txt`（`diff -u` 输出为空）：`HEAD` 仍为 `c5a85cd5eebd387dbf2b30f52b6179f09afa1116`、`HEAD~1` 仍为 `0b7db0b2a23dc216b483f52a2ae51573d4cab41a`，工作区原有迁移状态（`M AGENTS.md`、`?? team/并发压测验收.md`、`!! team/当前任务.md` 等）及文件 SHA-256 完全未变。
  - QA 证据目录 `../../b01-c5a85cd5-macmini/evidence` 全量扫描全部合成 `*.token` 值，匹配数为 `0`（完全脱敏）。

---

## 五、证据文件索引与未验证范围

### 1. 新机完整证据路径
- **新机验收报告**：`../../b01-c5a85cd5-macmini/evidence/B01-QA-MacMini-验收报告-c5a85cd5.md`
- **QA 独立审计与压测脚本**：
  - `../../b01-c5a85cd5-macmini/qa-scripts/qa-headless-audit.mjs`
  - `../../b01-c5a85cd5-macmini/qa-scripts/qa-browser-audit.mjs`
  - `../../b01-c5a85cd5-macmini/qa-scripts/qa-t11-loadtest.mjs`
- **结构化统计 JSON**：
  - `../../b01-c5a85cd5-macmini/evidence/qa-headless-report.json`
  - `../../b01-c5a85cd5-macmini/evidence/qa-browser/qa-browser-report.json`
  - `../../b01-c5a85cd5-macmini/evidence/qa-t11/qa-t11-report.json`
- **浏览器全页截图（共 24 张）**：
  - QA 独立桌面与窄屏截图（12 张）：`../../b01-c5a85cd5-macmini/evidence/qa-browser/desktop-01..06.png`、`narrow-01..06.png`
  - 随附 E2E 截图（12 张）：`../../b01-c5a85cd5-macmini/evidence/shipped-e2e/`
- **真实命令日志与源目录前后快照**：`../../b01-c5a85cd5-macmini/evidence/logs/`（`00-b00-parent-verify.log` 至 `08-qa-t11-loadtest.log`、`source-pre-snapshot.txt`、`source-post-snapshot.txt`）

### 2. 未验证范围声明
- 未验证手机真机系统浏览器、云端/公网/多节点部署、外部关系型数据库/缓存、物理断电或磁盘坏道；本卡不含附件、多任务归类、V2、联网模型、定稿、外发或收费，不签收完整 `S14`、`S15`，未开启 `B02`。
