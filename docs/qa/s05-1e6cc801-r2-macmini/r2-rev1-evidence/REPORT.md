# S05 第二轮独立复核 #1（r2-rev1）验收报告

## 基本信息与核验结论

- **复核角色**：`r2-rev1`（S05 第二轮独立复核 #1：增量/整卡双轴审查、开工查重复核与多态动态/对抗验证）
- **配置档位**：`model=gemini-4-neon`、`effort=xhigh`
- **唯一冻结提交**：`1e6cc8016600d233459b68fcaac7034bc1840cad`
  - 唯一父提交：`62809ee1a0f71cab17e99e49abbfd48982d1f466`
  - 树对象：`7b678e19a4bbe0d6145aa00a5f70aa863321f0b5`
  - 开工基线：`98e7166a190db83f119c0b7f0bfc030d76882893`
- **隔离工作副本**：`../../s05-1e6cc801-r2-macmini/repo-r2-rev1`（全程只读，经 `git-mirror.git` 树校验 `TRACKED_DIFF_LINES=0`、`UNTRACKED_LINES=0`）
- **运行环境**：macOS（Mac mini），Node `v24.23.0`，pnpm `10.34.9`，本机回环 `127.0.0.1` + 默认 SQLite WAL（schema 10）+ `/usr/bin/sandbox-exec (deny network*)` 无网无密钥进程替身
- **总体结论**：**通过（PASS）** — **0 阻断项**；静态检查（`pnpm check` 退出码 0）、双轴代码与开工查重复核全部通过；全新隔离动态与对抗实测合计 **259/259 断言通过**（主套件 239/239 + 补充对抗套件 20/20，退出码均为 0），全部临时目录与进程已彻底清理。

---

## 一、增量与整卡差异及开工查重复核

### 1.1 增量差异核实（`62809ee1..1e6cc801`）

- 变更统计：`tests/b042.browser.ts | 3 +++`（1 file changed, 3 insertions(+), 0 deletions(-)）。
- 具体 3 行新增：
  1. L14：`+import { initialObservation } from './b043-browser-observer.ts'`
  2. L85：`+    await initialObservation(site.db)`（`S16-A1/A4` 登录空账号后、采基线断言前）
  3. L379：`+  await initialObservation(site.db)`（`F50/F53` 进入工作区后、`const baseline = inspect()` 前）
- **判定**：未修改任何产品运行时代码（`src/`、`web/`）、契约（`packages/contracts/index.ts`）或文档，亦未删除或放宽任何既有业务/账本断言；仅对齐与 `tests/b043.browser.ts`、`tests/b043-r1.browser.ts` 相同的启动初期本机确认观察时序。
- 原始证据：`git-incremental-diff.log`、`git-commit-chain.log`、`repo-tree-verify.log`。

### 1.2 整卡全量差异（`98e7166a..1e6cc801`）与开工查重双轴审查

> **事实校准（文件计数）**：`98e7166a..62809ee1` 共变更 **45** 个文件；`1e6cc801` 新增改动 `tests/b042.browser.ts` 1 个文件，因此 `98e7166a..1e6cc801` 整卡实际变更 **46** 个文件（`1337 insertions(+), 185 deletions(-)`）：
> - 文档与契约（2）：`README.md`、`packages/contracts/index.ts`
> - 服务端源码（14，含 3 新增）：新增 `src/binding.ts`、`src/device.ts`、`src/lease.ts`；修改 `src/agent.ts`、`src/api.ts`、`src/approval.ts`、`src/assisted.ts`、`src/mcp.ts`、`src/native.ts`、`src/revision.ts`、`src/schema.ts`、`src/server.ts`、`src/service.ts`、`src/storage.ts`
> - 前端源码（5，含 1 新增）：新增 `web/DeviceSettings.tsx`；修改 `web/AgentSettings.tsx`、`web/EditDialog.tsx`、`web/Workspace.tsx`、`web/style.css`
> - 测试与核账工具（25，含 3 新增）：新增 `tests/s05.test.ts`、`tests/s05.browser.ts`、`tests/s05-upgrade.ts`；修改其余 22 个既有测试/升级/核账文件（含 `tests/b042.browser.ts`）。

