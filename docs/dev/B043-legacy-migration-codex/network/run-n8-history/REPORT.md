# B04.3 · N8 旧授权和取代对照

N8 为 0fd9f0acfbdd7d03341bde64140216f198f6655b，对 N7 7e60c37e7c19753b7ed354588b025093bb275d48 为 15 项，对保全 d7b1c1d8 为 115 项，对父版 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 为 116 项。tree、delta-files、files、from-parent 和 delta.patch 的 Git 对照均 0，138 个 blob 均 100644，独立审计三件未变。非冻结。R 指 run-fUkU13。仅本机合成、本人独立验证，未动产品。沿用 N7 查重及九件，重核治理哈希，见 ../run-n7-integration/meta。相同任务 admitted 配置 gpt-6.3-astra / ultra。先验见 EXPECT.md、EXTENDED.md、RETAIN.md。

## 已实际误写，原件保留

1. R/draft/raw.jsonl 原 20 组中 6 项未满足，退出 1。用 N7 与 N8 合成站分别对本人 task.continue 和 task.shorten 预览 A。另一个有效会话确认 403，注销后原号 401。旧程序再用本人合成身份 session.open 同摘要 200 后，四个独立样本原会话旧号均 200 交付。另两项为 N7 单段 A 遇 N8 同范围、同会话 B 预览后取消，A 仍 200 交付。每笔增版本、文件、进度、回执各一，消息二，缩短另增 draft_actions 一。无再次生成。原生 N8 双段同槽 2/2 为 409，独立会话不误伤。N7 单段在另一会话有 B 时也可继续交付，按当时先验单列为原独立会话结果。后续要求禁止无范围本人单段的未交付整稿，该两项在 N9 改按后裁定验证。
2. R/literal.jsonl 逐字 6 组，3 不符，退出 1。与 N7 实验站同一合成身份，N8 本人逐字预览，重登旧摘要能确认 200 真写、重览原号、取消原号。新会话原号 403，新会话新键可一次交付。已交付的旧键注销前后均按现权重放，无新增。全程 0 进程。R/captured/capture.jsonl 和 recorded.jsonl 仅为同脚本另存 POST 见证，分别退出 1，未重复计分母。100+42 次脱敏请求与响应位于 R/captured/client-requests.jsonl 和 R/client-requests.jsonl。原批脚本、原日志及原站未覆盖。两次去掉随机标识后逐行相符。
3. R/kept/retained.jsonl 17 项，15 不符，退出 1。kept/seals 有 7 份真实旧程序注销后和重新登记前的原库、请求及首个候选。agent_calls 一段二份、二段二份，revision_previews 一段一份、三段二份。sessions 已物理删除，其余业务表原样。9 项重新登记全部取得旧权，独立新会话全部被拒。另两份仅缩短 sessions.expires 至未来约 600 ms，真实时钟越界前 200、越界后 401，再登记能写入。未等待自然 24 小时。N7 单段无 B 也能重览、确认，现行裁定这 4 项均不符，仍有效原会话 2 项取消正常。无跨站还原令牌。
4. R/evidence/checkpoints.jsonl 11 项，5 不符，退出 1。登录码摘要、无活动作业的已注销和已过期摘要均可登记。仍在用的重复摘要为 503，新增会话可用。两份同会话 A 与已取消 B 冷开后 A 仍写入。其余四项见下。以上重叠场景不合计。

## 正反对照和原断言修正

- R/select/legacy.jsonl 原 28 组为 25 符合、3 不符，退出 1。其中 7cca 原单段、二十八树三段旧选区重登原摘要后均写入。第三项是原夹具把九树提前取消一概视为顺序不明。复核真实九树 src/revision.ts:230–250 的受理事务，若 A 为同范围三段，B 受理必将 A 期限置负，提前撤回才不作废 A。checkpoints 四个独立复现实例验证，完整三段提前取消可确认，已受理后取消为 409，旧单段两类均 409。保留原失败，不单凭非负时间推断。真正新会话或另一选区不取代，已取消 422，已取代 409，断连未受理不作废，受理后无有效输出不复活。
- R/grants/delegated.jsonl 14/14、R/pair/pair.jsonl 6/6、pending/pending.jsonl 27/27、binding.jsonl 10/10 均退出 0。精确受托须本人已看实际稿并批准，换许可 409，撤权或换助手 403，停用 503。已交付按现权复读。旧未决没查回不重发，合法缓存能一次交付。6 个无实物快照均按预期缺证退出 1，不能签库。旧首签和回执失败各四次完整回退。旧接入路径的 pair 正例为原 N1 时限内实跑，许可现已过期，不纳入自动复跑。

## 复现、范围与清理

终端先 source $BOTCAMP_ENV，再进入唯一工程 botcamp_new 及本目录。python3 results.py "$(cat meta/main.run)" 对比原输出。zsh replay.zsh 使用新目录保留产品红例，按实测状态核重跑差异，命令与日志位置见脚本。原执行分步运行。首个 Git archive 从证据目录误取空导出，verify.py 退出 1，改为 git -C 项目根 archive 后七个完整树逐 blob 和执行位全部核实，R/pre-verified.log 与 post.log 一致。首轮 naked.mjs 夹具使用无扩展名 CommonJS，503 无子进程记录，改为 .cjs 后同一输入运行。literal-capture.mjs 误指已有目录，在 mkdir EEXIST 退出 1，改用新目录 recorded.mjs。三处原失败保留，不计入产品。results.py、finish.zsh、zsh -n 均 0。

关键位置位于 src/service.ts:194–203、src/assisted.ts:59–64,91–136、src/revision.ts:210–302,330–455。X04、X05、X12 的无关全量未重跑。仅 X17、X19 在本组核查。tdd、diagnosing-bugs、code-review 分别用于先验、失败归因与契约复核。38 次合成进程含复跑，次数见 R/result.tsv。首次夹具失败未抵达可计数行。未执行任何真实助手、认证或按号查询，无外发或费用。清理本次临时导出、哨兵、空 HOME，关闭站点和子进程，非空 WAL 为 0。退役 863 份临时合成凭据副本，仅 7 个私有旧站保留启动测试所需的本地合成本人成员文件，未在报告中存令牌、许可或会话原值。旧令牌原文未留存。未做真实终端效果、完整寿命等待、QA、正式压测或冻结。N9 结果另见 ../run-n9-logout/REPORT.md。
