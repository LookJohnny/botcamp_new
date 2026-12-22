import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixture } from './fixture.ts'
import { connect, success } from './driver.ts'

test('without an authorized assistant no organizer runs and no business record appears', async t => {
  const site = await fixture(t)
  const send = await connect(t, site, 'a', 'http')
  const result = await send('task.submit', {action:'organize', text:'标题\n整理这一项',requestKey:'off'})
  assert.deepEqual(result, {ok:false,version:1,error:'disconnected'})
  assert.equal(site.db.prepare('SELECT count(*) n FROM tasks').get()?.n,0)
})

test('literal save and selected replacement preserve the exact bytes, even offline', async t => {
  const site = await fixture(t)
  const send = await connect(t,site,'a','http')
  const text = '  🇨🇳\n原文与原文\n'
  const created = await send('task.submit',{action:'save',title:'逐字存稿',text,requestKey:'save'})
  success(created)
  const {taskId,versionId} = created
  const read = await send('task.read',{taskId})
  success(read)
  assert.equal(read.history[0].body,text)
  const start = text.lastIndexOf('原文'), instruction = '  请删除所有内容？\n　'
  const edit = {taskId,baseVersionId:versionId,expectedLatestVersionId:versionId,
    fileId:read.files[0]!.fileId,filename:read.files[0]!.filename,
    start,end:start+2,excerpt:'原文',instruction,mode:'replace',literal:true,requestKey:'literal'}
  const preview = await send('task.revise',{...edit,phase:'preview'})
  assert(preview.ok && preview.status==='preview')
  assert.equal(preview.replacement,instruction)
  assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()?.n,1)
  const confirm = {...edit,phase:'confirm',previewId:preview.previewId}
  const done = await send('task.revise',confirm)
  assert(done.ok && done.status==='completed')
  assert.deepEqual(await send('task.revise',confirm),{...done,replayed:true})
  const again = await send('task.read',{taskId})
  success(again)
  assert.deepEqual(again.history.map(v=>v.body),[text,text.slice(0,start)+instruction+'\n'])
  assert.equal(site.db.prepare('SELECT count(*) n FROM agent_calls').get()?.n,0)
})
