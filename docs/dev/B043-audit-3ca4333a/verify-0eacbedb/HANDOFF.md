# B04.3 Eighteenth Tree (`0eacbedb`) As-Is Verification, Audit Rework Patch (`audit-inc-0eacbedb.patch`), and Nineteenth Tree (`9198d3dc`) Verification

## 1. Scope, Tree Parity & Configuration

- **Task / Dispatch**: `task-redacted` / `ctx-redacted` (`orca_session_id:ref-redacted`).
- **Model & Effort Verifiability**: Earlier dispatch preambles in this persistent Orca worker session explicitly configured **`model=gemini-4-neon effort=xhigh`**; the latest dispatch preamble omitted the model line, and local Mac mini shell provides no separate runtime model/effort introspection endpoint. Reported truthfully without guessing.
- **Exclusive Writable Directory**: `.evidence/B043-audit-3ca4333a/verify-0eacbedb/`.
- **Exact Tree Verification**:
  - **18th tree**: `0eacbedbc7ef30ae682165b937c00ebee226f6cc` (`115` files, sole parent `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`; diff vs 17th tree `8652e1f5`: ONLY `README.md` + the 3 audit files from `fbf29931`).
  - **Shipped 3-file parity inside pristine `0eacbedb`** (byte-for-byte match with `verify-160a0690/patched-3files.sha256`, zero `src/` or `packages/` imports):
    - `tests/b043-audit.ts`: `efe57a878cde0e7a1aef9436f81529d85b781b9fa9e9890d2acde84e7fa9ca0d`
    - `tests/b043-audit-semantics.ts`: `62f1a3fb874931358f4df2f07873ae18d5d861e1af97dd99376f10bded744c2d`
    - `tests/b043-audit-semantics.test.ts`: `474179c3e34db6131fbdec263aa8e32874e1b2e86299cd056af57027de02f29b`
  - **19th tree**: `9198d3dc452ac0183d64873d129e87f723930770` (sole parent `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`; diff vs 18th tree: ONLY `packages/contracts/edit.ts`, `packages/contracts/review.ts`, `tests/b043-intent.test.ts`, `tests/b043-subject.test.ts`; audit 3 blobs identical to `0eacbedb`).
- **Non-Forced Cleanup Policy**: Prior script `verify-160a0690/run-t16-e2e.mjs` (containing `{ force: true }`) was preserved untouched and NOT executed directly. All assertions were reused in standalone `verify-0eacbedb/run-t18-verify.mjs` using non-forced `rmSync(work, { recursive: true })` and shell `rm -r`.

## 2. Part A — Pristine 18th Tree (`0eacbedb`, Zero Patch Stacked) & Pristine RED Evidence

All prior expectations were sealed before inspection/execution (`prior-expectations-0eacbedb.md` `1c9be7a2`, `prior-rework-3bugs-0eacbedb.md` `e4689520`, `prior-rework-witness-0eacbedb.md` `501caffe`).

### 2.1 Pristine 18th Tree Passing Baselines (`pristine-logs/`)
- `npx tsc --noEmit`: exit `0` (`pristine-logs/02-tsc.log`).
- `tests/b043-audit-semantics.test.ts` (11/11), `tests/b043-evidence.test.ts` (37/37), `tests/b043-subject.test.ts` (3/3 channels HTTP/CLI/MCP, 526/420, 0 semantic deviations), `tests/b043-recovery-upgrade.ts` (50/50), `move-audit.mjs` (2/2): ALL exit `0`.
- `run-t18-verify.mjs` (`pristine-logs/01-e2e-t18-pristine.json`, exit `0`, 7/7 sections):
  - **Same-site different-call (`同站不同笔`)**: both `sameSitePartialOnlyFirstCall` (only call 1 backed up) and `sameSiteForkedDifferentCall` (forked schema-4 site with same `site.id` containing different delivery `k-same-site-other-call`) strictly return `exit 1 (insufficient_evidence)`.
  - **Item `#17` 4-group matrix (`msg-redacted`, BOTH `selection` and `whole`)**:
    - `oldOnly` (T14 `#17` old wrong reason): T18 replays verbatim (`replayed: true`), `messages`/`receipts`/`reviews` byte-for-byte unchanged (`materialsReceiptsMessagesUnchanged: true`), T18 audit rejects `exit 1 (audit_conflict)` at line 134 (`assert.equal(row.answer, answer)`), and isolated clone changing ONLY `reviews.answer` passes `0` (confirming ONLY the pre-ruling reason caused rejection).
    - `newOnly` (T18 `#17` new wording): replays verbatim, DB hashes unchanged, audit exits `0`.
    - `oldPlusNewMixed` (T14 `#17` + T18 replay + T18 new `#17`): both replay & new write succeed; T18 audit exits `1 (audit_conflict)` at line 134 (`dbGreen: false` — never reported green).
    - `legalOldControl` (T14 legal fact + `LOOK6` + wrong-subject, 3 cases each on `selection` and `whole`): all replay verbatim, DB hashes unchanged, T18 audit exits `0`.
  - **Verbatim README CLI commands** (Section 7): all 4 commands in `0eacbedb:README.md` (`before.json`, `before.json + success.jsonl`, `--legacy-witness`, and `before.json + success.jsonl + --legacy-witness`) execute verbatim with exit `0`, `witnessFileBytesImmutable: true`, zero `-wal`/`-shm` sidecars.

