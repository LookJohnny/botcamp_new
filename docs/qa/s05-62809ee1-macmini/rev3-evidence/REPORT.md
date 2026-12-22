# S05 独立复核报告 #3（s05-rev3）：S05-A2 无界面三端等价（HTTP / CLI / MCP）与权限/职责隔离

## 1. 复核元数据与总结论

| 字段 | 值 |
|---|---|
| 复核任务 | `s05-rev3`（Task `task-redacted` / Dispatch `ctx-redacted`） |
| 覆盖原卡条款 | `S05-A2`（无界面三端等价、跨入口同键幂等、主体权限与代批阻断、四类操作隔离与脱敏、`service.ts` 同步路由边界） |
| 冻结提交 / 父版 / 树 | `62809ee1a0f71cab17e99e49abbfd48982d1f466` / `98e7166a190db83f119c0b7f0bfc030d76882893` / `35cb63fac6b133b61854c42245fcaf54c1801f45` |
| 专属隔离副本 | `../../s05-62809ee1-macmini/repo-rev3`（与 `base` diff 零差异，未改动任何产品源码） |
| 专属证据目录 | `../../s05-62809ee1-macmini/rev3-evidence` |
| 运行时环境 | macOS (Mac mini), Node `v24.23.0` (`$BOTCAMP_HOST/toolchain/bin/node`), 默认 SQLite WAL, `@modelcontextprotocol/sdk@1.32.2` |
| 复核时间 | 2026-12-22 20:18–20:29 CST |
| **综合判定** | **PASS（主套件 15/15 通过 + 补充边界套件 5/5 通过 = 20/20 全通过；阻断缺陷 0 项）** |

---

## 2. 可重跑独立实测脚本、精确命令与退出码

本次复核全部由独立脚本从零搭建真实 `src/server.ts`（`PORT=0` 动态回环端口 + `src/setup.ts` 初始化默认 SQLite WAL + 外层无网无密钥进程替身），通过 **Web 所用 HTTP API**、**真实业务 CLI（`node src/cli.ts`）** 与 **真实受限 stdio MCP（`node src/mcp.ts` 经 `@modelcontextprotocol/sdk` `Client` + `StdioClientTransport`）** 独立执行，未依赖或修改产品自有测试文件：

| 套件 | 可重跑脚本路径 | 执行命令 | 耗时 | 退出码 | 结果 | 原始日志 / 结构化证据 |
|---|---|---|---:|---:|---|---|
| 主套件（Pillar 1–4） | `../../s05-62809ee1-macmini/rev3-evidence/run-s05-a2.ts` | `source $BOTCAMP_ENV && node ../../s05-62809ee1-macmini/rev3-evidence/run-s05-a2.ts 2>&1 \| tee ../../s05-62809ee1-macmini/rev3-evidence/run.log` | 51s | `0` | **15/15 PASS** | `run.log`, `results.json` |
| 补充边界套件（E1–E5） | `../../s05-62809ee1-macmini/rev3-evidence/run-s05-a2-edge.ts` | `source $BOTCAMP_ENV && node ../../s05-62809ee1-macmini/rev3-evidence/run-s05-a2-edge.ts 2>&1 \| tee ../../s05-62809ee1-macmini/rev3-evidence/run-edge.log` | 24s | `0` | **5/5 PASS** | `run-edge.log`, `results-edge.json` |

---

## 3. Pillar 1：三端业务等价（同构隔离夹具）与 MCP `tools/list` 严格契约

### 3.1 MCP `tools/list` 契约与 13 类非法输入三端对照（`P1-01`, `P1-02`）
- **默认 SQLite WAL 核验**：三套隔离站点（`p1-http`、`p1-cli`、`p1-mcp`）经 `src/setup.ts` + `src/server.ts` 正常建站启动后，只读实查 `PRAGMA journal_mode` 均为 `wal`。
- **MCP `tools/list` 暴露核验**：共暴露 `30` 个工具，包含 `device.status` 与 `device.control`：
  - `device.status`：`type: "object"`, `properties: {}`, `additionalProperties: false`。
  - `device.control`：`type: "object"`, `anyOf` 含两个严格分支（均设置 `additionalProperties: false`）：
    1. 开关分支：必填 `deviceId`（UUID format+pattern）、`expectedGeneration`（正整数）、`requestKey`（`^[a-zA-Z0-9_-]{1,100}$`）、`action`（枚举 `["pause","resume","unbind","bind"]`）。
    2. 取消分支：必填上述字段（`action.const = "cancel"`）及 `callId`（UUID format+pattern）。
