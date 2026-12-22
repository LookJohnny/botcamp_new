import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import type { RequestFor, ResponseFor } from '../packages/contracts/index.ts'
import { digest, initSite, openSite } from '../src/site.ts'
import { start } from '../src/server.ts'
import { authorize, testAgent } from './b03-agent.ts'
import { channels, connect, success } from './driver.ts'

// The same task can receive different structured assessments. These
// hand-selected replies exercise transport and storage, never local inference.
const target = '支持离线使用'
const samples = [
  ['bound',target,'请核实这句话',['验证通过'],'supported','这份测试记录支持原句。'],
  ['other',target,'海外也能用吗？',['功能说明'],'unverified','说明没有列出适用地区。'],
  ['LOOK6',target,'请核实这句话',['验证未通过'],'contradicted','实际测试结果与原句相反。'],
  ['split',target,'请复核。',['甲页：通过；乙页：未通过'],'conflict','同一份材料给出了不同结论。'],
  ['excerpt','撤销保存并退出','这是文案示例。请看看格式。',[],'unverified','只能检查格式，未指定资料。'],
  ['compare','？','只是字面标点。',[],'unverified','没有可核对的事实。'],
  ['clarify','拒绝外发','请问后再操作。',[],'clarify',''],
] as const

async function serve(dir: string, next?:()=>unknown) {
  const site = openSite(dir)
  const server = start(site,0,{agent:next ? testAgent(async()=>next()) : undefined})
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  return { dir, url: 'http://127.0.0.1:' + address.port, async close() {
    server.closeAllConnections()
    await new Promise<void>(done => server.close(() => done()))
    site.db.close()
  } }
}

function ledger(file: string) {
  const db = new DatabaseSync(file, {readOnly:true})
  try {
    return ['reviews','messages','receipts','versions','files','revisions','progress','revision_jobs']
      .map(table => Number(db.prepare('SELECT count(*) n FROM ' + table).get()!.n))
  } finally { db.close() }
}

for (const channel of channels) test('S17 ' + channel + ' subjects, scope, reasons and cold receipts', async t => {
  const root = mkdtempSync(join(tmpdir(), 'bc-subject-'))
  const dir = join(root, 'site')
  const file = join(dir, 'site.sqlite')
  t.after(() => rmSync(root, {recursive:true}))
  initSite(dir)
  let response:unknown, calls=0
  let site = await serve(dir,()=>{calls++;return response})
  t.after(() => site.close())
  const http = await connect(t, site, 'a', 'http')
  await authorize(http)
  const call = await connect(t, site, 'a', channel)
  const failures: string[] = []
  const reread: ((client: typeof call) => Promise<void>)[] = []
  const acceptedRows: { id:string, kind:string, receiptId:string, reviewId:string, versionId:string, answerHash:string }[] = []
  for (const [id,focus,question,labels,expected,reason] of samples) {
    response = expected==='clarify' ? {clarify:true} :
      {outcome:expected,answer:reason,citations:labels.length?[0]:[]}
    const draft = await http('task.submit', { action:'save', title:'合成检查', text:'合成句\n🎞 ' + focus + ' 和 ' + focus, requestKey: randomUUID() })
    success(draft)
    const { taskId, versionId } = draft
    const read = await http('task.read',{ taskId })
    success(read)
    const fileId = read.files[0]!.fileId
    const body = read.history[0]!.body
    const start = body.lastIndexOf(focus)
    assert.ok(start > body.indexOf(focus) && body.indexOf(focus) >= 0)
    const sources = []
    for (const label of labels) {
      const text = label.includes('：') ? label : label + '：' + focus
      const note = await http('task.note',{ taskId, text, requestKey:randomUUID() })
      success(note)
      sources.push({messageId:note.messageId, text})
    }
    for (const scope of [{ kind:'selection', start, end:start+focus.length, excerpt:focus },
      { kind:'whole', bodyDigest:digest(body) }] as const) {
      const request: RequestFor<'task.review'> = { taskId, versionId, fileId, scope, focus, question, materialIds:sources.map(n=>n.messageId), requestKey:randomUUID() }
      const before = ledger(file)
      if (id === 'LOOK6' && scope.kind === 'selection') {
        const invalid = await call('task.review', { ...request, scope: { ...scope, start:start-1 } })
        assert.ok(!invalid.ok && invalid.error === 'reselect')
        assert.deepEqual(ledger(file),before)
        console.log(channel,'invalid LOOK6 range reselect, no writes')
      }
      const count = calls
      const result: ResponseFor<'task.review'> = await call('task.review', request)
      assert.equal(calls,count+1)
      const accepted = result.ok && result.status === 'reviewed'
      const observed = accepted ? result.outcome : result.ok ? result.status : result.error
      const answer = accepted ? result.answer : ''
      if (observed !== expected || answer!==reason) failures.push(id + '/' + scope.kind + '/' + observed + '/' + answer)
      if (accepted) {
        assert.deepEqual(result.sources, sources)
        assert.equal(result.replayed, false)
        const { replayed, ...record } = result
        acceptedRows.push({ id,kind:scope.kind,receiptId:record.receiptId,reviewId:record.reviewId,
          versionId:record.versionId,answerHash:digest(record.answer) })
        assert.deepEqual(await http('task.review', request), { ...record, replayed:true })
        reread.push(async client => {
          assert.deepEqual(await client('review.read', { taskId,reviewId:record.reviewId }), record)
          assert.deepEqual(await client('task.review', request), { ...record,replayed:true })
        })
      }
      const delta = ledger(file).map((n,i) => n-before[i]!)
      assert.deepEqual(delta, accepted ? [1,2,1,0,0,0,0,0] : [0,0,0,0,0,0,0,0])
      if (process.env.BC_TRACE === '1') console.log(JSON.stringify({ id, channel, url:site.url, request, sources, observed, answer, delta }))
    }
  }
  const saved = ledger(file)
  await site.close()
  site = await serve(dir)
  const cold = await connect(t, site, 'a', channel === 'http' ? 'mcp' : 'http')
  for (const read of reread) await read(cold)
  assert.deepEqual(ledger(file), saved)
  const audit = spawnSync(process.execPath, ['tests/b043-audit.ts', file], {encoding:'utf8', maxBuffer:8*1024*1024})
  console.log(channel, site.url, 'attempted', 2*samples.length, 'replay+cold', reread.length, saved,
    'audit exit', audit.status, audit.stderr, 'synthetic response mismatches', failures.length)
  assert.deepEqual(failures, [])
  assert.equal(audit.status, 0)
  const snapshot = JSON.parse(audit.stdout)
  assert.equal(snapshot.reviews.length,acceptedRows.length)
  for (const expectedRecord of acceptedRows) {
    const { id, ...fields } = expectedRecord
    const row = snapshot.reviews.find((v: {receiptId:string}) => v.receiptId === fields.receiptId)
    for (const [name,value] of Object.entries(fields)) assert.equal(row[name],value)
    if (process.env.BC_TRACE === '1') console.log(JSON.stringify({id,channel,cold:site.url,hotReplay:true,coldReplay:true,audit:row}))
  }
})
