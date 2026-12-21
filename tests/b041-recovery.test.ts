import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test, type TestContext } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { connect, credential, success } from './driver.ts'
import { audit } from './b041-audit.ts'
import { seed } from './b041-fixture.ts'

function prepare(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'b041-fault-'))
  const dir = join(root, 'site')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const { taskId, versions } = seed(dir, 1)[0]!
  const versionId = versions[2]!.versionId
  const mark = { taskId, versionId, requestKey: 'mark', instruction: '第三版定稿', expectedGeneration: 0 }
  const trim = { taskId, versionId, requestKey: 'trim', instruction: '再短一点' }
  const other = { ...mark, versionId: versions[1]!.versionId, instruction: '第二版定稿' }
  const inspect = () => audit(join(dir, 'site.sqlite'))
  const before = inspect()
  const check = (choices: number, edits: number) => {
    const now = inspect()
    const delta = Object.fromEntries(Object.entries(now.counts).map(([k, v]) => [k, v - before.counts[k]!]))
    console.log('independent ledger Δ', JSON.stringify(delta))
    assert.deepEqual(Object.fromEntries(Object.entries(delta).filter(([, n]) => n)), choices + edits ? {
      draft_actions: choices + edits, messages: 2 * (choices + edits),
      receipts: choices + edits, ...(edits && { files: edits, progress: edits, versions: edits }),
    } : {})
    assert.deepEqual(now.versions.filter(v => Number(v.number) <= 3), before.versions)
    return now
  }
  return { dir, taskId, mark, trim, other, check, before }
}

async function launch(t: TestContext, dir: string, mode: string) {
  const child = fork('tests/b041-gateway.ts', [], { env: { BC_DATA: dir, MODE: mode }, silent: true })
  let log = ''
  child.stderr!.on('data', data => { log += data })
  const closed = once(child, 'exit')
  const close = async () => {
    if (child.connected) child.disconnect()
    const [code, signal] = await closed
    if (mode === 'kill') assert.equal(signal, 'SIGKILL')
    else assert.equal(code, 0, log)
  }
  t.after(close)
  const [url] = await Promise.race([once(child, 'message'), closed.then(() => { throw Error('server exited: ' + log) })])
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
  return { dir, url: String(url), child, close, log: () => log }
}

for (const operation of ['task.finalize', 'task.shorten'] as const) for (const mode of ['abort','kill','loss']) {
  test('S15-A3 · ' + operation + ' ' + mode + ', cold recovery and cross-channel replay', { timeout: 20000 }, async t => {
    const { dir, before, mark, trim, check } = prepare(t)
    const choice = operation === 'task.finalize'
    const body = choice ? mark : trim
    const first = await launch(t, dir, mode)
    const loss = mode === 'loss'
    const dropped = loss ? once(first.child, 'message') : undefined
    const response = fetch(first.url + '/api/v1/' + operation, { method: 'POST', headers: {
      Authorization: 'Bearer ' + credential(first, 'a'), 'Content-Type': 'application/json' },
      body: JSON.stringify(body) })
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
      assert.deepEqual(cut.staged, { actions: 1, messages: 8, versions: choice ? 6 : 7 })
    }
    console.log(operation, mode, loss ? '200 lost before response' : first.log().trim(), 'baseline', JSON.stringify(before.counts))
    const restarted = await launch(t, dir, 'retry')
    const prior = check(Number(loss && choice), Number(loss && !choice))
    const cli = await connect(t, restarted, 'a', 'cli')
    const saved = await cli(operation, body)
    assert.ok(saved.ok && saved.status === 'completed')
    if (loss) assert.equal(saved.receiptId, prior.actions[0]!.receipt)
    const mcp = await connect(t, restarted, 'a', 'mcp')
    assert.deepEqual(await mcp(operation, body), saved)
    const after = check(Number(choice), Number(!choice))
    assert.equal(after.actions[0]!.receipt, saved.receiptId)
    assert.equal(after.actions[0]!.version, saved.versionId)
    const read = await mcp('task.read', { taskId: mark.taskId })
    success(read)
    assert.equal(read.personalFinal?.number, choice ? 3 : undefined)
    assert.equal(read.history.length, choice ? 3 : 4)
    console.log('CLI=MCP', saved)
    await restarted.close()
  })
}

for (const mode of ['same','changed','compete','interleave','same-shortening']) {
  test('S15-A3 · synchronized two-process ' + mode, { timeout: 15000 }, async t => {
    const { dir, taskId, mark, trim, other, check } = prepare(t)
    const servers = await Promise.all([launch(t, dir, 'barrier'), launch(t, dir, 'barrier')])
    const sameEdit = mode === 'same-shortening'
    const interleave = mode === 'interleave'
    const bodies = [sameEdit ? trim : mark, interleave || sameEdit ? trim :
      mode === 'same' ? mark : { ...other, requestKey: mode === 'compete' ? 'competing' : mark.requestKey }]
    // Both processes must have accepted headers and be waiting for the body
    // before either caller is allowed to finish its request.
    const calls = servers.map((server, i) => {
      const body = bodies[i]!
      const operation = 'expectedGeneration' in body ? 'task.finalize' : 'task.shorten'
      const ready = once(server.child, 'message')
      const req = request(server.url + '/api/v1/' + operation, { method: 'POST', headers: {
        'Content-Type': 'application/json', Authorization: 'Bearer ' + credential(server, 'a'), 'X-Burst': '1',
      } })
      const response = once(req, 'response').then(async ([res]) => {
        let raw = ''
        for await (const chunk of res) raw += chunk
        return JSON.parse(raw)
      })
      req.flushHeaders()
      return { ready, submit: () => req.end(JSON.stringify(body)), response }
    })
    for (const call of calls) assert.equal((await call.ready)[0], 'ready')
    for (const call of calls) call.submit()
    const results = await Promise.all(calls.map(c => c.response))
    const conflicts = mode === 'compete' || mode === 'changed'
    assert.equal(results.filter(r => r.ok && r.status === 'completed').length, conflicts ? 1 : 2)
    if (conflicts) assert.deepEqual(results.find(r => !r.ok), failure('conflict'))
    if (sameEdit || mode === 'same') assert.deepEqual(results[0], results[1])
    const after = check(Number(!sameEdit), Number(interleave || sameEdit))
    const winner = results.find(r => r.ok)
    if (!sameEdit) assert.equal(after.choices[taskId]!.versionId, winner.versionId)
    if (sameEdit || interleave) assert.equal(after.versions.find(v => v.number === 4)!.base, mark.versionId)
    console.log('barrier PIDs', servers.map(s => s.child.pid), mode, results)
    await Promise.all(servers.map(s => s.close()))
  })
}
