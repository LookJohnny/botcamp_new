# B04.3 R5 Independent Reviewer #2 (`r5-rev2`) Verification Report (`98e7166a`)

- **Reviewer**: `r5-rev2` (Tri-Channel `HTTP / CLI / stdio MCP`, R4-04 Closure, R3/R4 Protocol Regression, 160 Sealed Blind Suite & `4×16`-Way Concurrency)
- **Model / Effort**: `gemini-4-neon / xhigh`
- **Frozen Target Commit**: `98e7166a190db83f119c0b7f0bfc030d76882893` (tree `4e427e5c3beb69a765ab4fac8a7d4884449893ff`, parent `dd954b9c35d72544563328d7d019c53a86775b08`)
- **Legacy Parent Verified**: `4a2460d3` (`repo-legacy-4a2460d3`, `96/96 OK`, `0 diffs`)
- **Overall Verdict**: **PASS (`0` blocking defects; `4` non-blocking observations)**
- **Machine-Readable Summary**: `r5-rev2-summary.json`

> **Strict Verification vs Untested Boundary Separation**
> - **Deterministic PASS**: Protocol state machines, auth/binding precedence (`401`/`403`/`409`), WAL locking, atomic transactions, literal replacements (`mode:'replace', literal:true`), UTF-16/surrogate-pair boundaries, anti-oracle responses, legacy grant rejection, fault rollback/WAL recovery, and dual-process `4×16`-way concurrency — all proven with **0 LLM calls / 0 stub semantic rules**.
> - **Protocol PASS (`Real-Model Semantics UNTESTED`)**: All assisted flows (`task.revise(mode:'rewrite')`, `task.review`, `task.revise(phase:'ask')`, `task.continue`, `task.shorten`, `task.submit(organize)`, `task.choose(targets)`) executed via OS-enforced macOS `sandbox-exec -p '(version 1) (allow default) (deny network*)'` no-network/no-key outer protocol stubs + inert `exit 1` auth helper with **zero stub semantic rules**. Real Claude Code CLI auth, cloud inference quality, external network, and billing remain explicitly **`UNTESTED`**.
> - **Out of `r5-rev2` Tri-Channel Scope**: Browser UI DOM/layout (`1440×900`, `375×812` touch-sim) sub-assertions in Suite A/B, physical mobile devices, and the exclusive `>=1,000`-concurrency `>=60s` formal load test (owned by permanent QA).

---

## Phase 0 · Integrity & Build Pre-Check

| Check | Result |
| --- | --- |
| Blind Seal `manifest/SHA256SUMS.txt` SHA-256 | `f21b26bb6747a17ac0a89b59e726519b4deb1ceaf8465f1f5dcb543d94c00255` |
| Blind Seal `shasum -a 256 -c` (Pre) | **9/9 OK** |
| `repo-r5-rev2` vs `git-mirror.git` `98e7166a` (Pre) | **143/143 OK, 0 diffs** |
| `repo-legacy-4a2460d3` vs `git-mirror.git` `4a2460d3` (Pre) | **96/96 OK, 0 diffs** |
| `pnpm build` (`tsc --noEmit && vite build`) | **Exit 0** (`175 ms`) |
| Repo `tests/b043-feedback.test.ts` (independent run) | **3/3 PASS** (`4,432 ms`) |

---

## Two-Axis Code Review (`code-review/SKILL.md`: `dd954b9c..98e7166a`)

Scope: `src/revision.ts` (`+21/-5`) and `tests/b043-feedback.test.ts` (`+103/-0`), reviewed independently along two unmerged axes (no subagents spawned per worker dispatch rules).

### Standards
- **Sources checked**: `AGENTS.md`, `README.md`, `team/Dev.md`, `tsconfig.json` (`strict`, `noUncheckedIndexedAccess`, `erasableSyntaxOnly`), `package.json`, and the 12-item Fowler smell baseline.
- **Hard documented-standard violations**: **0**.
  - TypeScript strict checking (`pnpm check`) passes with exit `0`.
  - Zero local semantic/regex/dictionary classification added; `src/revision.ts` strictly validates structural DB invariants and stored SHA-256 digests.
  - Extracting `rewriteContext(d)` removes three-site inline duplication across `recordCall`, failed-call verification, and `requestCandidate`.
  - `tests/b043-feedback.test.ts` uses synthetic data and `production()` (`pnpm start` + `sandbox-exec` deny-network outer stub + inert `exit 1` helper), matching `README.md` test discipline.
