import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { chromium, type Locator } from 'playwright'
import { connect, credential, success } from './driver.ts'
import { enable, production } from './network-site.ts'

const original = '山里的书店，清晨开门。\n窄窄的木阶通向阁楼。'
const instruction = '从第一版续写，补上一句窗外的声音。'
const proposedBody = original + '\n窗外传来两声鸟鸣。'
const entry = '查看待审批稿件'

async function scenario(t: TestContext, width: number) {
  const site = await production(t)
  const owner = await enable(t, site)
  const writer = await connect(t, site, 'writer', 'http')
  const first = await owner('task.submit', { action: 'save', title: '山中书店', text: original, requestKey: 'original' })
  success(first)
  const { taskId, versionId } = first
  const second = await owner('task.append', { taskId, baseVersionId: versionId, expectedLatestVersionId: versionId,
    instruction: '追加', text: '这句只在第二版。', requestKey: 'second' })
  success(second)
  const draft = await owner('task.read', { taskId })
  success(draft)
  const request = { taskId, requestKey: 'delegated', instruction, baseVersionId: versionId,
    expectedLatestVersionId: second.versionId, sourceId: first.messageId,
    fileId: draft.files.find(f => f.versionId === versionId)!.fileId }
  const grant = await owner('grant.issue', { ...request, permission: 'continue', helper: 'writer', expiresAt: Date.now() + 600000 })
  success(grant)
  const { grantId } = grant
  site.respond({ body: proposedBody })
  const preview = await writer('task.continue', { ...request, grantId, phase: 'preview' })
  assert.ok(preview.ok && preview.status === 'preview')
  assert.equal(preview.body, undefined)
  const { previewId } = preview
  const confirm = () => writer('task.continue', { ...request, grantId, phase: 'confirm', previewId })
  const records = () => ['tasks', 'messages', 'versions', 'files', 'receipts', 'progress', 'draft_actions', 'reviews']
    .map(table => site.db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all())
  const before = records()
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  t.after(() => browser.close())
  const touch = width === 375
  const page = await browser.newPage({ viewport: { width, height: touch ? 812 : 900 }, isMobile: touch, hasTouch: touch })
  page.setDefaultTimeout(5000)
  const issues: string[] = []
  page.on('pageerror', error => issues.push(error.name))
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === site.url) return route.continue()
    issues.push('unexpected origin')
    return route.abort()
  })
  t.after(() => assert.deepEqual(issues, []))
  const click = (locator: Locator) => touch ? locator.tap() : locator.click()
  const press = (name: string) => click(page.getByRole('button', { name, exact: true }))
  const dialog = page.getByRole('dialog', { name: '本人审批' })
  const inspect = () => click(dialog.getByRole('button', { name: /核对续写/ }))
  const requested: string[] = []
  page.on('request', req => {
    const path = new URL(req.url()).pathname
    if (path.endsWith('/grant.preview') || path.endsWith('/grant.decide')) requested.push(path)
  })
  async function capture(name: string) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('dialog[open]')].every(node => node.scrollWidth <= node.clientWidth)))
    if (!process.env.BC_EVIDENCE) return
    const dir = join(process.env.BC_EVIDENCE, 'network-approval', String(width))
    mkdirSync(dir, { recursive: true })
    await page.screenshot({ path: join(dir, name + '.png') })
  }
  await page.goto(site.url)
  await page.getByLabel('开发登录码').fill(credential(site, 'a'))
  await press('进入我的 Agent')
  if (touch) await press('打开任务列表')
  await click(page.locator('nav [data-task="' + taskId + '"]'))
  assert.equal(await page.locator('article pre').textContent(), draft.history[1]!.body)
  assert.equal(requested.length, 0)
  console.log('pnpm start', browser.version(), width, 'emulated touch', touch)
  return { site, owner, writer, taskId, grantId, previewId, confirm, records, before, page, dialog, press, inspect, capture, requested }
}

