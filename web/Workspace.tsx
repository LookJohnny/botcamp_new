import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUpRight, CheckCheck, FileText, History, LockKeyhole, LogOut,
  Menu, MessageSquareText, MountainSnow, Plus, ShieldCheck, Sparkles, X,
} from 'lucide-react'
import { DownloadDraft, DraftCommand } from './DraftActions.tsx'
import { SelectionReply, verifiedRevision, type ReplyProps } from './SelectionReply.tsx'
import { call } from '../src/client.ts'
import { ReviewDetail, type Access } from './Review.tsx'
import { AgentSettings, agentError } from './AgentSettings.tsx'
import { Compare } from './Compare.tsx'
import { CandidateApproval } from './CandidateApproval.tsx'
import { EditDialog, date, type Action, type Draft } from './EditDialog.tsx'
import type { Success } from '../packages/contracts/index.ts'

export type Session = { token: string, actor: 'a' | 'b' }

export function Brand() {
  return <div className="brand"><span><MountainSnow size={23} /></span>BotCamp</div>
}

type Listing = Success<'task.list'>
const signature = (actor: string) => actor === 'a' ? '本人甲' : actor === 'b' ? '本人乙' : '受托助手 ' + actor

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

function Delivery({ draft, initial, edit, back, notice, logout, suggested, ...replyProps }: ReplyProps & Access & {
  reviewed: () => void, draft: Draft, initial?: string, suggested?: string, edit: (action: Action) => void, back: () => void, notice: string
}) {
  // A background receipt can advance the head while this version is being edited.
  const [active, setActive] = useState(initial ?? draft.history.at(-1)?.versionId)
  const revision = draft.history.find(entry => entry.versionId === active) ?? draft.history.at(-1)!
  const latest = draft.history.at(-1)!
  const final = draft.personalFinal
  const first = !('baseVersionId' in revision)
  const file = draft.files.find(f => f.versionId === revision.versionId)
  if (!file) return <section className="thread">
    <button onClick={back}>← 返回私聊</button>
    <p role="alert">这版正文文件不可用，请重新选择稿件。</p>
    {draft.history.filter(v => draft.files.some(f => f.versionId === v.versionId)).map(v =>
      <button key={v.versionId} onClick={() => setActive(v.versionId)}>查看 V{v.number}</button>)}
  </section>
  const selection = first ? undefined : revision.selection
  const changed = first ? undefined : revision.continuation
  const expected = draft.history.find(v => v.versionId === (selection ?? changed)?.expectedLatestVersionId)
  const sourceText = first ? draft.message.text : revision.instruction
  const receipt = first ? draft.receiptId : revision.receiptId
  const author = first ? draft.author : revision.author
  const base = first ? undefined : draft.history.find(v => v.versionId === revision.baseVersionId)
  const source = draft.discussion.find(message => message.messageId === revision.sourceId)
  function focusSource() {
    const message = document.getElementById(revision.sourceId)
    message?.focus()
    message?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  return <section className="thread">
    <div className="back"><button onClick={back}>← 返回私聊</button>
      <button onClick={() => edit({ kind: 'note', text: '', draft })}>补充文字资料</button>
    </div>
    {final && final.versionId !== latest.versionId && <div className="version-summary">
      <button onClick={() => setActive(latest.versionId)}>最新 V{latest.number}</button>
      <button onClick={() => setActive(final.versionId)}><CheckCheck size={15}/>个人定稿 V{final.number}</button>
    </div>}
    {notice && <p role="status">{notice}</p>}
    <div className="timestamp">{date(first ? draft.createdAt : revision.createdAt)}</div>
    <div className="message" id={revision.sourceId} tabIndex={-1} aria-label="原始消息">{sourceText}</div>
    <div className="meta">{signature(author)} · {first ? '原文' : selection || changed ? '改稿要求' : '续写要求'}
      {source ? <button onClick={() => edit({ kind: 'move', message: source })}>纠正归类</button> : ' · 已归入其他任务'}
    </div>
    <div className="reply"><Sparkles size={17} />{revision.method === '历史快照' || !receipt ? '历史稿件' : first ? revision.method === '原样保存' ? '已原样保存' : '已根据你的原文整理成稿' :
      '基于 V' + base?.number + (changed ? revision.method === '改写结尾' ? ' 改写结尾' : ' 续写稿件' : selection ? ' 只改选中处' : revision.method === '本地缩短' || revision.method === '助手缩短' ? ' 缩短文稿' : ' 追加文字')}</div>
    <article data-task={draft.taskId} data-version={revision.versionId} data-receipt={receipt}>
      <div className="tags"><FileText size={19}/><span>V{revision.number}</span>
        {revision === latest && <strong>最新</strong>}
        {revision.versionId === final?.versionId && <span className="chosen"><CheckCheck size={14}/>已定稿</span>}
        <span>{receipt ? revision.method : '历史快照'}</span><span>{file.filename}</span></div>
      <h2>{draft.title}</h2>
      <SelectionReply logout={logout} draft={draft} revision={revision} {...replyProps}/>
      {file.note && <small className="file-note">附注 · {file.note}</small>}
      <div className="cardfoot">
        <span><CheckCheck size={17}/>已保存</span>
        <DownloadDraft key={revision.versionId} token={replyProps.token} taskId={draft.taskId} file={file} body={revision.body}/>
        <button onClick={focusSource}>查看原文<ArrowUpRight size={15}/></button>
        <button onClick={() => edit(draft.continuationPaused
          ? { kind: 'append', instruction: '', addition: '', draft, versionId: revision.versionId }
          : { kind: 'whole', instruction: revision.versionId === initial ? suggested ?? '' : '', draft, versionId: revision.versionId })}>
          {draft.continuationPaused ? '追加正文' : '继续修改'}
        </button>
        <Compare logout={logout} key={'compare-' + revision.versionId} draft={draft} token={replyProps.token} selected={revision.versionId}/>
      </div>
    </article>
    <div className="versions" aria-label="各版稿件">{draft.history.map(v =>
      <button key={v.versionId} aria-label={'查看 V' + v.number} aria-pressed={revision.versionId === v.versionId}
        onClick={() => { setActive(v.versionId); document.querySelector('.room')?.scrollTo(0, 0) }}>查看 V{v.number}
        {v === latest && <strong>最新</strong>}
        {final?.versionId === v.versionId && <span className="chosen">已定稿</span>}
      </button>)}</div>
    <DraftCommand key={revision.versionId} draft={draft} displayed={revision.versionId} edit={edit} logout={logout} {...replyProps}
      saved={(read, message, id) => { setActive(id); replyProps.saved(read, message, id) }}/>
    <CandidateApproval key={revision.versionId + latest.versionId} draft={draft} token={replyProps.token} logout={logout}/>
    <details><summary>版本记录与回执</summary>
      <dl>{[['任务', draft.taskId], ['V' + revision.number, revision.versionId], ['原文', revision.sourceId],
        ['署名', signature(author)], ['底稿', base && 'V' + base.number + ' · ' + base.versionId], ['正文', file.fileId], ['附注', file.noteId],
        ['选区', selection && '[' + selection.start + ', ' + selection.end + ') · ' + selection.excerpt],
        ['当时最新', expected && 'V' + expected.number + ' · ' + expected.versionId], ['回复', (selection ?? changed)?.replyId], ['回执', receipt]].map(([key, value]) => value &&
        <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    </details>
    <h3>任务讨论</h3>
    {!draft.discussion.length && <p>当前没有归入这项任务的消息。</p>}
    {draft.discussion.map(message => <div className="note" key={message.messageId}>
      <small>{signature(message.author)} · {date(message.createdAt)} · {message.number ? 'V' + message.number + ' 来源' : message.kind === 'finalize' ? '个人定稿' : message.kind === 'reply' ? '助手回复' : '文字资料'}</small>
      <div>{message.text}</div>
      {message.addition && <small>追加正文 · {message.addition}</small>}
      {message !== source && <button onClick={() => edit({ kind: 'move', message })}>纠正归类</button>}
    </div>)}
  </section>
}

export function Workspace({ session, logout }: { session: Session, logout: () => void }) {
  const { token, actor } = session
  const [directory, setDirectory] = useState<Listing>()
  const [chat, setChat] = useState<Success<'chat.list'>>()
  const [chatReview, setChatReview] = useState<string>()
  const [draft, setDraft] = useState<Draft>()
  const [initial, setInitial] = useState<string>()
  const [suggested, setSuggested] = useState<string>()
  const choiceKeys = useRef(new Map<string, string>())
  const [visit, setVisit] = useState(0)
  const [action, setAction] = useState<Action>()
  const [menu, setMenu] = useState(false)
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [pending, setPending] = useState<{ key: string, original: string, action: 'organize' | 'save' }>()
  const [submitting, setSubmitting] = useState(false)
  const [reading, setReading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [retirements, setRetirements] = useState<{ key: string, taskId: string, text: string, waiting: boolean, receipt?: string }[]>([])
  const stream = useRef<HTMLDivElement>(null)
  const position = useRef<number | undefined>(undefined)
  const prependHeight = useRef(0)
  const busy = reading || submitting
  const generation = useRef(0)
  const visitGeneration = generation.current
  const activeVisit = useRef({ visit, taskId: draft?.taskId })
  useLayoutEffect(() => { activeVisit.current = { visit, taskId: draft?.taskId } }, [visit, draft?.taskId])

  // Feedback follows the original request across task navigation. It never
  // replaces a new selection, the chat composer or a different session.
  const retired: ReplyProps['retired'] = async (request, response, explicit) => {
    if (generation.current !== visitGeneration) return
    if (response && !response.ok && response.error === 'unauthenticated') return logout()
    const { taskId, requestKey: key } = request
    function lostAccess() {
      if (activeVisit.current.visit === visit && activeVisit.current.taskId === taskId) return denied('revise')
      setRetirements(rows => rows.filter(row => row.key !== key))
    }
    if (response && !response.ok && response.error === 'forbidden') return lostAccess()
    const waiting = !!response && !response.ok && response.error === 'unavailable'
    const cancelled = response?.ok && response.status === 'cancelled'
    let receipt: string | undefined
    let readbackLost = false, inconsistent = false
    if (response?.ok && response.status === 'completed' && response.taskId === taskId && response.requestKey === key) {
      const read = await call('task.read', { taskId }, token)
      if (generation.current !== visitGeneration) return
      if (!read.ok && read.error === 'unauthenticated') return logout()
      if (!read.ok && read.error === 'forbidden') return lostAccess()
      readbackLost = !read.ok && read.error === 'unavailable'
      if (read.ok && verifiedRevision(read,request,response)) {
        receipt = response.receiptId
        setDraft(current => current?.taskId === taskId && current.history.at(-1)?.versionId === request.expectedLatestVersionId
          ? read : current)
        void refresh()
      } else if (read.ok) inconsistent = true
    }
    const text = waiting ? '已关闭预览，暂未能确认取消。恢复网络后将重试取消。' :
      cancelled ? '预览已取消。' :
      inconsistent ? '改稿已完成，无法取消。读取的版本与原请求不符，请重开任务核对。' :
      readbackLost ? '改稿已完成，无法取消。暂时无法读取新版，请重开任务核对版本和回执。' :
      receipt && response?.ok && response.status === 'completed'
        ? '改稿已完成，无法取消。已保存为 V' + response.resultRevision + '，回执 ' + receipt.slice(0, 8) + '。'
        : '无法确认取消结果，请重开任务核对。'
    setRetirements(rows => {
      if (cancelled && !explicit && !rows.some(row => row.key === key)) return rows
      return [{ key, taskId, text, waiting, receipt }, ...rows.filter(row => row.key !== key)]
    })
  }

  function denied(origin: 'review' | 'open' | 'revise' = 'review') {
    generation.current++
    setRetirements([])
    choiceKeys.current.clear()
    setSuggested(undefined)
    setAction(undefined)
    setChatReview(undefined)
    setChat(undefined)
    setDraft(undefined)
    setDirectory(undefined)
    setMenu(false)
    setReading(false)
    setSubmitting(false)
    if (origin === 'review') {
      setText('')
      setTitle('')
      setPending(undefined)
    }
    setError(origin === 'open' ? '没有打开该任务的权限，请刷新任务列表。' :
      origin === 'revise' ? '权限不足，无法确认改稿结果。请刷新任务列表。' :
      '权限不足，无法核实。请刷新任务列表，重新选择获准的内容。')
    setHistoryError('请重新读取任务列表')
  }

  async function refresh(cursor?: Listing['next']) {
    const started = generation.current
    setReading(true)
    const [response, messages] = await Promise.all([call('task.list', cursor ? { cursor, limit: 20 } : {}, token),
      cursor ? undefined : call('chat.list', {}, token)])
    if (started !== generation.current) return
    if ((!response.ok && response.error === 'unauthenticated') ||
        (messages && !messages.ok && messages.error === 'unauthenticated')) return logout()
    if (response.ok) setDirectory(current => ({ ...response,
      tasks: [...(cursor ? current?.tasks ?? [] : []), ...response.tasks] }))
    if (messages?.ok) setChat(messages)
    setHistoryError(!response.ok || (messages && !messages.ok) ? '任务列表加载失败' : '')
    setReading(false)
  }

  useEffect(() => {
    void refresh()
    const desktop = window.matchMedia('(min-width: 761px)')
    const close = () => setMenu(false)
    desktop.addEventListener('change', close)
    return () => { generation.current++; desktop.removeEventListener('change', close) }
  }, [token])

  useLayoutEffect(() => {
    const el = stream.current
    if (!el || draft) return
    el.scrollTop = prependHeight.current ? el.scrollHeight - prependHeight.current : position.current ?? el.scrollHeight
    prependHeight.current = 0
  }, [chat, draft])

  async function earlier() {
    if (!chat?.next || !stream.current) return
    setReading(true)
    const started = generation.current
    const page = await call('chat.list', { before: chat.next }, token)
    if (started !== generation.current || !stream.current) return
    if (!page.ok && page.error === 'unauthenticated') return logout()
    setReading(false)
    if (!page.ok) { setError('未能读取更早消息，请重试。'); return }
    prependHeight.current = stream.current.scrollHeight - stream.current.scrollTop
    setChat({ ...page, messages: [...chat.messages, ...page.messages] })
    setError('')
  }

  function show(read: Draft, message = '', versionId?: string, instruction?: string) {
    setSuggested(instruction)
    if (!draft) position.current = stream.current?.scrollTop
    setChatReview(undefined)
    setNotice(message)
    setInitial(versionId)
    setDraft(read)
    setMenu(false)
    document.querySelector('.room')?.scrollTo(0, 0)
  }

  async function open(taskId: string, versionId?: string, sourceId?: string) {
    setReading(true)
    const started = generation.current
    const response = await call('task.read', { taskId }, token)
    if (started !== generation.current) return
    if (!response.ok && response.error === 'unauthenticated') return logout()
    if (!response.ok && response.error === 'forbidden') return denied('open')
    setReading(false)
    if (!response.ok) {
      if (menu) setHistoryError('无法打开任务，请重试')
      else setError('无法打开任务，请重试')
      return
    }
    setHistoryError('')
    setError('')
    if (sourceId) {
      const sources = response.history.filter(v => v.sourceId === sourceId)
      setAction({ kind: 'whole', draft: response, sourceId,
        versionId: sources.length === 1 && sources[0]!.versionId === versionId ? versionId : undefined, instruction: text })
    } else {
      // Reopening the current task must also discard any visible conclusion.
      setVisit(n => n + 1)
      show(response, '', versionId)
    }
  }

  function delivered(read: Draft, message: string, versionId?: string) {
    if (!draft && action?.kind !== 'move') {
      if (!(action?.kind === 'whole' && read.continuationPaused)) {
        setText('')
        setTitle('')
        setPending(undefined)
      }
    }
    setAction(undefined)
    setError('')
    if (action?.kind === 'note' && draft?.taskId === read.taskId) {
      setDraft(read)
      setNotice(message)
    } else show(read, message, versionId)
    void refresh()
  }

  async function submit(action: 'organize' | 'save') {
    if (!text.trim() || busy || (action === 'save' && !title.trim())) return
    const body = action === 'save' ? { action, text, title } : { action, text }
    const original = JSON.stringify(body)
    const requestKey = pending?.original === original ? pending.key : crypto.randomUUID()
    setPending({ key: requestKey, original, action })
    setSubmitting(true)
    setError('')
    const started = generation.current
    const receipt = await call('task.submit', { ...body, requestKey }, token)
    const read = receipt.ok ? await call('task.read', { taskId: receipt.taskId }, token) : receipt
    if (started !== generation.current) return
    if (!read.ok && read.error === 'unauthenticated') return logout()
    setSubmitting(false)
    if (action === 'organize' && !receipt.ok && receipt.error === 'stale') {
      setPending(undefined)
      return setError('原请求已失效，原文已保留。请核对助手授权和本机状态后重新整理。')
    }
    if (!receipt.ok || !read.ok || read.taskId !== receipt.taskId || read.receiptId !== receipt.receiptId ||
        read.history[0].versionId !== receipt.versionId || read.history[0].sourceId !== receipt.messageId ||
        read.message.text !== text || (action === 'save' && read.history[0].body !== text)) {
      setError(read.ok || read.error === 'unavailable' ? '未能确认保存。请检查连接，用原文重试。' :
        agentError(read.error) ?? (read.error === 'invalid' ? '内容格式无效，请修改后再试。' :
        read.error === 'clarify' ? '请补充整理要求后再试。原文已保留。' :
        read.error === 'conflict' ? '请求内容冲突，请核对最近任务。' : '没有保存权限，请重新登录。'))
      return
    }
    delivered(read, '', receipt.versionId)
  }

  const tasks = directory?.tasks ?? []
  const label = actor === 'a' ? '甲' : '乙'
  return <div className="workspace" onKeyDown={event => { if (event.key === 'Escape') setMenu(false) }}>
    {menu && <button className="shade" aria-label="收起任务列表" onClick={() => setMenu(false)} />}
    <aside className={menu ? 'open' : ''}>
      <div className="sidehead"><Brand/><button className="mobile" aria-label="关闭任务列表"
        onClick={() => setMenu(false)}><X size={19}/></button></div>
      <button className="new" disabled={busy} onClick={() => { setDraft(undefined); setMenu(false); setError('') }}>
        <Plus size={18}/>新私聊
      </button>
      <div className="recent"><History size={16}/>最近在做
        <button disabled={busy} onClick={() => refresh()}>{tasks.length > 3 ? '收起' : '刷新'}</button>
      </div>
      <nav aria-label="最近在做">
        {historyError && <button disabled={busy} className="historyError" onClick={() => refresh()}>{historyError} · 刷新</button>}
        {!tasks.length && !historyError && <small>{reading ? '正在加载…' : '还没有私人稿件'}</small>}
        {tasks.map(task => <button key={task.taskId} data-task={task.taskId} disabled={busy} onClick={() => open(task.taskId)}
          aria-current={draft?.taskId === task.taskId ? 'page' : undefined}>
          <FileText size={17}/><span><strong>{task.title}</strong>
            <small className="summary">{task.excerpt}</small><small>V{task.number} · {date(task.updatedAt)}</small></span>
        </button>)}
        {directory?.next && <button className="more" disabled={busy} onClick={() => refresh(directory.next)}>
          {tasks.length === 3 ? '查看全部任务' : '加载更多任务'}</button>}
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
        <AgentSettings token={token} logout={logout}/>
      </header>
      <div className="edit-notices">{retirements.filter(row => !draft || draft.taskId === row.taskId).map(row =>
        <div className="edit-notice" key={row.key} data-receipt={row.receipt} role={row.waiting ? 'alert' : 'status'}>
          <span>{draft ? '请求 ' + row.key.slice(0, 8) : '任务 ' + row.taskId.slice(0, 8)} · {row.text}</span>
          {!row.waiting && <button aria-label="关闭改稿提示" onClick={() =>
            setRetirements(rows => rows.filter(item => item.key !== row.key))}><X size={16}/></button>}
        </div>)}</div>
      {draft ? <>
        {error && <p role="alert">{error}</p>}
        <Delivery actor={actor} suggested={suggested} denied={denied} retired={retired} reviewed={() => void refresh()} logout={logout} key={visit + draft.taskId + (initial ?? '')} draft={draft} initial={initial}
          token={token} saved={delivered} refresh={read => { setNotice(''); setDraft(read) }} edit={setAction} back={() => { setDraft(undefined); setError('') }} notice={notice}/>
      </> : <>
        {!!chat?.messages.length && <div ref={stream} className="stream" aria-label="私聊记录">
          {chat.next && <button className="more" disabled={busy} onClick={earlier}>加载更早消息</button>}
          {[...chat.messages].reverse().map(message => <section className="turn" key={message.messageId}>
            <small>{signature(message.author)} · {date(message.createdAt)}</small>
            <div className="message">{message.text}</div>
            <div className="replyline"><Sparkles size={16}/><strong>{message.title}</strong>
              {message.kind === 'review' ? '复核提问' : message.kind === 'review_reply' ? '复核答复' : message.number ? <span>V{message.number}{message.taskId !== message.originTaskId && ' · 原稿在其他任务'}</span> : message.kind === 'finalize' ? '个人定稿' : message.kind === 'reply' ? '助手回复' : '资料已归档'}
            </div>
            <div className="links">
              <button disabled={busy} onClick={() => open(message.taskId, message.taskId === message.originTaskId ? message.versionId ?? undefined : undefined)}>查看任务</button>
              {message.reviewId && <button disabled={busy} aria-expanded={chatReview === message.messageId}
                onClick={() => setChatReview(chatReview === message.messageId ? undefined : message.messageId)}>查看复核结论</button>}
              {message.versionId && !message.reviewId && <>
                <button disabled={busy} onClick={() => open(message.originTaskId, message.versionId!, message.messageId)}>回复</button>
                <button disabled={busy} onClick={() => open(message.originTaskId, message.versionId!, message.messageId)}>继续修改 V{message.number}</button>
              </>}
              {message.kind !== 'review' && message.kind !== 'review_reply' &&
                <button disabled={busy} onClick={() => setAction({ kind: 'move', message })}>纠正归类</button>}
            </div>
            {chatReview === message.messageId && message.reviewId && <ReviewDetail
              token={token} actor={actor} logout={logout} denied={denied} taskId={message.taskId}
              entry={{ reviewId: message.reviewId }} close={() => setChatReview(undefined)}/>}
          </section>)}
        </div>}
        <section className={'compose' + (chat?.messages.length ? ' compact' : '')}>
          {!chat?.messages.length && <><Paper/><h2>今天想整理什么？</h2>
            <p>可以把原文直接存为稿件，也可以请已授权的助手整理。</p></>}
          <form onSubmit={event => event.preventDefault()}>
            <input className="draft-title" aria-label="稿件标题" maxLength={120} value={title} disabled={submitting}
              placeholder="稿件标题（原样保存时必填）" onChange={event => { setTitle(event.target.value); setError('') }}/>
            <textarea aria-label="私聊内容" value={text} maxLength={8000} disabled={submitting}
              placeholder="写下正文或整理要求" onChange={event => {
                setText(event.target.value)
                setError('')
              }}/>
            <div className="tools">
              <button type="button" disabled={busy} onClick={() => setAction({ kind: 'whole', instruction: text })}>选择底稿</button>
              <button type="button" disabled={busy} onClick={() => setAction({ kind: 'append', instruction: '', addition: text })}>续写原稿</button>
              <button type="button" disabled={busy} onClick={() => setAction({ kind: 'note', text })}>补充资料</button>
              <button type="button" disabled={busy || !text.trim() || !title.trim()} onClick={() => void submit('save')}>
                {pending?.action === 'save' && error ? '重试保存' : '原样保存'}
              </button>
              <button type="button" className="primary" disabled={busy || !text.trim()} onClick={() => void submit('organize')}>
                {submitting ? '正在提交…' : pending?.action === 'organize' && error ? '重试整理' : '整理成稿'}<ArrowUpRight size={18}/>
              </button>
            </div>
          </form>
          {error && <p role="alert">{error}</p>}
          <footer><ShieldCheck size={15}/>原样保存仅在本机完成。整理成稿会将正文交给已授权的助手。</footer>
        </section>
      </>}
    </main>
    {action && <EditDialog logout={logout} action={action} token={token} saved={delivered}
      directory={!draft && action.kind === 'whole' && !action.draft ? {
        denied: () => denied('open'),
        keyFor(signature) {
          const key = choiceKeys.current.get(signature) ?? crypto.randomUUID()
          choiceKeys.current.set(signature, key)
          return key
        },
        retire(signature, key) {
          if (choiceKeys.current.get(signature) === key) choiceKeys.current.delete(signature)
        },
        open(read, versionId, instruction) {
          setAction(undefined)
          setError('')
          show(read, '已打开你选择的版本。尚未修改或定稿。', versionId, instruction)
        },
      } : undefined}
      cancel={value => { if (!text && value) setText(value); setAction(undefined) }}/>}
  </div>
}
