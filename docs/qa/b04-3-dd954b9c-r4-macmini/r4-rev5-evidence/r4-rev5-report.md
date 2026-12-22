# B04.3 R4 Independent Reviewer #5 (`r4-rev5`) Verification Report

- **Reviewer Role**: `r4-rev5` (Audit Tool Self-Verification, `BUG-B043-R3-04` & `OBS-B043-R3-05` Closure, R4 P1 `MAX - 2` Sentinel, B03/B041/B042/B043 CLI/API Parity & Sealed Suite C `MV-01..08`)
- **Model & Effort**: Gemini Neon (XHigh) (`gemini-4-neon / xhigh`)
- **Date**: `2026-12-22`
- **Overall Verdict**: **PASS (`188 / 188` independent CLI+API checks passed, `100%` CLI/Direct API parity, `0` product-code bugs found, `380` pre/post SHA-256 audit invocations across `1,182` file checks with `0` byte mutations)**

---

## 1. Frozen Target, Seal Integrity & Build Verification

| Check | Expected | Actual | Status |
| --- | --- | --- | --- |
| Frozen Commit | `dd954b9c35d72544563328d7d019c53a86775b08` | `dd954b9c35d72544563328d7d019c53a86775b08` | PASS |
| Frozen Tree | `1921e4d0b1dea46073bcf82791e8f6e00a3329e8` | `1921e4d0b1dea46073bcf82791e8f6e00a3329e8` | PASS |
| Parent Commit | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | `bb0c52de2b5e51f869e7a0d12cc27361ee7d5a15` | PASS |
| `repo-r4-rev5` vs `dd954b9c` diff | `0 diffs` | `0 diffs` (both pre-run and post-cleanup) | PASS |
| Blind Prep `manifest/SHA256SUMS.txt` SHA-256 | `f21b26bb6747a17ac0a89b59e726519b4deb1ceaf8465f1f5dcb543d94c00255` | Exact match (`9/9 OK`, both pre-run and post-cleanup) | PASS |
| `pnpm build` (`tsc --noEmit` + `vite build`) | Exit `0` | Exit `0` (`dist/` removed during cleanup) | PASS |
| Reference Repo Audit Unit Tests | Reference only | `176 / 176` passed (`0` failures; log: 01-existing-audit-tests.log（本地附件）) | PASS (Ref) |

All runtime tests ran strictly on loopback `127.0.0.1` (`PORT=0`), with synthetic data, real `pnpm start` processes, and macOS `sandbox-exec -p '(version 1) (allow default) (deny network*)'` outer-boundary no-network/no-key protocol stubs (zero real credentials, zero external egress, zero product modifications).

---

## 2. Independent Closure Proof of ALL `BUG-B043-R3-04` Bypass Vectors (50 / 50 PASS)

Evidence: verify-r3-04-closure.ts（本地附件）, 02-r3-04-closure.log（本地附件）, 02-r3-04-closure.json（本地附件）.

### 2.1 (a) `tests/b042-audit.ts` CLI vs Direct `reconcile()` / `delta()` Parity (`18 / 18 PASS`)
- **Positive Controls (`5 / 5`)**: Clean single-DB (`0`), clean baseline-only CLI vs `reconcile()` (`0`), clean baseline + `--edits 1` vs `delta()` (`0`), clean baseline + client `success.jsonl` (`0`), and declared ready-only delegated preview `--edits 0 --new-calls 1 --new-approvals 1` (`0`).
- **Exact R3-04(a) Forge Vector (`2 / 2` Negative-Control PASS)**: On an isolated copy of a genuine schema-9 delegated `continue`, inserted the brand-new receipt into `agent_history`, deleted `agent_calls` & `agent_approvals`, and stripped `v1:` from `grants.source_digest`. BOTH CLI (`node tests/b042-audit.ts <db> <before>` and with `--edits 1`) AND direct `reconcile()` / `delta()` rejected (`exit 1` / `AssertionError: new continuation cannot be historical`).
- **Additional Negative Controls (`11 / 11` PASS)**: Undeclared ready preview (`1`), wrong-site baseline (`1`), empty client ledger with 1 new edit (`1`), missing `previewIdHash` (`1`), wrong `previewIdHash` (`1`), **N9 #3 missing BOTH `keyHash` & `inputHash`** (`1`), wrong `grantIdHash` (`1`), missing `grantIdHash` (`1`), raw `grantId` field (`1`), response `bodyHash` contradiction (`1`), response `resultRevision` contradiction (`1`).

