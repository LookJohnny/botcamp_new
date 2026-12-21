import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, Reply, X } from 'lucide-react'
import { call } from '../src/client.ts'
import type { RequestFor } from '../packages/contracts/index.ts'
import type { Draft } from './EditDialog.tsx'

type Edit = RequestFor<'task.revise'>
type Quote = Omit<Edit, 'requestKey' | 'instruction'>

// Both mouse ranges and touch carets reference the single text node in the pre.
// DOM offsets, JS string slices and the wire contract all use UTF-16 code units.
function touchSelection(pre: HTMLPreElement) {
  let anchor: number | undefined
  let timer: number | undefined
  function offset(touch: Touch) {
    const point = document.caretPositionFromPoint?.(touch.clientX, touch.clientY)
    if (point) return point.offsetNode === pre.firstChild ? point.offset : undefined
    const range = document.caretRangeFromPoint?.(touch.clientX, touch.clientY)
    if (range && range.startContainer === pre.firstChild) return range.startOffset
  }
  function clear() {
    window.clearTimeout(timer)
    anchor = undefined
  }
  function start(event: TouchEvent) {
    clear()
    if (event.touches.length !== 1) return
    const position = offset(event.touches[0]!)
    timer = window.setTimeout(() => { anchor = position }, 400)
  }
  function move(event: TouchEvent) {
    window.clearTimeout(timer)
    if (anchor === undefined || event.touches.length !== 1 || !pre.firstChild) return
    if (event.cancelable) event.preventDefault()
    const end = offset(event.touches[0]!)
    if (end !== undefined) window.getSelection()?.setBaseAndExtent(pre.firstChild, anchor, pre.firstChild, end)
  }
  pre.addEventListener('touchstart', start, { passive: true })
  pre.addEventListener('touchmove', move, { passive: false })
  pre.addEventListener('touchend', clear)
  pre.addEventListener('touchcancel', clear)
  return () => {
    clear()
    pre.removeEventListener('touchstart', start)
    pre.removeEventListener('touchmove', move)
    pre.removeEventListener('touchend', clear)
    pre.removeEventListener('touchcancel', clear)
  }
}

