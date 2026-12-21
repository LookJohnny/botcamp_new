import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { failure, input, type Operation } from '../packages/contracts/index.ts'
import { localCall } from './client.ts'

const server = new Server({ name: 'botcamp-local', version: '1.0.0' }, { capabilities: { tools: {} } })
const descriptions: Record<Operation, string> = {
  'session.info': '核对当前开发身份',
  'task.list': '列出本人私人任务',
  'task.submit': '按明确指令整理成稿。受托提交必须携带原 grantId 和 taskId。',
  'task.read': '读取获准的任务原文和 V1',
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
