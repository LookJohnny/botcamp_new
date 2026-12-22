import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test, type TestContext } from 'node:test'
import { failure } from '../packages/contracts/index.ts'
import { call } from '../src/client.ts'
import { digest } from '../src/site.ts'
import { connect, success } from './driver.ts'
import { enable, production } from './network-site.ts'
import { protocolSite } from './protocol-site.ts'

const names = ['task.continue', 'task.shorten', 'task.revise'] as const
type Operation = typeof names[number]
type Client = Awaited<ReturnType<typeof connect>>
const answer = (op: Operation) => op === 'task.revise' ? { replacement: '新句' } : { body: '短稿' }

async function requests(a: Client, op: Operation) {
  const saved = await a('task.submit', { action: 'save', title: '同名', text: '原句与若干补充。', requestKey: 'save' })
  success(saved)
  const { taskId, versionId } = saved
  const read = await a('task.read', { taskId })
  success(read)
  const { fileId, filename } = read.files[0]!
  const base = { taskId, baseVersionId: versionId, fileId, expectedLatestVersionId: versionId }
  const target = op === 'task.revise' ? { ...base, filename, excerpt: '原句', start: 0, end: 2, mode: 'rewrite' } :
    op === 'task.shorten' ? { taskId, versionId } : { ...base, sourceId: saved.messageId }
  const first = { ...target, phase: 'preview', instruction: '突出重点', requestKey: 'A' }
  const second = { ...first, requestKey: 'B', instruction: '改换写法' }
  return { first, second, taskId, versionId }
}

async function prepared(t: TestContext, op: Operation, output: unknown) {
  const site = await protocolSite(t, output)
  const a = await connect(t, site, 'a', 'http')
  const requestsForSite = await requests(a, op)
  const counts = () => ['versions','files','messages','receipts','progress','draft_actions','revisions','reviews']
    .map(name => Number(site.db.prepare('SELECT count(*) n FROM ' + name).get()!.n))
  const before = counts()
  const delta = () => counts().map((n,i) => n - before[i]!)
  return { ...requestsForSite, a, site, delta }
}

