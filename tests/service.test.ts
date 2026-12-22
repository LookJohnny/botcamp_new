import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { fixture } from './fixture.ts'
import { channels, connect, counts, credential, success } from './driver.ts'
import { assistedSite, literal, organized, source as material } from './b02-agent.ts'

const denied = failure('forbidden')
const expiry = () => Date.now() + 60000
const changed = { ...material, text: '换一句' }

test('T01/T02 · real service, provenance and repeat reads', async context => {
  const site = await assistedSite(context)
  const owner = await connect(context, site, 'a', 'http')
  assert.deepEqual(await owner('task.list'), { version: 1, ok: true, tasks: [] })
  const archive = await owner('task.submit', material)
  success(archive)
  const target = { taskId: archive.taskId }
  const read = await owner('task.read', target)
  success(read)
  assert.equal(read.taskId, archive.taskId)
  assert.deepEqual(read.message, { messageId: archive.messageId, text: material.text })
  assert.equal(read.receiptId, archive.receiptId)
  assert.equal(read.title, organized.title)
  assert.deepEqual(read.history, [{ number: 1, versionId: archive.versionId, method: '用户授权助手',
    sourceId: archive.messageId, body: organized.body }])
  assert.deepEqual(site.received, [{ operation: 'organize', text: material.text }])
  assert.deepEqual(await owner('task.read', target), read)
  counts(site.db, 1)
})

test('T03 · HTTP / CLI / MCP equivalent success, fields, errors and effects', async context => {
  const projections = []
  for (const channel of channels) {
    const site = await assistedSite(context, channel)
    const owner = await connect(context, site, 'a', channel)
    const reader = await connect(context, site, 'reader', channel)
    const deniedHelper = await connect(context, site, 'none', channel)
    const submission = await owner('task.submit', material)
    success(submission)
    const target = { taskId: submission.taskId }
    const read = await owner('task.read', target)
    success(read)
    assert.equal(read.receiptId, submission.receiptId)
    assert.equal(read.message.messageId, submission.messageId)
    assert.equal(read.history[0].sourceId, submission.messageId)
    assert.equal(read.history[0].versionId, submission.versionId)
    const grant = await owner('grant.issue', { ...target, permission: 'read', helper: 'reader', expiresAt: expiry() })
    success(grant)
    const scoped = await reader('task.read', target)
    const { receiptId, ...projection } = read
    assert.deepEqual(scoped, projection)
    assert.deepEqual(await reader('task.submit', material), denied)
    assert.deepEqual(await deniedHelper('task.read', target), denied)
    assert.deepEqual(await owner('task.submit', changed), failure('conflict'))
    assert.deepEqual(await owner('task.submit', { ...material, actor: 'a' }), failure('invalid'))
    success(await owner('grant.revoke', { grantId: grant.grantId }))
    assert.deepEqual(await reader('task.read', target), denied)
    assert.equal(read.history[0].body, organized.body)
    assert.deepEqual(site.received, [{ operation: 'organize', text: material.text }])
    const normalized = JSON.stringify({ submission, read, scoped })
      .replaceAll(submission.taskId, 'TASK').replaceAll(submission.versionId, 'VERSION')
      .replaceAll(submission.messageId, 'MESSAGE').replaceAll(receiptId!, 'RECEIPT')
      .replaceAll(read.files[0]!.fileId, 'FILE').replaceAll(read.files[0]!.noteId, 'NOTE')
      .replaceAll(String(read.createdAt), 'TIME')
    projections.push(normalized)
    console.log('T03', channel, 'success / read projection / forbidden / conflict / invalid / revoked')
    counts(site.db, 1)
  }
  assert.equal(new Set(projections).size, 1)
})

