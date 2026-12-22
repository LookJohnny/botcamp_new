# B04.3 Independent Audit Incremental Patch Handoff (`a908e44d` -> `fc298eb7`)

- **Worker**: `orca_session_id:ref-redacted`
- **Task / Dispatch**: `task-redacted` / `ctx-redacted`
- **Configured Model & Effort (verifiable from dispatch preamble)**: `model=gemini-4-neon effort=xhigh` (quoted verbatim from dispatch preamble; runtime has no separate CLI model introspection flag beyond the preamble declaration).
- **Isolated Evidence Root**: `.evidence/B043-audit-3ca4333a/rev-span-look/`
- **Patch Baseline Tree**: Eighth tree `a908e44d74e22b83a2d458ccc3c8339d6c6e19f3` (already includes settled prior patch `audit-inc-2927fb20.patch` `a983cbf3...`).
- **Scope**: Modifies **ONLY** the 3 independent audit files (`tests/b043-audit.ts`, `tests/b043-audit-semantics.ts`, `tests/b043-audit-semantics.test.ts`), `+938/-94` lines, **zero** imports from `src/` or `packages/` (`ZERO_PRODUCT_IMPORTS=0`), **zero** product/main-workspace/Git-index modifications, **zero** access to sealed QA/expectation sets or product parsing code (`src/review.ts`, `packages/contracts/review.ts`, `src/recovery.ts`).

---

## 1. Deliverable Patch & File SHA-256 Manifest (`patch-files.sha256`)

| File | SHA-256 | Status |
| --- | --- | --- |
| `.evidence/B043-audit-3ca4333a/rev-span-look/audit-inc-a908e44d.patch` | `f13fd9e780d705fedb0564cd35332d22227114bbd817462b29622a5ce92a540a` | **New incremental patch (relative to `a908e44d`)** |
| `tests/b043-audit.ts` (post-patch) | `22e06d65daf6f2b24ce18b581480f641fbe9556a8f2646d0f73687022914b932` | Patched independent observer |
| `tests/b043-audit-semantics.ts` (post-patch) | `2e0d45a78b68ffa6435c103c1c3fc3d8ab1668e66dac45b5a900c351fa19ed98` | Patched independent F52/S17 semantics |
| `tests/b043-audit-semantics.test.ts` (post-patch) | `6d304c793643dc68cd8b7a9b9a9c8352d03eb8299b053f7278cd26189d806ab7` | Patched independent unit & ledger tests |
| `.evidence/B043-audit-3ca4333a/audit.patch` | `1d5e2ab0924422d16e34065ee072cacdd1d948c7422d14b28c7277b59345fa31` | Prior dispatch 1 (untouched) |
| `.evidence/B043-audit-3ca4333a/rev-1016010b/audit-inc-1016010b.patch` | `4fa2f97611ba69a7bc373b4245192e1d504b309107dccee79095fed749bf8ea4` | Prior dispatch 2 (untouched) |
| `.evidence/B043-audit-3ca4333a/rev-d8e58dcf/audit-inc-d8e58dcf.patch` | `6c27d43c6ba281d142b6446c0d7b7411f5275eae98afcdb37afdf44f25c18d54` | Prior dispatch 3 (untouched) |
| `.evidence/B043-audit-3ca4333a/rev-request-6/audit-inc-2927fb20.patch` | `a983cbf363ea028f09f7aa53a8c79279c33f53f60c7c6ffacb712455bc17b0dc` | Prior dispatch 4 (untouched) |

**Patch applicability (`git apply --check`, 3 audit blobs identical across all 5 trees)**:
- Eighth tree `a908e44d74e22b83a2d458ccc3c8339d6c6e19f3`: exit `0`
- Ninth tree `67b32f69f2bda22e08940a174f274bff88e32600`: exit `0`
- Tenth tree `4782d3e79b773593743d533e7a92618696c7562e`: exit `0`
- Eleventh tree `c499543c53d1b68955c450a95eaea1ed8a302c70`: exit `0`
- Twelfth tree `fc298eb7eb36837ae750c4a9e191157777ff36d7`: exit `0`

---

## 2. Sealed Independent Prior Expectations & Red -> Green Progression

