# B04.3 R4 Independent Review Report — r4-rev3 (`dd954b9c`)

## 1. Review Metadata & Verification Boundaries

| Field | Value |
| --- | --- |
| **Reviewer** | `r4-rev3` (Independent QA Reviewer #3) |
| **Configured Model / Effort** | `gemini-4-neon` / `xhigh` (Gemini Neon XHigh; single-agent execution, no subagents spawned) |
| **Frozen Target Commit** | `dd954b9c35d72544563328d7d019c53a86775b08` |
| **Frozen Tree** | `1921e4d0b1dea46073bcf82791e8f6e00a3329e8` |
| **Unique Parent Commit** | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` |
| **Isolated Target Copy** | `../../b04-3-dd954b9c-r4-macmini/repo-r4-rev3` |
| **Read-Only Legacy Copies** | `repo-legacy-91782fd5` (schema 4), `repo-legacy-ed2c703e` (schema 6 DELETE), `repo-legacy-4a2460d3` (schema 7 WAL), `repo-legacy-bb0c52de` (schema 9 R3 parent), plus `git-mirror.git` (schema 5 `99253dd4`, schema 8 `d7b1c1d8`) |
| **Runtime Environment** | macOS (Mac mini), Node `v24.23.0`, pnpm `10.34.9`, `env.sh` sourced, loopback `127.0.0.1` only |
| **Test Double Boundary** | Synthetic data only; outer-boundary no-network/no-key protocol stubs wrapped with `/usr/bin/sandbox-exec -p '(version 1) (allow default) (deny network*)'` + inert auth helper (`exit 1`) |
| **Explicitly Untested / Out of Scope** | Real cloud/CLI authentication, real external LLM inference & semantic quality, real physical devices, 1,000-concurrency load test (handled by Resident QA) |
| **Overall Verdict** | **PASS** (0 product defects; 281/281 built-in tests + 4/4 independent verification scripts / 24/24 check groups passed; 0 canary spawns; 0 diffs) |

## 2. Executive Verdict Table

| Verification Item | Verdict | Independent Evidence |
| --- | --- | --- |
| **Scope 1 · Baseline Build & Built-in Suites** | **PASS** | `repo-r4-rev3` & 4 `repo-legacy-*` exact 0-diff SHA-1 match; `pnpm check` (rc=0), `pnpm build` (rc=0); 281/281 built-in tests pass (`113` upgrade+smoke, `33` wal/shutdown/fault/read-lock, `53` recovery, `21` job-ledger+network-renew, `61` audit-semantics+cancel) |
| **Scope 2 · `bb0c52de -> dd954b9c` Legacy `MAX` vs New `MAX - 2`** | **PASS** | Script 1 (`01-bb0c52de-to-dd954b9c-max-compat.ts`, 6/6 checks): real `bb0c52de` user-cancelled, owner-denied, and consent-disabled rows (all `MAX = 9007199254740991`) stay cleanly closed (`422 clarify` / status `cancelled`, 0 gen, 0 delivery, no fabricated cause) across HTTP/CLI/MCP before & after re-enable; new `dd954b9c` consent-disable writes `MAX - 2 = 9007199254740989` on `revision_previews` only while preserving genuine wall-clock `expires` in `agent_calls` & `agent_approvals` and leaving prior explicit cancel (`MAX`) and supersession (`-expires`) untouched; `b043-audit.ts` (CLI + direct API) validates mixed site & rejects 4/4 tamper vectors as `audit_conflict` |
| **Scope 3 · Default WAL, Races, >2MB WAL, SIGKILL, Drain & 6-Op Receipt Faults** | **PASS** | Script 2 (`02-wal-races-sigkill-drain-faults.ts`, 6/6 checks): standard & special-char (`site #1? 中文 & (测试) [WAL]`) paths -> `wal`, `user_version=9`, exact 22 tables, cold 3-channel persistence; 16/16 dual-process upgrade races (8 schema-6 DELETE + 8 schema-7 WAL) -> strictly 1 restorable backup/round, 0 `.partial`; 18.94 MB (`19,862,552` B > 2 MB) uncheckpointed WAL migrated & isolated rollback verified on `4a2460d3`; long-read snapshot isolation + mid-tx & post-commit `SIGKILL` recovery; HTTP/1.1 `keep-alive` `SIGTERM`/`SIGINT` drain on `node src/server.ts` & `pnpm start` (all exit 0, `Connection: close`, 0 post-signal writes) + 12/12 early signal trials (0 hangs); 6/6 write-receipt failure atomic rollbacks (`save`, `organize`, `review`, `revise:confirm`, `continue:confirm`, `shorten:confirm`) with 0 biz delta and 1-spawn retry recovery |
| **Scope 4 · X04 & X05 (Legacy Builtin Originals, Multi-Hop, Witness & Tamper Matrices)** | **PASS** | Script 3 (`03-x04-x05-legacy-originals.ts`, 7/7 checks): 0 dictionary hits across 23 `src/`+audit files; real `91782fd5` (schema 4) & `99253dd4` (schema 5) V6-from-V3 (`创作者中心` at exact UTF-16 `[9,12)` + `请于届时进行确认`) with V5 head; direct (`4->9`, `5->9`, `8->9`) & multi-hop (`4->6->9`, `4->7->9`, `4->6->7->9`) upgrades + cold 3-channel replay; 6/6 broken-chain rollbacks preserve schema-4 & readable backup; 4/4 witness matrix rows (CLI & direct API); 6/6 tamper vectors (`audit_conflict`); 0 canary spawns |
| **Scope 4 · X19 (Real `4a2460d3` Pending Recovery)** | **PASS** | Script 4 (`04-x19-t10-02-lb08b-y07-grants.ts`): owner & delegated pending jobs register provenance in `revision_recovery`, `revision.status` non-claiming, atomic first-preview session binding, competing session `403 forbidden`, cold confirm delivers V2 once, 3-channel replay, 0 canary spawns |
| **Scope 4 · T10-02 (3 Rows + Both Indistinguishable Paths)** | **PASS** | Script 4: all 8 combinations across Row 1 (both physically indistinguishable `pre-cancel` and `post-cancel` v8 paths: unissued `200 preview` + 1 lookup + cold confirm once; issued late confirm `409 stale`), Row 2 (proven accepted then cancelled -> `409 stale`, 0 lookup), Row 3 (proven cancelled before accept -> `200 preview` & `200 completed`), old `B` row strictly unchanged |
| **Scope 4 · LB-08b (4 Combos × 6 Rows × Before/After × 3 Channels)** | **PASS** | Script 4: 4 combos (`owner/delegated × unknown/ready`) × 6 rows × before/after binding × HTTP/CLI/MCP (144 matrix assertions + unauth `401` / other-actor `403` controls): exact error codes (`409 conflict`, `422 clarify`, `403 forbidden`, `409 stale`), 0 lookups/table mutations on errors, valid confirm delivers once, 0 canary spawns |
| **Scope 4 · Y07 (Pre-Scope Single-Segment Owner `continue`/`shorten`)** | **PASS** | Script 4: pending pre-scope single-segment `continue` & `shorten` refuse re-preview & confirm (`409 stale` across 3 channels), other session cancel `403 forbidden`, original session cancel `200 cancelled`, already-delivered receipts replay across 3 channels with 0 extra spawns |
| **Scope 4 · Legacy Expired vs Valid Old Grants** | **PASS** | Script 4: real `4a2460d3` valid old grants (`submit`, `revise`, `continue`, `shorten`, `finalize`) & expired old grant all rejected (`403 forbidden` across 3 channels) even with owner consent enabled on `dd954b9c`, 0 helper spawns, 0 egress, 0 writes; already-delivered old grant receipt replays across 3 channels and is denied (`403`) after `grant.revoke` |
| **Scope 5 · Cleanup, 0 Diffs, 0 Processes, 0 Secrets** | **PASS** | `repo-r4-rev3/dist` removed; 0 `*.token`/`*.sqlite*` in evidence/repos; 0 diffs on `repo-r4-rev3` + all 4 `repo-legacy-*` verified by exact Git blob SHA-1; 0 residual processes; 0 secret hits |

## 3. Detailed Verification Findings

### 3.1 Baseline Build & Built-in Storage/Upgrade/Recovery Suites
- Exact Git blob SHA-1 verification against `git-mirror.git`:
  - `repo-r4-rev3` vs `dd954b9c35d7`: 140 files, `missing=0 extra=0 modified=0` (`0_DIFFS`)
  - `repo-legacy-91782fd5` vs `91782fd5100d`: 46 files (`0_DIFFS`)
  - `repo-legacy-ed2c703e` vs `ed2c703e0c77`: 71 files (`0_DIFFS`)
  - `repo-legacy-4a2460d3` vs `4a2460d317e1`: 96 files (`0_DIFFS`)
  - `repo-legacy-bb0c52de` vs `bb0c52de2b5e`: 139 files (`0_DIFFS`)
- `pnpm check` exited `0`; `pnpm build` exited `0` (Vite 8.4.1 built `dist/` cleanly in 496ms).
- Built-in test suites (`GIT_DIR=git-mirror.git GIT_WORK_TREE=repo-r4-rev3`, logs `02-builtin-suites.log` & `07-builtin-audit-cancel.log`):
  - `tests/*-upgrade.ts tests/b042-smoke.ts`: **113 / 113 pass** (0 fail, 0 skipped, 59.2s)
  - `tests/wal.test.ts tests/wal-shutdown.test.ts tests/fault.test.ts tests/b043-read-lock.test.ts`: **33 / 33 pass** (0 fail, 0 skipped, 8.6s)
  - `tests/*-recovery.test.ts`: **53 / 53 pass** (0 fail, 0 skipped, 17.3s)
  - `tests/b043-job-ledger.test.ts tests/network-renew.test.ts`: **21 / 21 pass** (0 fail, 0 skipped, 22.1s)
  - `tests/b043-audit-semantics.test.ts tests/b043-cancel.test.ts`: **61 / 61 pass** (0 fail, 0 skipped, 31.3s)
  - **Total Built-in Suites**: **281 / 281 PASS (0 fail, 0 skipped)**.

### 3.2 NEW R4 Compatibility (`bb0c52de -> dd954b9c` Legacy `MAX` vs New `MAX - 2`)
Executed via `scripts/01-bb0c52de-to-dd954b9c-max-compat.ts` (log `03-bb0c52de-max-compat.log`):
1. **Real `bb0c52de` site creation**: Initialized with `repo-legacy-bb0c52de` `pnpm site:init` + `pnpm start` (schema 9, WAL, 22 tables). Created 4 closed `revision_previews` rows on `bb0c52de` — (a1) explicit owner cancel, (a2) delegated owner-denied, (b1) owner consent-disabled, (b2) delegated approved then consent-disabled — plus (b3) whole-draft `shorten` preview (`agent_calls.expires` = genuine wall-clock timestamp). Verified `bb0c52de` wrote `expires = 9007199254740991` (`MAX`) and `value_digest = NULL` for ALL 4 rewrite previews, and `dd954b9c`'s `tests/b043-audit.ts` (CLI & direct API) accepted the `bb0c52de` site cleanly (`exit 0`, `schemaVersion=9`).
2. **Cold-open on `dd954b9c`**: Opened the exact site via `repo-r4-rev3` `pnpm start` (no redundant `before-*` backup created). Verified across HTTP, CLI, and stdio MCP — BOTH while consent remained disabled AND after re-enabling consent (bumping `agent_consent.generation`) — that all 4 legacy `MAX` rows stay cleanly closed (`task.revise` preview/confirm -> `422 clarify`; `revision.status` -> `cancelled`; `task.revise` cancel -> `200 cancelled`), with **0 stub calls**, **0 deliveries**, **0 fabricated `disconnected` inference**, and `expires` still `9007199254740991`.
3. **Mixed `bb0c52de` + `dd954b9c` writes & consent-disable**: Created on `dd954b9c`: explicit cancel `c3` (`MAX`), superseded `c6` (`-expires`), active owner rewrite `c1`, active delegated approved rewrite `c2` (with genuine wall-clock `agent_approvals.expires`), and whole-draft `shorten` `c4` (with genuine wall-clock `agent_calls.expires`). After disabling consent on `dd954b9c`, re-enabling, and cold-restarting:
   - `c1` and `c2` stored `value_digest = NULL`, `expires = 9007199254740989` (`MAX - 2`) on `revision_previews` and returned `503 disconnected` for preview/confirm/cancel and `409 stale` for `revision.status` across all 3 channels.
   - `c2`'s `agent_approvals.expires` (`1797933222069`) and `c4`'s `agent_calls.expires` (`1797933222151`) preserved genuine wall-clock timestamps (`<= 8_640_000_000_300_000`).
   - Prior committed causes were immutable: `c3` stayed `MAX`, `c6` stayed `-expires`, and all 4 legacy `bb0c52de` rows stayed `MAX`.
4. **Audit validation & tamper negatives**: `tests/b043-audit.ts` validated the mixed site cleanly via both CLI (`exit 0`, `--history-only` `exit 0`) and direct `audit()` API, decoding legacy + explicit cancels as `post_preview`, new consent-disabled rows as `consent_revoked`, and `c6` as `superseded`. All 4 tamper vectors on isolated copies (`expires = MAX - 3`, `agent_approvals.expires = MAX - 2`, `agent_calls.expires = MAX - 2`, flipping owner-denied `bb0c52de` row to `MAX - 2`) failed deterministically with `audit_conflict` (exit `1`) on both CLI and direct API.

### 3.3 Default WAL Lifecycle, Races, >2MB WAL, SIGKILL, Keep-Alive Drain & Receipt Faults
Executed via `scripts/02-wal-races-sigkill-drain-faults.ts` (log `04-wal-races-sigkill-drain-faults.log`):
- **Default WAL lifecycle**: Both standard and special-character (`site #1? 中文 & (测试) [WAL]`) paths passed `pnpm site:init` (`wal`, `user_version=1`) -> `pnpm start` (`wal`, `user_version=9`, exact 22 tables, `integrity_check=ok`, `foreign_key_check=0`) -> cold restart + HTTP/CLI/MCP persistence and idempotent replay without redundant `before-*` backups.
- **Dual-process first-start upgrade races (16 rounds)**: 8 rounds on real schema-6 DELETE (`repo-legacy-ed2c703e`) + 8 rounds on real schema-7 WAL (`repo-legacy-4a2460d3`) with 2 simultaneous `dd954b9c` processes -> **16/16** converged cleanly to WAL schema 9, produced **strictly 1 restorable backup per round** (16 total), **0 `.partial` residue**, and 16/16 backups verified intact at their original schema.
- **Active uncheckpointed `>2MB` WAL migration & isolated rollback**: Built **18.94 MB** (`19,862,552` bytes) uncheckpointed `-wal` on real `repo-legacy-4a2460d3` (141 tasks) with a pinned reader preventing checkpoint -> migrated cleanly to `dd954b9c` (all 141 tasks intact, `wal`, schema 9, `integrity=ok`), and isolated rollback from the automatic `before-b043-confirm-*.sqlite` backup restored cleanly on real `repo-legacy-4a2460d3` (schema 7, 141 tasks readable over HTTP).
- **Long-read concurrency & dual `SIGKILL` recovery**: Held read-only snapshot isolated at V1 while 5 concurrent writes committed through V6, refreshed to V6 after reader commit; mid-tx `SIGKILL` inside a `BEFORE INSERT ON receipts` trigger rolled back uncommitted V7 cleanly; post-commit `SIGKILL` with `94,792` WAL bytes recovered V7 intact across HTTP, CLI, and stdio MCP.
- **HTTP/1.1 `Connection: keep-alive` graceful drain + early signals**:
  - `node src/server.ts` `SIGTERM`: exit `0`, `509ms`, `Connection: close`, 1/1 accepted `200`, 0 post-signal writes.
  - `node src/server.ts` `SIGINT`: exit `0`, `300ms`, `Connection: close`, 1/1 accepted `200`, 0 post-signal writes.
  - `pnpm start` `SIGTERM`: exit `0`, `320ms`, `Connection: close`, 1/1 accepted `200`, 0 post-signal writes.
  - `pnpm start` `SIGINT`: exit `0`, `301ms`, `Connection: close`, 1/1 accepted `200`, 0 post-signal writes.
  - Early signal trials (12 rounds, 6 `SIGTERM` + 6 `SIGINT` at 20–145ms): **12/12 exited cleanly, 0 hangs**, DB `integrity=ok`.
- **6-op write-receipt failure atomic rollback**: `save`, `organize`, `review`, `revise:confirm`, `continue:confirm`, `shorten:confirm` each rolled back to **exact 0 net business delta** across all 9 business tables on injected `BEFORE INSERT ON receipts` abort (`unavailable`), and each retried cleanly after removing the fault with **1 total stub spawn** for all 5 assisted operations.

### 3.4 X04, X05, X19, Y07, T10-02, LB-08b & Legacy Grants
Executed via `scripts/03-x04-x05-legacy-originals.ts` (log `05-x04-x05-legacy-originals.log`) and `scripts/04-x19-t10-02-lb08b-y07-grants.ts` (log `06-x19-t10-02-lb08b-y07-grants.log`):
- **X04 & X05**:
  - Static scan of all 22 `repo-r4-rev3/src/*.ts` files + `tests/b043-audit.ts`: **0** legacy casualization dictionary hits.
  - Real `91782fd5` (schema 4) and `99253dd4` (schema 5) built V6-from-V3 with V5 head for BOTH `创作者中心` selecting second `创作者` at exact UTF-16 `[9, 12)` AND `请于届时进行确认` (`[16, 24)`).
  - Direct upgrades (`4->9`, `5->9`) derived `revision_jobs.expected = V5` solely inside the column-creation transaction; multi-hop upgrades (`4->6->9`, `4->7->9`, `4->6->7->9`) preserved `expected = NULL` without historical guessing; direct `8->9` populated `agent_history` cleanly; all replayed identically across HTTP/CLI/MCP with **0 canary spawns**.
  - 6/6 broken-chain rollbacks on `91782fd5` aborted with `Inconsistent legacy revision`, left schema 4 untouched, and preserved 1 restorable backup readable by `91782fd5`.
  - Full 4-row witness matrix verified identically on CLI & direct `b043-audit.ts` (`row1` valid witness `ok` / without witness `insufficient_evidence`; `row2` missing/pre-delivery/post-hop-NULL/partial multi-delivery `insufficient_evidence`; `row3` wrong-site/corrupt/forged-schema `witness_invalid`; `row4` fact conflict / baseline-cleared `expected` `audit_conflict` prioritized over missing evidence), strictly read-only (DB SHA-256 unchanged).
  - 6/6 tamper cases on upgraded builtin original (1 char inside, entire middle inside, outside text, `builtin -> model` re-attribution, unknown engine, tampered file note) detected as `audit_conflict` (CLI exit `1` & direct API), **0 canary spawns**.
- **X19**: Real `4a2460d3` owner & delegated pending jobs recovered via `revision_recovery`; `revision.status` did not claim or lookup; first authorized preview bound session atomically; competing session rejected (`403 forbidden`); cold confirm delivered V2 once; 3-channel replay matched; 0 canary spawns.
- **T10-02**: Verified all 3 rows + BOTH physically indistinguishable v8 cancellation paths (`pre-cancel` and `post-cancel` leaving identical non-sentinel expiry): unissued A returned `200 preview` (1 lookup) and confirmed once after cold restart while issued A late confirm returned `409 stale`; proven accepted B returned `409 stale` (0 lookups) for both; proven pre-accept cancelled B allowed both; old B row remained bit-identical.
- **LB-08b**: Full 4 combos (`owner/delegated × unknown/ready`) × 6 rows × before/after binding × 3 channels (HTTP/CLI/MCP) passed all 144 matrix assertions plus `401` unauth / `403` cross-user controls with 0 lookups & 0 mutations on rejected calls, and single delivery on valid confirm.
- **Y07**: Pre-scope single-segment `session_digest` owner pending `continue`/`shorten` previews returned `409 stale` on re-preview & confirm across 3 channels, `403 forbidden` for other-session cancel, `200 cancelled` for original-session cancel, and preserved 3-channel replay for already-delivered receipts with 0 stub spawns.
- **Legacy Grants**: Real `4a2460d3` valid old grants (`submit`, `revise`, `continue`, `shorten`, `finalize`) and expired old grant were ALL rejected (`403 forbidden` across HTTP/CLI/MCP) after upgrade to `dd954b9c` even with owner agent consent enabled (**0 canary spawns, 0 egress, 0 writes**); already-delivered old grant receipt replayed cleanly across 3 channels and was rejected (`403`) immediately after `grant.revoke`.

## 4. Two-Axis Code Review (`code-review` Skill on `bb0c52de..dd954b9c`)

Applied `$HOME/.agents/skills/code-review/SKILL.md` to the R4 diff (`bb0c52de2b5e..dd954b9c35d7`, 15 files, `+2098/-211`) within our storage/compat/`MAX - 2`/approval/audit scope, keeping Standards and Spec strictly separated.

### Standards
- **Documented Repo Standards (`AGENTS.md`)**: **0 violations.** Zero local keyword/regex semantic classification or rewrite fallbacks were introduced in `src/agent.ts`, `src/revision.ts`, `src/assisted.ts`, `src/approval.ts`, or `tests/b043-audit.ts`. Authorization, structure, idempotency, and persistence boundaries remain strictly server-side; `grant.preview` uses a non-locking read snapshot + `PRAGMA data_version` recheck while `grant.decide` and delivery remain inside `BEGIN IMMEDIATE`.
- **Fowler Smell Baseline (Judgement Calls Only)**:
  1. *Primitive Obsession (low, judgement call — overridden by spec)*: `src/agent.ts:11`, `src/revision.ts:206,224`, and `tests/b043-audit.ts:331–334` overload `revision_previews.expires` with sentinel integers (`MAX`, `MAX-1`, `MAX-2`) and negative deadlines for terminal `value_digest IS NULL` states. Explicitly endorsed by `B04.3-R4-改写失效与重新预览.md` ("P1") to avoid schema 10 while keeping audit independence.
  2. *Duplicated Code (low, judgement call)*: `src/approval.ts:99–106` uses a `PRAGMA data_version` snapshot guard similar in shape to `src/service.ts:304–312`. Intentional divergence in retry behavior (3 read-only retries vs `BEGIN IMMEDIATE` fallback) is required by R3-01 so `grant.preview` never contends for write locks.

### Spec
- **Missing / partial requirements**: None found in Scope 1–4 (`R3-01`, `R3-03` P1 `MAX - 2`, `bb0c52de` backward compatibility, default WAL, `X04`, `X05`, `X19`, `Y07`, `T10-02`, `LB-08b`, legacy grants).
- **Scope creep**: None found.
- **Wrong implementations**: None found. Every boundary in `B04.3-R4-改写失效与重新预览.md` (`MAX - 2` restricted to `revision_previews.mode='rewrite'` with `value_digest IS NULL`, preserving wall-clock `expires` in `agent_calls`/`agent_approvals`, first-committed-wins immutability, legacy `MAX` closed without fabricating cause, and strict `b043-audit.ts` sentinel band rejection) matches the spec and passed adversarial verification.

**Code Review Summary**: Standards — 0 hard violations, 2 low judgement-call smells (worst: spec-endorsed sentinel Primitive Obsession in `revision_previews.expires`); Spec — 0 findings (worst: none).

## 5. Skill Usage Record

- **`$HOME/.agents/skills/code-review/SKILL.md`**: Read before review and applied in Section 4 (pinned fixed point `bb0c52de..dd954b9c`, verified non-empty diff, separated Standards axis using `AGENTS.md` + Fowler baseline from Spec axis using Lead R4 handoffs).
- **`$HOME/.agents/skills/diagnosing-bugs/SKILL.md`**: Read at session start and applied Phase 1–2 evidence-first diagnosis whenever a test script assertion failed during harness construction (identified single-process `spawnSync` event-loop deadlock vs async `spawn`, `bb0c52de` same-selection supersession order, `91782fd5` line-numbering UTF-16 offset `[9,12)`, `d7b1c1d8` schema-8 strict object omitting `literal`, `4a2460d3` legacy regex fixtures in `draft.ts`, and `b043-audit.ts` `isLaterHopSchema` vs `witness_invalid` distinction — confirmed zero product defects).

## 6. Cleanup & Artifact Inventory

- Removed `repo-r4-rev3/dist` and all temporary `qa-r4-rev3-*` directories (`0` `*.token` / `*.sqlite*` files left).
- Exact Git blob SHA-1 check after cleanup: `0_DIFFS` across `repo-r4-rev3` and all 4 `repo-legacy-*` directories; `../../../..` untouched.
- Process check: `0` residual `r4-rev3` / legacy server processes.
- Secret scan across `r4-rev3-evidence/`: `0` secret hits.
- Artifacts saved under `../../b04-3-dd954b9c-r4-macmini/r4-rev3-evidence/`:
  - `r4-rev3-report.md`, `r4-rev3-summary.json`
  - `scripts/`: `01-bb0c52de-to-dd954b9c-max-compat.ts`, `02-wal-races-sigkill-drain-faults.ts`, `03-x04-x05-legacy-originals.ts`, `04-x19-t10-02-lb08b-y07-grants.ts`
  - `logs/`: `01-check-build.log` through `08-cleanup-integrity.log`
