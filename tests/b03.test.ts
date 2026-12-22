import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import type { DatabaseSync } from 'node:sqlite'
import { confirm, preview } from './confirm.ts'
import { failure, type ResponseFor } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'
import { digest } from '../src/site.ts'
import { approveRewrite, authorize, literal, testAgent } from './b03-agent.ts'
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
  const edit = literal(sample(site.db))
  const before = originals(site.db, edit.taskId)
  const a = await connect(t, site, 'a', 'http')
  const read = await a('task.read', { taskId: edit.taskId })
  success(read)
  assert.equal(read.history[2]!.body, content)
  assert.equal(read.files[2]!.fileId, edit.fileId)
  assert.equal(read.files[2]!.filename, edit.filename)
  const permission = await a('grant.issue', { ...edit, helper: 'writer', permission: 'revise', expiresAt: Date.now() + 600000 })
  success(permission)
  const exact = preview({ ...edit, grantId: permission.grantId }, 'replace')
  const grantIdHash = digest(permission.grantId)
  const writer = await connect(t, site, 'writer', channel)
  const shown = await writer('task.revise', exact)
  const confirmed = confirm(exact, shown, undefined)
  assert.ok(!JSON.stringify(shown).includes(phrase) && !JSON.stringify(shown).includes(replacement))
  ledger(site.db, edit.taskId)
  const first = done(await writer('task.revise', confirmed))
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
    const retry = await replay('task.revise', confirmed)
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
  const row={ ...first, bodyHash: digest(expected(replacement)),grantIdHash }
  writeFileSync(journal, JSON.stringify(row))
  assert.equal(audit(site.db, journal).checked, 1)
  assert.equal(audit(site.db, journal).verifiedClientGrants, 1)
  const cli=()=>spawnSync(process.execPath,['tests/b03-audit.ts',join(site.dir,'site.sqlite'),journal],{encoding:'utf8'})
  assert.equal(cli().status,0)
  for (const bad of [undefined,null,digest('other')]) {
    writeFileSync(journal, JSON.stringify({...row,grantIdHash:bad}))
    const issue=bad===undefined?'insufficient_evidence':'audit_conflict'
    assert.throws(()=>audit(site.db,journal),new RegExp(issue))
    const result=cli()
    assert.equal(result.status,1)
    assert.equal(result.stderr.trim(),issue)
  }
  assert.equal(audit(site.db).verifiedClientGrants,0)
})