对照 `AGENTS.md`、`team/当前任务.md`、`prep/s05/INDEX.md`（含 `msg-redacted` 附记）、`01`/`02` 及 Lead 开工查重日志（`S05-开工查重-98e7166a/cli.log`、`subcommands.log`），逐项核实如下：

| 审查维度 | 核实结果 | 代码与静态扫描依据 |
|---|---|---|
| **无新增本地 Agent CLI 重复能力** | **通过** | 未复现 Claude Code `stop`/后台会话管理、Codex `remote-control`/`queue`、agy `remote-control`/`pair`/`unpair`、Gemini CLI 会话管理；未引入进程池、任务队列、远程配对或模型路由（`static-dedup-audit.log` 关键词扫描 0 命中）。 |
| **无语义正则/词典/关键词推理** | **通过** | 整卡生产差异（`src/`、`packages/`、`web/`）唯一新增正则为 `src/binding.ts:9` 的 `/^[0-9a-f-]{36}$/`（仅校验 `device-<uuid>.token` 文件名格式防路径穿越）；0 意图分类、0 词表/句式代答、0 第二套语义审计规则。 |
| **无改名搬迁掩藏重复实现** | **通过** | `git diff --summary -M10% -C10% 98e7166a..1e6cc801` 确认 **0 重命名（R）、0 复制（C）、0 删除（D）**，仅 7 个新增文件与 39 个原位修改文件。 |
| **`requestCandidate` 唯一受控于 `src/lease.ts`** | **通过** | 全局检索确认 `requestCandidate` 仅定义于 `src/agent.ts:45`，唯一调用点为 `src/lease.ts:153`（`runLeased` 在 `BEGIN IMMEDIATE` 中重验 `check(db, lease)` 后同步拉起）；`agent.run` 仅由 `src/agent.ts:48` 调用；`execFile` 仅存在于 `src/native.ts`。`src/assisted.ts`（`organize`/`choose`/`continue`/`shorten`/`ask`/`review` 6 路）与 `src/revision.ts`（`rewrite` 1 路）全部经 `claim()` → `runLeased()` → `submit()` 受控。 |
| **`src/native.ts` 隔离边界严格** | **通过** | 仅接受绝对字面路径，helper 严格限制 `/[^A-Za-z0-9_./-]/u` 拒绝空格/参数/shell 展开；`stampFor` 以 `realpathSync.native` + 常规文件 + `(mode & 0o022n) === 0n` + `X_OK` + `[executable, realpath, dev, ino, size, mtimeNs, ctimeNs]` 计算指纹；子进程独立临时 cwd/HOME、清空环境变量（`PATH='/usr/bin:/bin'`、`NODE_V8_COVERAGE=undefined`）、`shell: false`、全套 Claude 隔离参数（`--bare --safe-mode --restricted --tools '' --no-session-persistence --disable-slash-commands --strict-mcp-config --no-chrome --permission-prompts none`）；`watch(db)` 仅凭本机 `localKey` 凭据回执确认，不以可执行指纹冒充机主身份，且不启动子进程探针；错误不泄露参数/输出/路径。 |
| **授权开关与设备暂停严格分离** | **通过** | `agent.info`/`agent.configure` 读写按账号隔离的 `agent_consent`；`device.status`/`device.control` 读写全站单例 `local_device`（仅 `local_device.owner` 可读可控）；暂停不改动 `agent_consent` 亦不自动取消在途 `device_leases`；`web/AgentSettings.tsx` 与 `web/DeviceSettings.tsx` 明确分区呈现且非机主只见「本机派发由机主控制。」而仍可管理自身账号授权。 |
| **解绑只撤销本站设备关系** | **通过** | `src/device.ts` 中 `action === 'unbind'` 仅在 SQLite 事务内将 `local_device` 置为 `state='unbound', credential=NULL, generation=generation+1` 并追加 `device_events`；不调用任何外部 CLI，不触碰外部目录/配置，且完整保留既有任务、版本、复核与回执历史；重绑（`bind`）生成新 `deviceId` 与新 `0o600` 32 字节密钥文件并保持 `paused` 待机主显式 `resume`。 |
| **状态与文案真实性（双轴核对）** | **通过** | `web/DeviceSettings.tsx` 在 `confirmedAt === null` 时仅显示「站点已受理」+「等待设备确认」，绝不伪报「设备已确认」或「本地程序已强杀/终止」；API 合同不暴露外部 `confirm` 控制动作（`acknowledge()` 仅为服务端内部执行适配器边界）。 |

