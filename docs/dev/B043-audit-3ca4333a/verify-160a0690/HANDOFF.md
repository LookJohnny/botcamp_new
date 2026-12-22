# B04.3 Independent Audit Incremental Handoff (`audit-inc-160a0690.patch`)

## 1. Scope, Configuration & Baseline Integrity

- **Task / Dispatch**: `task-redacted` / `ctx-redacted` (`orca_session_id:ref-redacted`).
- **Model & Effort Verifiability**: Earlier dispatch preambles in this persistent Orca worker session explicitly configured **`model=gemini-4-neon effort=xhigh`**; the latest dispatch preamble omitted the model line, and local Mac mini shell tooling provides no separate runtime model/effort introspection endpoint. Reported truthfully without guessing.
- **Exclusive Writable Directory**: `.evidence/B043-audit-3ca4333a/verify-160a0690/`.
- **Patch Baseline Tree**: Fourteenth tree `160a0690599a5ea553b73246bf4b36aef7412aaa` (112 files, parent `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`; contains landed Dispatch-5 audit `f13fd9e780d705fedb0564cd35332d22227114bbd817462b29622a5ce92a540a`).
- **Applicable Exact Trees (`git apply --check` = `0` on all 4)**:
  - 14th tree `160a0690599a5ea553b73246bf4b36aef7412aaa` (112 files)
  - 15th tree `00cbc8f1b5263a7a6518d901c96d7228bae0fd47` (115 files)
  - 16th tree `9a8a7278a9d6f45e18711897eee164c650307b3e` (115 files — primary isolated landing verification target)
  - 17th tree `8652e1f539de6fcba310c39f7a8b3c351b9940de` (115 files; audit 3 blobs identical to 14th/16th trees)
- **Modified Files (ONLY 3 audit files, zero `src/` or `packages/` imports verified `ZERO_PRODUCT_IMPORTS=0`)**:
  - `tests/b043-audit.ts`
  - `tests/b043-audit-semantics.ts`
  - `tests/b043-audit-semantics.test.ts`
  - Diff stat: `3 files changed, 1230 insertions(+), 59 deletions(-)`.

## 2. Deliverable Artifacts & SHA-256 Manifest

All hashes verified `OK` via `shasum -a 256 -c .evidence/B043-audit-3ca4333a/verify-160a0690/patch-files.sha256` (see `patch-files.sha256` & `patched-3files.sha256`):

| Artifact | SHA-256 |
| --- | --- |
| **New incremental patch** `verify-160a0690/audit-inc-160a0690.patch` | `fbf29931e86f87b89fe11aa319b4e0e15e3d995b06ca703a8d1a1b886bfb1d30` |
| Resulting `tests/b043-audit.ts` (post-apply) | `efe57a878cde0e7a1aef9436f81529d85b781b9fa9e9890d2acde84e7fa9ca0d` |
| Resulting `tests/b043-audit-semantics.ts` (post-apply) | `62f1a3fb874931358f4df2f07873ae18d5d861e1af97dd99376f10bded744c2d` |
| Resulting `tests/b043-audit-semantics.test.ts` (post-apply) | `474179c3e34db6131fbdec263aa8e32874e1b2e86299cd056af57027de02f29b` |
| Sealed prior #1 (`prior-expectations-160a0690.md`) | `e9ace2628729fbe87a52c8b13739e6f3d551cf2aadf4f13a59383e3e87efcf97` |
| Sealed prior #2 (`prior-witness-expectations.md`) | `7a297b846e55d0a0752cb542d2c7787ecd6d839b0f00691ef1d4f53162880f3e` |
| Sealed prior #3 (`prior-action-vs-fact-expectations.md`) | `599111e404f8ee967daab327ab31a0c614a2b1601371d6d19d88a09db5047caa` |
| Sealed prior #4 (`prior-infer-builtin-ext-expectations.md`) | `ebd7d8945c177af4001a58c391515377927a659d1340781c3569a6122bcaef4d` |
| Reproducible E2E harness `verify-160a0690/run-t16-e2e.mjs` | `10c9466628ec6cdc7e6588aaa484a7b606ad152eb32ba80a4962dc0386070df8` |
| Prior settled patches (`audit.patch`, `rev-1016010b`, `rev-d8e58dcf`, `rev-request-6`, `rev-span-look`) | All 5 preserved byte-for-byte untouched (verified `OK` in `patch-files.sha256`) |

