# B04.3 R5 Independent QA Report — `r5-rev3` (`98e7166a`)

**Verdict: PASS (0 blocking defects within `r5-rev3` scope)**

| Field | Value |
|---|---|
| Reviewer | `r5-rev3` (independent QA worker) |
| Model / Effort | Gemini Neon XHigh (`gemini-4-neon / xhigh`) |
| Target Commit | `98e7166a190db83f119c0b7f0bfc030d76882893` |
| Target Tree | `4e427e5c3beb69a765ab4fac8a7d4884449893ff` |
| Parent Commit | `dd954b9c35d72544563328d7d019c53a86775b08` |
| Runtime | macOS (Mac mini), Node `v24.23.0`, pnpm `10.34.9`, `127.0.0.1` (`PORT=0`), synthetic data only |
| Agent Stub Boundary | `sandbox-exec -p '(version 1) (allow default) (deny network*)'` protocol stub + inert `exit 1` auth helper |
| Raw Evidence Files | `part2-s9-compat.json`, `part3-wal-drain-fault.json`, `part4a-x04-x05-x19-y07-grants.json`, `part4b-t10-lb08b.json`, `r5-rev3-summary.json` |

---

## Code Review (`dd954b9c..98e7166a` within `r5-rev3` Scope)

Diff reviewed within `r5-rev3` scope: `src/revision.ts` (`+21/-5`), `tests/b043-audit.ts` (`+76/-10`), `tests/b043-feedback.test.ts` (`+103`). (Note: offline negative audit tests `tests/b042-audit*` / `tests/b043-audit-semantics.test.ts` are verified by `r5-rev5`; UI `web/Review.tsx`, `web/SelectionReply.tsx`, `tests/b043-consent.browser.ts` are verified by the browser reviewer.)

## Standards

Documented sources checked: `AGENTS.md`, `team/QA.md`, `team/当前任务.md`, TypeScript strict checks (`pnpm check` exit 0), zero local semantic rules, and `tests/b043-audit.ts` zero-app-imports rule.

- **Hard violations (documented standards)**: **0**.
  - `src/revision.ts` keeps a surgical diff (`+21/-5`), adds zero local semantic classifiers or external dependencies, and extracts `rewriteContext(d)` so `recordCall`, failed-replay verification, and `requestCandidate` share the canonical context payload.
  - `tests/b043-audit.ts` preserves zero app imports, keeps `audit()` read-only, and introduces `auditDatabase(db, ...)` with safe transaction ownership (`started = !db.isTransaction` + `ROLLBACK` in `finally`).
  - `tests/b043-feedback.test.ts` drives formal `production(t)` + sandboxed protocol stub + 3-channel `connect()` with zero internal shortcuts.
- **Smell baseline (Fowler _Refactoring_ ch.3 — judgement calls, non-blocking)**:
  1. *Possible Duplicated Code (minor)* — `tests/b043-audit.ts` (`delta()`, lines 3821–3827) reconstructs `taskOwners` from `after.versions` and `after.grants`, paralleling SQL-backed `taskOwners` construction in `auditDatabase()`. Justified because `delta()` operates solely on serialized `Baseline` JSON without a SQLite handle.
  2. *Possible Dense Guard Condition (minor)* — `src/revision.ts` (lines 410–422) packs 18 column checks across `plan`, `job`, `call`, and `agent_approvals` into three consecutive `if (...) return denied` guards. Clear, fail-closed, and easy to audit line-by-line.

**Standards summary**: 0 hard violations, 2 minor non-blocking smell observations (worst: duplicated JSON `taskOwners` map reconstruction in `tests/b043-audit.ts`).

## Spec

Spec sources: `team/当前任务.md` (R4-04, R4-02), `B04.3-R5-交验清单.md`, `B04.3-QA-合并版补充核验.md`.

