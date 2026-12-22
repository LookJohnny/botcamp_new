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
const save = strict({ requestKey, text, title: text.refine(value => value.length <= 120), action: z.literal('save') })
const preview = { phase: z.enum(['preview','confirm','cancel']).optional(), previewId: id.optional() }
const draft = { requestKey, text, action: z.literal('organize') }
const cursor = strict({ snapshot: z.int().positive(), before: z.int().positive() })
export const targetAction = z.enum(['open','continue','shorten','finalize','note'])
const target = strict({taskId:id,versionId:id})
const page = { cursor: cursor.optional(), limit: z.int().min(1).max(50).optional() }
const append = { taskId: id, requestKey, baseVersionId: id, expectedLatestVersionId: id, instruction: text, text }
const note = { taskId: id, requestKey, text }
const move = { taskId: id, requestKey, targetTaskId: id, messageId: id }
const delegation = { grantId: id.optional() }
const selection = { literal: z.literal(true).optional(), taskId: id, baseVersionId: id, expectedLatestVersionId: id, fileId: id,
  filename: text, start: z.int().nonnegative(), end: z.int().positive(), excerpt: text, instruction: text, requestKey }
const file = { versionId: id, fileId: id }
const download = { taskId: id, ...file }
const side = strict({ ...file, ...delegation })
const rewrite = { taskId: id, baseVersionId: id, sourceId: id, fileId: id, expectedLatestVersionId: id, instruction: text, requestKey }
const shorten = { taskId: id, versionId: id, instruction: text, requestKey }
const finalize = { ...shorten, confirmed: z.literal(true).optional(), expectedGeneration: z.int().nonnegative() }
const approval = { ...recipient, pending: z.boolean().optional() }
const selectionGrant = { ...recipient, ...selection }
const quote = z.discriminatedUnion('kind', [
  strict({ kind: z.literal('selection'), start: z.int(), end: z.int(), excerpt: text }),
  strict({ kind: z.literal('whole'), bodyDigest: z.string().regex(/^[0-9a-f]{64}$/) }),
])
const review = { ...download, scope: quote, focus: text, question: text, materialIds: z.array(id).max(8), requestKey }
const reviewAccess = { ...delegation, draftGrantId: id.optional(), sourceGrantIds: z.array(id).max(8).optional() }
const reviewRef = { taskId: id, reviewId: id }
const agentId = z.string().regex(/^[0-9a-f]{64}$/)
const generation = z.int().positive()
const deviceState = z.enum(['active','paused','unbound'])
const deviceRef = { deviceId:id, expectedGeneration:generation, requestKey }
const switchDevice = z.enum(['pause','resume','unbind','bind'])
export const input = {
  'device.status': strict({}),
  'device.control': z.union([strict({ ...deviceRef, action:switchDevice }),
    strict({ ...deviceRef, action:z.literal('cancel'), callId:id })]),
  'agent.info': strict({}),
  'agent.configure': strict({ enabled: z.boolean(), agentId: agentId.optional() }),
  'task.review': strict({ ...review, ...reviewAccess }),
  'review.read': strict({ ...reviewRef, ...reviewAccess }),
  'review.list': strict({ taskId: id, before: z.int().positive().optional() }),
  'session.open': strict({ sessionDigest: z.string().regex(/^[a-f0-9]{64}$/) }),
  'session.logout': strict({}),
  'task.continue': strict({ ...rewrite, ...delegation, ...preview }),
  'task.compare': strict({ taskId: id, right: side, left: side.optional(), baseGrantId: id.optional() }),
  'task.download': strict({ ...download, ...delegation }),
  'task.finalize': strict({ ...finalize, ...delegation }),
  'task.shorten': strict({ ...shorten, ...delegation, ...preview }),
  'task.revise': strict({ ...selection, ...delegation,
    phase: z.enum(['preview', 'confirm', 'cancel', 'ask']).optional(),
    mode: z.enum(['replace', 'rewrite']).optional(), previewId: id.optional() }),
  'revision.status': strict({ taskId: id, requestKey, ...delegation }),
  'assistant.switch': strict({ taskId: id, helper: z.enum(helpers) }),
  'grant.preview': z.union([strict({taskId:id}), strict({taskId:id,grantId:id,previewId:id})]),
  'grant.decide': z.union([strict({grantId:id,approve:z.boolean()}),
    strict({grantId:id,previewId:id,candidateDigest:agentId,approve:z.boolean()})]),
  'session.info': strict({}),
  'task.list': strict(page),
  'task.choose': z.union([strict({ ...page, title: text.optional(), instruction: text }),
    strict({instruction:text,requestKey,targets:z.array(target).min(1).max(8)})]),
  'chat.list': strict({ before: z.int().positive().optional() }),
  'task.submit': z.union([save, strict(draft), strict({ ...draft, taskId: id, grantId: id })]),
  'task.read': strict({ taskId: id }),
  'task.append': strict({ ...append, ...delegation }),
  'task.note': strict({ ...note, ...delegation }),
  'message.move': strict({ ...move, ...delegation }),
  'grant.issue': z.discriminatedUnion('permission', [
    strict({ ...approval, permission: z.literal('review'), ...review }),
    strict({ ...approval, permission: z.literal('review_draft'), ...download }),
    strict({ ...approval, permission: z.literal('review_source'), taskId: id, messageId: id }),
    strict({ ...approval, permission: z.literal('review_history'), ...reviewRef }),
    strict({ ...approval, permission: z.literal('compare'), ...download }),
    strict({ ...approval, permission: z.literal('continue'), ...rewrite }),
    strict({ ...approval, permission: z.literal('download'), ...download }),
    strict({ ...approval, permission: z.literal('finalize'), ...finalize }),
    strict({ ...approval, permission: z.literal('shorten'), ...shorten }),
    strict({ ...selectionGrant, permission: z.literal('revise') }),
    strict({ ...selectionGrant, permission: z.literal('request') }),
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
  error: z.enum(['invalid', 'unauthenticated', 'forbidden', 'conflict', 'unavailable', 'reselect', 'stale', 'clarify', 'disconnected', 'unknown', 'paused', 'unbound', 'expired']),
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
const message = strict({ reviewId: id.optional(), messageId: id, taskId: id, originTaskId: id, title: z.string(), text,
  kind: z.enum(['organize', 'append', 'note', 'revise', 'reply', 'finalize', 'shorten', 'continue', 'review', 'review_reply']), author: z.enum(actors), createdAt: z.int(),
  versionId: id.nullable(), number: z.int().nullable(), addition: text.nullable() })
const initial = strict({ versionId: id, number: z.literal(1), sourceId: id, method: z.enum([method,'原样保存','用户授权助手']), body: z.string() })
const revision = strict({ versionId: id, number: z.int().min(2), sourceId: id, method: z.enum(['本地文字追加', '选区改稿', '历史快照', '本地缩短', '改写结尾', '助手缩短', '助手续写']),
  continuation: strict({ expectedLatestVersionId: id, replyId: id }).optional(),
  selection: strict({ start: z.int(), end: z.int(), excerpt: text, expectedLatestVersionId: id, replyId: id,
    engine: z.enum(['direct', 'builtin', 'model']) }).optional(),
  body: z.string(), baseVersionId: id, instruction: text, author: z.enum(actors), createdAt: z.int(), receiptId: id.optional() })
const change = strict({ ...success, taskId: id, messageId: id, receiptId: id })
const completed = strict({ ...success, ...identifiers, status: z.literal('completed'), requestKey,
  replyId: id, baseVersionId: id, expectedLatestVersionId: id, sourceRevision: z.int(), resultRevision: z.int(),
  replayed: z.boolean() })
const state = z.union([completed,
  strict({ ...success, status: z.enum(['processing', 'unknown']), callId: id }),
  strict({ ...success, status: z.literal('pending'), grantId: id, scope: z.literal('revise') })])
const pending = strict({ ...success, status: z.literal('pending'), grantId: id })
const delivery = z.union([pending, strict({ ...success, status: z.literal('completed'),
  versionId: id, number: z.int().positive(), receiptId: id })])
const comparedFile = strict({ ...file, number: z.int().positive() })
const fragment = strict({ kind: z.enum(['same', 'replace', 'insert', 'delete']), before: z.string(), after: z.string() })
const reviewEntry = { reviewId: id, number: z.int().positive(), createdAt: z.int() }
const reviewed = strict({ ...success, ...identifiers, ...reviewEntry, fileId: id, scope: quote, focus: text,
  question: text, sources: z.array(strict({ messageId: id, text })).max(8),
  outcome: z.enum(['supported','contradicted','unverified','conflict']), answer: text,
  method: z.enum(['本地资料核对','用户授权助手']), citations: z.array(z.int().nonnegative()).max(8).optional(), status: z.literal('reviewed'), author: z.enum(actors), replyId: id, requestKey })
const agentInfo = strict({ ...success, available: z.boolean(), enabled: z.boolean(), agentId: agentId.optional() })
const offered = strict({ ...success, status:z.literal('preview'), previewId:id, body:text.optional(), expiresAt:z.int() })
const cancelled = strict({ ...success, status:z.literal('cancelled') })
const candidateRef = {previewId:id,grantId:id,operation:z.enum(['rewrite','continue','shorten']),expiresAt:z.int()}
const device = { ...success, deviceId:id, state:deviceState, generation }
const data = {
  'device.status': strict({ ...device, acceptedAt:z.int(), confirmedAt:z.int().nullable(),
    inFlight:z.int().nonnegative(), cancelled:z.int().nonnegative(), uncertain:z.int().nonnegative(),
    calls:z.array(strict({callId:id, generation, startedAt:z.int(), cancelRequested:z.boolean(), expired:z.boolean(), bound:z.boolean()})),
    latest:strict({generation, endedAt:z.int(), outcome:z.enum(['submitted','discarded','unknown'])}).nullable() }),
  'device.control': strict({ ...device, receiptId:id, acceptedAt:z.int(),
    action:z.union([switchDevice,z.literal('cancel')]) }),
  'agent.info': agentInfo,
  'agent.configure': agentInfo,
  'task.review': z.union([reviewed.extend({ replayed: z.boolean() }), pending]),
  'review.read': z.union([reviewed, pending]),
  'review.list': strict({ ...success, reviews: z.array(strict(reviewEntry)), next: z.int().positive().optional() }),
  'task.continue': z.union([pending, offered, cancelled, strict({ ...success, ...identifiers, status: z.literal('completed'), replyId: id,
    baseVersionId: id, expectedLatestVersionId: id, sourceRevision: z.int(), resultRevision: z.int(),
    instruction: text, author: z.enum(actors), requestKey })]),
  'task.compare': z.union([pending, strict({ ...success, status: z.literal('no_base') }),
    strict({ ...success, status: z.literal('compared'), taskId: id, left: comparedFile, right: comparedFile,
      sourceNumber: z.int().positive().optional(), changes: z.array(fragment) })]),
  'task.download': z.union([pending, strict({ ...success, status: z.literal('ready'), filename: text, body: z.string() })]),
  'task.finalize': delivery,
  'task.shorten': z.union([delivery,offered,cancelled]),
  'session.open': strict(success),
  'session.logout': strict(success),
  'assistant.switch': strict({ ...success, taskId: id }),
  'grant.preview': z.union([strict({...success,status:z.literal('pending'),previews:z.array(strict(candidateRef))}),
    strict({...success,status:z.literal('preview'),...candidateRef,actor:z.enum(helpers),baseVersionId:id,
      expectedLatestVersionId:id,instruction:text,body:z.string(),proposedBody:z.string(),candidateDigest:agentId})]),
  'grant.decide': strict({ ...success, grantId: id }),
  'revision.status': z.union([state, strict({ ...success, status: z.enum(['ready','expired','cancelled','missing']) })]),
  'task.revise': z.union([state, strict({ ...success, status: z.literal('readonly'), answer: text }),
    strict({ ...success, status: z.literal('preview'), requestKey, previewId: id, expiresAt: z.int(),
      engine: z.enum(['builtin', 'direct', 'model']), replacement: text.optional() }),
    strict({ ...success, status: z.literal('cancelled') })]),
  'session.info': strict({ ...success, actor: z.enum(actors) }),
  'task.list': strict(listing),
  'task.choose': strict({ ...listing, status: z.literal('choose'), instruction: text,
    suggestions:z.array(target.extend({index:z.int().nonnegative(),number:z.int().positive(),action:targetAction})).min(1).max(8).optional() }),
  'chat.list': strict({ ...success, messages: z.array(message), next: z.int().positive().optional() }),
  'task.submit': strict({ ...success, ...identifiers }),
  'task.read': strict({ ...success, ...summary, message: strict({ messageId: id, text }), author: z.enum(actors),
    reviewExplicitOnly: z.literal(true).optional(), continuationPaused: z.literal(true).optional(),
    personalFinal: strict({ versionId: id, number: z.int().positive(), generation: z.int().positive() }).optional(),
    files: z.array(strict({ versionId: id, fileId: id, filename: text, noteId: id, note: z.string() })),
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
  'device.status': z.union([data['device.status'],denied]),
  'device.control': z.union([data['device.control'],denied]),
  'agent.info': z.union([agentInfo,denied]),
  'agent.configure': z.union([agentInfo,denied]),
  'task.review': z.union([data['task.review'], denied]),
  'review.read': z.union([data['review.read'], denied]),
  'review.list': z.union([data['review.list'], denied]),
  'task.continue': z.union([data['task.continue'], denied]),
  'task.compare': z.union([data['task.compare'], denied]),
  'task.download': z.union([data['task.download'], denied]),
  'task.finalize': z.union([data['task.finalize'], denied]),
  'task.shorten': z.union([data['task.shorten'], denied]),
  'session.open': z.union([data['session.open'], denied]),
  'session.logout': z.union([data['session.logout'], denied]),
  'assistant.switch': z.union([data['assistant.switch'], denied]),
  'grant.preview': z.union([data['grant.preview'], denied]),
  'grant.decide': z.union([data['grant.decide'], denied]),
  'task.revise': z.union([data['task.revise'], denied]),
  'revision.status': z.union([data['revision.status'], denied]),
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
const exampleQuote = { kind: 'selection', start: 0, end: 2, excerpt: '周五' } as const
const exampleReview = { ...ok, taskId, versionId, fileId: grantId, scope: exampleQuote, focus: '周五', question: '属实吗？',
  reviewId: receiptId, number: 1, createdAt: task.createdAt, sources: [], outcome: 'unverified',
  answer: '没有指定资料，无法核实。', citations: [] as number[], method: '用户授权助手', status: 'reviewed', author: 'a',
  receiptId, messageId, replyId: grantId, requestKey: 'verify' } as const
export const samples = {
  'device.status': { request:{}, success:{ ...ok,deviceId:taskId,state:'paused',generation:2,acceptedAt:1,
    confirmedAt:null,inFlight:0,cancelled:0,uncertain:0,calls:[],latest:null }, denied:refusal },
  'device.control': { request:{deviceId:taskId,expectedGeneration:1,action:'pause',requestKey:'pause'},
    success:{...ok,deviceId:taskId,state:'paused',generation:2,receiptId,acceptedAt:1,action:'pause'},denied:refusal },
  'agent.info': { request:{}, success:{ ...ok,available:false,enabled:false }, denied:refusal },
  'agent.configure': { request:{enabled:false}, success:{ ...ok,available:false,enabled:false }, denied:refusal },
  'task.review': { request: { taskId, versionId, fileId: grantId, scope: exampleQuote, focus: '周五',
    question: '属实吗？', materialIds: [], requestKey: 'verify' }, success: { ...exampleReview, replayed: false }, denied: refusal },
  'review.read': { request: { taskId, reviewId: receiptId }, success: exampleReview, denied: refusal },
  'review.list': { request: { taskId }, success: { ...ok, reviews: [] }, denied: refusal },
  'task.compare': { request: { taskId, right: { versionId, fileId: grantId } },
    success: { ...ok, status: 'no_base' }, denied: refusal },
  'task.continue': { request: { taskId, baseVersionId: versionId, expectedLatestVersionId: versionId,
    fileId: grantId, sourceId: messageId, instruction: '把结尾改为『再见！』', phase:'confirm', previewId:grantId, requestKey: 'ending' },
    success: { ...ok, taskId, messageId, receiptId, versionId: grantId, replyId: receiptId, status: 'completed',
      baseVersionId: versionId, expectedLatestVersionId: versionId, sourceRevision: 1, resultRevision: 2,
      instruction: '把结尾改为『再见！』', author: 'a', requestKey: 'ending' }, denied: refusal },
  'task.download': { request: { taskId, versionId, fileId: grantId },
    success: { ...ok, status: 'ready', filename: '周五前交第一版-V1-467e9c11.txt', body: source }, denied: refusal },
  'task.finalize': { request: { taskId, versionId, expectedGeneration: 0, confirmed:true, instruction: '第一版定稿', requestKey: 'final' },
    success: { ...ok, status: 'completed', versionId, number: 1, receiptId }, denied: refusal },
  'task.shorten': { request: { taskId, versionId, instruction: '再短一点', phase:'confirm', previewId:grantId, requestKey: 'shorten' },
    success: { ...ok, status: 'completed', versionId: grantId, number: 2, receiptId }, denied: refusal },
  'session.open': { request: { sessionDigest: '1'.repeat(64) }, success: ok, denied: refusal },
  'session.logout': { request: {}, success: ok, denied: refusal },
  'assistant.switch': { request: { taskId, helper: 'writer' }, success: { ...ok, taskId }, denied: refusal },
  'grant.preview': { request: {taskId}, success: {...ok,status:'pending',previews:[]}, denied:refusal },
  'grant.decide': { request: { grantId, approve: true }, success: { ...ok, grantId }, denied: refusal },
  'revision.status': { request: { taskId, requestKey: 'revise' },
    success: { ...ok, status: 'processing', callId: messageId }, denied: refusal },
  'task.revise': { request: { taskId, baseVersionId: versionId, expectedLatestVersionId: versionId,
    fileId: grantId, filename: '正文.txt', start: 0, end: 2, excerpt: '周五', instruction: '周六', literal:true, requestKey: 'revise', phase: 'confirm', mode: 'replace', previewId: grantId },
    success: { ...ok, status: 'completed', requestKey: 'revise', taskId, messageId, receiptId, replyId: grantId,
      baseVersionId: versionId, expectedLatestVersionId: versionId, versionId, sourceRevision: 1, resultRevision: 2,
      replayed: false }, denied: refusal },
  'session.info': { request: {}, success: { ...ok, actor: 'a' }, denied: failure('unauthenticated') },
  'task.list': { request: {}, success: { ...ok, tasks: [{ ...task, updatedAt: task.createdAt, versionId, number: 1, excerpt: source }] }, denied: refusal },
  'task.submit': { request: { action: 'organize', text: source, requestKey: 'example' },
    success: { ...ok, taskId, messageId, versionId, receiptId }, denied: refusal },
  'task.read': { request: { taskId }, success: { ...ok, ...task, author: 'a', discussion: [], files: [{ versionId, fileId: grantId, filename: '正文.txt', noteId: messageId, note: '' }], message: { messageId, text: source },
    history: [{ versionId, sourceId: messageId, number: 1, method:'用户授权助手', body: '请在周五前交第一版，下周一复核。' }],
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
