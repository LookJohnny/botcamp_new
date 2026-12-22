# S05 第二轮独立复核 #6（r2-rev6）验收报告

## 1. 复核元数据与冻结基线核验

| 项目 | 实测记录 |
|---|---|
| 任务标识 | `r2-rev6`（Task `task-redacted` / Dispatch `ctx-redacted` / Session `orca_session_id:ref-redacted`） |
| 复核时间 | `2026-12-22 21:19–21:52 +08:00` |
| 模型配置 | `gemini-4-neon` / `effort=xhigh` |
| 唯一冻结提交 | `1e6cc8016600d233459b68fcaac7034bc1840cad`（父版 `62809ee1a0f71cab17e99e49abbfd48982d1f466`，树 `7b678e19a4bbe0d6145aa00a5f70aa863321f0b5`） |
| 隔离工作副本 | `../../s05-1e6cc801-r2-macmini/repo-r2-rev6`（仅构建，零修改源码/测试） |
| 只读 Git 镜像 | `../../s05-1e6cc801-r2-macmini/git-mirror.git` |
| 专属证据目录 | `../../s05-1e6cc801-r2-macmini/r2-rev6-evidence` |
| 运行环境 | Mac mini，`source $BOTCAMP_ENV`，`node v24.23.0`，`pnpm 10.34.9`，`os.availableParallelism()=10`；全程禁用真实账号、外发与付费 |
| 必读基准确认 | 已逐一读取 `prep/s05/INDEX.md`（含 `msg-redacted` 附记）、`01-原卡七行与S05-R01判定基准.md`、`02-核心边界与独立账本核对方法.md` |
| 冻结提交逐文件 Blob 校验 | 150/150 跟踪文件与 `1e6cc8016600d233459b68fcaac7034bc1840cad` Git blob SHA-1 完全一致（`checked=150, mismatched=0`） |
| 源码零修改 SHA-256 校验 | 执行前后 150 个跟踪文件清单 SHA-256 完全一致：`7a9e5bccc17c1b841e62f84a3b8fd18e68baf0c991187ae3f0694907915e9258`（`diff -u` 为空，0 变更） |

---

## 2. 执行摘要与分项结论

| 核查项 | 结果 | 关键计数 / 证据摘要 |
|---|---|---|
| **构建校验（`pnpm check` / `pnpm build`）** | **通过** | `pnpm check` rc=`0`；`pnpm build` rc=`0`（529ms，生成 `dist/index.html`、`index-GM8sTMmQ.css`、`index-DjuK6KxY.js`） |
| **无界面全量回归（`pnpm test:headless`）** | **通过** | rc=`0`，**44 文件 / 708 用例全通**（`pass=708, fail=0, skipped=0, cancelled=0, todo=0`，耗时 `70,732.20 ms`） |
| **全部 10 个升级套件（`tests/*-upgrade.ts`）** | **通过** | 只读 `GIT_DIR`/`GIT_WORK_TREE` 下逐文件运行 **10/10 文件通过、113/113 用例通过、0 跳过**（含 `tests/s05-upgrade.ts` 9→10 WAL 升级与只读回退） |
| **历史审计器 schema v10 抽检（`b041`/`b042`/`b043-audit.ts`）** | **通过** | 3 个审计器在 schema v10 默认 WAL 隔离库上正常校验全过（含 `b042`/`b043` 带客户端账本对账），且 **15/15 篡改样例全部拒收**（含 `b042-audit.ts` 注入多余 `device_events` 行精确拒收） |
| **`S05-A5-01` 定向复验（`tests/b042.browser.ts`）** | **通过（缺陷闭环）** | `git diff 62809ee1..1e6cc801` 仅在 `tests/b042.browser.ts` 新增 3 行 `initialObservation(site.db)`，未放宽任何 `delta` 或 `device_events` 精确断言；连续 5 轮独立单跑 `node --test tests/b042.browser.ts` **5/5 全通**（每轮 3/3 通过，0 跳过，首轮 5/5 必败已根治） |
| **全部 18 个浏览器文件低并发（2 并发）** | **通过** | 只读 `GIT_DIR`/`GIT_WORK_TREE` 下 2 并发逐文件执行 **18/18 文件通过、193/193 用例通过、0 失败、0 跳过**（总耗时 `251,365 ms`） |
| **完整全量原样 `pnpm test:e2e`（连续 4 遍）** | **存在并发间歇失败（2/4 全绿，2/4 各败 1 例）** | **不以单跑或低并发冲抵全量结果**：Run 1 **193/193 PASS**；Run 2 **192/193（`F52 Chrome 375` 败于 `tests/network-site.ts:63` 测试桩竞态）**；Run 3 **192/193（`F52 Chrome 1440` 败于 `tests/b043.browser.ts:265` `<button disabled>` 超时）**；Run 4 **193/193 PASS**。两处失败均已完成代码级+实测级根因定位，**均属 S05 之前（B04.3 基线）既有并发竞态，非 S05 回归**，详见第 5 节。 |

