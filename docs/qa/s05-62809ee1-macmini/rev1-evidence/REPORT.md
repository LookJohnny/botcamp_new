# S05 独立复核报告 #1（s05-rev1）

- **复核角色**：独立复核员 `s05-rev1`（模型配置 `gemini-4-neon` / 推理档 `xhigh`，单成员独立完成）
- **复核日期**：2026-12-22
- **冻结提交**：`62809ee1a0f71cab17e99e49abbfd48982d1f466`（父版 `98e7166a190db83f119c0b7f0bfc030d76882893`，树 `35cb63fac6b133b61854c42245fcaf54c1801f45`，共 45 个变更文件，`+1334 / -185`）
- **专属隔离副本**：`../../s05-62809ee1-macmini/repo-rev1`（SHA-1 逐文件校验 150/150 一致，0 缺失、0 差异、0 多余文件，全程只读未改动产品源码）
- **只读 Git 镜像**：`../../s05-62809ee1-macmini/git-mirror.git`
- **专属证据目录**：`../../s05-62809ee1-macmini/rev1-evidence`
- **判定口径**：严格按 `prep/s05/INDEX.md`（含 `msg-redacted` 附记）、`01-原卡七行与S05-R01判定基准.md`、`02-核心边界与独立账本核对方法.md`、`AGENTS.md` 与 `team/当前任务.md` 判定，仅覆盖原卡范围，不新增门槛。

---

## 一、总览结论

| 复核板块 | 结论 | 阻断缺陷 | 非阻断观察 | 缺证项（本任务范围外或待他组补齐） |
| --- | --- | ---: | ---: | ---: |
| 1. S05 开工查重独立复核（全部 45 个变更文件） | **通过** | 0 | 0 | 0 |
| 2. 双轴静态审查（Standards / Spec）与对抗边界审计 | **通过（Spec 无阻断，Standards 含 3 条非阻断观察）** | 0 | 3 | 0 |
| 3. 正常助手 vs 断开/暂停/解绑多态动态验证 | **通过（7/7 + 4/4 + 1/1 全部通过）** | 0 | 0 | 0 |

**本轮 `s05-rev1` 裁决建议**：在开工查重、双轴静态审查与对抗边界审计、以及正常/暂停/解绑/断开四态动态验证范围内，**未发现阻断缺陷**；记录 3 条非阻断静态/工程观察（不构成退修条件）。正式全量回归、浏览器 E2E、1,000 并发持续 60 秒独占压测与升级回退演练不在 `s05-rev1` 分工内，须由对应复核员与常驻 QA 汇总补齐后做整卡终裁。

---

## 二、执行命令与退出码清单

所有命令均在 `source $BOTCAMP_ENV`（Node `v24.23.0`、pnpm `10.34.9`）下执行，使用隔离副本与临时端口：

