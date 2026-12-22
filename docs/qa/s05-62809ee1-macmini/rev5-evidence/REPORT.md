# S05-A4 独立验收报告（s05-rev5）

- **任务编号**：`task-redacted`（`s05-rev5`）
- **复核范围**：原卡 `S05-A4`（界面与独立观察：桌面鼠标/键盘 1280×800 + 窄屏触控模拟 390×844）
- **冻结提交**：`62809ee1a0f71cab17e99e49abbfd48982d1f466`（父版 `98e7166a190db83f119c0b7f0bfc030d76882893`，树 `35cb63fac6b133b61854c42245fcaf54c1801f45`）
- **专属隔离副本**：`../../s05-62809ee1-macmini/repo-rev5`（仅执行 `pnpm build` 生成 `dist/`，未修改任何产品源码）
- **专属证据目录**：`../../s05-62809ee1-macmini/rev5-evidence`
- **执行环境**：macOS (Mac mini), Node `v24.23.0`, pnpm `10.34.9`, Playwright `1.58.0` 驱动真实 Google Chrome `159.0.8154.113`
- **裁决结论**：**通过（PASS）** — 桌面端 8 项路径与窄屏触控模拟 8 项路径及补充原始 `node src/server.ts`/纯键盘/全断网重连校验全部通过；**阻断缺陷 0 项**；**非阻断观察 2 项**（单列，不构成退修或阻断门槛）。

---

## 一、实测分层与未测边界声明

严格按 `01-原卡七行与S05-R01判定基准.md` 与 `msg-redacted` 口径分列，不跨层代签：

| 层级 | 实测对象与事实 | 边界声明 |
|---|---|---|
| **真实业务、持久化与浏览器层（已实测）** | 经 `node src/setup.ts` 初始化的隔离默认 SQLite WAL 站点（双独立站点 `site-desktop`、`site-mobile` 及补充站点 `site-extra`）；真实 `src/server.ts` 启动的双独立 OS 服务进程（进程 A 供浏览器访问、进程 B 作独立 API 观察与并发派发探针，PID 与回环端口各自独立）及原生 `node src/server.ts` 进程；真实 Google Chrome `159.0.8154.113` 渲染构建产物 `dist/`；桌面鼠标/键盘操作与窄屏 `390×844` `tap` 触控事件；浏览器外链请求数 = 0，未捕获 `pageerror` = 0。 | 仅验证本机回环隔离站点与合成开发账号 `a`/`b`。 |
| **外层无网无密钥进程替身层（已实测，仅证协议与控制链路）** | `rev5-evidence/stubs/claude-stub-desktop.mjs`、`claude-stub-mobile.mjs`（`chmod 0700`，无网络调用、无 API 密钥）与 `stubs/auth-helper.sh`；经真实 `src/native.ts` `execFile` 以隔离 `env` 拉起子进程并独立写入见证日志 `witness-desktop.ndjson` / `witness-mobile.ndjson`，覆盖正常整理、长耗时在途 `SIGTERM` 捕获及迟到输出拒交。 | 仅验证真实子进程派发、租约、确认回执与取消/暂停/解绑拦截协议；**不代表**真实外部大模型推理质量或真实云端账号登录。 |
| **窄屏触控模拟层（已实测，明确非物理真机）** | Playwright 真实 Chrome 上下文 `{ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-CN' }`，全流程使用真实触控 `tap()` 并逐控件核验水平无溢出、视口内可点击与 `elementFromPoint` 无遮挡。 | **属于桌面浏览器窄屏触控模拟，非物理真机（iOS/Android）实测**。 |
| **本卡未测边界（明确单列，不代签）** | 真实外部 LLM 推理质量与计费、真实用户云端/CLI 登录凭据、物理手机真机触控、多机发现与远程配对（S18）、云端 PostgreSQL 部署。 | 均不在 S05-A4 放行范围内。 |

---

## 二、脚本路径、执行命令与退出码