test('T04/T05 · sequential and concurrent cross-entry retries, changed body/target/principal', async context => {
  const site = await fixture(context)
  const callers = await Promise.all(channels.map(channel => connect(context, site, 'a', channel)))
  const attempts = await Promise.all(callers.flatMap(call => [call('task.submit', literal), call('task.submit', literal)]))
  const initial = attempts[0]!
  success(initial)
  for (const attempt of attempts) assert.deepEqual(attempt, initial)
  for (const call of callers) assert.deepEqual(await call('task.submit', literal), initial)
  const owner = callers[0]!
  assert.deepEqual(await owner('task.submit', { ...literal, text: changed.text }), failure('conflict'))
  assert.deepEqual(await owner('task.submit', { ...material, taskId: randomUUID(), grantId: randomUUID() }), denied)
  const other = await connect(context, site, 'b', 'http')
  assert.deepEqual(await other('task.read', { taskId: initial.taskId }), denied)
  const saved = await owner('task.read', { taskId: initial.taskId })
  success(saved)
  assert.equal(saved.message.text, literal.text)
  assert.equal(saved.history[0].body, literal.text)
  assert.equal(saved.history[0].method, '原样保存')
  assert.equal(site.db.prepare('SELECT count(*) AS n FROM agent_calls').get()?.n, 0)
  counts(site.db, 1)
  const second = await other('task.submit', literal)
  success(second)
  assert.notEqual(second.receiptId, initial.receiptId)
  assert.notEqual(second.taskId, initial.taskId)
  console.log('T04 6 concurrent + 3 sequential; T05 different owner has independent result')
  counts(site.db, 2)
})

test('T04 · one in-flight organization across HTTP, CLI and MCP, then one recoverable receipt', async context => {
  const arrived = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const site = await assistedSite(context, 'http', () => {
    arrived.resolve()
    return release.promise
  })
  const clients = await Promise.all(channels.map(channel => connect(context, site, 'a', channel)))
  const first = clients[0]!('task.submit', material)
  try {
    await Promise.race([arrived.promise, first.then(() => assert.fail('No pending organization'))])
    for (const client of clients) {
      assert.deepEqual(await client('task.submit', material), failure('unknown'))
      assert.deepEqual(await client('task.submit', changed), failure('conflict'))
      assert.deepEqual(await client('task.submit', literal), failure('conflict'))
    }
    counts(site.db, 0)
  } finally {
    release.resolve()
  }
  const delivered = await first
  success(delivered)
  for (const client of clients) assert.deepEqual(await client('task.submit', material), delivered)
  assert.deepEqual(site.received, [{ operation: 'organize', text: material.text }])
  counts(site.db, 1)
})

test('T06 · unauthorized, forged and foreign-site requests reveal nothing', async context => {
  const site = await assistedSite(context)
  const foreign = await fixture(context)
  const owner = await connect(context, site, 'a', 'http')
  const submitted = await owner('task.submit', material)
  success(submitted)
  const target = { taskId: submitted.taskId }
  for (const actor of ['b', 'none'] as const) {
    for (const channel of channels) {
      const call = await connect(context, site, actor, channel)
      assert.deepEqual(await call('task.read', target), denied)
      assert.deepEqual(await call('task.read', { taskId: randomUUID() }), denied)
      assert.deepEqual(await call('task.read', { ...target, actor: 'a' }), failure('invalid'))
      assert.deepEqual(await call('task.list'), actor === 'b' ? { version: 1, ok: true, tasks: [] } : denied)
      if (actor === 'none') assert.deepEqual(await call('task.submit', material), denied)
    }
  }
  for (const token of ['', credential(foreign, 'a')]) {
    const response = await fetch(site.url + '/api/v1/task.read', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(target),
    })
    assert.deepEqual(await response.json(), failure('unauthenticated'))
  }
  console.log('T06 2 actors × 3 channels, missing/foreign credentials; writes +0')
  counts(site.db, 1)
})

