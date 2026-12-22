// Independent observer for the B04.3 synthetic personal site. No app imports.
// Capture before.json after seeding, then compare with a receipt journal (one
// line per accepted review or separately confirmed edit, no retries).
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

export type AuditFailureCategory = 'audit_conflict' | 'witness_invalid' | 'insufficient_evidence'

export type UnwitnessedLegacyDelivery = {
  receiptId: string
  taskId: string
  versionId: string
  engine: 'builtin' | 'model'
  missing: string[]
  reason: 'historical_builtin_unwitnessed' | 'historical_model_unwitnessed'
}

export class AuditFailure extends Error {
  readonly category: AuditFailureCategory
  readonly details?: readonly UnwitnessedLegacyDelivery[]
  constructor(category: AuditFailureCategory, message: string, details?: readonly UnwitnessedLegacyDelivery[]) {
    super(message)
    this.name = 'AuditFailure'
    this.category = category
    if (details && details.length > 0) this.details = details
  }
}

export function classifyAuditError(error: unknown): AuditFailureCategory {
  return error instanceof AuditFailure ? error.category : 'audit_conflict'
}

export type LegacyJournalProof = {
  receiptId: string
  basis: 'baseline_preview_binding' | 'baseline_recovery_binding' | 'baseline_unique_grant'
}

export type ReconcileOptions = {
  legacyJournal?: boolean
}

export type AuditOptions = {
  legacyWitness?: string
  invalidWitnessOption?: boolean
  legacyDeliveries?: string | readonly Record<string, unknown>[]
  invalidDeliveriesOption?: boolean
  journal?: Record<string, unknown>[]
  checkDelta?: boolean
  legacyJournal?: boolean
}

const sha = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex')
const fingerprint = (...fields: unknown[]) => sha(JSON.stringify(fields))
const SHA256_HEX_RE = /^[0-9a-f]{64}$/u
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu
const REVISE_RECEIPT_FROM_PREVIEW_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/iu
const tables = ['approvals', 'assistants', 'draft_actions', 'files', 'grants', 'identities', 'messages', 'progress',
  'receipts', 'reviews', 'revision_jobs', 'revisions', 'sessions', 'site', 'tasks', 'versions']

const VALID_REVIEW_OUTCOMES = new Set(['supported', 'contradicted', 'conflict', 'unverified'])
const VALID_CHOOSE_ACTIONS = new Set(['open', 'continue', 'shorten', 'finalize', 'note'])
const VALID_ACTORS = new Set(['a', 'b', 'reader', 'writer', 'none'])
const VALID_ENGINES = new Set(['direct', 'builtin', 'model'])

function deriveRewritePreviewId(receiptId: string): string {
  assert.ok(REVISE_RECEIPT_FROM_PREVIEW_RE.test(receiptId), 'rewrite receiptId does not match preview-derived format')
  return receiptId.slice(0, 14) + '4' + receiptId.slice(15)
}

function candidateDigest18(params: {
  call_id: string
  owner: string
  actor: string
  operation: string
  grant_id: string
  epoch: number
  request_key: string
  request_digest: string
  session_digest: string
  agent_id: string
  generation: number
  base: string
  expected: string
  preview_id: string
  expires: number
  output_digest: string
  baseBody: string
  proposedBody: string
}): string {
  return sha(JSON.stringify([
    params.call_id, params.owner, params.actor, params.operation, params.grant_id, params.epoch,
    params.request_key, params.request_digest, params.session_digest, params.agent_id, params.generation,
    params.base, params.expected, params.preview_id, params.expires, params.output_digest,
    sha(params.baseBody), sha(params.proposedBody),
  ]))
}

function validDraftText(value: unknown, limit = 8000): value is string {
  return typeof value === 'string' && value.length <= limit && value.trim() !== '' &&
    value.isWellFormed() && !value.includes('\0')
}

function isValidUtf16Range(text: string, start: number, end: number): boolean {
  const isHigh = (c: number) => c >= 0xd800 && c <= 0xdbff
  const isLow = (c: number) => c >= 0xdc00 && c <= 0xdfff
  return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end <= text.length &&
    !(start > 0 && isHigh(text.charCodeAt(start - 1)) && isLow(text.charCodeAt(start))) &&
    !(end < text.length && isHigh(text.charCodeAt(end - 1)) && isLow(text.charCodeAt(end)))
}

function parseValidCitations(raw: unknown, materialCount: number, outcome: string): number[] {
  assert.ok(typeof raw === 'string', 'schema-9 review missing citations JSON')
  const parsed: unknown = JSON.parse(raw)
  assert.ok(Array.isArray(parsed), 'review citations must be an array')
  const seen = new Set<number>()
  const out: number[] = []
  for (const item of parsed) {
    assert.ok(typeof item === 'number' && Number.isInteger(item) && item >= 0 && item < materialCount,
      'review citation index out of range')
    assert.ok(!seen.has(item), 'duplicate review citation index')
    seen.add(item)
    out.push(item)
  }
  if (materialCount === 0) {
    assert.equal(outcome, 'unverified', 'zero authorized materials cannot yield evidence-backed outcome')
    assert.equal(out.length, 0, 'zero authorized materials cannot carry citations')
  } else if (outcome !== 'unverified') {
    assert.ok(out.length >= 1, 'non-unverified review requires at least one authorized citation')
  }
  return out
}

function reviews(
  db: DatabaseSync,
  before?: Baseline,
  agentNet?: AgentNetworkInternal,
  movesByMessage?: Map<string, readonly { rowid: number, fromTask: string, toTask: string }[]>,
  taskEpochs?: Record<string, number>,
) {
  const denied = new Set(before?.grants.filter(g => g.revoked).map(g => g.idHash))
  const baselineEpochByTask = before ? baselineEpochMap(before, taskEpochs ?? {}) : undefined
  const source = db.prepare(`SELECT m.text,r.request_digest FROM messages m JOIN receipts r ON r.message=m.id AND r.operation='note'
    AND r.task=m.task AND r.actor=m.owner WHERE m.id=? AND m.task=?
    AND m.kind='note' AND m.owner=? AND m.author=m.owner AND m.created<=?`)
  // Revocation/assistant changes can happen AFTER a valid commit. Verify
  // the original binding, epoch and expiry here. Compare live rights separately.
  const grant = db.prepare(`SELECT a.epoch FROM grants g JOIN approvals a ON a.grant_id=g.id
    WHERE g.id=? AND g.owner=? AND g.helper=? AND g.task=? AND g.permission=? AND g.source_digest=?
      AND g.request_key IS ? AND a.state='approved' AND g.expires>?`)
  const rows = []
  const used = new Set<string>()
  for (const row of db.prepare(`SELECT q.id reviewId,q.task taskId,q.version versionId,q.file_id fileId,
      q.scope,q.focus,q.question,q.materials,q.authority,q.outcome,q.answer,v.number,v.body,t.owner,
      r.rowid reviewReceiptRowid,r.id receiptId,r.message messageId,r.actor,r.grant_id,r.request_key,r.request_digest,
      q.reply replyId,m.created createdAt,reply.author helper,m.text prompt,reply.text response,
      coalesce(a.helper,'writer') currentHelper,coalesce(a.epoch,0) currentEpoch
    FROM reviews q JOIN tasks t ON q.task=t.id JOIN versions v ON v.task=t.id AND v.id=q.version
    LEFT JOIN assistants a ON a.task=t.id
    JOIN files f ON f.version=v.id AND f.file_id=q.file_id
    JOIN receipts r ON r.id=q.receipt AND r.task=t.id AND r.operation='review' AND r.version IS NULL
    JOIN messages m ON m.id=r.message AND m.kind='review' AND m.author=r.actor AND m.owner=t.owner
      AND m.task=t.id AND m.assigned=t.id AND m.addition IS NULL
    JOIN messages reply ON reply.id=q.reply AND reply.kind='review_reply' AND reply.owner=t.owner
      AND reply.task=t.id AND reply.assigned=t.id AND reply.created=m.created AND reply.addition IS NULL
    ORDER BY q.seq`).iterate()) {
    const { reviewId, taskId, versionId, fileId, number, owner, actor, createdAt, receiptId, messageId, replyId,
      request_key, request_digest, helper } = row
    const taskIdStr = String(taskId)
    const curEpoch = Number(row.currentEpoch)
    assert.ok(Number.isInteger(curEpoch) && curEpoch >= 0, 'invalid current assistant epoch')
    const added = Boolean(before && rows.length >= before.counts.reviews!)
    if (curEpoch === 0) {
      assert.equal(helper, row.currentHelper, 'review helper disagrees with unswitched task assistant')
    }
    assert.ok(!used.has(String(messageId)))
    used.add(String(messageId))
    assert.ok(row.prompt === '请复核 V' + number + '。' &&
      row.response === 'V' + number + ' 复核记录可查看，原稿未改动。')
    assert.ok(helper === 'writer' || helper === 'reader' || helper === 'none')
    const body = String(row.body), focus = String(row.focus), question = String(row.question)
    const scope = JSON.parse(String(row.scope)), ids: string[] = JSON.parse(String(row.materials))
    assert.ok(focus.trim() && question.trim() && Array.isArray(ids) && ids.length <= 8 && new Set(ids).size === ids.length)
    if (scope.kind === 'selection') {
      assert.deepEqual(Object.keys(scope).sort(), ['end', 'excerpt', 'kind', 'start'])
      const { start, end, excerpt } = scope
      const isHigh = (c: number) => c >= 0xd800 && c <= 0xdbff
      const isLow = (c: number) => c >= 0xdc00 && c <= 0xdfff
      assert.ok(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end <= body.length &&
        !(start > 0 && isHigh(body.charCodeAt(start - 1)) && isLow(body.charCodeAt(start))) &&
        !(end < body.length && isHigh(body.charCodeAt(end - 1)) && isLow(body.charCodeAt(end))) &&
        body.slice(start, end) === excerpt && excerpt.trim() === focus)
    } else {
      assert.deepEqual(Object.keys(scope).sort(), ['bodyDigest', 'kind'])
      assert.ok(scope.kind === 'whole' && scope.bodyDigest === sha(body) && body.includes(focus))
    }
    const digest = fingerprint('review', taskId, versionId, fileId, scope, focus, question, ids)
    assert.ok(request_digest === digest)
    const auth = JSON.parse(String(row.authority))
    let delegatedEpoch: number | null = null
    if (actor === owner) {
      assert.ok(row.grant_id === null && row.authority === '{"sourceGrantIds":[]}')
    } else {
      assert.ok(actor === helper && row.grant_id === auth.grantId && auth.sourceGrantIds.length === ids.length)
      const epoch = grant.get(auth.grantId, owner!, actor!, taskId!, 'review', digest, request_key!, createdAt!)?.epoch
      assert.ok(typeof epoch === 'number' && Number.isInteger(epoch) && epoch >= 0 && epoch <= curEpoch,
        'review grant epoch out of range')
      delegatedEpoch = epoch
      if (epoch === curEpoch) {
        assert.equal(helper, row.currentHelper, 'delegated review at current epoch disagrees with current assistant')
      }
      if (added) {
        const minEpoch = baselineEpochByTask?.get(taskIdStr) ?? 0
        assert.ok(epoch >= minEpoch && epoch <= curEpoch, 'added delegated review epoch outside baseline window')
        if (before?.taskEpochs?.[taskIdStr] === epoch && typeof before.taskHelpers?.[taskIdStr] === 'string') {
          assert.equal(helper, before.taskHelpers[taskIdStr], 'added delegated review at baseline epoch disagrees with baseline assistant')
        }
        for (const id of [auth.grantId, auth.draftGrantId, ...auth.sourceGrantIds]) assert.ok(!denied.has(sha(id)))
      }
      assert.equal(grant.get(auth.draftGrantId, owner!, actor!, taskId!, 'review_draft',
        fingerprint('review_draft', taskId, versionId, fileId), null, createdAt!)?.epoch, epoch)
      for (const [i, id] of ids.entries()) assert.equal(grant.get(auth.sourceGrantIds[i], owner!, actor!, taskId!,
        'review_source', fingerprint('review_source', taskId, id), null, createdAt!)?.epoch, epoch)
    }
    const reviewReceiptRowid = Number(row.reviewReceiptRowid)
    const materials = ids.map(id => {
      const note = source.get(id, taskId!, owner!, createdAt!)
      assert.ok(note, 'review references invalid or unauthorized note material')
      let assignedAtReview = String(taskId)
      for (const mv of movesByMessage?.get(id) ?? []) {
        if (mv.rowid < reviewReceiptRowid) assignedAtReview = mv.toTask
      }
      assert.equal(assignedAtReview, String(taskId), 'review material was moved out before review commit')
      return note
    })
    const notes = materials.map(note => String(note.text))
    const outcome = String(row.outcome)
    const answer = String(row.answer)
    // Pure deterministic fact invariants (no self-built semantic oracle or keyword fallback):
    // validate outcome enum, non-empty answer, and zero-evidence cardinality (F52-A2/A3);
    // persisted outcome/answer integrity against client responses is enforced by success.jsonl.
    assert.ok(VALID_REVIEW_OUTCOMES.has(outcome), 'invalid review outcome')
    assert.ok(answer.trim().length > 0, 'empty review answer')
    if (ids.length === 0) {
      assert.equal(outcome, 'unverified', 'zero authorized materials cannot yield evidence-backed outcome')
    }
    for (const note of materials) {
      assert.equal(note.request_digest, fingerprint(taskId, note.text), 'source disagrees with note receipt')
    }
    const baseRow = {
      reviewId, taskId, versionId, fileId, number, owner, actor, helper, createdAt, receiptId, messageId, replyId,
      kind: scope.kind, start: scope.kind === 'selection' ? scope.start : null,
      end: scope.kind === 'selection' ? scope.end : null, outcome, materialIds: ids,
      sourceHashes: notes.map(sha), inputHash: digest, keyHash: sha(String(request_key)), answerHash: sha(answer),
      authorityHash: sha(String(row.authority)),
    }
    if (agentNet) {
      const rcId = String(receiptId)
      const isHistorical = agentNet.historyReceiptIds.has(rcId)
      const call = agentNet.callsByReceipt.get(rcId)
      if (isHistorical) {
        assert.equal(call, undefined, 'historical review receipt must not bind agent_calls')
        if (added && delegatedEpoch === null && before?.taskEpochs?.[taskIdStr] === curEpoch) {
          assert.equal(helper, row.currentHelper, 'added historical review disagrees with unchanged task assistant')
        }
        rows.push(baseRow)
      } else {
        assert.ok(call && call.operation === 'review' && call.state === 'completed',
          'new schema-9 review missing completed agent_calls')
        assert.equal(call.owner, String(owner), 'review agent_calls owner mismatch')
        assert.equal(call.actor, String(actor), 'review agent_calls actor mismatch')
        assert.equal(call.request_key, String(request_key), 'review agent_calls request_key mismatch')
        assert.equal(call.grant_id, row.grant_id, 'review agent_calls grant_id mismatch')
        assert.equal(call.request_digest, digest, 'review agent_calls request_digest mismatch')
        assert.equal(call.authority_digest, sha(String(row.authority)), 'review agent_calls authority_digest mismatch')
        assert.ok(call.created <= Number(createdAt), 'review agent_calls created after commit')
        assert.ok(Number.isInteger(call.epoch) && call.epoch >= 0 && call.epoch <= curEpoch,
          'review agent_calls epoch out of range')
        if (delegatedEpoch !== null) {
          assert.equal(call.epoch, delegatedEpoch, 'delegated review agent_calls epoch disagrees with grant epoch')
        }
        if (call.epoch === curEpoch) {
          assert.equal(helper, row.currentHelper, 'review at current epoch disagrees with current assistant')
        }
        if (added) {
          const minEpoch = baselineEpochByTask?.get(taskIdStr) ?? 0
          assert.ok(call.epoch >= minEpoch && call.epoch <= curEpoch, 'added review agent_calls epoch outside baseline window')
          if (before?.taskEpochs?.[taskIdStr] === call.epoch && typeof before.taskHelpers?.[taskIdStr] === 'string') {
            assert.equal(helper, before.taskHelpers[taskIdStr], 'added review at baseline epoch disagrees with baseline assistant')
          }
        }
        if (row.grant_id !== null) {
          assert.equal(agentNet.agentGrants.get(String(row.grant_id)), 'review',
            'new delegated review missing agent_grants entry')
        }
        const citations = parseValidCitations(call.citations, ids.length, outcome)
        const excerpt = scope.kind === 'selection' ? String(scope.excerpt) : body
        const contextDigest = sha(JSON.stringify({ operation: 'review', excerpt, focus, question, materials: notes }))
        const outputDigest = sha(JSON.stringify({ outcome, answer, citations }))
        assert.equal(call.context_digest, contextDigest, 'review agent_calls context_digest mismatch')
        assert.equal(call.output_digest, outputDigest, 'review agent_calls output_digest mismatch')
        rows.push({ ...baseRow, citations, contextDigest, outputDigest })
      }
    } else {
      if (added && delegatedEpoch === null) {
        if (before?.taskEpochs?.[taskIdStr] === curEpoch) {
          assert.equal(helper, row.currentHelper, 'added review helper disagrees with unchanged task assistant')
        } else if (before && !before.taskEpochs && curEpoch === 0) {
          assert.equal(helper, row.currentHelper, 'added review helper disagrees with task assistant')
        }
      }
      rows.push(baseRow)
    }
  }
  return rows
}

type PreviewLifecycleState = 'pending' | 'generating' | 'unknown' | 'unchanged' | 'failed' | 'cancelled' | 'superseded'

type CancelKind = 'pre_preview' | 'post_preview' | 'consent_revoked' | 'legacy'
// Real Unix-ms deadlines cannot exceed JS Date upper bound (8.64e15) + 5 min preview window.
// Values above MAX_TIMESTAMP_EXPIRES are reserved strictly for named terminal markers;
// any unrecognized value in the sentinel band MUST fail audit_conflict instead of falling back to 'legacy'.
// 9007199254740989 (MAX_SAFE_INTEGER - 2) = rewrite invalidated by consent revoke/disable/disconnect (P1);
// 9007199254740990 (MAX_SAFE_INTEGER - 1) = cancelled before preview accepted;
// 9007199254740991 (MAX_SAFE_INTEGER)     = cancelled after preview accepted (or historical MAX, ambiguous closed);
// 0 and Unix-ms timestamps <= MAX_TIMESTAMP_EXPIRES are recorded as ambiguous 'legacy'.
const MAX_TIMESTAMP_EXPIRES = 8_640_000_000_300_000
const CANCEL_CONSENT_REVOKED_EXPIRES = 9007199254740989
const CANCEL_PRE_PREVIEW_EXPIRES = 9007199254740990
const CANCEL_POST_PREVIEW_EXPIRES = 9007199254740991

function decodeCancelKind(expires: number): CancelKind {
  assert.ok(Number.isSafeInteger(expires) && expires >= 0, 'invalid cancelled preview expiry')
  if (expires === CANCEL_PRE_PREVIEW_EXPIRES) return 'pre_preview'
  if (expires === CANCEL_POST_PREVIEW_EXPIRES) return 'post_preview'
  if (expires === CANCEL_CONSENT_REVOKED_EXPIRES) return 'consent_revoked'
  if (expires <= MAX_TIMESTAMP_EXPIRES) return 'legacy'
  assert.fail('unrecognized cancelled preview sentinel expiry')
}

type SessionKind = 'identity' | 'session' | 'revoked' | 'absent'

type SessionRecord = {
  digestHash: string
  actor: string
  expires: number
}

type SessionLookup = {
  identitiesByActor: Map<string, string>
  sessionsByDigest: Map<string, { actor: string, expires: number }>
  records: SessionRecord[]
}

type PreviewRecord = {
  idHash: string
  actor: string
  keyHash: string
  taskId: string
  grantIdHash: string | null
  inputHash: string
  epoch: number
  mode: 'replace' | 'rewrite'
  state: PreviewLifecycleState
  cancelKind?: CancelKind
  binding: string
  sessionBinding?: string
  sessionBaseBinding?: string
  sessionSegments?: 1 | 3
  sessionBaseHash?: string
  sessionKind?: SessionKind
  sessionExpires?: number | null
  valueHash: string | null
}

type PreviewSummary = {
  pending: number
  generating: number
  unknown: number
  unchanged: number
  failed: number
  cancelled: number
  superseded: number
  hash: string
}

type EditGrantRecord = {
  taskId: string
  grantIdHash: string | null
  grantEpoch: number | null
  callIdHash?: string | null
  replyAuthor?: string
  engine?: string
  valueHash?: string
}

type RecoveryRecord = {
  callIdHash: string
  actor: string
  keyHash: string
  taskId: string
  grantIdHash: string | null
  inputHash: string
  epoch: number
  sourceSchema: 6 | 7
  binding: string
  jobBinding: string
}

type RecoverySummary = {
  present: boolean
  count: number
  records: RecoveryRecord[]
  hash: string
}

type AgentCallState = 'processing' | 'unknown' | 'failed' | 'cancelled' | 'ready' | 'completed'
type AgentOperation = 'organize' | 'continue' | 'shorten' | 'ask' | 'review' | 'rewrite' | 'choose'
type AgentApprovalDecision = 'pending' | 'approved' | 'denied'

type AgentApprovalRaw = {
  preview_id: string
  call_id: string
  base: string
  expected: string
  instruction: string
  start: number | null
  end: number | null
  expires: number
  candidate_digest: string
  decision: AgentApprovalDecision
  decided: number | null
}

type AgentApprovalRecord = {
  previewIdHash: string
  callIdHash: string
  decision: AgentApprovalDecision
  decided: number | null
  candidateDigest: string
  binding: string
}

type AgentConsentRecord = {
  owner: string
  agentIdHash: string | null
  generation: number
}

type AgentGrantRecord = {
  grantIdHash: string
  operation: 'review' | 'rewrite'
}

type AgentCallRaw = {
  rowid: number
  call_id: string
  owner: string
  actor: string
  request_key: string
  operation: AgentOperation
  grant_id: string | null
  request_digest: string
  authority_digest: string
  session_digest: string
  epoch: number
  agent_id: string
  generation: number
  created: number
  context_digest: string
  output_digest: string | null
  citations: string | null
  receipt: string | null
  state: AgentCallState
  preview_id: string | null
  expires: number | null
  proposal: string | null
}

type AgentCallRecord = {
  callIdHash: string
  actor: string
  keyHash: string
  operation: AgentOperation
  grantIdHash: string | null
  state: AgentCallState
  created?: number
  requestDigest?: string
  contextDigest: string
  outputDigest: string | null
  previewIdHash?: string | null
  expires?: number | null
  supersedeScopeHash?: string | null
  sessionBaseHash?: string
  sessionKind?: SessionKind
  sessionExpires?: number | null
  binding: string
}

type AgentCallSummary = {
  processing: number
  unknown: number
  failed: number
  cancelled: number
  ready: number
  completed: number
  hash: string
}

type AgentNetworkSummary = {
  history: { receiptCount: number, jobCount: number, hash: string }
  consentCount: number
  consents?: AgentConsentRecord[]
  grantCount: number
  agentGrants?: AgentGrantRecord[]
  calls: AgentCallSummary
  callRecords: AgentCallRecord[]
  approvals?: { present: boolean, count: number, hash: string, records: AgentApprovalRecord[] }
}

type AgentNetworkInternal = {
  historyReceiptIds: Set<string>
  historyJobIds: Set<string>
  consentByOwner: Map<string, { agentId: string | null, generation: number }>
  agentGrants: Map<string, 'review' | 'rewrite'>
  callsById: Map<string, AgentCallRaw>
  callsByReceipt: Map<string, AgentCallRaw>
  callsByActorKey: Map<string, AgentCallRaw>
  approvalsPresent: boolean
  approvalsByPreviewId: Map<string, AgentApprovalRaw>
  approvalsByCallId: Map<string, AgentApprovalRaw[]>
  summary: AgentNetworkSummary
}

type MoveRecord = {
  receiptId: string
  messageId: string
  fromTaskId: string
  targetTaskId: string
}

type Baseline = {
  schemaVersion?: number
  jobs: ReturnType<typeof jobLedger>
  counts: Record<string, number>
  hashes: Record<string, string>
  grants: { idHash: string, revoked: unknown, taskId?: unknown, epoch?: unknown }[]
  previews?: Partial<PreviewSummary>
  previewRecords?: PreviewRecord[]
  sessionRecords?: SessionRecord[]
  recovery?: RecoverySummary
  agentNetwork?: AgentNetworkSummary
  editGrants?: EditGrantRecord[]
  taskEpochs?: Record<string, number>
  taskHelpers?: Record<string, string>
  assistantTasks?: string[]
  moves?: MoveRecord[]
  finals?: Record<string, unknown>[]
}

function readSessionState(db: DatabaseSync): SessionLookup {
  const identitiesByActor = new Map<string, string>()
  for (const row of db.prepare('SELECT actor, digest FROM identities ORDER BY actor').iterate()) {
    identitiesByActor.set(String(row.actor), String(row.digest))
  }
  const sessionsByDigest = new Map<string, { actor: string, expires: number }>()
  const records: SessionRecord[] = []
  for (const row of db.prepare('SELECT digest, actor, expires FROM sessions ORDER BY digest').iterate()) {
    const dig = String(row.digest)
    const actor = String(row.actor)
    const expires = Number(row.expires)
    assert.ok(dig.length > 0, 'empty sessions digest')
    assert.ok(Number.isInteger(expires) && expires >= 0, 'invalid sessions expires')
    sessionsByDigest.set(dig, { actor, expires })
    records.push({ digestHash: sha(dig), actor, expires })
  }
  records.sort((a, b) => (a.digestHash < b.digestHash ? -1 : a.digestHash > b.digestHash ? 1 : 0))
  return { identitiesByActor, sessionsByDigest, records }
}

function classifyBoundSession(
  lookup: SessionLookup,
  actor: string,
  rawSessionDigest: string,
): { sessionBaseHash: string, sessionKind: SessionKind, sessionExpires: number | null } {
  const base = rawSessionDigest.split(':')[0]!
  const sessionBaseHash = sha(base)
  if (lookup.identitiesByActor.get(actor) === base) {
    return { sessionBaseHash, sessionKind: 'identity', sessionExpires: null }
  }
  const sess = lookup.sessionsByDigest.get(base)
  if (sess) {
    assert.equal(sess.actor, actor, 'bound session digest belongs to a different actor')
    return { sessionBaseHash, sessionKind: sess.expires > 0 ? 'session' : 'revoked', sessionExpires: sess.expires }
  }
  return { sessionBaseHash, sessionKind: 'absent', sessionExpires: null }
}

