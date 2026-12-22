import { provision } from './binding.ts'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { deriveDeliveredHeads } from './legacy-delivery.ts'
import { recordLegacyJobs } from './recovery.ts'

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

// The confirmation window expires, but a retired key stays closed. A
// retained binding contains digests only. The lifecycle is decoded by
// previewState in the revision service.
const previews = `
  CREATE TABLE revision_previews (
    id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, request_key TEXT NOT NULL,
    task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL,
    epoch INTEGER NOT NULL, mode TEXT NOT NULL CHECK(mode IN ('replace','rewrite')),
    session_digest TEXT NOT NULL, expires INTEGER NOT NULL, value_digest TEXT,
    UNIQUE(actor, request_key)
  ) STRICT;
  CREATE INDEX preview_scope ON revision_previews(actor,task,grant_id,epoch,session_digest)
    WHERE value_digest IS NOT NULL;
`
const network = `
  CREATE TABLE agent_history (
    kind TEXT NOT NULL CHECK(kind IN ('receipt','job')), id TEXT NOT NULL,
    PRIMARY KEY(kind,id)
  ) STRICT;
  INSERT INTO agent_history SELECT 'receipt',id FROM receipts;
  INSERT INTO agent_history SELECT 'job',call_id FROM revision_jobs;
  CREATE TABLE agent_consent (
    owner TEXT PRIMARY KEY REFERENCES identities, agent_id TEXT, generation INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE agent_grants (
    grant_id TEXT PRIMARY KEY REFERENCES grants, operation TEXT NOT NULL CHECK(operation IN ('review','rewrite'))
  ) STRICT;
  CREATE TABLE agent_calls (
    call_id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, actor TEXT NOT NULL REFERENCES identities,
    request_key TEXT NOT NULL, operation TEXT NOT NULL CHECK(operation IN ('organize','continue','shorten','ask','review','rewrite','choose')),
    grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL, authority_digest TEXT NOT NULL, session_digest TEXT NOT NULL,
    epoch INTEGER NOT NULL, agent_id TEXT NOT NULL, generation INTEGER NOT NULL, created INTEGER NOT NULL,
    context_digest TEXT NOT NULL, output_digest TEXT, citations TEXT, receipt TEXT UNIQUE REFERENCES receipts DEFERRABLE INITIALLY DEFERRED,
    state TEXT NOT NULL CHECK(state IN ('processing','unknown','failed','cancelled','ready','completed')),
    preview_id TEXT, expires INTEGER, proposal TEXT, UNIQUE(actor,request_key)
  ) STRICT;
  CREATE TABLE agent_approvals (
    preview_id TEXT PRIMARY KEY, call_id TEXT NOT NULL REFERENCES agent_calls,
    base TEXT NOT NULL REFERENCES versions, expected TEXT NOT NULL REFERENCES versions,
    instruction TEXT NOT NULL, start INTEGER, end INTEGER, expires INTEGER NOT NULL, candidate_digest TEXT NOT NULL,
    decision TEXT NOT NULL CHECK(decision IN ('pending','approved','denied')), decided INTEGER,
    CHECK ((decision='pending')=(decided IS NULL))
  ) STRICT;
  CREATE INDEX candidate_call ON agent_approvals(call_id);
`
// One local executor per development site. A lease only belongs to the
// original call and can never be reassigned or recreated by a retry.
const devices = `
  CREATE TABLE local_device (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1), id TEXT NOT NULL, owner TEXT NOT NULL REFERENCES identities,
    credential TEXT, generation INTEGER NOT NULL CHECK(generation>0),
    state TEXT NOT NULL CHECK(state IN ('active','paused','unbound')), accepted INTEGER NOT NULL,
    confirmed INTEGER, CHECK((credential IS NULL)=(state='unbound'))
  ) STRICT;
  CREATE TABLE device_leases (
    call_id TEXT PRIMARY KEY REFERENCES agent_calls, device TEXT NOT NULL, generation INTEGER NOT NULL,
    token_digest TEXT NOT NULL, expires INTEGER NOT NULL, claimed INTEGER NOT NULL,
    launched INTEGER, cancelled INTEGER, ended INTEGER,
    outcome TEXT CHECK(outcome IN ('discarded','submitted','unknown')),
    CHECK((ended IS NULL)=(outcome IS NULL))
  ) STRICT;
  CREATE INDEX device_running ON device_leases(cancelled,claimed) WHERE ended IS NULL;
  CREATE INDEX device_recent ON device_leases(ended) WHERE ended IS NOT NULL;
  CREATE TABLE device_events (
    seq INTEGER PRIMARY KEY, device TEXT NOT NULL, generation INTEGER NOT NULL, at INTEGER NOT NULL,
    event TEXT NOT NULL, call_id TEXT REFERENCES agent_calls, reason TEXT, actor TEXT REFERENCES identities,
    request_key TEXT UNIQUE, request_digest TEXT, receipt TEXT UNIQUE, state TEXT
  ) STRICT;
  CREATE INDEX device_call ON device_events(call_id,seq);
`
export const latest = 10

