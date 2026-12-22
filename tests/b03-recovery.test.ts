import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { call as sessionCall } from '../src/client.ts'
import { digest, initSite, openSite } from '../src/site.ts'
import { confirm, preview } from './confirm.ts'
import { connect, credential, success } from './driver.ts'
import { approveRewrite, authorize, literal } from './b03-agent.ts'
import { casual, content, expected, replacement, sample, simulated } from './b03-fixture.ts'

async function gateway(context: TestContext, dir: string, mode: string) {
  const child = fork('tests/b03-gateway.ts', [], { env: { BC_DATA: dir, MODE: mode }, silent: true })
  const events: unknown[] = []
  let log = ''
  child.stderr!.on('data', data => { log += data })
  child.stdout!.on('data', data => { log += data })
  const exit = once(child, 'exit')
  const close = async () => {
    if (child.connected) child.disconnect()
    const [code, signal] = await exit
    if (mode === 'kill') assert.equal(signal, 'SIGKILL')
    else assert.equal(code, 0)
  }
  context.after(close)
  const [url] = await Promise.race([once(child, 'message'), once(child, 'exit').then(() => { throw Error('startup') })])
  child.on('message', event => events.push(event))
  console.log('gateway', mode, url, child.pid)
  return { url: String(url), dir, events, close, child, logs: () => log }
}

function ledger(dir: string, stage: string, previews?: number) {
  const db = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true, timeout: 5000 })
  try {
    db.exec('BEGIN')
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all()
    const counts = Object.fromEntries(tables.map(({ name }) => [name, db.prepare('SELECT COUNT(*) n FROM ' + name).get()!.n]))
    console.log(stage, JSON.stringify(counts))
    if (previews !== undefined) assert.equal(counts.revision_previews, previews)
    assert.equal(db.prepare('PRAGMA journal_mode').get()!.journal_mode, 'wal')
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    return [counts.versions, counts.messages, counts.receipts]
  } finally { db.close() }
}

