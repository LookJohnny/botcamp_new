import { claim, currentResult, runLeased, submit, type Lease, type Returned } from './lease.ts'
import { setTimeout as delay } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { failure, input, owners, result, version, type Actor, type RequestFor, type ResponseFor } from '../packages/contracts/index.ts'
import { callFor, hashJson, permission, recordCall, type AgentInput, type Candidate } from './agent.ts'
import { question, reservedEditKey, type Options } from './revision.ts'
import { checkOffer } from './approval.ts'
import { review } from './review.ts'
import { execute } from './service.ts'
import { digest, identify } from './site.ts'

type Action = 'task.choose'|'task.submit'|'task.review'|'task.continue'|'task.shorten'|'task.revise'
type Plan = { agent:true,owner:string,epoch:number,hash:string,context:AgentInput }
type Outcome = ResponseFor<Action>
type Attempt = { lease:Lease }
const ok = {version,ok:true} as const

type TargetRequest = Extract<RequestFor<'task.choose'>,{targets:unknown}>

// Request identifiers stay inside BotCamp. Only the owner-approved titles,
// current version numbers and the instruction cross the process boundary.
function directory(db:DatabaseSync, actor:Actor, request:TargetRequest) {
  if (!owners.some(owner=>owner===actor)) return failure('forbidden')
  const {instruction,targets,requestKey}=request
  if (new Set(targets.map(t=>t.taskId)).size!==targets.length) return failure('invalid')
  const current = db.prepare(`SELECT t.title,v.number,v.id FROM tasks t JOIN versions v ON v.task=t.id
    WHERE t.owner=? AND t.id=? ORDER BY v.number DESC LIMIT 1`)
  const rows = targets.map(target=>current.get(actor,target.taskId))
  if (rows.some(row=>!row)) return failure('forbidden')
  if (rows.some((row,i)=>row!.id!==targets[i]!.versionId)) return failure('stale')
  if (reservedEditKey(db,actor,requestKey,'choose') ||
    db.prepare('SELECT 1 FROM receipts WHERE actor=? AND request_key=?').get(actor,requestKey)) return failure('conflict')
  const tasks = rows.map(row=>({title:String(row!.title),latest:Number(row!.number)}))
  return {agent:true, owner:actor, epoch:0, hash:hashJson(['choose',instruction,targets.map(t=>[t.taskId,t.versionId])]),
    context:{operation:'choose',instruction,tasks}} satisfies Plan
}