export function readSchemaVersion(db: DatabaseSync) {
  return Number(db.prepare('PRAGMA user_version').get()!.user_version)
}

// Probe the source layout before opening for writes. Never interpret an
// unsupported user_version or an incomplete site as a fresh installation.
export function checkSchema(db: DatabaseSync) {
  const n = readSchemaVersion(db)
  if (n < 1 || n > latest) throw Error('Incompatible site')
  if (n === 1 && db.prepare(`SELECT 1 FROM sqlite_schema WHERE type='table'
    AND name NOT IN ('site','identities') AND name NOT GLOB 'sqlite_*' LIMIT 1`).get()) {
    throw Error('Unexpected data in uninitialized site')
  }
  if (n >= 2) {
    db.prepare(`SELECT g.id,g.owner,g.helper,g.permission,g.task,g.expires,g.request_key,g.source_digest,g.revoked,
      t.id,t.owner,t.title,t.created,m.id,m.task,m.text,v.id,v.message,v.body,r.id,r.actor,r.request_key,r.grant_id,r.task
      FROM grants g,tasks t,messages m,versions v,receipts r LIMIT 0`).all()
  }
  if (n >= 3) db.prepare(`SELECT m.assigned,m.kind,m.addition,m.owner,m.author,m.created,v.task,v.base,v.number,
    r.operation,r.message,r.version,r.request_digest,p.seq,p.owner,p.task,p.updated,p.version
    FROM messages m,versions v,receipts r,progress p LIMIT 0`).all()
  if (n >= 4) {
    db.prepare(`SELECT f.version,f.filename,f.file_id,f.note_id,f.note,a.task,a.helper,a.epoch,
      r.version,r.expected,r.start,r.end,r.excerpt,r.reply,r.engine,r.call_id,
      j.call_id,j.actor,j.request_key,j.task,j.grant_id,j.request_digest,j.epoch,j.created,j.engine,j.state,j.replacement,
      p.grant_id,p.epoch,p.state,s.digest,s.actor,s.expires
      FROM files f,assistants a,revisions r,revision_jobs j,approvals p,sessions s LIMIT 0`).all()
    if (db.prepare('SELECT 1 FROM versions v LEFT JOIN files f ON f.version=v.id WHERE f.version IS NULL LIMIT 1').get()) {
      throw Error('Missing version file')
    }
  }
  if (n >= 5) db.prepare('SELECT task,version,receipt,generation,reply FROM draft_actions LIMIT 0').all()
  if (n >= 6) db.prepare('SELECT a.expected,j.expected FROM draft_actions a, revision_jobs j LIMIT 0').all()
  if (n >= 7) db.prepare('SELECT seq,id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply FROM reviews LIMIT 0').all()
  if (n >= 8) db.prepare('SELECT id,actor,request_key,task,grant_id,request_digest,epoch,mode,session_digest,expires,value_digest FROM revision_previews LIMIT 0').all()
  if (n >= 8 && db.prepare("SELECT 1 FROM sqlite_schema WHERE name='revision_recovery' AND type='table'").get()) {
    db.prepare('SELECT call_id,source_schema,binding FROM revision_recovery LIMIT 0').all()
  }
  if (n >= 9) db.prepare(`SELECT h.kind,h.id,c.agent_id,c.generation,c.owner,g.grant_id,g.operation,
      a.call_id,a.actor,a.owner,a.request_key,a.operation,a.grant_id,a.request_digest,a.authority_digest,
      a.session_digest,a.epoch,a.agent_id,a.generation,a.created,a.context_digest,a.output_digest,
      a.citations,a.receipt,a.state,a.preview_id,a.expires,a.proposal
      FROM agent_history h,agent_consent c,agent_grants g,agent_calls a LIMIT 0`).all()
  if (n >= 9) db.prepare(`SELECT preview_id,call_id,base,expected,instruction,start,end,expires,
    candidate_digest,decision,decided FROM agent_approvals LIMIT 0`).all()
  if (n >= 10) {
    const device = db.prepare('SELECT id,owner,credential,generation,state,accepted,confirmed FROM local_device WHERE singleton=1').get()
    if (!device || !['a','b'].includes(String(device.owner))) throw Error('Missing local device')
    db.prepare('SELECT call_id,device,generation,token_digest,expires,claimed,launched,cancelled,ended,outcome FROM device_leases LIMIT 0').all()
    db.prepare('SELECT seq,device,generation,at,event,call_id,reason,actor,request_key,request_digest,receipt,state FROM device_events LIMIT 0').all()
  }
  if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('Broken site references')
  return n
}

