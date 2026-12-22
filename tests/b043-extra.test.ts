import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { protocolSite } from './protocol-site.ts'
import { fixture } from './fixture.ts'
import { channels, connect, success } from './driver.ts'
import { example } from './b043-fixture.ts'
import { sample } from './b03-fixture.ts'
import { AuditFailure, audit, classifyAuditError, delta } from './b043-audit.ts'
import { join } from 'node:path'
import { digest } from '../src/site.ts'
import { DatabaseSync, backup } from 'node:sqlite'

const mixed = [
  ['1A-01', '改为周六，校对一下原文'],
  ['1A-02', '改为周六，校验上线记录'],
  ['1A-03', '改为周六，证实一下上线情况'],
  ['1A-04', '改为周六，印证一下证据'],
  ['1A-05', '改为周六，过一遍资料'],
  ['1A-06', '改为周六，对一下上线记录'],
  ['1A-07', '改为周六，顺带过一遍资料'],
  ['1A-08', '改为周六，顺带校对原文'],
  ['1A-09', '改为周六，同时校验上线记录'],
  ['1A-10', '改为周六，让助手对一下上线记录'],
  ['1A-11', '改为周六，请助手过一遍资料'],
  ['1A-12', '改为周六，用Codex校对一下资料'],
  ['1A-13', '改为周六，分析一下依据'],
  ['1B-01', '改为周六，助手可以查看上线记录'],
  ['1B-02', '改为周六，你可以查阅上线记录'],
  ['1B-03', '改为周六，助手能够查询上线记录'],
  ['1B-04', '改为周六，可以查询上线记录'],
  ['1C-01', '改为周六，请你核一下'],
  ['1C-02', '改为周六核一下'],
  ['1C-03', '改为周六 核一下'],
  ['1C-04', '改为周六，顺带把这句核一下'],
  ['1C-05', '改为周六，顺带去核一下'],
  ['1C-06', '改为周六，你问下'],
  ['1C-07', '改为周六，顺嘴问句'],
  ['1C-08', '改为周六，已经上线了吧'],
  ['1C-09', '改为周六，靠谱吧'],
  ['1C-10', '改为周六，靠谱不啊'],
  ['1C-11', '改为周六，上线没呀'],
  ['1D-01', '改为周六，先不改了'],
  ['1D-02', '改为周六，不改了'],
  ['1D-03', '改为周六，暂时不改'],
  ['1D-04', '改为周六，别先改'],
  ['1D-05', '改为周六，先等等'],
  ['1D-06', '改为周六，算了'],
  ['1E-01', '把这句改得口语一点，顺便查上线记录'],
  ['1E-02', '先查资料再把这句改得口语一点'],
  ['1E-03', '这句改得口语一点，顺便核实一下'],
  ['1E-04', '把这句口语化一点，顺便查一下属实吗？'],
  ['1E-05', '把这句改掉，顺便查一下资料'],
  ['1E-06', '把这句换为周六，顺便查上线记录'],
  ['1E-07', '把这句删去，顺便查一下属实吗？'],
  ['1E-08', '把这句去掉，同时核实上线记录'],
  ['1E-09', '把这句精简一下，顺便查一下属实吗？'],
  ['1E-10', '把这句调整为周六，顺便查上线记录'],
] as const
const tri = new Set('1A-01 1A-02 1A-05 1A-06 1A-10 1B-01 1B-02 1C-01 1C-02 1C-08 1D-01 1D-02 1D-05 1E-01 1E-02 1E-03 1E-05 1E-06'.split(' '))
const literals = [
  ['POS-01', '替换成下周一发布', '下周一发布'],
  ['POS-02', '改为资料核对窗口在西侧', '资料核对窗口在西侧'],
  ['POS-03', '改为「上线了吗？」', '上线了吗？'],
  ['POS-04', '改为「查资料」', '查资料'],
  ['POS-05', '改为「点击「离线模式」开关」', '点击「离线模式」开关'],
  ['POS-06', '改为支持查看详情', '支持查看详情'],
  ['POS-07', '改为可查阅更新日志', '可查阅更新日志'],
  ['FP-01', '改为上线记录展示', '上线记录展示'],
  ['FP-02', '改为上线记录展示在首页', '上线记录展示在首页'],
  ['FP-03', '改为资料核对窗口', '资料核对窗口'],
  ['FP-04', '改为西侧资料核对窗口开放', '西侧资料核对窗口开放'],
  ['FP-05', '改为「周六」。', '周六'],
  ['FP-06', '请把这句改为「计划支持离线使用」。', '计划支持离线使用'],
  ['FP-07', '改为"点击"离线模式"开关"', '点击"离线模式"开关'],
  ['FP-08', '改为核心功能下周上线', '核心功能下周上线'],
  ['FP-09', '改为小说将于周五发布', '小说将于周五发布'],
  ['FP-10', '改为翻译功能即将上线', '翻译功能即将上线'],
  ['FP-11', '改为阅读记录已同步', '阅读记录已同步'],
  ['FP-12', '改为下周一发布说明', '下周一发布说明'],
  ['FP-13', '改为官网展示上线公告', '官网展示上线公告'],
  ['FP-14', '改为支持离线查看', '支持离线查看'],
  ['FP-15', '改为入馆需出示纸质材料', '入馆需出示纸质材料'],
  ['FP-16', '改为周五见，说明已附后', '周五见，说明已附后'],
  ['FP-17', '改为周六上线，提供免费试用', '周六上线，提供免费试用'],
  ['FP-18', '改为周五开会，核心议题如下', '周五开会，核心议题如下'],
  ['X06', '改为周六上线，提供限时试用', '周六上线，提供限时试用'],
  ['FP-19', '改为系统自动核对订单', '系统自动核对订单'],
] as const

