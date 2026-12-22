import assert from 'node:assert/strict'
import type { RequestFor } from '../packages/contracts/index.ts'
import type { NativeAgent } from '../src/native.ts'
import { replacement } from './b03-fixture.ts'
import type { connect } from './driver.ts'

// Both gateway processes use this same synthetic identity. Neither gets a CLI or credentials.
const id = 'b3'.repeat(32)
export const testAgent = (run: NativeAgent['run']): NativeAgent => ({ id, run })

export async function authorize(owner: Awaited<ReturnType<typeof connect>>) {
  const info = await owner('agent.info')
  assert.ok(info.ok && info.available && !info.enabled && info.agentId === id)
  const consent = await owner('agent.configure', { enabled: true, agentId: info.agentId })
  assert.deepEqual(consent, { ...info, enabled: true })
}

export function literal<T extends { instruction: string }>(edit: T, instruction = replacement) {
  return { ...edit, instruction, literal: true as const }
}

// The grant permits a request. Only its owner sees and approves the resulting full draft.
export async function approveRewrite(owner: Awaited<ReturnType<typeof connect>>, helper: Awaited<ReturnType<typeof connect>>,
  confirmation: RequestFor<'task.revise'>, source: string, proposed: string) {
  const { taskId, requestKey, grantId, previewId } = confirmation
  assert.ok(grantId && previewId && confirmation.phase === 'confirm' && confirmation.mode === 'rewrite')
  const pending = { version: 1, ok: true, status: 'pending', grantId, scope: 'revise' }
  assert.deepEqual(await helper('task.revise', confirmation), pending)
  assert.deepEqual(await helper('revision.status', { taskId, requestKey, grantId }), pending)
  const shown = await owner('grant.preview', { taskId, grantId, previewId })
  assert.ok(shown.ok && shown.status === 'preview')
  assert.equal(shown.grantId, grantId)
  assert.equal(shown.previewId, previewId)
  assert.equal(shown.actor, 'writer')
  assert.equal(shown.operation, 'rewrite')
  assert.equal(shown.baseVersionId, confirmation.baseVersionId)
  assert.equal(shown.expectedLatestVersionId, confirmation.expectedLatestVersionId)
  assert.equal(shown.instruction, confirmation.instruction)
  assert.equal(shown.body, source)
  assert.equal(shown.proposedBody, proposed)
  const sign = { grantId, previewId, candidateDigest: shown.candidateDigest, approve: true }
  assert.deepEqual(await owner('grant.decide', sign), { version: 1, ok: true, grantId })
  return sign
}
