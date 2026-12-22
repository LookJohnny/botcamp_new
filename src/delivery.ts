import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { failure, version, type Actor, type RequestFor } from '../packages/contracts/index.ts'
import type { DraftPlan, DraftProposal } from './service.ts'
import { assistant, reservedEditKey } from './revision.ts'
import { digest } from './site.ts'

type Request = RequestFor<'task.download' | 'task.finalize' | 'task.shorten'>
type Grant = Extract<RequestFor<'grant.issue'>, { permission: 'download' | 'finalize' | 'shorten' }>
const ok = { ok: true, version } as const
const denied = failure('forbidden')

// A legacy grant may recover an existing receipt, but cannot authorize a
// new assistant call or a newly structured finalization. The prefix is
// outside the digest because a B01 submission could contain any string.
export function delegatedDigest(permission: string, hash: string) {
  return ['submit', 'continue', 'shorten', 'finalize'].includes(permission) ?
    'v1:' + digest(JSON.stringify(['agent-network-v1', permission, hash])) : hash
}

function scope(d: Request) {
  const permission = 'fileId' in d ? 'download' : 'expectedGeneration' in d ? 'finalize' : 'shorten'
  const hash = digest(JSON.stringify([permission, d.taskId, d.versionId,
    ...('fileId' in d ? [d.fileId] : [d.instruction, 'expectedGeneration' in d ? d.expectedGeneration : null])]))
  return { permission, hash, key: 'requestKey' in d ? d.requestKey : null }
}

export function validDraftText(value: unknown, limit = 8000): value is string {
  return typeof value === 'string' && value.length <= limit && value.trim() !== '' &&
    value.isWellFormed() && !value.includes('\0')
}

function target(db: DatabaseSync, d: Request, owner: string) {
  const row = db.prepare(`SELECT t.title,v.number,v.body,f.file_id,f.filename,f.note
    FROM tasks t JOIN versions v ON v.task=t.id JOIN files f ON f.version=v.id
    WHERE t.owner=? AND t.id=? AND v.id=?`).get(owner, d.taskId, d.versionId)
  if (!row || ('fileId' in d && row.file_id !== d.fileId)) return failure('reselect')
  const number = Number(row.number)
  const body = String(row.body)
  if ('expectedGeneration' in d) {
    if (d.confirmed !== true) return failure('clarify')
    const current = db.prepare('SELECT max(generation) AS n FROM draft_actions WHERE task=?').get(d.taskId)
    if ((current?.n ?? 0) !== d.expectedGeneration) return failure('conflict')
  } else if ('instruction' in d) {
    const latest = db.prepare('SELECT id FROM versions WHERE task=? ORDER BY number DESC LIMIT 1').get(d.taskId)
    if (latest?.id !== d.versionId) return failure('stale')
  }
  return { ...ok, body, number, title: String(row.title), filename: String(row.filename), note: String(row.note) }
}

export function issueDelivery(db: DatabaseSync, owner: Actor, grantId: string, d: Grant) {
  const active = assistant(db, d.taskId)
  if (active.helper !== d.helper) return denied
  const source = target(db, d, owner)
  if (!source.ok) return source
  return recordGrant(db, owner, grantId, d, active.epoch, scope(d))
}

type Binding = { permission: string, hash: string, key: string | null }
export function recordGrant(db: DatabaseSync, owner: Actor, grantId: string,
  d: { taskId: string, helper: string, expiresAt: number, pending?: boolean }, epoch: number,
  { permission, hash, key }: Binding) {
  db.prepare(`INSERT INTO grants (id,owner,helper,permission,task,expires,request_key,source_digest)
    VALUES (?,?,?,?,?,?,?,?)`).run(grantId, owner, d.helper, permission, d.taskId, d.expiresAt, key, delegatedDigest(permission, hash))
  db.prepare('INSERT INTO approvals VALUES (?,?,?)').run(grantId, epoch, d.pending ? 'pending' : 'approved')
  return { ...ok, grantId, taskId: d.taskId }
}

export function authorize(db: DatabaseSync, actor: Actor, d: { taskId: string, grantId?: string }, binding: Binding) {
  if (!d.grantId) {
    return db.prepare('SELECT 1 FROM tasks WHERE id=? AND owner=?').get(d.taskId, actor) ?
      { ...ok, owner: actor } : denied
  }
  const { helper, epoch } = assistant(db, d.taskId)
  if (actor !== helper) return denied
  const row = db.prepare(`SELECT g.owner,p.state FROM grants g JOIN approvals p ON p.grant_id=g.id
    JOIN tasks t ON t.id=g.task AND t.owner=g.owner
    WHERE g.id=? AND g.task=? AND g.helper=? AND g.permission=? AND g.request_key IS ?
      AND (g.source_digest=? OR (g.source_digest=? AND EXISTS (SELECT 1 FROM receipts WHERE grant_id=g.id)))
      AND p.epoch=? AND g.revoked=0 AND g.expires>?`).get(
    d.grantId, d.taskId, actor, binding.permission, binding.key,
    delegatedDigest(binding.permission, binding.hash), binding.hash, epoch, Date.now())
  if (row?.state === 'pending') return { ...ok, status: 'pending' as const, grantId: d.grantId }
  return row?.state === 'approved' ? { ...ok, owner: String(row.owner) } : denied
}

