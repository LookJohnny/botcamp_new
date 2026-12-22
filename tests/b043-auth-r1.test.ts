import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { randomUUID } from 'node:crypto'
import { test, type TestContext } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { example } from './b043-fixture.ts'
import { channels, connect, success } from './driver.ts'
import { reviewSite } from './protocol-site.ts'

const denied = failure('forbidden')

async function setup(t: TestContext, outcome='unverified') {
  const site = await reviewSite(t,outcome)
  const { ask, taskId, materials } = example(site.db, site.dir)
  const owner = await connect(t, site, 'a', 'http')
  const helpers = await Promise.all(channels.map(channel => connect(t, site, 'writer', channel)))
  const issue = async (body: object) => {
    const grant = await owner('grant.issue', { taskId, helper: 'writer', expiresAt: Date.now() + 120000, ...body })
    success(grant)
    return grant.grantId
  }
  const draft = { permission: 'review_draft', versionId: ask.versionId, fileId: ask.fileId }
  const source = (messageId: string) => ({ permission: 'review_source', messageId })
  const changes = () => site.db.prepare('SELECT total_changes() n').get()!.n
  const issues: string[] = []
  t.after(() => assert.deepEqual(issues, []))
  async function check(label: string, name: 'task.review' | 'review.read', request: object, expected: object = denied) {
    const before = changes()
    const results = await Promise.all(helpers.map(call => call(name, request)))
    const verdicts = results.map(value => value.ok ? value.status : value.error)
    const writes = Number(changes()) - Number(before)
    if (process.env.BC_AUTH_TRACE) console.log(label, name, 'http/cli/mcp', verdicts.join('/'), 'writes', writes)
    assert.equal(writes, 0, label)
    for (const [i, result] of results.entries()) {
      if (!isDeepStrictEqual(result, expected)) issues.push([label, name, channels[i], verdicts[i], Object.keys(result).join(',')].join(' '))
    }
  }
  const revoke = async (body: object) => {
    const grantId = await issue(body)
    success(await owner('grant.revoke', { grantId }))
    return grantId
  }
  return { site, owner, helpers, issue, ask, taskId, materials, draft, source, changes, check, revoke }
}

test('S17-A2 · 待批动作不能掩盖已撤销资料，三端拒绝且零写入', async t => {
  const { owner, helpers, issue, ask, draft, source, changes } = await setup(t)
  const grantId = await issue({ permission: 'review', ...ask, pending: true })
  const draftGrantId = await issue(draft)
  const revoked = await issue(source(ask.materialIds[0]!))
  success(await owner('grant.revoke', { grantId: revoked }))
  const before = changes()
  const request = { ...ask, grantId, draftGrantId, sourceGrantIds: [revoked] }
  const results = await Promise.all(helpers.map(call => call('task.review', request)))
  assert.equal(changes(), before)
  assert.deepEqual(results, channels.map(() => denied))
})

const pending = (grantId: string) => ({ version: 1, ok: true, status: 'pending', grantId })

