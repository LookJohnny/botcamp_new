import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync, constants } from 'node:sqlite'
import { failure } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'
import { digest } from '../src/site.ts'
import { channels, connect, success, type Channel } from './driver.ts'
import { example } from './b043-fixture.ts'
import { protocolSite } from './protocol-site.ts'

const names = ['task.revise','task.continue','task.shorten'] as const
type Name = typeof names[number]

async function pending(t:TestContext,name:Name,channel:Channel='http',ttl=600000) {
  const replacement = '全新写法'
  const site = await protocolSite(t,name==='task.revise'?{replacement}:{body:replacement})
  const {taskId,body,edit,ask}=example(site.db,site.dir)
  const a=await connect(t,site,'a',channel)
  const b=await connect(t,site,'b','http')
  const helper=await connect(t,site,'writer',channel)
  const {literal,...selection}=edit
  const {instruction,requestKey,baseVersionId,expectedLatestVersionId,fileId}=selection
  const sourceId=site.db.prepare('SELECT message FROM versions WHERE id=?').get(baseVersionId)!.message
  const request=name==='task.revise'?selection:name==='task.continue'?
    {taskId,instruction,requestKey,baseVersionId,expectedLatestVersionId,fileId,sourceId}:
    {taskId,instruction,requestKey,versionId:ask.versionId}
  const grant=await a('grant.issue',{...request,permission:name.slice(5),helper:'writer',expiresAt:Date.now()+ttl})
  success(grant)
  const {grantId}=grant
  const input={...request,grantId,...(name==='task.revise' && {mode:'rewrite'})}
  const counts=()=>['versions','messages','receipts'].map(table=>Number(site.db.prepare('SELECT count(*) n FROM '+table).get()!.n))
  const before=counts()
  const preview=await helper(name,{...input,phase:'preview'})
  assert(preview.ok && preview.status==='preview')
  assert(!('body' in preview || 'replacement' in preview))
  const {previewId}=preview
  const ref={taskId,grantId,previewId}
  const confirm={...input,phase:'confirm',previewId}
  const proposedBody=name==='task.revise'?body.slice(0,edit.start)+replacement+body.slice(edit.end):replacement
  return {site,requestKey,preview,ref,input,confirm,a,b,helper,body,proposedBody,delta:()=>counts().map((v,i)=>v-before[i]!)}
}

for (const detail of [false,true]) test('grant.preview · committed WAL '+(detail?'detail':'list'),async t=>{
  const {site,a,ref,delta}=await pending(t,'task.shorten')
  const other=new DatabaseSync(join(site.dir,'site.sqlite'))
  t.after(()=>other.close())
  const query=detail?ref:{taskId:ref.taskId}
  const before=await a('grant.preview',query)
  assert(before.ok && (before.status==='preview' || before.previews.length===1))
  other.exec('BEGIN IMMEDIATE')
  try {
    other.prepare('UPDATE grants SET revoked=1 WHERE id=?').run(ref.grantId)
    assert.deepEqual(await a('grant.preview',query),before)
    assert(other.isTransaction)
  } finally { other.exec('ROLLBACK') }
  // SQLite prepares this SELECT after reading the identity and task. A
  // second WAL connection commits while the first snapshot is still open.
  let commits=0, revoke=false, changed=false
  site.db.setAuthorizer((op,table,column)=>{
    if (op===constants.SQLITE_TRANSACTION && table==='BEGIN') changed=false
    if (!changed && op===constants.SQLITE_READ && table==='agent_approvals' && column==='instruction') {
      changed=true
      const result=other.prepare(revoke?'UPDATE grants SET revoked=1 WHERE id=? AND revoked=0':
        'UPDATE grants SET expires=expires+1 WHERE id=?').run(ref.grantId)
      commits+=Number(result.changes)
    }
    return constants.SQLITE_OK
  })
  try {
    assert.deepEqual(await a('grant.preview',query),failure('unavailable'))
    assert.equal(commits,3)
    revoke=true
    const after=await a('grant.preview',query)
    assert.equal(commits,4)
    if (detail) assert.deepEqual(after,failure('forbidden'))
    else assert(after.ok && after.status==='pending' && after.previews.length===0)
  } finally { site.db.setAuthorizer(null) }
  assert.deepEqual(delta(),[0,0,0])
  assert.equal(site.calls.length,1)
})

