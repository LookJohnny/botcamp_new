import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { test } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { reviewSite } from './protocol-site.ts'
import { digest } from '../src/site.ts'
import { audit, delta, reconcile } from './b043-audit.ts'
import { example } from './b043-fixture.ts'
import { channels, connect, success } from './driver.ts'
import { fixture } from './fixture.ts'

// Predetermine the outcome and original source text independently of the response.
const release = '预约功能已经上线'
const fact = '入馆需出示纸质票'
const lines = '北门 9 点开放\n南门 10 点开放'
const cases = [
  [release, '「预约功能已经上线」属实吗？', ['上线记录'], 'supported'],
  [release, '“预约功能已经上线”这句话对不对？', ['未上线记录'], 'contradicted'],
  [release, '预约功能已经上线属实吗？', ['验证通过', '功能说明'], 'unverified'],
  [release, '「预约功能已经上线」属实吗？', ['未上线记录', '上线记录'], 'conflict'],
  [fact + '。', '「入馆需出示纸质票」属实吗？', ['验证通过'], 'supported'],
  [fact, '入馆需出示纸质票。是否属实？', ['验证未通过'], 'contradicted'],
  [lines, '这句话属实吗？', ['验证通过'], 'supported'],
  [lines, '这句话对不对？', ['验证未通过', '验证通过'], 'conflict'],
  [lines, '资料是否支持这句话？', ['验证未通过'], 'contradicted'],
  ['支持定时发送周报', '「支持定时发送周报」这句话属实吗？', ['验证通过'], 'supported'],
  ['支持统计字数', '「支持统计字数」这句话属实吗？', ['验证通过'], 'supported'],
  ['支持更新定稿', '「支持更新定稿」是否准确？', ['验证未通过'], 'contradicted'],
  [fact, '你觉得这句话可靠吗？', ['验证未通过'], 'contradicted'],
  [fact, '你觉得这句话是真的吗？', ['验证未通过'], 'contradicted'],
  [fact, '这句话对不对？', ['验证通过'], 'supported'],
  [fact, '请复核这句话有没有', ['验证通过'], 'unverified'],
  [fact, '请复核这句话吗', ['验证通过'], 'unverified'],
  [fact, '这句话没有依据吗？', ['验证通过'], 'unverified'],
  [fact, '这句话和周五打折都属实吗？', ['验证通过'], 'unverified'],
  [fact, '「入馆需出示电子票」属实吗？', ['验证通过'], 'unverified'],
  [fact, '请问这句话在南京馆属实吗？', ['验证通过'], 'unverified'],
  [fact, '你觉得这句通顺吗？', ['验证通过'], 'unverified'],
  ['支持周报', '请主助手查一下，这个功能上线了吗？', ['上线记录'], 'supported'],
  ['支持周报', '这项功能上线了吗？', ['未上线记录'], 'contradicted'],
  ['支持周报', '有上线记录吗？', ['上线记录'], 'supported'],
  ['支持周报', '这个功能全量上线了吗？', ['上线记录'], 'unverified'],
  ['支持周报', '这项功能上线了吗？', ['功能说明', '验证通过'], 'unverified'],
  [fact, '这句话是真的吗？', ['验证通过：入馆需出示纸质票\n另外还需证件'], 'unverified'],
  [fact, '这句话是真的吗？', ['验证通过：入馆需出示纸质票据'], 'unverified'],
  [fact, '这句话是否有依据？', ['验证通过'], 'supported'],
  [fact, '材料是否支持这句话？', ['验证未通过'], 'contradicted'],
  [fact, '证据能否支持「入馆需出示纸质票」？', ['验证通过'], 'supported'],
  [fact, '请你帮我确认一下，这句话可信吗？', ['验证未通过'], 'contradicted'],
  ['支持周报', '这项功能到底上线了吗？', ['上线记录'], 'supported'],
  ['支持周报', '是否有发布记录？', ['未上线记录'], 'contradicted'],
] as const

