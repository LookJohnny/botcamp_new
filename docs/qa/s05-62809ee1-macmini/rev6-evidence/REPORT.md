# S05 独立复核报告 #6（s05-rev6）：S05-A5 冻结版独立构建、全量回归与历史审计器兼容性核实

- **复核任务**：`task-redacted`（Dispatch `ctx-redacted`，角色 `s05-rev6`）
- **配置模型**：`gemini-4-neon` / `xhigh`
- **复核时间**：2026-12-22 20:18–20:39 +08:00
- **冻结基线核验**（源自只读镜像 `../../s05-62809ee1-macmini/git-mirror.git`）：
  - 冻结提交：`62809ee1a0f71cab17e99e49abbfd48982d1f466`
  - 父提交：`98e7166a190db83f119c0b7f0bfc030d76882893`
  - 冻结树哈希：`35cb63fac6b133b61854c42245fcaf54c1801f45`
  - 运行工具链：`node v24.23.0`、`pnpm 10.34.9`（命令前均执行 `source $BOTCAMP_ENV`）
- **专属隔离副本**：`../../s05-62809ee1-macmini/repo-rev6`（严禁修改产品源码；运行前与 `base` 逐文件比对无差异，运行后除预期 `dist/` 产物外 150 个文件 SHA-256 与运行前逐字节一致）
- **专属证据目录**：`../../s05-62809ee1-macmini/rev6-evidence`

---

## 一、总览裁决结论（依 S05-A5 原卡与 `msg-redacted` 口径）

| 核查维度 | 结论 | 关键实测计数与说明 |
|---|---|---|
| TypeScript 严格类型检查（`pnpm check`） | **PASS** | `EXIT_CODE=0`，0 错误 |
| 完整构建含 Vite 前端（`pnpm build`） | **PASS** | `EXIT_CODE=0`，515ms，产出 `dist/index.html` + CSS/JS 3 个产物 |
| 无界面全量回归（`pnpm test:headless`） | **PASS** | `EXIT_CODE=0`，**44 文件 / 708 用例：708 通过 / 0 失败 / 0 跳过 / 0 取消 / 0 todo**，覆盖 B00–B04.3、WAL、Network、S05 |
| 历史与 S05 升级脚本（`tests/*-upgrade.ts`，只读 `git-mirror.git`） | **PASS** | `EXIT_CODE=0`，**10 文件 / 113 用例：113 通过 / 0 失败 / 0 跳过**（含 `tests/s05-upgrade.ts` 1/1、全部 `b02`–`b043` 与 `wal-legacy` schema→10 升级） |
| 浏览器全量回归（`pnpm test:e2e` 与逐文件执行） | **存在 1 项回归测试适配缺陷 + 1 项隔离导出环境边界** | 1) 原生 `pnpm test:e2e` 在无 `.git` 导出副本中 **192/193 通过、1 失败**（`tests/network-legacy.browser.ts` 因无 `.git` 失败，属**测试环境/隔离导出边界**；传入只读 `GIT_DIR`/`GIT_WORK_TREE` 后 **1/1 通过**）；<br>2) **真实回归测试适配缺陷（产品仓冻结提交内）**：`tests/b042.browser.ts:344-401`（`F50/F53`）漏加 `await initialObservation(site.db)`，单文件独立运行 **5/5 必现失败**（`AssertionError [ERR_ASSERTION]: device_events: 1 !== 0`），低并发逐文件运行亦复现失败，仅在 `pnpm test:e2e` 全并发高负载下因浏览器启动超过 750ms 被偶然掩盖。 |
| 冻结提交全部测试与审计器差异审查（24 个 `tests/*` + `src/schema.ts`） | **PASS（除上述 `b042.browser.ts` 漏同步外无放宽/跳过/绕过）** | 逐行审查 1,270 行 diff：未发现放宽原有断言、跳过既有测试或绕过 schema v10 校验；多处断言实际增强（如 `wal.test.ts` 新增 3 项 schema-10 缺失阻断、`b043-browser-observer.ts` 严格校验 `device_leases`/`device_events` 轨迹）。 |
| 历史独立审计器 schema v10 篡改检出独立抽检 | **PASS** | `b041-audit.ts`（9/9）、`b042-audit.ts`（10/10）、`b043-audit.ts`（15/15），合计 **34/34 全部符合预期**（正常库 100% 通过、全部篡改/缺表/多表/降版/伪造日志/非法 witness 均精确失败报错，且 S05 暂停+取消在途改写后的库 `b043-audit.ts` 单库与 `--history-only` 均通过）。 |
| 仓库洁净度与进程/端口/临时文件清理 | **PASS** | `repo-rev6` 除 `dist/` 外 150 文件 SHA-256 零变更；0 残留 `repo-rev6` 进程、0 Playwright/Chrome 残留、0 监听端口、0 临时目录残留。 |

