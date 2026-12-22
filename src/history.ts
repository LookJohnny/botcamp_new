import type { DatabaseSync } from 'node:sqlite'
import { digest } from './site.ts'
import { failure, method, version, type Actor, type RequestFor } from '../packages/contracts/index.ts'

const ok = { version, ok: true } as const

// A cursor freezes the progress sequence. A task updated between pages is still
// returned at its previous position, with the version it had at that point.
export function list(db: DatabaseSync, actor: Actor, page: RequestFor<'task.list'>, title?: string) {
  const limit = page.limit ?? 3
  const snapshot = page.cursor?.snapshot ??
    Number(db.prepare('SELECT coalesce(max(seq),0) AS seq FROM progress WHERE owner=?').get(actor)!.seq)
  // Exact-title lookup starts at title_scope, even when the matching tasks
  // are buried under years of unrelated activity. The unfiltered feed uses recent.
  const scope = title ? `
    FROM tasks t JOIN progress p ON p.seq=(
      SELECT max(seq) FROM progress WHERE task=t.id AND seq<=:snapshot
    ) JOIN versions v ON v.id=p.version
    WHERE t.owner=:actor AND t.title=:title AND p.seq<:before
  ` : `
    FROM progress p JOIN tasks t ON t.id=p.task JOIN versions v ON v.id=p.version
    WHERE p.owner=:actor AND p.seq<=:snapshot AND p.seq<:before
      AND p.seq=(SELECT max(seq) FROM progress WHERE task=p.task AND seq<=:snapshot)
  `
  const rows = db.prepare(`
    SELECT p.seq, t.id AS taskId, t.title, t.created AS createdAt, p.updated AS updatedAt,
      v.id AS versionId, v.number, substr(v.body,1,120) AS excerpt
    ${scope} ORDER BY p.seq DESC LIMIT :take
  `).all({ actor, snapshot, before: page.cursor?.before ?? Number.MAX_SAFE_INTEGER, take: limit + 1,
    ...(title ? { title } : {}) })
  const next = rows.length > limit ? { snapshot, before: rows[limit - 1]!.seq } : undefined
  return { ...ok, tasks: rows.slice(0, limit).map(({ seq, ...summary }) => summary), ...(next && { next }) }
}

const messages = `
  SELECT m.rowid AS seq, m.id AS messageId, m.assigned AS taskId, m.task AS originTaskId,
    t.title, m.text, m.author, m.created AS createdAt, m.kind, m.addition, v.id AS versionId, v.number
  FROM messages m JOIN tasks t ON t.id=m.assigned LEFT JOIN versions v ON v.id=(
    SELECT id FROM versions WHERE message=m.id ORDER BY number DESC LIMIT 1)
`

export function chat(db: DatabaseSync, actor: Actor, before = Number.MAX_SAFE_INTEGER) {
  const rows = db.prepare(messages + ' WHERE m.owner=? AND m.rowid<? ORDER BY m.rowid DESC LIMIT 13').all(actor, before)
  return { ...ok, messages: rows.slice(0, 12).map(({ seq, ...message }) => {
    if (message.kind !== 'review' && message.kind !== 'review_reply') return message
    const link = message.kind === 'review' ?
      db.prepare('SELECT q.id FROM receipts r JOIN reviews q ON q.receipt=r.id WHERE r.message=?') :
      db.prepare('SELECT id FROM reviews WHERE reply=?')
    return { ...message, reviewId: link.get(message.messageId!)!.id }
  }),
    ...(rows.length > 12 && { next: rows[11]!.seq }) }
}

