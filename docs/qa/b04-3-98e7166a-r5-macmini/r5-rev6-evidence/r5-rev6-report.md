# B04.3 R5 Independent Reviewer #6 (`r5-rev6-ledger-audit`) — Zero-App-Import Read-Only Schema-9 Loadtest Ledger Audit Report

- **Reviewer Role**: `r5-rev6-ledger-audit` (Independent Read-Only Ledger Auditor)
- **Model / Effort**: `gemini-4-neon` / `xhigh`
- **Frozen Commit / Tree**: `98e7166a190db83f119c0b7f0bfc030d76882893` / `4e427e5c3beb69a765ab4fac8a7d4884449893ff`
- **Runtime Toolchain**: Node `v24.23.0` (`node:sqlite` `DatabaseSync({ readOnly: true })`) + `sqlite3` `3.51.0` (`-readonly`)
- **Audit Mode**: 100% Standalone Zero-App-Import Read-Only Reconciliation + External Strict-Mode `tests/b043-audit.ts` CLI Verification
- **Deliverables**:
  - Script: `../../b04-3-98e7166a-r5-macmini/r5-rev6-evidence/scripts/r5-independent-ledger-reconcile.ts`
  - Machine Summary: `../../b04-3-98e7166a-r5-macmini/r5-rev6-evidence/r5-rev6-summary.json`
  - Report: `../../b04-3-98e7166a-r5-macmini/r5-rev6-evidence/r5-rev6-report.md`
- **Overall Verdict**: **PASS** (`0` errors, `0` missing/extra/mismatched records, `0` orphans, `0` version/final drift, `0` historical tampering, `0` stray sentinels, strict CLI exit `0`, 100% byte-identical pre/post site hashes)

> **Explicit Verification Boundary Statement**:
> - **Deterministic Persistence, Cryptography, Authorization, Conservation & C-Stub Protocol Boundary**: **VERIFIED PASS** across all `61,419` reviews (`260` baseline + `61,159` new), `11` explicit edits, `8` newly revoked grants, `5,127` preview rows, `971` versions/files, `320` finals, and all `22` schema-9 tables.
> - **Real LLM Semantic Quality (`INV-08`)**: **UNTESTED** on this loadtest DB — `qa-b043-r5-loadtest` ran against the compiled no-network native C stub (`qa-claude-stub`) at the `src/native.ts` `execFile` boundary, and the product intentionally delegates semantic judgment to the native Agent CLI with zero local semantic classifier.
> - **Suite C Library Matrix (`INV-13`)**: Verified for **`DB-CLASS-C` (fresh schema-9 clean post-load database, `agent_history=0`)**; `DB-CLASS-A` (legacy pre-upgrade cold-cut) and `DB-CLASS-B` (8× offline fault-injected copies `MV-01..MV-08`) are separate offline verification classes.

---

## 1. Pre & Post Site File Hash Lock (`site-qa-b043-r5-loadtest/`)

All SQLite opens used strictly read-only handles (`Node DatabaseSync(..., { readOnly: true })`, `sqlite3 -readonly`, and strict read-only `tests/b043-audit.ts`). Every file in `../../b04-3-98e7166a-r5-macmini/site-qa-b043-r5-loadtest/` remained **100% byte-identical** before and after the full audit, with **`0` `*.token` files** present.

| File | Bytes | Pre-Audit SHA-256 | Post-Audit SHA-256 | Equal |
| --- | ---: | --- | --- | :---: |
| `site.id` | `36` | `816d959e3845734467af9e3d0f7db2d848f269c1f4d2b035647f5ec821c653f3` | `816d959e3845734467af9e3d0f7db2d848f269c1f4d2b035647f5ec821c653f3` | YES |
| `site.sqlite` | `176,930,816` | `0d9e174621fced3fc1ccdbe6a3ce3727d33de2e1fae58b22aa1f2cf0ce71acc6` | `0d9e174621fced3fc1ccdbe6a3ce3727d33de2e1fae58b22aa1f2cf0ce71acc6` | YES |
| `site.sqlite-shm` | `32,768` | `fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb` | `fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb` | YES |
| `site.sqlite-wal` | `0` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | YES |
| `*.token` files | `0` | none | none | YES |

