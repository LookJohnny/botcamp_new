// Small repeatability check for the load fixture and independent JSONL ledger.
// The acceptance load is a separate QA run on the frozen commit.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { launch } from './chrome-service.ts'
import { connect, success } from './driver.ts'
import { failure, type ResponseFor } from '../packages/contracts/index.ts'
import { seed } from './b042-fixture.ts'
import { audit, delta } from './b042-audit.ts'

test('S16 · fixed synthetic inputs, repeated V3 branches, byte and receipt reconciliation', async t => {
  const root = mkdtempSync(join(tmpdir(), 'b042-smoke-'))
  const dir = join(root,'site')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const tasks = seed(dir, 4)
  const file = join(dir, 'site.sqlite')
  const snapshot = () => audit(file)
  const before = snapshot()
  const baseline = join(root,'before.json'), ledger = join(root,'success.jsonl')
  writeFileSync(baseline, JSON.stringify(before))
  const server = await launch(dir)
  const rows: object[] = []
  const clients = await Promise.all((['a','b'] as const).map(owner => connect(t, server, owner, 'http')))
  const writer = await connect(t, server, 'writer', 'http')
  const reader = await connect(t, server, 'reader', 'http')
  try {
    await Promise.all(tasks.map(async ({ taskId, edit, versions, grants, owner, prefix, suffix }, index) => {
      const client = clients[owner === 'a' ? 0 : 1]!
      const file = (n: number) => ({ versionId: versions[n-1]!.versionId, fileId: versions[n-1]!.fileId })
      const delegated = { taskId, right: grants[2], baseGrantId: grants[0]!.grantId }
      const baseline = await writer('task.compare', delegated)
      assert.ok(baseline.ok && baseline.status === 'compared' && baseline.left.number === 2)
      assert.deepEqual(await reader('task.compare', delegated), failure('forbidden'))
      let head = edit.expectedLatestVersionId
      for (let round = 1; round <= 8; round++) {
        const ending = '第' + round + '场，一起开拍！'
        const expected = prefix + ending + suffix
        const body = { ...edit, expectedLatestVersionId: head, requestKey: 'repeat-' + index + '-' + round,
          instruction: '把结尾改为『' + ending + '』' }
        const receipt: ResponseFor<'task.continue'> = await client('task.continue', body)
        assert.ok(receipt.ok && receipt.status === 'completed' && receipt.resultRevision === 5 + round)
        assert.equal(receipt.expectedLatestVersionId, head)
        assert.equal(receipt.baseVersionId, edit.baseVersionId)
        rows.push({ ...receipt, actor: owner, bodyHash: createHash('sha256').update(expected).digest('hex') })
        head = receipt.versionId
        const read: ResponseFor<'task.read'> = await client('task.read', { taskId })
        success(read)
        assert.equal(read.personalFinal?.number, 3)
        assert.equal(read.history.at(-1)!.body, expected)
        const right = { versionId: head, fileId: read.files.at(-1)!.fileId }
        for (const [pair, a, b] of [[{ taskId, right }, versions[2]!.body, expected],
          [{ taskId, left: file(2), right: file(5) }, versions[1]!.body, versions[4]!.body]] as const) {
          const result: ResponseFor<'task.compare'> = await client('task.compare', pair)
          assert.ok(result.ok && result.status === 'compared')
          assert.equal(result.changes.map(c => c.before).join(''), a)
          assert.equal(result.changes.map(c => c.after).join(''), b)
        }
        assert.deepEqual(await client('task.continue', body), receipt)
        assert.deepEqual(await client('task.continue', { ...body, instruction: '把结尾改为『异文』' }), failure('conflict'))
      }
    }))
  } finally { await server.stop() }
  writeFileSync(ledger, rows.map(row => JSON.stringify(row)).join('\n'))
  const output = execFileSync(process.execPath, ['tests/b042-audit.ts', file, baseline, ledger], { encoding: 'utf8' })
  const after = delta(before, snapshot(), 64)
  assert.deepEqual(JSON.parse(output), JSON.parse(JSON.stringify(after)))
  console.log('8 tasks × 8 edits, 128 owner pairs, 8 delegated comparisons, 8 denied, 64 replays, 64 conflicts')
  console.log('before', JSON.stringify(before.counts), 'after', JSON.stringify(after.counts))
})
