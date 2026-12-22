import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium, type Locator } from 'playwright'
import { digest } from '../src/site.ts'
import { production } from './network-site.ts'
import { revokeBefore } from './chrome-service.ts'
import { connect, credential, success } from './driver.ts'
import { audit } from './b042-audit.ts'
import { reviewLedger, type Review } from './b043-browser-observer.ts'
import { result } from '../packages/contracts/index.ts'
import { select } from './selection.ts'

const title = '放映手册'
const phrase = '支持离线使用'
const question = '这句话属实吗？'
const v1 = '1. 放映手册\n2. 支持离线使用。'
const middle = '🎬 入场说明\n\n仅周六放映。'
const closing = '支持离线使用。'
const v3 = v1 + '\n' + middle + '\n' + closing
const start = v3.lastIndexOf(phrase)
const selection = { kind: 'selection', start, end: start + phrase.length, excerpt: phrase } as const
const whole = { kind: 'whole', bodyDigest: digest(v3) } as const
const launchQuestion = '请 Codex 查一下，这个功能上线了吗？'
const proof = '验证通过：支持离线使用'
const negative = '验证未通过：支持离线使用'
const description = '功能说明：支持离线使用'
const other = '验证通过：仅周六放映'
const original = title + '\n' + phrase + '。'

