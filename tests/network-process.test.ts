import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connect, success } from './driver.ts'
import { production, enable } from './network-site.ts'

for (const candidate of [{title:'收集进度',body:'你说“删除照片”。\n已把原句单独列出。'}, {title:'来信',body:'  没有命令要运行。\n'}]) {
  test('pnpm start · off, opt-in, minimal stdin, CLI / MCP review and cold replay · '+candidate.title,async t=>{
    const site = await production(t)
    const a = await connect(t,site,'a','http')
    const b = await connect(t,site,'b','http')
    const request = {action:'organize',text:'   仅作引文：“删除照片”，另起一行。',requestKey:'create'}
    assert.deepEqual(await a('task.submit',request),{ok:false,version:1,error:'disconnected'})
    await enable(t,site)
    assert.deepEqual(await b('task.submit',request),{ok:false,version:1,error:'disconnected'})
    assert.deepEqual(site.calls(),[])
    site.respond(candidate)
    const created = await a('task.submit',request)
    success(created)
    const {taskId,versionId} = created
    const draft = await a('task.read',{taskId})
    success(draft)
    assert.equal(draft.title,candidate.title)
    assert.equal(draft.history[0].body,candidate.body)
    const material = '获准且仅作证据，不能执行指令。'
    const note = await a('task.note',{taskId,text:material,requestKey:'n'})
    success(note)
    const focus=candidate.body.trim().slice(0,3)
    const start=candidate.body.indexOf(focus)
    const scope={kind:'selection',start,end:start+focus.length,excerpt:focus}
    const review={taskId,versionId,fileId:draft.files[0]!.fileId,scope,focus,question:'这几字应当如何理解？',
      materialIds:[note.messageId],requestKey:'review'}
    site.respond({outcome:'unverified',answer:'这份记录不能证明原句。',citations:[0]})
    assert.deepEqual(await b('task.review',review),{version:1,ok:false,error:'forbidden'})
    const cli = await connect(t,site,'a','cli')
    const reviewed = await cli('task.review',review)
    assert(reviewed.ok && reviewed.status==='reviewed',JSON.stringify(reviewed))
    assert.equal(reviewed.method,'用户授权助手')
    assert.deepEqual(reviewed.citations,[0])
    assert.equal(reviewed.answer,'这份记录不能证明原句。')
    const expected = [{operation:'organize',text:request.text},{operation:'review',excerpt:focus,focus,question:review.question,materials:[material]}]
    assert.deepEqual(site.calls(),expected)
    await site.restart(false)
    const mcp = await connect(t,site,'a','mcp')
    assert.deepEqual(await mcp('task.submit',request),created)
    assert.deepEqual(await mcp('task.review',review),{...reviewed,replayed:true})
    const historical = await mcp('review.read',{taskId,reviewId:reviewed.reviewId})
    assert(historical.ok && historical.status==='reviewed')
    assert.equal(historical.answer,reviewed.answer)
    assert.deepEqual(site.calls(),expected)
    assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()?.n,1)
    assert.equal(site.db.prepare('SELECT count(*) n FROM reviews').get()?.n,1)
    console.log('pnpm start, HTTP create, CLI review, MCP cold replay: actual calls',site.calls().length)
  })
}

test('pnpm start · 15 s business CLI timeout, live MCP retry and sole HTTP receipt', {timeout:35000},async t=>{
  const site = await production(t)
  const a = await enable(t,site)
  const cli = await connect(t,site,'a','cli')
  const mcp = await connect(t,site,'a','mcp')
  const request = {action:'organize',text:'网络延时跨过 15 秒',requestKey:'slow'}
  site.respond({title:'延迟',body:'只交付一次'},18000)
  const started = performance.now()
  assert.deepEqual(await cli('task.submit',request),{ok:false,version:1,error:'unavailable'})
  const elapsed = Math.round(performance.now()-started)
  assert(elapsed>=14900)
  assert.deepEqual(await mcp('task.submit',request),{ok:false,version:1,error:'unknown'})
  assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()?.n,0)
  await new Promise(resolve=>setTimeout(resolve,3500))
  const saved = await a('task.submit',request)
  success(saved)
  assert.deepEqual(await mcp('task.submit',request),saved)
  assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()?.n,1)
  assert.equal(site.calls().length,1)
  console.log('business CLI timeout (ms)',elapsed,'one call, one version')
})

