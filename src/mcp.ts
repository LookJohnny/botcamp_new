import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { failure, input, type Operation } from '../packages/contracts/index.ts'
import { localCall } from './client.ts'

const server = new Server({ name: 'botcamp-local', version: '1.0.0' }, { capabilities: { tools: {} } })
const descriptions: Record<Operation, string> = {
  'device.status': '仅机主读取本机派发、确认和在途状态。不会启动执行或确认设备',
  'device.control': '仅机主决定暂停、恢复、取消指定在途工作、解绑或重新绑定。按原键重试，不得代批',
  'agent.info': '本人查看可选助手与本账号授权状态',
  'agent.configure': '仅本人核对数据去向和费用后选择开关。启用需提供当前 agentId',
  'task.review': '只复核指定稿，问题须写在引文外，改稿、撤回和多项要求请分开。选句用 UTF-16 半开区间及原文，整篇用完整正文的 SHA-256 和目标原句。资料限本人指定的同任务文字记录',
  'review.read': '核对指定复核的历史、原稿及所用资料权限后返回原结论',
  'review.list': '本人按原任务分页查看复核索引，查看结论请另调 review.read',
  'session.open': '本人用登录码建立独立临时会话，只提供新会话令牌的 SHA-256 摘要',
  'session.logout': '注销当前临时会话',
  'task.continue': '以指定原稿另存新版。核对来源消息和正文文件，先 phase=preview，确认时携原输入和 previewId，取消用 cancel',
  'task.compare': '只读对比两版正文。默认左侧为右侧真实底稿。受托时每侧须有 compare 委托，默认底稿用 baseGrantId',
  'task.download': '重新核验指定任务、版本和文件的下载权，只返回 UTF-8 正文及文件名',
  'task.finalize': '按明确指令标记个人定稿。本人确认后传 confirmed=true 和当前 personalFinal.generation，未标记填 0。不会外发',
  'task.shorten': '助手缩短最新版。先 phase=preview，确认时携原输入和 previewId，取消用 cancel，不移动定稿',
  'task.revise': '选区为 UTF-16 左闭右开。先 phase=preview，逐字替换用 mode=replace 且 literal=true，instruction 只写实际新正文。自由要求用 mode=rewrite 交获准助手。改口先撤回旧预览，再用新键。用户确认后原样带回 previewId 并改为 confirm，撤回用 cancel。只问字数原意用 ask。不得代批',
  'revision.status': '按任务和原请求键只读核对改稿结果，受托者须给原 grantId。ready 仍需有效预览和明确确认。旧调用待核对时不要换键重新生成',
  'grant.preview': '仅本人按 taskId 查待审稿件，加 grantId 和 previewId 查看具体候选和底稿。请本人审阅正文后再决定',
  'grant.decide': '仅本人可决定授权。新生成的受托改稿还须本人审阅后带 previewId 和 candidateDigest 批准或拒绝具体内容，不得代批',
  'assistant.switch': '仅本人可更换本任务主助手，使旧选区、下载、定稿、缩短、续改、对比和复核委托失效',
  'session.info': '核对当前开发身份',
  'task.list': '列出本人私人任务',
  'task.submit': '本人原样存稿用 action=save、title 和 text。委托助手整理用 organize，受托提交必须携带原 grantId 和 taskId。',
  'task.read': '读取获准的原文、讨论和各版稿件',
  'task.choose': '本人按标题查目录。可另带 requestKey、targets（至多 8 个本人 taskId 和当前 versionId）和 instruction 让授权助手建议目标，仅送标题与最新版本号及要求。不自动执行，需另行选定并核实版本',
  'chat.list': '查看本人私聊消息，按时间向前翻页',
  'task.append': '按明确选择在底稿末尾另起一行追加 text，instruction 仅作要求记录',
  'task.note': '向指定任务归档文字，不改稿',
  'message.move': '将指定消息从 taskId 纠正到 targetTaskId，不改变来源及权限',
  'grant.issue': '仅本人可授权指定助手，expiresAt 为 UTC 毫秒时间戳',
  'grant.revoke': '仅本人可撤回自己的授权',
}
server.setRequestHandler(ListToolsRequestSchema, () => ({
  tools: (Object.keys(input) as Operation[]).map(name => ({
    name, description: descriptions[name],
    inputSchema: { ...z.toJSONSchema(input[name]), type: 'object' as const },
  })),
}))
server.setRequestHandler(CallToolRequestSchema, async request => {
  const { name, arguments: body } = request.params
  const outcome = Object.hasOwn(input, name) ? await localCall(name as Operation, body ?? {}) : failure('invalid')
  return { content: [{ type: 'text' as const, text: JSON.stringify(outcome) }],
    structuredContent: outcome, isError: !outcome.ok }
})
await server.connect(new StdioServerTransport())