| # | 用途 | 命令 | 退出码 | 结果摘要 | 原始证据 |
| ---: | --- | --- | ---: | --- | --- |
| 1 | 冻结提交头与 45 文件差异导出 | `git --git-dir=.../git-mirror.git diff --name-status 98e7166a..62809ee1` 及导出补丁 | `0` | 45 文件变更，2533 行 diff，`-M -C` 确认无改名/搬迁文件 | `rev1-evidence/frozen-diff.patch` |
| 2 | 隔离副本树一致性校验 | Python 逐文件计算 Git blob SHA-1 对照 `ls-tree -r 62809ee1` | `0` | `checked=150 missing=0 mismatches=0 extra=0`（测试前与测试后各核 1 次） | 见下节清理核实 |
| 3 | Zod 键序与调用图静态扫描 | `node -e` 验证 `device.control` 键序标准化；`grep` 审计 `requestCandidate`/`agent.run`/`acknowledge`/`localKey` | `0` | Zod 键序确定一致；`requestCandidate` 仅由 `src/lease.ts:153` 唯一调用 | 见第三、四节 |
| 4 | 严格 TypeScript 类型检查 | `(cd repo-rev1 && pnpm check)` | `0` | `tsc --noEmit` 零错误 | `rev1-evidence/tsc-check.log` |
| 5 | 正常 vs 暂停/解绑/断开多态动态验证 | `node rev1-evidence/verify-s05-dual-state.mjs` | `0` | `passed=7 failed=0`；10 次预期替身启动，暂停/解绑/断开三态均 0 替身启动、0 误写、10 项确定性操作全可用 | `rev1-evidence/dual-state.log`、`rev1-evidence/dual-state-results.json` |
| 6 | 对抗边界动态探针 | `node rev1-evidence/verify-s05-adversarial-probes.mjs` | `0` | `passed=4 failed=0`（忽略 SIGTERM 迟答丢弃、gen1 跨 pause→resume 到 gen3 拒交、受托批准跨代失效与禁止自批、凭据权限/符号链接/硬链接与可写/运行时篡改 helper 拒接） | `rev1-evidence/adversarial-probes.log`、`rev1-evidence/adversarial-probes-results.json` |
| 7 | `bind` 回滚原子性与孤儿令牌文件观察复证 | `node rev1-evidence/verify-bind-rollback-obs.mjs` | `0` | DB 100% 原子回滚，原键重试成功；确认留下 1 个不可用孤儿 `device-<uuid>.token` 文件（非阻断观察 OBS-1） | `rev1-evidence/bind-rollback-obs.log` |

---

## 三、S05 开工查重独立复核表（全部 45 个变更文件）

全部 45 个变更文件已逐文件核对差异（见 `rev1-evidence/frozen-diff.patch`），分布为：
- 产品源码与契约（16 文件）：`packages/contracts/index.ts`、`src/{agent,api,approval,assisted,binding,device,lease,mcp,native,revision,schema,server,service,storage}.ts`、`README.md`
- 前端界面（5 文件）：`web/{AgentSettings,DeviceSettings,EditDialog,Workspace}.tsx`、`web/style.css`
- 已有测试/核账适配与 S05 新增测试（24 文件）：`tests/{b02,b03,b041,b042,b043,b043-confirm,b043-recovery,wal-legacy}-upgrade.ts`、`tests/{b041,b042,b043}-audit.ts`、`tests/b043-{browser-observer,cancel.test,extra.test,legacy,mixed-r2.test,r1.browser,browser}.ts`、`tests/driver.ts`、`tests/wal{,-shutdown}.test.ts`、`tests/s05{.test,.browser,-upgrade}.ts`