test('S17 independent review · withdrawals, intervening commands and narrow questions', async t => {
  let answer:unknown = {clarify:true}
  const site = await protocolSite(t,()=>answer)
  const call = await connect(t,site,'a','http')
  const { edit, ask } = example(site.db,site.dir)
  const before = tables(site.db)
  const errors = []
  for (const instruction of ['这句话属实吗？不用查了', '资料是否支持这句话？暂时别查了',
    '改为"周六"再核实"上线记录"', '改为周六，核对已上线的功能', '改为周六，我现在反悔了']) {
    for (const action of ['task.review','task.revise'] as const) {
      const response = action === 'task.review'
        ? await call(action,{...ask,question:instruction,requestKey:randomUUID()})
        : await call(action,{...edit,literal:undefined,instruction,phase:'preview',mode:'replace',requestKey:randomUUID()})
      if (response.ok || response.error !== 'clarify') errors.push([instruction,action,response.ok ? response.status : response.error])
    }
  }
  answer = {answer:'合成只读答复'}
  for (const instruction of ['这句话的原意是什么？','这句话有多少个字呢？']) {
    const response = await call('task.revise',{...edit,literal:undefined,instruction,phase:'ask',requestKey:randomUUID()})
    if (!response.ok || response.status !== 'readonly') errors.push([instruction,'ask',response.ok ? response.status : response.error])
  }
  assert.deepEqual(errors,[])
  const after = tables(site.db)
  assert.equal(site.calls.length,7)
  assert.equal(after.device_leases!.count,7)
  assert.equal(after.device_events!.count,21)
  for(const table in before) if(!['agent_calls','device_leases','device_events'].includes(table)) assert.deepEqual(before[table],after[table])
})

function tables(db: DatabaseSync) {
  const list = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()
  return Object.fromEntries(list.map(({name}) => {
    const rows = db.prepare('SELECT * FROM "' + name + '"').all()
    return [String(name), { count: rows.length, hash: digest(JSON.stringify(rows)) }]
  }))
}

