import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { chromium, type APIResponse, type Locator, type Page } from 'playwright'
import { digest } from '../src/site.ts'
import { revokeBefore } from './chrome-service.ts'
import { select } from './selection.ts'
import { reviewLedger } from './b043-browser-observer.ts'
import { result } from '../packages/contracts/index.ts'
import { connect, credential, success } from './driver.ts'
import { audit } from './b042-audit.ts'
import { enable, production } from './network-site.ts'

const phrase = '周五'
const question = '这句话属实吗？'
const proof = '验证通过：周五'
const body = '开场安排\n周五见。'
const supported = { outcome: 'supported', answer: '合成答复，材料与引用相符。', citations: [0] }

async function open(t: TestContext, width: number) {
  const cleanup = new AsyncDisposableStack()
  t.after(() => cleanup.disposeAsync())
  const root = mkdtempSync(join(tmpdir(), 'b043-r1-'))
  cleanup.defer(() => rmSync(root, { recursive: true }))
  const site = await production(t)
  const { dir } = site
  await enable(t, site)
  site.respond(supported)
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  cleanup.defer(() => browser.close())
  const touch = width === 375, viewport = { width, height: touch ? 812 : 900 }
  const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch, locale: 'zh-CN' })
  page.setDefaultTimeout(7500)
  const evidence = join(process.env.BC_EVIDENCE ?? root, 'b043-r1', String(width))
  mkdirSync(evidence, { recursive: true })
  const click = (target: Locator) => touch ? target.tap() : target.click()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const press = (name: string) => click(button(name))
  const field = page.getByLabel('改稿要求', { exact: true })
  const focus = page.getByLabel('核对原句')
  const quote = page.locator('.quotation')
  const note = page.getByRole('checkbox', { name: new RegExp(proof) })
  const database = join(dir, 'site.sqlite')
  const inspect = () => audit(database)
  const attempts: string[] = [], issues: string[] = []
  page.on('request', req => {
    const url = new URL(req.url())
    if (url.origin !== site.url) issues.push('external request')
    if (/\/task\.(review|revise)$/.test(url.pathname)) attempts.push(digest(req.postData()!))
  })
  page.on('pageerror', e => issues.push(e.name))
  cleanup.defer(() => assert.deepEqual(issues, []))
  async function capture(name: string, target = field) {
    if (!process.env.BC_EVIDENCE) return
    if (await target.isVisible()) await target.evaluate(el => el.scrollIntoView({ block: 'center' }))
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.room,article,.revise,.quotation')].every(el => el.scrollWidth <= el.clientWidth)))
    await page.screenshot({ path: join(evidence, name + '.png') })
  }
  console.log('pnpm start, isolated CLI reply', site.url, browser.version(), viewport, 'touch emulation', touch)
  await page.goto(site.url)
  await page.getByLabel('开发登录码').fill(credential(site, 'a'))
  await press('进入我的 Agent')
  await page.getByLabel('私聊内容').fill(body)
  await page.getByLabel('稿件标题').fill('开场安排')
  await press('原样保存')
  assert.equal(await page.locator('article pre').textContent(), body)
  async function add(text: string) {
    await press('补充文字资料')
    await page.getByLabel('资料正文').fill(text)
    const added = page.waitForResponse('**/task.note')
    await press('只归档')
    const material = result['task.note'].parse(await (await added).json())
    success(material)
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    return material
  }
  const material = await add(proof)
  async function pick(text = phrase, last = false) {
    const content = await page.locator('article pre').innerText()
    const offset = last ? content.lastIndexOf(text) : content.indexOf(text)
    assert.ok(offset >= 0)
    await select(page, touch, offset, offset + text.length)
    await press('回复')
    assert.equal(await quote.locator('div').textContent(), text)
  }
  async function hideDraft(text: string) {
    await press('← 返回私聊')
    await page.getByLabel('私聊内容').fill(text)
    if (touch) await press('打开任务列表')
    await click(page.locator('nav [data-task]'))
    await page.locator('article pre').waitFor()
  }
  return { touch, page, button, click, press, field, focus, quote, note, inspect, capture, pick, hideDraft,
    database, attempts, material, site, add }
}

for (const width of [1440,375]) for (const scenario of ['advanced','lost status','late settings'] as const)
  test('R4 cross-session header · '+scenario+' · '+width,async t=>{
    const {page,site,press,pick,button,field,capture,quote,inspect}=await open(t,width)
    const a=await connect(t,site,'a','http')
    await pick()
    await press('改稿')
    await press('助手改写')
    await field.fill('核对原要求')
    site.respond({replacement:'星期五'})
    const prepared=page.waitForResponse('**/task.revise')
    await press('预览改稿')
    const input=(await prepared).request().postDataJSON()
    await button('确认改稿').waitFor()
    const header=button('助手设置')
    await header.filter({hasText:'已启用'}).waitFor()
    success(await a('agent.configure',{enabled:false}))
    const {taskId,baseVersionId,expectedLatestVersionId}=input
    if (scenario==='advanced') success(await a('task.append',
      {taskId,baseVersionId,expectedLatestVersionId,requestKey:'new-head',instruction:'追加',text:'第二版。'}))
    const before=inspect()
    const reads:string[]=[], keys:string[]=[]
    page.on('request',r=>{
      const op=r.url().split('/').at(-1)!
      if (['task.read','agent.info','revision.status','task.revise'].includes(op)) reads.push(op)
      if (op==='task.revise'||op==='revision.status') keys.push(r.postDataJSON().requestKey)
    })
    if (scenario==='lost status') await page.route('**/revision.status',route=>route.abort(),{times:1})
    const suspended=Promise.withResolvers<void>(),resume=Promise.withResolvers<void>()
    if (scenario==='late settings') await page.route('**/agent.info',async route=>{
      const response=await route.fetch()
      suspended.resolve()
      await resume.promise
      await route.fulfill({response})
    },{times:1})
    try {
      const confirmed=page.waitForResponse('**/task.revise')
      await press('确认改稿')
      assert.equal((await confirmed).status(),503)
      const alert=page.locator('.revise [role=alert]')
      if (scenario==='lost status') await button('原请求重试').waitFor()
      else await alert.filter({hasText:scenario==='advanced'?'重新选择':'重新预览'}).waitFor()
      console.log(width,scenario,'initial',reads.slice(),await header.innerText(),await alert.innerText(),site.calls().length)
      await capture('r4-header-'+scenario)
      assert.equal(reads.filter(x=>x==='agent.info').length,1)
      if (scenario==='late settings') {
        await suspended.promise
        await enable(t,site)
        const latest=page.waitForResponse('**/agent.info')
        await press('助手设置')
        assert.equal((await (await latest).json()).enabled,true)
        await button('停用助手').waitFor()
        const arrived=page.waitForResponse('**/agent.info')
        resume.resolve()
        assert.equal((await (await arrived).json()).enabled,false)
        await press('关闭设置')
        await header.filter({hasText:'已启用'}).waitFor()
      } else {
        await header.filter({hasText:'未授权'}).waitFor()
        if (scenario==='lost status') {
          assert.equal(await quote.locator('div').textContent(),phrase)
          assert.equal(reads.includes('task.read'),false)
          await press('原请求重试')
          await alert.filter({hasText:'重新预览'}).waitFor()
        }
      }
      assert.equal(await field.inputValue(),'核对原要求')
      if (scenario==='advanced') {
        assert.equal(await quote.count(),0)
        assert.equal(before.versions.length,2)
      } else assert.equal(await quote.locator('div').textContent(),phrase)
      assert.deepEqual(reads.filter(x=>x!=='agent.info'),scenario==='lost status'?
        ['task.revise','revision.status','revision.status','task.read']:['task.revise','revision.status','task.read'])
      assert(keys.every(key=>key===input.requestKey))
      assert.equal(site.calls().length,1)
      const after=inspect()
      assert.deepEqual(after.counts,before.counts)
      assert.deepEqual(after.versions,before.versions)
      console.log(width,scenario,'settled',reads,await header.innerText(),'business increments 0, processes 1')
    } finally { resume.resolve() }
  })