**Zero-App-Import Verification**: `r5-independent-ledger-reconcile.ts` imports exclusively Node built-ins (`node:child_process`, `node:crypto`, `node:fs`, `node:path`, `node:readline`, `node:sqlite`) — `0` imports from `repo-qa-loadtest/src/`, `packages/`, or `tests/`.

---

## 2. Dual Read-Only WAL & Schema-9 Integrity Verification

| Check | Node 24 `DatabaseSync({ readOnly: true })` | `sqlite3 -readonly` | Verdict |
| --- | --- | --- | :---: |
| `PRAGMA journal_mode` | `wal` | `wal` | PASS |
| `PRAGMA user_version` | `9` | `9` | PASS |
| `PRAGMA integrity_check` | `ok` | `ok` | PASS |
| `PRAGMA foreign_key_check` | `[]` (`0` errors) | empty (`0` errors) | PASS |
| Table Count | `22` (exact match) | `22` (exact match) | PASS |
| 5 Schema-9 Agent Tables `STRICT` | `agent_approvals`, `agent_calls`, `agent_consent`, `agent_grants`, `agent_history` — all `5/5 STRICT` | verified | PASS |
| Loadtest Report 4-Point WAL Snapshots | `after_pnpm_site_init`, `pre_load_after_start_and_seed`, `post_load_before_cold_reopen`, `after_cold_reopen_and_stop` — all `wal` + `ok` + `fk=0` | `exitCode=0` on all 4 | PASS |

Exact 22 tables present:
- **16 Core Tables**: `approvals`, `assistants`, `draft_actions`, `files`, `grants`, `identities`, `messages`, `progress`, `receipts`, `reviews`, `revision_jobs`, `revisions`, `sessions`, `site`, `tasks`, `versions`
- **1 Schema-8 Preview Table**: `revision_previews`
- **5 Schema-9 `STRICT` Agent Tables**: `agent_approvals`, `agent_calls`, `agent_consent`, `agent_grants`, `agent_history`

---

## 3. Full Streaming Review Reconciliation & Cryptographic Re-Derivation (`61,419` Rows)

All lines of `client-unique-ledger.jsonl` (`61,159`), `client-edits-ledger.jsonl` (`11`), and `b043-success.jsonl` (`61,178` = `61,159` reviews + `11` edits + `8` revoked grants) were streamed and reconciled 1-to-1 against SQLite `reviews`, `receipts`, `messages`, `versions`, `files`, `agent_calls`, `agent_grants`, `agent_consent`, `grants`, and `approvals`:

