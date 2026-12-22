import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { call as sessionCall } from '../src/client.ts'
import { digest, initSite, openSite } from '../src/site.ts'
import { launch } from './gateway.ts'
import { confirm, preview } from './confirm.ts'
import { casual, expected, phrase, replacement, sample, simulated } from './b03-fixture.ts'
import { channels, connect, success } from './driver.ts'
import { literal } from './b03-agent.ts'
import { protocolSite } from './protocol-site.ts'
import { fixture } from './fixture.ts'

const cancelled = { version: 1, ok: true, status: 'cancelled' }
type Site = Awaited<ReturnType<typeof fixture>>
async function session(t: TestContext, site: Site) {
  const owner = await connect(t, site, 'a', 'http')
  const token = randomBytes(32).toString('hex')
  success(await owner('session.open', { sessionDigest: digest(token) }))
  return token
}
function ledger(site: Pick<Site, 'db' | 'url'>) {
  const counts = ['versions','files','messages','receipts','reviews','revisions'].map(
    table => site.db.prepare('SELECT count(*) AS n FROM ' + table).get()!.n)
  console.log(site.url, 'versions/files/messages/receipts/reviews/revisions', counts.join('/'))
  return counts
}
const unchanged = [5,5,4,0,0,0]
const saved = [6,6,6,1,0,1]

test('A cancelled key stays closed after expiry and another preview', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const site = await fixture(t)
  const req = preview(literal(sample(site.db)), 'replace')
  const owner = await connect(t, site, 'a', 'http')
  const decision = confirm(req, await owner('task.revise', req), replacement)
  assert.deepEqual(await owner('task.revise', { ...decision, phase:'cancel' }), cancelled)
  t.mock.timers.tick(301000)
  success(await owner('task.revise', { ...req, requestKey:randomUUID() }))
  const late = await owner('task.revise', req)
  if (late.ok && late.status === 'preview') {
    const result = await owner('task.revise', confirm(req, late, replacement))
    console.log('after cancellation', late.status, result.ok && result.status === 'completed' && result.resultRevision)
  }
  assert.deepEqual(ledger(site), unchanged)
  assert.deepEqual(late, failure('clarify'))
  assert.deepEqual(await owner('task.revise', decision), failure('clarify'))
})

test('Expired cancellation reserves the key even without other previews', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const site = await fixture(t)
  const req = preview(literal(sample(site.db)), 'replace')
  const owner = await connect(t, site, 'a', 'http')
  success(await owner('task.revise', req))
  t.mock.timers.tick(301000)
  assert.deepEqual(await owner('task.revise', { ...req, phase:'cancel' }), cancelled)
  assert.deepEqual(await owner('task.revise', req), failure('clarify'))
  assert.deepEqual(await owner('task.note', { taskId:req.taskId, requestKey:req.requestKey, text:'新资料' }), failure('conflict'))
  assert.deepEqual(ledger(site), unchanged)
})

for (const cut of ['logout', 'assistant change']) test('No takeover after expiry and unrelated traffic · ' + cut, async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  let calls = 0
  const site = await protocolSite(t, () => { calls++; return { replacement: simulated } })
  const req = preview({ ...sample(site.db), instruction:casual }, 'rewrite')
  const first = await session(t,site)
  const owner = await connect(t, site, 'a', 'http')
  const next = confirm(req,await sessionCall('task.revise',req,first,site.url),simulated,'model')
  if (cut === 'logout') success(await sessionCall('session.logout',{},first,site.url))
  else for (const helper of ['reader','writer']) success(await owner('assistant.switch',{taskId:req.taskId,helper}))
  const token = cut === 'logout' ? await session(t,site) : first
  const attempt = () => sessionCall('task.revise',req,token,site.url)
  const changed = { ...req, instruction:'口语一点儿' }
  const changedResult = await sessionCall('task.revise',changed,token,site.url)
  console.log(cut, 'changed input', changedResult.ok ? changedResult.status : changedResult.error)
  assert.deepEqual(changedResult,failure('forbidden'))
  assert.deepEqual(await attempt(),failure('forbidden'))
  t.mock.timers.tick(301000)
  assert.deepEqual(await attempt(),failure('forbidden'))
  const peer = await connect(t,site,'b','http')
  success(await peer('task.revise',preview(literal(sample(site.db,'b')),'replace')))
  const result = await attempt()
  console.log(cut, 'after unrelated preview',result.ok ? result.status : result.error,'calls',calls)
  assert.deepEqual(result,failure('forbidden'))
  assert.deepEqual(await sessionCall('task.revise',next,token,site.url),failure('forbidden'))
  assert.equal(calls,1)
  assert.deepEqual(ledger(site),[10,10,8,0,0,0])
})