for (const mode of ['abort', 'loss']) test(mode === 'abort' ?
  'R18/R26 SQLite · abort final receipt after two messages and V6' :
  'R19/R26 SQLite · drop response after commit before first byte', { timeout: 20000 }, async context => {
  const root = mkdtempSync(join(tmpdir(), 'b03-'))
  context.after(() => rmSync(root, { recursive: true }))
  const dir = join(root, 'site')
  initSite(dir)
  const { db } = openSite(dir)
  const edit = { ...sample(db), requestKey: 'PRIVATE_REQUEST_' + randomUUID() }
  db.close()
  const loss = mode === 'loss'
  if (loss) edit.instruction = casual
  const before = [5, 4, 0], after = [6, 6, 1]
  assert.deepEqual(ledger(dir, 'before'), before)
  const first = await gateway(context, dir, mode)
  const owner = await connect(context, first, 'a', 'http')
  if (loss) await authorize(owner)
  const request = preview(loss ? edit : literal(edit), loss ? 'rewrite' : 'replace')
  const confirmed = confirm(request, await owner('task.revise', request), loss ? simulated : replacement, loss ? 'model' : 'direct')
  assert.deepEqual(ledger(dir, 'before confirmation', 1), before)
  const response = fetch(first.url + '/api/v1/task.revise', { method: 'POST', headers: {
    Authorization: 'Bearer ' + credential(first, 'a'), 'Content-Type': 'application/json', 'X-Drop-Reply': '1',
  }, body: JSON.stringify(confirmed) })
  if (loss) await assert.rejects(response, /fetch failed/)
  else assert.equal((await response).status, 503)
  await first.close()
  console.log(mode, first.events)
  const other = await gateway(context, dir, 'retry')
  assert.deepEqual(ledger(dir, 'cold reopen', loss ? 0 : 1), loss ? after : before)
  if (loss) {
    assert.deepEqual(first.events, [{ operation: 'rewrite' }, { dropped: 200 }])
  } else assert.deepEqual(first.events, [{ v: 5, m: 4, r: 0 }])
  const cli = await connect(context, other, 'a', 'cli')
  const recovered = loss ? await (await connect(context, other, 'a', 'mcp'))('task.revise',
    { ...confirmed, phase: 'cancel' }) : undefined
  const receipt = await cli('task.revise', confirmed)
  success(receipt)
  assert.equal(receipt.status, 'completed')
  if (receipt.status !== 'completed') throw Error('missing receipt')
  assert.equal(receipt.replayed, loss)
  if (loss) {
    assert.deepEqual(recovered, receipt)
    assert.equal(receipt.resultRevision, 6)
    assert.deepEqual(await cli('revision.status', { taskId: edit.taskId, requestKey: edit.requestKey }), receipt)
  }
  const read = await cli('task.read', { taskId: edit.taskId })
  success(read)
  const last = read.history[5]!
  assert.ok('baseVersionId' in last)
  assert.equal(last.baseVersionId, edit.baseVersionId)
  assert.equal(last.body, expected(loss ? simulated : replacement))
  assert.equal(last.receiptId, receipt.receiptId)
  assert.deepEqual(ledger(dir, 'after CLI retry', 0), after)
  await other.close()
  assert.deepEqual(other.events, [])
  const traces = first.logs() + other.logs()
  for (const marker of [edit.excerpt, '第三版尾段', 'keep 3', edit.requestKey, credential(first, 'a')]) {
    assert.equal(traces.includes(marker), false)
  }
  const rows = traces.trim().split('\n').map(row => JSON.parse(row))
  assert.equal(new Set(rows.map(row => row.correlation)).size, 1)
  assert.ok(rows.every(row => row.stage && row.category && row.elapsedMs >= 0))
  assert.equal(rows.at(-1).category, 'completed')
  assert.ok(rows.some(row => row.category === 'preview'))
  const requests = rows.filter(row => row.stage === 'request')
  assert.deepEqual(requests.slice(0,2).map(row=>[row.phase,row.category]),
    [['preview','preview'],['confirm',loss?'completed':'unavailable']])
  assert.deepEqual(rows.filter(row=>row.stage==='delivery').map(row=>row.category),
    loss?['committed']:['rolled_back','committed'])
  assert.deepEqual(rows.filter(row=>row.stage==='claim').map(row=>row.category),loss?['claimed']:[])
  assert.deepEqual(rows.filter(row=>row.stage==='handoff').map(row=>row.category),loss?['ok']:[])
  assert.equal(rows.filter(row=>row.stage==='execute').length,loss?1:0)
  if (loss) {
    assert.ok(rows.some(row => row.stage==='response' && row.category === 'disconnected'))
    const replays=rows.filter(row=>row.stage==='replay')
    assert.deepEqual(replays.map(row=>row.phase),['cancel','confirm','status'])
    assert.ok(replays.every(row=>row.receipt===digest(receipt.receiptId).slice(0,24)))
  }
  console.log('R27 redacted traces', traces, 'CLI', { ...receipt, requestKey: '[redacted]' })
})