function verifyMessageMoves(
  db: DatabaseSync,
  taskOwners: Map<string, string>,
  taskEpochs: Record<string, number>,
  before?: Baseline,
  baselineReceiptCutoffRowid?: number,
  baselineProgressCutoffRowid?: number,
): {
  movesByMessage: Map<string, { rowid: number, fromTask: string, toTask: string }[]>
  moves: MoveRecord[]
  baselineAssignedByMsg: Map<string, string>
} {
  const denied = new Set(before?.grants.filter(g => g.revoked).map(g => g.idHash))
  const msgMeta = new Map<string, { task: string, assigned: string, owner: string, kind: string }>()
  for (const row of db.prepare('SELECT id, task, assigned, owner, kind FROM messages ORDER BY rowid').iterate()) {
    const id = String(row.id)
    const task = String(row.task)
    const assigned = String(row.assigned)
    const owner = String(row.owner)
    const kind = String(row.kind)
    assert.equal(taskOwners.get(task), owner, 'message origin owner mismatch')
    assert.equal(taskOwners.get(assigned), owner, 'message assigned owner mismatch')
    msgMeta.set(id, { task, assigned, owner, kind })
  }
  const versionTask = new Map<string, string>()
  const versionCreatedNeed = new Map<string, number>()
  for (const row of db.prepare('SELECT v.id, v.task, m.created FROM versions v JOIN messages m ON m.id=v.message').iterate()) {
    const vid = String(row.id), tid = String(row.task), created = Number(row.created)
    versionTask.set(vid, tid)
    const key = tid + '\0' + vid + '\0' + created
    versionCreatedNeed.set(key, (versionCreatedNeed.get(key) ?? 0) + 1)
  }
  const progressRows = db.prepare('SELECT rowid, seq, owner, task, updated, version FROM progress ORDER BY seq').all().map(r => ({
    rowid: Number(r.rowid),
    seq: Number(r.seq),
    owner: String(r.owner),
    task: String(r.task),
    updated: Number(r.updated),
    version: String(r.version),
  }))
  // Reserve each version's own creation progress row so move-receipt progress matching
  // can never be satisfied by coincidental same-timestamp submit/revise progress rows.
  const reservedProgress = new Set<number>()
  for (let i = 0; i < progressRows.length; i++) {
    const p = progressRows[i]!
    const key = p.task + '\0' + p.version + '\0' + p.updated
    const need = versionCreatedNeed.get(key) ?? 0
    if (need > 0) {
      reservedProgress.add(i)
      versionCreatedNeed.set(key, need - 1)
    }
  }
  let progressCursor = 0
  const expectedAssigned = new Map<string, string>()
  const movesByMessage = new Map<string, { rowid: number, fromTask: string, toTask: string }[]>()
  const moves: MoveRecord[] = []
  const baselineAssignedByMsg = new Map<string, string>()
  const moveGrantQuery = db.prepare(`SELECT p.epoch, p.state FROM grants g LEFT JOIN approvals p ON p.grant_id=g.id
    WHERE g.id=? AND g.owner=? AND g.helper=? AND g.permission='move' AND g.task=? AND g.request_key=? AND g.source_digest=?`)
  for (const mv of db.prepare(`SELECT rowid, id, actor, request_key, grant_id, task, message, version, request_digest
      FROM receipts WHERE operation='move' ORDER BY rowid`).iterate()) {
    const mvRowid = Number(mv.rowid)
    const msgId = String(mv.message)
    const meta = msgMeta.get(msgId)
    assert.ok(meta, 'move receipt references unknown message')
    assert.ok(meta.kind !== 'review' && meta.kind !== 'review_reply', 'review message cannot be moved')
    assert.equal(mv.version, null, 'move receipt must not carry version')
    const fromTask = expectedAssigned.get(msgId) ?? meta.task
    const toTask = String(mv.task)
    assert.notEqual(toTask, fromTask, 'move receipt target equals current assignment')
    assert.equal(taskOwners.get(toTask), meta.owner, 'move receipt target owner mismatch')
    assert.equal(String(mv.request_digest), fingerprint(fromTask, msgId, toTask), 'move receipt digest mismatch')
    const isPostBaseline = before !== undefined && baselineReceiptCutoffRowid !== undefined && mvRowid > baselineReceiptCutoffRowid
    if (mv.grant_id === null) {
      assert.equal(String(mv.actor), meta.owner, 'move receipt actor not task owner')
    } else {
      const grantId = String(mv.grant_id)
      const gRow = moveGrantQuery.get(
        grantId, meta.owner, String(mv.actor), fromTask, String(mv.request_key), String(mv.request_digest),
      )
      assert.ok(gRow, 'move receipt grant authorization invalid')
      if (gRow.state !== null) {
        assert.equal(gRow.state, 'approved', 'move receipt grant not approved')
        const ep = Number(gRow.epoch)
        assert.ok(Number.isInteger(ep) && ep >= 0 && ep <= (taskEpochs[fromTask] ?? 0), 'move receipt grant epoch out of range')
      }
      if (isPostBaseline) {
        assert.ok(!denied.has(sha(grantId)), 'added move receipt used baseline-revoked grant')
      }
    }
    // Every committed message.move writes two consecutive progress rows (fromTask then toTask)
    // with the same owner, identical updated timestamp, and valid task versions. Match them in
    // chronological order and enforce the verified baselineProgressCutoffRowid boundary.
    let matchedProgress = false
    for (let k = progressCursor; k + 1 < progressRows.length; k++) {
      if (reservedProgress.has(k) || reservedProgress.has(k + 1)) continue
      const p1 = progressRows[k]!
      const p2 = progressRows[k + 1]!
      if (
        p1.owner === meta.owner && p2.owner === meta.owner &&
        p1.task === fromTask && p2.task === toTask &&
        p1.updated === p2.updated &&
        versionTask.get(p1.version) === fromTask &&
        versionTask.get(p2.version) === toTask
      ) {
        if (before !== undefined && baselineProgressCutoffRowid !== undefined) {
          if (isPostBaseline) {
            if (p1.rowid <= baselineProgressCutoffRowid || p2.rowid <= baselineProgressCutoffRowid) continue
          } else {
            if (p1.rowid > baselineProgressCutoffRowid || p2.rowid > baselineProgressCutoffRowid) break
          }
        }
        progressCursor = k + 2
        matchedProgress = true
        break
      }
    }
    assert.ok(matchedProgress, 'move receipt missing matching consecutive progress pair')
    if (isPostBaseline && !baselineAssignedByMsg.has(msgId)) {
      baselineAssignedByMsg.set(msgId, fromTask)
    }
    expectedAssigned.set(msgId, toTask)
    const list = movesByMessage.get(msgId)
    const entry = { rowid: mvRowid, fromTask, toTask }
    if (list) list.push(entry)
    else movesByMessage.set(msgId, [entry])
    moves.push({ receiptId: String(mv.id), messageId: msgId, fromTaskId: fromTask, targetTaskId: toTask })
  }
  for (const [id, meta] of msgMeta) {
    const expected = expectedAssigned.get(id) ?? meta.task
    assert.equal(meta.assigned, expected, 'message assigned disagrees with move receipt chain')
  }
  return { movesByMessage, moves, baselineAssignedByMsg }
}

type ImmutableDeliveryFacts = {
  callId: string
  job: {
    actor: string
    requestKey: string
    task: string
    grantId: string | null
    requestDigest: string
    epoch: number
    created: number
    engine: string
  }
  revision: {
    version: string
    expected: string
    start: number
    end: number
    excerpt: string
    reply: string
    engine: string
  }
  version: { id: string, task: string, base: string, number: number, message: string, bodyHash: string }
  base: { id: string, task: string, base: string | null, number: number, message: string, bodyHash: string }
  prev: { id: string, task: string, base: string | null, number: number, message: string, bodyHash: string }
  fileVer: { fileId: string, filename: string, noteId: string, note: string }
  fileBase: { fileId: string, filename: string, noteId: string, note: string }
  receipt: {
    id: string
    actor: string
    requestKey: string
    grantId: string | null
    task: string
    message: string
    version: string
    requestDigest: string
  }
  reqMsg: { id: string, task: string, owner: string, author: string, created: number, kind: string, text: string, addition: string | null }
  repMsg: { id: string, task: string, owner: string, author: string, created: number, kind: string, text: string, addition: string | null }
  grant: null | {
    id: string
    owner: string
    helper: string
    permission: string
    task: string
    expires: number
    requestKey: string | null
    sourceDigest: string | null
    epoch: number
    state: string
  }
}

function readImmutableDeliveryChain(db: DatabaseSync, callId: string): { facts: ImmutableDeliveryFacts, selfValid: boolean } | null {
  const j = db.prepare(`SELECT call_id, actor, request_key, task, grant_id, request_digest, epoch, created, engine, state, replacement
    FROM revision_jobs WHERE call_id=?`).get(callId)
  const e = db.prepare(`SELECT version, expected, start, end, excerpt, reply, engine, call_id
    FROM revisions WHERE call_id=?`).get(callId)
  if (!j || !e) return null
  const v = db.prepare('SELECT id, task, base, number, message, CAST(body AS BLOB) bytes, body FROM versions WHERE id=?').get(String(e.version))
  const b = v && v.base !== null ? db.prepare('SELECT id, task, base, number, message, CAST(body AS BLOB) bytes, body FROM versions WHERE id=?').get(String(v.base)) : undefined
  const prev = db.prepare('SELECT id, task, base, number, message, CAST(body AS BLOB) bytes FROM versions WHERE id=?').get(String(e.expected))
  const fVer = db.prepare('SELECT file_id, filename, note_id, note FROM files WHERE version=?').get(String(e.version))
  const fBase = b ? db.prepare('SELECT file_id, filename, note_id, note FROM files WHERE version=?').get(String(b.id)) : undefined
  const rc = db.prepare("SELECT id, actor, request_key, grant_id, task, message, version, request_digest FROM receipts WHERE version=? AND operation='revise'").get(String(e.version))
  const reqMsg = v ? db.prepare('SELECT id, task, owner, author, created, kind, text, addition FROM messages WHERE id=?').get(String(v.message)) : undefined
  const repMsg = db.prepare('SELECT id, task, owner, author, created, kind, text, addition FROM messages WHERE id=?').get(String(e.reply))
  if (!v || !b || !prev || !fVer || !fBase || !rc || !reqMsg || !repMsg) return null
  if (!(v.bytes instanceof Uint8Array) || !(b.bytes instanceof Uint8Array) || !(prev.bytes instanceof Uint8Array)) return null
  const prog = db.prepare('SELECT 1 FROM progress WHERE owner=? AND task=? AND version=? AND updated=? LIMIT 1')
    .get(String(reqMsg.owner), String(j.task), String(e.version), Number(reqMsg.created))
  let grant: ImmutableDeliveryFacts['grant'] = null
  if (j.grant_id !== null) {
    const g = db.prepare(`SELECT g.id, g.owner, g.helper, g.permission, g.task, g.expires, g.request_key, g.source_digest,
      p.epoch, p.state FROM grants g JOIN approvals p ON p.grant_id=g.id WHERE g.id=?`).get(String(j.grant_id))
    if (!g) return null
    grant = {
      id: String(g.id),
      owner: String(g.owner),
      helper: String(g.helper),
      permission: String(g.permission),
      task: String(g.task),
      expires: Number(g.expires),
      requestKey: g.request_key === null ? null : String(g.request_key),
      sourceDigest: g.source_digest === null ? null : String(g.source_digest),
      epoch: Number(g.epoch),
      state: String(g.state),
    }
  }
  const start = Number(e.start), end = Number(e.end)
  const original = String(b.body), body = String(v.body), excerpt = String(e.excerpt)
  const expectedDigest = fingerprint(
    String(j.task), String(b.id), String(e.expected), String(fBase.file_id),
    String(fBase.filename), start, end, excerpt, String(reqMsg.text),
  )
  const replacementSlice = isValidUtf16Range(original, start, end) && body.length > original.length - (end - start)
    ? body.slice(start, body.length - (original.length - end))
    : ''
  const selfValid =
    j.state === 'completed' &&
    j.replacement === null &&
    (e.engine === 'builtin' || e.engine === 'model') &&
    j.engine === e.engine &&
    String(v.task) === String(j.task) &&
    String(b.task) === String(j.task) &&
    String(prev.task) === String(j.task) &&
    Number(prev.number) === Number(v.number) - 1 &&
    String(fVer.filename) === String(fBase.filename) &&
    String(fVer.note) === String(fBase.note) &&
    String(rc.actor) === String(j.actor) &&
    String(rc.request_key) === String(j.request_key) &&
    rc.grant_id === j.grant_id &&
    String(rc.task) === String(j.task) &&
    String(rc.message) === String(v.message) &&
    String(rc.request_digest) === String(j.request_digest) &&
    String(j.request_digest) === expectedDigest &&
    String(reqMsg.task) === String(j.task) &&
    String(reqMsg.kind) === 'revise' &&
    String(reqMsg.author) === String(j.actor) &&
    reqMsg.addition === null &&
    String(repMsg.task) === String(j.task) &&
    String(repMsg.owner) === String(reqMsg.owner) &&
    String(repMsg.kind) === 'reply' &&
    Number(repMsg.created) === Number(reqMsg.created) &&
    repMsg.addition === null &&
    String(repMsg.text) === '已修改选中处，另存为 V' + v.number + '。' &&
    (repMsg.author === 'writer' || repMsg.author === 'reader' || repMsg.author === 'none') &&
    (j.grant_id === null || String(repMsg.author) === String(j.actor)) &&
    Number(j.created) <= Number(reqMsg.created) &&
    isValidUtf16Range(original, start, end) &&
    original.slice(start, end) === excerpt &&
    body !== original &&
    replacementSlice.trim().length > 0 &&
    body.startsWith(original.slice(0, start)) &&
    body.endsWith(original.slice(end)) &&
    prog !== undefined &&
    (j.grant_id === null
      ? String(j.actor) === String(reqMsg.owner)
      : grant !== null &&
        grant.owner === String(reqMsg.owner) &&
        grant.helper === String(j.actor) &&
        grant.task === String(j.task) &&
        grant.requestKey === String(j.request_key) &&
        grant.sourceDigest === String(j.request_digest) &&
        (grant.permission === 'revise' || grant.permission === 'request') &&
        grant.state === 'approved' &&
        grant.epoch === Number(j.epoch) &&
        grant.expires > Number(reqMsg.created))

  return {
    selfValid,
    facts: {
      callId,
      job: {
        actor: String(j.actor),
        requestKey: String(j.request_key),
        task: String(j.task),
        grantId: j.grant_id === null ? null : String(j.grant_id),
        requestDigest: String(j.request_digest),
        epoch: Number(j.epoch),
        created: Number(j.created),
        engine: String(j.engine),
      },
      revision: {
        version: String(e.version),
        expected: String(e.expected),
        start,
        end,
        excerpt,
        reply: String(e.reply),
        engine: String(e.engine),
      },
      version: { id: String(v.id), task: String(v.task), base: String(v.base), number: Number(v.number), message: String(v.message), bodyHash: sha(v.bytes) },
      base: { id: String(b.id), task: String(b.task), base: b.base === null ? null : String(b.base), number: Number(b.number), message: String(b.message), bodyHash: sha(b.bytes) },
      prev: { id: String(prev.id), task: String(prev.task), base: prev.base === null ? null : String(prev.base), number: Number(prev.number), message: String(prev.message), bodyHash: sha(prev.bytes) },
      fileVer: { fileId: String(fVer.file_id), filename: String(fVer.filename), noteId: String(fVer.note_id), note: String(fVer.note) },
      fileBase: { fileId: String(fBase.file_id), filename: String(fBase.filename), noteId: String(fBase.note_id), note: String(fBase.note) },
      receipt: {
        id: String(rc.id),
        actor: String(rc.actor),
        requestKey: String(rc.request_key),
        grantId: rc.grant_id === null ? null : String(rc.grant_id),
        task: String(rc.task),
        message: String(rc.message),
        version: String(rc.version),
        requestDigest: String(rc.request_digest),
      },
      reqMsg: {
        id: String(reqMsg.id),
        task: String(reqMsg.task),
        owner: String(reqMsg.owner),
        author: String(reqMsg.author),
        created: Number(reqMsg.created),
        kind: String(reqMsg.kind),
        text: String(reqMsg.text),
        addition: reqMsg.addition === null ? null : String(reqMsg.addition),
      },
      repMsg: {
        id: String(repMsg.id),
        task: String(repMsg.task),
        owner: String(repMsg.owner),
        author: String(repMsg.author),
        created: Number(repMsg.created),
        kind: String(repMsg.kind),
        text: String(repMsg.text),
        addition: repMsg.addition === null ? null : String(repMsg.addition),
      },
      grant,
    },
  }
}

const LEGACY_SCHEMA4_TABLES = [
  'approvals', 'assistants', 'files', 'grants', 'identities', 'messages',
  'progress', 'receipts', 'revision_jobs', 'revisions', 'sessions', 'site', 'tasks', 'versions',
] as const
const LEGACY_SCHEMA5_TABLES = [
  'approvals', 'assistants', 'draft_actions', 'files', 'grants', 'identities', 'messages',
  'progress', 'receipts', 'revision_jobs', 'revisions', 'sessions', 'site', 'tasks', 'versions',
] as const
const LEGACY_SCHEMA7_TABLES = [...LEGACY_SCHEMA5_TABLES, 'reviews'].sort()
const LEGACY_SCHEMA8_TABLES = [...LEGACY_SCHEMA7_TABLES, 'revision_previews'].sort()
const LEGACY_SCHEMA8_RECOVERY_TABLES = [...LEGACY_SCHEMA8_TABLES, 'revision_recovery'].sort()
const SCHEMA9_AGENT_TABLES = ['agent_calls', 'agent_consent', 'agent_grants', 'agent_history'] as const
const LEGACY_SCHEMA9_TABLES = [...LEGACY_SCHEMA8_TABLES, ...SCHEMA9_AGENT_TABLES].sort()
const LEGACY_SCHEMA9_RECOVERY_TABLES = [...LEGACY_SCHEMA8_RECOVERY_TABLES, ...SCHEMA9_AGENT_TABLES].sort()
const LEGACY_SCHEMA9_APPROVAL_TABLES = [...LEGACY_SCHEMA9_TABLES, 'agent_approvals'].sort()
const LEGACY_SCHEMA9_APPROVAL_RECOVERY_TABLES = [...LEGACY_SCHEMA9_RECOVERY_TABLES, 'agent_approvals'].sort()

type LegacyDeliveryRecord = {
  siteId: string
  receiptId: string
  actor: string
  taskId: string
  baseVersionId: string
  expectedLatestVersionId: string
  fileId: string
  start: number
  end: number
  number: number
  keyHash: string
  inputHash: string
  grantIdHash?: string
  versionId: string
  messageId: string
  replyId: string
  engine: 'direct' | 'builtin' | 'model'
  sourceBodyHash: string
  bodyHash: string
  filenameHash: string
  noteHash: string
}

const LEGACY_DELIVERY_REQUIRED_KEYS = [
  'siteId', 'receiptId', 'actor', 'taskId', 'baseVersionId', 'expectedLatestVersionId',
  'fileId', 'start', 'end', 'number', 'keyHash', 'inputHash',
  'versionId', 'messageId', 'replyId', 'engine', 'sourceBodyHash', 'bodyHash',
  'filenameHash', 'noteHash',
] as const
const LEGACY_DELIVERY_ALLOWED_KEYS = new Set<string>([...LEGACY_DELIVERY_REQUIRED_KEYS, 'grantIdHash'])

type EditAuditInternal = {
  receiptId: string
  actor: string
  owner: string
  taskId: string
  baseVersionId: string
  expectedLatestVersionId: string
  fileId: string
  start: number
  end: number
  number: number
  keyHash: string
  inputHash: string
  grantIdHash: string | null
  versionId: string
  messageId: string
  replyId: string
  engine: 'direct' | 'builtin' | 'model'
  callId: string | null
  sourceBodyHash: string
  bodyHash: string
  filenameHash: string
  noteHash: string
  hasAgentCall: boolean
}

// Parse and verify explicit offline --legacy-deliveries <sealed.jsonl> against audited DB.
// Strictly separate from --legacy-witness and success.jsonl, with zero auto-discovery.
// Enforces audit_conflict > witness_invalid > insufficient_evidence by throwing same-site
// contradictions immediately while returning deferred witness_invalid / unwitnessed details.
function inspectLegacyDeliveries(
  currentSiteId: string,
  editInternals: readonly EditAuditInternal[],
  legacyDeliveries: string | readonly Record<string, unknown>[] | undefined,
  invalidDeliveriesOption = false,
  journalCoveredReceipts: ReadonlySet<string>,
  beforeSealedPendingKeys: ReadonlySet<string>,
  nullExpectedCallIds: readonly string[],
): {
  witnessedLegacyDeliveries: string[]
  witnessInvalid?: AuditFailure
  unwitnessed: UnwitnessedLegacyDelivery[]
} {
  let witnessInvalid: AuditFailure | undefined
  if (invalidDeliveriesOption) {
    witnessInvalid = new AuditFailure('witness_invalid', 'invalid --legacy-deliveries argument')
  }
  const byReceipt = new Map<string, EditAuditInternal>()
  for (const e of editInternals) byReceipt.set(e.receiptId, e)

  const witnessed = new Set<string>()
  if (!witnessInvalid && legacyDeliveries !== undefined) {
    let rawRows: unknown[]
    try {
      if (typeof legacyDeliveries === 'string') {
        if (legacyDeliveries.trim().length === 0) throw Error('empty path')
        if (!statSync(legacyDeliveries).isFile()) throw Error('not a file')
        const lines = readFileSync(legacyDeliveries, 'utf8').split(/\r?\n/).filter(l => l.trim().length > 0)
        if (lines.length === 0) throw Error('empty deliveries file')
        rawRows = lines.map(line => JSON.parse(line) as unknown)
      } else {
        if (!Array.isArray(legacyDeliveries) || legacyDeliveries.length === 0) throw Error('empty deliveries array')
        rawRows = [...legacyDeliveries]
      }
    } catch {
      witnessInvalid = new AuditFailure('witness_invalid', 'cannot parse --legacy-deliveries JSONL')
      rawRows = []
    }

    const seenPairs = new Set<string>()
    const parsedRecords: LegacyDeliveryRecord[] = []
    for (const raw of rawRows) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        witnessInvalid ??= new AuditFailure('witness_invalid', 'legacy delivery row must be an object')
        continue
      }
      const obj = raw as Record<string, unknown>
      const keys = Object.keys(obj)
      if (keys.some(k => !LEGACY_DELIVERY_ALLOWED_KEYS.has(k))) {
        witnessInvalid ??= new AuditFailure('witness_invalid', 'legacy delivery row contains unexpected field')
        continue
      }
      if (LEGACY_DELIVERY_REQUIRED_KEYS.some(k => !(k in obj))) {
        witnessInvalid ??= new AuditFailure('witness_invalid', 'legacy delivery row missing required field')
        continue
      }
      const hasGrantKey = 'grantIdHash' in obj
      if (hasGrantKey && (typeof obj.grantIdHash !== 'string' || !SHA256_HEX_RE.test(obj.grantIdHash))) {
        witnessInvalid ??= new AuditFailure('witness_invalid', 'legacy delivery row invalid grantIdHash')
        continue
      }
      const isStr = (v: unknown) => typeof v === 'string' && v.length > 0
      const isHex = (v: unknown) => typeof v === 'string' && SHA256_HEX_RE.test(v)
      if (
        !isStr(obj.siteId) || !isStr(obj.receiptId) ||
        typeof obj.actor !== 'string' || !VALID_ACTORS.has(obj.actor) ||
        !isStr(obj.taskId) || !isStr(obj.baseVersionId) || !isStr(obj.expectedLatestVersionId) ||
        !isStr(obj.fileId) || !isStr(obj.versionId) || !isStr(obj.messageId) || !isStr(obj.replyId) ||
        typeof obj.start !== 'number' || !Number.isInteger(obj.start) || obj.start < 0 ||
        typeof obj.end !== 'number' || !Number.isInteger(obj.end) || obj.end <= obj.start ||
        typeof obj.number !== 'number' || !Number.isInteger(obj.number) || obj.number < 2 ||
        !isHex(obj.keyHash) || !isHex(obj.inputHash) ||
        typeof obj.engine !== 'string' || !VALID_ENGINES.has(obj.engine) ||
        !isHex(obj.sourceBodyHash) || !isHex(obj.bodyHash) ||
        !isHex(obj.filenameHash) || !isHex(obj.noteHash)
      ) {
        witnessInvalid ??= new AuditFailure('witness_invalid', 'legacy delivery row field format invalid')
        continue
      }
      const pairKey = String(obj.siteId) + '\0' + String(obj.receiptId)
      if (seenPairs.has(pairKey)) {
        witnessInvalid ??= new AuditFailure('witness_invalid', 'duplicate (siteId, receiptId) in --legacy-deliveries')
        continue
      }
      seenPairs.add(pairKey)
      if (String(obj.siteId) !== currentSiteId) {
        witnessInvalid ??= new AuditFailure('witness_invalid', 'legacy delivery record belongs to a different site')
        continue
      }
      parsedRecords.push({
        siteId: String(obj.siteId),
        receiptId: String(obj.receiptId),
        actor: String(obj.actor),
        taskId: String(obj.taskId),
        baseVersionId: String(obj.baseVersionId),
        expectedLatestVersionId: String(obj.expectedLatestVersionId),
        fileId: String(obj.fileId),
        start: Number(obj.start),
        end: Number(obj.end),
        number: Number(obj.number),
        keyHash: String(obj.keyHash),
        inputHash: String(obj.inputHash),
        ...(hasGrantKey ? { grantIdHash: String(obj.grantIdHash) } : {}),
        versionId: String(obj.versionId),
        messageId: String(obj.messageId),
        replyId: String(obj.replyId),
        engine: obj.engine as 'direct' | 'builtin' | 'model',
        sourceBodyHash: String(obj.sourceBodyHash),
        bodyHash: String(obj.bodyHash),
        filenameHash: String(obj.filenameHash),
        noteHash: String(obj.noteHash),
      })
    }

    // Same-site factual reconciliation runs BEFORE returning witnessInvalid so
    // any concrete DB contradiction always throws audit_conflict first.
    for (const rec of parsedRecords) {
      const actual = byReceipt.get(rec.receiptId)
      if (!actual) {
        throw new AuditFailure('audit_conflict', 'same-site legacy delivery record references missing revise receipt')
      }
      const isDelegated = actual.actor !== actual.owner
      if (isDelegated) {
        if (rec.grantIdHash === undefined || actual.grantIdHash === null || rec.grantIdHash !== actual.grantIdHash) {
          throw new AuditFailure('audit_conflict', 'legacy delivery delegated grantIdHash disagrees with database')
        }
      } else if (rec.grantIdHash !== undefined || actual.grantIdHash !== null) {
        throw new AuditFailure('audit_conflict', 'legacy delivery owner row carries unexpected grantIdHash')
      }
      if (
        rec.actor !== actual.actor ||
        rec.taskId !== actual.taskId ||
        rec.baseVersionId !== actual.baseVersionId ||
        rec.expectedLatestVersionId !== actual.expectedLatestVersionId ||
        rec.fileId !== actual.fileId ||
        rec.start !== actual.start ||
        rec.end !== actual.end ||
        rec.number !== actual.number ||
        rec.keyHash !== actual.keyHash ||
        rec.inputHash !== actual.inputHash ||
        rec.versionId !== actual.versionId ||
        rec.messageId !== actual.messageId ||
        rec.replyId !== actual.replyId ||
        rec.engine !== actual.engine ||
        rec.sourceBodyHash !== actual.sourceBodyHash ||
        rec.bodyHash !== actual.bodyHash ||
        rec.filenameHash !== actual.filenameHash ||
        rec.noteHash !== actual.noteHash
      ) {
        throw new AuditFailure('audit_conflict', 'legacy delivery record conflicts with database facts')
      }
      witnessed.add(rec.receiptId)
    }
  }

  const nullSet = new Set(nullExpectedCallIds)
  const unwitnessed: UnwitnessedLegacyDelivery[] = []
  for (const actual of editInternals) {
    if (actual.engine === 'direct') continue
    if (actual.hasAgentCall) continue
    if (witnessed.has(actual.receiptId)) continue
    if (actual.engine === 'model') {
      if (journalCoveredReceipts.has(actual.receiptId)) continue
      if (beforeSealedPendingKeys.has(actual.actor + '\0' + actual.keyHash)) continue
    }
    const missing = ['in_selection_replacement_bytes', 'pre_upgrade_delivery_record']
    if (actual.callId !== null && nullSet.has(actual.callId)) {
      missing.push('revision_jobs_expected_witness')
    }
    unwitnessed.push({
      receiptId: actual.receiptId,
      taskId: actual.taskId,
      versionId: actual.versionId,
      engine: actual.engine,
      missing,
      reason: actual.engine === 'builtin' ? 'historical_builtin_unwitnessed' : 'historical_model_unwitnessed',
    })
  }
  return {
    witnessedLegacyDeliveries: [...witnessed].sort(),
    witnessInvalid,
    unwitnessed,
  }
}

function sameStringList(actual: readonly string[], expected: readonly string[]) {
  return actual.length === expected.length && actual.every((item, idx) => item === expected[idx])
}

