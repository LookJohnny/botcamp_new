# S05 第二轮独立复核 #3（r2-rev3）验收报告：S05-A2 三端等价（HTTP / CLI / stdio MCP）与权限/职责隔离

- **复核对象**：S05-A2（无界面与授权：HTTP / CLI / stdio MCP 三端等价、跨入口幂等/冲突/防探测、权限矩阵与动态机主、受托代批与旧代次候选阻断、在途逐点核权、四类操作隔离、脱敏零泄密、`service.ts` 同步路由边界）
- **唯一冻结提交**：`1e6cc8016600d233459b68fcaac7034bc1840cad`
  - **父提交**：`62809ee1a0f71cab17e99e49abbfd48982d1f466`
  - **冻结树哈希**：`7b678e19a4bbe0d6145aa00a5f70aa863321f0b5`
- **隔离只读副本**：`../../s05-1e6cc801-r2-macmini/repo-r2-rev3`（运行前与运行后均逐文件校验 `150/150` 文件与冻结树位一致，0 改动）
- **专属证据目录**：`../../s05-1e6cc801-r2-macmini/r2-rev3-evidence`
- **判定基准**：`prep/s05/INDEX.md`（含 `msg-redacted` 附记）、`01-原卡七行与S05-R01判定基准.md`、`02-核心边界与独立账本核对方法.md`
- **执行环境**：Mac mini 本机回环、Node `v24.23.0`、pnpm `10.34.9`、正式 `src/setup.ts` + `src/server.ts` 默认 SQLite WAL（`user_version=10`）、真实 `src/cli.ts`、真实 `src/mcp.ts`（`@modelcontextprotocol/sdk` 1.32.2 `Client` + `StdioClientTransport`）、外层无网无密钥进程替身
- **最终结论**：**PASS（通过）** — 四个复核板块全部通过，**0 阻断缺陷，0 非阻断观察，0 缺证项，资源清理 100% 完成**。

---

## 一、可重跑脚本、命令与退出码

### 证据文件清单
- 共享测试夹具与替身构建器：`../../s05-1e6cc801-r2-macmini/r2-rev3-evidence/helpers.mjs`
- 全量四板块可重跑主脚本：`../../s05-1e6cc801-r2-macmini/r2-rev3-evidence/verify-s05-a2.mjs`
- 最终机器可读证据：`../../s05-1e6cc801-r2-macmini/r2-rev3-evidence/results.json`
- 最终完整执行日志：`../../s05-1e6cc801-r2-macmini/r2-rev3-evidence/run.log`

### 重跑命令与实测结果
```sh
source $BOTCAMP_ENV && \
  node ../../s05-1e6cc801-r2-macmini/r2-rev3-evidence/verify-s05-a2.mjs \
  2>&1 | tee ../../s05-1e6cc801-r2-macmini/r2-rev3-evidence/run.log; \
  exit ${pipestatus[1]}
```

- **最终完整重跑时间**：`2026-12-22T13:33:20.591Z` ~ `2026-12-22T13:34:44.961Z`（总耗时 `84.4s`）
- **命令退出码**：`0`（`OVERALL: PASS (failures=0)`）

| 板块 | 复核内容 | 状态 | 耗时 |
|---|---|---|---:|
| **S1** | 三端同构业务等价与严格契约 | **PASS** | 23,679 ms |
| **S2** | 三端跨入口同键幂等、异载荷冲突与跨主体防探测 | **PASS** | 7,609 ms |
| **S3** | 权限矩阵、动态机主 `BC_DEVICE_OWNER=b`、受托代批/旧代次阻断与在途逐点核权 | **PASS** | 43,856 ms |
| **S4** | 四类操作隔离、脱敏零泄密与 `service.ts` 同步路由边界 | **PASS** | 9,136 ms |

> 说明：首轮调试运行中暴露的 3 处均为 QA 验收脚本自身问题（① `@modelcontextprotocol/sdk` 对 `tools/list` 的 JSON Schema 字段重排导致未排序字符串比对误报；② 测试夹具 `callHttp` 对 `GET /api/v1/health` 误发 `Content-Length: 2` 导致长连接错位；③ 规范化函数遗漏 `originTaskId` 字段），修正后整套脚本在隔离新站点下一次零错误通过，未涉及任何产品源码改动。

