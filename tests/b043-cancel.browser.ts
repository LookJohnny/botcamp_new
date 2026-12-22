import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { chromium } from 'playwright'
import { credential } from './driver.ts'
import { fixture } from './fixture.ts'
import { select } from './selection.ts'

async function open(t: TestContext, width = 1440) {
  const site = await fixture(t)
  const observer = new DatabaseSync(join(site.dir, 'site.sqlite'), { readOnly:true })
  t.after(() => observer.close())
  const browser = await chromium.launch({ channel:process.env.BC_BROWSER || 'chrome' })
  t.after(() => browser.close())
  const touch = width === 375
  const page = await browser.newPage({viewport:{ width,height:touch ? 812 : 900 },hasTouch:touch,isMobile:touch,locale:'zh-CN'})
  console.log(site.url, browser.version(), width, 'touch simulation', touch)
  page.setDefaultTimeout(4500)
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  const press = (name:string) => touch ? button(name).tap() : button(name).click()
  const field = page.getByLabel('改稿要求',{exact:true})
  const chat = page.getByLabel('私聊内容')
  const api = (phase:string) => page.waitForResponse(r => r.url().endsWith('/task.revise') && r.request().postDataJSON().phase === phase)
  const events:string[] = []
  const issues:string[] = []
  page.on('pageerror',e => issues.push(e.name))
  page.on('request',r => {
    if (new URL(r.url()).origin !== site.url) issues.push('external request')
    if (r.url().endsWith('/task.revise')) events.push(r.postDataJSON().phase)
    if (r.url().endsWith('/revision.status')) events.push('status')
  })
  t.after(() => { console.log('requests',events.join(' → ')); assert.deepEqual(issues,[]) })
  function ledger(versions:number) {
    const counts = ['versions','files','messages','receipts','revisions','reviews'].map(table =>
      observer.prepare('SELECT count(*) AS n FROM ' + table).get()!.n)
    console.log('versions/files/messages/receipts/revisions/reviews',counts.join('/'))
    assert.deepEqual(counts,[versions,versions,2*versions-1,versions,versions-1,0])
  }
  async function capture(stage:string) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (!process.env.BC_EVIDENCE) return
    const dir = join(process.env.BC_EVIDENCE,'cancel',String(width))
    mkdirSync(dir,{recursive:true})
    await page.screenshot({path:join(dir,stage+'.png')})
  }
  async function login(actor:'a'|'b') {
    await page.getByLabel('开发登录码').fill(credential(site,actor))
    await press('进入我的 Agent')
    await chat.waitFor()
  }
  async function reopen() {
    if (touch) await press('打开任务列表')
    await page.locator('nav [data-task]').first().click()
    await page.locator('article pre').waitFor()
  }
  async function prepare() {
    const sent = api('preview')
    await press('预览改稿')
    const response = await sent
    const plan = await response.json()
    assert.equal(plan.status,'preview')
    await button('确认改稿').waitFor()
    assert.equal(await page.getByLabel('替换后').textContent(),'周六')
    return {plan,req:response.request().postDataJSON(),auth:response.request().headers().authorization!}
  }
  await page.goto(site.url)
  await login('a')
  await chat.fill('安排\n周五和周五')
  await page.getByLabel('稿件标题').fill('安排')
  await press('原样保存')
  const before = await page.locator('article pre').innerText()
  const index = before.lastIndexOf('周五')
  assert.ok(index > 0)
  await select(page,touch,index,index+2)
  await press('回复')
  await press('改稿')
  await press('逐字替换')
  await field.fill('周六')
  ledger(1)
  return {site,page,press,field,chat,api,button,events,capture,ledger,login,reopen,prepare,
    after:before.slice(0,index)+'周六'+before.slice(index+2)}
}

