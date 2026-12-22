import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { credential } from './driver.ts'
import { production } from './network-site.ts'

const old = '原有稿件。\n不应进入本次整理的上下文。'
const title = '林中来信'
const text = '  保留开头空格。\n「林中来信」第三版定稿，改为明天见。\n🌲  '
const unused = { title: '意外执行', body: '若重试重复调用，测试应失败。' }

for (const width of [1440, 375]) for (const mode of ['disabled', 'missing-helper', 'process-failure'] as const) {
  test('Chrome · ' + mode + ' · consent, safe retry and literal save ' + width, { timeout: 30000 }, async t => {
    const site = await production(t)
    const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
    t.after(() => browser.close())
    const touch = width === 375
    const page = await browser.newPage({ viewport: { width, height: touch ? 812 : 900 }, isMobile: touch, hasTouch: touch })
    page.setDefaultTimeout(6000)
    const issues: string[] = []
    page.on('pageerror', error => issues.push(error.name))
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === site.url) return route.continue()
      issues.push('unexpected origin')
      return route.abort()
    })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const press = (name: string) => touch ? button(name).tap() : button(name).click()
    const field = page.getByLabel('私聊内容')
    const heading = page.getByLabel('稿件标题')
    const draft = page.locator('article pre')
    const settings = page.getByRole('dialog', { name: '助手设置' })
    const evidence = process.env.BC_EVIDENCE && join(process.env.BC_EVIDENCE, 'network-consent', String(width))
    async function capture(name: string) {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      if (!evidence) return
      mkdirSync(evidence, { recursive: true })
      await page.screenshot({ path: join(evidence, mode + '-' + name + '.png') })
    }
    async function login() {
      await page.goto(site.url)
      await page.getByLabel('开发登录码').fill(credential(site, 'a'))
      await press('进入我的 Agent')
      await field.waitFor()
    }
    async function configure(enabled: boolean) {
      const sent = page.waitForResponse('**/agent.configure')
      await press(enabled ? '授权并启用 Claude Code' : '停用助手')
      const response = await sent
      const result = await response.json()
      assert.equal(response.status(), 200)
      assert.equal(result.enabled, enabled)
      assert.deepEqual(response.request().postDataJSON(), enabled ? { enabled, agentId: result.agentId } : { enabled })
      await settings.getByText(enabled ? 'Claude Code · 已启用' : 'Claude Code · 未授权').waitFor()
      const row = site.db.prepare("SELECT owner,agent_id FROM agent_consent WHERE owner='a'").get()
      assert.equal(row?.agent_id, enabled ? result.agentId : null)
    }

    await login()
    await heading.fill('旧稿')
    await field.fill(old)
    await press('原样保存')
    assert.equal(await draft.textContent(), old)
    await press('← 返回私聊')
    await press('助手设置')
    await settings.getByText('Claude Code · 未授权').waitFor()
    const notice = await settings.innerText()
    for (const fragment of ['当前账号', '默认关闭', '本次指定', '勾选的资料', '标题和最新版号', '认证程序',
      '不沿用普通登录', '云端', '产生费用', '原样保存', '查看历史']) assert.ok(notice.includes(fragment), fragment)
    await capture('consent')
    await configure(true)
    if (mode === 'disabled') await configure(false)
    await press('关闭设置')
    if (mode === 'missing-helper') {
      await page.goto('about:blank')
      await site.restart('missing-helper')
      await login()
      await press('助手设置')
      await settings.getByText('Claude Code · 未连接').waitFor()
      assert.match(await settings.getByRole('status').innerText(), /缺少可用的 Claude Code 或认证程序/)
      assert.ok(await button('授权并启用 Claude Code').isDisabled())
      await capture('unavailable')
      const revoked=page.waitForResponse('**/agent.configure')
      await press('撤销此前授权')
      assert.equal((await revoked).status(),200)
      assert.equal(site.db.prepare("SELECT agent_id FROM agent_consent WHERE owner='a'").get()?.agent_id,null)
      await press('关闭设置')
    }

    // A nonzero process exit simulates an authentication failure. No real helper runs.
    const broken = mode === 'process-failure'
    if (broken) site.respond({}, 0, true)
    else site.respond(unused)
    const records = () => ['tasks', 'messages', 'versions', 'files', 'receipts', 'progress', 'draft_actions',
      'reviews', 'revisions', 'revision_jobs', 'revision_previews', 'agent_consent'].map(table =>
      site.db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all())
    const before = records()
    await heading.fill(title)
    await field.fill(text)
    const sent: string[] = []
    for (const action of ['整理成稿', '重试整理']) {
      const pending = page.waitForResponse('**/task.submit')
      await press(action)
      const response = await pending
      const request = response.request().postDataJSON()
      sent.push(request.requestKey)
      assert.ok(request.requestKey)
      assert.deepEqual(request, { action: 'organize', text, requestKey: sent[0] })
      assert.equal(response.status(), 503)
      assert.deepEqual(await response.json(), { version: 1, ok: false, error: broken ? 'unknown' : 'disconnected' })
      const alert = page.getByRole('alert')
      await alert.waitFor()
      assert.match(await alert.innerText(), broken ? /无法确认助手是否已完成.*不要重新生成/ : /助手未连接.*原样保存/)
      assert.doesNotMatch(await page.locator('main').innerText(), /已受理|已根据你的原文整理成稿|已原样保存/)
      assert.equal(await field.inputValue(), text)
      assert.equal(await heading.inputValue(), title)
      assert.deepEqual(records(), before)
      assert.deepEqual(site.calls(), broken ? [{ operation: 'organize', text }] : [])
      const calls = site.db.prepare('SELECT request_key, state, proposal, receipt FROM agent_calls').all()
      assert.deepEqual(calls.map(row => ({ ...row })), broken ?
        [{ request_key: sent[0], state: 'unknown', proposal: null, receipt: null }] : [])
      site.respond(unused)
    }
    await capture('retry')
    await press('查看任务')
    assert.equal(await draft.textContent(), old)
    await press('← 返回私聊')
    assert.equal(await field.inputValue(), text)
    assert.equal(await heading.inputValue(), title)
    const saved = page.waitForResponse('**/task.submit')
    await press('原样保存')
    const response = await saved
    assert.equal(response.status(), 200)
    const request = response.request().postDataJSON()
    assert.notEqual(request.requestKey, sent[0])
    assert.deepEqual(request, { action: 'save', title, text, requestKey: request.requestKey })
    assert.equal(await draft.textContent(), text)
    await capture('saved')
    const versions = site.db.prepare(`SELECT v.body,v.number,m.text,r.request_key FROM versions v
      JOIN messages m ON m.id=v.message JOIN receipts r ON r.version=v.id
      JOIN files f ON f.version=v.id ORDER BY v.rowid`).all()
    assert.deepEqual(versions.map(row => [row.body, row.text, row.number]), [[old, old, 1], [text, text, 1]])
    assert.equal(versions[1]!.request_key, request.requestKey)
    assert.deepEqual(site.calls(), broken ? [{ operation: 'organize', text }] : [])
    assert.deepEqual(issues, [])
    console.log(browser.version(), width, mode, 'attempts', sent.length, 'CLI calls', site.calls().length,
      'no business writes before explicit save, V1 originals', versions.length)
  })
}
