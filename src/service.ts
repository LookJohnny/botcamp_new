import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { ZodError } from 'zod'
import {
  failure, input, owners, result, version,
  type Actor, type Operation, type RequestFor, type ResponseFor,
} from '../packages/contracts/index.ts'
import { compare, issueDraftGrant, rewrite } from './continuation.ts'
import { deliver, issueDelivery } from './delivery.ts'
import { chat, list, read } from './history.ts'
import { decide, issueSelection, status } from './revision.ts'
import { issueReview, listReviews, readReview, review } from './review.ts'
import { digest, identify } from './site.ts'

const ok = { version, ok: true } as const
const denied = failure('forbidden')
const isOwner = (actor: Actor) => owners.some(owner => owner === actor)

type Edit = RequestFor<'task.append' | 'task.note' | 'message.move'>
type Write = Edit | RequestFor<'task.submit'>

// Share the exact field order between grant issuance and invocation. Keep the
// B01 digest format for its outstanding one-shot grants.
function fingerprint(data: Write) {
  if ('action' in data) return digest(data.text)
  if ('messageId' in data) return digest(JSON.stringify([data.taskId, data.messageId, data.targetTaskId]))
  if ('baseVersionId' in data) return digest(JSON.stringify([data.taskId, data.baseVersionId,
    data.expectedLatestVersionId, data.instruction, data.text]))
  return digest(JSON.stringify([data.taskId, data.text]))
}

function owns(db: DatabaseSync, owner: string, taskId: string) {
  return !!db.prepare('SELECT 1 FROM tasks WHERE id=? AND owner=?').get(taskId, owner)
}

function head(db: DatabaseSync, taskId: string) {
  return db.prepare('SELECT id, number FROM versions WHERE task=? ORDER BY number DESC LIMIT 1').get(taskId)!
}

function validateEdit(db: DatabaseSync, owner: string, data: Edit) {
  if ('messageId' in data) {
    if (!owns(db, owner, data.targetTaskId)) return denied
    if (data.taskId === data.targetTaskId) return failure('invalid')
    const message = db.prepare(`SELECT assigned FROM messages WHERE id=? AND owner=?
      AND kind NOT IN ('review','review_reply')`).get(data.messageId, owner)
    if (!message) return denied
    if (message.assigned !== data.taskId) return failure('conflict')
  } else if ('baseVersionId' in data) {
    if (head(db, data.taskId).id !== data.expectedLatestVersionId) return failure('conflict')
    if (!db.prepare('SELECT 1 FROM versions WHERE task=? AND id=?').get(data.taskId, data.baseVersionId)) return denied
  }
}

function authorize(db: DatabaseSync, actor: Actor, data: RequestFor<'grant.issue'>) {
  if (!isOwner(actor)) return denied
  const now = Date.now()
  if (data.expiresAt <= now || data.expiresAt > now + 86400000) return failure('invalid')
  const grantId = randomUUID()
  const taskId = data.permission === 'submit' ? randomUUID() : data.taskId
  if (data.permission !== 'submit' && !owns(db, actor, taskId)) return denied
  if (data.permission === 'review' || data.permission === 'review_source' ||
      data.permission === 'review_history' || data.permission === 'review_draft') return issueReview(db, actor, grantId, data)
  if (data.permission === 'continue' || data.permission === 'compare') return issueDraftGrant(db, actor, grantId, data)
  if (data.permission === 'download' || data.permission === 'finalize' || data.permission === 'shorten') {
    return issueDelivery(db, actor, grantId, data)
  }
  if (data.permission === 'request' || data.permission === 'revise') return issueSelection(db, actor, grantId, data)
  if (data.permission !== 'submit' && data.permission !== 'read') {
    const problem = validateEdit(db, actor, data)
    if (problem) return problem
  }
  db.prepare(`INSERT INTO grants
    (id, owner, helper, permission, task, expires, request_key, source_digest)
    VALUES (?,?,?,?,?,?,?,?)`).run(grantId, actor, data.helper, data.permission, taskId, data.expiresAt,
      data.permission === 'read' ? null : data.requestKey,
      data.permission === 'read' ? null : data.permission === 'submit' ? digest(data.text) : fingerprint(data))
  return { ...ok, grantId, taskId }
}

function progress(db: DatabaseSync, owner: string, taskId: string, now: number) {
  db.prepare('INSERT INTO progress(owner,task,updated,version) VALUES (?,?,?,?)')
    .run(owner, taskId, now, head(db, taskId).id!)
}