for (const width of [1440,375]) test('Offline cancellation reports delivery in private chat ' + width, async t => {
  const {site,page,press,chat,api,ledger,capture,prepare,reopen} = await open(t,width)
  const {req,plan,auth} = await prepare()
  await page.context().setOffline(true)
  await press('取消预览')
  await page.getByRole('alert').filter({hasText:/未能确认取消/}).waitFor()
  await press('← 返回私聊')
  await chat.fill('保留这条私聊输入')
  await capture('offline')
  const warning = page.getByText(/未能确认取消/)
  assert.equal(await warning.count(),1,'pending cancellation must stay visible in chat')
  ledger(1)
  const delivered = api('cancel')
  await page.context().setOffline(false)
  assert.equal((await (await delivered).json()).status,'cancelled')
  await page.getByText(/已取消.*预览|预览已取消/).waitFor()
  assert.equal(await warning.count(),0)
  assert.equal(await chat.inputValue(),'保留这条私聊输入')
  await capture('delivered')
  const late = await page.request.post(site.url+'/api/v1/task.revise',{
    headers:{ Authorization:auth },data:{...req,phase:'confirm',previewId:plan.previewId},
  })
  assert.equal(late.status(),422)
  await reopen()
  assert.equal(await page.locator('.versions button').count(),1)
  ledger(1)
})

test('Server expiry, interrupted status check and fresh consent', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {page,press,field,button,events,ledger,capture,prepare,api,after} = await open(t)
  const {plan,req} = await prepare()
  t.mock.timers.tick(301000)
  await page.route('**/revision.status',route => route.abort('timedout'),{times:1})
  const expired = api('confirm')
  await press('确认改稿')
  assert.equal((await expired).status(),422)
  await page.getByRole('alert').waitFor()
  await capture('expired-lookup')
  assert.deepEqual(events,['preview','confirm','status'])
  assert.equal(await field.inputValue(),'周六')
  assert.equal(await button('确认改稿').count(),0)
  ledger(1)
  const fresh = api('preview')
  await press('原请求重试')
  const response = await fresh
  assert.equal(response.request().postDataJSON().requestKey,req.requestKey)
  assert.notEqual((await response.json()).previewId,plan.previewId)
  await button('确认改稿').waitFor()
  assert.equal(await page.getByLabel('替换后').textContent(),'周六')
  await capture('fresh-preview')
  assert.deepEqual(events,['preview','confirm','status','status','preview'])
  ledger(1)
  await press('确认改稿')
  await button('查看 V2').waitFor()
  assert.equal(await page.locator('article pre').innerText(),after)
  ledger(2)
})

test('A preview whose response was lost can recover a completed receipt without a second confirmation', async t => {
  const {site,page,press,button,events,ledger,capture,after,reopen} = await open(t)
  let receipt = ''
  await page.route('**/task.revise',async route => {
    const plan = await (await route.fetch()).json()
    const confirmed = await page.request.post(site.url+'/api/v1/task.revise',{
      headers:{Authorization:route.request().headers().authorization!},
      data:{...route.request().postDataJSON(),phase:'confirm',previewId:plan.previewId},
    })
    const done = await confirmed.json()
    assert.equal(done.status,'completed')
    receipt = done.receiptId
    await route.abort('failed')
  },{times:1})
  await press('预览改稿')
  await button('原请求重试').waitFor()
  ledger(2)
  await press('原请求重试')
  await button('查看 V2').or(page.getByText(/暂时无法核对新版/)).first().waitFor()
  await capture('recovered')
  assert.equal(await page.locator('article').getAttribute('data-receipt'),receipt)
  assert.equal(await page.locator('article pre').innerText(),after)
  assert.equal(await button('确认改稿').count(),0)
  assert.deepEqual(events,['preview','status'])
  await press('← 返回私聊')
  await reopen()
  assert.equal(await page.locator('article').getAttribute('data-receipt'),receipt)
  ledger(2)
})

test('Cancel after a lost confirmation identifies the saved receipt and preserves the next input', async t => {
  const {page,press,field,button,ledger,capture,prepare,api,after,reopen} = await open(t)
  await prepare()
  let receipt = ''
  await page.route('**/task.revise',async route => {
    const done = await (await route.fetch()).json()
    assert.equal(done.status,'completed')
    receipt = done.receiptId
    await route.abort('failed')
  },{times:1})
  await press('确认改稿')
  await button('原请求重试').waitFor()
  ledger(2)
  const cancelled = api('cancel')
  await press('取消预览')
  const saved = await (await cancelled).json()
  assert.equal(saved.status,'completed')
  assert.equal(saved.receiptId,receipt)
  await field.fill('下周')
  const notice = page.getByRole('status').filter({hasText:/改稿已完成/})
  await notice.waitFor()
  await capture('completed-before-cancel')
  assert.ok(await notice.evaluate(el => el.getBoundingClientRect().top >= document.querySelector('header')!.getBoundingClientRect().bottom),
    'completion notice must be visible below the sticky header')
  assert.match(await notice.innerText(),/V2/)
  assert.equal(await notice.getAttribute('data-receipt'),receipt)
  assert.equal(await field.inputValue(),'下周')
  assert.equal(await button('查看 V2').count(),1,'the task must stop labelling V1 as latest')
  assert.equal(await button('查看 V1').getAttribute('aria-pressed'),'true')
  await press('← 返回私聊')
  await reopen()
  assert.equal(await page.locator('article').getAttribute('data-receipt'),receipt)
  assert.equal(await page.locator('article pre').innerText(),after)
  ledger(2)
})

