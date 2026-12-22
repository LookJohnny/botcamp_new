import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  chmodSync, copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync,
  symlinkSync, truncateSync, writeFileSync,
} from 'node:fs'
import { once } from 'node:events'
import { createConnection } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { execute } from '../src/service.ts'
import { initSite, openSite } from '../src/site.ts'
import { launch } from './chrome-service.ts'
import { connect, credential, success } from './driver.ts'

function temporary(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'bc-wal-default-'))
  t.after(() => rmSync(root, { recursive: true }))
  return join(root, 'site #1? 中文')
}

function inspect(dir: string, stage: string) {
  const db = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true, timeout: 5000 })
  try {
    db.exec('BEGIN')
    const mode = db.prepare('PRAGMA journal_mode').get()!.journal_mode
    const schema = db.prepare('PRAGMA user_version').get()!.user_version
    assert.equal(schema, stage === 'site:init' ? 1 : 10)
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    console.log(stage, 'journal_mode', mode, 'schema', schema, 'integrity ok, foreign_key_check 0')
    return mode
  } finally { db.close() }
}

test('B04.3 · public site:init, simultaneous first start, active reader, three clients and cold reopen', { timeout: 30000 }, async t => {
  const dir = temporary(t)
  execFileSync('pnpm', ['site:init'], { env: { PATH: process.env.PATH, HOME: process.env.HOME, BC_DATA: dir } })
  const modes = [inspect(dir, 'site:init')]
  const boot = async () => {
    const site = await launch(dir)
    t.after(site.stop)
    return site
  }
  const [one, two] = await Promise.all([boot(), boot()])
  modes.push(inspect(dir, 'first pair'))
  const http = await connect(t, one, 'a', 'http')
  const cli = await connect(t, two, 'a', 'cli')
  const first = await http('task.submit', { action: 'save', title: '初稿标题', text: '首稿', requestKey: 'first' })
  success(first)
  const { taskId } = first
  const pinned = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true })
  try {
    pinned.exec('BEGIN')
    const count = () => pinned.prepare('SELECT count(*) n FROM versions').get()!.n
    assert.equal(count(), 1)
    assert.equal(modes[1], 'wal')
    const append = { taskId, baseVersionId: first.versionId, expectedLatestVersionId: first.versionId,
      instruction: '继续', text: '另一端追加', requestKey: 'second' }
    const second = await cli('task.append', append)
    success(second)
    assert.equal(count(), 1)
    const visible = await http('task.read', { taskId })
    assert.ok(visible.ok && visible.history.length === 2)
    pinned.exec('COMMIT')
    assert.equal(count(), 2)
    console.log('active reader V1, concurrent CLI → HTTP V2, released reader V2')
  } finally { pinned.close() }
  await Promise.all([one.stop(), two.stop()])
  modes.push(inspect(dir, 'shutdown'))
  const cold = await boot()
  modes.push(inspect(dir, 'cold start'))
  assert.deepEqual(modes, ['wal','wal','wal','wal'])
  const mcp = await connect(t, cold, 'a', 'mcp')
  assert.deepEqual(await mcp('task.submit', { action: 'save', title: '初稿标题', text: '首稿', requestKey: 'first' }), first)
  const latest = await mcp('task.read', { taskId })
  assert.ok(latest.ok && latest.history.length === 2)
  await cold.stop()
  const site = openSite(dir)
  try {
    assert.equal(site.db.prepare('PRAGMA journal_mode').get()!.journal_mode, 'wal')
    assert.equal(site.db.prepare('PRAGMA synchronous').get()!.synchronous, 2)
    assert.equal(site.db.prepare('PRAGMA foreign_keys').get()!.foreign_keys, 1)
    assert.deepEqual(readdirSync(dir).filter(file => file.startsWith('before-')), [])
    console.log('service connection WAL, synchronous FULL, foreign_keys ON, repeated open without snapshots')
  } finally { site.db.close() }
})

