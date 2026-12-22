import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, X } from 'lucide-react'
import { call } from '../src/client.ts'
import type { RequestFor, Success } from '../packages/contracts/index.ts'
import { AgentSettings, agentError } from './AgentSettings.tsx'

export type Draft = Success<'task.read'>
export type Message = Draft['discussion'][number]
type Listing = Success<'task.list'>
type Choice = Listing['tasks'][number]
export type Action =
  | { kind: 'append', instruction: string, addition: string, draft?: Draft, versionId?: string }
  | { kind: 'whole', instruction: string, draft?: Draft, versionId?: string, sourceId?: string }
  | { kind: 'shorten', draft: Draft, versionId: string }
  | { kind: 'note', text: string, draft?: Draft }
  | { kind: 'move', message: Message }

export const date = (time: number) => new Date(time).toLocaleString('zh-CN', {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
})

type Proposal = {
  operation: 'task.continue' | 'task.shorten'
  request: RequestFor<'task.continue' | 'task.shorten'>
  previewId?: string
  body?: string
  expiresAt?: number
}

type Suggestion = NonNullable<Success<'task.choose'>['suggestions']>[number]
type Directory = {
  keyFor: (signature: string) => string
  retire: (signature: string, key: string) => void
  open: (draft: Draft, versionId: string, instruction: string) => void
  denied: () => void
}

const operation = { open: '打开', continue: '继续修改', shorten: '缩短', finalize: '定稿', note: '补充资料' }

function TargetSuggestions({ tasks, instruction, token, directory, select, logout, locked, invalidate }: {
  tasks: Choice[], instruction: string, token: string, directory: Directory, locked: boolean,
  select: (task: Choice, suggestion: Suggestion) => void, logout: () => void, invalidate: () => void
}) {
  const panel = useRef<HTMLDetailsElement>(null)
  const [allowed, setAllowed] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState<string>()
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const approved = tasks.filter(task => allowed.includes(task.taskId))
  const retry = !!issue && ['unknown','unavailable','disconnected','paused','unbound'].includes(issue)

  async function suggest() {
    if (locked || busy || !approved.length || approved.length > 8) return
    const targets = approved.map(({ taskId, versionId }) => ({ taskId, versionId }))
    const signature = JSON.stringify([instruction, targets])
    const requestKey = directory.keyFor(signature)
    setBusy(true)
    setIssue(undefined)
    const result = await call('task.choose', { instruction, requestKey, targets }, token)
    if (!panel.current) return
    setBusy(false)
    if (!result.ok) {
      if (result.error === 'unauthenticated') return logout()
      if (result.error === 'forbidden') return directory.denied()
      if (result.error === 'stale') directory.retire(signature, requestKey)
      if (result.error === 'stale' || result.error === 'conflict') return invalidate()
      return setIssue(result.error)
    }
    if (result.instruction !== instruction || !result.suggestions?.length ||
        !result.suggestions.every(item => {
          const task = approved[item.index]
          return task && task.taskId === item.taskId && item.number <= task.number &&
            (item.number !== task.number || item.versionId === task.versionId)
        })) return setIssue('clarify')
    setSuggestions(result.suggestions)
  }

  return <details className="target-picker" ref={panel}>
    <summary>请助手建议底稿</summary>
    <p>只向已授权的 Claude Code 发送上方完整要求、勾选任务的标题和最新版号，最多 8 项。编号和稿件节选留在本机。内容可能发往云端并产生费用。</p>
    {tasks.map(task => {
      const checked = allowed.includes(task.taskId)
      return <label key={task.taskId}>
        <input type="checkbox" disabled={busy || locked || (!checked && allowed.length >= 8)} checked={checked}
          onChange={() => {
            setAllowed(checked ? allowed.filter(id => id !== task.taskId) : [...allowed, task.taskId])
            setSuggestions([])
            setIssue(undefined)
          }}/>
        <span>{task.title} · V{task.number}<small>本机编号 {task.taskId.slice(0, 8)} · {date(task.updatedAt)}</small></span>
      </label>
    })}
    {!suggestions.length && <button className="primary" disabled={busy || locked || !approved.length} onClick={suggest}>
      {busy ? '正在获取建议…' : retry ? '重试获取建议' : '发送所选并获取建议'}
    </button>}
    {issue && <p role="alert">{agentError(issue) ?? (issue === 'unavailable' ?
      '未能确认结果，请用原请求重试。' : '助手未能确定底稿。请手动选择，或返回私聊补充要求。')}</p>}
    {(issue === 'disconnected' || issue === 'paused' || issue === 'unbound') && <AgentSettings token={token} logout={logout}/>}
    {!!suggestions.length && <div role="group" aria-label="助手建议">
      <p>助手建议 · 点选只打开对应版本。请核对正文，再决定下一步。</p>
      {suggestions.map((item, index) => {
        const task = approved[item.index]!
        return <button key={index} disabled={locked} onClick={() => select(task, item)}>
          <span><strong>{task.title} · V{item.number}</strong> · 建议{operation[item.action]}
            <small>本机编号 {task.taskId.slice(0, 8)} · 最新 V{task.number} 节选</small>
            <span className="excerpt">{task.excerpt}</span>
          </span><ArrowRight size={17}/>
        </button>
      })}
    </div>}
  </details>
}

