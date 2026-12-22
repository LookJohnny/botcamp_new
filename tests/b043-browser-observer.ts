// Read from a separate, read-only SQLite connection. Never emit a token,
// request key, private source or user text in the browser evidence.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import type { Success } from '../packages/contracts/index.ts'
import { audit } from './b042-audit.ts'

export type Review = Extract<Success<'review.read'>, { status: 'reviewed' }>

// A newly connected adapter records one control observation independently
// of any browser operation. Include it in the starting ledger.
export async function initialObservation(db: DatabaseSync) {
  for (let i=0;i<100;i++) {
    if (db.prepare('SELECT confirmed FROM local_device').get()?.confirmed) return
    await delay(50)
  }
  assert.fail('no initial device confirmation')
}

type Snapshot = ReturnType<typeof audit>
function executionDelta(path:string, before:Snapshot, after:Snapshot, calls:number) {
  const db = new DatabaseSync(path,{readOnly:true})
  try {
    const leases = db.prepare(`SELECT call_id,outcome FROM device_leases
      WHERE launched IS NOT NULL AND ended IS NOT NULL ORDER BY rowid LIMIT -1 OFFSET ?`)
      .all(before.counts.device_leases!)
    assert.equal(leases.length,calls)
    let events=0
    for (const lease of leases) {
      const flow = db.prepare('SELECT event FROM device_events WHERE call_id=? ORDER BY seq')
        .all(lease.call_id!).map(r=>r.event)
      assert.deepEqual(flow.filter(e=>e!=='renew'),['claim','launch',lease.outcome])
      events+=flow.length
    }
    assert.equal(after.counts.device_events!-before.counts.device_events!,events)
    assert.equal(after.counts.device_leases!-before.counts.device_leases!,calls)
    assert.equal(after.counts.agent_calls!-before.counts.agent_calls!,calls)
    return {agent_calls:calls,device_events:events,device_leases:calls}
  } finally { db.close() }
}

export function onlyExecution(path:string,before:Snapshot,after:Snapshot,calls:number) {
  const changed=executionDelta(path,before,after,calls)
  for (const table in before.hashes)
    if (!Object.hasOwn(changed,table)) assert.equal(after.hashes[table],before.hashes[table],table)
}

export function reviewLedger(path: string, before: ReturnType<typeof audit>, result: Review) {
  const after = audit(path)
  const delta: Record<string, number> = {}
  for (const [name, count] of Object.entries(after.counts)) {
    const difference = count - before.counts[name]!
    if (difference) delta[name] = difference
    else assert.equal(after.hashes[name], before.hashes[name], name + ' changed during review')
  }
  assert.deepEqual(delta, { ...executionDelta(path,before,after,1), messages: 2, receipts: 1, reviews: 1 })
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const record = db.prepare(`
      SELECT x.task,x.version,x.file_id,x.question,x.focus,x.scope,x.materials,x.outcome,x.answer,
             r.id AS receipt,r.message,x.reply,r.request_key
      FROM reviews x JOIN versions v ON v.id=x.version AND v.task=x.task
      JOIN files f ON f.version=v.id AND f.file_id=x.file_id
      JOIN receipts r ON r.id=x.receipt AND r.task=x.task AND r.operation='review' AND r.version IS NULL
      JOIN messages m ON m.id=r.message AND m.task=x.task AND m.kind='review' AND m.author=r.actor
      JOIN messages a ON a.id=x.reply AND a.task=x.task AND a.kind='review_reply' AND a.owner=m.owner
      WHERE x.id=? AND v.number=? AND r.actor='a' AND m.owner='a'
    `).get(result.reviewId, result.number)
    assert.ok(record)
    const { scope, materials, ...links } = record
    assert.deepEqual(links, { task: result.taskId, version: result.versionId, file_id: result.fileId,
      question: result.question, focus: result.focus, outcome: result.outcome, answer: result.answer,
      receipt: result.receiptId, message: result.messageId, reply: result.replyId, request_key: result.requestKey })
    assert.deepEqual(JSON.parse(String(scope)), result.scope)
    assert.deepEqual(JSON.parse(String(materials)), result.sources.map(s => s.messageId))
    const call = db.prepare(`SELECT c.output_digest,c.context_digest,c.citations,v.body
      FROM agent_calls c JOIN versions v ON v.id=? WHERE c.receipt=? AND c.state='completed'
        AND c.actor='a' AND c.operation='review' AND c.request_key=?`).get(result.versionId,result.receiptId,result.requestKey)
    assert.ok(call)
    const sha = (value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
    const {outcome,answer,citations,question,focus} = result
    const excerpt = result.scope.kind==='whole' ? call.body : result.scope.excerpt
    assert.deepEqual(JSON.parse(String(call.citations)),citations)
    assert.equal(call.context_digest,sha({operation:'review',excerpt,focus,question,materials:result.sources.map(s=>s.text)}))
    assert.equal(call.output_digest,sha({outcome,answer,citations}))
    console.log('review ledger', 'V' + result.number, result.scope.kind, result.outcome,
      'sources', result.sources.length, 'versions', after.counts.versions, 'delta', JSON.stringify(delta))
  } finally { db.close() }
  return after
}
