# B04.3 独立初验 · 复核任务 #2 报告（三端等价、细粒度双侧授权、双进程争用与故障恢复）

## 1. 复核元数据与裁决结论

| 项目 | 实测记录 |
|---|---|
| 复核角色 | 独立复核员 #2（托管成员，`task-redacted` / `ctx-redacted`） |
| 实际执行模式与人数 | Orca 托管单成员（未使用原生 Swarm，未再派子任务，并行子成员数 0，本成员人数 1） |
| 生效模型与推理档 | `gemini-4-neon` / `xhigh` |
| 受测冻结提交 | `2a256e1760c9abe80fab19e6372631c710c1886b` |
| 父提交 / 树 / B04.2 基线 | `b295e7f2bd1062c0ea70a55df5b40713c59bdd61` / `d79598b09ba47fb837ac03d6b917d3feeb277304` / `ed2c703e0c77c6e55f036d225349065657870b11` |
| 专属隔离副本 | `../../b04-3-2a256e17-macmini/repo-rev2`（全程只读，零修改） |
| 专属证据目录 | `../../b04-3-2a256e17-macmini/rev2-evidence` |
| 运行环境 | macOS arm64，Node `v24.23.0`，npm `11.21.3`，SQLite 个人版 WAL，仅 `127.0.0.1:0` 随机回环端口 |
| **任务 #2 独立裁决** | **FAIL（不通过初验，存在 1 项阻塞级授权缺陷 D1；另记录 1 项低危措辞观察 O1）** |

### 裁决摘要
- **阻塞级缺陷 D1（S17-A2 双侧授权优先级缺陷，高危）**：在 `src/review.ts:85-93`（`access()`）及 `src/review.ts:149-156`（`readReview()`）中，代码在遇到第一个 `pending` 委托时立即短路返回 `HTTP 200 { version: 1, ok: true, status: "pending", grantId }`（CLI 退出码 `0`，stdio MCP `isError: false`），**跳过后续必选委托校验**。当请求同时包含「一项待批（`pending: true`）+ 另一项已撤销 / 缺失 / 伪造 / 资料已移出」时，三端均错误返回 `pending` 而非 `403 forbidden`（Suite 1 混合矩阵 9/12 失败，独立最小复现 `repro-pending-forbidden.mjs` 11/11 稳定复现；反序组合却返回 `403`，权限结果依赖内部检查顺序，且与同仓 B04.2 `src/continuation.ts:113-126` 既定多委托先行拦截 `forbidden` 的安全约定相违背）。虽然该缺陷未泄露结论文本、未产生业务写入，但直接违背「一项待批 + 另一项无权/已撤销必须先返 `forbidden`」验收条件。
- **低危观察 O1（F52-A2 问句正则边界，非阻塞）**：`src/review.ts:111` 指示词剥离正则缺少 `项功能`，导致自然问句「这项功能上线了吗？」残余 `功能上线了吗` 而保守返回 `outcome: "unverified"`（`A1.2b`），而「这个功能上线了吗？」可正常命中 `contradicted`（`A1.2`）。因其安全降级为未核实、不编造肯定结论，定级为低危建议项。
- **其余全部实测项 100% 通过**：
  - Suite 1（三端等价与细粒度授权矩阵，全新合成固件发布数据）：98/108 通过（全部 10 项失败中 9 项为 D1、1 项为 O1 专项探针；首轮原始运行保留在 `logs/suite1-run1-raw.log`）。
  - Suite 2（先问后改独立幂等、跨操作 409 冲突、双进程同步栅栏争用）：**14/14 全部通过**。
  - Suite 3（3 点故障注入 + 重启前独立只读连接核账 + 冷重启三端恢复）：**9/9 全部通过**。
  - 出站网络观测器（`scripts/net-observer.mjs`）：累计观测 **398 次网络/解析事件**（381 次 TCP + 17 次 DNS），唯一目标主机 `127.0.0.1`，**0 次非回环外发连接**。

---

## 2. 必读依据核实与实际采用技能

