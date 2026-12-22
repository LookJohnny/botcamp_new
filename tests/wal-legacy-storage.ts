import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// Inspect the persisted mode without opening the application or changing the journal.
export function storage(dir: string) {
  const db = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true })
  try {
    return { schema: db.prepare('PRAGMA user_version').get()!.user_version,
      mode: db.prepare('PRAGMA journal_mode').get()!.journal_mode }
  } finally { db.close() }
}


// A pre-migration database has no agent tables. Fingerprint exactly the
// columns, bytes and physical row order seen by each original reader.
export function ledger(dir: string) {
  const db = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true, timeout: 5000 })
  try {
    db.exec('BEGIN')
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    const counts: Record<string, number> = {}, hashes: Record<string, string> = {}
    for (const row of db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all()) {
      const table = String(row.name)
      const hash = createHash('sha256')
      let count = 0
      const quoted = '"' + table.replaceAll('"', '""') + '"'
      for (const value of db.prepare('SELECT rowid,* FROM ' + quoted + ' ORDER BY rowid').iterate()) {
        hash.update(JSON.stringify(value))
        count++
      }
      counts[table] = count
      hashes[table] = hash.digest('hex')
    }
    return { counts, hashes }
  } finally { db.close() }
}