test('A real server and client expiry checks state first and never resends the expired confirmation', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {page,press,button,events,ledger,prepare,field,capture} = await open(t)
  const {plan} = await prepare()
  t.mock.timers.tick(301000)
  await page.clock.setFixedTime(plan.expiresAt+1)
  await press('确认改稿')
  await page.getByRole('alert').filter({hasText:/过期|失效/}).waitFor()
  await capture('both-expired')
  assert.deepEqual(events,['preview','status'])
  assert.equal(await field.inputValue(),'周六')
  assert.equal(await button('确认改稿').count(),0)
  ledger(1)
  await press('原请求重试')
  await button('确认改稿').waitFor()
  assert.deepEqual(events,['preview','status','status','preview'])
  ledger(1)
  await press('确认改稿')
  await button('查看 V2').waitFor()
  ledger(2)
})

for (const width of [1440,375]) test('A delayed renewal stays closed after background cancellation ' + width, async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {page,press,button,ledger,prepare,api,field,events,capture} = await open(t,width)
  const {req} = await prepare()
  t.mock.timers.tick(301000)
  const held = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
  await page.route('**/task.revise', async route => {
    if (route.request().postDataJSON().phase !== 'preview') return route.continue()
    const response = await route.fetch()
    assert.equal((await response.json()).status,'preview')
    held.resolve()
    await release.promise
    await route.fulfill({response})
  })
  await press('确认改稿')
  await held.promise
  const sent = api('cancel')
  await page.evaluate(() => {
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document,'hidden')
  })
  const response = await sent
  assert.equal(response.request().postDataJSON().requestKey,req.requestKey)
  assert.equal((await response.json()).status,'cancelled')
  const renewed = api('preview')
  release.resolve()
  await renewed
  await page.locator('textarea[aria-label="改稿要求"]:enabled').waitFor()
  assert.deepEqual(events,['preview','confirm','status','preview','cancel'])
  assert.equal(await field.inputValue(),'周六')
  ledger(1)
  await capture('late-renewal')
  assert.equal(await button('确认改稿').count(),0)
  await button('预览改稿').waitFor()
})

test('Hiding a renewed preview still retires it after the previous confirm expired', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {page,press,button,ledger,prepare,api,field} = await open(t)
  await prepare()
  t.mock.timers.tick(301000)
  const fresh = api('preview')
  await press('确认改稿')
  const replacement = await (await fresh).json()
  await button('确认改稿').waitFor()
  const sent = api('cancel')
  // Simulate tab visibility only. No wall-clock wait or external page.
  await page.evaluate(() => {
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document,'hidden')
  })
  const response = await sent
  assert.equal(response.request().postDataJSON().previewId,replacement.previewId)
  assert.equal((await response.json()).status,'cancelled')
  assert.equal(await button('确认改稿').count(),0)
  assert.equal(await field.inputValue(),'周六')
  ledger(1)
})