- **Missing requirements**: **0**.
- **Scope creep**: **0**.
- **Incorrect implementations**: **0**.
  - **R4-04 (`src/revision.ts`)**: Live access (`access`), session binding (`call.session_digest` & `plan.session_digest === slot(token, d)`), task/head (`locate`, `job.expected`), grant/epoch/fingerprint/authority/context, empty slot (`plan.value_digest === ''`), and zero output/approval (`output_digest/proposal/preview_id/receipt/expires/citations IS NULL` and no `agent_approvals`) are all verified before bypassing `permission()`. Completed `clarify` and `unchanged` rewrite rows replay original feedback across consent off/on/cold-restart without respawning; cancelled (`MAX`), superseded (`-expires`), consent-revoked (`MAX - 2`), in-flight disconnect, head advance (`stale`), changed instruction (`conflict`), wrong session (`forbidden`), and revoked grant (`forbidden`) all preserve their exact original boundaries.
  - **R4-02 clean-site compatibility (`tests/b043-audit.ts`)**: `verifyConsentRevokedPreviews` and `verifyPreviewHistory` require `ownerConsent.generation > call.generation` (or `afterConsent.generation > beforeConsent.generation`) only when a `MAX - 2` (`consent_revoked`) rewrite had output or an approval, preserving valid in-flight same-generation disconnects and legacy `bb0c52de` `MAX` rows.

**Spec summary**: 0 missing requirements, 0 scope creep, 0 incorrect implementations (worst: none within `r5-rev3` scope).

---

## Scope 1: Baseline Integrity, Build & Built-in Suites

### Exact Git Blob SHA-1 Integrity (Pre-Run & Post-Run)

| Copy | Commit | Expected Files | Actual Files | Pre Diffs | Post Diffs |
|---|---|---:|---:|---:|---:|
| `repo-r5-rev3` | `98e7166a` | 143 | 143 | 0 | 0 |
| `repo-legacy-91782fd5` | `91782fd5` | 46 | 46 | 0 | 0 |
| `repo-legacy-ed2c703e` | `ed2c703e` | 71 | 71 | 0 | 0 |
| `repo-legacy-4a2460d3` | `4a2460d3` | 96 | 96 | 0 | 0 |
| `repo-legacy-bb0c52de` | `bb0c52de` | 139 | 139 | 0 | 0 |
| `repo-legacy-dd954b9c` | `dd954b9c` | 140 | 140 | 0 | 0 |

### Build & Built-in Test Suites (`GIT_DIR=.../git-mirror.git GIT_WORK_TREE=.../repo-r5-rev3`)

- `pnpm check` (`tsc --noEmit`): **PASS (exit 0)**
- `pnpm build` (`pnpm check && vite build`): **PASS (exit 0)** (dist cleaned before finish)
- Built-in suites: **23/23 files, 261/261 tests PASS, 0 failures**

| Suite | Pass | Fail | Exit |
|---|---:|---:|---:|
| `tests/b02-upgrade.ts` | 1 | 0 | 0 |
| `tests/b03-upgrade.ts` | 1 | 0 | 0 |
| `tests/b041-upgrade.ts` | 1 | 0 | 0 |
| `tests/b042-upgrade.ts` | 1 | 0 | 0 |
| `tests/b043-completed-upgrade.ts` | 52 | 0 | 0 |
| `tests/b043-confirm-upgrade.ts` | 3 | 0 | 0 |
| `tests/b043-recovery-upgrade.ts` | 50 | 0 | 0 |
| `tests/b043-upgrade.ts` | 1 | 0 | 0 |
| `tests/wal-legacy-upgrade.ts` | 2 | 0 | 0 |
| `tests/b042-smoke.ts` | 1 | 0 | 0 |
| `tests/wal.test.ts` | 25 | 0 | 0 |
| `tests/wal-shutdown.test.ts` | 3 | 0 | 0 |
| `tests/fault.test.ts` | 3 | 0 | 0 |
| `tests/b043-read-lock.test.ts` | 2 | 0 | 0 |
| `tests/b03-recovery.test.ts` | 14 | 0 | 0 |
| `tests/b041-recovery.test.ts` | 11 | 0 | 0 |
| `tests/b042-recovery.test.ts` | 7 | 0 | 0 |
| `tests/b043-extra-recovery.test.ts` | 11 | 0 | 0 |
| `tests/b043-recovery.test.ts` | 10 | 0 | 0 |
| `tests/b043-job-ledger.test.ts` | 9 | 0 | 0 |
| `tests/network-renew.test.ts` | 12 | 0 | 0 |
| `tests/b043-feedback.test.ts` | 3 | 0 | 0 |
| `tests/b043-cancel.test.ts` | 38 | 0 | 0 |

---

## Scope 2: Real Schema-9 Compatibility (`bb0c52de -> 98e7166a` & `dd954b9c -> 98e7166a`)

