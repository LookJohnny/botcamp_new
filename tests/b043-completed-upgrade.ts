// Only the release which adds the column can attest that it did not exist.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { failure, type RequestFor } from '../packages/contracts/index.ts'
import { confirm, preview } from './confirm.ts'
import { openSite } from '../src/site.ts'
import { casual, phrase, simulated } from './b03-fixture.ts'
import { channels, connect, success } from './driver.ts'
import { producer, extractRelease, planLegacyDelivery, sealLegacyDeliveries, serve, type LegacyDelivery } from './b043-legacy.ts'
import { storage } from './wal-legacy-storage.ts'

const file = (dir:string)=>join(dir,'site.sqlite')
function snapshot(db:DatabaseSync) {
  return ['tasks','versions','files','messages','receipts','revisions','progress','grants','approvals','assistants','sessions']
    .map(table=>db.prepare('SELECT rowid,* FROM '+table+' ORDER BY rowid').all())
}
function rollbackDigest(db: DatabaseSync) {
  const ddl = db.prepare('SELECT type,name,sql FROM sqlite_schema ORDER BY type,name').all()
  const hash = createHash('sha256').update(JSON.stringify(ddl))
  for (const entry of ddl) if (entry.type==='table') {
    const table = '"' + String(entry.name).replaceAll('"','""') + '"'
    hash.update(JSON.stringify(db.prepare('SELECT rowid,* FROM '+table+' ORDER BY rowid').all()))
  }
  return hash.digest('hex')
}
type Check = {
  target?: string
  expected: 'ok' | 'insufficient_evidence' | 'audit_conflict' | 'witness_invalid'
  deliveries?: string
  witness?: string
}
function audit(dir: string, ...checks: Check[]) {
  const paths = new Set(checks.flatMap(c =>
    [c.target ?? file(dir), c.deliveries, c.witness].filter((path): path is string => !!path)))
  const hashes = () => Array.from(paths, path => createHash('sha256').update(readFileSync(path)).digest('hex'))
  const before = hashes()
  // Run every control before asserting, so a rejected schema cannot masquerade
  // as a successful tamper detection or hide a second, missing witness.
  const results = checks.map(({ target, deliveries, witness }) => {
    const args = ['tests/b043-audit.ts', target ?? file(dir)]
    if (witness) args.push('--legacy-witness', witness)
    if (deliveries) args.push('--legacy-deliveries', deliveries)
    const child = spawnSync(process.execPath, args, { encoding: 'utf8' })
    console.log('cold audit', { deliveries: !!deliveries, witness: !!witness, status: child.status }, child.stderr.trim())
    return child
  })
  assert.deepEqual(hashes(), before)
  for (const [i, { expected }] of checks.entries()) {
    const child = results[i]!
    assert.equal(child.status, expected === 'ok' ? 0 : 1, child.stderr)
    if (expected === 'ok') assert.ok(JSON.parse(child.stdout).edits.length)
    else {
      assert.equal(child.stdout, '')
      assert.ok(child.stderr.includes('(' + expected + ')'), child.stderr)
    }
  }
}

async function checkDelivery(t: TestContext, site: Awaited<ReturnType<typeof serve>>, original: LegacyDelivery,
  request: RequestFor<'task.revise'>, receipt: object, changed = false) {
  const { row } = original
  for (const channel of channels) {
    const client = await connect(t, site, row.actor, channel)
    assert.deepEqual(await client('task.revise', request), { ...receipt, replayed: true })
  }
  const read = await (await connect(t, site, 'a', 'http'))('task.read', { taskId: row.taskId })
  success(read)
  const source = read.history.find(v => v.versionId === row.baseVersionId)
  const saved = read.history.find(v => v.versionId === row.versionId)
  const artifact = read.files.find(f => f.versionId === row.versionId)
  assert.ok(saved && 'selection' in saved && saved.selection && artifact)
  assert.equal(source?.body, original.source)
  assert.equal(saved.author, row.actor)
  assert.equal(saved.selection.engine, row.engine)
  assert.equal(saved.selection.start, row.start)
  assert.equal(saved.selection.end, row.end)
  assert.equal(saved.receiptId, row.receiptId)
  assert.equal(saved.sourceId, row.messageId)
  assert.equal(saved.selection.replyId, row.replyId)
  assert.equal(saved.number, row.number)
  const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')
  assert.equal(sha(artifact.filename), row.filenameHash)
  assert.equal(sha(artifact.note), row.noteHash)
  assert.equal(sha(saved.body) === row.bodyHash, !changed)
  assert.equal(saved.body === original.body, !changed)
  assert.ok(saved.body.startsWith(original.source.slice(0, row.start)) && saved.body.endsWith(original.source.slice(row.end)))
}

