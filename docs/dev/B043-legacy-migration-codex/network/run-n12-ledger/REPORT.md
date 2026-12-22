# B04.3 N12 同树隔离复验

在本组范围内，未发现同一核账范围、同一参数下的 CLI 与直接调用分歧，也未发现旧权限复活或错误增版。**原组 278 对与 N11 逐项相同，另有 202 对 N12 范围和时序核对。** 这两组均实际使用 N12，包含定向错账、缺证及同一分支按不同范围作的对照，不能将 480 对理解为 480 笔独立交付或所有库通过。

|N12 实跑|对数|通过，退出 0|证据不足，退出 1|见证无效，退出 1|核账冲突，退出 1|
|---|---:|---:|---:|---:|---:|
|N11 同入口重跑|278|82|72|20|104|
|N12 定向补证|202|108|0|0|94|

R 表示本目录 run-3KOSSw。逐项看 R/paired.tsv 和 R/supplement.tsv，原始预期和实际分类同时保留。原四站、十故障、八代、双许可、首签、取消、原件与再生件详见 ORIGINAL.md（本地附件）。六分支同参命令、源码行号及纯复核对照见 SIX.md（本地附件）。X.tsv（本地附件） 按组标 X04、X05、X11、X12、X19 和关联 X17，其余含 Y01 未代签。冻结与 QA 栏为空。

## 树与可核身份

- N12 为 d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc。相对 N11 a2cc97e1c705ceaa53e07616de9fe12b57857201 只改两件。相对保全 d7b1c1d8e6fa573ba08a1fa92315508338cd810d 共 116 项，相对父版 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0 共 117 项。五件交接输入在 meta/orig.sha，tree.sha256 自摘要 f0a875216b3e9ca03579efb28c43e876c2137f8630152b998f60a90f20b6d72f。from-n11.patch 为 db4d6032eb51da75f69216ebd27d7a49bada2f053387e2daa2050dcda8d8a0a7。与 Git 对象逐件、二进制差异、模式和清单核对一致。
- 两套单独 git archive，主组 candidate 为 N12，会话组 vNext 为 N12，后者 candidate 为仅造样的 N8。17 份干净导出见 meta/objects.txt、meta/session.txt 及 R 和 R/session 内 pre.log、post.log。两份 N12 各 139 个 100644 Git blob，逐件复算对象和执行位，未叠补丁。tests/b043-audit.ts 为 235694718bc8525118cee6ab7a71df97b807e23360fa4bdd903c8640ad7b316d，tests/b043-audit-semantics.test.ts 为 50fca720412af2f4e0046b88bb663ce188d318a25e71377206889cced70ebef1，见 meta/targets.sha。
- 已依序核治理和卡上查重、施工约定 83a80fb4、Agent Network 移除重复能力、校验表 a39ba537 所列九件，详见 meta/gov.sha、nine.log、verify-all.log。按 tdd 保留失败先验，按 diagnosing-bugs 追踪真实过期、权限代次、增量范围和回执契约。Orca worker-show 对 ctx-redacted 的 admitted 记录和派工一致，gpt-6.3-astra，effort ultra，见 meta/model.log。本人独立完成，无下级。Node v24.23.0。
- N11 封存清单 1187 项，N7、N8、N9 已有证据分别 529、504、463 项，前后复算相同。对上轮四个逐项表的 cmp 均 0，见 meta/parity.log。原 24 条独立命令有 20 条退出 0，eight、frozen、four、draft9 各退出 1，分别为 21 组到期、28 组到期加一次 schema 1 提前预检、一次同样预检和四项重新授权后 409 而原预期 503。原始断言保留，旧端现造授权、后段故障及停用/恢复分测在 ORIGINAL.md。

## X11 追加范围

|入口|对数|通过|冲突|脚本退出|原始断言差异|
|---|---:|---:|---:|---:|---|
|edges|76|40|36|1|6 个整稿写入跨过了 043 限定增量|
|full-window|22|18|4|1|本人两个交付各过两份基线|
|delegate-complete|24|14|10|1|受托交付 4 处，未申报撤权 4 处|
|scope-six|18|6|12|0|六分支同参核实|
|review-history|30|18|12|0|同一复核账、前后基线对照|
|scope-expired|24|8|16|0|过期换号后整稿按正确入口核|
|scope-revoke|8|4|4|0|撤权单列才通过|

