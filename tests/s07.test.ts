import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { digest, initSite, openSite } from '../src/site.ts'
import { nativeAgent } from '../src/native.ts'
import { enable, production } from './network-site.ts'
import type { Trace } from '../src/revision.ts'
import { authorize, testAgent } from './b03-agent.ts'
import { audit } from './b03-audit.ts'
import { casual, expected, sample, simulated } from './b03-fixture.ts'
import { confirm, preview } from './confirm.ts'
import { channels, connect, credential, success } from './driver.ts'
import { fixture } from './fixture.ts'

test('S07 · one candidate, failed final receipt, original confirmation retried and recovered across three clients', async t => {
  const spans: Trace[] = []
  const calls: unknown[] = []
  const site = await fixture(t, {
    trace(row) { spans.push(row) },
    agent: testAgent(async input => { calls.push(input); return { replacement: simulated } }),
  })
  const owner = await connect(t,site,'a','http')
  await authorize(owner)
  const request = preview({ ...sample(site.db), instruction: casual }, 'rewrite')
  const decision = confirm(request, await owner('task.revise',request),simulated,'model')
  site.db.exec(`CREATE TEMP TRIGGER interrupt BEFORE INSERT ON receipts
    WHEN NEW.operation='revise' BEGIN SELECT RAISE(ABORT,'PRIVATE_FAILURE'); END`)
  assert.deepEqual(await owner('task.revise',decision), { version:1,ok:false,error:'unavailable' })
  const before = await owner('task.read',{taskId:request.taskId})
  success(before)
  assert.equal(before.history.length,5)
  site.db.exec('DROP TRIGGER interrupt')
  const cli = await connect(t,site,'a','cli')
  const saved = await cli('task.revise',decision)
  assert.ok(saved.ok && saved.status==='completed' && !saved.replayed)
  const mcp = await connect(t,site,'a','mcp')
  assert.deepEqual(await mcp('revision.status',{taskId:request.taskId,requestKey:request.requestKey}),
    { ...saved,replayed:true })
  const after = await mcp('task.read',{taskId:request.taskId})
  success(after)
  assert.equal(after.history.length,6)
  assert.equal(after.history[5]!.receiptId,saved.receiptId)
  assert.equal(after.history[5]!.body,expected(simulated))
  assert.deepEqual(calls,[{operation:'rewrite',excerpt:request.excerpt,instruction:casual}])
  const raw = JSON.stringify(spans)
  for (const marker of [request.excerpt, '第三版尾段', 'keep 3', casual, simulated, 'PRIVATE_FAILURE',
    credential(site,'a'), request.requestKey, decision.previewId, saved.receiptId, site.dir]) assert.ok(!raw.includes(marker))
  console.log('redacted revision spans', raw)
  const stages = (stage:string) => spans.filter(row=>row.stage===stage)
  assert.deepEqual(stages('delivery').map(row=>row.category),['rolled_back','committed'])
  assert.equal(stages('handoff').length,1)
  assert.equal(stages('execute').length,1)
  assert.equal(stages('replay').length,1)
  assert.equal(stages('auth').length,4)
  assert.deepEqual(stages('request').map(row=>row.phase),['preview','confirm','confirm','status'])
  assert.equal(new Set(spans.map(row=>row.correlation)).size,1)
  assert.equal(new Set(spans.map(row=>row.spanId)).size,spans.length)
  for (const row of spans) {
    assert.match(row.traceId,/^[0-9a-f]{32}$/)
    assert.match(row.spanId,/^[0-9a-f]{16}$/)
    assert.ok(row.elapsedMs>=0 && row.startMs>0)
    if (row.stage!=='request') assert.ok(stages('request').some(r=>r.spanId===row.parentSpanId && r.traceId===row.traceId))
  }
  assert.equal(stages('delivery')[1]!.receipt,digest(saved.receiptId).slice(0,24))
  assert.equal(stages('replay')[0]!.receipt,stages('delivery')[1]!.receipt)
})

