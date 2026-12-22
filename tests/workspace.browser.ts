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
import { enable, production } from './network-site.ts'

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
  const site = await production(context)
  await enable(context, site)
  const candidate = { title: '交付安排', body: '周五交初稿，下周一复核。' }
  site.respond(candidate)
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
  assert.equal(saved.title, candidate.title)
  assert.equal(saved.history[0].body, candidate.body)
  assert.equal(saved.history[0].method, '用户授权助手')
  assert.deepEqual(site.calls(), [{ operation: 'organize', text: material.text }])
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
      rmSync(root, { recursive: true })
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
    await page.getByLabel('稿件标题').fill('周五前交第一版')
    const keys: string[] = []
    page.on('request', request => {
      if (request.url().endsWith('/task.submit')) keys.push(request.postDataJSON().requestKey)
    })
    await page.context().setOffline(true)
    await button('原样保存').click()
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
    await button('重试保存').click()
    await button('重试保存').waitFor()
    await page.waitForFunction(() => !document.querySelector('textarea')?.disabled &&
      document.querySelector('[role=alert]') !== null)
    assert.equal(await editor.inputValue(), material.text)
    assert.equal(await page.getByText('已保存', { exact: true }).count(), 0)
    const disk = inspect(dir, 1)
    await button('重试保存').click()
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
      await article.getByText('原样保存', { exact: true }).waitFor()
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

