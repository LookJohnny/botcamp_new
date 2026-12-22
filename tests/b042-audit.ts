// Read-only, no application imports, text or credentials in the output.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { checkDraftCalls } from './b041-audit.ts'

const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const appendOnly = ['draft_actions','files','messages','progress','receipts','versions']

export function audit(file: string) {
  const db = new DatabaseSync(file, { readOnly: true, timeout: 5000 })
  try {
    db.exec('BEGIN')
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all()
    // The source release determines what can be reconciled. Missing call
    // evidence on a modern database must never select a legacy path.
    const schema = Number(db.prepare('PRAGMA user_version').get()!.user_version)
    assert.ok([6, 7, 8, 9].includes(schema), 'unsupported continuation schema')
    const network = schema === 9
    const names = tables.map(t => String(t.name))
    const required = ['approvals', 'assistants', 'draft_actions', 'files', 'grants', 'identities', 'messages',
      'progress', 'receipts', 'revision_jobs', 'revisions', 'sessions', 'site', 'tasks', 'versions']
    if (schema >= 7) required.push('reviews')
    if (schema >= 8) {
      required.push('revision_previews')
      if (names.includes('revision_recovery')) required.push('revision_recovery')
    }
    if (network) required.push('agent_approvals', 'agent_calls', 'agent_consent', 'agent_grants', 'agent_history')
    assert.deepEqual(names, required.sort())
    const counts: Record<string, number> = {}, hashes: Record<string, string> = {}
    const history:Record<string,string[]>={}
    for (const { name } of tables) {
      assert.match(String(name), /^\w+$/)
      const hash = createHash('sha256')
      const prefix:string[]=[]
      if (appendOnly.includes(String(name))) history[String(name)]=prefix
      let count = 0
      for (const row of db.prepare('SELECT rowid,* FROM ' + name + ' ORDER BY rowid').iterate()) {
        const bytes=JSON.stringify(row)
        hash.update(bytes)
        if (history[String(name)]) prefix.push(sha(bytes))
        count++
      }
      counts[String(name)] = count
      hashes[String(name)] = hash.digest('hex')
    }
    assert.equal(counts.files, counts.versions)
    const versions = db.prepare(`SELECT v.task,v.id,v.number,v.base,m.author,m.id AS sourceId,f.file_id AS fileId,
        f.note_id noteId,f.filename,f.note,cast(v.body AS blob) bytes,r.id receiptId
      FROM versions v JOIN tasks t ON t.id=v.task JOIN files f ON f.version=v.id
      JOIN messages m ON m.id=v.message AND m.task=v.task AND m.owner=t.owner
      LEFT JOIN receipts r ON r.version=v.id LEFT JOIN versions b ON b.id=v.base AND b.task=v.task
      WHERE (v.number=1 AND v.base IS NULL) OR (v.number>1 AND b.number<v.number)
      ORDER BY v.rowid`).all().map(({ bytes, note, filename, ...ids }) => {
        assert.ok(bytes instanceof Uint8Array)
        return { ...ids, bytes: bytes.length, sha256: sha(bytes), noteHash: sha(String(note)), nameHash: sha(String(filename)) }
      })
    assert.equal(versions.length, counts.versions)
    assert.equal(db.prepare(`SELECT count(*) n FROM tasks t WHERE
      (SELECT max(number) FROM versions WHERE task=t.id)<>(SELECT count(*) FROM versions WHERE task=t.id)
      OR (SELECT version FROM progress WHERE task=t.id ORDER BY seq DESC LIMIT 1)
        IS NOT (SELECT id FROM versions WHERE task=t.id ORDER BY number DESC LIMIT 1)`).get()!.n, 0)
    const finals = db.prepare(`SELECT task,version,generation,receipt FROM draft_actions
      WHERE generation IS NOT NULL ORDER BY rowid`).all().map(row => ({ ...row }))
    const writes = db.prepare(`SELECT r.id receiptId,r.actor,r.grant_id grantId,r.request_key,r.request_digest,
        r.task taskId,v.id versionId,v.base baseVersionId,b.message sourceId,f.file_id fileId,
        a.expected expectedLatestVersionId,a.reply replyId,m.id messageId,m.text,cast(v.body AS blob) bytes,v.number,
        b.number sourceRevision,
        ${network ? '(SELECT preview_id FROM agent_calls WHERE receipt=r.id)' : 'NULL'} preview,
        permission.source_digest,${network ? 'h.id' : 'r.id'} legacy
      FROM receipts r JOIN draft_actions a ON a.receipt=r.id AND a.task=r.task AND a.version=r.version
      JOIN versions v ON v.id=a.version AND v.message=r.message AND v.task=r.task
      JOIN tasks t ON t.id=r.task JOIN versions b ON b.id=v.base AND b.task=t.id
      JOIN versions prev ON prev.id=a.expected AND prev.task=t.id AND prev.number=v.number-1
      JOIN files f ON f.version=b.id JOIN files g ON g.version=v.id AND f.filename=g.filename AND f.note=g.note
      JOIN messages m ON m.id=r.message AND m.task=t.id AND m.owner=t.owner AND m.kind='continue' AND m.author=r.actor
      JOIN messages reply ON reply.id=a.reply AND reply.task=t.id AND reply.owner=t.owner AND reply.kind='reply'
      LEFT JOIN grants permission ON permission.id=r.grant_id LEFT JOIN approvals p ON p.grant_id=permission.id
      ${network ? "LEFT JOIN agent_history h ON h.kind='receipt' AND h.id=r.id" : ''}
      WHERE r.operation='continue' AND a.generation IS NULL AND
        ((r.grant_id IS NULL AND r.actor=t.owner) OR
        (permission.owner=t.owner AND permission.helper=r.actor AND permission.task=t.id AND permission.permission='continue'
          AND permission.request_key=r.request_key AND p.state='approved'
          AND permission.expires>m.created)) ORDER BY r.rowid`).all()
      .map(({ request_key, request_digest, text, bytes, source_digest, legacy, preview, grantId, ...row }) => {
        if (grantId) {
          const now = 'v1:' + sha(JSON.stringify(['agent-network-v1', 'continue', request_digest]))
          assert.equal(source_digest, legacy ? request_digest : now)
        }
        assert.equal(request_digest, sha(JSON.stringify(['continue', row.taskId, row.baseVersionId,
          row.fileId, row.sourceId, row.expectedLatestVersionId, text])))
        assert.ok(bytes instanceof Uint8Array)
        if (!legacy) assert.ok(typeof preview === 'string' && preview.length > 0)
        return { ...row, keyHash: sha(String(request_key)), inputHash: request_digest, bodyHash: sha(bytes),
          ...(!legacy && { previewIdHash: sha(String(preview)) }),
          ...(grantId !== null && { grantIdHash: sha(String(grantId)) }) } as Record<string, unknown>
      })
    assert.equal(writes.length, db.prepare("SELECT count(*) n FROM receipts WHERE operation='continue'").get()!.n)
    assert.equal(writes.length, db.prepare("SELECT count(*) n FROM messages WHERE kind='continue'").get()!.n)
    assert.equal(writes.length, db.prepare('SELECT count(*) n FROM draft_actions WHERE expected IS NOT NULL').get()!.n)
    if (network) checkDraftCalls(db, 'continue')
    else assert.equal(db.prepare(`SELECT count(*) n FROM versions v JOIN messages m ON m.id=v.message
      WHERE m.kind='continue'`).get()!.n, writes.length)
    // A baseline can already include a call or a signed preview. Retain only
    // fingerprints, never a statement, session, grant or candidate body.
    const calls=network ? db.prepare('SELECT * FROM agent_calls ORDER BY rowid').all().map(row=>{
      const {state,receipt,proposal,preview_id,expires,output_digest,...binding}=row
      return {fixed:sha(JSON.stringify(binding)),full:sha(JSON.stringify(row)),operation:row.operation,
        key:sha(JSON.stringify([row.actor,sha(String(row.request_key))])),state,output:output_digest,
        preview:preview_id && sha(String(preview_id)),expires,receipt}
    }) : []
    const approvals=network ? db.prepare('SELECT * FROM agent_approvals ORDER BY rowid').all().map(row=>{
      const {decision,decided,...binding}=row
      return {fixed:sha(JSON.stringify(binding)),decision,decided,preview:sha(String(row.preview_id))}
    }) : []
    return { schema, counts, hashes, history, calls, approvals, versions, finals, writes, integrity: 'ok' }
  } finally { db.close() }
}

