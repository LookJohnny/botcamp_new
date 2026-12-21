import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { test } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { isReviewQuestion } from '../packages/contracts/review.ts'
import { digest } from '../src/site.ts'
import { audit, delta } from './b043-audit.ts'
import { connect, success } from './driver.ts'
import { fixture } from './fixture.ts'
import { example } from './b043-fixture.ts'

const paper = '入馆需出示纸质票'
const offline = '支持离线使用'
const live = '预约功能已经上线'
const both = '主屏显示「装备」\n副屏显示「水量」'
// The first twelve form one fixed cohort. Observe the product and independent
// ledger even if either one is wrong. The next four are a separate cohort.
const cases = [
  [paper, '请查一下，入馆需出示纸质票属实吗？', ['验证通过'], 'supported'],
  [paper, '资料是否支持入馆需出示纸质票？', ['验证通过'], 'supported'],
  [live, '请核实一下，预约功能已经上线是否属实？', ['上线记录'], 'supported'],
  [offline, '请主助手，查一下这句话属实吗？', ['验证通过'], 'supported'],
  [offline, '主助手，帮我查一下这句话属实吗？', ['验证通过'], 'supported'],
  [offline, '请问：主助手，这句话属实吗？', ['验证通过'], 'supported'],
  [offline, '请问，你觉得这句话属实吗？', ['验证通过'], 'supported'],
  [offline, '请问，资料是否支持这句话？', ['验证通过'], 'supported'],
  [offline, '「 支持离线使用 」属实吗？', ['验证通过'], 'supported'],
  ['点击「离线模式」开关', '「点击「离线模式」开关」属实吗？', ['验证通过'], 'supported'],
  [offline, '这句「支持离线使用」属实吗？', ['验证通过'], 'supported'],
  [offline, '这句，这句话属实吗？', ['验证通过'], 'supported'],
  [live, '请复核预约功能已经上线属实吗？', ['上线记录'], 'supported'],
  [live, '资料是否支持预约功能已经上线？', ['上线记录'], 'supported'],
  ['匹配成功后会自动建群', '请问主助手，帮我查一下，这个功能上线了吗？', ['上线记录'], 'supported'],
  [offline, '请问，帮我查一下这句话属实吗？', ['验证通过'], 'supported'],
  [live, '请复核预约功能已经上线属实吗？', ['验证通过', '功能说明'], 'unverified'],
  [live, '请复核预约功能已经上线属实吗？', ['未上线记录'], 'contradicted'],
  [live, '资料是否支持预约功能已经上线？', ['上线记录','未上线记录'], 'conflict'],
  [live, '请复核预约功能已经上线属实吗？', ['上线记录：其他预约功能已经上线'], 'unverified'],
  [paper, '请问，资料是否支持入馆需出示电子票？', ['验证通过'], 'unverified'],
  [offline, '请问，资料是否支持「仅支持离线使用」？', ['验证通过'], 'unverified'],
  [offline, '请问，主助手：这个功能上线了吗？', ['功能说明', '验证通过'], 'unverified'],
  [offline, '主助手，请问这个功能上线了吗？', ['上线记录'], 'supported'],
  [offline, '这个功能上线了没有？', ['未上线记录'], 'contradicted'],
  [offline, '这句话有没有材料？', ['验证通过', '验证未通过'], 'conflict'],
  [offline, '这句话靠谱吗？', ['验证未通过'], 'contradicted'],
  [both, '主助手，请核实一下，「 ' + both + ' 」是真的吗？', ['验证通过'], 'supported'],
  [both, '请复核' + both + '属实吗？', ['验证未通过'], 'contradicted'],
  [both, '资料是否支持' + both + '？', ['验证通过：主屏显示「装备」'], 'unverified'],
  ['发送前要查资料', '请问「发送前要查资料」是否属实？', ['验证通过'], 'supported'],
  ['改为周五', '请核实一下，改为周五属实吗？', ['验证通过'], 'supported'],
  ['改为周五', '改为周五属实吗？', ['验证通过'], 'supported'],
  [offline, '这句话在海外也属实吗？', ['验证通过'], 'unverified'],
  [offline, '主助手，请 帮忙查 一下，这句话靠谱吗？', ['验证通过'], 'supported'],
  [offline, '材料 是否 支持 这句话？', ['验证通过'], 'supported'],
  [offline, '劳驾，麻烦帮我核对下，这句话是真的吗？', ['验证未通过'], 'contradicted'],
  [both, '「主屏显示「装备」副屏显示「水量」」属实吗？', ['验证通过'], 'unverified'],
  [paper, '资料是否支持入馆需出示纸质票据？', ['验证通过'], 'unverified'],
  [offline, '麻烦 主 助手，请问 材料 是否 支持 这 句话？', ['验证通过'], 'supported'],
  [offline, '劳驾，帮 我核实 一 下，这 句 「支持离线使用」 是 否 属实？', ['验证通过'], 'supported'],
  [offline, '劳烦主助手核验一下，‘支持离线使用’可靠吗？', ['验证未通过'], 'contradicted'],
  [offline, '请问"支持离线使用"是否可信？', ['验证未通过'], 'contradicted'],
  ['北门 9 点开放', '请核对北门9点开放属实吗？', ['验证通过'], 'unverified'],
  [offline, '「支持离线使用」和自动更新都可靠吗？', ['验证通过'], 'unverified'],
  ['「离线模式」开关默认关闭', '请查一下，「离线模式」开关默认关闭属实吗？', ['验证未通过'], 'contradicted'],
  [paper, '这句入馆需出示纸质票属实吗？', ['验证通过'], 'supported'],
  [offline, '主助手，资料是否支持这句「支持离线使用」？', ['验证通过'], 'supported'],
  [offline, '请核实一下；这句话属实吗？', ['验证通过'], 'supported'],
  [offline, '请核实一下；「支持自动更新」属实吗？', ['验证通过'], 'unverified'],
  [offline, '请核实：支持离线使用；这句话属实吗？', ['验证通过'], 'supported'],
  ['点击"离线模式"开关', '"点击"离线模式"开关"属实吗？', ['验证未通过'], 'contradicted'],
  ['点击"离线模式"开关', '"点击"在线模式"开关"属实吗？', ['验证通过'], 'unverified'],
] as const