export function upgrade(db: DatabaseSync, beforeChange: (n: number) => void) {
  const previous = readSchemaVersion(db)
  if (previous === latest) return
  const rebuild = previous === 4 || previous === 5 || previous === 6
  if (rebuild) db.exec('PRAGMA foreign_keys=OFF')
  try {
    db.exec('BEGIN IMMEDIATE')
    const current = readSchemaVersion(db)
    if (current === latest) {
      db.exec('COMMIT')
      return
    }
    if (current !== previous) throw Error('Site changed during startup')
    if (current !== 1) beforeChange(current)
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
    } else if (rebuild) {
      db.exec(widenScopes)
    } else if (current !== 7 && current !== 8 && current !== 9) throw Error('Incompatible site')
    if (current === 1 || current === 2 || current === 3) {
      db.exec(selection)
      const insert = db.prepare("INSERT INTO files VALUES (?,?,'正文.txt',?,'')")
      for (const row of db.prepare('SELECT id FROM versions').iterate()) insert.run(row.id!, randomUUID(), randomUUID())
    }
    if (current < 6) {
      if (current !== 5) db.exec(delivery)
      db.exec(`
        ALTER TABLE draft_actions ADD COLUMN expected TEXT REFERENCES versions;
        ALTER TABLE revision_jobs ADD COLUMN expected TEXT REFERENCES versions;
      `)
      if (current === 4 || current === 5) deriveDeliveredHeads(db)
    }
    if (current < 7) db.exec(review)
    if (current < 8) {
      db.exec(previews)
      recordLegacyJobs(db, current)
    }
    if (current < 9) db.exec(network)
    db.exec(devices)
    const owner = process.env.BC_DEVICE_OWNER ?? 'a'
    if (owner !== 'a' && owner !== 'b') throw Error('Unknown local device owner')
    const {id,credential} = provision(db)
    db.prepare("INSERT INTO local_device VALUES (1,?,?,?,1,'active',?,NULL)").run(id,owner,credential,Date.now())
    // Preserve only candidates already durably submitted before upgrade.
    // Pending legacy calls receive neither a lease nor a second execution.
    if (current===9) db.prepare(`INSERT INTO device_leases(call_id,device,generation,token_digest,expires,claimed,ended,outcome)
      SELECT call_id,?,1,'',0,created,created,'submitted' FROM agent_calls WHERE state='ready'`).run(id)
    db.exec('PRAGMA user_version=' + latest)
    checkSchema(db)
    db.exec('COMMIT')
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  } finally {
    if (rebuild) db.exec('PRAGMA foreign_keys=ON')
  }
}
