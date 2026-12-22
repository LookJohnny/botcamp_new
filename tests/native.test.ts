import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { nativeAgent as connectAgent } from '../src/native.ts'

// This inert executable is used only for its identity. The isolated
// protocol process checks the argument, never authenticates or reads a key.
const helper = '/usr/bin/true'
const nativeAgent = (path?:string) => connectAgent(path,helper)

function fixture(t: TestContext, program: string) {
  const dir = mkdtempSync(join(tmpdir(), 'botcamp-fake-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const executable = join(dir, 'fake cli.cjs')
  writeFileSync(executable, '#!' + process.execPath + '\n' + program, { mode: 0o700 })
  return executable
}

test('Claude print · send only the supplied context over stdin and return the structured candidate', async t => {
  const executable = fixture(t, `
    const input = require('node:fs').readFileSync(0, 'utf8')
    console.log(JSON.stringify({
      type: 'result', subtype: 'success', is_error: false, result: 'ignore',
      structured_output: {
        input, argv: process.argv.slice(2), keys: Object.keys(process.env),
        home: process.env.HOME, tmp: process.env.TMPDIR, path: process.env.PATH, cwd: process.cwd()
      }
    }))
  `)
  const agent = nativeAgent(executable)
  assert.ok(agent)
  // Node forwards this host path specially, even with an explicit child environment.
  const previous = process.env.NODE_V8_COVERAGE
  process.env.NODE_V8_COVERAGE = executable + '-coverage'
  t.after(() => {
    if (previous === undefined) delete process.env.NODE_V8_COVERAGE
    else process.env.NODE_V8_COVERAGE = previous
  })
  const context = { excerpt: '合成引文 🎬\n--tools Bash $HOME', question: '合成问题' }
  const schema = { type: 'object' }
  const instruction = 'synthetic instruction'
  const result = await agent.run(context, schema, instruction) as {
    input: string, argv: string[], keys: string[], home: string, tmp: string, path: string, cwd: string
  }
  assert.equal(result.input, JSON.stringify(context))
  assert.deepEqual(result.argv, [
    '--print', '--input-format', 'text', '--output-format', 'json',
    '--json-schema', JSON.stringify(schema), '--system-prompt', instruction,
    '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands',
    '--permission-prompts', 'none', '--restricted', '--bare', '--safe-mode', '--no-chrome',
    '--settings', JSON.stringify({apiKeyHelper:helper}),
  ])
  assert.notEqual(result.cwd, process.cwd())
  assert.equal(result.cwd, result.home)
  assert.equal(result.cwd, result.tmp)
  assert.equal(result.path, '/usr/bin:/bin')
  // macOS can add this encoding flag when launching a process with an empty environment.
  assert.deepEqual(result.keys.filter(k => k !== '__CF_USER_TEXT_ENCODING').sort(), ['HOME', 'PATH', 'TMPDIR'])
  assert.equal(existsSync(result.cwd), false)
})

test('Claude print · only opt in to an absolute executable and bind consent to its current identity', async t => {
  const executable = fixture(t, 'process.exitCode = 1')
  const link = executable + '-link'
  symlinkSync(executable, link)
  for (const path of [undefined, '', 'claude', './claude', executable + '-missing', tmpdir()]) {
    assert.equal(nativeAgent(path), undefined)
  }
  chmodSync(executable, 0o600)
  assert.equal(nativeAgent(executable), undefined)
  chmodSync(executable, 0o700)
  const agent = nativeAgent(link)
  assert.ok(agent)
  assert.match(agent.id, /^[0-9a-f]{64}$/)
  assert.equal(nativeAgent(link)?.id, agent.id)
  assert.notEqual(nativeAgent(executable)?.id, agent.id)

  const marker = executable + '-unexpected-run'
  const substitute = fixture(t, "require('node:fs').writeFileSync(" + JSON.stringify(marker) + ", 'unexpected')")
  renameSync(substitute, executable)
  assert.notEqual(nativeAgent(link)?.id, agent.id)
  await assert.rejects(agent.run({}, {}, 'test'))
  assert.equal(existsSync(marker), false)
})

const success = { type: 'result', subtype: 'success', is_error: false, structured_output: { ok: true } }

test('Claude print · reject malformed, incomplete and failed envelopes without a text fallback', async t => {
  const executable = fixture(t, `
    const { raw } = JSON.parse(require('node:fs').readFileSync(0, 'utf8'))
    process.stdout.write(Buffer.from(raw, 'base64'))
  `)
  const agent = nativeAgent(executable)!
  for (const raw of [
    '', 'synthetic diagnostic', 'null', JSON.stringify([success]),
    JSON.stringify({ ...success, type: 'assistant' }),
    JSON.stringify({ ...success, subtype: 'error_max_turns' }),
    JSON.stringify({ ...success, is_error: true }),
    JSON.stringify({ ...success, is_error: undefined }),
    JSON.stringify({ ...success, structured_output: undefined, result: '{"ok":true}' }),
    JSON.stringify(success) + JSON.stringify(success),
    Buffer.concat([Buffer.from(JSON.stringify(success).slice(0, -1) + ',"extra":"'), Buffer.of(255), Buffer.from('"}')]),
  ]) {
    const call = agent.run({ raw: Buffer.from(raw).toString('base64') }, {}, 'test')
    await assert.rejects(call, { message: 'Agent unavailable' })
  }
})

test('Claude print · failed exit, signal, excess bytes and broken input are unavailable without leaking child output', async t => {
  const executable = fixture(t, `
    const { mode } = JSON.parse(require('node:fs').readFileSync(0, 'utf8'))
    process.stderr.write('synthetic diagnostic')
    if (mode === 'stderr') process.stderr.write('z'.repeat(2 ** 21))
    const result = ${JSON.stringify(success)}
    if (mode === 'stdout') result.padding = 'x'.repeat(2 ** 21)
    console.log(JSON.stringify(result))
    if (mode === 'exit') process.exitCode = 2
    if (mode === 'signal') process.kill(process.pid, 'SIGKILL')
  `)
  const agent = nativeAgent(executable)!
  for (const mode of ['exit', 'signal', 'stderr', 'stdout']) {
    await assert.rejects(agent.run({ mode }, {}, 'test'), { message: 'Agent unavailable' })
  }
  const earlyExit = fixture(t, `console.log('${JSON.stringify(success)}')`)
  await assert.rejects(nativeAgent(earlyExit)!.run({ text: 'x'.repeat(2 ** 21) }, {}, 'test'),
    { message: 'Agent unavailable' })
})

test('Claude print · startup failure and replacement mid-call invalidate the response', async t => {
  const missingInterpreter = fixture(t, '')
  writeFileSync(missingInterpreter, '#!' + missingInterpreter + '-unavailable\n')
  const missing = nativeAgent(missingInterpreter)!
  await assert.rejects(missing.run({}, {}, 'test'), { message: 'Agent unavailable' })

  const swap = fixture(t, `
    const fs = require('node:fs')
    fs.readFileSync(0)
    fs.appendFileSync(__filename, '\\n')
    console.log('${JSON.stringify(success)}')
  `)
  const bound = nativeAgent(swap)!
  await assert.rejects(bound.run({}, {}, 'test'), { message: 'Agent unavailable' })
  assert.notEqual(bound.id, nativeAgent(swap)?.id)
})


test('bare mode requires an explicit trusted native authentication helper pinned to the consent', async t=>{
  const executable = fixture(t,'process.exit(1)')
  for (const invalid of [undefined,'','helper','/missing','/usr/bin/true --extra','/usr/bin/true;id',tmpdir()]) {
    assert.equal(connectAgent(executable,invalid),undefined)
  }
  const first = connectAgent(executable,helper)
  assert.ok(first)
  assert.notEqual(connectAgent(executable,'/usr/bin/false')?.id,first.id)
  const link = join(mkdtempSync(join(tmpdir(),'bc-synthetic-')),'helper')
  t.after(()=>rmSync(join(link,'..'),{recursive:true}))
  symlinkSync(helper,link)
  const agent = connectAgent(executable,link)
  assert.ok(agent)
  renameSync(link,link+'.disabled')
  await assert.rejects(agent.run({},{},'test'))
  assert.equal(connectAgent(executable,link),undefined)
})
