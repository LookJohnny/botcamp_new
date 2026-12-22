import { randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { failure, type Actor, type Failure } from '../packages/contracts/index.ts'
import { hashJson, permission, requestCandidate, type AgentInput, type Candidate } from './agent.ts'
import { currentDevice } from './device.ts'
import { localKey } from './binding.ts'
import type { NativeAgent } from './native.ts'
import { identify, digest } from './site.ts'
import { revisionAttempt } from './telemetry.ts'

export type Lease = {
  callId:string, device:string, generation:number, secret:string, credential:string,
  actor:Actor, token:string, binding:string, agent:NativeAgent, context:AgentInput, authorized:()=>boolean, retired?:Failure
}
export type Returned = {id:string, lease:Lease, value?:Candidate, unknown:boolean}
const lifetime = 6000

// Bind the exact reservation, not just its call ID. The owner, delegation,
// assistant consent and source epoch must not move underneath a live lease.
function reservation(db:DatabaseSync, callId:string) {
  return db.prepare(`SELECT owner,actor,request_key,operation,grant_id,request_digest,authority_digest,
    session_digest,epoch,agent_id,generation,context_digest FROM agent_calls
    WHERE call_id=? AND state='processing' AND receipt IS NULL`).get(callId)
}

function event(db:DatabaseSync, lease:Lease, stage:string, reason?:string) {
  db.prepare(`INSERT INTO device_events(device,generation,at,event,call_id,actor,reason)
    VALUES (?,?,?,?,?,?,?)`).run(lease.device,lease.generation,Date.now(),stage,lease.callId,lease.actor,reason??null)
}

// The caller has verified the complete business request under BEGIN IMMEDIATE.
// Commit this reservation before starting a child, even if its reply is lost.
export function claim(db:DatabaseSync, callId:string, token:string, actor:Actor,
  agent:NativeAgent, context:AgentInput, authorized:()=>boolean):Lease|Failure {
  const device = currentDevice(db)
  if (device.state!=='active') return failure(device.state)
  if (!device.credential || device.credential!==localKey(db,device.id)) return failure('disconnected')
  const call = reservation(db,callId)
  if (!call) return failure('forbidden')
  const secret = randomBytes(32).toString('hex')
  const lease = {callId,device:device.id,generation:device.generation,secret,
    credential:device.credential,actor,token,binding:hashJson(call),agent,context,authorized}
  const now = Date.now()
  db.prepare(`INSERT INTO device_leases(call_id,device,generation,token_digest,expires,claimed)
    VALUES(?,?,?,?,?,?)`).run(callId,lease.device,lease.generation,digest(secret),now+lifetime,now)
  const refused = check(db,lease)
  if (refused) return refused
  event(db,lease,'claim')
  return lease
}

// Re-run the originating operation's full authorization (including its
// sources) rather than treating an unexpired lease as a business grant.
function check(db:DatabaseSync, lease:Lease):Failure|undefined {
  const {callId,device,generation,secret,token,actor,agent,context} = lease
  if (lease.retired) return lease.retired
  if (identify(db,token)!==actor) return failure('unauthenticated')
  const current = currentDevice(db)
  if (current.state!=='active') return failure(current.state)
  if (device!==current.id || generation!==current.generation) return failure('stale')
  if (current.credential!==lease.credential || localKey(db,device)!==lease.credential) return failure('disconnected')
  const row = db.prepare(`SELECT expires,cancelled FROM device_leases
    WHERE call_id=? AND device=? AND generation=? AND token_digest=? AND ended IS NULL`)
    .get(callId,device,generation,digest(secret))
  const call = reservation(db,callId)
  if (!row || row.cancelled!==null || !call || call.actor!==actor || hashJson(call)!==lease.binding ||
      String(call.session_digest).split(':')[0]!==digest(token) || call.context_digest!==hashJson(context))
    return failure('forbidden')
  const consent = permission(db,String(call.owner),agent)
  if (!consent || consent.id!==call.agent_id || consent.generation!==call.generation) return failure('disconnected')
  if (!lease.authorized()) return failure('forbidden')
  if (Number(row.expires)<=Date.now()) return failure('expired')
}

function finish(db:DatabaseSync, lease:Lease, outcome:'submitted'|'discarded'|'unknown', reason?:string) {
  const changed = db.prepare(`UPDATE device_leases SET ended=?,outcome=? WHERE call_id=? AND token_digest=?
    AND device=? AND generation=? AND ended IS NULL`)
    .run(Date.now(),outcome,lease.callId,digest(lease.secret),lease.device,lease.generation).changes
  if (changed) {
    event(db,lease,outcome,reason)
    if (outcome==='discarded' && reason!=='no_result') {
      db.prepare(`UPDATE revision_previews SET value_digest=NULL,expires=-max(1,expires)
        WHERE value_digest IS NOT NULL AND (actor,request_key) IN
         (SELECT actor,request_key FROM revision_jobs WHERE call_id=? AND state='processing')`).run(lease.callId)
      db.prepare("UPDATE revision_jobs SET state='failed',replacement=NULL WHERE call_id=? AND state='processing'").run(lease.callId)
      db.prepare("UPDATE agent_calls SET state='cancelled',proposal=NULL WHERE call_id=? AND state='processing'").run(lease.callId)
    }
  }
  return !!changed
}

// Called inside the transaction which persists the result. A saved candidate
// is no longer a live lease. Its device generation is checked again on use.
export function submit(db:DatabaseSync, returned:Returned, valid:boolean) {
  const refused = check(db,returned.lease)
  if (refused) return refused
  if (!finish(db,returned.lease,returned.unknown?'unknown':valid?'submitted':'discarded',valid?undefined:'no_result'))
    return failure('forbidden')
}

export function currentResult(db:DatabaseSync, callId:string) {
  const row = db.prepare(`SELECT d.id,d.credential FROM device_leases l JOIN local_device d ON d.id=l.device
    AND d.generation=l.generation AND d.state='active'
    WHERE l.call_id=? AND l.outcome='submitted' AND l.cancelled IS NULL`).get(callId)
  return !!row && row.credential===localKey(db,String(row.id))
}

export async function runLeased<T extends {ok:boolean}>(db:DatabaseSync, lease:Lease,
  settle:(returned:Returned)=>T):Promise<T|Failure> {
  const attempt=revisionAttempt.getStore()
  const ended=attempt?.begin('lease')
  const { callId,agent,context } = lease
  const abort = new AbortController()
  let nextRenewal = Date.now()+2000
  let reason = 'unavailable'
  let timer:NodeJS.Timeout|undefined
  function heartbeat() {
    try {
      // Pause invalidates delivery but does not send a stop signal. Continue
      // to observe separate cancellation requests even for an old generation.
      const row = db.prepare('SELECT cancelled FROM device_leases WHERE call_id=?').get(callId)
      if (row?.cancelled) {
        clearInterval(timer)
        abort.abort()
        return
      }
      if (Date.now()<nextRenewal) return
      db.exec('BEGIN IMMEDIATE')
      let refused = check(db,lease)
      const now = Date.now()
      if (!refused && !db.prepare('UPDATE device_leases SET expires=? WHERE call_id=? AND expires>?')
        .run(now+lifetime,callId,now).changes) refused=failure('expired')
      if (refused) {
        lease.retired=refused
        event(db,lease,'renew-denied',refused.error)
        nextRenewal=Infinity
      } else {
        event(db,lease,'renew')
        nextRenewal=now+2000
      }
      db.exec('COMMIT')
    } catch { if (db.isTransaction) db.exec('ROLLBACK') }
  }
  try {
    // Serialize the final gate and synchronous spawn/stdin handoff against
    // pause. Never keep the lock while awaiting the child.
    const handedOff=attempt?.begin('handoff')
    db.exec('BEGIN IMMEDIATE')
    const refused = check(db,lease)
    if (refused) {
      handedOff?.(refused.error,true)
      reason=refused.error
      return refused
    }
    db.prepare('UPDATE device_leases SET launched=? WHERE call_id=?').run(Date.now(),callId)
    event(db,lease,'launch')
    const returned:Returned = {id:callId,lease,unknown:false}
    const executed=attempt?.executing()
    const running = requestCandidate(agent,context,{deviceId:lease.device,generation:lease.generation,signal:abort.signal})
      .then(value=>{returned.value=value;executed?.(value?'returned':'clarify')},
        ()=>{returned.unknown=true;executed?.('unknown',true)})
    db.exec('COMMIT')
    handedOff?.('ok')
    timer=setInterval(heartbeat,300)
    await running
    const response = settle(returned)
    if ('error' in response) reason=String(response.error)
    return response
  } finally {
    clearInterval(timer)
    if (db.isTransaction) db.exec('ROLLBACK')
    // Early authorization failures precede submit(). Record the observed
    // return without ever saving its body or manufacturing a business receipt.
    const row=db.prepare('SELECT ended,outcome FROM device_leases WHERE call_id=?').get(callId)
    if (row?.ended===null) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const discarded=finish(db,lease,'discarded',reason)
        db.exec('COMMIT')
        ended?.(discarded?'discarded':'unavailable',true)
      } finally { if (db.isTransaction) db.exec('ROLLBACK') }
    } else if (row?.outcome==='submitted') ended?.('submitted')
    else if (row?.outcome==='discarded') ended?.('discarded',true)
    else ended?.('unknown',true)
  }
}
