import { createHash } from 'node:crypto'
import type { RequestFor } from '../packages/contracts/index.ts'

const sha = (raw: string) => createHash('sha256').update(raw, 'utf8').digest('hex')

// Capture before sending. No receipt fields, server code or database reads.
export function sentContinuation(input: RequestFor<'task.continue'>) {
  return {
    keyHash: sha(input.requestKey),
    inputHash: sha(JSON.stringify(['continue', input.taskId, input.baseVersionId, input.fileId,
      input.sourceId, input.expectedLatestVersionId, input.instruction])),
  }
}
