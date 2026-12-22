# B04.3 R4 Independent Reviewer #4 (`r4-rev4`) — Full Two-Axis Code Review, R3 Closure & Active Red-Team Report (`dd954b9c`)

- **Reviewer**: `r4-rev4` (Independent QA Reviewer #4)
- **Model & Effort Configuration**: `model=gemini-4-neon`, `effort=xhigh` (Gemini Neon / XHigh)
- **Parallel Two-Axis Subagents (`code-review` skill)**:
  - Axis 1 (*Standards & Test Independence Reviewer*, `research` on `inherit`): `ref-redacted` — **killed & verified removed**
  - Axis 2 (*Full Spec, R4 Closure & Red-Team Reviewer*, `research` on `inherit`): `ref-redacted` — **killed & verified removed**
  - Active subagents remaining: **`0`** (`manage_subagents list` = `[]`)
- **Mandatory Skills Followed**: `code-review` (`~/.agents/skills/code-review/SKILL.md`), `diagnosing-bugs` (`~/.agents/skills/diagnosing-bugs/SKILL.md`)
- **Frozen Commit**: `dd954b9c35d72544563328d7d019c53a86775b08` (tree `1921e4d0b1dea46073bcf82791e8f6e00a3329e8`)
- **Parent (R3)**: `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` (15 changed files, +2,098 / −211 lines)
- **Historical Baselines**: `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0` (parent baseline), `ef742eaf82b6969699972452f612d7d9f2618179` (integration comparison tree)
- **Isolated Frozen Repo (read-only)**: `../../b04-3-dd954b9c-r4-macmini/repo-r4-rev4`
- **Evidence Output Dir**: `../../b04-3-dd954b9c-r4-macmini/r4-rev4-evidence`

---

## 1. Baseline Static & Headless Verification

| Check | Result | Evidence |
| --- | --- | --- |
| Tree integrity vs `dd954b9c` (`git-mirror.git`) | **140/140 exact blob SHA-1 match** (`missing=0`, `extra=0`, `mismatch=0`) | Verified pre-run & post-cleanup (`dist/` removed) |
| Exact diff `bb0c52de..dd954b9c` | **15 files** (`14 M`, `1 A`: `tests/network-renew.test.ts`), `+2098 / -211` | `logs/diff-bb0c52de-to-dd954b9c.patch` |
| `package.json` & `pnpm-lock.yaml` diff vs `4a2460d3`, `ef742eaf`, `bb0c52de` | **0 lines changed** across all 3 baselines | Baseline verification check |
| `pnpm check` (`tsc --noEmit`) | **Exit 0** | `logs/pnpm-check.log` |
| `pnpm build` (`pnpm check && vite build`) | **Exit 0** (`built in 135ms`) | `logs/pnpm-build.log` |
| `pnpm test:headless` (`node --test tests/*.test.ts`) | **Exit 0 — 688 pass / 0 fail / 0 cancelled / 0 skipped / 0 todo** (`108,874 ms`; +17 tests over R3's 671) | `logs/pnpm-test-headless.log` |
| R4 Browser Suite (`node --test --test-name-pattern='^R4 ' tests/b043-r1.browser.ts`) | **Exit 0 — 24 pass / 0 fail** (Chrome `159.0.8154.113`, desktop `1440×900` & mobile touch `375×812`, `62,188 ms`) | `logs/r4-browser-tests.log` |
| Adapted R3 Closure + OBS-05 + R4-DEV-01 Dynamic Suite | **Exit 0 — ALL 4 R3 defects (`R3-01..04`), `MV-07a`, `OBS-05`, & `R4-DEV-01` CX-01/02 verified closed** | `scripts/verify-r3-closure.mjs`, `logs/verify-r3-closure.log` |

### R3 Closure Highlights (Dynamic on Isolated `pnpm start`)
- **`BUG-B043-R3-01` CLOSED**: Behind an active external SQLite WAL `BEGIN IMMEDIATE` write lock, `grant.preview` list returned `200 OK` in **2 ms** and detail returned `200 OK` in **1 ms** (down from 5,363–5,382 ms `503 unavailable` in R3).
- **`BUG-B043-R3-02` CORE CLOSED**: Retrying unfinished gen-1 `task.review` and `task.revise(phase:'ask')` after disable/re-enable + cold restart now returns **`409 stale`** (matching `task.submit(organize)`), with zero new CLI spawns and `放弃原请求` added in `web/SelectionReply.tsx:635`. *(Residual UI sync defect `DEFECT-R4-03` tracked below.)*
- **`BUG-B043-R3-03` CORE CLOSED**: Explicitly cancelled `rewrite` stays **`422 clarify`** (`revision.status` = `cancelled`) across disable, re-enable, and cold restart (`expires = 9007199254740991`); mid-call disable immediately returns **`503 disconnected`** (and `503 disconnected` on retry, `409 stale` on `revision.status`, `expires = 9007199254740989`); `disable -> cancel`, `disable -> deny`, `supersede -> disable`, and `disable -> supersede` all preserve first-committed-wins. *(Residual `failed`/`unchanged` rewrite flip defect `DEFECT-R4-04` tracked below.)*
- **`BUG-B043-R3-04` (All 6 R3 Bypasses) CLOSED**: `3a1` (`save` `messages.text` tamper), `3a2` (`organize` delete `agent_calls` + forge `saveDigest`), `3b` (`review` `agent_calls.epoch=999` + `shorten`/`continue` body rules), `MV-07a` (single-DB owner `finalize` `draft_actions.version` tamper), `3c` (`b042-audit.ts` CLI `agent_history` spoof), and `3d` (`b03-audit.ts` delegated `direct` wrong `grantIdHash`) all reject with exit code **1** (`audit_conflict`). *(Two new R4 audit bypasses `DEFECT-R4-01` and `DEFECT-R4-02` uncovered by red-teaming tracked below.)*
- **`OBS-B043-R3-05` CORE CLOSED**: Post-baseline legal `message.move` (including 2-hop `t1 -> t2 -> t3`) and `assistant.switch` pass single-DB, `--history-only` (`checkDelta: false`), and witnessed `success.jsonl` (`moved`/`switched`), while rejecting unwitnessed strict 2-arg CLI/API, partial switch witness, and text tamper alongside legal 2-hop move.
- **`R4-DEV-01` (CX-01/CX-02) CLOSED FOR `confirm` & CONTROLS**: Owner-denied delegated `shorten` and `continue` old `confirm` stay **`422 clarify`** before disable, during disable, after re-enable, and after cold restart; non-denied controls return `503 disconnected` during disable and `409 stale` after re-enable; live auth/revocation and delivered-receipt replay precedence hold.
- **`R4-DEV-02` (UI-07) CLOSED FOR PRIMARY SCENARIOS**: All 6 desktop (`1440×900`) and narrow (`375×812`) `R4 cross-session header` tests (`advanced`, `lost status`, `late settings`) pass in Chrome with live header sync, V2 latest indicator, cleared stale quote, preserved instruction, 0 spawns, and 0 business writes.

---

## Standards

**Axis 1 Verdict**: **PASS** (`0` Hard Violations · `5` Low Judgement Calls)

### (a) Hard Violations of Documented Standards
- **Count: 0**. No violations of `AGENTS.md`, `team/{Dev,QA,Lead}.md`, `README.md`, SQLite WAL transaction safety, security/credential hygiene, test/audit independence, or dependency hygiene across any of the 15 changed files.

### (b) Judgement Calls & Fowler Code Smells (All Low, Non-Blocking)
1. **Possible Duplicated Code** (`tests/b043-audit.ts:3167-3318`) — The expanded `continue` (`3167-3243`) and `shorten` (`3244-3318`) branches duplicate ~65 lines of `draft_actions`, reply metadata, `agent_calls` epoch/expiry/digest, `grantAuthStmt`, `verifyDelegatedDeliveryApproval`, and owner `replyAuthor` checks. *(Duplicating `validDraftText` vs `src/delivery.ts:28-31` is intentionally suppressed under repo-overrides because audit scripts must have zero `src/` imports.)*
2. **Possible Divergent Change & Data Clumps** (`tests/b043-audit.ts:137-143, 601-609, 2960-3698`) — `tests/b043-audit.ts` reached 4,199 lines (`audit()` spans ~740 lines) and repeatedly threads baseline cutoff clumps (`before`, `taskEpochs`, `baselineReceiptCutoffRowid`, `baselineProgressCutoffRowid`) through internal helpers.
3. **Possible Shotgun Surgery** (`src/agent.ts:10-11` vs `src/revision.ts:206`) — The three contiguous `revision_previews.expires` terminal sentinels (`MAX`, `MAX-1`, `MAX-2`) are split across two files (`cancelledAfterPreview` & `cancelledByConsent` in `src/agent.ts`, `cancelledBeforePreview` in `src/revision.ts`). *(Overloading `expires` as a sentinel instead of a new column is suppressed as Primitive Obsession because schema 9 explicitly mandates it in `README.md:87`.)*
4. **CLI Malformed-JSONL Error Sanitization Parity & Missing EOF Newline** (`tests/b042-audit.ts:230-247`) — All sensitive checks use static-message `assert.ok` with hashed outputs, but unlike `b03-audit.ts:141-144` and `b043-audit.ts:4185-4198`, `b042-audit.ts` lacks an outer `try/catch` around `JSON.parse` on line 243 and lacks a trailing newline at EOF.
5. **Minor Retry Copy Asymmetry** (`web/SelectionReply.tsx:272-277, 460-465`) — On `lost status`/`lost source` retry, `reconcile(false)` routes to `checkStale(..., false)` with generic stale wording instead of the `retiredByAgent=true` wording mentioning 「助手设置」.

### Focus Area Verdicts (Standards Axis)
- **SQLite WAL Locking & Tx Boundaries (`src/approval.ts`)**: **PASS** — `grant.preview` uses `BEGIN` (DEFERRED) with immediate `identify()` snapshot acquisition, external `PRAGMA data_version` bounded 3-attempt retry loop, guaranteed `ROLLBACK` in `finally`, zero writes, and re-verified `agent?.current?.()` + `deadline > Date.now()` before return; `grant.decide` retains atomic `BEGIN IMMEDIATE`.
- **Error Handling, Isolation & No Hidden Semantics (`src/{agent,assisted,revision}.ts`, `web/SelectionReply.tsx`, `README.md`)**: **PASS** — Zero shell/env/credential leaks, zero local semantic rules/keyword matchers/fallbacks introduced; `AgentSettings.tsx` monotonic `sequence.current` ticket guard prevents out-of-order `agent.info` overwrites.
- **Test & Audit Independence**: **PASS** — Zero `src/` or `packages/` imports in all 4 audit files (`b03-audit.ts`, `b041-audit.ts`, `b042-audit.ts`, `b043-audit.ts`); strict CLI/direct-API wrapper parity (all 4 CLIs delegate directly to exported audit/reconcile functions); zero rigged stub answer selectors in any test double; zero raw secrets/tokens/grantIds in audit output.
- **Dependency & Repo Hygiene**: **PASS** — `package.json` and `pnpm-lock.yaml` untouched across all baselines; 140/140 tracked files verified; zero stray files or renamed legacy modules.

---

## Spec

**Axis 2 Verdict**: **FAIL** (`0` High · `4` Medium · `4` Low · `0` Scope Creep)

All 3 R3 High defects (`R3-01`, `R3-02`, `R3-03`) and all 6 R3-04 audit bypasses closed their primary repro paths with **zero scope creep**. However, aggressive red-teaming of the new R4 code uncovered **4 Medium defects** — all 4 dynamically proven with minimal standalone exit-code-1 repro scripts against isolated `pnpm start` instances — plus **4 Low observations**.

### (a) Scope Creep
- **None.** Every one of the 15 changed files maps directly to R3-01..04, OBS-05, R4-DEV-01, and R4-DEV-02.

### (b) Dynamically Proven Medium Defects on `dd954b9c`

#### 1. `DEFECT-R4-01` [Medium · Spec / Audit (`X11`, `X12`, `Y08`)] — `tests/b042-audit.ts` uncommitted `agent_calls` / `agent_approvals` tamper bypass under `--new-calls` / `--new-approvals` (CLI & Direct API)
- **Spec Quote**: `B04.3-R3-联合复审与第四轮退修.md:26` (*"相同输入、基线和范围共用同一份完整比较，按实际版本的表和关系核对"*); `全切片去重-生效施工清单.md` X11 (*"逐表检正常、缺行、篡改、取消及响应丢失"*); `README.md:162` (documents `--edits 0 --new-calls 1 --new-approvals 1` preview-only scope).
- **Code Location**: `tests/b042-audit.ts:107, 183-216` & `tests/b041-audit.ts:13-73`.
- **Root Cause**: `checkDraftCalls(db, 'continue')` only inspects `agent_calls WHERE state='completed'` and approvals tied to completed receipts. `reconcile()` always places `agent_calls` and `agent_approvals` in `growth` (skipping full-table hash checks), and its per-row loops (`192-216`) never validate `agent_calls.proposal` against `output_digest`, `agent_calls.generation`, `agent_approvals.candidate_digest`, or that `agent_approvals.decision === 'denied'` is physically illegal while `agent_calls.state === 'ready'` (`src/approval.ts:144-146` always sets `state='cancelled', proposal=NULL`).
- **Dynamic Proof (Exit Code `1`)**:
  - Script: `scripts/repro-r4-01-b042-uncommitted-tamper.mjs` | Log: `logs/repro-r4-01-b042-uncommitted-tamper.log`
  - Control clean preview window (`--edits 0 --new-calls 1 --new-approvals 1`): CLI exit `0`.
  - **Bypass 1** (new preview window `--edits 0 --new-calls 1 --new-approvals 1`): setting `agent_approvals.decision='denied', decided=-999, candidate_digest='00..00'` while `agent_calls.state='ready'`, plus `agent_calls.generation=99999` and injected `proposal` disagreeing with `output_digest` -> **CLI exits `0`, direct `delta()` & `reconcile()` PASS**.
  - **Bypass 2** (post-preview window `--edits 0 --new-calls 0 --new-approvals 0`): mutating a baseline `ready` call's `proposal` in place and flipping `pending -> denied` (`decided=-1`) while call stays `ready` -> **CLI exits `0`, direct `delta()` & `reconcile()` PASS**.

#### 2. `DEFECT-R4-02` [Medium · Spec / Audit (`X11`, `Y10`)] — `tests/b043-audit.ts` allows forging P1 `MAX - 2` (`consent_revoked`) on finished `ready`/cancelled rewrite previews without any consent change
- **Spec Quote**: `B04.3-R4-改写失效与重新预览.md:20` (*"若沿用 schema 9 的 P1，仅 `revision_previews.mode = rewrite` 且 `value_digest IS NULL` 才可用 `Number.MAX_SAFE_INTEGER - 2` 表示因助手停用等原因作废。核对同一操作的作业、调用、候选和审批事实...须在新冻结版实际验证来源、首次终态、历史兼容和独立核账。"*).
- **Code Location**: `tests/b043-audit.ts:2202-2248` (`verifyConsentRevokedPreviews`) and `tests/b043-audit-semantics.test.ts:4495-4507`.
- **Root Cause**: In production, `cancelledByConsent` (`9007199254740989`) is written ONLY by: (1) `src/agent.ts:86-93` (`agent.configure`), which **always** increments `agent_consent.generation` (`call.generation < consent.generation`); or (2) `src/revision.ts:555-563` (in-flight hot-swap without `agent.configure`), which **only** executes while `call.state === 'processing'`, where `call.output_digest` is **always `NULL`** and zero `agent_approvals` rows exist. Yet `verifyConsentRevokedPreviews()` omits checking `call.generation < consent.generation` when `call.output_digest !== null` (or when `agent_approvals` rows exist). Worse, `tests/b043-audit-semantics.test.ts:4495-4507` explicitly encodes this physically impossible transition (`p-act` with `output_digest != null` & `generation = 1 === consent.generation`) as a legal baseline transition!
- **Dynamic Proof (Exit Code `1`)**:
  - Script: `scripts/repro-r4-02-b043-max2-ready-forge.mjs` | Log: `logs/repro-r4-02-b043-max2-ready-forge.log`
  - **Attack A**: On a real `pnpm start` site with `consentGen=1` (never toggled), forging `p-ready` (`callGen=1, hasOutput=1`) to `expires=9007199254740989` passes BOTH single-DB `b043-audit.ts` (**exit `0`**) AND `--history-only` baseline (**exit `0`**).
  - **Attack B**: Flipping an explicitly user-cancelled post-preview (`expires=MAX`, `callGen=1, consentGen=1, hasOutput=1`) to `expires=9007199254740989` passes single-DB `b043-audit.ts` (**exit `0`**).

#### 3. `DEFECT-R4-03` [Medium · Spec / UI (`X09`, `X03`, `Y09`)] — `web/SelectionReply.tsx` omits `task.read` & `agent-settings-changed` on `task.review` `409 stale` (and omits `agent-settings-changed` on `ask` `409 stale` & `lost status` retry)
- **Spec Quote**: `B04.3-R3-联合复审与第四轮退修.md:19` (*"重新授权可用后，旧代未交付的问答或复核返回 `409 stale`。桌面与窄屏都可回到原操作，保留问题和整稿核对原句，重新核对目标、引用、资料及所需授权。"*); `B04.3-R4-交验清单.md:15` (*"助手状态按当前授权显示，不能单凭旧请求错误推定。"*).
- **Code Location**: `web/SelectionReply.tsx:349-350` (`task.review` `stale`) and `web/SelectionReply.tsx:461-462` (`ask` `stale` & `reconcile(false)` `stale`).
- **Root Cause**: When Page 1 hits `503 disconnected` on `task.review`, `:343` dispatches `agent-settings-changed` so the topbar shows `助手设置 · 未授权`. When Session 2 later re-enables the assistant, appends V2, and adds a new note `N2`, clicking `原请求重试` receives `409 stale` (which can ONLY occur when consent is live again), but `:350` merely sets feedback text without dispatching `agent-settings-changed` or calling `task.read`. Likewise `:461-462` never dispatches `agent-settings-changed` on `ask` `409 stale` (or on `lost status` retry after a transient `agent.info` failure).
- **Dynamic Proof in Live Chrome (Exit Code `1`)**:
  - Script: `scripts/repro-r4-03-ui-review-stale-desync.mjs` | Log: `logs/repro-r4-03-ui-review-stale-desync.log`
  - Observed after clicking `原请求重试` (`HTTP 409`): `requestsFiredOnStale = ["task.review"]` (zero `task.read`, zero `agent.info`), `liveBackendAgentEnabled = true`, **`uiHeaderTextAfterStale = "助手设置 · 未授权"`**, **`uiToolsLatestLabel = "当前最新 V1\n发送"`**, **`uiShowsNewNoteN2 = false`**.

#### 4. `DEFECT-R4-04` [Medium · Spec / Protocol (`X03`, `Y02`)] — `src/revision.ts:413-421` flips already-failed (`clarify` / `unchanged`) `rewrite` to `503 disconnected` after later consent toggle
- **Spec Quote**: `B04.3-R3-联合复审与第四轮退修.md:20` (*"同一笔操作以先提交的有效终止事实为准，不能根据后来助手代次或所有非处理中状态推断。"*).
- **Code Location**: `src/revision.ts:413-421` (`advance()`).
- **Root Cause**: `advance()` validates `consent.generation !== call.generation` at lines `413-415` **before** checking `if (job.state === 'failed')` at line `418`. Because `src/agent.ts:90-95` does not touch already-`failed` calls on disable/re-enable, retrying an already-terminated `422 clarify` or `200 readonly` (unchanged) rewrite key after a later consent toggle (`gen 1 -> 2 -> 3`, live `enabled=true`) flips the response to **`503 disconnected`**, contradicting both its first-committed termination fact and `revision.status` (which still returns `422 clarify` at `src/revision.ts:139`).
- **Dynamic Proof (Exit Code `1`)**:
  - Script: `scripts/repro-r4-04-rewrite-failed-flip.mjs` | Log: `logs/repro-r4-04-rewrite-failed-flip.log`
  - `clarifyCase`: initial `[422, "clarify"]`, pre-toggle retry `[422, "clarify"]`, post-toggle retry **`[503, "disconnected"]`** (while `agentEnabledAfterReenable = true` and `revision.status` = `[422, "clarify"]`).
  - `unchangedCase`: initial `[200, "readonly"]`, pre-toggle retry `[200, "readonly"]`, post-toggle retry **`[503, "disconnected"]`** (while `revision.status` = `[422, "clarify"]`).

### (c) Low Observations (Non-Blocking Edge Cases)
1. **`OBS-R4-01` (`src/assisted.ts:106-109`)**: For owner-denied delegated `shorten`/`continue`, `phase: 'confirm'` correctly stays `422 clarify` across disable/re-enable/restart (satisfying `R4-DEV-01` "旧确认"), but sending `phase: 'preview'` (without `previewId`) on the same denied `requestKey` flips `422 clarify` (before disable) -> `503 disconnected` (disabled) -> `409 stale` (re-enabled), unlike `task.revise` where both `preview` and `confirm` stay `422 clarify` (`logs/redteam-r4-probes.log`).
2. **`OBS-R4-02` (`tests/b03-audit.ts:118-122, 77-80`)**: Extraneous bogus `previewId` / `candidateDigest` fields on a delegated `direct` or owner row in `unique-success.jsonl` are silently ignored (`logs/redteam-r4-probes.log`, `directExtraPreviewFields: status 0`), though `grantIdHash` is strictly verified and raw `grantId` is rejected.
3. **`OBS-R4-03` (`tests/b043-audit.ts:3937-3938, 3996`)**: If a pre-R4 baseline JSON (missing `before.moves`) from a DB containing `M >= 1` pre-existing moves is passed to `reconcile()`, line `3996` passes `{ moved: M }` to `delta()`, causing a false positive on an unchanged DB (cross-version baseline only; `README.md:125` specifies same-version baselines).
4. **`OBS-R4-04` (`tests/b043-audit.ts:3960-3970`)**: Multi-hop `{"switched": ...}` witnesses in `reconcile()` validate sequence continuity and final `(epoch, helper)` against the DB, but do not cross-check intermediate witness helpers against added reviews/edits committed at intermediate epochs. *(Note also minor fail-closed quirk in `src/approval.ts:135,156`: if one pending row in list mode expires mid-loop, list mode returns `403 forbidden` rather than omitting the expired row — safe/no leak.)*

---

## 2. Complete Independent X01–X20 & Y01–Y13 Classification (`dd954b9c`)

### X01–X20 Summary (Mutually Exclusive; S40–S80 Scheduling Items Strictly Excluded)
- **Removed & Verified (`removed_verified`)**: **11** (`X01, X02, X04, X05, X06, X07, X08, X10, X13, X14, X15`)
- **Retained & Justified (`retained_justified`)**: **5** (`X16, X17, X18, X19, X20` — `X18` is now clean on Standards too with `BUG-B043-R3-01` closed!)
- **Unresolved Gap (`gap_unresolved`)**: **4** (`X03, X09, X11, X12` — all 4 reflect the newly proven Medium R4 red-team defects `DEFECT-R4-01..04`; zero High blockers remain)

| ID | Slices | Independent Verdict (`dd954b9c`) | Defects / Evidence |
| --- | --- | --- | --- |
| **X01** | S02 | `removed_verified` | `src/service.ts:34-36,165-177`; `web/Workspace.tsx:319-348,421-449` |
| **X02** | S14 | `removed_verified` | `web/EditDialog.tsx:46-116,179-203`; `src/service.ts:52-64,232-236` |
| **X03** | S03 | `gap_unresolved` | Core R3-02 (`ask`) & R3-03 (`MAX-2`) closed; open **`DEFECT-R4-04`** (Medium: `src/revision.ts:413-421` `failed`/`unchanged` rewrite flip) & `DEFECT-R4-03` (`ask` stale header) |
| **X04** | S03 | `removed_verified` | `src/legacy-delivery.ts:1-109`; `src/schema.ts:340` |
| **X05** | S03 | `removed_verified` | `tests/b043-audit.ts` (second dictionary deleted; `--legacy-deliveries`/`--legacy-witness`) |
| **X06** | S15 | `removed_verified` | `packages/contracts/draft.ts` deleted; `src/delivery.ts:33-150`; `src/assisted.ts:106-109` (CX-01 `confirm` verified; Low `OBS-R4-01`) |
| **X07** | S15 | `removed_verified` | `tests/b041-audit.ts:13-73,140`; `tests/b043-audit.ts:2114,3248` |
| **X08** | S16 | `removed_verified` | `src/continuation.ts:71-135`; `src/difference.ts`; `src/assisted.ts:106-109` (CX-02 `confirm` verified; Low `OBS-R4-01`) |
| **X09** | S17 | `gap_unresolved` | Core R3-02 (`review` `409 stale` + `放弃原请求`) closed; open **`DEFECT-R4-03`** (Medium: `web/SelectionReply.tsx:349-350` omits `task.read` & `agent-settings-changed`) |
| **X10** | S17 | `removed_verified` | `tests/b043-audit-semantics.ts` deleted; `tests/b043-audit.ts:242-254` |
| **X11** | S03,S15–S17 | `gap_unresolved` | All 6 R3-04 bypasses & OBS-05 core closed; open **`DEFECT-R4-01`** (Medium: `b042-audit.ts` uncommitted `calls`/`approvals` tamper) & **`DEFECT-R4-02`** (Medium: `b043-audit.ts` `MAX-2` ready-preview forgery) |
| **X12** | S03,S15–S17 | `gap_unresolved` | `b042-audit` CLI/API unified & `b03-audit` `direct` `grantIdHash` fixed; open **`DEFECT-R4-01`** (`b042-audit` CLI/API `--new-calls`/`--new-approvals` bypass) + Low `OBS-R4-02`/`OBS-R4-03` |
| **X13** | S02,S14–S17 | `removed_verified` | `src/service.ts:261-265`; literal `save` fixtures |
| **X14** | S03,S15–S17 | `removed_verified` | 688/688 headless + 24/24 R4 browser tests; zero rigged stub selectors *(note `b043-audit-semantics.test.ts:4495-4507` encodes `DEFECT-R4-02`, tracked under X11)* |
| **X15** | S01–S03,S14–S17 | `removed_verified` | `README.md:69,79-87,125-137,158-163` accurately updated for R4 |
| **X16** | S02,S14–S16 | `retained_justified` | Protocol/isolation layer (`src/assisted.ts:24-36,154-164`); real LLM reasoning untested |
| **X17** | S01–S03,S14–S19 | `retained_justified` | Protocol/isolation layer (`src/{server,native,agent,cli,mcp}.ts`); real auth/inference untested |
| **X18** | S03,S15–S16 | `retained_justified` | **CLEAN** — `src/approval.ts:94-160` closes `BUG-B043-R3-01` (2 ms list / 1 ms detail behind WAL writer) |
| **X19** | S03 | `retained_justified` | `src/recovery.ts`; `src/revision.ts:340-353,425-445` |
| **X20** | S01–S03,S14–S17 | `retained_justified` | `package.json`/`pnpm-lock.yaml` 0 diff; 140/140 files verified; shared boundaries intact |

### Y01–Y13 Summary (**9 PASS · 4 FAIL** — 0 High, 4 Medium)

| ID | Verdict | Independent Basis |
| --- | --- | --- |
| **Y01** | **PASS** | Commit-tx expiry re-checks intact across all 9 ops |
| **Y02** | **FAIL** | Core R3-03 & R4-DEV-01 `confirm` closed; **`DEFECT-R4-04`** (Medium: `failed`/`unchanged` rewrite flips to `503 disconnected`) + Low `OBS-R4-01` |
| **Y03** | **PASS** | Durable-acceptance supersession intact (`src/revision.ts:246-256`, `src/assisted.ts:131-136`) |
| **Y04** | **PASS** | `visibilitychange` hidden retires unconfirmed previews |
| **Y05** | **PASS** | `task.choose` stale after re-consent + temp session rollback `401` |
| **Y06** | **PASS** | Single-use session digest check across 4 tables (`src/service.ts:201-215`) |
| **Y07** | **PASS** | Legacy single-segment owner draft preview `409 stale` on preview/confirm |
| **Y08** | **FAIL** | R3-04 CLI parity & `b03-audit` `direct` `grantIdHash` closed; **`DEFECT-R4-01`** (Medium: `b042-audit.ts` uncommitted calls/approvals tamper) + Low `OBS-R4-02` |
| **Y09** | **FAIL** | Core R3-02 (`review`/`ask` `409 stale` + `放弃原请求`) & UI-07 closed; **`DEFECT-R4-03`** (Medium: `SelectionReply.tsx:349-350,461-462` `task.review` stale omits `task.read` & `agent-settings-changed`) |
| **Y10** | **FAIL** | Core OBS-05 (4 modes, `--history-only`, multi-hop move, `moved`/`switched` witnesses) closed; **`DEFECT-R4-02`** (Medium: `b043-audit.ts` `MAX-2` ready-preview forgery) + Low `OBS-R4-03`/`04` |
| **Y11** | **PASS** | Same-`previewId` cancel deadline invariants intact |
| **Y12** | **PASS** | Reissue `P1 -> P2` deadline & approval non-inheritance intact (dynamically verified on `b042-audit` too) |
| **Y13** | **PASS** | Logged-out retained session tombstone monotonicity intact |

---

## 3. Preserved Historical Records & Untested Boundaries

- **Dev N9 Spec Review (`n9/spec-partial.md` on old tree `56f81e58`)**: Terminated by platform before delivering a final conclusion; **not restarted, not modified, and not counted as passed** — preserved accurately as historical missing record.
- **Dev `ctx-redacted` Generational Audit**: Terminated twice by platform safety checks and closed; **B03 and B04.2 pre-fix Dev reproduction baselines remain missing as historical record** — not restarted, not backfilled by QA or static analysis.
- **Untested Real Boundaries**: Real Claude Code CLI login / `apiKeyHelper` authentication, real cloud LLM semantic quality/throughput/billing, and physical mobile hardware touch (only Chrome `375×812` CDP touch emulation tested).

---

## 4. Two-Axis Final Summary

**Standards**: `0` hard violations, `5` Low judgement calls — worst issue: duplicated `continue`/`shorten` verification logic (~65 lines) in `tests/b043-audit.ts:3167-3318` (and missing outer sanitizing `try/catch` in `tests/b042-audit.ts:230-247` CLI wrapper) (**PASS**). **Spec**: `0` High, `4` Medium defects (`DEFECT-R4-01..04`, all dynamically reproduced with exit-code-1 scripts on isolated `pnpm start`), `4` Low observations, `0` scope creep — worst issue: `DEFECT-R4-01` (`tests/b042-audit.ts:107,183-216` uncommitted `agent_calls`/`agent_approvals` tamper bypass under `--new-calls`/`--new-approvals`) alongside `DEFECT-R4-02` (`b043-audit.ts` `MAX-2` ready-preview forgery), `DEFECT-R4-03` (`SelectionReply.tsx` `task.review` stale header/read desync), and `DEFECT-R4-04` (`src/revision.ts` failed rewrite flip to `503 disconnected`) (**FAIL**).
