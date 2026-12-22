# B04.3 R5 Independent QA Report — `r5-rev1` (Dual-Screen Real Google Chrome)

- **Reviewer**: `r5-rev1` (Gemini Neon XHigh, `gemini-4-neon / xhigh`)
- **Date**: `2026-12-22`
- **Frozen Target Commit**: `98e7166a190db83f119c0b7f0bfc030d76882893`
- **Tree**: `4e427e5c3beb69a765ab4fac8a7d4884449893ff`
- **Parent Commit**: `dd954b9c35d72544563328d7d019c53a86775b08`
- **Isolated Read-Only Copy**: `../../b04-3-98e7166a-r5-macmini/repo-r5-rev1` (`143/143` files, `0` diffs pre-run and post-run; `dist/` cleaned)
- **Runtime**: macOS (Mac mini), Node `v24.23.0`, pnpm `10.34.9`, Google Chrome `159.0.8154.113`
- **Isolation Boundary**: Loopback `127.0.0.1` (`PORT=0`), synthetic data only, outer protocol stub wrapped in `/usr/bin/sandbox-exec -p '(version 1) (allow default) (deny network*)'` with inert auth helper (`exit 1`). Zero real credentials, zero external network calls, zero real LLM calls.
- **Overall Verdict**: **PASS** (`0` blocking defects within original B04.3 & R5 acceptance criteria)

---

## 1. Baseline Build & Full Shipped Browser E2E Suite

| Check | Command | Exit Code | Result | Evidence |
| --- | --- | ---: | --- | --- |
| Tree integrity (pre-run) | `git archive 98e7166a \| diff -rq --exclude=node_modules --exclude=.git` | 0 | `143/143` files, `0 diffs` | — |
| Build (`tsc --noEmit && vite build`) | `pnpm build` | 0 | Built in 209ms (`0` TS errors) | `build.log` |
| Full shipped browser suite | `GIT_DIR=.../git-mirror.git GIT_WORK_TREE=.../repo-r5-rev1 pnpm test:e2e` | 0 | **191 / 191 PASS**, `0` fail, `0` skipped across 17 `*.browser.ts` files (222.3s) | `e2e-suite.log` |
| New `tests/b043-consent.browser.ts` | Included in `pnpm test:e2e` | 0 | **10 / 10 PASS** (`ask`, `whole-history`, `selection-advanced`, `selection-sources`, `whole-retry` × `desktop` & `touch`) | `e2e-suite.log` |
| Legacy `tests/network-legacy.browser.ts` | Included in `pnpm test:e2e` | 0 | **1 / 1 PASS** (real bare git mirror extraction, historical builtin job preview + delivery) | `e2e-suite.log` |
| Tree integrity (post-cleanup) | `rm -rf dist` + strict tree `diff -rq` | 0 | `143/143` files, `0 diffs` | — |

---

## 2. Two-Axis Code Review (`web/SelectionReply.tsx`, `web/Review.tsx`, `tests/b043-consent.browser.ts`)

Fixed point: `dd954b9c35d72544563328d7d019c53a86775b08..98e7166a190db83f119c0b7f0bfc030d76882893`.
Spec source: `../../../handoffs/B04.3-R5-交验清单.md` & `../../../../team/当前任务.md` (R4-03).
Standards sources: `AGENTS.md`, `README.md`, `tsconfig.json` (`strict`, `noUncheckedIndexedAccess`, `erasableSyntaxOnly`), `team/Dev.md`, `team/QA.md`, plus Fowler smell baseline.

### Standards

- **Hard violations of documented repo standards**: **0**.
  - All three files compile cleanly under `strict: true`, `noUncheckedIndexedAccess: true`, and `erasableSyntaxOnly: true`.
  - No local semantic/intent regex or dictionary classifiers added; `web/Review.tsx` exports `materials()` directly so `web/SelectionReply.tsx` reuses the single source of truth for actor-owned task notes without duplicating note-filtering rules.
  - `tests/b043-consent.browser.ts` uses isolated `production(t)` sandboxed stubs with loopback-only route guarding and synthetic text only.
