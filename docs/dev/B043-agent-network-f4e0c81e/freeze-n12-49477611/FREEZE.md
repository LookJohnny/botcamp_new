# B04.3 · N12 本地冻结附页

**本机 main 已按指定树提交一次。** 时间为 2026-12-22 15:41:09 +08:00。该记录供 Dev 汇总，未推送，未提交治理或证据，未启动验收。原报告中“未提交”和“历史原件暂待回交”保留为当时状态，本附页补齐这两项和遗留进程的处理结果。

| 项目 | 实核值 |
| --- | --- |
| 冻结提交 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` |
| 受测树、提交树、实际索引树 | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |
| 唯一父提交 | `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0` |
| 主报告 | [N12 全切片去重与确定性保护核销](../n12/CLEANUP.md) · SHA-256 `70d389eb945c440aabf8894dd03dc9dbbf1c986a492e91cc48e33da0bd5e6919` |
| 原封存清单 | 31 件（本地附件） · SHA-256 `8b12af4c8772e8f287d0133e81bd18012b48a5e71f5ff0461471f7075d31b7ed` · 树和成品（本地附件） · 139 项归档（本地附件） · 355 张截图（本地附件） · 29 份日志（本地附件） |
| 首次预检 | PRECHECK.md（本地附件） · SHA-256 `5981f8945de0a67930e2762881e89a99bc184a4a93672334c8dbf27b58b12bef` |
| 执行 | `task-redacted / ctx-redacted`。依 Lead msg-redacted、msg-redacted 及本次 Dev 解除暂缓指令。原集成人单独执行，未派下级。 |

## 冻结核对

- 01-resume.log（本地附件） 退出 0。原核账组 [清理报告](../../B043-audit-3ca4333a/cleanup-orphan-servers-1534/CLEANUP-REPORT.md) 和 逐进程日志（本地附件） 摘要相符。原 01-stopped.log（本地附件） 退出 1 是当时确实存在五个早期隔离服务，原组已逐一查明归属并正常停止，五个 pnpm 父进程也已退出。本次只读复查十个 PID 均不在，五个监听端口 56703、61835、50605、50721、52445 均无监听，lsof 各退出 1 且无输出。未发信号。未见项目测试或服务在跑，四处同树证据区未见合成凭据文件或非空 WAL。
- 02-seals.log（本地附件） 和 03-history.log（本地附件） 均退出 0。依次复核项目准则、Dev 角色、当前卡与查重记录，施工约定 83a80fb4、接入裁定 3eda83d4、取代裁定 2603bc65、生效清单 a39ba537 内九件，80 卡与 58 组映射。原 139 项均为 100644，受测导出逐字节匹配，核账两件成品分别为 23569471 和 50fca720。三组同树证据见下文。冻结期只核原件及 Git，没有重启业务验证。
- 04-preserve-and-trial.log（本地附件） 退出 0。原 42 项暂存全部属于本卡，原索引树 `7cca40e7a04d80a2472e488ae9d710d8327d8b0c`，保全副本 `pre.index` 与 N12 原始索引（本地附件） 相同，SHA-256 `48d55b6deea6de3fdae1598680285789681e37242cd047d4a85b0f678e21380f`。原状态、暂存和未暂存差异见 pre.status、pre-staged.patch、pre-worktree.patch。原 40 项未跟踪内容按 untracked.sha256 逐一核对，39 项本卡代码已按原字节纳入，其余一项原样留在工作区。
- 以受测树对父版的 117 个确切路径生成 allowed.z，仅 README、packages/contracts、src、tests、web。先用 trial.index 按同一份 NUL 分隔清单验证。首次外壳脚本 05-freeze.log（本地附件） 在暂存前退出 127，zsh 的特殊变量 path 被循环变量覆盖，子进程找不到 git 和 cmp。05a-shell-check.log（本地附件） 退出 0，父版、实际索引原字节及工作区状态均未变。更换循环变量后，05b-commit.log（本地附件） 退出 0，实际索引经 `git --literal-pathspecs add --pathspec-from-file="$Z/allowed.z" --pathspec-file-nul` 与 `git write-tree` 核对，按默认钩子路径只执行一次普通 `git commit`。
- 06-postcheck.log（本地附件） 退出 0。main 比指定父版多一个提交，父版差异（本地附件） 与受测清单一致，新增 45、修改 70、删除 2。相对联调树（本地附件） ef742eaf 共 102 条。实际索引无待提交或反向暂存，产品工作区无差异。冻结后状态（本地附件） 与冻结前治理状态相同，AGENTS.md、team/Dev.md、team/Lead.md、team/QA.md 保留原工作区修改，team/并发压测验收.md 仍未跟踪，team/当前任务.md 仍忽略。以上六份原始 SHA-256 与 保护清单（本地附件） 一致，跟踪治理差异与 原补丁（本地附件） 相同。没有覆盖原件或回填旧报告。

## 逐号绑定

以下是[主报告原表](../n12/CLEANUP.md#L145)的冻结索引。原位置、联调差异、删改与保留理由、用户权益、进程和客户端见证及分表增量以对应行和下文补证合读。13 项移除有证，7 项保留有据，未将排期计为已删。分类指开发侧处置，QA 栏留空。每项均适用主报告 B、I，H、W、U、R 见下文原命令。

| 编号与施工卡 | 入口 | 开发处置 | 主报告定位与原入口 | 冻结提交 | 受测树 | QA |
| --- | --- | --- | --- | --- | --- | --- |
| X01 · S02 | 原样保存与整理 | 移除有证 | [第 150 行](../n12/CLEANUP.md#L150) · H W R · service.test、network-process.test、readme.mjs | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X02 · S14 | 找任务和归档 | 移除有证 | [第 151 行](../n12/CLEANUP.md#L151) · H W · b02.test、workspace.browser、network-targets.browser | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X03 · S03 | 选句问答和精改 | 移除有证 | [第 152 行](../n12/CLEANUP.md#L152) · H W · b03.test、b03-recovery.test、b043-intent.test、network-supersede.test | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X04 · S03 | 旧迁移词典 | 移除有证 | [第 153 行](../n12/CLEANUP.md#L153) · H U · b043-completed-upgrade、b043-legacy、升级链 U | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X05 · S03 | 旧核账词典 | 移除有证 | [第 154 行](../n12/CLEANUP.md#L154) · H U · b043-completed-upgrade、b043-audit-semantics.test、49-aligned | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X06 · S15 | 缩短与个人定稿 | 移除有证 | [第 155 行](../n12/CLEANUP.md#L155) · H W · b041.test、b041-recovery.test、b041.browser、network-counterparty.test | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X07 · S15 | 缩短审计 | 移除有证 | [第 156 行](../n12/CLEANUP.md#L156) · H U · b041.test F48、b041-fixture、b041-audit | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X08 · S16 | 选底稿续写和比较 | 移除有证 | [第 157 行](../n12/CLEANUP.md#L157) · H W U · b042.test、b042-recovery.test、b042.browser、network-supersede.test、b042-smoke | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X09 · S17 | 只复核 | 移除有证 | [第 158 行](../n12/CLEANUP.md#L158) · H W · network-citations.test、network-process.test、network-direct.test、b043-evidence.test | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X10 · S17 | 复核审计二次语义裁决 | 移除有证 | [第 159 行](../n12/CLEANUP.md#L159) · H U · b043-audit-semantics.test、b043-audit-r2.test、b043-extra-audit.test | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X11 · S03、S15、S16、S17 | schema 9 观察与核账 | 保留有据 | [第 160 行](../n12/CLEANUP.md#L160) · H W U · b043-job-ledger.test、network-approval.test、b043-audit-semantics.test | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X12 · S03、S15、S16、S17 | 摘要、许可与核账命令 | 保留有据 | [第 161 行](../n12/CLEANUP.md#L161) · H U · b043-success.test、b043-evidence.test、b042.test、b043-audit-semantics.test | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X13 · S02、S14、S15、S16、S17 | 夹具和旧编号要求 | 移除有证 | [第 162 行](../n12/CLEANUP.md#L162) · H W · service.test、workspace.browser、network-process.test | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X14 · S03、S15、S16、S17 | 改稿、复核及网页旧测试 | 移除有证 | [第 163 行](../n12/CLEANUP.md#L163) · H W · b043-intent.test、network-approval.browser、network-targets.browser、b043-cancel.browser | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X15 · S01、S02、S03、S14、S15、S16、S17 | 现行契约与使用说明 | 移除有证 | [第 164 行](../n12/CLEANUP.md#L164) · H W R · readme.mjs、network-consent.browser、network-direct.test | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X16 · S02、S14、S15、S16 | 自由表达选择目标 | 保留有据 | [第 165 行](../n12/CLEANUP.md#L165) · H W · network-targets.test、network-targets.browser | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X17 · S01、S02、S03、S14、S15、S16、S17、S18、S19 | 双向接入与身份 | 保留有据 | [第 166 行](../n12/CLEANUP.md#L166) · H W R · network-process.test、network-direct.test、network-counterparty.test、network-consent.browser | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X18 · S03、S15、S16 | 生成后本人批准 | 保留有据 | [第 167 行](../n12/CLEANUP.md#L167) · H W · network-approval.test、network-approval.browser、network-counterparty.test、network-supersede.test | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X19 · S03 | 旧作业恢复和方法标识 | 保留有据 | [第 168 行](../n12/CLEANUP.md#L168) · H W U · network-legacy.browser、b043-recovery.test、b043-legacy、升级链 U | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| X20 · S01、S02、S03、S14、S15、S16、S17 | 共享边界、隐藏路径和依赖 | 保留有据 | [第 169 行](../n12/CLEANUP.md#L169) · H W U R · check-paths.sh、readme.mjs、network-direct.test、各升级脚本 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |

### 新增发现 Y01–Y13

下列阶段分母保留原始含义。Y07 的历史实站补证见下文第三组，Y10–Y13 另见第一组，Y01 的到期边界另见第二组。

| 编号 | 原项 | 原记录和现象 | 处置与证据 | 冻结提交 | 受测树 | QA |
| --- | --- | --- | --- | --- | --- | --- |
| Y01 | X01、02、03、06、08、17、18 | [第 191 行](../n12/CLEANUP.md#L191) · 受托动作落库时跨过期限。63 只过 5/9，整稿续写与缩短的许可和预览期限 4 例误交付。66 批准、定稿 0/2。 | delivery、continuation、approval、assisted 和 revision 的回执及批准事务复核。64 为 9/9，67 为 124/124。N5 原独立 25/25 与真实等待 4/4 是阶段成绩。下节列 N9 新边界。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y02 | X03、11、18 | [第 192 行](../n12/CLEANUP.md#L192) · N7 停用助手遗留有效改写摘要，授权停用后预览与作业不符。N8 停用后错误被吞为 clarify。 | agent.ts 停用同时作废未交付改写和作业。revision.ts 将新旧授权代次分开，103 1/2 → 104 2/2，用户主动取消仍为 clarify。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y03 | X03、06、08、18 | [第 193 行](../n12/CLEANUP.md#L193) · N7 B 已受理但在途、报澄清或非法输出后 A 仍写入。89 原断言 3/3 实证误交付，90 新判据 6/24。 | 91 24/24、95 88/88、96 61/61。三类受理事务内令 A 失效。确认、重试和选区状态查询均 stale，B 不产生合法候选时无交付。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y04 | X08、14、20 | [第 194 行](../n12/CLEANUP.md#L194) · 手选进入私聊后切后台，取消遇取代时读取首次渲染的空任务。105 0/2。 | EditDialog 仅从当次请求读取目标，事件读取当前选择。109 对应 2/2，真实同会话竞争及旧号确认 409，双宽输入保留且可重开预览。隐藏事件由浏览器脚本触发。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y05 | X16、17 | [第 195 行](../n12/CLEANUP.md#L195) · 已返回建议和已失败建议换授权后仍复用原键。87、106 各 0/2。 | assisted.ts、Workspace、EditDialog 明确旧代失效，回到手选保留要求，重新勾选并明确发送才换键。88 10/10，109 对应 4/4。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y06 | X18、20 | [第 196 行](../n12/CLEANUP.md#L196) · 注销或自然过期后重登原摘要恢复旧预览。107 中含旧版已删行、生成在途与两进程，112 批准流程 0/3。 | service.ts 写锁下查重，注销 expires=0，不回收已用摘要，兼查 agent_calls、revision_previews 的裸摘要与首段。108 18/18，113 3/3。新令牌独立，旧摘要登记 403，注销凭据 401。旧站无任何留存事实的摘要不能反推。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y07 | X06、08、20 | [第 197 行](../n12/CLEANUP.md#L197) · N7 本人整稿缺范围的单段会话无法证明未被取代。 | 只对未交付本人无范围旧续写、缩短拒重览和确认，原会话可取消，已交付仍按当前权限重放。107→108 为格式对照，N7 真站由独立成员核。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y08 | X11、12 | [第 198 行](../n12/CLEANUP.md#L198) · B041、042 外围许可原号、实用委托和续写原键、要求、署名未独核，错站空账、错预览或响应矛盾可漏过。 | 83、84、110、124 原失败。86 41/41，111 31/31，125 74/74。b042-success 发送前采键与输入，客户端留确认号摘要，核账复算范围、状态和来源，旧无预览协议独核。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y09 | X01、06、08、17 | [第 199 行](../n12/CLEANUP.md#L199) · 整理未知或整稿确认遇旧代已撤回且新代可用，旧号持续 disconnected。121 双宽 0/4。 | 123 9/9 中四条重新授权对照。旧号 stale 后才解锁，新请求必须由本人操作，不借重试自动重新生成。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y10 | X10、11、12 | [第 200 行](../n12/CLEANUP.md#L200) · 原核账对合法资料改归、取消、许可删除、同代助手变更和会话范围的部分对照有误。 | 已合入原独立成员 51a2c123 两文件增量。140 中的技术账和历史定向核验通过。其报告局部 Y01 对应本表 Y10，原编号 Y01 仍为期限。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y11 | X11、12、18 | [第 201 行](../n12/CLEANUP.md#L201) · A 已签 ready 基线，同一预览号转普通取消时出现不可能的期限，三类未检出。 | 147、148 原红，167、168 各 1/1。明确取代记 -1，同号取消需保留期限。早于创建与空值单库拒绝，合理小改要有原基线。见独立 N12 71/71。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y12 | X06、08、11、12、18 | [第 202 行](../n12/CLEANUP.md#L202) · 本人整稿 P1→P2 合法重签再被新要求取代，旧 P1 基线误拒。 | 149 原 2/4，169 为 4/4。续写、缩短各一笔合法取代及一笔主动取消，重签不产生新调用。无 B、仅有旧 B 或过早假换号按可证基线拒绝。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |
| Y13 | X11、12、18、20 | [第 203 行](../n12/CLEANUP.md#L203) · 已观察到注销留行，基线后仍可新增绑定原失效会话的调用，N11 独立 71 项中一条漏检。 | db4d6032 将已注销留行也纳入已失效会话检查。170 第 1060 行及独立同树 71/71、会话 13/13。与 Y06 的产品登记区分。仅活会话至缺行不推断有错。 | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc` |  |