export function read(db: DatabaseSync, actor: Actor, taskId: string) {
  const task = db.prepare(`
    SELECT id AS taskId, title, created AS createdAt, owner FROM tasks
    WHERE id=? AND (owner=? OR EXISTS (
      SELECT 1 FROM grants WHERE task=tasks.id AND owner=tasks.owner AND helper=?
      AND permission='read' AND expires>? AND revoked=0
    ))`).get(taskId, actor, actor, Date.now())
  if (!task) return failure('forbidden')
  const { owner, ...summary } = task
  const rows = db.prepare(`
    SELECT v.id AS versionId, v.number, v.body, v.base AS baseVersionId, m.id AS sourceId,
      m.text AS instruction, m.kind, m.author, m.created AS createdAt, r.id AS receiptId,
      r.request_digest AS requestDigest, h.id AS legacy, c.receipt AS generated,
      a.expected AS previous, a.reply AS answer, e.expected, e.start, e.end, e.excerpt, e.reply, e.engine
    FROM versions v JOIN messages m ON m.id=v.message LEFT JOIN receipts r ON r.version=v.id
    LEFT JOIN agent_history h ON h.kind='receipt' AND h.id=r.id
    LEFT JOIN agent_calls c ON c.receipt=r.id
    LEFT JOIN draft_actions a ON a.receipt=r.id
    LEFT JOIN revisions e ON e.version=v.id
    WHERE v.task=? ORDER BY v.number`).all(taskId)
  const first = rows[0]!
  // A legacy receipt proves the original method. Missing call provenance
  // for a new generated draft must not silently relabel it as a legacy one.
  const saved = first.requestDigest === digest(JSON.stringify(['save', task.title, first.instruction])) &&
    first.body === first.instruction
  if (rows.some(row => row.receiptId && !row.legacy && !row.generated &&
      (row.number === 1 ? !saved : row.kind === 'continue' || row.kind === 'shorten'))) return failure('unavailable')
  const history = rows.map(({ receiptId, requestDigest, legacy, generated, kind, previous, answer, expected,
    start, end, excerpt, reply, engine, ...row }) => row.number === 1 ?
    { versionId: row.versionId, number: 1, method: generated ? '用户授权助手' : saved ? '原样保存' : method,
      sourceId: row.sourceId, body: row.body } :
    { ...row, method: previous ? (generated ? '助手续写' : '改写结尾') : expected ? '选区改稿' :
      kind === 'shorten' ? (generated ? '助手缩短' : '本地缩短') : receiptId ? '本地文字追加' : '历史快照',
      ...(previous && { continuation: { expectedLatestVersionId: previous, replyId: answer } }),
      ...(expected && { selection: { expectedLatestVersionId: expected, start, end, excerpt, replyId: reply, engine } }),
      ...(owner === actor && receiptId && { receiptId }) })
  const files = db.prepare(`SELECT f.version AS versionId, f.file_id AS fileId, f.filename, f.note_id AS noteId, f.note
    FROM versions v JOIN files f ON f.version=v.id WHERE v.task=? ORDER BY v.number`).all(taskId)
  // A moved-in message is visible here only to the owner. A read grant
  // on this task still covers its original version sources. Personal notes
  // are private evidence and require a separate grant for review.
  const discussion = db.prepare(messages + `
    WHERE m.assigned=? AND m.kind NOT IN ('review','review_reply')
      AND (m.owner=? OR (m.task=m.assigned AND (m.kind!='note' OR m.author!=m.owner))) ORDER BY m.rowid
  `).all(taskId, actor).map(({ seq, ...message }) => message)
  const personalFinal = db.prepare(`SELECT d.version AS versionId, v.number, d.generation
    FROM draft_actions d JOIN versions v ON v.id=d.version
    WHERE d.task=? AND d.generation IS NOT NULL ORDER BY d.generation DESC LIMIT 1`).get(taskId)
  return { ...ok, ...summary, ...(process.env.BC_CONTINUE_READONLY === '1' && { continuationPaused: true }),
    reviewExplicitOnly: true,
    ...(personalFinal && { personalFinal }), author: first.author, history, files, discussion,
    message: { messageId: first.sourceId, text: first.instruction },
    ...(owner === actor && first.receiptId && { receiptId: first.receiptId }) }
}