for (const cut of ['input','logout','session revoked']) test('A delayed status never overrides ' + cut, async t => {
  const {site,page,press,button,ledger,prepare,login,reopen,field,after,capture} = await open(t)
  await prepare()
  let receipt = ''
  await page.route('**/task.revise',async route => {
    const done = await (await route.fetch()).json()
    assert.equal(done.status,'completed')
    receipt = done.receiptId
    await route.abort()
  },{times:1})
  await press('确认改稿')
  await button('原请求重试').waitFor()
  const held = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
  await page.route('**/revision.status',async route => {
    const response = await route.fetch()
    if (cut === 'session revoked') {
      const logout = await page.request.post(site.url+'/api/v1/session.logout',{
        headers:{Authorization:route.request().headers().authorization!},data:{},
      })
      assert.equal(logout.status(),200)
    }
    held.resolve()
    await release.promise
    await route.fulfill({response})
  },{times:1})
  const delivered = page.waitForResponse('**/revision.status')
  await press('原请求重试')
  await held.promise
  try {
    if (cut === 'input') {
      await press('← 返回私聊')
      await page.getByLabel('私聊内容').fill('新输入')
    } else if (cut === 'logout') {
      await press('退出登录')
      await login('b')
    }
  } finally { release.resolve() }
  await (await delivered).finished()
  if (cut === 'session revoked') await page.getByLabel('开发登录码').waitFor()
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  assert.equal(await field.count(),0)
  if (cut === 'input') assert.equal(await page.getByLabel('私聊内容').inputValue(),'新输入')
  else {
    assert.ok(!(await page.content()).includes(receipt))
    assert.ok(!(await page.content()).includes('周六'))
    if (cut === 'logout') await press('退出登录')
    await login('a')
  }
  await reopen()
  assert.equal(await page.locator('article').getAttribute('data-receipt'),receipt)
  assert.equal(await page.locator('article pre').innerText(),after)
  await capture('restored-'+cut.replace(' ','-'))
  ledger(2)
})

test('A readback timeout preserves an acknowledged completion when cancellation lost the race', async t => {
  const {page,press,button,ledger,prepare,api,reopen,after,capture} = await open(t)
  await prepare()
  await page.route('**/task.revise',async route => {
    assert.equal((await (await route.fetch()).json()).status,'completed')
    await route.abort()
  },{times:1})
  await press('确认改稿')
  await button('原请求重试').waitFor()
  await page.route('**/task.read',route => route.abort('timedout'),{times:1})
  const response = api('cancel')
  await press('取消预览')
  const original = await (await response).json()
  assert.equal(original.status,'completed')
  const notice = page.getByRole('status').filter({hasText:/完成|确认取消结果/})
  await notice.waitFor()
  assert.match(await notice.innerText(),/已完成/)
  assert.match(await notice.innerText(),/核对/)
  await capture('saved-readback-timeout')
  await press('← 返回私聊')
  await reopen()
  assert.equal(await page.locator('article').getAttribute('data-receipt'),original.receiptId)
  assert.equal(await page.locator('article pre').innerText(),after)
  ledger(2)
})

for (const path of ['confirm','timer','network','preview retry','read timeout','changed head','timer changed head'] as const) {
  test('Superseded preview through ' + path, async t => {
    const {site,page,press,button,ledger,field,prepare,capture,events} = await open(t)
    const timer = path.startsWith('timer')
    const advanced = path.endsWith('changed head')
    if (timer) await page.clock.install()
    const { req,auth } = await prepare()
    if (path === 'network') {
      await page.route('**/task.revise',route => route.abort(),{ times:1 })
      await press('确认改稿')
      await button('原请求重试').waitFor()
    }
    if (path === 'preview retry') {
      await press('取消预览')
      await page.getByRole('status').filter({hasText:'预览已取消'}).waitFor()
      await page.route('**/task.revise', async route => {
        Object.assign(req,route.request().postDataJSON())
        assert.equal((await (await route.fetch()).json()).status,'preview')
        await route.abort()
      }, {times:1})
      await press('预览改稿')
      await button('原请求重试').waitFor()
    }
    const peer = { ...req, instruction:'周日', requestKey:crypto.randomUUID() }
    const post = async (data:object) => (await page.request.post(site.url+'/api/v1/task.revise',
      {headers:{Authorization:auth},data})).json()
    if (path === 'timer changed head') {
      const start = (await page.locator('article pre').innerText()).indexOf(req.excerpt)
      assert.ok(start >= 0 && start < req.start)
      Object.assign(peer,{start,end:start+req.excerpt.length})
    }
    const b = await post(peer)
    assert.equal(b.status,'preview')
    const decision = { ...peer,phase:'confirm',previewId:b.previewId }
    if (advanced) assert.equal((await post(decision)).status,'completed')
    if (path === 'read timeout') await page.route('**/task.read',route=>route.abort('timedout'),{times:1})
    const reads: string[] = []
    page.on('request',r=>{ if (r.url().endsWith('/task.read')) reads.push('read') })
    if (timer) await page.clock.fastForward(301000)
    else await press(path === 'network' || path === 'preview retry' ? '原请求重试' : '确认改稿')
    const feedback = page.locator('.revise [role=alert]')
    await feedback.waitFor()
    const observed = await feedback.innerText()
    console.log(path,observed,'requests',events,'reread',reads.length)
    assert.match(observed, advanced ? /已更新，请重新选择/ : path === 'read timeout' ?
      /无法.*稿件.*重开/ : /原预览已失效，要求已保留，请重新预览后确认/)
    assert.deepEqual(reads,['read'])
    assert.equal(await field.inputValue(),'周六')
    assert.equal(await button('确认改稿').count(),0)
    assert.equal(await button('原请求重试').count(),0)
    assert.deepEqual(events,path === 'network' ? ['preview','confirm','status'] : timer ?
      ['preview','status'] : path === 'preview retry' ? ['preview','cancel','preview','status'] : ['preview','confirm'])
    await capture('superseded-'+path.replace(' ','-'))
    if (!advanced) {
      ledger(1)
      assert.equal((await post(decision)).resultRevision,2)
    }
    ledger(2)
    assert.match(String(site.db.prepare('SELECT body FROM versions WHERE number=2').get()!.body),
      path === 'timer changed head' ? /周日和周五/ : /周五和周日/)
  })
}