for (const width of [1440,375]) {
  for (const mode of ['ask','selection','whole'] as const) test('R4 renewal · '+mode+' · '+width,async t=>{
    const {page,site,field,focus,press,pick,click,note,button,capture,quote,inspect}=await open(t,width)
    const a=await connect(t,site,'a','http')
    const ask=mode==='ask', whole=mode==='whole'
    if (whole) await press('引用整稿')
    else await pick()
    await press(ask?'问字数或原意':'只复核')
    if (whole) await focus.fill(phrase)
    if (!ask) await click(note)
    const content=ask?'几个字？':question
    await field.fill(content)
    const requests:string[]=[]
    const operation=ask?'task.revise':'task.review'
    page.on('request',req=>{
      if (req.url().endsWith('/'+operation)) requests.push(req.postData()!)
    })
    const before=inspect()
    site.respond({},0,true)
    await press('发送')
    await button('原请求重试').waitFor()
    assert.equal(site.calls().length,1)
    await press('原请求重试')
    await page.locator('.revise [role=alert]').filter({hasText:'无法确认'}).waitFor()
    assert.equal(requests[0],requests[1])
    success(await a('agent.configure',{enabled:false}))
    await enable(t,site)
    assert.equal(requests.length,2)
    await press('原请求重试')
    const alert=page.locator('.revise [role=alert]')
    await alert.filter({hasText:'重新发送'}).waitFor()
    assert.doesNotMatch(await alert.innerText(),/预览|改稿|重选/)
    assert.equal(requests[0],requests[2])
    assert.equal(await field.inputValue(),content)
    assert.equal(await quote.locator('div').textContent(),whole?body:phrase)
    if (whole) assert.equal(await focus.inputValue(),phrase)
    if (!ask) assert(await note.isChecked())
    assert.equal(await button('原请求重试').count(),0)
    assert.equal(site.calls().length,1)
    await capture('r4-renew-'+mode)
    await field.fill(content+' 再核一次')
    site.respond(ask?{answer:'两个字。'}:supported)
    const sent=page.waitForResponse('**/'+operation)
    await press('发送')
    assert.equal((await sent).status(),200)
    assert.equal(requests.length,4)
    assert.notEqual(JSON.parse(requests[3]!).requestKey,JSON.parse(requests[0]!).requestKey)
    const after=inspect()
    assert.equal(site.calls().length,2)
    assert.deepEqual(after.versions,before.versions)
    for (const table of ['messages','reviews','receipts','agent_calls']) {
      assert.equal(after.counts[table]!-before.counts[table]!,table==='agent_calls'?2:ask?0:table==='messages'?2:1)
    }
    console.log(mode,width,'unknown/retry/stale/new',requests.length,'calls',site.calls().length)
  })

  for (const scenario of ['enabled','disabled','lost status','lost source','not accepted','advanced'] as const)
    test('R4 rewrite · '+scenario+' · '+width,async t=>{
      const {page,site,field,press,pick,button,capture,quote,inspect}=await open(t,width)
      const a=await connect(t,site,'a','http')
      await pick()
      await press('改稿')
      await press('助手改写')
      const instruction='换种说法'
      await field.fill(instruction)
      const before=inspect(), requests:string[]=[], order:string[]=[]
      page.on('request',r=>{
        const name=r.url().split('/').at(-1)!
        if (['task.revise','revision.status','task.read'].includes(name)) order.push(name)
        if (name==='task.revise') requests.push(r.postData()!)
      })
      site.respond({replacement:'星期五'})
      const off=async()=>success(await a('agent.configure',{enabled:false}))
      if (scenario==='not accepted') await off()
      await press('预览改稿')
      if (scenario==='not accepted') {
        await button('原请求重试').waitFor()
        assert.deepEqual(order,['task.revise','revision.status'])
        assert.equal(site.calls().length,0)
        await enable(t,site)
        assert.equal(requests.length,1)
        await press('原请求重试')
        await button('确认改稿').waitFor()
        assert.equal(requests[0],requests[1])
        assert.equal(site.calls().length,1)
        await press('取消预览')
        return
      }
      await button('确认改稿').waitFor()
      await off()
      if (scenario!=='disabled') await enable(t,site)
      if (scenario==='advanced') {
        const {taskId,baseVersionId,expectedLatestVersionId}=JSON.parse(requests[0]!)
        success(await a('task.append',{taskId,baseVersionId,expectedLatestVersionId,requestKey:'advance',instruction:'新增',text:'变化。'}))
      }
      if (scenario==='lost status' || scenario==='lost source') {
        await page.route(scenario==='lost status'?'**/revision.status':'**/task.read',r=>r.abort(),{times:1})
      }
      order.length=0
      const sent=page.waitForResponse('**/task.revise')
      await press('确认改稿')
      assert.equal((await sent).status(),503)
      if (scenario==='lost status' || scenario==='lost source') {
        await button('原请求重试').waitFor()
        assert.equal(await field.inputValue(),instruction)
        assert.equal(await quote.locator('div').textContent(),phrase)
        assert.equal(site.calls().length,1)
        await press('原请求重试')
      }
      const alert=page.locator('.revise [role=alert]')
      await alert.filter({hasText:scenario==='advanced'?'重新选择':'重新预览'}).waitFor()
      const attempted=['task.revise','revision.status']
      if (scenario!=='lost status') attempted.push('task.read')
      if (scenario.startsWith('lost')) attempted.push('revision.status','task.read')
      assert.deepEqual(order,attempted)
      assert.equal(requests.length,2)
      assert.equal(await field.inputValue(),instruction)
      assert.equal(await button('原请求重试').count(),0)
      assert.equal(site.calls().length,1)
      if (scenario==='advanced') {
        assert.equal(await quote.count(),0)
        return
      }
      assert.equal(await quote.locator('div').textContent(),phrase)
      assert.doesNotMatch(await alert.innerText(),/重选|重新选择|已取消/)
      assert.deepEqual(inspect().versions,before.versions)
      if (scenario==='disabled') await button('助手设置').filter({hasText:'未授权'}).waitFor()
      await capture('r4-rewrite-'+scenario)
      if (scenario==='disabled') {
        await press('助手设置')
        await press('授权并启用 Claude Code')
        await button('停用助手').waitFor()
        await press('关闭设置')
      }
      assert.equal(site.calls().length,1)
      assert.equal(requests.length,2)
      site.respond({replacement:'周五当天'})
      await press('预览改稿')
      await button('确认改稿').waitFor()
      assert.notEqual(JSON.parse(requests[2]!).requestKey,JSON.parse(requests[0]!).requestKey)
      assert.equal(await page.getByLabel('替换后').textContent(),'周五当天')
      assert.deepEqual(inspect().versions,before.versions)
      await press('确认改稿')
      await page.locator('article pre').filter({hasText:'周五当天'}).waitFor()
      assert.equal(site.calls().length,2)
      const after=inspect()
      for (const table of ['messages','versions','receipts','revisions','agent_calls'])
        assert.equal(after.counts[table]!-before.counts[table]!,['messages','agent_calls'].includes(table)?2:1)
      console.log(width,scenario,order,'calls',site.calls().length,'writes',after.versions.length-before.versions.length)
    })
}