for (const order of ['before','after']) test('Owner cancellation is scoped to the originating session ' + order + ' browser preview', async t => {
  const site = await fixture(t)
  const req = preview(literal(sample(site.db)), 'replace')
  const token = await session(t,site)
  const browser = (body: object) => sessionCall('task.revise',body,token,site.url)
  const cli = await connect(t,site,'a','cli')
  const mcp = await connect(t,site,'a','mcp')
  const peer = await connect(t,site,'b','http')
  const decision = order === 'after' ? confirm(req, await browser(req),replacement) : undefined
  const cancel = { ...decision ?? req, phase:'cancel' }
  assert.deepEqual(await peer('task.revise',cancel),failure('forbidden'))
  if (decision) assert.deepEqual(await mcp('task.revise',decision),failure('forbidden'))
  if (decision) assert.deepEqual(await cli('task.revise',cancel),failure('forbidden'))
  assert.deepEqual(await browser(cancel),cancelled)
  assert.deepEqual(await browser(req),failure('clarify'))
  assert.deepEqual(await browser(cancel),cancelled)
  if (decision) assert.deepEqual(await browser(decision),failure('clarify'))
  assert.deepEqual(await mcp('task.revise',cancel),failure('forbidden'))
  assert.deepEqual(ledger(site),unchanged)
})

test('Closing an obsolete preview discards the rewrite, leaving only the peer’s version', async t => {
  const site = await protocolSite(t, { replacement: simulated })
  const req = preview({ ...sample(site.db),instruction:casual },'rewrite')
  const owner = await connect(t,site,'a','http')
  const decision = confirm(req,await owner('task.revise',req),simulated,'model')
  const other = { ...req,mode:'replace' as const,literal:true,instruction:'新内容',requestKey:randomUUID() }
  success(await owner('task.revise',confirm(other,await owner('task.revise',other),'新内容')))
  assert.deepEqual(await owner('task.revise',{...decision,phase:'cancel'}),failure('stale'))
  assert.deepEqual(await owner('task.revise',decision),failure('stale'))
  assert.equal(site.db.prepare('SELECT replacement FROM revision_jobs').get()!.replacement,null)
  assert.deepEqual(ledger(site),saved)
})

test('A mismatched mode cannot reserve a key by cancelling before the preview', async t => {
  const site = await fixture(t)
  const req = preview(literal(sample(site.db)),'replace')
  const owner = await connect(t,site,'a','http')
  assert.deepEqual(await owner('task.revise',{...req,mode:'rewrite',phase:'cancel'}),failure('clarify'))
  confirm(req,await owner('task.revise',req),replacement)
  assert.deepEqual(ledger(site),unchanged)
})

for (const mode of ['replace','rewrite'] as const) test('Status separates ready, expired and cancelled · ' + mode, async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const site = await protocolSite(t, { replacement: simulated })
  const edit = sample(site.db)
  const req = preview(mode === 'replace' ? literal(edit) : {...edit,instruction:casual},mode)
  const query = { taskId:req.taskId, requestKey:req.requestKey }
  const owner = await connect(t,site,'a','http')
  const other = await connect(t,site,'b','http')
  const shown = await owner('task.revise',req)
  assert.ok(shown.ok && shown.status === 'preview')
  assert.deepEqual(await other('revision.status',query),failure('forbidden'))
  const check = async (status:string) => {
    for (const channel of channels) {
      const client = await connect(t,site,'a',channel)
      const reply = await client('revision.status',query)
      assert.deepEqual(reply,{version:1,ok:true,status})
    }
  }
  await check('ready')
  t.mock.timers.tick(301000)
  await check('expired')
  const first = { ...req,phase:'confirm',previewId:shown.previewId }
  assert.deepEqual(await owner('task.revise',first),failure('clarify'))
  const renewed = await owner('task.revise',req)
  assert.ok(renewed.ok && renewed.status === 'preview' && renewed.previewId !== shown.previewId)
  assert.equal(renewed.replacement,shown.replacement)
  assert.deepEqual(await owner('task.revise',first),failure('clarify'))
  assert.deepEqual(await owner('task.revise',{...req,phase:'cancel'}),cancelled)
  await check('cancelled')
  assert.deepEqual(ledger(site),unchanged)
})