| 查重项 | 核查内容 | 判定 | 核实依据（文件与行号） |
| --- | --- | --- | --- |
| ① 原生 CLI 能力未复制 | 未复制 Claude Code `stop`/后台会话、Codex `remote-control`/`queue`、agy `remote-control`/`pair`/`unpair`、Gemini CLI 会话管理 | **通过** | 全量 diff 关键词扫描与源码精读确认：仅沿用既有 `src/native.ts` 的 Claude Code `--print` 非交互单次结构化调用（`--no-session-persistence --bare --restricted --tools ''`）；取消在途仅通过 `AbortSignal` 向本次 `execFile` 一次性子进程发 `SIGTERM` 并在站内标记租约取消（`src/native.ts:61`、`src/lease.ts:118-122`），不调用也不复制任何 CLI 的会话/停止/配对/远控/队列命令 |
| ② 未自建重复基础设施或语义引擎 | 未自建通用进程池、通用后台调度队列、远程配对、模型路由、本地正则/关键词/词典语义推断或第二套语义审计器 | **通过** | 新增 3 个后端模块仅负责单机设备凭据（`src/binding.ts`, 30L）、本机状态与控制事件（`src/device.ts`, 115L）与租约门禁/续租/提交（`src/lease.ts`, 174L）。无进程池、无任务队列、无远程配对协议、无模型路由。全部新增/既有正则仅用于 UUID/hex64/`requestKey`/路径字符白名单与静态资源路径校验，零语义关键词/词典/规则推断 |
| ③ 无改名搬迁掩藏重复实现 | `git diff -M -C` 与全目录结构核对 | **通过** | `git diff -M -C --name-status` 显示 45 个变更全部为 `M`（38 个）与 `A`（7 个：`src/{binding,device,lease}.ts`、`web/DeviceSettings.tsx`、`tests/s05{.test,.browser,-upgrade}.ts`），0 个 `R`/`C`，无搬迁伪装 |
| ④ `requestCandidate` 唯一受控入口 | `src/assisted.ts` 与 `src/revision.ts` 进入 `requestCandidate` 的全部路径均经 `src/lease.ts` 统一受控，无绕过入口 | **通过** | `grep` 全仓调用图确认：`agent.run` 仅在 `src/agent.ts:48`（`requestCandidate`）调用；`requestCandidate` 仅在 `src/lease.ts:153`（`runLeased`）唯一调用且处于 `BEGIN IMMEDIATE` 门禁 `check(db, lease)` 之后；`src/assisted.ts`（覆盖 `organize`/`choose`/`review`/`continue`/`shorten`/`ask`）与 `src/revision.ts`（覆盖 `rewrite`）均先 `claim()` 再 `runLeased()` 并在交付/确认/审批环节统一校验 `submit()` 与 `currentResult()`；此外 `src/native.ts:113-116` 亦强制要求 `permit` 且拒绝越代调用 |
| ⑤ `src/native.ts` 隔离范围与 `apiKeyHelper` 边界 | 可执行文件与认证程序指纹绝不充当机主身份或设备已确认凭证 | **通过** | `src/native.ts:79-83` 严格限制 `executable`/`helper` 仅来自服务端启动环境变量、均为绝对路径、普通文件、不可被组/他用户写且可执行，`helper` 字符白名单 `/[^A-Za-z0-9_./-]/u` 禁止空格/参数/shell 展开；`print()` 使用独立临时 `cwd`/`HOME`/`TMPDIR`、`PATH=/usr/bin:/bin`、`shell:false`、剥离 `BC_*`/令牌环境变量且屏蔽 stderr/路径错误。`identity(executable, helper)` 仅用于账号级 `agent_consent` 匹配与防篡改检测（`current()`）；机主身份仅由 `identify(db, token) === local_device.owner` 判定（`src/device.ts:80-83`），设备确认仅由 `watch(db)` 核对本机私有 32 字节随机文件 `localKey(db, device.id) === device.credential` 后写入（`src/native.ts:107-110`、`src/binding.ts:21-29`）。实测 `inert-auth-helper` 全程从未被 BotCamp 直接执行 |
| ⑥ 账号授权开关与设备暂停严格分离 | `web/AgentSettings.tsx`/`src/agent.ts` 与 `web/DeviceSettings.tsx`/`src/device.ts` 职责隔离 | **通过** | `agent_consent` 按 `owner` 维度独立存表，停用仅撤销本账号 `agent_calls`/`revision_previews`/`revision_jobs`（`src/agent.ts:84-99`），不改动 `local_device`；`local_device` 为全站单机控制表，暂停/解绑阻断全站所有账号新派发（`src/lease.ts:34-36`），不改动各账号 `agent_consent`。UI 上 `<DeviceSettings>` 作为独立区域嵌入「助手设置」弹窗顶部，与下方「Claude Code 授权开关」分段展示。动态验证 `03` 与 `07` 已实证双方互不覆盖 |
| ⑦ 站点解绑仅撤销本站设备关系 | 不触碰用户外部 CLI 会话或系统配对 | **通过** | `src/device.ts:56-59` 解绑仅将 `local_device.state='unbound', credential=NULL, generation=generation+1, confirmed=NULL` 并记录 `device_events`，不执行任何外部进程、不触碰用户 `HOME` 或任何外部 CLI 配置/会话/配对文件；`web/DeviceSettings.tsx:89` 明确告知「解除本站绑定后，旧凭据和租约立即失效。不会解除其他客户端的配对。」 |

---

## 四、双轴静态代码审查与对抗边界审计

