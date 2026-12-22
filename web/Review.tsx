import { useEffect, useRef, useState } from 'react'
import { ChevronDown, History, X } from 'lucide-react'
import { call } from '../src/client.ts'
import type { RequestFor, Success } from '../packages/contracts/index.ts'
import { date, type Draft } from './EditDialog.tsx'

export type Review = RequestFor<'task.review'>
export type RecordRef = { reviewId: string, receiptId?: string }
export type Access = { token: string, actor: string, logout: () => void, denied: (origin?: 'review' | 'revise') => void }
type Listing = Success<'review.list'>
type Answer = Extract<Success<'review.read'>, { status: 'reviewed' }>

const outcomeLabel = { supported: '有依据支持', contradicted: '有相反依据', conflict: '依据冲突', unverified: '未核实' }

export async function digest(body: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}

function validCitations(answer: Answer) {
  return !answer.citations || answer.citations.every(index =>
    Number.isInteger(index) && index >= 0 && index < answer.sources.length)
}

export function matchesRequest(result: Answer, request: Review) {
  const { scope } = result
  return validCitations(result) && result.requestKey === request.requestKey && result.taskId === request.taskId &&
    result.versionId === request.versionId && result.fileId === request.fileId &&
    result.question === request.question && result.focus === request.focus &&
    result.sources.length === request.materialIds.length &&
    result.sources.every((source, index) => source.messageId === request.materialIds[index]) &&
    (scope.kind === 'selection' ? request.scope.kind === 'selection' && scope.start === request.scope.start &&
      scope.end === request.scope.end && scope.excerpt === request.scope.excerpt :
      request.scope.kind === 'whole' && scope.bodyDigest === request.scope.bodyDigest)
}

export function selectionLocation(body: string, start: number) {
  const lines = body.slice(0, start).split(/\r\n|[\r\n]/u)
  return '选句 · 第 ' + lines.length + ' 行第 ' + (Array.from(lines.at(-1)!).length + 1) + ' 字起'
}

export function materials(draft: Draft, actor: string) {
  return draft.discussion.filter(message => message.kind === 'note' && message.author === actor &&
    message.originTaskId === draft.taskId && message.taskId === draft.taskId)
}

export function ReviewSources({ draft, actor, ids, change, busy }: {
  draft: Draft, actor: string, ids: string[], change: (ids: string[]) => void, busy: boolean
}) {
  const notes = materials(draft, actor)
  return <fieldset className="materials" disabled={busy}>
    <legend>复核依据 · {ids.length ? '已选 ' + ids.length + ' / 8' : '未指定资料'}</legend>
    {notes.length ? <div>{notes.map(note => {
      const id = note.messageId, checked = ids.includes(id)
      return <label key={id}>
        <input type="checkbox" checked={checked} disabled={!checked && ids.length >= 8}
          onChange={() => change(checked ? ids.filter(item => item !== id) : [...ids, id])}/>
        <span>{note.text}<small>{date(note.createdAt)} · {id.slice(0, 8)}</small></span>
      </label>
    })}</div> : <small>点上方「补充文字资料」可添加依据。</small>}
    <small>仅勾选本次允许助手核对的资料。缺乏依据的事实将标明未核实。</small>
  </fieldset>
}

