import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, Quote as QuoteIcon, Reply, X } from 'lucide-react'
import { call, previewHint } from '../src/client.ts'
import { agentError } from './AgentSettings.tsx'
import { digest, matchesRequest, materials, selectionLocation, ReviewHistory, ReviewSources, type Access, type RecordRef, type Review } from './Review.tsx'
import type { RequestFor, ResponseFor } from '../packages/contracts/index.ts'
import type { Draft } from './EditDialog.tsx'

type Edit = RequestFor<'task.revise'>
// A review can target an older version. Keep the head at submission local to
// the retry, separate from the quoted version and the wire input.
type ReviewAttempt = { request: Review, head: string }
type Quote = Omit<Edit, 'requestKey' | 'instruction' | 'mode' | 'literal' | 'phase' | 'previewId'>
type Preview = { request: Edit, replacement: string, expiresAt: number, engine: 'direct' | 'model' | 'builtin' }
type Whole = Pick<Quote, 'taskId' | 'baseVersionId' | 'fileId' | 'filename'> & { kind: 'whole' }

// Confirmation and cancellation can both recover the same delivery.
// Match it to the original selection before showing the saved version.
export function verifiedRevision(read: Draft, request: Edit,
  result: Extract<ResponseFor<'task.revise'>, { status: 'completed' }>, expected?: Pick<Preview,'replacement'|'engine'>) {
  const base = read.history.find(item => item.versionId === request.baseVersionId)
  const file = read.files.find(item => item.versionId === request.baseVersionId)
  const v = read.history.find(item => item.versionId === result.versionId)
  const literal = request.mode === 'replace' && request.literal === true
  if (!base || !file || file.fileId !== request.fileId || file.filename !== request.filename ||
      !v || !('selection' in v) || !v.selection || (!literal && request.mode !== 'rewrite') ||
      read.taskId !== request.taskId || result.taskId !== request.taskId || result.requestKey !== request.requestKey ||
      result.baseVersionId !== base.versionId || result.expectedLatestVersionId !== request.expectedLatestVersionId ||
      base.number !== result.sourceRevision || base.body.slice(request.start,request.end) !== request.excerpt ||
      v.receiptId !== result.receiptId || v.sourceId !== result.messageId || v.number !== result.resultRevision ||
      v.instruction !== request.instruction || v.selection.replyId !== result.replyId ||
      v.baseVersionId !== base.versionId || v.selection.expectedLatestVersionId !== request.expectedLatestVersionId ||
      v.selection.start !== request.start || v.selection.end !== request.end || v.selection.excerpt !== request.excerpt ||
      (literal ? v.selection.engine !== 'direct' : v.selection.engine === 'direct') ||
      (expected && expected.engine !== v.selection.engine)) return
  const replacement = literal ? request.instruction : expected?.replacement
  const prefix = base.body.slice(0, request.start), suffix = base.body.slice(request.end)
  if (replacement !== undefined ? v.body !== prefix + replacement + suffix :
    !v.body.startsWith(prefix) || !v.body.endsWith(suffix) || v.body.length <= prefix.length + suffix.length) return
  return v
}