test('Editing while offline withdraws the old confirmation and keeps the latest input', async t => {
  const { site, page, press, field, button, api, events, capture, ledger, prepare } = await open(t,375)
  const { req,plan,auth } = await prepare()
  await page.context().setOffline(true)
  await field.fill('周四')
  assert.equal(await button('确认改稿').count(),0)
  await page.getByRole('alert').filter({hasText:'暂未能确认取消'}).waitFor()
  await field.fill('周日')
  await capture('edit-offline')
  const response = api('cancel')
  await page.context().setOffline(false)
  const delivered = await response
  assert.equal(delivered.request().postDataJSON().requestKey,req.requestKey)
  assert.equal((await delivered.json()).status,'cancelled')
  await page.getByRole('status').filter({hasText:'请求 ' + req.requestKey.slice(0,8) + ' · 预览已取消。'}).waitFor()
  assert.equal(await field.inputValue(),'周日')
  assert.equal(await button('确认改稿').count(),0)
  assert.deepEqual(events,['preview','cancel','cancel'])
  const late = await page.request.post(site.url+'/api/v1/task.revise',{
    headers:{Authorization:auth},data:{...req,phase:'confirm',previewId:plan.previewId},
  })
  assert.equal(late.status(),422)
  assert.equal((await late.json()).error,'clarify')
  ledger(1)
  const fresh = api('preview')
  await press('预览改稿')
  const result = await (await fresh).json()
  assert.notEqual(result.requestKey,req.requestKey)
  assert.equal(result.replacement,'周日')
  await button('确认改稿').waitFor()
  await capture('edit-restored')
  ledger(1)
})

for (const cut of ['cancel','readback','after navigation']) test('Cancellation access loss · ' + cut, async t => {
  const {site,page,press,chat,button,ledger,prepare,capture} = await open(t)
  const {req} = await prepare()
  const done = cut === 'readback'
  if (done) {
    await page.route('**/task.revise',async route => {
      assert.equal((await (await route.fetch()).json()).status,'completed')
      await route.abort()
    },{times:1})
    await press('确认改稿')
    await button('原请求重试').waitFor()
  }
  const path = done ? '**/task.read' : '**/task.revise'
  const seen = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
  await page.route(path,async route => {
    // Isolated fixture only. Change access between sending the request and
    // reading it on the server, without altering its path, id or credential.
    assert.equal(site.db.prepare("UPDATE tasks SET owner='b' WHERE id=? AND owner='a'").run(req.taskId).changes,1)
    const response = await route.fetch()
    assert.equal(response.status(),403)
    seen.resolve()
    if (cut === 'after navigation') await release.promise
    await route.fulfill({response})
  },{times:1})
  const answer = page.waitForResponse(path)
  await press('取消预览')
  await seen.promise
  if (cut === 'after navigation') {
    await press('← 返回私聊')
    await chat.fill('保留后续输入')
    release.resolve()
  }
  assert.equal((await answer).status(),403)
  await chat.waitFor()
  if (cut !== 'after navigation') await page.getByText(/权限不足.*改稿/).first().waitFor()
  else assert.equal(await chat.inputValue(),'保留后续输入')
  assert.equal(await page.locator('article pre').count(),0)
  assert.equal(await button('确认改稿').count(),0)
  await capture('access-'+cut.replace(' ','-'))
  ledger(done ? 2 : 1)
})