test('T07/T08 · limited delegation, no self approval, recheck before replay', async context => {
  const site = await assistedSite(context)
  const owner = await connect(context, site, 'a', 'cli')
  const other = await connect(context, site, 'b', 'http')
  const reader = await connect(context, site, 'reader', 'http')
  const writer = await connect(context, site, 'writer', 'mcp')
  const submit = { helper: 'writer', permission: 'submit', text: material.text,
    requestKey: material.requestKey, expiresAt: expiry() }
  assert.deepEqual(await writer('agent.configure', site.configure), denied)
  assert.deepEqual(await writer('grant.issue', submit), denied)
  assert.deepEqual(await reader('grant.issue', submit), denied)
  assert.deepEqual(await owner('grant.issue', { ...submit, expiresAt: Date.now() - 1 }), failure('invalid'))
  const grant = await owner('grant.issue', submit)
  success(grant)
  const target = { taskId: grant.taskId }
  const revoke = { grantId: grant.grantId }
  const exact = { ...target, ...revoke, ...material }
  assert.deepEqual(await other('grant.revoke', revoke), denied)
  assert.deepEqual(await writer('task.submit', material), denied)
  assert.deepEqual(await writer('task.submit', { ...exact, taskId: randomUUID() }), denied)
  assert.deepEqual(await writer('task.submit', { ...exact, ...changed }), denied)
  assert.deepEqual(await reader('task.submit', exact), denied)
  counts(site.db, 0)
  assert.deepEqual(site.received, [])
  const receipt = await writer('task.submit', exact)
  success(receipt)
  assert.equal(receipt.taskId, target.taskId)
  assert.deepEqual(await writer('task.submit', exact), receipt)
  for (const entry of ['http', 'cli'] as const) {
    const retry = await connect(context, site, 'writer', entry)
    assert.deepEqual(await retry('task.submit', exact), receipt)
  }
  assert.deepEqual(await writer('task.submit', { ...exact, requestKey: 'another' }), denied)
  assert.deepEqual(await writer('task.read', target), denied)
  const saved = await owner('task.read', target)
  success(saved)
  assert.equal(saved.receiptId, receipt.receiptId)
  assert.equal(saved.history[0].body, organized.body)
  assert.equal(saved.history[0].method, '用户授权助手')
  const read = { ...target, helper: 'reader', permission: 'read', expiresAt: expiry() }
  assert.deepEqual(await other('grant.issue', read), denied)
  const permission = await owner('grant.issue', read)
  success(permission)
  const { receiptId, ...visible } = saved
  assert.deepEqual(await reader('task.read', target), visible)
  assert.deepEqual(await reader('task.read', { taskId: randomUUID() }), denied)
  assert.deepEqual(await reader('task.submit', material), denied)
  assert.deepEqual(await reader('grant.revoke', revoke), denied)
  counts(site.db, 1)
  success(await owner('grant.revoke', { grantId: permission.grantId }))
  success(await owner('grant.revoke', revoke))
  const pending = await owner('grant.issue', { ...submit, requestKey: 'late' })
  success(pending)
  success(await owner('grant.revoke', { grantId: pending.grantId }))
  for (const channel of channels) {
    const assistant = await connect(context, site, 'writer', channel)
    assert.deepEqual(await assistant('task.submit', exact), denied)
    assert.deepEqual(await assistant('task.submit', { ...material, taskId: pending.taskId,
      grantId: pending.grantId, requestKey: 'late' }), denied)
    assert.deepEqual(await assistant('task.read', target), denied)
  }
  assert.deepEqual(await reader('task.read', target), denied)
  assert.deepEqual(await owner('task.read', target), saved)
  assert.deepEqual(site.received, [{ operation: 'organize', text: material.text }])
  console.log('T07 limited submit +1; T08 revoked replay/late × 3 channels +0')
  counts(site.db, 1)
})

test('T07/T08 · expiry blocks read and retry before returning old receipt', async context => {
  const site = await assistedSite(context)
  const owner = await connect(context, site, 'a', 'http')
  const writer = await connect(context, site, 'writer', 'http')
  const reader = await connect(context, site, 'reader', 'http')
  context.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const expiresAt = expiry()
  const submit = { helper: 'writer', permission: 'submit', text: material.text,
    requestKey: material.requestKey, expiresAt }
  const permission = await owner('grant.issue', submit)
  success(permission)
  const { taskId, grantId } = permission
  const request = { ...material, taskId, grantId }
  success(await writer('task.submit', request))
  success(await owner('grant.issue', { helper: 'reader', permission: 'read', taskId, expiresAt }))
  success(await reader('task.read', { taskId }))
  context.mock.timers.tick(60000)
  assert.deepEqual(await reader('task.read', { taskId }), denied)
  assert.deepEqual(await writer('task.submit', request), denied)
  success(await owner('task.read', { taskId }))
  assert.deepEqual(site.received, [{ operation: 'organize', text: material.text }])
  counts(site.db, 1)
})