type Snapshot=ReturnType<typeof audit>
type Expected={edits?:number,newCalls?:number,newApprovals?:number}
type Entry=Record<string,unknown>

function verifyJournal(writes:Snapshot['writes'],entries:Entry[]) {
  const receipts=new Map(entries.map(entry=>[entry.receiptId,entry]))
  assert.equal(receipts.size,entries.length)
  assert.equal(receipts.size,writes.length)
  for (const row of writes) {
    const entry=receipts.get(row.receiptId)
    assert.ok(entry)
    assert.ok(typeof entry.requestKey==='string' && sha(entry.requestKey)===row.keyHash,'wrong client request key')
    assert.ok(typeof entry.instruction==='string' && sha(JSON.stringify(['continue',row.taskId,row.baseVersionId,
      row.fileId,row.sourceId,row.expectedLatestVersionId,entry.instruction]))===row.inputHash,'wrong client request input')
    assert.ok(entry.author===row.actor,'wrong client author')
    assert.ok(entry.version===1 && entry.ok===true && entry.status==='completed','not a completed receipt')
    if (Object.hasOwn(row,'previewIdHash')) assert.ok(entry.previewIdHash===row.previewIdHash,'wrong or missing client preview')
    else assert.ok(!Object.hasOwn(entry,'previewIdHash'))
    if (Object.hasOwn(row,'previewIdHash') || Object.hasOwn(entry,'keyHash') || Object.hasOwn(entry,'inputHash'))
      assert.ok(entry.keyHash===row.keyHash && entry.inputHash===row.inputHash,'wrong client request digest')
    assert.ok(!Object.hasOwn(entry,'grantId'),'raw authorization is not journal evidence')
    assert.ok(Object.hasOwn(entry,'grantIdHash')===Object.hasOwn(row,'grantIdHash') &&
      entry.grantIdHash===row.grantIdHash,'wrong or missing client authorization digest')
    assert.equal(entry.sourceRevision,row.sourceRevision)
    assert.equal(entry.resultRevision,row.number)
    for (const field of ['taskId','versionId','baseVersionId','expectedLatestVersionId','messageId','replyId','actor','bodyHash'])
      assert.ok(entry[field]===row[field],'wrong client '+field)
  }
}