// A standalone snapshot gives each injected failure a clean DELETE database.
// The separate legacy upgrade tests exercise actual archived programs.
function isolated(t: TestContext) {
  const dir = temporary(t)
  const origin = dir + '-source'
  initSite(origin)
  const { db } = openSite(origin)
  const path = join(dir, 'site.sqlite')
  try {
    const token = readFileSync(join(origin, 'a.token'), 'utf8')
    const saved = execute(db, token, 'task.submit', { action: 'save', title: '存档', text: '保留原文', requestKey: 'saved' })
    assert.ok(saved.ok)
    mkdirSync(dir)
    copyFileSync(join(origin, 'site.id'), join(dir, 'site.id'))
    db.prepare('VACUUM INTO ?').run(path)
  } finally { db.close() }
  const backups = () => readdirSync(dir).filter(f => f.startsWith('before-') && f.endsWith('.sqlite'))
  return { dir, path, backups }
}

function checkOriginal(path: string) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    assert.equal(db.prepare('PRAGMA journal_mode').get()!.journal_mode, 'delete')
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.equal(db.prepare('SELECT count(*) n FROM receipts').get()!.n, 1)
    assert.equal(db.prepare('SELECT text FROM messages').get()!.text, '保留原文')
  } finally { db.close() }
}

for (const [name, sql] of [
  ['unsupported version', 'PRAGMA user_version=11'],
  ['missing device', 'DROP TABLE local_device'],
  ['missing lease ledger', 'DROP TABLE device_leases'],
  ['incomplete device history', 'ALTER TABLE device_events DROP COLUMN reason'],
  ['missing agent history', 'DROP TABLE agent_history'],
  ['missing agent consent', 'DROP TABLE agent_consent'],
  ['incomplete call ledger', 'ALTER TABLE agent_calls DROP COLUMN output_digest'],
  ['populated site disguised as bootstrap', 'PRAGMA user_version=1'],
  ['missing confirmation table', 'DROP TABLE revision_previews'],
  ['missing review table', 'DROP TABLE reviews'],
  ['incomplete session layout', 'ALTER TABLE sessions DROP COLUMN actor'],
  ['dangling task', "PRAGMA foreign_keys=OFF; UPDATE tasks SET owner='unknown'"],
  ['corrupt identities', "UPDATE identities SET digest='bad' WHERE actor='a'"],
] as const) test('WAL preflight rejects ' + name + ' before conversion', t => {
  const { dir, path, backups } = isolated(t)
  const db = new DatabaseSync(path)
  try { db.exec(sql) } finally { db.close() }
  const original = readFileSync(path)
  assert.throws(() => openSite(dir))
  assert.ok(readFileSync(path).equals(original))
  assert.deepEqual(backups(), [])
})

test('WAL preflight rejects insufficient permissions, wrong site, invalid sidecar, empty or missing DB', t => {
  const { dir, path, backups } = isolated(t)
  const original = readFileSync(path)
  for (const [file, denied, allowed] of [[dir, 0o500, 0o700], [path, 0o400, 0o600]] as const) {
    chmodSync(file, denied)
    try { assert.throws(() => openSite(dir)) } finally { chmodSync(file, allowed) }
  }
  symlinkSync(join(dir, 'missing'), path + '-wal')
  assert.throws(() => openSite(dir))
  assert.ok(!existsSync(join(dir, 'missing')))
  rmSync(path + '-wal')
  const marker = join(dir, 'site.id')
  const id = readFileSync(marker)
  writeFileSync(marker, 'other')
  assert.throws(() => openSite(dir))
  assert.ok(readFileSync(path).equals(original))
  writeFileSync(marker, id)
  truncateSync(path)
  assert.throws(() => openSite(dir))
  assert.equal(readFileSync(path).length, 0)
  rmSync(path)
  assert.throws(() => openSite(dir))
  assert.equal(existsSync(path), false)
  assert.deepEqual(backups(), [])
})

test('a hard link must not switch a second site to WAL', t => {
  const { dir, path, backups } = isolated(t)
  linkSync(path, dir + '-alias')
  assert.throws(() => openSite(dir))
  assert.deepEqual(backups(), [])
  checkOriginal(path)
})

