import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { approveRewrite, authorize, testAgent } from './b03-agent.ts'
import { audit, reconcile } from './b043-audit.ts'
import { example, seed } from './b043-fixture.ts'
import { serve } from './b043-legacy.ts'
import { confirm, preview } from './confirm.ts'
import { connect, credential, success } from './driver.ts'
import { fixture } from './fixture.ts'
import { launch } from './gateway.ts'
import { knownEdits, planEdit, type EditSuccess } from './b043-success.ts'

test('S17 client binds a delegated success to the grant actually sent, once', async t => {
  const site = await fixture(t)
  const { edit, body } = example(site.db, site.dir)
  const file = join(site.dir, 'site.sqlite')
  const owner = await connect(t, site, 'a', 'http')
  const helper = await connect(t, site, 'writer', 'mcp')
  const invite = { ...edit, permission: 'revise', helper: 'writer', expiresAt: Date.now() + 120000 }
  const other = await owner('grant.issue', invite)
  const used = await owner('grant.issue', invite)
  success(other)
  success(used)
  assert.notEqual(used.grantId, other.grantId)
  const before = audit(file)
  const input = preview({ ...edit, grantId: used.grantId }, 'replace')
  const expected = body.slice(0, edit.start) + '计划支持离线使用' + body.slice(edit.end)
  const record = planEdit(knownEdits(before), 'writer', input, 4, expected)
  const offer = await helper('task.revise', input)
  assert.equal(record(offer), undefined)
  const accept = confirm(input, offer, undefined)
  const saved = await helper('task.revise', accept)
  const row = record(saved)
  assert.ok(row)
  assert.equal(row.grantIdHash, createHash('sha256').update(used.grantId, 'utf8').digest('hex'))
  assert.equal(record(await helper('task.revise', accept)), undefined)
  const after = audit(file, before)
  reconcile(before, after, [row])
  assert.throws(() => reconcile(before, after, [{ ...row, grantIdHash: createHash('sha256').update(other.grantId).digest('hex') }]))
})

test('S17 shuffled edit successes · delegated literal and assisted previews, and owner without a grant', async t => {
  const root = mkdtempSync(join(tmpdir(), 'bc-journal-'))
  t.after(() => rmSync(root, { recursive: true }))
  const dir = join(root, 'site'), file = join(dir, 'site.sqlite')
  const [first, second, third, fourth] = seed(dir, 2)
  assert.ok(first && second && third && fourth)
  const calls: object[] = []
  const replies = [{ replacement: '到时咱们再核对一遍' }, { replacement: '没网也能用' }]
  const site = await serve(t, dir, undefined, process.cwd(), testAgent(async context => {
    calls.push(context)
    return replies.shift()
  }))
  const owner = await connect(t, site, 'a', 'http')
  await authorize(owner)
  await authorize(await connect(t, site, 'b', 'http'))
  const added = await owner('task.append', {
    taskId: second.taskId, baseVersionId: second.edit.baseVersionId,
    expectedLatestVersionId: second.edit.expectedLatestVersionId, text: '届时进行确认。',
    instruction: '追加提醒', requestKey: 'rewrite-base',
  })
  success(added)
  const read = await owner('task.read', { taskId: second.taskId })
  success(read)
  const body = read.history.at(-1)!.body, fileInfo = read.files.at(-1)!
  const start = body.lastIndexOf('届时进行确认')
  assert.ok(start >= 0)
  const { literal: _second, ...secondScope } = second.edit
  const { literal: _fourth, ...fourthScope } = fourth.edit
  const rewrite = { ...secondScope, start, end: start + 6, excerpt: '届时进行确认',
    fileId: fileInfo.fileId, filename: fileInfo.filename, baseVersionId: added.versionId,
    expectedLatestVersionId: added.versionId, instruction: '口语一点' }
  const jobs = [
    [first.edit, 'a', 'writer', 'direct', first.body, '计划支持离线使用', 4],
    [rewrite, 'a', 'writer', 'model', body, '到时咱们再核对一遍', 5],
    [third.edit, 'b', 'b', 'direct', third.body, '计划支持离线使用', 4],
    [{ ...fourthScope, requestKey: 'simulated', instruction: '口语一点' }, 'b', 'writer', 'model', fourth.body, '没网也能用', 4],
  ] as const
  const prepared = []
  for (const [edit, principal, actor, engine, source, replacement, number] of jobs) {
    const access: { grantId?: string } = {}
    if (actor === 'writer') {
      const issue = await connect(t, site, principal, 'http')
      const grant = await issue('grant.issue', { ...edit, permission: 'revise', helper: actor, expiresAt: Date.now() + 120000 })
      success(grant)
      access.grantId = grant.grantId
    }
    const input = preview({ ...edit, ...access }, engine === 'direct' ? 'replace' : 'rewrite')
    const expected = source.slice(0, edit.start) + replacement + source.slice(edit.end)
    prepared.push({ input, actor, principal, engine, source, replacement, number, expected } as const)
  }
  const before = audit(file)
  const seen = knownEdits(before)
  const journal: EditSuccess[] = []
  const committed = []
  for (const { input, actor, principal, engine, source, replacement, number, expected } of prepared) {
    const record = planEdit(seen, actor, input, number, expected)
    const client = await connect(t, site, actor, 'http')
    const offer = await client('task.revise', input)
    const decision = confirm(input, offer, actor === 'writer' ? undefined : replacement, engine)
    if (actor === 'writer' && engine === 'model') {
      await approveRewrite(await connect(t, site, principal, 'http'), client, decision, source, expected)
    }
    const saved = await client('task.revise', decision)
    const row = record(saved)
    assert.ok(row)
    assert.equal('grantIdHash' in row, actor === 'writer')
    if (input.grantId) assert.equal(row.grantIdHash, createHash('sha256').update(input.grantId).digest('hex'))
    journal.unshift(row)
    committed.push({ actor, decision, saved, record } as const)
  }
  await site.close()
  const cold = await serve(t, dir)
  for (const { actor, decision, saved, record } of committed) {
    for (const channel of ['cli', 'mcp'] as const) {
      const replay = await (await connect(t, cold, actor, channel))('task.revise', decision)
      assert.deepEqual(replay, { ...saved, replayed: true })
      assert.equal(record(replay), undefined)
    }
  }
  await cold.close()
  const after = audit(file, before)
  assert.equal(after.edits.length - before.edits.length, 4)
  assert.equal(journal.length, 4)
  assert.deepEqual(calls, [
    { operation: 'rewrite', excerpt: rewrite.excerpt, instruction: rewrite.instruction },
    { operation: 'rewrite', excerpt: fourth.edit.excerpt, instruction: '口语一点' },
  ])
  console.log('four new edits, three delegation hashes, two assisted previews, eight cold replays')
  reconcile(before, after, journal)
  const swapped = journal.map((row, n) => n === 0 ? { ...row, grantIdHash: journal[2]!.grantIdHash } : row)
  assert.throws(() => reconcile(before, after, swapped))
})