All prior expectations were written from F52/S17/Lead written rulings and sealed with UTC timestamp + SHA-256 **before** inspecting corresponding joint logs:

1. **`SPAN7` & `LOOK6`** (`prior-expectations.md` `10270bc4...`, `.json` `22f1d5f7...`, sealed `2026-12-22T03:24:17Z`):
   - RED (`a908e44d`, `logs/red-prior-cases.json`): 11/37 failed (`SPAN7-*`, `LOOK6-*`); real `a908e44d` HTTP `b043-subject.test.ts` failed at `audit exit 1` (`logs/red-a908-http-subject.log`).
   - GREEN (`work`, `logs/green-prior-cases.json`): 37/37 outcome, reason, and exact answer matched (note: 2 `LOOK6-RELEASE-FOCUS*` rows had `"kind":"release"` in the sealed JSON vs `kind="fact"` using the `上线记录`/`未上线记录` axis consistent with `T02`; outcome, reason, and exact answer match 100%).
2. **`FIELD7` & 10-item Index (`SPAN7`, `LOOK6`, `BOUND1–3`, `FIELD1–2`, `FIELD5–6`, `FIELD7`)** (`prior-field7-expectations.md` `82f33547...`, `.json` `7ce7379d...`, sealed `2026-12-22T03:26:51Z`):
   - RED (`a908e44d`, `logs/red-field7-prior.json`): 11/18 failed (`FIELD7-*` wrongly switched to `上线记录`).
   - GREEN (`logs/green-field7-prior.json`): **18/18 passed (0 failed)**.
3. **Revision Reply & Foreign Actor Marker (`reply-probe.mjs`)** (`prior-reply-and-actor-expectations.md` `0ada0433...`, sealed `2026-12-22T03:27:45Z`):
   - RED (`a908e44d`, `logs/red-reply-probe.log`): 4/4 failed (`reply-text`, `reply-author`, `reply-date`, `foreign-marker` all missed with exit `0`).
   - GREEN (`verify-4782d3e7/logs/05-reply-probe.log`, `verify-67b32f69/logs/05-reply-probe.log`, `verify-fc298eb7/logs/07-reply-probe.log`): **4/4 passed (exit `0`, all 4 faults exit `1`)**.
4. **Optional STRICT `revision_recovery` & Schema-4 Delivered Receipt Conflict** (`prior-recovery-and-legacy-expectations.md` `9deb076e...`, sealed `2026-12-22T03:33:11Z`):
   - RED (`a908e44d`, `logs/red-recovery-table.log` & `logs/red-legacy-probe.log`): valid `revision_recovery` rejected at line 161; real v4->v8 delivered receipt with `revision_jobs.expected IS NULL` rejected at line 544.
   - GREEN for `revision_recovery` (`verify-4782d3e7/logs/04-recovery-upgrade.log`, `verify-fc298eb7/logs/06-recovery-upgrade.log`, `06/09-integration-audit.json`): all 30/30 real v4/v6/v7->v8 recovery upgrade tests pass, real v6/v7 unclaimed `unknown`/`ready`, stale-head `V1 < V2`, first-binding claim (empty table), delivery (empty table), and no-table fresh DB all exit `0`, while every tampered/forged recovery fault exits `1` (directly resolving all 6 line-161 audit rejections in `.evidence/B043-legacy-migration-codex/ninth/REPORT.md`).
   - STRICT UNRELAXED for Schema-4 `revision_jobs.expected IS NULL` (see Section 4 below).
5. **Field-Value vs Outer Release Modifiers ①–⑤** (`prior-field-vs-release-expectations.md` `55912368...`, `.json` `e69ce019...`, sealed `2026-12-22T03:39:14Z`):
   - RED (`a908e44d`, `logs/red-field-vs-release.json`): 16/32 failed (`FVR1`, `FVR3`, `FVR6-SUBJ-LAUNCH`, `FVR7-XIEZHE-MOD`).
   - GREEN (`logs/green-field-vs-release.json`): **32/32 passed (0 failed)**.
