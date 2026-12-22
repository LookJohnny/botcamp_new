# B04.3 R3 Independent Reviewer #3 (`r3-rev3`) Verification Report

- **Reviewer**: `r3-rev3` (Independent QA Reviewer, Gemini Neon XHigh: `model=gemini-4-neon effort=xhigh`)
- **Date**: 2026-12-22
- **Frozen Commit**: `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15`
- **Frozen Tree**: `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`
- **Parent Commit (R2 Baseline)**: `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0` (tree `e42064823bed7320c9fa00ab7105dd4b01d44757`)
- **Historical Read-Only Producers Verified**:
  - `repo-legacy-91782fd5` (`91782fd5100d304ae3298bb58826586e2c8a1767`, schema 4)
  - Schema 5 (`99253dd46f845ede318ad71ec2e33a19adbd8ec7`, extracted from `git-mirror.git` to disposable tmp)
  - `repo-legacy-ed2c703e` (`ed2c703e0c77c6e55f036d225349065657870b11`, schema 6 DELETE)
  - `repo-legacy-4a2460d3` (`4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`, schema 7 WAL)
  - Schema 8 (`d7b1c1d8e6fa573ba08a1fa92315508338cd810d`, extracted from `git-mirror.git` to disposable tmp)
- **Runtime Environment**: macOS (Mac mini), Node `v24.23.0`, pnpm `10.34.9`, loopback `127.0.0.1` only, synthetic data only, outer-boundary no-network/no-key protocol stub only.
- **Overall Scope Verdict**: **PASS (ALL 9 SCOPED VERDICT ITEMS PASSED; 0 BLOCKING DEFECTS)**

---

## Executive Verdict Table

