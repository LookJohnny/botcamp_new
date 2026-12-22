import { currentResult } from './lease.ts'
import type { DatabaseSync } from 'node:sqlite'
import { failure, input, owners, result, version } from '../packages/contracts/index.ts'
import { cancelledAfterPreview, hashJson } from './agent.ts'
import { delegatedDigest } from './delivery.ts'
import type { NativeAgent } from './native.ts'
import { digest, identify } from './site.ts'

const ok = {version,ok:true} as const
const denied = failure('forbidden')
const conflict = failure('conflict')
type Offer = {
  callId:string, previewId:string, expires:number, base:string, expected:string,
  instruction:string, start?:number, end?:number,
}

// Rebuild what the owner will see from the actual ready result. A digest
// copied from the call alone would not bind the text outside a selection.
function candidate(db:DatabaseSync, p:Offer, agent?:NativeAgent) {
  if (!agent || agent.current?.() === false || p.expires<=Date.now()) return denied
  const c = db.prepare(`SELECT c.*,g.task,g.permission,g.source_digest,v.body,v.message,f.file_id,f.filename
    FROM agent_calls c JOIN agent_consent ac ON ac.owner=c.owner AND ac.generation=c.generation AND ac.agent_id=c.agent_id
    JOIN grants g ON g.id=c.grant_id AND g.owner=c.owner AND g.helper=c.actor AND g.request_key=c.request_key
    JOIN approvals a ON a.grant_id=g.id AND a.state='approved' AND a.epoch=c.epoch
    JOIN tasks t ON t.id=g.task AND t.owner=c.owner
    JOIN versions v ON v.id=? AND v.task=t.id JOIN files f ON f.version=v.id
    JOIN identities i ON i.actor=c.actor AND i.digest=c.session_digest
    LEFT JOIN assistants h ON h.task=g.task
    WHERE c.call_id=? AND c.state='ready' AND c.agent_id=? AND c.receipt IS NULL
      AND coalesce(h.helper,'writer')=g.helper AND coalesce(h.epoch,0)=c.epoch
      AND g.revoked=0 AND g.expires>?`).get(p.base,p.callId,agent.id,Date.now())
  if (!c || !currentResult(db,p.callId) || c.authority_digest!==hashJson({grantId:c.grant_id})) return denied
  const {base,expected,instruction,previewId,expires}=p
  if (db.prepare('SELECT id FROM versions WHERE task=? ORDER BY number DESC LIMIT 1').get(c.task!)?.id!==expected)
    return failure('stale')
  const body=String(c.body)
  let proposedBody:string
  if (c.operation==='rewrite') {
    const {start,end}=p
    if (start===undefined || end===undefined || start<0 || end<=start || end>body.length ||
        (c.permission!=='revise' && c.permission!=='request')) return denied
    const excerpt=body.slice(start,end)
    const selection=[c.task,base,expected,c.file_id,c.filename,start,end,excerpt]
    const slot = [c.session_digest,hashJson(selection),digest(expected)].join(':')
    const job=db.prepare(`SELECT j.replacement,p.value_digest FROM revision_jobs j
      JOIN revision_previews p ON p.actor=j.actor AND p.request_key=j.request_key AND p.grant_id=j.grant_id
        AND p.task=j.task AND p.request_digest=j.request_digest AND p.epoch=j.epoch
      JOIN agent_grants ag ON ag.grant_id=j.grant_id AND ag.operation='rewrite'
      WHERE j.call_id=? AND j.state='ready' AND j.engine='model' AND j.actor=? AND j.request_key=?
        AND j.grant_id=? AND j.task=? AND j.epoch=? AND j.expected=? AND j.request_digest=?
        AND p.id=? AND p.session_digest=? AND p.mode='rewrite' AND p.expires=?`)
      .get(p.callId,c.actor!,c.request_key!,c.grant_id!,c.task!,c.epoch!,expected,c.request_digest!,previewId,slot,expires)
    if (!job || typeof job.replacement!=='string' || job.value_digest!==hashJson(['model',job.replacement]) ||
        c.source_digest!==c.request_digest || hashJson([...selection,instruction])!==c.request_digest ||
        c.context_digest!==hashJson({operation:'rewrite',excerpt,instruction}) ||
        c.output_digest!==hashJson({replacement:job.replacement})) return conflict
    proposedBody=body.slice(0,start)+job.replacement+body.slice(end)
  } else {
    if ((c.operation!=='continue' && c.operation!=='shorten') || c.permission!==c.operation ||
        c.preview_id!==previewId || c.expires!==expires || !c.proposal || p.start!=null || p.end!=null) return denied
    const hash=c.operation==='continue' ? hashJson(['continue',c.task,base,c.file_id,c.message,expected,instruction]) :
      hashJson(['shorten',c.task,base,instruction,null])
    const value=JSON.parse(String(c.proposal))
    if ((c.operation==='shorten' && expected!==base) || c.request_digest!==hash ||
        c.source_digest!==delegatedDigest(c.operation,hash) ||
        c.context_digest!==hashJson({operation:c.operation,body,instruction}) ||
        typeof value?.body!=='string' || c.output_digest!==hashJson({body:value.body})) return conflict
    proposedBody=value.body
  }
  const candidateDigest=hashJson([c.call_id,c.owner,c.actor,c.operation,c.grant_id,c.epoch,c.request_key,
    c.request_digest,c.session_digest,c.agent_id,c.generation,base,expected,previewId,expires,c.output_digest,
    digest(body),digest(proposedBody)])
  return {...ok,status:'preview' as const,previewId,grantId:c.grant_id,operation:c.operation,expiresAt:expires,
    actor:c.actor,baseVersionId:base,expectedLatestVersionId:expected,instruction,body,proposedBody,candidateDigest}
}

