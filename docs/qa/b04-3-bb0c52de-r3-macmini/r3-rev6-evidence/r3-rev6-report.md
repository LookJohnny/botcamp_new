# B04.3 R3 Independent Reviewer #6 (`r3-rev6-ledger-audit`) — Zero-App-Import Read-Only Schema-9 Loadtest Ledger Audit Report

- **Reviewer Role**: `r3-rev6-ledger-audit` (Independent Read-Only Schema-9 Loadtest Ledger Auditor)
- **Model / Effort**: `gemini-4-neon` / `xhigh`
- **Frozen Commit**: `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15`
- **Frozen Tree**: `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`
- **Target Post-Load SQLite Site**: `../../b04-3-bb0c52de-r3-macmini/site-qa-b043-r3-loadtest/`
- **Standalone Audit Script**: `../../b04-3-bb0c52de-r3-macmini/r3-rev6-evidence/scripts/r3-independent-ledger-reconcile.ts`
- **Machine-Readable Summary**: `../../b04-3-bb0c52de-r3-macmini/r3-rev6-evidence/r3-rev6-summary.json`
- **Audit Date (UTC)**: `2026-12-22`
- **Verdict**: **PASS** (Ledger, Schema-9 Agent Network, WAL Integrity, Conservation, Explicit Edits, Zero Drift, Strict Audit CLI — with explicit boundary disclosures on `INV-08` C-stub semantics and `INV-13` `DB-CLASS-C` scope)

---

## 1. Pre & Post Site File Hash Lock (Strict Read-Only Proof)

All SQLite opens across the entire audit used exclusively read-only handles (`DatabaseSync(path, { readOnly: true, timeout: 5000 })` and `sqlite3 -readonly`). Zero `*.token` files existed before or after the run, and all four files in `site-qa-b043-r3-loadtest/` remained **100% byte-identical** from pre-audit snapshot through post-audit verification:

| File | Bytes | Pre-Audit SHA-256 | Post-Audit SHA-256 | Match |
| --- | ---: | --- | --- | --- |
| `site.id` | 36 | `54cf337e7d974dd20a916c6efd172faea8742dd00417d67ad982290a0e6474ce` | `54cf337e7d974dd20a916c6efd172faea8742dd00417d67ad982290a0e6474ce` | **IDENTICAL** |
| `site.sqlite` | 174,034,944 | `615af25cf0961c350f203187266255cf1d854205edc119f4c4c80b8c172269b0` | `615af25cf0961c350f203187266255cf1d854205edc119f4c4c80b8c172269b0` | **IDENTICAL** |
| `site.sqlite-shm` | 32,768 | `fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb` | `fd4c9fda9cd3f9ae7c962b0ddf37232294d55580e1aa165aa06129b8549389eb` | **IDENTICAL** |
| `site.sqlite-wal` | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | **IDENTICAL** |

- `*.token` files before / after: **`0` / `0`**
- Sealed Suite C checksum check (`blind-suite-c.json`, `suite-c-design.md`): **`OK` / `OK`** (untouched)
- `repo-qa-loadtest/` & `../../../..`: **untouched**

---

## 2. Dual Read-Only WAL & Schema-9 Integrity Verification

| Check | Node `v24.23.0` (`DatabaseSync readOnly:true`) | `sqlite3 3.51.0` (`sqlite3 -readonly`) | Status |
| --- | --- | --- | --- |
| `PRAGMA journal_mode` | `wal` | `wal` | **PASS** |
| `PRAGMA user_version` | `9` | `9` | **PASS** |
| `PRAGMA integrity_check` | `ok` | `ok` | **PASS** |
| `PRAGMA foreign_key_check` | `[]` (`0` violations) | empty (`0` violations) | **PASS** |
| Table count & exact set | `22` exact schema-9 tables | `22` exact schema-9 tables | **PASS** |

- **16 Core Tables**: `approvals`, `assistants`, `draft_actions`, `files`, `grants`, `identities`, `messages`, `progress`, `receipts`, `reviews`, `revision_jobs`, `revisions`, `sessions`, `site`, `tasks`, `versions`.
- **1 Schema-8 Preview Table**: `revision_previews`.
- **5 Schema-9 `STRICT` Agent Network Tables** (all verified `STRICT` DDL + exact column lists via `PRAGMA table_info`): `agent_history`, `agent_consent`, `agent_grants`, `agent_calls`, `agent_approvals`.

