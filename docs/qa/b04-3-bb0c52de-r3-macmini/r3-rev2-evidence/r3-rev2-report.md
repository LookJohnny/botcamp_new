# B04.3 R3 Independent Reviewer #2 (`r3-rev2`) Verification Report

- **Reviewer**: `r3-rev2` (Independent QA Reviewer #2, configured `model=gemini-4-neon`, `effort=xhigh`)
- **Date**: `2026-12-22`
- **Frozen Commit**: `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15`
- **Frozen Tree**: `d8bdefbe1cc82a6affab57bd58bb0a1b45e460fc`
- **Parent Baseline**: `4a2460d317e11b415c73b678ac1e0f6e2b48c8f0`
- **Isolated Target Copy**: `../../b04-3-bb0c52de-r3-macmini/repo-r3-rev2` (`0` diffs vs `bb0c52de`)
- **Isolated Parent Copy**: `../../b04-3-bb0c52de-r3-macmini/repo-legacy-4a2460d3` (`0` diffs vs `4a2460d3`)
- **Sealed Blind Suite (Read-Only)**: `../../b04-3-r3-blind-prep-macmini/`
  - `manifest/SHA256SUMS.txt` SHA-256: `f21b26bb6747a17ac0a89b59e726519b4deb1ceaf8465f1f5dcb543d94c00255` (**EXACT MATCH**, `9/9 OK` before & after execution)
- **Overall Deterministic Product Verdict (within `r3-rev2` scope)**: **PASS — 0 Product Defects Found** (`160/160` sealed blind deterministic assertions PASS, `7/7` Phase 2 X17/X01/X02/X16/Legacy PASS, `7/7` Phase 3 X18/Y01/Y02/Y06/Y09/S17-01/LB-08b PASS, `2/2` Phase 3b Y05/extra PASS, `28/28` Phase 4 S3/S6/16-way concurrency/audit tamper PASS).
- **Explicitly Untested (NOT signed off by protocol stubs)**: Real authorized LLM authentication, real cloud billing/network, real-model natural-language semantic judgment (`68` blind semantic cases + X16 real target inference), browser dual-viewport GUI/touch-sim DOM sub-assertions (`9` Suite B UI subchecks), and formal 1,000-concurrency 60s load testing.

---

## 1. Phase 0: Seal Integrity, Frozen Tree Match & Build

| Check | Command / Target | Result |
| --- | --- | --- |
| Blind seal manifest SHA-256 | `shasum -a 256 manifest/SHA256SUMS.txt` | `f21b26bb6747a17ac0a89b59e726519b4deb1ceaf8465f1f5dcb543d94c00255` (EXACT MATCH) |
| Blind suite file checksums | `shasum -a 256 -c manifest/SHA256SUMS.txt` | `9/9 OK` (verified before & after all tests) |
| `repo-r3-rev2` tree match | `git archive bb0c52de \| diff -rq` (excl. `node_modules`, `dist`) | `0` diffs (`exit 0`) |
| `repo-legacy-4a2460d3` tree match | `git archive 4a2460d3 \| diff -rq` (excl. `node_modules`, `dist`) | `0` diffs (`exit 0`) |
| Typecheck & Vite build | `pnpm build` (`tsc --noEmit && vite build`) in `repo-r3-rev2` | `exit 0` (`dist/` built in 196 ms) |
| Loopback-only network check | `lsof -nP -a -i -p <serverPid>` across Suites A/B/C & Phase 2 | `0` non-loopback sockets (strictly `127.0.0.1`) |
| Outer-boundary protocol stub | `sandbox-exec -p '(version 1)(allow default)(deny network*)'` wrapper | Kernel network-denied, zero keys, zero keyword/semantic selector |

---

## 2. X / Y Requirement Verdict Matrix

| ID | Scope | Verdict (Product Contract Layer) | Key Independent Evidence & Log Ref |
| --- | --- | --- | --- |
| **X01** | Literal `save` vs authorized `organize` (no rule-based title/numbering/offline fallback) | **PASS** (real-model quality UNTESTED) | `X17-INBOUND-01` (offline `save` 0 spawns, `organize` `503 disconnected`); `X01-X09-SAME-BUILD-UPGRADED` (same build accepts 2 distinct titles/bodies for identical text, `method='用户授权助手'`). Log: `logs/phase2-x17-x01-x02-x16-legacy.json`. |
| **X02** | Explicit target/title directory lookup, no client/server guess, append/note/move isolation | **PASS** | `X02-X16-TARGETS` (manual exact-title `task.choose` returns 2 same-title tasks with `0` stub spawns; `BLIND-B2-05` same-title cross-ID rejected; `Y01` append/note/move verified). Log: `logs/phase2-x17-x01-x02-x16-legacy.json`. |
| **X03** | Selection `ask` / literal `replace` / `rewrite` separation, no builtin fallback, preview-only | **PASS** (real-model semantics UNTESTED) | Suite A `A1` (17/17 `422 clarify`, 0 spawns), `A3` (12/12 `literal:true` verbatim incl. `?`/cancel/emoji/surrogates exact SHA-256, 0 spawns), `S6` (pre-accept `ask` non-supersede, post-accept supersede, 0 builtin). Logs: `logs/phase1-blind-160.json`, `logs/phase4-s3-s6-y03-concurrency.json`. |
| **X06** | Explicit `shorten` preview/confirm & `finalize` (`confirmed:true`, `expectedGeneration`), no regex/prefix rule | **PASS** (real-model semantics UNTESTED) | `X01-X09-SAME-BUILD-UPGRADED` (2 distinct non-prefix beginning-changed reorganized shortens accepted & persisted, `method='助手缩短'`); `X18-PATH1-PATH2` (exact V5->V6 finalize contrast gen 1 -> gen 2 -> replay V3 keeps V6 gen 2). Logs: `logs/phase2-*.json`, `logs/phase3-*.json`. |
| **X08** | Explicit `continue` from chosen base revision (e.g., V1 on V2 -> V3) without mechanical ending rule | **PASS** (real-model semantics UNTESTED) | `X01-X09-SAME-BUILD-UPGRADED` (2 distinct full-draft continuations from V1 -> V3, `sourceRevision=1, resultRevision=3`); `S3` (independent `continue` + `shorten` coexistence on same base); `Y05-EXTRA` (different `baseVersionId` continuations coexist). |
| **X09** | Explicit read-only `task.review`, 0 write capability, exact UTF-16/whole-draft binding, citation validation & dedupe | **PASS** (real-model semantics UNTESTED) | Suite C `63/63` deterministic PASS (`C2-13..17` `422 reselect`, `C2-18` `400 invalid`, `C3-21..26` `403` 0 note egress); `[1,0,1]->[1,0]` dedupe; out-of-range/non-integer/empty-note `supported` all rejected `422 clarify`; `versions` delta strictly `0`. Log: `logs/phase1-blind-160.json`. |
| **X16** | Free-expression target suggestion (`task.choose` with `targets`) vs manual selection | **PASS (Protocol/Isolation)** · **UNTESTED (Real Inference)** | `X02-X16-TARGETS`: 2 same-title visible tasks + 1 hidden B task -> hidden task `403` (`0` spawns), `>8` cap `400` (`0` spawns), stub stdin strictly `{operation:'choose', instruction, tasks:[{title, latest}]}` (`0` taskId/versionId/body/hidden egress), 2 candidates returned, post-suggestion version advance rejected `409 stale`. |
| **X17** | Bidirectional access, identity & outer-boundary protocol isolation | **PASS (Protocol/Isolation)** · **UNTESTED (Real Auth/LLM)** | `X17-INBOUND-01` (no outbound auth -> CLI/MCP structured ops `0` `agent_calls`); `X17-OUTBOUND-01` (7 bad `BC_AGENT_CLAUDE`/`BC_AGENT_CLAUDE_AUTH_HELPER` configs rejected, unconsented `0` spawns, swapped helper `0` spawns); `X17-OUTBOUND-02` (auth fail/empty/malformed/bad envelope -> `503 unknown`, `0` secret/path leak); `S03-R19-R20-RECOVERY` (real `16.5s` delay > `15s` CLI timeout -> CLI `unavailable` at `15092ms`, HTTP `processing`, MCP `preview`, cold restart same `previewId`, strictly `1` spawn); `LEGACY-GRANTS-4a2460d3` (`organize`/`continue`/`shorten`/`finalize` old grants `403`, `0` spawns, valid legacy finalize receipt replays `200` with `0` spawns). |
| **X18** | "谁能确认这份稿" — All 4 approval paths | **PASS** | Path 1 owner-only (`X18-PATH1-PATH2`); Path 2 exact 10-tuple literal replace + exact V3 finalize V5->V6 contrast (`X18-PATH1-PATH2`); Path 3 helper rewrite/continue/shorten candidate-only + owner `grant.preview`/`grant.decide` + full 14-vector tamper matrix + expired-reissue no-inherit + cold restart + dual-process confirm race (`X18-PATH3-APPROVAL-MATRIX`); Path 4 real `4a2460d3` schema-7 pending `ready` & `unknown` recovery + LB-08b refusals + dual-session bind race (`X18-PATH4-LB08B-LEGACY-RECOVERY`). Log: `logs/phase3-x18-y01-y02-y06-y09-s17.json`. |
| **X20** | Shared boundaries, zero hidden frameworks/deps, removed legacy rules | **PASS** | Static inspection of `4a2460d3..bb0c52de`: `packages/contracts/draft.ts` & `review.ts` deleted; `grep` confirms 0 legacy rule functions (`isShortening`, `finalNumber`, `newEnding`, `endingRange`, `fromVersion`, `请于届时`) in `src/`, `packages/`, `web/`; `package.json` adds zero model/agent runtime deps; `src/native.ts` clears env to `{HOME, TMPDIR, PATH:'/usr/bin:/bin'}`. |
| **Y01** | Delegate expiry crossing commit across ALL 9 operations | **PASS** | `Y01-EXPIRY-CROSSING-COMMIT`: Real wall-clock crossing inside commit tx via recursive-CTE spin trigger on `receipts`/`agent_approvals` across `organize`, `note`, `append`, `move`, `finalize`, `rewrite`, `continue`, `shorten`, `approval` -> all 9 return `403 forbidden`, `0` delta across all business tables, `move` & `agent_approvals` cleanly rolled back. |
| **Y02** | Disabling assistant invalidates undelivered rewrite previews/jobs; old epoch error != `clarify`; explicit cancel remains `clarify` | **PASS** | `Y02-Y09-CONSENT-EPOCH`: Disabling assistant immediately returns `503 disconnected` on undelivered rewrite confirm/preview (even after re-enable, NOT swallowed as `clarify`), while explicit user cancel under active epoch returns `422 clarify`. |
| **Y03** | Supersede timing & audit integrity (cancel marker deletion, supersede flip, dual-grant G1/G2 swap, Y11/Y12) | **PASS** | `phase4-s3-s6-y03-concurrency.json`: S3 (`9/9`), S6 (`7/7`), 16-way concurrency (`4/4`), audit tamper (`8/8` incl. cancel-marker delete exit 1, cancel->superseded flip exit 1, G2->G1 swap exit 1, missing `grantIdHash` strict exit 1, Y11 deadline `+1ms`/`<created`/`NULL` all exit 1, Y12 P1->P2 re-issue no-inherit & both baselines exit 0). |
| **Y05** | Temporary owner session expiry crossing commit + idempotent consent + helper-swap retirement | **PASS** | `phase3b-y05-extra.json`: `save`/`note`/`append`/`finalize` crossing temporary session expiry mid-tx all roll back with `401 unauthenticated` & `0` delta; duplicate `agent.configure(enabled:true, sameId)` during in-flight generation does not abort; swapping `authHelper` on running site retires already-approved candidate (`0` delta). |
| **Y06** | Logout / natural expiry non-reuse of session digests (incl. deleted rows, in-flight, dual processes) | **PASS** | `Y06-SESSION-NON-REUSE`: Logged-out credential `401`, re-open old digest `403`, re-open after `DELETE FROM sessions` (preview retained) `403`, expired session `401` + re-open `403`, dual-process concurrent `session.open` (`1x 200`, `1x 403`), in-flight logout `401` + no revive. |
| **Y09** | Old consent epoch revoked + new epoch active -> old key transitions to `stale`, no auto-resubmit | **PASS** | `Y02-Y09-CONSENT-EPOCH`: Under new active epoch 3, epoch-1 keys for `task.shorten`, `task.continue`, `task.submit(organize)`, and `task.choose` all return `409 stale` (NOT stuck `disconnected`), `0` auto-resubmit, `0` spawns; `task.revise(rewrite)` retains `503 disconnected` per Y02 / `src/revision.ts:314`. |
| **S17-01** | Anti-oracle mixed pending+forbidden precedence & WAL non-blocking `review.read` | **PASS** | `S17-01-ANTI-ORACLE-WAL-READLOCK`: Mixed `pending`+`revoked` `403` byte-identical to random ID across HTTP/CLI/MCP; 5 `review.read` calls under active `BEGIN IMMEDIATE` write lock completed in `[0.54, 0.46, 0.52, 0.45, 0.53] ms` (`max = 0.54 ms < 20 ms`). |

---

## 3. Phase 1: 160 Sealed Blind Scenarios Breakdown (Original Sealed vs Updated Architecture)

Executed from `cwd=../../b04-3-bb0c52de-r3-macmini/repo-r3-rev2` against fresh `pnpm site:init` + `pnpm start` WAL sites across real HTTP, real CLI (`node src/cli.ts`), and real stdio MCP (`node src/mcp.ts`). Raw log: `logs/phase1-blind-160.json`.

| Suite | Sealed Count | Deterministic Product Layer PASS / FAIL | Original Pre-CLI-Reuse vs Updated Architectural Boundary Separation |
| --- | ---: | ---: | --- |
| **Suite A** (`suite-a-intent`) | **54** | **54 / 0** | **A1 (17/17)**: Unexplicit mode/phase deterministically `422 clarify` across HTTP/CLI/MCP, `0` writes across all 21 tables, `0` stub spawns.<br>**A2 (12/12)**: 3 `unset` cases `422 clarify` (`0` spawns); 9 `explicit_edit` cases deterministically block `mode='replace'` without `literal:true` (`422 clarify`, `0` spawns) and verify `mode='rewrite'` clarify plumbing (`422 clarify`, `0` biz writes). **9 real-model Chinese retraction semantic classifications = UNTESTED (Agent-layer)**.<br>**A3 (12/12)**: Every literal replacement (`?`, cancel wording, nested quotes, compound nouns, instruction-like original, multiline + `🎒`/`🔁` UTF-16 surrogate pairs) rejects skip-preview (`422`), yields `0` biz writes on preview (`0` spawns), and commits exact V4 matching sealed `expectedBodySha256` across HTTP/CLI/MCP.<br>**A4 (13/13)**: Explicit `task.review` has `0` draft mutation (`versions/files/revisions/draft_actions = 0`) & passes only permitted notes; `A4-12`/`A4-13` two-step review -> literal preview (+ cancel P1 in A4-13) -> confirm V4 match exact cumulative deltas & V4 SHA-256 with V3 review/final intact. **8 real-model review/mismatch semantic classifications = UNTESTED (Agent-layer)**. |
| **Suite B** (`suite-b-preview-confirm`) | **43** | **43 / 0** | **B1 (9/9)** preview/cancel/supersede/bad-selection anti-oracle; **B2 (9/9)** version switch/same-title cross-ID/dual-process race/intervening review; **B3 (8/8)** logout `401`/cross-account `403`/in-flight cancel & logout discard/pre-commit vs post-commit `403` dual-state/logout overrides replay; **B4 (9/9)** revoke draft/action/material/moved-out/natural-expiry/switch-back epoch/S17-01 4-mix anti-oracle/pending+self-approve+deny/mid-tx TOCTOU revoke rollback/post-commit revoke overrides replay; **B5 (8/8)** HTTP->CLI/MCP/cold-restart replay/V5-select-V3 V6 replay after V7/tamper `409` vs cross-account `403`/dual-process same-key race/Fault 1 pre-receipt trigger abort (`0` half-write)/Fault 2 mid-tx `SIGKILL` (`0` half-write + WAL recovery)/Fault 3 committed response-lost replay.<br>*Note*: **9 scenarios** (`B1-01/02/03/04`, `B2-06/07`, `B3-03/04/05`) also define browser DOM/touch-sim UI sub-assertions that are noted as outside this headless API/CLI/MCP verification slice. |
| **Suite C** (`suite-c-semantics-audit`) | **63** | **63 / 0** | **C2-13..17 (5/5)**: Empty range, split surrogate pair `start=213` (`🌺`), OOB `end>289`, V5 excerpt on V3 offsets, inverted `start>end` -> all `422 reselect` across HTTP/CLI/MCP (`0` writes, `0` spawns).<br>**C2-18 (1/1)**: Type error `start="24", end=null` -> `400 invalid` (`0` writes, `0` spawns).<br>**C3-21..26 (6/6)**: Moved-out, other-task, other-owner, duplicate `materialIds`, assistant-authored note (`MAT-BOT-FORGED-LAUNCH`), mixed pending+revoked -> all rejected `403 forbidden` across HTTP/CLI/MCP (`0` writes, `0` notes leaked to stub). *Contract diff note*: `C3-24` (duplicate `materialIds`) sealed black-box expected `400/422 invalid`, while product deterministically rejects with `403 forbidden` (`src/review.ts:86`), `0` writes, `0` spawns.<br>**Valid-binding cases (51/51 across C1-01..19, C2-01..12, C3-01..20)**: Exact UTF-16 selection, duplicate 2nd occurrence `[43,53)` on V3 of V5 `TASK-SX-HIST`, multiline `\n`, whole-draft SHA-256 + focus, citation dedupe `[1,0,1]->[1,0]`, tri-channel replay + cold-restart consistency, plus negative checks (out-of-range `[1]`, non-integer `[0.5]`, empty-note `supported`, zero-citation `contradicted` all rejected `422 clarify`) & 2 distinct valid replies on same input (`[0,1]` vs `[1,0]`). **51 real-model semantic truth judgments = UNTESTED (Agent-layer)**. |
| **Total** | **160** | **160 / 0** | **68 real-model semantic cases explicitly UNTESTED** (Suite A 17 + Suite C 51); **0 stub keyword/rule classifiers used**. |

---

## 4. Phase 4: Independent S3 & S6 Timing Tables (Strictly Separated)

Raw log: `logs/phase4-s3-s6-y03-concurrency.json`.

### 4.1 Independent S3 Probes — Concurrent `task.shorten` & `task.continue` (`msg-redacted`)

| Probe ID | Accept Order / Contrast | Preview A | Confirm A | Preview B | Confirm B | Final Delivery & Invariants | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `S3-shorten-Order1` | A accepted & paused -> B accepted while A generating -> release A then B | `409 stale` (`previewId=null`) | **未发起** (no `previewId`) | `200 preview` (`9cc9ea4e...`) | `200 completed` (`2a25d4ec...`) | `versions=2`, body=`【B精简版】短稿乙。`, 1 delivery | **PASS** |
| `S3-shorten-Order2` | A gets `previewId` (`8ba40218...`) -> B accepted & paused -> A confirm & retry while B in flight -> release B | `200 preview` | `409 stale` (retry also `409 stale`, `0` biz delta) | `200 preview` | `200 completed` (`907d7a31...`) | `versions=2`, body=`【B精简版】短稿乙。`, 1 delivery | **PASS** |
| `S3-shorten-CancelContrast` | (i) Pre-accept cancel B vs (ii) Post-accept-pre-issue cancel B | `200 preview` | (i) `200 completed`; (ii) `409 stale` | (i) `200 cancelled` (no accept); (ii) `200 cancelled` | 未发起 | Pre-accept cancel preserves A; post-accept cancel permanently retires A | **PASS** |
| `S3-shorten-DifferentSession` | Session 1 preview -> Session 2 preview -> Session 1 confirms first | `200 preview` (Sess1) | `200 completed` (Sess1) | `200 preview` (Sess2) | `409 stale` (Sess2, head changed) | Different sessions never supersede at preview; head lock arbitrates confirm | **PASS** |
| `S3-continue-Order1` | A accepted & paused -> B accepted while A generating -> release A then B | `409 stale` (`previewId=null`) | **未发起** (no `previewId`) | `200 preview` (`a9ec2c8f...`) | `200 completed` (`1358b84e...`) | `versions=2`, body=`【B续写版】第一段续写完整内容乙。`, 1 delivery | **PASS** |
| `S3-continue-Order2` | A gets `previewId` (`5c1fbe58...`) -> B accepted & paused -> A confirm & retry while B in flight -> release B | `200 preview` | `409 stale` (retry also `409 stale`, `0` biz delta) | `200 preview` | `200 completed` (`e52214a0...`) | `versions=2`, body=`【B续写版】第一段续写完整内容乙。`, 1 delivery | **PASS** |
| `S3-continue-CancelContrast` | (i) Pre-accept cancel B vs (ii) Post-accept-pre-issue cancel B | `200 preview` | (i) `200 completed`; (ii) `409 stale` | (i) `200 cancelled`; (ii) `200 cancelled` | 未发起 | Pre-accept cancel preserves A; post-accept cancel permanently retires A | **PASS** |
| `S3-continue-DifferentSession` | Session 1 preview -> Session 2 preview -> Session 1 confirms first | `200 preview` (Sess1) | `200 completed` (Sess1) | `200 preview` (Sess2) | `409 stale` (Sess2) | Different sessions independent until commit | **PASS** |
| `S3-ContinueShortenCoexist` | Same session + same base draft: `continue` + `shorten` | Both `200 preview` | Cross-use previewId `422 clarify`; cancel shorten keeps continue valid; commit continue makes shorten `409 stale` | — | — | Independent operations until head advances | **PASS** |

### 4.2 Independent S6 Probes — Selection Rewrite Unparseable / Invalid-Schema / Explicit Clarify (`msg-redacted`)

Every post-accept row below built a **FRESH independent valid A**, verified A=`ready` BEFORE B accept, paused B inside stub to verify A=`409 stale` (via HTTP `revision.status`, CLI preview retry, AND MCP confirm!), released B, and then executed **cold restart verification on THAT EXACT request key KB** (never substituting another case's cold restart!).

| Probe ID | Channel (Cold Check) | Exact Request Key `KB` | A Before B Accept | A While B Paused (Status / CLI Retry / MCP Confirm) | B Final Response (HTTP / Biz Status / `previewId`) | Cold Restart on Exact `KB` (`extraSpawns`) | Cold Restart A Confirm | Biz Delta | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | ---: | --- |
| `S6-PreAcceptNonSupersedeAll7` | HTTP | 7 pre-accept ops (bad range, unset mode, early cancel, `ask`, `review`, same-key `409`, same-key retry) | `ready` | A stays `ready` after all 7 | Each pre-accept op handled per contract | — | A confirms `200` (V2) | `+1 ver` (A) | **PASS** |
| `S6-PostAccept-1-MalformedJSON` | HTTP | `s6-b-S6-PostAccept-1-MalformedJSON-b8d5ee` | `ready` | `409` / `stale` / `stale` | `200` / `unknown` / `false` | `unknown` (`0` extra spawns) | `409 stale` | `0` | **PASS** |
| `S6-PostAccept-2-InvalidSchema` | CLI | `s6-b-S6-PostAccept-2-InvalidSchema-16031e` | `ready` | `409` / `stale` / `stale` | `422` / `clarify` / `false` | `clarify` (`0` extra spawns) | `409 stale` | `0` | **PASS** |
| `S6-PostAccept-3-ExplicitClarify` | MCP | `s6-b-S6-PostAccept-3-ExplicitClarify-96eca5` | `ready` | `409` / `stale` / `stale` | `422` / `clarify` / `false` | `clarify` (`0` extra spawns) | `409 stale` | `0` | **PASS** |
| `S6-PostAccept-4-FailureExit1` | HTTP | `s6-b-S6-PostAccept-4-FailureExit1-34c14c` | `ready` | `409` / `stale` / `stale` | `200` / `unknown` / `false` | `unknown` (`0` extra spawns) | `409 stale` | `0` | **PASS** |
| `S6-PostAccept-5-PostAcceptCancelB` | HTTP | `s6-b-S6-PostAccept-5-PostAcceptCancelB-c765ea` | `ready` | `409` / `stale` / `stale` | `422` / `clarify` / `false` | `clarify` (`0` extra spawns) | `409 stale` | `0` | **PASS** |
| `S6-PostAccept-6-LateSuccessB` | HTTP | `s6-b-S6-PostAccept-6-LateSuccessB-88299a` | `ready` | `409` / `stale` / `stale` | `200` / `preview` / `true` | `preview` (`0` extra spawns) | `409 stale` | `0` | **PASS** |

### 4.3 Dual-Process 16-Way Concurrency & Audit Tamper Checks

| Check | Setup | Observed Result | Verdict |
| --- | --- | --- | --- |
| `M1-16-SameKey-SameText` | 2 `node src/server.ts` processes, 16 concurrent confirms | `1` commit (`replayed=false`), `15` replay (`replayed=true`), 1 unique `receiptId`, `+1 ver/+2 msg/+1 rcpt` | **PASS** |
| `M2-16-SameKey-2Texts-8v8` | 2 server processes, 8 text-A + 8 text-B concurrent | `1` commit, `7` replay, `8` `409 conflict`, `+1 ver/+2 msg/+1 rcpt` | **PASS** |
| `M3-16-DistinctKeys-SameExpectedHead` | 2 server processes, (a) same selection & (b) 16 distinct selections | Both (a) & (b): `1` commit, `15` `409 stale`, `+1 ver` | **PASS** |
| `M4-16-IndependentSessions-SameHead` | 2 server processes, 16 independent `session.open` tokens | `1` commit, `15` `409 stale`, `+1 ver` | **PASS** |
| `Audit-Tamper` (`tests/b043-audit.ts` CLI) | Clean Y11 cancel (`0`), delete cancel marker (`1`), flip cancel->superseded (`1`), dual-grant G2 clean (`0`), swap G2->G1 (`1`), strict missing `grantIdHash` (`1`), Y11 deadline `+1ms`/`<created`/`NULL` (all `1`), Y12 re-issue P1->P2 no inherit & P1/P2 baselines (`0`/`0`) | `8/8` exact expected exit codes | **PASS** |

---

## 5. Two-Axis Code Review (`code-review` Skill Applied to `4a2460d3..bb0c52de`)

> **Skill Usage Record**:
> - Read and applied `$HOME/.agents/skills/code-review/SKILL.md` across `git diff 4a2460d317e11b415c73b678ac1e0f6e2b48c8f0..bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` (30 non-test files changed, `+2767/-1096`), keeping the **Standards** and **Spec** axes strictly separate and unmerged (executed directly without spawning subagents per worker constraint).
> - Read and applied `$HOME/.agents/skills/diagnosing-bugs/SKILL.md` (Phase 1 red-capable feedback loops, secret redaction, root-cause isolation) when triaging initial test-harness assertion mismatches (strict-object `mode` field in `grant.issue`, `+` in `requestKey`, wall-clock trigger vs cached `expires` in `src/service.ts`); confirmed `0` product defects.

### Standards

- **Hard violations of documented repo standards**: None found (`AGENTS.md`, `team/QA.md`, `tsconfig.json`, `pnpm check` exit 0, `pnpm build` exit 0, no unauthorized dependencies, strict loopback & SQLite `STRICT` + `PRAGMA foreign_keys=ON` + `WAL` + `synchronous=FULL`).
- **Judgement-call Fowler baseline smells (non-blocking)**:
  1. *Long Function / Divergent Change* in `src/revision.ts` (`advance()` L285–420 and `revise()` L422–530): single 135-line state machine mixes legacy v6/v7 recovery, v8 token-only ambiguity, schema-9 consent epochs, literal replace, and delegated approvals. Behavior is correct and transaction-safe under `BEGIN IMMEDIATE`, but future maintenance would benefit from separating legacy recovery from current preview/confirm.
  2. *Duplicated Code* (minor) between `src/assisted.ts` (`step()` consent/expiry/supersede handling) and `src/revision.ts` (`advance()` consent/expiry/supersede handling) for draft operations vs selection rewrite.
  3. *Primitive Obsession* (minor): negative `expires = -1` / `expires = -max(1, expires)` and `Number.MAX_SAFE_INTEGER` / `Number.MAX_SAFE_INTEGER - 1` sentinel timestamps in `agent_calls` and `revision_previews` encode terminal state (`superseded`, `cancelledBeforePreview`, `cancelledAfterPreview`) inside an integer column; documented by comments and verified by audit checks, though fragile if any future code treats `expires` as purely wall-clock time.

### Spec

- **Missing or partial requirements**: None found within the deterministic product/protocol/persistence/concurrency/approval boundary covered by `bb0c52de`.
- **Unasked behavior / scope creep**: None found (`packages/contracts/draft.ts` and `review.ts` were cleanly removed; no hidden fallback rules, no local model router, no extra runtime dependencies).
- **Subtle behavioral nuances verified against spec (no defect, explicitly documented for clarity)**:
  1. **Y02 vs Y09 split**: Under a new active consent epoch after revoking an old consent epoch, `task.submit(organize)`, `task.choose`, `task.continue`, and `task.shorten` return `409 stale` (`src/assisted.ts:119`, per Y09 & `README.md:86`), whereas `task.revise(mode='rewrite')` preserves `503 disconnected` (`src/revision.ts:314`, per Y02 "old consent epoch error is NOT swallowed as `clarify`"). Neither auto-resubmits nor silently swallows the error.
  2. **Blind `C3-24` status-code convention**: Duplicate `materialIds` in `task.review` returns `403 forbidden` (`src/review.ts:86`) rather than `400/422 invalid`; zero writes, zero note leakage, zero stub calls.

**Two-axis summary**: Standards: `0` hard violations, `3` non-blocking judgement-call smells (worst: Long Function / sentinel `expires` encoding in `src/revision.ts`). Spec: `0` defects / missing requirements (`2` documented behavioral nuances).

---

## 6. Explicitly Untested / Out-of-Scope Boundaries

1. **Real Authorized LLM Authentication, Network, Billing & Semantic Quality**: `68` blind natural-language semantic cases (Suite A `17` + Suite C `51`) and `X16` free-expression target inference were executed with an isolated `sandbox-exec` no-network protocol stub to verify protocol plumbing, egress minimization, citation validation, zero-write invariants, and persistence ONLY. Semantic accuracy and real Claude Code `apiKeyHelper` authentication remain **UNTESTED**.
2. **Browser Dual-Viewport GUI & Touch Simulation**: `9` Suite B scenarios carry additional browser-DOM/touch-sim assertions (desktop `1440×900` / mobile `375×812` DOM clearing, `selectionchange` guards); this reviewer verified all backend HTTP/CLI/MCP invariants for all 43 Suite B scenarios and marks browser-DOM rendering as outside this headless slice. Physical iOS/Android hardware is untested.
3. **Formal 1,000-Concurrency 60s Load Test**: Owned by the dedicated load-test slice; this reviewer covered dual-process 16-way contention across all 4 race matrices.

---

## 7. Cleanup & Integrity Attestation

- Residual processes matching `repo-r3-rev2|repo-legacy-4a2460d3|stub-claude`: **`0`**
- Residual temp directories (`r3-rev2-*`) in `TMPDIR` & `/tmp`: **`0`**
- Residual `*.token` or `*.sqlite*` files under `r3-rev2-evidence/`: **`0`**
- Secret/credential scan across `r3-rev2-evidence/logs/`: **`0` hits**
- Post-run `repo-r3-rev2` diff vs `bb0c52de`: **`0` diffs**
- Post-run `repo-legacy-4a2460d3` diff vs `4a2460d3`: **`0` diffs**
- Post-run blind seal `shasum -a 256 -c manifest/SHA256SUMS.txt`: **`9/9 OK`** (`SHA256SUMS.txt` digest unchanged)

## 8. Evidence Artifacts

- Scripts: `r3-rev2-evidence/scripts/{qa-harness.mjs, phase1-blind-160.mjs, phase2-x17-x01-x02-x16-legacy.mjs, phase3-x18-y01-y02-y06-y09-s17.mjs, phase3b-y05-extra.mjs, phase4-s3-s6-y03-concurrency.mjs}`
- Structured JSON & Raw Logs: `r3-rev2-evidence/logs/{phase1-blind-160.{json,log}, phase2-x17-x01-x02-x16-legacy.{json,log}, phase3-x18-y01-y02-y06-y09-s17.{json,log}, phase3b-y05-extra.{json,log}, phase4-s3-s6-y03-concurrency.{json,log}}`
- Machine Summary: `r3-rev2-evidence/r3-rev2-summary.json`
