import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { chromium, type APIResponse, type Locator, type Page } from 'playwright'
import { digest, initSite } from '../src/site.ts'
import { launch, revokeBefore } from './chrome-service.ts'
import { select } from './selection.ts'
import { reviewLedger } from './b043-browser-observer.ts'
import { result } from '../packages/contracts/index.ts'
import { connect, credential, success } from './driver.ts'
import { audit } from './b042-audit.ts'
import { audit as auditReviews, delta } from './b043-audit.ts'

const phrase = '周五'
const question = '这句话属实吗？'
const proof = '验证通过：周五'
const body = '1. 开场安排\n2. 周五见。'

async function open(t: TestContext, width: number) {
  const cleanup = new AsyncDisposableStack()
  t.after(() => cleanup.disposeAsync())
  const root = mkdtempSync(join(tmpdir(), 'b043-r1-'))
  cleanup.defer(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'site')
  initSite(dir)
  const site = await launch(dir)
  cleanup.defer(site.stop)
  const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
  cleanup.defer(() => browser.close())
  const touch = width === 375, viewport = { width, height: touch ? 812 : 900 }
  const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch, locale: 'zh-CN' })
  page.setDefaultTimeout(7500)
  const evidence = join(process.env.BC_EVIDENCE ?? root, 'b043-r1', String(width))
  mkdirSync(evidence, { recursive: true })
  const click = (target: Locator) => touch ? target.tap() : target.click()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const press = (name: string) => click(button(name))
  const field = page.getByLabel('改稿要求', { exact: true })
  const focus = page.getByLabel('核对原句')
  const quote = page.locator('.quotation')
  const note = page.getByRole('checkbox', { name: new RegExp(proof) })
  const database = join(dir, 'site.sqlite')
  const inspect = () => audit(database)
  const attempts: string[] = [], issues: string[] = []
  page.on('request', req => {
    const url = new URL(req.url())
    if (url.origin !== site.url) issues.push('external request')
    if (/\/task\.(review|revise)$/.test(url.pathname)) attempts.push(digest(req.postData()!))
  })
  page.on('pageerror', e => issues.push(e.name))
  cleanup.defer(() => assert.deepEqual(issues, []))
  async function capture(name: string, target = field) {
    if (!process.env.BC_EVIDENCE) return
    if (await target.isVisible()) await target.evaluate(el => el.scrollIntoView({ block: 'center' }))
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.room,article,.revise,.quotation')].every(el => el.scrollWidth <= el.clientWidth)))
    await page.screenshot({ path: join(evidence, name + '.png') })
  }
  console.log('src/server.ts', site.url, browser.version(), viewport, 'touch emulation', touch)
  await page.goto(site.url)
  await page.getByLabel('开发登录码').fill(credential(site, 'a'))
  await press('进入我的 Agent')
  await page.getByLabel('私聊内容').fill('开场安排\n周五见。')
  await press('整理成稿')
  assert.equal(await page.locator('article pre').textContent(), body)
  async function add(text: string) {
    await press('补充文字资料')
    await page.getByLabel('资料正文').fill(text)
    const added = page.waitForResponse('**/task.note')
    await press('只归档')
    const material = result['task.note'].parse(await (await added).json())
    success(material)
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    return material
  }
  const material = await add(proof)
  async function pick(text = phrase, last = false) {
    const content = await page.locator('article pre').innerText()
    const offset = last ? content.lastIndexOf(text) : content.indexOf(text)
    assert.ok(offset >= 0)
    await select(page, touch, offset, offset + text.length)
    await press('回复')
    assert.equal(await quote.locator('div').textContent(), text)
  }
  async function hideDraft(text: string) {
    await press('← 返回私聊')
    await page.getByLabel('私聊内容').fill(text)
    if (touch) await press('打开任务列表')
    await click(page.locator('nav [data-task]'))
    await page.locator('article pre').waitFor()
  }
  return { touch, page, button, click, press, field, focus, quote, note, inspect, capture, pick, hideDraft,
    database, attempts, material, site, add }
}