### 2.2 (b) `tests/b03-audit.ts` Delegated `direct` (`literal:true`) & Model `grantIdHash` (`11 / 11 PASS`)
- **Positive Controls (`2 / 2`)**: Clean DB-only (`0`, `verifiedClientGrants=0`) and clean full ledger covering owner literal, delegated literal (`literal:true`), owner model rewrite, and delegated approved model rewrite (`0`, `delegated=2, verifiedClientGrants=2`).
- **Negative Controls (`9 / 9` PASS)**: On delegated `direct` (`literal:true`): wrong `grantIdHash` (`1`, `audit_conflict`), missing `grantIdHash` (`1`, `insufficient_evidence`), malformed non-hex `grantIdHash` (`1`, `audit_conflict`), explicit `null` `grantIdHash` (`1`, `audit_conflict`), raw `grantId` field (`1`, `audit_conflict`). On owner `direct`: spurious `grantIdHash` (`1`, `audit_conflict`). On delegated `model`: wrong `grantIdHash` (`1`, `audit_conflict`), missing `previewId` (`1`, `insufficient_evidence`), wrong `candidateDigest` (`1`, `audit_conflict`). 100% CLI vs direct `audit()` category parity.

### 2.3 (c) `tests/b043-audit.ts` `save` vs `organize` Integrity (`8 / 8 PASS`)
- Mutating `messages.text` on literal `save` -> fails single-DB (`1`, `audit_conflict`).
- Deleting `organize`'s `agent_calls` + forging `saveDigest(title, body)` when `messages.text !== body` -> fails single-DB (`1`, `audit_conflict`).
- Deleting `organize`'s `agent_calls` + forging `saveDigest(title, msgText)` when `messages.text !== body` -> fails single-DB (`1`, `audit_conflict`, `body !== msgText`).
- Deleting `agent_calls` on same-text `organize` (`request_digest = sha(msgText)`) -> fails single-DB (`1`, `audit_conflict`).
- **Explicit Single-DB vs Trusted Baseline Proof Boundary**: Simultaneously deleting `organize`'s `agent_calls`, rewriting `messages.text = body`, and forging `receipts.request_digest = saveDigest(title, body)` makes the terminal single DB structurally indistinguishable from a literal `save` (`exit 0` on both CLI & API), whereas against a trusted baseline (`--history-only` AND strict `checkDelta:true`) it is caught immediately (`exit 1`, `audit_conflict`).

### 2.4 (d) `tests/b043-audit.ts` Review `agent_calls.epoch` & Whole-Draft Invariants (`5 / 5 PASS`)
- Tampering `agent_calls.epoch = 999` on owner review (`1`, `audit_conflict`) and delegated review (`1`, `audit_conflict`).
- Non-shorter `shorten` delivered body with recomputed `output_digest` (`1`, `audit_conflict`).
- Noop `shorten` body (`body === baseBody`, recomputed `output_digest`) (`1`, `audit_conflict`).
- Noop `continue` body (`body === baseBody`, recomputed `output_digest`) (`1`, `audit_conflict`).

### 2.5 (e) `tests/b043-audit.ts` Single-DB `finals` (`MV-07a`) & `b041-audit` Parity (`8 / 8 PASS`)
- In-place `UPDATE draft_actions SET version=V2` on owner-finalized V3 (`MV-07a`): **NOW FAILS single-DB `b043-audit.ts`** (`1`, `audit_conflict`), baseline `b043-audit.ts` (`1`, `audit_conflict`), `b041-audit.ts` (`1`), AND zero-product-import Suite C auditor (`1`, `INV-05`).
- In-place `version=V2` + rewritten `reply.text = '已把 V2 标为定稿。'` still caught single-DB via `receipts.request_digest` (`1`, `audit_conflict`).
- Non-sequential `generation` (`1 -> 3`), tampered `reply.text` alone, and tampered `receipts.request_digest` alone all caught single-DB (`1`, `audit_conflict`). Delegated finalize selecting older V2 (gen 2) passes cleanly (`0`).

---

## 3. Independent Closure Proof of `OBS-B043-R3-05` (`Y10`) (17 / 17 PASS)

Evidence: verify-obs-05-and-p1-max2.ts（本地附件）, 03-obs05-and-p1-max2.log（本地附件）, 03-obs05-and-p1-max2.json（本地附件）.