test('Another connection never sees cached text before a matching preview', async t => {
  const site = await protocolSite(t, { replacement: simulated })
  const req = preview({ ...sample(site.db),instruction:casual },'rewrite')
  const owner = await connect(t,site,'a','http')
  const reader = new DatabaseSync(join(site.dir,'site.sqlite'),{readOnly:true})
  t.after(() => reader.close())
  const exposed: unknown[] = []
  site.db.function('observe', () => {
    exposed.push(reader.prepare('SELECT replacement IS NOT NULL AS visible FROM revision_jobs').get()!.visible)
    return 1
  })
  site.db.exec(`CREATE TEMP TRIGGER inspect BEFORE UPDATE OF value_digest ON revision_previews
    BEGIN SELECT observe(); END`)
  confirm(req,await owner('task.revise',req),simulated,'model')
  assert.deepEqual(exposed,[0])
  assert.deepEqual(ledger(site),unchanged)
})

test('A late result crossing expiry can only renew the preview for the original call', async t => {
  t.mock.timers.enable({apis:['Date','setInterval'], now:Date.now()})
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
  const site = await protocolSite(t, async () => {
    entered.resolve()
    await release.promise
    return { replacement: simulated }
  })
  const req = preview({ ...sample(site.db),instruction:casual },'rewrite')
  const owner = await connect(t,site,'a','http')
  const peer = await connect(t,site,'a','mcp')
  const pending = owner('task.revise',req)
  const query = { taskId:req.taskId, requestKey:req.requestKey }
  let original
  try {
    await Promise.race([entered.promise, pending.then(() => assert.fail('expected paused generation'))])
    original = site.db.prepare('SELECT id FROM revision_previews').get()!.id
    const active = await peer('revision.status',query)
    assert.ok(active.ok && active.status === 'processing')
    // Keep the independent execution lease alive while the preview expires.
    for (let i=0; i<301; i++) t.mock.timers.tick(1000)
    assert.ok(Number(site.db.prepare("SELECT count(*) n FROM device_events WHERE event='renew'").get()!.n)>100)
    assert.deepEqual(await peer('task.revise',req), { ...active, status:'unknown' })
    assert.deepEqual(ledger(site),unchanged)
  } finally { release.resolve() }
  const shown = await pending
  const decision = confirm(req,shown,simulated,'model')
  assert.notEqual(decision.previewId,original)
  assert.deepEqual(await owner('task.revise',{...decision,previewId:original}),failure('clarify'))
  assert.deepEqual(await peer('task.revise',req),shown)
  assert.deepEqual(ledger(site),unchanged)
  const receipt = await owner('task.revise',decision)
  assert.ok(receipt.ok && receipt.status === 'completed' && receipt.resultRevision === 6)
  const read = await owner('task.read',{ taskId:req.taskId })
  success(read)
  assert.equal(read.history[5]!.body,expected(simulated))
  assert.equal(site.calls.length,1)
  assert.deepEqual(ledger(site),saved)
})

