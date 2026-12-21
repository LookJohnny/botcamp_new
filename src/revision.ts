import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import {
  failure, input, result, version, type Actor, type RequestFor, type ResponseFor,
} from '../packages/contracts/index.ts'
import { digest, identify } from './site.ts'

type Edit = RequestFor<'task.revise'>
type Query = RequestFor<'revision.status'>
type Grant = Extract<RequestFor<'grant.issue'>, { permission: 'request' | 'revise' }>
type Outcome = ResponseFor<'task.revise'>
type Engine = 'direct' | 'builtin' | 'model'
type Execution = { engine: Engine, callId: string, lookup: boolean }
export type Trace = { correlation: string, stage: string, elapsedMs: number, category: string }
export type Adapter = {
  generate: (callId: string, fragment: { excerpt: string, instruction: string }) => Promise<string>
  lookup?: (callId: string) => Promise<string | undefined>
}
export type Options = { model?: Adapter, trace?: (event: Trace) => void }
const ok = { version, ok: true } as const
const denied = failure('forbidden')
const reselect = failure('reselect')
const hash = (d: Edit) => digest(JSON.stringify([d.taskId, d.baseVersionId, d.expectedLatestVersionId,
  d.fileId, d.filename, d.start, d.end, d.excerpt, d.instruction]))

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
  return { ...ok, taskId: d.taskId, grantId }
}

export function decide(db: DatabaseSync, owner: Actor, d: RequestFor<'grant.decide'>) {
  const change = db.prepare(`UPDATE approvals SET state=? WHERE grant_id=? AND state='pending'
    AND EXISTS (SELECT 1 FROM grants g LEFT JOIN assistants a ON a.task=g.task
      WHERE g.id=grant_id AND g.owner=? AND g.revoked=0 AND g.expires>? AND coalesce(a.epoch,0)=approvals.epoch)`)
    .run(d.approve ? 'approved' : 'denied', d.grantId, owner, Date.now())
  return change.changes ? { ...ok, grantId: d.grantId } : denied
}