// One continuation-only scope for both interfaces. Without a journal this can
// check internal consistency, not the number the client actually received.
export function reconcile(before:Snapshot,after:Snapshot,entries?:Entry[],expected:Expected={}) {
  assert.ok(before.hashes.site && before.hashes.site===after.hashes.site,'different continuation site')
  assert.equal(before.schema,after.schema)
  assert.deepEqual(Object.keys(after.counts).sort(),Object.keys(before.counts).sort())
  assert.deepEqual(after.writes.slice(0,before.writes.length),before.writes)
  assert.deepEqual(after.versions.slice(0,before.versions.length),before.versions)
  assert.deepEqual(after.finals,before.finals)
  const writes=after.writes.slice(before.writes.length)
  if (entries) verifyJournal(writes,entries)
  if (expected.edits!==undefined) assert.equal(writes.length,expected.edits)
  // Account for each verified receipt separately. A confirmation can consume a
  // pre-existing call, and a reissue can add an approval without a new call.
  const priorKeys=new Set(before.calls.map(r=>r.key))
  const priorOffers=new Set(before.approvals.map(r=>r.preview))
  const delivered=new Set(writes.map(row=>row.receiptId))
  const signed=new Set<string>()
  let calls=0, approvals=0
  if (before.schema===9) for (const row of writes) {
    assert.ok(typeof row.previewIdHash==='string','new continuation cannot be historical')
    if (!priorKeys.has(sha(JSON.stringify([row.actor,row.keyHash])))) calls++
    if (Object.hasOwn(row,'grantIdHash')) {
      signed.add(row.previewIdHash)
      if (!priorOffers.has(row.previewIdHash)) approvals++
    }
  }
  const growth:Record<string,number>={agent_calls:expected.newCalls??calls,agent_approvals:expected.newApprovals??approvals}
  for (const table of appendOnly) {
    growth[table]=writes.length*(table==='messages'?2:1)
    assert.deepEqual(after.history[table]!.slice(0,before.counts[table]),before.history[table],table+' history')
  }
  for (const [table,n] of Object.entries(before.counts)) {
    assert.equal(after.counts[table],n+(growth[table]??0),table)
    if (!Object.hasOwn(growth,table)) assert.equal(after.hashes[table],before.hashes[table],table)
  }
  for (const [i,call] of after.calls.entries()) {
    const old=before.calls[i]
    if (old?.full===call.full) continue
    assert.equal(call.operation,'continue')
    if (old) {
      assert.equal(call.fixed,old.fixed)
      assert.equal(old.state,'ready')
      assert.equal(call.output,old.output)
      if (call.preview===old.preview) assert.equal(call.expires,old.expires)
    }
    if (call.state==='completed') assert.ok(delivered.has(call.receipt))
    else {
      assert.ok(expected.newCalls!==undefined && call.state==='ready' && call.preview && !call.receipt,
        'undeclared continuation preview')
    }
  }
  for (const [i,offer] of after.approvals.entries()) {
    const old=before.approvals[i]
    if (old) {
      assert.equal(offer.fixed,old.fixed)
      if (old.decision===offer.decision) { assert.equal(offer.decided,old.decided); continue }
      assert.equal(old.decision,'pending')
    }
    if (!signed.has(offer.preview)) {
      assert.ok(expected.newApprovals!==undefined && after.calls.some(call=>call.operation==='continue' &&
        call.state==='ready' && call.preview===offer.preview),'undeclared approval')
    }
  }
  if (!writes.length && expected.newCalls===undefined && expected.newApprovals===undefined) assert.deepEqual(after,before)
  return after
}

export function delta(before:Snapshot,after:Snapshot,edits:number,newCalls?:number,newApprovals?:number) {
  return reconcile(before,after,undefined,{edits,newCalls,newApprovals})
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const {positionals,values}=parseArgs({allowPositionals:true,options:{
    edits:{type:'string'},'new-calls':{type:'string'},'new-approvals':{type:'string'},
  }})
  const [file,before,journal]=positionals
  if (!file || positionals.length>3 || (!before && Object.keys(values).length))
    throw Error('Usage: node tests/b042-audit.ts <site.sqlite> [before.json [success.jsonl]] [--edits N --new-calls N --new-approvals N]')
  function count(raw?:string) {
    if (raw===undefined) return
    if (!/^(0|[1-9]\d*)$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw Error('invalid expected count')
    return Number(raw)
  }
  const current=audit(file)
  if (before!==undefined) {
    const prior=JSON.parse(readFileSync(before,'utf8'))
    const entries=journal===undefined?undefined:readFileSync(journal,'utf8').split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line))
    reconcile(prior,current,entries,{edits:count(values.edits),newCalls:count(values['new-calls']),newApprovals:count(values['new-approvals'])})
  }
  console.log(JSON.stringify(current))
}