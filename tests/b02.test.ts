import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { request } from 'node:http'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { failure, type Success } from '../packages/contracts/index.ts'
import { channels, connect, credential, success } from './driver.ts'
import { seed } from './b02-fixture.ts'
import { openSite } from '../src/site.ts'
import { execute } from '../src/service.ts'
import { fixture } from './fixture.ts'

const title = '春季口播'
const instruction = '给「春季口播」补一句「到店请带邀请函」'
const text = '到店请带邀请函'
const denied = failure('forbidden')
const conflict = failure('conflict')
const newTask = (title: string, text = title) => ({ title, text, action: 'save', requestKey: randomUUID() })
const append = ({ taskId, versionId }: Success<'task.submit'>) => ({
  taskId, requestKey: randomUUID(), baseVersionId: versionId, expectedLatestVersionId: versionId, instruction, text,
})
function count(db: DatabaseSync, ...expected: number[]) {
  const actual = ['tasks', 'messages', 'versions', 'receipts', 'progress'].map(table =>
    db.prepare('SELECT COUNT(*) AS n FROM ' + table).get()?.n)
  assert.deepEqual(actual, expected)
  console.log('tasks/messages/versions/receipts/progress', actual.join('/'))
}

test('B02-01/02 · three summaries, exact homonyms, stable pages even after intervening updates', async context => {
  const site = await fixture(context)
  const a = await connect(context, site, 'a', 'http')
  const b = await connect(context, site, 'b', 'http')
  context.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const entries = []
  for (const source of [newTask(title, '周五到店'), newTask('招募'), newTask(title, '周一直播'), newTask('排班')]) {
    const saved = await a('task.submit', source)
    success(saved)
    entries.push(saved)
  }
  success(await b('task.submit', newTask(title, '隐私')))
  const page = await a('task.list')
  success(page)
  assert.equal(page.tasks.length, 3)
  assert.ok(page.next)
  assert.deepEqual(page.tasks.map(task => task.taskId), entries.slice(1).reverse().map(task => task.taskId))
  const choices = await a('task.choose', { title, instruction })
  success(choices)
  assert.equal(choices.status, 'choose')
  assert.equal(choices.instruction, instruction)
  assert.deepEqual(choices.tasks.map(task => task.taskId), [entries[2]!.taskId, entries[0]!.taskId])
  assert.match(choices.tasks[1]!.excerpt, /周五到店/)
  assert.equal(choices.tasks[1]!.number, 1)
  count(site.db, 5, 5, 5, 5, 5)
  success(await a('task.append', append(entries[0]!)))
  const fourth = await a('task.list', { cursor: page.next })
  success(fourth)
  assert.deepEqual(fourth.tasks.map(task => task.taskId), [entries[0]!.taskId])
  assert.equal(fourth.next, undefined)
  const fresh = await a('task.list')
  success(fresh)
  assert.equal(fresh.tasks[0]!.number, 2)
  assert.equal(fresh.tasks[0]!.taskId, entries[0]!.taskId)
  count(site.db, 5, 6, 6, 6, 6)
})

