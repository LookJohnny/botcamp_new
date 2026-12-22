import { useEffect, useRef, useState } from 'react'
import { CheckCheck, Download } from 'lucide-react'
import type { RequestFor } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'
import type { Action, Draft } from './EditDialog.tsx'
import type { ReplyProps } from './SelectionReply.tsx'

export function DownloadDraft({ token, taskId, file, body }: {
  token: string, taskId: string, file: Draft['files'][number], body: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (error) button.current?.parentElement?.scrollIntoView({ block: 'nearest' })
  }, [error])

  async function download() {
    setBusy(true)
    setError('')
    const { versionId, fileId } = file
    const result = await call('task.download', { taskId, versionId, fileId }, token)
    // A late response after a version change or logout must never save a file.
    if (!button.current) return
    setBusy(false)
    if (!result.ok || result.status !== 'ready' || result.body !== body) {
      setError(!result.ok && result.error === 'unavailable' ? '下载中断，请恢复连接后重新下载。' :
        '无法下载这份稿件，请重新登录并核对版本。')
      return
    }
    const link = document.createElement('a')
    const url = URL.createObjectURL(new Blob([result.body], { type: 'text/plain;charset=utf-8' }))
    link.href = url
    link.download = result.filename
    try { link.click() } finally { URL.revokeObjectURL(url) }
  }
  return <>
    <button className="download" ref={button} disabled={busy} onClick={download}>
      <Download size={16}/>{busy ? '正在下载…' : '下载稿件'}
    </button>
    {error && <p role="alert">{error}</p>}
  </>
}

export function DraftCommand({ draft, displayed, token, saved, refresh, edit, logout }: ReplyProps & {
  draft: Draft, displayed: string, edit: (action: Action) => void, logout: () => void
}) {
  const [request, setRequest] = useState<RequestFor<'task.finalize'>>()
  const [retry, setRetry] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  const revision = draft.history.find(v => v.versionId === displayed)!
  const latest = draft.history.at(-1)!
  const final = draft.personalFinal

  async function confirm() {
    if (busy || !request || request.versionId !== displayed) return
    setBusy(true)
    setFeedback('')
    try {
      const result = await call('task.finalize', request, token)
      if (!panel.current) return
      if (!result.ok && result.error === 'unauthenticated') return logout()
      if (!result.ok && result.error !== 'unavailable') {
        setRequest(undefined)
        setRetry(false)
        if (['stale', 'conflict', 'reselect'].includes(result.error)) {
          const updated = await call('task.read', { taskId: draft.taskId }, token)
          if (!panel.current) return
          if (!updated.ok && updated.error === 'unauthenticated') return logout()
          if (updated.ok) refresh(updated)
          setFeedback(updated.ok ? '版本或定稿已更新，请核对后重新选择。' : '未能刷新任务，请重开后核对。')
        } else setFeedback('未能定稿，请检查权限或重新登录。')
        return
      }
      if (result.ok && result.status === 'pending') {
        setRetry(true)
        return setFeedback('等待本人批准。')
      }
      const read = result.ok && await call('task.read', { taskId: draft.taskId }, token)
      if (!panel.current) return
      if (read && !read.ok && read.error === 'unauthenticated') return logout()
      if (!read || !read.ok || read.taskId !== request.taskId || !read.personalFinal ||
          result.versionId !== displayed || result.number !== revision.number ||
          read.personalFinal.generation <= request.expectedGeneration ||
          !read.history.some(v => v.versionId === displayed && v.body === revision.body)) {
        setRetry(true)
        return setFeedback('还未核对到回执，请恢复连接后用原请求重试。')
      }
      setRequest(undefined)
      setRetry(false)
      saved(read, read.personalFinal.versionId === displayed ? '已把 V' + revision.number + ' 标为定稿。' :
        '这次选择已记录。现在的定稿是 V' + read.personalFinal.number + '。', displayed)
    } finally { setBusy(false) }
  }

  return <div className="draft-command" ref={panel}>
    <div>
      {request ? <>
        <button disabled={busy} onClick={() => { setRequest(undefined); setFeedback(''); setRetry(false) }}>
          {retry ? '关闭' : '取消'}
        </button>
        <button className="primary" disabled={busy} onClick={confirm}>
          {busy ? '核对中…' : retry ? '原请求重试' : '确认定稿 V' + revision.number}
        </button>
      </> : <>
        <button disabled={displayed !== latest.versionId}
          onClick={() => edit({ kind: 'shorten', draft, versionId: displayed })}>缩短稿件</button>
        <button disabled={final?.versionId === displayed} onClick={() => {
          setFeedback('')
          setRequest({ taskId: draft.taskId, versionId: displayed, instruction: '将 V' + revision.number + ' 标为个人定稿',
            confirmed: true, expectedGeneration: final?.generation ?? 0, requestKey: crypto.randomUUID() })
        }}><CheckCheck size={16}/>标为定稿</button>
      </>}
    </div>
    {feedback && <p role="alert">{feedback}</p>}
    <small>{displayed !== latest.versionId && '请先查看最新版再缩短。'}定稿仅记录个人选择，客户仍在原渠道确认。</small>
  </div>
}
