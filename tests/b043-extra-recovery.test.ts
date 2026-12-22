import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { call as sessionCall } from '../src/client.ts'
import { digest } from '../src/site.ts'
import { confirm, preview } from './confirm.ts'
import { casual, expected, phrase, replacement, sample, simulated } from './b03-fixture.ts'
import { channels, connect, success } from './driver.ts'
import { literal } from './b03-agent.ts'
import { protocolSite } from './protocol-site.ts'
import { fixture } from './fixture.ts'

function ledger(db: DatabaseSync) {
  const names = ['versions', 'files', 'messages', 'receipts', 'reviews', 'revisions', 'revision_jobs']
  return names.map(table => db.prepare('SELECT count(*) AS n FROM ' + table).get()!.n)
}

for (const channel of channels) test('S17-A6 · ' + channel + ' fresh legacy keys cannot publish, even with a complete selection', async t => {
  const site = await fixture(t)
  const edit = sample(site.db)
  const call = await connect(t, site, 'a', channel)
  const before = ledger(site.db)
  assert.deepEqual(before, [5, 5, 4, 0, 0, 0, 0])
  for (const instruction of ['改为周六，先不改了', '改为周六', casual]) {
    const result = await call('task.revise', { ...edit, instruction, requestKey: randomUUID() })
    console.log(process.cwd(), site.url, channel, 'task.revise', instruction,
      result.ok ? result.status : result.error, before, ledger(site.db))
    assert.deepEqual(ledger(site.db), before)
    assert.deepEqual(result, failure('clarify'))
  }
})

const unchanged = [5, 5, 4, 0, 0, 0, 0]
const saved = [6, 6, 6, 1, 0, 1, 0]
const cancelled = { version: 1, ok: true, status: 'cancelled' }
const denied = failure('forbidden')

for (const cut of ['revoke', 'expired grant', 'switch', 'advance']) {
  test('S17-A2 · ' + cut + ' after restricted MCP preview blocks HTTP and CLI confirmation', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
    const site = await fixture(t)
    const edit = literal(sample(site.db))
    const owner = await connect(t, site, 'a', 'http')
    const writer = await connect(t, site, 'writer', 'mcp')
    const grant = await owner('grant.issue', {
      ...edit, helper: 'writer', permission: 'revise', expiresAt: Date.now() + 10000,
    })
    success(grant)
    const request = preview({ ...edit, grantId: grant.grantId }, 'replace')
    const shown = await writer('task.revise', request)
    const confirmed = confirm(request, shown, undefined)
    for (const secret of [phrase, replacement, 'keep 3']) assert.ok(!JSON.stringify(shown).includes(secret))
    assert.deepEqual(ledger(site.db), unchanged)
    const other = await connect(t, site, 'b', 'http')
    for (const who of [other, owner]) {
      assert.deepEqual(await who('task.revise', request), denied)
      assert.deepEqual(await who('task.revise', confirmed), denied)
    }
    if (cut === 'revoke') success(await owner('grant.revoke', { grantId: grant.grantId }))
    if (cut === 'expired grant') t.mock.timers.tick(10001)
    if (cut === 'switch') {
      success(await owner('assistant.switch', { taskId: edit.taskId, helper: 'reader' }))
      success(await owner('assistant.switch', { taskId: edit.taskId, helper: 'writer' }))
    }
    if (cut === 'advance') {
      const peer = preview({ ...edit, requestKey: randomUUID(), instruction: '临时安排' }, 'replace')
      const next = confirm(peer, await owner('task.revise', peer), '临时安排')
      const record = await owner('task.revise', next)
      assert.ok(record.ok && record.status === 'completed' && record.resultRevision === 6)
    }
    for (const channel of channels) {
      const replay = await connect(t, site, 'writer', channel)
      assert.deepEqual(await replay('task.revise', confirmed), cut === 'advance' ? failure('stale') : denied)
      assert.deepEqual(await replay('task.revise', request), cut === 'advance' ? failure('stale') : denied)
    }
    assert.deepEqual(ledger(site.db), cut === 'advance' ? saved : unchanged)
    const read = await owner('task.read', { taskId: edit.taskId })
    success(read)
    if (cut === 'advance') assert.equal(read.history[5]!.body, expected('临时安排'))
    console.log(site.url, 'restricted MCP preview →', cut, '→ HTTP, CLI, MCP', ledger(site.db))
  })
}