async function delivered(t:TestContext,schema:4|5,delegated=false,excerpt=phrase,tail='',advanceHead=true) {
  const root = mkdtempSync(join(tmpdir(),'old-delivered-'))
  t.after(()=>rmSync(root,{recursive:true}))
  const origin = extractRelease(root,schema)
  const dir = join(root,'site')
  const old:typeof import('../src/site.ts') = await import(join(origin,'src/site.ts'))
  old.initSite(dir)
  const site = await serve(t,dir,delegated?{async generate(){return simulated}}:undefined,origin)
  const owner = await connect(t,site,'a','http')
  const first = await owner('task.submit',{action:'organize',text:'🎞 '+excerpt+tail+'\n🎞 '+excerpt+tail,requestKey:'base'})
  success(first)
  const {taskId} = first
  const append = async (versionId:string, n:number) => {
    const added = await owner('task.append',{taskId,baseVersionId:versionId,expectedLatestVersionId:versionId,
      instruction:'追加',text:'V'+n,requestKey:'append-'+n})
    success(added)
    return added.versionId
  }
  const source = await append(await append(first.versionId,2),3)
  const head = await append(await append(source,4),5)
  const base = await owner('task.read',{taskId})
  success(base)
  const start = base.history.find(v=>v.versionId===source)!.body.lastIndexOf(excerpt)
  assert.ok(start>0)
  const {fileId,filename} = base.files.find(f=>f.versionId===source)!
  const input = {taskId,baseVersionId:source,expectedLatestVersionId:head,fileId,filename,
    start,end:start+excerpt.length,excerpt,instruction:casual,requestKey:'old-call'}
  const scope:{grantId?:string} = {}
  if(delegated) {
    const g = await owner('grant.issue',{...input,helper:'writer',permission:'revise',expiresAt:Date.now()+120000})
    success(g)
    scope.grantId = g.grantId
  }
  const actor = delegated?'writer':'a'
  const client = await connect(t,site,actor,'http')
  const request = {...input,...scope}
  const preDelivery = join(root,'original-v5.sqlite')
  const postDelivery = join(root,'original-v6.sqlite')
  await backup(site.db,preDelivery)
  const record = await planLegacyDelivery(site,owner,actor,request)
  const receipt = await client('task.revise',request)
  assert.ok(receipt.ok && receipt.status==='completed' && receipt.resultRevision===6 && receipt.sourceRevision===3)
  const original = await record(receipt)
  assert.equal(original.row.engine,delegated?'model':'builtin')
  const deliveries = sealLegacyDeliveries(join(root,'v6.jsonl'),original)
  await backup(site.db,postDelivery)
  const latest = advanceHead ? await append(receipt.versionId,7) : receipt.versionId
  const before = snapshot(site.db)
  const job = site.db.prepare('SELECT rowid,* FROM revision_jobs').get()!
  assert.equal(job.state,'completed')
  assert.equal(Object.hasOwn(job,'expected'),false)
  assert.equal(site.db.prepare('SELECT expected FROM revisions WHERE call_id=?').get(job.call_id!)!.expected,head)
  await site.close()
  assert.equal(storage(dir).schema,schema)
  console.log(producer[schema],actor,site.url,'V3 selection, V5 prior head, V6 delivery, current',advanceHead?7:6,receipt.receiptId)
  return {root,origin,dir,actor,request,receipt,job,before,latest,original,deliveries,preDelivery,postDelivery} as const
}