| Audit Metric | Result | Target | Verdict |
| --- | ---: | ---: | :---: |
| `client-unique-ledger.jsonl` rows streamed | `61,159` | `61,159` | PASS |
| `b043-success.jsonl` review / edit / revoked / unknown rows | `61,159` / `11` / `8` / `0` | exact | PASS |
| Duplicate `reviewId` / `receiptId` / `messageId` / `replyId` / `(actor, keyHash)` | `0` / `0` / `0` / `0` / `0` | `0` | PASS |
| `b043-success.jsonl` vs `client-unique-ledger.jsonl` review mismatches | `0` | `0` | PASS |
| Baseline seeded reviews (`b043-audit-before.json`) matched / drifted | `260` / `0` | `260` / `0` | PASS |
| DB total reviews (`260` baseline + `61,159` new) | `61,419` | `61,419` | PASS |
| `missingReviews` / `extraReviewsInDb` / `reviewFieldMismatches` | `0` / `0` / `0` | `0` | PASS |
| Recomputed `inputHash` mismatches (`sha256(['review', ...])`) | `0` | `0` | PASS |
| Recomputed `keyHash` mismatches (`sha256(request_key)`) | `0` | `0` | PASS |
| Recomputed `answerHash` mismatches (`sha256(answer)`) | `0` | `0` | PASS |
| Recomputed `authorityHash` mismatches (`sha256(authority)`) | `0` | `0` | PASS |
| Recomputed `sourceHashes` / note receipt digest mismatches (`1,920` notes) | `0` / `0` | `0` | PASS |
| Recomputed `contextDigest` mismatches (`{operation:'review', excerpt, focus, question, materials}`) | `0` | `0` | PASS |
| Recomputed `outputDigest` mismatches (`{outcome, answer, citations}`) | `0` | `0` | PASS |
| Valid deduped `citations` & empty/non-unverified guard violations | `0` | `0` | PASS |
| UTF-16 anchor / surrogate-pair / `whole` `bodyDigest` violations | `0` | `0` | PASS |
| Material ownership / task / timestamp / dedup violations | `0` | `0` | PASS |
| Message/reply/receipt atomicity violations (`请复核 V3。` / `V3 复核记录可查看，原稿未改动。`) | `0` | `0` | PASS |
| Review receipts with non-null `version` | `0` | `0` | PASS |
| Reviews not pinned to `V3` (including on edited tasks) | `0` | `0` | PASS |
| `agent_calls` 1-to-1 binding violations / unmatched `agent_calls` | `0` / `0` | `0` | PASS |
| Baseline `agent_calls` (`260` rows) immutability mismatches | `0` | `0` | PASS |
| Delegated reviews (`126` total: `120` `c50` HTTP + `3` `c500` CLI + `3` `c1000` CLI) `agent_grants` + `grants`/`approvals` violations | `0` | `0` | PASS |
| Post-baseline reuse of baseline-revoked grants | `0` | `0` | PASS |
| C-stub deterministic contract deviations (`materials=[] => unverified/[]`; `materials.length>=1 => supported/[0]`) | `0` | `0` | PASS |

Outcome totals across all `61,419` DB reviews: `supported = 41,034` (`260` baseline + `40,774` new), `unverified = 20,385` (`0` baseline + `20,385` new), `contradicted = 0`, `conflict = 0`.

---

## 4. Stage / Channel / Outcome / Peak 10s Slice Cross-Check vs `qa-b043-r5-loadtest-report.json`

`warmup` (`1,833` reviews) is cleanly isolated from formal stages `c50`/`c200`/`c500`/`c1000`, with **`0` deviations** across every stage, channel, outcome, and peak time slice:

| Bucket / Stage | Channels | Supported | Unverified | Ledger Total | Report Total | Deviation |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `warmup` (isolated) | `http` | `1,222` | `611` | `1,833` | *(isolated from stages)* | `0` |
| `c50` (formal pool) | `http` (`8,858`) + `http-delegated` (`120`) | `5,985` | `2,993` | `8,978` | `8,978` | `0` |
| `c200` (formal pool) | `http` | `5,913` | `2,956` | `8,869` | `8,869` | `0` |
| `c500` (formal pool) | `http` | `5,775` | `2,887` | `8,662` | `8,662` | `0` |
| `c1000` (formal pool) | `http` | `21,869` | `10,935` | `32,804` | `32,804` | `0` |
| `cross-channel` (`c500` + `c1000`) | `cli` (`2`) + `cli-delegated` (`6`) | `6` | `2` | `8` | `8` | `0` |
| `burst` | `dual-proc` | `4` | `0` | `4` | `4` | `0` |
| `post-load` | `http` | `0` | `1` | `1` | `1` | `0` |
| **Total New Reviews** | **all channels** | **`40,774`** | **`20,385`** | **`61,159`** | **`61,159`** | **`0`** |

**Peak `c1000` Continuous Commit Verification (`>= 1,000` concurrency for `>= 60 s`)**:
- Report `per10sSlices`: `5,957 + 5,397 + 5,278 + 5,414 + 5,517 + 5,241 = 32,804` (`supported = 21,869`, `unverified = 10,935`, `otherErrors = 0`, all 6 slices `peakInFlight = 1,000`).
- Independent SQLite `createdAt` server-commit span for `c1000/http` (`32,804` rows):
  - First commit: `2026-12-22T11:26:57.902Z`, Last commit: `2026-12-22T11:27:58.180Z`, Active DB commit span: **`60.278 s`** (`>= 60.0 s`).
  - Independent 10-second DB commit buckets: `[5106, 5515, 5159, 5446, 5448, 6130]` (sum = `32,804`, zero dry windows).

