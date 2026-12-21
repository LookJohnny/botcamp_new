import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { request } from 'node:http'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { call } from '../src/client.ts'
import { digest } from '../src/site.ts'
import { test } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { channels, connect, credential, success } from './driver.ts'
import { fixture } from './fixture.ts'
import { sample, content } from './b03-fixture.ts'

for (const operation of ['task.download', 'task.finalize', 'task.shorten'] as const) {
  test('S15 · ' + operation + ' on the actual private HTTP service', async t => {
    const site = await fixture(t)
    const { taskId, baseVersionId, fileId, expectedLatestVersionId } = sample(site.db)
    const body = operation === 'task.download' ? { taskId, versionId: baseVersionId, fileId } :
      operation === 'task.finalize' ? { taskId, versionId: baseVersionId, requestKey: 'choice',
        instruction: '第三版就定稿吧', expectedGeneration: 0 } :
        { taskId, versionId: expectedLatestVersionId, requestKey: 'short', instruction: '再短一点' }
    const response = await fetch(site.url + '/api/v1/' + operation, { method: 'POST',
      headers: { Authorization: 'Bearer ' + credential(site, 'a'), 'Content-Type': 'application/json' },
      body: JSON.stringify(body) })
    const result = await response.json()
    assert.equal(response.status, 200, result.error)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    if (operation === 'task.download') {
      assert.deepEqual(result, { ok: true, version: 1, status: 'ready', filename: '拍摄邀请稿 1-V3-79fd74ec.txt', body: content })
    } else {
      assert.equal(result.status, 'completed')
      assert.equal(result.number, operation === 'task.finalize' ? 3 : 6)
    }
    const owner = await connect(t, site, 'a', 'http')
    const read = await owner('task.read', { taskId })
    success(read)
    assert.equal(read.history.length, operation === 'task.shorten' ? 6 : 5)
    assert.equal(read.personalFinal?.number, operation === 'task.finalize' ? 3 : undefined)
  })
}

const denied = failure('forbidden')
const until = () => Date.now() + 600000
function requests(edit: ReturnType<typeof sample>) {
  const { taskId, baseVersionId: versionId, fileId, expectedLatestVersionId } = edit
  const download = { taskId, versionId, fileId }
  const choice = { taskId, versionId, requestKey: randomUUID(), instruction: '第三版定稿', expectedGeneration: 0 }
  const shorten = { taskId, versionId: expectedLatestVersionId, requestKey: randomUUID(), instruction: '请帮我把文稿再缩短一点' }
  return { taskId, download, choice, shorten }
}

function snapshot(dir: string) {
  const db = new DatabaseSync(join(dir, 'site.sqlite'), { readOnly: true })
  try {
    db.exec('BEGIN')
    return ['tasks','versions','messages','files','progress','receipts','draft_actions'].map(name =>
      Number(db.prepare('SELECT count(*) n FROM ' + name).get()!.n))
  } finally { db.close() }
}

