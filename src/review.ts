import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { failure, version, type Actor, type RequestFor } from '../packages/contracts/index.ts'
import { isReviewQuestion, normalizeClaim, opinion, questionText } from '../packages/contracts/review.ts'
import { authorize, recordGrant } from './delivery.ts'
import { assistant } from './revision.ts'
import { digest } from './site.ts'

type Request = RequestFor<'task.review'>
type Lookup = RequestFor<'review.read'>
type Grant = Extract<RequestFor<'grant.issue'>, { permission: 'review' | 'review_draft' | 'review_source' | 'review_history' }>
type Target = Pick<Request, 'taskId' | 'versionId' | 'fileId'>
const ok = { version, ok: true } as const
const denied = failure('forbidden')
const reselect = failure('reselect')
const method = '本地资料核对'

function bind(permission: Grant['permission'], parts: unknown[], key: string | null = null) {
  return { permission, key, hash: digest(JSON.stringify([permission, ...parts])) }
}

function action(d: Request) {
  return bind('review', [d.taskId, d.versionId, d.fileId, d.scope, d.focus, d.question, d.materialIds], d.requestKey)
}

function draft(d: Target) { return bind('review_draft', [d.taskId, d.versionId, d.fileId]) }
function history(d: Lookup) { return bind('review_history', [d.taskId, d.reviewId]) }
function material(task: string, id: string) { return bind('review_source', [task, id]) }

function locate(db: DatabaseSync, d: Target) {
  return db.prepare(`SELECT v.number,v.body FROM versions v JOIN files f ON v.id=f.version
    WHERE v.task=? AND v.id=? AND f.file_id=?`).get(d.taskId, d.versionId, d.fileId)
}

// A material is a personal note in its original task. Moving it out of scope
// also closes access to any saved conclusion that used it.
const personalNote = `FROM messages WHERE id=? AND task=? AND assigned=task
  AND author=owner AND kind='note'`

function sources(db: DatabaseSync, owner: string, task: string, ids: string[]) {
  if (new Set(ids).size !== ids.length) return
  const notes = []
  for (const messageId of ids) {
    const row = db.prepare(`SELECT text ${personalNote} AND owner=?`).get(messageId, task, owner)
    if (!row) return
    notes.push({ messageId, text: String(row.text) })
  }
  return notes
}

function checkQuote(db: DatabaseSync, d: Request) {
  const row = locate(db, d)
  if (!row) return reselect
  const body = String(row.body)
  const { scope, focus } = d
  if (scope.kind === 'selection') {
    if (scope.start < 0 || scope.start >= scope.end || scope.end > body.length ||
        body.slice(scope.start, scope.end) !== scope.excerpt || scope.excerpt.trim() !== focus) return reselect
  } else if (scope.bodyDigest !== digest(body) || !body.includes(focus)) return reselect
  if (!isReviewQuestion(d.question, focus)) return failure('clarify')
  return { ...ok, number: Number(row.number) }
}

export function issueReview(db: DatabaseSync, owner: Actor, id: string, d: Grant) {
  const current = assistant(db, d.taskId)
  if (current.helper !== d.helper) return denied
  const grant = (binding: ReturnType<typeof bind>) => recordGrant(db, owner, id, d, current.epoch, binding)
  switch (d.permission) {
    case 'review_draft': return locate(db, d) ? grant(draft(d)) : reselect
    case 'review_source': return sources(db, owner, d.taskId, [d.messageId]) ? grant(material(d.taskId, d.messageId)) : denied
    case 'review_history':
      return db.prepare('SELECT 1 FROM reviews WHERE id=? AND task=?').get(d.reviewId, d.taskId) ?
        grant(history(d)) : denied
    case 'review': {
      const target = checkQuote(db, d)
      if (!target.ok) return target
      return sources(db, owner, d.taskId, d.materialIds) ? grant(action(d)) : denied
    }
  }
}

// Check the draft before any attempt to resolve the excerpt, then check every
// source grant before reading any text. Neither action nor history implies read.
function access(db: DatabaseSync, actor: Actor, d: Request | Lookup, target: Target, ids: string[],
  auth = authorize(db, actor, d, 'reviewId' in d ? history(d) : action(d))) {
  const { taskId, draftGrantId, sourceGrantIds = [], grantId } = d
  if (!auth.ok || new Set(ids).size !== ids.length) return denied
  let pending
  if (grantId) {
    if (!draftGrantId || sourceGrantIds.length !== ids.length) return denied
    const file = authorize(db, actor, { taskId, grantId: draftGrantId }, draft(target))
    if (!file.ok) return denied
    if ('status' in file) pending = file
    for (const [index, id] of ids.entries()) {
      const permission = authorize(db, actor, { taskId, grantId: sourceGrantIds[index] }, material(taskId, id))
      if (!permission.ok) return denied
      if ('status' in permission) pending ??= permission
    }
    // A lookup supplies no scope. Pending draft/source grants must not make
    // guesses about a private record's source count or order distinguishable.
    if (pending && 'reviewId' in d) return denied
  } else if (draftGrantId || sourceGrantIds.length) return denied
  // For delegated requests, validate every membership before returning
  // pending or reading text. Owners validate the quote before resolving notes.
  if (grantId && ids.length) {
    const member = db.prepare(`SELECT 1 ${personalNote} AND owner=(SELECT owner FROM tasks WHERE id=?)`)
    if (ids.some(id => !member.get(id, taskId, taskId))) return denied
  }
  return pending ?? auth
}