test('A completed decision wins over cancellation with the original receipt and rejects malformed confirms', async t => {
  const site = await fixture(t)
  const req = preview(literal(sample(site.db)),'replace')
  const token = await session(t,site)
  const decision = confirm(req,await sessionCall('task.revise',req,token,site.url),replacement)
  const receipt = await sessionCall('task.revise',decision,token,site.url)
  assert.ok(receipt.ok && receipt.status === 'completed' && receipt.resultRevision === 6)
  const query = {taskId:req.taskId,requestKey:req.requestKey}
  const replay = {...receipt,replayed:true}
  for (const channel of channels) {
    const owner = await connect(t,site,'a',channel)
    assert.deepEqual(await owner('task.revise',{...decision,phase:'cancel'}),replay)
    assert.deepEqual(await owner('task.revise',decision),replay)
    assert.deepEqual(await owner('task.revise',req),replay)
    assert.deepEqual(await owner('revision.status',query),replay)
  }
  const owner = await connect(t,site,'a','http')
  const malformed = await Promise.all([{...req,phase:'confirm'},{...decision,phase:'preview'},
    {...decision,previewId:randomUUID()}].map(body => owner('task.revise',body)))
  assert.deepEqual(ledger(site),saved)
  assert.deepEqual(malformed.map(r => r.ok ? r.status : r.error),['clarify','clarify','clarify'])
})

for (const cut of ['grant','session','preview'] as const) test('Confirmation expiry at the receipt boundary · ' + cut, async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const site = await fixture(t)
  const edit = literal(sample(site.db))
  const owner = await connect(t,site,'a','http')
  const writer = await connect(t,site,'writer','mcp')
  const token = await session(t,site)
  const grant = await owner('grant.issue',{...edit,helper:'writer',permission:'revise',expiresAt:Date.now()+1000})
  success(grant)
  const request = preview(cut==='grant' ? {...edit,grantId:grant.grantId} : edit,'replace')
  const submit = (body:object) => cut==='grant' ? writer('task.revise',body) :
    cut==='session' ? sessionCall('task.revise',body,token,site.url) : owner('task.revise',body)
  const confirmed = confirm(request,await submit(request),cut==='grant' ? undefined : replacement)
  let reached = 0
  site.db.function('advance_time', () => {
    reached++
    t.mock.timers.tick(cut==='grant' ? 1000 : cut==='session' ? 86400000 : 300000)
    return 0
  })
  site.db.exec(`CREATE TEMP TRIGGER expiry BEFORE INSERT ON receipts WHEN NEW.operation='revise'
    BEGIN SELECT advance_time(); END`)
  const result = await submit(confirmed)
  assert.equal(reached,1)
  const after = ledger(site)
  console.log(site.url,cut,'at receipt',result.ok ? result.status : result.error)
  assert.deepEqual(result,failure(cut==='grant' ? 'forbidden' : cut==='session' ? 'unauthenticated' : 'clarify'))
  assert.deepEqual(after,unchanged)
  assert.equal(site.db.prepare('SELECT id FROM revision_previews WHERE request_key=?').get(edit.requestKey)?.id,confirmed.previewId)
})

test('Only a valid current preview can request approval', async t => {
  const site = await fixture(t)
  const edit = literal(sample(site.db))
  const owner = await connect(t,site,'a','http')
  const writer = await connect(t,site,'writer','mcp')
  const invite = {...edit,helper:'writer',permission:'request',expiresAt:Date.now()+120000}
  const grant = await owner('grant.issue',invite)
  success(grant)
  const req = preview({...edit,grantId:grant.grantId},'replace')
  const malformed = await writer('task.revise',{...req,previewId:randomUUID()})
  const mismatch = await writer('task.revise',{...req,mode:'rewrite'})
  const other = preview({...edit,requestKey:randomUUID()},'replace')
  success(await owner('task.revise',confirm(other,await owner('task.revise',other),replacement)))
  const stale = await writer('task.revise',req)
  const approved = await owner('grant.decide',{grantId:grant.grantId,approve:true})
  assert.deepEqual([malformed,mismatch,stale,approved].map(r => r.ok ? 'accepted' : r.error),
    ['clarify','clarify','stale','forbidden'])
  assert.deepEqual(ledger(site),saved)
})