test('S07 · live and core ready are independent of the exporter, device and owner-only local counts', async t=>{
  const emitted:Trace[]=[]
  let failing=true
  const site=await fixture(t,{trace(row){
    if (failing) throw Error('PRIVATE_EXPORTER_ERROR')
    emitted.push(row)
  }})
  const get = async (path:string,status:number,actor?:'a'|'b'|'writer')=>{
    const r=await fetch(site.url+'/api/v1/'+path,{headers:actor?{Authorization:'Bearer '+credential(site,actor)}:{}})
    assert.equal(r.status,status)
    const payload=await r.json()
    assert.ok(!JSON.stringify(payload).includes('PRIVATE_'))
    return payload
  }
  const diagnostics=()=>get('diagnostics',200,'a')
  await get('diagnostics',401)
  await get('diagnostics',403,'b')
  await get('diagnostics',403,'writer')
  const owner=await connect(t,site,'a','http')
  const request=preview({ ...sample(site.db),instruction:'PRIVATE_LITERAL',literal:true as const },'replace')
  const decision=confirm(request,await owner('task.revise',request),'PRIVATE_LITERAL')
  const saved=await owner('task.revise',decision)
  assert.ok(saved.ok && saved.status==='completed' && !saved.replayed)
  assert.equal(emitted.length,0)
  const degraded=await diagnostics()
  assert.equal(degraded.execution,'unconfigured')
  assert.equal(degraded.telemetry,'degraded')
  assert.ok(degraded.counts.dropped>0)
  assert.equal(degraded.counts.committed,1)
  assert.equal(degraded.counts.executions,0)
  assert.deepEqual(await get('live',200),{version:1,ok:true})
  assert.deepEqual(await get('ready',200),{version:1,ok:true})
  failing=false
  assert.deepEqual(await owner('task.revise',decision),{...saved,replayed:true})
  const restored=await diagnostics()
  assert.equal(restored.telemetry,'available')
  assert.equal(restored.counts.committed,1)
  assert.equal(restored.counts.replays,1)
  assert.ok(emitted.some(s=>s.stage==='replay'))
  assert.ok(!emitted.some(s=>['handoff','execute','process','delivery'].includes(s.stage)))
  assert.ok(!JSON.stringify(emitted).includes('PRIVATE_'))
  site.db.exec('PRAGMA query_only=ON')
  assert.deepEqual(await get('live',200),{version:1,ok:true})
  assert.deepEqual(await get('ready',503),{version:1,ok:false})
  site.db.exec('PRAGMA query_only=OFF')
  assert.deepEqual(await get('ready',200),{version:1,ok:true})
  console.log('local counters before and after recovery',degraded,restored)
})

test('S07 · independent WAL servers, one native execution, concurrent confirms, broken pipe and cold replay with export off',
  {timeout:30000},async t=>{
    let edit!:ReturnType<typeof sample>
    const site=await production(t,dir=>{
      initSite(dir)
      const {db}=openSite(dir)
      try { edit=sample(db) } finally { db.close() }
    },true)
    const owner=await enable(t,site)
    const peer=await site.peer()
    const second=await connect(t,peer,'a','http')
    const info=async()=>{
      const result=await fetch(site.url+'/api/v1/diagnostics',{headers:{Authorization:'Bearer '+credential(site,'a')}})
      assert.equal(result.status,200)
      return result.json()
    }
    assert.equal((await info()).execution,'available')
    const request=preview({...edit,instruction:casual},'rewrite')
    site.respond({replacement:simulated},60)
    const pending=owner('task.revise',request)
    await site.waitCount(1)
    const query={taskId:edit.taskId,requestKey:edit.requestKey}
    const inFlight=await second('revision.status',query)
    assert.ok(inFlight.ok && ['processing','ready'].includes(inFlight.status))
    const decision=confirm(request,await pending,simulated,'model')
    const receipts=await Promise.all([owner('task.revise',decision),second('task.revise',decision)])
    const saved=receipts.find(r=>r.ok && r.status==='completed' && !r.replayed)
    assert.ok(saved?.ok && saved.status==='completed')
    assert.deepEqual(receipts.find(r=>r!==saved),{...saved,replayed:true})
    assert.equal(site.calls().length,1)
    assert.equal(site.db.prepare('PRAGMA journal_mode').get()!.journal_mode,'wal')
    const lease=site.db.prepare('SELECT call_id,outcome FROM device_leases').all()
    assert.equal(lease.length,1)
    assert.equal(lease[0]!.outcome,'submitted')
    const verify=()=>{
      const rows=site.db.prepare(`SELECT r.id,v.id version,c.call_id FROM receipts r JOIN versions v ON v.id=r.version
        JOIN agent_calls c ON c.receipt=r.id WHERE r.actor='a' AND r.request_key=?`).all(edit.requestKey)
      assert.equal(rows.length,1)
      assert.equal(rows[0]!.id,saved.receiptId)
      assert.equal(rows[0]!.version,saved.versionId)
      assert.equal(rows[0]!.call_id,lease[0]!.call_id)
      assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()!.n,6)
    }
    verify()
    const logs=()=>site.diagnostics()+peer.diagnostics()
    for(let i=0;i<100 && logs().split('"stage":"request"').length<5;i++) await delay(10)
    for(const marker of [casual,simulated,request.excerpt,request.requestKey,decision.previewId,site.dir,
      String(lease[0]!.call_id),credential(site,'a'),saved.receiptId,'--system-prompt','只按 instruction'])
      assert.equal(logs().includes(marker),false)
    const spans=logs().trim().split('\n').map(s=>JSON.parse(s) as Trace)
    const by=(name:string)=>spans.filter(s=>s.stage===name)
    console.log('independent servers',site.url,peer.url,'redacted spans',JSON.stringify(spans))
    assert.equal(new Set(spans.map(s=>s.correlation)).size,1)
    assert.equal(by('request').length,4)
    assert.equal(by('execute').length,1)
    assert.equal(by('process').length,1)
    assert.ok(by('process')[0]!.elapsedMs>=55)
    assert.equal(by('process')[0]!.call,digest(String(lease[0]!.call_id)).slice(0,24))
    assert.deepEqual(by('delivery').map(s=>s.category),['committed'])
    assert.deepEqual(by('replay').map(s=>s.category),['completed'])
    assert.equal(by('replay')[0]!.receipt,by('delivery')[0]!.receipt)
    site.cutPipe()
    assert.deepEqual(await owner('task.revise',decision),{...saved,replayed:true})
    for(let i=0;i<50 && (await info()).telemetry!=='degraded';i++) await delay(10)
    const broken=await info()
    assert.equal(broken.telemetry,'degraded')
    assert.ok(broken.counts.dropped>0)
    await site.restart(true,false)
    const client=await connect(t,site,'a','mcp')
    assert.deepEqual(await client('task.revise',decision),{...saved,replayed:true})
    const off=await info()
    assert.equal(off.telemetry,'off')
    assert.equal(off.counts.replays,1)
    assert.equal(off.counts.committed,0)
    assert.equal(site.diagnostics(),'')
    verify()
    assert.equal(site.calls().length,1)
    console.log('pipe cut, restart without export',broken,off)
  })

