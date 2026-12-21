// Standalone read-only observer for B04.1 fixtures. No service imports or credentials.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')
const tables = ['approvals', 'assistants', 'draft_actions', 'files', 'grants', 'identities', 'messages', 'progress',
  'receipts', 'reviews', 'revision_jobs', 'revisions', 'sessions', 'site', 'tasks', 'versions']

export function audit(path: string) {
  const db = new DatabaseSync(path, { readOnly: true, timeout: 5000 })
  try {
    db.exec('BEGIN')
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.deepEqual(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(r => r.name), tables)
    const count = (from: string) => Number(db.prepare('SELECT count(*) n FROM ' + from).get()!.n)
    const counts = Object.fromEntries(tables.map(t => [t, count(t)]))
    assert.equal(counts.reviews, 0)
    assert.equal(counts.files, counts.versions)
    assert.equal(count("receipts WHERE operation NOT IN ('submit','append','shorten','finalize')"), 0)
    assert.equal(count("messages WHERE kind NOT IN ('organize','append','shorten','finalize','reply')"), 0)
    assert.equal(count("receipts WHERE operation IN ('finalize','shorten')"), counts.draft_actions)
    assert.equal(count("messages WHERE kind='reply'"), counts.draft_actions)
    assert.equal(counts.messages, counts.receipts! + counts.draft_actions!)
    assert.equal(counts.progress, counts.versions)
    assert.equal(counts.versions, count('receipts WHERE version IS NOT NULL'))
    assert.equal(count(`tasks t WHERE
      (SELECT max(number) FROM versions WHERE task=t.id)<>(SELECT count(*) FROM versions WHERE task=t.id)
      OR (SELECT version FROM progress WHERE task=t.id ORDER BY seq DESC LIMIT 1)
        IS NOT (SELECT id FROM versions WHERE task=t.id ORDER BY number DESC LIMIT 1)`), 0)
    const versions = db.prepare(`SELECT t.owner, v.task, v.number, v.id, v.base, v.message, f.file_id, m.author, r.id receipt,
        CAST(v.body AS BLOB) bytes
      FROM versions v JOIN files f ON f.version=v.id JOIN tasks t ON t.id=v.task
      JOIN messages m ON m.id=v.message AND m.task=v.task AND m.owner=t.owner
      JOIN receipts r ON r.version=v.id AND r.task=t.id AND r.message=m.id AND r.actor=m.author
      LEFT JOIN versions b ON b.id=v.base AND b.task=v.task
      WHERE (v.number=1 AND v.base IS NULL AND r.operation='submit') OR
        (v.number>1 AND b.number=v.number-1 AND r.operation=m.kind)
      ORDER BY t.rowid,v.number`).all().map(({ bytes, ...row }) => {
        assert.ok(bytes instanceof Uint8Array)
        return { owner: row.owner, task: row.task, number: Number(row.number), id: row.id, base: row.base,
          message: row.message, fileId: row.file_id, author: row.author, receipt: row.receipt,
          bytes: bytes.byteLength, sha256: sha(bytes) }
      })
    assert.equal(versions.length, counts.versions)
    const choices = new Map<string, { versionId: string, generation: number }>()
    const actions = db.prepare(`SELECT a.task, a.version, a.generation, a.reply, a.receipt, r.actor, r.operation, r.grant_id,
        r.request_key, r.request_digest, v.number, v.base, m.text, v.body, b.body original
      FROM draft_actions a JOIN receipts r ON r.id=a.receipt AND r.task=a.task
      JOIN tasks t ON t.id=a.task JOIN versions v ON v.task=t.id AND v.id=a.version
      LEFT JOIN versions b ON b.id=v.base
      JOIN messages m ON m.id=r.message AND m.author=r.actor AND m.owner=t.owner AND m.task=t.id AND m.kind=r.operation
      JOIN messages reply ON reply.id=a.reply AND reply.task=t.id AND reply.owner=t.owner AND reply.kind='reply'
      LEFT JOIN grants g ON g.id=r.grant_id LEFT JOIN approvals p ON p.grant_id=g.id
      WHERE ((r.operation='finalize' AND a.generation IS NOT NULL AND r.version IS NULL)
        OR (r.operation='shorten' AND a.generation IS NULL AND r.version=v.id AND v.message=m.id))
        AND ((r.grant_id IS NULL AND r.actor=t.owner) OR (g.task=t.id AND g.owner=t.owner AND g.helper=r.actor
          AND g.permission=r.operation AND g.request_key=r.request_key AND g.source_digest=r.request_digest
          AND p.state='approved' AND g.expires>m.created)) ORDER BY r.rowid`).all()
      .map(({ text, original, body, request_digest, request_key, ...row }) => {
        const task = String(row.task)
        const prior = choices.get(task)?.generation ?? 0
        if (row.operation === 'finalize') {
          assert.equal(row.generation, prior + 1)
          choices.set(task, { versionId: String(row.version), generation: prior + 1 })
        } else assert.ok(String(body).trim() && String(body).length < String(original).length &&
          String(original).startsWith(String(body).trimEnd()))
        const expected = row.operation === 'finalize' ? ['finalize', task, row.version, text, prior] :
          ['shorten', task, row.base, text, null]
        assert.equal(request_digest, sha(JSON.stringify(expected)))
        return { task, version: row.version, receipt: row.receipt, generation: row.generation, reply: row.reply,
          actor: row.actor, operation: row.operation, grantId: row.grant_id, keyHash: sha(String(request_key)), requestDigest: request_digest }
      })
    assert.equal(actions.length, counts.draft_actions)
    return { integrity: 'ok', counts, versions, actions, choices: Object.fromEntries(choices) }
  } finally { db.close() }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const file = process.argv[2]
  if (!file) throw Error('Usage: node tests/b041-audit.ts <site.sqlite>')
  console.log(JSON.stringify(audit(file)))
}