for (const [i, [focus, question, labels, expected]] of cases.entries()) {
  test('F52 R2 · ' + (i + 1) + ' · ' + question.replaceAll('\n', ' ') + ' → ' + expected, async t => {
    const site = await fixture(t)
    const call = await connect(t, site, 'a', 'http')
    const v1 = await call('task.submit', { action: 'organize', text: '新稿\n开场', requestKey: 'v1' })
    success(v1)
    const { taskId } = v1
    const draft = await call('task.append', { taskId, text: focus + '\n' + focus, instruction: '加入两处',
      baseVersionId: v1.versionId, expectedLatestVersionId: v1.versionId, requestKey: 'v2' })
    success(draft)
    const read = await call('task.read', { taskId })
    success(read)
    const body = read.history[1]!.body
    const start = body.lastIndexOf(focus)
    assert.ok(start > body.indexOf(focus) && body.indexOf(focus) >= 0)
    const sources = []
    for (const label of labels) {
      const text = label.includes('：') ? label : label + '：' + focus
      const saved = await call('task.note', { taskId, text, requestKey: randomUUID() })
      success(saved)
      sources.push({ messageId: saved.messageId, text })
    }
    const file = join(site.dir, 'site.sqlite')
    const before = audit(file)
    const failures: string[] = []
    for (const [n, scope] of [{ kind: 'selection', start, end: start + focus.length, excerpt: focus },
      { kind: 'whole', bodyDigest: digest(body) }].entries()) {
      const request: Record<string, unknown> = { taskId, fileId: read.files[1]!.fileId, versionId: draft.versionId, question, focus,
        scope, requestKey: randomUUID(), materialIds: sources.map(s => s.messageId) }
      const saved = await call('task.review', request)
      if (!saved.ok || saved.status !== 'reviewed') {
        failures.push(scope.kind + ' was not accepted')
        console.log('F52_CASE', i + 1, scope.kind, expected, saved.ok ? saved.status : saved.error, 'not-audited')
        continue
      }
      const { replayed, ...entry } = saved
      assert.equal(replayed, false)
      assert.equal(entry.question, question)
      assert.equal(entry.focus, focus)
      assert.equal(entry.author, 'a')
      assert.deepEqual(entry.scope, scope)
      assert.deepEqual(entry.sources, sources)
      assert.deepEqual(await call('review.read', { taskId, reviewId: entry.reviewId }), entry)
      assert.deepEqual(await call('task.review', request), { ...entry, replayed: true })
      let ledger = 'ok'
      try { delta(before, audit(file, before), n + 1) }
      catch (error) {
        ledger = 'failed'
        failures.push(String(error))
      }
      console.log('F52_CASE', i + 1, scope.kind, expected, entry.outcome, ledger)
      if (entry.outcome !== expected) failures.push(scope.kind + ' ' + entry.outcome + ' ≠ ' + expected)
    }
    assert.deepEqual(failures, [])
  })
}

test('F52 · opinions still give wording advice, while a fact predicate wins over 你觉得', async t => {
  const site = await fixture(t)
  const call = await connect(t, site, 'a', 'http')
  const { ask } = example(site.db, site.dir)
  const file = join(site.dir, 'site.sqlite')
  const before = audit(file)
  for (const question of ['你觉得这句话可以吗？', '你觉得呢？', '你觉得这句话可靠吗？']) {
    const entry = await call('task.review', { ...ask, question, requestKey: randomUUID() })
    assert.ok(entry.ok && entry.status === 'reviewed')
    if (question.includes('可靠')) assert.equal(entry.outcome, 'supported')
    else {
      assert.equal(entry.outcome, 'unverified')
      assert.match(entry.answer, /仅看措辞.*原稿未改/u)
    }
  }
  delta(before, audit(file, before), 3)
})

test('F52 · quote type errors and oversize input are invalid, not expired ranges', async t => {
  const site = await fixture(t)
  const call = await connect(t, site, 'a', 'http')
  const { ask } = example(site.db, site.dir)
  const file = join(site.dir, 'site.sqlite')
  const before = audit(file)
  for (const excerpt of [1, null, [], undefined, '长'.repeat(8001)]) {
    const scope = { ...ask.scope, excerpt }
    assert.deepEqual(await call('task.review', { ...ask, scope }), failure('invalid'))
  }
  assert.deepEqual(audit(file), before)
})

test('F52 · a prefixed quoted title does not request sending or editing', () => {
  assert.equal(isReviewQuestion('请核实「支持定时发送周报」属实吗？'), true)
  assert.equal(isReviewQuestion('请发送「支持定时发送周报」'), false)
})
