import assert from 'node:assert/strict'
import type { ResponseFor } from '../packages/contracts/index.ts'

// Pure request builders. Each test sends the preview and confirmation separately.
export function preview<T extends object>(edit: T, mode: 'replace' | 'rewrite') {
  return { ...edit, phase: 'preview' as const, mode }
}

export function confirm<T extends { requestKey: string, phase: 'preview', mode: 'replace' | 'rewrite' }>(
  request: T, result: ResponseFor<'task.revise'>, expectedReplacement: string | undefined,
  engine: 'direct' | 'builtin' | 'model' = 'direct',
) {
  assert.ok(result.ok && result.status === 'preview', JSON.stringify(result))
  assert.equal(result.requestKey, request.requestKey)
  assert.match(result.previewId, /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i)
  assert.ok(result.expiresAt > Date.now())
  assert.equal(result.engine, engine)
  if (expectedReplacement === undefined) assert.ok(!('replacement' in result))
  else assert.equal(result.replacement, expectedReplacement)
  const { phase, ...edit } = request
  return { ...edit, phase: 'confirm' as const, previewId: result.previewId }
}
