// Only a pre-preview producer can establish the provenance of an unbound job.
// Run with the other *-upgrade suites in a checkout containing both releases.
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'
import { digest, openSite } from '../src/site.ts'
import { producer, extractRelease, serve, unpackRelease } from './b043-legacy.ts'
import { launch } from './gateway.ts'
import { casual, expected as resultingBody, phrase, sample, simulated } from './b03-fixture.ts'
import { confirm, preview } from './confirm.ts'
import { channels, connect, success } from './driver.ts'
import { storage } from './wal-legacy-storage.ts'

const file = (dir: string) => join(dir, 'site.sqlite')
const denied = failure('forbidden')
const noGenerate = async (): Promise<string> => { throw Error('unexpected generation') }

async function legacy(t: TestContext, delegated = false, schema: 4 | 6 | 7 = 7, ready = false) {
  const root = mkdtempSync(join(tmpdir(),'legacy-rewrite-'))
  t.after(() => rmSync(root,{ recursive:true }))
  unpackRelease(root,producer[schema])
  symlinkSync(resolve('node_modules'),join(root,'node_modules'),'dir')
  const dir = join(root,'site')
  const storageApi: typeof import('../src/site.ts') = await import(join(root,'src/site.ts'))
  storageApi.initSite(dir)
  const calls: { id: string, input: unknown }[] = []
  const old = await serve(t,dir,{ async generate(id, input) {
    calls.push({id,input})
    if (ready) return simulated
    throw Error('accepted by simulated model, response lost')
  } },root)
  const owner = await connect(t,old,'a','http')
  const submitted = await owner('task.submit',{action:'organize',text:'标题\n'+phrase,requestKey:'draft'})
  success(submitted)
  const {taskId,versionId} = submitted
  const read = await owner('task.read',{taskId})
  success(read)
  const { filename,fileId } = read.files[0]!
  const text = read.history[0]!.body
  const start = text.indexOf(phrase)
  assert.ok(start >= 0)
  const edit = {taskId,baseVersionId:versionId,expectedLatestVersionId:versionId,fileId,filename,start,
    end:start+phrase.length,excerpt:phrase,instruction:casual,requestKey:'original'}
  const scope: {grantId?:string} = {}
  if (delegated) {
    const grant = await owner('grant.issue',{...edit,helper:'writer',permission:'revise',expiresAt:Date.now()+120000})
    success(grant)
    scope.grantId = grant.grantId
  }
  const actor: 'writer' | 'a' = delegated ? 'writer' : 'a'
  const client = await connect(t,old,actor,'http')
  const original = {...edit,...scope}
  if (ready) old.db.exec(`CREATE TEMP TRIGGER stop_delivery BEFORE INSERT ON receipts
    WHEN NEW.operation='revise' BEGIN SELECT RAISE(ABORT,'receipt fault'); END`)
  const response = await client('task.revise',original)
  const row = old.db.prepare('SELECT call_id,state,replacement FROM revision_jobs').get()!
  const unknown = {version:1,ok:true,status:'unknown',callId:String(row.call_id)} as const
  assert.deepEqual(response,ready?failure('unavailable'):unknown)
  assert.equal(row.state,ready?'ready':'unknown')
  assert.equal(row.replacement,ready?simulated:null)
  assert.deepEqual(calls,[{id:unknown.callId,input:{excerpt:phrase,instruction:casual}}])
  assert.equal(old.db.prepare('PRAGMA user_version').get()!.user_version,schema)
  assert.ok(!old.db.prepare("SELECT 1 FROM sqlite_schema WHERE name='revision_previews'").get())
  await old.close()
  const req = preview(original,'rewrite')
  const query = {taskId,requestKey:edit.requestKey,...scope}
  console.log('real producer',producer[schema],old.url,actor,storage(dir),'generate',calls.length)
  return {root,dir,actor,req,query,unknown,original,expected:text.replace(phrase,simulated)} as const
}

function counts(db: DatabaseSync) {
  return ['versions','files','messages','receipts','revisions','revision_jobs','revision_previews']
    .map(table => db.prepare('SELECT count(*) n FROM '+table).get()!.n)
}
const unchanged = [1,1,1,1,0,1,0]
const offered = [1,1,1,1,0,1,1]
const delivered = [2,2,3,2,1,1,0]

function noNewApproval(db: DatabaseSync) {
  assert.equal(db.prepare('SELECT count(*) n FROM agent_calls').get()!.n,0)
  assert.equal(db.prepare('SELECT count(*) n FROM agent_approvals').get()!.n,0)
}

