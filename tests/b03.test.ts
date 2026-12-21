import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import type { DatabaseSync } from 'node:sqlite'
import { failure, type ResponseFor } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'
import { revise } from '../src/revision.ts'
import { digest, openSite } from '../src/site.ts'
import { audit } from './b03-audit.ts'
import { fixture } from './fixture.ts'
import { channels, connect, credential, success } from './driver.ts'
import { casual, content, expected, phrase, prefix, replacement, sample, simulated } from './b03-fixture.ts'

const denied = failure('forbidden')
const query = (edit: ReturnType<typeof sample>, grantId?: string) =>
  ({ taskId: edit.taskId, requestKey: edit.requestKey, grantId })
function done(result: ResponseFor<'task.revise'>) {
  success(result)
  assert.equal(result.status, 'completed')
  if (result.status !== 'completed') throw Error('no receipt')
  return result
}
function ledger(db: DatabaseSync, id: string, versions = 5, jobs = 0) {
  const actual = ['versions', 'messages', 'receipts', 'revision_jobs'].map(table =>
    db.prepare('SELECT count(*) n FROM ' + table + ' WHERE task=?').get(id)!.n)
  assert.deepEqual(actual, [versions, 4 + 2 * (versions - 5), versions - 5, jobs])
  console.log('versions/messages/receipts/jobs', actual.join('/'))
}
function originals(db: DatabaseSync, id: string) {
  const rows = db.prepare(`SELECT v.id,v.base,v.message,m.author,v.number,v.body,f.file_id,f.filename,f.note_id,f.note
    FROM versions v JOIN messages m ON m.id=v.message JOIN files f ON f.version=v.id
    WHERE v.task=? AND v.number<=5 ORDER BY v.number`).all(id)
  assert.equal(rows.length, 5)
  return rows.map(({ body, note, ...row }) => ({ ...row, bodyHash: digest(String(body)), noteHash: digest(String(note)) }))
}

for (const channel of channels) test('R01/R06/R07 · delegated first ' + channel + ' and the other two gateways', async t => {
  const site = await fixture(t)
  const edit = sample(site.db)
  const before = originals(site.db, edit.taskId)
  const a = await connect(t, site, 'a', 'http')
  const read = await a('task.read', { taskId: edit.taskId })
  success(read)
  assert.equal(read.history[2]!.body, content)
  assert.equal(read.files[2]!.fileId, edit.fileId)
  assert.equal(read.files[2]!.filename, edit.filename)
  const permission = await a('grant.issue', { ...edit, helper: 'writer', permission: 'revise', expiresAt: Date.now() + 600000 })
  success(permission)
  const exact = { ...edit, grantId: permission.grantId }
  const writer = await connect(t, site, 'writer', channel)
  const first = done(await writer('task.revise', exact))
  console.log('first', channel, first)
  assert.equal(first.replayed, false)
  assert.equal(first.sourceRevision, 3)
  assert.equal(first.resultRevision, 6)
  assert.equal(first.baseVersionId, edit.baseVersionId)
  assert.equal(first.expectedLatestVersionId, edit.expectedLatestVersionId)
  assert.equal(first.requestKey, edit.requestKey)
  assert.equal(first.taskId, edit.taskId)
  assert.equal(JSON.stringify(first).includes(phrase), false)
  assert.equal(JSON.stringify(first).includes('keep'), false)
  assert.deepEqual(await writer('task.read', { taskId: edit.taskId }), denied)
  for (const other of channels.filter(c => c !== channel)) {
    const replay = await connect(t, site, 'writer', other)
    const retry = await replay('task.revise', exact)
    console.log('retry', other, retry)
    assert.deepEqual(retry, { ...first, replayed: true })
    assert.deepEqual(await replay('revision.status', query(edit, permission.grantId)), retry)
  }
  const after = await a('task.read', { taskId: edit.taskId })
  success(after)
  assert.deepEqual(after.history.slice(0, 5), read.history)
  assert.deepEqual(after.files.slice(0, 5), read.files)
  assert.deepEqual(originals(site.db, edit.taskId), before)
  console.log('unchanged', before)
  const v6 = after.history[5]!
  assert.ok('selection' in v6)
  assert.equal(v6.body, expected(replacement))
  assert.equal(v6.baseVersionId, edit.baseVersionId)
  assert.equal(v6.receiptId, first.receiptId)
  assert.equal(v6.sourceId, first.messageId)
  assert.equal(v6.versionId, first.versionId)
  assert.equal(v6.author, 'writer')
  assert.deepEqual(v6.selection, { start: prefix.length, end: prefix.length + phrase.length, excerpt: phrase,
    expectedLatestVersionId: edit.expectedLatestVersionId, replyId: first.replyId, engine: 'direct' })
  assert.equal(after.files[5]!.note, 'keep 3')
  assert.deepEqual(after.discussion.slice(-2).map(m => m.messageId), [first.messageId, first.replyId])
  ledger(site.db, edit.taskId, 6)
  const journal = join(site.dir, 'success.jsonl')
  writeFileSync(journal, JSON.stringify({ ...first, bodyHash: digest(expected(replacement)) }))
  assert.equal(audit(site.db, journal).checked, 1)
})

