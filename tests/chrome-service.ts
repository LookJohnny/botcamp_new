import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import type { Page } from 'playwright'

// Invalidate just this browser's synthetic session before the real request reaches the service.
export async function revokeBefore(page: Page, url: string, operation: string) {
  await page.route(url + '/api/v1/' + operation, async route => {
    const response = await page.request.post(url + '/api/v1/session.logout', {
      data: {}, headers: { Authorization: route.request().headers().authorization! },
    })
    assert.equal(response.status(), 200)
    await route.continue()
  }, { times: 1 })
}

export async function launch(dir: string, { pauseContinuation = false, explicitReview = false } = {}) {
  const child = spawn(process.execPath, ['--import', './tests/b041-observer.ts', 'src/server.ts'], {
    env: { BC_DATA: dir, PORT: '0', BC_CONTINUE_READONLY: pauseContinuation ? '1' : undefined,
      BC_REVIEW_EXPLICIT_ONLY: explicitReview ? '1' : undefined },
  })
  let outbound = ''
  child.stderr.on('data', bytes => { outbound += bytes })
  const exit = once(child, 'exit')
  const [line] = await Promise.race([once(child.stdout, 'data'), exit.then(() => { throw Error('startup') })])
  const url = String(line).trim()
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
  return { dir, url, async stop() {
    if (child.exitCode !== null) return
    child.kill('SIGTERM')
    assert.equal((await exit)[0], 0)
    assert.equal(outbound, 'observing\n')
    console.log('S15-R01 service observer: 0 outgoing net.client.socket / http.client.request.start / undici:request:create')
  } }
}