const none = Array(8).fill(0)
for (const op of names) {
  for (const effect of ['clarify','invalid','unknown','cancel','expired'] as const)
    test(op + ' · durable acceptance supersedes even when B ends ' + effect, async t => {
      let count = 0
      const { first, second, a, site, delta } = await prepared(t, op, () => {
        if (++count === 1) return answer(op)
        if (effect === 'clarify') return { clarify: true }
        if (effect === 'invalid') return { ...answer(op), authority: 'unexpected' }
        if (effect === 'unknown') throw Error('no response')
        return answer(op)
      })
      const old = await a(op, first)
      assert.ok(old.ok && old.status === 'preview')
      const accepted = await a(op, second)
      if (effect === 'cancel' || effect === 'expired') {
        assert.ok(accepted.ok && accepted.status === 'preview')
        if (effect === 'cancel') success(await a(op, { ...second, phase: 'cancel', previewId: accepted.previewId }))
        else t.mock.timers.enable({ apis: ['Date'], now: accepted.expiresAt + 1 })
      } else if (effect === 'unknown' && op === 'task.revise') {
        assert.ok(accepted.ok && accepted.status === 'unknown')
      } else assert.deepEqual(accepted, failure(effect === 'unknown' ? 'unknown' : 'clarify'))
      const decision = { ...first, phase: 'confirm', previewId: old.previewId }
      const outcome = await a(op, decision)
      console.log(op, effect, 'A', outcome.ok ? outcome.status : outcome.error, 'calls', count, 'delta', delta())
      assert.deepEqual(outcome, failure('stale'))
      assert.deepEqual(await a(op, first), failure('stale'))
      if (op === 'task.revise') assert.deepEqual(await a('revision.status',
        { taskId: first.taskId, requestKey: first.requestKey }), failure('stale'))
      assert.deepEqual(delta(), none)
      assert.equal(site.calls.length, 2)
    })

  test(op + ' · only a different accepted request in the original scope retires A', async t => {
    const { first, second, a, site, delta } = await prepared(t, op, answer(op))
    const old = await a(op, first)
    assert.ok(old.ok && old.status === 'preview')
    const decision = { ...first, phase: 'confirm', previewId: old.previewId }
    assert.deepEqual(await a(op, { ...second, requestKey: 'A' }), failure('conflict'))
    assert.deepEqual(await a(op, { ...second, previewId: old.previewId }), failure('clarify'))
    assert.deepEqual(await a(op, { ...second, phase: 'cancel' }), { version: 1, ok: true, status: 'cancelled' })
    assert.deepEqual(await a(op, first), old)
    const token = randomBytes(32).toString('hex')
    success(await a('session.open', { sessionDigest: digest(token) }))
    success(await call(op, { ...second, requestKey:'other-session' }, token, site.url))
    success(await a(op, { ...first, requestKey: 'same' }))
    site.db.exec("CREATE TEMP TRIGGER fault AFTER INSERT ON agent_calls WHEN NEW.request_key='rollback' BEGIN SELECT RAISE(ABORT,'cut'); END")
    assert.deepEqual(await a(op, { ...second, requestKey: 'rollback' }), failure('unavailable'))
    assert.equal(site.db.prepare("SELECT count(*) n FROM agent_calls WHERE request_key='rollback'").get()!.n, 0)
    assert.deepEqual(await a(op, first), old)
    assert.deepEqual(delta(), none)
    const saved = await a(op, decision)
    assert.ok(saved.ok && saved.status === 'completed')
    assert.deepEqual(await a(op, { ...second, requestKey:'later' }), failure('stale'))
    assert.deepEqual(await a(op, decision), op === 'task.revise' ? { ...saved, replayed: true } : saved)
    assert.deepEqual(delta(), [1,1,2,1,1,Number(op !== 'task.revise'),Number(op === 'task.revise'),0])
    assert.equal(site.calls.length, 3)
  })

  test(op + ' · late A cannot preempt a newer reservation arriving while A is outside SQLite', async t => {
    const started = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>()
    let count = 0
    const { first, second, a, delta } = await prepared(t, op, async () => {
      if (++count === 1) { started.resolve(); await finish.promise }
      return answer(op)
    })
    const late = a(op, first)
    try {
      await Promise.race([started.promise, late.then(() => assert.fail('not started'))])
      const newer = await a(op, second)
      assert(newer.ok && newer.status === 'preview')
      success(await a(op, { ...second, phase: 'cancel', previewId: newer.previewId }))
    } finally { finish.resolve() }
    assert.deepEqual(await late, failure('stale'))
    assert.deepEqual(await a(op, first), failure('stale'))
    assert.equal(count, 2)
    assert.deepEqual(delta(), none)
  })

  test('pnpm start · ' + op + ' two processes, B running, A stale across CLI, MCP and restart', { timeout: 30000 }, async t => {
    const site = await production(t)
    const a = await enable(t, site)
    const { first, second } = await requests(a, op)
    const peer = await site.peer()
    const cli = await connect(t, peer, 'a', 'cli')
    const mcp = await connect(t, site, 'a', 'mcp')
    site.respond(answer(op))
    const old = await a(op, first)
    assert.ok(old.ok && old.status === 'preview')
    const decision = { ...first, phase: 'confirm', previewId: old.previewId }
    site.respond(answer(op), 1600)
    const late = cli(op, second)
    await site.waitCount(2)
    const check = () => site.db.prepare('SELECT request_key,state FROM agent_calls ORDER BY request_key').all()
    console.log(op, 'B started', check())
    assert.equal(check()[1]!.state, 'processing')
    const result = await mcp(op, decision)
    const cancellation = await a(op, { ...second, phase: 'cancel' })
    const response = await late
    console.log(op, 'after delayed B', check(), result.ok ? result.status : result.error)
    assert.deepEqual(result, failure('stale'))
    assert.ok(cancellation.ok && cancellation.status === 'cancelled')
    assert.deepEqual(response, failure('clarify'))
    await site.restart()
    for (const channel of ['http','cli','mcp'] as const) {
      const cold = await connect(t, site, 'a', channel)
      assert.deepEqual(await cold(op, decision), failure('stale'))
      assert.deepEqual(await cold(op, first), failure('stale'))
    }
    assert.equal(site.calls().length, 2)
    assert.deepEqual(['versions','messages','receipts','reviews'].map(name =>
      site.db.prepare('SELECT count(*) n FROM ' + name).get()!.n), [1,1,1,0])
  })
}

