# B04.3 R3 Independent Reviewer #1 (`r3-rev1`) — Dual-Screen Real Google Chrome UI & Regression Report

- **Reviewer**: `r3-rev1` (Independent QA Reviewer #1)
- **Model & Effort**: Gemini Neon XHigh (`gemini-4-neon` / `xhigh`)
- **Host Environment**: macOS (Mac mini), Node `v24.23.0`, pnpm `10.34.9`, Google Chrome `159.0.8154.113`, Playwright `1.58.0`
- **Frozen Commit**: `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15`
- **Commit / Tested Tree**: `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`
- **Parent Baseline**: `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`
- **Isolated Repo Copy**: `../../b04-3-bb0c52de-r3-macmini/repo-r3-rev1` (verified `0 diffs` vs `git archive bb0c52de` before and after runs; read-only product files untouched)
- **Evidence Directory**: `../../b04-3-bb0c52de-r3-macmini/r3-rev1-evidence`
- **Overall Verdict**: **PASS (0 blocking defects; 3 non-blocking observations documented below)**

---

## 1. Evidence & Authorization Boundary Separation

Per `AGENTS.md` and `B04.3-QA-合并版补充核验.md`, verification layers are strictly separated:

| Layer | What Was Executed & Proven | What It Does NOT Substitute For |
| --- | --- | --- |
| **Deterministic / Inbound Direct Operations (0 helper calls)** | Empty-site `pnpm site:init` + `pnpm start`, `task.submit(action:'save')`, manual `task.choose`, `task.append`, `task.note`, `message.move`, literal `task.revise(mode:'replace', literal:true)` preview/cancel/confirm, `task.finalize`, `task.compare` (including same-version swap disabled), history read, `task.download` exact UTF-8 byte match, `BC_CONTINUE_READONLY=1`, 401/403/503 guards. All verified on `1440x900` & `375x812` real Google Chrome with **0 helper invocations**. | Does not prove semantic understanding or real LLM execution. |
| **Outer-Boundary Isolated Protocol Stub (`sandbox-exec (deny network*)`, no key, inert `apiKeyHelper`)** | Launched official `pnpm start` with `BC_AGENT_CLAUDE` pointing to a sandboxed network-denied stub and `BC_AGENT_CLAUDE_AUTH_HELPER` pointing to an inert `exit 1` script. Verified CLI isolation flags, env isolation (`HOME === cwd`, 0 `BC_*`/`*TOKEN*`/`*API_KEY*` leaks), minimal context disclosure (X16), dual distinct valid outputs on same build (`organize`, `review` with `[0,1]` vs `[1,0]` citation dedupe/ordering, non-prefix `shorten`), X18 owner candidate approval UI, Y04/Y05/Y09/re-consent state transitions, and strict 22-table schema-9 SQLite WAL accounting. | Proves protocol, UI, authorization, isolation, and persistence boundaries only; **does NOT** substitute for real Claude Code authentication, real LLM semantic quality, or real cloud billing. |
| **Untested / Out-of-Scope Boundaries** | Not executed in this review: physical mobile touch devices (only Chrome `375x812` CDP `Input.dispatchTouchEvent` emulation tested), real Claude Code / real LLM inference or semantic quality evaluation, real OAuth/API credentials/keychain/cloud billing, production deployment, and 1,000-concurrency 60s load testing (owned by resident QA). | Explicitly marked **Not Verified** in this scope. |

---

## 2. Explicit Verdict Matrix (X-Items, Y-Items, and Regressions)

| ID | Scope | Desktop `1440x900` | Narrow `375x812` (CDP Touch) | Verdict | Evidence & Key Proof |
| --- | --- | --- | --- | --- | --- |
| **X01** | Original save (`0` calls) & explicit organize with 2 distinct valid outputs on same build (no built-in title/numbering fallback) | PASS | PASS | **PASS** | `suite1-empty-site-x15-x01.mjs`, `suite1-results.json`, `s1-organize-output1-*`, `s1-organize-output2-*`; SQLite persisted exact distinct titles & bodies (`深山观测手记` / `气象站午间汇总`), `helperCalls=2` for organize, `0` for save. |
| **X02** | Manual same-title selection, `task.append`, `task.note` (0 version bump), `message.move` (0 grant migration, origin preserved) | PASS | PASS | **PASS** | `suite2-targets-x02-x16-y05.mjs` Part 2 (strictly separate from X16), `suite2-results.json`, `s2-manual-note-move-*`; `helperCalls=0` during manual append/note/move, `versions` delta `0` on note & move, `grants` hash unchanged, `reader` still `403` on target task. |
| **X03** | Selection reply: `ask` (0 writes), verbatim `replace` (with `?` & cancel text; cancel blocks delivery; confirm -> V+1, 0 helper calls), `rewrite` preview->confirm, stale offset -> `422 reselect` prompt preserving input | PASS | PASS | **PASS** | `suite3-review-revise-whole-x03-x06-x08-x09.mjs`, `suite3-results.json`; literal `'  不要改了？取消吗？\n保持原句?  '` preserved verbatim with 0 helper calls; cancel produced 0 business writes; tampered start offset returned `422` & reselect alert. |
| **X06** | Explicit `shorten` with 2 distinct non-prefix / beginning-changed valid outputs (`V6->V7`, `V7->V8`), `task.finalize` (`generation=1`), `task.download` exact UTF-8 bytes | PASS | PASS | **PASS** | `suite1` (finalize & download 138/138 UTF-8 bytes), `suite3` (`【全新开头甲】气象站第三版已核验定型。` & `另起精简：已定型。`), `s3-shorten-nonprefix-1-*`. |
| **X08** | Historical `V3` continue while `V5` is latest -> produces `V6` without drifting to `V5`; `task.compare` `V3->V6` & `V2->V2`/`V3->V3` swap disabled (`0` requests, no wedge) | PASS | PASS | **PASS** | `suite3`, `s3-continue-v3-to-v6-*`, `s3-compare-v3-v6-*`, `s3-compare-same-swap-disabled-*`; stub stdin verified exact `V3` body (not `V5`), V6 `baseVersionId=V3`; disabled swap sent `0` requests and dialog remained interactive. |
| **X09** | Review-only (selection & whole draft): `0` version bump, 2 distinct valid review replies with `[0,1,0]->[0,1]` vs `[1,0,1]->[1,0]` citation dedupe & order preserved in UI and SQLite; disconnected assistant preserves input & stops semantic ops | PASS | PASS | **PASS** | `suite3`, `s3-review-citations-01-*`, `s3-review-citations-10-*`; exact SQLite delta `{agent_calls:1, messages:2, receipts:1, reviews:1}`, `versions` unchanged (`+0`), stored citations `["[0,1]","[1,0]"]`. |
| **X14** | Shipped browser regression suite cross-check & independent dual-screen verification of explicit actions, verbatim replace, previews, and approvals | PASS | PASS | **PASS** | Shipped `pnpm test:e2e`: **156/157** passed directly in exported tree without `.git` + **1/1** (`tests/network-legacy.browser.ts`) passed with read-only `GIT_DIR=git-mirror.git GIT_WORK_TREE=repo-r3-rev1` (**157/157** total); plus 6 independent suites (100% pass). |
| **X15** | Empty site per `README.md` Dual States: State A (unconfigured, all deterministic ops work with 0 helper calls) & State B (configured/consented -> organize -> disable -> cold reopen preserving input, history & deterministic ops) | PASS | PASS | **PASS** | `suite1-empty-site-x15-x01.mjs`, `s1-empty-unconfigured-*`, `s1-disabled-cold-reopen-*`; SQLite WAL + schema `user_version=9` + all 22 tables verified clean on every checkpoint. |
| **X16** | Free-expression target suggestion via UI + stub (reported separately from manual selection): minimal authorized directory only, zero raw draft bodies, zero unchecked/hidden user `b` task leaks, ambiguity displayed for user choice, submit re-verifies target & version | PASS | PASS | **PASS** | `suite2` Part 1, `suite2-results.json`, `s2-disambiguation-*`; stub received ONLY `{operation:"choose", instruction, tasks:[{title:"季度复盘",latest:3},{title:"季度复盘",latest:3}]}`; 0 IDs/bodies/unchecked/other-user leaks; version drift rejected on click. |
| **X18** | Owner candidate approval UI (`查看待审批稿件`) on BOTH `1440x900` & `375x812`: delegate preview returns 0 candidate text & 0 business writes; owner sees delegate actor, request, full base draft, full candidate text, latest version, expiry & no-version-on-approve notice; approve -> delegate confirms -> V+1; delegate cannot inspect or self-approve; reject/cancel/revoke/distinct-preview isolation all enforced | PASS | PASS | **PASS** | `suite4` Part 1 (`continue`, `rewrite`, `shorten`), `suite6` Probe A (identical candidate text across two distinct grants/previews), `s4-approval-continue-*`, `s4-approval-rewrite-reject-*`. |
| **Y04** | Manual choose -> enter chat -> `visibilitychange` hidden -> cancel on supersede reads CURRENT selection (via React `useEffectEvent`, NOT stale empty initial render), preserves input, enables clean preview re-open | PASS | PASS | **PASS** | `suite4` Part 2, `s4-y04-hidden-superseded-1440.png`, `s4-y04-hidden-superseded-375.png`; exact copy `'原预览已失效，要求已保留，请重新预览后确认。'`, input preserved, `预览续写` enabled and re-opened cleanly (`['preview','cancel','preview']`), 0 business writes. |
| **Y05** | Both returned (`ready`) AND failed (`clarify`) target suggestion after assistant consent epoch change -> `409 stale` with old key, 0 stub calls, explicit stale notice, preserves input, falls back cleanly, requires explicit re-check & send to issue a brand new `requestKey` | PASS | PASS | **PASS** | `suite2` Part 3, `s2-y05-renewed-ready-*`, `s2-y05-renewed-failed-*`; verified old key retried once -> `409 stale` -> manual fallback preserving input -> explicit re-send issued `keys[2] !== keys[0]`. |
| **Y09 & 窄屏和桌面续权须明确重选** | Consent epoch revoked + new epoch enabled: BOTH `organize-unknown` AND whole-draft pending confirm (`continue` AND `shorten`) on BOTH `1440x900` & `375x812` -> transitions to `409 stale` (not stuck `disconnected`), preserves original input, NEVER auto-resubmits, requires explicit user re-selection / new submission issuing a new `requestKey` | PASS | PASS | **PASS** | `suite4` Part 3 (3A `organize-unknown`, 3B `continue`, 3C `shorten`), `s4-y09-organize-*`, `s4-y09-continue-*`, `s4-y09-shorten-*`; all 6 combinations (3 ops × 2 viewports) returned `409 stale`, `0` stub calls on stale check, preserved input, then succeeded on explicit new submit with new `requestKey`. |
| **B00–B04.2 Regressions** | `BC_CONTINUE_READONLY=1` blocks continue while preserving B02 append & input; `EditDialog` real `401` logs out with 0 private residue while `403`/`503` stay logged in; `SelectionReply` `selectionchange` preserves whole-draft quote, checked materials & offline retry key; `Workspace.open` `403` & real `401` handling | PASS | PASS | **PASS** | `suite5-regressions-b00-b042.mjs`, `suite5-results.json`, `s5-continue-readonly-*`, `s5-selectionchange-preserved-*`. |

---

## 3. Exact Commands & Exit Codes

All commands executed after `source $BOTCAMP_ENV`.

| # | Command / Target | Exit Code | Result Summary | Log File |
| --- | --- | --- | --- | --- |
| 1 | Frozen tree integrity `diff -ru --exclude=node_modules --exclude=dist <archive bb0c52de> repo-r3-rev1` (pre-run & post-cleanup without `--exclude=dist`) | `0` | `ZERO DIFF` both pre-run and post-cleanup | Inline verified |
| 2 | `pnpm build` (`tsc --noEmit && vite build`) in `repo-r3-rev1` | `0` | Typecheck clean; bundle built in 343ms (`index.html`, CSS 19.30 kB, JS 407.50 kB) | `logs/01-pnpm-build.log` |
| 3 | `BC_EVIDENCE=<tmp> pnpm test:e2e` (`node --test tests/*.browser.ts`) in exported `repo-r3-rev1` (no `.git`) | `1` (expected `.git` absence on 1 legacy test) | **156 pass / 1 fail / 157 total** (`tests/network-legacy.browser.ts` failed solely at `git rev-parse --show-toplevel` exit 128 because exported tree has no `.git`) | `logs/02-pnpm-test-e2e.log` |
| 4 | `GIT_DIR=.../git-mirror.git GIT_WORK_TREE=.../repo-r3-rev1 node --test tests/network-legacy.browser.ts` | `0` | **1 pass / 0 fail** (completes **157/157** shipped browser cross-check) | `logs/02b-network-legacy-browser-with-git-dir.log` |
| 5 | `node scripts/suite1-empty-site-x15-x01.mjs` | `0` | PASS on `1440x900` & `375x812` (State A + State B; 0 external reqs, 0 pageerror, 0 app console errors, 0 overflow, WAL + schema-9 22 tables ok) | `logs/suite1-empty-site-x15-x01.log`, `logs/suite1-results.json` |
| 6 | `node scripts/suite2-targets-x02-x16-y05.mjs` | `0` | PASS on `1440x900` & `375x812` (X16 free-expr isolation, X02 manual append/note/move, Y05 ready+failed epoch renewal) | `logs/suite2-targets-x02-x16-y05.log`, `logs/suite2-results.json` |
| 7 | `node scripts/suite3-review-revise-whole-x03-x06-x08-x09.mjs` | `0` | PASS on `1440x900` & `375x812` (X03, X06, X08, X09, `[0,1]`/`[1,0]` dedupe, non-prefix shorten ×2, V3->V6 no drift, compare swap disabled) | `logs/suite3-review-revise-whole-x03-x06-x08-x09.log`, `logs/suite3-results.json` |
| 8 | `node scripts/suite4-approval-y04-y09-x18.mjs` | `0` | PASS on `1440x900` & `375x812` (X18 approval UI continue/rewrite/shorten, Y04 hidden supersede, Y09 organize+continue+shorten re-consent) | `logs/suite4-approval-y04-y09-x18.log`, `logs/suite4-results.json` |
| 9 | `node scripts/suite5-regressions-b00-b042.mjs` | `0` | PASS on `1440x900` & `375x812` (`BC_CONTINUE_READONLY=1`, EditDialog 401/403/503, SelectionReply `selectionchange`, Workspace.open 403/401) | `logs/suite5-regressions-b00-b042.log`, `logs/suite5-results.json` |
| 10 | `node scripts/suite6-extra-probes.mjs` | `0` | PASS (`1440x900`): Probe A X18 identical-text distinct preview isolation (`pending` / `422 clarify`), Probe B `SelectionReply` rewrite post-reconsent behavior | `logs/suite6-extra-probes.log`, `logs/suite6-results.json` |

---

## 4. Two-Axis Code Review (`code-review/SKILL.md`) & Bug Diagnosis (`diagnosing-bugs/SKILL.md`)

### Skill Usage Record
- **`$HOME/.agents/skills/code-review/SKILL.md`**: Applied the two-axis review discipline (`Standards` vs `Spec`, kept strictly separate without reranking) on `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0..bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` covering `web/` (10 files: `Workspace.tsx`, `EditDialog.tsx`, `SelectionReply.tsx`, `CandidateApproval.tsx`, `AgentSettings.tsx`, `DraftActions.tsx`, `Compare.tsx`, `Review.tsx`, `main.tsx`, `style.css`), `src/client.ts`, `README.md`, and the coordinating server modules (`src/assisted.ts`, `src/agent.ts`, `src/approval.ts`, `src/revision.ts`, `src/service.ts`, `src/continuation.ts`, `src/delivery.ts`, `src/review.ts`). Executed directly by `r3-rev1` (no subagents per task preamble).
- **`$HOME/.agents/skills/diagnosing-bugs/SKILL.md`**: Applied Phase 1–4 tight feedback-loop diagnosis to:
  1. Chrome console CSP note `"Note that 'script-src' was not explicitly set, so 'default-src' is used as a fallback."` — built a 2s CDP `Log.enable` probe tracing the exact frame (`dist/assets/index-C65ebx-3.js:9:60993`), proving it originates from `zod@4.2.0`'s `try { return Function(""), true } catch { return false }` JIT probe hitting BotCamp's strict `Content-Security-Policy: default-src 'self'` header (confirming CSP blocks eval cleanly and zero product code throws).
  2. `tests/network-legacy.browser.ts` exit 128 on exported tree — verified root cause (`tests/b043-legacy.ts:28` calls `git rev-parse --show-toplevel`) and confirmed 1/1 PASS when pointed read-only at `git-mirror.git` via `GIT_DIR` + `GIT_WORK_TREE`.
  3. `SelectionReply` rewrite confirmation after consent renewal — built `suite6-extra-probes.mjs` to measure exact HTTP status (`503 disconnected` -> `200 cancelled` on retry) and verify zero business writes and preserved input.

### Code Review — Standards Axis
- **Hard documented-standard violations**: **0**. Zero residual regex/keyword intent classification or built-in generation fallback in `web/` (the only occurrences of `builtin` / `改写结尾` / `本地缩短` in `web/Workspace.tsx:85` and `web/SelectionReply.tsx:11,601` are read-only labels for historical database records). Strict `Content-Security-Policy` (`default-src 'self'; frame-ancestors 'none'; base-uri 'none'`), `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and loopback-only host/origin checks are properly enforced in `src/server.ts`.
- **Judgement-call / non-blocking observations (3)**:
  1. *Console hygiene (Zod v4 JIT probe + favicon)*: `packages/contracts/index.ts` is imported in the browser bundle (`web/main.tsx` -> `src/client.ts`), triggering Zod v4's `Function("")` JIT check against CSP `default-src 'self'` (logging 1 CSP fallback note per page load in Chrome) and `/favicon.ico` returns `404` when requested by Chrome. Calling `z.config({ jitless: true })` in `web/main.tsx` (or adding `script-src 'self'`) and serving an inline icon / `204` would silence DevTools console noise.
  2. *Possible Divergent Change (Fowler baseline smell, non-blocking)*: `web/EditDialog.tsx` (479 lines) and `web/SelectionReply.tsx` (623 lines) each combine multiple distinct workflows (target suggestion, manual choosing, append/note/move, whole-draft preview/confirm/cancel in `EditDialog.tsx`; selection review, ask, literal replace, rewrite, offline reconciliation in `SelectionReply.tsx`). Current structure works reliably and passes all tests, so this is purely a maintainability note.
  3. *Test harness portability*: `tests/b043-legacy.ts:28` assumes `cwd` is inside a `.git` working tree (`git rev-parse --show-toplevel`), causing `tests/network-legacy.browser.ts` to fail on git-exported source trees unless `GIT_DIR` + `GIT_WORK_TREE` are supplied.

### Code Review — Spec Axis
- **Missing or broken spec requirements**: **0**. Every verified item across X01, X02, X03, X06, X08, X09, X14, X15, X16, X18, Y04, Y05, Y09, re-consent explicit reselection, and B00–B04.2 regressions matches the frozen specs (`README.md`, `B04.3-QA-合并版补充核验.md`, `B04.3-预览取代与并发裁定.md`, `B04.3-N12-正式入口与核账复验.md`).
- **Non-blocking Spec consistency note (1)**:
  1. *Selection rewrite post-reconsent UX (`src/revision.ts:326-328` & `web/SelectionReply.tsx:318-322`)*: While `task.submit(organize)`, `task.choose(targets)`, `task.continue`, and `task.shorten` all transition directly via `409 stale` after consent revoke + re-enable (matching `README.md` L82), `task.revise(mode:'rewrite')` intentionally retains `503 disconnected` on the first confirm click after re-consent, displaying `助手未连接...` + `原请求重试` even though the assistant is re-enabled; clicking `原请求重试` queries `revision.status` -> `{ status: 'cancelled' }` and cleanly settles to `预览已取消，请重新预览后确认。` + `预览改稿` with 0 writes and preserved input. No data loss, no auto-submit, and no wedge, so recorded as a non-blocking UX consistency observation.

- **Two-axis one-line summary**: Standards: 0 hard violations, 3 non-blocking observations (worst: console CSP probe note / large multi-mode dialog components); Spec: 0 defects, 1 non-blocking UX consistency note (worst: `task.revise` rewrite taking one extra retry click after re-consent compared to whole-draft `409 stale`).

---

## 5. Visual Screenshot Inspection Audit (44 Captured, 25 Inspected via `read_file`)

All 44 captured PNGs passed programmatic zero-overflow checks (`documentElement.scrollWidth <= innerWidth`, all open `dialog` and content cards `scrollWidth <= clientWidth`). **25 key PNGs** across desktop `1440x900` and narrow `375x812` were visually inspected with `read_file`:

| # | Screenshot | Viewport | Scenario Checked | Visual Audit Verdict |
| --- | --- | --- | --- | --- |
| 1 | `s1-empty-unconfigured-1440.png` | `1440x900` | X15 State A empty site + unconfigured `助手设置` dialog | PASS — centered modal, clear disclosure copy, disabled enable CTA, 0 overflow/clipping |
| 2 | `s1-empty-unconfigured-375.png` | `375x812` | X15 State A empty site + unconfigured `助手设置` dialog | PASS — clean narrow modal wrapping, readable buttons, 0 horizontal overflow |
| 3 | `s1-organize-output1-1440.png` | `1440x900` | X01 explicit organize output #1 (`深山观测手记`) | PASS — exact stub title & body rendered, `V1 最新 用户授权助手`, 0 fallback numbering |
| 4 | `s1-organize-output2-375.png` | `375x812` | X01 explicit organize output #2 (`气象站午间汇总`) | PASS — second distinct stub output rendered cleanly on narrow screen, clean wrapping |
| 5 | `s1-disabled-cold-reopen-375.png` | `375x812` | X15 disabled assistant + cold reopen preserving input | PASS — `助手设置 · 未授权`, preserved textarea text, clear red alert, replay links intact |
| 6 | `s2-disambiguation-1440.png` | `1440x900` | X16 same-title disambiguation (`季度复盘` ×2) + unchecked task | PASS — only 2 checked items sent, both candidates shown with local IDs/versions/excerpts |
| 7 | `s2-disambiguation-375.png` | `375x812` | X16 same-title disambiguation on narrow screen | PASS — full modal scrollability, clear cards & arrows, 0 clipping or overlap |
| 8 | `s2-y05-renewed-ready-1440.png` | `1440x900` | Y05 returned suggestion invalidated after consent epoch change | PASS — explicit red alert `目录、版本或助手授权已变化，要求已保留，请重新选择。`, manual list intact |
| 9 | `s2-y05-renewed-failed-375.png` | `375x812` | Y05 failed suggestion invalidated after consent epoch change | PASS — input preserved in header box, explicit stale alert, `取消`/`重新选择` aligned |
| 10 | `s3-review-citations-01-1440.png` | `1440x900` | X09 review reply #1 with deduped citation order `[0,1]` | PASS — `依据冲突`, `引用顺序 · 资料 1 → 资料 2`, both sources marked `已引用`, `只读复核 · 未改稿` |
| 11 | `s3-review-citations-10-375.png` | `375x812` | X09 review reply #2 with deduped citation order `[1,0]` | PASS — `引用顺序 · 资料 2 → 资料 1`, distinct answer rendered cleanly on narrow viewport |
| 12 | `s3-continue-v3-to-v6-1440.png` | `1440x900` | X08 historical `V3` continue while `V5` latest -> `V6` | PASS — `基于 V3 续写稿件`, `V6 最新 助手续写`, V3 body +结语 without V5 drift |
| 13 | `s3-shorten-nonprefix-1-375.png` | `375x812` | X06 non-prefix beginning-changed shorten (`V6 -> V7`) | PASS — `基于 V6 缩短文稿`, `【全新开头甲】...` rendered cleanly, version pills wrap cleanly |
| 14 | `s3-compare-v3-v6-375.png` | `375x812` | X08 compare `V3 -> V6` diff on narrow screen | PASS — `原底稿 V3 → V6 · V6 基于 V3`, crisp `−`/`+`/`↵` diff blocks, 0 overflow |
| 15 | `s3-compare-same-swap-disabled-1440.png` | `1440x900` | B04.2 compare `V3 -> V3` swap disabled regression | PASS — disabled grayed `⇄` icon, `正文无改动`, clean modal layout |
| 16 | `s4-approval-continue-1440.png` | `1440x900` | X18 owner candidate approval UI (`continue`) desktop | PASS — shows `writer`, `底稿 V1`, `最新 V2`, `受托要求`, `底稿 V1 · 完整原文`, `候选全文`, expiry & no-new-version notice |
| 17 | `s4-approval-continue-375.png` | `375x812` | X18 owner candidate approval UI (`continue`) narrow | PASS — all fields & notice legible, `拒绝这份候选稿` / `同意这份候选稿` well-spaced |
| 18 | `s4-y04-hidden-superseded-1440.png` | `1440x900` | Y04 hidden `visibilitychange` cancel on supersede desktop | PASS — current `V2` selection retained, input preserved, `原预览已失效，要求已保留，请重新预览后确认。`, `预览续写` enabled |
| 19 | `s4-y04-hidden-superseded-375.png` | `375x812` | Y04 hidden `visibilitychange` cancel on supersede narrow | PASS — current `V2` selection & input preserved, clear supersede alert & enabled CTA |
| 20 | `s4-y09-organize-1440.png` | `1440x900` | Y09 `organize-unknown` after consent renewal desktop | PASS — input preserved, red alert `原助手授权已变更，原文已保留。请确认后重新整理。`, CTA reset to `整理成稿` |
| 21 | `s4-y09-organize-375.png` | `375x812` | Y09 `organize-unknown` after consent renewal narrow | PASS — input preserved, explicit epoch-change alert, clean narrow composer layout |
| 22 | `s4-y09-continue-375.png` | `375x812` | Y09 `continue` pending confirm after consent renewal narrow | PASS — `V2` base retained, input preserved, stale alert shown, preview cleared, `预览续写` ready |
| 23 | `s4-y09-shorten-375.png` | `375x812` | Y09 `shorten` pending confirm after consent renewal narrow | PASS — `V4` base retained, input preserved, stale alert shown, preview cleared, `预览缩短` ready |
| 24 | `s5-continue-readonly-1440.png` | `1440x900` | B04.2 `BC_CONTINUE_READONLY=1` append from V3 -> V6 | PASS — `基于 V3 追加文字`, `本地文字追加`, card action button correctly displays `追加正文` |
| 25 | `s5-selectionchange-preserved-375.png` | `375x812` | B04.3 `SelectionReply` `selectionchange` non-clobbering | PASS — active cross-node DOM selection does not clobber `引用 V3 · 整稿`, `只复核`, focus, or checked materials |

---

## 6. Cleanup & Security Audit

- **Product & Lead Files Untouched**: Verified `diff -ru --exclude=node_modules <git archive bb0c52de> repo-r3-rev1` exited `0` (`ZERO DIFF`) after removing `repo-r3-rev1/dist`. `../../../..` and Lead CSVs were never modified.
- **Temporary Artifacts Removed**: All temporary synthetic site directories (`r3-rev1-site-*`), `*.token`, `*.sqlite*`, and `repo-r3-rev1/dist` deleted.
- **Zero Residual Processes**: `ps aux | grep -E "repo-r3-rev1|r3-rev1-site"` confirmed `0` residual Node/Chrome processes.
- **Zero Secrets / Forbidden Files in Evidence**: Verified `0` `*.token` / `*.sqlite*` / `*.db*` files and `0` `Bearer <64-hex>` / API key matches across `../../b04-3-bb0c52de-r3-macmini/r3-rev1-evidence`.
