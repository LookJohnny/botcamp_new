import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import type { DatabaseSync } from 'node:sqlite'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { input, result, type Actor, type Operation, type ResponseFor } from '../packages/contracts/index.ts'

export const material = { action: 'organize', text: '周五前交第一版\n下周一复核', requestKey: 'same_key' }
export type Endpoint = { dir: string, url: string }
export const credential = (site: Endpoint, actor: Actor) => readFileSync(join(site.dir, actor + '.token'), 'utf8')
export const channels = ['http', 'cli', 'mcp'] as const
export type Channel = typeof channels[number]

export async function connect(context: TestContext, site: Endpoint, actor: Actor, channel: Channel) {
  const token = credential(site, actor)
  const env = { BC_URL: site.url, BC_TOKEN: token }
  const client = new Client({ name: 'botcamp-test', version: '1' })
  if (channel === 'mcp') {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: ['src/mcp.ts'], env }))
    context.after(() => client.close())
    const list = await client.listTools()
    assert.deepEqual(list.tools.map(tool => tool.name).sort(), Object.keys(input).sort())
  }
  return async function call<Name extends Operation>(name: Name, body: unknown = {}): Promise<ResponseFor<Name>> {
    let payload: unknown
    if (channel === 'http') {
      const response = await fetch(site.url + '/api/v1/' + name, {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      payload = await response.json()
      const parsed = result[name].parse(payload)
      assert.equal(response.status, parsed.ok ? 200 : {
        forbidden: 403, unauthenticated: 401, invalid: 400, conflict: 409, unavailable: 503, disconnected: 503, unknown: 503, reselect: 422, paused: 409, unbound: 409, expired: 409, stale: 409, clarify: 422,
      }[parsed.error])
    } else if (channel === 'cli') {
      const child = spawn(process.execPath, ['src/cli.ts', name], { env })
      let raw = ''
      child.stdout.on('data', chunk => { raw += chunk })
      child.stdin.end(JSON.stringify(body))
      const [code] = await once(child, 'close')
      payload = JSON.parse(raw)
      assert.equal(code, result[name].parse(payload).ok ? 0 : 1)
    } else {
      const tool = await client.callTool({ name, arguments: body as Record<string, unknown> })
      payload = tool.structuredContent
      assert.equal(Boolean(tool.isError), !result[name].parse(payload).ok)
    }
    return result[name].parse(payload)
  }
}

export function counts(db: DatabaseSync, expected: number) {
  const tables = ['tasks', 'messages', 'versions', 'receipts']
  const values = tables.map(table => db.prepare('SELECT count(*) AS n FROM ' + table).get()?.n)
  assert.deepEqual(values, tables.map(() => expected))
  console.log('tasks/messages/versions/receipts:', values.join('/'))
}

export function success<Value extends { ok: boolean }>(value: Value): asserts value is Value & { ok: true } {
  assert.equal(value.ok, true)
}