for (const width of [1440, 375]) {
  for (const approve of [true, false]) test('Owner · ' + (approve ? 'approve' : 'reject') +
    ' the displayed delegated candidate only, never save on behalf of its writer ' + width, { timeout: 25000 }, async t => {
    const { site, taskId, grantId, previewId, confirm, records, before, page, dialog, press, inspect, capture, requested } =
      await scenario(t, width)
    await press(entry)
    await dialog.getByRole('button', { name: /核对续写/ }).waitFor()
    assert.equal(await dialog.getByText(proposedBody, { exact: true }).count(), 0)
    assert.equal(await dialog.getByRole('button', { name: '同意这份候选稿' }).count(), 0)
    assert.equal(requested.length, 1)
    const read = page.waitForResponse(r => r.url().endsWith('/grant.preview') && r.request().postDataJSON().previewId === previewId)
    await inspect()
    const response = await read
    assert.deepEqual(response.request().postDataJSON(), { taskId, grantId, previewId })
    const result = await response.json()
    assert.equal(result.status, 'preview')
    assert.equal(await dialog.getByLabel('完整底稿').textContent(), original)
    assert.equal(await dialog.getByLabel('候选全文').textContent(), proposedBody)
    assert.equal(await dialog.getByLabel('受托要求').textContent(), instruction)
    assert.match(await dialog.innerText(), /writer/)
    assert.match(await dialog.innerText(), /底稿 V1/)
    assert.match(await dialog.innerText(), /最新 V2/)
    assert.deepEqual(records(), before)
    await capture(approve ? 'approve' : 'reject')
    const decision = page.waitForResponse('**/grant.decide')
    await press(approve ? '同意这份候选稿' : '拒绝这份候选稿')
    const acted = await decision
    assert.equal(acted.status(), 200)
    assert.deepEqual(acted.request().postDataJSON(), { grantId, previewId, candidateDigest: result.candidateDigest, approve })
    await dialog.getByRole('status').filter({ hasText: approve ? '已同意' : '已拒绝' }).waitFor()
    assert.deepEqual(records(), before)
    assert.equal(await dialog.getByLabel('候选全文').count(), 0)
    const delivered = await confirm()
    if (approve) {
      assert.ok(delivered.ok && delivered.status === 'completed')
      assert.deepEqual(await confirm(), delivered)
      assert.equal(site.db.prepare('SELECT body FROM versions WHERE id=?').get(delivered.versionId)?.body, proposedBody)
      assert.equal(site.db.prepare('SELECT COUNT(*) n FROM versions').get()?.n, 3)
      assert.equal(site.db.prepare('SELECT COUNT(*) n FROM receipts WHERE grant_id=?').get(grantId)?.n, 1)
    } else {
      assert.equal(delivered.ok, false)
      assert.deepEqual(records(), before)
    }
    assert.deepEqual(site.calls(), [{ operation: 'continue', body: original, instruction }])
  })
}

for (const [width, interruption] of [[1440, 'version'], [375, 'account'], [1440, 'revoke']] as const) {
  test('Owner · held approval detail cannot cross a change of ' + interruption + ' ' + width,
    { timeout: 22000 }, async t => {
      const { site, owner, grantId, page, press, dialog, inspect, records, before, requested } = await scenario(t, width)
      await press(entry)
      await dialog.getByRole('button', { name: /核对续写/ }).waitFor()
      const held = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
      await page.route('**/grant.preview', async route => {
        const response = await route.fetch()
        assert.equal(response.status(), 200)
        assert.equal((await response.json()).proposedBody, proposedBody)
        held.resolve()
        await release.promise
        await route.fulfill({ response })
      }, { times: 1 })
      const pending = page.waitForResponse('**/grant.preview')
      await inspect()
      await held.promise
      try {
        if (interruption === 'revoke') success(await owner('grant.revoke', { grantId }))
        else {
          await press('关闭审批')
          if (interruption === 'version') {
            await press('查看 V1')
            assert.equal(await page.locator('article pre').textContent(), original)
          } else {
            await press('打开任务列表')
            await press('退出登录')
            await page.getByLabel('开发登录码').fill(credential(site, 'b'))
            await press('进入我的 Agent')
            await page.getByLabel('私聊内容').waitFor()
          }
        }
      } finally { release.resolve() }
      await (await pending).finished()
      if (interruption === 'revoke') await dialog.getByRole('alert').waitFor()
      await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
      assert.equal(await page.getByLabel('候选全文').count(), 0)
      assert.equal(await page.getByRole('button', { name: '同意这份候选稿' }).count(), 0)
      assert.ok(!(await page.content()).includes('窗外传来两声鸟鸣'))
      if (interruption === 'account') assert.ok(!(await page.content()).includes('山中书店'))
      if (interruption === 'version') assert.equal(await page.locator('article pre').textContent(), original)
      assert.ok(!requested.some(path => path.endsWith('/grant.decide')))
      assert.deepEqual(records(), before)
    })
}