| Item | Verdict | Independent Verification Summary | Primary Evidence |
| --- | --- | --- | --- |
| **X04** (Old Migration Dictionary & Schema 4/5 Missing `expected`) | **PASS** | Colloquial dictionary & re-computation completely removed from `src/legacy-delivery.ts` (0 grep hits). Direct `4->9` & `5->9` backfill `revision_jobs.expected` solely from unique verified `revisions.expected` (`V5`) inside the initial column-adding transaction; pending jobs not backfilled & receive `403 forbidden`; broken/contradictory chains (6 fault classes) halt migration & roll back cleanly with readable original DB & backup. Multi-hop (`4->6->9`, `4->7->9`, `4->6->7->9`) and schema-8 existing-column `NULL`s remain untouched. | `08-qa-x04-x05-legacy-audit.log` (`3A`, `3B`, `3C`, `3E`) |
| **X05** (Old Audit Dictionary & Built-in Tamper Matrix) | **PASS** | Second colloquial dictionary removed from `tests/b043-audit.ts` (0 grep hits). Verified real `91782fd5` & schema-5 V6 deliveries from V3 (preserving both `"创作者中心"` 2nd occurrence at UTF-16 `[9,12)` AND `"请于届时进行确认"`) with V5 head. Offline audit (CLI & direct API 100% consistent, 0 file mutation) catches all 3 tamper vectors (`1_char_inside_selection`, `whole_middle_of_selection`, `outside_selection`) as `audit_conflict` (exit 1) against independent `--legacy-deliveries`. Without independent deliveries (single post-hoc snapshot), reports `insufficient_evidence` (never self-proves). Full 4-row witness matrix verified (`ok`, `insufficient_evidence`, `witness_invalid`, `audit_conflict` precedence). Old `builtin` attribution never rewritten; 0 canary helper spawns. | `08-qa-x04-x05-legacy-audit.log` (`3A`, `3B`, `3D`, `3E`) |
| **X11-storage** (Schema-9 Per-Table Storage & Audit Integrity) | **PASS** | Exact 22-table schema-9 layout verified (`16` core + `revision_previews` + `agent_history`, `agent_consent`, `agent_grants`, `agent_calls`, `agent_approvals`; optional STRICT `revision_recovery` when migrated with verifiable v6/v7 pending jobs). Clean schema-9 DB passes CLI & direct API; 14/14 isolated single-mutation tamper vectors across every schema-9 table + `revision_previews` cancel markers caught as `audit_conflict` (exit 1). | `07-qa-wal-drain-recovery.log` (`2A`), `10-qa-x11-x20-storage-audit.log` |
| **X19** (Real Legacy Pending Job Recovery `4a2460d3 -> bb0c52de`) | **PASS** | Only provably never-previewed, undelivered, scope-verifiable v6/v7 pending jobs enter STRICT `revision_recovery`; missing preview row on v9 never re-binds (`403`); `revision.status` never claims; formal `node src/server.ts` without queryable CLI keeps `unknown` with 0 canary spawns / 0 regeneration; dual-process first-preview race binds strictly 1 winner & blocks loser (`403`); delegate requires exact original grant & receives minimal ID/status preview (0 text leak); expired vs valid old-version grants (`submit`, `continue`, `shorten`, `finalize`, `revise`, `review`) all refused (`403`) with 0 helper spawns / 0 context egress; re-grant never auto-submits; delivered old receipts replay across HTTP/CLI/MCP strictly under current auth and fail `403` upon revocation. | `09-qa-x19-t10-lb08b-y07-grants.log` (`4A`, `4E`) |
| **X20-storage** (Shared Boundaries, Dependencies & 3-Channel Single Delivery) | **PASS** | `package.json` runtime dependencies strictly limited to `[@modelcontextprotocol/sdk, lucide-react, react, react-dom, zod]` (0 hidden agent frameworks or LLM SDKs). Zero colloquial dictionary/fallback paths across `src/`, `packages/`, `tests/b043-audit.ts`. Concurrent 3-channel (HTTP + CLI + stdio MCP) same-key submission commits strictly 1 receipt / 1 version / 1 message and replays identically across all 3 channels; `b043-audit.ts` exit 0. | `10-qa-x11-x20-storage-audit.log`, `07-qa-wal-drain-recovery.log` |
| **Y07** (Pre-Scope Single-Segment Owner Whole-Draft Previews) | **PASS** | Pre-scope single-segment (64-hex `session_digest`) owner `task.continue` & `task.shorten` pending previews refuse re-preview (`409 stale`) and confirm (`409 stale`) with 0 agent calls; other session cancel refused (`403`); original session can still cancel (`200 cancelled`); already-delivered single-segment drafts replay cleanly across HTTP/CLI/MCP under current valid auth and fail `401` post-logout; `b043-audit.ts` exit 0. | `09-qa-x19-t10-lb08b-y07-grants.log` (`4D`) |
| **T10-02** (Legacy v7 Unpreviewed A vs v8 Other-Request B Cancel) | **PASS** | Verified v9 persists distinct cancel sentinels (`9007199254740990` pre-preview vs `9007199254740991` post-preview) and tested BOTH physically indistinguishable legacy-v8 B cancel paths across all 3 rows of T10-02: Row 1 (indistinguishable old B -> v7 A queries once & returns `200 preview` with 0 business delta and 1-time cold confirm; already-issued v8 A late confirm -> `409 stale` `Uncertain Preview`); Row 2 (confirmed post-accept B -> `409 stale` with 0 lookup); Row 3 (confirmed pre-accept B -> `200 preview` & 1-time cold confirm). Old B row unchanged throughout. | `09-qa-x19-t10-lb08b-y07-grants.log` (`4B`) |
| **LB-08b** (Refusal Reasons Before & After First Binding) | **PASS** | Verified ALL 4 combos (`owner/delegate` × `unknown/ready`) × ALL 6 rows × BOTH before-binding & after-binding × ALL 3 channels (HTTP status+error, CLI exit+error, MCP isError+error): R1 `mode=replace` (`409 conflict`), R2 bare undelivered (`422 clarify`), R3 missing/unissued `previewId` confirm (`422 clarify`), R4 pre-bind cancel & post-bind cross-session hijack (`403 forbidden`), R5 owner changed instruction (`409 conflict`) / delegate scope exceed (`403 forbidden`), R6 stale head (`409 stale`). Verified auth precedence (`401`/`403` over error codes), 0 lookup/generate/claim/cancel/supersede/table delta on every refusal, invalid UUID (`400 invalid`), and post-confirm 3-channel bare replay (`200 completed, replayed: true`). | `09-qa-x19-t10-lb08b-y07-grants.log` (`4C`) |
| **WAL / Drain / Recovery** (Default WAL, Races, >2MB WAL, SIGKILL, Keep-Alive Drain, Receipt Rollback) | **PASS** | Real `pnpm site:init` + `pnpm start` (no manual WAL) enables `journal_mode=wal`, `user_version=9`, exact 22 tables on standard & special-char (`site #1? 中文 (wal) & [test]`) paths with cold 3-channel persistence. 18 dual-process first-start upgrade races (12 rounds real schema-6 DELETE `ed2c703e` + 6 rounds real schema-7 WAL `4a2460d3`) yielded strictly 1 restorable backup/round, 0 `.partial` residue, 0 corruption. Active uncheckpointed `2.57 MB` (`2,570,912` bytes) schema-7 WAL migrated to schema 9 & rolled back cleanly to `4a2460d3` with all 30 notes intact. Long-running read tx left concurrent writes unblocked; mid-tx `SIGKILL` rolled back half-write & post-commit server `SIGKILL` preserved committed writes (`integrity_check=ok`, `foreign_key_check=[]`). HTTP/1.1 `keep-alive` in-flight writes under both `node src/server.ts` & `pnpm start` × (`SIGTERM`, `SIGINT`) returned `HTTP/1.1 200` + `Connection: close`, exited `0` (<1s), 0 post-signal DB writes, 3-channel cold replay verified; 16/16 early startup signal trials exited cleanly with 0 hangs. Write-receipt failure atomically rolled back business tables (0 delta) across 6 operations (`save`, `organize`, `review`, `revise:confirm`, `continue:confirm`, `shorten:confirm`) with 0 extra agent calls on retry. | `07-qa-wal-drain-recovery.log` (`2A`–`2F`), `03-builtin-upgrades-smoke.log`, `04-builtin-wal-shutdown-fault.log`, `05-builtin-recovery.log` |