6. **Field Names Containing Release Words & Unpunctuated Conjoined Release Clauses** (`prior-field-name-and-conj-expectations.md` `fe4bed3f...`, `.json` `e8fba106...`, sealed `2026-12-22T03:47:40Z`):
   - RED (pre-FNC `work`, `logs/red-field-name-and-conj.json`): 21/40 failed (`FNC1`, `FNC2`, `FNC3`, `FNC4`, `FNC5`, `FNC9`, `FNC10`).
   - GREEN (`logs/green-field-name-and-conj.json`): **40/40 passed (0 failed)**.
7. **Negated Launch Words Inside Field Values (`状态字段为并未上线`, `状态字段写着仍然未发布`)** (`logs/red-neg-field-val.json` -> `logs/green-neg-field-val.json`):
   - RED: `NEG-FIELD-1` (`状态字段为并未上线`) failed because leading `并未` tripped unanchored `并` conjunction regex; `NEG-FIELD-2` (`状态字段写着仍然未发布`) already passed.
   - GREEN: Requiring a preceding lexical char (`[\p{L}\p{N}](?:并|又|也)[^\s]{0,8}(?:上线|发布)`) makes **4/4 pass** (`NEG-FIELD-1/2` -> `fact`, `状态字段为可见并已发布` & `状态字段为可见且未上线` -> `release`).

---

## 3. Summary of Independent Audit Changes

### `tests/b043-audit-semantics.ts`
- **`VALUE_INTRO_NEG_RE`** (evaluated on `claim.slice(-36)` for guaranteed `O(1)` time): covers `写着|写作|标着|印着|填着|显示着|写明|标明|注明|(记|名|设|标|填|写|显示|定义|标注|记录|取值)为|...为|叫|...是` with continuous non-conjunction value span `{0,16}`, permitting `SPAN7` (`说明字段写着过去三年一直还没有`) while continuing to reject bare negation prefixes (`没有上线吗？`, `过去一直没有发布吗？`) and clause-breaking conjunctions.
- **`isFieldRecordStatement(claim)`** (linear `O(n)`, zero catastrophic backtracking): allows `验证通过`/`验证未通过` only when the entire claim is a single-clause field-record statement:
  - Non-eventive field-naming subjects containing `上线`/`发布` (e.g., `发布状态字段为待审核`, `上线状态字段写着尚未上线`) are allowed iff they have no aspectual/eventive markers (`已/未/没/尚/了/过/中/后/前/...`), no `的` after `上线|发布`, and end in a field/label head (`字段|栏|标题|说明|...`). Eventive/attributive subjects (`已上线功能的标题为「预约」`, `已发布状态字段为可见`) stay `release`.
  - Quoted values (`「...」` etc.) must open immediately after the introducer and close at exact `$` with no trailing text (`公告标题为「预约功能已发布」`, `状态字段写着「可见且模块已发布」` -> `fact`; `标题为「预约」的功能已上线`, `状态字段为「可见」且模块已发布`, `公告标题为「预约已上线」，功能已发布` -> `release`).
  - Unquoted values must have no quotes, no clause punctuation, no `'的'`, no conjunctions (`且|并且|而且|同时|以及|另外|此外|但|但是|却|然而|不过|可是|只是`), and no post-value `并/又/也` release clause (`状态字段为可见且模块已发布`, `状态字段为可用同时服务已上线`, `状态字段为可见并已发布`, `状态字段是可见的模块已发布` -> `release`; `状态字段写着尚未上线`, `状态字段为并未上线`, `状态字段写着仍然未发布`, `发布状态字段为合并待审核` -> `fact`).
- **`parseFactOrRelease` 24-state `O(n)` DAG**: distinguishes explicit read-only verification force (`REQ_VERIFY=2`: `复核/核对/核实/核验/核查/查证/查一查/查查/查`), confirmation force (`REQ_CONFIRM=1`: `确认`), and polite leads (`REQ_NONE=0`: `请问/看看/看一看`), accepting `请核实这句话` (`LOOK6`/`BOUND1–3`/`FIELD5–6`) while rejecting `请核实`, `请核实这两句`, `这句话`, `看看，这句话`, `请确认这句话`, `请核实「支持在线使用」`, `请核实这句话在海外`, `——`, and quoted-verb traps. 8,000-char pathological inputs stay `< 40 ms`.