test('S17-A2 · expired preview and logged-out session cannot be transferred to a new session', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const site = await fixture(t)
  const edit = literal(sample(site.db))
  const owner = await connect(t, site, 'a', 'http')
  const request = preview(edit, 'replace')
  const shown = await owner('task.revise', request)
  const expired = confirm(request, shown, replacement)
  assert.ok(shown.ok && shown.status === 'preview')
  t.mock.timers.tick(shown.expiresAt - Date.now() + 1)
  assert.deepEqual(await owner('task.revise', expired), failure('clarify'))
  const token = randomBytes(32).toString('hex')
  success(await owner('session.open', { sessionDigest: digest(token) }))
  const fresh = { ...request, requestKey: randomUUID() }
  const next = confirm(fresh, await sessionCall('task.revise', fresh, token, site.url), replacement)
  success(await sessionCall('session.logout', {}, token, site.url))
  assert.deepEqual(await sessionCall('task.revise', next, token, site.url), failure('unauthenticated'))
  const newToken = randomBytes(32).toString('hex')
  success(await owner('session.open', { sessionDigest: digest(newToken) }))
  const rejected = await sessionCall('task.revise', next, newToken, site.url)
  assert.deepEqual(rejected, denied)
  assert.deepEqual(ledger(site.db), unchanged)
})

test('S17-A2 · switching away and back invalidates the owner’s preview', async t => {
  const site = await fixture(t)
  const request = preview(literal(sample(site.db)), 'replace')
  const owner = await connect(t, site, 'a', 'http')
  const next = confirm(request, await owner('task.revise', request), replacement)
  for (const helper of ['reader', 'writer']) success(await owner('assistant.switch', { taskId: request.taskId, helper }))
  assert.deepEqual(await owner('task.revise', next), denied)
  assert.deepEqual(ledger(site.db), unchanged)
})

test('S17-A3 · cancel across channels before generation returns, discard late answer and never publish', { timeout: 10000 }, async t => {
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
  let calls = 0
  const site = await protocolSite(t, async () => {
    calls++
    entered.resolve()
    await release.promise
    return { replacement: simulated }
  })
  const request = preview({ ...sample(site.db), instruction: casual }, 'rewrite')
  const owner = await connect(t, site, 'a', 'http')
  const peer = await connect(t, site, 'a', 'mcp')
  const pending = owner('task.revise', request)
  try {
    await Promise.race([entered.promise, pending.then(() => assert.fail('model did not pause'))])
    assert.deepEqual(await peer('task.revise', { ...request, phase: 'cancel' }), cancelled)
  } finally { release.resolve() }
  const late = await pending
  assert.deepEqual(late, failure('clarify'))
  const retry = await owner('task.revise', request)
  assert.deepEqual(retry, failure('clarify'))
  assert.equal(calls, 1)
  assert.deepEqual(ledger(site.db), [5, 5, 4, 0, 0, 0, 1])
  assert.equal(site.db.prepare('SELECT replacement FROM revision_jobs').get()!.replacement, null)
  assert.equal(site.db.prepare('SELECT value_digest FROM revision_previews').get()!.value_digest, null)
})

test('S17-A3 · cancellation wins over late confirms and retries on every channel', async t => {
  const site = await fixture(t)
  const request = preview(literal(sample(site.db)), 'replace')
  const owner = await connect(t, site, 'a', 'http')
  const shown = await owner('task.revise', request)
  const next = confirm(request, shown, replacement)
  const cli = await connect(t, site, 'a', 'cli')
  assert.deepEqual(await cli('task.revise', { ...next, phase: 'cancel' }), cancelled)
  for (const channel of channels) {
    const peer = await connect(t, site, 'a', channel)
    assert.deepEqual(await peer('task.revise', next), failure('clarify'))
    assert.deepEqual(await peer('task.revise', { ...next, phase: 'cancel' }), cancelled)
  }
  assert.deepEqual(ledger(site.db), unchanged)
  assert.equal(site.db.prepare('SELECT value_digest FROM revision_previews').get()!.value_digest, null)
})
