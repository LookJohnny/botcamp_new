# B04.3 独立核账组早期测试遗留子服务核查与优雅清理记录（脱敏）

- **任务 / 分派**: `task-redacted` / `ctx-redacted`
- **协调者 / 执行者**: `orca_session_id:ref-redacted` / `orca_session_id:ref-redacted`（单人核查与清理，无子代理或并发助手）
- **模型与推理档依据**: 系统派工注入 `Configured model=gemini-4-neon effort=xhigh`（本机终端无运行时后端自省接口，如实引用派工配置）。
- **治理文件核验**: `AGENTS.md` (`5bdd5c00...`)、`team/Dev.md` (`03110618...`)、`team/当前任务.md` (`5c0ab10a...`)、`BotCamp-施工与技能约定.md` (`83a80fb4...`) 均一致未动。
- **操作边界遵循**: 仅针对指定五项本地合成测试进程；未执行 `SIGKILL`/强制终止、未批量扫杀、未删除任何历史目录、未读取任何凭证、未打开数据库、未向服务发请求、未启动新测试、未改产品/审计/主索引/旧证据、未重做 N9 Spec、未触发模型/认证/外发/压测。
- **原始核验日志**: `graceful-stop-verification.log`（SHA-256: `e2ab9396692f4ac6346ca0e8d0b9f26af9f70eb63d0e0ee044a008fe14ce5935`）。

---

## 一、遗留根因与共同归属证据

1. **会话专属临时根匹配**: 本工作会话运行环境的 `TMPDIR` 位于 `<TMPDIR_ROOT>/f5e78bc3/run-*`（UID `501`），与上述五项遗留进程的全部 `cwd` 及已删除临时站点目录完全同源（`run-rG5lvc`、`run-YLqzvc`）。
2. **父子进程树与脱离根因**: 五项 `node src/server.ts` 各自隶属一个 `PPID=1`、`PGID=父PID` 的 `node .../pnpm start` 包装进程（分别在 `verify-n7-7e60c37e/run-n7-verify.mjs` L109 与早期 `network-facts/internal-ref-live-audit.mjs` 中以 `spawn('pnpm', ['start'], { detached: true })` 启动）。此前在早期调试运行中脚本于 `stop()` 之前抛错退出，导致对应临时工作目录虽已被 `finally` 清理删除，但脱离会话的 `pnpm start` -> `node src/server.ts` 进程组仍残留并持有已解除链接的临时测试 SQLite 文件描述符与本机回环监听端口。
3. **无其他使用者验证**: 操作前通过 `lsof -nP -iTCP:<port>` 逐一核实五个本机回环监听端口均为 `0` 个 `ESTABLISHED` 连接，且对应工作目录均已不存在（已清理的旧测试目录）。

---

## 二、逐项归属印证、优雅停止与释放验证（5/5 全部确认归属本组并正常退出）

操作前对每项逐一重新核验 **当前 PID、UID (`501`)、PPID（对应 `pnpm start` 父进程）、启动时间戳 (`lstart`)、完整命令行 (`node src/server.ts`)、当前工作目录 (`cwd`)、监听端口无活跃连接 (`ESTABLISHED=0`)**，六项完全匹配后仅发送单次普通优雅停止信号 `kill -TERM <serverPid>`，并逐一验证子服务退出、父 `pnpm start` 自行回收退出以及原监听端口完全释放。