async function cross(page: Page, touch: boolean) {
  const pre = page.locator('article pre')
  await pre.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const [start, end] = await pre.evaluate(el => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const rect = range.getBoundingClientRect()
    const tags = document.querySelector('article .tags')!.getBoundingClientRect()
    return [{ x: rect.left + 32, y: rect.top + 8 }, { x: tags.left + 12, y: tags.top + 8 }] as const
  })
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    await page.waitForTimeout(600)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...start, x: start.x + 32 }] })
    assert.ok(await pre.evaluate(el => {
      const s = window.getSelection()!
      return !s.isCollapsed && el.contains(s.anchorNode) && el.contains(s.focusNode)
    }), 'Touch drag must first select a part of the draft')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else {
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 8 })
    await page.mouse.up()
  }
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  if (!touch) assert.ok(await pre.evaluate(el => {
    const s = window.getSelection()!
    return !s.isCollapsed && el.contains(s.anchorNode) && !el.contains(s.focusNode)
  }), 'Mouse drag must span the edge of the draft')
}

for (const width of [1440, 375]) {
  for (const kind of ['whole', 'selection']) test('F52-03 · ' + kind + ' across retry states ' + width,
    { timeout: 35000 }, async t => {
      const { page, touch, button, press, click, field, focus, quote, note, capture, pick,
        database, attempts, material, inspect, site } = await open(t, width)
      const before = inspect()
      if (kind === 'whole') {
        await press('引用整稿')
        await press('只复核')
        await focus.fill(phrase)
      } else {
        await pick()
        await press('只复核')
      }
      await field.fill(question)
      await click(note)
      async function preserve(stage: string, action: string) {
        await click(page.locator('article h2'))
        assert.ok(await quote.isVisible())
        assert.ok(await note.isChecked())
        await cross(page, touch)
        await capture(kind + '-' + stage)
        assert.ok(await quote.isVisible(), stage + ': crossing a boundary erased the quote')
        assert.equal(await button('回复').count(), 0, 'Out-of-range text cannot be quoted')
        assert.equal(await quote.locator('div').textContent(), kind === 'whole' ? body : phrase)
        if (kind === 'whole') assert.equal(await focus.inputValue(), phrase)
        else assert.equal(await button('只复核').getAttribute('aria-pressed'), 'true')
        assert.equal(await field.inputValue(), question)
        assert.ok(await note.isChecked())
        assert.ok(await button(action).isVisible())
        assert.equal(await field.isDisabled(), action === '正在核对…')
        assert.equal(await button('取消引用').isDisabled(), action === '正在核对…')
        if (action === '发送') assert.match(await page.locator('.revise [role=alert]').innerText(), /重新选择/)
        if (action === '原请求重试') assert.match(await page.locator('.revise [role=alert]').innerText(), /原请求重试/)
      }
      await preserve('01-ready', '发送')
      await page.context().setOffline(true)
      await press('发送')
      await button('原请求重试').waitFor()
      await preserve('02-offline', '原请求重试')
      assert.deepEqual(inspect(), before)
      await page.context().setOffline(false)

      // Keep a committed response in flight, then lose it before the browser sees it.
      const held = Promise.withResolvers<APIResponse>(), release = Promise.withResolvers<void>()
      await page.route('**/task.review', async route => {
        held.resolve(route.fetch())
        await release.promise
        await route.abort('failed')
      }, { times: 1 })
      const lost = page.waitForEvent('requestfailed', req => req.url().endsWith('/task.review'))
      await press('原请求重试')
      const response = await held.promise
      const saved = result['task.review'].parse(await response.json())
      assert.ok(saved.ok && saved.status === 'reviewed' && !saved.replayed)
      assert.equal(saved.outcome, 'supported')
      assert.equal(saved.focus, phrase)
      assert.equal(saved.question, question)
      assert.deepEqual(saved.sources, [{ text: proof, messageId: material.messageId }])
      const start = body.indexOf(phrase)
      assert.deepEqual(saved.scope, kind === 'whole' ? { kind, bodyDigest: digest(body) } :
        { kind, start, end: start + phrase.length, excerpt: phrase })
      const committed = reviewLedger(database, before, saved)
      try { await preserve('03-busy', '正在核对…') } finally { release.resolve() }
      await lost
      await button('原请求重试').waitFor()
      await preserve('04-lost', '原请求重试')
      const replay = page.waitForResponse('**/task.review')
      await press('原请求重试')
      assert.deepEqual(await (await replay).json(), { ...saved, replayed: true })
      await page.locator('[aria-label="复核结论"][data-receipt="' + saved.receiptId + '"]').waitFor()
      assert.deepEqual(inspect(), committed)
      assert.deepEqual(site.calls(), [{ operation: 'review', excerpt: kind === 'whole' ? body : phrase,
        focus: phrase, question, materials: [proof] }])
      assert.equal(attempts.length, 3)
      assert.equal(new Set(attempts).size, 1, 'The entire request including its key must be unchanged')
      console.log(kind, 'offline → committed and held → lost → replay: 3 identical requests, 1 receipt, 0 new versions')
    })

  test('F52-01 · explicit scope, simulated clarification, read-only review and literal edit ' + width, { timeout: 60000 }, async t => {
    const { page, press, click, pick, quote, focus, note, field, attempts, button, inspect, capture, database, material, site } = await open(t, width)
    const mixed = [
      '改为周六，请主助手查上线记录', '改为周六，让主助手看证据', '改为周六，顺带查资料', '改为周六，一起查资料',
      '改为周六，上线没有', '改为周六，另外，查资料',
      '改为周六请主助手查上线记录', '改为周六顺带查资料', '改为周六上线没有',
      '改为周六先从资料里找依据', '改为周六先给结论', '把这句改成周六查上线记录',
      '改为周六，麻烦 主助手 查 阅 本地 记录', '改为周六\n顺带对比一下资料', '请主助手看证据\n然后改为周六',
      '改为「周六」，一起查资料', '改为“查资料”，上线没有', '先查资料，再把这句改成周六',
      '改为周六，请先帮我确认资料', '改为周六，顺便看看上线了没', '把这句改成周六并先看下证据',
      '改为周六，再查一查上线时间', '改为周六并核验上线记录', '请将这句替换为周二再查查依据',
      '改成日落前并确认一下', '请先核实再把这句改为山路封闭',
      '改为周六，证据给我看', '改为周六，查原文', '改为周六有无上线记录', '改为周六，先别改',
    ]
    const initial = inspect()
    await pick()
    const original = await quote.innerText()
    // These are independent user inputs, not a list of patterns to recognize.
    // With no chosen action nothing may be submitted. With review chosen,
    // only the configured CLI reply can ask the user for clarification.
    for (const instruction of mixed) {
      await field.fill(instruction)
      assert.ok(await button('发送').isDisabled())
      assert.equal(await field.inputValue(), instruction)
      assert.equal(await quote.innerText(), original)
    }
    assert.deepEqual(attempts, [])
    assert.deepEqual(inspect(), initial)
    site.respond({ clarify: true })
    for (const [index, scope] of ['selection', 'whole'].entries()) {
      if (scope === 'whole') {
        await press('引用整稿')
        await focus.fill(phrase)
      }
      await press('只复核')
      await click(note)
      const instruction = mixed[index]!
      await field.fill(instruction)
      const sent = page.waitForResponse('**/task.review')
      await press('发送')
      const reply = await sent
      assert.equal(reply.request().postDataJSON().question, instruction)
      assert.equal((await reply.json()).error, 'clarify')
      await page.getByRole('alert').filter({ hasText: /单独/ }).waitFor()
      assert.equal(await field.inputValue(), instruction)
      assert.equal(await quote.locator('div').textContent(), scope === 'whole' ? body : phrase)
      assert.ok(await note.isChecked())
      assert.deepEqual(site.calls().at(-1), { operation: 'review', excerpt: scope === 'whole' ? body : phrase,
        focus: phrase, question: instruction, materials: [proof] })
      await capture('clarify-' + scope)
    }
    const before = inspect()
    for (const [table, hash] of Object.entries(initial.hashes)) {
      if (table !== 'agent_calls') assert.equal(before.hashes[table], hash, table)
    }
    assert.equal(attempts.length, 2)
    site.respond(supported)
    await pick()
    await press('只复核')
    await field.fill(question)
    await click(note)
    const sent = page.waitForResponse('**/task.review')
    await press('发送')
    const review = result['task.review'].parse(await (await sent).json())
    assert.ok(review.ok && review.status === 'reviewed' && review.outcome === 'supported')
    assert.deepEqual(review.sources, [{ text: proof, messageId: material.messageId }])
    await page.locator('[aria-label="复核结论"]').waitFor()
    const checked = reviewLedger(database, before, review)
    assert.equal(checked.counts.versions, 1)
    assert.equal(checked.counts.reviews, 1)
    assert.deepEqual(checked.versions, before.versions)
    const replacements = ['周六', '查资料', '下周一发布', '资料核对窗口在西侧', '请先确认资料，再看看上线了没？']
    let previous = phrase
    for (const [index, literal] of replacements.entries()) {
      const i = index + 2
      if (index) await pick(previous)
      await field.fill(literal)
      await press('改稿')
      await press('逐字替换')
      await press('预览改稿')
      assert.equal(await page.getByLabel('替换后').textContent(), literal)
      const revised = page.waitForResponse('**/task.revise')
      await press('确认改稿')
      assert.equal((await revised).status(), 200)
      await button('查看 V' + i).waitFor()
      assert.equal(await page.locator('article pre').textContent(), body.replace(phrase, literal))
      const edited = inspect()
      assert.equal(edited.counts.versions, i)
      assert.equal(edited.counts.receipts, checked.counts.receipts! + i - 1)
      assert.equal(edited.hashes.reviews, checked.hashes.reviews)
      previous = literal
      await capture('explicit-v' + i)
    }
    assert.equal(attempts.length, 3 + 2 * replacements.length)
    assert.equal(site.calls().length, 3)
    console.log(replacements.length, 'explicit replacements, original review unchanged')
  })

  for (const stage of ['revise', 'reselect', 'readback', 'expired']) {
    test('F52 R2 · private chat draft on edit access loss · ' + stage + ' ' + width, async t => {
      const { page, press, pick, field, inspect, capture, hideDraft, site } = await open(t, width)
      const input = page.getByLabel('私聊内容')
      const draft = '下一次会议的私聊草稿，尚未发送。'
      await hideDraft(draft)
      await pick()
      await field.fill('周六')
      await press('改稿')
      await press('逐字替换')
      const before = inspect()
      if (stage === 'readback') {
        await press('预览改稿')
        assert.equal(await page.getByLabel('替换后').textContent(), '周六')
      }
      const read = stage === 'readback' || stage === 'reselect'
      if (stage === 'expired') await revokeBefore(page, site.url, 'task.revise')
      else {
        // Send the real service an unknown task id, directly or on the subsequent refresh.
        await page.route(read ? '**/task.read' : '**/task.revise', route => route.continue({
          postData: JSON.stringify({ ...route.request().postDataJSON(), taskId: randomUUID() }),
        }), { times: 1 })
        if (stage === 'reselect') await page.route('**/task.revise', route => route.continue({
          postData: JSON.stringify({ ...route.request().postDataJSON(), start: 0 }),
        }), { times: 1 })
      }
      const edit = page.waitForResponse('**/task.revise')
      const refresh = read && page.waitForResponse('**/task.read')
      await press(stage === 'readback' ? '确认改稿' : '预览改稿')
      const result = await edit
      if (refresh) assert.equal((await refresh).status(), 403)
      if (stage === 'expired') {
        assert.equal(result.status(), 401)
        await page.getByLabel('开发登录码').fill(credential(site, 'b'))
        await press('进入我的 Agent')
        await page.getByText('今天想整理什么？').waitFor()
        assert.equal(await input.inputValue(), '')
        assert.ok(!(await page.content()).includes(draft))
        assert.deepEqual(inspect().versions, before.versions)
      } else {
        assert.equal(result.status(), stage === 'readback' ? 200 : stage === 'reselect' ? 422 : 403)
        await input.waitFor()
        await capture('edit-denied-' + stage, input)
        const after = inspect()
        if (stage === 'readback') {
          assert.equal(after.counts.versions, 2)
          assert.equal(after.counts.receipts, before.counts.receipts! + 1)
          assert.equal(after.versions[1]!.sha256, digest(body.replace(phrase, '周六')))
        } else assert.deepEqual(after, before)
        assert.equal(await input.inputValue(), draft)
        assert.match(await page.locator('main [role=alert]').innerText(), /改稿/)
      }
      assert.equal(await page.locator('article, .quotation, [data-review], nav [data-task], .turn').count(), 0)
      assert.ok(!(await page.content()).includes(proof))
      console.log('task.revise', result.status(), stage, read ? 'task.read 403' : '', 'versions', inspect().counts.versions)
    })
  }

  test('F52 R2 · synthetic CLI responses with exact quotes and authorized sources ' + width, { timeout: 60000 }, async t => {
    const { page, press, click, pick, focus, field, add, button, inspect, database, capture, attempts, site } = await open(t, width)
    const live = '预约功能已经上线', ticket = '入馆需出示纸质票'
    const offline = '支持离线使用', nested = '点击「离线模式」开关', command = '改为周五'
    const extra = [live, ticket, offline, nested, command, live].join('\n')
    const full = body + '\n' + extra
    await press('继续修改')
    await page.getByLabel('追加的正文').fill(extra)
    await press('确认生成 V2')
    await button('查看 V2').waitFor()
    const published = '上线记录：' + live, pending = '未上线记录：' + live, description = '功能说明：' + live
    const questions = [
      ['selection', live, '请复核预约功能已经上线属实吗？', [published], 'supported'],
      ['whole', live, '请核实一下，预约功能已经上线是否属实？', [published], 'supported'],
      ['selection', ticket, '资料是否支持入馆需出示纸质票？', ['验证通过：' + ticket], 'supported'],
      ['whole', offline, '「 支持离线使用 」属实吗？', ['验证通过：' + offline], 'supported'],
      ['selection', nested, '「点击「离线模式」开关」属实吗？', ['验证通过：' + nested], 'supported'],
      ['whole', command, '请核实一下，改为周五属实吗？', ['验证通过：' + command], 'supported'],
      ['selection', offline, '这句「支持离线使用」属实吗？', ['验证通过：' + offline], 'supported'],
      ['whole', offline, '请问，帮我查一下这句话属实吗？', ['验证通过：' + offline], 'supported'],
      ...(['selection', 'whole'] as const).flatMap(kind => [
        [kind, live, '请问主助手，帮我查一下，这个功能上线了吗？', [description], 'unverified'],
        [kind, live, '资料是否支持预约功能已经上线？', [pending], 'contradicted'],
        [kind, live, '请核实一下，预约功能已经上线是否属实？', [published, pending], 'conflict'],
      ] as const),
    ] as const
    const notes = new Map<string, string>()
    for (const [, , , sources] of questions) {
      for (const text of sources) if (!notes.has(text)) notes.set(text, (await add(text)).messageId)
    }
    const baseline = inspect()
    for (const [index, [kind, text, query, sources, outcome]] of questions.entries()) {
      const start = full.lastIndexOf(text)
      const candidate = { outcome, answer: '合成复核答复 ' + (index + 1), citations: sources.map((_, n) => n) }
      site.respond(candidate)
      if (kind === 'whole') {
        await press('引用整稿')
        await press('只复核')
        await focus.fill(text)
      } else {
        await pick(text, true)
        await press('只复核')
      }
      await field.fill(query)
      assert.match(await page.locator('.review-intent').innerText(), /只复核/)
      for (const source of sources) await click(page.getByRole('checkbox', { name: new RegExp('^' + source) }))
      const before = inspect()
      const sent = page.waitForResponse(/\/task\.(review|revise)$/)
      await press('发送')
      const response = await sent
      assert.ok(response.url().endsWith('/task.review'))
      assert.equal(response.status(), 200)
      const saved = result['task.review'].parse(await response.json())
      assert.ok(saved.ok && saved.status === 'reviewed' && !saved.replayed)
      assert.deepEqual(site.calls().at(-1), { operation: 'review', excerpt: kind === 'whole' ? full : text,
        focus: text, question: query, materials: sources })
      assert.equal(saved.method, '用户授权助手')
      assert.equal(saved.answer, candidate.answer)
      assert.deepEqual(saved.citations, candidate.citations)
      assert.equal(saved.outcome, outcome)
      assert.equal(saved.question, query)
      assert.equal(saved.focus, text)
      assert.deepEqual(saved.scope, kind === 'whole' ? { kind, bodyDigest: digest(full) } :
        { kind, start, end: start + text.length, excerpt: text })
      assert.deepEqual(saved.sources, sources.map(text => ({ text, messageId: notes.get(text) })))
      const card = page.locator('[aria-label="复核结论"][data-receipt="' + saved.receiptId + '"]')
      await card.waitFor()
      assert.equal(await card.locator('blockquote').textContent(), text)
      assert.equal(await card.locator('.review-question').textContent(), query)
      assert.equal(await card.locator('[data-outcome]').getAttribute('data-outcome'), outcome)
      assert.equal(await card.locator('[data-outcome]').textContent(), candidate.answer)
      assert.equal(await card.locator('.review-source').filter({ hasText: '已引用' }).count(), candidate.citations.length)
      assert.equal(await page.locator('article pre').textContent(), full)
      reviewLedger(database, before, saved)
      await capture('natural-' + (index + 1) + '-' + kind + '-' + outcome, card)
    }
    assert.equal(attempts.length, questions.length)
    const final = inspect()
    assert.equal(site.calls().length, questions.length)
    assert.equal(final.counts.reviews! - baseline.counts.reviews!, questions.length)
    assert.equal(final.counts.receipts! - baseline.counts.receipts!, questions.length)
    assert.deepEqual(final.versions, baseline.versions)
  })

  test('F52-02 · word count and sending inside a quotation remain facts to check ' + width, async t => {
    const { page, press, click, pick, field, add, button, inspect, database, capture } = await open(t, width)
    await press('继续修改')
    await page.getByLabel('追加的正文').fill('支持统计字数。\n支持定时发送周报。')
    await press('确认生成 V2')
    await button('查看 V2').waitFor()
    for (const [index, text] of ['支持统计字数', '支持定时发送周报'].entries()) {
      const source = '验证通过：' + text
      const material = await add(source)
      await pick(text + '。')
      await press('只复核')
      const query = '「' + text + '」这句话属实吗？'
      await field.fill(query)
      await capture('quoted-ask-' + index)
      assert.match(await page.locator('.review-intent').innerText(), /只复核/)
      await click(page.getByRole('checkbox', { name: new RegExp(source) }))
      const before = inspect()
      const sent = page.waitForResponse(/\/task\.(review|revise)$/)
      await press('发送')
      const response = await sent
      assert.ok(response.url().endsWith('/task.review'))
      assert.equal(response.status(), 200)
      const saved = result['task.review'].parse(await response.json())
      assert.ok(saved.ok && saved.status === 'reviewed' && saved.outcome === 'supported')
      assert.equal(saved.question, query)
      assert.equal(saved.focus, text + '。')
      assert.deepEqual(saved.sources, [{ text: source, messageId: material.messageId }])
      reviewLedger(database, before, saved)
      await page.locator('[aria-label="复核结论"][data-receipt="' + saved.receiptId + '"]').waitFor()
      await capture('quoted-' + index, page.locator('[aria-label="复核结论"]'))
    }
  })

  test('F52-03 · cancel, change scope, reselect and lose access ' + width, { timeout: 30000 }, async t => {
    const { page, button, press, click, pick, quote, focus, note, field, inspect, capture, site, material, hideDraft } = await open(t, width)
    await hideDraft('本人甲尚未发送的私聊草稿')
    const before = inspect()
    const retry = button('原请求重试')
    async function offline() {
      await page.context().setOffline(true)
      const request = page.waitForRequest('**/task.review')
      await press('发送')
      await retry.waitFor()
      await page.context().setOffline(false)
      return digest((await request).postDataJSON().requestKey)
    }
    async function cleared() {
      assert.equal(await quote.or(focus).or(retry).or(note).count(), 0)
      assert.equal(await field.inputValue(), question)
      assert.ok(await button('发送').isDisabled())
    }
    await press('引用整稿')
    await press('只复核')
    await focus.fill(phrase)
    await field.fill(question)
    await click(note)
    const wholeKey = await offline()
    await press('取消引用')
    await cleared()
    await pick()
    await press('只复核')
    assert.ok(!await note.isChecked())
    await click(note)
    const sentenceKey = await offline()
    assert.notEqual(sentenceKey, wholeKey)
    await click(note)
    assert.ok(!await retry.isVisible())
    await click(note)
    assert.notEqual(await offline(), sentenceKey)
    await press('引用整稿')
    await press('只复核')
    assert.ok(!await retry.isVisible())
    assert.equal(await focus.inputValue(), '')
    assert.ok(!await note.isChecked())
    await pick()
    await press('只复核')
    await click(note)
    await page.route('**/task.review', route => {
      const data = route.request().postDataJSON()
      return route.continue({ postData: JSON.stringify({ ...data, scope: { ...data.scope, start: 0 } }) })
    }, { times: 1 })
    const stale = page.waitForResponse('**/task.review')
    await press('发送')
    assert.equal((await stale).status(), 422)
    await page.getByRole('alert').filter({ hasText: /重新选择/ }).waitFor()
    await cleared()
    await capture('stale')
    assert.deepEqual(inspect(), before)
    await pick()
    await press('只复核')
    await click(note)
    await offline()
    const owner = await connect(t, site, 'a', 'http')
    const other = await owner('task.submit', { action: 'save', title: '对照', text: '另一个任务', requestKey: 'second' })
    success(other)
    success(await owner('message.move', { taskId: material.taskId, messageId: material.messageId,
      targetTaskId: other.taskId, requestKey: 'move' }))
    const moved = inspect(), denied = page.waitForResponse('**/task.review')
    await press('原请求重试')
    assert.equal((await denied).status(), 403)
    await page.getByText(/权限不足/).first().waitFor()
    assert.equal(await page.locator('article, .quotation, [data-review], nav [data-task]').count(), 0)
    assert.ok(!(await page.content()).includes(proof))
    assert.equal(await page.getByLabel('私聊内容').inputValue(), '')
    assert.deepEqual(inspect(), moved)
    await capture('revoked')
  })

  test('F52-03 · late responses after changing versions or switching accounts ' + width, { timeout: 25000 }, async t => {
    const { page, touch, press, button, quote, focus, field, note, click, site, capture } = await open(t, width)
    await press('继续修改')
    await page.getByLabel('追加的正文').fill('新的结尾。')
    await press('确认生成 V2')
    await button('查看 V2').waitFor()
    for (const switchAccount of [false, true]) {
      await press('引用整稿')
      await press('只复核')
      await focus.fill(phrase)
      await field.fill(question)
      await click(note)
      const held = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
      await page.route('**/task.review', async route => {
        const response = await route.fetch()
        assert.equal(response.status(), 200)
        held.resolve()
        await release.promise
        await route.fulfill({ response })
      }, { times: 1 })
      const delayed = page.waitForResponse('**/task.review')
      await press('发送')
      await held.promise
      try {
        if (switchAccount) {
          if (touch) await press('打开任务列表')
          await press('退出登录')
          await page.getByLabel('开发登录码').fill(credential(site, 'b'))
          await press('进入我的 Agent')
          await page.getByText('今天想整理什么？').waitFor()
        } else {
          await press('查看 V1')
          assert.equal(await page.locator('article pre').textContent(), body)
        }
      } finally { release.resolve() }
      await (await delayed).finished()
      await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
      assert.equal(await quote.or(focus).or(note).or(button('原请求重试')).count(), 0)
      assert.equal(await page.locator('[data-review]').count(), 0)
      if (switchAccount) {
        assert.equal(await page.getByLabel('私聊内容').inputValue(), '')
        const html = await page.content()
        for (const privateText of [phrase, proof, question, '开场安排']) assert.ok(!html.includes(privateText))
      } else assert.ok(await button('引用整稿').isEnabled())
      await capture(switchAccount ? 'late-logout' : 'late-switch')
    }
  })
}