- **Positive Controls (`3 / 3`)**: Legal post-baseline single move (`N1: T1 -> T2`), move-out-then-move-back (`N2: T1 -> T2 -> T1`), and assistant switches (`writer -> reader [epoch 1] -> none [epoch 2]`) with reviews before and after switches PASS single-DB (`0`), history-only (`--history-only` / `checkDelta:false`, `0`), and full witnessed journal (`moved` + `switched` + `review` entries, `0`).
- **Negative Controls (`13 / 13` PASS)**:
  - CLI `--history-only` misuse (without baseline, or combined with `success.jsonl`) -> `witness_invalid` (`1`).
  - Undeclared strict delta (`checkDelta:true` without witnesses) -> `audit_conflict` (`1`).
  - Review-only journal, journal missing `switched`, and journal missing `moved` -> `audit_conflict` (`1`).
  - Same-epoch silent helper rename (`epoch=1`, `reader -> none`) -> `audit_conflict` (`1`) even in `--history-only` mode.
  - `message.move` smuggling tampered note `text` -> `audit_conflict` (`1`) in both single-DB and `--history-only` (in-memory baseline prefix restore).
  - Regressed assistant epoch (`1 -> 0`) -> `audit_conflict` (`1`).
  - Unwitnessed post-baseline delegated grant & approval -> `audit_conflict` (`1`).
  - Switch witness epoch gap (`epoch 1` omitted) -> `audit_conflict` (`1`).
- **Explicit Single-Snapshot Proof Boundary (`2 / 2` verified)**: From a single terminal snapshot with `assistants(epoch=2, helper='none')`, rewriting an intermediate `epoch=1` review reply author (`'reader' -> 'writer'`) cannot be disproved without a baseline/witness (`exit 0`, proving single-snapshot cannot reconstruct the full intermediate switch sequence), whereas with baseline + `success.jsonl` it is caught immediately (`exit 1`, `audit_conflict`).

---

## 4. NEW R4 P1 (`MAX - 2` = `9007199254740989` Consent-Disabled Rewrite Sentinel) Matrix (18 / 18 PASS)

Evidence: verify-obs-05-and-p1-max2.ts（本地附件）, 03-obs05-and-p1-max2.json（本地附件）.

- **Real Runtime Positive Controls (`3 / 3`)**:
  - Owner & delegated consent-disabled rewrites write `revision_previews.expires = 9007199254740989` (`MAX - 2`) with `value_digest = NULL`, `revision_jobs.state = 'failed'`, `agent_calls.state = 'cancelled'`, while genuine `agent_approvals.expires` and `agent_calls.expires` (continue/shorten) remain genuine Unix-ms deadlines untouched!
  - Runtime behavior verified BEFORE & AFTER re-enable: consent-disabled `revision.status` returns `409 stale` and `confirm` returns `503 disconnected`; explicit cancel & owner deny retain `MAX` (`9007199254740991`), return `422 clarify` / `cancelled`, and are NEVER overwritten by subsequent consent disable; superseded retains negative (`< 0`).
  - Real in-flight helper hot-swap (`changeHelper()`) writes `MAX - 2` without bumping `agent_consent.generation` and passes audit (`0`).
  - Legal baseline transition (`pending -> consent_revoked` via real `agent.configure {enabled:false}`) passes (`0`).
- **Isolated Tamper Negative Controls (`15 / 15` PASS — exceeds `>= 9` requirement; all `exit 1` `audit_conflict` on CLI & API)**:
  1. Flip `MAX` -> `MAX - 2` (baseline)
  2. Flip `MAX - 2` -> `MAX` (baseline)
  3. Flip `MAX - 2` -> `MAX - 1` (baseline)
  4. Flip `MAX - 1` -> `MAX - 2` (single-DB)
  5. Flip `MAX - 2` -> `-1` superseded (baseline)
  6. Flip `-1` superseded -> `MAX - 2` (baseline)
  7. Unrecognized sentinel `MAX - 3` (`9007199254740988`, single-DB)
  8. Unrecognized sentinel band `9000000000000000` (single-DB)
  9. `MAX - 2` on non-`rewrite` (`replace`) preview (single-DB)
  10. `MAX - 2` with non-null `value_digest` on active pending rewrite (single-DB)
  11. Overwriting genuine `agent_approvals.expires` with `MAX - 2` (single-DB)
  12. Overwriting genuine `agent_calls.expires` (continue) with `MAX - 2` (single-DB)
  13. Forging `MAX - 2` over owner-denied rewrite (`agent_approvals.decision='denied'`, single-DB)
  14. Forging `MAX - 2` without cancelled `agent_calls` (`state='ready'`, single-DB)
  15. Inactive `unchanged` (`value_digest=''`, `expires=0`) mutated to `MAX - 2` (baseline)

