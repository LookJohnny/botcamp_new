import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { request } from 'node:http'
import { test } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { connect, counts, credential, material, success } from './driver.ts'
import { fixture } from './fixture.ts'

test('T09 · discard response after commit; same key recovers exact receipt', async context => {
  const site = await fixture(context)
  await new Promise<void>((done, reject) => {
    const outgoing = request(site.url + '/api/v1/task.submit', { method: 'POST', headers: {
      'Content-Type': 'application/json', Authorization: 'Bearer ' + credential(site, 'a'),
    } }, incoming => {
      incoming.destroy()
      done()
    })
    outgoing.on('error', reject)
    outgoing.end(JSON.stringify(material))
  })
  counts(site.db, 1)
  const record = site.db.prepare('SELECT * FROM receipts').get()!
  const cli = await connect(context, site, 'a', 'cli')
  const retry = await cli('task.submit', material)
  success(retry)
  assert.equal(retry.receiptId, record.id)
  assert.equal(retry.taskId, record.task)
  counts(site.db, 1)
})

test('T09 · failed receipt rolls back all business rows, then retry', async context => {
  const site = await fixture(context)
  const owner = await connect(context, site, 'a', 'http')
  site.db.exec("CREATE TEMP TRIGGER fail BEFORE INSERT ON receipts BEGIN SELECT RAISE(ABORT,'fault'); END")
  assert.deepEqual(await owner('task.submit', material), failure('unavailable'))
  counts(site.db, 0)
  site.db.exec('DROP TRIGGER fail')
  success(await owner('task.submit', material))
  counts(site.db, 1)
})

test('T09 · kill process between version and receipt, reopen journal and retry', async context => {
  const site = await fixture(context)
  const worker = spawn(process.execPath, ['--input-type=module', '-e', `
    import { openSite } from './src/site.ts'
    import { execute } from './src/service.ts'
    const site = openSite(process.env.DIR)
    site.db.function('crash', () => process.kill(process.pid, 'SIGKILL'))
    site.db.exec('CREATE TEMP TRIGGER crash BEFORE INSERT ON receipts BEGIN SELECT crash(); END')
    execute(site.db, process.env.TOKEN, 'task.submit', JSON.parse(process.env.INPUT))
  `], { env: { DIR: site.dir, TOKEN: credential(site, 'a'), INPUT: JSON.stringify(material) } })
  const [, signal] = await once(worker, 'exit')
  assert.equal(signal, 'SIGKILL')
  counts(site.db, 0)
  const owner = await connect(context, site, 'a', 'mcp')
  success(await owner('task.submit', material))
  counts(site.db, 1)
})