---

## 二、缺陷、环境边界与观察分层汇总

严格按照 `01-原卡七行与S05-R01判定基准.md` 分层，不将测试环境问题混同产品缺陷，亦不掩盖产品仓冻结提交内的测试回归适配缺陷：

### 1. S05-A5 回归测试适配缺陷（产品仓冻结提交 `62809ee1` 内遗漏，建议修补后再重跑确认）

- **缺陷标识**：`S05-A5-TEST-RACE-01`
- **对应条款**：`S05-A5`（按实际提交定位受影响的测试……构建、定向与全量回归全绿）
- **定位文件与行号**：
  - `tests/b042.browser.ts:344-401`（`F50/F53 · shared source, duplicate titles, stale reselect, long text, revoked live session`，基线快照在 L373，断言失败在 L401 `delta(baseline, inspect(), 0)` → `tests/b042-audit.ts:683`）
  - 同文件 `tests/b042.browser.ts:115`（`S16-A1/A4`）同样未显式等待 `initialObservation`，仅因前序 5 次界面建稿耗时长于 750ms 未触发。
- **最小稳定复现**：
  ```bash
  source $BOTCAMP_ENV
  cd ../../s05-62809ee1-macmini/repo-rev6
  node --test tests/b042.browser.ts
  ```
  - 独立连跑 5 次结果（完整日志见 `rev6-evidence/09-b042-browser-race-repro.log`）：**5/5 必现失败（100% 复现率）**，每次均在 `tests/b042.browser.ts:401` 报 `AssertionError [ERR_ASSERTION]: device_events`（`1 !== 0`）；在 2 并发逐文件矩阵跑批（`08-per-file-matrix.json`）中同样必现。
- **根因证据**：
  - S05 在 `src/native.ts:99-111` 新增 `nativeAgent.watch(db)`，每 `750ms` 轮询并将初始 `confirmed` 观察写入 `local_device.confirmed` 与 `device_events`（+1 行）。
  - 冻结提交在 `tests/b043.browser.ts:182`、`tests/b043-r1.browser.ts:82`、`tests/wal-shutdown.test.ts:60` 均显式补充了等待初始设备确认（`await initialObservation(site.db)`）后再抓基线快照，但**遗漏了 `tests/b042.browser.ts`**。
  - `F50/F53` 用例采用同步 `seed(dir)` 造数而非界面逐版建稿，单跑时 Chrome 登录在 `<750ms` 内完成，L373 `baseline = inspect()` 抓到 `device_events=0`，随后 750ms 定时器写入 `confirmed` 使 `device_events=1`，导致 L401 `delta(baseline, inspect(), 0)` 稳定失败。
- **实际影响定性**：
  - **非产品运行时逻辑缺陷**：产品本身无误写、无失权、无账本失真，且 `b042-audit.ts` 精确检测到了 `device_events` 行数增量。
  - **属冻结提交内既有回归测试适配不完整**：导致定向执行既有 B04.2 浏览器回归 `node --test tests/b042.browser.ts` 必现红灯（5/5 失败），仅在全并发 `pnpm test:e2e` CPU 高负载下偶然被拖慢掩盖。修补极小（在 `tests/b042.browser.ts` 取快照前调用 `await initialObservation(site.db)`）。

### 2. 测试设施 / 隔离导出环境边界（非产品缺陷）

- **现象**：在无 `.git` 元数据的隔离导出副本 `repo-rev6` 中直接运行 `pnpm test:e2e` 时，`tests/network-legacy.browser.ts:15` 失败 1 项，报错：
  `Command failed: git rev-parse --show-toplevel` / `fatal: not a git repository (or any of the parent directories): .git`（源自 `tests/b043-legacy.ts:28` `unpackRelease` 需解包历史 schema-7 提交 `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`）。
- **独立补证**：在不改动 `repo-rev6` 的前提下，仅通过只读环境变量 `GIT_DIR=../../s05-62809ee1-macmini/git-mirror.git GIT_WORK_TREE=../../s05-62809ee1-macmini/repo-rev6` 运行：
  - `tests/network-legacy.browser.ts`：**1/1 PASS**（1,224ms / 1,521ms，日志 `07-git-backed-legacy-and-s05-upgrade.log` 与 `08-per-file-matrix.json`）。
  - 全部 10 个 `tests/*-upgrade.ts`（均依赖 `git show`/`git archive` 解包历史版本）：**113/113 PASS**（0 失败，0 跳过）。
- **归类**：纯隔离导出目录无 `.git` 所致的环境边界，**不构成产品缺陷**。

### 3. 非阻断观察