for (const mode of ['same', 'changed', 'different', 'observer-error']) test('R11/R12 · two processes ' + mode,
  { timeout: 20000 }, async t => {
    const root = mkdtempSync(join(tmpdir(), 'b03-burst-'))
    const dir = join(root, 'site')
    initSite(dir)
    const { db } = openSite(dir)
    const edit = sample(db)
    db.close()
    t.after(() => rmSync(root, { recursive: true }))
    const servers = await Promise.all([gateway(t, dir, 'pause'), gateway(t, dir, 'pause')])
    try {
      const [a, b] = await Promise.all(servers.map(server => connect(t, server, 'a', 'http')))
      const model = mode === 'same' || mode === 'observer-error'
      if (model) {
        await authorize(a!)
        edit.instruction = casual
      }
      const paused = model ? Promise.race(servers.map(s => once(s.child, 'message'))) : undefined
      const requests = Array.from({ length: 16 }, (_, i) => preview({
        ...edit, requestKey: mode === 'different' ? randomUUID() : edit.requestKey,
        ...(model ? {} : { literal: true, instruction: i % 2 ? replacement : '另一句' }),
      }, model ? 'rewrite' : 'replace'))
      const attempts = requests.map((body, i) => (i % 2 ? a! : b!)('task.revise', body))
      if (model) {
        const observationError = Error('observer cut')
        async function observe() {
          await Promise.race([paused!, Promise.all(attempts).then(() => assert.fail('expected rewrite to pause'))])
          const check = await a!('revision.status', { taskId: edit.taskId, requestKey: edit.requestKey })
          assert.ok(check.ok && check.status === 'processing')
          assert.deepEqual(ledger(dir, 'model paused'), [5,4,0])
          if (mode === 'observer-error') throw observationError
        }
        const inspected = observe().finally(async () => {
          for (const s of servers) if (s.child.connected) s.child.send('release')
          await Promise.allSettled(attempts)
        })
        if (mode === 'observer-error') await assert.rejects(inspected, error => error === observationError)
        else await inspected
      }
      const shown = await Promise.all(attempts)
      const previews = shown.flatMap((row, i) => {
        if (!row.ok) {
          assert.ok(mode === 'changed' && row.error === 'conflict')
          return []
        }
        if (row.status === 'processing') {
          assert.ok(model)
          return []
        }
        const request = requests[i]!
        return [confirm(request, row, model ? simulated : i % 2 ? replacement : '另一句', model ? 'model' : 'direct')]
      })
      assert.equal(new Set(previews.map(row => row.previewId)).size, mode === 'different' ? 16 : 1)
      assert.equal(shown.filter(row => !row.ok).length, mode === 'changed' ? 8 : 0)
      assert.deepEqual(ledger(dir, 'after previews', mode === 'different' ? 16 : 1), [5,4,0])
      // Challenge the winning preview with both original payloads in the changed-input race.
      const confirmations = requests.map((row, i) => ({ ...row, phase: 'confirm' as const,
        previewId: previews[mode === 'different' ? i : 0]!.previewId }))
      const responses = await Promise.all(confirmations.map((body, i) => (i % 2 ? a! : b!)('task.revise', body)))
      const ids = new Set<string>()
      let rejected = 0
      for (const response of responses) {
        if (!response.ok) {
          assert.equal(response.error, mode === 'different' ? 'stale' : 'conflict')
          rejected++
        } else {
          assert.equal(response.status, 'completed')
          if (response.status === 'completed') ids.add(response.receiptId)
        }
      }
      const delivered = responses.findIndex(row => row.ok && row.status === 'completed' && !row.replayed)
      assert.ok(delivered >= 0)
      const actual = await a!('task.read', { taskId:edit.taskId })
      success(actual)
      const text = model ? simulated : delivered % 2 ? replacement : '另一句'
      assert.equal(actual.history[5]!.body,expected(text))
      assert.equal(actual.history[5]!.receiptId,[...ids][0])
      console.log(mode, 'V6', text, 'per request', responses.map((row,i) => [i,
        row.ok && row.status === 'completed' ? [row.receiptId,row.replayed] : row.ok ? row.status : row.error]))
      assert.equal(ids.size, 1)
      assert.equal(responses.filter(row => row.ok && row.status === 'completed' && !row.replayed).length, 1)
      assert.equal(rejected, mode === 'different' ? 15 : model ? 0 : 8)
      if (model) for (const client of [a!, b!]) {
        const retry = await client('task.revise', confirmations[0])
        assert.ok(retry.ok && retry.status === 'completed' && retry.replayed && ids.has(retry.receiptId))
      }
      assert.equal(servers.flatMap(s => s.events).length, model ? 1 : 0)
      console.log(mode, '16 previews, 16 confirmations, rejected confirmations', rejected, 'calls', servers.flatMap(s => s.events), 'receipts', ids)
      assert.deepEqual(ledger(dir, 'after competition', mode === 'different' ? 15 : 0), [6,6,1])
    } finally {
      await Promise.all(servers.map(s => s.close()))
      for (const server of servers) assert.equal(server.child.exitCode, 0)
    }
  })

