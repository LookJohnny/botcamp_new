import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { chromium } from 'playwright'
import { seed } from './b042-fixture.ts'
import { launch, revokeBefore } from './chrome-service.ts'
import { credential } from './driver.ts'

async function open(t: TestContext, pauseContinuation = false) {
  const cleanup = new AsyncDisposableStack()
  t.after(() => cleanup.disposeAsync())
  const root = mkdtempSync(join(tmpdir(), 'b043-guards-'))
  cleanup.defer(() => rmSync(root, { recursive: true }))
  const dir = join(root, 'site')
  const draft = seed(dir, 1)[0]!
  const site = await launch(dir, { pauseContinuation })
  cleanup.defer(site.stop)
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  cleanup.defer(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(5500)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto(site.url)
  await page.getByLabel('开发登录码').fill(credential(site, 'a'))
  await click('进入我的 Agent')
  const task = page.locator('nav [data-task]')
  await task.waitFor()
  const dialog = page.getByRole('dialog')
  const candidate = dialog.getByRole('button', { name: /宣传片口播/ })
  return { page, site, draft, task, click, dialog, candidate }
}

test('B043 · denied task access clears the task, preserving the same user’s private input', async t => {
  const { page, task } = await open(t)
  const input = page.getByLabel('私聊内容')
  const note = '给下一次会议的私聊草稿'
  await input.fill(note)
  await page.route('**/task.read', route => route.continue({ postData: JSON.stringify({ taskId: randomUUID() }) }))
  const denied = page.waitForResponse('**/task.read')
  await task.click()
  assert.equal((await denied).status(), 403)
  await page.getByRole('alert').first().waitFor()
  assert.equal(await page.locator('nav [data-task], article, .turn').count(), 0)
  assert.equal(await input.inputValue(), note)
})

test('F50 · opening a task after the session expires must clear the directory', async t => {
  const { page, site, task } = await open(t)
  await revokeBefore(page, site.url, 'task.read')
  const denied = page.waitForResponse('**/task.read')
  await task.click()
  assert.equal((await denied).status(), 401)
  const login = page.getByLabel('开发登录码')
  await login.or(page.getByRole('alert')).first().waitFor()
  assert.ok(await login.isVisible(), '401 on task.read must return to login')
  assert.equal(await page.locator('nav [data-task], article, .turn').count(), 0)
  assert.doesNotMatch(await page.locator('body').innerText(), /宣传片口播/)
})

test('F50 · whitespace in the ending field still allows reselecting a draft and appending', async t => {
  const { page, task, click, candidate, dialog } = await open(t)
  await task.click()
  await click('继续修改')
  await page.getByLabel('整稿修改要求').fill('   ')
  await click('重新选择')
  await candidate.or(dialog.getByRole('alert')).first().waitFor()
  assert.ok(await candidate.isVisible(), 'The chooser rejected an empty ending')
  await candidate.click()
  await page.getByLabel('追加的正文').fill('另起一行。')
  await dialog.locator('select').selectOption({ label: 'V3' })
  await click('确认生成 V6')
  await page.getByText('基于 V3 追加文字').waitFor()
})

test('F50 · paused continuation preserves the private chat input and leaves append available', async t => {
  const { page, click, dialog, candidate, draft } = await open(t, true)
  const text = '「宣传片口播」第三版，把结尾改为『周五，一起开拍！』'
  const composer = page.getByLabel('私聊内容')
  await composer.fill(text)
  await click('选择底稿')
  await candidate.click()
  await dialog.getByText(/助手续写已暂停/).waitFor()
  assert.ok((await dialog.innerText()).includes('把结尾改为『周五，一起开拍！』'), 'Missing original instruction')
  await click('取消')
  assert.equal(await composer.inputValue(), text)
  await click('选择底稿')
  await candidate.click()
  const versions = dialog.locator('select')
  assert.equal(await versions.inputValue(), '')
  await versions.selectOption({ label: 'V3' })
  await page.getByLabel('追加的正文').fill('新增镜头。')
  const sent = page.waitForResponse(/\/task\.(append|continue)$/)
  await click('确认生成 V6')
  const response = await sent
  assert.ok(response.url().endsWith('/task.append'))
  assert.equal(response.status(), 200)
  await page.getByText('基于 V3 追加文字').waitFor()
  assert.equal(await page.locator('article .selectable').textContent(), draft.versions[2]!.body + '\n新增镜头。')
  await click('← 返回私聊')
  assert.equal(await composer.inputValue(), text)
})