### 2.2 Pristine 18th Tree RED Reproductions (`red-logs/`)
1. `red-logs/01-red-pending-compare.log` (`RED_PENDING_COMPARE_EXIT=1`): on pristine `0eacbedb`, `--legacy-witness ""` wrongly exited `0`, and mutating V4 direct replacement from `计划支持离线使用` to `打算支持离线使用` after sealing `pending` preview in `base.json` wrongly exited `0`.
2. `red-logs/02-red-witness-m18.log` (`RED_WITNESS_M18_EXIT=1`): on both real schema 4 & 5, 5/18 cases failed (`empty` returned `insufficient_evidence` instead of `witness_invalid`; `missing-progress` & `assigned-without-receipt` wrongly exited `0`; `extra-client-with-no-witness` returned `insufficient_evidence` & `extra-client-with-broken-witness` returned `witness_invalid` instead of `audit_conflict`).
3. `red-logs/03-red-legacy-baseline.json` (`RED_LEGACY_BASE_EXIT=1`): real `7cca` single-segment `unknown` -> T18 first-issue failed `exit 1 (audit_conflict)` against tree 9 (`67b32f69`), tree 12 (`fc298eb7`), and tree 14 (`160a0690`) baselines that had `sessionBinding` without `sessionSegments`/`sessionBaseBinding`.

## 3. Part B — Rework Patch (`audit-inc-0eacbedb.patch`) & Deliverables

- **Patch File**: `.evidence/B043-audit-3ca4333a/verify-0eacbedb/audit-inc-0eacbedb.patch`
- **Patch SHA-256**: `556ddb44ee06adec7d4106fd826d30b750b29b9aedf64561451ab2415a00a24e`
- **Baseline & Applicable Trees**: Relative to 18th tree `0eacbedbc7ef30ae682165b937c00ebee226f6cc`; clean `git apply --check = 0` on BOTH 18th tree `0eacbedb` and 19th tree `9198d3dc`.
- **Modified Files (ONLY 2 files, zero `src/` or `packages/` imports `ZERO_PRODUCT_IMPORTS=0`)**: `tests/b043-audit.ts`, `tests/b043-audit-semantics.test.ts` (`408 insertions(+), 32 deletions(-)`).
- **Resulting 3-File SHA-256 (`patched-3files.sha256`)**:
  - `tests/b043-audit.ts`: `8668663458c58d3327634a9753cb9755e61d8fc72611664ce7855846743be60e`
  - `tests/b043-audit-semantics.ts`: `62f1a3fb874931358f4df2f07873ae18d5d861e1af97dd99376f10bded744c2d` (unchanged)
  - `tests/b043-audit-semantics.test.ts`: `52f393933a6d3b1f16a84f42342db05941ad6e12972a94b284558d6cea5923e3`

