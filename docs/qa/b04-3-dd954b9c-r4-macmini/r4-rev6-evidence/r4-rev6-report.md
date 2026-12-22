# B04.3 R4 Independent Reviewer #6 (`r4-rev6-ledger-audit`) — Zero-App-Import Read-Only Schema-9 Loadtest Ledger Audit Report

- **Reviewer**: `r4-rev6-ledger-audit` (Independent Read-Only Ledger Auditor)
- **Model & Effort**: `gemini-4-neon` / `xhigh` (Gemini Neon XHigh)
- **Audit Timestamp**: `2026-12-22T10:14:28Z` (Local: `2026-12-22 18:14 +08:00`)
- **Frozen Commit**: `dd954b9c35d72544563328d7d019c53a86775b08` (Tree: `1921e4d0b1dea46073bcf82791e8f6e00a3329e8`)
- **Audited Site Directory (Strictly Read-Only)**: `../../b04-3-dd954b9c-r4-macmini/site-qa-b043-r4-loadtest/`
- **Overall Verdict**: **PASS** (`0` missing, `0` extra, `0` field/digest mismatches, `0` report deviations, `0` drift/tampering, `0` stray sentinels, strict `tests/b043-audit.ts` exit `0`, 100% byte-identical site directory before and after audit)

---

## 1. Isolation, Zero-App-Import & Pre/Post Site File Hash Lock

### 1.1 Zero-App-Import Verification
The standalone streaming reconciliation script (r4-independent-ledger-reconcile.ts（本地附件）) imports **strictly Node 24 built-in modules only** (`node:assert/strict`, `node:child_process`, `node:crypto`, `node:fs`, `node:path`, `node:readline`, `node:sqlite`, `node:util`). Zero files from `repo-qa-loadtest/src/`, `packages/`, or `tests/` are imported.

### 1.2 Pre-Audit vs Post-Audit Site File SHA-256 Lock
Every file in `../../b04-3-dd954b9c-r4-macmini/site-qa-b043-r4-loadtest/` was hashed before the first SQLite open and again after ALL audit steps (standalone Node `DatabaseSync(..., { readOnly: true })`, `sqlite3 -readonly`, and strict `tests/b043-audit.ts` CLI re-run). Residual `*.token` count: **0** (before and after).

| File | Bytes | Pre-Audit SHA-256 | Post-Audit SHA-256 | Match |
| --- | ---: | --- | --- | :---: |
| `site.id` | 36 | `9b853808d904fa30a21236367e22be4674fe753e0cbf9531058a98e46044106f` | `9b853808d904fa30a21236367e22be4674fe753e0cbf9531058a98e46044106f` | IDENTICAL |
| `site.sqlite` | 165,646,336 | `4f95ba8355bd7b8e2e0524deaa63856034c5757027dd92d93ffeae6e46b1b802` | `4f95ba8355bd7b8e2e0524deaa63856034c5757027dd92d93ffeae6e46b1b802` | IDENTICAL |
| `site.sqlite-shm` | 32,768 | `fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb` | `fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb` | IDENTICAL |
| `site.sqlite-wal` | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | IDENTICAL |

### 1.3 Sealed Suite C Integrity Check
Verified read-only against `../../b04-3-r3-blind-prep-macmini/suite-c-semantics-audit/SHA256SUMS.txt`:
- `blind-suite-c.json`: `e332a1101eb03013c72cb643991f1fd2be5ad193cf7e8f58079df272845d6efd` (**OK**)
- `suite-c-design.md`: `eceec2c804df9f4f58915b6405b77c219574c591687eb6077ac1e2261787fb8e` (**OK**)

---

## 2. Dual Read-Only WAL, Schema-9 & Integrity Verification

Verified independently via **Node v24.23.0 `DatabaseSync(path, { readOnly: true })`** AND **SQLite CLI 3.51.0 `sqlite3 -readonly`**:

| Check | Node 24 `DatabaseSync(..., { readOnly: true })` | `sqlite3 -readonly` | Status |
| --- | --- | --- | :---: |
| `PRAGMA journal_mode` | `wal` | `wal` | PASS |
| `PRAGMA user_version` | `9` | `9` | PASS |
| `PRAGMA integrity_check` | `ok` | `ok` | PASS |
| `PRAGMA foreign_key_check` | `[]` (`0` errors) | `0` errors | PASS |
| Schema-9 table count | `22` (all 22 `STRICT`) | `22` | PASS |

Exact 22 schema-9 tables confirmed:
- **16 Core Tables**: `approvals`, `assistants`, `draft_actions`, `files`, `grants`, `identities`, `messages`, `progress`, `receipts`, `reviews`, `revision_jobs`, `revisions`, `sessions`, `site`, `tasks`, `versions`
- **+1 Preview Table**: `revision_previews`
- **+5 Agent Network Tables**: `agent_history`, `agent_consent`, `agent_grants`, `agent_calls`, `agent_approvals`

---

## 3. Full Streaming Reconciliation Results

Executed `r4-independent-ledger-reconcile.ts` (`4,999.5 ms`), streaming all lines of `client-unique-ledger.jsonl` (`57,084`), `client-edits-ledger.jsonl` (`11`), and `b043-success.jsonl` (`57,103`), and streaming every row in `site.sqlite`:

### 3.1 Cross-Ledger Bijection (`client-unique-ledger.jsonl` + `client-edits-ledger.jsonl` vs `b043-success.jsonl`)
- `client-unique-ledger.jsonl`: **57,084** rows (`0` duplicate `reviewId`, `0` duplicate `receiptId`, `0` duplicate `messageId`/`replyId`, `0` duplicate `(actor, keyHash)`, `0` `expectedOutcome !== actualOutcome`, `0` `sha256(requestKey) !== keyHash`).
- `client-edits-ledger.jsonl`: **11** rows (`0` duplicates, `0` `bodyHash !== expectedBodySha256`).
- `b043-success.jsonl`: **57,103** rows = **57,084** reviews + **11** edits (`9` owner without `grantIdHash`, `2` delegated with `grantIdHash`) + **8** revoked grant hashes (`0` other rows, `0` duplicates, `0` review mismatches, `0` edit mismatches).

### 3.2 Full DB Reviews + `agent_calls` + `agent_grants` Independent Cryptographic Reconciliation (`57,344` rows)
Every single one of the **57,344** DB `reviews` rows (`260` baseline + `57,084` post-load new; `57,218` owner + `126` delegated) was independently verified from raw SQLite columns:
- **Baseline (`seq <= 260`)**: `260/260` exact match with `b043-audit-before.json` (`0` mutations).
- **New Reviews (`seq > 260`)**: `57,084/57,084` exact 1-to-1 bijection with `client-unique-ledger.jsonl` (`missing=0`, `extra=0`, `fieldMismatch=0`).
- **Cryptographic Digests Recomputed from Scratch**: `0` mismatches across all `57,344` rows for:
  - `inputHash` = `sha256(JSON.stringify(['review', taskId, versionId, fileId, scope, focus, question, materialIds]))` vs `receipts.request_digest` & `agent_calls.request_digest`
  - `keyHash` = `sha256(receipts.request_key)` (and `sha256(ledger.requestKey)` for all `57,084` new reviews)
  - `answerHash` = `sha256(reviews.answer)`
  - `authorityHash` = `sha256(reviews.authority)` vs `agent_calls.authority_digest`
  - `sourceHashes` = `noteTexts.map(sha256)` verified against owner-authored in-task `messages(kind='note')` & `note` receipts (`request_digest === sha256(JSON.stringify([taskId, text]))`)
  - `contextDigest` = `sha256(JSON.stringify({ operation: 'review', excerpt, focus, question, materials: noteTexts }))` vs `agent_calls.context_digest`
  - `outputDigest` = `sha256(JSON.stringify({ outcome, answer, citations }))` vs `agent_calls.output_digest`
