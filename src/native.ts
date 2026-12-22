import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { finished } from 'node:stream/promises'
import { promisify } from 'node:util'
import type { DatabaseSync } from 'node:sqlite'
import { localKey } from './binding.ts'
import { acknowledge, currentDevice } from './device.ts'
import { revisionAttempt } from './telemetry.ts'

type Control = {deviceId:string,generation:number,state:'active'|'paused'|'unbound'}
export type Permit = { deviceId:string,generation:number,signal:AbortSignal }

export type NativeAgent = {
  watch?: (db:DatabaseSync) => ()=>void
  id: string
  current?: () => boolean
  run: (context: object, schema: object, instruction: string, permit?:Permit) => Promise<unknown>
}

const execute = promisify(execFile)

function stampFor(executable: string) {
  try {
    const path = realpathSync.native(executable)
    const file = statSync(path, { bigint: true })
    if (!file.isFile() || (file.mode & 0o022n) !== 0n) return
    accessSync(path, constants.X_OK)
    const stamp = [executable, path, file.dev, file.ino, file.size, file.mtimeNs, file.ctimeNs]
    return createHash('sha256').update(stamp.join('\0')).digest('hex')
  } catch {
    return undefined
  }
}

function identity(executable:string, helper:string) {
  const tool = stampFor(executable), auth = stampFor(helper)
  return tool && auth ? createHash('sha256').update(JSON.stringify([tool,auth])).digest('hex') : undefined
}

async function print(executable: string, helper:string, id: string, input: string, schema: object, instruction: string, signal?:AbortSignal) {
  const cwd = mkdtempSync(join(realpathSync(tmpdir()), 'botcamp-agent-'))
  try {
    const args = [
      '--print', '--input-format', 'text', '--output-format', 'json',
      '--json-schema', JSON.stringify(schema), '--system-prompt', instruction,
      '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands',
      '--permission-prompts', 'none', '--restricted', '--bare', '--safe-mode', '--no-chrome',
      '--settings', JSON.stringify({apiKeyHelper:helper}),
    ]
    if (identity(executable,helper) !== id) throw Error()
    const call = execute(executable, args, {
      cwd,
      // Node implicitly copies the host's coverage path unless explicitly excluded.
      env: { HOME: cwd, TMPDIR: cwd, PATH: '/usr/bin:/bin', NODE_V8_COVERAGE: undefined },
      encoding: 'buffer', shell: false, maxBuffer: 1024 * 1024, timeout: 60_000, killSignal: 'SIGKILL',
    })
    const exited=call.child.pid ? revisionAttempt.getStore()?.begin('process') : undefined
    call.child.once('close',code=>exited?.(code===0?'returned':'unknown',code!==0))
    // Only the current one-shot child belongs to this request. A cancellation
    // is best effort. Wait for execFile to settle before reporting its return.
    signal?.addEventListener('abort',()=>call.child.kill('SIGTERM'),{once:true})
    const stdin = call.child.stdin!
    const sent = finished(stdin).then(() => true, () => {
      call.child.kill('SIGKILL')
      return false
    })
    stdin.end(input)
    const [{ stdout }, complete] = await Promise.all([call, sent])
    if (!complete || identity(executable,helper) !== id) throw Error()
    const result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(stdout))
    if (result?.type !== 'result' || result.subtype !== 'success' || result.is_error !== false ||
        !Object.hasOwn(result, 'structured_output')) throw Error()
    return result.structured_output
  } finally {
    rmSync(cwd, { recursive: true })
  }
}

export function nativeAgent(executable: string | undefined, helper: string | undefined): NativeAgent | undefined {
  // Claude treats apiKeyHelper as a shell command. Restrict it to one
  // literal absolute executable path, with no arguments or expansions.
  if (!executable || !isAbsolute(executable) || !helper || !isAbsolute(helper) ||
      /[^A-Za-z0-9_./-]/u.test(helper)) return
  const id = identity(executable,helper)
  if (!id) return
  let applied:Control|undefined
  let attached=false
  const receive = (control:Control) => {
    if (identity(executable,helper)!==id || (applied && control.generation<applied.generation)) return
    if (applied && control.generation===applied.generation &&
        (control.deviceId!==applied.deviceId || control.state!==applied.state)) return
    applied={...control}
    return {...applied}
  }
  return {
    id,
    // This is the execution adapter's own control reader. It changes the
    // same local gate used by run(), even when no work may be dispatched.
    // It never starts Claude or sends a synthetic user request as a probe.
    watch(db) {
      attached=true
      const timer = setInterval(()=>{
        if (db.isTransaction) return
        try {
          const device = currentDevice(db)
          if (applied?.generation===device.generation && (device.confirmed || device.state==='unbound')) return
          const proof = device.state==='unbound' ? undefined : localKey(db,device.id)
          if (device.state!=='unbound' && (!proof || proof!==device.credential)) return
          const reply = receive({deviceId:device.id,generation:device.generation,state:device.state})
          if (reply && proof && !device.confirmed) acknowledge(db,reply,proof)
        } catch { /* A missed control remains unconfirmed. Re-read the durable generation. */ }
      },750)
      timer.unref()
      return ()=>clearInterval(timer)
    },
    current: () => identity(executable,helper) === id,
    async run(context, schema, instruction, permit) {
      if (permit) {
        const gate = receive({deviceId:permit.deviceId, generation:permit.generation, state:'active'})
        if (gate?.state!=='active' || permit.signal.aborted) throw Error('Device unavailable')
      } else if (attached || applied) throw Error('Device permit missing')
      try {
        return await print(executable, helper, id, JSON.stringify(context), schema, instruction, permit?.signal)
      } catch {
        // Never expose process arguments, stderr, output or local paths to callers.
        throw Error('Agent unavailable')
      }
    },
  }
}