---

## 1. Baseline Build & Built-in Suite Cross-Check

All checks executed against frozen isolated tree `repo-r3-rev3` (`bb0c52de`, tree `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`) with `GIT_DIR=git-mirror.git GIT_WORK_TREE=repo-r3-rev3`:

| Check / Built-in Suite | Exit Code | Pass / Total | Duration | Log File |
| --- | ---: | ---: | ---: | --- |
| `pnpm check` (`tsc --noEmit`) | 0 | 0 errors | ~14s | `logs/01-pnpm-check.log` |
| `pnpm build` (`pnpm check && vite build`) | 0 | 2,311 modules built | ~38s | `logs/02-pnpm-build.log` |
| `node --test tests/*-upgrade.ts tests/b042-smoke.ts` | 0 | **113 / 113** | 34.3s | `logs/03-builtin-upgrades-smoke.log` |
| `node --test tests/wal.test.ts tests/wal-shutdown.test.ts tests/fault.test.ts tests/b043-read-lock.test.ts` | 0 | **33 / 33** | 8.0s | `logs/04-builtin-wal-shutdown-fault.log` |
| `node --test tests/b03-recovery.test.ts tests/b041-recovery.test.ts tests/b042-recovery.test.ts tests/b043-recovery.test.ts tests/b043-extra-recovery.test.ts` | 0 | **53 / 53** | 12.1s | `logs/05-builtin-recovery.log` |
| `node --test tests/b043-job-ledger.test.ts tests/b043-evidence.test.ts tests/b043-audit-r2.test.ts tests/b043-extra-audit.test.ts tests/b043-audit-semantics.test.ts` | 0 | **179 / 179** | 30.0s | `logs/06-builtin-audit-ledger.log` |
| **Built-in Cross-Check Subtotal** | **0** | **378 / 378** | — | — |

---

## 2. Independent QA Verification Suites (`r3-rev3`)

All 4 independent QA verification scripts were authored from scratch without relying on Dev's test harnesses:

