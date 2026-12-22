# BotCamp B02 在 Mac mini 独立初验报告（含 B01 回归、B02-01 至 B02-07 全量与故障注入、B02-08 千并发压测与核账）

- **验收结论**：**通过（PASS）**（关联 Lead「B02 · 从同名任务中找对原稿并续写 V2」工单；停在 B02，未修改应用代码，未开始 B03）
- **常驻 QA 平台与模型档位**：Google Antigravity（`bot.json` `agent: "antigravity"`），当前会话模型与推理档由本会话生效的模型配置确认为 **`Gemini Neon`（最高推理档 `XHigh`）**；临时 Agent / 子任务调用数：`0`
- **唯一正式项目根目录**：`../../../..`（全程只读，未初始化 `.local`，保留原有 `AGENTS.md`、`team/并发压测验收.md`、`team/当前任务.md` 等工作区状态，实测前后快照 `diff -u` 为零）
- **被测冻结提交（B02 `HEAD`）**：`5db5700b3db89a3ae59fd34f6652e25d76e52d03`
- **唯一父提交（B01 `HEAD^`）**：`c5a85cd5eebd387dbf2b30f52b6179f09afa1116`
- **QA 独立运行根目录**：`../../b02-5db5700b-macmini`（干净检出副本 `repo/` 与父提交副本 `repo-b01-parent/` 的 `git status --porcelain=v1` 均为空）
- **Mac mini 硬件与系统环境**：
  - 机器与芯片：Mac mini，**Apple M4**（10 核 CPU），**16 GB** 内存（`17,179,869,184` B）
  - 操作系统：**macOS 26.3**（Build `25D125`，Darwin `25.3.0` `RELEASE_ARM64_T8132 arm64`）
  - 系统上限（未修改任何全局/内核限制）：`ulimit -n = 1048575`，`kern.ipc.somaxconn = 128`
  - 工具链（`source $BOTCAMP_ENV`）：Node **`v24.23.0`**、pnpm **`10.34.9`**、Python **`3.14.3`**
  - 真实浏览器：Google Chrome **`159.0.8154.108`**

---

## 一、真实执行命令与退出码汇总

所有命令均在 `source $BOTCAMP_ENV` 后针对 QA 独立干净副本执行：

| 序号 | 执行命令 | 退出码 | 耗时 / 关键输出 | 日志路径 |
|---|---|---|---|---|
| 1 | `cd ../../b02-5db5700b-macmini/repo && pnpm install --frozen-lockfile` | `0` | `989ms`，锁定解析 `120` 个依赖包 | `../../b02-5db5700b-macmini/evidence/logs/01-pnpm-install.log` |
| 1b | `cd ../../b02-5db5700b-macmini/repo-b01-parent && pnpm install --frozen-lockfile --offline` | `0` | `899ms`，父提交 `c5a85cd5` 隔离环境就绪 | `../../b02-5db5700b-macmini/evidence/logs/01b-b01-parent-install.log` |
| 2 | `cd ../../b02-5db5700b-macmini/repo && pnpm check`（`tsc --noEmit`） | `0` | 严格 TypeScript 零错误 | `../../b02-5db5700b-macmini/evidence/logs/02-pnpm-check.log` |
| 3 | `cd ../../b02-5db5700b-macmini/repo && pnpm build`（`pnpm check && vite build`） | `0` | `468ms`，产出 `dist/index.html`、`dist/assets/index-*.css` 与 `dist/assets/index-*.js` | `../../b02-5db5700b-macmini/evidence/logs/03-pnpm-build.log` |
| 4 | `cd ../../b02-5db5700b-macmini/repo && pnpm test:headless` | `0` | `4.52s`，随附无界面测试 `19/19` 通过（含 B00/B01 回归与 B02 测试） | `../../b02-5db5700b-macmini/evidence/logs/04-shipped-headless.log` |
| 5 | `cd ../../b02-5db5700b-macmini/repo && node --test tests/b02-upgrade.ts` | `0` | `187.9ms`，随附旧库升级与回退测试 `1/1` 通过 | `../../b02-5db5700b-macmini/evidence/logs/05-shipped-upgrade.log` |
| 6 | `cd ../../b02-5db5700b-macmini/repo && BC_EVIDENCE=../../b02-5db5700b-macmini/evidence/shipped-e2e pnpm test:e2e` | `0` | `12.08s`，随附 Chrome E2E 测试 `7/7` 通过并留存截图 | `../../b02-5db5700b-macmini/evidence/logs/06-shipped-e2e.log` |
| 7 | `node ../../b02-5db5700b-macmini/qa-scripts/qa-b02-headless-audit.mjs` | `0` | `7.00s`，QA 独立设计的 `7/7` 章节（B00/B01 回归、B02-01–B02-07 全功能、反例、故障注入与真 B01 服务旧库升级/3类故障回退）全部通过 | `../../b02-5db5700b-macmini/evidence/logs/07-qa-headless-audit.log` |
| 8 | `node ../../b02-5db5700b-macmini/qa-scripts/qa-b02-browser-audit.mjs` | `0` | `9.52s`，真实 Chrome 桌面（`1440×900`）与窄屏（`375×812`）从空账号独立实测全部通过并留存 `20` 张全页截图 | `../../b02-5db5700b-macmini/evidence/logs/08-qa-browser-audit.log` |
| 9 | `node ../../b02-5db5700b-macmini/qa-scripts/qa-b02-loadtest.mjs` | `0` | `117s`，B02-08 逐档至 `1,000` 并发持续 `61.42s`，累计 **`354,046`** 次真实业务请求，4 轮 `120` 路同步突发 + 500/1000 档高压 CLI/MCP/撤权交叉 + 停压恢复 + 冷重启 + `tests/b02-audit.sql` 及独立账本 `100%` 逐笔核账通过 | `../../b02-5db5700b-macmini/evidence/logs/09-qa-b02-08-loadtest.log` |

