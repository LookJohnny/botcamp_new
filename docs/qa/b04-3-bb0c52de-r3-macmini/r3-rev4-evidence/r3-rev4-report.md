# B04.3 R3 Independent Reviewer #4 (`r3-rev4`) — Full Two-Axis Code Review & Exhaustive X01–X20 Deduplication Audit (`bb0c52de`)

- **Reviewer**: `r3-rev4` (Independent QA Reviewer, configured model `gemini-4-neon`, effort `xhigh`)
- **Review Method**: Independent full-codebase read + 2 parallel read-only `research` subagents on `inherit` (`gemini-4-neon / xhigh`) — Axis 1 (*Standards & Test Independence*) and Axis 2 (*Full Spec & X01–X20 Red-Team*) — completed strictly before reading Dev's `.evidence/` files, followed by standalone dynamic reproductions on isolated `pnpm start` instances (zero product code modifications). Both subagents were killed and verified released (`manage_subagents list` = `[]`).
- **Frozen Commit**: `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15`
  - **Tree**: `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`
  - **Parent**: `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0` (`4a2460d3..bb0c52de`: 117 changed files — 45 A, 70 M, 2 D)
  - **Integration Comparison Tree**: `ef742eaf82b6969699972452f612d7d9f2618179` (`ef742eaf..bb0c52de`: 102 changed files — 16 A, 85 M, 1 D)
- **Isolated Frozen Repo (Read-Only)**: `../../b04-3-bb0c52de-r3-macmini/repo-r3-rev4`
- **Evidence Directory**: `../../b04-3-bb0c52de-r3-macmini/r3-rev4-evidence`
- **Historical Record on Dev's N9 Spec**: Dev's native N9 Spec reviewer (`n9_spec`, targeting pre-freeze commit `56f81e583ea145b747be381d8ff6832104269332`) was terminated by the platform prior to completion and left **no final Dev conclusion** (`.evidence/B043-agent-network-f4e0c81e/n9/spec-partial.md`). That terminated task was **NOT restarted or modified**. This report preserves that missing-conclusion fact as historical record and supplies **QA's own independent, complete two-axis verdict (Standards + Full Spec)** on frozen commit `bb0c52de`.

---

## Baseline Static & Headless Verification (`repo-r3-rev4`)

| Check | Command / Verification | Result | Evidence Log |
| --- | --- | --- | --- |
| Tracked tree integrity | Cryptographic git blob SHA-1 comparison vs `git ls-tree -r bb0c52de` | **PASS** — `139 / 139` matched, `0` missing, `0` mismatched, `0` extra (excluding `node_modules`, `dist`) | `logs/repo-tree-verify.json` |
| Dependency lock integrity | `git diff {4a2460d3,ef742eaf} bb0c52de -- package.json pnpm-lock.yaml` | **PASS** — `0` diff lines against both `4a2460d3` and `ef742eaf` | `logs/baseline.log` |
| Typecheck | `pnpm check` | **PASS** — exit `0` | `logs/check-verify.log` |
| Production build | `pnpm build` | **PASS** — exit `0` (2,311 modules; only benign `lucide-react` `"use client"` bundler warnings) | `logs/build-verify.log` |
| Headless test suite | `pnpm test:headless` | **PASS** — exit `0`, **`671 / 671` pass**, `0` fail, `0` cancelled, `0` skipped, `0` todo (`123,127 ms`) | `logs/pnpm-test-headless.log` |

---

## Standards

**Axis 1 Verdict: FAIL (Changes Required)**

### 1. Hard Violations (1 — High)

#### DEFECT-1 [High] — `grant.preview` (Read-Only Operation) Acquires `BEGIN IMMEDIATE` Write Lock (`src/approval.ts:96`)
- **Location**: `src/approval.ts:96` (also `src/approval.ts:125,140,142`)
- **Standard Violated**: SQLite WAL read-concurrency standard — read-only endpoints must use deferred `BEGIN` (read snapshot) and must NEVER block behind unrelated WAL writers. Every other read-only endpoint in `bb0c52de` obeys this (`src/agent.ts:71` uses `BEGIN` for `agent.info`; `src/service.ts:290-300` uses `BEGIN` + `PRAGMA data_version` for `review.read`/`revision.status`).
- **Root Cause**: `ownerDecision()` combines read-only `grant.preview` and mutating `grant.decide` inside a single `db.exec('BEGIN IMMEDIATE')` block. For `grant.preview`, the function never executes a write statement and always rolls back in `finally` (`src/approval.ts:142`), yet still demands the SQLite single-writer lock up front.
- **Dynamic Proof (Standalone Repro — Exit 1)**:
  - Script: `scripts/repro-grant-preview-write-lock.mjs`
  - Log: `logs/repro-grant-preview-write-lock.log` (`REPRO1_EXIT=1`)
  - Under an unrelated WAL `BEGIN IMMEDIATE` writer on an isolated `pnpm start` instance:
    - `agent.info` -> `200 OK` in **1 ms**
    - `task.read` -> `200 OK` in **3 ms**
    - `grant.preview` (list) -> blocked **5,363 ms**, failed **`503 unavailable`**
    - `grant.preview` (detail) -> blocked **5,382 ms**, failed **`503 unavailable`**
    - Immediately after lock release: `grant.preview` (list) -> `200 OK` (`pendingCount: 1`) in **3 ms**.
