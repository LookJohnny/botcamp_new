import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { failure, input, type Operation } from '../packages/contracts/index.ts'
import { localCall } from './client.ts'

const server = new Server({ name: 'botcamp-local', version: '1.0.0' }, { capabilities: { tools: {} } })
const descriptions: Record<Operation, string> = {
  'session.open': '本人用登录码建立独立临时会话，只提供新会话令牌的 SHA-256 摘要',
  'session.logout': '注销当前临时会话',
  'task.continue': '以指定原稿另存新版。核对来源消息和正文文件，要求用 把结尾改为『新句』，保留原请求重试',
  'task.compare': '只读对比两版正文。默认左侧为右侧真实底稿。受托时每侧须有 compare 委托，默认底稿用 baseGrantId',
  'task.download': '重新核验指定任务、版本和文件的下载权，只返回 UTF-8 正文及文件名',
  'task.finalize': '按明确指令标记个人定稿。填当前 personalFinal.generation，未标记填 0。不会外发',
  'task.shorten': '按明确要求缩短当前最新版，另存为新版，不移动定稿',
  'task.revise': '只改指定底稿选区，UTF-16 左闭右开。原样保留请求以便核对或重试',
  'revision.status': '按任务和原请求键核对本人有权查看的改稿结果，受托者须给原 grantId',
  'grant.decide': '仅本人可批准或拒绝指定范围的申请',
  'assistant.switch': '仅本人可更换本任务主助手，使旧选区、下载、定稿、缩短、续改和对比委托失效',
  'session.info': '核对当前开发身份',
  'task.list': '列出本人私人任务',
  'task.submit': '按明确指令整理成稿。受托提交必须携带原 grantId 和 taskId。',
  'task.read': '读取获准的原文、讨论和各版稿件',
  'task.choose': '保留续改要求，按标题查找本人候选，必须由本人明确选择，不写入',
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