test('R02–05 · UTF-16, wrong file, ambiguous duplicate, questions, cross-line, non-sample', async t => {
  const calls: object[] = []
  const responses = [{ answer: '合成答复甲' }, { answer: '合成答复乙' }, { clarify: true }]
  const site = await fixture(t, { agent: testAgent(async context => {
    calls.push(context)
    return responses[calls.length - 1]
  }) })
  const edit = sample(site.db), other = sample(site.db, 'a', 1)
  const owner = await connect(t, site, 'a', 'http')
  await authorize(owner)
  const bad = [
    { end: edit.start }, { start: -1 }, { end: content.length + 1 }, { start: 0, end: 1, excerpt: content.slice(0, 1) },
    { start: 1, end: 2, excerpt: content.slice(1, 2) }, { start: 1.5 }, { excerpt: '错句' },
    { start: undefined, end: undefined }, { fileId: other.fileId }, { filename: '附注.txt' },
    { baseVersionId: randomUUID() }, { baseVersionId: other.baseVersionId }, { taskId: other.taskId },
  ]
  for (const change of bad) {
    assert.deepEqual(await owner('task.revise', preview({ ...edit, instruction: casual, ...change }, 'rewrite')), failure('reselect'))
  }
  assert.deepEqual(calls, [])
  const questions = ['这句多少字？', '请核实原意']
  for (const [i, instruction] of questions.entries()) {
    const ask = { ...edit, requestKey: randomUUID(), instruction, phase: 'ask' }
    const answer = await owner('task.revise', ask)
    assert.deepEqual(answer, { ok: true, version: 1, status: 'readonly', ...responses[i] })
    assert.deepEqual(await owner('task.revise', ask), answer)
  }
  const uncertain = preview({ ...edit, requestKey: randomUUID(), instruction: '也许改一下' }, 'rewrite')
  assert.deepEqual(await owner('task.revise', uncertain), failure('clarify'))
  assert.deepEqual(calls, [
    ...questions.map(instruction => ({ operation: 'ask', excerpt: phrase, instruction })),
    { operation: 'rewrite', excerpt: phrase, instruction: uncertain.instruction },
  ])
  ledger(site.db, edit.taskId, 5, 1)
  ledger(site.db, other.taskId)
  const exact = preview(literal(edit), 'replace')
  const confirmed = confirm(exact, await owner('task.revise', exact), replacement)
  ledger(site.db, edit.taskId, 5, 1)
  const personal=done(await owner('task.revise', confirmed))
  const journal=join(site.dir,'personal.jsonl')
  const evidence={...personal,bodyHash:digest(expected(replacement))}
  writeFileSync(journal,JSON.stringify(evidence))
  assert.equal(audit(site.db,journal).delegated,0)
  for (const grantIdHash of [null,digest('not-owner')]) {
    writeFileSync(journal,JSON.stringify({...evidence,grantIdHash}))
    assert.throws(()=>audit(site.db,journal),/audit_conflict/)
  }
  ledger(site.db, edit.taskId, 6, 1)
  const start = 3, end = prefix.length + 4
  const across = preview(literal({ ...other, start, end, excerpt: content.slice(start, end) }, '跨行\n保留'), 'replace')
  const acrossConfirmed = confirm(across, await owner('task.revise', across), '跨行\n保留')
  done(await owner('task.revise', acrossConfirmed))
  const read = await owner('task.read', { taskId: other.taskId })
  success(read)
  assert.equal(read.history[5]!.body, content.slice(0, start) + '跨行\n保留' + content.slice(end))
  const fresh = await owner('task.submit', { text: '周五 / 周五', action: 'save', title: '会议', requestKey: randomUUID() })
  success(fresh)
  const draft = await owner('task.read', { taskId: fresh.taskId })
  success(draft)
  const file = draft.files[0]!
  const offset = draft.history[0].body.lastIndexOf('周五')
  const friday = preview({ taskId: fresh.taskId, fileId: file.fileId, filename: file.filename,
    baseVersionId: fresh.versionId, expectedLatestVersionId: fresh.versionId, requestKey: randomUUID(),
    start: offset, end: offset + 2, excerpt: '周五', literal: true, instruction: '周六' }, 'replace')
  const saturday = confirm(friday, await owner('task.revise', friday), '周六')
  done(await owner('task.revise', saturday))
  const check = await owner('task.read', { taskId: fresh.taskId })
  success(check)
  assert.equal(check.history[1]!.body, '周五 / 周六')
  assert.equal(calls.length, 3)
})

test('R08–10/R21 · opt-in rewrite, later V7, stale and historical replay', async t => {
  const calls: object[] = []
  const alternateText = '明天上午请确认一下。'
  const answers = [simulated, alternateText]
  const site = await fixture(t, { agent: testAgent(async context => {
    calls.push(context)
    return { replacement: answers[calls.length - 1] }
  }) })
  const a = await connect(t, site, 'a', 'http')
  const edit = { ...sample(site.db), instruction: casual }
  const request = preview(edit, 'rewrite')
  assert.deepEqual(await a('task.revise', request), failure('disconnected'))
  ledger(site.db, edit.taskId)
  assert.deepEqual(calls, [])
  await authorize(a)
  const confirmed = confirm(request, await a('task.revise', request), simulated, 'model')
  ledger(site.db, edit.taskId, 5, 1)
  const first = done(await a('task.revise', confirmed))
  for (const change of [{ instruction: '改为新句' }, { baseVersionId: randomUUID() },
    { start: content.indexOf(phrase), end: content.indexOf(phrase) + phrase.length }, { fileId: randomUUID() },
    { expectedLatestVersionId: first.versionId }]) {
    assert.deepEqual(await a('task.revise', { ...confirmed, ...change }), failure('conflict'))
  }
  assert.deepEqual(await a('task.revise', { ...request, requestKey: randomUUID() }), failure('stale'))
  ledger(site.db, edit.taskId, 6, 1)
  const read = await a('task.read', { taskId: edit.taskId })
  success(read)
  assert.equal(read.history[5]!.body, expected(simulated))
  const another = preview(literal({ ...edit, expectedLatestVersionId: first.versionId,
    requestKey: randomUUID() }, '下一版'), 'replace')
  const nextRequest = confirm(another, await a('task.revise', another), '下一版')
  const next = done(await a('task.revise', nextRequest))
  assert.equal(next.resultRevision, 7)
  const cli = await connect(t, site, 'a', 'cli')
  assert.deepEqual(await cli('task.revise', confirmed), { ...first, replayed: true })
  ledger(site.db, edit.taskId, 7, 1)
  const alt = sample(site.db, 'a', 1, '明天请于上午进行确认。')
  const alternate = preview({ ...alt, start: 0, end: 11, excerpt: '明天请于上午进行确认。', instruction: casual }, 'rewrite')
  const informal = confirm(alternate, await a('task.revise', alternate), alternateText, 'model')
  done(await a('task.revise', informal))
  const check = await a('task.read', { taskId: alt.taskId })
  success(check)
  assert.equal(check.history[5]!.body, alternateText)
  assert.deepEqual(calls, [phrase, alternate.excerpt].map(excerpt => ({ operation: 'rewrite', excerpt, instruction: casual })))
  assert.equal(audit(site.db).checked, 3)
})

