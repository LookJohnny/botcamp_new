import assert from 'node:assert/strict'
import { writeSync } from 'node:fs'
import { join } from 'node:path'
import { digest, openSite, siteDir } from '../src/site.ts'
import { start } from '../src/server.ts'
import { audit } from './b041-audit.ts'
import { agentId, continuedBody, shortBody } from './b041-fixture.ts'
import { audit as auditContinuation } from './b042-audit.ts'
import { audit as auditReview } from './b043-audit.ts'

const site = openSite(siteDir)
const { db } = site
const mode = process.env.MODE
const continuation = process.env.BC_AUDIT === 'draft-continuation'
const shorten = process.env.BC_AUDIT === 'draft-shortening'
const review = process.env.BC_AUDIT === 'review'
if (mode === 'abort' || mode === 'kill') {
  const observe = review ? auditReview : continuation || process.env.BC_AUDIT === 'continuation' ? auditContinuation : audit
  db.function('cut', () => {
    const visible = observe(join(siteDir, 'site.sqlite')).counts
    const staged = db.prepare(review ? `SELECT (SELECT count(*) FROM reviews) reviews,
      (SELECT count(*) FROM receipts) receipts, (SELECT count(*) FROM messages) messages,
      (SELECT count(*) FROM versions) versions` : `SELECT (SELECT count(*) FROM draft_actions) actions,
      (SELECT count(*) FROM messages) messages, (SELECT count(*) FROM versions) versions`).get()
    // One synchronous, redacted record survives SIGKILL.
    writeSync(2, JSON.stringify({ visible, staged }) + '\n')
    if (mode === 'kill') process.kill(process.pid, 'SIGKILL')
    return 1
  })
  db.exec(`CREATE TEMP TRIGGER cut BEFORE INSERT ON receipts
    WHEN NEW.operation IN (${review ? "'review'" : "'finalize','shorten','continue'"})
    BEGIN SELECT cut(); SELECT RAISE(ABORT,'fault'); END`)
}
// Review workers receive a fixed queue before requests arrive. Cold workers
// get no replies. Draft generation remains restricted to the preview worker.
const replies: unknown[] = []
if (review) process.once('message', preset => {
  assert.ok(Array.isArray(preset))
  replies.push(...preset)
  process.send!('armed')
})
const agent = review ? { id: agentId, async run(context: object) {
  // Record the actual invocation even if the later receipt write kills this process.
  writeSync(2, JSON.stringify({ contextDigest: digest(JSON.stringify(context)) }) + '\n')
  assert.ok(replies.length, 'unexpected review invocation')
  return replies.shift()
} } : continuation || shorten ? { id: agentId, async run(input: object) {
  assert.equal(mode, 'draft-preview')
  assert.ok('operation' in input && input.operation === (continuation ? 'continue' : 'shorten'))
  return { body: continuation ? continuedBody : shortBody }
} } : undefined
const server = start(site, 0, { agent })
server.on('request', (request, response) => {
  if (mode === 'barrier' && request.headers['x-burst']) process.send!('ready')
  if (mode === 'loss') response.end = () => {
    process.send!({ dropped: response.statusCode })
    response.destroy()
    return response
  }
})
server.once('listening', () => {
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  process.send!('http://127.0.0.1:' + address.port)
})
process.on('disconnect', () => {
  server.close(() => db.close())
  server.closeAllConnections()
})
