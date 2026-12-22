import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { initSite } from '../src/site.ts'
import { connect, success } from './driver.ts'

// This is the outermost process boundary. No product imports, authorization
// shortcuts or text classification in the executable. The script reads only
// a preselected synthetic response and records the exact stdin it received.
export async function production(t:TestContext, initialize:(dir:string)=>unknown = initSite, trace=false) {
  const root = mkdtempSync(join(tmpdir(),'bc-network-'))
  const dir = join(root,'site'), executable = join(root,'claude')
  initialize(dir)
  // The synthetic protocol double never invokes a helper. Fail closed
  // if any integration accidentally attempts to execute it.
  const helper = join(root,'inert-helper')
  writeFileSync(helper,'#!/bin/sh\nexit 1\n',{mode:0o700})
  const quote = (s:string)=>"'" + s.replaceAll("'","'\\''") + "'"
  writeFileSync(executable,'#!/bin/sh\nexec /usr/bin/sandbox-exec -p \'(version 1) (allow default) (deny network*)\' '+
    quote(process.execPath)+' "$0.mjs" "$@"\n',{mode:0o700})
  writeFileSync(executable+'.mjs',`
    import { appendFileSync, readFileSync } from 'node:fs'
    import { setTimeout as delay } from 'node:timers/promises'
    import assert from 'node:assert/strict'
    import { fileURLToPath } from 'node:url'
    const file = fileURLToPath(import.meta.url)
    const args = process.argv.slice(2)
    for (const flag of ['--print','--bare','--safe-mode','--no-session-persistence','--restricted','--disable-slash-commands','--strict-mcp-config','--no-chrome']) assert(args.includes(flag))
    const option = name=>args[args.indexOf(name)+1]
    assert.deepEqual(JSON.parse(option('--settings')),{apiKeyHelper:${JSON.stringify(helper)}})
    assert.equal(option('--input-format'),'text')
    assert.equal(option('--output-format'),'json')
    assert.equal(option('--permission-prompts'),'none')
    assert.equal(option('--tools'),'')
    const schema = JSON.parse(option('--json-schema'))
    assert.equal(schema.type,'object')
    assert.equal(process.env.HOME,process.cwd())
    assert(!Object.keys(process.env).some(k=>k.startsWith('BC_') || k.includes('TOKEN') || k.includes('API_KEY')))
    const {output,ms,broken} = JSON.parse(readFileSync(file+'.reply','utf8'))
    const input = JSON.parse(readFileSync(0,'utf8'))
    appendFileSync(file+'.calls', JSON.stringify(input)+'\\n')
    await delay(ms)
    if (broken) process.exit(1)
    if (input.operation==='review') {
      const items=schema.anyOf.find(s=>s.properties?.citations).properties.citations
      assert.equal(items.maxItems,8)
      assert(!items.uniqueItems)
      appendFileSync(file+'.outputs',JSON.stringify(output)+'\\n')
    }
    console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,structured_output:output}))
  `)
  function respond(output:unknown, ms=0, broken=false) {
    writeFileSync(executable+'.mjs.reply', JSON.stringify({output,ms,broken}))
  }
  function calls() {
    const file = executable+'.mjs.calls'
    return existsSync(file) ? readFileSync(file,'utf8').trim().split('\n').map(s=>JSON.parse(s)) : []
  }
  async function waitCount(n:number) {
    for (let i=0;i<200 && calls().length<n;i++) await delay(25)
    assert.equal(calls().length,n)
  }
  async function launch(connected:boolean|'missing-helper'=true, tracing=trace) {
    const child = spawn('pnpm',['start'],{detached:true,stdio:['ignore','pipe','pipe'],
      env:{PATH:process.env.PATH,HOME:root,BC_DATA:dir,PORT:'0',BC_TRACE:tracing?'1':'0',
        ...(connected && {BC_AGENT_CLAUDE:executable}),...(connected===true && {BC_AGENT_CLAUDE_AUTH_HELPER:helper})}})
    const closed = once(child,'close')
    let log = ''
    let stderr=''
    child.stderr.on('data',chunk=>{log+=chunk;stderr+=chunk})
    const url = await new Promise<string>((resolve,reject)=>{
      child.stdout.on('data',chunk=>{
        log+=chunk
        const match=log.match(/http:\/\/127\.0\.0\.1:\d+/)
        if (match) resolve(match[0])
      })
      void closed.then(()=>reject(Error('pnpm start failed: '+log.slice(-300))))
    })
    async function stop() {
      if (child.exitCode===null && !child.signalCode) process.kill(-child.pid!,'SIGTERM')
      await closed
    }
    return {url,stop,diagnostics:()=>stderr,cutPipe:()=>child.stderr.destroy()}
  }
  let server = await launch()
  const db = new DatabaseSync(join(dir,'site.sqlite'),{readOnly:true,timeout:5000})
  t.after(async()=>{db.close();await server.stop();rmSync(root,{recursive:true})})
  const site = {dir,get url(){return server.url},db,respond,calls,waitCount,
    diagnostics:()=>server.diagnostics(),cutPipe:()=>server.cutPipe(),
    reviewOutputs(){return readFileSync(executable+'.mjs.outputs','utf8').trim().split('\n').map(s=>JSON.parse(s))},
    async peer(){
      const other=await launch()
      t.after(other.stop)
      return {dir,url:other.url,diagnostics:other.diagnostics}
    },
    changeHelper(){writeFileSync(helper,'#!/bin/sh\nexit 2\n# changed\n')},
    async restart(connected:boolean|'missing-helper'=true,tracing=trace){await server.stop();server=await launch(connected,tracing)}}
  return site
}

export async function enable(t:TestContext, site:Awaited<ReturnType<typeof production>>) {
  const call = await connect(t,site,'a','http')
  const current = await call('agent.info')
  assert(current.ok && current.available && current.agentId)
  const allowed = await call('agent.configure',{enabled:true,agentId:current.agentId})
  success(allowed)
  assert(allowed.enabled)
  return call
}