严格按双轴独立报告（不跨轴合并重排）：

### ## Standards

对照仓库已文档化标准（`AGENTS.md`、`tsconfig.json` strict + `noUncheckedIndexedAccess` + `erasableSyntaxOnly`、`README.md` 边界约定）及 Fowler 代码坏味基线逐文件审查 17 个核心文件：

- **文档化标准硬违规**：**0 条**（`pnpm check` 退出码 `0`；严格 TypeScript、共享 Zod 契约、无语义规则引擎、错误脱敏与最小上下文边界均符合项目文档规范）。
- **基线启发式与工程健壮性判断（非阻断观察，共 3 条）**：
  1. **[OBS-1 · 事务内文件系统副作用（非阻断）]** `src/device.ts:53`（`action === 'bind'`）与 `src/schema.ts:393`（`upgrade()`）在 `BEGIN IMMEDIATE` 提交前即调用 `provision(db)` 以 `writeFileSync(..., { flag: 'wx', mode: 0o600 })` 写入 `device-<uuid>.token`。若随后发生事务回滚（例如 `src/device.ts:93` 临时会话过期或 `INSERT`/`COMMIT` I/O 异常），SQLite 事务完全回滚，数据库不残留半份状态且重试可正常生成新 UUID，但磁盘站点目录会遗留一个未被引用的孤儿 `device-<uuid>.token` 文件（`rev1-evidence/verify-bind-rollback-obs.mjs` 已实证）。因该孤儿 UUID 不匹配 `local_device.id`/`credential` 且权限为 `0o600`，不可被利用或造成状态不一致，建议后续在 `catch`/回滚分支 `rmSync` 清理。
  2. **[OBS-2 · 写锁内同步 `execFile` 派发权衡（非阻断）]** `src/lease.ts:144-155` 在 `BEGIN IMMEDIATE` 事务内同步执行 `requestCandidate(...)`（其首个 `await` 之前完成 `mkdtempSync`、`statSync`、`execFile` 派生子进程与 `stdin.end`），随后立即 `COMMIT` 再 `await running`。此设计彻底消除了“检查 `active` 状态与启动子进程之间”的 TOCTOU 窗口，但写锁持有时间包含单次 `fork/exec` 系统调用开销；在高并发大量同时派发场景下可能增加 `SQLITE_BUSY` 竞争，应结合正式 1,000 并发压测指标观察（非静态阻断）。
  3. **[OBS-3 · 轻度代码重复（Fowler Duplicated Code 启发式，非阻断）]** `web/EditDialog.tsx:50,98,346-347` 三处重复列举设备/连接可重试错误码数组 `['disconnected','paused','unbound']`；`src/lease.ts:81-86` 与 `src/revision.ts:593-597`、`src/agent.ts:91-98` 存在结构相近的三表作废更新（因 `expires` 哨兵语义不同而分离，可接受）。

### ## Spec

对照 `S05-设备暂停立即阻断派发.md`、`验收记录.csv` 第 69–75 行、`team/当前任务.md` 及 `prep/s05/01`–`02`（含 `msg-redacted` 附记）逐项核对：

