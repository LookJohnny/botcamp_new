import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Trace } from '../src/telemetry.ts'
import { authorize, literal, testAgent } from './b03-agent.ts'
import { casual, sample, simulated } from './b03-fixture.ts'
import { preview } from './confirm.ts'
import { connect, success } from './driver.ts'
import { fixture } from './fixture.ts'

test('S07 · distinguish a retrieved proposal from a literal preview even if neither executes again',async t=>{
  const spans:Trace[]=[]
  const site=await fixture(t,{trace(s){spans.push(s)},agent:testAgent(async()=>({replacement:simulated}))})
  const owner=await connect(t,site,'a','http')
  await authorize(owner)
  const request=preview({...sample(site.db),instruction:casual},'rewrite')
  const shown=await owner('task.revise',request)
  assert.ok(shown.ok && shown.status==='preview')
  assert.deepEqual(await owner('task.revise',request),shown)
  const direct=await owner('task.revise',preview(literal(sample(site.db)),'replace'))
  assert.ok(direct.ok && direct.status==='preview')
  const roots=spans.filter(s=>s.stage==='request')
  console.log('preview origins',roots)
  assert.deepEqual(roots.map(s=>s.source),['generated','cached','literal'])
  assert.ok(roots[0]!.call && roots[0]!.call===roots[1]!.call)
  assert.equal(roots[2]!.call,undefined)
  assert.equal(spans.filter(s=>s.stage==='execute').length,1)
})

for (const where of ['before launch','in flight']) test('S07 · pause '+where+' reports the discarded lease and no delivery',async t=>{
  const spans:Trace[]=[]
  const running=Promise.withResolvers<void>()
  const release=Promise.withResolvers<void>()
  const site=await fixture(t,{trace(s){spans.push(s)},agent:testAgent(async()=>{
    running.resolve()
    await release.promise
    return {replacement:simulated}
  })})
  const owner=await connect(t,site,'a','http')
  await authorize(owner)
  const before=where==='before launch'
  const request=preview({...sample(site.db),instruction:casual},'rewrite')
  if (before) {
    // Deterministic cut between the committed reservation and the launch gate.
    site.db.exec(`CREATE TEMP TRIGGER pause_on_claim AFTER INSERT ON device_events WHEN NEW.event='claim'
      BEGIN UPDATE local_device SET state='paused',generation=generation+1; END`)
    release.resolve()
  }
  const pending=owner('task.revise',request)
  if (!before) {
    await running.promise
    const device=await owner('device.status')
    success(device)
    try {
      success(await owner('device.control',{deviceId:device.deviceId,expectedGeneration:device.generation,
        action:'pause',requestKey:'pause'}))
    } finally { release.resolve() }
  }
  assert.deepEqual(await pending,{version:1,ok:false,error:'paused'})
  const row=site.db.prepare('SELECT launched,outcome FROM device_leases').get()!
  assert.equal(row.launched===null,before)
  assert.equal(row.outcome,'discarded')
  assert.equal(spans.filter(s=>s.stage==='execute').length,before?0:1)
  assert.equal(spans.filter(s=>s.stage==='delivery').length,0)
  assert.equal(spans.find(s=>s.stage==='request')!.category,'paused')
  assert.equal(spans.find(s=>s.stage===(before?'handoff':'settle'))!.category,'paused')
  console.log(where,spans.map(s=>[s.stage,s.category]))
  assert.deepEqual(spans.filter(s=>s.stage==='lease').map(s=>s.category),['discarded'])
})
