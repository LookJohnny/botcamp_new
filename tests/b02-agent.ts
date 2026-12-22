import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import { connect, success, type Channel } from './driver.ts'
import { fixture } from './fixture.ts'

export const source = { action: 'organize', text: '周五前交第一版\n下周一复核', requestKey: 'same_key' }
export const literal = { ...source, action: 'save', title: '交付约定' }
export const organized = { title: '交稿与复核', body: '请在周五前交初稿，留到下周一复核。' }

// This isolated substitute only records the actual input and returns a fixed
// structured answer. Consent still goes through the owner-only public route.
export async function assistedSite(t: TestContext, channel: Channel = 'http', wait?: () => Promise<void>) {
  const received: object[] = []
  const agent = {
    id: 'b'.repeat(64),
    async run(input: object) {
      received.push(input)
      if (wait) await wait()
      return organized
    },
  }
  const site = await fixture(t, { agent })
  const owner = await connect(t, site, 'a', channel)
  const info = await owner('agent.info')
  success(info)
  assert.deepEqual([info.available, info.enabled, info.agentId], [true, false, agent.id])
  const configure = { enabled: true, agentId: info.agentId }
  const authorized = await owner('agent.configure', configure)
  success(authorized)
  assert.equal(authorized.enabled, true)
  return { ...site, received, configure }
}