- **13 类非法输入三端运行时拒收（39/39 通过）**：未知字段（`device.status` / `device.control`）、非法 `action: "kill"`、非法 `deviceId` UUID、`cancel` 缺 `callId`、`cancel` 非法 `callId` UUID、`pause` 多余 `callId`、`expectedGeneration` 为 `0`/`-1`/`1.5`、空或含非法字符 `requestKey`、未知操作名 `device.destroy`——三端均返回 `{ version: 1, ok: false, error: "invalid" }`（HTTP `400` / CLI exit `1` / MCP `isError: true` 且 `structuredContent === JSON.parse(content[0].text)`），SQLite 全表写入增量 `0`，替身执行增量 `0`。

### 3.2 三套同构隔离站点（HTTP / CLI / MCP）31 步业务等价对照表（`P1-03`, `P1-04`）

> 每步在三套完全隔离的站点上按**同主体（`a`）、同范围、同输入**分别经 HTTP、CLI、MCP 执行，逐项比对**规范化业务响应**（保留全部业务语义/状态/代次/错误类别/文本，仅归一化随机 UUID 与时间戳）、**SQLite 逐表行数增量**及**外层进程替身真实启动次数增量**。以下 31 步 HTTP / CLI / MCP 三端 **100% 逐项一致**：

