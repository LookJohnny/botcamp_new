import assert from 'node:assert/strict'
import type { Page } from 'playwright'

// Layout probes only. The driver never writes the browser Selection or constructs a request.
export async function select(page: Page, touch: boolean, start: number, end: number) {
  const pre = page.locator('article pre')
  await pre.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const points = await pre.evaluate((element, range) => {
    const caret = (n: number, right: boolean) => {
      const probe = document.createRange()
      probe.setStart(element.firstChild!, n)
      probe.setEnd(element.firstChild!, n + 1)
      const rect = probe.getBoundingClientRect()
      return { x: right ? rect.right - 1 : rect.left + 1, y: rect.y + rect.height / 2 }
    }
    return [caret(range.start, false), caret(range.end - 1, true)] as const
  }, { start, end })
  const [from, to] = points
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
    await page.waitForTimeout(600)
    for (let i = 1; i <= 12; i++) {
      const x = from.x + (to.x - from.x) * i / 12, y = from.y + (to.y - from.y) * i / 12
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 15 })
    await page.mouse.up()
  }
  const offsets = await page.evaluate(() => {
    const sel = window.getSelection()
    const range = sel?.rangeCount ? sel.getRangeAt(0) : null
    return [range?.startOffset, range?.endOffset]
  })
  console.log(touch ? 'touch 600ms + 12 moves' : 'mouse drag', offsets)
  assert.deepEqual(offsets, [start, end])
  await page.getByRole('button', { name: '回复', exact: true }).waitFor()
}
