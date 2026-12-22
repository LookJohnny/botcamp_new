import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { chromium, type Locator } from 'playwright'
import type { ResponseFor } from '../packages/contracts/index.ts'
import { revokeBefore } from './chrome-service.ts'
import { connect, credential, success } from './driver.ts'
import { enable, production } from './network-site.ts'

const title = '航海日记'
const instruction = '  上回航海那份，倒数第二稿留作定稿吧。\n旧港那篇还要接着写。'
const choices = [{ index: 1, number: 2, action: 'finalize' }, { index: 0, number: 1, action: 'continue' }]
const send = '发送所选并获取建议'

async function setup(t: TestContext, width: number, authorized = true) {
  const site = await production(t)
  const call = authorized ? await enable(t, site) : await connect(t, site, 'a', 'http')
  async function seed(name: string, text: string) {
    const first = await call('task.submit', { action: 'save', title: name, text, requestKey: crypto.randomUUID() })
    success(first)
    let versionId: string = first.versionId
    for (const addition of ['潮水退了。', '大家回家了。']) {
      const appended: ResponseFor<'task.append'> = await call('task.append', { taskId: first.taskId, baseVersionId: versionId,
        expectedLatestVersionId: versionId, instruction: '追加', text: addition, requestKey: crypto.randomUUID() })
      success(appended)
      versionId = appended.versionId
    }
    const draft = await call('task.read', { taskId: first.taskId })
    success(draft)
    return draft
  }
  const first = await seed(title, '北方灯塔。')
  await seed('未勾选的账目', '隐藏的原件。')
  const second = await seed(title, '旧港细雨。')
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  t.after(() => browser.close())
  const touch = width === 375
  const page = await browser.newPage({ viewport: { width, height: touch ? 812 : 900 }, isMobile: touch, hasTouch: touch })
  page.setDefaultTimeout(5000)
  const click = (locator: Locator) => touch ? locator.tap() : locator.click()
  const press = (name: string) => click(page.getByRole('button', { name, exact: true }))
  const field = page.getByLabel('私聊内容')
  const dialog = page.getByRole('dialog', { name: '私聊 · 继续修改' })
  const panel = dialog.locator('details')
  const results = panel.getByRole('group', { name: '助手建议' }).getByRole('button')
  const issues: string[] = []
  page.on('pageerror', err => issues.push(err.name))
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === site.url) return route.continue()
    issues.push('unexpected origin')
    return route.abort()
  })
  t.after(() => assert.deepEqual(issues, []))
  async function login(actor: 'a' | 'b' = 'a') {
    await page.goto(site.url)
    await page.getByLabel('开发登录码').fill(credential(site, actor))
    await press('进入我的 Agent')
    await field.waitFor()
  }
  async function start(value = instruction) {
    await field.fill(value)
    await press('选择底稿')
    await dialog.locator('.choices button').first().waitFor()
    await click(dialog.getByText('请助手建议底稿', { exact: true }))
    assert.ok((await dialog.locator('.request').textContent())!.endsWith(value))
    for (const wording of ['完整要求', '标题', '最新版号', '最多 8 项', '云端', '费用']) {
      assert.ok((await panel.innerText()).includes(wording), wording)
    }
    assert.equal(await panel.getByRole('checkbox', { checked: true }).count(), 0)
    assert.ok(await panel.getByRole('button', { name: send }).isDisabled())
    for (const task of [first, second]) {
      const label = panel.locator('label').filter({ hasText: task.taskId.slice(0, 8) })
      assert.ok((await label.innerText()).includes(title + ' · V3'))
      await click(label.getByRole('checkbox'))
    }
  }
  const facts = () => ['tasks','messages','versions','files','draft_actions','receipts','reviews','progress','revision_jobs',
    'revision_previews','revisions'].map(table => site.db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all())
  async function capture(name: string) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('dialog[open]')].every(node => node.scrollWidth <= node.clientWidth)))
    if (!process.env.BC_EVIDENCE) return
    const folder = join(process.env.BC_EVIDENCE, 'network-targets', String(width))
    mkdirSync(folder, { recursive: true })
    await page.screenshot({ path: join(folder, name + '.png') })
  }
  await login()
  console.log('pnpm start', browser.version(), width, 'emulated touch', touch)
  return { site, call, first, second, page, press, click, field, dialog, panel, results, facts, start, capture, login }
}