test('Owner · the head advances after inspecting the candidate, so approval cannot take effect', async t => {
  const { owner, taskId, page, grantId, dialog, press, inspect, records } = await scenario(t, 375)
  await press(entry)
  await inspect()
  await dialog.getByLabel('候选全文').waitFor()
  const draft = await owner('task.read', { taskId })
  success(draft)
  const id = draft.history.at(-1)!.versionId
  success(await owner('task.append', { taskId, text: '另一份新稿。', instruction: '追加', requestKey: 'advance',
    baseVersionId: id, expectedLatestVersionId: id }))
  const before = records()
  const decided = page.waitForResponse('**/grant.decide')
  await press('同意这份候选稿')
  const response = await decided
  assert.equal(response.request().postDataJSON().grantId, grantId)
  assert.equal((await response.json()).error, 'stale')
  await dialog.getByRole('alert').filter({ hasText: '变化' }).waitFor()
  assert.equal(await dialog.getByLabel('候选全文').count(), 0)
  assert.deepEqual(records(), before)
})

for (const width of [1440, 375]) test('Owner · full rewritten text and shortened text stay bound to separate approvals ' + width,
  { timeout: 25000 }, async t => {
    const { site, owner, writer, taskId, page, press, dialog, records, before, capture } = await scenario(t, width)
    const draft = await owner('task.read', { taskId })
    success(draft)
    const base = draft.history[1]!
    const file = draft.files.find(f => f.versionId === base.versionId)!
    const excerpt = '窄窄的木阶'
    const replacement = '雕花的石阶'
    const start = base.body.indexOf(excerpt)
    assert.ok(start > 0)
    const common = { taskId, helper: 'writer', expiresAt: Date.now() + 600000 }
    const edit = { taskId, baseVersionId: base.versionId, expectedLatestVersionId: base.versionId, fileId: file.fileId,
      filename: file.filename, start, end: start + excerpt.length, excerpt, instruction: '换一种描写。', requestKey: 'replace' }
    const revised = await owner('grant.issue', { ...common, ...edit, permission: 'revise' })
    success(revised)
    site.respond({ replacement })
    const rewrite = await writer('task.revise', { ...edit, grantId: revised.grantId, phase: 'preview', mode: 'rewrite' })
    assert.ok(rewrite.ok && rewrite.status === 'preview' && !rewrite.replacement)
    const shrink = { taskId, versionId: base.versionId, instruction: '只留一句。', requestKey: 'shrink' }
    const shortened = await owner('grant.issue', { ...common, ...shrink, permission: 'shorten' })
    success(shortened)
    const small = '山里的书店开门了。'
    site.respond({ body: small })
    const shorten = await writer('task.shorten', { ...shrink, grantId: shortened.grantId, phase: 'preview' })
    assert.ok(shorten.ok && shorten.status === 'preview' && !shorten.body)
    await press(entry)
    for (const [label, expected, grantId, previewId, approve] of [
      ['选句改写', base.body.replace(excerpt, replacement), revised.grantId, rewrite.previewId, false],
      ['缩短', small, shortened.grantId, shorten.previewId, true],
    ] as const) {
      const item = dialog.getByRole('button', { name: new RegExp('核对' + label) })
      await (width === 375 ? item.tap() : item.click())
      assert.equal(await dialog.getByLabel('完整底稿').textContent(), base.body)
      assert.equal(await dialog.getByLabel('候选全文').textContent(), expected)
      await capture(approve ? 'shorten' : 'rewrite')
      const pending = page.waitForResponse('**/grant.decide')
      await press(approve ? '同意这份候选稿' : '拒绝这份候选稿')
      const response = await pending
      assert.equal(response.status(), 200)
      assert.equal(response.request().postDataJSON().previewId, previewId)
      assert.equal(response.request().postDataJSON().grantId, grantId)
      await dialog.getByRole('status').filter({ hasText: approve ? '已同意' : '已拒绝' }).waitFor()
      await press('重新查看待审批稿件')
      await dialog.getByRole('button', { name: /核对续写/ }).waitFor()
      assert.equal(await item.count(), 0)
      assert.deepEqual(records(), before)
    }
    const denied = await writer('task.revise', { ...edit, grantId: revised.grantId, phase: 'confirm',
      mode: 'rewrite', previewId: rewrite.previewId })
    assert.equal(denied.ok, false)
    assert.deepEqual(records(), before)
    const result = await writer('task.shorten', { ...shrink, grantId: shortened.grantId, phase: 'confirm', previewId: shorten.previewId })
    assert.ok(result.ok && result.status === 'completed')
    assert.equal(site.db.prepare('SELECT body FROM versions WHERE id=?').get(result.versionId)?.body, small)
    assert.equal(site.calls().length, 3)
  })