---

## 二、逐板块复核结果与三端对照

### 板块 1（S1）：三端同构业务等价与严格契约

#### 1.1 受限 stdio MCP `tools/list` 严格契约
- 真实启动 `node src/mcp.ts` 并通过 `@modelcontextprotocol/sdk` `Client` + `StdioClientTransport` 调用 `tools/list`：
  - 注册工具总数：`30` 个，与 `packages/contracts/index.ts` 中 `Object.keys(input)` 集合 100% 精确一致。
  - 每个工具均含非空中文边界描述，且 `inputSchema` 深度结构与 `{ ...z.toJSONSchema(input[name]), type: 'object' }` 零差异（`schemaMismatchesCount = 0`，严格对象均保留 `additionalProperties: false`）。
  - 关键描述核验：
    - `device.status`：`仅机主读取本机派发、确认和在途状态。不会启动执行或确认设备`
    - `device.control`：`仅机主决定暂停、恢复、取消指定在途工作、解绑或重新绑定。按原键重试，不得代批`
  - 全量调用核实 MCP 响应体 `structuredContent` 与 `JSON.parse(content[0].text)` 完全一致，且 `isError === !outcome.ok`。

#### 1.2 `13` 类（共 19 组）非法输入三端拒收 + 7 项传输层非法拦截
所有 19 组业务非法输入在真实 HTTP / 真实 CLI / 真实 stdio MCP 上均统一返回 `{"version":1,"ok":false,"error":"invalid"}`（HTTP `400` / CLI 退出码 `1` / MCP `isError=true`），期间 SQLite 25 张表写入增量均为 `0`，进程替身启动次数增量为 `0`：

| 类别 | 用例名称 | 操作 | HTTP | CLI exit | MCP isError | 错误码 |
|---:|---|---|---:|---:|---|---|
| 1 | 未知操作名（`device.nonexistent`）+ 原型链键（`constructor`） | 未知/原型 | 400 | 1 | `true` | `invalid` |
| 2 | `device.status` 携带多余字段 `{ unexpected: true }` | `device.status` | 400 | 1 | `true` | `invalid` |
| 3 | `device.control` 缺少必填字段（仅 `{ action: 'pause' }`） | `device.control` | 400 | 1 | `true` | `invalid` |
| 4 | `device.control` 非法动作枚举 `action: 'kill'` | `device.control` | 400 | 1 | `true` | `invalid` |
| 5 | `device.control` 非法 UUID `deviceId: 'not-a-uuid'` | `device.control` | 400 | 1 | `true` | `invalid` |
| 6 | `device.control` 非法代次 `expectedGeneration: 0` 与小数 `1.5` | `device.control` | 400 | 1 | `true` | `invalid` |
| 7 | `device.control` 非法 `requestKey`（含空格感叹号 / 101 字符超长） | `device.control` | 400 | 1 | `true` | `invalid` |
| 8 | `device.control` 严格对象携带多余字段 `force: true` | `device.control` | 400 | 1 | `true` | `invalid` |
| 9 | `device.control` `action: 'cancel'` 缺失 `callId` | `device.control` | 400 | 1 | `true` | `invalid` |
| 10 | `device.control` `action: 'cancel'` 非法 `callId: 'not-a-uuid'` | `device.control` | 400 | 1 | `true` | `invalid` |
| 11 | `device.control` 非取消动作 `action: 'pause'` 违规附带 `callId` | `device.control` | 400 | 1 | `true` | `invalid` |
| 12 | `agent.configure` 非法 `agentId` + `agent.info` 多余字段 | `agent.*` | 400 | 1 | `true` | `invalid` |
| 13 | `grant.issue` 非法权限 `device_control`、`grant.decide` 非法 `candidateDigest`、`task.submit` 含 `\0` | `grant.*` / `task.submit` | 400 | 1 | `true` | `invalid` |

