// A real B01 producer and recovery reader. Needs the frozen parent in the local Git object store.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { failure } from '../packages/contracts/index.ts'
import { execute } from '../src/service.ts'
import { openSite } from '../src/site.ts'
import { storage } from './wal-legacy-storage.ts'
import { success } from './driver.ts'

const baseline = 'c5a85cd5eebd387dbf2b30f52b6179f09afa1116'
test('B02-07 · real B01 producer, migration rollback, old grants, exact recovery with original code', async context => {
  const root = mkdtempSync(join(tmpdir(), 'bc-migrate-'))
  context.after(() => rmSync(root, { recursive: true, force: true }))
  for (const file of ['package.json', 'src/schema.ts', 'src/site.ts', 'src/service.ts', 'packages/contracts/index.ts']) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), execFileSync('git', ['show', baseline + ':' + file]))
  }
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'dir')
  const legacy = await import(pathToFileURL(join(root, 'src/site.ts')).href)
  const service = await import(pathToFileURL(join(root, 'src/service.ts')).href)
  const dir = join(root, 'data')
  legacy.initSite(dir)
  const original = legacy.openSite(dir)
  const token = (actor: string) => readFileSync(join(dir, actor + '.token'), 'utf8')
  const a = token('a')
  const writer = token('writer')
  const reader = token('reader')
  const db: DatabaseSync = original.db
  const schema = (db: DatabaseSync) => db.prepare('PRAGMA user_version').get()!.user_version
  const bytes = (db: DatabaseSync) => db.prepare('SELECT id,message,CAST(body AS BLOB) AS body FROM versions ORDER BY id').all()
  const grantRows = (db: DatabaseSync) => db.prepare('SELECT * FROM grants ORDER BY id').all()
  assert.equal(schema(db), 2)
  assert.deepEqual(storage(dir), { schema: 2, mode: 'delete' })
  const expiresAt = Date.now() + 600000
  const submission = { action: 'organize', requestKey: 'legacy', text: '春季口播\r\n 周五到店  ' }
  const old = service.execute(db, a, 'task.submit', submission)
  success(old)
  const target = { taskId: old.taskId }
  const grant = service.execute(db, a, 'grant.issue', { ...target, helper: 'reader', permission: 'read', expiresAt })
  success(grant)
  const permission = service.execute(db, a, 'grant.issue', { helper: 'writer', permission: 'submit',
    requestKey: 'legacy', text: submission.text, expiresAt })
  success(permission)
  const exact = { ...submission, taskId: permission.taskId, grantId: permission.grantId }
  const receipt = service.execute(db, writer, 'task.submit', exact)
  success(receipt)
  const prior = service.execute(db, a, 'task.read', target)
  const originals = bytes(db)
  const grants = grantRows(db)
  db.close()
  const backup = join(root, 'backup')
  cpSync(dir, backup, { recursive: true })
  const failed = join(root, 'failed')
  cpSync(backup, failed, { recursive: true })
  const failedDb = join(failed, 'site.sqlite')
  const collision = new DatabaseSync(failedDb)
  collision.exec('CREATE TABLE progress (id INTEGER PRIMARY KEY)')
  collision.close()
  assert.throws(() => openSite(failed), /already exists/)
  const preserved = legacy.openSite(failed)
  assert.equal(preserved.id, original.id)
  assert.equal(schema(preserved.db), 2)
  assert.deepEqual(bytes(preserved.db), originals)
  assert.deepEqual(grantRows(preserved.db), grants)
  assert.deepEqual(service.execute(preserved.db, a, 'task.read', target), prior)
  preserved.db.close()

  const upgraded = openSite(dir)
  assert.equal(schema(upgraded.db), 7)
  assert.deepEqual(storage(dir), { schema: 7, mode: 'wal' })
  assert.equal(upgraded.id, original.id)
  assert.deepEqual(bytes(upgraded.db), originals)
  assert.deepEqual(grantRows(upgraded.db), grants)
  const now = execute(upgraded.db, a, 'task.read', target)
  success(now)
  assert.deepEqual(now.history, prior.history)
  assert.deepEqual(now.message, prior.message)
  assert.equal(now.receiptId, old.receiptId)
  assert.deepEqual(execute(upgraded.db, a, 'task.submit', submission), old)
  assert.deepEqual(execute(upgraded.db, writer, 'task.submit', exact), receipt)
  const projection = execute(upgraded.db, reader, 'task.read', target)
  success(projection)
  assert.ok(!projection.receiptId)
  const edit = { ...target, requestKey: 'new', instruction: '追加', text: '到店请带邀请函',
    expectedLatestVersionId: old.versionId, baseVersionId: old.versionId }
  assert.deepEqual(execute(upgraded.db, writer, 'task.append', { ...edit, grantId: permission.grantId }), failure('forbidden'))
  const next = execute(upgraded.db, a, 'task.append', edit)
  success(next)
  success(execute(upgraded.db, a, 'grant.revoke', { grantId: grant.grantId }))
  assert.deepEqual(execute(upgraded.db, reader, 'task.read', target), failure('forbidden'))
  upgraded.db.close()
  assert.throws(() => legacy.openSite(dir), /Incompatible site/)
  const restarted = openSite(dir)
  assert.deepEqual(storage(dir), { schema: 7, mode: 'wal' })
  assert.deepEqual(execute(restarted.db, a, 'task.append', edit), next)
  assert.equal(bytes(restarted.db).length, 3)
  assert.equal(restarted.db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
  restarted.db.close()
  const copies = readdirSync(dir).filter(file => file.startsWith('before-b02-'))
  assert.equal(copies.length, 1)
  const restore = join(root, 'recovery')
  cpSync(backup, restore, { recursive: true })
  for (const source of [backup, restore]) {
    if (source === restore) copyFileSync(join(dir, copies[0]!), join(restore, 'site.sqlite'))
    const recovered = legacy.openSite(source)
    assert.equal(recovered.id, original.id)
    assert.equal(schema(recovered.db), 2)
    assert.deepEqual(bytes(recovered.db), originals)
    assert.deepEqual(grantRows(recovered.db), grants)
    assert.deepEqual(service.execute(recovered.db, a, 'task.read', target), prior)
    assert.deepEqual(service.execute(recovered.db, writer, 'task.submit', exact), receipt)
    recovered.db.close()
  }
  console.log(baseline, 'schema 2 → 7; 2 V1 bytes, 2 grants, 2 receipts preserved; +1 V2; integrity ok')
  console.log('Forced migration DDL error: schema 2 unchanged; restore: full directory and automatic snapshot read by B01')
})
