import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { chromium, type Page } from 'playwright'
import { initSite } from '../src/site.ts'
import { connect, counts, credential, material, success } from './driver.ts'
import { fixture } from './fixture.ts'

async function launch(dir: string) {
  const child = spawn(process.execPath, ['src/server.ts'], { env: { BC_DATA: dir, PORT: '0' } })
  const [data] = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => { throw Error('Server exited during startup') }),
  ])
  const url = String(data).trim()
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
  return {
    url, dir, async close() {
      if (child.exitCode !== null) return
      const exit = once(child, 'exit')
      child.kill('SIGTERM')
      const [code] = await exit
      assert.equal(code, 0)
    },
  }
}

function inspect(dir: string, expected: number) {
  const db = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true })
  try {
    counts(db, expected)
    return db.prepare('SELECT id, CAST(body AS BLOB) AS bytes FROM versions').get()
  } finally {
    db.close()
  }
}

async function capture(page: Page, file: string) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  if (process.env.BC_EVIDENCE) {
    mkdirSync(process.env.BC_EVIDENCE, { recursive: true })
    await page.screenshot({ path: join(process.env.BC_EVIDENCE, file + '.png'), fullPage: true })
  }
}

test('T01 · explicit action only, first delivery from a new private chat', async context => {
  const site = await fixture(context)
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  context.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(5000)
  await page.goto(site.url)
  await page.getByText('本地服务已连接', { exact: true }).waitFor()
  await capture(page, 'login')
  await page.getByLabel('开发登录码').fill(credential(site, 'a'))
  await page.getByRole('button', { name: '进入我的 Agent' }).click()
  await page.getByRole('button', { name: '新私聊' }).click()
  const editor = page.getByLabel('私聊内容')
  await editor.fill('周五前交第一版')
  await editor.press('Enter')
  await editor.pressSequentially('下周一复核')
  assert.equal(await editor.inputValue(), material.text)
  counts(site.db, 0)
  const delivery = page.waitForResponse(site.url + '/api/v1/task.submit')
  await page.getByRole('button', { name: '整理成稿' }).click()
  const receipt = await (await delivery).json()
  assert.equal(receipt.ok, true)
  const owner = await connect(context, site, 'a', 'http')
  const saved = await owner('task.read', { taskId: receipt.taskId })
  success(saved)
  const article = page.getByRole('article')
  assert.equal(await article.getAttribute('data-receipt'), receipt.receiptId)
  assert.equal(await article.locator('pre').textContent(), saved.history[0].body)
  assert.equal(saved.history[0].sourceId, receipt.messageId)
  assert.equal(saved.history[0].versionId, receipt.versionId)
  assert.equal(saved.message.text, material.text)
  await capture(page, 'first-delivery')
  counts(site.db, 1)
})

for (const size of ['desktop', 'narrow']) {
  test('T01/T02/T10 · ' + size + ' offline, retry, restart and switch', { timeout: 45000 }, async context => {
    const root = mkdtempSync(join(tmpdir(), 'bc-web-'))
    const dir = join(root, 'site')
    initSite(dir)
    let site = await launch(dir)
    const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
    const narrow = size === 'narrow'
    const viewport = narrow ? { width: 375, height: 812 } : { width: 1440, height: 900 }
    context.after(async () => {
      await browser.close()
      await site.close()
      rmSync(root, { recursive: true, force: true })
    })
    async function open() {
      const page = await browser.newPage({ viewport })
      page.setDefaultTimeout(5000)
      await page.goto(site.url)
      return page
    }
    let page = await open()
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const login = async (actor: 'a' | 'b') => {
      await page.getByLabel('开发登录码').fill(credential(site, actor))
      await button('进入我的 Agent').click()
      await page.getByLabel('私聊内容').waitFor()
    }
    const menu = async () => {
      if (narrow) await button('打开任务列表').click()
    }
    await login('a')
    await capture(page, size + '-empty')
    const editor = page.getByLabel('私聊内容')
    await editor.fill(material.text)
    const keys: string[] = []
    page.on('request', request => {
      if (request.url().endsWith('/task.submit')) keys.push(request.postDataJSON().requestKey)
    })
    await page.context().setOffline(true)
    await button('整理成稿').click()
    await page.getByRole('alert').waitFor()
    assert.equal(await editor.inputValue(), material.text)
    assert.equal(await page.getByText('已保存', { exact: true }).count(), 0)
    await capture(page, size + '-offline')
    inspect(dir, 0)
    await page.context().setOffline(false)
    await page.route('**/task.submit', async route => {
      await route.fetch()
      await route.abort('failed')
    }, { times: 1 })
    await button('重试整理').click()
    await button('重试整理').waitFor()
    await page.waitForFunction(() => !document.querySelector('textarea')?.disabled &&
      document.querySelector('[role=alert]') !== null)
    assert.equal(await editor.inputValue(), material.text)
    assert.equal(await page.getByText('已保存', { exact: true }).count(), 0)
    const disk = inspect(dir, 1)
    await button('重试整理').click()
    await page.getByText('已保存', { exact: true }).waitFor()
    assert.equal(keys.length, 3)
    assert.equal(new Set(keys).size, 1)
    const owner = await connect(context, site, 'a', 'http')
    const tasks = await owner('task.list')
    success(tasks)
    assert.equal(tasks.tasks.length, 1)
    const taskId = tasks.tasks[0]!.taskId
    const before = await owner('task.read', { taskId })
    success(before)
    const verify = async () => {
      const article = page.getByRole('article')
      await article.waitFor()
      assert.equal(await article.getAttribute('data-task'), taskId)
      assert.equal(await article.getAttribute('data-version'), before.history[0].versionId)
      assert.equal(await article.getAttribute('data-receipt'), before.receiptId)
      assert.equal(await article.locator('pre').textContent(), before.history[0].body)
      assert.equal(await page.getByLabel('原始消息').textContent(), material.text)
      await article.getByText('V1', { exact: true }).waitFor()
      await article.getByText('本地规则整理', { exact: true }).waitFor()
      await button('查看原文').click()
      assert.equal(await page.getByLabel('原始消息').getAttribute('id'), before.history[0].sourceId)
      assert.deepEqual(inspect(dir, 1), disk)
    }
    await verify()
    await capture(page, size + '-draft')
    await page.context().close()
    await site.close()
    site = await launch(dir)
    page = await open()
    await login('a')
    await menu()
    await page.getByRole('button', { name: /周五前交第一版/ }).click()
    await verify()
    const again = await connect(context, site, 'a', 'http')
    assert.deepEqual(await again('task.read', { taskId }), before)
    await capture(page, size + '-reopened')
    await menu()
    await button('新私聊').click()
    const unsent = '未发送的私人材料'
    await page.getByLabel('私聊内容').fill(unsent)
    await page.context().setOffline(true)
    await button('整理成稿').click()
    await page.getByRole('alert').waitFor()
    await menu()
    await button('退出登录').click()
    await page.context().setOffline(false)
    await login('b')
    assert.equal(await page.getByLabel('私聊内容').inputValue(), '')
    await menu()
    await page.getByText('还没有私人稿件', { exact: true }).waitFor()
    for (const secret of [unsent, material.text.split('\n')[0]!, before.receiptId!, taskId]) {
      assert.equal((await page.content()).includes(secret), false)
    }
    await capture(page, size + '-switch')
    inspect(dir, 1)
    console.log(size, viewport, browser.version(), 'T01 +1 each, T02 cold restart identical IDs/bytes/history, T10 offline +0, lost +1, retry +0, switch +0')
  })
}
