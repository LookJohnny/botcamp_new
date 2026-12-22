import { select } from './selection.ts'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium, type Page } from 'playwright'
import { fixture } from './fixture.ts'
import { initSite, openSite } from '../src/site.ts'
import { enable, production } from './network-site.ts'
import { connect, credential, success } from './driver.ts'
import { content, expected, phrase, prefix, replacement, sample } from './b03-fixture.ts'

async function capture(page: Page, name: string) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    document.querySelector('.room')!.scrollWidth <= document.querySelector('.room')!.clientWidth), true)
  if (!process.env.BC_EVIDENCE) return
  mkdirSync(process.env.BC_EVIDENCE, { recursive: true })
  await page.screenshot({ path: join(process.env.BC_EVIDENCE, 'b03-' + name + '.png') })
}

for (const width of [1440, 375]) test('R24/R25 · Chrome V3 second occurrence → V6, ' + width,
  { timeout: 45000 }, async t => {
    const site = await fixture(t)
    const seed = sample(site.db)
    // The desktop sample deliberately looks like a command. A literal field
    // preserves its quotes and verb. The narrow sample supplies plain text.
    const edit = { ...seed, instruction: width === 375 ? replacement : seed.instruction }
    const literalBody = edit.instruction
    const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
    t.after(() => browser.close())
    const touch = width === 375
    const viewport = { width, height: touch ? 812 : 960 }
    const options = { viewport, hasTouch: touch, isMobile: touch, locale: 'zh-CN' }
    let page = await browser.newPage(options)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const press = (name: string) => touch ? button(name).tap() : button(name).click()
    const menu = async () => { if (touch) await press('打开任务列表') }
    const open = async () => {
      await menu()
      const task = page.locator('nav [data-task="' + edit.taskId + '"]')
      if (touch) await task.tap()
      else await task.click()
      await page.locator('article').waitFor()
    }
    const login = async (actor: 'a' | 'b') => {
      page.setDefaultTimeout(5000)
      await page.goto(site.url)
      await page.getByLabel('开发登录码').fill(credential(site, actor))
      await press('进入我的 Agent')
      await page.getByLabel('私聊内容').waitFor()
    }
    const step = (name: string) => capture(page, width + '-' + name)
    const field = () => page.getByLabel('改稿要求')
    await login('a')
    await open()
    assert.equal(await page.locator('article').getAttribute('data-version'), edit.expectedLatestVersionId)
    await press('查看 V3')
    assert.equal(await page.locator('article pre').textContent(), content)
    const pick = async () => {
      await select(page, touch, prefix.length, prefix.length + phrase.length)
      await step(await field().count() ? 'reselected' : 'selected')
      await press('回复')
      await page.getByText('邀请稿.txt · 引用 V3', { exact: true }).waitFor()
      assert.equal(await page.locator('.quotation div').textContent(), phrase)
    }
    await pick()
    await field().fill(edit.instruction)
    await step('quoted')
    await press('取消引用')
    assert.equal(await field().inputValue(), edit.instruction)
    assert.equal(await button('发送').isDisabled(), true)
    await step('cancel')
    await pick()
    assert.equal(await field().inputValue(), edit.instruction)
    await press('改稿')
    await press('逐字替换')
    const preparing = page.waitForResponse('**/task.revise')
    await press('预览改稿')
    const prepared = await preparing
    const preview = await prepared.json()
    assert.equal(preview.status, 'preview')
    assert.equal(preview.replacement, literalBody)
    assert.deepEqual(prepared.request().postDataJSON(), { ...edit, requestKey: preview.requestKey,
      phase: 'preview', mode: 'replace', literal: true })
    assert.equal(await page.getByLabel('替换后').textContent(), literalBody)
    assert.equal(await page.locator('.versions button').count(), 5)
    await step('preview')
    const pending = page.waitForResponse(site.url + '/api/v1/task.revise')
    await press('确认改稿')
    const response = await pending
    const sent = response.request().postDataJSON()
    assert.deepEqual(sent, { ...edit, requestKey: preview.requestKey, mode: 'replace',
      phase: 'confirm', previewId: preview.previewId, literal: true })
    const result = await response.json()
    assert.equal(result.status, 'completed')
    assert.equal(result.requestKey, sent.requestKey)
    assert.equal(result.sourceRevision, 3)
    assert.equal(result.resultRevision, 6)
    const verify = async () => {
      const article = page.locator('article')
      await button('查看 V6').waitFor()
      assert.equal(await article.getAttribute('data-receipt'), result.receiptId)
      assert.equal(await article.getAttribute('data-version'), result.versionId)
      assert.equal(await article.locator('pre').textContent(), expected(literalBody))
      await page.getByText('基于 V3 只改选中处', { exact: true }).waitFor()
      await page.getByText('附注 · keep 3', { exact: true }).waitFor()
      assert.equal(await article.getAttribute('data-task'), edit.taskId)
    }
    await verify()
    await step('delivered')
    await press('← 返回私聊')
    await open()
    await verify()
    await page.reload()
    await page.getByLabel('开发登录码').waitFor()
    await page.context().close()
    page = await browser.newPage(options)
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Network.clearBrowserCache')
    await login('a')
    await open()
    await verify()
    await page.locator('summary').click()
    await page.locator('details').scrollIntoViewIfNeeded()
    await step('reopened')
    const observer = await connect(t, site, 'a', 'mcp')
    const saved = await observer('task.read', { taskId: edit.taskId })
    success(saved)
    assert.equal(saved.history.length, 6)
    assert.equal(saved.history[5]!.versionId, result.versionId)
    assert.equal(saved.history[5]!.receiptId, result.receiptId)
    assert.equal(saved.history[5]!.baseVersionId, edit.baseVersionId)
    assert.equal(saved.discussion.length, 6)
    await press('查看 V3')
    assert.equal(await page.locator('article pre').textContent(), content)
    await select(page, touch, 3, prefix.length + 4)
    await press('回复')
    assert.equal(await page.locator('.quotation div').textContent(), content.slice(3, prefix.length + 4))
    await field().fill('甲的私密要求')
    await menu()
    const logout = page.waitForResponse(site.url + '/api/v1/session.logout')
    await press('退出登录')
    assert.equal((await logout).status(), 200)
    await login('b')
    await menu()
    await page.getByText('还没有私人稿件', { exact: true }).waitFor()
    for (const marker of [edit.taskId, phrase, '甲的私密要求', result.receiptId]) {
      assert.equal((await page.content()).includes(marker), false)
    }
    console.log(browser.version(), viewport, 'touch emulation', touch, 'reload, cleared cache, MCP, logout', result)
  })