for (const width of [1440,375]) for (const path of ['uncertain','superseded','missing','replaced','advanced','read failure'] as const) {
  test('Legacy preview explanation '+width+' '+path,async t => {
    const {site,page,press,button,ledger,field,prepare,capture,events,api} = await open(t,width)
    const {req,auth} = await prepare()
    // Restore the original one-part session binding, with all other facts intact.
    site.db.prepare('UPDATE revision_previews SET session_digest=substr(session_digest,1,64) WHERE request_key=?')
      .run(req.requestKey)
    const peer = {...req,instruction:'周日',requestKey:crypto.randomUUID()}
    const post = async (data:object) => (await page.request.post(site.url+'/api/v1/task.revise',
      {headers:{Authorization:auth},data})).json()
    const b = await post(peer)
    assert.equal(b.status,'preview')
    assert.equal((await post({...peer,phase:'cancel',previewId:b.previewId})).status,'cancelled')
    if (path!=='superseded') site.db.prepare('UPDATE revision_previews SET expires=? WHERE id=?').run(b.expiresAt,b.previewId)
    if (path==='advanced') {
      const start = (await page.locator('article pre').innerText()).indexOf(req.excerpt)
      const earlier = {...peer,start,end:start+req.excerpt.length,requestKey:crypto.randomUUID()}
      assert.ok(start>=0 && start<req.start)
      const shown = await post(earlier)
      assert.equal((await post({...earlier,phase:'confirm',previewId:shown.previewId})).resultRevision,2)
    }
    if (path==='read failure') await page.route('**/task.read',route=>route.abort('timedout'),{times:1})
    // The server and browser still make a real request. Simulate a transport
    // that drops or rewrites the reason phrase before the client reads it.
    if (path==='missing'||path==='replaced') await page.evaluate(reason=>{
      const send = window.fetch
      window.fetch = async (...args) => {
        const response = await send(...args)
        if (response.status!==409) return response
        return new Response(response.body,{status:409,statusText:reason,headers:response.headers})
      }
    },path==='missing'?'':'Conflict')
    const attempts:string[] = []
    page.on('request',r=>{if (r.url().endsWith('/task.read')) attempts.push('read')})
    const response = api('confirm')
    await press('确认改稿')
    const rejected = await response
    const feedback = page.locator('.revise [role=alert]')
    await feedback.waitFor()
    const shown = await feedback.innerText()
    console.log(width,path,'HTTP',rejected.status(),rejected.statusText(),shown,'requests',events,attempts)
    assert.equal(rejected.status(),409)
    assert.deepEqual(await rejected.json(),{version:1,ok:false,error:'stale'})
    assert.equal(shown,path==='advanced'?'稿件或选区已更新，请重新选择。要求已保留。':
      path==='read failure'?'无法刷新稿件，请重开后重新选择。要求已保留。':
      path==='uncertain'?'无法确认旧预览是否仍有效，请重新预览后确认。':
      path==='superseded'?'原预览已失效，要求已保留，请重新预览后确认。':'要求已保留，请重新预览后确认。')
    assert.equal(await field.inputValue(),req.instruction)
    assert.equal(await button('确认改稿').count(),0)
    assert.deepEqual(events,['preview','confirm'])
    assert.deepEqual(attempts,['read'])
    ledger(path==='advanced'?2:1)
    await capture('legacy-'+path)
    if (path==='advanced'||path==='read failure') return
    const next = await prepare()
    assert.notEqual(next.req.requestKey,req.requestKey)
    const sent = api('confirm')
    await press('确认改稿')
    const receipt = await (await sent).json()
    assert.equal(receipt.resultRevision,2)
    assert.deepEqual(events,['preview','confirm','preview','confirm'])
    ledger(2)
    assert.match(String(site.db.prepare('SELECT body FROM versions WHERE number=2').get()!.body),/周五和周六/)
    console.log(width,path,'fresh key',receipt.receiptId,events)
  })
}

