import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { digest } from '../src/site.ts'
import type { Trace } from '../src/telemetry.ts'
import { connect, credential, success } from './driver.ts'
import { production } from './network-site.ts'
import { select } from './selection.ts'

for (const width of [1440,375]) test('S07 · 我的 Agent · 确认中断后按原请求重试 '+width,{timeout:45000},async t=>{
  const site=await production(t,undefined,true)
  const browser=await chromium.launch({channel:process.env.BC_BROWSER || 'chrome'})
  t.after(()=>browser.close())
  const touch=width===375
  const page=await browser.newPage({viewport:{width,height:touch?812:900},isMobile:touch,hasTouch:touch})
  page.setDefaultTimeout(8000)
  const press=(name:string)=>{
    const button=page.getByRole('button',{name,exact:true})
    return touch?button.tap():button.click()
  }
  const capture=async(label:string)=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    if (process.env.BC_EVIDENCE) {
      const folder=join(process.env.BC_EVIDENCE,'s07',String(width))
      mkdirSync(folder,{recursive:true})
      await page.screenshot({path:join(folder,label+'.png')})
    }
  }
  const issues:string[]=[]
  page.on('pageerror',e=>issues.push(e.name))
  await page.route('**/*',route=>new URL(route.request().url()).origin===site.url?route.continue():route.abort())
  await page.goto(site.url)
  await page.getByLabel('开发登录码').fill(credential(site,'a'))
  await press('进入我的 Agent')
  await page.getByLabel('私聊内容').fill('清晨 / 清晨')
  await page.getByLabel('稿件标题').fill('山中书店')
  await press('助手设置')
  await press('授权并启用 Claude Code')
  await page.getByRole('button',{name:'停用助手',exact:true}).waitFor()
  await press('关闭设置')
  await press('原样保存')
  await page.locator('article .selectable').waitFor()
  await select(page,touch,5,7)
  await press('回复')
  await press('改稿')
  await press('助手改写')
  const instruction='把第二处换个说法，带一点光线。'
  await page.getByLabel('改稿要求',{exact:true}).fill(instruction)
  site.respond({replacement:'晨光初现'})
  const prepared=page.waitForResponse('**/task.revise')
  await press('预览改稿')
  const request=(await prepared).request().postDataJSON()
  assert.equal(request.phase,'preview')
  assert.equal(await page.getByLabel('替换后').textContent(),'晨光初现')
  await capture('preview')
  const editor=new DatabaseSync(join(site.dir,'site.sqlite'),{timeout:5000})
  t.after(()=>editor.close())
  editor.exec(`CREATE TRIGGER interrupt BEFORE INSERT ON receipts
    WHEN NEW.operation='revise' BEGIN SELECT RAISE(ABORT,'PRIVATE_TRANSACTION_FAILURE'); END`)
  const first=page.waitForResponse('**/task.revise')
  await press('确认改稿')
  const failed=await first
  assert.equal(failed.status(),503)
  const confirmation=failed.request().postDataJSON()
  assert.equal(confirmation.phase,'confirm')
  assert.equal(confirmation.requestKey,request.requestKey)
  await page.getByRole('button',{name:'原请求重试'}).waitFor()
  assert.equal(await page.getByLabel('改稿要求',{exact:true}).inputValue(),instruction)
  assert.equal(await page.locator('article pre').textContent(),'清晨 / 清晨')
  await capture('interrupted')
  const count=()=>site.db.prepare(`SELECT (SELECT count(*) FROM versions) versions,
    (SELECT count(*) FROM receipts WHERE operation='revise') receipts,
    (SELECT count(*) FROM revision_previews) previews`).get()
  assert.deepEqual({...count()},{versions:1,receipts:0,previews:1})
  editor.exec('DROP TRIGGER interrupt')
  const checked=page.waitForResponse('**/revision.status')
  const retry=page.waitForResponse('**/task.revise')
  await press('原请求重试')
  assert.equal((await (await checked).json()).status,'ready')
  const delivered=await retry
  assert.deepEqual(delivered.request().postDataJSON(),confirmation)
  const receipt=await delivered.json()
  assert.equal(receipt.replayed,false)
  await page.getByRole('button',{name:'查看 V2',exact:true}).waitFor()
  assert.equal(await page.locator('article pre').textContent(),'清晨 / 晨光初现')
  assert.equal(await page.locator('article').getAttribute('data-receipt'),receipt.receiptId)
  await capture('delivered')
  assert.deepEqual({...count()},{versions:2,receipts:1,previews:0})
  const observer=await connect(t,site,'a','mcp')
  const read=await observer('task.read',{taskId:request.taskId})
  success(read)
  assert.equal(read.history.length,2)
  assert.equal(read.history[1]!.receiptId,receipt.receiptId)
  assert.equal(read.history[1]!.body,'清晨 / 晨光初现')
  assert.deepEqual(site.calls(),[{operation:'rewrite',excerpt:'清晨',instruction}])
  const raw=site.diagnostics()
  for(const marker of [instruction,'清晨','晨光初现',credential(site,'a'),request.requestKey,confirmation.previewId,
    receipt.receiptId,site.dir,'PRIVATE_TRANSACTION_FAILURE']) assert.ok(!raw.includes(marker))
  const spans=raw.trim().split('\n').map(line=>JSON.parse(line) as Trace)
  assert.equal(new Set(spans.map(s=>s.correlation)).size,1)
  assert.deepEqual(spans.filter(s=>s.stage==='request').map(s=>s.phase),['preview','confirm','status','confirm'])
  const deliveries=spans.filter(s=>s.stage==='delivery')
  assert.deepEqual(deliveries.map(s=>s.category),['rolled_back','committed'])
  assert.equal(deliveries[1]!.receipt,digest(receipt.receiptId).slice(0,24))
  assert.equal(spans.filter(s=>s.stage==='process').length,1)
  assert.deepEqual(issues,[])
  console.log('Chrome',browser.version(),width,'touch emulation',touch,'WAL',count(),'spans',raw)
})