Evidence: `part2-s9-compat.json`.

1. **Real `bb0c52de -> 98e7166a`**:
   - Built genuine `bb0c52de` site containing user-cancelled (`bb-k-cancel`), owner-denied delegated (`bb-k-deny`), and consent-disabled (`bb-k-dis`) rewrite rows; direct SQLite inspection confirmed all 3 rows stored `value_digest = NULL` and `expires = 9007199254740991` (`MAX`).
   - Cold-opened on `98e7166a` and tested across **HTTP, CLI, and stdio MCP** before re-enable, after re-enable, and after cold restart (**108** 3-channel assertions):
     - All 3 rows stayed closed (`422 clarify` on preview/confirm, `200 cancelled` on cancel and `revision.status` — no fabricated `stale`/`disconnected` cause).
     - `0` agent spawns, `0` deliveries, `expires` unchanged at `MAX`.
   - `tests/b043-audit.ts` CLI (`exit 0`) and direct `audit()` API both passed cleanly.
2. **Real `dd954b9c -> 98e7166a`**:
   - Built genuine `dd954b9c` site containing `MAX` user-cancelled (`dd-k-cancel`), `MAX` owner-denied (`dd-k-deny`), `MAX - 2` (`9007199254740989`) owner & delegated consent-disabled (`dd-k-sup2-maxm2`, `dd-k-del-dis`), superseded negative `-expires` (`dd-k-sup1`), already-failed `clarify` (`dd-k-clarify`), owner `unchanged` (`dd-k-unchanged`), delegated `unchanged` (`dd-k-del-unch`), and wall-clock `continue`/`shorten` rows.
   - Reproduced parent `dd954b9c` R4-04 bug directly on `dd954b9c` before upgrade (`clarify` and `unchanged` returned `503 disconnected` after consent toggle).
   - Cold-opened on `98e7166a`, toggled consent off, toggled consent back on, cold-restarted, and revoked delegated unchanged grant (**231** 3-channel assertions across HTTP/CLI/MCP):
     - `clarify` replayed `422 clarify`; owner `unchanged` replayed `200 readonly` (`文字没有变化，未生成新版。请另选逐字替换并写出不同的新句。`); delegated `unchanged` replayed `422 clarify` and returned `403 forbidden` after grant revoke (R4-04 verified).
     - `MAX` rows remained `422 clarify` / status `200 cancelled`; `MAX - 2` rows remained `503 disconnected` / status `409 stale`; superseded `-expires` remained `409 stale`.
     - Verified all `3` non-null `agent_calls.expires` and `3` `agent_approvals.expires` retained genuine wall-clock timestamps (never `MAX`/`MAX - 2`).
     - `0` agent spawns across all replays.
   - Clean `tests/b043-audit.ts` passed via CLI (`exit 0`), direct `audit()`, and direct `auditDatabase()` with matching counts.

---

## Scope 3: Default WAL Lifecycle, Races, `>2MB` WAL, `SIGKILL`, `keep-alive` Drain & 6-Op Rollback

Evidence: `part3-wal-drain-fault.json`.

- **Standard & Special-Char Paths**: Both `standard-site` and `site #1? 中文 & (测试) [WAL]` initialized and opened in `wal`, `user_version = 9`, exact `22` tables, `integrity_check = ok`, `foreign_key_check = 0`, and passed cold 3-channel replay (`0` spawns).
- **16 Dual-Process First-Start Upgrade Races**:
  - 8 rounds schema-6 DELETE (`ed2c703e`) + 8 rounds schema-7 WAL (`4a2460d3`) with 2 simultaneous `98e7166a` server launches per round.
  - Result: **16/16 PASS**, strictly `1` `before-*.sqlite` backup per round, `0` `.partial` files total, and **16/16 backups independently restored and verified readable on their original legacy release**.
- **`>2MB` Active Uncheckpointed WAL Upgrade + Rollback**:
  - Generated `2,377,272`-byte (`>2MB`, 27 notes) uncheckpointed `site.sqlite-wal` on `4a2460d3` under pinned read snapshot -> upgraded cleanly on `98e7166a` (`schema=9`, `mode=wal`, all 27 notes intact, `1` backup) -> isolated rollback restored and verified on `4a2460d3` (`schema=7`, `integrity=ok`, all 27 notes preserved).