for(const [i,name] of names.entries()) test(name+' · the grantee cannot sign the generated candidate for its owner',async t=>{
  const {site,requestKey,ref,input,confirm,preview,a,b,helper,body,proposedBody,delta}=await pending(t,name,channels[i])
  const {taskId,grantId,previewId}=ref
  const held=await helper(name,confirm)
  console.log(name,channels[i],held.ok?held.status:held.error,delta())
  const waiting={version:1,ok:true,status:'pending',grantId,...(name==='task.revise'&&{scope:'revise'})}
  assert.deepEqual(held,waiting)
  assert.deepEqual(delta(),[0,0,0])
  if(name==='task.revise') assert.deepEqual(await helper('revision.status',{taskId,grantId,requestKey}),waiting)
  assert.deepEqual(await helper('grant.preview',ref),failure('forbidden'))
  assert.deepEqual(await b('grant.preview',ref),failure('forbidden'))
  const list=await a('grant.preview',{taskId})
  assert(list.ok && list.status==='pending')
  assert.deepEqual(list.previews.map(x=>x.previewId),[previewId])
  const read=await a('grant.preview',ref)
  assert(read.ok && read.status==='preview')
  assert.equal(read.body,body)
  assert.equal(read.proposedBody,proposedBody)
  assert.equal(read.expiresAt,preview.expiresAt)
  const decision={grantId,previewId,candidateDigest:read.candidateDigest,approve:true}
  assert.deepEqual(await helper('grant.decide',decision),failure('forbidden'))
  assert.deepEqual(await b('grant.decide',decision),failure('forbidden'))
  assert.deepEqual(await a('grant.decide',{...decision,candidateDigest:'0'.repeat(64)}),failure('conflict'))
  assert.deepEqual(await helper(name,{...input,phase:'preview'}),preview)
  success(await a('grant.decide',decision))
  assert.deepEqual(delta(),[0,0,0])
  const delivered=await Promise.all([helper(name,confirm),helper(name,confirm)])
  for(const r of delivered) {
    assert(r.ok&&r.status==='completed')
    assert.equal(site.db.prepare('SELECT body FROM versions WHERE id=?').get(r.versionId!)?.body,proposedBody)
  }
  assert.equal(new Set(delivered.map(r=>r.ok&&'receiptId' in r?r.receiptId:'')).size,1)
  assert.deepEqual(delta(),[1,2,1])
  assert.equal(site.calls.length,1)
})

for(const name of names) test(name+' · stale decisions cannot approve a new window, revoked grant or changed candidate',async t=>{
  const {site,ref,input,confirm,a,helper,delta}=await pending(t,name)
  const {db}=site
  const {taskId,grantId,previewId}=ref
  const first=await a('grant.preview',ref)
  assert(first.ok && first.status==='preview')
  const decide={grantId,previewId,candidateDigest:first.candidateDigest,approve:true}
  success(await a('grant.decide',decide))
  // Advance the server's synthetic clock beyond expiry. Do not edit either ledger.
  const now=Date.now()
  t.mock.timers.enable({apis:['Date'],now:now+301000})
  assert.deepEqual(await helper(name,confirm),failure('clarify'))
  assert.deepEqual(await a('grant.preview',ref),failure('forbidden'))
  const req={...input,phase:'preview'}
  const [renewed,duplicate]=await Promise.all([helper(name,req),helper(name,req)])
  assert(renewed.ok && renewed.status==='preview')
  assert.deepEqual(duplicate,renewed)
  assert.notEqual(renewed.previewId,previewId)
  assert(!(await a('grant.decide',decide)).ok)
  assert(!(await helper(name,confirm)).ok)
  const second={...ref,previewId:renewed.previewId}
  const fresh=await a('grant.preview',second)
  assert(fresh.ok && fresh.status==='preview')
  assert.notEqual(fresh.candidateDigest,decide.candidateDigest)
  const send={...confirm,previewId:second.previewId}
  const held=await helper(name,send)
  assert(held.ok && held.status==='pending')
  assert.deepEqual(await a('grant.decide',{...decide,previewId:second.previewId}),failure('conflict'))
  success(await a('grant.decide',{...decide,previewId:second.previewId,candidateDigest:fresh.candidateDigest}))
  const decisions=db.prepare('SELECT call_id,decision FROM agent_approvals ORDER BY rowid').all()
  assert.deepEqual(decisions.map(d=>d.decision),['approved','approved'])
  assert.equal(new Set(decisions.map(d=>d.call_id)).size,1)
  assert.deepEqual(delta(),[0,0,0])
  const saved=await helper(name,send)
  assert(saved.ok&&saved.status==='completed')
  const actual=name==='task.revise'?saved.receiptId.slice(0,14)+'4'+saved.receiptId.slice(15):
    db.prepare('SELECT preview_id FROM agent_calls WHERE receipt=?').get(saved.receiptId)!.preview_id
  assert.equal(actual,second.previewId)
  assert.deepEqual(delta(),[1,2,1])
  assert.equal(site.calls.length,1)
  success(await a('grant.revoke',{grantId}))
  assert.deepEqual(await helper(name,send),failure('forbidden'))
  assert.equal(db.prepare('SELECT count(*) n FROM versions WHERE task=?').get(taskId)!.n,4)
})

