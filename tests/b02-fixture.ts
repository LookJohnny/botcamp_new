import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Success } from '../packages/contracts/index.ts'
import { execute } from '../src/service.ts'
import { initSite, openSite } from '../src/site.ts'
import { success } from './driver.ts'

const material = [
  { title: '春季口播', text: '春季口播\n周五到店' },
  { title: '夏季预告', text: '夏季预告\n海报' },
  { title: '春季口播', text: '春季口播\n周一直播' },
  { title: '拍摄清单', text: '拍摄清单\n场记' },
]
const repeat = '到店请带邀请函'
const additions = [repeat, repeat, '请在前台签到', '现场见！']

// Only initializes a new directory. Stable inputs and keys, fresh identities and IDs on each run.
export function seed(dir: string, v1Only = false, older = 0) {
  initSite(dir)
  const { db } = openSite(dir)
  try {
    const manifest = []
    for (const actor of ['a', 'b']) {
      const token = readFileSync(join(dir, actor + '.token'), 'utf8')
      function create(source: { title: string, text: string }, requestKey: string) {
        const result = execute(db, token, 'task.submit', { action: 'save', ...source, requestKey })
        success(result)
        return result
      }
      for (let i = 0; i < older; i++) {
        create({ title: '历史稿 ' + i, text: '历史稿 ' + i + '\n' + actor + ' 的材料' }, 'older-' + i)
      }
      const tasks = material.map((source, i) => create(source, 'fixture-' + i))
      const { taskId, versionId } = tasks[0]!
      let head = versionId
      const versions = [versionId]
      for (const [index, text] of (v1Only ? [] : additions).entries()) {
        const result = execute(db, token, 'task.append', { taskId, requestKey: 'version-' + (index + 2),
          baseVersionId: head, expectedLatestVersionId: head, instruction: '追加一句「' + text + '」', text })
        success(result)
        head = result.versionId
        versions.push(head)
      }
      const check = execute(db, token, 'task.read', { taskId })
      success(check)
      assert.equal(check.title, material[0]!.title)
      assert.equal(check.history[0].method, '原样保存')
      assert.equal(check.history[0].body, material[0]!.text)
      assert.deepEqual(check.history.map(v => v.versionId), versions)
      assert.deepEqual(check.history.map(v => v.number), v1Only ? [1] : [1, 2, 3, 4, 5])
      if (!v1Only) {
        assert.equal(check.history[2]!.body.split('\n').filter(line => line === repeat).length, 2)
        for (let i = 1; i < versions.length; i++) {
          const next: Success<'task.read'>['history'][number] = check.history[i]!
          assert.ok('baseVersionId' in next)
          assert.equal(next.baseVersionId, versions[i - 1])
          assert.equal(next.body, check.history[i - 1]!.body + '\n' + additions[i - 1])
        }
      }
      manifest.push({ actor, visit: taskId, live: tasks[2]!.taskId, versions, repeatedInV3: v1Only ? 0 : 2 })
    }
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    return { seed: 'b02-1', tasks: 2 * (older + 4), messages: 2 * (older + (v1Only ? 4 : 8)), manifest }
  } finally { db.close() }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const [, , dir, mode = 'v5', history = '0'] = process.argv
  if (!dir || !['v1', 'v5'].includes(mode) || !/^\d{1,5}$/.test(history)) {
    throw Error('Usage: node tests/b02-fixture.ts <new-directory> [v1|v5] [older-per-owner]')
  }
  console.log(JSON.stringify(seed(dir, mode === 'v1', Number(history)), null, 2))
}
