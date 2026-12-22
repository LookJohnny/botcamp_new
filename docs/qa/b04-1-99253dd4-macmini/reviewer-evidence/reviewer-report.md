# BotCamp B04.1 独立初验复核报告

## 1. 复核元信息与运行边界

| 项目 | 值 |
| --- | --- |
| 复核对象 | BotCamp B04.1（下载、个人定稿与继续缩短）独立初验复核 |
| 冻结提交 | `99253dd46f845ede318ad71ec2e33a19adbd8ec7` |
| 隔离代码副本 | `../../b04-1-99253dd4-macmini/repo-reviewer` |
| 复核脚本与证据目录 | `../../b04-1-99253dd4-macmini/reviewer-evidence` |
| 实际运行模型与推理档 | Gemini Neon（配置 `model=gemini-4-neon`，`effort=xhigh`） |
| 运行环境 | macOS (Mac mini)，Node.js `v24.23.0`，pnpm `10.34.9`，SQLite3，Google Chrome (Playwright) |
| 复核时间（UTC） | `2026-12-21T16:44:10.119Z` 至 `2026-12-21T16:44:27.941Z`（最终洁净全量复跑） |
| 总体结论 | **PASS（5/5 独立复核套件、24/24 用例全部通过，未发现产品缺陷）** |

### 边界合规确认
- **未修改任何产品代码**：仅在隔离副本 `repo-reviewer` 内执行只读代码审查与 `pnpm build` 构建前端静态产物 `dist/`，未改动任何 `src/`、`packages/`、`web/` 或 `tests/` 文件；全程未访问源仓库 `../../../..`。
- **无递归派工**：未调用 `swarm`、`invoke_subagent`、`run_workflow` 或 `orca orchestration worker-start`。
- **无外发、无真实数据、无压测**：全部测试均使用全新构造的合成稿件与隔离临时 SQLite 站点，仅监听 `127.0.0.1` 临时端口（`44911`–`44919`）；未访问生产环境、私人站点或外部模型服务，未执行大规模并发压测。

---

## 2. 原始执行命令与退出码

### 2.1 隔离副本构建（前置）
```sh
source $BOTCAMP_ENV && cd ../../b04-1-99253dd4-macmini/repo-reviewer && pnpm build
```
- **退出码**：`0`（`tsc --noEmit` 与 `vite build` 均通过，耗时 `554ms`）

### 2.2 独立复核全量洁净执行
```sh
source $BOTCAMP_ENV && node ../../b04-1-99253dd4-macmini/reviewer-evidence/scripts/run-all.mjs
```
- **总退出码**：`0`（总耗时约 `18s`）

| 套件 | 原始执行命令 | 退出码 | 耗时 | 用例结果 |
| --- | --- | --- | --- | --- |
| 01 下载字节与安全边界 | `node ../../b04-1-99253dd4-macmini/reviewer-evidence/scripts/01-download-security.mjs` | `0` | `3578ms` | `5 / 5 PASS` |
| 02 跨账号与精确授权三入口 | `node ../../b04-1-99253dd4-macmini/reviewer-evidence/scripts/02-auth-tri-entry.mjs` | `0` | `11300ms` | `7 / 7 PASS` |
| 03 撤权/重放/歧义与双进程竞写 | `node ../../b04-1-99253dd4-macmini/reviewer-evidence/scripts/03-replay-race-ambiguity.mjs` | `0` | `2134ms` | `6 / 6 PASS` |
| 04 S15-R01 零外部副作用审计 | `node ../../b04-1-99253dd4-macmini/reviewer-evidence/scripts/04-s15-r01-audit.mjs` | `0` | `432ms` | `3 / 3 PASS` |
| 05 补充对抗边界核查 | `node ../../b04-1-99253dd4-macmini/reviewer-evidence/scripts/05-adversarial-edge.mjs` | `0` | `318ms` | `3 / 3 PASS` |

---

## 3. 逐项复核覆盖与结果明细

### 3.1 下载字节与安全边界（F48-A1 至 A3）— `01-download-security.mjs`

