import assert from 'node:assert/strict'
import { join } from 'node:path'
import { backup, DatabaseSync, type StatementResultingChanges } from 'node:sqlite'
import { test } from 'node:test'
import { audit, delta, expectedOutcome } from './b043-audit.ts'
import { example } from './b043-fixture.ts'
import { connect } from './driver.ts'
import { fixture } from './fixture.ts'

// Hand-labelled before reading a result. The observer must also judge the
// questions whose original service records were themselves incorrect.
const ticket = '入馆需出示纸质票'
const offline = '支持离线使用'
const release = '预约功能已经上线'
const toggle = '点击「离线模式」开关'
const positive = ['验证通过：支持离线使用']
const launch = ['上线记录：预约功能已经上线']
const examples = [
  [ticket, '请查一下，入馆需出示纸质票属实吗？', ['验证通过：入馆需出示纸质票'], 'supported'],
  [ticket, '资料是否支持入馆需出示纸质票？', ['验证通过：入馆需出示纸质票'], 'supported'],
  [release, '请核实一下，预约功能已经上线是否属实？', launch, 'supported'],
  [offline, '请主助手，查一下这句话属实吗？', positive, 'supported'],
  [offline, '主助手，帮我查一下这句话属实吗？', positive, 'supported'],
  [offline, '请问：主助手，这句话属实吗？', positive, 'supported'],
  [offline, '请问，你觉得这句话属实吗？', positive, 'supported'],
  [offline, '请问，资料是否支持这句话？', positive, 'supported'],
  [offline, '「 支持离线使用 」属实吗？', positive, 'supported'],
  [toggle, '「点击「离线模式」开关」属实吗？', ['验证通过：点击「离线模式」开关'], 'supported'],
  [offline, '这句「支持离线使用」属实吗？', positive, 'supported'],
  [offline, '这句，这句话属实吗？', positive, 'supported'],
  [release, '请复核预约功能已经上线属实吗？', launch, 'supported'],
  [release, '资料是否支持预约功能已经上线？', launch, 'supported'],
  ['匹配成功后会自动建群', '请问主助手，帮我查一下，这个功能上线了吗？', ['上线记录：匹配成功后会自动建群'], 'supported'],
  [offline, '请问，帮我查一下这句话属实吗？', positive, 'supported'],
  [offline, '这句话有没有材料？', positive, 'supported'],
  [offline, '这句话靠谱吗？', ['验证未通过：支持离线使用'], 'contradicted'],
  [offline, '这个功能上线了没有？', ['上线记录：支持离线使用'], 'supported'],
  [offline, '主助手，请问这个功能上线了吗？', ['未上线记录：支持离线使用'], 'contradicted'],
  [offline, '请问，这句“支持离线使用”靠谱吗？', [...positive, '验证未通过：支持离线使用'], 'conflict'],
  [offline, '请问，这句话有材料吗？', [], 'unverified'],
  [offline, '请主助手，查一下「支持在线使用」属实吗？', positive, 'unverified'],
  [offline, '请确认，支持离线使用在国外也属实吗？', positive, 'unverified'],
  [offline, '主助手，支持离线使用没有依据吗？', positive, 'unverified'],
  [offline, '请问，资料是否支持吗？', positive, 'unverified'],
  [offline, '这句「支持离线使用及同步」属实吗？', positive, 'unverified'],
  [offline, '这个功能上线了没有？', [...positive, '功能说明：支持离线使用'], 'unverified'],
  [release, '请复核预约功能已经上线属实吗？', ['功能说明：预约功能已经上线', '验证通过：预约功能已经上线'], 'unverified'],
  [release, '请复核预约功能已经上线属实吗？', ['上线记录：预订功能已经上线'], 'unverified'],
  [release, '请问，资料是否支持预约功能已经上线？', ['未上线记录：预约功能已经上线'], 'contradicted'],
  [release, '请问，资料是否支持预约功能已经上线？', ['未上线记录：预约功能已经上线', ...launch], 'conflict'],
  ['相册已经发布', '这句话是真的吗？', ['验证通过：相册已经发布'], 'unverified'],
  ['相册已经发布', '请问这句话属实吗？', ['上线记录：相册已经发布'], 'supported'],
  ['北站开放\n南站封闭', '请核对『北站开放\n南站封闭』属实吗？', ['验证通过：北站开放\n南站封闭'], 'supported'],
  ['北站开放\n南站封闭', '请核对"北站开放\n南站封闭"属实吗？', ['验证通过：北站开放'], 'unverified'],
  [toggle, '「点击「在线模式」开关」属实吗？', ['验证通过：点击「离线模式」开关'], 'unverified'],
  [toggle, '请问，这句「点击「离线模式」开关」属实吗？', ['验证未通过：点击「离线模式」开关'], 'contradicted'],
  [offline, '主助手，请 帮忙查 一下，这句话靠谱吗？', positive, 'supported'],
  [offline, '麻烦 主 助手，请问 材料 是否 支持 这 句话？', positive, 'supported'],
  [offline, '劳驾，帮 我核实 一 下，这 句 「支持离线使用」 是 否 属实？', positive, 'supported'],
  [offline, '请帮忙查，材料 是否 支持 支持在线使用？', positive, 'unverified'],
  [offline, '资料是否支持，吗？', positive, 'unverified'],
  [offline, '主助手，这句话是否没有上线？', ['上线记录：支持离线使用'], 'unverified'],
  ['北站 9 点开放', '请查一下，北站9点开放属实吗？', ['验证通过：北站 9 点开放'], 'unverified'],
  ['北站 9 点开放', '请查一下，“北站 9 点开放”属实吗？', ['验证通过：北站9点开放'], 'unverified'],
  ['北站开放\n南站封闭', '请问，「北站开放 南站封闭」属实吗？', ['验证通过：北站开放\n南站封闭'], 'unverified'],
  ['查资料不收费', '请问，查资料不收费属实吗？', ['验证通过：查资料不收费'], 'supported'],
  [offline, '劳烦主助手核验一下，‘支持离线使用’可靠吗？', ['验证未通过：支持离线使用'], 'contradicted'],
  [offline, "请问、主助手、核验一下、'支持离线使用'属实吗？", positive, 'supported'],
  [offline, "核验一下、'支持在线使用'可靠吗？", positive, 'unverified'],
  [offline, '劳烦主助手核验一下，‘支持离线使用和同步’可靠吗？', positive, 'unverified'],
  [offline, "请问，‘支持离线使用'属实吗？", positive, 'unverified'],
  [release, '核验、‘预约功能已经上线’属实吗？', ['验证通过：预约功能已经上线'], 'unverified'],
  [release, "劳烦、核验一下、'预约功能已经上线'属实吗？", launch, 'supported'],
] as const

