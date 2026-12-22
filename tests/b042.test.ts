import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { test } from 'node:test'
import { failure, type RequestFor, type Success } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'
import { difference } from '../src/difference.ts'
import { digest } from '../src/site.ts'
import { expected, phrase, sample } from './b03-fixture.ts'
import { audit, delta, reconcile as checkWindow } from './b042-audit.ts'
import { sentContinuation } from './b042-success.ts'
import { channels, connect, credential, success } from './driver.ts'
import { approveCandidate, checkDraftAudit, draftSite, preview } from './b041-fixture.ts'

const instruction = '把结尾改为『周五，一起开拍！』'
const edited = expected(phrase).replace('第三版尾段保留。', '周五，一起开拍！')
type Draft = Success<'task.read'>
function side(d: Draft, n: number) {
  const { versionId, fileId } = d.files[n - 1]!
  return { versionId, fileId }
}
function request(d: Draft) {
  return { taskId: d.taskId, baseVersionId: d.history[2]!.versionId, fileId: d.files[2]!.fileId,
    sourceId: d.history[2]!.sourceId, expectedLatestVersionId: d.history[4]!.versionId, instruction, requestKey: 'v6' }
}

for (const operation of ['task.continue', 'task.compare'] as const) test('S16 · ' + operation + ' on a non-adjacent base', async t => {
  const site = await draftSite(t, edited)
  const { taskId } = sample(site.db)
  const a = await connect(t, site, 'a', 'http')
  const draft = await a('task.read', { taskId })
  success(draft)
  const body = operation === 'task.continue' ? await preview(a, operation, request(draft), edited) : { taskId, left: side(draft, 2), right: side(draft, 5) }
  const response = await fetch(site.url + '/api/v1/' + operation, { method: 'POST', headers: {
    'Content-Type': 'application/json', Authorization: 'Bearer ' + credential(site, 'a') }, body: JSON.stringify(body) })
  const result = await response.json()
  assert.equal(response.status, 200, JSON.stringify(result))
  if (operation === 'task.continue') {
    const read = await a('task.read', { taskId })
    success(read)
    assert.equal(read.history[5]?.body, edited)
    assert.equal(read.history[5]?.method, '助手续写')
    assert.deepEqual(site.received, [{ operation: 'continue', body: draft.history[2]!.body, instruction }])
    assert.equal(read.files[5]?.note, 'keep 3')
    assert.equal(result.baseVersionId, draft.history[2]!.versionId)
    assert.equal(result.expectedLatestVersionId, draft.history[4]!.versionId)
    assert.deepEqual(await a('task.continue', body), result)
  } else {
    assert.equal(result.left.number, 2)
    assert.equal(result.right.number, 5)
    assert.equal(result.sourceNumber, 4)
    assert.deepEqual(await a('task.read', { taskId }), draft)
  }
})

const denied = failure('forbidden')
const rebuild = (changes: ReturnType<typeof difference>, column: 'before' | 'after') => changes.map(c => c[column]).join('')

test('F53 · lossless ordered differences, repeated lines, insert/delete, Unicode and bounded long middle', () => {
  const lines = ['🎬\r\n\n重复\n重复\n尾声。\n', '🎬\n重复\n\n重复\n尾声。', '重复\n', '重复\n重复\n',
    '👋🏽\r\n', '👋🏽\r', '', '\n\n', '替换\n', '新\n'.repeat(1200), '老\n'.repeat(1100)]
  const kinds = new Set()
  for (const a of lines) for (const b of lines) {
    const changes = difference(a,b)
    for (const c of changes) {
      kinds.add(c.kind)
      assert.equal(c.kind, c.before === c.after ? 'same' : !c.before ? 'insert' : !c.after ? 'delete' : 'replace')
    }
    assert.equal(rebuild(changes, 'before'), a)
    assert.equal(rebuild(changes, 'after'), b)
  }
  assert.equal(kinds.size, 4)
  assert.deepEqual(difference('A\nB\nC\nD\n', 'A\nC\nE\nD\n').map(c => c.kind),
    ['same','delete','same','insert','same'])
  console.log('121 line-pair round trips', kinds)
})