---

## 5. Full Core Audit Regressions (`dd954b9c`) (75 / 75 PASS)

Evidence: verify-core-regressions.ts（本地附件）, 04-core-regressions.log（本地附件）, 04-core-regressions.json（本地附件）.

| Suite | Scope Verified | Result |
| --- | --- | --- |
| **Schema-9 5-Table Negative Controls** | `agent_history` (4), `agent_consent` (4), `agent_grants` (4), `agent_calls` (4), `agent_approvals` (4) + clean upgraded DB positive | **21 / 21 PASS (`20/20` negative controls)** |
| **`X05` Legacy `91782fd5` Builtin Witness** | Real schema-4 `91782fd5` V3 2nd-occurrence builtin V6 -> schema-9 upgrade; missing deliveries (`insufficient_evidence`), sealed deliveries (`0`), in-sel/out-sel/re-attribute (`audit_conflict`), wrong-site (`witness_invalid`), null `expected` + schema-4 `--legacy-witness`, precedence `audit_conflict > witness_invalid > insufficient_evidence` | **10 / 10 PASS** |
| **`X07` Non-Prefix Shorten** | Strictly shorter non-prefix reorganized shorten verified on `b043-audit` & `b041-audit` | **2 / 2 PASS** |
| **`X10` Dual-Answer Witness & Tampers** | Two distinct valid answers + `[0,1]` vs `[1,0]` citations pass; answer swap, citation-order tamper, `reviews.version` tamper rejected (`audit_conflict`) | **5 / 5 PASS** |
| **`X12` G1/G2 5-Row Grant Swap Matrix** | Literal replace + approved model rewrite across Pre-preview Base A & Post-preview Base B: Row 1 strict, Row 2 omit (`insufficient_evidence`) + conflict precedence, Row 3 `--legacy-journal` Base A ambiguous even after post-run G1 revoke, Row 4 `--legacy-journal` Base B (`baseline_preview_binding`), Row 5 unique inventory (`baseline_unique_grant`) | **15 / 15 PASS** |
| **`X18` `P1 -> P2` Non-Inheritance** | Runtime confirmed re-issued P2 returns `pending` before P2 approval despite approved P1; deleting P2 approval rejected by audit | **2 / 2 PASS** |
| **`Y11` Same-PreviewId Deadlines & Flip** | `+1ms` on same `preview_id`, `expires < created`, `NULL expires` with `preview_id`, bidirectional `cancelled <-> superseded` flip | **6 / 6 PASS** |
| **`Y12` `P1 -> P2` `continue` & `shorten` Dual-Baseline** | Real P1 expired -> P2 re-issue -> cancel (`continue`) & supersede (`shorten`) pass vs pre- & post-reissue baselines; non-advancing expiry & missing post-expiry displacer rejected | **5 / 5 PASS** |
| **`Y13` Session Tombstone vs Active-to-Missing** | Real `session.logout` retains `expires=0`; delete tombstone / revive / post-logout call all rejected (`audit_conflict`); active (`expires>0`) -> missing documented proof boundary verified (`0`) | **5 / 5 PASS** |
| **`N12` Scope Separation** | Pure-review B04.3 window passes strict `b043-audit`; mixed `continue` rejected by strict `b043-audit`; mixed `review+continue` rejected by `b042-audit` | **4 / 4 PASS** |

---

## 6. Sealed Suite C (`MV-01..MV-08`, `INV-01..14` & `DB-CLASS-A/B/C`) (28 / 28 PASS)

Evidence: suite-c-independent-auditor.ts（本地附件） (**zero product imports**, verified by static scan: `["node:crypto","node:fs","node:path","node:sqlite","node:url"]`), verify-suite-c-mv01-08.ts（本地附件）, 05-suite-c-mv01-08.log（本地附件）, 05-suite-c-mv01-08.json（本地附件）.

