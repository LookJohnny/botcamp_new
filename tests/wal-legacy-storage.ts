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
