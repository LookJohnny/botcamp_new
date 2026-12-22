// Real B03 producer + reader. Never open an existing user directory.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { failure } from '../packages/contracts/index.ts'
import { revise } from '../src/revision.ts'
import { execute } from '../src/service.ts'
import { openSite } from '../src/site.ts'
import { storage } from './wal-legacy-storage.ts'
import { success } from './driver.ts'

const parent = '91782fd5100d304ae3298bb58826586e2c8a1767'
const schema = (db: DatabaseSync) => db.prepare('PRAGMA user_version').get()!.user_version
const tables = ['tasks','versions','files','messages','progress','grants','approvals','receipts','revisions','revision_jobs']
const rows = (db: DatabaseSync) => tables.map(table => db.prepare('SELECT rowid,* FROM ' + table + ' ORDER BY rowid').all())

test('S15-A6 · B03 producer, protected DDL failure, legacy grants, V6, read-only switch and isolated rollback', async t => {
  const root = mkdtempSync(join(tmpdir(), 'b041-upgrade-'))
  t.after(() => rmSync(root, { recursive: true }))
  for (const file of ['package.json','packages/contracts/index.ts','src/site.ts','src/schema.ts','src/service.ts',
    'src/history.ts','src/revision.ts','tests/b03-fixture.ts']) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), execFileSync('git', ['show', parent + ':' + file]))
  }
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'dir')
  const legacy = (file: string) => import(pathToFileURL(join(root, file)).href)
  const old = await legacy('src/site.ts')
  const service = await legacy('src/service.ts')
  const revision = await legacy('src/revision.ts')
  const producer = await legacy('tests/b03-fixture.ts')
  const dir = join(root, 'site')
  old.initSite(dir)
  const original = old.openSite(dir)
  const token = (actor: string) => readFileSync(join(dir, actor + '.token'), 'utf8')
  const a = token('a'), writer = token('writer'), reader = token('reader')
  assert.equal(schema(original.db), 4)
  assert.deepEqual(storage(dir), { schema: 4, mode: 'delete' })
  const edit = { ...producer.sample(original.db), instruction: producer.casual }
  const { taskId, fileId, baseVersionId: versionId } = edit
  const expiresAt = Date.now() + 600000
  const read = service.execute(original.db, a, 'grant.issue', { permission: 'read', taskId, helper: 'reader', expiresAt })
  const grant = service.execute(original.db, a, 'grant.issue', { ...edit, permission: 'revise', helper: 'writer', expiresAt })
  success(read)
  success(grant)
  const exact = { ...edit, grantId: grant.grantId }
  const prior = await revision.revise(original.db, writer, exact, {})
  assert.ok(prior.ok && prior.resultRevision === 6)
  const before = rows(original.db)
  const history = service.execute(original.db, a, 'task.read', { taskId })
  original.db.close()
  const backup = join(root, 'backup'), failed = join(root, 'failed')
  cpSync(dir, backup, { recursive: true })
  cpSync(backup, failed, { recursive: true })
  const collision = new DatabaseSync(join(failed, 'site.sqlite'))
  collision.exec('CREATE TABLE draft_actions(dummy TEXT)')
  collision.close()
  assert.throws(() => openSite(failed), /already exists/)
  async function verifyLegacy(path: string) {
    const restored = old.openSite(path)
    assert.equal(schema(restored.db), 4)
    assert.equal(restored.id, original.id)
    assert.deepEqual(rows(restored.db), before)
    assert.deepEqual(service.execute(restored.db, a, 'task.read', { taskId }), history)
    assert.deepEqual(await revision.revise(restored.db, writer, exact, {}), { ...prior, replayed: true })
    restored.db.close()
  }
  await verifyLegacy(failed)
  const { db } = openSite(dir)
  assert.equal(schema(db), 10)
  assert.deepEqual(storage(dir), { schema: 10, mode: 'wal' })
  assert.equal(db.prepare('PRAGMA foreign_keys').get()!.foreign_keys, 1)
  const upgraded = rows(db)
  // The one completed call acquired its V5 head when the column was
  // created. Compare every original cell, including the physical rowid.
  const jobs = before[tables.indexOf('revision_jobs')]!
  assert.equal(jobs.length,1)
  assert.equal(jobs[0]!.state,'completed')
  const revisionRow = before[tables.indexOf('revisions')]![0]!
  assert.equal(revisionRow.call_id,jobs[0]!.call_id)
  assert.equal(revisionRow.expected,edit.expectedLatestVersionId)
  assert.equal(revisionRow.version,prior.versionId)
  const expected = before.map((rows,i)=>tables[i]==='revision_jobs'
    ? rows.map(row=>Object.assign(Object.create(null),row,{expected:edit.expectedLatestVersionId})) : rows)
  assert.deepEqual(upgraded,expected)
  assert.deepEqual(execute(db, a, 'task.read', { taskId }), { ...history, reviewExplicitOnly: true })
  assert.equal(db.prepare('SELECT count(*) n FROM draft_actions').get()!.n, 0)
  const download = { taskId, versionId, fileId }
  const choice = { taskId, versionId, instruction: '第三版定稿', confirmed: true, expectedGeneration: 0, requestKey: 'final' }
  assert.deepEqual(await revise(db, writer, exact, {}), { ...prior, replayed: true })
  success(execute(db, reader, 'task.read', { taskId }))
  for (const [user, grantId] of [[writer, grant.grantId],[reader, read.grantId]] as const) {
    assert.deepEqual(execute(db, user, 'task.download', { ...download, grantId }), failure('forbidden'))
    assert.deepEqual(execute(db, user, 'task.finalize', { ...choice, grantId }), failure('forbidden'))
  }
  const saved = execute(db, a, 'task.finalize', choice)
  success(saved)
  db.close()
  assert.throws(() => old.openSite(dir), /Incompatible site/)
  const previous = process.env.BC_FINAL_READONLY
  process.env.BC_FINAL_READONLY = '1'
  const reopened = openSite(dir)
  try {
    assert.deepEqual(storage(dir), { schema: 10, mode: 'wal' })
    const current = execute(reopened.db, a, 'task.read', { taskId })
    success(current)
    assert.equal(current.personalFinal?.number, 3)
    assert.deepEqual(current.history, history.history)
    assert.deepEqual(current.files, history.files)
    assert.deepEqual(execute(reopened.db, a, 'task.finalize', choice), saved)
    assert.deepEqual(execute(reopened.db, a, 'task.finalize', { ...choice, requestKey: 'new', expectedGeneration: 1,
      versionId: edit.expectedLatestVersionId, instruction: '第五版定稿' }), failure('forbidden'))
    const file = execute(reopened.db, a, 'task.download', download)
    assert.ok(file.ok && file.status === 'ready' && file.body === producer.content)
    assert.equal(reopened.db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(reopened.db.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    reopened.db.close()
    if (previous === undefined) delete process.env.BC_FINAL_READONLY
    else process.env.BC_FINAL_READONLY = previous
  }
  const snapshots = readdirSync(dir).filter(name => name.startsWith('before-b041-'))
  assert.equal(snapshots.length, 1)
  const restored = join(root, 'restore')
  cpSync(backup, restored, { recursive: true })
  copyFileSync(join(dir, snapshots[0]!), join(restored, 'site.sqlite'))
  await verifyLegacy(backup)
  await verifyLegacy(restored)
  console.log(parent, '4 → 10', JSON.stringify(Object.fromEntries(tables.map((name, i) => [name, before[i]!.length]))),
    'DDL rollback, manual backup + automatic snapshot read by B03, previous V6 receipt replayed, new choices disabled')
})
