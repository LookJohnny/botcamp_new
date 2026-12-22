// Dedicated regression suite for the independent B04.3 deterministic fact-ledger observer.
// Zero imports from src/ or packages/. Zero self-built semantic classifier or fallback rules.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import * as auditModule from './b043-audit.ts'
import { AuditFailure, audit, auditDatabase, classifyAuditError, delta, reconcile } from './b043-audit.ts'

const sha = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex')
const fp = (...fields: unknown[]) => sha(JSON.stringify(fields))

type ReviewOutcome = 'supported' | 'contradicted' | 'conflict' | 'unverified'

const supportedAnswer = (yes: '验证通过' | '上线记录') =>
  '所选本地资料有对应的“' + yes + '”记录。仅核对记录，未独立实测或联网。'
const contradictedAnswer = (no: '验证未通过' | '未上线记录') =>
  '所选资料记录为“' + no + '”，与所问说法不符。仅依据这次选定的本地记录。'
const conflictAnswer = (yes: '验证通过' | '上线记录', no: '验证未通过' | '未上线记录') =>
  '未核实。所选资料中同时有“' + yes + '”和“' + no + '”，记录相互矛盾。'

const offline = '支持离线使用'
const yesOffline = '验证通过：支持离线使用'
const monday = '周一开门'
const yesMonday = '验证通过：周一开门'

type SyntheticRow = {
  focus: string
  question: string
  notes: readonly string[]
  outcome: ReviewOutcome
  answer: string
  whole?: boolean
  helper?: boolean
}

function createLedgerDb(file: string, schemaVersion: 7 | 8 | 9, rows: readonly SyntheticRow[]) {
  const db = new DatabaseSync(file)
  try {
    db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      CREATE TABLE site (id TEXT PRIMARY KEY) STRICT;
      CREATE TABLE identities (actor TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL) STRICT;
      CREATE TABLE sessions (digest TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, expires INTEGER NOT NULL) STRICT;
      CREATE TABLE grants (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, helper TEXT NOT NULL REFERENCES identities,
        permission TEXT NOT NULL, task TEXT, expires INTEGER NOT NULL, request_key TEXT, source_digest TEXT, revoked INTEGER NOT NULL DEFAULT 0) STRICT;
      CREATE TABLE approvals (grant_id TEXT PRIMARY KEY REFERENCES grants, epoch INTEGER NOT NULL, state TEXT NOT NULL) STRICT;
      CREATE TABLE tasks (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, title TEXT NOT NULL, created INTEGER NOT NULL) STRICT;
      CREATE TABLE assistants (task TEXT PRIMARY KEY REFERENCES tasks, helper TEXT NOT NULL REFERENCES identities, epoch INTEGER NOT NULL) STRICT;
      CREATE TABLE messages (id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks, assigned TEXT REFERENCES tasks,
        kind TEXT NOT NULL, text TEXT NOT NULL, addition TEXT, owner TEXT NOT NULL REFERENCES identities,
        author TEXT NOT NULL REFERENCES identities, created INTEGER NOT NULL) STRICT;
      CREATE TABLE versions (id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks, base TEXT REFERENCES versions,
        number INTEGER NOT NULL, message TEXT NOT NULL REFERENCES messages, body TEXT NOT NULL, UNIQUE(task,id)) STRICT;
      CREATE TABLE files (version TEXT PRIMARY KEY REFERENCES versions, file_id TEXT NOT NULL, filename TEXT NOT NULL,
        note_id TEXT NOT NULL, note TEXT NOT NULL) STRICT;
      CREATE TABLE receipts (id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, operation TEXT NOT NULL,
        request_key TEXT NOT NULL, task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants,
        message TEXT NOT NULL REFERENCES messages, version TEXT REFERENCES versions, request_digest TEXT NOT NULL) STRICT;
      CREATE TABLE progress (seq INTEGER PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities,
        task TEXT NOT NULL REFERENCES tasks, updated INTEGER NOT NULL, version TEXT NOT NULL REFERENCES versions) STRICT;
      CREATE TABLE revisions (version TEXT PRIMARY KEY REFERENCES versions, expected TEXT NOT NULL REFERENCES versions,
        start INTEGER NOT NULL, end INTEGER NOT NULL, excerpt TEXT NOT NULL, reply TEXT NOT NULL REFERENCES messages,
        engine TEXT NOT NULL, call_id TEXT) STRICT;
      CREATE TABLE revision_jobs (call_id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, request_key TEXT NOT NULL,
        task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL, epoch INTEGER NOT NULL,
        created INTEGER NOT NULL, engine TEXT NOT NULL, state TEXT NOT NULL, replacement TEXT, expected TEXT REFERENCES versions) STRICT;
      CREATE TABLE draft_actions (task TEXT NOT NULL REFERENCES tasks, version TEXT NOT NULL REFERENCES versions,
        receipt TEXT PRIMARY KEY REFERENCES receipts, generation INTEGER, reply TEXT NOT NULL REFERENCES messages,
        expected TEXT REFERENCES versions) STRICT;
      CREATE TABLE reviews (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, task TEXT NOT NULL REFERENCES tasks,
        version TEXT NOT NULL REFERENCES versions, file_id TEXT NOT NULL, scope TEXT NOT NULL, question TEXT NOT NULL,
        focus TEXT NOT NULL, materials TEXT NOT NULL, authority TEXT NOT NULL, outcome TEXT NOT NULL, answer TEXT NOT NULL,
        receipt TEXT NOT NULL UNIQUE REFERENCES receipts, reply TEXT NOT NULL UNIQUE REFERENCES messages) STRICT;
    `)
    if (schemaVersion >= 8) {
      db.exec(`
        CREATE TABLE revision_previews (id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, request_key TEXT NOT NULL,
          task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL, epoch INTEGER NOT NULL,
          mode TEXT NOT NULL, session_digest TEXT NOT NULL, expires INTEGER NOT NULL, value_digest TEXT) STRICT;
      `)
    }
    if (schemaVersion === 9) {
      db.exec(`
        CREATE TABLE agent_history (
          kind TEXT NOT NULL CHECK(kind IN ('receipt','job')), id TEXT NOT NULL,
          PRIMARY KEY(kind,id)
        ) STRICT;
        CREATE TABLE agent_consent (
          owner TEXT PRIMARY KEY REFERENCES identities, agent_id TEXT, generation INTEGER NOT NULL
        ) STRICT;
        CREATE TABLE agent_grants (
          grant_id TEXT PRIMARY KEY REFERENCES grants, operation TEXT NOT NULL CHECK(operation IN ('review','rewrite'))
        ) STRICT;
        CREATE TABLE agent_calls (
          call_id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, actor TEXT NOT NULL REFERENCES identities,
          request_key TEXT NOT NULL, operation TEXT NOT NULL CHECK(operation IN ('organize','continue','shorten','ask','review','rewrite')),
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
      `)
    }
    db.exec('PRAGMA user_version=' + schemaVersion)

    const t0 = 1_700_000_000_000
    db.prepare("INSERT INTO site VALUES ('site-audit-test')").run()
    db.prepare("INSERT INTO identities VALUES ('a',?),('writer',?)").run(sha('tok-a'), sha('tok-w'))

    rows.forEach((r, idx) => {
      const taskId = 'task-' + idx
      const vId = 'ver-' + idx
      const fId = 'file-' + idx
      const msgV = 'msg-v-' + idx
      const rcV = 'rc-v-' + idx
      const body = '开场 🎙\n' + r.focus + '\n' + r.focus + '\n结尾'
      const start = body.lastIndexOf(r.focus)
      const end = start + r.focus.length
      db.prepare('INSERT INTO tasks VALUES (?,?,?,?)').run(taskId, 'a', 'title-' + idx, t0 + idx * 1000)
      db.prepare('INSERT INTO assistants VALUES (?,?,0)').run(taskId, 'writer')
      db.prepare("INSERT INTO messages VALUES (?,?,?,'organize',?,NULL,'a','a',?)").run(msgV, taskId, taskId, body, t0 + idx * 1000)
      db.prepare('INSERT INTO versions VALUES (?,?,NULL,1,?,?)').run(vId, taskId, msgV, body)
      db.prepare("INSERT INTO files VALUES (?,?,?,'note-f','keep')").run(vId, fId, '正文.txt')
      db.prepare("INSERT INTO receipts VALUES (?,'a','submit',?,?,NULL,?,?,?)").run(rcV, 'k-v-' + idx, taskId, msgV, vId, fp('submit', body))
      db.prepare('INSERT INTO progress(owner,task,updated,version) VALUES (?,?,?,?)').run('a', taskId, t0 + idx * 1000, vId)

      const materialIds: string[] = []
      r.notes.forEach((text, ni) => {
        const mid = `note-${idx}-${ni}`
        db.prepare("INSERT INTO messages VALUES (?,?,?,'note',?,NULL,'a','a',?)").run(mid, taskId, taskId, text, t0 + idx * 1000 + 10 + ni)
        db.prepare("INSERT INTO receipts VALUES (?,'a','note',?,?,NULL,?,NULL,?)").run(`rc-note-${idx}-${ni}`, `k-note-${idx}-${ni}`, taskId, mid, fp(taskId, text))
        materialIds.push(mid)
      })

      const scope = r.whole ? { kind: 'whole', bodyDigest: sha(body) } : { kind: 'selection', start, end, excerpt: r.focus }
      const digest = fp('review', taskId, vId, fId, scope, r.focus, r.question, materialIds)
      const tRev = t0 + idx * 1000 + 100
      const rKey = 'k-rev-' + idx
      const actor = r.helper ? 'writer' : 'a'
      let grantId: string | null = null
      let authority = '{"sourceGrantIds":[]}'
      if (r.helper) {
        grantId = 'g-act-' + idx
        const draftGrantId = 'g-draft-' + idx
        const sourceGrantIds: string[] = []
        const addGrant = (id: string, perm: string, reqKey: string | null, srcDigest: string) => {
          db.prepare('INSERT INTO grants VALUES (?,?,?,?,?,?,?,?,0)').run(id, 'a', 'writer', perm, taskId, tRev + 60_000, reqKey, srcDigest)
          db.prepare("INSERT INTO approvals VALUES (?,0,'approved')").run(id)
        }
        addGrant(grantId, 'review', rKey, digest)
        addGrant(draftGrantId, 'review_draft', null, fp('review_draft', taskId, vId, fId))
        materialIds.forEach((mid, mi) => {
          const gid = `g-src-${idx}-${mi}`
          addGrant(gid, 'review_source', null, fp('review_source', taskId, mid))
          sourceGrantIds.push(gid)
        })
        authority = JSON.stringify({ grantId, draftGrantId, sourceGrantIds })
      }
      const msgRev = 'msg-rev-' + idx
      const msgRep = 'msg-rep-' + idx
      const rcRev = 'rc-rev-' + idx
      db.prepare("INSERT INTO messages VALUES (?,?,?,'review','请复核 V1。',NULL,'a',?,?)").run(msgRev, taskId, taskId, actor, tRev)
      db.prepare("INSERT INTO messages VALUES (?,?,?,'review_reply','V1 复核记录可查看，原稿未改动。',NULL,'a','writer',?)").run(msgRep, taskId, taskId, tRev)
      db.prepare("INSERT INTO receipts VALUES (?,?,'review',?,?,?,?,NULL,?)").run(rcRev, actor, rKey, taskId, grantId, msgRev, digest)
      db.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'rev-' + idx, taskId, vId, fId, JSON.stringify(scope), r.question, r.focus, JSON.stringify(materialIds),
        authority, r.outcome, r.answer, rcRev, msgRep,
      )
    })
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally {
    db.close()
  }
}

test('independent fact observer · semantic oracle deleted, same build accepts two distinct valid assistant outputs, and rejects deterministic fact faults', t => {
  assert.equal(existsSync('tests/b043-audit-semantics.ts'), false, 'self-built semantic evaluator file must be deleted')
  assert.equal('expectedOutcome' in auditModule, false, 'b043-audit.ts must not export expectedOutcome')
  assert.equal('evaluateReview' in auditModule, false, 'b043-audit.ts must not export evaluateReview')

  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-fact-'))
  t.after(() => rmSync(dir, { recursive: true }))

  // 1. Valid schema-7 legacy DB passes standalone
  const legalV7 = join(dir, 'legacy-legal-v7.sqlite')
  createLedgerDb(legalV7, 7, [
    { focus: offline, question: '请问。资料是否支持这句话？', notes: [yesOffline], outcome: 'supported', answer: supportedAnswer('验证通过') },
    { focus: monday, question: '请查一下「周一开门」属实吗？', notes: [yesMonday], outcome: 'supported', answer: supportedAnswer('验证通过'), whole: true },
  ])
  const runLegalV7 = spawnSync(process.execPath, ['tests/b043-audit.ts', legalV7], { encoding: 'utf8' })
  assert.equal(runLegalV7.status, 0, runLegalV7.stderr)
  const snapV7 = JSON.parse(runLegalV7.stdout)
  assert.equal(snapV7.reviews.length, 2)
  assert.deepEqual(audit(legalV7), snapV7)

  // 2. Dual legitimate assistant outputs on the SAME free-form question & authorized notes:
  //    Assistant A (supported + natural wording A) AND Assistant B (unverified + natural wording B)
  //    BOTH pass standalone AND baseline reconcile(before, after, journal) without editing audit code!
  const freeFormQ = '请帮我看看离线这事靠不靠谱，结合材料给个结论'
  const dbA = join(dir, 'assistant-a.sqlite')
  const dbB = join(dir, 'assistant-b.sqlite')
  createLedgerDb(dbA, 8, [
    { focus: offline, question: freeFormQ, notes: [yesOffline], outcome: 'supported', answer: '助手A：已核对所选本地资料，确认包含“验证通过：支持离线使用”。', helper: true },
    { focus: monday, question: '帮我确认一下开门时间', notes: [yesMonday], outcome: 'contradicted', answer: '助手A：所选材料与该说法存在偏差。', whole: true },
    { focus: offline, question: '没有资料时能核实吗？', notes: [], outcome: 'unverified', answer: '助手A：未提供获准本地资料，保持未核实。' },
  ])
  createLedgerDb(dbB, 8, [
    { focus: offline, question: freeFormQ, notes: [yesOffline], outcome: 'unverified', answer: '助手B：当前问法范围较宽，现有字面条目不足以覆盖全部场景，暂标未核实。', helper: true },
    { focus: monday, question: '帮我确认一下开门时间', notes: [yesMonday], outcome: 'conflict', answer: '助手B：单份资料内部存在冲突表述。', whole: true },
    { focus: offline, question: '没有资料时能核实吗？', notes: [], outcome: 'unverified', answer: '助手B：无可用本地资料，未核实。' },
  ])
  for (const [label, target] of [['assistantA', dbA], ['assistantB', dbB]] as const) {
    const res = spawnSync(process.execPath, ['tests/b043-audit.ts', target], { encoding: 'utf8' })
    assert.equal(res.status, 0, label + ' must pass standalone: ' + res.stderr)
    const snap = JSON.parse(res.stdout)
    assert.equal(snap.reviews.length, 3)
  }

  // Unavailable/errored assistant zero-write control: delta(before, after, 0, 0) passes 0; sneaky write fails!
  const emptyV8 = join(dir, 'empty-v8.sqlite')
  createLedgerDb(emptyV8, 8, [])
  const emptySnap = audit(emptyV8)
  const snapA = audit(dbA)
  delta(emptySnap, audit(emptyV8), 0, 0)
  assert.throws(() => delta(emptySnap, snapA, 0, 0))
  assert.throws(() => reconcile(emptySnap, snapA, []))

  // 3. Deterministic standalone & journal tampering vectors MUST fail exit 1 (audit_conflict)
  const standaloneFaults: readonly [string, (db: DatabaseSync) => void][] = [
    ['invalid-outcome-enum', db => {
      db.prepare("UPDATE reviews SET outcome='invented' WHERE id='rev-0'").run()
    }],
    ['empty-answer', db => {
      db.prepare("UPDATE reviews SET answer='   ' WHERE id='rev-0'").run()
    }],
    ['zero-notes-claiming-supported', db => {
      db.prepare("UPDATE reviews SET outcome='supported' WHERE id='rev-2'").run()
    }],
    ['zero-notes-claiming-contradicted', db => {
      db.prepare("UPDATE reviews SET outcome='contradicted' WHERE id='rev-2'").run()
    }],
    ['zero-notes-claiming-conflict', db => {
      db.prepare("UPDATE reviews SET outcome='conflict' WHERE id='rev-2'").run()
    }],
    ['tampered-note-bytes', db => {
      db.prepare("UPDATE messages SET text='验证通过:支持离线使用' WHERE id='note-0-0'").run()
    }],
    ['tampered-prompt-message', db => {
      db.prepare("UPDATE messages SET text='请复核 V2。' WHERE id='msg-rev-0'").run()
    }],
    ['tampered-helper-grant-expiry', db => {
      db.prepare("UPDATE grants SET expires=1 WHERE id='g-act-0'").run()
    }],
    ['tampered-scope-offset', db => {
      const row = db.prepare("SELECT task,version,file_id,question,focus,materials,receipt FROM reviews WHERE id='rev-0'").get()!
      const badScope = { kind: 'selection', start: 0, end: 1, excerpt: '开' }
      const d = fp('review', row.task, row.version, row.file_id, badScope, row.focus, row.question, JSON.parse(String(row.materials)))
      db.prepare("UPDATE reviews SET scope=? WHERE id='rev-0'").run(JSON.stringify(badScope))
      db.prepare('UPDATE receipts SET request_digest=? WHERE id=?').run(d, row.receipt!)
    }],
    ['tampered-digest-only', db => {
      db.prepare("UPDATE receipts SET request_digest=? WHERE id='rc-rev-0'").run(sha('forged'))
    }],
    ['tampered-surrogate-split', db => {
      const row = db.prepare("SELECT task,version,file_id,question,focus,materials,receipt FROM reviews WHERE id='rev-0'").get()!
      const body = String(db.prepare('SELECT body FROM versions WHERE id=?').get(row.version!)!.body)
      const emojiAt = body.indexOf('🎙')
      assert.ok(emojiAt >= 0)
      const half = body.slice(emojiAt, emojiAt + 1)
      const badScope = { kind: 'selection', start: emojiAt, end: emojiAt + 1, excerpt: half }
      const d = fp('review', row.task, row.version, row.file_id, badScope, half, row.question, JSON.parse(String(row.materials)))
      db.prepare("UPDATE reviews SET scope=?,focus=? WHERE id='rev-0'").run(JSON.stringify(badScope), half)
      db.prepare('UPDATE receipts SET request_digest=? WHERE id=?').run(d, row.receipt!)
    }],
    ['tampered-extra-scope-key', db => {
      const row = db.prepare("SELECT task,version,file_id,scope,question,focus,materials,receipt FROM reviews WHERE id='rev-1'").get()!
      const badScope = { ...JSON.parse(String(row.scope)), checkMode: 'fact' }
      const d = fp('review', row.task, row.version, row.file_id, badScope, row.focus, row.question, JSON.parse(String(row.materials)))
      db.prepare("UPDATE reviews SET scope=? WHERE id='rev-1'").run(JSON.stringify(badScope))
      db.prepare('UPDATE receipts SET request_digest=? WHERE id=?').run(d, row.receipt!)
    }],
  ]

  for (const [name, mutate] of standaloneFaults) {
    const copy = join(dir, 'fault-' + name + '.sqlite')
    copyFileSync(dbA, copy)
    const db = new DatabaseSync(copy)
    try { mutate(db) } finally { db.close() }
    const run = spawnSync(process.execPath, ['tests/b043-audit.ts', copy], { encoding: 'utf8' })
    assert.equal(run.status, 1, 'fault ' + name + ' must be rejected')
    assert.match(run.stderr, /\(audit_conflict\)/u, name)
    assert.equal(run.stderr.includes('支持离线使用'), false, name + ' stderr leaked claim')
  }

  // 4. Client success.jsonl enforces exact persisted outcome, answerHash, and inputHash (cannot self-certify tampered DB!)
  const seedBase = join(dir, 'seed-base.sqlite')
  createLedgerDb(seedBase, 8, [])
  {
    const db = new DatabaseSync(seedBase)
    try {
      const t0 = 1_700_000_000_000
      const body = '开场\n' + offline + '\n结尾'
      db.prepare("INSERT INTO tasks VALUES ('task-0','a','t0',?)").run(t0)
      db.prepare("INSERT INTO assistants VALUES ('task-0','writer',0)").run()
      db.prepare("INSERT INTO messages VALUES ('m-v1','task-0','task-0','organize',?,NULL,'a','a',?)").run(body, t0)
      db.prepare("INSERT INTO versions VALUES ('ver-0','task-0',NULL,1,'m-v1',?)").run(body)
      db.prepare("INSERT INTO files VALUES ('ver-0','file-0','正文.txt','n-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v1','a','submit','k-v1','task-0',NULL,'m-v1','ver-0',?)").run(fp('sub', body))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-0')").run(t0)
      db.prepare("INSERT INTO messages VALUES ('note-0','task-0','task-0','note',?,NULL,'a','a',?)").run(yesOffline, t0 + 10)
      db.prepare("INSERT INTO receipts VALUES ('rc-n0','a','note','k-n0','task-0',NULL,'note-0',NULL,?)").run(fp('task-0', yesOffline))
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }
  const baseSnap = audit(seedBase)
  const afterReview = join(dir, 'after-review.sqlite')
  copyFileSync(seedBase, afterReview)
  {
    const db = new DatabaseSync(afterReview)
    try {
      const t0 = 1_700_000_000_000
      const scope = { kind: 'selection', start: 3, end: 9, excerpt: offline }
      const d = fp('review', 'task-0', 'ver-0', 'file-0', scope, offline, freeFormQ, ['note-0'])
      db.prepare("INSERT INTO messages VALUES ('m-rev','task-0','task-0','review','请复核 V1。',NULL,'a','a',?)").run(t0 + 100)
      db.prepare("INSERT INTO messages VALUES ('m-rep','task-0','task-0','review_reply','V1 复核记录可查看，原稿未改动。',NULL,'a','writer',?)").run(t0 + 100)
      db.prepare("INSERT INTO receipts VALUES ('rc-rev','a','review','k-rev','task-0',NULL,'m-rev',NULL,?)").run(d)
      db.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES ('rev-0','task-0','ver-0','file-0',?,?,?,?,?,'supported','助手A：验证通过。','rc-rev','m-rep')`).run(
        JSON.stringify(scope), freeFormQ, offline, JSON.stringify(['note-0']), '{"sourceGrantIds":[]}',
      )
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }
  const revSnap = audit(afterReview)
  reconcile(baseSnap, revSnap, [revSnap.reviews[0]!])
  // Tamper outcome or answer in DB vs client journal -> audit_conflict!
  const tamperedOutcome = join(dir, 'tampered-outcome.sqlite')
  copyFileSync(afterReview, tamperedOutcome)
  {
    const db = new DatabaseSync(tamperedOutcome)
    try { db.prepare("UPDATE reviews SET outcome='contradicted' WHERE id='rev-0'").run(); db.exec('PRAGMA wal_checkpoint(TRUNCATE)') } finally { db.close() }
  }
  assert.throws(() => reconcile(baseSnap, audit(tamperedOutcome), [revSnap.reviews[0]!]), e => classifyAuditError(e) === 'audit_conflict')

  const tamperedAnswer = join(dir, 'tampered-answer.sqlite')
  copyFileSync(afterReview, tamperedAnswer)
  {
    const db = new DatabaseSync(tamperedAnswer)
    try { db.prepare("UPDATE reviews SET answer='篡改后的答复' WHERE id='rev-0'").run(); db.exec('PRAGMA wal_checkpoint(TRUNCATE)') } finally { db.close() }
  }
  assert.throws(() => reconcile(baseSnap, audit(tamperedAnswer), [revSnap.reviews[0]!]), e => classifyAuditError(e) === 'audit_conflict')
})

test('independent fact observer · literal 10-tuple direct replace preserves leading/trailing whitespace and newlines verbatim vs legacy 9-tuple', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-literal-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const file = join(dir, 'site.sqlite')
  createLedgerDb(file, 8, [])
  const body1 = '🎬 开场\n支持离线使用\n支持离线使用\n结尾'
  const s1 = body1.lastIndexOf(offline), e1 = s1 + offline.length
  const literalText = '  保留首尾空白\n第二行替换  '
  const body2 = body1.slice(0, s1) + literalText + body1.slice(e1)
  const s2 = body2.indexOf('结尾'), e2 = s2 + 2
  const shorterText = '终'
  const body3 = body2.slice(0, s2) + shorterText + body2.slice(e2)
  const dLit1 = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', s1, e1, offline, literalText, true)
  const dLit2 = fp('task-0', 'ver-2', 'ver-2', 'file-0', '正文.txt', s2, e2, '结尾', shorterText, true)
  {
    const db = new DatabaseSync(file)
    try {
      db.prepare("INSERT INTO tasks VALUES ('task-0','a','t0',?)").run(t0)
      db.prepare("INSERT INTO assistants VALUES ('task-0','writer',0)").run()
      db.prepare("INSERT INTO messages VALUES ('m-v1','task-0','task-0','organize',?,NULL,'a','a',?)").run(body1, t0)
      db.prepare("INSERT INTO versions VALUES ('ver-0','task-0',NULL,1,'m-v1',?)").run(body1)
      db.prepare("INSERT INTO files VALUES ('ver-0','file-0','正文.txt','n-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v1','a','submit','k-v1','task-0',NULL,'m-v1','ver-0',?)").run(fp('sub', body1))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-0')").run(t0)

      // V2: literal=true direct replace with leading/trailing spaces & newline
      db.prepare("INSERT INTO messages VALUES ('m-v2','task-0','task-0','revise',?,NULL,'a','a',?)").run(literalText, t0 + 100)
      db.prepare("INSERT INTO messages VALUES ('m-rep-v2','task-0','task-0','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 100)
      db.prepare("INSERT INTO versions VALUES ('ver-2','task-0','ver-0',2,'m-v2',?)").run(body2)
      db.prepare("INSERT INTO files VALUES ('ver-2','file-0','正文.txt','n-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v2','a','revise','k-v2','task-0',NULL,'m-v2','ver-2',?)").run(dLit1)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2')").run(t0 + 100)
      db.prepare("INSERT INTO revisions VALUES ('ver-2','ver-0',?,?,?,'m-rep-v2','direct',NULL)").run(s1, e1, offline)

      // V3: literal=true shorter replacement
      db.prepare("INSERT INTO messages VALUES ('m-v3','task-0','task-0','revise',?,NULL,'a','a',?)").run(shorterText, t0 + 200)
      db.prepare("INSERT INTO messages VALUES ('m-rep-v3','task-0','task-0','reply','已修改选中处，另存为 V3。',NULL,'a','writer',?)").run(t0 + 200)
      db.prepare("INSERT INTO versions VALUES ('ver-3','task-0','ver-2',3,'m-v3',?)").run(body3)
      db.prepare("INSERT INTO files VALUES ('ver-3','file-0','正文.txt','n-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v3','a','revise','k-v3','task-0',NULL,'m-v3','ver-3',?)").run(dLit2)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-3')").run(t0 + 200)
      db.prepare("INSERT INTO revisions VALUES ('ver-3','ver-2',?,?,?,'m-rep-v3','direct',NULL)").run(s2, e2, '结尾')
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }
  const ok = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(ok.status, 0, ok.stderr)
  const snap = JSON.parse(ok.stdout)
  assert.equal(snap.edits[0].inputHash, dLit1)
  assert.equal(snap.edits[1].inputHash, dLit2)

  // Trimming whitespace or changing 1 char inside literal replacement MUST fail standalone audit!
  const trimmedCopy = join(dir, 'trimmed-literal.sqlite')
  copyFileSync(file, trimmedCopy)
  {
    const db = new DatabaseSync(trimmedCopy)
    try {
      db.prepare("UPDATE versions SET body=? WHERE id='ver-2'").run(body1.slice(0, s1) + literalText.trim() + body1.slice(e1))
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }
  const rTrim = spawnSync(process.execPath, ['tests/b043-audit.ts', trimmedCopy], { encoding: 'utf8' })
  assert.equal(rTrim.status, 1)
  assert.match(rTrim.stderr, /\(audit_conflict\)/u)
})

test('independent fact observer · schema-9 Agent Network (agent_history, agent_consent, agent_grants, agent_calls, v1: grants, 22+3 review success.jsonl, anti-spoofing)', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-s9-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const baseDb = join(dir, 's9-upgraded-before.sqlite')
  createLedgerDb(baseDb, 9, [])

  const histBody1 = '历史初稿\n请于届时进行确认\n支持离线使用\n旧尾'
  const hStart = histBody1.indexOf('请于届时进行确认'), hEnd = hStart + 8
  const histBody2 = histBody1.slice(0, hStart) + '请在到时候确认一下' + histBody1.slice(hEnd)
  const hdStart = histBody2.indexOf(offline), hdEnd = hdStart + offline.length
  const histBody3 = histBody2.slice(0, hdStart) + '计划支持离线使用' + histBody2.slice(hdEnd)
  const dHistBuiltin = fp('task-h', 'vh-1', 'vh-1', 'fh-1', '旧稿.txt', hStart, hEnd, '请于届时进行确认', '口语一点')
  const dHistDirect = fp('task-h', 'vh-2', 'vh-2', 'fh-1', '旧稿.txt', hdStart, hdEnd, offline, '改为计划支持离线使用')
  const dHistPendingJob = fp('task-h', 'vh-3', 'vh-3', 'fh-1', '旧稿.txt', histBody3.indexOf('旧尾'), histBody3.indexOf('旧尾') + 2, '旧尾', '口语一点')

  // Seed pre-upgrade history recorded in agent_history (legacy submit, legacy builtin V2, legacy 9-tuple direct V3, legacy 22-field review, and a pre-upgrade ready job call-h-ready!)
  {
    const db = new DatabaseSync(baseDb)
    try {
      db.prepare("INSERT INTO tasks VALUES ('task-h','a','旧标题',?)").run(t0)
      db.prepare("INSERT INTO assistants VALUES ('task-h','writer',0)").run()
      db.prepare("INSERT INTO messages VALUES ('mh-v1','task-h','task-h','organize',?,NULL,'a','a',?)").run(histBody1, t0)
      db.prepare("INSERT INTO versions VALUES ('vh-1','task-h',NULL,1,'mh-v1',?)").run(histBody1)
      db.prepare("INSERT INTO files VALUES ('vh-1','fh-1','旧稿.txt','nh-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rch-v1','a','submit','kh-v1','task-h',NULL,'mh-v1','vh-1',?)").run(fp('sub', histBody1))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-h',?,'vh-1')").run(t0)

      // Historical builtin V2
      db.prepare("INSERT INTO messages VALUES ('mh-v2','task-h','task-h','revise','口语一点',NULL,'a','a',?)").run(t0 + 10)
      db.prepare("INSERT INTO messages VALUES ('mh-rep2','task-h','task-h','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 10)
      db.prepare("INSERT INTO versions VALUES ('vh-2','task-h','vh-1',2,'mh-v2',?)").run(histBody2)
      db.prepare("INSERT INTO files VALUES ('vh-2','fh-1','旧稿.txt','nh-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rch-v2','a','revise','kh-v2','task-h',NULL,'mh-v2','vh-2',?)").run(dHistBuiltin)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-h',?,'vh-2')").run(t0 + 10)
      db.prepare("INSERT INTO revision_jobs VALUES ('call-h-v2','a','kh-v2','task-h',NULL,?,0,?,'builtin','completed',NULL,'vh-1')").run(dHistBuiltin, t0 + 5)
      db.prepare("INSERT INTO revisions VALUES ('vh-2','vh-1',?,?,?,'mh-rep2','builtin','call-h-v2')").run(hStart, hEnd, '请于届时进行确认')

      // Historical 9-tuple direct V3
      db.prepare("INSERT INTO messages VALUES ('mh-v3','task-h','task-h','revise','改为计划支持离线使用',NULL,'a','a',?)").run(t0 + 20)
      db.prepare("INSERT INTO messages VALUES ('mh-rep3','task-h','task-h','reply','已修改选中处，另存为 V3。',NULL,'a','writer',?)").run(t0 + 20)
      db.prepare("INSERT INTO versions VALUES ('vh-3','task-h','vh-2',3,'mh-v3',?)").run(histBody3)
      db.prepare("INSERT INTO files VALUES ('vh-3','fh-1','旧稿.txt','nh-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rch-v3','a','revise','kh-v3','task-h',NULL,'mh-v3','vh-3',?)").run(dHistDirect)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-h',?,'vh-3')").run(t0 + 20)
      db.prepare("INSERT INTO revisions VALUES ('vh-3','vh-2',?,?,?,'mh-rep3','direct',NULL)").run(hdStart, hdEnd, offline)

      // Historical 22-field review (no agent_calls!)
      db.prepare("INSERT INTO messages VALUES ('nh-1','task-h','task-h','note',?,NULL,'a','a',?)").run(yesOffline, t0 + 25)
      db.prepare("INSERT INTO receipts VALUES ('rch-n1','a','note','kh-n1','task-h',NULL,'nh-1',NULL,?)").run(fp('task-h', yesOffline))
      const hScope = { kind: 'selection', start: hdStart, end: hdEnd, excerpt: offline }
      const dHistRev = fp('review', 'task-h', 'vh-2', 'fh-1', hScope, offline, '这句话属实吗？', ['nh-1'])
      db.prepare("INSERT INTO messages VALUES ('mh-rev','task-h','task-h','review','请复核 V2。',NULL,'a','a',?)").run(t0 + 30)
      db.prepare("INSERT INTO messages VALUES ('mh-rrep','task-h','task-h','review_reply','V2 复核记录可查看，原稿未改动。',NULL,'a','writer',?)").run(t0 + 30)
      db.prepare("INSERT INTO receipts VALUES ('rch-rev','a','review','kh-rev','task-h',NULL,'mh-rev',NULL,?)").run(dHistRev)
      db.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES ('revh-1','task-h','vh-2','fh-1',?,?,?,?,?,'supported','旧复核记录。','rch-rev','mh-rrep')`).run(
        JSON.stringify(hScope), '这句话属实吗？', offline, JSON.stringify(['nh-1']), '{"sourceGrantIds":[]}',
      )

      // Pre-upgrade pending model job (in agent_history kind='job')
      db.prepare("INSERT INTO revision_jobs VALUES ('call-h-ready','a','kh-ready','task-h',NULL,?,0,?,'model','ready','新尾','vh-3')").run(dHistPendingJob, t0 + 35)
      const s3 = sha('tok-a') + ':' + fp('task-h', 'vh-3', 'vh-3', 'fh-1', '旧稿.txt', histBody3.indexOf('旧尾'), histBody3.indexOf('旧尾') + 2, '旧尾') + ':' + sha('vh-3')
      db.prepare("INSERT INTO revision_previews VALUES ('prev-h-ready','a','kh-ready','task-h',NULL,?,0,'rewrite',?,?,?)").run(dHistPendingJob, s3, t0 + 600_000, fp('model', '新尾'))

      // Upgrade snapshot into agent_history + enable owner consent + issue new-format grants for schema-9 operations!
      db.exec("INSERT INTO agent_history SELECT 'receipt',id FROM receipts; INSERT INTO agent_history SELECT 'job',call_id FROM revision_jobs;")
      db.prepare("INSERT INTO agent_consent VALUES ('a','claude-code',1)").run()

      // Pre-issue delegated grants for new schema-9 operations (before taking baseline!)
      // 1. Delegated organize (submit) -> v1: grant
      const orgRawText = '原始整理输入文本'
      const orgReqDigest = sha(orgRawText)
      db.prepare("INSERT INTO grants VALUES ('g9-org','a','writer','submit','task-org',?,'k9-org',?,0)").run(
        t0 + 600_000, 'v1:' + fp('agent-network-v1', 'submit', orgReqDigest),
      )
      db.prepare("INSERT INTO approvals VALUES ('g9-org',0,'approved')").run()

      // 2. Save a fresh task-s9 using literal save (NO agent_calls!) so we can run continue, shorten, finalize, literal replace, model rewrite, review, ask!
      const s9Title = '原样标题'
      const s9Body1 = '新稿开场\n支持离线使用\n请于届时确认\n末尾'
      db.prepare("INSERT INTO tasks VALUES ('task-s9','a',?,?)").run(s9Title, t0 + 100)
      db.prepare("INSERT INTO assistants VALUES ('task-s9','writer',0)").run()
      db.prepare("INSERT INTO messages VALUES ('m9-v1','task-s9','task-s9','organize',?,NULL,'a','a',?)").run(s9Body1, t0 + 100)
      db.prepare("INSERT INTO versions VALUES ('v9-1','task-s9',NULL,1,'m9-v1',?)").run(s9Body1)
      db.prepare("INSERT INTO files VALUES ('v9-1','f9-1','新稿.txt','n9-0','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc9-v1','a','submit','k9-v1','task-s9',NULL,'m9-v1','v9-1',?)").run(fp('save', s9Title, s9Body1))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-s9',?,'v9-1')").run(t0 + 100)
      // Two notes for schema-9 review (verify order preservation [1, 0] and single-material conflict [0])
      db.prepare("INSERT INTO messages VALUES ('n9-a','task-s9','task-s9','note','资料A：支持离线使用，但某版本暂未开放',NULL,'a','a',?)").run(t0 + 110)
      db.prepare("INSERT INTO receipts VALUES ('rc9-na','a','note','k9-na','task-s9',NULL,'n9-a',NULL,?)").run(fp('task-s9', '资料A：支持离线使用，但某版本暂未开放'))
      db.prepare("INSERT INTO messages VALUES ('n9-b','task-s9','task-s9','note','资料B：确认支持离线使用',NULL,'a','a',?)").run(t0 + 111)
      db.prepare("INSERT INTO receipts VALUES ('rc9-nb','a','note','k9-nb','task-s9',NULL,'n9-b',NULL,?)").run(fp('task-s9', '资料B：确认支持离线使用'))

      // Pre-issue delegated grants for schema-9 continue (v1:), finalize (v1:), model rewrite (agent_grants), and review (agent_grants)!
      const dCont = fp('continue', 'task-s9', 'v9-1', 'f9-1', 'm9-v1', 'v9-1', '顺着续写一段')
      db.prepare("INSERT INTO grants VALUES ('g9-cont','a','writer','continue','task-s9',?,'k9-cont',?,0)").run(
        t0 + 600_000, 'v1:' + fp('agent-network-v1', 'continue', dCont),
      )
      db.prepare("INSERT INTO approvals VALUES ('g9-cont',0,'approved')").run()

      const s9Body2 = s9Body1 + '\n续写正文'
      const s9Body3 = '新稿开场\n支持离线使用\n精简版'
      const rwStart = s9Body3.indexOf(offline), rwEnd = rwStart + offline.length
      const dRw = fp('task-s9', 'v9-3', 'v9-3', 'f9-1', '新稿.txt', rwStart, rwEnd, offline, '说得更自然')
      db.prepare("INSERT INTO grants VALUES ('g9-rw','a','writer','revise','task-s9',?,'k9-rw',?,0)").run(t0 + 600_000, dRw)
      db.prepare("INSERT INTO approvals VALUES ('g9-rw',0,'approved')").run()
      db.prepare("INSERT INTO agent_grants VALUES ('g9-rw','rewrite')").run()

      const revScope = { kind: 'selection', start: rwStart, end: rwEnd, excerpt: offline }
      const dRevDel = fp('review', 'task-s9', 'v9-3', 'f9-1', revScope, offline, '结合两份资料看离线说明是否一致？', ['n9-a', 'n9-b'])
      db.prepare("INSERT INTO grants VALUES ('g9-rev','a','writer','review','task-s9',?,'k9-rev-del',?,0)").run(t0 + 600_000, dRevDel)
      db.prepare("INSERT INTO approvals VALUES ('g9-rev',0,'approved')").run()
      db.prepare("INSERT INTO agent_grants VALUES ('g9-rev','review')").run()
      db.prepare("INSERT INTO grants VALUES ('g9-rd','a','writer','review_draft','task-s9',?,NULL,?,0)").run(t0 + 600_000, fp('review_draft', 'task-s9', 'v9-3', 'f9-1'))
      db.prepare("INSERT INTO approvals VALUES ('g9-rd',0,'approved')").run()
      db.prepare("INSERT INTO grants VALUES ('g9-rs0','a','writer','review_source','task-s9',?,NULL,?,0)").run(t0 + 600_000, fp('review_source', 'task-s9', 'n9-a'))
      db.prepare("INSERT INTO approvals VALUES ('g9-rs0',0,'approved')").run()
      db.prepare("INSERT INTO grants VALUES ('g9-rs1','a','writer','review_source','task-s9',?,NULL,?,0)").run(t0 + 600_000, fp('review_source', 'task-s9', 'n9-b'))
      db.prepare("INSERT INTO approvals VALUES ('g9-rs1',0,'approved')").run()

      const dFin = fp('finalize', 'task-s9', 'v9-5', '定稿', 0)
      db.prepare("INSERT INTO grants VALUES ('g9-fin','a','writer','finalize','task-s9',?,'k9-fin',?,0)").run(
        t0 + 600_000, 'v1:' + fp('agent-network-v1', 'finalize', dFin),
      )
      db.prepare("INSERT INTO approvals VALUES ('g9-fin',0,'approved')").run()
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }

  const histBody4 = histBody3.slice(0, histBody3.indexOf('旧尾')) + '新尾'
  const histDeliveriesBefore = [
    {
      siteId: 'site-audit-test', receiptId: 'rch-v2', actor: 'a', taskId: 'task-h',
      baseVersionId: 'vh-1', expectedLatestVersionId: 'vh-1', fileId: 'fh-1',
      start: hStart, end: hEnd, number: 2, keyHash: sha('kh-v2'), inputHash: dHistBuiltin,
      versionId: 'vh-2', messageId: 'mh-v2', replyId: 'mh-rep2', engine: 'builtin',
      sourceBodyHash: sha(histBody1), bodyHash: sha(histBody2),
      filenameHash: sha('旧稿.txt'), noteHash: sha('keep'),
    },
  ]
  const histDeliveriesAfter = [
    ...histDeliveriesBefore,
    {
      siteId: 'site-audit-test', receiptId: 'rch-v4', actor: 'a', taskId: 'task-h',
      baseVersionId: 'vh-3', expectedLatestVersionId: 'vh-3', fileId: 'fh-1',
      start: histBody3.indexOf('旧尾'), end: histBody3.indexOf('旧尾') + 2, number: 4,
      keyHash: sha('kh-ready'), inputHash: dHistPendingJob,
      versionId: 'vh-4', messageId: 'mh-v4', replyId: 'mh-rep4', engine: 'model',
      sourceBodyHash: sha(histBody3), bodyHash: sha(histBody4),
      filenameHash: sha('旧稿.txt'), noteHash: sha('keep'),
    },
  ]
  const histDelivBeforeFile = join(dir, 's9-hist-before.jsonl')
  writeFileSync(histDelivBeforeFile, histDeliveriesBefore.map(r => JSON.stringify(r)).join('\n') + '\n')
  const histDelivAfterFile = join(dir, 's9-hist-after.jsonl')
  writeFileSync(histDelivAfterFile, histDeliveriesAfter.map(r => JSON.stringify(r)).join('\n') + '\n')

  // Without --legacy-deliveries, historical builtin MUST fail insufficient_evidence with redacted correlation IDs!
  const noHistDeliv = spawnSync(process.execPath, ['tests/b043-audit.ts', baseDb], { encoding: 'utf8' })
  assert.equal(noHistDeliv.status, 1)
  assert.match(noHistDeliv.stderr, /\(insufficient_evidence\)/u)
  assert.ok(noHistDeliv.stderr.includes('rch-v2') && !noHistDeliv.stderr.includes('"actor"'), 'must emit redacted per-row missing evidence without actor')

  const beforeSnap = audit(baseDb, undefined, { legacyDeliveries: histDelivBeforeFile })
  assert.equal(beforeSnap.schemaVersion, 9)
  assert.equal(beforeSnap.agentNetwork?.history.receiptCount, 5)
  assert.equal(beforeSnap.agentNetwork?.history.jobCount, 2)
  assert.deepEqual(beforeSnap.witnessedLegacyDeliveries, ['rch-v2'])
  // Historical pre-upgrade review keeps exact 22 fields (NO citations/contextDigest/outputDigest)
  assert.equal('citations' in beforeSnap.reviews[0]!, false)
  assert.equal('contextDigest' in beforeSnap.reviews[0]!, false)
  assert.equal('outputDigest' in beforeSnap.reviews[0]!, false)
  const beforeFile = join(dir, 's9-before.json')
  writeFileSync(beforeFile, JSON.stringify(beforeSnap))

  // Now commit new schema-9 operations + confirm pre-upgrade historyJobIds job + post-delivery consent disable!
  const afterDb = join(dir, 's9-after.sqlite')
  copyFileSync(baseDb, afterDb)
  const s9Body1 = '新稿开场\n支持离线使用\n请于届时确认\n末尾'
  const s9Body2 = s9Body1 + '\n续写正文'
  const s9Body3 = '新稿开场\n支持离线使用\n精简版'
  const rwStart = s9Body3.indexOf(offline), rwEnd = rwStart + offline.length
  const rwReplacement = '没网也能照常用'
  const s9Body4 = s9Body3.slice(0, rwStart) + rwReplacement + s9Body3.slice(rwEnd)
  const litStart = s9Body4.indexOf('精简版'), litEnd = litStart + 3
  const litText = ' 精简定稿\n附注 '
  const s9Body5 = s9Body4.slice(0, litStart) + litText + s9Body4.slice(litEnd)
  const dRw = fp('task-s9', 'v9-3', 'v9-3', 'f9-1', '新稿.txt', rwStart, rwEnd, offline, '说得更自然')
  const dLit = fp('task-s9', 'v9-4', 'v9-4', 'f9-1', '新稿.txt', litStart, litEnd, '精简版', litText, true)
  const revScope = { kind: 'selection', start: rwStart, end: rwEnd, excerpt: offline }
  const dRevDel = fp('review', 'task-s9', 'v9-3', 'f9-1', revScope, offline, '结合两份资料看离线说明是否一致？', ['n9-a', 'n9-b'])
  const dRevSingleConflict = fp('review', 'task-s9', 'v9-3', 'f9-1', { kind: 'whole', bodyDigest: sha(s9Body3) }, offline, '单份资料有冲突吗？', ['n9-a'])
  const dRevEmpty = fp('review', 'task-s9', 'v9-3', 'f9-1', revScope, offline, '没选资料怎么判？', [])

  {
    const db = new DatabaseSync(afterDb)
    try {
      // 1. Confirm pre-upgrade job call-h-ready (in agent_history kind='job') -> NO agent_calls needed!
      const histBody4 = histBody3.slice(0, histBody3.indexOf('旧尾')) + '新尾'
      db.prepare("DELETE FROM revision_previews WHERE id='prev-h-ready'").run()
      db.prepare("UPDATE revision_jobs SET state='completed',replacement=NULL WHERE call_id='call-h-ready'").run()
      db.prepare("INSERT INTO messages VALUES ('mh-v4','task-h','task-h','revise','口语一点',NULL,'a','a',?)").run(t0 + 200)
      db.prepare("INSERT INTO messages VALUES ('mh-rep4','task-h','task-h','reply','已修改选中处，另存为 V4。',NULL,'a','writer',?)").run(t0 + 200)
      db.prepare("INSERT INTO versions VALUES ('vh-4','task-h','vh-3',4,'mh-v4',?)").run(histBody4)
      db.prepare("INSERT INTO files VALUES ('vh-4','fh-1','旧稿.txt','nh-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rch-v4','a','revise','kh-ready','task-h',NULL,'mh-v4','vh-4',?)").run(dHistPendingJob)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-h',?,'vh-4')").run(t0 + 200)
      db.prepare("INSERT INTO revisions VALUES ('vh-4','vh-3',?,?,?,'mh-rep4','model','call-h-ready')").run(histBody3.indexOf('旧尾'), histBody3.indexOf('旧尾') + 2, '旧尾')

      // 2. Delegated organize (submit + agent_calls + v1: grant)
      const orgRawText = '原始整理输入文本'
      const orgTitle = '助手拟题'
      const orgBody = '助手整理后的成稿'
      db.prepare("INSERT INTO tasks VALUES ('task-org','a',?,?)").run(orgTitle, t0 + 210)
      db.prepare("INSERT INTO assistants VALUES ('task-org','writer',0)").run()
      db.prepare("INSERT INTO messages VALUES ('m9-org','task-org','task-org','organize',?,NULL,'a','writer',?)").run(orgRawText, t0 + 210)
      db.prepare("INSERT INTO versions VALUES ('v9-org1','task-org',NULL,1,'m9-org',?)").run(orgBody)
      db.prepare("INSERT INTO files VALUES ('v9-org1','f9-org','整理.txt','n9-org','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc9-org','writer','submit','k9-org','task-org','g9-org','m9-org','v9-org1',?)").run(sha(orgRawText))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-org',?,'v9-org1')").run(t0 + 210)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-org', 'a', 'writer', 'k9-org', 'organize', 'g9-org', sha(orgRawText),
        sha(JSON.stringify({ grantId: 'g9-org' })), sha('sess-w'), 0, 'claude-code', 1, t0 + 205,
        sha(JSON.stringify({ operation: 'organize', text: orgRawText })),
        sha(JSON.stringify({ title: orgTitle, body: orgBody })),
        null, 'rc9-org', 'completed', null, null, null,
      )

      // 3. Delegated continue (v9-1 -> v9-2) with DISTINCT delivered fileId f9-2 (verifying baseFileId!) + agent_calls + v1: grant + agent_approvals
      const dCont = fp('continue', 'task-s9', 'v9-1', 'f9-1', 'm9-v1', 'v9-1', '顺着续写一段')
      const contPrevId = '00000000-0000-4000-8000-000000000902'
      const contOut = sha(JSON.stringify({ body: s9Body2 }))
      const contCand = sha(JSON.stringify([
        'ac-cont', 'a', 'writer', 'continue', 'g9-cont', 0, 'k9-cont', dCont,
        sha('tok-w'), 'claude-code', 1, 'v9-1', 'v9-1', contPrevId, t0 + 600_000, contOut, sha(s9Body1), sha(s9Body2),
      ]))
      db.prepare("INSERT INTO messages VALUES ('m9-v2','task-s9','task-s9','continue','顺着续写一段',NULL,'a','writer',?)").run(t0 + 220)
      db.prepare("INSERT INTO messages VALUES ('m9-rep2','task-s9','task-s9','reply','已按要求续写，另存为 V2。',NULL,'a','writer',?)").run(t0 + 220)
      db.prepare("INSERT INTO versions VALUES ('v9-2','task-s9','v9-1',2,'m9-v2',?)").run(s9Body2)
      db.prepare("INSERT INTO files VALUES ('v9-2','f9-2','新稿.txt','n9-0','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc9-v2','writer','continue','k9-cont','task-s9','g9-cont','m9-v2','v9-2',?)").run(dCont)
      db.prepare("INSERT INTO draft_actions VALUES ('task-s9','v9-2','rc9-v2',NULL,'m9-rep2','v9-1')").run()
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-s9',?,'v9-2')").run(t0 + 220)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-cont', 'a', 'writer', 'k9-cont', 'continue', 'g9-cont', dCont,
        sha(JSON.stringify({ grantId: 'g9-cont' })), sha('tok-w'), 0, 'claude-code', 1, t0 + 215,
        sha(JSON.stringify({ operation: 'continue', body: s9Body1, instruction: '顺着续写一段' })),
        contOut,
        null, 'rc9-v2', 'completed', contPrevId, t0 + 600_000, null,
      )
      db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        contPrevId, 'ac-cont', 'v9-1', 'v9-1', '顺着续写一段', null, null, t0 + 600_000, contCand, 'approved', t0 + 218,
      )

      // 4. Owner shorten (v9-2 -> v9-3, authority_digest = sha('{}')!)
      const dShort = fp('shorten', 'task-s9', 'v9-2', '精简一点', null)
      db.prepare("INSERT INTO messages VALUES ('m9-v3','task-s9','task-s9','shorten','精简一点',NULL,'a','a',?)").run(t0 + 230)
      db.prepare("INSERT INTO messages VALUES ('m9-rep3','task-s9','task-s9','reply','已缩短文稿，另存为 V3。',NULL,'a','writer',?)").run(t0 + 230)
      db.prepare("INSERT INTO versions VALUES ('v9-3','task-s9','v9-2',3,'m9-v3',?)").run(s9Body3)
      db.prepare("INSERT INTO files VALUES ('v9-3','f9-1','新稿.txt','n9-0','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc9-v3','a','shorten','k9-short','task-s9',NULL,'m9-v3','v9-3',?)").run(dShort)
      db.prepare("INSERT INTO draft_actions VALUES ('task-s9','v9-3','rc9-v3',NULL,'m9-rep3',NULL)").run()
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-s9',?,'v9-3')").run(t0 + 230)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-short', 'a', 'a', 'k9-short', 'shorten', null, dShort,
        sha('{}'), sha('tok-a'), 0, 'claude-code', 1, t0 + 225,
        sha(JSON.stringify({ operation: 'shorten', body: s9Body2, instruction: '精简一点' })),
        sha(JSON.stringify({ body: s9Body3 })),
        null, 'rc9-v3', 'completed', null, null, null,
      )

      // 5. Delegated model rewrite (v9-3 -> v9-4) with same call_id in revision_jobs & agent_calls + agent_grants('rewrite') + agent_approvals
      const rwPrevId = '00000000-0000-4000-8000-000000000904'
      const rwRcId = '00000000-0000-8000-8000-000000000904'
      const rwOut = sha(JSON.stringify({ replacement: rwReplacement }))
      const rwCand = sha(JSON.stringify([
        'ac-rw', 'a', 'writer', 'rewrite', 'g9-rw', 0, 'k9-rw', dRw,
        sha('tok-w'), 'claude-code', 1, 'v9-3', 'v9-3', rwPrevId, t0 + 600_000, rwOut, sha(s9Body3), sha(s9Body4),
      ]))
      db.prepare("INSERT INTO messages VALUES ('m9-v4','task-s9','task-s9','revise','说得更自然',NULL,'a','writer',?)").run(t0 + 240)
      db.prepare("INSERT INTO messages VALUES ('m9-rep4','task-s9','task-s9','reply','已修改选中处，另存为 V4。',NULL,'a','writer',?)").run(t0 + 240)
      db.prepare("INSERT INTO versions VALUES ('v9-4','task-s9','v9-3',4,'m9-v4',?)").run(s9Body4)
      db.prepare("INSERT INTO files VALUES ('v9-4','f9-1','新稿.txt','n9-0','')").run()
      db.prepare("INSERT INTO receipts VALUES (?,'writer','revise','k9-rw','task-s9','g9-rw','m9-v4','v9-4',?)").run(rwRcId, dRw)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-s9',?,'v9-4')").run(t0 + 240)
      db.prepare("INSERT INTO revision_jobs VALUES ('ac-rw','writer','k9-rw','task-s9','g9-rw',?,0,?,'model','completed',NULL,'v9-3')").run(dRw, t0 + 235)
      db.prepare("INSERT INTO revisions VALUES ('v9-4','v9-3',?,?,?,'m9-rep4','model','ac-rw')").run(rwStart, rwEnd, offline)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-rw', 'a', 'writer', 'k9-rw', 'rewrite', 'g9-rw', dRw,
        sha(JSON.stringify({ grantId: 'g9-rw' })), sha('tok-w'), 0, 'claude-code', 1, t0 + 235,
        sha(JSON.stringify({ operation: 'rewrite', excerpt: offline, instruction: '说得更自然' })),
        rwOut,
        null, rwRcId, 'completed', null, null, null,
      )
      db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        rwPrevId, 'ac-rw', 'v9-3', 'v9-3', '说得更自然', rwStart, rwEnd, t0 + 600_000, rwCand, 'approved', t0 + 238,
      )

      // 6. Owner literal 10-tuple direct replace (v9-4 -> v9-5, NO agent_calls!)
      db.prepare("INSERT INTO messages VALUES ('m9-v5','task-s9','task-s9','revise',?,NULL,'a','a',?)").run(litText, t0 + 250)
      db.prepare("INSERT INTO messages VALUES ('m9-rep5','task-s9','task-s9','reply','已修改选中处，另存为 V5。',NULL,'a','writer',?)").run(t0 + 250)
      db.prepare("INSERT INTO versions VALUES ('v9-5','task-s9','v9-4',5,'m9-v5',?)").run(s9Body5)
      db.prepare("INSERT INTO files VALUES ('v9-5','f9-1','新稿.txt','n9-0','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc9-v5','a','revise','k9-lit','task-s9',NULL,'m9-v5','v9-5',?)").run(dLit)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-s9',?,'v9-5')").run(t0 + 250)
      db.prepare("INSERT INTO revisions VALUES ('v9-5','v9-4',?,?,?,'m9-rep5','direct',NULL)").run(litStart, litEnd, '精简版')

      // 7. Delegated finalize (v9-5, v1: grant, NO agent_calls!)
      const dFin = fp('finalize', 'task-s9', 'v9-5', '定稿', 0)
      db.prepare("INSERT INTO messages VALUES ('m9-fin','task-s9','task-s9','finalize','定稿',NULL,'a','writer',?)").run(t0 + 260)
      db.prepare("INSERT INTO messages VALUES ('m9-fin-rep','task-s9','task-s9','reply','已把 V5 标为定稿。',NULL,'a','writer',?)").run(t0 + 260)
      db.prepare("INSERT INTO receipts VALUES ('rc9-fin','writer','finalize','k9-fin','task-s9','g9-fin','m9-fin',NULL,?)").run(dFin)
      db.prepare("INSERT INTO draft_actions VALUES ('task-s9','v9-5','rc9-fin',1,'m9-fin-rep',NULL)").run()

      // 8. Three new schema-9 reviews:
      //    (a) Delegated selection with 2 notes, citations [1, 0] (assistant-given order preserved!)
      const authDel = JSON.stringify({ grantId: 'g9-rev', draftGrantId: 'g9-rd', sourceGrantIds: ['g9-rs0', 'g9-rs1'] })
      const ansDel = '综合两份资料：资料B支持，资料A有附加条件。'
      db.prepare("INSERT INTO messages VALUES ('m9-r1','task-s9','task-s9','review','请复核 V3。',NULL,'a','writer',?)").run(t0 + 270)
      db.prepare("INSERT INTO messages VALUES ('m9-rr1','task-s9','task-s9','review_reply','V3 复核记录可查看，原稿未改动。',NULL,'a','writer',?)").run(t0 + 270)
      db.prepare("INSERT INTO receipts VALUES ('rc9-r1','writer','review','k9-rev-del','task-s9','g9-rev','m9-r1',NULL,?)").run(dRevDel)
      db.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES ('rev9-1','task-s9','v9-3','f9-1',?,?,?,?,?,'conflict',?,'rc9-r1','m9-rr1')`).run(
        JSON.stringify(revScope), '结合两份资料看离线说明是否一致？', offline, JSON.stringify(['n9-a', 'n9-b']), authDel, ansDel,
      )
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-r1', 'a', 'writer', 'k9-rev-del', 'review', 'g9-rev', dRevDel,
        sha(authDel), sha('sess-w'), 0, 'claude-code', 1, t0 + 268,
        sha(JSON.stringify({ operation: 'review', excerpt: offline, focus: offline, question: '结合两份资料看离线说明是否一致？', materials: ['资料A：支持离线使用，但某版本暂未开放', '资料B：确认支持离线使用'] })),
        sha(JSON.stringify({ outcome: 'conflict', answer: ansDel, citations: [1, 0] })),
        '[1,0]', 'rc9-r1', 'completed', null, null, null,
      )

      //    (b) Owner whole-draft review with SINGLE material self-contradicting (outcome='conflict', citations=[0]!)
      const ansSingle = '单份资料A前后表述存在内部冲突。'
      db.prepare("INSERT INTO messages VALUES ('m9-r2','task-s9','task-s9','review','请复核 V3。',NULL,'a','a',?)").run(t0 + 280)
      db.prepare("INSERT INTO messages VALUES ('m9-rr2','task-s9','task-s9','review_reply','V3 复核记录可查看，原稿未改动。',NULL,'a','writer',?)").run(t0 + 280)
      db.prepare("INSERT INTO receipts VALUES ('rc9-r2','a','review','k9-rev-s','task-s9',NULL,'m9-r2',NULL,?)").run(dRevSingleConflict)
      db.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES ('rev9-2','task-s9','v9-3','f9-1',?,?,?,?,?,'conflict',?,'rc9-r2','m9-rr2')`).run(
        JSON.stringify({ kind: 'whole', bodyDigest: sha(s9Body3) }), '单份资料有冲突吗？', offline, JSON.stringify(['n9-a']), '{"sourceGrantIds":[]}', ansSingle,
      )
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-r2', 'a', 'a', 'k9-rev-s', 'review', null, dRevSingleConflict,
        sha('{"sourceGrantIds":[]}'), sha('sess-a'), 0, 'claude-code', 1, t0 + 278,
        sha(JSON.stringify({ operation: 'review', excerpt: s9Body3, focus: offline, question: '单份资料有冲突吗？', materials: ['资料A：支持离线使用，但某版本暂未开放'] })),
        sha(JSON.stringify({ outcome: 'conflict', answer: ansSingle, citations: [0] })),
        '[0]', 'rc9-r2', 'completed', null, null, null,
      )

      //    (c) Owner empty-materials review (outcome='unverified', citations=[])
      const ansEmpty = '未提供获准资料，无法核实。'
      db.prepare("INSERT INTO messages VALUES ('m9-r3','task-s9','task-s9','review','请复核 V3。',NULL,'a','a',?)").run(t0 + 290)
      db.prepare("INSERT INTO messages VALUES ('m9-rr3','task-s9','task-s9','review_reply','V3 复核记录可查看，原稿未改动。',NULL,'a','writer',?)").run(t0 + 290)
      db.prepare("INSERT INTO receipts VALUES ('rc9-r3','a','review','k9-rev-e','task-s9',NULL,'m9-r3',NULL,?)").run(dRevEmpty)
      db.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES ('rev9-3','task-s9','v9-3','f9-1',?,?,?,?,?,'unverified',?,'rc9-r3','m9-rr3')`).run(
        JSON.stringify(revScope), '没选资料怎么判？', offline, '[]', '{"sourceGrantIds":[]}', ansEmpty,
      )
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-r3', 'a', 'a', 'k9-rev-e', 'review', null, dRevEmpty,
        sha('{"sourceGrantIds":[]}'), sha('sess-a'), 0, 'claude-code', 1, t0 + 288,
        sha(JSON.stringify({ operation: 'review', excerpt: offline, focus: offline, question: '没选资料怎么判？', materials: [] })),
        sha(JSON.stringify({ outcome: 'unverified', answer: ansEmpty, citations: [] })),
        '[]', 'rc9-r3', 'completed', null, null, null,
      )

      // 9. Read-only ask agent_calls (receipt IS NULL, citations IS NULL, zero business writes!)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-ask', 'a', 'a', 'k9-ask', 'ask', null, fp('task-s9', 'v9-3', 'v9-3', 'f9-1', '新稿.txt', rwStart, rwEnd, offline, '这句什么意思'),
        sha('{}'), sha('sess-a'), 0, 'claude-code', 1, t0 + 295,
        sha(JSON.stringify({ operation: 'ask', excerpt: offline, instruction: '这句什么意思' })),
        sha(JSON.stringify({ answer: '指无网络时可运行。' })),
        null, null, 'completed', null, null, null,
      )

      // 10. Post-delivery consent disable (agent_id=NULL, generation=2) MUST keep historical completed calls valid!
      db.prepare("UPDATE agent_consent SET agent_id=NULL,generation=2 WHERE owner='a'").run()
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }

  // Verify standalone schema-9 audit with --legacy-deliveries passes 0 & leaks ZERO raw call_id / agent_id / session_digest!
  const okS9 = spawnSync(process.execPath, ['tests/b043-audit.ts', afterDb, '--legacy-deliveries', histDelivAfterFile], { encoding: 'utf8' })
  assert.equal(okS9.status, 0, okS9.stderr)
  for (const secret of ['ac-org', 'ac-r1', 'ac-ask', 'claude-code', 'sess-w', 'g9-rw', 'g9-rev']) {
    assert.equal(okS9.stdout.includes(secret), false, 'raw secret leaked: ' + secret)
  }
  const afterSnap = JSON.parse(okS9.stdout)
  // Verify exact 25-field new schema-9 reviews vs 22-field legacy review
  assert.equal(afterSnap.reviews.length, 4)
  assert.equal('citations' in afterSnap.reviews[0], false)
  assert.deepEqual(afterSnap.reviews[1].citations, [1, 0])
  assert.deepEqual(afterSnap.reviews[2].citations, [0])
  assert.deepEqual(afterSnap.reviews[3].citations, [])
  assert.match(afterSnap.reviews[1].contextDigest, /^[0-9a-f]{64}$/u)
  assert.match(afterSnap.reviews[1].outputDigest, /^[0-9a-f]{64}$/u)

  // Verify strict success.jsonl reconciliation on schema-9 (3 new 25-field reviews + 3 new edits: upgraded hist-job owner + delegated model rewrite with grantIdHash + owner literal direct)
  const s9Journal: Record<string, unknown>[] = [
    afterSnap.reviews[1],
    afterSnap.reviews[2],
    afterSnap.reviews[3],
    afterSnap.edits[2], // vh-4 owner
    { ...afterSnap.edits[3], grantIdHash: sha('g9-rw') }, // v9-4 delegated model rewrite
    afterSnap.edits[4], // v9-5 owner literal direct
  ]
  const s9JournalFile = join(dir, 's9-strict.jsonl')
  writeFileSync(s9JournalFile, s9Journal.map(r => JSON.stringify(r)).join('\n') + '\n')
  // Wait: delta() also checks versions/files/progress/receipts/messages; organize/continue/shorten/finalize added extra versions/finals,
  // so verify standalone + verifyAgentNetworkHistory via audit(afterDb, beforeSnap) without delta count conflict, AND verify reconcile on a pure review+revise slice!
  const pureSliceBefore = join(dir, 's9-slice-before.sqlite')
  copyFileSync(afterDb, pureSliceBefore)
  const sliceBeforeSnap = audit(pureSliceBefore, undefined, { legacyDeliveries: histDelivAfterFile })
  const sliceBeforeFile = join(dir, 's9-slice-before.json')
  writeFileSync(sliceBeforeFile, JSON.stringify(sliceBeforeSnap))
  const pureSliceAfter = join(dir, 's9-slice-after.sqlite')
  copyFileSync(pureSliceBefore, pureSliceAfter)
  {
    const db = new DatabaseSync(pureSliceAfter)
    try {
      const q2 = '再次确认支持离线使用'
      const dR4 = fp('review', 'task-s9', 'v9-3', 'f9-1', revScope, offline, q2, ['n9-b'])
      const ans4 = '资料B直接支持该说法。'
      db.prepare("UPDATE agent_consent SET agent_id='claude-code',generation=3 WHERE owner='a'").run()
      db.prepare("INSERT INTO messages VALUES ('m9-r4','task-s9','task-s9','review','请复核 V3。',NULL,'a','a',?)").run(t0 + 400)
      db.prepare("INSERT INTO messages VALUES ('m9-rr4','task-s9','task-s9','review_reply','V3 复核记录可查看，原稿未改动。',NULL,'a','writer',?)").run(t0 + 400)
      db.prepare("INSERT INTO receipts VALUES ('rc9-r4','a','review','k9-rev-4','task-s9',NULL,'m9-r4',NULL,?)").run(dR4)
      db.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES ('rev9-4','task-s9','v9-3','f9-1',?,?,?,?,?,'supported',?,'rc9-r4','m9-rr4')`).run(
        JSON.stringify(revScope), q2, offline, JSON.stringify(['n9-b']), '{"sourceGrantIds":[]}', ans4,
      )
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-r4', 'a', 'a', 'k9-rev-4', 'review', null, dR4,
        sha('{"sourceGrantIds":[]}'), sha('tok-a'), 0, 'claude-code', 3, t0 + 398,
        sha(JSON.stringify({ operation: 'review', excerpt: offline, focus: offline, question: q2, materials: ['资料B：确认支持离线使用'] })),
        sha(JSON.stringify({ outcome: 'supported', answer: ans4, citations: [0] })),
        '[0]', 'rc9-r4', 'completed', null, null, null,
      )
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }
  const sliceAfterSnap = audit(pureSliceAfter, undefined, { legacyDeliveries: histDelivAfterFile })
  const sliceJournalRow = sliceAfterSnap.reviews.at(-1)!
  const sliceJournalFile = join(dir, 's9-slice.jsonl')
  writeFileSync(sliceJournalFile, JSON.stringify(sliceJournalRow) + '\n')
  const sliceCli = spawnSync(process.execPath, ['tests/b043-audit.ts', pureSliceAfter, sliceBeforeFile, sliceJournalFile, '--legacy-deliveries', histDelivAfterFile], { encoding: 'utf8' })
  assert.equal(sliceCli.status, 0, sliceCli.stderr)
  assert.deepEqual(reconcile(sliceBeforeSnap, sliceAfterSnap, [sliceJournalRow]), [])

  // Omitting citations / contextDigest / outputDigest or mismatching outputDigest on new schema-9 review MUST fail audit_conflict!
  const { citations: _c, contextDigest: _cd, outputDigest: _od, ...strippedReviewRow } = sliceJournalRow as Record<string, unknown>
  assert.throws(() => reconcile(sliceBeforeSnap, sliceAfterSnap, [strippedReviewRow]), e => classifyAuditError(e) === 'audit_conflict')
  assert.throws(() => reconcile(sliceBeforeSnap, sliceAfterSnap, [{ ...sliceJournalRow, outputDigest: sha('wrong') }]), e => classifyAuditError(e) === 'audit_conflict')
  assert.throws(() => reconcile(sliceBeforeSnap, sliceAfterSnap, [{ ...sliceJournalRow, citations: [] }]), e => classifyAuditError(e) === 'audit_conflict')

  // Anti-spoofing & tampering faults on schema-9 (ALL MUST fail exit 1 audit_conflict!):
  const s9StandaloneFaults: readonly [string, (d: DatabaseSync) => void][] = [
    ['delete-review-agent-call', d => { d.prepare("DELETE FROM agent_calls WHERE call_id='ac-r1'").run() }],
    ['delete-rewrite-agent-call', d => { d.prepare("DELETE FROM agent_approvals WHERE call_id='ac-rw'").run(); d.prepare("DELETE FROM agent_calls WHERE call_id='ac-rw'").run() }],
    ['delete-organize-agent-call', d => { d.prepare("DELETE FROM agent_calls WHERE call_id='ac-org'").run() }],
    ['delete-continue-agent-call', d => { d.prepare("DELETE FROM agent_approvals WHERE call_id='ac-cont'").run(); d.prepare("DELETE FROM agent_calls WHERE call_id='ac-cont'").run() }],
    ['delete-shorten-agent-call', d => { d.prepare("DELETE FROM agent_calls WHERE call_id='ac-short'").run() }],
    ['new-direct-with-legacy-9tuple', d => {
      const d9 = fp('task-s9', 'v9-4', 'v9-4', 'f9-1', '新稿.txt', litStart, litEnd, '精简版', litText)
      d.prepare("UPDATE receipts SET request_digest=? WHERE id='rc9-v5'").run(d9)
    }],
    ['missing-agent-grants-review', d => { d.prepare("DELETE FROM agent_grants WHERE grant_id='g9-rev'").run() }],
    ['missing-agent-grants-rewrite', d => { d.prepare("DELETE FROM agent_grants WHERE grant_id='g9-rw'").run() }],
    ['missing-v1-prefix-submit-grant', d => {
      d.prepare("UPDATE grants SET source_digest=? WHERE id='g9-org'").run(fp('agent-network-v1', 'submit', sha('原始整理输入文本')))
    }],
    ['missing-v1-prefix-continue-grant', d => {
      const dCont = fp('continue', 'task-s9', 'v9-1', 'f9-1', 'm9-v1', 'v9-1', '顺着续写一段')
      d.prepare("UPDATE grants SET source_digest=? WHERE id='g9-cont'").run(fp('agent-network-v1', 'continue', dCont))
    }],
    ['missing-v1-prefix-finalize-grant', d => {
      d.prepare("UPDATE grants SET source_digest=? WHERE id='g9-fin'").run(fp('agent-network-v1', 'finalize', fp('finalize', 'task-s9', 'v9-5')))
    }],
    ['forged-citation-out-of-range', d => { d.prepare("UPDATE agent_calls SET citations='[2]' WHERE call_id='ac-r1'").run() }],
    ['forged-citation-duplicate', d => { d.prepare("UPDATE agent_calls SET citations='[0,0]' WHERE call_id='ac-r1'").run() }],
    ['forged-citation-empty-on-conflict', d => { d.prepare("UPDATE agent_calls SET citations='[]' WHERE call_id='ac-r1'").run() }],
    ['forged-citation-reordered-vs-output-digest', d => { d.prepare("UPDATE agent_calls SET citations='[0,1]' WHERE call_id='ac-r1'").run() }],
    ['tampered-review-context-digest', d => { d.prepare("UPDATE agent_calls SET context_digest=? WHERE call_id='ac-r1'").run(sha('fake')) }],
    ['tampered-rewrite-output-digest', d => { d.prepare("UPDATE agent_calls SET output_digest=? WHERE call_id='ac-rw'").run(sha('fake')) }],
    ['owner-authority-digest-null-instead-of-empty-obj', d => {
      d.prepare("UPDATE agent_calls SET authority_digest=? WHERE call_id='ac-short'").run(sha('{"grantId":null}'))
    }],
    ['ask-illegally-binds-receipt', d => {
      d.prepare("UPDATE agent_calls SET receipt='rc9-v1' WHERE call_id='ac-ask'").run()
    }],
    ['agent-history-dangling-receipt', d => {
      d.prepare("INSERT INTO agent_history VALUES ('receipt','nonexistent-rc')").run()
    }],
    ['new-builtin-not-in-history', d => {
      const bText = '请于届时进行确认'
      const body6 = s9Body5 + '\n' + bText
      const bs = s9Body5.length
      // Mutate rc9-v5 + v9-5 into a brand-new builtin job NOT in agent_history!
      const dBi = fp('task-s9', 'v9-4', 'v9-4', 'f9-1', '新稿.txt', litStart, litEnd, '精简版', '口语一点')
      d.prepare("INSERT INTO revision_jobs VALUES ('call-bad-bi','a','k9-lit','task-s9',NULL,?,0,?,'builtin','completed',NULL,'v9-4')").run(dBi, t0 + 245)
      d.prepare("UPDATE receipts SET request_digest=? WHERE id='rc9-v5'").run(dBi)
      d.prepare("UPDATE messages SET text='口语一点' WHERE id='m9-v5'").run()
      d.prepare("UPDATE revisions SET engine='builtin',call_id='call-bad-bi' WHERE version='v9-5'").run()
      void body6; void bs
    }],
  ]
  for (const [label, mutate] of s9StandaloneFaults) {
    const fDb = join(dir, 's9f-' + label + '.sqlite')
    copyFileSync(afterDb, fDb)
    const fd = new DatabaseSync(fDb)
    try { mutate(fd); fd.exec('PRAGMA wal_checkpoint(TRUNCATE)') } finally { fd.close() }
    const r = spawnSync(process.execPath, ['tests/b043-audit.ts', fDb, '--legacy-deliveries', histDelivAfterFile], { encoding: 'utf8' })
    assert.equal(r.status, 1, 's9 standalone fault ' + label + ' must fail')
    assert.match(r.stderr, /\(audit_conflict\)/u, 's9 standalone fault ' + label)
  }

  // Baseline anti-spoofing: disguising new schema-9 review as legacy by inserting into agent_history
  // AND deleting agent_calls, OR deleting an old entry from agent_history -> MUST fail baseline audit_conflict!
  const disguiseCopy = join(dir, 's9-disguise-new-as-legacy.sqlite')
  copyFileSync(pureSliceAfter, disguiseCopy)
  {
    const fd = new DatabaseSync(disguiseCopy)
    try {
      fd.prepare("DELETE FROM agent_calls WHERE call_id='ac-r4'").run()
      fd.prepare("INSERT INTO agent_history VALUES ('receipt','rc9-r4')").run()
      fd.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { fd.close() }
  }
  const rDisguise = spawnSync(process.execPath, ['tests/b043-audit.ts', disguiseCopy, sliceBeforeFile, sliceJournalFile, '--legacy-deliveries', histDelivAfterFile], { encoding: 'utf8' })
  assert.equal(rDisguise.status, 1)
  assert.match(rDisguise.stderr, /\(audit_conflict\)/u)

  const dropHistoryCopy = join(dir, 's9-drop-history.sqlite')
  copyFileSync(pureSliceAfter, dropHistoryCopy)
  {
    const fd = new DatabaseSync(dropHistoryCopy)
    try {
      fd.prepare("DELETE FROM agent_history WHERE kind='receipt' AND id='rch-rev'").run()
      fd.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { fd.close() }
  }
  const rDropHist = spawnSync(process.execPath, ['tests/b043-audit.ts', dropHistoryCopy, sliceBeforeFile, sliceJournalFile], { encoding: 'utf8' })
  assert.equal(rDropHist.status, 1)
  assert.match(rDropHist.stderr, /\(audit_conflict\)/u)
})
test('independent observer CLI · preview/job state accounting distinguishes pending, generating, unknown, unchanged, failed, cancelled, superseded and rejects faults', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-prev-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = join(dir, 'previews.sqlite')
  createLedgerDb(file, 8, [
    { focus: offline, question: '请问。资料是否支持这句话？', notes: [yesOffline], outcome: 'supported', answer: supportedAnswer('验证通过') },
  ])
  const t0 = 1_700_000_000_000
  const db = new DatabaseSync(file)
  try {
    const insertPreview = db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    const insertJob = db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    const add = (
      id: string,
      rKey: string,
      mode: 'replace' | 'rewrite',
      expires: number,
      valueDigest: string | null,
      jobState?: 'processing' | 'unknown' | 'ready' | 'failed',
      replacement: string | null = null,
    ) => {
      const reqDigest = fp('edit-req', rKey)
      insertPreview.run(id, 'a', rKey, 'task-0', null, reqDigest, 0, mode, sha('sess'), expires, valueDigest)
      if (jobState) {
        insertJob.run('call-' + id, 'a', rKey, 'task-0', null, reqDigest, 0, t0 + 50, 'model', jobState, replacement, 'ver-0')
      }
    }
    add('p-pending-replace', 'k-pend-r', 'replace', t0 + 60_000, fp('direct', '周六'))
    add('p-pending-rewrite', 'k-pend-w', 'rewrite', t0 + 60_000, fp('model', '没网也能用'), 'ready', '没网也能用')
    add('p-generating', 'k-gen', 'rewrite', t0 + 60_000, '', 'processing', null)
    add('p-unknown', 'k-unk', 'rewrite', t0 + 60_000, '', 'unknown', null)
    add('p-unchanged', 'k-unch', 'rewrite', 0, '', 'failed', null)
    add('p-failed', 'k-fail', 'rewrite', t0 + 60_000, '', 'failed', null)
    add('p-cancelled', 'k-canc', 'replace', t0 + 60_000, null)
    add('p-superseded-replace', 'k-sup-r', 'replace', -(t0 + 60_000), null)
    add('p-superseded-rewrite', 'k-sup-w', 'rewrite', -(t0 + 60_000), null, 'failed', null)
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally {
    db.close()
  }

  const clean = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(clean.status, 0, clean.stderr)
  const snap = JSON.parse(clean.stdout)
  assert.deepEqual(
    {
      pending: snap.previews.pending,
      generating: snap.previews.generating,
      unknown: snap.previews.unknown,
      unchanged: snap.previews.unchanged,
      failed: snap.previews.failed,
      cancelled: snap.previews.cancelled,
      superseded: snap.previews.superseded,
    },
    { pending: 2, generating: 1, unknown: 1, unchanged: 1, failed: 1, cancelled: 1, superseded: 2 },
  )

  const previewFaults: readonly [string, (db: DatabaseSync) => void][] = [
    ['empty-digest-with-ready-job', d => {
      d.prepare("UPDATE revision_jobs SET state='ready',replacement='x' WHERE call_id='call-p-generating'").run()
    }],
    ['zero-expiry-with-processing-job', d => {
      d.prepare("UPDATE revision_jobs SET state='processing' WHERE call_id='call-p-unchanged'").run()
    }],
    ['negative-expiry-on-pending-preview', d => {
      d.prepare("UPDATE revision_previews SET expires=-1 WHERE id='p-pending-replace'").run()
    }],
    ['replace-preview-with-empty-digest', d => {
      d.prepare("UPDATE revision_previews SET value_digest='' WHERE id='p-pending-replace'").run()
    }],
    ['empty-digest-without-job', d => {
      d.prepare("DELETE FROM revision_jobs WHERE call_id='call-p-failed'").run()
    }],
    ['superseded-preview-with-processing-job', d => {
      d.prepare("UPDATE revision_jobs SET state='processing' WHERE call_id='call-p-superseded-rewrite'").run()
    }],
    ['preview-coexists-with-delivered-revise-receipt', d => {
      d.prepare("INSERT INTO messages VALUES ('m-del','task-0','task-0','revise','改为周六',NULL,'a','a',?)").run(t0 + 200)
      d.prepare("INSERT INTO receipts VALUES ('rc-del','a','revise','k-pend-r','task-0',NULL,'m-del',NULL,?)").run(fp('d'))
    }],
  ]

  for (const [name, mutate] of previewFaults) {
    const copy = join(dir, 'pfault-' + name + '.sqlite')
    copyFileSync(file, copy)
    const d = new DatabaseSync(copy)
    try { mutate(d) } finally { d.close() }
    const run = spawnSync(process.execPath, ['tests/b043-audit.ts', copy], { encoding: 'utf8' })
    assert.equal(run.status, 1, 'preview fault ' + name + ' must be rejected')
    assert.match(run.stderr, /B04\.3 audit failed at line \d+/u, name)
  }
})

test('independent observer CLI · baseline reconcile enforces irreversible preview markers by (actor, keyHash), allows legal transitions, and preserves legacy baseline compatibility', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-prev-rec-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = join(dir, 'site.sqlite')
  createLedgerDb(file, 8, [
    { focus: offline, question: '请问。资料是否支持这句话？', notes: [yesOffline], outcome: 'supported', answer: supportedAnswer('验证通过') },
  ])
  const t0 = 1_700_000_000_000
  const db = new DatabaseSync(file)
  try {
    db.prepare("INSERT INTO identities VALUES ('b',?)").run(sha('tok-b'))
    db.prepare("INSERT INTO tasks VALUES ('task-b','b','B稿件',?)").run(t0)
    db.prepare("INSERT INTO assistants VALUES ('task-b','writer',0)").run()
    db.prepare("INSERT INTO messages VALUES ('m-b-0','task-b','task-b','organize','标题\n支持离线使用',NULL,'b','b',?)").run(t0)
    db.prepare("INSERT INTO versions VALUES ('ver-b-0','task-b',NULL,1,'m-b-0','标题\n支持离线使用')").run()
    db.prepare("INSERT INTO files VALUES ('ver-b-0','file-b-0','正文.txt','note-b-0','')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-b-0','b','submit','k-b-0','task-b',NULL,'m-b-0','ver-b-0',?)").run(fp('submit-b'))
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('b','task-b',?,'ver-b-0')").run(t0)
    const insP = db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    const insJ = db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    const add = (
      id: string,
      rKey: string,
      mode: 'replace' | 'rewrite',
      expires: number,
      valueDigest: string | null,
      jobState?: 'processing' | 'unknown' | 'ready' | 'failed',
      replacement: string | null = null,
    ) => {
      const reqDigest = fp('edit-req', rKey)
      insP.run(id, 'a', rKey, 'task-0', null, reqDigest, 0, mode, sha('sess'), expires, valueDigest)
      if (jobState) {
        insJ.run('call-' + id, 'a', rKey, 'task-0', null, reqDigest, 0, t0 + 50, 'model', jobState, replacement, 'ver-0')
      }
    }
    add('p-canc', 'k-canc', 'replace', t0 + 60_000, null)
    add('p-sup', 'k-sup', 'replace', -(t0 + 60_000), null)
    add('p-pend-confirm', 'k-pend-confirm', 'replace', t0 + 60_000, fp('direct', '周六'))
    add('p-pend-cancel', 'k-pend-cancel', 'replace', t0 + 60_000, fp('direct', '周日'))
    add('p-pend-expire', 'k-pend-expire', 'replace', t0 + 60_000, fp('direct', '周五'))
    add('p-pend-renew', 'k-pend-renew', 'replace', t0 + 60_000, fp('direct', '周四'))
    add('p-unch', 'k-unch', 'rewrite', 0, '', 'failed', null)
    add('p-unk', 'k-unk', 'rewrite', t0 + 60_000, '', 'unknown', null)
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally {
    db.close()
  }

  const beforeFile = join(dir, 'before.json')
  const emptyJournal = join(dir, 'empty.jsonl')
  const baseRun = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(baseRun.status, 0, baseRun.stderr)
  const beforeSnap = JSON.parse(baseRun.stdout)
  assert.equal(beforeSnap.previewRecords.length, 8)
  assert.ok(!baseRun.stdout.includes('k-canc'), 'raw request_key must never leak into snapshot')
  assert.ok(!baseRun.stdout.includes(sha('sess')), 'raw session_digest must never leak into snapshot')
  writeFileSync(beforeFile, baseRun.stdout)
  writeFileSync(emptyJournal, '')

  // 1. Clean cold reopen passes with baseline + empty journal
  const cleanRecheck = spawnSync(process.execPath, ['tests/b043-audit.ts', file, beforeFile, emptyJournal], { encoding: 'utf8' })
  assert.equal(cleanRecheck.status, 0, cleanRecheck.stderr)

  // 2. Legal state transitions after baseline (README line 500: expiry closes confirmation window
  //    while retaining row, request_key, cancellation marker, and session binding):
  //    - p-pend-cancel -> cancelled (same session_digest)
  //    - p-pend-expire -> expired window (positive past expires, row retained with same session_digest)
  //    - p-pend-renew -> renewed with new id, same binding, session_digest & value_digest
  //    - p-unch -> superseded (same session_digest)
  //    - p-unk -> pending (ready job, same session_digest)
  //    - new pending + new cancelled added
  //    - p-canc & p-sup preserved intact
  const legalCopy = join(dir, 'legal-transitions.sqlite')
  copyFileSync(file, legalCopy)
  const ldb = new DatabaseSync(legalCopy)
  try {
    ldb.prepare("UPDATE revision_previews SET value_digest=NULL WHERE id='p-pend-cancel'").run()
    ldb.prepare("UPDATE revision_previews SET expires=1 WHERE id='p-pend-expire'").run()
    ldb.prepare("UPDATE revision_previews SET id='p-pend-renew-v2',expires=? WHERE id='p-pend-renew'").run(t0 + 120_000)
    ldb.prepare("UPDATE revision_previews SET value_digest=NULL,expires=-1 WHERE id='p-unch'").run()
    ldb.prepare("UPDATE revision_jobs SET state='ready',replacement='更顺口' WHERE call_id='call-p-unk'").run()
    ldb.prepare("UPDATE revision_previews SET value_digest=? WHERE id='p-unk'").run(fp('model', '更顺口'))
    ldb.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-new-pend', 'a', 'k-new-pend', 'task-0', null, fp('edit-req', 'k-new-pend'), 0, 'replace', sha('sess2'), t0 + 90_000, fp('direct', '新句'),
    )
    ldb.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-new-canc', 'a', 'k-new-canc', 'task-0', null, fp('edit-req', 'k-new-canc'), 0, 'replace', sha('sess2'), t0 + 90_000, null,
    )
    ldb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally {
    ldb.close()
  }
  const legalRun = spawnSync(process.execPath, ['tests/b043-audit.ts', legalCopy, beforeFile, emptyJournal], { encoding: 'utf8' })
  assert.equal(legalRun.status, 0, legalRun.stderr)
  const legalSnap = JSON.parse(legalRun.stdout)
  assert.equal(legalSnap.previews.cancelled, 3)
  assert.equal(legalSnap.previews.superseded, 2)
  // Also verify library reconcile() directly accepts legal transitions when audit() ran without before
  reconcile(beforeSnap, audit(legalCopy), [])

  // 3. Fault injections against baseline MUST fail both CLI exit 1 and library reconcile()
  const baselineFaults: readonly [string, (d: DatabaseSync) => void][] = [
    ['drop-live-pending-without-delivery', d => {
      d.prepare("DELETE FROM revision_previews WHERE id='p-pend-confirm'").run()
    }],
    ['mutate-live-pending-session-binding', d => {
      d.prepare("UPDATE revision_previews SET session_digest=? WHERE id='p-pend-confirm'").run(sha('hijacked-sess'))
    }],
    ['mutate-cancelled-session-binding', d => {
      d.prepare("UPDATE revision_previews SET session_digest=? WHERE id='p-canc'").run(sha('hijacked-sess'))
    }],
    ['mutate-superseded-session-binding', d => {
      d.prepare("UPDATE revision_previews SET session_digest=? WHERE id='p-sup'").run(sha('hijacked-sess'))
    }],
    ['drop-failed-unchanged-row', d => {
      d.prepare("DELETE FROM revision_previews WHERE id='p-unch'").run()
    }],
    ['drop-cancelled', d => {
      d.prepare("DELETE FROM revision_previews WHERE id='p-canc'").run()
    }],
    ['flip-cancelled-to-superseded', d => {
      d.prepare("UPDATE revision_previews SET expires=-1 WHERE id='p-canc'").run()
    }],
    ['resurrect-cancelled-to-pending', d => {
      d.prepare("UPDATE revision_previews SET value_digest=? WHERE id='p-canc'").run(fp('direct', '复活'))
    }],
    ['replace-cancelled-different-key-same-count', d => {
      d.prepare("DELETE FROM revision_previews WHERE id='p-canc'").run()
      d.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        'p-fake-canc', 'a', 'k-fake-canc', 'task-0', null, fp('edit-req', 'k-canc'), 0, 'replace', sha('sess'), t0 + 60_000, null,
      )
    }],
    ['replace-cancelled-different-actor-same-count', d => {
      d.prepare("DELETE FROM revision_previews WHERE id='p-canc'").run()
      d.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        'p-canc', 'b', 'k-canc', 'task-b', null, fp('edit-req', 'k-canc'), 0, 'replace', sha('sess'), t0 + 60_000, null,
      )
    }],
    ['mutate-cancelled-id-same-key', d => {
      d.prepare("UPDATE revision_previews SET id='p-canc-mutated' WHERE id='p-canc'").run()
    }],
    ['mutate-cancelled-digest-same-key', d => {
      d.prepare("UPDATE revision_previews SET request_digest=? WHERE id='p-canc'").run(sha('mutated'))
    }],
    ['drop-superseded', d => {
      d.prepare("DELETE FROM revision_previews WHERE id='p-sup'").run()
    }],
    ['flip-superseded-to-cancelled', d => {
      d.prepare("UPDATE revision_previews SET expires=? WHERE id='p-sup'").run(t0 + 60_000)
    }],
    ['mutate-pending-value-digest-in-place', d => {
      d.prepare("UPDATE revision_previews SET value_digest=? WHERE id='p-pend-confirm'").run(fp('direct', '篡改'))
    }],
    ['regress-unknown-to-generating', d => {
      d.prepare("UPDATE revision_jobs SET state='processing' WHERE call_id='call-p-unk'").run()
    }],
  ]

  for (const [name, mutate] of baselineFaults) {
    const copy = join(dir, 'bfault-' + name + '.sqlite')
    copyFileSync(file, copy)
    const d = new DatabaseSync(copy)
    try { mutate(d) } finally { d.close() }
    const run = spawnSync(process.execPath, ['tests/b043-audit.ts', copy, beforeFile, emptyJournal], { encoding: 'utf8' })
    assert.equal(run.status, 1, 'baseline fault ' + name + ' must fail CLI')
    assert.match(run.stderr, /B04\.3 audit failed at line \d+/u, name)
    // Even if after was computed standalone without before, reconcile() MUST still reject it
    const standaloneAfter = audit(copy)
    assert.throws(() => reconcile(beforeSnap, standaloneAfter, []), name + ' must fail reconcile()')
  }

  // 4. Legacy baseline compatibility:
  //    (a) baseline without previewRecords but with previews.{cancelled,superseded} still catches drop & flip
  const legacyBefore = { ...beforeSnap }
  delete legacyBefore.previewRecords
  const legacyBeforeFile = join(dir, 'legacy-before.json')
  writeFileSync(legacyBeforeFile, JSON.stringify(legacyBefore))
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', file, legacyBeforeFile, emptyJournal], { encoding: 'utf8' }).status, 0)
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', join(dir, 'bfault-drop-cancelled.sqlite'), legacyBeforeFile, emptyJournal], { encoding: 'utf8' }).status, 1)
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', join(dir, 'bfault-flip-cancelled-to-superseded.sqlite'), legacyBeforeFile, emptyJournal], { encoding: 'utf8' }).status, 1)

  //    (b) older pre-superseded baseline with only previews.cancelled (sum of cancelled + superseded)
  const olderBefore = { ...legacyBefore, previews: { pending: 4, generating: 0, cancelled: 2, hash: beforeSnap.previews.hash } }
  const olderBeforeFile = join(dir, 'older-before.json')
  writeFileSync(olderBeforeFile, JSON.stringify(olderBefore))
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', file, olderBeforeFile, emptyJournal], { encoding: 'utf8' }).status, 0)
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', join(dir, 'bfault-drop-cancelled.sqlite'), olderBeforeFile, emptyJournal], { encoding: 'utf8' }).status, 1)

  //    (c) ancient schema-7 baseline without previews or previewRecords
  const v7File = join(dir, 'v7-base.sqlite')
  createLedgerDb(v7File, 7, [
    { focus: offline, question: '请问。资料是否支持这句话？', notes: [yesOffline], outcome: 'supported', answer: supportedAnswer('验证通过') },
  ])
  const ancientBefore = JSON.parse(spawnSync(process.execPath, ['tests/b043-audit.ts', v7File], { encoding: 'utf8' }).stdout)
  delete ancientBefore.previews
  delete ancientBefore.previewRecords
  delete ancientBefore.editGrants
  const ancientBeforeFile = join(dir, 'ancient-before.json')
  writeFileSync(ancientBeforeFile, JSON.stringify(ancientBefore))
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', v7File, ancientBeforeFile, emptyJournal], { encoding: 'utf8' }).status, 0)

  //    (d) legacy 2927fb20 baseline with previewRecords but without sessionBinding/editGrants/taskEpochs stays compatible
  const v2927Before = {
    ...beforeSnap,
    previewRecords: beforeSnap.previewRecords.map(({ sessionBinding: _sb, ...rest }: Record<string, unknown>) => rest),
  }
  delete v2927Before.editGrants
  delete v2927Before.taskEpochs
  const v2927BeforeFile = join(dir, 'v2927-before.json')
  writeFileSync(v2927BeforeFile, JSON.stringify(v2927Before))
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', file, v2927BeforeFile, emptyJournal], { encoding: 'utf8' }).status, 0)
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', join(dir, 'bfault-drop-live-pending-without-delivery.sqlite'), v2927BeforeFile, emptyJournal], { encoding: 'utf8' }).status, 1)
})

test('independent observer CLI · delegated revise rejects baseline-revoked and stale-epoch grants, preserves post-delivery revocation/switch, and enforces same-actor cross-op key exclusion', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-grant-key-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = join(dir, 'site.sqlite')
  createLedgerDb(file, 8, [
    { focus: offline, question: '请问。资料是否支持这句话？', notes: [yesOffline], outcome: 'supported', answer: supportedAnswer('验证通过') },
  ])
  const t0 = 1_700_000_000_000
  const db = new DatabaseSync(file)
  let editDigest = ''
  try {
    db.prepare("INSERT INTO identities VALUES ('b',?),('reader',?)").run(sha('tok-b'), sha('tok-r'))
    // Task assistant bumped through reader -> writer to epoch 2 before baseline
    db.prepare("UPDATE assistants SET helper='writer',epoch=2 WHERE task='task-0'").run()
    const body1 = String(db.prepare("SELECT body FROM versions WHERE id='ver-0'").get()!.body)
    const start = body1.lastIndexOf(offline)
    const end = start + offline.length
    editDigest = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', start, end, offline, '改为计划支持离线使用')
    // Issue g-old (already revoked at baseline, epoch 2), g-stale-epoch (not revoked, stale epoch 0 < 2), and g-valid (active, epoch 2)
    db.prepare('INSERT INTO grants VALUES (?,?,?,?,?,?,?,?,1)').run('g-old', 'a', 'writer', 'revise', 'task-0', t0 + 120_000, 'k-edit-1', editDigest)
    db.prepare("INSERT INTO approvals VALUES ('g-old',2,'approved')").run()
    db.prepare('INSERT INTO grants VALUES (?,?,?,?,?,?,?,?,0)').run('g-stale-epoch', 'a', 'writer', 'revise', 'task-0', t0 + 120_000, 'k-edit-1', editDigest)
    db.prepare("INSERT INTO approvals VALUES ('g-stale-epoch',0,'approved')").run()
    db.prepare('INSERT INTO grants VALUES (?,?,?,?,?,?,?,?,0)').run('g-valid', 'a', 'writer', 'revise', 'task-0', t0 + 120_000, 'k-edit-1', editDigest)
    db.prepare("INSERT INTO approvals VALUES ('g-valid',2,'approved')").run()
    // Cross-actor same request_key ('k-rev-0' already committed by 'a' as review on task-0; 'b' cancels preview on b's own task-b -> legal!)
    db.prepare("INSERT INTO tasks VALUES ('task-b','b','B稿件',?)").run(t0)
    db.prepare("INSERT INTO assistants VALUES ('task-b','writer',0)").run()
    db.prepare("INSERT INTO messages VALUES ('m-b-0','task-b','task-b','organize','标题\n支持离线使用',NULL,'b','b',?)").run(t0)
    db.prepare("INSERT INTO versions VALUES ('ver-b-0','task-b',NULL,1,'m-b-0','标题\n支持离线使用')").run()
    db.prepare("INSERT INTO files VALUES ('ver-b-0','file-b-0','正文.txt','note-b-0','')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-b-0','b','submit','k-b-0','task-b',NULL,'m-b-0','ver-b-0',?)").run(fp('submit-b'))
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('b','task-b',?,'ver-b-0')").run(t0)
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-other-actor-same-key', 'b', 'k-rev-0', 'task-b', null, fp('other'), 0, 'replace', sha('sess-b'), t0 + 60_000, null,
    )
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally {
    db.close()
  }

  const beforeFile = join(dir, 'before.json')
  const baseRun = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(baseRun.status, 0, baseRun.stderr)
  const beforeSnap = JSON.parse(baseRun.stdout)
  assert.equal(beforeSnap.taskEpochs['task-0'], 2)
  assert.ok(!baseRun.stdout.includes('g-valid'), 'raw grant_id must never leak')
  writeFileSync(beforeFile, baseRun.stdout)

  // Commit valid delegated revise edit using g-valid (epoch 2)
  const deliveredCopy = join(dir, 'delivered.sqlite')
  copyFileSync(file, deliveredCopy)
  const ddb = new DatabaseSync(deliveredCopy)
  try {
    const body1 = String(ddb.prepare("SELECT body FROM versions WHERE id='ver-0'").get()!.body)
    const start = body1.lastIndexOf(offline)
    const end = start + offline.length
    const body2 = body1.slice(0, start) + '计划支持离线使用' + body1.slice(end)
    ddb.prepare("INSERT INTO messages VALUES ('m-edit-1','task-0','task-0','revise','改为计划支持离线使用',NULL,'a','writer',?)").run(t0 + 200)
    ddb.prepare("INSERT INTO messages VALUES ('m-rep-edit-1','task-0','task-0','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 200)
    ddb.prepare("INSERT INTO versions VALUES ('ver-2','task-0','ver-0',2,'m-edit-1',?)").run(body2)
    ddb.prepare("INSERT INTO files VALUES ('ver-2','file-0','正文.txt','note-f','keep')").run()
    ddb.prepare("INSERT INTO receipts VALUES ('rc-edit-1','writer','revise','k-edit-1','task-0','g-valid','m-edit-1','ver-2',?)").run(editDigest)
    ddb.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2')").run(t0 + 200)
    ddb.prepare("INSERT INTO revisions VALUES ('ver-2','ver-0',?,?,?,'m-rep-edit-1','direct',NULL)").run(start, end, offline)
    ddb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally {
    ddb.close()
  }

  const okSnap = audit(deliveredCopy)
  const delegatedEditEntry = { ...okSnap.edits[0]!, grantIdHash: sha('g-valid') }
  const editJournal = join(dir, 'edit.jsonl')
  const legacyEditJournal = join(dir, 'edit-legacy.jsonl')
  writeFileSync(editJournal, JSON.stringify(delegatedEditEntry) + '\n')
  writeFileSync(legacyEditJournal, JSON.stringify(okSnap.edits[0]) + '\n')
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', deliveredCopy, beforeFile, editJournal], { encoding: 'utf8' }).status, 0)
  // Default strict rejects omitted grantIdHash on delegated revise as insufficient_evidence;
  // explicit --legacy-journal proves unique baseline grant (g-old revoked, g-stale-epoch stale).
  const strictMissing = spawnSync(process.execPath, ['tests/b043-audit.ts', deliveredCopy, beforeFile, legacyEditJournal], { encoding: 'utf8' })
  assert.equal(strictMissing.status, 1)
  assert.match(strictMissing.stderr, /\(insufficient_evidence\)/u)
  const legacyUnique = spawnSync(process.execPath, ['tests/b043-audit.ts', deliveredCopy, beforeFile, legacyEditJournal, '--legacy-journal'], { encoding: 'utf8' })
  assert.equal(legacyUnique.status, 0, legacyUnique.stderr)
  assert.deepEqual(JSON.parse(legacyUnique.stdout).legacyJournalProvenance, [
    { receiptId: 'rc-edit-1', basis: 'baseline_unique_grant' },
  ])

  // Positive 1: revoking g-valid AFTER legal delivery (recorded in journal) MUST stay valid
  const postRevokeCopy = join(dir, 'post-revoke.sqlite')
  copyFileSync(deliveredCopy, postRevokeCopy)
  const prdb = new DatabaseSync(postRevokeCopy)
  try {
    prdb.prepare("UPDATE grants SET revoked=1 WHERE id='g-valid'").run()
    prdb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { prdb.close() }
  const postRevokeJournal = join(dir, 'post-revoke.jsonl')
  writeFileSync(postRevokeJournal, JSON.stringify(delegatedEditEntry) + '\n' + JSON.stringify({ revoked: sha('g-valid') }) + '\n')
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', postRevokeCopy, beforeFile, postRevokeJournal], { encoding: 'utf8' }).status, 0)

  // Positive 2: switching assistant AFTER legal delivery (epoch 2 -> 3) preserves valid historical edit
  const postSwitchCopy = join(dir, 'post-switch.sqlite')
  copyFileSync(deliveredCopy, postSwitchCopy)
  const psdb = new DatabaseSync(postSwitchCopy)
  try {
    psdb.prepare("UPDATE assistants SET helper='reader',epoch=3 WHERE task='task-0'").run()
    psdb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { psdb.close() }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', postSwitchCopy], { encoding: 'utf8' }).status, 0)

  // Fault 1: switching added revise receipt to baseline-revoked grant g-old MUST fail exit 1 (audit_conflict)
  const revokedGrantFault = join(dir, 'fault-revoked-grant.sqlite')
  copyFileSync(deliveredCopy, revokedGrantFault)
  const rgdb = new DatabaseSync(revokedGrantFault)
  try {
    rgdb.prepare("UPDATE receipts SET grant_id='g-old' WHERE id='rc-edit-1'").run()
    rgdb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { rgdb.close() }
  const rgRun = spawnSync(process.execPath, ['tests/b043-audit.ts', revokedGrantFault, beforeFile, editJournal], { encoding: 'utf8' })
  assert.equal(rgRun.status, 1, 'revoked grant on added revise receipt must fail')
  assert.match(rgRun.stderr, /\(audit_conflict\)/u)
  assert.throws(() => reconcile(beforeSnap, audit(revokedGrantFault), [delegatedEditEntry]))

  // Fault 2: switching added revise receipt to stale-epoch grant g-stale-epoch (epoch 0 < baseline 2) MUST fail exit 1 (audit_conflict)
  const staleEpochFault = join(dir, 'fault-stale-epoch.sqlite')
  copyFileSync(deliveredCopy, staleEpochFault)
  const sedb = new DatabaseSync(staleEpochFault)
  try {
    sedb.prepare("UPDATE receipts SET grant_id='g-stale-epoch' WHERE id='rc-edit-1'").run()
    sedb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { sedb.close() }
  const seRun = spawnSync(process.execPath, ['tests/b043-audit.ts', staleEpochFault, beforeFile, editJournal], { encoding: 'utf8' })
  assert.equal(seRun.status, 1, 'stale-epoch grant on added revise receipt must fail')
  assert.match(seRun.stderr, /\(audit_conflict\)/u)
  assert.throws(() => reconcile(beforeSnap, audit(staleEpochFault), [delegatedEditEntry]))
  // Even with legacy baseline lacking taskEpochs, max grant epoch in before.grants (2) still rejects epoch 0
  const legacyNoEpochs = { ...beforeSnap }
  delete legacyNoEpochs.taskEpochs
  delete legacyNoEpochs.editGrants
  assert.throws(() => reconcile(legacyNoEpochs, audit(staleEpochFault), [delegatedEditEntry]))

  // Fault 3: same-actor cross-op collision (actor 'a' preview using committed review key 'k-rev-0') MUST fail standalone AND reconcile
  const crossOpFault = join(dir, 'fault-cross-op.sqlite')
  copyFileSync(file, crossOpFault)
  const codb = new DatabaseSync(crossOpFault)
  try {
    codb.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-collide-review', 'a', 'k-rev-0', 'task-0', null, fp('collide'), 0, 'replace', sha('sess-a'), t0 + 60_000, null,
    )
    codb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { codb.close() }
  const coStandalone = spawnSync(process.execPath, ['tests/b043-audit.ts', crossOpFault], { encoding: 'utf8' })
  assert.equal(coStandalone.status, 1, 'same-actor cross-op preview/receipt collision must fail standalone')
  const emptyJ = join(dir, 'empty.jsonl')
  writeFileSync(emptyJ, '')
  const coReconcile = spawnSync(process.execPath, ['tests/b043-audit.ts', crossOpFault, beforeFile, emptyJ], { encoding: 'utf8' })
  assert.equal(coReconcile.status, 1, 'same-actor cross-op preview/receipt collision must fail reconcile')

  // Faults 4-7: revision reply text/author/date tampering + foreign preview actor without grant MUST all fail standalone AND reconcile
  const replyFaults: readonly [string, string, (d: DatabaseSync) => void, string][] = [
    ['reply-text', deliveredCopy, d => { d.prepare("UPDATE messages SET text='交付成稿 V800。' WHERE id='m-rep-edit-1'").run() }, editJournal],
    ['reply-author', deliveredCopy, d => { d.prepare("UPDATE messages SET author='b' WHERE id='m-rep-edit-1'").run() }, editJournal],
    ['reply-date', deliveredCopy, d => { d.prepare("UPDATE messages SET created=created+1 WHERE id='m-rep-edit-1'").run() }, editJournal],
    ['foreign-marker', file, d => {
      d.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        'p-foreign-actor', 'b', 'k-foreign-1', 'task-0', null, fp('foreign'), 0, 'replace', sha('sess-b'), t0 + 60_000, null,
      )
    }, emptyJ],
  ]
  for (const [label, srcDb, mutate, jPath] of replyFaults) {
    const fDb = join(dir, 'fault-' + label + '.sqlite')
    copyFileSync(srcDb, fDb)
    const fd = new DatabaseSync(fDb)
    try {
      mutate(fd)
      fd.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { fd.close() }
    assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', fDb], { encoding: 'utf8' }).status, 1, label + ' must fail standalone')
    assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', fDb, beforeFile, jPath], { encoding: 'utf8' }).status, 1, label + ' must fail reconcile')
  }
})

test('independent observer CLI · optional STRICT revision_recovery provenance validates unclaimed, stale-head, first-binding, delivery, and rejects tampering', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-recovery-prov-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = join(dir, 'site.sqlite')
  createLedgerDb(file, 8, [
    { focus: offline, question: '请问。资料是否支持这句话？', notes: [yesOffline], outcome: 'supported', answer: supportedAnswer('验证通过') },
  ])
  const t0 = 1_700_000_000_000
  const db = new DatabaseSync(file)
  let body1 = '', start = 0, end = 0, ownerDigest = '', helperDigest = '', staleDigest = ''
  try {
    db.prepare("INSERT INTO identities VALUES ('b',?)").run(sha('tok-b'))
    db.prepare("INSERT INTO tasks VALUES ('task-b','b','B任务',?)").run(t0)
    db.prepare("INSERT INTO assistants VALUES ('task-b','writer',0)").run()
    db.prepare("INSERT INTO messages VALUES ('m-b-0','task-b','task-b','organize','标题\n支持离线使用',NULL,'b','b',?)").run(t0)
    db.prepare("INSERT INTO versions VALUES ('ver-b-0','task-b',NULL,1,'m-b-0','标题\n支持离线使用')").run()
    db.prepare("INSERT INTO files VALUES ('ver-b-0','file-b-0','正文.txt','note-b-0','')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-b-0','b','submit','k-b-0','task-b',NULL,'m-b-0','ver-b-0',?)").run(fp('submit-b'))
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('b','task-b',?,'ver-b-0')").run(t0)

    body1 = String(db.prepare("SELECT body FROM versions WHERE id='ver-0'").get()!.body)
    start = body1.lastIndexOf(offline)
    end = start + offline.length
    // Add V2 so V1 ('ver-0') becomes a valid historical stale head (< V2)
    const body2 = body1.slice(0, start) + '离线可用' + body1.slice(end)
    const dV2 = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', start, end, offline, '改为离线可用')
    db.prepare("INSERT INTO messages VALUES ('m-v2','task-0','task-0','revise','改为离线可用',NULL,'a','a',?)").run(t0 + 50)
    db.prepare("INSERT INTO messages VALUES ('m-rep-v2','task-0','task-0','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 50)
    db.prepare("INSERT INTO versions VALUES ('ver-2','task-0','ver-0',2,'m-v2',?)").run(body2)
    db.prepare("INSERT INTO files VALUES ('ver-2','file-0','正文.txt','note-f','keep')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-v2','a','revise','k-v2','task-0',NULL,'m-v2','ver-2',?)").run(dV2)
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2')").run(t0 + 50)
    db.prepare("INSERT INTO revisions VALUES ('ver-2','ver-0',?,?,?,'m-rep-v2','direct',NULL)").run(start, end, offline)

    const start2 = body2.indexOf('离线可用')
    const end2 = start2 + 4
    ownerDigest = fp('task-0', 'ver-2', 'ver-2', 'file-0', '正文.txt', start2, end2, '离线可用', '口语一点')
    helperDigest = fp('task-0', 'ver-2', 'ver-2', 'file-0', '正文.txt', start2, end2, '离线可用', '更顺口')
    staleDigest = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', start, end, offline, '旧头版改写')

    db.prepare('INSERT INTO grants VALUES (?,?,?,?,?,?,?,?,0)').run('g-rec-h', 'a', 'writer', 'revise', 'task-0', t0 + 120_000, 'k-rec-h', helperDigest)
    db.prepare("INSERT INTO approvals VALUES ('g-rec-h',0,'approved')").run()

    db.exec(`CREATE TABLE revision_recovery (
      call_id TEXT PRIMARY KEY REFERENCES revision_jobs,
      source_schema INTEGER NOT NULL CHECK(source_schema IN (6,7)),
      binding TEXT NOT NULL
    ) STRICT`)

    // 1. Owner ready job migrated from schema 7 (unclaimed, no preview)
    db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-rec-owner', 'a', 'k-rec-o', 'task-0', null, ownerDigest, 0, t0 + 100, 'model', 'ready', '支持离线操作', 'ver-2',
    )
    db.prepare('INSERT INTO revision_recovery VALUES (?,?,?)').run(
      'c-rec-owner', 7, fp(7, 'c-rec-owner', 'a', 'k-rec-o', 'task-0', null, ownerDigest, 0, t0 + 100, 'model', 'ver-2', 'ready', '支持离线操作'),
    )
    // 2. Delegated unknown job migrated from schema 6 (unclaimed, no preview)
    db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-rec-helper', 'writer', 'k-rec-h', 'task-0', 'g-rec-h', helperDigest, 0, t0 + 110, 'model', 'unknown', null, 'ver-2',
    )
    db.prepare('INSERT INTO revision_recovery VALUES (?,?,?)').run(
      'c-rec-helper', 6, fp(6, 'c-rec-helper', 'writer', 'k-rec-h', 'task-0', 'g-rec-h', helperDigest, 0, t0 + 110, 'model', 'ver-2', 'unknown', null),
    )
    // 3. Valid historical stale-head recovery row (expected='ver-0' while task head is already 'ver-2')
    db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-rec-stale', 'a', 'k-rec-s', 'task-0', null, staleDigest, 0, t0 + 40, 'model', 'unknown', null, 'ver-0',
    )
    db.prepare('INSERT INTO revision_recovery VALUES (?,?,?)').run(
      'c-rec-stale', 7, fp(7, 'c-rec-stale', 'a', 'k-rec-s', 'task-0', null, staleDigest, 0, t0 + 40, 'model', 'ver-0', 'unknown', null),
    )
    // 4. Ineligible pre-v6 job with expected=NULL kept outside revision_recovery -> preserved without crashing single-snapshot
    db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-ineligible-v4', 'a', 'k-inelig-v4', 'task-0', null, fp('v4-legacy'), 0, t0 + 10, 'model', 'unknown', null, null,
    )
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally {
    db.close()
  }

  const baseRun = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(baseRun.status, 0, baseRun.stderr)
  const beforeSnap = JSON.parse(baseRun.stdout)
  assert.equal(beforeSnap.recovery.present, true)
  assert.equal(beforeSnap.recovery.count, 3)
  assert.ok(!baseRun.stdout.includes('c-rec-owner'), 'raw call_id must never leak')
  const beforeFile = join(dir, 'before.json')
  const emptyJ = join(dir, 'empty.jsonl')
  writeFileSync(beforeFile, baseRun.stdout)
  writeFileSync(emptyJ, '')

  // Positive 1: legal first-binding of owner ready job -> consume recovery row + create pending rewrite preview atomically
  const claimedCopy = join(dir, 'claimed.sqlite')
  copyFileSync(file, claimedCopy)
  const cdb = new DatabaseSync(claimedCopy)
  try {
    cdb.prepare("DELETE FROM revision_recovery WHERE call_id='c-rec-owner'").run()
    cdb.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-claimed-o', 'a', 'k-rec-o', 'task-0', null, ownerDigest, 0, 'rewrite', sha('sess-a'), t0 + 60_000, fp('model', '支持离线操作'),
    )
    cdb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { cdb.close() }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', claimedCopy, beforeFile, emptyJ], { encoding: 'utf8' }).status, 0)

  // Positive 2: legal claim + confirm delivery of owner job using original call_id within baseline window
  const deliveredCopy = join(dir, 'delivered-rec.sqlite')
  copyFileSync(file, deliveredCopy)
  let drBody2 = '', drBody3 = '', drS2 = 0, drE2 = 0
  const drdb = new DatabaseSync(deliveredCopy)
  try {
    drBody2 = String(drdb.prepare("SELECT body FROM versions WHERE id='ver-2'").get()!.body)
    drS2 = drBody2.indexOf('离线可用')
    drE2 = drS2 + 4
    drBody3 = drBody2.slice(0, drS2) + '支持离线操作' + drBody2.slice(drE2)
    drdb.prepare("DELETE FROM revision_recovery WHERE call_id='c-rec-owner'").run()
    drdb.prepare("UPDATE revision_jobs SET state='completed',replacement=NULL WHERE call_id='c-rec-owner'").run()
    drdb.prepare("INSERT INTO messages VALUES ('m-v3','task-0','task-0','revise','口语一点',NULL,'a','a',?)").run(t0 + 200)
    drdb.prepare("INSERT INTO messages VALUES ('m-rep-v3','task-0','task-0','reply','已修改选中处，另存为 V3。',NULL,'a','writer',?)").run(t0 + 200)
    drdb.prepare("INSERT INTO versions VALUES ('ver-3','task-0','ver-2',3,'m-v3',?)").run(drBody3)
    drdb.prepare("INSERT INTO files VALUES ('ver-3','file-0','正文.txt','note-f','keep')").run()
    drdb.prepare("INSERT INTO receipts VALUES ('rc-v3','a','revise','k-rec-o','task-0',NULL,'m-v3','ver-3',?)").run(ownerDigest)
    drdb.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-3')").run(t0 + 200)
    drdb.prepare("INSERT INTO revisions VALUES ('ver-3','ver-2',?,?,?,'m-rep-v3','model','c-rec-owner')").run(drS2, drE2, '离线可用')
    drdb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { drdb.close() }
  const drJournalRow = {
    actor: 'a', taskId: 'task-0', baseVersionId: 'ver-2', expectedLatestVersionId: 'ver-2',
    fileId: 'file-0', start: drS2, end: drE2, number: 3, keyHash: sha('k-rec-o'),
    inputHash: ownerDigest, versionId: 'ver-3', messageId: 'm-v3', replyId: 'm-rep-v3',
    receiptId: 'rc-v3', bodyHash: sha(drBody3),
  }
  const drJournal = join(dir, 'delivered-rec.jsonl')
  writeFileSync(drJournal, JSON.stringify(drJournalRow) + '\n')
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', deliveredCopy, beforeFile, drJournal], { encoding: 'utf8' }).status, 0)

  // Faults: single-snapshot & baseline tampering on revision_recovery MUST all exit 1
  const recFaults: readonly [string, string, (d: DatabaseSync) => void, boolean][] = [
    ['lost-recovery-row', file, d => { d.prepare("DELETE FROM revision_recovery WHERE call_id='c-rec-owner'").run() }, true],
    ['bad-binding', file, d => { d.prepare("UPDATE revision_recovery SET binding='deadbeef' WHERE call_id='c-rec-owner'").run() }, false],
    ['coexist-preview', file, d => {
      d.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        'p-dup-rec', 'a', 'k-rec-o', 'task-0', null, ownerDigest, 0, 'rewrite', sha('sess-a'), t0 + 60_000, fp('model', '支持离线操作'),
      )
    }, false],
    ['terminal-failed-in-recovery', file, d => {
      d.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id='c-rec-owner'").run()
      d.prepare('UPDATE revision_recovery SET binding=? WHERE call_id=?').run(
        fp(7, 'c-rec-owner', 'a', 'k-rec-o', 'task-0', null, ownerDigest, 0, t0 + 100, 'model', 'ver-2', 'failed', null),
        'c-rec-owner',
      )
    }, false],
    ['missing-expected-in-recovery', file, d => {
      d.prepare('INSERT INTO revision_recovery VALUES (?,?,?)').run(
        'c-ineligible-v4', 7, fp(7, 'c-ineligible-v4', 'a', 'k-inelig-v4', 'task-0', null, fp('v4-legacy'), 0, t0 + 10, 'model', null, 'unknown', null),
      )
    }, false],
    ['wrong-task-expected-in-recovery', file, d => {
      d.prepare("UPDATE revision_jobs SET expected='ver-b-0' WHERE call_id='c-rec-stale'").run()
      d.prepare('UPDATE revision_recovery SET binding=? WHERE call_id=?').run(
        fp(7, 'c-rec-stale', 'a', 'k-rec-s', 'task-0', null, staleDigest, 0, t0 + 40, 'model', 'ver-b-0', 'unknown', null),
        'c-rec-stale',
      )
    }, false],
    ['new-recovery-row-after-v8-baseline', file, d => {
      const nd = fp('task-0', 'ver-2', 'ver-2', 'file-0', '正文.txt', 0, 1, 'x', 'y')
      d.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c-new-after', 'a', 'k-new-after', 'task-0', null, nd, 0, t0 + 300, 'model', 'unknown', null, 'ver-2',
      )
      d.prepare('INSERT INTO revision_recovery VALUES (?,?,?)').run(
        'c-new-after', 7, fp(7, 'c-new-after', 'a', 'k-new-after', 'task-0', null, nd, 0, t0 + 300, 'model', 'ver-2', 'unknown', null),
      )
    }, true],
    ['modern-v8-null-expected-completed', deliveredCopy, d => {
      d.prepare("UPDATE revision_jobs SET expected=NULL WHERE call_id='c-rec-owner'").run()
    }, false],
    ['modern-v8-wrong-expected-completed', deliveredCopy, d => {
      d.prepare("UPDATE revision_jobs SET expected='ver-0' WHERE call_id='c-rec-owner'").run()
    }, false],
  ]
  for (const [label, src, mutate, baselineOnly] of recFaults) {
    const fDb = join(dir, 'recfault-' + label + '.sqlite')
    copyFileSync(src, fDb)
    const fd = new DatabaseSync(fDb)
    try {
      mutate(fd)
      fd.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { fd.close() }
    if (!baselineOnly) {
      assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', fDb], { encoding: 'utf8' }).status, 1, label + ' must fail standalone')
    }
    const jPath = src === deliveredCopy ? drJournal : emptyJ
    assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', fDb, beforeFile, jPath], { encoding: 'utf8' }).status, 1, label + ' must fail reconcile')
  }

  // Existing v8 DB without revision_recovery MUST fail if revision_recovery is later added
  const noRecDb = join(dir, 'no-rec.sqlite')
  createLedgerDb(noRecDb, 8, [
    { focus: offline, question: '请问。资料是否支持这句话？', notes: [yesOffline], outcome: 'supported', answer: supportedAnswer('验证通过') },
  ])
  const noRecBeforeFile = join(dir, 'no-rec-before.json')
  const noRecBase = spawnSync(process.execPath, ['tests/b043-audit.ts', noRecDb], { encoding: 'utf8' })
  assert.equal(noRecBase.status, 0, noRecBase.stderr)
  writeFileSync(noRecBeforeFile, noRecBase.stdout)
  const gainedRec = join(dir, 'gained-rec.sqlite')
  copyFileSync(noRecDb, gainedRec)
  const grdb = new DatabaseSync(gainedRec)
  try {
    grdb.exec(`CREATE TABLE revision_recovery (
      call_id TEXT PRIMARY KEY REFERENCES revision_jobs,
      source_schema INTEGER NOT NULL CHECK(source_schema IN (6,7)),
      binding TEXT NOT NULL
    ) STRICT`)
    grdb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { grdb.close() }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', gainedRec, noRecBeforeFile, emptyJ], { encoding: 'utf8' }).status, 1,
    'existing v8 DB gaining revision_recovery after baseline must fail')
})

test('independent observer CLI · cancelled sentinel expiries (pre_preview/post_preview) vs legacy 0/Unix-ms and superseded negatives', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-cancel-kinds-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = join(dir, 'site.sqlite')
  createLedgerDb(file, 8, [
    { focus: offline, question: '请问。资料是否支持这句话？', notes: [yesOffline], outcome: 'supported', answer: supportedAnswer('验证通过') },
  ])
  const t0 = 1_700_000_000_000
  const db = new DatabaseSync(file)
  try {
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-pre', 'a', 'k-pre', 'task-0', null, fp('k-pre'), 0, 'replace', sha('sess-a'), 9007199254740990, null,
    )
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-post', 'a', 'k-post', 'task-0', null, fp('k-post'), 0, 'replace', sha('sess-a'), 9007199254740991, null,
    )
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-leg0', 'a', 'k-leg0', 'task-0', null, fp('k-leg0'), 0, 'rewrite', sha('sess-a'), 0, null,
    )
    db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-leg0', 'a', 'k-leg0', 'task-0', null, fp('k-leg0'), 0, t0, 'builtin', 'failed', null, 'ver-0',
    )
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-leg-ms', 'a', 'k-leg-ms', 'task-0', null, fp('k-leg-ms'), 0, 'replace', sha('sess-a'), t0 + 60_000, null,
    )
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-sup', 'a', 'k-sup', 'task-0', null, fp('k-sup'), 0, 'replace', sha('sess-a'), -1, null,
    )
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-live', 'a', 'k-live', 'task-0', null, fp('k-live'), 0, 'replace', sha('sess-a'), t0 + 60_000, fp('val-live'),
    )
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-unch', 'a', 'k-unch', 'task-0', null, fp('k-unch'), 0, 'rewrite', sha('sess-a'), 0, '',
    )
    db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-unch', 'a', 'k-unch', 'task-0', null, fp('k-unch'), 0, t0, 'builtin', 'failed', null, 'ver-0',
    )
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { db.close() }

  const baseRun = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(baseRun.status, 0, baseRun.stderr)
  const snap = JSON.parse(baseRun.stdout)
  assert.equal(snap.previews.cancelled, 4)
  assert.equal(snap.previews.superseded, 1)
  assert.equal(snap.previews.pending, 1)
  const kindOf = (k: string) => snap.previewRecords.find((r: { keyHash: string }) => r.keyHash === sha(k))?.cancelKind
  assert.equal(kindOf('k-pre'), 'pre_preview')
  assert.equal(kindOf('k-post'), 'post_preview')
  assert.equal(kindOf('k-leg0'), 'legacy')
  assert.equal(kindOf('k-leg-ms'), 'legacy')
  assert.equal(kindOf('k-sup'), undefined)

  const beforeFile = join(dir, 'before.json')
  const emptyJ = join(dir, 'empty.jsonl')
  writeFileSync(beforeFile, baseRun.stdout)
  writeFileSync(emptyJ, '')

  // Positive 1: accepted pending and unchanged previews legally cancel as post_preview (9007199254740991)
  const okPost = join(dir, 'ok-post.sqlite')
  copyFileSync(file, okPost)
  const opdb = new DatabaseSync(okPost)
  try {
    opdb.prepare("UPDATE revision_previews SET value_digest=NULL,expires=9007199254740991 WHERE id='p-live'").run()
    opdb.prepare("UPDATE revision_previews SET value_digest=NULL,expires=9007199254740991 WHERE id='p-unch'").run()
    opdb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { opdb.close() }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', okPost, beforeFile, emptyJ], { encoding: 'utf8' }).status, 0)

  // Positive 2: legacy baseline without cancelKind stays compatible
  const legacySnap = {
    ...snap,
    previewRecords: snap.previewRecords.map(({ cancelKind: _ck, ...rest }: Record<string, unknown>) => rest),
  }
  const legacyBefore = join(dir, 'legacy-before.json')
  writeFileSync(legacyBefore, JSON.stringify(legacySnap))
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', file, legacyBefore, emptyJ], { encoding: 'utf8' }).status, 0)

  // Faults: flipping between pre_preview/post_preview/legacy/superseded, dropping, or cancelling pending as pre_preview MUST exit 1
  const faults: readonly [string, (d: DatabaseSync) => void][] = [
    ['flip-pre-to-post', d => { d.prepare("UPDATE revision_previews SET expires=9007199254740991 WHERE id='p-pre'").run() }],
    ['flip-post-to-pre', d => { d.prepare("UPDATE revision_previews SET expires=9007199254740990 WHERE id='p-post'").run() }],
    ['flip-pre-to-legacy0', d => { d.prepare("UPDATE revision_previews SET expires=0 WHERE id='p-pre'").run() }],
    ['flip-legacy0-to-post', d => { d.prepare("UPDATE revision_previews SET expires=9007199254740991 WHERE id='p-leg0'").run() }],
    ['flip-post-to-superseded', d => { d.prepare("UPDATE revision_previews SET expires=-1 WHERE id='p-post'").run() }],
    ['drop-pre', d => { d.prepare("DELETE FROM revision_previews WHERE id='p-pre'").run() }],
    ['pending-to-pre-preview-cancel', d => { d.prepare("UPDATE revision_previews SET value_digest=NULL,expires=9007199254740990 WHERE id='p-live'").run() }],
    ['unchanged-to-pre-preview-cancel', d => { d.prepare("UPDATE revision_previews SET value_digest=NULL,expires=9007199254740990 WHERE id='p-unch'").run() }],
  ]
  for (const [label, mutate] of faults) {
    const fDb = join(dir, 'cf-' + label + '.sqlite')
    copyFileSync(file, fDb)
    const fd = new DatabaseSync(fDb)
    try {
      mutate(fd)
      fd.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { fd.close() }
    assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', fDb, beforeFile, emptyJ], { encoding: 'utf8' }).status, 1, label + ' must fail reconcile')
  }
})

test('independent observer CLI · message.move chain verifies legal revise/reply/delegated/move-back/multi-hop moves and rejects unreceipted or forged mutations', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-move-chain-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = join(dir, 'site.sqlite')
  createLedgerDb(file, 8, [
    { focus: offline, question: '请问。资料是否支持这句话？', notes: [yesOffline], outcome: 'supported', answer: supportedAnswer('验证通过') },
  ])
  const t0 = 1_700_000_000_000
  const db = new DatabaseSync(file)
  try {
    db.prepare("INSERT INTO identities VALUES ('b',?)").run(sha('tok-b'))
    for (const [tid, owner, title, vid, fid, mid, rcid] of [
      ['task-2', 'a', '甲二稿', 'ver-t2', 'file-t2', 'm-t2', 'rc-t2'],
      ['task-3', 'a', '甲三稿', 'ver-t3', 'file-t3', 'm-t3', 'rc-t3'],
      ['task-b', 'b', '乙稿', 'ver-tb', 'file-tb', 'm-tb', 'rc-tb'],
    ] as const) {
      db.prepare('INSERT INTO tasks VALUES (?,?,?,?)').run(tid, owner, title, t0)
      db.prepare("INSERT INTO assistants VALUES (?,'writer',0)").run(tid)
      db.prepare("INSERT INTO messages VALUES (?,?,?,'organize','标题\n内容',NULL,?,?,?)").run(mid, tid, tid, owner, owner, t0)
      db.prepare("INSERT INTO versions VALUES (?,?,NULL,1,?,'标题\n内容')").run(vid, tid, mid)
      db.prepare("INSERT INTO files VALUES (?,?,'正文.txt',?,'')").run(vid, fid, 'note-' + tid)
      db.prepare("INSERT INTO receipts VALUES (?,?,'submit',?,?,NULL,?,?,?)").run(rcid, owner, 'k-' + tid, tid, mid, vid, fp('sub', tid))
      db.prepare('INSERT INTO progress(owner,task,updated,version) VALUES (?,?,?,?)').run(owner, tid, t0, vid)
    }
    const body1 = String(db.prepare("SELECT body FROM versions WHERE id='ver-0'").get()!.body)
    const start = body1.lastIndexOf(offline)
    const end = start + offline.length
    const body2 = body1.slice(0, start) + '离线可用' + body1.slice(end)
    const editDigest = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', start, end, offline, '改为离线可用')
    db.prepare("INSERT INTO messages VALUES ('m-rev-edit','task-0','task-0','revise','改为离线可用',NULL,'a','a',?)").run(t0 + 200)
    db.prepare("INSERT INTO messages VALUES ('m-rep-edit','task-0','task-0','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 200)
    db.prepare("INSERT INTO versions VALUES ('ver-2','task-0','ver-0',2,'m-rev-edit',?)").run(body2)
    db.prepare("INSERT INTO files VALUES ('ver-2','file-0','正文.txt','note-f','keep')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-edit','a','revise','k-edit','task-0',NULL,'m-rev-edit','ver-2',?)").run(editDigest)
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2')").run(t0 + 200)
    db.prepare("INSERT INTO revisions VALUES ('ver-2','ver-0',?,?,?,'m-rep-edit','direct',NULL)").run(start, end, offline)

    // 1. Legal owner move of revise request message: task-0 -> task-2 -> task-3 (multi-hop)
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2'),('a','task-2',?,'ver-t2')").run(t0 + 210, t0 + 210)
    db.prepare("INSERT INTO receipts VALUES ('rc-mv-1','a','move','k-mv-1','task-2',NULL,'m-rev-edit',NULL,?)").run(fp('task-0', 'm-rev-edit', 'task-2'))
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-2',?,'ver-t2'),('a','task-3',?,'ver-t3')").run(t0 + 220, t0 + 220)
    db.prepare("INSERT INTO receipts VALUES ('rc-mv-2','a','move','k-mv-2','task-3',NULL,'m-rev-edit',NULL,?)").run(fp('task-2', 'm-rev-edit', 'task-3'))
    db.prepare("UPDATE messages SET assigned='task-3' WHERE id='m-rev-edit'").run()

    // 2. Legal delegated move of reply message (task-0 -> task-2, revoked afterwards) + owner move-back (task-2 -> task-0)
    const mvGrantDigest = fp('task-0', 'm-rep-edit', 'task-2')
    db.prepare("INSERT INTO grants VALUES ('g-mv','a','writer','move','task-0',?,'k-mv-rep',?,1)").run(t0 + 60_000, mvGrantDigest)
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2'),('a','task-2',?,'ver-t2')").run(t0 + 230, t0 + 230)
    db.prepare("INSERT INTO receipts VALUES ('rc-mv-rep-1','writer','move','k-mv-rep','task-2','g-mv','m-rep-edit',NULL,?)").run(mvGrantDigest)
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-2',?,'ver-t2'),('a','task-0',?,'ver-2')").run(t0 + 240, t0 + 240)
    db.prepare("INSERT INTO receipts VALUES ('rc-mv-rep-2','a','move','k-mv-rep-back','task-0',NULL,'m-rep-edit',NULL,?)").run(fp('task-2', 'm-rep-edit', 'task-0'))
    db.prepare("UPDATE messages SET assigned='task-0' WHERE id='m-rep-edit'").run()
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { db.close() }

  // Legal multi-hop + delegated + move-back passes standalone AND cold reopen with baseline
  const okRun = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(okRun.status, 0, okRun.stderr)
  const beforeFile = join(dir, 'before.json')
  const emptyJ = join(dir, 'empty.jsonl')
  writeFileSync(beforeFile, okRun.stdout)
  writeFileSync(emptyJ, '')
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', file, beforeFile, emptyJ], { encoding: 'utf8' }).status, 0)

  const moveFaults: readonly [string, (d: DatabaseSync) => void][] = [
    ['unreceipted-assigned-change', d => { d.prepare("UPDATE messages SET assigned='task-2' WHERE id='m-rep-edit'").run() }],
    ['revert-without-move-back-receipt', d => { d.prepare("UPDATE messages SET assigned='task-0' WHERE id='m-rev-edit'").run() }],
    ['cross-owner-target-even-with-receipt', d => {
      d.prepare("INSERT INTO receipts VALUES ('rc-bad-own','a','move','k-bad-own','task-b',NULL,'m-rep-edit',NULL,?)").run(fp('task-0', 'm-rep-edit', 'task-b'))
      d.prepare("UPDATE messages SET assigned='task-b' WHERE id='m-rep-edit'").run()
    }],
    ['wrong-actor-without-grant', d => {
      d.prepare("INSERT INTO receipts VALUES ('rc-bad-act','b','move','k-bad-act','task-2',NULL,'m-rep-edit',NULL,?)").run(fp('task-0', 'm-rep-edit', 'task-2'))
      d.prepare("UPDATE messages SET assigned='task-2' WHERE id='m-rep-edit'").run()
    }],
    ['move-receipt-wrong-digest', d => {
      d.prepare("UPDATE receipts SET request_digest=? WHERE id='rc-mv-1'").run(fp('task-0', 'm-rev-edit', 'task-3'))
    }],
    ['move-receipt-wrong-message', d => {
      d.prepare("INSERT INTO receipts VALUES ('rc-bad-msg','a','move','k-bad-msg','task-2',NULL,'m-t3',NULL,?)").run(fp('task-3', 'm-t3', 'task-2'))
      d.prepare("UPDATE messages SET assigned='task-2' WHERE id='m-rep-edit'").run()
    }],
    ['move-review-message-forbidden', d => {
      d.prepare("INSERT INTO receipts VALUES ('rc-bad-rev','a','move','k-bad-rev','task-2',NULL,'msg-rev-0',NULL,?)").run(fp('task-0', 'msg-rev-0', 'task-2'))
      d.prepare("UPDATE messages SET assigned='task-2' WHERE id='msg-rev-0'").run()
    }],
    ['tamper-moved-reply-text', d => { d.prepare("UPDATE messages SET text='V999' WHERE id='m-rep-edit'").run() }],
    ['tamper-moved-origin-task', d => { d.prepare("UPDATE messages SET task='task-2' WHERE id='m-rev-edit'").run() }],
  ]
  for (const [label, mutate] of moveFaults) {
    const fDb = join(dir, 'mvf-' + label + '.sqlite')
    copyFileSync(file, fDb)
    const fd = new DatabaseSync(fDb)
    try {
      mutate(fd)
      fd.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { fd.close() }
    const res = spawnSync(process.execPath, ['tests/b043-audit.ts', fDb], { encoding: 'utf8' })
    assert.equal(res.status, 1, label + ' must fail standalone')
    assert.match(res.stderr, /\(audit_conflict\)/u, label + ' must report audit_conflict')
  }
})

test('independent observer CLI · explicit read-only --legacy-witness and pre-sealed --legacy-deliveries enforce audit_conflict > witness_invalid > insufficient_evidence', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-witness-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  // Surrogate-pair emoji prefix (🎬 = 2 UTF-16 code units), repeated excerpt, and selection-end 创作者 followed by 也!
  const targetExcerpt = '请于届时进行确认，并联系创作者'
  const expectedBuiltin = '请在到时候确认一下，并联系搭档'
  const body1 = '🎬 开场\n' + targetExcerpt + '也保留首处\n' + targetExcerpt + '也保留次处\n结尾'
  const start = body1.lastIndexOf(targetExcerpt)
  const end = start + targetExcerpt.length
  const body2 = body1.slice(0, start) + expectedBuiltin + body1.slice(end)
  const modExcerpt = '结尾'
  const modStart = body2.lastIndexOf(modExcerpt)
  const modEnd = modStart + modExcerpt.length
  const body3 = body2.slice(0, modStart) + '收尾' + body2.slice(modEnd)
  const dV2 = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', start, end, targetExcerpt, '口语一点')
  const dV3 = fp('task-0', 'ver-2', 'ver-2', 'file-0', '正文.txt', modStart, modEnd, modExcerpt, '再口语一点')

  // Build schema-4/5/6 witness DB (schema 4/5 have 11-column revision_jobs physically lacking expected)
  const buildWitness = (path: string, schemaVer: 3 | 4 | 5 | 6, siteId: string, includeV2: boolean) => {
    const d = new DatabaseSync(path)
    try {
      d.exec(`
        PRAGMA foreign_keys=ON;
        CREATE TABLE site (id TEXT PRIMARY KEY) STRICT;
        CREATE TABLE identities (actor TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL) STRICT;
        CREATE TABLE sessions (digest TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, expires INTEGER NOT NULL) STRICT;
        CREATE TABLE grants (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, helper TEXT NOT NULL REFERENCES identities,
          permission TEXT NOT NULL, task TEXT NOT NULL, expires INTEGER NOT NULL, request_key TEXT, source_digest TEXT, revoked INTEGER NOT NULL DEFAULT 0) STRICT;
        CREATE TABLE tasks (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, title TEXT NOT NULL, created INTEGER NOT NULL) STRICT;
        CREATE TABLE assistants (task TEXT PRIMARY KEY REFERENCES tasks, helper TEXT NOT NULL REFERENCES identities, epoch INTEGER NOT NULL) STRICT;
        CREATE TABLE approvals (grant_id TEXT PRIMARY KEY REFERENCES grants, epoch INTEGER NOT NULL, state TEXT NOT NULL) STRICT;
        CREATE TABLE messages (id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks, assigned TEXT NOT NULL REFERENCES tasks,
          owner TEXT NOT NULL REFERENCES identities, author TEXT NOT NULL REFERENCES identities, created INTEGER NOT NULL,
          kind TEXT NOT NULL, text TEXT NOT NULL, addition TEXT) STRICT;
        CREATE TABLE versions (id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks, base TEXT REFERENCES versions,
          number INTEGER NOT NULL, message TEXT NOT NULL REFERENCES messages, body TEXT NOT NULL, UNIQUE(task,id)) STRICT;
        CREATE TABLE files (version TEXT PRIMARY KEY REFERENCES versions, file_id TEXT NOT NULL, filename TEXT NOT NULL, note_id TEXT NOT NULL, note TEXT NOT NULL) STRICT;
        CREATE TABLE receipts (id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, operation TEXT NOT NULL,
          request_key TEXT NOT NULL, task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants,
          message TEXT NOT NULL REFERENCES messages, version TEXT REFERENCES versions, request_digest TEXT) STRICT;
        CREATE TABLE progress (seq INTEGER PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, task TEXT NOT NULL REFERENCES tasks,
          updated INTEGER NOT NULL, version TEXT NOT NULL REFERENCES versions) STRICT;
        CREATE TABLE revision_jobs (call_id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, request_key TEXT NOT NULL,
          task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL, epoch INTEGER NOT NULL,
          created INTEGER NOT NULL, engine TEXT NOT NULL, state TEXT NOT NULL, replacement TEXT${schemaVer >= 6 ? ', expected TEXT REFERENCES versions' : ''}) STRICT;
        CREATE TABLE revisions (version TEXT PRIMARY KEY REFERENCES versions, expected TEXT NOT NULL REFERENCES versions,
          start INTEGER NOT NULL, end INTEGER NOT NULL, excerpt TEXT NOT NULL, reply TEXT UNIQUE NOT NULL REFERENCES messages,
          engine TEXT NOT NULL, call_id TEXT UNIQUE REFERENCES revision_jobs) STRICT;${schemaVer >= 5 ? `
        CREATE TABLE draft_actions (receipt TEXT PRIMARY KEY REFERENCES receipts DEFERRABLE INITIALLY DEFERRED,
          task TEXT NOT NULL REFERENCES tasks, version TEXT NOT NULL, reply TEXT UNIQUE NOT NULL REFERENCES messages,
          generation INTEGER CHECK(generation>0), UNIQUE(task,generation),
          FOREIGN KEY(task,version) REFERENCES versions(task,id)) STRICT;` : ''}
      `)
      d.exec('PRAGMA user_version=' + schemaVer)
      d.prepare('INSERT INTO site VALUES (?)').run(siteId)
      d.prepare("INSERT INTO identities VALUES ('a',?),('writer',?)").run(sha('ta'), sha('tw'))
      d.prepare("INSERT INTO tasks VALUES ('task-0','a','t0',?),('task-2','a','t2',?)").run(t0, t0)
      d.prepare("INSERT INTO assistants VALUES ('task-0','writer',0),('task-2','writer',0)").run()
      d.prepare("INSERT INTO messages VALUES ('msg-v-0','task-0','task-0','a','a',?,'organize',?,NULL)").run(t0, body1)
      d.prepare("INSERT INTO versions VALUES ('ver-0','task-0',NULL,1,'msg-v-0',?)").run(body1)
      d.prepare("INSERT INTO files VALUES ('ver-0','file-0','正文.txt','note-f','keep')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-v-0','a','submit','k-v-0','task-0',NULL,'msg-v-0','ver-0',?)").run(fp('sub', body1))
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-0')").run(t0)
      d.prepare("INSERT INTO messages VALUES ('msg-t2','task-2','task-2','a','a',?,'organize','二稿',NULL)").run(t0)
      d.prepare("INSERT INTO versions VALUES ('ver-t2','task-2',NULL,1,'msg-t2','二稿')").run()
      d.prepare("INSERT INTO files VALUES ('ver-t2','file-t2','正文.txt','note-t2','')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-t2','a','submit','k-t2','task-2',NULL,'msg-t2','ver-t2',?)").run(fp('sub', '二稿'))
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-2',?,'ver-t2')").run(t0)
      if (includeV2) {
        d.prepare("INSERT INTO messages VALUES ('m-v2','task-0','task-0','a','a',?,'revise','口语一点',NULL)").run(t0 + 100)
        d.prepare("INSERT INTO messages VALUES ('m-rep-v2','task-0','task-0','a','writer',?,'reply','已修改选中处，另存为 V2。',NULL)").run(t0 + 100)
        d.prepare("INSERT INTO versions VALUES ('ver-2','task-0','ver-0',2,'m-v2',?)").run(body2)
        d.prepare("INSERT INTO files VALUES ('ver-2','file-0','正文.txt','note-f','keep')").run()
        d.prepare("INSERT INTO receipts VALUES ('rc-v2','a','revise','k-v2','task-0',NULL,'m-v2','ver-2',?)").run(dV2)
        d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2')").run(t0 + 100)
        if (schemaVer >= 6) {
          d.prepare("INSERT INTO revision_jobs VALUES ('call-v2','a','k-v2','task-0',NULL,?,0,?,'builtin','completed',NULL,NULL)").run(dV2, t0 + 90)
        } else {
          d.prepare("INSERT INTO revision_jobs VALUES ('call-v2','a','k-v2','task-0',NULL,?,0,?,'builtin','completed',NULL)").run(dV2, t0 + 90)
        }
        d.prepare("INSERT INTO revisions VALUES ('ver-2','ver-0',?,?,?,'m-rep-v2','builtin','call-v2')").run(start, end, targetExcerpt)
      }
    } finally { d.close() }
  }

  const wV4 = join(dir, 'witness-v4.sqlite')
  const wV5 = join(dir, 'witness-v5.sqlite')
  const wV6Later = join(dir, 'witness-v6-later.sqlite')
  const wMissing = join(dir, 'witness-v4-before-v2.sqlite')
  const wWrongSite = join(dir, 'witness-wrong-site.sqlite')
  const wBadSchema = join(dir, 'witness-schema3.sqlite')
  const wDamaged = join(dir, 'witness-damaged.sqlite')
  buildWitness(wV4, 4, 'site-audit-test', true)
  buildWitness(wV5, 5, 'site-audit-test', true)
  buildWitness(wV6Later, 6, 'site-audit-test', true)
  buildWitness(wMissing, 4, 'site-audit-test', false)
  buildWitness(wWrongSite, 4, 'other-site', true)
  buildWitness(wBadSchema, 3, 'site-audit-test', true)
  writeFileSync(wDamaged, 'not-a-sqlite-file')
  const wV4HashBefore = sha(readFileSync(wV4))

  // Build upgraded v8 current DB containing V2 (builtin, j.expected=NULL, legally moved to task-2!) + modern V3 (model, j.expected='ver-2')
  const curDb = join(dir, 'current-v8.sqlite')
  createLedgerDb(curDb, 8, [])
  const cdb = new DatabaseSync(curDb)
  try {
    cdb.prepare("INSERT INTO tasks VALUES ('task-0','a','t0',?),('task-2','a','t2',?)").run(t0, t0)
    cdb.prepare("INSERT INTO assistants VALUES ('task-0','writer',1),('task-2','writer',0)").run()
    cdb.prepare("INSERT INTO messages VALUES ('msg-v-0','task-0','task-0','organize',?,NULL,'a','a',?)").run(body1, t0)
    cdb.prepare("INSERT INTO versions VALUES ('ver-0','task-0',NULL,1,'msg-v-0',?)").run(body1)
    cdb.prepare("INSERT INTO files VALUES ('ver-0','file-0','正文.txt','note-f','keep')").run()
    cdb.prepare("INSERT INTO receipts VALUES ('rc-v-0','a','submit','k-v-0','task-0',NULL,'msg-v-0','ver-0',?)").run(fp('sub', body1))
    cdb.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-0')").run(t0)

    cdb.prepare("INSERT INTO messages VALUES ('msg-t2','task-2','task-2','organize','二稿',NULL,'a','a',?)").run(t0)
    cdb.prepare("INSERT INTO versions VALUES ('ver-t2','task-2',NULL,1,'msg-t2','二稿')").run()
    cdb.prepare("INSERT INTO files VALUES ('ver-t2','file-t2','正文.txt','note-t2','')").run()
    cdb.prepare("INSERT INTO receipts VALUES ('rc-t2','a','submit','k-t2','task-2',NULL,'msg-t2','ver-t2',?)").run(fp('sub', '二稿'))
    cdb.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-2',?,'ver-t2')").run(t0)

    // V2: legacy v4 builtin delivery (2nd occurrence, selection-end 创作者 followed by 也, j.expected=NULL) + legal message.move
    cdb.prepare("INSERT INTO messages VALUES ('m-v2','task-0','task-2','revise','口语一点',NULL,'a','a',?)").run(t0 + 100)
    cdb.prepare("INSERT INTO messages VALUES ('m-rep-v2','task-0','task-0','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 100)
    cdb.prepare("INSERT INTO versions VALUES ('ver-2','task-0','ver-0',2,'m-v2',?)").run(body2)
    cdb.prepare("INSERT INTO files VALUES ('ver-2','file-0','正文.txt','note-f','keep')").run()
    cdb.prepare("INSERT INTO receipts VALUES ('rc-v2','a','revise','k-v2','task-0',NULL,'m-v2','ver-2',?)").run(dV2)
    cdb.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2')").run(t0 + 100)
    cdb.prepare("INSERT INTO revision_jobs VALUES ('call-v2','a','k-v2','task-0',NULL,?,0,?,'builtin','completed',NULL,NULL)").run(dV2, t0 + 90)
    cdb.prepare("INSERT INTO revisions VALUES ('ver-2','ver-0',?,?,?,'m-rep-v2','builtin','call-v2')").run(start, end, targetExcerpt)
    cdb.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2'),('a','task-2',?,'ver-t2')").run(t0 + 110, t0 + 110)
    cdb.prepare("INSERT INTO receipts VALUES ('rc-mv-v2','a','move','k-mv-v2','task-2',NULL,'m-v2',NULL,?)").run(fp('task-0', 'm-v2', 'task-2'))

    // V3: modern v8 non-deterministic model delivery with non-null j.expected='ver-2'
    cdb.prepare("INSERT INTO messages VALUES ('m-v3','task-0','task-0','revise','再口语一点',NULL,'a','a',?)").run(t0 + 200)
    cdb.prepare("INSERT INTO messages VALUES ('m-rep-v3','task-0','task-0','reply','已修改选中处，另存为 V3。',NULL,'a','writer',?)").run(t0 + 200)
    cdb.prepare("INSERT INTO versions VALUES ('ver-3','task-0','ver-2',3,'m-v3',?)").run(body3)
    cdb.prepare("INSERT INTO files VALUES ('ver-3','file-0','正文.txt','note-f','keep')").run()
    cdb.prepare("INSERT INTO receipts VALUES ('rc-v3','a','revise','k-v3','task-0',NULL,'m-v3','ver-3',?)").run(dV3)
    cdb.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-3')").run(t0 + 200)
    cdb.prepare("INSERT INTO revision_jobs VALUES ('call-v3','a','k-v3','task-0',NULL,?,0,?,'model','completed',NULL,'ver-2')").run(dV3, t0 + 190)
    cdb.prepare("INSERT INTO revisions VALUES ('ver-3','ver-2',?,?,?,'m-rep-v3','model','call-v3')").run(modStart, modEnd, modExcerpt)
    cdb.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { cdb.close() }

  // Pre-upgrade sealed --legacy-deliveries JSONL (20-field owner rows, aligned by delivered versionId filename/note;
  // zero colloquial rewrite dictionary exists anywhere in b043-audit.ts per Lead ruling msg_8eaa65667c27!)
  const auditSource = readFileSync(join(process.cwd(), 'tests/b043-audit.ts'), 'utf8')
  assert.equal(auditSource.includes('verifyHistoricalBuiltinReplacement'), false, 'historical builtin dictionary must be deleted')
  const delivV2Row = {
    siteId: 'site-audit-test', receiptId: 'rc-v2', actor: 'a', taskId: 'task-0',
    baseVersionId: 'ver-0', expectedLatestVersionId: 'ver-0', fileId: 'file-0',
    start, end, number: 2, keyHash: sha('k-v2'), inputHash: dV2,
    versionId: 'ver-2', messageId: 'm-v2', replyId: 'm-rep-v2', engine: 'builtin',
    sourceBodyHash: sha(body1), bodyHash: sha(body2),
    filenameHash: sha('正文.txt'), noteHash: sha('keep'),
  }
  const delivV3Row = {
    siteId: 'site-audit-test', receiptId: 'rc-v3', actor: 'a', taskId: 'task-0',
    baseVersionId: 'ver-2', expectedLatestVersionId: 'ver-2', fileId: 'file-0',
    start: modStart, end: modEnd, number: 3, keyHash: sha('k-v3'), inputHash: dV3,
    versionId: 'ver-3', messageId: 'm-v3', replyId: 'm-rep-v3', engine: 'model',
    sourceBodyHash: sha(body2), bodyHash: sha(body3),
    filenameHash: sha('正文.txt'), noteHash: sha('keep'),
  }
  const delivPath = join(dir, 'legacy-deliveries.jsonl')
  writeFileSync(delivPath, [delivV2Row, delivV3Row].map(r => JSON.stringify(r)).join('\n') + '\n')

  // 1. Neither witness nor deliveries -> insufficient_evidence (with redacted per-row details!)
  const noW = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb], { encoding: 'utf8' })
  assert.equal(noW.status, 1)
  assert.match(noW.stderr, /\(insufficient_evidence\)/u)
  assert.ok(noW.stderr.includes('rc-v2') && !noW.stderr.includes('"actor"'))

  // 1b. --legacy-witness alone WITHOUT --legacy-deliveries -> still insufficient_evidence (cannot self-verify builtin in-selection bytes!)
  const witnessOnly = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-witness', wV4], { encoding: 'utf8' })
  assert.equal(witnessOnly.status, 1)
  assert.match(witnessOnly.stderr, /\(insufficient_evidence\)/u)
  assert.ok(witnessOnly.stderr.includes('rc-v2') && !witnessOnly.stderr.includes('revision_jobs_expected_witness'))

  // 1c. --legacy-deliveries alone WITHOUT --legacy-witness -> still insufficient_evidence (cannot substitute for missing expected column!)
  const delivOnly = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
  assert.equal(delivOnly.status, 1)
  assert.match(delivOnly.stderr, /\(insufficient_evidence\)/u)

  // 2. Explicit schema-4/5 --legacy-witness AND --legacy-deliveries -> exit 0 (even with legally moved message + switched assistant epoch!)
  for (const w of [wV4, wV5]) {
    const okW = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-witness', w, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
    assert.equal(okW.status, 0, okW.stderr)
    const snap = JSON.parse(okW.stdout)
    assert.deepEqual(snap.witnessedLegacyCalls, [sha('call-v2')])
    assert.deepEqual(snap.witnessedLegacyDeliveries, ['rc-v2', 'rc-v3'])
    assert.ok(!okW.stdout.includes('call-v2'), 'raw call_id must not leak')
    assert.ok(!okW.stdout.includes(w), 'witness path must not leak')
  }
  assert.equal(sha(readFileSync(wV4)), wV4HashBefore, 'witness file must remain byte-for-byte immutable')

  // 3. Later-hop schema-6 NULL and same-site pre-delivery backup -> insufficient_evidence
  for (const [label, w] of [['later-hop-v6', wV6Later], ['missing-call-v4', wMissing]] as const) {
    const r = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-witness', w, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
    assert.equal(r.status, 1, label)
    assert.match(r.stderr, /\(insufficient_evidence\)/u, label)
  }

  // 4. Wrong site, damaged file, schema-3, flipped schema 4<->5 user_version, AND wrong-site --legacy-deliveries -> witness_invalid
  const delivWrongSite = join(dir, 'deliv-wrong-site.jsonl')
  writeFileSync(delivWrongSite, JSON.stringify({ ...delivV2Row, siteId: 'site-other' }) + '\n')
  const rDelivWrong = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-witness', wV4, '--legacy-deliveries', delivWrongSite], { encoding: 'utf8' })
  assert.equal(rDelivWrong.status, 1)
  assert.match(rDelivWrong.stderr, /\(witness_invalid\)/u)

  const wV4AsV5 = join(dir, 'witness-v4-as-v5.sqlite')
  copyFileSync(wV4, wV4AsV5)
  {
    const wd = new DatabaseSync(wV4AsV5)
    try { wd.exec('PRAGMA user_version=5') } finally { wd.close() }
  }
  const wV5AsV4 = join(dir, 'witness-v5-as-v4.sqlite')
  copyFileSync(wV5, wV5AsV4)
  {
    const wd = new DatabaseSync(wV5AsV4)
    try { wd.exec('PRAGMA user_version=4') } finally { wd.close() }
  }
  const wV4AsV5HashBefore = sha(readFileSync(wV4AsV5))
  const wV5AsV4HashBefore = sha(readFileSync(wV5AsV4))
  for (const [label, w] of [
    ['wrong-site', wWrongSite],
    ['damaged', wDamaged],
    ['schema-3', wBadSchema],
    ['schema4-declared-5', wV4AsV5],
    ['schema5-declared-4', wV5AsV4],
  ] as const) {
    const r = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-witness', w, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
    assert.equal(r.status, 1, label)
    assert.match(r.stderr, /\(witness_invalid\)/u, label)
  }
  assert.equal(sha(readFileSync(wV4AsV5)), wV4AsV5HashBefore, 'flipped v4 witness must remain byte-immutable')
  assert.equal(sha(readFileSync(wV5AsV4)), wV5AsV4HashBefore, 'flipped v5 witness must remain byte-immutable')

  // Same-call conflict + flipped user_version MUST still report audit_conflict (contradiction beats witness_invalid!)
  const wV4AsV5Conflict = join(dir, 'witness-v4-as-v5-conflict.sqlite')
  copyFileSync(wV4AsV5, wV4AsV5Conflict)
  {
    const wd = new DatabaseSync(wV4AsV5Conflict)
    try { wd.prepare("UPDATE revision_jobs SET created=created-1 WHERE call_id='call-v2'").run() } finally { wd.close() }
  }
  const rcFlipConflict = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-witness', wV4AsV5Conflict, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
  assert.equal(rcFlipConflict.status, 1)
  assert.match(rcFlipConflict.stderr, /\(audit_conflict\)/u)

  // Missing revision row inside witness DB -> witness_invalid
  const wMissingRevRow = join(dir, 'witness-v4-missing-rev.sqlite')
  copyFileSync(wV4, wMissingRevRow)
  {
    const wd = new DatabaseSync(wMissingRevRow)
    try { wd.prepare("DELETE FROM revisions WHERE version='ver-2'").run() } finally { wd.close() }
  }
  const rcWMisRev = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-witness', wMissingRevRow, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
  assert.equal(rcWMisRev.status, 1)
  assert.match(rcWMisRev.stderr, /\(witness_invalid\)/u)

  // 5. Conflict in same call (witness job.created changed by -1) -> audit_conflict
  const wConflict = join(dir, 'witness-conflict.sqlite')
  copyFileSync(wV4, wConflict)
  {
    const wd = new DatabaseSync(wConflict)
    try { wd.prepare("UPDATE revision_jobs SET created=created-1 WHERE call_id='call-v2'").run() } finally { wd.close() }
  }
  const rcConflict = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-witness', wConflict, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
  assert.equal(rcConflict.status, 1)
  assert.match(rcConflict.stderr, /\(audit_conflict\)/u)

  // 6. Independent pre-sealed --legacy-deliveries catches single-char in-selection, whole-segment, outside-selection,
  //    engine mismatch, and illegal unknown engine as audit_conflict (without any dictionary recomputation!).
  //    Note: mutating ver-2 alone breaks ver-3's outside-selection prefix (caught even standalone as audit_conflict!),
  //    while mutating BOTH ver-2 and ver-3 consistently inside ver-2's selection leaves standalone DB self-consistent
  //    (insufficient_evidence) until --legacy-deliveries exposes the in-selection contradiction as audit_conflict!
  const builtinTamperCases: readonly [string, (d: DatabaseSync) => void, boolean][] = [
    ['single-char-in-selection-cascaded-null-expected', d => {
      d.prepare("UPDATE versions SET body=? WHERE id='ver-2'").run(body2.replace('请在', '请到'))
      d.prepare("UPDATE versions SET body=? WHERE id='ver-3'").run(body3.replace('请在', '请到'))
    }, false],
    ['single-char-in-selection-cascaded-backfilled-expected', d => {
      d.prepare("UPDATE revision_jobs SET expected='ver-0' WHERE call_id='call-v2'").run()
      d.prepare("UPDATE versions SET body=? WHERE id='ver-2'").run(body2.replace('请在', '请到'))
      d.prepare("UPDATE versions SET body=? WHERE id='ver-3'").run(body3.replace('请在', '请到'))
    }, false],
    ['single-char-in-selection-breaks-child-prefix', d => {
      d.prepare("UPDATE versions SET body=? WHERE id='ver-2'").run(body2.replace('请在', '请到'))
    }, true],
    ['whole-segment-in-selection-cascaded-backfilled', d => {
      const fake2 = body1.slice(0, start) + '完全不同的伪造替换文本甲乙丙丁' + body1.slice(end)
      const fake3 = fake2.slice(0, modStart) + '收尾' + fake2.slice(modEnd)
      d.prepare("UPDATE revision_jobs SET expected='ver-0' WHERE call_id='call-v2'").run()
      d.prepare("UPDATE versions SET body=? WHERE id='ver-2'").run(fake2)
      d.prepare("UPDATE versions SET body=? WHERE id='ver-3'").run(fake3)
    }, false],
    ['outside-selection-tamper-always-conflict', d => {
      d.prepare("UPDATE versions SET body=? WHERE id='ver-2'").run('篡改开头' + body2.slice(4))
    }, true],
    ['engine-mismatch-revision-vs-job', d => {
      d.prepare("UPDATE revision_jobs SET expected='ver-0' WHERE call_id='call-v2'").run()
      d.prepare("UPDATE revisions SET engine='model' WHERE version='ver-2'").run()
    }, true],
    ['illegal-unknown-engine-never-downgraded', d => {
      d.prepare("UPDATE revision_jobs SET expected='ver-0',engine='legacy_v1' WHERE call_id='call-v2'").run()
      d.prepare("UPDATE revisions SET engine='legacy_v1' WHERE version='ver-2'").run()
    }, true],
  ]
  for (const [label, mutate, conflictWithoutExternal] of builtinTamperCases) {
    const tDb = join(dir, 'builtin-tamper-' + label + '.sqlite')
    copyFileSync(curDb, tDb)
    const td = new DatabaseSync(tDb)
    try {
      mutate(td)
      td.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { td.close() }
    const rNoExt = spawnSync(process.execPath, ['tests/b043-audit.ts', tDb], { encoding: 'utf8' })
    assert.equal(rNoExt.status, 1, label + ' without external witness must fail')
    assert.match(rNoExt.stderr, conflictWithoutExternal ? /\(audit_conflict\)/u : /\(insufficient_evidence\)/u, label + ' standalone classification')
    const rWithExt = spawnSync(process.execPath, ['tests/b043-audit.ts', tDb, '--legacy-witness', wV4, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
    assert.equal(rWithExt.status, 1, label + ' with --legacy-deliveries must fail')
    assert.match(rWithExt.stderr, /\(audit_conflict\)/u, label + ' with --legacy-deliveries must report audit_conflict')
  }

  // 7. Mixed multi-row: witnessed old V2 + unwitnessed modern V3 expected=NULL -> insufficient_evidence (standalone) AND audit_conflict (vs baseline!)
  const beforeFile = join(dir, 'witnessed-before.json')
  const emptyJ = join(dir, 'empty.jsonl')
  writeFileSync(beforeFile, JSON.stringify(audit(curDb, undefined, { legacyWitness: wV4, legacyDeliveries: delivPath })))
  writeFileSync(emptyJ, '')

  const curV3Null = join(dir, 'current-v3-null.sqlite')
  copyFileSync(curDb, curV3Null)
  {
    const cd = new DatabaseSync(curV3Null)
    try {
      cd.prepare("UPDATE revision_jobs SET expected=NULL WHERE call_id='call-v3'").run()
      cd.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { cd.close() }
  }
  const mixMissing = spawnSync(process.execPath, ['tests/b043-audit.ts', curV3Null, '--legacy-witness', wV4, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
  assert.equal(mixMissing.status, 1)
  assert.match(mixMissing.stderr, /\(insufficient_evidence\)/u)

  // Contradiction priority 1: baseline had V3 hasExpected=true -> turned NULL => audit_conflict even with --legacy-witness!
  const baseNull = spawnSync(process.execPath, ['tests/b043-audit.ts', curV3Null, beforeFile, emptyJ, '--legacy-witness', wV4, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
  assert.equal(baseNull.status, 1)
  assert.match(baseNull.stderr, /\(audit_conflict\)/u)

  // Contradiction priority 2: V2 conflicts with witness AND V3 is missing from witness => audit_conflict beats insufficient_evidence!
  const prio = spawnSync(process.execPath, ['tests/b043-audit.ts', curV3Null, '--legacy-witness', wConflict, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
  assert.equal(prio.status, 1)
  assert.match(prio.stderr, /\(audit_conflict\)/u)

  // Contradiction priority 3: witnessed V2 + modern tampered reply on V3 => audit_conflict beats witness!
  const curV3Tamper = join(dir, 'current-v3-tamper.sqlite')
  copyFileSync(curDb, curV3Tamper)
  {
    const cd = new DatabaseSync(curV3Tamper)
    try {
      cd.prepare("UPDATE messages SET text='篡改' WHERE id='m-rep-v3'").run()
      cd.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { cd.close() }
  }
  const modTamper = spawnSync(process.execPath, ['tests/b043-audit.ts', curV3Tamper, '--legacy-witness', wV4, '--legacy-deliveries', delivPath], { encoding: 'utf8' })
  assert.equal(modTamper.status, 1)
  assert.match(modTamper.stderr, /\(audit_conflict\)/u)
})

test('independent observer CLI · unidirectional 1->3 first-issue session extension keeps segment 0 immutable and rejects hijack/bad-head/non-unissued conversion', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-first-issue-ext-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = join(dir, 'site.sqlite')
  createLedgerDb(file, 8, [
    { focus: offline, question: '请问。资料是否支持这句话？', notes: [yesOffline], outcome: 'supported', answer: supportedAnswer('验证通过') },
  ])
  const t0 = 1_700_000_000_000
  const s0 = sha('orig-session')
  const scopeHex = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', 0, 6, offline)
  const headHex = sha('ver-0')
  const threeSeg = s0 + ':' + scopeHex + ':' + headHex
  const db = new DatabaseSync(file)
  try {
    // 1. Unissued legacy 1-seg unknown placeholder
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-unk-1seg', 'a', 'k-unk-1seg', 'task-0', null, fp('k-unk-1seg'), 0, 'rewrite', s0, t0 + 60_000, '',
    )
    db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-unk-1seg', 'a', 'k-unk-1seg', 'task-0', null, fp('k-unk-1seg'), 0, t0, 'model', 'unknown', null, 'ver-0',
    )
    // 2. Already-issued legacy 1-seg pending preview (MUST NOT convert 1->3)
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-pend-1seg', 'a', 'k-pend-1seg', 'task-0', null, fp('k-pend-1seg'), 0, 'rewrite', s0, t0 + 60_000, fp('model', '旧预览'),
    )
    db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-pend-1seg', 'a', 'k-pend-1seg', 'task-0', null, fp('k-pend-1seg'), 0, t0, 'model', 'ready', '旧预览', 'ver-0',
    )
    // 3. Terminal 1-seg cancelled preview (MUST NOT convert 1->3)
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-canc-1seg', 'a', 'k-canc-1seg', 'task-0', null, fp('k-canc-1seg'), 0, 'replace', s0, 9007199254740991, null,
    )
    // 4. Already 3-seg pending preview (MUST NOT downgrade 3->1 or mutate seg1/seg2)
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-pend-3seg', 'a', 'k-pend-3seg', 'task-0', null, fp('k-pend-3seg'), 0, 'rewrite', threeSeg, t0 + 60_000, fp('model', '三段预览'),
    )
    db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-pend-3seg', 'a', 'k-pend-3seg', 'task-0', null, fp('k-pend-3seg'), 0, t0, 'model', 'ready', '三段预览', 'ver-0',
    )
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { db.close() }

  const baseRun = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(baseRun.status, 0, baseRun.stderr)
  assert.ok(!baseRun.stdout.includes(s0), 'raw session segment 0 must not leak')
  assert.ok(!baseRun.stdout.includes(scopeHex), 'raw scope segment must not leak')
  const beforeFile = join(dir, 'before.json')
  const emptyJ = join(dir, 'empty.jsonl')
  writeFileSync(beforeFile, baseRun.stdout)
  writeFileSync(emptyJ, '')

  // Positives:
  // (a) Legal first-issue: unknown(1-seg) -> pending(3-seg, same seg0, valid seg2=sha(ver-0))
  const okFirstIssue = join(dir, 'ok-first-issue.sqlite')
  copyFileSync(file, okFirstIssue)
  {
    const d = new DatabaseSync(okFirstIssue)
    try {
      d.prepare("UPDATE revision_jobs SET state='ready',replacement='首签正文' WHERE call_id='c-unk-1seg'").run()
      d.prepare("UPDATE revision_previews SET session_digest=?,value_digest=? WHERE id='p-unk-1seg'").run(threeSeg, fp('model', '首签正文'))
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', okFirstIssue, beforeFile, emptyJ], { encoding: 'utf8' }).status, 0)

  // (a2) Legacy baseline (trees 9/12/13/14: sessionBinding present, NO sessionSegments/sessionBaseBinding)
  const legacyBaseSnap = JSON.parse(baseRun.stdout)
  legacyBaseSnap.previewRecords = legacyBaseSnap.previewRecords.map(({ sessionSegments: _s, sessionBaseBinding: _b, ...rest }: Record<string, unknown>) => rest)
  const legacyBeforeFile = join(dir, 'legacy-before.json')
  writeFileSync(legacyBeforeFile, JSON.stringify(legacyBaseSnap))
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', okFirstIssue, legacyBeforeFile, emptyJ], { encoding: 'utf8' }).status, 0,
    'legacy baseline with sessionBinding only must accept valid 1->3 first-issue')

  // (b) Legal multi-step: unknown(1-seg) -> first-issue -> superseded(3-seg)
  const okFirstIssueSup = join(dir, 'ok-first-issue-sup.sqlite')
  copyFileSync(file, okFirstIssueSup)
  {
    const d = new DatabaseSync(okFirstIssueSup)
    try {
      d.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id='c-unk-1seg'").run()
      d.prepare("UPDATE revision_previews SET session_digest=?,value_digest=NULL,expires=-1 WHERE id='p-unk-1seg'").run(threeSeg)
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', okFirstIssueSup, beforeFile, emptyJ], { encoding: 'utf8' }).status, 0)
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', okFirstIssueSup, legacyBeforeFile, emptyJ], { encoding: 'utf8' }).status, 0)

  // Negatives (ALL MUST exit 1 with audit_conflict):
  const extFaults: readonly [string, (d: DatabaseSync) => void, boolean][] = [
    ['session-hijack-seg0-changed', d => {
      d.prepare("UPDATE revision_jobs SET state='ready',replacement='首签正文' WHERE call_id='c-unk-1seg'").run()
      d.prepare("UPDATE revision_previews SET session_digest=?,value_digest=? WHERE id='p-unk-1seg'").run(
        sha('other-session') + ':' + scopeHex + ':' + headHex, fp('model', '首签正文'),
      )
    }, true],
    ['wrong-head-seg2-mismatch', d => {
      d.prepare("UPDATE revision_jobs SET state='ready',replacement='首签正文' WHERE call_id='c-unk-1seg'").run()
      d.prepare("UPDATE revision_previews SET session_digest=?,value_digest=? WHERE id='p-unk-1seg'").run(
        s0 + ':' + scopeHex + ':' + sha('wrong-head'), fp('model', '首签正文'),
      )
    }, false],
    ['malformed-2-segments', d => {
      d.prepare("UPDATE revision_previews SET session_digest=? WHERE id='p-unk-1seg'").run(s0 + ':' + scopeHex)
    }, false],
    ['readonly-unknown-must-not-convert-1-to-3', d => {
      d.prepare("UPDATE revision_previews SET session_digest=? WHERE id='p-unk-1seg'").run(threeSeg)
    }, true],
    ['already-issued-pending-must-not-convert-1-to-3', d => {
      d.prepare("UPDATE revision_previews SET session_digest=? WHERE id='p-pend-1seg'").run(threeSeg)
    }, true],
    ['terminal-cancelled-must-not-convert-1-to-3', d => {
      d.prepare("UPDATE revision_previews SET session_digest=? WHERE id='p-canc-1seg'").run(threeSeg)
    }, true],
    ['3-to-1-downgrade-forbidden', d => {
      d.prepare("UPDATE revision_previews SET session_digest=? WHERE id='p-pend-3seg'").run(s0)
    }, true],
    ['3-to-3-scope-tamper-forbidden', d => {
      d.prepare("UPDATE revision_previews SET session_digest=? WHERE id='p-pend-3seg'").run(s0 + ':' + sha('tampered-scope') + ':' + headHex)
    }, true],
    ['unknown-1-to-3-pre-preview-cancel-forbidden', d => {
      d.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id='c-unk-1seg'").run()
      d.prepare("UPDATE revision_previews SET session_digest=?,value_digest=NULL,expires=9007199254740990 WHERE id='p-unk-1seg'").run(threeSeg)
    }, true],
  ]
  for (const [label, mutate, baselineOnly] of extFaults) {
    const fDb = join(dir, 'extf-' + label + '.sqlite')
    copyFileSync(file, fDb)
    const fd = new DatabaseSync(fDb)
    try {
      mutate(fd)
      fd.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { fd.close() }
    if (!baselineOnly) {
      const rStandalone = spawnSync(process.execPath, ['tests/b043-audit.ts', fDb], { encoding: 'utf8' })
      assert.equal(rStandalone.status, 1, label + ' must fail standalone')
      assert.match(rStandalone.stderr, /\(audit_conflict\)/u, label)
    }
    for (const [bName, bPath] of [['current-base', beforeFile], ['legacy-base', legacyBeforeFile]] as const) {
      const rBase = spawnSync(process.execPath, ['tests/b043-audit.ts', fDb, bPath, emptyJ], { encoding: 'utf8' })
      assert.equal(rBase.status, 1, label + ' must fail ' + bName)
      assert.match(rBase.stderr, /\(audit_conflict\)/u, label + ' ' + bName)
    }
  }
})

test('independent observer CLI · sealed pending preview valueHash catches in-selection delivery tampering for direct replace and model rewrite (including UTF-16 & repeated excerpt)', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-pending-val-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = join(dir, 'site.sqlite')
  createLedgerDb(file, 8, [])
  const t0 = 1_700_000_000_000
  const body1 = '🎬 开场\n支持离线使用\n支持离线使用\n结尾'
  const start = body1.lastIndexOf(offline)
  const end = start + offline.length
  const dDirect = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', start, end, offline, '改为计划支持离线使用')
  const dModel = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', start, end, offline, '口语一点')
  const s3 = sha('tok-a') + ':' + fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', start, end, offline) + ':' + sha('ver-0')
  const db = new DatabaseSync(file)
  try {
    db.prepare("INSERT INTO tasks VALUES ('task-0','a','t0',?)").run(t0)
    db.prepare("INSERT INTO assistants VALUES ('task-0','writer',0)").run()
    db.prepare("INSERT INTO messages VALUES ('msg-v-0','task-0','task-0','organize',?,NULL,'a','a',?)").run(body1, t0)
    db.prepare("INSERT INTO versions VALUES ('ver-0','task-0',NULL,1,'msg-v-0',?)").run(body1)
    db.prepare("INSERT INTO files VALUES ('ver-0','file-0','正文.txt','note-f','keep')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-v-0','a','submit','k-v-0','task-0',NULL,'msg-v-0','ver-0',?)").run(fp('sub', body1))
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-0')").run(t0)
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-dir', 'a', 'k-dir', 'task-0', null, dDirect, 0, 'replace', s3, t0 + 60_000, fp('direct', '计划支持离线使用'),
    )
    db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-mod', 'a', 'k-mod', 'task-0', null, dModel, 0, 'rewrite', s3, t0 + 60_000, fp('model', '没网也能用'),
    )
    db.prepare('INSERT INTO revision_jobs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-mod', 'a', 'k-mod', 'task-0', null, dModel, 0, t0 + 10, 'model', 'ready', '没网也能用', 'ver-0',
    )
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { db.close() }

  const baseRun = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(baseRun.status, 0, baseRun.stderr)
  const beforeSnap = JSON.parse(baseRun.stdout)
  const beforeFile = join(dir, 'before.json')
  writeFileSync(beforeFile, baseRun.stdout)

  // 1. Clean direct replace delivery matches sealed pending preview -> exit 0
  const okDirect = join(dir, 'ok-direct.sqlite')
  copyFileSync(file, okDirect)
  {
    const d = new DatabaseSync(okDirect)
    try {
      const body2 = body1.slice(0, start) + '计划支持离线使用' + body1.slice(end)
      d.prepare("DELETE FROM revision_previews WHERE id='p-dir'").run()
      d.prepare("INSERT INTO messages VALUES ('m-v2','task-0','task-0','revise','改为计划支持离线使用',NULL,'a','a',?)").run(t0 + 100)
      d.prepare("INSERT INTO messages VALUES ('m-rep-v2','task-0','task-0','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 100)
      d.prepare("INSERT INTO versions VALUES ('ver-2','task-0','ver-0',2,'m-v2',?)").run(body2)
      d.prepare("INSERT INTO files VALUES ('ver-2','file-0','正文.txt','note-f','keep')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-v2','a','revise','k-dir','task-0',NULL,'m-v2','ver-2',?)").run(dDirect)
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2')").run(t0 + 100)
      d.prepare("INSERT INTO revisions VALUES ('ver-2','ver-0',?,?,?,'m-rep-v2','direct',NULL)").run(start, end, offline)
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', okDirect, beforeFile], { encoding: 'utf8' }).status, 0)

  // 2. Tamper ONLY in-selection text ('计划支持离线使用' -> '打算支持离线使用') -> MUST exit 1 (audit_conflict) with baseline!
  const badDirect = join(dir, 'bad-direct.sqlite')
  copyFileSync(okDirect, badDirect)
  {
    const d = new DatabaseSync(badDirect)
    try {
      d.prepare("UPDATE versions SET body=? WHERE id='ver-2'").run(body1.slice(0, start) + '打算支持离线使用' + body1.slice(end))
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  const rBadDirect = spawnSync(process.execPath, ['tests/b043-audit.ts', badDirect, beforeFile], { encoding: 'utf8' })
  assert.equal(rBadDirect.status, 1, 'tampered direct replacement after sealed pending preview must fail')
  assert.match(rBadDirect.stderr, /\(audit_conflict\)/u)
  assert.throws(() => reconcile(beforeSnap, audit(badDirect), [audit(badDirect).edits[0]!]))

  // 3. Clean simulated model rewrite delivery -> exit 0; 1-char tamper inside selection -> exit 1 (audit_conflict)
  const okModel = join(dir, 'ok-model.sqlite')
  copyFileSync(file, okModel)
  {
    const d = new DatabaseSync(okModel)
    try {
      const body2 = body1.slice(0, start) + '没网也能用' + body1.slice(end)
      d.prepare("DELETE FROM revision_previews WHERE id='p-mod'").run()
      d.prepare("UPDATE revision_jobs SET state='completed',replacement=NULL WHERE call_id='c-mod'").run()
      d.prepare("INSERT INTO messages VALUES ('m-v2m','task-0','task-0','revise','口语一点',NULL,'a','a',?)").run(t0 + 100)
      d.prepare("INSERT INTO messages VALUES ('m-rep-v2m','task-0','task-0','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 100)
      d.prepare("INSERT INTO versions VALUES ('ver-2m','task-0','ver-0',2,'m-v2m',?)").run(body2)
      d.prepare("INSERT INTO files VALUES ('ver-2m','file-0','正文.txt','note-f','keep')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-v2m','a','revise','k-mod','task-0',NULL,'m-v2m','ver-2m',?)").run(dModel)
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2m')").run(t0 + 100)
      d.prepare("INSERT INTO revisions VALUES ('ver-2m','ver-0',?,?,?,'m-rep-v2m','model','c-mod')").run(start, end, offline)
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', okModel, beforeFile], { encoding: 'utf8' }).status, 0)

  const badModel = join(dir, 'bad-model.sqlite')
  copyFileSync(okModel, badModel)
  {
    const d = new DatabaseSync(badModel)
    try {
      d.prepare("UPDATE versions SET body=? WHERE id='ver-2m'").run(body1.slice(0, start) + '没网也可以' + body1.slice(end))
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  const rBadModel = spawnSync(process.execPath, ['tests/b043-audit.ts', badModel, beforeFile], { encoding: 'utf8' })
  assert.equal(rBadModel.status, 1, 'tampered model replacement after sealed pending preview must fail')
  assert.match(rBadModel.stderr, /\(audit_conflict\)/u)
})

test('independent observer CLI · empty --legacy-witness, witness progress/move integrity, and ledger-contradiction priority over missing or bad witness', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-witness-prio-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const excerpt = '请于届时进行确认'
  const expectedBuiltin = '请在到时候确认一下'
  const body1 = '开场\n' + excerpt + '\n结尾'
  const start = body1.indexOf(excerpt)
  const end = start + excerpt.length
  const body2 = body1.slice(0, start) + expectedBuiltin + body1.slice(end)
  const dV2 = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', start, end, excerpt, '口语一点')

  // Build schema-4 witness with a legal pre-backup move on task-0 -> task-2
  const wPath = join(dir, 'witness-v4.sqlite')
  {
    const d = new DatabaseSync(wPath)
    try {
      d.exec(`
        PRAGMA foreign_keys=ON;
        CREATE TABLE site (id TEXT PRIMARY KEY) STRICT;
        CREATE TABLE identities (actor TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL) STRICT;
        CREATE TABLE sessions (digest TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, expires INTEGER NOT NULL) STRICT;
        CREATE TABLE grants (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, helper TEXT NOT NULL REFERENCES identities,
          permission TEXT NOT NULL, task TEXT NOT NULL, expires INTEGER NOT NULL, request_key TEXT, source_digest TEXT, revoked INTEGER NOT NULL DEFAULT 0) STRICT;
        CREATE TABLE tasks (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, title TEXT NOT NULL, created INTEGER NOT NULL) STRICT;
        CREATE TABLE assistants (task TEXT PRIMARY KEY REFERENCES tasks, helper TEXT NOT NULL REFERENCES identities, epoch INTEGER NOT NULL) STRICT;
        CREATE TABLE approvals (grant_id TEXT PRIMARY KEY REFERENCES grants, epoch INTEGER NOT NULL, state TEXT NOT NULL) STRICT;
        CREATE TABLE messages (id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks, assigned TEXT NOT NULL REFERENCES tasks,
          owner TEXT NOT NULL REFERENCES identities, author TEXT NOT NULL REFERENCES identities, created INTEGER NOT NULL,
          kind TEXT NOT NULL, text TEXT NOT NULL, addition TEXT) STRICT;
        CREATE TABLE versions (id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks, base TEXT REFERENCES versions,
          number INTEGER NOT NULL, message TEXT NOT NULL REFERENCES messages, body TEXT NOT NULL) STRICT;
        CREATE TABLE files (version TEXT PRIMARY KEY REFERENCES versions, file_id TEXT NOT NULL, filename TEXT NOT NULL, note_id TEXT NOT NULL, note TEXT NOT NULL) STRICT;
        CREATE TABLE receipts (id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, operation TEXT NOT NULL,
          request_key TEXT NOT NULL, task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants,
          message TEXT NOT NULL REFERENCES messages, version TEXT REFERENCES versions, request_digest TEXT) STRICT;
        CREATE TABLE progress (seq INTEGER PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, task TEXT NOT NULL REFERENCES tasks,
          updated INTEGER NOT NULL, version TEXT NOT NULL REFERENCES versions) STRICT;
        CREATE TABLE revision_jobs (call_id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, request_key TEXT NOT NULL,
          task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL, epoch INTEGER NOT NULL,
          created INTEGER NOT NULL, engine TEXT NOT NULL, state TEXT NOT NULL, replacement TEXT) STRICT;
        CREATE TABLE revisions (version TEXT PRIMARY KEY REFERENCES versions, expected TEXT NOT NULL REFERENCES versions,
          start INTEGER NOT NULL, end INTEGER NOT NULL, excerpt TEXT NOT NULL, reply TEXT UNIQUE NOT NULL REFERENCES messages,
          engine TEXT NOT NULL, call_id TEXT UNIQUE REFERENCES revision_jobs) STRICT;
        PRAGMA user_version=4;
      `)
      d.prepare("INSERT INTO site VALUES ('site-audit-test')").run()
      d.prepare("INSERT INTO identities VALUES ('a',?),('writer',?)").run(sha('ta'), sha('tw'))
      d.prepare("INSERT INTO tasks VALUES ('task-0','a','t0',?),('task-2','a','t2',?)").run(t0, t0)
      d.prepare("INSERT INTO assistants VALUES ('task-0','writer',0),('task-2','writer',0)").run()
      d.prepare("INSERT INTO messages VALUES ('msg-v-0','task-0','task-0','a','a',?,'organize',?,NULL)").run(t0, body1)
      d.prepare("INSERT INTO versions VALUES ('ver-0','task-0',NULL,1,'msg-v-0',?)").run(body1)
      d.prepare("INSERT INTO files VALUES ('ver-0','file-0','正文.txt','note-f','keep')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-v-0','a','submit','k-v-0','task-0',NULL,'msg-v-0','ver-0',?)").run(fp('sub', body1))
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-0')").run(t0)
      d.prepare("INSERT INTO messages VALUES ('msg-t2','task-2','task-2','a','a',?,'organize','二稿',NULL)").run(t0)
      d.prepare("INSERT INTO versions VALUES ('ver-t2','task-2',NULL,1,'msg-t2','二稿')").run()
      d.prepare("INSERT INTO files VALUES ('ver-t2','file-t2','正文.txt','note-t2','')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-t2','a','submit','k-t2','task-2',NULL,'msg-t2','ver-t2',?)").run(fp('sub', '二稿'))
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-2',?,'ver-t2')").run(t0)
      d.prepare("INSERT INTO messages VALUES ('m-v2','task-0','task-2','a','a',?,'revise','口语一点',NULL)").run(t0 + 100)
      d.prepare("INSERT INTO messages VALUES ('m-rep-v2','task-0','task-0','a','writer',?,'reply','已修改选中处，另存为 V2。',NULL)").run(t0 + 100)
      d.prepare("INSERT INTO versions VALUES ('ver-2','task-0','ver-0',2,'m-v2',?)").run(body2)
      d.prepare("INSERT INTO files VALUES ('ver-2','file-0','正文.txt','note-f','keep')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-v2','a','revise','k-v2','task-0',NULL,'m-v2','ver-2',?)").run(dV2)
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2')").run(t0 + 100)
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2'),('a','task-2',?,'ver-t2')").run(t0 + 110, t0 + 110)
      d.prepare("INSERT INTO receipts VALUES ('rc-mv-w','a','move','k-mv-w','task-2',NULL,'m-v2',NULL,?)").run(fp('task-0', 'm-v2', 'task-2'))
      d.prepare("INSERT INTO revision_jobs VALUES ('call-v2','a','k-v2','task-0',NULL,?,0,?,'builtin','completed',NULL)").run(dV2, t0 + 90)
      d.prepare("INSERT INTO revisions VALUES ('ver-2','ver-0',?,?,?,'m-rep-v2','builtin','call-v2')").run(start, end, excerpt)
    } finally { d.close() }
  }

  // Build upgraded v8 DB where m-v2 stayed on task-0 (or moved differently -> independent move histories!)
  const curDb = join(dir, 'current-v8.sqlite')
  createLedgerDb(curDb, 8, [])
  {
    const d = new DatabaseSync(curDb)
    try {
      d.prepare("INSERT INTO tasks VALUES ('task-0','a','t0',?),('task-2','a','t2',?)").run(t0, t0)
      d.prepare("INSERT INTO assistants VALUES ('task-0','writer',0),('task-2','writer',0)").run()
      d.prepare("INSERT INTO messages VALUES ('msg-v-0','task-0','task-0','organize',?,NULL,'a','a',?)").run(body1, t0)
      d.prepare("INSERT INTO versions VALUES ('ver-0','task-0',NULL,1,'msg-v-0',?)").run(body1)
      d.prepare("INSERT INTO files VALUES ('ver-0','file-0','正文.txt','note-f','keep')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-v-0','a','submit','k-v-0','task-0',NULL,'msg-v-0','ver-0',?)").run(fp('sub', body1))
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-0')").run(t0)
      d.prepare("INSERT INTO messages VALUES ('msg-t2','task-2','task-2','organize','二稿',NULL,'a','a',?)").run(t0)
      d.prepare("INSERT INTO versions VALUES ('ver-t2','task-2',NULL,1,'msg-t2','二稿')").run()
      d.prepare("INSERT INTO files VALUES ('ver-t2','file-t2','正文.txt','note-t2','')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-t2','a','submit','k-t2','task-2',NULL,'msg-t2','ver-t2',?)").run(fp('sub', '二稿'))
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-2',?,'ver-t2')").run(t0)
      d.prepare("INSERT INTO messages VALUES ('m-v2','task-0','task-0','revise','口语一点',NULL,'a','a',?)").run(t0 + 100)
      d.prepare("INSERT INTO messages VALUES ('m-rep-v2','task-0','task-2','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 100)
      d.prepare("INSERT INTO versions VALUES ('ver-2','task-0','ver-0',2,'m-v2',?)").run(body2)
      d.prepare("INSERT INTO files VALUES ('ver-2','file-0','正文.txt','note-f','keep')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-v2','a','revise','k-v2','task-0',NULL,'m-v2','ver-2',?)").run(dV2)
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2')").run(t0 + 100)
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2'),('a','task-2',?,'ver-t2')").run(t0 + 110, t0 + 110)
      d.prepare("INSERT INTO receipts VALUES ('rc-mv-c','a','move','k-mv-c','task-2',NULL,'m-rep-v2',NULL,?)").run(fp('task-0', 'm-rep-v2', 'task-2'))
      d.prepare("INSERT INTO revision_jobs VALUES ('call-v2','a','k-v2','task-0',NULL,?,0,?,'builtin','completed',NULL,NULL)").run(dV2, t0 + 90)
      d.prepare("INSERT INTO revisions VALUES ('ver-2','ver-0',?,?,?,'m-rep-v2','builtin','call-v2')").run(start, end, excerpt)
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }

  // 1. Valid witness + --legacy-deliveries with independent legal moves on witness vs current DB -> exit 0
  const delivFile13 = join(dir, 'deliv-13.jsonl')
  writeFileSync(delivFile13, JSON.stringify({
    siteId: 'site-audit-test', receiptId: 'rc-v2', actor: 'a', taskId: 'task-0',
    baseVersionId: 'ver-0', expectedLatestVersionId: 'ver-0', fileId: 'file-0',
    start, end, number: 2, keyHash: sha('k-v2'), inputHash: dV2,
    versionId: 'ver-2', messageId: 'm-v2', replyId: 'm-rep-v2', engine: 'builtin',
    sourceBodyHash: sha(body1), bodyHash: sha(body2),
    filenameHash: sha('正文.txt'), noteHash: sha('keep'),
  }) + '\n')
  const okRes = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-witness', wPath, '--legacy-deliveries', delivFile13], { encoding: 'utf8' })
  assert.equal(okRes.status, 0, okRes.stderr)
  const beforeFile = join(dir, 'before.json')
  const extraJ = join(dir, 'extra.jsonl')
  writeFileSync(beforeFile, okRes.stdout)
  writeFileSync(extraJ, JSON.stringify({ receiptId: 'fake-extra-receipt' }) + '\n')

  // 2. Explicit empty --legacy-witness "" and --legacy-witness= MUST fail witness_invalid on BOTH clean DB and NULL-expected DB!
  const cleanDb = join(dir, 'clean-v8.sqlite')
  createLedgerDb(cleanDb, 8, [{ focus: offline, question: '请问。资料是否支持这句话？', notes: [yesOffline], outcome: 'supported', answer: supportedAnswer('验证通过') }])
  for (const target of [cleanDb, curDb]) {
    for (const args of [['--legacy-witness', ''], ['--legacy-witness='], ['--legacy-deliveries', ''], ['--legacy-deliveries=']] as const) {
      const r = spawnSync(process.execPath, ['tests/b043-audit.ts', target, ...args], { encoding: 'utf8' })
      assert.equal(r.status, 1)
      assert.match(r.stderr, /\(witness_invalid\)/u)
    }
  }

  // 3. Witness internal integrity: missing progress row AND unreceipted assigned change -> witness_invalid!
  const wNoProg = join(dir, 'w-no-prog.sqlite')
  copyFileSync(wPath, wNoProg)
  {
    const d = new DatabaseSync(wNoProg)
    try { d.prepare("DELETE FROM progress WHERE version='ver-2'").run() } finally { d.close() }
  }
  const rNoProg = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-witness', wNoProg, '--legacy-deliveries', delivFile13], { encoding: 'utf8' })
  assert.equal(rNoProg.status, 1)
  assert.match(rNoProg.stderr, /\(witness_invalid\)/u)

  const wBadMove = join(dir, 'w-bad-move.sqlite')
  copyFileSync(wPath, wBadMove)
  {
    const d = new DatabaseSync(wBadMove)
    try { d.prepare("UPDATE messages SET assigned='task-2' WHERE id='m-rep-v2'").run() } finally { d.close() }
  }
  const rBadMove = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, '--legacy-witness', wBadMove, '--legacy-deliveries', delivFile13], { encoding: 'utf8' })
  assert.equal(rBadMove.status, 1)
  assert.match(rBadMove.stderr, /\(witness_invalid\)/u)

  // 4. Ledger contradiction (extra receipt in success.jsonl) MUST report audit_conflict even when witness is missing, corrupt, or empty!
  const wCorrupt = join(dir, 'w-corrupt.sqlite')
  writeFileSync(wCorrupt, 'corrupt-bytes')
  for (const extraArgs of [[], ['--legacy-witness', wCorrupt], ['--legacy-witness', ''], ['--legacy-witness=']] as const) {
    const r = spawnSync(process.execPath, ['tests/b043-audit.ts', curDb, beforeFile, extraJ, ...extraArgs], { encoding: 'utf8' })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /\(audit_conflict\)/u, 'ledger contradiction must beat witness status for ' + JSON.stringify(extraArgs))
  }
})

test('independent observer CLI · reverse revise-to-revisions bijection and historical owner assistant identity (preserving post-delivery switches and non-revise versions)', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-rev-link-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const file = join(dir, 'site.sqlite')
  createLedgerDb(file, 8, [])
  const excerpt = '请于届时进行确认'
  const expectedBuiltin = '请在到时候确认一下'
  const body1 = '开场\n' + excerpt + '\n支持离线使用\n结尾'
  const bStart = body1.indexOf(excerpt), bEnd = bStart + excerpt.length
  const body2 = body1.slice(0, bStart) + expectedBuiltin + body1.slice(bEnd)
  const dStart = body2.indexOf(offline), dEnd = dStart + offline.length
  const body3 = body2.slice(0, dStart) + '计划支持离线使用' + body2.slice(dEnd)
  const body4 = body3 + '\n补充说明'
  const dV2 = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', bStart, bEnd, excerpt, '口语一点')
  const dV3 = fp('task-0', 'ver-2', 'ver-2', 'file-0', '正文.txt', dStart, dEnd, offline, '改为计划支持离线使用')
  const dT2V2 = fp('task-2', 'ver-t2-0', 'ver-t2-0', 'file-t2', '正文.txt', 0, 4, '支持离线', '改为离线可用')

  const db = new DatabaseSync(file)
  try {
    db.prepare("INSERT INTO identities VALUES ('reader',?)").run(sha('tok-r'))
    db.prepare("INSERT INTO tasks VALUES ('task-0','a','t0',?),('task-2','a','t2',?)").run(t0, t0)
    db.prepare("INSERT INTO assistants VALUES ('task-0','writer',0),('task-2','writer',0)").run()
    db.prepare("INSERT INTO messages VALUES ('m-v1','task-0','task-0','organize',?,NULL,'a','a',?)").run(body1, t0)
    db.prepare("INSERT INTO versions VALUES ('ver-0','task-0',NULL,1,'m-v1',?)").run(body1)
    db.prepare("INSERT INTO files VALUES ('ver-0','file-0','正文.txt','n-0','keep')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-v1','a','submit','k-v1','task-0',NULL,'m-v1','ver-0',?)").run(fp('sub', body1))
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-0')").run(t0)

    // V2: owner builtin revision
    db.prepare("INSERT INTO messages VALUES ('m-v2','task-0','task-0','revise','口语一点',NULL,'a','a',?)").run(t0 + 100)
    db.prepare("INSERT INTO messages VALUES ('m-rep-v2','task-0','task-0','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 100)
    db.prepare("INSERT INTO versions VALUES ('ver-2','task-0','ver-0',2,'m-v2',?)").run(body2)
    db.prepare("INSERT INTO files VALUES ('ver-2','file-0','正文.txt','n-0','keep')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-v2','a','revise','k-v2','task-0',NULL,'m-v2','ver-2',?)").run(dV2)
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2')").run(t0 + 100)
    db.prepare("INSERT INTO revision_jobs VALUES ('call-v2','a','k-v2','task-0',NULL,?,0,?,'builtin','completed',NULL,'ver-0')").run(dV2, t0 + 90)
    db.prepare("INSERT INTO revisions VALUES ('ver-2','ver-0',?,?,?,'m-rep-v2','builtin','call-v2')").run(bStart, bEnd, excerpt)

    // V3: owner direct replace revision (call_id IS NULL)
    db.prepare("INSERT INTO messages VALUES ('m-v3','task-0','task-0','revise','改为计划支持离线使用',NULL,'a','a',?)").run(t0 + 200)
    db.prepare("INSERT INTO messages VALUES ('m-rep-v3','task-0','task-0','reply','已修改选中处，另存为 V3。',NULL,'a','writer',?)").run(t0 + 200)
    db.prepare("INSERT INTO versions VALUES ('ver-3','task-0','ver-2',3,'m-v3',?)").run(body3)
    db.prepare("INSERT INTO files VALUES ('ver-3','file-0','正文.txt','n-0','keep')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-v3','a','revise','k-v3','task-0',NULL,'m-v3','ver-3',?)").run(dV3)
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-3')").run(t0 + 200)
    db.prepare("INSERT INTO revisions VALUES ('ver-3','ver-2',?,?,?,'m-rep-v3','direct',NULL)").run(dStart, dEnd, offline)

    // V4: non-revise append version + finalize draft_action (MUST continue passing!)
    db.prepare("INSERT INTO messages VALUES ('m-v4','task-0','task-0','append','补充说明',NULL,'a','a',?)").run(t0 + 300)
    db.prepare("INSERT INTO versions VALUES ('ver-4','task-0','ver-3',4,'m-v4',?)").run(body4)
    db.prepare("INSERT INTO files VALUES ('ver-4','file-0','正文.txt','n-0','keep')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-v4','a','append','k-v4','task-0',NULL,'m-v4','ver-4',?)").run(fp('app', body4))
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-4')").run(t0 + 300)
    db.prepare("INSERT INTO messages VALUES ('m-fin','task-0','task-0','finalize','定稿',NULL,'a','a',?)").run(t0 + 400)
    db.prepare("INSERT INTO messages VALUES ('m-fin-rep','task-0','task-0','reply','已把 V4 标为定稿。',NULL,'a','writer',?)").run(t0 + 400)
    db.prepare("INSERT INTO receipts VALUES ('rc-fin','a','finalize','k-fin','task-0',NULL,'m-fin',NULL,?)").run(fp('finalize', 'task-0', 'ver-4', '定稿', 0))
    db.prepare("INSERT INTO draft_actions VALUES ('task-0','ver-4','rc-fin',1,'m-fin-rep',NULL)").run()

    // task-2: delegated direct replace V2 (writer, call_id IS NULL)
    db.prepare("INSERT INTO messages VALUES ('m-t2-v1','task-2','task-2','organize','支持离线测试',NULL,'a','a',?)").run(t0)
    db.prepare("INSERT INTO versions VALUES ('ver-t2-0','task-2',NULL,1,'m-t2-v1','支持离线测试')").run()
    db.prepare("INSERT INTO files VALUES ('ver-t2-0','file-t2','正文.txt','n-t2','')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-t2-v1','a','submit','k-t2-v1','task-2',NULL,'m-t2-v1','ver-t2-0',?)").run(fp('sub', 't2'))
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-2',?,'ver-t2-0')").run(t0)
    db.prepare("INSERT INTO grants VALUES ('g-t2-v2','a','writer','revise','task-2',?,'k-t2-v2',?,0)").run(t0 + 60_000, dT2V2)
    db.prepare("INSERT INTO approvals VALUES ('g-t2-v2',0,'approved')").run()
    db.prepare("INSERT INTO messages VALUES ('m-t2-v2','task-2','task-2','revise','改为离线可用',NULL,'a','writer',?)").run(t0 + 150)
    db.prepare("INSERT INTO messages VALUES ('m-t2-rep-v2','task-2','task-2','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 150)
    db.prepare("INSERT INTO versions VALUES ('ver-t2-2','task-2','ver-t2-0',2,'m-t2-v2','离线可用测试')").run()
    db.prepare("INSERT INTO files VALUES ('ver-t2-2','file-t2','正文.txt','n-t2','')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc-t2-v2','writer','revise','k-t2-v2','task-2','g-t2-v2','m-t2-v2','ver-t2-2',?)").run(dT2V2)
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-2',?,'ver-t2-2')").run(t0 + 150)
    db.prepare("INSERT INTO revisions VALUES ('ver-t2-2','ver-t2-0',0,4,'支持离线','m-t2-rep-v2','direct',NULL)").run()
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } finally { db.close() }

  // 1. Clean baseline with owner builtin (sealed via --legacy-deliveries), owner direct, delegated direct, append, and finalize -> exit 0
  const deliv14Base = {
    siteId: 'site-audit-test', receiptId: 'rc-v2', actor: 'a', taskId: 'task-0',
    baseVersionId: 'ver-0', expectedLatestVersionId: 'ver-0', fileId: 'file-0',
    start: bStart, end: bEnd, number: 2, keyHash: sha('k-v2'), inputHash: dV2,
    versionId: 'ver-2', messageId: 'm-v2', replyId: 'm-rep-v2', engine: 'builtin',
    sourceBodyHash: sha(body1), bodyHash: sha(body2),
    filenameHash: sha('正文.txt'), noteHash: sha('keep'),
  }
  const deliv14File = join(dir, 'deliv-14.jsonl')
  writeFileSync(deliv14File, JSON.stringify(deliv14Base) + '\n')
  const okRun = spawnSync(process.execPath, ['tests/b043-audit.ts', file, '--legacy-deliveries', deliv14File], { encoding: 'utf8' })
  assert.equal(okRun.status, 0, okRun.stderr)

  // 2. Legal post-delivery assistant switch (epoch 0 -> epoch 1, helper writer -> reader) preserving historical reply.author='writer' -> exit 0!
  const legalSwitch = join(dir, 'legal-switch.sqlite')
  copyFileSync(file, legalSwitch)
  {
    const d = new DatabaseSync(legalSwitch)
    try {
      d.prepare("UPDATE assistants SET helper='reader',epoch=1 WHERE task='task-0'").run()
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  const rSwitch = spawnSync(process.execPath, ['tests/b043-audit.ts', legalSwitch, '--legacy-deliveries', deliv14File], { encoding: 'utf8' })
  assert.equal(rSwitch.status, 0, rSwitch.stderr)

  // 3. New owner model revision AFTER switch (epoch=1, job.epoch=1, currentHelper='reader'):
  //    reply.author='reader' passes; tampering reply.author='writer' fails audit_conflict!
  const postSwitchOk = join(dir, 'post-switch-ok.sqlite')
  copyFileSync(legalSwitch, postSwitchOk)
  const mStart = body4.indexOf('补充说明'), mEnd = mStart + 4
  const body5 = body4.slice(0, mStart) + '再补一句' + body4.slice(mEnd)
  const dV5 = fp('task-0', 'ver-4', 'ver-4', 'file-0', '正文.txt', mStart, mEnd, '补充说明', '口语一点')
  {
    const d = new DatabaseSync(postSwitchOk)
    try {
      d.prepare("INSERT INTO messages VALUES ('m-v5','task-0','task-0','revise','口语一点',NULL,'a','a',?)").run(t0 + 500)
      d.prepare("INSERT INTO messages VALUES ('m-rep-v5','task-0','task-0','reply','已修改选中处，另存为 V5。',NULL,'a','reader',?)").run(t0 + 500)
      d.prepare("INSERT INTO versions VALUES ('ver-5','task-0','ver-4',5,'m-v5',?)").run(body5)
      d.prepare("INSERT INTO files VALUES ('ver-5','file-0','正文.txt','n-0','keep')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-v5','a','revise','k-v5','task-0',NULL,'m-v5','ver-5',?)").run(dV5)
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-5')").run(t0 + 500)
      d.prepare("INSERT INTO revision_jobs VALUES ('call-v5','a','k-v5','task-0',NULL,?,1,?,'model','completed',NULL,'ver-4')").run(dV5, t0 + 490)
      d.prepare("INSERT INTO revisions VALUES ('ver-5','ver-4',?,?,?,'m-rep-v5','model','call-v5')").run(mStart, mEnd, '补充说明')
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  const deliv14PostFile = join(dir, 'deliv-14-post.jsonl')
  writeFileSync(deliv14PostFile, [
    deliv14Base,
    {
      siteId: 'site-audit-test', receiptId: 'rc-v5', actor: 'a', taskId: 'task-0',
      baseVersionId: 'ver-4', expectedLatestVersionId: 'ver-4', fileId: 'file-0',
      start: mStart, end: mEnd, number: 5, keyHash: sha('k-v5'), inputHash: dV5,
      versionId: 'ver-5', messageId: 'm-v5', replyId: 'm-rep-v5', engine: 'model',
      sourceBodyHash: sha(body4), bodyHash: sha(body5),
      filenameHash: sha('正文.txt'), noteHash: sha('keep'),
    },
  ].map(r => JSON.stringify(r)).join('\n') + '\n')
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', postSwitchOk, '--legacy-deliveries', deliv14PostFile], { encoding: 'utf8' }).status, 0)

  const postSwitchBad = join(dir, 'post-switch-bad.sqlite')
  copyFileSync(postSwitchOk, postSwitchBad)
  {
    const d = new DatabaseSync(postSwitchBad)
    try {
      d.prepare("UPDATE messages SET author='writer' WHERE id='m-rep-v5'").run()
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  const rPostBad = spawnSync(process.execPath, ['tests/b043-audit.ts', postSwitchBad], { encoding: 'utf8' })
  assert.equal(rPostBad.status, 1)
  assert.match(rPostBad.stderr, /\(audit_conflict\)/u)

  // 4. All single-mutation tampering faults MUST fail standalone audit with audit_conflict:
  const linkFaults: readonly [string, (d: DatabaseSync) => void][] = [
    ['delete-owner-direct-revision-row', d => { d.prepare("DELETE FROM revisions WHERE version='ver-3'").run() }],
    ['delete-delegated-direct-revision-row', d => { d.prepare("DELETE FROM revisions WHERE version='ver-t2-2'").run() }],
    ['delete-owner-builtin-revision-row', d => { d.prepare("DELETE FROM revisions WHERE version='ver-2'").run() }],
    ['wrong-helper-owner-builtin-epoch0', d => { d.prepare("UPDATE messages SET author='reader' WHERE id='m-rep-v2'").run() }],
    ['wrong-helper-owner-direct-epoch0', d => { d.prepare("UPDATE messages SET author='reader' WHERE id='m-rep-v3'").run() }],
    ['wrong-helper-delegated-reply', d => { d.prepare("UPDATE messages SET author='reader' WHERE id='m-t2-rep-v2'").run() }],
  ]
  for (const [label, mutate] of linkFaults) {
    const fDb = join(dir, 'lf-' + label + '.sqlite')
    copyFileSync(file, fDb)
    const fd = new DatabaseSync(fDb)
    try {
      mutate(fd)
      fd.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { fd.close() }
    const res = spawnSync(process.execPath, ['tests/b043-audit.ts', fDb], { encoding: 'utf8' })
    assert.equal(res.status, 1, label + ' must fail standalone')
    assert.match(res.stderr, /\(audit_conflict\)/u, label + ' must report audit_conflict')
  }
})

test('independent observer CLI & API · delegated task.revise grantIdHash strict reconciliation, --legacy-journal provenance, and error precedence (Lead ruling msg_2e2df2783325)', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-grant-journal-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const baseDb = join(dir, 'base.sqlite')
  createLedgerDb(baseDb, 8, [])

  const excerptB = '请于届时进行确认'
  const expectedB = '请在到时候确认一下'
  const body1 = '开场\n支持离线使用\n' + excerptB + '\n尾巴正文\n结尾'
  const s1 = body1.indexOf(offline), e1 = s1 + offline.length
  const body2 = body1.slice(0, s1) + '计划支持离线使用' + body1.slice(e1)
  const s2 = body2.indexOf(excerptB), e2 = s2 + excerptB.length
  const body3 = body2.slice(0, s2) + expectedB + body2.slice(e2)
  const s3 = body3.indexOf('尾巴正文'), e3 = s3 + 4
  const body4 = body3.slice(0, s3) + '自然收尾' + body3.slice(e3)
  const s4 = body4.indexOf('结尾'), e4 = s4 + 2
  const body5 = body4.slice(0, s4) + '终章' + body4.slice(e4)

  const dDirect = fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', s1, e1, offline, '改为计划支持离线使用')
  const dBuiltin = fp('task-0', 'ver-2', 'ver-2', 'file-0', '正文.txt', s2, e2, excerptB, '口语一点')
  const dModel = fp('task-0', 'ver-3', 'ver-3', 'file-0', '正文.txt', s3, e3, '尾巴正文', '再自然点')
  const dOwner = fp('task-0', 'ver-4', 'ver-4', 'file-0', '正文.txt', s4, e4, '结尾', '改为终章')

  {
    const db = new DatabaseSync(baseDb)
    try {
      db.prepare("INSERT INTO tasks VALUES ('task-0','a','t0',?)").run(t0)
      db.prepare("INSERT INTO assistants VALUES ('task-0','writer',0)").run()
      db.prepare("INSERT INTO messages VALUES ('m-v1','task-0','task-0','organize',?,NULL,'a','a',?)").run(body1, t0)
      db.prepare("INSERT INTO versions VALUES ('ver-0','task-0',NULL,1,'m-v1',?)").run(body1)
      db.prepare("INSERT INTO files VALUES ('ver-0','file-0','正文.txt','n-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v1','a','submit','k-v1','task-0',NULL,'m-v1','ver-0',?)").run(fp('sub', body1))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-0')").run(t0)
      const addGrant = (id: string, key: string, digest: string, revoked = 0) => {
        db.prepare("INSERT INTO grants VALUES (?,'a','writer','revise','task-0',?,?,?,?)").run(id, t0 + 600_000, key, digest, revoked)
        db.prepare("INSERT INTO approvals VALUES (?,0,'approved')").run(id)
      }
      addGrant('g-dir-1', 'k-dir', dDirect, 0)
      addGrant('g-dir-2', 'k-dir', dDirect, 0)
      addGrant('g-bi-old', 'k-bi', dBuiltin, 1)
      addGrant('g-bi-1', 'k-bi', dBuiltin, 0)
      addGrant('g-mod-1', 'k-mod', dModel, 0)
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }

  const preBeforeSnap = audit(baseDb)
  const preBeforeFile = join(dir, 'pre-before.json')
  writeFileSync(preBeforeFile, JSON.stringify(preBeforeSnap))

  const pendingDb = join(dir, 'pending.sqlite')
  copyFileSync(baseDb, pendingDb)
  {
    const db = new DatabaseSync(pendingDb)
    try {
      const s3Seg = sha('tok-w') + ':' + fp('task-0', 'ver-0', 'ver-0', 'file-0', '正文.txt', s1, e1, offline) + ':' + sha('ver-0')
      db.prepare('INSERT INTO revision_previews VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        'prev-dir', 'writer', 'k-dir', 'task-0', 'g-dir-2', dDirect, 0, 'replace', s3Seg, t0 + 60_000, fp('direct', '计划支持离线使用'),
      )
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }
  const pendingBeforeSnap = audit(pendingDb)
  const pendingBeforeFile = join(dir, 'pending-before.json')
  writeFileSync(pendingBeforeFile, JSON.stringify(pendingBeforeSnap))

  const deliveredDb = join(dir, 'delivered.sqlite')
  copyFileSync(baseDb, deliveredDb)
  {
    const db = new DatabaseSync(deliveredDb)
    try {
      db.prepare("INSERT INTO messages VALUES ('m-v2','task-0','task-0','revise','改为计划支持离线使用',NULL,'a','writer',?)").run(t0 + 100)
      db.prepare("INSERT INTO messages VALUES ('m-rep-v2','task-0','task-0','reply','已修改选中处，另存为 V2。',NULL,'a','writer',?)").run(t0 + 100)
      db.prepare("INSERT INTO versions VALUES ('ver-2','task-0','ver-0',2,'m-v2',?)").run(body2)
      db.prepare("INSERT INTO files VALUES ('ver-2','file-0','正文.txt','n-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v2','writer','revise','k-dir','task-0','g-dir-2','m-v2','ver-2',?)").run(dDirect)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-2')").run(t0 + 100)
      db.prepare("INSERT INTO revisions VALUES ('ver-2','ver-0',?,?,?,'m-rep-v2','direct',NULL)").run(s1, e1, offline)

      db.prepare("INSERT INTO messages VALUES ('m-v3','task-0','task-0','revise','口语一点',NULL,'a','writer',?)").run(t0 + 200)
      db.prepare("INSERT INTO messages VALUES ('m-rep-v3','task-0','task-0','reply','已修改选中处，另存为 V3。',NULL,'a','writer',?)").run(t0 + 200)
      db.prepare("INSERT INTO versions VALUES ('ver-3','task-0','ver-2',3,'m-v3',?)").run(body3)
      db.prepare("INSERT INTO files VALUES ('ver-3','file-0','正文.txt','n-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v3','writer','revise','k-bi','task-0','g-bi-1','m-v3','ver-3',?)").run(dBuiltin)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-3')").run(t0 + 200)
      db.prepare("INSERT INTO revision_jobs VALUES ('c-bi','writer','k-bi','task-0','g-bi-1',?,0,?,'builtin','completed',NULL,'ver-2')").run(dBuiltin, t0 + 190)
      db.prepare("INSERT INTO revisions VALUES ('ver-3','ver-2',?,?,?,'m-rep-v3','builtin','c-bi')").run(s2, e2, excerptB)

      db.prepare("INSERT INTO messages VALUES ('m-v4','task-0','task-0','revise','再自然点',NULL,'a','writer',?)").run(t0 + 300)
      db.prepare("INSERT INTO messages VALUES ('m-rep-v4','task-0','task-0','reply','已修改选中处，另存为 V4。',NULL,'a','writer',?)").run(t0 + 300)
      db.prepare("INSERT INTO versions VALUES ('ver-4','task-0','ver-3',4,'m-v4',?)").run(body4)
      db.prepare("INSERT INTO files VALUES ('ver-4','file-0','正文.txt','n-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v4','writer','revise','k-mod','task-0','g-mod-1','m-v4','ver-4',?)").run(dModel)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-4')").run(t0 + 300)
      db.prepare("INSERT INTO revision_jobs VALUES ('c-mod','writer','k-mod','task-0','g-mod-1',?,0,?,'model','completed',NULL,'ver-3')").run(dModel, t0 + 290)
      db.prepare("INSERT INTO revisions VALUES ('ver-4','ver-3',?,?,?,'m-rep-v4','model','c-mod')").run(s3, e3, '尾巴正文')

      db.prepare("INSERT INTO messages VALUES ('m-v5','task-0','task-0','revise','改为终章',NULL,'a','a',?)").run(t0 + 400)
      db.prepare("INSERT INTO messages VALUES ('m-rep-v5','task-0','task-0','reply','已修改选中处，另存为 V5。',NULL,'a','writer',?)").run(t0 + 400)
      db.prepare("INSERT INTO versions VALUES ('ver-5','task-0','ver-4',5,'m-v5',?)").run(body5)
      db.prepare("INSERT INTO files VALUES ('ver-5','file-0','正文.txt','n-0','keep')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v5','a','revise','k-own','task-0',NULL,'m-v5','ver-5',?)").run(dOwner)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','task-0',?,'ver-5')").run(t0 + 400)
      db.prepare("INSERT INTO revisions VALUES ('ver-5','ver-4',?,?,?,'m-rep-v5','direct',NULL)").run(s4, e4, '结尾')
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }

  const swappedDb = join(dir, 'swapped.sqlite')
  copyFileSync(deliveredDb, swappedDb)
  {
    const db = new DatabaseSync(swappedDb)
    try {
      db.prepare("UPDATE receipts SET grant_id='g-dir-1' WHERE id='rc-v2'").run()
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }

  const deliv15File = join(dir, 'deliv-15.jsonl')
  writeFileSync(deliv15File, [
    {
      siteId: 'site-audit-test', receiptId: 'rc-v3', actor: 'writer', taskId: 'task-0',
      baseVersionId: 'ver-2', expectedLatestVersionId: 'ver-2', fileId: 'file-0',
      start: s2, end: e2, number: 3, keyHash: sha('k-bi'), inputHash: dBuiltin, grantIdHash: sha('g-bi-1'),
      versionId: 'ver-3', messageId: 'm-v3', replyId: 'm-rep-v3', engine: 'builtin',
      sourceBodyHash: sha(body2), bodyHash: sha(body3),
      filenameHash: sha('正文.txt'), noteHash: sha('keep'),
    },
    {
      siteId: 'site-audit-test', receiptId: 'rc-v4', actor: 'writer', taskId: 'task-0',
      baseVersionId: 'ver-3', expectedLatestVersionId: 'ver-3', fileId: 'file-0',
      start: s3, end: e3, number: 4, keyHash: sha('k-mod'), inputHash: dModel, grantIdHash: sha('g-mod-1'),
      versionId: 'ver-4', messageId: 'm-v4', replyId: 'm-rep-v4', engine: 'model',
      sourceBodyHash: sha(body3), bodyHash: sha(body4),
      filenameHash: sha('正文.txt'), noteHash: sha('keep'),
    },
  ].map(r => JSON.stringify(r)).join('\n') + '\n')

  const delSnap = audit(deliveredDb, undefined, { legacyDeliveries: deliv15File })
  const swapSnap = audit(swappedDb, undefined, { legacyDeliveries: deliv15File })
  for (const e of delSnap.edits) assert.equal('grantIdHash' in e, false)

  const strictJournalRows: Record<string, unknown>[] = [
    delSnap.edits[3]!,
    { ...delSnap.edits[1]!, grantIdHash: sha('g-bi-1') },
    { ...delSnap.edits[0]!, grantIdHash: sha('g-dir-2') },
    { ...delSnap.edits[2]!, grantIdHash: sha('g-mod-1') },
  ]
  const strictJournalFile = join(dir, 'strict.jsonl')
  writeFileSync(strictJournalFile, strictJournalRows.map(r => JSON.stringify(r)).join('\n') + '\n')

  const legacyJournalRows: Record<string, unknown>[] = [
    delSnap.edits[3]!,
    delSnap.edits[1]!,
    delSnap.edits[0]!,
    delSnap.edits[2]!,
  ]
  const legacyJournalFile = join(dir, 'legacy.jsonl')
  writeFileSync(legacyJournalFile, legacyJournalRows.map(r => JSON.stringify(r)).join('\n') + '\n')

  const expectCategory = (fn: () => unknown, expected: 'audit_conflict' | 'witness_invalid' | 'insufficient_evidence', label: string) => {
    let caught: unknown
    try { fn() } catch (e) { caught = e }
    assert.ok(caught instanceof Error, label + ' must throw')
    assert.equal(classifyAuditError(caught), expected, label + ' category')
  }

  // 1. Strict journal (CLI & direct API): clean passes 0; equivalent-grant swapped copy fails audit_conflict!
  const cliStrictOk = spawnSync(process.execPath, ['tests/b043-audit.ts', deliveredDb, preBeforeFile, strictJournalFile, '--legacy-deliveries', deliv15File], { encoding: 'utf8' })
  assert.equal(cliStrictOk.status, 0, cliStrictOk.stderr)
  assert.equal(JSON.parse(cliStrictOk.stdout).legacyJournalProvenance, undefined)
  assert.deepEqual(reconcile(preBeforeSnap, delSnap, strictJournalRows), [])
  assert.deepEqual(audit(deliveredDb, preBeforeSnap, { journal: strictJournalRows, legacyDeliveries: deliv15File }).legacyJournalProvenance, undefined)

  const cliStrictSwap = spawnSync(process.execPath, ['tests/b043-audit.ts', swappedDb, preBeforeFile, strictJournalFile, '--legacy-deliveries', deliv15File], { encoding: 'utf8' })
  assert.equal(cliStrictSwap.status, 1)
  assert.match(cliStrictSwap.stderr, /\(audit_conflict\)/u)
  expectCategory(() => reconcile(preBeforeSnap, swapSnap, strictJournalRows), 'audit_conflict', 'direct strict swap')
  expectCategory(() => audit(swappedDb, preBeforeSnap, { journal: strictJournalRows, legacyDeliveries: deliv15File }), 'audit_conflict', 'audit strict swap')

  // 2. Omitted grantIdHash in DEFAULT strict mode (pre-preview OR pending baseline!):
  for (const [bName, bSnap, bFile] of [
    ['pre-preview', preBeforeSnap, preBeforeFile],
    ['pending', pendingBeforeSnap, pendingBeforeFile],
  ] as const) {
    const rClean = spawnSync(process.execPath, ['tests/b043-audit.ts', deliveredDb, bFile, legacyJournalFile, '--legacy-deliveries', deliv15File], { encoding: 'utf8' })
    assert.equal(rClean.status, 1, bName + ' strict missing grantIdHash must fail')
    assert.match(rClean.stderr, /\(insufficient_evidence\)/u, bName + ' strict missing grantIdHash')
    expectCategory(() => reconcile(bSnap, delSnap, legacyJournalRows), 'insufficient_evidence', bName + ' direct strict missing')
  }
  const rSwapPendingStrict = spawnSync(process.execPath, ['tests/b043-audit.ts', swappedDb, pendingBeforeFile, legacyJournalFile, '--legacy-deliveries', deliv15File], { encoding: 'utf8' })
  assert.equal(rSwapPendingStrict.status, 1)
  assert.match(rSwapPendingStrict.stderr, /\(audit_conflict\)/u)

  // 3. Explicit --legacy-journal / { legacyJournal: true }:
  for (const [label, targetDb, targetSnap] of [['clean', deliveredDb, delSnap], ['swapped', swappedDb, swapSnap]] as const) {
    const r = spawnSync(process.execPath, ['tests/b043-audit.ts', targetDb, preBeforeFile, legacyJournalFile, '--legacy-journal', '--legacy-deliveries', deliv15File], { encoding: 'utf8' })
    assert.equal(r.status, 1, 'legacy-journal multi-grant ' + label)
    assert.match(r.stderr, /\(insufficient_evidence\)/u, 'legacy-journal multi-grant ' + label)
    expectCategory(() => reconcile(preBeforeSnap, targetSnap, legacyJournalRows, { legacyJournal: true }), 'insufficient_evidence', 'direct legacy multi-grant ' + label)
  }

  // Post-delivery revocation of g-dir-1 MUST NOT back-infer g-dir-2 as unique!
  const postRevokeOne = join(dir, 'post-revoke-g1.sqlite')
  copyFileSync(deliveredDb, postRevokeOne)
  {
    const db = new DatabaseSync(postRevokeOne)
    try {
      db.prepare("UPDATE grants SET revoked=1 WHERE id='g-dir-1'").run()
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }
  const legacyWithRevokeRows = [...legacyJournalRows, { revoked: sha('g-dir-1') }]
  const legacyWithRevokeFile = join(dir, 'legacy-with-revoke.jsonl')
  writeFileSync(legacyWithRevokeFile, legacyWithRevokeRows.map(r => JSON.stringify(r)).join('\n') + '\n')
  const rPostRev = spawnSync(process.execPath, ['tests/b043-audit.ts', postRevokeOne, preBeforeFile, legacyWithRevokeFile, '--legacy-journal', '--legacy-deliveries', deliv15File], { encoding: 'utf8' })
  assert.equal(rPostRev.status, 1)
  assert.match(rPostRev.stderr, /\(insufficient_evidence\)/u)
  expectCategory(() => reconcile(preBeforeSnap, audit(postRevokeOne, undefined, { legacyDeliveries: deliv15File }), legacyWithRevokeRows, { legacyJournal: true }), 'insufficient_evidence', 'post-delivery revoke must not prove uniqueness')

  // Pending baseline + --legacy-journal -> clean DB passes (baseline_preview_binding + baseline_unique_grant); swapped -> audit_conflict
  const rLegPendOk = spawnSync(process.execPath, ['tests/b043-audit.ts', deliveredDb, pendingBeforeFile, legacyJournalFile, '--legacy-journal', '--legacy-deliveries', deliv15File], { encoding: 'utf8' })
  assert.equal(rLegPendOk.status, 0, rLegPendOk.stderr)
  const expectedProv = [
    { receiptId: 'rc-v2', basis: 'baseline_preview_binding' },
    { receiptId: 'rc-v3', basis: 'baseline_unique_grant' },
    { receiptId: 'rc-v4', basis: 'baseline_unique_grant' },
  ]
  assert.deepEqual(JSON.parse(rLegPendOk.stdout).legacyJournalProvenance, expectedProv)
  assert.deepEqual(reconcile(pendingBeforeSnap, delSnap, legacyJournalRows, { legacyJournal: true }), expectedProv)
  const rLegPendSwap = spawnSync(process.execPath, ['tests/b043-audit.ts', swappedDb, pendingBeforeFile, legacyJournalFile, '--legacy-journal', '--legacy-deliveries', deliv15File], { encoding: 'utf8' })
  assert.equal(rLegPendSwap.status, 1)
  assert.match(rLegPendSwap.stderr, /\(audit_conflict\)/u)

  // Mixed journal: V2 strictly provided, V3/V4 omitted -> --legacy-journal passes
  const mixedOkRows = [
    delSnap.edits[3]!,
    delSnap.edits[1]!,
    { ...delSnap.edits[0]!, grantIdHash: sha('g-dir-2') },
    delSnap.edits[2]!,
  ]
  assert.deepEqual(reconcile(preBeforeSnap, delSnap, mixedOkRows, { legacyJournal: true }), [
    { receiptId: 'rc-v3', basis: 'baseline_unique_grant' },
    { receiptId: 'rc-v4', basis: 'baseline_unique_grant' },
  ])

  // 4. Explicit null, malformed format, uppercase hex, wrong value, spurious owner grantIdHash -> ALWAYS audit_conflict
  const badGrantRows: readonly [string, Record<string, unknown>[]][] = [
    ['explicit-null', [delSnap.edits[3]!, { ...delSnap.edits[1]!, grantIdHash: sha('g-bi-1') }, { ...delSnap.edits[0]!, grantIdHash: null }, { ...delSnap.edits[2]!, grantIdHash: sha('g-mod-1') }]],
    ['empty-string', [delSnap.edits[3]!, { ...delSnap.edits[1]!, grantIdHash: sha('g-bi-1') }, { ...delSnap.edits[0]!, grantIdHash: '' }, { ...delSnap.edits[2]!, grantIdHash: sha('g-mod-1') }]],
    ['uppercase-hex', [delSnap.edits[3]!, { ...delSnap.edits[1]!, grantIdHash: sha('g-bi-1') }, { ...delSnap.edits[0]!, grantIdHash: sha('g-dir-2').toUpperCase() }, { ...delSnap.edits[2]!, grantIdHash: sha('g-mod-1') }]],
    ['short-hex', [delSnap.edits[3]!, { ...delSnap.edits[1]!, grantIdHash: sha('g-bi-1') }, { ...delSnap.edits[0]!, grantIdHash: 'abcd' }, { ...delSnap.edits[2]!, grantIdHash: sha('g-mod-1') }]],
    ['wrong-valid-grant', [delSnap.edits[3]!, { ...delSnap.edits[1]!, grantIdHash: sha('g-bi-1') }, { ...delSnap.edits[0]!, grantIdHash: sha('g-dir-1') }, { ...delSnap.edits[2]!, grantIdHash: sha('g-mod-1') }]],
    ['spurious-owner-grant', [{ ...delSnap.edits[3]!, grantIdHash: sha('g-dir-2') }, { ...delSnap.edits[1]!, grantIdHash: sha('g-bi-1') }, { ...delSnap.edits[0]!, grantIdHash: sha('g-dir-2') }, { ...delSnap.edits[2]!, grantIdHash: sha('g-mod-1') }]],
    ['spurious-owner-null', [{ ...delSnap.edits[3]!, grantIdHash: null }, { ...delSnap.edits[1]!, grantIdHash: sha('g-bi-1') }, { ...delSnap.edits[0]!, grantIdHash: sha('g-dir-2') }, { ...delSnap.edits[2]!, grantIdHash: sha('g-mod-1') }]],
    ['missing-grant-plus-body-tamper', [delSnap.edits[3]!, delSnap.edits[1]!, { ...delSnap.edits[0]!, bodyHash: sha('tampered') }, delSnap.edits[2]!]],
  ]
  for (const [label, rows] of badGrantRows) {
    const jf = join(dir, 'bad-' + label + '.jsonl')
    writeFileSync(jf, rows.map(r => JSON.stringify(r)).join('\n') + '\n')
    for (const legacyFlag of [false, true] as const) {
      const args = ['tests/b043-audit.ts', deliveredDb, preBeforeFile, jf, ...(legacyFlag ? ['--legacy-journal'] : [])]
      const r = spawnSync(process.execPath, args, { encoding: 'utf8' })
      assert.equal(r.status, 1, label + ' legacy=' + legacyFlag)
      assert.match(r.stderr, /\(audit_conflict\)/u, label + ' legacy=' + legacyFlag)
      expectCategory(() => reconcile(preBeforeSnap, delSnap, rows, { legacyJournal: legacyFlag }), 'audit_conflict', 'direct ' + label + ' legacy=' + legacyFlag)
    }
  }

  // 5. Superposition precedence (audit_conflict > witness_invalid > insufficient_evidence)
  const corruptW = join(dir, 'corrupt-w.sqlite')
  writeFileSync(corruptW, 'not-sqlite')
  for (const wArgs of [['--legacy-witness', ''], ['--legacy-witness='], ['--legacy-witness', corruptW]] as const) {
    const rMissPlusBadW = spawnSync(process.execPath, ['tests/b043-audit.ts', deliveredDb, preBeforeFile, legacyJournalFile, ...wArgs], { encoding: 'utf8' })
    assert.equal(rMissPlusBadW.status, 1)
    assert.match(rMissPlusBadW.stderr, /\(witness_invalid\)/u, 'missing grant + bad witness must report witness_invalid')
    const rWrongPlusBadW = spawnSync(process.execPath, ['tests/b043-audit.ts', swappedDb, preBeforeFile, strictJournalFile, ...wArgs], { encoding: 'utf8' })
    assert.equal(rWrongPlusBadW.status, 1)
    assert.match(rWrongPlusBadW.stderr, /\(audit_conflict\)/u, 'wrong grant + bad witness must report audit_conflict')
  }
  expectCategory(
    () => audit(deliveredDb, preBeforeSnap, { journal: legacyJournalRows, legacyWitness: corruptW }),
    'witness_invalid',
    'direct missing grant + corrupt witness => witness_invalid',
  )
  expectCategory(
    () => audit(swappedDb, preBeforeSnap, { journal: strictJournalRows, legacyWitness: corruptW }),
    'audit_conflict',
    'direct wrong grant + corrupt witness => audit_conflict',
  )
  const wConflictDb = join(dir, 'w-call-conflict.sqlite')
  copyFileSync(deliveredDb, wConflictDb)
  {
    const db = new DatabaseSync(wConflictDb)
    try {
      db.prepare("UPDATE revision_jobs SET created=created-1 WHERE call_id='c-bi'").run()
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }
  const rMissPlusCallConflict = spawnSync(process.execPath, ['tests/b043-audit.ts', deliveredDb, preBeforeFile, legacyJournalFile, '--legacy-witness', wConflictDb], { encoding: 'utf8' })
  assert.equal(rMissPlusCallConflict.status, 1)
  assert.match(rMissPlusCallConflict.stderr, /\(audit_conflict\)/u, 'missing grant + witness same-call conflict must report audit_conflict')
  expectCategory(
    () => audit(deliveredDb, preBeforeSnap, { journal: legacyJournalRows, legacyWitness: wConflictDb, legacyDeliveries: deliv15File }),
    'audit_conflict',
    'direct missing grant + witness same-call conflict => audit_conflict',
  )
})

test('independent observer · schema-9 read-only task.choose single-DB facts (owner-only, epoch=0, zero writes, valid choices schema)', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-choose-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const file = join(dir, 'choose.sqlite')
  createLedgerDb(file, 9, [])
  const proposal = JSON.stringify({ choices: [{ index: 0, number: 2, action: 'continue' }, { index: 1, number: 1, action: 'open' }] })
  const reqDigest = fp('choose', '继续上次那篇', [['task-1', 'v-2'], ['task-2', 'v-1']])
  const ctxDigest = sha(JSON.stringify({ operation: 'choose', instruction: '继续上次那篇', tasks: [{ title: '甲稿', latest: 2 }, { title: '乙稿', latest: 1 }] }))
  {
    const db = new DatabaseSync(file)
    try {
      db.exec(`DROP TABLE agent_approvals; DROP TABLE agent_calls;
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
        ) STRICT;`)
      db.prepare("INSERT INTO agent_consent VALUES ('a','claude-code',1)").run()
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-choose-1', 'a', 'a', 'k-choose-1', 'choose', null, reqDigest,
        sha('{}'), sha('sess-a'), 0, 'claude-code', 1, t0 + 10,
        ctxDigest, sha(proposal), null, null, 'ready', null, null, proposal,
      )
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }
  const ok = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(ok.stdout.includes(proposal), false, 'choose proposal must not leak in audit JSON')

  const faults: readonly [string, (d: DatabaseSync) => void][] = [
    ['non-zero-epoch', d => { d.prepare("UPDATE agent_calls SET epoch=1 WHERE call_id='ac-choose-1'").run() }],
    ['wrong-authority-digest', d => { d.prepare("UPDATE agent_calls SET authority_digest=? WHERE call_id='ac-choose-1'").run(sha('{"grantId":null}')) }],
    ['illegal-action-revise', d => {
      const bad = JSON.stringify({ choices: [{ index: 0, number: 1, action: 'revise' }] })
      d.prepare("UPDATE agent_calls SET proposal=?,output_digest=? WHERE call_id='ac-choose-1'").run(bad, sha(bad))
    }],
    ['negative-index', d => {
      const bad = JSON.stringify({ choices: [{ index: -1, number: 1, action: 'open' }] })
      d.prepare("UPDATE agent_calls SET proposal=?,output_digest=? WHERE call_id='ac-choose-1'").run(bad, sha(bad))
    }],
    ['zero-number', d => {
      const bad = JSON.stringify({ choices: [{ index: 0, number: 0, action: 'open' }] })
      d.prepare("UPDATE agent_calls SET proposal=?,output_digest=? WHERE call_id='ac-choose-1'").run(bad, sha(bad))
    }],
    ['extra-proposal-key', d => {
      const bad = JSON.stringify({ choices: [], extra: 1 })
      d.prepare("UPDATE agent_calls SET proposal=?,output_digest=? WHERE call_id='ac-choose-1'").run(bad, sha(bad))
    }],
    ['output-digest-mismatch', d => {
      d.prepare("UPDATE agent_calls SET output_digest=? WHERE call_id='ac-choose-1'").run(sha('wrong'))
    }],
    ['citations-not-null', d => {
      d.prepare("UPDATE agent_calls SET citations='[0]' WHERE call_id='ac-choose-1'").run()
    }],
  ]
  for (const [label, mutate] of faults) {
    const f = join(dir, 'cf-' + label + '.sqlite')
    copyFileSync(file, f)
    const fd = new DatabaseSync(f)
    try { mutate(fd); fd.exec('PRAGMA wal_checkpoint(TRUNCATE)') } finally { fd.close() }
    const r = spawnSync(process.execPath, ['tests/b043-audit.ts', f], { encoding: 'utf8' })
    assert.equal(r.status, 1, label)
    assert.match(r.stderr, /\(audit_conflict\)/u, label)
  }
})

test('independent observer · schema-9 agent_approvals 18-tuple candidate_digest, preview-derived rewrite linkage, re-issue isolation, and baseline immutability', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-approvals-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const file = join(dir, 'approvals.sqlite')
  createLedgerDb(file, 9, [])

  const cand18 = (args: unknown[]) => sha(JSON.stringify(args))
  const cand16 = (args: unknown[]) => sha(JSON.stringify(args.slice(0, 16)))

  const body1 = '开场段落\n支持离线使用\n尾段'
  const body2 = body1 + '\n续写正文'
  const body3 = '缩短版：支持离线使用。'
  const rwStart = body3.indexOf(offline), rwEnd = rwStart + offline.length
  const rwRepl = '无网也可顺畅使用'
  const body4 = body3.slice(0, rwStart) + rwRepl + body3.slice(rwEnd)

  const dCont = fp('continue', 't-ap', 'v-1', 'f-1', 'm-1', 'v-1', '续写')
  const dShort = fp('shorten', 't-ap', 'v-2', '缩短', null)
  const dRw = fp('t-ap', 'v-3', 'v-3', 'f-3', '稿.txt', rwStart, rwEnd, offline, '口语一点')

  // Preview-derived rewrite receiptId: char index 14 is '4' in preview_id, '8' in receiptId!
  const rwPrevOld = '11111111-1111-4111-8111-111111111111'
  const rwPrevNew = '22222222-2222-4222-8222-222222222222'
  const rwReceipt = '22222222-2222-8222-8222-222222222222'
  const contPrev = '33333333-3333-4333-8333-333333333333'
  const shortPrev = '44444444-4444-4444-8444-444444444444'

  const contOut = sha(JSON.stringify({ body: body2 }))
  const shortOut = sha(JSON.stringify({ body: body3 }))
  const rwOut = sha(JSON.stringify({ replacement: rwRepl }))

  const contArgs = ['ac-cont', 'a', 'writer', 'continue', 'g-cont', 0, 'k-cont', dCont, sha('sess-w'), 'claude-code', 1, 'v-1', 'v-1', contPrev, t0 + 600_000, contOut, sha(body1), sha(body2)]
  const shortArgs = ['ac-short', 'a', 'writer', 'shorten', 'g-short', 0, 'k-short', dShort, sha('sess-w'), 'claude-code', 1, 'v-2', 'v-2', shortPrev, t0 + 600_000, shortOut, sha(body2), sha(body3)]
  const rwOldArgs = ['ac-rw', 'a', 'writer', 'rewrite', 'g-rw', 0, 'k-rw', dRw, sha('sess-w'), 'claude-code', 1, 'v-3', 'v-3', rwPrevOld, t0 + 500_000, rwOut, sha(body3), sha(body4)]
  const rwNewArgs = ['ac-rw', 'a', 'writer', 'rewrite', 'g-rw', 0, 'k-rw', dRw, sha('sess-w'), 'claude-code', 1, 'v-3', 'v-3', rwPrevNew, t0 + 600_000, rwOut, sha(body3), sha(body4)]

  {
    const db = new DatabaseSync(file)
    try {
      // agent_approvals already created by createLedgerDb(file, 9, [])
      db.exec('CREATE INDEX IF NOT EXISTS candidate_call ON agent_approvals(call_id);')
      db.prepare("INSERT INTO agent_consent VALUES ('a','claude-code',1)").run()
      db.prepare("INSERT INTO tasks VALUES ('t-ap','a','标题',?)").run(t0)
      db.prepare("INSERT INTO assistants VALUES ('t-ap','writer',0)").run()
      db.prepare("INSERT INTO messages VALUES ('m-1','t-ap','t-ap','organize',?,NULL,'a','a',?)").run(body1, t0)
      db.prepare("INSERT INTO versions VALUES ('v-1','t-ap',NULL,1,'m-1',?)").run(body1)
      db.prepare("INSERT INTO files VALUES ('v-1','f-1','稿.txt','n-1','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-1','a','submit','k-1','t-ap',NULL,'m-1','v-1',?)").run(fp('save', '标题', body1))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t-ap',?,'v-1')").run(t0)

      // Grants
      db.prepare("INSERT INTO grants VALUES ('g-cont','a','writer','continue','t-ap',?,'k-cont',?,0)").run(t0 + 600_000, 'v1:' + fp('agent-network-v1', 'continue', dCont))
      db.prepare("INSERT INTO approvals VALUES ('g-cont',0,'approved')").run()
      db.prepare("INSERT INTO grants VALUES ('g-short','a','writer','shorten','t-ap',?,'k-short',?,0)").run(t0 + 600_000, 'v1:' + fp('agent-network-v1', 'shorten', dShort))
      db.prepare("INSERT INTO approvals VALUES ('g-short',0,'approved')").run()
      db.prepare("INSERT INTO grants VALUES ('g-rw','a','writer','revise','t-ap',?,'k-rw',?,0)").run(t0 + 600_000, dRw)
      db.prepare("INSERT INTO approvals VALUES ('g-rw',0,'approved')").run()
      db.prepare("INSERT INTO agent_grants VALUES ('g-rw','rewrite')").run()

      // Delegated continue (approved!)
      db.prepare("INSERT INTO messages VALUES ('m-2','t-ap','t-ap','continue','续写',NULL,'a','writer',?)").run(t0 + 100)
      db.prepare("INSERT INTO messages VALUES ('m-rep-2','t-ap','t-ap','reply','已按要求续写，另存为 V2。',NULL,'a','writer',?)").run(t0 + 100)
      db.prepare("INSERT INTO versions VALUES ('v-2','t-ap','v-1',2,'m-2',?)").run(body2)
      db.prepare("INSERT INTO files VALUES ('v-2','f-2','稿.txt','n-1','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-2','writer','continue','k-cont','t-ap','g-cont','m-2','v-2',?)").run(dCont)
      db.prepare("INSERT INTO draft_actions VALUES ('t-ap','v-2','rc-2',NULL,'m-rep-2','v-1')").run()
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t-ap',?,'v-2')").run(t0 + 100)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-cont', 'a', 'writer', 'k-cont', 'continue', 'g-cont', dCont,
        sha(JSON.stringify({ grantId: 'g-cont' })), sha('sess-w'), 0, 'claude-code', 1, t0 + 80,
        sha(JSON.stringify({ operation: 'continue', body: body1, instruction: '续写' })), contOut,
        null, 'rc-2', 'completed', contPrev, t0 + 600_000, null,
      )
      db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        contPrev, 'ac-cont', 'v-1', 'v-1', '续写', null, null, t0 + 600_000, cand18(contArgs), 'approved', t0 + 90,
      )

      // Delegated shorten (base===expected, approved!)
      db.prepare("INSERT INTO messages VALUES ('m-3','t-ap','t-ap','shorten','缩短',NULL,'a','writer',?)").run(t0 + 200)
      db.prepare("INSERT INTO messages VALUES ('m-rep-3','t-ap','t-ap','reply','已缩短文稿，另存为 V3。',NULL,'a','writer',?)").run(t0 + 200)
      db.prepare("INSERT INTO versions VALUES ('v-3','t-ap','v-2',3,'m-3',?)").run(body3)
      db.prepare("INSERT INTO files VALUES ('v-3','f-3','稿.txt','n-1','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-3','writer','shorten','k-short','t-ap','g-short','m-3','v-3',?)").run(dShort)
      db.prepare("INSERT INTO draft_actions VALUES ('t-ap','v-3','rc-3',NULL,'m-rep-3',NULL)").run()
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t-ap',?,'v-3')").run(t0 + 200)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-short', 'a', 'writer', 'k-short', 'shorten', 'g-short', dShort,
        sha(JSON.stringify({ grantId: 'g-short' })), sha('sess-w'), 0, 'claude-code', 1, t0 + 180,
        sha(JSON.stringify({ operation: 'shorten', body: body2, instruction: '缩短' })), shortOut,
        null, 'rc-3', 'completed', shortPrev, t0 + 600_000, null,
      )
      db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        shortPrev, 'ac-short', 'v-2', 'v-2', '缩短', null, null, t0 + 600_000, cand18(shortArgs), 'approved', t0 + 190,
      )

      // Delegated rewrite with RE-ISSUED preview: old row (rwPrevOld, denied/expired) preserved, new row (rwPrevNew, approved) delivered as rwReceipt!
      db.prepare("INSERT INTO messages VALUES ('m-4','t-ap','t-ap','revise','口语一点',NULL,'a','writer',?)").run(t0 + 300)
      db.prepare("INSERT INTO messages VALUES ('m-rep-4','t-ap','t-ap','reply','已修改选中处，另存为 V4。',NULL,'a','writer',?)").run(t0 + 300)
      db.prepare("INSERT INTO versions VALUES ('v-4','t-ap','v-3',4,'m-4',?)").run(body4)
      db.prepare("INSERT INTO files VALUES ('v-4','f-4','稿.txt','n-1','')").run()
      db.prepare("INSERT INTO receipts VALUES (?,'writer','revise','k-rw','t-ap','g-rw','m-4','v-4',?)").run(rwReceipt, dRw)
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t-ap',?,'v-4')").run(t0 + 300)
      db.prepare("INSERT INTO revision_jobs VALUES ('ac-rw','writer','k-rw','t-ap','g-rw',?,0,?,'model','completed',NULL,'v-3')").run(dRw, t0 + 280)
      db.prepare("INSERT INTO revisions VALUES ('v-4','v-3',?,?,?,'m-rep-4','model','ac-rw')").run(rwStart, rwEnd, offline)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-rw', 'a', 'writer', 'k-rw', 'rewrite', 'g-rw', dRw,
        sha(JSON.stringify({ grantId: 'g-rw' })), sha('sess-w'), 0, 'claude-code', 1, t0 + 280,
        sha(JSON.stringify({ operation: 'rewrite', excerpt: offline, instruction: '口语一点' })), rwOut,
        null, rwReceipt, 'completed', null, null, null,
      )
      db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        rwPrevOld, 'ac-rw', 'v-3', 'v-3', '口语一点', rwStart, rwEnd, t0 + 500_000, cand18(rwOldArgs), 'denied', t0 + 285,
      )
      db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        rwPrevNew, 'ac-rw', 'v-3', 'v-3', '口语一点', rwStart, rwEnd, t0 + 600_000, cand18(rwNewArgs), 'approved', t0 + 290,
      )
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }

  const ok = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(ok.status, 0, ok.stderr)
  const snap = JSON.parse(ok.stdout)
  assert.equal(snap.agentNetwork.approvals.count, 4)
  assert.equal(ok.stdout.includes(rwPrevNew), false, 'raw preview_id must not leak')
  const beforeFile = join(dir, 'ap-before.json')
  writeFileSync(beforeFile, ok.stdout)

  const faults: readonly [string, (d: DatabaseSync) => void, boolean][] = [
    ['old-16-tuple-candidate-digest', d => {
      d.prepare('UPDATE agent_approvals SET candidate_digest=? WHERE preview_id=?').run(cand16(rwNewArgs), rwPrevNew)
    }, false],
    ['outside-selection-tamper-on-rewrite-delivery', d => {
      const badBody4 = '改动开头：' + body4.slice(5)
      d.prepare("UPDATE versions SET body=? WHERE id='v-4'").run(badBody4)
    }, false],
    ['candidate-swapped-after-approval', d => {
      const altRepl = '完全不同的替换文'
      const altBody4 = body3.slice(0, rwStart) + altRepl + body3.slice(rwEnd)
      d.prepare("UPDATE versions SET body=? WHERE id='v-4'").run(altBody4)
      d.prepare("UPDATE agent_calls SET output_digest=? WHERE call_id='ac-rw'").run(sha(JSON.stringify({ replacement: altRepl })))
    }, false],
    ['reuse-old-preview-approval-for-reissued-delivery', d => {
      d.prepare("UPDATE agent_approvals SET decision='approved',decided=? WHERE preview_id=?").run(t0 + 285, rwPrevOld)
      d.prepare("UPDATE agent_approvals SET decision='pending',decided=NULL WHERE preview_id=?").run(rwPrevNew)
    }, false],
    ['retroactive-approval-after-commit', d => {
      d.prepare('UPDATE agent_approvals SET decided=? WHERE preview_id=?').run(t0 + 301, rwPrevNew)
    }, false],
    ['expired-approval-before-commit', d => {
      const expArgs = [...rwNewArgs]; expArgs[14] = t0 + 299
      d.prepare('UPDATE agent_approvals SET expires=?,candidate_digest=? WHERE preview_id=?').run(t0 + 299, cand18(expArgs), rwPrevNew)
    }, false],
    ['continue-denied-approval', d => {
      d.prepare("UPDATE agent_approvals SET decision='denied' WHERE preview_id=?").run(contPrev)
    }, false],
    ['shorten-non-null-start-end', d => {
      d.prepare('UPDATE agent_approvals SET start=0,end=2 WHERE preview_id=?').run(shortPrev)
    }, false],
    ['delete-old-superseded-approval-across-baseline', d => {
      d.prepare('DELETE FROM agent_approvals WHERE preview_id=?').run(rwPrevOld)
    }, true],
    ['mutate-terminal-decision-across-baseline', d => {
      d.prepare("UPDATE agent_approvals SET decision='approved' WHERE preview_id=?").run(rwPrevOld)
    }, true],
  ]
  const emptyJ = join(dir, 'empty.jsonl')
  writeFileSync(emptyJ, '')
  for (const [label, mutate, useBefore] of faults) {
    const f = join(dir, 'apf-' + label + '.sqlite')
    copyFileSync(file, f)
    const fd = new DatabaseSync(f)
    try { mutate(fd); fd.exec('PRAGMA wal_checkpoint(TRUNCATE)') } finally { fd.close() }
    const args = useBefore ? ['tests/b043-audit.ts', f, beforeFile, emptyJ] : ['tests/b043-audit.ts', f]
    const r = spawnSync(process.execPath, args, { encoding: 'utf8' })
    assert.equal(r.status, 1, label)
    assert.match(r.stderr, /\(audit_conflict\)/u, label)
  }
})

test('independent observer · schema-9 consent, agent_grants, session_digest, mandatory agent_approvals, ready ask proposal, moved review notes, pre-issuance ready, and failed->cancelled', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-r1-r9-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const file = join(dir, 'base.sqlite')
  createLedgerDb(file, 9, [])

  const body1 = '开场\n支持离线使用\n尾句用于续写与缩短。'
  const start = body1.indexOf(offline), end = start + offline.length
  const scope = { kind: 'selection', start, end, excerpt: offline }
  const dRev = fp('review', 't1', 'v1', 'f1', scope, offline, '这句话属实吗？', ['n1'])
  const dAsk = fp('t1', 'v1', 'v1', 'f1', '稿.txt', start, end, offline, '清楚吗？')
  const dCont = fp('continue', 't1', 'v1', 'f1', 'm1', 'v1', '续写')
  const dShort = fp('shorten', 't1', 'v1', '缩短', null)
  const dUnusedRev = fp('review', 't1', 'v1', 'f1', scope, offline, '备用复核？', ['n1'])
  const dUnusedLit = fp('t1', 'v1', 'v1', 'f1', '稿.txt', start, end, offline, '原样替换', true)
  const askProp = JSON.stringify({ answer: '措辞清楚。' })
  const contProp = JSON.stringify({ body: body1 + '\n续写结果。' })
  const shortProp = JSON.stringify({ body: '精简结果。' })

  {
    const db = new DatabaseSync(file)
    try {
      db.prepare("INSERT INTO agent_consent VALUES ('a','agent-a',1)").run()
      db.prepare("INSERT INTO tasks VALUES ('t1','a','甲任务',?),('t2','a','乙任务',?)").run(t0, t0 + 1)
      db.prepare("INSERT INTO assistants VALUES ('t1','writer',0),('t2','writer',0)").run()
      db.prepare("INSERT INTO messages VALUES ('m1','t1','t1','organize',?,NULL,'a','a',?)").run(body1, t0)
      db.prepare("INSERT INTO versions VALUES ('v1','t1',NULL,1,'m1',?)").run(body1)
      db.prepare("INSERT INTO files VALUES ('v1','f1','稿.txt','nf1','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v1','a','submit','k-v1','t1',NULL,'m1','v1',?)").run(fp('save', '甲任务', body1))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t1',?,'v1')").run(t0)
      db.prepare("INSERT INTO messages VALUES ('m2','t2','t2','organize','乙正文',NULL,'a','a',?)").run(t0 + 1)
      db.prepare("INSERT INTO versions VALUES ('v2','t2',NULL,1,'m2','乙正文')").run()
      db.prepare("INSERT INTO files VALUES ('v2','f2','乙.txt','nf2','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v2','a','submit','k-v2','t2',NULL,'m2','v2',?)").run(fp('save', '乙任务', '乙正文'))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t2',?,'v2')").run(t0 + 1)
      // Note n1 originally in t1, used by review, later moved to t2!
      db.prepare("INSERT INTO messages VALUES ('n1','t1','t1','note',?,NULL,'a','a',?)").run(yesOffline, t0 + 10)
      db.prepare("INSERT INTO receipts VALUES ('rc-n1','a','note','k-n1','t1',NULL,'n1',NULL,?)").run(fp('t1', yesOffline))
      db.prepare("INSERT INTO messages VALUES ('m-rev','t1','t1','review','请复核 V1。',NULL,'a','a',?)").run(t0 + 20)
      db.prepare("INSERT INTO messages VALUES ('m-rrep','t1','t1','review_reply','V1 复核记录可查看，原稿未改动。',NULL,'a','writer',?)").run(t0 + 20)
      db.prepare("INSERT INTO receipts VALUES ('rc-rev','a','review','k-rev','t1',NULL,'m-rev',NULL,?)").run(dRev)
      db.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES ('rev-1','t1','v1','f1',?,?,?,?,?,'supported','资料支持原句。','rc-rev','m-rrep')`).run(
        JSON.stringify(scope), '这句话属实吗？', offline, JSON.stringify(['n1']), '{"sourceGrantIds":[]}',
      )
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-rev', 'a', 'a', 'k-rev', 'review', null, dRev, sha('{"sourceGrantIds":[]}'), sha('tok-a'), 0, 'agent-a', 1, t0 + 18,
        sha(JSON.stringify({ operation: 'review', excerpt: offline, focus: offline, question: '这句话属实吗？', materials: [yesOffline] })),
        sha(JSON.stringify({ outcome: 'supported', answer: '资料支持原句。', citations: [0] })),
        '[0]', 'rc-rev', 'completed', null, null, null,
      )
      // Ready ask call
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-ask', 'a', 'a', 'k-ask', 'ask', null, dAsk, sha('{}'), sha('tok-a'), 0, 'agent-a', 1, t0 + 25,
        sha(JSON.stringify({ operation: 'ask', excerpt: offline, instruction: '清楚吗？' })),
        sha(askProp), null, null, 'ready', null, null, askProp,
      )
      // Unused grants: g-unused-rev (in agent_grants) and g-unused-lit (NOT in agent_grants)
      db.prepare("INSERT INTO grants VALUES ('g-unused-rev','a','writer','review','t1',?,'k-u-rev',?,0)").run(t0 + 600_000, dUnusedRev)
      db.prepare("INSERT INTO approvals VALUES ('g-unused-rev',0,'approved')").run()
      db.prepare("INSERT INTO agent_grants VALUES ('g-unused-rev','review')").run()
      db.prepare("INSERT INTO grants VALUES ('g-unused-lit','a','writer','revise','t1',?,'k-u-lit',?,0)").run(t0 + 600_000, dUnusedLit)
      db.prepare("INSERT INTO approvals VALUES ('g-unused-lit',0,'approved')").run()
      // Delegated pre-issuance ready continue & shorten (post-Tx1 state: preview_id=NULL, expires=NULL, 0 agent_approvals!)
      db.prepare("INSERT INTO grants VALUES ('g-cont','a','writer','continue','t1',?,'k-cont',?,0)").run(t0 + 600_000, 'v1:' + fp('agent-network-v1', 'continue', dCont))
      db.prepare("INSERT INTO approvals VALUES ('g-cont',0,'approved')").run()
      db.prepare("INSERT INTO grants VALUES ('g-short','a','writer','shorten','t1',?,'k-short',?,0)").run(t0 + 600_000, 'v1:' + fp('agent-network-v1', 'shorten', dShort))
      db.prepare("INSERT INTO approvals VALUES ('g-short',0,'approved')").run()
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-cont-pre', 'a', 'writer', 'k-cont', 'continue', 'g-cont', dCont, sha(JSON.stringify({ grantId: 'g-cont' })), sha('tok-w'), 0, 'agent-a', 1, t0 + 30,
        sha(JSON.stringify({ operation: 'continue', body: body1, instruction: '续写' })), sha(contProp), null, null, 'ready', null, null, contProp,
      )
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-short-pre', 'a', 'writer', 'k-short', 'shorten', 'g-short', dShort, sha(JSON.stringify({ grantId: 'g-short' })), sha('tok-w'), 0, 'agent-a', 1, t0 + 31,
        sha(JSON.stringify({ operation: 'shorten', body: body1, instruction: '缩短' })), sha(shortProp), null, null, 'ready', null, null, shortProp,
      )
      // Failed owner continue + failed organize (for R9)
      const scCont = sha(JSON.stringify(['t1', 'v1', 'v1']))
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-fail-cont', 'a', 'a', 'k-fail-c', 'continue', null, fp('continue', 't1', 'v1', 'f1', 'm1', 'v1', '失败续写'),
        sha('{}'), sha('tok-a') + ':' + scCont, 0, 'agent-a', 1, t0 + 35,
        sha(JSON.stringify({ operation: 'continue', body: body1, instruction: '失败续写' })), null, null, null, 'failed', null, null, null,
      )
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-fail-org', 'a', 'a', 'k-fail-o', 'organize', null, sha('失败整理'),
        sha('{}'), sha('tok-a'), 0, 'agent-a', 1, t0 + 36,
        sha(JSON.stringify({ operation: 'organize', text: '失败整理' })), null, null, null, 'failed', null, null, null,
      )
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }

  // Baseline passes cleanly (including R8 pre-issuance delegated ready continue & shorten!)
  const befSnap = audit(file)
  const befPath = join(dir, 'before.json')
  writeFileSync(befPath, JSON.stringify(befSnap))

  // Positive 1 (R7): legally move review-used note n1 from t1 -> t2 AFTER review receipt -> passes!
  const movedDb = join(dir, 'moved-note.sqlite')
  copyFileSync(file, movedDb)
  {
    const d = new DatabaseSync(movedDb)
    try {
      d.prepare("UPDATE messages SET assigned='t2' WHERE id='n1'").run()
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t1',?,'v1'),('a','t2',?,'v2')").run(t0 + 50, t0 + 50)
      d.prepare("INSERT INTO receipts VALUES ('rc-mv-n1','a','move','k-mv-n1','t2',NULL,'n1',NULL,?)").run(fp('t1', 'n1', 't2'))
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', movedDb], { encoding: 'utf8' }).status, 0)

  // Positive 2 (R9): explicit cancel transitions failed continue -> cancelled cleanly under baseline!
  const cancelFailDb = join(dir, 'cancel-fail.sqlite')
  copyFileSync(file, cancelFailDb)
  {
    const d = new DatabaseSync(cancelFailDb)
    try {
      d.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id='ac-fail-cont'").run()
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', cancelFailDb, befPath], { encoding: 'utf8' }).status, 0)

  // All negative cases (R1..R9) MUST fail with audit_conflict!
  const negs: readonly [string, (d: DatabaseSync) => void, boolean][] = [
    ['R1-delete-used-consent', d => { d.prepare("DELETE FROM agent_consent WHERE owner='a'").run() }, false],
    ['R1-delete-used-consent-baseline', d => { d.prepare("DELETE FROM agent_consent WHERE owner='a'").run() }, true],
    ['R2-swap-agent-id-same-gen', d => { d.prepare("UPDATE agent_consent SET agent_id='agent-b' WHERE owner='a'").run() }, false],
    ['R2-null-agent-id-same-gen', d => { d.prepare("UPDATE agent_consent SET agent_id=NULL WHERE owner='a'").run() }, false],
    ['R2-historical-gen-conflicting-agent', d => {
      d.prepare("UPDATE agent_consent SET agent_id=NULL,generation=2 WHERE owner='a'").run()
      d.prepare("UPDATE agent_calls SET agent_id='agent-x' WHERE call_id='ac-ask'").run()
    }, false],
    ['R3-delete-unused-agent-grant', d => { d.prepare("DELETE FROM agent_grants WHERE grant_id='g-unused-rev'").run() }, true],
    ['R3-swap-unused-agent-grant', d => {
      d.prepare("DELETE FROM agent_grants WHERE grant_id='g-unused-rev'").run()
      d.prepare("INSERT INTO agent_grants VALUES ('g-unused-lit','rewrite')").run()
    }, true],
    ['R3-wrong-agent-grant-op-vs-permission', d => {
      d.prepare("UPDATE agent_grants SET operation='rewrite' WHERE grant_id='g-unused-rev'").run()
    }, false],
    ['R4-mutate-call-session-digest', d => {
      d.prepare("UPDATE agent_calls SET session_digest=? WHERE call_id='ac-rev'").run(sha('hijacked'))
    }, true],
    ['R5-drop-agent-approvals-single', d => { d.exec('DROP TABLE agent_approvals;') }, false],
    ['R6-mutate-ready-ask-proposal', d => {
      d.prepare("UPDATE agent_calls SET proposal=? WHERE call_id='ac-ask'").run(JSON.stringify({ answer: '篡改' }))
    }, false],
    ['R6-null-ready-ask-proposal', d => {
      d.prepare("UPDATE agent_calls SET proposal=NULL WHERE call_id='ac-ask'").run()
    }, false],
    ['R6-mutate-ready-continue-proposal', d => {
      d.prepare("UPDATE agent_calls SET proposal=? WHERE call_id='ac-cont-pre'").run(JSON.stringify({ body: '篡改续写' }))
    }, false],
    ['R7-unreceipted-note-move', d => {
      d.prepare("UPDATE messages SET assigned='t2' WHERE id='n1'").run()
    }, false],
    ['R7-note-moved-before-review-commit', d => {
      const revRc = d.prepare("SELECT * FROM receipts WHERE id='rc-rev'").get() as Record<string, string | number | null>
      d.prepare("UPDATE messages SET assigned='t2' WHERE id='n1'").run()
      d.prepare("INSERT INTO receipts VALUES ('rc-mv-pre','a','move','k-mv-pre','t2',NULL,'n1',NULL,?)").run(fp('t1', 'n1', 't2'))
      const mvRow = d.prepare("SELECT rowid FROM receipts WHERE id='rc-mv-pre'").get() as { rowid: number }
      d.exec('PRAGMA foreign_keys=OFF')
      d.prepare("DELETE FROM receipts WHERE id='rc-rev'").run()
      d.prepare('INSERT INTO receipts(rowid,id,actor,request_key,grant_id,task,operation,message,version,request_digest) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(Number(mvRow.rowid) + 50, revRc.id!, revRc.actor!, revRc.request_key!, revRc.grant_id ?? null, revRc.task!, revRc.operation!, revRc.message!, revRc.version ?? null, revRc.request_digest!)
      d.exec('PRAGMA foreign_keys=ON')
    }, false],
    ['R8-half-issued-pre-continue-expires', d => {
      d.prepare("UPDATE agent_calls SET expires=? WHERE call_id='ac-cont-pre'").run(t0 + 60_000)
    }, false],
    ['R8-issued-continue-missing-approval', d => {
      d.prepare("UPDATE agent_calls SET preview_id='prev-missing',expires=? WHERE call_id='ac-cont-pre'").run(t0 + 60_000)
    }, false],
    ['R9-forged-failed-to-cancelled-organize', d => {
      d.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id='ac-fail-org'").run()
    }, true],
    ['R9-forged-failed-continue-to-superseded', d => {
      d.prepare("UPDATE agent_calls SET state='cancelled',expires=-1 WHERE call_id='ac-fail-cont'").run()
    }, true],
    ['R9-forged-failed-to-ready', d => {
      d.prepare("UPDATE agent_calls SET state='ready',proposal=?,output_digest=? WHERE call_id='ac-fail-cont'").run(contProp, sha(contProp))
    }, true],
  ]
  for (const [label, mutate, useBefore] of negs) {
    const f = join(dir, 'neg-' + label + '.sqlite')
    copyFileSync(file, f)
    const fd = new DatabaseSync(f)
    try { mutate(fd); fd.exec('PRAGMA wal_checkpoint(TRUNCATE)') } finally { fd.close() }
    const args = useBefore ? ['tests/b043-audit.ts', f, befPath] : ['tests/b043-audit.ts', f]
    const r = spawnSync(process.execPath, args, { encoding: 'utf8' })
    assert.equal(r.status, 1, label)
    assert.match(r.stderr, /\(audit_conflict\)/u, label)
  }
})

test('independent observer · whole-draft 2-segment session_digest, durable-acceptance supersession (expires=-1), bidirectional cancel/superseded flip, and session tombstones', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-sup-sess-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const file = join(dir, 'site.sqlite')
  createLedgerDb(file, 9, [])

  const body1 = '原始正文第一句。原始正文第二句。'
  const body2 = '精简正文。'
  const scope = sha(JSON.stringify(['t1', 'v1', 'v1']))
  const s1Dig = sha('tmp-sess-1')
  const s2Dig = sha('tmp-sess-2')
  const sDoneDig = sha('tmp-sess-done')
  const binding1 = s1Dig + ':' + scope
  const bindingDone = sDoneDig + ':' + scope
  const dContA = fp('continue', 't1', 'v1', 'f1', 'm1', 'v1', '续写甲')
  const dContB = fp('continue', 't1', 'v1', 'f1', 'm1', 'v1', '续写乙')
  const dContNorm = fp('continue', 't1', 'v1', 'f1', 'm1', 'v1', '正常取消')
  const dShortDone = fp('shorten', 't1', 'v1', '缩短交付', null)

  {
    const db = new DatabaseSync(file)
    try {
      db.prepare("INSERT INTO agent_consent VALUES ('a','agent-a',1)").run()
      db.prepare("INSERT INTO sessions VALUES (?,'a',?),(?,'a',0)").run(s1Dig, t0 + 86_400_000, sDoneDig)
      db.prepare("INSERT INTO tasks VALUES ('t1','a','测试',?)").run(t0)
      db.prepare("INSERT INTO assistants VALUES ('t1','writer',0)").run()
      db.prepare("INSERT INTO messages VALUES ('m1','t1','t1','organize',?,NULL,'a','a',?)").run(body1, t0)
      db.prepare("INSERT INTO versions VALUES ('v1','t1',NULL,1,'m1',?)").run(body1)
      db.prepare("INSERT INTO files VALUES ('v1','f1','稿.txt','nf1','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v1','a','submit','k-v1','t1',NULL,'m1','v1',?)").run(fp('save', '测试', body1))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t1',?,'v1')").run(t0)

      // Completed shorten under sDoneDig (already logged out -> expires=0 tombstone!) with valid 2-segment session_digest
      db.prepare("INSERT INTO messages VALUES ('m2','t1','t1','shorten','缩短交付',NULL,'a','a',?)").run(t0 + 50)
      db.prepare("INSERT INTO messages VALUES ('m2-rep','t1','t1','reply','已缩短文稿，另存为 V2。',NULL,'a','writer',?)").run(t0 + 50)
      db.prepare("INSERT INTO versions VALUES ('v2','t1','v1',2,'m2',?)").run(body2)
      db.prepare("INSERT INTO files VALUES ('v2','f2','稿.txt','nf2','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-v2','a','shorten','k-sh-done','t1',NULL,'m2','v2',?)").run(dShortDone)
      db.prepare("INSERT INTO draft_actions VALUES ('t1','v2','rc-v2',NULL,'m2-rep',NULL)").run()
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t1',?,'v2')").run(t0 + 50)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-sh-done', 'a', 'a', 'k-sh-done', 'shorten', null, dShortDone, sha('{}'), bindingDone, 0, 'agent-a', 1, t0 + 45,
        sha(JSON.stringify({ operation: 'shorten', body: body1, instruction: '缩短交付' })), sha(JSON.stringify({ body: body2 })),
        null, 'rc-v2', 'completed', 'prev-sh', t0 + 300_000, null,
      )
      // Normal cancelled continue (expires > 0), superseded continue (expires = -1), and later failed same-scope B!
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-c-norm', 'a', 'a', 'k-c-norm', 'continue', null, dContNorm, sha('{}'), binding1, 0, 'agent-a', 1, t0 + 60,
        sha(JSON.stringify({ operation: 'continue', body: body1, instruction: '正常取消' })), sha(JSON.stringify({ body: body1 + '1' })),
        null, null, 'cancelled', 'prev-norm', t0 + 300_000, null,
      )
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-c-A', 'a', 'a', 'k-c-A', 'continue', null, dContA, sha('{}'), binding1, 0, 'agent-a', 1, t0 + 65,
        sha(JSON.stringify({ operation: 'continue', body: body1, instruction: '续写甲' })), sha(JSON.stringify({ body: body1 + 'A' })),
        null, null, 'cancelled', 'prev-A', -1, null,
      )
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-c-B', 'a', 'a', 'k-c-B', 'continue', null, dContB, sha('{}'), binding1, 0, 'agent-a', 1, t0 + 70,
        sha(JSON.stringify({ operation: 'continue', body: body1, instruction: '续写乙' })), null,
        null, null, 'failed', null, null, null,
      )
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }

  // Clean standalone + zero raw session digest leak!
  const okRes = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.equal(okRes.status, 0, okRes.stderr)
  assert.equal(okRes.stdout.includes(s1Dig), false, 'raw sessions.digest must not leak')
  assert.equal(okRes.stdout.includes(sDoneDig), false, 'raw revoked sessions.digest must not leak')
  const befPath = join(dir, 'before.json')
  writeFileSync(befPath, okRes.stdout)

  // Positive: normal N9 logout (s1Dig expires -> 0) + fresh session s2Dig added -> passes WITH baseline & delta()!
  const logoutDb = join(dir, 'logout.sqlite')
  copyFileSync(file, logoutDb)
  {
    const d = new DatabaseSync(logoutDb)
    try {
      d.prepare('UPDATE sessions SET expires=0 WHERE digest=?').run(s1Dig)
      d.prepare("INSERT INTO sessions VALUES (?,'a',?)").run(s2Dig, t0 + 90_000_000)
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', logoutDb, befPath], { encoding: 'utf8' }).status, 0)

  // Positive: historical pre-N9 deleted session (no sessions row for completed call) -> passes single-snapshot!
  const histDelDb = join(dir, 'hist-del.sqlite')
  copyFileSync(file, histDelDb)
  {
    const d = new DatabaseSync(histDelDb)
    try { d.prepare('DELETE FROM sessions WHERE digest=?').run(sDoneDig); d.exec('PRAGMA wal_checkpoint(TRUNCATE)') } finally { d.close() }
  }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', histDelDb], { encoding: 'utf8' }).status, 0)

  const faults: readonly [string, (d: DatabaseSync) => void, boolean][] = [
    ['flip-normal-cancel-to-superseded', d => { d.prepare("UPDATE agent_calls SET expires=-1 WHERE call_id='ac-c-norm'").run() }, true],
    ['flip-superseded-to-normal-cancel', d => { d.prepare("UPDATE agent_calls SET expires=NULL WHERE call_id='ac-c-A'").run() }, true],
    ['orphan-superseded-no-later-B', d => { d.prepare("DELETE FROM agent_calls WHERE call_id='ac-c-B'").run() }, false],
    ['wrong-2seg-scope-completed-shorten', d => {
      d.prepare("UPDATE agent_calls SET session_digest=? WHERE call_id='ac-sh-done'").run(sDoneDig + ':' + sha('wrong'))
    }, false],
    ['revive-logged-out-tombstone', d => {
      d.prepare('UPDATE sessions SET expires=? WHERE digest=?').run(t0 + 99_000_000, sDoneDig)
    }, true],
    ['delete-logged-out-tombstone', d => {
      d.prepare('DELETE FROM sessions WHERE digest=?').run(sDoneDig)
    }, true],
    ['mutate-live-session-expiry-reregister', d => {
      d.prepare('UPDATE sessions SET expires=? WHERE digest=?').run(t0 + 99_000_000, s1Dig)
    }, true],
    ['swap-tombstone-actor', d => {
      d.prepare("INSERT INTO identities VALUES ('b',?)").run(sha('tok-b'))
      d.prepare("UPDATE sessions SET actor='b' WHERE digest=?").run(sDoneDig)
    }, true],
  ]
  for (const [label, mutate, useBefore] of faults) {
    const f = join(dir, 'ss-' + label + '.sqlite')
    copyFileSync(file, f)
    const fd = new DatabaseSync(f)
    try { mutate(fd); fd.exec('PRAGMA wal_checkpoint(TRUNCATE)') } finally { fd.close() }
    const args = useBefore ? ['tests/b043-audit.ts', f, befPath] : ['tests/b043-audit.ts', f]
    const r = spawnSync(process.execPath, args, { encoding: 'utf8' })
    assert.equal(r.status, 1, label)
    assert.match(r.stderr, /\(audit_conflict\)/u, label)
  }
})

test('independent observer · same-previewId deadline invariants, legal P1->P2 re-issue + supersede/cancel, anti-relaxation, and session missing-row proof boundary', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-n11-rework-'))
  t.after(() => rmSync(dir, { recursive: true }))

  const assertCliApi = (dbPath: string, wantExit: number, beforePath?: string, label = '') => {
    const args = beforePath ? ['tests/b043-audit.ts', dbPath, beforePath] : ['tests/b043-audit.ts', dbPath]
    const cli = spawnSync(process.execPath, args, { encoding: 'utf8' })
    assert.equal(cli.status, wantExit, `${label} CLI exit mismatch: ${cli.stderr}`)
    if (wantExit === 1) assert.match(cli.stderr, /\(audit_conflict\)/u, `${label} CLI category`)
    const beforeObj = beforePath ? JSON.parse(readFileSync(beforePath, 'utf8')) : undefined
    if (wantExit === 0) {
      assert.doesNotThrow(() => audit(dbPath, beforeObj, beforeObj ? { checkDelta: true } : undefined), `${label} API`)
    } else {
      assert.throws(
        () => audit(dbPath, beforeObj, beforeObj ? { checkDelta: true } : undefined),
        err => classifyAuditError(err) === 'audit_conflict',
        `${label} API`,
      )
    }
    return cli.stdout
  }

  for (const op of ['continue', 'shorten'] as const) {
    const t0 = 1_760_100_000_000
    const s1Dig = sha(`n11-sess-1-${op}`)
    const s2Dig = sha(`n11-sess-2-${op}`)
    const body1 = '原始合成草稿正文内容。'
    const scopeHash = sha(JSON.stringify(['t1', 'v1', 'v1']))
    const binding = `${s1Dig}:${scopeHash}`
    const dA = op === 'continue'
      ? fp('continue', 't1', 'v1', 'f1', 'm1', 'v1', '原方案')
      : fp('shorten', 't1', 'v1', '原方案', null)
    const dB = op === 'continue'
      ? fp('continue', 't1', 'v1', 'f1', 'm1', 'v1', '新方案')
      : fp('shorten', 't1', 'v1', '新方案', null)
    const dB0 = op === 'continue'
      ? fp('continue', 't1', 'v1', 'f1', 'm1', 'v1', '提前取消')
      : fp('shorten', 't1', 'v1', '提前取消', null)
    const propA = JSON.stringify({ body: '简短正稿。' })
    const expP1 = t0 + 300_050
    const expP2 = expP1 + 300_001

    const initBase = (file: string, includePreCancelB0 = false) => {
      createLedgerDb(file, 9, [])
      const db = new DatabaseSync(file)
      try {
        db.prepare("INSERT INTO sessions VALUES (?,'a',?)").run(s1Dig, t0 + 86_400_000)
        db.prepare("INSERT INTO tasks VALUES ('t1','a','码头',?)").run(t0)
        db.prepare("INSERT INTO assistants VALUES ('t1','writer',0)").run()
        db.prepare("INSERT INTO messages VALUES ('m1','t1','t1','organize',?,NULL,'a','a',?)").run(body1, t0 + 10)
        db.prepare("INSERT INTO versions VALUES ('v1','t1',NULL,1,'m1',?)").run(body1)
        db.prepare("INSERT INTO files VALUES ('v1','f1','码头.txt','n0','')").run()
        db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t1',?,'v1')").run(t0 + 10)
        db.prepare("INSERT INTO receipts VALUES ('rc1','a','submit','k-init','t1',NULL,'m1','v1',?)").run(fp('save', '码头', body1))
        db.prepare("INSERT INTO agent_consent VALUES ('a','agent-a',1)").run()
        db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          'ac-A', 'a', 'a', 'k-A', op, null, dA, sha('{}'), binding, 0, 'agent-a', 1, t0 + 50,
          sha(JSON.stringify({ operation: op, body: body1, instruction: '原方案' })), sha(propA),
          null, null, 'ready', 'prev-P1', expP1, propA,
        )
        if (includePreCancelB0) {
          db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
            'ac-B0', 'a', 'a', 'k-B0', op, null, dB0, sha('{}'), binding, 0, 'agent-a', 1, t0 + 60,
            sha(JSON.stringify({ operation: op, body: body1, instruction: '提前取消' })), null,
            null, null, 'cancelled', null, null, null,
          )
        }
        db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      } finally { db.close() }
    }

    // 1. Ready P1 baseline + cancel-first-then-B (positive) vs supersede + same-ID deadline mutations
    const fReady = join(dir, `${op}-ready.sqlite`)
    initBase(fReady, true)
    const p1Json = join(dir, `${op}-p1.json`)
    writeFileSync(p1Json, assertCliApi(fReady, 0, undefined, `${op}-ready-single`))

    // Negative anti-relaxation: forged expires=-1 with only pre-baseline B0 (no newly accepted B!)
    const fForgedPreB0 = join(dir, `${op}-forged-pre-b0.sqlite`)
    copyFileSync(fReady, fForgedPreB0)
    {
      const d = new DatabaseSync(fForgedPreB0)
      try {
        d.prepare("UPDATE agent_calls SET state='cancelled',proposal=NULL,expires=-1 WHERE call_id='ac-A'").run()
        d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      } finally { d.close() }
    }
    assertCliApi(fForgedPreB0, 1, p1Json, `${op}-forged-neg1-with-prebaseline-B0`)

    // Positive: cancel-first (keeps expP1) then B accepted & fails
    const fCancelFirst = join(dir, `${op}-cancel-first.sqlite`)
    copyFileSync(fReady, fCancelFirst)
    {
      const d = new DatabaseSync(fCancelFirst)
      try {
        d.prepare("UPDATE agent_calls SET state='cancelled',proposal=NULL WHERE call_id='ac-A'").run()
        d.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          'ac-B', 'a', 'a', 'k-B', op, null, dB, sha('{}'), binding, 0, 'agent-a', 1, t0 + 100,
          sha(JSON.stringify({ operation: op, body: body1, instruction: '新方案' })), null,
          null, null, 'failed', null, null, null,
        )
        d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      } finally { d.close() }
    }
    assertCliApi(fCancelFirst, 0, undefined, `${op}-cancel-first-single`)
    assertCliApi(fCancelFirst, 0, p1Json, `${op}-cancel-first-ready`)

    // Positive: supersede A during B (before P1 expiry) -> terminal baseline
    const fSup = join(dir, `${op}-sup.sqlite`)
    copyFileSync(fReady, fSup)
    {
      const d = new DatabaseSync(fSup)
      try {
        d.prepare("UPDATE agent_calls SET state='cancelled',proposal=NULL,expires=-1 WHERE call_id='ac-A'").run()
        d.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          'ac-B', 'a', 'a', 'k-B', op, null, dB, sha('{}'), binding, 0, 'agent-a', 1, t0 + 100,
          sha(JSON.stringify({ operation: op, body: body1, instruction: '新方案' })), null,
          null, null, 'failed', null, null, null,
        )
        d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      } finally { d.close() }
    }
    assertCliApi(fSup, 0, p1Json, `${op}-sup-ready`)
    const supTermJson = join(dir, `${op}-sup-term.json`)
    writeFileSync(supTermJson, assertCliApi(fSup, 0, undefined, `${op}-sup-single`))

    // Same-ID deadline mutations on superseded A: [label, val, singleExit, readyExit, termExit]
    const muts: readonly [string, number | null, number, number, number][] = [
      ['orig-exact', expP1, 0, 0, 1],
      ['plus-1ms', expP1 + 1, 0, 1, 1],
      ['minus-5000ms', expP1 - 5000, 0, 1, 1],
      ['before-created-1000', 1000, 1, 1, 1],
      ['null-expiry', null, 1, 1, 1],
    ]
    for (const [slug, val, wantSingle, wantReady, wantTerm] of muts) {
      const fm = join(dir, `${op}-mut-${slug}.sqlite`)
      copyFileSync(fSup, fm)
      {
        const d = new DatabaseSync(fm)
        try {
          d.prepare("UPDATE agent_calls SET expires=? WHERE call_id='ac-A'").run(val)
          d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
        } finally { d.close() }
      }
      assertCliApi(fm, wantSingle, undefined, `${op}-${slug}-single`)
      assertCliApi(fm, wantReady, p1Json, `${op}-${slug}-ready`)
      assertCliApi(fm, wantTerm, supTermJson, `${op}-${slug}-term`)
    }

    // Negative anti-relaxation: swap preview_id to fake P2 when B.created < expP1
    const fEarlySwap = join(dir, `${op}-early-swap.sqlite`)
    copyFileSync(fSup, fEarlySwap)
    {
      const d = new DatabaseSync(fEarlySwap)
      try {
        d.prepare("UPDATE agent_calls SET preview_id='prev-fake-P2' WHERE call_id='ac-A'").run()
        d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      } finally { d.close() }
    }
    assertCliApi(fEarlySwap, 1, p1Json, `${op}-early-swap-before-p1-expiry`)

    // 2. Legal re-issue P1 -> P2 (after expiry) -> cancel AND supersede (P1, P2, terminal, single ALL pass!)
    const fP2 = join(dir, `${op}-p2.sqlite`)
    copyFileSync(fReady, fP2)
    {
      const d = new DatabaseSync(fP2)
      try {
        d.prepare("UPDATE agent_calls SET preview_id='prev-P2',expires=? WHERE call_id='ac-A'").run(expP2)
        d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      } finally { d.close() }
    }
    const p2Json = join(dir, `${op}-p2.json`)
    writeFileSync(p2Json, assertCliApi(fP2, 0, p1Json, `${op}-p1-to-p2`))

    // P1 -> P2 -> supersede by post-expiry B (B.created >= expP1)
    const fP2Sup = join(dir, `${op}-p2-sup.sqlite`)
    copyFileSync(fP2, fP2Sup)
    {
      const d = new DatabaseSync(fP2Sup)
      try {
        d.prepare("UPDATE agent_calls SET state='cancelled',proposal=NULL,expires=-1 WHERE call_id='ac-A'").run()
        d.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          'ac-B-post', 'a', 'a', 'k-B-post', op, null, dB, sha('{}'), binding, 0, 'agent-a', 1, expP1 + 1,
          sha(JSON.stringify({ operation: op, body: body1, instruction: '新方案' })), null,
          null, null, 'failed', null, null, null,
        )
        d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      } finally { d.close() }
    }
    assertCliApi(fP2Sup, 0, undefined, `${op}-p2-sup-single`)
    assertCliApi(fP2Sup, 0, p2Json, `${op}-p2-sup-from-p2`)
    assertCliApi(fP2Sup, 0, p1Json, `${op}-p2-sup-from-p1`)

    // P1 -> P2 -> normal cancel (keeps expP2 > expP1)
    const fP2Canc = join(dir, `${op}-p2-canc.sqlite`)
    copyFileSync(fP2, fP2Canc)
    {
      const d = new DatabaseSync(fP2Canc)
      try {
        d.prepare("UPDATE agent_calls SET state='cancelled',proposal=NULL WHERE call_id='ac-A'").run()
        d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      } finally { d.close() }
    }
    assertCliApi(fP2Canc, 0, undefined, `${op}-p2-canc-single`)
    assertCliApi(fP2Canc, 0, p2Json, `${op}-p2-canc-from-p2`)
    assertCliApi(fP2Canc, 0, p1Json, `${op}-p2-canc-from-p1`)

    // Negative: P2 cancel with deadline rolled back to expP1 (<= expP1) rejected from both P1 and P2 baselines!
    const fP2CancBad = join(dir, `${op}-p2-canc-bad.sqlite`)
    copyFileSync(fP2Canc, fP2CancBad)
    {
      const d = new DatabaseSync(fP2CancBad)
      try {
        d.prepare("UPDATE agent_calls SET expires=? WHERE call_id='ac-A'").run(expP1)
        d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      } finally { d.close() }
    }
    assertCliApi(fP2CancBad, 1, p1Json, `${op}-p2-canc-stale-from-p1`)
    assertCliApi(fP2CancBad, 1, p2Json, `${op}-p2-canc-stale-from-p2`)

    // 3. Session active-baseline -> missing-row boundary vs observed-tombstone deletion & post-tombstone new call
    if (op === 'continue') {
      const fLoggedOut = join(dir, 'sess-logged-out.sqlite')
      copyFileSync(fReady, fLoggedOut)
      {
        const d = new DatabaseSync(fLoggedOut)
        try {
          d.prepare('UPDATE sessions SET expires=0 WHERE digest=?').run(s1Dig)
          d.prepare("INSERT INTO sessions VALUES (?,'a',?)").run(s2Dig, t0 + 90_000_000)
          d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
        } finally { d.close() }
      }
      const signedOutJson = join(dir, 'sess-signed-out.json')
      writeFileSync(signedOutJson, assertCliApi(fLoggedOut, 0, p1Json, 'sess-logout-from-active'))

      const fMissingSess = join(dir, 'sess-missing.sqlite')
      copyFileSync(fLoggedOut, fMissingSess)
      {
        const d = new DatabaseSync(fMissingSess)
        try {
          d.prepare('DELETE FROM sessions WHERE digest=?').run(s1Dig)
          d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
        } finally { d.close() }
      }
      // Active baseline -> missing row cannot distinguish pre-N9 deletion (schema 9 shared with N1-N8): exit 0
      assertCliApi(fMissingSess, 0, p1Json, 'sess-active-to-missing-boundary')
      // Observed tombstone baseline -> missing row IS provably audit_conflict: exit 1
      assertCliApi(fMissingSess, 1, signedOutJson, 'sess-tombstone-to-missing')

      // Post-tombstone new agent_calls referencing already-logged-out s1Dig: exit 1
      const fNewCallRetired = join(dir, 'sess-new-call-retired.sqlite')
      copyFileSync(fLoggedOut, fNewCallRetired)
      {
        const d = new DatabaseSync(fNewCallRetired)
        try {
          const askProp = JSON.stringify({ answer: '假答复' })
          d.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
            'ac-post-out', 'a', 'a', 'k-post-out', 'ask', null, sha('k-post-out'), sha('{}'),
            s1Dig, 0, 'agent-a', 1, t0 + 200, sha('ctx'), sha(askProp),
            null, null, 'ready', null, null, askProp,
          )
          d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
        } finally { d.close() }
      }
      assertCliApi(fNewCallRetired, 1, signedOutJson, 'sess-new-call-on-retired')
    }
  }
})

test('independent observer · R3-04a/b/c/d single-DB save vs organize, review epoch, shorten/continue, and owner/delegated finalize', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-r304-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const file = join(dir, 'r304-base.sqlite')
  createLedgerDb(file, 9, [])

  const saveTitle = '原样保存'
  const saveBody = '第一段。计划支持离线使用。这是原稿正文内容。'
  const orgRaw = '与整理输出相同的正文文本。'
  const orgTitle = '同文整理'
  const contBody = saveBody + '\n续写新段落。'
  const shortBody = '精简短稿。'
  const scope = { kind: 'selection', start: 4, end: 10, excerpt: '计划支持离线' }
  const dRevOwner = fp('review', 't-save', 'v1', 'f1', scope, '计划支持离线', '属实吗？', ['n1'])
  const dRevDel = fp('review', 't-save', 'v1', 'f1', scope, '计划支持离线', '受托属实吗？', ['n1'])
  const dCont = fp('continue', 't-save', 'v1', 'f1', 'm-save', 'v1', '续写一段')
  const dShort = fp('shorten', 't-save', 'v2', '缩短一点', null)
  const dFin1 = fp('finalize', 't-save', 'v3', '首次定稿V3', 0)
  const dFin2 = fp('finalize', 't-save', 'v1', '回选旧版V1定稿', 1)

  {
    const db = new DatabaseSync(file)
    try {
      db.prepare("INSERT INTO agent_consent VALUES ('a','agent-r4',1)").run()
      // 1. Literal owner save (t-save)
      db.prepare("INSERT INTO tasks VALUES ('t-save','a',?,?)").run(saveTitle, t0)
      db.prepare("INSERT INTO assistants VALUES ('t-save','writer',0)").run()
      db.prepare("INSERT INTO messages VALUES ('m-save','t-save','t-save','organize',?,NULL,'a','a',?)").run(saveBody, t0)
      db.prepare("INSERT INTO versions VALUES ('v1','t-save',NULL,1,'m-save',?)").run(saveBody)
      db.prepare("INSERT INTO files VALUES ('v1','f1','正文.txt','nf1','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-save','a','submit','k-save','t-save',NULL,'m-save','v1',?)").run(fp('save', saveTitle, saveBody))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t-save',?,'v1')").run(t0)

      // 2. Owner organize whose output body === msgText (legitimate! must NOT infer source from text equality!)
      db.prepare("INSERT INTO tasks VALUES ('t-org','a',?,?)").run(orgTitle, t0 + 10)
      db.prepare("INSERT INTO messages VALUES ('m-org','t-org','t-org','organize',?,NULL,'a','a',?)").run(orgRaw, t0 + 10)
      db.prepare("INSERT INTO versions VALUES ('v-org','t-org',NULL,1,'m-org',?)").run(orgRaw)
      db.prepare("INSERT INTO files VALUES ('v-org','f-org','正文.txt','nf-org','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-org','a','submit','k-org','t-org',NULL,'m-org','v-org',?)").run(sha(orgRaw))
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t-org',?,'v-org')").run(t0 + 10)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-org', 'a', 'a', 'k-org', 'organize', null, sha(orgRaw), sha('{}'), sha('tok-a'),
        0, 'agent-r4', 1, t0 + 5,
        sha(JSON.stringify({ operation: 'organize', text: orgRaw })),
        sha(JSON.stringify({ title: orgTitle, body: orgRaw })),
        null, 'rc-org', 'completed', null, null, null,
      )

      // 3. Note + owner review + delegated review (epoch 0)
      db.prepare("INSERT INTO messages VALUES ('n1','t-save','t-save','note','验证通过：计划支持离线',NULL,'a','a',?)").run(t0 + 20)
      db.prepare("INSERT INTO receipts VALUES ('rc-n1','a','note','k-n1','t-save',NULL,'n1',NULL,?)").run(fp('t-save', '验证通过：计划支持离线'))
      db.prepare("INSERT INTO messages VALUES ('m-ro','t-save','t-save','review','请复核 V1。',NULL,'a','a',?)").run(t0 + 30)
      db.prepare("INSERT INTO messages VALUES ('m-ror','t-save','t-save','review_reply','V1 复核记录可查看，原稿未改动。',NULL,'a','writer',?)").run(t0 + 30)
      db.prepare("INSERT INTO receipts VALUES ('rc-ro','a','review','k-ro','t-save',NULL,'m-ro',NULL,?)").run(dRevOwner)
      db.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES ('rev-o','t-save','v1','f1',?,?,?,?,?,'supported','资料支持。','rc-ro','m-ror')`).run(
        JSON.stringify(scope), '属实吗？', '计划支持离线', '["n1"]', '{"sourceGrantIds":[]}',
      )
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-ro', 'a', 'a', 'k-ro', 'review', null, dRevOwner, sha('{"sourceGrantIds":[]}'), sha('tok-a'),
        0, 'agent-r4', 1, t0 + 28,
        sha(JSON.stringify({ operation: 'review', excerpt: '计划支持离线', focus: '计划支持离线', question: '属实吗？', materials: ['验证通过：计划支持离线'] })),
        sha(JSON.stringify({ outcome: 'supported', answer: '资料支持。', citations: [0] })),
        '[0]', 'rc-ro', 'completed', null, null, null,
      )

      db.prepare("INSERT INTO grants VALUES ('g-rev','a','writer','review','t-save',?,'k-rd',?,0)").run(t0 + 600_000, dRevDel)
      db.prepare("INSERT INTO approvals VALUES ('g-rev',0,'approved')").run()
      db.prepare("INSERT INTO agent_grants VALUES ('g-rev','review')").run()
      db.prepare("INSERT INTO grants VALUES ('g-rd','a','writer','review_draft','t-save',?,NULL,?,0)").run(t0 + 600_000, fp('review_draft', 't-save', 'v1', 'f1'))
      db.prepare("INSERT INTO approvals VALUES ('g-rd',0,'approved')").run()
      db.prepare("INSERT INTO grants VALUES ('g-rs','a','writer','review_source','t-save',?,NULL,?,0)").run(t0 + 600_000, fp('review_source', 't-save', 'n1'))
      db.prepare("INSERT INTO approvals VALUES ('g-rs',0,'approved')").run()
      const authDel = JSON.stringify({ grantId: 'g-rev', draftGrantId: 'g-rd', sourceGrantIds: ['g-rs'] })
      db.prepare("INSERT INTO messages VALUES ('m-rd','t-save','t-save','review','请复核 V1。',NULL,'a','writer',?)").run(t0 + 40)
      db.prepare("INSERT INTO messages VALUES ('m-rdr','t-save','t-save','review_reply','V1 复核记录可查看，原稿未改动。',NULL,'a','writer',?)").run(t0 + 40)
      db.prepare("INSERT INTO receipts VALUES ('rc-rd','writer','review','k-rd','t-save','g-rev','m-rd',NULL,?)").run(dRevDel)
      db.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES ('rev-d','t-save','v1','f1',?,?,?,?,?,'supported','受托支持。','rc-rd','m-rdr')`).run(
        JSON.stringify(scope), '受托属实吗？', '计划支持离线', '["n1"]', authDel,
      )
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-rd', 'a', 'writer', 'k-rd', 'review', 'g-rev', dRevDel, sha(authDel), sha('tok-w'),
        0, 'agent-r4', 1, t0 + 38,
        sha(JSON.stringify({ operation: 'review', excerpt: '计划支持离线', focus: '计划支持离线', question: '受托属实吗？', materials: ['验证通过：计划支持离线'] })),
        sha(JSON.stringify({ outcome: 'supported', answer: '受托支持。', citations: [0] })),
        '[0]', 'rc-rd', 'completed', null, null, null,
      )

      // 4. Owner continue (V1->V2) + owner shorten (V2->V3)
      db.prepare("INSERT INTO messages VALUES ('m-cont','t-save','t-save','continue','续写一段',NULL,'a','a',?)").run(t0 + 50)
      db.prepare("INSERT INTO messages VALUES ('m-cont-r','t-save','t-save','reply','已按要求续写，另存为 V2。',NULL,'a','writer',?)").run(t0 + 50)
      db.prepare("INSERT INTO versions VALUES ('v2','t-save','v1',2,'m-cont',?)").run(contBody)
      db.prepare("INSERT INTO files VALUES ('v2','f2','正文.txt','nf2','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-cont','a','continue','k-cont','t-save',NULL,'m-cont','v2',?)").run(dCont)
      db.prepare("INSERT INTO draft_actions VALUES ('t-save','v2','rc-cont',NULL,'m-cont-r','v1')").run()
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t-save',?,'v2')").run(t0 + 50)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-cont', 'a', 'a', 'k-cont', 'continue', null, dCont, sha('{}'),
        sha('tok-a') + ':' + sha(JSON.stringify(['t-save', 'v1', 'v1'])),
        0, 'agent-r4', 1, t0 + 48,
        sha(JSON.stringify({ operation: 'continue', body: saveBody, instruction: '续写一段' })),
        sha(JSON.stringify({ body: contBody })),
        null, 'rc-cont', 'completed', 'prev-cont', t0 + 300_000, null,
      )

      db.prepare("INSERT INTO messages VALUES ('m-short','t-save','t-save','shorten','缩短一点',NULL,'a','a',?)").run(t0 + 60)
      db.prepare("INSERT INTO messages VALUES ('m-short-r','t-save','t-save','reply','已缩短文稿，另存为 V3。',NULL,'a','writer',?)").run(t0 + 60)
      db.prepare("INSERT INTO versions VALUES ('v3','t-save','v2',3,'m-short',?)").run(shortBody)
      db.prepare("INSERT INTO files VALUES ('v3','f3','正文.txt','nf3','')").run()
      db.prepare("INSERT INTO receipts VALUES ('rc-short','a','shorten','k-short','t-save',NULL,'m-short','v3',?)").run(dShort)
      db.prepare("INSERT INTO draft_actions VALUES ('t-save','v3','rc-short',NULL,'m-short-r',NULL)").run()
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t-save',?,'v3')").run(t0 + 60)
      db.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-short', 'a', 'a', 'k-short', 'shorten', null, dShort, sha('{}'),
        sha('tok-a') + ':' + sha(JSON.stringify(['t-save', 'v2', 'v2'])),
        0, 'agent-r4', 1, t0 + 58,
        sha(JSON.stringify({ operation: 'shorten', body: contBody, instruction: '缩短一点' })),
        sha(JSON.stringify({ body: shortBody })),
        null, 'rc-short', 'completed', 'prev-short', t0 + 300_000, null,
      )

      // 5. Two sequential finalizations: gen 1 on V3 (owner), gen 2 on older V1 (delegated) -> legal!
      db.prepare("INSERT INTO messages VALUES ('m-fin1','t-save','t-save','finalize','首次定稿V3',NULL,'a','a',?)").run(t0 + 70)
      db.prepare("INSERT INTO messages VALUES ('m-fin1-r','t-save','t-save','reply','已把 V3 标为定稿。',NULL,'a','writer',?)").run(t0 + 70)
      db.prepare("INSERT INTO receipts VALUES ('rc-fin1','a','finalize','k-fin1','t-save',NULL,'m-fin1',NULL,?)").run(dFin1)
      db.prepare("INSERT INTO draft_actions VALUES ('t-save','v3','rc-fin1',1,'m-fin1-r',NULL)").run()

      db.prepare("INSERT INTO grants VALUES ('g-fin2','a','writer','finalize','t-save',?,'k-fin2',?,0)").run(
        t0 + 600_000, 'v1:' + fp('agent-network-v1', 'finalize', dFin2),
      )
      db.prepare("INSERT INTO approvals VALUES ('g-fin2',0,'approved')").run()
      db.prepare("INSERT INTO messages VALUES ('m-fin2','t-save','t-save','finalize','回选旧版V1定稿',NULL,'a','writer',?)").run(t0 + 80)
      db.prepare("INSERT INTO messages VALUES ('m-fin2-r','t-save','t-save','reply','已把 V1 标为定稿。',NULL,'a','writer',?)").run(t0 + 80)
      db.prepare("INSERT INTO receipts VALUES ('rc-fin2','writer','finalize','k-fin2','t-save','g-fin2','m-fin2',NULL,?)").run(dFin2)
      db.prepare("INSERT INTO draft_actions VALUES ('t-save','v1','rc-fin2',2,'m-fin2-r',NULL)").run()
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { db.close() }
  }

  const baseSnap = audit(file)
  const baseFile = join(dir, 'base.json')
  writeFileSync(baseFile, JSON.stringify(baseSnap))
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' }).status, 0)

  const faults: readonly [string, (d: DatabaseSync) => void][] = [
    ['R3-04a-save-msgText-tamper', d => { d.prepare("UPDATE messages SET text='篡改原输入' WHERE id='m-save'").run() }],
    ['R3-04a-save-non-owner-null-grant', d => {
      d.prepare("UPDATE messages SET author='writer' WHERE id='m-save'").run()
      d.prepare("UPDATE receipts SET actor='writer' WHERE id='rc-save'").run()
    }],
    ['R3-04a-org-delete-call-forge-save-mismatch-text', d => {
      d.prepare("DELETE FROM agent_calls WHERE call_id='ac-org'").run()
      d.prepare("UPDATE messages SET text='不同原始文本' WHERE id='m-org'").run()
      d.prepare("UPDATE receipts SET request_digest=? WHERE id='rc-org'").run(fp('save', orgTitle, orgRaw))
    }],
    ['R3-04b-owner-review-epoch-999', d => { d.prepare("UPDATE agent_calls SET epoch=999 WHERE call_id='ac-ro'").run() }],
    ['R3-04b-deleg-review-epoch-999', d => { d.prepare("UPDATE agent_calls SET epoch=999 WHERE call_id='ac-rd'").run() }],
    ['R3-04b-deleg-review-epoch-vs-grant', d => {
      d.prepare("UPDATE assistants SET epoch=1 WHERE task='t-save'").run()
      d.prepare("UPDATE agent_calls SET epoch=1 WHERE call_id='ac-rd'").run()
    }],
    ['R3-04c-shorten-equal-length', d => {
      const sameLen = 'x'.repeat(contBody.length)
      d.prepare("UPDATE versions SET body=? WHERE id='v3'").run(sameLen)
      d.prepare("UPDATE agent_calls SET output_digest=? WHERE call_id='ac-short'").run(sha(JSON.stringify({ body: sameLen })))
    }],
    ['R3-04c-shorten-longer', d => {
      const longer = contBody + '更长'
      d.prepare("UPDATE versions SET body=? WHERE id='v3'").run(longer)
      d.prepare("UPDATE agent_calls SET output_digest=? WHERE call_id='ac-short'").run(sha(JSON.stringify({ body: longer })))
    }],
    ['R3-04c-continue-unchanged', d => {
      d.prepare("UPDATE versions SET body=? WHERE id='v2'").run(saveBody)
      d.prepare("UPDATE agent_calls SET output_digest=? WHERE call_id='ac-cont'").run(sha(JSON.stringify({ body: saveBody })))
    }],
    ['R3-04c-continue-whitespace-only', d => {
      d.prepare("UPDATE versions SET body='   \n\t ' WHERE id='v2'").run()
      d.prepare("UPDATE agent_calls SET output_digest=? WHERE call_id='ac-cont'").run(sha(JSON.stringify({ body: '   \n\t ' })))
    }],
    ['R3-04d-finalize-version-drift', d => { d.prepare("UPDATE draft_actions SET version='v1' WHERE receipt='rc-fin1'").run() }],
    ['R3-04d-finalize-generation-gap', d => { d.prepare("UPDATE draft_actions SET generation=99 WHERE receipt='rc-fin2'").run() }],
    ['R3-04d-finalize-non-owner-null-grant', d => {
      d.prepare("UPDATE messages SET author='writer' WHERE id='m-fin1'").run()
      d.prepare("UPDATE receipts SET actor='writer' WHERE id='rc-fin1'").run()
    }],
    ['R3-04d-finalize-wrong-reply-text', d => { d.prepare("UPDATE messages SET text='已把 V1 标为定稿。' WHERE id='m-fin1-r'").run() }],
    ['R3-04d-finalize-wrong-digest', d => { d.prepare("UPDATE receipts SET request_digest=? WHERE id='rc-fin1'").run(sha('wrong')) }],
  ]

  for (const [name, mutate] of faults) {
    const f = join(dir, `${name}.sqlite`)
    copyFileSync(file, f)
    const d = new DatabaseSync(f)
    try { mutate(d); d.exec('PRAGMA wal_checkpoint(TRUNCATE)') } finally { d.close() }
    const cli = spawnSync(process.execPath, ['tests/b043-audit.ts', f], { encoding: 'utf8' })
    assert.equal(cli.status, 1, `${name}: CLI must reject`)
    assert.match(cli.stderr, /\(audit_conflict\)/u, `${name}: CLI category`)
    assert.throws(() => audit(f), e => classifyAuditError(e) === 'audit_conflict', `${name}: API must reject`)
  }

  // Single-snapshot boundary: owner organize with deleted agent_calls AND rewritten request_digest=saveDigest
  // (where body===msgText) cannot be distinguished from original owner save in single-DB, MUST fail with baseline!
  const bndDb = join(dir, 'org-to-save-boundary.sqlite')
  copyFileSync(file, bndDb)
  {
    const d = new DatabaseSync(bndDb)
    try {
      d.prepare("DELETE FROM agent_calls WHERE call_id='ac-org'").run()
      d.prepare("UPDATE receipts SET request_digest=? WHERE id='rc-org'").run(fp('save', orgTitle, orgRaw))
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', bndDb], { encoding: 'utf8' }).status, 0)
  const bndBaseCli = spawnSync(process.execPath, ['tests/b043-audit.ts', bndDb, baseFile, '--history-only'], { encoding: 'utf8' })
  assert.equal(bndBaseCli.status, 1)
  assert.match(bndBaseCli.stderr, /\(audit_conflict\)/u)
  assert.throws(() => audit(bndDb, baseSnap, { checkDelta: false }), e => classifyAuditError(e) === 'audit_conflict')
})

test('independent observer · OBS-05 message.move & assistant.switch 4-mode CLI/API parity, non-contiguous rowid cutoff, and adversarial faults', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-obs05-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const baseDb = join(dir, 'obs05-before.sqlite')
  createLedgerDb(baseDb, 9, [])

  const b1 = '甲任务正文。支持离线使用。'
  const b2 = '乙任务正文。支持离线使用。'
  const scope1 = { kind: 'selection', start: 6, end: 12, excerpt: '支持离线使用' }

  // Seed with NON-CONTIGUOUS rowids on receipts (10, 20, 30) and progress (50, 60) to verify exact cutoff rowid!
  {
    const d = new DatabaseSync(baseDb)
    try {
      d.prepare("INSERT INTO identities VALUES ('reader',?),('none',?)").run(sha('tok-r'), sha('tok-none'))
      d.prepare("INSERT INTO agent_consent VALUES ('a','agent-o5',1)").run()
      d.prepare("INSERT INTO tasks VALUES ('t1','a','甲',?),('t2','a','乙',?)").run(t0, t0)
      // t1 has an explicit assistants row (writer, 1); t2 has NO assistants row yet (implicit writer, 0)!
      d.prepare("INSERT INTO assistants VALUES ('t1','writer',1)").run()
      d.prepare("INSERT INTO messages VALUES ('m1','t1','t1','organize',?,NULL,'a','a',?)").run(b1, t0)
      d.prepare("INSERT INTO versions VALUES ('v1','t1',NULL,1,'m1',?)").run(b1)
      d.prepare("INSERT INTO files VALUES ('v1','f1','正文.txt','nf1','')").run()
      d.prepare("INSERT INTO receipts(rowid,id,actor,operation,request_key,task,grant_id,message,version,request_digest) VALUES (10,'rc1','a','submit','k1','t1',NULL,'m1','v1',?)").run(fp('save', '甲', b1))
      d.prepare("INSERT INTO progress(rowid,seq,owner,task,updated,version) VALUES (50,50,'a','t1',?,'v1')").run(t0)

      d.prepare("INSERT INTO messages VALUES ('m2','t2','t2','organize',?,NULL,'a','a',?)").run(b2, t0 + 1)
      d.prepare("INSERT INTO versions VALUES ('v2','t2',NULL,1,'m2',?)").run(b2)
      d.prepare("INSERT INTO files VALUES ('v2','f2','正文.txt','nf2','')").run()
      d.prepare("INSERT INTO receipts(rowid,id,actor,operation,request_key,task,grant_id,message,version,request_digest) VALUES (20,'rc2','a','submit','k2','t2',NULL,'m2','v2',?)").run(fp('save', '乙', b2))
      d.prepare("INSERT INTO progress(rowid,seq,owner,task,updated,version) VALUES (60,60,'a','t2',?,'v2')").run(t0 + 1)

      d.prepare("INSERT INTO messages VALUES ('n1','t1','t1','note','核对笔记一',NULL,'a','a',?)").run(t0 + 2)
      d.prepare("INSERT INTO receipts(rowid,id,actor,operation,request_key,task,grant_id,message,version,request_digest) VALUES (30,'rc-n1','a','note','k-n1','t1',NULL,'n1',NULL,?)").run(fp('t1', '核对笔记一'))
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }

  const befSnap = audit(baseDb)
  const befFile = join(dir, 'before.json')
  writeFileSync(befFile, JSON.stringify(befSnap))

  // Post-baseline legal operations:
  // 1) Review on t1 at baseline epoch 1 (helper='writer') BEFORE switch
  // 2) Switch t1: writer(1) -> reader(2); Switch t2 (previously absent!): implicit writer(0) -> none(1) -> reader(2)
  // 3) Review on t1 at new epoch 2 (helper='reader') AFTER switch
  // 4) Move n1: t1 -> t2 (receipt + 2 consecutive progress rows after cutoff!)
  const afterDb = join(dir, 'obs05-after.sqlite')
  copyFileSync(baseDb, afterDb)
  const dRev1 = fp('review', 't1', 'v1', 'f1', scope1, '支持离线使用', '切换前属实吗？', [])
  const dRev2 = fp('review', 't1', 'v1', 'f1', scope1, '支持离线使用', '切换后属实吗？', [])
  {
    const d = new DatabaseSync(afterDb)
    try {
      d.prepare("INSERT INTO messages VALUES ('m-r1','t1','t1','review','请复核 V1。',NULL,'a','a',?)").run(t0 + 100)
      d.prepare("INSERT INTO messages VALUES ('m-rr1','t1','t1','review_reply','V1 复核记录可查看，原稿未改动。',NULL,'a','writer',?)").run(t0 + 100)
      d.prepare("INSERT INTO receipts VALUES ('rc-r1','a','review','k-r1','t1',NULL,'m-r1',NULL,?)").run(dRev1)
      d.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES ('rev-1','t1','v1','f1',?,?,?,?,?,'unverified','未核实。','rc-r1','m-rr1')`).run(
        JSON.stringify(scope1), '切换前属实吗？', '支持离线使用', '[]', '{"sourceGrantIds":[]}',
      )
      d.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-r1', 'a', 'a', 'k-r1', 'review', null, dRev1, sha('{"sourceGrantIds":[]}'), sha('tok-a'),
        1, 'agent-o5', 1, t0 + 95,
        sha(JSON.stringify({ operation: 'review', excerpt: '支持离线使用', focus: '支持离线使用', question: '切换前属实吗？', materials: [] })),
        sha(JSON.stringify({ outcome: 'unverified', answer: '未核实。', citations: [] })),
        '[]', 'rc-r1', 'completed', null, null, null,
      )

      // Switches
      d.prepare("UPDATE assistants SET helper='reader',epoch=2 WHERE task='t1'").run()
      d.prepare("INSERT INTO assistants VALUES ('t2','reader',2)").run()

      // Review after switch (epoch 2, helper='reader')
      d.prepare("INSERT INTO messages VALUES ('m-r2','t1','t1','review','请复核 V1。',NULL,'a','a',?)").run(t0 + 200)
      d.prepare("INSERT INTO messages VALUES ('m-rr2','t1','t1','review_reply','V1 复核记录可查看，原稿未改动。',NULL,'a','reader',?)").run(t0 + 200)
      d.prepare("INSERT INTO receipts VALUES ('rc-r2','a','review','k-r2','t1',NULL,'m-r2',NULL,?)").run(dRev2)
      d.prepare(`INSERT INTO reviews(id,task,version,file_id,scope,question,focus,materials,authority,outcome,answer,receipt,reply)
        VALUES ('rev-2','t1','v1','f1',?,?,?,?,?,'unverified','切换后未核实。','rc-r2','m-rr2')`).run(
        JSON.stringify(scope1), '切换后属实吗？', '支持离线使用', '[]', '{"sourceGrantIds":[]}',
      )
      d.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'ac-r2', 'a', 'a', 'k-r2', 'review', null, dRev2, sha('{"sourceGrantIds":[]}'), sha('tok-a'),
        2, 'agent-o5', 1, t0 + 195,
        sha(JSON.stringify({ operation: 'review', excerpt: '支持离线使用', focus: '支持离线使用', question: '切换后属实吗？', materials: [] })),
        sha(JSON.stringify({ outcome: 'unverified', answer: '切换后未核实。', citations: [] })),
        '[]', 'rc-r2', 'completed', null, null, null,
      )

      // Move n1: t1 -> t2 with 2 consecutive progress rows strictly after baseline cutoff!
      d.prepare("UPDATE messages SET assigned='t2' WHERE id='n1'").run()
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t1',?,'v1'),('a','t2',?,'v2')").run(t0 + 300, t0 + 300)
      d.prepare("INSERT INTO receipts VALUES ('rc-mv1','a','move','k-mv1','t2',NULL,'n1',NULL,?)").run(fp('t1', 'n1', 't2'))
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }

  // Mode 1 (Single-DB): PASS (CLI & API)
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', afterDb], { encoding: 'utf8' }).status, 0)
  const afterSnap = audit(afterDb)

  // Mode 2 (History-Baseline via --history-only / checkDelta: false): PASS (CLI & API)
  const histCli = spawnSync(process.execPath, ['tests/b043-audit.ts', afterDb, befFile, '--history-only'], { encoding: 'utf8' })
  assert.equal(histCli.status, 0, histCli.stderr)
  audit(afterDb, befSnap, { checkDelta: false })

  // Mode 3 (Strict-Delta 2-arg CLI / checkDelta: true): REJECT unwitnessed move/switch!
  const strictCli = spawnSync(process.execPath, ['tests/b043-audit.ts', afterDb, befFile], { encoding: 'utf8' })
  assert.equal(strictCli.status, 1)
  assert.match(strictCli.stderr, /\(audit_conflict\)/u)
  assert.throws(() => audit(afterDb, befSnap, { checkDelta: true }), e => classifyAuditError(e) === 'audit_conflict')

  // Mode 4 (Client-Journal): unwitnessed REJECTS; explicitly witnessed PASSES (CLI & API)!
  const unwitJournal = join(dir, 'unwitnessed.jsonl')
  writeFileSync(unwitJournal, afterSnap.reviews.map(r => JSON.stringify(r)).join('\n') + '\n')
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', afterDb, befFile, unwitJournal], { encoding: 'utf8' }).status, 1)

  const witRows: Record<string, unknown>[] = [
    ...afterSnap.reviews,
    { moved: 'rc-mv1', messageId: 'n1', fromTaskId: 't1', targetTaskId: 't2' },
    { switched: 't1', helper: 'reader', epoch: 2 },
    { switched: 't2', helper: 'none', epoch: 1 },
    { switched: 't2', helper: 'reader', epoch: 2 },
  ]
  const witJournal = join(dir, 'witnessed.jsonl')
  writeFileSync(witJournal, witRows.map(r => JSON.stringify(r)).join('\n') + '\n')
  const witCli = spawnSync(process.execPath, ['tests/b043-audit.ts', afterDb, befFile, witJournal], { encoding: 'utf8' })
  assert.equal(witCli.status, 0, witCli.stderr)
  audit(afterDb, befSnap, { journal: witRows })

  // Bad --history-only CLI usage -> witness_invalid
  assert.match(spawnSync(process.execPath, ['tests/b043-audit.ts', afterDb, '--history-only'], { encoding: 'utf8' }).stderr, /\(witness_invalid\)/u)
  assert.match(spawnSync(process.execPath, ['tests/b043-audit.ts', afterDb, befFile, witJournal, '--history-only'], { encoding: 'utf8' }).stderr, /\(witness_invalid\)/u)

  // Adversarial controls on afterDb
  const obsFaults: readonly [string, (d: DatabaseSync) => void, boolean][] = [
    ['missing-move-progress-row', d => { d.prepare("DELETE FROM progress WHERE updated=? AND task='t2'").run(t0 + 300) }, false],
    ['tamper-moved-note-text-alongside-legal-move', d => { d.prepare("UPDATE messages SET text='偷改笔记' WHERE id='n1'").run() }, true],
    ['silent-helper-swap-no-epoch-bump', d => { d.prepare("UPDATE assistants SET helper='none',epoch=1 WHERE task='t1'").run() }, true],
    ['insert-epoch0-wrong-helper-on-unswitched-task', d => {
      d.prepare("DELETE FROM assistants WHERE task='t2'").run()
      d.prepare("INSERT INTO assistants VALUES ('t2','reader',0)").run()
    }, true],
    ['added-review-wrong-helper-at-baseline-epoch', d => {
      d.prepare("UPDATE messages SET author='reader' WHERE id='m-rr1'").run()
    }, true],
    ['added-review-wrong-helper-at-current-epoch', d => {
      d.prepare("UPDATE messages SET author='writer' WHERE id='m-rr2'").run()
    }, true],
    ['added-review-stale-epoch-below-baseline', d => {
      d.prepare("UPDATE agent_calls SET epoch=0 WHERE call_id='ac-r1'").run()
    }, true],
  ]
  for (const [name, mutate, useBase] of obsFaults) {
    const f = join(dir, `${name}.sqlite`)
    copyFileSync(afterDb, f)
    const d = new DatabaseSync(f)
    try { mutate(d); d.exec('PRAGMA wal_checkpoint(TRUNCATE)') } finally { d.close() }
    const args = useBase ? ['tests/b043-audit.ts', f, befFile, '--history-only'] : ['tests/b043-audit.ts', f]
    const r = spawnSync(process.execPath, args, { encoding: 'utf8' })
    assert.equal(r.status, 1, `${name}: CLI must reject`)
    assert.match(r.stderr, /\(audit_conflict\)/u, `${name}: CLI category`)
    assert.throws(() => audit(f, useBase ? befSnap : undefined, useBase ? { checkDelta: false } : undefined),
      e => classifyAuditError(e) === 'audit_conflict', `${name}: API must reject`)
  }
})

test('independent observer · R3-03 P1 consent_revoked sentinel (MAX-2), unrecognized sentinel rejection (MAX-3), and first-committed-wins immutability', t => {
  const dir = mkdtempSync(join(tmpdir(), 'b043-audit-p1-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const t0 = 1_700_000_000_000
  const file = join(dir, 'p1-base.sqlite')
  createLedgerDb(file, 9, [])

  const MAX_SENTINEL = 9007199254740991
  const PRE_SENTINEL = 9007199254740990
  const CONSENT_SENTINEL = 9007199254740989
  const UNKNOWN_SENTINEL = 9007199254740988

  const body = '测试正文：支持离线使用。'
  const excerpt = '支持离线使用'
  const start = body.indexOf(excerpt), end = start + excerpt.length
  const dRevoked = fp('t1', 'v1', 'v1', 'f1', '稿.txt', start, end, excerpt, '停用作废')
  const dPost = fp('t1', 'v1', 'v1', 'f1', '稿.txt', start, end, excerpt, '主动取消')
  const dDeny = fp('t1', 'v1', 'v1', 'f1', '稿.txt', start, end, excerpt, '本人拒绝')
  const dFailed = fp('t1', 'v1', 'v1', 'f1', '稿.txt', start, end, excerpt, '已失败旧尝试')
  const dActive = fp('t1', 'v1', 'v1', 'f1', '稿.txt', start, end, excerpt, '待确认')
  const dReplace = fp('t1', 'v1', 'v1', 'f1', '稿.txt', start, end, excerpt, '字面替换', true)
  const s3 = (k: string) => sha(k) + ':' + fp('t1', 'v1', 'v1', 'f1', '稿.txt', start, end, excerpt) + ':' + sha('v1')

  {
    const d = new DatabaseSync(file)
    try {
      // Note: consent generation stays 1 (simulating in-flight hot-swap disconnect without consent bump!)
      d.prepare("INSERT INTO agent_consent VALUES ('a','agent-p1',1)").run()
      d.prepare("INSERT INTO tasks VALUES ('t1','a','标题',?)").run(t0)
      d.prepare("INSERT INTO assistants VALUES ('t1','writer',0)").run()
      d.prepare("INSERT INTO messages VALUES ('m1','t1','t1','organize',?,NULL,'a','a',?)").run(body, t0)
      d.prepare("INSERT INTO versions VALUES ('v1','t1',NULL,1,'m1',?)").run(body)
      d.prepare("INSERT INTO files VALUES ('v1','f1','稿.txt','nf1','')").run()
      d.prepare("INSERT INTO receipts VALUES ('rc1','a','submit','k1','t1',NULL,'m1','v1',?)").run(fp('save', '标题', body))
      d.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t1',?,'v1')").run(t0)

      // 1. Valid P1 consent_revoked rewrite (same consent generation=1 -> proves we do NOT require generation bump!)
      d.prepare("INSERT INTO revision_jobs VALUES ('c-revoked','a','k-revoked','t1',NULL,?,0,?,'model','failed',NULL,'v1')").run(dRevoked, t0 + 10)
      d.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'c-revoked', 'a', 'a', 'k-revoked', 'rewrite', null, dRevoked, sha('{}'), sha('s-rev'),
        0, 'agent-p1', 1, t0 + 10, sha('ctx-rev'), null, null, null, 'cancelled', null, null, null,
      )
      d.prepare("INSERT INTO revision_previews VALUES ('p-revoked','a','k-revoked','t1',NULL,?,0,'rewrite',?,?,NULL)").run(
        dRevoked, s3('s-rev'), CONSENT_SENTINEL,
      )

      // 2. Valid user post_preview cancel (MAX = 9007199254740991)
      d.prepare("INSERT INTO revision_jobs VALUES ('c-post','a','k-post','t1',NULL,?,0,?,'model','failed',NULL,'v1')").run(dPost, t0 + 20)
      d.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'c-post', 'a', 'a', 'k-post', 'rewrite', null, dPost, sha('{}'), sha('s-post'),
        0, 'agent-p1', 1, t0 + 20, sha('ctx-post'), null, null, null, 'cancelled', null, null, null,
      )
      d.prepare("INSERT INTO revision_previews VALUES ('p-post','a','k-post','t1',NULL,?,0,'rewrite',?,?,NULL)").run(
        dPost, s3('s-post'), MAX_SENTINEL,
      )

      // 3. Valid delegated owner-denied preview (MAX + decision='denied')
      d.prepare("INSERT INTO grants VALUES ('g-deny','a','writer','revise','t1',?,'k-deny',?,0)").run(t0 + 600_000, dDeny)
      d.prepare("INSERT INTO approvals VALUES ('g-deny',0,'approved')").run()
      d.prepare("INSERT INTO agent_grants VALUES ('g-deny','rewrite')").run()
      d.prepare("INSERT INTO revision_jobs VALUES ('c-deny','writer','k-deny','t1','g-deny',?,0,?,'model','failed',NULL,'v1')").run(dDeny, t0 + 30)
      const denyOut = sha(JSON.stringify({ replacement: '拒绝候选' }))
      d.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'c-deny', 'a', 'writer', 'k-deny', 'rewrite', 'g-deny', dDeny, sha(JSON.stringify({ grantId: 'g-deny' })), sha('s-deny'),
        0, 'agent-p1', 1, t0 + 30, sha('ctx-deny'), denyOut, null, null, 'cancelled', null, null, null,
      )
      d.prepare("INSERT INTO revision_previews VALUES ('p-deny','writer','k-deny','t1','g-deny',?,0,'rewrite',?,?,NULL)").run(
        dDeny, s3('s-deny'), MAX_SENTINEL,
      )
      d.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        'p-deny', 'c-deny', 'v1', 'v1', '本人拒绝', start, end, t0 + 300_000, sha('cand-deny'), 'denied', t0 + 35,
      )

      // 4. Failed (inactive) preview & active pending preview & replace preview
      d.prepare("INSERT INTO revision_jobs VALUES ('c-fail','a','k-fail','t1',NULL,?,0,?,'model','failed',NULL,'v1')").run(dFailed, t0 + 40)
      d.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'c-fail', 'a', 'a', 'k-fail', 'rewrite', null, dFailed, sha('{}'), sha('s-fail'),
        0, 'agent-p1', 1, t0 + 40, sha('ctx-fail'), null, null, null, 'failed', null, null, null,
      )
      d.prepare("INSERT INTO revision_previews VALUES ('p-fail','a','k-fail','t1',NULL,?,0,'rewrite',?,?,'')").run(
        dFailed, s3('s-fail'), t0 + 300_000,
      )

      d.prepare("INSERT INTO revision_jobs VALUES ('c-act','a','k-act','t1',NULL,?,0,?,'model','ready','新替文','v1')").run(dActive, t0 + 50)
      d.prepare(`INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        'c-act', 'a', 'a', 'k-act', 'rewrite', null, dActive, sha('{}'), sha('s-act'),
        0, 'agent-p1', 1, t0 + 50, sha('ctx-act'), sha(JSON.stringify({ replacement: '新替文' })), null, null, 'ready', null, null, null,
      )
      d.prepare("INSERT INTO revision_previews VALUES ('p-act','a','k-act','t1',NULL,?,0,'rewrite',?,?,?)").run(
        dActive, s3('s-act'), t0 + 300_000, fp('model', '新替文'),
      )

      d.prepare("INSERT INTO revision_previews VALUES ('p-rep','a','k-rep','t1',NULL,?,0,'replace',?,?,?)").run(
        dReplace, s3('s-rep'), t0 + 300_000, fp('direct', '字面替换'),
      )
      d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } finally { d.close() }
  }

  const snap = audit(file)
  const snapFile = join(dir, 'p1-base.json')
  writeFileSync(snapFile, JSON.stringify(snap))
  assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' }).status, 0)
  assert.equal(snap.previewRecords.find(p => p.keyHash === sha('k-revoked'))?.cancelKind, 'consent_revoked')
  assert.equal(snap.previewRecords.find(p => p.keyHash === sha('k-post'))?.cancelKind, 'post_preview')

  // Legal transition: active pending rewrite (with output_digest) -> consent_revoked requires subsequent owner consent generation!
  // Both disabled (gen=2, agent_id=NULL) and later re-enabled (gen=3, agent_id='agent-p1') must pass.
  for (const [label, agentVal, nextGen] of [
    ['disabled-gen2', null, 2],
    ['reenabled-gen3', 'agent-p1', 3],
  ] as const) {
    const legalRevoke = join(dir, `p1-legal-revoke-${label}.sqlite`)
    copyFileSync(file, legalRevoke)
    {
      const d = new DatabaseSync(legalRevoke)
      try {
        d.prepare("UPDATE agent_consent SET agent_id=?,generation=? WHERE owner='a'").run(agentVal, nextGen)
        d.prepare("UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id='p-act'").run(CONSENT_SENTINEL)
        d.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id='c-act'").run()
        d.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id='c-act'").run()
        d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      } finally { d.close() }
    }
    assert.equal(spawnSync(process.execPath, ['tests/b043-audit.ts', legalRevoke, snapFile, '--history-only'], { encoding: 'utf8' }).status, 0, label)
    assert.equal(audit(legalRevoke, snap, { checkDelta: false }).previewRecords.find(p => p.keyHash === sha('k-act'))?.cancelKind, 'consent_revoked', label)
  }

  // Adversarial P1 & sentinel-band matrix (ALL MUST reject with audit_conflict on both CLI & API!)
  const p1Faults: readonly [string, (d: DatabaseSync) => void, boolean][] = [
    ['same-gen-produced-act-to-consent-revoked-single', d => {
      d.prepare("UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id='p-act'").run(CONSENT_SENTINEL)
      d.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id='c-act'").run()
      d.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id='c-act'").run()
    }, false],
    ['same-gen-produced-act-to-consent-revoked-window', d => {
      d.prepare("UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id='p-act'").run(CONSENT_SENTINEL)
      d.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id='c-act'").run()
      d.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id='c-act'").run()
    }, true],
    ['unknown-sentinel-MAX-3', d => { d.prepare("UPDATE revision_previews SET expires=? WHERE id='p-revoked'").run(UNKNOWN_SENTINEL) }, false],
    ['unknown-sentinel-9e15', d => { d.prepare("UPDATE revision_previews SET expires=9000000000000000 WHERE id='p-revoked'").run() }, false],
    ['MAX-2-on-replace-mode', d => { d.prepare("UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id='p-rep'").run(CONSENT_SENTINEL) }, false],
    ['MAX-2-on-active-pending', d => { d.prepare("UPDATE revision_previews SET expires=? WHERE id='p-act'").run(CONSENT_SENTINEL) }, false],
    ['MAX-2-overwriting-owner-denied', d => { d.prepare("UPDATE revision_previews SET expires=? WHERE id='p-deny'").run(CONSENT_SENTINEL) }, false],
    ['MAX-2-leaked-into-approvals-expires', d => { d.prepare("UPDATE agent_approvals SET expires=? WHERE preview_id='p-deny'").run(CONSENT_SENTINEL) }, false],
    ['MAX-2-with-call-still-ready', d => { d.prepare("UPDATE agent_calls SET state='ready',output_digest=? WHERE call_id='c-revoked'").run(sha('x')) }, false],
    ['MAX-2-on-historical-job', d => { d.prepare("INSERT INTO agent_history VALUES ('job','c-revoked')").run() }, false],
    ['flip-consent-revoked-to-post-preview', d => { d.prepare("UPDATE revision_previews SET expires=? WHERE id='p-revoked'").run(MAX_SENTINEL) }, true],
    ['flip-post-preview-to-consent-revoked', d => { d.prepare("UPDATE revision_previews SET expires=? WHERE id='p-post'").run(CONSENT_SENTINEL) }, true],
    ['flip-consent-revoked-to-pre-preview', d => { d.prepare("UPDATE revision_previews SET expires=? WHERE id='p-revoked'").run(PRE_SENTINEL) }, true],
    ['flip-consent-revoked-to-superseded', d => { d.prepare("UPDATE revision_previews SET expires=-1 WHERE id='p-revoked'").run() }, true],
    ['inactive-failed-to-consent-revoked', d => {
      d.prepare("UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id='p-fail'").run(CONSENT_SENTINEL)
      d.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id='c-fail'").run()
    }, true],
  ]

  for (const [name, mutate, useBase] of p1Faults) {
    const f = join(dir, `${name}.sqlite`)
    copyFileSync(file, f)
    const d = new DatabaseSync(f)
    try { mutate(d); d.exec('PRAGMA wal_checkpoint(TRUNCATE)') } finally { d.close() }
    const args = useBase ? ['tests/b043-audit.ts', f, snapFile, '--history-only'] : ['tests/b043-audit.ts', f]
    const r = spawnSync(process.execPath, args, { encoding: 'utf8' })
    assert.equal(r.status, 1, `${name}: CLI must reject`)
    assert.match(r.stderr, /\(audit_conflict\)/u, `${name}: CLI category`)
    assert.throws(() => audit(f, useBase ? snap : undefined, useBase ? { checkDelta: false } : undefined),
      e => classifyAuditError(e) === 'audit_conflict', `${name}: API must reject`)
  }
})

test('24. R4-02 in-memory consent_revoked generation boundary (processing vs post-output/post-approval, re-enabled, multi-owner, window)', () => {
  const MAX_SENTINEL = 9007199254740991
  const CONSENT_SENTINEL = 9007199254740989
  const UNKNOWN_SENTINEL = 9007199254740988
  const t0 = 1_700_000_000_000
  const body = '测试正文：支持离线使用。'
  const excerpt = '支持离线使用'
  const start = body.indexOf(excerpt), end = start + excerpt.length
  const s3 = (k: string) => sha(k) + ':' + fp('t1', 'v1', 'v1', 'f1', '稿.txt', start, end, excerpt) + ':' + sha('v1')
  const s3b = (k: string) => sha(k) + ':' + fp('tb', 'vb1', 'vb1', 'fb1', '稿.txt', start, end, excerpt) + ':' + sha('vb1')
  const rwDigest = (task: string, ver: string, fileId: string, instr: string) =>
    fp(task, ver, ver, fileId, '稿.txt', start, end, excerpt, instr)
  const rwOut = (rep: string) => sha(JSON.stringify({ replacement: rep }))
  const rwCand18 = (p: {
    callId: string, owner: string, actor: string, grantId: string, reqKey: string, reqDigest: string,
    sess: string, agentId: string, gen: number, base: string, expected: string, prevId: string,
    expires: number, outputDigest: string, replacement: string,
  }) => sha(JSON.stringify([
    p.callId, p.owner, p.actor, 'rewrite', p.grantId, 0, p.reqKey, p.reqDigest, p.sess, p.agentId, p.gen,
    p.base, p.expected, p.prevId, p.expires, p.outputDigest, sha(body),
    sha(body.slice(0, start) + p.replacement + body.slice(end)),
  ]))

  function makeMemDb(): DatabaseSync {
    const db = new DatabaseSync(':memory:')
    db.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE site (id TEXT PRIMARY KEY) STRICT;
      CREATE TABLE identities (actor TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL) STRICT;
      CREATE TABLE sessions (digest TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, expires INTEGER NOT NULL) STRICT;
      CREATE TABLE grants (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, helper TEXT NOT NULL REFERENCES identities,
        permission TEXT NOT NULL, task TEXT, expires INTEGER NOT NULL, request_key TEXT, source_digest TEXT, revoked INTEGER NOT NULL DEFAULT 0) STRICT;
      CREATE TABLE approvals (grant_id TEXT PRIMARY KEY REFERENCES grants, epoch INTEGER NOT NULL, state TEXT NOT NULL) STRICT;
      CREATE TABLE tasks (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, title TEXT NOT NULL, created INTEGER NOT NULL) STRICT;
      CREATE TABLE assistants (task TEXT PRIMARY KEY REFERENCES tasks, helper TEXT NOT NULL REFERENCES identities, epoch INTEGER NOT NULL) STRICT;
      CREATE TABLE messages (id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks, assigned TEXT REFERENCES tasks,
        kind TEXT NOT NULL, text TEXT NOT NULL, addition TEXT, owner TEXT NOT NULL REFERENCES identities,
        author TEXT NOT NULL REFERENCES identities, created INTEGER NOT NULL) STRICT;
      CREATE TABLE versions (id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks, base TEXT REFERENCES versions,
        number INTEGER NOT NULL, message TEXT NOT NULL REFERENCES messages, body TEXT NOT NULL, UNIQUE(task,id)) STRICT;
      CREATE TABLE files (version TEXT PRIMARY KEY REFERENCES versions, file_id TEXT NOT NULL, filename TEXT NOT NULL,
        note_id TEXT NOT NULL, note TEXT NOT NULL) STRICT;
      CREATE TABLE receipts (id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, operation TEXT NOT NULL,
        request_key TEXT NOT NULL, task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants,
        message TEXT NOT NULL REFERENCES messages, version TEXT REFERENCES versions, request_digest TEXT NOT NULL) STRICT;
      CREATE TABLE progress (seq INTEGER PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities,
        task TEXT NOT NULL REFERENCES tasks, updated INTEGER NOT NULL, version TEXT NOT NULL REFERENCES versions) STRICT;
      CREATE TABLE revisions (version TEXT PRIMARY KEY REFERENCES versions, expected TEXT NOT NULL REFERENCES versions,
        start INTEGER NOT NULL, end INTEGER NOT NULL, excerpt TEXT NOT NULL, reply TEXT NOT NULL REFERENCES messages,
        engine TEXT NOT NULL, call_id TEXT) STRICT;
      CREATE TABLE revision_jobs (call_id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, request_key TEXT NOT NULL,
        task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL, epoch INTEGER NOT NULL,
        created INTEGER NOT NULL, engine TEXT NOT NULL, state TEXT NOT NULL, replacement TEXT, expected TEXT REFERENCES versions) STRICT;
      CREATE TABLE draft_actions (task TEXT NOT NULL REFERENCES tasks, version TEXT NOT NULL REFERENCES versions,
        receipt TEXT PRIMARY KEY REFERENCES receipts, generation INTEGER, reply TEXT NOT NULL REFERENCES messages,
        expected TEXT REFERENCES versions) STRICT;
      CREATE TABLE reviews (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, task TEXT NOT NULL REFERENCES tasks,
        version TEXT NOT NULL REFERENCES versions, file_id TEXT NOT NULL, scope TEXT NOT NULL, question TEXT NOT NULL,
        focus TEXT NOT NULL, materials TEXT NOT NULL, authority TEXT NOT NULL, outcome TEXT NOT NULL, answer TEXT NOT NULL,
        receipt TEXT NOT NULL UNIQUE REFERENCES receipts, reply TEXT NOT NULL UNIQUE REFERENCES messages) STRICT;
      CREATE TABLE revision_previews (id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, request_key TEXT NOT NULL,
        task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL, epoch INTEGER NOT NULL,
        mode TEXT NOT NULL, session_digest TEXT NOT NULL, expires INTEGER NOT NULL, value_digest TEXT) STRICT;
      CREATE TABLE agent_history (kind TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY(kind,id)) STRICT;
      CREATE TABLE agent_consent (owner TEXT PRIMARY KEY REFERENCES identities, agent_id TEXT, generation INTEGER NOT NULL) STRICT;
      CREATE TABLE agent_grants (grant_id TEXT PRIMARY KEY REFERENCES grants, operation TEXT NOT NULL) STRICT;
      CREATE TABLE agent_calls (call_id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, actor TEXT NOT NULL REFERENCES identities,
        request_key TEXT NOT NULL, operation TEXT NOT NULL, grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL,
        authority_digest TEXT NOT NULL, session_digest TEXT NOT NULL, epoch INTEGER NOT NULL, agent_id TEXT NOT NULL,
        generation INTEGER NOT NULL, created INTEGER NOT NULL, context_digest TEXT NOT NULL, output_digest TEXT,
        citations TEXT, receipt TEXT REFERENCES receipts, state TEXT NOT NULL, preview_id TEXT, expires INTEGER, proposal TEXT) STRICT;
      CREATE TABLE agent_approvals (preview_id TEXT PRIMARY KEY, call_id TEXT NOT NULL REFERENCES agent_calls,
        base TEXT NOT NULL REFERENCES versions, expected TEXT NOT NULL REFERENCES versions, instruction TEXT NOT NULL,
        start INTEGER, end INTEGER, expires INTEGER NOT NULL, candidate_digest TEXT NOT NULL, decision TEXT NOT NULL, decided INTEGER) STRICT;
      PRAGMA user_version=9;
    `)
    db.prepare("INSERT INTO site VALUES ('site-mem-r402')").run()
    db.prepare("INSERT INTO identities VALUES ('a',?),('b',?),('writer',?),('reader',?),('none',?)")
      .run(sha('tok-a'), sha('tok-b'), sha('tok-w'), sha('tok-r'), sha('tok-n'))
    db.prepare("INSERT INTO agent_consent VALUES ('a','agent-1',1),('b','agent-1',1)").run()
    db.prepare("INSERT INTO tasks VALUES ('t1','a','标题A',?),('tb','b','标题B',?)").run(t0, t0)
    db.prepare("INSERT INTO assistants VALUES ('t1','writer',0),('tb','writer',0)").run()
    db.prepare("INSERT INTO messages VALUES ('m1','t1','t1','organize',?,NULL,'a','a',?),('mb1','tb','tb','organize',?,NULL,'b','b',?)")
      .run(body, t0, body, t0)
    db.prepare("INSERT INTO versions VALUES ('v1','t1',NULL,1,'m1',?),('vb1','tb',NULL,1,'mb1',?)").run(body, body)
    db.prepare("INSERT INTO files VALUES ('v1','f1','稿.txt','nf1',''),('vb1','fb1','稿.txt','nfb1','')").run()
    db.prepare("INSERT INTO receipts VALUES ('rc1','a','submit','k1','t1',NULL,'m1','v1',?),('rcb1','b','submit','kb1','tb',NULL,'mb1','vb1',?)")
      .run(fp('save', '标题A', body), fp('save', '标题B', body))
    db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t1',?,'v1'),('b','tb',?,'vb1')").run(t0, t0)
    return db
  }

  // 1. Valid single-DB & window cases
  {
    const db = makeMemDb()
    try {
      const dInflight = rwDigest('t1', 'v1', 'f1', '在途热换')
      const dActive = rwDigest('t1', 'v1', 'f1', '已产出停用')
      const dDel = rwDigest('t1', 'v1', 'f1', '受托重签审批')
      const dHistMax = rwDigest('t1', 'v1', 'f1', '历史MAX关闭')
      const dBInflight = rwDigest('tb', 'vb1', 'fb1', 'B在途')

      // Owner A: processing in-flight call (no output, no approvals)
      db.prepare("INSERT INTO revision_jobs VALUES ('c-inf','a','k-inf','t1',NULL,?,0,?,'model','processing',NULL,'v1')").run(dInflight, t0 + 10)
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c-inf', 'a', 'a', 'k-inf', 'rewrite', null, dInflight, sha('{}'), sha('tok-a'),
        0, 'agent-1', 1, t0 + 10, sha('ctx-inf'), null, null, null, 'processing', null, null, null,
      )
      db.prepare("INSERT INTO revision_previews VALUES ('p-inf','a','k-inf','t1',NULL,?,0,'rewrite',?,?,'')").run(
        dInflight, s3('tok-a'), t0 + 300_000,
      )

      // Owner A: produced owner rewrite (pending, output_digest != NULL)
      db.prepare("INSERT INTO revision_jobs VALUES ('c-act','a','k-act','t1',NULL,?,0,?,'model','ready','新替文','v1')").run(dActive, t0 + 20)
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c-act', 'a', 'a', 'k-act', 'rewrite', null, dActive, sha('{}'), sha('tok-a'),
        0, 'agent-1', 1, t0 + 20, sha('ctx-act'), rwOut('新替文'), null, null, 'ready', null, null, null,
      )
      db.prepare("INSERT INTO revision_previews VALUES ('p-act','a','k-act','t1',NULL,?,0,'rewrite',?,?,?)").run(
        dActive, s3('tok-a'), t0 + 300_000, fp('model', '新替文'),
      )

      // Owner A: delegated rewrite with earlier re-signed P1 (pending) + current P2 (approved)
      db.prepare("INSERT INTO grants VALUES ('g-del','a','writer','revise','t1',?,'k-del',?,0)").run(t0 + 600_000, dDel)
      db.prepare("INSERT INTO approvals VALUES ('g-del',0,'approved')").run()
      db.prepare("INSERT INTO agent_grants VALUES ('g-del','rewrite')").run()
      const delOut = rwOut('受托替文')
      db.prepare("INSERT INTO revision_jobs VALUES ('c-del','writer','k-del','t1','g-del',?,0,?,'model','ready','受托替文','v1')").run(dDel, t0 + 30)
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c-del', 'a', 'writer', 'k-del', 'rewrite', 'g-del', dDel, sha(JSON.stringify({ grantId: 'g-del' })), sha('tok-w'),
        0, 'agent-1', 1, t0 + 30, sha('ctx-del'), delOut, null, null, 'ready', null, null, null,
      )
      db.prepare("INSERT INTO revision_previews VALUES ('p-del-2','writer','k-del','t1','g-del',?,0,'rewrite',?,?,?)").run(
        dDel, s3('tok-w'), t0 + 600_000, fp('model', '受托替文'),
      )
      db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        'p-del-1', 'c-del', 'v1', 'v1', '受托重签审批', start, end, t0 + 200_000,
        rwCand18({ callId: 'c-del', owner: 'a', actor: 'writer', grantId: 'g-del', reqKey: 'k-del', reqDigest: dDel, sess: sha('tok-w'), agentId: 'agent-1', gen: 1, base: 'v1', expected: 'v1', prevId: 'p-del-1', expires: t0 + 200_000, outputDigest: delOut, replacement: '受托替文' }),
        'pending', null,
      )
      db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        'p-del-2', 'c-del', 'v1', 'v1', '受托重签审批', start, end, t0 + 600_000,
        rwCand18({ callId: 'c-del', owner: 'a', actor: 'writer', grantId: 'g-del', reqKey: 'k-del', reqDigest: dDel, sess: sha('tok-w'), agentId: 'agent-1', gen: 1, base: 'v1', expected: 'v1', prevId: 'p-del-2', expires: t0 + 600_000, outputDigest: delOut, replacement: '受托替文' }),
        'approved', t0 + 35,
      )

      // Owner A: historical MAX with output_digest != NULL at same generation=1 (MUST stay compatible!)
      db.prepare("INSERT INTO revision_jobs VALUES ('c-max','a','k-max','t1',NULL,?,0,?,'model','failed',NULL,'v1')").run(dHistMax, t0 + 40)
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c-max', 'a', 'a', 'k-max', 'rewrite', null, dHistMax, sha('{}'), sha('tok-a'),
        0, 'agent-1', 1, t0 + 40, sha('ctx-max'), rwOut('旧候选'), null, null, 'cancelled', null, null, null,
      )
      db.prepare("INSERT INTO revision_previews VALUES ('p-max','a','k-max','t1',NULL,?,0,'rewrite',?,?,NULL)").run(
        dHistMax, s3('tok-a'), MAX_SENTINEL,
      )

      // Owner B: already terminated in-flight at same generation=1 (no output, no approvals)
      db.prepare("INSERT INTO revision_jobs VALUES ('cb-inf','b','kb-inf','tb',NULL,?,0,?,'model','failed',NULL,'vb1')").run(dBInflight, t0 + 15)
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'cb-inf', 'b', 'b', 'kb-inf', 'rewrite', null, dBInflight, sha('{}'), sha('tok-b'),
        0, 'agent-1', 1, t0 + 15, sha('ctx-binf'), null, null, null, 'cancelled', null, null, null,
      )
      db.prepare("INSERT INTO revision_previews VALUES ('pb-inf','b','kb-inf','tb',NULL,?,0,'rewrite',?,?,NULL)").run(
        dBInflight, s3b('tok-b'), CONSENT_SENTINEL,
      )

      const before = auditDatabase(db)
      assert.equal(before.integrity, 'ok')
      assert.equal(before.previewRecords.find(p => p.keyHash === sha('kb-inf'))?.cancelKind, 'consent_revoked')
      assert.equal(before.previewRecords.find(p => p.keyHash === sha('k-max'))?.cancelKind, 'post_preview')

      // Transition 1: Owner A in-flight disconnect during processing WITHOUT consent bump (gen stays 1!) -> MUST PASS!
      db.prepare("UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id='p-inf'").run(CONSENT_SENTINEL)
      db.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id='c-inf'").run()
      db.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id='c-inf'").run()
      const afterInflight = auditDatabase(db, before, { checkDelta: false })
      assert.equal(afterInflight.previewRecords.find(p => p.keyHash === sha('k-inf'))?.cancelKind, 'consent_revoked')

      // Transition 2: Produced c-act & approved c-del revoked with consent generation bump (gen 1 -> 2 disabled) -> MUST PASS!
      db.prepare("UPDATE agent_consent SET agent_id=NULL,generation=2 WHERE owner='a'").run()
      db.prepare("UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id IN ('p-act','p-del-2')").run(CONSENT_SENTINEL)
      db.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id IN ('c-act','c-del')").run()
      db.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id IN ('c-act','c-del')").run()
      const afterDisabled = auditDatabase(db, before, { checkDelta: false })
      assert.equal(afterDisabled.previewRecords.find(p => p.keyHash === sha('k-act'))?.cancelKind, 'consent_revoked')
      assert.equal(afterDisabled.previewRecords.find(p => p.keyHash === sha('k-del'))?.cancelKind, 'consent_revoked')
      delta(before, afterDisabled, 0)

      // Transition 3: Owner A re-enables SAME agent (gen 2 -> 3, toggle is ON!) -> MUST STILL PASS (never infer from current toggle!)
      db.prepare("UPDATE agent_consent SET agent_id='agent-1',generation=3 WHERE owner='a'").run()
      const afterReenabled = auditDatabase(db, before, { checkDelta: false })
      assert.equal(afterReenabled.integrity, 'ok')
      delta(before, afterReenabled, 0)

      // Transition 4: Owner A switched directly to agent-2 (gen 1 -> 2, toggle is ON!) -> MUST PASS!
      db.prepare("UPDATE agent_consent SET agent_id='agent-2',generation=2 WHERE owner='a'").run()
      assert.equal(auditDatabase(db, before, { checkDelta: false }).integrity, 'ok')
    } finally { db.close() }
  }

  // 2. Adversarial single-DB and cross-window rejections (ALL MUST fail with audit_conflict)
  const rejectSingle = (label: string, setup: (db: DatabaseSync) => void) => {
    const db = makeMemDb()
    try {
      setup(db)
      assert.throws(() => auditDatabase(db), e => classifyAuditError(e) === 'audit_conflict', `${label}: must fail audit_conflict`)
    } finally { db.close() }
  }

  // 2a. Post-output owner rewrite marked consent_revoked at same generation=1
  rejectSingle('same-gen-produced-owner-consent-revoked', db => {
    const d = rwDigest('t1', 'v1', 'f1', '同代产出伪造停用')
    db.prepare("INSERT INTO revision_jobs VALUES ('c1','a','k1-rw','t1',NULL,?,0,?,'model','failed',NULL,'v1')").run(d, t0 + 10)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c1', 'a', 'a', 'k1-rw', 'rewrite', null, d, sha('{}'), sha('tok-a'),
      0, 'agent-1', 1, t0 + 10, sha('ctx'), rwOut('已产出候选'), null, null, 'cancelled', null, null, null,
    )
    db.prepare("INSERT INTO revision_previews VALUES ('p1','a','k1-rw','t1',NULL,?,0,'rewrite',?,?,NULL)").run(d, s3('tok-a'), CONSENT_SENTINEL)
  })

  // 2b. Delegated rewrite with pending approval marked consent_revoked at same generation=1
  rejectSingle('same-gen-delegated-pending-approval-consent-revoked', db => {
    const d = rwDigest('t1', 'v1', 'f1', '同代待批伪造停用')
    const out = rwOut('受托候选')
    db.prepare("INSERT INTO grants VALUES ('g1','a','writer','revise','t1',?,'k1-rw',?,0)").run(t0 + 600_000, d)
    db.prepare("INSERT INTO approvals VALUES ('g1',0,'approved')").run()
    db.prepare("INSERT INTO agent_grants VALUES ('g1','rewrite')").run()
    db.prepare("INSERT INTO revision_jobs VALUES ('c1','writer','k1-rw','t1','g1',?,0,?,'model','failed',NULL,'v1')").run(d, t0 + 10)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c1', 'a', 'writer', 'k1-rw', 'rewrite', 'g1', d, sha(JSON.stringify({ grantId: 'g1' })), sha('tok-w'),
      0, 'agent-1', 1, t0 + 10, sha('ctx'), out, null, null, 'cancelled', null, null, null,
    )
    db.prepare("INSERT INTO revision_previews VALUES ('p1','writer','k1-rw','t1','g1',?,0,'rewrite',?,?,NULL)").run(d, s3('tok-w'), CONSENT_SENTINEL)
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p1', 'c1', 'v1', 'v1', '同代待批伪造停用', start, end, t0 + 300_000,
      rwCand18({ callId: 'c1', owner: 'a', actor: 'writer', grantId: 'g1', reqKey: 'k1-rw', reqDigest: d, sess: sha('tok-w'), agentId: 'agent-1', gen: 1, base: 'v1', expected: 'v1', prevId: 'p1', expires: t0 + 300_000, outputDigest: out, replacement: '受托候选' }),
      'pending', null,
    )
  })

  // 2c. Delegated rewrite with earlier re-signed approval (P1 under same call_id while preview is P2) at same gen=1
  rejectSingle('same-gen-delegated-historical-resigned-approval-consent-revoked', db => {
    const d = rwDigest('t1', 'v1', 'f1', '历史重签审批同代停用')
    const out = rwOut('受托候选')
    db.prepare("INSERT INTO grants VALUES ('g1','a','writer','revise','t1',?,'k1-rw',?,0)").run(t0 + 600_000, d)
    db.prepare("INSERT INTO approvals VALUES ('g1',0,'approved')").run()
    db.prepare("INSERT INTO agent_grants VALUES ('g1','rewrite')").run()
    db.prepare("INSERT INTO revision_jobs VALUES ('c1','writer','k1-rw','t1','g1',?,0,?,'model','failed',NULL,'v1')").run(d, t0 + 10)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c1', 'a', 'writer', 'k1-rw', 'rewrite', 'g1', d, sha(JSON.stringify({ grantId: 'g1' })), sha('tok-w'),
      0, 'agent-1', 1, t0 + 10, sha('ctx'), out, null, null, 'cancelled', null, null, null,
    )
    db.prepare("INSERT INTO revision_previews VALUES ('p2','writer','k1-rw','t1','g1',?,0,'rewrite',?,?,NULL)").run(d, s3('tok-w'), CONSENT_SENTINEL)
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p1', 'c1', 'v1', 'v1', '历史重签审批同代停用', start, end, t0 + 200_000,
      rwCand18({ callId: 'c1', owner: 'a', actor: 'writer', grantId: 'g1', reqKey: 'k1-rw', reqDigest: d, sess: sha('tok-w'), agentId: 'agent-1', gen: 1, base: 'v1', expected: 'v1', prevId: 'p1', expires: t0 + 200_000, outputDigest: out, replacement: '受托候选' }),
      'approved', t0 + 20,
    )
  })

  // 2d. Multi-owner isolation: owner A bumped gen=2 does NOT excuse owner B's same-gen produced consent_revoked
  rejectSingle('other-owner-gen-bump-cannot-excuse-owner-b', db => {
    db.prepare("UPDATE agent_consent SET agent_id=NULL,generation=2 WHERE owner='a'").run()
    const d = rwDigest('tb', 'vb1', 'fb1', 'B同代产出')
    db.prepare("INSERT INTO revision_jobs VALUES ('cb1','b','kb-rw','tb',NULL,?,0,?,'model','failed',NULL,'vb1')").run(d, t0 + 10)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'cb1', 'b', 'b', 'kb-rw', 'rewrite', null, d, sha('{}'), sha('tok-b'),
      0, 'agent-1', 1, t0 + 10, sha('ctx-b'), rwOut('B候选'), null, null, 'cancelled', null, null, null,
    )
    db.prepare("INSERT INTO revision_previews VALUES ('pb1','b','kb-rw','tb',NULL,?,0,'rewrite',?,?,NULL)").run(d, s3b('tok-b'), CONSENT_SENTINEL)
  })

  // 2e. Mixed same-owner calls (one valid in-flight + one forged same-gen produced) -> reject forged call
  rejectSingle('mixed-same-owner-inflight-plus-forged-produced', db => {
    const d1 = rwDigest('t1', 'v1', 'f1', '合法在途')
    const d2 = rwDigest('t1', 'v1', 'f1', '同代产出')
    db.prepare("INSERT INTO revision_jobs VALUES ('c1','a','k1-inf','t1',NULL,?,0,?,'model','failed',NULL,'v1')").run(d1, t0 + 10)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c1', 'a', 'a', 'k1-inf', 'rewrite', null, d1, sha('{}'), sha('tok-a'),
      0, 'agent-1', 1, t0 + 10, sha('ctx1'), null, null, null, 'cancelled', null, null, null,
    )
    db.prepare("INSERT INTO revision_previews VALUES ('p1','a','k1-inf','t1',NULL,?,0,'rewrite',?,?,NULL)").run(d1, s3('tok-a'), CONSENT_SENTINEL)
    db.prepare("INSERT INTO revision_jobs VALUES ('c2','a','k2-out','t1',NULL,?,0,?,'model','failed',NULL,'v1')").run(d2, t0 + 20)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c2', 'a', 'a', 'k2-out', 'rewrite', null, d2, sha('{}'), sha('tok-a'),
      0, 'agent-1', 1, t0 + 20, sha('ctx2'), rwOut('产出'), null, null, 'cancelled', null, null, null,
    )
    db.prepare("INSERT INTO revision_previews VALUES ('p2','a','k2-out','t1',NULL,?,0,'rewrite',?,?,NULL)").run(d2, s3('tok-a'), CONSENT_SENTINEL)
  })

  // 2f. Owner-denied approval cannot carry MAX-2 even when consent generation bumped
  rejectSingle('denied-approval-with-max-2-even-after-gen-bump', db => {
    db.prepare("UPDATE agent_consent SET agent_id=NULL,generation=2 WHERE owner='a'").run()
    const d = rwDigest('t1', 'v1', 'f1', '拒批后不可变停用')
    const out = rwOut('被拒候选')
    db.prepare("INSERT INTO grants VALUES ('g1','a','writer','revise','t1',?,'k1-d',?,0)").run(t0 + 600_000, d)
    db.prepare("INSERT INTO approvals VALUES ('g1',0,'approved')").run()
    db.prepare("INSERT INTO agent_grants VALUES ('g1','rewrite')").run()
    db.prepare("INSERT INTO revision_jobs VALUES ('c1','writer','k1-d','t1','g1',?,0,?,'model','failed',NULL,'v1')").run(d, t0 + 10)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c1', 'a', 'writer', 'k1-d', 'rewrite', 'g1', d, sha(JSON.stringify({ grantId: 'g1' })), sha('tok-w'),
      0, 'agent-1', 1, t0 + 10, sha('ctx'), out, null, null, 'cancelled', null, null, null,
    )
    db.prepare("INSERT INTO revision_previews VALUES ('p1','writer','k1-d','t1','g1',?,0,'rewrite',?,?,NULL)").run(d, s3('tok-w'), CONSENT_SENTINEL)
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p1', 'c1', 'v1', 'v1', '拒批后不可变停用', start, end, t0 + 300_000,
      rwCand18({ callId: 'c1', owner: 'a', actor: 'writer', grantId: 'g1', reqKey: 'k1-d', reqDigest: d, sess: sha('tok-w'), agentId: 'agent-1', gen: 1, base: 'v1', expected: 'v1', prevId: 'p1', expires: t0 + 300_000, outputDigest: out, replacement: '被拒候选' }),
      'denied', t0 + 25,
    )
  })

  // 2g. Unknown sentinel MAX-3 rejected
  rejectSingle('unknown-sentinel-max-3', db => {
    const d = rwDigest('t1', 'v1', 'f1', '未知哨兵')
    db.prepare("INSERT INTO revision_jobs VALUES ('c1','a','k1-u','t1',NULL,?,0,?,'model','failed',NULL,'v1')").run(d, t0 + 10)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c1', 'a', 'a', 'k1-u', 'rewrite', null, d, sha('{}'), sha('tok-a'),
      0, 'agent-1', 1, t0 + 10, sha('ctx'), null, null, null, 'cancelled', null, null, null,
    )
    db.prepare("INSERT INTO revision_previews VALUES ('p1','a','k1-u','t1',NULL,?,0,'rewrite',?,?,NULL)").run(d, s3('tok-a'), UNKNOWN_SENTINEL)
  })

  // 3. Window rejections: baseline -> after without owner consent generation increment
  // 3a. pending -> consent_revoked without incrementing consent generation (both gen 1->1 and pre-bumped gen 2->2 with call gen=1!)
  for (const preGen of [1, 2] as const) {
    const db = makeMemDb()
    try {
      if (preGen === 2) db.prepare("UPDATE agent_consent SET agent_id='agent-2',generation=2 WHERE owner='a'").run()
      const d = rwDigest('t1', 'v1', 'f1', '窗口无增代次')
      db.prepare("INSERT INTO revision_jobs VALUES ('c1','a','k1-w','t1',NULL,?,0,?,'model','ready','新替文','v1')").run(d, t0 + 10)
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c1', 'a', 'a', 'k1-w', 'rewrite', null, d, sha('{}'), sha('tok-a'),
        0, 'agent-1', 1, t0 + 10, sha('ctx'), rwOut('新替文'), null, null, 'ready', null, null, null,
      )
      db.prepare("INSERT INTO revision_previews VALUES ('p1','a','k1-w','t1',NULL,?,0,'rewrite',?,?,?)").run(
        d, s3('tok-a'), t0 + 300_000, fp('model', '新替文'),
      )
      const before = auditDatabase(db)
      db.prepare("UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id='p1'").run(CONSENT_SENTINEL)
      db.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id='c1'").run()
      db.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id='c1'").run()
      assert.throws(() => auditDatabase(db, before, { checkDelta: false }),
        e => classifyAuditError(e) === 'audit_conflict', `window pending->consent_revoked preGen=${preGen} must fail`)
      if (preGen === 2) {
        // Even though single-DB after passes (call.gen=1 < consent.gen=2), window delta(before, after) MUST reject!
        const afterSingle = auditDatabase(db)
        assert.throws(() => delta(before, afterSingle, 0),
          e => classifyAuditError(e) === 'audit_conflict', 'delta() window must require consent gen > before.gen')
      }
    } finally { db.close() }
  }

  // 3b. generating (no output at before) -> consent_revoked WITH output written in after, without consent bump -> MUST fail!
  {
    const db = makeMemDb()
    try {
      const d = rwDigest('t1', 'v1', 'f1', '窗口在途产出后伪造停用')
      db.prepare("INSERT INTO revision_jobs VALUES ('c1','a','k1-g','t1',NULL,?,0,?,'model','processing',NULL,'v1')").run(d, t0 + 10)
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c1', 'a', 'a', 'k1-g', 'rewrite', null, d, sha('{}'), sha('tok-a'),
        0, 'agent-1', 1, t0 + 10, sha('ctx'), null, null, null, 'processing', null, null, null,
      )
      db.prepare("INSERT INTO revision_previews VALUES ('p1','a','k1-g','t1',NULL,?,0,'rewrite',?,?,'')").run(
        d, s3('tok-a'), t0 + 300_000,
      )
      const before = auditDatabase(db)
      db.prepare("UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id='p1'").run(CONSENT_SENTINEL)
      db.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id='c1'").run()
      db.prepare("UPDATE agent_calls SET state='cancelled',output_digest=? WHERE call_id='c1'").run(rwOut('晚到产出'))
      assert.throws(() => auditDatabase(db, before, { checkDelta: false }),
        e => classifyAuditError(e) === 'audit_conflict', 'generating->output+consent_revoked without gen bump must fail')
    } finally { db.close() }
  }

  // 3c. pending -> consent_revoked with output_digest stripped to NULL at same gen=1 -> MUST fail!
  {
    const db = makeMemDb()
    try {
      const d = rwDigest('t1', 'v1', 'f1', '删产出冒充在途')
      db.prepare("INSERT INTO revision_jobs VALUES ('c1','a','k1-s','t1',NULL,?,0,?,'model','ready','新替文','v1')").run(d, t0 + 10)
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c1', 'a', 'a', 'k1-s', 'rewrite', null, d, sha('{}'), sha('tok-a'),
        0, 'agent-1', 1, t0 + 10, sha('ctx'), rwOut('新替文'), null, null, 'ready', null, null, null,
      )
      db.prepare("INSERT INTO revision_previews VALUES ('p1','a','k1-s','t1',NULL,?,0,'rewrite',?,?,?)").run(
        d, s3('tok-a'), t0 + 300_000, fp('model', '新替文'),
      )
      const before = auditDatabase(db)
      db.prepare("UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id='p1'").run(CONSENT_SENTINEL)
      db.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id='c1'").run()
      db.prepare("UPDATE agent_calls SET state='cancelled',output_digest=NULL WHERE call_id='c1'").run()
      assert.throws(() => auditDatabase(db, before, { checkDelta: false }),
        e => classifyAuditError(e) === 'audit_conflict', 'stripping output_digest to fake in-flight must fail')
    } finally { db.close() }
  }
})
