import { z } from 'zod'

export const owners = ['a', 'b'] as const
export const helpers = ['reader', 'writer', 'none'] as const
export const actors = [...owners, ...helpers] as const
export type Actor = typeof actors[number]
export const version = 1
const id = z.uuid()
const requestKey = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/)
const text = z.string().min(1).max(8000).refine(value => value.trim() !== '' &&
  value.isWellFormed() && !value.includes('\0'))
const strict = z.strictObject
const recipient = { helper: z.enum(helpers), expiresAt: z.int().positive() }
const draft = { requestKey, text, action: z.literal('organize') }
export const input = {
  'session.info': strict({}),
  'task.list': strict({}),
  'task.submit': z.union([strict(draft), strict({ ...draft, taskId: id, grantId: id })]),
  'task.read': strict({ taskId: id }),
  'grant.issue': z.discriminatedUnion('permission', [
    strict({ ...recipient, permission: z.literal('read'), taskId: id }),
    strict({ ...recipient, permission: z.literal('submit'), requestKey, text }),
  ]),
  'grant.revoke': strict({ grantId: id }),
}
export type Operation = keyof typeof input
export type RequestFor<Name extends Operation> = z.infer<typeof input[Name]>
export const denied = strict({
  version: z.literal(version), ok: z.literal(false),
  error: z.enum(['invalid', 'unauthenticated', 'forbidden', 'conflict', 'unavailable']),
})
export type Failure = z.infer<typeof denied>
export function failure(error: Failure['error']): Failure {
  return { version, ok: false, error }
}
export const method = '本地规则整理'
const summary = { taskId: id, title: z.string(), createdAt: z.int() }
const success = { version: z.literal(version), ok: z.literal(true) }
const identifiers = { taskId: id, messageId: id, versionId: id, receiptId: id }
const data = {
  'session.info': strict({ ...success, actor: z.enum(actors) }),
  'task.list': strict({ ...success, tasks: z.array(strict(summary)) }),
  'task.submit': strict({ ...success, ...identifiers }),
  'task.read': strict({ ...success, ...summary, message: strict({ messageId: id, text }),
    history: z.tuple([strict({ versionId: id, number: z.literal(1), sourceId: id,
      method: z.literal(method), body: z.string() })]), receiptId: id.optional() }),
  'grant.issue': strict({ ...success, grantId: id, taskId: id }),
  'grant.revoke': strict({ ...success, grantId: id }),
}
export type Success<Name extends Operation> = z.infer<typeof data[Name]>
export type ResponseFor<Name extends Operation> = Success<Name> | Failure
export const result: { [Name in Operation]: z.ZodType<ResponseFor<Name>> } = {
  'session.info': z.union([data['session.info'], denied]),
  'task.list': z.union([data['task.list'], denied]),
  'task.submit': z.union([data['task.submit'], denied]),
  'task.read': z.union([data['task.read'], denied]),
  'grant.issue': z.union([data['grant.issue'], denied]),
  'grant.revoke': z.union([data['grant.revoke'], denied]),
}

const taskId = '11111111-1111-4111-8111-111111111111'
const messageId = '22222222-2222-4222-8222-222222222222'
const versionId = '33333333-3333-4333-8333-333333333333'
const receiptId = '44444444-4444-4444-8444-444444444444'
const grantId = '55555555-5555-4555-8555-555555555555'
const ok = { version, ok: true } as const
const refusal = failure('forbidden')
const task = { taskId, title: '周五前交第一版', createdAt: 1800000000000 }
const source = '周五前交第一版\n下周一复核'
export const samples = {
  'session.info': { request: {}, success: { ...ok, actor: 'a' }, denied: failure('unauthenticated') },
  'task.list': { request: {}, success: { ...ok, tasks: [task] }, denied: refusal },
  'task.submit': { request: { action: 'organize', text: source, requestKey: 'example' },
    success: { ...ok, taskId, messageId, versionId, receiptId }, denied: refusal },
  'task.read': { request: { taskId }, success: { ...ok, ...task, message: { messageId, text: source },
    history: [{ versionId, sourceId: messageId, number: 1, method, body: '1. 周五前交第一版\n2. 下周一复核' }],
    receiptId }, denied: refusal },
  'grant.issue': { request: { helper: 'reader', permission: 'read', taskId, expiresAt: 1900000000000 },
    success: { ...ok, grantId, taskId }, denied: refusal },
  'grant.revoke': { request: { grantId }, success: { ...ok, grantId }, denied: refusal },
} as const
