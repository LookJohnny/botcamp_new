import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium, type Page } from 'playwright'
import { digest, initSite } from '../src/site.ts'
import { channels, connect, credential, success } from './driver.ts'
import { audit } from './b041-audit.ts'
import { seed } from './b041-fixture.ts'

async function launch(dir: string) {
  const child = spawn(process.execPath, ['--import', './tests/b041-observer.ts', 'src/server.ts'], { env: { BC_DATA: dir, PORT: '0' } })
  let outbound = ''
  child.stderr.on('data', bytes => { outbound += bytes })
  const exit = once(child, 'exit')
  const [line] = await Promise.race([once(child.stdout, 'data'), exit.then(() => { throw Error('startup') })])
  const url = String(line).trim()
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
  return { dir, url, async stop() {
    if (child.exitCode !== null) return
    child.kill('SIGTERM')
    assert.equal((await exit)[0], 0)
    assert.equal(outbound, 'observing\n')
    console.log('S15-R01 service observer: 0 outgoing net.client.socket / http.client.request.start / undici:request:create')
  } }
}

const original = '宣传片口播\n脚本写好了，谁来一起拍？'
const second = '🎬 把想法告诉你的搭档。\n\n你们聊聊剧本，一起拍出第一条短片。'
const third = '来吧，今天就开拍！\n'
const v1 = '1. 宣传片口播\n2. 脚本写好了，谁来一起拍？'
const v2 = v1 + '\n' + second
const v3 = v2 + '\n' + third
const v4 = v2 + '\n'
const texts = [v1, v2, v3, v4]

