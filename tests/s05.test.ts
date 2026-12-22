import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { request } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { failure, input, type Success } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'
import { digest } from '../src/site.ts'
import { channels, connect, credential, success } from './driver.ts'
import { enable, production } from './network-site.ts'
import { protocolSite } from './protocol-site.ts'

type Client = Awaited<ReturnType<typeof connect>>
type Device = Pick<Success<'device.status'>,'deviceId'|'generation'>
const organize = {action:'organize',text:'合成资料',requestKey:'organize'}
const output = {title:'初稿',body:'原句保留。'}
const ref = (d:Device,action:string)=>({deviceId:d.deviceId,expectedGeneration:d.generation,action,requestKey:randomUUID()})
async function status(client:Client) {
  const d = await client('device.status')
  success(d)
  return d
}
async function confirmed(client:Client) {
  for (let i=0;i<80;i++) {
    const d = await status(client)
    if (d.confirmedAt!==null) return d
    await delay(50)
  }
  assert.fail('no native adapter acknowledgement')
}

test('S05 · only the local owner controls one WAL device, crossing HTTP, CLI, stdio and cold restart',async t=>{
  const site = await production(t)
  const a = await enable(t,site)
  const peer = await site.peer()
  const b = await connect(t,peer,'a','http')
  const cli = await connect(t,peer,'a','cli')
  const mcp = await connect(t,site,'a','mcp')
  const first = await confirmed(a)
  assert.equal(first.state,'active')
  assert.equal(site.db.prepare('PRAGMA journal_mode').get()!.journal_mode,'wal')
  const pause = ref(first,'pause')
  for (const channel of channels) {
    for (const actor of ['b','writer'] as const) {
      const other = await connect(t,site,actor,channel)
      assert.deepEqual(await other('device.status'),failure('forbidden'))
      assert.deepEqual(await other('device.control',pause),failure('forbidden'))
      assert.deepEqual(await other('device.control',ref(first,'unbind')),failure('forbidden'))
    }
  }
  assert.deepEqual(Object.keys(input).filter(n=>n.startsWith('device.')).sort(),['device.control','device.status'])
  for (const extra of [{actor:'a'},{confirmed:true},{action:'confirm'},{credential:'x'},{action:'cancel'}])
    assert.deepEqual(await a('device.control',{...pause,...extra}),failure('invalid'))
  site.respond(output)
  const saved = await b('task.submit',organize)
  success(saved)
  const draft = await a('task.read',{taskId:saved.taskId})
  success(draft)
  const {fileId,filename} = draft.files[0]!
  const edit = {taskId:saved.taskId,baseVersionId:saved.versionId,expectedLatestVersionId:saved.versionId,
    fileId,filename,start:0,end:2,excerpt:'原句',instruction:'试改',phase:'preview',mode:'rewrite',requestKey:'edit'}
  site.respond({replacement:'新句'})
  const preview = await b('task.revise',edit)
  assert(preview.ok && preview.status==='preview')
  const receipt = await cli('device.control',pause)
  success(receipt)
  assert.equal(receipt.generation,first.generation+1)
  assert.deepEqual(await mcp('device.control',pause),receipt)
  assert.deepEqual(await b('device.control',{...pause,action:'unbind'}),failure('conflict'))
  assert.deepEqual(await a('device.control',ref(first,'unbind')),failure('stale'))
  const denied = failure('paused')
  const other = await connect(t,peer,'b','http')
  const info = await other('agent.info')
  assert(info.ok && info.agentId)
  success(await other('agent.configure',{enabled:true,agentId:info.agentId}))
  assert.deepEqual(await other('task.submit',organize),denied)
  assert.deepEqual(await b('task.revise',{...edit,requestKey:'paused'}),denied)
  assert.deepEqual(await mcp('task.submit',{...organize,requestKey:'paused'}),denied)
  assert.deepEqual(await cli('task.submit',organize),saved)
  assert.equal(site.calls().length,2)
  assert.equal(site.db.prepare('SELECT count(*) n FROM device_leases').get()!.n,2)
  const paused = await confirmed(b)
  assert.equal(paused.state,'paused')
  assert.equal(paused.acceptedAt,receipt.acceptedAt)
  await site.restart(false)
  const cold = await connect(t,site,'a','http')
  assert.deepEqual(await status(cold),paused)
  assert.deepEqual(await cold('device.control',pause),receipt)
  const resume = await cold('device.control',ref(paused,'resume'))
  success(resume)
  assert.equal(resume.generation,paused.generation+1)
  assert.deepEqual(await b('task.revise',{...edit,phase:'confirm',previewId:preview.previewId}),failure('stale'))
  assert.deepEqual(await b('revision.status',{taskId:edit.taskId,requestKey:edit.requestKey}),failure('stale'))
  const fresh = await b('task.revise',{...edit,requestKey:'paused'})
  assert(fresh.ok && fresh.status==='preview')
  const keyFile = (device:Device)=>join(site.dir,'device-'+device.deviceId+'.token')
  const oldKey = readFileSync(keyFile(resume))
  const unbound = await cli('device.control',ref(resume,'unbind'))
  success(unbound)
  assert.deepEqual(await b('task.submit',{...organize,requestKey:'new'}),failure('unbound'))
  assert.deepEqual(await b('device.control',ref(unbound,'resume')),failure('conflict'))
  const bound = await b('device.control',ref(unbound,'bind'))
  success(bound)
  assert.notEqual(bound.deviceId,first.deviceId)
  assert.equal(bound.state,'paused')
  const newKey = readFileSync(keyFile(bound))
  assert(!oldKey.equals(newKey))
  writeFileSync(keyFile(bound),oldKey)
  assert.deepEqual(await b('device.control',ref(bound,'resume')),failure('disconnected'))
  writeFileSync(keyFile(bound),newKey)
  const active = await b('device.control',ref(bound,'resume'))
  success(active)
  assert.deepEqual(await b('device.control',pause),receipt)
  assert.equal((await status(cold)).state,'active')
  assert.deepEqual(await b('task.read',{taskId:saved.taskId}),draft)
  site.respond(output)
  success(await b('task.submit',{...organize,requestKey:'new'}))
  const generations = site.db.prepare("SELECT generation FROM device_events WHERE event='launch' ORDER BY seq").all()
  assert.deepEqual(generations.map(r=>r.generation),[1,1,resume.generation,active.generation])
  console.log('A/B',site.url,peer.url,'launch generations',generations,'native inputs',site.calls().length)
})

