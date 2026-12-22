# S05-A5-01 · B04.2 初始设备确认与回归基线

本轮是常驻 Dev 的单项退修与自测。唯一工程 `../../..`，以下证据路径相对新目录 `.evidence/s05-a5-01-dev-13e4a6228fdd/`。产品、审计器、原有断言和超时均未改动。六条非阻塞观察仍在原记录中，不作本轮结论。

**首轮全量未通过。** B04.2 单跑和低并发均已修复。全量唯一失败为原样 B04.3 F52 的 1440 宽整稿复核，离线点击发送超时，原因未查明。同树仅隔离诊断一次通过。Lead 已明确准许仅按原三行冻结供交验，未将首败改判。

## 唯一冻结提交

| 项目 | 值 |
| --- | --- |
| main 子提交 | `1e6cc8016600d233459b68fcaac7034bc1840cad` |
| 唯一父版 | `62809ee1a0f71cab17e99e49abbfd48982d1f466` |
| 父树 | `35cb63fac6b133b61854c42245fcaf54c1801f45` |
| 受测树、冻结提交树 | `7b678e19a4bbe0d6145aa00a5f70aa863321f0b5` |
| 唯一差异 | `tests/b042.browser.ts` 增 3 行，删 0 行 |
| 现行卡 SHA-256 | `02d96e95772997f193909e53909778577dd816466750471a3e44c86977c87075` |

工作前依次复读根准则、Dev、当前任务和原卡，核对验收记录第 69–75 行。原始 S05 基线 98e7166a 是上一轮父版，本轮以 Lead 指定的首次冻结 62809ee1 为直接父版。初始状态与上一轮停写状态相同，逐项核对 6 个治理文件摘要，未改治理或上轮证据。原始材料索引见 `preflight.txt`、`initial-status.txt`、`governance.sha256`。Orca 派工行原文为 `Configured model=gpt-6.3-astra effort=ultra. If asked, quote these settings without guessing.`。原唯一写入人继续集成，未新增成员或派验。

## 复现与改法

只读核对 QA 报告 `../../qa/s05-62809ee1-macmini/evidence/S05-QA-MacMini-独立验收报告-62809ee1.md` 第 31–50 行及同一任务下 `rev6-evidence/09-b042-browser-race-repro.log`。指定原日志的 5 轮均显示 F50/F53 的 device_events 断言失败，QA 报告另载常驻 QA 3 轮。本轮未在 QA 工作区运行命令或修改文件。

在唯一工程以父版先构建，再独立单跑该文件，未并跑其他自测。首次即复现原第 401 行失败，`tests/b042-audit.ts:683` 实际 device_events 为 1、预期 0，另外两项通过。本机此次首跑未走到第 433 行，未把 QA 的另一种时序计为本人复现。完整首跑记录为 `02-first-standalone.log`，SHA-256 为 `8186d2252ca073b212590a2f103d18b6350f75a4c3ea0336a7dbb5fce286b771`。见 `first-run.sha256`、`first-ui/b042/edges/`。在改动前已记录父版源文件原文与校验值。

执行适配器 `src/native.ts:100–112` 每 750 毫秒读取控制并验证有效凭据后回报，初次回报会在同一事务写 confirmed 和一条 device_events。F50/F53 同步造数后登录可能先完成，旧基线可能早于首次确认。旧用例随后核对无调用区间或两次调用区间的严格增量时，混入了一次独立确认。全套调度会改变相对时序，故以原命令单跑为首要对照。

查重复用 `tests/b043-browser-observer.ts:14–20` 已有的 `initialObservation`，沿用 `tests/b043.browser.ts` 和 `tests/b043-r1.browser.ts` 的真实确认等待方式。该函数通过独立只读连接检查 local_device.confirmed，最多 100 次、间隔 50 毫秒，未确认就明确失败。没有自己等待一个固定时长、补写确认、重试失败用例或更改任何产品、CLI、模型和语义能力。

| 冻结行号 | 变化 |
| --- | --- |
| 14 | 导入现有 `initialObservation` |
| 85 | S16-A1/A4 在登录后、第一处空站 `inspect()`（现 86 行）之前等待真实确认，也早于第 120 行增量基线 |
| 379 | F50/F53 等共享来源出现后、`baseline = inspect()`（现 380 行）之前等待真实确认 |

原 401、433 行精确核账分别移到 404、436 行。对照 `single-file.patch`、`lines.txt` 和原文 `b042-before.txt`。只显式 `git add -- tests/b042.browser.ts`，受测前写出候选树及五个相关文件散列。移除上述三行可逐字节还原父版文件。原 schema 10 账本对每次调用的三个事件、其他表的增量和散列校验均保留。

## 同树命令与原始结果

所有步骤均先加载 `$BOTCAMP_ENV` 再进唯一工程，依赖离线，Node v24.23.0、pnpm 10.34.9。下表省去证据目录变量和同树前置检查，精确命令、退出码、UTC 开始与结束时间在 `commands.tsv`，各命令完整合并输出及退出码分存同名 `.log` 和 `.exit`。本轮 E 为本证据目录绝对路径，复跑请另选新目录以保留原件。