| 序号 | 目标目录标识 | 服务 PID / 父 `pnpm start` PID (`PPID=1`) | 启动时间 (`lstart`) | 原监听端口 | 自身脚本、日志与运行记录印证 | 处理方式与验证结果 |
|---|---|---|---|---|---|---|
| 1 | `b043-n7-clean-nPAPAh` | `75505` / `75486` | `Tue Dec 22 14:30:47 2026` | `127.0.0.1:PORT` (`ESTABLISHED=0`) | 本会话 `TMPDIR` 根 `f5e78bc3/run-rG5lvc`；自有脚本 `verify-n7-7e60c37e/run-n7-verify.mjs`（L34 `b043-n7-clean-`、L109 `detached:true`、L617 `b043-n7-legj-`，持未链接 `b043-n7-legj-stTnKu/site/site.sqlite*`）；本会话运行记录 step `1587`（`14:30:39`–`14:30:47` 中途抛错退出） | 六项重核精确匹配；单次 `kill -TERM 75505` 后 `0.1s` 优雅退出；父 `75486` 自动退出；`127.0.0.1:PORT` 监听数 `0` |
| 2 | `b043-n7-clean-i78Q5a` | `86455` / `86434` | `Tue Dec 22 14:33:56 2026` | `127.0.0.1:PORT` (`ESTABLISHED=0`) | 本会话 `TMPDIR` 根 `f5e78bc3/run-rG5lvc`；自有脚本 `verify-n7-7e60c37e/run-n7-verify.mjs`（L34 `b043-n7-clean-`、L109 `detached:true`、L873 `b043-r8-`，持未链接 `b043-r8-xRpk2H/site/site.sqlite*`）；本会话运行记录 step `1609`（`14:33:46`–`14:33:56` R8 中途抛错退出） | 六项重核精确匹配；单次 `kill -TERM 86455` 后 `0.1s` 优雅退出；父 `86434` 自动退出；`127.0.0.1:PORT` 监听数 `0` |
| 3 | `b043-ef-live-patched-U9x0kG` | `83734` / `83702` | `Tue Dec 22 13:39:45 2026` | `127.0.0.1:PORT` (`ESTABLISHED=0`) | 本会话 `TMPDIR` 根 `f5e78bc3/run-YLqzvc`；早期自有脚本 `network-facts/internal-ref-live-audit.mjs`（`b043-ef-live-patched-`、`b043-ef-s1-`，持未链接 `b043-ef-s1-ZYDg34/site/site.sqlite*`）；本会话运行记录 step `1298`（`13:39:40`–`13:39:46` Suite 1 `SyntaxError` 中途退出） | 六项重核精确匹配；单次 `kill -TERM 83734` 后 `0.1s` 优雅退出；父 `83702` 自动退出；`127.0.0.1:PORT` 监听数 `0` |
| 4 | `b043-ef-live-patched-nPENFv` | `84343` / `84324` | `Tue Dec 22 13:40:17 2026` | `127.0.0.1:PORT` (`ESTABLISHED=0`) | 本会话 `TMPDIR` 根 `f5e78bc3/run-YLqzvc`；早期自有脚本 `network-facts/internal-ref-live-audit.mjs`（`b043-ef-live-patched-`、`b043-ef-s1-`，持未链接 `b043-ef-s1-jJ6n4W/site/site.sqlite*`）；本会话运行记录 step `1304`（`13:40:13`–`13:40:19` Suite 1 断言失败中途退出） | 六项重核精确匹配；单次 `kill -TERM 84343` 后 `0.1s` 优雅退出；父 `84324` 自动退出；`127.0.0.1:PORT` 监听数 `0` |
| 5 | `b043-ef-live-raw-YrfhCh` | `89356` / `89337` | `Tue Dec 22 13:44:56 2026` | `127.0.0.1:PORT` (`ESTABLISHED=0`) | 本会话 `TMPDIR` 根 `f5e78bc3/run-YLqzvc`；早期自有脚本 `network-facts/internal-ref-live-audit.mjs`（`b043-ef-live-raw-`、`b043-ef-s2-`，持未链接 `b043-ef-s2-kDtQXd/site/site.sqlite*`）；同批次留红日志 `network-facts/red-logs/03-ef742eaf-live-unpatched-audit.log`（`13:44:55`，同在 `run-YLqzvc`）；本会话运行记录 step `1333`（`13:44:48`–`13:44:56` Suite 2 断言失败中途退出） | 六项重核精确匹配；单次 `kill -TERM 89356` 后 `0.1s` 优雅退出；父 `89337` 自动退出；`127.0.0.1:PORT` 监听数 `0` |

- **归属不明 / 状态已变 / 优雅停止无效项**: `0` 项。

---

## 三、清理后核验与停写确认

- **进程与端口核验**: `ps -p 75505,75486,86455,86434,83734,83702,84343,84324,89356,89337` 全部无残留；`ps -axo pid,ppid,command | grep "src/server\.ts"` 返回零残留；`lsof -nP -iTCP:56703,61835,50605,50721,52445` 全部已释放。
- **仓与旧证据完好**: 主仓 `HEAD 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`、42 个暂存文件、治理文件（`AGENTS.md`、`team/Dev.md`、`team/当前任务.md`）及全部旧证据与历史目录均完好未动；本次未改动审计代码、未启动测试。
- **停写状态**: 仅在 `.evidence/B043-audit-3ca4333a/cleanup-orphan-servers-1534/` 新建本脱敏清理记录与校验日志，本角色现已完全停写。