test('S17-A2 · 混合授权按拒绝优先，新增、同键重放和历史三端一致', { timeout: 60000 }, async t => {
  const { site, owner, helpers, issue, ask, taskId, materials, draft, source, check, revoke } = await setup(t,'conflict')
  const first = source(materials[1]!), second = source(materials[2]!)
  const pair = { ...ask, materialIds: [materials[1]!, materials[2]!] }
  const action = { permission: 'review', ...pair }
  const grantId = await issue(action), draftGrantId = await issue(draft)
  const firstGrant = await issue(first), secondGrant = await issue(second)
  const permissions = { draftGrantId, sourceGrantIds: [firstGrant, secondGrant] }
  const request = { ...pair, grantId, ...permissions }
  const pendingDraft = await issue({ ...draft, pending: true }), pendingAction = await issue({ ...action, pending: true })
  const pendingFirst = await issue({ ...first, pending: true }), pendingSecond = await issue({ ...second, pending: true })
  const revokedDraft = await revoke(draft), revokedAction = await revoke(action)
  const revokedFirst = await revoke(first), revokedSecond = await revoke(second)
  const rejected = await issue({ ...first, pending: true })
  success(await owner('grant.decide', { grantId: rejected, approve: false }))
  const other = example(site.db, site.dir, 'a', 1)
  const foreign = await issue({ ...source(other.materials[1]!), taskId: other.taskId })
  const wrong = await issue({ permission: 'read' })
  const expired = await issue(second)
  site.db.prepare('UPDATE grants SET expires=0 WHERE id=?').run(expired)
  const mixed: [string, object][] = [
    ['action pending + source expired', { grantId: pendingAction, sourceGrantIds: [firstGrant, expired] }],
    ['first pending + second expired', { sourceGrantIds: [pendingFirst, expired] }],
    ['draft pending + action revoked', { draftGrantId: pendingDraft, grantId: revokedAction }],
    ['draft pending + action forged', { draftGrantId: pendingDraft, grantId: randomUUID() }],
    ['draft pending + source revoked', { draftGrantId: pendingDraft, sourceGrantIds: [revokedFirst, secondGrant] }],
    ['action pending + draft revoked', { grantId: pendingAction, draftGrantId: revokedDraft }],
    ['action pending + source revoked', { grantId: pendingAction, sourceGrantIds: [firstGrant, revokedSecond] }],
    ['action pending + source rejected', { grantId: pendingAction, sourceGrantIds: [rejected, secondGrant] }],
    ['action pending + wrong task', { grantId: pendingAction, sourceGrantIds: [firstGrant, foreign] }],
    ['action pending + old permission', { grantId: pendingAction, sourceGrantIds: [firstGrant, wrong] }],
    ['action pending + wrong order', { grantId: pendingAction, sourceGrantIds: [secondGrant, firstGrant] }],
    ['action pending + missing source', { grantId: pendingAction, sourceGrantIds: [firstGrant] }],
    ['action pending + forged source', { grantId: pendingAction, sourceGrantIds: [randomUUID(), secondGrant] }],
    ['first pending + second revoked', { sourceGrantIds: [pendingFirst, revokedSecond] }],
    ['first revoked + second pending', { sourceGrantIds: [revokedFirst, pendingSecond] }],
  ]
  for (const [label, patch] of mixed) await check('new ' + label, 'task.review', { ...request, ...patch })
  await check('draft pending', 'task.review', { ...request, draftGrantId: pendingDraft }, pending(pendingDraft))
  await check('action pending', 'task.review', { ...request, grantId: pendingAction }, pending(pendingAction))
  await check('source pending', 'task.review', { ...request, sourceGrantIds: [firstGrant, pendingSecond] }, pending(pendingSecond))
  const submitted = await helpers[0]!('task.review', request)
  assert.ok(submitted.ok && submitted.status === 'reviewed')
  const { replayed, ...record } = submitted
  assert.equal(replayed, false)
  assert.equal(record.outcome, 'conflict')
  await check('approved replay', 'task.review', request, { ...record, replayed: true })
  for (const [label, patch] of mixed) await check('retry ' + label, 'task.review', { ...request, ...patch })
  const ref = { taskId, reviewId: record.reviewId }
  const history = { permission: 'review_history', ...ref }
  const pendingHistoryId = await issue({ ...history, pending: true }), revokedHistoryId = await revoke(history)
  const waiting = { ...ref, ...permissions, grantId: pendingHistoryId }
  const read = { ...waiting, grantId: await issue(history) }
  await check('history pending + missing draft and sources', 'review.read', { ...ref, grantId: pendingHistoryId })
  await check('history pending + draft revoked', 'review.read', { ...waiting, draftGrantId: revokedDraft })
  await check('history pending + source expired', 'review.read', { ...waiting, sourceGrantIds: [firstGrant, expired] })
  await check('history pending + source revoked', 'review.read', { ...waiting, sourceGrantIds: [firstGrant, revokedSecond] })
  await check('history revoked + draft pending', 'review.read', { ...read, grantId: revokedHistoryId, draftGrantId: pendingDraft })
  await check('draft pending + source revoked', 'review.read', { ...read, draftGrantId: pendingDraft, sourceGrantIds: [firstGrant, revokedSecond] })
  await check('first pending + second revoked', 'review.read', { ...read, sourceGrantIds: [pendingFirst, revokedSecond] })
  await check('first revoked + second pending', 'review.read', { ...read, sourceGrantIds: [revokedFirst, pendingSecond] })
  await check('author awaits history grant', 'review.read', waiting, pending(pendingHistoryId))
  success(await owner('grant.decide', { grantId: pendingHistoryId, approve: true }))
  await check('author approved', 'review.read', waiting, record)
  const move = async (from: string, to: string) => success(await owner('message.move', {
    taskId: from, targetTaskId: to, messageId: materials[2], requestKey: randomUUID(),
  }))
  const pendingRead = { ...read, grantId: await issue({ ...history, pending: true }) }
  await move(taskId, other.taskId)
  await check('moved + pending action', 'task.review', { ...request, grantId: pendingAction })
  await check('moved + pending draft', 'task.review', { ...request, draftGrantId: pendingDraft })
  await check('moved + pending history', 'review.read', pendingRead)
  await check('moved', 'task.review', request)
  await check('moved', 'review.read', read)
  await move(other.taskId, taskId)
  await check('restored', 'review.read', read, record)
  await check('restored', 'task.review', request, { ...record, replayed: true })
  success(await owner('grant.revoke', { grantId: secondGrant }))
  await check('revoked', 'review.read', read)
  await check('revoked', 'task.review', request)
  await check('revoked + pending history', 'review.read', pendingRead)
  await check('revoked + pending draft', 'task.review', { ...request, draftGrantId: pendingDraft })
})

