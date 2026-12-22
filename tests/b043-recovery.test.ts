import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { failure, type RequestFor } from '../packages/contracts/index.ts'
import { audit, delta, reconcile } from './b043-audit.ts'
import { agentId, consent } from './b041-fixture.ts'
import { seed } from './b043-fixture.ts'
import { confirm, preview } from './confirm.ts'
import { channels, connect, credential, success } from './driver.ts'
import { launch } from './gateway.ts'

const sha = (text: string) => createHash('sha256').update(text).digest('hex')
const supported = { outcome: 'supported', answer: '合成复核答复甲。', citations: [0] }
const unverified = { outcome: 'unverified', answer: '合成复核答复乙。', citations: [] }
const conflict = { outcome: 'conflict', answer: '合成复核答复丙。', citations: [1, 0] }
const contradicted = { outcome: 'contradicted', answer: '合成复核答复丁。', citations: [0] }

async function reviewServer(t: TestContext, dir: string, mode: string, ...replies: object[]) {
  const server = await launch(t, dir, mode, 'review')
  const armed = once(server.child, 'message')
  server.child.send(replies)
  assert.equal((await armed)[0], 'armed')
  const events = () => server.log().trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
  return { ...server, events }
}

function storedCall(file: string, key: string) {
  const db = new DatabaseSync(file, { readOnly: true, timeout: 5000 })
  try {
    const rows = db.prepare(`SELECT call_id, state, context_digest, output_digest, proposal, receipt FROM agent_calls
      WHERE actor='a' AND operation='review' AND request_key=?`).all(key)
    assert.equal(rows.length, 1)
    return rows[0]!
  } finally { db.close() }
}

async function prepare(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'b043-fault-'))
  const dir = join(root, 'site')
  t.after(() => rmSync(root, { recursive: true }))
  const data = seed(dir, 1)[0]!
  const file = join(dir, 'site.sqlite')
  const server = await reviewServer(t, dir, 'normal')
  const owner = await connect(t, server, 'a', 'http')
  const info = await owner('agent.info')
  assert.ok(info.ok && info.available && !info.enabled && info.agentId === agentId)
  await consent(owner)
  const read = await owner('task.read', { taskId: data.taskId })
  success(read)
  const { discussion } = read
  const body = read.history[2]!.body
  assert.equal(body, data.body)
  await server.close()
  assert.deepEqual(server.events(), [])
  // Select original notes from the owner's pre-send read, never the answer.
  function expected({ scope, focus, question, materialIds }:
    Omit<RequestFor<'task.review'>, 'materialIds'> & { materialIds: readonly string[] }) {
    const sources = materialIds.map(messageId => {
      const note = discussion.find(row => row.kind === 'note' && row.messageId === messageId)
      assert.ok(note)
      return { messageId, text: note.text }
    })
    const contextDigest = sha(JSON.stringify({ operation: 'review', excerpt: scope.kind === 'selection' ? scope.excerpt : body,
      focus, question, materials: sources.map(source => source.text) }))
    return { sources, contextDigest }
  }
  const before = audit(file)
  assert.equal(before.journalMode, 'wal')
  return { ...data, dir, file, expected, before, inspect: () => audit(file, before) }
}