test('An invitation does not grant write access or let a question bypass approval', async t => {
  const site = await protocolSite(t, { clarify: true })
  const owner = await connect(t,site,'a','http')
  const writer = await connect(t,site,'writer','http')
  const edit = { ...sample(site.db), instruction:'这句有多少个字？' }
  const issue = await owner('grant.issue',{...edit,helper:'writer',permission:'request',expiresAt:Date.now()+120000})
  success(issue)
  const target = { ...edit, grantId: issue.grantId }
  assert.deepEqual(await writer('task.revise',{...target,phase:'ask'}),failure('forbidden'))
  const req = preview(target,'rewrite')
  const pending = await writer('task.revise',req)
  assert.ok(pending.ok && pending.status==='pending')
  assert.deepEqual(site.calls,[])
  success(await owner('grant.decide',{ grantId:issue.grantId,approve:true }))
  assert.deepEqual(await writer('task.revise',req),failure('clarify'))
  assert.deepEqual(site.calls,[{operation:'rewrite',excerpt:edit.excerpt,instruction:edit.instruction}])
  assert.deepEqual(ledger(site),unchanged)
})

test('Only the owner can distinguish an undelivered request from a lost response', async t => {
  const site = await fixture(t)
  const {taskId,requestKey} = sample(site.db)
  const owner = await connect(t,site,'a','http')
  const peer = await connect(t,site,'b','http')
  assert.deepEqual(await peer('revision.status',{taskId,requestKey}),failure('forbidden'))
  assert.deepEqual(await owner('revision.status',{taskId,requestKey}),{version:1,ok:true,status:'missing'})
  assert.deepEqual(ledger(site),unchanged)
})

test('Cancellation survives a cold restart, expiry and a late cross-channel decision', async t => {
  const root = mkdtempSync(join(tmpdir(),'bc-cancel-'))
  t.after(() => rmSync(root,{ recursive:true }))
  const dir = join(root,'site')
  initSite(dir)
  const seed = openSite(dir)
  const req = preview(literal(sample(seed.db)),'replace')
  seed.db.close()
  const initial = await launch(t,dir,'normal')
  const owner = await connect(t,initial,'a','http')
  const decision = confirm(req,await owner('task.revise',req),replacement)
  assert.deepEqual(await owner('task.revise',{...decision,phase:'cancel'}),cancelled)
  await initial.close()
  const copy = openSite(dir)
  assert.equal(copy.db.prepare('UPDATE revision_previews SET expires=0 WHERE request_key=?').run(req.requestKey).changes,1)
  copy.db.close()
  const cold = await launch(t,dir,'normal')
  assert.notEqual(initial.child.pid,cold.child.pid)
  console.log('restart and simulated expiry',initial.child.pid,initial.url,'→',cold.child.pid,cold.url)
  const cli = await connect(t,cold,'a','cli')
  const mcp = await connect(t,cold,'a','mcp')
  success(await cli('task.revise',{...req,requestKey:randomUUID()}))
  assert.deepEqual(await mcp('task.revise',decision),failure('clarify'))
  assert.deepEqual(await cli('task.revise',req),failure('clarify'))
  assert.deepEqual(await mcp('revision.status',{taskId:req.taskId,requestKey:req.requestKey}),cancelled)
  const read = await cli('task.read',{taskId:req.taskId})
  success(read)
  assert.equal(read.history.length,5)
  await cold.close()
  const db = new DatabaseSync(join(dir,'site.sqlite'),{readOnly:true})
  try {
    assert.deepEqual(ledger({db,url:cold.url}),unchanged)
    assert.equal(db.prepare('PRAGMA journal_mode').get()!.journal_mode,'wal')
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check,'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
  } finally { db.close() }
})

test('An old cached rewrite without a session binding cannot be adopted by a new session', async t => {
  const site = await protocolSite(t, { replacement: simulated })
  const req = preview({...sample(site.db),instruction:casual},'rewrite')
  const first = await session(t,site)
  confirm(req,await sessionCall('task.revise',req,first,site.url),simulated,'model')
  success(await sessionCall('session.logout',{},first,site.url))
  // Recreate a schema-8 site whose previous expiry sweep removed the plan.
  assert.equal(site.db.prepare('DELETE FROM revision_previews WHERE request_key=?').run(req.requestKey).changes,1)
  const token = await session(t,site)
  const reply = await sessionCall('task.revise',req,token,site.url)
  assert.deepEqual(reply,failure('forbidden'))
  const job = () => site.db.prepare('SELECT state,replacement FROM revision_jobs WHERE request_key=?').get(req.requestKey)
  const before = job()
  assert.deepEqual(await sessionCall('task.revise',{...req,phase:'cancel'},token,site.url),failure('forbidden'))
  assert.deepEqual(job(),before)
  assert.equal(site.db.prepare('SELECT id FROM revision_previews WHERE request_key=?').get(req.requestKey),undefined)
  assert.deepEqual(ledger(site),unchanged)
})

