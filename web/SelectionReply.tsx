import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, Quote as QuoteIcon, Reply, X } from 'lucide-react'
import { call } from '../src/client.ts'
import { isReviewQuestion, replacementCommand } from '../packages/contracts/review.ts'
import { digest, matchesRequest, selectionLocation, ReviewHistory, ReviewSources, type Access, type RecordRef, type Review } from './Review.tsx'
import type { RequestFor } from '../packages/contracts/index.ts'
import type { Draft } from './EditDialog.tsx'

type Edit = RequestFor<'task.revise'>
type Quote = Omit<Edit, 'requestKey' | 'instruction'>
type Whole = Pick<Quote, 'taskId' | 'baseVersionId' | 'fileId' | 'filename'> & { kind: 'whole' }

// Both mouse ranges and touch carets reference the single text node in the pre.
// DOM offsets, JS string slices and the wire contract all use UTF-16 code units.
function touchSelection(pre: HTMLPreElement, invalidate: () => void) {
  let anchor: number | undefined
  let timer: number | undefined
  function offset(touch: Touch) {
    if (!pre.contains(document.elementFromPoint(touch.clientX, touch.clientY))) return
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
    if (end === undefined) {
      window.getSelection()?.removeAllRanges()
      return invalidate()
    }
    window.getSelection()?.setBaseAndExtent(pre.firstChild, anchor, pre.firstChild, end)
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
export function SelectionReply({ draft, revision, token, saved, refresh, logout, denied, actor, reviewed }: ReplyProps & Access & {
  reviewed: () => void,
  draft: Draft, revision: Draft['history'][number]
}) {
  const pre = useRef<HTMLPreElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [selected, setSelected] = useState<Quote>()
  const [quote, setQuote] = useState<Quote | Whole>()
  const [focus, setFocus] = useState('')
  const [explicit, setExplicit] = useState(false)
  const [ids, setIds] = useState<string[]>([])
  const [entry, setEntry] = useState<RecordRef>()
  const focusField = useRef<HTMLTextAreaElement>(null)
  const [instruction, setInstruction] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [retry, setRetry] = useState<Edit | Review>()
  const file = draft.files.find(f => f.versionId === revision.versionId)!
  const last = draft.history.at(-1)!
  const active = quote?.baseVersionId === revision.versionId && quote.fileId === file.fileId ? quote : undefined
  const range = active && 'start' in active ? active : undefined
  const whole = !!active && 'kind' in active && active.kind === 'whole'
  const claim = (range ? range.excerpt : focus).trim()
  const question = isReviewQuestion(instruction, claim)
  const reviewing = whole || explicit || (!draft.reviewExplicitOnly && question)
  const reviewMode = reviewing || question || ids.length > 0

  function change() {
    setRetry(undefined)
    setFeedback('')
  }
  function reset() {
    setSelected(undefined)
    setQuote(undefined)
    setExplicit(false)
    setFocus('')
    setIds([])
    change()
  }

  useEffect(() => {
    const element = pre.current!
    // A drag can invalidate a candidate, never a previously confirmed quote or retry.
    function invalidate() {
      setSelected(undefined)
      if (!busy && !retry) setFeedback(active ?
        '新选区不完整，已保留原引用。请在正文内重新选择。' : '选区不完整，请在正文内重新选择。')
    }
    const release = touchSelection(element, invalidate)
    function selection() {
      const sel = window.getSelection()
      const range = sel?.rangeCount === 1 ? sel.getRangeAt(0) : null
      if (!range || range.collapsed || !range.intersectsNode(element)) return setSelected(undefined)
      const start = range.startOffset, end = range.endOffset
      const excerpt = revision.body.slice(start, end)
      if (range.startContainer !== element.firstChild || range.endContainer !== element.firstChild ||
          !excerpt.trim() || excerpt !== range.toString() || !excerpt.isWellFormed()) {
        return invalidate()
      }
      setSelected({ start, end, excerpt, baseVersionId: revision.versionId, taskId: draft.taskId,
        expectedLatestVersionId: last.versionId, fileId: file.fileId, filename: file.filename })
    }
    document.addEventListener('selectionchange', selection)
    return () => {
      document.removeEventListener('selectionchange', selection)
      release()
    }
  }, [revision, file, draft.taskId, last, busy, retry, active])

  useEffect(() => {
    reset()
    setBusy(false)
    setEntry(undefined)
  }, [revision.versionId, file.fileId])

  function reply(next: Quote | Whole) {
    if (busy) return
    reset()
    setQuote(next)
    setEntry(undefined)
    window.getSelection()?.removeAllRanges()
    requestAnimationFrame(() => {
      const target = 'start' in next ? field.current : focusField.current
      target?.focus()
      target?.scrollIntoView({ block: 'nearest' })
    })
  }

  async function reselect(origin: HTMLPreElement, operation: 'review' | 'revise') {
    reset()
    const fresh = await call('task.read', { taskId: draft.taskId }, token)
    if (pre.current !== origin) return
    if (!fresh.ok && fresh.error === 'unauthenticated') return logout()
    if (!fresh.ok && fresh.error === 'forbidden') return denied(operation)
    if (fresh.ok) refresh(fresh)
    setFeedback(fresh.ok ? '稿件或选区已更新，请重新选择。要求已保留。' : '无法刷新稿件，请重开后重新选择。')
  }

  async function check(request: Review, origin: HTMLPreElement) {
    const result = await call('task.review', request, token)
    if (pre.current !== origin) return
    if (!result.ok) {
      if (result.error === 'unauthenticated') return logout()
      if (result.error === 'forbidden') return denied()
      if (result.error === 'unavailable') {
        setRetry(request)
        return setFeedback('暂未收到复核回执，请恢复连接后用原请求重试。')
      }
      setRetry(undefined)
      if (result.error === 'reselect' || result.error === 'stale') return reselect(origin, 'review')
      return setFeedback(result.error === 'conflict' ? '请求编号冲突，请核对复核记录。' :
        result.error === 'clarify' ? '请单独说明要核对的问题，改稿请另行发送。' : '请检查引用的原句、问题和资料后重试。')
    }
    if (result.status === 'pending') {
      setRetry(request)
      return setFeedback('等待本人批准，尚未核实。')
    }
    if (!matchesRequest(result, request)) {
      setRetry(request)
      return setFeedback('复核回执不匹配，请用原请求重试。')
    }
    setEntry({ reviewId: result.reviewId, receiptId: result.receiptId })
    setInstruction('')
    setExplicit(false)
    setIds([])
    setRetry(undefined)
    reviewed()
  }

  async function send(event: FormEvent) {
    event.preventDefault()
    const origin = pre.current
    if (!active || (!whole && !range) || busy || !instruction.trim() || !origin) return
    if (!retry && replacementCommand(instruction, claim)?.trim() === '') return setFeedback('请把复核和改稿分开发送，原稿未改动。')
    if (reviewMode && !reviewing) return setFeedback('请点「只复核」确认核对资料。改稿需另发要求。')
    setBusy(true)
    setFeedback('')
    setEntry(undefined)
    try {
      if (reviewing) {
        const request: Review = retry && 'scope' in retry ? retry : {
          taskId: draft.taskId, versionId: active.baseVersionId, fileId: active.fileId,
          scope: range ? { kind: 'selection', start: range.start, end: range.end, excerpt: range.excerpt } :
            { kind: 'whole', bodyDigest: await digest(revision.body) },
          focus: claim, question: instruction, materialIds: ids, requestKey: crypto.randomUUID(),
        }
        if (pre.current === origin) await check(request, origin)
        return
      }
      if (!range) return
      const request = retry && 'instruction' in retry ? retry : { ...range, instruction, requestKey: crypto.randomUUID() }
      const result = await call('task.revise', request, token)
      if (!pre.current || pre.current !== origin) return
      if (!result.ok) {
        if (result.error === 'unavailable') {
          setRetry(request)
          setFeedback('还没收到回执。恢复连接后用原请求核对。')
          return
        }
        setRetry(undefined)
        if (result.error === 'unauthenticated') return logout()
        if (result.error === 'forbidden') return denied('revise')
        if (result.error === 'reselect' || result.error === 'stale') await reselect(origin, 'revise')
        else if (result.error === 'conflict') setFeedback('请求编号冲突，请核对版本记录后再试。')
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
      if (!read.ok && read.error === 'unauthenticated') return logout()
      if (!read.ok && read.error === 'forbidden') return denied('revise')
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
    } finally { if (pre.current === origin) setBusy(false) }
  }

  return <>
    <pre className="selectable" ref={pre} key={revision.versionId}>{revision.body}</pre>
    <div className="pick">
      {selected && selected.baseVersionId === revision.versionId ?
        <button type="button" disabled={busy} onMouseDown={e => e.preventDefault()} onClick={() => reply(selected)}>
          <Reply size={16}/>回复</button> :
        <small>选中文字点「回复」提问或改稿</small>}
      <button type="button" className="quote-all" disabled={busy} onClick={() => reply({
        kind: 'whole', taskId: draft.taskId, baseVersionId: revision.versionId, fileId: file.fileId, filename: file.filename,
      })}><QuoteIcon size={15}/>引用整稿</button>
    </div>
    {(active || instruction || feedback) && <form className="revise" onSubmit={send}>
      {active ? <div className="quotation">
        <button aria-label="取消引用" type="button" disabled={busy} onClick={reset}><X size={16}/></button>
        <strong>{active.filename} · 引用 V{revision.number}</strong>
        <small>{draft.title} · {draft.taskId.slice(0, 8)} · {range ? selectionLocation(revision.body, range.start) : '整稿'}</small>
        <div>{range ? range.excerpt : revision.body}</div>
      </div> : <small>请重新选中文字点「回复」，或点「引用整稿」。</small>}
      {whole && <label className="review-focus">核对原句
        <textarea ref={focusField} aria-label="核对原句" rows={1} value={focus} maxLength={8000} disabled={busy}
          placeholder="粘贴本版中要核对的原句" onChange={e => { setFocus(e.target.value); change() }}/>
      </label>}
      <textarea ref={field} rows={2} aria-label="改稿要求" aria-description="可提问或单独提出修改要求" value={instruction} disabled={busy}
        maxLength={8000} placeholder={whole || explicit ? '想核对什么？例如“这个功能上线了吗？”' : '问“这句话属实吗？”，或写“改为周六”'}
        onChange={e => { setInstruction(e.target.value); change() }}/>
      {active && <>
        {range && <button type="button" className="review-mode" aria-pressed={explicit} disabled={busy}
          onClick={() => { setExplicit(!explicit); change() }}>只复核</button>}
        <small className="review-intent">{reviewing ? '本次只复核，不改稿。' :
          draft.reviewExplicitOnly ? '自动识别已暂停。提问请先点「只复核」。' :
          '可明确选择只复核。要修改时请单独发送改稿要求。'}</small>
        <ReviewSources draft={draft} actor={actor} ids={ids} busy={busy}
          change={next => { setIds(next); change() }}/>
      </>}
      <div className="tools"><small>当前最新 V{last.number}</small>
        <button className="primary" disabled={busy || !active || !instruction.trim() || (whole && !focus.trim())}>
          {busy ? '正在核对…' : retry ? '原请求重试' : '发送'}<ArrowUp size={16}/>
        </button>
      </div>
      {feedback && <p role="alert">{feedback}</p>}
    </form>}
    {!busy && <ReviewHistory key={'reviews-' + (entry?.reviewId ?? revision.versionId)} taskId={draft.taskId}
      token={token} actor={actor} logout={logout} denied={denied} initial={entry}/>}
  </>
}