test('S05-R01 · A commits before the final byte of two pending requests on B, before acknowledgement',async t=>{
  const site = await production(t)
  const initial = await enable(t,site)
  const save = {action:'save',title:'本机',text:output.body,requestKey:'save'}
  const saved = await initial('task.submit',save)
  success(saved)
  const draft = await initial('task.read',{taskId:saved.taskId})
  success(draft)
  const {fileId,filename} = draft.files[0]!
  const edit = {taskId:saved.taskId,baseVersionId:saved.versionId,expectedLatestVersionId:saved.versionId,
    fileId,filename,start:0,end:2,excerpt:'原句',instruction:'试改',phase:'preview',mode:'rewrite',requestKey:'edit'}
  // Only B can acknowledge. Open both requests there, synchronize to an
  // adapter observation, then change state before their bodies are complete.
  await site.restart(false)
  const a = await connect(t,site,'a','http')
  const requestPause = ref(await status(a),'pause')
  const lost = await fetch(site.url+'/api/v1/device.control',{method:'POST',body:JSON.stringify(requestPause),
    headers:{Authorization:'Bearer '+credential(site,'a'),'Content-Type':'application/json'}})
  assert.equal(lost.status,200)
  await lost.body!.cancel()
  const paused = await (await connect(t,site,'a','cli'))('device.control',requestPause)
  success(paused)
  const receipts = site.db.prepare('SELECT receipt FROM device_events WHERE request_key=?').all(requestPause.requestKey)
  assert.deepEqual(receipts.map(r=>r.receipt),[paused.receiptId])
  success(await a('device.control',ref(paused,'resume')))
  const peer = await site.peer()
  const b = await connect(t,peer,'a','http')
  async function hold(name:string,body:object) {
    const bytes = Buffer.from(JSON.stringify(body))
    const req = request(peer.url+'/api/v1/'+name,{method:'POST',signal:AbortSignal.timeout(12000),
      headers:{Authorization:'Bearer '+credential(peer,'a'),'Content-Type':'application/json',
        'Content-Length':bytes.length,Expect:'100-continue'}})
    const ready = once(req,'continue')
    req.write(bytes.subarray(0,-1))
    await ready
    return async()=>{
      const reply = once(req,'response')
      req.end(bytes.subarray(-1))
      const [res] = await reply
      let raw = ''
      for await (const part of res) raw+=part
      assert.equal(res.statusCode,409)
      assert.deepEqual(JSON.parse(raw),failure('paused'))
    }
  }
  const release = await Promise.all([hold('task.submit',organize),hold('task.revise',edit)])
  const before = await confirmed(a)
  try {
    const receipt = await a('device.control',ref(before,'pause'))
    success(receipt)
    const state = await status(a)
    assert.equal(state.generation,receipt.generation)
    assert.equal(state.confirmedAt,null)
  } finally { await Promise.all(release.map(send=>send())) }
  assert.deepEqual(site.calls(),[])
  for (const table of ['device_leases','agent_calls','revision_jobs'])
    assert.equal(site.db.prepare('SELECT count(*) n FROM '+table).get()!.n,0,table)
  assert.deepEqual(await b('task.read',{taskId:saved.taskId}),draft)
  success(await b('task.submit',{...save,requestKey:'local'}))
  const after = await confirmed(b)
  assert.equal(after.state,'paused')
  console.log('before ack, no launches on B',site.url,peer.url,site.db.prepare('SELECT seq,generation,event FROM device_events ORDER BY seq').all())
})