test('R02–05 · UTF-16, wrong file, ambiguous duplicate, questions, cross-line, non-sample', async t => {
  let calls = 0
  const site = await fixture(t, { model: { async generate() { calls++; return simulated } } })
  const edit = sample(site.db), other = sample(site.db, 'a', 1)
  const owner = await connect(t, site, 'a', 'http')
  const bad = [
    { end: edit.start }, { start: -1 }, { end: content.length + 1 }, { start: 0, end: 1, excerpt: content.slice(0, 1) },
    { start: 1, end: 2, excerpt: content.slice(1, 2) }, { start: 1.5 }, { excerpt: '错句' },
    { start: undefined, end: undefined }, { fileId: other.fileId }, { filename: '附注.txt' },
    { baseVersionId: randomUUID() }, { baseVersionId: other.baseVersionId }, { taskId: other.taskId },
  ]
  for (const change of bad) {
    assert.deepEqual(await owner('task.revise', { ...edit, instruction: casual, ...change }), failure('reselect'))
  }
  for (const instruction of ['这句多少字？', '请核实原意']) {
    const answer = await owner('task.revise', { ...edit, instruction })
    success(answer)
    assert.equal(answer.status, 'readonly')
  }
  assert.deepEqual(await owner('task.revise', { ...edit, instruction: '也许改一下' }), failure('clarify'))
  assert.equal(calls, 0)
  ledger(site.db, edit.taskId)
  ledger(site.db, other.taskId)
  done(await owner('task.revise', edit))
  ledger(site.db, edit.taskId, 6)
  const start = 3, end = prefix.length + 4
  done(await owner('task.revise', { ...other, start, end, excerpt: content.slice(start, end), instruction: '改为「跨行\n保留」' }))
  const read = await owner('task.read', { taskId: other.taskId })
  success(read)
  assert.equal(read.history[5]!.body, content.slice(0, start) + '跨行\n保留' + content.slice(end))
  const fresh = await owner('task.submit', { text: '周五 / 周五', action: 'organize', requestKey: randomUUID() })
  success(fresh)
  const draft = await owner('task.read', { taskId: fresh.taskId })
  success(draft)
  const file = draft.files[0]!
  const offset = draft.history[0].body.lastIndexOf('周五')
  done(await owner('task.revise', { taskId: fresh.taskId, fileId: file.fileId, filename: file.filename,
    baseVersionId: fresh.versionId, expectedLatestVersionId: fresh.versionId, requestKey: randomUUID(),
    start: offset, end: offset + 2, excerpt: '周五', instruction: '改为周六' }))
  const check = await owner('task.read', { taskId: fresh.taskId })
  success(check)
  assert.equal(check.history[1]!.body, '1. 周五 / 周六')
  console.log('13 invalid, 2 read only, 0 models, cross-line and Friday OK')
})