for (const width of [1440, 375]) {
  for (const [label, instruction] of [
    ['withdraw', '改为周六，先不改了'],
    ['mixed', '把这句改得口语一点，顺便查上线记录'],
  ] as const) test('S17-A6 · no automatic submission · ' + label + ' ' + width, async t => {
    const { page, pick, field, press, button, inspect, attempts, capture } = await open(t, width)
    await pick()
    const before = inspect()
    await field.fill(instruction)
    await capture(label + '-unselected')
    const send = button('发送')
    if (await send.isEnabled()) {
      const sent = page.waitForResponse(/\/task\.(review|revise)$/)
      await press('发送')
      const response = await sent
      await response.finished()
      console.log(label, new URL(response.url()).pathname, response.status(), (await response.json()).status)
      await button('查看 V2').or(page.locator('[aria-label="复核结论"]')).first().waitFor()
      await capture(label + '-automatic')
    }
    const after = inspect()
    console.log(label, 'requests', attempts.length, 'ledger delta', JSON.stringify(Object.fromEntries(
      Object.entries(after.counts).map(([k,n]) => [k, n - before.counts[k]!]))))
    assert.equal(attempts.length, 0)
    assert.deepEqual(after, before)
    assert.equal(await field.inputValue(), instruction)
    assert.ok(await send.isDisabled())
    for (const choice of ['只复核', '逐字替换', '助手改写']) {
      if (choice === '逐字替换') await press('改稿')
      await press(choice)
      assert.equal(await field.inputValue(), instruction)
      assert.equal(attempts.length, 0)
      assert.equal(await button('确认改稿').count(), 0)
      assert.deepEqual(inspect(), before)
    }
    await press('逐字替换')
    await press('预览改稿')
    assert.equal(await page.getByLabel('替换后').textContent(), instruction)
    const cancelled = page.waitForResponse('**/task.revise')
    await press('取消预览')
    assert.equal((await (await cancelled).json()).status, 'cancelled')
    assert.equal(attempts.length, 2)
    const closed = inspect()
    for (const table of ['messages', 'versions', 'files', 'receipts', 'reviews']) {
      assert.equal(closed.hashes[table], before.hashes[table], table)
    }
  })
}

