import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test, type TestContext } from 'node:test'
import { failure, type ResponseFor } from '../packages/contracts/index.ts'
import { channels, connect, credential, success } from './driver.ts'
import { audit, delta } from './b042-audit.ts'
import { seed } from './b042-fixture.ts'
import { consent, continuedBody, preview } from './b041-fixture.ts'
import { launch } from './gateway.ts'

const gateway = 'draft-continuation'
async function prepare(t: TestContext, two = false) {
  const root = mkdtempSync(join(tmpdir(), 'b042-fault-'))
  const dir = join(root, 'site')
  t.after(() => rmSync(root, { recursive: true }))
  const data = seed(dir, 1)[0]!
  const inspect = () => audit(join(dir, 'site.sqlite'))
  const offering = await launch(t, dir, 'draft-preview', gateway)
  const client = await connect(t, offering, 'a', 'http')
  await consent(client)
  const initial = inspect()
  const edit = await preview(client, 'task.continue', data.edit, continuedBody)
  const competitor = two ? await preview(client, 'task.continue',
    { ...data.edit, requestKey: 'competitor' }, continuedBody) : undefined
  await offering.close()
  const before = delta(initial, inspect(), 0, two ? 2 : 1)
  return { ...data, edit, competitor, dir, before, inspect }
}

for (const mode of ['abort','kill','loss']) test('S16-A3 · ' + mode + ', independent observer, cold replay',
  { timeout: 20000 }, async t => {
    const { dir, edit, before, inspect, taskId, prefix, suffix } = await prepare(t)
    const first = await launch(t, dir, mode, gateway)
    const loss = mode === 'loss'
    const dropped = loss ? once(first.child, 'message') : undefined
    const response = fetch(first.url + '/api/v1/task.continue', { method: 'POST', headers: {
      Authorization: 'Bearer ' + credential(first, 'a'), 'Content-Type': 'application/json',
    }, body: JSON.stringify(edit) })
    if (mode === 'abort') {
      const http = await response
      assert.equal(http.status, 503)
      assert.deepEqual(await http.json(), failure('unavailable'))
    } else await assert.rejects(response, /fetch failed/)
    if (dropped) assert.deepEqual((await dropped)[0], { dropped: 200 })
    await first.close()
    if (!loss) {
      const cut = JSON.parse(first.log())
      assert.deepEqual(cut.visible, before.counts)
      assert.deepEqual(cut.staged, { actions: 3, messages: 14, versions: 11 })
    }
    const restarted = await launch(t, dir, 'retry', gateway)
    const cold = loss ? delta(before, inspect(), 1, 0) : delta(before, inspect(), 0)
    console.log(mode, loss ? '200 dropped at response.end' : first.log().trim(),
      'before', JSON.stringify(before.counts), 'cold', JSON.stringify(cold.counts))
    const cli = await connect(t, restarted, 'a', 'cli')
    const saved = await cli('task.continue', edit)
    assert.ok(saved.ok && saved.status === 'completed')
    if (loss) assert.equal(saved.receiptId, cold.writes[0]!.receiptId)
    await restarted.close()
    const final = await launch(t, dir, 'reopen', gateway)
    for (const channel of channels) {
      const client = await connect(t, final, 'a', channel)
      assert.deepEqual(await client('task.continue', edit), saved)
      const read = await client('task.read', { taskId })
      success(read)
      assert.equal(read.personalFinal?.versionId, edit.baseVersionId)
      assert.equal(read.history[5]!.body, prefix + '周五，一起开拍！' + suffix)
      const comparison: ResponseFor<'task.compare'> = await client('task.compare', { taskId,
        right: { versionId: saved.versionId, fileId: read.files[5]!.fileId } })
      assert.ok(comparison.ok && comparison.status === 'compared')
      assert.equal(comparison.left.number, 3)
      assert.equal(comparison.right.number, 6)
    }
    const after = delta(before, inspect(), 1, 0)
    assert.equal(after.writes[0]!.receiptId, saved.receiptId)
    console.log('after second restart, three channels', JSON.stringify(after.counts), saved.receiptId)
    await final.close()
  })

for (const mode of ['same','changed','compete','switch']) test('S16-A3 · synchronized two-process ' + mode,
  { timeout: 15000 }, async t => {
    const { dir, taskId, edit, competitor, versions, before, inspect } = await prepare(t, mode === 'compete')
    const servers = await Promise.all([launch(t, dir, 'barrier', gateway), launch(t, dir, 'barrier', gateway)])
    const file = (n: number) => ({ versionId: versions[n-1]!.versionId, fileId: versions[n-1]!.fileId })
    const bodies = [edit, mode === 'switch' ? { taskId, left: file(2), right: file(5) } :
      mode === 'same' ? edit : mode === 'changed' ? { ...edit, instruction: '把结尾改为『换句。』' } :
        competitor]
    const calls = servers.map((server, i) => {
      const ready = once(server.child, 'message')
      const action = mode === 'switch' && i === 1 ? 'task.compare' : 'task.continue'
      const req = request(server.url + '/api/v1/' + action, { method: 'POST', headers: {
        'Content-Type': 'application/json', Authorization: 'Bearer ' + credential(server, 'a'), 'X-Burst': '1',
      } })
      const response = once(req, 'response').then(async ([res]) => {
        let raw = ''
        for await (const chunk of res) raw += chunk
        return JSON.parse(raw)
      })
      req.flushHeaders()
      return { ready, submit: () => req.end(JSON.stringify(bodies[i])), response }
    })
    for (const call of calls) assert.equal((await call.ready)[0], 'ready')
    for (const call of calls) call.submit()
    const results = await Promise.all(calls.map(c => c.response))
    assert.equal(results.filter(r => r.ok && r.status === 'completed').length, mode === 'same' ? 2 : 1)
    if (mode === 'same') assert.deepEqual(results[0], results[1])
    else if (mode === 'switch') {
      assert.equal(results[1].status, 'compared')
      assert.equal(results[1].left.number, 2)
      assert.equal(results[1].right.number, 5)
      assert.equal(results[1].sourceNumber, 2)
    } else assert.deepEqual(results.find(r => !r.ok), failure(mode === 'changed' ? 'conflict' : 'stale'))
    const after = delta(before, inspect(), 1, 0)
    const winner = results.find(r => r.ok)
    assert.equal(after.writes[0]!.receiptId, winner.receiptId)
    console.log('barrier PIDs', servers.map(s => s.child.pid), mode, results.map(r => r.status ?? r.error), winner.receiptId)
    await Promise.all(servers.map(s => s.close()))
  })