test('B02-03/06 · real append, immutable V1 and live draft, stale concurrent edits do not write', async context => {
  const site = await fixture(context)
  const a = await connect(context, site, 'a', 'http')
  const visit = await a('task.submit', newTask(title, ' 冬季草稿\r\n周五到店 '))
  const live = await a('task.submit', newTask(title, '周一直播'))
  success(visit)
  success(live)
  const saved = await a('task.read', { taskId: live.taskId })
  const before = await a('task.read', { taskId: visit.taskId })
  success(before)
  assert.equal(before.title, title)
  assert.equal(before.history[0].body, ' 冬季草稿\r\n周五到店 ')
  assert.equal(before.history[0].method, '原样保存')
  const edit = append(visit)
  const attempts = await Promise.all(Array.from({ length: 12 }, () => a('task.append', edit)))
  const result = attempts[0]!
  success(result)
  for (const attempt of attempts) assert.deepEqual(attempt, result)
  for (const change of [{ text: '其他' }, { baseVersionId: result.versionId }, { taskId: live.taskId }]) {
    assert.deepEqual(await a('task.append', { ...edit, ...change }), conflict)
  }
  assert.deepEqual(await a('task.read', { taskId: live.taskId }), saved)
  const read = await a('task.read', { taskId: visit.taskId })
  success(read)
  assert.deepEqual(read.history[0], before.history[0])
  assert.deepEqual(read.message, before.message)
  assert.equal(read.history.length, 2)
  const v2 = read.history[1]!
  assert.equal(v2.body, before.history[0].body + '\n' + text)
  assert.equal(v2.baseVersionId, visit.versionId)
  assert.equal(v2.sourceId, result.messageId)
  assert.equal(v2.receiptId, result.receiptId)
  assert.equal(v2.instruction, instruction)
  assert.equal(v2.author, 'a')
  count(site.db, 2, 3, 3, 3, 3)
  const race = await Promise.all(Array.from({ length: 12 }, () =>
    a('task.append', { ...edit, requestKey: randomUUID(), baseVersionId: v2.versionId, expectedLatestVersionId: v2.versionId })))
  assert.equal(race.filter(item => item.ok).length, 1)
  for (const item of race) if (!item.ok) assert.deepEqual(item, conflict)
  count(site.db, 2, 4, 4, 4, 4)
})

const expires = () => Date.now() + 300000
test('B02-04 · move only this message, even a V1 source, keep provenance and original authority', async context => {
  const site = await fixture(context)
  const a = await connect(context, site, 'a', 'http')
  const b = await connect(context, site, 'b', 'http')
  const reader = await connect(context, site, 'reader', 'mcp')
  const writer = await connect(context, site, 'writer', 'cli')
  const source = await a('task.submit', newTask('私密', '内部材料'))
  const target = await a('task.submit', newTask('对外口播'))
  const foreign = await b('task.submit', newTask('乙'))
  success(source)
  success(target)
  success(foreign)
  const original = { taskId: source.taskId }
  const destination = { taskId: target.taskId }
  const permission = await a('grant.issue', { ...destination, helper: 'reader', permission: 'read', expiresAt: expires() })
  success(permission)
  const visible = await reader('task.read', destination)
  success(visible)
  const input = { ...original, text: '内部备注', requestKey: randomUUID() }
  const note = await a('task.note', input)
  success(note)
  assert.deepEqual(await a('task.note', input), note)
  const before = await a('task.read', original)
  success(before)
  assert.equal(before.history.length, 1)
  const move = { ...original, targetTaskId: target.taskId, messageId: note.messageId, requestKey: randomUUID() }
  assert.deepEqual(await a('message.move', { ...move, targetTaskId: foreign.taskId }), denied)
  for (const call of [b, reader, writer]) assert.deepEqual(await call('message.move', move), denied)
  const grant = await a('grant.issue', { ...move, helper: 'writer', permission: 'move', expiresAt: expires() })
  success(grant)
  const exact = { ...move, grantId: grant.grantId }
  assert.deepEqual(await writer('message.move', { ...exact, messageId: source.messageId }), denied)
  count(site.db, 3, 4, 3, 4, 4)
  const moved = await writer('message.move', exact)
  success(moved)
  assert.equal(moved.messageId, note.messageId)
  assert.equal(moved.taskId, target.taskId)
  assert.deepEqual(await writer('message.move', exact), moved)
  success(await a('grant.revoke', { grantId: grant.grantId }))
  assert.deepEqual(await writer('message.move', exact), denied)
  assert.deepEqual(await reader('task.read', destination), visible)
  const after = await a('task.read', destination)
  success(after)
  assert.deepEqual(after.discussion[1], { ...before.discussion[1], ...destination, title: after.title })
  assert.deepEqual(await a('message.move', { ...move, requestKey: randomUUID() }), conflict)
  success(await a('message.move', { ...move, messageId: source.messageId, requestKey: randomUUID() }))
  assert.deepEqual(await reader('task.read', destination), visible)
  const movedSource = await a('task.read', original)
  assert.deepEqual(movedSource, { ...before, discussion: [] })
  assert.deepEqual(await reader('task.read', original), denied)
  assert.deepEqual(await reader('chat.list'), denied)
  success(await a('grant.revoke', { grantId: permission.grantId }))
  assert.deepEqual(await reader('task.read', destination), denied)
  count(site.db, 3, 4, 3, 6, 8)
})