function questionKind(words: string) {
  // Only a complete single predicate can inherit proof for the bound claim.
  const question = words.replace(/[\s，,。.?？!！：:]/gu, '')
    .replace(/^(?:请问|请)?(?:你觉得|你认为|你|主助手|助手|用?Codex)?(?:帮我)?(?:(?:查证|查|核实|核对|核查|确认|复核)(?:一下|下)?)?/iu, '')
  const reference = /^(?:这|该|那)(?:一句话|句话|句|一项|项功能|项|个功能|功能|个说法|说法|件事|个|段话|段)/u
  const subject = question.replace(/^(?:资料|材料|证据|依据)(?:是否|能否|能)?支持/u, '')
  const rest = subject.replace(/^这句(?=这|该|那)/u, '').replace(reference, '')
  if (subject !== question) return rest !== subject && /^(?:吗|呢|么)?$/u.test(rest) ? 'fact' : undefined
  const predicate = rest.replace(/^到底/u, '')
  if (/^(?:是否|已经|已|真的|有没有|是否已经|是否已)?(?:上线|发布)(?:记录|情况|了吗|了没|吗|了|没有)?$/u.test(predicate) ||
      /^(?:有|是否有|有没有)(?:上线|发布)记录(?:吗|呢|么)?$/u.test(predicate)) return 'release'
  if (/^(?:是否|是|真的|是不是)?(?:属实|真实|真的|准确|正确|可靠|可信|真假|对不对|对|事实)(?:吗|么|呢)?$/u.test(predicate) ||
      /^(?:是否有|有|有没有)?(?:依据|证据|资料)(?:吗|么|呢)?$/u.test(predicate)) return 'fact'
  if (opinion.test(words)) return 'opinion'
}

function conclude(d: Request, notes: { text: string }[]) {
  const kind = questionKind(questionText(d.question, d.focus))
  if (kind === 'opinion') {
    const length = Array.from(d.focus).length
    const tip = length > 35 ? '句子较长，可以考虑分句。' : '朗读时可结合上下文检查主语和停顿。'
    return { outcome: 'unverified', answer: '仅看措辞，原句共 ' + length + ' 个字符。' + tip + '事实未核实，原稿未改。' }
  }
  const claim = normalizeClaim(d.focus)
  if (!claim || !kind) {
    return { outcome: 'unverified', answer: '未核实。无法确定问题和引用是同一项说法，请只问这句是否属实或是否已上线。' }
  }
  const release = kind === 'release' || /上线|发布/u.test(claim)
  const label = release ? '上线记录' : '验证通过'
  const negative = release ? '未上线记录' : '验证未通过'
  const matches = new Set<string>()
  for (const { text } of notes) {
    const parts = /^(功能说明|上线记录|未上线记录|验证通过|验证未通过)[：:]\s*(.+)$/su.exec(text.trim())
    if (parts && normalizeClaim(parts[2]!) === claim) matches.add(parts[1]!)
  }
  if (matches.has(label) && matches.has(negative)) {
    return { outcome: 'conflict', answer: '未核实。所选资料中同时有“' + label + '”和“' + negative + '”，记录相互矛盾。' }
  }
  if (matches.has(negative)) return { outcome: 'contradicted', answer: '所选资料记录为“' + negative + '”，与所问说法不符。仅依据这次选定的本地记录。' }
  if (matches.has(label)) return { outcome: 'supported', answer: '所选本地资料有对应的“' + label + '”记录。仅核对记录，未独立实测或联网。' }
  const reason = !notes.length ? '没有指定本地资料。' : matches.has('功能说明') ? '找到了功能说明，' : '在所选资料中，'
  return { outcome: 'unverified', answer: '未核实。' + reason + '没有找到与原句对应的“' + label + '”记录。' }
}

const saved = `SELECT q.id reviewId,q.task taskId,q.version versionId,q.file_id fileId,v.number,
  q.scope,q.focus,q.question,q.materials,q.outcome,q.answer,q.receipt receiptId,q.reply replyId,
  r.message messageId,r.actor author,r.request_key requestKey,m.created createdAt
  FROM reviews q JOIN receipts r ON r.id=q.receipt JOIN messages m ON m.id=r.message
  JOIN versions v ON v.id=q.version JOIN files f ON f.version=v.id AND f.file_id=q.file_id`