test('S17 client counts the first recovered edit receipt after loss, never a baseline or duplicate receipt', async t => {
  const root = mkdtempSync(join(tmpdir(), 'bc-lost-edit-'))
  t.after(() => rmSync(root, { recursive: true }))
  const dir = join(root, 'site'), file = join(dir, 'site.sqlite')
  const { edit, body } = seed(dir, 1)[0]!
  const site = await serve(t, dir)
  const owner = await connect(t, site, 'a', 'http')
  const issue = await owner('grant.issue', { ...edit, permission: 'revise', helper: 'writer', expiresAt: Date.now() + 120000 })
  success(issue)
  const before = audit(file)
  const input = preview({ ...edit, grantId: issue.grantId }, 'replace')
  const expected = body.slice(0, edit.start) + '计划支持离线使用' + body.slice(edit.end)
  const record = planEdit(knownEdits(before), 'writer', input, 4, expected)
  const helper = await connect(t, site, 'writer', 'http')
  const decision = confirm(input, await helper('task.revise', input), undefined)
  await site.close()
  const loss = await launch(t, dir, 'loss')
  const dropped = once(loss.child, 'message')
  await assert.rejects(fetch(loss.url + '/api/v1/task.revise', { method: 'POST', headers: {
    Authorization: 'Bearer ' + credential(loss, 'writer'), 'Content-Type': 'application/json',
  }, body: JSON.stringify(decision) }), /fetch failed/)
  assert.deepEqual((await dropped)[0], { dropped: 200 })
  await loss.close()
  const cold = await serve(t, dir)
  const cli = await connect(t, cold, 'writer', 'cli')
  const mcp = await connect(t, cold, 'writer', 'mcp')
  const restored = await cli('task.revise', decision)
  assert.ok(restored.ok && restored.status === 'completed' && restored.replayed)
  const repeated = await mcp('task.revise', decision)
  assert.deepEqual(repeated, restored)
  await cold.close()
  const after = audit(file, before)
  assert.equal(after.edits.length - before.edits.length, 1)
  const entry = record(restored)
  console.log('dropped HTTP 200, cold CLI + MCP same receipt, one delivery, new journal rows', Number(!!entry))
  assert.ok(entry)
  assert.equal(entry.receiptId, restored.receiptId)
  assert.equal(record(repeated), undefined)
  const restarted = planEdit(knownEdits(before, [entry]), 'writer', input, 4, expected)
  assert.equal(restarted(repeated), undefined)
  const nextRun = planEdit(knownEdits(after), 'writer', input, 4, expected)
  assert.equal(nextRun(restored), undefined)
  assert.equal(entry.grantIdHash, createHash('sha256').update(issue.grantId).digest('hex'))
  reconcile(before, after, [entry])
})