for (const width of [1440, 375]) {
  test('S14 · explicitly scoped same-title suggestions, choose V2 and separately confirm before cold reopen ' + width,
    { timeout: 30000 }, async t => {
      const { site, first, second, page, press, click, field, dialog, results, facts, start, capture, login } = await setup(t, width)
      const before = facts()
      site.respond({ choices })
      await start()
      assert.deepEqual(site.calls(), [])
      await capture('scope')
      const sent = page.waitForResponse('**/task.choose')
      await press(send)
      const response = await sent
      const request = response.request().postDataJSON()
      assert.ok(request.requestKey)
      assert.deepEqual(request, { instruction, requestKey: request.requestKey,
        targets: [second, first].map(task => ({ taskId: task.taskId, versionId: task.history[2]!.versionId })) })
      assert.equal(response.status(), 200)
      await results.last().waitFor()
      assert.equal(await results.count(), 2)
      assert.deepEqual(site.calls(), [{ operation: 'choose', instruction, tasks: [{ title, latest: 3 }, { title, latest: 3 }] }])
      assert.ok((await results.first().innerText()).includes(first.taskId.slice(0, 8)))
      assert.ok((await results.last().innerText()).includes(second.taskId.slice(0, 8)))
      assert.match(await results.first().innerText(), /V2.*定稿/s)
      assert.match(await results.last().innerText(), /V1.*继续修改/s)
      assert.deepEqual(facts(), before)
      await capture('suggestions')
      const read = page.waitForResponse('**/task.read')
      await click(results.first())
      assert.equal((await read).request().postDataJSON().taskId, first.taskId)
      assert.equal(await page.locator('article pre').textContent(), first.history[1]!.body)
      assert.equal(await page.locator('article').getAttribute('data-version'), first.history[1]!.versionId)
      await press('继续修改')
      assert.equal(await page.getByLabel('整稿修改要求').inputValue(), instruction)
      await press('取消')
      await press('标为定稿')
      assert.deepEqual(facts(), before)
      await press('确认定稿 V2')
      await page.getByRole('status').filter({ hasText: '已把 V2 标为定稿。' }).waitFor()
      assert.equal(site.calls().length, 1)
      await press('← 返回私聊')
      assert.equal(await field.inputValue(), instruction)
      await page.goto('about:blank')
      await site.restart()
      await login()
      if (width === 375) await press('打开任务列表')
      await click(page.locator('nav [data-task="' + first.taskId + '"]'))
      await press('个人定稿 V2')
      assert.equal(await page.locator('article pre').textContent(), first.history[1]!.body)
      assert.equal(await dialog.count(), 0)
      assert.equal(site.db.prepare('SELECT COUNT(*) n FROM versions').get()!.n, 9)
      assert.equal(site.db.prepare('SELECT COUNT(*) n FROM receipts').get()!.n, 10)
      assert.equal(site.calls().length, 1)
      await capture('cold')
    })

  test('S14 · lost suggestion replay uses the same key and a later head invalidates the chosen version ' + width,
    { timeout: 25000 }, async t => {
      const { site, first, call, page, press, click, field, dialog, results, facts, start, capture } = await setup(t, width)
      site.respond({ choices })
      await start()
      const keys: string[] = []
      page.on('request', req => { if (req.url().endsWith('/task.choose')) keys.push(req.postDataJSON().requestKey) })
      await page.route('**/task.choose', async route => {
        assert.equal((await route.fetch()).status(), 200)
        await route.abort('failed')
      }, { times: 1 })
      const before = facts()
      await press(send)
      await press('重试获取建议')
      await results.first().waitFor()
      assert.ok(keys[0])
      assert.deepEqual(keys, [keys[0], keys[0]])
      assert.deepEqual(facts(), before)
      assert.equal(site.calls().length, 1)
      const versionId = first.history[2]!.versionId
      success(await call('task.append', { taskId: first.taskId, baseVersionId: versionId, expectedLatestVersionId: versionId,
        instruction: '另一次编辑', text: '后来又下起了雨。', requestKey: 'advance' }))
      const advanced = facts()
      await click(results.first())
      await dialog.getByRole('alert').filter({ hasText: '重新选择' }).waitFor()
      await capture('stale')
      await press('取消')
      assert.equal(await field.inputValue(), instruction)
      assert.deepEqual(facts(), advanced)
      assert.equal(site.calls().length, 1)
    })

  for (const initial of ['ready','failed']) test('S14 · renewed consent requires fresh, explicit selection after ' + initial + ' ' + width, async t => {
    const { site, call, page, press, dialog, field, results, facts, start, capture } = await setup(t, width)
    const before = facts()
    const keys: string[] = []
    page.on('request', req => {
      if (req.url().endsWith('/task.choose') && req.postDataJSON().targets) keys.push(req.postDataJSON().requestKey)
    })
    site.respond(initial === 'ready' ? { choices } : { clarify: true })
    await start()
    await press(send)
    if (initial === 'ready') await results.first().waitFor()
    else await dialog.getByRole('alert').filter({hasText: '手动选择'}).waitFor()
    await press('取消')
    site.respond({ choices })
    success(await call('agent.configure', { enabled: false }))
    await enable(t, site)
    await start()
    const retry = page.waitForResponse('**/task.choose')
    await press(send)
    assert.deepEqual((await retry).status(), 409)
    await dialog.getByRole('alert').filter({ hasText: '重新选择' }).waitFor()
    assert.deepEqual(keys, [keys[0], keys[0]])
    assert.equal(site.calls().length, 1)
    await press('取消')
    assert.equal(await field.inputValue(), instruction)
    await start()
    assert.equal(site.calls().length, 1)
    await press(send)
    await results.first().waitFor()
    assert.equal(keys.length, 3)
    assert.notEqual(keys[2], keys[0])
    assert.equal(site.calls().length, 2)
    assert.deepEqual(facts(), before)
    await capture('renewed-' + initial)
  })

  test('S14 · disconnected, clarification, manual choice and account change do not disclose or write ' + width,
    { timeout: 25000 }, async t => {
      const { site, page, press, click, field, dialog, panel, facts, start } = await setup(t, width, false)
      const before = facts()
      await start()
      await press(send)
      await panel.getByRole('alert').filter({ hasText: '助手未连接' }).waitFor()
      assert.deepEqual(site.calls(), [])
      await enable(t, site)
      site.respond({ clarify: true })
      await press('重试获取建议')
      await panel.getByRole('alert').filter({ hasText: '手动选择' }).waitFor()
      assert.equal(site.calls().length, 1)
      await click(dialog.locator('.choices button').first())
      assert.equal(await page.getByLabel('整稿修改要求').inputValue(), instruction)
      assert.equal(await dialog.locator('select').inputValue(), '')
      await press('取消')
      assert.equal(await field.inputValue(), instruction)
      if (width === 375) await press('打开任务列表')
      await press('退出登录')
      await page.getByLabel('开发登录码').fill(credential(site, 'b'))
      await press('进入我的 Agent')
      await field.waitFor()
      assert.equal(await field.inputValue(), '')
      assert.ok(!(await page.content()).includes(title))
      assert.deepEqual(facts(), before)
    })
}