| 用例 ID | 复核内容 | 结果 | 关键实测证据 |
| --- | --- | --- | --- |
| `F48-1.1` | 构造全新合成稿件（表情/代理对 `🏕️🌌🚀🌄`、ZWJ `👨‍👩‍👧‍👦👩‍🚀🏳️‍🌈`、连续空行 `\n\n`、末尾双换行 `\n\n`、同名同版号异文冲突对 `同名同版异文样本`、特殊路径字符标题 `测试/稿件:A*B?"<>\|`、以及 `task.note` 与 `files.note` 哨兵附注） | **PASS** | 独立计算 V3 期望长度 `262` UTF-8 字节，SHA-256 `326212f36a4d6c6a1c1b3329809fe01b20b4bfa3b7a08542d397b5cf1332d02c` |
| `F48-1.2` | 未定稿（V1/V2/V3）与已定稿（V3）均支持下载；逐字节 UTF-8 与独立 SHA-256 一致；文件名区分任务/版本/异文；响应体洁净（仅含 `version/ok/status/filename/body`，无附注/内部 ID/令牌）；安全响应头校验 | **PASS** | `星河露营Vlog口播-V1-75a7b09f.txt`（98B）、`V2-8d0d50b2.txt`（216B）、`V3-326212f3.txt`（262B）逐字节一致；同名同版异文生成 `同名同版异文样本-V3-dd6249e5.txt` 与 `同名同版异文样本-V3-daa6dde5.txt` 互不冲突；特殊字符标题安全清理为 `测试_稿件_A_B_____-V1-a32a7b98.txt`；`task.note` 与 `files.note` 哨兵零泄露；响应头包含 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`Content-Security-Policy` |
| `F48-1.3` | 连续 3 次重复下载 + 两次原生 TCP 异常中断（半包请求 RST 与首包响应到达 `707` 字节时立即 RST）后重试下载 | **PASS** | 重试下载 HTTP 200 且 SHA-256 仍为 `326212f3...`；SQLite 全表行数增量 `{}`（零新增版本、定稿与进度不变） |
| `F48-1.4` | 退出登录（`session.logout`）、切换账号（甲/乙根令牌与乙临时会话）、撤销下载授权（`grant.revoke`）后复发原下载请求 | **PASS** | 登出复发返回 `401 unauthenticated`（仍带 `no-store`/`nosniff`）；乙根令牌与乙会话均返回 `403 forbidden`；撤权复发返回 `403 forbidden`；所有拒绝响应零正文泄露 |
| `F48-1.5` | 模拟旧下载请求迟到：服务端延迟请求体（头已发送，等待登出/撤权后再发体）+ 真实 Chrome 浏览器 Playwright 拦截延迟 HTTP 响应（登出并切乙账号后放行旧响应、V3 切 V2 后放行 V3 旧响应） | **PASS** | 服务端迟到请求按当前权限拒绝（登出 `401 unauthenticated`、撤权 `403 forbidden`）；浏览器在登出切乙与切版本期间放行迟到 200 响应均触发 `0` 次文件保存；正常激活态点击下载验证落盘文件名为 `星河露营Vlog口播-V2-8d0d50b2.txt` 且 UTF-8 字节一致 |

### 3.2 跨账号与精确授权边界（HTTP + 真实 CLI `node src/cli.ts` + 真实 stdio MCP `node src/mcp.ts`）— `02-auth-tri-entry.mjs`

