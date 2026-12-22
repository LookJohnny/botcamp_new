import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { finished } from 'node:stream/promises'
import { promisify } from 'node:util'

export type NativeAgent = {
  id: string
  current?: () => boolean
  run: (context: object, schema: object, instruction: string) => Promise<unknown>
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

async function print(executable: string, helper:string, id: string, input: string, schema: object, instruction: string) {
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
  return {
    id,
    current: () => identity(executable,helper) === id,
    async run(context, schema, instruction) {
      try {
        return await print(executable, helper, id, JSON.stringify(context), schema, instruction)
      } catch {
        // Never expose process arguments, stderr, output or local paths to callers.
        throw Error('Agent unavailable')
      }
    },
  }
}