| 步骤 | 操作 | HTTP 状态 | CLI 退出码 | MCP `isError` | 规范化业务结果 / 错误类别 | SQLite 关键表增量（三端一致） | 替身执行增量（三端一致） |
|---|---|---:|---:|---|---|---|---:|
| `EQ-01` | `task.submit` (`action=save`，非派发) | 200 | 0 | `false` | `ok: true` | `tasks:+1, messages:+1, versions:+1, files:+1, receipts:+1, progress:+1` | `0` |
| `EQ-02` | `task.read`（非派发读） | 200 | 0 | `false` | `ok: true`, `history[0].method="原样保存"` | `{}`（零写入） | `0` |
| `EQ-03` | `task.note`（归档复核资料，非派发） | 200 | 0 | `false` | `ok: true` | `messages:+1, receipts:+1, progress:+1` | `0` |
| `EQ-04` | `device.status`（active gen 1） | 200 | 0 | `false` | `state="active", generation=1, inFlight=0, calls=[], latest=null` | `{}`（零写入） | `0` |
| `EQ-05` | `task.submit` (`action=organize`，派发) | 200 | 0 | `false` | `ok: true` | `tasks:+1, messages:+1, versions:+1, files:+1, receipts:+1, progress:+1, agent_calls:+1, device_leases:+1, device_events:+3` | `+1` |
| `EQ-06` | `task.review`（选区+资料复核，派发） | 200 | 0 | `false` | `status="reviewed", outcome="supported", method="用户授权助手", citations=[0]` | `messages:+2, receipts:+1, reviews:+1, agent_calls:+1, device_leases:+1, device_events:+3` | `+1` |
| `EQ-07a` | `task.revise` (`rewrite, preview`，派发) | 200 | 0 | `false` | `status="preview", engine="model", replacement="[改写]这是一段"` | `revision_jobs:+1, revision_previews:+1, agent_calls:+1, device_leases:+1, device_events:+3` | `+1` |
| `EQ-07b` | `task.revise` (`rewrite, confirm`，交付) | 200 | 0 | `false` | `status="completed", sourceRevision=1, resultRevision=2, replayed=false` | `messages:+2, versions:+1, files:+1, receipts:+1, progress:+1, revisions:+1, revision_previews:-1` | `0` |
| `EQ-08a` | `task.continue` (`preview`，派发) | 200 | 0 | `false` | `status="preview"`（含续写正文） | `agent_calls:+1, device_leases:+1, device_events:+3` | `+1` |
| `EQ-08b` | `task.continue` (`confirm`，交付) | 200 | 0 | `false` | `status="completed", sourceRevision=1, resultRevision=3` | `messages:+2, versions:+1, files:+1, receipts:+1, progress:+1, draft_actions:+1` | `0` |
| `EQ-09a` | `task.shorten` (`preview`，派发) | 200 | 0 | `false` | `status="preview"`（缩短后正文） | `agent_calls:+1, device_leases:+1, device_events:+3` | `+1` |
| `EQ-09b` | `task.shorten` (`confirm`，交付) | 200 | 0 | `false` | `status="completed", number=4` | `messages:+2, versions:+1, files:+1, receipts:+1, progress:+1, draft_actions:+1` | `0` |
| `EQ-10` | `device.control` (`pause`, gen 1→2) | 200 | 0 | `false` | `state="paused", generation=2, action="pause"` | `device_events(non_confirmed):+1`（后续 watch 确认 `+1 confirmed`） | `0` |
| `EQ-11` | `device.status`（paused gen 2） | 200 | 0 | `false` | `state="paused", generation=2, latest.outcome="submitted"` | `{}`（零写入） | `0` |
| `EQ-12` | 暂停态 `task.review` | 409 | 1 | `true` | `error="paused"` | `{}`（零写入） | `0` |
| `EQ-13` | 暂停态 `task.revise rewrite` | 409 | 1 | `true` | `error="paused"` | `{}`（零写入） | `0` |
| `EQ-14` | 暂停态 `task.submit organize` | 409 | 1 | `true` | `error="paused"` | `{}`（零写入） | `0` |
| `EQ-15` | 暂停态 `task.submit save`（非派发） | 200 | 0 | `false` | `ok: true` | `tasks:+1, messages:+1, versions:+1, files:+1, receipts:+1, progress:+1` | `0` |
| `EQ-16` | 暂停态 `task.read`（非派发） | 200 | 0 | `false` | `ok: true`（含完整 V1–V4 历史与讨论） | `{}`（零写入） | `0` |
| `EQ-17` | 暂停态重复 `pause` | 409 | 1 | `true` | `error="conflict"` | `{}`（零写入） | `0` |
| `EQ-18` | 过期 `expectedGeneration=1` 调 `resume` | 409 | 1 | `true` | `error="stale"` | `{}`（零写入） | `0` |
| `EQ-19` | `device.control` (`resume`, gen 2→3) | 200 | 0 | `false` | `state="active", generation=3, action="resume"` | `device_events(non_confirmed):+1` | `0` |
| `EQ-20` | `device.control` (`cancel` 真实在途调用) | 200 | 0 | `false` | `state="active", generation=3, action="cancel"`；被取消在途返回 `error="forbidden"`，`device_leases.outcome="discarded"`，0 回执 | `device_events(non_confirmed):+1`（取消事件，代次不变） | `0`（取消本身） |
| `EQ-21` | `device.control` (`unbind`, gen 3→4) | 200 | 0 | `false` | `state="unbound", generation=4, action="unbind"` | `device_events:+1`（`credential=NULL`, `confirmed=NULL`） | `0` |
| `EQ-22` | `device.status`（unbound gen 4） | 200 | 0 | `false` | `state="unbound", generation=4, confirmedAt=null, latest.outcome="discarded"` | `{}`（零写入） | `0` |
| `EQ-23` | 解绑态 `task.submit organize` | 409 | 1 | `true` | `error="unbound"` | `{}`（零写入） | `0` |
| `EQ-24` | 解绑态 `task.submit save`（非派发） | 200 | 0 | `false` | `ok: true` | `tasks:+1, messages:+1, versions:+1, files:+1, receipts:+1, progress:+1` | `0` |
| `EQ-25` | `device.control` (`bind`, gen 4→5) | 200 | 0 | `false` | 新 `deviceId`（已轮换且 `0600` 令牌已创建）, `state="paused", generation=5`（重绑不自动恢复派发） | `device_events(non_confirmed):+1` | `0` |
| `EQ-26` | `bind` 后未 `resume` 前 `task.submit organize` | 409 | 1 | `true` | `error="paused"` | `{}`（零写入） | `0` |
| `EQ-27` | `bind` 后显式 `resume`（gen 5→6） | 200 | 0 | `false` | `state="active", generation=6, action="resume"` | `device_events(non_confirmed):+1` | `0` |
| `EQ-28` | gen 6 恢复后 `task.submit organize` | 200 | 0 | `false` | `ok: true` | `tasks:+1, messages:+1, versions:+1, files:+1, receipts:+1, progress:+1, agent_calls:+1, device_leases:+1, device_events:+3` | `+1` |

补充对照（`E3`）：在 `paused` 与 `unbound` 两态下，额外核实派发类动作 `task.choose(targets)` 与 `task.revise(phase="ask")` 在 HTTP/CLI/MCP 三端均返回 `paused`/`unbound`（0 替身执行），而非派发类动作 `task.revise(mode="replace", literal=true)`、纯目录 `task.choose`、`task.download`、`task.finalize` 三端均正常成功（0 替身执行）。