test('F50 · raw instructions, exact candidate bytes, explicit preview cancellation and retry', async t => {
  const prefix = '1. 脚本。\r\n\r\n  2. 不是结尾！？”  '
  const original = prefix + '原结尾。  \r\n\n'
  const answer = prefix + '拍摄邀请已寄出！🎬  \r\n\n'
  const site = await draftSite(t, answer)
  const { taskId } = sample(site.db, 'a', 0, original)
  const a = await connect(t, site, 'a', 'http')
  const draft = await a('task.read', { taskId })
  success(draft)
  const req = { ...request(draft), instruction: '希望收尾有一点给朋友写信的感觉。' }
  const proposal = await preview(a, 'task.continue', req, answer)
  assert.deepEqual(site.received, [{ operation: 'continue', body: original, instruction: req.instruction }])
  assert.deepEqual(await a('task.read', { taskId }), draft)
  const cancellation = await a('task.continue', { ...proposal, phase: 'cancel' })
  assert.ok(cancellation.ok && cancellation.status === 'cancelled')
  assert.deepEqual(await a('task.continue', proposal), failure('clarify'))
  assert.deepEqual(await a('task.read', { taskId }), draft)
  const attempt = { ...req, requestKey: 'again' }
  const proof = sentContinuation(attempt)
  const confirm = await preview(a, 'task.continue', attempt, answer)
  const file = join(site.dir, 'site.sqlite')
  const before = join(site.dir, 'before.json')
  const baseline=audit(file)
  writeFileSync(before, JSON.stringify(baseline))
  const saved = await a('task.continue', confirm)
  assert.ok(saved.ok && saved.status === 'completed')
  const report = join(site.dir, 'receipt.jsonl')
  const entry = { ...saved, ...proof, previewIdHash:digest(confirm.previewId), actor: 'a', bodyHash: digest(answer) }
  const reconcile = (row: object) => {
    writeFileSync(report, JSON.stringify(row))
    return spawnSync(process.execPath, ['tests/b042-audit.ts', file, before, report], { encoding: 'utf8' })
  }
  assert.equal(reconcile(entry).status, 0)
  const current=audit(file)
  assert.deepEqual(checkWindow(baseline,current,[entry]),delta(baseline,current,1,0))
  assert.throws(()=>checkWindow(baseline,current,[entry],{newCalls:1}))
  assert.throws(()=>checkWindow(baseline,current,[{...entry,previewIdHash:digest('other')}]))
  assert.equal(reconcile({ ...entry, grantIdHash: digest('wrong') }).status, 1)
  for (const tamper of [{requestKey:'unrelated'}, {instruction:'different request'}, {author:'writer'},
    {keyHash:digest('unrelated')}, {inputHash:digest('wrong input')}, {ok:false}, {status:'cancelled'},
    {version:2}, {previewIdHash:digest(randomUUID())}, {previewIdHash:undefined}, {keyHash:undefined,inputHash:undefined}]) {
    await t.test('reject substituted continuation evidence ' + Object.keys(tamper)[0], () => {
      const attempt = reconcile({ ...entry, ...tamper })
      assert.equal(attempt.status, 1)
      assert.ok(!attempt.stderr.includes(req.instruction))
    })
  }
  for (const key of ['sourceRevision', 'resultRevision'] as const) {
    await t.test('reject a wrong client ' + key, () => {
      const bad = reconcile({ ...entry, [key]: entry[key] + 1 })
      assert.equal(bad.status, 1)
      assert.match(bad.stderr, /AssertionError/)
    })
  }
  await t.test('receipt retained but saved preview ID differs from the confirmed ID',()=>{
    const previous = site.db.prepare('SELECT preview_id FROM agent_calls WHERE receipt=?').get(saved.receiptId)!.preview_id!
    const update = site.db.prepare('UPDATE agent_calls SET preview_id=? WHERE receipt=?')
    try {
      assert.equal(update.run(randomUUID(),saved.receiptId).changes,1)
      assert.equal(reconcile(entry).status,1)
    } finally { update.run(previous,saved.receiptId) }
    assert.equal(reconcile(entry).status,0)
  })
  await checkDraftAudit(t, site, audit, saved.receiptId)
  const read = await a('task.read', { taskId })
  success(read)
  assert.equal(read.history[5]!.body, answer)
  assert.equal(read.history[5]!.instruction, req.instruction)
  assert.equal(read.history[2]!.body, original)
})

