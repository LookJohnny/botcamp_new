import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { chromium } from 'playwright'
import { credential } from './driver.ts'
import { fixture } from './fixture.ts'

async function login(context: TestContext, width = 1280) {
  const site = await fixture(context)
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  context.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width, height: 850 } })
  page.setDefaultTimeout(4500)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto(site.url)
  await page.getByLabel('开发登录码').fill(credential(site, 'a'))
  await button('进入我的 Agent').click()
  const input = page.getByLabel('私聊内容')
  await input.waitFor()
  return { page, input, button, site }
}

test('私聊不从正文猜任务、版号或动作，未连接助手也可原样保存', async context => {
  const { page, input, button } = await login(context)
  const body = '「同名稿」第三版定稿'
  await input.fill(body)
  assert.equal(await page.locator('.compose .primary').innerText(), '整理成稿')
  await page.getByLabel('稿件标题').fill('现场记录')
  const sent = page.waitForRequest('**/task.submit')
  await button('原样保存').click()
  const payload = (await sent).postDataJSON()
  assert.deepEqual(payload, { action: 'save', text: body, title: '现场记录', requestKey: payload.requestKey })
  await page.locator('article pre').waitFor()
  assert.equal(await page.locator('article pre').textContent(), body)
})

test('窄屏 · 助手必须经本人启用，断开后输入保留，原请求重试', async context => {
  const { page, input, button } = await login(context, 375)
  const agent = { version: 1, ok: true, available: true, enabled: false, agentId: 'a'.repeat(64) }
  const changes: unknown[] = []
  await page.route('**/agent.info', route => route.fulfill({ json: agent }))
  await page.route('**/agent.configure', route => {
    const body = route.request().postDataJSON()
    changes.push(body)
    agent.enabled = body.enabled
    return route.fulfill({ json: agent })
  })
  const calls: string[] = []
  await page.route('**/task.submit', route => {
    calls.push(route.request().postData()!)
    return route.fulfill({ status: 503, json: { version: 1, ok: false, error: 'disconnected' } })
  })
  const original = '给「计划书」补一句：别急着修改，先想想。'
  await input.fill(original)
  await button('助手设置').click()
  await page.getByRole('dialog').getByText(/云端/).waitFor()
  assert.deepEqual(changes, [])
  await button('授权并启用 Claude Code').click()
  await button('停用助手').click()
  await button('关闭设置').click()
  assert.deepEqual(changes, [{ enabled: true, agentId: agent.agentId }, { enabled: false }])
  await button('整理成稿').click()
  await page.getByRole('alert').filter({ hasText: '助手未连接' }).waitFor()
  assert.equal(await input.inputValue(), original)
  await button('重试整理').click()
  await page.getByRole('alert').filter({ hasText: '助手未连接' }).waitFor()
  assert.equal(calls.length, 2)
  assert.equal(calls[0], calls[1])
  assert.equal(JSON.parse(calls[0]!).text, original)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
})

async function savedDraft(context: TestContext, width = 1280) {
  const app = await login(context, width)
  await app.input.fill('选定原句。\n剩余内容。')
  await app.page.getByLabel('稿件标题').fill('新题')
  await app.button('原样保存').click()
  await app.page.locator('article .selectable').waitFor()
  return app
}

test('HTTP 模拟 · 逐字替换保留整段字面指令，助手改写不限制问法', async context => {
  const { page, button } = await savedDraft(context)
  const calls: Record<string, unknown>[] = []
  await page.route('**/task.revise', route => {
    const body = route.request().postDataJSON()
    calls.push(body)
    const status = body.phase === 'cancel' ? 'cancelled' : 'preview'
    return route.fulfill({ json: status === 'cancelled' ? { version: 1, ok: true, status } : {
      version: 1, ok: true, status, requestKey: body.requestKey, previewId: crypto.randomUUID(),
      engine: body.literal ? 'direct' : 'model', replacement: body.literal ? body.instruction : '新的候选。',
      expiresAt: Date.now() + 60000,
    } })
  })
  await page.locator('article .selectable').evaluate(el => window.getSelection()!.setBaseAndExtent(el.firstChild!, 0, el.firstChild!, 5))
  await button('回复').click()
  await button('改稿').click()
  await button('逐字替换').click()
  const input = page.getByLabel('改稿要求', { exact: true })
  const literal = '  改成「不要改了，这是真的么？」\n原样保留。 '
  await input.fill(literal)
  await button('预览改稿').click()
  await page.getByLabel('替换后').waitFor()
  assert.equal(await page.getByLabel('替换后').textContent(), literal)
  assert.equal(calls[0]?.literal, true)
  assert.equal(calls[0]?.instruction, literal)
  await button('取消预览').click()
  await button('助手改写').click()
  const instruction = '像刚从雪山上下来的人那样，少一点华丽的铺垫。'
  await input.fill(instruction)
  await button('预览改稿').click()
  await page.getByLabel('替换后').waitFor()
  assert.equal(await page.getByLabel('替换后').textContent(), '新的候选。')
  assert.deepEqual(calls.map(r => r.phase), ['preview', 'cancel', 'preview'])
  assert.equal(calls[2]?.instruction, instruction)
  assert.equal(calls[2]?.mode, 'rewrite')
  assert.equal(calls[2]?.literal, undefined)
  await button('取消预览').click()
})

test('HTTP 模拟 · 续写和缩短预览只在核对后确认，取消与重试沿用同一请求', async context => {
  const { page, button } = await savedDraft(context, 375)
  for (const [open, field, preview, op] of [
    ['继续修改', '整稿修改要求', '预览续写', 'task.continue'],
    ['缩短稿件', '缩短要求', '预览缩短', 'task.shorten'],
  ] as const) {
    const calls: Record<string, unknown>[] = []
    const previewId = crypto.randomUUID()
    const candidate = '  两行候选。\n保留换行。\n'
    await page.route('**/' + op, route => {
      const body = route.request().postDataJSON()
      calls.push(body)
      if (calls.length === 1) return route.fulfill({ status: 503, json: { version: 1, ok: false, error: 'unknown' } })
      if (body.phase === 'cancel') return route.fulfill({ json: { version: 1, ok: true, status: 'cancelled' } })
      return route.fulfill({ json: { version: 1, ok: true, status: 'preview', previewId, body: candidate, expiresAt: Date.now() + 60000 } })
    })
    await button(open).click()
    const text = '沿着刚才的语气，保留最重要的承诺，最多写两行。'
    await page.getByLabel(field, { exact: true }).fill(text)
    await button(preview).click()
    await page.getByRole('alert').filter({ hasText: '无法确认助手是否已完成。请保留原请求核对结果，不要重新生成。' }).waitFor()
    await button('原请求重试').click()
    await page.getByLabel('预览正文').waitFor()
    assert.equal(await page.getByLabel('预览正文').textContent(), candidate)
    assert.deepEqual(calls[0], calls[1])
    assert.equal(calls[0]?.instruction, text)
    await button('取消预览').click()
    await button(preview).waitFor()
    assert.equal(await page.getByLabel(field, { exact: true }).inputValue(), text)
    assert.deepEqual(calls.map(c => c.phase), ['preview', 'preview', 'cancel'])
    assert.equal(calls[2]?.previewId, previewId)
    assert.equal(calls[2]?.requestKey, calls[0]?.requestKey)
    await button('取消').click()
  }
})