for (const schema of [4,5] as const) for (const delegated of [false,true]) {
  test('Pre-6 delivered call gets its original head only when adding expected '+schema+' delegated '+delegated,async t=>{
    const {dir,before,job,request,actor,receipt,original,deliveries,postDelivery} = await delivered(t,schema,delegated)
    const site = await serve(t,dir)
    const replay = await (await connect(t,site,actor,'http'))('task.revise',request)
    assert.deepEqual(replay,{...receipt,replayed:true})
    assert.deepEqual(snapshot(site.db),before)
    const actual = site.db.prepare('SELECT rowid,* FROM revision_jobs').get()!
    console.log('new expected',actual.expected,'original expected',request.expectedLatestVersionId,'exact replay',replay.ok)
    assert.deepEqual({...actual},{...job,expected:request.expectedLatestVersionId})
    await site.close()
    const cold = await serve(t,dir)
    await checkDelivery(t,cold,original,request,receipt)
    assert.deepEqual(snapshot(cold.db),before)
    await cold.close()
    audit(dir, { expected: 'insufficient_evidence' }, { expected: 'insufficient_evidence', witness: postDelivery },
      { expected: 'ok', deliveries })
  })
}

for (const via of [[6],[7],[6,7]] as const) test('No historical inference after real 4 through '+via.join(' to '),async t=>{
  const {dir,root,request,receipt,before,original,deliveries,preDelivery,postDelivery} = await delivered(t,4)
  for (const schema of via) {
    const intermediate:typeof import('../src/site.ts') = await import(join(extractRelease(root,schema),'src/site.ts'))
    const stage = intermediate.openSite(dir)
    assert.equal(stage.db.prepare('SELECT expected FROM revision_jobs').get()!.expected,null)
    stage.db.close()
    assert.equal(storage(dir).schema,schema)
  }
  const current = await serve(t,dir)
  await checkDelivery(t,current,original,request,receipt)
  assert.deepEqual(snapshot(current.db),before)
  assert.equal(current.db.prepare('SELECT expected FROM revision_jobs').get()!.expected,null)
  await current.close()
  audit(dir, { expected: 'insufficient_evidence' }, { expected: 'insufficient_evidence', deliveries },
    { expected: 'insufficient_evidence', witness: postDelivery },
    { expected: 'insufficient_evidence', deliveries, witness: preDelivery },
    { expected: 'ok', deliveries, witness: postDelivery })
})