- **Fix Direction**: Split read-only `grant.preview` onto `BEGIN` (deferred read transaction), reserving `BEGIN IMMEDIATE` strictly for `grant.decide`.

### 2. Focus Area Audit Matrix

| Focus Area | Verdict | Key Verification Evidence |
| --- | --- | --- |
| 1. SQLite WAL locking & transaction boundaries | **FAIL** | `src/approval.ts:96` violates read-only locking (`DEFECT-1`). All other 10 DB-touching files (`agent.ts`, `assisted.ts`, `continuation.ts`, `delivery.ts`, `legacy-delivery.ts`, `recovery.ts`, `review.ts`, `revision.ts`, `schema.ts`, `service.ts`, `storage.ts`) correctly keep outbound CLI execution outside transactions and use `BEGIN` on read paths. |
| 2. Command/arg/env injection & process isolation | **PASS** | `src/native.ts:12-69`, `src/server.ts:79-85`: strict `^[A-Za-z0-9_./-]+$` auth-helper validation (rejects flags, shell metacharacters, spaces, whitespace); dual-stamp `lstatSync` (`dev`, `ino`, `size`, `mtimeNs`, `ctimeNs`, `(mode & 0o022n) === 0n`) before `spawn`; `shell: false`; `--bare --safe-mode --restricted --tools '' --strict-mcp-config --no-session-persistence`; isolated temp `HOME`/`TMPDIR`/`cwd` (`0o700`), stripped `PATH`, `NODE_V8_COVERAGE: undefined`; live `current()` hot-swap detection. |
| 3. Credential, secret & error-path hygiene | **PASS** | Zero raw bearer tokens, raw grant IDs, subprocess stderr/stdout, or host paths leaked in HTTP/CLI/MCP errors or logs. Delegated previews (`src/assisted.ts`, `src/revision.ts`, `src/approval.ts`) strip `body`/`replacement` from delegate responses and only return full candidate text to the authenticated owner in `grant.preview`. |
| 4. Test & audit independence | **PASS** | `tests/b043-audit.ts`, `tests/b042-audit.ts`, `tests/b041-audit.ts`, `tests/b03-audit.ts` have **zero** product-code (`../src/*`, `../packages/*`) imports and zero semantic/dictionary re-computation. `tests/network-site.ts` confines subprocesses via `sandbox-exec` deny-network; `protocol-site.ts`, `b02-agent.ts`, `b03-agent.ts`, and `testAgent` return fixed/queued outputs with zero prompt-classification rigging. |
| 5. Dependency hygiene (`package.json`, `pnpm-lock.yaml`) | **PASS** | Exact 0-byte diff vs both `4a2460d3` and `ef742eaf`; zero unauthorized agent frameworks, SDKs, or dependencies added. |

### 3. Judgement Calls (Hygiene & Fowler Code Smells — Non-Blocking / Recommend Cleanup)

**Hygiene Items (4)**:
1. **Mid-transaction session-expiry error-code drift (Medium hygiene)**: Four entrypoints return three different errors when a session expires between pre-check and commit: `src/service.ts:331` & `src/revision.ts:301` return `401 unauthenticated`; `src/assisted.ts:77,232-235` throws `Error('Session expired')` caught as `503 unavailable` (on `task.review`, which bypasses `execute()`, safely rolling back without triggering browser auto-logout); `src/approval.ts:123-124,135,139` returns `403 forbidden`; `src/agent.ts:98-99` omits a pre-commit `identify()` re-check on `agent.configure`.
2. **Abandoned late-arrival `agent_calls` state (`src/assisted.ts:84-118`, Low)**: When a late arrival rolls back after `step()` fails an invariant check, `agent_calls` is not transitioned out of `'processing'` (contrast `src/revision.ts:559-561`, which explicitly transitions to `'cancelled'`).
3. **Unchecked cleanup (`src/native.ts:65`, Low)**: `rmSync(cwd, { recursive: true })` omits `force: true` (can throw if directory already removed).
4. **Stale pre-dedup comments (Low)**: `tests/b043-evidence.test.ts:13`, `tests/b043-questions-r2.test.ts:17`, and `tests/b043-extra-audit.test.ts:16` still mention retired pre-dedup behavior in comments.