开测前已逐一核实可读：
1. `../../../handoffs/BotCamp-施工与技能约定.md`
2. `../../../handoffs/QA-交验执行约定.md`
3. `$HOME/.agents/skills/code-review/SKILL.md`
4. `$HOME/.agents/skills/diagnosing-bugs/SKILL.md`
5. `../../../../team/当前任务.md`、`F52.md`、`S17-只复核，不改稿.md`、`验收记录.csv`，以及 `repo-rev2` 下 `src/review.ts`、`packages/contracts/review.ts`、`packages/contracts/index.ts`、`src/service.ts`、`src/mcp.ts`、`src/cli.ts`、`src/continuation.ts`、`src/history.ts`、`src/delivery.ts`、`src/revision.ts`、`src/schema.ts`、`src/storage.ts`、`src/api.ts`、`src/server.ts`、`src/site.ts`、`src/client.ts`。

实际采用技能及产出证据：
- **`code-review`**：对 `ed2c703e..2a256e17` 在本任务范围的改动执行严格分离的双轴审查（Standards 规范与代码异味轴 vs Spec 原始需求轴），先发现 `src/review.ts` 的 `pending` 短路风险与 `src/continuation.ts` 的不一致，见第 6 节。
- **`diagnosing-bugs`**：针对动态实测命中的 D1 缺陷执行 Phase 1–3，构建 3 秒内稳定复现的独立红例脚本 `scripts/repro-pending-forbidden.mjs`（11/11 用例三端稳定复现），最小化复现路径并定位到 `src/review.ts:85-93` 与 `src/review.ts:149-156` 根因（依据 QA 边界不改产品源码，Phase 5 修复交由 Dev 退修）。

---

## 3. 独立实测矩阵与命令退出码

全部脚本均使用全新合成业务文本（「固件发布简报」「硬件测试报告」「故障恢复测验稿」，未复用 Dev 夹具），经 `source $BOTCAMP_ENV` 与 `--import=.../net-observer.mjs` 启动，连接真实 `src/setup.ts`、`src/server.ts`、`src/cli.ts` 及真实 stdio MCP（`src/mcp.ts` + `@modelcontextprotocol/sdk` `StdioClientTransport`）。

| 测试套件 | 脚本路径 | 日志与结构化结果 | 退出码 | 通过 / 失败 / 总计 |
|---|---|---|---|---|
| Suite 1（首轮原始留痕） | `scripts/suite1-tri-auth-matrix.mjs` | `logs/suite1-run1-raw.log`, `logs/suite1-run1-raw-results.json` | `1` | 96 / 11 / 107（含 `A1.6` 助手备注同文夹具误判，已留原件并修正复跑） |
| Suite 1（修正夹具后复跑） | `scripts/suite1-tri-auth-matrix.mjs` | `logs/suite1.log`, `logs/suite1-results.json` | `1` | 98 / 10 / 108（9 项为 D1，1 项为 O1 `A1.2b`） |
| Suite 2（先问后改与双进程争用） | `scripts/suite2-idempotency-races.mjs` | `logs/suite2.log`, `logs/suite2-results.json` | `0` | **14 / 0 / 14** |
| Suite 3（3 点故障注入与冷恢复） | `scripts/suite3-fault-recovery.mjs` | `logs/suite3.log`, `logs/suite3-results.json` | `0` | **9 / 0 / 9** |
| 缺陷 D1 独立最小复现 | `scripts/repro-pending-forbidden.mjs` | `logs/repro-pending-forbidden.log`, `logs/repro-pending-forbidden.json` | `1` | **11/11 稳定复现 D1**（`triEqual=true`） |

### 3.1 Suite 1：HTTP / CLI / stdio MCP 三端等价与细粒度双侧授权（S17-A2）
- **A0 MCP 工具暴露**：`tools/list` 精确暴露全部 25 个操作（含 `task.review`、`review.list`、`review.read`），所有 schema 均合法且为 `type: "object"`；未知工具返回 `{ version: 1, ok: false, error: "invalid" }` 且 `isError: true`（PASS）。
- **A1 三端正向等价与零泄露**：
  - 本人选句复核（V3 第二处重复句+表情，HTTP 创建 -> CLI/MCP 重放 `replayed: false -> true`，`supported`）、整稿复核（CLI 创建 -> MCP/HTTP 重放，`contradicted`）、仅功能说明问上线（MCP 创建 -> HTTP/CLI 重放，`unverified`）、8 条资料上限边界（`conflict`）全部三端严格字节等价（PASS）。
  - `task.read`（本人与持 `read` 委托的 `reader`）绝不返回 `review`/`review_reply` 消息、复核结论或本人私有笔记（`ownerNotes=0`）；`chat.list` 仅索引 `reviewId` 与占位文案，不携带原问题、原结论或私有资料；助手调 `chat.list`/`review.list` 及仅持 `review_*` 调 `task.read` 均三端返回 `403 forbidden`（PASS）。