for (const schema of [7,6] as const) for (const delegated of [false,true]) {
  test('R20 · verified legacy origin '+schema+' delegated '+delegated, async t => {
    const {dir,actor,req,query,unknown,original,expected} = await legacy(t,delegated,schema)
    const generate = t.mock.fn(noGenerate)
    const lookup = t.mock.fn(async (id: string) => id===unknown.callId ? simulated : undefined)
    const site = await serve(t,dir,{generate,lookup})
    const client = await connect(t,site,actor,delegated?'mcp':'http')
    const owner = await connect(t,site,'a','http')
    assert.deepEqual(storage(dir),{schema:10,mode:'wal'})
    assert.deepEqual(await client('revision.status',query),unknown)
    assert.deepEqual(counts(site.db),unchanged)
    assert.deepEqual(await client('task.revise',{...req,phase:'cancel'}),denied)
    assert.deepEqual(await client('task.revise',original),failure('clarify'))
    if (delegated) assert.deepEqual(await owner('task.revise',req),denied)
    assert.deepEqual(await (await connect(t,site,'b','http'))('task.revise',req),denied)
    assert.equal(lookup.mock.callCount(),0)
    const result = await client('task.revise',req)
    console.log('first preview',site.url,result.ok?result.status:result.error,'lookup',lookup.mock.callCount(),
      'new generation',generate.mock.callCount(),counts(site.db))
    const decision = confirm(req,result,delegated?undefined:simulated,'model')
    noNewApproval(site.db)
    assert.deepEqual(lookup.mock.calls.map(c=>c.arguments),[[unknown.callId]])
    assert.deepEqual(counts(site.db),offered)
    assert.deepEqual(await client('task.revise',req),result)
    assert.equal(lookup.mock.callCount(),1)
    assert.equal(generate.mock.callCount(),0)
    await site.close()
    const cold = await serve(t,dir,{generate,lookup})
    const receipt = await (await connect(t,cold,actor,'cli'))('task.revise',decision)
    assert.ok(receipt.ok && receipt.status==='completed' && receipt.resultRevision===2 && !receipt.replayed)
    for (const channel of channels) {
      const retry = await connect(t,cold,actor,channel)
      assert.deepEqual(await retry('task.revise',original),{...receipt,replayed:true})
      assert.deepEqual(await retry('revision.status',query),{...receipt,replayed:true})
    }
    assert.deepEqual(counts(cold.db),delivered)
    noNewApproval(cold.db)
    assert.equal(cold.db.prepare('SELECT body FROM versions WHERE number=2').get()!.body,expected)
    assert.equal(generate.mock.callCount(),0)
    assert.equal(lookup.mock.callCount(),1)
    console.log('cold',cold.url,'V2',receipt.receiptId,expected,'3 transports',counts(cold.db))
  })
}

for (const anomaly of ['absent','other-task','failed','orphan-v8'] as const) {
  test('R20 · refuse unverifiable origin '+anomaly, async t => {
    const {dir,req,root,original} = await legacy(t)
    if (anomaly==='other-task') {
      const old = await serve(t,dir,{generate:noGenerate},root)
      const owner = await connect(t,old,'a','http')
      const other = await owner('task.submit',{action:'organize',text:'另一稿',requestKey:'other'})
      success(other)
      old.db.prepare('UPDATE revision_jobs SET expected=?').run(other.versionId)
      await old.close()
    } else {
      const db = new DatabaseSync(file(dir))
      if (anomaly==='absent') db.exec('UPDATE revision_jobs SET expected=NULL')
      if (anomaly==='failed') db.exec("UPDATE revision_jobs SET state='failed'")
      if (anomaly==='orphan-v8') {
        // Reproduce the old schema-8 upgrade that had no origin registry.
        db.exec(`CREATE TABLE revision_previews (
          id TEXT PRIMARY KEY,actor TEXT NOT NULL REFERENCES identities,request_key TEXT NOT NULL,
          task TEXT NOT NULL REFERENCES tasks,grant_id TEXT REFERENCES grants,request_digest TEXT NOT NULL,
          epoch INTEGER NOT NULL,mode TEXT NOT NULL CHECK(mode IN ('replace','rewrite')),
          session_digest TEXT NOT NULL,expires INTEGER NOT NULL,value_digest TEXT,UNIQUE(actor,request_key)
        ) STRICT; CREATE INDEX preview_expiry ON revision_previews(expires); PRAGMA user_version=8`)
      }
      db.close()
    }
    const generate = t.mock.fn(noGenerate)
    const lookup = t.mock.fn(async () => simulated)
    const site = await serve(t,dir,{generate,lookup})
    assert.equal(site.db.prepare("SELECT 1 FROM sqlite_schema WHERE name='revision_recovery'").get(),undefined)
    const before = counts(site.db)
    const owner = await connect(t,site,'a','http')
    for (const request of [req,original,{...req,phase:'cancel'},{...req,mode:'replace'},
      {...req,phase:'confirm'},{...req,phase:'confirm',previewId:randomUUID()}]) {
      assert.deepEqual(await owner('task.revise',request),denied)
    }
    assert.deepEqual(counts(site.db),before)
    assert.equal(generate.mock.callCount(),0)
    assert.equal(lookup.mock.callCount(),0)
    console.log(anomaly,site.url,'denied without generation or lookup',before)
  })
}

const origins = (db: DatabaseSync) => db.prepare('SELECT count(*) n FROM revision_recovery').get()!.n

for (const state of ['processing','timed-out','unknown','ready','invalid'] as const) {
  test('R20 · legacy '+state+' never starts another generation', async t => {
    const {dir,req,query,unknown} = await legacy(t)
    const db = new DatabaseSync(file(dir))
    if (state==='processing' || state==='timed-out') db.prepare(
      "UPDATE revision_jobs SET state='processing',created=?").run(Date.now()-(state==='timed-out'?31000:0))
    if (state==='ready' || state==='invalid') db.prepare(
      "UPDATE revision_jobs SET state='ready',replacement=?").run(state==='ready'?simulated:phrase)
    db.close()
    const generate = t.mock.fn(noGenerate)
    let available = false
    const lookup = t.mock.fn(async (id:string) => available && id===unknown.callId ? simulated : undefined)
    const site = await serve(t,dir,{generate,lookup})
    const owner = await connect(t,site,'a','http')
    const waiting = state==='processing' ? {...unknown,status:'processing'} :
      state==='ready'||state==='invalid' ? {version:1,ok:true,status:'ready'} : unknown
    assert.deepEqual(await owner('revision.status',query),waiting)
    assert.equal(origins(site.db),1)
    assert.deepEqual(await owner('task.revise',{...req,instruction:'请改得口语一点'}),failure('conflict'))
    assert.deepEqual(await owner('task.revise',{...req,mode:'replace'}),failure('conflict'))
    assert.deepEqual(await owner('task.revise',{...req,phase:'confirm'}),failure('clarify'))
    assert.equal(lookup.mock.callCount(),0)
    const reply = await owner('task.revise',req)
    if (state==='ready') confirm(req,reply,simulated,'model')
    else {
      assert.deepEqual(reply,state==='invalid'?failure('clarify'):waiting)
      assert.equal(origins(site.db),1)
      assert.deepEqual(counts(site.db),unchanged)
    }
    if (state==='unknown' || state==='timed-out') {
      available = true
      confirm(req,await owner('task.revise',req),simulated,'model')
      assert.deepEqual(lookup.mock.calls.map(c=>c.arguments),[[unknown.callId],[unknown.callId]])
    } else assert.equal(lookup.mock.callCount(),0)
    assert.equal(generate.mock.callCount(),0)
    console.log(state,site.url,'lookup',lookup.mock.callCount(),'new generation 0',counts(site.db))
  })
}