test('Earlier schema-8 receipts remain replayable with their original confirmation', async t => {
  const site = await fixture(t)
  const req = preview(literal(sample(site.db)),'replace')
  const owner = await connect(t,site,'a','http')
  const decision = confirm(req,await owner('task.revise',req),replacement)
  const receipt = await owner('task.revise',decision)
  assert.ok(receipt.ok && receipt.status === 'completed')
  // Reproduce the old UUIDv4 receipt and its original request digest in this synthetic fixture.
  const priorId = randomUUID()
  const { literal: flag, ...original } = decision
  const legacy = { ...original, instruction: '改为『' + replacement + '』' }
  const fingerprint = digest(JSON.stringify([legacy.taskId, legacy.baseVersionId, legacy.expectedLatestVersionId,
    legacy.fileId, legacy.filename, legacy.start, legacy.end, legacy.excerpt, legacy.instruction]))
  assert.equal(site.db.prepare('UPDATE receipts SET id=?,request_digest=? WHERE id=?')
    .run(priorId,fingerprint,receipt.receiptId).changes,1)
  assert.equal(site.db.prepare('UPDATE messages SET text=? WHERE id=?').run(legacy.instruction,receipt.messageId).changes,1)
  site.db.prepare("INSERT INTO agent_history VALUES ('receipt',?)").run(priorId)
  const replay = {...receipt,receiptId:priorId,replayed:true}
  assert.deepEqual(await owner('task.revise',legacy),replay)
  assert.deepEqual(await owner('task.revise',decision),failure('conflict'))
  assert.deepEqual(await owner('task.revise',{...legacy,instruction:'改为新句'}),failure('conflict'))
  assert.deepEqual(ledger(site),saved)
})

test('A displaced preview stays stale after B is cancelled and the site reopens', async t => {
  const root = mkdtempSync(join(tmpdir(),'bc-supersede-'))
  t.after(()=>rmSync(root,{recursive:true}))
  const dir = join(root,'site')
  initSite(dir)
  const seed = openSite(dir)
  const a = preview(literal(sample(seed.db)),'replace')
  seed.db.close()
  const first = await launch(t,dir,'normal')
  const owner = await connect(t,first,'a','http')
  const decision = confirm(a,await owner('task.revise',a),replacement)
  const b = { ...a, instruction:'新要求', requestKey:randomUUID() }
  const readOnly = { ...b, phase:'ask', mode:undefined, literal:undefined, instruction:'这句话有多少字？' }
  assert.deepEqual(await owner('task.revise',readOnly),failure('disconnected'))
  assert.deepEqual(await owner('task.revise',{ ...b,literal:undefined }),failure('clarify'))
  assert.deepEqual(await owner('task.revise',{ ...b,requestKey:a.requestKey,start:a.start+1 }),failure('conflict'))
  assert.deepEqual(await owner('task.revise',{ ...b,mode:'rewrite' }),failure('clarify'))
  confirm(a,await owner('task.revise',a),replacement)
  const next = confirm(b,await owner('task.revise',b),'新要求')
  assert.deepEqual(await owner('task.revise',decision),failure('stale'))
  assert.deepEqual(await owner('task.revise',{...next,phase:'cancel'}),cancelled)
  await first.close()
  const cold = await launch(t,dir,'normal')
  for (const channel of channels) {
    const client = await connect(t,cold,'a',channel)
    const query = {taskId:a.taskId,requestKey:a.requestKey}
    assert.deepEqual(await client('revision.status',query),failure('stale'))
    assert.deepEqual(await client('task.revise',a),failure('stale'))
    assert.deepEqual(await client('task.revise',decision),failure('stale'))
    assert.deepEqual(await client('task.revise',next),failure('clarify'))
    assert.deepEqual(await client('revision.status',{...query,requestKey:b.requestKey}),cancelled)
    console.log(cold.url,channel,'A = stale x 3, B = clarify + cancelled')
  }
  const db = new DatabaseSync(join(dir,'site.sqlite'),{readOnly:true})
  try { assert.deepEqual(ledger({db,url:cold.url}),unchanged) } finally { db.close() }
})