test('read-only WAL sidecars cannot silently turn a service into a reader', t => {
  const dir = temporary(t)
  initSite(dir)
  const owner = openSite(dir)
  try {
    for (const suffix of ['-wal', '-shm']) {
      const file = join(dir, 'site.sqlite' + suffix)
      chmodSync(file, 0o400)
      try { assert.throws(() => openSite(dir).db.close()) } finally { chmodSync(file, 0o600) }
    }
    assert.equal(inspect(dir, 'original WAL remains readable'), 'wal')
  } finally { owner.db.close() }
})

test('conversion refuses a held reader, then takes a single restorable snapshot after release', t => {
  const { dir, path, backups } = isolated(t)
  const reader = new DatabaseSync(path, { readOnly: true })
  try {
    reader.exec('BEGIN; SELECT * FROM receipts')
    assert.throws(() => openSite(dir), /locked/)
    assert.deepEqual(backups(), [])
    checkOriginal(path)
  } finally { reader.close() }
  openSite(dir).db.close()
  assert.equal(inspect(dir, 'after releasing reader'), 'wal')
  assert.equal(backups().length, 1)
  checkOriginal(join(dir, backups()[0]!))
})

for (const fault of ['incomplete snapshot', 'journal switch refused']) {
  test('WAL fail closed on ' + fault + ', retain source and allow retry', t => {
    const { dir, path, backups } = isolated(t)
    const prepare = DatabaseSync.prototype.prepare
    let injected = 0
    // Only substitute the failed statement. All reads and subsequent retries use real SQLite.
    const stub = t.mock.method(DatabaseSync.prototype, 'prepare', function (this: DatabaseSync, sql: string) {
      if (fault === 'journal switch refused' && sql === 'PRAGMA journal_mode=WAL') {
        injected++
        return prepare.call(this, 'PRAGMA journal_mode')
      }
      if (fault === 'incomplete snapshot' && sql === 'VACUUM INTO ?') {
        injected++
        return prepare.call(this, 'SELECT ?')
      }
      return prepare.call(this, sql)
    })
    try { assert.throws(() => openSite(dir), fault === 'journal switch refused' ? /WAL unavailable/ : /no such table/) }
    finally { stub.mock.restore() }
    assert.equal(injected, 1)
    checkOriginal(path)
    assert.equal(backups().length, fault === 'journal switch refused' ? 1 : 0)
    for (const backup of backups()) checkOriginal(join(dir, backup))
    openSite(dir).db.close()
    assert.equal(inspect(dir, 'clean retry after ' + fault), 'wal')
  })
}

test('WAL shutdown releases unused browser connections and finishes a started request before cold reopen',
  { timeout: 12000 }, async t => {
    const dir = temporary(t)
    initSite(dir)
    const site = await launch(dir)
    const { hostname: host, port } = new URL(site.url)
    const unused = createConnection({ host, port: Number(port) })
    const active = createConnection({ host, port: Number(port) })
    let body = ''
    active.on('data', bytes => { body += bytes })
    let stopped: Promise<void> | undefined
    try {
      await Promise.all([once(unused, 'connect'), once(active, 'connect')])
      const payload = JSON.stringify({ action: 'save', title: '在途', text: '停服前的在途原稿', requestKey: 'drain' })
      const accepted = once(active, 'data')
      active.write('POST /api/v1/task.submit HTTP/1.1\r\nHost: ' + host + ':' + port +
        '\r\nAuthorization: Bearer ' + credential(site, 'a') + '\r\nContent-Type: application/json' +
        '\r\nExpect: 100-continue\r\nConnection: close\r\nContent-Length: ' + Buffer.byteLength(payload) + '\r\n\r\n')
      // The server itself must confirm receipt of the headers before shutdown.
      await accepted
      assert.match(body, /^HTTP\/1\.1 100 Continue/)
      const released = once(unused, 'close', { signal: AbortSignal.timeout(3000) })
      const finished = once(active, 'close')
      stopped = site.stop()
      await released
      assert.equal(unused.bytesWritten, 0)
      active.end(payload)
      await Promise.all([finished, stopped])
      assert.match(body, /\r\nHTTP\/1\.1 200 /)
      assert.match(body, /"ok":true/)
    } finally {
      active.destroy()
      unused.destroy()
      await (stopped ?? site.stop())
    }
    const reopened = await launch(dir)
    try {
      assert.equal(inspect(dir, 'cold after browser preconnect'), 'wal')
      const db = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true })
      try {
        assert.equal(db.prepare('SELECT count(*) n FROM receipts WHERE request_key=?').get('drain')!.n, 1)
        assert.equal(db.prepare('SELECT text FROM messages').get()!.text, '停服前的在途原稿')
      } finally { db.close() }
    } finally { await reopened.stop() }
  })