test('B02-05 · actual HTTP / CLI / MCP choose, append, replay, conflict, denied, revoked and late', async context => {
  const site = await fixture(context)
  const owners = await Promise.all(channels.map(channel => connect(context, site, 'a', channel)))
  const writers = await Promise.all(channels.map(channel => connect(context, site, 'writer', channel)))
  const a = owners[0]!
  const visit = await a('task.submit', newTask(title, '周五到店'))
  const live = await a('task.submit', newTask(title, '周一直播'))
  success(visit)
  success(live)
  const choose = { title, instruction }
  const choices = await a('task.choose', choose)
  success(choices)
  const edit = append(visit)
  const delegated = { ...edit, permission: 'append', helper: 'writer', expiresAt: expires() }
  const grant = await a('grant.issue', delegated)
  success(grant)
  const exact = { ...edit, grantId: grant.grantId }
  const reserved = await a('grant.issue', { permission: 'submit', text, requestKey: edit.requestKey,
    helper: 'writer', expiresAt: expires() })
  success(reserved)
  const reader = await connect(context, site, 'reader', 'http')
  const read = await a('grant.issue', { permission: 'read', helper: 'reader', taskId: visit.taskId, expiresAt: expires() })
  success(read)
  for (const actor of ['reader', 'none', 'b'] as const) {
    const other = await connect(context, site, actor, 'http')
    assert.deepEqual(await other('task.append', edit), denied)
    assert.deepEqual(await other('task.append', exact), denied)
  }
  for (const call of owners) assert.deepEqual(await call('task.choose', choose), choices)
  for (const call of writers) {
    assert.deepEqual(await call('grant.issue', delegated), denied)
    assert.deepEqual(await call('task.choose', choose), denied)
    const changes: Record<string, string>[] = [{ grantId: reserved.grantId }, { taskId: live.taskId }, { text: '换正文' },
      { instruction: '换要求' }, { baseVersionId: live.versionId }, { expectedLatestVersionId: live.versionId },
      { requestKey: 'changed' }]
    for (const change of changes) {
      assert.deepEqual(await call('task.append', { ...exact, ...change }), denied)
    }
    assert.deepEqual(await call('task.note', { taskId: edit.taskId, grantId: grant.grantId, text, requestKey: edit.requestKey }), denied)
  }
  count(site.db, 2, 2, 2, 2, 2)
  const written = await writers[2]!('task.append', exact)
  success(written)
  for (const call of writers) assert.deepEqual(await call('task.append', exact), written)
  const viewed = await reader('task.read', { taskId: edit.taskId })
  success(viewed)
  assert.equal(viewed.history[1]!.author, 'writer')
  assert.ok(!JSON.stringify(viewed).includes('receiptId'))
  for (const call of owners) assert.deepEqual(await call('task.append', edit), conflict)
  const late = append(live)
  const approved = await a('grant.issue', { ...delegated, ...late })
  success(approved)
  for (const { grantId } of [grant, approved, read]) success(await a('grant.revoke', { grantId }))
  for (const call of writers) {
    assert.deepEqual(await call('task.append', exact), denied)
    assert.deepEqual(await call('task.append', { ...late, grantId: approved.grantId }), denied)
    assert.deepEqual(await call('task.read', { taskId: edit.taskId }), denied)
  }
  assert.deepEqual(await reader('task.read', { taskId: edit.taskId }), denied)
  count(site.db, 2, 3, 3, 3, 3)
  for (const call of owners) {
    const next = append(live)
    const result = await call('task.append', next)
    success(result)
    live.versionId = result.versionId
    for (const replay of owners) assert.deepEqual(await replay('task.append', next), result)
  }
  count(site.db, 2, 6, 6, 6, 6)
  console.log('HTTP / CLI / MCP identical candidates +0, delegated +1, three owner writes +3, replays/rejections +0')
})