---

## 3. Standalone Zero-App-Import Streaming Reconciliation (`r3-independent-ledger-reconcile.ts`)

- **Zero-App-Import Proof**: Self-verified `0` non-`node:*` imports (uses strictly `node:assert/strict`, `node:child_process`, `node:crypto`, `node:fs`, `node:path`, `node:readline`, `node:sqlite`).
- **Execution Time**: `4.700s` full streaming reconciliation across all 3 JSONL ledgers (`120,172` lines total) and all `60,331` SQLite review records + `11` explicit edits + `5,144` previews + `2,610` grants + `971` versions/files.

### 3.1 Full Review Bijection & Independent Cryptographic Recomputations (`60,331` Total = `260` Baseline + `60,071` New)

| Metric | Value | Expected | Status |
| --- | ---: | ---: | --- |
| `client-unique-ledger.jsonl` streamed rows | `60,071` | `60,071` | **PASS** |
| `b043-success.jsonl` review rows | `60,071` | `60,071` | **PASS** |
| Duplicate `reviewId` / `receiptId` / `(actor, keyHash)` | `0` / `0` / `0` | `0` | **PASS** |
| Baseline reviews (`1..260`) vs `b043-audit-before.json` mismatches | `0` | `0` | **PASS** |
| New reviews (`261..60,331`) vs `client-unique-ledger.jsonl` (`missing` / `extra` / `fieldMismatch`) | `0` / `0` / `0` | `0` / `0` / `0` | **PASS** |
| New reviews (`261..60,331`) vs `b043-success.jsonl` (`missing` / `extra` / `fieldMismatch`) | `0` / `0` / `0` | `0` / `0` / `0` | **PASS** |
| `client-unique-ledger.jsonl` vs `b043-success.jsonl` canonical field mismatches | `0` | `0` | **PASS** |
| Independent `inputHash` / `keyHash` / `answerHash` / `authorityHash` / `sourceHashes` mismatches | `0` | `0` | **PASS** |
| Independent `contextDigest` (`{operation:'review', excerpt, focus, question, materials}`) mismatches | `0` | `0` | **PASS** |
| Independent `outputDigest` (`{outcome, answer, citations}`) mismatches | `0` | `0` | **PASS** |
| Citation bounds & cardinality violations (`0<=c<len`, deduped, empty=>`unverified`+`[]`, non-unverified=>`>=1`) | `0` | `0` | **PASS** |
| 1-to-1 `agent_calls` binding (`operation='review'`, `state='completed'`, `receipt`, digests, consent, identity) | `60,331 / 60,331` | `60,331 / 60,331` | **PASS** |
| Delegated reviews bound to approved `grants` (`review` + `review_draft` + `review_source`) & `agent_grants('review')` | `126 / 126` | `126 / 126` | **PASS** |
| Owner reviews (`grant_id IS NULL`, `authority='{"sourceGrantIds":[]}'`) | `60,205 / 60,205` | `60,205 / 60,205` | **PASS** |
| Reviews pinned to non-V3 version (`reviewOnNonV3Count`) | `0` | `0` | **PASS** |

### 3.2 Stage / Channel / Outcome / Peak Slice Cross-Check vs `qa-b043-r3-loadtest-report.json`

**Total Report Deviations: `0`**

| Mutually Exclusive Bucket | Channel(s) | New Reviews | `supported` | `unverified` | Report Reference | Delta |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `warmup` (isolated) | `http` | `1,885` | `1,257` | `628` | Isolated warmup pool | `0` |
| `c50` (formal HTTP) | `http` (`8,717`) + `http-delegated` (`120`) | `8,837` | `5,891` | `2,946` | `8,837` (`5,891` / `2,946`) | `0` |
| `c200` (formal HTTP) | `http` | `8,729` | `5,819` | `2,910` | `8,729` (`5,819` / `2,910`) | `0` |
| `c500` (formal HTTP) | `http` | `8,528` | `5,686` | `2,842` | `8,528` (`5,686` / `2,842`) | `0` |
| `c1000` (formal HTTP) | `http` | `32,079` | `21,386` | `10,693` | `32,079` (`21,386` / `10,693`) | `0` |
| `cross-channel` (`c500` + `c1000`) | `cli` (`2`) + `cli-delegated` (`6`) | `8` | `6` | `2` | `crossChannelInterleave` (`4 + 4`) | `0` |
| `burst` | `dual-proc` | `4` | `4` | `0` | `dualProcessBurst` | `0` |
| `post-load` | `http` | `1` | `0` | `1` | `recovery` | `0` |
| **Total New Reviews** | **All** | **`60,071`** | **`40,049`** | **`20,022`** | **`60,071`** | **`0`** |