- **Judgement calls (baseline smells & test-convention notes — non-blocking)**:
  1. **Possible Duplicated Code (`web/SelectionReply.tsx`, `refreshReview` L339–364 vs `checkStale` L242–268)**: Both handlers fetch `task.read`, branch on `401`/`403`/unavailable retry, validate head/body/file identity, and either preserve state or `reset()` + `refresh(read)`. Their domains (`ReviewAttempt` with `materialIds` pruning vs `Edit` with `previewHint`/`retiredByAgent`) diverge enough that keeping them separate is defensible.
  2. **Minor Asymmetric Refresh (`web/SelectionReply.tsx`, `checkStale` L257–265 vs `refreshReview` L351)**: `refreshReview` calls `refresh(read)` unconditionally so concurrently added notes appear immediately in `ReviewSources`, whereas `checkStale` only calls `refresh(read)` on target change. Safe for `ask`/`rewrite` (neither renders `ReviewSources`), though switching from `ask` to `review` without reopening would not reflect a concurrently added note until the next read.
  3. **Minor Test Convention Drift (`tests/b043-consent.browser.ts`, L29, L44–62, L95)**: Launches `chromium.launch({ channel: 'chrome' })` instead of `process.env.BC_BROWSER || 'chrome'`; uses `.click()` instead of `.tap()` in `touch=true` branches (only text selection uses CDP touch via `select()`); uses `waitForLoadState('networkidle')` rather than awaiting specific API responses.

### Spec

- **(a) Missing or partial requirements**: **0**.
  - Against `当前任务.md` R4-03 ("重新授权后只问或复核重试收到 409 stale 时刷新当前助手状态。复核同步重读当前任务、最新版本及资料，保留输入，目标未变时保留有效选择，目标已变时提示重选，不自动重发。"):
    - Both `task.review` (`refreshReview` L340) and `task.revise(phase:'ask')` (L498) dispatch `agent-settings-changed` on `409 stale`, causing `AgentSettings` to call `agent.info` and sync the topbar to `已启用`.
    - `refreshReview` calls `task.read` + `refresh(read)`, updating `draft` (versions & notes), checking `head`/body/file, pruning moved notes via `materials(read, actor)`, keeping input/quote/focus/valid notes when unchanged, calling `reset()` + prompting reselect while keeping `instruction` when changed, and never auto-resubmitting.
