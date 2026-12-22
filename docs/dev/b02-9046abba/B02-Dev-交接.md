# B02 · 同名任务找回底稿并续写 V2

2026-12-21，Mac mini 本地开发自测，交常驻 Dev 复核。未做独立验收或 B02-08 正式压测。

## 交付

- 项目与实际 Git 根均为 `../../..`，分支 `main`。
- 交付 `5db5700b3db89a3ae59fd34f6652e25d76e52d03`，唯一父提交 `c5a85cd5eebd387dbf2b30f52b6179f09afa1116`。仅本地提交，无远端动作。Git 使用本机自动推导的提交者身份，未改配置。
- 开工和交付后均为 ` M AGENTS.md`、`?? team/并发压测验收.md`，索引为空。两文件及被忽略的 `team/当前任务.md` 的 SHA-256 前后一致。详见 baseline.txt、precommit.log、commit.log 和 postcommit.log。
- 仅显式暂存及提交 15 文件，增加 1,651 行、删除 155 行。README、共享契约、历史查询、授权与写入、SQLite 升级、MCP 描述、React 及样式、定向测试、兼容性复验、夹具和只读核账 SQL。未增依赖，无需改锁文件。完整文件清单在 postcommit.log。
- 派发配置 `model=gpt-6.3-astra effort=ultra`，未另行推测底层运行参数。仅本临时 Codex 执行，未派工、建队、派验、触达 Lead 或 QA。测试中的子进程只运行 Node 站点、CLI、MCP SDK 和 Chrome。
- 全部证据位于 `../b02-9046abba`。以下不带目录的证据名均相对此处。原始测试日志仅含合成资料，已清掉测试站点及凭据。自启动的测试服务均已结束，手工 Orca 页已关闭，shutdown.txt 记录该端口已拒绝连接。

## 直接体验

每个新终端先执行前两行。首次在未使用的新目录运行，勿覆盖已有站点。

```sh
source $BOTCAMP_ENV
cd ../../..
export BC_DATA="$PWD/.evidence/b02-review/site"
mkdir -p "$PWD/.evidence/b02-review"
pnpm build
node tests/b02-fixture.ts "$BC_DATA" v1
pnpm start
```

1. 用该站点 a.token 在 http://127.0.0.1:4317 登录。另一个终端设相同 BC_DATA 后可用 `pbcopy < "$BC_DATA/a.token"`，粘贴完清空剪贴板。窄屏从左上角打开目录。首页三项，展开「查看全部任务」找第四项「周五到店」。若想自己从空站建四项，改用 `pnpm site:init` 代替夹具，四段原文见 README 的 B02 节。
2. 私聊输入 `给「春季口播」补一句「到店请带邀请函」`，点「选择底稿」。对照直播和到店节选，取消检查输入，再选到店 V1，核对追加正文仅为最后一句。确认生成 V2，查 V1、原文、署名、底稿与回执，再核对直播稿。也可从私聊原消息或目录点「继续修改」。
3. 点「补充文字资料」并只归档。在任务讨论对该条「纠正归类」到夏季预告。返回私聊保留阅读位置和未发草稿。关页停服、清缓存，仍用前两行及相同 BC_DATA，仅 `pnpm start`，重登甲，从最近任务找回到店 V2 和夏季预告的新归类。切换乙，不能读到甲的草稿或历史。夹具模式下乙有自己独立的同名合成材料，核对 ID。自动化切号使用空的乙。
4. 单独新目录 `node tests/b02-fixture.ts "$PWD/.evidence/b02-review/v5" v5 1000`，可省去 1000。两位本人固定输入及键，站点、令牌和实体 ID 每轮新建。脚本自检 V1–V5 来源和 V3 的两行「到店请带邀请函」，输出 visit、live 与五个版本 ID。以该目录为 BC_DATA 重开，点到店稿「查看 V3」。B02 每次续稿一条要求消息、一版和一张回执，没有 B03 选区操作或选区成功记录。

## 自测与证据

实测 Node 24.23.0、pnpm 10.34.9、SQLite、本机 127.0.0.1 随机端口、Google Chrome 159.0.8154.108 的 1440×900 和 375×812 视口。读取正式工单、压测准则、施工包首轮 B02、原表 66–67、40/41 四张原图、F40/F41、S14 和验收记录，只覆盖适用文字路径。

