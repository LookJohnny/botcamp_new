// Frozen sources create and read their own DELETE sites. No journal mode overrides.
import assert from 'node:assert/strict'
import { execFileSync, fork } from 'node:child_process'
import { once } from 'node:events'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { execute } from '../src/service.ts'
import { openSite } from '../src/site.ts'
import { connect } from './driver.ts'
import { ledger, storage } from './wal-legacy-storage.ts'

const revisions = [
  { schema: 7, commit: 'b295e7f2bd1062c0ea70a55df5b40713c59bdd61', fixture: 'tests/b043-fixture.ts',
    operation: 'task.review', input: 'ask', backup: 'before-b043-confirm-', reviewCount: 1 },
  { schema: 6, commit: 'ed2c703e0c77c6e55f036d225349065657870b11', fixture: 'tests/b042-fixture.ts',
    operation: 'task.continue', input: 'edit', backup: 'before-b043-', reviewCount: 0 },
] as const
const database = (dir: string) => join(dir, 'site.sqlite')
const backups = (dir: string) => readdirSync(dir).filter(name => name.startsWith('before-'))

function waitingServer(dir: string) {
  const child = fork('tests/wal-legacy-server.ts', [], { env: { BC_DATA: dir }, silent: true })
  let log = ''
  child.stderr!.on('data', data => { log += data })
  const timer = setTimeout(() => child.kill(), 15000).unref()
  const closed = once(child, 'exit').finally(() => clearTimeout(timer))
  const message = () => Promise.race([once(child, 'message'), closed.then(() => { throw Error('Server exited: ' + log) })])
  return {
    pid: child.pid, ready: message().then(([value]) => assert.equal(value, 'ready')),
    async start() {
      const listening = message()
      child.send('open')
      const [{ url, mode }] = await listening
      assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
      return { dir, url: String(url), mode }
    },
    async close() {
      if (child.connected) child.disconnect()
      const [code] = await closed
      assert.equal(code, 0, log)
    },
  }
}