---

## 3. 任务一：构建、无界面全量回归、升级套件与历史审计器抽检

### 3.1 `pnpm check` 与 `pnpm build`
- 命令（均在 `source $BOTCAMP_ENV` 与 `repo-r2-rev6` 下执行）：
  - `pnpm check` → **exit code `0`**（日志：`01-pnpm-check.log`）
  - `pnpm build` → **exit code `0`**（日志：`01-pnpm-build.log`，`✓ 2312 modules transformed`，`built in 529ms`）

### 3.2 完整 `pnpm test:headless`
- 命令：`pnpm test:headless`（即 `node --test tests/*.test.ts`）
- 退出码：**`0`**
- 文件数与用例数：**44 个 `tests/*.test.ts` 文件，708 用例**
  - `ℹ tests 708` / `ℹ suites 0` / `ℹ pass 708` / `ℹ fail 0` / `ℹ cancelled 0` / `ℹ skipped 0` / `ℹ todo 0` / `ℹ duration_ms 70732.202417`
- 原始日志：`01-pnpm-test-headless.log`

### 3.3 全部 10 个 `tests/*-upgrade.ts` 逐文件执行
- 环境：`GIT_DIR=../../s05-1e6cc801-r2-macmini/git-mirror.git GIT_WORK_TREE=../../s05-1e6cc801-r2-macmini/repo-r2-rev6`
- 命令：逐文件执行 `node --test <file>`（原始日志：`02-upgrades-full.log`、`02-upgrades-summary.txt`）

| # | 升级测试文件 | 退出码 | 用例数 | 通过 | 失败 | 跳过 | 耗时 (ms) |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | `tests/b02-upgrade.ts` | 0 | 1 | 1 | 0 | 0 | 286 |
| 2 | `tests/b03-upgrade.ts` | 0 | 1 | 1 | 0 | 0 | 339 |
| 3 | `tests/b041-upgrade.ts` | 0 | 1 | 1 | 0 | 0 | 329 |
| 4 | `tests/b042-upgrade.ts` | 0 | 1 | 1 | 0 | 0 | 400 |
| 5 | `tests/b043-completed-upgrade.ts` | 0 | 52 | 52 | 0 | 0 | 16,783 |
| 6 | `tests/b043-confirm-upgrade.ts` | 0 | 3 | 3 | 0 | 0 | 3,277 |
| 7 | `tests/b043-recovery-upgrade.ts` | 0 | 50 | 50 | 0 | 0 | 11,988 |
| 8 | `tests/b043-upgrade.ts` | 0 | 1 | 1 | 0 | 0 | 343 |
| 9 | `tests/s05-upgrade.ts` | 0 | 1 | 1 | 0 | 0 | 678 |
| 10 | `tests/wal-legacy-upgrade.ts` | 0 | 2 | 2 | 0 | 0 | 984 |
| **合计** | **10 文件** | **全 0** | **113** | **113** | **0** | **0** | **35,407** |

