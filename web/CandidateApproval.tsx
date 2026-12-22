import { useEffect, useRef, useState } from 'react'
import { ClipboardCheck, X } from 'lucide-react'
import type { Success } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'
import { date, type Draft } from './EditDialog.tsx'

type List = Extract<Success<'grant.preview'>, { status: 'pending' }>
type Item = List['previews'][number]
type Detail = Extract<Success<'grant.preview'>, { status: 'preview' }>
type Props = { draft: Draft, token: string, logout: () => void }
type View = List | { status: 'reading' | 'deciding' } | { status: 'error', message: string } |
  { status: 'recorded', approved: boolean } | { status: 'review', detail: Detail, base: number, latest: number }

const labels = { rewrite: '选句改写', continue: '续写', shorten: '缩短' }
const expired = '候选稿已失效或授权已变更，请重新查看待审批稿件。'

export function CandidateApproval(props: Props) {
  const [open, setOpen] = useState(false)
  return <>
    <button className="compare-open" onClick={() => setOpen(true)}><ClipboardCheck size={16}/>查看待审批稿件</button>
    {open && <ApprovalDialog {...props} close={() => setOpen(false)}/>}
  </>
}

function ApprovalDialog({ draft, token, logout, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sequence = useRef(0)
  const [view, setView] = useState<View>({ status: 'reading' })
  const { taskId } = draft
  const active = (ticket: number) => dialog.current?.open && ticket === sequence.current && !document.hidden
  const error = (message: string) => setView({ status: 'error', message })

  function failure(reason: string, deciding = false) {
    if (reason === 'unauthenticated') return logout()
    if (reason === 'forbidden') return error(expired)
    if (reason === 'stale' || reason === 'conflict') return error('底稿或候选稿已变化，请重新打开任务核对。')
    error(deciding ? '暂时无法确认审批结果。请重新查看待审批稿件，核对后再决定。' : '暂时无法读取候选稿，请稍后重新查看。')
  }

  async function list() {
    const ticket = ++sequence.current
    setView({ status: 'reading' })
    const answer = await call('grant.preview', { taskId }, token)
    if (!active(ticket)) return
    if (!answer.ok) return failure(answer.error)
    if (answer.status !== 'pending') return error(expired)
    setView(answer)
  }

  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    void list()
    const hide = () => { if (document.hidden) close() }
    document.addEventListener('visibilitychange', hide)
    return () => {
      sequence.current++
      node.close()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])

  useEffect(() => {
    if (view.status !== 'review') return
    const timer = window.setTimeout(() => error(expired), Math.max(0, view.detail.expiresAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [view])

  async function inspect(item: Item) {
    const ticket = ++sequence.current
    setView({ status: 'reading' })
    const { grantId, previewId } = item
    const detail = await call('grant.preview', { taskId, grantId, previewId }, token)
    if (!active(ticket)) return
    if (!detail.ok) return failure(detail.error)
    if (detail.status !== 'preview' || detail.grantId !== grantId || detail.previewId !== previewId ||
        detail.operation !== item.operation || detail.expiresAt !== item.expiresAt) return error(expired)
    const base = draft.history.find(version => version.versionId === detail.baseVersionId)
    const latest = draft.history.at(-1)!
    if (!base || base.body !== detail.body || latest.versionId !== detail.expectedLatestVersionId) return failure('stale')

    // A response can be held in transit while the grant is revoked. Check
    // current eligibility without requesting the candidate text a second time.
    const fresh = await call('grant.preview', { taskId }, token)
    if (!active(ticket)) return
    if (!fresh.ok) return failure(fresh.error)
    if (fresh.status !== 'pending' || Date.now() >= detail.expiresAt ||
        !fresh.previews.some(p => p.grantId === grantId && p.previewId === previewId &&
          p.operation === item.operation && p.expiresAt === item.expiresAt)) return error(expired)
    setView({ status: 'review', detail, base: base.number, latest: latest.number })
    dialog.current?.scrollTo(0, 0)
  }

  async function decide(approve: boolean) {
    if (view.status !== 'review' || document.hidden) return
    const { grantId, previewId, candidateDigest, expiresAt } = view.detail
    if (Date.now() >= expiresAt) return error(expired)
    const ticket = ++sequence.current
    setView({ status: 'deciding' })
    const answer = await call('grant.decide', { grantId, previewId, candidateDigest, approve }, token)
    if (!active(ticket)) return
    if (!answer.ok) return failure(answer.error, true)
    if (answer.grantId !== grantId) return failure('unavailable', true)
    setView({ status: 'recorded', approved: approve })
  }

  return <dialog ref={dialog} aria-label="本人审批" onCancel={event => { event.preventDefault(); close() }}>
    <div className="dialogtitle"><h2>本人审批</h2>
      <button aria-label="关闭审批" onClick={close}><X size={19}/></button>
    </div>
    <strong>{draft.title}</strong>
    {view.status === 'reading' && <p role="status">正在核对待审批稿件…</p>}
    {view.status === 'deciding' && <p role="status">正在提交你的决定…</p>}
    {view.status === 'error' && <p role="alert">{view.message}</p>}
    {view.status === 'pending' && <div className="choices">
      {!view.previews.length && <p role="status">这项任务暂无待审批稿件。</p>}
      {view.previews.map(item => <button key={item.previewId} onClick={() => inspect(item)}>
        <span>核对{labels[item.operation]}候选稿 · {item.previewId.slice(0, 8)}
          <small>有效至 {date(item.expiresAt)}</small></span>
      </button>)}
    </div>}
    {view.status === 'review' && <>
      <p>受托助手 {view.detail.actor} · {labels[view.detail.operation]} · 底稿 V{view.base} · 最新 V{view.latest}</p>
      <div className="base"><strong>受托要求</strong>
        <pre style={{ maxHeight: 'none' }} aria-label="受托要求">{view.detail.instruction}</pre></div>
      <div className="base"><strong>底稿 V{view.base} · 完整原文</strong>
        <pre style={{ maxHeight: 'none' }} aria-label="完整底稿">{view.detail.body}</pre></div>
      <div className="base"><strong>候选全文</strong>
        <pre style={{ maxHeight: 'none' }} aria-label="候选全文">{view.detail.proposedBody}</pre></div>
      <small>有效至 {date(view.detail.expiresAt)}。同意后受托助手可提交这份候选稿。审批本身不会生成新版。</small>
      <div className="actions">
        <button onClick={() => decide(false)}>拒绝这份候选稿</button>
        <button className="primary" onClick={() => decide(true)}>同意这份候选稿</button>
      </div>
    </>}
    {view.status === 'recorded' && <p role="status">{view.approved ?
      '已同意这份候选稿。受托助手提交后才会生成新版。' : '已拒绝这份候选稿，没有生成新版。'}</p>}
    {view.status !== 'reading' && view.status !== 'deciding' && <button onClick={list}>重新查看待审批稿件</button>}
  </dialog>
}
