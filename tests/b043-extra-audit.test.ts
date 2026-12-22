import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { AuditFailure, audit, classifyAuditError, delta } from './b043-audit.ts'
import { connect, success, type Channel } from './driver.ts'
import { example } from './b043-fixture.ts'
import { reviewSite } from './protocol-site.ts'

type Sample = readonly [string, string, string, readonly string[], 'supported' | 'contradicted' | 'conflict' | 'unverified', boolean?]
const offline = '支持离线使用', live = '预约功能已经上线'
const yes = '验证通过：支持离线使用', no = '验证未通过：支持离线使用'
const up = '上线记录：预约功能已经上线', down = '未上线记录：预约功能已经上线'
// Labels come from the specified claim and supplied notes, before running either judge.
// A final true adds the same selection via both CLI and stdio MCP (24 HTTP + 10).
const divergence: Sample[] = [
  ['D1-01', offline, '请问。资料是否支持这句话？', [yes], 'supported', true],
  ['D1-02', live, '主助手！资料是否支持这句话？', [up, down], 'conflict', true],
  ['D1-03', live, '请复核。资料是否支持这句话？', [down], 'contradicted'],
  ['D1-04', offline, '，资料是否支持这句话？', [yes], 'supported'],
  ['D2-01', offline, '资料是否支持？这句话', [yes], 'supported', true],
  ['D2-02', offline, '资料是否支持。这句话', [no], 'contradicted'],
  ['D2-03', offline, '请问，资料是否支持！这句话？', [yes, no], 'conflict'],
  ['D3-01', offline, '资料，是否支持这句话？', [yes], 'supported', true],
  ['D3-02', offline, '资料是否支持，这，句话？', [yes], 'supported'],
  ['D4-01', offline, '主助手。这句，这句话属实吗？', [yes], 'supported', true],
  ['D4-02', offline, '请主助手。这句，这句话，上线了吗？', ['上线记录：支持离线使用'], 'supported'],
  ['D4-03', offline, '请问！这句这句话属实吗？', [no], 'contradicted'],
]
const missed: Sample[] = [
  ['FN-01', offline, '请帮我看看，这句话属实吗？', [yes], 'supported'],
  ['FN-02', offline, '请查一查这句话属实吗？', [yes], 'supported'],
  ['FN-03', offline, '请您查一下，这句话属实吗？', [yes], 'supported'],
  ['FN-04', offline, '这个功能是不是上线了？', ['上线记录：支持离线使用'], 'supported'],
  ['FN-05', offline, '到底这句话属实吗？', [yes], 'supported'],
  ['FN-06', offline, '这句话，资料是否支持？', [yes], 'supported'],
  ['FN-07', offline, '这一项功能上线了吗？', ['上线记录：支持离线使用'], 'supported'],
  ['FN-08', '下周开放', '请查下周开放属实吗？', ['验证通过：下周开放'], 'supported'],
]

async function review(t: TestContext, sample: Sample, whole: boolean, channel: Channel) {
  const [id, focus, question, notes, expected] = sample
  const site = await reviewSite(t,expected)
  const http = await connect(t, site, 'a', 'http')
  const call = channel === 'http' ? http : await connect(t, site, 'a', channel)
  const draft = await http('task.submit', { action: 'save',title:'核对', text: '核对 🎙\n' + focus + '\n' + focus, requestKey: randomUUID() })
  success(draft)
  const { taskId } = draft
  let versionId = draft.versionId
  if (focus.includes('\n')) {
    // Organize formats each line. Append preserves a verbatim multi-line claim.
    const next = await http('task.append', { taskId, baseVersionId: versionId, expectedLatestVersionId: versionId,
      text: focus + '\n' + focus, instruction: '逐字追加', requestKey: randomUUID() })
    success(next)
    versionId = next.versionId
  }
  const read = await http('task.read', { taskId })
  success(read)
  const body = read.history.at(-1)!.body, fileId = read.files.at(-1)!.fileId
  const start = body.lastIndexOf(focus)
  assert.ok(start > body.indexOf(focus) && body.indexOf(focus) >= 0)
  const sources = []
  for (const text of notes) {
    const saved = await http('task.note', { taskId, text, requestKey: randomUUID() })
    success(saved)
    sources.push({ text, messageId: saved.messageId })
  }
  const scope = whole ? { kind: 'whole', bodyDigest: createHash('sha256').update(body).digest('hex') }
    : { kind: 'selection', start, end: start + focus.length, excerpt: focus }
  const request = { taskId, versionId, fileId, scope, focus, question, materialIds: sources.map(s => s.messageId), requestKey: randomUUID() }
  const file = join(site.dir, 'site.sqlite')
  const before = audit(file)
  const result = await call('task.review', request)
  assert.ok(result.ok && result.status === 'reviewed', JSON.stringify({ id, status: result.ok ? result.status : result.error }))
  const { replayed, ...entry } = result
  assert.equal(replayed, false)
  assert.deepEqual([entry.taskId, entry.versionId, entry.fileId, entry.focus, entry.question, entry.scope, entry.sources],
    [taskId, versionId, fileId, focus, question, scope, sources])
  assert.deepEqual(await http('review.read', { taskId, reviewId: entry.reviewId }), entry)
  assert.deepEqual(await http('task.review', request), { ...entry, replayed: true })
  const cli = spawnSync(process.execPath, ['tests/b043-audit.ts', file], { encoding: 'utf8' })
  assert.deepEqual(site.calls,[{operation:'review',excerpt:whole?body:focus,focus,question,materials:notes}])
  console.log('F52_LEDGER', JSON.stringify({ id, scope: scope.kind, channel, url: site.url, expected,
    product: entry.outcome, exit: cli.status, error: cli.stderr.trim() }))
  assert.deepEqual([entry.outcome, cli.status], [expected, 0], cli.stderr)
  const after = delta(before, audit(file, before), 1)
  assert.deepEqual(JSON.parse(cli.stdout), after)
}