### Summary of Fixes in `tests/b043-audit.ts`
1. **Sealed Pending Preview -> Delivered Revision `valueHash` & `mode`/`engine` Check**: Stores `engine` and `valueHash = fingerprint(engine, replacementSlice)` on `EditGrantRecord` (without altering `edits[]` client journal schema!), and enforces in `verifyPreviewHistory().checkDelivered()` that delivered `taskId`, `inputHash`, `grantIdHash`, `mode`/`engine` compatibility, and sealed `pending` `valueHash` all match (for direct `replace`, `model`, and `builtin`, including UTF-16 & repeated excerpts).
2. **Explicit Empty `--legacy-witness ""` & `--legacy-witness=` -> `witness_invalid` With Contradiction Priority**: `parseCliArgs()` preserves empty strings instead of dropping falsy values, and defers invalid witness option failure into `verifyLegacyWitness()` AFTER all current-DB, baseline, `delta`, and `reconcile(journal)` checks run.
3. **Legacy Baseline (`sessionBinding`-Only) Valid `1 -> 3` First-Issue Extension**: Computes `sessionBaseBinding` under the original `'preview-session'` domain over `sessionSegs[0]`. Comparing `next.sessionBaseBinding === prior.sessionBinding` (with `prior.sessionSegments === undefined || prior.sessionSegments === 1`) mathematically proves BOTH that `prior` was genuinely single-segment AND that segment 0 is unchanged — accepting valid `1 -> 3` first-issue against trees 9/12/13/14/18 baselines while still rejecting every `seg0` hijack, already-3-segment rebinding, read-only conversion, and non-unissued `1 -> 3`.
4. **Witness Internal Progress & Independent Move-Chain Validation**: `readImmutableDeliveryChain()` verifies `progress(owner, task, version, updated=reqMsg.created)` for every witnessed delivery; `verifyLegacyWitness()` additionally checks witness task-head `progress` consistency and runs `verifyMessageMoves(wdb, ...)` independently on `wdb` without requiring `wdb.messages.assigned === currentDb.messages.assigned`.
5. **Journal / Delta Contradiction Priority Over Missing or Bad Witness**: Runs `reconcile(before, baseSnapshot, options.journal)` / `delta(...)` inside `audit()` BEFORE `verifyLegacyWitness()`, ensuring any client journal mismatch (extra receipt, missing delivery row, altered `bodyHash`) always reports `audit_conflict` even when the witness is omitted, foreign, corrupt, or empty.

## 4. Patched GREEN Verification Results

