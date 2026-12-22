import assert from 'node:assert/strict'
import { test } from 'node:test'
import { channels, connect, success } from './driver.ts'
import { enable, production } from './network-site.ts'

const excerpt = '小路经过山谷。'
const clarify = { version:1, ok:false, error:'clarify' }
const unchanged = { version:1, ok:true, status:'readonly', answer:'文字没有变化，未生成新版。请另选逐字替换并写出不同的新句。' }

async function selection(call: Awaited<ReturnType<typeof connect>>, requestKey: string) {
  const saved = await call('task.submit', { action:'save', title:'山路', text:excerpt+'途经两座桥。', requestKey:'draft-'+requestKey })
  success(saved)
  const { taskId, versionId } = saved
  const draft = await call('task.read', {taskId})
  success(draft)
  const { fileId, filename } = draft.files[0]!
  return { taskId, baseVersionId:versionId, expectedLatestVersionId:versionId, fileId, filename,
    start:0, end:excerpt.length, excerpt, instruction:'请调整这句', requestKey }
}

test('finished rewrite feedback survives consent changes and cold cross-channel retries without another call', async t => {
  const site = await production(t)
  const owner = await enable(t,site)
  const preview = {phase:'preview', mode:'rewrite'}
  const first = {...await selection(owner,'first'), ...preview}
  const second = {...await selection(owner,'second'), ...preview}
  site.respond({clarify:true})
  assert.deepEqual(await owner('task.revise',first),clarify)
  site.respond({replacement:excerpt})
  assert.deepEqual(await owner('task.revise',second),unchanged)
  const replay = async () => {
    for (const channel of channels) {
      const send = await connect(t,site,'a',channel)
      assert.deepEqual(await send('task.revise',first),clarify)
      assert.deepEqual(await send('task.revise',second),unchanged)
    }
    assert.equal(site.calls().length,2)
  }
  await replay()
  success(await owner('agent.configure',{enabled:false}))
  await replay()
  await enable(t,site)
  await replay()
  await site.restart()
  await replay()
  assert.deepEqual(await owner('task.revise',{...second,instruction:'其他要求'}),{version:1,ok:false,error:'conflict'})
  for (const {taskId,requestKey} of [first,second]) {
    assert.deepEqual(await owner('revision.status',{taskId,requestKey}),clarify)
    const draft = await owner('task.read',{taskId})
    success(draft)
    assert.equal(draft.history.length,1)
  }
  success(await owner('task.append',{taskId:first.taskId,baseVersionId:first.baseVersionId,
    expectedLatestVersionId:first.expectedLatestVersionId,text:'下雨了。',instruction:'补天气',requestKey:'advance'}))
  assert.deepEqual(await owner('task.revise',first),{version:1,ok:false,error:'stale'})
  assert.equal(site.calls().length,2)
})

test('delegated unchanged feedback remains private and requires the original active grant', async t => {
  const site = await production(t)
  const owner = await enable(t,site)
  const writer = await connect(t,site,'writer','http')
  const input = await selection(owner,'helper')
  const grant = await owner('grant.issue',{...input,permission:'revise',helper:'writer',expiresAt:Date.now()+120000})
  success(grant)
  const request = {...input,grantId:grant.grantId,phase:'preview',mode:'rewrite'}
  site.respond({replacement:excerpt})
  assert.deepEqual(await writer('task.revise',request),clarify)
  success(await owner('agent.configure',{enabled:false}))
  assert.deepEqual(await writer('task.revise',request),clarify)
  await enable(t,site)
  assert.deepEqual(await writer('task.revise',request),clarify)
  success(await owner('grant.revoke',{grantId:grant.grantId}))
  assert.deepEqual(await writer('task.revise',request),{version:1,ok:false,error:'forbidden'})
  assert.equal(site.calls().length,1)
})

test('earlier cancellation, supersession and consent loss while generating retain distinct outcomes', async t => {
  const site = await production(t)
  const owner = await enable(t,site)
  const preview = {phase:'preview',mode:'rewrite'}
  const cancelled = {...await selection(owner,'cancel'), ...preview}
  const displaced = {...await selection(owner,'prior'), ...preview}
  const pending = {...await selection(owner,'running'), ...preview}
  site.respond({replacement:excerpt})
  assert.deepEqual(await owner('task.revise',cancelled),unchanged)
  success(await owner('task.revise',{...cancelled,phase:'cancel'}))
  assert.deepEqual(await owner('task.revise',displaced),unchanged)
  site.respond({replacement:'小路绕过山谷。'})
  const replacement = await owner('task.revise',{...displaced,instruction:'换个说法',requestKey:'new'})
  assert(replacement.ok && replacement.status==='preview')
  site.respond({replacement:excerpt},750)
  const late = owner('task.revise',pending)
  await site.waitCount(4)
  success(await owner('agent.configure',{enabled:false}))
  assert.deepEqual(await late,{version:1,ok:false,error:'disconnected'})
  await enable(t,site)
  await site.restart()
  assert.deepEqual(await owner('task.revise',cancelled),clarify)
  assert.deepEqual(await owner('task.revise',displaced),{version:1,ok:false,error:'stale'})
  assert.deepEqual(await owner('task.revise',pending),{version:1,ok:false,error:'disconnected'})
  assert.equal(site.calls().length,4)
})