| 步骤 | 路径 / 命令 | 退出码 | 摘要 |
|---|---|---:|---|
| 1. 构建验证 | `source $BOTCAMP_ENV && cd ../../s05-62809ee1-macmini/repo-rev5 && pnpm build` | `0` | `tsc --noEmit` 与 `vite build` 均通过，产出 `dist/index.html`、`dist/assets/index-*.{js,css}`（510ms）。 |
| 2. 双进程双屏主验收 | `source $BOTCAMP_ENV && node ../../s05-62809ee1-macmini/rev5-evidence/verify-s05-a4.mjs` | `0` | 桌面端 1280×800（8/8 PASS，16 张截图）+ 窄屏触控模拟 390×844（8/8 PASS，16 张截图）；全程耗时 38s；原始 JSON 见 `rev5-evidence/results.json`。 |
| 3. 原始 `node src/server.ts`、纯键盘与全断网重连补充验证 | `source $BOTCAMP_ENV && node ../../s05-62809ee1-macmini/rev5-evidence/verify-s05-a4-extra.mjs` | `0` | 直接运行未封装 `node src/server.ts`，验证纯键盘 `Enter`/`Space`/`Escape` 控制及 `device.control` + `device.status` 同时断网再恢复后的原键幂等复核；原始 JSON 见 `rev5-evidence/extra-results.json`。 |

配套独立文件：
- 双节点服务启动器（调用真实 `src/site.ts`、`src/native.ts`、`src/server.ts`）：`../../s05-62809ee1-macmini/rev5-evidence/qa-server-node.mjs`
- 离线无密钥执行替身：`../../s05-62809ee1-macmini/rev5-evidence/stubs/claude-stub-desktop.mjs`、`claude-stub-mobile.mjs`、`auth-helper.sh`
- 独立见证日志：`../../s05-62809ee1-macmini/rev5-evidence/witness-desktop.ndjson`、`witness-mobile.ndjson`

---

## 三、双屏逐项验证与独立观察对照表

进程配置（每端均由全新空账号站点独立启动，互不共用数据）：
- **桌面端（1280×800，鼠标+键盘）**：站点 `ref-redacted`；进程 A `PID 97648`（`127.0.0.1:PORT`，无 watcher）；进程 B `PID 97649`（`127.0.0.1:PORT`，受控真实 `nativeAgent().watch` 门控 + 独立派发探针）。
- **窄屏触控模拟（390×844，`hasTouch: true`，`tap`，非物理真机）**：站点 `ref-redacted`；进程 A `PID 97871`（`127.0.0.1:PORT`，无 watcher）；进程 B `PID 97872`（`127.0.0.1:PORT`，受控真实 `nativeAgent().watch` 门控 + 独立派发探针）。

