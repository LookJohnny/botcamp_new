import { failure, result, type Operation, type ResponseFor } from '../packages/contracts/index.ts'

// The browser can explain the local HTTP/1.1 reason phrase. It is optional
// and never controls a retry, authorization, or the response contract.
const previewHints = new WeakMap<object, 'uncertain' | 'stale'>()
export const previewHint = (outcome: object) => previewHints.get(outcome)

export async function call<Name extends Operation>(
  name: Name, body: unknown, token: string, url = '',
): Promise<ResponseFor<Name>> {
  if (!token) return failure('unauthenticated')
  if (url !== '' && !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(url)) return failure('invalid')
  try {
    const response = await fetch(url + '/api/v1/' + name, {
      method: 'POST', redirect: 'error', cache: 'no-store', keepalive: name === 'session.logout',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    })
    const outcome = result[name].parse(await response.json())
    if (!outcome.ok && outcome.error === 'stale' && response.status === 409) {
      if (response.statusText === 'Uncertain Preview') previewHints.set(outcome,'uncertain')
      if (response.statusText === 'Stale Revision') previewHints.set(outcome,'stale')
    }
    return outcome.ok === response.ok ? outcome : failure('unavailable')
  } catch {
    return failure('unavailable')
  }
}

export function localCall(name: Operation, body: unknown) {
  return call(name, body, process.env.BC_TOKEN ?? '', process.env.BC_URL || 'http://127.0.0.1:4317')
}