export type ReplyProps = {
  token: string
  saved: (draft: Draft, notice: string, versionId: string) => void
  refresh: (draft: Draft) => void
}
export function SelectionReply({ draft, revision, token, saved, refresh }: ReplyProps & {
  draft: Draft, revision: Draft['history'][number]
}) {
  const pre = useRef<HTMLPreElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [selected, setSelected] = useState<Quote>()
  const [quote, setQuote] = useState<Quote>()
  const [instruction, setInstruction] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [retry, setRetry] = useState<Edit>()
  const file = draft.files.find(f => f.versionId === revision.versionId)!
  const last = draft.history.at(-1)!
  const active = quote?.baseVersionId === revision.versionId ? quote : undefined

  useEffect(() => {
    const element = pre.current!
    const release = touchSelection(element)
    function selection() {
      const sel = window.getSelection()
      const range = sel?.rangeCount === 1 ? sel.getRangeAt(0) : null
      if (!range || range.collapsed || range.startContainer !== element.firstChild ||
          range.endContainer !== element.firstChild) return setSelected(undefined)
      const start = range.startOffset, end = range.endOffset
      const excerpt = revision.body.slice(start, end)
      if (!excerpt.trim() || excerpt !== range.toString() || !excerpt.isWellFormed()) return setSelected(undefined)
      setSelected({ start, end, excerpt, baseVersionId: revision.versionId, taskId: draft.taskId,
        expectedLatestVersionId: last.versionId, fileId: file.fileId, filename: file.filename })
    }
    document.addEventListener('selectionchange', selection)
    return () => {
      document.removeEventListener('selectionchange', selection)
      release()
    }
  }, [revision, file, draft.taskId, last])

  useEffect(() => {
    setSelected(undefined)
    setQuote(undefined)
    setRetry(undefined)
    setFeedback('')
  }, [revision.versionId])

  function reply() {
    if (!selected || busy) return
    setQuote(selected)
    setSelected(undefined)
    setFeedback('')
    setRetry(undefined)
    window.getSelection()?.removeAllRanges()
    requestAnimationFrame(() => {
      field.current?.focus()
      field.current?.scrollIntoView({ block: 'nearest' })
    })
  }

  async function send(event: FormEvent) {
    event.preventDefault()
    if (!active || busy || !instruction.trim()) return
    const origin = pre.current
    const request = retry ?? { ...active, instruction, requestKey: crypto.randomUUID() }
    setBusy(true)
    setFeedback('')
    try {
      const result = await call('task.revise', request, token)
      if (!pre.current || pre.current !== origin) return
      if (!result.ok) {
        if (result.error === 'unavailable') {
          setRetry(request)
          setFeedback('还没收到回执。恢复连接后用原请求核对。')
          return
        }
        setRetry(undefined)
        if (result.error === 'reselect' || result.error === 'stale') {
          setQuote(undefined)
          const fresh = await call('task.read', { taskId: draft.taskId }, token)
          if (pre.current === origin && fresh.ok) refresh(fresh)
          setFeedback(fresh.ok ? '稿件或选区已更新，请重新选择。要求已保留。' : '无法刷新稿件，请重开后重新选择。')
        } else if (result.error === 'conflict') setFeedback('请求编号冲突，请核对版本记录后再试。')
        else if (result.error === 'clarify') setFeedback('请写明新句，例如“改为周六”。原稿未改动。')
        else setFeedback('无法改稿，请检查权限或重新登录。')
        return
      }
      if (result.status === 'readonly') {
        setRetry(undefined)
        setFeedback(result.answer)
        return
      }
      if (result.status !== 'completed') {
        setRetry(request)
        setFeedback(result.status === 'pending' ? '等待本人批准。' :
          result.status === 'processing' ? '正在处理，请稍后核对。' : '执行结果待核对，请保留原请求。')
        return
      }
      const read = await call('task.read', { taskId: request.taskId }, token)
      if (!pre.current || pre.current !== origin) return
      const v = read.ok && read.history.find(item => item.versionId === result.versionId)
      if (!read.ok || !v || !('selection' in v) || v.receiptId !== result.receiptId ||
          v.baseVersionId !== request.baseVersionId || v.selection?.start !== request.start ||
          v.selection.end !== request.end || v.selection.excerpt !== request.excerpt) {
        setRetry(request)
        setFeedback('暂时无法核对新版，请用原请求重试。')
        return
      }
      setInstruction('')
      saved(read, '已从 V' + result.sourceRevision + ' 生成 V' + v.number + '，只改了引用处。', v.versionId)
    } finally { setBusy(false) }
  }

  return <>
    <pre className="selectable" ref={pre} key={revision.versionId}>{revision.body}</pre>
    <div className="pick">
      {selected && selected.baseVersionId === revision.versionId ?
        <button type="button" disabled={busy} onMouseDown={e => e.preventDefault()} onClick={reply}>
          <Reply size={16}/>回复</button> :
        <small>选中文字后点「回复」，只修改这一处</small>}
    </div>
    {(active || instruction || feedback) && <form className="revise" onSubmit={send}>
      {active ? <div className="quotation">
        <button aria-label="取消引用" type="button" disabled={busy} onClick={() => {
          setQuote(undefined); setFeedback(''); setRetry(undefined)
        }}><X size={16}/></button>
        <strong>{active.filename} · 引用 V{revision.number}</strong>
        <div>{active.excerpt}</div>
      </div> : <small>请重新选中文字，再点「回复」。</small>}
      <textarea ref={field} rows={2} aria-label="改稿要求" value={instruction} disabled={busy}
        maxLength={8000} placeholder="写下改稿要求，例如“改为周六”" onChange={e => {
          setInstruction(e.target.value); setFeedback(''); setRetry(undefined)
        }}/>
      <div className="tools"><small>当前最新 V{last.number}</small>
        <button className="primary" disabled={busy || !active || !instruction.trim()}>
          {busy ? '正在核对…' : retry ? '原请求重试' : '发送'}<ArrowUp size={16}/>
        </button>
      </div>
      {feedback && <p role="alert">{feedback}</p>}
    </form>}
  </>
}