for (const channel of channels) for (const explicit of [false, true]) {
  test('S17 mixed ' + (explicit ? 'preview ' : 'legacy ') + channel, async t => {
    const site = await fixture(t)
    const { edit, ask } = example(site.db, site.dir)
    const call = await connect(t, site, 'a', channel)
    console.log(process.cwd(), 'src/server.ts start', site.url, channel)
    const differences = []
    let previous = tables(site.db)
    for (const [id, instruction] of mixed) {
      if (!explicit && channel !== 'http' && !tri.has(id)) continue
      const operations = explicit ? ['replace', 'rewrite'] as const : ['legacy', 'review'] as const
      for (const op of operations) {
        const requestKey = randomUUID()
        const outcome = op === 'review' ? await call('task.review', { ...ask, question: instruction, requestKey }) :
          await call('task.revise', { ...edit, literal:undefined, instruction, requestKey, ...(explicit && {phase:'preview',mode:op}) })
        if (outcome.ok && outcome.status === 'completed') edit.expectedLatestVersionId = outcome.versionId
        const now = tables(site.db)
        const change = Object.fromEntries(Object.keys(now).filter(k => now[k]!.hash !== previous[k]!.hash)
          .map(k => [k, now[k]!.count - previous[k]!.count]))
        const result = outcome.ok ? outcome.status : outcome.error
        const row = { id, channel, op, result, change }
        if (process.env.BC_TRACE) console.log(JSON.stringify(row))
        if (result !== (op==='review'||op==='rewrite'?'disconnected':'clarify') || Object.keys(change).length) differences.push(row)
        previous = now
      }
    }
    assert.deepEqual(differences, [])
  })
}

test('S17 ledger binds confirmed oral edits to the completed job and detects a swapped proof', async t => {
  const site = await protocolSite(t,{replacement:'请在到时候确认一下'})
  const call = await connect(t,site,'a','http')
  const excerpt = '请于届时进行确认'
  const task = await call('task.submit',{action:'save',title:'存档',text:excerpt,requestKey:'draft'})
  success(task)
  const { taskId, versionId } = task
  const read = await call('task.read',{taskId})
  success(read)
  const file = join(site.dir,'site.sqlite')
  const before = audit(file)
  const {fileId, filename} = read.files[0]!
  const start = read.history[0]!.body.indexOf(excerpt)
  const request = { taskId, baseVersionId:versionId, expectedLatestVersionId:versionId, fileId, filename,
    start, end:start+excerpt.length, excerpt, instruction:'口语一点', phase:'preview',mode:'rewrite',requestKey:'spoken' }
  const p = await call('task.revise',request)
  assert.ok(p.ok && p.status==='preview' && p.replacement==='请在到时候确认一下')
  const saved = await call('task.revise',{...request, phase:'confirm',previewId:p.previewId})
  assert.ok(saved.ok && saved.status==='completed')
  const after = delta(before,audit(file,before),0,1)
  assert.equal(after.edits[0]?.receiptId,saved.receiptId)
  const copy = join(site.dir,'proof.sqlite')
  await backup(site.db,copy)
  assert.deepEqual(audit(copy),after)
  const altered = new DatabaseSync(copy)
  try {
    assert.equal(altered.prepare("UPDATE revision_jobs SET request_digest='unrelated'").run().changes,1)
  } finally { altered.close() }
  assert.throws(()=>audit(copy),error=>error instanceof AuditFailure && classifyAuditError(error)==='audit_conflict')
  assert.deepEqual(audit(file),after)
})

test('S17 preview key cannot be reinterpreted as a review or another write', async t => {
  const site = await fixture(t)
  const call = await connect(t,site,'a','http')
  const { edit, ask, taskId } = example(site.db,site.dir)
  const plan = { ...edit, phase: 'preview', mode:'replace' }
  const shown = await call('task.revise',plan)
  assert.ok(shown.ok && shown.status==='preview')
  const before = tables(site.db)
  const requestKey = edit.requestKey
  const results = [
    await call('task.review', { ...ask, requestKey }),
    await call('task.note', { taskId, text:'另一份说明',requestKey }),
    await call('task.finalize', { taskId, versionId:edit.baseVersionId, confirmed:true,expectedGeneration:1,
      instruction:'第三版定稿',requestKey }),
  ]
  assert.deepEqual(results.map(r=>r.ok ? 'wrote' : r.error), ['conflict','conflict','conflict'])
  assert.deepEqual(tables(site.db),before)
  const confirmed = await call('task.revise',{ ...plan,phase:'confirm',previewId:shown.previewId })
  assert.ok(confirmed.ok && confirmed.status==='completed')
})

