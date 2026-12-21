import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import { initSite, openSite } from '../src/site.ts'
import type { Options } from '../src/revision.ts'
import { start } from '../src/server.ts'

export async function fixture(context: TestContext, options: Options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'bc-test-'))
  const dir = join(root, 'site')
  initSite(dir)
  const site = openSite(dir)
  const server = start(site, 0, options)
  context.after(async () => {
    server.closeAllConnections()
    await new Promise<void>(done => server.close(() => done()))
    site.db.close()
    rmSync(root, { recursive: true, force: true })
  })
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Missing port')
  return { ...site, dir, url: 'http://127.0.0.1:' + address.port }
}