---

## 二、逐项验收清单与实测证据（B02-01 至 B02-08 与 B01 回归）

| 编号 | 状态 | QA 独立实测覆盖与反例验证 | 关键增量与独立证据摘要 |
|---|---|---|---|
| **B00/B01 回归** | **通过** | 复验 `NODE_ENV=production` 拒建站（退出码 `1`，零落盘）、目录 `0700` 与 `*.token` `0600`、`Cache-Control: no-store`/`nosniff`/`CSP`、伪造 `Host` 与跨源 `Origin` 均 `403`、超 `64KB` 请求体 `400`、空白/NUL/超 `8000` 字符与自报 `actor` 均 `400`、`user_version=99`/截断 `0B`/缺库/跨站换库全部 fail-closed；随附 `tests/base.*`/`service.test.ts`/`fault.test.ts`/`T01–T10` 全部通过。 | 异常场景新增库文件 `0`；`19/19` 无界面 + `7/7` E2E 通过 |
| **B02-01 目录** | **通过** | 四任务两篇同名场景：默认 `task.list` 严格按进展序号倒序返回最近 `3` 项（含 `updatedAt`、`number`、`excerpt`），网络层拦截确认**所有 `task.list` 响应均不含 `body` 字段**且多字节 CJK+Emoji 长稿节选严格 `<= 120` 码点；展开「查看全部任务」可见第 `4` 项，点「收起」复位前 `3` 项；12 项任务按 `limit=3` 翻页中途对第 4 页旧任务追加 V2 并新建第 13 项，续翻旧 `cursor` 仍精准得原快照 12 项（不重不漏、旧页仍显 V1），刷新后最新序正确；跨账号复用 `cursor` 严守 `owner` 隔离；`chat.list` 12 条/页翻页完整；桌面与窄屏浏览器实测返回私聊精准保留 `scrollTop=52` 与未发草稿，退出换号 `b` 清空一切状态且 `localStorage/sessionStorage/cookie` 均为空。 | 无界面快照总计 `12/12`（零重复零遗漏）；桌面/窄屏实测 `13/13` 次 `task.list` 载荷均无 `body` |
| **B02-02 消歧** | **通过** | 四任务两篇同名「春季口播」（周五到店 vs 周一直播）另加乙的同名机密任务，即使被多条后续任务掩埋，`task.choose` 仍经精确标题索引仅返回本人可见的 `2` 条候选（含时间、版号、短 ID 与可区分节选，`status: "choose"`，保留原 `instruction`，无 `receiptId`，绝不泄露乙的同名任务）；未选择、点「取消」、按 `Escape`、无匹配标题（可切换「从所有任务中选择」）、跨任务 `baseVersionId`（`403`）及版本过期冲突（`409`）均**零误写**、不另建任务，且保留私聊原要求与编辑框待补文字。 | 所有消歧、取消、无匹配与冲突反例下 `tasks/messages/versions/receipts/progress` 增量均为 `+0` |
| **B02-03 续稿** | **通过** | 从空账号亲自建立四任务，选中「春季口播（周五到店）」V1 并追加「到店请带邀请函」：严格区分 `instruction`（入 `messages.text`）与 `text`（入 `messages.addition` 并仅换行追加至 `versions.body`），`method="本地文字追加"`、`baseVersionId===V1`、`sourceId===messageId`、`author==="a"`；原 V1 原始字节 SHA-256 恒定不变，同名「周一直播」全文与计数原封不动；验证在头版为 V2 时基于历史版 V1 分支生成 V3（`baseVersionId===V1`、`number===3`）；独立两次 CLI 运行 `node tests/b02-fixture.ts <新目录> v5 15` 核验拒覆写已有目录、输出无令牌、双本人均具 V1–V5 链且 V3 恰含 **2 行**完全相同的「到店请带邀请函」，`tests/b02-audit.sql` 零异常。 | 续稿单次增量 `tasks/messages/versions/receipts/progress = +0/+1/+1/+1/+1`；V1 BLOB 哈希前后 `100%` 一致 |
| **B02-04 归类** | **通过** | `task.note` 仅归档文字（无 `versionId`，版本数不变，增量 `+0/+1/+0/+1/+1`）；`message.move` 分别实测移动 `note`、`append` 要求消息及 `V1 organize` 原消息并做多跳改归与归回，直接读库核验 `messages.id`、`task`（不可变 `originTaskId`）、`owner`、`author`、`created`、`kind`、`text`、`addition` 与原任务 `versions` 历史来源全部原样保持，仅 `assigned` 更新且两任务各记进展（增量 `+0/+0/+0/+1/+2`）；**目标读者严格隔离**：`reader` 获目标任务读权后，跨 HTTP/CLI/真实 MCP 读取目标任务、尝试读源任务、`task.list`、`task.choose`、`chat.list`，均与改归前基线字节一致，零泄露源任务私密文本/ID/回执；跨账号、同任务自移（`400`）、过期源归属（`409`）、只读助手尝试改归（`403`）全部拒绝且零写入。 | 目标读者跨 HTTP/CLI/MCP 泄露计数 **`0`**；改归不改原消息/版本/权限 |
| **B02-05 授权** | **通过** | 在三套独立同构站点分别走 HTTP、CLI（校验退出码 `0`/`1`）与真实 `@modelcontextprotocol/sdk` stdio MCP（校验 `tools/list` 11 项 Schema、`structuredContent===JSON.parse(text)`、`isError`），归一化对比全部 11 项操作的成功/只读投影/冲突/拒绝/非法/撤权结果实现 **1:1:1 完全一致**；实测全部 5 类授权（`read`/`submit`/`append`/`note`/`move`）的严格字段绑定、拒自批、拒跨账号授权/撤权、拒本人带 `grantId`、拒改任意单字段、拒两份同键授权混用（`409`）、受托写不隐含读权（`403`）、**旧 B01 `submit` 授权严禁用于 `append`/`note`/`move`**（`403`）；实测撤权后跨三端重读/重放/迟到提交全 `403`，另以真实墙钟 `280ms` TTL 等待 `360ms` 验证自然到期后立即由 `200` 变为 `403`。 | 三入口规范化投影差异 **`0`**；所有越权/失权/到期/旧权限越界写入增量 **`+0`** |
| **B02-06 并发与故障** | **通过** | 启动双独立 Node 服务进程共享同一 SQLite 站点：① 跨双进程 HTTP+CLI+MCP `24` 路同键并发 `task.append` 全得同一回执（`+1`）；② 同键换正文/指令/目标/操作全 `409`；③ 双进程 `20` 路异键同预期头版并发 `task.append` 严格 `1` 胜 `19` 冲突（`+1`）；④ 双进程 `12` 路异键并发 `message.move` 严格 `1` 胜 `11` 冲突；⑤ 持久化 SQLite `BEFORE INSERT ON receipts` ABORT 触发器覆盖 `task.append`/`task.note`/`message.move` 全返回 `503` 且四表及 `assigned` 完整回滚零孤稿；⑥ 子进程写回执前 `SIGKILL` 覆盖 `task.append` 与 `message.move`，不手工清日志重开后自动完整回滚且同键重试成功；⑦ 已提交丢响应（销毁 HTTP 响应流）后再由另一端追加 V6，仍可用原键经 HTTP/CLI/MCP 精准取回已提交的 V5 回执且不多写。 | 故障回滚残留 **`0`**；同键恢复重复写入 **`0`**；异键静默覆盖 **`0`** |
| **B02-07 持久化与回归** | **通过** | 用真实 B01 父提交 `c5a85cd5` 独立启动 HTTP 服务创建真实 v2 旧库（含甲乙多稿、有效/已撤读权、已交/未交 B01 单次整理权）并另验 0 任务空 v2 旧库；完整备份后先注入 **3 类迁移故障**（已有 `progress` 表 DDL 冲突、孤立任务不完整 B01 记录、只读目录导致 `VACUUM INTO` 备份失败），均抛错停止且原库仍停在 `user_version=2`、V1 字节不变；正常以 B02 服务打开自动生成 `before-b02-<uuid>.sqlite` 一致快照（v2/`integrity_check=ok`）并事务升级至 `user_version=3`；核验原 V1 字节、回执、署名（含 `writer`）、旧同键重放及旧授权完全延续，旧 `submit` 权不可续稿，旧 B01 代码拒开 v3 库（`Incompatible site`）；**两条回退路径**（整目录备份副本 + `site.id`/`*.token` + 自动快照）均由真实 B01 服务启动读回一致；实测 `SIGINT`/`SIGTERM` 冷重启与真实桌面/窄屏 Chrome 清缓存冷重启、换号零泄露。 | 升级前备份、3 类故障回退、2 条旧版恢复路径、桌面/窄屏冷重启全部通过；`tests/b02-audit.sql` 全 `0` |
| **B02-08 独立压测** | **通过** | 见下节详情。预热后 50/200/500 档各 `>=15s`、1,000 并发持续 `61.42s`，累计 **`354,046`** 次真实业务请求，含高压 CLI/MCP/撤权交叉、4 轮 `120` 路同步突发、停压恢复、冷重启与独立账本逐笔核账。 | 超时 `0`、非预期错误 `0`；`108,468` 条回执 / `72,546` 版稿件 / `90,995` 条消息与独立账本 **`100%`** 逐笔吻合 |

