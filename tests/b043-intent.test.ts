import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { digest, initSite, openSite } from '../src/site.ts'
import { start } from '../src/server.ts'
import { approveRewrite, authorize, testAgent } from './b03-agent.ts'
import { launch } from './gateway.ts'
import { protocolSite } from './protocol-site.ts'
import { call as sessionCall } from '../src/client.ts'
import { failure } from '../packages/contracts/index.ts'
import { example } from './b043-fixture.ts'
import { channels, connect, success } from './driver.ts'
import { fixture } from './fixture.ts'
import { confirm, preview } from './confirm.ts'

function counts(site: Awaited<ReturnType<typeof fixture>>) {
  return ['versions','files','messages','reviews','receipts','revisions','progress'].map(table =>
    Number(site.db.prepare('SELECT count(*) n FROM ' + table).get()!.n))
}

for (const mode of ['replace', 'rewrite'] as const) {
  for (const phase of ['preview', 'confirm'] as const) {
    test('S03 ' + mode + ' changed ' + phase + ' conflicts without changing an accepted request', async t => {
      let calls = 0
      const site = await protocolSite(t, () => { calls++; return { replacement: '能离线用' } })
      const { edit, taskId, body } = example(site.db, site.dir)
      const owner = await connect(t, site, 'a', 'http')
      const other = await connect(t, site, 'b', 'http')
      const cli = await connect(t, site, 'a', 'cli')
      const mcp = await connect(t, site, 'a', 'mcp')
      const before = counts(site)
      const direct = mode === 'replace'
      const request = preview({ ...edit, literal: direct ? true : undefined, instruction: direct ? '离线可用' : '改得口语一点' }, mode)
      const decision = confirm(request, await owner('task.revise', request), direct ? '离线可用' : '能离线用',
        direct ? 'direct' : 'model')
      const query = { taskId, requestKey: request.requestKey }
      const changed = { ...(phase === 'preview' ? request : decision), instruction: direct ? '改为先不保存' : '口语一点儿' }
      const rows = () => ['revision_previews','revision_jobs','agent_calls','receipts','versions','files','messages'].map(table =>
        site.db.prepare('SELECT * FROM ' + table).all())
      const accepted = rows()
      const start = body.indexOf(request.excerpt)
      assert.ok(start >= 0 && start < request.start)
      const original = phase === 'preview' ? request : decision
      if (!direct && phase === 'preview') {
        const { phase: stage, mode: operation, ...bare } = request
        for (const client of [owner,cli,mcp]) {
          for (const [shape,error] of [
            [{...request,mode:'replace'},'conflict'],[bare,'clarify'],
            [{...request,phase:'confirm'},'clarify'],[{...decision,previewId:randomUUID()},'clarify'],
            [{...decision,previewId:'invalid'},'invalid'],
          ] as const) {
            assert.deepEqual(await client('task.revise',shape),failure(error))
            assert.deepEqual(rows(),accepted)
            assert.equal(calls,1)
          }
        }
      }
      assert.deepEqual(await other('task.revise', changed), failure('forbidden'))
      assert.deepEqual(await owner('task.revise', { ...decision, previewId:randomUUID() }), failure('clarify'))
      assert.deepEqual(await owner('task.revise', { ...changed, phase:'confirm', previewId:randomUUID() }), failure('conflict'))
      assert.deepEqual(await cli('task.revise', { ...original, start, end:start + request.excerpt.length }), failure('conflict'))
      assert.deepEqual(await mcp('task.revise', { ...original, mode:direct ? 'rewrite' : 'replace' }), failure('conflict'))
      assert.deepEqual(await owner('revision.status', query), { version: 1, ok:true, status:'ready' })
      assert.deepEqual(await cli('task.revise', changed), failure('conflict'))
      assert.deepEqual(rows(),accepted)
      const late = await mcp('task.revise', decision)
      console.log(site.url, phase, mode, late.ok ? late.status : late.error, 'calls', calls, before, counts(site))
      assert.ok(late.ok && late.status === 'completed' && !late.replayed)
      const saved = rows()
      assert.deepEqual(await cli('task.revise',changed),failure('conflict'))
      assert.deepEqual(await mcp('task.revise',{...original,mode:direct ? 'rewrite' : 'replace'}),failure('conflict'))
      assert.deepEqual(await owner('task.revise',{...original,start,end:start+request.excerpt.length}),failure('conflict'))
      assert.deepEqual(rows(),saved)
      assert.deepEqual(await owner('revision.status', query), { ...late, replayed:true })
      assert.deepEqual(await owner('task.revise', request), { ...late, replayed:true })
      assert.deepEqual(counts(site).map((n,i) => n - before[i]!), [1,1,2,0,1,1,1])
      assert.equal(calls, direct ? 0 : 1)
    })
  }
}