// Called only within the same write transaction as issuing or consuming a
// preview. Re-signing creates a separate decision and preserves previous ones.
export function checkOffer(db:DatabaseSync,p:Offer,agent:NativeAgent|undefined,issuing:boolean) {
  const shown=candidate(db,p,agent)
  if (!shown.ok) return shown
  if (issuing) db.prepare(`INSERT INTO agent_approvals
    (preview_id,call_id,base,expected,instruction,start,end,expires,candidate_digest,decision)
    VALUES(?,?,?,?,?,?,?,?,?,'pending') ON CONFLICT(preview_id) DO NOTHING`)
    .run(p.previewId,p.callId,p.base,p.expected,p.instruction,p.start??null,p.end??null,p.expires,shown.candidateDigest)
  const row=db.prepare(`SELECT decision,candidate_digest FROM agent_approvals WHERE preview_id=? AND call_id=?
    AND base=? AND expected=? AND instruction=? AND start IS ? AND end IS ? AND expires=?`)
    .get(p.previewId,p.callId,p.base,p.expected,p.instruction,p.start??null,p.end??null,p.expires)
  if (!row || row.candidate_digest!==shown.candidateDigest) return conflict
  if (row.decision==='denied') return denied
  if (!issuing && row.decision!=='approved') return {...ok,status:'pending' as const,grantId:String(shown.grantId),
    ...(shown.operation==='rewrite' && {scope:'revise' as const})}
}

export function ownerDecision(db:DatabaseSync,token:string,name:'grant.preview'|'grant.decide',body:unknown,agent?:NativeAgent) {
  if (name==='grant.decide') return decisionSnapshot(db,token,name,body,agent)
  // Another connection can revoke access while the WAL reader still sees
  // the old snapshot. Sample the same connection outside both boundaries.
  try {
    const version=db.prepare('PRAGMA data_version')
    for (let attempt=0;attempt<3;attempt++) {
      const before=version.get()!.data_version
      const read=decisionSnapshot(db,token,name,body,agent)
      if (!read.ok || before===version.get()!.data_version) return read
    }
  } catch { return failure('unavailable') }
  return failure('unavailable')
}

function decisionSnapshot(db:DatabaseSync,token:string,name:'grant.preview'|'grant.decide',body:unknown,agent?:NativeAgent) {
  try {
    db.exec(name==='grant.preview'?'BEGIN':'BEGIN IMMEDIATE')
    const actor = identify(db,token)
    if (!actor) return failure('unauthenticated')
    if (!owners.some(x=>x===actor)) return denied
    const data=input[name].safeParse(body)
    if (!data.success) return failure('invalid')
    const d=data.data
    if ('taskId' in d && !db.prepare('SELECT 1 FROM tasks WHERE id=? AND owner=?').get(d.taskId,actor)) return denied
    const rows=db.prepare(`SELECT p.preview_id previewId,p.call_id callId,p.base,p.expected,p.instruction,
      p.start,p.end,p.expires,p.candidate_digest,p.decision,g.expires grantExpires FROM agent_approvals p
      JOIN agent_calls c ON c.call_id=p.call_id JOIN grants g ON g.id=c.grant_id
      WHERE c.owner=? AND c.state='ready' AND p.expires>? AND
        ((? IS NULL AND p.decision='pending' AND g.task=?) OR (p.preview_id=? AND g.id=? AND g.task=coalesce(?,g.task)))`)
    const task='taskId' in d ? d.taskId : null
    const id='previewId' in d ? d.previewId : null
    const previews=[]
    let deadline=Infinity
    for (const r of rows.all(actor,Date.now(),id,task,id,'grantId' in d?d.grantId:null,task)) {
      const shown=candidate(db,r as unknown as Offer,agent)
      if (!shown.ok || shown.candidateDigest!==r.candidate_digest) {
        if (id) return shown.ok?conflict:shown
        continue
      }
      const {previewId,grantId,operation,expiresAt}=shown
      deadline=Math.min(deadline,expiresAt,Number(r.grantExpires))
      if (!id) { previews.push({previewId,grantId,operation,expiresAt}); continue }
      const stillValid=()=>agent?.current?.()!==false && identify(db,token)===actor && deadline>Date.now()
      if (!stillValid()) return denied
      if (!('approve' in d)) return result['grant.preview'].parse(shown)
      if (!('candidateDigest' in d) || d.candidateDigest!==shown.candidateDigest) return conflict
      const decision=d.approve?'approved':'denied'
      if (r.decision!=='pending' && r.decision!==decision) return conflict
      if (r.decision==='pending') {
        db.prepare('UPDATE agent_approvals SET decision=?,decided=? WHERE preview_id=?').run(decision,Date.now(),id)
        if (!d.approve) {
          db.prepare("UPDATE agent_calls SET state='cancelled',proposal=NULL WHERE call_id=?").run(r.callId!)
          db.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id=?").run(r.callId!)
          db.prepare('UPDATE revision_previews SET value_digest=NULL,expires=? WHERE id=?').run(cancelledAfterPreview,id)
        }
      }
      const answer=result['grant.decide'].parse({...ok,grantId})
      if (!stillValid()) return denied
      db.exec('COMMIT')
      return answer
    }
    if (id || name!=='grant.preview' || (previews.length && agent?.current?.()===false) ||
        identify(db,token)!==actor || deadline<=Date.now()) return denied
    return result['grant.preview'].parse({...ok,status:'pending',previews})
  } catch { return failure('unavailable') }
  finally { if (db.isTransaction) db.exec('ROLLBACK') }
}