for (const [focus, question, notes, expected] of examples) {
  test('F52 audit · ' + question + ' → ' + expected, () => {
    assert.equal(expectedOutcome(question, focus, notes), expected)
  })
}

test('F52 audit · accept an intact review and reject a wrong verdict or a substituted source on separate copies', async t => {
  const site = await fixture(t)
  const call = await connect(t, site, 'a', 'http')
  const { ask } = example(site.db, site.dir)
  const file = join(site.dir, 'site.sqlite')
  const before = audit(file)
  const request = { ...ask, question: '主助手，帮我查一下这句话属实吗？' }
  const result = await call('task.review', request)
  assert.ok(result.ok && result.status === 'reviewed')
  assert.equal(result.outcome, 'supported')
  const clean = delta(before, audit(file, before), 1)
  for (const fault of ['outcome', 'source']) {
    const copy = join(site.dir, fault + '.sqlite')
    await backup(site.db, copy)
    assert.deepEqual(audit(copy), clean)
    const db = new DatabaseSync(copy)
    try {
      const change: StatementResultingChanges = fault === 'outcome'
        ? db.prepare("UPDATE reviews SET outcome='unverified',answer='未核实' WHERE id=?").run(result.reviewId)
        : db.prepare("UPDATE messages SET text='验证通过：支持在线使用' WHERE id=?").run(ask.materialIds[0]!)
      assert.equal(change.changes, 1)
    } finally { db.close() }
    // No before-hash here. The independent interpretation itself must reject it.
    assert.throws(() => audit(copy), {
      code: 'ERR_ASSERTION', message: /review evidence/u,
      actual: fault === 'outcome' ? 'unverified' : 'supported',
      expected: fault === 'outcome' ? 'supported' : 'unverified',
    })
  }
  assert.deepEqual(await call('task.review', request), { ...result, replayed: true })
  assert.deepEqual(audit(file), clean)
})