- **A2 结构与参数边界（零写入、零泄露）**：缺 `draftGrantId`、缺 `grantId`（助手及本人带多余 `draftGrantId`）、`sourceGrantIds` 少 1 条 / 多 1 条 / 顺序颠倒、重复 `materialIds`（本人及 `grant.issue`）、助手所写笔记不可引用、以及 `review.read` 同类缺漏与错序全部三端返回 `403 forbidden`；9 条资料（>8）三端返回 `400 invalid`（PASS）。
- **A3 待批矩阵（`pending: true`）**：
  - 单项待批（`review_draft` / `review` / `review_source` / `review_history`）三端返回 `200 pending` 且零写入、零泄露（`A3.1–A3.4` PASS）。
  - 助手自批与乙账号跨号审批均三端 `403 forbidden`（`A3.6–A3.7` PASS）；本人拒批后永久失效不可重批且使用被拒（`A3.8–A3.10` PASS）；本人批准后四类委托在三端立即生效（`A3.11–A3.12` PASS）。
  - **【FAIL — 缺陷 D1】混合「待批 + 无权/已撤销」12 组交叉矩阵中 9 组失败**（`A3.5a, b, d, e, g, h, i, k, l` 全部返回 `200 pending` 而非 `403 forbidden`，详见第 4 节）。
- **A4 旧权不扩权与新权隔离**：对 `read`、`download`、`finalize`、`shorten`、`revise`、`append`、`continue`、`compare` 8 类旧委托分别顶替 `task.review` 与 `review.read` 的 `grantId`/`draftGrantId`/`sourceGrantIds[0]` 共 48 组三端交叉测试全部 `403 forbidden`；`review` 动作权与 `review_history` 历史权严格不可互代（`A4.1–A4.3` PASS）。
- **A5 细粒度撤权与失权优先于重放**：
  - 单独撤 `review` 动作权：阻断原键重放（`403 forbidden`），同时保留有效 `review_history + review_draft + review_source` 的 `review.read` 正常可读（`A5.1–A5.2` PASS）。
  - 单独撤 `review_history`：阻断 `review.read`（`A5.3` PASS）。
  - 单独撤 `review_draft` 或任一条 `review_source`：同时阻断 `task.review` 原键重放与 `review.read`，零泄露（`A5.4–A5.7` PASS）。
- **A6 真实时钟过期、换助手 ABA、临时会话注销、甲乙隔离与 `reselect`**：
  - 250ms 真实 TTL 过期前可用、等待 350ms 后四类委托及原键重放全部三端 `403 forbidden`（`A6.1–A6.2d` PASS）。
  - 换主助手 ABA（`writer -> reader -> writer`）永久废止旧代次四类委托及待批审批（`A6.3–A6.4c` PASS）。
  - 临时会话 `session.open` 三端可用，`session.logout` 后 `task.review`/`review.read`/`review.list` 三端 `401 unauthenticated`（`A6.5a–A6.5f` PASS）。
  - 甲乙跨账号隔离与跨号引用笔记全部 `403 forbidden` 零泄露（`A6.6a–A6.6e` PASS）。
  - 错任务版本、错 `fileId`、越界（`start<0`、`end>length`）、原文不符、整稿 `bodyDigest` 错配、整稿缺焦点均三端 `422 reselect`，混合改稿问句 `422 clarify`，无权助手带错参数返回 `403 forbidden` 不泄露存在性（`A6.7a–A6.7i` PASS）。