| 用例 ID | 复核内容 | 结果 | 关键实测证据 |
| --- | --- | --- | --- |
| `AUTH-2.1` | 真实 stdio MCP `tools/list` 核查 + 三入口基础身份校验与 5 个全新合成任务初始化 | **PASS** | MCP 暴露全部 `20` 个契约工具；CLI 退出码（0/1）与 MCP `structuredContent`/`isError` 与 HTTP 完全一致 |
| `AUTH-2.2` | 本人甲/乙跨账号隔离覆盖 `task.read`、`task.download`、`task.finalize`、`task.shorten`、`grant.issue`（4类）、`grant.revoke`、`grant.decide`（approve/deny）、`assistant.switch` 及 `task.list`/`none` 助手 | **PASS** | 三入口共 `36` 项跨账号越权组合全部返回 `forbidden`，`task.list` 零串号 |
| `AUTH-2.3` | 只读助手（`reader`）仅持 `read` 权限：三入口验证 `task.read` 可读且不暴露本人 `receiptId`，不得执行 `task.download` / `task.finalize` / `task.shorten`（携带或不携带 `read` grantId 均拒） | **PASS** | 三入口 `task.read` 顶层与 `history[]` 均无 `receiptId` 且原文串不含本人 `receiptId`；三类写/下载动作与管理动作全部 `forbidden` |
| `AUTH-2.4` | `download` / `finalize` / `shorten` 精确授权字段绑定：逐一篡改 `taskId`/`versionId`/`fileId`/`instruction`（含同义异字如 `第3版定稿`/`缩短一下`）/`expectedGeneration`/`requestKey`，三入口交叉验证 | **PASS** | `download` 12 次、`finalize` 15 次、`shorten` 12 次单字段篡改全部 `forbidden` 且数据库零写入；原参数分别经 HTTP/CLI/MCP 正常完成 |
| `AUTH-2.5` | 旧/其他类型授权（`read`、`submit`、`append`、`revise`）以及交付授权内部交叉复用（`download`/`finalize`/`shorten` 互用）验证不扩权 | **PASS** | 三入口共 `54` 项跨类型授权扩权尝试全部 `forbidden` |
| `AUTH-2.6` | 待批授权（`pending: true`）全流程覆盖 `download`、`finalize`、`shorten`：原参数返回 `pending`+`grantId`、篡改参数返回 `forbidden`、助手自批被拒、本人拒绝后永久失效（不可复批）、另建待批由本人批准后方可执行 | **PASS** | 三类动作均完成拒绝永久失效与另建批准执行（分别经 HTTP/CLI/MCP 验收），待批查询阶段零写入 |
| `AUTH-2.7` | 撤权（`grant.revoke`）、过期边界（非法 TTL 拦截 + 真实服务 1.2s 短时效过期 + 独立可控时钟精确毫秒边界 `now === expiresAt` 拒绝 / `expiresAt - 1` 放行）、注销临时会话（`session.open`->`session.logout`）、更换主助手（`assistant.switch` 换 `reader` 再换回 `writer`） | **PASS** | 旧的 `download`/`finalize`/`shorten`/`revise` 授权在撤权、过期、换主助手后全部三入口 `forbidden`，换回 `writer`（epoch 2）绝不复活；注销会话三入口全 `unauthenticated` |

### 3.3 撤权、旧键重放、歧义与双进程并发竞写（S15-A3、F49-A2 至 A3）— `03-replay-race-ambiguity.mjs`

| 用例 ID | 复核内容 | 结果 | 关键实测证据 |
| --- | --- | --- | --- |
| `RRA-3.1` | 同键同输入跨三入口（HTTP -> CLI -> stdio MCP）重放 `task.finalize` 与 `task.shorten`（涵盖本人直调与受托 `writer`） | **PASS** | 三入口返回完全一致的 `receiptId`/`versionId`/`number`，CLI 与 MCP 重放后 SQLite 全表零增量 |
| `RRA-3.2` | 同键换目标/换版本/换指令/换期望代际/换动作（`finalize`↔`shorten`/`note`/`append`/`submit`） | **PASS** | `13` 组跨入口冲突测试全部返回 `conflict`，数据库零写入 |
| `RRA-3.3` | 旧键重放不覆盖后续定稿：V3(gen1) -> 改标 V2(gen2) -> 跨三入口重放 V3 原键（`expectedGeneration: 0`） | **PASS** | 三入口重放均返回原 gen1 回执与 V3，`task.read` 确认 `personalFinal` 始终保持 `{ number: 2, generation: 2 }`，零增量写入 |
| `RRA-3.4` | 撤权（`grant.revoke`）、换助手（`assistant.switch`）及注销临时会话（`session.logout`）后复用已成功写入的 `requestKey` 重放 `finalize` / `shorten` | **PASS** | 三入口全部拒绝（撤权/换助手 `forbidden`，登出 `unauthenticated`），响应原文严格不含历史 `receiptId` 或 `versionId` |
| `RRA-3.5` | 双进程并发竞写（两独立 `src/server.ts` 进程分别监听 `127.0.0.1:PORT` 与 `127.0.0.1:PORT` 共享同一隔离 SQLite 目录，使用先发头后同步发体的原生 TCP 突发） | **PASS** | ① 同键定稿与同键缩短双进程返回完全一致回执，各仅落库 1 笔；② 同键异目标严格 1 胜 1 `conflict`；③ 异键同任务争定稿（V3 vs V2，`expectedGeneration: 0`）严格 1 胜（gen1）1 `conflict`；④ 定稿 V3 与缩短 V3->V4 并发交错双双成功，双进程重读均显示最新 V4（底稿 V3）、个人定稿 V3（gen1）；`integrity_check=ok`、`foreign_key_check=[]` |
| `RRA-3.6` | 定稿指令边界：问句（4种）、否定（4种）、引述/嵌套/条件（4种）、不存在版本（`第九版定稿` 2种）、指令与 `versionId` 错配（2种），以及已有 V5 时明确选 V3 | **PASS** | 前 5 类共 `16` 个用例全部拒绝（`clarify`/`reselect`）且零写库；已有 V5 选 V3 准确标定 `personalFinal={ number: 3, generation: 1 }` 且最新仍为 V5、零增版 |

