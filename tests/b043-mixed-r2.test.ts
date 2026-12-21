import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { failure } from '../packages/contracts/index.ts'
import { audit, delta } from './b043-audit.ts'
import { channels, connect, success } from './driver.ts'
import { fixture } from './fixture.ts'

// Count distinct prompts, not endpoints, transport retries or overlapping reports.
const reported = [
  '改为周六，请主助手查上线记录', '改为周六，请主助手查资料', '改为周六，让主助手看证据', '改为周六，顺带查资料',
  '改为周六，顺带了解下上线情况', '改为周六，查上线记录', '改为周六，查资料', '改为周六，看证据',
  '把这句改成周六、查上线', '改为周六，上线没有', '改为周六，发布没有', '改为周六，真的假的',
  '改为周六，有上线记录没', '改为周六，有依据没', '改为周六，上线记录呢', '改为周六，证据呢',
  '改为周六，你认为呢', '改为周六，另外，查资料', '改为周六，同时 查资料', '改为周六，然后把资料找出来',
  '改为周六，先从资料里找依据', '改为周六，先给结论', '改为周六，并给个结论', '改为周六，列出相关证据',
  '改为周六，告诉我这句的依据', '改为周六，说明上线情况', '改为周六，评估一下真实性', '改为周六，帮忙查阅资料',
]
const unpunctuated = [
  '改为周六请主助手查上线记录', '改为周六顺带查资料', '改为周六上线没有',
  '改为周六先从资料里找依据', '改为周六先给结论', '把这句改成周六查上线记录',
]
const additional = [
  // The other reproducer's sixth case, 顺带查资料, is already in reported.
  '改为周六顺带找一下依据', '改为周六，顺带对比一下资料', '把这句改成下周一顺带评估一下',
  '改为周六，顺带说一下依据', '改为周六，一起查资料',
  '改为周六让主助手看证据', '改为周六一起查资料', '改为周六另外查资料',
  '先查资料，再把这句改成周六', '请主助手看证据\n然后改为周六', '改为周六\n麻烦主助手 查一下资料',
  '改为周六，有无依据', '改为周六有无上线记录', '改为周六，依据何在', '改为周六是真是假',
  '改为周六，先别改', '改为周六，听听你的建议', '改为周六，别急着修改',
  '改为周六，查原文', '改为周六，资料也查一遍', '改为周六，列出出处', '改为周六，查官网',
  '改为周六，证据给我看', '改为周六资料查一遍', '改为周六查原文', '改为周六，原文你帮着看一看',
  '改为周六，先核对窗口在哪里', '改为周六核对发布记录', '改为周六，查验记录是否完整',
  '改为周六，上 线 没 有', '改为周六请 帮忙 查 阅 本地 记 录', '替换成周六，证据在哪',
  '改为周六，能帮忙看一眼吗', '改为周六\n再帮忙过一遍相关说明', '改为周六，本周几号发布',
  '改为「周六」，一起查资料', '顺带查资料，把这句改成“周六”', '改为“查资料”，上线没有',
]
const mixed = [...reported, ...unpunctuated, ...additional]

async function draft(call: Awaited<ReturnType<typeof connect>>, excerpt: string) {
  const seed = await call('task.submit', { action: 'organize', text: excerpt + '见。\n🎬 ' + excerpt + '见。', requestKey: randomUUID() })
  success(seed)
  const { versionId, taskId } = seed
  const read = await call('task.read', { taskId })
  success(read)
  const body = read.history[0]!.body
  const start = body.lastIndexOf(excerpt), end = start + excerpt.length
  assert.ok(start > body.indexOf(excerpt))
  const { fileId, filename } = read.files[0]!
  const edit = { taskId, baseVersionId: versionId, expectedLatestVersionId: versionId, fileId, filename, start, end, excerpt }
  const review = { taskId, versionId, fileId, scope: { kind: 'selection', start, end, excerpt }, focus: excerpt, materialIds: [] }
  return { edit, review, body }
}