for (const width of [1440, 375]) test('S17-A6 · explicit mode, preview, change and confirm ' + width,
  { timeout: 30000 }, async t => {
    const { page, pick, field, press, button, inspect, capture, attempts } = await open(t, width)
    await pick()
    const before = inspect()
    await field.fill('资料核对窗口')
    assert.ok(await button('发送').isDisabled())
    assert.ok(await button('改稿').isVisible(), 'choose editing before preview')
    await press('改稿')
    assert.ok(await button('预览改稿').isDisabled())
    await press('逐字替换')
    const phase = (name: string) => page.waitForResponse(r =>
      r.url().endsWith('/task.revise') && r.request().postDataJSON().phase === name)
    async function preview(literal: string) {
      const sent = phase('preview')
      await press('预览改稿')
      const response = await sent
      assert.equal(response.status(), 200)
      const value = await response.json()
      assert.equal(value.status, 'preview')
      assert.equal(value.replacement, literal)
      assert.equal(value.engine, 'direct')
      const card = page.getByRole('region', { name: '改稿预览' })
      await card.waitFor()
      assert.equal(await card.getByLabel('替换后').textContent(), literal)
      assert.equal(await card.getByLabel('原句').textContent(), phrase)
      assert.match(await card.innerText(), /底稿 V1/)
      await capture('preview-' + literal, card)
      return { ...response.request().postDataJSON(), previewId: value.previewId }
    }
    async function cancelled(request: object, action: () => Promise<void>) {
      const sent = phase('cancel')
      await action()
      const response = await sent
      assert.deepEqual(response.request().postDataJSON(), { ...request, phase: 'cancel' })
      assert.equal((await response.json()).status, 'cancelled')
      assert.equal(await button('确认改稿').count(), 0)
      assert.equal(await page.locator('article pre').textContent(), body)
    }
    const original = await preview('资料核对窗口')
    await cancelled(original, () => field.fill('改为周六，先不改了'))
    assert.equal(attempts.length, 2)
    assert.equal(await field.inputValue(), '改为周六，先不改了')
    await field.fill('周六')
    const second = await preview('周六')
    await cancelled(second, () => press('取消预览'))
    assert.equal(await field.inputValue(), '周六')
    const third = await preview('周六')
    assert.notEqual(third.requestKey, second.requestKey)
    assert.notEqual(third.previewId, second.previewId)
    const pre = inspect()
    for (const table of ['versions', 'files', 'messages', 'reviews', 'receipts', 'revisions', 'progress']) {
      assert.equal(pre.hashes[table], before.hashes[table], table)
    }
    const confirmed = phase('confirm')
    await press('确认改稿')
    const response = await confirmed
    assert.deepEqual(response.request().postDataJSON(), { ...third, phase: 'confirm' })
    assert.equal((await response.json()).status, 'completed')
    await button('查看 V2').waitFor()
    assert.equal(await page.locator('article pre').textContent(), body.replace(phrase, '周六'))
    const after = inspect()
    assert.equal(after.counts.versions, 2)
    assert.equal(after.counts.receipts, before.counts.receipts! + 1)
    assert.equal(after.counts.messages, before.counts.messages! + 2)
    assert.equal(after.hashes.reviews, before.hashes.reviews)
    assert.equal(attempts.length, 6)
    console.log(width, 'preview/change/preview/cancel/preview/confirm', 'ledger delta', JSON.stringify(
      Object.fromEntries(Object.entries(after.counts).map(([k,n]) => [k, n - before.counts[k]!]))))
  })