---

## 二、独立静态检查与多态/对抗动态实测

### 2.1 类型检查（`pnpm check`）

- 命令：`source $BOTCAMP_ENV && cd ../../s05-1e6cc801-r2-macmini/repo-r2-rev1 && pnpm check`
- 退出码：`0`（`tsc --noEmit` 零错误零警告）
- 证据：`pnpm-check.log`

### 2.2 全新隔离双进程 SQLite WAL + `sandbox-exec (deny network*)` 动态多态实测

运行独立脚本 `qa-r2-rev1-dynamic.ts`（239/239 断言通过，退出码 0）与补充对抗脚本 `qa-r2-rev1-extra-probes.ts`（20/20 断言通过，退出码 0）。所有外层进程替身均经 `/usr/bin/sandbox-exec -p '(version 1) (allow default) (deny network*)'` 启动，每次拉起均在子进程内部实测外联 TCP 被 Seatbelt 返回 `EPERM`/`EACCES`（`networkBlocked: true`），并逐次校验环境变量脱敏（无 `BC_*`/`*TOKEN*`/`*KEY*`/`*SECRET*`、`HOME === cwd`）及全部隔离 CLI 标志。

#### A. 建站、默认 WAL 与正常态 7 路派发全通

- `node src/setup.ts` + 双独立 `node src/server.ts`（进程 A、进程 B 共享同一 `BC_DATA`），`GET /api/v1/health` 确认同站 ID，`PRAGMA journal_mode='wal'`、`user_version=10`、`integrity_check='ok'`、`foreign_key_check=[]`。
- 正常态（`active` gen1 已确认 + 授权开启）下跨进程 A/B、CLI、stdio MCP 实测 **7 路派发全部通过**：
  1. `organize`（`task.submit action='organize'`，HTTP 进程 B）→ `200 ok`
  2. `choose`（`task.choose targets=[...]`，HTTP 进程 A）→ `200 ok` 返回建议项
  3. `continue`（`task.continue preview→confirm`，进程 B 预览、进程 A 确认）→ `200 ok` V2 落库
  4. `shorten`（`task.shorten preview→confirm`，CLI 进程 A 预览、HTTP 进程 B 确认）→ `200 ok` V3 落库
  5. `ask`（`task.revise phase='ask'`，stdio MCP 进程 B）→ `200 ok` `readonly`
  6. `review`（`task.review`，HTTP 进程 B）→ `200 ok` `reviewed` 且 `citations=[0]`
  7. `rewrite`（`task.revise mode='rewrite' preview→confirm`，进程 A 预览、进程 B 确认）→ `200 ok` V4 落库
- 独立替身见证：精确 **7 次**拉起（每路 1 次，确认阶段 0 二次拉起），`networkBlockedAll = true`。

#### B. 暂停 / 解绑 / 断开三态矩阵（0 替身启动、0 误写、≥10 项确定性操作全可用）

