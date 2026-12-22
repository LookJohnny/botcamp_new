import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type { TestContext } from 'node:test'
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
        const first = execute(db, token, 'task.submit', { text: source, requestKey: 'seed-' + n, action: 'save', title: '宣传片口播' })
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

// Only the isolated tests use this fixed, network-free protocol substitute.
// Its response is chosen independently of the requested text.
export const agentId = '4'.repeat(64)
export const shortBody = '相约片场，一起开拍。'
export const continuedBody = '🎬 第三版开场 a-0\n再来一次。\n\n再来一次。\n\n周五，一起开拍！\n\n'
type Client = Awaited<ReturnType<typeof import('./driver.ts').connect>>

export async function consent(client: Client) {
  const enabled = await client('agent.configure', { enabled: true, agentId })
  assert.ok(enabled.ok && enabled.enabled && enabled.agentId === agentId)
}

export async function draftSite(t: TestContext, body: string, actor: 'a' | 'b' = 'a') {
  const { fixture } = await import('./fixture.ts')
  const { connect } = await import('./driver.ts')
  const received: object[] = []
  const site = await fixture(t, { agent: { id: agentId, async run(context) {
    received.push(context)
    return { body }
  } } })
  await consent(await connect(t, site, actor, 'http'))
  return { ...site, received }
}

export async function preview<T extends object>(client: Client, operation: 'task.shorten' | 'task.continue',
  request: T, expected: string) {
  const result = await client(operation, { ...request, phase: 'preview' })
  assert.ok(result.ok && result.status === 'preview')
  if ('grantId' in request) {
    assert.ok(result.expiresAt > Date.now())
    assert.deepEqual(result, { ok: true, version: 1, status: 'preview', previewId: result.previewId, expiresAt: result.expiresAt })
  } else assert.equal(result.body, expected)
  return { ...request, phase: 'confirm' as const, previewId: result.previewId }
}

// Pre-authorizing the operation leaves its exact proposal for the owner to approve.
export async function approveCandidate(owner: Client, writer: Client, operation: 'task.continue' | 'task.shorten',
  request: { taskId: string, grantId: string, previewId: string, instruction: string } &
    ({ versionId: string } | { baseVersionId: string, expectedLatestVersionId: string }), proposedBody: string) {
  const { taskId, grantId, previewId, instruction } = request
  const baseVersionId = 'versionId' in request ? request.versionId : request.baseVersionId
  const expectedLatestVersionId = 'versionId' in request ? request.versionId : request.expectedLatestVersionId
  const prior = await owner('task.read', { taskId })
  assert.ok(prior.ok && prior.history.at(-1)!.versionId === expectedLatestVersionId)
  const body = prior.history.find(item => item.versionId === baseVersionId)!.body
  const pending = { ok: true, version: 1, status: 'pending', grantId }
  assert.deepEqual(await writer(operation, request), pending)
  const target = { taskId, grantId, previewId }
  assert.deepEqual(await writer('grant.preview', target), { version: 1, ok: false, error: 'forbidden' })
  const seen = await owner('grant.preview', target)
  assert.ok(seen.ok && seen.status === 'preview')
  const { candidateDigest, expiresAt } = seen
  assert.ok(expiresAt > Date.now() && candidateDigest.length === 64)
  assert.deepEqual(seen, { ok: true, version: 1, status: 'preview', previewId, grantId, expiresAt, candidateDigest,
    operation: operation === 'task.continue' ? 'continue' : 'shorten', actor: 'writer', baseVersionId,
    expectedLatestVersionId, instruction, body, proposedBody })
  const listing = { ok: true, version: 1, status: 'pending' }
  assert.deepEqual(await owner('grant.preview', { taskId }), { ...listing,
    previews: [{ grantId, previewId, operation: seen.operation, expiresAt }] })
  const decision = { grantId, previewId, candidateDigest, approve: true }
  assert.deepEqual(await writer('grant.decide', decision), { version: 1, ok: false, error: 'forbidden' })
  const altered = (candidateDigest[0] === '0' ? '1' : '0') + candidateDigest.slice(1)
  assert.deepEqual(await owner('grant.decide', { ...decision, candidateDigest: altered }),
    { version: 1, ok: false, error: 'conflict' })
  assert.deepEqual(await writer(operation, request), pending)
  assert.deepEqual(await owner('task.read', { taskId }), prior)
  assert.deepEqual(await owner('grant.decide', decision), { ok: true, version: 1, grantId })
  assert.deepEqual(await owner('grant.preview', { taskId }), { ...listing, previews: [] })
  assert.deepEqual(await owner('task.read', { taskId }), prior)
}

