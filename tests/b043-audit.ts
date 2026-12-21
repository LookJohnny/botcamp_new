// Independent observer for the B04.3 synthetic personal site. No app imports.
// Capture before.json after seeding, then compare with a receipt journal (one
// line per accepted review or separately requested direct edit, no retries).
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

const sha = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex')
const fingerprint = (...fields: unknown[]) => sha(JSON.stringify(fields))
const tables = ['approvals', 'assistants', 'draft_actions', 'files', 'grants', 'identities', 'messages', 'progress',
  'receipts', 'reviews', 'revision_jobs', 'revisions', 'sessions', 'site', 'tasks', 'versions']

// Ignore spacing only in the question's framing. Advance over the matched
// words in the original so that spaces and newlines inside a claim stay exact.
function skipWords(text: string, prefix: RegExp) {
  const match = text.replace(/\s/gu, '').match(prefix)?.[0]
  if (!match) return text
  let end = 0
  for (const char of match) end = text.indexOf(char, end) + char.length
  return text.slice(end).trimStart()
}

const address = /^(?:请问|请|麻烦|劳烦|劳驾|你觉得|你认为|你|主助手|助手|用?Codex|帮我|帮忙|(?:复核|核对|核实|核验|核查|查证|查|确认)(?:一下|下)?)[，,：:、；;]*/iu
const pronoun = /^(?:这|该|那)(?:一句话|句话|句|项功能|个功能|功能|个说法|说法|件事|项|一项|个|段话|段)[，,：:、；;]*/u
const support = /^(?:资料|材料|证据|依据)(?:是否|能否|能)?支持[，,：:、；;]*/u
const quotes = ['「」', '『』', '“”', '""', '‘’', "''"]

// A description or a substring is never positive evidence. The two kinds
// of question require different pairs of records, independent of note order.
export function expectedOutcome(question: string, focus: string, notes: readonly string[]) {
  const plain = (text: string) => text.trim().replace(/[。.]$/u, '')
  const claim = plain(focus)
  if (!claim) return 'unverified'

  let request = question.trim()
  // Stop at the actual claim, even if it begins with a review command.
  while (!request.startsWith(claim)) {
    const rest = skipWords(request, address)
    if (rest === request) break
    request = rest
  }
  const subject = request.startsWith(claim) ? request : skipWords(request, support)
  let rest = subject.startsWith(claim) ? subject : skipWords(subject, pronoun)
  // Consume exactly the known original, not everything up to the first closing
  // quote. A nested quote belongs to the claim; a changed subject cannot match.
  const pair = quotes.find(p => rest.startsWith(p[0]!))
  if (rest.startsWith(claim)) {
    rest = rest.slice(claim.length)
  } else if (pair) {
    const inside = rest.slice(1).trimStart()
    if (!inside.startsWith(claim)) return 'unverified'
    const end = inside.slice(claim.length).replace(/^[。.]?\s*/u, '')
    if (!end.startsWith(pair[1]!)) return 'unverified'
    rest = end.slice(1)
  }
  const mentioned = rest !== subject
  const predicate = rest.replace(/[，。？！,.?!：:、；;\s]/gu, '').replace(pronoun, '')
  // A material-support question ends with its subject. Otherwise require a
  // complete predicate. Do not turn an opinion, negation or qualifier into proof.
  const topic = predicate.replace(/^到底/u, '')
  const release = /^(?:是否|真的|已|已经|是否已|是否已经|有没有)?(?:上线|发布)(?:吗|了吗|了|了没|了没有|情况|记录|没有)?$/u.test(topic)
    || /^(?:有|有没有|是否有)(?:上线|发布)记录(?:吗|呢|么)?$/u.test(topic)
  const fact = /^(?:是否|真的|是|是不是)?(?:属实|真假|真实|准确|正确|可靠|靠谱|可信|真的|事实|对不对|对)(?:吗|呢|么)?$/u.test(topic)
    || /^(?:是否有|有|有没有)?(?:证据|依据|资料|材料)(?:吗|呢|么)?$/u.test(topic)
  if (subject !== request) {
    if (!mentioned || !/^(?:吗|呢|么)?$/u.test(predicate)) return 'unverified'
  } else if (!fact && !release) return 'unverified'
  const labels = release || /上线|发布/u.test(focus) ? ['上线记录', '未上线记录'] : ['验证通过', '验证未通过']
  const matches = labels.map(label => notes.some(note => {
    const text = note.trim()
    const i = text.search(/[:：]/u)
    return text.slice(0, i) === label && i > 0 && plain(text.slice(i + 1)) === claim
  }))
  return matches[0] ? matches[1] ? 'conflict' : 'supported' : matches[1] ? 'contradicted' : 'unverified'
}