### `tests/b043-audit.ts`
- **Task & Grant Authorization (`assertActorAuthorizedForTask`)**: enforced on every row in `revision_previews`, `revision_jobs` (after `invalid generation binding` check to preserve `b043-job-ledger.test.ts` contract), and `revision_recovery` (`grant_id IS NULL => actor === taskOwner`; `grant_id !== null => approved grant matching owner/helper/task/request_key/source_digest` with `0 <= epoch <= taskEpochs[taskId]`, preserving post-delivery revocation and assistant switches).
- **Revision Reply Integrity (`edits`)**: enforces `m.assigned = t.id`, `m.addition IS NULL`, `reply.assigned = t.id`, `reply.addition IS NULL`, `reply.created = m.created`, matching `progress` row at `updated = m.created`, exact `reply.text === '已修改选中处，另存为 V' + number + '。'`, `reply.author IN ('writer','reader','none')`, delegated `reply.author === actor`, added owner `reply.author === currentHelper` (when `taskEpochs` unchanged, checked in both `audit(file, before)` and `reconcile()`), and `j.created <= m.created` (never requiring `j.created === m.created`). Keeps `edits[]` JSON shape unchanged.
- **Optional STRICT `revision_recovery` Table (`recoveryState` + `verifyRecoveryHistory`)**:
  - Accepted optionally on schema 8 ONLY, strictly `STRICT` with exact columns `['call_id','source_schema','binding']`, `source_schema IN (6,7)`, job state in `('processing','unknown','ready')`, non-null `j.expected` in `j.task` (explicitly allowing stale historical head `V5 < V6`!), exact recomputed 13-tuple SHA-256 `binding`, mutual exclusion with `receipts`/`revisions`/`revision_previews`, and valid task/grant authorization.
  - Preserves ineligible legacy `expected IS NULL` rows outside `revision_recovery` while rejecting their insertion into `revision_recovery`.
  - Across baselines: an existing v8 DB can never newly gain `revision_recovery` or add new recovery rows; unclaimed rows stay immutable; removed rows must correspond to a first-bound `rewrite` preview or same-`call_id` delivery (verifying non-revoked/non-stale baseline grant).
  - Newly added `revision_jobs` rows after baseline must have non-null `expected` (`job.hasExpected`), and newly added delegated previews must not reuse baseline-revoked or stale-epoch grants.
- **Cancel Sentinels (`cancelKind` on `PreviewRecord`)**:
  - On `value_digest IS NULL`: `expires < 0` -> `superseded`; `9007199254740990` -> `cancelled` (`cancelKind: 'pre_preview'`); `9007199254740991` -> `cancelled` (`cancelKind: 'post_preview'`); all other `expires >= 0` (including ninth-tree `0` from cancelled unchanged jobs and Unix-ms timestamps) -> `cancelled` (`cancelKind: 'legacy'`), never treating `0` or arbitrary legacy `>= 0` as proof of acceptance.
  - Across baselines: `cancelled` rows keep exact `cancelKind` immutable (catching `pre_preview <-> post_preview`, `pre_preview <-> legacy`, `post_preview <-> legacy`, and `cancelled <-> superseded` flips plus drops); any already-accepted non-terminal row (`pending`, `generating`, `unknown`, `unchanged`, `failed`) transitioning to `cancelled` may become `post_preview` (`9007199254740991`) or `legacy`, and may never become `pre_preview` (`9007199254740990`). Old baselines without `cancelKind` stay compatible.

---

## 4. Schema-4 (`91782fd5`) `revision_jobs.expected IS NULL` Minimal Conflict Proof (`msg-redacted`)

Per `msg-redacted`, we kept `j.expected = e.expected` **STRICT (unrelaxed)** and proved the minimal conflict on real upgraded databases (`verify-4782d3e7/logs/05-legacy-probe-delivered.log`, `06-integration-audit.json` / `verify-fc298eb7/logs/09-integration-audit.json`):