### 3.4 历史审计器（`b041-audit.ts`、`b042-audit.ts`、`b043-audit.ts`）schema v10 独立抽检
- 脚本与命令：`node ../../s05-1e6cc801-r2-macmini/r2-rev6-evidence/verify-historical-auditors.ts`（位于证据目录，不触碰仓库），通过真实服务建站并在 **schema=10 / `journal_mode=wal` / `integrity_check=ok` / `foreign_key_check=0`** 的隔离库上分别调用真实 CLI 子进程验证正向通过与 15 项篡改拒收（完整 JSON 证据：`02-historical-auditors.json`）。

| 审计器 | 正向 CLI 校验（schema v10 WAL） | 篡改拒收矩阵（全部经 `VACUUM INTO` 独立副本构造，且保留 SQLite 自身完整性 `ok` 与外键 `0` 错） |
|---|---|---|
| `node tests/b041-audit.ts` | `rc=0`（`integrity=ok`，含真实 `task.finalize` + `task.shorten`） | **5/5 拒收（均 `rc=1`）**：① 篡改 `versions.body`；② 篡改 `agent_calls.output_digest`；③ 篡改 `agent_calls.session_digest` 范围指纹；④ 篡改 `draft_actions.generation`；⑤ 删除 schema-10 `local_device` 表 |
| `node tests/b042-audit.ts` | 单库 `rc=0`；带基线+客户端账本对账（`--edits 1 --new-calls 1`，`device_leases=1, device_events=3`）`rc=0` | **5/5 拒收（均 `rc=1`）**：① 篡改 `versions.body`；② 篡改 `agent_calls.output_digest`；③ 篡改 `agent_calls.context_digest`；④ **向 `device_events` 注入 1 条多余 `observed` 行（实证精确 `device_events = 3 * newCalls` 断言未被放宽）**；⑤ 篡改客户端 `journal.jsonl` 的 `bodyHash` |
| `node tests/b043-audit.ts` | 单库 `rc=0`；带基线+复核/改稿双行客户端账本对账 `rc=0` | **5/5 拒收（均 `rc=1`）**：① 篡改改稿后 `versions.body`（L3494 `audit_conflict`）；② 篡改 `reviews.answer`（L304 `audit_conflict`）；③ 篡改 `agent_calls.output_digest`（L3549 `audit_conflict`）；④ 删除 schema-10 `device_leases` 表（L1458 `audit_conflict`）；⑤ 篡改客户端 `journal.jsonl` 的 `bodyHash`（L3986 `audit_conflict`） |

---

## 4. 任务二：`S05-A5-01`（`tests/b042.browser.ts`）修复复验与 18 浏览器文件低并发回归

### 4.1 差异核查（`git diff 62809ee1..1e6cc801`）
- 证据文件：`03-s05-a5-01-diff.patch`
- 核实结果：`62809ee1..1e6cc801` **仅修改 1 个文件 `tests/b042.browser.ts`，净增 3 行（0 删除）**：
  1. L14 新增 `import { initialObservation } from './b043-browser-observer.ts'`
  2. L85（`S16-A1/A4` `1440`/`375` 登录后、首个 `inspect()` 前）新增 `await initialObservation(site.db)`
  3. L379（`F50/F53` 登录后、`const baseline = inspect()` 前）新增 `await initialObservation(site.db)`
- **确认未放宽任何核账断言**：`tests/b042-audit.ts` 未做任何修改，`reconcile()` / `delta()` 中 schema-10 严格约束 `growth.device_leases = growth.agent_calls!` 与 `growth.device_events = 3 * growth.agent_calls!` 保持原样（且已在 3.4 节通过注入多余 `device_events` 行独立实证会拒收）。

