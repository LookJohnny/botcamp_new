import { createHash } from 'node:crypto'
import type { DatabaseSync, SQLOutputValue } from 'node:sqlite'

type Job = Record<string, SQLOutputValue>

// Old protocols have no preview or session. Preserve the original call and
// its facts at the only point where the producer schema is still known.
function binding(schema: number, j: Job) {
  return createHash('sha256').update(JSON.stringify([schema, j.call_id, j.actor, j.request_key, j.task,
    j.grant_id, j.request_digest, j.epoch, j.created, j.engine, j.expected, j.state, j.replacement])).digest('hex')
}

const registry = "SELECT 1 FROM sqlite_schema WHERE name='revision_recovery' AND type='table'"

export function recordLegacyJobs(db: DatabaseSync, schema: number) {
  if (schema !== 6 && schema !== 7) return
  if (db.prepare(registry).get()) throw Error('Unexpected recovery table before upgrade')
  const jobs = db.prepare(`SELECT j.* FROM revision_jobs j
    JOIN versions v ON v.id=j.expected AND v.task=j.task
    JOIN tasks t ON t.id=j.task
    LEFT JOIN assistants a ON a.task=j.task
    WHERE j.state IN ('processing','unknown','ready') AND j.engine IN ('builtin','model')
      AND (j.state='ready')=(j.replacement IS NOT NULL) AND j.epoch=coalesce(a.epoch,0)
      AND ((j.grant_id IS NULL AND j.actor=t.owner) OR EXISTS (
        SELECT 1 FROM grants g JOIN approvals p ON p.grant_id=g.id
        WHERE g.id=j.grant_id AND g.owner=t.owner AND g.task=j.task AND g.helper=j.actor
          AND g.helper=coalesce(a.helper,'writer') AND g.permission IN ('request','revise')
          AND g.request_key=j.request_key AND g.source_digest=j.request_digest
          AND g.revoked=0 AND g.expires>? AND p.epoch=j.epoch AND p.state='approved'))
      AND NOT EXISTS (SELECT 1 FROM receipts r WHERE r.actor=j.actor AND r.request_key=j.request_key)
      AND NOT EXISTS (SELECT 1 FROM revisions e WHERE e.call_id=j.call_id)`)
  const now = Date.now()
  if (!jobs.get(now)) return
  db.exec(`CREATE TABLE revision_recovery (
    call_id TEXT PRIMARY KEY REFERENCES revision_jobs,
    source_schema INTEGER NOT NULL CHECK(source_schema IN (6,7)), binding TEXT NOT NULL
  ) STRICT`)
  const insert = db.prepare('INSERT INTO revision_recovery VALUES (?,?,?)')
  for (const j of jobs.iterate(now)) insert.run(j.call_id!, schema, binding(schema,j))
}

// A missing preview on an existing v8 site is never evidence of origin.
// The registration disappears in the first successful preview transaction.
export function registered(db: DatabaseSync, job: Job) {
  if (!db.prepare(registry).get()) return false
  const origin = db.prepare(`SELECT source_schema,binding FROM revision_recovery
    WHERE call_id=? AND NOT EXISTS (SELECT 1 FROM revisions WHERE call_id=?)`).get(job.call_id!,job.call_id!)
  return !!origin && (origin.source_schema===6 || origin.source_schema===7) &&
    origin.binding === binding(origin.source_schema,job)
}