- **Baseline smells (judgement calls, non-blocking)**:
  1. `src/revision.ts:410-423` — **Possible Inlined Guard Cluster (adjacent to Data Clumps / Feature Envy)**: 18 conjunctive invariant checks across `d`, `plan`, `job`, `call`, and an inline `agent_approvals` query are placed directly inside `advance()`. Extracting a small named helper predicate would clarify intent while preserving behavior (matches the file's terse style).
  2. `tests/b043-feedback.test.ts:11-20` — **Minor Duplicated Code**: `selection()` repeats the `task.submit(save)` + `task.read` setup pattern from sibling `tests/network-*.test.ts` files (acceptable for test self-containment).

### Spec
- **Sources checked**: R4-04 closure specification, R3-03 terminal-state preservation rules, and B04.3 original contracts (`packages/contracts/index.ts`, `README.md`).
- **(a) Missing or partial requirements**: **0**.
  - Auth & binding precedence runs before failed-feedback replay: `identify` (`401 unauthenticated`, line 324), `access` (`403 forbidden` wrong actor/revoked/expired/switched epoch/grant digest, line 328), session & epoch check (`403 forbidden`, line 346), request digest conflict (`409 conflict`, line 354), R3-03 terminal preview states (`superseded -> 409 stale`, `disconnected -> 503 disconnected`, `cancelled -> 422 clarify`, lines 365-369), and head check (`locate -> 409 stale / 422 reselect`, line 389).
  - `call.state === 'failed' && job.state === 'failed'` (lines 410-423) skips `permission(db, auth.owner, options.agent)` only when all 18 empty-slot terminal-failure invariants hold (`value_digest === ''`, `replacement === null`, all output/proposal/preview/receipt/expires/citations columns `NULL`, `0` `agent_approvals`, exact digests & slot binding).
  - Line 429 replays `previewState(plan) === 'unchanged' ? noChange(d) : clarify`, preserving `200 readonly` for owner unchanged, private `422 clarify` for delegated unchanged, and `422 clarify` for clarify across disable/re-enable/restart without spawning or mutating DB state.
  - `agent.configure({ enabled: false })` (`src/agent.ts:88-96`) only touches `state IN ('processing','ready','unknown')`, leaving already-`failed` calls intact while marking `processing`/`ready`/`unknown` rewrites with `cancelledByConsent` (`MAX - 2`) on `revision_previews` only.
- **(b) Scope creep**: **0** (`src/revision.ts` diff is tightly bounded to `rewriteContext` and the failed-feedback replay branch).
- **(c) Wrong / subtle implementation behavior**: **0 blocking defects**.
  - *Non-blocking observation*: At `src/revision.ts:413`, `d.phase !== 'preview'` inside the failed-call guard is unreachable for `cancel` (handled at line 378) and `confirm` (handled at line 392 via `!plan.value_digest` since `value_digest === ''`), acting as safe fail-closed defense-in-depth.
  - *Non-blocking observation*: `tests/b043-feedback.test.ts` does not explicitly assert `session.logout` (`401`) or cross-session (`403`) precedence on failed feedback replay; our independent `P1-R404-AUTH` suite verified both PASS across HTTP/CLI/MCP.

**Code Review Summary**: Standards — **0 hard violations, 2 non-blocking judgement-call smells** (worst: inlined 18-predicate guard at `src/revision.ts:410-423`); Spec — **0 missing requirements, 0 scope creep, 0 implementation defects** (worst: 2 non-blocking observations).

---

## Phase 1 · Independent `R4-04` Closure & R3/R4 Protocol Regression (`7/7 PASS`)

| Suite ID | Scope | Verdict | Key Measured Evidence |
| --- | --- | --- | --- |
| `P1-R404-CORE` | Owner `clarify`/`unchanged` + Delegated (`revise` & `request`) `clarify`/`unchanged` across initial -> pre-toggle -> `enabled:false` -> `enabled:true` (gen `2->3`) -> cold restart (agent on & agent off) -> head advance (`409 stale`) on HTTP/CLI/MCP | **PASS** | `5` initial spawns total; **`0` new spawns** and **`0` DB mutations** across all 22 tables on every retry; owner unchanged=`200 readonly`, owner clarify & delegated clarify/unchanged=`422 clarify`, `revision.status`=`422 clarify`; head advance=`409 stale`; WAL/v9/ok/fk=0 |
| `P1-R404-AUTH` | Auth & binding precedence BEFORE replay (even while agent disabled) on HTTP/CLI/MCP | **PASS** | Logged-out session -> `401 unauthenticated`; wrong actor (`b`/`reader`), wrong session (`tok2`/`a.token` on `tok1`'s key), revoked grant, switched epoch, delegated altered instruction -> `403 forbidden`; owner altered instruction/`mode:replace`/`phase:ask` -> `409 conflict`; `4` spawns total |
| `P1-R303-BOUNDARIES` | All original R3-03 boundaries + dual-process cancel-vs-disable race (both winners verified) | **PASS** | Explicit cancel (`422 clarify` / `status:cancelled` / `MAX`), owner deny (`422 clarify` / `status:cancelled` / `MAX`), supersede (`409 stale` / `<0`), ready & in-flight consent-disable (`503 disconnected` / `status 409 stale` / `9007199254740989` ONLY on `revision_previews`, `0` on `agent_calls`/`agent_approvals`), delivered replay (`200 completed, replayed:true`); dual-process race verified cleanly for **both** `cancel-won` (`MAX`) and `disable-won` (`MAX-2`), `0` 500s |
| `P1-R301-GRANT-PREVIEW` | `grant.preview` under active 2s WAL write lock (uncommitted revoke+deny) + `data_version` churn + atomic `grant.decide` | **PASS** | HTTP list **`1.28 ms`**, HTTP detail **`0.98 ms`** (`<50 ms`); CLI `93.36 / 88.03 ms`; MCP `16.91 / 2.03 ms`; uncommitted revoke/deny invisible; `0` DB writes; concurrent `data_version` churn **`30/30 OK`** (6 live commits); `grant.decide` waited `511 ms` behind 400ms `BEGIN IMMEDIATE` lock + `409`/`403` re-verification |
| `P1-R302-REVIEW-ASK` | `task.review` & `task.revise(phase:'ask')` full lifecycle on HTTP/CLI/MCP | **PASS** | Live `401` first -> delivered `task.review` replay survives disable/re-enable -> disabled `503 disconnected` -> re-enabled `409 stale` -> explicit new keys **`6/6`** across HTTP/CLI/MCP |
| `P1-R4DEV01-CX0102` | Owner-denied delegated `task.shorten` (`CX-01`) & `task.continue` (`CX-02`) vs non-denied controls across 4 stages on HTTP/CLI/MCP | **PASS** | Denied `confirm` stays **`422 clarify`** across all 4 stages (enabled -> disabled -> re-enabled -> cold restart, `4` spawns total, `0` new spawns); controls follow **`200 pending -> 503 disconnected -> 409 stale -> 409 stale`** |
| `P1-INVALID-VS-VALID` | Invalid vs valid separation (`SUP/DEEP-P` vs `CX/DEEP-V2`) | **PASS** | Invalid (`continue` missing `sourceId` `400`, `ask+rewrite` `409`, `ask+ask` `400`, 6 legacy underscore MCP names `isError:true`) = **`0` spawns & `0` DB writes**; MCP `tools/list` = **`28` dot-named tools, `0` underscore**; valid tri-channel delivery PASS |

---

## Phase 2 · All 160 Sealed Blind Scenarios (`160/160 PASS, 0 FAIL`)

Executed across **HTTP, real CLI, and real stdio MCP** with **zero stub semantic rules** (pre-scripted synthetic stub replies only; no regex/keyword/intent classification anywhere in the stub).

| Suite | Total | Deterministic PASS | Protocol PASS (`Real-Model Semantics UNTESTED`) | Hybrid (Protocol + Deterministic) PASS | FAIL | Key Notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| **Suite A** (`blind-suite-a.json`) | **54** | **32** (`A1`:17, `A2-unset`:3, `A3-literal`:12) | **20** (`A2-retract`:9, `A4-review/mismatch`:11) | **2** (`A4-12`, `A4-13`) | **0** | All 12 `A3` cases verified exact UTF-16 splice SHA-256 deterministically (`0` spawns) AND via `mode:'rewrite'` protocol stub (`1` spawn) |
| **Suite B** (`blind-suite-b.json`) | **43** | **38** (`B1`:8, `B2`:8, `B3`:6, `B4`:8, `B5`:8) | **0** | **5** (`B1-06`, `B2-09`, `B3-03`, `B3-05`, `B4-07`) | **0** | Exact SHA-256 splices, `0` canary leaks across 15 canaries, dual-process races (`B2-08`, `B5-05`), TOCTOU triggers (`B4-08`), Fault 1 trigger abort (`B5-06`), Fault 2 `SIGKILL` WAL recovery (`B5-07`), Fault 3 dropped response (`B5-08`). BotCamp stores companion notes in `files.note` (1 row/ver, exact V3 note SHA-256 preserved). Browser DOM sub-checks noted out of `r5-rev2` scope. |
| **Suite C** (`blind-suite-c.json`) | **63** | **12** (`C2-13..18`:6, `C3-21..26`:6) | **51** (`C1`:19, `C2`:12, `C3`:20) | **0** | **0** | `C2-14` verified BOTH safe excerpt & runtime lone low-surrogate `\uDF3A` -> `422 reselect`; `C2-18` -> `400 invalid`; citation guards verified (empty on `supported` `422`, out-of-range `422`, `[0,0]` dedup -> `[0]`). *Non-blocking note*: `C3-24` (duplicate `materialIds`) returns **`403 forbidden`** (CLI exit 1, MCP `isError:true`, `0` spawns, `0` writes, `0` false `supported`) vs blind-spec `400/422` guess. |
| **Total** | **160** | **82** | **71** | **7** | **0** | **160/160 PASS (`0` FAIL)** |

---

## Phase 3 · Protocol, Security, `X17/X18/Y01`, `S3/S6` & `4×16`-Way Concurrency (`10/10 PASS`)

| Section ID | Scope | Verdict | Key Measured Evidence |
| --- | --- | --- | --- |
| `P3-X17-INBOUND` | Agent unset + 9 structured ops (+ literal replace) | **PASS** | `agent.info`=`{available:false,enabled:false}`; `10` structured ops PASS; `0` `agent_calls`, `0` spawns; assisted ops `503 disconnected` |
| `P3-X17-OUTBOUND` | 7 bad configs, 4 failure modes, 2 distinct outputs, non-prefix shorten, live swapped auth helper | **PASS** | `7/7` bad configs `available:false` & `0` spawns; `4/4` failure modes (`exit 2`, `SIGKILL`, malformed stdout, >1MB stdout) returned `503 unknown` with **`0` secret sentinel leaks**; `2` distinct outputs on same build; non-prefix shorten accepted (`422` on longer); live swapped auth helper -> `available:false`, `503 disconnected`, **`0` new spawns** |
| `P3-X17-TIMEOUT-15S` | 15s CLI timeout recovery + non-blocking concurrent write | **PASS** | Real CLI timed out at **`15,092 ms`** (`unavailable`, exit `1`); concurrent `task.note` completed in **`2 ms`**; MCP mid-flight `503 unknown`; single receipt recovered post-completion (`1` spawn) |
| `P3-X17-LEGACY-4A2460D3` | Real `4a2460d3` site + legacy grants upgraded to `98e7166a` | **PASS** | Upgraded schema **`7 -> 9`** with pre-upgrade backup (`before-b043-confirm-*.sqlite`, `integrity_check=ok`, `fk=0`); all **6** real `4a2460d3` legacy grants (`submit`, `revise`, `continue`, `shorten`, `finalize`, `review`) rejected **`403 forbidden`**, **`0` spawns**, **`0` egress**, **`0` writes** |
| `P3-X01-X20-SECURITY` | Minimal directory `0` hidden egress, `sandbox-exec EPERM`, empty `cwd`, CSRF, `session.open` | **PASS** | `task.choose(targets)` sent ONLY `{operation,instruction,tasks:[{title,latest}]}` (`0` IDs/bodies/unselected tasks); in-stub TCP probe returned **`EPERM`**; `cwd` verified empty & deleted post-call; CSRF `Origin` `403`; `session.open` digest single-use across logout |
| `P3-X18-FINALIZE` | All 4 finalize paths + 14-vector validation matrix + V5->V6 delegated V3 finalize contrast | **PASS** | `4/4` paths (`owner direct`, `owner replay`, `delegated + revoke`, `BC_FINAL_READONLY=1`); `14/14` validation vectors PASS; delegated V3 finalize remained pinned at `V3 gen 1` after V6 creation, V3 replay did not shift finalization, writer V6 attempt with V3 grant `403` |
| `P3-Y01-EXPIRY-CROSS-COMMIT` | All 9 delegated ops (+ bonus `task.review` = 10) wall-clock expiry crossing commit | **PASS** | Pure-SQL `BEFORE INSERT ON receipts` delay trigger (`4,382,365` CTE iters) + real TTL caused real wall-clock expiry mid-transaction on **`10/10`** delegated ops -> ALL returned **`403 forbidden`** with **`0` partial rows** |
| `P3-Y05-S1701-READLOCK` | `review.read` & `revision.status` `<5ms` under active 1.5s WAL write lock + anti-oracle `403` | **PASS** | `review.read` owner **`0.69 ms`**, delegated **`0.91 ms`**, `revision.status` **`0.47 ms`** (all **`<5 ms`**); uncommitted revoke invisible, committed revoke immediately `403`; anti-oracle `403` bodies strictly identical across HTTP/CLI/MCP |
| `P3-S3-AND-S6` | Independent `S3` (`9/9`, `未发起` tracking) & `S6` (`7/7` + bonus review cold restart) | **PASS** | `S3`: `9/9` PASS (`3` uninitiated confirm-without-previewId cases explicitly logged as `previewId: 未发起`); `S6`: `7/7 (+1 bonus review)` replayed cleanly across HTTP/CLI/MCP after cold restart (`agentMode:'off'`) with **`0` new spawns** & **`0` DB writes** |
| `P3-CONC-1-TO-4` | `4×` Dual-Process 16-Way Concurrency over 2 `pnpm start` servers on same WAL DB | **PASS** | `CONC-1`: `16/16` 200 (`1` fresh, `15` replayed, `+1` ver, `0` 500s); `CONC-2`: `1` winner + `15` `409 stale` (`+1` ver, `0` 500s); `CONC-3`: `16/16` clean (`0` 500s, post-revoke `403`); `CONC-4`: `16/16` clean (`0` 500s, `session.open` strictly `1` winner); WAL / v9 / `integrity_check=ok` / `fk=0` |

---

## Cleanup & Post-Run Integrity Verification

- Removed `../../b04-3-98e7166a-r5-macmini/r5-rev2-tmp/` and `../../b04-3-98e7166a-r5-macmini/repo-r5-rev2/dist/`.
- Residual processes (`r5-rev2` / test servers): **`0`**.
- Residual `*.token`, `*.sqlite*`, or `dist/` files in target/legacy/evidence directories: **`0`**.
- Secret-leakage scan of `r5-rev2-evidence/`: **`0` hits**.
- Post-run `repo-r5-rev2` vs `98e7166a`: **`143/143 OK, 0 diffs`**.
- Post-run `repo-legacy-4a2460d3` vs `4a2460d3`: **`96/96 OK, 0 diffs`**.
- Post-run blind seal `manifest/SHA256SUMS.txt` (`f21b26bb6747a17ac0a89b59e726519b4deb1ceaf8465f1f5dcb543d94c00255`): **`9/9 OK`**.
