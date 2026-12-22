import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { seed } from './b043-fixture.ts'
import { channels, connect, success } from './driver.ts'
import { enable, production } from './network-site.ts'

async function setup(t:TestContext) {
  let data!:ReturnType<typeof seed>[number]
  const site=await production(t,dir=>{data=seed(dir,1)[0]!})
  const a=await enable(t,site)
  const {literal,...input}=data.edit
  const req={...input,mode:'rewrite',phase:'preview'} as const
  const counts=()=>['versions','messages','receipts','reviews','revisions','files','progress'].map(name=>
    Number(site.db.prepare('SELECT count(*) n FROM '+name).get()!.n))
  const before=counts()
  const off=async()=>success(await a('agent.configure',{enabled:false}))
  const slot=()=>site.db.prepare('SELECT id,expires,value_digest FROM revision_previews WHERE request_key=?').get(input.requestKey)!
  return {site,a,req,off,slot,data,delta:()=>counts().map((n,i)=>n-before[i]!)}
}

test('renewal retires unresolved questions and reviews, never a delivered receipt',async t=>{
  const {site,a,req,off,data,delta}=await setup(t)
  const {mode,...edit}=req
  const question={...edit,phase:'ask'}
  const pending=[['task.revise',question],['task.review',data.ask],['task.review',data.whole]] as const
  site.respond({},0,true)
  for (const [name,input] of pending) {
    assert.deepEqual(await a(name,input),failure('unknown'))
    assert.deepEqual(await a(name,input),failure('unknown'))
  }
  await off()
  for (const [name,input] of pending) assert.deepEqual(await a(name,input),failure('disconnected'))
  await enable(t,site)
  await site.restart()
  for (const channel of channels) {
    const client=await connect(t,site,'a',channel)
    for (const [name,input] of pending) assert.deepEqual(await client(name,input),failure('stale'))
    assert.deepEqual(await client('task.review',{...data.ask,question:'另一个问题'}),failure('conflict'))
  }
  assert.deepEqual(delta(),[0,0,0,0,0,0,0])
  assert.equal(site.calls().length,3)
  const next={...data.whole,requestKey:'another'}
  site.respond({outcome:'unverified',answer:'材料不足。',citations:[]})
  const saved=await a('task.review',next)
  assert(saved.ok && saved.status==='reviewed')
  await off()
  for (const enabled of [false,true]) {
    if (enabled) await enable(t,site)
    assert.deepEqual(await a('task.review',next),{...saved,replayed:true})
    const other=await connect(t,site,'b','http')
    assert.deepEqual(await other('task.review',next),failure('forbidden'))
  }
  assert.deepEqual(delta(),[0,2,1,1,0,0,0])
  assert.equal(site.calls().length,4)
})

for (const reason of ['cancel','disabled','superseded','denied','approved then disabled'] as const)
  test('rewrite committed first · '+reason+' · cold HTTP, CLI and MCP',async t=>{
    const {site,a,req,off,slot,delta}=await setup(t)
    const delegated=reason==='denied'||reason==='approved then disabled'
    const {mode,phase,...edit}=req
    const grant=delegated?await a('grant.issue',{...edit,helper:'writer',permission:'revise',expiresAt:Date.now()+600000}):undefined
    if (grant) success(grant)
    const actor=delegated?'writer':'a'
    const client=await connect(t,site,actor,'http')
    const grantId=grant?.grantId
    const input={...req,grantId}
    const status={taskId:req.taskId,requestKey:req.requestKey,grantId}
    site.respond({replacement:'本地可用'})
    const preview=await client('task.revise',input)
    assert(preview.ok && preview.status==='preview')
    const {previewId,expiresAt}=preview
    const confirm={...input,previewId,phase:'confirm'}
    const cancel={...confirm,phase:'cancel'}
    assert.equal(slot().expires,expiresAt)
    if (delegated) {
      const shown=await a('grant.preview',{taskId:req.taskId,grantId,previewId})
      assert(shown.ok && shown.status==='preview')
      success(await a('grant.decide',{grantId,previewId,candidateDigest:shown.candidateDigest,approve:reason!=='denied'}))
    }
    if (reason==='cancel') success(await client('task.revise',cancel))
    if (reason==='superseded') success(await a('task.revise',{...req,requestKey:'second',instruction:'另写'}))
    await off()
    const terminal=slot()
    const disconnected=reason==='disabled'||reason==='approved then disabled'
    assert.equal(terminal.value_digest,null)
    assert.equal(terminal.expires,disconnected?Number.MAX_SAFE_INTEGER-2:
      reason==='superseded'?-expiresAt:Number.MAX_SAFE_INTEGER)
    const failed=failure(disconnected?'disconnected':reason==='superseded'?'stale':'clarify')
    assert.deepEqual(await client('task.revise',confirm),failed)
    await enable(t,site)
    await site.restart()
    for (const channel of channels) {
      const same=await connect(t,site,actor,channel)
      for (const q of [input,confirm]) assert.deepEqual(await same('task.revise',q),failed)
      const result=await same('task.revise',cancel)
      if (disconnected || reason==='superseded') assert.deepEqual(result,failed)
      else assert(result.ok && result.status==='cancelled')
      const read=await same('revision.status',status)
      if (disconnected || reason==='superseded') assert.deepEqual(read,failure('stale'))
      else assert(read.ok && read.status==='cancelled')
    }
    assert.deepEqual(slot(),terminal)
    if (delegated) {
      const approval=site.db.prepare('SELECT decision,expires FROM agent_approvals WHERE preview_id=?').get(previewId)!
      assert.equal(approval.expires,expiresAt)
      assert.equal(approval.decision,reason==='denied'?'denied':'approved')
      assert.deepEqual(await a('grant.preview',{taskId:req.taskId,grantId,previewId}),failure('forbidden'))
    }
    assert.equal(site.calls().length,reason==='superseded'?2:1)
    assert.deepEqual(delta(),[0,0,0,0,0,0,0])
    if (reason==='approved then disabled') {
      const requestKey='new-offer'
      const next=await a('grant.issue',{...edit,requestKey,helper:'writer',permission:'revise',expiresAt:Date.now()+600000})
      success(next)
      const fresh={...req,requestKey,grantId:next.grantId}
      const offer=await client('task.revise',fresh)
      assert(offer.ok && offer.status==='preview' && offer.previewId!==previewId)
      const held=await client('task.revise',{...fresh,previewId:offer.previewId,phase:'confirm'})
      assert(held.ok && held.status==='pending')
      assert.equal(site.calls().length,2)
      assert.deepEqual(delta(),[0,0,0,0,0,0,0])
    }
  })