另额外实测传输层非法请求 7 项全部拦截且零写入：HTTP 非法 JSON（`400 invalid`）、错误 `Content-Type: text/plain`（`400 invalid`）、超 64KB 载荷（`400 invalid`）、伪造 `Host`（`403`）、伪造 `Origin`（`403`）、CLI stdin 非法 JSON（`exit 1 invalid`）、CLI 缺操作参数（`exit 1 invalid`）。

#### 1.3 三套全新默认 SQLite WAL 同构站点 50 步业务全等价
搭建 3 套完全独立、由官方 `node src/setup.ts` 初始化的默认 SQLite WAL 站点（`s1-iso-http` / `s1-iso-cli` / `s1-iso-mcp`，各配独立 `src/server.ts` 与独立无网无密钥替身），按完全相同顺序执行 50 步操作，覆盖：
- `device.status`（初始活跃已确认、暂停已确认、在途态、取消后态、解绑未确认态 `confirmedAt=null`、重绑恢复后最终态 `generation=6`）；
- `device.control` 全部 5 类动作：`pause`（`g1→g2 paused`）、`resume`（`g2→g3 active`）、`cancel`（实时在途作业取消 + 重复新键取消返 `stale`）、`unbind`（`g3→g4 unbound` 且 `confirmedAt` 持续为 `null`）、`bind`（`g4→g5 paused`，签发新 `deviceId` 且不自动恢复派发，旧 `deviceId` 恢复返 `stale`，新 `deviceId` `resume` 后 `g5→g6 active`）；
- 全部 7 条派发路径：`task.submit(organize)`、`task.review`、`task.continue(preview+confirm)`、`task.shorten(preview+confirm)`、`task.choose(targets)`、`task.revise(ask)`、`task.revise(rewrite preview+confirm)`；
- 暂停态与解绑态下派发拦截（`paused` / `unbound`，替身启动增量 = 0），同时核验非派发确定性操作（`task.submit(save)`、`task.note`、`task.read`、`task.append`、`task.download`、`task.compare`、`task.finalize`、`task.revise(replace+literal)`、`review.list`、`review.read`、`task.choose` 无 `targets`、`device.status`、`agent.info`）均保持可用且替身调用为 0。

| 核对维度 | HTTP 站点 | CLI 站点 | stdio MCP 站点 | 等价结论 |
|---|---:|---:|---:|---|
| 默认 SQLite WAL + `user_version=10` + `integrity_check=ok` + `foreign_key_check=[]` | 通过 | 通过 | 通过 | **一致** |
| 50 步规范化响应逐一深比较 | 50 / 50 | 50 / 50（与 HTTP 0 差异） | 50 / 50（与 HTTP 0 差异） | **100% 一致** |
| SQLite 全部 25 张表最终行数 | `tasks=5, versions=10, messages=19, receipts=13, files=10, progress=11, draft_actions=3, reviews=1, revision_jobs=1, revisions=2, agent_calls=10, agent_consent=1, local_device=1, device_leases=10, device_events=41, identities=5, site=1`（其余 8 表均为 0） | 与 HTTP 全部 25 张表 0 差异 | 与 HTTP 全部 25 张表 0 差异 | **100% 一致** |
| 无网进程替身启动总次数 | `10` | `10` | `10` | **100% 一致** |
| 替身按操作类型分布 | `organize=4, review=1, continue=1, shorten=1, choose=1, ask=1, rewrite=1` | 完全相同 | 完全相同 | **100% 一致** |
| `authHelper` 意外触发次数 | `0` | `0` | `0` | **零执行** |

---

### 板块 2（S2）：三端跨入口同键幂等、异载荷冲突与跨主体防探测

在共享同一隔离 WAL 站点与同一 `src/server.ts` 的环境下，HTTP / 真实 `src/cli.ts` / 真实 `src/mcp.ts` 互为发起端与重放端：

