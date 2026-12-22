import assert from 'node:assert/strict'
import { join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { audit, AuditFailure, delta } from './b043-audit.ts'
import { example } from './b043-fixture.ts'
import { connect } from './driver.ts'
import { protocolSite } from './protocol-site.ts'

const conflict = (reason: string) => (error: unknown) =>
  error instanceof AuditFailure && error.category === 'audit_conflict' && error.message.split('\n')[0] === reason

const wording = '没网也能用'
async function draft(t: TestContext, output: unknown = { replacement: wording }) {
  const site = await protocolSite(t, output)
  const call = await connect(t, site, 'a', 'http')
  const { edit: { literal, ...edit } } = example(site.db, site.dir)
  const request = { ...edit, instruction: '口语一点', mode: 'rewrite', phase: 'preview' }
  const file = join(site.dir, 'site.sqlite')
  console.log(site.url, 'HTTP task.revise · simulated generation, independent SQLite observer')
  return { site, file, call, request, before: audit(file) }
}

test('S17 ledger · disconnect retires a ready rewrite in the same transaction', async t => {
  const { site, file, call, request } = await draft(t)
  const shown = await call('task.revise', request)
  assert.ok(shown.ok && shown.status === 'preview')
  const ready = audit(file)
  assert.equal(ready.previews.pending, 1)
  const off = await call('agent.configure', { enabled: false })
  assert.ok(off.ok && !off.enabled)
  const after = audit(file, ready)
  assert.equal(after.previews.pending, 0)
  assert.equal(after.previews.cancelled, 1)
  assert.deepEqual(after.jobs.map(job => job.state), ['failed'])
  for (const table of ['versions','files','messages','revisions','receipts']) assert.equal(after.counts[table], ready.counts[table])
  assert.ok(!(await call('task.revise', { ...request, phase: 'confirm', previewId: shown.previewId })).ok)
  assert.equal(site.calls.length, 1)
})

test('S17 ledger · cancelling a generated preview adds no delivery or receipt', async t => {
  const { site, file, call, request, before } = await draft(t)
  const shown = await call('task.revise', request)
  assert.ok(shown.ok && shown.status === 'preview' && shown.replacement === wording)
  const cancel = await call('task.revise', { ...request, previewId: shown.previewId, phase: 'cancel' })
  assert.ok(cancel.ok && cancel.status === 'cancelled')
  const after = delta(before, audit(file, before), 0)
  assert.equal(after.generated, 0)
  assert.equal(after.previews.cancelled, 1)
  assert.equal(after.counts.revision_jobs, 1)
  assert.deepEqual(after.jobs.map(job => job.state), ['failed'])
  await corrupt(site, "UPDATE revision_jobs SET replacement='leak'", copy =>
    assert.throws(() => audit(copy), /unexpected cached replacement/))
  await corrupt(site, "UPDATE revision_jobs SET epoch=epoch+1", copy =>
    assert.throws(() => audit(copy), conflict('rewrite agent_calls epoch disagrees with job')))
  await corrupt(site, "DELETE FROM revision_jobs", copy =>
    assert.throws(() => audit(copy, after), /generation missing/))
})

test('S17 ledger · a ready job at the baseline delivers its exact replacement once', async t => {
  const { site, file, call, request, before } = await draft(t)
  const shown = await call('task.revise', request)
  assert.ok(shown.ok && shown.status === 'preview' && shown.replacement === wording)
  const ready = delta(before, audit(file, before), 0)
  assert.equal(ready.previews.pending, 1)
  assert.equal(ready.generated, 0)
  assert.deepEqual(ready.jobs.map(job => job.state), ['ready'])
  assert.ok(!JSON.stringify(ready).includes(wording))
  await corrupt(site, "UPDATE revision_jobs SET replacement='wrong'", copy =>
    assert.throws(() => audit(copy), conflict('ready rewrite agent_calls output_digest disagrees with cached replacement')))
  const confirm = { ...request, previewId: shown.previewId, phase: 'confirm' }
  const result = await call('task.revise', confirm)
  assert.ok(result.ok && result.status === 'completed' && !result.replayed)
  const after = delta(ready, audit(file, ready), 0, 1)
  assert.equal(after.generated, 1)
  assert.equal(after.edits[0]!.receiptId, result.receiptId)
  assert.equal(after.counts.revision_jobs, 1)
  assert.deepEqual(await call('task.revise', confirm), { ...result, replayed: true })
  assert.deepEqual(delta(after, audit(file, after), 0), after)
  await corrupt(site, "UPDATE versions SET body=replace(body,'没网也能用','另一段话') WHERE number=4", copy =>
    assert.throws(() => audit(copy, ready), conflict('rewrite agent_calls output_digest mismatch')))
  await corrupt(site, "UPDATE revision_jobs SET created=created+1", copy =>
    assert.throws(() => audit(copy, after), /generation missing or rebound/))
})

async function corrupt(site: Awaited<ReturnType<typeof protocolSite>>, sql: string, inspect: (copy: string) => void) {
  const copy = join(site.dir, 'fault-' + crypto.randomUUID() + '.sqlite')
  await backup(site.db, copy)
  const db = new DatabaseSync(copy)
  try { assert.equal(db.prepare(sql).run().changes, 1) } finally { db.close() }
  inspect(copy)
}

test('S17 ledger · in-flight, unknown, unchanged on retry with no delivery', { timeout: 10000 }, async t => {
  const started = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
  const { site, file, call, request, before } = await draft(t, async () => {
    started.resolve()
    await release.promise
    throw Error('simulated loss')
  })
  const attempt = call('task.revise', request)
  let running
  try {
    await Promise.race([started.promise, attempt.then(() => assert.fail('generation did not pause'))])
    running = delta(before, audit(file, before), 0)
    assert.deepEqual(running.jobs.map(job => job.state), ['processing'])
  } finally { release.resolve() }
  const result = await attempt
  assert.ok(result.ok && result.status === 'unknown')
  const unknown = delta(running, audit(file, running), 0)
  assert.deepEqual(unknown.jobs.map(job => job.state), ['unknown'])
  await corrupt(site, "UPDATE revision_jobs SET state='processing'", copy =>
    assert.throws(() => audit(copy, unknown), /invalid generation transition/))
  assert.deepEqual(await call('task.revise', request), result)
  assert.equal(site.calls.length, 1)
  const recorded = site.db.prepare('SELECT call_id,state FROM agent_calls WHERE operation=?').get('rewrite')!
  assert.deepEqual({ ...recorded }, { call_id: result.callId, state: 'unknown' })
  const retry = delta(unknown, audit(file, unknown), 0)
  assert.deepEqual(retry.jobs.map(job => job.state), ['unknown'])
  assert.deepEqual(delta(before, retry, 0), retry)
})

test('S17 ledger · invalid model output is not a delivery and cannot hide an orphan job', async t => {
  const { site, file, call, request, before } = await draft(t, { replacement: '' })
  const result = await call('task.revise', request)
  assert.ok(!result.ok && result.error === 'clarify')
  const failed = delta(before, audit(file, before), 0)
  assert.deepEqual(failed.jobs.map(job => job.state), ['failed'])
  await corrupt(site, `INSERT INTO revision_jobs SELECT '${crypto.randomUUID()}',actor,'other-key',task,grant_id,
    request_digest,epoch,created,engine,state,NULL,expected FROM revision_jobs`, copy =>
    assert.throws(() => delta(before, audit(copy, before), 0), conflict('new schema-9 revision_jobs missing matching agent_calls')))
})

for (const outcome of ['unknown', 'failed', 'cancelled', 'completed']) {
  test('S17 protocol ledger · one accepted rewrite ends ' + outcome, async t => {
    const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
    const site = await protocolSite(t, async () => {
      entered.resolve()
      await release.promise
      if (outcome === 'unknown') throw Error('simulated loss')
      if (outcome === 'failed') return { replacement: wording, authorize: true }
      return { replacement: wording }
    })
    const { edit: { literal, ...edit }, body } = example(site.db, site.dir)
    const request = { ...edit, instruction: '换一种说法', mode: 'rewrite', phase: 'preview' }
    const owner = await connect(t, site, 'a', 'http')
    const db = new DatabaseSync(join(site.dir, 'site.sqlite'), { readOnly: true })
    t.after(() => db.close())
    const counts = () => ['versions','files','messages','revisions','receipts'].map(table =>
      Number(db.prepare('SELECT count(*) n FROM ' + table).get()!.n))
    const before = counts()
    const rows = db.prepare(`SELECT a.call_id,a.state,j.state AS job,j.replacement,a.receipt,a.proposal
      FROM agent_calls a JOIN revision_jobs j ON j.call_id=a.call_id AND j.actor=a.actor AND j.request_key=a.request_key
      JOIN agent_consent c ON c.owner=a.owner AND c.agent_id=a.agent_id AND c.generation=a.generation
      WHERE a.operation='rewrite' AND a.actor='a' AND a.owner='a' AND a.request_key=? AND j.task=?
        AND a.request_digest=j.request_digest AND a.epoch=j.epoch AND j.engine='model'`)
    function check(callId: string, state: string, receipt: string | null = null) {
      assert.deepEqual(rows.all(request.requestKey, request.taskId).map(row => ({ ...row })), [{
        call_id: callId, state, job: state === 'cancelled' ? 'failed' : state,
        replacement: state === 'ready' ? wording : null, receipt, proposal: null,
      }])
    }
    const attempt = owner('task.revise', request)
    let id: string
    try {
      await Promise.race([entered.promise, attempt.then(() => assert.fail('generation did not pause'))])
      const status = await owner('revision.status', { taskId: edit.taskId, requestKey: edit.requestKey })
      assert.ok(status.ok && status.status === 'processing')
      id = status.callId
      check(id, 'processing')
      assert.deepEqual(counts(), before)
    } finally { release.resolve() }
    const shown = await attempt
    if (outcome === 'unknown' || outcome === 'failed') {
      if (outcome === 'unknown') assert.ok(shown.ok && shown.status === 'unknown' && shown.callId === id)
      else assert.ok(!shown.ok && shown.error === 'clarify')
      assert.deepEqual(await owner('task.revise', request), shown)
      check(id, outcome)
      assert.deepEqual(counts(), before)
    } else {
      assert.ok(shown.ok && shown.status === 'preview' && shown.replacement === wording)
      check(id, 'ready')
      assert.deepEqual(counts(), before)
      const action = { ...request, previewId: shown.previewId, phase: outcome === 'completed' ? 'confirm' : 'cancel' }
      const result = await owner('task.revise', action)
      if (outcome === 'completed') {
        assert.ok(result.ok && result.status === 'completed' && !result.replayed)
        assert.deepEqual(await owner('task.revise', action), { ...result, replayed: true })
        check(id, outcome, result.receiptId)
        assert.deepEqual(counts().map((n, i) => n - before[i]!), [1, 1, 2, 1, 1])
        assert.equal(db.prepare('SELECT body FROM versions WHERE id=?').get(result.versionId)!.body,
          body.slice(0, edit.start) + wording + body.slice(edit.end))
      } else {
        assert.ok(result.ok && result.status === 'cancelled')
        assert.deepEqual(await owner('task.revise', action), result)
        check(id, outcome)
        assert.deepEqual(counts(), before)
      }
    }
    assert.deepEqual(site.calls, [{ operation: 'rewrite', excerpt: edit.excerpt, instruction: request.instruction }])
  })
}
