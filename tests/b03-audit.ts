// For a stopped B03-only fixture. No app imports, credentials, writes, or text output.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

const digest = (value: string) => createHash('sha256').update(value).digest('hex')
export function audit(db: DatabaseSync, journal?: string) {
  assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  const count = (table: string) => Number(db.prepare('SELECT count(*) n FROM ' + table).get()!.n)
  const tasks = count('tasks'), writes = count('revisions')
  assert.ok(tasks > 0)
  const ledger = new Map<string, string>()
  if (journal) {
    for (const line of readFileSync(journal, 'utf8').split(/\r?\n/).filter(Boolean)) {
      const { receiptId, taskId, versionId, baseVersionId, messageId, replyId, bodyHash } = JSON.parse(line)
      assert.ok(!ledger.has(receiptId))
      ledger.set(receiptId, JSON.stringify([taskId, versionId, baseVersionId, messageId, replyId, bodyHash]))
    }
    assert.equal(ledger.size, writes)
  }
  assert.equal(count('versions'), tasks * 5 + writes)
  assert.equal(count('files'), count('versions'))
  assert.equal(count('messages'), tasks * 4 + writes * 2)
  assert.equal(count('progress'), tasks + writes)
  assert.equal(count('receipts'), writes)
  assert.equal(count("messages WHERE kind IN ('reply','revise')"), writes * 2)
  assert.equal(count("revision_jobs WHERE state='completed'"), count('revisions WHERE call_id IS NOT NULL'))
  assert.equal(count(`tasks t WHERE
    (SELECT max(number) FROM versions WHERE task=t.id)<>(SELECT count(*) FROM versions WHERE task=t.id)
    OR (SELECT version FROM progress WHERE task=t.id ORDER BY seq DESC LIMIT 1)
      IS NOT (SELECT id FROM versions WHERE task=t.id ORDER BY number DESC LIMIT 1)`), 0)
  let checked = 0
  for (const row of db.prepare(`
    SELECT v.id,v.task,v.body,v.base,v.message,e.start,e.end,e.excerpt,e.reply,e.engine,e.call_id,
      b.body AS original,r.id AS receipt, f.file_id,f.filename,m.text,e.expected,r.request_digest
    FROM revisions e JOIN versions v ON v.id=e.version JOIN tasks t ON t.id=v.task
    JOIN versions b ON b.id=v.base AND b.task=t.id AND b.number<v.number
    JOIN versions prior ON prior.id=e.expected AND prior.task=t.id AND prior.number=v.number-1
    JOIN files f ON f.version=b.id JOIN files new ON new.version=v.id AND new.note=f.note AND new.filename=f.filename
    JOIN messages m ON m.id=v.message AND m.task=t.id AND m.owner=t.owner AND m.kind='revise'
    JOIN messages answer ON answer.id=e.reply AND answer.task=t.id AND answer.owner=t.owner AND answer.kind='reply'
    JOIN receipts r ON r.version=v.id AND r.operation='revise' AND r.actor=m.author AND r.task=t.id AND r.message=m.id
    LEFT JOIN grants g ON g.id=r.grant_id LEFT JOIN approvals p ON p.grant_id=g.id
    LEFT JOIN revision_jobs j ON j.call_id=e.call_id
    WHERE ((r.grant_id IS NULL AND r.actor=t.owner) OR
      (g.helper=r.actor AND g.owner=t.owner AND g.task=t.id AND g.request_key=r.request_key
       AND g.source_digest=r.request_digest AND p.state='approved' AND g.expires>m.created))
    AND ((e.engine='direct' AND e.call_id IS NULL) OR (j.state='completed' AND j.engine=e.engine
      AND j.actor=r.actor AND j.task=t.id AND j.request_key=r.request_key AND j.request_digest=r.request_digest
      AND j.grant_id IS r.grant_id))`).iterate()) {
    const base = String(row.original), body = String(row.body), start = Number(row.start), end = Number(row.end)
    assert.ok(start >= 0 && start < end && end <= base.length && base.slice(start, end).isWellFormed())
    assert.ok(base.slice(start, end) === row.excerpt && body !== base && body.length > base.length - (end - start))
    assert.ok(body.startsWith(base.slice(0, start)) && body.endsWith(base.slice(end)))
    assert.equal(row.request_digest, digest(JSON.stringify([row.task, row.base, row.expected, row.file_id,
      row.filename, start, end, row.excerpt, row.text])))
    if (journal) {
      assert.equal(ledger.get(String(row.receipt)), JSON.stringify([row.task, row.id, row.base, row.message, row.reply, digest(body)]))
      ledger.delete(String(row.receipt))
    }
    checked++
  }
  assert.equal(checked, writes)
  assert.equal(ledger.size, 0)
  return { tasks, writes, checked, messages: count('messages'), jobs: count('revision_jobs'),
    unresolved: count("revision_jobs WHERE state IN ('processing','unknown','ready')"),
    clientLedger: Boolean(journal), integrity: 'ok' }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const [, , path, journal] = process.argv
  if (!path) throw Error('Usage: node tests/b03-audit.ts <site.sqlite> [unique-success.jsonl]')
  const db = new DatabaseSync(path, { readOnly: true })
  try { console.log(audit(db, journal)) } finally { db.close() }
}