test('WAL preflight rejects a directory symlink even with a trailing slash or dot', t => {
  const { dir, path, backups } = isolated(t)
  const alias = dir + '-alias'
  symlinkSync(dir, alias, 'dir')
  for (const suffix of ['', '/', '//', '/.']) {
    assert.throws(() => openSite(alias + suffix).db.close(), /Missing site database/)
  }
  assert.deepEqual(backups(), [])
  checkOriginal(path)
  openSite(dir + '/').db.close()
  assert.equal(inspect(dir, 'real directory with a trailing slash'), 'wal')
  assert.equal(backups().length, 1)
})

for (const [statement, message] of [['SELECT abs(-9223372036854775808), ?', /integer overflow/],
  ['SELECT ?', /no such table/]] as const) {
  test('WAL removes only its own partial snapshot on ' + message.source, t => {
    const { dir, path, backups } = isolated(t)
    const prior = 'before-wal-prior.sqlite.partial'
    writeFileSync(join(dir, prior), 'prior')
    const prepare = DatabaseSync.prototype.prepare
    // Fail while writing, or leave an empty file that fails verification.
    const stub = t.mock.method(DatabaseSync.prototype, 'prepare', function (this: DatabaseSync, sql: string) {
      return prepare.call(this, sql === 'VACUUM INTO ?' ? statement : sql)
    })
    try { assert.throws(() => openSite(dir), message) } finally { stub.mock.restore() }
    assert.deepEqual(readdirSync(dir).filter(f => f.endsWith('.partial')), [prior])
    assert.equal(readFileSync(join(dir, prior), 'utf8'), 'prior')
    assert.deepEqual(backups(), [])
    checkOriginal(path)
    openSite(dir).db.close()
    assert.equal(backups().length, 1)
    checkOriginal(join(dir, backups()[0]!))
  })
}

// SQLite reports the primary result in the low byte. Inject at the lock boundary only.
for (const code of [261, 517, 773, 266]) {
  const busy = code !== 266 // BUSY_RECOVERY, BUSY_SNAPSHOT, BUSY_TIMEOUT vs IOERR_READ
  test('WAL conversion ' + (busy ? 'retries' : 'propagates') + ' SQLite extended error ' + code, t => {
    const { dir, path, backups } = isolated(t)
    const failure = Object.assign(Error('lock acquisition'), { errcode: code })
    const exec = DatabaseSync.prototype.exec
    let injected = false
    const stub = t.mock.method(DatabaseSync.prototype, 'exec', function (this: DatabaseSync, sql: string) {
      if (!injected && sql.includes('BEGIN EXCLUSIVE')) {
        injected = true
        throw failure
      }
      return exec.call(this, sql)
    })
    try {
      if (busy) openSite(dir).db.close()
      else assert.throws(() => openSite(dir).db.close(), error => error === failure)
    } finally { stub.mock.restore() }
    assert.ok(injected)
    assert.equal(backups().length, busy ? 1 : 0)
    if (busy) assert.equal(inspect(dir, 'retried ' + code), 'wal')
    checkOriginal(busy ? join(dir, backups()[0]!) : path)
  })
}
