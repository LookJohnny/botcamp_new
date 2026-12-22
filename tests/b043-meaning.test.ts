import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { test } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { audit } from './b042-audit.ts'
import { reviewSite } from './protocol-site.ts'
import { example } from './b043-fixture.ts'
import { confirm, preview } from './confirm.ts'
import { channels, connect, success } from './driver.ts'
import { fixture } from './fixture.ts'

const mixed = [
  '改为周六并核验上线记录', '改为周六接着查下周几发布', '改为周六然后对照下附件',
  '改成周三再查一查上线情况', '改为周日这句话准确不', '改为明早并看看能不能用',
  '改为周六，上线情况如何', '改为明早同时求证一下', '改成下月再问问能上线么',
  '改为周六，请先帮我确认资料', '改为周六，顺便看看上线了没', '把这句改成周六并先看下证据',
  '把这句改成周六顺便看下字数', '请将这句替换为周二再查查依据', '改成冬季同时帮我判断这话是否可靠',
  '改为「周三」然后核对原意', '改为下个月这靠谱吗', '改为明早 先看看有没有发布记录',
  '换成散场后，请比对附件', '请先核实再把这句改为山路封闭', '改成日落前并确认一下',
]

for (const channel of channels) test('F52-01 · ' + channel + ' mixed requests never publish or issue a receipt', async t => {
  const site = await fixture(t)
  const { edit, ask } = example(site.db, site.dir)
  const call = await connect(t, site, 'a', channel)
  const file = join(site.dir, 'site.sqlite')
  const before = audit(file)
  for (const instruction of mixed) {
    const requestKey = randomUUID()
    assert.deepEqual(await call('task.review', { ...ask, question: instruction, requestKey }), failure('disconnected'), instruction)
    const outcome = await call('task.revise', preview({ ...edit, literal:undefined, instruction, requestKey }, 'replace'))
    if (outcome.ok) console.log(channel, instruction, outcome.status, 'versions', audit(file).counts.versions)
    assert.deepEqual(outcome, failure('clarify'), instruction)
    assert.deepEqual(audit(file), before)
  }
  console.log(channel, mixed.length, 'disconnected review and unmarked replace, all tables unchanged')
})

for (const [instruction, literal] of [
  ['改为提交资料的截止日期是周六', '提交资料的截止日期是周六'],
  ['改为请保留原始证据', '请保留原始证据'],
  ['改成下周三', '下周三'], ['改为上线日期另行通知', '上线日期另行通知'],
  ['将这句替换为「请先确认资料，再看看上线了没？」', '请先确认资料，再看看上线了没？'],
  ['改为“他说，明天见。”', '他说，明天见。'],
] as const) test('F52-01 · explicit copy remains literal: ' + instruction, async t => {
  const site = await reviewSite(t)
  const { edit, ask, body, taskId } = example(site.db, site.dir)
  const call = await connect(t, site, 'a', 'http')
  const fact = await call('task.review', ask)
  assert.ok(fact.ok && fact.status === 'reviewed' && fact.outcome === 'supported')
  const request = preview({ ...edit, instruction:literal }, 'replace')
  const confirmed = confirm(request, await call('task.revise', request), literal)
  const saved = await call('task.revise', confirmed)
  assert.ok(saved.ok && saved.status === 'completed' && saved.resultRevision === 4)
  const after = await call('task.read', { taskId })
  success(after)
  assert.equal(after.history[3]!.body, body.slice(0, edit.start) + literal + body.slice(edit.end))
  assert.equal(after.history[2]!.body, body)
  assert.equal(after.personalFinal?.number, 3)
})