async function session(t:TestContext,site: Awaited<ReturnType<typeof serve>>) {
  const owner = await connect(t,site,'a','http')
  const token = randomBytes(32).toString('hex')
  success(await owner('session.open',{sessionDigest:digest(token)}))
  return token
}

function paused() {
  const begun = Promise.withResolvers<string>()
  const release = Promise.withResolvers<string>()
  const generate = async () => { throw Error('unexpected generation') }
  const lookup = async (id:string) => { begun.resolve(id); return release.promise }
  return {begun,release,generate,lookup}
}

for (const cut of ['logout','switch','revoke','head','job'] as const) {
  test('R16 · legacy lookup loses '+cut+' before first binding', {timeout:15000}, async t => {
    const {dir,req,query,unknown} = await legacy(t,cut==='switch'||cut==='revoke')
    const waiting = paused()
    const generate = t.mock.fn(waiting.generate)
    const lookup = t.mock.fn(waiting.lookup)
    const site = await serve(t,dir,{generate,lookup})
    const owner = await connect(t,site,'a','http')
    const token = await session(t,site)
    const writer = await connect(t,site,'writer','http')
    const response = req.grantId ? writer('task.revise',req) : call('task.revise',req,token,site.url)
    assert.equal(await waiting.begun.promise,unknown.callId)
    assert.equal(origins(site.db),1)
    assert.equal(site.db.isTransaction,false)
    const outside = new DatabaseSync(file(dir),{timeout:250})
    const start = performance.now()
    outside.exec('BEGIN IMMEDIATE; COMMIT')
    const ms = performance.now()-start
    outside.close()
    const {taskId} = query
    if (cut==='switch') success(await owner('assistant.switch',{taskId,helper:'reader'}))
    if (cut==='revoke') success(await owner('grant.revoke',{grantId:req.grantId}))
    if (cut==='logout') success(await call('session.logout',{},token,site.url))
    if (cut==='head') success(await owner('task.append',{taskId,requestKey:'advance',instruction:'追加',text:'头版前进',
      baseVersionId:req.baseVersionId,expectedLatestVersionId:req.expectedLatestVersionId}))
    if (cut==='job') site.db.exec('UPDATE revision_jobs SET created=created+1')
    const before = counts(site.db)
    waiting.release.resolve(simulated)
    const reply = await response
    assert.deepEqual(reply,failure(cut==='logout'?'unauthenticated':cut==='head'?'stale':'forbidden'))
    assert.deepEqual(counts(site.db),before)
    assert.equal(origins(site.db),1)
    assert.equal(site.db.prepare('SELECT replacement FROM revision_jobs').get()!.replacement,null)
    assert.equal(generate.mock.callCount(),0)
    assert.equal(lookup.mock.callCount(),1)
    console.log(cut,reply,'other writer ms',ms,'lookup 1 new generation 0',before)
  })
}

test('R20 · first valid legacy result wins across processes and sessions',{timeout:20000},async t => {
  const {dir,req,unknown,expected} = await legacy(t)
  const waiting = paused()
  const lookup = t.mock.fn(waiting.lookup)
  const generate = t.mock.fn(noGenerate)
  const slow = await serve(t,dir,{generate,lookup})
  const token = await session(t,slow)
  const child = fork('tests/b03-gateway.ts',[],{env:{BC_DATA:dir,MODE:'recover'},silent:true})
  const exit = once(child,'exit')
  const close = async () => {
    if (child.connected) child.disconnect()
    assert.deepEqual(await exit,[0,null])
  }
  t.after(close)
  const [url] = await once(child,'message')
  const events: unknown[] = []
  child.on('message', event => events.push(event))
  const winner = await connect(t,{dir,url:String(url)},'a','http')
  const lost = call('task.revise',req,token,slow.url)
  assert.equal(await waiting.begun.promise,unknown.callId)
  const result = await winner('task.revise',req)
  const decision = confirm(req,result,simulated,'model')
  waiting.release.resolve('迟到的另一个结果')
  assert.deepEqual(await lost,denied)
  for (const body of [req,decision,{...decision,phase:'cancel'}])
    assert.deepEqual(await call('task.revise',body,token,slow.url),denied)
  assert.deepEqual(counts(slow.db),offered)
  assert.equal(origins(slow.db),0)
  assert.deepEqual(await winner('task.revise',req),result)
  const receipt = await winner('task.revise',decision)
  assert.ok(receipt.ok && receipt.status==='completed')
  assert.equal(slow.db.prepare('SELECT body FROM versions WHERE number=2').get()!.body,expected)
  assert.deepEqual(counts(slow.db),delivered)
  assert.deepEqual(lookup.mock.calls.map(c=>c.arguments),[[unknown.callId]])
  assert.equal(generate.mock.callCount(),0)
  await close()
  assert.deepEqual(events,[{lookup:unknown.callId}])
  console.log('race',process.pid,slow.url,child.pid,url,'two original lookups, no regeneration, losing session denied',
    expected,receipt.receiptId,counts(slow.db))
})

