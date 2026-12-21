import assert from 'node:assert/strict'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openSite, siteDir } from '../src/site.ts'
import { start } from '../src/server.ts'
import { phrase, casual, simulated } from './b03-fixture.ts'

const site = openSite(siteDir)
const mode = process.env.MODE
const gate = Promise.withResolvers<void>()
process.on('message', value => { if (value === 'release') gate.resolve() })
const notify = (event: unknown) => process.send!(event)
if (mode === 'abort') {
  site.db.function('observer', () => {
    const reader = new DatabaseSync(join(siteDir, 'site.sqlite'), { readOnly: true })
    try {
      notify(reader.prepare(`SELECT (SELECT count(*) FROM versions) v, (SELECT count(*) FROM messages) m,
        (SELECT count(*) FROM receipts) r`).get())
    } finally { reader.close() }
    return 1
  })
  site.db.exec(`CREATE TEMP TRIGGER fail BEFORE INSERT ON receipts
    WHEN NEW.operation='revise' AND (SELECT count(*) FROM versions)=6 AND (SELECT count(*) FROM messages)=6
    BEGIN SELECT observer(); SELECT RAISE(ABORT,'fault'); END`)
}
const server = start(site, 0, {
  trace(event) { console.error(JSON.stringify(event)) },
  model: { async generate(callId: string, input: unknown) {
    assert.deepEqual(input, { excerpt: phrase, instruction: casual })
    notify({ callId })
    if (mode === 'pause') await gate.promise
    return simulated
  } },
})
if (mode === 'loss') server.on('request', (request, response) => {
  if (request.url?.endsWith('task.revise')) response.end = () => {
    notify({ dropped: response.statusCode })
    response.destroy()
    return response
  }
})
server.once('listening', () => {
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  notify('http://127.0.0.1:' + address.port)
})
process.on('disconnect', () => {
  gate.resolve()
  server.close(() => site.db.close())
  server.closeAllConnections()
})