| 编号 | 验收项（按原卡 S05-A4） | 桌面端 1280×800 实测结果 | 窄屏触控模拟 390×844 实测结果 | 进程 B / 只读 SQLite / 替身独立交叉核对 |
|---:|---|---|---|---|
| **1** | 空账号登录 `a` →「我的 Agent → 助手设置」→「本机设备」与「Claude Code 授权开关」明显分离 → 启用授权并完成首次正常助手派发 | **PASS**（键盘 Enter 登录；`<section class="device">` 与 `Claude Code · 未授权` 垂直间距 `18px`、无嵌套重叠；启用授权后 `Escape` 关窗，首条 `整理成稿` 成稿落库） | **PASS**（`tap` 登录与抽屉核验空账号；`本机设备` 与 `Claude Code · 未授权` 分离间距 `18px`；`tap` 启用并提交 `整理成稿` 落库；无水平溢出/遮挡） | SQLite `journal_mode=wal`、`agent_consent` 匹配 `agentId`、`tasks=1`、`versions=1`、`receipts=1`、`device_leases` 第 1 代 `submitted`；替身见证 `start=1, exit=1`。 |
| **2** | **站点已受理 vs 等待设备确认**：执行端未确认时点「暂停本机」→ 展示「已暂停新派发」「站点已受理」「等待设备确认」，绝不显示「设备已确认」或「本地程序已被即时杀死」 | **PASS**（第 2 代明确展示「已暂停新派发」「站点已受理」「等待设备确认」，未出现「设备已确认」及任何强杀文案；`Claude Code · 已启用` 保持独立不变） | **PASS**（`tap` 暂停本机后文案、分离状态与禁用假文案断言同桌面端全部通过） | **同一时刻**：进程 B `device.status` 返回 `state=paused, gen=2, confirmedAt=null`；进程 B `task.submit(organize)` 立即返回 **HTTP 409 `error=paused`**；只读 SQLite `confirmed IS NULL`、gen 2 仅 `pause` 事件无 `confirmed` 事件；替身启动数仍为 1（零新派发）。 |
| **3** | **真实确认到达后刷新/重开** + 暂停态工作区能力（读历史、原样保存可用；需派发动作提示暂停且保留输入） | **PASS**（放行进程 B 真实 `watch` 后页面自动更新为「设备已确认」；关窗重开及 `page.reload()` 冷重登后状态一致；可读旧稿、`整理成稿` 报错「本机已暂停派发…」且保留输入框原文、`原样保存` 成功） | **PASS**（同上全路径经 `tap` 走通，抽屉打开旧稿、暂停阻断保输入与原样保存全部通过） | 只读 SQLite `confirmed IS NOT NULL` 且事件序列严格满足 `confirm_seq(6) > pause_seq(5)`、`confirmed >= accepted`；原样保存后 `tasks=2` 且替身见证仍为 `start=1`（零本地助手派发）。 |
| **4** | **长耗时在途任务**：暂停后如实展示在途项且不自动取消 → 点「取消在途工作」变为「已请求取消，等待执行端返回」→ 最终未交付、不污染历史 | **PASS**（恢复第 3 代后发起 `[SLOW-INFLIGHT]`，在途打开设置点「暂停本机」切第 4 代，页面显示 `在途 1 项` 与「取消在途工作」按钮；点击后立显「已请求取消，等待执行端返回」；替身延迟返回迟到 JSON 后更新为 `在途 0 项` 及「最近返回 · 第 3 代 · 未交付」） | **PASS**（`tap` 触发长耗时在途、暂停核验未自动取消、`tap` 取消在途并核验「已请求取消，等待执行端返回」与最终「未交付」，全部控件无遮挡可点击） | 暂停时只读 SQLite `cancelled IS NULL, ended IS NULL` 且替身无 `SIGTERM`；点击取消后 `cancelled IS NOT NULL, ended IS NULL`；结束后替身日志含 `start -> sigterm_received -> exit`（含迟到输出），SQLite `device_leases.outcome='discarded'`、`agent_calls.state='cancelled', proposal IS NULL, receipt IS NULL`，`tasks/versions/receipts` 仍为 2（零污染）。 |
| **5** | **恢复派发与新代次派发** + 刷新/重开历史一致 | **PASS**（点「恢复派发」切第 5 代并确认，提交新助手任务成功，整页 reload 重登后侧栏 3 项历史完整一致） | **PASS**（`tap` 恢复第 5 代并完成新任务，reload 重登后抽屉 3 项历史完整一致） | 只读 SQLite `tasks=3, versions=3, receipts=3`，最新租约 `generation=5, outcome='submitted'`；替身见证新增第 3 次执行。 |
| **6** | **解绑与重新绑定**：二次确认提示核对 → 先点「保留绑定」零变化 → 再点「确认解绑」旧凭据失效且历史保留 → 点「重新绑定本机并保持暂停」仍为暂停态 | **PASS**（二次确认明示“解除本站绑定后，旧凭据和租约立即失效。不会解除其他客户端的配对。”；「保留绑定」零写入；「确认解绑」切第 6 代「已解除绑定」；重绑切第 7 代新设备 ID 且维持「已暂停新派发」） | **PASS**（全路径 `tap` 验证二次确认、保留绑定零变化、确认解绑历史保留及重绑保持暂停） | 「保留绑定」前后 `local_device` 与 `device_events` 行数完全一致；解绑后 SQLite `state='unbound', credential IS NULL, tasks=3`；进程 B 派发返回 **HTTP 409 `unbound`**、直接恢复返回 **HTTP 409 `conflict`**；重绑后新 `deviceId` 与新 `credential` 替换旧值，`state='paused'`，进程 B 派发仍返回 **HTTP 409 `paused`**（需另行恢复）。 |
| **7** | **控制断网/丢回执重试**：服务端未收到 + 已提交丢响应两种情况，均出现「核对原请求」、无假成功、原键重试恢复且不重复递增代次 | **PASS**（7A 拦截 `abort` 未达服务端：`gen 7` 保持不变、控件锁定、显示「核对原请求」，原键 `4b3b4979…` 重试升至 `gen 8`；7B 转发提交 `gen 8->9` 后丢弃响应：显示「未收到控制回执…」与「核对原请求」，原键 `ae330c16…` 重试回放同 `receiptId` 且代次停在 `gen 9`） | **PASS**（7A 原键 `be1aba96…` 未达重试 `7->8`；7B 原键 `9e6352d6…` 已提交丢回执重试 `8->9` 回放同 `receiptId` 且不递增至 10） | 网络拦截实证两次重试复用**完全相同的 `requestKey` 与 `expectedGeneration`**；只读 SQLite `device_events` 对每个 `request_key` 严格仅 1 条记录，最终代次均为 `9`（零重复递增）。 |
| **8** | **退出与切号隔离**：退出 `a` 登录非机主 `b` → 零见 `a` 任务/稿件/设备详情，「助手设置」仅见「本机派发由机主控制。」且无控制按钮 | **PASS**（`b` 侧栏「还没有私人稿件」，DOM 不含任何 `a` 稿件或设备号/代次；「助手设置」仅显示「本机派发由机主控制。」，0 个设备控制按钮） | **PASS**（`tap` 抽屉退出登录再登录 `b`，抽屉空态、「助手设置」仅见「本机派发由机主控制。」，0 个设备控制按钮） | 进程 B 以 `b` 令牌实测：`device.status` 返回 **HTTP 403 `forbidden`**、`device.control` 返回 **HTTP 403 `forbidden`**、`task.list` 返回 `tasks: []`。 |

