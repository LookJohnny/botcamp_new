import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { failure, version, type Actor, type RequestFor } from '../packages/contracts/index.ts'
import { endingRange, newEnding } from '../packages/contracts/draft.ts'
import { authorize, recordGrant } from './delivery.ts'
import { assistant } from './revision.ts'
import { digest } from './site.ts'
import { difference } from './difference.ts'

type Rewrite = RequestFor<'task.continue'>
type Compare = RequestFor<'task.compare'>
type File = Compare['right']
type Grant = Extract<RequestFor<'grant.issue'>, { permission: 'continue' | 'compare' }>
const ok = { ok: true, version } as const
const denied = failure('forbidden')
const reselect = failure('reselect')

function scope(d: Rewrite) {
  return { permission: 'continue', key: d.requestKey, hash: digest(JSON.stringify([
    'continue', d.taskId, d.baseVersionId, d.fileId, d.sourceId, d.expectedLatestVersionId, d.instruction,
  ])) }
}
function comparison(task: string, side: File) {
  return { permission: 'compare', key: null, hash: digest(JSON.stringify(['compare', task, side.versionId, side.fileId])) }
}

// Preserve every byte around the last sentence, including indentation,
// a local organizer's number, closing punctuation on the previous sentence,
// blank lines and the original line terminators.
export function replaceEnding(body: string, instruction: string) {
  const ending = newEnding(instruction)
  if (!ending) return
  const { start, end, excerpt } = endingRange(body)
  if (!excerpt || excerpt === ending) return
  return body.slice(0, start) + ending + body.slice(end)
}

function locate(db: DatabaseSync, d: Rewrite) {
  const base = db.prepare(`SELECT v.body,v.number,f.filename,f.note FROM versions v
    JOIN files f ON f.version=v.id JOIN messages m ON m.id=v.message AND m.task=v.task
    WHERE v.task=? AND v.id=? AND v.message=? AND f.file_id=?`).get(d.taskId, d.baseVersionId, d.sourceId, d.fileId)
  if (!base) return reselect
  const head = db.prepare('SELECT id,number FROM versions WHERE task=? ORDER BY number DESC LIMIT 1').get(d.taskId)!
  if (head.id !== d.expectedLatestVersionId) return failure('stale')
  const body = replaceEnding(String(base.body), d.instruction)
  if (!body) return failure('clarify')
  return { ...ok, body, filename: String(base.filename), note: String(base.note), number: Number(head.number) + 1 }
}

function metadata(db: DatabaseSync, task: string, id: string) {
  return db.prepare(`SELECT v.id AS versionId,v.number,v.base,f.file_id AS fileId,f.filename
    FROM versions v JOIN files f ON f.version=v.id WHERE v.task=? AND v.id=?`).get(task, id)
}

export function issueDraftGrant(db: DatabaseSync, owner: Actor, grantId: string, d: Grant) {
  const active = assistant(db, d.taskId)
  if (active.helper !== d.helper) return denied
  if (d.permission === 'compare') {
    if (metadata(db, d.taskId, d.versionId)?.fileId !== d.fileId) return reselect
    return recordGrant(db, owner, grantId, d, active.epoch, comparison(d.taskId, d))
  }
  if (process.env.BC_CONTINUE_READONLY === '1') return denied
  const source = locate(db, d)
  if (!source.ok) return source
  return recordGrant(db, owner, grantId, d, active.epoch, scope(d))
}

function receipt(db: DatabaseSync, actor: Actor, d: Rewrite, hash: string) {
  const row = db.prepare(`SELECT r.operation,r.grant_id,r.request_digest,r.id receiptId,r.message messageId,
      r.task taskId,r.version versionId,r.actor author,r.request_key requestKey,m.text instruction,
      v.base baseVersionId,v.number resultRevision,b.number sourceRevision,a.expected expectedLatestVersionId,a.reply replyId
    FROM receipts r JOIN messages m ON m.id=r.message LEFT JOIN draft_actions a ON a.receipt=r.id
    LEFT JOIN versions v ON v.id=r.version LEFT JOIN versions b ON b.id=v.base
    WHERE r.actor=? AND r.request_key=?`).get(actor, d.requestKey)
  if (!row) return
  const { operation, grant_id, request_digest, ...saved } = row
  if (operation !== 'continue' || grant_id !== (d.grantId ?? null) || request_digest !== hash) return failure('conflict')
  return { ...ok, status: 'completed', ...saved }
}