function write(db: DatabaseSync, actor: Actor, data: Write) {
  const operation = 'action' in data ? 'submit' : 'messageId' in data ? 'move' : 'baseVersionId' in data ? 'append' : 'note'
  const now = Date.now()
  const { requestKey } = data
  const grantId = 'grantId' in data ? data.grantId ?? null : null
  const taskId = 'taskId' in data ? data.taskId : randomUUID()
  const hash = fingerprint(data)
  let owner: string = actor
  if (grantId) {
    if (isOwner(actor)) return denied
    const grant = db.prepare(`
      SELECT owner FROM grants WHERE id=? AND helper=? AND permission=? AND task=?
        AND request_key=? AND source_digest=? AND expires>? AND revoked=0
    `).get(grantId, actor, operation, taskId, requestKey, hash, now)
    if (typeof grant?.owner !== 'string') return denied
    owner = grant.owner
  } else if (!isOwner(actor)) return denied
  if (operation !== 'submit' && !owns(db, owner, taskId)) return denied
  if ('targetTaskId' in data && !owns(db, owner, data.targetTaskId)) return denied

  // Authorization always precedes replay. State-dependent checks follow it so a
  // successful append or move can still recover the original receipt.
  const previous = db.prepare(`
    SELECT r.id AS receiptId, r.operation, r.task AS taskId, r.message AS messageId, r.version AS versionId,
      r.grant_id AS grantId, r.request_digest AS hash, m.text
    FROM receipts r JOIN messages m ON m.id=r.message WHERE r.actor=? AND r.request_key=?
  `).get(actor, requestKey)
  if (previous) {
    if (previous.grantId !== grantId || previous.operation !== operation ||
        (previous.hash === null ? !('action' in data) || previous.text !== data.text : previous.hash !== hash)) {
      return failure('conflict')
    }
    const { taskId, messageId, versionId, receiptId } = previous
    return { ...ok, taskId, messageId, receiptId, ...(versionId && { versionId }) }
  }

  if (db.prepare('SELECT 1 FROM revision_jobs WHERE actor=? AND request_key=?').get(actor, requestKey)) {
    return failure('conflict')
  }
  if (!('action' in data)) {
    const problem = validateEdit(db, owner, data)
    if (problem) return problem
  }
  const messageId = 'messageId' in data ? data.messageId : randomUUID()
  const receiptId = randomUUID()
  const target = 'targetTaskId' in data ? data.targetTaskId : taskId
  let versionId: string | null = null
  if ('messageId' in data) {
    db.prepare('UPDATE messages SET assigned=? WHERE id=?').run(target, messageId)
    progress(db, owner, taskId, now)
  } else {
    let body: string | undefined
    let number = 1
    if ('action' in data) {
      const lines = data.text.split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean)
      const title = Array.from(lines[0]!).slice(0, 48).join('')
      body = lines.map((line, index) => (index + 1) + '. ' + line).join('\n')
      db.prepare('INSERT INTO tasks VALUES (?,?,?,?)').run(taskId, owner, title, now)
    } else if ('baseVersionId' in data) {
      const base = db.prepare('SELECT body FROM versions WHERE id=? AND task=?').get(data.baseVersionId, taskId)!
      body = base.body + '\n' + data.text
      number = Number(head(db, taskId).number) + 1
    }
    db.prepare('INSERT INTO messages VALUES (?,?,?,?,?,?,?,?,?)').run(messageId, taskId, taskId, owner, actor, now,
      operation === 'submit' ? 'organize' : operation, 'instruction' in data ? data.instruction : data.text,
      'instruction' in data ? data.text : null)
    if (body !== undefined) {
      versionId = randomUUID()
      db.prepare('INSERT INTO versions VALUES (?,?,?,?,?,?)').run(versionId, taskId, number, messageId,
        'baseVersionId' in data ? data.baseVersionId : null, body)
      const source = 'baseVersionId' in data ? db.prepare('SELECT filename,note FROM files WHERE version=?').get(data.baseVersionId) : null
      db.prepare('INSERT INTO files VALUES (?,?,?,?,?)').run(versionId, randomUUID(), source?.filename ?? '正文.txt',
        randomUUID(), source?.note ?? '')
    }
  }
  progress(db, owner, target, now)
  db.prepare('INSERT INTO receipts VALUES (?,?,?,?,?,?,?,?,?)')
    .run(receiptId, actor, requestKey, grantId, target, operation, messageId, versionId, hash)
  return { ...ok, taskId: target, messageId, receiptId, ...(versionId && { versionId }) }
}