- **`c1000` Peak Persistence Span Verification (from SQLite `messages.created`)**:
  - `firstNewReviewIso`: `2026-12-22T08:15:53.551Z` (exact ms match to report)
  - `lastNewReviewIso`: `2026-12-22T08:16:53.676Z` (exact ms match to report)
  - `activeSpanSec`: **`60.125s`** (`>= 60.0s`, exact match to report)
  - `per10sSlices` initiation sum: `5,791 + 5,343 + 5,315 + 5,289 + 5,244 + 5,097 = 32,079` (`21,386 supported` + `10,693 unverified`, `0` deviation)
  - Independent SQLite `createdAt` commit counts per 10s window: `[5,055, 5,395, 5,172, 5,491, 5,037, 5,929]` (sum `= 32,079`, continuous persistence across all 6 windows, `min = 5,037/10s`, `0` stall windows; boundary offset vs initiation buckets reflects P50 `1.388s` end-to-end commit latency at 1,000 concurrency).

### 3.3 Explicit Edits 1-to-1 Verification (`11 / 11` Verified: `9` Owner + `2` Delegated)

Every edit in `client-edits-ledger.jsonl` (`11`) and `b043-success.jsonl` (`11`) matched SQLite `revisions`, `versions`, `files`, `progress`, `receipts`, and `messages` 1-to-1 with **`0` SHA-256 mismatches**, **`0` field mismatches**, verbatim UTF-16 slice splice `V4 = V3[0..start] + msg.text + V3[end..]`, verified 10-tuple `literal: true` `inputHash`, verified `keyHash`, verified `grantIdHash` on both delegated edits (`writer`, absent on all 9 owner edits), `engine='direct'`, `call_id IS NULL`, and **`0` `agent_calls` bindings**:

| # | Stage | Channel | Actor | Delegated | Task ID | Version ID (V4) | Receipt ID | V4 Body SHA-256 (prefix) |
| ---: | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `c500` | `http` | `a` | No | `ref-redacted` | `ref-redacted` | `ref-redacted` | `a22d13f830a782a8…` |
| 2 | `c500` | `http` | `a` | No | `ref-redacted` | `ref-redacted` | `ref-redacted` | `cd56fde52ca6d67f…` |
| 3 | `c500` | `http->cli` | `a` | No | `ref-redacted` | `ref-redacted` | `ref-redacted` | `e7802688ee360bbd…` |
| 4 | `c500` | `http` | `a` | No | `ref-redacted` | `ref-redacted` | `ref-redacted` | `93f92c5b8185cce2…` |
| 5 | `c500` | `http-delegated` | `writer` | **Yes** (`grantIdHash` OK) | `ref-redacted` | `ref-redacted` | `ref-redacted` | `dea7830946d6dccd…` |
| 6 | `c1000` | `http` | `a` | No | `ref-redacted` | `ref-redacted` | `ref-redacted` | `0f737b5832b42b55…` |
| 7 | `c1000` | `http` | `a` | No | `ref-redacted` | `ref-redacted` | `ref-redacted` | `aee761be02ef67b9…` |
| 8 | `c1000` | `http->cli` | `a` | No | `ref-redacted` | `ref-redacted` | `ref-redacted` | `162c8ce9a8d82f31…` |
| 9 | `c1000` | `http` | `a` | No | `ref-redacted` | `ref-redacted` | `ref-redacted` | `d769a6c8863bb25e…` |
| 10 | `c1000` | `http-delegated` | `writer` | **Yes** (`grantIdHash` OK) | `ref-redacted` | `ref-redacted` | `ref-redacted` | `3b68369fb1c20868…` |
| 11 | `burst` | `dual-proc` | `b` | No | `ref-redacted` | `ref-redacted` | `ref-redacted` | `bce039576b793b3d…` |