test('R20 · migration rollback preserves the parent call and consumes the registration once',async t => {
  const {dir,root,req,unknown,query} = await legacy(t)
  const db = new DatabaseSync(file(dir))
  db.exec('CREATE INDEX revision_recovery ON tasks(title)')
  db.close()
  assert.throws(()=>openSite(dir),/already an index named revision_recovery/)
  assert.deepEqual(storage(dir),{schema:7,mode:'wal'})
  const repair = new DatabaseSync(file(dir))
  assert.ok(!repair.prepare("SELECT 1 FROM sqlite_schema WHERE name='revision_previews'").get())
  assert.equal(repair.prepare('SELECT call_id FROM revision_jobs').get()!.call_id,unknown.callId)
  repair.exec('DROP INDEX revision_recovery')
  repair.close()
  const generate = t.mock.fn(noGenerate)
  const lookup = t.mock.fn(async (id:string) => id===unknown.callId?simulated:undefined)
  const site = await serve(t,dir,{generate,lookup})
  const owner = await connect(t,site,'a','http')
  const backups = readdirSync(dir).filter(s=>s.startsWith('before-b043-confirm-'))
  assert.equal(backups.length,2)
  const copy = join(root,'restore')
  mkdirSync(copy)
  for (const item of readdirSync(dir)) if (item==='site.id'||item.endsWith('.token'))
    copyFileSync(join(dir,item),join(copy,item))
  copyFileSync(join(dir,backups[0]!),file(copy))
  const reader = await serve(t,copy,{generate,lookup},root)
  assert.deepEqual(storage(copy),{schema:7,mode:'wal'})
  assert.deepEqual(await (await connect(t,reader,'a','http'))('revision.status',query),unknown)
  await reader.close()
  site.db.exec("CREATE TEMP TRIGGER fault BEFORE INSERT ON revision_previews BEGIN SELECT RAISE(ABORT,'fault'); END")
  assert.deepEqual(await owner('task.revise',req),failure('unavailable'))
  assert.deepEqual(counts(site.db),unchanged)
  assert.equal(origins(site.db),1)
  assert.equal(site.db.prepare('SELECT state FROM revision_jobs').get()!.state,'unknown')
  site.db.exec('DROP TRIGGER fault')
  confirm(req,await owner('task.revise',req),simulated,'model')
  assert.equal(origins(site.db),0)
  assert.deepEqual(counts(site.db),offered)
  // Simulate an old v8 sweep, even on a site that once had a registry.
  site.db.exec('DELETE FROM revision_previews')
  await site.close()
  const cold = await serve(t,dir,{generate,lookup})
  const retry = await connect(t,cold,'a','cli')
  assert.deepEqual(await retry('task.revise',req),denied)
  assert.equal(origins(cold.db),0)
  assert.deepEqual(counts(cold.db),unchanged)
  assert.deepEqual(lookup.mock.calls.map(c=>c.arguments),[[unknown.callId],[unknown.callId]])
  assert.equal(generate.mock.callCount(),0)
  console.log('DDL rollback, isolated 7 restore, binding rollback, no v8 re-adoption',reader.url,site.url,cold.url)
})

for (const schema of [6,7] as const) {
  test('R20 · real schema 4 through '+schema+' cannot prove the expected head',async t => {
    const {root,dir,req} = await legacy(t,false,4)
    const middle = join(root,'middle')
    mkdirSync(middle)
    unpackRelease(middle,producer[schema])
    const intermediate: typeof import('../src/site.ts') = await import(join(middle,'src/site.ts'))
    const {db} = intermediate.openSite(dir)
    assert.equal(db.prepare('SELECT expected FROM revision_jobs').get()!.expected,null)
    db.close()
    assert.equal(storage(dir).schema,schema)
    const lookup = t.mock.fn(async () => simulated)
    const generate = t.mock.fn(noGenerate)
    const site = await serve(t,dir,{lookup,generate})
    const client = await connect(t,site,'a','http')
    assert.deepEqual(await client('task.revise',req),denied)
    assert.equal(site.db.prepare('SELECT expected FROM revision_jobs').get()!.expected,null)
    assert.deepEqual(counts(site.db),unchanged)
    assert.equal(lookup.mock.callCount()+generate.mock.callCount(),0)
    console.log('4 through',schema,'to',storage(dir),'null head, no calls')
  })

  for (const delegated of [true,false]) test('R20 · genuine ready '+schema+' delegated '+delegated,async t => {
    const {dir,req,query,actor,expected} = await legacy(t,delegated,schema,true)
    const lookup = t.mock.fn(async () => simulated)
    const generate = t.mock.fn(noGenerate)
    const site = await serve(t,dir,{lookup,generate})
    const client = await connect(t,site,actor,'http')
    const status = await client('revision.status',query)
    console.log('receipt fault left real ready job, status',status,'unbound',origins(site.db))
    assert.deepEqual(status,{version:1,ok:true,status:'ready'})
    assert.equal(origins(site.db),1)
    assert.deepEqual(counts(site.db),unchanged)
    const decision = confirm(req,await client('task.revise',req),delegated?undefined:simulated,'model')
    noNewApproval(site.db)
    assert.equal(origins(site.db),0)
    assert.deepEqual(counts(site.db),offered)
    await site.close()
    const cold = await serve(t,dir,{lookup,generate})
    const submit = await connect(t,cold,actor,'mcp')
    const receipt = await submit('task.revise',decision)
    assert.ok(receipt.ok && receipt.status==='completed' && !receipt.replayed && receipt.resultRevision===2)
    assert.deepEqual(await submit('task.revise',decision),{...receipt,replayed:true})
    assert.equal(cold.db.prepare('SELECT body FROM versions WHERE number=2').get()!.body,expected)
    assert.deepEqual(counts(cold.db),delivered)
    noNewApproval(cold.db)
    assert.equal(lookup.mock.callCount()+generate.mock.callCount(),0)
    console.log('real ready',site.url,cold.url,expected,receipt.receiptId,'lookup 0 generate 0',counts(cold.db))
  })
}