### 4.2 上轮原失败命令连续 5 轮独立单跑（`node --test tests/b042.browser.ts`）
- 原始日志：`03-b042-5runs.log`、`03-b042-run-1..5.log`、`03-b042-5runs-summary.txt`
- 对比结果：首轮 `62809ee1` 上 5/5 必败 → 本轮 `1e6cc801` 上 **5/5 全通**（0 失败、0 跳过）：

| 轮次 | 命令 | 退出码 | 耗时 (ms) | 用例数 | 通过 | 失败 | 跳过 |
|---:|---|---:|---:|---:|---:|---:|---:|
| 1 | `node --test tests/b042.browser.ts` | 0 | 18,440 | 3 | 3 | 0 | 0 |
| 2 | `node --test tests/b042.browser.ts` | 0 | 18,287 | 3 | 3 | 0 | 0 |
| 3 | `node --test tests/b042.browser.ts` | 0 | 17,675 | 3 | 3 | 0 | 0 |
| 4 | `node --test tests/b042.browser.ts` | 0 | 17,144 | 3 | 3 | 0 | 0 |
| 5 | `node --test tests/b042.browser.ts` | 0 | 18,391 | 3 | 3 | 0 | 0 |

### 4.3 全部 18 个 `tests/*.browser.ts` 低并发（2 并发）逐文件回归
- 环境：只读 `GIT_DIR`/`GIT_WORK_TREE`，2 并发逐文件执行 `node --test <file>`
- 汇总证据：`03-browser-c2-summary.json` 及逐文件日志 `03-browser-c2-logs/*.log`
- 总计：**18/18 文件通过，193/193 用例通过，0 失败，0 跳过**，总墙钟耗时 `251,365 ms`（4m11s）。

| # | 浏览器测试文件 | 退出码 | 用例数 | 通过 | 失败 | 跳过 | 耗时 (ms) |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | `tests/b03.browser.ts` | 0 | 4 | 4 | 0 | 0 | 12,633 |
| 2 | `tests/b041.browser.ts` | 0 | 3 | 3 | 0 | 0 | 11,049 |
| 3 | `tests/b042-guards.browser.ts` | 0 | 3 | 3 | 0 | 0 | 2,736 |
| 4 | `tests/b042.browser.ts` | 0 | 3 | 3 | 0 | 0 | 18,316 |
| 5 | `tests/b043-browser-guards.browser.ts` | 0 | 4 | 4 | 0 | 0 | 3,997 |
| 6 | `tests/b043-cancel.browser.ts` | 0 | 45 | 45 | 0 | 0 | 63,465 |
| 7 | `tests/b043-consent.browser.ts` | 0 | 10 | 10 | 0 | 0 | 25,281 |
| 8 | `tests/b043-r1.browser.ts` | 0 | 63 | 63 | 0 | 0 | 195,133 |
| 9 | `tests/b043.browser.ts` | 0 | 2 | 2 | 0 | 0 | 30,307 |
| 10 | `tests/base.browser.ts` | 0 | 1 | 1 | 0 | 0 | 730 |
| 11 | `tests/network-approval.browser.ts` | 0 | 10 | 10 | 0 | 0 | 15,405 |
| 12 | `tests/network-consent.browser.ts` | 0 | 6 | 6 | 0 | 0 | 10,969 |
| 13 | `tests/network-legacy.browser.ts` | 0 | 1 | 1 | 0 | 0 | 1,507 |
| 14 | `tests/network-targets.browser.ts` | 0 | 24 | 24 | 0 | 0 | 43,233 |
| 15 | `tests/network-ui.browser.ts` | 0 | 4 | 4 | 0 | 0 | 3,608 |
| 16 | `tests/s05.browser.ts` | 0 | 2 | 2 | 0 | 0 | 16,718 |
| 17 | `tests/web-proposal.browser.ts` | 0 | 2 | 2 | 0 | 0 | 5,406 |
| 18 | `tests/workspace.browser.ts` | 0 | 6 | 6 | 0 | 0 | 11,931 |
| **合计** | **18 文件** | **全 0** | **193** | **193** | **0** | **0** | **墙钟 251,365** |