- **Citations Cardinality & Validity**: `0` violations (`0 <= c < materialIds.length`, deduped; all `19,027` empty-material reviews have `outcome='unverified'` & `citations=[]`; all `38,317` non-unverified reviews have `citations=[0]`).
- **`agent_calls` 1-to-1 Binding**: All `57,344/57,344` rows in `agent_calls` bind 1-to-1 to `reviews` (`operation='review'`, `state='completed'`, `created <= review.createdAt`, `epoch=0`, `agent_id`/`generation` match `agent_consent`, single-segment 64-hex `session_digest` matches live `identities.digest` and never revoked sessions, `preview_id IS NULL`, `expires IS NULL`, `proposal IS NULL`, `0` orphan calls).
- **`agent_grants` & Delegated Authorization**: All `126/126` delegated reviews bind to `agent_grants(operation='review')` (`126` used, `10` unused out of `136` total) and approved epoch-0 `grants` + `approvals` for `grantId`, `draftGrantId`, and every `sourceGrantIds[i]` (`0` baseline-revoked grant usage; each of the `6` post-baseline revoked `review_source` grants used exactly `1` time pre-revoke and `0` times post-revoke).

### 3.3 Explicit Edits 1-to-1 Verification (`11` rows: `9` Owner + `2` Delegated)
All **11/11** rows in `revisions` match `client-edits-ledger.jsonl` and `b043-success.jsonl` 1-to-1 (`missing=0`, `extra=0`, `editShaMismatches=0`, `editFieldMismatches=0`):
- Every edit has `engine='direct'`, `call_id IS NULL`, `number=4`, `base=expected=V3`, valid UTF-16 `[start, end)`, `baseBody.slice(start, end) === excerpt`.
- Every V4 `versions.body` equals verbatim `baseBody.slice(0, start) + reqMsg.text + baseBody.slice(end)` and `sha256(CAST(v.body AS BLOB)) === bodyHash === expectedBodySha256`.
- Every edit matches the 10-tuple `literal: true` `inputHash`, `keyHash`, preserved companion `files(filename, note)`, matching `progress` row, `revise` + `reply` (`已修改选中处，另存为 V4。`) messages, and `0` `agent_calls` bindings.
- Both delegated edits (`actor='writer'`) carry exact `grantIdHash` matching `grants` + `approvals` (`state='approved'`, `revoked=0`, `epoch=0`, `source_digest === inputHash`); all `9` owner edits carry `grant_id IS NULL` and omit `grantIdHash`.

### 3.4 Anti-Drift, Historical Byte Immutability & Orphan Checks
- **Pure-Review Zero Version Drift**: All **309** unedited tasks (covering all `300` non-`explicit_edit` tasks plus `9` unedited `explicit_edit` tasks) have strictly **3** versions (`V1..V3`); all **11** edited tasks have strictly **4** versions (`V1..V4`) with all reviews pinned to `V3`. `pureReviewVersionDrift = 0`; `badProgressTasks = 0`.
- **Seeded Historical Byte Immutability**: All **960/960** seeded historical version bodies (`CAST AS BLOB`), filenames, and companion notes match `b043-audit-before.json` SHA-256 (`historicalByteTamper = 0`).
- **Finals Pinned to V3**: All **320/320** tasks have `draft_actions(generation=1)` pinned to `V3` and identical to `b043-audit-before.json` (`finalsNotV3 = 0`).
- **Zero-Version Review Receipts & Orphans**: `reviewReceiptsWithVersion = 0`, `duplicateReceiptKeys = 0`, orphan receipts/messages/replies/agent_calls = **0**.
- **Preview Cancellations Business Write Isolation**: All **5,025** `revision_previews` rows (`4,909` `post_preview` cancelled + `114` superseded + `2` unconfirmed `pending` previews on the `2` pre-confirm-revoked `revise` grants) have **0** collisions with `receipts` and **0** business writes.

---

## 4. Stage / Channel / Outcome / Slice Cross-Check vs `qa-b043-r4-loadtest-report.json`

**Total Deviations: `0`** (including `recovery.coldChecks`, `dualProcessBurst` IDs, `totals`, `reconciliation`, and `peakC1000TimeSlices`).

