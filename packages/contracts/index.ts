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
const cursor = strict({ snapshot: z.int().positive(), before: z.int().positive() })
const page = { cursor: cursor.optional(), limit: z.int().min(1).max(50).optional() }
const append = { taskId: id, requestKey, baseVersionId: id, expectedLatestVersionId: id, instruction: text, text }
const note = { taskId: id, requestKey, text }
const move = { taskId: id, requestKey, targetTaskId: id, messageId: id }
const delegation = { grantId: id.optional() }
export const input = {
  'session.info': strict({}),
  'task.list': strict(page),
  'task.choose': strict({ ...page, title: text.optional(), instruction: text }),
  'chat.list': strict({ before: z.int().positive().optional() }),
  'task.submit': z.union([strict(draft), strict({ ...draft, taskId: id, grantId: id })]),
  'task.read': strict({ taskId: id }),
  'task.append': strict({ ...append, ...delegation }),
  'task.note': strict({ ...note, ...delegation }),
  'message.move': strict({ ...move, ...delegation }),
  'grant.issue': z.discriminatedUnion('permission', [
    strict({ ...recipient, permission: z.literal('read'), taskId: id }),
    strict({ ...recipient, permission: z.literal('submit'), requestKey, text }),
    strict({ ...recipient, permission: z.literal('append'), ...append }),
    strict({ ...recipient, permission: z.literal('note'), ...note }),
    strict({ ...recipient, permission: z.literal('move'), ...move }),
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
const item = strict({ ...summary, updatedAt: z.int(), versionId: id, number: z.int().positive(), excerpt: z.string() })
const listing = { ...success, tasks: z.array(item), next: cursor.optional() }
const message = strict({ messageId: id, taskId: id, originTaskId: id, title: z.string(), text,
  kind: z.enum(['organize', 'append', 'note']), author: z.enum(actors), createdAt: z.int(),
  versionId: id.nullable(), number: z.int().nullable(), addition: text.nullable() })
const initial = strict({ versionId: id, number: z.literal(1), sourceId: id, method: z.literal(method), body: z.string() })
const revision = strict({ versionId: id, number: z.int().min(2), sourceId: id, method: z.literal('本地文字追加'),
  body: z.string(), baseVersionId: id, instruction: text, author: z.enum(actors), createdAt: z.int(), receiptId: id.optional() })
const change = strict({ ...success, taskId: id, messageId: id, receiptId: id })
const data = {
  'session.info': strict({ ...success, actor: z.enum(actors) }),
  'task.list': strict(listing),
  'task.choose': strict({ ...listing, status: z.literal('choose'), instruction: text }),
  'chat.list': strict({ ...success, messages: z.array(message), next: z.int().positive().optional() }),
  'task.submit': strict({ ...success, ...identifiers }),
  'task.read': strict({ ...success, ...summary, message: strict({ messageId: id, text }), author: z.enum(actors),
    history: z.tuple([initial], revision), discussion: z.array(message), receiptId: id.optional() }),
  'task.append': strict({ ...success, ...identifiers }),
  'task.note': change,
  'message.move': change,
  'grant.issue': strict({ ...success, grantId: id, taskId: id }),
  'grant.revoke': strict({ ...success, grantId: id }),
}
export type Success<Name extends Operation> = z.infer<typeof data[Name]>
export type ResponseFor<Name extends Operation> = Success<Name> | Failure
export const result: { [Name in Operation]: z.ZodType<ResponseFor<Name>> } = {
  'session.info': z.union([data['session.info'], denied]),
  'task.list': z.union([data['task.list'], denied]),
  'task.choose': z.union([data['task.choose'], denied]),
  'chat.list': z.union([data['chat.list'], denied]),
  'task.submit': z.union([data['task.submit'], denied]),
  'task.read': z.union([data['task.read'], denied]),
  'task.append': z.union([data['task.append'], denied]),
  'task.note': z.union([data['task.note'], denied]),
  'message.move': z.union([data['message.move'], denied]),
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
  'task.list': { request: {}, success: { ...ok, tasks: [{ ...task, updatedAt: task.createdAt, versionId, number: 1, excerpt: source }] }, denied: refusal },
  'task.submit': { request: { action: 'organize', text: source, requestKey: 'example' },
    success: { ...ok, taskId, messageId, versionId, receiptId }, denied: refusal },
  'task.read': { request: { taskId }, success: { ...ok, ...task, author: 'a', discussion: [], message: { messageId, text: source },
    history: [{ versionId, sourceId: messageId, number: 1, method, body: '1. 周五前交第一版\n2. 下周一复核' }],
    receiptId }, denied: refusal },
  'task.choose': { request: { instruction: '继续' },
    success: { ...ok, status: 'choose', instruction: '继续', tasks: [] }, denied: refusal },
  'chat.list': { request: {}, success: { ...ok, messages: [] }, denied: refusal },
  'task.append': { request: { taskId, baseVersionId: versionId, expectedLatestVersionId: versionId,
    requestKey: 'append', instruction: '追加一句', text: '到店请带邀请函' },
    success: { ...ok, taskId, messageId, versionId, receiptId }, denied: refusal },
  'task.note': { request: { taskId, text: source, requestKey: 'note' },
    success: { ...ok, taskId, messageId, receiptId }, denied: refusal },
  'message.move': { request: { taskId, targetTaskId: grantId, messageId, requestKey: 'move' },
    success: { ...ok, taskId: grantId, messageId, receiptId }, denied: refusal },
  'grant.issue': { request: { helper: 'reader', permission: 'read', taskId, expiresAt: 1900000000000 },
    success: { ...ok, grantId, taskId }, denied: refusal },
  'grant.revoke': { request: { grantId }, success: { ...ok, grantId }, denied: refusal },
} as const
