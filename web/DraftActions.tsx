import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, Download } from 'lucide-react'
import { finalNumber, isShortening } from '../packages/contracts/draft.ts'
import type { RequestFor } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'
import type { Draft } from './EditDialog.tsx'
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

// Unscoped commands open a chooser even when the title appears unique.
// The actual command is sent only from the selected task.
export function unscoped(text: string) {
  const value = text.trim()
  if (value.includes('\n')) return
  const match = /^[「《]([^」》]+)[」》]\s*(.+)$/u.exec(value)
  const instruction = match?.[2] ?? value
  if (isShortening(instruction) || (!/补一句|加一句|追加/u.test(instruction) && /定稿|缩短/u.test(instruction))) {
    return { kind: 'command' as const, title: match?.[1], text: instruction }
  }
}

type Request = RequestFor<'task.finalize' | 'task.shorten'>
export function DraftCommand({ draft, displayed, initial, token, saved, refresh }: ReplyProps & {
  draft: Draft, displayed: string, initial?: string
}) {
  const [text, setText] = useState(initial ?? '')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [retry, setRetry] = useState<Request>()
  const form = useRef<HTMLFormElement>(null)
  const latest = draft.history.at(-1)!
  const final = draft.personalFinal

  useEffect(() => {
    if (initial || feedback) form.current?.scrollIntoView({ block: 'nearest' })
  }, [initial, feedback])

  async function send(event: FormEvent) {
    event.preventDefault()
    if (busy || !text.trim()) return
    let request = retry
    if (!request) {
      const number = finalNumber(text)
      const common = { taskId: draft.taskId, instruction: text, requestKey: crypto.randomUUID() }
      if (number) {
        const target = draft.history.find(v => v.number === number)
        if (!target) return setFeedback('没有找到 V' + number + '，请核对版本。要求已保留。')
        request = { ...common, versionId: target.versionId, expectedGeneration: final?.generation ?? 0 }
      } else if (isShortening(text)) {
        if (displayed !== latest.versionId) return setFeedback('请先查看最新的 V' + latest.number + ' 再缩短。要求已保留。')
        request = { ...common, versionId: displayed }
      } else {
        return setFeedback('稿件和定稿都未改变。请明确说“第三版定稿”或“再短一点”。')
      }
    }
    const choice = 'expectedGeneration' in request
    setBusy(true)
    setFeedback('')
    try {
      const result = await call(choice ? 'task.finalize' : 'task.shorten', request, token)
      if (!form.current) return
      if (!result.ok && result.error !== 'unavailable') {
        setRetry(undefined)
        if (['stale', 'conflict', 'reselect'].includes(result.error)) {
          const updated = await call('task.read', { taskId: draft.taskId }, token)
          if (form.current && updated.ok) refresh(updated)
          setFeedback(updated.ok ? '版本或定稿已更新，请核对后重新选择。要求已保留。' : '未能刷新任务，请重开后核对。')
        } else setFeedback(result.error === 'clarify' ? '无法再删去整句或末行，请选中文字修改。' :
          '未能执行，请检查权限或重新登录。')
        return
      }
      const read = result.ok && result.status === 'completed' && await call('task.read', { taskId: draft.taskId }, token)
      if (!form.current) return
      const entry = read && read.ok && read.history.find(v => v.versionId === result.versionId)
      if (!read || !read.ok || !entry || entry.number !== result.number ||
          (choice ? entry.versionId !== request.versionId || !read.personalFinal :
            !('receiptId' in entry) || entry.receiptId !== result.receiptId || entry.baseVersionId !== request.versionId)) {
        setRetry(request)
        setFeedback('还未核对到回执，请恢复连接后用原请求重试。')
        return
      }
      setRetry(undefined)
      setText('')
      const notice = choice ? read.personalFinal!.versionId === entry.versionId ?
        '已把 V' + entry.number + ' 标为定稿。' : '这次选择已记录。现在的定稿是 V' + read.personalFinal!.number + '。' :
        '已缩短文稿，另存为 V' + entry.number + '。'
      saved(read, notice, entry.versionId)
    } finally { setBusy(false) }
  }

  return <form className="draft-command" aria-label="任务私聊" ref={form} onSubmit={send}>
    <div>
      <input aria-label="任务要求" maxLength={8000} value={text} disabled={busy || !!retry}
        placeholder="说“第三版定稿”或“再短一点”" onChange={event => {
          setFeedback('')
          setText(event.target.value)
        }}/>
      <button className="primary" disabled={busy || !text.trim()}>
        {busy ? '核对中…' : retry ? '原请求重试' : '发送要求'}<ArrowUp size={16}/>
      </button>
    </div>
    {feedback && <p role="alert">{feedback}</p>}
    <small>本地缩短只删最新版的末句或末行。定稿仅记录个人选择，客户仍在原渠道确认。</small>
  </form>
}