| Bucket | Channel(s) | Supported | Unverified | Total | Report Cross-Check |
| --- | --- | ---: | ---: | ---: | --- |
| `warmup` *(isolated)* | `http` | 1,215 | 608 | **1,823** | Isolated from 4-stage formal metrics; included in DB conservation |
| `c50` | `http` (8,361) + `http-delegated` (120) | 5,655 | 2,826 | **8,481** | Matches `stages[0]` (`8,481`, `5,655/2,826`) |
| `c200` | `http` | 5,686 | 2,844 | **8,530** | Matches `stages[1]` (`8,530`, `5,686/2,844`) |
| `c500` (formal HTTP) | `http` | 5,633 | 2,816 | **8,449** | Matches `stages[2]` (`8,449`, `5,633/2,816`) |
| `c1000` (formal HTTP) | `http` | 19,858 | 9,930 | **29,788** | Matches `stages[3]` & sum of 6 10s slices (`29,788`, `19,858/9,930`) |
| `cross-channel` (`c500`+`c1000`) | `cli` (2) + `cli-delegated` (6) | 6 | 2 | **8** | Matches `crossChannelInterleave` (`4` in `c500` + `4` in `c1000`) |
| `burst` | `dual-proc` | 4 | 0 | **4** | Matches `dualProcessBurst` (exact `identicalReviewId`/`identicalReceiptId`) |
| `post-load` | `http` | 0 | 1 | **1** | Matches `recovery` (`acc33325...`) |
| **Global New Reviews Sum** | **All** | **38,057** | **19,027** | **57,084** | **Exact 1-to-1 match (`0` deviations); 4-stage formal = `55,248` (>= 10,000)** |

**Peak `c1000` Continuous DB Persistence Verification**:
- `c1000|http` DB `createdAt` commit span: `2026-12-22T10:05:00.180Z` → `2026-12-22T10:06:00.464Z` = **60.284 s** (`>= 60.0 s`, exact match to `report.peakC1000TimeSlices.newReviewActiveSpanSec`).
- Independent 10s DB commit slices across the 60s peak window: `[4,838, 5,337, 4,704, 4,838, 4,911, 5,160]` (sum = `29,788`; every 10s window `>= 4,704` committed reviews, proving zero WAL stall).

---

## 5. Conservation of Row Deltas Across All 22 Schema-9 Tables & Sentinel Hygiene

| Table | Before | After | Delta | Expected Delta | Prefix SHA-256 / Hygiene |
| --- | ---: | ---: | ---: | ---: | --- |
| `site` | 1 | 1 | 0 | 0 | Byte-identical |
| `identities` | 5 | 5 | 0 | 0 | Byte-identical |
| `sessions` | 2 | 2 | 0 | 0 | Byte-identical (`expires=0` tombstones preserved, `0` revivals) |
| `tasks` | 320 | 320 | 0 | 0 | Byte-identical |
| `assistants` | 0 | 0 | 0 | 0 | Byte-identical |
| `draft_actions` | 320 | 320 | 0 | 0 | Byte-identical (`320` V3 finals) |
| `approvals` | 2,610 | 2,610 | 0 | 0 | Byte-identical (`0` self-approvals) |
| `grants` | 2,610 | 2,610 | 0 | 0 | `revoked=1`: `2 -> 10` (`+8` exact match with `b043-success.jsonl`; remaining fields immutable) |
| `versions` | 960 | 971 | +11 | +11 | 960 prefix byte-identical; +11 V4 edits |
| `files` | 960 | 971 | +11 | +11 | 960 prefix byte-identical; +11 V4 files |
| `revisions` | 0 | 11 | +11 | +11 | +11 direct literal edits |
| `revision_jobs` | 0 | 0 | 0 | 0 | Byte-identical |
| `progress` | 2,880 | 2,891 | +11 | +11 | 2,880 prefix byte-identical; +11 edit progress rows |
| `reviews` | 260 | 57,344 | +57,084 | +57,084 | 260 prefix byte-identical; +57,084 new reviews |
| `receipts` | 3,460 | 60,555 | +57,095 | +57,095 | 3,460 prefix byte-identical; `57,084 + 11` |
| `messages` | 4,040 | 118,230 | +114,190 | +114,190 | 4,040 prefix byte-identical; `2 * (57,084 + 11)` |
| `revision_previews` | 0 | 5,025 | +5,025 | +5,025 | `4,909` `post_preview` (`9007199254740991`) + `114` superseded (`<0`) + `2` pre-confirm-revoked `pending` |
| `agent_history` | 0 | 0 | 0 | 0 | Empty (fresh schema-9 site) |
| `agent_consent` | 2 | 2 | 0 | 0 | Identical (`a`, `b`, `generation=1`) |
| `agent_grants` | 136 | 136 | 0 | 0 | Identical (`136` `review` grants: `126` used, `10` unused) |
| `agent_calls` | 260 | 57,344 | +57,084 | +57,084 | All `57,344` `operation='review'`, `state='completed'`; `260` baseline `callRecords` preserved |
| `agent_approvals` | 0 | 0 | 0 | 0 | Empty |

