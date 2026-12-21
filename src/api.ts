import type { IncomingMessage, ServerResponse } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import { failure, input, type Operation, type ResponseFor } from '../packages/contracts/index.ts'
import { revise, type Options, type Trace } from './revision.ts'
import { execute } from './service.ts'

function send(response: ServerResponse, outcome: ResponseFor<Operation>) {
  const status = outcome.ok ? 200 : {
    forbidden: 403, invalid: 400, conflict: 409, unauthenticated: 401, unavailable: 503, reselect: 422, stale: 409, clarify: 422,
  }[outcome.error]
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(outcome))
}

export async function handle(db: DatabaseSync, request: IncomingMessage, response: ServerResponse, options: Options) {
  const name = request.url!.slice('/api/v1/'.length)
  const authorization = request.headers.authorization ?? ''
  if (!/^Bearer [a-f0-9]{64}$/.test(authorization)) return send(response, failure('unauthenticated'))
  if (!Object.hasOwn(input, name) || request.headers['content-type']?.split(';')[0] !== 'application/json') {
    return send(response, failure('invalid'))
  }
  let body: unknown
  try {
    // A full review can carry the original selection, focus and question,
    // each up to 8,000 UTF-16 units, including escaped control characters.
    const limit = name === 'task.review' || name === 'grant.issue' ? 160 * 1024 : 65536
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of request) {
      size += chunk.length
      if (size > limit) return send(response, failure('invalid'))
      chunks.push(chunk)
    }
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
  } catch {
    return send(response, failure('invalid'))
  }
  const operation = name as Operation
  const token = authorization.slice(7)
  if (operation !== 'task.revise') return send(response, execute(db, token, operation, body))
  if (!options.trace) return send(response, await revise(db, token, body, options))
  let last: Trace | undefined
  const start = performance.now()
  response.once('close', () => {
    if (last && !response.writableFinished) {
      try {
        options.trace?.({ correlation: last.correlation, stage: 'response', category: 'disconnected',
          elapsedMs: Math.round(performance.now() - start) })
      } catch {}
    }
  })
  send(response, await revise(db, token, body, { ...options, trace(event) {
    last = event
    options.trace!(event)
  } }))
}
