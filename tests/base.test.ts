import assert from 'node:assert/strict'
import { test } from 'node:test'
import { copyFileSync, mkdtempSync, rmSync, truncateSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { initSite, openSite, actors } from '../src/site.ts'
import { input, result, samples } from '../packages/contracts/index.ts'

test('S01-R01 · v1 success, refusal and malformed input', () => {
  for (const name of Object.keys(samples) as (keyof typeof samples)[]) {
    const example = samples[name]
    input[name].parse(example.request)
    result[name].parse(example.success)
    result[name].parse(example.denied)
    assert.equal(input[name].safeParse({ ...example.request, actor: 'a' }).success, false)
    assert.equal(result[name].safeParse({ ...example.denied, text: 'extra' }).success, false)
  }
  assert.equal(input['task.submit'].safeParse({ ...samples['task.submit'].request, text: '  ' }).success, false)
})

test('S01-R01 · explicit init, stable reopen, fail closed', context => {
  const root = mkdtempSync(join(tmpdir(), 'bc-base-'))
  context.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'site')
  assert.throws(() => openSite(dir))
  initSite(dir)
  assert.throws(() => initSite(dir))
  const original = openSite(dir)
  const before = original.db.prepare('SELECT * FROM identities ORDER BY actor').all()
  assert.equal(before.length, actors.length)
  original.db.close()
  const reopened = openSite(dir)
  assert.equal(reopened.id, original.id)
  assert.deepEqual(reopened.db.prepare('SELECT * FROM identities ORDER BY actor').all(), before)
  reopened.db.close()
  const other = join(root, 'other')
  initSite(other)
  const file = join(dir, 'site.sqlite')
  copyFileSync(join(other, 'site.sqlite'), file)
  assert.throws(() => openSite(dir))
  truncateSync(file, 0)
  assert.throws(() => openSite(dir))
  rmSync(file)
  assert.throws(() => openSite(dir))
  assert.throws(() => truncateSync(file, 0))
  console.log('S01-R01 identities reopened:', before.length, 'missing/swapped/empty DB rejected')
})
