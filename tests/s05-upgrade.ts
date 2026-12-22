import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { serve, unpackRelease } from './b043-legacy.ts'
import { authorize, testAgent } from './b03-agent.ts'
import { connect, success } from './driver.ts'
import { ledger, storage } from './wal-legacy-storage.ts'

const source = '98e7166a190db83f119c0b7f0bfc030d76882893'
test('S05 · schema 9 WAL upgrade, frozen control history and isolated rollback reader',async t=>{
  const root = mkdtempSync(join(tmpdir(),'bc-s05-upgrade-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  unpackRelease(root,source)
  symlinkSync(resolve('node_modules'),join(root,'node_modules'),'dir')
  const old:typeof import('../src/site.ts') = await import(join(root,'src/site.ts'))
  const dir = join(root,'site')
  old.initSite(dir)
  const agent = testAgent(async()=>({body:'缩短'}))
  const legacy = await serve(t,dir,undefined,root,agent)
  const a = await connect(t,legacy,'a','http')
  await authorize(a)
  const saved = await a('task.submit',{action:'save',title:'测试',text:'合成稿件原文',requestKey:'save'})
  success(saved)
  const {taskId, versionId} = saved
  const history = await a('task.read',{taskId})
  const req = {phase:'preview',taskId,versionId,instruction:'压缩',requestKey:'preview'}
  const preview = await a('task.shorten',req)
  assert(preview.ok && preview.status==='preview')
  await legacy.close()
  const before = ledger(dir)
  assert.deepEqual(storage(dir),{schema:9,mode:'wal'})

  const next = await serve(t,dir,undefined,process.cwd(),testAgent(async()=>assert.fail('unexpected execution')))
  const now = await connect(t,next,'a','http')
  assert.deepEqual(storage(dir),{schema:10,mode:'wal'})
  const after = ledger(dir)
  for (const [name,hash] of Object.entries(before.hashes)) assert.equal(after.hashes[name],hash,name)
  assert.deepEqual(await now('task.shorten',req),preview)
  const d = await now('device.status')
  success(d)
  const pause = {deviceId:d.deviceId,action:'pause',expectedGeneration:d.generation,requestKey:'rollback'}
  const receipt = await now('device.control',pause)
  success(receipt)
  const frozen = await now('device.status')
  assert(frozen.ok && frozen.state==='paused' && frozen.inFlight===0 && frozen.confirmedAt===null)
  await next.close()
  assert.throws(()=>old.openSite(dir),/Incompatible site/)
  const paused = ledger(dir)
  const snapshots = readdirSync(dir).filter(s=>s.startsWith('before-s05-'))
  assert.equal(snapshots.length,1)
  const restored = join(root,'restore')
  mkdirSync(restored,{mode:0o700})
  for (const file of ['site.id','a.token','b.token','writer.token','reader.token','none.token'])
    copyFileSync(join(dir,file),join(restored,file))
  copyFileSync(join(dir,snapshots[0]!),join(restored,'site.sqlite'))
  assert.deepEqual(ledger(restored),before)
  const reader = await serve(t,restored,undefined,root)
  const read = await connect(t,reader,'a','http')
  assert.deepEqual(await read('task.read',{taskId}),history)
  await reader.close()
  assert.deepEqual(ledger(dir),paused)

  const cold = await serve(t,dir,undefined,process.cwd(),agent)
  const owner = await connect(t,cold,'a','cli')
  assert.deepEqual(await owner('device.status'),frozen)
  assert.deepEqual(await owner('device.control',pause),receipt)
  assert.deepEqual(await owner('task.shorten',{...req,phase:'confirm',previewId:preview.previewId}),failure('stale'))
  assert.deepEqual(await owner('task.read',{taskId}),history)
  assert.deepEqual(ledger(dir),paused)
  assert.equal(readdirSync(dir).filter(s=>s.startsWith('before-s05-')).length,1)
  console.log('9 → 10, all legacy hashes stable, original DB paused, isolated v9 rollback matches, snapshots',snapshots.length)
})
