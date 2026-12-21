// Both children load production code before either can open the site.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { start } from '../src/server.ts'
import { openSite, siteDir } from '../src/site.ts'

process.send!('ready')
await once(process, 'message')
const site = openSite(siteDir)
const mode = site.db.prepare('PRAGMA journal_mode').get()!.journal_mode
const server = start(site)
process.once('disconnect', () => {
  server.close(() => site.db.close())
  server.closeAllConnections()
})
await once(server, 'listening')
const address = server.address()
assert.ok(address && typeof address !== 'string')
process.send!({ url: 'http://127.0.0.1:' + address.port, mode })
