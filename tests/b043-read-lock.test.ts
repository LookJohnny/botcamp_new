import assert from 'node:assert/strict'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { example } from './b043-fixture.ts'
import { connect, success } from './driver.ts'
import { reviewSite } from './protocol-site.ts'

async function setup(t: TestContext) {
  const site = await reviewSite(t)
  const { taskId, ask } = example(site.db, site.dir)
  const owner = await connect(t, site, 'a', 'http')
  const entry = await owner('task.review', ask)
  assert.ok(entry.ok && entry.status === 'reviewed')
  const { replayed, ...record } = entry
  assert.equal(replayed, false)
  const helper = await connect(t, site, 'writer', 'http')
  async function issue(grant: object) {
    const saved = await owner('grant.issue', { taskId, expiresAt: Date.now() + 90000, helper: 'writer', ...grant })
    success(saved)
    return saved.grantId
  }
  const grantId = await issue({ permission: 'review_history', reviewId: record.reviewId })
  const draftGrantId = await issue({ permission: 'review_draft', versionId: ask.versionId, fileId: ask.fileId })
  const source = await issue({ permission: 'review_source', messageId: ask.materialIds[0] })
  const ref = { taskId, reviewId: record.reviewId, grantId, draftGrantId, sourceGrantIds: [source] }
  const writer = new DatabaseSync(join(site.dir, 'site.sqlite'), { timeout: 1000 })
  t.after(() => writer.close())
  return { writer, db: site.db, record, ref, source, read: () => helper('review.read', ref) }
}

test('S17 · WAL review.read does not wait for an unrelated writer', async t => {
  const { writer, record, read } = await setup(t)
  writer.exec('BEGIN IMMEDIATE')
  try {
    const start = performance.now()
    const result = await read()
    console.log('review.read with write reservation held', Math.round(performance.now() - start), 'ms', result.ok)
    assert.deepEqual(result, record)
  } finally { writer.exec('ROLLBACK') }
})

test('S17 · a committed source revocation during snapshot read invalidates the result', async t => {
  const { writer, db, source, read } = await setup(t)
  // Commit a real second-connection revocation at a deterministic point after
  // the read snapshot has been pinned. Neither client nor query results are mocked.
  const original = db.exec.bind(db)
  let changed = 0
  const step = t.mock.method(db, 'exec', (sql: string) => {
    if (sql === 'COMMIT' && !changed) {
      changed = Number(writer.prepare('UPDATE grants SET revoked=1 WHERE id=?').run(source).changes)
    }
    return original(sql)
  })
  try { assert.deepEqual(await read(), failure('forbidden')) }
  finally { step.mock.restore() }
  assert.equal(changed, 1)
  assert.deepEqual(await read(), failure('forbidden'))
  assert.equal(db.prepare('SELECT count(*) n FROM reviews').get()!.n, 1)
})