---

## 4. Pillar 2：三端跨入口同键幂等、冲突与跨主体防探测

| 编号 | 测试内容 | 验证结果 | 关键量化证据 |
|---|---|---|---|
| `P2-01` | 同一站点同一机主 `a`，HTTP 发起 `pause` / `cancel` / `unbind` 后，CLI（含乱序 JSON 键）与 MCP 用同一 `requestKey` + 相同输入重放（含 `resume` 推进至 gen 3 后重放旧 `pause` 键） | **PASS** | 三端返回完全相同的 `receiptId`、`generation`、`acceptedAt`、`state`、`deviceId`；`device_events` 每键严格 `1` 条；重放期间 SQLite 全表增量 `{}`，代次不重复递增 |
| `E1` | 对称发起验证：CLI 发起 `bind`（HTTP/MCP 重放）+ MCP 发起 `resume`（HTTP/CLI 重放） | **PASS** | `bind` 重放返回相同新 `deviceId` 与 `receiptId`，磁盘 `device-*.token` 文件数保持 `2` 不新增，`device_events` 零增量；`resume` 重放一致 |
| `E2` | 暂停不自动取消在途；`paused` 态经 MCP 显式 `cancel` 在途调用，HTTP/CLI 同键重放 | **PASS** | 暂停后三端 `device.status` 均如实显示 `inFlight=1, cancelled=0, cancelRequested=false`；MCP 取消后 HTTP/CLI 重放原回执，在途调用零落账且 `outcome="discarded"` |
| `P2-02` | 同一 `requestKey` 更换 `action` / `expectedGeneration` / `callId` / `deviceId` 经 HTTP / CLI / MCP 重试（9 类 × 3 端 = 27 次） | **PASS** | 27/27 返回 `conflict`（HTTP `409` / CLI exit `1` / MCP `isError: true`），SQLite 全表写入增量 `{}` |
| `P2-03` | 非机主 `b` 与助手（`writer`/`reader`/`none`）凭已知 `requestKey`（含匹配/不匹配载荷）跨三端探测（4 主体 × 3 端 × 4 载荷 = 48 次） | **PASS** | 48/48 统一返回 `{ version: 1, ok: false, error: "forbidden" }`（HTTP `403` / CLI exit `1` / MCP `isError: true`），无 `conflict` 侧信道区分、无 `deviceId`/`receiptId`/代次泄露、零写入 |

---

## 5. Pillar 3：主体权限矩阵、动态机主（`BC_DEVICE_OWNER=b`）与受托助手代批/旧代次阻断

