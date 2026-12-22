import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { connect, credential } from './driver.ts'
import { production } from './network-site.ts'

for (const width of [1440,375]) test('S05 · settings from an empty account · '+width,{timeout:45000},async t=>{
  const site = await production(t)
  const browser = await chromium.launch({channel:process.env.BC_BROWSER || 'chrome'})
  t.after(()=>browser.close())
  const touch = width===375
  const page = await browser.newPage({viewport:{width,height:touch?812:900},isMobile:touch,hasTouch:touch})
  page.setDefaultTimeout(8000)
  const issues:string[]=[]
  page.on('pageerror',error=>issues.push(error.name))
  let origin = site.url
  await page.route('**/*',route=>{
    if (new URL(route.request().url()).origin===origin) return route.continue()
    issues.push('external request')
    return route.abort()
  })
  const button = (name:string)=>page.getByRole('button',{name,exact:true})
  const press = (name:string)=>touch ? button(name).tap() : button(name).click()
  const field = page.getByLabel('私聊内容')
  const dialog = page.getByRole('dialog',{name:'助手设置'})
  const panel = dialog.getByRole('region',{name:'本机设备'})
  const data = ()=>site.db.prepare('SELECT generation,state,confirmed FROM local_device').get()!
  async function login(url:string,actor:'a'|'b'='a') {
    origin=url
    await page.goto(url)
    await page.getByLabel('开发登录码').fill(credential(site,actor))
    await press('进入我的 Agent')
    await field.waitFor()
  }
  async function record(step:string) {
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth))
    const current=await panel.innerText()
    assert.doesNotMatch(current,/强杀|程序已终止|进程已终止/)
    console.log(width,step,data(),current.replaceAll('\n',' '))
    if (process.env.BC_EVIDENCE) {
      const dir=join(process.env.BC_EVIDENCE,'s05')
      mkdirSync(dir,{recursive:true})
      await page.screenshot({path:join(dir,width+'-'+step+'.png')})
    }
  }
  async function control(name:string) {
    const receipt=page.waitForResponse('**/device.control')
    await press(name)
    const response=await receipt
    assert.equal(response.status(),200)
    const {generation}=await response.json()
    await panel.getByText(new RegExp('第 '+generation+' 代 · [0-9a-f]{8}')).waitFor()
    assert.equal(data().generation,generation)
  }
  await login(site.url)
  await press('助手设置')
  await button('暂停本机').waitFor()
  await dialog.getByText('Claude Code · 未授权').waitFor()
  await record('empty')
  await press('授权并启用 Claude Code')
  await button('停用助手').waitFor()
  await press('关闭设置')

  // Remove every adapter. Read-only settings and an online site alone must
  // never produce acknowledgement, even across multiple refresh intervals.
  await page.goto('about:blank')
  await site.restart(false)
  await login(site.url)
  await press('助手设置')
  await control('暂停本机')
  await panel.getByText(/站点已受理/).waitFor()
  await panel.getByText('等待设备确认').waitFor()
  await page.waitForTimeout(1650)
  await press('刷新设备状态')
  assert.equal(data().confirmed,null)
  assert.equal(data().state,'paused')
  assert.doesNotMatch(await panel.innerText(),/设备已确认/)
  await record('pending')
  const peer = await site.peer()
  await panel.getByText(/设备已确认/).waitFor()
  assert(data().confirmed)
  await record('confirmed')
  await login(peer.url)
  await field.fill('未派发时保留这段原文')
  await press('整理成稿')
  await page.getByRole('alert').filter({hasText:'本机已暂停'}).waitFor()
  assert.equal(await field.inputValue(),'未派发时保留这段原文')
  assert.deepEqual(site.calls(),[])
  await press('助手设置')
  await control('恢复派发')
  await press('关闭设置')
  site.respond({title:'合成稿',body:'合成结果'})
  await press('重试整理')
  await page.locator('article pre').waitFor()
  assert.equal(await page.locator('article pre').textContent(),'合成结果')
  await press('← 返回私聊')
  const other = await connect(t,peer,'a','http')
  site.respond({title:'在途',body:'不交付'},12000)
  const waiting = other('task.submit',{action:'organize',text:'在途原文',requestKey:'delayed'})
  await site.waitCount(2)
  await press('助手设置')
  await button('取消在途工作').waitFor()
  await control('暂停本机')
  await button('取消在途工作').waitFor()
  await record('running')
  assert.equal(site.db.prepare('SELECT count(*) n FROM device_leases WHERE ended IS NULL AND cancelled IS NULL').get()!.n,1)
  await control('取消在途工作')
  assert(!(await waiting).ok)
  await panel.getByText('在途 0 项').waitFor()
  await panel.getByText(/未交付$/).waitFor()
  await press('解除绑定')
  await control('确认解绑')
  await panel.getByText('已解除绑定').waitFor()
  await record('unbound')
  assert.equal(site.db.prepare('SELECT count(*) n FROM receipts').get()!.n,1)
  assert.equal(site.calls().length,2)
  await press('关闭设置')
  if (touch) await press('打开任务列表')
  await press('退出登录')
  await login(peer.url,'b')
  await press('助手设置')
  await dialog.getByText('本机派发由机主控制。').waitFor()
  assert.equal(await button('恢复派发').count(),0)
  assert.equal(await button('重新绑定本机并保持暂停').count(),0)
  assert.deepEqual(issues,[])
})