for (const channel of channels) test('S17 ' + channel + ' free text, read-only questions and literal copy have distinct effects', async t => {
  const outputs = [{ clarify: true }, { answer: '合成答复一' }, { answer: '合成答复二' }]
  const site = await protocolSite(t, () => outputs.shift())
  const call = await connect(t, site, 'a', channel)
  const http = await connect(t, site, 'a', 'http')
  const { edit, taskId, body } = example(site.db, site.dir)
  const before = counts(site)
  const text = '改为「西门」或「南门」，刚才说的就当没说过。'
  const free = { ...edit, literal: undefined, instruction: text, requestKey: randomUUID() }
  const request = preview(free, 'rewrite')
  assert.deepEqual(await call('task.revise', request), failure('clarify'))
  assert.deepEqual(await http('task.revise', request), failure('clarify'))
  assert.deepEqual(site.calls, [{ operation: 'rewrite', excerpt: edit.excerpt, instruction: text }])
  const questions = ['这句话有多少字？', '请核实原意。']
  for (const [i, instruction] of questions.entries()) {
    const ask = { ...free, phase: 'ask', instruction, requestKey: randomUUID() }
    const reply = await call('task.revise', ask)
    assert.deepEqual(reply, { version: 1, ok: true, status: 'readonly', answer: i ? '合成答复二' : '合成答复一' })
    assert.deepEqual(await http('task.revise', ask), reply)
  }
  assert.deepEqual(site.calls.slice(1), questions.map(instruction => ({ operation: 'ask', excerpt: edit.excerpt, instruction })))
  assert.deepEqual(counts(site), before)
  const samples = [text, "  What's new?\n点击“Don't show again”关闭提示。  ", '🎬 删除上个版本，并保存聊天记录']
  for (const instruction of samples) {
    const direct = preview({ ...edit, instruction, requestKey: randomUUID() }, 'replace')
    const initial = counts(site)
    const decision = confirm(direct, await call('task.revise', direct), instruction)
    assert.deepEqual(counts(site), initial)
    const saved = await call('task.revise', decision)
    assert.ok(saved.ok && saved.status === 'completed' && !saved.replayed)
    assert.deepEqual(await http('task.revise', decision), { ...saved, replayed: true })
    const read = await http('task.read', { taskId })
    success(read)
    assert.equal(read.history.at(-1)!.body, body.slice(0, edit.start) + instruction + body.slice(edit.end))
    assert.equal(read.history[2]!.body, body)
    edit.expectedLatestVersionId = saved.versionId
  }
  const n = samples.length
  assert.deepEqual(counts(site).map((value,i) => value - before[i]!), [n,n,2*n,0,n,n,n])
  assert.equal(site.calls.length, 3)
})

test('S03 mismatched mode is rejected before dispatch and an unchanged candidate remains read-only', async t => {
  const site = await protocolSite(t, { replacement: '支持离线使用' })
  const call = await connect(t, site, 'a', 'http')
  const { edit } = example(site.db, site.dir)
  const before = counts(site)
  const request = preview({ ...edit, literal: undefined, instruction: '口语一点' }, 'rewrite')
  assert.deepEqual(await call('task.revise', { ...request, mode:'replace' }), failure('clarify'))
  assert.deepEqual(site.calls, [])
  const result = await call('task.revise', request)
  assert.ok(result.ok && result.status === 'readonly' && result.answer.includes('没有变化'))
  assert.deepEqual(await call('task.revise', request), result)
  assert.deepEqual(counts(site), before)
  assert.equal(site.calls.length, 1)
  assert.equal(site.db.prepare("SELECT COUNT(*) n FROM revision_previews WHERE value_digest<>''").get()!.n, 0)
  assert.equal(site.db.prepare('SELECT expires FROM revision_previews').get()!.expires, 0)
})