#### 2.1 跨入口同键同载荷幂等（覆盖全部 5 类控制动作 + 4 类业务写，全 6 方向）
| 场景 | 发起端 | 重放端 | 实测回执 `receiptId` | 字节级一致 | DB 增量 | 替身增量 |
|---|---|---|---|---|---:|---:|
| `device.control` (`pause`) | HTTP | CLI, MCP | `ref-redacted` | 是 | 0 | 0 |
| `device.control` (`pause`) JSON 键重排 | HTTP | CLI, MCP | `ref-redacted` | 是 | 0 | 0 |
| `device.control` (`resume`) | CLI | MCP, HTTP | `ref-redacted` | 是 | 0 | 0 |
| 代次推进至 `g3` 后重放旧 `pause` 键 | HTTP | HTTP, CLI, MCP | 返回原 `g2` 回执，不改当前 `g3 active` | 是 | 0 | 0 |
| `device.control` (`cancel`) | MCP | HTTP, CLI | `ref-redacted` | 是 | 0 | 0 |
| `device.control` (`unbind`) | HTTP | CLI, MCP | `ref-redacted` | 是 | 0 | 0 |
| `device.control` (`bind`) | CLI | MCP, HTTP | `ref-redacted` | 是 | 0 | 0 |
| `task.submit` (`save`) | HTTP | CLI, MCP | `ref-redacted` | 是 | 0 | 0 |
| `task.submit` (`organize`) | CLI | MCP, HTTP | `ref-redacted` | 是 | 0 | 0 |
| `task.note` | MCP | HTTP, CLI | `ref-redacted` | 是 | 0 | 0 |
| `task.revise` (`rewrite` confirm) | MCP | HTTP, CLI, MCP | `ref-redacted`（重放 `replayed=true`） | 是 | 0 | 0 |

#### 2.2 同键异载荷冲突（8 组跨三端）
覆盖同键换动作（`pause→unbind`）、换 `expectedGeneration`、换 `deviceId`、换 `cancel.callId`、换 `save` 正文、`save→organize` 换操作、换 `organize` 正文、换 `note` 正文：
- 三端全部返回 `{"version":1,"ok":false,"error":"conflict"}`（HTTP `409` / CLI `exit 1` / MCP `isError=true`），SQLite 写入增量 = `0`，替身启动增量 = `0`。

#### 2.3 跨主体防探测（4 个非机主主体 × HTTP / CLI / MCP）
`b`、`writer`、`reader`、`none` 分别携机主已存在的真实 `requestKey`（原样载荷与改动载荷）、不存在的随机 `requestKey` 探测 `device.control`，以及探测 `device.status`、`task.read`、`grant.preview`：
- 三端全部统一返回 `{"version":1,"ok":false,"error":"forbidden"}`（HTTP `403` / CLI `exit 1` / MCP `isError=true`），存在键与不存在键响应字节完全不可区分，零回执/代次/正文泄露，SQLite 写入增量 = `0`，替身启动增量 = `0`。

---

### 板块 3（S3）：权限矩阵、动态机主 `BC_DEVICE_OWNER=b`、受托代批/旧代次候选阻断与在途逐点核权

#### 3.1 完整权限矩阵（跨 HTTP / CLI / MCP）
- **8 类未认证与凭据冒用全拒 `unauthenticated`（HTTP `401` / CLI `exit 1` / MCP `isError=true`，零写入）**：
  - 缺失令牌、空令牌、畸形短令牌、随机未知 64-hex 令牌；
  - 已注销临时会话（`session.open` 生效后 `session.logout` 立即失效）；
  - 已过期临时会话（`sessions.expires <= now`）；
  - **本机设备密钥 `device-<id>.token` 原始 32 字节转 64-hex 充当令牌**，以及其 **SHA-256 指纹充当令牌** — 全部拒收 `unauthenticated`，证明设备凭据无法冒充机主会话。
- **非机主与受托助手权限边界全拒 `forbidden`（HTTP `403` / CLI `exit 1` / MCP `isError=true`，零写入）**：
  - 非机主 `b`（静态令牌及临时会话）与 `writer`、`reader`、`none` 均被禁止调用 `device.status` 与 `device.control` 全部 5 类动作；
  - `writer`、`reader`、`none` 均被禁止调用 `agent.info`、`agent.configure`、`session.open`、`grant.issue`、`grant.revoke`、`grant.preview`、`grant.decide`（含授权审批与受托候选审批自批）；
  - **账号助手授权与设备暂停分离验证**：`b` 可独立开关自身账号 `agent.configure` 并在设备活跃时派发，但机主 `a` 暂停本机设备后，`b` 经 HTTP/CLI/MCP 发起的派发立即被 `paused`（`409`）阻断且替身零启动。