test('S05-R01 · pause and cancellation are separate actions while the actual child is waiting',async t=>{
  const site = await production(t)
  const owner = await enable(t,site)
  const peer = await connect(t,await site.peer(),'a','http')
  site.respond(output,9000)
  const response = peer('task.submit',organize)
  await site.waitCount(1)
  await delay(2450)
  const before = await status(owner)
  assert.equal(before.inFlight,1)
  const job = before.calls[0]!
  const lease = site.db.prepare('SELECT claimed,expires FROM device_leases').get()!
  assert(Number(lease.expires)-Number(lease.claimed)>6000)
  const pause = await owner('device.control',ref(before,'pause'))
  success(pause)
  const pending = await confirmed(peer)
  assert.equal(pending.cancelled,0)
  assert.equal(pending.inFlight,1)
  assert.equal(site.db.prepare('SELECT state FROM agent_calls').get()!.state,'processing')
  const cancel = {...ref(pending,'cancel'),callId:job.callId}
  const receipt = await owner('device.control',cancel)
  success(receipt)
  assert.equal(receipt.generation,pause.generation)
  assert.deepEqual(await peer('device.control',cancel),receipt)
  assert(!(await response).ok)
  const finished = await status(owner)
  assert.equal(finished.inFlight,0)
  assert.equal(finished.latest?.outcome,'discarded')
  assert.deepEqual(await peer('task.submit',organize),failure('stale'))
  assert.equal(site.db.prepare('SELECT count(*) n FROM receipts').get()!.n,0)
  assert.equal(site.calls().length,1)
  console.log('lease and control order',site.db.prepare('SELECT seq,event,generation,reason FROM device_events ORDER BY seq').all())
})

for (const fault of ['expired','logout','grant','token','generation','epoch','pause'] as const)
  test('S05 · actual heartbeat and delayed submission reject '+fault,async t=>{
    t.mock.timers.enable({apis:['Date','setInterval'],now:Date.now()})
    const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
    const site = await protocolSite(t,async()=>{entered.resolve();await release.promise;return output})
    const owner = await connect(t,site,'a','http')
    const session = randomBytes(32).toString('hex')
    success(await owner('session.open',{sessionDigest:digest(session)}))
    const writer = await connect(t,site,'writer','http')
    const grant = await owner('grant.issue',{permission:'submit',helper:'writer',expiresAt:Date.now()+60000,
      requestKey:organize.requestKey,text:organize.text})
    success(grant)
    const data = {...organize,grantId:grant.grantId,taskId:grant.taskId}
    const pending = fault==='grant' ? writer('task.submit',data) : call('task.submit',organize,session,site.url)
    await Promise.race([entered.promise,pending.then(()=>assert.fail('no executor input'))])
    try {
      t.mock.timers.tick(2300)
      const prior = site.db.prepare('SELECT expires FROM device_leases').get()!.expires
      assert.equal(site.db.prepare("SELECT count(*) n FROM device_events WHERE event='renew'").get()!.n,1)
      if (fault==='logout') success(await call('session.logout',{},session,site.url))
      if (fault==='grant') success(await owner('grant.revoke',{grantId:grant.grantId}))
      if (fault==='epoch') site.db.exec('UPDATE agent_calls SET epoch=epoch+1')
      if (fault==='token') site.db.exec("UPDATE device_leases SET token_digest='other'")
      if (fault==='generation') site.db.exec('UPDATE device_leases SET generation=generation+1')
      if (fault==='pause') success(await owner('device.control',ref(await status(owner),'pause')))
      t.mock.timers.tick(fault==='expired'?86400000:2400)
      assert.equal(site.db.prepare('SELECT expires FROM device_leases').get()!.expires,prior)
      assert.equal(site.db.prepare("SELECT count(*) n FROM device_events WHERE event='renew-denied'").get()!.n,1)
      assert.equal((await status(owner)).confirmedAt,null,'diagnostic reads cannot confirm a control')
    } finally {release.resolve()}
    const result = await pending
    assert(!result.ok)
    assert.equal(site.calls.length,1)
    assert.equal(site.db.prepare('SELECT count(*) n FROM receipts').get()!.n,0)
    assert.equal(site.db.prepare('SELECT count(*) n FROM agent_calls WHERE proposal IS NOT NULL').get()!.n,0)
    console.log(fault,'late submission',result.error)
  })
