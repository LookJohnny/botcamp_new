// Read-only, no application imports, text or credentials in the output.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { checkDraftCalls } from './b041-audit.ts'

const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')

export function audit(file: string) {
  const db = new DatabaseSync(file, { readOnly: true, timeout: 5000 })
  try {
    db.exec('BEGIN')
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all()
    // The source release determines what can be reconciled. Missing call
    // evidence on a modern database must never select a legacy path.
    const schema = Number(db.prepare('PRAGMA user_version').get()!.user_version)
    assert.ok([6, 7, 8, 9].includes(schema), 'unsupported continuation schema')
    const network = schema === 9
    const names = tables.map(t => String(t.name))
    const required = ['approvals', 'assistants', 'draft_actions', 'files', 'grants', 'identities', 'messages',
      'progress', 'receipts', 'revision_jobs', 'revisions', 'sessions', 'site', 'tasks', 'versions']
    if (schema >= 7) required.push('reviews')
    if (schema >= 8) {
      required.push('revision_previews')
      if (names.includes('revision_recovery')) required.push('revision_recovery')
    }
    if (network) required.push('agent_approvals', 'agent_calls', 'agent_consent', 'agent_grants', 'agent_history')
    assert.deepEqual(names, required.sort())
    const counts: Record<string, number> = {}, hashes: Record<string, string> = {}
    for (const { name } of tables) {
      assert.match(String(name), /^\w+$/)
      const hash = createHash('sha256')
      let count = 0
      for (const row of db.prepare('SELECT rowid,* FROM ' + name + ' ORDER BY rowid').iterate()) {
        hash.update(JSON.stringify(row))
        count++
      }
      counts[String(name)] = count
      hashes[String(name)] = hash.digest('hex')
    }
    assert.equal(counts.files, counts.versions)
    const versions = db.prepare(`SELECT v.task,v.id,v.number,v.base,m.author,m.id AS sourceId,f.file_id AS fileId,
        f.note_id noteId,f.filename,f.note,cast(v.body AS blob) bytes,r.id receiptId
      FROM versions v JOIN tasks t ON t.id=v.task JOIN files f ON f.version=v.id
      JOIN messages m ON m.id=v.message AND m.task=v.task AND m.owner=t.owner
      LEFT JOIN receipts r ON r.version=v.id LEFT JOIN versions b ON b.id=v.base AND b.task=v.task
      WHERE (v.number=1 AND v.base IS NULL) OR (v.number>1 AND b.number<v.number)
      ORDER BY v.rowid`).all().map(({ bytes, note, filename, ...ids }) => {
        assert.ok(bytes instanceof Uint8Array)
        return { ...ids, bytes: bytes.length, sha256: sha(bytes), noteHash: sha(String(note)), nameHash: sha(String(filename)) }
      })
    assert.equal(versions.length, counts.versions)
    assert.equal(db.prepare(`SELECT count(*) n FROM tasks t WHERE
      (SELECT max(number) FROM versions WHERE task=t.id)<>(SELECT count(*) FROM versions WHERE task=t.id)
      OR (SELECT version FROM progress WHERE task=t.id ORDER BY seq DESC LIMIT 1)
        IS NOT (SELECT id FROM versions WHERE task=t.id ORDER BY number DESC LIMIT 1)`).get()!.n, 0)
    const finals = db.prepare(`SELECT task,version,generation,receipt FROM draft_actions
      WHERE generation IS NOT NULL ORDER BY rowid`).all().map(row => ({ ...row }))
    const writes = db.prepare(`SELECT r.id receiptId,r.actor,r.grant_id grantId,r.request_key,r.request_digest,
        r.task taskId,v.id versionId,v.base baseVersionId,b.message sourceId,f.file_id fileId,
        a.expected expectedLatestVersionId,a.reply replyId,m.id messageId,m.text,cast(v.body AS blob) bytes,v.number,
        b.number sourceRevision,
        ${network ? '(SELECT preview_id FROM agent_calls WHERE receipt=r.id)' : 'NULL'} preview,
        permission.source_digest,${network ? 'h.id' : 'r.id'} legacy
      FROM receipts r JOIN draft_actions a ON a.receipt=r.id AND a.task=r.task AND a.version=r.version
      JOIN versions v ON v.id=a.version AND v.message=r.message AND v.task=r.task
      JOIN tasks t ON t.id=r.task JOIN versions b ON b.id=v.base AND b.task=t.id
      JOIN versions prev ON prev.id=a.expected AND prev.task=t.id AND prev.number=v.number-1
      JOIN files f ON f.version=b.id JOIN files g ON g.version=v.id AND f.filename=g.filename AND f.note=g.note
      JOIN messages m ON m.id=r.message AND m.task=t.id AND m.owner=t.owner AND m.kind='continue' AND m.author=r.actor
      JOIN messages reply ON reply.id=a.reply AND reply.task=t.id AND reply.owner=t.owner AND reply.kind='reply'
      LEFT JOIN grants permission ON permission.id=r.grant_id LEFT JOIN approvals p ON p.grant_id=permission.id
      ${network ? "LEFT JOIN agent_history h ON h.kind='receipt' AND h.id=r.id" : ''}
      WHERE r.operation='continue' AND a.generation IS NULL AND
        ((r.grant_id IS NULL AND r.actor=t.owner) OR
        (permission.owner=t.owner AND permission.helper=r.actor AND permission.task=t.id AND permission.permission='continue'
          AND permission.request_key=r.request_key AND p.state='approved'
          AND permission.expires>m.created)) ORDER BY r.rowid`).all()
      .map(({ request_key, request_digest, text, bytes, source_digest, legacy, preview, grantId, ...row }) => {
        if (grantId) {
          const now = 'v1:' + sha(JSON.stringify(['agent-network-v1', 'continue', request_digest]))
          assert.equal(source_digest, legacy ? request_digest : now)
        }
        assert.equal(request_digest, sha(JSON.stringify(['continue', row.taskId, row.baseVersionId,
          row.fileId, row.sourceId, row.expectedLatestVersionId, text])))
        assert.ok(bytes instanceof Uint8Array)
        if (!legacy) assert.ok(typeof preview === 'string' && preview.length > 0)
        return { ...row, keyHash: sha(String(request_key)), inputHash: request_digest, bodyHash: sha(bytes),
          ...(!legacy && { previewIdHash: sha(String(preview)) }),
          ...(grantId !== null && { grantIdHash: sha(String(grantId)) }) } as Record<string, unknown>
      })
    assert.equal(writes.length, db.prepare("SELECT count(*) n FROM receipts WHERE operation='continue'").get()!.n)
    assert.equal(writes.length, db.prepare("SELECT count(*) n FROM messages WHERE kind='continue'").get()!.n)
    assert.equal(writes.length, db.prepare('SELECT count(*) n FROM draft_actions WHERE expected IS NOT NULL').get()!.n)
    if (network) checkDraftCalls(db, 'continue')
    else assert.equal(db.prepare(`SELECT count(*) n FROM versions v JOIN messages m ON m.id=v.message
      WHERE m.kind='continue'`).get()!.n, writes.length)
    return { counts, hashes, versions, finals, writes, integrity: 'ok' }
  } finally { db.close() }
}