**Sentinel Hygiene Proof**:
- `revision_previews`: **0** rows with `MAX - 2` (`9007199254740989`), **0** with `MAX - 1` (`9007199254740990`), **0** unrecognized sentinels.
- `agent_calls`: **0** rows with `MAX - 2` (`9007199254740989`) or invalid/non-null `expires` or `preview_id`.
- `agent_approvals`: **0** rows with `MAX - 2` (`9007199254740989`) or invalid sentinels (`0` rows).

---

## 6. Sealed Suite C 14 Invariants (`INV-01` .. `INV-14`) Assessment

| Invariant | Status | Verified Evidence on 1,000-Concurrency WAL DB |
| --- | :---: | --- |
| `INV-01` | **PASS** | `0` app imports; Node `readOnly: true` + `sqlite3 -readonly`; `0` `*.token` files; pre/post SHA-256 byte-identical across all 4 site files. |
| `INV-02` | **PASS** | Dual read-only check confirms `wal`, `user_version=9`, `integrity_check=ok`, `foreign_key_check=[]`, exact 22 `STRICT` tables; all 4 lifecycle WAL snapshots green. |
| `INV-03` | **PASS** | `57,084` new reviews (`missing=0, extra=0, fieldMismatch=0`), `11` explicit edits 1-to-1 with V4 SHA-256, `5,025` previews with `0` business writes. |
| `INV-04` | **PASS** | Exact `+1 reviews / +2 messages / +1 review receipt / +1 agent_calls` per new review; `reviewReceiptsWithVersion=0`; unique deduped `materialIds`; `0` orphans. |
| `INV-05` | **PASS** | `309` unedited tasks (incl. all `300` non-`explicit_edit` pool tasks) strictly 3 versions; `11` edited tasks strictly 4 versions; all `320/320` finals pinned to V3. |
| `INV-06` | **PASS** | `960/960` seeded historical version bodies/filenames/notes SHA-256 byte-identical (`historicalByteTamper=0`); `11/11` V4 bodies match exact UTF-16 splice. |
| `INV-07` | **PASS** | All `57,344` reviews pass UTF-16 `[start,end)` / no surrogate split / `body.slice(start,end)===excerpt` or `sha256(body)===bodyDigest`, all pinned to V3. |
| `INV-08` | **PASS (Protocol Layer)** | All `57,344/57,344` reviews pass deterministic schema-9 & protocol-layer invariants (valid outcome enum, non-empty answer, empty materials ⇒ `unverified`+`[]`, non-unverified ⇒ `citations>=1`, exact `contextDigest`/`outputDigest`/reply text, `0` C-stub protocol mismatches). *Explicit layer-boundary note*: per `loadLayerBoundary.notMeasured`, loadtest executed against no-semantic C stub `qa-claude-stub` (`43,085` align with the real-LLM semantic rubric; `14,259` diverge solely because the C stub classifies any non-empty `materials` as `supported`, e.g. `功能说明` or `验证通过` on launch claims — real-LLM semantic adjudication is covered by live-Claude blind suites, not this stub load DB). |
| `INV-09` | **PASS** | Every cited material exists in `messages(kind='note')`, owned & authored by task owner in same task (`created <= review.createdAt`), with matching `note` receipt digest and `sourceHashes`; all non-unverified reviews carry valid deduped citations. |
| `INV-10` | **PASS** | `0` self-grants/self-approvals across `2,610` grants; all `126` delegated reviews bound to approved epoch-0 grants + `agent_grants('review')`; `0` baseline-revoked usage; `6` post-baseline revoked `review_source` grants used `1x` pre-revoke & `0x` post-revoke; `2` revoked `revise` grants yielded `0` commits (only `2` unconfirmed pending previews). |
| `INV-11` | **PASS** | `warmup` (`1,823`) cleanly separated from 4-stage formal HTTP (`55,248 >= 10,000`); exact sum `1,823+8,481+8,530+8,449+29,788+8+4+1=57,084` (`0` deviations); `c1000` peakInFlight `1,000`, DB commit span `60.284s >= 60s`, all 6 10s DB commit slices `>= 4,704`, `0` timeouts/errors. |
| `INV-12` | **PASS** | HTTP, CLI, CLI-delegated, HTTP→CLI edit confirm, and dual-process burst reconciled 1-to-1 with `0` duplicate `(actor, request_key)` receipts; burst `sameKeyReview` produced 1 row matching `identicalReviewId`/`identicalReceiptId`. |
| `INV-13` | **PASS (`DB-CLASS-C`)** | Confirmed fresh schema-9 `DB-CLASS-C` (`agent_history=0`, `0` audit errors, strict `b043-audit.ts` exit `0`). `DB-CLASS-A` historical cold-cut and `DB-CLASS-B` mutation suites are outside this read-only post-load DB scope. |
| `INV-14` | **PASS** | `serverOutboundEvents=0`, `0` `*.token` files, `0` secret hits across all `r4-rev6-evidence/` deliverables. |

