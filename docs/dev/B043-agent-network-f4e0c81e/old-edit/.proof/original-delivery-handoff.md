# 历史实物核验开发交接

仅交付 tests/b043-completed-upgrade.ts 与 tests/b043-legacy.ts，文件摘要见 original-delivery.sha256。实测迁移实现 src/legacy-delivery.ts 使用父级只读副本，SHA-256 为 f520f36c7ab8efa60774c9eb78db52cfd0c76445af825fadaa063266f5c3feba。实际命令、完整输出、退出码分别见各组 .cmd、.log、.exit。

1. 44-legacy-red 与 48-legacy-new-red 为修补前独立复现，退出 1。Git 91782fd5 真实交付后只改选区内一字，旧迁移在 verifySelection 词典复算处拒绝。
2. 50-legacy-final-types 为严格类型检查，退出 0。51-legacy-rollback 为 schema 4/5 的选区外变化、引擎矛盾、未知引擎，6/6 通过，退出 0。原库和备份均核对全部 DDL 与逐行内容摘要。
3. 52-original-deliveries 跑完整公开脚本，52 例，20 过、32 失败，退出 1。19 处为旧独立审计第 720 行不支持 v9，13 处为第 1568 行不识别 --legacy-deliveries。未修改审计、未豁免失败、未以单份快照证明输出。新审计结果仍待集成。
4. 原生产者为 91782fd5、99253dd4。用同一历史站的健康接口、发送前原请求与实际使用的授权、交付前后本人 task.read 在篡改或升级前生成逐笔只读 JSONL。每行 20 字段，受托另加 grantIdHash。按原版本 ID 获取对应文件名与附注。原始 V5、V6 缺列库作为额外证据。中转后原空列需独立旧库，旧库自身不能代替交付见证。Git 4a2460d3、d7b1c1d8 的模拟改写也在各自旧客户端单独记录。预封存实物仅使用合成固定数据，测试后按站点正常自收尾。
5. 在进入审计前，原回执、三端重放、选区和原始交付稿比较已执行。只改一字、全中段、模拟改写、第二笔受托改动的原始封存稿均可区分实际差异；同名第二处、选区尾及合法原文保留。此处只说明客户端和业务观察，不能推断核账已过。预期同站同笔输出冲突为 audit_conflict，格式或来源错误为 witness_invalid，只有事后同源快照、缺任一独立证据为 insufficient_evidence。
6. 所有子站点使用隔离目录与回环端口，未运行真实 Agent，未外发、压测、提交或强制清理。find .proof -mindepth 1 -type d 无结果。Codex 继承平台配置，具体档位无法独立核实。