---

## 三、B02-08 · Mac mini（Apple M4）千并发压测、同步突发与核账详情

- **隔离实例与参数配置**：
  - 冻结提交：`5db5700b3db89a3ae59fd34f6652e25d76e52d03`
  - 隔离站点目录与回环地址：`../../b02-5db5700b-macmini/site-qa-b02-08`（`siteId: ref-redacted`，监听 `127.0.0.1:PORT` / 重启后 `127.0.0.1:PORT`）
  - 固定随机种子：`2026122102`
  - 连接与虚拟客户端模型：`1,000` 个独立虚拟客户端，每客户端独占 `http.Agent({ keepAlive: true, maxSockets: 1 })`（对应 `1,000` 条独立持久 TCP 连接），按每批 `50`（`<= somaxconn=128`）建连；闭环零人工思考延迟；单请求超时 `15,000ms`。
  - 初始种子基线（**不计入压测业务请求数**）：`tasks=2,249`（含 `tests/b02-fixture.ts` 生成的双本人各 `1,000` 历史任务 + 4 项指定任务含两篇同名「春季口播」与到店 V1–V5 重复句 + 240 项受托专用任务 + 1 项撤权重放样本）、`messages=2,659`（含由私密任务改归至 `a` 的夏季预告并由 `reader` 持续验证隔离的机密资料）、`versions=2,258`、`receipts=2,660`、`progress=2,661`、`grants=247`（涵盖有效读、已撤读、旧 B01 `submit`、已交后撤 `append`、未交先撤 `append` 及 240 份预签有效受托 `append`/`note` 授权）。
  - 实测业务混合比例（预热 + 4 档共 **`353,563`** 次请求）：
    - 目录、翻页、候选及历史读取（含 `task.list` 默认 3 项与游标翻页、`task.choose`、`chat.list`、本人与受托 `reader` `task.read`）：`194,698` 次（**`55.07%`**）
    - 独立任务合法续稿（`task.append`，含最新底稿追加、约 15% 历史 V1 分支追加及受托 `writer` 续稿）：`70,275` 次（**`19.88%`**）
    - 补文字与纠正归类（`task.note` `18,045` + `message.move` `17,469`）：`35,514` 次（**`10.04%`**）
    - 同键幂等重试（跨 `append`/`note`/`move`/`submit` 及受托重放，逐笔核对返回回执一致）：`17,419` 次（**`4.93%`**）
    - 消歧、冲突、越权与撤权：`35,657` 次（**`10.08%`**），明细为同名消歧 `task.choose` `7,309`（`200 status:"choose"` 无回执）、过期版本冲突 `409` `7,085`、同键改文冲突 `409` `7,229`、跨账号读 `403` `4,215`、无权/只读越权/B01 旧权越界 `403` `3,653`、撤权重读与重放 `403` `3,065`、撤权迟到提交 `403` `3,101`。