test('B02-06 · aborted receipt and process crash roll back, lost response recovers across entries', async context => {
  const site = await fixture(context)
  const a = await connect(context, site, 'a', 'http')
  const first = await a('task.submit', newTask('甲的稿件'))
  success(first)
  const edit = append(first)
  const target = { taskId: first.taskId }
  const before = await a('task.read', target)
  site.db.exec("CREATE TEMP TRIGGER fail BEFORE INSERT ON receipts BEGIN SELECT RAISE(ABORT,'fault'); END")
  assert.deepEqual(await a('task.append', edit), failure('unavailable'))
  site.db.exec('DROP TRIGGER fail')
  assert.deepEqual(await a('task.read', target), before)
  count(site.db, 1, 1, 1, 1, 1)
  const worker = spawn(process.execPath, ['--input-type=module', '-e', `
    import { openSite } from './src/site.ts'
    import { execute } from './src/service.ts'
    const { db } = openSite(process.env.DIR)
    db.function('crash', () => process.kill(process.pid, 'SIGKILL'))
    db.exec('CREATE TEMP TRIGGER crash BEFORE INSERT ON receipts BEGIN SELECT crash(); END')
    execute(db, process.env.TOKEN, 'task.append', JSON.parse(process.env.INPUT))
  `], { env: { DIR: site.dir, TOKEN: credential(site, 'a'), INPUT: JSON.stringify(edit) } })
  const [, signal] = await once(worker, 'exit')
  assert.equal(signal, 'SIGKILL')
  assert.deepEqual(await a('task.read', target), before)
  count(site.db, 1, 1, 1, 1, 1)
  await new Promise<void>((done, reject) => {
    const req = request(site.url + '/api/v1/task.append', { method: 'POST', headers: {
      'Content-Type': 'application/json', Authorization: 'Bearer ' + credential(site, 'a'),
    } }, res => {
      res.destroy()
      done()
    })
    req.on('error', reject)
    req.end(JSON.stringify(edit))
  })
  const record = site.db.prepare("SELECT * FROM receipts WHERE operation='append'").get()!
  count(site.db, 1, 2, 2, 2, 2)
  for (const channel of channels) {
    const call = await connect(context, site, 'a', channel)
    const recovered = await call('task.append', edit)
    success(recovered)
    assert.equal(recovered.versionId, record.version)
    assert.equal(recovered.receiptId, record.id)
    assert.equal(recovered.messageId, record.message)
  }
  count(site.db, 1, 2, 2, 2, 2)
  assert.equal(site.db.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok')
  console.log('SQLite ABORT and SIGKILL before receipt +0; loss after commit +1; 3 replays +0; integrity ok')
})

test('B02-03/07 · repeatable fixture V1–V5, two identical lines in V3, many pages without gaps', context => {
  const root = mkdtempSync(join(tmpdir(), 'bc-v5-'))
  context.after(() => rmSync(root, { recursive: true }))
  for (const round of ['first', 'repeat']) {
    const dir = join(root, round)
    const info = seed(dir, false, 64)
    assert.throws(() => seed(dir), /EEXIST/)
    const { db } = openSite(dir)
    try {
      const token = credential({ dir, url: '' }, 'a')
      const taskId = info.manifest[0]!.visit
      const draft = execute(db, token, 'task.read', { taskId })
      success(draft)
      assert.equal(draft.history[2]!.body, '春季口播\n周五到店\n到店请带邀请函\n到店请带邀请函')
      assert.equal(draft.history.at(-1)!.number, 5)
      const ids: string[] = []
      let cursor: Success<'task.list'>['next']
      do {
        const page = execute(db, token, 'task.list', { cursor, limit: 7 })
        success(page)
        assert.ok(page.tasks.every(task => !('body' in task)))
        ids.push(...page.tasks.map(task => task.taskId))
        cursor = page.next
      } while (cursor)
      assert.equal(new Set(ids).size, 68)
      assert.equal(ids.length, 68)
      assert.equal(ids[0], taskId)
      count(db, 136, 144, 144, 144, 144)
      console.log(round, '68 tasks over 10 pages, V3 repeats twice, V5 head, two owners')
    } finally { db.close() }
  }
})

test('B02-05 · exact note permission and expiry, moved-in material never enters another reader scope', async context => {
  const site = await fixture(context)
  const a = await connect(context, site, 'a', 'http')
  const reader = await connect(context, site, 'reader', 'http')
  const writer = await connect(context, site, 'writer', 'mcp')
  const other = await connect(context, site, 'b', 'http')
  const first = await a('task.submit', newTask('甲'))
  const second = await other('task.submit', newTask('乙'))
  success(first)
  success(second)
  context.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const expiresAt = expires()
  const note = { taskId: first.taskId, text: '请备查', requestKey: randomUUID() }
  const permission = { ...note, helper: 'writer', permission: 'note', expiresAt }
  assert.deepEqual(await other('grant.issue', permission), denied)
  const grant = await a('grant.issue', permission)
  success(grant)
  const exact = { ...note, grantId: grant.grantId }
  assert.deepEqual(await reader('task.note', exact), denied)
  assert.deepEqual(await writer('task.note', { ...exact, text: '改过的文字' }), denied)
  assert.deepEqual(await writer('task.note', { ...exact, taskId: second.taskId }), denied)
  const saved = await writer('task.note', exact)
  success(saved)
  assert.deepEqual(await writer('task.note', exact), saved)
  const edit = append(first)
  const approved = await a('grant.issue', { ...edit, helper: 'writer', permission: 'append', expiresAt })
  success(approved)
  context.mock.timers.tick(expiresAt - Date.now())
  assert.deepEqual(await writer('task.note', exact), denied)
  assert.deepEqual(await writer('task.append', { ...edit, grantId: approved.grantId }), denied)
  assert.deepEqual(await a('task.append', { ...edit, baseVersionId: second.versionId }), denied)
  count(site.db, 2, 3, 2, 3, 3)
})

test('B02-06 · two HTTP server processes share one SQLite site, simultaneous same and different keys', async context => {
  const site = await fixture(context)
  const child = spawn(process.execPath, ['src/server.ts'], { env: { BC_DATA: site.dir, PORT: '0' } })
  try {
    const [data] = await Promise.race([once(child.stdout, 'data'),
      once(child, 'exit').then(() => { throw Error('Second server exited during startup') })])
    const url = String(data).trim()
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
    const a = await connect(context, site, 'a', 'http')
    const peer = await connect(context, { ...site, url }, 'a', 'http')
    const first = await a('task.submit', newTask('双进程'))
    success(first)
    const edit = append(first)
    const both = Array.from({ length: 20 }, (_, i) => i % 2 ? a : peer)
    const same = await Promise.all(both.map(call => call('task.append', edit)))
    const v2 = same[0]!
    success(v2)
    for (const item of same) assert.deepEqual(item, v2)
    count(site.db, 1, 2, 2, 2, 2)
    const different = await Promise.all(both.map(call => call('task.append', {
      ...edit, requestKey: randomUUID(), baseVersionId: v2.versionId, expectedLatestVersionId: v2.versionId,
    })))
    assert.equal(different.filter(result => result.ok).length, 1)
    for (const item of different) if (!item.ok) assert.deepEqual(item, conflict)
    count(site.db, 1, 3, 3, 3, 3)
    console.log('2 Node processes, 1 SQLite site, 20 same key → 1 receipt, 20 different → 1 receipt + 19 conflicts')
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, 'exit')
      child.kill('SIGTERM')
      assert.equal((await stopped)[0], 0)
    }
  }
})
