import type { DatabaseSync } from 'node:sqlite'

// task is the immutable scope of a message. Only assigned changes on correction.
const schema = `
  CREATE TABLE grants (
    id TEXT PRIMARY KEY,
    owner TEXT NOT NULL REFERENCES identities,
    helper TEXT NOT NULL REFERENCES identities,
    permission TEXT NOT NULL CHECK(permission IN ('read','submit','append','move','note')),
    task TEXT NOT NULL,
    expires INTEGER NOT NULL,
    request_key TEXT,
    source_digest TEXT,
    revoked INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE INDEX read_scope ON grants(helper, task, permission);
  CREATE INDEX title_scope ON tasks(owner, title);
  CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    task TEXT NOT NULL REFERENCES tasks,
    assigned TEXT NOT NULL REFERENCES tasks,
    owner TEXT NOT NULL REFERENCES identities,
    author TEXT NOT NULL REFERENCES identities,
    created INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('organize','append','note')),
    text TEXT NOT NULL,
    addition TEXT
  ) STRICT;
  CREATE INDEX chat ON messages(owner);
  CREATE INDEX discussion ON messages(assigned);
  CREATE TABLE versions (
    id TEXT PRIMARY KEY,
    task TEXT NOT NULL REFERENCES tasks,
    number INTEGER NOT NULL CHECK(number>0),
    message TEXT NOT NULL UNIQUE REFERENCES messages,
    base TEXT REFERENCES versions,
    body TEXT NOT NULL,
    UNIQUE(task,number)
  ) STRICT;
  CREATE TABLE receipts (
    id TEXT PRIMARY KEY,
    actor TEXT NOT NULL REFERENCES identities,
    request_key TEXT NOT NULL,
    grant_id TEXT UNIQUE REFERENCES grants,
    task TEXT NOT NULL REFERENCES tasks,
    operation TEXT NOT NULL,
    message TEXT NOT NULL REFERENCES messages,
    version TEXT UNIQUE REFERENCES versions,
    request_digest TEXT,
    UNIQUE(actor, request_key)
  ) STRICT;
  CREATE INDEX receipt_message ON receipts(message);
  CREATE TABLE progress (
    seq INTEGER PRIMARY KEY,
    owner TEXT NOT NULL REFERENCES identities,
    task TEXT NOT NULL REFERENCES tasks,
    updated INTEGER NOT NULL,
    version TEXT NOT NULL REFERENCES versions
  ) STRICT;
  CREATE INDEX recent ON progress(owner,seq);
  CREATE INDEX activity ON progress(task,seq);
`

const migrate = `
  DROP INDEX read_scope;
  ALTER TABLE grants RENAME TO old_grants;
  ALTER TABLE messages RENAME TO old_messages;
  ALTER TABLE versions RENAME TO old_versions;
  ALTER TABLE receipts RENAME TO old_receipts;
  ${schema}
  INSERT INTO grants SELECT * FROM old_grants;
  INSERT INTO messages
    SELECT m.id,t.id,t.id,t.owner,r.actor,t.created,'organize',m.text,NULL
    FROM tasks t JOIN old_messages m ON m.task=t.id JOIN old_receipts r ON r.task=t.id
    ORDER BY t.created,t.rowid;
  INSERT INTO versions
    SELECT v.id,m.task,1,m.id,NULL,v.body FROM old_versions v JOIN messages m ON m.id=v.message;
  INSERT INTO receipts
    SELECT r.id,r.actor,r.request_key,r.grant_id,r.task,'submit',v.message,v.id,NULL
    FROM old_receipts r JOIN versions v ON v.task=r.task;
  INSERT INTO progress(owner,task,updated,version)
    SELECT t.owner,t.id,t.created,v.id FROM tasks t JOIN versions v ON v.task=t.id ORDER BY t.created,t.rowid;
`

export function upgrade(db: DatabaseSync, backupPath: string) {
  // VACUUM INTO takes a consistent, stand-alone copy, including any committed WAL pages.
  if (db.prepare('PRAGMA user_version').get()?.user_version === 2) {
    db.prepare('VACUUM INTO ?').run(backupPath)
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    const current = db.prepare('PRAGMA user_version').get()?.user_version
    if (current === 1) {
      db.exec(`
        CREATE TABLE tasks (
          id TEXT PRIMARY KEY,
          owner TEXT NOT NULL REFERENCES identities,
          title TEXT NOT NULL,
          created INTEGER NOT NULL
        ) STRICT;
        CREATE INDEX by_owner ON tasks(owner, created);
        ${schema}
      `)
    } else if (current === 2) {
      db.exec(migrate)
      const total = db.prepare('SELECT count(*) AS n FROM tasks').get()!.n
      for (const table of ['messages', 'versions', 'receipts']) {
        for (const prefix of ['', 'old_']) {
          if (db.prepare('SELECT count(*) AS n FROM ' + prefix + table).get()!.n !== total) {
            throw Error('Incomplete B01 delivery')
          }
        }
      }
      db.exec('DROP TABLE old_receipts; DROP TABLE old_versions; DROP TABLE old_messages; DROP TABLE old_grants')
    } else if (current !== 3) throw Error('Incompatible site')
    db.prepare('SELECT m.assigned, v.base, r.request_digest, p.seq, g.permission FROM messages m, versions v, receipts r, progress p, grants g, tasks LIMIT 0').all()
    if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('Broken site references')
    db.exec('PRAGMA user_version=3; COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