for (const width of [1440, 375]) test('S15-A1/A4/R01 · empty account, real saves, failure, cold Chrome ' + width,
  { timeout: 60000 }, async t => {
    const root = mkdtempSync(join(tmpdir(), 'b041-web-'))
    const dir = join(root, 'site')
    const evidence = join(process.env.BC_EVIDENCE ?? root, String(width))
    mkdirSync(evidence, { recursive: true })
    initSite(dir)
    let site = await launch(dir)
    const narrow = width === 375
    const viewport = { width, height: narrow ? 812 : 1000 }
    const openChrome = () => chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
    let browser = await openChrome()
    let page: Page
    const requests: string[] = []
    const external: string[] = []
    const errors: string[] = []
    const keys: string[] = []
    const observations: object[] = []
    t.after(async () => {
      if (page && !page.isClosed()) await page.screenshot({ path: join(evidence, 'last.png') }).catch(() => {})
      await browser.close()
      await site.stop()
      rmSync(root, { recursive: true, force: true })
    })
    async function visit() {
      const page = await browser.newPage({ viewport, isMobile: narrow, hasTouch: narrow, locale: 'zh-CN', acceptDownloads: true })
      page.setDefaultTimeout(6000)
      page.on('pageerror', error => errors.push(error.name))
      page.on('request', req => {
        const url = new URL(req.url())
        if (url.origin !== site.url) { external.push(url.protocol); return }
        if (url.pathname.startsWith('/api/v1/')) {
          const name = url.pathname.slice(8)
          requests.push(name)
          if (name === 'task.finalize') keys.push(digest(req.postDataJSON().requestKey))
        }
      })
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Network.clearBrowserCache')
      await cdp.detach()
      await page.goto(site.url)
      return page
    }
    const press = (name: string) => {
      const button = page.getByRole('button', { name, exact: true })
      return narrow ? button.tap() : button.click()
    }
    async function login(actor: 'a' | 'b') {
      await page.getByLabel('开发登录码').fill(credential(site, actor))
      await press('进入我的 Agent')
      await page.getByLabel('私聊内容').waitFor()
    }
    const menu = async () => { if (narrow) await press('打开任务列表') }
    const check = (stage: string, count: number, finals: number) => {
      const ledger = audit(join(dir, 'site.sqlite'))
      const { counts, versions, choices } = ledger
      assert.equal(counts.versions, count)
      assert.equal(counts.messages, count + finals * 2 + Number(count === 4))
      assert.equal(counts.receipts, count + finals)
      assert.equal(counts.draft_actions, finals + Number(count === 4))
      assert.equal(counts.progress, count)
      assert.equal(counts.approvals, 0)
      assert.equal(counts.grants, 0)
      assert.equal(Object.keys(choices).length, finals)
      if (finals) assert.equal(Object.values(choices)[0]!.versionId, versions[2]!.id)
      assert.deepEqual(versions.map(v => v.author), Array(count).fill('a'))
      assert.deepEqual(versions.map(v => v.sha256), texts.slice(0, count).map(digest))
      observations.push({ stage, ...ledger })
      console.log(width, stage, JSON.stringify(counts))
      return ledger
    }
    async function capture(stage: string) {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector('.room')!.scrollWidth <= document.querySelector('.room')!.clientWidth))
      await page.screenshot({ path: join(evidence, stage + '.png') })
    }
    async function verify(n: number) {
      await page.locator('article .tags').getByText('V' + n, { exact: true }).waitFor()
      assert.equal(await page.locator('article pre').textContent(), texts[n - 1])
      assert.equal(await page.locator('article h2').textContent(), '宣传片口播')
    }
    async function download(n: number, stage: string) {
      const [file] = await Promise.all([page.waitForEvent('download'), press('下载稿件')])
      const filename = '宣传片口播-V' + n + '-' + digest(texts[n - 1]!).slice(0, 8) + '.txt'
      assert.equal(file.suggestedFilename(), filename)
      const dest = join(evidence, stage, filename)
      await file.saveAs(dest)
      const bytes = readFileSync(dest)
      assert.deepEqual(bytes, Buffer.from(texts[n - 1]!, 'utf8'))
      console.log(width, stage, filename, bytes.length, digest(bytes.toString('utf8')))
      return bytes
    }
    const field = () => page.getByLabel('任务要求')
    async function send(instruction: string) {
      await field().fill(instruction)
      await press('发送要求')
    }
    page = await visit()
    await login('a')
    check('empty', 0, 0)
    await page.getByLabel('私聊内容').fill(original)
    await press('整理成稿')
    await verify(1)
    await download(1, 'new')
    for (const [i, text] of [second, third].entries()) {
      await press('继续修改')
      await page.getByLabel('追加的正文').fill(text)
      await press('确认生成 V' + (i + 2))
      await verify(i + 2)
    }
    const initial = check('before download', 3, 0)
    await capture('01-v3')
    await page.context().setOffline(true)
    await press('下载稿件')
    await page.getByText(/下载中断/).waitFor()
    await capture('02-offline')
    await page.context().setOffline(false)
    const file = await download(3, 'unmarked')
    assert.deepEqual(await download(3, 'repeat'), file)
    for (const instruction of ['第三版定稿吗', '别把第三版定稿', '“第三版定稿”', '第六版定稿']) {
      await send(instruction)
      await page.locator('.draft-command [role=alert]').waitFor()
      assert.equal(await field().inputValue(), instruction)
    }
    assert.deepEqual(check('downloads + unsafe intent', 3, 0), initial)
    await capture('03-reselect')
    await page.route('**/task.finalize', async route => {
      const committed = await route.fetch()
      assert.equal(committed.status(), 200)
      await route.abort()
    }, { times: 1 })
    await send(narrow ? '第三版就定稿吧' : '第三版定稿')
    await page.getByText(/还未核对到回执/).waitFor()
    assert.equal(await page.locator('.chosen').count(), 0)
    const committed = check('commit without browser acknowledgement', 3, 1)
    await press('原请求重试')
    await page.getByRole('status').filter({ hasText: '已把 V3 标为定稿。' }).waitFor()
    assert.equal(keys.length, 2)
    assert.equal(keys[0], keys[1])
    assert.deepEqual(check('original key replay', 3, 1), committed)
    assert.equal(await page.locator('article .chosen').textContent(), '已定稿')
    await capture('04-personal')
    await send('把文稿再缩短一点')
    await verify(4)
    await page.getByText('基于 V3 缩短文稿', { exact: true }).waitFor()
    assert.ok(v4.length < v3.length)
    const final = check('V4', 4, 1)
    assert.deepEqual(final.versions.slice(0, 3), initial.versions)
    assert.equal(final.versions[3]!.base, initial.versions[2]!.id)
    await capture('05-v4')
    await page.context().close()
    await browser.close()
    await site.stop()
    site = await launch(dir)
    browser = await openChrome()
    page = await visit()
    await login('a')
    await menu()
    await page.locator('nav button').filter({ hasText: '宣传片口播' }).click()
    await verify(4)
    assert.equal(await page.locator('.versions .chosen').count(), 1)
    assert.equal(await page.locator('.versions [aria-label="查看 V3"] .chosen').textContent(), '已定稿')
    assert.equal(await page.locator('.versions [aria-label="查看 V4"] strong').textContent(), '最新')
    await download(4, 'cold')
    await capture('06-cold')
    for (const n of [1,2,3]) {
      await press('查看 V' + n)
      await verify(n)
      assert.equal(await page.getByLabel('原始消息').getAttribute('id'), initial.versions[n - 1]!.message)
    }
    assert.deepEqual(await download(3, 'cold'), file)
    await capture('07-v3-cold')
    await page.locator('summary').click()
    await page.locator('details').evaluate(el => el.scrollIntoView({ block: 'center' }))
    await capture('08-source')
    const cold = check('same site cold relogin', 4, 1)
    assert.deepEqual(cold.versions, final.versions)
    assert.deepEqual(cold.actions, final.actions)
    const taskId = String(final.versions[0]!.task)
    for (const channel of channels) {
      const a = await connect(t, site, 'a', channel)
      const read = await a('task.read', { taskId })
      success(read)
      assert.equal(read.personalFinal?.versionId, final.versions[2]!.id)
      assert.deepEqual(read.history.map(v => [v.versionId, v.sourceId, v.body]), final.versions.map((v, i) => [v.id, v.message, texts[i]]))
      const last = read.history[3]!
      assert.ok('receiptId' in last && last.receiptId === final.actions[1]!.receipt)
      for (const n of [3,4]) {
        const row = final.versions[n - 1]!
        const reply = await a('task.download', { taskId, versionId: row.id, fileId: row.fileId })
        assert.ok(reply.ok && reply.status === 'ready' && reply.body === texts[n - 1])
        console.log(width, channel, 'cold V' + n, digest(reply.body), 'final', read.personalFinal?.number)
      }
    }
    await menu()
    await press('退出登录')
    await login('b')
    await menu()
    await page.getByText('还没有私人稿件', { exact: true }).waitFor()
    for (const marker of ['宣传片口播', '已定稿', taskId, third]) assert.ok(!(await page.content()).includes(marker))
    await capture('09-switched')
    assert.deepEqual(external, [])
    assert.deepEqual(errors, [])
    const allowed = ['health','session.info','session.open','session.logout','task.list','chat.list','task.read',
      'task.submit','task.append','task.download','task.finalize','task.shorten']
    assert.deepEqual(requests.filter(name => !allowed.includes(name)), [])
    assert.equal(requests.filter(name => name === 'task.shorten').length, 1)
    assert.deepEqual(check('switched', 4, 1).versions, final.versions)
    console.log('S15-R01', browser.version(), viewport, 'unexpected/external', errors.length, external.length, requests)
    writeFileSync(join(evidence, 'ledger.json'), JSON.stringify({ viewport, chrome: browser.version(), requests,
      external, errors, observations }, null, 2))
    await page.context().close()
    await site.stop()
  })