test('R20 · late legacy lookup cannot supersede an intervening request in the same session',{timeout:15000},async t => {
  const {dir,req,unknown} = await legacy(t)
  const waiting = paused()
  const site = await serve(t,dir,waiting)
  const owner = await connect(t,site,'a','http')
  const pending = owner('task.revise',req)
  assert.equal(await waiting.begun.promise,unknown.callId)
  const direct = {...req,requestKey:'newer',mode:'replace' as const,literal:true,instruction:'周六'}
  const newer = confirm(direct,await owner('task.revise',direct),'周六')
  waiting.release.resolve(simulated)
  const late = await pending
  console.log('legacy response after new request',late.ok?late.status:late.error,counts(site.db))
  assert.deepEqual(late,failure('stale'))
  assert.deepEqual(counts(site.db),offered)
  assert.equal(origins(site.db),1)
  assert.deepEqual(await owner('task.revise',req),failure('stale'))
  const saved = await owner('task.revise',newer)
  assert.ok(saved.ok && saved.status==='completed')
  assert.equal(site.db.prepare('SELECT body FROM versions WHERE number=2').get()!.body,'1. 标题\n2. 周六')
})

test('R20 · a replacement grant cannot adopt the job or ask for approval', async t => {
  const {dir,req,query} = await legacy(t,true)
  const lookup = t.mock.fn(async () => simulated)
  const generate = t.mock.fn(noGenerate)
  const site = await serve(t,dir,{generate,lookup})
  const owner = await connect(t,site,'a','http')
  const writer = await connect(t,site,'writer','mcp')
  const {phase,mode,grantId,...edit} = req
  for (const permission of ['revise','request']) {
    const other = await owner('grant.issue',{...edit,permission,helper:'writer',expiresAt:Date.now()+90000})
    success(other)
    const substitute = {...req,grantId:other.grantId}
    assert.deepEqual(await writer('task.revise',substitute),denied)
    assert.equal(site.db.prepare('SELECT state FROM approvals WHERE grant_id=?').get(other.grantId)!.state,
      permission==='revise'?'approved':'invited')
  }
  assert.deepEqual(await writer('task.revise',{...req,excerpt:'别的内容'}),denied)
  assert.deepEqual(await owner('task.revise',req),denied)
  assert.deepEqual(await writer('task.revise',{...edit,phase,mode}),denied)
  assert.equal(origins(site.db),1)
  assert.equal(lookup.mock.callCount()+generate.mock.callCount(),0)
  const decision = confirm(req,await writer('task.revise',req),undefined,'model')
  success(await owner('grant.revoke',{grantId}))
  assert.deepEqual(await writer('revision.status',query),denied)
  assert.deepEqual(await writer('task.revise',decision),denied)
  assert.deepEqual(counts(site.db),offered)
  assert.equal(lookup.mock.callCount(),1)
  assert.equal(generate.mock.callCount(),0)
})

test('R20 · expiry during binding leaves the unclaimed call intact',async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {dir,req} = await legacy(t,true)
  const lookup = t.mock.fn(async () => simulated)
  const generate = t.mock.fn(noGenerate)
  const site = await serve(t,dir,{generate,lookup})
  site.db.function('expireGrant',()=>{t.mock.timers.tick(120000); return 1})
  site.db.exec('CREATE TEMP TRIGGER expire BEFORE INSERT ON revision_previews BEGIN SELECT expireGrant(); END')
  const client = await connect(t,site,'writer','http')
  const reply = await client('task.revise',req)
  console.log('grant expires during binding',reply.ok?reply.status:reply.error,counts(site.db))
  assert.deepEqual(reply,denied)
  assert.equal(origins(site.db),1)
  assert.deepEqual(counts(site.db),unchanged)
  assert.equal(lookup.mock.callCount(),1)
  assert.equal(generate.mock.callCount(),0)
})

test('R20 · reject an incomplete optional migration table on read-only preflight',async t => {
  const {dir} = await legacy(t)
  const site = openSite(dir)
  assert.equal(origins(site.db),1)
  site.db.exec('ALTER TABLE revision_recovery RENAME COLUMN binding TO wrong_column')
  site.db.close()
  // A read-only WAL connection may still create its own -wal/-shm files.
  const contents = () => readdirSync(dir).filter(name=>!/^site\.sqlite-(?:wal|shm)$/u.test(name))
  const before = contents()
  assert.throws(()=>{ const bad = openSite(dir); bad.db.close() },/binding/)
  assert.deepEqual(contents(),before)
  const observer = new DatabaseSync(file(dir),{readOnly:true})
  try {
    assert.equal(origins(observer),1)
    assert.equal(observer.prepare('SELECT state FROM revision_jobs').get()!.state,'unknown')
    assert.deepEqual(counts(observer),unchanged)
  } finally { observer.close() }
})

