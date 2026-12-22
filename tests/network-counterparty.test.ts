import assert from 'node:assert/strict'
import { request } from 'node:http'
import { test } from 'node:test'
import { connect,credential,success,type Endpoint } from './driver.ts'
import { production,enable } from './network-site.ts'
import { failure } from '../packages/contracts/index.ts'

// The caller abandons a response after its headers. No server-side shortcuts.
function lose(site:Endpoint,name:string,data:unknown) {
  return new Promise<number>((resolve,reject)=>{
    const outgoing=request(site.url+'/api/v1/'+name,{method:'POST',headers:{
      'Content-Type':'application/json',Authorization:'Bearer '+credential(site,'writer'),
    }},reply=>{
      reply.destroy()
      resolve(reply.statusCode!)
    })
    outgoing.once('error',reject)
    outgoing.end(JSON.stringify(data))
  })
}

for(const name of ['task.continue','task.shorten','task.revise'] as const)
  test('pnpm start · approved '+name+' survives cold start, two processes and a lost receipt',async t=>{
    const site=await production(t)
    const owner=await enable(t,site)
    const writer=await connect(t,site,'writer','cli')
    const text='请按时在车站候车。'
    const saved=await owner('task.submit',{action:'save',title:'到站',text,requestKey:'initial'})
    success(saved)
    const {taskId,versionId}=saved
    const read=await owner('task.read',{taskId})
    success(read)
    const {filename,fileId}=read.files[0]!
    const base={taskId,requestKey:'same',instruction:'调整开头'}
    const target={...base,baseVersionId:versionId,expectedLatestVersionId:versionId,fileId}
    const input=name==='task.shorten'?{...base,versionId}:name==='task.continue'?
      {...target,sourceId:saved.messageId}:{...target,filename,start:0,end:3,excerpt:'请按时'}
    const grant={...input,permission:name.slice(5),helper:'writer',expiresAt:Date.now()+90000}
    const issued=await owner('grant.issue',grant)
    const other=await owner('grant.issue',grant)
    success(issued);success(other)
    const {grantId}=issued
    const preview={...input,grantId,phase:'preview',...(name==='task.revise'&&{mode:'rewrite'})}
    const body='请准时在车站候车。'
    const candidate=name==='task.revise'?{replacement:'请准时'}:{body:name==='task.continue'?body:'请准时。'}
    site.respond(candidate)
    const pending=await writer(name,preview)
    assert(pending.ok&&pending.status==='preview')
    const {previewId}=pending
    const data={...preview,phase:'confirm',previewId}
    const request={taskId,previewId,grantId}
    const displayed=await owner('grant.preview',request)
    assert(displayed.ok&&displayed.status==='preview')
    assert.equal(displayed.body,text)
    assert.equal(displayed.proposedBody,name==='task.shorten'?'请准时。':body)
    const decision={previewId,grantId,candidateDigest:displayed.candidateDigest,approve:true}
    assert.deepEqual(await owner('grant.decide',{...decision,grantId:other.grantId}),failure('forbidden'))
    success(await owner('grant.decide',decision))
    assert(!(await writer(name,{...data,grantId:other.grantId})).ok)
    assert(!(await writer(name,{...data,instruction:'更换要求'})).ok)
    assert(!(await writer(name,{...data,requestKey:'second'})).ok)
    assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()!.n,1)
    await site.restart()
    const peer=await site.peer()
    const helper=await connect(t,peer,'writer','mcp')
    const [lost,successor]=await Promise.all([lose(site,name,data),helper(name,data)])
    assert.equal(lost,200)
    assert(successor.ok&&successor.status==='completed')
    const after=await connect(t,site,'writer','cli')
    const replay=await after(name,data)
    assert(replay.ok&&replay.status==='completed'&&replay.receiptId===successor.receiptId)
    assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()!.n,2)
    assert.equal(site.db.prepare('SELECT body FROM versions WHERE number=2').get()!.body,displayed.proposedBody)
    assert.equal(site.db.prepare("SELECT count(*) n FROM agent_approvals WHERE decision='approved'").get()!.n,1)
    assert.equal(site.db.prepare("SELECT count(*) n FROM agent_calls WHERE state='completed' AND receipt=?").get(successor.receiptId)!.n,1)
    assert.equal(site.db.prepare('SELECT count(*) n FROM messages').get()!.n,3)
    assert.equal(site.calls().length,1)
    console.log(name,'two independent pnpm start processes, 1 preview, 1 owner decision, 1 receipt')
  })

test('pnpm start · delegated V3 mark at V6, response discarded, V6 marked by owner, replay does not change generation',async t=>{
  const site=await production(t)
  const a=await connect(t,site,'a','http')
  const first=await a('task.submit',{action:'save',title:'演示',text:'1',requestKey:'v1'})
  success(first)
  const {taskId}=first
  const versions=[first.versionId]
  async function append(number:number) {
    const base=versions.at(-1)
    const added=await a('task.append',{taskId,baseVersionId:base,expectedLatestVersionId:base,requestKey:'v'+number,
      instruction:'补充',text:String(number)})
    success(added)
    versions.push(added.versionId)
  }
  for(let n=2;n<=5;n++) await append(n)
  const exact={taskId,versionId:versions[2],instruction:'标记第三版',requestKey:'mark',expectedGeneration:0,confirmed:true}
  const grant=await a('grant.issue',{...exact,permission:'finalize',helper:'writer',expiresAt:Date.now()+60000})
  success(grant)
  await append(6)
  const request={...exact,grantId:grant.grantId}
  assert.equal(await lose(site,'task.finalize',request),200)
  const original=site.db.prepare('SELECT * FROM draft_actions WHERE generation=1').get()!
  assert.equal(original.version,versions[2])
  success(await a('task.finalize',{...exact,versionId:versions[5],expectedGeneration:1,requestKey:'new',instruction:'标记第六版'}))
  const all=()=>['versions','messages','receipts','draft_actions'].map(tab=>site.db.prepare('SELECT * FROM '+tab+' ORDER BY rowid').all())
  const before=all()
  await site.restart(false)
  for (const channel of ['cli','mcp'] as const) {
    const assistant=await connect(t,site,'writer',channel)
    const replay=await assistant('task.finalize',request)
    assert(replay.ok && replay.status==='completed' && replay.receiptId===original.receipt && replay.number===3)
  }
  assert.deepEqual(all(),before)
  const current=await connect(t,site,'a','http')
  const read=await current('task.read',{taskId})
  assert(read.ok && read.personalFinal?.generation===2 && read.personalFinal.versionId===versions[5])
  success(await current('grant.revoke',{grantId:grant.grantId}))
  const writer=await connect(t,site,'writer','http')
  assert.deepEqual(await writer('task.finalize',request),failure('forbidden'))
  assert.deepEqual(site.calls(),[])
})
