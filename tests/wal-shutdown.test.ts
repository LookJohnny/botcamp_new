import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createConnection, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { digest } from '../src/site.ts'
import { ledger, storage } from './wal-legacy-storage.ts'
import { seed } from './b041-fixture.ts'
import { launch } from './chrome-service.ts'
import { connect, credential } from './driver.ts'

for (const signal of ['SIGTERM', 'SIGINT'] as const) test(
  'WAL ' + signal + ' drains accepted keep-alive reviews, rejects further writes and exits',
  { timeout: 15000 }, async t => {
    const root = mkdtempSync(join(tmpdir(), 'bc-wal-shutdown-'))
    const dir = join(root, 'site')
    t.after(() => rmSync(root, { recursive: true }))
    const { taskId, versions } = seed(dir, 1)[0]!
    const { versionId, fileId } = versions[2]!
    assert.deepEqual(storage(dir), { mode: 'wal', schema: 10 })
    // Use the production server, shutdown handling and subprocess protocol.
    // This synthetic executable accepts only a review and has no network code.
    const executable = join(root, 'review-fixture.cjs')
    writeFileSync(executable, `#!${process.execPath}
      const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'))
      if (input.operation !== 'review' || input.materials.length) process.exit(1)
      process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: false,
        structured_output: { outcome: 'unverified', answer: '本次没有指定资料，未核实。', citations: [] } }))
    `, { mode: 0o700, flag: 'wx' })
    const child = spawn(process.execPath, ['src/server.ts'], { env: {
      BC_DATA: dir, PORT: '0', BC_AGENT_CLAUDE: executable, BC_AGENT_CLAUDE_AUTH_HELPER: '/usr/bin/false', TMPDIR: root,
    } })
    const exit = once(child, 'exit')
    const sockets: Socket[] = []
    try {
      const [line] = await Promise.race([once(child.stdout, 'data'), exit.then(() => { throw Error('startup') })])
      const url = String(line).trim()
      assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
      const owner = await connect(t, { dir, url }, 'a', 'http')
      const info = await owner('agent.info')
      assert.ok(info.ok && info.available && info.agentId && !info.enabled)
      const authorized = await owner('agent.configure', { enabled: true, agentId: info.agentId })
      assert.ok(authorized.ok && authorized.enabled)
      const source = await owner('task.read', { taskId })
      assert.ok(source.ok)
      const body = source.history[2]!.body
      const focus = '镜头 3，出发！'
      const offset = body.indexOf(focus)
      assert.ok(offset >= 0)
      const common = { taskId, versionId, fileId, focus, question: '请核对片场计划。', materialIds: [] }
      const ask = { ...common, requestKey: 'selection',
        scope: { kind: 'selection', start: offset, end: offset + focus.length, excerpt: focus } }
      const whole = { ...common, requestKey: 'whole', scope: { kind: 'whole', bodyDigest: digest(body) } }
      // Capture the baseline after the native adapter acknowledges the
      // initial generation, independently of this pair of review requests.
      for (;;) {
        const status = await owner('device.status')
        assert(status.ok)
        if (status.confirmedAt!==null) break
        await delay(50)
      }
      const before = ledger(dir)
      const { hostname: host, port } = new URL(url)
      const dial = () => {
        const socket = createConnection({ host, port: Number(port) })
        sockets.push(socket)
        return socket
      }
      const header = (body: string) => 'POST /api/v1/task.review HTTP/1.1\r\nHost: ' + host + ':' + port +
        '\r\nAuthorization: Bearer ' + credential({ dir, url }, 'a') + '\r\nContent-Type: application/json' +
        '\r\nConnection: keep-alive\r\nContent-Length: ' + Buffer.byteLength(body) + '\r\n'
      const unused = dial()
      await once(unused, 'connect')
      const requests = await Promise.all([ask, whole].map(async input => {
        const socket = dial()
        const payload = JSON.stringify(input)
        let response = ''
        socket.setEncoding('utf8').on('data', data => { response += data })
        const accepted = once(socket, 'data')
        socket.write(header(payload) + 'Expect: 100-continue\r\n\r\n')
        await accepted
        assert.match(response, /^HTTP\/1\.1 100 Continue/)
        return { socket, payload, response: () => response }
      }))
      // The preconnect closing is our barrier: both requests were accepted before the
      // signal, but the second request on either connection cannot have been.
      const released = once(unused, 'close', { signal: AbortSignal.timeout(3000) })
      const closed = requests.map(({ socket }) => once(socket, 'close'))
      const start = Date.now()
      child.kill(signal)
      await released
      assert.equal(unused.bytesWritten, 0)
      const next = (requestKey: string) => {
        const late = JSON.stringify({ ...ask, requestKey })
        return header(late) + '\r\n' + late
      }
      const pipelined = requests[0]!, reused = requests[1]!
      // Try pipelining before the first response, and reuse after a 200 on the other socket.
      pipelined.socket.write(pipelined.payload + next('pipelined'))
      reused.socket.once('data', () => {
        if (/Connection: keep-alive/i.test(reused.response())) reused.socket.write(next('reused'))
      })
      reused.socket.write(reused.payload)
      const [[code, reason]] = await Promise.all([exit, ...closed])
      const elapsed = Date.now() - start
      const accepted = requests.map(r => r.response().match(/HTTP\/1\.1 200 /g)?.length ?? 0)
      console.log(signal, 'exit', code, reason, elapsed, 'ms, 200 responses per socket', accepted)
      assert.equal(code, 0)
      assert.equal(reason, null)
      assert.deepEqual(accepted, [1, 1])
      assert.ok(elapsed < 3000, 'drain waited for keep-alive timeout')
      for (const r of requests) assert.match(r.response(), /\r\nConnection: close\r\n/i)
      const after = ledger(dir)
      const changes = Object.fromEntries(Object.keys(after.counts).map(key =>
        [key, after.counts[key]! - before.counts[key]!]).filter(([, delta]) => delta))
      assert.deepEqual(changes, { agent_calls: 2, device_leases: 2, device_events: 6, reviews: 2, messages: 4, receipts: 2 })
      for (const [name, hash] of Object.entries(before.hashes)) {
        if (!Object.hasOwn(changes, name)) assert.equal(after.hashes[name], hash, name)
      }
      assert.deepEqual(storage(dir), { mode: 'wal', schema: 10 })
      const cold = await launch(dir)
      try {
        const replay = await connect(t, cold, 'a', 'http')
        for (const [i, input] of [ask, whole].entries()) {
          const result = await replay('task.review', input)
          assert.ok(result.ok && result.status === 'reviewed' && result.replayed)
          assert.equal(result.versionId, versionId)
          assert.equal(result.outcome, 'unverified')
          assert.deepEqual(result.scope, input.scope)
          assert.equal(result.method, '用户授权助手')
          const response = requests[i]!.response()
          assert.ok(response.includes(result.receiptId) && response.includes(result.reviewId))
          assert.match(response, /"replayed":false/)
        }
        assert.deepEqual(ledger(dir), after)
        console.log(signal, 'WAL, +2 reviews, +4 messages, +2 receipts, no new versions, both cold replays unchanged')
      } finally { await cold.stop() }
    } finally {
      for (const socket of sockets) socket.destroy()
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
      await exit
    }
  })

test('WAL shutdown releases idle keep-alive and incomplete headers without waiting for a client FIN',
  { timeout: 10000 }, async t => {
    const root = mkdtempSync(join(tmpdir(), 'bc-wal-idle-'))
    const dir = join(root, 'site')
    t.after(() => rmSync(root, { recursive: true }))
    seed(dir, 1)
    const site = await launch(dir)
    const { hostname: host, port } = new URL(site.url)
    const partial = createConnection({ host, port: Number(port) })
    const idle = createConnection({ host, port: Number(port) })
    let stopped: Promise<void> | undefined
    try {
      partial.write('POST /api/v1/task.review HTTP/1.1\r\nHost: ')
      const response = once(idle, 'data')
      idle.write('GET /api/v1/health HTTP/1.1\r\nHost: ' + host + ':' + port + '\r\nConnection: keep-alive\r\n\r\n')
      assert.match(String((await response)[0]), /^HTTP\/1\.1 200 /)
      const signal = AbortSignal.timeout(3000)
      const closed = [idle, partial].map(socket => once(socket, 'close', { signal }))
      stopped = site.stop()
      await Promise.all([stopped, ...closed])
    } finally {
      idle.destroy()
      partial.destroy()
      await (stopped ?? site.stop())
    }
  })