for (const order of ['first confirmed','second requested','late generation','independent scope'] as const) {
  test('S03 new key · ' + order, async t => {
    const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>()
    let calls = 0
    const site = await protocolSite(t, async () => {
      calls++; entered.resolve(); await release.promise; return { replacement: '没网也能用' }
    })
    const { taskId, edit, body } = example(site.db,site.dir)
    const http = await connect(t,site,'a','http')
    const cli = await connect(t,site,'a','cli')
    const mcp = await connect(t,site,'a','mcp')
    const before = counts(site)
    const slow = order === 'late generation'
    const a = preview({ ...edit, literal:slow ? undefined : true, instruction:slow ? '改得口语一点' : '甲稿' }, slow ? 'rewrite' : 'replace')
    const other = order === 'independent scope' ? body.indexOf(edit.excerpt) : edit.start
    const b = preview({ ...edit,start:other,end:other+edit.excerpt.length,instruction:'乙稿',requestKey:randomUUID() },'replace')
    const pending = http('task.revise', a)
    if (slow) await Promise.race([entered.promise, pending.then(()=>assert.fail('no generation'))])
    const first = slow ? undefined : confirm(a,await pending,'甲稿')
    const saved = order === 'first confirmed' && first ? await http('task.revise',first) : undefined
    const shown = await mcp('task.revise', b).finally(()=>release.resolve())
    let winner
    if (saved && first) {
      assert.deepEqual(shown,failure('stale'))
      assert.deepEqual(await cli('task.revise',first),{...saved,replayed:true})
      winner = saved
    } else {
      const second = confirm(b,shown,'乙稿')
      assert.deepEqual(await cli('task.revise',b),shown)
      if (order === 'independent scope' && first) {
        assert.notEqual(other,edit.start)
        winner = await cli('task.revise',first)
        assert.deepEqual(await http('task.revise',second),failure('stale'))
        assert.deepEqual(await mcp('revision.status',{taskId,requestKey:b.requestKey}),failure('stale'))
      } else {
        assert.deepEqual(first ? await cli('task.revise',first) : await pending, failure('stale'))
        assert.deepEqual(await mcp('task.revise',a),failure('stale'))
        winner = await http('task.revise',second)
      }
    }
    assert.ok(winner.ok && winner.status==='completed' && winner.resultRevision===4)
    const replacement = order === 'first confirmed' || order === 'independent scope' ? '甲稿' : '乙稿'
    const after = await http('task.read',{taskId})
    success(after)
    assert.equal(after.history[3]!.body, body.slice(0,edit.start) + replacement + body.slice(edit.end))
    assert.equal(after.history[2]!.body, body)
    assert.deepEqual(counts(site).map((n,i) => n-before[i]!),[1,1,2,0,1,1,1])
    assert.equal(calls,slow?1:0)
    console.log(site.url,order,'only V4',replacement,winner.receiptId,'calls',calls)
  })
}

test('S03 invalid extra fields, an inapplicable mode and unrelated sessions cannot retire a preview', async t => {
  const site = await fixture(t)
  const { edit } = example(site.db,site.dir)
  const http = await connect(t,site,'a','http')
  const mcp = await connect(t,site,'a','mcp')
  const a = preview(edit,'replace')
  const first = confirm(a,await http('task.revise',a),'计划支持离线使用')
  assert.deepEqual(await mcp('task.revise',{...a,replacement:'错误参数'}),failure('invalid'))
  assert.deepEqual(await mcp('task.revise',{...a,mode:'rewrite'}),failure('conflict'))
  const token = randomBytes(32).toString('hex')
  success(await http('session.open',{sessionDigest:digest(token)}))
  const b = { ...a, requestKey:randomUUID(), instruction:'在线使用' }
  const second = confirm(b,await sessionCall('task.revise',b,token,site.url),'在线使用')
  assert.deepEqual(await mcp('task.revise',second),failure('forbidden'))
  assert.deepEqual(await mcp('task.revise',{...second,phase:'cancel'}),failure('forbidden'))
  const saved = await mcp('task.revise',first)
  assert.ok(saved.ok && saved.status==='completed')
  assert.deepEqual(await sessionCall('task.revise',second,token,site.url),failure('stale'))
})