### 3.4 Zero Drift, Zero Historical Tampering, Zero Orphans & Preview/Cancel Zero-Write Audit

- **Pure-Review Version Drift**: **`0`** across all `300/300` non-`explicit_edit` tasks (strictly 3 versions each); `9/9` unedited `explicitEditPool` tasks also strictly at 3 versions; only the `11` confirmed explicit-edit tasks are at 4 versions.
- **Seeded Historical Version Integrity**: **`0`** SHA-256 / byte-length / filename / note mismatches across all `960/960` baseline versions (`320 × 3`).
- **Finals Pinned to V3**: **`320 / 320`** tasks pinned to V3 (`finalsNotV3 = 0`), byte-identical to `b043-audit-before.json`.
- **Review Receipts with Non-Null Version**: **`0`** across all `60,331` review receipts.
- **Orphan & Consistency Checks**: `orphanReviewReceipts=0`, `orphanReviseReceipts=0`, `orphanReviewMessages=0`, `orphanReviewReplyMessages=0`, `orphanReviseMessages=0`, `orphanAgentCalls=0`, `nonReviewAgentCalls=0`, `badProgressTasks=0`, `dupActorReqKeyInReceipts=0`, `moveReceiptCount=0`, `movedMessagesCount=0`, `noteDigestMismatches=0`, `selfApprovalViolations=0`.
- **`revision_previews` Zero-Business-Write Accounting (`5,144` rows total)**:
  - `5,003` `cancelled` (`value_digest IS NULL`, `expires = 9007199254740991` post-preview cancel sentinel)
  - `139` `superseded` (`value_digest IS NULL`, `expires < 0`)
  - Combined terminated previews: `5,003 + 139 = 5,142` (exact match to `report.totals.cancelledPreviewsCount = 5142`)
  - `2` `pending` unconfirmed previews on tasks `ref-redacted` (`c500`) and `ref-redacted` (`c1000`): both belong to the `delegated_literal_confirm_and_pre_confirm_revoke` test where the owner revoked the `revise` grant (`revoked=1`) prior to confirm, causing confirm rejection with `0` edits committed (both tasks strictly at 3 versions).
  - Collisions between `revision_previews` and committed `receipts` on `(actor, request_key)`: **`0`**; business writes from previews/cancellations: **`0`**.

### 3.5 Conservation of Row Deltas Across All 22 Tables (`b043-audit-before.json` -> Post-Load DB)

All `16/16` append-only/immutable core table prefix hashes matched `b043-audit-before.json`, and all `22/22` tables satisfied exact row delta conservation (`failures = 0`):

| Table | Before | After | Actual Delta | Expected Delta | Prefix / History Check |
| --- | ---: | ---: | ---: | ---: | --- |
| `approvals` | 2,610 | 2,610 | `0` | `0` | Hash identical |
| `assistants` | 0 | 0 | `0` | `0` | Hash identical |
| `draft_actions` | 320 | 320 | `0` | `0` | Hash identical |
| `files` | 960 | 971 | `+11` | `+11` | Prefix hash identical |
| `grants` | 2,610 | 2,610 | `0` | `0` | Exact `+8` `revoked: 0 -> 1` (`2 -> 10`), `2,602` byte-identical |
| `identities` | 5 | 5 | `0` | `0` | Hash identical |
| `messages` | 4,040 | 124,204 | `+120,164` | `+2×(60,071+11)` | Prefix hash identical |
| `progress` | 2,880 | 2,891 | `+11` | `+11` | Prefix hash identical |
| `receipts` | 3,460 | 63,542 | `+60,082` | `+60,071+11` | Prefix hash identical |
| `reviews` | 260 | 60,331 | `+60,071` | `+60,071` | Prefix hash identical |
| `revision_jobs` | 0 | 0 | `0` | `0` | Hash identical |
| `revisions` | 0 | 11 | `+11` | `+11` | Prefix hash identical |
| `sessions` | 2 | 2 | `0` | `0` | Both `expires=0` tombstones intact |
| `site` | 1 | 1 | `0` | `0` | Hash identical |
| `tasks` | 320 | 320 | `0` | `0` | Hash identical |
| `versions` | 960 | 971 | `+11` | `+11` | Prefix hash identical |
| `revision_previews` | 0 | 5,144 | `+5,144` | `+5,144` (`5,003` canc + `139` sup + `2` rev-pend) | 0 business writes |
| `agent_history` | 0 | 0 | `0` | `0` | `STRICT` intact |
| `agent_consent` | 2 | 2 | `0` | `0` | `a`/`b` gen=1 & `agent_id` hash unchanged |
| `agent_grants` | 136 | 136 | `0` | `0` | All `136` `review` grants intact |
| `agent_calls` | 260 | 60,331 | `+60,071` | `+60,071` | `60,331/60,331` `review`/`completed`; 260 baseline immutable |
| `agent_approvals` | 0 | 0 | `0` | `0` | `STRICT` intact |