for (const width of [1440,375]) test('Background while the renewal status is in flight '+width,async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {page,press,button,ledger,prepare,field,events,capture} = await open(t,width)
  await prepare()
  t.mock.timers.tick(301000)
  const held = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
  await page.route('**/revision.status',async route=>{
    const response = await route.fetch()
    assert.equal((await response.json()).status,'expired')
    held.resolve()
    await release.promise
    await route.fulfill({response})
  },{times:1})
  await press('确认改稿')
  await held.promise
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document,'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  release.resolve()
  await page.locator('textarea[aria-label="改稿要求"]:enabled').waitFor()
  assert.equal(await field.inputValue(),'周六')
  ledger(1)
  await capture('hidden-status')
  assert.equal(await button('确认改稿').count(),0)
  assert.deepEqual(events,['preview','confirm','status'])
  await button('预览改稿').waitFor()
  await prepare()
  await press('确认改稿')
  await button('查看 V2').waitFor()
  ledger(2)
})

for (const width of [1440,375]) test('Background during receipt recovery still shows the original delivery '+width,async t => {
  const {page,press,button,ledger,prepare,events,capture,after} = await open(t,width)
  await prepare()
  let receipt = ''
  await page.route('**/task.revise',async route=>{
    const done = await (await route.fetch()).json()
    assert.equal(done.status,'completed')
    receipt = done.receiptId
    await route.abort()
  },{times:1})
  await press('确认改稿')
  await button('原请求重试').waitFor()
  ledger(2)
  await page.route('**/revision.status',async route=>{
    const response = await route.fetch()
    assert.equal((await response.json()).receiptId,receipt)
    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{value:true,configurable:true})
      document.dispatchEvent(new Event('visibilitychange'))
      Reflect.deleteProperty(document,'hidden')
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await route.fulfill({response})
  },{times:1})
  await press('原请求重试')
  await button('查看 V2').waitFor()
  assert.equal(await page.locator('article').getAttribute('data-receipt'),receipt)
  assert.equal(await page.locator('article pre').innerText(),after)
  assert.equal(await button('确认改稿').count(),0)
  assert.deepEqual(events,['preview','confirm','status','confirm'])
  ledger(2)
  await capture('hidden-receipt')
})

for (const fault of ['instruction','selection','source','fileId','filename'] as const) {
  test('Cancellation readback rejects mismatched '+fault,async t=>{
    const {page,press,button,ledger,prepare,api,after,reopen,events} = await open(t)
    await prepare()
    await page.route('**/task.revise',async route=>{
      assert.equal((await (await route.fetch()).json()).status,'completed')
      await route.abort()
    },{times:1})
    await press('确认改稿')
    await button('原请求重试').waitFor()
    await page.route('**/task.read',async route=>{
      const response = await route.fetch()
      const json = await response.json()
      const saved = json.history.at(-1)
      if (fault==='instruction') saved.instruction = '周日'
      if (fault==='selection') saved.selection.start = 0
      if (fault==='source') saved.sourceId = saved.versionId
      const base = json.files.find((f:{versionId:string}) => f.versionId === saved.baseVersionId)
      if (fault==='fileId') base.fileId = json.files.at(-1).fileId
      if (fault==='filename') base.filename = '其他正文.txt'
      await route.fulfill({response,json})
    },{times:1})
    const replay = api('cancel')
    await press('取消预览')
    const done = await (await replay).json()
    assert.equal(done.status,'completed')
    const notice = page.getByRole('status').filter({hasText:/已完成|确认取消结果/})
    await notice.waitFor()
    console.log(fault,await notice.innerText(),events)
    assert.match(await notice.innerText(),/已完成.*核对/)
    assert.equal(await notice.getAttribute('data-receipt'),null)
    assert.equal(await button('查看 V2').count(),0)
    assert.deepEqual(events,['preview','confirm','cancel'])
    await press('← 返回私聊')
    await reopen()
    assert.equal(await page.locator('article').getAttribute('data-receipt'),done.receiptId)
    assert.equal(await page.locator('article pre').innerText(),after)
    ledger(2)
  })
}
