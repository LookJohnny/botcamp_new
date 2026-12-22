import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execute } from '../src/service.ts'
import { initSite, openSite } from '../src/site.ts'
import { sample } from './b03-fixture.ts'

// Fixture preparation only. Each loop can always re-use the immutable V3,
// supplied prefix and trailing line breaks, updating only the expected head.
export function seed(dir: string, perOwner = 2) {
  initSite(dir)
  const { db } = openSite(dir)
  const manifest = []
  try {
    for (const owner of ['a','b']) {
      const token = readFileSync(join(dir, owner + '.token'), 'utf8')
      for (let i = 0; i < perOwner; i++) {
        const prefix = '🎬 第三版开场 ' + owner + '-' + i + '\n' + '再来一次。\n\n'.repeat(i % 4 === 1 ? 200 : 2)
        const { taskId, baseVersionId, expectedLatestVersionId, fileId } = sample(db, owner, i, prefix + '周日拍摄。\n\n')
        db.prepare("UPDATE tasks SET title='宣传片口播' WHERE id=?").run(taskId)
        db.prepare('UPDATE versions SET base=(SELECT id FROM versions WHERE task=? AND number=2) WHERE id=?')
          .run(taskId, expectedLatestVersionId)
        const choice = execute(db, token, 'task.finalize', { taskId, versionId: baseVersionId,
          instruction: '第三版定稿', requestKey: 'mark-' + i, expectedGeneration: 0, confirmed: true })
        assert.ok(choice.ok && choice.status === 'completed')
        const read = execute(db, token, 'task.read', { taskId })
        assert.ok(read.ok && read.personalFinal?.number === 3)
        const versions = read.history.map((v, index) => ({ versionId: v.versionId, fileId: read.files[index]!.fileId,
          sourceId: v.sourceId, number: v.number, body: v.body, base: 'baseVersionId' in v ? v.baseVersionId : null }))
        const expiresAt = Date.now() + 3600000
        const grants = [2,3,5].map(n => {
          const { versionId, fileId } = versions[n - 1]!
          const grant = execute(db, token, 'grant.issue', { permission: 'compare', taskId, versionId, fileId, helper: 'writer', expiresAt })
          assert.ok(grant.ok)
          return { versionId, fileId, grantId: grant.grantId }
        })
        const reader = execute(db, token, 'grant.issue', { permission: 'read', taskId, helper: 'reader', expiresAt })
        assert.ok(reader.ok)
        manifest.push({ owner, taskId, prefix, suffix: '\n\n', versions, grants, readGrantId: reader.grantId,
          edit: { taskId, baseVersionId, expectedLatestVersionId, sourceId: versions[2]!.sourceId, fileId,
            requestKey: 'edit-' + i, instruction: '把结尾改为『周五，一起开拍！』' } })
      }
    }
    return manifest
  } finally { db.close() }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const [, , dir, count = '2'] = process.argv
  if (!dir || !/^[1-9]\d{0,4}$/.test(count)) throw Error('Usage: node tests/b042-fixture.ts <new-dir> [per-owner]')
  console.log(JSON.stringify(seed(dir, Number(count))))
}