### 3.4 S15-R01 零外部副作用独立核查 — `04-s15-r01-audit.mjs`

| 用例 ID | 复核内容 | 结果 | 关键实测证据 |
| --- | --- | --- | --- |
| `S15-4.1` | 完整闭环：`下载未定稿 V3 -> 标个人定稿 V3 -> 原键重试 -> 缩短生成 V4 -> SIGTERM 停服 -> 冷重启（新 PID） -> 重读与复下 V3/V4`；同时用 `lsof` 核查运行期端口 | **PASS** | `lsof` 仅见 `127.0.0.1:PORT (LISTEN)` 及本机回环入站连接；冷重启（PID `6521` -> `6541`）后 V3 与 V4 SHA-256（`ad942965...` / `f5a38376...`）与独立期望逐字节一致，`personalFinal` 保持 V3(gen1) |
| `S15-4.2` | 独立只读 SQLite 核查（`DatabaseSync(..., { readOnly: true })` + `sqlite3 -readonly` 双重校验） | **PASS** | `user_version=5`，`PRAGMA integrity_check=ok`，`PRAGMA foreign_key_check` 0 异常；全库仅含 15 张既定业务表（`approvals, assistants, draft_actions, files, grants, identities, messages, progress, receipts, revision_jobs, revisions, sessions, site, tasks, versions`），**不存在任何空商务/签批/客户确认/交易/付款/结算/对外发布表**；精确行数增量：`versions +1`、`files +1`、`progress +1`、`messages +4`（仅 `finalize`/`shorten`/`reply`）、`draft_actions +2`（gen=1 指向 V3，gen=null 指向 V4）、`receipts +2`（`finalize` version=null，`shorten` version=V4），其余表增量全为 `0` |
| `S15-4.3` | 通过独立 `--import net-observer.mjs` 观测两轮服务进程出站网络调用 | **PASS** | 两轮进程（PID `6521`、`6541`）观测钩子均激活；仅捕获各 1 次 `server.listen('127.0.0.1')` 本地回环绑定查找 `dns.lookup('127.0.0.1')`，**出站 TCP/HTTP/HTTPS/fetch/外部 DNS/UDP 事件全部为 `0`** |

### 3.5 补充对抗边界核查 — `05-adversarial-edge.mjs`

| 用例 ID | 复核内容 | 结果 | 关键实测证据 |
| --- | --- | --- | --- |
| `EDGE-5.1` | 缩短边界：旧版缩短（`stale`）、歧义/否定缩短（`clarify`）、含 ZWJ 与末尾换行保留、删至仅剩标题行拦截（`clarify`） | **PASS** | 全部按契约拒绝或保留末尾换行，零异常写入 |
| `EDGE-5.2` | 下载 `versionId`/`fileId` 错配（`reselect`）、伪造 `Host`/`Origin` 头拦截（`403`）、代际落后后的受托定稿拒写（`forbidden`） | **PASS** | 伪造头拦截且零正文泄露；本人先定稿 V1 后，旧 `expectedGeneration: 0` 受托定稿被 `forbidden` 拦截，不覆盖本人定稿 |
| `EDGE-5.3` | `BC_FINAL_READONLY=1` 停写定稿应急开关 | **PASS** | 新定稿被 `403 forbidden` 阻断；已提交旧定稿原键重放、下载与缩短均正常保留 |

---

## 4. 缺陷与首次运行异常透明记录

