import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowUpRight, CheckCheck, FileText, History, LockKeyhole, LogOut,
  Menu, MessageSquareText, MountainSnow, Plus, ShieldCheck, Sparkles, X,
} from 'lucide-react'
import { call } from '../src/client.ts'
import type { Success } from '../packages/contracts/index.ts'

export type Session = { token: string, actor: 'a' | 'b' }

export function Brand() {
  return <div className="brand"><span><MountainSnow size={23} /></span>BotCamp</div>
}

type Draft = Success<'task.read'>
type Tasks = Success<'task.list'>['tasks']
const date = (time: number) => new Date(time).toLocaleString('zh-CN', {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
})

function Paper() {
  return <svg className="paper" viewBox="0 0 144 105" aria-hidden="true">
    <ellipse cx="72" cy="94" rx="50" ry="5" fill="#e9ebe2"/>
    <circle cx="99" cy="34" r="23" fill="#ffcd73"/>
    <g stroke="#236353" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M28 39L81 17L109 82L55 94Z" fill="#aad9bc"/>
      <path d="M45 15L88 20L105 41L98 92L36 85Z" fill="#fffef9"/>
      <path d="M88 20L85 39L105 41Z" fill="#d4ebdc"/>
      <path d="M55 43L75 45M53 54L89 59M52 65L77 68" strokeWidth="3"/>
      <path d="M85 73L111 43L119 50L93 80L81 85Z" fill="#ffaa53"/>
      <path d="M106 49L114 56M85 73L93 80" />
      <path d="M23 15V27M17 21H29M122 70V80M117 75H127" />
    </g>
  </svg>
}

