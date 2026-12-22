# B04.3 R5 Independent Reviewer #4 (`r5-rev4`) Report

- **Reviewer**: `r5-rev4` (`orca_session_id:ref-redacted`, `task-redacted`, `ctx-redacted`)
- **Configured Model / Effort**: `gemini-4-neon / xhigh` (Gemini Neon XHigh)
- **Frozen Target Commit**: `98e7166a190db83f119c0b7f0bfc030d76882893`
- **Target Tree**: `4e427e5c3beb69a765ab4fac8a7d4884449893ff` (`143` tracked blobs)
- **Unique Parent (R4)**: `dd954b9c35d72544563328d7d019c53a86775b08` (`9` files changed, `+2,051 / -53`)
- **Isolated Target Copy**: `../../b04-3-98e7166a-r5-macmini/repo-r5-rev4` (read-only source verified `143/143` `0 diffs` pre-run and post-cleanup; `dist/` removed)
- **Bare Git Mirror**: `../../b04-3-98e7166a-r5-macmini/git-mirror.git`
- **Runtime Environment**: macOS (Mac mini arm64), Node `v24.23.0`, pnpm `10.34.9`, Chrome headless/Playwright, strictly isolated synthetic loopback data (`127.0.0.1`), zero real credentials, zero external network, zero paid calls
- **Compliance Statement**:
  - `R4-01` (`tests/b042-audit.ts`) and `R4-02` (`tests/b043-audit.ts`) targeted verification was strictly limited to **static code inspection, shared CLI/export path verification, and offline exported functions (`auditDatabase`, `reconcile`, `delta`) on local `:memory:` synthetic SQLite databases (`diskDbTouches: 0`)**. Zero hostile on-disk SQLite tampering scripts were written or executed.
  - Terminated prior-round materials (`ctx-redacted`, `n9/spec-partial.md`) were never restarted, read, listed, or touched.
  - `../../../..`, Lead CSVs, and prior-round evidence were never modified.
  - Archived non-blocking R4 observations (`OBS-R4-01..07`, including the UI-07 left sidebar snapshot) were not reopened, and zero new acceptance gates were invented.

---

## Executive Verdict

- **Overall `r5-rev4` R5 Acceptance Verdict**: **PASS (0 blocking defects against original B04.3 + R5 kickoff criteria)**
  - **Spec Axis (Axis 2)**: **PASS — 0 blocking findings**, 4 non-blocking edge-case/hardening notes. All 4 R5 fixes (`R4-01`, `R4-02`, `R4-03`, `R4-04`) are verified closed with zero deduplication regressions and zero scope creep.
  - **Standards Axis (Axis 1)**: **1 hard Standards-axis finding (`HV-1` in `tests/b042-audit.ts` CLI failure stderr redaction, extending archived non-blocking `OBS-R4-07`) + 6 Fowler judgement calls**. Raw tokens, credentials, and raw `grantId` are never leaked, and stdout JSON is 100% redacted; `HV-1` only affects stderr on corrupted-DB assertion failures and does not cause miswrite, auth loss, unrecoverable state, or ledger/audit falsification. Recorded transparently under Axis 1 (`## Standards`) and classified as **non-blocking `OBS-R5-01`** for R5 acceptance.
  - **Full Headless & R5 Browser Regression**: `pnpm check` PASS (exit 0), `pnpm build` PASS (exit 0), `pnpm test:headless` **695 / 695 PASS** (`0` fail, `0` skip), `tests/b043-consent.browser.ts` **10 / 10 PASS** (`1440×900` desktop & `375×812` touch).
  - **`X01–X20` Mutually-Exclusive Audit (`98e7166a`)**: **`13` `removed_verified` · `7` `retained_justified` · `0` `gap_unresolved`** (strictly excluding `S40–S80` scheduling adjustments).
  - **`Y01–Y13` Audit (`98e7166a`)**: **`13 / 13 PASS`** (`Y02`, `Y08`, `Y09`, `Y10` closed by `R4-04`, `R4-01`, `R4-03`, `R4-02`; all 9 prior passing `Y` items confirmed green on `98e7166a`).

---

## 1. Baseline Tree, Dependencies & Automated Regression Results

### 1.1 Git Object, Tree & Dependency Verification (Static)
- Commit metadata verified against `git-mirror.git`:
  - Commit: `98e7166a190db83f119c0b7f0bfc030d76882893`
  - Tree: `4e427e5c3beb69a765ab4fac8a7d4884449893ff`
  - Parent: `dd954b9c35d72544563328d7d019c53a86775b08`
  - Subject: `B04.3 修复续权后的引用刷新、改写反馈重放及预览核账`
- Blob SHA-1 integrity (`repo-r5-rev4` vs `git ls-tree -r 98e7166a`):
  - Pre-run: `expected=143 actual=143 matched=143 missing=0 extra=0 mismatched=0` (`0 diffs`).
  - Post-cleanup (after `rm -rf repo-r5-rev4/dist`): `expected=143 actual=143 matched=143 missing=0 extra=0 mismatched=0` (`0 diffs`).