---

## 5. All 11 Explicit Edits 1-to-1 Verification

All `11` rows in `client-edits-ledger.jsonl` matched `b043-success.jsonl` (`11`), SQLite `revisions` (`11`), `receipts WHERE operation='revise'` (`11`), `messages WHERE kind='revise'` (`11`), and `versions WHERE number=4` (`11`) with **`0` mismatches**:
- `editShaMismatches = 0` (V4 `CAST(body AS BLOB)` and UTF-8 SHA-256 === `bodyHash` === `expectedBodySha256`)
- `editSpliceMismatches = 0` (`v4.body === v3.body.slice(0, start) + m.text + v3.body.slice(end)` + valid UTF-16 range)
- `editInputHash10TupleMismatches = 0` (`sha256(JSON.stringify([taskId, baseVersionId, expectedLatestVersionId, fileId, filename, start, end, excerpt, m.text, true])) === receipts.request_digest`)
- `editKeyHashMismatches = 0`, `editGrantMismatches = 0` (`grantIdHash` exact match on both delegated edits, absent on all 9 owner edits)
- `editProgressOrFileOrMsgMismatches = 0` (`files` filename/note preserved byte-identically, `progress` updated to V4 at `m.created`, `messages` reply `'已修改选中处，另存为 V4。'`, `engine = 'direct'`, `call_id IS NULL`)
- `editAgentCallContamination = 0` (literal direct edits created `0` `agent_calls` rows), `editLeftoverPreviews = 0`, `editOutsideExplicitPool = 0`

| # | Stage | Channel | Actor | Delegated | Task ID | V4 Body SHA-256 (prefix) | 10-Tuple `literal:true` `inputHash` (prefix) | `grantIdHash` (prefix) |
| -: | --- | --- | --- | :---: | --- | --- | --- | --- |
| 1 | `c500` | `http` | `a` | No | `ref-redacted` | `a22d13f830a782a8…` | `a7a579e5dcb68fca…` | `null` |
| 2 | `c500` | `http` | `a` | No | `ref-redacted` | `cd56fde52ca6d67f…` | `23e0f31dea50e7f1…` | `null` |
| 3 | `c500` | `http->cli` | `a` | No | `ref-redacted` | `e7802688ee360bbd…` | `d0436824c81cf5ac…` | `null` |
| 4 | `c500` | `http` | `a` | No | `ref-redacted` | `93f92c5b8185cce2…` | `57768be3491a8613…` | `null` |
| 5 | `c500` | `http-delegated` | `writer` | **Yes** | `ref-redacted` | `dea7830946d6dccd…` | `2bd7f8fcfad46ab4…` | `dfc3fd6613cd87f2…` |
| 6 | `c1000` | `http` | `a` | No | `ref-redacted` | `0f737b5832b42b55…` | `5965f9c35a710d56…` | `null` |
| 7 | `c1000` | `http` | `a` | No | `ref-redacted` | `aee761be02ef67b9…` | `936c61caa1792e2a…` | `null` |
| 8 | `c1000` | `http->cli` | `a` | No | `ref-redacted` | `162c8ce9a8d82f31…` | `1710501cbeaedffe…` | `null` |
| 9 | `c1000` | `http` | `a` | No | `ref-redacted` | `d769a6c8863bb25e…` | `1a4c4fdb0d8bb588…` | `null` |
| 10 | `c1000` | `http-delegated` | `writer` | **Yes** | `ref-redacted` | `3b68369fb1c20868…` | `87ae7d24124ddca4…` | `f95f7c61956ad5f6…` |
| 11 | `burst` | `dual-proc` | `b` | No | `ref-redacted` | `bce039576b793b3d…` | `2e54f1094a7b3abe…` | `null` |

*(Full 64-hex hashes recorded in `r5-rev6-summary.json`.)*

---

## 6. Pool Isolation, Historical Immutability, Previews & Sentinel Audit