test('R19/R22 · dropped preview is recoverable across a cold restart without another generation', { timeout: 20000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'b03-preview-loss-'))
  t.after(() => rmSync(root, { recursive: true }))
  const dir = join(root, 'site')
  initSite(dir)
  const { db } = openSite(dir)
  const request = preview({ ...sample(db), instruction: casual }, 'rewrite')
  db.close()
  const first = await gateway(t, dir, 'loss')
  await authorize(await connect(t, first, 'a', 'http'))
  await assert.rejects(fetch(first.url + '/api/v1/task.revise', { method: 'POST', headers: {
    Authorization: 'Bearer ' + credential(first, 'a'), 'Content-Type': 'application/json', 'X-Drop-Reply': '1',
  }, body: JSON.stringify(request) }), /fetch failed/)
  await first.close()
  assert.deepEqual(first.events, [{ operation: 'rewrite' }, { dropped: 200 }])
  const cold = await gateway(t, dir, 'retry')
  assert.deepEqual(ledger(dir, 'preview lost, cold reopen'), [5, 4, 0])
  const reader = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true })
  try {
    const original = reader.prepare('SELECT id FROM revision_previews WHERE request_key=?').get(request.requestKey)
    assert.ok(original)
    const cli = await connect(t, cold, 'a', 'cli')
    const mcp = await connect(t, cold, 'a', 'mcp')
    const shown = await cli('task.revise', request)
    const confirmed = confirm(request, shown, simulated, 'model')
    assert.equal(confirmed.previewId, original.id)
    assert.deepEqual(await mcp('task.revise', request), shown)
    assert.deepEqual(ledger(dir, 'recovered preview'), [5, 4, 0])
    const receipt = await mcp('task.revise', confirmed)
    assert.ok(receipt.ok && receipt.status === 'completed' && !receipt.replayed && receipt.resultRevision === 6)
    assert.deepEqual(await cli('task.revise', confirmed), { ...receipt, replayed: true })
    assert.equal(reader.prepare('SELECT COUNT(*) AS n FROM revision_previews').get()!.n, 0)
    assert.equal(reader.prepare("SELECT COUNT(*) AS n FROM revision_jobs WHERE state='completed'").get()!.n, 1)
    assert.deepEqual(ledger(dir, 'after confirmation and replay'), [6, 6, 1])
  } finally { reader.close() }
  await cold.close()
  assert.deepEqual(cold.events, [])
})

test('R18/R26 SQLite WAL · process dies between staging V6 and inserting the receipt', { timeout: 20000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'b03-kill-'))
  t.after(() => rmSync(root, { recursive: true }))
  const dir = join(root, 'site')
  initSite(dir)
  const { db } = openSite(dir)
  const request = preview(literal(sample(db)), 'replace')
  db.close()
  const first = await gateway(t, dir, 'kill')
  const owner = await connect(t, first, 'a', 'http')
  const confirmed = confirm(request, await owner('task.revise', request), replacement)
  assert.deepEqual(ledger(dir, 'before kill', 1), [5, 4, 0])
  await assert.rejects(owner('task.revise', confirmed), /fetch failed/)
  await first.close()
  const cut = JSON.parse(first.logs().trim().split('\n').at(-1)!)
  assert.deepEqual(cut, { visible: { v: 5, m: 4, r: 0 }, staged: { v: 6, m: 6, r: 0 } })
  const interrupted = first.logs().trim().split('\n').map(line=>JSON.parse(line))
    .filter(row=>row.phase==='confirm')
  assert.ok(interrupted.some(row=>row.stage==='auth'))
  assert.ok(!interrupted.some(row=>row.stage==='delivery'))
  console.log('SIGKILL before receipt', cut)
  const cold = await gateway(t, dir, 'retry')
  assert.deepEqual(ledger(dir, 'cold reopen after SIGKILL', 1), [5, 4, 0])
  const mcp = await connect(t, cold, 'a', 'mcp')
  const receipt = await mcp('task.revise', confirmed)
  assert.ok(receipt.ok && receipt.status === 'completed' && !receipt.replayed && receipt.resultRevision === 6)
  assert.equal(receipt.baseVersionId, request.baseVersionId)
  const cli = await connect(t, cold, 'a', 'cli')
  assert.deepEqual(await cli('task.revise', confirmed), { ...receipt, replayed: true })
  assert.deepEqual(ledger(dir, 'MCP confirmation and CLI replay after SIGKILL', 0), [6, 6, 1])
  await cold.close()
  assert.deepEqual(cold.events, [])
})