test('S14 · only eight explicitly checked titles cross the process boundary, including after pagination', async t => {
  const { page, call, site, press, click, field, panel, results, facts, capture } = await setup(t, 375)
  for (let n = 1; n <= 6; n++) {
    success(await call('task.submit', { action: 'save', text: '不可发送的正文', title: '新稿 ' + n, requestKey: 'extra-' + n }))
  }
  const before = facts()
  await field.fill(instruction)
  await press('选择底稿')
  await press('加载更多任务')
  await page.locator('.choices button').nth(8).waitFor()
  await click(panel.locator('summary'))
  const boxes = panel.getByRole('checkbox')
  assert.equal(await boxes.count(), 9)
  for (let i = 0; i < 8; i++) await click(boxes.nth(i))
  assert.ok(await boxes.last().isDisabled())
  await click(boxes.nth(7))
  assert.ok(await boxes.last().isEnabled())
  await click(boxes.last())
  assert.deepEqual(site.calls(), [])
  site.respond({ choices: [{ index: 7, number: 1, action: 'open' }] })
  await press(send)
  await results.first().waitFor()
  assert.deepEqual(site.calls(), [{ operation: 'choose', instruction, tasks: [
    ...[6,5,4,3,2,1].map(n => ({ title: '新稿 ' + n, latest: 1 })), { title, latest: 3 }, { title, latest: 3 },
  ] }])
  await capture('eight')
  assert.deepEqual(facts(), before)
})