async function delegated(t: TestContext, permission: 'request' | 'revise' = 'revise', pause = false) {
  const entered = Promise.withResolvers<void>(), resume = Promise.withResolvers<void>()
  const calls: unknown[] = []
  const site = await fixture(t, { agent: testAgent(async fragment => {
    calls.push(fragment)
    entered.resolve()
    if (pause) await resume.promise
    return { replacement: simulated }
  }) })
  const edit = { ...sample(site.db), instruction: casual }
  const a = await connect(t, site, 'a', 'http')
  const writer = await connect(t, site, 'writer', 'http')
  await authorize(a)
  const grant = await a('grant.issue', { ...edit, helper: 'writer', permission, expiresAt: Date.now() + 600000 })
  success(grant)
  const exact = preview({ ...edit, grantId: grant.grantId }, 'rewrite')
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
    for (const request of [preview(edit, 'rewrite'), exact, { ...exact, grantId: read.grantId }]) {
      assert.deepEqual(await other('task.revise', request), denied)
      assert.deepEqual(await other('revision.status', query(edit, 'grantId' in request ? String(request.grantId) : undefined)), denied)
    }
  }
  assert.deepEqual(await writer('task.revise', preview(edit, 'rewrite')), denied)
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
  const approved = preview({ ...edit, grantId: another.grantId }, 'rewrite')
  assert.deepEqual(await writer('task.revise', approved), { ...pending, grantId: another.grantId })
  const cli = await connect(t, site, 'a', 'cli')
  success(await cli('grant.decide', { grantId: another.grantId, approve: true }))
  for (const change of [{ start: 9, end: 9 + phrase.length }, { instruction: '改为别的' }, { fileId: randomUUID() },
    { filename: '其他.txt' }, { baseVersionId: randomUUID() }, { requestKey: randomUUID() }]) {
    assert.deepEqual(await mcp('task.revise', { ...approved, ...change }), denied)
  }
  const shown = await mcp('task.revise', approved)
  const confirmed = confirm(approved, shown, undefined, 'model')
  assert.ok(!JSON.stringify(shown).includes(phrase) && !JSON.stringify(shown).includes(simulated))
  ledger(site.db, edit.taskId, 5, 1)
  await approveRewrite(cli, mcp, confirmed, content, expected(simulated))
  ledger(site.db, edit.taskId, 5, 1)
  const receipt = done(await mcp('task.revise', confirmed))
  assert.deepEqual(await writer('task.revise', confirmed), { ...receipt, replayed: true })
  assert.deepEqual(calls, [{ operation: 'rewrite', excerpt: phrase, instruction: casual }])
  const saved = await a('task.read', { taskId: edit.taskId })
  success(saved)
  assert.equal(saved.history[5]!.body, expected(simulated))
  const projection = await reader('task.read', { taskId: edit.taskId })
  success(projection)
  assert.ok(!JSON.stringify(projection).includes(receipt.receiptId))
  success(await cli('grant.revoke', { grantId: approved.grantId }))
  for (const who of [mcp, writer, reader, b]) {
    assert.deepEqual(await who('task.revise', confirmed), denied)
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
  try {
    await Promise.race([entered.promise, inFlight.then(() => assert.fail('model did not pause'))])
    assert.equal(site.db.isTransaction, false)
    if (mode === 'revoke') success(await a('grant.revoke', { grantId: exact.grantId }))
    if (mode === 'switch') success(await a('assistant.switch', { taskId: exact.taskId, helper: 'reader' }))
    if (mode === 'advance') {
      const { grantId, ...edit } = exact
      const peer = preview(literal(edit, '先到的结果'), 'replace')
      const earlier = confirm(peer, await a('task.revise', peer), '先到的结果')
      done(await a('task.revise', earlier))
    }
  } finally { resume.resolve() }
  const outcome = mode === 'advance' ? failure('stale') : denied
  assert.deepEqual(await inFlight, outcome)
  assert.deepEqual(await writer('revision.status', query(exact, exact.grantId)), outcome)
  assert.equal(calls.length, 1)
  assert.equal(site.db.prepare('SELECT replacement FROM revision_jobs').get()!.replacement, null)
  ledger(site.db, exact.taskId, mode === 'advance' ? 6 : 5, 1)
})

