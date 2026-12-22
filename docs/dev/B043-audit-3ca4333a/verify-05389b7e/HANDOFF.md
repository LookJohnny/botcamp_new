# B04.3 Twenty-Second Tree (`05389b7e`) Shipped Audit Landing Verification Report

## 1. Exact Tree, Configuration & Artifact Parity (Verify-Only, Zero Patches Stacked)

- **Task / Dispatch**: `task-redacted` / `ctx-redacted` (`orca_session_id:ref-redacted`).
- **Model & Effort Verifiability**: Earlier dispatch preambles in this persistent Orca worker session explicitly configured **`model=gemini-4-neon effort=xhigh`**; this dispatch preamble omitted the model line, and local Mac mini shell provides no separate runtime model/effort introspection endpoint. Reported truthfully without guessing.
- **Exclusive Writable Directory**: `.evidence/B043-audit-3ca4333a/verify-05389b7e/`.
- **Exact Tree Verified**: `05389b7e629da7e92b81b8ecdc2584591c355d36` (`git cat-file -t` = `tree`, `115` files, parent `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`). Verified strictly on a clean `git archive` export with **zero patches stacked**.
- **Exact 3-File SHA-256 Parity Inside `05389b7e`** (byte-for-byte identical to `verify-0eacbedb/patched-3files.sha256` from `556ddb44`, zero `src/` or `packages/` imports verified `ZERO_PRODUCT_IMPORTS=0`):
  - `tests/b043-audit.ts`: `8668663458c58d3327634a9753cb9755e61d8fc72611664ce7855846743be60e`
  - `tests/b043-audit-semantics.ts`: `62f1a3fb874931358f4df2f07873ae18d5d861e1af97dd99376f10bded744c2d`
  - `tests/b043-audit-semantics.test.ts`: `52f393933a6d3b1f16a84f42342db05941ad6e12972a94b284558d6cea5923e3`
- **Sealed Prior Expectations**: `verify-05389b7e/prior-expectations-05389b7e.md` (`SHA-256: 550b5ccf312f50df07da9992d22dd01e825f154b31e856161cfba3ee9cae0155`, sealed `2026-12-22T04:54:55Z` before execution).

## 2. Focused Audit Regression Results on Unpatched `05389b7e`

All runs executed on clean `git archive` exports in `$TMPDIR/b043-v22-*` (cleaned via ordinary `rm -r`, no forced cleanup). Note: fault-injection negative tests assert exit `1` (`audit_conflict` / `witness_invalid` / `insufficient_evidence`) as expected rejection — tampered DBs are never reported green.

| Check / Command (in unpatched `05389b7e` export) | Exit | Denominator & Key Observations | Log |
| --- | --- | --- | --- |
| `npx tsc --noEmit` | `0` | Zero type errors | `logs/01-tsc.log` |
| `node --test tests/b043-audit-semantics.test.ts` | `0` | **13/13 pass** (semantics, schema 7/8 ledgers, 8,000-char perf, preview/job states, baseline reconcile, delegated grants & cross-op exclusion, STRICT recovery, cancel sentinels, move chain, witness & deterministic builtin recomputation, 1->3 first-issue & legacy baselines, Test 12 pending->delivery `valueHash`, Test 13 empty witness / witness progress & move integrity / ledger contradiction priority) | `logs/02-audit-semantics.log` |
| `node --test .evidence/B043-joint-f4e0c81e/pending-compare.mjs` | `0` | **1/1 pass**: clean control `0`; `--legacy-witness ""` -> `1 (witness_invalid)` line 539; `--legacy-witness=` -> `1 (witness_invalid)` line 539; V4 direct in-selection tamper (`计划支持离线使用` -> `打算支持离线使用`) -> `1 (audit_conflict)` line 982 | `logs/03-pending-compare.log` |
| `GIT_DIR=... node --test .evidence/B043-joint-f4e0c81e/witness-m18.mjs` | `0` | **36/36 pass** (18/18 real schema 4 + 18/18 real schema 5): legal post-upgrade move `0`; omitted/pre-delivery/partial/later-hop `1 (insufficient_evidence)`; wrong-site/corrupt/empty/missing-progress/assigned-without-receipt `1 (witness_invalid)`; witness-conflict+missing, extra journal receipt (valid/missing/broken witness), and current DB tamper (missing/broken/valid witness) all `1 (audit_conflict)`; witness & site bytes unchanged, zero `-wal`/`-shm` sidecars | `logs/04-witness-m18.log` |
| `verify-0eacbedb/run-legacy-baseline-probe.mjs` (`T18_DIR=<t22>`) | `0` | Real `7cca` single-segment `unknown` -> `05389b7e` first-issue passes `0` standalone and against trees 9 (`67b32f69`), 12 (`fc298eb7`), 14 (`160a0690`), and 22 (`05389b7e`) baselines; all 4/4 `seg0` hijacks and T14 already-3-segment scope rebinding exit `1 (audit_conflict)` line 966 | `logs/05-legacy-baseline.json` |
| `verify-0eacbedb/run-journal-priority-probe.mjs` (`TARGET_DIR=<t22>`) | `0` | **30/30 pass** (`failures: 0`, 15 on `v4->6->8` + 15 on `v5->7->8`): all 8/8 `wrongBodyHash`/`missingSuccess` x `foreignWitness`/`noWitness` -> `1 (audit_conflict)`; all 12/12 modern `expected=NULL` controls -> `1 (audit_conflict)`; clean valid `0`, clean foreign `1 (witness_invalid)`, clean omitted `1 (insufficient_evidence)` | `logs/06-journal-priority.json` |

## 3. Single-Snapshot vs Baseline Boundaries, Unverified Scope & Hygiene

- **Provable Boundaries**:
  - Without a sealed `before.json` (`pending` `valueHash`) or independent client journal (`bodyHash`), standalone `audit()` verifies outer prefix/suffix, UTF-16 ranges, non-empty change, `request_digest`, receipts, and deterministic historical `builtin` rules, and cannot independently recompute non-deterministic `model` in-selection output or re-parse arbitrary direct `replace` instructions without self-referencing the delivered body (never re-invokes models).
  - Pre-delivery `1 -> 3` extension proves `seg0` immutability and `seg2 === sha(job.expected)`, while `seg1` (`scopeDigest`) cannot be re-derived from `revision_previews` alone until raw selection inputs or delivery exist.
  - Read-only witness verification never mutates the witness file or creates WAL/SHM sidecars (`witness-m18.mjs` byte & sidecar assertions verified on both schema 4 & 5).
- **Unverified / Out-of-Scope**: Full main-integration test suite, old-DB full multi-hop matrix (already verified on 18th/19th trees and excluded by dispatch scope), dual-screen browser UI, QA sealed suite, 1,000-concurrency load testing, real external models/backups/deployment.
- **Cleanup & Hygiene**: All `$TMPDIR/b043-v22-*` temporary directories cleaned via ordinary `rm -r` (`NO_TEMP_LEFTOVERS=0`); all hashes in `verify-05389b7e/verify-files.sha256` and prior `verify-0eacbedb/patch-files.sha256` verified `OK`; main repository `HEAD` (`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`) and 42 staged files completely untouched.
