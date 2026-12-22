import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { type TestContext } from 'node:test'

export async function launch(t: TestContext, dir: string, mode: string, audit = 'delivery', cwd?: string) {
  const child = fork('tests/b041-gateway.ts', [], { cwd, env: { BC_DATA: dir, MODE: mode, BC_AUDIT: audit }, silent: true })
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
