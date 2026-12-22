// Produce a schema-5 site with the actual B04.1 sources in a disposable directory.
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
import { connect, success } from './driver.ts'
import { once } from 'node:events'
import { start } from '../src/server.ts'
import { agentId, consent, preview } from './b041-fixture.ts'
import { audit } from './b042-audit.ts'

const parent = '99253dd46f845ede318ad71ec2e33a19adbd8ec7'
const schema = (db: DatabaseSync) => db.prepare('PRAGMA user_version').get()!.user_version

test('S16-A6 · schema 5 producer, rollback, old sources, V9, pause and download', async t => {
  const root = mkdtempSync(join(tmpdir(), 'b042-upgrade-'))
  t.after(() => rmSync(root, { recursive: true }))
  for (const file of ['package.json','packages/contracts/index.ts','packages/contracts/draft.ts',
    'src/site.ts','src/schema.ts','src/service.ts','src/history.ts','src/revision.ts','src/delivery.ts','tests/b03-fixture.ts']) {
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
  const token = readFileSync(join(dir, 'a.token'), 'utf8')
  const writer = readFileSync(join(dir, 'writer.token'), 'utf8')
  assert.equal(schema(original.db), 5)
  assert.deepEqual(storage(dir), { schema: 5, mode: 'delete' })
  const edit = { ...producer.sample(original.db), instruction: producer.casual }
  const { taskId, fileId, baseVersionId } = edit
  const previous = (op: string, data: object) => service.execute(original.db, token, op, data)
  const v6 = await revision.revise(original.db, token, edit, {})
  assert.ok(v6.ok && v6.resultRevision === 6)
  const v7 = previous('task.append', { taskId, requestKey: 'append', baseVersionId, expectedLatestVersionId: v6.versionId,
    instruction: '追加一句', text: '再来一条！' })
  success(v7)
  const v8 = previous('task.shorten', { taskId, requestKey: 'shorten', versionId: v7.versionId, instruction: '再短一点' })
  success(v8)
  const download = { taskId, versionId: baseVersionId, fileId }
  const issued = previous('grant.issue', { ...download, permission: 'download', helper: 'writer', expiresAt: Date.now()+600000 })
  success(issued)
  success(previous('task.finalize', { taskId, versionId: baseVersionId, requestKey: 'final',
    instruction: '第三版定稿', expectedGeneration: 0 }))
  const history = previous('task.read', { taskId })
  success(history)
  const tables = original.db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all()
  const queries = tables.map(({ name }: { name: string }) => {
    const columns = original.db.prepare('PRAGMA table_info(' + name + ')').all().map((r: { name: string }) => r.name)
    return 'SELECT rowid,' + columns.join(',') + ' FROM ' + name + ' ORDER BY rowid'
  })
  const rows = (db: DatabaseSync) => queries.map((q: string) => db.prepare(q).all())
  const before = rows(original.db)
  original.db.close()
  const backup = join(root, 'backup'), failed = join(root, 'failed')
  cpSync(dir, backup, { recursive: true })
  cpSync(dir, failed, { recursive: true })
  const collision = new DatabaseSync(join(failed, 'site.sqlite'))
  // Trigger a failure after both CHECK-constrained tables have been rebuilt.
  collision.exec('ALTER TABLE revision_jobs ADD COLUMN expected TEXT')
  collision.close()
  assert.throws(() => openSite(failed), /duplicate column/)
  function verifyLegacy(path: string) {
    const restored = old.openSite(path)
    assert.equal(schema(restored.db), 5)
    assert.equal(restored.id, original.id)
    assert.deepEqual(rows(restored.db), before)
    assert.deepEqual(service.execute(restored.db, token, 'task.read', { taskId }), history)
    assert.ok(service.execute(restored.db, writer, 'task.download', { ...download, grantId: issued.grantId }).ok)
    assert.ok(!restored.db.prepare('PRAGMA table_info(draft_actions)').all().some((r: { name: string }) => r.name === 'expected'))
    restored.db.close()
  }
  verifyLegacy(failed)
  const upgraded = openSite(dir)
  const { db } = upgraded
  assert.equal(schema(db), 10)
  assert.deepEqual(storage(dir), { schema: 10, mode: 'wal' })
  assert.equal(db.prepare('PRAGMA foreign_keys').get()!.foreign_keys, 1)
  assert.deepEqual(rows(db), before)
  const read = execute(db, token, 'task.read', { taskId })
  success(read)
  assert.deepEqual(read, { ...history, reviewExplicitOnly: true })
  const side = (n: number) => ({ versionId: read.history[n-1]!.versionId, fileId: read.files[n-1]!.fileId })
  for (const [n, source] of [[6,3],[7,3],[8,7]] as const) {
    const result = execute(db, token, 'task.compare', { taskId, right: side(n) })
    assert.ok(result.ok && result.status === 'compared')
    assert.equal(result.left.number, source)
    assert.equal(result.right.number, n)
    assert.equal(result.changes.map(c => c.before).join(''), read.history[source-1]!.body)
    assert.equal(result.changes.map(c => c.after).join(''), read.history[n-1]!.body)
  }
  assert.deepEqual(execute(db, writer, 'task.compare', { taskId, right: { ...side(3), grantId: issued.grantId },
    left: { ...side(3), grantId: issued.grantId } }), failure('forbidden'))
  const request = { taskId, fileId, baseVersionId, sourceId: read.history[2]!.sourceId, requestKey: 'next',
    expectedLatestVersionId: v8.versionId, instruction: '把结尾改为『周五，一起开拍！』' }
  // The upgraded old site has no assistant consent. The new action requires
  // an owner opt-in and a distinct confirmation even with a fixed test reply.
  const body = '🎬 开场。\n从选定的第三版继续。\n周五，一起开拍！\n'
  const received: object[] = []
  const server = start(upgraded, 0, { agent: { id: agentId, async run(context) {
    received.push(context)
    return { body }
  } } })
  let saved
  try {
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const owner = await connect(t, { dir, url: 'http://127.0.0.1:' + address.port }, 'a', 'http')
    assert.deepEqual(await owner('task.continue', { ...request, phase: 'preview' }), failure('disconnected'))
    assert.deepEqual(received, [])
    await consent(owner)
    const confirm = await preview(owner, 'task.continue', request, body)
    assert.deepEqual(await owner('task.read', { taskId }), read)
    saved = await owner('task.continue', confirm)
    assert.deepEqual(received, [{ operation: 'continue', body: read.history[2]!.body, instruction: request.instruction }])
  } finally {
    await new Promise<void>(finish => server.close(() => finish()))
  }
  assert.ok(saved.ok && saved.status === 'completed' && saved.resultRevision === 9)
  db.close()
  assert.throws(() => old.openSite(dir), /Incompatible site/)
  const prior = process.env.BC_CONTINUE_READONLY
  process.env.BC_CONTINUE_READONLY = '1'
  const reopened = openSite(dir)
  try {
    assert.deepEqual(storage(dir), { schema: 10, mode: 'wal' })
    const current = execute(reopened.db, token, 'task.read', { taskId })
    success(current)
    assert.equal(current.continuationPaused, true)
    assert.equal(current.personalFinal?.number, 3)
    assert.deepEqual(current.history.slice(0,8), history.history)
    assert.deepEqual(current.files.slice(0,8), history.files)
    assert.equal(current.history[8]!.body, body)
    assert.equal(current.history[8]!.method, '助手续写')
    assert.deepEqual(execute(reopened.db, token, 'task.continue', request), saved)
    assert.deepEqual(execute(reopened.db, token, 'task.continue', { ...request, requestKey: 'disabled',
      expectedLatestVersionId: saved.versionId }), failure('forbidden'))
    const right = { versionId: saved.versionId, fileId: current.files[8]!.fileId }
    const result = execute(reopened.db, token, 'task.compare', { taskId, right })
    assert.ok(result.ok && result.status === 'compared' && result.left.number === 3)
    const file = execute(reopened.db, token, 'task.download', { taskId, ...right })
    assert.ok(file.ok && file.status === 'ready' && file.body === current.history[8]!.body)
    assert.equal(audit(join(dir, 'site.sqlite')).writes.length, 1)
  } finally {
    reopened.db.close()
    if (prior === undefined) delete process.env.BC_CONTINUE_READONLY
    else process.env.BC_CONTINUE_READONLY = prior
  }
  const snapshots = readdirSync(dir).filter(name => name.startsWith('before-b042-'))
  assert.equal(snapshots.length, 1)
  const restored = join(root, 'restore')
  cpSync(backup, restored, { recursive: true })
  copyFileSync(join(dir, snapshots[0]!), join(restored, 'site.sqlite'))
  verifyLegacy(backup)
  verifyLegacy(restored)
  console.log(parent, 'schema 5 → 10, 15 tables, rowids, grant, 3→6 selection, 3→7 append, 7→8 shorten, 3→9 continue')
  console.log('DDL rollback and both backups read by B04.1, pause blocks new edits, replay, historical marker, compare and download retained')
})