test('Pre-6 contradictory delivery or failed DDL rolls back all new columns',async t=>{
  const {root,dir,origin,before,job,actor,receipt,request} = await delivered(t,4)
  function clone(name:string,source=file(dir)) {
    const target = join(root,name)
    mkdirSync(target)
    for (const f of readdirSync(dir)) if (f==='site.id'||f.endsWith('.token')) copyFileSync(join(dir,f),join(target,f))
    copyFileSync(source,file(target))
    return target
  }
  const malformed = [
    "UPDATE revision_jobs SET request_key='wrong'",
    "UPDATE revision_jobs SET actor='b'",
    'UPDATE revisions SET expected=(SELECT id FROM versions WHERE number=1)',
    "UPDATE revision_jobs SET request_digest='wrong'; UPDATE receipts SET request_digest='wrong' WHERE operation='revise'",
    "UPDATE messages SET text='别的要求' WHERE kind='revise'",
    "UPDATE revisions SET excerpt='其他原句'",
    "UPDATE revision_jobs SET state='unknown'",
    "UPDATE revisions SET call_id=NULL",
    "UPDATE revision_jobs SET epoch=1",
    "UPDATE messages SET text='wrong' WHERE kind='reply'",
    "UPDATE messages SET assigned=(SELECT id FROM tasks WHERE title='other') WHERE kind='reply'",
    "UPDATE versions SET body='wrong' WHERE number=6",
    "UPDATE files SET note='wrong' WHERE version=(SELECT id FROM versions WHERE number=6)",
    "UPDATE progress SET updated=0 WHERE version=(SELECT id FROM versions WHERE number=6)",
    "DELETE FROM receipts WHERE operation='revise'",
  ]
  for (const [i,sql] of malformed.entries()) {
    const copy = clone('fault-'+i)
    const writer = new DatabaseSync(file(copy))
    if (sql.includes('assigned=')) writer.exec("INSERT INTO tasks VALUES ('other','a','other',123)")
    writer.exec(sql)
    const changed = snapshot(writer)
    const oldJob = writer.prepare('SELECT rowid,* FROM revision_jobs').get()
    writer.close()
    assert.throws(()=>openSite(copy),/Inconsistent legacy revision/,sql)
    const inspect = new DatabaseSync(file(copy),{readOnly:true})
    assert.equal(inspect.prepare('PRAGMA user_version').get()!.user_version,4)
    assert.deepEqual(snapshot(inspect),changed)
    assert.deepEqual(inspect.prepare('SELECT rowid,* FROM revision_jobs').get(),oldJob)
    inspect.close()
  }
  const bad = clone('fail-after-column')
  const writer = new DatabaseSync(file(bad))
  writer.exec('CREATE INDEX preview_scope ON tasks(title)')
  writer.close()
  assert.throws(()=>openSite(bad),/already exists/)
  assert.equal(storage(bad).schema,4)
  const inspect = new DatabaseSync(file(bad),{readOnly:true})
  assert.deepEqual(snapshot(inspect),before)
  assert.deepEqual(inspect.prepare('SELECT rowid,* FROM revision_jobs').get(),job)
  inspect.close()
  const direct = openSite(dir)
  direct.db.close()
  const backups = readdirSync(dir).filter(f=>f.startsWith('before-b041-'))
  assert.equal(backups.length,1)
  const rollback = clone('restored',join(dir,backups[0]!))
  const old = await serve(t,rollback,undefined,origin)
  assert.deepEqual(await (await connect(t,old,actor,'http'))('task.revise',request),{...receipt,replayed:true})
  assert.deepEqual(snapshot(old.db),before)
  assert.deepEqual(old.db.prepare('SELECT rowid,* FROM revision_jobs').get(),job)
  await old.close()
  console.log(malformed.length,'fault copies preserved, rollback to isolated schema 4 read original receipt')
})

for (const cut of ['revoke','switch','move','move-back','tamper-move','tamper-grant'] as const) {
  test('Historical context at delivery survives later actions '+cut,async t=>{
    const {origin,dir,actor,request,receipt,deliveries} = await delivered(t,5,true)
    const old = await serve(t,dir,undefined,origin)
    const owner = await connect(t,old,'a','http')
    const {taskId,grantId} = request
    if (cut==='revoke') success(await owner('grant.revoke',{grantId}))
    else if (cut==='switch') success(await owner('assistant.switch',{taskId,helper:'reader'}))
    else if (cut==='tamper-grant') old.db.exec("UPDATE approvals SET state='denied'")
    else {
      const other = await owner('task.submit',{action:'organize',text:'另一稿',requestKey:'other'})
      success(other)
      for (const messageId of [receipt.messageId,receipt.replyId]) {
        success(await owner('message.move',{taskId,messageId,targetTaskId:other.taskId,requestKey:'move-'+messageId}))
        if (cut==='move-back') success(await owner('message.move',{taskId:other.taskId,messageId,
          targetTaskId:taskId,requestKey:'back-'+messageId}))
      }
      if (cut==='tamper-move') old.db.exec("UPDATE receipts SET request_digest='wrong' WHERE operation='move'")
    }
    const before = snapshot(old.db)
    await old.close()
    if (cut.startsWith('tamper')) {
      assert.throws(()=>openSite(dir),/Inconsistent legacy revision/)
      assert.equal(storage(dir).schema,5)
      return
    }
    const site = await serve(t,dir)
    const replay = await (await connect(t,site,actor,'http'))('task.revise',request)
    assert.deepEqual(replay,cut==='switch'||cut==='revoke'?failure('forbidden'):{...receipt,replayed:true})
    assert.deepEqual(snapshot(site.db),before)
    assert.equal(site.db.prepare('SELECT expected FROM revision_jobs').get()!.expected,request.expectedLatestVersionId)
    await site.close()
    audit(dir, { expected: 'ok', deliveries })
  })
}

