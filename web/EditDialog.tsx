import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, X } from 'lucide-react'
import { call } from '../src/client.ts'
import type { Success } from '../packages/contracts/index.ts'

export type Draft = Success<'task.read'>
export type Message = Draft['discussion'][number]
type Listing = Success<'task.list'>
type Choice = Listing['tasks'][number]
export type Action =
  | { kind: 'append', instruction: string, addition: string, title?: string, draft?: Draft, versionId?: string }
  | { kind: 'note', text: string, draft?: Draft }
  | { kind: 'move', message: Message }
  | { kind: 'command', text: string, title?: string }

export const date = (time: number) => new Date(time).toLocaleString('zh-CN', {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
})

// Recognise a small, explicit local command. The user still chooses the task,
// checks the base and can correct the extracted sentence before committing.
export function continuation(text: string): Action & { kind: 'append' } {
  const match = text.trim().match(/^(?:请)?(?:给|为|在)?[「“《"]?(.+?)[」”》"]?(?:里|中|末尾)?(?:补一句|加一句|追加一句|追加)[：:\s]*[「“"]?([\s\S]*?)$/u)
  return { kind: 'append', instruction: text, addition: match ? match[2]!.replace(/[」”"]。?$/u, '') : text,
    title: match?.[1]?.trim() }
}

export function EditDialog({ action, token, cancel, saved, openCommand }: {
  action: Action
  token: string
  cancel: (draft: string) => void
  openCommand: (draft: Draft, instruction: string) => void
  saved: (draft: Draft, notice: string, versionId?: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const command = action.kind === 'command'
  const moving = action.kind === 'move'
  const writing = action.kind === 'append'
  const original = moving ? action.message.text : writing ? action.instruction : action.text
  const [text, setText] = useState(writing ? action.addition : original)
  const [selected, setSelected] = useState(moving || command ? undefined : action.draft)
  const [baseId, setBaseId] = useState(writing ? action.versionId : undefined)
  const [listing, setListing] = useState<Listing>()
  const [filter, setFilter] = useState(writing || command ? action.title : undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const [retry, setRetry] = useState(false)
  const pending = useRef<{ signature: string, requestKey: string } | null>(null)
  const latest = selected?.history.at(-1)
  const base = baseId ? selected?.history.find(entry => entry.versionId === baseId) : latest
  const instruction = (writing || command) && original.trim() ? original : '在底稿末尾追加文字'
  const heading = command ? '选择任务' : writing ? '续写原稿' : moving ? '纠正归类' : '补充文字资料'

  async function choose(title?: string, cursor?: Listing['next']) {
    setBusy(true)
    setFilter(title)
    setError('')
    setStale(false)
    setRetry(false)
    setSelected(undefined)
    setBaseId(undefined)
    if (!cursor) setListing(undefined)
    const page = writing || command ? await call('task.choose', { instruction, title, cursor, limit: 8 }, token) :
      await call('task.list', { cursor, limit: 8 }, token)
    if (page.ok) {
      const tasks = moving ? page.tasks.filter(task => task.taskId !== action.message.taskId) : page.tasks
      setListing({ ...page, tasks: [...(cursor ? listing!.tasks : []), ...tasks] })
    } else setError('暂时无法读取任务，请检查连接后重新选择。')
    setBusy(false)
  }

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    if (!selected) void choose(filter)
    return () => element.close()
  }, [])

  async function select(task: Choice) {
    setBusy(true)
    setError('')
    const draft = await call('task.read', { taskId: task.taskId }, token)
    if (!draft.ok || draft.history.at(-1)?.versionId !== task.versionId) {
      setError('任务不可用或版本已更新，请重新选择。')
      setStale(true)
    } else if (command) {
      openCommand(draft, instruction)
    } else {
      setSelected(draft)
      setBaseId(task.versionId)
      dialog.current?.scrollTo(0, 0)
    }
    setBusy(false)
  }

  async function confirm() {
    if (command || busy || stale || !selected || !base || !latest || !text.trim()) return
    setBusy(true)
    setError('')
    const taskId = selected.taskId
    const operation = writing ? 'task.append' : moving ? 'message.move' : 'task.note'
    const body = writing ? { taskId, baseVersionId: base.versionId, expectedLatestVersionId: latest.versionId,
      instruction, text } : moving ? { taskId: action.message.taskId, targetTaskId: taskId,
      messageId: action.message.messageId } : { taskId, text }
    const signature = JSON.stringify([operation, body])
    if (pending.current?.signature !== signature) pending.current = { signature, requestKey: crypto.randomUUID() }
    const result = await call(operation, { ...body, requestKey: pending.current.requestKey }, token)
    const draft = result.ok ? await call('task.read', { taskId: result.taskId }, token) : result
    setBusy(false)
    if (!result.ok || !draft.ok) {
      const reason = !result.ok ? result.error : 'unavailable'
      setRetry(reason === 'unavailable')
      setStale(reason !== 'invalid' && reason !== 'unavailable')
      setError(reason === 'unavailable' ? '未能确认保存。请恢复连接后用原请求重试。' :
        reason === 'conflict' ? '版本或归类已更新，未提交本次修改。请重新选择。' :
        reason === 'invalid' ? '请检查文字格式和长度。' : '任务已失效或没有操作权限，请重新选择。')
      return
    }
    // A later edit may already be the head by the time a lost response is
    // recovered. Show exactly the version acknowledged by this receipt.
    if ('versionId' in result) {
      const committed = draft.history.find(v => v.versionId === result.versionId)
      if (!committed || !('receiptId' in committed) || committed.receiptId !== result.receiptId ||
          committed.sourceId !== result.messageId) {
        setRetry(true)
        setError('未能核对保存记录，请用原请求重试。')
        return
      }
      saved(draft, '已按要求追加文字', result.versionId)
    } else {
      saved(draft, moving ? '已纠正归类，来源和权限保持不变' : '资料已归档，稿件版本未变')
    }
  }

  function close() {
    if (!busy) cancel(moving ? '' : writing && original.trim() ? original : text)
  }
  return <dialog ref={dialog} aria-label={heading} onCancel={event => { event.preventDefault(); close() }}>
    <div className="dialogtitle"><h2>{heading}</h2>
      <button aria-label="关闭" disabled={busy} onClick={close}><X size={19}/></button></div>
    {original.trim() && <div className="request"><small>{writing || command ? '你的要求' : moving ? '所选消息' : '文字资料'}</small>{original}</div>}
    {!selected ? <>
      <h3>{command ? '请先核对任务，再发送要求' : writing ? '请选择要续写的任务' : '请选择归入的任务'}</h3>
      {filter && <p>按「{filter}」匹配，请核对时间和节选。</p>}
      <div className="choices">
        {listing?.tasks.map(task => <button key={task.taskId} disabled={busy || stale} onClick={() => select(task)}>
          <span><strong>{task.title} · V{task.number}</strong><small>{date(task.updatedAt)} · {task.taskId.slice(0, 8)}</small>
            <span className="excerpt">{task.excerpt}</span></span><ArrowRight size={17}/>
        </button>)}
      </div>
      {!busy && listing && !listing.tasks.length && <p>没有找到匹配的任务。</p>}
      {listing?.next && <button disabled={busy} onClick={() => choose(filter, listing.next)}>加载更多任务</button>}
      {filter && <button disabled={busy} onClick={() => choose()}>从所有任务中选择</button>}
    </> : <>
      <div className="base">
        <small>{writing ? '选定底稿' : '归入任务'} · {selected.taskId.slice(0, 8)} · {date(selected.createdAt)}</small>
        <strong>{selected.title} · V{base?.number}</strong>
        <pre>{base?.body}</pre>
        {writing && selected.history.length > 1 && <label>选择底稿
          <select value={base?.versionId} disabled={busy || retry || stale} onChange={event => setBaseId(event.target.value)}>
            {selected.history.map(v => <option key={v.versionId} value={v.versionId}>V{v.number}</option>)}
          </select> 最新为 V{latest?.number}</label>}
      </div>
      {moving ? <p>只改变这条消息的归类，保留原消息、版本来源和资料权限。</p> :
        <label>{writing ? '追加的正文' : '资料正文'}
          <textarea aria-label={writing ? '追加的正文' : '资料正文'} maxLength={8000} value={text}
            disabled={busy || retry} onChange={event => setText(event.target.value)}/>
          <small>{writing ? '本地操作只在所选底稿末尾另起一行，原样加入上方正文。' : '只归档这段文字，不生成新版本。'}</small>
        </label>}
    </>}
    {error && <p role="alert">{error}</p>}
    <div className="actions">
      <button disabled={busy} onClick={close}>取消</button>
      {(selected || error) && !retry && <button disabled={busy} onClick={() => choose(filter)}>
        <ChevronLeft size={16}/>重新选择</button>}
      {selected && <button disabled={busy || stale || !text.trim()} className="primary" onClick={confirm}>
        {busy ? '正在核对…' : retry ? '原请求重试' : writing ? '确认生成 V' + (latest!.number + 1) : moving ? '确认纠正' : '只归档'}
      </button>}
      {!selected && busy && <small>正在读取…</small>}
    </div>
  </dialog>
}
