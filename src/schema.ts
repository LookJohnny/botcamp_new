import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'

// task is the immutable scope of a message. Only assigned changes on correction.
const grantTable = (name: string) => `
  CREATE TABLE ${name} (
    id TEXT PRIMARY KEY,
    owner TEXT NOT NULL REFERENCES identities,
    helper TEXT NOT NULL REFERENCES identities,
    permission TEXT NOT NULL CHECK(permission IN ('read','submit','append','move','note','request','revise','download','finalize','shorten','continue','compare','review','review_draft','review_source','review_history')),
    task TEXT NOT NULL,
    expires INTEGER NOT NULL,
    request_key TEXT,
    source_digest TEXT,
    revoked INTEGER NOT NULL DEFAULT 0
  ) STRICT;
`
const messageTable = (name: string) => `
  CREATE TABLE ${name} (
    id TEXT PRIMARY KEY,
    task TEXT NOT NULL REFERENCES tasks,
    assigned TEXT NOT NULL REFERENCES tasks,
    owner TEXT NOT NULL REFERENCES identities,
    author TEXT NOT NULL REFERENCES identities,
    created INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('organize','append','note','revise','reply','finalize','shorten','continue','review','review_reply')),
    text TEXT NOT NULL,
    addition TEXT
  ) STRICT;
`
const scopeIndexes = `
  CREATE INDEX read_scope ON grants(helper, task, permission);
  CREATE INDEX chat ON messages(owner);
  CREATE INDEX discussion ON messages(assigned);
  CREATE INDEX draft_discussion ON messages(assigned) WHERE kind NOT IN ('review','review_reply');
`
const schema = `
  ${grantTable('grants')}
  ${messageTable('messages')}
  ${scopeIndexes}
  CREATE INDEX title_scope ON tasks(owner, title);
  CREATE TABLE versions (
    id TEXT PRIMARY KEY,
    task TEXT NOT NULL REFERENCES tasks,
    number INTEGER NOT NULL CHECK(number>0),
    message TEXT NOT NULL REFERENCES messages,
    base TEXT REFERENCES versions,
    body TEXT NOT NULL,
    UNIQUE(task,number)
  ) STRICT;
  CREATE INDEX version_source ON versions(message,number);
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

// Rebuild the constrained tables together. Preserve rowids used by chat cursors,
// grant and receipt identity, and every previous progress sequence.
const fromB02 = `
  DROP INDEX read_scope; DROP INDEX title_scope; DROP INDEX chat; DROP INDEX discussion;
  DROP INDEX receipt_message; DROP INDEX recent; DROP INDEX activity;
  ALTER TABLE grants RENAME TO old_grants;
  ALTER TABLE messages RENAME TO old_messages;
  ALTER TABLE versions RENAME TO old_versions;
  ALTER TABLE receipts RENAME TO old_receipts;
  ALTER TABLE progress RENAME TO old_progress;
  ${schema}
  INSERT INTO grants SELECT * FROM old_grants;
  INSERT INTO messages(rowid,id,task,assigned,owner,author,created,kind,text,addition)
    SELECT rowid,* FROM old_messages;
  INSERT INTO versions SELECT * FROM old_versions;
  INSERT INTO receipts SELECT * FROM old_receipts;
  INSERT INTO progress SELECT * FROM old_progress;
  DROP TABLE old_progress; DROP TABLE old_receipts; DROP TABLE old_versions;
  DROP TABLE old_messages; DROP TABLE old_grants;
`

const selection = `
  CREATE TABLE sessions (
    digest TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, expires INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE files (
    version TEXT PRIMARY KEY REFERENCES versions, file_id TEXT UNIQUE NOT NULL, filename TEXT NOT NULL,
    note_id TEXT UNIQUE NOT NULL, note TEXT NOT NULL
  ) STRICT;
  CREATE TABLE assistants (
    task TEXT PRIMARY KEY REFERENCES tasks, helper TEXT NOT NULL REFERENCES identities, epoch INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE approvals (
    grant_id TEXT PRIMARY KEY REFERENCES grants, epoch INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('invited','pending','approved','denied'))
  ) STRICT;
  CREATE TABLE revision_jobs (
    call_id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, request_key TEXT NOT NULL,
    task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL,
    epoch INTEGER NOT NULL, created INTEGER NOT NULL, engine TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('processing','unknown','ready','failed','completed')),
    replacement TEXT, UNIQUE(actor, request_key)
  ) STRICT;
  CREATE TABLE revisions (
    version TEXT PRIMARY KEY REFERENCES versions, expected TEXT NOT NULL REFERENCES versions,
    start INTEGER NOT NULL, end INTEGER NOT NULL, excerpt TEXT NOT NULL,
    reply TEXT UNIQUE NOT NULL REFERENCES messages, engine TEXT NOT NULL,
    call_id TEXT UNIQUE REFERENCES revision_jobs
  ) STRICT;