- **构建告警（既有第三方依赖）**：`pnpm build` 存在 2 条来自 `node_modules/lucide-react@1.87.0` 的 `MODULE_LEVEL_DIRECTIVE ("use client")` 打包提示，属上游图标库在 Vite 8 / Rolldown 下的既有常规提示，构建退出码为 0。
- **`tests/s05.test.ts` 故障注入循环覆盖说明**：`tests/s05.test.ts:221-260` 针对在途心跳与迟到提交覆盖了 7 类故障（`expired`、`logout`、`grant`、`token`、`generation`、`epoch`、`pause`）；解绑后阻断新派发与旧密钥拒恢复已由 `tests/s05.test.ts:98-115` 覆盖，但该 7 项在途迟到循环本身未单列 `unbind` 枚举值（在途解绑+迟到回调留由 `s05-rev1`/`s05-rev2` 专项动态测试独立实测）。

---

## 三、完整命令、退出码与精确计数基线

| # | 执行命令（工作目录 `repo-rev6`，已 `source env.sh`） | 退出码 | 文件数 | 总测试数 | 通过 | 失败 | 跳过 | 跳过原因 | 原始日志路径 |
|---|---|---:|---:|---:|---:|---:|---:|---|---|
| 1 | `pnpm check`（`tsc --noEmit`） | `0` | — | — | — | — | — | 无 | `rev6-evidence/01-pnpm-check.log` |
| 2 | `pnpm build`（`pnpm check && vite build`） | `0` | — | — | — | — | — | 无 | `rev6-evidence/02-pnpm-build.log` |
| 3 | `pnpm test:headless`（`node --test tests/*.test.ts`） | `0` | 44 | 708 | 708 | 0 | 0 | 无 | `rev6-evidence/03-pnpm-test-headless.log` |
| 4 | 逐文件 `node --test --test-reporter=spec <file>`（全部 44 个 `tests/*.test.ts`） | `0` | 44 | 708 | 708 | 0 | 0 | 无 | `rev6-evidence/08-per-file-matrix.json` |
| 5 | `pnpm test:e2e`（`node --test tests/*.browser.ts`，无 `.git` 原始隔离环境） | `1` | 18 | 193 | 192 | 1 | 0 | 无（1 败为 `network-legacy.browser.ts` 缺 `.git`） | `rev6-evidence/04-pnpm-test-e2e.log` |
| 6 | 只读 `GIT_DIR`/`GIT_WORK_TREE` 定向运行 `tests/network-legacy.browser.ts` | `0` | 1 | 1 | 1 | 0 | 0 | 无 | `rev6-evidence/07-git-backed-legacy-and-s05-upgrade.log` |
| 7 | 只读 `GIT_DIR`/`GIT_WORK_TREE` 定向运行 `tests/s05-upgrade.ts` | `0` | 1 | 1 | 1 | 0 | 0 | 无 | `rev6-evidence/07-git-backed-legacy-and-s05-upgrade.log` |
| 8 | 只读 `GIT_DIR`/`GIT_WORK_TREE` 逐文件运行全部 10 个 `tests/*-upgrade.ts` | `0` | 10 | 113 | 113 | 0 | 0 | 无 | `rev6-evidence/08-per-file-matrix.json` |
| 9 | 只读 `GIT_DIR`/`GIT_WORK_TREE` 逐文件运行全部 18 个 `tests/*.browser.ts`（2 并发） | `1` | 18 | 193 | 192 | 1 | 0 | 无（1 败为 `b042.browser.ts:401` 漏 `initialObservation`） | `rev6-evidence/08-per-file-matrix.json` |
| 10 | 独立 5 轮复现 `node --test tests/b042.browser.ts` | `1` (5/5) | 1 | 15 (3×5) | 10 | 5 | 0 | 无（5/5 必现 `device_events: 1 !== 0`） | `rev6-evidence/09-b042-browser-race-repro.log` |
| 11 | `node --test tests/b042-smoke.ts`（附加兼容性验证） | `0` | 1 | 1 | 1 | 0 | 0 | 无 | `rev6-evidence/11-b042-smoke.log` |
| 12 | `node rev6-evidence/probe-auditors.ts`（schema v10 独立审计器篡改抽检） | `0` | 3 审计器 | 34 | 34 | 0 | 0 | 无 | `rev6-evidence/06-auditor-tamper-probes.log` |

> 说明：`pnpm test:headless`（708）与逐文件 44 文件累加（708）**精确相等**；`pnpm test:e2e`（193）与逐文件 18 文件累加（193）**精确相等**；全量所有运行中 `skipped=0`、`cancelled=0`、`todo=0`，无任何跳过用例。

---

## 四、逐文件测试计数明细

### 4.1 无界面回归套件（`tests/*.test.ts`，共 44 文件，708/708 通过）

