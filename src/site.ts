import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { upgrade } from './schema.ts'
import { actors, type Actor } from '../packages/contracts/index.ts'
export { actors }

export function digest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export function identify(db: DatabaseSync, token: string) {
  const key = digest(token)
  const row = db.prepare(`SELECT actor FROM identities WHERE digest=? UNION ALL
    SELECT actor FROM sessions WHERE digest=? AND expires>?`).get(key, key, Date.now())
  return row?.actor as Actor | undefined
}

function ensureLocal() {
  if (process.env.NODE_ENV === 'production') throw Error('Development identities disabled')
}

export function initSite(dir: string) {
  ensureLocal()
  mkdirSync(dir, { mode: 0o700 })
  const id = randomUUID()
  const db = new DatabaseSync(join(dir, 'site.sqlite'))
  try {
    db.exec(`
      BEGIN;
      CREATE TABLE site (id TEXT PRIMARY KEY) STRICT;
      CREATE TABLE identities (actor TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL) STRICT;
      PRAGMA user_version=1;
    `)
    db.prepare('INSERT INTO site VALUES (?)').run(id)
    for (const actor of actors) {
      const token = randomBytes(32).toString('hex')
      db.prepare('INSERT INTO identities VALUES (?, ?)').run(actor, digest(token))
      writeFileSync(join(dir, actor + '.token'), token, { mode: 0o600, flag: 'wx' })
    }
    db.exec('COMMIT')
    writeFileSync(join(dir, 'site.id'), id, { flag: 'wx' })
  } finally {
    db.close()
  }
}

export function openSite(dir: string) {
  ensureLocal()
  const path = join(dir, 'site.sqlite')
  if (!lstatSync(dir).isDirectory() || !existsSync(path) || !lstatSync(path).isFile()) {
    throw Error('Missing site database')
  }
  const id = readFileSync(join(dir, 'site.id'), 'utf8')
  const db = new DatabaseSync(path, { timeout: 5000 })
  try {
    if (db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok' ||
        db.prepare('SELECT id FROM site').get()?.id !== id ||
        db.prepare('SELECT COUNT(*) AS total FROM identities').get()?.total !== actors.length) {
      throw Error('Wrong or damaged site')
    }
    upgrade(db, dir)
    return { db, id }
  } catch (error) {
    db.close()
    throw error
  }
}

export const siteDir = process.env.BC_DATA ?? '.local'
export type Site = ReturnType<typeof openSite>
