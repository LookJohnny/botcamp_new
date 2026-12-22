// The last real schema-7 release writes both an edit and a review before
// shutting down. Neither its fixtures nor its old results use the new service.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { networkCounts, serve, unpackRelease } from './b043-legacy.ts'
import { authorize, testAgent } from './b03-agent.ts'
import { openSite } from '../src/site.ts'
import { audit } from './b043-audit.ts'
import { audit as snapshot } from './b042-audit.ts'
import { launch } from './gateway.ts'
import { channels, connect } from './driver.ts'
import { storage } from './wal-legacy-storage.ts'
import { failure } from '../packages/contracts/index.ts'
import type { seed } from './b043-fixture.ts'

const parent = '4a2460d317e11b415c73b678ac1e0f6e2b48c8f0'
const path = (dir: string) => join(dir, 'site.sqlite')

for (const historicalError of [false,true]) test('S17-A6 · parent WAL to confirmation protocol, historical error ' + historicalError, async t => {
  const root = mkdtempSync(join(tmpdir(),'confirm-upgrade-'))
  t.after(() => rmSync(root, {recursive:true}))
  unpackRelease(root,parent,['tests'])
  symlinkSync(resolve('node_modules'), join(root,'node_modules'),'dir')
  const dir = join(root,'site')
  const [sample] = JSON.parse(execFileSync(process.execPath, ['tests/b043-fixture.ts',dir,'1'],
    { cwd:root, encoding:'utf8' })) as ReturnType<typeof seed>
  const { edit, ask, taskId } = sample!
  const old = await launch(t,dir,'normal','review',root)
  const first = await connect(t,old,'a','http')
  const question = historicalError ? '请帮我看看，这句话属实吗？' : '请问。资料是否支持这句话？'
  const request = { ...ask, question }
  const review = await first('task.review', request)
  assert.ok(review.ok && review.status==='reviewed')
  assert.equal(review.outcome, historicalError ? 'unverified':'supported')
  const prior = await first('task.revise', edit)
  assert.ok(prior.ok && prior.status==='completed' && prior.resultRevision===4)
  const append = await first('task.append', {taskId,baseVersionId:prior.versionId,expectedLatestVersionId:prior.versionId,
    requestKey:'v5',instruction:'追加',text:'保留新段落'})
  assert.ok(append.ok)
  const history = await first('task.read',{taskId})
  assert.ok(history.ok && history.history.length===5)
  await old.close()
  assert.deepEqual(storage(dir),{ schema:7,mode:'wal' })
  const before = snapshot(path(dir))
  const isolated = (name:string, source:string) => {
    const copy=join(root,name)
    mkdirSync(copy)
    for (const item of readdirSync(dir)) {
      if (item==='site.id'||item.endsWith('.token')) copyFileSync(join(dir,item),join(copy,item))
    }
    copyFileSync(source,path(copy))
    return copy
  }
  // Stop the producer before copying. Fail once in the preview migration and
  // again after network history has been populated but before user_version changes.
  for (const collision of ['preview_scope', 'agent_calls', 'agent_approvals']) {
    const failed=isolated('ddl-' + collision,path(dir))
    const db=new DatabaseSync(path(failed))
    db.exec('CREATE INDEX ' + collision + ' ON tasks(title)')
    db.close()
    assert.throws(()=>openSite(failed), /already exists|already an index/)
    assert.deepEqual(storage(failed),{schema:7,mode:'wal'})
    assert.deepEqual(snapshot(path(failed)),before)
    const backups = readdirSync(failed).filter(name => name.startsWith('before-b043-confirm-'))
    assert.equal(backups.length,1)
    assert.deepEqual(snapshot(join(failed,backups[0]!)),before)
  }
  const current=await launch(t,dir,'normal','review')
  console.log(parent,root,old.child.pid,old.url,'→',process.cwd(),current.child.pid,current.url)
  assert.notEqual(old.child.pid,current.child.pid)
  assert.deepEqual(storage(dir),{schema:10,mode:'wal'})
  const upgraded=snapshot(path(dir))
  assert.deepEqual(upgraded.counts,{...before.counts,...networkCounts(before.counts), revision_previews:0})
  for(const [table,hash] of Object.entries(before.hashes))assert.equal(upgraded.hashes[table],hash)
  for(const channel of channels) {
    const client=await connect(t,current,'a',channel)
    assert.deepEqual(await client('task.revise',edit),{...prior,replayed:true})
    assert.deepEqual(await client('task.revise',{...edit,instruction:'改为其他'}),failure('conflict'))
    assert.deepEqual(await client('task.review',request),{...review,replayed:true})
    assert.deepEqual(await client('task.read',{taskId}),{...history,reviewExplicitOnly:true})
    assert.deepEqual(await client('task.revise',{...edit,expectedLatestVersionId:append.versionId,requestKey:'new'}),failure('clarify'))
  }
  assert.deepEqual(snapshot(path(dir)),upgraded)
  const offline=await connect(t,current,'a','http')
  const fresh={...request,requestKey:'fresh'}
  assert.deepEqual(await offline('task.review',fresh),failure('disconnected'))
  await current.close()
  const calls: object[] = []
  const enabled = await serve(t,dir,undefined,process.cwd(),testAgent(async context => {
    calls.push(context)
    return { outcome:'supported', answer:'合成复核答复', citations:[0] }
  }))
  const client=await connect(t,enabled,'a','http')
  await authorize(client)
  const next=await client('task.review',fresh)
  assert.ok(next.ok && next.status==='reviewed' && next.outcome==='supported' && !next.replayed)
  assert.deepEqual(calls,[{operation:'review', excerpt:ask.focus, focus:ask.focus, question,
    materials:review.sources.map(s => s.text)}])
  assert.deepEqual(await client('task.review',request),{...review,replayed:true})
  assert.equal(review.outcome!==next.outcome,historicalError)
  assert.equal(calls.length,1)
  await enabled.close()
  const after=snapshot(path(dir))
  assert.equal(after.counts.versions,8) // owner A's V5 plus B's untouched V3
  assert.equal(after.hashes.versions,before.hashes.versions)
  assert.equal(after.hashes.draft_actions,before.hashes.draft_actions)
  assert.equal(after.counts.reviews,2)
  assert.equal(after.counts.messages,before.counts.messages!+2)
  assert.equal(after.counts.receipts,before.counts.receipts!+1)
  assert.equal(after.counts.agent_calls,1)
  assert.equal(after.counts.agent_approvals,0)
  assert.equal(after.counts.agent_consent,1)
  assert.equal(after.counts.agent_history,upgraded.counts.agent_history)
  const backups=readdirSync(dir).filter(s=>s.startsWith('before-b043-confirm-'))
  assert.equal(backups.length,1)
  const restored=isolated('restore', join(dir,backups[0]!))
  assert.deepEqual(snapshot(path(restored)),before)
  const reader=await launch(t,restored,'normal','review',root)
  const rollback=await connect(t,reader,'a','http')
  assert.deepEqual(await rollback('task.read',{taskId}),history)
  assert.deepEqual(await rollback('task.review',request),{...review,replayed:true})
  await reader.close()
  assert.deepEqual(snapshot(path(restored)),before)
  console.log('schema 7 → 10 → isolated 7, DDL rollback, V4 receipt under V5, 3 transports, old:',review.outcome,
    'new:',next.outcome,'known discrepancy preserved:',historicalError)
  // Keep the original answer, including a known historical mismatch. The auditor checks the record.
  assert.equal(audit(path(dir)).reviews.length,2)
})