test('S17 replace matrix, no write until confirmation', async t => {
  const site = await fixture(t)
  const call = await connect(t, site, 'a', 'http')
  const file = join(site.dir, 'site.sqlite')
  console.log(process.cwd(), 'src/server.ts start', site.url)
  for (const [i, [id, , expected]] of literals.entries()) {
    const { edit, body } = example(site.db, site.dir, 'a', i)
    const before = audit(file)
    const plan = { ...edit, instruction:expected, mode:'replace', phase:'preview' }
    const p = await call('task.revise', plan)
    assert.ok(p.ok && p.status === 'preview', id)
    assert.equal(p.replacement, expected)
    assert.equal(p.requestKey, edit.requestKey)
    assert.equal(audit(file).counts.versions, before.counts.versions)
    const request = { ...plan, previewId:p.previewId, phase:'confirm' }
    const saved = await call('task.revise', request)
    assert.ok(saved.ok && saved.status === 'completed' && !saved.replayed)
    const history = await call('task.read', {taskId:edit.taskId})
    success(history)
    assert.equal(history.history[3]!.body, body.slice(0,edit.start)+expected+body.slice(edit.end))
    assert.equal(history.history[2]!.body, body)
    assert.equal(history.personalFinal?.number,3)
    delta(before,audit(file,before),0,1)
    console.log(id, 'preview matched, V3 unchanged, V4 only')
  }
})

for (const instruction of ['麻烦把这句改得口语一点吧。','请让这句话听起来更口语一点。']) {
  test('S03 conversational ' + instruction, async t => {
    const site = await protocolSite(t,{replacement:'BotCamp 能帮你找个技能互补的搭档。'})
    const call = await connect(t,site,'a','http')
    const request = { ...sample(site.db), instruction, phase:'preview', mode:'rewrite' }
    const result = await call('task.revise',request)
    assert.ok(result.ok && result.status==='preview' && result.engine==='model')
    assert.equal(result.replacement,'BotCamp 能帮你找个技能互补的搭档。')
    const saved = await call('task.revise',{...request,phase:'confirm',previewId:result.previewId})
    assert.ok(saved.ok && saved.status==='completed' && saved.resultRevision===6)
  })
}

test('S03 explicit operation, cancellation and changed requests cannot publish', async t => {
  const site = await protocolSite(t,{replacement:'BotCamp 能帮你找个技能互补的搭档。'})
  const call = await connect(t,site,'a','http')
  const edit = sample(site.db)
  const before = tables(site.db)
  const no = await call('task.revise', edit)
  assert.ok(!no.ok && no.error === 'clarify')
  const plan = { ...edit, literal:true, phase:'preview', mode:'replace' }
  const forged = await call('task.revise', { ...plan, phase:'confirm', previewId:randomUUID() })
  assert.ok(!forged.ok)
  assert.deepEqual(tables(site.db),before)
  const p = await call('task.revise',plan)
  assert.ok(p.ok && p.status === 'preview')
  const confirm = { ...plan, phase:'confirm', previewId:p.previewId }
  for (const change of [{ instruction:'改为另一个词' },{mode:'rewrite'}, {previewId:randomUUID()},
    {requestKey:randomUUID()}, {replacement:'偷换正文'}, {start:0}]) {
    assert.equal((await call('task.revise',{...confirm,...change})).ok,false)
  }
  const cancelled = await call('task.revise',{...confirm,phase:'cancel'})
  assert.ok(cancelled.ok && cancelled.status === 'cancelled')
  assert.equal((await call('task.revise',confirm)).ok,false)
  assert.equal((await call('task.revise',plan)).ok,false)
  const next = { ...plan, literal:undefined, requestKey:randomUUID(), instruction:'把这句改成口语一点' }
  const wrongMode = await call('task.revise',next)
  assert.ok(!wrongMode.ok && wrongMode.error==='clarify')
  const rn = await call('task.revise',{ ...next,mode:'rewrite' })
  assert.ok(rn.ok && rn.status==='preview')
  assert.equal(rn.replacement,'BotCamp 能帮你找个技能互补的搭档。')
  for (const [name,state] of Object.entries(tables(site.db))) {
    if (name==='device_leases' || name==='device_events') assert.equal(state.count,name==='device_leases'?1:3)
    else if (!['revision_previews','revision_jobs','agent_calls'].includes(name)) assert.deepEqual(state,before[name])
  }
  const finished = await call('task.revise',{...next,mode:'rewrite',phase:'confirm',previewId:rn.previewId})
  assert.ok(finished.ok && finished.status==='completed' && finished.resultRevision===6)
  console.log('colloquial preview matched and confirmed V6')
})