function access(db: DatabaseSync, actor: Actor, d: Query, fingerprint?: string) {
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
  if (row.state === 'invited' && fingerprint) {
    db.prepare("UPDATE approvals SET state='pending' WHERE grant_id=?").run(d.grantId)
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
  return result['revision.status'].parse({ ...ok, ...ids, status: 'completed', requestKey: d.requestKey, replayed })
}

function jobFor(db: DatabaseSync, actor: Actor, key: string) {
  return db.prepare('SELECT * FROM revision_jobs WHERE actor=? AND request_key=?').get(actor, key)
}

function pending(job: NonNullable<ReturnType<typeof jobFor>>) {
  const running = job.state === 'processing' && Number(job.created) + 30000 > Date.now()
  return { ...ok, status: running ? 'processing' as const : 'unknown' as const, callId: String(job.call_id) }
}

export function status(db: DatabaseSync, actor: Actor, d: Query) {
  const auth = access(db, actor, d)
  if (!auth.ok || 'status' in auth) return auth
  const saved = receipt(db, actor, d, true)
  if (saved) return saved
  const job = jobFor(db, actor, d.requestKey)
  if (!job || job.epoch !== auth.epoch || job.task !== d.taskId || job.grant_id !== (d.grantId ?? null)) return denied
  if (job.expected && db.prepare('SELECT id FROM versions WHERE task=? ORDER BY number DESC LIMIT 1')
      .get(d.taskId)?.id !== job.expected) return failure('stale')
  return job.state === 'failed' ? failure('clarify') : pending(job)
}

// Deliberately narrow local language rules. Unknown intent never implies a write.
function intent(instruction: string) {
  const value = instruction.trim()
  const match = /^(?:请)?(?:把这句|将这句|这句)?(?:改为|改成|替换为|换成)[：:]?\s*([\s\S]+)$/u.exec(value)
  if (match) {
    const words = match[1]!
    for (const [open, close] of [['「','」'], ['『','』'], ['“','”'], ['"','"']] as const) {
      if (words.startsWith(open)) return { replacement: words.endsWith(close) ? words.slice(1, -1) : '' }
    }
    return { replacement: words }
  }
  if (/字数|多少个?字/.test(value)) return 'count' as const
  if (/核实|原意|什么意思/.test(value)) return 'meaning' as const
  if (/^(?:请|只|把|将|让|这句|这段|话|文字|改得|改成|更|再|写得)*口语(?:化)?(?:一)?点[。！!]?$/u.test(value)) return null
  return { replacement: '' }
}

function colloquial(text: string) {
  return text.replace(/具有互补(技能|能力|经验|优势)的/g, '$1互补的').replace(/(?:能|可以)为(?:你|您)匹配/g, '能帮你找个')
    .replace(/(?:创作者|合作伙伴)(?=[，。！、？\s]|$)/g, '搭档').replace(/为您提供/g, '给你')
    .replace(/请于/g, '请在').replace(/届时/g, '到时候').replace(/进行确认/g, '确认一下')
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
  if (callId) db.prepare("UPDATE revision_jobs SET state='completed', replacement=NULL WHERE call_id=?").run(callId)
  db.prepare('INSERT INTO receipts VALUES (?,?,?,?,?,?,?,?,?)')
    .run(randomUUID(), actor, d.requestKey, d.grantId ?? null, d.taskId, 'revise', message, id, hash(d))
  return receipt(db, actor, d, false)!
}

function advance(db: DatabaseSync, token: string, d: Edit, options: Options, finish?: string): Outcome | Execution {
  const actor = identify(db, token)
  if (!actor) return failure('unauthenticated')
  const fingerprint = hash(d)
  const auth = access(db, actor, d, fingerprint)
  if (!auth.ok || 'status' in auth) return auth
  const saved = receipt(db, actor, d, true, fingerprint)
  if (saved) return saved
  const job = jobFor(db, actor, d.requestKey)
  if (job && (job.request_digest !== fingerprint || job.grant_id !== (d.grantId ?? null))) return failure('conflict')
  if (job && job.epoch !== auth.epoch) return denied
  const base = locate(db, d)
  if (!base.ok) return base
  if (job) {
    if (finish && job.call_id !== finish) return denied
    if (job.state === 'ready') return publish(db, actor, d, auth.owner, auth.helper, base,
      job.engine as Engine, String(job.replacement), String(job.call_id))
    if (job.state === 'failed') return failure('clarify')
    const state = pending(job)
    if (state.status === 'unknown' && options.model?.lookup && job.engine === 'model' && !finish) {
      return { callId: state.callId, engine: 'model', lookup: true }
    }
    return state
  }
  if (finish) return denied
  const next = intent(d.instruction)
  if (next === 'count' || next === 'meaning') {
    if (d.grantId) return denied
    return { ...ok, status: 'readonly', answer: next === 'count' ?
      '选中部分共 ' + Array.from(d.excerpt).length + ' 个字符（含标点和空白）。' : '请对照引用核实原意，原稿未改动。' }
  }
  if (next !== null) {
    if (!next.replacement.trim() || next.replacement === d.excerpt) return failure('clarify')
    return publish(db, actor, d, auth.owner, auth.helper, base, 'direct', next.replacement)
  }
  const callId = randomUUID(), engine = options.model ? 'model' : 'builtin'
  db.prepare(`INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,'processing',NULL,?)`)
    .run(callId, actor, d.requestKey, d.taskId, d.grantId ?? null, fingerprint, auth.epoch, Date.now(), engine, d.expectedLatestVersionId)
  return { engine, callId, lookup: false }
}

export async function revise(db: DatabaseSync, token: string, body: unknown, options: Options): Promise<Outcome> {
  const start = performance.now()
  let correlation: string = randomUUID()
  function trace(stage: string, category = 'ok') {
    try { options.trace?.({ correlation, stage, category, elapsedMs: Math.round(performance.now() - start) }) } catch {}
  }
  function step(d: Edit, finish?: string) {
    db.exec('BEGIN IMMEDIATE')
    const outcome = advance(db, token, d, options, finish)
    if ('ok' in outcome) result['task.revise'].parse(outcome)
    db.exec('ok' in outcome && !outcome.ok ? 'ROLLBACK' : 'COMMIT')
    const replay = 'ok' in outcome && outcome.ok && outcome.status === 'completed' && outcome.replayed
    trace(replay ? 'replay' : finish ? 'settle' : 'request',
      'ok' in outcome ? outcome.ok ? outcome.status : outcome.error : 'claimed')
    return outcome
  }
  try {
    const actor = identify(db, token)
    if (!actor) return failure('unauthenticated')
    const parsed = input['task.revise'].safeParse(body)
    if (!parsed.success) return reselect
    const d = parsed.data
    correlation = digest(JSON.stringify([actor, d.requestKey])).slice(0, 24)
    const action = step(d)
    if ('ok' in action) return action
    // No open write transaction during model I/O. A timeout never grants a new execution.
    const { callId, lookup, engine } = action
    trace(lookup ? 'lookup' : 'generate')
    let value: unknown
    try {
      value = engine === 'builtin' ? colloquial(d.excerpt) : lookup ? await options.model!.lookup!(callId) :
        await options.model!.generate(callId, { excerpt: d.excerpt, instruction: d.instruction })
    } catch { value = undefined }
    const valid = typeof value === 'string' && !!value.trim() && value.length <= 8000 &&
      !value.includes('\0') && value.isWellFormed() && value !== d.excerpt
    const state = value === undefined ? 'unknown' : valid ? 'ready' : 'failed'
    // A result can outlive its session, grant, assistant or version. Even the
    // recovery cache must not retain late text from an invalid execution.
    db.exec('BEGIN IMMEDIATE')
    const auth = identify(db, token) === actor ? access(db, actor, d, hash(d)) : failure('unauthenticated')
    const current = jobFor(db, actor, d.requestKey)
    // Another lookup can finish while this one is outside SQLite. Its receipt
    // takes precedence over a now stale head, but never over a lost grant.
    if (auth.ok && !('status' in auth) && current?.state === 'completed') {
      const saved = receipt(db, actor, d, true, hash(d))
      db.exec('COMMIT')
      trace('replay', saved?.ok ? saved.status : 'unavailable')
      return saved ?? failure('unavailable')
    }
    const source = locate(db, d)
    if (!auth.ok || 'status' in auth || current?.epoch !== auth.epoch || !source.ok) {
      db.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id=? AND state IN ('processing','unknown')")
        .run(callId)
      db.exec('COMMIT')
      const problem = !auth.ok ? auth : !source.ok ? source : denied
      trace('discard', problem.error)
      return problem
    }
    db.prepare(`UPDATE revision_jobs SET state=?,replacement=? WHERE call_id=? AND state IN ('processing','unknown')`)
      .run(state, valid ? String(value) : null, callId)
    db.exec('COMMIT')
    const outcome = step(d, callId)
    return 'ok' in outcome ? outcome : failure('unavailable')
  } catch {
    if (db.isTransaction) db.exec('ROLLBACK')
    trace('failure', 'unavailable')
    return failure('unavailable')
  }
}