for (const newer of ['live','cancelled','early','session','selection','invalid','changed-key'] as const) {
  test('A single-digest v8 preview checks the later selection · '+newer, async t => {
    const site = await fixture(t)
    const request = preview(literal(sample(site.db)),'replace')
    const owner = await connect(t,site,'a','http')
    const a = confirm(request,await owner('task.revise',request),replacement)
    site.db.exec('UPDATE revision_previews SET session_digest=substr(session_digest,1,64)')
    const b = {...request,requestKey:randomUUID(),instruction:'周六'}
    if (newer==='early') {
      assert.deepEqual(await owner('task.revise',{...b,phase:'cancel'}),cancelled)
      assert.deepEqual(await owner('task.revise',{...b,phase:'cancel'}),cancelled)
    } else if (newer==='session') {
      confirm(b,await sessionCall('task.revise',b,await session(t,site),site.url),'周六')
    } else if (newer==='selection') {
      const other = {...b,end:b.start+3,excerpt:b.excerpt.slice(0,3)}
      confirm(other,await owner('task.revise',other),'周六')
    } else if (newer==='invalid') {
      assert.deepEqual(await owner('task.revise',{...b,literal:undefined}),failure('clarify'))
    } else if (newer==='changed-key') {
      assert.deepEqual(await owner('task.revise',{...b,requestKey:a.requestKey}),failure('conflict'))
    } else {
      const next = confirm(b,await owner('task.revise',b),'周六')
      if (newer==='cancelled') {
        assert.deepEqual(await owner('task.revise',{...next,phase:'cancel'}),cancelled)
        assert.deepEqual(await owner('task.revise',{...next,phase:'cancel'}),cancelled)
      }
    }
    const decision = await (await connect(t,site,'a','cli'))('task.revise',a)
    console.log(site.url,'original v8 approval after',newer,decision.ok?decision.status:decision.error,ledger(site))
    if (newer==='live'||newer==='cancelled') {
      assert.deepEqual(decision,failure('stale'))
      assert.deepEqual(await owner('task.revise',request),failure('stale'))
      assert.deepEqual(ledger(site),unchanged)
    } else {
      assert.ok(decision.ok && decision.status==='completed' && decision.resultRevision===6)
      assert.deepEqual(ledger(site),saved)
    }
  })
}