- **Exact 8 Newly Revoked Grants (`grants.revoked: 0 -> 1`, 1-to-1 with `b043-success.jsonl`)**:
  - `6` `review_source` grants from `crossChannelInterleave` (`c500`: `de40325d`, `627db401`, `25468611`; `c1000`: `98c440e5`, `2c6f03c4`, `5c30df93`)
  - `2` `revise` grants from `delegated_literal_confirm_and_pre_confirm_revoke` (`c500`: `30bdb1de`; `c1000`: `68be9376`)
  - Plus `2` pre-existing baseline revoked `review_source` grants (`8a04931b`, `fe4ded83`) = `10` total `revoked=1`.

---

## 4. Independent Strict-Mode Re-Run of `tests/b043-audit.ts` CLI

Executed strictly without `--legacy-journal` from `cwd=../../b04-3-bb0c52de-r3-macmini/repo-qa-loadtest`:

```sh
node tests/b043-audit.ts \
  ../../b04-3-bb0c52de-r3-macmini/site-qa-b043-r3-loadtest/site.sqlite \
  ../../b04-3-bb0c52de-r3-macmini/loadtest-evidence/b043-audit-before.json \
  ../../b04-3-bb0c52de-r3-macmini/loadtest-evidence/b043-success.jsonl
```

- **Exit Code**: `0` (`stderr`: `""`, elapsed `5.142s`)
- **Exact Match to `b043-audit-after-summary.json`**: `true` (`integrity="ok"`, all 16 core counts identical, `reviewsLen=60331`, `editsLen=11`, `versionsLen=971`)
- **Additional Verified Strict-Mode Metadata**:
  - `schemaVersion=9`, `journalMode="wal"`, `legacyJournalProvenance=[]`
  - `previews`: `pending=2, generating=0, unknown=0, unchanged=0, failed=0, cancelled=5003, superseded=139`
  - `agentNetwork`: `history={0,0}`, `consentCount=2`, `grantCount=136`, `calls={completed: 60331, all other states: 0}`, `approvals={present: true, count: 0}`

---

## 5. Verification of All 14 Sealed Suite C Invariants (`INV-01`..`INV-14`)