test('R08–10/R21 · intent binding, builtin, later V7, stale and historical replay', async t => {
  const site = await fixture(t)
  const a = await connect(t, site, 'a', 'http')
  const edit = { ...sample(site.db), instruction: casual }
  const first = done(await a('task.revise', edit))
  for (const change of [{ instruction: '改为新句' }, { baseVersionId: randomUUID() },
    { start: content.indexOf(phrase), end: content.indexOf(phrase) + phrase.length }, { fileId: randomUUID() },
    { expectedLatestVersionId: first.versionId }]) {
    assert.deepEqual(await a('task.revise', { ...edit, ...change }), failure('conflict'))
  }
  assert.deepEqual(await a('task.revise', { ...edit, requestKey: randomUUID() }), failure('stale'))
  ledger(site.db, edit.taskId, 6, 1)
  const read = await a('task.read', { taskId: edit.taskId })
  success(read)
  assert.equal(read.history[5]!.body, expected('BotCamp 能帮你找个技能互补的搭档。'))
  const next = done(await a('task.revise', { ...edit, expectedLatestVersionId: first.versionId,
    instruction: '改为下一版', requestKey: randomUUID() }))
  assert.equal(next.resultRevision, 7)
  const cli = await connect(t, site, 'a', 'cli')
  assert.deepEqual(await cli('task.revise', edit), { ...first, replayed: true })
  ledger(site.db, edit.taskId, 7, 1)
  const alt = sample(site.db, 'a', 1, '明天请于上午进行确认。')
  done(await a('task.revise', { ...alt, start: 0, end: 11, excerpt: '明天请于上午进行确认。', instruction: casual }))
  const check = await a('task.read', { taskId: alt.taskId })
  success(check)
  assert.equal(check.history[5]!.body, '明天请在上午确认一下。')
  console.log('builtin: one job, preserved subject + action + complementary skills; replay at V7', first.receiptId)
})

async function delegated(t: TestContext, permission: 'request' | 'revise' = 'revise', pause = false) {
  const entered = Promise.withResolvers<void>(), resume = Promise.withResolvers<void>()
  const calls: unknown[] = []
  const site = await fixture(t, { model: { async generate(_, fragment) {
    calls.push(fragment)
    entered.resolve()
    if (pause) await resume.promise
    return simulated
  } } })
  const edit = { ...sample(site.db), instruction: casual }
  const a = await connect(t, site, 'a', 'http')
  const writer = await connect(t, site, 'writer', 'http')
  const grant = await a('grant.issue', { ...edit, helper: 'writer', permission, expiresAt: Date.now() + 600000 })
  success(grant)
  const exact = { ...edit, grantId: grant.grantId }
  return { site, edit, exact, a, writer, calls, entered, resume }
}

test('R13/R14/R15/R17/R22 · isolation, one-shot approval, fragment only, revoke after success', async t => {
  const { site, edit, exact, a, writer, calls } = await delegated(t, 'request')
  const expiresAt = Date.now() + 600000
  const read = await a('grant.issue', { helper: 'reader', permission: 'read', taskId: edit.taskId, expiresAt })
  success(read)
  const unauth = await fetch(site.url + '/api/v1/task.revise', { method: 'POST', body: JSON.stringify(exact) })
  assert.equal(unauth.status, 401)
  const b = await connect(t, site, 'b', 'cli')
  const reader = await connect(t, site, 'reader', 'mcp')
  const mcp = await connect(t, site, 'writer', 'mcp')
  for (const other of [b, reader]) {
    for (const request of [edit, exact, { ...edit, grantId: read.grantId }]) {
      assert.deepEqual(await other('task.revise', request), denied)
      assert.deepEqual(await other('revision.status', query(edit, 'grantId' in request ? String(request.grantId) : undefined)), denied)
    }
  }
  assert.deepEqual(await writer('task.revise', edit), denied)
  const pending = { version: 1, ok: true, status: 'pending', grantId: exact.grantId, scope: 'revise' }
  assert.deepEqual(await mcp('task.revise', exact), pending)
  assert.deepEqual(await mcp('revision.status', query(edit, exact.grantId)), pending)
  for (const other of [b, mcp, reader]) {
    assert.deepEqual(await other('grant.decide', { grantId: exact.grantId, approve: true }), denied)
  }
  success(await a('grant.decide', { grantId: exact.grantId, approve: false }))
  assert.deepEqual(await writer('task.revise', exact), denied)
  assert.equal(calls.length, 0)
  ledger(site.db, edit.taskId)
  const another = await a('grant.issue', { ...edit, helper: 'writer', permission: 'request', expiresAt })
  success(another)
  const approved = { ...edit, grantId: another.grantId }
  assert.deepEqual(await writer('task.revise', approved), { ...pending, grantId: another.grantId })
  const cli = await connect(t, site, 'a', 'cli')
  success(await cli('grant.decide', { grantId: another.grantId, approve: true }))
  for (const change of [{ start: 9, end: 9 + phrase.length }, { instruction: '改为别的' }, { fileId: randomUUID() },
    { filename: '其他.txt' }, { baseVersionId: randomUUID() }, { requestKey: randomUUID() }]) {
    assert.deepEqual(await mcp('task.revise', { ...approved, ...change }), denied)
  }
  const receipt = done(await mcp('task.revise', approved))
  assert.deepEqual(await writer('task.revise', approved), { ...receipt, replayed: true })
  assert.deepEqual(calls, [{ excerpt: phrase, instruction: casual }])
  const saved = await a('task.read', { taskId: edit.taskId })
  success(saved)
  assert.equal(saved.history[5]!.body, expected(simulated))
  const projection = await reader('task.read', { taskId: edit.taskId })
  success(projection)
  assert.ok(!JSON.stringify(projection).includes(receipt.receiptId))
  success(await cli('grant.revoke', { grantId: approved.grantId }))
  for (const who of [mcp, writer, reader, b]) {
    assert.deepEqual(await who('task.revise', approved), denied)
    assert.deepEqual(await who('revision.status', query(edit, approved.grantId)), denied)
  }
  ledger(site.db, edit.taskId, 6, 1)
  assert.equal(calls.length, 1)
  assert.equal(audit(site.db).checked, 1)
  console.log('pending → denied; separate approval → MCP completed; HTTP replay; revoke; model calls=1', receipt)
})