for (const channel of channels) test('F52-01 · ' + channel + ' mixed actions require separate decisions at both endpoints', async t => {
  assert.equal(new Set(mixed).size, mixed.length)
  let calls = 0
  const unexpected = async () => { calls++; throw Error('unexpected model request') }
  const site = await fixture(t, { model: { generate: unexpected, lookup: unexpected } })
  const http = await connect(t, site, 'a', 'http')
  const call = await connect(t, site, 'a', channel)
  const { edit, review } = await draft(http, '周五')
  const file = join(site.dir, 'site.sqlite')
  const before = audit(file)
  let previous = before
  const failures = []
  const verbose = process.env.BC_TRACE === '1'
  if (verbose) console.log(process.cwd(), 'src/server.ts start()', site.url, channel)
  for (const instruction of mixed) {
    for (const operation of ['task.revise', 'task.review'] as const) {
      // Independent keys and a current head keep a bad write from hiding the next failure as a stale edit or replay.
      const requestKey = randomUUID()
      const result = operation === 'task.revise'
        ? await call(operation, { ...edit, instruction, requestKey })
        : await call(operation, { ...review, question: instruction, requestKey })
      if (result.ok && result.status === 'completed') edit.expectedLatestVersionId = result.versionId
      const after = audit(file)
      const changes = Object.fromEntries(Object.keys(after.hashes)
        .filter(table => after.hashes[table] !== previous.hashes[table])
        .map(table => [table, after.counts[table]! - previous.counts[table]!]))
      const row = { channel, operation, instruction, result: result.ok ? result.status : result.error, changes, calls }
      if (verbose) console.log(JSON.stringify(row))
      if (!isDeepStrictEqual(result, failure('clarify')) || !isDeepStrictEqual(previous, after) || calls) failures.push(row)
      previous = after
    }
  }
  console.log(channel, mixed.length, 'prompts x 2 endpoints, unexpected outcomes:', failures.length, 'model calls:', calls)
  assert.deepEqual(failures, [])
  delta(before, previous, 0)
})

for (const [instruction, literal] of [
  ['改为周六', '周六'], ['替换成下周一发布', '下周一发布'],
  ['改为用户可以查看历史记录', '用户可以查看历史记录'],
  ['改为用户可查看资料', '用户可查看资料'],
  ['改为调查资料已归档', '调查资料已归档'],
  ['改为调查显示，八成用户满意', '调查显示，八成用户满意'],
  ['改为说明会定于周五', '说明会定于周五'],
  ['改为读书让人快乐', '读书让人快乐'],
  ['改为开场在周六，地点稍后通知', '开场在周六，地点稍后通知'],
  ['改为「周六，查原文」', '周六，查原文'],
  ['改为资料核对窗口在西侧', '资料核对窗口在西侧'],
  ['改为验证流程已结束', '验证流程已结束'],
  ['改为请携带相关资料和证据', '请携带相关资料和证据'],
  ['改为『客户资料与验收证据已归档。』', '客户资料与验收证据已归档。'],
  ['改为「周六，请主助手查上线记录」', '周六，请主助手查上线记录'],
  ['改为“查资料，上线没有？”', '查资料，上线没有？'],
] as const) test('F52-01 · quoted source is data, then a separate edit replaces only its second occurrence: ' + instruction, async t => {
  const site = await fixture(t)
  const call = await connect(t, site, 'a', 'http')
  const { edit, review, body } = await draft(call, '改为周六，请主助手查上线记录')
  const file = join(site.dir, 'site.sqlite')
  const before = audit(file)
  const question = '「' + review.focus + '」属实吗？'
  const fact = await call('task.review', { ...review, question, requestKey: 'check' })
  assert.ok(fact.ok && fact.status === 'reviewed' && fact.outcome === 'unverified')
  assert.deepEqual(fact.scope, review.scope)
  const checked = delta(before, audit(file, before), 1)
  const saved = await call('task.revise', { ...edit, instruction, requestKey: 'edit' })
  assert.ok(saved.ok && saved.status === 'completed' && saved.resultRevision === 2)
  const after = await call('task.read', { taskId: edit.taskId })
  success(after)
  assert.equal(after.history[0]!.body, body)
  assert.equal(after.history[1]!.body, body.slice(0, edit.start) + literal + body.slice(edit.end))
  delta(checked, audit(file, checked), 0, 1)
})
