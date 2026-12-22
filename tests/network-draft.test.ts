import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { call } from '../src/client.ts'
import { fixture } from './fixture.ts'

async function offline(t: TestContext) {
  const site = await fixture(t)
  const token = (actor: string) => readFileSync(join(site.dir, actor + '.token'), 'utf8')
  return { ...site, token }
}

test('Without an authorized assistant, organizing free text cannot silently create a numbered draft', async t => {
  const { url, token } = await offline(t)
  const outcome = await call('task.submit', { action: 'organize', requestKey: randomUUID(),
    text: '夜航记\n\n  只留下潮声。\r\n灯塔亮了。  ' }, token('a'), url)
  const list = await call('task.list', {}, token('a'), url)
  assert.ok(list.ok)
  assert.deepEqual({ organized: outcome.ok, tasks: list.tasks.length }, { organized: false, tasks: 0 })
})

const literal = { action: 'save', title: '  潮汐图 🎬 ', text: '   V5定稿\r\n\n  不要编号。\n灯塔向晚。  \r\n', requestKey: 'save' }

test('The owner can save and append literal text; the old organizer never claims that key', async t => {
  const { url, token } = await offline(t)
  const owner = token('a')
  const saved = await call('task.submit', literal, owner, url)
  assert.ok(saved.ok && 'taskId' in saved)
  const { taskId, versionId } = saved
  const addition = '  把结尾改为『第三版定稿』？\r\n'
  const append = { taskId, baseVersionId: versionId, expectedLatestVersionId: versionId,
    text: addition, instruction: '逐字追加', requestKey: 'literal' }
  const added = await call('task.append', append, owner, url)
  assert.ok(added.ok)
  assert.deepEqual(await call('task.submit', literal, owner, url), saved)
  for (const changed of [{ ...literal, title: '晚潮' },
    { action: 'organize', requestKey: literal.requestKey, text: JSON.stringify(['save', literal.title, literal.text]) }]) {
    const conflict = await call('task.submit', changed, owner, url)
    assert.ok(!conflict.ok && conflict.error === 'conflict')
  }
  assert.equal((await call('task.submit', literal, token('writer'), url)).ok, false)
  const read = await call('task.read', { taskId }, owner, url)
  assert.ok(read.ok)
  assert.equal(read.title, literal.title)
  assert.equal(read.history[0].method, '原样保存')
  assert.deepEqual(read.history.map(v => v.body), [literal.text, literal.text + '\n' + addition])
})

test('Finalization requires explicit consent and binds the selected revision and generation', async t => {
  const { url, token } = await offline(t)
  const owner = token('a')
  const saved = await call('task.submit', literal, owner, url)
  assert.ok(saved.ok && 'taskId' in saved)
  const { taskId, versionId } = saved
  const action = { taskId, versionId, expectedGeneration: 0, requestKey: 'final', instruction: '第一版定稿' }
  const unconfirmed = await call('task.finalize', action, owner, url)
  assert.equal(unconfirmed.ok, false)
  const choice = { ...action, confirmed: true, instruction: '本轮校样' }
  const confirmed = await call('task.finalize', choice, owner, url)
  assert.ok(confirmed.ok && confirmed.status === 'completed')
  assert.equal(confirmed.versionId, versionId)
  assert.deepEqual(await call('task.finalize', choice, owner, url), confirmed)
  const stale = await call('task.finalize', { ...choice, requestKey: 'different' }, owner, url)
  assert.ok(!stale.ok && stale.error === 'conflict')
  const read = await call('task.read', { taskId }, owner, url)
  assert.ok(read.ok)
  assert.deepEqual(read.personalFinal, { number: 1, versionId, generation: 1 })
  assert.equal(read.history.length, 1)
})

for (const operation of ['task.continue', 'task.shorten'] as const) {
  test(`Without an assistant or confirmation, ${operation} cannot use a local rewrite`, async t => {
    const { url, token } = await offline(t)
    const owner = token('a')
    const saved = await call('task.submit', literal, owner, url)
    assert.ok(saved.ok && 'taskId' in saved)
    const { taskId, versionId } = saved
    const original = await call('task.read', { taskId }, owner, url)
    assert.ok(original.ok)
    const request = operation === 'task.continue' ? { taskId, sourceId: saved.messageId, baseVersionId: versionId,
      fileId: original.files[0]!.fileId, expectedLatestVersionId: versionId, instruction: '把结尾改为『起航！』' } :
      { taskId, versionId, instruction: '再短一点' }
    const unconfirmed = await call(operation, { ...request, requestKey: 'old' }, owner, url)
    assert.equal(unconfirmed.ok, false)
    const preview = await call(operation, { ...request, requestKey: 'new', phase: 'preview' }, owner, url)
    assert.equal(preview.ok, false)
    assert.deepEqual(await call('task.read', { taskId }, owner, url), original)
  })
}

test('Legacy submit grants cannot cross into assistant calls even when the old text encodes a new grant', async t => {
  const { db, url, token } = await offline(t)
  const sha = (text: string) => createHash('sha256').update(text).digest('hex')
  const grantId = randomUUID(), taskId = randomUUID(), requestKey = 'legacy-organize'
  const text = '留在本机的原文'
  const oldText = JSON.stringify(['agent-network-v1', 'submit', sha(text)])
  // The legacy one-shot grant could cover arbitrary text. Only the old
  // permission is seeded. Both attempted calls use the public HTTP route.
  db.prepare(`INSERT INTO grants (id, owner, helper, permission, task, expires, request_key, source_digest)
    VALUES (?, 'a', 'writer', 'submit', ?, ?, ?, ?)`).run(grantId, taskId, Date.now() + 60000, requestKey, sha(oldText))
  for (const source of [text, oldText]) {
    const result = await call('task.submit', { action: 'organize', taskId, grantId, requestKey, text: source },
      token('writer'), url)
    assert.ok(!result.ok && result.error === 'forbidden')
  }
  const list = await call('task.list', {}, token('a'), url)
  assert.ok(list.ok && list.tasks.length === 0)
})

test('A delegated finalization is tied to an explicit grant and cannot be recovered after revocation', async t => {
  const { url, token } = await offline(t)
  const owner = token('a'), helper = token('writer')
  const saved = await call('task.submit', literal, owner, url)
  assert.ok(saved.ok && 'taskId' in saved)
  const { taskId, versionId } = saved
  const action = { taskId, versionId, expectedGeneration: 0, requestKey: 'final', instruction: '封面选定' }
  const grant = { ...action, helper: 'writer', permission: 'finalize', expiresAt: Date.now() + 60000 }
  assert.equal((await call('grant.issue', grant, owner, url)).ok, false)
  const approved = await call('grant.issue', { ...grant, confirmed: true }, owner, url)
  assert.ok(approved.ok)
  const { grantId } = approved
  const request = { ...action, confirmed: true, grantId }
  const completed = await call('task.finalize', request, helper, url)
  assert.ok(completed.ok && completed.status === 'completed')
  assert.deepEqual(await call('task.finalize', request, helper, url), completed)
  assert.equal((await call('grant.revoke', { grantId }, owner, url)).ok, true)
  const rejected = await call('task.finalize', request, helper, url)
  assert.ok(!rejected.ok && rejected.error === 'forbidden')
})