## 3. Incremental Changes & Offline Witness CLI Usage

### 3.1 Legal `message.move` Chain Verification (`tests/b043-audit.ts`)
- Replaced the rigid `m.assigned=t.id` / `reply.assigned=t.id` join filter on `revisions` with full ordered hop-by-hop replay in `verifyMessageMoves()` over `receipts WHERE operation='move' ORDER BY rowid`, while keeping `m.task=t.id`, `reply.task=t.id`, `owner`, `author`, `text`, `created`, `version`, `grant`, and `reviews` (`m.assigned=t.id`, `reply.assigned=t.id`) constraints strictly intact.
- Validates for every move hop: target owner equals origin owner, `target !== fromTask`, `version IS NULL`, `request_digest === fingerprint(fromTask, messageId, toTask)`, `review`/`review_reply` messages forbidden from moving, owner or valid `permission='move'` grant (supporting B02 grants with or without an `approvals` row, and rejecting baseline-revoked grants on newly added moves), and final `messages.assigned` matching the exact replayed chain.

### 3.2 Explicit Read-Only Offline `--legacy-witness` & 3-Category Error Taxonomy (`tests/b043-audit.ts`, Lead ruling `msg-redacted`)
- **CLI usage** (operator must pass the trusted pre-v6 backup explicitly; zero directory auto-scanning; opened `{ readOnly: true }`; never modifies the witness file or creates WAL/SHM sidecars):
  ```sh
  # Single-snapshot audit with explicit schema-4/5 witness:
  node tests/b043-audit.ts <site.sqlite> --legacy-witness <trusted-schema4-or-5-backup.sqlite>

  # Baseline + receipt-journal reconcile with explicit schema-4/5 witness:
  node tests/b043-audit.ts <site.sqlite> <before.json> <success.jsonl> --legacy-witness <trusted-schema4-or-5-backup.sqlite>
  # (--legacy-witness=<path> is also accepted)
  ```
- **Redacted stderr & strict precedence**: `B04.3 audit failed at line <N> (<category>)` with exit code `1`, where:
  1. `audit_conflict` (highest priority): any current-DB contradiction, deterministic `builtin` body mismatch, baseline regression (e.g. non-null `expected` turned `NULL`), or same-call immutable fact disagreement between current DB and witness. Always overrides `witness_invalid` and `insufficient_evidence`.
  2. `witness_invalid`: missing/unreadable/non-file/corrupt witness, failed `integrity_check` or `foreign_key_check`, missing required legacy tables, wrong `site.id`, unsupported schema version, or inconsistent internal witness chain.
  3. `insufficient_evidence`: current DB has delivered `revision_jobs.expected IS NULL` without `--legacy-witness`, witness is a later-hop schema 6/7/8 DB that already has the `expected` column, or same-site schema 4/5 backup lacks a completed delivery for one or more `NULL`-expected calls.
- Witness verification compares only immutable facts (`call_id`, `job`, `revision`, `version`/`base`/`prev` body hashes, `files`, `receipt`, `reqMsg`/`repMsg` immutable fields excluding mutable `messages.assigned`, and `grant` immutable fields excluding mutable `grants.revoked`).

