import { deviceRequest } from './device.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import { failure, input, type Operation, type ResponseFor } from '../packages/contracts/index.ts'
import { revise, uncertainPreview, type Options, type Trace } from './revision.ts'
import { preference } from './agent.ts'
import { ownerDecision } from './approval.ts'
import { assisted } from './assisted.ts'
import { execute } from './service.ts'

function send(response: ServerResponse, outcome: ResponseFor<Operation>) {
  const status = outcome.ok ? 200 : {
    forbidden: 403, invalid: 400, conflict: 409, unauthenticated: 401, unavailable: 503, unknown: 503, disconnected: 503, reselect: 422, paused: 409, unbound: 409, expired: 409, stale: 409, clarify: 422,
  }[outcome.error]
  if (!outcome.ok && outcome.error === 'stale') {
    response.statusMessage = outcome === uncertainPreview ? 'Uncertain Preview' : 'Stale Revision'
  }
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
    const limit = name === 'task.review' || name === 'task.revise' || name === 'grant.issue' ? 160 * 1024 : 65536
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
  if (operation==='grant.preview' || (operation==='grant.decide' && body && typeof body==='object' &&
      ('previewId' in body || 'candidateDigest' in body))) {
    return send(response,ownerDecision(db,token,operation,body,options.agent))
  }
  if (operation === 'device.status' || operation === 'device.control') {
    return send(response,deviceRequest(db,token,operation,body))
  }
  if (operation === 'agent.info' || operation === 'agent.configure') {
    return send(response, preference(db,token,options.agent,operation,body))
  }
  if ((operation==='task.choose' && body && typeof body==='object' && 'targets' in body) ||
      operation === 'task.review' || operation === 'task.submit' || operation === 'task.continue' ||
      operation === 'task.shorten' || (operation==='task.revise' && body && typeof body==='object' &&
        'phase' in body && body.phase==='ask')) return send(response,await assisted(db,token,operation,body,options))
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
