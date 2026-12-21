import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createConnection, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { audit, delta } from './b043-audit.ts'
import { seed } from './b043-fixture.ts'
import { launch } from './chrome-service.ts'
import { connect, credential } from './driver.ts'

for (const signal of ['SIGTERM', 'SIGINT'] as const) test(
  'WAL ' + signal + ' drains accepted keep-alive reviews, rejects further writes and exits',
  { timeout: 15000 }, async t => {
    const root = mkdtempSync(join(tmpdir(), 'bc-wal-shutdown-'))
    const dir = join(root, 'site')
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const { ask, whole } = seed(dir, 1)[0]!
    const file = join(dir, 'site.sqlite')
    const before = audit(file)
    assert.equal(before.journalMode, 'wal')

    const child = spawn(process.execPath, ['src/server.ts'], { env: { BC_DATA: dir, PORT: '0' } })
    const exit = once(child, 'exit')
    const sockets: Socket[] = []
    try {
      const [line] = await Promise.race([once(child.stdout, 'data'), exit.then(() => { throw Error('startup') })])
      const url = String(line).trim()
      assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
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
      const after = delta(before, audit(file, before), 2)
      const cold = await launch(dir)
      try {
        const replay = await connect(t, cold, 'a', 'http')
        for (const [i, input] of [ask, whole].entries()) {
          const result = await replay('task.review', input)
          assert.ok(result.ok && result.status === 'reviewed' && result.replayed)
          const response = requests[i]!.response()
          assert.ok(response.includes(result.receiptId) && response.includes(result.reviewId))
          assert.match(response, /"replayed":false/)
        }
        assert.deepEqual(audit(file, before), after)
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
    t.after(() => rmSync(root, { recursive: true, force: true }))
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