| Script | Scope Covered | Exit Code | Key Quantitative Results | Log File |
| --- | --- | ---: | --- | --- |
| `scripts/01-wal-drain-recovery.mjs` | Scope 2: Default WAL, special-char path, 18 upgrade races, >2MB uncheckpointed WAL migration & rollback, long-read + double `SIGKILL`, `node`/`pnpm start` × `SIGTERM`/`SIGINT` keep-alive drain + 16 early signals, 6-op receipt-fault atomic rollback | **0** | 2/2 path checks; 12 s6-DELETE + 6 s7-WAL races (1 backup/round, 0 `.partial`); `2,570,912` B WAL migrated & rolled back (30/30 notes); 5 concurrent writes unblocked + 2 SIGKILL recoveries; 4/4 drain matrix (`exit 0`, `33–905ms`, 0 post-signal writes); 16/16 early signals 0 hangs; 6/6 receipt rollbacks 0 biz delta & 0 extra agent calls | `logs/07-qa-wal-drain-recovery.log` |
| `scripts/02-x04-x05-legacy-audit.mjs` | Scope 3: X04/X05 real schema 4 (`91782fd5`) & schema 5 (`99253dd4`) V6-from-V3 (`"创作者中心"` `[9,12)` & `"请于届时进行确认"`) with V5 head, direct & multi-hop (`4->6->9`, `4->7->9`, `4->6->7->9`) + s8 existing NULL, 6 broken-chain rollbacks, full 4-row witness matrix (CLI & direct API), 6-case tamper matrix, post-baseline missing & same-digest non-conflation | **0** | 4/4 direct backfill checks + pending guard; 3/3 multi-hop paths + s8 NULL preserved; 6/6 broken chains halted & rolled back cleanly; 100% CLI vs API agreement & 0 file mutation across entire 4-row witness matrix; 6/6 tamper vectors caught as `audit_conflict` (exit 1); 0 canary spawns | `logs/08-qa-x04-x05-legacy-audit.log` |
| `scripts/03-x19-t10-lb08b-y07-grants.mjs` | Scope 4: X19 real `4a2460d3` pending recovery (formal no-CLI, delegate minimal response, no v9 re-bind, dual-process race), T10-02 all 3 rows + both indistinguishable paths, LB-08b 4 combos × 6 rows × before/after × 3 channels + controls, Y07 pre-scope owner `continue`/`shorten`, legacy expired vs valid grants & 3-channel delivered replay | **0** | 4A dual-process race 1 winner/loser 403 & 0 canary spawns; 4B 4-path T10-02 matrix (both col1 & col2); 4C 4/4 LB-08b combos × 3 channels × before/after with 0 DB delta; 4D Y07 `continue`/`shorten` stale + orig-session cancel + 3-ch delivered replay; 4E 6/6 expired & 6/6 valid old grants `403` (0 spawns/0 egress), 0 auto-submit on re-grant, 4/4 delivered legacy receipts replayed on 3 channels & `403` post-revoke | `logs/09-qa-x19-t10-lb08b-y07-grants.log` |
| `scripts/04-x11-x20-storage-audit.mjs` | X11-storage per-table tamper matrix across all 5 schema-9 tables + cancel markers; X20-storage dependency boundary & concurrent 3-channel same-key single delivery | **0** | 14/14 tamper vectors caught as `audit_conflict` (CLI & API agree); 5 exact runtime deps; concurrent HTTP+CLI+MCP same-key committed 1 receipt / 1 version / 1 message | `logs/10-qa-x11-x20-storage-audit.log` |

---

## 3. Code Review (`code-review` Skill — Two-Axis Separation)

Fixed point pinned at `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0..bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` (117 files changed, +20,222 / -2,048; 12 core storage/migration/recovery/audit files in scope: +4,539 / -284). Per worker single-agent constraint, both axes were evaluated independently without spawning subagents and are reported separately without cross-axis reranking.

### Standards

Documented standards checked: `AGENTS.md`, `team/Dev.md`, `team/QA.md`, `package.json` (`tsc --noEmit`, `vite build`, Node 24 ESM). Baseline smells applied: Fowler's 12 smells (`code-review/SKILL.md`).

- **Hard documented-standard violations**: **0**. (`tsc --noEmit` 0 errors, `vite build` 0 errors, STRICT SQLite DDL across all new tables, parameterized queries, no raw secrets/tokens logged, zero app imports in standalone `tests/b043-audit.ts`.)
- **Judgement-call baseline smells (non-blocking)**:
  1. *Possible Long Function / Divergent Change* in `src/revision.ts` (`advance()` L257–L420, `revise()` L422–L510): concentrates auth, replay, legacy recovery provenance, T10-02 supersession/ambiguity, cancel, preview, approval gating, and commit in one transactional path; keeps atomicity tight, non-blocking.
  2. *Possible Primitive Obsession* in `src/revision.ts` & `src/agent.ts`: `revision_previews.expires` multiplexes positive deadlines, `0` (unchanged), negative values (superseded), `Number.MAX_SAFE_INTEGER - 1` (cancelledBeforePreview), and `Number.MAX_SAFE_INTEGER` (cancelledAfterPreview), and `agent_calls.expires === -1` marks superseded whole-draft calls. Documented in comments and required to keep schema backward compatibility with v8/v9 DBs; non-blocking.
  3. *Defensive Startup Guard Note* in `src/server.ts:81` (`if (!server.listening) return`): synthetic `process.emit('SIGTERM')` before `nextTick` would return early, though real OS `SIGTERM`/`SIGINT` on loopback `'127.0.0.1'` in Node 24 is always dispatched by libuv after `process.nextTick(emitListeningNT)` sets `server.listening = true` (empirically verified via real `process.kill(pid, 'SIGTERM')` immediately after `process.on` and 16 staggered early-signal trials with 0 hangs). Optional hardening: track a `closing` flag and register `server.once('listening', shutdown)`. Non-blocking.
  4. *Large Module* in `tests/b043-audit.ts` (3,571 lines): standalone single-file auditor deliberately avoiding external/app imports to maintain independent verification boundaries; non-blocking.

### Spec

Spec sources checked: `B04.3-QA-合并版补充核验.md`, `B04.3-全切片交验索引.md`, `B04.3-预览取代与并发裁定.md`, `B04.3-N12-正式入口与核账复验.md`, `全切片去重-生效施工清单.md`, `B04.3-X01-X20-核销底表.csv`.