for (const effect of ['deny','revoke','switch','cancel','advance','body','output','consent'] as const)
  test('approved content cannot survive '+effect, async t=>{
    const name=effect==='output'?'task.continue':effect==='switch'?'task.shorten':'task.revise'
    const {site,ref,input,confirm,a,helper,delta}=await pending(t,name)
    const {taskId,grantId,previewId}=ref
    const read=await a('grant.preview',ref)
    assert(read.ok && read.status==='preview')
    const choice={grantId,previewId,candidateDigest:read.candidateDigest,approve:effect!=='deny'}
    success(await a('grant.decide',choice))
    if (effect==='deny') {
      assert(!(await a('grant.decide',{...choice,approve:true})).ok)
      assert(!(await helper(name,{...input,phase:'preview'})).ok)
    }
    if (effect==='revoke') success(await a('grant.revoke',{grantId}))
    if (effect==='switch') for(const actor of ['reader','writer']) success(await a('assistant.switch',{taskId,helper:actor}))
    if (effect==='cancel') success(await helper(name,{...confirm,phase:'cancel'}))
    if (effect==='advance') success(await a('task.append',{taskId,baseVersionId:read.baseVersionId,
      expectedLatestVersionId:read.expectedLatestVersionId,requestKey:'advance',instruction:'另补',text:'换稿'}))
    if (effect==='body') site.db.prepare("UPDATE versions SET body='！'||substr(body,2) WHERE id=?").run(read.baseVersionId)
    if (effect==='output') {
      const {createHash}=await import('node:crypto')
      const fake=JSON.stringify({body:'换过正文与缓存摘要'})
      site.db.prepare('UPDATE agent_calls SET proposal=?,output_digest=?').run(fake,createHash('sha256').update(fake).digest('hex'))
    }
    if (effect==='consent') success(await a('agent.configure',{enabled:false}))
    const delivered=await helper(name,confirm)
    assert(!delivered.ok)
    assert.deepEqual(delta(),effect==='advance'?[1,1,1]:[0,0,0])
    assert.equal(site.calls.length,1)
  })

for (const name of names) for (const edge of ['grant','preview','abort'] as const)
  test(name+' · final approval at receipt boundary · '+edge,async t=>{
    t.mock.timers.enable({apis:['Date'],now:Date.now()})
    const {site,ref,confirm,a,helper,delta,proposedBody}=await pending(t,name,'http',edge==='grant'?20000:600000)
    const {db}=site
    const shown=await a('grant.preview',ref)
    assert(shown.ok&&shown.status==='preview')
    success(await a('grant.decide',{grantId:ref.grantId,previewId:ref.previewId,
      candidateDigest:shown.candidateDigest,approve:true}))
    const approvals=()=>db.prepare('SELECT * FROM agent_approvals').all()
    const decision=approvals()
    let reached=0
    db.function('advance_at_receipt',()=>{
      reached++
      if (edge!=='abort') t.mock.timers.tick(edge==='grant'?20000:300000)
      return 0
    })
    db.exec(`CREATE TEMP TRIGGER cut BEFORE INSERT ON receipts BEGIN SELECT advance_at_receipt();
      ${edge==='abort'?"SELECT RAISE(ABORT,'receipt fault');":''} END`)
    const result=await helper(name,confirm)
    assert.equal(reached,1)
    console.log(name,edge,result.ok?result.status:result.error,'versions/messages/receipts',delta())
    assert.deepEqual(result,failure(edge==='grant'?'forbidden':edge==='preview'?'clarify':'unavailable'))
    assert.deepEqual(delta(),[0,0,0])
    assert.deepEqual(approvals(),decision)
    assert.equal(db.prepare("SELECT count(*) n FROM agent_calls WHERE state='ready' AND receipt IS NULL").get()!.n,1)
    db.exec('DROP TRIGGER cut')
    if (edge==='abort') {
      const retry=await helper(name,confirm)
      assert(retry.ok&&retry.status==='completed')
      assert.equal(db.prepare('SELECT body FROM versions WHERE id=?').get(retry.versionId!)?.body,proposedBody)
      assert.deepEqual(delta(),[1,2,1])
    } else assert.deepEqual(await helper(name,confirm),result)
    assert.equal(site.calls.length,1)
  })

