import assert from 'node:assert/strict'
import { writeSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openSite, siteDir } from '../src/site.ts'
import { start } from '../src/server.ts'
import { testAgent } from './b03-agent.ts'
import { phrase, casual, simulated } from './b03-fixture.ts'

const site = openSite(siteDir)
const mode = process.env.MODE
const gate = Promise.withResolvers<void>()
process.on('message', value => { if (value === 'release') gate.resolve() })
const notify = (event: unknown) => process.send!(event)
if (mode === 'abort' || mode === 'kill') {
  site.db.function('observer', () => {
    const reader = new DatabaseSync(join(siteDir, 'site.sqlite'), { readOnly: true })
    try {
      const counts = `SELECT (SELECT count(*) FROM versions) v, (SELECT count(*) FROM messages) m,
        (SELECT count(*) FROM receipts) r`
      const visible = reader.prepare(counts).get()
      if (mode === 'kill') {
        writeSync(2, JSON.stringify({ visible, staged: site.db.prepare(counts).get() }) + '\n')
        process.kill(process.pid, 'SIGKILL')
      } else notify(visible)
    } finally { reader.close() }
    return 1
  })
  site.db.exec(`CREATE TEMP TRIGGER fail BEFORE INSERT ON receipts
    WHEN NEW.operation='revise' AND (SELECT count(*) FROM versions)=6 AND (SELECT count(*) FROM messages)=6
    BEGIN SELECT observer(); SELECT RAISE(ABORT,'fault'); END`)
}
const server = start(site, 0, {
  trace(event) { console.error(JSON.stringify(event)) },
  // Only migration tests open the old, queryable adapter.
  ...(mode === 'recover' ? { model: {
    async lookup(callId: string) { notify({ lookup: callId }); return simulated },
  } } : { agent: testAgent(async input => {
    assert.deepEqual(input, { operation: 'rewrite', excerpt: phrase, instruction: casual })
    notify({ operation: 'rewrite' })
    if (mode === 'pause') await gate.promise
    if (mode === 'unknown') throw Error('lost result')
    return { replacement: simulated }
  }) }),
})
if (mode === 'loss') server.on('request', (request, response) => {
  if (request.url?.endsWith('task.revise') && request.headers['x-drop-reply'] === '1') response.end = () => {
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
