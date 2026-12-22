import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { connect,credential,success } from './driver.ts'
import { extractRelease,serve } from './b043-legacy.ts'
import { casual,phrase } from './b03-fixture.ts'
import { select } from './selection.ts'

// Preserve a genuine cached result from the old producer. Supply only the old
// request identifier: there is no response injection or model in the new site.
test('older ready job · preview and deliver historical text without claiming a new agent',async t=>{
  const root=mkdtempSync(join(tmpdir(),'bc-ui-old-'))
  t.after(()=>rmSync(root,{recursive:true}))
  const release=extractRelease(root,7)
  const dir=join(root,'site')
  const old:typeof import('../src/site.ts')=await import(join(release,'src/site.ts'))
  old.initSite(dir)
  const parent=await serve(t,dir,undefined,release)
  const owner=await connect(t,parent,'a','http')
  const saved=await owner('task.submit',{action:'organize',text:'片头\n'+phrase,requestKey:'v1'})
  success(saved)
  const {taskId,versionId}=saved
  const draft=await owner('task.read',{taskId})
  success(draft)
  const original=draft.history[0].body
  const start=original.indexOf(phrase)
  assert(start>=0)
  const {fileId,filename}=draft.files[0]!
  const requestKey=randomUUID()
  const edit={taskId,requestKey,baseVersionId:versionId,expectedLatestVersionId:versionId,
    fileId,filename,start,end:start+phrase.length,excerpt:phrase,instruction:casual}
  parent.db.exec(`CREATE TEMP TRIGGER stop_delivery BEFORE INSERT ON receipts
    WHEN NEW.operation='revise' BEGIN SELECT RAISE(ABORT,'rollback'); END`)
  const fault=await owner('task.revise',edit)
  assert(!fault.ok&&fault.error==='unavailable')
  const job=parent.db.prepare('SELECT call_id,state,engine,replacement FROM revision_jobs').get()!
  assert.equal(job.state,'ready')
  assert.equal(job.engine,'builtin')
  await parent.close()
  const site=await serve(t,dir,undefined)
  const browser=await chromium.launch({channel:process.env.BC_BROWSER||'chrome'})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(5000)
  const press=(name:string)=>page.getByRole('button',{name,exact:true}).click()
  await page.goto(site.url)
  await page.getByLabel('开发登录码').fill(credential(site,'a'))
  await press('进入我的 Agent')
  await page.locator('nav [data-task]').first().click()
  await select(page,false,start,start+phrase.length)
  await press('回复')
  await press('改稿')
  await press('助手改写')
  await page.getByLabel('改稿要求',{exact:true}).fill(casual)
  // The previous client retained the old request key outside this new page.
  await page.evaluate(key=>{
    const next=crypto.randomUUID.bind(crypto)
    crypto.randomUUID=()=>{ crypto.randomUUID=next;return key }
  },requestKey)
  const sent=page.waitForResponse('**/task.revise')
  await press('预览改稿')
  const offer=await sent
  assert.deepEqual(offer.request().postDataJSON(),{...edit,mode:'rewrite',phase:'preview'})
  const data=await offer.json()
  assert.equal(data.engine,'builtin')
  assert.equal(data.replacement,job.replacement)
  await page.getByText(/历史内置改写/).waitFor()
  assert.equal(await page.getByLabel('替换后').textContent(),job.replacement)
  assert.equal(site.db.prepare('SELECT count(*) n FROM versions').get()!.n,1)
  await press('确认改稿')
  await page.getByText('基于 V1 只改选中处').waitFor()
  assert.equal(await page.locator('article pre').textContent(),original.slice(0,start)+job.replacement+original.slice(edit.end))
  assert.equal(site.db.prepare('SELECT count(*) n FROM agent_calls').get()!.n,0)
  assert.equal(site.db.prepare('SELECT call_id FROM revisions').get()?.call_id,job.call_id)
})