### 3.3 Deterministic Historical `builtin` Casual Rewrite Recomputation (`tests/b043-audit.ts`, Lead ruling `msg-redacted`)
- Independently implements the exact 7-rule historical `builtinColloquial(excerpt)` verified identical across `91782fd5`, `99253dd4`, `6229ca85`, and `4a2460d3`, run strictly on `excerpt` (NOT the full draft) and spliced at exact UTF-16 `[start, end)` offsets with surrogate-pair boundary checks.
- Checked inside BOTH `audit()` (before `--legacy-witness`, so body contradiction reports `audit_conflict` even without a witness) AND `readImmutableDeliveryChain()` on witnesses.
- `engine='model'` is never re-invoked or regenerated; unknown/mismatched `engine` values always fail `audit_conflict` and never downgrade to `model`.

### 3.4 Unidirectional `1 -> 3` First-Issue Session Extension (`tests/b043-audit.ts`, `msg-redacted` / `T16-05`)
- Validates `revision_previews.session_digest` has strictly 1 segment (`seg0`) or 3 segments (`seg0:seg1:seg2`, with 64-hex SHA-256 `seg1`/`seg2`, and `seg2 === sha(job.expected)` plus `job.expected` in `row.task` whenever a `revision_jobs` row exists).
- Records redacted `sessionBaseBinding` (`fingerprint('preview-session-base', actor, request_key, seg0)`) and `sessionSegments` (`1 | 3`) without leaking raw session material.
- In `verifyPreviewHistory()`, allows `1 -> 3` extension ONLY when baseline `prior` was an unissued single-segment placeholder (`unknown` or `generating`), `seg0` is strictly immutable (`next.sessionBaseBinding === prior.sessionBaseBinding`), and `next` is a valid post-issue state (`pending`, `superseded`, or `cancelled` with `post_preview`). Strictly rejects `seg0` hijack, wrong `seg2` head, malformed segment counts, read-only `unknown -> unknown` conversion, already-issued `pending (1->3)`, terminal `cancelled/superseded (1->3)`, `3->1` downgrade, `3->3` modification, and `pre_preview` cancel `1->3`.

### 3.5 Action-Question (`#17` / `ACT1` / `ACT2`) & Field External Inference (`INFER1–7`) Semantics (`tests/b043-audit-semantics.ts`, Lead ruling `msg-redacted`)
- Distinguishes action-targeted questions (`请复核这句话吗`, `麻烦核对一下这句话么？`, `请核实这句话吗？`, `要复核这句话吗？`, `请复核这句话？`, `请复核这句话，可以吗？`) from direct verification requests (`LOOK6`: `请复核这句话` / `请核实这句话`) and explicit fact/release questions (`请核实这句话属实吗`). Returns exact contract answer `未核实。没有明确询问原句是否属实。请说明要核对的事实或是否已上线。` (`reason: 'action_question'`) even when `notes` is empty, without perturbing wrong-subject (`uncertain`), expanded-scope (`uncertain`), or `LOOK6`.
- Rejects unquoted external launch-inference clauses (`表明`/`意味着`/`证明`/`代表`/`说明`/`显示`/`反映`/`可见`/`等于`/`即(?!将)`/... + `上线|发布`) and colon/dash clause splits (`:`/`：`/`—`/`–`/`--`) outside complete quoted field values in `isFieldRecordStatement()`, while preserving quoted literals (`状态字段写着「绿色表明服务已上线」`, `状态字段写着「绿色：已上线」`) and field-value negation records (`状态字段写着尚未上线`, `状态字段为并未上线`).

## 4. Pristine RED vs Patched GREEN Verification Evidence

### 4.1 Pristine RED Captured Before Fixes (on untouched `160a0690` / `f13fd9e7`)
- `logs/00-red-move-audit.log`: `RED_MOVE_AUDIT_EXIT=1` (both `messageId` and `replyId` legal moves rejected at line 855).
- `logs/00-red-action-vs-fact.json`: `ACTQ-1..6, 10` wrongly `supported`; `ACTQ-NO-NOTES` wrongly `no_notes`.
- `logs/00-red-infer.json`: `INF1`, `INF2`, `INF3-DASH`, `INF4-COLON` wrongly evaluated on `验证通过` axis (`ok=false`).
- `verify-9a8a7278/logs/01-e2e-t16.json` (Section 5 `pristineF13T16_05`): unpatched `f13fd9e7` on 16th tree `9a8a7278` exited `0` standalone and failed baseline with `exit 1` (`B04.3 audit failed at line 436`, matching `report-tree16.md` T16-05).