- Exact `9` changed files in `dd954b9c..98e7166a` (`+2,051 / -53`; patch saved at `r5-rev4-evidence/dd954b9c-98e7166a.patch`):
  1. `src/revision.ts` (`+21 / -5`)
  2. `tests/b042-audit.test.ts` (`+711 / -0`, new)
  3. `tests/b042-audit.ts` (`+509 / -16`)
  4. `tests/b043-audit-semantics.test.ts` (`+430 / -12`)
  5. `tests/b043-audit.ts` (`+81 / -5`)
  6. `tests/b043-consent.browser.ts` (`+148 / -0`, new)
  7. `tests/b043-feedback.test.ts` (`+103 / -0`, new)
  8. `web/Review.tsx` (`+1 / -1`)
  9. `web/SelectionReply.tsx` (`+47 / -14`)
- `package.json` and `pnpm-lock.yaml` diffs vs `4a2460d3`, `ef742eaf`, `bb0c52de`, `dd954b9c`: **`0` lines changed** across all 4 baselines.

### 1.2 Executed Build, Headless & R5 Browser Suites (Runtime)

| Command / Suite | Exit Code | Tests | Pass | Fail | Skip / Cancel | Duration | Evidence Log |
| --- | :---: | ---: | ---: | ---: | :---: | ---: | --- |
| `pnpm check` (`tsc --noEmit`) | `0` | — | PASS | `0` | — | — | stdout |
| `pnpm build` (`pnpm check && vite build`) | `0` | — | PASS | `0` | — | `166 ms` | stdout (`dist/` cleaned) |
| `pnpm test:headless` (`node --test tests/*.test.ts`) | `0` | **`695`** | **`695`** | **`0`** | `0 / 0` | `84,624.9 ms` | `headless.log` |
| ↳ `tests/b042-audit.test.ts` (new, pure `:memory:`) | `0` | `3` | `3` | `0` | `0 / 0` | `304.3 ms` | standalone run + `headless.log` |
| ↳ `tests/b043-feedback.test.ts` (new, `production(t)`) | `0` | `3` | `3` | `0` | `0 / 0` | `7,575.1 ms` | standalone run + `headless.log` |
| ↳ `tests/b043-audit-semantics.test.ts` (updated, +Test 24) | `0` | `24` | `24` | `0` | `0 / 0` | `41,920.1 ms` | standalone run + `headless.log` |
| `node --test tests/b043-consent.browser.ts` (`1440×900` & `375×812` Chrome) | `0` | **`10`** | **`10`** | **`0`** | `0 / 0` | `32,659.4 ms` | `consent-browser.log` |

*(Note: `tests/b043-consent.browser.ts` verified all 5 scenarios — `ask`, `whole-history`, `selection-advanced`, `selection-sources`, `whole-retry` — on both desktop `1440×900` mouse drag and `375×812` CDP touch simulation, confirming exact `agent.info` + `task.read` sync, `calls=1` on `409 stale` with zero auto-resubmit, preserved question/focus/valid selection & materials, reselect prompt when V2 advanced, and explicit resend allocating a new `requestKey`.)*

---

## 2. Two-Axis Code Review (`dd954b9c..98e7166a`)

Conducted via `~/.agents/skills/code-review/SKILL.md` using two parallel read-only `research` subagents on `inherit` (`gemini-4-neon / xhigh`), both subsequently terminated and verified absent (`manage_subagents list = []`):
- **Standards Reviewer**: `ref-redacted` (killed)
- **Spec Reviewer**: `ref-redacted` (killed)

Per `code-review/SKILL.md` §5, the two axes are presented separately below without merging or reranking findings.

## Standards

