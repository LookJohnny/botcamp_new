import { useEffect, useRef, useState } from 'react'
import { Monitor, Pause, Play } from 'lucide-react'
import type { RequestFor, Success } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'

type Control = RequestFor<'device.control'>
type Device = Success<'device.status'>
const stateLabel = { active:'可以派发', paused:'已暂停新派发', unbound:'已解除绑定' }
const outcome = { submitted:'结果已提交，交付以业务回执为准', discarded:'未交付', unknown:'结果待核对' }
const clock = (ms:number)=>new Date(ms).toLocaleTimeString('zh-CN',{hour12:false})

export function DeviceSettings({token,logout}:{token:string,logout:()=>void}) {
  const [device,setDevice] = useState<Device>()
  const [error,setError] = useState('')
  const [pending,setPending] = useState<Control>()
  const [busy,setBusy] = useState(false)
  const [other,setOther] = useState(false)
  const [unbind,setUnbind] = useState<number>()
  const sequence = useRef(0)
  const writing = useRef(false)

  async function refresh() {
    if (writing.current) return
    const ticket = ++sequence.current
    const fresh = await call('device.status',{},token)
    if (ticket!==sequence.current) return
    if (!fresh.ok) {
      if (fresh.error==='unauthenticated') return logout()
      setDevice(undefined)
      if (fresh.error==='forbidden') return setOther(true)
      return setError('设备状态暂时无法核实，请刷新。')
    }
    setDevice(fresh)
    setError(previous=>previous==='设备状态暂时无法核实，请刷新。'?'':previous)
  }
  useEffect(()=>{
    void refresh()
    const timer = window.setInterval(()=>void refresh(),1200)
    return ()=>{ sequence.current++; window.clearInterval(timer) }
  },[token])

  async function send(request:Control) {
    if (writing.current) return
    const ticket = ++sequence.current
    writing.current=true
    setBusy(true)
    setUnbind(undefined)
    setError('')
    const response = await call('device.control',request,token)
    if (ticket!==sequence.current) return
    writing.current=false
    setBusy(false)
    if (!response.ok && response.error==='unauthenticated') return logout()
    if (!response.ok && response.error==='unavailable') {
      setPending(request)
      setError('未收到控制回执，请用原请求核对。')
    } else {
      setPending(undefined)
      if (!response.ok) setError('本次操作未受理，请核对最新设备和在途状态。')
      else setDevice(old=>old && request.action!=='cancel' && old.generation===request.expectedGeneration ?
        {...old,...response,confirmedAt:null} : old)
    }
    await refresh()
  }

  if (other) return <small>本机派发由机主控制。</small>
  const retry = <button disabled={busy} onClick={()=>{setError('');void refresh()}}>刷新设备状态</button>
  if (!device) return <div>{error || '正在读取本机状态…'}{retry}</div>
  const {deviceId,generation,state,inFlight,confirmedAt} = device
  const ref = ()=>({deviceId,expectedGeneration:generation,requestKey:crypto.randomUUID()})
  const locked = busy || !!pending
  return <section className="device" aria-label="本机设备">
    <div className="device-heading"><strong><Monitor size={17}/>本机设备</strong>
      <small>第 {generation} 代 · {deviceId.slice(0,8)}</small></div>
    <div aria-live="polite">
      <b>{stateLabel[state]}</b>
      {generation>1 && <small>站点已受理 · {clock(device.acceptedAt)}</small>}
      {state!=='unbound' && <small>{confirmedAt ? '设备已确认 · '+clock(confirmedAt) : '等待设备确认'}</small>}
    </div>
    <small>{state==='unbound'?'旧凭据和租约已失效。重新绑定后，仍需机主恢复派发。':'暂停对本站所有账号生效。在途程序可能继续运行，旧代次的未交付结果将失效。'}</small>
    <div className="actions">
      {state==='unbound' ? <button className="primary" disabled={locked}
        onClick={()=>void send({...ref(),action:'bind'})}>重新绑定本机并保持暂停</button> :
        <button className="primary" disabled={locked} onClick={()=>void send({...ref(),action:state==='active'?'pause':'resume'})}>
          {state==='active'?<><Pause size={16}/>暂停本机</>:<><Play size={16}/>恢复派发</>}</button>}
      {retry}
      {state!=='unbound' && unbind!==generation && <button disabled={locked} onClick={()=>setUnbind(generation)}>解除绑定</button>}
    </div>
    {unbind===generation && state!=='unbound' && <div>
      <p>解除本站绑定后，旧凭据和租约立即失效。不会解除其他客户端的配对。</p>
      <button disabled={locked} onClick={()=>setUnbind(undefined)}>保留绑定</button>
      <button disabled={locked} onClick={()=>void send({...ref(),action:'unbind'})}>确认解绑</button>
    </div>}
    <div className="device-work">
      <strong>在途 {inFlight} 项</strong>
      {device.uncertain>0 && <small>{device.uncertain} 项租约已过期，执行状态待核实。</small>}
      {device.calls.map(job=><div key={job.callId} className="actions">
        <small>第 {job.generation} 代 · {clock(job.startedAt)} · {job.callId.slice(0,6)}{job.expired?' · 租约已过期':''}</small>
        {job.cancelRequested ? <small>已请求取消，等待执行端返回</small> :
          !job.bound ? <small>原绑定已失效，等待执行端返回</small> : <button disabled={locked}
            onClick={()=>void send({...ref(),action:'cancel',callId:job.callId})}>取消在途工作</button>}
      </div>)}
      {inFlight>device.calls.length && <small>仅列出前 {device.calls.length} 项，当前绑定未取消的在前。</small>}
      {device.latest && <small>最近返回 · 第 {device.latest.generation} 代 · {clock(device.latest.endedAt)} · {outcome[device.latest.outcome]}</small>}
    </div>
    {error && <p role="alert">{error}</p>}
    {pending && <button disabled={busy} onClick={()=>void send(pending)}>核对原请求</button>}
  </section>
}