| 条款 | 操作、观察与记录 |
| --- | --- |
| B02-01 | 首页仅取三项摘要，进展序号稳定排序，时间并列和翻页途中变更无漏重，68 项按 7 项每页共 10 页，重复两轮。query-plan.txt 显示 recent、title_scope、activity 索引。私聊独立按 12 条向前翻页。两视口实测返回滚动位置均为 47 像素且未发要求原样保留。见 committed-replay.log、两组 recent、all 图。 |
| B02-02 | 两篇同名先选，保留要求和可区分的时间、节选及短 ID。候选、取消、错误权限和冲突均不增稿或成功回执。见 choose、confirm 图和 b02-conflict.png。另用 Orca 内置浏览器已选 V1 时，CLI 抢先写 V2，浏览器冲突保留要求，经重选 V2 才产出 V3。见 orca-selected、orca-competitor、orca-conflict、orca-reselect、orca-review、orca-after 六份 txt。 |
| B02-03 | 两视口均从空站亲自整理四项后续稿。要求和追加文字分离，V2 为原稿字节、换行和指定句。数据库独立读取核对所有原稿字节，直播稿完全相同。重开后原消息和目录可各自指向底稿。见 v2、reopen 图、final-target.log 和 audit.log。 |
| B02-04 | 仅归档一条资料，再纠正到另一任务。原文、消息 ID、来源、作者、历史版本保持不变，目标只读者看不到移入内容。也覆盖移动 V1 来源、跨账号拒绝、精确代理、撤权拒绝和重放。见 move、moved 图及 final-target.log。 |
| B02-05 | 浏览器前已通过无界面测试，HTTP、CLI 子进程和真实 MCP SDK stdio 完成同主体候选、成功、重放、冲突和拒绝。甲乙、reader、writer、none、到期、撤权、迟到、自批、改目标、换输入、换底稿、B01 许可均覆盖。见 headless-2.log、final-target.log、committed-replay.log。 |
| B02-06 | 单进程 12 路重复与争用，双进程共用一个 SQLite 的 20 次同键均取得同一结果，另 20 次异键仅新增一版，19 次冲突。回执前 SQLite ABORT 和进程 SIGKILL 全笔回滚，提交后丢响应跨三入口恢复，完整性 ok。浏览器离线、已写但丢响应、原键恢复三次同键只新增一版。V3 丢响应后另一端写 V4，再重试仍定位 V3。见 offline、b02-conflict、b02-recovered-v3 图和 committed-replay.log。 |
| B02-07 | 空站和实际 B01 冻结代码生成的旧站均测。两条旧 V1、两项授权和两张回执不变，升级后续写一版。故意制造 DDL 重名错误，回滚后 B01 原代码可读同一库，整套备份和自动快照恢复都已实测。Chrome 关闭原上下文与服务，清缓存、原目录启动新进程重登后，以真实 MCP 独立核对任务、来源、内容及回执。见 upgrade-1.log、committed-replay.log、reopen 和 switch 图。 |
| B02-08 | 留给独立 QA。已验证准备与核账工具，固定种子 b02-1、每人 1,000 项旧历史，共 2,008 任务及 2,016 消息、版本、回执和进展，完整性 ok、外键无错误、四类 broken 均为 0。见 audit.log。未执行规定四档压测、独立账本或容量签收。 |

两视口每个站点均依次得到下列实际行数。列顺序为任务、消息、版本、回执、进展。

| 步骤 | 行数 |
| --- | --- |
| 四次整理、取消和首次断网后 | 4 / 4 / 4 / 4 / 4 |
| 已提交丢响应以及同键恢复后 | 4 / 5 / 5 / 5 / 5 |
| 只补资料 | 4 / 6 / 5 / 6 / 6 |
| 纠正归类、冷重开和换号后 | 4 / 6 / 5 / 7 / 8 |

提交后实测 ID 在 committed-replay.log 的两条 JSON 中。桌面 V2 为 `ref-redacted`，窄屏 V2 为 `ref-redacted`。最终截图对应提交后的重跑。共 34 图，含 B02 的 22 图。绝对路径清单 `../b02-9046abba/screenshots.txt`。