function Delivery({ draft }: { draft: Draft }) {
  const revision = draft.history[0]
  function source() {
    const message = document.getElementById(revision.sourceId)
    message?.focus()
    message?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  return <section className="thread">
    <div className="timestamp">{date(draft.createdAt)}</div>
    <div className="message" id={draft.message.messageId} tabIndex={-1}
      aria-label="原始消息">{draft.message.text}</div>
    <div className="reply"><Sparkles size={17} />已根据你的原文整理成稿</div>
    <article data-task={draft.taskId} data-version={revision.versionId} data-receipt={draft.receiptId}>
      <div className="tags"><FileText size={19}/><span>V1</span><span>{revision.method}</span></div>
      <h2>{draft.title}</h2>
      <pre>{revision.body}</pre>
      <div className="cardfoot">
        <span><CheckCheck size={17}/>已保存</span>
        <button onClick={source}>查看原文<ArrowUpRight size={15}/></button>
      </div>
    </article>
    <details><summary>版本记录与回执</summary>
      <dl>{[['任务', draft.taskId], ['V1', revision.versionId], ['原文', revision.sourceId],
        ['回执', draft.receiptId]].map(([key, value]) =>
        <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    </details>
  </section>
}

export function Workspace({ session, logout }: { session: Session, logout: () => void }) {
  const { token, actor } = session
  const [tasks, setTasks] = useState<Tasks>([])
  const [draft, setDraft] = useState<Draft>()
  const [menu, setMenu] = useState(false)
  const [text, setText] = useState('')
  const [pending, setPending] = useState<{ key: string, original: string }>()
  const [submitting, setSubmitting] = useState(false)
  const [reading, setReading] = useState(true)
  const [error, setError] = useState('')
  const [historyError, setHistoryError] = useState('')
  const busy = reading || submitting

  async function refresh() {
    setReading(true)
    const response = await call('task.list', {}, token)
    setReading(false)
    if (response.ok) {
      setTasks(response.tasks)
      setHistoryError('')
    } else setHistoryError('任务列表加载失败')
  }
  useEffect(() => {
    void refresh()
    const desktop = window.matchMedia('(min-width: 761px)')
    const close = () => setMenu(false)
    desktop.addEventListener('change', close)
    return () => desktop.removeEventListener('change', close)
  }, [token])

  async function open(taskId: string) {
    setReading(true)
    const response = await call('task.read', { taskId }, token)
    setReading(false)
    if (!response.ok) {
      setHistoryError('无法打开任务，请重试')
      return
    }
    setHistoryError('')
    setDraft(response)
    setMenu(false)
  }

  async function organize(event: FormEvent) {
    event.preventDefault()
    if (!text.trim() || busy) return
    const requestKey = pending?.original === text ? pending.key : crypto.randomUUID()
    setPending({ key: requestKey, original: text })
    setSubmitting(true)
    setError('')
    const receipt = await call('task.submit', { text, requestKey, action: 'organize' }, token)
    const read = receipt.ok ? await call('task.read', { taskId: receipt.taskId }, token) : receipt
    setSubmitting(false)
    if (!receipt.ok || !read.ok || read.receiptId !== receipt.receiptId) {
      setError(read.ok || read.error === 'unavailable' ? '未能确认保存。请检查连接，用原文重试。' :
        read.error === 'invalid' ? '内容格式无效，请修改后再试。' :
        read.error === 'conflict' ? '请求内容冲突，请核对最近任务。' : '没有保存权限，请重新登录。')
      return
    }
    const { taskId, title, createdAt } = read
    setTasks(current => [{ taskId, title, createdAt }, ...current.filter(task => task.taskId !== taskId)])
    setDraft(read)
    setText('')
    setPending(undefined)
  }
  const label = actor === 'a' ? '甲' : '乙'
  return <div className="workspace" onKeyDown={event => { if (event.key === 'Escape') setMenu(false) }}>
    {menu && <button className="shade" aria-label="收起任务列表" onClick={() => setMenu(false)} />}
    <aside className={menu ? 'open' : ''}>
      <div className="sidehead"><Brand/><button className="mobile" aria-label="关闭任务列表"
        onClick={() => setMenu(false)}><X size={19}/></button></div>
      <button className="new" disabled={busy} onClick={() => { setDraft(undefined); setMenu(false) }}>
        <Plus size={18}/>新私聊
      </button>
      <div className="recent"><History size={16}/>最近在做</div>
      <nav aria-label="最近在做">
        {historyError && <button disabled={busy} className="historyError" onClick={refresh}>{historyError} · 刷新</button>}
        {!tasks.length && !historyError && <small>{reading ? '正在加载…' : '还没有私人稿件'}</small>}
        {tasks.map(task => <button key={task.taskId} disabled={busy} onClick={() => open(task.taskId)}
          aria-current={draft?.taskId === task.taskId ? 'page' : undefined}>
          <FileText size={17}/><span><strong>{task.title}</strong><small>{date(task.createdAt)}</small></span>
        </button>)}
      </nav>
      <div className="profile">
        <span className="avatar">{label}</span>
        <div>本人{label}<small>本机开发身份</small></div>
        <button onClick={logout} aria-label="退出登录" title="退出登录"><LogOut size={18}/></button>
      </div>
    </aside>
    <main className="room" inert={menu}>
      <header>
        <button className="mobile" onClick={() => setMenu(true)} aria-label="打开任务列表"><Menu size={20}/></button>
        <MessageSquareText className="chatIcon" size={19}/><h1>我的 Agent</h1>
        <span><LockKeyhole size={14}/>私人空间</span>
      </header>
      {draft ? <Delivery key={draft.taskId} draft={draft} /> :
        <section className="compose">
          <Paper/>
          <h2>今天想整理什么？</h2>
          <p>写下想法，按行整理成私人稿件。</p>
          <form onSubmit={organize}>
            <textarea aria-label="私聊内容" value={text} maxLength={8000} disabled={submitting}
              placeholder={'例如：明天确认主题\n　　　周三完成提纲'} onChange={event => {
                setText(event.target.value)
                setError('')
              }}/>
            <div className="tools">
              <span><Sparkles size={16}/>本地规则整理</span>
              <button className="primary" disabled={busy || !text.trim()}>
                {submitting ? '正在整理…' : error ? '重试整理' : '整理成稿'}<ArrowUpRight size={18}/>
              </button>
            </div>
          </form>
          {error && <p role="alert">{error}</p>}
          <footer><ShieldCheck size={15}/>仅保存在本机，不会对外发送</footer>
        </section>}
    </main>
  </div>
}
