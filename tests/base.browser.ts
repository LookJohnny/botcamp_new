import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { fixture } from './fixture.ts'

test('S01-R01 · browser renders live API health', async context => {
  const site = await fixture(context)
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  context.after(() => browser.close())
  const page = await browser.newPage()
  const health = page.waitForResponse(site.url + '/api/v1/health')
  await page.goto(site.url)
  const body = await (await health).json()
  assert.deepEqual(body, { version: 1, ok: true, site: site.id })
  await page.getByText('本地服务已连接', { exact: true }).waitFor()
  console.log('S01-R01', browser.version(), 'health=200, site matched')
})
