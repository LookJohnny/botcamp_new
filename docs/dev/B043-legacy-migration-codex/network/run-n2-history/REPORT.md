# B04.3 历史交付取证与迁移先验

本轮只交付隔离夹具和原始行为。受测树 bf58f8d3b35bf378d68f4b44a657dcd7fb7eee90 仍在 src/legacy-delivery.ts 第 66 行对内置交付执行旧复算。主树尚未合入删除旧复算和新实物核账。**新契约下有四个待修的迁移红例，不得据此宣称新审计已检出异常或整库核账通过。**

## 可直接取用的证据

主次两次各自隔离。以下默认指 `run-EzFfVw/`，复跑在 `run-XhpL7l/`，样本数均按主次中的第一轮计算。按站点单独取 `aligned/<站点>/legacy-deliveries.jsonl`，不混站。每站的 `station/site.sqlite` 是未升级封存，另存的 `evidence/<站点>-migrated/` 经升级、启用哨兵授权和撤销一份业务许可，不能当交付当时的基线。预升级植错库保存在 `evidence/v{4,5}-fresh-<类别>.sqlite`，后续只在新副本使用。

| 站点 | 交付 | 证据来源和边界 |
| --- | --- | --- |
| v4-fresh、v5-fresh | 每站 3 笔内置，受托 1、本人 2 | 原程序经独立 HTTP 客户端生成，事前存实际请求及原授权，完成后立即由本人按回执回读并在升级前封存。v5 另对 3 笔做了 task.download 字节比对。 |
| v4-archive、v5-archive | 每站受托内置、本人逐字、本人历史模拟模型各 1 | 复用 `../run-n1/run-n1-review-5Ll1Ql/history/v{4,5}` 已封存的请求、首回执和整库摘要。在独占克隆用真实旧程序回读原交付。旧客户端当时没有单独留正文，依赖早先可信封存实物，不能声称当时已有独立客户端输出。模型仅代表旧模拟记录。 |

每一笔见 `per-row.tsv` 的脱敏回执标签、UTF-16 范围、字节数、字段差异、三次 HTTP 实测与无外证先验。原始受限本机合成材料在各站的 `pack/` 和 `seal.json`。不向外传递运行目录、站点凭据或原请求。hash 只用于对照封存，不能独立证明封存时间或来源可信。先核实物来源，避免拿事后同源副本自证。

- 首封 `roots.json` 的 SHA-256 为 `f7788ffc90b0f2b29cbd0f2f25d0b49cb753fe40e0bb0eeb6f330b5f855efb25`。保留原 `pack/deliveries.jsonl`。
- 最新 `aligned/manifest.json` 的 SHA-256 为 `43c0ab766769e6a4910497ccecf95f48b4a6b1ab82ab2fd9c6fb744bc040c745`。按 msg-redacted 从原封存的 task.read 交付版文件重新投影，完全不读待核库。12/12 的底稿与交付文件 ID、附注 ID 各自不同，文件名及附注的内容均相同。逐笔和旧清单按字段比较均无差异。原清单字段顺序不同，不要求 JSONL 文件字节一致。

## 逐笔字段和授权边界

每行按 `siteId + receiptId` 唯一。8 笔本人恰为 20 项，4 笔受托恰为 21 项。以下 H 表示对 UTF-8 原字节直接取 SHA-256 小写 64 位，字符串不 trim、不包 JSON 引号、不转行尾。

| 字段 | 实际来源 |
| --- | --- |
| siteId、actor | 旧站 GET /api/v1/health 的 site 与客户端实际发起身份。再对齐原版本作者、消息与任务。 |
| taskId、baseVersionId、expectedLatestVersionId、fileId、start、end | 原请求，核底稿、原头版和 UTF-16 半开选区。fileId 永远指底稿。 |
| receiptId、versionId、messageId、replyId、number | 首个成功响应，number 取 resultRevision，按 task.read 对齐原版本、发言和答复。 |
| keyHash、inputHash | H(requestKey) 和 H(JSON.stringify([taskId,baseVersionId,expectedLatestVersionId,fileId,filename,start,end,excerpt,instruction]))。这里 filename 来自原请求对应的底稿。 |
| grantIdHash | 仅受托，H(原请求实际 grantId)。新采两站均发同范围同期限两份许可，实际使用第二份，发送前记录。本人省略。 |
| engine、sourceBodyHash、bodyHash | 经本人获准 task.read 的交付版本 selection.engine、底稿及交付整稿实际 UTF-8 字节的 H。只读本人取证不扩大受托读取权。 |
| filenameHash、noteHash | 按回执 versionId 从本人回读的 files 唯一取出交付文件，分别为 H(filename)、H(note)。不取底稿、不取 noteId。 |

两版旧 completed 响应不含引擎、调用号、授权代次或整稿。旧 grant.issue 响应也不含代次。另由原始链校验 grant、approval、作业主体和代次，受托 4 笔审批和作业均为 epoch 0。不能从这套客户端文件证明授权变更后的其他代次、原会话或真实模型过程。旧 direct 无作业。两版旧程序按当时许可直接完成，未产生新版预览或事后批准。新生成内容需要本人看过实际候选后另批的裁定不追溯赋权。本人原键和受托原键均依现权重放。

## 实跑与先验

