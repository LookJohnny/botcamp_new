import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { chromium } from 'playwright'
import { seed } from './b042-fixture.ts'
import { launch, revokeBefore } from './chrome-service.ts'
import { credential } from './driver.ts'

async function openWorkspace(t: TestContext, pauseContinuation = false) {
  const cleanup = new AsyncDisposableStack()
  t.after(() => cleanup.disposeAsync())
  const root = mkdtempSync(join(tmpdir(), 'b042-session-'))
  cleanup.defer(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'site')
  const [draft] = seed(dir, 1)
  const site = await launch(dir, { pauseContinuation })
  cleanup.defer(site.stop)
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  cleanup.defer(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const login = page.getByLabel('开发登录码')
  await page.goto(site.url)
  await login.fill(credential(site, 'a'))
  await page.getByRole('button', { name: '进入我的 Agent' }).click()
  await page.getByLabel('私聊内容').waitFor()
  return { site, page, login, browser, draft: draft! }
}

test('F50 · pausing ending changes keeps append available from the selected historical draft', async t => {
  const { page, draft } = await openWorkspace(t, true)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const actions: string[] = []
  page.on('request', req => {
    const op = new URL(req.url()).pathname.split('/').at(-1)
    if (op === 'task.continue' || op === 'task.append') actions.push(op)
  })
  await page.locator('nav [data-task]').click()
  await button('查看 V3').click()
  await page.locator('article .tags').getByText('V3', { exact: true }).waitFor()
  const append = button('追加正文')
  assert.ok(await append.isVisible(), 'The selected draft has no append action')
  await append.click()
  assert.equal(await page.getByLabel('整稿修改要求').count(), 0)
  await page.getByLabel('追加的正文').fill('新的补充。')
  await button('确认生成 V6').click()
  await page.getByText('基于 V3 追加文字').waitFor()
  assert.equal(await page.locator('article .selectable').textContent(), draft.versions[2]!.body + '\n新的补充。')
  assert.deepEqual(actions, ['task.append'])
})

for (const op of ['task.choose', 'task.read']) test('F50 · session revoked during ' + op + ' clears private drafts', async t => {
  const { site, page, login, browser } = await openWorkspace(t)
  const choose = page.getByRole('button', { name: '选择底稿' })
  const candidate = page.getByRole('dialog').getByRole('button', { name: /宣传片口播/ })
  await page.getByLabel('私聊内容').fill('「宣传片口播」第三版，把结尾改为『周五，一起开拍！』')
  if (op === 'task.read') await choose.click()
  await revokeBefore(page, site.url, op)
  const response = page.waitForResponse('**/' + op)
  await (op === 'task.choose' ? choose : candidate).click()
  assert.equal((await response).status(), 401)
  await login.or(page.getByRole('dialog').getByRole('alert')).first().waitFor()
  const privateTitle = (await page.locator('body').innerText()).includes('宣传片口播')
  console.log(op, browser.version(), 401, 'login', await login.isVisible(), 'private title', privateTitle)
  assert.ok(await login.isVisible())
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.equal(privateTitle, false)
})
