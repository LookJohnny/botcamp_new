import { createServer } from 'node:http'
import type { Socket } from 'node:net'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openSite, siteDir, type Site } from './site.ts'
import type { Options } from './revision.ts'
import { handle } from './api.ts'

export function start(site: Site, port = 0, options: Options = {}) {
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
    const host = '127.0.0.1:' + request.socket.localPort
    if (request.headers.host !== host || (request.headers.origin && request.headers.origin !== 'http://' + host)) {
      response.writeHead(403).end()
      return
    }
    const path = request.url ?? ''
    if (request.method === 'POST' && path.startsWith('/api/v1/')) {
      void handle(site.db, request, response, options)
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
  return server.listen(port, '127.0.0.1')
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const site = openSite(siteDir)
  const server = start(site, Number(process.env.PORT ?? 4317), {
    trace: process.env.BC_TRACE === '1' ? event => console.error(JSON.stringify(event)) : undefined,
  })
  server.once('listening', () => {
    const address = server.address()
    if (address && typeof address !== 'string') console.log('http://127.0.0.1:' + address.port)
  })
  // A browser can preconnect without ever sending a request. Node's HTTP
  // drain may otherwise hold the site open until the first header timeout.
  const connections = new Set<Socket>()
  server.on('connection', socket => {
    connections.add(socket)
    socket.once('close', () => connections.delete(socket))
  })
  process.on('SIGTERM', () => {
    if (!server.listening) return
    server.close(() => site.db.close())
    for (const socket of connections) if (socket.bytesRead === 0) socket.destroy()
  })
}
