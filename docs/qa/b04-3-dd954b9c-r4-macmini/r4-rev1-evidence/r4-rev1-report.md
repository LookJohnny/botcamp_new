# B04.3 R4 Independent QA Review #1 Report (`r4-rev1`)

## 1. Identity, Target & Environment

| Field | Value |
| --- | --- |
| Reviewer | `r4-rev1` (Independent QA Reviewer #1) |
| Model / Effort | `gemini-4-neon` / `xhigh` |
| Frozen Commit | `dd954b9c35d72544563328d7d019c53a86775b08` |
| Frozen Tree | `1921e4d0b1dea46073bcf82791e8f6e00a3329e8` |
| Parent Commit | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` |
| Isolated Repo | `../../b04-3-dd954b9c-r4-macmini/repo-r4-rev1` (`140` tracked files, `0` diffs, `0` extra files) |
| Runtime | Node `v24.23.0`, pnpm `10.34.9`, Real Google Chrome `159.0.8154.113` |
| Viewports | Desktop `1440x900` (real mouse drag) + Narrow `375x812` (`isMobile: true, hasTouch: true`, CDP `Input.dispatchTouchEvent` 600ms long-press + 12-step drag + `.tap()`) |
| Isolation Boundary | Fresh `pnpm site:init` + `pnpm start` on `127.0.0.1:0`, outer-boundary `sandbox-exec` (`deny network*`) no-network/no-key protocol stub + inert auth helper (`exit 1`), synthetic accounts only, zero external requests, zero real LLM/credential usage |
| Evidence Root | `../../b04-3-dd954b9c-r4-macmini/r4-rev1-evidence/` |

### Overall Verdict
- **Functional / Dual-Screen UI / WAL Audit Verdict**: **PASS** (`0` product defects; `181/181` shipped e2e cross-check PASS; `16/16` independent R4 critical dual-screen Chrome cases PASS; `10/10` independent full dual-screen regression cases PASS; `26/26` fresh sites passed strict 22-table schema-9 WAL + `tests/b043-audit.ts` verification; `32` key PNG screenshots visually inspected at high resolution with zero overflow and zero `pageerror`).
- **Non-Blocking Observations**: `2` cross-session UI freshness observations (`OBS-R4-01`: Lead's requested UI-07 left "最近在做" sidebar observation `msg-redacted`; `OBS-R4-02`: R3-02 cross-session topbar freshness on `409 stale` discovered via screenshot inspection) + `1` benign CSP probe note (`OBS-R4-03`: Zod v4 `Function('')` fallback under strict `default-src 'self'`). None involve data loss, unauthorized writes, or contract violations.
- **Unverified / Out-of-Scope Boundaries**: Real Claude CLI authentication, real cloud LLM semantic quality/cost/throughput, real physical touch devices (CDP touch emulation used), and formal 1,000-concurrency load testing (owned by resident QA / sibling reviewers).

---

## 2. Build & Shipped Browser Cross-Check

1. **Frozen Tree Verification**: SHA-1 blob comparison against `git-mirror.git` commit `dd954b9c35d72544563328d7d019c53a86775b08` confirmed exact match (`tracked=140, mismatches=0, extra=0`) both before build and after final cleanup (`dist/` removed).
2. **`pnpm build`**: Exited `0` (`tsc --noEmit` + `vite build`, 2311 modules transformed in 303ms). Log: `logs/pnpm-build.log`.
3. **Full Shipped `pnpm test:e2e`** (16 `tests/*.browser.ts` files, executed with `GIT_DIR=.../git-mirror.git GIT_WORK_TREE=.../repo-r4-rev1` so `network-legacy.browser.ts` verified schema-7 upgrade in real Chrome, with isolated `BC_EVIDENCE` subsequently deleted):
   - **Result**: **181 / 181 PASS**, `0` fail, `0` skipped, `0` cancelled, exit code `0`, duration `260,144ms` (`4m20s`). Log: `logs/shipped-e2e.log`.

---

## 3. Independent R4 Critical Dual-Screen Chrome Suites (`16/16 PASS`)

Script: `scripts/r4-critical-chrome.mjs` (shared harness `scripts/harness.mjs`) · Raw log: `logs/r4-critical-chrome.log` · Structured JSON: `logs/r4-critical-results.json`.

### 3.1 R3-02 Dual-Screen SelectionReply Re-Consent (`6/6 PASS`)
Tested all 3 modes (`review-selection`, `review-whole`, `ask`) on both `1440x900` and `375x812`:
- Sequence per case: gen-1 stub non-zero exit -> `503 unknown` (1 stub call) -> retry same key -> `503 unknown` (still 1 stub call) -> cross-session disable (`gen 1->2`) -> retry -> `503 disconnected` + `agent.info:200` (topbar -> `助手设置 · 未授权`, still 1 stub call) -> cross-session re-enable (`gen 2->3`, zero auto-resubmit) -> click `原请求重试` -> **`409 stale`** (NEVER stuck in infinite `503 disconnected` loop!).
- Verified exact preservation on `409 stale`:
  - `review-selection` & `review-whole`: alert `原助手授权已变更，问题、引用和所选资料已保留。请核对后重新发送。` (does NOT prompt to edit/preview/reselect), original question, whole-draft `核对原句` focus (`review-whole`), quote, and checked material checkbox all preserved, `原请求重试` replaced by `发送`.
  - `ask`: alert `原助手授权已变更，问题和引用已保留。请核对后重新发送。`, quote & question preserved.
- Explicit click `发送`: sends with brand-new `requestKey` (`newKey !== oldKey`), succeeds `200`, total stub calls = `2`, `0` new versions in DB, 22-table WAL + `b043-audit.ts` PASS.
- **Visual Inspection Discovery (`OBS-R4-02`)**: See Section 5 below regarding topbar text during cross-session `gen 2 -> 3` `409 stale`.

### 3.2 R3-03 Dual-Screen SelectionReply Rewrite First-Termination & One-Click Recovery (`2/2 PASS`)
Tested on both `1440x900` and `375x812`:
- **Part A (Explicit Cancel First-Termination)**: Browser rewrite preview -> `取消预览` -> DB `revision_previews.value_digest IS NULL`, `expires = 9007199254740991` (`Number.MAX_SAFE_INTEGER`, distinct from consent sentinel `9007199254740989`). Same-session `revision.status` -> `200 cancelled`; old `confirm` returns **`422 clarify`** before toggle, **`422 clarify`** while assistant disabled (NEVER flips to `503 disconnected`), and **`422 clarify`** after re-enable.
- **Part B (Disabled While Preview Ready -> One-Click Recovery, Unchanged Draft)**: Ready rewrite preview -> cross-session disable -> click `确认改稿` ONCE:
  - Exact request chain: `task.revise:503` -> automatic read-only `revision.status:409` -> `agent.info:200` (`enabled: false`) -> `task.read:200`.
  - Zero redundant `原请求重试` click required (`原请求重试` button count = `0`).
  - Topbar updated to `助手设置 · 未授权`; alert `原助手预览已失效，引用和要求已保留。未启用时请打开上方「助手设置」，重新预览后再确认。`; selection quote and user instruction preserved; DB `revision_previews.expires = 9007199254740989` (`Number.MAX_SAFE_INTEGER - 2`).
  - Re-enabling via topbar `助手设置` triggered **0 auto-generation**; explicit `预览改稿` called stub once with brand-new `requestKey`; explicit `确认改稿` delivered V2 once.
- **Part C (Disabled + Re-Enabled While Preview Ready)**: Single click on `确认改稿` ran the same read-only check -> topbar stayed `助手设置 · 已启用`, selection & instruction preserved, prompted `重新预览`, zero extra click, zero auto-generation.

### 3.3 R4-DEV-02 / UI-07 Cross-Session Disable + V1->V2 Advance + Controls A & B (`6/6 PASS`)
Tested on both `1440x900` and `375x812`:
- **UI-07 Main**: Ready V1 rewrite preview -> another session disables assistant AND appends `V1 -> V2` -> click `确认改稿` on original tab:
  - Verified ALL three re-fetches: `task.revise:503` -> `revision.status:409` -> `agent.info:200` (`enabled: false`) -> `task.read:200` (2 versions).
  - Topbar updated to `助手设置 · 未授权`; editor preserved viewed V1 while removing `最新` badge from V1 and clearly indicating **`当前最新 V2`** in `.revise .tools` and **`查看 V2 最新`** in `.versions`; stale selection cleared (`.quotation` count = `0`); user requirement `改成柔和语气` preserved; alert `稿件或选区已更新，请重新选择。要求已保留。`; **0 new stub calls** (total `1`), **0 miswrites**, **NO V3** (DB `versions = 2`).
- **UI-07 Control A (Disable ONLY, draft stays V1)**: Topbar updated to `助手设置 · 未授权`, selection quote & input preserved, prompted `重新预览`, 0 new stub calls, 0 new versions; after re-enable, explicit `预览改稿` + `确认改稿` delivered V2 cleanly.
- **UI-07 Control B (Head V1->V2 ONLY, assistant stays enabled)**: `task.revise:409` -> `task.read:200`; topbar stayed **`助手设置 · 已启用`** (did NOT falsely claim assistant disabled); alert `稿件或选区已更新，请重新选择。要求已保留。` (no mention of disconnect/settings); stale selection cleared, input preserved, `当前最新 V2` shown, 0 new stub calls, NO V3.

### 3.4 Mandatory UI-07 Left "最近在做" Sidebar Observation (`msg-redacted` — Observation ONLY)

Observed identically on BOTH Desktop `1440x900` (persistent left `<aside>`) and Narrow `375x812` (mobile drawer via `打开任务列表`):

| Checkpoint | Observed on `1440x900` | Observed on `375x812` | Network Calls Fired | Screenshots |
| --- | --- | --- | --- | --- |
| **CP1: Immediately after auto reread on old confirm** | Sidebar item shows **`V1 · 12月22日 17:49`** (old excerpt). Main pane stays on viewed `V1` (without `最新` tag) while `.revise .tools` shows **`当前最新 V2`** and `.versions` shows **`查看 V2 最新`**. | Drawer item shows **`V1 · 12月22日 17:50`**. Main pane shows same `V1` card + **`当前最新 V2`** + **`查看 V2 最新`**. | `task.revise:503`, `revision.status:409`, `agent.info:200`, `task.read:200` (no `task.list`) | `ui07-sidebar-cp1-after-reread-1440.png`, `ui07-sidebar-cp1-after-reread-375.png` |
| **CP1b: Click that task in "最近在做" right then (before manual `刷新`)** | Clicking the `V1`-labeled item immediately opens **`V2 最新 本地文字追加 正文.txt`** with full V2 body (`补充预算说明。`). Sidebar label remains `V1` because `open()` only calls `task.read`. | Tapping the `V1`-labeled item immediately closes drawer and opens **`V2 最新 本地文字追加 正文.txt`** with full V2 body. | `task.read:200` | `ui07-sidebar-cp1b-after-click-1440.png`, `ui07-sidebar-cp1b-after-click-375.png` |
| **CP2: Click manual `刷新` in "最近在做"** | Sidebar item immediately updates from `V1` -> **`V2 · 12月22日 17:49`** with updated excerpt `季度总结 周五交终稿。 补充预...`. | Drawer item immediately updates from `V1` -> **`V2 · 12月22日 17:50`** with updated excerpt. | `task.list:200` | `ui07-sidebar-cp2-after-refresh-1440.png`, `ui07-sidebar-cp2-after-refresh-375.png` |
| **CP3: Cold reopen (`page.reload()` + login)** | Sidebar shows **`V2 · 12月22日 17:49`**; clicking opens **`V2 最新`**. | Drawer shows **`V2 · 12月22日 17:50`**; tapping opens **`V2 最新`**. | `task.list:200`, `chat.list:200`, `task.read:200` | `ui07-sidebar-cp3-cold-reopen-1440.png`, `ui07-sidebar-cp3-cold-reopen-375.png` |

- **Explicit Classification (`msg-redacted`)**:
  1. **Editor pane (`Delivery`)**: *Viewing selected old version (`V1`) with updated draft metadata* — `Workspace.tsx` (`L326`) calls `setDraft(read)` without resetting `Delivery`'s `active` version state (`L45`), so the user stays on `V1` (not abruptly jumped mid-read) while `当前最新 V2` and `查看 V2 最新` visibly advertise the new head.
  2. **Left "最近在做" sidebar (`aside nav`)**: *Refreshable list snapshot* — `Workspace.tsx` (`L326`) updates `draft` without invoking `refresh()` (`task.list`), so the sidebar keeps its prior `task.list` snapshot (`V1`) until manual `刷新` (`CP2`) or cold reload (`CP3`). Crucially, clicking the item at `CP1b` fetches fresh `task.read` and opens latest `V2`.
  3. **Actual business data inconsistency**: **NONE** — SQLite WAL contains consistent V1+V2, `task.read` returns V2, clicking opens V2, no V3 created, 0 miswrites.

### 3.5 X18 Owner Approval & Owner Denial UI (`2/2 PASS`)
Tested ALL THREE delegated operations (`continue`, `shorten`, `rewrite`) for BOTH owner approve (`同意这份候选稿`) and owner deny (`拒绝这份候选稿`) on BOTH `1440x900` and `375x812`:
- Delegate preview never leaked candidate `body`/`replacement`; unapproved delegate confirm returned `200 pending` with 0 version bump.
- Owner `本人审批` modal displayed full base draft, full proposed candidate text, instruction, helper identity (`writer`), base/latest versions, and expiry.
- Zero version bump on both owner approve and owner deny.
- **R4-DEV-01 / CX-01 / CX-02 + Rewrite Denial Permanence Matrix**: After owner clicked `拒绝这份候选稿`, old delegate confirm for `continue`, `shorten`, AND `rewrite` returned **`422 clarify`** across all 4 stages (`before_toggle`, `while_disabled`, `after_reenable`, `after_cold_restart`), with `0` new stub calls and `0` version bumps.
- After owner clicked `同意这份候选稿`, delegate confirm succeeded (`200 completed`) once per operation (versions `2 -> 3 -> 4 -> 5`), exact proposed body persisted, and replay returned identical receipt with `0` extra version bumps.

---

## 4. Independent Full Dual-Screen Regression (`10/10 PASS`)

Script: `scripts/r4-regression-chrome.mjs` · Raw log: `logs/r4-regression-chrome.log` · Structured JSON: `logs/r4-regression-results.json`.

| Case (`1440x900` & `375x812`) | Key Assertions Verified | Status |
| --- | --- | --- |
| `REG_X01_X15_empty_site_dual_states` | `README.md` documents all R4 contracts (`data_version`, `9007199254740989`, `409 stale`, `422 clarify`, `--history-only`, `BC_CONTINUE_READONLY=1`). Unconfigured site: empty welcome, `助手设置 · 未连接`, `整理成稿` fails closed `503` preserving input, `原样保存` succeeds with 0 agent calls. Configured site: default `未授权`, explicit enable -> `已启用`, `整理成稿` succeeds (1 call). | PASS (2/2) |
| `REG_X02_X16_Y05_same_title_zero_egress` | Two same-title V3 tasks (`同名季度方案`) + one unchecked hidden V3 task (`机密隐藏预算表`). Stub received ONLY `{ operation: 'choose', instruction, tasks: [{title, latest:3}, {title, latest:3}] }` — 0 hidden title/body egress, 0 draft body egress, 0 `taskId` egress. Clicking suggestion opened target V2 via `task.read` only with 0 writes (`Y05`). | PASS (2/2) |
| `REG_X03_X06_X08_X09` | `X03`: Two distinct valid outputs for same input rendered & saved faithfully. `X06`: Non-prefix strictly shorter `task.shorten` candidate with rewritten opening accepted & saved. `X08`: `[0,1,0]` deduped to `[0,1]` (`资料 1 → 资料 2`) and `[1,0,1]` deduped to `[1,0]` (`资料 2 → 资料 1`), 0 version bumps. `X09`: Editing V3 when head is V5 produced V6 with `baseVersionId=V3`, `expectedLatestVersionId=V5`, V5 unchanged (0 V5 drift); Compare defaulted to `原底稿 V3 → V6` (swap enabled -> `V6 → V3`), and both `V2 → V2` and `V3 → V3` disabled `互换左右版本`. | PASS (2/2) |
| `REG_Y04_Y09_hidden_supersede_and_reconsent` | `Y04`: Rival preview superseding slot when `document.hidden=true` closes preview cleanly, preserves input, 0 writes. `Y09`: Re-consent `409 stale` recovery + explicit new-key resend verified for `organize`, `continue`, AND `shorten` on both screens. | PASS (2/2) |
| `REG_readonly_isolation_selectionchange` | `BC_CONTINUE_READONLY=1`: existing continue receipt replays `200`, new continue blocked `403`, UI displays `追加正文` instead of `继续修改`. `SelectionReply` `selectionchange`: mouse/CDP-touch drag outside `<pre>` preserves active quote, question, and checked note in both ready and offline `503` retry states. `403` moved note clears workspace with zero note leak. `401` server-side `session.logout` returns to login and switching to account `b` leaks zero draft/task content. | PASS (2/2) |

---

## 5. Non-Blocking Observations

1. **`OBS-R4-01` (Requested by Lead `msg-redacted`) — UI-07 Left "最近在做" Sidebar Snapshot**: Documented in full in Section 3.4 above. Classified cleanly as refreshable `task.list` snapshot (`V1` -> `V2` on manual `刷新` or reload; clicking immediately opens `V2`) + editor keeping user on selected `V1` while showing `当前最新 V2`; zero business data inconsistency.
2. **`OBS-R4-02` (Discovered via Screenshot Inspection) — R3-02 Cross-Session Topbar Freshness on `409 stale`**:
   - **Evidence**: `screenshots/r3-02-review-selection-stale-1440.png`, `r3-02-review-whole-stale-375.png`, `r3-02-ask-stale-1440.png`, `r3-02-ask-stale-375.png`.
   - **Behavior**: If Session 2 disables the assistant -> Session 1 retries and gets `503 disconnected` (which dispatches `agent-settings-changed`, updating topbar to `助手设置 · 未授权`) -> Session 2 re-enables the assistant -> Session 1 clicks `原请求重试` and receives `409 stale` (`原助手授权已变更...`), `web/SelectionReply.tsx` (`L349` for `task.review`, `L463` for `task.revise(ask)`) does not dispatch `agent-settings-changed` on `stale`, so the topbar remains at its previous `助手设置 · 未授权` snapshot until `助手设置` is opened or the page reloads — even though consent is now active and clicking `发送` immediately succeeds `200`. (Note: re-enabling in the *same* tab via `助手设置` updates the topbar immediately.)
   - **Classification**: Low-severity cross-session header cache freshness observation (not a functional blocker; outside UI-07 scope which specifically covers cross-session disable + rewrite confirm).
3. **`OBS-R4-03` — Benign CSP Fallback Note from Zod v4 JIT Probe**: `src/server.ts` enforces strict `Content-Security-Policy: default-src 'self'; frame-ancestors 'none'; base-uri 'none'`. On page load, bundled Zod v4 executes its feature probe `try { Function('') } catch {}` which CSP properly blocks, emitting Chrome's console note `"Note that 'script-src' was not explicitly set, so 'default-src' is used as a fallback."` with `0` `pageerror`s and safe non-JIT operation.

---

## 6. Visual Screenshot Inspection Log (`32` PNGs Inspected at High Resolution via `read_file`)

Total screenshots captured: `42` under `screenshots/`. Key `32` PNGs visually verified at `MediaResolution: high` (zero horizontal overflow, zero clipped buttons/modals, exact Chinese copy verified):

1. `r3-02-review-selection-stale-1440.png` — Desktop `review-selection` `409 stale` alert, quote, question, checked material, `发送` button (observed `OBS-R4-02` topbar `未授权`).
2. `r3-02-review-selection-stale-375.png` — Narrow `375x812` `review-selection` `409 stale` state, clean vertical wrap, zero overflow.
3. `r3-02-review-whole-stale-1440.png` — Desktop `review-whole` `409 stale`, `核对原句` + question + checked material preserved.
4. `r3-02-review-whole-stale-375.png` — Narrow `review-whole` `409 stale`, clean layout.
5. `r3-02-ask-stale-1440.png` — Desktop `ask` `409 stale`, `问字数或原意` active, quote & question preserved.
6. `r3-02-ask-stale-375.png` — Narrow `ask` `409 stale`, zero overflow.
7. `r3-03-oneclick-disabled-1440.png` — Desktop R3-03 one-click recovery: topbar `未授权`, quote & input preserved, `预览改稿` ready (no `原请求重试`), explicit `原助手预览已失效...重新预览后再确认` alert.
8. `r3-03-oneclick-disabled-375.png` — Narrow R3-03 one-click recovery, clean spacing.
9. `r3-03-delivered-1440.png` — Desktop R3-03 post-recovery explicit re-preview + confirm delivered `V2 最新 选区改稿`.
10. `ui07-main-before-1440.png` — UI-07 desktop before confirm: topbar `已启用`, sidebar `V1`, `V1 最新`, rewrite preview ready.
11. `ui07-main-after-reread-1440.png` — UI-07 desktop after auto reread: topbar `未授权`, quote cleared, requirement `改成柔和语气` preserved, `当前最新 V2`, `稿件或选区已更新，请重新选择。要求已保留。`.
12. `ui07-main-after-reread-375.png` — UI-07 narrow after auto reread: identical state, crisp narrow layout.
13. `ui07-sidebar-cp1-after-reread-1440.png` — UI-07 desktop CP1: left sidebar shows `V1` while main form shows `当前最新 V2`.
14. `ui07-sidebar-cp1-after-reread-375.png` — UI-07 narrow CP1: mobile drawer shows `V1`.
15. `ui07-sidebar-cp1b-after-click-1440.png` — UI-07 desktop CP1b: clicking sidebar `V1` item immediately opens `V2 最新` (`补充预算说明。`).
16. `ui07-sidebar-cp2-after-refresh-1440.png` — UI-07 desktop CP2: clicking `刷新` updates sidebar to `V2` + updated excerpt.
17. `ui07-sidebar-cp2-after-refresh-375.png` — UI-07 narrow CP2: tapping `刷新` updates drawer item to `V2` + updated excerpt.
18. `ui07-sidebar-cp3-cold-reopen-1440.png` — UI-07 desktop CP3: after `page.reload()`, sidebar shows `V2` and opens `V2 最新`.
19. `ui07-controlA-disable-only-1440.png` — UI-07 Control A desktop: topbar `未授权`, `V1 最新`, selection quote & input preserved.
20. `ui07-controlA-disable-only-375.png` — UI-07 Control A narrow: topbar `未授权`, selection quote preserved.
21. `ui07-controlB-head-only-1440.png` — UI-07 Control B desktop: topbar stays `已启用`, `当前最新 V2`, reselect prompt without false disable claim.
22. `ui07-controlB-head-only-375.png` — UI-07 Control B narrow: topbar stays `已启用`, `当前最新 V2`, zero overflow.
23. `x18-deny-continue-1440.png` — X18 desktop `本人审批` modal for delegated `continue` (full base V1, full candidate, approve/deny buttons).
24. `x18-deny-rewrite-375.png` — X18 narrow `本人审批` modal for delegated `rewrite` (full base V2, full candidate, zero overflow).
25. `x18-approve-continue-1440.png` — X18 desktop `本人审批` approve dialog for `continue`.
26. `x18-approve-rewrite-375.png` — X18 narrow `本人审批` approve dialog for `rewrite`.
27. `reg-x02-x16-same-title-1440.png` — Two checked same-title V3 tasks + one unchecked hidden task (`机密隐藏预算表`), local short IDs & suggestions shown cleanly.
28. `reg-x08-citations-1440.png` — Desktop review result card showing `引用顺序 · 资料 2 → 资料 1` and `已引用` badges.
29. `reg-x08-citations-375.png` — Narrow review result card showing `引用顺序 · 资料 2 → 资料 1`, zero overflow.
30. `reg-x09-compare-swap-1440.png` — Desktop `V3 → V6` background notice + Compare `V3 → V3` swap button disabled.
31. `reg-x09-compare-swap-375.png` — Narrow `V3 → V6` background notice + Compare `V3 → V3` swap button disabled.
32. `reg-continue-readonly-375.png` — Narrow `BC_CONTINUE_READONLY=1` view showing `追加正文` instead of `继续修改`, zero overflow.

---

## 7. Two-Axis Code Review (`code-review/SKILL.md`) & Skill Usage Record

### Skill Usage Record
- **`$HOME/.agents/skills/code-review/SKILL.md`**: Read and applied to fixed point `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15..dd954b9c35d72544563328d7d019c53a86775b08` (`15 files changed, +2098/-211`). Per worker rules ("Do only this task, yourself: no subagents"), both axes (Standards and Spec) were executed independently by `r4-rev1` without spawning subagents and reported separately below.
- **`$HOME/.agents/skills/diagnosing-bugs/SKILL.md`**: Read and applied when diagnosing (a) Chrome's CSP `default-src` console note during initial harness execution (traced directly to bundled Zod v4's `try { Function('') } catch {}` probe via bundle grep, confirmed zero `pageerror` and strict CSP intact) and (b) R3-03 session-binding `403` vs `422` during harness bring-up (confirmed server properly enforced session-bound `revision_previews` digest). No product bug required a standalone exit-code-1 repro script.

### Two-Axis Code Review (`bb0c52de..dd954b9c`)

#### Standards
- **Documented standards checked**: `AGENTS.md`, `team/Dev.md`, `team/QA.md`, `README.md`, TypeScript strict checks (`pnpm check`).
- **Hard standard violations**: **0**. Zero type errors, zero external dependencies added, schema-9 compatibility preserved, `README.md` updated in sync with behavior.
- **Baseline Fowler Smells (judgement calls only)**:
  1. *Possible Primitive Obsession* (`src/agent.ts` L10-11, `src/revision.ts` L224): `revision_previews.expires` encodes four distinct lifecycles via sentinel integers (`Number.MAX_SAFE_INTEGER`, `MAX_SAFE_INTEGER - 1`, `MAX_SAFE_INTEGER - 2`, negative numbers, `0`) when `value_digest IS NULL`. Documented and explicitly approved by Lead's R4 schema-9 P1 trade-off (`B04.3-R4-改写失效与重新预览.md`), so overridden by project decision; noted only as a maintenance boundary.
  2. *Possible Feature Envy / Scattered Refresh Coupling* (`web/SelectionReply.tsx` L343, L459, L468 vs `web/AgentSettings.tsx` L36): Cross-session header sync relies on custom window event `'agent-settings-changed'` dispatched at three separate `disconnected` sites in `SelectionReply.tsx`, omitting `stale` sites (leading to `OBS-R4-02`).

#### Spec
- **Spec sources**: `B04.3-R4-交验清单.md`, `B04.3-R3-联合复审与第四轮退修.md`, `B04.3-R4-改写失效与重新预览.md`, `B04.3-QA-合并版补充核验.md`.
- **Missing / partial requirements**: **0 blocking gaps**.
  - R3-01 (`src/approval.ts`): Short read snapshot (`BEGIN`) + out-of-transaction `PRAGMA data_version` double-check (up to 3 attempts, `unavailable` on continuous contention), `grant.decide` kept in `BEGIN IMMEDIATE`.
  - R3-02 (`src/assisted.ts` L119, `web/SelectionReply.tsx` L349/L271): `task.review` (selection & whole) and `task.revise(phase:'ask')` return `409 stale` after re-consent, preserving all inputs & checked materials and never auto-resubmitting.
  - R3-03 (`src/agent.ts`, `src/revision.ts`, `web/SelectionReply.tsx` L450-462): First-termination facts preserved; consent retirement uses `cancelledByConsent = Number.MAX_SAFE_INTEGER - 2`; UI immediately runs read-only `revision.status` + `agent.info` + `task.read` on first confirm click.
  - R4-DEV-01 (`src/assisted.ts` L106-109): Owner-denied delegated `continue`/`shorten` confirm checks `agent_approvals(call_id, preview_id, decision='denied')` bound to exact `grant_id`, keeping `422 clarify` across disable/re-enable/restart.
  - R4-DEV-02 / UI-07 (`web/SelectionReply.tsx` L248, L459): `matchesSelection` checks `read.taskId`, `agent-settings-changed` refreshes topbar even when target changed; Controls A & B behave accurately.
- **Scope creep**: **0**.
- **Minor Spec-Adjacent Observations**: `OBS-R4-01` (UI-07 sidebar snapshot, explicitly classified per `msg-redacted`) and `OBS-R4-02` (R3-02 cross-session topbar not refreshed on `409 stale`).

**Two-Axis Summary**: Standards: `0` hard violations, `2` judgement-call smells (worst: sentinel overloading in `revision_previews.expires`, explicitly authorized by Lead for schema-9 compatibility). Spec: `0` missing/broken requirements, `0` scope creep, `2` non-blocking cross-session UI freshness observations (`OBS-R4-01`, `OBS-R4-02`).

---

## 8. 22-Table Schema-9 WAL Audit & Post-Run Cleanup Verification

- **Database Audits**: Every one of the `26` independent Chrome test cases (`16` critical + `10` regression) stopped `pnpm start` cleanly and verified on the stopped SQLite DB:
  - `PRAGMA journal_mode = wal`
  - `PRAGMA user_version = 9`
  - `PRAGMA integrity_check = ok`
  - `PRAGMA foreign_key_check = []`
  - Exact `22` schema-9 tables present (`agent_approvals`, `agent_calls`, `agent_consent`, `agent_grants`, `agent_history`, `approvals`, `assistants`, `draft_actions`, `files`, `grants`, `identities`, `messages`, `progress`, `receipts`, `reviews`, `revision_jobs`, `revision_previews`, `revisions`, `sessions`, `site`, `tasks`, `versions`)
  - Independent `node tests/b043-audit.ts <site.sqlite>` exit code `0`.
- **Cleanup Verification**:
  - `repo-r4-rev1/dist` deleted; `repo-r4-rev1` verified at `tracked=140, mismatches=0, extra=0` against `dd954b9c`.
  - Source repo `../../../..` strictly untouched by `r4-rev1`.
  - All temporary sites (`$TMPDIR/r4-rev1-shipped-e2e-evidence`, `$TMPDIR/r4-*`, `bc-network-*`, `b043-*`, `bc-ui-*`) deleted.
  - `0` residual Chrome/Node processes.
  - `0` `*.token` / `*.sqlite*` files and `0` secret/credential hits inside `r4-rev1-evidence/`.