---

## 5. 任务三：完整全量原样 `pnpm test:e2e`（重点核查 `F52 Chrome 1440 离线点击发送`）与失败根因实证

严格遵守纪律：**不以单跑或低并发通过冲抵全量失败**。在只读 `GIT_DIR`/`GIT_WORK_TREE` 下以默认全量并发（`pnpm test:e2e` → `node --test tests/*.browser.ts`，Mac mini `availableParallelism=10`）连续完整执行 **4 遍**（Run 1–3 为零附加变量原样命令；Run 4 仅设置 `BC_EVIDENCE` 保留产物目录用于核查）。

### 5.1 连续 4 遍完整全量 `pnpm test:e2e` 实测结果对照

目标定位：
- 文件与行号：`tests/b043.browser.ts:33`（`for (const width of [1440, 375]) test('F52 · V3 review before revision, Chrome ' + width, { timeout: 80000 }, ...)`）
- 离线点击发送片段：`tests/b043.browser.ts:264–266`（`await page.context().setOffline(true); await press('发送'); await button('原请求重试').waitFor()`）

| 遍次 | 原始日志 | 退出码 | 总用例 / 通过 / 失败 / 跳过 | 总耗时 (ms) | `F52 · V3 review before revision, Chrome 1440` 结果与耗时 | `F52 · V3 review before revision, Chrome 375` 结果与耗时 | 其余 191 用例 |
|---:|---|---:|---|---:|---|---|---|
| **Run 1** | `04-full-pnpm-test-e2e.log` | **0** | `193 / 193 / 0 / 0` | 225,212 | **PASS**（`26,043.67 ms`，L937 `1440 offline → lost response → replay: 3 identical requests, 1 receipt`） | **PASS**（`31,031.24 ms`） | 191/191 PASS |
| **Run 2** | `04-full-pnpm-test-e2e-run2.log` | **1** | `193 / 192 / 1 / 0` | 222,075 | **PASS**（`25,440.86 ms`，L937 `1440 offline → lost response → replay: 3 identical requests, 1 receipt`） | **FAIL**（`3,489.59 ms`，`tests/b043.browser.ts:196:5` → `tests/network-site.ts:63:88` `SyntaxError: Unexpected end of JSON input`） | 191/191 PASS |
| **Run 3** | `04-full-pnpm-test-e2e-run3.log` | **1** | `193 / 192 / 1 / 0` | 222,111 | **FAIL**（`15,309.46 ms`，`tests/b043.browser.ts:265:11` `press('发送')` 超时 6500ms：`<button disabled class="primary">` `element is not enabled`） | **PASS**（`30,258.51 ms`） | 191/191 PASS |
| **Run 4** (`BC_EVIDENCE`) | `04-full-pnpm-test-e2e-run4.log` | **0** | `193 / 193 / 0 / 0` | 226,135 | **PASS**（`24,150.61 ms`，L937 `1440 offline → lost response → replay: 3 identical requests, 1 receipt`） | **PASS**（`27,208.35 ms`） | 191/191 PASS |

> 注：全部 4 遍完整全量中，`tests/b042.browser.ts`（`S05-A5-01`）与 `tests/s05.browser.ts` 均 **4/4 全绿**；`tests/b043-r1.browser.ts` 中全部 `F52-01`/`F52-02`/`F52-03`/`F52 R2` 63 个用例 **4/4 全绿**。

### 5.2 失败 #1 原始堆栈与实证根因：`F52 Chrome 1440` `tests/b043.browser.ts:265`（Run 3）

