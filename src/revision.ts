import { claim, currentResult, runLeased, submit, type Lease, type Returned } from './lease.ts'
import { randomUUID } from 'node:crypto'
import { callFor, cancelledAfterPreview, cancelledByConsent, hashJson, permission, recordCall } from './agent.ts'
import type { NativeAgent } from './native.ts'
import type { DatabaseSync } from 'node:sqlite'
import {
  failure, input, result, version, type Actor, type RequestFor, type ResponseFor,
} from '../packages/contracts/index.ts'
import { digest, identify } from './site.ts'
import { checkOffer } from './approval.ts'
import { registered } from './recovery.ts'
import { revisionAttempt, type Sink } from './telemetry.ts'
export type { Trace } from './telemetry.ts'

type Edit = RequestFor<'task.revise'>
type Query = RequestFor<'revision.status'>
type Grant = Extract<RequestFor<'grant.issue'>, { permission: 'request' | 'revise' }>
type Outcome = ResponseFor<'task.revise'>
type Engine = 'direct' | 'builtin' | 'model'
type Execution = { engine: Engine, callId: string, lookup: boolean, legacy?: boolean, lease?: Lease }
// Query only, for previously recorded calls from pre-network sites.
export type Options = { agent?: NativeAgent, model?: { lookup?: (callId: string) => Promise<string | undefined> }, trace?: Sink }
const ok = { version, ok: true } as const
const denied = failure('forbidden')
const reselect = failure('reselect')
const selection = (d: Edit) => [d.taskId, d.baseVersionId, d.expectedLatestVersionId,
  d.fileId, d.filename, d.start, d.end, d.excerpt]
const hash = (d: Edit) => hashJson([...selection(d), d.instruction, ...(d.literal ? [true] : [])])
const rewriteContext = (d: Edit) => ({ operation:'rewrite' as const, excerpt:d.excerpt, instruction:d.instruction })

export function assistant(db: DatabaseSync, task: string) {
  const row = db.prepare('SELECT helper,epoch FROM assistants WHERE task=?').get(task)
  return { helper: String(row?.helper ?? 'writer'), epoch: Number(row?.epoch ?? 0) }
}

function locate(db: DatabaseSync, d: Edit) {
  const base = db.prepare(`SELECT v.body, v.number, f.note FROM versions v JOIN files f ON f.version=v.id
    WHERE v.task=? AND v.id=? AND f.file_id=? AND f.filename=?`).get(d.taskId, d.baseVersionId, d.fileId, d.filename)
  const { start, end } = d
  if (!base || typeof base.body !== 'string' || start >= end || end > base.body.length ||
      base.body.slice(start, end) !== d.excerpt || !d.excerpt.isWellFormed()) return reselect
  const head = db.prepare('SELECT id, number FROM versions WHERE task=? ORDER BY number DESC LIMIT 1').get(d.taskId)!
  if (head.id !== d.expectedLatestVersionId) return failure('stale')
  return { ok: true as const, number: Number(head.number) + 1, body: base.body, note: String(base.note) }
}

export function issueSelection(db: DatabaseSync, owner: Actor, grantId: string, d: Grant) {
  const active = assistant(db, d.taskId)
  if (active.helper !== d.helper) return denied
  const source = locate(db, d)
  if (!source.ok) return source
  db.prepare(`INSERT INTO grants (id,owner,helper,permission,task,expires,request_key,source_digest)
    VALUES (?,?,?,?,?,?,?,?)`).run(grantId, owner, d.helper, d.permission, d.taskId, d.expiresAt, d.requestKey, hash(d))
  db.prepare('INSERT INTO approvals VALUES (?,?,?)')
    .run(grantId, active.epoch, d.permission === 'request' ? 'invited' : 'approved')
  if (!d.literal) db.prepare("INSERT INTO agent_grants VALUES (?,'rewrite')").run(grantId)
  return { ...ok, taskId: d.taskId, grantId }
}

export function decide(db: DatabaseSync, owner: Actor, d: RequestFor<'grant.decide'>) {
  if ('previewId' in d) return denied
  const change = db.prepare(`UPDATE approvals SET state=? WHERE grant_id=? AND state='pending'
    AND EXISTS (SELECT 1 FROM grants g LEFT JOIN assistants a ON a.task=g.task
      WHERE g.id=grant_id AND g.owner=? AND g.revoked=0 AND g.expires>? AND coalesce(a.epoch,0)=approvals.epoch)`)
    .run(d.approve ? 'approved' : 'denied', d.grantId, owner, Date.now())
  return change.changes ? { ...ok, grantId: d.grantId } : denied
}

