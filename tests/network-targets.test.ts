import assert from 'node:assert/strict'
import { test } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { channels, connect, success } from './driver.ts'
import { enable, production } from './network-site.ts'
import { protocolSite } from './protocol-site.ts'
import { example } from './b043-fixture.ts'

for (const channel of channels) test('S14 · ' + channel + ' · explicit directory is bounded, no guess, no delivery',async t=>{
  let output:unknown
  const site=await protocolSite(t,()=>output)
  const a=example(site.db,site.dir)
  const second=example(site.db,site.dir,'a',1)
  const other=example(site.db,site.dir,'b')
  const call=await connect(t,site,'a',channel)
  const helper=await connect(t,site,'writer',channel)
  const targets=[a,second].map(x=>({taskId:x.taskId,versionId:x.ask.versionId}))
  const instruction='上回的宣传片，倒数第二稿先留作定稿'
  const ask={instruction,requestKey:'suggest',targets}
  const facts=()=>['versions','messages','receipts','draft_actions','reviews','revision_jobs','revision_previews']
    .map(table=>site.db.prepare('SELECT count(*) n FROM '+table).get()!.n)
  const before=facts()
  assert.deepEqual(await helper('task.choose',ask),failure('forbidden'))
  assert.deepEqual(await call('task.choose',{...ask,targets:[targets[0],{taskId:other.taskId,versionId:other.ask.versionId}]}),failure('forbidden'))
  assert.deepEqual(await call('task.choose',{...ask,targets:[targets[0],targets[0]]}),failure('invalid'))
  assert.equal(site.calls.length,0)
  const choices=[{index:1,number:2,action:'finalize'},{index:0,number:2,action:'finalize'}]
  output={choices}
  const proposed=await call('task.choose',ask)
  assert(proposed.ok && proposed.suggestions?.length===2)
  assert.deepEqual(proposed.suggestions.map(({index,number,action})=>({index,number,action})),choices)
  assert.deepEqual(proposed.suggestions.map(x=>x.taskId),[second.taskId,a.taskId])
  assert.deepEqual(await call('task.choose',ask),proposed)
  assert.deepEqual(site.calls,[{operation:'choose',instruction,tasks:targets.map(()=>({title:'宣传片口播',latest:3}))}])
  assert.deepEqual(await call('task.choose',{...ask,instruction:'另一项要求'}),failure('conflict'))
  for (const [i,bad] of [{clarify:true},{choices:[]},{choices:[{index:2,number:1,action:'open'}]},
    {choices:[{index:0,number:4,action:'open'}]}, {choices:[...choices,choices[0]]},
    {choices:[{index:0,number:1,action:'approve'}]}].entries()) {
    output=bad
    const rejected={...ask,requestKey:'bad-'+i}
    assert.deepEqual(await call('task.choose',rejected),failure('clarify'))
    assert.deepEqual(await call('task.choose',rejected),failure('clarify'))
    assert.equal(site.calls.length,i+2)
  }
  assert.deepEqual(facts(),before)
})

test('S14 · official CLI and MCP, an old directory cannot be used after a head changes',async t=>{
  const site=await production(t)
  const owner=await enable(t,site)
  const cli=await connect(t,site,'a','cli')
  const mcp=await connect(t,site,'a','mcp')
  const draft=await owner('task.submit',{action:'save',title:'周一时刻表',text:'仅存本机',requestKey:'one'})
  success(draft)
  const {taskId,versionId}=draft
  const ask={targets:[{taskId,versionId}],instruction:'给周一那篇补条说明',requestKey:'find'}
  site.respond({choices:[{index:0,number:1,action:'note'}]},700)
  const pending=cli('task.choose',ask)
  await site.waitCount(1)
  success(await owner('task.append',{taskId,baseVersionId:versionId,expectedLatestVersionId:versionId,
    text:'本地追加',instruction:'原样追加',requestKey:'more'}))
  assert.deepEqual(await pending,failure('stale'))
  assert.deepEqual(await mcp('task.choose',ask),failure('stale'))
  assert.deepEqual(site.calls(),[{operation:'choose',instruction:ask.instruction,tasks:[{title:'周一时刻表',latest:1}]}])
  assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()?.n,2)
  assert.equal(site.db.prepare('SELECT count(*) n FROM agent_calls WHERE proposal IS NOT NULL').get()?.n,0)
})