### 4.2 Patched GREEN on Clean Isolated Export of 16th Tree `9a8a7278a9d6f45e18711897eee164c650307b3e`

All runs executed on clean `git archive` exports in `/tmp`, patched with `audit-inc-160a0690.patch`; logs saved under `verify-160a0690/verify-9a8a7278/logs/`. Note: fault-injection negative tests assert audit exit `1` (`audit_conflict` / `witness_invalid` / `insufficient_evidence`) as expected rejection — a tampered DB is never reported green.

| Check / Command (in patched `9a8a7278` export) | Exit | Result & Denominator | Log |
| --- | --- | --- | --- |
| `git apply --check` on `160a0690`, `00cbc8f1`, `9a8a7278`, `8652e1f5` | `0` | 4/4 clean apply | — |
| `npx tsc --noEmit` | `0` | Zero type errors | `verify-9a8a7278/logs/02-tsc.log` |
| `node --test tests/b043-audit-semantics.test.ts` | `0` | **11/11 pass** (incl. move, witness, builtin, 1->3 ext, ACTQ, INF) | `verify-9a8a7278/logs/suite-b043-audit-semantics.test.ts.log` |
| `node --test tests/b043-evidence.test.ts` | `0` | **37/37 pass** (incl. #17 `请复核这句话吗 → unverified` on selection & whole) | `verify-9a8a7278/logs/suite-b043-evidence.test.ts.log` |
| `node --test tests/b043-subject.test.ts` | `0` | **3/3 channels pass** (HTTP/CLI/MCP: each 526 attempted, 420 replay+cold, `audit exit 0`, **`semantic deviations 0`** — all 8 `133-delta.log` diffs resolved!) | `verify-9a8a7278/logs/suite-b043-subject.test.ts.log` |
| `node --test tests/b043-intent.test.ts` | `0` | **15/15 pass** | `verify-9a8a7278/logs/suite-b043-intent.test.ts.log` |
| `node --test tests/b043-job-ledger.test.ts` | `0` | **4/4 pass** | `verify-9a8a7278/logs/suite-b043-job-ledger.test.ts.log` |
| `node --test tests/b043-recovery.test.ts` | `0` | **10/10 pass** | `verify-9a8a7278/logs/suite-b043-recovery.test.ts.log` |
| `node --test tests/b043-cancel.test.ts` | `0` | **38/38 pass** | `verify-9a8a7278/logs/suite-b043-cancel.test.ts.log` |
| `node --test tests/b043-extra.test.ts` | `0` | **13/13 pass** | `verify-9a8a7278/logs/suite-b043-extra.test.ts.log` |
| `GIT_DIR=... node tests/b043-confirm-upgrade.ts` | `0` | **3/3 pass** | `verify-9a8a7278/logs/suite-confirm-upgrade.log` |
| `GIT_DIR=... node tests/b043-recovery-upgrade.ts` | `0` | **47/47 pass** | `verify-9a8a7278/logs/suite-recovery-upgrade.log` |
| Joint probes (`move-audit`, `reply-probe`, `grant-client`, `grant-probe`, `binding-probe`, `marker-probe`) | `0` (6/6) | **16/16 pass** (2+4+3+2+3+2) inside patched T16 dir | `verify-9a8a7278/logs/probe-*.log` |
| `node verify-160a0690/run-t16-e2e.mjs` | `0` | **6/6 sections**: 8 upgrade routes (direct backfill + 6 multi-hop witnesses, 100% witness byte-immutable); mixed batch + 3-class precedence; 4 single-char + 4 whole-segment + 6 multi-hop builtin conflicts + 4 engine conflicts (all `1 audit_conflict`) + 2 clean + 2 model controls (`0`); native v8 & migrated v4 legal moves + unreceipted tamper; T16-05 pristine RED `1` -> patched GREEN `0` + C6 `0` + hijack/bad-head/bad-scope `1 audit_conflict`; 45 three-channel ACT/INFER calls (`auditExit 0`) + tamper (`1`) + T14->T16 historical replay verbatim & new strict audit rejecting pre-ruling row (`1 audit_conflict`) | `verify-9a8a7278/logs/01-e2e-t16.json` |

## 5. Two-Axis Self-Review & Provable Boundaries

- **Standards Axis**: Zero imports from `src/` or `packages/`; O(n) deterministic state-machine parsing preserved; all stderr lines redacted (`line` + category only, no tokens/keys/paths/body leaked); witness opened strictly read-only (`witnessBytesImmutable: true`, no WAL/SHM created); existing programmatic `AssertionError` contract preserved (`b043-extra.test.ts` passes `assert.throws(..., { code: 'ERR_ASSERTION' })`).
- **Spec Axis**: Verified against Lead rulings `msg-redacted`, `msg-redacted`, `msg-redacted` and all 14 handoffs; contradiction priority verified (`audit_conflict` > `witness_invalid` > `insufficient_evidence`), including witness-body conflict checked prior to `!wChain.selfValid`.
- **Explicit Single-Snapshot vs Baseline Provable Boundaries**:
  1. **Non-deterministic `model` deliveries**: Standalone audit without an external client journal, baseline, or witness verifies preserved body, exact prefix/suffix outside `[start, end)`, non-empty change, `request_digest`, receipts, job/revision consistency, and `expected`, and **cannot** independently recompute in-selection model text (never re-invokes models, never guesses, and missing required witness still fails `insufficient_evidence`).
  2. **Unidirectional `1 -> 3` first-issue session extension**: Before delivery (`revisions` absent), `revision_previews` does not store raw `(fileId, filename, start, end, excerpt)`, so `seg0` immutability and `seg2 === sha(job.expected)` are independently proven while `seg1` (`scopeDigest`) cannot be re-derived until raw selection inputs or a delivered `revisions` row exist. Across a multi-step baseline jumping directly `unknown (1-seg) -> superseded / post_preview cancelled (3-seg)` without an intermediate snapshot at `pending`, SQLite retains no separate flag distinguishing "first-issued then cancelled/superseded" from "directly cancelled/superseded with a 3-segment scope of the same `seg0` and `seg2`"; capturing a snapshot at `pending` proves the exact single-step transition.
  3. **Historical pre-ruling `#17` replay**: T14's pre-ruling stored `#17` answer replays verbatim on T16; independent audit intentionally does NOT relax new writes with an unconditional union of old and new answers, so historical pre-ruling rows fail strict current-contract audit (`audit_conflict`) as documented historical drift rather than passing new writes loosely.
  4. **Unverified / Out-of-Scope Items**: Full test execution on 17th tree `8652e1f5` (only `git apply --check = 0` verified, since review/migration/audit blobs are unchanged from 16th tree per `msg-redacted`), dual-screen browser UI, full repo test suite, QA sealed suite, 1,000-concurrency load testing, real external models, paid APIs, push/deployment.

## 6. Cleanup & Workspace Hygiene

- Removed own scratch directories (`verify-160a0690/work/`, unused `run-t14-t15-e2e.mjs`, and all `$TMPDIR/b043-*` temp dirs) via ordinary `rm` / `rm -r` (no forced cleanup).
- Zero lingering background processes; zero touches to main workspace `HEAD` (`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`), 42 staged files, governance docs, prior sealed patches/evidence, or other members' directories.