test('R12 · independent sessions keep all previews until the first commit', async t => {
  const root = mkdtempSync(join(tmpdir(),'b03-independent-'))
  const dir = join(root,'site')
  t.after(()=>rmSync(root,{recursive:true}))
  initSite(dir)
  const site = openSite(dir)
  const edit = sample(site.db)
  site.db.close()
  const a = await gateway(t,dir,'normal'), b = await gateway(t,dir,'normal')
  const owner = await connect(t,a,'a','http')
  const previews = await Promise.all(Array.from({ length:16 },async (_,i)=>{
    const token = randomBytes(32).toString('hex')
    success(await owner('session.open',{sessionDigest:digest(token)}))
    const text = '独立方案' + i
    const request = preview(literal({...edit,requestKey:randomUUID()},text),'replace')
    const result = await sessionCall('task.revise',request,token,i%2 ? a.url : b.url)
    return {token,text,decision:confirm(request,result,text)}
  }))
  assert.deepEqual(ledger(dir,'16 independent previews',16),[5,4,0])
  const results = await Promise.all(previews.map(async ({decision,token,text},i)=>{
    const query = {requestKey:decision.requestKey,taskId:edit.taskId}
    const result = await sessionCall('revision.status',query,token,i%2 ? b.url:a.url)
    assert.ok(result.ok && result.status==='ready')
    return {decision,token,text}
  }))
  const commits = await Promise.all(results.map(({decision,token},i)=>
    sessionCall('task.revise',decision,token,i%2 ? b.url:a.url)))
  const winner = commits.findIndex(r=>r.ok)
  const receipt = commits[winner]
  assert.ok(receipt?.ok && receipt.status==='completed' && !receipt.replayed)
  assert.equal(commits.filter(r=>!r.ok && r.error==='stale').length,15)
  const read = await owner('task.read',{taskId:edit.taskId})
  success(read)
  assert.equal(read.history[5]!.body,expected(previews[winner]!.text))
  assert.equal(read.history[5]!.receiptId,receipt.receiptId)
  console.log('independent V6',previews[winner]!.text,receipt.receiptId,commits.map(row=>row.ok?row.status:row.error))
  assert.deepEqual(ledger(dir,'16 independent decisions',15),[6,6,1])
  await Promise.all([a.close(), b.close()])
})

for (const cut of ['none', 'revoke', 'stale']) test('R20 · lost result after process restart with ' + cut, async t => {
  const root = mkdtempSync(join(tmpdir(), 'b03-unknown-'))
  const dir = join(root, 'site')
  t.after(() => rmSync(root, { recursive: true }))
  initSite(dir)
  const { db } = openSite(dir)
  const edit = { ...sample(db), instruction: casual }
  db.close()
  const first = await gateway(t, dir, 'unknown')
  const a = await connect(t, first, 'a', 'http')
  await authorize(a)
  const grant = await a('grant.issue', { ...edit, permission: 'revise', helper: 'writer', expiresAt: Date.now() + 600000 })
  success(grant)
  const exact = preview({ ...edit, grantId: grant.grantId }, 'rewrite')
  const writer = await connect(t, first, 'writer', 'http')
  const pending = await writer('task.revise', exact)
  assert.ok(pending.ok && pending.status === 'unknown')
  assert.deepEqual(ledger(dir, 'lost before restart', 1), [5, 4, 0])
  await first.close()
  assert.deepEqual(first.events, [{ operation: 'rewrite' }])
  const cold = await gateway(t, dir, 'retry')
  const owner = await connect(t, cold, 'a', 'http')
  if (cut === 'revoke') success(await owner('grant.revoke', { grantId: grant.grantId }))
  if (cut === 'stale') {
    const peer = preview(literal(edit, '新内容'), 'replace')
    const newer = confirm(peer, await owner('task.revise', peer), '新内容')
    const committed = await owner('task.revise', newer)
    assert.ok(committed.ok && committed.status === 'completed' && !committed.replayed)
  }
  const expectedStatus = cut === 'none' ? pending : failure(cut === 'revoke' ? 'forbidden' : 'stale')
  const cli = await connect(t, cold, 'writer', 'cli')
  const mcp = await connect(t, cold, 'writer', 'mcp')
  assert.deepEqual(await cli('task.revise', exact), expectedStatus)
  const query = { taskId: exact.taskId, requestKey: exact.requestKey, grantId: grant.grantId }
  assert.deepEqual(await mcp('revision.status', query), expectedStatus)
  assert.deepEqual(await mcp('task.revise', exact), expectedStatus)
  await cold.close()
  assert.deepEqual(cold.events, [])
  assert.deepEqual(ledger(dir, 'no second call', 1), cut === 'stale' ? [6, 6, 1] : [5, 4, 0])
})

