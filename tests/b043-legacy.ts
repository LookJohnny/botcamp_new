import assert from 'node:assert/strict'
import { once } from 'node:events'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import type { Actor, RequestFor, ResponseFor } from '../packages/contracts/index.ts'
import type { connect } from './driver.ts'
import type { NativeAgent } from '../src/native.ts'
import type { TestContext } from 'node:test'
// Only historical Git producers receive the old generation interface.
type Adapter = {
  generate:(id:string, input:{excerpt:string,instruction:string})=>Promise<string>
  lookup?:(id:string)=>Promise<string|undefined>
}

export const producer = {
  4: '91782fd5100d304ae3298bb58826586e2c8a1767',
  5: '99253dd46f845ede318ad71ec2e33a19adbd8ec7',
  6: '6229ca853283db442dacc4eb7e17c3c6f0cc041c',
  7: '4a2460d317e11b415c73b678ac1e0f6e2b48c8f0',
  8: 'd7b1c1d8e6fa573ba08a1fa92315508338cd810d',
}

// An exported candidate may be nested under the Git checkout. Archive
// pathspecs are relative to the caller, so start at the actual repository root.
export function unpackRelease(target:string,revision:string,extras:string[]=[]) {
  const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trimEnd()
  const input=execFileSync('git',['-C',root,'archive',revision,'package.json','src','packages',...extras])
  execFileSync('tar',['-xf','-','-C',target],{input})
}

export function extractRelease(root:string,schema:keyof typeof producer) {
  const target = join(root,String(schema))
  mkdirSync(target)
  unpackRelease(target,producer[schema])
  symlinkSync(resolve('node_modules'),join(target,'node_modules'),'dir')
  return target
}

export async function serve(t: TestContext, dir: string, model?: Adapter, root = process.cwd(), agent?: NativeAgent) {
  const storage: typeof import('../src/site.ts') = await import(join(root,'src/site.ts'))
  const api: typeof import('../src/server.ts') = await import(join(root,'src/server.ts'))
  const site = storage.openSite(dir)
  const server = api.start(site, 0, { model, agent })
  const close = async () => {
    if (!server.listening) return
    server.closeAllConnections()
    await new Promise<void>(done => server.close(() => done()))
    site.db.close()
  }
  t.after(close)
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  return { dir, url:'http://127.0.0.1:' + address.port, db: site.db, close }
}

// Newly added metadata must witness only the receipts and jobs present at migration.
export function networkCounts(before: Record<string, number>) {
  return {
    local_device: 1, device_leases: 0, device_events: 0,
    agent_history: before.receipts! + before.revision_jobs!,
    agent_calls: 0, agent_consent: 0, agent_grants: 0, agent_approvals: 0,
  }
}

const sha = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex')
type Owner = Awaited<ReturnType<typeof connect>>
type Delivered = Extract<ResponseFor<'task.revise'>, { ok: true, status: 'completed' }>

// Plan at the historical client before sending. Only the owner reads either
// document. No pending audit database or post-upgrade facts enter this record.
export async function planLegacyDelivery(site: { url: string }, owner: Owner, actor: Actor, request: RequestFor<'task.revise'>) {
  const health = await fetch(site.url + '/api/v1/health')
  assert.equal(health.status, 200)
  const identity = await health.json()
  assert.ok(identity.ok && typeof identity.site === 'string' && identity.site)
  const { taskId, baseVersionId, expectedLatestVersionId, fileId, filename,
    start, end, excerpt, instruction, requestKey, grantId } = request
  const before = await owner('task.read', { taskId })
  assert.ok(before.ok)
  const source = before.history.find(v => v.versionId === baseVersionId)
  const baseFile = before.files.find(f => f.versionId === baseVersionId)
  assert.ok(source && baseFile)
  assert.equal(source.body.slice(start, end), excerpt)
  assert.equal(before.history.at(-1)!.versionId, expectedLatestVersionId)
  assert.equal(baseFile.fileId, fileId)
  assert.equal(baseFile.filename, filename)
  const input = { siteId: String(identity.site), actor, taskId, baseVersionId, expectedLatestVersionId, fileId,
    start, end, keyHash: sha(requestKey), sourceBodyHash: sha(source.body),
    inputHash: sha(JSON.stringify([taskId, baseVersionId, expectedLatestVersionId,
      fileId, filename, start, end, excerpt, instruction])),
    ...(grantId === undefined ? {} : { grantIdHash: sha(grantId) }) }
  return async (receipt: Delivered) => {
    assert.equal(receipt.replayed, false)
    assert.equal(receipt.requestKey, requestKey)
    assert.equal(receipt.taskId, taskId)
    assert.equal(receipt.baseVersionId, baseVersionId)
    assert.equal(receipt.expectedLatestVersionId, expectedLatestVersionId)
    assert.equal(receipt.sourceRevision, source.number)
    const { receiptId, versionId, messageId, replyId, resultRevision: number } = receipt
    const after = await owner('task.read', { taskId })
    assert.ok(after.ok)
    const delivered = after.history.find(v => v.versionId === versionId)
    const file = after.files.find(f => f.versionId === versionId)
    assert.ok(delivered && 'selection' in delivered && delivered.selection && file)
    const { engine } = delivered.selection
    assert.deepEqual(delivered.selection, { start, end, excerpt, expectedLatestVersionId, replyId, engine })
    assert.equal(delivered.author, actor)
    assert.equal(delivered.receiptId, receiptId)
    assert.equal(delivered.instruction, instruction)
    assert.equal(delivered.baseVersionId, baseVersionId)
    assert.equal(delivered.sourceId, messageId)
    assert.equal(delivered.number, number)
    assert.ok(delivered.body.startsWith(source.body.slice(0, start)) && delivered.body.endsWith(source.body.slice(end)))
    assert.equal(file.filename, baseFile.filename)
    assert.equal(file.note, baseFile.note)
    const row = Object.freeze({ ...input, receiptId, versionId, messageId, replyId, number, engine,
      bodyHash: sha(delivered.body), filenameHash: sha(file.filename), noteHash: sha(file.note) })
    assert.equal(Object.keys(row).length, grantId === undefined ? 20 : 21)
    return { row, source: source.body, body: delivered.body }
  }
}

export type LegacyDelivery = Awaited<ReturnType<Awaited<ReturnType<typeof planLegacyDelivery>>>>
export function sealLegacyDeliveries(path: string, ...deliveries: LegacyDelivery[]) {
  writeFileSync(path, deliveries.map(d => JSON.stringify(d.row) + '\n').join(''), { flag: 'wx', mode: 0o400 })
  return path
}