for (const item of [...divergence, ...missed]) {
  const channels: Channel[] = item[5] ? ['http', 'cli', 'mcp'] : ['http']
  for (const channel of channels) {
    test('F52 ledger · ' + item[0] + ' · selection · ' + channel, t => review(t, item, false, channel))
  }
  if (divergence.includes(item)) test('F52 ledger · ' + item[0] + ' · whole · http', t => review(t, item, true, 'http'))
}

// Independent cases. The focus and note body are literal, including internal
// spaces and line breaks. The lead-in and any pointers belong to the question.
const museum = '北馆 9 点开放，南馆 8 点开放'
const nested = '点击「安全」中的『导出』\n再按“确认”'
const check = '验证通过：' + museum
const more: Sample[] = [
  ['X01', '周一开门', '请问下周一开门属实吗？', ['验证通过：周一开门'], 'unverified'],
  ['X02', offline, '这句，这句，这句话属实吗？', [yes], 'supported'],
  ['X03', offline, '请，问。资料是否支持这句话？', [yes], 'supported'],
  ['X04', offline, '主。助！手。帮我查一下这句话属实吗？', [no], 'contradicted'],
  ['X05', '周一开门', '请核实下周一开门属实吗？', ['验证通过：周一开门'], 'unverified'],
  ['H49', offline, '主助手！\n请问，资料是否支持这句原话？', [yes], 'supported'],
  ['H50', offline, '主助手！\n请问，资料是否支持这句原话？', [no], 'contradicted'],
  ['H52', offline, '主助手！\n请问，资料是否支持这句原话？', [yes, no], 'conflict'],
  ['H80', offline, '请问，「支持离线使用」和「支持夜间播报」两项都通过验证了吗？', [yes], 'unverified'],
  ['B01', museum, '麻烦，主 助手！材料 能 否\n支 持？该句，该句话？', [check], 'supported'],
  ['B02', museum, '请问！这句话，资料是否支持？', ['验证未通过：' + museum], 'contradicted'],
  ['B03', museum, '请核实。该句，是否属实？', ['验证未通过：' + museum, check], 'conflict'],
  ['B04', museum, '资料是否支持“北馆 9 点开放，西馆 8 点开放”？', [check], 'unverified'],
  ['B05', museum, '请问！资料是否支持这句话？', ['验证通过：北馆 9 点开放，西馆 8 点开放'], 'unverified'],
  ['B06', museum, '这句话在节日期间也属实吗？', [check], 'unverified'],
  ['B07', museum, '请问。资料是否支持这句话？', [], 'unverified'],
  ['B08', museum, '请查一下，北馆9点开放，南馆8点开放属实吗？', [check], 'unverified'],
  ['B09', nested, '主助手！资料，是否支持「  ' + nested + ' 」？', ['验证通过：' + nested], 'supported'],
  ['B10', nested, '请您核对一下，这句「' + nested + '」属实吗？', ['验证未通过：' + nested], 'contradicted'],
  ['B11', nested, '资料是否支持「' + nested + '」？', ['验证通过：' + nested.replace('\n', ' ')], 'unverified'],
  ['B12', nested, '这句「' + nested.replace('安全', '共享') + '」对吗？', ['验证通过：' + nested], 'unverified'],
  ['B13', nested, '请复核！「' + nested + '」这句话可靠吗？', ['验证通过：' + nested, '验证未通过：' + nested], 'conflict'],
  ['B14', nested, '请查一查，『' + nested + '」属实吗？', ['验证通过：' + nested], 'unverified'],
  ['B15', '支持导出', '到底，这项功能是不是上线了？', ['验证通过：支持导出', '功能说明：支持导出'], 'unverified'],
  ['B16', '支持导出', '到底，这项功能是不是上线了？', ['未上线记录：支持导出'], 'contradicted'],
  ['B17', '支持导出', '这一项功能上线了吗？', ['未上线记录：支持导入', '上线记录：支持导出'], 'supported'],
  ['B18', '支持导出', '主助手！这项功能，已经上线了吗？', ['未上线记录：支持导出', '上线记录：支持导出'], 'conflict'],
  ['B19', '支持导出', '这个功能是不是还没有上线？', ['上线记录：支持导出'], 'unverified'],
  ['B20', '支持导出', '主助手！资料是否支持这句话？', ['上线记录：支持导出'], 'unverified'],
  ['B21', '查资料不收费', '请问！「查资料不收费」这句话是真的吗？', ['验证通过：查资料不收费'], 'supported'],
  ['B22', '下行通道封闭', '请查下行通道封闭属实吗？', ['验证未通过：下行通道封闭'], 'contradicted'],
  ['B23', museum, '请您看一看，资料是否支持这句话？', [check], 'supported'],
  ['B24', museum, '这句读起来顺口吗？', [check], 'unverified'],
]
for (const item of more) {
  for (const whole of [false, true]) {
    test('F52 ledger · ' + item[0] + (whole ? ' · whole' : ' · selection'), t => review(t, item, whole, 'http'))
  }
}