**原始失败摘录**（`04-full-pnpm-test-e2e-run3.log:1161–1186`）：
```text
test at tests/b043.browser.ts:33:34
✖ F52 · V3 review before revision, Chrome 1440 (15309.455583ms)
  locator.click: Timeout 6500ms exceeded.
  Call log:
    - waiting for getByRole('button', { name: '发送', exact: true })
      - locator resolved to <button disabled class="primary">…</button>
    - attempting click action
      2 × waiting for element to be visible, enabled and stable
        - element is not enabled
      ...
      12 × waiting for element to be visible, enabled and stable
         - element is not enabled
       - retrying click action
         - waiting 500ms
      at click (tests/b043.browser.ts:71:73)
      at press (tests/b043.browser.ts:73:37)
      at TestContext.<anonymous> (tests/b043.browser.ts:265:11)
```

**代码级 + 独立复现级根因实证（已 100% 实锤）**：
1. **触发机制**：
   - `web/SelectionReply.tsx:314–326` 的 `reply(next)` 在点击 `引用整稿` 后无条件调度异步 `requestAnimationFrame(() => { focusField.current?.focus(); ... })`。
   - Playwright `locator.fill()`（`playwright-core` `coreBundle.js:22359–22375`）对 `<textarea>` 分两步执行：第一步 `injected.fill(node, value)` 聚焦目标输入框并返回 `"needsinput"`；第二步通过新一次 CDP 往返调用 `page.keyboard.insertText(value)` 向**当前 `document.activeElement`** 注入文本。
   - 在 `tests/b043.browser.ts:252–254` 中，连续执行 `press('引用整稿')` → `page.getByLabel('核对原句').fill(phrase)` → `field.fill(launchQuestion)`。在全量 E2E 高并发渲染负载下（9 组浏览器并发），`press('引用整稿')` 调度的 `requestAnimationFrame` 可能延迟到 `field.fill(launchQuestion)` 的两步之间触发，调用 `focusField.current?.focus()` 将焦点**抢回**到「核对原句」输入框。
   - 随后 `keyboard.insertText(launchQuestion)` 把问题文本写入「核对原句」（拼成 `"支持离线使用请 Codex 查一下，这个功能上线了吗？"`），而「改稿要求」（`instruction`）保持为空 `""`。
   - 由于 `tests/b043.browser.ts:255` 原本就断言 `发送` 此时应为 `disabled`（尚未点 `只复核`），且第 255–263 行未校验两输入框的 `inputValue()`，错误被掩盖到第 265 行（恰好在 `setOffline(true)` 之后）才爆发为 `<button disabled class="primary">发送</button>`（因 `!instruction.trim()` 为真）6500ms 超时。
2. **独立隔离复现证据（未修改仓库一字节）**：
   - 使用证据目录诊断脚本 `diagnose-f52-1440.ts` 启动 8 个并发 Chrome 实例按原测试顺序执行（日志 `diag-w1..8.log`），**在 `worker=5 iter=1` 与 `worker=7 iter=1` 两次直接复现出完全一致的 DOM 状态**：
     ```json
     {"focusVal":"支持离线使用请 Codex 查一下，这个功能上线了吗？","instrVal":"","sendDisabled":true,"sendClass":"primary","reviewPressed":"true","quoteCount":1}
     ```
   - 现场截图已落盘：`diag-repro-w5-i1.png`、`diag-repro-w7-i1.png`（及对应 `.json`），肉眼可见「核对原句」被拼入问题、「改稿要求」为空白、「只复核」已按下、资料已勾选 1/8、「发送 ↑」按钮置灰禁用。