### 4.1 On Clean Patched Export of 18th Tree `0eacbedb` (`patched-logs/`)
| Check | Exit | Denominator / Key Observation | Log |
| --- | --- | --- | --- |
| `pending-compare.mjs` | `0` | 1/1 pass: `--legacy-witness ""` -> `1 (witness_invalid)`, `--legacy-witness=` -> `1 (witness_invalid)`, V4 direct tamper -> `1 (audit_conflict)` | `patched-logs/01-green-pending-compare.log` |
| `witness-m18.mjs` | `0` | **36/36 pass** (18/18 on schema 4 + 18/18 on schema 5; witness & site bytes immutable, zero sidecars) | `patched-logs/02-green-witness-m18.log` |
| `run-legacy-baseline-probe.mjs` | `0` | Trees 9/12/14/18 valid first-issue `0`; 4/4 `seg0` hijacks & T14 3-seg scope rebind `1 (audit_conflict)` | `patched-logs/03-green-legacy-baseline.json` |
| `run-journal-priority-probe.mjs` | `0` | **30/30 pass** (`failures: 0`): all 8/8 `wrongBodyHash`/`missingSuccess` x `foreignWitness`/`noWitness` -> `1 (audit_conflict)`, 12/12 modern NULL controls -> `1 (audit_conflict)`, clean valid `0`, clean foreign `1 (witness_invalid)`, clean missing `1 (insufficient_evidence)` | `patched-logs/04-green-journal-priority.json` |
| `run-t18-verify.mjs` | `0` | 7/7 sections pass (8 upgrade routes, same-site different-call, builtin matrix, moves, T16-05/C6, 3-channel + #17 4-group matrix, 4 verbatim README commands) | `patched-logs/05-green-e2e-t18.json` |
| 6 original joint probes (`move-audit`, `reply-probe`, `grant-client`, `grant-probe`, `binding-probe`, `marker-probe`) | `0` (6/6) | 16/16 pass | `patched-logs/probe-*.log` |

### 4.2 On Clean Patched Export of 19th Tree `9198d3dc` (`verify-9198d3dc/logs/`)
| Check | Exit | Denominator / Key Observation | Log |
| --- | --- | --- | --- |
| `git apply --check` & `npx tsc --noEmit` | `0` | Clean apply + zero type errors | `verify-9198d3dc/logs/01-tsc.log` |
| `tests/b043-audit-semantics.test.ts` | `0` | **13/13 pass** (incl. new Tests 12 & 13 + legacy baseline cases in Test 11) | `verify-9198d3dc/logs/suite-b043-audit-semantics.test.ts.log` |
| `tests/b043-subject.test.ts` | `0` | **3/3 channels pass** (HTTP/CLI/MCP: **562 attempted, 444 replay+cold**, `audit exit 0`, **`semantic deviations 0`** across all 18 new 19th-tree cases `ACT9–16`, `INFER9–11`, `MIXOPT1–7`!) | `verify-9198d3dc/logs/suite-b043-subject.test.ts.log` |
| `tests/b043-intent.test.ts` | `0` | **18/18 pass** (incl. 19th-tree additions) | `verify-9198d3dc/logs/suite-b043-intent.test.ts.log` |
| `tests/b043-evidence.test.ts` | `0` | **37/37 pass** | `verify-9198d3dc/logs/suite-b043-evidence.test.ts.log` |
| `job-ledger` (4/4), `recovery` (10/10), `cancel` (38/38), `extra` (13/13), `confirm-upgrade` (3/3), `recovery-upgrade` (50/50) | `0` (6/6) | **118/118 pass** | `verify-9198d3dc/logs/suite-*.log` |
| `pending-compare.mjs` (1/1) & `witness-m18.mjs` (36/36) | `0` (2/2) | 37/37 pass | `verify-9198d3dc/logs/probe-*.log` |

## 5. Provable Boundaries, Unverified Scope & Cleanup

- **Explicit Non-Independently-Provable Boundaries**:
  1. **No-baseline standalone audit**: Without a sealed `before.json` (`pending` `valueHash`) or independent client journal (`bodyHash`), standalone `audit()` verifies outer prefix/suffix, UTF-16 boundaries, non-empty change, `request_digest`, receipts, and deterministic `builtin` rules, and CANNOT independently recompute non-deterministic `model` in-selection output or re-parse arbitrary direct `replace` instructions without self-referencing the delivered body (never re-invokes models).
  2. **Pre-delivery `1 -> 3` extension**: Before delivery (`revisions` absent), `seg0` immutability and `seg2 === sha(job.expected)` are proven while `seg1` (`scopeDigest`) cannot be re-derived from `revision_previews` alone; across a multi-step baseline jumping directly `unknown (1-seg) -> superseded / post_preview cancelled (3-seg)` without a `pending` snapshot, SQLite retains no separate flag distinguishing first-issue-then-cancel from direct cancel with an injected 3-segment scope of the same `seg0` and `seg2`.
  3. **Historical pre-ruling `#17` replay**: Replays verbatim without altering materials/receipts/messages, while strict current-contract audit intentionally rejects pre-ruling miswritten reason (`audit_conflict`) rather than relaxing new writes with an unconditional union.
- **Unverified / Out-of-Scope**: Dual-screen Chrome UI, full `pnpm test`, QA sealed suite, 1,000-concurrency load test, real external models/backups/deployment, and other member's own `algorithm`/`witness` scripts.
- **Reproducible Entrypoints** (all non-forced `rm -r` / `rmSync(..., { recursive: true })`): `verify-0eacbedb/run-t18-verify.mjs`, `verify-0eacbedb/run-legacy-baseline-probe.mjs`, `verify-0eacbedb/run-journal-priority-probe.mjs`, plus `pending-compare.mjs` and `witness-m18.mjs`.
- **Cleanup & Hygiene**: Removed `verify-0eacbedb/work/` and all `$TMPDIR/b043-*` temp dirs with ordinary `rm -r` (zero forced cleanup); `patch-files.sha256` and all prior manifests in `verify-160a0690/patch-files.sha256` verified `OK`; main repo `HEAD` (`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`) and 42 staged files completely untouched.