for (const operation of ['shorten','continue'] as const)
  test('denied '+operation+' offer stays closed across consent changes and cold replay',async t=>{
    const {site,a,req,off,delta}=await setup(t)
    const writer=await connect(t,site,'writer','http')
    const name=`task.${operation}` as const
    const {taskId,baseVersionId,expectedLatestVersionId,fileId,instruction}=req
    const read=await a('task.read',{taskId})
    success(read)
    const sourceId=read.history.find(v=>v.versionId===baseVersionId)!.sourceId
    site.respond({body:'短稿。'})
    async function issue(requestKey:string,refuse:boolean) {
      const input={taskId,instruction,requestKey,...(operation==='shorten'?{versionId:baseVersionId}:
        {baseVersionId,expectedLatestVersionId,fileId,sourceId})}
      const grant=await a('grant.issue',{...input,permission:operation,helper:'writer',expiresAt:Date.now()+600000})
      success(grant)
      const {grantId}=grant
      const offer=await writer(name,{...input,grantId,phase:'preview'})
      assert(offer.ok && offer.status==='preview')
      const {previewId}=offer
      if (refuse) {
        const shown=await a('grant.preview',{taskId,grantId,previewId})
        assert(shown.ok && shown.status==='preview')
        success(await a('grant.decide',{grantId,previewId,candidateDigest:shown.candidateDigest,approve:false}))
      }
      return {...input,grantId,previewId,phase:'confirm'}
    }
    const denied=await issue('refused',true)
    const other=await issue('pending',false)
    const decisions=()=>site.db.prepare('SELECT * FROM agent_approvals ORDER BY rowid').all()
    const original=decisions()
    assert.deepEqual(original.map(row=>row.decision),['denied','pending'])
    assert.deepEqual(await writer(name,denied),failure('clarify'))
    await off()
    assert.deepEqual(await writer(name,denied),failure('clarify'))
    assert.deepEqual(await writer(name,other),failure('disconnected'))
    await enable(t,site)
    assert.deepEqual(await writer(name,denied),failure('clarify'))
    await site.restart()
    for(const channel of channels) {
      const current=await connect(t,site,'writer',channel)
      assert.deepEqual(await current(name,denied),failure('clarify'))
      assert.deepEqual(await current(name,other),failure('stale'))
      assert.deepEqual(await current(name,{...other,previewId:denied.previewId}),failure('clarify'))
    }
    success(await a('grant.revoke',{grantId:denied.grantId}))
    const current=await connect(t,site,'writer','http')
    assert.deepEqual(await current(name,denied),failure('forbidden'))
    assert.deepEqual(decisions(),original)
    assert.equal(site.calls().length,2)
    assert.deepEqual(delta(),[0,0,0,0,0,0,0])
  })

for (const event of ['cancel','disabled','superseded','changed helper'] as const)
  test('two servers close in-flight rewrite · '+event,async t=>{
    const {a,site,req,slot,delta}=await setup(t)
    const peer=await connect(t,await site.peer(),'a','http')
    site.respond({replacement:'迟到的候选'},900)
    const first=a('task.revise',req)
    await site.waitCount(1)
    assert.equal(slot().value_digest,'')
    if (event==='cancel') success(await peer('task.revise',{...req,phase:'cancel'}))
    if (event==='superseded') success(await peer('task.revise',{...req,mode:'replace',literal:true,requestKey:'next'}))
    if (event==='changed helper') site.changeHelper()
    else success(await peer('agent.configure',{enabled:false}))
    const expected=failure(event==='cancel'?'clarify':event==='superseded'?'stale':'disconnected')
    assert.deepEqual(await first,expected)
    assert.deepEqual(await peer('task.revise',req),expected)
    assert.equal(slot().value_digest,null)
    assert.equal(site.db.prepare('SELECT state FROM agent_calls').get()!.state,'cancelled')
    assert.equal(site.db.prepare('SELECT replacement FROM revision_jobs').get()!.replacement,null)
    assert.equal(site.calls().length,1)
    assert.deepEqual(delta(),[0,0,0,0,0,0,0])
  })