// Keep a real read transaction open across a second process's commit. The
// previous review must survive a subsequent crash with its WAL still active.
async function commitDuringRead(t: TestContext, site: Awaited<ReturnType<typeof prepare>>, first: Awaited<ReturnType<typeof launch>>) {
  const { dir, file, whole, taskId, before, inspect } = site
  const writer = await reviewServer(t, dir, 'normal', unverified)
  const { contextDigest } = site.expected(whole)
  assert.notEqual(writer.child.pid, first.child.pid)
  const submit = await connect(t, writer, 'a', 'http')
  const read = await connect(t, first, 'a', 'http')
  const observer = new DatabaseSync(file, { readOnly: true })
  try {
    observer.exec('BEGIN')
    const count = () => observer.prepare('SELECT count(*) n FROM reviews').get()!.n
    assert.equal(count(), 0)
    const accepted = await submit('task.review', whole)
    assert.ok(accepted.ok && accepted.status === 'reviewed')
    const { replayed, ...saved } = accepted
    assert.equal(replayed, false)
    assert.equal(saved.outcome, 'unverified')
    await writer.close()
    assert.deepEqual(writer.events(), [{ contextDigest }])
    assert.deepEqual(await read('review.read', { taskId, reviewId: saved.reviewId }), saved)
    const committed = delta(before, inspect(), 1)
    assert.equal(committed.reviews[0]!.receiptId, saved.receiptId)
    assert.equal(count(), 0)
    observer.exec('COMMIT')
    assert.equal(count(), 1)
    console.log('WAL reader snapshot 0, peer committed 1, refreshed 1', first.child.pid, writer.child.pid, saved.receiptId)
    return { committed, saved }
  } finally { observer.close() }
}

for (const scenario of ['abort', 'kill', 'loss', 'kill-wal']) test('S17-A3 · ' + scenario + ' and cold cross-channel replay',
  { timeout: 25000 }, async t => {
    const mode = scenario === 'kill-wal' ? 'kill' : scenario
    const site = await prepare(t)
    const { dir, file, ask, taskId } = site
    const { contextDigest } = site.expected(ask)
    const first = await reviewServer(t, dir, mode, supported)
    const prior = scenario === 'kill-wal' ? await commitDuringRead(t, site, first) : undefined
    const before = prior?.committed ?? site.before
    const inspect = () => audit(file, before)
    const dropped = mode === 'loss' ? once(first.child, 'message') : undefined
    const response = fetch(first.url + '/api/v1/task.review', { method: 'POST', headers: {
      Authorization: 'Bearer ' + credential(first, 'a'), 'Content-Type': 'application/json',
    }, body: JSON.stringify(ask) })
    if (mode === 'abort') {
      const http = await response
      assert.equal(http.status, 503)
      assert.deepEqual(await http.json(), failure('unavailable'))
    } else await assert.rejects(response, /fetch failed/)
    if (dropped) assert.deepEqual((await dropped)[0], { dropped: 200 })
    const live = dropped ? delta(before, inspect(), 1) : undefined
    await first.close()
    if (prior) {
      const bytes = statSync(file + '-wal').size
      assert.ok(bytes > 32, 'expected WAL frames after SIGKILL')
      console.log('WAL bytes after SIGKILL, before recovery', bytes)
    }
    const [invocation, cut, ...extra] = first.events()
    assert.deepEqual(invocation, { contextDigest })
    assert.deepEqual(extra, [])
    if (dropped) assert.equal(cut, undefined)
    else {
      const visible = { ...before.counts }
      if (visible.agent_calls !== undefined) visible.agent_calls++
      assert.deepEqual(cut.visible, visible)
      assert.deepEqual(cut.staged, { reviews: before.counts.reviews! + 1, receipts: before.counts.receipts,
        messages: before.counts.messages! + 2, versions: before.counts.versions })
    }
    const call = storedCall(file, ask.requestKey)
    assert.equal(call.state, dropped ? 'completed' : 'ready')
    assert.equal(call.context_digest, contextDigest)
    assert.equal(call.output_digest, sha(JSON.stringify(supported)))
    assert.equal(call.proposal, dropped ? null : JSON.stringify(supported))
    const committed = delta(before, inspect(), Number(!!dropped))
    assert.equal(call.receipt, dropped ? committed.reviews.at(-1)!.receiptId : null)
    if (live) assert.deepEqual(committed, live)
    console.log(scenario, committed.journalMode, dropped ? '200 dropped at response.end' : first.log().trim(), 'cold', JSON.stringify(committed.counts))
    const cold = await reviewServer(t, dir, 'retry')
    const cli = await connect(t, cold, 'a', 'cli')
    const submitted = await cli('task.review', ask)
    assert.ok(submitted.ok && submitted.status === 'reviewed')
    const { replayed, ...saved } = submitted
    assert.equal(replayed, !!dropped)
    assert.equal(saved.outcome, 'supported')
    assert.equal(saved.answer, supported.answer)
    assert.deepEqual(saved.citations, supported.citations)
    // node:sqlite rows have no prototype. Compare all six columns and
    // the row prototype, changing only the three delivery fields.
    const expected=Object.assign(Object.create(Object.getPrototypeOf(call)),call,
      {state:'completed',proposal:null,receipt:saved.receiptId})
    assert.deepEqual(storedCall(file, ask.requestKey),expected)
    if (dropped) assert.equal(saved.receiptId, committed.reviews[0]!.receiptId)
    const retried = delta(before, inspect(), 1)
    assert.equal(retried.reviews.at(-1)!.receiptId, saved.receiptId)
    await cold.close()
    assert.deepEqual(cold.events(), [])
    const final = await reviewServer(t, dir, 'reopen')
    for (const channel of channels) {
      const client = await connect(t, final, 'a', channel)
      if (prior) assert.deepEqual(await client('task.review', site.whole), { ...prior.saved, replayed: true })
      assert.deepEqual(await client('task.review', ask), { ...saved, replayed: true })
      assert.deepEqual(await client('review.read', { taskId, reviewId: saved.reviewId }), saved)
      const read = await client('task.read', { taskId })
      success(read)
      assert.equal(read.history.length, 3)
      assert.equal(read.personalFinal?.versionId, ask.versionId)
    }
    await final.close()
    assert.deepEqual(final.events(), [])
    const after = delta(before, inspect(), 1)
    if (dropped) assert.deepEqual(after, committed)
    assert.deepEqual(after, retried)
    console.log('HTTP, CLI, stdio MCP after second restart', after.journalMode, JSON.stringify(after.counts), saved.receiptId)
  })