Reviewed all 9 changed files (`src/revision.ts`, `tests/b042-audit.test.ts`, `tests/b042-audit.ts`, `tests/b043-audit-semantics.test.ts`, `tests/b043-audit.ts`, `tests/b043-consent.browser.ts`, `tests/b043-feedback.test.ts`, `web/Review.tsx`, `web/SelectionReply.tsx`) against `AGENTS.md`, `README.md`, `team/QA.md`, and the Fowler smell baseline (noting that independent re-implementation in `tests/b*-audit.ts` vs `src/` is mandated by the repo's audit-independence standard and overrides Duplicated Code against `src/`).

### Mandatory Axis-1 Check Verdicts (Static)
1. **SQLite WAL Transaction Safety (`src/revision.ts`, `tests/b042-audit.ts`, `tests/b043-audit.ts`) — PASS**
   - `src/revision.ts`: `advance()` (L401–427) executes strictly inside `step()` under `BEGIN IMMEDIATE` (L523, L545, L553), performing read-only checks + one `SELECT 1 FROM agent_approvals WHERE call_id=?` (L421) with zero external I/O inside transactions and clean `COMMIT`/`ROLLBACK` bracketing (L514, L614).
   - `tests/b042-audit.ts`: `auditDatabase(db)` (L375–490) brackets read-only snapshot reads with `const started = !db.isTransaction` / `if (started) db.exec('BEGIN')` / `finally { if (started && db.isTransaction) db.exec('ROLLBACK') }`; `audit(file)` (L492–497) opens `{ readOnly: true, timeout: 5000 }` and closes in `finally`.
   - `tests/b043-audit.ts`: `auditDatabase(db, before, options)` (L3016–3766) uses the identical `started` / `BEGIN` / `finally ROLLBACK` pattern; `audit(file, ...)` (L3768–3773) and `--legacy-witness` (L1242) open `{ readOnly: true, timeout: 5000 }`.
2. **Zero `src/` or `packages/` Imports Across All 4 Audit Files & Audit Unit Tests — PASS**
   - `tests/b03-audit.ts` (L2–7), `tests/b041-audit.ts` (L2–6), `tests/b042-audit.ts` (L2–9, importing only `node:*` + `./b041-audit.ts`), `tests/b043-audit.ts` (L4–9), `tests/b042-audit.test.ts` (L2–6), `tests/b043-audit-semantics.test.ts` (L3–12): **`0` `src/` or `packages/` imports** and `0` dynamic `import()`/`require()`.
3. **CLI-to-Export Shared Path & Error Redaction (`tests/b042-audit.ts`, `tests/b043-audit.ts`) — PARTIAL FAIL (Shared path PASS; `b042-audit.ts` CLI stderr redaction FAIL -> `HV-1`)**
   - `tests/b042-audit.ts` CLI (L733–752) calls exported `audit(file)` (`-> auditDatabase(db)`) and `reconcile(...)`, and `delta(...)` (L729–731) delegates directly to `reconcile(...)`. Zero divergent validation checks.
   - `tests/b043-audit.ts` CLI (L4231–4265) calls exported `audit(file, before, ...)` (`-> auditDatabase(db, before, options)`) with `asAuditFailure` + redacted stderr output.
4. **Zero Secret Leaks — PARTIAL FAIL (Raw tokens/credentials/`grantId` & stdout JSON: PASS; `b042-audit.ts` failure stderr text/session/preview fields: FAIL -> `HV-1`)**
   - Zero raw auth tokens, credentials, or raw `grantId` logged, serialized, or printed anywhere in the 9 changed files. `b042-audit.ts` stdout JSON hashes all identifiers and omits all draft/proposal/instruction text. `b043-audit.ts` keeps `consentByOwner` internal-only (`AgentNetworkInternal`).
5. **Zero Local Semantic Rules, Keyword Dictionaries, Intent/Semantic Regexes, or Second Semantic Rule Engines — PASS**
   - All regexes in the diff are purely structural (`SHA256_HEX_RE = /^[0-9a-f]{64}$/`, `/^\w+$/`, `/^(0|[1-9]\d*)$/`) or fixed UI text assertions in `tests/b043-consent.browser.ts`.
6. **Zero Rigged Stub Answer Selectors in Test Files — PASS**
   - `tests/b043-feedback.test.ts` and `tests/b043-consent.browser.ts` use `production(t)` (`tests/network-site.ts`) with static per-step replies and zero input-branching answer selectors.

### (a) Hard Violations Against Documented Standards
- **`HV-1` · `tests/b042-audit.ts`: Unredacted sensitive data printed to stderr on CLI assertion failures**
  - *Standards cited*: `README.md:15` (*"不要把站点文件、令牌、会话信息或助手配置贴进消息、截图、日志和 Git。"*); `tests/b042-audit.ts:1` (`// Read-only, no application imports, text or credentials in the output.`); `tests/b042-audit.ts:474–475` (`// Retain only fingerprints, never a statement, session, grant or candidate body.`).
  - *Code locations*: Because `tests/b042-audit.ts` CLI (L733–752) has no outer `try/catch` redaction wrapper (pre-existing condition archived in `OBS-R4-07`), the newly added `checkContinueCalls(db)` passes raw database fields to `assert.equal`/`assert.notEqual` (plus unguarded `JSON.parse(proposal)` at L252):
    - Raw candidate `proposal` JSON: L244, L252, L271, L284
    - Raw draft & candidate body text: L259, L345
    - Raw user instruction text: L329
    - Raw `preview_id`: L245, L366
    - Raw `request_key`: L203
    - `session_digest`: L196
    - `agent_id`: L51
  - *Scope & Remediation*: Raw tokens, credentials, and raw `grantId` are NOT leaked, and stdout JSON is 100% redacted. Only tampered/corrupted DB failures hitting those lines in CLI mode echo `actual`/`expected` via Node's uncaught `AssertionError` formatter. Minimal fix: replace those comparisons with `assert.ok(x === y, msg)` / `assert.ok(x !== y, msg)` and guard `JSON.parse(proposal)` (consistent with existing `tests/b042.test.ts:123, 129`).
  - *Acceptance Classification Note*: Classified outside blocking defects as non-blocking **`OBS-R5-01`** (extending archived `OBS-R4-07`) because it causes zero miswrite, zero auth loss, zero unrecoverable state, zero ledger falsification, and zero credential/token/`grantId` leakage.

*(Zero hard violations in `src/revision.ts`, `tests/b042-audit.test.ts`, `tests/b043-audit-semantics.test.ts`, `tests/b043-audit.ts`, `tests/b043-consent.browser.ts`, `tests/b043-feedback.test.ts`, `web/Review.tsx`, `web/SelectionReply.tsx`.)*

### (b) Judgement Calls (Fowler Smell Baseline — Non-Blocking)
1. **Duplicated Code / Repeated Switches** — `tests/b042-audit.ts`: `checkContinueCalls` (L241–368) and `validateSnapshotCalls` (L539–628) mirror the same 4 call-state and 3 approval-decision state machines.
2. **Duplicated Code** — `tests/b042-audit.ts` (L19–30, L283–370) overlaps `tests/b041-audit.ts:checkDraftCalls` (L14–75) on `state === 'completed'` continuation rows (both execute sequentially at L469–470).
3. **Duplicated Code** — `tests/b043-audit.ts`: `delta()` (L3821–3827) duplicates `reconcile()`'s `taskOwnerByTask` builder (L4079–4083).
4. **Data Clumps** — `tests/b043-audit.ts`: `verifyPreviewHistory` (L2593–2602) now takes 8 positional parameters.
5. **Primitive Obsession** — `web/SelectionReply.tsx` (L340, L498; joining L375, L493, L503): raw `'agent-settings-changed'` event string repeated across 5 dispatch sites.
6. **Duplicated Code / Data Clumps** — `tests/b042-audit.test.ts` (L194–440) and `tests/b043-audit-semantics.test.ts` (L4680–4970) repeat 21-column positional `INSERT INTO agent_calls VALUES (...)`.

**Axis 1 Summary:** 1 hard violation (`HV-1`, `tests/b042-audit.ts` unredacted stderr on corrupted-DB `checkContinueCalls` failures; non-blocking for R5 acceptance as `OBS-R5-01`), 6 judgement calls.

---

## Spec

Reviewed all 9 changed files line-by-line against `B04.3-R5-交验清单.md`, `team/当前任务.md`, `B04.3-R3-联合复审与第四轮退修.md`, `B04.3-R4-改写失效与重新预览.md`, `B04.3-全切片交验索引.md`, and `DEFECT-R4-01..04` (`B04.3-QA-MacMini-第四轮独立复验报告-dd954b9c.md` §4.1).

### (a) Missing or Partial Spec Requirements
**None (0 blocking gaps).**

### (b) Unrequested Behaviour / Scope Creep & Deduplication
**None (0 blocking scope creep, 0 deduplication regressions).** Exporting `auditDatabase(db)` in `tests/b042-audit.ts:365` and `tests/b043-audit.ts:3016` directly implements R5's in-memory offline verification mandate; exporting `materials()` in `web/Review.tsx:42` directly supports `SelectionReply.tsx:357` material filtering; the 3 new/expanded test files map 1-to-1 to `R4-01..04`.

### (c) Implementation Correctness, Closure Verification & Non-Blocking Notes
- **R4-01 (`tests/b042-audit.ts`, `tests/b042-audit.test.ts`) — VERIFIED CLOSED**:
  - `checkContinueCalls(db)` (L35–363, called in `auditDatabase` at L470) validates all schema-9 `continue` calls (`ready`, `processing`, `unknown`, `failed`, `cancelled`, `completed`) and linked `agent_approvals`: `proposal` strict `{ body }` JSON vs `output_digest`, `validDraftText`, non-identical base body, consent generation & uniform `agent_id`, 1/2-segment owner `session_digest` & `resolveOwnerScope`, delegated grant/`v1:` `source_digest`/`approvals`/`epoch`, `expires=-1` displacer proof, 18-tuple `candidateDigest18` on both current & earlier re-signed approvals, `decided` bounds, strictly monotonic `expires`, and forbidding `denied` with `ready` or non-current `preview_id`.
  - `reconcile()` / `delta()` (L529–732) validates both `before` and `after` via `validateSnapshotCalls()`, rejects in-place mutation of pre-existing `ready` calls (`L686–698`), non-advancing re-issued deadlines (`L692–693`), and undeclared `denied` / `pending -> denied` flips (`L711–714`) across both new (`--edits 0 --new-calls N --new-approvals N`) and pre-existing (`--edits 0 --new-calls 0 --new-approvals 0`) windows. CLI (L734–752) shares the exact exported path.
  - Cross-checked against `src/assisted.ts`, `src/continuation.ts`, `src/approval.ts`, `src/agent.ts`: zero false positives across valid owner/delegated/re-signed/revoked/switched/legacy-schema paths.
- **R4-02 (`tests/b043-audit.ts`, `tests/b043-audit-semantics.test.ts`) — VERIFIED CLOSED**:
  - Single-DB `verifyConsentRevokedPreviews()` (L2206–2262) separates processing-time in-flight disconnects (`output_digest === null` and 0 approvals for `call_id`, preserving legitimate same-generation hot-swap in `src/revision.ts:575–582`) from post-output or post-approval revocations (`hasProducedOrApproved`), strictly requiring `ownerConsent.generation > call.generation` regardless of whether consent is currently disabled or re-enabled.
  - Windowed `verifyPreviewHistory()` / `checkWindowConsentRevoked()` (L2593–2637, L2722/2731/2740, wired identically in `auditDatabase` L3657 and `delta` L3821–3828) enforces `afterConsent.generation > beforeConsent.generation` across window transitions (catching pre-bumped `preGen=2`, `generating -> output+MAX-2`, and stripping `output_digest` to fake in-flight).
  - Legacy `bb0c52de` `MAX` compatibility preserved; `tests/b043-audit-semantics.test.ts:4514–4550` fixes the R4 broken fixture (`disabled-gen2` + `reenabled-gen3`) and adds comprehensive in-memory Test 24 (`L4580–4975`).
- **R4-03 (`web/SelectionReply.tsx`, `web/Review.tsx`, `tests/b043-consent.browser.ts`) — VERIFIED CLOSED**:
  - `task.revise(phase:'ask')` `409 stale` (L497–501) dispatches `agent-settings-changed` and calls `checkStale()`, syncing the header, reading live `task.read`, prompting reselect on change, keeping question/quote when unchanged, preserving `retry` on network error, and never auto-resubmitting.
  - `task.review` `409 stale` (L339–364, L379, L415–424) tracks submission `head` in `ReviewAttempt`, dispatches `agent-settings-changed`, runs `task.read`, handles `401`/`403`/network failure, calls `refresh(read)` (`Workspace.tsx:46, 333` keeps `active` version without spurious `useEffect` reset), resets quote/focus & prompts reselect while keeping question on head/target change, and filters selected `ids` against live `materials(read, actor)` (`web/Review.tsx:42`) when unchanged, clearing `retry` so explicit resend gets a new `requestKey` with zero auto-resubmit.
- **R4-04 (`src/revision.ts`, `tests/b043-feedback.test.ts`) — VERIFIED CLOSED**:
  - In `advance()` (L320–431), live auth (`identify`, `access`), prior `receipt` replay, `call`/`plan` binding & prior terminal states (`superseded`, `disconnected`, `cancelled`), `phase === 'cancel'`, `locate(db, d)` (`reselect`/`stale`), and `phase === 'confirm'` validation execute FIRST, followed by `call.call_id === job.call_id && call.session_digest === digest(token)` (L409).
  - Only when `call.state === 'failed' && job.state === 'failed'` (exclusively written for completed `clarify`/`unchanged` in `revise()` L586–599) does `advance()` verify all `plan`, `job`, `call` bindings (`L410–422`, including zero output/preview/receipt/approval) and bypass `permission()` to replay `noChange(d)` (`200 readonly` owner / `422 clarify` delegated) or `clarify` (`422 clarify`), leaving explicit cancel, owner deny, supersede, and in-flight/ready consent loss strictly untouched.

#### Non-Blocking Edge-Case / Hardening Notes (Axis 2, 0 blocking)
1. **`tests/b042-audit.ts:114–117, 191–215`**: `grantStmt` does not check `g.expires > created` / `g.expires > apDecided` on uncommitted `continue` calls (matches `b043-audit.ts` scope; delivered receipts check `permission.expires > m.created` at L451).
2. **`tests/b042-audit.ts:707–722`**: Pre-existing window boundary (unchanged from `dd954b9c:211–218`) if a single window combines `P1 pending -> approved -> expired -> re-issued P2`.
3. **`tests/b043-audit.ts:2616–2636, 2750–2759`**: `checkWindowConsentRevoked` applies to baseline-existing previews; newly added previews are enforced by single-DB `verifyConsentRevokedPreviews()` on every real DB `audit()`/`auditDatabase()`/CLI call.
4. **`web/SelectionReply.tsx:253–286, 497–500`**: `ask` `409 stale` with unchanged head/selection skips `refresh(read)` (`ask` renders no materials; head/body/excerpt already verified unchanged; `review` unconditionally calls `refresh(read)`).

**Axis 2 Summary:** 0 blocking findings, 4 non-blocking edge-case/hardening notes, worst issue: none.

---

## 3. Targeted Verification — Static Review vs Executed Runtime Checks

To strictly preserve R5 compliance boundaries, static review, offline in-memory execution, and live `pnpm start` normal-flow execution are separated below:

### 3.1 Static Verification Only (Zero Disk Tampering)
- Confirmed `tests/b042-audit.ts` CLI (L734–752) calls `audit(file)` (`-> auditDatabase(db)`) and `reconcile(...)`, matching direct API (`delta` -> `reconcile`) with zero divergent checks.
- Confirmed `tests/b043-audit.ts` CLI (L4231–4265) calls `audit(file, before, ...)` (`-> auditDatabase(db, before, options)`) with zero divergent checks.
- Confirmed `0` `src/`/`packages/` imports across `b03-audit.ts`, `b041-audit.ts`, `b042-audit.ts`, `b043-audit.ts`, `b042-audit.test.ts`.
- Confirmed `0` local semantic rules/dictionaries/intent regexes in `dd954b9c..98e7166a`.

### 3.2 Executed Offline In-Memory Checks (`R4-01` & `R4-02`)
- Script: `r5-rev4-evidence/scripts/verify-r401-r402-inmemory.ts` (strictly `new DatabaseSync(':memory:')` + exported `auditDatabase`/`reconcile`/`delta`; `diskDbTouches: 0`)
- Output: `r5-rev4-evidence/verify-r401-r402-inmemory.json` (exit `0`, **4 / 4 groups PASS**):
  1. `R4-01 / new-window-valid-and-all-r401-bypass-vectors-rejected`: Valid `--edits 0 --new-calls 1 --new-approvals 1` passes `reconcile` & `delta`; all 5 bypass mutations (`proposal` vs `output_digest`, `generation=99999`, zeroed `candidate_digest`, `denied` approval paired with `ready` call, negative `decided=-999`) rejected by `auditDatabase`.
  2. `R4-01 / existing-window-in-place-tamper-and-undeclared-refusal-rejected`: Pre-existing window (`--edits 0 --new-calls 0 --new-approvals 0`) accepts valid `pending -> approved` and rejects both consistent in-place `proposal`+digest swap and undeclared `pending -> denied` + `cancelled` refusal across `reconcile` & `delta`.
  3. `R4-02 / inflight-hotswap-and-bumped-postoutput-and-legacy-max-accepted`: Same-gen (`gen=1`) in-flight hot-swap (`output_digest=NULL`, 0 approvals), re-enabled bumped post-output (`gen 1 -> 3`), and legacy `bb0c52de` `MAX` (`gen=1`, with output) all pass single-DB `auditDatabase` & windowed `delta`.
  4. `R4-02 / same-gen-postoutput-and-approval-and-window-forgeries-rejected`: Single-DB same-gen post-output `MAX - 2`, same-gen approval-bearing `MAX - 2`, cross-owner isolation (owner A `gen=2` cannot excuse owner B `gen=1`), and window `pending -> consent_revoked` with stripped `output_digest` all rejected with `audit_conflict`.

### 3.3 Executed Isolated `pnpm start` Normal-Flow Checks (`R4-04`)
- Script: `r5-rev4-evidence/scripts/verify-r404-normal-flow.ts` (real `pnpm site:init` + `pnpm start` on temp loopback `PORT=0`, cleaned up on exit, zero residual `.token` or processes)
- Output: `r5-rev4-evidence/verify-r404-normal-flow.json` (exit `0`, `totalAgentCalls: 9`, **3 / 3 groups PASS**):
  1. `R4-04-owner-clarify-unchanged-toggle-restart-3channel`: Owner `clarify` (`422 clarify`) and `unchanged` (`200 readonly`) replay identically before toggle, while disabled, after re-enable (`gen 1 -> 2 -> 3`), and after cold restart across **HTTP, real `src/cli.ts`, and real stdio `src/mcp.ts`**, with `0` extra agent calls (`calls=2`).
  2. `R4-04-auth-binding-precedence`: Cross-session `403`, changed-instruction `409 conflict`, head-advance `409 stale`, delegated private `unchanged` (`422 clarify`) surviving disable/re-enable then `grant.revoke` -> `403`, and `assistant.switch` -> `403`.
  3. `R4-04-boundaries-preserved`: Explicit `cancel` (`422 clarify` / `revision.status: cancelled`), `supersede` (`409 stale`), delegated `owner-deny` (`422 clarify` / `revision.status: cancelled`), `ready`-preview consent loss (`503 disconnected` / `revision.status: 409 stale`), and `session.logout` (`401 unauthenticated` preceding `unchanged` replay) all preserved.

---

## 4. Complete Mutually-Exclusive `X01–X20` & `Y01–Y13` Audit (`98e7166a`)

### 4.1 `X01–X20` Mutually-Exclusive Summary (Strictly Excluding `S40–S80` Scheduling Adjustments)
- **`removed_verified`: `13`** (`X01, X02, X03, X04, X05, X06, X07, X08, X09, X10, X13, X14, X15`)
- **`retained_justified`: `7`** (`X11, X12, X16, X17, X18, X19, X20`)
- **`gap_unresolved`: `0`**
- Total = `13 + 7 + 0 = 20` (mutually exclusive; `S40–S80` schedule-only adjustments excluded from removed-code counts).

| ID | Slices | `98e7166a` Status | Grounded `98e7166a` Evidence |
| --- | --- | :---: | --- |
| `X01` | S02 | `removed_verified` | Unchanged from R4 in `dd954b9c..98e7166a`; `pnpm test:headless` (695/695) confirms literal `save` vs agent `organize` separation, zero local title/numbering rules. |
| `X02` | S14 | `removed_verified` | Unchanged in `dd954b9c..98e7166a`; `pnpm test:headless` (695/695) confirms explicit target selection, disambiguation, note archiving, and `message.move` isolation. |
| `X03` | S03 | `removed_verified` | **Closed in R5** via `R4-03` (`web/SelectionReply.tsx:498`, `b043-consent.browser.ts` `ask` desktop+touch PASS) & `R4-04` (`src/revision.ts:409–426`, `b043-feedback.test.ts` 3/3 + `verify-r404-normal-flow.ts` 3/3 HTTP/CLI/MCP PASS). Zero builtin/semantic fallback. |
| `X04` | S03 | `removed_verified` | Unchanged in `dd954b9c..98e7166a`; `src/legacy-delivery.ts` carries zero colloquialism dictionary; full headless suite (695/695) green. |
| `X05` | S03 | `removed_verified` | Second dictionary absent in `tests/b043-audit.ts`; `tests/b043-audit-semantics.test.ts` (24/24) & `headless` (695/695) green. |
| `X06` | S15 | `removed_verified` | Unchanged in `dd954b9c..98e7166a`; `draft.ts` removed; `shorten` preview/approval & exact-version `finalize` verified in `headless` (695/695). |
| `X07` | S15 | `removed_verified` | Unchanged in `tests/b041-audit.ts`; non-prefix strictly-shorter `shorten` verified in `headless` (695/695). |
| `X08` | S16 | `removed_verified` | Unchanged in `src/continuation.ts`/`src/difference.ts`; explicit base selection & diff verified in `headless` (695/695). |
| `X09` | S17 | `removed_verified` | **Closed in R5** via `R4-03` (`web/SelectionReply.tsx:339–364`, `web/Review.tsx:42`, `tests/b043-consent.browser.ts` 8/8 review desktop+touch scenarios PASS); zero online semantic rules or disconnected templates. |
| `X10` | S17 | `removed_verified` | Zero semantic adjudication rules in `tests/b043-audit.ts`; `tests/b043-audit-semantics.test.ts` (24/24) green. |
| `X11` | S03,S15–17 | `retained_justified` | **Closed in R5** via `R4-01` (`tests/b042-audit.ts:35–363, 529–732`, `b042-audit.test.ts` 3/3 + `verify-r401-r402-inmemory.ts`) & `R4-02` (`tests/b043-audit.ts:2206–2262, 2593–2637`, `b043-audit-semantics.test.ts` 24/24 + `verify-r401-r402-inmemory.ts`). Zero `src/` imports. |
| `X12` | S03,S15–17 | `retained_justified` | **Closed in R5** via `R4-01`: `b042-audit.ts` CLI & exported `auditDatabase`/`reconcile`/`delta` share identical validation covering uncommitted & committed windows; `b03`/`b041`/`b043-audit.ts` unchanged/strengthened. (Non-blocking `OBS-R5-01` stderr hygiene noted separately.) |
| `X13` | S02,S14–17 | `removed_verified` | Fixtures use explicit `save` and protocol stubs; `headless` (695/695) green. |
| `X14` | S03,S15–17 | `removed_verified` | `tests/b043-audit-semantics.test.ts:4514–4550` broken R4 fixture fixed; `b042-audit.test.ts` (3/3), `b043-feedback.test.ts` (3/3), `b043-consent.browser.ts` (10/10), full `headless` (695/695) green with zero rigged stub selectors. |
| `X15` | S01–03,S14–17 | `removed_verified` | `README.md` accurately describes schema 9, optional agent, consent renewal, approval & audit commands; unchanged in `dd954b9c..98e7166a`. |
| `X16` | S02,S14–16 | `retained_justified` | Unchanged in `src/assisted.ts` (`task.choose` minimal authorized directory); verified in `headless` (695/695); real LLM reasoning UNTESTED. |
| `X17` | S01–03,S14–19 | `retained_justified` | Unchanged in `src/native.ts`/`src/agent.ts`/`src/cli.ts`/`src/mcp.ts`; inbound structured ops zero agent spawn, outbound isolated stub verified in `headless` (695/695) & `verify-r404-normal-flow.ts`; real CLI auth/cloud UNTESTED. |
| `X18` | S03,S15–16 | `retained_justified` | Unchanged in `src/approval.ts`; owner read-snapshot `grant.preview` + atomic `grant.decide` + 18-tuple `candidateDigest` verified in `headless` (695/695) & `verify-r404-normal-flow.ts`. |
| `X19` | S03 | `retained_justified` | Unchanged `revision_recovery` & legacy `agent_history` paths verified in `headless` (695/695) & `src/revision.ts:427`; legacy `bb0c52de` `MAX` compatibility verified in `b043-audit-semantics.test.ts` (24/24) & `verify-r401-r402-inmemory.ts`. |
| `X20` | S01–03,S14–17 | `retained_justified` | `0` diff in `package.json` and `pnpm-lock.yaml` vs `4a2460d3`/`ef742eaf`/`bb0c52de`/`dd954b9c`; `143/143` exact tracked files; zero hidden fallbacks or new dependencies. |

### 4.2 `Y01–Y13` Audit (`98e7166a`) — `13 / 13 PASS`

| ID | Verification Focus | `98e7166a` Status | Grounded `98e7166a` Evidence |
| --- | --- | :---: | --- |
| `Y01` | Delegated grant mid-commit expiry rollback | **PASS** | Unchanged `src/revision.ts:311–318`, `src/continuation.ts:95–98`, `src/approval.ts:137`; covered by `pnpm test:headless` (695/695). |
| `Y02` | Rewrite first-committed terminal state immutability (`R4-04`) | **PASS** | **Closed in R5**: `src/revision.ts:409–426`, `tests/b043-feedback.test.ts` (3/3), `verify-r404-normal-flow.ts` (3/3 HTTP/CLI/MCP across toggle + restart + auth/binding precedence + cancel/supersede/deny/consent-loss boundaries). |
| `Y03` | Acceptance-time supersession (selection & whole-draft) | **PASS** | Unchanged `supersede()` in `src/revision.ts:242–252` & `src/assisted.ts:132–137`; verified in `b043-feedback.test.ts`, `verify-r404-normal-flow.ts`, and `headless` (695/695). |
| `Y04` | `visibilitychange` hidden-tab preview retirement | **PASS** | Unchanged `web/SelectionReply.tsx:222–233, 463–469`; verified via static diff review + `headless` (695/695). |
| `Y05` | `task.choose` consent renewal invalidation & temp-session `401` | **PASS** | Unchanged `src/assisted.ts:116–124`; covered by `pnpm test:headless` (695/695). |
| `Y06` | 4-table session digest non-reuse & `continue`/`shorten` coexistence | **PASS** | Unchanged `src/site.ts`, `src/assisted.ts`, `tests/b043-audit.ts`; covered by `pnpm test:headless` (695/695). |
| `Y07` | Legacy single-segment owner draft preview `409 stale` | **PASS** | Unchanged `src/assisted.ts:144`; covered by `pnpm test:headless` (695/695). |
| `Y08` | B04.2 CLI/API parity & uncommitted preview/approval audit (`R4-01`) | **PASS** | **Closed in R5**: `tests/b042-audit.ts` (`checkContinueCalls` + `validateSnapshotCalls` + `reconcile`/`delta`/CLI shared path), `tests/b042-audit.test.ts` (3/3), `verify-r401-r402-inmemory.ts` (2/2 R4-01 groups PASS). |
| `Y09` | Consent renewal `409 stale` UI header, draft & material refresh (`R4-03`) | **PASS** | **Closed in R5**: `web/SelectionReply.tsx:339–364, 498`, `web/Review.tsx:42`, `tests/b043-consent.browser.ts` (**10/10 PASS** across `1440×900` desktop & `375×812` touch Chrome). |
| `Y10` | B04.3 `MAX - 2` consent sentinel vs in-flight & post-output/approval (`R4-02`) | **PASS** | **Closed in R5**: `tests/b043-audit.ts:2206–2262, 2593–2637, 3657, 3821–3828`, `tests/b043-audit-semantics.test.ts` (24/24, fixed fixture + Test 24), `verify-r401-r402-inmemory.ts` (2/2 R4-02 groups PASS). |
| `Y11` | Same-preview-ID deadline & cancel/supersede flip detection | **PASS** | Unchanged `verifyPreviewHistory` & `b043-audit-semantics.test.ts` (24/24 PASS). |
| `Y12` | `P1 -> P2` re-issue dual-baseline audit & non-inherited approval | **PASS** | Verified in `tests/b042-audit.test.ts` (Window 2 & 6), `tests/b043-audit-semantics.test.ts` (24/24), and `headless` (695/695). |
| `Y13` | Session logout tombstone (`expires=0`) monotonicity | **PASS** | Unchanged `verifySessionHistory` in `tests/b043-audit.ts`; covered by `pnpm test:headless` (695/695). |

---

## 5. Preserved Historical Gaps & Untested Real Boundaries

### 5.1 Preserved Historical Missing Records (Untouched, Never Restarted or Backfilled)
- **Dev Old `N9 Spec` (`n9/spec-partial.md`, tree `56f81e58`)**: Previously terminated by platform safety checks without a final Dev conclusion; NOT inspected, NOT restarted, NOT counted as passed.
- **Dev `ctx-redacted` (R4 split-audit helper)**: Previously terminated twice and closed; `B03` and `B04.2` lack original pre-fix Dev failure logs from that round; NOT inspected, NOT restarted, and NOT backfilled by QA static or runtime results.

### 5.2 Explicitly Untested Real Boundaries (Not Signed Off by Stubs)
1. **Real Claude Code CLI authentication (`apiKeyHelper` / real credentials), external network transit, real LLM semantic quality, and cloud billing**: **UNTESTED** (all automated and targeted tests use strictly local no-network synthetic process stubs).
2. **Real physical mobile device touch hardware**: **UNTESTED** (`tests/b043-consent.browser.ts` uses Chrome `375×812` CDP touch simulation).
3. **Production deployment, multi-instance horizontal scaling, and Cloud Standard PostgreSQL 17 + pgvector (`S03-R26`/`S08`/`S10`/`S76`/`S77`)**: **OUT OF SCOPE / UNTESTED** for personal-edition local SQLite WAL verification.
4. **Full exclusive >=1,000-concurrency >=60s load test & per-record ledger audit on `98e7166a`**: Owned exclusively by Resident QA (`r5-rev4` scope covers two-axis code review, full headless regression, R5 browser consent suite, targeted in-memory/normal-flow checks, and `X01–X20`/`Y01–Y13` audit).

---

## 6. Resource Cleanup & Hygiene Verification

- **Research subagents**: Both `Standards Reviewer` (`ref-redacted`) and `Spec Reviewer` (`ref-redacted`) terminated via `manage_subagents kill_all`; verified `manage_subagents list = []` (`activeRemaining: 0`).
- **Build artifacts**: `repo-r5-rev4/dist/` removed.
- **Repo integrity**: `143/143` exact blob SHA-1 match vs `98e7166a190db83f119c0b7f0bfc030d76882893` (`0 diffs` pre & post); source `../../../..` untouched.
- **Stray processes**: `0` (`repo-r5-rev4` / `r5-rev4-r404` / `stub-claude`).
- **Token / secret hygiene**: `0` `*.token` files remaining in `repo-r5-rev4` or `r5-rev4-evidence`; `0` secret hits in evidence outputs.