test('F49 · exact V3 under V5, ambiguity, invalid intent, reselect, replacement, stale replay and ABA', async t => {
  const site = await fixture(t)
  const { taskId, download, choice, shorten } = requests(sample(site.db))
  const other = requests(sample(site.db))
  const a = await connect(t, site, 'a', 'http')
  const read = await a('task.read', { taskId })
  success(read)
  const before = snapshot(site.dir)
  const candidates = await a('task.choose', { title: read.title, instruction: choice.instruction })
  success(candidates)
  assert.equal(candidates.instruction, choice.instruction)
  assert.equal(candidates.tasks.length, 2)
  for (const instruction of ['第三版定稿吗', '第三版定稿？', '第三版不定稿', '不要第三版定稿', '别人说第三版定稿',
    '“第三版定稿”', '他说「第三版就定稿吧」', '第三版定稿以后呢', '第零版定稿', '这句什么意思', '定稿', '第十十版定稿']) {
    assert.deepEqual(await a('task.finalize', { ...choice, instruction }), failure('clarify'))
  }
  assert.deepEqual(await a('task.finalize', { ...choice, instruction: '第六版定稿' }), failure('reselect'))
  assert.deepEqual(await a('task.finalize', { ...choice, versionId: other.choice.versionId }), failure('reselect'))
  assert.deepEqual(await a('task.download', { ...download, fileId: read.files[0]!.fileId }), failure('reselect'))
  assert.deepEqual(await a('task.shorten', { ...shorten, versionId: choice.versionId }), failure('stale'))
  for (const instruction of ['再短一点吗', '不要缩短', '你觉得怎样？', '缩短第三版', '还在生成中']) {
    assert.deepEqual(await a('task.shorten', { ...shorten, instruction }), failure('clarify'))
  }
  assert.deepEqual(snapshot(site.dir), before)
  const first = await a('task.finalize', choice)
  assert.ok(first.ok && first.status === 'completed')
  const next = { ...choice, versionId: read.history[1]!.versionId, instruction: 'V2 定稿',
    expectedGeneration: 1, requestKey: randomUUID() }
  const changed = await a('task.finalize', next)
  assert.ok(changed.ok && changed.status === 'completed' && changed.number === 2)
  assert.deepEqual(await a('task.finalize', choice), first)
  const after = await a('task.read', { taskId })
  success(after)
  assert.deepEqual(after.personalFinal, { versionId: next.versionId, generation: 2, number: 2 })
  assert.deepEqual(after.history, read.history)
  assert.deepEqual(after.files, read.files)
  const third = await a('task.finalize', { ...choice, expectedGeneration: 2, requestKey: randomUUID() })
  assert.ok(third.ok && third.status === 'completed' && third.number === 3)
  for (const edit of [{ ...next, requestKey: randomUUID() }, { ...other.choice, requestKey: choice.requestKey },
    { ...choice, versionId: next.versionId }, { ...choice, instruction: '第三版就定稿吧' }]) {
    assert.deepEqual(await a('task.finalize', edit), failure('conflict'))
  }
  assert.deepEqual(await a('task.shorten', { ...shorten, requestKey: choice.requestKey }), failure('conflict'))
  assert.deepEqual(await a('task.note', { taskId, text: '仅归档', requestKey: choice.requestKey }), failure('conflict'))
  assert.deepEqual(snapshot(site.dir), [2,10,14,10,2,3,3])
  console.log('same title, 12 non-commands, 5 non-edits, unchanged files + provenance, three choices', before, snapshot(site.dir))
})

test('S15-A2 · identical owner reads, downloads, receipts, denial and replay across HTTP / CLI / stdio MCP', async t => {
  const site = await fixture(t)
  const { taskId, download, choice, shorten } = requests(sample(site.db))
  const owners = await Promise.all(channels.map(channel => connect(t, site, 'a', channel)))
  const expected = { ok: true, version: 1, status: 'ready', filename: '拍摄邀请稿 1-V3-79fd74ec.txt', body: content }
  const before = snapshot(site.dir)
  for (const a of owners) assert.deepEqual(await a('task.download', download), expected)
  assert.deepEqual(snapshot(site.dir), before)
  const first = await owners[0]!('task.finalize', choice)
  const second = await owners[1]!('task.shorten', shorten)
  assert.ok(first.ok && first.status === 'completed' && first.versionId === download.versionId && first.number === 3)
  assert.ok(second.ok && second.status === 'completed' && second.number === 6)
  const read = await owners[2]!('task.read', { taskId })
  success(read)
  assert.equal(read.personalFinal?.number, 3)
  assert.ok(read.history[5]!.body.length < read.history[4]!.body.length)
  for (const [i, a] of owners.entries()) {
    const b = await connect(t, site, 'b', channels[i]!)
    assert.deepEqual(await a('task.finalize', choice), first)
    assert.deepEqual(await a('task.shorten', shorten), second)
    assert.deepEqual(await a('task.read', { taskId }), read)
    assert.deepEqual(await a('task.download', download), expected)
    assert.deepEqual(await b('task.finalize', choice), denied)
    assert.deepEqual(await b('task.shorten', shorten), denied)
    assert.deepEqual(await b('task.download', download), denied)
    assert.deepEqual(await b('task.download', { ...download, taskId: randomUUID() }), denied)
    console.log(channels[i], 'A + B', first, second, 'V3', Buffer.byteLength(content), digest(content), 'denials=4')
  }
  assert.deepEqual(snapshot(site.dir), [1,6,8,6,2,2,2])
})