test('R17 · revoked browser session cannot replay or look up receipt', async t => {
  const site = await fixture(t)
  const edit = literal(sample(site.db))
  const a = await connect(t, site, 'a', 'http')
  const token = randomBytes(32).toString('hex')
  success(await a('session.open', { sessionDigest: digest(token) }))
  const request = preview(edit, 'replace')
  const confirmed = confirm(request, await call('task.revise', request, token, site.url), replacement)
  const first = done(await call('task.revise', confirmed, token, site.url))
  success(await call('session.logout', {}, token, site.url))
  assert.deepEqual(await call('task.revise', confirmed, token, site.url), failure('unauthenticated'))
  assert.deepEqual(await call('revision.status', query(edit), token, site.url), failure('unauthenticated'))
  assert.deepEqual(await a('revision.status', query(edit)), { ...first, replayed: true })
  ledger(site.db, edit.taskId, 6)
})

test('R20 · lost print response remains unknown across gateways and preview expiry without a second call', async t => {
  const calls: object[] = []
  const site = await fixture(t, { agent: testAgent(async input => {
    calls.push(input)
    throw Error('lost response')
  }) })
  const edit = { ...sample(site.db), instruction: casual }
  const a = await connect(t, site, 'a', 'http')
  const cli = await connect(t, site, 'a', 'cli')
  const mcp = await connect(t, site, 'a', 'mcp')
  await authorize(a)
  const request = preview(edit, 'rewrite')
  const pending = await a('task.revise', request)
  assert.ok(pending.ok && pending.status === 'unknown')
  const job = site.db.prepare('SELECT call_id AS callId, state FROM agent_calls').all()
  assert.deepEqual(job.map(row => ({ ...row })), [{ callId: pending.callId, state: 'unknown' }])
  assert.deepEqual(await cli('task.revise', request), pending)
  assert.deepEqual(await mcp('revision.status', query(edit)), pending)
  site.db.exec('UPDATE revision_previews SET expires=0')
  const retries = await Promise.all([mcp('task.revise', request), a('task.revise', request)])
  assert.deepEqual(retries, [pending, pending])
  assert.deepEqual(await a('task.revise', { ...request, instruction: '另一请求' }), failure('conflict'))
  assert.deepEqual(calls, [{ operation: 'rewrite', excerpt: phrase, instruction: casual }])
  ledger(site.db, edit.taskId, 5, 1)
})

test('R20 · renewing an expired known result invalidates the old preview and does not regenerate', async t => {
  let calls = 0
  const site = await fixture(t, { agent: testAgent(async () => { calls++; return { replacement: simulated } }) })
  const request = preview({ ...sample(site.db), instruction: casual }, 'rewrite')
  const a = await connect(t, site, 'a', 'http')
  await authorize(a)
  const old = confirm(request, await a('task.revise', request), simulated, 'model')
  site.db.exec('UPDATE revision_previews SET expires=0')
  assert.deepEqual(await a('task.revise', old), failure('clarify'))
  const confirmation = confirm(request, await a('task.revise', request), simulated, 'model')
  assert.notEqual(confirmation.previewId, old.previewId)
  assert.deepEqual(await a('task.revise', old), failure('clarify'))
  ledger(site.db, request.taskId, 5, 1)
  done(await a('task.revise', confirmation))
  assert.equal(calls, 1)
  ledger(site.db, request.taskId, 6, 1)
})

