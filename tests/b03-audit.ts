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
  const ledger = new Map<string, { delivery: string, approval: string }>()
  if (journal) {
    for (const line of readFileSync(journal, 'utf8').split(/\r?\n/).filter(Boolean)) {
      const { receiptId, taskId, versionId, baseVersionId, messageId, replyId, bodyHash,
        grantIdHash, previewId, candidateDigest } = JSON.parse(line)
      assert.ok(!ledger.has(receiptId))
      ledger.set(receiptId, { delivery: JSON.stringify([taskId, versionId, baseVersionId, messageId, replyId, bodyHash]),
        approval: JSON.stringify([grantIdHash, previewId, candidateDigest]) })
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
  const observed = new Set<string>()
  let checked = 0, historical = 0
  for (const row of db.prepare(`
    SELECT v.id,v.task,v.body,v.base,v.message,e.start,e.end,e.excerpt,e.reply,e.engine,e.call_id,
      b.body AS original,r.id AS receipt, f.file_id,f.filename,m.text,e.expected,r.request_digest,r.grant_id,
      EXISTS(SELECT 1 FROM agent_history h WHERE (h.kind='receipt' AND h.id=r.id) OR
        (h.kind='job' AND h.id=e.call_id)) AS historical,
      a.context_digest,a.output_digest,a.authority_digest,a.epoch,a.session_digest,a.agent_id,a.generation,
      r.actor,r.request_key,t.owner,sign.preview_id,sign.expires,sign.candidate_digest
    FROM revisions e JOIN versions v ON v.id=e.version JOIN tasks t ON t.id=v.task
    JOIN versions b ON b.id=v.base AND b.task=t.id AND b.number<v.number
    JOIN versions prior ON prior.id=e.expected AND prior.task=t.id AND prior.number=v.number-1
    JOIN files f ON f.version=b.id JOIN files new ON new.version=v.id AND new.note=f.note AND new.filename=f.filename
    JOIN messages m ON m.id=v.message AND m.task=t.id AND m.owner=t.owner AND m.kind='revise'
    JOIN messages answer ON answer.id=e.reply AND answer.task=t.id AND answer.owner=t.owner AND answer.kind='reply'
    JOIN receipts r ON r.version=v.id AND r.operation='revise' AND r.actor=m.author AND r.task=t.id AND r.message=m.id
    LEFT JOIN grants g ON g.id=r.grant_id LEFT JOIN approvals p ON p.grant_id=g.id
    LEFT JOIN revision_jobs j ON j.call_id=e.call_id
    LEFT JOIN agent_calls a ON a.call_id=e.call_id AND a.actor=r.actor AND a.owner=t.owner
      AND a.operation='rewrite' AND a.request_key=r.request_key AND a.grant_id IS r.grant_id
      AND a.state='completed' AND a.receipt=r.id AND a.request_digest=r.request_digest
      AND a.epoch=j.epoch AND a.proposal IS NULL AND j.expected=e.expected AND j.replacement IS NULL
      AND (a.grant_id IS NULL OR p.epoch=a.epoch)
      AND (a.grant_id IS NULL OR EXISTS (SELECT 1 FROM agent_grants ag WHERE ag.grant_id=a.grant_id AND ag.operation='rewrite'))
    LEFT JOIN agent_approvals sign ON sign.call_id=a.call_id AND sign.base=v.base AND sign.expected=e.expected
      AND sign.instruction=m.text AND sign.start=e.start AND sign.end=e.end AND sign.decision='approved'
      AND sign.decided BETWEEN a.created AND m.created AND sign.expires>m.created
    WHERE ((r.grant_id IS NULL AND r.actor=t.owner) OR
      (g.helper=r.actor AND g.owner=t.owner AND g.task=t.id AND g.request_key=r.request_key
       AND g.permission IN ('revise','request') AND g.source_digest=r.request_digest AND p.state='approved' AND g.expires>m.created))
    AND ((e.engine='direct' AND e.call_id IS NULL) OR (j.state='completed' AND j.engine=e.engine
      AND j.actor=r.actor AND j.task=t.id AND j.request_key=r.request_key AND j.request_digest=r.request_digest
      AND j.grant_id IS r.grant_id))`).iterate()) {
    assert.ok(!observed.has(String(row.receipt)))
    observed.add(String(row.receipt))
    const base = String(row.original), body = String(row.body), start = Number(row.start), end = Number(row.end)
    assert.ok(start >= 0 && start < end && end <= base.length && base.slice(start, end).isWellFormed())
    assert.ok(base.slice(start, end) === row.excerpt && body !== base && body.length > base.length - (end - start))
    assert.ok(body.startsWith(base.slice(0, start)) && body.endsWith(base.slice(end)))
    const value = body.slice(start, body.length - (base.length - end))
    const fields: unknown[] = [row.task, row.base, row.expected, row.file_id, row.filename, start, end, row.excerpt, row.text]
    if (row.historical) {
      // Pre-network records have no protocol witness. Verify their original request and report separately.
      assert.equal(row.context_digest, null)
      historical++
    } else if (row.engine === 'direct') {
      fields.push(true)
      assert.equal(value, row.text)
    } else {
      assert.equal(row.engine, 'model')
      assert.equal(row.context_digest, digest(JSON.stringify({ operation: 'rewrite', excerpt: row.excerpt, instruction: row.text })))
      assert.equal(row.output_digest, digest(JSON.stringify({ replacement: value })))
      assert.equal(row.authority_digest, digest(JSON.stringify(row.grant_id ? { grantId: row.grant_id } : {})))
      if (row.grant_id) {
        // The selected text alone cannot bind the full document the owner saw.
        assert.ok(row.preview_id && row.candidate_digest)
        const approved = digest(JSON.stringify([row.call_id, row.owner, row.actor, 'rewrite', row.grant_id, row.epoch,
          row.request_key, row.request_digest, row.session_digest, row.agent_id, row.generation, row.base, row.expected,
          row.preview_id, row.expires, row.output_digest, digest(base), digest(body)]))
        assert.equal(row.candidate_digest, approved)
        if (journal) assert.equal(ledger.get(String(row.receipt))?.approval,
          JSON.stringify([digest(String(row.grant_id)), row.preview_id, approved]))
      }
    }
    assert.equal(row.request_digest, digest(JSON.stringify(fields)))
    if (journal) {
      assert.equal(ledger.get(String(row.receipt))?.delivery, JSON.stringify([row.task, row.id, row.base, row.message, row.reply, digest(body)]))
      ledger.delete(String(row.receipt))
    }
    checked++
  }
  assert.equal(checked, writes)
  assert.equal(ledger.size, 0)
  return { tasks, writes, checked, historical, messages: count('messages'), jobs: count('revision_jobs'),
    unresolved: count("revision_jobs WHERE state IN ('processing','unknown','ready')"),
    clientLedger: Boolean(journal), integrity: 'ok' }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const [, , path, journal] = process.argv
  if (!path) throw Error('Usage: node tests/b03-audit.ts <site.sqlite> [unique-success.jsonl]')
  const db = new DatabaseSync(path, { readOnly: true })
  try { console.log(audit(db, journal)) } finally { db.close() }
}