#### 3.2 动态机主 `BC_DEVICE_OWNER=b`
- 非法配置 `BC_DEVICE_OWNER=writer` 启动建库被明确拒绝（报错 `Unknown local device owner`）。
- 独立隔离站点以 `BC_DEVICE_OWNER=b` 启动后：`local_device.owner === 'b'`：
  - 原默认机主 `a` 经 HTTP / CLI / MCP 调用 `device.status` 及 `device.control` 全部 5 类动作均被拒绝 `forbidden`（零写入）；
  - `writer` / `reader` / `none` 经三端均被拒绝 `forbidden`；
  - 新机主 `b` 经 HTTP / CLI / MCP 完整执行 `device.status`、`pause`（CLI）、`resume`（MCP）、`unbind`（HTTP）、`bind`（CLI）、`resume`（MCP）全生命周期均成功；
  - `b` 暂停设备后，即使 `a` 已开启自身账号授权，`a` 经三端派发均被 `paused` 阻断。

#### 3.3 受托代批禁止与旧代次候选阻断（未批 + 已预批，覆盖 `task.continue` / `task.shorten` / `task.revise(rewrite)`）
- 助手 `writer` 生成预览时响应不含候选正文/替换文本；未经机主审阅批准直接 `confirm` 跨三端仅返回 `pending`（零版本/零回执）；`writer`/`reader`/`none`/`b` 跨三端调 `grant.preview` / `grant.decide` 自批或越权代批全部返回 `forbidden`。
- **旧代次未批候选**与**旧代次已预批候选**（已由机主调用 `grant.preview` + `grant.decide(approve:true)` 落库 `agent_approvals.decision='approved'`，尚未 `confirm`）在以下四个控制节点后均跨 **HTTP / CLI / MCP** 实测阻断：
  1. `pause` 后（`g1→g2 paused`）：机主 `grant.preview` 列表为空且定向预览/决定均 `forbidden`；`writer` 跨三端 `confirm` 均 `stale`（`409`）；`versions` / `receipts` 增量 = `0`。
  2. `pause → resume` 后（`g2→g3 active`）：即便设备恢复活跃，原 `g1` 未批及**已预批**候选仍跨三端 100% 拒交（`grant.preview/decide` 返 `forbidden`，`writer confirm` 与 `revision.status` 返 `stale`），`versions` / `receipts` 增量 = `0`。
  3. `unbind` 后（`g3→g4 unbound`）：原 `g3` 未批及**已预批**候选跨三端 100% 拒交，`versions` / `receipts` 增量 = `0`。
  4. `unbind → bind → resume` 后（`g4→g5→g6 active`）：原 `g3` 未批及**已预批**候选跨三端继续 100% 拒交；而新代次 `g6` 下重新生成并获机主审阅批准的受托候选正常交付成功。