### 1. 分档并发、吞吐、延迟、预期拒绝与资源峰值（Apple M4 实测）

| 档位 | 持续时间 | 活跃客户端 / 独立 TCP / 在途 (P50/P95/峰) / 排队峰 | 发起 / 完成请求 | 吞吐 (req/s) | 总延迟 P50 / P95 / P99 / Max (ms) | `task.list` P50 / P95 / P99 / Max (ms) | `task.append` P50 / P95 / P99 / Max (ms) | 预期拒绝 (403/409) | 超时 / 非预期失败 | 服务端 CPU(均/峰) & RSS 峰 / 发压端 RSS 峰 |
|---|---|---|---|---|---|---|---|---|---|---|
| 预热 `20` | `3.01s` | `20 / 20 / (20/20/20) / 0` | `12,273 / 12,273` | `4,077.4` | `4.42 / 8.94 / 12.99 / 36.56` | `4.26 / 8.43 / 12.86 / 34.78` | `4.55 / 9.31 / 13.10 / 36.56` | `969` | `0 / 0` | `93.8% / 95.9%`, `141.17 MB` / `198.11 MB` |
| 第一档 `50` | `15.23s` | `50 / 50 / (50/50/50) / 0` | `46,778 / 46,778` | `3,071.4` | `15.11 / 26.45 / 34.70 / 134.23` | `14.97 / 26.50 / 34.65 / 132.49` | `15.26 / 26.57 / 35.17 / 134.23` | `3,725` | `0 / 0` | `87.8% / 95.8%`, `261.63 MB` / `221.89 MB` |
| 第二档 `200` | `15.27s` | `200 / 200 / (200/200/200) / 0` | `48,258 / 48,258` | `3,160.3` | `61.81 / 77.60 / 107.20 / 185.83` | `61.77 / 77.65 / 106.64 / 146.30` | `61.96 / 77.87 / 106.45 / 185.83` | `3,791` | `0 / 0` | `80.6% / 84.1%`, `277.02 MB` / `300.92 MB` |
| 第三档 `500` | `15.49s` | `500 / 500 / (500/500/500) / 0` | `48,994 / 48,994` | `3,162.9` | `153.68 / 189.22 / 213.53 / 364.30` | `153.83 / 189.55 / 213.94 / 302.28` | `153.94 / 188.94 / 213.36 / 223.49` | `3,985` | `0 / 0` | `76.1% / 81.9%`, `287.50 MB` / `321.45 MB` |
| 目标档 `1,000` | `61.42s` | `1000 / 1000 / (1000/1000/1000) / 0` | `197,260 / 197,260` | `3,211.7` | `307.23 / 351.39 / 414.26 / 666.57` | `307.10 / 351.21 / 414.18 / 612.58` | `307.62 / 351.87 / 414.94 / 666.57` | `15,878` | `0 / 0` | `77.3% / 82.4%`, `292.05 MB` / `367.31 MB` |