test('S17-A2 · 私密历史的存在、零/一/多条资料及顺序不能从待批响应推知', { timeout: 60000 }, async t => {
  const { owner, issue, ask, taskId, materials, draft, source, check } = await setup(t)
  const draftGrantId = await issue(draft), waiting = await issue({ ...draft, pending: true })
  const ids = materials.slice(1, 3)
  const rights = await Promise.all(ids.map(id => issue(source(id))))
  const unapproved = await Promise.all(ids.map(id => issue({ ...source(id), pending: true })))
  for (const count of [0, 1, 2]) {
    const saved = await owner('task.review', { ...ask, materialIds: ids.slice(0, count), requestKey: randomUUID() })
    assert.ok(saved.ok && saved.status === 'reviewed')
    const { replayed, ...record } = saved
    assert.equal(replayed, false)
    const ref = { taskId, reviewId: saved.reviewId }
    const history = { permission: 'review_history', ...ref }
    const approved = { ...ref, grantId: await issue(history) }
    const pendingHistory = { ...ref, grantId: await issue({ ...history, pending: true }), draftGrantId }
    for (let n = 0; n <= 8; n++) {
      const sourceGrantIds = Array.from({ length: n }, () => randomUUID())
      await check(count + ' private + ' + n + ' guesses', 'review.read', { ...approved, draftGrantId: waiting, sourceGrantIds })
    }
    for (const sourceGrantIds of [[], [rights[0]!], rights, rights.toReversed(), unapproved.slice(0, count)]) {
      await check(count + ' private + pending history', 'review.read', { ...pendingHistory, sourceGrantIds })
      await check(count + ' private + pending draft', 'review.read', { ...approved, draftGrantId: waiting, sourceGrantIds })
    }
    await check(count + ' private + fake review', 'review.read', { ...pendingHistory, reviewId: randomUUID() })
    if (count) await check(count + ' private + pending sources', 'review.read', {
      ...approved, draftGrantId, sourceGrantIds: unapproved.slice(0, count),
    })
    success(await owner('grant.decide', { grantId: pendingHistory.grantId, approve: true }))
    await check(count + ' private + approved', 'review.read', { ...pendingHistory, sourceGrantIds: rights.slice(0, count) }, record)
  }
})