for (const order of ['older','same','prior cancel','accepted cancel','old early','old accepted','old zero'] as const) {
  test('Cold v8 cancellation order · '+order,async t => {
    const root = mkdtempSync(join(tmpdir(),'preview-order-'))
    t.after(()=>rmSync(root,{recursive:true}))
    const dir = join(root,'site')
    initSite(dir)
    const setup = openSite(dir)
    const req = preview(literal(sample(setup.db)),'replace')
    setup.db.close()
    const first = await launch(t,dir,'normal')
    const owner = await connect(t,first,'a','http')
    const b = {...req,requestKey:randomUUID(),instruction:order==='same'?req.instruction:'周六'}
    async function cancelOther() {
      const body = order==='prior cancel'||order==='old early'? b :
        confirm(b,await owner('task.revise',b),order==='same'?replacement:'周六')
      const cancel = {...body,phase:'cancel'}
      assert.deepEqual(await owner('task.revise',cancel),cancelled)
      assert.deepEqual(await owner('task.revise',cancel),cancelled)
    }
    if (order==='older') await cancelOther()
    const a = confirm(req,await owner('task.revise',req),replacement)
    const db = new DatabaseSync(join(dir,'site.sqlite'))
    db.prepare('UPDATE revision_previews SET session_digest=substr(session_digest,1,64) WHERE request_key=?').run(req.requestKey)
    if (order!=='older') await cancelOther()
    const stored = Number(db.prepare('SELECT expires FROM revision_previews WHERE request_key=?').get(b.requestKey)!.expires)
    assert.ok(Number.isSafeInteger(stored))
    assert.equal(JSON.parse(JSON.stringify(stored)),stored)
    assert.equal(stored,Number.MAX_SAFE_INTEGER-(order==='prior cancel'||order==='old early'?1:0))
    // Reproduce the ambiguous historic data shape, without consulting the
    // true order at read time. The older row remains older even at equal time.
    if (order.startsWith('old')||order==='same') {
      db.prepare('UPDATE revision_previews SET expires=? WHERE request_key=?').run(order==='old zero'?0:Date.now()+300000,b.requestKey)
    }
    const original = db.prepare('SELECT rowid,* FROM revision_previews ORDER BY rowid').all()
    db.close()
    await first.close()
    const cold = await launch(t,dir,'normal')
    const peer = await launch(t,dir,'normal')
    const http = await connect(t,cold,'a','http')
    const mcp = await connect(t,peer,'a','mcp')
    const observer = new DatabaseSync(join(dir,'site.sqlite'),{readOnly:true})
    t.after(()=>observer.close())
    const before = await http('revision.status',{taskId:req.taskId,requestKey:req.requestKey})
    assert.deepEqual(before,{version:1,ok:true,status:'ready'})
    assert.deepEqual(await http('task.revise',{...a,instruction:'改为其他'}),failure('conflict'))
    assert.deepEqual(await (await connect(t,peer,'b','http'))('task.revise',a),failure('forbidden'))
    const wins = ['older','same','prior cancel'].includes(order)
    const replies = await Promise.all([http('task.revise',a),mcp('task.revise',a)])
    console.log(order,first.child.pid,cold.child.pid,peer.child.pid,'stored',stored,
      replies.map(r=>r.ok && r.status==='completed'?[r.receiptId,r.replayed]:r.ok?r.status:r.error))
    if (wins) {
      assert.ok(replies.every(r=>r.ok && r.status==='completed'))
      assert.equal(replies.filter(r=>r.ok && r.status==='completed' && !r.replayed).length,1)
    } else {
      assert.deepEqual(replies,[failure('stale'),failure('stale')])
      assert.deepEqual(await http('task.revise',req),failure('stale'))
      assert.deepEqual(observer.prepare('SELECT rowid,* FROM revision_previews ORDER BY rowid').all(),original)
      assert.deepEqual(ledger({db:observer,url:cold.url}),unchanged)
      const fresh = {...req,requestKey:randomUUID()}
      const decision = confirm(fresh,await mcp('task.revise',fresh),replacement)
      const delivered = await http('task.revise',decision)
      assert.ok(delivered.ok && delivered.status==='completed' && !delivered.replayed)
      assert.deepEqual(await mcp('task.revise',decision),{...delivered,replayed:true})
    }
    assert.deepEqual(ledger({db:observer,url:peer.url}),saved)
    assert.equal(observer.prepare('SELECT body FROM versions WHERE number=6').get()!.body,expected(replacement))
  })
}

test('An unchanged rewrite has already been accepted when cancelled twice', async t => {
  let calls = 0
  const site = await protocolSite(t, () => { calls++; return { replacement: phrase } })
  const owner = await connect(t,site,'a','http')
  const req = preview({...sample(site.db),instruction:casual},'rewrite')
  const result = await owner('task.revise',req)
  assert.ok(result.ok && result.status === 'readonly' && result.answer.includes('没有变化'))
  const state = () => site.db.prepare('SELECT value_digest,expires FROM revision_previews WHERE request_key=?').get(req.requestKey)!
  assert.equal(state().expires,0)
  for (let i=0;i<2;i++) {
    assert.deepEqual(await owner('task.revise',{...req,phase:'cancel'}),cancelled)
    const row = state()
    console.log('unchanged rewrite cancellation',i+1,JSON.stringify(row))
    assert.equal(row.value_digest,null)
    assert.equal(row.expires,Number.MAX_SAFE_INTEGER)
  }
  assert.deepEqual(await owner('task.revise',req),failure('clarify'))
  assert.equal(calls,1)
  assert.deepEqual(ledger(site),unchanged)
})