- **目标档 `1,000` 并发主要操作分位延迟补充（ms）**：
  - `task.choose`（`21,459` 次）：P50 `307.01` / P95 `351.36` / P99 `412.32` / Max `616.43`
  - `chat.list`（`15,167` 次）：P50 `306.86` / P95 `349.63` / P99 `410.66` / Max `458.38`
  - `task.read`（`36,495` 次）：P50 `307.00` / P95 `351.17` / P99 `414.77` / Max `665.81`
  - `task.note`（`11,219` 次）：P50 `306.85` / P95 `354.76` / P99 `420.51` / Max `619.46`
  - `message.move`（`9,961` 次）：P50 `307.90` / P95 `350.77` / P99 `412.57` / Max `577.99`
  - `task.submit`（`4,153` 次）：P50 `306.68` / P95 `345.49` / P99 `407.40` / Max `455.71`
- **全程累计完成真实业务请求数**：**`354,046` 次**（预热+四档 `353,563` + 4 轮 `120` 路同步突发 `480` + 停压恢复 3 步业务流 `3`；另含 500 档与 1,000 档两轮高压 CLI/MCP/撤权交叉完整序列），**超时 `0`、套接字错误 `0`、非预期失败 `0`（`0.0000%`）**。

### 2. 高压期间 CLI / 真实 MCP 交叉访问与撤权、四轮 120 路同步突发