- **Long-Read Snapshot Isolation & `SIGKILL` Recovery**:
  - Held read-only WAL transaction saw stable snapshot (`snapBefore=1`, `snapDuring=1`, `snapAfter=2`) while concurrent writes committed.
  - Mid-tx `SIGKILL` rolled back uncommitted task completely; post-commit `SIGKILL` (`568,592`-byte WAL) recovered cleanly with identical cold 3-channel replay (`0` spawns).
- **HTTP/1.1 `keep-alive` `SIGTERM`/`SIGINT` Drain & 12 Early Signal Trials**:
  - Tested all 4 matrix combinations (`node src/server.ts` and `pnpm start` × `SIGTERM` and `SIGINT`) using `Expect: 100-continue` + idle keep-alive socket + pipelined & fresh post-signal writes:
    - All 4 exited with `code = 0, signal = null`, emitted `Connection: close`, completed `1` accepted in-flight `200` response, committed `0` post-signal writes, and left `integrity_check = ok`.
  - **12/12 early signal trials** (6 `SIGTERM` + 6 `SIGINT`, staggered `0–125ms`) terminated cleanly with **0 hangs** and `integrity_check = ok`.
- **6-Op Write-Receipt Failure Atomic Rollback**:
  - Injected `BEFORE INSERT ON receipts` abort trigger for `save`, `organize`, `review`, `revise:confirm`, `continue:confirm`, `shorten:confirm`:
    - All 6 returned `503 unavailable` with **`0` net business delta** across all 9 business tables.
    - After dropping fault, all 6 recovered on identical `requestKey` with `200 OK` and exact spawn counts (`save`: `0`, `organize`/`review`/`revise:confirm`/`continue:confirm`/`shorten:confirm`: `1` total end-to-end spawn each).

---

## Scope 4: `X04`, `X05`, `X19`, `T10-02`, `LB-08b`, `Y07` & Legacy Grants

Evidence: `part4a-x04-x05-x19-y07-grants.json`, `part4b-t10-lb08b.json`.

- **`X04` / `X05`**:
  - Programmatic scan across `src/`, `packages/contracts/`, and audit tools (`b02-audit.sql`, `b03-audit.ts`, `b041-audit.ts`, `b042-audit.ts`, `b043-audit.ts`): **`0` legacy casualization dictionary hits**.
  - Real `91782fd5` (schema 4) and `99253dd4` (schema 5) V3-selection/V5-head/V6-delivery sites + real schema-8 tree `d7b1c1d8`:
    - Direct upgrades `4->9`, `5->9`, `8->9`: **PASS** (`4->9`/`5->9` derived `revision_jobs.expected = V5`, cold 3-channel replay PASS, CLI & API audit PASS).
    - Multi-hop upgrades `4->6->9`, `4->7->9`, `4->6->7->9`: **PASS** (existing `NULL` `revision_jobs.expected` preserved without inference; CLI & API audit PASS with `--legacy-witness` + `--legacy-deliveries`).
    - Broken-chain rollbacks (`4->9`, `5->9` with tampered V6 prefix): **PASS** (rejected, rolled back cleanly, schema remained `4`/`5`, `integrity = ok`).
    - Clean 4-row witness matrix (CLI + direct API on `4->6->7->9`):
      - Row 1 (valid witness + deliveries): CLI `exit 0`, API PASS, DB byte-identical.
      - Row 2 (missing witness / pre-delivery V5 backup / missing deliveries): CLI `exit 1`, API `insufficient_evidence`.
      - Row 3 (wrong-site backup / corrupt witness file): CLI `exit 1`, API `witness_invalid`.
      - Row 4 (in-selection 1-char edit, full middle edit, out-of-selection edit): CLI `exit 1`, API `audit_conflict`.
    - Canary sandboxed stub: **`0` spawns**.
- **`X19` Real `4a2460d3` Pending Recovery**:
  - Verified both `owner` and `delegated` (`writer`) pending jobs: `revision_recovery` present (`source_schema = 7`), `revision.status` did not bind (`0` lookups), competing session rejected `403 forbidden` on preview/confirm/cancel, single delivery (`versions = 2`, `agent_calls = 0`, `agent_approvals = 0`), cold 3-channel replay PASS.