export function delta(before: ReturnType<typeof audit>, after: ReturnType<typeof audit>, edits: number, newCalls?: number, newApprovals = 0) {
  const changes = Object.fromEntries(Object.entries(after.counts).map(([k,v]) => [k, v - before.counts[k]!]))
  console.error('ledger Δ', JSON.stringify(changes))
  // A preview creates a call, never a business receipt. Confirming that
  // preview updates the same call, so the two increments need not coincide.
  const calls = newCalls ?? edits
  assert.deepEqual(Object.fromEntries(Object.entries(changes).filter(([, n]) => n)), {
    ...(calls && { agent_calls: calls }),
    ...(newApprovals && { agent_approvals: newApprovals }),
    ...(edits && { draft_actions: edits, files: edits, messages: edits * 2,
      progress: edits, receipts: edits, versions: edits }),
  })
  assert.deepEqual(after.versions.slice(0, before.versions.length), before.versions)
  assert.deepEqual(after.finals, before.finals)
  if (!edits) {
    if (newCalls === undefined) assert.deepEqual(after, before)
    else for (const [table, hash] of Object.entries(before.hashes)) {
      if (table !== 'agent_calls' && !(newApprovals && table === 'agent_approvals')) assert.equal(after.hashes[table], hash, table)
    }
  }
  return after
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const [, , file, before, journal] = process.argv
  if (!file) throw Error('Usage: node tests/b042-audit.ts <site.sqlite> [before.json [success.jsonl]]')
  const current = audit(file)
  if (before) {
    const prior: ReturnType<typeof audit> = JSON.parse(readFileSync(before, 'utf8'))
    assert.ok(prior.hashes.site && prior.hashes.site === current.hashes.site, 'different continuation site')
    assert.deepEqual(current.writes.slice(0, prior.writes.length),prior.writes)
    assert.deepEqual(current.versions.slice(0, prior.versions.length), prior.versions)
    assert.deepEqual(current.finals, prior.finals)
    const writes = current.writes.slice(prior.writes.length)
    for (const name of ['draft_actions','files','messages','progress','receipts','versions']) {
      assert.equal(current.counts[name]! - prior.counts[name]!, writes.length * (name === 'messages' ? 2 : 1))
    }
    if (journal) {
      const entries = readFileSync(journal, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
      const receipts = new Map(entries.map(r => [r.receiptId, r]))
      assert.equal(entries.length, receipts.size)
      assert.equal(receipts.size, writes.length)
      for (const row of writes) {
        const entry = receipts.get(row.receiptId)
        assert.ok(entry)
        assert.ok(typeof entry.requestKey === 'string' && sha(entry.requestKey) === row.keyHash,
          'wrong client request key')
        assert.ok(typeof entry.instruction === 'string' && sha(JSON.stringify(['continue', row.taskId,
          row.baseVersionId, row.fileId, row.sourceId, row.expectedLatestVersionId, entry.instruction])) === row.inputHash,
          'wrong client request input')
        assert.ok(entry.author === row.actor, 'wrong client author')
        assert.ok(entry.version === 1 && entry.ok === true && entry.status === 'completed', 'not a completed receipt')
        // Legacy deliveries predate preview calls. The database association,
        // not omission of a field in the supplied journal, decides this.
        if (Object.hasOwn(row,'previewIdHash')) {
          assert.ok(entry.previewIdHash === row.previewIdHash, 'wrong or missing client preview')
        } else assert.ok(!Object.hasOwn(entry,'previewIdHash'))
        if (Object.hasOwn(row,'previewIdHash') || Object.hasOwn(entry,'keyHash') || Object.hasOwn(entry,'inputHash')) {
          assert.ok(entry.keyHash === row.keyHash && entry.inputHash === row.inputHash, 'wrong client request digest')
        }
        assert.ok(!Object.hasOwn(entry, 'grantId'), 'raw authorization is not journal evidence')
        assert.ok(Object.hasOwn(entry, 'grantIdHash') === Object.hasOwn(row, 'grantIdHash') &&
          entry.grantIdHash === row.grantIdHash, 'wrong or missing client authorization digest')
        assert.equal(entry.sourceRevision, row.sourceRevision)
        assert.equal(entry.resultRevision, row.number)
        for (const field of ['taskId','versionId','baseVersionId','expectedLatestVersionId','messageId','replyId','actor','bodyHash'] as const) {
          assert.equal(entry[field], row[field])
        }
      }
    }
  }
  console.log(JSON.stringify(current))
}