for (const deliver of ['task.shorten','task.continue'] as const) {
  test('Shortening and continuation remain independent until ' + deliver + ' changes the head', async t => {
    const { a, site, first, taskId, versionId, delta } = await prepared(t, 'task.continue', { body: '一段新稿' })
    const other = { taskId, versionId, instruction: '另一要求', requestKey: 'C', phase: 'preview' }
    const one = await a('task.continue', first)
    const two = await a('task.shorten', other)
    assert(one.ok && one.status === 'preview' && two.ok && two.status === 'preview')
    assert.deepEqual(await a('task.continue', first), one)
    assert.deepEqual(await a('task.shorten', other), two)
    assert.deepEqual(await a('task.continue', { ...first, phase: 'confirm', previewId: two.previewId }), failure('clarify'))
    assert.deepEqual(await a('task.shorten', { ...other, phase: 'confirm', previewId: one.previewId }), failure('clarify'))
    const decisions = {
      'task.continue': { ...first, phase: 'confirm', previewId: one.previewId },
      'task.shorten': { ...other, phase: 'confirm', previewId: two.previewId },
    }
    const blocked = deliver === 'task.continue' ? 'task.shorten' : 'task.continue'
    assert.deepEqual(delta(),none)
    const completed = await a(deliver, decisions[deliver])
    assert(completed.ok && completed.status === 'completed')
    assert.deepEqual(await a(blocked, decisions[blocked]),failure('stale'))
    assert.deepEqual(await a(deliver, decisions[deliver]), completed)
    assert.equal(site.calls.length,2)
    assert.deepEqual(delta(),[1,1,2,1,1,1,0,0])
  })
}

test('Same title and head, different continuation sources do not displace each other', async t => {
  const { a, first, taskId, versionId, site } = await prepared(t,'task.continue',{body:'全新写法'})
  const next = await a('task.append',{taskId,baseVersionId:versionId,expectedLatestVersionId:versionId,
    text:'补充',instruction:'添加',requestKey:'addition'})
  success(next)
  const read = await a('task.read',{taskId})
  success(read)
  const older = { ...first, expectedLatestVersionId:next.versionId }
  const newer = { ...older, requestKey:'B', instruction:'不同写法', baseVersionId:next.versionId,
    fileId:read.files[1]!.fileId, sourceId:read.history[1]!.sourceId }
  const one = await a('task.continue',older)
  assert(one.ok && one.status === 'preview')
  success(await a('task.continue',newer))
  assert.deepEqual(await a('task.continue',older),one)
  const result = await a('task.continue',{...older,previewId:one.previewId,phase:'confirm'})
  assert(result.ok && result.status === 'completed')
  assert.equal(result.baseVersionId,versionId)
  assert.equal(site.calls.length,2)
})

function fresh() {
  const token = randomBytes(32).toString('hex')
  return { token, request: { sessionDigest: digest(token) } }
}

for (const kind of [...names,'literal'] as const) for (const cut of ['logout','expiry','previous release'] as const)
  test(kind + ' · a retired session digest cannot reacquire its preview after ' + cut, async t => {
    const op = kind === 'literal' ? 'task.revise' : kind
    const { site, first, a, taskId, delta } = await prepared(t,op,answer(op))
    const input = kind === 'literal' ? { ...first, mode:'replace', literal:true, instruction:'新句' } : first
    const old = fresh(), next = fresh()
    success(await a('session.open',old.request))
    const preview = await call(op,input,old.token,site.url)
    assert(preview.ok && preview.status === 'preview')
    const decision = { ...input, phase:'confirm', previewId:preview.previewId }
    if (cut === 'logout') {
      success(await call('session.logout',{},old.token,site.url))
      assert.deepEqual(await call('session.logout',{},old.token,site.url),failure('unauthenticated'))
    } else if (cut === 'expiry') {
      site.db.prepare('UPDATE sessions SET expires=? WHERE digest=?').run(Date.now() - 1,old.request.sessionDigest)
    } else {
      // Before lifetime registration, logout physically deleted the session.
      site.db.prepare('DELETE FROM sessions WHERE digest=?').run(old.request.sessionDigest)
    }
    success(await a('session.open',next.request))
    assert.deepEqual(await call(op,decision,next.token,site.url),failure('forbidden'))
    const attempt = await a('session.open',old.request)
    const check = await call(op,decision,old.token,site.url)
    console.log(kind,cut,'registration',attempt.ok,'old confirm',check.ok ? check.status : check.error,'delta',delta())
    assert.deepEqual(attempt,failure('forbidden'))
    assert.deepEqual(check,failure('unauthenticated'))
    for (const request of [input,{ ...decision, phase:'cancel' }])
      assert.deepEqual(await call(op,request,old.token,site.url),failure('unauthenticated'))
    if (op === 'task.revise') assert.deepEqual(await call('revision.status',{taskId,requestKey:'A'},old.token,site.url),failure('unauthenticated'))
    assert.deepEqual(delta(),none)
    const replacement = { ...input, requestKey:'fresh' }
    const candidate = await call(op,replacement,next.token,site.url)
    assert(candidate.ok && candidate.status === 'preview')
    const confirm = { ...replacement, phase:'confirm', previewId:candidate.previewId }
    const saved = await call(op,confirm,next.token,site.url)
    assert(saved.ok && saved.status === 'completed')
    success(await call('session.logout',{},next.token,site.url))
    assert.deepEqual(await a(op,confirm),op === 'task.revise' ? { ...saved,replayed:true } : saved)
    assert.equal(site.calls.length,kind === 'literal' ? 0 : 2)
    assert.deepEqual(delta(),[1,1,2,1,1,Number(op !== 'task.revise'),Number(op === 'task.revise'),0])
  })