for (const mode of ['revoke', 'switch', 'advance']) test('R16 · late answer after ' + mode, { timeout: 10000 }, async t => {
  const { site, exact, a, writer, calls, entered, resume } = await delegated(t, 'revise', true)
  const inFlight = writer('task.revise', exact)
  await entered.promise
  assert.equal(site.db.isTransaction, false)
  if (mode === 'revoke') success(await a('grant.revoke', { grantId: exact.grantId }))
  if (mode === 'switch') success(await a('assistant.switch', { taskId: exact.taskId, helper: 'reader' }))
  if (mode === 'advance') {
    const { grantId, ...edit } = exact
    done(await a('task.revise', { ...edit, instruction: '改为先到的结果' }))
  }
  resume.resolve()
  const outcome = mode === 'advance' ? failure('stale') : denied
  assert.deepEqual(await inFlight, outcome)
  assert.deepEqual(await writer('revision.status', query(exact, exact.grantId)), outcome)
  assert.equal(calls.length, 1)
  assert.equal(site.db.prepare('SELECT replacement FROM revision_jobs').get()!.replacement, null)
  ledger(site.db, exact.taskId, mode === 'advance' ? 6 : 5, 1)
})

test('R17 · revoked browser session cannot replay or look up receipt', async t => {
  const site = await fixture(t)
  const edit = sample(site.db)
  const a = await connect(t, site, 'a', 'http')
  const token = randomBytes(32).toString('hex')
  success(await a('session.open', { sessionDigest: digest(token) }))
  const first = done(await call('task.revise', edit, token, site.url))
  success(await call('session.logout', {}, token, site.url))
  assert.deepEqual(await call('task.revise', edit, token, site.url), failure('unauthenticated'))
  assert.deepEqual(await call('revision.status', query(edit), token, site.url), failure('unauthenticated'))
  assert.deepEqual(await a('revision.status', query(edit)), { ...first, replayed: true })
  ledger(site.db, edit.taskId, 6)
})

test('R20 · unknown until lookup by original call id, then save and replay once', async t => {
  const calls: string[] = [], checks: string[] = []
  let known = false
  const site = await fixture(t, { model: {
    async generate(id) { calls.push(id); throw Error('lost') },
    async lookup(id) { checks.push(id); return known ? simulated : undefined },
  } })
  const edit = { ...sample(site.db), instruction: casual }
  const a = await connect(t, site, 'a', 'http')
  const cli = await connect(t, site, 'a', 'cli')
  const mcp = await connect(t, site, 'a', 'mcp')
  const pending = await a('task.revise', edit)
  assert.deepEqual(pending, { version: 1, ok: true, status: 'unknown', callId: calls[0] })
  assert.deepEqual(await cli('task.revise', edit), pending)
  assert.deepEqual(await mcp('revision.status', query(edit)), pending)
  ledger(site.db, edit.taskId, 5, 1)
  known = true
  const doneOnce = done(await mcp('task.revise', edit))
  assert.deepEqual(await a('task.revise', edit), { ...doneOnce, replayed: true })
  assert.deepEqual(checks, [calls[0], calls[0]])
  assert.equal(calls.length, 1)
  ledger(site.db, edit.taskId, 6, 1)
  console.log('unknown, calls', calls, 'checks', checks, 'replay', doneOnce.receiptId)
})

