import { createServer, type ServerResponse } from 'node:http'
import type { Socket } from 'node:net'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openSite, siteDir, type Site } from './site.ts'
import type { Options } from './revision.ts'
import { nativeAgent } from './native.ts'
import { handle } from './api.ts'
import { Diagnostics } from './telemetry.ts'
import { currentDevice, deviceRequest } from './device.ts'
import { localKey } from './binding.ts'
import { failure } from '../packages/contracts/index.ts'

function coreReady(site:Site) {
  try {
    // Resolve the tables used together by a revision without taking a write
    // lock or interpreting an unrelated in-flight writer as an outage.
    site.db.prepare(`SELECT r.id,v.id,m.id FROM receipts r JOIN versions v ON v.id=r.version
      JOIN messages m ON m.id=r.message LIMIT 0`).all()
    return site.db.prepare('SELECT id FROM site').get()?.id===site.id &&
      site.db.prepare('PRAGMA query_only').get()?.query_only===0 &&
      site.db.prepare('PRAGMA journal_mode').get()?.journal_mode==='wal'
  } catch { return false }
}

function executionState(site:Site,agent:Options['agent']) {
  try {
    const device=currentDevice(site.db)
    if (device.state!=='active') return device.state
    if (!device.credential || device.credential!==localKey(site.db,device.id)) return 'degraded'
    if (!agent) return 'unconfigured'
    return agent.current?.()===false?'degraded':'available'
  } catch { return 'degraded' }
}

export function start(site: Site, port = 0, options: Options = {}) {
  const diagnostics = new Diagnostics(site.id,options.trace)
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
    // close() stops new connections, but an existing socket may pipeline another request.
    if (!server.listening) {
      response.writeHead(503, { Connection: 'close', 'Content-Type': 'application/json' })
      response.end(JSON.stringify(failure('unavailable')))
      return
    }
    const host = '127.0.0.1:' + request.socket.localPort
    if (request.headers.host !== host || (request.headers.origin && request.headers.origin !== 'http://' + host)) {
      response.writeHead(403).end()
      return
    }
    const path = request.url ?? ''
    if (request.method==='GET' && (path==='/api/v1/live' || path==='/api/v1/ready')) {
      const ok=path==='/api/v1/live' || coreReady(site)
      response.writeHead(ok?200:503,{'Content-Type':'application/json'}).end(JSON.stringify({version:1,ok}))
      return
    }
    if (request.method==='GET' && path==='/api/v1/diagnostics') {
      const token=/^Bearer ([a-f0-9]{64})$/.exec(request.headers.authorization??'')?.[1]
      const gate=token ? deviceRequest(site.db,token,'device.status',{}) : failure('unauthenticated')
      const code=gate.ok?200:gate.error==='unauthenticated'?401:gate.error==='forbidden'?403:503
      const snapshot=gate.ok ? {version:1,ok:true,execution:executionState(site,options.agent),...diagnostics.snapshot()} : gate
      response.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify(snapshot))
      return
    }
    if (request.method === 'POST' && path.startsWith('/api/v1/')) {
      void handle(site.db, request, response, options,diagnostics)
      return
    }
    if (request.method === 'GET' && path === '/api/v1/health') {
      let ok = false
      try {
        ok = site.db.prepare('SELECT id FROM site').get()?.id === site.id
      } catch {
        response.writeHead(503, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ version: 1, ok: false }))
        return
      }
      response.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ version: 1, ok, site: site.id }))
      return
    }
    if (request.method === 'GET' && (path === '/' || /^\/assets\/[\w-]+\.(js|css)$/.test(path))) {
      try {
        const file = readFileSync(path === '/' ? 'dist/index.html' : 'dist' + path)
        const type = path === '/' ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript'
        response.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(file)
        return
      } catch {}
    }
    response.writeHead(404).end()
  })
  const stop = options.agent?.watch?.(site.db)
  if (stop) server.once('close',stop)
  return server.listen(port, '127.0.0.1')
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const site = openSite(siteDir)
  // A closed or saturated diagnostic pipe must never terminate the server
  // or hold an unbounded queue of private local spans.
  const tracing=process.env.BC_TRACE==='1'
  if (tracing) process.stderr.on('error',()=>{ /* reported by the write callback */ })
  const server = start(site, Number(process.env.PORT ?? 4317), {
    agent: nativeAgent(process.env.BC_AGENT_CLAUDE,process.env.BC_AGENT_CLAUDE_AUTH_HELPER),
    trace: tracing ? event => new Promise<void>((resolve,reject)=>{
      if (!process.stderr.writable || process.stderr.writableNeedDrain) return reject()
      process.stderr.write(JSON.stringify(event)+'\n',error=>error?reject():resolve())
    }) : undefined,
  })
  server.once('listening', () => {
    const address = server.address()
    if (address && typeof address !== 'string') console.log('http://127.0.0.1:' + address.port)
  })
  // Responses on one socket finish in request order. Only its last accepted
  // response may close the connection, even when several requests overlap.
  const connections = new Map<Socket, ServerResponse | undefined>()
  server.on('connection', socket => {
    connections.set(socket, undefined)
    socket.once('close', () => connections.delete(socket))
  })
  server.on('request', ({ socket }, response) => {
    if (!server.listening) return
    connections.set(socket, response)
    response.once('finish', () => {
      if (connections.get(socket) === response) connections.set(socket, undefined)
    })
  })
  function shutdown() {
    if (!server.listening) return
    server.close(() => site.db.close())
    for (const [socket, response] of connections) {
      if (!response) socket.destroy() // Idle, preconnected or still sending headers.
      else if (!response.headersSent) response.setHeader('Connection', 'close')
      else response.once('finish', () => socket.end())
    }
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}
