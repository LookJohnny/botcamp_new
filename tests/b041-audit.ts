// Standalone read-only observer for B04.1 fixtures. No service imports or credentials.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')
const tables = ['agent_approvals', 'agent_calls', 'agent_consent', 'agent_grants', 'agent_history', 'approvals', 'assistants', 'draft_actions', 'files', 'grants', 'identities', 'messages', 'progress',
  'receipts', 'reviews', 'revision_jobs', 'revision_previews', 'revisions', 'sessions', 'site', 'tasks', 'versions']

// Reconstruct delivery only from the database. Current consent may have changed
// since a completed call. The recorded generation can never be in the future.
export function checkDraftCalls(db: DatabaseSync, operation: 'shorten' | 'continue') {
  const total = (sql: string) => Number(db.prepare('SELECT count(*) AS n FROM ' + sql).get(operation)!.n)
  assert.equal(total('versions v JOIN messages m ON m.id=v.message WHERE m.kind=?'),
    total('receipts WHERE operation=?'))
  const current = total(`receipts r WHERE r.operation=? AND NOT EXISTS
    (SELECT 1 FROM agent_history h WHERE h.id=r.id AND h.kind='receipt')`)
  assert.equal(total("agent_calls WHERE state='completed' AND operation=?"), current)
  const rows = db.prepare(`SELECT c.*,r.task,b.body original,v.body,v.base,m.text,m.created delivered,a.expected,
      consent.agent_id active_agent,consent.generation active_generation,p.epoch grant_epoch
    FROM receipts r JOIN tasks t ON t.id=r.task
    JOIN draft_actions a ON a.receipt=r.id AND a.task=r.task AND a.version=r.version
    JOIN versions v ON v.id=r.version AND v.task=r.task AND v.message=r.message
    JOIN versions b ON b.id=v.base AND b.task=v.task
    JOIN messages m ON m.id=v.message AND m.kind=r.operation AND m.author=r.actor AND m.owner=t.owner
    JOIN agent_calls c ON c.receipt=r.id AND c.actor=r.actor AND c.owner=t.owner
      AND c.grant_id IS r.grant_id AND c.request_key=r.request_key AND c.request_digest=r.request_digest
      AND c.operation=r.operation AND c.state='completed' AND c.preview_id IS NOT NULL AND c.proposal IS NULL
    JOIN agent_consent consent ON consent.owner=t.owner
    LEFT JOIN approvals p ON p.grant_id=r.grant_id
    WHERE r.operation=? AND NOT EXISTS (SELECT 1 FROM agent_history h WHERE h.id=r.id AND h.kind='receipt')
      AND (SELECT count(*) FROM progress WHERE owner=t.owner AND task=t.id AND version=v.id)=1`).all(operation)
  assert.equal(rows.length, current)
  for (const row of rows) {
    const { original, text, body, grant_id: grantId } = row
    assert.ok(typeof original === 'string' && typeof body === 'string' && body !== original)
    assert.ok(body.trim() && body.length <= 8000 && body.isWellFormed() && !body.includes('\0'))
    assert.equal(row.context_digest, sha(JSON.stringify({ operation, body: original, instruction: text })))
    assert.equal(row.output_digest, sha(JSON.stringify({ body })))
    assert.equal(row.authority_digest, sha(JSON.stringify({ grantId: grantId ?? undefined })))
    assert.ok(Number(row.created) <= Number(row.delivered) && Number(row.delivered) < Number(row.expires))
    assert.ok(Number(row.generation) > 0 && Number(row.generation) <= Number(row.active_generation))
    if (row.generation === row.active_generation) assert.equal(row.agent_id, row.active_agent)
    const binding = String(row.session_digest).split(':')
    assert.ok(/^[0-9a-f]{64}$/.test(binding[0]!))
    if (!grantId) {
      // Early schema-9 deliveries only had a session. Never infer a missing
      // scope from the body. Where present, it must match the actual source.
      if (binding.length > 1) {
        assert.equal(binding.length,2)
        const head = operation === 'shorten' ? row.base : row.expected
        assert.ok(binding[1] === sha(JSON.stringify([row.task,row.base,head])), 'wrong whole draft scope')
      }
      continue
    }
    assert.equal(binding.length,1)
    assert.equal(row.grant_epoch, row.epoch)
    const choice = db.prepare('SELECT * FROM agent_approvals WHERE call_id=? AND preview_id=?')
      .get(row.call_id!, row.preview_id!)
    assert.ok(choice && choice.decision === 'approved')
    assert.ok(Number(row.created) <= Number(choice.decided) && Number(choice.decided) <= Number(row.delivered))
    assert.equal(choice.base, row.base)
    assert.equal(choice.expected, operation === 'shorten' ? row.base : row.expected)
    assert.ok(choice.instruction === text)
    assert.equal(choice.start, null)
    assert.equal(choice.end, null)
    assert.equal(choice.expires, row.expires)
    assert.equal(choice.candidate_digest, sha(JSON.stringify([
      row.call_id, row.owner, row.actor, operation, grantId, row.epoch, row.request_key, row.request_digest,
      row.session_digest, row.agent_id, row.generation, choice.base, choice.expected, row.preview_id,
      row.expires, row.output_digest, sha(original), sha(body),
    ])))
  }
}