---

## 四、脱敏截图清单与人工视觉复核

所有截图存放于 `../../s05-62809ee1-macmini/rev5-evidence/screenshots/`（共 32 张，均已核查不含登录令牌或真实私密信息；其中重点关键帧已逐张人工视觉检查确认排版清晰、无裁切错位、无误导文案）：

- **桌面端 1280×800（16 张）**：
  1. `desktop-01-settings-separation.png` — 设备区与 Claude Code 授权区清晰分离（已人工看图确认）
  2. `desktop-02-initial-assisted-draft.png` — 首次助手整理成稿落库
  3. `desktop-03-paused-unconfirmed.png` — 暂停后「已暂停新派发」「站点已受理」「等待设备确认」（无虚假确认，已人工看图确认）
  4. `desktop-04-paused-confirmed.png` — 真实确认到达后更新为「设备已确认」（已人工看图确认）
  5. `desktop-05-paused-dispatch-blocked-input-preserved.png` — 暂停态发起整理提示暂停且完整保留用户输入（已人工看图确认）
  6. `desktop-06-paused-literal-save.png` — 暂停态原样保存成功
  7. `desktop-07-paused-with-inflight.png` — 暂停后如实显示 `在途 1 项` 且未自动取消（已人工看图确认）
  8. `desktop-08-inflight-cancel-requested.png` — 点击取消后显示「已请求取消，等待执行端返回」（已人工看图确认）
  9. `desktop-09-inflight-discarded.png` — 在途结束显示 `在途 0 项` 与「最近返回 · 第 3 代 · 未交付」（已人工看图确认）
  10. `desktop-10-resumed-gen5.png` — 恢复派发第 5 代设备已确认
  11. `desktop-11-unbind-confirm-dialog.png` — 解绑二次确认文案与「保留绑定」「确认解绑」（已人工看图确认）
  12. `desktop-12-unbound.png` — 「已解除绑定」与「重新绑定本机并保持暂停」（已人工看图确认）
  13. `desktop-13-rebound-still-paused.png` — 重绑后新设备 ID 且维持「已暂停新派发」（已人工看图确认）
  14. `desktop-14-control-retry-unreceived.png` — 控制请求未达服务端时的「核对原请求」与按钮锁定（已人工看图确认）
  15. `desktop-15-control-retry-dropped-receipt.png` — 服务端已提交但丢响应时的「核对原请求」提示（已人工看图确认）
  16. `desktop-16-non-owner-b-isolation.png` — 非机主 `b` 仅见「本机派发由机主控制。」且无设备控制按钮（已人工看图确认）