- **高压 CLI / stdio MCP 实时交叉与撤权**：
  - `500` 并发档（启动时在途 `500`，全流程 `10.92s`）：CLI/MCP 同名 `task.choose` 候选一致 → CLI 创建交叉任务（`ref-redacted`，`517.91ms`）并发放 `read`/`append`/`note`/`move`/`late-append` 五类授权 → MCP `writer` 续稿（`472.18ms`）、CLI 同键重放一致、MCP `writer` 归档机密资料并改归至目标任务（`305.34ms`）→ MCP `reader` 读目标任务（`463.69ms`）验证零机密泄露且无 `receiptId` → CLI 撤回全部 5 份授权 → CLI 与 MCP 复验重读/重放/迟到提交全 `403`。
  - `1,000` 并发档（起止全程在途均稳定在 `1,000`，全流程 `21.67s`）：同类全链路交叉验证全部通过（CLI 建任务 `ref-redacted` `882.29ms`，MCP 续稿 `912.46ms`，MCP 改归 `581.13ms`，MCP 目标读者隔离验证 `881.05ms`，撤权后 CLI/MCP 重读/重放/迟到全 `403`）。
- **四轮同步突发争用（`120` 条独立 TCP 连接同刻并发释放）**：
  1. **同键并发续稿**（`burst-same-ap-1`）：总耗时 `6.46ms`（P50 `3.68ms` / P99 `5.72ms`），`120/120` 全部 `200` 且返回同一 `versionId=ref-redacted`，仅新增 `1` 版。
  2. **同键双内容冲突**（`60` 路变体 A vs `60` 路变体 B）：总耗时 `6.26ms`（P50 `3.51ms` / P99 `5.57ms`），胜出方 A `60/60` 返回同一 `200`（`versionId=ref-redacted`），冲突方 B `60/60` 返回 `409 conflict`，仅新增 `1` 版。
  3. **异键争用同一底稿**（`120` 个不同 `requestKey` 同指同一 `expectedLatestVersionId`）：总耗时 `7.25ms`（P50 `3.92ms` / P99 `6.50ms`），严格 `1` 路 `200`（`versionId=ref-redacted`）、`119` 路 `409 conflict`，零静默覆盖。
  4. **异键争用同一消息改归**（`120` 个不同 `requestKey` 同移同一消息至两目标）：总耗时 `7.79ms`（P50 `4.24ms` / P99 `7.02ms`），严格 `1` 路 `200`（目标 `ref-redacted`）、`119` 路 `409 conflict`。