**Fowler Code Smells (8)**:
- *Duplicated Code*: 4-entrypoint transaction/auth boilerplate; digest/slot rebuild duplicated between `src/approval.ts` and callers; repeated `reselect` Zod checks; UTF-16 range validation duplicated inline inside `tests/b043-audit.ts:102-108` vs `169-174`.
- *Feature Envy*: `src/approval.ts:17-73` reaches deeply into `agent_calls`/`revision_previews`/`draft_actions` tables; `src/agent.ts:86-94` mutates `revision_jobs`/`revision_previews` directly on disable.
- *Primitive Obsession*: Magic sentinel values in `expires` (`Number.MAX_SAFE_INTEGER`, `Number.MAX_SAFE_INTEGER - 1`, `-1`, `0`) and colon-delimited `session_digest` strings.
- *Mysterious Name*: Single-letter locals (`p, r, d, g, c`) in `src/approval.ts`; boolean flag `seal(value, write)` in `src/assisted.ts:75`.
- *Divergent Change*: `src/approval.ts:ownerDecision`, `src/assisted.ts`, `src/revision.ts:advance`, and monolithic 3,571-line `tests/b043-audit.ts`.
- *Shotgun Surgery*: Four separate rewrite-retirement SQL sites across `agent.ts`, `approval.ts`, `revision.ts`.
- *Repeated Switches*: Raw body-key sniffing in `src/api.ts`.
- *Data Clumps*: `recordCall` (8 parameters) and 18-tuple `candidateDigest` construction.

---

## Spec

**Axis 2 Verdict: FAIL (Changes Required)**

### 1. Summary of Spec Findings