- **A7 材料移出与迁回（`message.move`）**：将所引资料迁往任务 2 后，本人与助手的 `review.read` 和原键重放全部三端 `403 forbidden` 零泄露；迁回原任务后全部恢复正常可查（`A7.1–A7.4d` PASS）。
- **A8 撤权时正在处理与迟到响应**：
  - 慢速分块 HTTP 请求发送一半时并行撤销 `review_source`，服务端返回 `403 forbidden`、零写入、零泄露（`A8.1` PASS）。
  - 事务内二次实查验证：通过 `TEMP TRIGGER AFTER INSERT ON receipts` 在首次 `access()` 通过并完成插入后、二次实查前撤销委托或注销会话，`review()` 二次 `live = access()` 与 `execute()` 二次 `identify()` 均成功拦截并整事务 `ROLLBACK`，返回 `403`/`401`、零落库、零泄露（`A8.2a–A8.2b` PASS）。
  - 双进程并发 15 轮 `review.read` 对撞 `grant.revoke`（`BEGIN IMMEDIATE` 序列化），撤权提交后 0 次迟到泄露（`A8.3` PASS）。
- **A9 独立只读库终审**：WAL 模式、`PRAGMA integrity_check=ok`、`PRAGMA foreign_key_check=[]`、0 孤立消息/复核/回执、版本数精确守恒（`A9.1` PASS）。

### 3.2 Suite 2：先问后改独立幂等与双进程同步栅栏争用（S17-A1、A3）
- **B1 先问后改与跨操作幂等**：
  - 对 V3 第二处重复句发 `task.review`：`versions` 增量为 `0`（V1–V3 原文与文件字节 SHA-256 零变化、`progress` 零变化），精确写入 `reviews +1 / messages +2 / receipts +1 (operation='review', version=NULL)`，`replayed: false -> true`，跨进程 HTTP / CLI / stdio MCP 重放字节一致（`B1.1–B1.2` PASS）。
  - 复用 `task.review` 的 `requestKey` 发起 `task.revise` 三端返回 `409 conflict` 且零写入（`B1.3` PASS）。
  - 独立键发 `task.revise` 生成 V4 后，旧 `review.read` 与原键 `task.review` 重放仍精准指向 V3、原位置与原依据（`B1.4–B1.5` PASS）；反向复用 `task.revise` 键发 `task.review` 三端返回 `409 conflict`（`B1.6` PASS）。
- **B2 双进程同步栅栏争用**（两独立 `src/server.ts` 进程共享同一 WAL 库，由两独立客户端子进程在统一时间栅栏同步释放）：
  - **(a) 同键同参 12 路并发**：全部 12 路返回 `200`，精确 1 次 `replayed: false` + 11 次 `replayed: true`，字节一致，库内精确 `reviews +1 / messages +2 / receipts +1 / versions +0`（`B2.1` PASS）。
  - **(b) 同键异参 4 维对撞**（换选区 / 换问题 / 换 `materialIds` / 换助手授权 `grantId+draftGrantId`）：4 组均严格 **1 胜（`200`）+ 1 冲突（`409 conflict`）**，仅落 1 条复核记录（`B2.2a–B2.2d` PASS）。
  - **(c) `task.review` 与独立 `task.revise` 同步交错（5 轮，含本人 3 轮 + 持委托助手 2 轮）**：每轮均精确落库 `+1` 复核（绑定旧版）与 `+1` 新版，零互相污染（`B2.3` PASS）。
  - 终审独立只读核账 WAL、`integrity_check=ok`、`foreign_key_check=[]`、0 孤立记录（`B3.1` PASS）。

### 3.3 Suite 3：3 点故障注入 + 重启前独立只读核账 + 冷重启三端恢复（S17-A3）