| 状态 | 7 路派发返回 | 替身启动增量 | 数据库误写（8 张核心表） | 非派发确定性操作实测（12 项主链路 + 4 项只读诊断 = 16 项） | 关键专项核实 |
|---|---|---:|---:|---|---|
| **暂停态**（`paused` gen2） | 7/7 全部 `409 paused` | **0** | **0** | **16/16 全通**（0 替身启动） | ① 无适配器进程 A 受理后 `confirmedAt===null`；② 进程 B 立即全拒 7 路；③ HTTP/CLI/MCP 同键重放回执一致，非机主（`b`/`writer`/`reader`/`none`）跨三端全 `403 forbidden`；④ 适配器接入后 `device_events` 严序 `pause(seq=23) < confirmed(seq=24)` 且 `confirmedAt >= acceptedAt`。 |
| **解绑态**（`unbound` gen3） | 7/7 全部 `409 unbound` | **0** | **0** | **16/16 全通**（0 替身启动） | ① 模拟外部 `$HOME/.claude/external-sentinel.json` 原样未改；② `unbound` 下直接 `resume` 报 `409 conflict`；③ `bind` 生成全新 `deviceId`（gen4）且保持 `paused`，再经显式 `resume` 进 gen5 `active`；④ 已有历史与回执完整留存。 |
| **断开态 C1**：无适配器配置（`active` gen5 + 授权开） | 7/7 全部 `503 disconnected` | **0** | **0** | **16/16 全通**（0 替身启动） | 服务端未配 `BC_AGENT_CLAUDE` 时按断开处理，零静默回退。 |
| **断开态 C2**：账号撤权（`agent.configure enabled=false`） | 7/7 全部 `503 disconnected` | **0** | **0** | **16/16 全通**（0 替身启动） | 设备保持 `active` 而当前账号撤权，7 路全拒且确定性操作全通。 |

> 16 项非派发确定性操作清单（三态/四子态均逐一通过）：① `task.submit(action='save')`、② `task.list`、③ `chat.list`、④ `task.read`、⑤ `task.choose`（无 `targets` 手选目录）、⑥ `task.append`、⑦ `task.note`、⑧ `message.move`、⑨ `task.revise(mode='replace', literal=true)`（preview→confirm）、⑩ `task.compare`、⑪ `task.download`、⑫ `task.finalize`、⑬ `review.list`、⑭ `review.read`、⑮ `device.status`、⑯ `agent.info`。

#### C. 5 类对抗探针实测结果