// Offline explicit read-only schema-4/5 witness verification (Lead ruling msg_a5483af77f13).
// Never auto-scans directories, never migrates/mutates the witness file, and enforces
// strict error precedence: audit_conflict > witness_invalid > insufficient_evidence.
function verifyLegacyWitness(
  currentDb: DatabaseSync,
  currentSiteId: string,
  nullExpectedCallIds: readonly string[],
  witnessPath: string | undefined,
  invalidWitnessOption = false,
): string[] {
  if (invalidWitnessOption) {
    throw new AuditFailure('witness_invalid', 'invalid --legacy-witness argument')
  }
  if (witnessPath === undefined) {
    if (nullExpectedCallIds.length > 0) {
      throw new AuditFailure('insufficient_evidence', 'delivered revision_jobs.expected is null without legacy witness')
    }
    return []
  }
  if (witnessPath.trim().length === 0) {
    throw new AuditFailure('witness_invalid', 'empty legacy witness path')
  }
  let wdb: DatabaseSync
  try {
    if (!statSync(witnessPath).isFile()) throw Error('not a regular file')
    wdb = new DatabaseSync(witnessPath, { readOnly: true, timeout: 5000 })
  } catch {
    throw new AuditFailure('witness_invalid', 'cannot open legacy witness read-only')
  }
  try {
    wdb.exec('BEGIN')
    const integrity = wdb.prepare('PRAGMA integrity_check').get()?.integrity_check
    if (integrity !== 'ok') throw new AuditFailure('witness_invalid', 'witness integrity_check failed')
    const fkErrors = wdb.prepare('PRAGMA foreign_key_check').all()
    if (fkErrors.length > 0) throw new AuditFailure('witness_invalid', 'witness foreign_key_check failed')
    const witnessTableNames = wdb.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(r => String(r.name))
    const witnessTables = new Set(witnessTableNames)
    for (const req of LEGACY_SCHEMA4_TABLES) {
      if (!witnessTables.has(req)) throw new AuditFailure('witness_invalid', 'witness missing required legacy table')
    }
    const siteRows = wdb.prepare('SELECT id FROM site').all()
    if (siteRows.length !== 1 || String(siteRows[0]!.id) !== currentSiteId) {
      throw new AuditFailure('witness_invalid', 'witness belongs to a different site')
    }
    const witnessSchema = Number(wdb.prepare('PRAGMA user_version').get()?.user_version)
    if (!Number.isInteger(witnessSchema) || witnessSchema < 4 || witnessSchema > 10) {
      throw new AuditFailure('witness_invalid', 'witness schema version unsupported')
    }
    const jobCols = wdb.prepare('PRAGMA table_info(revision_jobs)').all().map(r => String(r.name))
    const hasExpectedCol = jobCols.includes('expected')
    const schema4PhysicalOk =
      witnessSchema === 4 && !hasExpectedCol && jobCols.length === 11 && sameStringList(witnessTableNames, LEGACY_SCHEMA4_TABLES)
    const schema5PhysicalOk =
      witnessSchema === 5 && !hasExpectedCol && jobCols.length === 11 && sameStringList(witnessTableNames, LEGACY_SCHEMA5_TABLES)
    const isPreV6Schema = schema4PhysicalOk || schema5PhysicalOk
    const schema6PhysicalOk = witnessSchema === 6 && hasExpectedCol && sameStringList(witnessTableNames, LEGACY_SCHEMA5_TABLES)
    const schema7PhysicalOk = witnessSchema === 7 && hasExpectedCol && sameStringList(witnessTableNames, LEGACY_SCHEMA7_TABLES)
    const schema8PhysicalOk = witnessSchema === 8 && hasExpectedCol && (
      sameStringList(witnessTableNames, LEGACY_SCHEMA8_TABLES) ||
      sameStringList(witnessTableNames, LEGACY_SCHEMA8_RECOVERY_TABLES)
    )
    const schema9PhysicalOk = witnessSchema === 9 && hasExpectedCol && (
      sameStringList(witnessTableNames, LEGACY_SCHEMA9_TABLES) ||
      sameStringList(witnessTableNames, LEGACY_SCHEMA9_RECOVERY_TABLES) ||
      sameStringList(witnessTableNames, LEGACY_SCHEMA9_APPROVAL_TABLES) ||
      sameStringList(witnessTableNames, LEGACY_SCHEMA9_APPROVAL_RECOVERY_TABLES)
    )
    const schema10PhysicalOk = witnessSchema === 10 && hasExpectedCol &&
      [LEGACY_SCHEMA9_APPROVAL_TABLES, LEGACY_SCHEMA9_APPROVAL_RECOVERY_TABLES].some(names=>
        sameStringList(witnessTableNames,[...names,'device_events','device_leases','local_device'].sort()))
    const isLaterHopSchema = schema10PhysicalOk || schema6PhysicalOk || schema7PhysicalOk || schema8PhysicalOk || schema9PhysicalOk
    const schemaFormatMismatch = !isPreV6Schema && !isLaterHopSchema

    // Contradiction priority: first inspect all shared/null-expected call_ids for any
    // immutable fact conflict before reporting witness_invalid or insufficient_evidence.
    const missingCallIds: string[] = []
    const witnessedHashes: string[] = []
    const checkSet = new Set<string>(nullExpectedCallIds)
    for (const row of wdb.prepare("SELECT call_id FROM revision_jobs WHERE state='completed'").iterate()) {
      const cid = String(row.call_id)
      const existsInCurrent = currentDb.prepare('SELECT 1 FROM revisions WHERE call_id=? LIMIT 1').get(cid)
      if (existsInCurrent) checkSet.add(cid)
    }

    let witnessChainCorrupt = false
    for (const callId of checkSet) {
      const isNullExpected = nullExpectedCallIds.includes(callId)
      const wJob = wdb.prepare(`SELECT call_id, actor, request_key, task, grant_id, request_digest, epoch, created, engine, state, replacement${hasExpectedCol ? ', expected' : ''}
        FROM revision_jobs WHERE call_id=?`).get(callId)
      const wRev = wdb.prepare('SELECT call_id FROM revisions WHERE call_id=?').get(callId)
      if (!wJob && !wRev) {
        if (isNullExpected) missingCallIds.push(callId)
        continue
      }
      if (!wJob || !wRev) {
        if (wJob && !wRev && wJob.state !== 'completed') {
          // Undelivered pending job in witness cannot prove a pre-v6 delivery,
          // but still verify immutable job identity for conflicts.
          const curJob = currentDb.prepare(`SELECT actor, request_key, task, grant_id, request_digest, epoch, created, engine
            FROM revision_jobs WHERE call_id=?`).get(callId)
          if (curJob && (
            String(curJob.actor) !== String(wJob.actor) ||
            String(curJob.request_key) !== String(wJob.request_key) ||
            String(curJob.task) !== String(wJob.task) ||
            curJob.grant_id !== wJob.grant_id ||
            String(curJob.request_digest) !== String(wJob.request_digest) ||
            Number(curJob.epoch) !== Number(wJob.epoch) ||
            Number(curJob.created) !== Number(wJob.created) ||
            String(curJob.engine) !== String(wJob.engine)
          )) {
            throw new AuditFailure('audit_conflict', 'witness job identity disagrees with current database')
          }
          if (isNullExpected) missingCallIds.push(callId)
          continue
        }
        witnessChainCorrupt = true
        continue
      }
      const wChain = readImmutableDeliveryChain(wdb, callId)
      const cChain = readImmutableDeliveryChain(currentDb, callId)
      if (!cChain) {
        throw new AuditFailure('audit_conflict', 'current database missing delivery chain for witnessed call')
      }
      if (wChain && fingerprint(wChain.facts) !== fingerprint(cChain.facts)) {
        throw new AuditFailure('audit_conflict', 'witness immutable facts conflict with current database')
      }
      if (!wChain || !wChain.selfValid) {
        witnessChainCorrupt = true
        continue
      }
      if (isNullExpected && hasExpectedCol && wJob.expected !== null) {
        throw new AuditFailure('audit_conflict', 'witness recorded non-null expected while current job is null')
      }
      if (isNullExpected && isPreV6Schema) {
        witnessedHashes.push(sha(callId))
      }
    }

    // Verify witness internal progress consistency, reverse revise bijection, and independent
    // move-receipt chain (without requiring witness messages.assigned to match currentDb).
    const wRevCount = Number(wdb.prepare('SELECT count(*) n FROM revisions').get()!.n)
    const wRevReceiptCount = Number(wdb.prepare("SELECT count(*) n FROM receipts WHERE operation='revise'").get()!.n)
    const wRevMsgCount = Number(wdb.prepare("SELECT count(*) n FROM messages WHERE kind='revise'").get()!.n)
    const wRevVerCount = Number(wdb.prepare("SELECT count(*) n FROM versions v JOIN receipts r ON r.version=v.id WHERE r.operation='revise'").get()!.n)
    if (wRevCount !== wRevReceiptCount || wRevCount !== wRevMsgCount || wRevCount !== wRevVerCount) {
      witnessChainCorrupt = true
    }
    const wBadProgress = Number(wdb.prepare(`SELECT count(*) n FROM tasks t WHERE
      (SELECT max(number) FROM versions WHERE task=t.id) IS NOT (SELECT count(*) FROM versions WHERE task=t.id)
      OR (SELECT version FROM progress WHERE task=t.id ORDER BY seq DESC LIMIT 1)
        IS NOT (SELECT id FROM versions WHERE task=t.id ORDER BY number DESC LIMIT 1)`).get()!.n)
    if (wBadProgress !== 0) witnessChainCorrupt = true
    const wTaskOwners = new Map<string, string>()
    const wTaskEpochs: Record<string, number> = {}
    for (const row of wdb.prepare('SELECT t.id taskId, t.owner, coalesce(a.epoch, 0) epoch FROM tasks t LEFT JOIN assistants a ON a.task=t.id ORDER BY t.id').iterate()) {
      const tid = String(row.taskId)
      wTaskOwners.set(tid, String(row.owner))
      wTaskEpochs[tid] = Number(row.epoch)
    }
    try {
      verifyMessageMoves(wdb, wTaskOwners, wTaskEpochs)
    } catch {
      witnessChainCorrupt = true
    }

    if (schemaFormatMismatch) {
      throw new AuditFailure('witness_invalid', 'witness schema/table structure inconsistent')
    }
    if (witnessChainCorrupt) {
      throw new AuditFailure('witness_invalid', 'witness internal delivery chain is inconsistent')
    }
    if (isLaterHopSchema) {
      if (nullExpectedCallIds.length > 0) {
        throw new AuditFailure('insufficient_evidence', 'later-hop witness already has expected column')
      }
      throw new AuditFailure('witness_invalid', 'legacy witness must be schema 4 or 5 without expected column')
    }
    if (missingCallIds.length > 0) {
      throw new AuditFailure('insufficient_evidence', 'legacy witness missing completed delivery for null-expected job')
    }
    return witnessedHashes.sort()
  } catch (error) {
    if (error instanceof AuditFailure) throw error
    throw new AuditFailure('witness_invalid', 'failed to inspect legacy witness')
  } finally {
    wdb.close()
  }
}

function assertActorAuthorizedForTask(
  db: DatabaseSync,
  taskOwners: Map<string, string>,
  taskEpochs: Record<string, number>,
  actor: string,
  taskId: string,
  grantId: unknown,
  requestKey: unknown,
  requestDigest: unknown,
  epoch: number,
  label: string,
) {
  const taskOwner = taskOwners.get(taskId)
  assert.ok(taskOwner !== undefined, label + ' references unknown task')
  assert.ok(Number.isInteger(epoch) && epoch >= 0 && epoch <= (taskEpochs[taskId] ?? 0), label + ' epoch out of range')
  if (grantId === null) {
    assert.equal(actor, taskOwner, label + ' actor is not task owner')
  } else {
    const grantRow = db.prepare(`SELECT p.epoch FROM grants g JOIN approvals p ON p.grant_id=g.id
      WHERE g.id=? AND g.owner=? AND g.helper=? AND g.task=? AND g.request_key=? AND g.source_digest=?
        AND g.permission IN ('revise','request') AND p.state='approved'`).get(
      String(grantId), taskOwner, actor, taskId, String(requestKey), String(requestDigest),
    )
    assert.ok(grantRow && Number(grantRow.epoch) === epoch, label + ' grant authorization invalid')
  }
}

// Previews and cancellation markers are accounted separately from accepted writes,
// without accepting missing or extra tables on either schema. Terminal markers
// (cancelled, superseded) carry irreversible per-(actor, request_key) identity.
// On schema 8, an optional STRICT revision_recovery table may carry migrated
// pre-preview pending jobs from schema 6 or 7.
function previewState(
  db: DatabaseSync,
  taskOwners: Map<string, string>,
  taskEpochs: Record<string, number>,
  sessionLookup: SessionLookup,
): { version: number, hasRecoveryTable: boolean, hasApprovalsTable: boolean, summary: PreviewSummary, records: PreviewRecord[] } {
  const version = Number(db.prepare('PRAGMA user_version').get()!.user_version)
  assert.ok(version === 7 || version === 8 || version === 9 || version === 10)
  const names = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(r => r.name)
  const hasRecoveryTable = version >= 8 && names.includes('revision_recovery')
  const hasApprovalsTable = version >= 9
  const expectedTables = version === 7
    ? tables
    : version === 8
      ? hasRecoveryTable
        ? LEGACY_SCHEMA8_RECOVERY_TABLES
        : LEGACY_SCHEMA8_TABLES
      : hasRecoveryTable
        ? LEGACY_SCHEMA9_APPROVAL_RECOVERY_TABLES
        : LEGACY_SCHEMA9_APPROVAL_TABLES
  assert.deepEqual(names, version===10 ? [...expectedTables,'device_events','device_leases','local_device'].sort() : expectedTables)
  const hash = createHash('sha256')
  const records: PreviewRecord[] = []
  const seenKeys = new Set<string>()
  let pending = 0, generating = 0, unknown = 0, unchanged = 0, failed = 0, cancelled = 0, superseded = 0
  if (version >= 8) {
    assert.deepEqual(db.prepare('PRAGMA table_info(revision_previews)').all().map(r => r.name),
      ['id', 'actor', 'request_key', 'task', 'grant_id', 'request_digest', 'epoch', 'mode', 'session_digest', 'expires', 'value_digest'])
    const jobByKey = db.prepare('SELECT state,replacement,expected FROM revision_jobs WHERE actor=? AND request_key=?')
    const receiptByKey = db.prepare('SELECT 1 FROM receipts WHERE actor=? AND request_key=? LIMIT 1')
    const versionInTask = db.prepare('SELECT 1 FROM versions WHERE id=? AND task=? LIMIT 1')
    for (const row of db.prepare('SELECT * FROM revision_previews ORDER BY id').iterate()) {
      hash.update(JSON.stringify(row))
      assert.ok(row.mode === 'replace' || row.mode === 'rewrite', 'invalid preview mode')
      assert.ok(typeof row.expires === 'number' && Number.isSafeInteger(row.expires), 'invalid preview expiry')
      assert.ok(typeof row.epoch === 'number' && Number.isInteger(row.epoch), 'invalid preview epoch')
      assert.equal(receiptByKey.get(row.actor!, row.request_key!), undefined, 'preview key collides with committed receipt')
      const actor = String(row.actor)
      const taskId = String(row.task)
      assertActorAuthorizedForTask(
        db, taskOwners, taskEpochs, actor, taskId, row.grant_id, row.request_key, row.request_digest, Number(row.epoch), 'preview',
      )
      const keyHash = sha(String(row.request_key))
      const actorKey = actor + '\0' + keyHash
      assert.ok(!seenKeys.has(actorKey), 'duplicate preview key')
      seenKeys.add(actorKey)
      const jobs = jobByKey.all(row.actor!, row.request_key!)
      assert.ok(jobs.length <= 1, 'duplicate generation jobs for preview')
      const job = jobs[0]
      if (row.mode === 'replace') assert.equal(job, undefined, 'unexpected generation job for direct replace preview')
      const rawSession = String(row.session_digest)
      const sessionSegs = rawSession.split(':')
      assert.ok(sessionSegs.length === 1 || sessionSegs.length === 3, 'invalid preview session_digest format')
      assert.ok(sessionSegs[0]!.length > 0, 'empty preview session_digest base segment')
      if (sessionSegs.length === 3) {
        assert.ok(SHA256_HEX_RE.test(sessionSegs[1]!), 'invalid preview session scope segment')
        assert.ok(SHA256_HEX_RE.test(sessionSegs[2]!), 'invalid preview session head segment')
        if (job) {
          assert.ok(typeof job.expected === 'string' && job.expected.length > 0, '3-segment preview job missing expected version')
          assert.ok(versionInTask.get(job.expected, taskId), '3-segment preview job expected version outside task')
          assert.equal(sessionSegs[2], sha(job.expected), 'preview session head segment disagrees with job expected version')
        }
      }
      let state: PreviewLifecycleState
      let cancelKind: CancelKind | undefined
      if (row.value_digest === null) {
        if (job) {
          assert.equal(job.state, 'failed', 'terminated preview must not retain active job')
          assert.equal(job.replacement, null, 'unexpected cached replacement')
        }
        if (row.expires < 0) {
          assert.ok(row.expires >= -MAX_TIMESTAMP_EXPIRES, 'superseded preview negative expiry out of range')
          superseded++
          state = 'superseded'
        } else {
          cancelKind = decodeCancelKind(Number(row.expires))
          if (cancelKind === 'consent_revoked') {
            assert.ok(version>=9, 'consent_revoked sentinel requires Agent Network')
            assert.equal(row.mode, 'rewrite', 'consent_revoked sentinel only valid for rewrite mode')
            assert.ok(job !== undefined && job.state === 'failed', 'consent_revoked preview requires failed rewrite job')
            assert.equal(job.replacement, null, 'unexpected cached replacement')
          }
          cancelled++
          state = 'cancelled'
        }
      } else if (row.value_digest === '') {
        assert.equal(row.mode, 'rewrite', 'direct replace preview cannot have empty digest')
        assert.ok(job && job.replacement === null, 'empty-digest preview requires unready generation job')
        assert.ok(row.expires >= 0 && row.expires <= MAX_TIMESTAMP_EXPIRES, 'empty-digest preview cannot use negative or sentinel expiry')
        if (row.expires === 0) {
          assert.equal(job.state, 'failed', 'zero-expiry empty-digest preview must have failed job')
          unchanged++
          state = 'unchanged'
        } else if (job.state === 'processing') {
          generating++
          state = 'generating'
        } else if (job.state === 'unknown') {
          unknown++
          state = 'unknown'
        } else if (job.state === 'failed') {
          failed++
          state = 'failed'
        } else {
          assert.fail('invalid generation job state for empty-digest preview')
        }
      } else {
        assert.ok(
          typeof row.value_digest === 'string' && row.value_digest.length > 0 &&
          row.expires > 0 && row.expires <= MAX_TIMESTAMP_EXPIRES,
          'invalid pending preview or sentinel expiry on active preview',
        )
        if (row.mode === 'rewrite') assert.ok(job && job.state === 'ready', 'pending rewrite preview requires ready job')
        pending++
        state = 'pending'
      }
      const sessInfo = classifyBoundSession(sessionLookup, actor, rawSession)
      records.push({
        idHash: sha(String(row.id)),
        actor,
        keyHash,
        taskId,
        grantIdHash: row.grant_id === null ? null : sha(String(row.grant_id)),
        inputHash: String(row.request_digest),
        epoch: Number(row.epoch),
        mode: row.mode,
        state,
        ...(state === 'cancelled' && cancelKind ? { cancelKind } : {}),
        binding: fingerprint(actor, row.request_key, row.task, row.grant_id, row.request_digest, row.epoch, row.mode),
        sessionBinding: fingerprint('preview-session', actor, row.request_key, rawSession),
        sessionBaseBinding: fingerprint('preview-session', actor, row.request_key, sessionSegs[0]!),
        sessionSegments: sessionSegs.length as 1 | 3,
        sessionBaseHash: sessInfo.sessionBaseHash,
        sessionKind: sessInfo.sessionKind,
        sessionExpires: sessInfo.sessionExpires,
        valueHash: state === 'pending' ? String(row.value_digest) : null,
      })
    }
  }
  records.sort((a, b) => (a.actor < b.actor ? -1 : a.actor > b.actor ? 1 : a.keyHash < b.keyHash ? -1 : a.keyHash > b.keyHash ? 1 : 0))
  return {
    version,
    hasRecoveryTable,
    hasApprovalsTable,
    summary: { pending, generating, unknown, unchanged, failed, cancelled, superseded, hash: hash.digest('hex') },
    records,
  }
}

// Independently audit optional STRICT revision_recovery provenance rows for
// schema 6/7 -> 8 migrated pending jobs without blindly trusting the binding hash.
function recoveryState(
  db: DatabaseSync,
  version: number,
  hasRecoveryTable: boolean,
  taskOwners: Map<string, string>,
  taskEpochs: Record<string, number>,
): { summary: RecoverySummary, callIds: Set<string> } {
  const hash = createHash('sha256')
  const records: RecoveryRecord[] = []
  const callIds = new Set<string>()
  if (!hasRecoveryTable) {
    return { summary: { present: false, count: 0, records, hash: hash.digest('hex') }, callIds }
  }
  assert.ok(version === 8 || version === 9 || version === 10, 'revision_recovery is only valid on schema 8 through 10')
  const ddl = db.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name='revision_recovery'").get()?.sql
  assert.ok(typeof ddl === 'string' && /\bSTRICT\b/iu.test(ddl), 'revision_recovery must be STRICT')
  assert.deepEqual(
    db.prepare('PRAGMA table_info(revision_recovery)').all().map(r => r.name),
    ['call_id', 'source_schema', 'binding'],
  )
  const jobById = db.prepare('SELECT rowid,* FROM revision_jobs WHERE call_id=?')
  const versionInTask = db.prepare('SELECT 1 FROM versions WHERE id=? AND task=? LIMIT 1')
  const receiptByKey = db.prepare('SELECT 1 FROM receipts WHERE actor=? AND request_key=? LIMIT 1')
  const revisionByCall = db.prepare('SELECT 1 FROM revisions WHERE call_id=? LIMIT 1')
  const previewByKey = db.prepare('SELECT 1 FROM revision_previews WHERE actor=? AND request_key=? LIMIT 1')
  for (const row of db.prepare('SELECT call_id,source_schema,binding FROM revision_recovery ORDER BY call_id').iterate()) {
    hash.update(JSON.stringify(row))
    const callId = String(row.call_id)
    const sourceSchema = Number(row.source_schema)
    assert.ok(sourceSchema === 6 || sourceSchema === 7, 'invalid recovery source_schema')
    const job = jobById.get(callId)
    assert.ok(job, 'recovery references missing job')
    assert.ok(job.state === 'processing' || job.state === 'unknown' || job.state === 'ready',
      'recovery job must be pending (processing/unknown/ready)')
    assert.ok(typeof job.expected === 'string' && job.expected.length > 0, 'recovery job missing expected version')
    const taskId = String(job.task)
    assert.ok(versionInTask.get(job.expected, taskId), 'recovery job expected version outside task')
    const actor = String(job.actor)
    assert.equal(receiptByKey.get(actor, job.request_key!), undefined, 'recovery job coexists with committed receipt')
    assert.equal(revisionByCall.get(callId), undefined, 'recovery job coexists with delivered revision')
    assert.equal(previewByKey.get(actor, job.request_key!), undefined, 'recovery job coexists with preview')
    assertActorAuthorizedForTask(
      db, taskOwners, taskEpochs, actor, taskId, job.grant_id, job.request_key, job.request_digest, Number(job.epoch), 'recovery',
    )
    const expectedBinding = fingerprint(
      sourceSchema, job.call_id, job.actor, job.request_key, job.task,
      job.grant_id, job.request_digest, job.epoch, job.created, job.engine,
      job.expected, job.state, job.replacement,
    )
    assert.equal(String(row.binding), expectedBinding, 'recovery binding disagrees with job row')
    const { state: _st, replacement: _rep, ...jobStatic } = job
    callIds.add(callId)
    records.push({
      callIdHash: sha(callId),
      actor,
      keyHash: sha(String(job.request_key)),
      taskId,
      grantIdHash: job.grant_id === null ? null : sha(String(job.grant_id)),
      inputHash: String(job.request_digest),
      epoch: Number(job.epoch),
      sourceSchema: sourceSchema as 6 | 7,
      binding: expectedBinding,
      jobBinding: fingerprint(jobStatic),
    })
  }
  return {
    summary: { present: true, count: records.length, records, hash: hash.digest('hex') },
    callIds,
  }
}

