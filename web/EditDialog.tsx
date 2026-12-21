import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, X } from 'lucide-react'
import { endingRange, fromVersion, newEnding } from '../packages/contracts/draft.ts'
import { call } from '../src/client.ts'
import type { Success } from '../packages/contracts/index.ts'

export type Draft = Success<'task.read'>
export type Message = Draft['discussion'][number]
type Listing = Success<'task.list'>
type Choice = Listing['tasks'][number]
export type Action =
  | { kind: 'append', instruction: string, addition: string, title?: string, draft?: Draft, versionId?: string }
  | { kind: 'whole', instruction: string, title?: string, number?: number, draft?: Draft, versionId?: string, sourceId?: string }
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

export function wholeCommand(text: string): Extract<Action, { kind: 'whole' }> | undefined {
  const command = fromVersion(text)
  if (command) return { kind: 'whole', ...command }
  if (/^(?:请)?(?:把|将)?结尾/u.test(text.trim()) && !text.includes('\n')) return { kind: 'whole', instruction: text }
}

export function EditDialog({ action, token, cancel, saved, openCommand, logout }: {
  action: Action
  logout: () => void
  token: string
  cancel: (draft: string) => void
  openCommand: (draft: Draft, instruction: string) => void
  saved: (draft: Draft, notice: string, versionId?: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const command = action.kind === 'command'
  const moving = action.kind === 'move'
  const whole = action.kind === 'whole'
  const writing = action.kind === 'append' || whole
  const original = moving ? action.message.text : writing ? action.instruction : action.text
  const [text, setText] = useState(whole ? '' : writing ? action.addition : original)
  const [ending, setEnding] = useState(whole ? action.instruction : '')
  const [selected, setSelected] = useState(moving || command ? undefined : action.draft)
  const paused = whole && selected?.continuationPaused
  const replacing = whole && !paused && !!ending.trim()
  const [baseId, setBaseId] = useState(writing ? action.versionId : undefined)
  const [listing, setListing] = useState<Listing>()
  const [filter, setFilter] = useState(writing || command ? action.title : undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const [retry, setRetry] = useState(false)
  const pending = useRef<{ signature: string, requestKey: string } | null>(null)
  const latest = selected?.history.at(-1)
  const replying = whole && !!action.sourceId && selected === action.draft
  const candidates = selected?.history.filter(v => !replying || v.sourceId === action.sourceId) ?? []
  const base = baseId || whole ? candidates.find(entry => entry.versionId === baseId) : latest
  const file = selected?.files.find(entry => entry.versionId === base?.versionId)
  const instruction = (writing || command) && original.trim() ? original : '在底稿末尾追加文字'
  const heading = whole ? '私聊 · 继续修改' : command ? '选择任务' : writing ? '续写原稿' : moving ? '纠正归类' : '补充文字资料'

  async function choose(title?: string, cursor?: Listing['next']) {
    setBusy(true)
    setFilter(title)
    setError('')
    setStale(false)
    setRetry(false)
    setSelected(undefined)
    setBaseId(undefined)
    if (!cursor) setListing(undefined)
    const page = writing || command ? await call('task.choose', { instruction: whole ? ending.trim() || '选择旧稿' : instruction, title, cursor, limit: 8 }, token) :
      await call('task.list', { cursor, limit: 8 }, token)
    if (!page.ok && page.error === 'unauthenticated') return logout()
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
    if (!draft.ok && draft.error === 'unauthenticated') return logout()
    if (!draft.ok || draft.history.at(-1)?.versionId !== task.versionId) {
      setError('任务不可用或版本已更新，请重新选择。')
      setStale(true)
    } else if (command) {
      openCommand(draft, instruction)
    } else {
      setSelected(draft)
      // A B02 append explicitly picks the version displayed on the task card.
      // Whole-draft instructions never substitute that head for a missing source.
      setBaseId(whole && !text ? draft.history.find(v => v.number === action.number)?.versionId : task.versionId)
      dialog.current?.scrollTo(0, 0)
    }
    setBusy(false)
  }

  async function confirm() {
    if (command || busy || stale || !selected || !base || !latest || (!replacing && !text.trim())) return
    if (replacing && !file) {
      setStale(true)
      setError('原稿文件不可用，要求已保留，请重新选择。')
      return
    }
    if (replacing && (!newEnding(ending) || selected.continuationPaused)) {
      setError('请用“把结尾改为『新句』”明确写出一句新结尾。稿件未改动。')
      return
    }
    setBusy(true)
    setError('')
    const taskId = selected.taskId
    const operation = replacing ? 'task.continue' : writing ? 'task.append' : moving ? 'message.move' : 'task.note'
    const body = replacing ? { taskId, baseVersionId: base.versionId, expectedLatestVersionId: latest.versionId,
      sourceId: base.sourceId, fileId: file!.fileId, instruction: ending } : writing ? { taskId, baseVersionId: base.versionId, expectedLatestVersionId: latest.versionId,
      instruction: paused ? '在底稿末尾追加文字' : instruction, text } : moving ? { taskId: action.message.taskId, targetTaskId: taskId,
      messageId: action.message.messageId } : { taskId, text }
    const signature = JSON.stringify([operation, body])
    if (pending.current?.signature !== signature) pending.current = { signature, requestKey: crypto.randomUUID() }
    const result = await call(operation, { ...body, requestKey: pending.current.requestKey }, token)
    if (result.ok && 'status' in result && result.status === 'pending') {
      setBusy(false)
      setError('等待本人批准。')
      return
    }
    const draft = result.ok ? await call('task.read', { taskId: result.taskId }, token) : result
    if (!dialog.current) return
    setBusy(false)
    if (!result.ok || !draft.ok) {
      const reason = !result.ok ? result.error : 'unavailable'
      if (!draft.ok && draft.error === 'unauthenticated') return logout()
      if (whole && reason === 'forbidden') {
        setSelected(undefined)
        setListing(undefined)
      }
      setRetry(reason === 'unavailable')
      setStale(!['invalid', 'unavailable', 'clarify'].includes(reason))
      setError(reason === 'unavailable' ? '未能确认保存。请恢复连接后用原请求重试。' :
        reason === 'clarify' ? '请写出与原稿不同的新结尾。要求已保留。' :
        reason === 'stale' || reason === 'reselect' ? '底稿或最新版本已变化，要求已保留，请重新选择。' :
        reason === 'conflict' ? '版本或归类已更新，未提交本次修改。请重新选择。' :
        reason === 'invalid' ? '请检查文字格式和长度。' : '任务已失效或没有操作权限，请重新选择。')
      return
    }
    // A later edit may already be the head by the time a lost response is
    // recovered. Show exactly the version acknowledged by this receipt.
    if ('versionId' in result) {
      const committed = draft.history.find(v => v.versionId === result.versionId)
      if (!committed || !('receiptId' in committed) || committed.receiptId !== result.receiptId ||
          committed.sourceId !== result.messageId || (replacing && (committed.baseVersionId !== base.versionId ||
            committed.continuation?.expectedLatestVersionId !== latest.versionId || committed.instruction !== ending))) {
        setRetry(true)
        setError('未能核对保存记录，请用原请求重试。')
        return
      }
      saved(draft, replacing ? '已从 V' + base.number + ' 改写结尾，另存为 V' + committed.number + '。' :
        '已按要求追加文字', result.versionId)
    } else {
      saved(draft, moving ? '已纠正归类，来源和权限保持不变' : '资料已归档，稿件版本未变')
    }
  }

  function close() {
    if (!busy) cancel(moving ? '' : whole ? ending || text : writing && original.trim() ? original : text)
  }
  return <dialog ref={dialog} aria-label={heading} onCancel={event => { event.preventDefault(); close() }}>
    <div className="dialogtitle"><h2>{heading}</h2>
      <button aria-label="关闭" disabled={busy} onClick={close}><X size={19}/></button></div>
    {(!whole || !selected || paused) && (whole ? ending : original).trim() && <div className="request">
      <small>{writing || command ? '你的要求' : moving ? '所选消息' : '文字资料'}</small>{whole ? ending : original}
    </div>}
    {!selected ? <>
      <h3>{whole && action.number ? '请选择要修改的任务 · 第 ' + action.number + ' 版' : command ? '请先核对任务，再发送要求' : writing ? '请选择要续写的任务' : '请选择归入的任务'}</h3>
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
        <strong>{selected.title}{base ? ' · V' + base.number : ' · 请选择版本'}</strong>
        {whole && !base && <p role="alert">{replying && candidates.length > 1 ? '这条原消息关联多版，请明确选择。' :
          action.number ? '未找到第 ' + action.number + ' 版，请重新选择。' : '请核对任务并选择底稿。'}</p>}
        <pre>{base?.body}</pre>
        {writing && (selected.history.length > 1 || !base) && <label>选择底稿
          <select value={base?.versionId ?? ''} disabled={busy || retry || stale} onChange={event => {
            setBaseId(event.target.value)
            setError('')
          }}>
            {!base && <option value="" disabled>请选择</option>}
            {candidates.map(v => <option key={v.versionId} value={v.versionId}>V{v.number}</option>)}
          </select> 最新为 V{latest?.number}</label>}
      </div>
      {whole && !selected.continuationPaused && !text && <label className="ending">
        整稿修改要求
        <textarea aria-label="整稿修改要求" rows={2} maxLength={8000} value={ending} disabled={busy || retry}
          placeholder="把结尾改为『周五，一起开拍！』" onChange={e => { setEnding(e.target.value); setError('') }}/>
        {base && newEnding(ending) && <small className="previous-ending">原结尾 · {endingRange(base.body).excerpt}</small>}
        <small>本地只替换末行最后一句，保留前文与附注。请用『 』括住新句。</small>
      </label>}
      {whole && selected.continuationPaused && <p role="alert">改写结尾已暂停，仍可查看历史与下载。</p>}
      {moving ? <p>只改变这条消息的归类，保留原消息、版本来源和资料权限。</p> :
        !replacing && <label className={whole ? 'extra' : undefined}>{whole ? '或追加的正文' : writing ? '追加的正文' : '资料正文'}
          <textarea aria-label={writing ? '追加的正文' : '资料正文'} maxLength={8000} value={text}
            disabled={busy || retry} onChange={event => setText(event.target.value)}/>
          <small>{writing ? '本地操作只在所选底稿末尾另起一行，原样加入上方正文。' : '只归档这段文字，不生成新版本。'}</small>
          {!writing && <small>用作复核依据时，每次只填一条，格式为“记录类型：原句”。可用功能说明、验证通过、验证未通过、上线记录、未上线记录。例如“验证通过：支持离线使用”。原句须与核对内容一致。</small>}
        </label>}
    </>}
    {error && <p role="alert">{error}</p>}
    <div className="actions">
      <button disabled={busy} onClick={close}>取消</button>
      {(selected || error) && !retry && <button disabled={busy} onClick={() => choose(filter)}>
        <ChevronLeft size={16}/>重新选择</button>}
      {selected && <button disabled={busy || stale || !base || (!replacing && !text.trim()) || (replacing && !!selected.continuationPaused)} className="primary" onClick={confirm}>
        {busy ? '正在核对…' : retry ? '原请求重试' : writing ? '确认生成 V' + (latest!.number + 1) : moving ? '确认纠正' : '只归档'}
      </button>}
      {!selected && busy && <small>正在读取…</small>}
    </div>
  </dialog>
}