for (const op of names) test(op + ' · logout and registration during generation retire late results', async t => {
  const begin=Promise.withResolvers<void>(), finish=Promise.withResolvers<void>()
  const {site,a,first,delta}=await prepared(t,op,async () => { begin.resolve(); await finish.promise; return answer(op) })
  const old=fresh()
  success(await a('session.open',old.request))
  const late=call(op,first,old.token,site.url)
  try {
    await Promise.race([begin.promise,late.then(()=>assert.fail('never started'))])
    success(await call('session.logout',{},old.token,site.url))
    assert.deepEqual(await a('session.open',old.request),failure('forbidden'))
  } finally { finish.resolve() }
  assert.deepEqual(await late,failure('unauthenticated'))
  assert.equal(site.calls.length,1)
  assert.equal(site.db.prepare("SELECT count(*) AS n FROM agent_calls WHERE state IN ('ready','completed')").get()!.n,0)
  assert.deepEqual(delta(),none)
})

for (const op of ['task.continue','task.shorten'] as const)
  test(op+' · old unscoped owner reservation cannot prove priority or be rebound',async t=>{
    const {site,a,first,second,delta}=await prepared(t,op,answer(op))
    const old=await a(op,first)
    assert(old.ok && old.status==='preview')
    site.db.exec("UPDATE agent_calls SET session_digest=substr(session_digest,1,64) WHERE request_key='A'")
    const newer=await a(op,second)
    assert(newer.ok && newer.status==='preview')
    success(await a(op,{...second,phase:'cancel',previewId:newer.previewId}))
    assert.deepEqual(await a(op,{...first,phase:'confirm',previewId:old.previewId}),failure('stale'))
    assert.deepEqual(await a(op,first),failure('stale'))
    assert.equal(site.db.prepare("SELECT length(session_digest) n FROM agent_calls WHERE request_key='A'").get()!.n,64)
    success(await a(op,{...first,phase:'cancel',previewId:old.previewId}))
    assert.deepEqual(await a(op,first),failure('clarify'))
    assert.deepEqual(delta(),none)
    const next={ ...first,requestKey:'renewed' }
    const preview=await a(op,next)
    assert(preview.ok && preview.status==='preview')
    const saved=await a(op,{...next,phase:'confirm',previewId:preview.previewId})
    assert(saved.ok && saved.status==='completed')
    assert.deepEqual(delta(),[1,1,2,1,1,1,0,0])
  })

test('pnpm start · two processes cannot register the same credential twice or reuse retired digests',async t=>{
  const site=await production(t)
  const a=await connect(t,site,'a','cli')
  const b=await connect(t,await site.peer(),'a','mcp')
  const { token,request }=fresh()
  const results=await Promise.all([a('session.open',request),b('session.open',request)])
  assert.equal(results.filter(r=>r.ok).length,1)
  assert.deepEqual(results.find(r=>!r.ok),failure('forbidden'))
  success(await call('session.logout',{},token,site.url))
  await site.restart()
  const cold=await connect(t,site,'a','http')
  assert.deepEqual(await cold('session.open',request),failure('forbidden'))
  assert.deepEqual(await call('session.info',{},token,site.url),failure('unauthenticated'))
  success(await cold('session.open',fresh().request))
  assert.equal(site.calls().length,0)
})