- **`DB-1` (Real `91782fd5` schema 4 delivered builtin rewrite -> upgraded to v8 `4782d3e7`/`fc298eb7`)**: 17 tables (no `revision_recovery`), `revision_jobs`: `state='completed', engine='builtin', expected=NULL, replacement=NULL`; `revisions`: `expected=V1`. Audit exit **`1`** (`line 853`).
- **`DB-2` (Modern v8 delivered builtin rewrite + `UPDATE revision_jobs SET expected=NULL`)**: Identical 17 tables, identical `revision_jobs`/`revisions` row shape (`expected=NULL, e.expected=V1, replacement=NULL`). Audit exit **`1`** (`line 853`).
- **`DB-3` (Modern v8 delivered builtin rewrite + wrong `expected=V2`)**: Audit exit **`1`** (`line 853`).
- **Why unrelaxed**: Without per-row migration provenance, `DB-1` and `DB-2` are objectively row-for-row indistinguishable in single-snapshot `audit(db)` (and even DB-level schema formatting cannot distinguish historical v4 rows from newly written v8 rows inside the same upgraded DB).
- **Required migration fact (one of two)**:
  1. During the `current < 6` upgrade transaction, atomically backfill `revision_jobs.expected = revisions.expected` for completed pre-v6 jobs joined by `call_id` (where `revisions.expected` is provably in `task` and matches `request_digest`); OR
  2. Record an immutable migration-attested provenance table (e.g., `call_id`, `source_schema IN (4,5)`, binding hash) during the `current < 6` upgrade transaction so independent audit can distinguish genuine pre-v6 delivered rows from tampered modern v8 rows without opening an arbitrary-`NULL` exemption.

---

## 5. Provable Boundaries: Single-Snapshot vs Baseline (`before.json`) vs Reconcile (`success.jsonl`)

| Property | Single-Snapshot `audit(db)` | With Baseline `audit(db, before)` / `delta()` | With Receipt Journal `reconcile(before, after, journal)` |
| --- | --- | --- | --- |
| Table set & STRICT `revision_recovery` DDL/13-tuple binding/mutual exclusion | **Proved** | **Proved** + forbids v8 DB gaining table or new recovery rows | Same |
| `revision_recovery` stale head (`expected = V5` while head `V6`) | **Allowed (`0`)** as valid historical origin; missing/wrong-task `expected` rejected (`1`) | Unclaimed row stays immutable; removal requires first-bound `rewrite` preview or same-`call_id` delivery | Delivery must match journal entry |
| Preview/job/recovery task ownership & approved grant + revision reply text/author/timestamp | **Proved** (delegated `reply.author === actor`; owner `reply.author` valid helper role; `j.created <= m.created`) | Also proves added owner `reply.author === currentHelper` when `taskEpochs` unchanged, and rejects baseline-revoked / stale-epoch grants on added previews/edits/claims | Also proves every new edit/review/revocation exactly matches client journal |
| Irreversible preview markers (`cancelled`, `superseded`), `sessionBinding`, `cancelKind` (`pre_preview` / `post_preview` / `legacy`) | Proves valid current state, `cancelKind` decoding (`9007199254740990` / `9007199254740991` / legacy `>=0` / `<0`), no same-actor cross-op receipt collision. **Cannot** prove deleted row never existed, whether a `legacy` `0`/Unix-ms cancel occurred pre- or post-acceptance, or whether a v8 job without `revision_recovery` was never issued a preview. | **Proves** terminal markers & `cancelKind` never flip/drop, `sessionBinding` never swaps (including empty placeholder `unknown`/`generating` -> `pending` first-issue!), accepted rows never become `pre_preview`, pending rows only disappear with matching delivery, and already-issued `pending`/`cancelled`/`superseded` rows cannot be re-claimed. | Same + ties every disappearance-by-delivery to an attested client receipt |
| First-issue of legacy empty placeholder (`msg-redacted`) | Single-snapshot validates current binding/value digest/authorization; cannot distinguish original vs updated issue metadata unless product specifies a persisted field. | `verifyPreviewHistory` enforces **immutable `binding` & `sessionBinding`** on `unknown`/`generating` -> `pending`, forbids `unknown` -> `generating` regression, forbids mutating `pending` `valueHash`, and forbids re-claiming terminal/issued rows. No pre-relaxation for undecided new product storage format. | Same |
| Early legacy schema 4/6/7 `expected IS NULL` | Rejected in `revision_recovery`; preserved as ineligible historical rows if undelivered; delivered `j.expected IS NULL` stays strict (`1`) pending migration provenance. | Newly added `revision_jobs` must have non-null `expected` (`job.hasExpected`). | Same |
| Legacy baselines lacking `cancelKind` / `sessionBinding` / `recovery` / `editGrants` / `taskEpochs` / `previewRecords` | N/A | **Compatible** within what each baseline format records (falls back to `before.grants` max epoch and summary counts). | Same |
| Secret redaction | **Never** outputs raw `session_digest`, `request_key`, `grant_id`, `call_id`, or tokens (only SHA-256 / HMAC fingerprints). | Same | Same |

