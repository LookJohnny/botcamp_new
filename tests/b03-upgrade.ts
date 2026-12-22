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

const parent = '5db5700b3db89a3ae59fd34f6652e25d76e52d03'
const schema = (db: DatabaseSync) => db.prepare('PRAGMA user_version').get()!.user_version
function rows(db: DatabaseSync) {
  return ['tasks', 'messages', 'versions', 'receipts', 'grants', 'progress'].map(table =>
    db.prepare('SELECT rowid,* FROM ' + table + ' ORDER BY rowid').all())
}
test('B03 · B02 real V5 + grants, replay, migration DDL rollback and original reader restore', async t => {
  const root = mkdtempSync(join(tmpdir(), 'b03-upgrade-'))
  t.after(() => rmSync(root, { recursive: true }))
  for (const path of ['package.json', 'packages/contracts/index.ts', 'src/site.ts', 'src/history.ts', 'src/schema.ts',
    'src/service.ts', 'tests/driver.ts', 'tests/b02-fixture.ts']) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), execFileSync('git', ['show', parent + ':' + path]))
  }
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'dir')
  const legacy = (path: string) => import(pathToFileURL(join(root, path)).href)
  const old = await legacy('src/site.ts')
  const service = await legacy('src/service.ts')
  const producer = await legacy('tests/b02-fixture.ts')
  const dir = join(root, 'site')
  const { visit: taskId, versions, live } = producer.seed(dir).manifest[0]
  const a = readFileSync(join(dir, 'a.token'), 'utf8')
  const writer = readFileSync(join(dir, 'writer.token'), 'utf8')
  const reader = readFileSync(join(dir, 'reader.token'), 'utf8')
  const original = old.openSite(dir)
  assert.equal(schema(original.db), 3)
  assert.deepEqual(storage(dir), { schema: 3, mode: 'delete' })
  const issue = (data: object) => service.execute(original.db, a, 'grant.issue',
    { taskId, expiresAt: Date.now() + 600000, ...data })
  const read = issue({ helper: 'reader', permission: 'read' })
  const note = { taskId, text: '仅旧许可', requestKey: 'note-only' }
  const permission = issue({ ...note, helper: 'writer', permission: 'note' })
  success(read)
  success(permission)
  const exact = { ...note, grantId: permission.grantId }
  const written = service.execute(original.db, writer, 'task.note', exact)
  success(written)
  const move = { taskId, messageId: written.messageId, targetTaskId: live, requestKey: 'move-once' }
  const moved = service.execute(original.db, a, 'message.move', move)
  success(moved)
  const before = rows(original.db)
  const history = service.execute(original.db, a, 'task.read', { taskId })
  original.db.close()
  const backup = join(root, 'manual')
  cpSync(dir, backup, { recursive: true })
  const failed = join(root, 'failed')
  cpSync(dir, failed, { recursive: true })
  const collision = new DatabaseSync(join(failed, 'site.sqlite'))
  collision.exec('CREATE TABLE revisions(id TEXT PRIMARY KEY)')
  collision.close()
  assert.throws(() => openSite(failed), /already exists/)
  function checkLegacy(path: string) {
    const restored = old.openSite(path)
    assert.equal(schema(restored.db), 3)
    assert.equal(restored.id, original.id)
    assert.deepEqual(rows(restored.db), before)
    assert.deepEqual(service.execute(restored.db, a, 'task.read', { taskId }), history)
    assert.deepEqual(service.execute(restored.db, writer, 'task.note', exact), written)
    restored.db.close()
  }
  checkLegacy(failed)
  const { db } = openSite(dir)
  assert.equal(schema(db), 10)
  assert.deepEqual(storage(dir), { schema: 10, mode: 'wal' })
  assert.deepEqual(rows(db), before)
  const current = execute(db, a, 'task.read', { taskId })
  success(current)
  const { files, ...projection } = current
  assert.deepEqual(projection, { ...history, reviewExplicitOnly: true })
  assert.equal(files.length, 5)
  assert.deepEqual(execute(db, writer, 'task.note', exact), written)
  assert.deepEqual(execute(db, a, 'message.move', move), moved)
  success(execute(db, reader, 'task.read', { taskId }))
  const choices = execute(db, a, 'task.choose', { title: '春季口播', instruction: '给口播续写' })
  success(choices)
  assert.equal(choices.tasks.length, 2)
  const excerpt = '到店请带邀请函'
  const offset = current.history[2]!.body.lastIndexOf(excerpt)
  const edit = { taskId, baseVersionId: versions[2], expectedLatestVersionId: versions[4], fileId: files[2]!.fileId,
    filename: files[2]!.filename, start: offset, end: offset + excerpt.length, excerpt, instruction: '请带证件', literal: true, requestKey: 'new' }
  assert.deepEqual(await revise(db, writer, { ...edit, grantId: permission.grantId }, {}), failure('forbidden'))
  const request = { ...edit, phase: 'preview', mode: 'replace' }
  const preview = await revise(db, a, request, {})
  assert.ok(preview.ok && preview.status === 'preview' && preview.replacement === '请带证件')
  const saved = await revise(db, a, { ...request, phase: 'confirm', previewId: preview.previewId }, {})
  assert.ok(saved.ok && saved.status === 'completed')
  db.close()
  assert.throws(() => old.openSite(dir), /Incompatible site/)
  const reopened = openSite(dir)
  assert.deepEqual(storage(dir), { schema: 10, mode: 'wal' })
  assert.deepEqual(await revise(reopened.db, a, edit, {}), { ...saved, replayed: true })
  const checked = execute(reopened.db, a, 'task.read', { taskId })
  success(checked)
  assert.equal(checked.history[5]!.body, current.history[2]!.body.slice(0, offset) + '请带证件')
  assert.deepEqual(checked.files.slice(0, 5), files)
  assert.equal(reopened.db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
  assert.deepEqual(reopened.db.prepare('PRAGMA foreign_key_check').all(), [])
  reopened.db.close()
  const snapshots = readdirSync(dir).filter(name => name.startsWith('before-b03-'))
  assert.equal(snapshots.length, 1)
  const restored = join(root, 'restore')
  cpSync(backup, restored, { recursive: true })
  copyFileSync(join(dir, snapshots[0]!), join(restored, 'site.sqlite'))
  checkLegacy(backup)
  checkLegacy(restored)
  console.log(parent, '3 → 10, tasks/messages/versions/receipts/grants/progress', before.map(t => t.length),
    'DDL rollback + whole backup + automatic snapshot verified by B02; cold V6 replay verified by B03')
})
