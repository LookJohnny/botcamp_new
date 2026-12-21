import assert from 'node:assert/strict'
import { writeSync } from 'node:fs'
import { join } from 'node:path'
import { openSite, siteDir } from '../src/site.ts'
import { start } from '../src/server.ts'
import { audit } from './b041-audit.ts'
import { audit as auditContinuation } from './b042-audit.ts'

const site = openSite(siteDir)
const { db } = site
const mode = process.env.MODE
if (mode === 'abort' || mode === 'kill') {
  db.function('cut', () => {
    const visible = (process.env.BC_AUDIT === 'continuation' ? auditContinuation : audit)(join(siteDir, 'site.sqlite')).counts
    const staged = db.prepare(`SELECT (SELECT count(*) FROM draft_actions) actions,
      (SELECT count(*) FROM messages) messages, (SELECT count(*) FROM versions) versions`).get()
    // One synchronous, redacted record survives SIGKILL.
    writeSync(2, JSON.stringify({ visible, staged }) + '\n')
    if (mode === 'kill') process.kill(process.pid, 'SIGKILL')
    return 1
  })
  db.exec(`CREATE TEMP TRIGGER cut BEFORE INSERT ON receipts
    WHEN NEW.operation IN ('finalize','shorten','continue') BEGIN SELECT cut(); SELECT RAISE(ABORT,'fault'); END`)
}
const server = start(site)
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