| 故障点 | 故障注入行为 | 重启前独立只读连接核账（Node 24 `readOnly` + 系统 `sqlite3 -readonly`） | 冷重启原键三端重放（HTTP / CLI / stdio MCP） | 结果 |
|---|---|---|---|---|
| **Fault 1**：`BEFORE INSERT ON receipts` 触发 `RAISE(ABORT)` | HTTP `503` / CLI exit `1` / MCP `isError: true`，均返回 `unavailable` | `journal_mode=wal`、`integrity_check=ok`、`foreign_key_check=[]`、`sqlite3 -readonly` 退出码 `0`；增量 `reviews=0 / messages=0 / receipts=0 / versions=0`，0 孤立/半写 | 移触发器冷重启后：HTTP `replayed=false`，CLI `replayed=true`，MCP `replayed=true`，三端核心字节一致；精确 `reviews +1 / messages +2 / receipts +1 (version=NULL) / versions +0` | **PASS**（F1.1–F1.3） |
| **Fault 2**：写回执前 `SIGKILL` 强杀服务进程（`TEMP TRIGGER` 触发自杀） | 服务以 `signal=SIGKILL` 立即终止，客户端收 `UND_ERR_SOCKET` | `journal_mode=wal`、`integrity_check=ok`、`foreign_key_check=[]`、`sqlite3 -readonly` 退出码 `0`；未提交的 `messages`/`reviews` 完整回滚，增量全为 `0`，0 孤立/半写 | 冷重启后：HTTP `replayed=false`，CLI/MCP `replayed=true`，字节一致；精确 `reviews +1 / messages +2 / receipts +1 (version=NULL) / versions +0` | **PASS**（F2.1–F2.3） |
| **Fault 3**：已提交 `200` 但在响应首字节前断开 socket（`bytesWritten=0`） | 客户端收到 0 字节且收 `ECONNRESET` | `journal_mode=wal`、`integrity_check=ok`、`foreign_key_check=[]`、`sqlite3 -readonly` 退出码 `0`；事务已持久落盘（`reviews +1 / messages +2 / receipts +1 (version=NULL) / versions +0`），记下已提交 `reviewId` | 停服冷重启后：首笔 HTTP 重放即返回 `replayed=true` 且 `reviewId` 与重启前落盘完全一致，CLI/MCP 同为 `replayed=true`，无重复落库 | **PASS**（F3.1–F3.3） |

---

## 4. 缺陷诊断（遵循 `diagnosing-bugs`）

### 缺陷 D1（高危 / 阻塞）：一项 `pending` 委托掩盖另一项无权/已撤销/缺失/资料移出，错误返回 `200 pending`

- **复现命令**（退出码 `1`，约 2.5 秒稳定复现 11/11 用例）：
  ```sh
  source $BOTCAMP_ENV
  node ../../b04-3-2a256e17-macmini/rev2-evidence/scripts/repro-pending-forbidden.mjs
  ```
- **实测结果摘要**（完整日志见 `logs/repro-pending-forbidden.log` 与 `logs/repro-pending-forbidden.json`，全部 11 组 HTTP / CLI / stdio MCP 三端行为完全一致 `triEqual=true`）：
  - `R1` (`task.review`): `review_draft=pending` + `review=revoked` → 实测 `HTTP 200 status:"pending"`（预期 `403 forbidden`）
  - `R2` (`task.review`): `review_draft=pending` + `review=伪造 UUID` → 实测 `HTTP 200 status:"pending"`（预期 `403 forbidden`）
  - `R3` (`task.review`): `review=pending` + `review_source[1]=revoked` → 实测 `HTTP 200 status:"pending"`（预期 `403 forbidden`）
  - `R4` (`task.review`): `review_source[0]=pending` + `review_source[1]=revoked` → 实测 `HTTP 200 status:"pending"`（反序 `A3.5f` 却返回 `403 forbidden`）
  - `R5` (`review.read`): `review_history=pending` + **完全省略 `draftGrantId` 与 `sourceGrantIds`** → 实测 `HTTP 200 status:"pending"`（预期 `403 forbidden`）
  - `R6` (`review.read`): `review_history=pending` + `review_draft=revoked` → 实测 `HTTP 200 status:"pending"`（预期 `403 forbidden`）
  - `R7` (`review.read`): `review_history=pending` + `review_source[1]=revoked` → 实测 `HTTP 200 status:"pending"`（预期 `403 forbidden`）
  - `R8` (`review.read`): `review_draft=pending` + `review_source[1]=revoked` → 实测 `HTTP 200 status:"pending"`（预期 `403 forbidden`）
  - `R9` (`review.read`): `review_source[0]=pending` + `review_source[1]=revoked` → 实测 `HTTP 200 status:"pending"`（预期 `403 forbidden`）
  - `R10` (`task.review`) / `R11` (`review.read`): `review_draft=pending` 或 `review_history=pending` + 所引资料 `m2` 已被 `message.move` 移出原任务 → 实测 `HTTP 200 status:"pending"`（预期 `403 forbidden`）
