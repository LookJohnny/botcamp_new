import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { credential } from './driver.ts'
import { production } from './network-site.ts'

for (const [operation, open, field, preview] of [
  ['continue', '继续修改', '整稿修改要求', '预览续写'],
  ['shorten', '缩短稿件', '缩短要求', '预览缩短'],
] as const) test('Chrome · ' + operation + ' · reconnect the original request, cancel the running CLI and discard a late result',
  { timeout: 30000 }, async t => {
    const site = await production(t)
    const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: operation === 'continue' ? 1280 : 375, height: 820 } })
    page.setDefaultTimeout(6000)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.goto(site.url)
    await page.getByLabel('开发登录码').fill(credential(site, 'a'))
    await button('进入我的 Agent').click()
    const body = '两边的山林披上了新雪，走在前面的人挥了挥手。'
    await page.getByLabel('私聊内容').fill(body)
    await page.getByLabel('稿件标题').fill('雪地采访')
    await button('原样保存').click()
    await button(open).click()
    const text = page.getByLabel(field, { exact: true })
    const instruction = '沿用这段的语气，用一句话描述这个场面。'
    await text.fill(instruction)
    const records = () => ['versions', 'files', 'messages', 'draft_actions', 'receipts', 'progress', 'reviews'].map(table =>
      site.db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all())
    const original = records()
    const endpoint = site.url + '/api/v1/task.' + operation
    const calls: { phase: string, requestKey: string }[] = []
    page.on('request', req => { if (req.url() === endpoint) calls.push(req.postDataJSON()) })
    await button(preview).click()
    await page.getByRole('alert').filter({ hasText: '助手未连接' }).waitFor()
    assert.equal(await text.inputValue(), instruction)
    assert.deepEqual(site.calls(), [])
    assert.deepEqual(records(), original)
    await page.getByRole('dialog').getByRole('button', { name: '助手设置' }).click()
    await button('授权并启用 Claude Code').click()
    await button('停用助手').waitFor()
    await button('关闭设置').click()
    const candidate = '雪中的人挥了挥手。'
    site.respond({ body: candidate }, 1200)
    const response = (phase: string) => page.waitForResponse(r =>
      r.url() === endpoint && r.request().postDataJSON().phase === phase)
    const late = response('preview')
    await button('原请求重试').click()
    await site.waitCount(1)
    const cancelled = response('cancel')
    await button('取消预览').click()
    assert.equal((await (await cancelled).json()).status, 'cancelled')
    await button(preview).waitFor()
    assert.equal((await (await late).json()).ok, false)
    assert.equal(await text.inputValue(), instruction)
    assert.equal(await page.getByLabel('预览正文').count(), 0)
    assert.equal(await button('确认生成 V2').count(), 0)
    assert.deepEqual(calls.map(c => c.phase), ['preview', 'preview', 'cancel'])
    assert.equal(new Set(calls.map(c => c.requestKey)).size, 1)
    assert.deepEqual(site.calls(), [{ operation, body, instruction }])
    assert.deepEqual(records(), original)
    const state = site.db.prepare('SELECT state, proposal, receipt FROM agent_calls WHERE request_key=?').get(calls[0]!.requestKey)
    assert.deepEqual({ ...state }, { state: 'cancelled', proposal: null, receipt: null })
  })