- **Pure-Review Pool Version Drift**: `0` across all `300` non-`explicit_edit` tasks (`scattered: 224`, `hotspot: 16`, `warmup: 20`, `cross_channel: 16`, `burst: 12`, `recovery: 12` — every single task strictly at `3` versions). Among the `20` `explicit_edit` pool tasks, exactly `11` have `4` versions and `9` remain at `3` versions.
- **Seeded Historical Bodies (`960` versions)**: `0` SHA-256 / byte / metadata tampering (`historicalByteTamper = 0`).
- **Finals Pinning (`320` tasks)**: `320/320` strictly pinned to `V3` and byte-identical to `b043-audit-before.json` (`finalsNotV3 = 0`, `finalizedDrift = 0`).
- **Orphans & Collisions**: `0` across all 13 orphan/duplicate checks (`duplicateActorRequestKeyInReceipts`, `reviewReceiptsWithNonNullVersion`, orphan review/revise/reply messages & receipts, orphan files/versions, progress/version-sequence mismatches, orphan `agent_calls`, and preview-vs-receipt collisions).
- **`revision_previews` (`5,127` rows)**:
  - `5,003` `post_preview` cancelled (`value_digest IS NULL`, `expires = 9007199254740991`, `mode = 'replace'`)
  - `122` superseded (`value_digest IS NULL`, `-8640000000300000 <= expires < 0`, `mode = 'replace'`)
  - `5,003 + 122 = 5,125` matches `qa-b043-r5-loadtest-report.json` `totals.cancelledPreviewsCount = 5,125`
  - `2` pending (`value_digest` non-empty, valid timestamp `expires`, `mode = 'replace'`) — both correspond to the two pre-confirm revoked delegated `revise` tasks (`ref-redacted` in `c500` and `ref-redacted` in `c1000`), whose grants have `revoked = 1` and which created `0` new versions (tasks strictly at `3` versions)
  - `0` business writes from preview/cancel/supersede/revoked-pending (`previewCancelCollisionsWithReceipts = 0`), `0` retired-session hits, `0` authorization violations
- **Stray `MAX - 2` (`9007199254740989`) & Invalid Sentinel Audit**:
  - `revision_previews`: `0` `MAX - 2` hits, `0` invalid sentinels
  - `agent_calls`: `0` `MAX - 2` hits, `0` non-null/invalid `expires`
  - `agent_approvals`: `0` rows, `0` `MAX - 2` hits, `0` invalid sentinels
- **Grants & Revocations (`2,610` grants)**:
  - `0` self-approvals (`owner === helper`), `0` owner/task mismatches
  - Baseline revoked: `2`; newly revoked during loadtest: `8` (`6` `review_source` + `2` `revise`); post-load revoked total: `10` — 1-to-1 exact match with `b043-success.jsonl` (`8` `{"revoked": ...}` lines), `0` other grant column mutations.

---

## 7. Conservation of Row Deltas Across All 22 Schema-9 Tables