---

## 7. Independent Strict-Mode Re-Run of `tests/b043-audit.ts` CLI

Executed strictly without `--legacy-journal` from `cwd=../../b04-3-dd954b9c-r4-macmini/repo-qa-loadtest`:
```sh
node tests/b043-audit.ts \
  ../../b04-3-dd954b9c-r4-macmini/site-qa-b043-r4-loadtest/site.sqlite \
  ../../b04-3-dd954b9c-r4-macmini/loadtest-evidence/b043-audit-before.json \
  ../../b04-3-dd954b9c-r4-macmini/loadtest-evidence/b043-success.jsonl
```
- **Exit Code**: `0` (`stderr`: empty, duration: `4,768.9 ms`, stdout: `113,847,704` bytes)
- **Strict Mode Verified**: `strictModeNoLegacyJournal = true`, `legacyJournalProvenanceCount = 0`
- **Match vs `b043-audit-after-summary.json`**: **100% Exact Match** (`integrity='ok'`, all 16 core counts identical, `reviewsLen=57344`, `editsLen=11`, `versionsLen=971`, `schemaVersion=9`, `journalMode='wal'`)
- **Agent Network & Previews Snapshot**: `agent_calls.completed=57344` (`0` other states), `agent_consent=2`, `agent_grants=136`, `agent_history=0`, `agent_approvals=0`, `previews={pending:2, cancelled:4909, superseded:114}`.

---

## 8. Deliverables & Cleanup Hygiene
- r4-independent-ledger-reconcile.ts（本地附件）
- [r4-rev6-summary.json](../../b04-3-dd954b9c-r4-macmini/r4-rev6-evidence/r4-rev6-summary.json)
- [r4-rev6-report.md](../../b04-3-dd954b9c-r4-macmini/r4-rev6-evidence/r4-rev6-report.md)
- Residual audit processes: `0`; secret scan hits in `r4-rev6-evidence/`: `0`; `site-qa-b043-r4-loadtest/` pre/post SHA-256 lock: **100% byte-identical**.