| 编号 | 测试内容 | 验证结果 | 关键量化证据 |
|---|---|---|---|
| `P3-01` | 非机主 `b`、缺 `Authorization` 头、空令牌、畸形令牌、未知 64 位 hex 令牌、已注销临时会话（真实 `session.open`→验可用→`session.logout`）、已过期临时会话（真实 `session.open`→验可用→合成过期）、以及 `device-*.token` 原文与指纹充当 Bearer，跨 HTTP/CLI/MCP 调 `device.status` 与全部 5 类 `device.control` | **PASS** | 共 **150/150** 次按契约拒绝（`b` 为 `forbidden`/403，其余为 `unauthenticated`/401，CLI exit 1，MCP `isError: true`）；响应零包含 `deviceId`/`inFlight`/`generation`；SQLite 全表写入增量 `{}` |
| `P3-02` | 新建 `BC_DEVICE_OWNER=b` 隔离站点，验证 `local_device.owner='b'` | **PASS** | `b` 经 HTTP/CLI/MCP 完整执行 `status`、`pause`(HTTP→g2)、`resume`(CLI→g3)、`unbind`(MCP→g4)、`bind`(HTTP→g5 `paused`)；`a` 及 `writer`/`reader`/`none` 共 **72/72** 次全部 `forbidden`（零写入）；且 `b` 暂停后 `a` 经三端发起 `task.submit organize` 全部被 `paused`(409) 阻断，证实未硬编码 `a` 为机主 |
| `P3-03` | 受托助手（`writer` 持有真实已批改稿/复核委托、`reader` 持有真实读委托、`none` 无委托）跨三端调 `device.status`、`device.control`（五类动作）及 `grant.preview`/`grant.decide` 自批；另测 `pending` 待批委托与 `grant.revoke` 已撤权委托 | **PASS** | **78/78** 次核验全通过：全部助手控制/自批请求 100% `forbidden`；待批委托返回 `status="pending"` 且 0 执行 0 落账；已撤权委托 100% `forbidden` 且 0 执行 0 落账 |
| `P3-04` | 旧代次生成的受托候选（`rewrite`/`continue`/`shorten` 三类）分三批实测：① `BatchA`（gen 1 未批）→ 暂停(g2) & 恢复(g3)；② `BatchB`（gen 3 **机主已预批**）→ 暂停(g4) & 恢复(g5)；③ `BatchC`（gen 5 **机主已预批**）→ 解绑(g6) | **PASS** | 跨 HTTP / CLI / MCP 三端：`grant.preview({taskId})` 列表均不包含旧代次候选；`grant.preview` 详情与 `grant.decide`（携带暂停前捕获的真实 `candidateDigest`）全部返回 `forbidden`；`writer` 受托 `confirm` 全部返回 `stale`；全过程 `versions` 保持 `1`（零交付、零新回执、零二次执行） |
| `P3-05` | 设备解绑态（gen 6）与重绑暂停态（gen 7）下，受托助手 `writer` 持新鲜已批委托经三端发起 `task.revise rewrite`、`task.review`、`task.continue`、`task.shorten`、`task.submit organize` | **PASS** | 解绑态 **15/15** 返回 `unbound`（409），暂停态 **15/15** 返回 `paused`（409）；替身执行增量 `0`，`versions`/`reviews`/`receipts`/`device_leases` 增量均为 `0` |
| `E4` | 领取/续租/提交逐点核权：5 笔真实在途调用（2.4s，跨越 2.0s 续租心跳与最终提交）途中分别注入 `session.logout`、`grant.revoke`、`device.control pause`、`device.control unbind`、`agent.configure(enabled=false)` | **PASS** | 5 笔全部触发 `renew-denied` 事件并当场拦截，分别返回 `unauthenticated`/`forbidden`/`paused`/`unbound`/`disconnected`，`tasks`/`receipts` 写入 `0`，全部租约 `outcome="discarded"`，且暂停案例中 `device_leases.cancelled IS NULL`（未误触发自动取消） |
| `E5` | 补充隔离核验：`BC_DEVICE_OWNER=writer` 拒启；`agent.configure` 与设备暂停相互独立；`assistant.switch` 切至 `reader`/`none` 后仍不可控设备；有效临时会话三端等价与跨端即时注销；HTTP `Origin` CSRF 403 守卫与非法 JSON 拒收 | **PASS** | `BC_DEVICE_OWNER=writer` 启动报错 `Unknown local device owner` 退出非零；授权开关与设备暂停互不改写；切主助手后 `reader`/`none` 仍 100% `forbidden`；有效临时会话三端等价且 HTTP `session.logout` 后 CLI/MCP 立即 `unauthenticated` |

---

## 6. Pillar 4：四类操作隔离、脱敏核验与 `service.ts` 同步路由边界

| 编号 | 测试内容 | 验证结果 | 关键量化证据 |
|---|---|---|---|
| `P4-01` | 无执行端 `watch` 的隔离站点：反复调用 `GET /api/v1/health`（3 次）、三端 `device.status`（9 次）、三端 `agent.info`（9 次） | **PASS** | 全程 `local_device.confirmed` 始终保持 `null`，SQLite 全表行数增量 `{}`，零写入、零派发、零触发设备确认 |
| `P4-02` | 带外层进程替身与 `BC_TRACE=1` 的隔离站点：写入 4 组私人特征串并产生真实改写日志与临时会话后，核验 `/api/v1/health`、`agent.info`（机主 `a`/`b` 可读，助手 `writer`/`reader`/`none` 拒绝）、`device.status`、`device.control(pause)` 及服务 stdout/stderr | **PASS** | 扫描 **16** 项敏感特征（5 账号 token、临时会话 token、`device-*.token` 文件名/hex/base64、`local_device.credential` SHA-256、替身与 auth helper 路径、私人标题/正文/资料/指令特征串）覆盖 **23** 份响应与服务日志，命中泄露 **`0`** 项；`pause` 后立即读 `device.status` 返回 `confirmedAt: null`（未伪造已确认）；`watch` 异步确认期间外部进程替身执行增量为 **`0`** |
| `P4-03` | 直接导入并调用 `src/service.ts::execute()` 同步路由，覆盖 `device.status`、`device.control`（合法与非法载荷）及 `grant.preview`/`agent.info`/`agent.configure`，遍历 `a`/`b`/`writer`/`reader`/`none` 与 3 类未认证令牌 | **PASS** | 共 **56/56** 次核验通过：所有已认证主体（**包括机主 `a`**）一律返回 `{ version: 1, ok: false, error: "forbidden" }`，未认证令牌一律返回 `unauthenticated`，SQLite 全表与 `local_device` 行零变更 |