前三个脚本未改原先的宽范围预期。实测差异 18 处全部保留。14 处是 043 验证复核和选区改稿增量时出现整稿动作，第 3271 行拒绝。另 4 处是没有传撤权行，第 3273 行拒绝。两类在 CLI 和直接的 checkDelta 均同判，纯历史 audit(file,before) 不启用该增量开关。整稿用 041、042 随树入口核实，每次一版一文件一进度一整稿动作一回执两消息。用实收确认再重放不重复。复核独立成功账在只增复核时 6/6 通过，在同一后库却跨过整稿写入时 6/6 拒绝。撤权的附加试验在 P1 未到期时从原合成站唯一且已绑定的事前许可计算计划行，撤权实做后再比较四个基线，见 R/revoke-plan.log。它只证明声明撤权的命令分支，并非另一个独立客户端成功账。

- 原 N7 单段本人未交付只允许有效会话取消。核账接受真实旧注销删行、真实新注销留零及独立会话。若基线已经观察到注销零行或已缺行的绑定，恢复该会话或增加退役绑定均冲突。只观察到有效行后缺行时无法区别旧端合法删除与漏留注销行。改签发期限、丢调用、伪造到期、在原期限前受理 B 却伪称已换号后被取代，均检出。
- 本人、受托各做续写和缩短，HTTP 自然等待 300000 毫秒，不改时间和库中期限。旧号确认 422。新号沿用原调用与候选，零重发。本人确认成功可重放，取消后 422，新要求受理后旧号 409，只有新要求另调一次。受托原批准与新待批分行保存，新号先返回 pending，拿旧摘要代批 409，重批后原受托交付一次，取消后 422、撤权后 403。两份删除新批准的故障副本均冲突。过程记录在 R/full-window 和 R/delegate-complete。真实等待仅针对预览，不表示已等待完整会话寿命。
- 额外首轮 delegate-window 退出 1，断言错误地禁止续写成功回执含原请求 instruction。packages/contracts/index.ts 第 146–148 行和 src/continuation.ts 第 57–66 行规定该字段。冷开原失败副本不配助手，以原受托读取两次，实测只回显同一原要求，不含正文、候选、替换文或 grantId，零增量，verify-original.mjs 退出 0。保留 meta/initial-window.err 和原脚本，该文件自原临时 results.err 归档，前后 SHA 一致。另一次尝试复用新建替身文件的身份，reuse-delegate 退出 1，实收 503 disconnected，符合 native.ts 第 17–31 行将可执行文件身份和认证路径共同绑定。未覆盖原授权，也未重新启用旧会话。另建站完整重跑 delegate-complete，成功回执仅允许与原输入相同的续写 instruction，待批和拒绝仍不允许该字段。两次未完成诊断不计入 202 对。

## 重跑和清理

本次逐组执行，命令详见 meta/commands.txt、meta/final-commands.txt、meta/outputs.log 和 R/*-run.log。首轮 results.py 退出 1 时另组真实计时仍持有 protocol 临时目录，见 meta/overlap-rc.log、R/summary.txt，未在运行中移除资源。结束后 results.py、supplement.py、finish-after.zsh 退出 0，比较清理前后的 clean-summary、post-summary、final-summary 均相同。独立入口 replay.zsh 复跑原组，all.zsh 复跑原组和完整补充，脚本仅做组合与语法校验，本次按分组实跑。以下两条 Python 只读复算保留结果。

```sh
source $BOTCAMP_ENV
cd ../../../../..
cd .evidence/B043-legacy-migration-codex/network/run-n12-ledger
r=$(cat meta/main.run)
python3 results.py "$r"
python3 supplement.py "$r"
```

无真实助手、凭据、联网或付费。全部本地回环、合成程序和进程替身。原组 32 次协议输出，额外本人 4 次、受托完整 2 次、初次诊断 2 次、纯复核 6 次，共 46 次，旧交付、拒绝和换号不触发生成。没有验证真实推理、正式外部查回或认证、界面、正式并发和 QA，没有重试 N9 Spec。清除本轮 1264 份临时合成令牌，协议替身、隔离 HOME、导出树均已清理，非空 WAL、意外 helper 记录、半成品为零。所有站点和子进程正常结束。未写主仓文件、索引、治理、他人材料及旧证。脱敏汇总可供集成复验，原始合成站和日志只留在独占证据目录。交回即停写。