test('S16-A1/A2 · three channels, V3 → V6 under V5, V2 → V5, V7 then replay, same-key conflicts', async t => {
  const site = await draftSite(t, edited)
  const { taskId, baseVersionId } = sample(site.db)
  const other = sample(site.db)
  const clients = await Promise.all(channels.map(c => connect(t, site, 'a', c)))
  const a = clients[0]!
  success(await a('task.finalize', { taskId, versionId: baseVersionId, instruction: '第三版定稿', requestKey: 'f', expectedGeneration: 0, confirmed: true }))
  const read = await a('task.read', { taskId })
  success(read)
  const req = request(read)
  const inspect = () => audit(join(site.dir, 'site.sqlite'))
  const before = inspect()
  for (const patch of [{ fileId: read.files[2]!.noteId }, { sourceId: read.history[0].sourceId },
    { baseVersionId: randomUUID() }, { baseVersionId: other.baseVersionId }, { fileId: other.fileId }]) {
    assert.deepEqual(await a('task.continue', { ...req, ...patch }), failure('reselect'))
  }
  assert.deepEqual(await a('task.continue', { ...req, instruction: '可以改一下结尾吗' }), failure('clarify'))
  assert.deepEqual(await a('task.compare', { taskId, right: side(read, 1) }), { version: 1, ok: true, status: 'no_base' })
  delta(before, inspect(), 0)
  const confirm = await preview(a, 'task.continue', req, edited)
  delta(before, inspect(), 0, 1)
  const receipt = await a('task.continue', confirm)
  assert.ok(receipt.ok && receipt.status === 'completed')
  assert.equal(receipt.author, 'a')
  assert.equal(receipt.instruction, instruction)
  assert.equal(receipt.sourceRevision, 3)
  assert.equal(receipt.resultRevision, 6)
  const saved = await a('task.read', { taskId })
  success(saved)
  assert.deepEqual(saved.history.slice(0,5), read.history)
  assert.deepEqual(saved.files.slice(0,5), read.files)
  assert.deepEqual(saved.personalFinal, read.personalFinal)
  assert.equal(saved.history[5]!.body, edited)
  assert.equal(saved.files[5]!.note, 'keep 3')
  const after = delta(before, inspect(), 1)
  for (const [left, right, source] of [[0,6,3],[2,5,4],[5,2,1],[3,3,2]] as const) {
    const pair: RequestFor<'task.compare'> = { taskId, right: side(saved, right), ...(left && { left: side(saved, left) }) }
    const value = await a('task.compare', pair)
    assert.ok(value.ok && value.status === 'compared')
    assert.equal(value.sourceNumber, source)
    assert.equal(value.left.number, left || 3)
    assert.equal(rebuild(value.changes,'before'), saved.history[(left || 3) - 1]!.body)
    assert.equal(rebuild(value.changes,'after'), saved.history[right-1]!.body)
    assert.ok(!JSON.stringify(value).includes('keep '))
    for (const client of clients) assert.deepEqual(await client('task.compare', pair), value)
  }
  for (const client of clients) {
    assert.deepEqual(await client('task.continue', req), receipt)
    assert.deepEqual(await client('task.read', { taskId }), saved)
  }
  for (const patch of [{ baseVersionId: other.baseVersionId }, { taskId: other.taskId }, { instruction: '把结尾改成「别的」' }]) {
    assert.deepEqual(await a('task.continue', { ...req, ...patch }), failure('conflict'))
  }
  assert.deepEqual(await a('task.continue', { ...req, requestKey: 'stale' }), failure('stale'))
  delta(after, inspect(), 0)
  const next = { ...req, expectedLatestVersionId: receipt.versionId, requestKey: 'v7' }
  const nextConfirm = await preview(clients[2]!, 'task.continue', next, edited)
  success(await clients[1]!('task.continue', nextConfirm))
  for (const client of clients) assert.deepEqual(await client('task.continue', req), receipt)
  delta(before, inspect(), 2)
  console.log('HTTP=CLI=stdio MCP, saved V6 then replay after V7', receipt.receiptId)
})