- **(a) Missing / Partial Requirements**:
  - **DEFECT-2a [High] — Incomplete Re-Consent Recovery (`X03`, `X09`, `Y09`, Dev N9 Spec Partial #2 still open on 2 operations)**:
    - **Locations**: `src/assisted.ts:113-118`, `web/SelectionReply.tsx:333-336,373,384,441-446,606-611`, `README.md:77-79`.
    - **Defect**: `src/assisted.ts:113-118` added `409 stale` recovery after assistant disable + re-enable ONLY for `task.continue`, `task.shorten`, `task.choose`, and `task.submit`, omitting `task.review` and `task.revise (phase='ask')`. When a gen-1 call enters `unknown` (or fails while disconnected), the owner disables and re-enables the assistant (`gen 1 -> 2 -> 3`, `agent.info.enabled === true`), and the user retries:
      - `task.submit (organize)` returns **`409 stale`** (control passes).
      - `task.review` returns **`503 disconnected`** on every retry despite `agent.info.enabled === true`.
      - `task.revise (phase='ask')` returns **`503 disconnected`** on every retry despite `agent.info.enabled === true`.
    - **User-Facing Trap (`web/SelectionReply.tsx`)**: On `disconnected`, `check()` (`:333-336`) and `send()` (`:441-446`) retain the gen-1 request in `retry` state (`setRetry(request)`). In the toolbar (`:606-611`), the cancel/reset button renders ONLY when `'mode' in retry && retry.mode` — NEVER for `review` or `ask`. Clicking the primary button (`原请求重试`) re-sends the retired gen-1 `requestKey` (`:373, :384`) indefinitely, trapping the user in an infinite `"原请求重试" -> "助手未连接"` loop unless they manually edit text to trigger `change()`. `README.md:77-79` mirrors this omission by documenting re-consent recovery only for organize, directory suggestions, and whole-draft previews.
    - **Dynamic Proof (Standalone Repro — Exit 1)**:
      - Script: `scripts/repro-reconsent-stuck-disconnected.mjs`
      - Log: `logs/repro-reconsent-stuck-disconnected.log` (`REPRO2_EXIT=1`)
      - Output: `afterReConsentRetry.organizeControl = 409 stale`, whereas `reviewAttempt1/2 = 503 disconnected` and `askAttempt1/2 = 503 disconnected` while `agentInfo.enabled === true`.

- **(b) Scope Creep**: **None detected.** All new files and endpoints map strictly to B04.3 deduplication, agent-network bidirectional boundary, owner candidate approval, preview superseding, and schema-9 audit verification. No general-purpose agent orchestration, built-in memory, prompt-routing layer, or S40–S80 premature implementation was found.

- **(c) Wrong Implementations**:
  - **DEFECT-2b [High] — Rewrite Cancel/Disconnect State Conflation & Mid-Call Disable Misclassification (`X03`, `Y02`)**:
    - **Locations**: `src/revision.ts:357-363` and `src/revision.ts:552-565`.
    - **Defect 1 (Post-cancel error flip)**: `src/revision.ts:357-363` checks `call.generation !== agent_consent.generation` for ANY preview with `state === 'cancelled'`, without distinguishing a consent-withdrawal cancellation from an explicit user `phase='cancel'` or owner `grant.decide(approve=false)`. Consequently, an **explicitly cancelled** rewrite preview returns `422 clarify` before a later consent toggle, and then mutates into **`503 disconnected`** after the owner toggles consent off & back on (`enabled === true`), directly contradicting `Y02` (*"用户主动取消仍为 clarify"*).
    - **Defect 2 (Mid-call disconnect misclassification)**: When consent is disabled while a `task.revise (mode='rewrite')` subprocess is in-flight, `src/revision.ts:552-565` marks `disconnected = true`, folds it into `discarded = true`, and returns **`422 clarify`** (`discarded ? clarify : denied`) instead of `503 disconnected` — even though the very next retry immediately returns `503 disconnected` (inconsistent with `src/assisted.ts` and `Y02`).
    - **Dynamic Proof (Standalone Repro — Exit 1)**:
      - Script: `scripts/repro-rewrite-cancel-reconsent.mjs`
      - Log: `logs/repro-rewrite-cancel-reconsent.log` (`REPRO3_EXIT=1`)
      - Output:
        - Case 1: `confirmBeforeToggle = 422 clarify` -> toggle off & on (`agentInfoAfterReEnable.enabled = true`) -> `confirmAfterToggle = 503 disconnected`.
        - Case 2: `inflightResponse = 422 clarify` -> `retryImmediatelyAfter = 503 disconnected`.

  - **DEFECT-3 [Medium] — Five Concrete Audit Tool Tamper Bypasses & CLI/Direct Parity Break (`X11`, `X12`)**:
    - **Locations**:
      - **3a (`tests/b043-audit.ts:2804-2807`)**: Literal `saveDigest = fingerprint('save', String(title), String(body))` hashes `versions.body` without asserting `String(body) === String(msgText)`. Two independent tamper attacks pass `b043-audit.ts` exit `0`: (3a-1) mutating `messages.text` on a literal `save` task (breaking `src/history.ts:76-80` integrity); (3a-2) deleting `agent_calls` on an `organize` delivery and forging `receipts.request_digest = saveDigest` to disguise an assistant-organized draft as a literal local save.
      - **3b (`tests/b043-audit.ts:245-265` & `2823-2884`)**: Review audit ignores `agent_calls.epoch` (corrupting `agent_calls.epoch = 999` passes exit `0`); lines `2823-2884` also omit `body.length < baseBody.length` on `shorten` and `body !== baseBody` on `continue`/`shorten`.
      - **3c (`tests/b042-audit.ts:134-143`)**: Violates `X12` (*"README.md:505–517 命令和直接调用一致"*). When invoked via CLI with `before.json`, `b042-audit.ts` only checks 6 table counts (`draft_actions, files, messages, progress, receipts, versions`) instead of all 22 tables enforced by direct `delta()` (`tests/b042-audit.ts:104-125`). Forging a brand-new schema-9 delegated `continue` receipt into `agent_history`, deleting `agent_approvals` and `agent_calls`, and stripping `v1:` from `grants.source_digest` passes the CLI (`node tests/b042-audit.ts <db> <before.json>`) with **exit `0`**, while direct `delta()` immediately catches it (`+ agent_history: 1, - agent_approvals: 1, - agent_calls: 1`).
      - **3d (`tests/b03-audit.ts:83-100`)**: On delegated `direct` (`literal: true`) edits, `b03-audit.ts` never checks `ledger.get(receipt)?.approval` (`grantIdHash`), allowing a journal with a completely forged `grantIdHash` to pass exit `0`.
    - **Dynamic Proof (Standalone Repro — Exit 1)**:
      - Script: `scripts/repro-audit-bypasses.mjs`
      - Log: `logs/repro-audit-bypasses.log` (`REPRO4_EXIT=1`)
      - Output: Clean controls pass (`control_b043: 0`, `control_b042_cli: 0`, `cleanDeltaOk: true`), while **5 / 5** tampered DBs/journals pass their audit CLI with **exit `0`** (`bypass_3a1_save_msgtext: 0`, `bypass_3a2_erase_organize_call: 0`, `bypass_3b_review_epoch: 0`, `bypass_3c_b042_cli_spoof_history: 0` [contrasted against `caughtTampered: true` in `delta()`], `bypass_3d_b03_direct_wrong_grantIdHash: 0`).

  - **Minor Hardening Notes (Low — Non-Blocking)**:
    - `src/assisted.ts:77,222-225`: Commit-boundary session expiry on `task.review` rolls back safely (zero dirty write) but returns `503 unavailable` instead of `401 unauthenticated` (browser stays logged in).
    - `src/revision.ts:145-150`: `revision.status` checks `!decision` and `decision === 'pending'`, falling through to `{ status: state }` rather than `decision !== 'approved' ? denied` if a DB row ever has `decision === 'denied'` alongside a non-cancelled preview.

---

### 2. Exhaustive Independent X01–X20 Deduplication Verification Table

- **QA Independent Accounting (20 items, strictly excluding S40–S80 planned-only cards)**:
  - **Removed (Verified)**: **11** (`X01, X02, X04, X05, X06, X07, X08, X10, X13, X14, X15`)
  - **Retained (Justified Business Boundary)**: **5** (`X16, X17, X18, X19, X20`)
  - **Gap / Unresolved**: **4** (`X03, X09, X11, X12`)
  - *(Comparison vs Dev's `n12/CLEANUP.md` self-classification of `13 Removed / 7 Retained / 0 Unresolved`: QA independently confirms that **100% of retired local NLU regexes, colloquial dictionaries, title/numbering organizers, prefix/droppable-sentence assertions, mechanical ending rewriters, online review rules/templates, and `tests/b043-audit-semantics.ts` were genuinely removed with zero renamed/relocated copies and zero offline fallback branches**; however, QA downgrades `X03`, `X09`, `X11`, and `X12` to **Gap / Unresolved** due to the dynamically reproduced defects `DEFECT-2a`, `DEFECT-2b`, and `DEFECT-3a–3d`.)*

| ID | Slice(s) | Scope | QA Verdict | Exact Code Evidence (`bb0c52de`) & Audit Notes |
| --- | --- | --- | --- | --- |
| **X01** | S02 | Literal save vs assistant organize | **Removed (Verified)** | Auto-title, line numbering, and offline fallback removed. `src/service.ts:152-186` separates local literal `save` (requires explicit `title`, zero agent calls) from `organize` (delegated via `src/assisted.ts:50-204` -> `src/agent.ts` -> `src/native.ts`). `web/Workspace.tsx:319-348,421-449` separates save vs organize cleanly; commit-time delegated expiry closed (`src/service.ts:105,112,184`). |
| **X02** | S14 | Target lookup & archiving | **Removed (Verified)** | Front-end keyword/title guessing removed (`web/EditDialog.tsx:66-175`, `web/Workspace.tsx:359-405`). Explicit `task.choose`, `task.append`, `task.note`, and `message.move` (`src/service.ts:187-280`) preserve same-title disambiguation, non-mutating notes, and non-escalating moves. |
| **X03** | S03 | Selection Q&A & rewrite | **Gap / Unresolved** | **Deduplication verified**: `packages/contracts/edit.ts` / `quotation.ts` intent parsers, colloquial dictionary, and builtin fallback removed; `literal: true` preserves punctuation/question marks/cancel text verbatim (`src/revision.ts:26-44,310-395`). **Unresolved gaps**: **DEFECT-2a** (`task.revise phase='ask'` stuck `503 disconnected` after re-consent, `src/assisted.ts:113-118`, `web/SelectionReply.tsx:441-446,606-611`, repro `REPRO2_EXIT=1`) and **DEFECT-2b** (explicit cancel flips `422 clarify -> 503 disconnected` after consent toggle; mid-call disable returns `422 clarify`, `src/revision.ts:357-363,552-565`, repro `REPRO3_EXIT=1`). |
| **X04** | S03 | Legacy migration dictionary | **Removed (Verified)** | Colloquial dictionary & re-computation deleted from `src/legacy-delivery.ts` (`src/legacy-delivery.ts:1-125`, called only from `src/schema.ts:340`). Derives `revision_jobs.expected` solely from `revisions.expected` on physical schema 4/5 first-add transactions; rejects/rolls back on provable contradiction; leaves schema 6–8 nulls untouched. |
| **X05** | S03 | Legacy audit dictionary | **Removed (Verified)** | Second colloquial dictionary deleted from `tests/b043-audit.ts`. Legacy builtin outputs verified strictly against external independent witness (`--legacy-deliveries` / `--legacy-witness`), rejecting contradictions (`audit_conflict`), bad witnesses (`witness_invalid`), and missing witness (`insufficient_evidence`) without regenerating. |
| **X06** | S15 | Shorten & personal finalize | **Removed (Verified)** | `packages/contracts/draft.ts` deleted (`D` in `4a2460d3..bb0c52de`); mechanical tail-trimming & version guessing removed. `src/delivery.ts:33-165` & `web/DraftActions.tsx` use explicit selection, preview/confirm, authorized downloads, and finalization epochs without extra approval on exact existing versions. |
| **X07** | S15 | Shorten audit assertions | **Removed (Verified)** | Prefix & droppable-sentence assertions deleted from `tests/b041-audit.ts` and `tests/b041.test.ts`. Accepts reworded/reorganized shorter outputs while enforcing body bytes, length, source, actual receipt, and owner approval. |
| **X08** | S16 | Base-version continue & diff | **Removed (Verified)** | Mechanical ending rewriter deleted from `src/continuation.ts` and `packages/contracts/draft.ts`. `src/continuation.ts:71-145` & `src/difference.ts:1-60` preserve explicit base version (`V3 -> V6` without drifting to `V5`), literal append, two-sided authorization, and reversible diff. |
| **X09** | S17 | Review-only | **Gap / Unresolved** | **Deduplication verified**: `packages/contracts/review.ts` deleted (`D` in `4a2460d3..bb0c52de`); online semantic rules and disconnect templates removed; `src/review.ts:45-215` enforces zero draft writes, selection/whole targeting, and validated deduplicated citations (`[1,0,1] -> [1,0]`). **Unresolved gap**: **DEFECT-2a** (`task.review` stuck `503 disconnected` after re-consent, `src/assisted.ts:113-118`, `web/SelectionReply.tsx:333-336,373,606-611`, repro `REPRO2_EXIT=1`); minor: commit-boundary session expiry on `task.review` returns `503 unavailable` (`src/assisted.ts:77,222-225`). |
| **X10** | S17 | Review audit secondary semantic judge | **Removed (Verified)** | `tests/b043-audit-semantics.ts` deleted (`D` in `ef742eaf..bb0c52de`), along with question classifiers, `expectedOutcome` re-judging, standard-answer generation, and speed assertions. `tests/b043-audit.ts` verifies citations, context digest, output digest, and receipts independently without judging wording. |
| **X11** | S03, S15–S17 | Schema 9 observation & audit | **Gap / Unresolved** | Schema-9 technical tables (`agent_history`, `agent_consent`, `agent_grants`, `agent_calls`, `agent_approvals`) cleanly separated in `src/schema.ts:216-245` and observed in `b043-browser-observer.ts` / `b041-audit.ts` / `b042-audit.ts` / `b043-audit.ts`, and Y11–Y13 deadline/re-sign rules are present. **Unresolved gaps**: **DEFECT-3a** (`b043-audit.ts:2804-2807` misses `messages.text !== versions.body` and lets deleted `agent_calls` + forged `saveDigest` disguise an `organize` delivery), **DEFECT-3b** (`b043-audit.ts:245-265` ignores `agent_calls.epoch` on review; `2823-2884` omits shorten length & continue non-noop checks), and **DEFECT-3c** (`b042-audit.ts:134-143` CLI ignores 16 tables including `agent_history`/`agent_calls`/`agent_approvals`, repro `REPRO4_EXIT=1`). |
| **X12** | S03, S15–S17 | Digests, grants & CLI/direct audit parity | **Gap / Unresolved** | Literal bit, 9/10-tuple revise digests, `v1:` grant digests, review 22+3 fields, and `b042-audit.ts:154-156` dual-digest deletion fix are present. **Unresolved gaps**: **DEFECT-3c** directly breaks `X12` CLI-vs-direct parity (`b042-audit.ts:134-143` CLI passes tampered `agent_history` spoof with exit `0` while direct `delta()` fails) and **DEFECT-3d** (`b03-audit.ts:83-100` ignores `grantIdHash` on delegated `direct` edits, repro `REPRO4_EXIT=1`). |
| **X13** | S02, S14–S17 | Fixtures & sync entry | **Removed (Verified)** | `src/service.ts` sync `execute()` never fakes `organize` (`src/service.ts:152-186` rejects un-proposed organize cleanly); `tests/service.test.ts`, `b02-fixture.ts`, `b041-fixture.ts`, `b042-fixture.ts`, `b043-fixture.ts` use titled literal `save` for setup and isolated subprocess boundaries for real organize. |
| **X14** | S03, S15–S17 | Legacy rewrite, review & browser tests | **Removed (Verified)** | Rewritten to assert explicit actions, verbatim replacement, previews, approvals, and protocol boundaries (`b03.test.ts`, `b042.test.ts`, `b043-intent.test.ts`, `b043-meaning.test.ts`, `b043-mixed-r2.test.ts`, `network-*.browser.ts`). Stubs return fixed/queued structured payloads without prompt-rigging. |
| **X15** | S01–S03, S14–S17 | Current contract & `README.md` | **Removed (Verified)** | `README.md` accurately documents schema 9, opt-in assistant config, disconnect/unknown semantics, owner approval, audit commands, and historical boundaries (`packages/contracts/index.ts`, `web/AgentSettings.tsx` aligned). *(Minor doc omission at `README.md:77-79` mirrors `DEFECT-2a` under `X03`/`X09`.)* |
| **X16** | S02, S14–S16 | Free-form target selection | **Retained (Justified)** | `src/assisted.ts` (`directory`), `web/EditDialog.tsx`, `web/Workspace.tsx` send only opted-in catalog metadata (max 8 entries, no bodies or IDs) to authorized assistant for suggestions; user disambiguates manually and submit re-validates target & version. |
| **X17** | S01–S03, S14–S19 | Bidirectional access & identity | **Retained (Justified)** | Inbound `src/cli.ts` & `src/mcp.ts` invoke structured HTTP operations with zero re-spawned models; outbound `src/server.ts` -> `src/native.ts` -> `src/agent.ts` enforces opt-in, owner consent, dual-stamped executable & helper paths, isolated env, and strict fail-closed error paths. *(S18/S19 remain boundary-only; not claimed implemented.)* |
| **X18** | S03, S15–S16 | Post-generation owner approval | **Retained (Justified)** | `src/approval.ts`, `src/revision.ts`, `src/delivery.ts`, `src/continuation.ts`, `src/assisted.ts`, `web/CandidateApproval.tsx`: delegates never see candidate body/replacement before approval; owner inspects full base/candidate/head and binds `candidateDigest` (18-tuple); actor/preview/body/grant/expiry mismatches all reject. *(Note: `grant.preview` read-lock issue is tracked under Axis 1 `DEFECT-1`.)* |
| **X19** | S03 | Legacy job recovery & engine tags | **Retained (Justified)** | Unused old generation declarations removed; `src/recovery.ts` retains only verifiable legacy cache/lookup; `web/SelectionReply.tsx` preserves original engine labels; unknown jobs without lookup remain pending/unreissued; valid historical receipts replay under current auth. |
| **X20** | S01–S03, S14–S17 | Shared boundary, hidden paths & deps | **Retained (Justified)** | Exhaustive grep/AST scan across all 139 files confirmed zero renamed/relocated NLU/dictionary/fallback copies, zero hidden fallback branches on assistant error/disconnect, preserved site/WAL/backup/idempotency/audit boundaries, and 0 diff in `package.json` & `pnpm-lock.yaml`. |

---

### 3. Post-`ef742eaf` 102-File Omission & Regression Audit (`ef742eaf..bb0c52de`)

Reviewed all **102 changed files** (`logs/diff-ef742eaf-bb0c52de.name-status.txt`, including the full 1,763-line product diff `logs/diff-ef742eaf-product.patch` across 16 `src/`/`packages/`/`README.md` files, 7 `web/` files, and 79 `tests/` files):
- **Confirmations**:
  - `tests/b043-audit-semantics.ts` cleanly deleted (`D`); zero residual imports or relocated semantic judges found.
  - `src/approval.ts` & `web/CandidateApproval.tsx` added to close delegated preview approval gaps present in `ef742eaf`.
  - `src/legacy-delivery.ts` stripped of all colloquial-dictionary re-computation.
  - Session-reuse protection (`Y06`, `src/service.ts` `expires=0` tombstone + `agent_calls`/`revision_previews` digest collision checks), accept-tx superseding (`Y03`), delegated commit-time expiry (`Y01`), and `Y11`/`Y12` audit deadline/re-sign checks were added after `ef742eaf`.
- **Omissions & Regressions Introduced After `ef742eaf`**:
  1. `src/approval.ts:96` (newly added after `ef742eaf`): placed read-only `grant.preview` inside `BEGIN IMMEDIATE` (**DEFECT-1**).
  2. `src/assisted.ts:113-118` (Y09 fix added after `ef742eaf`): whitelisted only `draft || task.choose || task.submit`, omitting `task.review` and `task.revise (ask)` (**DEFECT-2a**).
  3. `src/revision.ts:357-363,552-565` (Y02 fix added after `ef742eaf`): conflated explicit cancel/denial with consent withdrawal on later consent toggles and mapped mid-call disconnect to `422 clarify` (**DEFECT-2b**).
  4. `tests/b043-audit.ts` & `tests/b042-audit.ts` & `tests/b03-audit.ts` (expanded after `ef742eaf`): left the 5 tamper bypasses documented in **DEFECT-3a–3d**.

---

### 4. Audit of Dev's `n9/spec-partial.md` & `n9/standards.md` Findings on `bb0c52de`

| Dev N9 Item | Pre-Freeze Issue (`56f81e58`) | Status on `bb0c52de` | Exact Proof |
| --- | --- | --- | --- |
| **N9 Spec Partial #1** (`X01`, `X17`) | Delegated `organize` commit-time grant expiry could commit past deadline (`src/service.ts`, `src/assisted.ts`) | **CLOSED** | `src/service.ts:105,112,184` re-checks grant validity & `expires > Date.now()` inside the commit transaction; covered by `tests/network-approval.test.ts:250-284`. |
| **N9 Spec Partial #2** (`X06`, `X08`, `X17`) | Re-consent after disable left prior calls stuck in `disconnected` & lacked explicit re-send UI | **PARTIALLY CLOSED (STILL OPEN ON `review` & `ask`)** | Closed for `organize`, `choose`, `continue`, `shorten` (`src/assisted.ts:113-118`, `Workspace.tsx`, `EditDialog.tsx`), **STILL OPEN** for `task.review` and `task.revise (phase='ask')` (`DEFECT-2a`, `REPRO2_EXIT=1`) and regressed for `task.revise (mode='rewrite')` cancel/mid-call disable (`DEFECT-2b`, `REPRO3_EXIT=1`). |
| **N9 Spec Partial #3** (`X12`) | `tests/b042-audit.ts:147-157` allowed deleting both `keyHash` and `inputHash` from journal to pass as legacy | **CLOSED** *(separate CLI bypass found)* | `tests/b042-audit.ts:154-156` now enforces `Object.hasOwn(row, 'previewIdHash')` from DB truth (tested in `tests/b042.test.ts:105`). However, QA uncovered a distinct CLI 6-table parity bypass at `tests/b042-audit.ts:134-143` (`DEFECT-3c`, `REPRO4_EXIT=1`). |
| **N9 Standards #1** (`X12`) | `tests/b042-audit.ts` missing foreign-site baseline hash check | **CLOSED** | `tests/b042-audit.ts:132` asserts `prior.hashes.site && prior.hashes.site === current.hashes.site`. |
| **N9 Standards #2** (`X08`, `X11`, `X12`) | `b041-audit.ts` & `b042-audit.ts` missing preview/scope digest & journal `previewIdHash` check | **CLOSED** | `tests/b042-audit.ts:92-95,152-156` & `tests/b042-success.ts` compute and verify `previewIdHash` and scope digests. |
| **N9 Standards #3** (`X12`) | `b042-audit.ts` ignored client `version`, `ok`, `status` fields | **CLOSED** | `tests/b042-audit.ts:149` asserts `entry.version === 1 && entry.ok === true && entry.status === 'completed'`. |
| **N9 Spec Final Verdict** | Platform-terminated with **no final Dev conclusion** | **PRESERVED AS HISTORICAL FACT** | Untouched/unrestarted; QA `r3-rev4` delivers QA's own independent full Spec verdict (`FAIL`) above. |

---

### 5. Standalone Dynamic Repro Index (All Executed Against Isolated `pnpm start` on `repo-r3-rev4`)

| Defect | Axis | Severity | Repro Script | Log | Exit Code |
| --- | --- | --- | --- | --- | --- |
| **DEFECT-1** (`grant.preview` `BEGIN IMMEDIATE` WAL write-lock stall -> 503) | Standards | **High** | `scripts/repro-grant-preview-write-lock.mjs` | `logs/repro-grant-preview-write-lock.log` | **`1`** (reproduced) |
| **DEFECT-2a** (`task.review` & `task.revise(ask)` stuck `503 disconnected` after re-consent) | Spec | **High** | `scripts/repro-reconsent-stuck-disconnected.mjs` | `logs/repro-reconsent-stuck-disconnected.log` | **`1`** (reproduced) |
| **DEFECT-2b** (Explicit rewrite cancel flips `422 clarify -> 503 disconnected`; mid-call disable returns `422 clarify`) | Spec | **High** | `scripts/repro-rewrite-cancel-reconsent.mjs` | `logs/repro-rewrite-cancel-reconsent.log` | **`1`** (reproduced) |
| **DEFECT-3a/3b/3c/3d** (5 audit tamper bypasses across `b043-audit.ts`, `b042-audit.ts` CLI vs `delta()`, `b03-audit.ts`) | Spec | **Medium** | `scripts/repro-audit-bypasses.mjs` | `logs/repro-audit-bypasses.log` | **`1`** (reproduced 5/5) |

---

## Cleanup & Integrity Verification

- **Subagent release**: Both independent `research` subagents (`ref-redacted` and `ref-redacted`) were killed; `manage_subagents list` confirmed `[]` (0 active).
- **Read-only guarantees**: Zero edits to `../../../..`, `../../b04-3-bb0c52de-r3-macmini/repo-r3-rev4`, Lead's CSV tables, or Dev's `.evidence/` / terminated N9 task.
- **Runtime & secret hygiene**: All temporary repro sites/sockets/subprocesses were cleaned up in `finally` blocks; zero stray `r3-rev4` processes and zero raw tokens/secrets in `r3-rev4-evidence/`.

---

**Two-Axis Summary**: **Standards**: 1 Hard Violation (High) + 12 Judgement Calls — worst issue: `src/approval.ts:96` read-only `grant.preview` takes `BEGIN IMMEDIATE` write lock and stalls to `503 unavailable` behind unrelated WAL writers (`DEFECT-1`); **Spec**: 3 Concrete Defect Groups (2 High, 1 Medium; 4 X-items unresolved: `X03`, `X09`, `X11`, `X12`) — worst issue: `src/assisted.ts:113-118` & `web/SelectionReply.tsx` leave `task.review` and `task.revise (phase='ask')` permanently stuck on `503 disconnected` after re-consent, alongside `src/revision.ts:357-363,552-565` rewrite cancel/disconnect state conflation (`DEFECT-2a`/`2b`).