#### 3.4 在途逐点核权（`claim` / `renew` / `submit`）与设备密钥缺失校验
| 场景 | 路径 | 实测 `callId` | 响应错误/结果 | `device_leases.outcome` | 关键 `device_events` 轨迹 | `versions`/`receipts` 增量 |
|---|---|---|---|---|---|---:|
| 1. 正常在途续租（>2.4s） | `assisted.ts` | `32056166-…` | `ok: true` (`200`) | `submitted` | `claim → launch → renew → submitted` | `+1 / +1` |
| 2. 在途 `pause` | `assisted.ts` | `114ec23d-…` | `paused` (`409`) | `discarded`（`cancelled=false`） | `claim → launch → renew-denied(paused) → discarded(paused)` | `0 / 0` |
| 3. 在途 `cancel`（顽固进程忽略 `SIGTERM` 迟到返回） | `assisted.ts` | `9a37f788-…` | `forbidden` (`403`) | `discarded`（`cancelled=true`） | `claim → launch → cancel → discarded(forbidden)`（替身见证收到 `SIGTERM`） | `0 / 0` |
| 4. 在途临时会话 `session.logout` | `assisted.ts` | `b0b7b3a8-…` | `unauthenticated` (`401`) | `discarded` | `claim → launch → renew-denied(unauthenticated) → discarded(unauthenticated)` | `0 / 0` |
| 5. 在途关闭账号助手授权 `agent.configure(false)` | `assisted.ts` | `49cee686-…` | `disconnected` (`503`) | `discarded` | `claim → launch → renew-denied(forbidden) → discarded(disconnected)`（注 1） | `0 / 0` |
| 6. 在途撤销受托授权 `grant.revoke` | `assisted.ts` (`task.continue`) | `7e62d253-…` | `forbidden` (`403`) | `discarded` | `claim → launch → renew-denied(forbidden) → discarded(forbidden)` | `0 / 0` |
| 7a. 在途租约到期（提交阶段捕获） | `assisted.ts` | `6f893ba1-…` | `expired` (`409`) | `discarded` | `claim → launch → discarded(expired)` | `0 / 0` |
| 7b. 在途租约到期（续租心跳捕获） | `assisted.ts` | `20c76141-…` | `expired` (`409`) | `discarded` | `claim → launch → renew-denied(expired) → discarded(expired)` | `0 / 0` |
| 7c. 在途 `pause`（改稿模型路径） | `revision.ts` (`task.revise`) | `ff4c883a-…` | `paused` (`409`) | `discarded`（`cancelled=false`） | `claim → launch → renew-denied(paused) → discarded(paused)` | `0 / 0` |
| 8. 在途 `unbind` | `assisted.ts` | `aa672b6f-…` | `unbound` (`409`) | `discarded` | `claim → launch → renew-denied(unbound) → discarded(unbound)` | `0 / 0` |
| 9. `bind` 后删除本机 `device-<id>.token` 尝试 `resume` | `device.ts` | — | 三端均 `disconnected` (`503`) | — | `local_device` 保持 `paused`、`generation=7` 不变 | `0 / 0` |

> 注 1：`agent.configure(enabled: false)` 在事务中立即将 `agent_calls.state` 置为 `cancelled`，故续租心跳 `lease.ts:check()` 首先命中预留记录已取消而记录 `renew-denied(forbidden)` 并退休租约；调用方最终收到 `disconnected` 且零落账，双重阻断一致生效。

---

### 板块 4（S4）：四类操作隔离、脱敏零泄密与 `service.ts` 同步路由边界

#### 4.1 四类操作隔离（状态读取 / 控制写入 / 执行 / 诊断）
- **状态读取**：在未配置 `nativeAgent` 的隔离站点连续 5 次调用 `device.status`，SQLite 写入增量 = `0`，`confirmedAt` 始终保持 `null`（绝不伪造设备确认）。
- **控制写入**：在途任务存在时调用 `device.control(pause)`，验证 `inFlight=1`、`cancelled=0`、`calls[0].cancelRequested=false`，证实暂停绝不自动替机主发起取消，且受理即置 `confirmed=NULL`（不混淆站点受理与设备确认）。
- **执行与私密确认边界**：跨 HTTP / CLI / MCP 探测伪造确认路由（`device.acknowledge` / `device.confirm` / `acknowledge`）均返 `400 invalid`；`nativeAgent.watch` 仅通过本机凭据校验完成内部 `acknowledge`，期间进程替身启动次数增量 = `0`。
- **诊断操作**：`GET /api/v1/health` 仅返回 `{ version: 1, ok: true, site }`，`agent.info` 仅返回 `{ version: 1, ok: true, available, enabled, agentId? }`；两者零写库、零启动替身、零执行 `authHelper`（`helperCount=0`）、不替代执行、不确认设备。

#### 4.2 脱敏零泄密扫描（13 类金丝雀 × 17 个输出/存储表面）
- **埋入金丝雀（13 项）**：私密正文 `BODY_CANARY`、私密笔记 `NOTE_CANARY`、替身 stderr 秘密 `STDERR_CANARY`、5 个角色静态令牌（`a`/`b`/`writer`/`reader`/`none`）、临时会话令牌、`device-<id>.token` 64-hex 与 SHA-256 指纹、`BC_AGENT_CLAUDE` 与 `BC_AGENT_CLAUDE_AUTH_HELPER` 绝对路径。
- **扫描表面（17 项）**：开启 `BC_TRACE=1` 及替身崩溃（`exit1`、`badjson`）下的 HTTP 失败响应、CLI stdout/stderr、MCP 原始返回与 stderr、`GET /api/v1/health`、`device.status`、`agent.info`、`device.control`、跨账号越权报错（HTTP/CLI/MCP）、Server stdout 与 `BC_TRACE=1` stderr（已核实输出结构化 trace 事件）、以及 SQLite `device_events` 与 `device_leases` 全表。
- **结果**：**`leaksFound = 0`**（零泄密）。