// execute() holds BEGIN IMMEDIATE across live authorization, idempotency,
// expected-head check and the final receipt. A replay never needs today's head.
export function rewrite(db: DatabaseSync, actor: Actor, d: Rewrite) {
  const binding = scope(d)
  const auth = authorize(db, actor, d, binding)
  if (!auth.ok || 'status' in auth) return auth
  const saved = receipt(db, actor, d, binding.hash)
  if (saved) return saved
  if (process.env.BC_CONTINUE_READONLY === '1') return denied
  if (db.prepare('SELECT 1 FROM revision_jobs WHERE actor=? AND request_key=?').get(actor, d.requestKey)) {
    return failure('conflict')
  }
  const source = locate(db, d)
  if (!source.ok) return d.grantId && source.error === 'reselect' ? denied : source
  const { taskId } = d
  const message = randomUUID(), reply = randomUUID(), id = randomUUID(), receiptId = randomUUID(), now = Date.now()
  const insert = db.prepare('INSERT INTO messages VALUES (?,?,?,?,?,?,?,?,NULL)')
  insert.run(message, taskId, taskId, auth.owner, actor, now, 'continue', d.instruction)
  insert.run(reply, taskId, taskId, auth.owner, assistant(db, taskId).helper, now, 'reply',
    '已修改结尾，另存为 V' + source.number + '。')
  db.prepare('INSERT INTO versions VALUES (?,?,?,?,?,?)').run(id, taskId, source.number, message, d.baseVersionId, source.body)
  db.prepare('INSERT INTO files VALUES (?,?,?,?,?)').run(id, randomUUID(), source.filename, randomUUID(), source.note)
  db.prepare('INSERT INTO progress(owner,task,updated,version) VALUES (?,?,?,?)').run(auth.owner, taskId, now, id)
  db.prepare('INSERT INTO draft_actions VALUES (?,?,?,?,NULL,?)').run(receiptId, taskId, id, reply, d.expectedLatestVersionId)
  db.prepare('INSERT INTO receipts VALUES (?,?,?,?,?,?,?,?,?)')
    .run(receiptId, actor, d.requestKey, d.grantId ?? null, taskId, 'continue', message, id, binding.hash)
  return receipt(db, actor, d, binding.hash)!
}

// Both sides are checked inside the same read snapshot, including the
// implicit parent. No text is fetched until both permissions are current.
export function compare(db: DatabaseSync, actor: Actor, d: Compare) {
  const { taskId, right } = d
  if (d.left && d.baseGrantId) return failure('invalid')
  const check = (side: File) => authorize(db, actor, { taskId, grantId: side.grantId }, comparison(taskId, side))
  const rightAuth = check(right)
  if (!rightAuth.ok) return denied
  const target = metadata(db, taskId, right.versionId)
  const missing = right.grantId ? denied : reselect
  if (!target || target.fileId !== right.fileId) return missing
  if (!d.left && !target.base) return right.grantId || d.baseGrantId ? denied : { ...ok, status: 'no_base' }
  const base = metadata(db, taskId, d.left?.versionId ?? String(target.base))
  if (!base || base.filename !== target.filename || (d.left && d.left.fileId !== base.fileId)) return missing
  const leftAuth = check(d.left ?? { versionId: String(base.versionId), fileId: String(base.fileId), grantId: d.baseGrantId })
  if (!leftAuth.ok) return denied
  if ('status' in rightAuth) return rightAuth
  if ('status' in leftAuth) return leftAuth
  if (leftAuth.owner !== rightAuth.owner) return denied
  const statement = db.prepare('SELECT body FROM versions WHERE task=? AND id=?')
  const leftBody = String(statement.get(taskId, base.versionId!)!.body)
  const rightBody = String(statement.get(taskId, target.versionId!)!.body)
  // An assistant choosing another pair has no grant for the unseen parent.
  const sourceNumber = target.base === base.versionId ? base.number : !right.grantId && target.base ?
    db.prepare('SELECT number FROM versions WHERE id=? AND task=?').get(target.base, taskId)?.number : undefined
  const project = ({ versionId, fileId, number }: typeof base) => ({ versionId, fileId, number })
  return { ...ok, status: 'compared', taskId, left: project(base), right: project(target),
    ...(sourceNumber && { sourceNumber }), changes: difference(leftBody, rightBody) }
}