---

## 6. Command & Exit-Code Matrix Across Verified Trees

### Final Frozen Patch (`f13fd9e7...`) — Twelfth Tree `fc298eb7eb36837ae750c4a9e191157777ff36d7` (`verify-fc298eb7/logs/`)
- `git apply --check audit-inc-a908e44d.patch` on `a908e44d`, `67b32f69`, `4782d3e7`, `c499543c`, `fc298eb7`: all **`0`**
- `npx tsc --noEmit` (`work` & `fc298eb7`): **`0`**
- `node --test tests/b043-audit-semantics.test.ts` (`work` & `fc298eb7`): **`0`** (8/8 tests pass)
- `node --test --test-name-pattern='http subjects' tests/b043-subject.test.ts` (`fc298eb7`, `03-subject-http.log`): **`0`** (`attempted 466 replay+cold 378 audit exit 0 semantic deviations 0`; invalid `LOOK6` range -> `reselect, no writes`)
- `node --test tests/b043-cancel.test.ts` (`fc298eb7`, `04-cancel.log`): **`0`**
- `node --test tests/b043-job-ledger.test.ts` (`fc298eb7`, `05-job-ledger.log`): **`0`**
- `GIT_DIR=... node tests/b043-recovery-upgrade.ts` (`fc298eb7`, `06-recovery-upgrade.log`): **`0`** (30/30 real v4/v6/v7->v8 tests)
- Joint probes on `fc298eb7` (`07-*.log`): `reply-probe.mjs` **`0`**, `grant-client.mjs` **`0`**, `grant-probe.mjs` **`0`**, `binding-probe.mjs` **`0`**, `marker-probe.mjs` **`0`**
- `probe-cancel-sentinels.mjs` (`08-cancel-sentinel-probe.json`): **`0`** — verifies `fc298eb7` writes `9007199254740991` (`post_preview`) on cancelling an accepted `unknown` preview, repeat cancel preserves `9007199254740991`, baseline audit exits `0`.
- `run-integration-audit.mjs` (`09-integration-audit.json`): **`0`** — **31/31** semantic cases (`SPAN7`, `LOOK6`, `BOUND1–3`, `FIELD1–2`, `FIELD5–8`, `FVR1–5`, `FNC1–3`, `FNC5-quoted`, `NEG-FIELD-1` `状态字段为并未上线`, `NEG-FIELD-2` `状态字段写着仍然未发布`, `NEG-FIELD-3-outer` `状态字段为可见并已发布`) match 100% with `auditCliExit=0` and `tamperCliExit=1`; 4 reject cases (`LOOK6-RESELECT` `reselect`, `BOUND4`/`BOUND5`/`LOOK14` `clarify`) have zero writes (`zeroWriteAuditExit=0`); real v6/v7 `revision_recovery` unclaimed (`0`), stale-head `V1 < V2` (`0`, preview `409 stale`), claim->preview (`0`), confirm->delivery (`0`), and all 5 pre-claim faults (`1`); schema-4 minimal conflict (`DB-1`/`DB-2`/`DB-3` all `1`, modern clean `0`).