test('owner cannot approve a candidate as the originating grant expires',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {site,ref,confirm,a,helper,delta}=await pending(t,'task.continue','http',20000)
  const shown=await a('grant.preview',ref)
  assert(shown.ok&&shown.status==='preview')
  site.db.function('expire_permission',()=>{t.mock.timers.tick(20000);return 0})
  site.db.exec('CREATE TEMP TRIGGER cut BEFORE UPDATE ON agent_approvals BEGIN SELECT expire_permission(); END')
  const decision=await a('grant.decide',{grantId:ref.grantId,previewId:ref.previewId,candidateDigest:shown.candidateDigest,approve:true})
  assert.deepEqual(decision,failure('forbidden'))
  assert.equal(site.db.prepare('SELECT decision FROM agent_approvals').get()!.decision,'pending')
  assert.deepEqual(await helper('task.continue',confirm),failure('forbidden'))
  assert.deepEqual(delta(),[0,0,0])
})

test('specific finalization permission must still be live at receipt insertion',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const site=await protocolSite(t,{clarify:true})
  const owner=await connect(t,site,'a','http')
  const writer=await connect(t,site,'writer','http')
  const first=await owner('task.submit',{action:'save',title:'定稿',text:'唯一一版',requestKey:'save'})
  success(first)
  const choice={taskId:first.taskId,versionId:first.versionId,instruction:'留存',expectedGeneration:0,confirmed:true,requestKey:'final'}
  const grant=await owner('grant.issue',{...choice,permission:'finalize',helper:'writer',expiresAt:Date.now()+20000})
  success(grant)
  site.db.function('expire_permission',()=>{t.mock.timers.tick(20000);return 0})
  site.db.exec('CREATE TEMP TRIGGER cut BEFORE INSERT ON receipts BEGIN SELECT expire_permission(); END')
  assert.deepEqual(await writer('task.finalize',{...choice,grantId:grant.grantId}),failure('forbidden'))
  assert.equal(site.db.prepare('SELECT count(*) n FROM draft_actions').get()!.n,0)
  assert.equal(site.db.prepare('SELECT count(*) n FROM receipts').get()!.n,1)
  assert.equal(site.calls.length,0)
})

for (const name of names) test(name + ' · a logged out owner cannot restore approval rights with an old credential',async t=>{
  const {site,a,ref,helper,confirm,delta}=await pending(t,name)
  const old=randomBytes(32).toString('hex'), next=randomBytes(32).toString('hex')
  const request={sessionDigest:digest(old)}
  success(await a('session.open',request))
  const shown=await call('grant.preview',ref,old,site.url)
  assert(shown.ok && shown.status==='preview')
  const decision={grantId:ref.grantId,previewId:ref.previewId,candidateDigest:shown.candidateDigest,approve:true}
  success(await call('session.logout',{},old,site.url))
  assert.deepEqual(await a('session.open',request),failure('forbidden'))
  assert.deepEqual(await call('grant.decide',decision,old,site.url),failure('unauthenticated'))
  const pendingReply=await helper(name,confirm)
  assert(pendingReply.ok && pendingReply.status==='pending')
  assert.deepEqual(delta(),[0,0,0])
  success(await a('session.open',{sessionDigest:digest(next)}))
  // The same owner may review on one client and approve on another. A
  // freshly authenticated client still needs the exact reviewed digest.
  if (name !== 'task.shorten') assert.deepEqual(await call('grant.preview',ref,next,site.url),shown)
  assert.deepEqual(await call('grant.decide',{...decision,candidateDigest:'0'.repeat(64)},next,site.url),failure('conflict'))
  success(await call('grant.decide',decision,next,site.url))
  const result=await helper(name,confirm)
  assert(result.ok && result.status==='completed')
  assert.deepEqual(delta(),[1,2,1])
  assert.equal(site.calls.length,1)
})

