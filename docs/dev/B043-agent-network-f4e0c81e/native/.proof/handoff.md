# B04.3 Claude Code print 开发分支

隔离导出基线为 d7b1c1d8e6fa573ba08a1fa92315508338cd810d。Codex 原生分支继承父会话，未见可供核实的细分型号或推理档。仅交 src/native.ts、tests/native.test.ts 供 Dev 集成。没有提交。

实际查看了父级留存的 claude-help.txt，未运行 Claude。按授权仅执行本机合成 Node 可执行文件，用静态指令与合成结构化输入验证 Claude Code 2.1.319 的 print 适配。未触发联网、账号、真实推理、收费、站点或正式验收。在调用方完成授权后才可启用。--bare 不读取 OAuth 或钥匙串。可信用户启动入口如需认证应独立管理，且使用单进程或原地替换进程。绝对路径、解析目标、设备、inode、大小及纳秒时间戳绑定当前入口，执行前后复核，不提供恶意同用户进程竞态防护或系统级沙箱。未添加会话恢复和重试。原调用结果丢失须由上层保留待核对。stdout 与 stderr 分别上限 1 MiB。

## 复验

在该隔离目录执行以下命令。每项编号对应同目录的 .log 及 .exit。

- TMPDIR="$PWD/.proof" node --test tests/native.test.ts
  - 01、02 初始模块缺失和未连接的行为红例均为 1。03、04 揭示测试夹具需显式 .cjs 和 macOS 自动添加编码变量，05 主路径为 0。
  - 06 身份、08 失败信封、11 中断写入、17 Node 特殊继承覆盖率路径的行为红例为 1。07、09、12、18 回归为 0。14 涵盖启动失败和执行中替换，退出 0。
- TMPDIR="$PWD/.proof" node --test .proof/deadline.mjs
  - 10 无期限限制时，超过 65 秒的返回被接纳，退出 1。15 复跑真实等待，日志可查各自时间与临时目录清理结果。
- node node_modules/typescript/bin/tsc --noEmit
  - 13 和 19 在隔离导出的工程不生成文件，均为 0。

方法采用 TDD 逐项运行进程协议测试，依据 codebase-design 将传输与业务结构校验分开。通过 diagnosing-bugs 的最小复现实测子进程提前退出引起的 EPIPE 和 Node 特殊环境变量继承，修复后均复跑。首次断言仅涉及合成值，没有保存任何真实凭据或私有正文。

最终交付文件 SHA-256 见 sha256.txt，已执行 shasum -a 256 -c .proof/sha256.txt 验证。20 为同版 TMPDIR="$PWD/.proof" node --test .proof/deadline.mjs tests/native.test.ts 合跑，退出 0，6/6。16,306 ms 正常接收，60,009 ms 超时拒绝，两个临时 HOME 已删除。复查 .proof 下无残余目录，所有测试进程已结束。交回 Dev 后停写。