for (const width of [1440, 375]) {
  test('B02-01–07 · Chrome ' + width + ' real UI and independent cold reread', { timeout: 60000 }, async context => {
    const root = mkdtempSync(join(tmpdir(), 'bc-resume-'))
    const dir = join(root, 'site')
    initSite(dir)
    let site = await launch(dir)
    const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
    context.after(async () => {
      await browser.close()
      await site.close()
      rmSync(root, { recursive: true })
    })
    const viewport = { width, height: width === 375 ? 812 : 900 }
    let page = await browser.newPage({ viewport })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const click = async (name: string) => button(name).click()
    const menu = async () => { if (width === 375) await click('打开任务列表') }
    const captureStep = (name: string) => capture(page, 'b02-' + width + '-' + name)
    const editor = () => page.getByLabel('私聊内容')
    const dialog = () => page.getByRole('dialog')
    const login = async (actor: 'a' | 'b') => {
      page.setDefaultTimeout(6000)
      await page.goto(site.url)
      await page.getByLabel('开发登录码').fill(credential(site, actor))
      await click('进入我的 Agent')
      await editor().waitFor()
    }
    const inspectRows = (expected: number[]) => {
      const db = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true })
      try {
        const actual = ['tasks', 'messages', 'versions', 'receipts', 'progress'].map(table =>
          db.prepare('SELECT COUNT(*) AS n FROM ' + table).get()!.n)
        assert.deepEqual(actual, expected)
        assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok')
        console.log(width, 'tasks/messages/versions/receipts/progress', actual.join('/'))
        return db.prepare('SELECT id,task,number,message,base,CAST(body AS BLOB) AS bytes FROM versions ORDER BY rowid').all()
      } finally { db.close() }
    }
    await login('a')
    const owner = await connect(context, site, 'a', 'http')
    const tasks = []
    for (const source of ['春季口播\n周五到店', '夏季预告\n海报', '春季口播\n周一直播', '拍摄清单\n场记']) {
      await editor().fill(source)
      await page.getByLabel('稿件标题').fill(source.split('\n')[0]!)
      await click('原样保存')
      await page.getByRole('article').waitFor()
      tasks.push((await page.getByRole('article').getAttribute('data-task'))!)
      await click('← 返回私聊')
    }
    const [visit, brochure, live] = tasks
    const target = { taskId: visit }
    const old = await owner('task.read', target)
    const other = await owner('task.read', { taskId: live })
    success(old)
    success(other)
    const original = inspectRows([4, 4, 4, 4, 4])
    await editor().fill('给「春季口播」补一句「到店请带邀请函」')
    const position = await page.locator('.stream').evaluate(el => { el.scrollTop = 47; return el.scrollTop })
    assert.ok(position > 0)
    await menu()
    await button('查看全部任务').waitFor()
    assert.equal(await page.locator('nav [data-task]').count(), 3)
    await captureStep('recent')
    await click('查看全部任务')
    await page.locator('nav [data-task]').nth(3).waitFor()
    assert.deepEqual(await page.locator('nav [data-task]').evaluateAll(rows => rows.map(row => row.getAttribute('data-task'))), [...tasks].reverse())
    await captureStep('all')
    await page.locator('nav [data-task]').last().click()
    await click('← 返回私聊')
    assert.equal(await page.locator('.stream').evaluate(el => el.scrollTop), position)
    await click('选择底稿')
    await dialog().getByText(/周五到店/).waitFor()
    assert.equal(await dialog().locator('.choices button').count(), 4)
    assert.equal(await dialog().locator('.choices button').filter({ hasText: '春季口播' }).count(), 2)
    await captureStep('choose')
    await click('取消')
    assert.equal(await editor().inputValue(), '给「春季口播」补一句「到店请带邀请函」')
    inspectRows([4, 4, 4, 4, 4])
    await click('续写原稿')
    await dialog().getByRole('button', { name: /周五到店/ }).click()
    const addition = dialog().getByLabel('追加的正文')
    assert.equal(await addition.inputValue(), '给「春季口播」补一句「到店请带邀请函」')
    await addition.fill('到店请带邀请函')
    await captureStep('confirm')
    const keys: string[] = []
    page.on('request', req => {
      if (req.url().endsWith('/task.append')) keys.push(req.postDataJSON().requestKey)
    })
    await page.context().setOffline(true)
    await click('确认生成 V2')
    await dialog().getByRole('alert').waitFor()
    await captureStep('offline')
    inspectRows([4, 4, 4, 4, 4])
    await page.context().setOffline(false)
    await page.route('**/task.append', async route => {
      await route.fetch()
      await route.abort('failed')
    }, { times: 1 })
    await click('原请求重试')
    await button('原请求重试').waitFor()
    await dialog().getByRole('alert').waitFor()
    const afterLoss = inspectRows([4, 5, 5, 5, 5])
    await click('原请求重试')
    await page.getByRole('status').waitFor()
    assert.equal(keys.length, 3)
    assert.equal(new Set(keys).size, 1)
    assert.deepEqual(inspectRows([4, 5, 5, 5, 5]), afterLoss)
    assert.deepEqual(afterLoss.slice(0, 4), original)
    const after = await owner('task.read', target)
    success(after)
    assert.equal(after.history.length, 2)
    assert.equal(after.history[1]!.baseVersionId, old.history[0].versionId)
    assert.equal(after.history[1]!.body, old.history[0].body + '\n到店请带邀请函')
    assert.deepEqual(await owner('task.read', { taskId: live }), other)
    assert.equal(await page.locator('article pre').textContent(), after.history[1]!.body)
    await captureStep('v2')
    await click('查看 V1')
    assert.equal(await page.locator('article pre').textContent(), old.history[0].body)
    await click('查看原文')
    assert.equal(await page.getByLabel('原始消息').getAttribute('id'), old.message.messageId)
    await click('继续修改')
    await dialog().getByText('春季口播 · V1', { exact: true }).waitFor()
    await click('取消')
    await click('补充文字资料')
    await dialog().getByLabel('资料正文').fill('私密资料：周五前布置展台')
    await click('只归档')
    const note = page.locator('.note').filter({ hasText: '私密资料' })
    await note.waitFor()
    inspectRows([4, 6, 5, 6, 6])
    await note.getByRole('button', { name: '纠正归类' }).click()
    await dialog().getByRole('button', { name: /夏季预告/ }).click()
    await captureStep('move')
    await click('确认纠正')
    await page.getByText(/已纠正归类/).waitFor()
    await page.locator('.note').filter({ hasText: '私密资料' }).scrollIntoViewIfNeeded()
    await captureStep('moved')
    const moved = await owner('task.read', { taskId: brochure })
    success(moved)
    assert.equal(moved.discussion[1]!.originTaskId, visit)
    assert.equal(moved.discussion[1]!.text, '私密资料：周五前布置展台')
    assert.deepEqual(await owner('task.read', target), after)
    assert.deepEqual(inspectRows([4, 6, 5, 7, 8]), afterLoss)
    await page.context().close()
    await site.close()
    site = await launch(dir)
    page = await browser.newPage({ viewport })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Network.clearBrowserCache')
    await login('a')
    await menu()
    await page.locator('nav [data-task="' + visit + '"]').click()
    await page.getByRole('article').waitFor()
    assert.equal(await page.locator('article').getAttribute('data-version'), after.history[1]!.versionId)
    assert.equal(await page.locator('article').getAttribute('data-receipt'), after.history[1]!.receiptId)
    await captureStep('reopen')
    const observer = await connect(context, site, 'a', 'mcp')
    assert.deepEqual(await observer('task.read', target), after)
    assert.deepEqual(await observer('task.read', { taskId: live }), other)
    assert.deepEqual(await observer('task.read', { taskId: brochure }), moved)
    await click('← 返回私聊')
    await page.locator('.turn').filter({ hasText: '周五到店' }).getByRole('button', { name: '继续修改 V1' }).click()
    await dialog().getByText('春季口播 · V1', { exact: true }).waitFor()
    await click('取消')
    await editor().fill('甲的未发草稿')
    await menu()
    await click('退出登录')
    await page.getByLabel('开发登录码').fill(credential(site, 'b'))
    await click('进入我的 Agent')
    await editor().waitFor()
    assert.equal(await editor().inputValue(), '')
    await menu()
    await page.getByText('还没有私人稿件').waitFor()
    for (const secret of ['周五到店', '甲的未发草稿', '春季口播', '私密资料', old.taskId]) {
      assert.ok(!(await page.content()).includes(secret), 'unexpected private text: ' + secret)
    }
    await captureStep('switch')
    assert.deepEqual(inspectRows([4, 6, 5, 7, 8]), afterLoss)
    console.log(browser.version(), viewport, 'scroll preserved', position, '3 attempts / 1 key; restart, clear cache, MCP IDs and bytes matched')
    console.log(JSON.stringify({ visit, live, v1: old.history[0].versionId, v2: after.history[1]!.versionId,
      receipt: after.history[1]!.receiptId, note: moved.discussion[1]!.messageId, newTask: brochure }))
  })
}