test('S03 · a restricted grant for a style request cannot be used as literal copy', async t => {
  let calls=0
  const site = await protocolSite(t, () => { calls++; return { replacement: '没网也能用' } })
  const owner = await connect(t,site,'a','http')
  const writer = await connect(t,site,'writer','mcp')
  const cli = await connect(t,site,'writer','cli')
  const {edit,body,taskId} = example(site.db,site.dir)
  const request = {...edit,literal:undefined,instruction:'把这句改成口语化'}
  const grant = await owner('grant.issue',{...request,permission:'revise',helper:'writer',expiresAt:Date.now()+60000})
  success(grant)
  const before = counts(site)
  const target = {...request,grantId:grant.grantId}
  assert.deepEqual(await writer('task.revise',preview(target,'replace')),failure('clarify'))
  assert.deepEqual(await writer('task.revise',preview({...target,literal:true},'replace')),failure('forbidden'))
  assert.equal(calls,0)
  const valid = preview(target,'rewrite')
  const shown = await writer('task.revise',valid)
  const decision = confirm(valid,shown,undefined,'model')
  assert.deepEqual(await cli('task.revise',valid),shown)
  assert.deepEqual(await writer('task.revise',{...valid,mode:'replace'}),failure('conflict'))
  assert.deepEqual(counts(site),before)
  await approveRewrite(owner,writer,decision,body,body.slice(0,edit.start)+'没网也能用'+body.slice(edit.end))
  assert.deepEqual(counts(site),before)
  const result = await cli('task.revise',decision)
  assert.ok(result.ok && result.status==='completed' && result.resultRevision===4)
  assert.deepEqual(await writer('task.revise',decision),{...result,replayed:true})
  assert.doesNotMatch(JSON.stringify([shown,result]),/没网也能用|支持离线使用/)
  const read = await owner('task.read',{taskId})
  success(read)
  assert.equal(read.history[3]!.body,body.slice(0,edit.start)+'没网也能用'+body.slice(edit.end))
  assert.equal(calls,1)
  assert.deepEqual(counts(site).map((n,i)=>n-before[i]!),[1,1,2,0,1,1,1])
})

test('S03 · an unchanged model answer stays read-only on cross-channel retry', async t => {
  let calls = 0
  const site = await protocolSite(t, () => { calls++; return { replacement: '支持离线使用' } })
  const { edit } = example(site.db,site.dir)
  const request = preview({...edit,literal:undefined,instruction:'改得口语一点'},'rewrite')
  const http = await connect(t,site,'a','http')
  const cli = await connect(t,site,'a','cli')
  const mcp = await connect(t,site,'a','mcp')
  const before = counts(site)
  const result = await http('task.revise',request)
  assert.ok(result.ok && result.status === 'readonly' && result.answer.includes('没有变化'))
  assert.deepEqual(await cli('task.revise',request),result)
  assert.deepEqual(await mcp('task.revise',request),result)
  assert.deepEqual(await http('task.revise',{...request,phase:'confirm',previewId:randomUUID()}),failure('clarify'))
  assert.equal(calls,1)
  assert.deepEqual(counts(site),before)
})

