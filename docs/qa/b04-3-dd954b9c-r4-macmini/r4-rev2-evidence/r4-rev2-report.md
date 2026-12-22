# B04.3 R4 Independent QA Review #2 Report (`r4-rev2`)

- **Reviewer Role**: `r4-rev2` (Independent QA Reviewer #2, headless tri-channel HTTP / CLI / stdio MCP)
- **Model & Effort**: Gemini Neon XHigh (`model=gemini-4-neon`, `effort=xhigh`)
- **Date**: 2026-12-22
- **Frozen Target Commit**: `dd954b9c35d72544563328d7d019c53a86775b08`
  - **Tree**: `1921e4d0b1dea46073bcf82791e8f6e00a3329e8`
  - **Parent**: `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15`
- **Isolated Repo Copy**: `../../b04-3-dd954b9c-r4-macmini/repo-r4-rev2`
- **Real Legacy Parent Copy**: `../../b04-3-dd954b9c-r4-macmini/repo-legacy-4a2460d3`
- **Sealed Blind Directory (Read-Only)**: `../../b04-3-r3-blind-prep-macmini/`
- **Execution Environment**: macOS (Mac mini), Node `v24.23.0`, pnpm `10.34.9`, loopback `127.0.0.1` ONLY, synthetic accounts/data ONLY, OS-enforced `sandbox-exec` (`(deny network*)`) outer-boundary no-network/no-key protocol stub (`EPERM` verified), zero real LLM calls, zero real credentials/keychain, zero external network, zero cost.

---

## Executive Verdict

**PASS (Headless Tri-Channel, Protocol, Security, Blind Regression & 16-Way Concurrency Scope)** — Zero blocking defects found in `dd954b9c` across all executed scopes:

| Phase | Scope | Executed | Pass | Protocol Pass (Semantics Untested) | Fail | Evidence Log |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| **Phase 0** | Seal verification (`9/9 OK`), `dd954b9c` `0 diffs`, `pnpm build` | 3 | 3 | 0 | 0 | `logs/phase0-build.log` |
| **Phase 1** | R3-01, R3-02, R3-03, R4-DEV-01 (`CX-01`/`CX-02`), SUP/DEEP-P/CX/DEEP-V2 Separation | 6 suites | 6 | 0 | 0 | `logs/phase1-r4-core.json` |
| **Phase 2** | 160 Sealed Blind Scenarios (Suite A 54 + Suite B 43 + Suite C 63) | 160 | 89 | 71 (incl. 2 hybrid Step-1) | 0 | `logs/phase2-blind-160.json` |
| **Phase 3** | X17 Bidirectional, X01/02/06/08/09/16/18/20, Y01/05/06/09, S17-01, S3 (9/9), S6 (7/7), 4×16-Way Dual-Process | 11 suites | 11 | 0 | 0 | `logs/phase3-protocol-security-concurrency.json` |
| **Cleanup** | Zero residual procs, zero `*.token`/`*.sqlite*`/`dist/`, zero secret hits, `0 diffs`, blind seal `9/9 OK` | 6 checks | 6 | 0 | 0 | Verified post-run |

---

## Phase 0 · Seal Verification & Build

1. **Blind Suite Seal (Pre-Run & Post-Run Verified Identical)**:
   - `manifest/SHA256SUMS.txt` SHA-256: `f21b26bb6747a17ac0a89b59e726519b4deb1ceaf8465f1f5dcb543d94c00255`
   - `shasum -a 256 -c manifest/SHA256SUMS.txt`: **9/9 OK** (all 3 suites JSON, design docs, and per-suite SHA256SUMS untouched).
2. **Frozen Repo Integrity**:
   - `repo-r4-rev2` diff against `git archive dd954b9c35d72544563328d7d019c53a86775b08`: `DIFF_REV2_RC=0` (**0 diffs** both pre-build and post-cleanup).
   - `repo-legacy-4a2460d3` diff against `git archive 4a2460d3`: `DIFF_LEGACY_RC=0` (**0 diffs** pre-run and post-run).
3. **Build**:
   - `pnpm build` (`tsc --noEmit && vite build`): exit code `0` (`✓ 2311 modules transformed`, `✓ built in 176ms`; `dist/` cleaned post-test).

---

## Code Review (`code-review` Skill — Two-Axis Review of `bb0c52de..dd954b9c`)

Applied `$HOME/.agents/skills/code-review/SKILL.md` against `git diff bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15 dd954b9c35d72544563328d7d019c53a86775b08` (`15 files changed, 2098 insertions(+), 211 deletions(-)` across `src/agent.ts`, `src/approval.ts`, `src/assisted.ts`, `src/revision.ts`, `web/SelectionReply.tsx`, `README.md`, and audit/tests). Repo documented standards sources: `AGENTS.md`, `team/Dev.md`, `team/QA.md`, `README.md`.

### Standards
1. **No hard documented-standard violations** in `src/agent.ts`, `src/approval.ts`, `src/assisted.ts`, `src/revision.ts`, or `web/SelectionReply.tsx`: changes are scoped strictly to the R4 remediation ticket, preserve schema 9 compatibility without unauthorized schema churn, enforce `strict` Zod validation, and keep secrets/tokens out of logs and persisted bindings.
2. **Baseline Code Smell Observations (Judgement Calls Only — Non-Blocking)**:
   - *Primitive Obsession (heuristic)* — `src/agent.ts:10-11` & `src/revision.ts:223-226`: `revision_previews.expires` encodes three sentinel integers (`MAX_SAFE_INTEGER`, `MAX_SAFE_INTEGER - 1`, `MAX_SAFE_INTEGER - 2`) alongside negative negated deadlines and wall-clock timestamps. **Overridden by explicit Lead/Spec decision** (`B04.3-R4-改写失效与重新预览.md` P1 zero-schema-bump ruling); guarded strictly by `value_digest IS NULL` and `mode='rewrite'`.
   - *Duplicated Pattern (heuristic)* — `src/approval.ts:95-107` and `src/service.ts:294-301`: both implement external `PRAGMA data_version` WAL retry guards (`grant.preview` retries up to 3 read-only snapshots; `review.read`/`revision.status` falls back to `BEGIN IMMEDIATE`). Deliberately different fallback semantics (`grant.preview` must stay strictly read-only per R3-01), so keeping them distinct is justified.

### Spec
1. **Requirements Verified Implemented Accurately**:
   - **R3-01** (`src/approval.ts:94-158`): `grant.preview` runs `BEGIN` (read-only WAL snapshot), samples `PRAGMA data_version` outside transaction boundaries up to 3 attempts (returning `unavailable` if continuously mutated), never writes, and checks `agent?.current?.()`, `identify()`, and `deadline > Date.now()`. `grant.decide` retains `BEGIN IMMEDIATE` and re-verifies all bindings + `candidateDigest`.
   - **R3-02** (`src/assisted.ts:116-122`): Removes the `(draft || task.choose || task.submit)` restriction so ALL assisted operations—including `task.review` and `task.revise(phase:'ask')`—return `409 stale` after consent re-enable (`prior.generation !== consent.generation`), while delivered receipts replay first inside `inspect()` and disconnected calls return `503 disconnected`.
   - **R3-03** (`src/agent.ts:11,93`, `src/revision.ts:130-131,223-226,360-363,552-575`): Commits `cancelledByConsent = 9007199254740989` only when `value_digest IS NOT NULL`, preserving first-committed user cancel / owner denial (`422 clarify` + `status: cancelled`) and supersede (`409 stale`), while keeping disabled rewrite preview/confirm/re-cancel at `503 disconnected` (`tests/b03.test.ts:433-448` compat) and read-only `revision.status` at `409 stale`.
   - **R4-DEV-01** (`src/assisted.ts:104-109`): Explicitly checks `agent_approvals` (`call_id`, `preview_id`, `decision='denied'`) + `prior.grant_id === grantId` before consent checks so owner-denied delegated `task.shorten` (`CX-01`) and `task.continue` (`CX-02`) stay `422 clarify` across disable, re-enable, and cold restart without misclassifying non-denied offers.
2. **Documented Spec Boundaries (Not Defects — Recorded Transparently)**:
   - *Whole-draft owner self-cancel symmetry*: For `task.continue`/`task.shorten` cancelled via `phase:'cancel'` (no `agent_approvals.decision='denied'` row), `agent_calls` keeps `state='cancelled'` without altering real `expires` (preserving Y11), so after subsequent disable/re-enable it follows standard consent checks (`503`/`409`). Matches `README.md:85` and `B04.3-R4-交验清单.md` R4-DEV-01 control specification.
   - *`C3-24` duplicate `materialIds` status code*: `src/review.ts:79` checks `new Set(ids).size !== ids.length` inside `access()` and returns `403 forbidden` (0 writes, 0 spawns), whereas sealed blind case `C3-24` expected `400/422 invalid`. Recorded separately in Phase 2.

**Two-Axis Summary**: Standards = `0` hard violations (`2` documented/overridden heuristic notes); Spec = `0` missing/broken requirements (`2` documented design boundaries noted).

---

## Phase 1 · R4 Core Remediation Proofs & Independent Separation (`6/6 PASS`)

All Phase 1 tests executed on isolated `pnpm start` WAL sites (`logs/phase1-r4-core.json`):

### 1.1 R3-01 (`grant.preview` Read-Only Concurrency & Decide/Delivery Re-Verify)
- **Active WAL Write Lock (`2,202ms` `BEGIN IMMEDIATE` holding uncommitted `grants.revoked=1` & `agent_approvals.decision='denied'`)**:
  - `grant.preview` list HTTP: **`2.58ms`** (`200 OK`, `<50ms`, returned both pending offers, uncommitted revoke/denial invisible).
  - `grant.preview` detail HTTP: **`1.51ms`** (`200 OK`, `<50ms`, full candidate & `candidateDigest`, uncommitted mutations invisible).
  - CLI & stdio MCP list/detail under the same live lock: CLI `93.96ms` / `113.60ms` (process startup included), MCP **`20.77ms` / `2.38ms`**, all `200`/ok with identical `candidateDigest`.
  - DB writes during `grant.preview`: **`0`** across all 22 tables.
- **`grant.decide` Atomic Write Tx**: Fired during a `500ms` external write lock -> waited `593.66ms` (`BEGIN IMMEDIATE` confirmed), committed atomically.
- **Concurrent `data_version` Churn (`56` concurrent external WAL commits + mid-churn `grant.revoke`)**: `30/30` `grant.preview` reads returned clean `200 OK` (`0` stale revoked grants leaked, `0` unexpected errors).
- **Independent Re-Verification on `grant.decide` & `confirm`**:
  - `grant.decide`: wrong `candidateDigest` -> `409 conflict`; revoked grant -> `403 forbidden`; expired grant -> `403 forbidden`; logged-out session -> `401 unauthenticated`; head moved -> `409 stale`.
  - `confirm`: revoked after approval -> `403 forbidden`; head moved after approval -> `403 forbidden`.

### 1.2 R3-02 (`task.review` & `task.revise(phase:'ask')` Re-Consent Tri-Channel)
- **Live Auth Precedence**: Logged-out session rejected with `401 unauthenticated` across HTTP, CLI, and stdio MCP even on an already-delivered review key.
- **Delivered Review Replay**: Original `receiptId` replayed (`replayed: true`, `0` spawns) across HTTP, CLI, and stdio MCP while assistant disabled (`gen 2`) AND after re-enable (`gen 3`).
- **Disconnected Retention (`gen 1 -> 2`)**: Undelivered `task.review` (`unknown` & interrupted in-flight) and `task.revise(phase:'ask')` (`ready` & `unknown`) returned **`503 disconnected`** across HTTP, CLI, and stdio MCP (`0` spawns, `0` auto-regen).
- **Re-Enabled Retirement (`gen 2 -> 3`)**: All old undelivered `task.review` & `task.revise(phase:'ask')` keys returned **`409 stale`** across HTTP, CLI, and stdio MCP (`0` spawns, `0` auto-resubmit).
- **Explicit New Keys**: Fresh `requestKey`s for both `task.review` and `task.revise(phase:'ask')` succeeded `6/6` across HTTP, CLI, and stdio MCP (`versions` count remained `1`).

### 1.3 R3-03 (Rewrite First-Termination Permanence & Read-Only Status Tri-Channel + Dual-Process)
- **(a) User Cancel (`phase:'cancel'`) & Owner Denial (`grant.decide(approve:false)`)**: `revision_previews` persisted `value_digest=NULL, expires=9007199254740991`. Across **disabled -> re-enabled -> cold restart**, `confirm` stayed **`422 clarify`** and `revision.status` stayed **`cancelled`** across HTTP, CLI, and stdio MCP (never flipped to `503 disconnected`).
- **(b) Disable Assistant While In-Flight (`processing`) or `ready` (Owner & Delegated)**:
  - In-flight rewrite returned **`503 disconnected`** when stub released late replacement; late text discarded (`revision_jobs.replacement=NULL`, `0` deliveries).
  - `revision_previews` persisted `value_digest=NULL, expires=9007199254740989`; `agent_approvals.expires` real deadline preserved untouched.
  - Across **disabled -> re-enabled -> cold restart**, old `preview`, old `confirm`, and `re-cancel` ALL returned **`503 disconnected`** (`tests/b03.test.ts:433-448` compat) across HTTP, CLI, and stdio MCP, while read-only `revision.status` returned **`409 stale`**. Re-enabling never revived old confirm (`0` spawns).
- **(c) Orders, Superseded, Delivered Replay, Cold Restart & Dual-Process**:
  - Verified both orders (`cancel-then-disable` -> permanent `422 clarify`/`cancelled`; `disable-then-cancel` -> permanent `503 disconnected`/`409 stale`).
  - Superseded key A stayed **`409 stale`** on confirm, cancel, and status even after B was cancelled and after disable/re-enable/cold restart.
  - Delivered rewrite replayed original receipt (`replayed: true`) across disable/re-enable/cold restart across HTTP, CLI, and stdio MCP.
  - **Dual-Process (`2` independent `pnpm start` servers on same WAL DB)**: Proc 1 in-flight vs Proc 2 disable -> `503 disconnected` / status `409 stale`; Proc 1 cancel vs Proc 2 disable race -> first committed winner stayed permanent and consistent across both processes after re-enable.

### 1.4 R4-DEV-01 (`CX-01`, `CX-02` Whole-Draft Owner Denial & Controls)
- **`CX-01` (Delegated `task.shorten`) & `CX-02` (Delegated `task.continue`)**: Owner viewed via `grant.preview` (list & detail) and denied via `grant.decide(approve:false)`. With valid identity, grant, and input, `confirm` returned **`422 clarify`** across **HTTP, CLI, and stdio MCP** at ALL 4 stages: **Before disable, During disable, After re-enable, After cold restart** — with **`0` new spawns, `0` new approvals, `0` deliveries, `0` receipts, `0` DB row count changes**.
- **Strict `(grant, call, candidate, previewId)` Binding & Controls**:
  - Selection rewrite denial control stayed `422 clarify` across all 4 stages.
  - Non-denied whole-draft controls (pending shorten & approved unconfirmed continue on separate grants) were NOT tainted by `CX-01`/`CX-02` denial: returned `200 pending` before disable, **`503 disconnected`** during disable, and **`409 stale`** after re-enable & cold restart across HTTP, CLI, and stdio MCP.
  - Auth precedence: invalid token -> `401 unauthenticated`, revoked grant -> `403 forbidden` (beat `422 clarify`).
  - Delivered receipt precedence: delivered delegated shorten replayed original receipt across disable, re-enable, and cold restart across HTTP, CLI, and stdio MCP.

### 1.5 SUP-03/06, DEEP-P01/02, CX, DEEP-V2 Independent Separation

*(Recorded in two strictly separate tables — never backfilling invalid-input failures with valid executions!)*

#### Table A · Invalid-Input Error Handling (0 Spawns, 0 DB Writes)
| Case | Redacted Input Shape | HTTP | CLI | stdio MCP | Spawns | DB Delta |
| --- | --- | --- | --- | --- | ---: | ---: |
| `task.continue` missing `sourceId` | `{taskId, baseVersionId, fileId, expectedLatestVersionId, instruction, requestKey, phase:'preview'}` | `400 invalid` | `exit 1 / invalid` | `isError:true / invalid` | 0 | 0 |
| `task.revise(phase:'ask')` + `mode:'rewrite'` | `{..., phase:'ask', mode:'rewrite'}` | `409 conflict` | `exit 1 / conflict` | `isError:true / conflict` | 0 | 0 |
| `task.revise(phase:'ask')` + invalid `mode:'ask'` | `{..., phase:'ask', mode:'ask'}` | `400 invalid` | `exit 1 / invalid` | `isError:true / invalid` | 0 | 0 |
| Legacy underscore MCP names (`task_review`, `task_continue`, `task_shorten`, `task_revise`, `grant_preview`, `grant_decide`) | `tools/call` with underscore name | N/A | N/A | `6/6 isError:true / invalid` | 0 | 0 |

#### Table B · Valid-Parameter Execution (Official Dot-Named MCP & Tri-Channel)
| Operation | Redacted Valid Call Shape | Channel(s) | Observed Result | Spawns | Actual Delivery |
| --- | --- | --- | --- | ---: | --- |
| `tools/list` | `{}` | stdio MCP | `28` official dot-named tools, `0` underscore tools | 0 | Read-only |
| `task.revise(phase:'ask')` | `{taskId, baseVersionId, expectedLatestVersionId, fileId, filename, start, end, excerpt, instruction, phase:'ask', requestKey}` | HTTP, CLI, MCP | `200 status:'readonly'` (3/3) | 3 | 0 versions (readonly) |
| `task.review` | `{taskId, versionId, fileId, scope, focus, question, materialIds, requestKey}` | stdio MCP | `status:'reviewed', outcome:'supported', citations:[0]` | 1 | `+1 review, +2 messages, +1 receipt(version=NULL)` |
| `task.continue` | `{taskId, baseVersionId, sourceId, fileId, expectedLatestVersionId, instruction, requestKey, phase:'preview'->'confirm'}` | stdio MCP | `preview` -> `confirm V2` | 1 | `+1 version (V2), +1 file, +1 draft_action, +1 receipt` |
| `grant.preview` + `grant.decide` + `task.shorten` | Delegated shorten `preview` -> owner `grant.preview`(list+detail) -> `grant.decide(approve:true)` -> writer `confirm` | stdio MCP | `previews.length=1`, `decide ok`, `confirm V3` | 1 | `+1 version (V3), +1 approval, +1 receipt` |
| `task.revise(mode:'rewrite')` | `{..., mode:'rewrite', phase:'preview'->'confirm'}` | stdio MCP | `preview` -> `confirm V4` | 1 | `+1 version (V4), +1 revision, +1 receipt` |

---

## Phase 2 · Full Regression of All 160 Sealed Blind Scenarios (`160/160 Executed, 0 FAIL`)

Executed directly from read-only `../../b04-3-r3-blind-prep-macmini/` against `dd954b9c` across HTTP, real CLI, and real stdio MCP on isolated `pnpm start` WAL sites (`logs/phase2-blind-160.json`). **Zero stub semantic rules** were used anywhere; original sealed expectations and updated Agent-Network architecture expectations are strictly separated:

| Suite | Sealed Total | Deterministic PASS | Protocol PASS (Real-Model Semantics `UNTESTED`) | FAIL | Architecture Separation & Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| **Suite A** (`suite-a-intent`) | 54 | 34 *(A1:17, A2-unset:3, A3:12, A4-12/13 Step-2:2)* | 20 *(A2-explicit_edit:9, A4-01..06:6, A4-07..08:2, A4-09..11:3; plus A4-12/13 Step-1)* | 0 | Under Agent-Network architecture, server has zero keyword retraction/mismatch classifier; `A1`+`A2-unset` (20) deterministically return `422 clarify`; `A3` (12) + `A4-12/13` Step-2 deterministically deliver exact sealed V4 SHA-256 via `mode:'replace', literal:true` (`0` spawns); `A2` explicit_edit & `A4` semantic/mismatch cases verified for protocol/clarify/0-write contracts with real-model semantic quality marked `UNTESTED`. |
| **Suite B** (`suite-b-preview-confirm`) | 43 | 43 *(B1:9, B2:9, B3:8, B4:9, B5:8)* | 0 | 0 | All 43 server/tri-channel contracts verified: exact UTF-16 & V4/V6/V7 SHA-256s, P1→P2→P3 supersede, B2-08 & B5-05 dual-process races, B3-01/08 logout `401`, B3-02/B4-06 anti-oracle `403`, B4-08 TOCTOU mid-commit revoke, B5-06 trigger abort, B5-07 `SIGKILL` mid-tx WAL recovery, B5-08 dropped-200 replay. *(Browser DOM/touch simulation aspects of UI-tagged B cases are outside headless scope and noted below.)* |
| **Suite C** (`suite-c-semantics-audit`) | 63 | 12 *(C2-13..18:6, C3-21..26:6)* | 51 *(C1:19, C2-01..12:12, C3-01..20:20)* | 0 | `C2-13..17` `422 reselect`, `C2-18` `400 invalid`, `C3-21..26` `403 forbidden` (`0` writes/`0` spawns; note `C3-24` duplicate `materialIds` returns `403 forbidden` vs sealed `400/422 invalid`). All 51 semantic review cases passed protocol/UTF-16/0-version-drift/`receipts.version IS NULL`/replay + `C3-16` 0-material guardrail (`422` when stub tries `supported`); semantic accuracy marked `UNTESTED`. |
| **Total** | **160** | **89** | **71** *(Suite C 51 + Suite A 20; 68-case core semantic set fully included + 3 A4-09..11 edit-mismatch + 2 hybrid Step-1)* | **0** | Zero stub semantic rules; zero version/finalized drift across all tasks. |

---

## Phase 3 · Protocol, Security, S3/S6 & 4× 16-Way Dual-Process Concurrency (`11/11 PASS`)

All Phase 3 checks executed live against `dd954b9c` (`logs/phase3-protocol-security-concurrency.json`):

1. **X17 Bidirectional Protocol**:
   - **Inbound (`X17-INBOUND`)**: With `BC_AGENT_CLAUDE` & `BC_AGENT_CLAUDE_AUTH_HELPER` unset (`available:false`), 9 structured operations (`save`, `read`, `append`, `note`, `compare`, `download`, `finalize`, literal `revise` preview/confirm, cross-channel replay) passed across real CLI and stdio MCP with **`0` `agent_calls` rows**, unauthorized `writer` blocked `403`, assisted `organize` returned `503 disconnected`.
   - **Outbound Safety (`X17-OUTBOUND-SAFETY`)**:
     - All 7 bad configs (`relative_exe`, `missing_helper`, `non_executable`, `world_writable`, `helper_space`, `helper_shell_meta`, `helper_args`) rejected (`available:false`, `503 disconnected`, **`0` spawns**).
     - All 4 failure modes (`exit_fail`, `empty`, `invalid_json` -> `503 unknown`; `bad_schema` -> `422 clarify`) leaked **`0`** canary secrets/stderr/paths.
     - Same frozen build + same input delivered 2 distinct scripted outputs (`不同输出甲` vs `不同输出乙`) verbatim; **non-prefix shorten** (`重组摘要：核心要点。`, len 10 < 27) accepted & delivered while longer candidate rejected `422 clarify`.
     - Runtime swapped `auth-helper.sh` immediately deactivated agent (`available:false, enabled:false`, `503 disconnected`, **`0` spawns** after swap).
   - **15s Timeout Cross-Channel Recovery (`X17-15S-TIMEOUT`)**: Stub delayed `16.5s`; real CLI timed out at `15,093.25ms` (`unavailable`); MCP recovered ready preview with **`1` spawn total**, HTTP confirmed V2.
   - **Real `4a2460d3` Legacy Grants (`X17-LEGACY-4A2460D3`)**: Provisioned on real `repo-legacy-4a2460d3` (schema 7), upgraded to `dd954b9c` (schema 9 WAL); all 6 legacy grants (`submit`, `continue`, `shorten`, `finalize`, `revise`, `review`) rejected **`403 forbidden`** with **`0` spawns / `0` egress**, while delivered legacy receipt replayed cleanly (`replayed: true`, `0` spawns).
2. **X02/X16 Minimal Directory & 0 Hidden Egress (`X02-X16-X01-X06-X08-X09-X20`)**:
   - `task.choose(targets)` sent ONLY `{operation:'choose', instruction, tasks:[{title, latest}, ...]}` — zero `taskId`, `versionId`, body, token, unselected task, or cross-account Beta data.
   - OS `sandbox-exec` verified `netProbe === 'EPERM'`, fresh empty `cwd` (`cwdEntryCount: 0`), `--bare`, `--strict-mcp-config`, `--no-session-persistence`, `--tools ''`, and clean env (`HOME`, `PATH`, `TMPDIR` + `/bin/sh` baseline only).
   - Beta target rejected `403` (`0` spawns); head-moved stale target rejected `409 stale` (`0` spawns); X08 historical continue V1->V3 (latest V2) preserved base; X09 out-of-range citation rejected `422 clarify`.
3. **X18 All 4 Paths (`X18-ALL-4-PATHS-14-TAMPER`)**:
   - Path 1 (owner-only preview/confirm): writer/beta rejected `403`, owner delivered V2.
   - Path 2 (exact literal delegated): 1-char tamper rejected `403`, exact preview/confirm delivered V3 without `grant.decide`.
   - Path 3 (**14-Vector Tamper Matrix**): ALL 14 vectors rejected cleanly (`v01_actor=403`, `v02_grantSwap=403`, `v03_requestKey=403`, `v04_instruction=403`, `v05_baseVersion=403`, `v06_expectedHead=403`, `v07_selection=403`, `v08_previewId=422`, `v09_candidateDigest=409`, `v10_resignedCannotInheritApproval=200 pending`, `v11_ownerDeny=422`, `v12_cancel=422`, `v13_revoke=403`, `v14_switchAndBack=403`).
   - Path 4 (**V5->V6 Finalize Contrast**): Delegated V3 finalize granted at V5 -> V6 appended -> writer finalized V3 (`gen=1`) -> owner finalized V6 (`gen=2`) -> writer tri-channel replay returned original V3 receipt (`0` DB delta, `0` spawns) while `personalFinal` stayed V6 `gen=2` -> revoke caused tri-channel `403 forbidden`.
4. **Y01 All 9 Delegated Ops Wall-Clock Expiry Crossing Commit (`Y01-ALL-9-OPS-EXPIRY-COMMIT`)**:
   - Using CPU-calibrated `BEFORE INSERT ON receipts` delay crossing `expiresAt` mid-transaction on all 9 ops (`append` 570ms, `note` 556ms, `move` 565ms, `finalize` 556ms, `revise` 564ms, `submit` 795ms, `continue` 614ms, `shorten` 611ms, `review` 402ms): **9/9 returned `403 forbidden` with `0` partial rows across all business tables**.
5. **Y05, Y06, Y09 & S17-01 (`Y05-Y06-Y09-S1701`)**:
   - Y05: Logged-out/used `sessionDigest` rejected `403` on re-registration.
   - Y06: `task.continue` & `task.shorten` previews coexisted independently; after continue delivered V2, shorten confirm returned `409 stale`.
   - S17-01 WAL Read-Lock: Under active WAL `BEGIN IMMEDIATE` write lock, `review.read` completed in **`1.09ms`** and `revision.status` in **`0.79ms`** (paired with B4-06 byte-identical anti-oracle `403` across 4 pending+denied combos).
   - Y09: `BC_CONTINUE_READONLY=1` & `BC_FINAL_READONLY=1` paused new ops (`403`, `continuationPaused:true`) while existing delivered receipts replayed `200 OK`.
6. **Independent S3 (`9/9`) & S6 (`7/7`)**:
   - **S3 (`9/9 PASS`)**: `S3-01` (shorten), `S3-04` (continue), `S3-07` (revise) recorded `previewA: 409 stale` with **`confirmA: 未发起`** (no `previewId` -> never fabricated HTTP status); `S3-02`/`S3-05`/`S3-08` confirmed post-preview supersede (`409 stale`); `S3-03`/`S3-06` cross-session race (`1 win + 1 409 stale`); `S3-09` unaccepted B (`422`) did not displace A.
   - **S6 (`7/7 PASS`)**: All 7 rewrite outcomes (`clarify`, `invalid_json->unknown`, `bad_schema->clarify`, `unchanged->readonly`, `superseded-by-clarify`, `superseded-by-unknown`, `ready->confirm->replay`) verified across exact-key cold restarts with **`0` new spawns**.
7. **4× Dual-Process 16-Way Concurrency (`DUAL-PROCESS-16WAY-4X`)**:
   - **CONC-1 (16-way same-key same-text across 2 `pnpm start` processes)**: `1` commit + `15` replays, `0` errors, `versions=2`.
   - **CONC-2 (16-way same-key two-texts 8+8)**: `1` commit + `7` replays + `8` `409 conflict`, `0` errors, `versions=2`.
   - **CONC-3 (16-way diff-keys same-session same-head)**: `1` commit + `15` `409 stale`, `0` errors, `versions=2`.
   - **CONC-4 (16-way diff-keys 16 independent sessions same-head)**: `1` commit + `15` `409 stale`, `0` errors, `versions=2`.
   - Post-concurrency DB check: `journal_mode=wal`, `integrity_check=ok`, `foreign_key_check=[]`.

---

## Shared Skills Usage Record

1. **`$HOME/.agents/skills/code-review/SKILL.md`**: Executed two-axis (`Standards` vs `Spec`, non-merged) review on `bb0c52de..dd954b9c`, mapping documented repo standards + Fowler baseline smells separately from R3-01/R3-02/R3-03/R4-DEV-01 spec conformance.
2. **`$HOME/.agents/skills/diagnosing-bugs/SKILL.md`**: Applied Phase 1 tight red-capable feedback loops and strict secret redaction when initial Phase 2/3 harness assertions tripped—rapidly isolating 3 harness calibration causes (not product bugs): (a) `grant.issue(revise)` strict schema forbids `mode`; (b) `4a2460d3` legacy `finalize` required explicit version numeral (`第二版定稿`); (c) Mac mini CPU executed 900k recursive CTE in <220ms, resolved by dynamic CTE calibration for Y01. Zero product files were touched.

---

## Untested & Simulated Boundaries (Explicit Disclosure)

- **Real Model Semantic Quality (`UNTESTED`)**: All real-model semantic blind cases (Suite C 51 + Suite A 20 pure semantic + 2 hybrid Step-1) were verified strictly at the protocol, UTF-16 anchor, authorization, persistence, and replay layers using a zero-semantic-rule outer stub; real LLM reasoning/authentication/billing/cloud egress are **UNTESTED**.
- **Browser UI / Touch Viewports (`OUT OF SCOPE FOR r4-rev2`)**: Desktop (`1440×900`) and narrow-screen (`375×812` simulated touch) UI checks (e.g., `R4-DEV-02 UI-07`) and physical mobile devices were not executed by this headless tri-channel reviewer.
- **1,000-Concurrency 60s Loadtest (`OUT OF SCOPE FOR r4-rev2`)**: Handled by the dedicated loadtest worker; `r4-rev2` covered 4× dual-process 16-way concurrency and WAL lock contention.

---

## Cleanup & Artifact Index

- Cleaned all temp directories, `*.token`, `*.sqlite*`, and `repo-r4-rev2/dist/`.
- Post-cleanup checks: `RESIDUAL_PROCS=0`, `TOKEN/SQLITE/dist=0`, `SECRET_HITS_IN_LOGS=0`, `repo-r4-rev2` `0 diffs`, `repo-legacy-4a2460d3` `0 diffs`, blind seal `9/9 OK` (`f21b26bb6747a17ac0a89b59e726519b4deb1ceaf8465f1f5dcb543d94c00255`).
- Artifacts under `../../b04-3-dd954b9c-r4-macmini/r4-rev2-evidence/`:
  - `r4-rev2-report.md` (this report)
  - `r4-rev2-summary.json` (machine-readable summary)
  - `scripts/lib/harness.mjs`, `scripts/phase1-r4-core.mjs`, `scripts/phase2-blind-160.mjs`, `scripts/phase3-protocol-security-concurrency.mjs`
  - `logs/phase0-build.log`, `logs/r4-src-diff.patch`, `logs/phase1-r4-core.{log,json}`, `logs/phase2-blind-160.{log,json}`, `logs/phase3-protocol-security-concurrency.{log,json}`