### 4.1 产品缺陷
- **发现产品缺陷数量：0**（在本次覆盖的全部 24 项独立复核与对抗边界用例中，冻结提交 `99253dd46f845ede318ad71ec2e33a19adbd8ec7` 均符合契约与安全边界预期）。

### 4.2 首次运行复核脚本侧异常记录（已保留原貌，均非产品问题）
1. **`01-download-security.mjs` (`F48-1.5`) 首次运行失败（已定位为测试辅助代码问题）**：
   - 首次失败现象：① 自写原生 TCP 辅助函数 `scripts/lib.mjs` 未对 HTTP/1.1 `Transfer-Encoding: chunked` 响应做字节级分块解码，导致解析服务端正确返回的 `401` 响应体为 `null`；② 动态 `import('playwright')` 因 CJS 封装未取出 `chromium`；③ Playwright 登录后的 `openTaskA()` 在首屏 `task.list` 尚未渲染完成时立即调用 `isVisible()`，跳过了分页展开按钮「查看全部任务」。
   - 最小复现与归因：均位于复核员自写脚本（`reviewer-evidence/scripts/lib.mjs` 与 `01-download-security.mjs`），服务端与前端行为完全正确。
   - 修正方式：仅修正 `reviewer-evidence/scripts/` 内分块解码、CJS 加载与首屏等待逻辑；**未触碰任何产品代码**；随后全量洁净复跑通过。
2. **`04-s15-r01-audit.mjs` (`S15-4.1`、`S15-4.3`) 首次运行失败（已定位为观测断言过严）**：
   - 首次失败现象：① `S15-4.1` 的 `lsof` 断言误将测试脚本自身健康检查留下的回环入站连接 `127.0.0.1:PORT->127.0.0.1:<ephemeral> (ESTABLISHED)` 判定为非 `LISTEN` 异常；② `S15-4.3` 的出站网络钩子如实捕获到 Node `net.Server.listen(port, '127.0.0.1')` 启动时每进程 1 次的 `dns.lookup('127.0.0.1')`。
   - 归因与修正：两者均为纯本机回环行为（零外部地址、零出站连接），顺带证明了 `lsof` 与 `net-observer.mjs` 观测链真实生效。在脚本中将 `127.0.0.1` 回环入站连接与每启动 1 次的 `127.0.0.1` 绑定查找单独归类记录，同时严格断言非回环/出站事件为 `0` 后通过。

---

## 5. 零残留进程确认与脱敏确认

1. **零残留进程确认**：
   - `lsof -nP -iTCP:44910-44919 -sTCP:LISTEN` 输出为空（`0` 个监听端口）。
   - `ps -axo pid,ppid,command | grep -E 'repo-reviewer/src|reviewer-evidence/tmp-sites' | grep -v grep` 输出为空（`0` 个残留子进程）。
   - 所有 MCP stdio 客户端、Playwright Chrome 浏览器及回环 HTTP 服务进程均在退出前 cleanly 关闭。
2. **临时敏感文件清理与脱敏确认**：
   - 全部临时 SQLite 站点目录（`reviewer-evidence/tmp-sites/`，含全部 `*.token` 与临时库文件）及临时原始观测日志均已删除；`find reviewer-evidence -name '*.token' -o -name '*.sqlite*'` 返回为空。
   - `run-all.mjs` 对执行期间生成的所有开发登录码与临时会话令牌执行了全量明文扫描，并额外校验无 `Bearer <64-hex>` 模式残留，`secretScanPassed: true`；本报告与 `reviewer-summary.json` 不含任何明文令牌或开发登录码。

---

## 6. 交付产物清单

- 独立复核脚本目录：`../../b04-1-99253dd4-macmini/reviewer-evidence/scripts/`
  - `lib.mjs`、`net-observer.mjs`、`01-download-security.mjs`、`02-auth-tri-entry.mjs`、`03-replay-race-ambiguity.mjs`、`04-s15-r01-audit.mjs`、`05-adversarial-edge.mjs`、`run-all.mjs`
- 结构化脱敏汇总：`../../b04-1-99253dd4-macmini/reviewer-evidence/reviewer-summary.json`
- 完整独立复核报告：`../../b04-1-99253dd4-macmini/reviewer-evidence/reviewer-report.md`