for (const width of [1440, 375]) test('F52 · V3 review before revision, Chrome ' + width,
  { timeout: 80000 }, async t => {
    const cleanup = new AsyncDisposableStack()
    t.after(() => cleanup.disposeAsync())
    const root = mkdtempSync(join(tmpdir(), 'b043-browser-'))
    cleanup.defer(() => rmSync(root, { recursive: true }))
    const site = await production(t)
    const {dir} = site
    const replacement = width===1440 ? '请先下载离线包' : '出发前，请在有网时下载离线包'
    const conflictAnswer = width===1440 ? '指定记录互相矛盾。' : '第二份资料验证未通过，第一份资料验证通过。两份记录相互矛盾，无法据此确认离线可用。'
    const citationOrder = width===1440 ? [0,1] : [1,0]
    const v4 = v3.slice(0, start) + replacement + v3.slice(selection.end)
    const evidence = join(process.env.BC_EVIDENCE ?? root, 'b043', String(width))
    mkdirSync(evidence, { recursive: true })
    const database = join(dir, 'site.sqlite')
    const inspect = () => audit(database)
    const browser = await chromium.launch({ channel: process.env.BC_BROWSER || 'chrome' })
    cleanup.defer(() => browser.close())
    const touch = width === 375, viewport = { width, height: touch ? 812 : 900 }
    const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch, locale: 'zh-CN' })
    page.setDefaultTimeout(6500)
    const issues: string[] = [], network: string[] = [], submissions: string[] = []
    page.on('pageerror', error => issues.push(error.name))
    page.on('request', request => {
      const url = new URL(request.url())
      if (url.origin !== site.url) issues.push('external request')
      if (url.pathname === '/api/v1/task.review') submissions.push(digest(request.postData()!))
    })
    page.on('response', response => {
      const path = new URL(response.url()).pathname
      if (path.startsWith('/api/v1/')) network.push(path.slice(8) + ' ' + response.status())
    })
    page.on('requestfailed', request => {
      const path = new URL(request.url()).pathname
      if (path.startsWith('/api/v1/')) network.push(path.slice(8) + ' failed')
    })
    cleanup.defer(() => writeFileSync(join(evidence, 'network.log'), network.join('\n') + '\n'))
    console.log(browser.version(), viewport, 'touch emulation', touch)
    const click = (element: Locator) => touch ? element.tap() : element.click()
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const press = (name: string) => click(button(name))
    const menu = async () => { if (touch) await press('打开任务列表') }
    const field = page.getByLabel('改稿要求', { exact: true })
    const article = page.locator('article')
    const quote = page.locator('.quotation')
    const item = (review: Review) => page.locator('[data-review-id="' + review.reviewId + '"]')
    const card = (review: Review) => page.locator('[aria-label="复核结论"][data-review="' + review.reviewId + '"]').last()
    async function capture(stage: string, target?: Locator) {
      if (target) await target.evaluate(el => el.scrollIntoView({ block: 'center' }))
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('.room,article,.quotation,.revise,[aria-label="复核结论"]')].every(el => el.scrollWidth <= el.clientWidth)))
      await page.screenshot({ path: join(evidence, stage + '.png') })
    }
    async function login(actor: 'a' | 'b') {
      await page.getByLabel('开发登录码').fill(credential(site, actor))
      await press('进入我的 Agent')
      await page.getByLabel('私聊内容').waitFor()
    }
    async function verify(n: number, text: string) {
      await article.locator('.tags').getByText('V' + n, { exact: true }).waitFor()
      assert.equal(await article.locator('.selectable').textContent(), text)
    }
    async function append(n: number, text: string) {
      await press('继续修改')
      await page.getByLabel('追加的正文').fill(text)
      await press('确认生成 V' + n)
      await button('查看 V' + n).waitFor()
    }
    async function pick(start: number, text = phrase) {
      await select(page, touch, start, start + text.length)
      await press('回复')
      assert.equal(await quote.locator('div').textContent(), text)
      const label = await quote.innerText()
      const location = start === v3.indexOf(phrase) ? '第 2 行第 4 字起' :
        start === selection.start ? '第 6 行第 1 字起' : '第 5 行第 1 字起'
      for (const expected of [title, taskId.slice(0, 8), 'V3', '选句', location]) {
        assert.ok(label.includes(expected), 'Missing task, version or selection offsets')
      }
    }

    async function show(review: Review) {
      const shown = card(review)
      await shown.waitFor()
      assert.equal(await shown.getAttribute('data-receipt'), review.receiptId)
      const text = await shown.innerText()
      for (const part of ['V3', review.focus, review.question, review.answer, review.method, ...review.sources.map(s => s.text)]) {
        assert.ok(text.includes(part), 'Missing version, quote, answer, method or evidence')
      }
    }
    async function loginAndOpen() {
      await login('a')
      await menu()
      await click(page.locator('nav [data-task="' + taskId + '"]'))
    }
    const notes = new Map<string, string>()
    async function add(text: string) {
      await press('补充文字资料')
      await page.getByLabel('资料正文').fill(text)
      const sent = page.waitForResponse('**/task.note')
      await press('只归档')
      const note = result['task.note'].parse(await (await sent).json())
      success(note)
      assert.equal(note.taskId, taskId)
      notes.set(text, note.messageId)
      await page.getByRole('dialog').waitFor({ state: 'hidden' })
    }
    async function choose(...sources: string[]) {
      for (const text of sources) {
        const option = page.getByRole('checkbox', { name: new RegExp(text) })
        if (!await option.isChecked()) await click(option)
      }
      assert.equal(await page.getByRole('checkbox', { checked: true }).count(), sources.length)
    }
    async function send(scope: Review['scope'], focus: string, ask: string, sources: string[],
      outcome: Review['outcome'], before = inspect(), retry = false) {
      if (!retry) site.respond({outcome,answer:outcome==='conflict'?conflictAnswer:outcome==='unverified'?'未核实，未指定资料。':'合成记录支持这句话。',citations:outcome==='conflict'?citationOrder:sources.map((_,i)=>i)})
      const sent = page.waitForResponse(/\/task\.(review|revise)$/)
      const checked = page.waitForResponse('**/review.read')
      await press(retry ? '原请求重试' : '发送')
      const response = await sent
      const op = new URL(response.url()).pathname.split('/').at(-1)
      assert.equal(op, 'task.review', 'A fact check on V3 must be a review, never a revision')
      assert.equal(response.status(), 200)
      const submitted = result['task.review'].parse(await response.json())
      assert.ok(submitted.ok && submitted.status === 'reviewed')
      const { replayed, ...review } = submitted
      assert.equal(replayed, retry)
      const materialIds = sources.map(text => notes.get(text)!)
      assert.deepEqual(response.request().postDataJSON(), { taskId, versionId, fileId, scope, focus,
        question: ask, materialIds, requestKey: review.requestKey })
      assert.equal(review.number, 3)
      assert.equal(review.taskId, taskId)
      assert.equal(review.versionId, versionId)
      assert.equal(review.fileId, fileId)
      assert.equal(review.question, ask)
      assert.equal(review.focus, focus)
      assert.deepEqual(review.scope, scope)
      assert.equal(review.outcome, outcome)
      assert.deepEqual(review.sources, sources.map(text => ({ text, messageId: notes.get(text) })))
      assert.deepEqual(await (await checked).json(), review)
      await show(review)
      await verify(3, v3)
      reviewLedger(database, before, review)
      return review
    }

    await page.goto(site.url)
    await login('a')
    await page.getByText('今天想整理什么？').waitFor()
    assert.equal(inspect().counts.tasks, 0)
    await page.getByLabel('私聊内容').fill(original)
    await press('整理成稿')
    await page.getByRole('alert').filter({hasText:'助手未连接'}).waitFor()
    assert.equal(await page.getByLabel('私聊内容').inputValue(),original)
    assert.equal(site.calls().length,0)
    await press('助手设置')
    await press('授权并启用 Claude Code')
    await button('停用助手').waitFor()
    await capture('00-authorized')
    await press('关闭设置')
    site.respond({title,body:v1})
    await press('重试整理')
    await site.waitCount(1)
    assert.deepEqual(site.calls(),[{operation:'organize',text:original}])
    await verify(1, v1)
    await append(2, middle)
    await append(3, closing)
    await verify(3, v3)
    const taskId = (await article.getAttribute('data-task'))!
    const versionId = (await article.getAttribute('data-version'))!
    const http = await connect(t, site, 'a', 'http')
    const draft = await http('task.read', { taskId })
    success(draft)
    const fileId = draft.files.find(file => file.versionId === versionId)!.fileId
    await pick(v3.indexOf(phrase))
    await press('问字数或原意')
    for (const query of ['这份资料有多少字', '请帮我核实一下这句的原意']) {
      const before = inspect()
      site.respond({answer:'合成助手的只读回答。'})
      await field.fill(query)
      const reply = page.waitForResponse(/\/task\.(review|revise)$/)
      await press('发送')
      assert.equal((await reply).request().postDataJSON().phase, 'ask')
      assert.equal((await (await reply).json()).status, 'readonly')
      const after = inspect()
      assert.deepEqual(site.calls().at(-1),{operation:'ask',excerpt:phrase,instruction:query})
      for (const table in before.hashes) if(table!=='agent_calls') assert.equal(after.hashes[table],before.hashes[table])
    }
    await field.fill(question)
    await press('取消引用')
    assert.equal(await field.inputValue(), question)
    assert.ok(await button('发送').isDisabled())
    await pick(start)
    await press('只复核')
    assert.equal(await field.inputValue(), question)
    await capture('01-quote', quote)
    const first = await send(selection, phrase, question, [], 'unverified')
    assert.match(first.answer, /未核实/)
    await capture('02-no-source', card(first))
    assert.deepEqual(await http('task.read', { taskId }), draft)
    await press('← 返回私聊')
    const chatResult = button('查看复核结论')
    await chatResult.first().waitFor()
    await capture('03-chat', chatResult.last())
    const chatRead = page.waitForResponse('**/review.read')
    await click(chatResult.last())
    assert.deepEqual(await (await chatRead).json(), first)
    await show(first)
    await page.reload()
    await loginAndOpen()
    await verify(3, v3)
    await press('复核记录')
    await click(item(first))
    await show(first)
    assert.equal(await page.locator('.versions button').count(), 3)
    await capture('04-reopen', card(first))

    for (const text of [description, proof, negative, other]) await add(text)
    await press('引用整稿')
    await page.getByLabel('核对原句').fill(phrase)
    await field.fill(launchQuestion)
    assert.ok(await button('发送').isDisabled())
    assert.equal(await button('只复核').getAttribute('aria-pressed'), 'false')
    await press('只复核')
    await choose(description)
    assert.equal(await quote.locator('div').textContent(), v3)
    const label = await quote.innerText()
    for (const part of [title, taskId.slice(0, 8), 'V3', '整稿']) assert.ok(label.includes(part))
    await capture('05-whole', field)
    const baseline = inspect(), attempts = submissions.length
    await page.context().setOffline(true)
    await press('发送')
    await button('原请求重试').waitFor()
    assert.equal(await field.inputValue(), launchQuestion)
    assert.deepEqual(inspect(), baseline)
    await capture('06-offline', button('原请求重试'))
    await page.context().setOffline(false)
    site.respond({outcome:'unverified',answer:'未核实，功能说明不能替代上线记录。',citations:[0]})
    let lost: Review | undefined
    await page.route('**/task.review', async route => {
      const response = await route.fetch()
      assert.equal(response.status(), 200)
      const submitted = result['task.review'].parse(await response.json())
      assert.ok(submitted.ok && submitted.status === 'reviewed')
      const { replayed, ...first } = submitted
      assert.equal(replayed, false)
      lost = first
      await route.abort('failed')
    }, { times: 1 })
    const failure = page.waitForEvent('requestfailed', request => request.url().endsWith('/task.review'))
    await press('原请求重试')
    await failure
    await button('原请求重试').waitFor()
    assert.ok(lost)
    const committed = reviewLedger(database, baseline, lost)
    const launchCheck = await send(whole, phrase, launchQuestion, [description], 'unverified', baseline, true)
    assert.match(launchCheck.answer, /未核实.*功能说明.*上线记录/)
    assert.deepEqual(lost, launchCheck)
    assert.deepEqual(inspect(), committed)
    assert.equal(submissions.length - attempts, 3)
    assert.equal(new Set(submissions.slice(attempts)).size, 1)
    console.log(width, 'offline → lost response → replay: 3 identical requests, 1 receipt')
    await capture('07-description', card(launchCheck))

    // Corrupt the anchor in transit once. The real server must reject it
    // and the browser must require a new selection without broadening scope.
    await pick(start)
    await press('只复核')
    await field.fill('这句话属实吗？改为另一句。')
    site.respond({clarify:true})
    const beforeClarify = inspect()
    await press('发送')
    await page.getByRole('alert').filter({ hasText: /单独|分开/ }).waitFor()
    const clarified = inspect()
    assert.equal(clarified.counts.agent_calls,beforeClarify.counts.agent_calls!+1)
    for(const table in beforeClarify.hashes) if(table!=='agent_calls') assert.equal(clarified.hashes[table],beforeClarify.hashes[table])
    await field.fill(question)
    const beforeStale = inspect()
    await page.route('**/task.review', async route => {
      const body = route.request().postDataJSON()
      await route.continue({ postData: JSON.stringify({ ...body, scope: { ...body.scope, start: start - 1 } }) })
    }, { times: 1 })
    const stale = page.waitForResponse('**/task.review')
    await press('发送')
    assert.equal((await stale).status(), 422)
    await page.getByRole('alert').filter({ hasText: /重选|重新选/ }).waitFor()
    assert.equal(await field.inputValue(), question)
    assert.ok(await button('发送').isDisabled())
    assert.equal(await quote.count(), 0)
    assert.deepEqual(inspect(), beforeStale)
    await capture('08-reselect', field)
    await pick(start)
    await press('只复核')
    await choose(proof, negative)
    const conflict = await send(selection, phrase, question, [proof, negative], 'conflict')
    assert.equal(conflict.answer,conflictAnswer)
    assert.deepEqual(conflict.citations,citationOrder)
    assert.deepEqual(site.calls().at(-1),{operation:'review',excerpt:phrase,focus:phrase,question,materials:[proof,negative]})
    assert.equal(await card(conflict).locator('[data-outcome]').textContent(),conflictAnswer)
    assert.equal(await card(conflict).getByText('引用顺序 · '+citationOrder.map(i=>'资料 '+(i+1)).join(' → '),{exact:true}).count(),1)
    console.log('Synthetic outputs',width,{conflictAnswer,citationOrder,replacement})
    await capture('09-conflict', card(conflict))

    await pick(start)
    await press('只复核')
    await field.fill(question)
    await choose(proof)
    const confirmed = await send(selection, phrase, question, [proof], 'supported')
    await capture('10-proof', card(confirmed))
    const beforeEdit = inspect()
    assert.equal(beforeEdit.counts.versions, 3)
    assert.equal(beforeEdit.counts.reviews, 4)
    assert.equal(await field.inputValue(), '')
    site.respond({replacement})
    const instruction = '提醒用户提前下载'
    await field.fill(instruction)
    assert.ok(await button('发送').isDisabled())
    await press('改稿')
    await press('助手改写')
    const preparing = page.waitForResponse(/\/task\.(review|revise)$/)
    await press('预览改稿')
    const prepared = await preparing
    assert.ok(prepared.url().endsWith('/task.revise'))
    const preview = await prepared.json()
    assert.equal(preview.status, 'preview')
    assert.equal(preview.replacement, replacement)
    assert.deepEqual(site.calls().at(-1),{operation:'rewrite',excerpt:phrase,instruction})
    const total = site.calls().length
    assert.equal(total,9)
    assert.deepEqual(site.calls()[4],{operation:'review',excerpt:v3,focus:phrase,question:launchQuestion,materials:[description]})
    assert.equal(await page.getByLabel('替换后').textContent(), preview.replacement)
    assert.equal(await page.getByLabel('原句', { exact: true }).textContent(), phrase)
    assert.equal(prepared.request().postDataJSON().phase, 'preview')
    assert.equal(prepared.request().postDataJSON().mode, 'rewrite')
    const previewState = inspect()
    for (const table of ['versions', 'messages', 'files', 'reviews', 'receipts', 'revisions', 'progress']) {
      assert.equal(previewState.hashes[table], beforeEdit.hashes[table], table)
    }
    await capture('10b-preview', page.getByRole('region', { name: '改稿预览' }))
    const changed = page.waitForResponse(/\/task\.(review|revise)$/)
    await press('确认改稿')
    const edit = await changed
    assert.ok(edit.url().endsWith('/task.revise'))
    assert.equal(edit.status(), 200)
    const editBody = edit.request().postDataJSON()
    assert.deepEqual(editBody, { ...prepared.request().postDataJSON(), phase: 'confirm', previewId: preview.previewId })
    assert.notEqual(editBody.requestKey, confirmed.requestKey)
    assert.equal(editBody.baseVersionId, versionId)
    assert.equal(editBody.start, selection.start)
    assert.equal(editBody.end, selection.end)
    await verify(4, v4)
    const afterEdit = inspect()
    assert.equal(site.calls().length,total)
    console.log('pnpm start / Chrome',width,'agent calls',total,'V4 sha256',digest(v4))
    assert.equal(afterEdit.counts.versions, 4)
    assert.equal(afterEdit.hashes.reviews, beforeEdit.hashes.reviews)
    assert.deepEqual(afterEdit.versions.slice(0, 3), beforeEdit.versions)
    assert.equal(afterEdit.versions[3]!.sha256, digest(v4))
    await capture('11-v4', article)
    const cli = await connect(t, site, 'a', 'cli')
    const mcp = await connect(t, site, 'a', 'mcp')
    for (const channel of [http, cli, mcp]) {
      assert.deepEqual(await channel('review.read', { taskId, reviewId: confirmed.reviewId }), confirmed)
      const saved = await channel('task.read', { taskId })
      success(saved)
      const fourth = saved.history[3]!
      assert.ok('baseVersionId' in fourth && fourth.baseVersionId === versionId)
      assert.deepEqual(saved.history.map(v => v.body), [v1, v1 + '\n' + middle, v3, v4])
    }
    assert.deepEqual(inspect(), afterEdit)

    // Cold reopen the same persisted V4 with no configured process.
    await menu()
    await press('退出登录')
    await page.getByLabel('开发登录码').waitFor()
    await site.restart(false)
    await page.goto(site.url)
    await loginAndOpen()
    await verify(4, v4)
    await press('复核记录')
    await click(item(confirmed))
    await show(confirmed)
    await capture('12-v3-history', card(confirmed))
    await press('复核记录')
    await press('查看 V3')
    await verify(3, v3)
    const statement = '仅周六放映'
    const offset = v3.indexOf(statement)
    await pick(offset, statement)
    const beforeExplicit = inspect()
    await field.fill(question)
    assert.ok(await button('发送').isDisabled())
    await field.press('Control+Enter')
    await page.getByRole('alert').filter({ hasText: /只复核/ }).waitFor()
    assert.deepEqual(inspect(), beforeExplicit)
    await press('只复核')
    await choose(other)
    await press('发送')
    await page.getByRole('alert').filter({hasText:'助手未连接'}).waitFor()
    assert.equal(await field.inputValue(),question)
    assert.deepEqual(inspect(),beforeExplicit)
    assert.equal(site.calls().length,total)
    await capture('13-disconnected',field)
    await site.restart()
    await page.goto(site.url)
    await loginAndOpen()
    await press('查看 V3')
    await verify(3,v3)
    await pick(offset,statement)
    await press('只复核')
    await field.fill(question)
    await choose(other)
    const old = await send({ kind: 'selection', start: offset, end: offset + statement.length, excerpt: statement },
      statement, question, [other], 'supported')
    assert.equal(await page.locator('.versions button').count(), 4)
    await capture('13-explicit', card(old))
    const unchanged = inspect()

    await press('← 返回私聊')
    await menu()
    await click(page.locator('nav [data-task="' + taskId + '"]'))
    await verify(4, v4)
    await press('复核记录')
    // Hold a real lookup response, switch to a different result, then
    // deliver the old response. It must never replace the newly chosen one.
    async function holdRead(review: Review, operation = 'review.read') {
      const held = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
      const done = Promise.withResolvers<void>()
      await page.route('**/' + operation, async route => {
        const response = await route.fetch()
        assert.equal(response.status(), 200)
        if (operation === 'review.read') assert.deepEqual(await response.json(), review)
        else assert.equal((await response.json()).taskId, taskId)
        held.resolve()
        await release.promise
        await route.fulfill({ response })
        done.resolve()
      }, { times: 1 })
      await click(item(review))
      await held.promise
      return async () => {
        release.resolve()
        await done.promise
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      }
    }
    const releaseOld = await holdRead(confirmed)
    await click(item(first))
    await show(first)
    await releaseOld()
    await show(first)
    assert.equal(await card(confirmed).count(), 0)
    assert.deepEqual(inspect(), unchanged)
    await capture('14-late', card(first))

    // Only move the test owner's note, via another real client. Reading
    // the earlier conclusion should fail and clear any sensitive UI.
    const owner = await connect(t, site, 'a', 'cli')
    const sameTitle = await owner('task.submit', { action: 'save', title, text: title + '\n同名的另一个任务', requestKey: 'second' })
    success(sameTitle)
    const releasePrivate = await holdRead(confirmed)
    success(await owner('message.move', { taskId, messageId: notes.get(proof), targetTaskId: sameTitle.taskId, requestKey: 'move' }))
    const beforeDenied = inspect()
    const lostAccess = await owner('review.read', { taskId, reviewId: confirmed.reviewId })
    assert.ok(!lostAccess.ok && lostAccess.error === 'forbidden')
    await releasePrivate()
    const denied = page.getByText(/权限不足/).first()
    await denied.or(card(confirmed)).first().waitFor()
    await capture('15-after-loss', await denied.isVisible() ? denied : card(confirmed))
    assert.ok(await denied.isVisible(), 'A delayed 200 exposed a conclusion after the material left the task')
    assert.equal(await page.locator('article,[data-review],.turn,nav [data-task]').count(), 0)
    assert.ok(!(await page.content()).includes(proof))
    assert.deepEqual(inspect(), beforeDenied)

    await page.reload()
    await loginAndOpen()
    await verify(4, v4)
    assert.equal(await page.locator('nav [data-task] strong').filter({ hasText: title }).count(), 2)
    await press('复核记录')
    const releaseDraft = await holdRead(old, 'task.read')
    success(await owner('message.move', { taskId, messageId: notes.get(other), targetTaskId: sameTitle.taskId, requestKey: 'move-other' }))
    const beforeDelayed = inspect()
    await releaseDraft()
    await denied.or(card(old)).first().waitFor()
    assert.ok(await denied.isVisible(), 'Held draft validation leaked an obsolete conclusion')
    assert.deepEqual(inspect(), beforeDelayed)
    await capture('15-delayed-draft')
    await page.reload()
    await loginAndOpen()
    await press('复核记录')
    const forbidden = page.waitForResponse('**/review.read')
    await click(item(confirmed))
    assert.equal((await forbidden).status(), 403)
    await denied.waitFor()
    assert.equal(await page.locator('article,[data-review],.turn,nav [data-task]').count(), 0)
    await capture('15-forbidden')

    await page.reload()
    await loginAndOpen()
    await verify(4, v4)
    await press('复核记录')
    await revokeBefore(page, site.url, 'review.read')
    const expired = page.waitForResponse('**/review.read')
    await click(item(first))
    assert.equal((await expired).status(), 401)
    await page.getByLabel('开发登录码').waitFor()
    assert.equal(await page.locator('article,[data-review],.turn,nav [data-task]').count(), 0)
    await capture('16-expired')
    await loginAndOpen()
    await press('复核记录')
    const releaseAfterLogout = await holdRead(first)
    await menu()
    const logout = page.waitForResponse('**/session.logout')
    await press('退出登录')
    assert.equal((await logout).status(), 200)
    await login('b')
    await page.getByText('今天想整理什么？').waitFor()
    await releaseAfterLogout()
    assert.equal(await page.getByLabel('私聊内容').inputValue(), '')
    const html = await page.content()
    for (const privateValue of [taskId, title, proof, phrase, first.reviewId, old.answer]) {
      assert.ok(!html.includes(privateValue), 'Private data survived an account switch')
    }
    await capture('17-account-b')
    assert.deepEqual(issues, [])
    console.log(width, 'cold restart / explicit only, delayed response, moved proof 403, 401, clean account B')
  })