// Both servers acknowledge receipt of the headers before either gets a body.
for (const mode of ['same', 'range', 'material', 'question', 'edit']) test('S17-A3 · synchronized two-process ' + mode,
  { timeout: 20000 }, async t => {
    const { dir, body, taskId, ask, edit, materials, before, inspect, expected } = await prepare(t)
    const second = mode === 'question' ? unverified : mode === 'material' ? contradicted : supported
    const servers = await Promise.all([reviewServer(t, dir, 'barrier', supported), reviewServer(t, dir, 'barrier', second)])
    assert.notEqual(servers[0].child.pid, servers[1].child.pid)
    const start = body.indexOf(ask.focus)
    assert.ok(start >= 0 && start < ask.scope.start)
    const alternate = mode === 'range' ? { ...ask, scope: { ...ask.scope, start, end: start + ask.focus.length } } :
      mode === 'material' ? { ...ask, materialIds: [materials[2]!] } :
      mode === 'question' ? { ...ask, question: '这个功能上线了吗？' } : ask
    const planned = [expected(ask), expected(alternate)] as const
    const bodies: object[] = [ask, alternate]
    if (mode === 'edit') {
      const request = preview(edit, 'replace')
      const owner = await connect(t, servers[0], 'a', 'http')
      bodies[1] = confirm(request, await owner('task.revise', request), '计划支持离线使用')
      const draft = await owner('task.read', { taskId })
      success(draft)
      assert.equal(draft.history.length, 3)
    }
    const calls = servers.map((server, i) => {
      const ready = once(server.child, 'message')
      const action = mode === 'edit' && i === 1 ? 'task.revise' : 'task.review'
      const req = request(server.url + '/api/v1/' + action, { method: 'POST', headers: {
        'Content-Type': 'application/json', Authorization: 'Bearer ' + credential(server, 'a'), 'X-Burst': '1',
      } })
      const response = once(req, 'response').then(async ([res]) => {
        let raw = ''
        for await (const chunk of res) raw += chunk
        const result = JSON.parse(raw)
        assert.equal(res.statusCode, result.ok ? 200 : 409)
        return result
      })
      req.flushHeaders()
      return { ready, submit: () => req.end(JSON.stringify(bodies[i])), response }
    })
    for (const call of calls) assert.equal((await call.ready)[0], 'ready')
    for (const call of calls) call.submit()
    const results = await Promise.all(calls.map(c => c.response))
    const index = results.findIndex(r => r.ok && r.status === 'reviewed')
    assert.ok(index === 0 || index === 1)
    const { replayed, ...winner } = results[index]
    if (mode !== 'same') assert.equal(replayed, false)
    const original = index === 0 ? ask : alternate
    assert.equal(winner.number, 3)
    assert.deepEqual(winner.scope, original.scope)
    assert.equal(winner.question, original.question)
    assert.deepEqual(winner.sources.map((s: { messageId: string }) => s.messageId), original.materialIds)
    const output = index === 0 ? supported : second
    assert.equal(winner.outcome, output.outcome)
    assert.equal(winner.answer, output.answer)
    assert.deepEqual(winner.citations, output.citations)
    assert.deepEqual(winner.sources, planned[index].sources)
    if (mode === 'same') {
      assert.deepEqual(results.map(r => r.replayed).sort(), [false, true])
      assert.deepEqual(results[1 - index], { ...winner, replayed: !replayed })
    }
    else if (mode === 'edit') {
      assert.equal(results[1].status, 'completed')
      assert.equal(results[1].resultRevision, 4)
      assert.equal(results[1].baseVersionId, ask.versionId)
    } else assert.deepEqual(results[1 - index], failure('conflict'))
    await Promise.all(servers.map(s => s.close()))
    assert.deepEqual(servers.flatMap(s => s.events()), [{ contextDigest: planned[index].contextDigest }])
    const cold = await launch(t, dir, 'reopen')
    const client = await connect(t, cold, 'a', 'http')
    assert.deepEqual(await client('task.review', original), { ...winner, replayed: true })
    assert.deepEqual(await client('review.read', { taskId, reviewId: winner.reviewId }), winner)
    const read = await client('task.read', { taskId })
    success(read)
    assert.equal(read.history.length, mode === 'edit' ? 4 : 3)
    assert.equal(read.history[2]!.body, body)
    assert.equal(read.personalFinal?.versionId, ask.versionId)
    if (mode === 'edit') {
      assert.equal(read.history[3]!.body, body.slice(0, edit.start) + '计划支持离线使用' + body.slice(edit.end))
    }
    await cold.close()
    const after = delta(before, inspect(), 1, Number(mode === 'edit'))
    if (mode === 'edit') assert.equal(after.edits[0]!.receiptId, results[1].receiptId)
    assert.equal(after.reviews[0]!.receiptId, winner.receiptId)
    console.log('barrier PIDs', servers.map(s => s.child.pid), mode, results.map(r => r.status ?? r.error),
      'reviews', after.reviews.length, 'edits', after.edits.length, 'receipt', winner.receiptId)
  })