- **根因定位**：
  1. `src/review.ts:85-93`（`access()`）：对 `draftGrantId`、`grantId`、`sourceGrantIds[i]` 依次调用 `authorize()`，只要某一步命中 `'status' in ...`（即 `pending`）就立刻 `return`，不再校验后续任何委托是否 `forbidden`。
  2. `src/review.ts:149-156`（`readReview()`）：在调用 `access()` 前先单独执行 `authorize(db, actor, d, history(d))` 并在 `'status' in permission` 时提前 `return`，导致 `review_history` 待批时连 `draftGrantId` 是否提供、`sourceGrantIds` 长度是否匹配、以及其余委托是否已撤销/过期全部跳过。
  3. 资料移出边界：`sources()` 在 `access()` 返回 `pending` 之后才执行，导致资料移出原任务后若任一委托仍处 `pending` 态，同样返回 `pending` 而非 `forbidden`。
- **修复建议（供 Dev 退修参考）**：参照同仓库 `src/continuation.ts:113-126`（`compare()`）的既定实现，在 `access()` 中完整评估全部委托（`draftGrantId`、`grantId`、所有 `sourceGrantIds[i]`），任何一项 `!ok` 立即返回 `denied`，仅记录首个 `pending` 并在确认全部委托均非 `forbidden`（且 `readReview()` 已完成 `reviews` 定位及结构校验、且所引资料仍在原任务归属内）后才返回 `pending`；同时移除 `readReview()` 行 150 的重复提前 `pending` 返回（保留 `!permission.ok` 拒绝以防无 `review_history` 权限时探测 `reviewId` 存在性）。

### 观察 O1（低危 / 非阻塞）：`src/review.ts:111` 问句剥离正则漏掉「项功能」
- 触发输入：`scope: whole`，`focus: "支持端到端语音转写🎙️"`，`question: "这项功能上线了吗？"`，配对资料 `未上线记录：支持端到端语音转写🎙️`。
- 实际输出：`outcome: "unverified"`（`answer: "未核实。无法确定问题和引用是同一项说法，请只问这句是否属实或是否已上线。"`），原因在于 `src/review.ts:111` 正则 `^(?:这|该|那)(?:一句话|句话|句|一项|项|个功能|功能|...)` 先匹配 `这项`，余下 `功能上线了吗` 未被剥离。
- 对比输入：`"这个功能上线了吗？"` 正常返回 `outcome: "contradicted"`（`A1.2` PASS）。该缺陷保守退回 `unverified`、不编造肯定结论，可在退修 D1 时顺带将 `项功能` 置于 `项` 之前一并补齐。

---

## 5. 与 Dev 冻结交接证据比对

完成全部独立验证后，比对了 Dev 两份交接报告（`B04.3-Dev-冻结交接-b295e7f.md` 与 `B04.3-WAL-Dev-冻结交接-2a256e1.md`）：
- **一致部分**：Dev 报告中的默认 WAL 模式、故障注入回滚与冷重启恢复、双进程同键/异文/复核改稿交错、旧权不扩权、撤权/TTL/ABA/注销/材料移出、以及 0 非回环外发，均被本次独立实测复验成立。
- **分歧与漏测**：Dev 报告称 `S17-A2` 覆盖待批与撤权边界，但未覆盖「多委托中一项待批 + 另一项已撤销/缺失/伪造/移出」的组合校验，遗漏了阻塞缺陷 D1。

---

## 6. 双轴代码审查（遵循 `code-review` 技能，两轴独立不合并）

审阅范围：`git diff ed2c703e0c77c6e55f036d225349065657870b11..2a256e1760c9abe80fab19e6372631c710c1886b` 中与任务 #2 相关的后端与契约文件（`src/review.ts`、`packages/contracts/review.ts`、`packages/contracts/index.ts`、`src/service.ts`、`src/mcp.ts`、`src/history.ts`、`src/api.ts`、`src/schema.ts`、`src/revision.ts`）。