test('S16-A2 · per-file compare, exact delegated ending, pending, revoke either side, denial, expiry, epoch and logout', async t => {
  const site = await draftSite(t, edited)
  const { taskId } = sample(site.db)
  const other = sample(site.db, 'b')
  const a = await connect(t, site, 'a', 'http')
  const b = await connect(t, site, 'b', 'http')
  const writers = await Promise.all(channels.map(c => connect(t, site, 'writer', c)))
  const writer = writers[0]!
  const read = await a('task.read', { taskId })
  success(read)
  const req = request(read)
  const inspect = () => audit(join(site.dir, 'site.sqlite'))
  const grant = async (permission: string, data: object, pending = false) => {
    const value = await a('grant.issue', { permission, taskId, helper: 'writer', expiresAt: Date.now() + 600000, ...data,
      ...(['compare', 'continue'].includes(permission) && { pending }) })
    success(value)
    return value.grantId
  }
  const permit = async (n: number, pending = false) => ({ ...side(read, n), grantId: await grant('compare', side(read,n), pending) })
  const revoke = async (grantId: string) => success(await a('grant.revoke', { grantId }))
  const decide = async (grantId: string, approve: boolean) => {
    assert.deepEqual(await writer('grant.decide', { grantId, approve }), denied)
    assert.deepEqual(await b('grant.decide', { grantId, approve }), denied)
    success(await a('grant.decide', { grantId, approve }))
  }
  const old = await grant('download', side(read, 3))
  const oldRead = await grant('read', {})
  const left = await permit(3, true), right = await permit(4)
  const pair = { taskId, left, right }
  const exact = { ...req, grantId: await grant('continue', req, true) }
  const refused = { ...req, grantId: await grant('continue', req, true) }
  const refusedSide = await permit(3, true)
  await decide(refused.grantId, false)
  await decide(refusedSide.grantId, false)
  const prior = inspect()
  for (const client of writers) {
    assert.deepEqual(await client('task.compare', pair), { version: 1, ok: true, status: 'pending', grantId: left.grantId })
    assert.deepEqual(await client('task.continue', exact), { version: 1, ok: true, status: 'pending', grantId: exact.grantId })
    assert.deepEqual(await client('task.continue', refused), denied)
    assert.deepEqual(await client('task.compare', { ...pair, left: refusedSide }), denied)
  }
  delta(prior, inspect(), 0)
  await decide(left.grantId, true)
  await decide(exact.grantId, true)
  const approved = inspect()
  const compared = await writer('task.compare', pair)
  assert.ok(compared.ok && compared.status === 'compared')
  for (const client of writers) {
    assert.deepEqual(await client('task.compare', { taskId, right, baseGrantId: left.grantId }), compared)
    for (const change of [{ left: undefined }, { right: side(read,4) }, { left: side(read,3) },
      { left: { ...left, grantId: old } }, { right: { ...right, grantId: oldRead } },
      { right: { ...right, ...side(read,5) } }, { left: { ...left, ...side(read,2) } },
      { left: { ...left, fileId: read.files[2]!.noteId } }, { taskId: other.taskId }]) {
      assert.deepEqual(await client('task.compare', { ...pair, ...change }), denied)
    }
    for (const change of [{ instruction: '把结尾改为『周一』' }, { grantId: old }, { grantId: oldRead },
      { grantId: left.grantId }, { fileId: right.fileId }, { baseVersionId: right.versionId }, { sourceId: randomUUID() }]) {
      assert.deepEqual(await client('task.continue', { ...exact, ...change }), denied)
    }
  }
  for (const id of [taskId, randomUUID()]) {
    assert.deepEqual(await b('task.compare', { taskId: id, left: side(read, 3), right: side(read, 4) }), denied)
    assert.deepEqual(await b('task.continue', { ...req, taskId: id }), denied)
  }
  const wrong = { versionId: other.baseVersionId, fileId: other.fileId }
  for (const bad of [wrong, { ...side(read,3), fileId: read.files[2]!.noteId }]) {
    assert.deepEqual(await a('task.compare', { taskId, left: bad, right: side(read,4) }), failure('reselect'))
    assert.deepEqual(await a('task.compare', { taskId, left: side(read,4), right: bad }), failure('reselect'))
  }
  delta(approved, inspect(), 0)
  assert.deepEqual(site.received, [])
  const proof = sentContinuation(exact)
  const grantIdHash = createHash('sha256').update(exact.grantId, 'utf8').digest('hex')
  const confirm = await preview(writer, 'task.continue', exact, edited)
  await approveCandidate(a, writer, 'task.continue', confirm, edited)
  delta(approved, inspect(), 0, 1, 1)
  const held=inspect()
  const proofFile=join(site.dir,'preview-base.json')
  writeFileSync(proofFile,JSON.stringify(approved))
  const runScope=(extra:string[])=>spawnSync(process.execPath,
    ['tests/b042-audit.ts',join(site.dir,'site.sqlite'),proofFile,...extra],{encoding:'utf8'})
  assert.equal(runScope(['--edits','0','--new-calls','1','--new-approvals','1']).status,0)
  assert.equal(runScope([]).status,1)
  assert.throws(()=>checkWindow(approved,held))
  const saved = await writers[2]!('task.continue', confirm)
  assert.ok(saved.ok && saved.status === 'completed' && saved.author === 'writer')
  for (const client of writers) assert.deepEqual(await client('task.continue', exact), saved)
  const after = delta(approved, inspect(), 1, 1, 1)
  const before = join(site.dir, 'approved.json')
  const journal = join(site.dir, 'delegated.jsonl')
  writeFileSync(before, JSON.stringify(approved))
  const check = (evidence: object) => {
    writeFileSync(journal, JSON.stringify({ ...saved, ...proof, previewIdHash:digest(confirm.previewId), actor: 'writer', bodyHash: digest(edited), ...evidence }))
    return spawnSync(process.execPath, ['tests/b042-audit.ts', join(site.dir, 'site.sqlite'), before, journal], { encoding: 'utf8' })
  }
  await t.test('reject missing or misbound delegated client evidence', () => {
    for (const bad of [{}, { grantIdHash: null }, { grantIdHash: digest(refused.grantId) }, { grantId: exact.grantId }]) {
      assert.equal(check(bad).status, 1)
    }
  })
  const report = check({ grantIdHash })
  assert.equal(report.status, 0)
  const row={...saved,...proof,previewIdHash:digest(confirm.previewId),actor:'writer',bodyHash:digest(edited),grantIdHash}
  assert.deepEqual(checkWindow(approved,after,[row]),after)
  assert.deepEqual(checkWindow(held,after,[row]),delta(held,after,1,0,0))
  assert.throws(()=>checkWindow(approved,after,[{...row,grantIdHash:undefined}]))
  assert.equal(runScope([journal,'--new-calls','1','--new-approvals','1']).status,0)
  writeFileSync(proofFile,JSON.stringify(held))
  assert.equal(runScope([journal,'--new-calls','0','--new-approvals','0']).status,0)
  assert.equal(runScope([journal,'--new-approvals','1']).status,1)
  assert.equal(report.stdout.includes(exact.grantId), false)
  assert.equal(JSON.stringify(after).includes(exact.grantId), false)
  assert.equal(after.writes[0]!.grantIdHash, grantIdHash)
  await checkDraftAudit(t, site, audit, saved.receiptId, true)
  await revoke(left.grantId)
  for (const client of writers) assert.deepEqual(await client('task.compare', pair), denied)
  const restored = { ...pair, left: await permit(3) }
  success(await writer('task.compare', restored))
  await revoke(right.grantId)
  await revoke(exact.grantId)
  const current = inspect()
  for (const client of writers) {
    assert.deepEqual(await client('task.compare', restored), denied)
    assert.deepEqual(await client('task.continue', exact), denied)
  }
  delta(current, inspect(), 0)
  const fresh = { ...restored, right: await permit(4) }
  const next = { ...req, expectedLatestVersionId: saved.versionId, requestKey: 'v7' }
  const expiring = { ...next, grantId: await grant('continue', next) }
  site.db.prepare('UPDATE grants SET expires=0 WHERE id IN (?,?)').run(fresh.right.grantId, expiring.grantId)
  assert.deepEqual(await writer('task.compare', fresh), denied)
  assert.deepEqual(await writer('task.continue', expiring), denied)
  const epoch = { ...fresh, right: await permit(4) }
  const nextExact = { ...next, grantId: await grant('continue', next) }
  success(await writer('task.compare', epoch))
  for (const helper of ['reader', 'writer']) {
    success(await a('assistant.switch', { taskId, helper }))
    assert.deepEqual(await writer('task.compare', epoch), denied)
    assert.deepEqual(await writer('task.continue', nextExact), denied)
  }
  const session = randomBytes(32).toString('hex')
  success(await a('session.open', { sessionDigest: digest(session) }))
  const ownerPair = { taskId, right: side(read, 4) }
  success(await call('task.compare', ownerPair, session, site.url))
  const offered = await call('task.continue', { ...next, phase: 'preview' }, session, site.url)
  assert.ok(offered.ok && offered.status === 'preview')
  success(await call('task.continue', { ...next, phase: 'confirm', previewId: offered.previewId }, session, site.url))
  success(await call('session.logout', {}, session, site.url))
  const closed = inspect()
  assert.deepEqual(await call('task.compare', ownerPair, session, site.url), failure('unauthenticated'))
  assert.deepEqual(await call('task.continue', next, session, site.url), failure('unauthenticated'))
  delta(closed, inspect(), 0)
  console.log('three delegated channels, left and right revoke, logout, expiry by synthetic clock cutoff, ABA')
})