type SyncOperation = Exclude<Operation, 'task.revise'>
function route(db: DatabaseSync, actor: Actor, name: SyncOperation, body: unknown, key: string) {
  switch (name) {
    case 'session.open': {
      const { sessionDigest } = input[name].parse(body)
      if (!isOwner(actor) || !db.prepare('SELECT 1 FROM identities WHERE digest=?').get(key)) return denied
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
      db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(sessionDigest, actor, Date.now() + 86400000)
      return ok
    }
    case 'session.logout':
      input[name].parse(body)
      return db.prepare('DELETE FROM sessions WHERE digest=?').run(key).changes ? ok : denied
    case 'assistant.switch': {
      const { taskId, helper } = input[name].parse(body)
      if (!isOwner(actor) || !owns(db, actor, taskId)) return denied
      db.prepare(`INSERT INTO assistants VALUES (?,?,1) ON CONFLICT(task)
        DO UPDATE SET helper=excluded.helper,epoch=epoch+1`).run(taskId, helper)
      return { ...ok, taskId }
    }
    case 'grant.decide':
      return isOwner(actor) ? decide(db, actor, input[name].parse(body)) : denied
    case 'revision.status':
      return status(db, actor, input[name].parse(body))
    case 'session.info':
      input[name].parse(body)
      return { ...ok, actor }
    case 'task.list':
      return isOwner(actor) ? list(db, actor, input[name].parse(body)) : denied
    case 'task.choose': {
      if (!isOwner(actor)) return denied
      const data = input[name].parse(body)
      return { ...list(db, actor, data, data.title), status: 'choose', instruction: data.instruction }
    }
    case 'chat.list':
      return isOwner(actor) ? chat(db, actor, input[name].parse(body).before) : denied
    case 'grant.issue':
      return authorize(db, actor, input[name].parse(body))
    case 'grant.revoke': {
      const { grantId } = input[name].parse(body)
      if (!isOwner(actor)) return denied
      const change = db.prepare('UPDATE grants SET revoked=1 WHERE id=? AND owner=?').run(grantId, actor)
      return change.changes ? { ...ok, grantId } : denied
    }
    case 'task.review':
      return review(db, actor, input[name].parse(body))
    case 'review.read':
      return readReview(db, actor, input[name].parse(body))
    case 'review.list':
      return listReviews(db, actor, input[name].parse(body))
    case 'task.continue':
      return rewrite(db, actor, input[name].parse(body))
    case 'task.compare':
      return compare(db, actor, input[name].parse(body))
    case 'task.download':
    case 'task.finalize':
    case 'task.shorten':
      return deliver(db, actor, input[name].parse(body))
    case 'task.read':
      return read(db, actor, input[name].parse(body).taskId)
    case 'task.submit':
    case 'task.append':
    case 'task.note':
    case 'message.move':
      return write(db, actor, input[name].parse(body))
  }
}

export function execute<Name extends SyncOperation>(
  db: DatabaseSync, token: string, name: Name, body: unknown,
): ResponseFor<Name> {
  try {
    if (name === 'review.read') {
      // A WAL snapshot can outlive a revocation. Check for commits from
      // other connections outside both ends of the transaction. On change,
      // discard the entire response and reauthorize under the writer lock.
      const version = db.prepare('PRAGMA data_version')
      const before = version.get()!.data_version
      const reply = transaction(true)
      if (!reply.ok || version.get()!.data_version === before) return reply
    }
    return transaction(['session.info', 'review.list', 'task.list', 'task.choose', 'chat.list',
      'task.read', 'task.download', 'task.compare', 'revision.status'].includes(name))
  } catch {
    if (db.isTransaction) db.exec('ROLLBACK')
    return failure('unavailable')
  }

  function transaction(readonly: boolean): ResponseFor<Name> {
    db.exec(readonly ? 'BEGIN' : 'BEGIN IMMEDIATE')
    const identity = identify(db, token)
    if (!identity) {
      db.exec('ROLLBACK')
      return failure('unauthenticated')
    }
    let value: unknown
    try {
      value = route(db, identity, name, body, digest(token))
    } catch (error) {
      if (!(error instanceof ZodError)) throw error
      // Keep malformed envelopes invalid. An empty or split UTF-16 excerpt
      // from a selection must tell the client to discard that range.
      const paths = error.issues.map(issue => issue.path.join('.'))
      const badSelection = name === 'task.review' && paths.includes('scope.excerpt') &&
        paths.every(path => path === 'scope.excerpt' || path === 'focus') &&
        error.issues.every(issue => issue.code === 'too_small' || issue.code === 'custom')
      value = failure(badSelection ? 'reselect' : 'invalid')
    }
    const outcome = result[name].parse(value)
    if (outcome.ok && (name === 'task.review' || name === 'review.read' || name === 'review.list') &&
        identify(db, token) !== identity) {
      db.exec('ROLLBACK')
      return failure('unauthenticated')
    }
    db.exec(outcome.ok ? 'COMMIT' : 'ROLLBACK')
    return outcome
  }
}