| 文件 | 覆盖切片/模块 | 退出码 | 总数 | 通过 | 失败 | 跳过 | 耗时 (ms) |
|---|---|---:|---:|---:|---:|---:|---:|
| `tests/base.test.ts` | B00/S01 基础契约 | 0 | 3 | 3 | 0 | 0 | 148 |
| `tests/service.test.ts` | B01 核心服务与鉴权 | 0 | 7 | 7 | 0 | 0 | 9781 |
| `tests/fault.test.ts` | B01 故障回滚 | 0 | 3 | 3 | 0 | 0 | 628 |
| `tests/b02.test.ts` | B02 多版本/移动/委托 | 0 | 8 | 8 | 0 | 0 | 4946 |
| `tests/b03.test.ts` | B03 选区改稿 | 0 | 18 | 18 | 0 | 0 | 5905 |
| `tests/b03-recovery.test.ts` | B03 恢复 | 0 | 14 | 14 | 0 | 0 | 8442 |
| `tests/b041.test.ts` | B04.1/S15 缩短/定稿/下载 | 0 | 30 | 30 | 0 | 0 | 6727 |
| `tests/b041-recovery.test.ts` | B04.1 恢复 | 0 | 11 | 11 | 0 | 0 | 5839 |
| `tests/b042.test.ts` | B04.2/S16 续写/对比 | 0 | 43 | 43 | 0 | 0 | 8874 |
| `tests/b042-audit.test.ts` | B04.2 审计器单测 | 0 | 3 | 3 | 0 | 0 | 174 |
| `tests/b042-recovery.test.ts` | B04.2 恢复 | 0 | 7 | 7 | 0 | 0 | 5710 |
| `tests/b043.test.ts` | B04.3/S17 复核与改写 | 0 | 15 | 15 | 0 | 0 | 7300 |
| `tests/b043-audit-r2.test.ts` | B04.3 审计器 R2 | 0 | 1 | 1 | 0 | 0 | 252 |
| `tests/b043-audit-semantics.test.ts` | B04.3 审计器语义矩阵 | 0 | 24 | 24 | 0 | 0 | 38206 |
| `tests/b043-auth-r1.test.ts` | B04.3 鉴权 R1 | 0 | 3 | 3 | 0 | 0 | 15984 |
| `tests/b043-cancel.test.ts` | B04.3 取消/超时续租 | 0 | 38 | 38 | 0 | 0 | 12258 |
| `tests/b043-evidence.test.ts` | B04.3 证据链 | 0 | 36 | 36 | 0 | 0 | 4121 |
| `tests/b043-extra.test.ts` | B04.3 扩展与边界 | 0 | 13 | 13 | 0 | 0 | 17099 |
| `tests/b043-extra-audit.test.ts` | B04.3 扩展审计器测试 | 0 | 113 | 113 | 0 | 0 | 14638 |
| `tests/b043-extra-recovery.test.ts` | B04.3 扩展恢复 | 0 | 11 | 11 | 0 | 0 | 4385 |
| `tests/b043-feedback.test.ts` | B04.3 反馈 | 0 | 3 | 3 | 0 | 0 | 5590 |
| `tests/b043-intent.test.ts` | B04.3 显式意图边界 | 0 | 24 | 24 | 0 | 0 | 10072 |
| `tests/b043-job-ledger.test.ts` | B04.3 作业账本 | 0 | 9 | 9 | 0 | 0 | 507 |
| `tests/b043-meaning.test.ts` | B04.3 语义边界 | 0 | 9 | 9 | 0 | 0 | 5909 |
| `tests/b043-mixed-r2.test.ts` | B04.3 混合动作 R2 | 0 | 19 | 19 | 0 | 0 | 18631 |
| `tests/b043-questions-r2.test.ts` | B04.3 只读提问 R2 | 0 | 54 | 54 | 0 | 0 | 2175 |
| `tests/b043-read-lock.test.ts` | B04.3 读锁 | 0 | 2 | 2 | 0 | 0 | 274 |
| `tests/b043-recovery.test.ts` | B04.3 恢复 | 0 | 10 | 10 | 0 | 0 | 9119 |
| `tests/b043-subject.test.ts` | B04.3 主体隔离 | 0 | 3 | 3 | 0 | 0 | 2951 |
| `tests/b043-success.test.ts` | B04.3 成功日志 | 0 | 3 | 3 | 0 | 0 | 2054 |
| `tests/native.test.ts` | 本地 CLI 适配器边界 | 0 | 6 | 6 | 0 | 0 | 2511 |
| `tests/network.test.ts` | Agent Network 基础 | 0 | 2 | 2 | 0 | 0 | 208 |
| `tests/network-approval.test.ts` | Agent Network 候选审批 | 0 | 38 | 38 | 0 | 0 | 2927 |
| `tests/network-citations.test.ts` | Agent Network 引用 | 0 | 3 | 3 | 0 | 0 | 6884 |
| `tests/network-counterparty.test.ts` | Agent Network 对端隔离 | 0 | 4 | 4 | 0 | 0 | 6667 |
| `tests/network-direct.test.ts` | Agent Network 直连边界 | 0 | 2 | 2 | 0 | 0 | 23012 |
| `tests/network-draft.test.ts` | Agent Network 整稿 | 0 | 7 | 7 | 0 | 0 | 271 |
| `tests/network-process.test.ts` | Agent Network 子进程协议 | 0 | 7 | 7 | 0 | 0 | 29032 |
| `tests/network-renew.test.ts` | Agent Network 续签/关闭 | 0 | 12 | 12 | 0 | 0 | 18167 |
| `tests/network-supersede.test.ts` | Agent Network 覆盖/会话退役 | 0 | 45 | 45 | 0 | 0 | 11893 |
| `tests/network-targets.test.ts` | Agent Network 目标选择 | 0 | 4 | 4 | 0 | 0 | 3855 |
| `tests/wal.test.ts` | SQLite WAL 预检与迁移（含新增 3 项 v10 缺表/缺列阻断） | 0 | 28 | 28 | 0 | 0 | 6682 |
| `tests/wal-shutdown.test.ts` | WAL 优雅停机与冷开 | 0 | 3 | 3 | 0 | 0 | 2990 |
| **`tests/s05.test.ts`** | **S05 新增：双进程暂停/R01 竞态/取消分离/7 类心跳迟答拒交** | **0** | **10** | **10** | **0** | **0** | **10594** |
| **合计** | **B00–B04.3 + WAL + Network + S05 全覆盖** | **0** | **708** | **708** | **0** | **0** | — |