for (const width of [1440, 375]) {
  test('S17-A6 · colloquial rewrite and lost preview / confirmation ' + width, { timeout: 30000 }, async t => {
    const { page, pick, press, field, button, inspect, attempts, capture, site } = await open(t, width)
    const original = '请于周五进行确认。', spoken = '请在周五确认一下。'
    await press('继续修改')
    await page.getByLabel('追加的正文').fill(original)
    await press('确认生成 V2')
    await button('查看 V2').waitFor()
    await pick(original)
    const before = inspect()
    await field.fill('把这句改成口语一点')
    await press('改稿')
    await press('助手改写')
    site.respond({ replacement: spoken })
    assert.equal(attempts.length, 0)
    for (const phase of ['preview', 'confirm']) {
      let committed: Record<string, unknown> | undefined
      await page.route('**/task.revise', async route => {
        const response = await route.fetch()
        assert.equal(response.status(), 200)
        committed = await response.json()
        await route.abort()
      }, { times: 1 })
      const lost = page.waitForEvent('requestfailed', req => req.url().endsWith('/task.revise'))
      await press(phase === 'preview' ? '预览改稿' : '确认改稿')
      const request = (await lost).postDataJSON()
      assert.equal(request.mode, 'rewrite')
      assert.equal(request.phase, phase)
      await button('原请求重试').waitFor()
      assert.ok(committed)
      assert.equal(committed.status, phase === 'preview' ? 'preview' : 'completed')
      const saved = inspect()
      if (phase === 'preview') {
        assert.equal(committed.engine, 'model')
        assert.equal(committed.replacement, spoken)
        assert.equal(saved.hashes.messages, before.hashes.messages)
        assert.equal(saved.hashes.versions, before.hashes.versions)
        assert.equal(saved.hashes.receipts, before.hashes.receipts)
      } else {
        assert.equal(saved.counts.versions, 3)
        assert.equal(saved.counts.receipts, before.counts.receipts! + 1)
      }
      const next = page.waitForResponse('**/task.revise')
      await press('原请求重试')
      const response = await next
      assert.deepEqual(response.request().postDataJSON(), request)
      assert.deepEqual(await response.json(), phase === 'preview' ? committed : { ...committed, replayed: true })
      if (phase === 'preview') {
        assert.equal(await page.getByLabel('替换后').textContent(), spoken)
        await capture('rewrite-preview', page.getByRole('region', { name: '改稿预览' }))
      } else {
        await button('查看 V3').waitFor()
        assert.equal(await page.locator('article pre').textContent(), body + '\n' + spoken)
        assert.deepEqual(inspect(), saved)
      }
    }
    assert.equal(attempts.length, 4)
    assert.deepEqual(site.calls(), [{ operation: 'rewrite', excerpt: original, instruction: '把这句改成口语一点' }])
    console.log(width, 'lost preview + replay, lost confirmation + replay, one simulated CLI call')
  })

  test('S17-A6 · late preview after changed instructions, version or account ' + width,
    { timeout: 35000 }, async t => {
      const { page, pick, touch, field, press, button, site, inspect, capture } = await open(t, width)
      await press('继续修改')
      await page.getByLabel('追加的正文').fill('补充说明。')
      await press('确认生成 V2')
      await button('查看 V2').waitFor()
      const before = inspect()
      for (const action of ['change', 'switch', 'logout']) {
        await pick()
        await press('改稿')
        await press('逐字替换')
        await field.fill('改为上线记录展示')
        const held = Promise.withResolvers<APIResponse>(), release = Promise.withResolvers<void>()
        await page.route('**/task.revise', async route => {
          const response = await route.fetch()
          held.resolve(response)
          await release.promise
          await route.fulfill({ response })
        }, { times: 1 })
        const delayed = page.waitForResponse(r => r.url().endsWith('/task.revise') && r.request().postDataJSON().phase === 'preview')
        await press('预览改稿')
        const reply = await (await held.promise).json()
        assert.equal(reply.status, 'preview')
        try {
          if (action === 'logout') {
            if (touch) await press('打开任务列表')
            await press('退出登录')
            await page.getByLabel('开发登录码').fill(credential(site, 'b'))
            await press('进入我的 Agent')
            await page.getByText('今天想整理什么？').waitFor()
          } else {
            const cancelled = page.waitForResponse(r => r.url().endsWith('/task.revise') && r.request().postDataJSON().phase === 'cancel')
            if (action === 'change') await field.fill('改为周六，先不改了')
            else await press('查看 V1')
            const retired = await cancelled
            assert.equal(retired.request().postDataJSON().requestKey, reply.requestKey)
            assert.equal((await retired.json()).status, 'cancelled')
          }
        } finally { release.resolve() }
        await (await delayed).finished()
        await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
        assert.equal(await button('确认改稿').or(button('原请求重试')).or(page.getByLabel('替换后')).count(), 0)
        if (action === 'logout') {
          assert.equal(await field.count(), 0)
          for (const secret of [phrase, proof, '上线记录展示']) assert.ok(!(await page.content()).includes(secret))
        } else if (action === 'change') assert.equal(await field.inputValue(), '改为周六，先不改了')
        else assert.equal(await page.locator('article pre').textContent(), body)
        await capture('late-preview-' + action)
      }
      const after = inspect()
      for (const table of ['versions', 'files', 'messages', 'reviews', 'receipts', 'revisions', 'progress']) {
        assert.equal(after.hashes[table], before.hashes[table], table)
      }
    })
}