for (const fault of [false,true]) test('Completed, unknown and a second completed job migrate atomically, fault '+fault,async t=>{
  const {root,origin,dir,request,latest,original} = await delivered(t,4)
  let calls=0
  const old = await serve(t,dir,{async generate() {
    if (++calls===1) throw Error('lost acknowledgement')
    return simulated
  }},origin)
  const owner = await connect(t,old,'a','http')
  const input = {...request,expectedLatestVersionId:latest,requestKey:'pending'}
  const waiting = await owner('task.revise',input)
  assert.ok(waiting.ok && waiting.status==='unknown')
  const second = {...input,requestKey:'second'}
  const record = await planLegacyDelivery(old,owner,'a',second)
  const last = await owner('task.revise',second)
  assert.ok(last.ok && last.status==='completed' && last.resultRevision===8)
  const secondOutput = await record(last)
  assert.equal(secondOutput.row.engine,'model')
  const deliveries = sealLegacyDeliveries(join(root,'completed.jsonl'),original,secondOutput)
  if (fault) old.db.exec("UPDATE revision_jobs SET request_digest='wrong' WHERE request_key='second'")
  const jobs = old.db.prepare('SELECT rowid,* FROM revision_jobs ORDER BY rowid').all()
  const before = snapshot(old.db)
  await old.close()
  if (fault) {
    assert.throws(()=>openSite(dir),/Inconsistent legacy revision/)
    assert.equal(storage(dir).schema,4)
    const inspect = new DatabaseSync(file(dir),{readOnly:true})
    assert.deepEqual(inspect.prepare('SELECT rowid,* FROM revision_jobs ORDER BY rowid').all(),jobs)
    assert.deepEqual(snapshot(inspect),before)
    inspect.close()
    return
  }
  const site = await serve(t,dir,{async generate(){calls++;throw Error('unexpected generation')},async lookup(){calls++;throw Error('unexpected lookup')}})
  const rejected = await (await connect(t,site,'a','http'))('task.revise',preview(input,'rewrite'))
  assert.deepEqual(rejected,failure('forbidden'))
  assert.equal(calls,2)
  assert.deepEqual(snapshot(site.db),before)
  assert.equal(site.db.prepare("SELECT 1 FROM sqlite_schema WHERE name='revision_recovery'").get(),undefined)
  const heads = [request.expectedLatestVersionId,null,latest]
  assert.deepEqual(site.db.prepare('SELECT rowid,* FROM revision_jobs ORDER BY rowid').all().map(job=>({...job})),
    jobs.map((job,i)=>({...job,expected:heads[i]})))
  await site.close()
  audit(dir, { expected: 'ok', deliveries })
})