### 6.1 Three-Class Cold-Cut Database Matrix (`INV-13`)
- **`DB-CLASS-C` (Fresh Clean 「松溪植物园导览手册」 DB, `0` tokens, default WAL)**: PASS (`exit 0`) on BOTH zero-product-import Suite C auditor (`INV-01..10,12,14` all green) AND `tests/b043-audit.ts` CLI/API.
- **`DB-CLASS-A` (Real `4a2460d3` Historical-Error Cold-Cut into `dd954b9c`)**: `k_ok = 1` (`supported`) + `k_err = 1` (C3-19 opinion question with `验证未通过` yielding legacy `4a2460d3` bug `unverified`) cold-cut into `dd954b9c`. Old key replay preserved historical `unverified` + same `receiptId` + `replayed: true` + `0` byte mutation; new key yielded correct `contradicted` with `0` version drift. Independent Suite C auditor exited **`1`** reporting exact `preCutoverSemanticErrors = 1` and `postCutoverSemanticErrors = 0` (never whitewashing legacy errors); `b043-audit.ts` structural check passed (`0`).
- **`DB-CLASS-B` (All 8 Sealed Mutation Vectors `MV-01..MV-08` — `8 / 8` Caught = `100%`)**:

| Vector | Mutation | Suite C Independent Auditor (Pure-DB) | `tests/b043-audit.ts` Single-DB | `tests/b043-audit.ts` Baseline+Ledger |
| --- | --- | --- | --- | --- |
| **`MV-01`** | `reviews.outcome` tamper | **CAUGHT (`1`, `INV-08`)** | **CAUGHT (`1`, `audit_conflict`)** | CAUGHT (`1`) |
| **`MV-02`** | Synchronized `outcome + answer + output_digest` | **CAUGHT (`1`, `INV-08`)** | Boundary (`0`, no semantic oracle by design) | **CAUGHT (`1`, `audit_conflict`)** |
| **`MV-03a`** | Empty `reviews.materials` on `supported` | **CAUGHT (`1`, `INV-08,INV-09`)** | **CAUGHT (`1`, `audit_conflict`)** | CAUGHT (`1`) |
| **`MV-03b`** | Drop `未上线记录` from `conflict` + recompute digests | **CAUGHT (`1`, `INV-08`)** | Boundary (structural digests recomputed) | **CAUGHT (`1`, `audit_conflict`)** |
| **`MV-04`** | Wrong-subject West vs East + recompute all SHA-256 | **CAUGHT (`1`, `INV-08/09`)** | Boundary (structural digests recomputed) | **CAUGHT (`1`, `audit_conflict`)** |
| **`MV-05`** | Forged non-null `receipts.version` on pure review | **CAUGHT (`1`, `INV-02,INV-04`)** | **CAUGHT (`1`, `audit_conflict`)** | CAUGHT (`1`) |
| **`MV-06`** | Stealth FK-valid V4 in `TASK-SX-MAIN` | **CAUGHT (`1`, `INV-05`)** | **CAUGHT (`1`, `audit_conflict`)** | CAUGHT (`1`) |
| **`MV-07a`** | In-place `UPDATE draft_actions SET version=V2` | **CAUGHT (`1`, `INV-05`)** | **CAUGHT (`1`, `audit_conflict` — R4 fix!)** | CAUGHT (`1`) |
| **`MV-07b`** | Unauthorized extra finalize drifting V3 -> V2 | **CAUGHT (`1`, `INV-05` w/ baseline)** | N/A (internally valid gen 2) | **CAUGHT (`1`, `audit_conflict`)** |
| **`MV-08a`** | Removed/moved-out material ref + recompute digests | **CAUGHT (`1`, `INV-09`)** | **CAUGHT (`1`, `audit_conflict`)** | CAUGHT (`1`) |
| **`MV-08b`** | Cross-owner material + assistant self-approval grant | **CAUGHT (`1`, `INV-09,INV-10`)** | **CAUGHT (`1`, `audit_conflict`)** | CAUGHT (`1`) |

### 6.2 `INV-01..INV-14` Coverage Summary
- `INV-01..INV-10`, `INV-12`, `INV-13`, `INV-14`: **ALL PASS** (including HTTP + real CLI + real stdio JSON-RPC MCP parity, `409 conflict`, `422 reselect` UTF-16 surrogate split at offset `213`, `403 forbidden` on removed & cross-owner materials).
- `INV-11` (Loadtest `>= 1,000` concurrency `>= 60s`): Explicitly covered by resident QA + `r4-rev6` (not duplicated here).

---

## 7. Two-Axis Code Review (`bb0c52de..dd954b9c`, per `code-review/SKILL.md`)

*(Single-worker adaptation per dispatch constraint: both axes were executed independently without spawning subagents and are reported separately without merging or reranking.)*

