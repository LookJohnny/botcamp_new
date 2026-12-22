// B04.2 is the producer and the rollback reader. All sites are disposable.
import assert from 'node:assert/strict'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { failure } from '../packages/contracts/index.ts'
import { execute } from '../src/service.ts'
import { openSite } from '../src/site.ts'
import { networkCounts, serve, unpackRelease } from './b043-legacy.ts'
import { authorize, testAgent } from './b03-agent.ts'
import { connect } from './driver.ts'
import { storage } from './wal-legacy-storage.ts'
import { audit } from './b042-audit.ts'

const parent = 'ed2c703e0c77c6e55f036d225349065657870b11'
const schema = (db: DatabaseSync) => db.prepare('PRAGMA user_version').get()!.user_version
const database = (dir: string) => join(dir, 'site.sqlite')
function copyIdentity(dir: string, target: string) {
  mkdirSync(target)
  for (const entry of readdirSync(dir)) {
    if (entry === 'site.id' || entry.endsWith('.token')) copyFileSync(join(dir, entry), join(target, entry))
  }
}

test('S17-A6 · B04.2 upgrade with committed WAL, failed DDL, two isolated restores and cold replay', async t => {
  const root = mkdtempSync(join(tmpdir(), 'b043-upgrade-'))
  t.after(() => rmSync(root, { recursive: true }))
  unpackRelease(root,parent,['tests/b03-fixture.ts','tests/b042-fixture.ts'])
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'dir')
  const legacy = (file: string) => import(pathToFileURL(join(root, file)).href)
  const old = await legacy('src/site.ts')
  const service = await legacy('src/service.ts')
  const producer = await legacy('tests/b042-fixture.ts')
  const dir = join(root, 'site')
  const [{ taskId, edit, grants, readGrantId }] = producer.seed(dir, 1)
  const original = old.openSite(dir)
  const owner = readFileSync(join(dir, 'a.token'), 'utf8')
  const writer = readFileSync(join(dir, 'writer.token'), 'utf8')
  const reader = readFileSync(join(dir, 'reader.token'), 'utf8')
  const comparison = { taskId, right: grants[2], baseGrantId: grants[0].grantId }
  const manual = join(root, 'manual'), failed = join(root, 'failed'), restored = join(root, 'restored')
  const source: DatabaseSync = original.db
  t.after(() => { if (source.isOpen) source.close() })
  assert.equal(schema(source), 6)
  assert.deepEqual(storage(dir), { schema: 6, mode: 'delete' })
  // Leave committed work in the WAL and gaps in both tables being rebuilt.
  source.exec(`PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;
    UPDATE messages SET rowid=rowid+100 WHERE rowid>2;
    UPDATE grants SET rowid=rowid+100 WHERE rowid>2;`)
  const saved = service.execute(source, owner, 'task.continue', edit)
  assert.ok(saved.ok && saved.resultRevision === 6)
  const focus = '周日拍摄'
  const note = service.execute(source, owner, 'task.note', {
    taskId, requestKey: 'legacy-material', text: '验证通过：' + focus,
  })
  assert.ok(note.ok)
  const history = service.execute(source, owner, 'task.read', { taskId })
  assert.ok(history.ok && history.personalFinal.number === 3)
  const compared = service.execute(source, writer, 'task.compare', comparison)
  assert.ok(compared.ok && compared.status === 'compared')
  const before = audit(database(dir))
  assert.equal(before.writes.length, 1)
  copyIdentity(dir, manual)
  await backup(source, database(manual))

  function verifyLegacy(path: string) {
    const recovered = old.openSite(path)
    try {
      assert.equal(schema(recovered.db), 6)
      assert.equal(recovered.id, original.id)
      assert.deepEqual(service.execute(recovered.db, owner, 'task.read', { taskId }), history)
      assert.deepEqual(service.execute(recovered.db, writer, 'task.compare', comparison), compared)
      assert.deepEqual(service.execute(recovered.db, owner, 'task.continue', edit), saved)
      assert.deepEqual(audit(database(path)), before)
    } finally { recovered.db.close() }
  }

  cpSync(manual, failed, { recursive: true })
  const collision = new DatabaseSync(database(failed))
  // Fail after rebuilding both CHECK constraints and creating the review table.
  collision.exec('CREATE INDEX review_history ON tasks(title)')
  const ddl = (db: DatabaseSync) => db.prepare('SELECT name,sql FROM sqlite_schema ORDER BY name').all()
  const oldDdl = ddl(collision)
  collision.close()
  assert.throws(() => openSite(failed), /already exists/)
  const observer = new DatabaseSync(database(failed), { readOnly: true })
  try { assert.deepEqual(ddl(observer), oldDdl) } finally { observer.close() }
  verifyLegacy(failed)

  assert.ok(statSync(database(dir) + '-wal').size > 0)
  assert.deepEqual(storage(dir), { schema: 6, mode: 'wal' })
  const start = history.history[2].body.lastIndexOf(focus)
  assert.ok(start >= 0)
  const request = { taskId, versionId: edit.baseVersionId, fileId: edit.fileId,
    scope: { kind: 'selection', start, end: start + focus.length, excerpt: focus },
    focus, question: '这句话属实吗？', materialIds: [note.messageId], requestKey: 'first-review' }
  const { db, id } = openSite(dir)
  source.close()
  try {
    assert.equal(id, original.id)
    assert.equal(schema(db), 10)
    assert.deepEqual(storage(dir), { schema: 10, mode: 'wal' })
    assert.equal(db.prepare('PRAGMA foreign_keys').get()!.foreign_keys, 1)
    assert.equal(db.prepare('SELECT count(*) AS n FROM reviews').get()!.n, 0)
    assert.deepEqual(execute(db, owner, 'task.read', { taskId }), { ...history, reviewExplicitOnly: true })
    assert.deepEqual(execute(db, writer, 'task.compare', comparison), compared)
    assert.deepEqual(execute(db, owner, 'task.continue', edit), saved)
    for (const [actor, grantId] of [[reader, readGrantId], [writer, grants[1].grantId]]) {
      assert.deepEqual(execute(db, actor, 'task.review', {
        ...request, grantId, draftGrantId: grantId, sourceGrantIds: [grantId],
      }), failure('forbidden'))
    }
    const after = audit(database(dir))
    assert.deepEqual(after.counts, { ...before.counts, ...networkCounts(before.counts), revision_previews: 0, reviews: 0 })
    for (const [table, hash] of Object.entries(before.hashes)) assert.equal(after.hashes[table], hash, table)
  } finally { db.close() }
  const calls: object[] = []
  const enabled = await serve(t, dir, undefined, process.cwd(), testAgent(async context => {
    calls.push(context)
    return { outcome: 'supported', answer: '合成复核答复', citations: [0] }
  }))
  const client = await connect(t, enabled, 'a', 'http')
  assert.deepEqual(await client('task.review', request), failure('disconnected'))
  assert.deepEqual(calls, [])
  await authorize(client)
  const review = await client('task.review', request)
  assert.deepEqual(calls, [{ operation:'review', excerpt:focus, focus, question:request.question, materials:['验证通过：' + focus] }])
  await enabled.close()
  assert.ok(review.ok && review.status === 'reviewed' && review.outcome === 'supported' && review.number === 3)
  assert.throws(() => old.openSite(dir), /Incompatible site/)
  const reopened = openSite(dir)
  try {
    assert.deepEqual(storage(dir), { schema: 10, mode: 'wal' })
    assert.equal(schema(reopened.db), 10)
    const ref = { taskId, reviewId: review.reviewId }
    const list = execute(reopened.db, owner, 'review.list', { taskId })
    assert.ok(list.ok)
    assert.deepEqual(list.reviews, [{ reviewId: review.reviewId, number: 3, createdAt: review.createdAt }])
    const { replayed, ...savedReview } = review
    assert.equal(replayed, false)
    assert.deepEqual(execute(reopened.db, owner, 'review.read', ref), savedReview)
    assert.deepEqual(execute(reopened.db, owner, 'task.review', request), { ...savedReview, replayed: true })
    assert.deepEqual(execute(reopened.db, reader, 'review.read', {
      ...ref, grantId: readGrantId, draftGrantId: readGrantId, sourceGrantIds: [readGrantId],
    }), failure('forbidden'))
    assert.deepEqual(execute(reopened.db, owner, 'task.read', { taskId }), { ...history, reviewExplicitOnly: true })
    const cold = audit(database(dir))
    assert.deepEqual(cold.counts, { ...before.counts, ...networkCounts(before.counts), agent_calls: 1, agent_consent: 1, device_leases: 1, device_events: 3,
      revision_previews: 0, reviews: 1,
      messages: before.counts.messages! + 2, receipts: before.counts.receipts! + 1 })
    for (const [table, hash] of Object.entries(before.hashes)) {
      if (table !== 'messages' && table !== 'receipts') assert.equal(cold.hashes[table], hash, table)
    }
    assert.deepEqual(cold.versions, before.versions)
    assert.deepEqual(cold.finals, before.finals)
    assert.deepEqual(execute(reopened.db, owner, 'task.continue', edit), saved)
  } finally { reopened.db.close() }

  const snapshots = readdirSync(dir).filter(entry => entry.startsWith('before-b043-'))
  assert.equal(snapshots.length, 1)
  copyIdentity(manual, restored)
  copyFileSync(join(dir, snapshots[0]!), database(restored))
  verifyLegacy(manual)
  verifyLegacy(restored)
  console.log(parent, 'schema 6 → 10, legacy counts', JSON.stringify(before.counts))
  console.log('All original hashes including rowid gaps preserved, prior V6 replay and V3 final intact')
  console.log('Legacy grants denied, explicit V3 review with original source and replay while automatic routing is off')
  console.log('DDL rollback, manual backup and WAL-inclusive automatic snapshot verified by B04.2')
})