for (const schema of [7,8] as const) test('Missing expected on modern delivery cannot be inferred in schema '+schema,async t=>{
  const root = mkdtempSync(join(tmpdir(),'modern-delivery-'))
  t.after(()=>rmSync(root,{recursive:true}))
  const dir = join(root,'site')
  const origin = extractRelease(root,schema)
  const api:typeof import('../src/site.ts') = await import(join(origin,'src/site.ts'))
  api.initSite(dir)
  const site = await serve(t,dir,{async generate(){return simulated}},origin)
  assert.equal(storage(dir).schema,schema)
  const owner = await connect(t,site,'a','http')
  const first = await owner('task.submit',{action:'organize',text:phrase,requestKey:'modern'})
  success(first)
  const {taskId,versionId:latest} = first
  const draft = await owner('task.read',{taskId})
  success(draft)
  const {fileId,filename} = draft.files[0]!
  const start = draft.history[0]!.body.indexOf(phrase)
  const edit = {taskId,baseVersionId:latest,expectedLatestVersionId:latest,requestKey:'new',
    fileId,filename,start,end:start+phrase.length,excerpt:phrase,instruction:casual}
  const offer = preview(edit,'rewrite')
  const command = schema===7?edit:confirm(offer,await owner('task.revise',offer),simulated,'model')
  const record = await planLegacyDelivery(site,owner,'a',command)
  const receipt = await owner('task.revise',command)
  assert.ok(receipt.ok && receipt.status==='completed')
  assert.equal(site.db.prepare("SELECT expected FROM revision_jobs WHERE request_key='new'").get()!.expected,latest)
  const deliveries = sealLegacyDeliveries(join(root,'modern.jsonl'),await record(receipt))
  const before = snapshot(site.db)
  const producerSnapshot = join(root,'producer.sqlite')
  await backup(site.db,producerSnapshot)
  await site.close()
  const writer = new DatabaseSync(file(dir))
  writer.exec("UPDATE revision_jobs SET expected=NULL WHERE request_key='new'")
  writer.close()
  const cold = await serve(t,dir)
  assert.equal(cold.db.prepare("SELECT expected FROM revision_jobs WHERE request_key='new'").get()!.expected,null)
  assert.deepEqual(await (await connect(t,cold,'a','http'))('task.revise',command),{...receipt,replayed:true})
  assert.deepEqual(snapshot(cold.db),before)
  await cold.close()
  audit(dir, { expected: 'ok', deliveries, target: producerSnapshot },
    { expected: 'insufficient_evidence', deliveries })
})

for (const schema of [4,5] as const) for (const fault of ['head','link','grant','receipt','call-id'] as const) {
  test('Direct upgrade preserves old site and backup on inconsistent '+schema+' '+fault,async t=>{
    const {dir} = await delivered(t,schema,true)
    const db = new DatabaseSync(file(dir))
    assert.equal(db.prepare('PRAGMA table_info(revision_jobs)').all().length,11)
    db.exec({
      head:'UPDATE revisions SET expected=(SELECT id FROM versions WHERE number=3)',
      link:'UPDATE revisions SET call_id=NULL',
      grant:"UPDATE grants SET source_digest='wrong'",
      receipt:"UPDATE receipts SET id='damaged' WHERE operation='revise'",
      'call-id':"BEGIN; PRAGMA defer_foreign_keys=ON; UPDATE revision_jobs SET call_id='damaged'; UPDATE revisions SET call_id='damaged'; COMMIT",
    }[fault])
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
    const before = snapshot(db)
    const jobs = db.prepare('SELECT rowid,* FROM revision_jobs').all()
    db.close()
    assert.throws(()=>openSite(dir),/Inconsistent legacy revision/)
    const backups = readdirSync(dir).filter(f=>f.startsWith(schema===4?'before-b041-':'before-b042-'))
    assert.equal(backups.length,1)
    for (const source of [file(dir),join(dir,backups[0]!)]) {
      const inspect = new DatabaseSync(source,{readOnly:true})
      assert.equal(inspect.prepare('PRAGMA user_version').get()!.user_version,schema)
      assert.deepEqual(inspect.prepare('SELECT rowid,* FROM revision_jobs').all(),jobs)
      assert.deepEqual(snapshot(inspect),before)
      inspect.close()
    }
  })
}