export function audit(path: string) {
  const db = new DatabaseSync(path, { readOnly: true, timeout: 5000 })
  try {
    db.exec('BEGIN')
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.deepEqual(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(r => r.name),
      db.prepare('PRAGMA user_version').get()!.user_version===10 ? [...tables,'device_events','device_leases','local_device'].sort() : tables)
    const count = (from: string) => Number(db.prepare('SELECT count(*) n FROM ' + from).get()!.n)
    const counts = Object.fromEntries(tables.map(t => [t, count(t)]))
    assert.equal(counts.reviews, 0)
    assert.equal(counts.revision_previews, 0)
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
        r.request_key, r.request_digest, v.number, v.base, m.text, v.body, b.body original,
        g.source_digest, h.id AS legacy, t.owner
      FROM draft_actions a JOIN receipts r ON r.id=a.receipt AND r.task=a.task
      JOIN tasks t ON t.id=a.task JOIN versions v ON v.task=t.id AND v.id=a.version
      LEFT JOIN versions b ON b.id=v.base
      JOIN messages m ON m.id=r.message AND m.author=r.actor AND m.owner=t.owner AND m.task=t.id AND m.kind=r.operation
      JOIN messages reply ON reply.id=a.reply AND reply.task=t.id AND reply.owner=t.owner AND reply.kind='reply'
      LEFT JOIN grants g ON g.id=r.grant_id LEFT JOIN approvals p ON p.grant_id=g.id
      LEFT JOIN agent_history h ON h.kind='receipt' AND h.id=r.id
      WHERE ((r.operation='finalize' AND a.generation IS NOT NULL AND r.version IS NULL)
        OR (r.operation='shorten' AND a.generation IS NULL AND r.version=v.id AND v.message=m.id))
        AND ((r.grant_id IS NULL AND r.actor=t.owner) OR (g.task=t.id AND g.owner=t.owner AND g.helper=r.actor
          AND g.permission=r.operation AND g.request_key=r.request_key
          AND p.state='approved' AND g.expires>m.created)) ORDER BY r.rowid`).all()
      .map(({ text, original, body, request_digest, request_key, ...row }) => {
        const task = String(row.task)
        const prior = choices.get(task)?.generation ?? 0
        if (row.operation === 'finalize') {
          assert.equal(row.generation, prior + 1)
          choices.set(task, { versionId: String(row.version), generation: prior + 1 })
        } else {
          assert.ok(String(body).trim() && String(body).length < String(original).length)
        }
        if (row.grant_id) {
          const now = 'v1:' + sha(JSON.stringify(['agent-network-v1', row.operation, request_digest]))
          assert.equal(row.source_digest, row.legacy ? request_digest : now)
        }
        const expected = row.operation === 'finalize' ? ['finalize', task, row.version, text, prior] :
          ['shorten', task, row.base, text, null]
        assert.equal(request_digest, sha(JSON.stringify(expected)))
        return { task, version: row.version, receipt: row.receipt, generation: row.generation, reply: row.reply,
          actor: row.actor, operation: row.operation, keyHash: sha(String(request_key)), requestDigest: request_digest,
          ...(row.grant_id !== null && { grantIdHash: sha(String(row.grant_id)) }) }
      })
    assert.equal(actions.length, counts.draft_actions)
    checkDraftCalls(db, 'shorten')
    return { integrity: 'ok', counts, versions, actions, choices: Object.fromEntries(choices) }
  } finally { db.close() }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const file = process.argv[2]
  if (!file) throw Error('Usage: node tests/b041-audit.ts <site.sqlite>')
  console.log(JSON.stringify(audit(file)))
}
