import { useEffect, useRef, useState } from 'react'
import { ArrowRightLeft, X } from 'lucide-react'
import type { Success } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'
import type { Draft } from './EditDialog.tsx'

type Props = { draft: Draft, token: string, selected: string, logout: () => void }
type Version = Draft['history'][number]
type Result = Extract<Success<'task.compare'>, { status: 'compared' }>
const names = { same: '未改', insert: '新增', delete: '删除', replace: '替换' }

// Make otherwise invisible changes legible without normalizing the payload.
function visible(value: string) {
  return value.replace(/\r\n|\n|\r/g, end => (end === '\n' ? '↵' : end === '\r' ? 'CR' : 'CRLF') + '\n')
}

function Changes({ result }: { result: Result }) {
  const count = result.changes.filter(c => c.kind !== 'same').length
  return <>
    <div className="diff-summary">
      <strong>{count ? count + ' 处改动' : '正文无改动'}</strong>
      <span>− 删除　＋ 新增　↵ 换行</span>
    </div>
    <section className="differences" aria-label="正文差异" tabIndex={0}>
      {result.changes.map(({ kind, before, after }, i) => kind === 'same' ?
        <details key={i}><summary>查看相同正文</summary><pre>{visible(before)}</pre></details> :
        <div data-kind={kind} key={i}>
          <b>{names[kind]}</b>
          <div>
            {before && <pre><span aria-label="删除">− </span><del>{visible(before)}</del></pre>}
            {after && <pre><span aria-label="新增">＋ </span><ins>{visible(after)}</ins></pre>}
          </div>
        </div>)}
    </section>
  </>
}

function sourceOf(entry: Version) {
  return 'baseVersionId' in entry ? entry.baseVersionId : ''
}

export function Compare({ draft, token, selected, logout }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState(selected)
  const [baseline, setBaseline] = useState('')
  const [retry, setRetry] = useState(0)
  const [answer, setAnswer] = useState<Result | 'empty' | 'error' | 'denied'>()
  const { taskId, history, files } = draft
  const right = history.find(v => v.versionId === target)!
  const source = history.find(v => v.versionId === sourceOf(right))
  const left = history.find(v => v.versionId === baseline)
  const manual = baseline !== sourceOf(right)
  function change(a: string, b: string) {
    if (a === baseline && b === target) return
    setAnswer(undefined)
    setBaseline(a)
    setTarget(b)
  }
  useEffect(() => {
    if (!open) return
    let active = true
    const file = (versionId: string) => ({ versionId, fileId: files.find(f => f.versionId === versionId)?.fileId })
    const request = { taskId, right: file(target), ...(manual && left && { left: file(baseline) }) }
    void call('task.compare', request, token).then(value => {
      if (!active) return
      if (!value.ok && value.error === 'unauthenticated') return logout()
      if (!value.ok) return setAnswer(value.error === 'unavailable' ? 'error' : 'denied')
      if (value.status === 'no_base' && !baseline) return setAnswer('empty')
      if (value.status !== 'compared' || value.taskId !== taskId || value.left.versionId !== baseline ||
          value.right.versionId !== target || value.left.fileId !== file(baseline).fileId ||
          value.right.fileId !== request.right.fileId || value.left.number !== left?.number ||
          value.right.number !== right.number || value.sourceNumber !== source?.number) return setAnswer('denied')
      setAnswer(value)
    })
    return () => { active = false }
  }, [open, taskId, files, token, target, baseline, manual, left, right, source, retry, logout])

  const options = history.map(v => <option key={v.versionId} value={v.versionId}>第 {v.number} 版</option>)
  return <>
    <button className="compare-open" onClick={() => {
      change(sourceOf(history.find(v => v.versionId === selected)!), selected)
      setOpen(true)
      dialog.current?.showModal()
    }}>改动对比</button>
    <dialog className="compare" ref={dialog} aria-label="改动对比" onClose={() => { setOpen(false); setAnswer(undefined) }}>
      {open && <>
        <div className="dialogtitle"><h2>改动对比</h2><small>{draft.title} · 仅正文，不含附注</small>
          <button aria-label="关闭对比" onClick={() => dialog.current?.close()}><X size={18}/></button>
        </div>
        <div className="pair">
          <label>对比基准<select value={baseline} onChange={e => change(e.target.value, target)}>
            {!baseline && <option value="">请选择</option>}{options}
          </select></label>
          <button disabled={!left || baseline === target} aria-label="互换左右版本" onClick={() => change(target, baseline)}><ArrowRightLeft size={18}/></button>
          <label>查看版本<select value={target} onChange={e => {
            const next = history.find(v => v.versionId === e.target.value)!
            change(baseline || sourceOf(next), next.versionId)
          }}>{options}</select></label>
        </div>
        {answer === 'empty' ? <p>这是第一版，没有可比底稿。可在左侧自选一版。</p> :
          answer === 'error' ? <p role="alert">对比中断，请检查连接。<button onClick={() => {
            setAnswer(undefined)
            setRetry(n => n + 1)
          }}>重试对比</button></p> :
          answer === 'denied' ? <p role="alert">无法对比，请重新登录并核对两版及正文文件。</p> :
          !answer ? <p role="status">正在核对两版…</p> : <>
            <div className="pair-caption"><span>{manual ? '自选' : '原底稿'} V{answer.left.number} → V{answer.right.number}
              {answer.sourceNumber ? ' · V' + answer.right.number + ' 基于 V' + answer.sourceNumber : ' · 第一版没有底稿'}</span>
              {manual && source && <button onClick={() => change(source.versionId, target)}>与原稿对比</button>}
            </div>
            <Changes result={answer}/>
          </>}
      </>}
    </dialog>
  </>
}