// Independently audit schema-9 Agent Network tables (agent_history, agent_consent,
// agent_grants, agent_calls, and mandatory agent_approvals) without trusting
// self-reported digests or leaking raw secrets/proposals.
function agentNetworkState(
  db: DatabaseSync,
  version: number,
  hasApprovalsTable: boolean,
  sessionLookup: SessionLookup,
): AgentNetworkInternal | undefined {
  if (version < 9) return undefined
  assert.ok(hasApprovalsTable, 'schema-9 site missing mandatory agent_approvals table')
  const checkTable = (name: string, expectedCols: readonly string[]) => {
    const ddl = db.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name=?").get(name)?.sql
    assert.ok(typeof ddl === 'string' && /\bSTRICT\b/iu.test(ddl), name + ' must be STRICT')
    assert.deepEqual(db.prepare('PRAGMA table_info(' + name + ')').all().map(r => r.name), [...expectedCols], name + ' columns')
  }
  checkTable('agent_history', ['kind', 'id'])
  checkTable('agent_consent', ['owner', 'agent_id', 'generation'])
  checkTable('agent_grants', ['grant_id', 'operation'])
  checkTable('agent_calls', [
    'call_id', 'owner', 'actor', 'request_key', 'operation', 'grant_id', 'request_digest',
    'authority_digest', 'session_digest', 'epoch', 'agent_id', 'generation', 'created',
    'context_digest', 'output_digest', 'citations', 'receipt', 'state', 'preview_id', 'expires', 'proposal',
  ])
  checkTable('agent_approvals', [
    'preview_id', 'call_id', 'base', 'expected', 'instruction', 'start', 'end',
    'expires', 'candidate_digest', 'decision', 'decided',
  ])

  const historyReceiptIds = new Set<string>()
  const historyJobIds = new Set<string>()
  const histHash = createHash('sha256')
  const receiptExists = db.prepare('SELECT 1 FROM receipts WHERE id=? LIMIT 1')
  const jobExists = db.prepare('SELECT 1 FROM revision_jobs WHERE call_id=? LIMIT 1')
  for (const row of db.prepare('SELECT kind,id FROM agent_history ORDER BY kind,id').iterate()) {
    const kind = String(row.kind), id = String(row.id)
    assert.ok(id.length > 0, 'empty agent_history id')
    histHash.update(JSON.stringify([kind, id]))
    if (kind === 'receipt') {
      assert.ok(receiptExists.get(id), 'agent_history references missing receipt')
      historyReceiptIds.add(id)
    } else if (kind === 'job') {
      assert.ok(jobExists.get(id), 'agent_history references missing revision_jobs row')
      historyJobIds.add(id)
    } else {
      assert.fail('invalid agent_history kind')
    }
  }

  const consentByOwner = new Map<string, { agentId: string | null, generation: number }>()
  const consentRecords: AgentConsentRecord[] = []
  for (const row of db.prepare('SELECT owner,agent_id,generation FROM agent_consent ORDER BY owner').iterate()) {
    const owner = String(row.owner)
    const agentId = row.agent_id === null ? null : String(row.agent_id)
    const generation = Number(row.generation)
    assert.ok(agentId === null || agentId.trim().length > 0, 'empty agent_consent agent_id')
    assert.ok(Number.isInteger(generation) && generation >= 1, 'invalid agent_consent generation')
    consentByOwner.set(owner, { agentId, generation })
    consentRecords.push({ owner, agentIdHash: agentId === null ? null : sha(agentId), generation })
  }

  const agentGrants = new Map<string, 'review' | 'rewrite'>()
  const agentGrantRecords: AgentGrantRecord[] = []
  const grantPermLookup = db.prepare('SELECT permission FROM grants WHERE id=?')
  for (const row of db.prepare('SELECT grant_id,operation FROM agent_grants ORDER BY grant_id').iterate()) {
    const grantId = String(row.grant_id)
    const op = String(row.operation)
    assert.ok(op === 'review' || op === 'rewrite', 'invalid agent_grants operation')
    const gRow = grantPermLookup.get(grantId)
    assert.ok(gRow, 'agent_grants references missing grant')
    const perm = String(gRow.permission)
    if (op === 'review') assert.equal(perm, 'review', 'agent_grants review operation disagrees with grants permission')
    else assert.ok(perm === 'revise' || perm === 'request', 'agent_grants rewrite operation disagrees with grants permission')
    agentGrants.set(grantId, op)
    agentGrantRecords.push({ grantIdHash: sha(grantId), operation: op })
  }
  agentGrantRecords.sort((a, b) => (a.grantIdHash < b.grantIdHash ? -1 : a.grantIdHash > b.grantIdHash ? 1 : 0))

  const receiptLookup = db.prepare(`SELECT r.id,r.actor,r.operation,r.request_key,r.task,r.grant_id,r.request_digest,
      m.created,m.owner
    FROM receipts r JOIN messages m ON m.id=r.message WHERE r.id=?`)
  const receiptOpForCall = (op: AgentOperation): string =>
    op === 'organize' ? 'submit' : op === 'rewrite' ? 'revise' : op
  const callHash = createHash('sha256')
  const callsById = new Map<string, AgentCallRaw>()
  const callsByReceipt = new Map<string, AgentCallRaw>()
  const callsByActorKey = new Map<string, AgentCallRaw>()
  const agentIdByOwnerGen = new Map<string, string>()
  const callRecords: AgentCallRecord[] = []
  let processing = 0, unknown = 0, failed = 0, cancelled = 0, ready = 0, completed = 0
  const emptyAuthDigest = sha('{}')

  for (const row of db.prepare('SELECT rowid, * FROM agent_calls ORDER BY rowid').iterate()) {
    const { rowid: callRowid, ...rowWithoutRowid } = row as Record<string, unknown>
    callHash.update(JSON.stringify(rowWithoutRowid))
    const opRaw = String(row.operation)
    assert.ok(
      opRaw === 'organize' || opRaw === 'continue' || opRaw === 'shorten' ||
      opRaw === 'ask' || opRaw === 'review' || opRaw === 'rewrite' || opRaw === 'choose',
      'invalid agent_calls operation',
    )
    const call: AgentCallRaw = {
      rowid: Number(callRowid),
      call_id: String(row.call_id),
      owner: String(row.owner),
      actor: String(row.actor),
      request_key: String(row.request_key),
      operation: opRaw as AgentOperation,
      grant_id: row.grant_id === null ? null : String(row.grant_id),
      request_digest: String(row.request_digest),
      authority_digest: String(row.authority_digest),
      session_digest: String(row.session_digest),
      epoch: Number(row.epoch),
      agent_id: String(row.agent_id),
      generation: Number(row.generation),
      created: Number(row.created),
      context_digest: String(row.context_digest),
      output_digest: row.output_digest === null ? null : String(row.output_digest),
      citations: row.citations === null ? null : String(row.citations),
      receipt: row.receipt === null ? null : String(row.receipt),
      state: String(row.state) as AgentCallState,
      preview_id: row.preview_id === null ? null : String(row.preview_id),
      expires: row.expires === null ? null : Number(row.expires),
      proposal: row.proposal === null ? null : String(row.proposal),
    }
    assert.ok(call.call_id.length > 0 && call.request_key.length > 0, 'invalid agent_calls identity')
    assert.ok(call.agent_id.trim().length > 0 && call.session_digest.length > 0, 'invalid agent_calls agent/session')
    assert.ok(Number.isInteger(call.epoch) && call.epoch >= 0, 'invalid agent_calls epoch')
    assert.ok(Number.isInteger(call.generation) && call.generation >= 1, 'invalid agent_calls generation')
    assert.ok(Number.isInteger(call.created), 'invalid agent_calls created')
    const isDraftOp = call.operation === 'continue' || call.operation === 'shorten'
    if (call.expires !== null) {
      assert.ok(
        Number.isSafeInteger(call.expires) &&
        (call.expires === -1 || (call.expires > 0 && call.expires <= MAX_TIMESTAMP_EXPIRES)),
        'invalid agent_calls expires',
      )
    }
    if (!isDraftOp) {
      assert.equal(call.preview_id, null, 'non-draft agent_calls must not carry preview_id')
      assert.equal(call.expires, null, 'non-draft agent_calls must not carry expires')
    } else if (call.preview_id !== null) {
      assert.ok(call.preview_id.trim().length > 0, 'invalid empty agent_calls preview_id')
      assert.ok(
        call.state === 'ready' || call.state === 'completed' || call.state === 'cancelled',
        'unissued agent_calls state cannot carry preview_id',
      )
      assert.ok(call.expires !== null, 'issued agent_calls preview_id missing expires')
      if (call.expires !== -1) {
        assert.ok(call.expires > call.created, 'agent_calls preview expires must exceed created timestamp')
      }
    } else if (call.expires !== null) {
      assert.equal(call.expires, -1, 'unissued agent_calls cannot carry positive expires')
    }

    // Validate session_digest format: owner continue/shorten permits 1-segment (legacy) or 2-segment (session:scope);
    // all delegated calls and all other operations strictly require single-segment 64-hex.
    const sessSegs = call.session_digest.split(':')
    const isOwnerDraft = call.grant_id === null && (call.operation === 'continue' || call.operation === 'shorten')
    if (isOwnerDraft) {
      assert.ok(
        (sessSegs.length === 1 && SHA256_HEX_RE.test(sessSegs[0]!)) ||
        (sessSegs.length === 2 && SHA256_HEX_RE.test(sessSegs[0]!) && SHA256_HEX_RE.test(sessSegs[1]!)),
        'invalid owner continue/shorten session_digest format',
      )
    } else {
      assert.ok(sessSegs.length === 1 && SHA256_HEX_RE.test(sessSegs[0]!), 'invalid single-segment agent_calls session_digest')
    }

    // Every agent_calls row requires an existing agent_consent row for its owner with generation >= call.generation,
    // exact agent_id match when at current generation, and uniform agent_id within each historical (owner, generation).
    const consent = consentByOwner.get(call.owner)
    assert.ok(consent, 'agent_calls references missing agent_consent row')
    assert.ok(call.generation <= consent.generation, 'agent_calls generation exceeds consent generation')
    if (call.generation === consent.generation) {
      assert.ok(consent.agentId !== null && call.agent_id === consent.agentId,
        'agent_calls agent_id disagrees with current agent_consent at same generation')
    }
    const ownerGenKey = call.owner + '\0' + call.generation
    const prevGenAgent = agentIdByOwnerGen.get(ownerGenKey)
    if (prevGenAgent !== undefined) {
      assert.equal(call.agent_id, prevGenAgent, 'conflicting agent_id within same owner consent generation')
    } else {
      agentIdByOwnerGen.set(ownerGenKey, call.agent_id)
    }

    assert.ok(SHA256_HEX_RE.test(call.request_digest), 'invalid agent_calls request_digest')
    assert.ok(SHA256_HEX_RE.test(call.authority_digest), 'invalid agent_calls authority_digest')
    assert.ok(SHA256_HEX_RE.test(call.context_digest), 'invalid agent_calls context_digest')
    if (call.output_digest !== null) {
      assert.ok(SHA256_HEX_RE.test(call.output_digest), 'invalid agent_calls output_digest')
    }
    if (call.grant_id === null) {
      assert.equal(call.actor, call.owner, 'owner agent_calls actor mismatch')
    } else if (call.operation === 'review' || call.operation === 'rewrite') {
      assert.equal(agentGrants.get(call.grant_id), call.operation, 'delegated agent_calls missing agent_grants entry')
    }
    if (call.operation !== 'review') {
      assert.equal(call.citations, null, 'non-review agent_calls must not store citations')
      const expectedAuth = call.grant_id === null ? emptyAuthDigest : sha(JSON.stringify({ grantId: call.grant_id }))
      assert.equal(call.authority_digest, expectedAuth, 'non-review agent_calls authority_digest mismatch')
    }
    if (call.state === 'processing') processing++
    else if (call.state === 'unknown') unknown++
    else if (call.state === 'failed') failed++
    else if (call.state === 'cancelled') cancelled++
    else if (call.state === 'ready') ready++
    else if (call.state === 'completed') completed++
    else assert.fail('invalid agent_calls state')

    if (call.state === 'cancelled' || call.state === 'failed') {
      assert.equal(call.proposal, null, 'failed or cancelled agent_calls must not retain proposal')
    }
    if (call.expires === -1) {
      assert.ok(
        call.state === 'cancelled' && isOwnerDraft && call.proposal === null && call.receipt === null && sessSegs.length === 2,
        'expires=-1 superseded marker only allowed on cancelled 2-segment owner continue/shorten',
      )
    }

    if (call.operation === 'ask') {
      assert.equal(call.receipt, null, 'ask agent_calls must not bind a business receipt')
      if (call.state === 'ready') {
        assert.ok(call.proposal !== null && call.output_digest !== null, 'ready ask call missing proposal or output_digest')
      } else if (call.state === 'completed') {
        assert.ok(call.output_digest !== null, 'completed ask call missing output_digest')
      }
      if (call.proposal !== null) {
        const parsed: unknown = JSON.parse(call.proposal)
        assert.ok(parsed && typeof parsed === 'object' && !Array.isArray(parsed), 'ask proposal must be an object')
        assert.deepEqual(Object.keys(parsed as Record<string, unknown>), ['answer'], 'ask proposal must contain only answer')
        const ans = (parsed as { answer: unknown }).answer
        assert.ok(typeof ans === 'string' && ans.trim().length > 0 && !ans.includes('\0'), 'ask proposal answer invalid')
        assert.ok(
          call.output_digest !== null && (call.output_digest === sha(call.proposal) || call.output_digest === sha(JSON.stringify(parsed))),
          'ask proposal disagrees with output_digest',
        )
      }
    } else if (call.operation === 'choose') {
      // Read-only owner choose call: zero business writes/receipts, owner-only, epoch=0.
      assert.equal(call.actor, call.owner, 'choose agent_calls must be owner-only')
      assert.equal(call.grant_id, null, 'choose agent_calls must not carry grant_id')
      assert.equal(call.epoch, 0, 'choose agent_calls epoch must be 0')
      assert.equal(call.authority_digest, emptyAuthDigest, 'choose agent_calls authority_digest must hash {}')
      assert.equal(call.receipt, null, 'choose agent_calls must not bind a business receipt')
      assert.equal(call.citations, null, 'choose agent_calls must not store citations')
      if (call.state === 'ready') {
        assert.ok(call.proposal !== null && call.output_digest !== null, 'ready choose call missing proposal or output_digest')
      } else if (call.state === 'completed') {
        assert.ok(call.output_digest !== null, 'completed choose call missing output_digest')
      }
      if (call.proposal !== null) {
        const parsed: unknown = JSON.parse(call.proposal)
        assert.ok(parsed && typeof parsed === 'object' && !Array.isArray(parsed), 'choose proposal must be an object')
        const keys = Object.keys(parsed as Record<string, unknown>)
        assert.deepEqual(keys, ['choices'], 'choose proposal must contain only choices')
        const choices = (parsed as { choices: unknown }).choices
        assert.ok(Array.isArray(choices), 'choose proposal choices must be an array')
        for (const item of choices) {
          assert.ok(item && typeof item === 'object' && !Array.isArray(item), 'choose item must be an object')
          const rec = item as Record<string, unknown>
          assert.deepEqual(Object.keys(rec).sort(), ['action', 'index', 'number'], 'choose item keys mismatch')
          assert.ok(typeof rec.index === 'number' && Number.isInteger(rec.index) && rec.index >= 0, 'choose index invalid')
          assert.ok(typeof rec.number === 'number' && Number.isInteger(rec.number) && rec.number >= 1, 'choose number invalid')
          assert.ok(typeof rec.action === 'string' && VALID_CHOOSE_ACTIONS.has(rec.action), 'choose action invalid')
        }
        assert.ok(
          call.output_digest !== null && (call.output_digest === sha(call.proposal) || call.output_digest === sha(JSON.stringify(parsed))),
          'choose proposal disagrees with output_digest',
        )
      }
    } else if (call.state === 'completed') {
      assert.ok(call.receipt !== null && call.output_digest !== null, 'completed agent_calls missing receipt or output_digest')
      assert.ok(!historyReceiptIds.has(call.receipt), 'agent_calls cannot link pre-upgrade history receipt')
      const rc = receiptLookup.get(call.receipt)
      assert.ok(rc, 'agent_calls references missing receipt')
      assert.equal(String(rc.operation), receiptOpForCall(call.operation), 'agent_calls operation disagrees with receipt')
      assert.equal(String(rc.actor), call.actor, 'agent_calls actor disagrees with receipt')
      assert.equal(String(rc.owner), call.owner, 'agent_calls owner disagrees with receipt')
      assert.equal(String(rc.request_key), call.request_key, 'agent_calls request_key disagrees with receipt')
      assert.equal(rc.grant_id === null ? null : String(rc.grant_id), call.grant_id, 'agent_calls grant_id disagrees with receipt')
      assert.equal(String(rc.request_digest), call.request_digest, 'agent_calls request_digest disagrees with receipt')
      assert.ok(call.created <= Number(rc.created), 'agent_calls created after commit receipt')
    } else {
      assert.equal(call.receipt, null, 'uncompleted agent_calls must not link a receipt')
      if (call.state === 'ready') {
        assert.ok(call.output_digest !== null, 'ready agent_calls missing output_digest')
        if (call.operation !== 'rewrite') {
          assert.ok(call.proposal !== null, 'ready non-rewrite agent_calls missing proposal')
        }
      }
      if (call.proposal !== null) {
        const parsed: unknown = JSON.parse(call.proposal)
        assert.ok(parsed && typeof parsed === 'object' && !Array.isArray(parsed), 'agent_calls proposal must be an object')
        const rec = parsed as Record<string, unknown>
        if (call.operation === 'continue' || call.operation === 'shorten') {
          assert.deepEqual(Object.keys(rec), ['body'], 'draft agent_calls proposal must contain only body')
          assert.ok(validDraftText(rec.body, 8000), 'draft agent_calls proposal body invalid')
        } else if (call.operation === 'organize') {
          assert.deepEqual(Object.keys(rec).sort(), ['body', 'title'], 'organize agent_calls proposal must contain title and body')
          assert.ok(validDraftText(rec.title, 120) && validDraftText(rec.body, 8000), 'organize agent_calls proposal invalid')
        }
        assert.ok(
          call.output_digest !== null && (call.output_digest === sha(call.proposal) || call.output_digest === sha(JSON.stringify(parsed))),
          'agent_calls proposal disagrees with output_digest',
        )
      }
    }

    const sessInfo = classifyBoundSession(sessionLookup, call.actor, call.session_digest)
    callsById.set(call.call_id, call)
    if (call.receipt !== null) callsByReceipt.set(call.receipt, call)
    callsByActorKey.set(call.actor + '\0' + call.request_key, call)
    callRecords.push({
      callIdHash: sha(call.call_id),
      actor: call.actor,
      keyHash: sha(call.request_key),
      operation: call.operation,
      grantIdHash: call.grant_id === null ? null : sha(call.grant_id),
      state: call.state,
      created: call.created,
      requestDigest: call.request_digest,
      contextDigest: call.context_digest,
      outputDigest: call.output_digest,
      previewIdHash: call.preview_id === null ? null : sha(call.preview_id),
      expires: call.expires,
      supersedeScopeHash: isOwnerDraft && sessSegs.length === 2
        ? fingerprint('draft-supersede-scope', call.owner, call.actor, call.operation, call.session_digest, call.epoch, call.agent_id, call.generation)
        : null,
      sessionBaseHash: sessInfo.sessionBaseHash,
      sessionKind: sessInfo.sessionKind,
      sessionExpires: sessInfo.sessionExpires,
      binding: fingerprint(
        call.call_id, call.owner, call.actor, call.request_key, call.operation,
        call.grant_id, call.request_digest, call.authority_digest, call.session_digest, call.epoch,
        call.agent_id, call.generation, call.created, call.context_digest,
      ),
    })
  }
  callRecords.sort((a, b) => (a.actor < b.actor ? -1 : a.actor > b.actor ? 1 : a.keyHash < b.keyHash ? -1 : a.keyHash > b.keyHash ? 1 : 0))

  // Single-snapshot check for whole-draft supersession (expires=-1): must be backed by a later same-scope call B.
  for (const call of callsById.values()) {
    if (call.expires !== -1) continue
    let displacerFound = false
    for (const other of callsById.values()) {
      if (
        other.call_id !== call.call_id &&
        other.rowid > call.rowid &&
        other.created >= call.created &&
        other.owner === call.owner &&
        other.actor === call.actor &&
        other.operation === call.operation &&
        other.grant_id === null &&
        other.epoch === call.epoch &&
        other.agent_id === call.agent_id &&
        other.generation === call.generation &&
        other.session_digest === call.session_digest &&
        other.request_key !== call.request_key &&
        other.request_digest !== call.request_digest
      ) {
        displacerFound = true
        break
      }
    }
    assert.ok(displacerFound, 'superseded whole-draft agent_calls missing later same-scope call')
  }

  const approvalsByPreviewId = new Map<string, AgentApprovalRaw>()
  const approvalsByCallId = new Map<string, AgentApprovalRaw[]>()
  let approvalsSummary: AgentNetworkSummary['approvals']
  if (hasApprovalsTable) {
    const apprHash = createHash('sha256')
    const apprRecords: AgentApprovalRecord[] = []
    const versionLookup = db.prepare('SELECT id, task, body FROM versions WHERE id=?')
    const grantTaskLookup = db.prepare('SELECT task FROM grants WHERE id=?')
    const jobReplLookup = db.prepare('SELECT replacement FROM revision_jobs WHERE call_id=?')
    const revPreviewLookup = db.prepare('SELECT id, expires, value_digest FROM revision_previews WHERE actor=? AND request_key=?')

    for (const row of db.prepare('SELECT * FROM agent_approvals ORDER BY preview_id').iterate()) {
      apprHash.update(JSON.stringify(row))
      const decision = String(row.decision)
      assert.ok(decision === 'pending' || decision === 'approved' || decision === 'denied', 'invalid agent_approvals decision')
      const ap: AgentApprovalRaw = {
        preview_id: String(row.preview_id),
        call_id: String(row.call_id),
        base: String(row.base),
        expected: String(row.expected),
        instruction: String(row.instruction),
        start: row.start === null ? null : Number(row.start),
        end: row.end === null ? null : Number(row.end),
        expires: Number(row.expires),
        candidate_digest: String(row.candidate_digest),
        decision: decision as AgentApprovalDecision,
        decided: row.decided === null ? null : Number(row.decided),
      }
      assert.ok(ap.preview_id.length > 0 && ap.instruction.length > 0, 'invalid agent_approvals preview_id/instruction')
      assert.ok(
        Number.isSafeInteger(ap.expires) && ap.expires > 0 && ap.expires <= MAX_TIMESTAMP_EXPIRES,
        'invalid agent_approvals expires',
      )
      assert.ok(SHA256_HEX_RE.test(ap.candidate_digest), 'invalid agent_approvals candidate_digest')
      const call = callsById.get(ap.call_id)
      assert.ok(call, 'agent_approvals references missing agent_calls')
      assert.ok(
        call.operation === 'rewrite' || call.operation === 'continue' || call.operation === 'shorten',
        'agent_approvals only permits delegated rewrite/continue/shorten',
      )
      assert.ok(call.grant_id !== null && call.actor !== call.owner, 'owner/non-delegated call must not appear in agent_approvals')
      assert.ok(call.output_digest !== null, 'agent_approvals requires generated output_digest')
      if (ap.decision === 'pending') {
        assert.equal(ap.decided, null, 'pending agent_approvals must have null decided')
      } else {
        assert.ok(ap.decided !== null && Number.isInteger(ap.decided) && ap.decided > 0 && ap.decided >= call.created,
          'decided agent_approvals timestamp invalid')
        if (ap.decision === 'approved') {
          assert.ok(ap.decided <= ap.expires, 'agent_approvals approved after preview expiry')
        }
      }
      const baseVer = versionLookup.get(ap.base)
      const expVer = versionLookup.get(ap.expected)
      const gRow = grantTaskLookup.get(call.grant_id)
      assert.ok(baseVer && expVer && gRow, 'agent_approvals missing base/expected/grant')
      assert.equal(String(baseVer.task), String(gRow.task), 'agent_approvals base task mismatch')
      assert.equal(String(expVer.task), String(gRow.task), 'agent_approvals expected task mismatch')
      const baseBody = String(baseVer.body)
      if (call.operation === 'rewrite') {
        assert.ok(ap.start !== null && ap.end !== null && isValidUtf16Range(baseBody, ap.start, ap.end),
          'rewrite agent_approvals invalid UTF-16 start/end')
        const rp = revPreviewLookup.get(call.actor, call.request_key)
        if (rp && String(rp.id) === ap.preview_id && rp.value_digest !== null && rp.value_digest !== '') {
          assert.equal(Number(rp.expires), ap.expires, 'active rewrite approval expires disagrees with revision_previews')
          const jr = jobReplLookup.get(call.call_id)
          if (jr && typeof jr.replacement === 'string') {
            const proposedBody = baseBody.slice(0, ap.start) + jr.replacement + baseBody.slice(ap.end)
            const expectedCand = candidateDigest18({
              call_id: call.call_id, owner: call.owner, actor: call.actor, operation: call.operation,
              grant_id: call.grant_id, epoch: call.epoch, request_key: call.request_key,
              request_digest: call.request_digest, session_digest: call.session_digest,
              agent_id: call.agent_id, generation: call.generation,
              base: ap.base, expected: ap.expected, preview_id: ap.preview_id,
              expires: ap.expires, output_digest: call.output_digest,
              baseBody, proposedBody,
            })
            assert.equal(ap.candidate_digest, expectedCand, 'active rewrite agent_approvals candidate_digest mismatch')
          }
        }
      } else {
        assert.ok(ap.start === null && ap.end === null, 'continue/shorten agent_approvals must have null start/end')
        if (call.operation === 'shorten') {
          assert.equal(ap.base, ap.expected, 'shorten agent_approvals base must equal expected')
        }
        if (call.state === 'ready' && call.preview_id === ap.preview_id) {
          assert.equal(call.expires, ap.expires, 'active continue/shorten approval expires disagrees with agent_calls')
          if (call.proposal !== null) {
            const parsed = JSON.parse(call.proposal) as { body?: unknown }
            assert.ok(validDraftText(parsed.body, 8000), 'ready continue/shorten proposal body invalid')
            assert.notEqual(parsed.body, baseBody, 'ready continue/shorten proposal unchanged from baseBody')
            if (call.operation === 'shorten') {
              assert.ok(parsed.body.length < baseBody.length, 'ready shorten proposal must be strictly shorter than baseBody')
            }
            const expectedCand = candidateDigest18({
              call_id: call.call_id, owner: call.owner, actor: call.actor, operation: call.operation,
              grant_id: call.grant_id, epoch: call.epoch, request_key: call.request_key,
              request_digest: call.request_digest, session_digest: call.session_digest,
              agent_id: call.agent_id, generation: call.generation,
              base: ap.base, expected: ap.expected, preview_id: ap.preview_id,
              expires: ap.expires, output_digest: call.output_digest,
              baseBody, proposedBody: parsed.body,
            })
            assert.equal(ap.candidate_digest, expectedCand, 'active continue/shorten agent_approvals candidate_digest mismatch')
          }
        }
      }
      approvalsByPreviewId.set(ap.preview_id, ap)
      const list = approvalsByCallId.get(ap.call_id)
      if (list) list.push(ap)
      else approvalsByCallId.set(ap.call_id, [ap])
      apprRecords.push({
        previewIdHash: sha(ap.preview_id),
        callIdHash: sha(ap.call_id),
        decision: ap.decision,
        decided: ap.decided,
        candidateDigest: ap.candidate_digest,
        binding: fingerprint(
          ap.preview_id, ap.call_id, ap.base, ap.expected, ap.instruction,
          ap.start, ap.end, ap.expires, ap.candidate_digest,
        ),
      })
    }

    // Active ready continue/shorten/rewrite previews: distinguish pre-issuance post-Tx1 state (preview_id=NULL, expires=NULL, 0 approvals)
    // from issued preview state (preview_id!=NULL, positive expires, mandatory matching agent_approvals row for delegated calls).
    for (const call of callsById.values()) {
      if (call.state !== 'ready') continue
      if (call.operation === 'continue' || call.operation === 'shorten') {
        if (call.preview_id === null) {
          assert.equal(call.expires, null, 'unissued ready continue/shorten must have null expires')
          assert.equal((approvalsByCallId.get(call.call_id) ?? []).length, 0, 'unissued ready continue/shorten must not have agent_approvals rows')
        } else {
          assert.ok(call.expires !== null && call.expires > 0, 'issued ready continue/shorten missing valid expires')
          if (call.grant_id !== null) {
            const ap = approvalsByPreviewId.get(call.preview_id)
            assert.ok(ap && ap.call_id === call.call_id, 'issued ready delegated continue/shorten missing agent_approvals row')
          }
        }
      } else if (call.operation === 'rewrite' && call.grant_id !== null) {
        const rp = revPreviewLookup.get(call.actor, call.request_key)
        if (rp && rp.value_digest !== null && rp.value_digest !== '') {
          const ap = approvalsByPreviewId.get(String(rp.id))
          assert.ok(ap && ap.call_id === call.call_id, 'ready delegated rewrite missing agent_approvals row')
        }
      }
    }

    apprRecords.sort((a, b) => (a.previewIdHash < b.previewIdHash ? -1 : a.previewIdHash > b.previewIdHash ? 1 : 0))
    approvalsSummary = { present: true, count: apprRecords.length, hash: apprHash.digest('hex'), records: apprRecords }
  }

  return {
    historyReceiptIds,
    historyJobIds,
    consentByOwner,
    agentGrants,
    callsById,
    callsByReceipt,
    callsByActorKey,
    approvalsPresent: hasApprovalsTable,
    approvalsByPreviewId,
    approvalsByCallId,
    summary: {
      history: { receiptCount: historyReceiptIds.size, jobCount: historyJobIds.size, hash: histHash.digest('hex') },
      consentCount: consentByOwner.size,
      consents: consentRecords,
      grantCount: agentGrants.size,
      agentGrants: agentGrantRecords,
      calls: { processing, unknown, failed, cancelled, ready, completed, hash: callHash.digest('hex') },
      callRecords,
      ...(approvalsSummary ? { approvals: approvalsSummary } : {}),
    },
  }
}

// Independently cross-check every P1 consent_revoked preview row (expires = MAX_SAFE_INTEGER - 2)
// against revision_jobs, agent_calls, agent_history, agent_approvals, agent_consent, receipts, and revisions.
// Never trusts the expiry marker alone, never allows overwriting an owner-denied approval, and
// distinguishes processing-time disconnects (output_digest IS NULL and zero approvals for call_id,
// where same consent generation is valid) from post-output or post-approval revocations
// (output_digest IS NOT NULL or any approval across call_id, which require a subsequent owner
// consent generation without inferring from whether consent is currently enabled or disabled).
function verifyConsentRevokedPreviews(db: DatabaseSync, agentNet?: AgentNetworkInternal) {
  if (!agentNet) return
  const jobByKey = db.prepare(`SELECT call_id, actor, request_key, task, grant_id, request_digest, epoch, engine, state, replacement
    FROM revision_jobs WHERE actor=? AND request_key=?`)
  const receiptByKey = db.prepare('SELECT 1 FROM receipts WHERE actor=? AND request_key=? LIMIT 1')
  const revisionByCall = db.prepare('SELECT 1 FROM revisions WHERE call_id=? LIMIT 1')
  for (const row of db.prepare('SELECT * FROM revision_previews WHERE expires=? ORDER BY id').iterate(CANCEL_CONSENT_REVOKED_EXPIRES)) {
    assert.equal(row.mode, 'rewrite', 'consent_revoked preview must have mode=rewrite')
    assert.equal(row.value_digest, null, 'consent_revoked preview must have null value_digest')
    const actor = String(row.actor)
    const requestKey = String(row.request_key)
    assert.equal(receiptByKey.get(actor, requestKey), undefined, 'consent_revoked preview coexists with committed receipt')
    const jobs = jobByKey.all(actor, requestKey)
    assert.equal(jobs.length, 1, 'consent_revoked preview requires unique matching revision_jobs row')
    const job = jobs[0]!
    const callId = String(job.call_id)
    assert.equal(String(job.state), 'failed', 'consent_revoked rewrite job must be failed')
    assert.equal(job.replacement, null, 'consent_revoked rewrite job must clear replacement')
    assert.equal(String(job.engine), 'model', 'consent_revoked rewrite job must use model engine')
    assert.equal(String(job.task), String(row.task), 'consent_revoked job task mismatch')
    assert.equal(job.grant_id, row.grant_id, 'consent_revoked job grant_id mismatch')
    assert.equal(Number(job.epoch), Number(row.epoch), 'consent_revoked job epoch mismatch')
    assert.equal(String(job.request_digest), String(row.request_digest), 'consent_revoked job request_digest mismatch')
    assert.equal(revisionByCall.get(callId), undefined, 'consent_revoked rewrite job coexists with delivered revision')
    assert.ok(!agentNet.historyJobIds.has(callId), 'historical pre-upgrade job cannot carry consent_revoked sentinel')
    const call = agentNet.callsById.get(callId)
    assert.ok(call, 'consent_revoked rewrite job missing matching agent_calls row')
    assert.equal(call.operation, 'rewrite', 'consent_revoked agent_calls operation must be rewrite')
    assert.equal(call.state, 'cancelled', 'consent_revoked agent_calls state must be cancelled')
    assert.equal(call.receipt, null, 'consent_revoked agent_calls must not bind a receipt')
    assert.equal(call.proposal, null, 'consent_revoked agent_calls must not retain proposal')
    assert.equal(call.preview_id, null, 'consent_revoked rewrite agent_calls must not carry preview_id')
    assert.equal(call.expires, null, 'consent_revoked rewrite agent_calls must not carry expires')
    assert.equal(call.actor, actor, 'consent_revoked agent_calls actor mismatch')
    assert.equal(call.request_key, requestKey, 'consent_revoked agent_calls request_key mismatch')
    assert.equal(call.grant_id, row.grant_id === null ? null : String(row.grant_id), 'consent_revoked agent_calls grant_id mismatch')
    assert.equal(call.request_digest, String(row.request_digest), 'consent_revoked agent_calls request_digest mismatch')
    assert.equal(call.epoch, Number(row.epoch), 'consent_revoked agent_calls epoch mismatch')
    const directAp = agentNet.approvalsByPreviewId.get(String(row.id))
    if (directAp) {
      assert.notEqual(directAp.decision, 'denied', 'consent_revoked sentinel cannot overwrite owner-denied approval')
    }
    const callApprovals = agentNet.approvalsByCallId.get(callId) ?? []
    for (const ap of callApprovals) {
      assert.notEqual(ap.decision, 'denied', 'consent_revoked sentinel cannot overwrite owner-denied call approval')
    }
    const ownerConsent = agentNet.consentByOwner.get(call.owner)
    assert.ok(ownerConsent, 'consent_revoked rewrite missing owner agent_consent')
    const hasProducedOrApproved = call.output_digest !== null || directAp !== undefined || callApprovals.length > 0
    if (hasProducedOrApproved) {
      assert.ok(
        ownerConsent.generation > call.generation,
        'consent_revoked rewrite with output or approval requires subsequent owner consent generation',
      )
    }
  }
}