test('S17-A6 · offline cancellation is retired on reconnect; stale and expired previews stay closed',
  { timeout: 30000 }, async t => {
    const { page, pick, field, press, button, site, inspect, capture } = await open(t, 1440)
    await pick()
    await press('改稿')
    await press('逐字替换')
    await field.fill('周六')
    async function prepare() {
      const sent = page.waitForResponse('**/task.revise')
      await press('预览改稿')
      const response = await sent
      const data = await response.json()
      assert.equal(data.status, 'preview')
      await button('确认改稿').waitFor()
      return { data, request: response.request().postDataJSON() }
    }
    const before = inspect()
    const { data } = await prepare()
    await page.context().setOffline(true)
    const failure = page.waitForEvent('requestfailed', req => req.url().endsWith('/task.revise'))
    await press('取消预览')
    const cancel = (await failure).postDataJSON()
    assert.equal(cancel.phase, 'cancel')
    assert.equal(cancel.previewId, data.previewId)
    assert.equal(await button('确认改稿').count(), 0)
    await page.getByRole('alert').filter({ hasText: /未能确认取消/ }).waitFor()
    const resumed = page.waitForResponse('**/task.revise')
    await page.context().setOffline(false)
    const removed = await resumed
    assert.deepEqual(removed.request().postDataJSON(), cancel)
    assert.equal((await removed.json()).status, 'cancelled')
    assert.equal(await field.inputValue(), '周六')
    const second = await prepare()
    await page.clock.setFixedTime(second.data.expiresAt + 1)
    const expiry = page.waitForResponse('**/task.revise')
    await press('确认改稿')
    assert.equal((await expiry).request().postDataJSON().phase, 'cancel')
    await page.getByRole('alert').filter({ hasText: /失效|过期/ }).waitFor()
    assert.equal(await button('确认改稿').count(), 0)
    await capture('expired-client-clock')
    await page.clock.setFixedTime(Date.now())
    const third = await prepare()
    const { taskId, baseVersionId } = third.request
    const remote = await connect(t, site, 'a', 'http')
    success(await remote('task.append', { taskId, baseVersionId, expectedLatestVersionId: baseVersionId,
      requestKey: 'newer', instruction: '追加', text: '另一端的新内容' }))
    const advanced = inspect()
    const stale = page.waitForResponse('**/task.revise')
    await press('确认改稿')
    const response = await stale
    assert.equal(response.status(), 409)
    assert.equal((await response.json()).error, 'stale')
    await page.getByRole('alert').filter({ hasText: /重新选择/ }).waitFor()
    assert.equal(await field.inputValue(), '周六')
    assert.equal(await button('确认改稿').count(), 0)
    assert.equal(await page.locator('.quotation').count(), 0)
    assert.equal(advanced.counts.versions, before.counts.versions! + 1)
    assert.equal(advanced.counts.receipts, before.counts.receipts! + 1)
    assert.deepEqual(inspect(), advanced)
  })

