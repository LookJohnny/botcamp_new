import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { closeSync, constants, fstatSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'

// The local installation provisions this identity, never a request, model,
// CLI fingerprint or the first account to use an assistant.
function keyPath(db:DatabaseSync, id:string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw Error('Invalid device')
  return join(dirname(db.location()!), 'device-' + id + '.token')
}
const fingerprint = (key:Buffer) => createHash('sha256').update(key).digest('hex')

export function provision(db:DatabaseSync) {
  const id = randomUUID()
  const key = randomBytes(32)
  writeFileSync(keyPath(db,id),key,{flag:'wx',mode:0o600,flush:true})
  return { id, credential:fingerprint(key) }
}

export function localKey(db:DatabaseSync, id:string) {
  try {
    const fd = openSync(keyPath(db,id),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
    try {
      const file = fstatSync(fd)
      if (!file.isFile() || file.nlink!==1 || file.size!==32 || file.uid!==process.getuid!() || (file.mode&0o077)) return
      return fingerprint(readFileSync(fd))
    } finally { closeSync(fd) }
  } catch { return }
}