### 4.2 浏览器端到端回归套件（`tests/*.browser.ts`，共 18 文件，193 用例）

| 文件 | 原始 `pnpm test:e2e`（无 `.git`） | 逐文件 + 只读 `git-mirror`（2 并发） | 总数 | 通过（原始 / 逐文件） | 失败（原始 / 逐文件） | 跳过 | 逐文件耗时 (ms) |
|---|---|---|---:|---:|---:|---:|---:|
| `tests/base.browser.ts` | PASS | PASS | 1 | 1 / 1 | 0 / 0 | 0 | 664 |
| `tests/workspace.browser.ts` | PASS | PASS | 6 | 6 / 6 | 0 / 0 | 0 | 11134 |
| `tests/web-proposal.browser.ts` | PASS | PASS | 2 | 2 / 2 | 0 / 0 | 0 | 5522 |
| `tests/b03.browser.ts` | PASS | PASS | 4 | 4 / 4 | 0 / 0 | 0 | 13199 |
| `tests/b041.browser.ts` | PASS | PASS | 3 | 3 / 3 | 0 / 0 | 0 | 12256 |
| `tests/b042-guards.browser.ts` | PASS | PASS | 3 | 3 / 3 | 0 / 0 | 0 | 2601 |
| **`tests/b042.browser.ts`** | PASS（高并发掩盖） | **FAIL（单跑 5/5 必现）** | **3** | **3 / 2** | **0 / 1** | **0** | **15960** |
| `tests/b043.browser.ts` | PASS | PASS | 2 | 2 / 2 | 0 / 0 | 0 | 30400 |
| `tests/b043-browser-guards.browser.ts` | PASS | PASS | 4 | 4 / 4 | 0 / 0 | 0 | 3711 |
| `tests/b043-cancel.browser.ts` | PASS | PASS | 45 | 45 / 45 | 0 / 0 | 0 | 62926 |
| `tests/b043-consent.browser.ts` | PASS | PASS | 10 | 10 / 10 | 0 / 0 | 0 | 23304 |
| `tests/b043-r1.browser.ts` | PASS | PASS | 63 | 63 / 63 | 0 / 0 | 0 | 194086 |
| `tests/network-approval.browser.ts` | PASS | PASS | 10 | 10 / 10 | 0 / 0 | 0 | 15301 |
| `tests/network-consent.browser.ts` | PASS | PASS | 6 | 6 / 6 | 0 / 0 | 0 | 10445 |
| **`tests/network-legacy.browser.ts`** | **FAIL（缺 `.git`）** | **PASS（1/1）** | **1** | **0 / 1** | **1 / 0** | **0** | **1521** |
| `tests/network-targets.browser.ts` | PASS | PASS | 24 | 24 / 24 | 0 / 0 | 0 | 45020 |
| `tests/network-ui.browser.ts` | PASS | PASS | 4 | 4 / 4 | 0 / 0 | 0 | 3383 |
| **`tests/s05.browser.ts`** | **PASS** | **PASS** | **2** | **2 / 2** | **0 / 0** | **0** | **16570** |
| **合计** | **192 pass / 1 fail** | **192 pass / 1 fail** | **193** | **192 / 192** | **1 / 1** | **0** | — |