test('R20 · simultaneous lookup after acceptance converges on the same receipt', { timeout: 10000 }, async t => {
  const both = Promise.withResolvers<void>()
  let calls = 0, checks = 0
  const site = await fixture(t, { model: {
    async generate() { calls++; throw Error('unknown') },
    async lookup() {
      if (++checks === 2) both.resolve()
      await both.promise
      return simulated
    },
  } })
  const edit = { ...sample(site.db), instruction: casual }
  const a = await connect(t, site, 'a', 'http')
  const first = await a('task.revise', edit)
  assert.ok(first.ok && first.status === 'unknown')
  const records = await Promise.all([a('task.revise', edit), a('task.revise', edit)])
  const receipts = records.map(done)
  assert.equal(new Set(receipts.map(row => row.receiptId)).size, 1)
  assert.deepEqual(receipts.map(row => row.replayed).sort(), [false, true])
  assert.equal(calls, 1)
  ledger(site.db, edit.taskId, 6, 1)
})

test('R18/R22 · model answer cached across a final receipt failure, no re-generation', async t => {
  let calls = 0
  const site = await fixture(t, { model: { async generate() { calls++; return simulated } } })
  const edit = { ...sample(site.db), instruction: casual }
  const a = await connect(t, site, 'a', 'http')
  const mcp = await connect(t, site, 'a', 'mcp')
  site.db.exec("CREATE TEMP TRIGGER fail BEFORE INSERT ON receipts BEGIN SELECT RAISE(ABORT,'fault'); END")
  assert.deepEqual(await a('task.revise', edit), failure('unavailable'))
  ledger(site.db, edit.taskId, 5, 1)
  assert.equal(site.db.prepare('SELECT state FROM revision_jobs').get()!.state, 'ready')
  site.db.exec('DROP TRIGGER fail')
  const saved = done(await mcp('task.revise', edit))
  assert.deepEqual(await a('task.revise', edit), { ...saved, replayed: true })
  assert.equal(calls, 1)
  ledger(site.db, edit.taskId, 6, 1)
})

test('R13/R15 · expired or revoked selection grant and wrong-site token reveal no receipt', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const { site, exact, writer, calls } = await delegated(t)
  t.mock.timers.tick(600001)
  assert.deepEqual(await writer('task.revise', exact), denied)
  assert.deepEqual(await writer('revision.status', query(exact, exact.grantId)), denied)
  const other = await fixture(t)
  const wrong = await fetch(site.url + '/api/v1/revision.status', { method: 'POST', headers: {
    Authorization: 'Bearer ' + credential(other, 'a'), 'Content-Type': 'application/json',
  }, body: JSON.stringify(query(exact)) })
  assert.equal(wrong.status, 401)
  assert.equal(calls.length, 0)
  ledger(site.db, exact.taskId)
})

for (const cut of ['none', 'revoke', 'stale']) test('R20 · cold lookup after ' + cut, async t => {
  const site = await fixture(t)
  const a = await connect(t, site, 'a', 'http')
  const edit = { ...sample(site.db), instruction: casual }
  const grant = await a('grant.issue', { ...edit, permission: 'revise', helper: 'writer', expiresAt: Date.now() + 600000 })
  success(grant)
  const exact = { ...edit, grantId: grant.grantId }
  const key = credential(site, 'writer')
  const calls: string[] = [], checks: string[] = []
  const model = {
    async generate(id: string) { calls.push(id); throw Error('unknown') },
    async lookup(id: string) { checks.push(id); return simulated },
  }
  const first = openSite(site.dir)
  try {
    const status = await revise(first.db, key, exact, { model })
    assert.ok(status.ok && status.status === 'unknown')
  } finally { first.db.close() }
  if (cut === 'revoke') success(await a('grant.revoke', { grantId: grant.grantId }))
  if (cut === 'stale') done(await a('task.revise', { ...edit, instruction: '改为新内容' }))
  const recovered = openSite(site.dir)
  try {
    const result = await revise(recovered.db, key, exact, { model })
    if (cut === 'none') {
      done(result)
      assert.deepEqual(checks, calls)
    } else {
      assert.deepEqual(result, cut === 'revoke' ? denied : failure('stale'))
      assert.deepEqual(checks, [])
    }
    assert.equal(calls.length, 1)
    ledger(recovered.db, edit.taskId, cut === 'revoke' ? 5 : 6, 1)
  } finally { recovered.db.close() }
})