// Mutations are made only after sealing the original client delivery. The
// replacement bytes come from that earlier delivery, never the audit target.
for (const schema of [4,5] as const) for (const fault of [
  'none','inside','one','outside','engine','unknown','model','second-center','selection-end',
] as const) {
  test('Original client delivery at its own selection end, schema '+schema+' '+fault,async t=>{
    const excerpt = fault==='second-center' ? '创作者' : fault==='selection-end' ? '请于届时进行确认' :
      '请于届时进行确认，为您提供具有互补经验的合作伙伴'
    const tail = fault==='second-center' ? '中心' : '招募中'
    const {dir,request,receipt,original,deliveries} = await delivered(t,schema,fault==='model',excerpt,tail)
    const {source,body} = original
    assert.ok(source.indexOf(excerpt+tail)>=0 && source.indexOf(excerpt+tail)<request.start)
    assert.equal(request.start,source.lastIndexOf(excerpt+tail))
    const boundary = body.length - (source.length-request.end)
    assert.equal(body.slice(boundary,boundary+tail.length),tail)
    const db = new DatabaseSync(file(dir))
    const replaceBody = db.prepare('UPDATE versions SET body=? WHERE id=?')
    const changed = fault==='one'||fault==='inside'||fault==='model'
    if (fault==='one') {
      const i = request.start
      assert.ok(i<boundary && body[i]!=='另')
      replaceBody.run(body.slice(0,i)+'另'+body.slice(i+1),receipt.versionId)
    } else if (fault==='inside'||fault==='model') {
      replaceBody.run(source.slice(0,request.start)+'另一段替换文'+source.slice(request.end),receipt.versionId)
    } else if (fault==='outside') {
      replaceBody.run(body.slice(0,boundary)+'外'+body.slice(boundary+1),receipt.versionId)
    } else if (fault==='engine') db.exec("UPDATE revisions SET engine='model'")
    else if (fault==='unknown') db.exec("UPDATE revisions SET engine='other'; UPDATE revision_jobs SET engine='other'")
    const before = snapshot(db)
    const jobs = db.prepare('SELECT rowid,* FROM revision_jobs').all()
    const wholeDatabase = rollbackDigest(db)
    db.close()
    if (fault==='outside'||fault==='engine'||fault==='unknown') {
      assert.throws(()=>openSite(dir),/Inconsistent legacy revision/)
      const backups = readdirSync(dir).filter(f=>f.startsWith(schema===4?'before-b041-':'before-b042-'))
      assert.equal(backups.length,1)
      for (const path of [file(dir),join(dir,backups[0]!)]) {
        const inspect = new DatabaseSync(path,{readOnly:true})
        assert.equal(inspect.prepare('PRAGMA user_version').get()!.user_version,schema)
        assert.deepEqual(snapshot(inspect),before)
        assert.deepEqual(inspect.prepare('SELECT rowid,* FROM revision_jobs').all(),jobs)
        assert.equal(rollbackDigest(inspect),wholeDatabase)
        assert.equal(inspect.prepare('PRAGMA integrity_check').get()!.integrity_check,'ok')
        inspect.close()
      }
      return
    }
    let calls=0
    const site = await serve(t,dir,{async generate(){calls++;throw Error('unexpected generation')},async lookup(){calls++;throw Error('unexpected lookup')}})
    assert.equal(site.db.prepare('SELECT expected FROM revision_jobs').get()!.expected,request.expectedLatestVersionId)
    await checkDelivery(t,site,original,request,receipt,changed)
    assert.equal(calls,0)
    assert.deepEqual(snapshot(site.db),before)
    await site.close()
    const sameSource = readdirSync(dir).filter(f=>f.startsWith(schema===4?'before-b041-':'before-b042-'))
    assert.equal(sameSource.length,1)
    console.log(schema,fault,'calls',calls,'range',request.start,request.end,
      changed?'sealed output differs after replay':'sealed output unchanged')
    audit(dir, { expected: 'insufficient_evidence' },
      { expected: 'insufficient_evidence', witness: join(dir,sameSource[0]!) },
      { expected: changed?'audit_conflict':'ok', deliveries })
  })
}