test('S16-A2 · owner B, actual clock expiry after success, only one side remains live', async t => {
  const site = await draftSite(t, edited, 'b')
  const { taskId } = sample(site.db, 'b')
  const b = await connect(t, site, 'b', 'cli')
  const owner = await connect(t, site, 'b', 'http')
  const writer = await connect(t, site, 'writer', 'mcp')
  const other = await connect(t, site, 'none', 'http')
  const read = await b('task.read', { taskId })
  success(read)
  const edit = request(read)
  const rightGrant = await b('grant.issue', { permission: 'compare', taskId, ...side(read,4), helper: 'writer',
    expiresAt: Date.now() + 60000 })
  success(rightGrant)
  const expiresAt = Date.now() + 1200
  const leftGrant = await owner('grant.issue', { permission: 'compare', taskId, ...side(read,3), helper: 'writer', expiresAt })
  const permission = await owner('grant.issue', { permission: 'continue', ...edit, helper: 'writer', expiresAt })
  success(leftGrant)
  success(permission)
  const pair = { taskId, right: { ...side(read,4), grantId: rightGrant.grantId }, baseGrantId: leftGrant.grantId }
  const exact = { ...edit, grantId: permission.grantId }
  assert.deepEqual(await other('task.compare', pair), denied)
  assert.deepEqual(await other('task.continue', exact), denied)
  success(await writer('task.compare', pair))
  const confirm = await preview(writer, 'task.continue', exact, edited)
  await approveCandidate(owner, writer, 'task.continue', confirm, edited)
  const saved = await writer('task.continue', confirm)
  assert.ok(saved.ok && saved.status === 'completed' && saved.author === 'writer')
  const before = audit(join(site.dir,'site.sqlite'))
  await new Promise(resolve => setTimeout(resolve, Math.max(0, expiresAt - Date.now()) + 10))
  assert.ok(Date.now() >= expiresAt)
  assert.deepEqual(await writer('task.continue', exact), denied)
  assert.deepEqual(await writer('task.compare', pair), denied)
  assert.deepEqual(await writer('task.compare', { ...pair, baseGrantId: undefined }), denied)
  assert.deepEqual(await writer('task.read', { taskId }), denied)
  delta(before, audit(join(site.dir,'site.sqlite')), 0)
  console.log('B, CLI + HTTP permission, stdio MCP success → elapsed deadline → no replay or implicit comparison')
})

test('Continuation ledger refuses another empty site as its baseline', async t => {
  const left=await draftSite(t,'甲站'),right=await draftSite(t,'乙站')
  const baseline=join(left.dir,'baseline.json')
  const ledger=join(left.dir,'success.jsonl')
  writeFileSync(baseline,JSON.stringify(audit(join(left.dir,'site.sqlite'))))
  writeFileSync(ledger,'')
  const check=(dir:string)=>spawnSync(process.execPath,
    ['tests/b042-audit.ts',join(dir,'site.sqlite'),baseline,ledger],{encoding:'utf8'})
  assert.equal(check(left.dir).status,0)
  assert.equal(check(right.dir).status,1)
  assert.throws(()=>checkWindow(audit(join(left.dir,'site.sqlite')),audit(join(right.dir,'site.sqlite')),[]))
})
