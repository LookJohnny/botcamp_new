import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { channels, connect, success } from './driver.ts'
import { enable, production } from './network-site.ts'

const digest=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex')

for (const channel of channels) test('pnpm start · validate before preserving first citation order · '+channel,async t=>{
  const site=await production(t)
  const owner=await enable(t,site)
  const call=await connect(t,site,'a',channel)
  const text='周末开门'
  const draft=await owner('task.submit',{action:'save',title:'开门',text,requestKey:'create'})
  success(draft)
  const {taskId,versionId}=draft
  const read=await owner('task.read',{taskId})
  success(read)
  const materials=['周日开门','周六开门']
  const materialIds:string[]=[]
  for (const note of materials) {
    const saved=await owner('task.note',{taskId,text:note,requestKey:'note-'+materialIds.length})
    success(saved)
    materialIds.push(saved.messageId)
  }
  const req={taskId,versionId,fileId:read.files[0]!.fileId,focus:text,question:'周末哪天开门？',
    scope:{kind:'selection',excerpt:text,start:0,end:text.length}}
  const state=()=>['reviews','messages','versions','receipts'].map(table=>site.db.prepare('SELECT count(*) n FROM '+table).get()!.n)
  const initial=state()
  for (const [index,citations] of [[1,0,1,2],[1,1,0.5],[1,1,'0'],[0,-1,0],Array(9).fill(0),[],[0]].entries()) {
    const request={...req,requestKey:'bad-'+index,materialIds:index===6?[]:materialIds}
    site.respond({outcome:'supported',answer:'不能丢弃越界项。',citations})
    assert.deepEqual(await call('task.review',request),failure('clarify'))
    assert.deepEqual(state(),initial)
  }
  const replays=[]
  for (const [index,{raw,citations,count}] of [
    {raw:[1,0,1],citations:[1,0],count:2},{raw:[0,0,0],citations:[0],count:1},{raw:[],citations:[],count:0},
  ].entries()) {
    const request={...req,requestKey:'good-'+index,materialIds:materialIds.slice(0,count)}
    const answer=['周六、周日均开门。','周日开门。','没有指定资料。'][index]!
    const outcome=count?'supported':'unverified'
    const output={outcome,answer,citations:raw}
    site.respond(output)
    const saved=await call('task.review',request)
    console.log(channel,'raw',site.reviewOutputs().at(-1),'API',saved.ok&&saved.status==='reviewed'?saved.citations:saved)
    assert.deepEqual(site.reviewOutputs().at(-1),output)
    assert(saved.ok&&saved.status==='reviewed'&&!saved.replayed)
    assert.deepEqual(saved.citations,citations)
    assert.deepEqual(saved.sources.map(s=>s.text),materials.slice(0,count))
    assert.equal(saved.answer,answer)
    assert.equal(saved.outcome,outcome)
    const row=site.db.prepare("SELECT citations,output_digest FROM agent_calls WHERE receipt=? AND state='completed'").get(saved.receiptId)!
    assert.equal(row.citations,JSON.stringify(citations))
    assert.equal(row.output_digest,digest({outcome,answer,citations}))
    const {replayed,...receipt}=saved
    assert.deepEqual(await owner('review.read',{taskId,reviewId:saved.reviewId}),receipt)
    assert.deepEqual(await owner('task.review',request),{...saved,replayed:true})
    replays.push({request,receipt})
  }
  await site.restart(false)
  const cold=await connect(t,site,'a',channels[(channels.indexOf(channel)+1)%3]!)
  for (const {request,receipt} of replays) {
    assert.deepEqual(await cold('task.review',request),{...receipt,replayed:true})
    assert.deepEqual(await cold('review.read',{taskId,reviewId:receipt.reviewId}),receipt)
  }
  assert.deepEqual(state().map((v,i)=>Number(v)-Number(initial[i])),[3,6,0,3])
  assert.equal(site.calls().length,10)
  // A persistent record may not be normalized on read or reordered under an old digest.
  const {request,receipt}=replays[0]!
  const db=new DatabaseSync(join(site.dir,'site.sqlite'),{timeout:5000})
  try {
    for (const citations of [[1,0,1],[0,1],[2,0]]) {
      const output=citations.length===3?digest({outcome:receipt.outcome,answer:receipt.answer,citations}):
        digest({outcome:receipt.outcome,answer:receipt.answer,citations:[1,0]})
      db.prepare('UPDATE agent_calls SET citations=?,output_digest=? WHERE receipt=?')
        .run(JSON.stringify(citations),output,receipt.receiptId)
      assert.deepEqual(await cold('review.read',{taskId,reviewId:receipt.reviewId}),failure('unavailable'))
      assert.deepEqual(await cold('task.review',request),failure('unavailable'))
    }
    assert.equal(site.calls().length,10)
  } finally { db.close() }
})