export function EditDialog({ action, token, cancel, saved, logout, directory }: {
  directory?: Directory
  action: Action
  logout: () => void
  token: string
  cancel: (draft: string) => void
  saved: (draft: Draft, notice: string, versionId?: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const moving = action.kind === 'move'
  const whole = action.kind === 'whole'
  const shortening = action.kind === 'shorten'
  const writing = action.kind === 'append' || whole || shortening
  const original = moving ? action.message.text : whole ? action.instruction :
    action.kind === 'append' ? action.addition : shortening ? '' : action.text
  const [text, setText] = useState(whole || shortening ? '' : original)
  const [instruction, setInstruction] = useState(whole ? action.instruction : '')
  const [selected, setSelected] = useState(moving ? undefined : action.draft)
  const paused = whole && selected?.continuationPaused
  const [baseId, setBaseId] = useState(writing ? action.versionId : undefined)
  const [listing, setListing] = useState<Listing>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const [disconnected, setDisconnected] = useState(false)
  const [retry, setRetry] = useState<'write' | 'preview' | 'confirm' | 'cancel'>()
  const [preview, setPreview] = useState<Proposal>()
  const active = useRef<Proposal | undefined>(undefined)
  const pending = useRef<{ signature: string, requestKey: string } | null>(null)
  const latest = selected?.history.at(-1)
  const replying = whole && !!action.sourceId && selected === action.draft
  const candidates = selected?.history.filter(v => !replying || v.sourceId === action.sourceId) ?? []
  const base = writing ? candidates.find(entry => entry.versionId === baseId) : latest
  const file = selected?.files.find(entry => entry.versionId === base?.versionId)
  const heading = shortening ? '缩短稿件' : whole ? '私聊 · 继续修改' : writing ? '续写原稿' : moving ? '纠正归类' : '补充文字资料'
  const locked = busy || !!retry || !!preview

  async function choose(cursor?: Listing['next']) {
    setBusy(true)
    setError('')
    setStale(false)
    setDisconnected(false)
    setRetry(undefined)
    setSelected(undefined)
    setBaseId(undefined)
    if (!cursor) setListing(undefined)
    const page = writing ? await call('task.choose', { instruction: '选择底稿', cursor, limit: 8 }, token) :
      await call('task.list', { cursor, limit: 8 }, token)
    if (!dialog.current) return
    if (!page.ok && page.error === 'unauthenticated') return logout()
    if (page.ok) {
      const tasks = moving ? page.tasks.filter(task => task.taskId !== action.message.taskId) : page.tasks
      setListing({ ...page, tasks: [...(cursor ? listing!.tasks : []), ...tasks] })
    } else setError('暂时无法读取任务，请检查连接后重新选择。')
    setBusy(false)
  }

  const retireVisiblePreview = useEffectEvent(() => {
    if (active.current) void retire(false)
  })

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    if (!selected) void choose()
    function hide() {
      if (document.hidden) retireVisiblePreview()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      element.close()
      retireVisiblePreview()
    }
  }, [])

  useEffect(() => {
    if (!preview?.expiresAt) return
    dialog.current?.querySelector('.edit-preview')?.scrollIntoView({ block: 'nearest' })
    const timer = window.setTimeout(() => {
      if (active.current === preview) void retire(false, true)
    }, Math.max(0, preview.expiresAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [preview])

  async function select(task: Choice, suggestion?: Suggestion) {
    setBusy(true)
    setError('')
    const draft = await call('task.read', { taskId: task.taskId }, token)
    if (!dialog.current) return
    if (!draft.ok && draft.error === 'unauthenticated') return logout()
    if (!draft.ok && draft.error === 'forbidden' && directory) return directory.denied()
    if (!draft.ok || draft.taskId !== task.taskId || draft.history.at(-1)?.versionId !== task.versionId ||
        (suggestion && (draft.title !== task.title || draft.history.at(-1)?.number !== task.number ||
          !draft.history.some(v => v.versionId === suggestion.versionId && v.number === suggestion.number) ||
          !draft.files.some(file => file.versionId === suggestion.versionId)))) {
      setError('任务不可用或版本已更新，请重新选择。')
      setStale(true)
    } else if (suggestion && directory) {
      return directory.open(draft, suggestion.versionId, instruction)
    } else {
      setSelected(draft)
      // The card explicitly identifies its current version. A continuation
      // requires an independent version choice, even when titles are unique.
      setBaseId(whole ? undefined : task.versionId)
      dialog.current.scrollTo(0, 0)
    }
    setBusy(false)
  }

  function fail(reason: string, phase: 'write' | 'preview' | 'confirm') {
    if (reason === 'unauthenticated') return logout()
    const uncertain = reason === 'unavailable' || reason === 'unknown'
    setRetry(uncertain ? phase : undefined)
    if (reason === 'forbidden') {
      setSelected(undefined)
      setListing(undefined)
    }
    if (phase === 'confirm' && !uncertain) setPreview(undefined)
    setStale(['stale', 'reselect', 'conflict', 'forbidden'].includes(reason))
    setError(agentError(reason) ?? (reason === 'unavailable' ? '未能确认结果。请恢复连接后用原请求重试。' :
      reason === 'clarify' ? '请补充要求，再重新预览。' :
      reason === 'stale' || reason === 'reselect' ? '底稿或最新版本已变化，要求已保留，请重新选择。' :
      reason === 'conflict' ? '版本或归类已更新，请重新选择。' :
      reason === 'invalid' ? '请检查文字格式和长度。' : '任务已失效或没有操作权限，请重新选择。'))
  }

  async function savePlain() {
    if (busy || stale || !selected || !base || !latest || !text.trim() || shortening) return
    setBusy(true)
    setError('')
    const taskId = selected.taskId
    const operation = writing ? 'task.append' : moving ? 'message.move' : 'task.note'
    const body = writing ? { taskId, baseVersionId: base.versionId, expectedLatestVersionId: latest.versionId,
      instruction: '在底稿末尾追加文字', text } : moving ? { taskId: action.message.taskId, targetTaskId: taskId,
      messageId: action.message.messageId } : { taskId, text }
    const signature = JSON.stringify([operation, body])
    if (pending.current?.signature !== signature) pending.current = { signature, requestKey: crypto.randomUUID() }
    const result = await call(operation, { ...body, requestKey: pending.current.requestKey }, token)
    if (!dialog.current) return
    const draft = result.ok ? await call('task.read', { taskId: result.taskId }, token) : result
    if (!dialog.current) return
    setBusy(false)
    if (!result.ok || !draft.ok) return fail(draft.ok ? 'unavailable' : draft.error, 'write')
    if (draft.taskId !== taskId || result.taskId !== taskId) return fail('unavailable', 'write')
    if ('versionId' in result) {
      const committed = draft.history.find(v => v.versionId === result.versionId)
      if (!committed || !('receiptId' in committed) || committed.receiptId !== result.receiptId ||
          committed.sourceId !== result.messageId || committed.baseVersionId !== base.versionId ||
          committed.body !== base.body + '\n' + text) return fail('unavailable', 'write')
      saved(draft, '已按要求追加文字', result.versionId)
    } else {
      saved(draft, moving ? '已纠正归类，来源和权限保持不变' : '资料已归档，稿件版本未变')
    }
  }

  // Retire the exact operation even if generation is still in flight. A late
  // response cannot reopen a cancelled preview or confirm a different input.
  async function retire(close: boolean, expired = false) {
    const current = active.current
    if (!current) return
    active.current = undefined
    setPreview(undefined)
    setDisconnected(false)
    setRetry(undefined)
    setBusy(true)
    const result = await call(current.operation, { ...current.request, phase: 'cancel', previewId: current.previewId }, token)
    if (!dialog.current) return
    if (!result.ok && result.error === 'stale') return checkDraft(current.request.taskId)
    setBusy(false)
    if (!result.ok && result.error === 'unauthenticated') return logout()
    if (!result.ok && (result.error === 'unavailable' || result.error === 'unknown')) {
      active.current = current
      setRetry('cancel')
      return setError('暂时无法确认取消，请用原请求重试。')
    }
    if (result.ok && result.status === 'cancelled') {
      setError(expired ? '预览已过期，要求已保留，请重新预览后确认。' : '')
      if (close) cancel(instruction || text)
      return
    }
    setError('预览已关闭，无法确认取消结果。请重开任务核对。')
  }

  function sameSource(read: Draft) {
    return read.taskId === selected?.taskId && read.history.at(-1)?.versionId === latest?.versionId &&
      read.history.some(v => v.versionId === base?.versionId && v.sourceId === base.sourceId && v.body === base.body) &&
      read.files.some(f => f.versionId === base?.versionId && f.fileId === file?.fileId)
  }

  // A stale response can also mean a newer instruction with the same head.
  // Re-read only. Never renew a preview or retry a confirmation here.
  async function checkDraft(taskId: string) {
    active.current = undefined
    setPreview(undefined)
    setRetry(undefined)
    const read = await call('task.read', { taskId }, token)
    if (!dialog.current) return
    setBusy(false)
    if (!read.ok) {
      if (read.error === 'unauthenticated' || read.error === 'forbidden') return fail(read.error, 'preview')
      setStale(true)
      return setError('无法核实底稿，要求已保留，请重开任务核对。')
    }
    if (!sameSource(read)) return fail('stale', 'preview')
    setError('原预览已失效，要求已保留，请重新预览后确认。')
  }

  async function propose(phase: 'preview' | 'confirm') {
    if (busy || stale || !selected || !base || !latest || !instruction.trim() || paused) return
    const taskId = selected.taskId
    if (!file || (shortening && base !== latest)) return fail('reselect', phase)
    let current = active.current ?? preview
    if (phase === 'preview' && !current) {
      const common = { taskId, requestKey: crypto.randomUUID(), instruction, phase }
      current = shortening ? { operation: 'task.shorten', request: { ...common, versionId: base.versionId } } :
        { operation: 'task.continue', request: { ...common, baseVersionId: base.versionId,
          expectedLatestVersionId: latest.versionId, sourceId: base.sourceId, fileId: file.fileId } }
    }
    if (!current || (phase === 'confirm' && (!current.previewId || !current.body))) return
    if (phase === 'confirm' && !retry && Date.now() >= current.expiresAt!) return retire(false, true)
    const proposal = current
    setDisconnected(false)
    active.current = phase === 'preview' ? proposal : undefined
    const valid = () => !!dialog.current && (phase === 'confirm' || active.current === proposal)
    setBusy(true)
    setError('')
    const response = await call(proposal.operation, { ...proposal.request, phase, previewId: proposal.previewId }, token)
    if (!valid()) return
    if (!response.ok) {
      if (response.error === 'stale') return checkDraft(taskId)
      setBusy(false)
      if (!['unavailable', 'unknown', 'disconnected', 'paused', 'unbound'].includes(response.error)) active.current = undefined
      if (['disconnected','paused','unbound'].includes(response.error)) {
        setDisconnected(true)
        setRetry(phase)
        return setError(agentError(response.error)!)
      }
      return fail(response.error, phase)
    }
    if (response.status === 'pending' || response.status === 'cancelled') {
      setBusy(false)
      active.current = undefined
      setRetry(undefined)
      setPreview(undefined)
      return setError(response.status === 'pending' ? '等待本人批准。' : '本次预览已取消，要求已保留。')
    }
    const read = await call('task.read', { taskId }, token)
    if (!valid()) return
    setBusy(false)
    if (!read.ok || read.taskId !== taskId) {
      const reason = !read.ok && ['unauthenticated', 'forbidden'].includes(read.error) ? read.error : 'unavailable'
      if (reason !== 'unavailable') active.current = undefined
      return fail(reason, phase)
    }
    if (response.status === 'preview') {
      if (phase !== 'preview') return fail('unavailable', phase)
      const candidate = { ...proposal, previewId: response.previewId, body: response.body, expiresAt: response.expiresAt }
      active.current = candidate
      if (!response.body?.trim() || Date.now() >= response.expiresAt || document.hidden || !sameSource(read)) {
        await retire(false)
        if (dialog.current) setError('预览或底稿已失效，请核对任务后重新选择。')
        return
      }
      setRetry(undefined)
      setPreview(candidate)
      return
    }
    const committed = read.history.find(v => v.versionId === response.versionId)
    if (phase !== 'confirm' || !committed || !('receiptId' in committed) ||
        committed.receiptId !== response.receiptId || committed.baseVersionId !== base.versionId ||
        committed.body !== proposal.body || committed.instruction !== instruction ||
        ('messageId' in response ? response.taskId !== taskId || response.messageId !== committed.sourceId ||
          response.requestKey !== proposal.request.requestKey || response.baseVersionId !== base.versionId ||
          response.expectedLatestVersionId !== latest.versionId || response.resultRevision !== committed.number ||
          committed.continuation?.expectedLatestVersionId !== latest.versionId : response.number !== committed.number)) {
      return fail('unavailable', 'confirm')
    }
    saved(read, '已从 V' + base.number + (shortening ? ' 缩短文稿' : ' 续写稿件') + '，另存为 V' + committed.number + '。', committed.versionId)
  }

  function close() {
    if (retry === 'cancel') {
      active.current = undefined
      return cancel(instruction || text)
    }
    if (active.current) return void retire(true)
    if (!busy) cancel(moving ? '' : instruction || text)
  }
  const proposing = shortening || (whole && !paused && !text.trim())
  const canClose = !busy || !!active.current
  return <dialog ref={dialog} aria-label={heading} onCancel={event => { event.preventDefault(); close() }}>
    <div className="dialogtitle"><h2>{heading}</h2>
      <button aria-label="关闭" disabled={!canClose} onClick={close}><X size={19}/></button></div>
    {(!selected || paused || moving) && (whole ? instruction : text).trim() && <div className="request">
      <small>{whole ? '你的要求' : writing ? '追加正文' : moving ? '所选消息' : '文字资料'}</small>{whole ? instruction : text}
    </div>}
    {!selected ? <>
      {directory && instruction.trim() && !!listing?.tasks.length && !stale && <TargetSuggestions
        key={listing.tasks.length} tasks={listing.tasks} instruction={instruction} token={token} directory={directory}
        select={select} logout={logout} locked={busy} invalidate={() => {
          setStale(true)
          setError('目录、版本或助手授权已变化，要求已保留，请重新选择。')
        }}/>}
      <h3>{writing ? '请选择任务，核对时间、编号和节选' : '请选择归入的任务'}</h3>
      <div className="choices">
        {listing?.tasks.map(task => <button key={task.taskId} disabled={busy || stale} onClick={() => select(task)}>
          <span><strong>{task.title} · V{task.number}</strong><small>{date(task.updatedAt)} · {task.taskId.slice(0, 8)}</small>
            <span className="excerpt">{task.excerpt}</span></span><ArrowRight size={17}/>
        </button>)}
      </div>
      {!busy && listing && !listing.tasks.length && <p>没有找到匹配的任务。</p>}
      {listing?.next && <button disabled={busy} onClick={() => choose(listing.next)}>加载更多任务</button>}
    </> : <>
      <div className="base">
        <small>{writing ? '选定底稿' : '归入任务'} · {selected.taskId.slice(0, 8)} · {date(selected.createdAt)}</small>
        <strong>{selected.title}{base ? ' · V' + base.number : ' · 请选择版本'}</strong>
        {whole && !base && <p role="alert">{replying && candidates.length > 1 ? '这条原消息关联多版，请明确选择。' :
          '请核对任务并选择底稿。'}</p>}
        <pre>{base?.body}</pre>
        {writing && !shortening && (selected.history.length > 1 || !base) && <label>选择底稿
          <select value={base?.versionId ?? ''} disabled={locked || stale} onChange={event => {
            setBaseId(event.target.value)
            setError('')
          }}>
            {!base && <option value="" disabled>请选择</option>}
            {candidates.map(v => <option key={v.versionId} value={v.versionId}>V{v.number}</option>)}
          </select> 最新为 V{latest?.number}</label>}
      </div>
      {(shortening || (whole && !paused && !text.trim())) && <label className="ending">
        {shortening ? '缩短要求' : '整稿修改要求'}
        <textarea aria-label={shortening ? '缩短要求' : '整稿修改要求'} rows={2} maxLength={8000}
          value={instruction} disabled={locked} placeholder={shortening ? '希望缩短到什么程度？' : '希望怎样续写这版稿件？'}
          onChange={event => { setInstruction(event.target.value); setError('') }}/>
        <small>把这版正文和要求交给已授权的助手。先预览整稿，确认后才另存新版。</small>
      </label>}
      {paused && <p role="alert">助手续写已暂停，仍可查看历史、下载和追加正文。</p>}
      {moving ? <p>只改变这条消息的归类，保留原消息、版本来源和资料权限。</p> :
        !shortening && (!whole || paused || !instruction.trim()) && <label className={whole ? 'extra' : undefined}>
          {whole ? '或追加的正文' : writing ? '追加的正文' : '资料正文'}
          <textarea aria-label={writing ? '追加的正文' : '资料正文'} maxLength={8000} value={text}
            disabled={locked} onChange={event => { setText(event.target.value); setError('') }}/>
          <small>{writing ? '本地操作只在所选底稿末尾另起一行，原样加入上方正文。' : '只归档这段文字，不生成新版本。复核时可以勾选这份资料。'}</small>
        </label>}
      {preview && <section className="edit-preview" aria-label="整稿预览">
        <strong>用户授权助手 · 底稿 V{base?.number} · 预览 V{latest!.number + 1}</strong>
        <div aria-label="预览正文">{preview.body}</div>
        <small>预览至 {new Date(preview.expiresAt!).toLocaleTimeString('zh-CN')}</small>
      </section>}
    </>}
    {error && <p role="alert">{error}</p>}
    {disconnected && <AgentSettings token={token} logout={logout}/>}
    <div className="actions">
      <button disabled={!canClose} onClick={close}>{retry === 'confirm' || retry === 'cancel' ? '关闭' : '取消'}</button>
      {active.current && <button onClick={() => void retire(false)}>{retry === 'cancel' ? '原请求重试' : '取消预览'}</button>}
      {(selected || error) && !locked && <button disabled={busy} onClick={() => choose()}>
        <ChevronLeft size={16}/>重新选择</button>}
      {selected && retry !== 'cancel' && <button disabled={busy || stale || !base || (proposing ? !instruction.trim() : !text.trim())}
        className="primary" onClick={() => proposing ? propose(preview ? 'confirm' : 'preview') : savePlain()}>
        {busy ? '正在核对…' : retry ? '原请求重试' : proposing && !preview ? shortening ? '预览缩短' : '预览续写' :
          writing ? '确认生成 V' + (latest!.number + 1) : moving ? '确认纠正' : '只归档'}
      </button>}
      {!selected && busy && <small>正在读取…</small>}
    </div>
  </dialog>
}