### 4.3 历史与 S05 升级脚本套件（`tests/*-upgrade.ts`，共 10 文件，113/113 通过）

> 说明：`package.json` 的 `test:headless` 仅匹配 `tests/*.test.ts`，不包含 `tests/*-upgrade.ts`。本复核通过只读 `GIT_DIR`/`GIT_WORK_TREE` 独立补跑了全部 10 个升级脚本以验证 schema→10 适配实效：

| 文件 | 退出码 | 总数 | 通过 | 失败 | 跳过 | 耗时 (ms) |
|---|---:|---:|---:|---:|---:|---:|
| `tests/b02-upgrade.ts` | 0 | 1 | 1 | 0 | 0 | 252 |
| `tests/b03-upgrade.ts` | 0 | 1 | 1 | 0 | 0 | 315 |
| `tests/b041-upgrade.ts` | 0 | 1 | 1 | 0 | 0 | 305 |
| `tests/b042-upgrade.ts` | 0 | 1 | 1 | 0 | 0 | 376 |
| `tests/b043-upgrade.ts` | 0 | 1 | 1 | 0 | 0 | 306 |
| `tests/b043-confirm-upgrade.ts` | 0 | 3 | 3 | 0 | 0 | 3543 |
| `tests/b043-recovery-upgrade.ts` | 0 | 50 | 50 | 0 | 0 | 13115 |
| `tests/b043-completed-upgrade.ts` | 0 | 52 | 52 | 0 | 0 | 18259 |
| `tests/wal-legacy-upgrade.ts` | 0 | 2 | 2 | 0 | 0 | 961 |
| **`tests/s05-upgrade.ts`** | **0** | **1** | **1** | **0** | **0** | **692** |
| **合计** | **0** | **113** | **113** | **0** | **0** | — |

---

## 五、冻结提交测试与历史审计器改动逐项审查（`98e7166a..62809ee1`）

完整 diff 留存于 `rev6-evidence/05-git-diff-schema-and-tests.patch`（涵盖 `src/schema.ts` + 全部 24 个变更/新增 `tests/*` 文件，595 行新增 / 64 行删除）。逐项核实如下：

1. **是否跳过既有测试或存在 `skip`/`only`/`todo`**：
   - 全量检索 `tests/` 及实跑统计：`skipped=0`、`todo=0`、`cancelled=0`，无任何跳过既有测试的行为。
2. **历史审计器适配（确认无绕过 schema v10 校验、无遗漏 `=== 9` 分支）**：
   - **`tests/b041-audit.ts`**（+2/-1）：仅在 `PRAGMA user_version === 10` 时允许表集合追加精确 3 表 `device_events`、`device_leases`、`local_device`；`PRAGMA integrity_check`、`PRAGMA foreign_key_check`、22 张 B04.1 业务表计数、版本链、收据、`checkDraftCalls(db, 'shorten')` 与 `agent_approvals` 18 元摘要校验全部原样保留。
   - **`tests/b042-audit.ts`**（+10/-3）：将 schema 允许集合从 `[6,7,8,9]` 扩为 `[6,7,8,9,10]`，把 `network`、`validateSnapshotCalls`、`reconcile` 全部由 `=== 9` 改为 `>= 9`（防止 schema 10 落入旧路径！）；仅在 `schema === 10` 允许追加 3 表；`reconcile` 中仍要求 `local_device` 行数与全表哈希完全不变，并精确校验 `device_leases` 增量 `= newCalls`、`device_events` 增量 `= 3 * newCalls`。
   - **`tests/b043-audit.ts`**（+9/-6）：全文件核对所有 `version`/`schema` 比较分支，无任何遗漏 `=== 9` 导致 schema 10 跳过校验的情况：`verifyLegacyWitness` 识别 schema 10 为 `isLaterHopSchema`（仍优先检出不可变事实冲突 `audit_conflict`），`previewState` 允许 `version === 10` 且严格比对精确表清单，`consent_revoked` 哨兵改为 `version >= 9`，`recoveryState` 改为 `8..10`，`agentNetworkState`（`if (version < 9) return`）对 schema 10 全量生效。