function verifyDelegatedDeliveryApproval(
  agentNet: AgentNetworkInternal,
  call: AgentCallRaw,
  params: {
    expectedPreviewId: string | null
    base: string
    expected: string
    instruction: string
    start: number | null
    end: number | null
    createdAt: number
    baseBody: string
    deliveredBody: string
    outputDigest: string
    beforePreviewIdHash?: string
  },
) {
  assert.ok(agentNet.approvalsPresent, 'schema-9 delegated approval requires agent_approvals table')
  assert.ok(call.grant_id !== null, 'delegated approval requires grant_id')
  assert.ok(params.expectedPreviewId !== null && params.expectedPreviewId.length > 0,
    'delegated generated delivery missing preview_id linkage for agent_approvals')
  const ap = agentNet.approvalsByPreviewId.get(params.expectedPreviewId)
  assert.ok(ap, 'delegated generated delivery missing matching agent_approvals row for preview_id')
  assert.equal(ap.call_id, call.call_id, 'agent_approvals call_id mismatch for delivered preview')
  assert.equal(ap.decision, 'approved', 'delegated generated delivery was not approved by owner')
  assert.ok(ap.decided !== null && ap.decided >= call.created && ap.decided <= params.createdAt,
    'agent_approvals decided timestamp must precede or equal delivery commit')
  assert.ok(ap.expires > params.createdAt, 'agent_approvals expired before delivery commit')
  assert.equal(ap.base, params.base, 'agent_approvals base mismatch')
  assert.equal(ap.expected, params.expected, 'agent_approvals expected version mismatch')
  assert.equal(ap.instruction, params.instruction, 'agent_approvals instruction mismatch')
  assert.equal(ap.start, params.start, 'agent_approvals start mismatch')
  assert.equal(ap.end, params.end, 'agent_approvals end mismatch')
  if (params.beforePreviewIdHash !== undefined) {
    assert.equal(sha(ap.preview_id), params.beforePreviewIdHash, 'delivered approval preview_id disagrees with baseline preview')
  }
  const recomputed = candidateDigest18({
    call_id: call.call_id, owner: call.owner, actor: call.actor, operation: call.operation,
    grant_id: call.grant_id, epoch: call.epoch, request_key: call.request_key,
    request_digest: call.request_digest, session_digest: call.session_digest,
    agent_id: call.agent_id, generation: call.generation,
    base: params.base, expected: params.expected, preview_id: ap.preview_id,
    expires: ap.expires, output_digest: params.outputDigest,
    baseBody: params.baseBody, proposedBody: params.deliveredBody,
  })
  assert.equal(ap.candidate_digest, recomputed, 'agent_approvals 18-tuple candidate_digest disagrees with delivered content')
}

// Verify session table monotonicity and block logged-out / revoked session revival across a baseline.
function verifySessionHistory(
  before: Baseline,
  afterSessions: readonly SessionRecord[] | undefined,
  afterAgent?: AgentNetworkSummary,
  afterPreviews?: readonly PreviewRecord[],
) {
  if (!Array.isArray(afterSessions)) return
  const afterByHash = new Map<string, SessionRecord>()
  for (const rec of afterSessions) afterByHash.set(rec.digestHash, rec)

  if (Array.isArray(before.sessionRecords)) {
    for (const prior of before.sessionRecords) {
      const next = afterByHash.get(prior.digestHash)
      if (prior.expires === 0) {
        assert.ok(next, 'revoked session tombstone deleted after baseline')
        assert.equal(next.actor, prior.actor, 'revoked session tombstone actor changed')
        assert.equal(next.expires, 0, 'revoked session tombstone revived after logout')
      } else if (next) {
        assert.equal(next.actor, prior.actor, 'live session actor changed')
        assert.ok(next.expires === 0 || next.expires === prior.expires, 'live session re-registered with altered expiry')
      }
      // Note on proof boundary: when prior.expires > 0 and !next (missing row without an observed
      // expires=0 tombstone), schema 6/7/8 and pre-N9 schema-9 binaries share identical sessions DDL
      // and legitimately DELETE rows on logout/expiry. Proving post-logout deletion of a tombstone
      // therefore requires a post-logout baseline observing expires=0 or a client session witness.
    }
  }

  // Block re-registration or post-baseline reuse of any session digest already observed absent or revoked.
  const retiredSessionHashes = new Set<string>()
  for (const prior of before.sessionRecords ?? []) {
    if (prior.expires === 0) retiredSessionHashes.add(prior.digestHash)
  }
  for (const prior of before.agentNetwork?.callRecords ?? []) {
    if (prior.sessionBaseHash && (prior.sessionKind === 'absent' || prior.sessionKind === 'revoked')) {
      retiredSessionHashes.add(prior.sessionBaseHash)
    }
  }
  for (const prior of before.previewRecords ?? []) {
    if (prior.sessionBaseHash && (prior.sessionKind === 'absent' || prior.sessionKind === 'revoked')) {
      retiredSessionHashes.add(prior.sessionBaseHash)
    }
  }
  for (const h of retiredSessionHashes) {
    const revived = afterByHash.get(h)
    assert.ok(!revived || revived.expires === 0, 'retired or logged-out bound session digest re-registered')
  }

  // Reject any newly added post-baseline call or preview bound to an already-retired/revoked session digest.
  if (retiredSessionHashes.size > 0 && before.agentNetwork && afterAgent) {
    const priorCallKeys = new Set<string>()
    for (const prior of before.agentNetwork.callRecords) priorCallKeys.add(prior.actor + '\0' + prior.keyHash)
    for (const next of afterAgent.callRecords) {
      if (!priorCallKeys.has(next.actor + '\0' + next.keyHash) && next.sessionBaseHash) {
        assert.ok(!retiredSessionHashes.has(next.sessionBaseHash), 'new agent_calls bound to already-retired session digest')
      }
    }
  }
  if (retiredSessionHashes.size > 0 && Array.isArray(before.previewRecords) && Array.isArray(afterPreviews)) {
    const priorPrevKeys = new Set<string>()
    for (const prior of before.previewRecords) priorPrevKeys.add(prior.actor + '\0' + prior.keyHash)
    for (const next of afterPreviews) {
      if (!priorPrevKeys.has(next.actor + '\0' + next.keyHash) && next.sessionBaseHash) {
        assert.ok(!retiredSessionHashes.has(next.sessionBaseHash), 'new preview bound to already-retired session digest')
      }
    }
  }

  // Check uncommitted previews that already lost their temporary session at baseline.
  if (Array.isArray(before.previewRecords) && Array.isArray(afterPreviews)) {
    const nextPrevByKey = new Map<string, PreviewRecord>()
    for (const rec of afterPreviews) nextPrevByKey.set(rec.actor + '\0' + rec.keyHash, rec)
    for (const prior of before.previewRecords) {
      if (prior.state !== 'pending' && prior.state !== 'generating' && prior.state !== 'unknown') continue
      if (prior.sessionKind !== 'absent' && prior.sessionKind !== 'revoked') continue
      const next = nextPrevByKey.get(prior.actor + '\0' + prior.keyHash)
      assert.ok(next, 'uncommitted preview delivered after session logout')
      assert.ok(next.sessionKind === 'absent' || next.sessionKind === 'revoked', 'logged-out preview session revived')
    }
  }
}

// Verify schema-9 agent_history immutability, agent_consent/agent_grants monotonicity,
// and agent_calls / agent_approvals lifecycle invariants across a baseline.
function verifyAgentNetworkHistory(before: Baseline, afterAgent?: AgentNetworkSummary) {
  if (!before.agentNetwork) return
  assert.ok(afterAgent, 'schema-9 agentNetwork metadata missing after schema-9 baseline')
  assert.deepEqual(afterAgent.history, before.agentNetwork.history, 'agent_history list mutated after baseline')

  if (Array.isArray(before.agentNetwork.consents)) {
    assert.ok(Array.isArray(afterAgent.consents), 'agent_consent records missing after baseline')
    const afterConsents = new Map<string, AgentConsentRecord>()
    for (const rec of afterAgent.consents) afterConsents.set(rec.owner, rec)
    for (const prior of before.agentNetwork.consents) {
      const next = afterConsents.get(prior.owner)
      assert.ok(next, 'agent_consent row deleted after baseline')
      assert.ok(next.generation >= prior.generation, 'agent_consent generation regressed after baseline')
      if (next.generation === prior.generation) {
        assert.equal(next.agentIdHash, prior.agentIdHash, 'agent_consent agent_id swapped within same generation')
      }
    }
  }

  if (Array.isArray(before.agentNetwork.agentGrants)) {
    assert.ok(Array.isArray(afterAgent.agentGrants), 'agent_grants records missing after baseline')
    const afterGrants = new Map<string, AgentGrantRecord>()
    for (const rec of afterAgent.agentGrants) afterGrants.set(rec.grantIdHash, rec)
    for (const prior of before.agentNetwork.agentGrants) {
      const next = afterGrants.get(prior.grantIdHash)
      assert.ok(next, 'baseline agent_grants row deleted or swapped')
      assert.equal(next.operation, prior.operation, 'baseline agent_grants operation mutated')
    }
  }

  const beforeKeys = new Set<string>()
  for (const prior of before.agentNetwork.callRecords) beforeKeys.add(prior.actor + '\0' + prior.keyHash)
  const afterByKey = new Map<string, AgentCallRecord>()
  for (const rec of afterAgent.callRecords) afterByKey.set(rec.actor + '\0' + rec.keyHash, rec)

  const hasNewSameScopeDisplacer = (target: AgentCallRecord, minCreated?: number): boolean => {
    if (typeof target.supersedeScopeHash !== 'string') return false
    for (const other of afterAgent.callRecords) {
      if (beforeKeys.has(other.actor + '\0' + other.keyHash)) continue
      if (other.callIdHash === target.callIdHash) continue
      if (other.supersedeScopeHash !== target.supersedeScopeHash) continue
      if (other.keyHash === target.keyHash) continue
      if (typeof target.requestDigest === 'string' && typeof other.requestDigest === 'string' &&
          other.requestDigest === target.requestDigest) continue
      if (typeof target.created === 'number' && typeof other.created === 'number' && other.created < target.created) continue
      if (minCreated !== undefined && (typeof other.created !== 'number' || other.created < minCreated)) continue
      return true
    }
    return false
  }

  for (const prior of before.agentNetwork.callRecords) {
    const next = afterByKey.get(prior.actor + '\0' + prior.keyHash)
    assert.ok(next, 'agent_calls row missing after baseline')
    assert.equal(next.callIdHash, prior.callIdHash, 'agent_calls call_id changed')
    assert.equal(next.binding, prior.binding, 'agent_calls binding changed')

    // Uncommitted calls whose temporary session was already logged out/revoked at baseline cannot revive or deliver.
    if (
      (prior.state === 'processing' || prior.state === 'unknown' || prior.state === 'ready') &&
      (prior.sessionKind === 'absent' || prior.sessionKind === 'revoked')
    ) {
      assert.ok(next.sessionKind === 'absent' || next.sessionKind === 'revoked', 'logged-out call session revived')
      assert.notEqual(next.state, 'completed', 'uncommitted call delivered after session logout')
      if (prior.previewIdHash !== undefined && next.previewIdHash !== undefined) {
        assert.equal(next.previewIdHash, prior.previewIdHash, 'logged-out call preview_id re-issued')
      }
    }
    if (
      (prior.state === 'processing' || prior.state === 'unknown' || prior.state === 'ready') &&
      prior.sessionKind === 'session' &&
      next.sessionKind === 'session' &&
      next.sessionExpires !== prior.sessionExpires &&
      next.state !== 'cancelled' &&
      next.state !== 'failed'
    ) {
      assert.fail('temporary session re-registered with new expiry for uncommitted call')
    }

    if (prior.previewIdHash !== undefined && prior.previewIdHash !== null && next.previewIdHash !== undefined) {
      assert.ok(next.previewIdHash !== null, 'issued agent_calls preview_id cleared to null')
    }

    if (prior.state === 'processing' || prior.state === 'unknown') {
      if (next.state === 'cancelled' && next.expires === -1) {
        assert.ok(hasNewSameScopeDisplacer(next), 'superseded agent_calls missing newly accepted same-scope call after baseline')
      }
    } else if (prior.state === 'completed') {
      assert.equal(next.state, 'completed', 'completed agent_calls regressed')
      assert.equal(next.outputDigest, prior.outputDigest, 'completed agent_calls outputDigest changed')
      if (prior.previewIdHash !== undefined && next.previewIdHash !== undefined) {
        assert.equal(next.previewIdHash, prior.previewIdHash, 'completed agent_calls preview_id changed')
      }
      if (prior.expires !== undefined && next.expires !== undefined) {
        assert.equal(next.expires, prior.expires, 'completed agent_calls expires changed')
      }
    } else if (prior.state === 'ready') {
      assert.ok(next.state === 'ready' || next.state === 'completed' || next.state === 'failed' || next.state === 'cancelled',
        'invalid ready agent_calls transition')
      if (next.state === 'ready' || next.state === 'completed' || next.state === 'cancelled') {
        assert.equal(next.outputDigest, prior.outputDigest, 'ready agent_calls outputDigest changed')
      }
      if (prior.previewIdHash !== undefined && prior.previewIdHash !== null && next.previewIdHash !== undefined) {
        if (next.previewIdHash === prior.previewIdHash) {
          // Same preview ID: normal cancel keeps the original issued deadline unchanged;
          // only durable-acceptance supersession by a newly accepted same-scope B may set expires=-1.
          if (prior.expires !== undefined && next.expires !== undefined) {
            if (next.state === 'cancelled') {
              assert.ok(
                next.expires === prior.expires || next.expires === -1,
                'cancelled same-id agent_calls altered issued preview deadline',
              )
              if (next.expires === -1) {
                assert.ok(hasNewSameScopeDisplacer(next), 'superseded agent_calls missing newly accepted same-scope call after baseline')
              }
            } else {
              assert.equal(next.expires, prior.expires, 'same-id agent_calls altered issued preview deadline')
            }
          }
        } else {
          // Changed preview ID (re-issue after prior preview expiry): only valid for draft operations
          // remaining in an issued-capable state; deadline must advance strictly past prior.expires,
          // or if subsequently superseded (expires=-1), a newly accepted same-scope B must exist at or after prior.expires.
          assert.ok(prior.operation === 'continue' || prior.operation === 'shorten', 'non-draft agent_calls cannot re-issue preview_id')
          assert.ok(
            next.state === 'ready' || next.state === 'completed' || next.state === 'cancelled',
            're-issued agent_calls cannot regress to unissued state',
          )
          if (next.expires === -1) {
            const minDisplacerCreated = typeof prior.expires === 'number' && prior.expires > 0 ? prior.expires : undefined
            assert.ok(
              hasNewSameScopeDisplacer(next, minDisplacerCreated),
              're-issued superseded agent_calls missing post-expiry newly accepted same-scope displacer',
            )
          } else if (prior.expires !== undefined && next.expires !== undefined) {
            assert.ok(
              typeof prior.expires === 'number' && prior.expires > 0 &&
              typeof next.expires === 'number' && next.expires > prior.expires,
              're-issued agent_calls preview deadline did not advance past prior expiry',
            )
          }
        }
      } else if (next.state === 'cancelled' && next.expires === -1) {
        assert.ok(hasNewSameScopeDisplacer(next), 'superseded agent_calls missing newly accepted same-scope call after baseline')
      }
    } else if (prior.state === 'failed') {
      const canCancelAfterFail =
        prior.operation === 'continue' || prior.operation === 'shorten' || prior.operation === 'rewrite'
      if (canCancelAfterFail && next.state === 'cancelled') {
        if (prior.operation === 'continue' || prior.operation === 'shorten') {
          assert.notEqual(next.expires, -1, 'failed continue/shorten cannot fabricate superseded expires=-1')
          if (prior.expires !== undefined && next.expires !== undefined) {
            assert.equal(next.expires, prior.expires, 'explicit cancel after failed continue/shorten altered expires')
          }
        }
        if (prior.previewIdHash !== undefined && next.previewIdHash !== undefined) {
          assert.equal(next.previewIdHash, prior.previewIdHash, 'cancel after failed call altered preview_id')
        }
      } else {
        assert.equal(next.state, 'failed', 'terminal failed agent_calls state changed')
      }
    } else if (prior.state === 'cancelled') {
      assert.equal(next.state, 'cancelled', 'terminal cancelled agent_calls state changed')
      if (prior.expires !== undefined && next.expires !== undefined) {
        assert.equal(next.expires, prior.expires, 'cancelled agent_calls expires or superseded marker flipped')
      }
      if (prior.previewIdHash !== undefined && next.previewIdHash !== undefined) {
        assert.equal(next.previewIdHash, prior.previewIdHash, 'cancelled agent_calls preview_id changed')
      }
      assert.equal(next.outputDigest, prior.outputDigest, 'cancelled agent_calls outputDigest changed')
    }
  }
  if (before.agentNetwork.approvals?.present) {
    assert.ok(afterAgent.approvals?.present, 'agent_approvals table dropped after baseline')
    const afterApprByPrev = new Map<string, AgentApprovalRecord>()
    for (const rec of afterAgent.approvals.records) afterApprByPrev.set(rec.previewIdHash, rec)
    for (const prior of before.agentNetwork.approvals.records) {
      const next = afterApprByPrev.get(prior.previewIdHash)
      assert.ok(next, 'agent_approvals row deleted after baseline')
      assert.equal(next.binding, prior.binding, 'agent_approvals immutable binding changed')
      assert.equal(next.candidateDigest, prior.candidateDigest, 'agent_approvals candidateDigest changed')
      if (prior.decision === 'approved' || prior.decision === 'denied') {
        assert.equal(next.decision, prior.decision, 'terminal agent_approvals decision changed')
        assert.equal(next.decided, prior.decided, 'terminal agent_approvals decided timestamp changed')
      }
    }
  }
}

// Verify preview transitions across a baseline snapshot without requiring transient
// states to stay frozen. Expiry closes the confirmation window while retaining the
// row, request key, cancellation marker, and session binding; a preview row may only
// disappear when backed by a matching delivered revision receipt. Irreversible terminal
// markers (cancelled, superseded) must preserve per-(actor, keyHash) identity, binding,
// sessionBinding, and state. Legacy baselines without sessionBinding or previewRecords
// remain compatible within what each format can prove.
function verifyPreviewHistory(
  before: Baseline,
  afterSummary: PreviewSummary,
  afterRecords: readonly PreviewRecord[],
  afterEdits: readonly { actor: unknown, keyHash: string, inputHash: string }[],
  afterEditGrants: readonly EditGrantRecord[],
  afterTaskEpochs: Record<string, number>,
  afterAgent?: AgentNetworkSummary,
  taskOwners?: ReadonlyMap<string, string>,
) {
  if (Array.isArray(before.previewRecords)) {
    const beforeConsentByOwner = new Map<string, AgentConsentRecord>()
    for (const c of before.agentNetwork?.consents ?? []) beforeConsentByOwner.set(c.owner, c)
    const afterConsentByOwner = new Map<string, AgentConsentRecord>()
    for (const c of afterAgent?.consents ?? []) afterConsentByOwner.set(c.owner, c)
    const beforeCallByKey = new Map<string, AgentCallRecord>()
    for (const c of before.agentNetwork?.callRecords ?? []) beforeCallByKey.set(c.actor + '\0' + c.keyHash, c)
    const afterCallByKey = new Map<string, AgentCallRecord>()
    for (const c of afterAgent?.callRecords ?? []) afterCallByKey.set(c.actor + '\0' + c.keyHash, c)
    const beforeApprovalCallIds = new Set<string>()
    for (const ap of before.agentNetwork?.approvals?.records ?? []) beforeApprovalCallIds.add(ap.callIdHash)
    const afterApprovalCallIds = new Set<string>()
    for (const ap of afterAgent?.approvals?.records ?? []) afterApprovalCallIds.add(ap.callIdHash)
    const checkWindowConsentRevoked = (k: string, prior: PreviewRecord, next: PreviewRecord) => {
      if (next.state !== 'cancelled' || next.cancelKind !== 'consent_revoked') return
      const priorCall = beforeCallByKey.get(k)
      const nextCall = afterCallByKey.get(k)
      const hadOutputOrApproval =
        prior.state === 'pending' ||
        (priorCall !== undefined && (priorCall.outputDigest !== null || beforeApprovalCallIds.has(priorCall.callIdHash))) ||
        (nextCall !== undefined && (nextCall.outputDigest !== null || afterApprovalCallIds.has(nextCall.callIdHash)))
      if (!hadOutputOrApproval || !before.agentNetwork || !afterAgent) return
      const owner = taskOwners?.get(next.taskId)
      assert.ok(owner, 'window consent_revoked transition missing task owner')
      const afterConsent = afterConsentByOwner.get(owner)
      assert.ok(afterConsent, 'window consent_revoked transition missing owner agent_consent')
      const beforeConsent = beforeConsentByOwner.get(owner)
      if (beforeConsent) {
        assert.ok(
          afterConsent.generation > beforeConsent.generation,
          'window consent_revoked transition after output or approval requires subsequent owner consent generation',
        )
      }
    }
    const nextByKey = new Map<string, PreviewRecord>()
    for (const rec of afterRecords) {
      const k = rec.actor + '\0' + rec.keyHash
      assert.ok(!nextByKey.has(k), 'duplicate preview key in snapshot')
      nextByKey.set(k, rec)
    }
    const editByKey = new Map<string, { taskId: string, inputHash: string, grantIdHash: string | null, engine?: string, valueHash?: string }>()
    for (const [i, edit] of afterEdits.entries()) {
      const grantRec = afterEditGrants[i]
      editByKey.set(String(edit.actor) + '\0' + edit.keyHash, {
        taskId: grantRec?.taskId ?? '',
        inputHash: edit.inputHash,
        grantIdHash: grantRec?.grantIdHash ?? null,
        engine: grantRec?.engine,
        valueHash: grantRec?.valueHash,
      })
    }
    const checkBindings = (prior: PreviewRecord, next: PreviewRecord, allowFirstIssueExtension = false) => {
      assert.equal(next.binding, prior.binding, 'preview binding changed')
      if (typeof prior.sessionBinding !== 'string') return
      if (next.sessionBinding === prior.sessionBinding) return
      // Unidirectional first-issue extension (msg_6765ff8c1f4c / 16th–18th trees):
      // ONLY an unissued single-segment empty placeholder (unknown/generating) may
      // extend segment 0 with :scope:head upon first-issue (or subsequent post-issue
      // supersession/post_preview cancellation across a multi-step baseline window)
      // while keeping segment 0 strictly immutable.
      // Comparing next.sessionBaseBinding (domain 'preview-session' over seg0) against
      // prior.sessionBinding proves BOTH that prior was single-segment AND that seg0
      // is unchanged — even for legacy baselines (trees 9/13/14) lacking sessionSegments.
      const validPostIssueState =
        next.state === 'pending' ||
        next.state === 'superseded' ||
        (next.state === 'cancelled' && (next.cancelKind === 'post_preview' || next.cancelKind === 'consent_revoked'))
      const priorWasSingleSegment = prior.sessionSegments === undefined || prior.sessionSegments === 1
      const canExtend =
        allowFirstIssueExtension &&
        (prior.state === 'unknown' || prior.state === 'generating') &&
        validPostIssueState &&
        priorWasSingleSegment &&
        next.sessionSegments === 3 &&
        typeof next.sessionBaseBinding === 'string' &&
        next.sessionBaseBinding === prior.sessionBinding
      assert.ok(canExtend, 'preview session binding changed')
    }
    const checkDelivered = (
      prior: PreviewRecord,
      delivered: { taskId: string, inputHash: string, grantIdHash: string | null, engine?: string, valueHash?: string } | undefined,
      msg: string,
    ) => {
      assert.ok(delivered, msg)
      if (delivered.taskId) assert.equal(delivered.taskId, prior.taskId, 'delivered revision task disagrees with preview')
      assert.equal(delivered.inputHash, prior.inputHash, 'delivered revision disagrees with preview')
      assert.equal(delivered.grantIdHash, prior.grantIdHash, 'delivered revision grant disagrees with preview')
      if (typeof delivered.engine === 'string') {
        if (prior.mode === 'replace') assert.equal(delivered.engine, 'direct', 'replace preview delivered with non-direct engine')
        else assert.ok(delivered.engine === 'builtin' || delivered.engine === 'model', 'rewrite preview delivered with non-rewrite engine')
      }
      if (prior.state === 'pending' && typeof prior.valueHash === 'string' && prior.valueHash.length > 0 && typeof delivered.valueHash === 'string') {
        assert.equal(delivered.valueHash, prior.valueHash, 'delivered revision text disagrees with sealed pending preview')
      }
    }
    const seenPrior = new Set<string>()
    for (const prior of before.previewRecords) {
      const k = prior.actor + '\0' + prior.keyHash
      assert.ok(!seenPrior.has(k), 'duplicate preview key in baseline')
      seenPrior.add(k)
      const next = nextByKey.get(k)
      const delivered = editByKey.get(k)
      if (prior.state === 'cancelled' || prior.state === 'superseded') {
        assert.ok(next, 'terminal preview marker missing')
        assert.equal(delivered, undefined, 'terminal preview marker delivered')
        assert.equal(next.state, prior.state, 'terminal preview state changed')
        if (typeof prior.cancelKind === 'string') {
          assert.equal(next.cancelKind, prior.cancelKind, 'cancelled preview kind changed')
        }
        assert.equal(next.idHash, prior.idHash, 'terminal preview identity changed')
        checkBindings(prior, next)
      } else if (prior.state === 'pending') {
        if (next) {
          checkBindings(prior, next)
          if (next.state === 'pending') {
            assert.equal(next.valueHash, prior.valueHash, 'pending preview content changed')
          } else {
            assert.ok(next.state === 'cancelled' || next.state === 'superseded', 'invalid pending preview transition')
            if (next.state === 'cancelled') assert.notEqual(next.cancelKind, 'pre_preview', 'accepted pending preview cannot become pre_preview cancel')
            checkWindowConsentRevoked(k, prior, next)
          }
        } else {
          checkDelivered(prior, delivered, 'pending preview missing without delivery')
        }
      } else if (prior.state === 'generating') {
        if (next) {
          checkBindings(prior, next, true)
          if (next.state === 'cancelled') assert.notEqual(next.cancelKind, 'pre_preview', 'accepted generating preview cannot become pre_preview cancel')
          checkWindowConsentRevoked(k, prior, next)
        } else {
          checkDelivered(prior, delivered, 'generating preview missing without delivery')
        }
      } else if (prior.state === 'unknown') {
        if (next) {
          checkBindings(prior, next, true)
          assert.notEqual(next.state, 'generating', 'invalid unknown preview transition')
          if (next.state === 'cancelled') assert.notEqual(next.cancelKind, 'pre_preview', 'accepted unknown preview cannot become pre_preview cancel')
          checkWindowConsentRevoked(k, prior, next)
        } else {
          checkDelivered(prior, delivered, 'unknown preview missing without delivery')
        }
      } else if (prior.state === 'unchanged' || prior.state === 'failed') {
        assert.equal(delivered, undefined, 'failed preview delivered')
        assert.ok(next, 'failed preview missing')
        checkBindings(prior, next)
        assert.ok(next.state === prior.state || next.state === 'cancelled' || next.state === 'superseded',
          'invalid failed preview transition')
        if (next.state === 'cancelled') {
          assert.notEqual(next.cancelKind, 'pre_preview', 'accepted failed preview cannot become pre_preview cancel')
          assert.notEqual(next.cancelKind, 'consent_revoked', 'inactive failed/unchanged preview cannot become consent_revoked')
        }
      } else {
        assert.fail('unknown baseline preview state')
      }
    }
    const denied = new Set(before.grants.filter(g => g.revoked).map(g => g.idHash))
    const baselineEpochByTask = baselineEpochMap(before, afterTaskEpochs)
    for (const rec of afterRecords) {
      const k = rec.actor + '\0' + rec.keyHash
      if (!seenPrior.has(k) && rec.grantIdHash !== null) {
        assert.ok(!denied.has(rec.grantIdHash), 'added preview used baseline-revoked grant')
        assert.ok(rec.epoch >= (baselineEpochByTask.get(rec.taskId) ?? 0), 'added preview used stale-epoch grant')
      }
    }
    return
  }
  if (before.previews && typeof before.previews === 'object') {
    if (typeof before.previews.superseded === 'number') {
      if (typeof before.previews.cancelled === 'number') {
        assert.ok(afterSummary.cancelled >= before.previews.cancelled, 'legacy cancelled preview count regressed')
      }
      assert.ok(afterSummary.superseded >= before.previews.superseded, 'legacy superseded preview count regressed')
    } else if (typeof before.previews.cancelled === 'number') {
      assert.ok(afterSummary.cancelled + afterSummary.superseded >= before.previews.cancelled,
        'legacy terminated preview count regressed')
    }
  }
}