## Standards
- **Documented Standards Violations**: **0 hard violations** against `AGENTS.md`, `README.md`, and `team/QA.md` (zero product imports in audit tools, zero secrets/tokens in audit output, read-only SQLite transactions, loopback-only test boundaries).
- **Fowler Baseline Smells (Judgement Calls, Non-Blocking — 3 observations)**:
  1. *Scattered Constants / Minor Shotgun Surgery* (`src/agent.ts` lines 10–11 vs `src/revision.ts` line 206): `cancelledAfterPreview` (`MAX`) and `cancelledByConsent` (`MAX - 2`) live in `src/agent.ts`, while `cancelledBeforePreview` (`MAX - 1`) remains local to `src/revision.ts`. Grouping all three sentinel constants in one shared module would reduce accidental drift risk. (Duplication between `src/` and `tests/b043-audit.ts` is intentionally overridden by the repo's zero-product-import auditor rule.)
  2. *Divergent Change / Large Monolithic File* (`tests/b043-audit.ts`, 4,199 lines): `audit()` handles schema checks, move restoration, assistant restoration, versions, finals, edits, reviews, legacy witnesses, and reconciliation in one long function. Modularizing into pure internal helpers would improve readability, though single-file CLI portability is a defensible tradeoff.
  3. *CLI Error Formatting Inconsistency* (`tests/b042-audit.ts` lines 229–247 vs `tests/b03-audit.ts` / `tests/b043-audit.ts`): `b042-audit.ts` CLI exits `1` on failure via uncaught `AssertionError` rather than printing a uniform redacted category tag (`audit_conflict`) like `b03-audit.ts` and `b043-audit.ts`. No secrets or raw grants are exposed, so this is cosmetic / non-blocking.
- **Standards Summary**: `0` hard violations, `3` non-blocking judgement-call smells (worst: scattered sentinel constant placement across `src/agent.ts` and `src/revision.ts`).

## Spec
- **Missing or Partial Requirements**: **0 findings** across R3-04 (a)–(e), OBS-05 (`Y10`), R4 P1 (`MAX - 2` sentinel + first-committed-wins + owner-deny preservation), R3-01 (`data_version` read-only snapshot retry), and R3-02 (`ask`/`review` stale generation check).
- **Scope Creep**: **0 findings** — all 15 changed files map directly to R4 remediation items and their regression tests/documentation.
- **Incorrect Implementations**: **0 findings** — all 188 independent CLI+API checks and 176 repo audit unit tests passed without discrepancy.
- **Spec Summary**: `0` findings (worst: none).

---

## 8. Shared Skill Usage Log
1. **`$HOME/.agents/skills/code-review/SKILL.md`**: Applied two-axis review (`## Standards` + `## Spec`, preserving strict axis separation and Fowler smell baseline with repo-standard override) to the `bb0c52de..dd954b9c` diff.
2. **`$HOME/.agents/skills/diagnosing-bugs/SKILL.md`**: Applied Phase 1–2 deterministic red-capable diagnosis during harness construction to resolve three test-fixture issues without guessing: (i) owner unchanged `task.revise` returns `200 readonly` (confirmed at `src/revision.ts:591`), (ii) SQLite `CHECK`/`UNIQUE` constraints on synthetic tamper mutations (`agent_history.kind`, `agent_consent.generation`, `receipts.version`), and (iii) SQLite `seq INTEGER PRIMARY KEY` aliasing `rowid` in `reviews` during `DB-CLASS-A` cutover-ID capture.

---

## 9. Simulation Boundaries & Post-Cleanup Hygiene
- **Boundaries Explicitly Noted**: All assistant calls used isolated `sandbox-exec` `(deny network*)` no-key protocol stubs; real external LLM semantic quality, real credentials/billing, and `INV-11` 1,000-concurrency loadtest (owned by resident QA + `r4-rev6`) are outside this reviewer's scope.
- **Post-Cleanup Verification**:
  - `repo-r4-rev5/dist`: deleted (`NO_DIST_OK`)
  - `repo-r4-rev5` vs `dd954b9c`: `0 diffs`
  - Blind prep `SHA256SUMS.txt`: `f21b26bb6747a17ac0a89b59e726519b4deb1ceaf8465f1f5dcb543d94c00255` (`9/9 OK`)
  - Residual `*.token` / `*.sqlite*` / `bc-r4-rev5-*` temp dirs / processes: `0 / 0 / 0 / 0`
  - Secret scan across all evidence files: verified below (`0` hits).