test('S07 · same key across subjects and transports never conveys consent or permission to diagnose, execute or write',async t=>{
  const spans:Trace[]=[]
  const site=await fixture(t,{trace(s){spans.push(s)},agent:testAgent(async()=>({replacement:simulated}))})
  const owner=await connect(t,site,'a','http')
  await authorize(owner)
  const edit={...sample(site.db),instruction:casual}
  const issued=await owner('grant.issue',{...edit,permission:'request',helper:'writer',expiresAt:Date.now()+600000})
  success(issued)
  const grantId=issued.grantId
  const request=preview({...edit,grantId},'rewrite')
  const writers=await Promise.all(channels.map(channel=>connect(t,site,'writer',channel)))
  const forbidden={version:1,ok:false,error:'forbidden'}
  for (const channel of channels) {
    const other=await connect(t,site,'b',channel)
    assert.deepEqual(await other('task.revise',request),forbidden)
  }
  for (const writer of writers) {
    const response=await writer('task.revise',request)
    assert.ok(response.ok && response.status==='pending')
    assert.deepEqual(await writer('grant.decide',{grantId,approve:true}),forbidden)
  }
  assert.equal(spans.filter(s=>s.stage==='execute').length,0)
  success(await owner('grant.decide',{grantId,approve:true}))
  const decision=confirm(request,await writers[1]!('task.revise',request),undefined,'model')
  for (const writer of writers) {
    const response=await writer('task.revise',decision)
    assert.ok(response.ok && response.status==='pending')
  }
  success(await owner('grant.revoke',{grantId}))
  for (const writer of writers) {
    assert.deepEqual(await writer('task.revise',decision),forbidden)
    assert.deepEqual(await writer('revision.status',{grantId,taskId:edit.taskId,requestKey:edit.requestKey}),forbidden)
  }
  assert.equal(spans.filter(s=>s.stage==='execute').length,1)
  assert.equal(spans.filter(s=>s.stage==='delivery' || s.stage==='replay').length,0)
  assert.equal(new Set(spans.map(s=>s.correlation)).size,2)
  assert.equal(JSON.stringify(spans).includes(grantId),false)
  const read=await owner('task.read',{taskId:edit.taskId})
  success(read)
  assert.equal(read.history.length,5)
  console.log('three channels, distinct subject correlations',new Set(spans.map(s=>s.correlation)).size,
    'outcomes',spans.filter(s=>s.stage==='request').map(s=>s.category))
})