3. **归属与定性**：
   - **与 `setOffline(true)` 无关，与 S05 暂停/代次/设备控制代码完全无关**：`git diff 98e7166a..1e6cc801 -- web/SelectionReply.tsx` 为空；`web/SelectionReply.tsx:322–326` 为 B04.3 基线既有代码（最近提交 `98e7166`）。
   - **实质性质**：属于 **B04.3 既有前端焦点抢占竞态（`web/SelectionReply.tsx:322–326` 无条件异步 `rAF` 抢焦）叠加 `tests/b043.browser.ts:252–254` 未等待初始聚焦完成**，在全量高并发 Chrome 争用下偶发触发（4 遍全量中触发 1 遍；2 并发与单跑未触发）。不涉及误写、失权、不可恢复状态或账本失真，但会导致原样全量 `pnpm test:e2e` 偶发红灯。
   - **可验证修复方向（供 Lead/Dev 参考，QA 未改动源码）**：在 `web/SelectionReply.tsx` 改用 `useLayoutEffect`（随 `quote` 变化在提交后同步一次性聚焦）或 `rAF` 内检查焦点尚未离开触发区再聚焦，避免在用户/测试切换至下一输入框后异步抢回焦点。

### 5.3 失败 #2 原始堆栈与实证根因：`F52 Chrome 375` `tests/b043.browser.ts:196` → `tests/network-site.ts:63`（Run 2）

**原始失败摘录**（`04-full-pnpm-test-e2e-run2.log:1158–1167`）：
```text
test at tests/b043.browser.ts:33:34
✖ F52 · V3 review before revision, Chrome 375 (3489.594ms)
  SyntaxError [Error]: Unexpected end of JSON input
      at JSON.parse (<anonymous>)
      at /.../tests/network-site.ts:63:88
      at calls (/.../tests/network-site.ts:63:76)
      at Object.waitCount (/.../tests/network-site.ts:66:27)
      at async TestContext.<anonymous> (/.../tests/b043.browser.ts:196:5)
```

**代码级根因实证**：
- `tests/network-site.ts:48` 在子进程桩内执行 `appendFileSync(file+'.calls', JSON.stringify(input)+'\n')`，而主测试进程 `tests/network-site.ts:61–68` 每 25ms 轮询：
  ```ts
  return existsSync(file) ? readFileSync(file,'utf8').trim().split('\n').map(s=>JSON.parse(s)) : []
  ```
- 高并发磁盘/进程争用下，当子进程刚执行 `open(O_CREAT)` 创建 0 字节文件、尚未完成 `write()` 落盘时，主进程命中 `existsSync(file) === true` 并读到空串 `""`；JS 中 `"".trim().split('\n')` 返回 `[""]`（长度 1 而非 0），`JSON.parse("")` 立即抛出 `SyntaxError: Unexpected end of JSON input`。
- **归属与定性**：**100% 既有测试设施/测试桩工具竞态**（`git diff 98e7166a..1e6cc801 -- tests/network-site.ts` 为空，最近提交 `bb0c52d`，非产品代码、非 S05 改动）。可验证修复方向：仅解析以 `\n` 完整结束的非空行（如过滤空串且忽略末尾未以 `\n` 结尾的半行），待下次 25ms 轮询再读取。

---

## 6. 归类裁决建议（供常驻 QA 汇总）