for (const cut of ['receipt', 'revocation']) test('R15/R20 · cold owner approval followed by ' + cut, async t => {
  const root = mkdtempSync(join(tmpdir(), 'b03-approval-'))
  t.after(() => rmSync(root, { recursive: true }))
  const dir = join(root, 'site')
  initSite(dir)
  const { db } = openSite(dir)
  const edit = { ...sample(db), instruction: casual }
  db.close()
  const first = await gateway(t, dir, 'normal')
  const a = await connect(t, first, 'a', 'http')
  await authorize(a)
  const grant = await a('grant.issue', { ...edit, permission: 'revise', helper: 'writer', expiresAt: Date.now() + 600000 })
  success(grant)
  const request = preview({ ...edit, grantId: grant.grantId }, 'rewrite')
  const writer = await connect(t, first, 'writer', 'http')
  const decision = confirm(request, await writer('task.revise', request), undefined, 'model')
  const ref = { taskId: edit.taskId, grantId: grant.grantId, previewId: decision.previewId }
  assert.deepEqual(await writer('grant.preview', ref), failure('forbidden'))
  assert.deepEqual(ledger(dir, 'pending private candidate', 1), [5, 4, 0])
  await first.close()
  assert.deepEqual(first.events, [{ operation: 'rewrite' }])

  const review = await gateway(t, dir, cut === 'receipt' ? 'abort' : 'normal')
  const owner = await connect(t, review, 'a', 'cli')
  const delegate = await connect(t, review, 'writer', 'mcp')
  await approveRewrite(owner, delegate, decision, content, expected(simulated))
  assert.deepEqual(ledger(dir, 'owner approved without delivery', 1), [5, 4, 0])
  if (cut === 'receipt') assert.deepEqual(await delegate('task.revise', decision), failure('unavailable'))
  else success(await owner('grant.revoke', { grantId: grant.grantId }))
  await review.close()
  assert.deepEqual(review.events, cut === 'receipt' ? [{ v: 5, m: 4, r: 0 }] : [])
  assert.deepEqual(ledger(dir, 'cold approval before retry', 1), [5, 4, 0])

  const cold = await gateway(t, dir, 'retry')
  const cli = await connect(t, cold, 'writer', 'cli')
  const mcp = await connect(t, cold, 'writer', 'mcp')
  const result = await cli('task.revise', decision)
  if (cut === 'receipt') {
    assert.ok(result.ok && result.status === 'completed' && !result.replayed)
    assert.deepEqual(await mcp('task.revise', decision), { ...result, replayed: true })
    const read = await (await connect(t, cold, 'a', 'http'))('task.read', { taskId: edit.taskId })
    success(read)
    assert.equal(read.history[5]!.body, expected(simulated))
    assert.equal(read.history[5]!.versionId, result.versionId)
  } else {
    assert.deepEqual(result, failure('forbidden'))
    assert.deepEqual(await mcp('task.revise', decision), failure('forbidden'))
    assert.deepEqual(await mcp('revision.status', { taskId: edit.taskId, requestKey: edit.requestKey,
      grantId: grant.grantId }), failure('forbidden'))
  }
  await cold.close()
  assert.deepEqual(cold.events, [])
  assert.deepEqual(ledger(dir, 'no fresh generation'), cut === 'receipt' ? [6, 6, 1] : [5, 4, 0])
})