test('F48-A1 / F49-A1 · scoped delegation across all channels, approval, refusal, revocation, expiry and switching', async t => {
  const site = await fixture(t)
  const edit = sample(site.db)
  const { taskId, download, choice, shorten } = requests(edit)
  const owner = await connect(t, site, 'a', 'http')
  const reader = await connect(t, site, 'reader', 'mcp')
  const other = await connect(t, site, 'b', 'cli')
  const writers = await Promise.all(channels.map(channel => connect(t, site, 'writer', channel)))
  const writer = writers[0]!
  const issue = async (permission: string, body: object, pending = true) => {
    const grant = await owner('grant.issue', { ...body, helper: 'writer', expiresAt: until(), permission, pending })
    success(grant)
    return grant.grantId
  }
  const readGrant = await owner('grant.issue', { taskId, permission: 'read', helper: 'reader', expiresAt: until() })
  success(readGrant)
  const old = await owner('grant.issue', { ...edit, permission: 'revise', helper: 'writer', expiresAt: until() })
  success(old)
  const file = { ...download, grantId: await issue('download', download) }
  const mark = { ...choice, grantId: await issue('finalize', choice) }
  const trim = { ...shorten, grantId: await issue('shorten', shorten) }
  const operations = [['task.download', file], ['task.finalize', mark], ['task.shorten', trim]] as const
  const before = snapshot(site.dir)
  for (const [name, body] of operations) {
    const { grantId } = body
    for (const channel of writers) {
      assert.deepEqual(await channel(name, body), { version: 1, ok: true, status: 'pending', grantId })
      assert.deepEqual(await channel('grant.decide', { grantId, approve: true }), denied)
      assert.deepEqual(await channel(name, { ...body, versionId: randomUUID() }), denied)
      assert.deepEqual(await channel(name, { ...body, taskId: randomUUID() }), denied)
    }
    assert.deepEqual(await writer(name, { ...body, grantId: old.grantId }), denied)
    assert.deepEqual(await reader(name, { ...body, grantId: readGrant.grantId }), denied)
    assert.deepEqual(await reader(name, body), denied)
    assert.deepEqual(await other('grant.decide', { grantId, approve: true }), denied)
    assert.deepEqual(await writer('task.read', { taskId }), denied)
    assert.deepEqual(await writer('revision.status', { taskId, grantId, requestKey: choice.requestKey }), denied)
    success(await owner('grant.decide', { grantId, approve: true }))
  }
  assert.deepEqual(await writer('grant.issue', { ...choice, helper: 'writer', expiresAt: until(), permission: 'finalize' }), denied)
  const rejected = await issue('finalize', choice)
  success(await owner('grant.decide', { grantId: rejected, approve: false }))
  assert.deepEqual(await writer('task.finalize', { ...choice, grantId: rejected }), denied)
  assert.deepEqual(await writer('task.finalize', { ...mark, grantId: file.grantId }), denied)
  assert.deepEqual(await writer('task.download', { ...file, grantId: mark.grantId }), denied)
  assert.deepEqual(await writer('task.shorten', { ...trim, grantId: mark.grantId }), denied)
  assert.deepEqual(await writer('task.finalize', { ...mark, instruction: '第三版就定稿吧' }), denied)
  assert.deepEqual(await writer('task.finalize', { ...mark, requestKey: 'another' }), denied)
  assert.deepEqual(await writer('task.download', { ...file, fileId: randomUUID() }), denied)
  assert.deepEqual(snapshot(site.dir), before)
  const ready = await writers[1]!('task.download', file)
  const chosen = await writers[2]!('task.finalize', mark)
  const delivered = await writer('task.shorten', trim)
  assert.deepEqual(ready, { version: 1, ok: true, status: 'ready', filename: '拍摄邀请稿 1-V3-79fd74ec.txt', body: content })
  assert.ok(chosen.ok && chosen.status === 'completed' && chosen.versionId === mark.versionId && chosen.number === 3)
  assert.ok(delivered.ok && delivered.status === 'completed' && delivered.number === 6)
  const read = await reader('task.read', { taskId })
  success(read)
  assert.equal(read.personalFinal?.number, 3)
  assert.equal(JSON.stringify(read).includes('receiptId'), false)
  for (const [index, channel] of writers.entries()) {
    assert.deepEqual(await channel('task.download', file), ready)
    assert.deepEqual(await channel('task.finalize', mark), chosen)
    assert.deepEqual(await channel('task.shorten', trim), delivered)
    assert.deepEqual(await channel('task.read', { taskId }), denied)
    console.log(channels[index], 'writer pending→approved', chosen, delivered, digest(content))
  }
  for (const [name, body] of operations) {
    success(await owner('grant.revoke', { grantId: body.grantId }))
    for (const channel of writers) assert.deepEqual(await channel(name, body), denied)
  }
  const newer = { ...choice, expectedGeneration: 1, requestKey: randomUUID() }
  for (const cut of ['expiry', 'switch']) {
    const exact = { ...newer, requestKey: randomUUID() }
    const permit = { ...exact, grantId: await issue('finalize', exact, false) }
    const copy = { ...download, grantId: await issue('download', download, false) }
    success(await writer('task.download', copy))
    success(await writer('task.finalize', permit))
    newer.expectedGeneration++
    if (cut === 'expiry') site.db.prepare('UPDATE grants SET expires=? WHERE id IN (?,?)').run(Date.now() - 1, copy.grantId, permit.grantId)
    else for (const helper of ['reader','writer']) success(await owner('assistant.switch', { taskId, helper }))
    assert.deepEqual(await writer('task.download', copy), denied)
    assert.deepEqual(await writer('task.finalize', permit), denied)
  }
  assert.deepEqual(snapshot(site.dir), [1,6,12,6,2,4,4])
  console.log('writer cross-channel pending, self-denial, owner refusal, replay, revoke, expiry, epoch checked', before, snapshot(site.dir))
})