function baselineEpochMap(before: Baseline, afterTaskEpochs: Record<string, number>) {
  const baselineEpochByTask = new Map<string, number>()
  if (before.taskEpochs && typeof before.taskEpochs === 'object') {
    for (const [taskId, ep] of Object.entries(before.taskEpochs)) {
      baselineEpochByTask.set(taskId, ep)
      const afterEp = afterTaskEpochs[taskId]
      assert.ok(typeof afterEp === 'number' && afterEp >= ep, 'task assistant epoch regressed')
    }
  } else {
    // Legacy baseline fallback without taskEpochs: infer lower bound from highest seen grant epoch per task.
    for (const g of before.grants) {
      if (typeof g.taskId === 'string' && typeof g.epoch === 'number') {
        const prev = baselineEpochByTask.get(g.taskId) ?? 0
        if (g.epoch > prev) baselineEpochByTask.set(g.taskId, g.epoch)
      }
    }
  }
  return baselineEpochByTask
}

// Verify newly added delegated revisions did not reuse a grant already revoked
// or superseded by an assistant-epoch bump at baseline, while preserving legal
// post-delivery revocations, post-delivery assistant switches, and re-issued grants.
function verifyEditGrants(
  before: Baseline,
  editGrants: readonly EditGrantRecord[],
  afterTaskEpochs: Record<string, number>,
  afterTaskHelpers?: Record<string, string>,
) {
  const priorCount = before.counts.revisions ?? 0
  assert.ok(editGrants.length >= priorCount, 'revision history shrank')
  const denied = new Set(before.grants.filter(g => g.revoked).map(g => g.idHash))
  const baselineEpochByTask = baselineEpochMap(before, afterTaskEpochs)
  for (let i = priorCount; i < editGrants.length; i++) {
    const rec = editGrants[i]!
    if (rec.grantIdHash !== null) {
      assert.ok(!denied.has(rec.grantIdHash), 'added revision used revoked grant')
      const minEpoch = baselineEpochByTask.get(rec.taskId) ?? 0
      const maxEpoch = afterTaskEpochs[rec.taskId] ?? 0
      assert.ok(
        rec.grantEpoch !== null && rec.grantEpoch >= minEpoch && rec.grantEpoch <= maxEpoch,
        'added revision used stale or invalid grant epoch',
      )
    } else if (before.taskEpochs?.[rec.taskId] === afterTaskEpochs[rec.taskId] && typeof rec.replyAuthor === 'string') {
      const expectedHelper = afterTaskHelpers?.[rec.taskId]
      if (typeof expectedHelper === 'string') {
        assert.equal(rec.replyAuthor, expectedHelper, 'added owner revision reply author disagrees with assistant')
      }
    }
  }
  if (Array.isArray(before.editGrants)) {
    assert.deepEqual(
      editGrants.slice(0, before.editGrants.length).map(({ taskId, grantIdHash, grantEpoch }) => ({ taskId, grantIdHash, grantEpoch })),
      before.editGrants.map(({ taskId, grantIdHash, grantEpoch }) => ({ taskId, grantIdHash, grantEpoch })),
      'historical revision grant changed',
    )
  }
}

// Verify optional revision_recovery provenance across a baseline snapshot:
// existing v8 DBs may never grow a recovery table or add new recovery rows,
// unclaimed rows stay immutable, and removed rows must correspond to either a
// valid first-bound rewrite preview or a delivered revision using the same call_id.
function verifyRecoveryHistory(
  before: Baseline,
  afterRecovery: RecoverySummary,
  afterPreviewRecords: readonly PreviewRecord[],
  afterEdits: readonly { actor: unknown, keyHash: string, inputHash: string }[],
  afterEditGrants: readonly EditGrantRecord[],
  afterTaskEpochs: Record<string, number>,
) {
  if (!before.recovery) {
    if (before.schemaVersion && before.schemaVersion >= 8) assert.equal(afterRecovery.present, false, 'existing v8+ DB unexpectedly gained revision_recovery')
    return
  }
  if (!before.recovery.present) {
    if (before.schemaVersion && before.schemaVersion >= 8) assert.equal(afterRecovery.present, false, 'existing v8+ DB unexpectedly gained revision_recovery')
    return
  }
  assert.equal(afterRecovery.present, true, 'revision_recovery table dropped')
  const priorByCall = new Map<string, RecoveryRecord>()
  for (const rec of before.recovery.records) priorByCall.set(rec.callIdHash, rec)
  const afterByCall = new Map<string, RecoveryRecord>()
  for (const rec of afterRecovery.records) {
    assert.ok(priorByCall.has(rec.callIdHash), 'unexpected new revision_recovery row after v8 baseline')
    afterByCall.set(rec.callIdHash, rec)
  }
  const denied = new Set(before.grants.filter(g => g.revoked).map(g => g.idHash))
  const baselineEpochByTask = baselineEpochMap(before, afterTaskEpochs)
  const priorPreviewKeys = new Set((before.previewRecords ?? []).map(p => p.actor + '\0' + p.keyHash))
  const afterPreviewByKey = new Map<string, PreviewRecord>()
  for (const p of afterPreviewRecords) afterPreviewByKey.set(p.actor + '\0' + p.keyHash, p)
  const editByKey = new Map<string, { inputHash: string, grantIdHash: string | null, callIdHash: string | null }>()
  for (const [i, edit] of afterEdits.entries()) {
    editByKey.set(String(edit.actor) + '\0' + edit.keyHash, {
      inputHash: edit.inputHash,
      grantIdHash: afterEditGrants[i]?.grantIdHash ?? null,
      callIdHash: afterEditGrants[i]?.callIdHash ?? null,
    })
  }
  for (const prior of before.recovery.records) {
    const next = afterByCall.get(prior.callIdHash)
    const k = prior.actor + '\0' + prior.keyHash
    if (next) {
      assert.equal(next.sourceSchema, prior.sourceSchema, 'recovery sourceSchema changed')
      assert.equal(next.binding, prior.binding, 'recovery binding changed')
      assert.equal(next.jobBinding, prior.jobBinding, 'recovery job binding changed')
      continue
    }
    const preview = afterPreviewByKey.get(k)
    const delivered = editByKey.get(k)
    if (preview) {
      assert.ok(!priorPreviewKeys.has(k), 'recovery claim collided with pre-existing preview')
      assert.equal(preview.mode, 'rewrite', 'claimed recovery preview must be rewrite')
      assert.equal(preview.taskId, prior.taskId, 'claimed recovery preview task mismatch')
      assert.equal(preview.grantIdHash, prior.grantIdHash, 'claimed recovery preview grant mismatch')
      assert.equal(preview.inputHash, prior.inputHash, 'claimed recovery preview input mismatch')
      assert.equal(preview.epoch, prior.epoch, 'claimed recovery preview epoch mismatch')
      assert.ok(
        preview.state === 'pending' || preview.state === 'cancelled' || preview.state === 'superseded' ||
        preview.state === 'unchanged' || preview.state === 'failed',
        'invalid post-claim recovery preview state',
      )
      if (prior.grantIdHash !== null) {
        assert.ok(!denied.has(prior.grantIdHash), 'claimed recovery reused baseline-revoked grant')
        assert.ok(prior.epoch >= (baselineEpochByTask.get(prior.taskId) ?? 0), 'claimed recovery reused stale-epoch grant')
      }
    } else if (delivered) {
      assert.equal(delivered.inputHash, prior.inputHash, 'delivered recovery revision input mismatch')
      assert.equal(delivered.grantIdHash, prior.grantIdHash, 'delivered recovery revision grant mismatch')
      assert.equal(delivered.callIdHash, prior.callIdHash, 'delivered recovery revision changed call_id')
    } else {
      assert.fail('revision_recovery row missing without first-bound preview or delivery')
    }
  }
}

// A generation attempt is distinct from a delivery. A cancelled preview leaves
// a failed job as evidence and must never count as a completed revision.
function jobLedger(
  db: DatabaseSync,
  delivered: Map<string, string>,
  recoveryCallIds: Set<string>,
  taskOwners: Map<string, string>,
  taskEpochs: Record<string, number>,
  agentNet?: AgentNetworkInternal,
) {
  const preview = Number(db.prepare('PRAGMA user_version').get()!.user_version) >= 8 ?
    db.prepare('SELECT * FROM revision_previews WHERE actor=? AND request_key=?') : undefined
  return db.prepare('SELECT rowid,* FROM revision_jobs ORDER BY rowid').all().map(row => {
    const { state, replacement, ...binding } = row
    const plan = preview?.get(row.actor!, row.request_key!)
    assert.ok(row.engine === 'model' || row.engine === 'builtin')
    assert.ok(state === 'processing' || state === 'unknown' || state === 'ready' ||
      state === 'failed' || state === 'completed')
    if (state === 'ready') assert.ok(typeof replacement === 'string' && replacement.trim())
    else assert.ok(replacement === null, 'unexpected cached replacement')
    if (agentNet && !agentNet.historyJobIds.has(String(row.call_id))) {
      assert.equal(row.engine, 'model', 'new schema-9 revision_jobs must not use builtin engine')
      const call = agentNet.callsById.get(String(row.call_id))
      assert.ok(call && call.operation === 'rewrite', 'new schema-9 revision_jobs missing matching agent_calls')
      assert.equal(call.actor, String(row.actor), 'rewrite agent_calls actor disagrees with job')
      assert.equal(call.request_key, String(row.request_key), 'rewrite agent_calls key disagrees with job')
      assert.equal(call.grant_id, row.grant_id === null ? null : String(row.grant_id), 'rewrite agent_calls grant disagrees with job')
      assert.equal(call.request_digest, String(row.request_digest), 'rewrite agent_calls digest disagrees with job')
      assert.equal(call.epoch, Number(row.epoch), 'rewrite agent_calls epoch disagrees with job')
      if (state === 'ready') {
        assert.equal(call.output_digest, sha(JSON.stringify({ replacement: String(replacement) })),
          'ready rewrite agent_calls output_digest disagrees with cached replacement')
      }
    }
    if (plan) {
      assert.ok(plan.mode === 'rewrite' && plan.task === row.task && plan.grant_id === row.grant_id &&
        plan.epoch === row.epoch && plan.request_digest === row.request_digest, 'invalid generation binding')
      assert.notEqual(state, 'completed')
      if (plan.value_digest === null) assert.equal(state, 'failed')
      else if (plan.value_digest !== '') {
        assert.equal(state, 'ready')
        assert.equal(plan.value_digest, fingerprint(row.engine, replacement), 'preview content changed')
      } else {
        assert.notEqual(state, 'ready', 'empty-digest preview cannot bind a ready job')
        if (plan.expires === 0) assert.equal(state, 'failed', 'zero-expiry empty-digest preview must bind a failed job')
      }
    }
    assertActorAuthorizedForTask(
      db, taskOwners, taskEpochs, String(row.actor), String(row.task),
      row.grant_id, row.request_key, row.request_digest, Number(row.epoch), 'job',
    )
    const applied = delivered.get(String(row.call_id))
    assert.equal(applied !== undefined, state === 'completed', 'revision and generation disagree')
    return {
      binding: fingerprint(binding),
      state,
      linked: !preview || !!plan || recoveryCallIds.has(String(row.call_id)) || applied !== undefined,
      hasExpected: typeof row.expected === 'string' && row.expected.length > 0,
      valueHash: state === 'ready' ? fingerprint(row.engine, replacement) : applied ?? null,
    }
  })
}

// Observations can span several transitions. Only the state and its temporary
// replacement may change. A ready value must equal the text actually delivered.
function verifyJobHistory(before: Baseline, jobs: Baseline['jobs']) {
  assert.equal(before.jobs.length, before.counts.revision_jobs)
  // After expiry a previously observed attempt may lose its preview. A new
  // attempt needs a matching preview, cancellation marker or delivery, plus expected head.
  for (const job of jobs.slice(before.jobs.length)) {
    assert.ok(job.linked, 'unattested generation')
    assert.ok(job.hasExpected, 'new generation job missing expected version')
  }
  for (const [i, prior] of before.jobs.entries()) {
    const next = jobs[i]
    assert.ok(next && next.binding === prior.binding, 'generation missing or rebound')
    if (prior.hasExpected === true) assert.ok(next.hasExpected, 'existing generation job lost expected version')
    if (prior.state === next.state) assert.equal(next.valueHash, prior.valueHash, 'cached value changed')
    else {
      assert.ok(prior.state === 'processing' ||
        (prior.state === 'unknown' && next.state !== 'processing') ||
        (prior.state === 'ready' && (next.state === 'completed' || next.state === 'failed')),
      'invalid generation transition')
      if (prior.state === 'ready' && next.state === 'completed') {
        assert.equal(next.valueHash, prior.valueHash, 'delivery differs from preview')
      }
    }
  }
}

function asAuditFailure(error: unknown): AuditFailure {
  if (error instanceof AuditFailure) return error
  const wrapped = new AuditFailure('audit_conflict', error instanceof Error ? error.message : String(error))
  if (error instanceof Error && error.stack) wrapped.stack = error.stack
  return wrapped
}