for (const permission of ['submit','note','append','move'] as const)
  test(permission + ' · the client grant must still cover the receipt write', async t => {
    t.mock.timers.enable({apis:['Date'],now:Date.now()})
    const site=await protocolSite(t,{ title:'整理稿',body:'整理后的正文。' })
    const owner=await connect(t,site,'a','http'), writer=await connect(t,site,'writer','http')
    const save=(key:string)=>owner('task.submit',{ action:'save', title:key, text:'原稿', requestKey:key })
    const one=await save('one'), two=await save('two')
    success(one); success(two)
    const {taskId,versionId}=one
    const note=await owner('task.note',{taskId,text:'资料',requestKey:'note'})
    success(note)
    const payload=permission==='submit'?{text:'原材料'}:permission==='note'?{taskId,text:'新资料'}:
      permission==='append'?{taskId,baseVersionId:versionId,expectedLatestVersionId:versionId,text:'新增',instruction:'附上'}:
      {taskId,targetTaskId:two.taskId,messageId:note.messageId}
    const request={...payload,requestKey:'edge'}
    const issued=await owner('grant.issue',{...request,permission,helper:'writer',expiresAt:Date.now()+20000})
    success(issued)
    const send=()=>writer(permission==='move'?'message.move':permission==='submit'?'task.submit':
      permission==='note'?'task.note':'task.append',{...request,grantId:issued.grantId,
        ...(permission==='submit'&&{taskId:issued.taskId,action:'organize'})})
    const state=()=>['tasks','versions','messages','files','progress','receipts','grants','approvals'].map(table=>
      site.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all())
    const before=state()
    let reached=0
    site.db.function('expire_grant',()=>{ reached++; t.mock.timers.tick(20000); return 0 })
    site.db.exec('CREATE TEMP TRIGGER edge BEFORE INSERT ON receipts BEGIN SELECT expire_grant(); END')
    const result=await send()
    assert.equal(reached,1)
    console.log(permission,'receipt boundary',result.ok?'delivered':result.error,
      'tables delta',state().map((rows,i)=>rows.length-before[i]!.length),'calls',site.calls.length)
    assert.deepEqual(result,failure('forbidden'))
    assert.deepEqual(state(),before)
    assert.deepEqual(await send(),failure('forbidden'))
    assert.equal(site.calls.length,Number(permission==='submit'))
    assert.equal(site.db.prepare("SELECT count(*) n FROM agent_calls WHERE state='completed'").get()!.n,0)
  })

test('Temporary identity expiry while committing must roll back a local save',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const site=await protocolSite(t,{})
  const a=await connect(t,site,'a','http')
  const token=randomBytes(32).toString('hex')
  success(await a('session.open',{sessionDigest:digest(token)}))
  let reached=0
  site.db.function('expire_session',()=>{ reached++; t.mock.timers.tick(86400000); return 0 })
  site.db.exec('CREATE TEMP TRIGGER session_edge BEFORE INSERT ON receipts BEGIN SELECT expire_session(); END')
  const save=await call('task.submit',{action:'save',text:'示例',title:'原文',requestKey:'save'},token,site.url)
  assert.equal(reached,1)
  assert.deepEqual(save,failure('unauthenticated'))
  assert.deepEqual(['tasks','messages','versions','files','progress','receipts'].map(
    key=>site.db.prepare('SELECT count(*) n FROM '+key).get()!.n),[0,0,0,0,0,0])
  assert.equal(site.calls.length,0)
})

for (const expires of ['review','review_draft','review_source'] as const)
  test(expires+' · each review permission is rechecked after inserting the receipt',async t=>{
    t.mock.timers.enable({apis:['Date'],now:Date.now()})
    const site=await protocolSite(t,{outcome:'unverified',citations:[],answer:'证据不足。'})
    const {ask,taskId}=example(site.db,site.dir)
    const owner=await connect(t,site,'a','http'),writer=await connect(t,site,'writer','http')
    async function issue(permission:string,fields:object) {
      const response=await owner('grant.issue',{taskId,helper:'writer',permission,...fields,
        expiresAt:Date.now()+(permission===expires?20000:60000)})
      success(response)
      return response.grantId
    }
    const grantId=await issue('review',ask)
    const draftGrantId=await issue('review_draft',{versionId:ask.versionId,fileId:ask.fileId})
    const sourceGrantIds=await Promise.all(ask.materialIds.map(messageId=>issue('review_source',{messageId})))
    const send=()=>writer('task.review',{...ask,grantId,draftGrantId,sourceGrantIds})
    const snapshot=()=>['reviews','versions','messages','receipts','grants','approvals'].map(table=>
      site.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all())
    const before=snapshot()
    let reached=0
    site.db.function('expire_review',()=>{reached++;t.mock.timers.tick(20000);return 0})
    site.db.exec('CREATE TEMP TRIGGER edge BEFORE INSERT ON receipts BEGIN SELECT expire_review(); END')
    const result=await send()
    assert.equal(reached,1)
    assert.deepEqual(result,failure('forbidden'))
    assert.deepEqual(await send(),result)
    assert.equal(site.calls.length,1)
    assert.deepEqual(snapshot(),before)
  })
