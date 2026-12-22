// B04.3 Lead verification. Run with the host's Node 24. Read only the specified Git tree and local synthetic case definitions.
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {createHash} from 'node:crypto'
import {deepStrictEqual, ok} from 'node:assert/strict'
const tree='7cca40e7a04d80a2472e488ae9d710d8327d8b0c'
const root='../..'
const blob = file => execFileSync('git',['--no-optional-locks','show',tree+':'+file],{cwd:root,encoding:'utf8'})
const code = file => readFileSync(new URL('./B043-Gemini-audit-repro/'+file, import.meta.url),'utf8')
const source = code('repro-candidate-7cca40e7.mjs')
const report = JSON.parse(code('output-summary.json'))
const range=(s,from,to)=>{const a=s.indexOf(from),b=s.indexOf(to,a);ok(a>=0&&b>a);return s.slice(a,b)}
const mod=async ts=>import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(ts)).toString('base64'))
// Use the actual fixed-tree conclude(), not a hand transcription. No product database or live inputs.
const contract=blob('packages/contracts/review.ts')
const judge=range(blob('src/review.ts'),'function conclude(', 'const saved =')
const independent=range(blob('tests/b043-audit.ts'),'const quotes =', 'export function expectedOutcome(')
const {reviewIntent,conclude}=await mod(contract+'\nexport '+judge)
const {judgment}=await mod(independent+'\nexport {judgment}')
// Identify the end of the bodies array itself. The following comments changed
// while the worker was finalising its report. Verify the original case hash.
const start=source.indexOf('  const focuses =')
const end=source.indexOf('\n  ]\n\n',source.indexOf('  const bodies =',start))
ok(start>=0 && end>start)
const cases=source.slice(start,end+6)
const caseDefinitionSHA256=createHash('sha256').update(cases).digest('hex')
deepStrictEqual(caseDefinitionSHA256,'8bee911b8acabd7ba2a55a14fe2d9722a5cc63250c3d06340067542d5e1af841')
const {focuses,leads,seps,bodies}=await mod(cases+'\nexport {focuses,leads,seps,bodies}')
const empty=()=>({total:0,rejectedByProduct:0,acceptedByProduct:0,outcomeDiff:0,answerOnlyDiff:0,bothSame:0})
const raw=empty(), unique=empty(), seen=new Set(), pairs=new Set()
const flags={supportFrame:0,releasePredicate:0,scopeOrSubject:0,wordingAnswer:0}
const supportFrames=new Set(['资料是否支持这句话？','资料，是否支持这句话？','资料是否支持？这句话','这句话，资料是否支持？','资料是否支持，这，句话？'])
function assess(focus,question,notes){
  const kind=reviewIntent(question,focus)
  if(!kind)return {group:'rejectedByProduct'}
  const p=conclude({focus},notes.map(text=>({text})),kind)
  const a=judgment(question,focus,notes)
  return {group:p.outcome!==a.outcome?'outcomeDiff':p.answer!==a.answer?'answerOnlyDiff':'bothSame',kind,product:p,audit:a}
}
for(const [f,notes] of focuses)for(const l of leads)for(const sep of (l?seps:['']))for(const body of bodies(f)){
  const q=l+sep+body
  const {group,product}=assess(f,q,notes)
  const key=JSON.stringify([q,f,notes])
  if(!seen.has(key) && group==='bothSame' && product.outcome==='unverified' && l!=='请核实，一下'){
    const advice=product.answer.startsWith('仅看措辞')
    const flag=f==='资料' && supportFrames.has(body)?'supportFrame':
      f==='上线' && body==='这句话上线了吗？'?'releasePredicate':
      l==='你觉得' && advice && /支持在线使用|在海外/u.test(body)?'scopeOrSubject':null
    if(flag){
      flags[flag]++
      if(advice)flags.wordingAnswer++
    }
  }
  for(const stats of seen.has(key)?[raw]:[raw,unique]){
    stats.total++; stats[group]++
    if(group!=='rejectedByProduct')stats.acceptedByProduct++
  }
  seen.add(key);pairs.add(JSON.stringify([q,f]))
}
const contrasts=[
  ['周一开门','请查一下「周一开门」属实吗？',['验证通过：周一开门']],
  ['周一开门','请查一下「周一开门」属实吗？',[]],
  ['周一开门','请核实下周一开门属实吗？',['验证通过：周一开门']],
  ['收集用户意见','「收集用户意见」在海外也属实吗？',['验证通过：收集用户意见']],
  ['。','这句通顺吗？',[]],
  ['查资料不收费','请查，查资料不收费属实吗？',['验证通过：查资料不收费']],
  ['周一开门','请核实一下\n周一开门属实吗？',['验证通过：周一开门']],
  ['支持离线使用','你觉得「支持在线使用」属实吗？',['验证通过：支持离线使用']],
  ['支持离线使用','这句话，资料是否支持「支持离线使用」？',['验证通过：支持离线使用']]
].map(([focus,question,notes])=>({focus,question,notes,...assess(focus,question,notes)}))
deepStrictEqual(raw,report.counts.raw)
deepStrictEqual(unique,report.counts.dedupFocusQuestionNotes)
deepStrictEqual(pairs.size,report.counts.dedupFocusQuestionPairs)
const flagged=flags.supportFrame+flags.releasePredicate+flags.scopeOrSubject
deepStrictEqual(flagged,report.dualWrongInGrid.totalPureSingleCauseFlagged)
console.log(JSON.stringify({tree,node:process.version,scope:'pure functions only',caseDefinitionSHA256,raw,unique,distinctPairs:pairs.size,flags,flagged,flagMeaning:'Subset of bothSame, not confirmed defects. wordingAnswer overlaps the three categories.',contrasts},null,2))