async function cross(page: Page, touch: boolean) {
  const pre = page.locator('article pre')
  await pre.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const [start, end] = await pre.evaluate(el => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const rect = range.getBoundingClientRect()
    const tags = document.querySelector('article .tags')!.getBoundingClientRect()
    return [{ x: rect.left + 32, y: rect.top + 8 }, { x: tags.left + 12, y: tags.top + 8 }] as const
  })
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    await page.waitForTimeout(600)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...start, x: start.x + 32 }] })
    assert.ok(await pre.evaluate(el => {
      const s = window.getSelection()!
      return !s.isCollapsed && el.contains(s.anchorNode) && el.contains(s.focusNode)
    }), 'Touch drag must first select a part of the draft')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else {
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 8 })
    await page.mouse.up()
  }
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  if (!touch) assert.ok(await pre.evaluate(el => {
    const s = window.getSelection()!
    return !s.isCollapsed && el.contains(s.anchorNode) && !el.contains(s.focusNode)
  }), 'Mouse drag must span the edge of the draft')
}

for (const width of [1440, 375]) {
  for (const kind of ['whole', 'selection']) test('F52-03 · ' + kind + ' across retry states ' + width,
    { timeout: 35000 }, async t => {
      const { page, touch, button, press, click, field, focus, quote, note, capture, pick,
        database, attempts, material, inspect } = await open(t, width)
      const before = inspect()
      if (kind === 'whole') {
        await press('引用整稿')
        await focus.fill(phrase)
      } else {
        await pick()
        await press('只复核')
      }
      await field.fill(question)
      await click(note)
      async function preserve(stage: string, action: string) {
        await click(page.locator('article h2'))
        assert.ok(await quote.isVisible())
        assert.ok(await note.isChecked())
        await cross(page, touch)
        await capture(kind + '-' + stage)
        assert.ok(await quote.isVisible(), stage + ': crossing a boundary erased the quote')
        assert.equal(await button('回复').count(), 0, 'Out-of-range text cannot be quoted')
        assert.equal(await quote.locator('div').textContent(), kind === 'whole' ? body : phrase)
        if (kind === 'whole') assert.equal(await focus.inputValue(), phrase)
        else assert.equal(await button('只复核').getAttribute('aria-pressed'), 'true')
        assert.equal(await field.inputValue(), question)
        assert.ok(await note.isChecked())
        assert.ok(await button(action).isVisible())
        assert.equal(await field.isDisabled(), action === '正在核对…')
        assert.equal(await button('取消引用').isDisabled(), action === '正在核对…')
        if (action === '发送') assert.match(await page.locator('.revise [role=alert]').innerText(), /重新选择/)
        if (action === '原请求重试') assert.match(await page.locator('.revise [role=alert]').innerText(), /原请求重试/)
      }
      await preserve('01-ready', '发送')
      await page.context().setOffline(true)
      await press('发送')
      await button('原请求重试').waitFor()
      await preserve('02-offline', '原请求重试')
      assert.deepEqual(inspect(), before)
      await page.context().setOffline(false)

      // Keep a committed response in flight, then lose it before the browser sees it.
      const held = Promise.withResolvers<APIResponse>(), release = Promise.withResolvers<void>()
      await page.route('**/task.review', async route => {
        held.resolve(route.fetch())
        await release.promise
        await route.abort('failed')
      }, { times: 1 })
      const lost = page.waitForEvent('requestfailed', req => req.url().endsWith('/task.review'))
      await press('原请求重试')
      const response = await held.promise
      const saved = result['task.review'].parse(await response.json())
      assert.ok(saved.ok && saved.status === 'reviewed' && !saved.replayed)
      assert.equal(saved.outcome, 'supported')
      assert.equal(saved.focus, phrase)
      assert.equal(saved.question, question)
      assert.deepEqual(saved.sources, [{ text: proof, messageId: material.messageId }])
      const start = body.indexOf(phrase)
      assert.deepEqual(saved.scope, kind === 'whole' ? { kind, bodyDigest: digest(body) } :
        { kind, start, end: start + phrase.length, excerpt: phrase })
      const committed = reviewLedger(database, before, saved)
      try { await preserve('03-busy', '正在核对…') } finally { release.resolve() }
      await lost
      await button('原请求重试').waitFor()
      await preserve('04-lost', '原请求重试')
      const replay = page.waitForResponse('**/task.review')
      await press('原请求重试')
      assert.deepEqual(await (await replay).json(), { ...saved, replayed: true })
      await page.locator('[aria-label="复核结论"][data-receipt="' + saved.receiptId + '"]').waitFor()
      assert.deepEqual(inspect(), committed)
      assert.equal(attempts.length, 3)
      assert.equal(new Set(attempts).size, 1, 'The entire request including its key must be unchanged')
      console.log(kind, 'offline → committed and held → lost → replay: 3 identical requests, 1 receipt, 0 new versions')
    })

  test('F52-01 · clarify mixed commands before sending, then review and edit separately ' + width, { timeout: 60000 }, async t => {
    const { page, press, click, pick, quote, focus, note, field, attempts, button, inspect, capture, database, material } = await open(t, width)
    const mixed = [
      '改为周六，请主助手查上线记录', '改为周六，让主助手看证据', '改为周六，顺带查资料', '改为周六，一起查资料',
      '改为周六，上线没有', '改为周六，另外，查资料',
      '改为周六请主助手查上线记录', '改为周六顺带查资料', '改为周六上线没有',
      '改为周六先从资料里找依据', '改为周六先给结论', '把这句改成周六查上线记录',
      '改为周六，麻烦 主助手 查 阅 本地 记录', '改为周六\n顺带对比一下资料', '请主助手看证据\n然后改为周六',
      '改为「周六」，一起查资料', '改为“查资料”，上线没有', '先查资料，再把这句改成周六',
      '改为周六，请先帮我确认资料', '改为周六，顺便看看上线了没', '把这句改成周六并先看下证据',
      '改为周六，再查一查上线时间', '改为周六并核验上线记录', '请将这句替换为周二再查查依据',
      '改成日落前并确认一下', '请先核实再把这句改为山路封闭',
      '改为周六，证据给我看', '改为周六，查原文', '改为周六有无上线记录', '改为周六，先别改',
    ]
    const before = inspect()
    for (const kind of ['selection', 'whole']) {
      if (kind === 'selection') await pick()
      else {
        await press('引用整稿')
        await focus.fill(phrase)
        await click(note)
      }
      const original = await quote.innerText()
      for (const [index, instruction] of mixed.entries()) {
        await field.fill(instruction)
        await press('发送')
        const alert = page.getByRole('alert')
        await alert.or(button('查看 V2')).first().waitFor()
        if (attempts.length) console.log('Unexpected submissions', attempts.length, 'versions after mixed command', inspect().counts.versions)
        if ([0, 3, 7, 13, 16].includes(index)) await capture('mixed-' + kind + '-' + index)
        assert.equal(attempts.length, 0, kind + ' mixed command reached the service: ' + instruction)
        assert.match(await alert.innerText(), /分开|单独/)
        assert.equal(await field.inputValue(), instruction)
        assert.equal(await quote.innerText(), original)
        assert.equal(await quote.locator('div').textContent(), kind === 'whole' ? body : phrase)
        assert.equal(await page.locator('article pre').textContent(), body)
        if (kind === 'whole') {
          assert.equal(await focus.inputValue(), phrase)
          assert.ok(await note.isChecked())
        }
        assert.deepEqual(inspect(), before)
      }
      console.log(kind, mixed.length, 'mixed instructions: 0 review/revise requests, 0 writes')
    }
    await pick()
    await field.fill(question)
    await click(note)
    const sent = page.waitForResponse('**/task.review')
    await press('发送')
    const review = result['task.review'].parse(await (await sent).json())
    assert.ok(review.ok && review.status === 'reviewed' && review.outcome === 'supported')
    assert.deepEqual(review.sources, [{ text: proof, messageId: material.messageId }])
    await page.locator('[aria-label="复核结论"]').waitFor()
    const checked = reviewLedger(database, before, review)
    assert.equal(checked.counts.versions, 1)
    assert.equal(checked.counts.reviews, 1)
    assert.deepEqual(checked.versions, before.versions)
    const replacements = [
      ['改为周六', '周六'], ['改为「查资料」', '查资料'], ['替换成下周一发布', '下周一发布'],
      ['改为资料核对窗口在西侧', '资料核对窗口在西侧'],
      ['改为「请先确认资料，再看看上线了没？」', '请先确认资料，再看看上线了没？'],
    ] as const
    let previous = phrase
    for (const [index, [instruction, literal]] of replacements.entries()) {
      const i = index + 2
      if (index) await pick(previous)
      await field.fill(instruction)
      const revised = page.waitForResponse('**/task.revise')
      await press('发送')
      assert.equal((await revised).status(), 200)
      await button('查看 V' + i).waitFor()
      assert.equal(await page.locator('article pre').textContent(), body.replace(phrase, literal))
      const edited = inspect()
      assert.equal(edited.counts.versions, i)
      assert.equal(edited.counts.receipts, checked.counts.receipts! + i - 1)
      assert.equal(edited.hashes.reviews, checked.hashes.reviews)
      previous = literal
      await capture('explicit-v' + i)
    }
    assert.equal(attempts.length, 1 + replacements.length)
    console.log(replacements.length, 'explicit replacements, original review unchanged')
  })

  for (const stage of ['revise', 'reselect', 'readback', 'expired']) {
    test('F52 R2 · private chat draft on edit access loss · ' + stage + ' ' + width, async t => {
      const { page, press, pick, field, inspect, capture, hideDraft, site } = await open(t, width)
      const input = page.getByLabel('私聊内容')
      const draft = '下一次会议的私聊草稿，尚未发送。'
      await hideDraft(draft)
      await pick()
      await field.fill('改为周六')
      const before = inspect()
      const read = stage === 'readback' || stage === 'reselect'
      if (stage === 'expired') await revokeBefore(page, site.url, 'task.revise')
      else {
        // Send the real service an unknown task id, directly or on the subsequent refresh.
        await page.route(read ? '**/task.read' : '**/task.revise', route => route.continue({
          postData: JSON.stringify({ ...route.request().postDataJSON(), taskId: randomUUID() }),
        }), { times: 1 })
        if (stage === 'reselect') await page.route('**/task.revise', route => route.continue({
          postData: JSON.stringify({ ...route.request().postDataJSON(), start: 0 }),
        }), { times: 1 })
      }
      const edit = page.waitForResponse('**/task.revise')
      const refresh = read && page.waitForResponse('**/task.read')
      await press('发送')
      const result = await edit
      if (refresh) assert.equal((await refresh).status(), 403)
      if (stage === 'expired') {
        assert.equal(result.status(), 401)
        await page.getByLabel('开发登录码').fill(credential(site, 'b'))
        await press('进入我的 Agent')
        await page.getByText('今天想整理什么？').waitFor()
        assert.equal(await input.inputValue(), '')
        assert.ok(!(await page.content()).includes(draft))
        assert.deepEqual(inspect().versions, before.versions)
      } else {
        assert.equal(result.status(), stage === 'readback' ? 200 : stage === 'reselect' ? 422 : 403)
        await input.waitFor()
        await capture('edit-denied-' + stage, input)
        const after = inspect()
        if (stage === 'readback') {
          assert.equal(after.counts.versions, 2)
          assert.equal(after.counts.receipts, before.counts.receipts! + 1)
          assert.equal(after.versions[1]!.sha256, digest(body.replace(phrase, '周六')))
        } else assert.deepEqual(after, before)
        assert.equal(await input.inputValue(), draft)
        assert.match(await page.locator('main [role=alert]').innerText(), /改稿/)
      }
      assert.equal(await page.locator('article, .quotation, [data-review], nav [data-task], .turn').count(), 0)
      assert.ok(!(await page.content()).includes(proof))
      console.log('task.revise', result.status(), stage, read ? 'task.read 403' : '', 'versions', inspect().counts.versions)
    })
  }

  test('F52 R2 · natural questions with exact quotes and authorized sources ' + width, { timeout: 60000 }, async t => {
    const { page, press, click, pick, focus, field, add, button, inspect, database, capture, attempts } = await open(t, width)
    const live = '预约功能已经上线', ticket = '入馆需出示纸质票'
    const offline = '支持离线使用', nested = '点击「离线模式」开关', command = '改为周五'
    const extra = [live, ticket, offline, nested, command, live].join('\n')
    const full = body + '\n' + extra
    await press('继续修改')
    await page.getByLabel('追加的正文').fill(extra)
    await press('确认生成 V2')
    await button('查看 V2').waitFor()
    const published = '上线记录：' + live, pending = '未上线记录：' + live, description = '功能说明：' + live
    const questions = [
      ['selection', live, '请复核预约功能已经上线属实吗？', [published], 'supported'],
      ['whole', live, '请核实一下，预约功能已经上线是否属实？', [published], 'supported'],
      ['selection', ticket, '资料是否支持入馆需出示纸质票？', ['验证通过：' + ticket], 'supported'],
      ['whole', offline, '「 支持离线使用 」属实吗？', ['验证通过：' + offline], 'supported'],
      ['selection', nested, '「点击「离线模式」开关」属实吗？', ['验证通过：' + nested], 'supported'],
      ['whole', command, '请核实一下，改为周五属实吗？', ['验证通过：' + command], 'supported'],
      ['selection', offline, '这句「支持离线使用」属实吗？', ['验证通过：' + offline], 'supported'],
      ['whole', offline, '请问，帮我查一下这句话属实吗？', ['验证通过：' + offline], 'supported'],
      ...(['selection', 'whole'] as const).flatMap(kind => [
        [kind, live, '请问主助手，帮我查一下，这个功能上线了吗？', [description], 'unverified'],
        [kind, live, '资料是否支持预约功能已经上线？', [pending], 'contradicted'],
        [kind, live, '请核实一下，预约功能已经上线是否属实？', [published, pending], 'conflict'],
      ] as const),
    ] as const
    const notes = new Map<string, string>()
    for (const [, , , sources] of questions) {
      for (const text of sources) if (!notes.has(text)) notes.set(text, (await add(text)).messageId)
    }
    const baseline = auditReviews(database)
    for (const [index, [kind, text, query, sources, outcome]] of questions.entries()) {
      const start = full.lastIndexOf(text)
      if (kind === 'whole') {
        await press('引用整稿')
        await focus.fill(text)
      } else await pick(text, true)
      await field.fill(query)
      assert.match(await page.locator('.review-intent').innerText(), /本次只复核/)
      for (const source of sources) await click(page.getByRole('checkbox', { name: new RegExp('^' + source) }))
      const before = inspect()
      const sent = page.waitForResponse(/\/task\.(review|revise)$/)
      await press('发送')
      const response = await sent
      assert.ok(response.url().endsWith('/task.review'))
      assert.equal(response.status(), 200)
      const saved = result['task.review'].parse(await response.json())
      assert.ok(saved.ok && saved.status === 'reviewed' && !saved.replayed)
      console.log('natural', index + 1, kind, 'expected', outcome, 'actual', saved.outcome)
      assert.equal(saved.outcome, outcome)
      assert.equal(saved.question, query)
      assert.equal(saved.focus, text)
      assert.deepEqual(saved.scope, kind === 'whole' ? { kind, bodyDigest: digest(full) } :
        { kind, start, end: start + text.length, excerpt: text })
      assert.deepEqual(saved.sources, sources.map(text => ({ text, messageId: notes.get(text) })))
      const card = page.locator('[aria-label="复核结论"][data-receipt="' + saved.receiptId + '"]')
      await card.waitFor()
      assert.equal(await card.locator('blockquote').textContent(), text)
      assert.equal(await card.locator('.review-question').textContent(), query)
      assert.equal(await card.locator('[data-outcome]').getAttribute('data-outcome'), outcome)
      assert.equal(await page.locator('article pre').textContent(), full)
      reviewLedger(database, before, saved)
      await capture('natural-' + (index + 1) + '-' + kind + '-' + outcome, card)
    }
    assert.equal(attempts.length, questions.length)
    delta(baseline, auditReviews(database, baseline), questions.length)
  })

  test('F52-02 · word count and sending inside a quotation remain facts to check ' + width, async t => {
    const { page, press, click, pick, field, add, button, inspect, database, capture } = await open(t, width)
    await press('继续修改')
    await page.getByLabel('追加的正文').fill('支持统计字数。\n支持定时发送周报。')
    await press('确认生成 V2')
    await button('查看 V2').waitFor()
    for (const [index, text] of ['支持统计字数', '支持定时发送周报'].entries()) {
      const source = '验证通过：' + text
      const material = await add(source)
      await pick(text + '。')
      const query = '「' + text + '」这句话属实吗？'
      await field.fill(query)
      await capture('quoted-ask-' + index)
      assert.match(await page.locator('.review-intent').innerText(), /本次只复核/)
      await click(page.getByRole('checkbox', { name: new RegExp(source) }))
      const before = inspect()
      const sent = page.waitForResponse(/\/task\.(review|revise)$/)
      await press('发送')
      const response = await sent
      assert.ok(response.url().endsWith('/task.review'))
      assert.equal(response.status(), 200)
      const saved = result['task.review'].parse(await response.json())
      assert.ok(saved.ok && saved.status === 'reviewed' && saved.outcome === 'supported')
      assert.equal(saved.question, query)
      assert.equal(saved.focus, text + '。')
      assert.deepEqual(saved.sources, [{ text: source, messageId: material.messageId }])
      reviewLedger(database, before, saved)
      await page.locator('[aria-label="复核结论"][data-receipt="' + saved.receiptId + '"]').waitFor()
      await capture('quoted-' + index, page.locator('[aria-label="复核结论"]'))
    }
  })

  test('F52-03 · cancel, change scope, reselect and lose access ' + width, { timeout: 30000 }, async t => {
    const { page, button, press, click, pick, quote, focus, note, field, inspect, capture, site, material, hideDraft } = await open(t, width)
    await hideDraft('本人甲尚未发送的私聊草稿')
    const before = inspect()
    const retry = button('原请求重试')
    async function offline() {
      await page.context().setOffline(true)
      const request = page.waitForRequest('**/task.review')
      await press('发送')
      await retry.waitFor()
      await page.context().setOffline(false)
      return digest((await request).postDataJSON().requestKey)
    }
    async function cleared() {
      assert.equal(await quote.or(focus).or(retry).or(note).count(), 0)
      assert.equal(await field.inputValue(), question)
      assert.ok(await button('发送').isDisabled())
    }
    await press('引用整稿')
    await focus.fill(phrase)
    await field.fill(question)
    await click(note)
    const wholeKey = await offline()
    await press('取消引用')
    await cleared()
    await pick()
    assert.ok(!await note.isChecked())
    await click(note)
    const sentenceKey = await offline()
    assert.notEqual(sentenceKey, wholeKey)
    await click(note)
    assert.ok(!await retry.isVisible())
    await click(note)
    assert.notEqual(await offline(), sentenceKey)
    await press('引用整稿')
    assert.ok(!await retry.isVisible())
    assert.equal(await focus.inputValue(), '')
    assert.ok(!await note.isChecked())
    await pick()
    await click(note)
    await page.route('**/task.review', route => {
      const data = route.request().postDataJSON()
      return route.continue({ postData: JSON.stringify({ ...data, scope: { ...data.scope, start: 0 } }) })
    }, { times: 1 })
    const stale = page.waitForResponse('**/task.review')
    await press('发送')
    assert.equal((await stale).status(), 422)
    await page.getByRole('alert').filter({ hasText: /重新选择/ }).waitFor()
    await cleared()
    await capture('stale')
    assert.deepEqual(inspect(), before)
    await pick()
    await click(note)
    await offline()
    const owner = await connect(t, site, 'a', 'http')
    const other = await owner('task.submit', { action: 'organize', text: '另一个任务', requestKey: 'second' })
    success(other)
    success(await owner('message.move', { taskId: material.taskId, messageId: material.messageId,
      targetTaskId: other.taskId, requestKey: 'move' }))
    const moved = inspect(), denied = page.waitForResponse('**/task.review')
    await press('原请求重试')
    assert.equal((await denied).status(), 403)
    await page.getByText(/权限不足/).first().waitFor()
    assert.equal(await page.locator('article, .quotation, [data-review], nav [data-task]').count(), 0)
    assert.ok(!(await page.content()).includes(proof))
    assert.equal(await page.getByLabel('私聊内容').inputValue(), '')
    assert.deepEqual(inspect(), moved)
    await capture('revoked')
  })

  test('F52-03 · late responses after changing versions or switching accounts ' + width, { timeout: 25000 }, async t => {
    const { page, touch, press, button, quote, focus, field, note, click, site, capture } = await open(t, width)
    await press('继续修改')
    await page.getByLabel('追加的正文').fill('新的结尾。')
    await press('确认生成 V2')
    await button('查看 V2').waitFor()
    for (const switchAccount of [false, true]) {
      await press('引用整稿')
      await focus.fill(phrase)
      await field.fill(question)
      await click(note)
      const held = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
      await page.route('**/task.review', async route => {
        const response = await route.fetch()
        assert.equal(response.status(), 200)
        held.resolve()
        await release.promise
        await route.fulfill({ response })
      }, { times: 1 })
      const delayed = page.waitForResponse('**/task.review')
      await press('发送')
      await held.promise
      try {
        if (switchAccount) {
          if (touch) await press('打开任务列表')
          await press('退出登录')
          await page.getByLabel('开发登录码').fill(credential(site, 'b'))
          await press('进入我的 Agent')
          await page.getByText('今天想整理什么？').waitFor()
        } else {
          await press('查看 V1')
          assert.equal(await page.locator('article pre').textContent(), body)
        }
      } finally { release.resolve() }
      await (await delayed).finished()
      await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
      assert.equal(await quote.or(focus).or(note).or(button('原请求重试')).count(), 0)
      assert.equal(await page.locator('[data-review]').count(), 0)
      if (switchAccount) {
        assert.equal(await page.getByLabel('私聊内容').inputValue(), '')
        const html = await page.content()
        for (const privateText of [phrase, proof, question, '开场安排']) assert.ok(!html.includes(privateText))
      } else assert.ok(await button('引用整稿').isEnabled())
      await capture(switchAccount ? 'late-logout' : 'late-switch')
    }
  })
}
