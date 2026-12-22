// Pure in-memory unit tests for tests/b042-audit.ts (zero disk DBs, zero live servers, zero src/ imports).
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { auditDatabase, delta, reconcile } from './b042-audit.ts'

const sha = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex')
const fp = (...fields: unknown[]) => sha(JSON.stringify(fields))
const v1Digest = (op: string, reqDigest: string) => 'v1:' + sha(JSON.stringify(['agent-network-v1', op, reqDigest]))

const T0 = 1_700_000_000_000
const AGENT1 = 'agent-alpha'
const AGENT2 = 'agent-beta'
const TOK_A = sha('token-a')
const TOK_B = sha('token-b')
const TOK_WRITER = sha('token-writer')
const TOK_READER = sha('token-reader')
const TOK_NONE = sha('token-none')
const BODY_V1 = '第一版底稿。\n需要续写。'
const BODY_V2 = '第二版底稿。\n继续修改。'
const PROPOSED = '第二版底稿。\n周五，一起开拍！'
const PROPOSED2 = '第二版底稿。\n周六，一起开拍！'

function createSchema9MemoryDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE site (id TEXT PRIMARY KEY) STRICT;
    CREATE TABLE identities (actor TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL) STRICT;
    CREATE TABLE sessions (digest TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, expires INTEGER NOT NULL) STRICT;
    CREATE TABLE tasks (id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, title TEXT NOT NULL, created INTEGER NOT NULL) STRICT;
    CREATE TABLE grants (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, helper TEXT NOT NULL REFERENCES identities,
      permission TEXT NOT NULL, task TEXT NOT NULL, expires INTEGER NOT NULL,
      request_key TEXT, source_digest TEXT, revoked INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE TABLE messages (
      id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks, assigned TEXT NOT NULL REFERENCES tasks,
      owner TEXT NOT NULL REFERENCES identities, author TEXT NOT NULL REFERENCES identities,
      created INTEGER NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, addition TEXT
    ) STRICT;
    CREATE TABLE versions (
      id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks, number INTEGER NOT NULL CHECK(number>0),
      message TEXT NOT NULL REFERENCES messages, base TEXT REFERENCES versions, body TEXT NOT NULL,
      UNIQUE(task,number), UNIQUE(task,id)
    ) STRICT;
    CREATE TABLE files (
      version TEXT PRIMARY KEY REFERENCES versions, file_id TEXT UNIQUE NOT NULL, filename TEXT NOT NULL,
      note_id TEXT UNIQUE NOT NULL, note TEXT NOT NULL
    ) STRICT;
    CREATE TABLE receipts (
      id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, request_key TEXT NOT NULL,
      grant_id TEXT UNIQUE REFERENCES grants, task TEXT NOT NULL REFERENCES tasks,
      operation TEXT NOT NULL, message TEXT NOT NULL REFERENCES messages,
      version TEXT UNIQUE REFERENCES versions, request_digest TEXT,
      UNIQUE(actor, request_key)
    ) STRICT;
    CREATE TABLE progress (
      seq INTEGER PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities,
      task TEXT NOT NULL REFERENCES tasks, updated INTEGER NOT NULL, version TEXT NOT NULL REFERENCES versions
    ) STRICT;
    CREATE TABLE assistants (task TEXT PRIMARY KEY REFERENCES tasks, helper TEXT NOT NULL REFERENCES identities, epoch INTEGER NOT NULL) STRICT;
    CREATE TABLE approvals (grant_id TEXT PRIMARY KEY REFERENCES grants, epoch INTEGER NOT NULL, state TEXT NOT NULL) STRICT;
    CREATE TABLE revision_jobs (
      call_id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, request_key TEXT NOT NULL,
      task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL,
      epoch INTEGER NOT NULL, created INTEGER NOT NULL, engine TEXT NOT NULL, state TEXT NOT NULL,
      replacement TEXT, expected TEXT REFERENCES versions, UNIQUE(actor, request_key)
    ) STRICT;
    CREATE TABLE revisions (
      version TEXT PRIMARY KEY REFERENCES versions, expected TEXT NOT NULL REFERENCES versions,
      start INTEGER NOT NULL, end INTEGER NOT NULL, excerpt TEXT NOT NULL, reply TEXT UNIQUE NOT NULL REFERENCES messages,
      engine TEXT NOT NULL, call_id TEXT UNIQUE REFERENCES revision_jobs
    ) STRICT;
    CREATE TABLE draft_actions (
      receipt TEXT PRIMARY KEY REFERENCES receipts DEFERRABLE INITIALLY DEFERRED,
      task TEXT NOT NULL REFERENCES tasks, version TEXT NOT NULL,
      reply TEXT UNIQUE NOT NULL REFERENCES messages, generation INTEGER CHECK(generation>0),
      expected TEXT REFERENCES versions, UNIQUE(task,generation),
      FOREIGN KEY(task,version) REFERENCES versions(task,id)
    ) STRICT;
    CREATE TABLE reviews (
      seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, task TEXT NOT NULL, version TEXT NOT NULL,
      file_id TEXT NOT NULL REFERENCES files(file_id), scope TEXT NOT NULL, question TEXT NOT NULL,
      focus TEXT NOT NULL, materials TEXT NOT NULL, authority TEXT NOT NULL, outcome TEXT NOT NULL,
      answer TEXT NOT NULL, receipt TEXT UNIQUE NOT NULL REFERENCES receipts DEFERRABLE INITIALLY DEFERRED,
      reply TEXT UNIQUE NOT NULL REFERENCES messages, FOREIGN KEY(task,version) REFERENCES versions(task,id)
    ) STRICT;
    CREATE TABLE revision_previews (
      id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES identities, request_key TEXT NOT NULL,
      task TEXT NOT NULL REFERENCES tasks, grant_id TEXT REFERENCES grants, request_digest TEXT NOT NULL,
      epoch INTEGER NOT NULL, mode TEXT NOT NULL, session_digest TEXT NOT NULL, expires INTEGER NOT NULL,
      value_digest TEXT, UNIQUE(actor, request_key)
    ) STRICT;
    CREATE TABLE agent_history (kind TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY(kind,id)) STRICT;
    CREATE TABLE agent_consent (owner TEXT PRIMARY KEY REFERENCES identities, agent_id TEXT, generation INTEGER NOT NULL) STRICT;
    CREATE TABLE agent_grants (grant_id TEXT PRIMARY KEY REFERENCES grants, operation TEXT NOT NULL) STRICT;
    CREATE TABLE agent_calls (
      call_id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES identities, actor TEXT NOT NULL REFERENCES identities,
      request_key TEXT NOT NULL, operation TEXT NOT NULL, grant_id TEXT REFERENCES grants,
      request_digest TEXT NOT NULL, authority_digest TEXT NOT NULL, session_digest TEXT NOT NULL,
      epoch INTEGER NOT NULL, agent_id TEXT NOT NULL, generation INTEGER NOT NULL, created INTEGER NOT NULL,
      context_digest TEXT NOT NULL, output_digest TEXT, citations TEXT,
      receipt TEXT UNIQUE REFERENCES receipts DEFERRABLE INITIALLY DEFERRED,
      state TEXT NOT NULL, preview_id TEXT, expires INTEGER, proposal TEXT, UNIQUE(actor,request_key)
    ) STRICT;
    CREATE TABLE agent_approvals (
      preview_id TEXT PRIMARY KEY, call_id TEXT NOT NULL REFERENCES agent_calls,
      base TEXT NOT NULL REFERENCES versions, expected TEXT NOT NULL REFERENCES versions,
      instruction TEXT NOT NULL, start INTEGER, end INTEGER, expires INTEGER NOT NULL,
      candidate_digest TEXT NOT NULL, decision TEXT NOT NULL, decided INTEGER
    ) STRICT;
    PRAGMA user_version=9;
  `)
  db.prepare("INSERT INTO site VALUES ('site-mem-b042')").run()
  db.prepare("INSERT INTO identities VALUES ('a',?),('b',?),('writer',?),('reader',?),('none',?)")
    .run(TOK_A, TOK_B, TOK_WRITER, TOK_READER, TOK_NONE)
  db.prepare("INSERT INTO agent_consent VALUES ('a',?,1)").run(AGENT1)
  db.prepare("INSERT INTO tasks VALUES ('t1','a','测试稿',?)").run(T0)
  db.prepare("INSERT INTO assistants VALUES ('t1','writer',0)").run()
  db.prepare("INSERT INTO messages VALUES ('m1','t1','t1','a','a',?,'organize',?,NULL)").run(T0, BODY_V1)
  db.prepare("INSERT INTO versions VALUES ('v1','t1',1,'m1',NULL,?)").run(BODY_V1)
  db.prepare("INSERT INTO files VALUES ('v1','f1','稿.txt','n1','备注1')").run()
  db.prepare("INSERT INTO receipts VALUES ('rc1','a','k-v1',NULL,'t1','submit','m1','v1',?)").run(fp('save', '测试稿', BODY_V1))
  db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t1',?,'v1')").run(T0)
  db.prepare("INSERT INTO messages VALUES ('m2','t1','t1','a','a',?,'append',?,NULL)").run(T0 + 10, '追加')
  db.prepare("INSERT INTO versions VALUES ('v2','t1',2,'m2','v1',?)").run(BODY_V2)
  db.prepare("INSERT INTO files VALUES ('v2','f2','稿.txt','n2','备注1')").run()
  db.prepare("INSERT INTO receipts VALUES ('rc2','a','k-v2',NULL,'t1','append','m2','v2',?)").run(fp('append', 't1', 'v1', 'v1', '追加'))
  db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t1',?,'v2')").run(T0 + 10)
  return db
}

type CandArgs = {
  callId: string, owner?: string, actor: string, grantId: string, epoch?: number,
  requestKey: string, requestDigest: string, sessionDigest?: string,
  agentId?: string, generation?: number, base?: string, expected?: string,
  previewId: string, expires: number, outputDigest: string, baseBody?: string, proposedBody: string,
}

function cand18(a: CandArgs) {
  return sha(JSON.stringify([
    a.callId, a.owner ?? 'a', a.actor, 'continue', a.grantId, a.epoch ?? 0,
    a.requestKey, a.requestDigest, a.sessionDigest ?? TOK_WRITER,
    a.agentId ?? AGENT1, a.generation ?? 1, a.base ?? 'v1', a.expected ?? 'v2',
    a.previewId, a.expires, a.outputDigest, sha(a.baseBody ?? BODY_V1), sha(a.proposedBody),
  ]))
}

function contReqDigest(instruction: string, task = 't1', base = 'v1', fileId = 'f1', sourceId = 'm1', expected = 'v2') {
  return sha(JSON.stringify(['continue', task, base, fileId, sourceId, expected, instruction]))
}
function contCtxDigest(instruction: string, body = BODY_V1) {
  return sha(JSON.stringify({ operation: 'continue', body, instruction }))
}
function ownerScope(task = 't1', base = 'v1', expected = 'v2') {
  return TOK_A + ':' + sha(JSON.stringify([task, base, expected]))
}

function insertDelegatedGrant(
  db: DatabaseSync,
  grantId: string,
  requestKey: string,
  reqDigest: string,
  opts: { epoch?: number, state?: string, revoked?: number, permission?: string, helper?: string, owner?: string, task?: string, expires?: number, sourceDigest?: string } = {},
) {
  db.prepare('INSERT INTO grants VALUES (?,?,?,?,?,?,?,?,?)').run(
    grantId, opts.owner ?? 'a', opts.helper ?? 'writer', opts.permission ?? 'continue',
    opts.task ?? 't1', opts.expires ?? T0 + 600_000, requestKey,
    opts.sourceDigest ?? v1Digest(opts.permission ?? 'continue', reqDigest), opts.revoked ?? 0,
  )
  db.prepare('INSERT INTO approvals VALUES (?,?,?)').run(grantId, opts.epoch ?? 0, opts.state ?? 'approved')
}

function withIsolatedDb(setup: (db: DatabaseSync) => void, fn: (db: DatabaseSync) => void) {
  const db = createSchema9MemoryDb()
  try {
    setup(db)
    fn(db)
  } finally {
    db.close()
  }
}

test('R4-01 · single-DB valid undelivered, re-issued, denied-cancelled, and coexisting non-continue states', () => {
  const db = createSchema9MemoryDb()
  try {
    const out1 = sha(JSON.stringify({ body: PROPOSED }))
    const prop1 = JSON.stringify({ body: PROPOSED })
    const instrOwner = '本人续写'
    const instrOwner2 = '本人新要求'
    const instrDel = '受托待批续写'
    const instrDenied = '受托拒批续写'
    const instrPre = '受托未签发续写'
    const instrProc = '受托处理中续写'
    const instrFail = '受托失败续写'

    // 1. Owner unissued ready (post-Tx1), issued 2-seg ready, legacy 1-seg ready, processing, unknown, failed
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-own-unissued', 'a', 'a', 'k-own-unissued', 'continue', null, contReqDigest(instrOwner), sha('{}'),
      ownerScope(), 0, AGENT1, 1, T0 + 20, contCtxDigest(instrOwner), out1, null, null, 'ready', null, null, prop1,
    )
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-own-issued', 'a', 'a', 'k-own-issued', 'continue', null, contReqDigest(instrOwner), sha('{}'),
      ownerScope(), 0, AGENT1, 1, T0 + 25, contCtxDigest(instrOwner), out1, null, null, 'ready', 'p-own-1', T0 + 300_025, prop1,
    )
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-own-1seg', 'a', 'a', 'k-own-1seg', 'continue', null, contReqDigest(instrOwner), sha('{}'),
      TOK_A, 0, AGENT1, 1, T0 + 26, contCtxDigest(instrOwner), out1, null, null, 'ready', 'p-own-1seg', T0 + 300_026, prop1,
    )
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-own-sup', 'a', 'a', 'k-own-sup', 'continue', null, contReqDigest(instrOwner), sha('{}'),
      ownerScope(), 0, AGENT1, 1, T0 + 22, contCtxDigest(instrOwner), out1, null, null, 'cancelled', 'p-own-sup', -1, null,
    )
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-own-displacer', 'a', 'a', 'k-own-disp', 'continue', null, contReqDigest(instrOwner2), sha('{}'),
      ownerScope(), 0, AGENT1, 1, T0 + 28, contCtxDigest(instrOwner2), null, null, null, 'processing', null, null, null,
    )
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-own-unk', 'a', 'a', 'k-own-unk', 'continue', null, contReqDigest('未知'), sha('{}'),
      ownerScope(), 0, AGENT1, 1, T0 + 29, contCtxDigest('未知'), null, null, null, 'unknown', null, null, null,
    )
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-own-fail', 'a', 'a', 'k-own-fail', 'continue', null, contReqDigest('失败'), sha('{}'),
      ownerScope(), 0, AGENT1, 1, T0 + 30, contCtxDigest('失败'), null, null, null, 'failed', null, null, null,
    )

    // 2. Delegated processing, failed, unissued ready
    const dProc = contReqDigest(instrProc)
    insertDelegatedGrant(db, 'g-proc', 'k-del-proc', dProc)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-del-proc', 'a', 'writer', 'k-del-proc', 'continue', 'g-proc', dProc, sha(JSON.stringify({ grantId: 'g-proc' })),
      TOK_WRITER, 0, AGENT1, 1, T0 + 31, contCtxDigest(instrProc), null, null, null, 'processing', null, null, null,
    )
    const dFail = contReqDigest(instrFail)
    insertDelegatedGrant(db, 'g-fail', 'k-del-fail', dFail)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-del-fail', 'a', 'writer', 'k-del-fail', 'continue', 'g-fail', dFail, sha(JSON.stringify({ grantId: 'g-fail' })),
      TOK_WRITER, 0, AGENT1, 1, T0 + 32, contCtxDigest(instrFail), null, null, null, 'failed', null, null, null,
    )
    const dPre = contReqDigest(instrPre)
    insertDelegatedGrant(db, 'g-pre', 'k-del-pre', dPre)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-del-pre', 'a', 'writer', 'k-del-pre', 'continue', 'g-pre', dPre, sha(JSON.stringify({ grantId: 'g-pre' })),
      TOK_WRITER, 0, AGENT1, 1, T0 + 33, contCtxDigest(instrPre), out1, null, null, 'ready', null, null, prop1,
    )

    // 3. Delegated ready re-issued (earlier expired P1 + active P2 approved, with post-preview revoked grant still valid!)
    const dDel = contReqDigest(instrDel)
    insertDelegatedGrant(db, 'g-del', 'k-del-re', dDel, { revoked: 1 })
    const e1 = T0 + 300_040, e2 = T0 + 600_040
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-del-re', 'a', 'writer', 'k-del-re', 'continue', 'g-del', dDel, sha(JSON.stringify({ grantId: 'g-del' })),
      TOK_WRITER, 0, AGENT1, 1, T0 + 40, contCtxDigest(instrDel), out1, null, null, 'ready', 'p-del-2', e2, prop1,
    )
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-del-1', 'c-del-re', 'v1', 'v2', instrDel, null, null, e1,
      cand18({ callId: 'c-del-re', actor: 'writer', grantId: 'g-del', requestKey: 'k-del-re', requestDigest: dDel, previewId: 'p-del-1', expires: e1, outputDigest: out1, proposedBody: PROPOSED }),
      'pending', null,
    )
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-del-2', 'c-del-re', 'v1', 'v2', instrDel, null, null, e2,
      cand18({ callId: 'c-del-re', actor: 'writer', grantId: 'g-del', requestKey: 'k-del-re', requestDigest: dDel, previewId: 'p-del-2', expires: e2, outputDigest: out1, proposedBody: PROPOSED }),
      'approved', T0 + 50,
    )

    // 4. Delegated cancelled with earlier re-signed P1 (pending) + current P2 (denied) and cleared proposal
    const dDeny = contReqDigest(instrDenied)
    insertDelegatedGrant(db, 'g-deny', 'k-del-deny', dDeny)
    const ed1 = T0 + 300_060, ed2 = T0 + 600_060
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-del-deny', 'a', 'writer', 'k-del-deny', 'continue', 'g-deny', dDeny, sha(JSON.stringify({ grantId: 'g-deny' })),
      TOK_WRITER, 0, AGENT1, 1, T0 + 60, contCtxDigest(instrDenied), out1, null, null, 'cancelled', 'p-deny-2', ed2, null,
    )
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-deny-1', 'c-del-deny', 'v1', 'v2', instrDenied, null, null, ed1,
      cand18({ callId: 'c-del-deny', actor: 'writer', grantId: 'g-deny', requestKey: 'k-del-deny', requestDigest: dDeny, previewId: 'p-deny-1', expires: ed1, outputDigest: out1, proposedBody: PROPOSED }),
      'pending', null,
    )
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-deny-2', 'c-del-deny', 'v1', 'v2', instrDenied, null, null, ed2,
      cand18({ callId: 'c-del-deny', actor: 'writer', grantId: 'g-deny', requestKey: 'k-del-deny', requestDigest: dDeny, previewId: 'p-deny-2', expires: ed2, outputDigest: out1, proposedBody: PROPOSED }),
      'denied', T0 + 70,
    )

    // 5. Coexisting non-continue call (ask ready) must not be falsely rejected
    const askOut = sha(JSON.stringify({ answer: '只读回答' }))
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-ask', 'a', 'a', 'k-ask', 'ask', null, sha('ask-req'), sha('{}'),
      TOK_A, 0, AGENT1, 1, T0 + 80, sha('ask-ctx'), askOut, null, null, 'ready', null, null, JSON.stringify({ answer: '只读回答' }),
    )

    const snap = auditDatabase(db)
    assert.equal(snap.integrity, 'ok')
    assert.equal(snap.calls.length, 13)
    assert.equal(snap.approvals.length, 4)
    const serialized = JSON.stringify(snap)
    for (const secret of ['g-del', 'g-deny', 'p-del-1', 'p-del-2', 'p-deny-2', 'c-del-re', PROPOSED, instrDel, TOK_A, TOK_WRITER]) {
      assert.equal(serialized.includes(secret), false, 'snapshot leaked secret: ' + secret)
    }
  } finally { db.close() }
})

test('R4-01 · single-DB rejects undelivered continue inconsistencies across content, generation/epoch, approval, and state', () => {
  const out1 = sha(JSON.stringify({ body: PROPOSED }))
  const prop1 = JSON.stringify({ body: PROPOSED })
  const instr = '受托续写'
  const dDel = contReqDigest(instr)
  const exp1 = T0 + 300_000, exp2 = T0 + 600_000

  const seedReadyDelegated = (db: DatabaseSync) => {
    insertDelegatedGrant(db, 'g-1', 'k-1', dDel)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-1', 'a', 'writer', 'k-1', 'continue', 'g-1', dDel, sha(JSON.stringify({ grantId: 'g-1' })),
      TOK_WRITER, 0, AGENT1, 1, T0 + 40, contCtxDigest(instr), out1, null, null, 'ready', 'p-2', exp2, prop1,
    )
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-1', 'c-1', 'v1', 'v2', instr, null, null, exp1,
      cand18({ callId: 'c-1', actor: 'writer', grantId: 'g-1', requestKey: 'k-1', requestDigest: dDel, previewId: 'p-1', expires: exp1, outputDigest: out1, proposedBody: PROPOSED }),
      'pending', null,
    )
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-2', 'c-1', 'v1', 'v2', instr, null, null, exp2,
      cand18({ callId: 'c-1', actor: 'writer', grantId: 'g-1', requestKey: 'k-1', requestDigest: dDel, previewId: 'p-2', expires: exp2, outputDigest: out1, proposedBody: PROPOSED }),
      'pending', null,
    )
  }

  // Baseline valid check
  withIsolatedDb(seedReadyDelegated, db => {
    assert.equal(auditDatabase(db).integrity, 'ok')
  })

  const faults: readonly [string, (db: DatabaseSync) => void][] = [
    // Candidate content
    ['proposal-output-digest-mismatch', db => {
      db.prepare("UPDATE agent_calls SET proposal=? WHERE call_id='c-1'").run(JSON.stringify({ body: PROPOSED2 }))
    }],
    ['proposal-extra-key', db => {
      const bad = JSON.stringify({ body: PROPOSED, extra: 1 })
      db.prepare("UPDATE agent_calls SET proposal=?,output_digest=? WHERE call_id='c-1'").run(bad, sha(bad))
    }],
    ['proposal-whitespace-only', db => {
      const bad = JSON.stringify({ body: '   \n\t ' })
      db.prepare("UPDATE agent_calls SET proposal=?,output_digest=? WHERE call_id='c-1'").run(bad, sha(bad))
    }],
    ['proposal-nul-byte', db => {
      const bad = JSON.stringify({ body: PROPOSED + '\0x' })
      db.prepare("UPDATE agent_calls SET proposal=?,output_digest=? WHERE call_id='c-1'").run(bad, sha(bad))
    }],
    ['proposal-unchanged-from-base', db => {
      const same = JSON.stringify({ body: BODY_V1 })
      const o = sha(same)
      db.prepare("UPDATE agent_calls SET proposal=?,output_digest=? WHERE call_id='c-1'").run(same, o)
      db.prepare("UPDATE agent_approvals SET candidate_digest=? WHERE preview_id='p-1'").run(
        cand18({ callId: 'c-1', actor: 'writer', grantId: 'g-1', requestKey: 'k-1', requestDigest: dDel, previewId: 'p-1', expires: exp1, outputDigest: o, proposedBody: BODY_V1 }),
      )
      db.prepare("UPDATE agent_approvals SET candidate_digest=? WHERE preview_id='p-2'").run(
        cand18({ callId: 'c-1', actor: 'writer', grantId: 'g-1', requestKey: 'k-1', requestDigest: dDel, previewId: 'p-2', expires: exp2, outputDigest: o, proposedBody: BODY_V1 }),
      )
    }],
    ['active-approval-candidate-digest-tampered', db => {
      db.prepare("UPDATE agent_approvals SET candidate_digest=? WHERE preview_id='p-2'").run('f'.repeat(64))
    }],
    ['earlier-resigned-approval-candidate-digest-tampered', db => {
      db.prepare("UPDATE agent_approvals SET candidate_digest=? WHERE preview_id='p-1'").run('e'.repeat(64))
    }],
    ['context-digest-tampered', db => {
      db.prepare("UPDATE agent_calls SET context_digest=? WHERE call_id='c-1'").run('a'.repeat(64))
    }],
    ['request-digest-mismatch-with-approval-base', db => {
      const badReq = contReqDigest('不同要求')
      db.prepare("UPDATE grants SET source_digest=? WHERE id='g-1'").run(v1Digest('continue', badReq))
      db.prepare("UPDATE agent_calls SET request_digest=? WHERE call_id='c-1'").run(badReq)
      db.prepare("UPDATE agent_approvals SET candidate_digest=? WHERE preview_id='p-1'").run(
        cand18({ callId: 'c-1', actor: 'writer', grantId: 'g-1', requestKey: 'k-1', requestDigest: badReq, previewId: 'p-1', expires: exp1, outputDigest: out1, proposedBody: PROPOSED }),
      )
      db.prepare("UPDATE agent_approvals SET candidate_digest=? WHERE preview_id='p-2'").run(
        cand18({ callId: 'c-1', actor: 'writer', grantId: 'g-1', requestKey: 'k-1', requestDigest: badReq, previewId: 'p-2', expires: exp2, outputDigest: out1, proposedBody: PROPOSED }),
      )
    }],
    ['cancelled-retains-proposal', db => {
      db.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id='c-1'").run()
    }],
    ['processing-carries-output-digest', db => {
      db.prepare("DELETE FROM agent_approvals WHERE call_id='c-1'").run()
      db.prepare("UPDATE agent_calls SET state='processing',proposal=NULL,preview_id=NULL,expires=NULL WHERE call_id='c-1'").run()
    }],
    // Generation & Epoch
    ['active-ready-behind-consent-generation', db => {
      db.prepare("UPDATE agent_consent SET agent_id=NULL,generation=2 WHERE owner='a'").run()
    }],
    ['active-ready-generation-exceeds-consent', db => {
      db.prepare("UPDATE agent_calls SET generation=2 WHERE call_id='c-1'").run()
    }],
    ['active-ready-wrong-agent-id', db => {
      db.prepare("UPDATE agent_consent SET agent_id=? WHERE owner='a'").run(AGENT2)
    }],
    ['grant-not-approved', db => {
      db.prepare("UPDATE approvals SET state='pending' WHERE grant_id='g-1'").run()
    }],
    ['grant-wrong-permission', db => {
      db.prepare("UPDATE grants SET permission='shorten',source_digest=? WHERE id='g-1'").run(v1Digest('shorten', dDel))
    }],
    ['grant-epoch-mismatch', db => {
      db.prepare("UPDATE assistants SET epoch=1 WHERE task='t1'").run()
      db.prepare("UPDATE approvals SET epoch=1 WHERE grant_id='g-1'").run()
    }],
    ['call-epoch-exceeds-task-epoch', db => {
      db.prepare("UPDATE approvals SET epoch=2 WHERE grant_id='g-1'").run()
      db.prepare("UPDATE agent_calls SET epoch=2 WHERE call_id='c-1'").run()
    }],
    ['grant-missing-v1-prefix', db => {
      db.prepare("UPDATE grants SET source_digest=? WHERE id='g-1'").run(dDel)
    }],
    ['delegated-wrong-session-digest', db => {
      db.prepare("UPDATE agent_calls SET session_digest=? WHERE call_id='c-1'").run(TOK_READER)
    }],
    // Approval result & deadline
    ['pending-with-decided-timestamp', db => {
      db.prepare("UPDATE agent_approvals SET decided=? WHERE preview_id='p-2'").run(T0 + 45)
    }],
    ['approved-missing-decided', db => {
      db.prepare("UPDATE agent_approvals SET decision='approved',decided=NULL WHERE preview_id='p-2'").run()
    }],
    ['approved-after-expiry', db => {
      db.prepare("UPDATE agent_approvals SET decision='approved',decided=? WHERE preview_id='p-2'").run(exp2 + 1)
    }],
    ['approval-expires-disagrees-with-call', db => {
      db.prepare("UPDATE agent_calls SET expires=? WHERE call_id='c-1'").run(exp2 + 1000)
    }],
    ['earlier-resigned-expires-not-earlier', db => {
      db.prepare("UPDATE agent_approvals SET expires=?,candidate_digest=? WHERE preview_id='p-1'").run(
        exp2,
        cand18({ callId: 'c-1', actor: 'writer', grantId: 'g-1', requestKey: 'k-1', requestDigest: dDel, previewId: 'p-1', expires: exp2, outputDigest: out1, proposedBody: PROPOSED }),
      )
    }],
    ['approval-non-null-selection-range', db => {
      db.prepare("UPDATE agent_approvals SET start=0,end=2 WHERE preview_id='p-2'").run()
    }],
    ['sentinel-expires-leaked-into-continue-call', db => {
      db.prepare("UPDATE agent_calls SET expires=9007199254740991 WHERE call_id='c-1'").run()
    }],
    // Call-state linkage
    ['ready-call-paired-with-denied-current-approval', db => {
      db.prepare("UPDATE agent_approvals SET decision='denied',decided=? WHERE preview_id='p-2'").run(T0 + 50)
    }],
    ['ready-call-paired-with-denied-earlier-approval', db => {
      db.prepare("UPDATE agent_approvals SET decision='denied',decided=? WHERE preview_id='p-1'").run(T0 + 50)
    }],
    ['ready-issued-delegated-missing-current-approval', db => {
      db.prepare("DELETE FROM agent_approvals WHERE preview_id='p-2'").run()
    }],
    ['cancelled-delegated-denied-on-earlier-preview', db => {
      db.prepare("UPDATE agent_calls SET state='cancelled',proposal=NULL WHERE call_id='c-1'").run()
      db.prepare("UPDATE agent_approvals SET decision='denied',decided=? WHERE preview_id='p-1'").run(T0 + 50)
    }],
    ['cancelled-delegated-issued-missing-all-approvals', db => {
      db.prepare("DELETE FROM agent_approvals WHERE call_id='c-1'").run()
      db.prepare("UPDATE agent_calls SET state='cancelled',proposal=NULL WHERE call_id='c-1'").run()
    }],
    ['unissued-ready-carries-expires', db => {
      db.prepare("DELETE FROM agent_approvals WHERE call_id='c-1'").run()
      db.prepare("UPDATE agent_calls SET preview_id=NULL,expires=? WHERE call_id='c-1'").run(exp2)
    }],
  ]

  for (const [label, corrupt] of faults) {
    withIsolatedDb(seedReadyDelegated, db => {
      corrupt(db)
      assert.throws(() => auditDatabase(db), label + ' must be rejected')
    })
  }

  // Owner-specific undelivered faults (fake scope hash, owner approval, orphan expires=-1, unchanged body)
  const ownerFaults: readonly [string, (db: DatabaseSync) => void][] = [
    ['owner-2seg-fake-scope-hash', db => {
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c-bad-scope', 'a', 'a', 'k-bad-scope', 'continue', null, contReqDigest('x'), sha('{}'),
        TOK_A + ':' + '0'.repeat(64), 0, AGENT1, 1, T0 + 20, contCtxDigest('x'), out1, null, null, 'ready', 'p-x', exp1, prop1,
      )
    }],
    ['owner-2seg-unchanged-body', db => {
      const same = JSON.stringify({ body: BODY_V1 })
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c-same', 'a', 'a', 'k-same', 'continue', null, contReqDigest('x'), sha('{}'),
        ownerScope(), 0, AGENT1, 1, T0 + 20, contCtxDigest('x'), sha(same), null, null, 'ready', 'p-x', exp1, same,
      )
    }],
    ['owner-orphan-superseded-expires-neg1', db => {
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c-sup-orphan', 'a', 'a', 'k-sup-orphan', 'continue', null, contReqDigest('x'), sha('{}'),
        ownerScope(), 0, AGENT1, 1, T0 + 20, contCtxDigest('x'), out1, null, null, 'cancelled', 'p-x', -1, null,
      )
    }],
    ['owner-has-agent-approval', db => {
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c-own-ap', 'a', 'a', 'k-own-ap', 'continue', null, contReqDigest('x'), sha('{}'),
        ownerScope(), 0, AGENT1, 1, T0 + 20, contCtxDigest('x'), out1, null, null, 'ready', 'p-own-ap', exp1, prop1,
      )
      db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        'p-own-ap', 'c-own-ap', 'v1', 'v2', 'x', null, null, exp1, 'a'.repeat(64), 'pending', null,
      )
    }],
    ['owner-epoch-exceeds-task-epoch', db => {
      db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c-own-ep', 'a', 'a', 'k-own-ep', 'continue', null, contReqDigest('x'), sha('{}'),
        ownerScope(), 1, AGENT1, 1, T0 + 20, contCtxDigest('x'), out1, null, null, 'ready', 'p-own-ep', exp1, prop1,
      )
    }],
  ]
  for (const [label, setup] of ownerFaults) {
    withIsolatedDb(setup, db => {
      assert.throws(() => auditDatabase(db), label + ' must be rejected')
    })
  }
})

test('R4-01 · reconcile & delta unified window checks (1A + 1B-2 strict scope across new and pre-existing windows)', () => {
  const out1 = sha(JSON.stringify({ body: PROPOSED }))
  const prop1 = JSON.stringify({ body: PROPOSED })
  const instr = '窗口续写'
  const dDel = contReqDigest(instr)
  const exp1 = T0 + 300_000, exp2 = T0 + 600_000

  // 1. Valid progression across windows:
  //    base (pre-existing cancelled+denied with earlier re-signed P0)
  //    -> w1: new delegated preview P1 (pending)
  //    -> w2: re-issue P1 -> P2 (expires2 > expires1, preserving P1 pending)
  //    -> w3: pre-existing P2 pending -> approved (0 new calls, 0 new approvals)
  const db = createSchema9MemoryDb()
  try {
    // Seed pre-existing valid cancelled+denied (with earlier re-signed P0) before base
    const dOldDeny = contReqDigest('历史拒批')
    insertDelegatedGrant(db, 'g-old-deny', 'k-old-deny', dOldDeny)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-old-deny', 'a', 'writer', 'k-old-deny', 'continue', 'g-old-deny', dOldDeny,
      sha(JSON.stringify({ grantId: 'g-old-deny' })), TOK_WRITER, 0, AGENT1, 1, T0 + 15,
      contCtxDigest('历史拒批'), out1, null, null, 'cancelled', 'p-old-2', T0 + 500_000, null,
    )
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-old-1', 'c-old-deny', 'v1', 'v2', '历史拒批', null, null, T0 + 200_000,
      cand18({ callId: 'c-old-deny', actor: 'writer', grantId: 'g-old-deny', requestKey: 'k-old-deny', requestDigest: dOldDeny, previewId: 'p-old-1', expires: T0 + 200_000, outputDigest: out1, proposedBody: PROPOSED }),
      'pending', null,
    )
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-old-2', 'c-old-deny', 'v1', 'v2', '历史拒批', null, null, T0 + 500_000,
      cand18({ callId: 'c-old-deny', actor: 'writer', grantId: 'g-old-deny', requestKey: 'k-old-deny', requestDigest: dOldDeny, previewId: 'p-old-2', expires: T0 + 500_000, outputDigest: out1, proposedBody: PROPOSED }),
      'denied', T0 + 30,
    )
    insertDelegatedGrant(db, 'g-win', 'k-win', dDel)
    const base = auditDatabase(db)

    // Zero-change window preserves unchanged pre-existing cancelled+denied + earlier re-signed row
    assert.deepEqual(reconcile(base, base, [], { edits: 0 }), base)
    assert.deepEqual(delta(base, base, 0), base)

    // Window 1: add new delegated preview P1 (pending)
    db.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'c-win', 'a', 'writer', 'k-win', 'continue', 'g-win', dDel,
      sha(JSON.stringify({ grantId: 'g-win' })), TOK_WRITER, 0, AGENT1, 1, T0 + 40,
      contCtxDigest(instr), out1, null, null, 'ready', 'p-win-1', exp1, prop1,
    )
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-win-1', 'c-win', 'v1', 'v2', instr, null, null, exp1,
      cand18({ callId: 'c-win', actor: 'writer', grantId: 'g-win', requestKey: 'k-win', requestDigest: dDel, previewId: 'p-win-1', expires: exp1, outputDigest: out1, proposedBody: PROPOSED }),
      'pending', null,
    )
    const w1 = auditDatabase(db)
    assert.deepEqual(reconcile(base, w1, [], { edits: 0, newCalls: 1, newApprovals: 1 }), w1)
    assert.deepEqual(delta(base, w1, 0, 1, 1), w1)
    assert.throws(() => reconcile(base, w1, [], { edits: 0 }), 'undeclared preview must fail')

    // Window 2: re-issue P1 -> P2 (expires2 > expires1)
    db.prepare("UPDATE agent_calls SET preview_id='p-win-2',expires=? WHERE call_id='c-win'").run(exp2)
    db.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
      'p-win-2', 'c-win', 'v1', 'v2', instr, null, null, exp2,
      cand18({ callId: 'c-win', actor: 'writer', grantId: 'g-win', requestKey: 'k-win', requestDigest: dDel, previewId: 'p-win-2', expires: exp2, outputDigest: out1, proposedBody: PROPOSED }),
      'pending', null,
    )
    const w2 = auditDatabase(db)
    assert.deepEqual(reconcile(w1, w2, [], { edits: 0, newCalls: 0, newApprovals: 1 }), w2)
    assert.deepEqual(delta(w1, w2, 0, 0, 1), w2)

    // Window 3: approve pre-existing P2 (pending -> approved, 0 new calls, 0 new approvals)
    db.prepare("UPDATE agent_approvals SET decision='approved',decided=? WHERE preview_id='p-win-2'").run(T0 + 90)
    const w3 = auditDatabase(db)
    assert.deepEqual(reconcile(w2, w3, [], { edits: 0, newCalls: 0, newApprovals: 0 }), w3)
    assert.deepEqual(delta(w2, w3, 0, 0, 0), w3)
    assert.throws(() => delta(w2, w3, 0), 'undeclared pre-existing approval transition must fail')

    // Window 4 (1B-2 strict): cross-window pending->denied + ready->cancelled MUST be rejected even with explicit zero counts!
    const dbDeny = createSchema9MemoryDb()
    try {
      insertDelegatedGrant(dbDeny, 'g-win', 'k-win', dDel)
      dbDeny.prepare('INSERT INTO agent_calls VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        'c-win', 'a', 'writer', 'k-win', 'continue', 'g-win', dDel,
        sha(JSON.stringify({ grantId: 'g-win' })), TOK_WRITER, 0, AGENT1, 1, T0 + 40,
        contCtxDigest(instr), out1, null, null, 'ready', 'p-win-1', exp1, prop1,
      )
      dbDeny.prepare('INSERT INTO agent_approvals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        'p-win-1', 'c-win', 'v1', 'v2', instr, null, null, exp1,
        cand18({ callId: 'c-win', actor: 'writer', grantId: 'g-win', requestKey: 'k-win', requestDigest: dDel, previewId: 'p-win-1', expires: exp1, outputDigest: out1, proposedBody: PROPOSED }),
        'pending', null,
      )
      const beforeDeny = auditDatabase(dbDeny)
      dbDeny.prepare("UPDATE agent_approvals SET decision='denied',decided=? WHERE preview_id='p-win-1'").run(T0 + 80)
      dbDeny.prepare("UPDATE agent_calls SET state='cancelled',proposal=NULL WHERE call_id='c-win'").run()
      const afterDeny = auditDatabase(dbDeny) // Single-DB MUST accept valid cancelled+denied!
      assert.equal(afterDeny.integrity, 'ok')
      // Cross-window reconcile & delta MUST reject undeclared refusal even with explicit zero counts (1B-2)
      assert.throws(() => reconcile(beforeDeny, afterDeny, [], { edits: 0, newCalls: 0, newApprovals: 0 }))
      assert.throws(() => delta(beforeDeny, afterDeny, 0, 0, 0))
    } finally { dbDeny.close() }

    // Window 5: pure in-memory snapshot tampering (covers all 5 original bypasses + pre-existing unchanged corruption)
    const clone = <T>(x: T): T => structuredClone(x)

    // 5a. New denied approval paired with ready call
    {
      const bad = clone(w1)
      bad.approvals.at(-1)!.decision = 'denied'
      bad.approvals.at(-1)!.decided = T0 + 50
      assert.throws(() => reconcile(base, bad, [], { edits: 0, newCalls: 1, newApprovals: 1 }))
      assert.throws(() => delta(base, bad, 0, 1, 1))
    }
    // 5b. New approved approval with decided=null
    {
      const bad = clone(w1)
      bad.approvals.at(-1)!.decision = 'approved'
      bad.approvals.at(-1)!.decided = null
      assert.throws(() => reconcile(base, bad, [], { edits: 0, newCalls: 1, newApprovals: 1 }))
    }
    // 5c. Pre-existing pending -> denied while call stays ready
    {
      const bad = clone(w1)
      bad.approvals.at(-1)!.decision = 'denied'
      bad.approvals.at(-1)!.decided = T0 + 60
      assert.throws(() => reconcile(w1, bad, [], { edits: 0, newCalls: 0, newApprovals: 0 }))
    }
    // 5d. Pre-existing ready call same preview but full mutated (in-place proposal tamper)
    {
      const bad = clone(w1)
      bad.calls.at(-1)!.full = sha('mutated-proposal')
      assert.throws(() => reconcile(w1, bad, [], { edits: 0, newCalls: 0, newApprovals: 0 }))
      assert.throws(() => delta(w1, bad, 0, 0, 0))
    }
    // 5e. Pre-existing ready call re-issued P1 -> P2 with expires not advancing (expires2 <= expires1)
    {
      const bad = clone(w2)
      bad.calls.at(-1)!.expires = exp1
      assert.throws(() => reconcile(w1, bad, [], { edits: 0, newCalls: 0, newApprovals: 1 }))
      assert.throws(() => delta(w1, bad, 0, 0, 1))
    }
    // 5f. Unchanged pre-existing corrupted snapshot (ready + denied in BOTH before and after)
    {
      const badBoth = clone(w1)
      badBoth.approvals.at(-1)!.decision = 'denied'
      badBoth.approvals.at(-1)!.decided = T0 + 60
      assert.throws(() => reconcile(badBoth, clone(badBoth), [], { edits: 0 }))
    }
    // 5g. Earlier re-signed P1 flipped pending -> approved while active call is on P2
    {
      const bad = clone(w2)
      const p1 = bad.approvals[bad.approvals.length - 2]!
      p1.decision = 'approved'
      p1.decided = T0 + 95
      assert.throws(() => reconcile(w2, bad, [], { edits: 0, newCalls: 0, newApprovals: 0 }))
    }
    // 5h. Approved decision regresses back to pending
    {
      assert.throws(() => reconcile(w3, w2, [], { edits: 0, newCalls: 0, newApprovals: 0 }))
    }

    // Window 6: re-issue P1 -> P2 + approve P2 + deliver V3 across a single window with client journal,
    // plus single-DB rejection if earlier re-signed P1 on the completed call is tampered!
    {
      db.prepare("INSERT INTO messages VALUES ('m3','t1','t1','a','writer',?,'continue',?,NULL)").run(T0 + 100, instr)
      db.prepare("INSERT INTO messages VALUES ('m3r','t1','t1','a','writer',?,'reply','已按要求续写，另存为 V3。',NULL)").run(T0 + 100)
      db.prepare("INSERT INTO versions VALUES ('v3','t1',3,'m3','v1',?)").run(PROPOSED)
      db.prepare("INSERT INTO files VALUES ('v3','f3','稿.txt','n3','备注1')").run()
      db.prepare("INSERT INTO progress(owner,task,updated,version) VALUES ('a','t1',?,'v3')").run(T0 + 100)
      db.prepare("INSERT INTO receipts VALUES ('rc3','writer','k-win','g-win','t1','continue','m3','v3',?)").run(dDel)
      db.prepare("INSERT INTO draft_actions VALUES ('rc3','t1','v3','m3r',NULL,'v2')").run()
      db.prepare("UPDATE agent_calls SET state='completed',proposal=NULL,receipt='rc3' WHERE call_id='c-win'").run()
      const wDelivered = auditDatabase(db)
      const journalRow = {
        version: 1, ok: true, status: 'completed', receiptId: 'rc3', messageId: 'm3', replyId: 'm3r',
        taskId: 't1', versionId: 'v3', baseVersionId: 'v1', expectedLatestVersionId: 'v2',
        sourceRevision: 1, resultRevision: 3, author: 'writer', actor: 'writer',
        requestKey: 'k-win', instruction: instr, keyHash: sha('k-win'), inputHash: dDel,
        previewIdHash: sha('p-win-2'), grantIdHash: sha('g-win'), bodyHash: sha(PROPOSED),
      }
      // Across w1 (P1 pending) -> wDelivered (re-issued P2, approved, delivered): 0 new calls, 1 new approval, 1 edit
      assert.deepEqual(reconcile(w1, wDelivered, [journalRow]), wDelivered)
      assert.deepEqual(delta(w1, wDelivered, 1, 0, 1), wDelivered)
      // Across w3 (P2 already approved) -> wDelivered: 0 new calls, 0 new approvals, 1 edit
      assert.deepEqual(reconcile(w3, wDelivered, [journalRow]), wDelivered)
      assert.deepEqual(delta(w3, wDelivered, 1, 0, 0), wDelivered)
      // Tampering earlier re-signed P1 on a completed call MUST fail single-DB audit!
      db.prepare("UPDATE agent_approvals SET candidate_digest=? WHERE preview_id='p-win-1'").run('b'.repeat(64))
      assert.throws(() => auditDatabase(db), 'tampered earlier re-signed candidate_digest on completed call must fail')
      db.prepare("UPDATE agent_approvals SET candidate_digest=?,decision='denied',decided=? WHERE preview_id='p-win-1'").run(
        cand18({ callId: 'c-win', actor: 'writer', grantId: 'g-win', requestKey: 'k-win', requestDigest: dDel, previewId: 'p-win-1', expires: exp1, outputDigest: out1, proposedBody: PROPOSED }),
        T0 + 50,
      )
      assert.throws(() => auditDatabase(db), 'denied earlier re-signed approval on completed call must fail')
    }
  } finally { db.close() }
})