function access(db: DatabaseSync, actor: Actor, d: Query, fingerprint?: string, requestApproval?: Edit) {
  const active = assistant(db, d.taskId)
  if (!d.grantId) {
    if (!db.prepare('SELECT 1 FROM tasks WHERE id=? AND owner=?').get(d.taskId, actor)) return denied
    return { ok: true as const, owner: actor, ...active }
  }
  const row = db.prepare(`SELECT g.owner,g.source_digest,p.state FROM grants g JOIN approvals p ON p.grant_id=g.id
    JOIN tasks t ON t.id=g.task AND t.owner=g.owner
    WHERE g.permission IN ('request','revise') AND g.id=? AND g.task=? AND g.request_key=? AND g.helper=? AND p.epoch=? AND g.expires>? AND g.revoked=0`)
    .get(d.grantId, d.taskId, d.requestKey, actor, active.epoch, Date.now())
  if (!row || actor !== active.helper || (fingerprint && row.source_digest !== fingerprint)) return denied
  if (requestApproval && (row.state === 'invited' || row.state === 'pending')) {
    if (!requestApproval.mode || requestApproval.previewId || (requestApproval.mode==='replace')!==!!requestApproval.literal) return clarify
    const source = locate(db, requestApproval)
    if (!source.ok) return source
    if (row.state === 'invited') db.prepare("UPDATE approvals SET state='pending' WHERE grant_id=?").run(d.grantId)
  } else if (row.state === 'approved') return { ok: true as const, owner: String(row.owner), ...active }
  else if (row.state !== 'pending') return denied
  return { ...ok, status: 'pending' as const, grantId: d.grantId, scope: 'revise' as const }
}

function receipt(db: DatabaseSync, actor: Actor, d: Query, replayed: boolean, fingerprint?: string) {
  const row = db.prepare(`SELECT r.id AS receiptId,r.message AS messageId,r.task AS taskId,r.version AS versionId,
    r.request_digest,r.grant_id,v.number AS resultRevision,v.base AS baseVersionId,b.number AS sourceRevision,
    e.expected AS expectedLatestVersionId,e.reply AS replyId
    FROM receipts r LEFT JOIN versions v ON v.id=r.version LEFT JOIN versions b ON b.id=v.base
    LEFT JOIN revisions e ON e.version=v.id WHERE r.actor=? AND r.request_key=?`).get(actor, d.requestKey)
  if (!row) return
  const { request_digest, grant_id, ...ids } = row
  if (!ids.replyId || ids.taskId !== d.taskId || grant_id !== (d.grantId ?? null) ||
      (fingerprint && fingerprint !== request_digest)) return fingerprint ? failure('conflict') : denied
  return result['task.revise'].parse({ ...ok, ...ids, status: 'completed', requestKey: d.requestKey, replayed })
}

// Expiry closes a confirmation window, never the actor's request key.
// A cancellation or session binding must survive unrelated traffic.
export function reservedEditKey(db: DatabaseSync, actor: Actor, key: string, except = '') {
  return !!db.prepare(`SELECT 1 FROM revision_jobs WHERE actor=? AND request_key=?
    UNION ALL SELECT 1 FROM revision_previews WHERE actor=? AND request_key=?
    UNION ALL SELECT 1 FROM agent_calls WHERE actor=? AND request_key=? AND operation<>? LIMIT 1`)
    .get(actor, key, actor, key,actor,key,except)
}

function jobFor(db: DatabaseSync, actor: Actor, key: string) {
  return db.prepare('SELECT * FROM revision_jobs WHERE actor=? AND request_key=?').get(actor, key)
}

function pending(db: DatabaseSync, job: NonNullable<ReturnType<typeof jobFor>>) {
  const lease = db.prepare('SELECT expires FROM device_leases WHERE call_id=?').get(job.call_id!)
  const running = (!lease || Number(lease.expires)>Date.now()) && job.state === 'processing' && Number(job.created) + 30000 > Date.now()
  return { ...ok, status: running ? 'processing' as const : 'unknown' as const, callId: String(job.call_id) }
}

export function status(db: DatabaseSync, actor: Actor, d: Query) {
  const attempt=revisionAttempt.getStore()
  attempt?.bind(actor,d.requestKey,'status')
  const checked=attempt?.begin('authorize')
  const auth = access(db, actor, d)
  checked?.(!auth.ok?auth.error:'status' in auth?auth.status:'ok',!auth.ok)
  if (!auth.ok || 'status' in auth) return auth
  attempt?.checkingReceipt()
  const saved = receipt(db, actor, d, true)
  if (saved) return saved
  const job = jobFor(db, actor, d.requestKey)
  const plan = previewFor(db, actor, d.requestKey)
  if (!plan && !job) return d.grantId ? denied : { ...ok, status: 'missing' }
  for (const row of [plan, job]) {
    if (row && (row.epoch !== auth.epoch || row.task !== d.taskId || row.grant_id !== (d.grantId ?? null))) return denied
  }
  const state = previewState(plan)
  // Status reports whether this key can still supply a usable preview.
  if (state === 'superseded' || state === 'disconnected') return failure('stale')
  if (state === 'cancelled') return { ...ok, status: 'cancelled' }
  // Direct replacements have no generation job. Their binding also carries
  // the expected head so a read-only check cannot promise an obsolete offer.
  const expected = plan && readBinding(plan).expected
  if (expected || job?.expected) {
    const head = db.prepare('SELECT id FROM versions WHERE task=? ORDER BY number DESC LIMIT 1').get(d.taskId)?.id
    if ((expected && digest(String(head)) !== expected) || (job?.expected && head !== job.expected)) return failure('stale')
  }
  if (job?.state==='ready' && callFor(db,actor,d.requestKey) && !currentResult(db,String(job.call_id))) return failure('stale')
  if (job?.state === 'failed') return failure('clarify')
  if (job && job.state !== 'ready') return pending(db,job)
  // A prior producer may already have the result, but no confirmation
  // exists until an authorized session explicitly requests the preview.
  if (job && !plan && registered(db,job)) return { ...ok, status: 'ready' }
  if (state !== 'ready' && state !== 'expired') return clarify
  if (d.grantId && state==='ready' && plan && job && callFor(db,actor,d.requestKey)) {
    const decision=db.prepare('SELECT decision FROM agent_approvals WHERE preview_id=? AND call_id=?').get(plan.id!,job.call_id!)
    if (!decision) return denied
    if (decision.decision==='pending') return {...ok, status:'pending',grantId:d.grantId,scope:'revise'}
  }
  return { ...ok, status: state }
}

