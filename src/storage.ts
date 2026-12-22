import { createHash, randomUUID } from 'node:crypto'
import {
  accessSync, closeSync, constants, fsyncSync, lstatSync, openSync, readFileSync, renameSync, rmSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { actors } from '../packages/contracts/index.ts'
import { checkSchema, latest, readSchemaVersion, upgrade } from './schema.ts'

const timeout = 5000
const SQLITE_BUSY = 5
const backups = new Map([[2, 'b02'], [3, 'b03'], [4, 'b041'], [5, 'b042'], [6, 'b043'], [7, 'b043-confirm'], [8, 'b043-agent'], [9, 's05']])
const mode = (db: DatabaseSync) => db.prepare('PRAGMA journal_mode').get()!.journal_mode

function durable(db: DatabaseSync) {
  db.exec('PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON')
  if (db.prepare('PRAGMA synchronous').get()!.synchronous !== 2 ||
      db.prepare('PRAGMA foreign_keys').get()!.foreign_keys !== 1) throw Error('Cannot enforce site durability')
}

export function enableWal(db: DatabaseSync) {
  durable(db)
  if (db.prepare('PRAGMA journal_mode=WAL').get()!.journal_mode !== 'wal' || mode(db) !== 'wal') {
    throw Error('WAL unavailable')
  }
}

function identity(db: DatabaseSync, id: string) {
  const rows = db.prepare('SELECT id FROM site LIMIT 2').all()
  if (!id || rows.length !== 1 || rows[0]!.id !== id) throw Error('Wrong site')
  const users = db.prepare('SELECT actor,digest FROM identities').all()
  if (users.length !== actors.length || !actors.every(actor =>
    users.some(user => user.actor === actor && /^[a-f0-9]{64}$/u.test(String(user.digest))))) {
    throw Error('Wrong site identities')
  }
}

function inspect(db: DatabaseSync, id: string) {
  identity(db, id)
  if (db.prepare('PRAGMA integrity_check').get()!.integrity_check !== 'ok') throw Error('Damaged site')
  return checkSchema(db)
}

// VACUUM INTO reads committed WAL frames as well as the main file. Check
// every row, including implicit rowids used by historical chat cursors,
// before publishing the snapshot as a rollback point.
function fingerprint(db: DatabaseSync) {
  const hash = createHash('sha256')
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' ORDER BY name")
  for (const { name } of tables.iterate()) {
    const table = '"' + String(name).replaceAll('"', '""') + '"'
    hash.update(table)
    for (const row of db.prepare('SELECT rowid,* FROM ' + table + ' ORDER BY rowid').iterate()) {
      hash.update(JSON.stringify(row))
    }
  }
  return hash.digest('hex')
}

function snapshot(source: DatabaseSync, dir: string, id: string, schema: number) {
  const target = join(dir, 'before-' + (backups.get(schema) ?? 'wal') + '-' + randomUUID() + '.sqlite')
  const temp = target + '.partial'
  const fd = openSync(temp, 'wx', 0o600)
  try {
    try {
      source.prepare('VACUUM INTO ?').run(temp)
      fsyncSync(fd)
    } finally { closeSync(fd) }
    readOnly(temp, copy => {
      if (inspect(copy, id) !== schema || fingerprint(copy) !== fingerprint(source)) throw Error('Incomplete backup')
    })
    renameSync(temp, target)
  } catch (error) {
    rmSync(temp, { force: true })
    throw error
  }
  const directory = openSync(dir, 'r')
  try { fsyncSync(directory) } finally { closeSync(directory) }
}

function readOnly<T>(path: string, check: (db: DatabaseSync) => T) {
  const db = new DatabaseSync(path, { readOnly: true, timeout })
  try { return check(db) } finally { db.close() }
}

function convert(file: string, dir: string, id: string) {
  const deadline = Date.now() + timeout
  for (;;) {
    const db = new DatabaseSync(file, { timeout })
    try {
      durable(db)
      if (mode(db) === 'wal') return
      // Retain the file lock across VACUUM and journal_mode, which cannot
      // run inside a transaction. A competing converter may already have
      // reopened in shared WAL mode. Recheck on a fresh handle in that case.
      try {
        db.exec('PRAGMA busy_timeout=200; PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; COMMIT')
      } catch (error) {
        // Extended SQLite result codes retain the primary result in the low byte.
        if (error instanceof Error && 'errcode' in error && typeof error.errcode === 'number' &&
            (error.errcode & 0xff) === SQLITE_BUSY && Date.now() < deadline) continue
        throw error
      }
      if (mode(db) === 'wal') return
      const schema = inspect(db, id)
      snapshot(db, dir, id, schema)
      enableWal(db)
      upgrade(db, () => { /* already backed up under the same exclusive lock */ })
      return
    } finally { db.close() }
  }
}

export function openExisting(dir: string) {
  const path = join(dir, 'site.sqlite')
  const marker = join(dir, 'site.id')
  // lstat follows the final symlink when the supplied directory ends in '/'.
  if (!lstatSync(dirname(path)).isDirectory()) throw Error('Missing site database')
  const main = lstatSync(path)
  if (!main.isFile() || main.nlink !== 1 || !lstatSync(marker).isFile()) {
    throw Error('Missing site database')
  }
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const sidecar = path + suffix
    const entry = lstatSync(sidecar, { throwIfNoEntry: false })
    if (!entry) continue
    if (!entry.isFile() || entry.nlink !== 1) throw Error('Invalid SQLite sidecar')
    // The last connection can remove its own sidecars during this check.
    try { accessSync(sidecar, constants.W_OK) } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  const id = readFileSync(marker, 'utf8')
  const originalMode = readOnly(path, db => {
    db.exec('BEGIN')
    inspect(db, id)
    return mode(db)
  })
  accessSync(dir, constants.W_OK | constants.X_OK)
  accessSync(path, constants.W_OK)
  // mode=rw disallows CREATE even if the file disappears after preflight.
  const file = pathToFileURL(path).href + '?mode=rw'
  if (originalMode !== 'wal') convert(file, dir, id)
  const db = new DatabaseSync(file, { timeout })
  try {
    durable(db)
    identity(db, id)
    if (mode(db) !== 'wal') throw Error('WAL unavailable')
    // For an existing WAL database, upgrade holds BEGIN IMMEDIATE. A second
    // read-only handle can take the backup without competing for its write lock.
    upgrade(db, schema => readOnly(path, reader => snapshot(reader, dir, id, schema)))
    if (readSchemaVersion(db) !== latest ||
        db.prepare('PRAGMA foreign_keys').get()!.foreign_keys !== 1) throw Error('Incomplete site upgrade')
    return { db, id }
  } catch (error) {
    db.close()
    throw error
  }
}
