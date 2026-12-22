import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { failure } from '../packages/contracts/index.ts'
import { connect, success } from './driver.ts'
import { production,enable } from './network-site.ts'

test('pnpm start · a restricted client can use the business tools without starting another model',async t=>{
  const site=await production(t)
  const a=await connect(t,site,'a','http')
  const cli=await connect(t,site,'writer','cli')
  const mcp=await connect(t,site,'writer','mcp')
  const text='🍎 原文，在这里。'
  const saved=await a('task.submit',{action:'save',title:'工具测试',text,requestKey:'base'})
  success(saved)
  const {taskId,versionId}=saved
  const permit={taskId,helper:'writer',expiresAt:Date.now()+60000}
  assert.deepEqual(await cli('task.read',{taskId}),failure('forbidden'))
  const access=await a('grant.issue',{...permit,permission:'read'})
  success(access)
  const doc=await mcp('task.read',{taskId})
  success(doc)
  assert.equal(doc.history[0].body,text)
  const {filename,fileId}=doc.files[0]!
  const start=text.indexOf('原文')
  const request={taskId,baseVersionId:versionId,expectedLatestVersionId:versionId,fileId,filename,start,end:start+2,
    excerpt:'原文',literal:true,instruction:'  仍是原话。\n ',requestKey:'precise'}
  const mode='replace'
  const preview=await a('task.revise',{...request,mode,phase:'preview'})
  assert(preview.ok && preview.status==='preview')
  assert.equal(preview.replacement,request.instruction)
  const ownerConfirm={...request,mode,phase:'confirm',previewId:preview.previewId}
  assert.deepEqual(await cli('task.revise',ownerConfirm),failure('forbidden'))
  const delegated={...request,requestKey:'delegated'}
  const grant=await a('grant.issue',{...permit,...delegated,permission:'revise'})
  success(grant)
  const input={...delegated,mode,grantId:grant.grantId}
  assert.deepEqual(await cli('task.revise',{...input,phase:'preview',instruction:'另一个正文'}),failure('forbidden'))
  const offered=await cli('task.revise',{...input,phase:'preview'})
  assert(offered.ok && offered.status==='preview' && !('replacement' in offered))
  assert.deepEqual(await mcp('task.revise',{...input,phase:'confirm',previewId:preview.previewId}),failure('clarify'))
  assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()!.n,1)
  const confirm={...input,phase:'confirm',previewId:offered.previewId}
  const first=await mcp('task.revise',confirm)
  assert(first.ok && first.status==='completed' && !first.replayed)
  const updated=await a('task.read',{taskId})
  success(updated)
  assert.equal(updated.history[1]!.body,text.replace('原文',request.instruction))
  await site.restart(false)
  const cold=await connect(t,site,'writer','cli')
  assert.deepEqual(await cold('task.revise',confirm),{...first,replayed:true})
  const owner=await connect(t,site,'a','mcp')
  assert.deepEqual(await owner('task.revise',ownerConfirm),failure('stale'))
  assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()!.n,2)
  assert.equal(site.db.prepare('SELECT count(*) n FROM agent_calls').get()!.n,0)
  assert.deepEqual(site.calls(),[])
})

test('pnpm start · HTTP / CLI / MCP peer waits, 15 second review timeout and revocation while waiting',{timeout:45000},async t=>{
  const site=await production(t)
  const a=await enable(t,site)
  const cli=await connect(t,site,'a','cli')
  const mcp=await connect(t,site,'a','mcp')
  const text='自助服务'
  const saved=await a('task.submit',{action:'save',title:'营业时间',text,requestKey:'initial'})
  success(saved)
  const {taskId,versionId}=saved
  const read=await a('task.read',{taskId})
  success(read)
  const source=await a('task.note',{taskId,requestKey:'src',text:'自助服务可用'})
  success(source)
  const fileId=read.files[0]!.fileId
  const req={taskId,versionId,fileId,requestKey:'same',focus:text,question:'这项服务实际可用吗？',
    scope:{kind:'selection',excerpt:text,start:0,end:text.length},materialIds:[source.messageId]}
  const answer={outcome:'supported',answer:'指定记录说明自助服务可用。',citations:[0]}
  site.respond(answer,320)
  const began=performance.now()
  const peers=await Promise.all([a,cli,mcp].map(async(call,i)=>{
    const r=await call('task.review',req)
    console.log('peer',i,Math.round(performance.now()-began),r.ok?r.status:r.error)
    return r
  }))
  assert.equal(new Set(peers.map(r=>r.ok&&r.status==='reviewed'?r.receiptId:null)).size,1)
  assert.equal(peers.filter(r=>r.ok&&r.status==='reviewed'&&!r.replayed).length,1)
  assert.equal(site.calls().length,1)
  const slow={...req,requestKey:'slow-review'}
  site.respond(answer,18300)
  const start=performance.now()
  const lost=cli('task.review',slow)
  await site.waitCount(2)
  const row=()=>site.db.prepare('SELECT call_id,state,receipt FROM agent_calls WHERE request_key=?').get(slow.requestKey)!
  const {call_id}=row()
  assert.equal(row().state,'processing')
  const mark=performance.now()
  success(await a('task.note',{taskId,requestKey:'concurrent',text:'另一笔已保存'}))
  const elapsed=Math.round(performance.now()-mark)
  assert(elapsed<3000)
  assert.deepEqual(await lost,failure('unavailable'))
  const waited=Math.round(performance.now()-start)
  assert(waited>=14900)
  assert.deepEqual(await mcp('task.review',slow),failure('unknown'))
  for(let i=0;i<80&&row().state==='processing';i++) await delay(100)
  const savedReview=await a('task.review',slow)
  assert(savedReview.ok&&savedReview.status==='reviewed'&&savedReview.replayed)
  assert.equal(row().call_id,call_id)
  assert.equal(row().receipt,savedReview.receiptId)
  assert.equal(site.calls().length,2)
  const owner={taskId,helper:'writer',expiresAt:Date.now()+60000}
  const other={...req,requestKey:'revoke'}
  const grant=async (data:object)=>{
    const result=await a('grant.issue',{...owner,...data})
    success(result)
    return result.grantId
  }
  const delegated={...other,grantId:await grant({permission:'review',...other}),
    draftGrantId:await grant({permission:'review_draft',versionId,fileId}),
    sourceGrantIds:[await grant({permission:'review_source',messageId:source.messageId})]}
  const writer=await connect(t,site,'writer','mcp')
  const through=await connect(t,site,'writer','http')
  site.respond(answer,750)
  const first=writer('task.review',delegated)
  await site.waitCount(3)
  const again=through('task.review',delegated)
  await delay(60)
  success(await a('grant.revoke',{grantId:delegated.sourceGrantIds[0]}))
  for(const r of await Promise.all([first,again])) assert.deepEqual(r,failure('forbidden'))
  assert.equal(site.db.prepare('SELECT count(*) n FROM reviews').get()!.n,2)
  assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()!.n,1)
  assert.equal(site.db.prepare("SELECT count(*) n FROM receipts WHERE operation='review'").get()!.n,2)
  assert.equal(site.calls().length,3)
  await site.restart(false)
  const cold=await connect(t,site,'a','mcp')
  assert.deepEqual(await cold('task.review',slow),savedReview)
  console.log('original client timeout ms',waited,'concurrent write ms',elapsed,'process calls',site.calls().length,
    'review receipts',2,'late revoked deliveries',0)
})