// A read-only question never obtains a write grant or a preview.
export function question(db: DatabaseSync, actor: Actor, d: Edit) {
  if (d.grantId) return denied
  const auth = access(db,actor,d)
  if (!auth.ok || 'status' in auth) return auth
  if (d.literal || d.mode || d.previewId || reservedEditKey(db,actor,d.requestKey,'ask') ||
      receipt(db,actor,d,true,hash(d))) return conflict
  const selected = locate(db,d)
  if (!selected.ok) return selected
  return {agent:true as const, owner:auth.owner, epoch:auth.epoch, hash:hash(d),
    context:{operation:'ask' as const,excerpt:d.excerpt,instruction:d.instruction}}
}

function editReceiptId(previewId: string) {
  return previewId.slice(0, 14) + '8' + previewId.slice(15)
}

// All business changes, including the final receipt, live in this one transaction.
function publish(db: DatabaseSync, actor: Actor, d: Edit, owner: string, helper: string,
  base: { number: number, body: string, note: string }, engine: Engine, value: string, callId?: string) {
  const message = randomUUID(), reply = randomUUID(), id = randomUUID(), now = Date.now()
  const insert = db.prepare('INSERT INTO messages VALUES (?,?,?,?,?,?,?,?,NULL)')
  insert.run(message, d.taskId, d.taskId, owner, actor, now, 'revise', d.instruction)
  insert.run(reply, d.taskId, d.taskId, owner, helper, now, 'reply', '已修改选中处，另存为 V' + base.number + '。')
  const body = base.body.slice(0, d.start) + value + base.body.slice(d.end)
  const added = db.prepare(`INSERT INTO versions SELECT ?,?,?,?,?,? WHERE
    (SELECT id FROM versions WHERE task=? ORDER BY number DESC LIMIT 1)=?`)
    .run(id, d.taskId, base.number, message, d.baseVersionId, body, d.taskId, d.expectedLatestVersionId)
  if (!added.changes) return failure('stale')
  db.prepare('INSERT INTO files VALUES (?,?,?,?,?)').run(id, randomUUID(), d.filename, randomUUID(), base.note)
  db.prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?)')
    .run(id, d.expectedLatestVersionId, d.start, d.end, d.excerpt, reply, engine, callId ?? null)
  db.prepare('INSERT INTO progress(owner,task,updated,version) VALUES (?,?,?,?)').run(owner, d.taskId, now, id)
  if (callId) {
    db.prepare("UPDATE revision_jobs SET state='completed', replacement=NULL WHERE call_id=?").run(callId)
    db.prepare("UPDATE agent_calls SET state='completed', receipt=? WHERE call_id=? AND state='ready'")
      .run(editReceiptId(d.previewId!),callId)
  }
  db.prepare('INSERT INTO receipts VALUES (?,?,?,?,?,?,?,?,?)')
    .run(editReceiptId(d.previewId!), actor, d.requestKey, d.grantId ?? null, d.taskId, 'revise', message, id, hash(d))
  return receipt(db, actor, d, false)!
}

const clarify = failure('clarify')
function noChange(d: Edit): Outcome {
  return d.grantId ? clarify : { ...ok, status: 'readonly', answer: '文字没有变化，未生成新版。请另选逐字替换并写出不同的新句。' }
}
const conflict = failure('conflict')
// Same wire error on every transport. The local HTTP UI can refine its copy.
export const uncertainPreview = Object.freeze(failure('stale'))
const lifetime = 5 * 60 * 1000
// Only for a terminal NULL digest. Old unchanged jobs could already use zero.
const cancelledBeforePreview = Number.MAX_SAFE_INTEGER - 1
const previewFor = (db: DatabaseSync, actor: Actor, key: string) =>
  db.prepare('SELECT rowid,* FROM revision_previews WHERE actor=? AND request_key=?').get(actor, key)