function reviews(db: DatabaseSync, before?: Baseline) {
  const denied = new Set(before?.grants.filter(g => g.revoked).map(g => g.idHash))
  const source = db.prepare(`SELECT m.text FROM messages m JOIN receipts r ON r.message=m.id AND r.operation='note'
    AND r.task=m.task AND r.actor=m.owner WHERE m.id=? AND m.task=? AND m.assigned=m.task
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
      r.id receiptId,r.message messageId,r.actor,r.grant_id,r.request_key,r.request_digest,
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
    const added = before && rows.length >= before.counts.reviews!
    if (added) assert.ok(helper === row.currentHelper)
    assert.ok(!used.has(String(messageId)))
    used.add(String(messageId))
    assert.ok(row.prompt === '请复核 V' + number + '。' &&
      row.response === 'V' + number + ' 复核记录可查看，原稿未改动。')
    assert.ok(helper === 'writer' || helper === 'reader' || helper === 'none')
    const body = String(row.body), focus = String(row.focus), question = String(row.question)
    const scope = JSON.parse(String(row.scope)), ids: string[] = JSON.parse(String(row.materials))
    assert.ok(focus.trim() && question.trim() && Array.isArray(ids) && ids.length <= 8 && new Set(ids).size === ids.length)
    if (scope.kind === 'selection') {
      const { start, end, excerpt } = scope
      assert.ok(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end <= body.length &&
        body.slice(start, end) === excerpt && excerpt.trim() === focus)
    } else assert.ok(scope.kind === 'whole' && scope.bodyDigest === sha(body) && body.includes(focus))
    const digest = fingerprint('review', taskId, versionId, fileId, scope, focus, question, ids)
    assert.ok(request_digest === digest)
    const auth = JSON.parse(String(row.authority))
    if (actor === owner) {
      assert.ok(row.grant_id === null && row.authority === '{"sourceGrantIds":[]}')
    } else {
      assert.ok(actor === helper && row.grant_id === auth.grantId && auth.sourceGrantIds.length === ids.length)
      const epoch = grant.get(auth.grantId, owner!, actor!, taskId!, 'review', digest, request_key!, createdAt!)?.epoch
      assert.ok(typeof epoch === 'number')
      if (added) {
        assert.equal(epoch, row.currentEpoch)
        for (const id of [auth.grantId, auth.draftGrantId, ...auth.sourceGrantIds]) assert.ok(!denied.has(sha(id)))
      }
      assert.equal(grant.get(auth.draftGrantId, owner!, actor!, taskId!, 'review_draft',
        fingerprint('review_draft', taskId, versionId, fileId), null, createdAt!)?.epoch, epoch)
      for (const [i, id] of ids.entries()) assert.equal(grant.get(auth.sourceGrantIds[i], owner!, actor!, taskId!,
        'review_source', fingerprint('review_source', taskId, id), null, createdAt!)?.epoch, epoch)
    }
    const notes = ids.map(id => {
      const note = source.get(id, taskId!, owner!, createdAt!)
      assert.ok(note)
      return String(note.text)
    })
    const outcome = expectedOutcome(question, focus, notes)
    assert.equal(row.outcome, outcome, 'outcome disagrees with review evidence')
    const answer = String(row.answer)
    assert.ok(answer.includes({ supported: '仅核对记录', contradicted: '不符', conflict: '矛盾', unverified: '未核实' }[outcome]))
    rows.push({ reviewId, taskId, versionId, fileId, number, owner, actor, helper, createdAt, receiptId, messageId, replyId,
      kind: scope.kind, start: scope.kind === 'selection' ? scope.start : null,
      end: scope.kind === 'selection' ? scope.end : null, outcome, materialIds: ids,
      sourceHashes: notes.map(sha), inputHash: digest, keyHash: sha(String(request_key)), answerHash: sha(answer),
      authorityHash: sha(String(row.authority)) })
  }
  return rows
}

type Baseline = {
  counts: Record<string, number>, hashes: Record<string, string>, grants: { idHash: string, revoked: unknown }[]
}

export function audit(file: string, before?: Baseline) {
  const db = new DatabaseSync(file, { readOnly: true, timeout: 5000 })
  try {
    db.exec('BEGIN')
    const journalMode = db.prepare('PRAGMA journal_mode').get()!.journal_mode
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.deepEqual(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(r => r.name), tables)
    const counts: Record<string, number> = {}, hashes: Record<string, string> = {}
    for (const table of tables) {
      const hash = createHash('sha256')
      let count = 0
      for (const item of db.prepare('SELECT rowid,* FROM ' + table + ' ORDER BY rowid').iterate()) {
        count++
        hash.update(JSON.stringify(item))
        // Verify the byte-for-byte prefix even on tables with appended rows.
        if (table !== 'grants' && count === before?.counts[table]) {
          assert.equal(hash.copy().digest('hex'), before.hashes[table], table + ' history changed')
        }
      }
      counts[table] = count
      hashes[table] = hash.digest('hex')
    }
    const count = (from: string) => Number(db.prepare('SELECT count(*) n FROM ' + from).get()!.n)
    const versions = db.prepare(`SELECT v.task taskId,v.id versionId,v.number,v.base,v.message messageId,
        m.author,t.owner,f.file_id fileId,f.note_id noteId,f.filename,f.note,CAST(v.body AS BLOB) bytes,r.id receiptId
      FROM versions v JOIN tasks t ON t.id=v.task JOIN files f ON f.version=v.id
      JOIN messages m ON m.id=v.message AND m.task=t.id AND m.owner=t.owner
      JOIN receipts r ON r.version=v.id AND r.message=m.id AND r.task=t.id AND r.actor=m.author
      LEFT JOIN versions base ON base.id=v.base AND base.task=t.id
      WHERE (v.number=1 AND v.base IS NULL AND r.operation='submit' AND m.kind='organize')
        OR (v.number>1 AND base.number<v.number AND m.kind=r.operation)
      ORDER BY v.rowid`).all().map(({ bytes, note, filename, ...row }) => {
        assert.ok(bytes instanceof Uint8Array)
        return { ...row, bytes: bytes.length, bodyHash: sha(bytes), noteHash: sha(String(note)), nameHash: sha(String(filename)) }
      })
    assert.equal(versions.length, counts.versions)
    assert.equal(counts.files, counts.versions)
    assert.equal(count(`tasks t WHERE
      (SELECT max(number) FROM versions WHERE task=t.id) IS NOT (SELECT count(*) FROM versions WHERE task=t.id)
      OR (SELECT version FROM progress WHERE task=t.id ORDER BY seq DESC LIMIT 1)
        IS NOT (SELECT id FROM versions WHERE task=t.id ORDER BY number DESC LIMIT 1)`), 0)
    const finals = db.prepare(`SELECT a.task taskId,a.version versionId,a.generation,a.receipt receiptId,a.reply replyId
      FROM draft_actions a JOIN receipts r ON a.receipt=r.id AND a.task=r.task AND r.operation='finalize' AND r.version IS NULL
      JOIN versions v ON v.id=a.version AND v.task=a.task JOIN tasks t ON t.id=a.task
      JOIN messages m ON m.id=r.message AND m.task=t.id AND m.owner=t.owner AND m.kind='finalize' AND m.author=r.actor
      JOIN messages reply ON reply.id=a.reply AND reply.task=t.id AND reply.owner=t.owner AND reply.kind='reply'
      WHERE a.generation IS NOT NULL ORDER BY a.rowid`).all().map(row => ({ ...row }))
    assert.equal(finals.length, count('draft_actions WHERE generation IS NOT NULL'))
    const edits = db.prepare(`SELECT r.id receiptId,r.actor,r.task taskId,r.request_key,r.request_digest,r.message messageId,
        e.reply replyId,e.expected expectedLatestVersionId,e.start,e.end,e.excerpt,v.id versionId,v.number,
        b.id baseVersionId,b.body original,f.file_id fileId,f.filename,m.text,v.body
      FROM revisions e JOIN versions v ON v.id=e.version JOIN versions b ON b.task=v.task AND b.id=v.base
      JOIN versions prev ON prev.task=v.task AND prev.id=e.expected AND prev.number=v.number-1
      JOIN tasks t ON t.id=v.task JOIN receipts r ON r.version=v.id AND r.operation='revise' AND r.task=t.id
        AND r.actor=t.owner AND r.message=v.message AND r.grant_id IS NULL
      JOIN files f ON f.version=b.id JOIN files g ON g.version=v.id AND g.filename=f.filename AND g.note=f.note
      JOIN messages m ON m.id=v.message AND m.task=t.id AND m.owner=t.owner AND m.kind='revise' AND m.author=r.actor
      JOIN messages reply ON reply.id=e.reply AND reply.task=t.id AND reply.owner=t.owner AND reply.kind='reply'
      WHERE e.engine='direct' AND e.call_id IS NULL ORDER BY e.rowid`).all()
      .map(({ request_key, request_digest, original, excerpt, filename, text, body, receiptId, ...row }) => {
        const start = Number(row.start), end = Number(row.end)
        assert.ok(start >= 0 && start < end && end <= String(original).length && String(original).slice(start, end) === excerpt)
        assert.ok(String(body).startsWith(String(original).slice(0, start)) && String(body).endsWith(String(original).slice(end)))
        const inputHash = fingerprint(row.taskId, row.baseVersionId, row.expectedLatestVersionId, row.fileId,
          filename, start, end, excerpt, text)
        assert.ok(request_digest === inputHash)
        return { ...row, receiptId, inputHash, keyHash: sha(String(request_key)), bodyHash: sha(String(body)) }
      })
    assert.equal(edits.length, counts.revisions)
    const ledger = reviews(db, before)
    assert.equal(ledger.length, counts.reviews)
    for (const kind of ['review', 'review_reply']) assert.equal(ledger.length, count("messages WHERE kind='" + kind + "'"))
    assert.equal(ledger.length, count("receipts WHERE operation='review'"))
    const grants = db.prepare(`SELECT g.id,g.owner,g.helper,g.task taskId,g.permission,g.revoked,g.expires,g.source_digest,
      g.request_key,p.epoch,p.state FROM grants g LEFT JOIN approvals p ON p.grant_id=g.id ORDER BY g.rowid`).all()
      .map(({ id, request_key, revoked, ...row }) => ({ ...row, revoked, idHash: sha(String(id)),
        keyHash: request_key === null ? null : sha(String(request_key)) }))
    return { integrity: 'ok', journalMode, counts, hashes, versions, finals, edits, reviews: ledger, grants }
  } finally { db.close() }
}

type Snapshot = ReturnType<typeof audit>

export function delta(before: Snapshot, after: Snapshot, accepted: number, edits = 0, revoked: string[] = []) {
  assert.equal(after.journalMode, before.journalMode)
  const change: Record<string, number> = { reviews: accepted, receipts: accepted + edits, messages: 2 * (accepted + edits),
    versions: edits, files: edits, revisions: edits, progress: edits }
  for (const table of tables) {
    const n = change[table] ?? 0
    assert.equal(after.counts[table]! - before.counts[table]!, n, table)
    if (!n && !(table === 'grants' && revoked.length)) assert.equal(after.hashes[table], before.hashes[table], table)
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
}

// success.jsonl uses the exact redacted fields in reviews[] and edits[].
// Pre-issue grants. Record each deliberate revocation as {"revoked":"<sha256 of grant ID>"}.
// No ordering assumption across responses. Missing, duplicate and unknown IDs all fail.
export function reconcile(before: Snapshot, after: Snapshot, journal: Record<string, unknown>[]) {
  for (const row of journal) {
    if ('revoked' in row) assert.deepEqual(Object.keys(row), ['revoked'])
    else assert.ok(typeof row.receiptId === 'string')
  }
  const receipts = new Map(journal.filter(row => row.receiptId).map(row => [row.receiptId, row]))
  const revoked = journal.filter(row => typeof row.revoked === 'string').map(row => String(row.revoked))
  assert.equal(journal.length, receipts.size + new Set(revoked).size)
  const added = after.reviews.slice(before.reviews.length), edited = after.edits.slice(before.edits.length)
  for (const row of [...added, ...edited]) {
    assert.deepEqual(receipts.get(row.receiptId), row)
    receipts.delete(row.receiptId)
  }
  assert.equal(receipts.size, 0)
  delta(before, after, added.length, edited.length, revoked)
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const [, , file, baseline, journal] = process.argv
  if (!file) throw Error('Usage: node tests/b043-audit.ts <site.sqlite> [before.json [success.jsonl]]')
  try {
    const before: Snapshot | undefined = baseline ? JSON.parse(readFileSync(baseline, 'utf8')) : undefined
    const after = audit(file, before)
    if (before && journal) reconcile(before, after,
      readFileSync(journal, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)))
    else if (before) delta(before, after, after.reviews.length - before.reviews.length, after.edits.length - before.edits.length)
    console.log(JSON.stringify(after))
  } catch (error) {
    // Parser and assertion messages can contain unsafe data from the input.
    const line = error instanceof Error && error.stack?.match(/b043-audit\.ts:(\d+)/u)?.[1]
    console.error('B04.3 audit failed' + (line ? ' at line ' + line : ''))
    process.exitCode = 1
  }
}