| 日志前缀 | 实际入口 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 01-baseline-build | `pnpm build` | 0 | 只读父版业务源，TypeScript 和 Vite 构建成功 |
| 02-first-standalone | `node --test tests/b042.browser.ts` | 1 | 2/3，F50/F53 原第 401 行失败，真实首跑保留 |
| 03-fixed-standalone | `node --test tests/b042.browser.ts` | 0 | 修后首次单跑即 3/3，未做失败重试 |
| 04-low-concurrency | `node --test --test-concurrency=2 tests/b042.browser.ts tests/s05.browser.ts` | 0 | 5/5，B04.2 三项和 S05 两项同跑 |
| 05-full | `pnpm test` | 1 | `pnpm build` 0，`pnpm test:headless` 0，708/708。`pnpm test:e2e` 1，192/193。B04.2 三项及 S05 界面均通过。 |
| 06-upgrades | `node --test --test-concurrency=2 tests/*-upgrade.ts tests/b042-smoke.ts` | 0 | 114/114，包括从 schema 9 升级、保留控制历史和隔离回退 |
| 07-scope | 逐字节比对和暂存范围复查 | 0 | 唯一差异 1 文件增加 3 行，原文可还原 |
| 08-F52-isolated | `BC_EVIDENCE="$E/F52-isolated" node --test --test-name-pattern='F52 · V3 review before revision, Chrome 1440' tests/b043.browser.ts` | 0 | 一次隔离诊断 1/1，3 次相同请求只回放 1 张业务回执，不覆盖 05-full 的失败。 |
| 09-verification | `python3 "$E/verify.py"` | 0 | 交叉核对测试数、退出码、候选树、原始失败和截图 |
| 10-staged-cleanup | 暂存状态和原始记录核对 | 0 | B04.3 及产品零差异，首次未绿结论和候选树保持不变。 |
| 11-freeze | 提交前复核后单次 `git commit` | 0 | 未推送，未改写提交 |
| 12-final | 父版、树、实际差异、工作区及原始测试结果复核 | 0 | 提交树与每次修后实跑候选一致 |
| 13-cleanup | 临时资源和原证据收尾检查 | 0 | 仅留下本次证据和正常忽略的构建产物 |

以上成功的测试均无跳过、取消或 TODO，重叠用例不累计为独立测试数。首败、修后单跑及低并发实测严格串行，随后全量和升级使用各自合成站、私有目录和回环端口。截图见 `first-ui/b042/`、`fixed-ui/b042/`、`low-ui/b042/`、`low-ui/s05/`。首败复核了 `edges/02-duplicate.png` 的同名任务选择，修后到达 `edges/04-stale.png` 的重新选择提醒、`edges/06-logged-out.png` 的无私有草稿登录页。

## 全量失败与隔离诊断分列

- `05-full.log` 的 SHA-256 为 `669d14ad9b118a1ffb6f7220b5cc1ee6386c8a3e09dd19483aa4256fc6f5739c`。第 3450–3454、3669–3706 行记录 F52 · V3 review before revision, Chrome 1440。在 `tests/b043.browser.ts:264` 切到离线，第 265 行点击「发送」时按钮禁用，6500 毫秒超时。同文件 375 宽通过。完整日志和退出码在隔离诊断前已写入 `primary-runs.sha256`。该失败没有 device_events 断言。
- `08-F52-isolated.log` 和 `F52-isolated/b043/1440/` 记录不改源码、交互参数或超时时间的单次隔离结果。到达离线、响应丢失和回放路径，3 次相同请求只产生 1 张回执。其退出 0 仅是隔离结果。原轮日志无法确定按钮禁用的具体原因。候选与父版的 `tests/b043.browser.ts` SHA-256 均为 `404fd69a6127ea2730415b2df2a221df05b2b9da8b74adf8ea367a65fc89155f`。未修改该用例、应用或核账逻辑，未重跑全量。
- 暂停提交并向 Dev 报告后，Dev 转达 Lead 允许冻结原候选树，只供后续交验。唯一一次普通本地提交使用 Git 本机默认作者信息，未改 Git 配置或改写历史。核对 `11-freeze.log`、`12-final.log` 和 `13-cleanup.log` 可复核。

## 核验、保留与未测

本轮实际使用本机 Chrome、回环 pnpm start 服务、独立只读 SQLite 连接、默认 WAL、合成账号和数据，助手使用现有无网无凭据的隔离进程替身。移动视口及触控为模拟，未验证真实手机、供应商账号、真实模型、语义效果、云端、费用或生产。未发起正式发压、独立 QA 复验、对外操作或额外派工，后续由 Lead 按原事项交验。

六个治理文件摘要保持一致，现存四个修改和未跟踪压测文件均按原状留在工作区，现行卡未追踪。未触碰 QA 工程和其他已有证据。合成站、服务和浏览器由测试清理，未启动常驻任务。已停写。可在工程根以 `python3 "$E/verify.py"` 复核，并在本证据目录执行 `shasum -a 256 -c SHA256SUMS` 验证原始文件。