- **(a) 原卡要求缺失或仅部分实现**：**0 条**。
  - **站点受理 vs 执行端确认先后与防伪造**：`device.control` 仅接受 `pause|resume|unbind|bind|cancel`，无任何客户端可调用的确认接口（`packages/contracts/index.ts:46-50`）；每次状态切换必将 `confirmed=NULL` 并递增 `generation`（`src/device.ts:65-67`）；仅私有 `acknowledge()`（唯一调用点 `src/native.ts:110`）在核验 `localKey(db, id) === credential` 与 `identity === id` 且 `WHERE id=? AND generation=? AND state=? AND credential=? AND confirmed IS NULL` 精确匹配时才写入确认与 `device_events('confirmed')`。`device.status` 与 `/api/v1/health` 均只读，绝不伪造确认；UI 明确展示「站点已受理」与「等待设备确认 / 设备已确认」，绝不宣称本地程序已杀死（`web/DeviceSettings.tsx:74-78,97-98`）。
  - **五处关键边界（领取/续租/提交/确认/审批）竞态与代次穿透防护**：
    - 领取（`claim`）：在 `BEGIN IMMEDIATE` 下校验 `device.state === 'active'`、`localKey`、`reservation`、并写入 `device_leases` 后立即全量执行 `check()`；若拒绝则整个事务 `ROLLBACK`（`src/assisted.ts:145`、`src/revision.ts:415,522`），无残留记录也不取代旧预览。
    - 派发前终检（`runLeased`）：再次 `BEGIN IMMEDIATE` + `check()`，并将同步子进程启动序列化在锁内，杜绝 `claim` 后、`spawn` 前插入暂停的漏派。
    - 续租（`heartbeat`）：300ms 轮询 `cancelled` 触发 `AbortController`（发 `SIGTERM`），每 2s 在 `BEGIN IMMEDIATE` 下完整复查 `check()`（含身份会话、设备状态、设备 ID 与代次、本机凭据、租约令牌与未取消未过期、调用绑定摘要、账号同意代次、`lease.authorized()` 业务重授权），任一失权即置 `lease.retired` 并写 `renew-denied`，不再续租。
    - 提交（`submit`）与确认/交付（`currentResult`）：提交写入前在 `BEGIN IMMEDIATE` 内再次调用 `check()`，失权/暂停/取消/解绑/过期/换代一律拒交并由 `finally` 落 `discarded` 且清理 `agent_calls`/`revision_jobs`/`revision_previews`；已就绪候选在交付/确认（`src/assisted.ts:176`、`src/revision.ts:143,437`）与受托审批（`src/approval.ts:32`）均调用 `currentResult(db, callId)` 要求 `d.id=l.device AND d.generation=l.generation AND d.state='active' AND l.cancelled IS NULL` 且 `localKey` 有效，彻底阻断旧代次候选在暂停或恢复新代次后冒充交付。
    - 审批（`ownerDecision`）：`grant.preview`/`grant.decide` 仅允许 `owners` 执行，受托助手 `writer`/`reader`/`none` 无法代批；`grant.preview` 含 `PRAGMA data_version` 最多 3 次防陈旧 WAL 快照复检。
  - **双进程确认粒度核对说明（符合单机单设备原卡规格，非缺陷）**：当同机双服务进程 A、B 均启用 `nativeAgent.watch(db)` 时，先观察到新代次的进程更新自身内存门禁 `applied` 并写入 `local_device.confirmed`，另一进程在下一轮 750ms 轮询同步自身 `applied` 门禁；而在 `device.control` 提交后的第 0 毫秒起，另一进程在 `claim`/`launch`/`renew`/`submit` 全部直接以 `BEGIN IMMEDIATE` 读 SQLite 权威 `local_device` 表，故零跨进程新派发泄漏。
  - **SQLite 事务与回滚一致性**：全部核心路径无 `await` 跨越事务边界；`device.status` 含 `PRAGMA data_version` 二次身份校验防止跨连接并发注销导致陈旧 WAL 快照读；`upgrade()` 在 `BEGIN IMMEDIATE` 内执行 schema 9→10 迁移并保留已就绪 `agent_calls` 为首代 `submitted`、不给旧 `processing` 补发租约或二次执行。
  - **权限隔离、脱敏与防泄密**：非机主与受托助手调用 `device.status`/`device.control` 统一 `403 forbidden`（且早于 `request_key` 查重，零键存在性泄露）；`device.status` 与 `device_events` 仅含设备/调用 UUID、代次、时间戳与状态枚举，不含业务正文、令牌或凭据原文；`device_leases.token_digest` 与 `local_device.credential` 仅存 SHA-256 摘要；`localKey()` 强制 `O_NOFOLLOW`、`isFile`、`nlink===1`、`size===32`、`uid===getuid()`、`mode&0o077===0`；错误输出统一映射受限错误码，不泄露路径、stderr 或堆栈。