- **(a) Missing or partial requirements in scope**: **0**. Every requirement across X04, X05, X11-storage, X19, X20-storage, Y07, T10-02, LB-08b, and WAL/drain/recovery is implemented and verified against real multi-generation databases.
- **(b) Scope creep / unrequested behavior**: **0**.
- **(c) Implementation defects**: **0**.
  - *Behavioral observation (non-defect, documented for transparency)*: On an unused valid (unexpired, unrevoked) legacy `4a2460d3` `revise` grant where the task head has already advanced (`V1 -> V2`), `src/revision.ts:314` (`locate()`) executes before `src/revision.ts:322` (`agent_grants` check), returning `409 stale` (whereas on a current head it returns `403 forbidden`, and `submit`/`continue`/`shorten`/`finalize` check the `v1:` prefix inside `authorize()` to return `403 forbidden` regardless of head). Because the legacy grant is validly held for `taskId/V1` and matches LB-08b Row 6 (`409 stale` on head advance) with 0 helper spawns, 0 context egress, and 0 DB writes, this does not violate the spec.

**Code Review Summary**: Standards: 0 hard violations, 4 non-blocking judgement calls (worst: `src/server.ts:81` defensive pre-listening guard note). Spec: 0 defects, 0 missing items, 0 scope creep (1 non-defect behavioral note documented).

---

## 4. Skill Usage Record

1. **`$HOME/.agents/skills/code-review/SKILL.md`**: Read in full and applied to `4a2460d3..bb0c52de` (fixed point pinned, spec & standards sources identified, Standards and Spec axes reported separately without reranking; executed single-agent to honor worker no-subagent rule).
2. **`$HOME/.agents/skills/diagnosing-bugs/SKILL.md`**: Read in full and applied Phase 1 tight feedback-loop probes for:
   - `src/server.ts:81` pre-listening `SIGTERM`/`SIGINT` race hypothesis (built preload probe distinguishing synthetic `process.emit('SIGTERM')` vs real `process.kill(pid, 'SIGTERM')` + 16-trial staggered startup harness across `node` & `pnpm start`, proving Node 24 libuv `nextTick` ordering prevents real OS hangs).
   - `4E` legacy unused `revise` grant returning `409` vs `403` when task head had advanced (isolated root cause to shared task head advancement + `locate()` vs `agent_grants` ordering in `src/revision.ts:314,322`, then verified clean unadvanced head returns `403` across all 6 grant types with 0 spawns/egress).

---

## 5. Evidence Boundary & Untested Scope (Explicit Separation)

- **Real Product Entrypoints Verified**: `pnpm site:init`, `pnpm start`, `node src/server.ts`, `node src/cli.ts`, `node src/mcp.ts` (stdio MCP), `tests/b043-audit.ts` CLI & direct API, and real historical binaries (`91782fd5`, `99253dd4`, `ed2c703e`, `4a2460d3`, `d7b1c1d8`).
- **Outer-Boundary Protocol Stub (No-Network / No-Key)**: Used strictly for `BC_AGENT_CLAUDE` (with `BC_AGENT_CLAUDE_AUTH_HELPER=/usr/bin/false`) during keep-alive drain tests and canary zero-spawn/zero-egress assertions, and in-process mock `agent`/`model.lookup` for receipt-fault, Y07, T10-02, and legacy lookup recovery tests.
- **Explicitly Untested by `r3-rev3` (Outside Scope)**: Real LLM inference / real semantic quality evaluation / real user authentication / browser UI E2E / 1,000-concurrency 60s load test (assigned to sibling reviewers & loadtest runner).

---

## 6. Cleanup & Integrity Verification

- Removed build output (`repo-r3-rev3/dist`).
- Verified **0** residual `*.token` or `*.sqlite*` files under `r3-rev3-evidence/` and **0** leftover `qa-r3-rev3*` / `qa-early-sig*` / `qa-prelisten*` / `qa-pnpm-sig*` directories in `$TMPDIR`.
- Verified **0** source diffs (`0_DIFF_EXACT_MATCH` against `git-mirror.git`) on `repo-r3-rev3`, `repo-legacy-91782fd5`, `repo-legacy-ed2c703e`, and `repo-legacy-4a2460d3`, and **0** modifications to `../../../..` (read-only throughout).
- Verified **0** residual processes matching `repo-r3-rev3` / `r3-rev3-evidence` / `qa-r3-rev3`.
- Verified **0** secret/token hits across all logs under `r3-rev3-evidence/logs/`.
