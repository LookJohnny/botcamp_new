import { DeviceSettings } from './DeviceSettings.tsx'
import { useEffect, useRef, useState } from 'react'
import { Settings2, X } from 'lucide-react'
import { call } from '../src/client.ts'
import type { Success } from '../packages/contracts/index.ts'

export function agentError(reason: string) {
  if (reason === 'paused') return '本机已暂停派发。请机主在「助手设置」恢复派发，也可原样保存。'
  if (reason === 'unbound') return '本机已解绑。请机主在「助手设置」重新绑定后恢复派发。'
  if (reason === 'expired') return '执行租约已过期，结果未交付。请核对在途状态。'
  if (reason === 'disconnected') return '助手未连接。请在「助手设置」中检查授权，或使用原样保存、追加和逐字替换。'
  if (reason === 'unknown') return '无法确认助手是否已完成。请保留原请求核对结果，不要重新生成。'
}

export function AgentSettings({ token, logout }: { token: string, logout: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open,setOpen] = useState(false)
  const [info, setInfo] = useState<Success<'agent.info'>>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sequence = useRef(0)

  async function configure(enabled?: boolean) {
    const ticket = ++sequence.current
    setBusy(true)
    setError('')
    const result = enabled === undefined ? await call('agent.info', {}, token) :
      await call('agent.configure', enabled ? { enabled, agentId: info?.agentId } : { enabled }, token)
    if (ticket !== sequence.current) return
    setBusy(false)
    if (!result.ok) {
      if (result.error === 'unauthenticated') return logout()
      setInfo(undefined)
      setError('暂时无法确认助手状态，请刷新后核对。')
      return
    }
    setInfo(result)
    if (enabled !== undefined) window.dispatchEvent(new Event('agent-settings-changed'))
  }
  useEffect(() => {
    void configure()
    const refresh = () => { if (!dialog.current?.open) void configure() }
    window.addEventListener('agent-settings-changed', refresh)
    return () => {
      sequence.current++
      window.removeEventListener('agent-settings-changed', refresh)
    }
  }, [token])
  const state = !info ? busy ? '读取中' : '状态未知' : !info.available ? '未连接' : info.enabled ? '已启用' : '未授权'
  return <>
    <button className="agent-settings" aria-label="助手设置" onClick={() => {
      setOpen(true)
      dialog.current?.showModal()
      void configure()
    }}><Settings2 size={16}/>助手设置 · {state}</button>
    <dialog ref={dialog} onClose={()=>setOpen(false)} aria-label="助手设置" onCancel={event => { if (busy) event.preventDefault() }}>
      <div className="dialogtitle"><h2>助手设置</h2>
        <button aria-label="关闭设置" disabled={busy} onClick={() => dialog.current?.close()}><X size={19}/></button></div>
      {open && <DeviceSettings key={token} token={token} logout={logout}/>}
      <strong>Claude Code · {state}</strong>
      {info?.agentId && <small>本站助手标识 · {info.agentId.slice(0, 12)}</small>}
      <p>授权仅适用于当前账号，默认关闭。整理、续写、缩短、改写、提问和复核只发送本次指定的原文、要求和勾选的资料。请求选稿建议时会发送勾选任务的标题和最新版号。</p>
      <p>本机 Claude Code 通过站点配置的认证程序连接，不沿用普通登录。内容可能发送到云端并产生费用。请先核对认证来源、数据去向和计费，再授权。</p>
      <p>停用助手会撤销本账号授权和未交付的候选。停用后仍可原样保存、追加正文、逐字替换、定稿和查看历史。</p>
      {info && !info.available && <p role="status">本站缺少可用的 Claude Code 或认证程序。请检查站点启动配置。</p>}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button disabled={busy} onClick={() => void configure()}>刷新状态</button>
        {info && !info.enabled && <button disabled={busy} onClick={() => void configure(false)}>撤销此前授权</button>}
        {info?.enabled ? <button className="primary" disabled={busy} onClick={() => void configure(false)}>停用助手</button> :
          <button className="primary" disabled={busy || !info?.available || !info.agentId}
            onClick={() => void configure(true)}>授权并启用 Claude Code</button>}
      </div>
    </dialog>
  </>
}