for (const pending of ['ready','unknown']) test('R20 · an old ambiguous cancellation predating any preview does not reject '+pending,async t => {
  const {dir,req,unknown} = await legacy(t,false,7,pending==='ready')
  const generate = t.mock.fn(noGenerate)
  const lookup = t.mock.fn(async (id:string) => id===unknown.callId?simulated:undefined)
  const site = await serve(t,dir,{generate,lookup})
  const owner = await connect(t,site,'a','http')
  const other = {...req,requestKey:'second',mode:'replace',literal:true,instruction:'周四',phase:'cancel'}
  assert.deepEqual(await owner('task.revise',other),{version:1,ok:true,status:'cancelled'})
  // A mixed history from an earlier v8 cannot attest whether that other
  // request was accepted. This job has never issued a preview at all.
  site.db.prepare('UPDATE revision_previews SET expires=? WHERE request_key=?')
    .run(pending==='ready'?0:Date.now()+300000,other.requestKey)
  const oldB = "SELECT rowid,* FROM revision_previews WHERE request_key='second'"
  const record = site.db.prepare(oldB).get()
  const first = await owner('task.revise',req)
  console.log('unbound',pending,'with ambiguous B',first.ok?first.status:first.error,counts(site.db))
  const decision = confirm(req,first,simulated,'model')
  assert.equal(origins(site.db),0)
  assert.equal(lookup.mock.callCount(),pending==='ready'?0:1)
  assert.equal(generate.mock.callCount(),0)
  assert.deepEqual(counts(site.db),[1,1,1,1,0,1,2])
  assert.deepEqual(site.db.prepare(oldB).get(),record)
  await site.close()
  const cold = await serve(t,dir,{generate,lookup})
  const next = await connect(t,cold,'a','cli')
  assert.deepEqual(await next('task.revise',req),first)
  const result = await next('task.revise',decision)
  assert.ok(result.ok && result.status==='completed' && result.resultRevision===2 && !result.replayed)
  assert.deepEqual(await next('task.revise',decision),{...result,replayed:true})
  assert.deepEqual(cold.db.prepare(oldB).get(),record)
  assert.deepEqual(counts(cold.db),[2,2,3,2,1,1,1])
  assert.equal(lookup.mock.callCount(),pending==='ready'?0:1)
  assert.equal(generate.mock.callCount(),0)
  console.log(pending,cold.url,'old B preserved, delivered once',result.receiptId,counts(cold.db))
})

for (const delegated of [false,true]) test('R20 · verified rewrite distinguishes authorization, intent and a missing preview, delegated '+delegated, async t => {
  const {dir,actor,original,req,unknown,expected} = await legacy(t,delegated)
  const generate = t.mock.fn(noGenerate)
  const lookup = t.mock.fn(async (id:string) => id===unknown.callId ? simulated : undefined)
  const site = await serve(t,dir,{generate,lookup})
  const rows = () => ['revision_jobs','revision_previews','revision_recovery','versions','files','messages',
    'progress','reviews','revisions','receipts','approvals','grants'].map(name=>site.db.prepare('SELECT * FROM '+name).all())
  const clients = await Promise.all(channels.map(channel=>connect(t,site,actor,channel)))
  const confirmOnly = {...req,phase:'confirm'}
  const refusals = [
    [{...req,instruction:'把这句改得更口语一点'},delegated?'forbidden':'conflict'],
    [{...req,mode:'replace'},'conflict'],[original,'clarify'],[confirmOnly,'clarify'],
    [{...confirmOnly,previewId:randomUUID()},'clarify'],[{...confirmOnly,previewId:'invalid'},'invalid'],
  ] as const
  const mismatches: unknown[] = []
  async function check(bound: boolean) {
    const before = rows()
    for (const [i,client] of clients.entries()) {
      for (const [request,error] of refusals) {
        const response = await client('task.revise',request)
        assert.deepEqual(rows(),before)
        assert.equal(lookup.mock.callCount(),bound?1:0)
        assert.equal(generate.mock.callCount(),0)
        console.log(actor,channels[i],bound?'bound':'registered','phase' in request?request.phase:'bare',
          'mode' in request?request.mode:'none','previewId' in request,response.ok?response.status:response.error,'unchanged')
        if (response.ok || response.error!==error) mismatches.push([i,bound,response,error])
      }
    }
  }
  await check(false)
  const plan = await clients[0]!('task.revise',req)
  const decision = confirm(req,plan,delegated?undefined:simulated,'model')
  await check(true)
  const receipt = await clients[1]!('task.revise',decision)
  assert.ok(receipt.ok && receipt.status==='completed' && receipt.resultRevision===2 && !receipt.replayed)
  assert.deepEqual(await clients[2]!('task.revise',original),{...receipt,replayed:true})
  assert.deepEqual(counts(site.db),delivered)
  assert.equal(site.db.prepare('SELECT body FROM versions WHERE number=2').get()!.body,expected)
  assert.deepEqual(lookup.mock.calls.map(c=>c.arguments),[[unknown.callId]])
  assert.equal(generate.mock.callCount(),0)
  assert.deepEqual(mismatches,[])
})

