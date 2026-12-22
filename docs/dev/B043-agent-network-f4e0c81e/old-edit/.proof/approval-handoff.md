# 原受托改写回归及 B03 独立观察开发交接

交付范围仅 approval.sha256 八份测试。当前协议和只读同步依赖见 approval-inputs.sha256。每份 .cmd、.exit、.log 为对应实际命令、退出码和完整证据。沿用 TDD，从原有调用行为和缺审批反例定位测试与 B03 观察缺口。

- 53-grant-red 退出 1，28/30，两处受托改写原来直接期望 completed，实际 pending。54-grant-red-cases 退出 1，116/123，受托改写另 1 处 pending，3 处旧 B042 观察器读 v7，3 处独立 B043 观察拒绝 v9。
- 55-candidate-audit-red 退出 1。已按本人查看候选和批准后交付，删除整笔 agent_approvals 时原 B03 观察器错误放行。56-candidate-audit-green 退出 0，3/3。新观察器独立核对请求、许可、候选、生成及批准顺序、预览有效期、底稿和新正文。若交付者提供新受托改写的客户端 JSONL，还要有 grantIdHash、previewId 和 candidateDigest 绑定。覆盖删审批、否决、换选区、错时间、换正文且同步改业务输出摘要、换实用许可、重复或缺失账与额外交付。
- 57-grant-restart 退出 0，10/10。三次进程启动下复核批准、回执故障后冷开一次交付、批准后撤权拒绝；v6/v7 旧未决查原号和已得旧候选无新增 calls 或审批。59-approval-regression 退出 0，149/149，覆盖 B03、B043 cancel、intent、extra-recovery、实际升级和恢复。60-approval-types 严格类型检查退出 0。
- 获准只读同步新 B041/B042 观察器、夹具和 networkCounts 后 61-approval-confirm 退出 1，6/6 均仅卡在旧 B043 观察器第 720 行只接受 v7/v8。三项确认升级先前 v7 查表错误消除，进入了 v9 业务与回退核验。未改动此独立观察器。另用独立业务追踪 62-approval-owners 退出 0，1/1，两位本人各自查看批准、错人拒绝、三次授权、四笔交付、八次跨端冷重放。不替代独立核账。
- 用本机回环端口、合成身份与固定协议输出。未调用真实助手、未提交、未压测、无强制清理，临时站点及进程依测试正常收尾。Codex 子成员继承配置，无法独立核实具体模型与推理档。