- **窄屏触控模拟 390×844（16 张，非物理真机）**：
  - `mobile-01-settings-separation.png` 至 `mobile-16-non-owner-b-isolation.png`（与桌面端 16 步一一对应；已人工看图确认 `mobile-01/03/04/05/07/08/11/12/13/14/15/16` 排版正常、无水平滚动溢出、触控按钮无遮挡）。

---

## 五、只读 SQLite 最终持久化与完整性核对

停服后通过 `sqlite3 -readonly` 独立核对：

| 站点 | `journal_mode` | `integrity_check` | `foreign_key_check` | 最终 `local_device` 状态 | 关键表计数（`tasks / versions / receipts / device_leases / device_events / agent_calls`） |
|---|---|---|---|---|---|
| `site-desktop/site.sqlite` | `wal` | `ok` | 空（0 违规） | `owner=a, gen=9, state=paused, id=4f764228…, confirmed IS NOT NULL` | `3 / 3 / 3 / 3 / 25 / 3` |
| `site-mobile/site.sqlite` | `wal` | `ok` | 空（0 违规） | `owner=a, gen=9, state=paused, id=ef93a9ec…, confirmed IS NOT NULL` | `3 / 3 / 3 / 3 / 25 / 3` |

---

## 六、阻断缺陷与非阻断观察

### 阻断缺陷（0 项）
- 无。原卡 `S05-A4` 全部必验条件（双进程、双端、空账号起跑、受理与确认分离、在途与取消、恢复新代次、解绑与重绑保持暂停、断网/丢回执原键复核、切号隔离与只读库交叉核对）均通过。

### 非阻断观察（2 项，仅记录，不构成阻断门槛）
1. **全断网瞬间「核对原请求」按钮暂随 `device` 清空隐藏、恢复连接后自动复现**：当 `device.control` 丢回执后若紧随其后的 `refresh()`（`device.status`）也同时断网失败，`DeviceSettings.tsx` 会把 `device` 置空并先展示「设备状态暂时无法核实，请刷新。」与「刷新设备状态」，期间「核对原请求」按钮暂不可见；但 `pending` 原请求在组件状态中完整保留，网络恢复刷新后「核对原请求」立即重新出现且复用原 `requestKey` 幂等复核、不重复递增代次（已由 `verify-s05-a4-extra.mjs` 实证）。不存在假成功、误写或不可恢复状态，属非阻断体验观察。
2. **窄屏（390×844）与 800px 高度桌面在展开在途项/解绑确认时弹窗需纵向滚动**：弹窗高度受 `max-height: calc(100dvh - 36px)` 约束，展开内联解绑确认或重试区后底部「停用助手」按钮会位于弹窗可滚动区域下方，向上滚动即可正常点击；「本机设备」全部核心控制按钮均位于首屏可视区且无遮挡，水平溢出均为 0，属非阻断排版观察。

---

## 七、资源清理核实

- 全部 Playwright Chromium / Google Chrome 实例已关闭（`ps aux | grep -iE 'chrome.*--remote-debugging|playwright'` 返回 `NO_ORPHAN_CHROME`）。
- 全部测试服务进程（桌面 A/B、窄屏 A/B、补充原始 `src/server.ts`）与离线执行替身子进程均已退出（`ps aux | grep -E 'qa-server-node|claude-stub|s05-62809ee1-macmini/repo-rev5|verify-s05-a4'` 返回 `NONE`）。
- `../../s05-62809ee1-macmini/repo-rev5` 产品源码零修改；未触碰 `../../../..` 或其他复核员目录。