- 两版 fresh 均为 V3 底稿、V5 当时头版、V6 交付。repeat 为两行同名“创作者中心”的第二处，只选“创作者” [21,24)，保留后续“中心”。request 选第二处“请于届时进行确认” [24,32)。boundary 为原长样本第二处 [62,104)，选区外接“也”。三者选区前均含非 BMP 字符。记录实际输入及旧交付，不实现或搬用旧词典。
- 4/4 正常站由真实 schema 4 或 5 直升 9，备份与原库逐表、DDL、版本一致，原始和升级后的交付链 12/12 一致。agent_history 分站分别为 26、21、28、21 项（v4-archive、v4-fresh、v5-archive、v5-fresh），与升级前原回执和作业集合全等。新建的调用、授权和许可表初始为空。已完成作业新增列按原 revisions.expected 对齐。两站各一未决作业保持 NULL，授权后及冷开共 4 次状态检查仍为 unknown 且同一调用号，未重发或发起查回。可用结果恢复、第三方原号查回均未测。
- 由迁移备份还原给原程序、授权双哨兵的候选、冷开候选各 12/12 次原键重放均 HTTP 200，返回原回执和 replayed 标志，原作者、引擎、文件附注及整稿字节一致。每组重放前后比较全部表和 DDL。撤权后 4/4 返回 403 且无回执、版本或正文，拒绝前后全表不变。配置及撤权本身是显式独立动作。后续复跑旧封存许可自然到期时按 403 对待，禁止改期。
- 10 份副本各只改一类事实。独立客户端封存对比均发现矛盾。两版各自的选区外一字（versions）、作业引擎与版本改稿矛盾（revision_jobs）、一致但非法引擎（revision_jobs、revisions）共 6/6 可由原始链直接证明，实际拒绝并回滚，备份仍一致。其余 4 份仅改 versions.body 的选中部分，均不动选区外。旧库单独不能证明原输出，当前树仍通过历史复算拒绝全部 4 份。共 10/10 升级失败均保留原逻辑数据、结构、schema 及同内容备份。
- 最小红例 `evidence/v4-fresh-one.sqlite`，标签 `6d3cd0c537cb`，只改受托交付选区内一个字。其他红例为 v5-fresh-one、v4-fresh-middle、v5-fresh-middle。对应 `probe.jsonl` 中 kind 为 one 或 middle，outsideOK 为 true，internalContradiction 为 false，migrationRejected 为 true。移除词典后迁移不应仅因无法重算拒绝。独立审计显式给原封存则要判矛盾。
- 只有单快照或同源副本，8 笔内置与 2 笔模拟模型的选区内独立依据各自不足，逐笔先验单列，2 笔逐字另核原文字面事实。CLI 的 `--legacy-deliveries` 及直接 audit 的 legacyDeliveries（路径或已解析数组）只管交付实物。`--legacy-witness` 解决旧新增列缺证，success.jsonl 核增量，三者不能替代。已证矛盾 audit_conflict 优先于坏格式、错站、重复 witness_invalid，再优先于未覆盖或输出无独证 insufficient_evidence，均应非零。此段仅为先验。按派工未在未合入树跑这三种新审计分类。

## 复跑与检查

在唯一根目录先加载上级 env.sh。只读复核现存封存可执行下列命令。输出为脱敏清单，不打印令牌、请求正文或完整标识。

```sh
source $BOTCAMP_ENV
cd ../../../../..
cd .evidence/B043-legacy-migration-codex/network/run-n2-history
python3 inventory.py run-EzFfVw 43c0ab766769e6a4910497ccecf95f48b4a6b1ab82ab2fd9c6fb744bc040c745
zsh replay.zsh
```

inventory.py 退出 0。replay.zsh 每次使用新独占目录，依赖本机旧封存和这三个 Git 对象。它执行 export.zsh、capture.mjs、align.mjs、probe.mjs、verify.py、inventory.py。原跑和复跑均为导出 0、capture 0、align 0、probe 1（上述四份迁移红例）、前后逐文件验证和清单核验 0，包装入口保留退出 1。主次证据见各目录下同名 .exit、.jsonl、.err、pre.log、post.log 和 per-row.tsv，复跑另有 meta/replay.log。原脚本固定本树，不读取在途实现。后续合并版用新独占副本与新树哈希，保留原站和断言。

环境为 Node v24.23.0、Orca worker-show admitted gpt-6.3-astra / ultra（meta/model.json），本成员独立执行，无下级。查重记录已核，原生 CLI 负责语义，本轮只核历史字节及业务链。按 tdd 先封 EXPECT.md 与更新口径 CONTRACT.md，按 diagnosing-bugs 对照原实物与单变量故障，按 code-review 复核约定和源码差异，未另派审查。历史提交 91782fd5100d304ae3298bb58826586e2c8a1767、99253dd46f845ede318ad71ec2e33a19adbd8ec7 和受测树各 46、57、128 文件，干净导出前后 Git blob 和执行位一致。三份独立核账文件及 src/legacy-delivery.ts 相对 ef742eaf 未改，另有 b043-audit-r2.test.ts 变更。

设施异常单列。run-M5NLka 初次从忽略目录导出路径不对，退出 1，改为显式 Git 根导出。run-QpYWym 初次对旧程序重开后的副本要求整文件不变，退出 1。实际 SQLite 头部会变，两版均已改用额外读回副本并核所有表、DDL、完整性和外键，原文件仍逐字比对。两次原日志保留。meta/verified-final.log 首次收尾比对为 1，只有 Lead 补充核验文件发生更新，读回授权第 145 行起，记录新摘要 c5f823ca… 并保留原摘要 d824f0cf…。治理 AGENTS.md 5bdd5c00…、team/当前任务.md 5c0ab10a… 与角色、两份指定交接约定均未变。meta/verified-recheck.log 复核 51 项退出 0。

所有站点仅 127.0.0.1 临时端口。助手和认证路径仅为目录内 0500 合成哨兵，两个进程各 0 次。没有真实认证、推理、付费、外发、QA 验收、正式压测、其他端、完整多跳或新批准流程。全部自用服务及数据库正常关闭，清除临时导出、读回克隆、还原站与哨兵，留存独占证据及可复跑入口。未改主仓、索引、治理、既有证据或产品。