| Table | Category | Before | After | Delta | Expected Delta | Prefix / Full Hash Verified | Pass |
| --- | --- | ---: | ---: | ---: | ---: | --- | :---: |
| `approvals` | Core-16 | `2,610` | `2,610` | `0` | `0` | Prefix & Full unchanged | PASS |
| `assistants` | Core-16 | `0` | `0` | `0` | `0` | Prefix & Full unchanged | PASS |
| `draft_actions` | Core-16 | `320` | `320` | `0` | `0` | Prefix & Full unchanged | PASS |
| `files` | Core-16 | `960` | `971` | `+11` | `+11` | Prefix matched (`960`) | PASS |
| `grants` | Core-16 | `2,610` | `2,610` | `0` | `0` | Row-by-row verified (`+8` revoked) | PASS |
| `identities` | Core-16 | `5` | `5` | `0` | `0` | Prefix & Full unchanged | PASS |
| `messages` | Core-16 | `4,040` | `126,380` | `+122,340` | `+122,340` (`2×61,170`) | Prefix matched (`4,040`) | PASS |
| `progress` | Core-16 | `2,880` | `2,891` | `+11` | `+11` | Prefix matched (`2,880`) | PASS |
| `receipts` | Core-16 | `3,460` | `64,630` | `+61,170` | `+61,170` (`61,159+11`) | Prefix matched (`3,460`) | PASS |
| `reviews` | Core-16 | `260` | `61,419` | `+61,159` | `+61,159` | Prefix matched (`260`) | PASS |
| `revision_jobs` | Core-16 | `0` | `0` | `0` | `0` | Prefix & Full unchanged | PASS |
| `revisions` | Core-16 | `0` | `11` | `+11` | `+11` | Prefix matched (`0`) | PASS |
| `sessions` | Core-16 | `2` | `2` | `0` | `0` | Full unchanged (`2` tombstones) | PASS |
| `site` | Core-16 | `1` | `1` | `0` | `0` | Prefix & Full unchanged | PASS |
| `tasks` | Core-16 | `320` | `320` | `0` | `0` | Prefix & Full unchanged | PASS |
| `versions` | Core-16 | `960` | `971` | `+11` | `+11` | Prefix matched (`960`) | PASS |
| `revision_previews` | Schema-8 | `0` | `5,127` | `+5,127` | `+5,127` (`5,003+122+2`) | Row-by-row audited | PASS |
| `agent_approvals` | Schema-9 STRICT | `0` | `0` | `0` | `0` | `0` rows / `0` sentinels | PASS |
| `agent_calls` | Schema-9 STRICT | `260` | `61,419` | `+61,159` | `+61,159` | `260` baseline immutable + `61,419` 1-to-1 | PASS |
| `agent_consent` | Schema-9 STRICT | `2` | `2` | `0` | `0` | Exact match with baseline (`a`,`b` gen 1) | PASS |
| `agent_grants` | Schema-9 STRICT | `136` | `136` | `0` | `0` | Exact match with baseline (`review` only) | PASS |
| `agent_history` | Schema-9 STRICT | `0` | `0` | `0` | `0` | Fresh schema-9 site (`0` legacy rows) | PASS |

---

## 8. Sealed Suite C 14 Invariants (`INV-01` .. `INV-14`) Assessment

| Invariant | Title | Verdict | Key Evidence / Boundary Note |
| --- | --- | :---: | --- |
| `INV-01` | Zero app imports & read-only isolation | **PASS** | `0` app imports; Node `readOnly:true` + `sqlite3 -readonly`; `4/4` files byte-identical; `0` `*.token` files |
| `INV-02` | Default WAL & structural integrity | **PASS** | `wal`, `user_version=9`, `integrity_check=ok`, `fk=0`, exact `22` tables (`5/5` STRICT), 4-point WAL snapshots verified |
| `INV-03` | Client unique ledger ↔ SQLite 1-to-1 bijection | **PASS** | `260 + 61,159 = 61,419` reviews (`missing=0, extra=0, fieldMismatch=0`); `11/11` edits (`editShaMismatches=0`); `0` preview/cancel writes |
| `INV-04` | Review triad atomicity & zero-version receipt | **PASS** | `Δreviews=+61,159`, `Δmessages=+122,340`, `Δreceipts=+61,170`, `reviewReceiptWithVersion=0`, `totalOrphans=0` |
| `INV-05` | Pure-review 0 version drift & 0 final drift | **PASS** | `300/300` non-`explicit_edit` tasks strictly V3 (`pureReviewVersionDrift=0`); `61,419/61,419` reviews pinned to V3; `320/320` finals at V3 (`finalizedDrift=0`) |
| `INV-06` | Historical version & file bytes immutable | **PASS** | `960/960` baseline versions byte-identical (`historicalByteTamper=0`); `11/11` V4 bodies match verbatim UTF-16 splice |
| `INV-07` | Selection anchor & frozen slice integrity | **PASS** | `61,419` reviews + `11` edits verified for UTF-16 bounds, surrogate safety, `excerpt`, and `whole` `bodyDigest` (`0` violations) |
| `INV-08` | Independent semantic recomputation & reply consistency | **PASS (C-stub boundary)** | **Deterministic/protocol layer PASS** (`61,419/61,419`: valid enum, non-empty answer, empty-material `unverified/[]`, non-unverified `citations>=1`, exact `contextDigest`/`outputDigest`, `0` C-stub deviations). **Real LLM semantic evaluation: UNTESTED** under `qa-claude-stub`. |
| `INV-09` | Material snapshot digest & ownership integrity | **PASS** | `1,920/1,920` notes verified (`noteDigestMismatches=0`); `0` unauthorized/cross-task/duplicate/post-dated material refs; `0` `sourceHashes` mismatches |
| `INV-10` | `grants` & `approvals` zero self-approval & timing | **PASS** | `2,610` grants (`selfApprovalViolations=0`); `126` delegated reviews + `2` delegated edits verified; `8/8` post-baseline revocations conserved; `0` baseline-revoked reuse; `2` pre-confirm revoked previews unconfirmed |
| `INV-11` | Staged loadtest aggregation & sustained persistence | **PASS** | `warmup` (`1,833`) isolated; `c50/c200/c500/c1000` + `cross-channel` + `burst` + `post-load` sum `61,159` (`0` deviations); `c1000` peak `1,000` in-flight for `60.79s` (`60.278s` DB commit span across 6 active 10s buckets `[5106,5515,5159,5446,5448,6130]`) |
| `INV-12` | 3-channel equivalence & idempotent replay immutability | **PASS** | `0` duplicate `(actor, request_key)` in DB/ledger; HTTP/CLI/MCP/dual-proc verified; `5/5` cold-reopen 3-channel checks match |
| `INV-13` | Legacy cold-cut vs clean DB 3-class matrix | **PASS (`DB-CLASS-C` scope)** | Verified **`DB-CLASS-C`** fresh schema-9 site (`agent_history=0`, strict `b043-audit.ts` CLI exit `0`). `DB-CLASS-A` & `DB-CLASS-B` (`MV-01..MV-08`) belong to separate offline audit classes. |
| `INV-14` | Zero outbound, anti-Oracle & redaction | **PASS** | `serverOutboundEvents = 0`; `16,812` expected negative-auth rejections; `0` `*.token` files; `0` raw secret hits in evidence |

