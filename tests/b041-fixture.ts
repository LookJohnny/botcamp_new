import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execute } from '../src/service.ts'
import { digest, initSite, openSite } from '../src/site.ts'

// Only synthetic inputs. Seed through the normal service so all baseline
// versions have sources, files, progress, attribution and recoverable receipts.
export function seed(dir: string, perOwner = 2) {
  initSite(dir)
  const { db } = openSite(dir)
  const manifest = []
  try {
    for (const owner of ['a', 'b']) {
      const token = readFileSync(join(dir, owner + '.token'), 'utf8')
      for (let n = 0; n < perOwner; n++) {
        const source = '宣传片口播\n🎬 ' + owner + '-' + n + ' 开拍！'
        const first = execute(db, token, 'task.submit', { text: source, requestKey: 'seed-' + n, action: 'organize' })
        assert.ok(first.ok)
        const { taskId } = first
        let versionId = first.versionId
        const count = n % 2 ? 5 : 3
        for (let j = 2; j <= count; j++) {
          const part = j === 2 ? '从一声场记板开始。\n\n' + '一起拍片。'.repeat(24) : '镜头 ' + j + '，出发！\n'
          const edit = execute(db, token, 'task.append', { taskId, requestKey: 'seed-' + n + '-' + j,
            baseVersionId: versionId, expectedLatestVersionId: versionId, instruction: '追加口播', text: part })
          assert.ok(edit.ok)
          versionId = edit.versionId
        }
        const read = execute(db, token, 'task.read', { taskId })
        assert.ok(read.ok && !read.personalFinal && read.history.length === count)
        const versions = read.history.map(({ versionId, body, number }, i) =>
          ({ versionId, number, fileId: read.files[i]!.fileId, bytes: Buffer.byteLength(body), sha256: digest(body) }))
        manifest.push({ owner, taskId, versions })
      }
    }
    return manifest
  } finally { db.close() }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const [, , dir, count = '2'] = process.argv
  if (!dir || !/^[1-9]\d{0,4}$/.test(count)) throw Error('Usage: node tests/b041-fixture.ts <new-dir> [per-owner]')
  console.log(JSON.stringify(seed(dir, Number(count))))
}
