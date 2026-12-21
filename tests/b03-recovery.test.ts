import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { initSite, openSite } from '../src/site.ts'
import { connect, credential, success } from './driver.ts'
import { casual, expected, replacement, sample, simulated } from './b03-fixture.ts'

async function gateway(context: TestContext, dir: string, mode: string) {
  const child = fork('tests/b03-gateway.ts', [], { env: { BC_DATA: dir, MODE: mode }, silent: true })
  const events: unknown[] = []
  let log = ''
  child.stderr!.on('data', data => { log += data })
  child.stdout!.on('data', data => { log += data })
  const close = async () => {
    if (!child.connected) return
    const exit = once(child, 'exit')
    child.disconnect()
    assert.equal((await exit)[0], 0)
  }
  context.after(close)
  const [url] = await Promise.race([once(child, 'message'), once(child, 'exit').then(() => { throw Error('startup') })])
  child.on('message', event => events.push(event))
  return { url: String(url), dir, events, close, child, logs: () => log }
}

function ledger(dir: string, stage: string) {
  const db = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true, timeout: 5000 })
  try {
    db.exec('BEGIN')
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all()
    const counts = Object.fromEntries(tables.map(({ name }) => [name, db.prepare('SELECT COUNT(*) n FROM ' + name).get()!.n]))
    console.log(stage, JSON.stringify(counts))
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    return [counts.versions, counts.messages, counts.receipts]
  } finally { db.close() }
}

for (const mode of ['abort', 'loss']) test(mode === 'abort' ?
  'R18/R26 SQLite · abort final receipt after two messages and V6' :
  'R19/R26 SQLite · drop response after commit before first byte', { timeout: 20000 }, async context => {
  const root = mkdtempSync(join(tmpdir(), 'b03-'))
  context.after(() => rmSync(root, { recursive: true, force: true }))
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
  const response = fetch(first.url + '/api/v1/task.revise', { method: 'POST', headers: {
    Authorization: 'Bearer ' + credential(first, 'a'), 'Content-Type': 'application/json',
  }, body: JSON.stringify(edit) })
  if (loss) await assert.rejects(response, /fetch failed/)
  else assert.equal((await response).status, 503)
  await first.close()
  console.log(mode, first.events)
  const other = await gateway(context, dir, 'retry')
  assert.deepEqual(ledger(dir, 'cold reopen'), loss ? after : before)
  if (loss) {
    assert.equal(first.events.length, 2)
    assert.deepEqual(first.events[1], { dropped: 200 })
  } else assert.deepEqual(first.events, [{ v: 5, m: 4, r: 0 }])
  const cli = await connect(context, other, 'a', 'cli')
  const receipt = await cli('task.revise', edit)
  success(receipt)
  assert.equal(receipt.status, 'completed')
  if (receipt.status !== 'completed') throw Error('missing receipt')
  assert.equal(receipt.replayed, loss)
  const read = await cli('task.read', { taskId: edit.taskId })
  success(read)
  const last = read.history[5]!
  assert.ok('baseVersionId' in last)
  assert.equal(last.baseVersionId, edit.baseVersionId)
  assert.equal(last.body, expected(loss ? simulated : replacement))
  assert.equal(last.receiptId, receipt.receiptId)
  assert.deepEqual(ledger(dir, 'after CLI retry'), after)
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
  assert.equal(rows[0].category, loss ? 'claimed' : 'unavailable')
  if (loss) {
    assert.ok(rows.some(row => row.category === 'disconnected'))
    assert.equal(rows.at(-1).stage, 'replay')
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
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const servers = await Promise.all([gateway(t, dir, 'pause'), gateway(t, dir, 'pause')])
    try {
      const [a, b] = await Promise.all(servers.map(server => connect(t, server, 'a', 'http')))
      const model = mode === 'same' || mode === 'observer-error'
      if (model) edit.instruction = casual
      const paused = model ? Promise.race(servers.map(s => once(s.child, 'message'))) : undefined
      const attempts = Array.from({ length: 16 }, (_, i) => (i % 2 ? a! : b!)('task.revise', {
        ...edit, requestKey: mode === 'different' ? randomUUID() : edit.requestKey,
        instruction: model || i % 2 ? edit.instruction : '改为另一句',
      }))
      if (model) {
        const observationError = Error('observer cut')
        async function observe() {
          await paused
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
      const responses = await Promise.all(attempts)
      const ids = new Set<string>()
      let rejected = 0
      for (const response of responses) {
        if (!response.ok) {
          assert.equal(response.error, mode === 'different' ? 'stale' : 'conflict')
          rejected++
        } else if (response.status === 'completed') ids.add(response.receiptId)
        else assert.ok(model && response.status === 'processing')
      }
      assert.equal(ids.size, 1)
      assert.equal(rejected, mode === 'different' ? 15 : model ? 0 : 8)
      if (model) for (const client of [a!, b!]) {
        const retry = await client('task.revise', edit)
        assert.ok(retry.ok && retry.status === 'completed' && retry.replayed && ids.has(retry.receiptId))
      }
      assert.equal(servers.flatMap(s => s.events).length, model ? 1 : 0)
      console.log(mode, '16 requests, rejected', rejected, 'calls', servers.flatMap(s => s.events), 'receipts', ids)
      assert.deepEqual(ledger(dir, 'after competition'), [6,6,1])
    } finally {
      await Promise.all(servers.map(s => s.close()))
      for (const server of servers) assert.equal(server.child.exitCode, 0)
    }
  })