- **(b) 范围外多实现（Scope Creep）**：**0 条**。未引入多机发现、扫码配对、通用队列、进程池、模型路由或语义规则。
- **(c) 疑似实现错误**：**0 条**。

**双轴审查一行汇总**：Standards 轴共 0 项硬违规、3 项非阻断观察（最需关注项：OBS-1 `bind`/`upgrade` 事务回滚后残留未引用 `device-<uuid>.token` 孤儿文件）；Spec 轴共 0 项缺失/越界/错误（无阻断问题）。

---

## 五、正常助手 vs 暂停/解绑/断开多态动态验证结果

独立脚本位于 `rev1-evidence/verify-s05-dual-state.mjs` 与 `rev1-evidence/verify-s05-adversarial-probes.mjs`，使用真实 `src/setup.ts` 建站与真实双进程 `src/server.ts`（默认 SQLite WAL，全程未手工执行 `PRAGMA journal_mode=WAL`），配合外层 `sandbox-exec (deny network*)` 无网无密钥进程替身及独立见证日志 `witness.ndjson`、独立只读 SQLite 快照校验。

### 1. 正常助手态（设备 `active` + 机主已授权助手）
- 默认建站与启动后：`journal_mode=wal`、`user_version=10`、`integrity_check=ok`、`foreign_key_check=[]`；机主 `a` 初始 `generation=1` 经真实适配器回报 `confirmedAt >= acceptedAt`；`inert-auth-helper` 从未被 BotCamp 直接执行。
- 全 7 条助手派发路径（跨进程 A/B 交替发起，覆盖 `src/assisted.ts` 6 路与 `src/revision.ts` 1 路）均成功交付：
  - `task.submit (action='organize')`、`task.review`、`task.choose (targets)`、`task.continue (preview→confirm)`、`task.shorten (preview→confirm)`、`task.revise (phase='ask')`、`task.revise (mode='rewrite', preview→confirm)`。
- 独立见证核对：`witness.ndjson` 记录精确 7 次启动（顺序与操作类型 100% 吻合），`device_leases` 同步增长 7 条（均 `outcome='submitted'`、`generation=1`）；环境变量不含 `BC_*`/`TOKEN`/`API_KEY`，`HOME === cwd`。

### 2. 暂停 / 解绑 / 断开三态对比矩阵