function fileLabel(title: string, number: number, body: string) {
  const stem = title.replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, '_').replace(/^[. ]+|[. ]+$/g, '')
  // A short checksum distinguishes different texts even when task title and
  // version number collide. It depends only on the authorized file.
  return (stem || '稿件') + '-V' + number + '-' + digest(body).slice(0, 8) + '.txt'
}

// execute() owns the transaction. Check live permission even on replay, but
// check the mutable head / selection only when committing a NEW action.
export function deliver(db: DatabaseSync, actor: Actor, d: Request, proposal?: DraftProposal) {
  const binding = scope(d)
  const auth = authorize(db, actor, d, binding)
  if (!auth.ok || 'status' in auth) return auth
  const { taskId } = d
  if ('requestKey' in d) {
    const prior = db.prepare(`SELECT r.id,r.grant_id,r.operation,r.request_digest,a.version,v.number
      FROM receipts r LEFT JOIN draft_actions a ON a.receipt=r.id LEFT JOIN versions v ON v.id=a.version
      WHERE r.actor=? AND r.request_key=?`).get(actor, d.requestKey)
    if (prior) {
      if (prior.operation !== binding.permission || prior.grant_id !== (d.grantId ?? null) ||
          prior.request_digest !== binding.hash) return failure('conflict')
      if (!prior.version) return failure('unavailable')
      return { ...ok, status: 'completed', versionId: prior.version, number: prior.number, receiptId: prior.id }
    }
    if (reservedEditKey(db, actor, d.requestKey, binding.permission === 'shorten' ? 'shorten' : undefined)) {
      return failure('conflict')
    }
  }
  const source = target(db, d, auth.owner)
  if (!source.ok) return d.grantId ? denied : source
  if ('fileId' in d) {
    return { ...ok, status: 'ready', filename: fileLabel(source.title, source.number, source.body), body: source.body }
  }
  const choice = 'expectedGeneration' in d
  if (choice && process.env.BC_FINAL_READONLY === '1') return denied
  const active = assistant(db, taskId)
  if (!choice) {
    if (!proposal) return { agent: true, owner: auth.owner, epoch: active.epoch, hash: binding.hash,
      context: { operation: 'shorten', body: source.body, instruction: d.instruction } } satisfies DraftPlan
    if (d.phase !== 'confirm' || !d.previewId) return failure('invalid')
    if (!validDraftText(proposal.body) || proposal.body.length >= source.body.length) return failure('unavailable')
  }
  const message = randomUUID(), reply = randomUUID(), receiptId = randomUUID(), now = Date.now()
  const versionId = choice ? d.versionId : randomUUID()
  const number = choice ? source.number : source.number + 1
  const insert = db.prepare('INSERT INTO messages VALUES (?,?,?,?,?,?,?,?,NULL)')
  insert.run(message, taskId, taskId, auth.owner, actor, now, binding.permission, d.instruction)
  insert.run(reply, taskId, taskId, auth.owner, active.helper, now, 'reply',
    choice ? '已把 V' + number + ' 标为定稿。' : '已缩短文稿，另存为 V' + number + '。')
  if (!choice) {
    db.prepare('INSERT INTO versions VALUES (?,?,?,?,?,?)').run(versionId, taskId, number, message, d.versionId, proposal!.body)
    db.prepare('INSERT INTO files VALUES (?,?,?,?,?)').run(versionId, randomUUID(), source.filename, randomUUID(), source.note)
    db.prepare('INSERT INTO progress(owner,task,updated,version) VALUES (?,?,?,?)').run(auth.owner, taskId, now, versionId)
  }
  db.prepare('INSERT INTO draft_actions(receipt,task,version,reply,generation) VALUES (?,?,?,?,?)')
    .run(receiptId, taskId, versionId, reply, choice ? d.expectedGeneration + 1 : null)
  db.prepare('INSERT INTO receipts VALUES (?,?,?,?,?,?,?,?,?)')
    .run(receiptId, actor, d.requestKey, d.grantId ?? null, taskId, binding.permission, message, choice ? null : versionId, binding.hash)
  if (d.grantId) {
    const live=authorize(db,actor,d,binding)
    if (!live.ok || 'status' in live) return denied
  }
  return { ...ok, status: 'completed', versionId, number, receiptId }
}