test('S14 · an unknown CLI result survives reopening and retry, expired identity blocks the suggested read', async t => {
  const { site, page, press, click, field, panel, results, facts, start } = await setup(t, 1440)
  const before = facts()
  const keys: string[] = []
  page.on('request', req => {
    if (req.url().endsWith('/task.choose') && req.postDataJSON().targets) keys.push(req.postDataJSON().requestKey)
  })
  site.respond({}, 0, true)
  await start()
  await press(send)
  await panel.getByRole('alert').filter({ hasText: '无法确认' }).waitFor()
  await press('取消')
  assert.equal(await field.inputValue(), instruction)
  site.respond({ choices })
  await start()
  await press(send)
  await panel.getByRole('alert').filter({ hasText: '无法确认' }).waitFor()
  assert.ok(keys[0])
  assert.deepEqual(keys, [keys[0], keys[0]])
  assert.equal(site.calls().length, 1)
  await press('取消')
  await start('另一个要求，选这份。')
  await press(send)
  await results.first().waitFor()
  assert.notEqual(keys[2], keys[0])
  await revokeBefore(page, site.url, 'task.read')
  const denied = page.waitForResponse('**/task.read')
  await click(results.first())
  assert.equal((await denied).status(), 401)
  await page.getByLabel('开发登录码').waitFor()
  for (const content of [title, '另一个要求，选这份。', '北方灯塔。']) assert.ok(!(await page.content()).includes(content))
  assert.equal(site.calls().length, 2)
  assert.deepEqual(facts(), before)
})

for (const width of [1440,375]) for (const event of ['superseded','read failure','expiry','hidden'] as const) {
  test('Whole draft · ' + event + ' keeps the request without resubmitting ' + width, async t => {
    const { site, first, page, press, dialog, field, facts, capture } = await setup(t,width)
    const before = facts()
    const phases: string[] = []
    let rival = 0
    if (event === 'expiry') await page.clock.install()
    await field.fill(instruction)
    await press('选择底稿')
    await dialog.locator('.choices button').filter({ hasText: first.taskId.slice(0,8) }).click()
    await dialog.locator('select').selectOption({ label: 'V2' })
    site.respond({ body: '新的续写候选。' })
    await page.route('**/task.continue', async route => {
      const request = route.request().postDataJSON()
      phases.push(request.phase)
      if (request.phase === 'confirm' || (event === 'hidden' && request.phase === 'cancel')) {
        // A second client of the very same session, with its own key.
        const { previewId, ...scope } = request
        assert.ok(previewId)
        const next = await route.fetch({ postData: { ...scope, requestKey:'replacement', phase:'preview', instruction:'另一种要求' } })
        assert.equal(next.status(), 200)
        assert.equal((await next.json()).status, 'preview')
        const denied = await route.fetch({ postData: { ...request, phase:'confirm' } })
        assert.equal(denied.status(),409)
        assert.equal((await denied.json()).error,'stale')
        rival++
      }
      await route.continue()
    })
    await press('预览续写')
    await dialog.getByLabel('预览正文').waitFor()
    if (event === 'expiry') {
      await page.clock.fastForward(301000)
    } else if (event === 'hidden') {
      await page.evaluate(() => {
        Object.defineProperty(document,'hidden',{value:true,configurable:true})
        document.dispatchEvent(new Event('visibilitychange'))
        Reflect.deleteProperty(document,'hidden')
      })
    } else {
      if (event === 'read failure') await page.route('**/task.read', route => route.abort('failed'), { times: 1 })
      await press('确认生成 V4')
    }
    const alert = dialog.getByRole('alert')
    await alert.waitFor({ timeout: 3000 })
    const message = await alert.innerText()
    console.log(width,event,message,phases,site.calls().length)
    assert.ok(message.includes(event === 'expiry' ? '预览已过期' :
      event === 'read failure' ? '无法核实底稿' : '原预览已失效，要求已保留，请重新预览后确认'))
    assert.deepEqual(phases,['preview',event === 'expiry' || event === 'hidden' ? 'cancel' : 'confirm'])
    assert.ok(await dialog.getByRole('button',{name:'关闭',exact:true}).isEnabled())
    assert.equal(rival,Number(event !== 'expiry'))
    assert.equal(await dialog.getByLabel('整稿修改要求').inputValue(),instruction)
    assert.equal(await dialog.getByLabel('预览正文').count(),0)
    assert.equal(site.calls().length,1+rival)
    assert.deepEqual(facts(),before)
    await capture('whole-' + event.replace(' ','-'))
    if (event === 'hidden') {
      await press('预览续写')
      await dialog.getByLabel('预览正文').waitFor()
      assert.deepEqual(phases,['preview','cancel','preview'])
      assert.equal(site.calls().length,3)
      assert.deepEqual(facts(),before)
    }
  })
}

