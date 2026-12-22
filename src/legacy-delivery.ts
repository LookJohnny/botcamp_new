import { createHash } from 'node:crypto'
import type { DatabaseSync, SQLOutputValue } from 'node:sqlite'
import { z } from 'zod'

type Row = Record<string,SQLOutputValue>
const digest = (...values: unknown[]) => createHash('sha256').update(JSON.stringify(values)).digest('hex')

function verify(condition: unknown): asserts condition {
  if (!condition) throw Error('Inconsistent legacy revision')
}

// Reassignment never changes the original task. Follow successful moves in
// receipt order, including moves back to the source and delegated moves.
function moves(db: DatabaseSync) {
  const steps = db.prepare(`SELECT r.task,r.request_digest,r.actor,r.grant_id,t.owner,
    g.helper,g.owner grant_owner,g.permission,g.task source,g.source_digest,g.request_key=r.request_key same_key
    FROM receipts r JOIN tasks t ON t.id=r.task LEFT JOIN grants g ON g.id=r.grant_id
    WHERE r.message=? AND r.operation='move' ORDER BY r.rowid`)
  return (row: Row, message: 'message'|'reply', target: 'assigned'|'reply_assigned') => {
    let source = row.task
    for (const step of steps.iterate(row[message]!)) {
      verify(step.owner===row.owner && step.task!==source && step.request_digest===digest(source,row[message],step.task))
      verify(step.grant_id===null ? step.actor===row.owner :
        step.helper===step.actor && step.grant_owner===row.owner && step.permission==='move' &&
        step.source===source && step.same_key===1 && step.source_digest===step.request_digest)
      source = step.task
    }
    verify(source===row[target])
  }
}

// Producer validation is deliberately independent of the current wire format.
function verifyProtocol(row: Row) {
  for (const field of ['task','base','expected','file_id','call_id','message','reply','receipt','version']) {
    verify(z.uuid().safeParse(row[field]).success)
  }
  verify(row.grant_id === null || z.uuid().safeParse(row.grant_id).success)
  verify(typeof row.request_key==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(row.request_key))
  for (const field of ['filename','excerpt','instruction']) {
    const value = row[field]
    verify(typeof value==='string' && value.trim() && value.length<=8000 && value.isWellFormed() && !value.includes('\0'))
  }
  for (const field of ['source_number','result_number']) {
    const value = row[field]
    verify(typeof value === 'number' && Number.isSafeInteger(value) && value > 0)
  }
}

function verifySelection(row: Row) {
  const start = Number(row.start), end = Number(row.end)
  const source = String(row.original), body = String(row.body)
  verify(start>=0 && start<end && end<=source.length && source.slice(start,end)===row.excerpt)
  const prefix = source.slice(0,start), suffix = source.slice(end)
  // The site can verify the selection and unchanged context, but not the
  // original output inside it. Independent delivery evidence stays offline.
  verify(body.startsWith(prefix) && body.endsWith(suffix) && body.length>prefix.length+suffix.length)
  const middle = body.slice(start,body.length-suffix.length)
  verify(middle.trim() && middle.length<=8000 && middle.isWellFormed() &&
    !middle.includes('\0') && middle!==row.excerpt)
  verify(row.request_digest===digest(row.task,row.base,row.expected,row.file_id,row.filename,
    start,end,row.excerpt,row.instruction))
}

// Called only after both ALTERs succeed in a direct 4/5 upgrade. Never use
// today's head or an existing NULL as evidence of a delivered job's input.
export function deriveDeliveredHeads(db: DatabaseSync) {
  const checkMoves = moves(db)
  const save = db.prepare('UPDATE revision_jobs SET expected=? WHERE call_id=? AND expected IS NULL')
  // Count both sides independently. A missing link, or a completed call
  // whose state was changed, must not silently disappear in an inner join.
  const completed = db.prepare("SELECT count(*) n FROM revision_jobs WHERE state='completed'").get()!.n
  verify(completed===db.prepare("SELECT count(*) n FROM revisions WHERE call_id IS NOT NULL OR engine<>'direct'").get()!.n)
  const calls = db.prepare(`SELECT j.call_id,j.task,j.request_digest,e.expected,e.start,e.end,e.excerpt,
      t.owner,v.message,m.assigned,e.reply,q.assigned reply_assigned,m.text instruction,
      v.base,v.body,b.body original,f.file_id,f.filename,
      j.engine,j.request_key,j.grant_id,r.id receipt,v.id version,b.number source_number,v.number result_number
    FROM revision_jobs j JOIN revisions e ON e.call_id=j.call_id
    JOIN tasks t ON t.id=j.task LEFT JOIN assistants a ON a.task=t.id
    JOIN versions v ON v.id=e.version AND v.task=t.id
    JOIN versions h ON h.id=e.expected AND h.task=t.id AND h.number=v.number-1
    JOIN versions b ON b.id=v.base AND b.task=t.id AND b.number<=h.number
    JOIN files f ON f.version=b.id JOIN files dest ON dest.version=v.id AND dest.filename=f.filename AND dest.note=f.note
    JOIN receipts r ON r.version=v.id AND r.operation='revise' AND r.task=t.id AND r.message=v.message
      AND r.actor=j.actor AND r.grant_id IS j.grant_id AND r.request_key=j.request_key AND r.request_digest=j.request_digest
    JOIN messages m ON m.id=v.message AND m.task=t.id AND m.owner=t.owner AND m.author=j.actor
      AND m.kind='revise' AND m.addition IS NULL AND m.created>=j.created
    JOIN messages q ON q.id=e.reply AND q.task=t.id AND q.owner=t.owner AND q.created=m.created
      AND q.kind='reply' AND q.addition IS NULL AND q.text='已修改选中处，另存为 V'||v.number||'。'
    WHERE j.state='completed' AND j.replacement IS NULL AND j.engine=e.engine AND e.engine IN ('builtin','model')
      AND j.epoch BETWEEN 0 AND coalesce(a.epoch,0) AND q.author IN ('writer','reader','none')
      AND (j.epoch<coalesce(a.epoch,0) OR q.author=coalesce(a.helper,'writer'))
      AND (j.epoch<>0 OR q.author='writer')
      AND (t.owner,t.id,v.id,m.created) IN (SELECT owner,task,version,updated FROM progress)
      AND ((j.grant_id IS NULL AND j.actor=t.owner) OR EXISTS (
        SELECT 1 FROM grants g JOIN approvals p ON p.grant_id=g.id
        WHERE g.id=j.grant_id AND g.owner=t.owner AND g.helper=j.actor AND q.author=j.actor
          AND g.permission IN ('request','revise') AND g.task=t.id AND g.request_key=j.request_key
          AND g.source_digest=j.request_digest AND p.state='approved' AND p.epoch=j.epoch AND g.expires>m.created))`)
  let verified = 0
  for (const row of calls.iterate()) {
    verifyProtocol(row)
    verifySelection(row)
    checkMoves(row,'message','assigned')
    checkMoves(row,'reply','reply_assigned')
    verify(save.run(row.expected!,row.call_id!).changes===1)
    verified++
  }
  verify(verified===completed)
}
