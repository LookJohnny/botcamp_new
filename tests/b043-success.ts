import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import type { Actor, RequestFor, ResponseFor } from '../packages/contracts/index.ts'

const hash = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

// Share this set across requests in the run. On restart, include the
// already persisted client rows as well as the sealed baseline.
export function knownEdits(baseline: { edits: readonly { receiptId: unknown }[] }, saved: readonly { receiptId: string }[] = []) {
  return new Set([...baseline.edits.map(row => String(row.receiptId)), ...saved.map(row => row.receiptId)])
}

// Capture the client's expectations before sending the preview. Only the
// delivery identifiers come from the service, never the body or authority.
export function planEdit(seen: Set<string>, actor: Actor, request: RequestFor<'task.revise'>,
  number: number, expectedBody: string) {
  const { taskId, baseVersionId, expectedLatestVersionId, fileId, filename,
    start, end, excerpt, instruction, requestKey } = request
  const expected = {
    actor, taskId, baseVersionId, expectedLatestVersionId, fileId, start, end, number,
    keyHash: hash(requestKey), bodyHash: hash(expectedBody),
    ...(request.grantId === undefined ? {} : { grantIdHash: hash(request.grantId) }),
    inputHash: hash(JSON.stringify([taskId, baseVersionId, expectedLatestVersionId,
      fileId, filename, start, end, excerpt, instruction, ...(request.literal ? [true] : [])])),
  }
  return (response: ResponseFor<'task.revise'>) => {
    if (!response.ok || response.status !== 'completed') return
    assert.equal(response.taskId, taskId)
    assert.equal(response.requestKey, requestKey)
    assert.equal(response.baseVersionId, baseVersionId)
    assert.equal(response.expectedLatestVersionId, expectedLatestVersionId)
    assert.equal(response.resultRevision, number)
    const { versionId, receiptId, messageId, replyId } = response
    if (seen.has(receiptId)) return
    seen.add(receiptId)
    return { ...expected, versionId, receiptId, messageId, replyId }
  }
}

export type EditSuccess = NonNullable<ReturnType<ReturnType<typeof planEdit>>>
