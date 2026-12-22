import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import { fixture } from './fixture.ts'
import { connect } from './driver.ts'

// Fixed, test-selected structured outputs only. No prompt classification.
// Network-process tests exercise the actual pnpm start boundary separately.
export async function protocolSite(t: TestContext, output:unknown) {
  const calls:object[] = []
  const site = await fixture(t,{agent:{id:'a'.repeat(64),async run(context){
    calls.push(context)
    return typeof output === 'function' ? await output(context) : output
  }}})
  for (const actor of ['a','b'] as const) {
    const owner = await connect(t,site,actor,'http')
    const enabled = await owner('agent.configure',{enabled:true,agentId:'a'.repeat(64)})
    assert(enabled.ok && enabled.enabled)
  }
  return {...site,calls}
}

export function reviewSite(t:TestContext, outcome='supported', citations=outcome==='unverified'?[]:[0]) {
  return protocolSite(t,{outcome,citations,answer:'合成助手的复核答复。'})
}