### 3. 停压恢复、冷重启与独立账本全量核账结果

- **停压恢复与冷重启指标**：
  - 停压后在途排空耗时：**`0ms`**
  - 停压后立即执行正常用户 `task.choose` → `task.append`（为到店 V5 续写 V6）→ `task.read` 完整三步耗时：**`1.66ms`**
  - `SIGTERM` 优雅关闭耗时：**`15.15ms`**（退出码 `0`）；原目录冷重启就绪耗时：**`530.88ms`**
  - 冷重启后经 HTTP、CLI、真实 stdio MCP 三端复读停压恢复 V6 与同步突发 4 版任务均 `100%` 一致。
- **结构核查（`tests/b02-audit.sql`）与客户端独立账本逐笔对账**：
  - `PRAGMA integrity_check = ok`，`PRAGMA quick_check = ok`，`PRAGMA foreign_key_check = 0`；`broken_versions = 0`、`broken_tasks = 0`、`broken_messages = 0`、`broken_receipts = 0`（原始输出见 `../../b02-5db5700b-macmini/evidence/qa-b02-08/b02-audit-sql.txt`）。
  - 六张表全量计数与独立账本 **`100%` 逐行吻合**：
    - `tasks = 2,256`、`messages = 90,995`、`versions = 72,546`、`receipts = 108,468`、`progress = 125,941`、`grants = 257`
    - 按 `(actor, operation)` 分布：`a(submit:1,132 / append:50,592 / note:13,096 / move:12,762)`、`b(submit:1,124 / append:19,575 / note:5,231 / move:4,709)`、`writer(append:123 / note:122 / move:2)`
    - 逐笔比对每条回执的 `(actor, request_key)`、`receiptId`、`grant_id`、`task`、`operation`、`message`、`version`，每条消息的不可变 `originTaskId`、当前 `assigned`、`owner`、`author`、`kind`、`text`、`addition`，每版稿件的 `number`、`baseVersionId` 与精确正文 `body` 全部一致；已撤权未使用授权落库 **`0`**；对账全量聚合 SHA-256：**`b484ef525922ea0c33f7fe3e87045bd7905299404422263dce1dd65f92ebf0b0`**。

### 4. 与 B01 大列表表现对照与负载差异说明（不外推云端）

1. **目录分页带来的显著尾延迟与内存改善**：
   - 在 B01（`c5a85cd5`）Mac mini 复验中，`task.list` 无分页并每次全量拉取与校验约 `3.76` 万条任务，1,000 并发下峰值吞吐 `2,512.9 req/s`，`task.list` P50 `984.46ms` / P99 `2,312.95ms` / Max `2,783.76ms`，服务端 RSS 峰高达 `998.7 MB`。
   - 在 B02（`5db5700b`）中，`task.list` 采用固定快照游标分页（默认 `limit=3`、翻页 `limit=10`，节选 `<=120` 码点，利用 `recent(owner,seq)` 与 `activity(task,seq)` 索引），`task.choose` 按 `title_scope(owner,title)` 精确索引。在 `2,256` 任务、`125,941` 条进展记录、`90,995` 条消息和 `72,546` 版稿件规模下，1,000 并发峰值吞吐升至 **`3,211.7 req/s`**（`+27.8%`），`task.list` 延迟降至 P50 **`307.10ms`** / P99 **`414.18ms`** / Max **`612.58ms`**（最大尾延迟较 B01 下降 **`4.5×`**），服务端 RSS 峰降至 **`292.05 MB`**（下降 **`3.4×`**），CPU 均值 `77.3%` / 峰 `82.4%`。
