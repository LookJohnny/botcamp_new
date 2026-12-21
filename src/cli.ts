import { failure, input, type Operation, type ResponseFor } from '../packages/contracts/index.ts'
import { localCall } from './client.ts'

const name = process.argv[2] ?? ''
let outcome: ResponseFor<Operation> = failure('invalid')
if (Object.hasOwn(input, name)) {
  let raw = ''
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) raw += chunk
  try {
    outcome = await localCall(name as Operation, JSON.parse(raw || '{}'))
  } catch {
    outcome = failure('invalid')
  }
}
console.log(JSON.stringify(outcome))
process.exitCode = outcome.ok ? 0 : 1