test('B02-02/06 · stale GUI reselects, replay after a later edit shows the acknowledged revision', async context => {
  const site = await fixture(context)
  const owner = await connect(context, site, 'a', 'cli')
  const first = await owner('task.submit', { ...material, action: 'save', title: '复核计划' })
  success(first)
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  context.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(5000)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto(site.url)
  await page.getByLabel('开发登录码').fill(credential(site, 'a'))
  await click('进入我的 Agent')
  await click('继续修改 V1')
  await page.getByLabel('追加的正文').fill('我选定的补充')
  const remoteEdit = (id: string, text: string) => owner('task.append', {
    taskId: first.taskId, baseVersionId: id, expectedLatestVersionId: id, instruction: '另一端追加', text, requestKey: id,
  })
  const second = await remoteEdit(first.versionId, '先写的 V2')
  success(second)
  await click('确认生成 V2')
  await page.getByRole('alert').filter({ hasText: '版本或归类已更新' }).waitFor()
  assert.equal(await page.getByLabel('追加的正文').inputValue(), '我选定的补充')
  assert.equal(site.db.prepare('SELECT count(*) AS n FROM versions').get()!.n, 2)
  await capture(page, 'b02-conflict')
  await click('重新选择')
  await page.getByRole('dialog').getByRole('button', { name: /先写的 V2/ }).click()
  assert.equal(await page.getByLabel('追加的正文').inputValue(), '我选定的补充')
  await page.getByRole('dialog').locator('select').selectOption({ label: 'V2' })
  await page.route('**/task.append', async route => {
    await route.fetch()
    await route.abort('failed')
  }, { times: 1 })
  await click('确认生成 V3')
  await page.getByRole('button', { name: '原请求重试' }).waitFor()
  const v3 = site.db.prepare('SELECT id FROM versions WHERE number=3').get()!
  const fourth = await remoteEdit(String(v3.id), '另一端已经到了 V4')
  success(fourth)
  await click('原请求重试')
  await page.getByRole('article').waitFor()
  assert.equal(await page.getByRole('article').getAttribute('data-version'), v3.id)
  assert.match((await page.locator('article pre').textContent())!, /先写的 V2\n我选定的补充$/)
  await capture(page, 'b02-recovered-v3')
  await click('查看 V4')
  assert.equal(await page.getByRole('article').getAttribute('data-version'), fourth.versionId)
  assert.equal(site.db.prepare('SELECT count(*) AS n FROM receipts').get()!.n, 4)
  console.log('v1→v2 stale conflict +0, lost v3 +1, concurrent v4 +1, retry returns v3 +0')
})