export function auditDatabase(db: DatabaseSync, before?: Baseline, options?: AuditOptions) {
  const started = !db.isTransaction
  try {
    if (started) db.exec('BEGIN')
    const journalMode = db.prepare('PRAGMA journal_mode').get()!.journal_mode
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    const siteRows = db.prepare('SELECT id FROM site').all()
    assert.equal(siteRows.length, 1, 'site identity missing or ambiguous')
    const siteId = String(siteRows[0]!.id)
    const taskOwners = new Map<string, string>()
    const taskEpochs: Record<string, number> = {}
    const taskHelpers: Record<string, string> = {}
    for (const row of db.prepare("SELECT t.id taskId, t.owner, coalesce(a.epoch, 0) epoch, coalesce(a.helper, 'writer') helper FROM tasks t LEFT JOIN assistants a ON a.task=t.id ORDER BY t.id").iterate()) {
      const taskId = String(row.taskId)
      taskOwners.set(taskId, String(row.owner))
      taskEpochs[taskId] = Number(row.epoch)
      taskHelpers[taskId] = String(row.helper)
    }
    const sessionLookup = readSessionState(db)
    const { version: schemaVersion, hasRecoveryTable, hasApprovalsTable, summary: previews, records: previewRecords } =
      previewState(db, taskOwners, taskEpochs, sessionLookup)
    const { summary: recovery, callIds: recoveryCallIds } =
      recoveryState(db, schemaVersion, hasRecoveryTable, taskOwners, taskEpochs)
    const agentNet = agentNetworkState(db, schemaVersion, hasApprovalsTable, sessionLookup)
    verifyConsentRevokedPreviews(db, agentNet)
    const beforePendingPreviewByKey = new Map<string, PreviewRecord>()
    for (const p of before?.previewRecords ?? []) {
      if (p.state === 'pending' && typeof p.valueHash === 'string' && p.valueHash.length > 0) {
        beforePendingPreviewByKey.set(p.actor + '\0' + p.keyHash, p)
      }
    }
    const counts: Record<string, number> = {}, hashes: Record<string, string> = {}
    let baselineReceiptCutoffRowid: number | undefined = before?.counts.receipts === 0 ? 0 : undefined
    let baselineProgressCutoffRowid: number | undefined = before?.counts.progress === 0 ? 0 : undefined
    for (const table of tables) {
      if (table === 'messages' || table === 'assistants') continue
      const hash = createHash('sha256')
      let count = 0
      for (const item of db.prepare('SELECT rowid,* FROM ' + table + ' ORDER BY rowid').iterate()) {
        count++
        hash.update(JSON.stringify(item))
        // Verify the byte-for-byte prefix even on tables with appended rows.
        if (table !== 'grants' && table !== 'revision_jobs' && table !== 'sessions' && count === before?.counts[table]) {
          assert.equal(hash.copy().digest('hex'), before.hashes[table], table + ' history changed')
          if (table === 'receipts') baselineReceiptCutoffRowid = Number(item.rowid)
          if (table === 'progress') baselineProgressCutoffRowid = Number(item.rowid)
        }
      }
      if (before && table !== 'grants' && table !== 'revision_jobs' && table !== 'sessions') {
        assert.ok(count >= (before.counts[table] ?? 0), table + ' history shrank')
      }
      counts[table] = count
      hashes[table] = hash.digest('hex')
    }

    // Verify move receipt chain and consecutive progress pairs using exact verified rowid cutoffs
    // (never assuming rowid === count), then reconstruct the baseline messages prefix in memory.
    const { movesByMessage, moves, baselineAssignedByMsg } = verifyMessageMoves(
      db, taskOwners, taskEpochs, before, baselineReceiptCutoffRowid, baselineProgressCutoffRowid,
    )
    {
      const actualHash = createHash('sha256')
      const baselineMsgHash = createHash('sha256')
      const priorMsgCount = before?.counts.messages
      let count = 0
      for (const item of db.prepare('SELECT rowid,* FROM messages ORDER BY rowid').iterate()) {
        count++
        actualHash.update(JSON.stringify(item))
        if (before && priorMsgCount !== undefined && count <= priorMsgCount) {
          const msgId = String(item.id)
          const restored = baselineAssignedByMsg.has(msgId)
            ? { ...item, assigned: baselineAssignedByMsg.get(msgId)! }
            : item
          baselineMsgHash.update(JSON.stringify(restored))
          if (count === priorMsgCount) {
            assert.equal(baselineMsgHash.copy().digest('hex'), before.hashes.messages, 'messages history changed')
          }
        }
      }
      if (before && priorMsgCount !== undefined) {
        assert.ok(count >= priorMsgCount, 'messages history shrank')
      }
      counts.messages = count
      hashes.messages = actualHash.digest('hex')
    }
    const assistantTasks: string[] = []
    {
      const actualHash = createHash('sha256')
      const baselineAsstHash = createHash('sha256')
      const priorAsstCount = before?.counts.assistants
      let count = 0
      for (const item of db.prepare('SELECT rowid,* FROM assistants ORDER BY rowid').iterate()) {
        count++
        const tid = String(item.task)
        const h = String(item.helper)
        const ep = Number(item.epoch)
        assert.ok(h === 'writer' || h === 'reader' || h === 'none', 'invalid assistant helper')
        assert.ok(Number.isInteger(ep) && ep >= 0, 'invalid assistant epoch')
        assistantTasks.push(tid)
        actualHash.update(JSON.stringify(item))
        if (before && priorAsstCount !== undefined && count <= priorAsstCount) {
          if (
            before.taskEpochs &&
            before.taskHelpers &&
            Object.prototype.hasOwnProperty.call(before.taskEpochs, tid) &&
            Object.prototype.hasOwnProperty.call(before.taskHelpers, tid)
          ) {
            const bEp = before.taskEpochs[tid]!
            const bH = before.taskHelpers[tid]!
            assert.ok(ep >= bEp, 'task assistant epoch regressed')
            if (ep === bEp) assert.equal(h, bH, 'task assistant helper changed without epoch increment')
            baselineAsstHash.update(JSON.stringify({ ...item, helper: bH, epoch: bEp }))
          } else {
            baselineAsstHash.update(JSON.stringify(item))
          }
          if (count === priorAsstCount) {
            assert.equal(baselineAsstHash.copy().digest('hex'), before.hashes.assistants, 'assistants history changed')
          }
        }
      }
      if (before && priorAsstCount !== undefined) {
        assert.ok(count >= priorAsstCount, 'assistants history shrank')
      }
      if (before?.taskEpochs) {
        for (const [tid, bEp] of Object.entries(before.taskEpochs)) {
          const aEp = taskEpochs[tid]
          assert.ok(typeof aEp === 'number' && aEp >= bEp, 'task assistant epoch regressed')
          if (aEp === bEp && before.taskHelpers && Object.prototype.hasOwnProperty.call(before.taskHelpers, tid)) {
            assert.equal(taskHelpers[tid], before.taskHelpers[tid], 'task assistant helper changed without epoch increment')
          }
        }
      }
      counts.assistants = count
      hashes.assistants = actualHash.digest('hex')
    }
    const deniedBefore = new Set(before?.grants.filter(g => g.revoked).map(g => g.idHash))
    const baselineEpochByTask = before ? baselineEpochMap(before, taskEpochs) : undefined
    const count = (from: string) => Number(db.prepare('SELECT count(*) n FROM ' + from).get()!.n)
    const grantAuthStmt = db.prepare(`SELECT g.owner, g.helper, g.task, g.permission, g.request_key, g.source_digest, g.expires, p.epoch, p.state
      FROM grants g LEFT JOIN approvals p ON p.grant_id=g.id WHERE g.id=?`)
    const draftActionByReceipt = db.prepare(`SELECT a.task, a.version, a.generation, a.reply, a.expected,
      m.text replyText, m.author replyAuthor, m.created replyCreated, m.addition replyAddition, m.kind replyKind, m.owner replyOwner, m.task replyTask
      FROM draft_actions a JOIN messages m ON m.id=a.reply WHERE a.receipt=?`)
    const versionNumberStmt = db.prepare('SELECT number FROM versions WHERE id=? AND task=?')
    const versions = db.prepare(`SELECT v.task taskId,v.id versionId,v.number,v.base,v.message messageId,
        m.author,t.owner,t.title,f.file_id fileId,f.note_id noteId,f.filename,f.note,
        CAST(v.body AS BLOB) bytes,v.body,r.rowid receiptRowid,r.id receiptId,r.operation,r.request_key,r.request_digest,r.grant_id,
        m.text msgText,m.addition msgAddition,m.created msgCreated,base.body baseBody,base.number baseNumber,base.message baseMessageId,baseFile.file_id baseFileId
      FROM versions v JOIN tasks t ON t.id=v.task JOIN files f ON f.version=v.id
      JOIN messages m ON m.id=v.message AND m.task=t.id AND m.owner=t.owner
      JOIN receipts r ON r.version=v.id AND r.message=m.id AND r.task=t.id AND r.actor=m.author
      LEFT JOIN versions base ON base.id=v.base AND base.task=t.id
      LEFT JOIN files baseFile ON baseFile.version=v.base
      WHERE (v.number=1 AND v.base IS NULL AND r.operation='submit' AND m.kind='organize')
        OR (v.number>1 AND base.number<v.number AND m.kind=r.operation)
      ORDER BY v.rowid`).all().map(({ bytes, note, filename, title, body, receiptRowid, operation, request_key, request_digest, grant_id, msgText, msgAddition, msgCreated, baseBody, baseNumber, baseMessageId, baseFileId, ...row }) => {
        assert.ok(bytes instanceof Uint8Array)
        if (agentNet && !agentNet.historyReceiptIds.has(String(row.receiptId))) {
          const rcId = String(row.receiptId)
          const taskIdStr = String(row.taskId)
          const op = String(operation)
          const reqDigest = String(request_digest)
          const reqKey = String(request_key)
          const call = agentNet.callsByReceipt.get(rcId)
          const curEpoch = taskEpochs[taskIdStr] ?? 0
          const isPostBaseline = before !== undefined && baselineReceiptCutoffRowid !== undefined && Number(receiptRowid) > baselineReceiptCutoffRowid
          if (op === 'submit') {
            assert.ok(validDraftText(String(title), 120), 'new submit title invalid')
            assert.ok(validDraftText(String(body), 8000), 'new submit body invalid')
            assert.equal(msgAddition, null, 'new submit message must not carry addition')
            const saveDigest = fingerprint('save', String(title), String(msgText))
            if (reqDigest === saveDigest) {
              assert.equal(grant_id, null, 'literal save submit cannot use delegated grant')
              assert.equal(String(row.author), String(row.owner), 'literal save submit actor must be task owner')
              assert.equal(String(body), String(msgText), 'literal save submit body disagrees with message text')
              assert.equal(call, undefined, 'literal save submit must not bind agent_calls')
              assert.equal(agentNet.callsByActorKey.get(String(row.author) + '\0' + reqKey), undefined,
                'literal save submit must not create agent_calls row')
            } else {
              assert.equal(reqDigest, sha(String(msgText)), 'new organize submit request_digest mismatch')
              assert.ok(call && call.operation === 'organize' && call.state === 'completed',
                'new organize submit missing completed agent_calls')
              assert.equal(call.epoch, 0, 'organize agent_calls epoch must be 0')
              assert.equal(call.context_digest, sha(JSON.stringify({ operation: 'organize', text: String(msgText) })),
                'organize agent_calls context_digest mismatch')
              assert.equal(call.output_digest, sha(JSON.stringify({ title: String(title), body: String(body) })),
                'organize agent_calls output_digest mismatch')
              if (grant_id === null) {
                assert.equal(String(row.author), String(row.owner), 'owner organize submit actor mismatch')
              } else {
                const gRow = grantAuthStmt.get(String(grant_id))
                assert.ok(gRow, 'new delegated submit missing grant row')
                assert.equal(String(gRow.owner), String(row.owner), 'delegated submit grant owner mismatch')
                assert.equal(String(gRow.helper), String(row.author), 'delegated submit grant helper mismatch')
                assert.ok(gRow.task === null || String(gRow.task) === taskIdStr, 'delegated submit grant task mismatch')
                assert.equal(String(gRow.permission), 'submit', 'delegated submit grant permission mismatch')
                assert.equal(String(gRow.request_key), reqKey, 'delegated submit grant request_key mismatch')
                assert.equal(String(gRow.source_digest), 'v1:' + fingerprint('agent-network-v1', 'submit', reqDigest),
                  'new delegated submit grant source_digest mismatch')
                assert.ok(Number(gRow.expires) > Number(msgCreated), 'new delegated submit grant expired before commit')
                if (gRow.state !== null) assert.equal(String(gRow.state), 'approved', 'delegated submit grant not approved')
                if (isPostBaseline) assert.ok(!deniedBefore.has(sha(String(grant_id))), 'added submit used baseline-revoked grant')
              }
            }
          } else if (op === 'continue') {
            assert.ok(validDraftText(String(body), 8000), 'new continue delivered body invalid')
            assert.notEqual(String(body), String(baseBody), 'new continue produced unchanged body')
            assert.equal(msgAddition, null, 'new continue message must not carry addition')
            const da = draftActionByReceipt.get(rcId)
            assert.ok(da, 'new continue missing draft_actions row')
            assert.equal(String(da.task), taskIdStr, 'continue draft_actions task mismatch')
            assert.equal(String(da.version), String(row.versionId), 'continue draft_actions version mismatch')
            assert.equal(da.generation, null, 'continue draft_actions generation must be null')
            assert.ok(typeof da.expected === 'string' && da.expected.length > 0, 'continue draft_actions missing expected version')
            const expVer = versionNumberStmt.get(da.expected, taskIdStr)
            assert.ok(expVer && Number(expVer.number) === Number(row.number) - 1, 'continue expected version is not prior head')
            assert.equal(String(da.replyKind), 'reply', 'continue reply kind mismatch')
            assert.equal(String(da.replyTask), taskIdStr, 'continue reply task mismatch')
            assert.equal(String(da.replyOwner), String(row.owner), 'continue reply owner mismatch')
            assert.equal(da.replyAddition, null, 'continue reply must not carry addition')
            assert.equal(Number(da.replyCreated), Number(msgCreated), 'continue reply timestamp mismatch')
            assert.equal(String(da.replyText), '已按要求续写，另存为 V' + row.number + '。', 'continue reply text mismatch')
            const repAuthor = String(da.replyAuthor)
            assert.ok(repAuthor === 'writer' || repAuthor === 'reader' || repAuthor === 'none', 'invalid continue reply author')
            const expectedDigest = fingerprint('continue', row.taskId, row.base, baseFileId, baseMessageId, da.expected, String(msgText))
            assert.equal(reqDigest, expectedDigest, 'new continue request_digest mismatch')
            assert.ok(call && call.operation === 'continue' && call.state === 'completed',
              'new continue missing completed agent_calls')
            assert.ok(Number.isInteger(call.epoch) && call.epoch >= 0 && call.epoch <= curEpoch, 'continue agent_calls epoch out of range')
            if (call.expires !== null) {
              assert.ok(Number(msgCreated) < call.expires, 'continue committed after preview expiry')
            }
            const outDigest = sha(JSON.stringify({ body: String(body) }))
            assert.equal(call.context_digest, sha(JSON.stringify({ operation: 'continue', body: String(baseBody), instruction: String(msgText) })),
              'continue agent_calls context_digest mismatch')
            assert.equal(call.output_digest, outDigest,
              'continue agent_calls output_digest mismatch')
            if (isPostBaseline) {
              const minEpoch = baselineEpochByTask?.get(taskIdStr) ?? 0
              assert.ok(call.epoch >= minEpoch && call.epoch <= curEpoch, 'added continue epoch outside baseline window')
            }
            if (grant_id !== null) {
              assert.equal(repAuthor, String(row.author), 'delegated continue reply author mismatch')
              const gRow = grantAuthStmt.get(String(grant_id))
              assert.ok(gRow && gRow.state === 'approved', 'new delegated continue grant not approved')
              assert.equal(String(gRow.owner), String(row.owner), 'delegated continue grant owner mismatch')
              assert.equal(String(gRow.helper), String(row.author), 'delegated continue grant helper mismatch')
              assert.equal(String(gRow.task), taskIdStr, 'delegated continue grant task mismatch')
              assert.equal(String(gRow.permission), 'continue', 'delegated continue grant permission mismatch')
              assert.equal(String(gRow.request_key), reqKey, 'delegated continue grant request_key mismatch')
              assert.equal(String(gRow.source_digest), 'v1:' + fingerprint('agent-network-v1', 'continue', reqDigest),
                'new delegated continue grant source_digest mismatch')
              assert.ok(Number(gRow.expires) > Number(msgCreated), 'new delegated continue grant expired before commit')
              assert.equal(Number(gRow.epoch), call.epoch, 'delegated continue agent_calls epoch disagrees with grant epoch')
              if (isPostBaseline) assert.ok(!deniedBefore.has(sha(String(grant_id))), 'added continue used baseline-revoked grant')
              verifyDelegatedDeliveryApproval(agentNet, call, {
                expectedPreviewId: call.preview_id,
                base: String(row.base),
                expected: String(da.expected),
                instruction: String(msgText),
                start: null,
                end: null,
                createdAt: Number(msgCreated),
                baseBody: String(baseBody),
                deliveredBody: String(body),
                outputDigest: outDigest,
              })
            } else {
              assert.equal(String(row.author), String(row.owner), 'owner continue actor must be task owner')
              if (call.epoch === curEpoch || curEpoch === 0) {
                assert.equal(repAuthor, taskHelpers[taskIdStr], 'owner continue reply author disagrees with task assistant')
              } else if (isPostBaseline && before?.taskEpochs?.[taskIdStr] === call.epoch && typeof before.taskHelpers?.[taskIdStr] === 'string') {
                assert.equal(repAuthor, before.taskHelpers[taskIdStr], 'added owner continue reply author disagrees with baseline assistant')
              }
              if (call.session_digest.includes(':')) {
                const [, scopeSeg] = call.session_digest.split(':')
                assert.equal(scopeSeg, sha(JSON.stringify([row.taskId, row.base, da.expected])),
                  'owner continue 2-segment session_digest scope mismatch')
              }
            }
          } else if (op === 'shorten') {
            assert.ok(validDraftText(String(body), 8000), 'new shorten delivered body invalid')
            assert.notEqual(String(body), String(baseBody), 'new shorten produced unchanged body')
            assert.ok(String(body).length < String(baseBody).length, 'new shorten body must be strictly shorter than base body')
            assert.equal(Number(baseNumber), Number(row.number) - 1, 'new shorten base must be prior latest version')
            assert.equal(msgAddition, null, 'new shorten message must not carry addition')
            const da = draftActionByReceipt.get(rcId)
            assert.ok(da, 'new shorten missing draft_actions row')
            assert.equal(String(da.task), taskIdStr, 'shorten draft_actions task mismatch')
            assert.equal(String(da.version), String(row.versionId), 'shorten draft_actions version mismatch')
            assert.equal(da.generation, null, 'shorten draft_actions generation must be null')
            assert.equal(da.expected, null, 'shorten draft_actions expected must be null')
            assert.equal(String(da.replyKind), 'reply', 'shorten reply kind mismatch')
            assert.equal(String(da.replyTask), taskIdStr, 'shorten reply task mismatch')
            assert.equal(String(da.replyOwner), String(row.owner), 'shorten reply owner mismatch')
            assert.equal(da.replyAddition, null, 'shorten reply must not carry addition')
            assert.equal(Number(da.replyCreated), Number(msgCreated), 'shorten reply timestamp mismatch')
            assert.equal(String(da.replyText), '已缩短文稿，另存为 V' + row.number + '。', 'shorten reply text mismatch')
            const repAuthor = String(da.replyAuthor)
            assert.ok(repAuthor === 'writer' || repAuthor === 'reader' || repAuthor === 'none', 'invalid shorten reply author')
            const expectedDigest = fingerprint('shorten', row.taskId, row.base, String(msgText), null)
            assert.equal(reqDigest, expectedDigest, 'new shorten request_digest mismatch')
            assert.ok(call && call.operation === 'shorten' && call.state === 'completed',
              'new shorten missing completed agent_calls')
            assert.ok(Number.isInteger(call.epoch) && call.epoch >= 0 && call.epoch <= curEpoch, 'shorten agent_calls epoch out of range')
            if (call.expires !== null) {
              assert.ok(Number(msgCreated) < call.expires, 'shorten committed after preview expiry')
            }
            const outDigest = sha(JSON.stringify({ body: String(body) }))
            assert.equal(call.context_digest, sha(JSON.stringify({ operation: 'shorten', body: String(baseBody), instruction: String(msgText) })),
              'shorten agent_calls context_digest mismatch')
            assert.equal(call.output_digest, outDigest,
              'shorten agent_calls output_digest mismatch')
            if (isPostBaseline) {
              const minEpoch = baselineEpochByTask?.get(taskIdStr) ?? 0
              assert.ok(call.epoch >= minEpoch && call.epoch <= curEpoch, 'added shorten epoch outside baseline window')
            }
            if (grant_id !== null) {
              assert.equal(repAuthor, String(row.author), 'delegated shorten reply author mismatch')
              const gRow = grantAuthStmt.get(String(grant_id))
              assert.ok(gRow && gRow.state === 'approved', 'new delegated shorten grant not approved')
              assert.equal(String(gRow.owner), String(row.owner), 'delegated shorten grant owner mismatch')
              assert.equal(String(gRow.helper), String(row.author), 'delegated shorten grant helper mismatch')
              assert.equal(String(gRow.task), taskIdStr, 'delegated shorten grant task mismatch')
              assert.equal(String(gRow.permission), 'shorten', 'delegated shorten grant permission mismatch')
              assert.equal(String(gRow.request_key), reqKey, 'delegated shorten grant request_key mismatch')
              assert.equal(String(gRow.source_digest), 'v1:' + fingerprint('agent-network-v1', 'shorten', reqDigest),
                'new delegated shorten grant source_digest mismatch')
              assert.ok(Number(gRow.expires) > Number(msgCreated), 'new delegated shorten grant expired before commit')
              assert.equal(Number(gRow.epoch), call.epoch, 'delegated shorten agent_calls epoch disagrees with grant epoch')
              if (isPostBaseline) assert.ok(!deniedBefore.has(sha(String(grant_id))), 'added shorten used baseline-revoked grant')
              verifyDelegatedDeliveryApproval(agentNet, call, {
                expectedPreviewId: call.preview_id,
                base: String(row.base),
                expected: String(row.base),
                instruction: String(msgText),
                start: null,
                end: null,
                createdAt: Number(msgCreated),
                baseBody: String(baseBody),
                deliveredBody: String(body),
                outputDigest: outDigest,
              })
            } else {
              assert.equal(String(row.author), String(row.owner), 'owner shorten actor must be task owner')
              if (call.epoch === curEpoch || curEpoch === 0) {
                assert.equal(repAuthor, taskHelpers[taskIdStr], 'owner shorten reply author disagrees with task assistant')
              } else if (isPostBaseline && before?.taskEpochs?.[taskIdStr] === call.epoch && typeof before.taskHelpers?.[taskIdStr] === 'string') {
                assert.equal(repAuthor, before.taskHelpers[taskIdStr], 'added owner shorten reply author disagrees with baseline assistant')
              }
              if (call.session_digest.includes(':')) {
                const [, scopeSeg] = call.session_digest.split(':')
                assert.equal(scopeSeg, sha(JSON.stringify([row.taskId, row.base, row.base])),
                  'owner shorten 2-segment session_digest scope mismatch')
              }
            }
          } else if (op === 'append') {
            assert.equal(call, undefined, 'literal append must not bind agent_calls')
          }
        }
        return { ...row, bytes: bytes.length, bodyHash: sha(bytes), noteHash: sha(String(note)), nameHash: sha(String(filename)) }
      })
    assert.equal(versions.length, counts.versions)
    assert.equal(counts.files, counts.versions)
    assert.equal(count(`tasks t WHERE
      (SELECT max(number) FROM versions WHERE task=t.id) IS NOT (SELECT count(*) FROM versions WHERE task=t.id)
      OR (SELECT version FROM progress WHERE task=t.id ORDER BY seq DESC LIMIT 1)
        IS NOT (SELECT id FROM versions WHERE task=t.id ORDER BY number DESC LIMIT 1)`), 0)
    const priorFinalGenByTask = new Map<string, number>()
    const finals = db.prepare(`SELECT a.task taskId,a.version versionId,a.generation,a.receipt receiptId,a.reply replyId,
        a.expected finalExpected,r.rowid finalReceiptRowid,r.actor finalActor,r.request_key finalRequestKey,
        r.grant_id finalGrantId,r.request_digest finalRequestDigest,t.owner finalOwner,v.number finalNumber,
        m.text finalText,m.addition finalAddition,m.created finalCreated,
        reply.text finalReplyText,reply.author finalReplyAuthor,reply.created finalReplyCreated,reply.addition finalReplyAddition,
        coalesce(asst.helper,'writer') currentHelper,coalesce(asst.epoch,0) currentEpoch
      FROM draft_actions a JOIN receipts r ON a.receipt=r.id AND a.task=r.task AND r.operation='finalize' AND r.version IS NULL
      JOIN versions v ON v.id=a.version AND v.task=a.task JOIN tasks t ON t.id=a.task
      LEFT JOIN assistants asst ON asst.task=t.id
      JOIN messages m ON m.id=r.message AND m.task=t.id AND m.owner=t.owner AND m.kind='finalize' AND m.author=r.actor
      JOIN messages reply ON reply.id=a.reply AND reply.task=t.id AND reply.owner=t.owner AND reply.kind='reply'
      WHERE a.generation IS NOT NULL ORDER BY r.rowid`).all().map(({
        finalExpected, finalReceiptRowid, finalActor, finalRequestKey, finalGrantId, finalRequestDigest,
        finalOwner, finalNumber, finalText, finalAddition, finalCreated,
        finalReplyText, finalReplyAuthor, finalReplyCreated, finalReplyAddition,
        currentHelper, currentEpoch, ...row
      }) => {
        const taskIdStr = String(row.taskId)
        const rcId = String(row.receiptId)
        const priorGen = priorFinalGenByTask.get(taskIdStr) ?? 0
        const gen = Number(row.generation)
        assert.ok(Number.isInteger(gen) && gen === priorGen + 1, 'finalize generation sequence mismatch')
        priorFinalGenByTask.set(taskIdStr, gen)
        assert.equal(finalExpected, null, 'finalize draft_actions.expected must be null')
        assert.equal(finalAddition, null, 'finalize request message must not carry addition')
        assert.equal(finalReplyAddition, null, 'finalize reply message must not carry addition')
        assert.equal(Number(finalReplyCreated), Number(finalCreated), 'finalize reply timestamp disagrees with request')
        assert.equal(String(finalReplyText), '已把 V' + Number(finalNumber) + ' 标为定稿。', 'finalize reply text disagrees with version')
        const repAuthor = String(finalReplyAuthor)
        assert.ok(repAuthor === 'writer' || repAuthor === 'reader' || repAuthor === 'none', 'invalid finalize reply author')
        const expectedDigest = fingerprint('finalize', taskIdStr, row.versionId, String(finalText), priorGen)
        assert.equal(String(finalRequestDigest), expectedDigest, 'finalize request_digest mismatch')
        const curEpoch = Number(currentEpoch)
        const isPostBaseline = before !== undefined && baselineReceiptCutoffRowid !== undefined && Number(finalReceiptRowid) > baselineReceiptCutoffRowid
        const isNewSchema9 = Boolean(agentNet && !agentNet.historyReceiptIds.has(rcId))
        if (isNewSchema9) {
          assert.equal(agentNet!.callsByReceipt.get(rcId), undefined, 'finalize must not bind agent_calls')
          assert.equal(agentNet!.callsByActorKey.get(String(finalActor) + '\0' + String(finalRequestKey)), undefined,
            'finalize must not create agent_calls row')
        }
        if (finalGrantId === null) {
          assert.equal(String(finalActor), String(finalOwner), 'owner finalize actor is not task owner')
          if (curEpoch === 0 || (isPostBaseline && before?.taskEpochs?.[taskIdStr] === curEpoch)) {
            assert.equal(repAuthor, String(currentHelper), 'owner finalize reply author disagrees with task assistant')
          }
        } else {
          assert.equal(repAuthor, String(finalActor), 'delegated finalize reply author disagrees with actor')
          const gRow = grantAuthStmt.get(String(finalGrantId))
          assert.ok(gRow && gRow.state === 'approved', 'delegated finalize grant missing or unapproved')
          assert.equal(String(gRow.owner), String(finalOwner), 'delegated finalize grant owner mismatch')
          assert.equal(String(gRow.helper), String(finalActor), 'delegated finalize grant helper mismatch')
          assert.equal(String(gRow.task), taskIdStr, 'delegated finalize grant task mismatch')
          assert.equal(String(gRow.permission), 'finalize', 'delegated finalize grant permission mismatch')
          assert.equal(String(gRow.request_key), String(finalRequestKey), 'delegated finalize grant request_key mismatch')
          assert.ok(Number(gRow.expires) > Number(finalCreated), 'delegated finalize grant expired before commit')
          const gEpoch = Number(gRow.epoch)
          assert.ok(Number.isInteger(gEpoch) && gEpoch >= 0 && gEpoch <= curEpoch, 'delegated finalize grant epoch out of range')
          const expectedSourceDigest = isNewSchema9
            ? 'v1:' + fingerprint('agent-network-v1', 'finalize', expectedDigest)
            : expectedDigest
          assert.equal(String(gRow.source_digest), expectedSourceDigest, 'delegated finalize grant source_digest mismatch')
          if (isPostBaseline) {
            assert.ok(!deniedBefore.has(sha(String(finalGrantId))), 'added finalize used baseline-revoked grant')
            assert.ok(gEpoch >= (baselineEpochByTask?.get(taskIdStr) ?? 0), 'added finalize used stale-epoch grant')
          }
        }
        return { ...row }
      })
    assert.equal(finals.length, count('draft_actions WHERE generation IS NOT NULL'))
    assert.equal(finals.length, count("receipts WHERE operation='finalize'"), 'finalize receipt missing matching draft_actions row')
    assert.equal(finals.length, count("messages WHERE kind='finalize'"), 'finalize message missing matching draft_actions row')
    const delivered = new Map<string, string>()
    const editGrants: EditGrantRecord[] = []
    const nullExpectedCallIds: string[] = []
    const editInternals: EditAuditInternal[] = []
    const edits = db.prepare(`SELECT e.call_id,e.engine,r.id receiptId,r.actor,t.owner taskOwner,r.grant_id,p.epoch grantEpoch,r.task taskId,r.request_key,r.request_digest,r.message messageId,
        e.reply replyId,e.expected expectedLatestVersionId,e.start,e.end,e.excerpt,v.id versionId,v.number,
        b.id baseVersionId,b.body original,f.file_id fileId,f.filename,g.filename deliveredFilename,g.note deliveredNote,m.text,m.created createdAt,
        reply.text replyText,reply.author replyAuthor,coalesce(a.helper,'writer') currentHelper,j.created jobCreated,j.epoch jobEpoch,j.expected jobExpected,v.body
      FROM revisions e JOIN versions v ON v.id=e.version JOIN versions b ON b.task=v.task AND b.id=v.base
      JOIN versions prev ON prev.task=v.task AND prev.id=e.expected AND prev.number=v.number-1
      JOIN tasks t ON t.id=v.task LEFT JOIN assistants a ON a.task=t.id
      JOIN receipts r ON r.version=v.id AND r.operation='revise' AND r.task=t.id AND r.message=v.message
      JOIN files f ON f.version=b.id JOIN files g ON g.version=v.id AND g.filename=f.filename AND g.note=f.note
      JOIN messages m ON m.id=v.message AND m.task=t.id AND m.owner=t.owner
        AND m.kind='revise' AND m.author=r.actor AND m.addition IS NULL
      JOIN messages reply ON reply.id=e.reply AND reply.task=t.id AND reply.owner=t.owner
        AND reply.kind='reply' AND reply.created=m.created AND reply.addition IS NULL
      LEFT JOIN grants gnt ON gnt.id=r.grant_id LEFT JOIN approvals p ON p.grant_id=gnt.id
      LEFT JOIN revision_jobs j ON j.call_id=e.call_id
      WHERE EXISTS (SELECT 1 FROM progress pr WHERE pr.owner=t.owner AND pr.task=t.id AND pr.version=v.id AND pr.updated=m.created)
        AND ((r.grant_id IS NULL AND r.actor=t.owner) OR
        (gnt.helper=r.actor AND gnt.owner=t.owner AND gnt.task=t.id AND gnt.request_key=r.request_key
          AND gnt.permission IN ('revise','request') AND gnt.source_digest=r.request_digest
          AND p.state='approved' AND gnt.expires>m.created))
        AND ((e.engine='direct' AND e.call_id IS NULL) OR
          (e.engine IN ('builtin','model') AND j.engine=e.engine AND j.state='completed'
           AND j.actor=r.actor AND j.task=t.id AND j.request_key=r.request_key AND j.replacement IS NULL
           AND j.request_digest=r.request_digest AND j.grant_id IS r.grant_id
           AND (j.expected=e.expected OR j.expected IS NULL)))
      ORDER BY e.rowid`).all()
      .map(({ call_id, engine, actor, taskOwner, grant_id, grantEpoch, request_key, request_digest, original, excerpt, filename, deliveredFilename, deliveredNote, text, createdAt, replyText, replyAuthor, currentHelper, jobCreated, jobEpoch, jobExpected, body, receiptId, ...row }, idx) => {
        const start = Number(row.start), end = Number(row.end)
        const origStr = String(original), bodyStr = String(body), excerptStr = String(excerpt)
        assert.ok(isValidUtf16Range(origStr, start, end) && origStr.slice(start, end) === excerptStr)
        assert.ok(bodyStr !== origStr && bodyStr.length > origStr.length - (end - start))
        assert.ok(bodyStr.startsWith(origStr.slice(0, start)) && bodyStr.endsWith(origStr.slice(end)))
        const replacementSlice = bodyStr.slice(start, bodyStr.length - (origStr.length - end))
        assert.ok(replacementSlice.trim().length > 0, 'revision produced empty replacement')
        assert.equal(String(replyText), '已修改选中处，另存为 V' + row.number + '。', 'revision reply text disagrees with version')
        assert.ok(replyAuthor === 'writer' || replyAuthor === 'reader' || replyAuthor === 'none', 'invalid revision reply author')
        const valueHash = fingerprint(String(engine), replacementSlice)
        if (call_id) {
          assert.ok(Number(jobCreated) <= Number(createdAt), 'generation job created after revision commit')
          delivered.set(String(call_id), valueHash)
          if (jobExpected === null) nullExpectedCallIds.push(String(call_id))
        }
        const inputHash9 = fingerprint(row.taskId, row.baseVersionId, row.expectedLatestVersionId, row.fileId,
          filename, start, end, excerpt, text)
        const inputHashLiteral = fingerprint(row.taskId, row.baseVersionId, row.expectedLatestVersionId, row.fileId,
          filename, start, end, excerpt, text, true)
        const isLiteralDirect = engine === 'direct' && request_digest === inputHashLiteral
        assert.ok(request_digest === inputHash9 || isLiteralDirect, 'revision request_digest mismatch')
        if (isLiteralDirect) {
          // Literal replace (mode=replace, literal=true): m.text is the exact raw replacement
          // preserving leading/trailing whitespace and newlines verbatim.
          assert.equal(
            bodyStr,
            origStr.slice(0, start) + String(text) + origStr.slice(end),
            'literal direct revision body disagrees with verbatim replacement text',
          )
        }
        const inputHash = isLiteralDirect ? inputHashLiteral : inputHash9
        const keyHash = sha(String(request_key))
        let hasAgentCall = false
        if (agentNet) {
          const rcId = String(receiptId)
          const isHistoricalEdit =
            agentNet.historyReceiptIds.has(rcId) ||
            (call_id !== null && agentNet.historyJobIds.has(String(call_id)))
          if (isHistoricalEdit) {
            assert.equal(agentNet.callsByReceipt.get(rcId), undefined, 'historical revision must not bind agent_calls')
            assert.equal(request_digest, inputHash9, 'historical revision must keep 9-tuple digest')
          } else {
            assert.notEqual(engine, 'builtin', 'new schema-9 revision must not use builtin engine')
            if (engine === 'direct') {
              assert.ok(isLiteralDirect, 'new schema-9 direct revision must use literal=true 10-tuple digest')
              assert.equal(agentNet.callsByReceipt.get(rcId), undefined, 'direct literal revision must not bind agent_calls')
              assert.equal(agentNet.callsByActorKey.get(String(actor) + '\0' + String(request_key)), undefined,
                'direct literal revision must not create agent_calls row')
            } else {
              assert.equal(engine, 'model', 'new schema-9 generated revision must use model engine')
              assert.equal(request_digest, inputHash9, 'rewrite revision must use 9-tuple digest')
              const call = agentNet.callsByReceipt.get(rcId)
              assert.ok(call && call.call_id === String(call_id) && call.operation === 'rewrite' && call.state === 'completed',
                'new schema-9 model rewrite missing matching completed agent_calls')
              assert.equal(call.epoch, Number(jobEpoch), 'rewrite agent_calls epoch mismatch')
              const outDigest = sha(JSON.stringify({ replacement: replacementSlice }))
              assert.equal(call.context_digest, sha(JSON.stringify({ operation: 'rewrite', excerpt: excerptStr, instruction: String(text) })),
                'rewrite agent_calls context_digest mismatch')
              assert.equal(call.output_digest, outDigest,
                'rewrite agent_calls output_digest mismatch')
              if (grant_id !== null) {
                assert.equal(agentNet.agentGrants.get(String(grant_id)), 'rewrite',
                  'new delegated rewrite missing agent_grants entry')
                if (agentNet.approvalsPresent) {
                  const expectedPreviewId = deriveRewritePreviewId(rcId)
                  verifyDelegatedDeliveryApproval(agentNet, call, {
                    expectedPreviewId,
                    base: String(row.baseVersionId),
                    expected: String(row.expectedLatestVersionId),
                    instruction: String(text),
                    start,
                    end,
                    createdAt: Number(createdAt),
                    baseBody: origStr,
                    deliveredBody: bodyStr,
                    outputDigest: outDigest,
                  })
                }
              }
              hasAgentCall = true
            }
          }
        }
        const taskId = String(row.taskId)
        const grantIdHash = grant_id === null ? null : sha(String(grant_id))
        const epochNum = grant_id === null ? null : Number(grantEpoch)
        if (grantIdHash !== null) {
          assert.equal(String(replyAuthor), String(actor), 'delegated revision reply author disagrees with actor')
          assert.ok(typeof epochNum === 'number' && Number.isInteger(epochNum) && epochNum >= 0, 'invalid revision grant epoch')
          assert.ok(epochNum <= (taskEpochs[taskId] ?? 0), 'revision grant epoch exceeds task epoch')
        } else {
          const curEpoch = taskEpochs[taskId] ?? 0
          const hasJobEpoch = call_id !== null
          const jobEpochNum = hasJobEpoch ? Number(jobEpoch) : null
          if (hasJobEpoch) {
            assert.ok(
              jobEpochNum !== null && Number.isInteger(jobEpochNum) && jobEpochNum >= 0 && jobEpochNum <= curEpoch,
              'owner revision job epoch out of range',
            )
          }
          // Prove owner reply author against current assistant only when the task assistant
          // cannot have switched after delivery (epoch=0, job.epoch===currentEpoch, or added
          // after a baseline with unchanged epoch). Post-delivery switches remain valid.
          const assistantProvablyCurrent =
            curEpoch === 0 ||
            (hasJobEpoch && jobEpochNum === curEpoch) ||
            (before !== undefined && idx >= (before.counts.revisions ?? 0) && before.taskEpochs?.[taskId] === curEpoch)
          if (assistantProvablyCurrent) {
            assert.equal(String(replyAuthor), String(currentHelper), 'owner revision reply author disagrees with task assistant')
          } else if (
            before !== undefined && idx >= (before.counts.revisions ?? 0) &&
            hasJobEpoch && before.taskEpochs?.[taskId] === jobEpochNum && typeof before.taskHelpers?.[taskId] === 'string'
          ) {
            assert.equal(String(replyAuthor), before.taskHelpers[taskId], 'added owner revision reply author disagrees with baseline assistant')
          }
        }
        editGrants.push({
          taskId,
          grantIdHash,
          grantEpoch: epochNum,
          callIdHash: call_id === null ? null : sha(String(call_id)),
          replyAuthor: String(replyAuthor),
          engine: String(engine),
          valueHash,
        })
        editInternals.push({
          receiptId: String(receiptId),
          actor: String(actor),
          owner: String(taskOwner),
          taskId,
          baseVersionId: String(row.baseVersionId),
          expectedLatestVersionId: String(row.expectedLatestVersionId),
          fileId: String(row.fileId),
          start,
          end,
          number: Number(row.number),
          keyHash,
          inputHash,
          grantIdHash,
          versionId: String(row.versionId),
          messageId: String(row.messageId),
          replyId: String(row.replyId),
          engine: String(engine) as 'direct' | 'builtin' | 'model',
          callId: call_id === null ? null : String(call_id),
          sourceBodyHash: sha(origStr),
          bodyHash: sha(bodyStr),
          filenameHash: sha(String(deliveredFilename)),
          noteHash: sha(String(deliveredNote)),
          hasAgentCall,
        })
        return { ...row, actor: String(actor), receiptId, inputHash, keyHash, bodyHash: sha(bodyStr) }
      })
    assert.equal(edits.length, counts.revisions)
    assert.equal(edits.length, count("receipts WHERE operation='revise'"),
      'revise receipt missing matching revision row')
    assert.equal(edits.length, count("messages WHERE kind='revise'"),
      'revise message missing matching revision row')
    assert.equal(edits.length, count("versions v JOIN receipts r ON r.version=v.id WHERE r.operation='revise'"),
      'revise version missing matching revision row')
    assert.equal(count('(SELECT actor,request_key FROM receipts GROUP BY actor,request_key HAVING count(*)>1)'), 0,
      'duplicate actor request key in receipts')
    assert.equal(count("revision_jobs j JOIN receipts r ON r.actor=j.actor AND r.request_key=j.request_key AND r.operation<>'revise'"), 0,
      'generation job collides with non-revise receipt')
    const generated = count('revisions WHERE call_id IS NOT NULL')
    assert.equal(generated, count("revision_jobs WHERE state='completed'"))
    const jobs = jobLedger(db, delivered, recoveryCallIds, taskOwners, taskEpochs, agentNet)
    if (before) {
      verifyJobHistory(before, jobs)
      verifyEditGrants(before, editGrants, taskEpochs, taskHelpers)
      verifyPreviewHistory(before, previews, previewRecords, edits, editGrants, taskEpochs, agentNet?.summary, taskOwners)
      verifyRecoveryHistory(before, recovery, previewRecords, edits, editGrants, taskEpochs)
      verifyAgentNetworkHistory(before, agentNet?.summary)
      verifySessionHistory(before, sessionLookup.records, agentNet?.summary, previewRecords)
    }
    const ledger = reviews(db, before, agentNet, movesByMessage, taskEpochs)
    assert.equal(ledger.length, counts.reviews)
    for (const kind of ['review', 'review_reply']) assert.equal(ledger.length, count("messages WHERE kind='" + kind + "'"))
    assert.equal(ledger.length, count("receipts WHERE operation='review'"))
    const grants = db.prepare(`SELECT g.id,g.owner,g.helper,g.task taskId,g.permission,g.revoked,g.expires,g.source_digest,
      g.request_key,p.epoch,p.state FROM grants g LEFT JOIN approvals p ON p.grant_id=g.id ORDER BY g.rowid`).all()
      .map(({ id, request_key, revoked, ...row }) => ({ ...row, revoked, idHash: sha(String(id)),
        keyHash: request_key === null ? null : sha(String(request_key)) }))
    const baseSnapshot = {
      integrity: 'ok' as const, schemaVersion, journalMode, counts, hashes, previews, previewRecords,
      sessionRecords: sessionLookup.records, recovery,
      ...(agentNet ? { agentNetwork: agentNet.summary } : {}),
      editGrants, taskEpochs, taskHelpers, assistantTasks, moves, versions, finals, edits, generated, jobs, reviews: ledger, grants,
    }
    // Check baseline delta / client journal contradictions BEFORE inspecting --legacy-witness
    // so independently provable ledger contradictions always beat witness_invalid and insufficient_evidence.
    // If reconcile() reports insufficient_evidence (e.g. missing grantIdHash on delegated revise),
    // defer throwing until after verifyLegacyWitness() so witness audit_conflict / witness_invalid
    // still takes precedence over insufficient_evidence.
    let journalInsufficient: AuditFailure | undefined
    let legacyJournalProvenance: LegacyJournalProof[] = []
    const journalCoveredReceipts = new Set<string>()
    if (before && options?.journal) {
      try {
        legacyJournalProvenance = reconcile(before as Snapshot, baseSnapshot, options.journal, {
          legacyJournal: options.legacyJournal,
        })
        for (const item of options.journal) {
          if (typeof item.receiptId === 'string' && !('reviewId' in item)) {
            journalCoveredReceipts.add(item.receiptId)
          }
        }
      } catch (error) {
        if (error instanceof AuditFailure && error.category === 'insufficient_evidence') {
          journalInsufficient = error
          for (const item of options.journal) {
            if (typeof item.receiptId === 'string' && !('reviewId' in item)) {
              journalCoveredReceipts.add(item.receiptId)
            }
          }
        } else {
          throw error
        }
      }
    } else if (before && options?.checkDelta) {
      const priorReviews = Array.isArray((before as Partial<Snapshot>).reviews) ? (before as Snapshot).reviews.length : (before.counts.reviews ?? 0)
      const priorEdits = Array.isArray((before as Partial<Snapshot>).edits) ? (before as Snapshot).edits.length : (before.counts.revisions ?? 0)
      delta(before as Snapshot, baseSnapshot, ledger.length - priorReviews, edits.length - priorEdits)
    }
    // Check same-site --legacy-deliveries contradictions BEFORE witness_invalid / insufficient_evidence
    // so concrete factual contradictions always win globally: audit_conflict > witness_invalid > insufficient_evidence.
    const deliveryCheck = inspectLegacyDeliveries(
      siteId,
      editInternals,
      options?.legacyDeliveries,
      options?.invalidDeliveriesOption,
      journalCoveredReceipts,
      new Set(beforePendingPreviewByKey.keys()),
      nullExpectedCallIds,
    )
    // Validate null-expected legacy deliveries via --legacy-witness; defer witness_invalid/insufficient_evidence
    // only after same-site audit_conflict checks have run.
    let witnessedLegacyCalls: string[] = []
    let witnessError: AuditFailure | undefined
    try {
      witnessedLegacyCalls = verifyLegacyWitness(
        db, siteId, nullExpectedCallIds, options?.legacyWitness, options?.invalidWitnessOption,
      )
    } catch (error) {
      if (error instanceof AuditFailure && error.category !== 'audit_conflict') {
        witnessError = error
      } else {
        throw error
      }
    }
    // Global precedence: audit_conflict (already thrown) > witness_invalid > insufficient_evidence.
    if (witnessError?.category === 'witness_invalid') throw witnessError
    if (deliveryCheck.witnessInvalid) throw deliveryCheck.witnessInvalid
    if (journalInsufficient) throw journalInsufficient
    if (deliveryCheck.unwitnessed.length > 0) {
      const witnessedCallSet = new Set(witnessedLegacyCalls)
      const refined = deliveryCheck.unwitnessed.map(item => {
        const match = editInternals.find(e => e.receiptId === item.receiptId)
        if (match?.callId && witnessedCallSet.has(sha(match.callId))) {
          return { ...item, missing: item.missing.filter(m => m !== 'revision_jobs_expected_witness') }
        }
        return item
      })
      throw new AuditFailure(
        'insufficient_evidence',
        'historical delivery in-selection bytes lack independent pre-upgrade --legacy-deliveries witness',
        refined,
      )
    }
    if (witnessError) throw witnessError
    return {
      ...baseSnapshot,
      ...(witnessedLegacyCalls.length > 0 ? { witnessedLegacyCalls } : {}),
      ...(deliveryCheck.witnessedLegacyDeliveries.length > 0 ? { witnessedLegacyDeliveries: deliveryCheck.witnessedLegacyDeliveries } : {}),
      ...(legacyJournalProvenance.length > 0 ? { legacyJournalProvenance } : {}),
    }
  } catch (error) {
    throw asAuditFailure(error)
  } finally { if (started && db.isTransaction) db.exec('ROLLBACK') }
}