`

// SQLite cannot widen a CHECK constraint in place. Keep every external
// reference and the original rowids (including gaps in the chat cursor).
const widenScopes = `
  ${grantTable('new_grants')}
  ${messageTable('new_messages')}
  INSERT INTO new_grants(rowid,id,owner,helper,permission,task,expires,request_key,source_digest,revoked)
    SELECT rowid,* FROM grants;
  INSERT INTO new_messages(rowid,id,task,assigned,owner,author,created,kind,text,addition)
    SELECT rowid,* FROM messages;
  DROP TABLE grants;
  DROP TABLE messages;
  ALTER TABLE new_grants RENAME TO grants;
  ALTER TABLE new_messages RENAME TO messages;
  ${scopeIndexes}
`

// Only choices have a generation. The last generation per task is the
// current personal selection, independent of the latest delivered version.
const delivery = `
  CREATE UNIQUE INDEX delivery_target ON versions(task,id);
  CREATE TABLE draft_actions (
    receipt TEXT PRIMARY KEY REFERENCES receipts DEFERRABLE INITIALLY DEFERRED,
    task TEXT NOT NULL REFERENCES tasks,
    version TEXT NOT NULL,
    reply TEXT UNIQUE NOT NULL REFERENCES messages,
    generation INTEGER CHECK(generation>0),
    UNIQUE(task,generation),
    FOREIGN KEY(task,version) REFERENCES versions(task,id)
  ) STRICT;
`

const review = `
  CREATE TABLE reviews (
    seq INTEGER PRIMARY KEY,
    id TEXT UNIQUE NOT NULL,
    task TEXT NOT NULL,
    version TEXT NOT NULL,
    file_id TEXT NOT NULL REFERENCES files(file_id),
    scope TEXT NOT NULL,
    question TEXT NOT NULL,
    focus TEXT NOT NULL,
    materials TEXT NOT NULL,
    authority TEXT NOT NULL,
    outcome TEXT NOT NULL,
    answer TEXT NOT NULL,
    receipt TEXT UNIQUE NOT NULL REFERENCES receipts DEFERRABLE INITIALLY DEFERRED,
    reply TEXT UNIQUE NOT NULL REFERENCES messages,
    FOREIGN KEY(task,version) REFERENCES versions(task,id)
  ) STRICT;
  CREATE INDEX review_history ON reviews(task,seq);
`

const backups = new Map([[2, 'b02'], [3, 'b03'], [4, 'b041'], [5, 'b042'], [6, 'b043']])

export function upgrade(db: DatabaseSync, directory: string) {
  // VACUUM INTO takes a consistent, stand-alone copy, including any committed WAL pages.
  const previous = db.prepare('PRAGMA user_version').get()?.user_version
  const backup = typeof previous === 'number' && backups.get(previous)
  if (backup) db.prepare('VACUUM INTO ?').run(join(directory, `before-${backup}-${randomUUID()}.sqlite`))
  const rebuild = previous === 4 || previous === 5 || previous === 6
  if (rebuild) db.exec('PRAGMA foreign_keys=OFF')
  try {
    db.exec('BEGIN IMMEDIATE')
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
    } else if (current === 3) {
      db.exec(fromB02)
    } else if (rebuild && previous === current) {
      db.exec(widenScopes)
    } else if (current !== 7) throw Error('Incompatible site')
    if (current === 1 || current === 2 || current === 3) {
      db.exec(selection)
      const insert = db.prepare("INSERT INTO files VALUES (?,?,'正文.txt',?,'')")
      for (const row of db.prepare('SELECT id FROM versions').iterate()) insert.run(row.id!, randomUUID(), randomUUID())
    }
    if (current !== 6 && current !== 7) {
      if (current !== 5) db.exec(delivery)
      db.exec(`
        ALTER TABLE draft_actions ADD COLUMN expected TEXT REFERENCES versions;
        ALTER TABLE revision_jobs ADD COLUMN expected TEXT REFERENCES versions;
      `)
    }
    if (current !== 7) db.exec(review)
    db.prepare('SELECT seq,id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply FROM reviews LIMIT 0').all()
    db.prepare('SELECT a.expected,j.expected FROM draft_actions a, revision_jobs j LIMIT 0').all()
    db.prepare('SELECT task,version,receipt,generation,reply FROM draft_actions LIMIT 0').all()
    db.prepare('SELECT f.filename, a.epoch, r.reply, j.state, p.state, s.expires FROM files f, assistants a, revisions r, revision_jobs j, approvals p, sessions s LIMIT 0').all()
    db.prepare('SELECT m.assigned, v.base, r.request_digest, p.seq, g.permission FROM messages m, versions v, receipts r, progress p, grants g, tasks LIMIT 0').all()
    if (db.prepare('SELECT 1 FROM versions v LEFT JOIN files f ON f.version=v.id WHERE f.version IS NULL LIMIT 1').get()) {
      throw Error('Missing version file')
    }
    if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('Broken site references')
    db.exec('PRAGMA user_version=7; COMMIT')
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  } finally {
    if (rebuild) db.exec('PRAGMA foreign_keys=ON')
  }
}