- **(b) Unrequested behaviour / scope creep**: **0**.
- **(c) Edge/boundary notes verified empirically (non-blocking, consistent with existing design)**:
  1. On `task.review` target advance (`V1 -> V2`), `Delivery` (`web/Workspace.tsx` L48) keeps `active` on `V1` while surfacing `查看 V2 最新` and `当前最新 V2`, and `reset()` clears `focus` (`核对原句`, which belongs to the old V1 target) while preserving `instruction` (`改稿要求`) across both stale reset and switching to `V2`. Matches existing `Delivery` and `checkStale` behavior.
  2. In `web/SelectionReply.tsx` L497 (`if (request.phase === 'ask')`), non-`ask` direct `409 stale` responses (outside R4-03's `只问`/`复核` scope) do not dispatch `agent-settings-changed`.

**Summary**: Standards: 0 hard violations, 3 judgement-call notes (worst: minor `refreshReview`/`checkStale` duplication & asymmetric `refresh(read)`). Spec: 0 missing/partial/wrong/scope-creep findings (worst: none; 2 non-blocking design-boundary notes verified).

---

## 3. Independent `R4-03` Dual-Screen Verification (`1440×900` Mouse & `375×812` CDP Touch)

Executed via fresh isolated `pnpm site:init` + `pnpm start` sites per case (12/12 PASS, `r403-dual-results.json`, `r403-dual.log`). Every case passed 22-table Schema-9 WAL integrity (`journal_mode=wal`, `user_version=9`, `integrity_check=['ok']`, `foreign_key_check=[]`), `0` `pageerror`, `0` non-loopback requests, `0` horizontal overflow, and `0` clipped controls.

| Case | Desktop `1440×900` | Mobile `375×812` (CDP Touch + `.tap()`) | Verified Behavior & Evidence |
| --- | :---: | :---: | --- |
| **R4-03-A** (`task.review` selection, unchanged + new note `N2`) | PASS | PASS | `503 unknown` -> disable -> `503 disconnected` (`未授权`) -> add `N2` + re-enable -> `原请求重试` (`409 stale`) -> `agent.info` (`已启用`) + `task.read` fire -> `N2` appears immediately (unchecked), `N1` stays checked, `引用 V1`/selection/question preserved, `0` auto-resubmit (`calls=1`), `0` new versions; explicit `发送` succeeds `200` on new `requestKey` (`calls=2`, `versions=1`, `reviews=1`). |
| **R4-03-B** (`task.review` whole-draft, `V1 -> V2` + new note `N2`) | PASS | PASS | `503 unknown` -> disable -> `503 disconnected` (`未授权`) -> append `V2` + add `N2` + re-enable -> `原请求重试` (`409 stale`) -> `agent.info` (`已启用`) + `task.read` fire -> `查看 V2 最新` & `当前最新 V2` surface (`Delivery` holds `active=V1` until user clicks `查看 V2`), stale quote & old V1 `focus` cleared by `reset()`, `instruction` preserved, `发送` disabled, `0` auto-resubmit (`calls=1`), `0` miswrites (`versions=2`). Clicking `查看 V2` displays V2 body with `instruction` still intact; re-quoting V2 shows `N2` immediately without reload; explicit `发送` succeeds `200` on V2 (`calls=2`, `versions=2`, `reviews=1`). |
| **R4-03-C** (`task.review` selection, `V1 -> V2`) | PASS | PASS | `409 stale` triggers `agent.info` (`已启用`) + `task.read` (`查看 V2` visible), clears obsolete selection (`.quotation` count `0`), prompts reselect, preserves question, `0` auto-resubmit (`calls=1`), `0` miswrites (`versions=2`); switch to `V2` + re-select + `发送` succeeds `200` (`calls=2`, `versions=2`). |
| **R4-03-D1** (`task.revise(phase:'ask')`, unchanged) | PASS | PASS | `409 stale` triggers `agent.info` (`已启用`) + `task.read`, preserves selection + question, shows `原助手授权已变更，问题和引用已保留。请核对后重新发送。`, `0` auto-resubmit; explicit `发送` succeeds `200` (`status:'readonly'`, new key, `versions=1`). |
| **R4-03-D2** (`task.revise(phase:'ask')`, `V1 -> V2`) | PASS | PASS | `409 stale` triggers `agent.info` (`已启用`) + `task.read` (`查看 V2` visible), clears stale selection, preserves question, `0` auto-resubmit, `0` miswrites (`versions=2`); switch to `V2` + re-select + `发送` succeeds `200` (`versions=2`). |
| **R4-03-E** (`SelectionReply.tsx` & `Review.tsx` stale/error/auth boundaries) | PASS | PASS | E1: `401` on stale `task.read` (`review`) logs out & clears DOM/question (`0` leakage). E2: `403` on stale `task.read` (`ask`) calls `denied()` & clears draft/nav. E3: Transient abort on stale `task.read` retains `原请求重试` with `0` auto-retries over 1s idle wait and `0` auto-regeneration, then recovers cleanly on manual click. E4: `ReviewDetail` (`Review.tsx`) `403` on moved material triggers `denied()` & clears UI; `401` on `review.read` logs out cleanly. |

---

## 4. Independent Dual-Screen Full Regression (`1440×900` & `375×812`)

Executed via fresh isolated `pnpm site:init` + `pnpm start` sites per case (10/10 PASS, `regression-dual-results.json`, `regression-dual.log`). Every case passed 22-table Schema-9 WAL integrity, `0` `pageerror`, `0` non-loopback requests, `0` horizontal overflow, and `0` clipped controls.

| Suite / Area | Desktop `1440×900` | Mobile `375×812` (CDP Touch + `.tap()`) | Verified Behavior & Observations |
| --- | :---: | :---: | --- |
| **R4-04 UI** (`clarify` & `unchanged` rewrite across consent toggle) | PASS | PASS | Direct UI clarify (`422`) and unchanged (`200 readonly`) display exact original feedback and preserve input/quote. Same-session same-key `task.revise` replay BEFORE disable, WHILE disabled, and AFTER re-enable returns exact `422 clarify` and `200 readonly` (`文字没有变化，未生成新版...`) with `0` extra spawns and `0` disconnected regressions. Lost-response UI retry (`原请求重试` after consent disable) reconciles via `revision.status` (`422 clarify`), exits retry cleanly without disconnected loop, `0` extra spawns, `0` writes. *(Non-blocking observation: on lost-response UI retry of an unchanged rewrite, `SelectionReply.tsx`'s `reconcile()` stops on `revision.status`'s pre-existing `422 clarify` contract rather than calling `task.revise`, showing clarify copy instead of unchanged copy; still 0 spawns, 0 writes, 0 disconnected stall.)* |
| **R3-03** (rewrite one-click recovery) | PASS | PASS | Preview -> cross-session disable -> single click `确认改稿` (`503 disconnected`) automatically runs `revision.status` (`409 stale`) + `agent.info` (`未授权`) + `task.read` in one click (no second retry click), preserves quote/instruction, allows enabling in `助手设置` + fresh preview. |
| **UI-07 + Controls A & B** (cross-session disable + `V1 -> V2`) | PASS | PASS | Control A (disable only, head `V1`): quote preserved, `0` extra spawns, `0` miswrites. Control B (disable + aborted `revision.status`): stays on `原请求重试` preserving quote/key, recovers on manual retry (`0` extra spawns). UI-07 (disable + `V1 -> V2`): topbar `未授权`, stale quote cleared, `查看 V2` visible, instruction preserved, `0` extra spawns, `0` miswrites, no `V3`. |
| **Core E2E + Compare + Y04 + Y05** | PASS | PASS | Empty account (`tasks=0`) -> `X01/X03` default-off organize blocked (`0` spawns) + literal save V1 -> V2 (newline + emoji `🎬`) -> V3 (2nd occurrence of `支持离线使用`, verified UTF-16 offset `第 5 行第 1 字起`) -> selection & whole-draft `只复核` -> cold `pnpm start` restart & reopen (reviews intact, still V3) -> `Y04` `visibilitychange` hidden cancels active preview -> `Y05` offline cancel shows pending chat alert & delivers on reconnect -> separate explicit `助手改写` preview+confirm -> V4 (old reviews remain on V3) -> `Compare` dialog disables `互换左右版本` when left === right (`V4 === V4`). |
| **X02 / X16 & X15 / X18** (target scope & delegated approve/deny) | PASS | PASS | `X02/X16`: same-title tasks + unchecked private task -> `task.choose` transmits ONLY checked titles + latest version numbers (private title/body absent). `X15/X18`: owner `查看待审批稿件` verified BOTH **deny** AND **approve** for delegated `continue`, `rewrite`, and `shorten` (6/6 transitions per viewport); approval/denial itself writes `0` versions; approved candidates deliver once on writer confirm; denied candidates fail confirm (`0` versions). |
| **B00–B04.2** (`BC_CONTINUE_READONLY=1` & `EditDialog` 401/403/503) | PASS | PASS | `BC_CONTINUE_READONLY=1` preserves private chat draft, shows `助手续写已暂停` and `追加正文`, allows `task.append`. `EditDialog` `503` preserves input & recovers via `原请求重试`; `403` displays permission/invalid alert cleanly; `401` logs out and clears DOM/nav/article. |

---

## 5. Visual Inspection, DB Integrity & Hygiene

- **Visual Inspection**: All 14 captured desktop (`1440×900`) and mobile (`375×812`) screenshots in `r5-rev1-evidence/screenshots/` were visually inspected via `read_file`:
  - `r403a-stale-{desktop-1440x900,mobile-375x812}.png`: Topbar shows `助手设置 · 已启用`, `N1` checked, `N2` immediately visible, alert & `发送 ↑` unobstructed.
  - `r403b-stale-{desktop-1440x900,mobile-375x812}.png` & `r403b-v2-sent-{desktop-1440x900,mobile-375x812}.png`: Topbar `已启用`, `查看 V2 最新` / `当前最新 V2` clear, stale prompt clean, V2 resubmission result card clean.
  - `r404-unchanged-replay-{desktop-1440x900,mobile-375x812}.png`: Unchanged feedback rendered cleanly, `预览改稿 ↑` ready.
  - `ui07-disable-v2-{desktop-1440x900,mobile-375x812}.png`: Topbar `未授权`, `查看 V2 最新` visible, no `V3`, instruction preserved.
  - `compare-same-version-disabled-{desktop-1440x900,mobile-375x812}.png` & `approval-continue-{desktop-1440x900,mobile-375x812}.png`: Dialogs fit within `375×812` & `1440×900` with `0` horizontal overflow and `0` clipped controls.
- **SQLite Integrity**: All 22 independent isolated sites passed `PRAGMA journal_mode = wal`, `PRAGMA user_version = 9`, `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = []`, and exact 22-table Schema-9 verification.
- **Cleanup & Hygiene**:
  - `repo-r5-rev1/dist` removed; strict diff vs `98e7166a` confirmed `143/143` files, `0 diffs`.
  - `0` residual temporary site directories (`bc-r5-rev1-*`), `0` `*.token` or `*.sqlite*` files in `repo-r5-rev1` or `r5-rev1-evidence`, `0` residual Chrome/Node processes, `0` secret hits in `r5-rev1-evidence/`.

---

## 6. Explicit Untested Boundaries (Not Signed Off by This Reviewer)

- Real LLM semantic quality / real Claude Code CLI / real cloud auth helper / real billing (all agent executions used isolated no-network sandboxed synthetic protocol stubs).
- Physical iOS/Android touch hardware (narrow screen tested via Chrome `375×812` CDP touch emulation + `.tap()`).
- Backend offline audit modules (`R4-01`, `R4-02`, CLI/MCP parity) and exclusive `>=1,000`-concurrency `>=60s` load test & per-record ledger audit (covered by sibling reviewers and resident QA).
