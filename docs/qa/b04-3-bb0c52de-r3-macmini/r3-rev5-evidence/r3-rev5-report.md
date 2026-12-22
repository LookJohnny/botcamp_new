# B04.3 R3 Independent Reviewer #5 (`r3-rev5`) — Audit Tool Self-Verification, Schema 9 Tables, Y08/Y10/Y11/Y12/Y13, Grant Swap & Sealed Suite C Report

- **Reviewer**: `r3-rev5` (Independent QA Reviewer #5)
- **Model / Effort**: `gemini-4-neon` / `xhigh`
- **Date**: `2026-12-22`
- **Frozen Commit**: `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15`
- **Frozen Tree**: `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`
- **Frozen Parent**: `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`
- **Isolated Frozen Repo**: `../../b04-3-bb0c52de-r3-macmini/repo-r3-rev5` (verified byte-identical to `git archive bb0c52de`, excluding symlinked `node_modules` and `pnpm build` output `dist/`)
- **Sealed Blind Suite (Read-Only)**: `../../b04-3-r3-blind-prep-macmini/suite-c-semantics-audit/`
  - `manifest/SHA256SUMS.txt` SHA-256: `f21b26bb6747a17ac0a89b59e726519b4deb1ceaf8465f1f5dcb543d94c00255` (**9/9 OK** before & after run)
- **Build Verification**: `pnpm build` (`tsc --noEmit && vite build`) in `repo-r3-rev5` -> **exit `0`**
- **Execution Boundary & Isolation**: Loopback `127.0.0.1` only (`PORT=0`), 100% synthetic data, real unmodified `node src/setup.ts` + `node src/server.ts`, outer-boundary `sandbox-exec -p '(version 1) (allow default) (deny network*)'` protocol stub for `BC_AGENT_CLAUDE` + inert `BC_AGENT_CLAUDE_AUTH_HELPER` (`exit 1`). Zero external network calls, zero real LLM calls, zero personal/dev credentials, zero edits to `repo-r3-rev5`, `botcamp_new`, `blind-prep`, or Lead CSVs.
- **Note on Clock Control in Y12**: To exercise genuine `5 min` (`300,000 ms`) preview expiry without modifying product source or mutating SQLite timestamps, `verify-03-cancel-y11-y12-y13.mjs` passes a test-harness `--import` `Date.now` offset shim (`+301,000 ms`) solely to the isolated Y12 `node src/server.ts` process; zero product files and zero database rows were altered during legitimate expiry re-issue.

---

## 1. Executive Verdict Summary

- **Total Independent Test Groups Executed**: **71 checks across 5 scripts** (`68 PASS`, `3 NON-BLOCKING/SCOPED AUDIT FINDINGS`, `0 FAIL`)
- **CLI vs Direct Programmatic API Parity**: **100% (0 mismatches)** across all executed `b043-audit.ts`, `b041-audit.ts`, `b042-audit.ts`, `b03-audit.ts`, and `independent-suite-c-auditor.mjs` invocations; **100% read-only** (DB SHA-256 and client-ledger SHA-256 verified byte-identical before & after EVERY CLI and API call).
- **Overall Assessment for `r3-rev5` Scope**: **PASS WITH 3 DOCUMENTED AUDIT-TOOL FINDINGS (`F-01`, `F-02`, `F-03`)** (zero core product correctness defects found in `r3-rev5` scope; all 3 findings are edge-case defects in `tests/b043-audit.ts` itself — specifically 1 single-DB finalize validation gap and 2 post-baseline prefix-hash false positives on legal `message.move` / `assistant.switch`).

### Explicit Per-Item Verdicts

| Requirement / ID | Verdict | Summary of Independent Evidence |
| --- | --- | --- |
| **Manifest & Build** | **PASS** | `SHA256SUMS.txt` = `f21b26bb6747a17ac0a89b59e726519b4deb1ceaf8465f1f5dcb543d94c00255` (9/9 OK); `repo-r3-rev5` vs `bb0c52de` diff exit `0`; `pnpm build` exit `0`. |
| **X05** (Legacy builtin dict removed & witness) | **PASS** | Zero colloquial rewrite dictionary in `src/legacy-delivery.ts` & `tests/b043-audit.ts`. Real schema-4 (`91782fd5`) V3→V6 `builtin` delivery upgraded to schema 9: unwitnessed fails `insufficient_evidence` (`1`), sealed `--legacy-deliveries` passes (`0`), in-selection 1-char / full-middle / outside-selection tampers fail `audit_conflict` (`1`), wrong-site fails `witness_invalid` (`1`), and `audit_conflict > witness_invalid > insufficient_evidence` precedence holds (CLI & API). |
| **X07** (Non-prefix reorganized shorten) | **PASS** | Owner & delegated `task.shorten` that change the opening sentence and reorganize the whole draft (while strictly shorter) pass BOTH `b041-audit.ts` and `b043-audit.ts` (`0`); longer body, bad finalize, and tampered `agent_approvals` caught (`1`). |
| **X10** (Zero semantic oracle & review witnesses) | **PASS** | Static check confirms 0 semantic re-judgement/keyword dictionary in `tests/b043-audit.ts`. Two distinct valid review answers on the same question/notes pass against their client witnesses (`0`); DB answer swap, coherent DB answer swap (caught by journal), journal swap, 4 citation tampers (order/duplicate/out-of-range/empty on supported), and unauthorized draft version addition all caught as `audit_conflict` (`1`). |
| **X11** (Schema 9 assistant tables) | **PASS** | All 5 schema-9 tables (`agent_history`, `agent_consent`, `agent_grants`, `agent_calls`, `agent_approvals`) verified with clean positive controls (`0`) and 20 isolated negative controls (missing row, single-field tamper, cross-entity misbinding, cancel vs lost-response) -> **20/20 caught as `audit_conflict` (`1`)** on CLI & API. |
| **X12** (`grantIdHash` G1 vs G2 swap matrix) | **PASS** | Verified on BOTH literal replace (10-tuple) AND approved model rewrite (9-tuple + 18-tuple `agent_approvals`). Cold-open HTTP/CLI/MCP replay: G2 replays original receipt (0 writes), G1 rejected `409 conflict`. Matrix Rows 1–5 100% match spec (including post-delivery G1 revoke staying `insufficient_evidence` in Row 3!). All 8 malformed/wrong-bind digests rejected as `audit_conflict` across strict & `--legacy-journal`; multi-row shuffled PASS, swapped/deleted/duplicated/owner-with-hash/precedence ALL `audit_conflict`. |
| **X18** (Approval non-inheritance on `P1→P2`) | **PASS** | Verified on delegated `task.continue` & `task.shorten`: owner approves `P1` -> `P1` expires -> `P2` re-issued (0 extra gen call, identical text) -> delegate confirm `P2` returns `pending` (0 delivery); `grant.decide` on `P2` with `P1.candidateDigest` returns `409 conflict`; offline forged approval caught `audit_conflict`; explicit `P2` approval + confirm delivers once (`genCalls=1`, audit `0`). |
| **Y08** (Peripheral audits + N9 obs #3) | **PASS** | `b041-audit.ts`, `b042-audit.ts`, `b03-audit.ts` verified positive & negative controls. `b042-audit.ts` catches wrong-site baseline, empty ledger, wrong/missing `previewIdHash`, **missing BOTH `keyHash` & `inputHash` (N9 obs #3)**, missing either digest, raw `grantId`, missing/wrong `grantIdHash`, and response contradictions (`resultRevision`/`bodyHash`/`author`/`status`). `b03-audit.ts` catches empty ledger, wrong `candidateDigest`/`previewId`, missing approval. |
| **Y10** (Legal contrasts, 0 FP) | **PASS (single-DB) / 2 FINDINGS (post-baseline)** | Single-DB legal note moves (move-out/back before review, move-out after review), explicit cancels (replace pre/post, rewrite post, continue failed→cancelled), post-delivery `grant.revoke` + consent toggle, unreferenced grant absence, post-delivery `assistant.switch` (single-DB), and temporary/scoped `session_digest` ALL pass with **0 false positives**. **Findings `F-02` & `F-03`**: legal `message.move` or `assistant.switch` executed *after* `before.json` trips `audit(after, before)` prefix-hash (`messages history changed` / `assistants history changed`) at `tests/b043-audit.ts:2697` (and `reviews()` lines `164,190`). |
| **Cancel & Supersede Marker Tamper** | **PASS** | Real literal-replace preview -> explicit cancel -> clean + subsequent legal edit PASS (`0`); deleting cancel marker -> `audit_conflict` (`1`); flipping cancel marker to superseded (`expires=-1`) -> `audit_conflict` (`1`) on CLI & API. |
| **Y11** (Same-preview-ID expiry & supersede flip) | **PASS** | Verified on BOTH `task.continue` & `task.shorten`: valid `ready` baseline -> explicit cancel keeping same `previewId` & `expires` PASS (`0`); `expires = original + 1 ms` caught as `audit_conflict` (`1`, requires ready baseline); `expires < createdAt` and `expires = null` caught on BOTH baseline AND single-DB (`1`); superseded (`-1`) baseline flipped to ordinary cancel caught as `audit_conflict` (`1`, requires superseded baseline). |
| **Y12** (`P1→P2` re-issue on `continue` & `shorten`) | **PASS** | Verified on BOTH `task.continue` (X08) & `task.shorten` (X06): real expiry re-issues `P2` with **0 extra gen calls** (`genCalls=1` for Ending A cancel, `genCalls=2` [A=1, P2=0, B=1] for Ending B supersede) and **0 business delivery deltas**. SAME final DB passes BOTH `P1` and `P2` baselines (`0`). Negative controls: non-advancing `P2.expires <= P1.expires` (caught against P1 baseline), misbound `output_digest`, missing displacer `B` (single-DB & baseline), and pre-expiry `B.created < P1.expires` (P1 baseline) all caught `audit_conflict` (`1`). |
| **Y13** (Logged-out retained session row) | **PASS** | Live `session.logout` retains `sessions.expires=0`, rejects logged-out token (`401`) and re-open (`403`). (a) Post-baseline `agent_calls` bound to invalidated session -> `audit_conflict` (`1`); (b) post-baseline deletion OR revival of `expires=0` row -> `audit_conflict` (`1`); (c) active session (`expires>0`) -> missing row PASSES (`0`), explicitly confirming the single-transition legacy-delete ambiguity boundary. |
| **Scope Separation (`B04.3-N12`)** | **PASS** | Same DB with pure review + whole-draft `continue`: pure-review window passes CLI 2-arg, CLI 3-arg, API `{checkDelta:true}`, and API history-only (`0`). Mixed window catches unexpected `draft_actions` delta under `checkDelta:true` / CLI 2-arg / review-only journal (`audit_conflict`, `1`), while default history-only API, single-DB `b043-audit`, and `b042-audit` draft window ALL pass (`0`), and `b041-audit` rejects review-containing DB by scope (`1`). |
| **Sealed Suite C 8 Tamper Vectors (`MV-01..MV-08`)** | **PASS (8/8 caught) / 1 FINDING (`F-01`)** | Independent zero-product-import Suite C auditor (`independent-suite-c-auditor.mjs`) catches **8/8 vectors (15/15 tested variants) in pure-DB mode (`exit 1`)**. `tests/b043-audit.ts` with baseline+ledger catches **8/8 vectors (15/15 variants) (`audit_conflict`, `exit 1`)**. **Finding `F-01`**: on `MV-07a` (in-place `UPDATE draft_actions SET version=V2` on owner finalize), `b043-audit.ts` *single-DB* (no baseline) exits `0` because `b043-audit.ts:2777-2797` omits owner finalize `request_digest`/reply/generation checks (whereas `b041-audit.ts`, Suite C pure-DB auditor, and `b043-audit.ts` with baseline all catch it). |
| **Sealed Suite C 14 Invariants (`INV-01..INV-14`)** | **PASS** (13 verified directly + `INV-11` noted for dedicated loadtest reviewer) | Clean synthetic schema-9 DB built from sealed `松溪植物园导览手册` corpus (default WAL, 0 `*.token` files, cold reopen HTTP/CLI/MCP replay) passes all invariants (`exit 0`, all error/drift/mismatch/leak counters = `0`). Note: full 1,000-concurrency 60s loadtest (`INV-11`) is outside `r3-rev5`'s dedicated audit-tool verification slice. |

---

## 2. Shared Skills Applied

1. **`~/.agents/skills/code-review/SKILL.md` (Two-Axis Code Review: Standards & Spec)**:
   - Pinned diff `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0..bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` across `tests/b043-audit.ts`, `tests/b041-audit.ts`, `tests/b042-audit.ts`, `tests/b03-audit.ts`, `tests/b043-success.ts`, `tests/b042-success.ts`, `src/schema.ts`, `src/agent.ts`, `src/approval.ts`, `src/assisted.ts`, `src/legacy-delivery.ts`.
   - **Standards Axis**:
     - *Zero violations* of isolation/redaction standards: 0 application imports in all 4 audit files; CLI stderr redacts error details to line number + failure category.
     - *Judgement-call smells*: (a) **Divergent Change / Large Module** in `tests/b043-audit.ts` (3,571 lines mixing schema-7/8/9 observers, preview/session/agent-network state machines, legacy witnesses, journal reconciliation, and CLI); (b) **Duplicated Code** of `candidateDigest18`, UTF-16 validation, and digest helpers across `b03/b041/b042/b043-audit.ts` (justified by zero-import standalone rule, though `b042-audit.ts` already imports `checkDraftCalls` from `b041-audit.ts`).
   - **Spec Axis**:
     - Confirmed X04/X05/X10 cleanup (0 colloquial rewrite dicts, 0 review semantic oracle/keyword tables).
     - Identified 3 concrete spec-axis defects statically (`S-1`/`F-01`, `S-2`/`F-02`, `S-3`/`F-03`) and confirmed `N9 obs #3` fix in `tests/b042-audit.ts:155` (`Object.hasOwn(row, 'previewIdHash')`).
2. **`~/.agents/skills/diagnosing-bugs/SKILL.md` (Red-Capable Minimal Repro & Root-Cause Diagnosis)**:
   - Constructed deterministic, fast, red-capable reproduction loops in `verify-01-schema9-x11-y10.mjs` (`Y10-POST-BASELINE-NOTE-MOVE`, `Y10-POST-BASELINE-REVIEW-THEN-SWITCH`) and `verify-04-x10-scope-suitec.mjs` (`SUITE-C-MV-07a`), confirmed exact failure signals and single-variable root causes at `tests/b043-audit.ts:2777-2797`, `tests/b043-audit.ts:2697`, and `tests/b043-audit.ts:164,190`. Zero product files modified (read-only QA boundary); all temporary sites cleaned up.

---

## 3. Diagnosed Findings (`F-01` .. `F-03`)

### `F-01` (Medium) — `tests/b043-audit.ts` Single-DB `finals` Audit Omits Owner `finalize` Integrity Checks (`MV-07a`)
- **Location**: `repo-r3-rev5/tests/b043-audit.ts:2777-2797`
- **Observed Symptom**: In `verify-04-x10-scope-suitec.mjs` (`SUITE-C-MV-07a`), tampering `UPDATE draft_actions SET version = <V2> WHERE task = <T> AND generation = 1` on a schema-9 DB whose owner finalized V3 **passes** `node tests/b043-audit.ts <db>` (CLI exit `0`, direct API passes), even though `receipts.request_digest` commits to V3 (`sha256(["finalize", task, V3, text, 0])`) and `reply.text` states `'已把 V3 标为定稿。'`.
- **Root Cause**: Unlike `tests/b041-audit.ts:138-148` (which recomputes `['finalize', task, version, text, prior]` against `receipts.request_digest`, enforces sequential `generation === prior + 1`, and validates owner/grant actor), `tests/b043-audit.ts:2777-2797` checks `finalGrantId !== null` source_digest only and skips `request_digest`, `reply.text`, `generation` sequence, and owner-actor validation.
- **Mitigation / Boundary**: Caught reliably by `tests/b043-audit.ts` whenever `before.json` is supplied (`hashes.draft_actions` prefix check + `delta()` `finals` comparison -> `audit_conflict`, exit `1`), by `tests/b041-audit.ts` on B04.1 DBs (exit `1`), and by our zero-import Suite C auditor (`INV-05`, exit `1`).

### `F-02` (Low–Medium) — `tests/b043-audit.ts` False-Positive `messages history changed` on Legal Post-Baseline `message.move`
- **Location**: `repo-r3-rev5/tests/b043-audit.ts:2697`
- **Observed Symptom**: In `verify-01-schema9-x11-y10.mjs` (`Y10-POST-BASELINE-NOTE-MOVE`), performing a legal `message.move` *after* capturing `before.json` passes single-DB `audit(afterDb)` (exit `0`), but fails `audit(afterDb, before)` (even in history-only mode with `checkDelta: false`!) with `audit_conflict`: `messages history changed`.
- **Root Cause**: `service.ts:149` legally mutates `messages.assigned` on an existing row (`rowid <= before.counts.messages`), while `b043-audit.ts:2697` excludes only `grants`, `revision_jobs`, and `sessions` from the byte-for-byte prefix hash (`if (table !== 'grants' && table !== 'revision_jobs' && table !== 'sessions' && count === before?.counts[table])`).

### `F-03` (Low–Medium) — `tests/b043-audit.ts` False-Positive on Legal Post-Baseline `assistant.switch`
- **Location**: `repo-r3-rev5/tests/b043-audit.ts:2697` and `tests/b043-audit.ts:164,190`
- **Observed Symptom**: In `verify-01-schema9-x11-y10.mjs` (`Y10-POST-BASELINE-REVIEW-THEN-SWITCH`), performing a legal `assistant.switch` after `before.json` on a task that already has an `assistants` row passes single-DB `audit(afterDb)` (exit `0`), but fails `audit(afterDb, before)` (even history-only!) with `audit_conflict`: `assistants history changed`. In addition, lines `164` and `190` in `reviews()` check `helper === row.currentHelper` and `epoch === row.currentEpoch` for added reviews unconditionally (unlike `revisions` at line `2948`, which guards with `before.taskEpochs?.[taskId] === curEpoch`).
- **Root Cause**: `service.ts:207` updates `(helper, epoch)` in place on `assistants`, which is not excluded at line `2697`, and `reviews()` does not account for post-review legal epoch increments within a baseline window.

---

## 4. Detailed Evidence: Grant Swap Matrix (X12), Y11, Y12/X18, Y13, Suite C

### 4.1 X12 G1 vs G2 Identical-Scope Grant Swap Matrix (Literal Replace + Model Rewrite)

Both G1 and G2 were issued with identical `(owner='a', helper='writer', task, permission='revise', epoch=0, requestKey, input, expiresAt)`. Confirm used **G2**. Cold-open HTTP/CLI/MCP replay: **G2** replayed original receipt (0 writes); **G1** rejected `409 conflict` across HTTP, CLI, and stdio MCP. Isolated copy swapped receipt's grant to **G1** (and for model rewrite, tested both receipt-only swap and full coherent 18-tuple `receipt + revision_jobs + agent_calls + agent_approvals` swap — confirming coherent DB swap passes single-DB audit).

| Matrix Row | Audit Mode & Witness Condition | Original DB (G2) CLI / API | Swapped Copy (G1) CLI / API | Provenance / Notes |
| --- | --- | --- | --- | --- |
| **Row 1** | Strict mode + client `grantIdHash(G2)` (pre-preview baseline) | **PASS** (`0` / ok) | **FAIL** (`1` / `audit_conflict`) | Exact match on literal & model rewrite |
| **Row 1b** | Strict mode + client `grantIdHash(G2)` (post-G2-preview baseline) | **PASS** (`0` / ok) | **FAIL** (`1` / `audit_conflict`) | Exact match on literal & model rewrite |
| **Row 2** | Strict mode + missing `grantIdHash` on delegate row | **FAIL** (`1` / `insufficient_evidence`) | **FAIL** (`1` / `insufficient_evidence`) | With extra `bodyHash` tamper -> `audit_conflict` (`1`) wins |
| **Row 3** | `--legacy-journal` without hash, pre-preview (G1 & G2 both eligible) | **FAIL** (`1` / `insufficient_evidence`) | **FAIL** (`1` / `insufficient_evidence`) | Remains `insufficient_evidence` **even after revoking G1 post-delivery** |
| **Row 4** | `--legacy-journal` without hash + sealed pending G2 preview baseline | **PASS** (`0` / ok) | **FAIL** (`1` / `audit_conflict`) | `legacyJournalProvenance[0].basis = 'baseline_preview_binding'` |
| **Row 5** | `--legacy-journal` without hash + complete pre-load manifest (only 1 grant eligible) | **PASS** (`0` / ok) | N/A (single grant) | `legacyJournalProvenance[0].basis = 'baseline_unique_grant'` (CLI, `audit()`, `reconcile()`) |
| **Malformed / Multi-row** | Empty, `null`, uppercase, 63-hex, 65-hex, non-hex, wrong-64-hex, wrong-bind, owner-with-hash, swapped pair, deleted row, duplicated row | Shuffled 3-row **PASS** (`0`) | ALL invalid cases **FAIL** (`1` / `audit_conflict`) | Strict & `--legacy-journal` both enforce `audit_conflict > insufficient_evidence` |

### 4.2 Sealed Suite C 8 Tamper Vectors (`MV-01..MV-08`) Detection Matrix

| Vector | Exact Offline Mutation | Independent Suite C Pure-DB Auditor (`exit` / `INV-*`) | `b043-audit` Single-DB (CLI & API) | `b043-audit` Baseline + Journal (CLI & API) | Verdict |
| --- | --- | --- | --- | --- | --- |
| **MV-01** | `reviews.outcome` `unverified→supported` only | `1` (`INV-08`) | `1` (`audit_conflict`) | `1` (`audit_conflict`) | **PASS** |
| **MV-02** | `reviews.outcome` + `reviews.answer` + `messages` reply coherently | `1` (`INV-08`) | `1` (`audit_conflict`) | `1` (`audit_conflict`) | **PASS** |
| **MV-02+** | Worst-case coherent tamper incl. `agent_calls.output_digest` + `citations` | `1` (`INV-08`) | `0` *(expected per X10: no semantic oracle)* | `1` (`audit_conflict`) | **PASS** |
| **MV-03a** | Clear `reviews.materials` to `'[]'` on `supported` review | `1` (`INV-08`, `INV-09`) | `1` (`audit_conflict`) | `1` (`audit_conflict`) | **PASS** |
| **MV-03b** | Drop `MAT-UNLAUNCH-AUDIO` from `conflict` review | `1` (`INV-08`) | `1` (`audit_conflict`) | `1` (`audit_conflict`) | **PASS** |
| **MV-04** | Replace `MAT-V-EAST` with `MAT-V-WEST-GATE` + recompute `receipts.request_digest` | `1` (`INV-08`, `INV-09`) | `1` (`audit_conflict`) | `1` (`audit_conflict`) | **PASS** |
| **MV-04+** | Worst-case `MAT-V-WEST-GATE` + recompute BOTH `receipts` & `agent_calls` digests | `1` (`INV-08`, `INV-09`) | `0` *(expected per X10: no semantic oracle)* | `1` (`audit_conflict`) | **PASS** |
| **MV-05** | Forge non-null `receipts.version` on pure review receipt | `1` (`INV-02`, `INV-04`) | `1` (`audit_conflict`) | `1` (`audit_conflict`) | **PASS** |
| **MV-06** | Insert FK-valid V4 version + file on pure-review task | `1` (`INV-05`) | `1` (`audit_conflict`) | `1` (`audit_conflict`) | **PASS** |
| **MV-07a** | Drift `draft_actions.version` V3→V2 in place (owner finalize) | `1` (`INV-05`) | **`0` (`FINDING F-01`)** | `1` (`audit_conflict`) | **FINDING F-01** (caught by Suite C & baseline+ledger & `b041-audit`, missed on `b043-audit` single-DB) |
| **MV-07b** | Insert unauthorized 2nd finalize row drifting V3→V2 | `1` (`INV-05`) | `0` *(valid solo finalize without baseline)* | `1` (`audit_conflict`) | **PASS** |
| **MV-08a-rem** | Reference moved-out note `MAT-REMOVED-MAP` + recompute all digests | `1` (`INV-08`, `INV-09`) | `1` (`audit_conflict`) | `1` (`audit_conflict`) | **PASS** |
| **MV-08a-exp** | Backdate delegated grant `expires < review.createdAt` | `1` (`INV-10`) | `1` (`audit_conflict`) | `1` (`audit_conflict`) | **PASS** |
| **MV-08b-owner** | Reference other-owner note `MAT-USER-BETA-MAP` | `1` (`INV-08`, `INV-09`) | `1` (`audit_conflict`) | `1` (`audit_conflict`) | **PASS** |
| **MV-08b-asst** | Reference assistant-authored note + self-approval grant (`owner=helper`) | `1` (`INV-08`, `INV-09`, `INV-10`) | `1` (`audit_conflict`) | `1` (`audit_conflict`) | **PASS** |

---

## 5. CLI vs Direct Programmatic API Parity Table

Every check in `verify-01` through `verify-05` ran BOTH the documented CLI command (`README.md`) and direct programmatic import with identical arguments, checking SHA-256 of the SQLite file and client journal before & after each invocation.

| Audit Tool | CLI Entrypoint | Direct API | Total Dual Checks | Verdict & Category Parity | Snapshot Deep-Equal on Pass | Pre/Post DB & Journal SHA-256 Unchanged |
| --- | --- | --- | ---: | --- | --- | --- |
| `tests/b043-audit.ts` | `node tests/b043-audit.ts <db> [before [journal]] [flags]` | `audit(db, before, opts)` + `reconcile(...)` + `classifyAuditError(err)` | 140+ | **100%** (0 divergences) | **100%** | **100%** (0 bytes modified) |
| `tests/b041-audit.ts` | `node tests/b041-audit.ts <db>` | `audit(db)` | 5 | **100%** | **100%** | **100%** |
| `tests/b042-audit.ts` | `node tests/b042-audit.ts <db> [before [journal]]` | `audit(db)` + `delta(...)` | 17 (CLI) / 3 (API) | **100%** | **100%** | **100%** |
| `tests/b03-audit.ts` | `node tests/b03-audit.ts <db> [journal]` | `audit(db, journal)` | 6 | **100%** | **100%** | **100%** |
| `independent-suite-c-auditor.mjs` | `node independent-suite-c-auditor.mjs <db> [opts]` | `auditSuiteC(db, opts)` | 16 | **100%** | **100%** | **100%** |

---

## 6. Single-DB vs Baseline vs Client-Witness Provability Matrix

| Fact / Tamper Class | Single-DB (`b043-audit <db>`) | Historical Baseline (`b043-audit <db> <before>`) | Client Witness (`success.jsonl` / `--legacy-deliveries` / `--legacy-witness`) | Notes |
| --- | --- | --- | --- | --- |
| Schema-9 table DDL, FK, WAL, digest self-consistency (`agent_*` field/missing/misbind, `citations` cardinality, `expires < createdAt`, `expires = null`, missing displacer `B`) | **Provable** (`audit_conflict`) | **Provable** (`audit_conflict`) | **Provable** (`audit_conflict`) | Self-contained DB invariants |
| Same-preview-ID deadline shift `+1 ms` (Y11a) | **Not provable** (`0`) | **Provable** (needs `ready` baseline -> `audit_conflict`) | **Provable** (if client logged `expiresAt`) | Any positive `expires > created` looks valid solo |
| Superseded (`-1`) flipped to ordinary explicit cancel (Y11) | **Not provable** (`0`) | **Provable** (needs superseded baseline -> `audit_conflict`) | N/A | Ordinary cancel with `expires > created` looks valid solo |
| Premature/fake `P1→P2` re-issue (`P2.expires <= P1.expires`) or pre-expiry displacer `B` (`B.created < P1.expires`) (Y12) | **Not provable** (`0`) | **Provable** (needs `P1` baseline -> `audit_conflict`) | **Provable** (P1/P2 signing witnesses) | Single DB only retains latest `preview_id`/`expires` |
| Cancel marker deleted or flipped to superseded (Item 4) | **Not provable** (delete) / partial | **Provable** (needs post-cancel baseline -> `audit_conflict`) | N/A | Requires observed cancel marker in baseline |
| Post-baseline `agent_calls` on logged-out session, or deletion/revival of `expires=0` tombstone (Y13a/b) | **Not provable** (`0`) | **Provable** (needs post-logout baseline observing `expires=0` -> `audit_conflict`) | **Provable** (client session witness) | Active→missing without observed `expires=0` (Y13c) is **inherently ambiguous** vs legacy physical DELETE |
| Identical-scope G1 vs G2 grant swap (literal replace or full 18-tuple coherent model rewrite) (X12) | **Not provable** (`0`) | **Provable ONLY if sealed pending G2 preview baseline exists** (`--legacy-journal` Row 4) | **Always provable** in strict mode via `grantIdHash` (Row 1) | Post-delivery revocation of G1 does NOT resolve pre-preview ambiguity (Row 3) |
| Coherent DB forgery of review answer/outcome (`MV-02+`, `MV-04+`, X10 coherent swap) | **Not provable** by `b043-audit` (by design per X10: zero semantic oracle) | **Not provable** without witness | **Provable** via `success.jsonl` (`answerHash`/`outputDigest`/`contextDigest`/`materialIds`) — AND provable on pure DB for Suite C corpus via external `INV-08` oracle | Strictly separates product audit (fact-only) from external semantic evaluation |
| Pre-upgrade schema 4/5 `builtin` / `model` in-selection replacement bytes (X05) | **Not provable** (`insufficient_evidence`, never self-proves!) | **Not provable** unless post-upgrade baseline covers | **Provable** via explicit pre-upgrade `--legacy-deliveries` (and `--legacy-witness` for null `revision_jobs.expected`) | Outside-selection tampering IS provable on single DB (`audit_conflict`) |
| Unauthorized whole-draft write mixed into pure-review window (`N12` Scope Separation, `MV-07b`) | **Not provable** (`0`, valid mixed DB) | **Provable** under `checkDelta: true` / CLI 2-arg (`audit_conflict`); default history-only API exits `0` | **Provable** via review-only `success.jsonl` (`audit_conflict`) | Prevents both false corruption alarms and mixed-write slip-through |
| In-place owner `draft_actions.version` drift (`MV-07a`) | **Currently NOT caught by `b043-audit`** (**Finding F-01**); **Provable** by `b041-audit` & Suite C pure-DB auditor | **Provable** (`audit_conflict`) | **Provable** (`audit_conflict`) | Easy single-DB fix in `b043-audit.ts:2777-2797` |

---

## 7. Cleanup, Hygiene & Artifacts Inventory

- **Residual Temp Sites / Tokens / SQLite / Processes**: `0` `$TMPDIR/bc-r3-rev5-*` dirs, `0` `*.token` files, `0` `*.sqlite*` files under evidence dir, `0` residual `r3-rev5` processes.
- **Secret Scan**: `0` hits for `Authorization: Bearer`, `BC_TOKEN=`, `sk-`, `ghp_`, `ANTHROPIC_API_KEY=` across `r3-rev5-evidence/`.
- **Immutability Checks**:
  - `repo-r3-rev5` vs `git archive bb0c52de` (excluding `node_modules` & `dist`): **exit `0`** (zero source diffs).
  - `b04-3-r3-blind-prep-macmini/manifest/SHA256SUMS.txt`: **`f21b26bb6747a17ac0a89b59e726519b4deb1ceaf8465f1f5dcb543d94c00255` (9/9 OK)**.
  - `../../../..`: untouched (`bb0c52de`, original status unchanged).
- **Deliverables**:
  - Report: `../../b04-3-bb0c52de-r3-macmini/r3-rev5-evidence/r3-rev5-report.md`
  - Machine Summary: `../../b04-3-bb0c52de-r3-macmini/r3-rev5-evidence/r3-rev5-summary.json`
  - Verification Scripts (`r3-rev5-evidence/scripts/`): `lib-harness.mjs`, `independent-suite-c-auditor.mjs`, `verify-01-schema9-x11-y10.mjs`, `verify-02-x12-grantswap-y08.mjs`, `verify-03-cancel-y11-y12-y13.mjs`, `verify-04-x10-scope-suitec.mjs`, `verify-05-x05-legacy-witness.mjs`
  - Raw Logs & JSON (`r3-rev5-evidence/logs/`): `verify-01..05.{log,json}`