// Every pass re-reads the same authorized source. A cached proposal is never
// itself proof of current access, principal, version or consent.
export async function assisted(db:DatabaseSync, token:string, name:Action, body:unknown, options:Options):Promise<Outcome> {
  const actor = identify(db,token)
  if (!actor) return failure('unauthenticated')
  const parsed = input[name].safeParse(body)
  if (!parsed.success) {
    const paths = parsed.error.issues.map(issue=>issue.path.join('.'))
    const selection = name==='task.revise' ? paths.every(p=>['excerpt','start','end'].includes(p)) :
      name==='task.review' && paths.includes('scope.excerpt') &&
      paths.every(p=>p==='scope.excerpt'||p==='focus') &&
      parsed.error.issues.every(issue=>issue.code==='too_small'||issue.code==='custom')
    return failure(selection ? 'reselect' : 'invalid')
  }
  const request = parsed.data
  if (!('requestKey' in request)) return failure('invalid')
  const {requestKey} = request
  const grantId = 'grantId' in request ? request.grantId : undefined
  // A version fixes its message and file. The live lookup also validates
  // both supplied IDs before reservation. A delegated grant fixes one key.
  const scope = !grantId && 'taskId' in request ?
    name==='task.continue' && 'baseVersionId' in request ? hashJson([request.taskId,request.baseVersionId,request.expectedLatestVersionId]) :
    name==='task.shorten' && 'versionId' in request ? hashJson([request.taskId,request.versionId,request.versionId]) : undefined
    : undefined
  const session = digest(token)
  const binding = scope ? session+':'+scope : session
  const authority = hashJson('materialIds' in request ?
    {grantId,draftGrantId:request.draftGrantId,sourceGrantIds:request.sourceGrantIds??[]} : {grantId})

  function inspect(identity:Actor, proposal?:Candidate) {
    if (name==='task.choose') return 'targets' in request ? directory(db,identity,request) : failure('invalid')
    if (name==='task.review') return review(db,identity,input[name].parse(body),true,proposal)
    if (name==='task.revise') return question(db,identity,input[name].parse(body))
    return execute(db,token,name,body,{plan:true,proposal:proposal && 'body' in proposal ? proposal : undefined})
  }

  function seal(value:unknown, write=false) {
    const response = result[name].parse(value)
    if (response.ok && identify(db,token)!==actor) throw Error('Session expired')
    db.exec(response.ok || write ? 'COMMIT' : 'ROLLBACK')
    return response
  }

  function step(identity:Actor, returned?:Returned, observedId?:unknown): Outcome|Attempt {
    db.exec('BEGIN IMMEDIATE')
    if (identify(db,token)!==identity) return seal(failure('unauthenticated'))
    const checked = inspect(identity)
    if (!('agent' in checked)) return seal(checked)
    const plan:Plan = checked
    const prior = callFor(db,identity,requestKey)
    if (observedId && prior?.call_id!==observedId) return seal(failure('unknown'))
    if (prior) {
      if (prior.operation!==plan.context.operation || prior.request_digest!==plan.hash ||
          prior.authority_digest!==authority || prior.context_digest!==hashJson(plan.context)) return seal(failure('conflict'))
      if (prior.owner!==plan.owner || prior.epoch!==plan.epoch ||
          (prior.session_digest!==binding && prior.session_digest!==session)) return seal(failure('forbidden'))
      if (returned && returned.id!==prior.call_id) return seal(failure('conflict'))
    }
    const draft = name==='task.continue' || name==='task.shorten'
    const phase = 'phase' in request ? request.phase : undefined
    const previewId = 'previewId' in request ? request.previewId : undefined
    if (draft) {
      if (!phase || (phase==='preview' && previewId) ||
          (phase==='confirm' && (!previewId || !prior)) || (previewId && previewId!==prior?.preview_id)) return seal(failure('clarify'))
      if (prior?.state==='cancelled' && prior.expires===-1) return seal(failure('stale'))
      // An owner's recorded refusal ends this exact delegated offer. A
      // cancelled call alone could also be the result of retiring consent.
      if (phase==='confirm' && previewId && grantId && prior?.state==='cancelled' &&
          prior.grant_id===grantId && db.prepare(`SELECT 1 FROM agent_approvals
            WHERE call_id=? AND preview_id=? AND decision='denied'`).get(prior.call_id!,previewId))
        return seal(failure('clarify'))
      if (phase==='cancel' && prior) {
        db.prepare("UPDATE agent_calls SET state='cancelled',proposal=NULL WHERE call_id=?").run(prior.call_id!)
        return seal({...ok,status:'cancelled'})
      }
    }
    const consent = permission(db,plan.owner,options.agent)
    // Consent is available again, but its predecessor has been retired.
    // Only a new explicit request may use it. A temporary outage below
    // keeps the same request key to avoid a second call.
    if (consent && prior && prior.generation!==consent.generation) {
      return seal(failure('stale'))
    }
    if (!consent || (prior && (prior.agent_id!==consent.id || prior.generation!==consent.generation))) {
      return seal(failure('disconnected'))
    }
    if (!prior) {
      if (returned) return seal(failure('forbidden'))
      const id = recordCall(db,identity,token,{requestKey,grantId,scope},plan,consent,authority)
      if (draft && phase==='cancel') {
        db.prepare("UPDATE agent_calls SET state='cancelled' WHERE call_id=?").run(id)
        return seal({...ok,status:'cancelled'})
      }
      // BEGIN IMMEDIATE serializes acceptance and confirmation. All other
      // matching calls already exist, regardless of when the CLI returns.
      // A cancelled call with a negative deadline is permanently displaced.
      if (scope) db.prepare(`UPDATE agent_calls SET state='cancelled',proposal=NULL,expires=-1
        WHERE owner=? AND actor=? AND operation=? AND grant_id IS NULL AND session_digest=?
          AND epoch=? AND agent_id=? AND generation=? AND request_digest<>?
          AND state IN ('processing','unknown','ready') AND receipt IS NULL`)
        .run(plan.owner,identity,plan.context.operation,binding,plan.epoch,consent.id,consent.generation,plan.hash)
      const lease = claim(db,id,token,identity,options.agent!,plan.context,()=>{
        const fresh = inspect(identity)
        return 'agent' in fresh && fresh.owner===plan.owner && fresh.epoch===plan.epoch &&
          fresh.hash===plan.hash && hashJson(fresh.context)===hashJson(plan.context)
      })
      if ('ok' in lease) return seal(lease)
      db.exec('COMMIT')
      return {lease}
    }
    if (prior.state==='cancelled' && db.prepare(`SELECT 1 FROM device_leases l
      JOIN device_events e ON e.call_id=l.call_id WHERE l.call_id=? AND e.event='discarded'
      AND (l.cancelled IS NOT NULL OR e.reason IN ('expired','paused','unbound','stale'))`).get(prior.call_id!))
      return seal(failure('stale'))
    if (prior.state==='cancelled' || prior.state==='failed') return seal(failure('clarify'))
    // Pre-scope owner drafts cannot prove whether a later instruction took
    // priority. Inspect already replayed any receipt. Only cancellation is
    // safe for an outstanding reservation without a binding to its source.
    if (scope && prior.session_digest===session) return seal(failure('stale'))
    if (returned) {
      if (prior.state!=='processing') return seal(failure('conflict'))
      const value = returned.value
      const invalid = !value || ('body' in value && 'body' in plan.context &&
          (value.body===plan.context.body || (plan.context.operation==='shorten' && value.body.length>=plan.context.body.length)))
      const refused = submit(db,returned,!invalid)
      if (refused) return seal(refused)
      if (invalid) {
        db.prepare('UPDATE agent_calls SET state=? WHERE call_id=?').run(returned.unknown?'unknown':'failed',returned.id)
        return seal(failure(returned.unknown?'unknown':'clarify'),true)
      }
      db.prepare(`UPDATE agent_calls SET state='ready',proposal=?,output_digest=?,citations=? WHERE call_id=?`)
        .run(JSON.stringify(value),hashJson(value),'citations' in value ? JSON.stringify(value.citations) : null,returned.id)
      // Persist the already obtained result before the delivery transaction.
      // A failed receipt can then be retried without another CLI execution.
      db.exec('COMMIT')
      return step(identity)
    }
    if (prior.state==='ready' && !currentResult(db,String(prior.call_id))) return seal(failure('stale'))
    if (prior.state==='unknown' || prior.state==='processing') return seal(failure('unknown'))
    if (prior.state!=='ready' || !prior.proposal) return seal(failure('unavailable'))
    const candidate:Candidate = JSON.parse(String(prior.proposal))
    if (prior.output_digest!==hashJson(candidate)) return seal(failure('unavailable'))
    if (plan.context.operation==='choose' && 'targets' in request && 'choices' in candidate) {
      const query = db.prepare('SELECT id FROM versions WHERE task=? AND number=?')
      const suggestions = []
      for (const choice of candidate.choices) {
        const target = request.targets[choice.index]
        if (!target) return seal(failure('clarify'))
        const row = query.get(target.taskId,choice.number)
        if (!row) return seal(failure('stale'))
        suggestions.push({...choice,taskId:target.taskId,versionId:row.id})
      }
      return seal({...ok,status:'choose',tasks:[],instruction:request.instruction,suggestions})
    }
    if (plan.context.operation==='ask' && 'answer' in candidate) return seal({...ok,status:'readonly',answer:candidate.answer})
    if (draft && 'body' in candidate) {
      if (!('instruction' in request && 'taskId' in request)) return seal(failure('invalid'))
      const base='baseVersionId' in request?request.baseVersionId:request.versionId
      const expected='expectedLatestVersionId' in request?request.expectedLatestVersionId:base
      const offer={base,expected,instruction:request.instruction,callId:String(prior.call_id)}
      if (phase==='preview') {
        const renew = !prior.preview_id || Number(prior.expires)<=Date.now()
        const id = renew ? randomUUID() : String(prior.preview_id)
        const expiresAt = renew ? Date.now()+300000 : Number(prior.expires)
        if (renew) db.prepare('UPDATE agent_calls SET preview_id=?,expires=? WHERE call_id=?').run(id,expiresAt,prior.call_id!)
        if (grantId) {
          const refused=checkOffer(db,{...offer,previewId:id,expires:expiresAt},options.agent,true)
          if (refused) return seal(refused)
        }
        return seal({...ok,status:'preview',previewId:id,expiresAt,...(!grantId && {body:candidate.body})})
      }
      if (phase!=='confirm' || !previewId || Number(prior.expires)<=Date.now()) return seal(failure('clarify'))
      if (grantId) {
        const held=checkOffer(db,{...offer,previewId,expires:Number(prior.expires)},options.agent,false)
        if (held) return seal(held)
      }
    }
    const completed = inspect(identity,candidate)
    if ('agent' in completed) return seal(failure('unavailable'))
    if (!completed.ok) return seal(completed)
    if (!('receiptId' in completed)) return seal(failure('unavailable'))
    db.prepare("UPDATE agent_calls SET state='completed',proposal=NULL,receipt=? WHERE call_id=?")
      .run(String(completed.receiptId),prior.call_id!)
    // A preview can expire during the receipt write. Roll back the whole
    // delivery while the originating reservation and decision are intact.
    if (draft && Number(prior.expires)<=Date.now()) return seal(failure('clarify'))
    return seal(completed)
  }

  try {
    const first = step(actor)
    if ('ok' in first) {
      // A peer may already be committing exactly this operation. Observe the
      // durable reservation without a transaction. Never dispatch from a wait.
      if (first.ok || first.error!=='unknown') return first
      const id = callFor(db,actor,requestKey)?.call_id
      if (!id) return first
      for (const ms of [10,20,40,80,160,320,320,320]) {
        const call = callFor(db,actor,requestKey)
        if (!call || call.call_id!==id) return first
        if (call.state!=='processing') break
        await delay(ms)
      }
      const latest = callFor(db,actor,requestKey)
      if (!latest || latest.call_id!==id) return first
      const observed = step(actor,undefined,id)
      return 'ok' in observed ? observed : first
    }
    return await runLeased<Outcome>(db,first.lease,returned=>{
      const ready = step(actor,returned)
      return 'ok' in ready ? ready : failure('unavailable')
    })
  } catch {
    if (db.isTransaction) db.exec('ROLLBACK')
    return failure('unavailable')
  }
}