#### 4.3 `src/service.ts` 同步路由边界（13 项直接导入实测）
直接导入隔离副本 `src/service.ts` 的 `execute()` 与 `src/site.ts` 的 `openSite()` 针对隔离默认 WAL 库验证：
- 明确被 `service.ts` 路由拒绝返回 `forbidden`（零写库）：`device.status`、`device.control(pause)`、`device.control(unbind)`、`grant.preview`、`agent.info`、`agent.configure`、带 `previewId/candidateDigest` 的受托候选 `grant.decide`（共 7 项）。
- 模型辅助操作直调 `execute()` 拒绝且零写库：`task.choose(targets)` 返 `disconnected`、`task.review` 返 `disconnected`、`task.submit(organize)` / `task.continue` / `task.shorten` 无 `{ plan: true }` 均返 `unavailable`、事务外携带 `{ plan: true }` 返 `unavailable`（共 6 项）。
- 同步非派发操作（`session.info`、`task.submit(save)`、`task.read`、`task.list`、`task.choose` 无 `targets`、`task.download`、`grant.issue`、`grant.revoke`）通过 `execute()` 正常成功，且 `local_device` 状态与代次保持不变。

---

## 三、真实环境、替身层与未测边界分列声明

1. **真实业务与持久化层（已实测）**：本机回环隔离站点、官方 `src/setup.ts` 初始化的默认 SQLite WAL（`user_version=10`）、真实 `src/server.ts` HTTP 接口、真实 `src/cli.ts` 进程入口、真实 `src/mcp.ts`（`@modelcontextprotocol/sdk` stdio MCP）、真实 `src/service.ts` / `src/device.ts` / `src/lease.ts` / `src/approval.ts` / `src/assisted.ts` / `src/revision.ts` 状态机与权限/代次/租约/幂等落库。
2. **协议与无网进程替身层（已实测，仅证协议与控制链路）**：外层 `0o700` 无网无密钥进程替身与受限环境执行（验证 `PATH=/usr/bin:/bin` 隔离、结构化输出协议、`SIGTERM` 取消信号与忽略信号迟到回调拒交、执行次数计数、`stderr` 脱敏与 `authHelper` 零执行），**不代表**真实外部大模型质量或真实云端登录。
3. **本复核明确未测边界（单列，不代签）**：真实外部 LLM 推理质量与计费、真实用户云端/CLI 登录凭据、桌面/窄屏浏览器页面交互（属 `S05-A4` 复核范围）、双进程 1,000+ 并发压测与逐笔核账（属独立压测与核账复核范围）、多机远程配对（S18）与云端 PostgreSQL。

---

## 四、退出前清理核实

- **临时站点目录**：共创建并移除 `14` 个临时目录（`removedTempDirs = 14`，`remainingTempDirs = []`），`ls -la r2-rev3-evidence | grep '\.tmp-'` 返回 `NO_LEFTOVER_TMP_DIRS`。
- **服务与 MCP 子进程**：全部 `src/server.ts` 进程、`src/mcp.ts` stdio 子进程与替身进程均优雅终止退出（`survivingPids = []`），`ps aux | grep -E 'repo-r2-rev3|r2-rev3-evidence|fake-claude'` 返回 `NO_LEFTOVER_PROCESSES`。
- **只读副本完整度**：退出前再次执行全文件哈希校验，`repo-r2-rev3` 全部 `150` 个跟踪文件与冻结提交 `1e6cc8016600d233459b68fcaac7034bc1840cad`（树 `7b678e19a4bbe0d6145aa00a5f70aa863321f0b5`）`mismatched = []`，首轮证据与源仓未作任何触碰。