// Each damaged ledger is a private copy of a successful delivery. Keep the
// real service database intact and require the observer to fail independently.
export async function checkDraftAudit(t: TestContext, site: { dir: string, db: DatabaseSync },
  observe: (file: string) => unknown, receiptId: string, delegated = false) {
  const valid = observe(join(site.dir, 'site.sqlite'))
  const reject = (label: string, corrupt: (db: DatabaseSync) => void) => t.test(label, () => {
    const file = join(site.dir, randomUUID() + '.sqlite')
    site.db.prepare('VACUUM INTO ?').run(file)
    assert.deepEqual(observe(file), valid)
    const copy = new DatabaseSync(file)
    try {
      corrupt(copy)
      assert.equal(copy.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
      assert.deepEqual(copy.prepare('PRAGMA foreign_key_check').all(), [])
    } finally { copy.close() }
    assert.throws(() => observe(file), assert.AssertionError)
  })
  for (const column of ['output_digest', 'context_digest', 'authority_digest', 'agent_id']) {
    await reject('reject altered ' + column, db => {
      assert.equal(db.prepare('UPDATE agent_calls SET ' + column + '=? WHERE receipt=?')
        .run('e'.repeat(64), receiptId).changes, 1)
    })
  }
  await reject('reject substituted saved body', db => {
    assert.equal(db.prepare('UPDATE versions SET body=? WHERE id=(SELECT version FROM receipts WHERE id=?)')
      .run('另稿', receiptId).changes, 1)
  })
  await reject('reject extra bytes after a null character', db => {
    assert.equal(db.prepare("UPDATE versions SET body=body||char(0)||'x' WHERE id=(SELECT version FROM receipts WHERE id=?)")
      .run(receiptId).changes, 1)
  })
  await reject('reject an additional numbered version for one delivery', db => {
    const id = randomUUID()
    const source = db.prepare('SELECT version FROM receipts WHERE id=?').get(receiptId)!.version!
    assert.equal(db.prepare('INSERT INTO versions SELECT ?,task,number+1,message,id,body FROM versions WHERE id=?')
      .run(id, source).changes, 1)
    assert.equal(db.prepare('INSERT INTO files SELECT ?,?,filename,?,note FROM files WHERE version=?')
      .run(id, randomUUID(), randomUUID(), source).changes, 1)
    assert.equal(db.prepare('INSERT INTO progress(owner,task,updated,version) SELECT owner,task,updated,? FROM progress WHERE version=?')
      .run(id, source).changes, 1)
  })
  if (!delegated) {
    await reject('reject altered whole draft scope', db => {
      assert.equal(db.prepare("UPDATE agent_calls SET session_digest=substr(session_digest,1,65)||? WHERE receipt=?")
        .run('f'.repeat(64), receiptId).changes, 1)
    })
    for (const table of ['agent_history', 'agent_approvals']) {
      await reject('reject missing ' + table + ' in schema 9', db => db.exec('DROP TABLE ' + table))
    }
  } else {
    await reject('reject mismatched grant scope', db => {
      assert.equal(db.prepare('UPDATE grants SET source_digest=? WHERE id=(SELECT grant_id FROM receipts WHERE id=?)')
        .run('v1:' + '0'.repeat(64), receiptId).changes, 1)
    })
    for (const [column, value] of [['candidate_digest', '0'.repeat(64)], ['decision', 'denied']] as const) {
      await reject('reject altered candidate ' + column, db => {
        assert.equal(db.prepare('UPDATE agent_approvals SET ' + column + '=? WHERE preview_id=(SELECT preview_id FROM agent_calls WHERE receipt=?)')
          .run(value, receiptId).changes, 1)
      })
    }
  }
  assert.deepEqual(observe(join(site.dir, 'site.sqlite')), valid)
}