function result(db: DatabaseSync, id: string, owner: string) {
  const row = db.prepare(saved + ' WHERE q.id=?').get(id)
  if (!row) return denied
  const { materials, scope, ...fields } = row
  const notes = sources(db, owner, String(row.taskId), JSON.parse(String(materials)))
  if (!notes) return denied
  return { ...ok, ...fields, status: 'reviewed', method, scope: JSON.parse(String(scope)), sources: notes }
}

export function listReviews(db: DatabaseSync, actor: Actor, d: RequestFor<'review.list'>) {
  if (!db.prepare('SELECT 1 FROM tasks WHERE id=? AND owner=?').get(d.taskId, actor)) return denied
  const rows = db.prepare(`SELECT q.seq,q.id reviewId,v.number,m.created createdAt FROM reviews q
    JOIN versions v ON v.id=q.version JOIN messages m ON m.id=q.reply
    WHERE q.task=? AND q.seq<? ORDER BY q.seq DESC LIMIT 11`).all(d.taskId, d.before ?? Number.MAX_SAFE_INTEGER)
  return { ...ok, reviews: rows.slice(0, 10).map(({ seq, ...fields }) => fields),
    ...(rows.length > 10 && { next: rows[9]!.seq }) }
}

export function readReview(db: DatabaseSync, actor: Actor, d: Lookup) {
  const permission = authorize(db, actor, d, history(d))
  if (!permission.ok) return denied
  const row = db.prepare('SELECT version,file_id,materials,authority FROM reviews WHERE task=? AND id=?').get(d.taskId, d.reviewId)
  if (!row) return denied
  if ('status' in permission) {
    // Only the submitting assistant presenting its original, still approved
    // grants already knows this scope. A pending history grant alone does not.
    const original = JSON.parse(String(row.authority))
    if (!d.draftGrantId || d.draftGrantId !== original.draftGrantId ||
        JSON.stringify(d.sourceGrantIds ?? []) !== JSON.stringify(original.sourceGrantIds)) return denied
  }
  const target = { taskId: d.taskId, versionId: String(row.version), fileId: String(row.file_id) }
  const ids = JSON.parse(String(row.materials))
  const auth = access(db, actor, d, target, ids, permission)
  if (!auth.ok || 'status' in auth) return auth
  const entry = result(db, d.reviewId, auth.owner)
  if (d.grantId) {
    const live = access(db, actor, d, target, ids)
    if (!live.ok || 'status' in live) return denied
  }
  return entry
}

// One transaction, with receipt last. No version, draft action or progress row.
export function review(db: DatabaseSync, actor: Actor, d: Request) {
  const { taskId, requestKey, materialIds } = d
  const auth = access(db, actor, d, d, materialIds)
  if (!auth.ok || 'status' in auth) return auth
  function concludeSubmission(id: string, owner: string, replayed: boolean) {
    const entry = result(db, id, owner)
    if (!entry.ok) return entry
    if (d.grantId) {
      const live = access(db, actor, d, d, materialIds)
      if (!live.ok || 'status' in live) return denied
    }
    return { ...entry, replayed }
  }
  const { hash } = action(d)
  const authority = JSON.stringify({ grantId: d.grantId, draftGrantId: d.draftGrantId, sourceGrantIds: d.sourceGrantIds ?? [] })
  const prior = db.prepare(`SELECT r.operation,r.request_digest,q.id,q.authority FROM receipts r
    LEFT JOIN reviews q ON q.receipt=r.id WHERE r.actor=? AND r.request_key=?`).get(actor, requestKey)
  if (prior) {
    if (prior.operation !== 'review' || prior.request_digest !== hash || prior.authority !== authority) return failure('conflict')
    return concludeSubmission(String(prior.id), auth.owner, true)
  }
  if (db.prepare('SELECT 1 FROM revision_jobs WHERE actor=? AND request_key=?').get(actor, requestKey)) return failure('conflict')
  const target = checkQuote(db, d)
  if (!target.ok) return target
  const notes = sources(db, auth.owner, taskId, materialIds)
  if (!notes) return denied
  const { outcome, answer } = conclude(d, notes)
  const reviewId = randomUUID(), message = randomUUID(), reply = randomUUID(), receipt = randomUUID(), now = Date.now()
  const insert = db.prepare('INSERT INTO messages VALUES (?,?,?,?,?,?,?,?,NULL)')
  insert.run(message, taskId, taskId, auth.owner, actor, now, 'review', '请复核 V' + target.number + '。')
  insert.run(reply, taskId, taskId, auth.owner, assistant(db, taskId).helper, now, 'review_reply',
    'V' + target.number + ' 复核记录可查看，原稿未改动。')
  db.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(reviewId, taskId, d.versionId, d.fileId, JSON.stringify(d.scope),
      d.question, d.focus, JSON.stringify(materialIds), authority, outcome, answer, receipt, reply)
  db.prepare('INSERT INTO receipts VALUES (?,?,?,?,?,?,?,?,?)')
    .run(receipt, actor, requestKey, d.grantId ?? null, taskId, 'review', message, null, hash)
  return concludeSubmission(reviewId, auth.owner, false)
}