- **`T10-02` (8/8 PASS)**:
  - Verified all 3 rows + BOTH physically indistinguishable early-v8 B cancellation paths (`Path 1a` pre-preview cancel vs `Path 1b` post-preview cancel, explicitly asserted identical v8 DB row snapshot `{mode:'replace', value_digest:null, expires:1797938450558, has_job:0}`):
    - Row 1 Path 1a & 1b: first A preview `200 preview` (1 lookup, 0 deliveries, old B unchanged -> confirm `200`, 1 delivery); already-issued A late confirm `409 stale` (4/4).
    - Row 2 (proven B accepted then cancelled, `MAX`): first A preview `409 stale` (0 lookups); already-issued A late confirm `409 stale` (2/2).
    - Row 3 (proven B cancelled before accept, `MAX - 1`): first A preview `200 preview` -> confirm `200`; already-issued A valid confirm `200 completed` (2/2).
- **`LB-08b` (144/144 Matrix + 30 Controls PASS)**:
  - All 4 real `4a2460d3` combos (`owner_unknown`, `owner_ready`, `delegated_unknown`, `delegated_ready`) × 6 rows × before/after binding × 3 channels (HTTP/CLI/MCP) = **144/144 assertions PASS** with `0` extra lookups, `0` spawns, and `0` DB table mutations on every rejection.
  - Note on Row 1 authorization precedence: switching `mode: 'replace'` (preserving exact delegated input digest) returns `409 conflict` on all 4 combos before & after binding; additionally adding `literal: true` returns `409 conflict` on owner and `403 forbidden` on delegated because `literal: true` alters `source_digest` beyond the delegated grant.
  - **30** `401`/`403` control assertions (invalid token `401`, wrong actor `b` `403`, revoked legacy grant `403`, unattested missing-preview v8 job without `revision_recovery` `403`) PASS across all 3 channels.
- **`Y07` Pre-Scope Single-Segment Owner `continue`/`shorten`**:
  - Both `continue` and `shorten` with single-segment `session_digest = digest(token)`: `preview` -> `409 stale`, `confirm` -> `409 stale`, other-session (`session.open` & actor `b`) `cancel` -> `403 forbidden`, owner-session `cancel` -> `200 cancelled`, already-delivered pre-scope receipt -> `200 completed` replay across all 3 channels (`0` spawns).
- **Legacy `4a2460d3` Valid & Expired Old Grants**:
  - All 10 valid & expired legacy grant cases (`submit`, `revise`, `continue`, `shorten`, `review` × valid/expired) rejected **`403 forbidden`** across HTTP/CLI/MCP (`0` spawns, `0` egress, `0` DB writes).
  - Delivered legacy `revise` receipt replayed `200 completed (replayed: true)` before revoke and returned **`403 forbidden`** immediately after `grant.revoke` across HTTP/CLI/MCP (**36** total 3-channel assertions, `0` spawns).

---

## Verification Boundary & Untested Scope

- **Deterministic Security/Persistence/Audit Proofs**: WAL lifecycle, multi-gen migrations/rollbacks, schema-9 compatibility, R4-04 replay, keep-alive drain, 6-op atomic receipt rollback, `X04`/`X05`/`X19`/`T10-02`/`LB-08b`/`Y07`, legacy grant isolation, and clean `b043-audit.ts` CLI/API parity — **ALL PASSED**.
- **Isolated Protocol Stub Verification**: Outermost CLI process boundary verified under macOS `sandbox-exec (deny network*)` + inert `exit 1` auth helper.
- **UNTESTED within `r5-rev3` scope**:
  - Real LLM semantic quality and real external authentication/billing (stubbed/no-network/no-key).
  - Offline/in-memory negative mutation audit suites for `R4-01`/`R4-02` (assigned to `r5-rev5`).
  - Browser UI `R4-03` verification (assigned to browser reviewer).
  - Exclusive `>=1,000`-concurrency `>=60s` load test and per-record load-ledger audit (assigned to resident QA).

---

## Cleanup & Post-Verification

- `repo-r5-rev3/dist` removed.
- All temporary sites, `*.token`, and `*.sqlite*` artifacts removed (`0` matches in `repo-r5-rev3` and `r5-rev3-evidence`).
- Exact Git blob SHA-1 post-check: `0 diffs` on `repo-r5-rev3` (`143/143`) and all 5 `repo-legacy-*` copies (`46`, `71`, `96`, `139`, `140`).
- Residual processes: `0`.
- Secret scan on `r5-rev3-evidence/`: `0` hits.