test('R20 · simultaneous recovery of an available result converges on the same receipt', async t => {
  let calls = 0
  const site = await fixture(t, { agent: testAgent(async () => { calls++; return { replacement: simulated } }) })
  const edit = { ...sample(site.db), instruction: casual }
  const a = await connect(t, site, 'a', 'http')
  const mcp = await connect(t, site, 'a', 'mcp')
  await authorize(a)
  const request = preview(edit, 'rewrite')
  const original = confirm(request, await a('task.revise', request), simulated, 'model')
  const records = await Promise.all([a('task.revise', request), mcp('task.revise', request)])
  const confirmations = records.map(row => confirm(request, row, simulated, 'model'))
  assert.deepEqual(confirmations, [original, original])
  ledger(site.db, edit.taskId, 5, 1)
  const receipts = (await Promise.all([a('task.revise', original), mcp('task.revise', original)])).map(done)
  assert.equal(new Set(receipts.map(row => row.receiptId)).size, 1)
  assert.deepEqual(receipts.map(row => row.replayed).sort(), [false, true])
  assert.equal(calls, 1)
  ledger(site.db, edit.taskId, 6, 1)
})

test('R18/R22 · model answer cached across a final receipt failure, no re-generation', async t => {
  let calls = 0
  const site = await fixture(t, { agent: testAgent(async () => { calls++; return { replacement: simulated } }) })
  const edit = { ...sample(site.db), instruction: casual }
  const a = await connect(t, site, 'a', 'http')
  const mcp = await connect(t, site, 'a', 'mcp')
  await authorize(a)
  site.db.exec("CREATE TEMP TRIGGER fail BEFORE INSERT ON receipts BEGIN SELECT RAISE(ABORT,'fault'); END")
  const request = preview(edit, 'rewrite')
  const confirmed = confirm(request, await a('task.revise', request), simulated, 'model')
  assert.deepEqual(await a('task.revise', confirmed), failure('unavailable'))
  ledger(site.db, edit.taskId, 5, 1)
  assert.equal(site.db.prepare('SELECT state FROM revision_jobs').get()!.state, 'ready')
  site.db.exec('DROP TRIGGER fail')
  const saved = done(await mcp('task.revise', confirmed))
  assert.deepEqual(await a('task.revise', confirmed), { ...saved, replayed: true })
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

test('R15/R16 · disabling the selected assistant invalidates a ready offer even after re-enabling', async t => {
  const { site, exact, a, writer, calls } = await delegated(t)
  const shown = await writer('task.revise', exact)
  const decision = confirm(exact, shown, undefined, 'model')
  assert.deepEqual(await writer('agent.configure', { enabled: false }), denied)
  const disabled = await a('agent.configure', { enabled: false })
  assert.ok(disabled.ok && !disabled.enabled)
  assert.deepEqual(await writer('task.revise', decision), failure('disconnected'))
  assert.deepEqual(await writer('task.revise', exact), failure('disconnected'))
  assert.equal(site.db.prepare('SELECT replacement FROM revision_jobs').get()!.replacement, null)
  assert.equal(site.db.prepare('SELECT state FROM agent_calls').get()!.state, 'cancelled')
  await authorize(a)
  assert.deepEqual(await writer('task.revise', decision), failure('disconnected'))
  assert.equal(calls.length, 1)
  ledger(site.db, exact.taskId, 5, 1)
})

test('R15 · a literal grant cannot be converted to a rewrite and the supplied text is preserved verbatim', async t => {
  let calls = 0
  const site = await fixture(t, { agent: testAgent(async () => { calls++; return { replacement: simulated } }) })
  const a = await connect(t, site, 'a', 'http')
  const writer = await connect(t, site, 'writer', 'http')
  await authorize(a)
  const text = '  改为「先别改」\n🎬 原样保留  '
  const edit = literal(sample(site.db), text)
  const grant = await a('grant.issue', { ...edit, helper: 'writer', permission: 'revise', expiresAt: Date.now() + 600000 })
  success(grant)
  const request = preview({ ...edit, grantId: grant.grantId }, 'replace')
  assert.deepEqual(await writer('task.revise', { ...request, mode: 'rewrite', literal: undefined }), denied)
  assert.deepEqual(await writer('task.revise', { ...request, mode: 'rewrite' }), failure('clarify'))
  const decision = confirm(request, await writer('task.revise', request), undefined)
  ledger(site.db, edit.taskId)
  done(await writer('task.revise', decision))
  assert.equal(calls, 0)
  const read = await a('task.read', { taskId: edit.taskId })
  success(read)
  assert.equal(read.history[5]!.body, expected(text))
  assert.equal(audit(site.db).checked, 1)
})

test('R15/R22 · independent reconciliation rejects missing rewrite authority or mismatched protocol facts', async t => {
  const { site, a, writer, edit, exact } = await delegated(t)
  const grantIdHash=digest(exact.grantId)
  const alternate = await a('grant.issue', { ...edit, helper: 'writer', permission: 'revise', expiresAt: Date.now() + 600000 })
  success(alternate)
  const decision = confirm(exact, await writer('task.revise', exact), undefined, 'model')
  const signed = await approveRewrite(a, writer, decision, content, expected(simulated))
  const receipt = done(await writer('task.revise', decision))
  assert.equal(audit(site.db).historical, 0)
  const journal = join(site.dir, 'approved.jsonl')
  const entry = { ...receipt, bodyHash: digest(expected(simulated)), grantIdHash,
    previewId: signed.previewId, candidateDigest: signed.candidateDigest }
  writeFileSync(journal, JSON.stringify(entry))
  assert.equal(audit(site.db, journal).checked, 1)
  for (const sql of [
    "UPDATE agent_calls SET context_digest='other'",
    "UPDATE agent_calls SET output_digest='other'",
    "UPDATE agent_calls SET authority_digest='other'",
    'DELETE FROM agent_grants WHERE grant_id=(SELECT grant_id FROM receipts)',
    'DELETE FROM agent_approvals',
    "UPDATE agent_approvals SET decision='denied'",
    "UPDATE agent_approvals SET candidate_digest='unrelated'",
    "UPDATE agent_approvals SET start=start+1",
    "UPDATE agent_approvals SET decided=expires",
    "UPDATE grants SET permission='read' WHERE id=(SELECT grant_id FROM receipts)",
  ]) {
    site.db.exec('SAVEPOINT tamper')
    try {
      assert.equal(site.db.prepare(sql).run().changes, 1)
      assert.throws(() => audit(site.db), assert.AssertionError, sql)
    } finally { site.db.exec('ROLLBACK TO tamper; RELEASE tamper') }
  }
  // Even a self-consistent replacement and protocol output cannot replace
  // the candidate the owner reviewed before the service delivered it.
  site.db.exec('SAVEPOINT body_swap')
  try {
    const replacement = '另一份候选'
    site.db.prepare('UPDATE versions SET body=? WHERE id=?').run(expected(replacement), receipt.versionId)
    site.db.prepare('UPDATE agent_calls SET output_digest=? WHERE receipt=?')
      .run(digest(JSON.stringify({ replacement })), receipt.receiptId)
    assert.throws(() => audit(site.db), assert.AssertionError)
  } finally { site.db.exec('ROLLBACK TO body_swap; RELEASE body_swap') }
  for (const change of [{ grantIdHash: digest(alternate.grantId) }, { bodyHash: digest(expected('错稿')) },
    { previewId: randomUUID() }, { candidateDigest: digest('wrong') }]) {
    writeFileSync(journal, JSON.stringify({ ...entry, ...change }))
    assert.throws(() => audit(site.db, journal), assert.AssertionError)
  }
  writeFileSync(journal, JSON.stringify(entry))
  assert.equal(audit(site.db, journal).checked, 1)
  const later = preview(literal({ ...edit, expectedLatestVersionId: receipt.versionId, requestKey: randomUUID() }, '追加新版'), 'replace')
  done(await a('task.revise', confirm(later, await a('task.revise', later), '追加新版')))
  assert.equal(audit(site.db).checked, 2)
  assert.throws(() => audit(site.db, journal), assert.AssertionError)
})