test('S17-A3 · client journal, delegated review, source revocation before cold replay', { timeout: 15000 }, async t => {
  const { dir, file, ask, taskId, whole, materials, expected } = await prepare(t)
  const server = await reviewServer(t, dir, 'normal', supported, unverified, conflict, contradicted)
  const owner = await connect(t, server, 'a', 'http')
  const helper = await connect(t, server, 'writer', 'http')
  const issue = async (scope: object) => {
    const result = await owner('grant.issue', { taskId, helper: 'writer', expiresAt: Date.now() + 60000, ...scope })
    success(result)
    return result.grantId
  }
  const grantId = await issue({ permission: 'review', ...ask })
  const draftGrantId = await issue({ permission: 'review_draft', versionId: ask.versionId, fileId: ask.fileId })
  const source = await issue({ permission: 'review_source', messageId: ask.materialIds[0] })
  const authority = { grantId, draftGrantId, sourceGrantIds: [source] }
  const before = audit(file)
  const journal: Record<string, unknown>[] = []
  const invocations = []
  for (const [actor, request, output, auth] of [
    ['writer', ask, supported, authority],
    ['a', whole, unverified, { sourceGrantIds: [] }],
    ['a', { ...whole, requestKey: 'conflict', materialIds: [materials[3]!, materials[4]!] }, conflict, { sourceGrantIds: [] }],
    ['a', { ...ask, requestKey: 'negative', materialIds: [materials[2]!] }, contradicted, { sourceGrantIds: [] }],
  ] as const) {
    const { versionId, fileId, scope, focus, question, materialIds, requestKey } = request
    const inputHash = sha(JSON.stringify(['review', taskId, versionId, fileId, scope, focus, question, materialIds]))
    const { sources, contextDigest } = expected(request)
    const outputDigest = sha(JSON.stringify(output))
    invocations.push({ contextDigest })
    const call = actor === 'a' ? owner : helper
    const saved = await call('task.review', { ...request, ...auth })
    assert.ok(saved.ok && saved.status === 'reviewed' && !saved.replayed)
    assert.equal(saved.method, '用户授权助手')
    assert.equal(saved.outcome, output.outcome)
    assert.equal(saved.answer, output.answer)
    assert.deepEqual(saved.citations, output.citations)
    assert.deepEqual(saved.sources, sources)
    const { reviewId, receiptId, messageId, replyId, createdAt, answer } = saved
    journal.push({ reviewId, taskId, versionId, fileId, number: 3, owner: 'a', actor, helper: 'writer', createdAt,
      receiptId, messageId, replyId, kind: scope.kind, start: scope.kind === 'selection' ? scope.start : null,
      end: scope.kind === 'selection' ? scope.end : null, outcome: output.outcome, materialIds,
      citations: output.citations, contextDigest, outputDigest,
      sourceHashes: sources.map(s => sha(s.text)), inputHash, keyHash: sha(requestKey), answerHash: sha(answer),
      authorityHash: sha(JSON.stringify(auth)) })
  }
  success(await owner('grant.revoke', { grantId: source }))
  journal.push({ revoked: sha(source) })
  await server.close()
  assert.deepEqual(server.events(), invocations)
  const cold = await launch(t, dir, 'reopen')
  for (const channel of channels) {
    const client = await connect(t, cold, 'writer', channel)
    assert.deepEqual(await client('task.review', { ...ask, ...authority }), failure('forbidden'))
  }
  await cold.close()
  const after = audit(file, before)
  reconcile(before, after, journal.reverse())
  assert.throws(() => reconcile(before, after, journal.slice(1)))
  assert.throws(() => reconcile(before, after, journal.slice(0, -1)))
  assert.throws(() => reconcile(before, after, journal.concat(journal[1]!)))
  assert.throws(() => reconcile(before, after, [...journal.slice(0, -1), { ...journal.at(-1), outcome: 'conflict' }]))
  for (const invalid of [{ citations: [] }, { contextDigest: sha('wrong') }, { outputDigest: sha('wrong') }]) {
    assert.throws(() => reconcile(before, after, [...journal.slice(0, -1), { ...journal.at(-1), ...invalid }]))
  }
  const baseline = join(dir, 'before.json'), log = join(dir, 'success.jsonl')
  writeFileSync(baseline, JSON.stringify(before))
  writeFileSync(log, journal.map(row => JSON.stringify(row)).join('\n'))
  const observe = () => spawnSync(process.execPath, ['tests/b043-audit.ts', file, baseline, log], { encoding: 'utf8' })
  const result = observe()
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout), after)
  writeFileSync(log, 'invalid journal ' + ask.focus)
  const invalid = observe()
  assert.equal(invalid.status, 1)
  assert.equal(invalid.stdout, '')
  assert.ok(!invalid.stderr.includes(ask.focus))
  const report = result.stdout
  for (const raw of [ask.focus, ask.question, source, grantId, draftGrantId, credential(server, 'a')]) {
    assert.ok(!report.includes(raw))
  }
  console.log('independent journal matched', after.reviews.length, 'reviews and one revocation, cold replay denied on all channels')
})