test('F52 ledger · separate snapshots reject verdict, answer, source and subject faults without a baseline', async t => {
  const site = await reviewSite(t)
  const { ask } = example(site.db, site.dir)
  const call = await connect(t, site, 'a', 'http')
  const original = join(site.dir, 'site.sqlite')
  const before = audit(original)
  const record = await call('task.review', ask)
  assert.ok(record.ok && record.status === 'reviewed')
  assert.equal(record.outcome, 'supported')
  const clean = delta(before, audit(original, before), 1)
  for (const fault of ['outcome', 'answer', 'source', 'subject'] as const) {
    await t.test(fault, async () => {
      const file = join(site.dir, fault + '.sqlite')
      await backup(site.db, file)
      assert.deepEqual(audit(file), clean)
      const db = new DatabaseSync(file)
      try {
        if (fault === 'outcome') {
          assert.equal(db.prepare("UPDATE reviews SET outcome='contradicted' WHERE id=?").run(record.reviewId).changes, 1)
        } else if (fault === 'answer') {
          // The marker and disclaimer still look correct. The evidence type is false.
          assert.equal(db.prepare('UPDATE reviews SET answer=? WHERE id=?').run(
            '所选本地资料有对应的“上线记录”记录。仅核对记录，未独立实测或联网。', record.reviewId).changes, 1)
        } else if (fault === 'source') {
          // Semantically identical, different bytes from those accepted for this note.
          assert.equal(db.prepare('UPDATE messages SET text=? WHERE id=?').run('验证通过:支持离线使用', ask.materialIds[0]!).changes, 1)
        } else {
          // The receipt alone looks consistent. The original call still binds the actual question.
          const question = '资料是否支持「支持在线使用」？'
          const digest = createHash('sha256').update(JSON.stringify(['review', ask.taskId, ask.versionId, ask.fileId,
            ask.scope, ask.focus, question, ask.materialIds])).digest('hex')
          assert.equal(db.prepare('UPDATE reviews SET question=? WHERE id=?').run(question, record.reviewId).changes, 1)
          assert.equal(db.prepare('UPDATE receipts SET request_digest=? WHERE id=?').run(digest, record.receiptId).changes, 1)
        }
      } finally { db.close() }
      assert.throws(() => audit(file), error=>error instanceof AuditFailure && classifyAuditError(error)==='audit_conflict')
    })
  }
  assert.deepEqual(audit(original), clean)
})