for (const schema of [4,5] as const) for (const corrupt of [false,true]) {
  test('Two original builtin calls, V7 by assistant on '+schema+', corrupt second '+corrupt,async t=>{
    const excerpt = '您可以为您匹配具有互补能力的创作者'
    const {root,dir,origin,request,receipt,original,deliveries:firstOnly} = await delivered(t,schema,false,excerpt,'也可参加',false)
    const old = await serve(t,dir,undefined,origin)
    const owner = await connect(t,old,'a','http')
    const writer = await connect(t,old,'writer','http')
    const next = {...request,requestKey:'assistant',expectedLatestVersionId:receipt.versionId}
    const grant = await owner('grant.issue',{...next,permission:'revise',helper:'writer',expiresAt:Date.now()+120000})
    success(grant)
    const second = {...next,grantId:grant.grantId}
    const record = await planLegacyDelivery(old,owner,'writer',second)
    const saved = await writer('task.revise',second)
    assert.ok(saved.ok && saved.status==='completed' && saved.resultRevision===7)
    const delegated = await record(saved)
    assert.equal(delegated.row.engine,'builtin')
    assert.equal(next.start,delegated.source.lastIndexOf(excerpt))
    assert.equal(delegated.source.slice(next.end,next.end+1),'也')
    const deliveries = sealLegacyDeliveries(join(root,'both.jsonl'),delegated,original)
    const duplicates = sealLegacyDeliveries(join(root,'duplicate.jsonl'),original,delegated,delegated)
    if (corrupt) {
      const { body } = delegated
      assert.notEqual(body[next.start],'另')
      old.db.prepare('UPDATE versions SET body=? WHERE number=7').run(body.slice(0,next.start)+'另'+body.slice(next.start+1))
    }
    const before = snapshot(old.db)
    const jobs = old.db.prepare('SELECT rowid,* FROM revision_jobs ORDER BY rowid').all()
    assert.deepEqual(jobs.map(j=>[j.actor,j.engine]),[['a','builtin'],['writer','builtin']])
    await old.close()
    const site = await serve(t,dir)
    assert.deepEqual(site.db.prepare('SELECT expected FROM revision_jobs ORDER BY rowid').all().map(j=>j.expected),
      [request.expectedLatestVersionId,receipt.versionId])
    await checkDelivery(t,site,original,request,receipt)
    await checkDelivery(t,site,delegated,second,saved,corrupt)
    assert.deepEqual(snapshot(site.db),before)
    await site.close()
    audit(dir, { expected: 'insufficient_evidence', deliveries: firstOnly },
      { expected: corrupt?'audit_conflict':'ok', deliveries },
      { expected: corrupt?'audit_conflict':'witness_invalid', deliveries: duplicates })
  })
}

// Migration rejects an already broken outer span. A separate copy damaged
// only after valid migration must still be rejected by the offline observer.
for (const schema of [4,5] as const) test('Independent delivery witness and damaged post-upgrade copy '+schema,async t=>{
  const {dir,root,original,receipt,deliveries} = await delivered(t,schema,false,'创作者','中心')
  const foreign = await delivered(t,schema,false,'创作者','中心')
  assert.notEqual(original.row.siteId,foreign.original.row.siteId)
  const current = openSite(dir)
  const damaged = join(root,'changed-after-upgrade.sqlite')
  try { await backup(current.db,damaged) } finally { current.db.close() }
  const db = new DatabaseSync(damaged)
  try {
    const suffix = original.body.length-(original.source.length-original.row.end)
    assert.equal(original.body.slice(suffix,suffix+2),'中心')
    const changed = original.body.slice(0,suffix)+'外'+original.body.slice(suffix+1)
    assert.equal(db.prepare('UPDATE versions SET body=? WHERE id=?').run(changed,receipt.versionId).changes,1)
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
  } finally { db.close() }
  audit(dir, { expected: 'ok', deliveries }, { expected: 'witness_invalid', deliveries: foreign.deliveries },
    { expected: 'audit_conflict', deliveries, target: damaged })
})