---

## 9. Independent Strict-Mode Re-Run of `tests/b043-audit.ts` CLI

Executed strictly **without `--legacy-journal`** from `cwd=../../b04-3-98e7166a-r5-macmini/repo-qa-loadtest`:

```sh
node tests/b043-audit.ts \
  ../../b04-3-98e7166a-r5-macmini/site-qa-b043-r5-loadtest/site.sqlite \
  ../../b04-3-98e7166a-r5-macmini/loadtest-evidence/b043-audit-before.json \
  ../../b04-3-98e7166a-r5-macmini/loadtest-evidence/b043-success.jsonl
```

- **Exit Code**: `0` (`stderr: ""`, duration `5,187 ms`)
- **Exact Match vs `b043-audit-after-summary.json`**: `true` (`integrity: "ok"`, all 16 core table counts identical, `reviewsLen: 61419`, `editsLen: 11`, `versionsLen: 971`)
- **Strict-Mode Proof**: `legacyJournalProvenance: null` (both delegated explicit edits proved directly via strict `grantIdHash`, zero legacy fallback)
- **Schema-9 Snapshot Confirmation**: `schemaVersion: 9`, `journalMode: "wal"`, `previews: { pending: 2, cancelled: 5003, superseded: 122 }`, `agentCalls: { completed: 61419 }`, `agentHistory: { receiptCount: 0, jobCount: 0 }`, `agentApprovalsCount: 0`

---

## 10. Cleanup, Residual Process & Secret Scan Verification

- **Residual Processes**: `0` residual child/background processes from this audit.
- **Secret Scan (`r5-rev6-evidence/`)**: Scanned all generated files for Bearer/Authorization headers, raw session/identity tokens, API keys, `*.token` paths, and private key markers — **`0` hits**.
- **Read-Only Immutability Proof**: Final SHA-256 verification after all scripts, `sqlite3 -readonly`, and strict `tests/b043-audit.ts` CLI completed confirms all 4 files in `site-qa-b043-r5-loadtest/` remain 100% byte-identical to pre-audit hashes.