// Chat and the task history keep only a reference. Reopening either path
// always requires a fresh read, including after leaving the browser tab.
export function ReviewDetail({ taskId, entry, token, actor, logout, denied, close }: Access & {
  taskId: string, entry: RecordRef, close: () => void
}) {
  const [answer, setAnswer] = useState<Answer & { location: string }>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const section = useRef<HTMLElement>(null)
  const { reviewId, receiptId } = entry
  useEffect(() => {
    let current = 0
    async function read() {
      const ticket = ++current
      const active = () => ticket === current && !!section.current && !document.hidden
      setAnswer(undefined)
      setError('')
      if (document.hidden) return
      const response = await call('review.read', { taskId, reviewId }, token)
      if (!active()) return
      if (!response.ok) {
        if (response.error === 'unauthenticated') return logout()
        if (response.error === 'forbidden') return denied()
        return setError('暂时无法读取复核记录，请重试。')
      }
      if (response.status === 'pending') return setError('等待本人批准，尚未核实。')
      if (!validCitations(response) || response.taskId !== taskId || response.reviewId !== reviewId ||
          (receiptId && receiptId !== response.receiptId)) return setError('记录与回执不符，请重新核对。')
      // A successful read can be held in transit while a note is moved or
      // this session is revoked. Recheck the live draft before rendering it.
      const draft = await call('task.read', { taskId }, token)
      if (!active()) return
      if (!draft.ok) {
        if (draft.error === 'unauthenticated') return logout()
        if (draft.error === 'forbidden') return denied()
        return setError('无法核对原稿和依据，请重新读取。')
      }
      const version = draft.history.find(v => v.versionId === response.versionId && v.number === response.number)
      const file = draft.files.find(f => f.versionId === response.versionId && f.fileId === response.fileId)
      const notes = materials(draft, actor)
      if (draft.taskId !== taskId || !version || !file || !response.sources.every(source =>
        notes.some(note => note.messageId === source.messageId && note.text === source.text))) return denied()
      const { scope } = response
      const valid = scope.kind === 'selection' ?
        scope.start >= 0 && scope.end <= version.body.length && scope.start < scope.end &&
        version.body.slice(scope.start, scope.end) === scope.excerpt && scope.excerpt.trim() === response.focus :
        version.body.includes(response.focus) && await digest(version.body) === scope.bodyDigest
      if (!active()) return
      if (!valid) return setError('原稿与引用不符，请重新选择。')
      const location = scope.kind === 'whole' ? '整稿' : selectionLocation(version.body, scope.start)
      // The draft itself can arrive out of date. Only reveal the result
      // returned under the live permissions after checking its provenance.
      const currentRecord = await call('review.read', { taskId, reviewId }, token)
      if (!active()) return
      if (!currentRecord.ok) {
        if (currentRecord.error === 'unauthenticated') return logout()
        if (currentRecord.error === 'forbidden') return denied()
        return setError('暂时无法确认复核权限，请重试。')
      }
      if (currentRecord.status !== 'reviewed' || JSON.stringify(currentRecord) !== JSON.stringify(response)) return denied()
      setAnswer({ ...currentRecord, location })
    }
    void read()
    document.addEventListener('visibilitychange', read)
    return () => { current++; document.removeEventListener('visibilitychange', read) }
  }, [taskId, token, actor, reviewId, receiptId, retry])
  useEffect(() => {
    section.current?.scrollIntoView({ block: 'nearest' })
  }, [answer, error])
  const scope = answer?.scope
  return <section className="review-result" ref={section} aria-live="polite"
    aria-label={answer ? '复核结论' : '读取复核'} data-review={reviewId} data-receipt={answer?.receiptId}>
    <button aria-label="关闭结论" onClick={close}><X size={16}/></button>
    {answer && scope ? <>
      <strong>V{answer.number} · {answer.location}</strong>
      <blockquote>{scope.kind === 'selection' ? scope.excerpt : answer.focus}</blockquote>
      <div className="review-question">{answer.question}</div>
      <strong>{outcomeLabel[answer.outcome]}</strong>
      <p data-outcome={answer.outcome}>{answer.answer}</p>
      <small>{answer.method} · {date(answer.createdAt)} · {answer.sources.length ? '本次获准资料' : '未指定资料'}</small>
      {!!answer.citations?.length && <small>引用顺序 · {answer.citations.map(i=>'资料 '+(i+1)).join(' → ')}</small>}
      {answer.sources.map((source, index) => <div className="review-source" key={source.messageId}>
        {source.text}<small>资料 {index + 1} · {source.messageId.slice(0, 8)}
          {answer.citations && (answer.citations.includes(index) ? ' · 已引用' : ' · 未引用')}</small>
      </div>)}
      <small>只读复核 · 未改稿 · 回执 {answer.receiptId.slice(0, 8)}</small>
    </> : error ? <p role="alert">{error}<button onClick={() => setRetry(n => n + 1)}>重试查看</button></p> :
      <small>正在读取复核记录…</small>}
  </section>
}

export function ReviewHistory({ taskId, initial, ...access }: Access & { taskId: string, initial?: RecordRef }) {
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState(initial)
  const [list, setList] = useState<Listing>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const ticket = useRef(0)
  useEffect(() => () => { ticket.current++ }, [])
  async function load(before?: number) {
    const now = ++ticket.current
    setBusy(true)
    setError(false)
    setDetail(undefined)
    const page = await call('review.list', { taskId, before }, access.token)
    if (ticket.current !== now) return
    setBusy(false)
    if (!page.ok) {
      if (page.error === 'unauthenticated') return access.logout()
      if (page.error === 'forbidden') return access.denied()
      return setError(true)
    }
    setList({ ...page, reviews: [...(before ? list?.reviews ?? [] : []), ...page.reviews] })
  }
  return <div className="reviews">
    <button aria-expanded={open} onClick={() => {
      ticket.current++
      setList(undefined)
      setDetail(undefined)
      setOpen(!open)
      if (!open) void load()
    }}><History size={16}/>复核记录<ChevronDown size={14}/></button>
    {open && <div className="review-list">
      {list?.reviews.map(item => <button data-review-id={item.reviewId} key={item.reviewId}
        aria-pressed={detail?.reviewId === item.reviewId} disabled={busy}
        onClick={() => setDetail(detail?.reviewId === item.reviewId ? undefined : item)}>
        V{item.number} · {date(item.createdAt)} · {item.reviewId.slice(0, 8)}
      </button>)}
      {list && !list.reviews.length && <small>还没有复核记录。</small>}
      {busy ? <small>正在读取复核记录…</small> : error ?
        <p role="alert">复核记录加载失败。<button onClick={() => load(list?.next)}>重试加载</button></p> :
        list?.next && <button onClick={() => load(list.next)}>更多复核记录</button>}
    </div>}
    {detail && <ReviewDetail {...access} key={detail.reviewId} taskId={taskId} entry={detail} close={() => setDetail(undefined)}/>}
  </div>
}