// Retiring a preview belongs to its original request, not to a mounted task.
// Leave only the immutable request and session in memory after detaching the UI.
function cancelPreview(request: Edit, token: string, report: (result?: ResponseFor<'task.revise'>) => void) {
  const body = { ...request, phase: 'cancel' as const }
  let sending = false, closed = false, delay = 150
  let retry: number | undefined
  // The confirmation window may expire offline. A cancellation can still
  // retire the key for the rest of this temporary session.
  const lifetime = 24 * 60 * 60 * 1000
  const deadline = Date.now() + lifetime
  const expiry = window.setTimeout(() => finish(), lifetime)
  function finish(result?: ResponseFor<'task.revise'>) {
    closed = true
    window.clearTimeout(expiry)
    window.clearTimeout(retry)
    window.removeEventListener('online', send)
    report(result)
  }
  async function send() {
    if (closed || sending) return
    if (Date.now() >= deadline) return finish()
    sending = true
    window.clearTimeout(retry)
    const response = await call('task.revise', body, token)
    sending = false
    if (closed) return
    if (response.ok || response.error !== 'unavailable') return finish(response)
    report(response)
    // An online event can precede the failed response. In that case there
    // may be no second event, so also retry while the network is available.
    if (navigator.onLine) {
      retry = window.setTimeout(send, delay)
      delay = Math.min(delay * 2, 15000)
    }
  }
  window.addEventListener('online', send)
  void send()
}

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
  retired: (request: Edit, response: ResponseFor<'task.revise'> | undefined, explicit: boolean) => void
  saved: (draft: Draft, notice: string, versionId: string) => void
  refresh: (draft: Draft) => void
}
export function SelectionReply({ draft, revision, token, saved, refresh, logout, denied, actor, reviewed, retired }: ReplyProps & Access & {
  reviewed: () => void,
  draft: Draft, revision: Draft['history'][number]
}) {
  const pre = useRef<HTMLPreElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [selected, setSelected] = useState<Quote>()
  const [quote, setQuote] = useState<Quote | Whole>()
  const [focus, setFocus] = useState('')
  const [action, setAction] = useState<'review' | 'edit' | 'ask'>()
  const [mode, setMode] = useState<'replace' | 'rewrite'>()
  const [preview, setPreview] = useState<Preview>()
  const outstanding = useRef<Edit | undefined>(undefined)
  const hiddenCount = useRef(0)
  const previewCard = useRef<HTMLElement>(null)
  const expected = useRef<Pick<Preview,'replacement'|'engine'> | undefined>(undefined)
  const [building, setBuilding] = useState(false)
  const [ids, setIds] = useState<string[]>([])
  const [entry, setEntry] = useState<RecordRef>()
  const focusField = useRef<HTMLTextAreaElement>(null)
  const [instruction, setInstruction] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [retry, setRetry] = useState<Edit | ReviewAttempt>()
  const file = draft.files.find(f => f.versionId === revision.versionId)!
  const last = draft.history.at(-1)!
  const active = quote?.baseVersionId === revision.versionId && quote.fileId === file.fileId ? quote : undefined
  const range = active && 'start' in active ? active : undefined
  const whole = !!active && 'kind' in active && active.kind === 'whole'
  const claim = (range ? range.excerpt : focus).trim()
  const reviewing = action === 'review'
  const editing = action === 'edit'

  // A request may be in flight or have lost its response. Invalidate it
  // locally first, then ask the service to retire that exact request.
  function discard(explicit = false) {
    const request = outstanding.current
    outstanding.current = undefined
    if (!request) return
    cancelPreview(request, token, response => retired(request, response, explicit))
  }
  function change(explicit = false) {
    discard(explicit)
    expected.current = undefined
    setBuilding(false)
    setPreview(undefined)
    setRetry(undefined)
    setFeedback('')
  }
  function reset() {
    setSelected(undefined)
    setQuote(undefined)
    setAction(undefined)
    setMode(undefined)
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
    const hide = () => {
      if (!document.hidden) return
      hiddenCount.current++
      if (outstanding.current && expected.current === undefined) {
        change()
        setFeedback('已关闭预览，请重新预览后确认。')
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      discard()
    }
  }, [revision.versionId, file.fileId, token])

  useEffect(() => {
    if (!preview) return
    previewCard.current?.scrollIntoView({ block: 'nearest' })
    const timer = window.setTimeout(() => void expire(preview.request), Math.max(0, preview.expiresAt - Date.now()))
    return () => clearTimeout(timer)
  }, [preview])

  function matchesSelection(read: Draft, request: Edit) {
    const base = read.history.find(item => item.versionId === request.baseVersionId)
    const file = read.files.find(item => item.versionId === request.baseVersionId)
    return read.taskId === request.taskId && read.history.at(-1)?.versionId === request.expectedLatestVersionId &&
      file?.fileId === request.fileId && file.filename === request.filename &&
      base?.body === revision.body && base.body.slice(request.start,request.end) === request.excerpt
  }

  async function checkStale(request: Edit, current: () => boolean, response: object, retiredByAgent = false) {
    const read = await call('task.read', {taskId:request.taskId}, token)
    if (!current()) return
    outstanding.current = undefined
    expected.current = undefined
    setBuilding(false)
    setRetry(undefined)
    if (!read.ok) {
      if (read.error === 'unauthenticated') return logout()
      if (read.error === 'forbidden') return denied('revise')
      if (request.mode === 'rewrite' || request.phase === 'ask') {
        setRetry(request)
        return setFeedback('暂时无法核对原稿。已保留输入和原请求，请恢复连接后用原请求重试。')
      }
      reset()
      return setFeedback('无法刷新稿件，请重开后重新选择。要求已保留。')
    }
    if (matchesSelection(read,request)) {
      if (request.phase === 'ask') return setFeedback('原助手授权已变更，问题和引用已保留。请核对后重新发送。')
      if (retiredByAgent) {
        return setFeedback('原助手预览已失效，引用和要求已保留。未启用时请打开上方「助手设置」，重新预览后再确认。')
      }
      const hint = previewHint(response)
      return setFeedback(hint === 'uncertain' ? '无法确认旧预览是否仍有效，请重新预览后确认。' :
        hint === 'stale' ? '原预览已失效，要求已保留，请重新预览后确认。' : '要求已保留，请重新预览后确认。')
    }
    reset()
    refresh(read)
    setFeedback('稿件或选区已更新，请重新选择。要求已保留。')
  }

  async function expire(request: Edit) {
    if (outstanding.current !== request) return
    const { previewId, ...original } = request
    const retryPreview: Edit = { ...original, phase: 'preview' }
    outstanding.current = retryPreview
    expected.current = undefined
    setPreview(undefined)
    setBuilding(true)
    const state = await call('revision.status', { taskId: request.taskId, requestKey: request.requestKey }, token)
    if (outstanding.current !== retryPreview) return
    if (!state.ok && state.error === 'stale') return checkStale(request, () => outstanding.current === retryPreview, state)
    setBuilding(false)
    if (!state.ok && state.error === 'unauthenticated') return logout()
    if (!state.ok && state.error === 'forbidden') return denied('revise')
    if (state.ok && (state.status === 'completed' || state.status === 'cancelled')) {
      outstanding.current = undefined
      return retired(request, state.status === 'completed' ? state : { version: 1, ok: true, status: 'cancelled' }, true)
    }
    if (state.ok && state.status === 'ready') {
      // A fast local clock must not leave the still-active server id usable.
      outstanding.current = request
      change()
      return setFeedback('预览已失效，请重新预览后确认。')
    }
    setRetry(retryPreview)
    setFeedback(state.ok ? '预览已过期，请用原请求重试，核对新预览后再确认。' :
      '预览已过期，暂时无法核对结果。请恢复连接后用原请求重试。')
  }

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

  async function refreshReview({ request, head }: ReviewAttempt, origin: HTMLPreElement) {
    window.dispatchEvent(new Event('agent-settings-changed'))
    const read = await call('task.read', { taskId: request.taskId }, token)
    if (pre.current !== origin) return
    if (!read.ok || read.taskId !== request.taskId) {
      if (!read.ok && read.error === 'unauthenticated') return logout()
      if (!read.ok && read.error === 'forbidden') return denied()
      setRetry({ request, head })
      return setFeedback('暂时无法核对原稿和资料。已保留问题和原请求，请恢复连接后用原请求重试。')
    }
    const base = read.history.find(v => v.versionId === request.versionId)
    const source = read.files.find(f => f.versionId === request.versionId)
    refresh(read)
    if (read.history.at(-1)?.versionId !== head ||
        base?.body !== revision.body || source?.fileId !== request.fileId || source.filename !== file.filename) {
      reset()
      return setFeedback('稿件或引用已更新，问题已保留。请重新选择复核对象。')
    }
    const available = materials(read, actor)
    const kept = request.materialIds.filter(id => available.some(note => note.messageId === id))
    setIds(kept)
    setRetry(undefined)
    setFeedback(kept.length === request.materialIds.length ?
      '原助手授权已变更，问题、引用和所选资料已保留。请核对后重新发送。' :
      '原助手授权已变更，问题和引用已保留。已移除不可用的资料，请核对后重新发送。')
  }

  async function check(attempt: ReviewAttempt, origin: HTMLPreElement) {
    const { request } = attempt
    const result = await call('task.review', request, token)
    if (pre.current !== origin) return
    if (!result.ok) {
      if (result.error === 'unauthenticated') return logout()
      if (result.error === 'forbidden') return denied()
      if (result.error === 'unavailable' || agentError(result.error)) {
        if (result.error === 'disconnected') window.dispatchEvent(new Event('agent-settings-changed'))
        setRetry(attempt)
        return setFeedback(result.error === 'disconnected' ? '助手未连接。请检查上方「助手设置」，再用原请求核对复核结果。' :
          agentError(result.error) ?? '暂未收到复核回执，请恢复连接后用原请求重试。')
      }
      if (result.error === 'stale') return refreshReview(attempt, origin)
      setRetry(undefined)
      if (result.error === 'reselect') return reselect(origin, 'review')
      return setFeedback(result.error === 'conflict' ? '请求编号冲突，请核对复核记录。' :
        result.error === 'clarify' ? '请单独说明要核对的问题，改稿请另行发送。' : '请检查引用的原句、问题和资料后重试。')
    }
    if (result.status === 'pending') {
      setRetry(attempt)
      return setFeedback('等待本人批准，尚未核实。')
    }
    if (!matchesRequest(result, request)) {
      setRetry(attempt)
      return setFeedback('复核回执不匹配，请用原请求重试。')
    }
    setEntry({ reviewId: result.reviewId, receiptId: result.receiptId })
    setInstruction('')
    setAction(undefined)
    setIds([])
    setRetry(undefined)
    reviewed()
  }

  async function send(event?: FormEvent) {
    event?.preventDefault()
    const origin = pre.current
    if (!action || !active || (!whole && !range) || busy || building || !instruction.trim() || !origin) return
    // Submitting a form (e.g. from the keyboard) never confirms a preview.
    if (preview && event) return
    if ((reviewing && !claim) || (editing && !mode)) return
    if (preview && outstanding.current !== preview.request) return
    if (preview && Date.now() >= preview.expiresAt) return expire(preview.request)
    setFeedback('')
    setEntry(undefined)
    if (reviewing) {
      setBusy(true)
      try {
        const attempt: ReviewAttempt = retry && 'request' in retry ? retry : {
          head: last.versionId,
          request: {
            taskId: draft.taskId, versionId: active.baseVersionId, fileId: active.fileId,
            scope: range ? { kind: 'selection', start: range.start, end: range.end, excerpt: range.excerpt } :
              { kind: 'whole', bodyDigest: await digest(revision.body) },
            focus: claim, question: instruction, materialIds: ids, requestKey: crypto.randomUUID(),
          },
        }
        if (pre.current === origin) await check(attempt, origin)
      } finally { if (pre.current === origin) setBusy(false) }
      return
    }
    if (!range) return
    let request: Edit = retry && 'instruction' in retry ? retry : preview?.request ?? {
      ...range, instruction, requestKey: crypto.randomUUID(),
      ...(editing ? { phase: 'preview', mode, ...(mode === 'replace' && { literal: true }) } : { phase: 'ask' }),
    }
    const preparing = request.phase === 'preview'
    const visibleAtSubmit = hiddenCount.current
    if (preparing) {
      outstanding.current = request
      setBuilding(true)
    } else {
      if (request.phase === 'confirm') {
        if (preview) expected.current = {replacement:preview.replacement,engine:preview.engine}
        outstanding.current = undefined
        setPreview(undefined)
      }
      setBusy(true)
    }
    // A confirmation may switch to fetching a replacement preview during
    // recovery. The active request, not the initial button, owns its reply.
    const current = () => pre.current === origin && (request.phase !== 'preview' || outstanding.current === request)
    // A lost response is ambiguous. Read the original state before sending
    // anything else. Only the service can distinguish absence from expiry.
    async function reconcile(rejected: boolean): Promise<ResponseFor<'task.revise'> | undefined> {
      const { taskId, requestKey } = request
      const state = await call('revision.status', { taskId, requestKey }, token)
      if (!current() || !state.ok) return state.ok ? undefined : state
      if (state.status === 'cancelled') return { version: 1, ok: true, status: 'cancelled' }
      if (state.status === 'processing' || state.status === 'pending' || state.status === 'unknown') return state
      if (state.status === 'completed') {
        // Replay with the original fingerprint, including the confirmation id.
        return rejected || request.phase === 'preview' ? state : call('task.revise', request, token)
      }
      if (request.phase === 'confirm' && (rejected || state.status !== 'ready')) {
        // A hidden tab may reconcile a completed receipt, but may not
        // reopen the expired confirmation window on its own.
        if (document.hidden || visibleAtSubmit !== hiddenCount.current) {
          change()
          setFeedback('已关闭预览，请重新预览后确认。')
          return
        }
        const { previewId, ...original } = request
        request = { ...original, phase: 'preview' }
        expected.current = undefined
        outstanding.current = request
      }
      return call('task.revise', request, token)
    }
    try {
      let result = retry && editing ? await reconcile(false) : await call('task.revise', request, token)
      if (!current() || !result) return
      if (!result.ok && result.error === 'clarify' && request.phase === 'confirm') {
        result = await reconcile(true)
        if (!current() || !result) return
      }
      if (!result.ok) {
        if (result.error === 'disconnected' && request.mode === 'rewrite') {
          // A disconnected process need not have accepted the request. Only
          // a proven terminal state may release the original key here.
          const state = await call('revision.status', { taskId: request.taskId, requestKey: request.requestKey }, token)
          if (!current()) return
          if (!state.ok && state.error === 'unauthenticated') return logout()
          if (!state.ok && state.error === 'forbidden') return denied('revise')
          // Another session can change consent and the draft independently.
          // Refresh the header even when the original target cannot be read.
          window.dispatchEvent(new Event('agent-settings-changed'))
          if (!state.ok && state.error === 'stale') return await checkStale(request, current, state, true)
          if (!state.ok) result = state
        }
        if (result.error === 'stale') {
          if (request.phase === 'ask') window.dispatchEvent(new Event('agent-settings-changed'))
          await checkStale(request, current, result)
          return
        }
        if (result.error === 'unavailable' || agentError(result.error)) {
          if (result.error === 'disconnected' && request.mode !== 'rewrite') window.dispatchEvent(new Event('agent-settings-changed'))
          if (request.phase === 'confirm') outstanding.current = request
          setRetry(request)
          setFeedback(result.error === 'disconnected' ? '助手未连接。请检查上方「助手设置」，再用原请求重试。' :
            agentError(result.error) ?? '暂时无法核对请求结果。请恢复连接后用原请求重试。')
          return
        }
        setRetry(undefined)
        outstanding.current = undefined
        expected.current = undefined
        if (result.error === 'unauthenticated') return logout()
        if (result.error === 'forbidden') return denied('revise')
        if (result.error === 'reselect') await reselect(origin, 'revise')
        else if (result.error === 'conflict') setFeedback('请求编号冲突，请核对版本记录后再试。')
        else if (result.error === 'clarify') setFeedback(request.phase === 'confirm' ?
          '预览已失效，请重新预览后确认。' : request.phase === 'ask' ?
          '请补充问题。核对资料请选择「只复核」。' : '请明确要修改的内容。原稿未改动。')
        else setFeedback('无法改稿，请检查权限或重新登录。')
        return
      }
      if (result.status === 'preview') {
        const literal = request.mode === 'replace' && request.literal === true
        if (request.phase !== 'preview' || result.requestKey !== request.requestKey || !result.replacement ||
            (literal ? result.engine !== 'direct' || request.instruction !== result.replacement :
              request.mode !== 'rewrite' || result.engine === 'direct')) {
          change()
          return setFeedback('预览与要求不符，请重新预览。')
        }
        // A reply can be held in transit while the session or head changes.
        const fresh = await call('task.read', { taskId: request.taskId }, token)
        if (!current()) return
        if (!fresh.ok) {
          if (fresh.error === 'unauthenticated') return logout()
          if (fresh.error === 'forbidden') return denied('revise')
          setRetry(request)
          return setFeedback('暂时无法核对底稿，请用原请求重试。')
        }
        if (!matchesSelection(fresh,request)) {
          reset()
          refresh(fresh)
          return setFeedback('稿件或选区已更新，请重新选择。要求已保留。')
        }
        if (Date.now() >= result.expiresAt) {
          const expired = { ...request, previewId: result.previewId }
          outstanding.current = expired
          setRetry(undefined)
          await expire(expired)
          return
        }
        const confirm: Edit = { ...request, phase: 'confirm', previewId: result.previewId }
        expected.current = undefined
        if (!preparing) setFeedback('原预览已失效。请核对新预览，再次确认后才会改稿。')
        outstanding.current = confirm
        setRetry(undefined)
        setPreview({ request: confirm, replacement: result.replacement, engine: result.engine, expiresAt: result.expiresAt })
        return
      }
      if (result.status === 'readonly') {
        outstanding.current = undefined
        expected.current = undefined
        setRetry(undefined)
        setFeedback(request.phase === 'ask' ? '用户授权助手 · ' + result.answer : result.answer)
        return
      }
      if (result.status === 'cancelled') {
        outstanding.current = undefined
        change()
        return setFeedback('预览已取消，请重新预览后确认。')
      }
      if (result.status !== 'completed') {
        setRetry(request)
        setFeedback(result.status === 'pending' ? '等待本人批准。' :
          result.status === 'processing' ? '正在处理，请稍后核对。' : '执行结果待核对，请保留原请求。')
        return
      }
      const read = await call('task.read', { taskId: request.taskId }, token)
      if (!current()) return
      if (!read.ok && read.error === 'unauthenticated') return logout()
      if (!read.ok && read.error === 'forbidden') return denied('revise')
      const v = read.ok && verifiedRevision(read,request,result,expected.current)
      if (!read.ok || !v || read.history.find(item => item.versionId === revision.versionId)?.body !== revision.body) {
        outstanding.current = request
        setRetry(request)
        setFeedback('暂时无法核对新版，请用原请求重试。')
        return
      }
      outstanding.current = undefined
      setInstruction('')
      saved(read, '已从 V' + result.sourceRevision + ' 生成 V' + v.number + '，只改了引用处。', v.versionId)
    } finally {
      if (pre.current === origin) {
        if (preparing && (!outstanding.current || outstanding.current.requestKey === request.requestKey)) setBuilding(false)
        if (!preparing) setBusy(false)
      }
    }
  }

  function selectAction(next: 'review' | 'edit' | 'ask') {
    if (next === action) return
    change()
    setAction(next)
    setMode(undefined)
    setIds([])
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
      {active && <>
        <div className="reply-options" role="group" aria-label="选择操作">
          <button type="button" className="review-mode" aria-pressed={reviewing} disabled={busy}
            onClick={() => selectAction('review')}>只复核</button>
          {range && <>
            <button type="button" className="review-mode" aria-pressed={editing} disabled={busy}
              onClick={() => selectAction('edit')}>改稿</button>
            <button type="button" className="review-mode" aria-pressed={action === 'ask'} disabled={busy}
              onClick={() => selectAction('ask')}>问字数或原意</button>
          </>}
        </div>
        {editing && <div className="reply-options" role="group" aria-label="选择改稿方式">
          <button type="button" className="review-mode" aria-pressed={mode === 'replace'} disabled={busy}
            onClick={() => { if (mode !== 'replace') { change(); setMode('replace') } }}>逐字替换</button>
          <button type="button" className="review-mode" aria-pressed={mode === 'rewrite'} disabled={busy}
            onClick={() => { if (mode !== 'rewrite') { change(); setMode('rewrite') } }}>助手改写</button>
        </div>}
        {(action || !instruction.trim()) && <small className="review-intent">{reviewing ? '只复核，不改稿。助手会收到核对原句、问题和勾选的资料。' :
          editing ? mode === 'replace' ? '直接输入替换原文，标点和换行原样保留。先预览，确认后另存新版。' :
          mode === 'rewrite' ? '仅将选句和要求交给已授权的助手。先预览，确认后另存新版。' : '请选择逐字替换或助手改写。' :
          action === 'ask' ? '仅将选句和问题交给已授权的助手，不改稿。' :
          whole ? '请点「只复核」。改稿请在正文中选择要改的文字。' : '请先选择操作，再发送要求。'}</small>}
      </>}
      {whole && <label className="review-focus">核对原句
        <textarea ref={focusField} aria-label="核对原句" rows={1} value={focus} maxLength={8000} disabled={busy}
          placeholder="粘贴本版中要核对的原句" onChange={e => { setFocus(e.target.value); change() }}/>
      </label>}
      <textarea ref={field} rows={2} aria-label="改稿要求" aria-description="可提问或单独提出修改要求" value={instruction} disabled={busy}
        maxLength={8000} placeholder={whole || reviewing ? '想核对什么？例如“这个功能上线了吗？”' :
          mode === 'replace' ? '输入完整的新正文，例如“几点出发？”' :
          mode === 'rewrite' ? '例如“把这句改得口语一点”' : action === 'ask' ? '例如“这句话有多少字？”' : '输入问题或改稿要求'}
        onChange={e => { setInstruction(e.target.value); change() }}/>
      {reviewing && <ReviewSources draft={draft} actor={actor} ids={ids} busy={busy}
        change={next => { setIds(next); change() }}/>}
      {preview && <section className="edit-preview" ref={previewCard} aria-label="改稿预览" aria-live="polite">
        <strong>底稿 V{revision.number} · {preview.engine === 'direct' ? '逐字替换' :
          preview.engine === 'builtin' ? '历史内置改写' : '助手改写'}</strong>
        <small>原句</small><div aria-label="原句">{preview.request.excerpt}</div>
        <small>替换后</small><div aria-label="替换后">{preview.replacement}</div>
        <small>仅改这处，另存 V{last.number + 1} · 预览至 {new Date(preview.expiresAt).toLocaleTimeString('zh-CN')}</small>
      </section>}
      <div className="tools">
        {preview || building || (!busy && retry && 'mode' in retry && retry.mode) ?
          <button type="button" onClick={() => change(true)}>取消预览</button> :
          !busy && retry && !editing ? <button type="button" onClick={() => change()}>放弃原请求</button> :
          <small>当前最新 V{last.number}</small>}
        {preview ? <button type="button" className="primary" onClick={e => { e.preventDefault(); void send() }}>确认改稿</button> :
          <button className="primary" disabled={busy || building || !active || !action || !instruction.trim() ||
              (editing && !mode) || (whole && !focus.trim())}>
            {building ? '正在预览…' : busy ? '正在核对…' : retry ? '原请求重试' : editing ? '预览改稿' : '发送'}<ArrowUp size={16}/>
          </button>}
      </div>
      {!action && active && instruction.trim() && !feedback && <p role="alert">
        {range ? '请先选择「只复核」「改稿」或「问字数或原意」。' : '请点「只复核」。改稿请在正文中选择要改的文字。'}
      </p>}
      {feedback && <p role="alert">{feedback}</p>}
    </form>}
    {!busy && <ReviewHistory key={'reviews-' + (entry?.reviewId ?? revision.versionId)} taskId={draft.taskId}
      token={token} actor={actor} logout={logout} denied={denied} initial={entry}/>}
  </>
}