for (const width of [1440, 375]) for (const interruption of ['leave', 'early online']) {
  test('S17-A6 · cancelled preview survives ' + interruption + ' ' + width, { timeout: 25000 }, async t => {
    const { page, pick, press, field, button, site, inspect, capture } = await open(t, width)
    await pick()
    await press('改稿')
    await press('逐字替换')
    await field.fill('周六')
    const sent = page.waitForResponse('**/task.revise')
    await press('预览改稿')
    const prepared = await sent
    const plan = await prepared.json()
    assert.equal(plan.status, 'preview')
    await button('确认改稿').waitFor()
    const auth = prepared.request().headers().authorization!
    const before = inspect()
    const held = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
    if (interruption === 'early online') {
      await page.route('**/task.revise', async route => {
        held.resolve()
        await release.promise
        await route.abort('failed')
      }, { times: 1 })
    } else await page.context().setOffline(true)
    const failed = page.waitForEvent('requestfailed', req => req.url().endsWith('/task.revise'))
    await press('取消预览')
    if (interruption === 'leave') {
      await press('← 返回私聊')
      await page.getByLabel('私聊内容').waitFor()
      await failed
    } else {
      await held.promise
      await page.context().setOffline(true)
      await page.waitForFunction(() => !navigator.onLine)
    }
    const retired = page.waitForResponse(r => r.url().endsWith('/task.revise') &&
      r.request().postDataJSON().phase === 'cancel', { timeout: 2500 }).catch(error => {
      if (error.name !== 'TimeoutError') throw error
      return undefined
    })
    await page.context().setOffline(false)
    await page.waitForFunction(() => navigator.onLine)
    release.resolve()
    const original = (await failed).postDataJSON()
    assert.equal(original.phase, 'cancel')
    assert.equal(original.previewId, plan.previewId)
    const removed = await retired
    await capture('offline-' + interruption.replace(' ', '-'))
    // Reuse the actual session and exact preview. A missing retry would let this publish.
    const late = await page.request.post(site.url + '/api/v1/task.revise', {
      headers: { Authorization: auth }, data: { ...original, phase: 'confirm' },
    })
    const after = inspect()
    console.log(interruption, width, 'retire', removed?.status(), 'late confirm', late.status(), 'ledger delta',
      JSON.stringify(Object.fromEntries(Object.entries(after.counts).map(([k,n]) => [k,n-before.counts[k]!]))))
    assert.equal(late.status(), 422)
    assert.equal((await late.json()).error, 'clarify')
    assert.ok(removed)
    assert.equal((await removed.json()).status, 'cancelled')
    assert.deepEqual(removed.request().postDataJSON(), original)
    assert.ok(removed.request().headers().authorization === auth)
    assert.equal(await button('确认改稿').count(), 0)
    for (const table of ['versions', 'files', 'messages', 'reviews', 'receipts', 'revisions', 'progress']) {
      assert.equal(after.hashes[table], before.hashes[table], table)
    }
  })
}

for (const width of [1440, 375]) test('S17-A6 · offline logout never transfers cancellation to the next session ' + width,
  { timeout: 25000 }, async t => {
    const { page, pick, press, field, button, site, touch, attempts, inspect, capture } = await open(t, width)
    await pick()
    await press('改稿')
    await press('逐字替换')
    await field.fill('周六')
    const sent = page.waitForResponse('**/task.revise')
    await press('预览改稿')
    const prepared = await sent
    const plan = await prepared.json()
    assert.equal(plan.status, 'preview')
    await button('确认改稿').waitFor()
    const a = prepared.request().headers().authorization!
    const before = inspect()
    await page.context().setOffline(true)
    const failure = page.waitForEvent('requestfailed', req => req.url().endsWith('/task.revise'))
    await press('取消预览')
    const original = (await failure).postDataJSON()
    assert.equal(original.phase, 'cancel')
    assert.equal(original.previewId, plan.previewId)
    if (touch) await press('打开任务列表')
    await press('退出登录')
    await page.getByRole('alert').filter({ hasText: /无法确认服务端注销/ }).waitFor()
    const release = Promise.withResolvers<void>()
    await page.route('**/task.revise', async route => {
      await release.promise
      await route.continue()
    }, { times: 1 })
    const retried = page.waitForResponse('**/task.revise')
    try {
      await page.context().setOffline(false)
      await page.getByLabel('开发登录码').fill(credential(site, 'b'))
      const other = page.waitForRequest('**/task.list')
      await press('进入我的 Agent')
      assert.ok((await other).headers().authorization !== a)
      await page.getByText('今天想整理什么？').waitFor()
    } finally { release.resolve() }
    const response = await retried
    assert.ok(response.request().headers().authorization === a)
    assert.deepEqual(response.request().postDataJSON(), original)
    assert.equal((await response.json()).status, 'cancelled')
    const late = await page.request.post(site.url + '/api/v1/task.revise', {
      headers: { Authorization: a }, data: { ...original, phase: 'confirm' },
    })
    assert.equal(late.status(), 422)
    assert.equal((await late.json()).error, 'clarify')
    await page.context().setOffline(true)
    await page.waitForFunction(() => !navigator.onLine)
    await page.context().setOffline(false)
    await page.waitForFunction(() => navigator.onLine)
    assert.equal(attempts.length, 3)
    assert.equal(await field.count(), 0)
    assert.equal(await page.getByLabel('私聊内容').inputValue(), '')
    for (const secret of [phrase, proof, '周六', '开场安排']) assert.ok(!(await page.content()).includes(secret))
    const after = inspect()
    for (const table of ['versions', 'files', 'messages', 'reviews', 'receipts', 'revisions', 'progress']) {
      assert.equal(after.hashes[table], before.hashes[table], table)
    }
    await capture('cancel-clean-account')
    console.log(width, 'offline logout, original session cancellation only, late confirm', late.status(), 'no business changes')
  })