// A preview slot identifies a selection in one session. Neither the original
// text nor the credential is stored. Earlier v8 previews bound just the token.
function slot(token: string, d: Edit) {
  return [digest(token), digest(JSON.stringify(selection(d))), digest(d.expectedLatestVersionId)].join(':')
}

function readBinding(plan: NonNullable<ReturnType<typeof previewFor>>) {
  const [session, scope, expected] = String(plan.session_digest).split(':')
  return { session, tokenOnly: scope === undefined, expected }
}

function previewState(plan: ReturnType<typeof previewFor>) {
  if (!plan) return 'missing'
  if (plan.value_digest === null) {
    if (plan.mode==='rewrite' && plan.expires===cancelledByConsent) return 'disconnected'
    return Number(plan.expires) < 0 ? 'superseded' : 'cancelled'
  }
  if (plan.value_digest === '') return plan.expires === 0 ? 'unchanged' : 'preparing'
  return Number(plan.expires) <= Date.now() ? 'expired' : 'ready'
}

// Reserve only after mode, permission, scope and head have been checked.
// A superseded slot retains the negated deadline. A cancellation also
// records whether a replacement request had already been accepted.
function reserve(db: DatabaseSync, actor: Actor, token: string, d: Edit, epoch: number, cancelled = false) {
  const now = Date.now()
  const binding = slot(token, d)
  db.prepare(`INSERT INTO revision_previews
    (id,actor,request_key,task,grant_id,request_digest,epoch,mode,session_digest,expires,value_digest)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(randomUUID(), actor, d.requestKey, d.taskId, d.grantId ?? null, hash(d), epoch, d.mode!,
      binding, cancelled ? cancelledBeforePreview : now + lifetime, cancelled ? null : '')
  return previewFor(db, actor, d.requestKey)!
}

// Accepting a different edit retires the older slot in the same transaction.
// Neither a later response nor cancelling the new request can revive it.
function supersede(db:DatabaseSync, plan:NonNullable<ReturnType<typeof previewFor>>) {
  const earlier = db.prepare(`UPDATE revision_previews SET value_digest=NULL,expires=-max(1,expires)
    WHERE actor=? AND task=? AND grant_id IS ? AND epoch=? AND session_digest=?
    AND rowid<? AND value_digest IS NOT NULL AND (request_digest<>? OR mode<>?) RETURNING request_key`)
    .all(plan.actor!,plan.task!,plan.grant_id!,plan.epoch!,plan.session_digest!,plan.rowid!,plan.request_digest!,plan.mode!)
  for (const row of earlier) {
    db.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE actor=? AND request_key=? AND state<>'completed'")
      .run(plan.actor!,row.request_key!)
    db.prepare("UPDATE agent_calls SET state='cancelled' WHERE actor=? AND request_key=? AND operation='rewrite'")
      .run(plan.actor!,row.request_key!)
  }
}

function retire(db: DatabaseSync, id: string, job: ReturnType<typeof jobFor>) {
  db.prepare('UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id=? AND value_digest IS NOT NULL')
    .run(cancelledAfterPreview,id)
  if (job) {
    db.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id=?").run(job.call_id!)
    db.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id=?").run(job.call_id!)
  }
}

function validRewrite(value: unknown, excerpt: string): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= 8000 &&
    !value.includes('\0') && value.isWellFormed() && value !== excerpt
}

// A 6/7 job predates every preview. For an old token-only v8 binding, the
// complete original input supplies the missing selection, after matching its
// digest. Only a later accepted choice in precisely that slot can supersede it.
function laterChoice(db: DatabaseSync, actor: Actor, token: string, d: Edit, epoch: number, after: number) {
  const rows = db.prepare(`SELECT p.value_digest,p.expires,EXISTS(
    SELECT 1 FROM revision_jobs j WHERE j.actor=p.actor AND j.request_key=p.request_key) AS generated
    FROM revision_previews p WHERE actor=? AND task=? AND grant_id IS ?
    AND epoch=? AND session_digest=? AND rowid>? AND request_key<>? AND (request_digest<>? OR mode<>?)`)
    .iterate(actor,d.taskId,d.grantId ?? null,epoch,slot(token,d),after,d.requestKey,hash(d),d.mode!)
  let ambiguous = false
  for (const row of rows) {
    if (row.value_digest !== null || Number(row.expires)<0 || row.expires===cancelledAfterPreview || row.generated) {
      return failure('stale')
    }
    // An old direct cancellation could have arrived either before or after
    // the preview. It proves neither ordering. Do not modify the old record.
    if (row.expires !== cancelledBeforePreview) ambiguous = true
  }
  if (ambiguous) return uncertainPreview
}

// Only a proven pre-preview job (no slot) or a live, unissued reservation
// may take its first offer despite an inconclusive cancellation. The same
// rule applies when a lookup returns no usable text.
function blocksOffer(later: ReturnType<typeof laterChoice>, plan: ReturnType<typeof previewFor>) {
  if (later !== uncertainPreview) return later
  if (plan && (plan.value_digest !== '' || Number(plan.expires)<=Date.now())) return later
}

function expiry(db: DatabaseSync, token: string, actor: Actor, d: Edit, fingerprint: string, deadline: number) {
  if (identify(db, token) !== actor) return failure('unauthenticated')
  if (d.grantId) {
    const current = access(db, actor, d, fingerprint)
    if (!current.ok || 'status' in current) return denied
  }
  if (deadline <= Date.now()) return clarify
}

type Recovery = { value: unknown }
function advance(db: DatabaseSync, token: string, d: Edit, options: Options, finish?: string,
  recovered?: Recovery): Outcome | Execution {
  const attempt=revisionAttempt.getStore()
  const checked=attempt?.begin('authorize')
  const actor = identify(db, token)
  if (!actor) {
    checked?.('unauthenticated',true)
    return failure('unauthenticated')
  }
  const fingerprint = hash(d)
  const job = jobFor(db, actor, d.requestKey)
  const auth = access(db, actor, d, fingerprint, !job && d.phase === 'preview' ? d : undefined)
  checked?.(!auth.ok?auth.error:'status' in auth?auth.status:'ok',!auth.ok)
  if (!auth.ok || 'status' in auth) return auth
  attempt?.checkingReceipt()
  const saved = receipt(db, actor, d, true, fingerprint)
  if (saved) {
    // An acknowledged edit predates the new protocol or may have lost its
    // response. Never regenerate it or require its head to still be current.
    if (saved.ok && saved.status === 'completed' && (d.phase === 'ask' || (d.mode && (d.mode === 'replace') !==
        (db.prepare('SELECT engine FROM revisions WHERE version=?').get(saved.versionId)?.engine === 'direct')))) return conflict
    if (saved.ok && saved.status === 'completed') {
      if ((d.phase && !d.mode) || (d.phase === 'preview' && d.previewId) || (!d.phase && (d.previewId || d.mode))) return clarify
      if (d.phase === 'confirm' && (!d.previewId || d.previewId[14] !== '4' ||
          (saved.receiptId[14] === '8' && saved.receiptId !== editReceiptId(d.previewId)))) return clarify
    }
    return saved
  }

  const call = callFor(db,actor,d.requestKey)
  if (call && call.operation !== 'rewrite') return conflict
  let plan = previewFor(db, actor, d.requestKey)
  if (job && job.epoch !== auth.epoch) return denied
  if (plan && (plan.epoch !== auth.epoch || readBinding(plan).session !== digest(token))) return denied
  // Only a registered pre-preview call can acquire its first session. Never
  // infer this from an absent plan: early v8 sweeps could delete one.
  const legacy = !!job && !plan
  if (legacy && (job.task !== d.taskId || job.grant_id !== (d.grantId ?? null) ||
      !registered(db,job) || d.phase === 'cancel' || d.phase === 'ask')) return denied
  if (recovered && (!job || job.call_id !== finish)) return denied
  if (job && (job.request_digest !== fingerprint || job.grant_id !== (d.grantId ?? null))) return conflict
  if (legacy) {
    if (job.expected !== d.expectedLatestVersionId) return denied
    // Only rewrites created generation jobs in the old protocol. The call
    // proves the operation, but it never issued a confirmation number.
    if (d.phase === 'preview' && d.mode === 'replace') return conflict
    if (d.phase !== 'preview' || d.mode !== 'rewrite' || d.previewId) return clarify
  }
  if (plan) {
    if (plan.request_digest !== fingerprint || plan.grant_id !== (d.grantId ?? null) ||
        (d.mode && plan.mode !== d.mode)) return conflict
    if (d.previewId && plan.id !== d.previewId) return clarify
    const state = previewState(plan)
    if (state === 'superseded') return failure('stale')
    if (state === 'disconnected') return failure('disconnected')
    // Older rows did not record a cause. Keep them closed without inferring
    // one from the owner's current generation. A retry never retires twice.
    if (state === 'cancelled') return d.phase === 'cancel' && d.mode ? { ...ok, status:'cancelled' } : clarify
  }
  const tokenOnly = plan && readBinding(plan).tokenOnly && plan.value_digest !== null
  let ambiguous = false
  if (d.mode && (legacy || tokenOnly)) {
    const displaced = laterChoice(db,actor,token,d,auth.epoch,Number(plan?.rowid ?? 0))
    const blocked = blocksOffer(displaced,plan)
    if (blocked) return blocked
    ambiguous = displaced === uncertainPreview && !legacy
  }
  if (d.phase === 'cancel') {
    if (!d.mode || (!plan && d.previewId)) return clarify
    if (plan) retire(db, String(plan.id), job)
    else {
      const base = locate(db, d)
      if (!base.ok) return base
      if ((d.mode === 'replace') !== !!d.literal) return clarify
      reserve(db, actor, token, d, auth.epoch, true)
    }
    return { ...ok, status: 'cancelled' }
  }
  const base = locate(db, d)
  if (!base.ok) return base
  if (d.phase === 'ask') return clarify
  if (!d.mode || !d.phase || (d.phase === 'preview' && d.previewId)) return clarify
  if (d.phase === 'confirm' && (!plan || !d.previewId || !plan.value_digest)) return clarify
  // A legacy free-form replace instruction is never treated as literal text.
  if ((d.mode === 'replace') !== !!d.literal) return clarify
  if (d.mode === 'rewrite') {
    if (!job) {
      if (finish || d.phase !== 'preview') return clarify
      if (plan || call) return denied
      if (d.grantId && !db.prepare("SELECT 1 FROM agent_grants WHERE grant_id=? AND operation='rewrite'").get(d.grantId)) return denied
      const consent = permission(db,auth.owner,options.agent)
      if (!consent) return failure('disconnected')
      supersede(db, reserve(db, actor, token, d, auth.epoch))
      const engine = 'model'
      const callId = recordCall(db,actor,token,d,{owner:auth.owner,epoch:auth.epoch,hash:fingerprint,
        context:rewriteContext(d)},consent,hashJson({grantId:d.grantId}))
      db.prepare(`INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,'processing',NULL,?)`)
        .run(callId, actor, d.requestKey, d.taskId, d.grantId ?? null, fingerprint, auth.epoch, Date.now(), engine, d.expectedLatestVersionId)
      attempt?.claiming(callId)
      const lease = claim(db,callId,token,actor,options.agent!,rewriteContext(d),()=>{
        const fresh = access(db,actor,d,fingerprint)
        const active = previewFor(db,actor,d.requestKey)
        return fresh.ok && !('status' in fresh) && fresh.owner===auth.owner && fresh.epoch===auth.epoch &&
          locate(db,d).ok && active?.value_digest==='' && readBinding(active).session===digest(token) &&
          (!d.grantId || !!db.prepare("SELECT 1 FROM agent_grants WHERE grant_id=? AND operation='rewrite'").get(d.grantId))
      })
      if ('ok' in lease) return lease
      return { engine, callId, lookup: false, lease }
    }
    if (finish && job.call_id !== finish) return denied
    if (call) {
      if (call.call_id !== job.call_id || call.session_digest !== digest(token)) return denied
      if (call.state === 'failed' && job.state === 'failed') {
        // A completed clarification or unchanged answer neither needs another
        // generation nor permits a preview. Only replay the original empty slot.
        if (d.phase !== 'preview' || !plan || plan.value_digest !== '' || plan.session_digest !== slot(token,d) ||
            plan.task !== d.taskId || job.task !== d.taskId || job.expected !== d.expectedLatestVersionId ||
            job.engine !== 'model' || job.replacement !== null) return denied
        if (call.owner !== auth.owner || call.epoch !== auth.epoch || call.grant_id !== job.grant_id ||
            call.request_digest !== fingerprint || call.authority_digest !== hashJson({grantId:d.grantId}) ||
            call.context_digest !== hashJson(rewriteContext(d))) return denied
        if (call.output_digest !== null || call.proposal !== null || call.preview_id !== null || call.receipt !== null ||
            call.expires !== null || call.citations !== null ||
            db.prepare('SELECT 1 FROM agent_approvals WHERE call_id=?').get(job.call_id!)) return denied
      } else {
        const consent = permission(db,auth.owner,options.agent)
        if (!consent || consent.generation!==call.generation || consent.id!==call.agent_id) return failure('disconnected')
        if (call.state==='cancelled') return denied
        if (call.state==='ready' && !currentResult(db,String(call.call_id))) return failure('stale')
      }
    } else if (!db.prepare("SELECT 1 FROM agent_history WHERE kind='job' AND id=?").get(job.call_id!)) return denied
    if (job.state === 'failed') {
      // An unchanged answer never opened a confirmation window. Unlike an
      // expired offer it has neither a replacement digest nor a deadline.
      const unchanged = previewState(plan) === 'unchanged'
      return unchanged ? noChange(d) : clarify
    }
    if (legacy && recovered) {
      if (recovered.value === undefined) return pending(db,job)
      if (!validRewrite(recovered.value,d.excerpt)) return clarify
      db.prepare("UPDATE revision_jobs SET state='ready',replacement=? WHERE call_id=?").run(recovered.value,job.call_id!)
    } else if (job.state !== 'ready') {
      const state = pending(db,job)
      if (!call && state.status === 'unknown' && options.model?.lookup && job.engine === 'model' && !finish) {
        return { callId: state.callId, engine: 'model', lookup: true, legacy }
      }
      return state
    }
  } else if (job) return conflict

  const engine = d.literal ? 'direct' : job!.engine as Engine
  const value = d.literal ? d.instruction : String(legacy && recovered ? recovered.value : job!.replacement)
  if (call && (call.state!=='ready' || call.output_digest!==hashJson({replacement:value}))) return denied
  if (legacy && !validRewrite(value,d.excerpt)) return clarify
  if (!value.trim()) return clarify
  if (value === d.excerpt) return noChange(d)
  const valueDigest = digest(JSON.stringify([engine, value]))
  if (d.phase === 'preview') {
    if (legacy) db.prepare('DELETE FROM revision_recovery WHERE call_id=?').run(job.call_id!)
    plan ??= reserve(db, actor, token, d, auth.epoch)
    if (plan.value_digest && plan.value_digest !== valueDigest) return conflict
    // Only an explicit preview can open a fresh window, after reconciling
    // existing work. A late confirmation still carries the obsolete id.
    if (Number(plan.expires) <= Date.now()) {
      if (ambiguous) return uncertainPreview
      if (recovered) return clarify
      db.prepare('UPDATE revision_previews SET id=?,expires=? WHERE id=?')
        .run(randomUUID(), Date.now() + lifetime, plan.id!)
      plan = previewFor(db, actor, d.requestKey)!
    }
    if (!plan.value_digest) {
      if (!tokenOnly && !call) supersede(db,plan)
      // Only the first offer can add its proven selection to the same
      // session. Later reservations can now retire it before any status read.
      if (tokenOnly) db.prepare(`UPDATE revision_previews SET value_digest=?,session_digest=?,
        rowid=(SELECT max(rowid)+1 FROM revision_previews) WHERE id=? AND value_digest=''`)
        .run(valueDigest,slot(token,d),plan.id!)
      else db.prepare('UPDATE revision_previews SET value_digest=? WHERE id=?').run(valueDigest, plan.id!)
    }
    if (call && d.grantId) {
      const blocked=checkOffer(db,{callId:String(call.call_id),previewId:String(plan.id),expires:Number(plan.expires),
        base:d.baseVersionId,expected:d.expectedLatestVersionId,instruction:d.instruction,start:d.start,end:d.end},options.agent,true)
      if (blocked && !blocked.ok) return blocked
    }
    attempt?.preview(d.literal?'literal':recovered?'lookup':finish?'generated':'cached',
      job ? String(job.call_id) : undefined)
    return expiry(db,token,actor,d,fingerprint,Number(plan.expires)) ??
      { ...ok, status: 'preview', previewId: String(plan.id), requestKey: d.requestKey,
      expiresAt: Number(plan.expires), engine, ...(!d.grantId && { replacement: value }) }
  }
  // Consume and publish under the same BEGIN IMMEDIATE. If even the last
  // receipt fails, the available confirmation is restored by rollback.
  if (!plan || plan.value_digest !== valueDigest || Number(plan.expires) <= Date.now()) return clarify
  if (call && d.grantId) {
    const held=checkOffer(db,{callId:String(call.call_id),previewId:String(plan.id),expires:Number(plan.expires),
      base:d.baseVersionId,expected:d.expectedLatestVersionId,instruction:d.instruction,start:d.start,end:d.end},options.agent,false)
    if (held) return held.ok ? {...held,scope:'revise'} : held
  }
  attempt?.publishing()
  db.prepare('DELETE FROM revision_previews WHERE id=?').run(plan.id!)
  const savedEdit = publish(db, actor, d, auth.owner, auth.helper, base, engine, value, job ? String(job.call_id) : undefined)
  if (!savedEdit.ok) return savedEdit
  // A credential or the preview can expire while SQLite is writing the
  // receipt. Fail inside this transaction so step rolls back the entire edit.
  return expiry(db,token,actor,d,fingerprint,Number(plan.expires)) ?? savedEdit
}

export async function revise(db: DatabaseSync, token: string, body: unknown, options: Options): Promise<Outcome> {
  const attempt=revisionAttempt.getStore()
  // Caller holds BEGIN IMMEDIATE, including while settling a model reply.
  function step(d: Edit, finish?: string, recovered?: Recovery) {
    const outcome = advance(db, token, d, options, finish, recovered)
    if ('ok' in outcome) result['task.revise'].parse(outcome)
    db.exec('ok' in outcome && !outcome.ok ? 'ROLLBACK' : 'COMMIT')
    attempt?.transaction('ok' in outcome?outcome:undefined)
    return outcome
  }
  try {
    const identity = identify(db, token)
    if (!identity) return failure('unauthenticated')
    const actor = identity
    const parsed = input['task.revise'].safeParse(body)
    if (!parsed.success) {
      const selection = parsed.error.issues.every(issue =>
        ['baseVersionId','expectedLatestVersionId','fileId','filename','start','end','excerpt'].includes(String(issue.path[0])))
      return selection ? reselect : failure('invalid')
    }
    const d = parsed.data
    attempt?.bind(actor,d.requestKey,d.phase??'invalid')
    db.exec('BEGIN IMMEDIATE')
    const action = step(d)
    if ('ok' in action) return action
    // No open write transaction during model I/O. A timeout never grants a new execution.
    const { callId, lookup, legacy } = action
    if (action.lease) return await runLeased<Outcome>(db,action.lease,returned=>{
      const output = returned.value
      const settled=attempt?.begin('settle')
      try {
        const result=settle(returned.unknown ? undefined : output && 'replacement' in output ? output.replacement : null,returned)
        settled?.(result.ok?result.status:result.error,!result.ok)
        return result
      } catch (error) {
        settled?.('unavailable',true)
        throw error
      }
    })
    if (!lookup) return denied
    let recovered:unknown
    const lookedUp=attempt?.begin('lookup')
    try { recovered = await options.model!.lookup!(callId) } catch {}
    lookedUp?.(recovered===undefined?'unknown':'returned',recovered===undefined)
    return settle(recovered)

    function settle(value:unknown, returned?:Returned):Outcome {
      // Recovery has no session reservation while lookup is in flight. Re-run
      // authorization, origin and selection checks under the write lock. Never
      // fail or replace the job that another session may already have bound.
      if (lookup && legacy) {
        db.exec('BEGIN IMMEDIATE')
        const outcome = step(d, callId, {value})
        return 'ok' in outcome ? outcome : failure('unavailable')
      }
      const valid = validRewrite(value, d.excerpt)
      const state = value === undefined ? 'unknown' : valid ? 'ready' : 'failed'
      // A result can outlive its session, grant, assistant or version. Even the
      // recovery cache must not retain late text from an invalid execution.
      db.exec('BEGIN IMMEDIATE')
      const auth = identify(db, token) === actor ? access(db, actor, d, hash(d)) : failure('unauthenticated')
      const current = jobFor(db, actor, d.requestKey)
      // Another lookup can finish while this one is outside SQLite. Its receipt
      // takes precedence over a now stale head, but never over a lost grant.
      if (auth.ok && !('status' in auth) && current?.state === 'completed') {
        attempt?.checkingReceipt()
        const saved = receipt(db, actor, d, true, hash(d))
        db.exec('COMMIT')
        return saved ?? failure('unavailable')
      }
      const source = locate(db, d)
      const plan = previewFor(db, actor, d.requestKey)
      const call = callFor(db,actor,d.requestKey)
      const stateAtReturn = previewState(plan)
      const authorized = auth.ok && !('status' in auth) && current?.epoch === auth.epoch &&
        plan && readBinding(plan).session === digest(token) && plan.epoch === auth.epoch
      const active = lookup || (call?.call_id===callId && call.state==='processing')
      const consent = authorized && !lookup && active ? permission(db,auth.owner,options.agent) : undefined
      const disconnected = authorized && !lookup && active && (!consent ||
        call?.agent_id!==consent.id || call.generation!==consent.generation)
      if (!authorized || !source.ok || plan.value_digest === null || !active || disconnected) {
        // A helper can disappear while the process runs, without configure().
        // Never replace a cause already committed by a competing transaction.
        if (disconnected) db.prepare(`UPDATE revision_previews SET value_digest=NULL,expires=?
          WHERE id=? AND mode='rewrite' AND value_digest IS NOT NULL`).run(cancelledByConsent,plan.id!)
        db.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id=? AND state IN ('processing','unknown')")
          .run(callId)
        db.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id=? AND state='processing'").run(callId)
        db.exec('COMMIT')
        const problem = !auth.ok ? auth : !authorized ? denied :
          stateAtReturn === 'superseded' ? failure('stale') :
          stateAtReturn === 'cancelled' ? clarify :
          stateAtReturn === 'disconnected' || disconnected ? failure('disconnected') :
          !source.ok ? source : denied
        return problem
      }
      if (returned) {
        const refused = submit(db,returned,valid)
        if (refused) {
          db.exec('ROLLBACK')
          return refused
        }
      }
      db.prepare("UPDATE agent_calls SET state=?,output_digest=? WHERE call_id=? AND state='processing'")
        .run(state,valid ? hashJson({replacement:value}) : null,callId)
      const updated = db.prepare(`UPDATE revision_jobs SET state=?,replacement=? WHERE call_id=? AND state IN ('processing','unknown')`)
        .run(state, valid ? String(value) : null, callId)
      if (updated.changes && state === 'failed') {
        if (readBinding(plan).tokenOnly) {
          const blocked = blocksOffer(laterChoice(db,actor,token,d,auth.epoch,Number(plan.rowid)),plan)
          if (blocked) {
            db.exec('ROLLBACK')
            return blocked
          }
        }
        const unchanged = value === d.excerpt
        if (unchanged) db.prepare("UPDATE revision_previews SET expires=0 WHERE id=? AND value_digest=''").run(plan.id!)
        db.exec('COMMIT')
        return unchanged ? noChange(d) : clarify
      }
      const outcome = step(d, callId)
      return 'ok' in outcome ? outcome : failure('unavailable')
    }
  } catch {
    if (db.isTransaction) db.exec('ROLLBACK')
    attempt?.transaction(failure('unavailable'))
    return failure('unavailable')
  }
}