1. **S05-A5-01 退修项复验结论**：**通过（已关闭）**。`1e6cc801` 仅补充 3 行 `initialObservation(site.db)`，未放宽 `b042-audit.ts` 精确 `device_events` 增量断言；原失败命令 5/5 全通，低并发全量 18/18（193/193）全通，4 遍全量 `pnpm test:e2e` 中 `tests/b042.browser.ts` 与 `tests/s05.browser.ts` 均 4/4 全通。
2. **S05 回归质量结论**：`pnpm check`、`pnpm build`、`pnpm test:headless`（44 文件 / 708 用例）、10 个升级套件（113 用例）、3 个历史审计器（schema v10 正向 + 15/15 篡改拒收）、低并发 18 浏览器文件（193 用例）**全部通过，未发现任何 S05 新增缺陷或回归**。
3. **全量 `pnpm test:e2e` 稳定性如实报告（单列既有观察与测试设施故障）**：
   - 全量默认并发（`availableParallelism=10`）下连续 4 遍为 **2/4 全绿、2/4 各偶发 1 例失败**，且两处均已实证为 **B04.3 既有竞态**（均未在 S05 改动）：
     - **既有前端焦点竞态 + 测试同步缺口**（非 S05 回归，非离线/暂停缺陷）：`web/SelectionReply.tsx:322–326`（`rAF` 异步抢焦）在 Run 3 导致 `tests/b043.browser.ts:265`（`F52 Chrome 1440`）`发送` 按钮置灰超时（已独立 8 并发 2/8 复现并截屏取证）；
     - **既有测试桩工具竞态**（纯测试设施故障）：`tests/network-site.ts:63`（轮询 0 字节 `.calls` 文件）在 Run 2 导致 `tests/b043.browser.ts:196`（`F52 Chrome 375`）`JSON.parse("")` 报错。
   - **提请常驻 QA / Lead 按既定裁决口径决定**：因原卡 `S05-A5` 要求如实回报全量回归结果，严禁以单跑冲抵全量；上述两项均已给出精确文件行号、独立复现证据与单行级修复方案，可由常驻 QA 结合 S05 不扩界原则裁定是否作为既有观察/测试工具故障单列放行，或要求在全量 `pnpm test:e2e` 稳定全绿后再签收。

---

## 7. 源码完整性校验与资源清理核实

- **源码 SHA-256 零修改核实**：
  - 执行前基线：`00-source-sha256-before.txt`（150 项，摘要 `7a9e5bccc17c1b841e62f84a3b8fd18e68baf0c991187ae3f0694907915e9258`）
  - 执行后复核：`05-source-sha256-after.txt`（150 项，摘要 `7a9e5bccc17c1b841e62f84a3b8fd18e68baf0c991187ae3f0694907915e9258`）
  - `diff -u` 退出码 `0`、0 行差异；`repo-r2-rev6` 内除 `dist/` 构建产物外无任何新增源码或临时文件（`05-repo-files-after.txt` 共 156 项 = 150 文件 + 6 目录）。
- **残留进程与端口核实**：
  - `ps aux` 排查 `repo-r2-rev6` / `qa-r2-rev6` / `diagnose-f52` / `verify-historical-auditors` / `b042-chrome` / `b043-browser` / `bc-network`：**0 残留 Node / Chrome 进程**；
  - `lsof -nP -iTCP -sTCP:LISTEN` 核对现存监听 `node` 进程均为本任务启动前（17:45 / 19:10–19:18 / Nov 5）已存在的系统或同级任务进程，**本任务无任何残留监听端口**；
  - `verify-historical-auditors.ts` 创建的临时目录已在 `finally` 中 `rmSync` 清理完毕。

## 8. 证据文件索引（`../../s05-1e6cc801-r2-macmini/r2-rev6-evidence/`）

- `00-source-sha256-before.txt`、`05-source-sha256-after.txt`、`05-repo-files-after.txt`
- `01-pnpm-check.log`、`01-pnpm-build.log`、`01-pnpm-test-headless.log`
- `02-upgrades-full.log`、`02-upgrades-summary.txt`
- `verify-historical-auditors.ts`、`02-historical-auditors.json`
- `03-s05-a5-01-diff.patch`、`03-b042-5runs.log`、`03-b042-run-1..5.log`、`03-b042-5runs-summary.txt`
- `03-browser-c2-summary.json`、`03-browser-c2-logs/*.log`（18 个文件）
- `04-full-pnpm-test-e2e.log`（Run 1）、`04-full-pnpm-test-e2e-run2.log`（Run 2）、`04-full-pnpm-test-e2e-run3.log`（Run 3）、`04-full-pnpm-test-e2e-run4.log`（Run 4）及 `e2e-run4-artifacts/`
- `diagnose-f52-1440.ts`、`diag-w1..8.log`、`diag-repro-w5-i1.png`/`.json`、`diag-repro-w7-i1.png`/`.json`