| 对抗探针 | 覆盖路径与构造手法 | 实测结果 | 断言状态 |
|---|---|---|---|
| **探针 1：忽略 `SIGTERM` 迟答拒交** | 替身注册 `process.on('SIGTERM', ...)` 记录并忽略信号，延迟 2.4–2.6s 后输出合法 `structured_output` 并退出 0；分别实测 `src/assisted.ts`（`task.submit organize`）与 `src/revision.ts`（`task.revise rewrite`）。 | ① 取消后子进程尚未退出时，`device.status` 诚实报 `inFlight=1, cancelled=1, cancelRequested=true`（不伪称已杀死进程）；② 见证日志证实子进程收到并忽略了 `SIGTERM` 且照常吐出结果；③ 服务端在提交事务拒交（`403 forbidden`），0 回执/0 任务/0 版本、`device_leases.outcome='discarded'`、`agent_calls.state='cancelled', proposal=NULL`、`revision_jobs.state='failed', replacement=NULL`；④ 原键重放及 `revision.status` 均报 `409 stale`，0 二次启动。 | **通过** |
| **探针 2：`gen1` 跨 `pause→resume` 到 `gen3` 拒交** | ① 快切在途（<1.5s 未触续租）：`gen1` 在途 `organize` 跨 `pause(gen2)→resume(gen3)` 后在 `gen3` 吐出有效结果；② 慢切在途（暂停停留 2.4s 触 `heartbeat` `renew-denied`）：`gen1` 在途 `rewrite` 与 `organize` 跨 `pause(gen2)→resume(gen3)` 后吐出有效结果；③ `gen1` 已就绪 `continue`/`rewrite` 预览在 `gen3` 确认。 | ① 暂停时不自动取消在途（`inFlight=1, cancelled=0`）；② 快切在途 `gen1` 迟答被 `submit` 拒交（`409 stale`），慢切在途 `gen1` 触发 `device_events(renew-denied, paused)` ≥2 条并在 `gen3` 拒交（`409 paused`），全部 `outcome='discarded'`、`proposal=NULL`/`replacement=NULL`；③ `gen1` 已就绪 `continue`/`rewrite` 预览在 `gen3` 确认及 `revision.status` 均报 `409 stale`；④ `gen3` 新发起的 `organize` 正常交付且 `device_leases.generation=3`。 | **通过** |
| **探针 3：受托预批跨代失效** | 机主向 `writer` 签发 `continue`、`revise`、`shorten` 委托；`writer` 在 `gen1` 生成预览（不返回正文）；机主审阅并**预批** `continue` 与 `rewrite`（另留 1 笔 `shorten` 待批）；跨 `pause(gen2)→resume(gen3)` 后核验。 | ① `writer` 自批 `grant.decide` 报 `403 forbidden`；② 跨代到 `gen3` 后，`writer` 凭 `gen1` 已预批 `previewId` 确认 `continue` 与 `rewrite` 均报 `409 stale`，0 版本/0 回执写入；③ 机主在 `gen3` 查 `grant.preview({taskId})` 返回空列表 `[]`，查详情与调用 `grant.decide` 均报 `403 forbidden`。 | **通过** |
| **探针 4：凭据权限 / 软硬链 / helper 与可执行文件篡改拒接** | 依次注入：① `device-<id>.token` 改 `0o644`、建硬链（`nlink=2`）、替换为软链（`O_NOFOLLOW`）、截断为 31 字节、改写错密钥（派发与 `resume` 均测）；② `inert-helper` 与 `claude` 改 `0o775`、运行期改内容、运行期软链切目标；③ 启动期给 `BC_AGENT_CLAUDE_AUTH_HELPER` 传含空格参数、分号命令注入、相对路径；④ 伪造控制字段（`action:'confirm'`、`confirmed:true`、`actor:'a'`、缺 `callId` 的 `cancel`）。 | ① 全部设备密钥篡改项在派发与 `device.control(resume)` 均报 `503 disconnected`；② 全部 helper/可执行文件权限、内容、软链目标及非法路径均致 `agent.info` 降为 `available:false`、派发报 `503 disconnected`；运行期篡改 helper 后适配器拒绝确认新暂停（`confirmedAt===null` 持续 >1.2s）；③ 全部伪造控制字段报 `400 invalid`；④ 全程替身启动次数 **0**。 | **通过** |
| **探针 5：授权开关与设备暂停独立性** | 双账号 `a`（机主）、`b`（非机主）同开授权后双向切换验证。 | ① `a` 暂停设备后，`a`/`b` 的 `agent.info` 均保持 `enabled:true`，但双方派发均报 `409 paused`；`b` 调 `device.status` 报 `403 forbidden`，却可独立开关自身 `agent.configure`；`a` 恢复设备后免重授立即可派；② `a` 关自身 `agent.configure` 后，`device.status` 仍为 `active`，`a` 报 `503 disconnected` 而 `b` 正常派发成功；③ 对比在途：`a` 关自身授权立即置 `agent_calls.state='cancelled'`，而设备暂停不自动取消在途。 | **通过** |

---

## 三、分层结论：阻断项、非阻断观察与未测边界

### 3.1 阻断项（0 项）

本路（`r2-rev1`）静态双轴审查、开工查重复核与 259 项动态/对抗实测**未发现任何阻断缺陷**。

### 3.2 非阻断观察（1 项 · 文档计数口径校准，非产品缺陷）

1. **整卡变更文件计数口径**：派单描述写作「整卡 `98e7166a..1e6cc801` 全部 45 个变更文件」，实核为 `98e7166a..62809ee1` 共 45 个变更文件，叠加 `1e6cc801` 对 `tests/b042.browser.ts` 的 3 行新增后，`98e7166a..1e6cc801` 整卡实际共 **46** 个变更文件。该差异纯属提交增量计数更新，全部 46 个文件已逐一审查通过。

### 3.3 已实测层与未测边界分列（严禁跨层代签）