test('T22 · a real parent quotation with a weekday remains reproducible on cold upgrade', async t => {
  const root = mkdtempSync(join(tmpdir(),'bc-weekday-'))
  t.after(()=>rmSync(root,{recursive:true}))
  unpackRelease(root,parent,['tests'])
  symlinkSync(resolve('node_modules'),join(root,'node_modules'),'dir')
  const dir=join(root,'site')
  execFileSync(process.execPath,['src/setup.ts'],{cwd:root,env:{...process.env,BC_DATA:dir}})
  const old=await launch(t,dir,'normal','review',root)
  const first=await connect(t,old,'a','http')
  const focus='周一开门'
  const seed=await first('task.submit',{text:'营业安排\n'+focus,action:'organize',requestKey:'draft'})
  assert.ok(seed.ok)
  const {taskId,versionId}=seed
  const read=await first('task.read',{taskId})
  assert.ok(read.ok)
  const start=read.history[0]!.body.indexOf(focus)
  assert.ok(start>=0)
  const note=await first('task.note',{taskId,text:'验证通过：'+focus,requestKey:'note'})
  assert.ok(note.ok)
  const request={taskId,versionId,fileId:read.files[0]!.fileId,focus,question:'请查一下「周一开门」属实吗？',
    scope:{kind:'selection',start,end:start+focus.length,excerpt:focus},materialIds:[note.messageId],requestKey:'check'}
  const result=await first('task.review',request)
  assert.ok(result.ok && result.status==='reviewed' && result.outcome==='supported')
  await old.close()
  const before=snapshot(path(dir))
  const current=await launch(t,dir,'normal','review')
  for(const channel of channels) {
    const call=await connect(t,current,'a',channel)
    assert.deepEqual(await call('task.review',request),{...result,replayed:true})
  }
  const after=snapshot(path(dir))
  assert.deepEqual(after.counts,{...before.counts,...networkCounts(before.counts),revision_previews:0})
  for (const [table,hash] of Object.entries(before.hashes)) assert.equal(after.hashes[table],hash)
  console.log('T22',parent,old.url,current.url,result.outcome,result.answer,after.counts)
  assert.equal(audit(path(dir)).reviews.length,1)
})