- 桌面选择 `../b02-9046abba/b02-1440-choose.png`
- 桌面 V2 `../b02-9046abba/b02-1440-v2.png`
- 窄屏确认 `../b02-9046abba/b02-375-confirm.png`
- 窄屏重开 `../b02-9046abba/b02-375-reopen.png`
- 完整日志 `../b02-9046abba/committed-replay.log`

## 实际命令及退出码

日志命令的执行环境为上文 source 和 cd，另设 `BC_EVIDENCE=$PWD/.evidence/b02-9046abba`、`TMPDIR=$BC_EVIDENCE/tmp`。复跑应换新的证据目录并事先创建 tmp。全程状态记录见 exits.txt。

| 命令 | 退出码与结果 |
| --- | --- |
| `node --test tests/b02.test.ts`（实现前） | 1，red.log，两项预期红灯。首页 4 而非 3，续稿契约尚无解析器。 |
| `pnpm test:headless`（实现前） | 1，base.log，原有 11 项通过，新断言 2 项失败。 |
| `node --test tests/b02.test.ts tests/b02-upgrade.ts` | 0，final-target.log，9/9。 |
| `pnpm build && node --test --test-name-pattern=B02 tests/workspace.browser.ts` | 0，browser-2.log，当时两视口 2/2。后来新增了跨端冲突和延迟恢复用例。 |
| `pnpm build && node --test --test-name-pattern=stale tests/workspace.browser.ts` | 0，stale-1.log，1/1。 |
| `node tests/b02-fixture.ts "$TMPDIR/ledger" v5 1000` 及 `sqlite3 -readonly "$TMPDIR/ledger/site.sqlite" < tests/b02-audit.sql` | 0，audit.log。 |
| `pnpm test` | 0，final-suite.log，含 pnpm build、pnpm check、Vite、19/19 无界面和 7/7 浏览器。 |
| `git diff --cached --check`、`git diff --check`、显式路径本地提交、`git diff HEAD^ HEAD --check` | 均为 0。precommit.log、commit.log、postcommit.log。 |
| `git rev-parse HEAD && pnpm test && node --test tests/b02-upgrade.ts` | 0，committed-replay.log，交付版重复构建及 19 + 7 + 1 共 27 项，0 失败、0 跳过。 |

开发中间状态同样保留。b01-before.log 是更新契约后、服务尚未接入时的中间回归，5 项读回失败，完成接入后 first-regression.log 恢复。first-green、fixture-1、fixture-2 的类型错误已修正。auth.log 的目标标题期望误用原任务标题，已按当前归属修正，仍逐字段核对消息和权限。browser-1.log 中空账号占位文案碰巧含测试稿名，改为通用占位文字，原隔离断言保留。手工 Orca 测试用 `PORT=0 BC_DATA=<独立合成目录> node src/server.ts`，通过 Ctrl+C 停止，终端返回 1，端口已关。构建提示 lucide-react 两处 use client 模块指令警告，未影响构建和本机验证。

## 旧库与压测准备

停服，先将完整站点连同 site.id、令牌、SQLite 和日志成套复制到新私有路径，检查版本 2 和完整性 ok。用新程序打开原测试目录，会先 VACUUM INTO 生成 before-b02-*.sqlite 快照，再以事务升级到 3。失败保留现场，不初始化或换库。回退需停服并另存新版目录，使用 B01 冻结代码在另一隔离目录打开原始整套备份的副本，或在空目录仅配原 site.id、原令牌及该快照改名 site.sqlite，不混入新版日志。回退不包含升级后的写入。详见 README 和 tests/b02-upgrade.ts。

独立 QA 可在同一冻结版的新副本按 README 创建新夹具，以两个本人分别发放 read 及绑定动作、任务、输入、底稿、键的精确许可。用独立账本按主体和请求键关联 receipts、messages、versions、grants，成功、重放、冲突、撤权和拒绝分别核对。停压后正常续写、原库重启再核账，停服后执行 tests/b02-audit.sql。结构检查不能替代独立账本。

仅本机文字闭环，界面使用有限本地句式和显式选择，单任务详情读该任务完整历史。未测物理手机、真实断电、云端或生产容量。无附件、选区精改、定稿、真实模型、外发、部署或远端操作。尚需常驻 Dev 复核、Lead 安排独立 QA 功能与 B02-08 压测。