for (const path of ['retry','rollback','concurrent','issued','expired','definite','late','newer'] as const) {
  test('R20 · first offer for an early v8 reservation · '+path,{timeout:20000},async t=>{
    const root = mkdtempSync(join(tmpdir(),'v8-first-offer-'))
    t.after(()=>rmSync(root,{recursive:true}))
    const dir = join(root,'site')
    const archive = extractRelease(root, 8)
    const legacyApi: typeof import('../src/site.ts') = await import(join(archive, 'src/site.ts'))
    legacyApi.initSite(dir)
    const started = Promise.withResolvers<void>(), proceed = Promise.withResolvers<void>()
    const generate = t.mock.fn(async ():Promise<string> => {throw Error('synthetic response loss')})
    const lookup = t.mock.fn(async (_id:string)=>{
      if (path==='late') {started.resolve(); await proceed.promise}
      return simulated
    })
    const producerSite = await serve(t,dir,{generate,lookup},archive)
    const original = await connect(t,producerSite,'a','http')
    const a = preview({...sample(producerSite.db),instruction:casual},'rewrite')
    const b = {...a,requestKey:randomUUID(),mode:'replace',literal:true,instruction:'周六'} as const
    const query = {taskId:a.taskId,requestKey:a.requestKey}
    const first = await original('task.revise',a)
    assert.ok(first.ok && first.status==='unknown')
    const alreadyIssued = path==='issued'||path==='expired'
    const held = alreadyIssued ? confirm(a,await original('task.revise',a),simulated,'model') : undefined
    await producerSite.close()
    assert.equal(storage(dir).schema,8)
    const site = await serve(t,dir,{generate,lookup})
    const {db} = site
    assert.equal(storage(dir).schema,10)
    assert.equal(db.prepare("SELECT id FROM agent_history WHERE kind='job'").get()!.id, first.callId)
    const client = await connect(t,site,'a','http')
    // Project the two earlier v8 storage shapes after real requests.
    db.prepare('UPDATE revision_previews SET session_digest=substr(session_digest,1,64) WHERE request_key=?').run(a.requestKey)
    if (path==='expired') db.prepare('UPDATE revision_previews SET expires=1 WHERE request_key=?').run(a.requestKey)
    const record = (key:string)=>db.prepare('SELECT rowid,* FROM revision_previews WHERE request_key=?').get(key)!
    const oldA = record(a.requestKey)
    assert.equal(!!oldA.value_digest,alreadyIssued)
    const delayed = path==='late'?client('task.revise',a):undefined
    if (delayed) await started.promise
    const definite = path==='definite'||path==='late'
    if (definite) confirm(b,await client('task.revise',b),'周六')
    const cancel = {...b,phase:'cancel'}
    assert.deepEqual(await client('task.revise',cancel),{version:1,ok:true,status:'cancelled'})
    if (!definite) db.prepare('UPDATE revision_previews SET expires=? WHERE request_key=?').run(oldA.expires!,b.requestKey)
    const oldB = record(b.requestKey)
    const before = counts(db)
    assert.equal(Number(oldB.rowid)>Number(oldA.rowid),true)
    proceed.resolve()
    if (held||definite) {
      if (held) assert.deepEqual(await client('task.revise',held),failure('stale'))
      if (delayed) assert.deepEqual(await delayed,failure('stale'))
      assert.deepEqual(await client('task.revise',a),failure('stale'))
      assert.deepEqual(record(a.requestKey),oldA)
      assert.deepEqual(record(b.requestKey),oldB)
      assert.deepEqual(counts(db),before)
      assert.equal(lookup.mock.callCount(),path==='definite'?0:1)
      return
    }
    if (path==='rollback') {
      db.exec(`CREATE TEMP TRIGGER stop_offer AFTER UPDATE OF value_digest ON revision_previews
        WHEN NEW.value_digest<>'' BEGIN SELECT RAISE(ABORT,'offer fault'); END`)
      assert.deepEqual(await client('task.revise',a),failure('unavailable'))
      assert.deepEqual(record(a.requestKey),oldA)
      assert.deepEqual(await client('revision.status',query),first)
      db.exec('DROP TRIGGER stop_offer')
    }
    const shown = await client('task.revise',a)
    const decision = confirm(a,shown,simulated,'model')
    assert.deepEqual(await client('revision.status',query),{version:1,ok:true,status:'ready'})
    const saved = record(a.requestKey)
    assert.deepEqual(String(saved.session_digest).split(':'),[oldA.session_digest,
      digest(JSON.stringify([a.taskId,a.baseVersionId,a.expectedLatestVersionId,a.fileId,a.filename,a.start,a.end,a.excerpt])),
      digest(a.expectedLatestVersionId)])
    assert.equal(saved.request_digest,oldA.request_digest)
    assert.equal(saved.id,oldA.id)
    assert.deepEqual(record(b.requestKey),oldB)
    assert.deepEqual(counts(db),before)
    const retry = await client('task.revise',a)
    console.log(path,'after first offer and readback',retry.ok?retry.status:retry.error,'order',oldA.rowid,oldB.rowid,saved.rowid)
    assert.deepEqual(retry,shown)
    assert.deepEqual(record(a.requestKey),saved)
    assert.equal(generate.mock.callCount(),1)
    assert.deepEqual(lookup.mock.calls.map(c=>c.arguments[0]),Array(path==='rollback'?2:1).fill(first.callId))
    if (path==='newer') {
      const c = {...b,requestKey:randomUUID()}
      confirm(c,await client('task.revise',c),'周六')
      assert.deepEqual(await client('revision.status',query),failure('stale'))
      assert.deepEqual(await client('task.revise',{...c,phase:'cancel'}),{version:1,ok:true,status:'cancelled'})
      assert.deepEqual(await client('revision.status',query),failure('stale'))
      assert.deepEqual(await client('task.revise',decision),failure('stale'))
      assert.deepEqual(await client('task.revise',a),failure('stale'))
      assert.equal(db.prepare('SELECT count(*) n FROM revisions').get()!.n,0)
      return
    }
    await site.close()
    const one = await launch(t,dir,'normal')
    const two = path==='concurrent'?await launch(t,dir,'normal'):one
    const http = await connect(t,one,'a','http'), mcp = await connect(t,two,'a','mcp')
    assert.deepEqual(await mcp('task.revise',a),shown)
    const results = await Promise.all([http('task.revise',decision),mcp('task.revise',decision)])
    const accepted = results.find(r=>r.ok && r.status==='completed' && !r.replayed)
    assert.ok(accepted?.ok && accepted.status==='completed' && accepted.resultRevision===6)
    assert.deepEqual(results.find(r=>r.ok && r.status==='completed' && r.replayed),{...accepted,replayed:true})
    const inspect = new DatabaseSync(file(dir),{readOnly:true})
    try {
      assert.deepEqual(counts(inspect),[6,6,6,1,1,1,1])
      assert.equal(inspect.prepare('SELECT body FROM versions WHERE number=6').get()!.body,resultingBody(simulated))
      assert.deepEqual(inspect.prepare('SELECT rowid,* FROM revision_previews').get(),oldB)
      console.log(path,one.child.pid,two.child.pid,'V6',accepted.receiptId,counts(inspect))
    } finally { inspect.close() }
  })
}