### Tree Progression Comparison (Honest Product vs Independent Audit Diffs)
- **Ninth tree `67b32f69`** (`verify-67b32f69/logs/`): `tsc=0`, `b043-subject.test.ts` (HTTP/CLI/MCP) `0`, `b043-confirm-upgrade.ts=0`, `b043-recovery-upgrade.ts=0`, `b043-job-ledger.test.ts=0`, all 5 joint probes `0`. In `06-integration-audit.json`: `SPAN7`/`LOOK6`/`BOUND1–3`/`FIELD1–8`/`FVR2`/`FNC1`/`FNC5` matched (`0`); **10/26** (`FVR1`, `FVR3`, `FVR4`, `FVR5`, `FNC2`, `FNC3`) had product bugs caught by independent audit at `line 95` (`exit 1`); cancel markers were legacy `0`/Unix-ms (`cancelKind: 'legacy'`).
- **Tenth tree `4782d3e7`** (`verify-4782d3e7/logs/`): `tsc=0`, `b043-subject.test.ts` (HTTP/CLI/MCP, 432 attempted / 352 accepted) `0`, `b043-intent=0`, `b043-job-ledger=0`, `b043-recovery=0`, `b043-cancel=0`, `b043-confirm-upgrade=0`, `b043-recovery-upgrade=0`, all 5 joint probes `0`, `legacy-probe.mjs (MODE=delivered)=1`. In `06-integration-audit.json`: `FVR1–5` fixed and matched (`0`); **6/26** (`FNC1`, `FNC2`, `FNC3`) had product bugs caught by independent audit at `line 95` (`exit 1`); cancel markers transitioned to `9007199254740991`.
- **Eleventh tree `c499543c`** (`verify-c499543c/logs/`): `tsc=0`, `b043-subject.test.ts` (HTTP, 456 attempted / 368 accepted) `0`, `b043-cancel=0`, `b043-audit-semantics=0`. In `05-integration-audit.json`: **26/26** (`FVR1–5`, `FNC1–3`, `FNC5`) all matched (`0`, `tamper=1`).
- **Twelfth tree `fc298eb7`** (`verify-fc298eb7/logs/`): **31/31** (including `NEG-FIELD-1` `状态字段为并未上线`, `NEG-FIELD-2` `状态字段写着仍然未发布`, `NEG-FIELD-3-outer`) all matched (`0`, `tamper=1`); `b043-subject.test.ts` HTTP `466 attempted / 378 accepted / audit exit 0 / semantic deviations 0`.

---

## 7. Synthetically Verified vs Pending Main-Integration Checks

- **Verified here (local loopback synthetic data, isolated exports)**:
  - Patch apply & TypeScript check across `a908e44d`–`fc298eb7`.
  - Independent unit + ledger + recovery + cancel-sentinel tests (`b043-audit-semantics.test.ts`, 8/8).
  - HTTP/CLI/MCP subject matrices (`4782d3e7` all 3 channels; `c499543c` & `fc298eb7` HTTP), `b043-intent`, `b043-job-ledger`, `b043-recovery`, `b043-cancel`, `b043-confirm-upgrade`, `b043-recovery-upgrade` (30/30 real v4/v6/v7->v8), all 5 joint probes, 31-case integration matrix, real v6/v7 `revision_recovery` end-to-end + fault injections, schema-4 minimal conflict proof.
- **Pending main-integration / post-merge verification (out of this isolated worker's scope)**:
  - Full non-targeted regression suite across all `tests/*.test.ts` and browser (`*.browser.ts`) specs after main integration merges this patch.
  - CLI/MCP channels specifically for the delta cases added in `c499543c` and `fc298eb7` (HTTP channel already passed `0` on both; full HTTP+CLI+MCP already passed `0` on `67b32f69` and `4782d3e7`).
  - Independent QA sealed test suite and formal >=1,000-concurrency / >=60s load test (explicitly out of scope).
  - Any future storage format introduced for `first-issue.mjs` (placeholder first-issue vs historical replay) or schema-4 `revision_jobs.expected` migration provenance — to be audited only after specification and merge.

---

## 8. Cleanup & Stop-Write Confirmation

- All `$TMPDIR/b043-*` temporary export directories were removed automatically on exit via `trap 'rm -rf ...' EXIT`.
- Zero background processes left running by this worker.
- Main repository working tree, Git index, prior dispatches (`audit.patch`, `rev-1016010b/`, `rev-d8e58dcf/`, `rev-request-6/`), and other members' evidence directories were not modified.
- All edits stopped; awaiting coordinator merge/acceptance.