test('F48-A3 · abort a partial response, resubmit, then no cached path or receipt after logout', async t => {
  const site = await fixture(t)
  const { download, choice } = requests(sample(site.db, 'a', 0, content.repeat(4000)))
  const a = await connect(t, site, 'a', 'http')
  const session = randomBytes(32).toString('hex')
  success(await a('session.open', { sessionDigest: digest(session) }))
  const url = site.url + '/api/v1/task.download'
  const before = snapshot(site.dir)
  await new Promise<void>((resolve, reject) => {
    const out = request(url, { method: 'POST', headers: {
      Authorization: 'Bearer ' + session, 'Content-Type': 'application/json',
    } }, incoming => {
      incoming.once('data', (chunk: Buffer) => {
        assert.equal(incoming.headers['cache-control'], 'no-store')
        assert.ok(chunk.length > 0 && chunk.length < Buffer.byteLength(content.repeat(4000)))
        console.log('interrupted after', chunk.length, 'bytes')
        incoming.destroy()
        resolve()
      })
    })
    out.on('error', reject)
    out.end(JSON.stringify(download))
  })
  const file = await call('task.download', download, session, site.url)
  assert.ok(file.ok && file.status === 'ready' && file.body === content.repeat(4000))
  assert.deepEqual(snapshot(site.dir), before)
  success(await call('task.finalize', choice, session, site.url))
  success(await call('session.logout', {}, session, site.url))
  assert.deepEqual(await call('task.download', download, session, site.url), failure('unauthenticated'))
  assert.deepEqual(await call('task.finalize', choice, session, site.url), failure('unauthenticated'))
  assert.equal((await fetch(url)).status, 404)
  assert.deepEqual(snapshot(site.dir), [1,5,6,5,1,1,1])
})