test('R05/R10 · questions, stale selection, lost response and retry keep the instruction', async t => {
  let selected!: ReturnType<typeof sample>
  const site = await production(t, dir => {
    initSite(dir)
    const { db } = openSite(dir)
    try { selected = sample(db) } finally { db.close() }
  })
  const edit = { ...selected, instruction: replacement }
  await enable(t, site)
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(5000)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto(site.url)
  await page.getByLabel('开发登录码').fill(credential(site, 'a'))
  await click('进入我的 Agent')
  await page.locator('nav [data-task]').click()
  await click('查看 V3')
  const quote = async () => {
    await select(page, false, edit.start, edit.end)
    await click('回复')
  }
  await quote()
  const field = page.getByLabel('改稿要求')
  await click('问字数或原意')
  const questions = [['字数？', '含标点共 24 字。'], ['核实原意', '原句指寻找技能互补的创作者。']] as const
  for (const [question, expectedAnswer] of questions) {
    site.respond({ answer: expectedAnswer })
    await field.fill(question)
    const answer = page.waitForResponse('**/task.revise')
    await click('发送')
    assert.equal((await answer).request().postDataJSON().phase, 'ask')
    assert.equal((await (await answer).json()).status, 'readonly')
    await page.getByRole('alert').filter({ hasText: expectedAnswer }).waitFor()
    assert.equal(await page.locator('.versions button').count(), 5)
  }
  assert.deepEqual(site.calls(), questions.map(([instruction]) => ({ operation: 'ask', excerpt: phrase, instruction })))
  assert.equal(site.db.prepare('SELECT count(*) n FROM receipts').get()!.n, 0)
  await field.fill(edit.instruction)
  const cli = await connect(t, site, 'a', 'cli')
  await click('改稿')
  await click('逐字替换')
  const other = { ...edit, mode: 'replace', instruction: '另一端的结果', literal: true }
  const preview = await cli('task.revise', { ...other, phase: 'preview' })
  assert.ok(preview.ok && preview.status === 'preview')
  const saved = await cli('task.revise', { ...other, phase: 'confirm', previewId: preview.previewId })
  assert.ok(saved.ok && saved.status === 'completed')
  await click('预览改稿')
  await page.getByText(/稿件或选区已更新/).waitFor()
  assert.equal(await field.inputValue(), edit.instruction)
  await capture(page, 'stale')
  await quote()
  await click('改稿')
  await click('逐字替换')
  await click('预览改稿')
  assert.equal(await page.getByLabel('替换后').textContent(), replacement)
  const keys: string[] = []
  page.on('request', req => {
    if (req.url().endsWith('/task.revise')) keys.push(req.postDataJSON().requestKey)
  })
  await page.route('**/task.revise', async route => {
    await route.fetch()
    await route.abort()
  }, { times: 1 })
  await click('确认改稿')
  await page.getByRole('alert').waitFor()
  assert.equal(await field.inputValue(), edit.instruction)
  await click('原请求重试')
  await page.getByText('已从 V3 生成 V7，只改了引用处。').waitFor()
  assert.equal(await page.locator('article pre').textContent(), expected(replacement))
  assert.equal(new Set(keys).size, 1)
  assert.equal(keys.length, 2)
  assert.equal(site.db.prepare('SELECT count(*) n FROM receipts').get()!.n, 2)
})

test('F51 · from empty account, cancel the first Friday and reselect the second', async t => {
  const site = await fixture(t)
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(5000)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto(site.url)
  await page.getByLabel('开发登录码').fill(credential(site, 'b'))
  await click('进入我的 Agent')
  await page.getByLabel('私聊内容').fill('周五 / 周五')
  await page.getByLabel('稿件标题').fill('开拍时间')
  await click('原样保存')
  const before = '周五 / 周五'
  await page.locator('article .selectable').waitFor()
  await select(page, false, 0, 2)
  await click('回复')
  const field = page.getByLabel('改稿要求')
  await field.fill('周六')
  await click('取消引用')
  await select(page, false, 5, 7)
  await click('回复')
  assert.equal(await field.inputValue(), '周六')
  await click('改稿')
  await click('逐字替换')
  await click('预览改稿')
  assert.equal(await page.getByLabel('替换后').textContent(), '周六')
  await click('确认改稿')
  await click('查看 V2')
  assert.equal(await page.locator('article pre').textContent(), '周五 / 周六')
  await capture(page, 'friday')
  await click('查看 V1')
  assert.equal(await page.locator('article pre').textContent(), before)
})