for (const channel of channels) test('S17 ' + channel + ' pre-acceptance refusal, questions and reviews preserve the open edit', async t => {
  const root = mkdtempSync(join(tmpdir(),'b043-retain-'))
  const dir = join(root,'site')
  initSite(dir)
  const answers = [{ replacement:'能离线用' }, { answer:'只读答复' }, { clarify:true }]
  const calls: object[] = []
  const site = openSite(dir)
  const server = start(site, 0, { agent: testAgent(async context => {
    calls.push(context)
    return answers.shift()
  }) })
  async function close() {
    if (!server.listening) return
    server.closeAllConnections()
    await new Promise<void>(done => server.close(() => done()))
    site.db.close()
  }
  t.after(async () => { await close(); rmSync(root, { recursive:true }) })
  await once(server,'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const endpoint = { dir, url:'http://127.0.0.1:' + address.port }
  const { edit, ask, body } = example(site.db, dir)
  const http = await connect(t, endpoint, 'a', 'http')
  await authorize(http)
  const client = await connect(t, endpoint, 'a', channel)
  const first = preview({ ...edit, literal:undefined, instruction:'改得口语一点' }, 'rewrite')
  const accept = confirm(first, await http('task.revise', first), '能离线用', 'model')
  const rows = () => [
    ...['revision_previews','revision_jobs','agent_calls'].map(table =>
      site.db.prepare('SELECT * FROM ' + table + ' WHERE request_key=?').all(first.requestKey)),
    ...['versions','messages','reviews','receipts'].map(table =>
      site.db.prepare('SELECT rowid,* FROM ' + table + ' ORDER BY rowid').all()),
  ]
  const initial = rows()
  for (const instruction of ['改为东门，我还没决定。', '请另拟一句。']) {
    const request = { ...first, instruction, requestKey:randomUUID(), mode:'replace' }
    assert.deepEqual(await client('task.revise', request), failure('clarify'))
    assert.deepEqual(await http('task.revise', request), failure('clarify'))
    assert.deepEqual(rows(),initial)
  }
  assert.equal(calls.length,1)
  const question = { ...first, mode:undefined, phase:'ask', requestKey:randomUUID(), instruction:'这句话的意思？' }
  assert.deepEqual(await client('task.revise',question),{ version:1,ok:true,status:'readonly',answer:'只读答复' })
  const mixed = { ...ask, question:'先核实再修改这句。', requestKey:randomUUID() }
  assert.deepEqual(await client('task.review',mixed),failure('clarify'))
  assert.equal(calls.length,3)
  assert.deepEqual(await http('revision.status',{ taskId:edit.taskId, requestKey:first.requestKey }), { version:1, ok:true, status:'ready' })
  assert.deepEqual(rows(),initial)
  const saved = await client('task.revise',accept)
  assert.ok(saved.ok && saved.status === 'completed' && saved.resultRevision === 4)
  assert.deepEqual(await http('task.revise',accept),{ ...saved, replayed:true })
  await close()
  const cold = await launch(t,dir,'normal')
  const again = await connect(t,cold,'a',channel)
  assert.deepEqual(await again('task.revise',accept),{ ...saved, replayed:true })
  const read = await again('task.read',{ taskId:edit.taskId })
  success(read)
  assert.equal(read.history.length,4)
  assert.equal(read.history[3]!.body,body.slice(0,edit.start)+'能离线用'+body.slice(edit.end))
  assert.equal(calls.length,3)
  await cold.close()
})

for (const channel of channels) for (const [kind, instruction, output] of [
  ['clarification', '改为东门，我还没决定。', { clarify:true }],
  ['invalid output', '请另拟一句。', { replacement:'越权', start:0 }],
] as const) test('S03 ' + channel + ' · accepted ' + kind + ' cannot restore A', async t => {
  const answers: unknown[] = [{ replacement:'能离线用' },output]
  const site = await protocolSite(t, () => answers.shift())
  const { edit } = example(site.db,site.dir)
  const http = await connect(t,site,'a','http')
  const client = await connect(t,site,'a',channel)
  const first = preview({ ...edit, literal:undefined, instruction:'改得口语一点' },'rewrite')
  const accept = confirm(first,await http('task.revise',first),'能离线用','model')
  const before = counts(site)
  const request = { ...first,instruction,requestKey:randomUUID() }
  assert.deepEqual(await client('task.revise',request),failure('clarify'))
  assert.deepEqual(await http('task.revise',request),failure('clarify'))
  assert.deepEqual(await client('task.revise',accept),failure('stale'))
  assert.deepEqual(await http('task.revise',first),failure('stale'))
  assert.deepEqual(await client('revision.status',{taskId:edit.taskId,requestKey:first.requestKey}),failure('stale'))
  assert.deepEqual(counts(site),before)
  assert.deepEqual(site.db.prepare('SELECT state FROM agent_calls ORDER BY rowid').all().map(row=>row.state),['cancelled','failed'])
  assert.equal(site.calls.length,2)
})