### Standards（规范与代码异味轴）
1. **【Hard — 仓内既有授权一致性偏离】`src/review.ts:85-93, 149-156`**：多委托校验在首个 `pending` 处提前返回，偏离同仓 B04.2 `src/continuation.ts:113-126` 确立的「全侧先判 `!ok` 拒绝，再判 `pending`」多委托实现规范。
2. **【Judgement Call — Duplicated Code】`src/review.ts:150` vs `src/review.ts:88`**：`readReview()` 先行调用一次 `authorize(db, actor, d, history(d))`，随后调用 `access()` 再次对同一 `history(d)` 调 `authorize()`（末尾 `live = access()` 再调第三次），造成重复校验且直接诱发了 `R5–R7` 提前返回 `pending`。
3. **【Judgement Call — Fragile Ordered Regex】`src/review.ts:111`**：演示词剥离正则将短分支 `项` 与 `个功能` 并列而遗漏 `项功能`，产生 `A1.2b` 边缘漏匹配。
4. **【Judgement Call — Transaction Mode Asymmetry】`src/service.ts:240, 255`**：`review.list` 使用 `BEGIN`（延迟读快照）而 `task.review`/`review.read` 使用 `BEGIN IMMEDIATE`，但第 255 行同样对 `review.list` 执行了第二次 `identify()`；在 WAL 读快照内，并发进程的 `session.logout` 对同一 `BEGIN` 快照不可见（仅墙钟过期可见）。因 `review.list` 仅限本人查看索引元数据、不含结论或资料正文，风险较低，但设计存在不对称。

### Spec（原始需求轴）
1. **【High / Blocker — 违反 S17-A2】`src/review.ts:85-93, 149-156`**：违反 S17-A2 双侧细粒度授权与「待批不得掩盖无权/已撤销」要求（见 D1，`A3.5a, b, d, e, g, h, i, k, l` 及 `R1–R11` 全数实证）。
2. **【Low — F52-A2 问句覆盖小缺口】`src/review.ts:111`**：自然问句「这项功能上线了吗？」保守落入 `unverified`（见 O1，`A1.2b`）。
3. **其余 S17-A1 / S17-A2 / S17-A3 需求**：均符合原始需求与验收卡要求（三端契约与行为等价、零版本改动、`receipts.version=NULL`、先问后改独立键、跨操作 409、失权优先于重放、材料移出受限与迁回恢复、双进程争用及 3 点故障零半写冷恢复）。

- **双轴汇总**：Standards 轴 4 项发现（最严重：`src/review.ts` 多委托短路偏离仓内既定模式）；Spec 轴 2 项发现（最严重：D1 违反 S17-A2 阻塞级授权优先级要求）。

---

## 7. 未测范围、出站网络与资源清理证据

- **本任务未测范围（按分工边界不越界执行）**：千并发 60 秒正式分档压测（由常驻 QA 负责）、桌面/窄屏 Chrome GUI 交互、历史旧库升级链全套、PostgreSQL 17 / pgvector、云端多实例、真机触控及真实外部模型/S19 新增审批。
- **0 外发网络观测**：`logs/outbound-net-audit.jsonl` 共记录 `398` 条事件（`tcp.connect: 381`，`dns.lookup: 17`），唯一主机 `["127.0.0.1"]`，`nonLoopbackCount: 0`。
- **临时资源与脱敏清理**：
  - `tmp-sites/` 已彻底清除；`find rev2-evidence -name '*.token' -o -name '*.sqlite*'` 返回 **0 命中**。
  - 进程核查：`ps aux | grep -E 'repo-rev2|rev2-evidence' | grep -v grep` 返回 **0 残留进程**。
  - 脱敏扫描：全目录认证头及令牌环境变量凭据值扫描返回 **0 命中**；`logs/`、`rev2-report.md`、`rev2-summary.json` 凭据字面量扫描返回 **0 命中**。
  - 只读边界核查：`repo-rev2` 与 `../../../..` 零修改，`botcamp_new` 仍位于冻结提交 `2a256e1760c9abe80fab19e6372631c710c1886b`（树 `d79598b09ba47fb837ac03d6b917d3feeb277304`）。