for (const order of ['before-first-preview','after-first-preview']) {
  test('R20 · a later accepted and cancelled change displaces the migrated request '+order, async t=>{
    const {dir,req,unknown} = await legacy(t)
    const generate = t.mock.fn(noGenerate)
    const lookup = t.mock.fn(async (id:string)=>id===unknown.callId?simulated:undefined)
    const site = await serve(t,dir,{generate,lookup})
    const owner = await connect(t,site,'a','http')
    const early = order==='before-first-preview'
    const held = early ? undefined : confirm(req,await owner('task.revise',req),simulated,'model')
    const other = {...req,requestKey:'other',mode:'replace' as const,literal:true,instruction:'周二'}
    const b = confirm(other,await owner('task.revise',other),'周二')
    assert.deepEqual(await owner('task.revise',{...b,phase:'cancel'}),{version:1,ok:true,status:'cancelled'})
    const facts = site.db.prepare('SELECT rowid,* FROM revision_previews ORDER BY rowid').all()
    await site.close()
    const cold = await serve(t,dir,{generate,lookup})
    const client = await connect(t,cold,'a','mcp')
    if (held) assert.deepEqual(await client('task.revise',held),failure('stale'))
    assert.deepEqual(await client('task.revise',req),failure('stale'))
    assert.deepEqual(cold.db.prepare('SELECT rowid,* FROM revision_previews ORDER BY rowid').all(),facts)
    assert.deepEqual(counts(cold.db),[1,1,1,1,0,1,early?1:2])
    assert.equal(lookup.mock.callCount(),early?0:1)
    assert.equal(generate.mock.callCount(),0)
    console.log(order,cold.url,'stale',counts(cold.db))
  })
}

for (const timing of ['unknown','ready','during lookup','invalid reply','same reply','lost reply'] as const) {
  test('R20 · expired single-session reservation with ambiguous change · '+timing,async t=>{
    const root = mkdtempSync(join(tmpdir(),'expired-first-'))
    t.after(()=>rmSync(root,{recursive:true}))
    const dir = join(root,'site')
    const archive = extractRelease(root, 8)
    const legacyApi: typeof import('../src/site.ts') = await import(join(archive, 'src/site.ts'))
    legacyApi.initSite(dir)
    const begun = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
    const delayed = timing!=='unknown' && timing!=='ready'
    const generate = t.mock.fn(noGenerate)
    const lookup = t.mock.fn(async (_id:string)=>{
      if (delayed) { begun.resolve(); await release.promise }
      if (timing==='invalid reply') return ''
      if (timing==='same reply') return phrase
      if (timing==='lost reply') return undefined
      return simulated
    })
    const producerSite = await serve(t,dir,{generate,lookup},archive)
    const edit = preview({...sample(producerSite.db),instruction:casual},'rewrite')
    const original = await connect(t,producerSite,'a','http')
    const unknown = await original('task.revise',edit)
    assert.ok(unknown.ok && unknown.status==='unknown')
    producerSite.db.exec("UPDATE revision_previews SET session_digest=substr(session_digest,1,64)")
    if (timing==='ready') producerSite.db.prepare("UPDATE revision_jobs SET state='ready',replacement=?").run(simulated)
    await producerSite.close()
    assert.equal(storage(dir).schema,8)
    const site = await serve(t,dir,{generate,lookup})
    const client = await connect(t,site,'a','http')
    assert.equal(storage(dir).schema,10)
    assert.equal(site.db.prepare("SELECT id FROM agent_history WHERE kind='job'").get()!.id, unknown.callId)
    const other = {...edit,requestKey:'ambiguous',mode:'replace',literal:true,instruction:'周六',phase:'cancel'}
    assert.deepEqual(await client('task.revise',other),{version:1,ok:true,status:'cancelled'})
    site.db.exec("UPDATE revision_previews SET expires=1 WHERE request_key='ambiguous'")
    const pending = delayed ? client('task.revise',edit) : undefined
    if (pending) await begun.promise
    site.db.prepare('UPDATE revision_previews SET expires=1 WHERE request_key=?').run(edit.requestKey)
    const rows = (db:DatabaseSync)=>['revision_previews','revision_jobs','versions','files','messages','revisions','receipts']
      .map(table=>db.prepare('SELECT rowid,* FROM '+table+' ORDER BY rowid').all())
    const before = rows(site.db)
    release.resolve()
    assert.deepEqual(await (pending ?? client('task.revise',edit)),failure('stale'))
    assert.deepEqual(rows(site.db),before)
    await site.close()
    const cold = await serve(t,dir,{generate,lookup})
    const mcp = await connect(t,cold,'a','mcp')
    assert.deepEqual(await mcp('task.revise',edit),failure('stale'))
    assert.deepEqual(rows(cold.db),before)
    assert.equal(generate.mock.callCount(),1)
    assert.deepEqual(lookup.mock.calls.map(c=>c.arguments[0]),pending?[unknown.callId]:[])
  })
}