3. **既有测试文件适配（核查是否存在放宽断言）**：
   - **`tests/wal.test.ts`**：预期 schema `9 → 10`，非法版本测试 `10 → 11`，并**新增 3 项反向阻断断言**（`DROP TABLE local_device`、`DROP TABLE device_leases`、`ALTER TABLE device_events DROP COLUMN reason`），校验更严。
   - **`tests/b043-browser-observer.ts`、`tests/b043.browser.ts`、`tests/b043-r1.browser.ts`**：新增 `initialObservation` 等待初始设备确认，并新增 `executionDelta` / `onlyExecution` 严格校验每次执行对应的 `device_leases` 行数与 `device_events` 状态流 `['claim', 'launch', outcome]`（过滤 `renew`），同时要求其余全部表哈希逐字节不变——断言更严。
   - **`tests/b043-cancel.test.ts`**：启用 `setInterval` 假时钟并按 1s 步进 301 次，使执行租约心跳在 300s 预览超时期间保持续租，新增 `device_events(event='renew') > 100` 断言，未放宽原预览超时语义。
   - **`tests/b043-extra.test.ts`、`tests/b043-mixed-r2.test.ts`、`tests/wal-shutdown.test.ts`、`tests/b043-upgrade.ts`、`tests/wal-legacy-upgrade.ts`、`tests/b043-legacy.ts`**：精确校验 `local_device`/`device_leases`/`device_events` 行数变化，并保持其余所有表哈希不变。
   - **`tests/b02-upgrade.ts`、`tests/b03-upgrade.ts`、`tests/b041-upgrade.ts`、`tests/b042-upgrade.ts`、`tests/b043-confirm-upgrade.ts`、`tests/b043-recovery-upgrade.ts`**：仅将升级后预期 schema 从 `9` 更新为 `10`，全部 113 项升级/回滚断言原样保留并通过。
   - **`tests/driver.ts`**：在严格 HTTP 状态码映射表中补齐 S05 新增错误码 `paused: 409`、`unbound: 409`、`expired: 409`。
   - **唯一遗漏**：`tests/b042.browser.ts` 未同步补充 `initialObservation`（详见第二节缺陷 `S05-A5-TEST-RACE-01`）。
4. **新增 S05 测试文件及历史缺失路径 `tests/architecture-runner.test.ts` 等效映射**：
   - `tests/s05.test.ts`（10/10 通过）：覆盖双进程 WAL、HTTP/CLI/MCP、冷重启、非机主越权拒控、暂停未确认前进程 B 末字节竞态阻断（`S05-R01`、`Expect: 100-continue`）、暂停与取消分离、解绑/重绑与旧密钥失效、以及 7 类心跳拒续与迟到提交拒交（构成历史缺失路径 `tests/architecture-runner.test.ts` 的自动化等效回归证据）。
   - `tests/s05.browser.ts`（2/2 通过）：覆盖 1440 桌面与 375 窄屏触控模拟从空账号经「助手设置」完成未确认暂停、对端确认、暂停拒派保输入、恢复再派、在途取消与暂停分离、解绑、以及账号 B 隔离。
   - `tests/s05-upgrade.ts`（1/1 通过）：覆盖从父版 `98e7166a`（schema 9 WAL）升级至 schema 10 WAL、旧表哈希全稳、自动快照 `before-s05-*` 由 v9 隔离只读验证、冷重启后冻结暂停状态不解除。

---

## 六、历史独立审计器在 schema v10 隔离站点上的篡改检出实测（34/34 通过）

使用独立探针脚本 `rev6-evidence/probe-auditors.ts`（在独立临时目录新建 schema v10 WAL 站点，通过真实服务端生成含 `agent_calls`、`agent_approvals`、`local_device`、`device_leases`、`device_events` 的完整账本，对 `VACUUM INTO` 副本实施**保持 `PRAGMA integrity_check=ok` 且 `PRAGMA foreign_key_check=[]` 的精准语义篡改**，并直接调用 3 个审计器的独立 CLI 进程）实测结果如下（完整输出见 `rev6-evidence/06-auditor-tamper-probes.log`）：

| 审计器 | 用例数 | 正常库通过 | 篡改/非法库精确拒收 | 覆盖的关键场景与报错校验 |
|---|---:|---:|---:|---|
| `tests/b041-audit.ts` | 9 | 1 / 1 | 8 / 8 | 正常 schema-v10（定稿 + 机主缩短 + 委托缩短审批）过；篡改 `versions.body`、`agent_calls.output_digest`、`agent_approvals.candidate_digest`、`agent_approvals.decision(approved→denied)`、`draft_actions.generation`、删除 v10 `local_device`、注入未登记表 `rogue_table`、伪降 `PRAGMA user_version=9` 留 v10 表 → 全部 `exit=1` (`AssertionError`) |
| `tests/b042-audit.ts` | 10 | 2 / 2 | 8 / 8 | 正常 schema-v10 单库及 `before+journal` 核账（`device_leases=+1`, `device_events=+3`）过；篡改 `versions.body`、`agent_calls.output_digest`、`agent_approvals.candidate_digest`、删 `device_leases`、伪降 `user_version=9`、`reconcile` 期间篡改 `local_device.state(active→paused)`、注入多余 `device_events` 破坏 `3*calls`、伪造客户端日志 `bodyHash` → 全部 `exit=1` (`AssertionError`) |
| `tests/b043-audit.ts` | 15 | 4 / 4 | 11 / 11 | 正常 schema-v10 单库及 `before+journal` 核账（复核 + 委托改写审批）过；**S05 暂停+取消在途改写后的库**单库与 `--history-only` 均过；篡改 `versions.body`、`reviews.outcome`、`agent_calls.citations`、`agent_calls.output_digest`、`agent_approvals.candidate_digest`、删 `device_events`、注入 `rogue_table`、伪降 `user_version=9`、伪造 `grantIdHash` → 全部 `exit=1` (`audit_conflict`)；严格模式省略 `grantIdHash` → `exit=1` (`insufficient_evidence`)；将 schema-v10 库作为 `--legacy-witness` 传入 → `exit=1` (`witness_invalid`) |
| **合计** | **34** | **7 / 7** | **27 / 27** | **既有独立审计能力在 schema v10 上 0 退化** |