test('S07 · raw native stderr and an invalid credential stay private, unknown result never reruns',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'s07-PRIVATE_PATH-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const executable=join(dir,'double')
  writeFileSync(executable,`#!/bin/sh
exec /usr/bin/sandbox-exec -p '(version 1) (allow default) (deny network*)' /bin/sh -c '
  /bin/cat >/dev/null
  echo PRIVATE_STDERR >&2
  echo PRIVATE_THOUGHT
  exit 1'
`,{mode:0o700})
  const agent=nativeAgent(executable,'/usr/bin/false')
  assert.ok(agent)
  const spans:Trace[]=[]
  const site=await fixture(t,{agent,trace(s){spans.push(s)}})
  const owner=await connect(t,site,'a','http')
  success(await owner('agent.configure',{enabled:true,agentId:agent.id}))
  const request=preview({...sample(site.db),instruction:'PRIVATE_PROMPT'},'rewrite')
  const forged='a'.repeat(64)
  const malformed=await fetch(site.url+'/api/v1/task.revise',{method:'POST',body:'{}',
    headers:{Authorization:'Bearer PRIVATE_BAD_TOKEN','Content-Type':'application/json'}})
  assert.equal(malformed.status,401)
  const invalid=await fetch(site.url+'/api/v1/task.revise',{method:'POST',body:JSON.stringify(request),
    headers:{Authorization:'Bearer '+forged,'Content-Type':'application/json','traceparent':'00-'+'f'.repeat(32)+'-'+'f'.repeat(16)+'-01'}})
  assert.equal(invalid.status,401)
  const result=await owner('task.revise',request)
  assert.ok(result.ok && result.status==='unknown')
  assert.deepEqual(await owner('task.revise',request),result)
  const data=JSON.stringify([await invalid.json(),result,spans])
  for(const marker of ['PRIVATE_',site.dir,forged,'f'.repeat(32),credential(site,'a'),request.requestKey,'--system-prompt'])
    assert.ok(!data.includes(marker))
  assert.deepEqual(spans.filter(s=>s.stage==='process').map(s=>s.category),['unknown'])
  assert.equal(spans.filter(s=>s.stage==='auth' && s.category==='unauthenticated').length,2)
  assert.equal(spans.filter(s=>s.stage==='execute').length,1)
  assert.equal(spans.filter(s=>s.stage==='delivery').length,0)
  console.log('failed execution, sanitized',JSON.stringify(spans))
})

test('S07 · export off preserves lease audit, exact delivery and paused generation through restart',async t=>{
  let edit!:ReturnType<typeof sample>
  const site=await production(t,dir=>{
    initSite(dir)
    const {db}=openSite(dir)
    try { edit=sample(db) } finally { db.close() }
  })
  const owner=await enable(t,site)
  site.respond({replacement:simulated})
  const request=preview({...edit,instruction:casual},'rewrite')
  const decision=confirm(request,await owner('task.revise',request),simulated,'model')
  const saved=await owner('task.revise',decision)
  assert.ok(saved.ok && saved.status==='completed' && !saved.replayed)
  const journal=join(site.dir,'client.jsonl')
  writeFileSync(journal,JSON.stringify({...saved,bodyHash:digest(expected(simulated))}),{mode:0o600})
  const device=await owner('device.status')
  success(device)
  success(await owner('device.control',{deviceId:device.deviceId,expectedGeneration:device.generation,
    action:'pause',requestKey:'stop'}))
  const diag=async()=> (await fetch(site.url+'/api/v1/diagnostics',{
    headers:{Authorization:'Bearer '+credential(site,'a')}})).json()
  const off=await diag()
  assert.equal(off.execution,'paused')
  assert.equal(off.telemetry,'off')
  assert.equal(off.counts.executions,1)
  assert.equal(off.counts.committed,1)
  assert.equal(off.counts.dropped,0)
  assert.equal(site.diagnostics(),'')
  await site.restart(true,true)
  const cold=await connect(t,site,'a','cli')
  assert.equal((await diag()).execution,'paused')
  const reread=await cold('task.revise',decision)
  assert.deepEqual(reread,{...saved,replayed:true})
  const fresh=await cold('task.revise',{...request,expectedLatestVersionId:saved.versionId,requestKey:'attempt-2'})
  assert.deepEqual(fresh,{version:1,ok:false,error:'paused'})
  assert.equal(site.calls().length,1)
  assert.deepEqual(site.db.prepare('SELECT event FROM device_events WHERE call_id IS NOT NULL ORDER BY seq').all()
    .map(row=>row.event).filter(event=>event!=='renew'),['claim','launch','submitted'])
  const ledger=audit(site.db,journal)
  assert.equal(ledger.checked,1)
  assert.equal(ledger.jobs,1)
  assert.equal(ledger.unresolved,0)
  assert.ok(!site.diagnostics().includes('"stage":"process"'))
  console.log('export off, client receipt and persisted lease verified',off,ledger)
})