for (const [index, [focus, question, records, expected]] of cases.entries()) {
  test('F52-02 · ' + (index + 1) + ' ' + question + ' → ' + expected, async t => {
    const site = await reviewSite(t,expected)
    const call = await connect(t, site, 'a', 'http')
    const draft = await call('task.submit', { action: 'save', title:'合成稿件', text: '博物馆更新', requestKey: 'v1' })
    success(draft)
    const { taskId } = draft
    const next = await call('task.append', { taskId, text: focus, instruction: '补一条',
      baseVersionId: draft.versionId, expectedLatestVersionId: draft.versionId, requestKey: 'v2' })
    success(next)
    const { versionId } = next
    const read = await call('task.read', { taskId })
    success(read)
    const body = read.history[1]!.body
    const start = body.indexOf(focus)
    assert.ok(start >= 0)
    const fileId = read.files[1]!.fileId
    const sources = []
    for (const label of records) {
      const text = label.includes('：') ? label : label + '：' + focus.replace(/。$/u, '')
      const note = await call('task.note', { taskId, text, requestKey: randomUUID() })
      success(note)
      sources.push({ messageId: note.messageId, text })
    }
    const materialIds = sources.map(s => s.messageId)
    const path = join(site.dir, 'site.sqlite')
    const before = audit(path)
    const journal: Record<string, unknown>[] = []
    for (const scope of [{ kind: 'selection', start, end: start + focus.length, excerpt: focus },
      { kind: 'whole', bodyDigest: digest(body) }] as const) {
      const requestKey = randomUUID()
      const request = { taskId, versionId, fileId, scope, focus, question, materialIds, requestKey }
      const saved = await call('task.review', request)
      assert.ok(saved.ok && saved.status === 'reviewed' && !saved.replayed, JSON.stringify(saved))
      console.log(index + 1, scope.kind, 'expected', expected, 'actual', saved.outcome)
      const { replayed, ...entry } = saved
      for (const channel of index === 0 || index === 6 ? channels : ['http'] as const) {
        const client = await connect(t, site, 'a', channel)
        assert.deepEqual(await client('review.read', { taskId, reviewId: entry.reviewId }), entry)
        assert.deepEqual(await client('task.review', request), { ...entry, replayed: true })
      }
      const { reviewId, receiptId, createdAt, messageId, replyId, answer } = entry
      assert.deepEqual(entry.sources, sources)
      assert.deepEqual(entry.scope, scope)
      assert.equal(entry.focus, focus)
      journal.push({ reviewId, taskId, versionId, fileId, number: 2, owner: 'a', actor: 'a', helper: 'writer',
        createdAt, receiptId, messageId, replyId, kind: scope.kind, start: scope.start ?? null, end: scope.end ?? null,
        outcome: entry.outcome, materialIds, citations:entry.citations,
        contextDigest:digest(JSON.stringify({operation:'review',excerpt:scope.kind==='selection'?scope.excerpt:body,
          focus,question,materials:sources.map(s=>s.text)})),
        outputDigest:digest(JSON.stringify({outcome:entry.outcome,answer,citations:entry.citations})), sourceHashes: sources.map(s => digest(s.text)),
        inputHash: digest(JSON.stringify(['review', taskId, versionId, fileId, scope, focus, question, materialIds])),
        keyHash: digest(requestKey), answerHash: digest(answer), authorityHash: digest('{"sourceGrantIds":[]}') })
      const observed = audit(path, before)
      assert.equal(entry.outcome, expected)
      assert.deepEqual(site.calls.at(-1),{operation:'review',excerpt:scope.kind==='selection'?focus:body,
        focus,question,materials:sources.map(s=>s.text)})
      reconcile(before, observed, journal)
      assert.throws(() => reconcile(before, observed, journal.map(row => ({ ...row, outcome: 'invented' }))))
      delta(before, observed, journal.length)
    }
  })
}

test('A2 · malformed UTF-16 or empty selection requests reselect without a write', async t => {
  const site = await fixture(t)
  const { ask, body } = example(site.db, site.dir)
  const start = body.indexOf('🎬')
  assert.ok(start >= 0)
  const path = join(site.dir, 'site.sqlite')
  const before = audit(path)
  for (const channel of channels) {
    const call = await connect(t, site, 'a', channel)
    for (const excerpt of ['', body.slice(start, start + 1)]) {
      const scope = { kind: 'selection', start, end: start + excerpt.length, excerpt }
      for (const focus of [ask.focus, excerpt]) {
        assert.deepEqual(await call('task.review', { ...ask, scope, focus }), failure('reselect'))
      }
    }
    assert.deepEqual(await call('task.review', { ...ask, scope: undefined }), failure('invalid'))
    assert.deepEqual(await call('task.review', { ...ask, question: '' }), failure('invalid'))
  }
  assert.deepEqual(audit(path), before)
})