for (const width of [1440,375]) for (const mode of ['organize','continue'] as const)
  test('Renewed authorization never resubmits a retired ' + mode + ' automatically ' + width,async t=>{
    const {site,call,first,page,press,field,dialog,facts,capture}=await setup(t,width)
    const before=facts()
    const keys:string[]=[]
    const path=mode==='organize'?'task.submit':'task.continue'
    page.on('request',request=>{
      if(request.url().endsWith('/'+path)) keys.push(request.postDataJSON().requestKey)
    })
    await field.fill(instruction)
    if (mode==='organize') {
      site.respond(null,0,true)
      const pending=page.waitForResponse('**/'+path)
      await press('整理成稿')
      assert.equal((await (await pending).json()).error,'unknown')
      await page.getByRole('button',{name:'重试整理'}).waitFor()
    } else {
      await press('选择底稿')
      await dialog.locator('.choices button').filter({hasText:first.taskId.slice(0,8)}).click()
      await dialog.locator('select').selectOption({label:'V2'})
      await dialog.getByLabel('整稿修改要求').fill(instruction+'补充意见')
      site.respond({body:'第一次提议。'})
      await press('预览续写')
      await dialog.getByLabel('预览正文').waitFor()
    }
    success(await call('agent.configure',{enabled:false}))
    await enable(t,site)
    const pending=page.waitForResponse('**/'+path)
    await press(mode==='organize'?'重试整理':'确认生成 V4')
    assert.equal((await (await pending).json()).error,'stale')
    await page.getByRole('alert').filter({hasText:mode==='organize'?'重新整理':'原预览已失效'}).waitFor()
    assert.deepEqual(keys,[keys[0],keys[0]])
    assert.deepEqual(facts(),before)
    assert.equal(site.calls().length,1)
    await capture('renew-'+mode)
    if (mode==='organize') {
      assert.equal(await field.inputValue(),instruction)
      site.respond({title:'新任务',body:'再次明确整理。'})
      const delivered=page.waitForResponse('**/'+path)
      await press('整理成稿')
      assert.equal((await delivered).status(),200)
    } else {
      assert.equal(await dialog.getByLabel('整稿修改要求').inputValue(),instruction+'补充意见')
      site.respond({body:'第二次提议。'})
      await press('预览续写')
      await dialog.getByLabel('预览正文').waitFor()
      assert.deepEqual(facts(),before)
    }
    assert.equal(keys.length,3)
    assert.notEqual(keys[2],keys[0])
    assert.equal(site.calls().length,2)
  })