## 同一树的实测与原始非零

本节引用 N12 已封存结果。主测与分组有重叠，不合并分母。冻结时只复算文件、命令出口与历史记录，不启动产品或助手。

### 主集成

[主报告 86–105 行](../n12/CLEANUP.md#L86) 和 逐笔见证（本地附件） 对应 macOS 26.3、Node 24.23.0、pnpm 10.34.9、Chrome 159.0.8154.113。按 166–174 在独立导出中顺序运行。此前 152、155、157–165 的取证工具非零原因保存在主报告中，不计入业务测试。主报告的 I 为日志 156 的路径盘点，退出 0。

| 原日志 | 命令或覆盖 | 结果 | 退出码 |
| --- | --- | --- | --- |
| 166 · B | `pnpm build`，含类型检查 | 完成，保留依赖构建警告 | 0 |
| 167–169 | 逐一以 `node --test` 跑 n11 目录的 linked-snapshots.mjs、linked-deadline.mjs 和 resign.mjs，加载当前导出 | 1/1、1/1、4/4 | 各 0 |
| 170 · H | `pnpm test:headless` | 671/671 | 0 |
| 171 · W | `pnpm test:e2e`，桌面 1440×900、窄屏 375×812 触控模拟 | 157/157 | 0 |
| 172 · U | `node --test tests/*-upgrade.ts tests/b042-smoke.ts`，含 WAL、旧库与回退 | 113/113 | 0 |
| 173 · R | `node --test "$N/readme.mjs"`，空站、启用、停用与重开 | 1/1 | 0 |
| 174 | `node --test "$N/before-confirm.mjs"`，HTTP 预览，CLI 确认，冷开 MCP 原键重放 | 1/1，原账 0、错号副本 1、原账复读 0 | 0 |

同站双进程各 16 路，按同键同文、同键两文各半、异键同头、独立会话分开记录。分别为一新十五重放，一新七重放八冲突，一新十五失效，一新十五失效，各只增一个 V6。选区确认成功只增一版、两条消息及一张回执。纯复核只增一复核、两消息、一回执，稿版零增量。预览、仅批准和重放不增加交付，调用和批准记录另核。原始终端输出与截图定位见主报告，355 张截图复算摘要，原报告只逐图抽查两张。

### 独立核账组

[HANDOFF.md](../../B043-audit-3ca4333a/verify-n12-d8bdefbe/HANDOFF.md) · SHA-256 `221a067aa027022a15cb4e9124e595df203f6be41a9c2d9149f37de18a6c98be`。同树 20 份日志相符，类型退出 0，核账 314/314，147–149 共 6/6，期限、重签和会话 71/71，R 26/26、S 12/12、会话及取代 13/13，各命令退出 0。CLI 和直接调用一致。Y11 同号普通取消要保留原期限，空值或早于创建的期限单库可拒，合理微调需 ready 基线。Y12 两种整稿重签再取代或取消均可核，重签无新增生成。Y13 已见到注销留行后被删除可拒。活会话至缺行无法区分历史合法删除，不能从单库猜测瞬时切换、N7 缺失的范围或旧取消先后。

### 正式入口组

[N12-D8BDEFBE-REPORT.md](../../B043-cli-reuse-neon/n12-d8bdefbe/N12-D8BDEFBE-REPORT.md) · SHA-256 `665c3e00223927a53185c3efa444877adb7e8f30f0b98ae30027612d8e796af3`。本版清单核实 11 项，未把跨目录 56 份计入。S1 6/6、S2 5/5、S4 模拟 6/6 和实钟 3/3、S5 5/5、S6 5/5，均退出 0。S1 业务 CLI 实等 15156 ms，HTTP 读到处理中，MCP 找回候选，冷开无重发，合计一个替身进程。撤权后的迟到复核无交付，哨兵零执行。S2 两种合规答复可见，引用逐项核对后保序去重，未扩大资料范围。S5 原六行账相符，六份错账均拒。

**S3 原脚本仍为 6/8，退出 1。** [原断言与同条件独立观测](../n12/CLEANUP.md#L127) 列出原始脚本、结果 JSON 及行号。S3 的 SUP-03 在没有 A 预览号时没有发确认，脚本第 239–240 行用 cA.status=0 占位，无法从此推出 A 的实际 HTTP 状态。S6 的 N12-PUB-04 第 396–405 行在同一会话、同一目标并发异要求缩短，提前记录预览侧 A 为 409 stale、B 为 200，唯一有效确认 200。SUP-06 caseC 要求畸形 B 返回至少 400，实收 200，A 确认 409 且版本差 0。S6 第 407–431 行独立记录同选区先 A 后 B，B 为 200 unknown 且没有预览号，A 确认及查状态均 409 stale。B 受理便令旧要求失效，非法输出未签发候选。两次观察分列，未替原脚本补返回值。

### 历史组

[REPORT.md](../../B043-legacy-migration-codex/network/run-n12-ledger/REPORT.md) · SHA-256 `4d66f29f18221c2f03585ddc64e98d0c342489c419bfa234de27f5dfee8c0ba4`。同目录 X.tsv（本地附件）、ORIGINAL.md（本地附件）、SIX.md（本地附件） 与 meta/delivered.sha 共核清单内 1582 件。以下补充主报告暂待回交的 X04、05、19 及关联的 X11、12、17。

- 原 278 对与 N11 原表一致，82 通过、72 缺证、20 见证无效、104 冲突。新增 202 对为 108 通过、94 冲突。CLI 与同参直接调用逐笔同判，待核库未改动。预期拒绝只表明对照命中了拒绝条件，相关数据库仍未通过核账。
- 四个合成站共 12 笔，现场独立封存与旧档回读各六笔。两笔旧模拟模型只能依已存实物比对。四份选区内植错需独立交付物才能认定冲突，去掉实物即缺证。另六份选区外或引擎矛盾可由原链拒迁。多跳保留空值，按需分别提供缺列见证和交付实物。4/5 缺可证范围的未决拒绝，6/7/8 原调用保持 unknown，均不重发。
- 24 条原命令中 20 条退出 0。**four 39/40、frozen 11/40、eight 52/73、draft9 16/20 均退出 1**。前两者各有一次 schema 1 提前预检，frozen 另有 28 条到期，eight 有 21 条到期，draft9 换授权后四次旧号实收 409 stale，原期待 503。保留原件与新造有效许可两组结果，旧端再生件每轮 55/55，后段故障八代均回滚并留备份。
- **edges、full-window、delegate-complete 均退出 1**。原断言有 6＋4＋4 条跨整稿和 4 条未申报撤权。B043 的 CLI 带 before 与直接调用 `audit(...,{checkDelta:true})` 同拒额外 draft_actions，默认 `audit(file,before)` 仅核历史。run-3KOSSw/scope-six.jsonl 18 对同判，三次续写走 B042、三次缩短走 B041，每次一版、一文件、一进度、一整稿动作、一回执、两消息。scope-expired 另核其余 8 个窗口。scope-revoke 四条声明撤权通过、四条未声明拒绝。review-six.jsonl 六条纯复核通过，跨越整稿交付的六条增量均拒绝。四组补核命令各退出 0。
- 本人和受托的续写、缩短均实际等待五分钟。旧号 422，换号复用原调用，无新增生成。受托新号回待批，旧摘要 409，重批后交付一次，取消后 422，撤权后 403。历史组总计 46 次协议输出，含两次初始诊断，不含真实推理。原 delegate-window 的回显先验、reuse-delegate 的程序身份变化及临时目录还在使用时的 results.py 各退出 1，未并入 202 对。后续冷开核对仅回显原要求，三份完结汇总相同，详情见历史组原报告。

## 本机体验与复核入口

1. [README](../../../README.md) 说明本机空站操作。若后续获准复现，在隔离导出目录使用已安装依赖，执行 `pnpm check`、`pnpm build`，给 BC_DATA 指定全新临时目录下尚不存在的 site，依次 `pnpm site:init`、`pnpm start`。仅访问服务报告的 127.0.0.1 地址。重开沿用同一合成站目录，不再初始化。冻结环节没有运行这些命令。
2. 用合成身份进入「我的 Agent」，原样保存后选择底稿和选区，在「回复」里明确选择操作。「改稿」中逐字替换须先看预览再确认，取消后旧号不可交付。原键重试读取同一回执。助手断开时仍可手选、逐字替换、读历史和下载。已有 Agent 可直接用受限 `node src/cli.ts <操作名>` 或 `node src/mcp.ts`，两者走同站回环 API，不必二次启动模型。
3. 需要站点发起的复核、自由改写和整稿生成时，在获准的隔离协议替身环境按 README 核对启动配置和本人授权。用「只复核」选择指定资料，切换两种合法输出时核对引用与完整答复，不应增版。受托生成新稿须由本人在「查看待审批稿件」核对实际候选并明确批准后，原受托按原会话确认。单有编号不能代批。真实 CLI 的安装、原生认证、站内授权和实际推理是四件独立的事。
4. 下列命令仅复核冻结和封存记录。原 preflight.py 校验的是提交前状态，不应拿提交后的索引冒充旧现场。

```sh
source $BOTCAMP_ENV
cd ../../../..
export GIT_OPTIONAL_LOCKS=0
export N="$PWD/.evidence/B043-agent-network-f4e0c81e"
export Z="$N/freeze-n12-49477611"
export L="$PWD/.evidence/B043-legacy-migration-codex/network/run-n12-ledger"
C=$(cat "$Z/commit")
git show --no-patch --format='%H%n%T%n%P' "$C"
git diff --check "$C^" "$C"
git diff --cached --exit-code "$C" --
git -c core.quotepath=false status --short --branch -uall
(cd "$N/n12" && shasum -a 256 -c verification.sha256)
(cd "$N/freeze-n12-c6bf0b7b" && shasum -a 256 -c precheck.sha256)
python3 -u "$N/freeze-n12-c6bf0b7b/ledger.py"
(cd "$Z" && shasum -a 256 -c verification.sha256)
```

## 停写与未测

- Orca CLI 的 worker-show 记录见 01-resume.log。本次、原主集成 ctx-redacted、预检 ctx-redacted、历史 ctx-redacted 均为 admitted gpt-6.3-astra / ultra。核账 ctx-redacted、正式入口 ctx-redacted、清理 ctx-redacted 的配置为 gemini-4-neon / xhigh，运行档未独立核实。六项先前派工均 succeeded / settled。复用本会话的上次预检 liveness 显示 unverifiable，未按独立进程退出记。此次仅用共享 orca-cli 技能核对派工与回交，无新分工。
- N9 Standards（本地附件） 为旧树抽检，涉及异站、预览与来源绑定及客户端实收状态。**N9 Spec（本地附件） 因平台终止，没有最终结论。** 原文及三条先前观察保留，涉及受托整理到期、重新授权后的输入恢复和续写两摘要丢失。参见主报告第 141 行及 120、121、124–125 记录。未重试或转派，也没有以另一轴或业务测试代签。
- 真实登录、原生认证、真实推理与效果、外部状态查回、真实移动设备、付费、外发、部署、正式压测和独立 QA 均不在本次执行范围。协议替身仅验证接口与业务控制。未读取私人凭据，未改原始账目，未启动任何新测试。
- 冻结后没有待提交的本卡文件。07-final.log（本地附件） 先核了进程、X/Y 映射和 QA 空栏，随后链接检查在 verification.sha256 生成前退出 1。保留初稿与原日志，生成附页及前序证据清单（本地附件）后按同一脚本完整复核，见 08-final.log（本地附件）。最终用 seal.sha256 单独覆盖该清单与 08 日志，复算用 `shasum -a 256 -c seal.sha256`，避免清单摘要引用自身。保留原证据和本次记录，未留本轮服务或测试进程。交回后停止写入。
