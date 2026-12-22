import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { enable, production } from './network-site.ts'
import { credential, success } from './driver.ts'
import { select } from './selection.ts'

const sentence = '林间小路向南延伸。'
const question = '资料有什么补充？'
for (const touch of [false, true]) {
  for (const scenario of ['ask', 'whole-history', 'selection-advanced', 'selection-sources', 'whole-retry'] as const) {
    test(`renewal after an unanswered ${scenario} · ${touch ? 'touch' : 'desktop'}`, async t => {
      const site = await production(t)
      const call = await enable(t, site)
      const saved = await call('task.submit', { action:'save', title:'路线', text:sentence+'风从树梢吹来。', requestKey:'draft' })
      success(saved)
      const { taskId, versionId } = saved
      const advance = async () => success(await call('task.append', {
        taskId, baseVersionId:versionId, expectedLatestVersionId:versionId, requestKey:'next', text:'傍晚出发。', instruction:'追加时间',
      }))
      const note = async (text:string, requestKey:string) => success(await call('task.note', { taskId, text, requestKey }))
      const review = scenario !== 'ask'
      const historical = scenario === 'whole-history'
      const whole = historical || scenario === 'whole-retry'
      const moving = scenario === 'selection-sources'
      if (historical) await advance()
      if (review) await note('资料甲', 'first')
      if (moving) await note('待另存资料', 'extra')
      const browser = await chromium.launch({ channel:'chrome' })
      t.after(() => browser.close())
      const page = await browser.newPage({ viewport:touch ? {width:375,height:812} : {width:1440,height:900}, isMobile:touch, hasTouch:touch })
      page.setDefaultTimeout(5000)
      await page.route('**/*', route => route.request().url().startsWith(site.url+'/') ? route.continue() : route.abort())
      const button = (name:string) => page.getByRole('button',{name,exact:true})
      const field = page.getByLabel('改稿要求',{exact:true})
      const action = review ? 'task.review' : 'task.revise'
      const operations:string[] = [], keys:string[] = []
      page.on('request', r => {
        if (r.method() !== 'POST') return
        const op = r.url().split('/').at(-1)!
        operations.push(op)
        if (op === action) keys.push(r.postDataJSON().requestKey)
      })
      await page.goto(site.url)
      await page.locator('#code').fill(credential(site,'a'))
      await button('进入我的 Agent').click()
      if (touch) await button('打开任务列表').click()
      await page.locator('nav button[data-task]').first().click()
      if (whole) {
        if (historical) await button('查看 V1').click()
        await button('引用整稿').click()
        await page.getByLabel('核对原句').fill(sentence)
      } else {
        await select(page,touch,0,sentence.length)
        await button('回复').click()
      }
      await button(review?'只复核':'问字数或原意').click()
      if (review) await page.getByLabel(/资料甲/).check()
      if (moving) await page.getByLabel(/待另存资料/).check()
      await field.fill(question)
      const submit = async (label:string, code:number) => {
        const reply = page.waitForResponse(r => r.url() === site.url+'/api/v1/'+action)
        await button(label).click()
        const response = await reply
        assert.equal(response.status(),code)
        return response.json()
      }
      site.respond({},0,true)
      assert.equal((await submit('发送',503)).error,'unknown')
      assert.equal(site.calls().length,1)
      success(await call('agent.configure',{enabled:false}))
      assert.equal((await submit('原请求重试',503)).error,'disconnected')
      const settings = page.locator('.agent-settings')
      await settings.filter({hasText:'未授权'}).waitFor()
      if (scenario === 'selection-advanced') await advance()
      if (review) await note('资料乙', 'second')
      await enable(t,site)
      if (moving) {
        // Between the stale response and the fresh read another session moves
        // one of the selected notes. Only the remaining note may be sent.
        const before = await call('task.read',{taskId})
        success(before)
        const messageId = before.discussion.find(m => m.text === '待另存资料')!.messageId
        const target = await call('task.submit',{action:'save',title:'另存',text:'另一任务',requestKey:'target'})
        success(target)
        await page.route('**/api/v1/task.read', async route => {
          success(await call('message.move',{taskId,targetTaskId:target.taskId,messageId,requestKey:'move'}))
          await route.continue()
        }, {times:1})
      }
      const lostRead = scenario === 'whole-retry'
      if (lostRead) await page.route('**/api/v1/task.read',route => route.abort(),{times:1})
      let offset = operations.length
      assert.equal((await submit('原请求重试',409)).error,'stale')
      await page.locator('.revise [role=alert]').waitFor()
      await page.waitForLoadState('networkidle')
      if (lostRead) {
        assert.match(await page.locator('.revise [role=alert]').innerText(), /原请求重试/)
        assert.equal(await field.inputValue(),question)
        assert.equal(await page.getByLabel('核对原句').inputValue(),sentence)
        assert.ok(await page.getByLabel(/资料甲/).isChecked())
        assert.equal(site.calls().length,1)
        offset = operations.length
        assert.equal((await submit('原请求重试',409)).error,'stale')
        await page.waitForLoadState('networkidle')
      }
      const after = operations.slice(offset)
      const message = await page.locator('.revise [role=alert]').innerText()
      console.log(scenario, touch, after, await settings.innerText(), message, 'calls',site.calls().length,site.url)
      const attempts = lostRead ? 4 : 3
      assert.deepEqual(keys,Array(attempts).fill(keys[0]))
      assert.equal(site.calls().length,1)
      assert.equal(await field.inputValue(),question)
      assert.ok(await field.isEditable())
      assert.equal(after.filter(name => name==='agent.info').length,1)
      assert.match(await settings.innerText(),/已启用/)
      assert.equal(after.filter(name => name==='task.read').length,1)
      const draft = await call('task.read',{taskId})
      success(draft)
      assert.equal(draft.history.length,historical || scenario === 'selection-advanced' ? 2 : 1)
      if (scenario === 'selection-advanced') {
        assert.equal(await page.locator('.quotation').count(),0)
        assert.match(message,/重新选|重选/)
        assert.ok(await button('查看 V2').isVisible())
        assert.ok(await button('发送').isDisabled())
      } else {
        assert.match(await page.locator('.quotation').innerText(),/引用 V1/)
        if (whole) assert.equal(await page.getByLabel('核对原句').inputValue(),sentence)
        if (moving) {
          assert.equal(await page.getByLabel(/待另存资料/).count(),0)
          assert.match(message,/移除/)
        }
        if (review) {
          assert.ok(await page.getByLabel(/资料甲/).isChecked())
          assert.equal(await page.getByLabel(/资料乙/).isChecked(),false)
        }
        assert.ok(await button('发送').isEnabled())
        site.respond(review ? { outcome:'unverified', answer:'需核对时间。', citations:[0] } : { answer:'描述方向。' })
        const sent = await submit('发送',200)
        assert.equal(sent.status,review?'reviewed':'readonly')
        assert.equal(keys.length,attempts+1)
        assert.notEqual(keys[attempts],keys[0])
        assert.equal(site.calls().length,2)
        if (review) assert.deepEqual(site.calls()[1].materials,['资料甲'])
      }
    })
  }
}
