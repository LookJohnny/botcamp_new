import type { DatabaseSync } from 'node:sqlite'

export function upgrade(db: DatabaseSync) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const current = db.prepare('PRAGMA user_version').get()?.user_version
    if (current === 1) {
      db.exec(`
        CREATE TABLE grants (
          id TEXT PRIMARY KEY,
          owner TEXT NOT NULL REFERENCES identities,
          helper TEXT NOT NULL REFERENCES identities,
          permission TEXT NOT NULL CHECK(permission IN ('read','submit')),
          task TEXT NOT NULL,
          expires INTEGER NOT NULL,
          request_key TEXT,
          source_digest TEXT,
          revoked INTEGER NOT NULL DEFAULT 0
        ) STRICT;
        CREATE INDEX read_scope ON grants(helper, task, permission);
        CREATE TABLE tasks (
          id TEXT PRIMARY KEY,
          owner TEXT NOT NULL REFERENCES identities,
          title TEXT NOT NULL,
          created INTEGER NOT NULL
        ) STRICT;
        CREATE INDEX by_owner ON tasks(owner, created);
        CREATE TABLE messages (
          id TEXT PRIMARY KEY,
          task TEXT NOT NULL UNIQUE REFERENCES tasks,
          text TEXT NOT NULL
        ) STRICT;
        CREATE TABLE versions (
          id TEXT PRIMARY KEY,
          message TEXT NOT NULL UNIQUE REFERENCES messages,
          body TEXT NOT NULL
        ) STRICT;
        CREATE TABLE receipts (
          id TEXT PRIMARY KEY,
          actor TEXT NOT NULL REFERENCES identities,
          request_key TEXT NOT NULL,
          grant_id TEXT UNIQUE REFERENCES grants,
          task TEXT NOT NULL UNIQUE REFERENCES tasks,
          UNIQUE(actor, request_key)
        ) STRICT;
        PRAGMA user_version=2;
      `)
    } else if (current !== 2) {
      throw Error('Incompatible site')
    }
    db.prepare('SELECT * FROM grants, tasks, messages, versions, receipts LIMIT 0').all()
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