for (const { schema, commit, fixture, operation, input, backup, reviewCount } of revisions) test(
  'B04.3 · simultaneous first open of schema ' + schema + ' DELETE, replay and rollback',
  { timeout: 25000 }, async t => {
    const root = mkdtempSync(join(tmpdir(), 'wal-legacy-'))
    t.after(() => rmSync(root, { recursive: true }))
    const repository = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
    const archive = execFileSync('git', ['-C', repository, 'archive', commit, 'package.json', 'src', 'packages/contracts',
      'tests/b03-fixture.ts', fixture])
    execFileSync('tar', ['-xf', '-', '-C', root], { input: archive })
    symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'dir')
    const legacy = (file: string) => import(pathToFileURL(join(root, file)).href)
    const old = await legacy('src/site.ts')
    if (schema === 7) {
      // The previous installer could leave an unstarted DELETE site at version 1.
      const pending = join(root, 'unstarted')
      old.initSite(pending)
      assert.deepEqual(storage(pending), { schema: 1, mode: 'delete' })
      openSite(pending).db.close()
      assert.deepEqual(storage(pending), { schema: 10, mode: 'wal' })
      const snapshots = backups(pending)
      assert.equal(snapshots.length, 1)
      const copy = new DatabaseSync(join(pending, snapshots[0]!), { readOnly: true })
      try {
        assert.equal(copy.prepare('PRAGMA user_version').get()!.user_version, 1)
        assert.equal(copy.prepare('SELECT id FROM site').get()!.id, readFileSync(join(pending, 'site.id'), 'utf8'))
      } finally { copy.close() }
      console.log('Unstarted legacy installer: 1 DELETE → 10 WAL, verified original bootstrap snapshot')
    }
    const service = await legacy('src/service.ts')
    const producer = await legacy(fixture)
    const dir = join(root, 'site')
    const [{ taskId, [input]: request }] = producer.seed(dir, 1)
    const token = readFileSync(join(dir, 'a.token'), 'utf8')
    const original = old.openSite(dir)
    let saved, history
    try {
      saved = service.execute(original.db, token, operation, request)
      assert.ok(saved.ok)
      if (schema === 7) assert.ok(saved.status === 'reviewed' && saved.number === 3 && saved.replayed === false)
      else assert.equal(saved.resultRevision, 6)
      history = service.execute(original.db, token, 'task.read', { taskId })
      assert.ok(history.ok && history.personalFinal.number === 3)
    } finally { original.db.close() }
    const replay = schema === 7 ? { ...saved, replayed: true } : saved
    const before = ledger(dir)
    assert.equal(before.counts.reviews ?? 0, reviewCount)
    const witness = new DatabaseSync(database(dir), { readOnly: true })
    try {
      const row = witness.prepare('SELECT operation,task,version,actor,request_key FROM receipts WHERE id=?').get(saved.receiptId)!
      assert.equal(row.task, taskId)
      assert.equal(row.actor, 'a')
      assert.equal(row.request_key, request.requestKey)
      if (schema === 7) {
        assert.equal(row.operation, 'review')
        assert.equal(row.version, null)
        const record = witness.prepare('SELECT * FROM reviews WHERE receipt=?').get(saved.receiptId)!
        assert.equal(record.id, saved.reviewId)
        assert.equal(record.version, saved.versionId)
        assert.equal(record.answer, saved.answer)
        assert.equal(record.outcome, saved.outcome)
        assert.deepEqual(JSON.parse(String(record.scope)), request.scope)
      } else {
        assert.equal(row.operation, 'continue')
        assert.equal(row.version, saved.versionId)
        const branch = witness.prepare('SELECT base,number FROM versions WHERE id=?').get(saved.versionId)!
        assert.equal(branch.number, 6)
        assert.equal(branch.base, request.baseVersionId)
      }
    } finally { witness.close() }
    assert.deepEqual(storage(dir), { schema, mode: 'delete' })
    assert.deepEqual(backups(dir), [])

    const servers = [waitingServer(dir), waitingServer(dir)]
    try {
      await Promise.all(servers.map(s => s.ready))
      assert.notEqual(servers[0]!.pid, servers[1]!.pid)
      // Let both readers see the old schema before either can become the migrator.
      // The empty reservation is released while each server is still starting.
      const gate = schema === 6 ? new DatabaseSync(database(dir)) : undefined
      gate?.exec('BEGIN IMMEDIATE')
      const release = setTimeout(() => gate?.close(), 100)
      const endpoints = await Promise.all(servers.map(s => s.start())).finally(() => {
        clearTimeout(release)
        if (gate?.isOpen) gate.close()
      })
      const observed = storage(dir)
      console.log(commit, 'DELETE →', observed, 'PIDs', servers.map(s => s.pid), 'backups', backups(dir).length)
      assert.deepEqual(observed, { schema: 10, mode: 'wal' })
      assert.deepEqual(endpoints.map(e => e.mode), ['wal', 'wal'])
      await Promise.all(endpoints.map(async endpoint => {
        const client = await connect(t, endpoint, 'a', 'http')
        assert.deepEqual(await client(operation, request), replay)
        assert.deepEqual(await client('task.read', { taskId }), { ...history, reviewExplicitOnly: true })
      }))
    } finally { await Promise.all(servers.map(s => s.close())) }

    const snapshots = backups(dir)
    assert.equal(snapshots.length, 1)
    assert.ok(snapshots[0]!.startsWith(backup))
    assert.deepEqual(storage(dir), { schema: 10, mode: 'wal' })
    const observer = new DatabaseSync(database(dir), { readOnly: true })
    try {
      const version = () => observer.prepare('PRAGMA data_version').get()!.data_version
      const epoch = version()
      const reopened = openSite(dir)
      try {
        assert.equal(reopened.id, original.id)
        assert.equal(version(), epoch, 'healthy WAL startup wrote to the database')
        assert.deepEqual(execute(reopened.db, token, operation, request), replay)
      } finally { reopened.db.close() }
    } finally { observer.close() }
    assert.deepEqual(backups(dir), snapshots)
    assert.deepEqual(storage(dir), { schema: 10, mode: 'wal' })
    const after = ledger(dir)
    assert.deepEqual(after.counts, { ...before.counts, revision_previews: 0, reviews: reviewCount,
      local_device: 1, device_leases: 0, device_events: 0, agent_approvals: 0, agent_calls: 0, agent_consent: 0, agent_grants: 0,
      agent_history: before.counts.receipts! + before.counts.revision_jobs! })
    for (const [table, hash] of Object.entries(before.hashes)) assert.equal(after.hashes[table], hash, table)
    const upgraded = new DatabaseSync(database(dir), { readOnly: true })
    try {
      for (const [kind, column, table] of [['receipt', 'id', 'receipts'], ['job', 'call_id', 'revision_jobs']]) {
        assert.deepEqual(upgraded.prepare(`SELECT ${column} FROM ${table} EXCEPT
          SELECT id FROM agent_history WHERE kind=?`).all(kind!), [])
      }
    } finally { upgraded.close() }

    const restored = join(root, 'restored')
    mkdirSync(restored)
    for (const name of readdirSync(dir)) {
      if (name === 'site.id' || name.endsWith('.token')) copyFileSync(join(dir, name), join(restored, name))
    }
    copyFileSync(join(dir, snapshots[0]!), database(restored))
    assert.deepEqual(storage(restored), { schema, mode: 'delete' })
    const rollback = old.openSite(restored)
    try {
      assert.equal(rollback.id, original.id)
      assert.deepEqual(service.execute(rollback.db, token, 'task.read', { taskId }), history)
      assert.deepEqual(service.execute(rollback.db, token, operation, request), replay)
    } finally { rollback.db.close() }
    assert.deepEqual(ledger(restored), before)
    console.log('Cold WAL restart without migration, original reader replay from one DELETE snapshot, integrity ok', after.counts)
  })
