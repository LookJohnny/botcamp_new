import type { IncomingMessage, ServerResponse } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import { failure, input, type Operation, type ResponseFor } from '../packages/contracts/index.ts'
import { execute } from './service.ts'

function send(response: ServerResponse, outcome: ResponseFor<Operation>) {
  const status = outcome.ok ? 200 : {
    forbidden: 403, invalid: 400, conflict: 409, unauthenticated: 401, unavailable: 503,
  }[outcome.error]
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(outcome))
}

export async function handle(db: DatabaseSync, request: IncomingMessage, response: ServerResponse) {
  const name = request.url!.slice('/api/v1/'.length)
  const authorization = request.headers.authorization ?? ''
  if (!/^Bearer [a-f0-9]{64}$/.test(authorization)) return send(response, failure('unauthenticated'))
  if (!Object.hasOwn(input, name) || request.headers['content-type']?.split(';')[0] !== 'application/json') {
    return send(response, failure('invalid'))
  }
  let body: unknown
  try {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of request) {
      size += chunk.length
      if (size > 65536) return send(response, failure('invalid'))
      chunks.push(chunk)
    }
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
  } catch {
    return send(response, failure('invalid'))
  }
  send(response, execute(db, authorization.slice(7), name as Operation, body))
}