test('F49 · same title chooser, V5 → personal V3, stale warning, late replay, logout during download', { timeout: 35000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'b041-chooser-'))
  const dir = join(root, 'site')
  const tasks = seed(dir, 2)
  const selected = tasks[1]!
  const site = await launch(dir)
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  t.after(async () => {
    await browser.close()
    await site.stop()
    rmSync(root, { recursive: true, force: true })
  })
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(6000)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const login = async (actor: 'a' | 'b') => {
    await page.getByLabel('开发登录码').fill(credential(site, actor))
    await click('进入我的 Agent')
    await page.getByLabel('私聊内容').waitFor()
  }
  async function capture(name: string) {
    if (!process.env.BC_EVIDENCE) return
    mkdirSync(process.env.BC_EVIDENCE, { recursive: true })
    await page.screenshot({ path: join(process.env.BC_EVIDENCE, name + '.png') })
  }
  const inspect = () => audit(join(dir, 'site.sqlite'))
  const a = await connect(t, site, 'a', 'cli')
  await page.goto(site.url)
  await login('a')
  const before = inspect()
  const original = '「宣传片口播」第三版就定稿吧'
  await page.getByLabel('私聊内容').fill(original)
  await click('选择任务')
  const candidates = page.locator('dialog .choices button')
  await candidates.first().waitFor()
  assert.equal(await candidates.count(), 2)
  await capture('same-title')
  await click('取消')
  assert.equal(await page.getByLabel('私聊内容').inputValue(), original)
  assert.deepEqual(inspect(), before)
  await click('选择任务')
  await candidates.filter({ hasText: 'V5' }).click()
  const field = page.getByLabel('任务要求')
  assert.equal(await field.inputValue(), '第三版就定稿吧')
  assert.equal(await page.locator('article').getAttribute('data-task'), selected.taskId)
  assert.deepEqual(inspect(), before)
  await click('发送要求')
  await page.getByRole('status').filter({ hasText: '已把 V3 标为定稿' }).waitFor()
  await page.getByText('最新 V5', { exact: true }).waitFor()
  await capture('v5-personal-v3')
  assert.equal(await page.locator('article').getAttribute('data-version'), selected.versions[2]!.versionId)
  assert.deepEqual(inspect().choices, { [selected.taskId]: { versionId: selected.versions[2]!.versionId, generation: 1 } })
  const choose = async (n: number, expectedGeneration: number) => {
    const changed = await a('task.finalize', { taskId: selected.taskId, versionId: selected.versions[n-1]!.versionId,
      instruction: 'V' + n + '定稿', requestKey: 'from-cli-' + expectedGeneration, expectedGeneration })
    success(changed)
  }
  await choose(2, 1)
  await field.fill('第五版定稿')
  await click('发送要求')
  await page.getByText(/版本或定稿已更新/).waitFor()
  await capture('choice-conflict')
  assert.equal(await field.inputValue(), '第五版定稿')
  assert.equal(inspect().choices[selected.taskId]!.generation, 2)
  await page.route('**/task.finalize', async route => { await route.fetch(); await route.abort() }, { times: 1 })
  await click('发送要求')
  await page.getByText(/还未核对到回执/).waitFor()
  await choose(3, 3)
  await click('原请求重试')
  await page.getByText(/现在的定稿是 V3/).waitFor()
  await capture('late-replay')
  assert.equal(await page.locator('article').getAttribute('data-version'), selected.versions[4]!.versionId)
  assert.deepEqual(inspect().choices, { [selected.taskId]: { versionId: selected.versions[2]!.versionId, generation: 4 } })
  assert.deepEqual(inspect().versions, before.versions)
  await page.reload()
  await login('a')
  await page.locator('nav [data-task="' + selected.taskId + '"]').click()
  await click('个人定稿 V3')
  assert.equal(await page.locator('article').getAttribute('data-version'), selected.versions[2]!.versionId)
  await capture('reopened-same-title')
  const held = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
  const downloads: string[] = []
  page.on('download', download => downloads.push(download.suggestedFilename()))
  await page.route('**/task.download', async route => {
    const response = await route.fetch()
    held.resolve()
    await release.promise
    await route.fulfill({ response })
  }, { times: 1 })
  await click('下载稿件')
  await held.promise
  await click('退出登录')
  await login('b')
  const finished = page.waitForEvent('requestfinished', req => req.url().endsWith('task.download'))
  release.resolve()
  await finished
  await page.locator('nav [data-task="' + tasks[2]!.taskId + '"]').click()
  await page.locator('article').waitFor()
  assert.equal((await page.content()).includes(selected.taskId), false)
  assert.deepEqual(downloads, [])
  assert.deepEqual(inspect().versions, before.versions)
  console.log('same title, V5 → V3 → V2, stale prevented, V5 → V3 retained under old replay, late files', downloads.length)
})
