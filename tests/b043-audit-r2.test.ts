import assert from 'node:assert/strict'
import { join } from 'node:path'
import { backup, DatabaseSync, type StatementResultingChanges } from 'node:sqlite'
import { test } from 'node:test'
import { AuditFailure, audit, classifyAuditError, delta } from './b043-audit.ts'
import { example } from './b043-fixture.ts'
import { connect } from './driver.ts'
import { reviewSite } from './protocol-site.ts'

// The observer checks actual evidence and accepted output bytes. A synthetic
// candidate cannot demonstrate the quality of a real assistant's judgement.
test('F52 audit · accept an intact review and reject a wrong verdict or a substituted source on separate copies', async t => {
  const site = await reviewSite(t)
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
    assert.throws(() => audit(copy), error=>error instanceof AuditFailure && classifyAuditError(error)==='audit_conflict')
  }
  assert.deepEqual(await call('task.review', request), { ...result, replayed: true })
  assert.deepEqual(audit(file), clean)
})