---

## 七、仓库洁净度与资源清理核实

1. **隔离副本 `repo-rev6` 零源码污染**：
   - 运行前清单 `rev6-evidence/00-pre-run-manifest.sha256`（150 文件，不含 `node_modules`）与全部构建、测试、复现结束后清单 `rev6-evidence/10-post-run-manifest-no-dist.sha256` 执行 `diff -u`：**完全一致（0 行差异）**。
   - `diff -rq --exclude=node_modules --exclude=dist --exclude=.git base repo-rev6`：**完全一致**。
   - 仅存在 `pnpm build` 生成的 3 个预期构建产物：`dist/index.html`、`dist/assets/index-GM8sTMmQ.css`、`dist/assets/index-DjuK6KxY.js`。
2. **进程、浏览器、端口与临时目录清理**：
   - `ps aux | grep -E 'repo-rev6|qa-rev6|rev6-evidence'`：0 残留进程。
   - `ps aux | grep -iE 'playwright|headless|chrome.*tmp'`：0 残留浏览器进程。
   - `lsof -nP -iTCP -sTCP:LISTEN` + `lsof -a -d cwd`：本机其余监听 Node 进程均属历史 `b04-3-*` 目录（未触碰），0 进程来自 `repo-rev6` 或 `s05-62809ee1-macmini`。
   - 探针临时目录 `$TMPDIR/qa-rev6-*` / `$TMPDIR/qa-rev6-*` 已由 `finally` 块清理完毕（0 残留）。
3. **本复核实测边界声明**：
   - 仅覆盖隔离本地构建、无界面/浏览器自动化回归、历史升级脚本与历史独立审计器篡改检出；未触碰 `../../../..` 或其他复核员目录；未调用真实外部账号、真实大模型或外网付费服务。

---

## 八、证据文件索引（均位于 `../../s05-62809ee1-macmini/rev6-evidence/`）

- `00-git-baseline.log`：冻结提交/父提交/树哈希与全量变更清单
- `00-pre-run-manifest.sha256`：运行前 `repo-rev6` 150 文件 SHA-256 基线
- `01-pnpm-check.log`：`pnpm check` 完整输出与退出码
- `02-pnpm-build.log`：`pnpm build` 完整输出与退出码
- `03-pnpm-test-headless.log`：`pnpm test:headless` 全量 44 文件 708 用例原始完整输出
- `04-pnpm-test-e2e.log`：`pnpm test:e2e` 全量 18 文件 193 用例原始完整输出（无 `.git` 环境）
- `05-git-diff-schema-and-tests.patch`：`98e7166a..62809ee1` 的 `src/schema.ts` 与全部 24 个 `tests/*` 完整补丁
- `06-auditor-tamper-probes.log`：`b041/b042/b043` 审计器 schema v10 独立抽检 34/34 完整结果
- `07-git-backed-legacy-and-s05-upgrade.log`：只读 `git-mirror` 下 `tests/network-legacy.browser.ts` 与 `tests/s05-upgrade.ts` 完整输出
- `08-per-file-matrix.json` / `08-per-file-matrix.log`：全部 44 无界面 + 10 升级 + 18 浏览器文件逐文件精确计数 JSON 与汇总
- `09-b042-browser-race-repro.log`：`node --test tests/b042.browser.ts` 连续 5 轮 5/5 失败复现日志
- `10-post-run-manifest-no-dist.sha256`：运行后 `repo-rev6`（不含 `dist/`）150 文件 SHA-256 校验基线
- `11-b042-smoke.log`：`tests/b042-smoke.ts` 兼容性验证日志
- `probe-auditors.ts` / `run-per-file-matrix.ts`：只读复用探针与逐文件统计脚本
- `REPORT.md`：本报告