export function audit(file: string, before?: Baseline, options?: AuditOptions) {
  const db = new DatabaseSync(file, { readOnly: true, timeout: 5000 })
  try {
    return auditDatabase(db, before, options)
  } finally { db.close() }
}

type Snapshot = {
  integrity: 'ok'
  schemaVersion: number
  journalMode: unknown
  counts: Record<string, number>
  hashes: Record<string, string>
  previews: PreviewSummary
  previewRecords: PreviewRecord[]
  sessionRecords?: SessionRecord[]
  recovery: RecoverySummary
  agentNetwork?: AgentNetworkSummary
  editGrants: EditGrantRecord[]
  taskEpochs: Record<string, number>
  taskHelpers: Record<string, string>
  assistantTasks?: string[]
  moves?: MoveRecord[]
  versions: Record<string, unknown>[]
  finals: Record<string, unknown>[]
  edits: { actor: string, receiptId: unknown, inputHash: string, keyHash: string, bodyHash: string, [key: string]: unknown }[]
  generated: number
  jobs: ReturnType<typeof jobLedger>
  reviews: ReturnType<typeof reviews>
  grants: { idHash: string, keyHash: string | null, revoked: unknown, [key: string]: unknown }[]
  witnessedLegacyCalls?: string[]
  witnessedLegacyDeliveries?: string[]
  legacyJournalProvenance?: LegacyJournalProof[]
}

export type DeltaExtras = {
  moved?: number
  switchedTasks?: ReadonlySet<string>
  assistantDelta?: number
}

export function delta(
  before: Snapshot,
  after: Snapshot,
  accepted: number,
  edits = 0,
  revoked: string[] = [],
  extras?: DeltaExtras,
) {
  try {
    assert.equal(after.journalMode, before.journalMode)
  verifyJobHistory(before, after.jobs)
  verifyEditGrants(before, after.editGrants, after.taskEpochs, after.taskHelpers)
  const taskOwners = new Map<string, string>()
  for (const v of after.versions) {
    if (typeof v.taskId === 'string' && typeof v.owner === 'string') taskOwners.set(v.taskId, v.owner)
  }
  for (const g of after.grants) {
    if (typeof g.taskId === 'string' && typeof g.owner === 'string' && !taskOwners.has(g.taskId)) taskOwners.set(g.taskId, g.owner)
  }
  verifyPreviewHistory(before, after.previews, after.previewRecords, after.edits, after.editGrants, after.taskEpochs, after.agentNetwork, taskOwners)
  verifyRecoveryHistory(before, after.recovery, after.previewRecords, after.edits, after.editGrants, after.taskEpochs)
  verifyAgentNetworkHistory(before, after.agentNetwork)
  verifySessionHistory(before, after.sessionRecords, after.agentNetwork, after.previewRecords)
  const moved = extras?.moved ?? 0
  const switchedCount = extras?.switchedTasks?.size ?? 0
  const assistantDelta = extras?.assistantDelta ?? 0
  assert.ok(Number.isInteger(moved) && moved >= 0, 'invalid moved count')
  assert.ok(Number.isInteger(assistantDelta) && assistantDelta >= 0, 'invalid assistantDelta')
  const unfinished = (s: Snapshot) => s.jobs.filter(job => job.state !== 'completed').length
  const progressed = before.jobs.some((job, i) => after.jobs[i]?.state !== job.state)
  const change: Record<string, number> = {
    reviews: accepted,
    receipts: accepted + edits + moved,
    messages: 2 * (accepted + edits),
    versions: edits,
    files: edits,
    revisions: edits,
    progress: edits + 2 * moved,
    assistants: assistantDelta,
    revision_jobs: after.generated - before.generated + unfinished(after) - unfinished(before),
  }
  assert.ok(after.generated >= before.generated && after.generated - before.generated <= edits)
  for (const table of tables) {
    if (table === 'sessions') continue
    const n = change[table] ?? 0
    assert.equal(after.counts[table]! - before.counts[table]!, n, table)
    const allowedHashChange =
      Boolean(n) ||
      (table === 'revision_jobs' && progressed) ||
      (table === 'grants' && revoked.length > 0) ||
      (table === 'messages' && moved > 0) ||
      (table === 'assistants' && switchedCount > 0)
    if (!allowedHashChange) {
      assert.equal(after.hashes[table], before.hashes[table], table)
    }
  }
  if (Array.isArray(before.moves) && Array.isArray(after.moves)) {
    assert.equal(after.moves.length - before.moves.length, moved, 'moves delta mismatch')
    assert.deepEqual(after.moves.slice(0, before.moves.length), before.moves, 'historical moves changed')
  }
  assert.deepEqual(after.versions.slice(0, before.versions.length), before.versions)
  assert.deepEqual(after.finals, before.finals)
  assert.deepEqual(after.reviews.slice(0, before.reviews.length), before.reviews)
  assert.deepEqual(after.edits.slice(0, before.edits.length), before.edits)
  const changes = new Set(revoked)
  assert.deepEqual(after.grants, before.grants.map(g => {
    if (!changes.delete(g.idHash)) return g
    assert.equal(g.revoked, 0)
    return { ...g, revoked: 1 }
  }))
  assert.equal(changes.size, 0)
  return after
  } catch (error) {
    throw asAuditFailure(error)
  }
}

function isCompleteGrantRecord(g: Record<string, unknown>): boolean {
  return (
    typeof g.idHash === 'string' && SHA256_HEX_RE.test(g.idHash) &&
    typeof g.owner === 'string' &&
    typeof g.helper === 'string' &&
    (g.taskId === null || typeof g.taskId === 'string') &&
    typeof g.permission === 'string' &&
    (g.revoked === 0 || g.revoked === 1) &&
    typeof g.expires === 'number' &&
    (g.source_digest === null || typeof g.source_digest === 'string') &&
    (g.keyHash === null || (typeof g.keyHash === 'string' && SHA256_HEX_RE.test(g.keyHash))) &&
    (g.epoch === null || typeof g.epoch === 'number') &&
    (g.state === null || typeof g.state === 'string')
  )
}

// success.jsonl uses the exact redacted fields in reviews[] and edits[], plus
// grantIdHash (lowercase 64-hex SHA-256 of the raw UTF-8 grantId) on newly added
// delegated task.revise rows (Lead ruling msg_2e2df2783325). Owner revise rows,
// review authorityHash, and {"revoked":"<sha256 of grant ID>"} rows stay unchanged.
// Default mode is strictly fail-closed (missing grantIdHash => insufficient_evidence);
// explicit legacyJournal: true / --legacy-journal may prove omitted legacy rows per
// transaction only via pre-sealed baseline preview/recovery bindings or a provably
// complete pre-run grant inventory with a unique pre-run eligible candidate.
// No ordering assumption across responses. Contradictions always beat insufficient_evidence.
export function reconcile(
  before: Snapshot,
  after: Snapshot,
  journal: Record<string, unknown>[],
  options?: ReconcileOptions,
): LegacyJournalProof[] {
  try {
  const receipts = new Map<unknown, Record<string, unknown>>()
  const revoked: string[] = []
  const movedWitnessByReceipt = new Map<string, MoveRecord>()
  const switchWitnesses: { taskId: string, helper: string, epoch: number }[] = []
  for (const row of journal) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new AuditFailure('audit_conflict', 'invalid journal entry')
    }
    if ('revoked' in row) {
      assert.deepEqual(Object.keys(row), ['revoked'])
      assert.ok(typeof row.revoked === 'string', 'invalid revoked journal entry')
      revoked.push(String(row.revoked))
    } else if ('moved' in row) {
      assert.deepEqual(Object.keys(row).sort(), ['fromTaskId', 'messageId', 'moved', 'targetTaskId'], 'invalid move witness shape')
      assert.ok(
        typeof row.moved === 'string' && typeof row.messageId === 'string' &&
        typeof row.fromTaskId === 'string' && typeof row.targetTaskId === 'string',
        'invalid move witness field types',
      )
      assert.ok(!movedWitnessByReceipt.has(row.moved), 'duplicate move witness receiptId')
      movedWitnessByReceipt.set(row.moved, {
        receiptId: row.moved,
        messageId: row.messageId,
        fromTaskId: row.fromTaskId,
        targetTaskId: row.targetTaskId,
      })
    } else if ('switched' in row) {
      assert.deepEqual(Object.keys(row).sort(), ['epoch', 'helper', 'switched'], 'invalid switch witness shape')
      assert.ok(
        typeof row.switched === 'string' &&
        (row.helper === 'writer' || row.helper === 'reader' || row.helper === 'none') &&
        typeof row.epoch === 'number' && Number.isInteger(row.epoch) && row.epoch >= 1,
        'invalid switch witness fields',
      )
      switchWitnesses.push({ taskId: row.switched, helper: row.helper, epoch: row.epoch })
    } else {
      assert.ok(typeof row.receiptId === 'string')
      assert.ok(!receipts.has(row.receiptId), 'duplicate receiptId in journal')
      receipts.set(row.receiptId, row)
    }
  }
  assert.equal(journal.length, receipts.size + new Set(revoked).size + movedWitnessByReceipt.size + switchWitnesses.length)

  const addedReviews = after.reviews.slice(before.reviews.length)
  for (const row of addedReviews) {
    assert.deepEqual(receipts.get(row.receiptId), row)
    receipts.delete(row.receiptId)
  }

  const priorEditsCount = before.edits.length
  const addedEdits = after.edits.slice(priorEditsCount)
  const missingDelegated: { edit: Snapshot['edits'][number], grantRec: EditGrantRecord }[] = []

  for (let offset = 0; offset < addedEdits.length; offset++) {
    const editIdx = priorEditsCount + offset
    const edit = addedEdits[offset]!
    const grantRec = after.editGrants[editIdx]
    assert.ok(grantRec, 'missing editGrant record for added revision')
    const jRow = receipts.get(edit.receiptId)
    assert.ok(jRow !== undefined, 'missing journal entry for added revision')
    receipts.delete(edit.receiptId)

    const hasGrantIdHash = Object.prototype.hasOwnProperty.call(jRow, 'grantIdHash')
    if (grantRec.grantIdHash === null) {
      // Owner task.revise row: unchanged exact shape, no grantIdHash field.
      assert.deepEqual(jRow, edit)
    } else if (hasGrantIdHash) {
      // Provided grantIdHash is ALWAYS validated strictly (even in --legacy-journal mode).
      const { grantIdHash, ...baseFields } = jRow
      assert.deepEqual(baseFields, edit)
      if (typeof grantIdHash !== 'string' || !SHA256_HEX_RE.test(grantIdHash)) {
        throw new AuditFailure('audit_conflict', 'delegated revise journal row has invalid grantIdHash')
      }
      if (grantIdHash !== grantRec.grantIdHash) {
        throw new AuditFailure('audit_conflict', 'delegated revise journal grantIdHash disagrees with receipt grant')
      }
    } else {
      // Omitted grantIdHash: validate all base fields first so base tampering raises audit_conflict.
      assert.deepEqual(jRow, edit)
      missingDelegated.push({ edit, grantRec })
    }
  }
  assert.equal(receipts.size, 0)

  // Reconcile optional explicit client move witnesses strictly 1-to-1 against added moves.
  const priorMovesCount = Array.isArray(before.moves) ? before.moves.length : 0
  const addedMoves = Array.isArray(after.moves) ? after.moves.slice(priorMovesCount) : []
  if (movedWitnessByReceipt.size > 0 || (Array.isArray(before.moves) && addedMoves.length > 0)) {
    assert.equal(addedMoves.length, movedWitnessByReceipt.size, 'move witness count disagrees with added moves')
    for (const mv of addedMoves) {
      const w = movedWitnessByReceipt.get(mv.receiptId)
      assert.deepEqual(w, mv, 'move witness disagrees with committed move receipt')
      movedWitnessByReceipt.delete(mv.receiptId)
    }
    assert.equal(movedWitnessByReceipt.size, 0, 'unmatched move witness in journal')
  }

  // Reconcile optional explicit client assistant.switch witnesses strictly per task.
  const switchedTasks = new Set<string>()
  let expectedAssistantDelta = 0
  if (switchWitnesses.length > 0) {
    const byTask = new Map<string, { helper: string, epoch: number }[]>()
    for (const sw of switchWitnesses) {
      const list = byTask.get(sw.taskId)
      if (list) list.push({ helper: sw.helper, epoch: sw.epoch })
      else byTask.set(sw.taskId, [{ helper: sw.helper, epoch: sw.epoch }])
    }
    const priorAsstTasks = Array.isArray(before.assistantTasks) ? new Set(before.assistantTasks) : undefined
    for (const [tid, list] of byTask) {
      list.sort((a, b) => a.epoch - b.epoch)
      const startEpoch = before.taskEpochs?.[tid] ?? 0
      let expectedEpoch = startEpoch + 1
      for (const item of list) {
        assert.equal(item.epoch, expectedEpoch, 'switch witness epoch sequence gap or duplicate')
        expectedEpoch++
      }
      const last = list.at(-1)!
      assert.equal(after.taskEpochs[tid], last.epoch, 'switch witness final epoch disagrees with database')
      assert.equal(after.taskHelpers[tid], last.helper, 'switch witness final helper disagrees with database')
      switchedTasks.add(tid)
      if (priorAsstTasks) {
        if (!priorAsstTasks.has(tid)) expectedAssistantDelta++
      } else if (startEpoch === 0) {
        expectedAssistantDelta++
      }
    }
    // Every task whose epoch or helper changed must be covered by switch witnesses.
    for (const tid of new Set([...Object.keys(before.taskEpochs ?? {}), ...Object.keys(after.taskEpochs)])) {
      const bEp = before.taskEpochs?.[tid] ?? 0
      const aEp = after.taskEpochs[tid] ?? 0
      const bH = before.taskHelpers?.[tid] ?? 'writer'
      const aH = after.taskHelpers[tid] ?? 'writer'
      if (bEp !== aEp || bH !== aH) {
        assert.ok(switchedTasks.has(tid), 'unwitnessed assistant switch detected')
      }
    }
  }

  delta(
    before,
    after,
    addedReviews.length,
    addedEdits.length,
    revoked,
    addedMoves.length > 0 || switchedTasks.size > 0
      ? { moved: addedMoves.length, switchedTasks, assistantDelta: expectedAssistantDelta }
      : undefined,
  )

  if (missingDelegated.length === 0) return []
  if (options?.legacyJournal !== true) {
    throw new AuditFailure('insufficient_evidence', 'delegated revise journal row missing grantIdHash')
  }

  const completeGrantInventory =
    Array.isArray(before.grants) &&
    typeof before.counts?.grants === 'number' &&
    before.grants.length === before.counts.grants &&
    after.counts.grants === before.counts.grants &&
    before.grants.every(g => isCompleteGrantRecord(g as Record<string, unknown>))
  const baselineEpochByTask = baselineEpochMap(before, after.taskEpochs)
  const taskOwnerByTask = new Map<string, string>()
  for (const v of after.versions) {
    if (typeof v.taskId === 'string' && typeof v.owner === 'string') {
      taskOwnerByTask.set(v.taskId, v.owner)
    }
  }

  const provenance: LegacyJournalProof[] = []
  let unresolved = false
  for (const { edit, grantRec } of missingDelegated) {
    // Proof A1: pre-sealed baseline preview binding (pending / generating / unknown).
    const priorPreview = Array.isArray(before.previewRecords)
      ? before.previewRecords.find(p => p.actor === edit.actor && p.keyHash === edit.keyHash)
      : undefined
    if (
      priorPreview &&
      (priorPreview.state === 'pending' || priorPreview.state === 'generating' || priorPreview.state === 'unknown') &&
      priorPreview.taskId === grantRec.taskId &&
      priorPreview.inputHash === edit.inputHash &&
      typeof priorPreview.grantIdHash === 'string' &&
      SHA256_HEX_RE.test(priorPreview.grantIdHash)
    ) {
      if (priorPreview.grantIdHash !== grantRec.grantIdHash) {
        throw new AuditFailure('audit_conflict', 'delivered grant disagrees with baseline preview binding')
      }
      provenance.push({ receiptId: String(edit.receiptId), basis: 'baseline_preview_binding' })
      continue
    }
    // Proof A2: pre-sealed baseline recovery binding (migrated schema 6/7 pending job).
    const priorRecovery = before.recovery?.present && Array.isArray(before.recovery.records)
      ? before.recovery.records.find(r => r.actor === edit.actor && r.keyHash === edit.keyHash)
      : undefined
    if (
      priorRecovery &&
      priorRecovery.taskId === grantRec.taskId &&
      priorRecovery.inputHash === edit.inputHash &&
      typeof priorRecovery.grantIdHash === 'string' &&
      SHA256_HEX_RE.test(priorRecovery.grantIdHash)
    ) {
      if (priorRecovery.grantIdHash !== grantRec.grantIdHash) {
        throw new AuditFailure('audit_conflict', 'delivered grant disagrees with baseline recovery binding')
      }
      provenance.push({ receiptId: String(edit.receiptId), basis: 'baseline_recovery_binding' })
      continue
    }
    // Proof B: complete pre-run grant inventory + immutable pre-run constraints uniquely
    // identify the ONLY eligible grant (never using post-delivery revocations or current receipt).
    const taskOwner = taskOwnerByTask.get(grantRec.taskId)
    if (!completeGrantInventory || !taskOwner) {
      unresolved = true
      continue
    }
    const minEpoch = baselineEpochByTask.get(grantRec.taskId) ?? 0
    const maxEpoch = after.taskEpochs[grantRec.taskId] ?? 0
    const candidates = before.grants.filter(g =>
      g.revoked === 0 &&
      g.state === 'approved' &&
      g.owner === taskOwner &&
      g.helper === edit.actor &&
      g.taskId === grantRec.taskId &&
      (g.permission === 'revise' || g.permission === 'request') &&
      g.keyHash === edit.keyHash &&
      g.source_digest === edit.inputHash &&
      typeof g.epoch === 'number' && g.epoch >= minEpoch && g.epoch <= maxEpoch,
    )
    if (candidates.length === 0) {
      throw new AuditFailure('audit_conflict', 'no baseline-eligible grant matches added delegated revision')
    }
    if (candidates.length === 1) {
      if (candidates[0]!.idHash !== grantRec.grantIdHash) {
        throw new AuditFailure('audit_conflict', 'delivered grant disagrees with unique baseline-eligible grant')
      }
      provenance.push({ receiptId: String(edit.receiptId), basis: 'baseline_unique_grant' })
      continue
    }
    unresolved = true
  }
  if (unresolved) {
    throw new AuditFailure('insufficient_evidence', 'legacy journal cannot uniquely prove delegated revise grant')
  }
  return provenance
  } catch (error) {
    throw asAuditFailure(error)
  }
}

function isMain() {
  const entry = process.argv[1]
  if (!entry) return false
  try { return import.meta.url === pathToFileURL(realpathSync(resolve(entry))).href }
  catch { return import.meta.url === pathToFileURL(resolve(entry)).href }
}

function parseCliArgs(argv: readonly string[]) {
  const positional: string[] = []
  let legacyWitness: string | undefined
  let invalidWitnessOption = false
  let legacyDeliveries: string | undefined
  let invalidDeliveriesOption = false
  let legacyJournal = false
  let historyOnly = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (arg === '--legacy-witness') {
      if (legacyWitness !== undefined || invalidWitnessOption || i + 1 >= argv.length) {
        invalidWitnessOption = true
        if (i + 1 < argv.length) i++
      } else {
        legacyWitness = argv[++i]!
      }
    } else if (arg.startsWith('--legacy-witness=')) {
      if (legacyWitness !== undefined || invalidWitnessOption) {
        invalidWitnessOption = true
      } else {
        legacyWitness = arg.slice('--legacy-witness='.length)
      }
    } else if (arg === '--legacy-deliveries') {
      if (legacyDeliveries !== undefined || invalidDeliveriesOption || i + 1 >= argv.length) {
        invalidDeliveriesOption = true
        if (i + 1 < argv.length) i++
      } else {
        legacyDeliveries = argv[++i]!
      }
    } else if (arg.startsWith('--legacy-deliveries=')) {
      if (legacyDeliveries !== undefined || invalidDeliveriesOption) {
        invalidDeliveriesOption = true
      } else {
        legacyDeliveries = arg.slice('--legacy-deliveries='.length)
      }
    } else if (arg === '--legacy-journal') {
      if (legacyJournal) invalidWitnessOption = true
      else legacyJournal = true
    } else if (arg === '--history-only') {
      if (historyOnly) invalidWitnessOption = true
      else historyOnly = true
    } else if (arg.startsWith('--')) {
      throw new AuditFailure('witness_invalid', 'unknown cli option')
    } else {
      positional.push(arg)
    }
  }
  if (positional.length < 1 || positional.length > 3) {
    throw Error('Usage: node tests/b043-audit.ts <site.sqlite> [before.json [success.jsonl]] [--history-only] [--legacy-journal] [--legacy-witness <schema4-or-5.sqlite>] [--legacy-deliveries <sealed.jsonl>]')
  }
  if (historyOnly && (!positional[1] || positional[2])) {
    throw new AuditFailure('witness_invalid', '--history-only requires before.json without success.jsonl')
  }
  return {
    file: positional[0]!, baseline: positional[1], journal: positional[2],
    legacyWitness, invalidWitnessOption, legacyDeliveries, invalidDeliveriesOption, legacyJournal, historyOnly,
  }
}

if (isMain()) {
  try {
    const {
      file, baseline, journal,
      legacyWitness, invalidWitnessOption, legacyDeliveries, invalidDeliveriesOption, legacyJournal, historyOnly,
    } = parseCliArgs(process.argv.slice(2))
    const before: Snapshot | undefined = baseline ? JSON.parse(readFileSync(baseline, 'utf8')) : undefined
    const journalRows = before && journal
      ? readFileSync(journal, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as Record<string, unknown>)
      : undefined
    const after = audit(file, before, {
      ...(legacyWitness !== undefined ? { legacyWitness } : {}),
      ...(invalidWitnessOption ? { invalidWitnessOption: true } : {}),
      ...(legacyDeliveries !== undefined ? { legacyDeliveries } : {}),
      ...(invalidDeliveriesOption ? { invalidDeliveriesOption: true } : {}),
      ...(legacyJournal ? { legacyJournal: true } : {}),
      ...(journalRows !== undefined ? { journal: journalRows } : before ? { checkDelta: !historyOnly } : {}),
    })
    console.log(JSON.stringify(after))
  } catch (error) {
    // Parser and assertion messages can contain unsafe data from the input.
    const line = error instanceof Error && error.stack?.match(/b043-audit\.ts:(\d+)/u)?.[1]
    const category = classifyAuditError(error)
    console.error('B04.3 audit failed' + (line ? ' at line ' + line : '') + ' (' + category + ')')
    if (error instanceof AuditFailure && error.details && error.details.length > 0) {
      // Emit only redacted correlation IDs (no actor, paths, raw keys, or raw grant values).
      const safeDetails = error.details.map(({ receiptId, taskId, versionId, engine, missing, reason }) => ({
        receiptId, taskId, versionId, engine, missing, reason,
      }))
      console.error('unwitnessed=' + JSON.stringify(safeDetails))
    }
    process.exitCode = 1
  }
}
