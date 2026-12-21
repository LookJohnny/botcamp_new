import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { DatabaseSync } from 'node:sqlite'
import { initSite, openSite } from '../src/site.ts'

export const phrase = 'BotCamp 能为你匹配具有互补技能的创作者。'
export const replacement = 'BotCamp 会帮你找到技能互补的搭档。'
export const casual = '这句改得口语一点'
export const simulated = 'BotCamp 会帮你找个技能互补的搭档。'
export const prefix = '🎬 第三版开场\n' + phrase + '\n\n'
export const content = prefix + phrase + '\n第三版尾段保留。\n'
export const expected = (value: string) => prefix + value + '\n第三版尾段保留。\n'

export function sample(db: DatabaseSync, owner = 'a', index = 0, body = content) {
  const taskId = randomUUID()
  const now = Date.now()
  db.prepare('INSERT INTO tasks VALUES (?,?,?,?)').run(taskId, owner, '拍摄邀请稿 ' + (index + 1), now)
  let base: string | null = null
  let message = ''
  // The last two historical snapshots share one request. No historical row is removed.
  for (let i = 1; i <= 5; i++) {
    const version = randomUUID()
    if (i < 5) {
      message = randomUUID()
      db.prepare('INSERT INTO messages VALUES (?,?,?,?,?,?,?,?,?)').run(message, taskId, taskId, owner,
        owner, now + i, i === 1 ? 'organize' : 'append', i === 4 ? '准备最后两版' : '准备稿件 ' + i, null)
    }
    db.prepare('INSERT INTO versions VALUES (?,?,?,?,?,?)').run(version, taskId, i, message, base,
      i === 3 ? body : '🎬 第' + i + '版开场\n' + phrase + '\n\n' + phrase + '\n第' + i + '版尾段。\n')
    db.prepare('INSERT INTO files VALUES (?,?,?,?,?)').run(version, randomUUID(), '邀请稿.txt', randomUUID(), 'keep ' + i)
    base = version
  }
  db.prepare('INSERT INTO progress(owner,task,updated,version) VALUES (?,?,?,?)').run(owner, taskId, now + 5, base)
  const v3 = db.prepare(`SELECT id,body,file_id,filename FROM versions JOIN files ON version=id
    WHERE task=? AND number=3`).get(taskId)!
  assert.equal(v3.body, body)
  const start = body.lastIndexOf(phrase)
  return { taskId, requestKey: randomUUID(), baseVersionId: String(v3.id), expectedLatestVersionId: base!,
    fileId: String(v3.file_id), filename: String(v3.filename), start, end: start + phrase.length,
    excerpt: phrase, instruction: '改为『' + replacement + '』' }
}

export function seed(dir: string, perOwner = 1) {
  initSite(dir)
  const { db } = openSite(dir)
  try {
    db.exec('BEGIN IMMEDIATE')
    const manifest = []
    for (const owner of ['a', 'b']) for (let i = 0; i < perOwner; i++) {
      const { taskId, baseVersionId, expectedLatestVersionId } = sample(db, owner, i)
      manifest.push({ owner, taskId, baseVersionId, expectedLatestVersionId })
    }
    db.exec('COMMIT')
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    return manifest
  } finally { db.close() }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const [, , dir, count = '1'] = process.argv
  if (!dir || !/^[1-9]\d{0,4}$/.test(count)) throw Error('Usage: node tests/b03-fixture.ts <new-dir> [per-owner]')
  console.log(JSON.stringify(seed(dir, Number(count))))
}
