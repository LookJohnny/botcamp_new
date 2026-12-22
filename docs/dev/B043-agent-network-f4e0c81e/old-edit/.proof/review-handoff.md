# B04.3 复核回执与改稿成功账开发自测

交付 old-edit/tests/b041-gateway.ts 的 review 分支、tests/b043-recovery.test.ts、tests/b043-success.test.ts。见 review.sha256。服务快照与独立业务追踪见 review-env.sha256。所有取证均在 old-edit/.proof。执行环境清空，只保留隔离 TMPDIR 和系统 PATH，通过 Node 绝对路径执行。每组的 .cmd、.exit、.log 记录实际命令、退出和结果。

- 初始 33-review-old-red 和最终 43-review-final-tests 都在同一个旧版独立观察入口拒绝 v9。13/13 报错 b043-audit.ts 第 720 行只接受 7 或 8，退出 1。未越过或修改该观察器，独立核账、完整回执前 SIGKILL 与带 WAL 的 SIGKILL 用例尚需合入新版观察器后重跑。
- 42-review-final-types 通过，退出 0。使用严格 TypeScript，三份交付文件和所依赖的本副本模块。
- 独立 .proof/review-trace.ts 使用合成站点、原业务 API、独立进程、真实 HTTP、CLI、stdio MCP 及 SQLite 只读观察。38-review-trace 退出 1，7/8 通过。同键两进程各先发请求头，待两个 ready 后同时交正文，1 号结果 reviewed，另 1 号结果 unknown。实际调用次数和回执都为一。将反例交父级。40-review-wal 单测核实已有 WAL 读快照、200 丢失和冷开重放，退出 0。
- 只取父级 src/assisted.ts 同键修补后，41-review-postfix 对原追踪加 WAL 例共 9/9，退出 0。两进程同键得到同一回执，首交付、重放各一且总调用一次。其他不同范围、材料或问题维持冲突，独立改稿与复核可并行。回执 ABORT 后调用 ready，所有非 agent_calls 业务表逐行摘要原样，冷开 CLI、MCP 复用原调用。另测四种预置答案、撤掉来源授权后的三端拒绝，四份改稿及八次冷重放。此追踪不代替正式独立核账。
- 本卡由父级分派，沿用 TDD 与故障诊断方法。无真实模型、凭据、网络外发或验收压测。Codex 子成员继承平台配置，具体模型与档位未能独立核实。未提交。站点和临时端口按各自的测试收尾，find .proof -mindepth 1 -type d 无结果，没有强制清理。