| Invariant | Title | Status on Loadtest WAL DB | Summary Evidence & Boundary Notes |
| --- | --- | --- | --- |
| `INV-01` | Zero app import & read-only isolation | **PASS** | `0` non-`node:*` imports; dual `readOnly:true` + `sqlite3 -readonly`; pre/post SHA-256 byte-identical across all 4 site files; `0` `*.token` files. |
| `INV-02` | Default WAL & structural integrity | **PASS** | 4 report checkpoints + independent dual read-only check: `wal`, `user_version=9`, `integrity_check=ok`, `foreign_key_check=[]`, exact 22 tables. |
| `INV-03` | Client unique ledger vs SQLite 1-to-1 bijection | **PASS** | `260 + 60,071 = 60,331` reviews (`missing=0, extra=0, fieldMismatch=0`); `11/11` edits 1-to-1; `5,144` previews produced `0` business writes. |
| `INV-04` | Review triad atomicity & zero-version receipts | **PASS** | `+60,071 reviews / +60,071 agent_calls / +60,082 receipts / +120,164 messages`; `reviewReceiptsWithVersion=0`; `0` duplicate materials; `0` orphans. |
| `INV-05` | Zero pure-review version drift & finalized drift | **PASS** | `300/300` non-edit tasks at V3 (`pureReviewVersionDrift=0`); `320/320` finals pinned to V3; `60,331/60,331` reviews pinned to V3. |
| `INV-06` | Historical version & file byte immutability | **PASS** | `960/960` seeded historical versions/files SHA-256 identical (`historicalByteMismatches=0`); `11/11` V4 bodies match verbatim UTF-16 splice. |
| `INV-07` | Selection UTF-16 anchor & frozen slice consistency | **PASS** | `60,331/60,331` reviews valid UTF-16 surrogate bounds & exact excerpt / `bodyDigest` match, `0` drift to V4. |
| `INV-08` | Independent semantic recomputation & answer consistency | **PASS (Loadtest C-Stub Boundary)** | **Protocol/Stub Contract**: `60,331/60,331` (`0` mismatches) match `contextDigest`, `outputDigest`, `answerHash`, `citations`, and `qa-claude-stub.c` deterministic rules (`materials=[] <=> unverified/[]`; `materials.length>=1 <=> supported/[0]`). **Honest Semantic Boundary Disclosure**: Per `loadLayerBoundary.notMeasured`, the loadtest intentionally uses a non-semantic C protocol stub (not Claude LLM). When evaluated against the real-LLM F52 Suite C semantic rubric, `45,273` rows align and `15,058` rows show expected C-stub deltas (`7,610` `功能说明`-only non-launch, `2,585` `验证通过`-only launch, `2,483` `验证通过+功能说明` launch, `2,379` `功能说明`-only launch, `1` `上线记录` non-launch). Real-LLM F52 semantic fidelity is certified outside this C-stub loadtest. |
| `INV-09` | Material snapshot digest & ownership integrity | **PASS** | All `60,331` reviews verified same-task same-owner note provenance, note receipt `request_digest=fingerprint(task,text)`, `created<=review.created`, `0` moved/unauthorized materials, valid deduped citations. |
| `INV-10` | Grants & approvals zero self-approval & timeline | **PASS** | `selfApprovalViolations=0`; `126/126` delegated reviews bound to approved grants + `agent_grants('review')`; `2/2` delegated edits bound to approved `revise` grants; `8` newly revoked grants left `0` post-revoke writes. |
| `INV-11` | Staged aggregation, warmup isolation & persistence | **PASS** | `warmup (1,885)` isolated from `c50/c200/c500/c1000` (`58,173` formal HTTP) + `cross-channel (8)` + `burst (4)` + `post-load (1)` = `60,071` (`0` deviations); `c1000` span `60.125s >= 60s`; all 6 10s DB windows persisted `5,037–5,929` reviews/window. |
| `INV-12` | Three-channel equivalence & idempotent replay | **PASS** | `0` duplicate `(actor, request_key)` in `receipts`; HTTP/CLI/MCP cross-channel reviews (`8`) & edits (`2 http->cli`) & dual-process burst same-key review/conflict confirmed in DB with `0` extra writes. |
| `INV-13` | Cold-cut 3-class DB audit matrix | **PASS (`DB-CLASS-C` Scope)** | This site is a clean fresh `DB-CLASS-C` database (`0` errors, `0` legacy history rows, strict mode exit `0`). `DB-CLASS-A` (legacy-fault cold-cut) and `DB-CLASS-B` (8× fault-injection tamper matrices) are separate offline fixtures outside this read-only site. |
| `INV-14` | Zero outbound, anti-Oracle & secret redaction | **PASS** | `serverOutboundEvents=0`, `0` `*.token` files, `0` secret/token/credential hits in `r3-rev6-evidence/` (all raw digests/keys hashed or redacted). |

---

## 6. Cleanup & Redaction Verification

- Residual background processes from this audit: **`0`**
- Residual `lsof` locks on `site-qa-b043-r3-loadtest/`: **`0`**
- Secret/credential scan hits in `r3-rev6-evidence/`: **`0`**
- Post-audit `shasum -a 256 -c pre-audit-site-sha256.txt`: **`4 / 4 OK`** (byte-identical)