2. **负载结构差异与实测边界说明**：
   - B01 压测写流量全部为新建任务（`task.submit` 20%，使单账号任务数增至 `3.76` 万），而 B02 压测以双本人各 `1,000+` 历史任务为基线，将 30% 写流量分布在多版续稿（`task.append` 20%）、纯归档（`task.note` 5%）和跨任务改归（`message.move` 5%，每次写 2 条 `progress`），同时混合同名消歧、游标翻页、私聊翻页与目标读者隔离检查。
   - 本报告结论仅代表 Mac mini（Apple M4 / 16 GB / SQLite 本机单实例）实测边界，不外推线上多节点容量；单个任务详情 `task.read` 当前返回该任务完整版本历史与可见讨论，本轮每热点任务约 `72` 版表现平稳（P99 `414.77ms`），若未来单任务累积数千长版本，仍需按需考虑单任务历史分页。

---

## 四、临时进程收尾、脱敏扫描与源工程零改动核验

- **临时进程收尾**：实测末段巡检并清理 1 枚由首轮浏览器脚本启动异常遗留的孤立 QA 服务进程（PID `69992`，确认属于本次 QA 临时副本），最终 `ps -ef` 复核 `b02-5db5700b-macmini` / `src/server.ts` / `src/mcp.ts` / `src/cli.ts` 残留进程数为 **`0`**。
- **源工程与快照零改动证据**：
  - `../../../../.local` 不存在。
  - `diff -u` 比对 `source-pre-snapshot.txt`（跳过时间戳首行）与 `source-post-snapshot.txt` 输出为空：`HEAD` 仍为 `5db5700b3db89a3ae59fd34f6652e25d76e52d03`、`HEAD~1` 仍为 `c5a85cd5eebd387dbf2b30f52b6179f09afa1116`，工作区状态与关键文件 SHA-256 完全未变。
- **脱敏扫描**：遍历本次全部 QA 临时站点采集 `85` 份合成 `*.token`，全量扫描 `../../b02-5db5700b-macmini/evidence` 下所有文本、日志、JSON 与 Markdown 报告，命中数为 **`0`**。

---

## 五、证据文件绝对路径索引与未验证范围

### 1. 完整证据路径
- **本次独立验收报告**：`../../b02-5db5700b-macmini/evidence/B02-QA-MacMini-验收报告-5db5700b.md`
- **QA 独立审计与压测脚本**：
  - `../../b02-5db5700b-macmini/qa-scripts/qa-b02-headless-audit.mjs`
  - `../../b02-5db5700b-macmini/qa-scripts/qa-b02-browser-audit.mjs`
  - `../../b02-5db5700b-macmini/qa-scripts/qa-b02-loadtest.mjs`
- **结构化统计 JSON 与 SQL 核账输出**：
  - `../../b02-5db5700b-macmini/evidence/qa-headless-report.json`
  - `../../b02-5db5700b-macmini/evidence/qa-browser/qa-browser-report.json`
  - `../../b02-5db5700b-macmini/evidence/qa-b02-08/qa-b02-08-report.json`
  - `../../b02-5db5700b-macmini/evidence/qa-b02-08/b02-audit-sql.txt`
- **真实 Chrome 全页截图**：
  - QA 独立桌面（`1440×900`）与窄屏（`375×812`）共 `20` 张：`../../b02-5db5700b-macmini/evidence/qa-browser/desktop-01..10.png`、`narrow-01..10.png`
  - 随附 E2E 截图目录：`../../b02-5db5700b-macmini/evidence/shipped-e2e/`
- **命令原始日志与源目录前后快照**：`../../b02-5db5700b-macmini/evidence/logs/`（`01-pnpm-install.log` 至 `09-qa-b02-08-loadtest.log`、`source-pre-snapshot.txt`、`source-post-snapshot.txt`）

### 2. 未验证范围声明
- 未验证手机真机系统浏览器、公网/云端/多节点部署、外部关系型数据库/缓存、物理断电或磁盘介质损坏；本卡仅覆盖 F40-A1 至 A3、F41-A1 至 A3 与 S14-A1 至 A6 的适用文字路径，不含附件（S09）、选区精改（B03）、版本对比/定稿/下载（B04）、真实大模型或外发，不据此签收整个 S14、S15 或 S16，未启动 B03。