test('F48 · conservative local reduction preserves complete units and rejects an exhausted draft', async t => {
  const site = await fixture(t)
  const a = await connect(t, site, 'a', 'http')
  const source = await a('task.submit', { requestKey: 'new', action: 'organize', text: '口播\n他说：“出发吧！”来一起拍！🎬' })
  success(source)
  const { taskId, versionId } = source
  const request = { taskId, versionId, requestKey: 'first', instruction: '缩短文稿' }
  const result = await a('task.shorten', request)
  assert.ok(result.ok && result.status === 'completed')
  const read = await a('task.read', { taskId })
  success(read)
  assert.equal(read.history[1]!.body, '1. 口播\n2. 他说：“出发吧！”')
  const exhausted = { ...request, requestKey: 'no-more', versionId: result.versionId }
  assert.deepEqual(await a('task.shorten', exhausted), failure('clarify'))
  assert.deepEqual(await a('task.shorten', { ...exhausted, instruction: '短' }), failure('clarify'))
  assert.deepEqual(await a('task.read', { taskId }), read)
})

test('F48 · owner B, duplicate names, safe paths and explicit rights for the replacement helper', async t => {
  const site = await fixture(t)
  const a = await connect(t, site, 'a', 'http')
  const b = await connect(t, site, 'b', 'mcp')
  const old = await connect(t, site, 'writer', 'http')
  const helper = await connect(t, site, 'reader', 'cli')
  const names = new Set<string>()
  for (const suffix of ['甲场景','乙场景']) {
    const result = await b('task.submit', { action: 'organize', requestKey: randomUUID(),
      text: '../同名:🎬\\?\u202e*\n' + suffix })
    success(result)
    const { taskId, versionId } = result
    const read = await b('task.read', { taskId })
    success(read)
    const download = { taskId, versionId, fileId: read.files[0]!.fileId }
    const file = await b('task.download', download)
    assert.ok(file.ok && file.status === 'ready')
    assert.ok(file.filename.endsWith('-V1-' + digest(read.history[0].body).slice(0, 8) + '.txt'))
    assert.doesNotMatch(file.filename, /[\\/?:*\u202e]|^\./u)
    names.add(file.filename)
    assert.deepEqual(await a('task.download', download), denied)
    success(await b('assistant.switch', { taskId, helper: 'reader' }))
    const choice = { taskId, versionId, instruction: '第一版定稿', requestKey: randomUUID(), expectedGeneration: 0 }
    const grant = await b('grant.issue', { ...choice, helper: 'reader', permission: 'finalize', expiresAt: until() })
    success(grant)
    const exact = { ...choice, grantId: grant.grantId }
    assert.deepEqual(await old('task.finalize', exact), denied)
    assert.deepEqual(await a('task.finalize', choice), denied)
    const selected = await helper('task.finalize', exact)
    assert.ok(selected.ok && selected.status === 'completed' && selected.number === 1)
    assert.deepEqual(await helper('task.download', { ...download, grantId: grant.grantId }), denied)
    assert.deepEqual(await helper('task.read', { taskId }), denied)
    assert.deepEqual(await b('task.download', download), file)
  }
  assert.equal(names.size, 2)
  console.log('B-owned files', names, 'replacement helper can only mark the delegated version')
})