| 验证维度 | 态 A：设备暂停（`paused`，双进程含未确认窗口） | 态 B：设备解绑（`unbound`） | 态 C：断开/缺助手配置（`active` 但无 env 及非法 helper） |
| --- | --- | --- | --- |
| 需派发 7 路助手操作（HTTP） | 7/7 明确拒绝 **`409 paused`** | 7/7 明确拒绝 **`409 unbound`** | 7/7 明确拒绝 **`503 disconnected`** |
| 业务 CLI & stdio MCP 跨入口复核 | CLI `organize` 退出码 1 (`paused`)；MCP `rewrite` `isError=true` (`paused`) | CLI `organize` 退出码 1 (`unbound`)；MCP `rewrite` `isError=true` (`unbound`) | CLI `organize` 退出码 1 (`disconnected`)；MCP `rewrite` `isError=true` (`disconnected`) |
| 拒派期间替身启动增量 | **0** | **0** | **0** |
| 拒派期间业务/调用/租约 13 张表行数与哈希变化 | **全部 0 变化**（零误写、零隐藏回退） | **全部 0 变化**（零误写、零隐藏回退） | **全部 0 变化**（零误写、零隐藏回退） |
| `task.submit (action='save')` 原样保存 | **可用**（V1 精确保存） | **可用**（V1 精确保存） | **可用**（V1 精确保存） |
| `task.append` 追加正文 | **可用**（V2 生成） | **可用**（V2 生成） | **可用**（V2 生成） |
| `task.note` 补充资料 | **可用** | **可用** | **可用** |
| `task.read` 读新旧历史（含非本人拒读） | **可用**（`a` 可读新旧历史，`b` 得 `403 forbidden`） | **可用**（解绑前历史完整保留，`b` 得 `403 forbidden`） | **可用**（`b` 得 `403 forbidden`） |
| `task.download` 下载正文 | **可用**（字节精确匹配） | **可用**（字节精确匹配） | **可用**（字节精确匹配） |
| `task.finalize` 个人定稿 | **可用**（generation=1） | **可用**（generation=1） | **可用**（generation=1） |
| `task.compare` 版本对比 | **可用**（返回 `compared` + diff） | **可用**（返回 `compared` + diff） | **可用**（返回 `compared` + diff） |
| `task.revise (mode='replace', literal=true)` 逐字替换 | **可用**（`engine='direct'`，V3 交付） | **可用**（`engine='direct'`，V3 交付） | **可用**（`engine='direct'`，V3 交付） |
| `device.status` 状态读取 | **可用**（`a` 200，`b`/`writer` 403；无适配器下多次轮询+`/health` 仍 `confirmedAt=null`） | **可用**（`state='unbound', hasCred=0, confirmed=null`；`b`/`writer` 403） | **可用**（`a` 200，`b`/`writer` 403；暂停后无适配器保持 `confirmedAt=null`） |
| `device.control` 控制写入 | **可用**（HTTP/CLI/MCP 乱序 JSON 键重放原回执等价；异载荷 `409 conflict`；`b`/`writer` 403） | **可用**（直恢 `409 conflict`；`bind` 建新 ID 与新凭据并保持 `paused`；旧键文件恢复报 `503 disconnected`；换回新键恢复 gen5 可新派发） | **可用**（缺助手时 `pause`/`resume` 正常受理；含 shell 元字符 `apiKeyHelper="$TMPDIR/bad helper;id"` 拒接为 `available:false`） |
| 确定性 10 项操作期间替身启动增量 | **0** | **0** | **0** |

### 3. 专项对抗探针结果（`verify-s05-adversarial-probes.mjs`）
1. **忽略 `SIGTERM` 的在途子进程迟答拒交（`probe-1`）**：子进程捕获并忽略 `SIGTERM` 且延迟 1.5s 返回合法 JSON，经 `device.control cancel` 后仍被 `submit()` 拒交（`403 forbidden`），`receipts=0`，`device_leases.outcome='discarded'`。
2. **gen1 在途改写跨越 `pause (gen2) → resume (gen3)` 迟答拒交（`probe-2`）**：在 gen1 改写子进程尚未返回前即执行暂停并立即恢复到 gen3，gen1 迟答返回时被拒（`409 stale`），`revision_jobs.state='failed', replacement=NULL`，`revision.status` 返回 `stale`，零旧代次穿透。
3. **受托已批准候选跨暂停/恢复失效与禁止代批（`probe-3`）**：`writer` 尝试自批 `grant.decide` 报 `403 forbidden`；机主批准 gen3 候选后执行 `pause (gen4) → resume (gen5)`，`writer` 凭原已批 `previewId` 确认报 `409 stale`，`versions` 计数维持 `1`。
4. **设备凭据与 `apiKeyHelper` 加固探针（`probe-4`）**：`device-<id>.token` 权限改为 `0o644`、创建硬链接（`nlink=2`）或改为符号链接（`O_NOFOLLOW`）均令 `claim()` 报 `503 disconnected`；组可写 `apiKeyHelper`（`0o775`）令 `agent.info.available=false`；运行中篡改 `apiKeyHelper` 内容令后续派发报 `503 disconnected`。
5. **授权开关与设备暂停独立性实证（`03` & `07`）**：设备暂停时账号 `a`/`b` 的 `agent.info.enabled` 仍保持 `true` 但派发均报 `409 paused`；设备活跃时仅 `a` 停用 `agent.configure(false)` 后，`a` 报 `503 disconnected`、设备仍保持 `active`、已授权账号 `b` 仍可正常派发成功。

---

## 六、发现分类汇总

### 阻断缺陷
- **无（0 项）**。