- **已实测 · 真实业务与持久化层**：本机回环双独立服务进程（`node src/server.ts`）共享默认 SQLite WAL（schema 10）、真实 HTTP / 业务 CLI / 受限 stdio MCP 入口、真实设备绑定/凭据文件/租约心跳/代次状态机/权限与审批持久化。
- **已实测 · 无网无密钥进程替身层**：经 macOS `/usr/bin/sandbox-exec (deny network*)` 强制禁网的外层合成进程（已于子进程内证实外联阻断与环境/参数隔离），仅证明控制链路、进程生命周期、信号与协议边界。
- **本路（`r2-rev1`）明确未测边界（由其他并行列或本卡不做范围覆盖，不代签）**：
  - 真实外部 LLM 推理质量、语义准确度、真实账号/OAuth 登录与计费；
  - 浏览器桌面鼠标与窄屏触控模拟界面回归（由其他复核列独立执行）、B00–B04.3 全量无界面/浏览器套件及历史 schema 升级链回归（由其他复核列独立执行）；
  - 独占 ≥1,000 在途并发持续 ≥60 秒正式压测与三源逐笔核账（由常驻 QA 独占压测列执行）；
  - 真实物理手机（iOS/Android）、多机发现与远程扫码配对（S18）、云端 PostgreSQL / 生产部署。

---

## 四、命令、退出码、证据文件清单与清理核实

### 4.1 关键执行命令与退出码

| 步骤 | 命令概要 | 退出码 | 原始证据文件 |
|---|---|---:|---|
| Git 身份/增量/整卡差异与树核验 | `git --git-dir=... cat-file / diff 62809ee1..1e6cc801 / diff 98e7166a..1e6cc801 / read-tree + diff` | `0` | `git-incremental-diff.log`, `git-commit-chain.log`, `git-full-45files-name-status.log`, `git-full-45files-stat.log`, `git-prod-diff.log`, `git-tests-other-diff.log`, `repo-tree-verify.log`, `repo-untracked.log` |
| 静态查重与边界扫描 | `grep requestCandidate / agent.run / execFile`, `git diff -M10% -C10%`, 正则与禁用关键词扫描 | `0` | `static-dedup-audit.log` |
| TypeScript 类型检查 | `source $BOTCAMP_ENV && cd repo-r2-rev1 && pnpm check` | `0` | `pnpm-check.log` |
| 主独立动态多态与 5 类对抗套件 | `source $BOTCAMP_ENV && node r2-rev1-evidence/qa-r2-rev1-dynamic.ts` | `0` | `qa-r2-rev1-dynamic.ts`, `dynamic-verify.log`, `dynamic-verify-results.json`（239/239 通过） |
| 补充对抗探针套件 | `source $BOTCAMP_ENV && node r2-rev1-evidence/qa-r2-rev1-extra-probes.ts` | `0` | `qa-r2-rev1-extra-probes.ts`, `extra-probes.log`, `extra-probes-results.json`（20/20 通过） |
| 源码只读完整性与资源清理核实 | 复核 `repo-r2-rev1` 树差异、检查 `$TMPDIR` 残余目录与 `ps` 残余进程 | `0` | `cleanup-verify.log` |

> 上述全部证据文件均位于：`../../s05-1e6cc801-r2-macmini/r2-rev1-evidence/`。

### 4.2 清理核实

- 主动态套件删除临时站点目录 `6` 个，残余 `0` 个（`CLEANUP_TEMP_ROOTS_DELETED 6 LEFTOVER 0`）。
- 补充对抗套件删除临时站点目录 `2` 个，残余 `0` 个（`CLEANUP_EXTRA_DELETED 2 LEFTOVER 0`）。
- 退出前全局核实（`cleanup-verify.log`）：
  - `repo-r2-rev1` 相对冻结树 `7b678e19a4bbe0d6145aa00a5f70aa863321f0b5`：`TRACKED_DIFF_LINES=0`、`UNTRACKED_LINES=0`（未触碰任何源码、首轮证据目录或 `../../../..`）。
  - `$TMPDIR` 中 `s05-r2-rev1-*` 残余目录：`RESIDUAL_TMP_DIRS=0 []`。
  - 系统进程中 `s05-r2-rev1` / `repo-r2-rev1` 残余进程：`RESIDUAL_PROCESSES=0`。