---

## 7. 真实环境、协议替身与未测边界分列声明

1. **真实业务与持久化层（已实测）**：
   - 本机回环真实 `src/server.ts` HTTP 服务、真实 `src/setup.ts` 初始化的默认 SQLite WAL、真实 `node src/cli.ts` 进程、真实 `node src/mcp.ts` 受限 stdio MCP（经 `@modelcontextprotocol/sdk` 客户端）、真实 `src/service.ts` 同步路由、真实 `device.status`/`device.control`/租约/代次/幂等/权限/受托审批状态机与只读 SQLite 逐表核账。
2. **协议与进程替身层（已实测，仅证协议与控制链路）**：
   - 使用外层无网无密钥可执行脚本替身（独立写入 `witness.jsonl` 见证启动/完成/SIGTERM），验证真实子进程派发计数、延迟在途取消、暂停/解绑/撤权零启动及 `watch` 确认不启动外部可执行文件；**不代表**真实外部大模型推理质量或真实云端登录通过。
3. **本卡明确未测边界（单列，不代签）**：
   - 真实外部 LLM 推理质量与计费、真实用户云端/CLI 登录凭据、桌面/窄屏浏览器 UI 操作（由其他复核切片覆盖）、双进程并发压测（≥1,000 并发持续 60 秒，由常驻 QA 独占执行）、多机发现/远程配对（S18）、物理真机触控、云端 PostgreSQL。
   - 说明：`P3-01` 中的“已过期临时会话”采用真实 `session.open` 建会话并验证可用后，在隔离测试库中将 `sessions.expires` 置为过去时间戳以模拟 24 小时自然过期（已如实记录，其余会话注销均通过真实 `session.logout` 执行）。

---

## 8. 阻断缺陷与非阻断观察

### 8.1 阻断缺陷（按原卡 `S05-A2` 条款）
- **无（0 项）**。全部 20 项独立实测（主套件 15/15 + 边界套件 5/5，覆盖逾 500 次跨 HTTP/CLI/MCP 实测断言）均符合原卡 `S05-A2` 验收条件，未发现三端语义分歧、越权写入、受托代批、旧代次泄漏交付、脱敏泄露或伪造确认问题。

### 8.2 非阻断观察（仅供参考，不构成 S05 退修门槛）
1. **CLI/MCP 本地客户端超时与服务端执行超时差值**：`src/client.ts` 使用 `AbortSignal.timeout(15000)`（15 秒），而 `src/native.ts` 子进程超时为 `60_000`（60 秒）。若真实外部助手单次响应超过 15 秒，CLI/MCP 客户端会先本地返回 `unavailable`，服务端任务则在租约约束下继续或可被取消/同键查询收敛，未导致重复执行或账本失真，不属 `S05-A2` 阻断问题。
2. **授权关闭在途拦截的内部事件原因字段**：当在途期间机主调用 `agent.configure({ enabled: false })` 时，因 `agent.ts` 立即将 `agent_calls.state` 置为 `cancelled`，随后 `lease.ts` 续租检查记录的 `device_events(event='renew-denied').reason` 为 `forbidden`，而返回给调用方的业务错误码仍为准确的 `disconnected` 且零落账，不构成违约或信息泄露。

---

## 9. 资源清理与隔离完整性核实

- **自启服务与 MCP 子进程**：所有测试站点 `src/server.ts` 进程与 `src/mcp.ts` stdio 子进程均已由脚本 `finally` 块经 `SIGTERM`/`client.close()` 优雅退出并回收；退出后执行 `ps aux | grep -E 'repo-rev3|rev3-evidence' | grep -v grep` 输出为空（`NONE`）。
- **临时工作数据清理**：已清理临时站点运行时目录 `rev3-evidence/work` 与 `rev3-evidence/work-edge`（含临时 SQLite 与合成令牌文件），仅保留可重跑脚本、日志、结构化 JSON 结果与本报告。
- **产品源码零修改核实**：`diff -rq -x node_modules ../../s05-62809ee1-macmini/base ../../s05-62809ee1-macmini/repo-rev3` 返回 `0`（`DIFF_CLEAN`），未触碰 `../../../..` 或其他复核员目录。
