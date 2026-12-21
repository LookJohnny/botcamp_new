import { useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, KeyRound, LockKeyhole } from 'lucide-react'
import { call } from '../src/client.ts'
import { Brand, Workspace, type Session } from './Workspace.tsx'
import './style.css'

function Login({ enter, warning }: { enter: (session: Session) => void, warning: string }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('正在连接…')
  useEffect(() => {
    fetch('/api/v1/health').then(response => response.json()).then(body => {
      setStatus(body.ok && body.version === 1 ? '本地服务已连接' : '服务不可用')
    }).catch(() => setStatus('服务不可用'))
  }, [])
  async function login(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const token = value.trim()
    setBusy(true)
    const response = await call('session.info', {}, token)
    if (response.ok && (response.actor === 'a' || response.actor === 'b')) {
      const hex = (bytes: Uint8Array) => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('')
      const session = hex(crypto.getRandomValues(new Uint8Array(32)))
      const sessionDigest = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session))))
      const opened = await call('session.open', { sessionDigest }, token)
      if (opened.ok) { enter({ actor: response.actor, token: session }); return }
      setBusy(false)
      setError('无法建立会话，请重试。')
      return
    }
    setBusy(false)
    setError(response.ok ? '助手不能登录私人工作区。' :
        response.error === 'unavailable' ? '暂时无法连接本地服务，请重试。' : '登录码不正确，请检查当前站点的登录码。')
  }
  return <main className="welcome">
    <form onSubmit={login} className="login">
      <Brand />
      <h1>我的 Agent</h1>
      <p>在本机整理想法，随时找回私人稿件。</p>
      <label htmlFor="code">开发登录码</label>
      <div className="token"><KeyRound size={18} />
        <input id="code" type="password" autoComplete="off" placeholder="粘贴本机登录码" value={value}
          onChange={event => { setValue(event.target.value); setError('') }} />
      </div>
      {(error || warning) && <p role="alert">{error || warning}</p>}
      <button className="primary" disabled={busy || !value.trim()}>
        {busy ? '正在登录…' : '进入我的 Agent'}<ArrowRight size={18} />
      </button>
      <small>仅限开发体验。登录码位于站点目录的 a.token 或 b.token 文件中。</small>
    </form>
    <footer><LockKeyhole size={14} />{status}</footer>
  </main>
}

function App() {
  const [session, setSession] = useState<Session>()
  const [warning, setWarning] = useState('')
  useEffect(() => {
    const reset = () => {
      if (session) void call('session.logout', {}, session.token)
      setSession(undefined)
    }
    window.addEventListener('pagehide', reset)
    return () => window.removeEventListener('pagehide', reset)
  }, [session])
  return session ? <Workspace session={session} logout={() => {
    setWarning('')
    setSession(undefined)
    void call('session.logout', {}, session.token).then(result => {
      if (!result.ok && result.error === 'unavailable') setWarning('本机已退出，无法确认服务端注销。临时会话最长有效 24 小时。')
    })
  }} /> : <Login enter={setSession} warning={warning} />
}

createRoot(document.getElementById('root')!).render(<App />)