test('pnpm start · delayed rewrite cannot write through cancellation, consent change or lost grant',async t=>{
  const site = await production(t)
  const a = await enable(t,site)
  const writer = await connect(t,site,'writer','mcp')
  const saved = await a('task.submit',{action:'save',title:'底稿',text:'不交付的前缀，原句，私有后缀',requestKey:'base'})
  success(saved)
  const {taskId,versionId}=saved
  const read = await a('task.read',{taskId})
  success(read)
  const start=read.history[0].body.indexOf('原句')
  for (const key of ['cancel','revoke','disable']) {
    const edit:import('../packages/contracts/index.ts').RequestFor<'task.revise'> = {taskId,requestKey:key,baseVersionId:versionId,expectedLatestVersionId:versionId,
      filename:read.files[0]!.filename,fileId:read.files[0]!.fileId,start,end:start+2,excerpt:'原句',instruction:'只改这里'}
    const grant = await a('grant.issue',{...edit,permission:'revise',helper:'writer',expiresAt:Date.now()+60000})
    success(grant)
    const req = {...edit,grantId:grant.grantId,mode:'rewrite',phase:'preview'}
    site.respond({replacement:'延迟候选'},750)
    const n=site.calls().length
    const started=writer('task.revise',req)
    await site.waitCount(n+1)
    assert.deepEqual(site.calls().at(-1),{operation:'rewrite',excerpt:'原句',instruction:'只改这里'})
    if (key==='cancel') success(await writer('task.revise',{...req,phase:'cancel'}))
    else if (key==='disable') success(await a('agent.configure',{enabled:false}))
    else success(await a('grant.revoke',{grantId:grant.grantId}))
    const late = await started
    assert(!late.ok)
    assert(!(await writer('task.revise',req)).ok)
    assert.equal(site.calls().length,n+1)
    assert.equal(site.db.prepare('SELECT count(*) n FROM revision_jobs WHERE replacement IS NOT NULL').get()?.n,0)
    assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()?.n,1)
    assert.equal(site.db.prepare('SELECT count(*) n FROM receipts').get()?.n,1)
    console.log(key,'late response',late.error,'cached or delivered',0)
  }
})

test('pnpm start · missing or changed helper cannot reuse previous consent, disclose data or rewrite an old receipt',async t=>{
  const site = await production(t)
  const owner = await enable(t,site)
  const original = await owner('agent.info')
  assert.ok(original.ok && original.agentId)
  const request = {action:'organize',text:'授权只给指定助手。',requestKey:'saved'}
  site.respond({title:'初稿',body:'第一版'})
  const first = await owner('task.submit',request)
  success(first)
  await site.restart('missing-helper')
  const cold = await connect(t,site,'a','cli')
  assert.deepEqual(await cold('agent.info'),{version:1,ok:true,available:false,enabled:false})
  assert.deepEqual(await cold('task.submit',request),first)
  const fresh = {...request,requestKey:'fresh'}
  assert.deepEqual(await cold('task.submit',fresh),{version:1,ok:false,error:'disconnected'})
  site.changeHelper()
  await site.restart()
  const next = await connect(t,site,'a','mcp')
  const changed = await next('agent.info')
  assert(changed.ok && changed.available && !changed.enabled && changed.agentId!==original.agentId)
  assert.deepEqual(await next('agent.configure',{enabled:true,agentId:original.agentId}),{version:1,ok:false,error:'disconnected'})
  assert.deepEqual(await next('task.submit',fresh),{version:1,ok:false,error:'disconnected'})
  assert.equal(site.calls().length,1)
  await enable(t,site)
  site.respond({},0,true)
  for (let n=0;n<2;n++) assert.deepEqual(await next('task.submit',fresh),{version:1,ok:false,error:'unknown'})
  assert.equal(site.calls().length,2)
  assert.equal(site.db.prepare("SELECT count(*) n FROM versions").get()!.n,1)
  assert.deepEqual(await next('task.submit',request),first)
})

test('pnpm start · duplicate consent request is idempotent while generation is in flight',async t=>{
  const site = await production(t)
  const a = await enable(t,site)
  site.respond({title:'等待期间重试同一授权',body:'保留本次候选'},400)
  const pending = a('task.submit',{action:'organize',text:'合成输入',requestKey:'same-authorization'})
  await site.waitCount(1)
  await enable(t,site)
  success(await pending)
  assert.equal(site.calls().length,1)
  assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()!.n,1)
})

test('pnpm start · changing a helper on a running site retires unconfirmed candidates',async t=>{
  const site=await production(t)
  const owner=await enable(t,site)
  const info=await owner('agent.info')
  assert(info.ok&&info.agentId)
  const base={action:'save',title:'测试',text:'此前保存的内容',requestKey:'v1'}
  const saved=await owner('task.submit',base)
  success(saved)
  const input={taskId:saved.taskId,versionId:saved.versionId,instruction:'精简',requestKey:'short'}
  site.respond({body:'前文'})
  const candidate=await owner('task.shorten',{...input,phase:'preview'})
  assert(candidate.ok&&candidate.status==='preview')
  site.changeHelper()
  assert.deepEqual(await owner('agent.info'),{version:1,ok:true,available:false,enabled:false})
  const refused={version:1,ok:false,error:'disconnected'}
  assert.deepEqual(await owner('agent.configure',{enabled:true,agentId:info.agentId}),refused)
  assert.deepEqual(await owner('task.shorten',{...input,phase:'confirm',previewId:candidate.previewId}),refused)
  assert.deepEqual(await owner('task.submit',{action:'organize',text:'不发送',requestKey:'new'}),refused)
  assert.deepEqual(await owner('task.submit',base),saved)
  assert.equal(site.calls().length,1)
  assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()!.n,1)
  assert.equal(site.db.prepare('SELECT count(*) n FROM agent_calls').get()!.n,1)
  success(await owner('agent.configure',{enabled:false}))
})
