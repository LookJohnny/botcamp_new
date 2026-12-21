import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { ZodError } from 'zod'
import {
  failure, input, method, owners, result, version,
  type Actor, type Operation, type RequestFor, type ResponseFor,
} from '../packages/contracts/index.ts'
import { digest } from './site.ts'

const ok = { version, ok: true } as const
const denied = failure('forbidden')
const isOwner = (actor: Actor) => owners.some(owner => owner === actor)

function authorize(db: DatabaseSync, actor: Actor, data: RequestFor<'grant.issue'>) {
  if (!isOwner(actor)) return denied
  const now = Date.now()
  if (data.expiresAt <= now || data.expiresAt > now + 86400000) return failure('invalid')
  const grantId = randomUUID()
  const taskId = data.permission === 'read' ? data.taskId : randomUUID()
  if (data.permission === 'read' &&
      !db.prepare('SELECT id FROM tasks WHERE id=? AND owner=?').get(taskId, actor)) return denied
  db.prepare(`INSERT INTO grants
    (id, owner, helper, permission, task, expires, request_key, source_digest)
    VALUES (?,?,?,?,?,?,?,?)`).run(grantId, actor, data.helper, data.permission, taskId, data.expiresAt,
      data.permission === 'submit' ? data.requestKey : null,
      data.permission === 'submit' ? digest(data.text) : null)
  return { ...ok, grantId, taskId }
}

const delivery = `
  SELECT tasks.id AS taskId, tasks.title, tasks.created AS createdAt, messages.id AS messageId,
         messages.text, versions.id AS versionId, versions.body, receipts.id AS receiptId,
         receipts.grant_id AS grantId
  FROM tasks JOIN messages ON messages.task=tasks.id
  JOIN versions ON versions.message=messages.id JOIN receipts ON receipts.task=tasks.id
`

function read(db: DatabaseSync, actor: Actor, taskId: string) {
  const row = db.prepare(delivery + `
    WHERE tasks.id=? AND (tasks.owner=? OR EXISTS (
      SELECT 1 FROM grants WHERE task=tasks.id AND owner=tasks.owner AND helper=?
      AND permission='read' AND expires>? AND revoked=0
    ))`).get(taskId, actor, actor, Date.now())
  if (!row) return denied
  return {
    ...ok, taskId, title: row.title, createdAt: row.createdAt,
    message: { messageId: row.messageId, text: row.text },
    history: [{ versionId: row.versionId, number: 1, sourceId: row.messageId, method, body: row.body }],
    ...(isOwner(actor) ? { receiptId: row.receiptId } : {}),
  }
}

function submit(db: DatabaseSync, actor: Actor, data: RequestFor<'task.submit'>) {
  const { text, requestKey } = data
  const now = Date.now()
  let owner: string = actor
  let grantId: string | null = null
  if ('grantId' in data) {
    if (isOwner(actor)) return denied
    const grant = db.prepare(`
      SELECT owner FROM grants WHERE id=? AND helper=? AND permission='submit'
      AND task=? AND request_key=? AND source_digest=? AND expires>? AND revoked=0
    `).get(data.grantId, actor, data.taskId, requestKey, digest(text), now)
    if (!grant || typeof grant.owner !== 'string') return denied
    owner = grant.owner
    grantId = data.grantId
  } else if (!isOwner(actor)) {
    return denied
  }

  const previous = db.prepare(delivery + ' WHERE receipts.actor=? AND receipts.request_key=?').get(actor, requestKey)
  if (previous) {
    if (previous.grantId !== grantId || previous.text !== text) return failure('conflict')
    const { taskId, messageId, versionId, receiptId } = previous
    return { ...ok, taskId, messageId, versionId, receiptId }
  }
  const taskId = 'taskId' in data ? data.taskId : randomUUID()
  const messageId = randomUUID()
  const versionId = randomUUID()
  const receiptId = randomUUID()
  const lines = text.split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean)
  const title = Array.from(lines[0]!).slice(0, 48).join('')
  const body = lines.map((line, index) => (index + 1) + '. ' + line).join('\n')
  db.prepare('INSERT INTO tasks VALUES (?,?,?,?)').run(taskId, owner, title, now)
  db.prepare('INSERT INTO messages VALUES (?,?,?)').run(messageId, taskId, text)
  db.prepare('INSERT INTO versions VALUES (?,?,?)').run(versionId, messageId, body)
  db.prepare('INSERT INTO receipts VALUES (?,?,?,?,?)').run(receiptId, actor, requestKey, grantId, taskId)
  return { ...ok, taskId, messageId, versionId, receiptId }
}

function route(db: DatabaseSync, actor: Actor, name: Operation, body: unknown) {
  switch (name) {
    case 'session.info':
      input[name].parse(body)
      return { ...ok, actor }
    case 'task.list':
      input[name].parse(body)
      if (!isOwner(actor)) return denied
      return { ...ok, tasks: db.prepare(`
        SELECT id AS taskId, title, created AS createdAt FROM tasks
        WHERE owner=? ORDER BY created DESC, rowid DESC`).all(actor) }
    case 'grant.issue':
      return authorize(db, actor, input[name].parse(body))
    case 'grant.revoke': {
      const { grantId } = input[name].parse(body)
      if (!isOwner(actor)) return denied
      const change = db.prepare('UPDATE grants SET revoked=1 WHERE id=? AND owner=?').run(grantId, actor)
      return change.changes ? { ...ok, grantId } : denied
    }
    case 'task.read':
      return read(db, actor, input[name].parse(body).taskId)
    case 'task.submit':
      return submit(db, actor, input[name].parse(body))
  }
}

export function execute<Name extends Operation>(
  db: DatabaseSync, token: string, name: Name, body: unknown,
): ResponseFor<Name> {
  try {
    db.exec('BEGIN IMMEDIATE')
    const identity = db.prepare('SELECT actor FROM identities WHERE digest=?').get(digest(token))
    if (!identity) {
      db.exec('ROLLBACK')
      return failure('unauthenticated')
    }
    let value: unknown
    try {
      value = route(db, identity.actor as Actor, name, body)
    } catch (error) {
      if (!(error instanceof ZodError)) throw error
      value = failure('invalid')
    }
    const outcome = result[name].parse(value)
    db.exec(outcome.ok ? 'COMMIT' : 'ROLLBACK')
    return outcome
  } catch {
    if (db.isTransaction) db.exec('ROLLBACK')
    return failure('unavailable')
  }
}
