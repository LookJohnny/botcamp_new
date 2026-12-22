import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { failure, input, result, version, type RequestFor, type ResponseFor } from '../packages/contracts/index.ts'
import { localKey, provision } from './binding.ts'
import { digest, identify } from './site.ts'

type Action = 'device.control'|'device.status'
type Device = {
  id:string, owner:string, credential:string|null, generation:number,
  state:'active'|'paused'|'unbound', accepted:number, confirmed:number|null
}

export function currentDevice(db:DatabaseSync) {
  const row = db.prepare('SELECT * FROM local_device WHERE singleton=1').get()
  if (!row) throw Error('Missing device')
  return row as Device
}

function status(db:DatabaseSync, device:Device) {
  const now = Date.now()
  const { id:deviceId,state,generation,accepted:acceptedAt,confirmed:confirmedAt } = device
  const summary = db.prepare(`SELECT count(*) inFlight, count(cancelled) cancelled,
    count(*) FILTER (WHERE expires<=?) uncertain FROM device_leases WHERE ended IS NULL`).get(now)!
  const calls = db.prepare(`SELECT call_id callId,device,generation,claimed startedAt,cancelled,expires
    FROM device_leases WHERE ended IS NULL ORDER BY device<>?,cancelled IS NOT NULL,claimed LIMIT 50`).all(deviceId)
    .map(({cancelled,expires,device,...row})=>({...row,cancelRequested:cancelled!==null,expired:Number(expires)<=now,
      bound:state!=='unbound' && device===deviceId}))
  const latest = db.prepare(`SELECT generation,ended endedAt,outcome FROM device_leases
    WHERE ended IS NOT NULL AND launched IS NOT NULL ORDER BY ended DESC,rowid DESC LIMIT 1`).get() ?? null
  return { version,ok:true,deviceId,state,generation,acceptedAt,confirmedAt,...summary,calls,latest }
}

function control(db:DatabaseSync, device:Device, request:RequestFor<'device.control'>) {
  const {action,requestKey,deviceId,expectedGeneration} = request
  const hash = digest(JSON.stringify(request))
  const prior = db.prepare('SELECT * FROM device_events WHERE request_key=?').get(requestKey)
  if (prior) {
    if (prior.actor!==device.owner || prior.request_digest!==hash) return failure('conflict')
    return { version,ok:true,deviceId:prior.device,generation:prior.generation,state:prior.state,
      acceptedAt:prior.at,receiptId:prior.receipt,action }
  }
  if (deviceId!==device.id || device.generation!==expectedGeneration) return failure('stale')
  const acceptedAt = Date.now()
  const receiptId = randomUUID()
  let callId = null
  if (action==='cancel') {
    callId = request.callId
    if (device.state==='unbound' || !db.prepare(`UPDATE device_leases SET cancelled=?
      WHERE call_id=? AND device=? AND cancelled IS NULL AND ended IS NULL`)
      .run(acceptedAt,callId,deviceId).changes) return failure('stale')
  } else {
    if (action==='bind') {
      if (device.state!=='unbound') return failure('conflict')
      Object.assign(device,provision(db))
      // Binding does not restore dispatch. Resume is a separate owner decision.
      device.state='paused'
    } else if (action==='unbind') {
      if (device.state==='unbound') return failure('conflict')
      device.state='unbound'
      device.credential=null
    } else {
      if (device.state!==(action==='pause'?'active':'paused')) return failure('conflict')
      if (action==='resume' && localKey(db,device.id)!==device.credential) return failure('disconnected')
      device.state=action==='pause'?'paused':'active'
    }
    device.generation++
    db.prepare(`UPDATE local_device SET id=?,credential=?,generation=?,state=?,accepted=?,confirmed=NULL
      WHERE singleton=1`).run(device.id,device.credential,device.generation,device.state,acceptedAt)
  }
  db.prepare(`INSERT INTO device_events(device,generation,at,event,call_id,actor,request_key,request_digest,receipt,state)
    VALUES(?,?,?,?,?,?,?,?,?,?)`).run(device.id,device.generation,acceptedAt,action,callId,
      device.owner,requestKey,hash,receiptId,device.state)
  return { version,ok:true,deviceId:device.id,generation:device.generation,state:device.state,acceptedAt,receiptId,action }
}

export function deviceRequest(db:DatabaseSync, token:string, name:Action, body:unknown):ResponseFor<Action> {
  try {
    const before = name==='device.status' ? db.prepare('PRAGMA data_version').get()!.data_version : undefined
    db.exec(name==='device.control'?'BEGIN IMMEDIATE':'BEGIN')
    const actor = identify(db,token)
    if (!actor) return failure('unauthenticated')
    const device = currentDevice(db)
    if (actor!==device.owner) return failure('forbidden')
    let response:ResponseFor<Action>
    if (name==='device.control') {
      const parsed = input[name].safeParse(body)
      if (!parsed.success) return failure('invalid')
      response=result[name].parse(control(db,device,parsed.data))
    } else {
      if (!input[name].safeParse(body).success) return failure('invalid')
      response=result[name].parse(status(db,device))
    }
    if (identify(db,token)!==actor) return failure('unauthenticated')
    if (response.ok) db.exec('COMMIT')
    if (before!==undefined && db.prepare('PRAGMA data_version').get()!.data_version!==before &&
        identify(db,token)!==actor) return failure('unauthenticated')
    return response
  } catch { return failure('unavailable') }
  finally { if (db.isTransaction) db.exec('ROLLBACK') }
}

// Private execution boundary. The UI cannot submit a confirmation. A stale
// receipt cannot cross an intervening pause, resume or replacement binding.
export function acknowledge(db:DatabaseSync, reply:{deviceId:string,generation:number,state:string}, credential:string) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const now = Date.now()
    if (db.prepare(`UPDATE local_device SET confirmed=? WHERE id=? AND generation=? AND state=?
        AND credential=? AND confirmed IS NULL`).run(now,reply.deviceId,reply.generation,reply.state,credential).changes) {
      db.prepare(`INSERT INTO device_events(device,generation,at,event,state) VALUES(?,?,?,'confirmed',?)`)
        .run(reply.deviceId,reply.generation,now,reply.state)
    }
    db.exec('COMMIT')
  } finally { if (db.isTransaction) db.exec('ROLLBACK') }
}