### 非阻断观察（不阻断签收，单列留档）
1. **OBS-1（`src/device.ts:53`、`src/schema.ts:393`）**：`bind` 或 schema 10 升级事务若在 `provision(db)` 写盘后回滚，SQLite 原子回滚且重试正常，但会在站点目录遗留 1 个不可用的孤儿 `0o600` 文件 `device-<uuid>.token`（已用 `verify-bind-rollback-obs.mjs` 复证）。
2. **OBS-2（`src/lease.ts:144-155`）**：`runLeased` 为消除 `check` 与 `execFile` 之间的 TOCTOU 窗口，在 `BEGIN IMMEDIATE` 写锁内完成同步 `mkdtempSync` + `execFile` 派生与 `stdin.end`；功能正确性严密，高并发派发锁竞争表现需由正式 1,000 并发压测实测确认。
3. **OBS-3（`web/EditDialog.tsx:50,98,346-347`）**：可重试设备/断开错误码列表在组件内 3 处重复字面量声明，可后续提取常量（无功能影响）。

### 缺证项（本 `s05-rev1` 任务范围内）
- **无（0 项）**；本任务清单 3 大项已全部完成并留存原始日志与脚本证据。

---

## 七、真实层、替身层与未测边界分列声明

1. **真实业务与持久化层（本次 `s05-rev1` 已实测）**：Mac mini 本机回环隔离站点（单/双服务进程共享真实 `src/setup.ts` 初始化的默认 SQLite WAL）、真实 HTTP / 业务 CLI (`src/cli.ts`) / 受限 stdio MCP (`src/mcp.ts`) 入口、真实设备绑定凭据/代次/租约状态机、账号授权开关与 10 项非派发确定性操作。
2. **协议与进程替身层（本次 `s05-rev1` 已实测，仅证协议与控制链路）**：外层 macOS `sandbox-exec (deny network*)` 禁网无密钥可执行替身及惰性失败 `apiKeyHelper`，验证子进程派发参数/环境隔离、延迟返回、忽略 `SIGTERM` 迟答拒交、精确调用计数与零隐藏回退；**不代表**真实外部大模型质量或真实云端凭据通过。
3. **本任务明确未测边界（不代签）**：
   - 本切片由其他复核员/常驻 QA 承担的项：完整 `pnpm test` 全量无界面与浏览器（桌面 1440 / 窄屏 375 触控模拟）回归、父版 `98e7166a` 升级与隔离回退演练、`S05-R01` 同步突发与 1,000 并发持续 60 秒独占压测及三源逐笔核账。
   - S05 原卡明确不做的项：真实外部 LLM 推理质量与计费、真实云端/CLI 登录凭据、多机发现与远程扫码配对（S18）、物理真机（iOS/Android）触控、云端 PostgreSQL 部署。

---

## 八、证据路径与清理核实

### 证据文件清单（`../../s05-62809ee1-macmini/rev1-evidence/`）
- `REPORT.md`：本结构化报告
- `frozen-diff.patch`：冻结提交 `98e7166a..62809ee1` 全量 45 文件差异（2533 行）
- `tsc-check.log`：`pnpm check`（`tsc --noEmit`）原始输出（退出码 0）
- `verify-s05-dual-state.mjs`、`dual-state.log`、`dual-state-results.json`：正常/暂停/解绑/断开多态动态验证脚本与原始结果（7/7 通过）
- `verify-s05-adversarial-probes.mjs`、`adversarial-probes.log`、`adversarial-probes-results.json`：对抗边界动态探针脚本与原始结果（4/4 通过）
- `verify-bind-rollback-obs.mjs`、`bind-rollback-obs.log`：`bind` 回滚原子性与孤儿文件观察复证脚本与原始输出

### 资源与隔离清理核实
- 所有测试临时目录（`tmp-dual-state-*`、`tmp-probes-*`、`tmp-bind-rb-*`）均已在脚本 `finally` 中自动删除。
- 所有自启测试进程与临时回环端口均已关闭，退出前复核 `ps` 与 `repo-rev1` 逐文件 SHA-1 一致性。
