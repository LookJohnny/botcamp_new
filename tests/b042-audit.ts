// Read-only, no application imports, text or credentials in the output.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { checkDraftCalls } from './b041-audit.ts'

const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const SHA256_HEX_RE = /^[0-9a-f]{64}$/
const MAX_TIMESTAMP_EXPIRES = 8_640_000_000_300_000
const appendOnly = ['draft_actions','files','messages','progress','receipts','versions']

const validDraftText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max && value.isWellFormed() && !value.includes('\0')

function candidateDigest18(p: {
  callId: string, owner: string, actor: string, grantId: string, epoch: number,
  requestKey: string, requestDigest: string, sessionDigest: string,
  agentId: string, generation: number, base: string, expected: string,
  previewId: string, expires: number, outputDigest: string, baseBody: string, proposedBody: string,
}) {
  return sha(JSON.stringify([
    p.callId, p.owner, p.actor, 'continue', p.grantId, p.epoch, p.requestKey, p.requestDigest,
    p.sessionDigest, p.agentId, p.generation, p.base, p.expected, p.previewId,
    p.expires, p.outputDigest, sha(p.baseBody), sha(p.proposedBody),
  ]))
}

// Verify all schema-9 continuation calls (undelivered previews, in-flight,
// failed, cancelled, re-issued, and completed) and their linked approvals
// before emitting redacted snapshot fingerprints.
function checkContinueCalls(db: DatabaseSync) {
  const consents = new Map<string, { agentId: string | null, generation: number }>()
  for (const row of db.prepare('SELECT owner, agent_id, generation FROM agent_consent').iterate()) {
    const owner = String(row.owner)
    const agentId = row.agent_id === null ? null : String(row.agent_id)
    const generation = Number(row.generation)
    assert.ok(agentId === null || agentId.trim().length > 0, 'invalid agent_consent agent_id')
    assert.ok(Number.isInteger(generation) && generation >= 1, 'invalid agent_consent generation')
    consents.set(owner, { agentId, generation })
  }
  const agentIdByOwnerGen = new Map<string, string>()
  for (const row of db.prepare('SELECT owner, generation, agent_id FROM agent_calls ORDER BY rowid').iterate()) {
    const key = String(row.owner) + '\0' + Number(row.generation)
    const agentId = String(row.agent_id)
    const prior = agentIdByOwnerGen.get(key)
    if (prior === undefined) agentIdByOwnerGen.set(key, agentId)
    else assert.equal(agentId, prior, 'conflicting agent_id within same owner consent generation')
  }
  const identitiesByActor = new Map<string, string>()
  const actorByIdentityDigest = new Map<string, string>()
  for (const row of db.prepare('SELECT actor, digest FROM identities').iterate()) {
    identitiesByActor.set(String(row.actor), String(row.digest))
    actorByIdentityDigest.set(String(row.digest), String(row.actor))
  }
  const actorBySessionDigest = new Map<string, string>()
  for (const row of db.prepare('SELECT digest, actor FROM sessions').iterate()) {
    actorBySessionDigest.set(String(row.digest), String(row.actor))
  }
  const taskEpochs = new Map<string, number>()
  const maxEpochByOwner = new Map<string, number>()
  const hasTasksByOwner = new Set<string>()
  for (const row of db.prepare('SELECT t.id, t.owner, coalesce(a.epoch, 0) epoch FROM tasks t LEFT JOIN assistants a ON a.task=t.id').iterate()) {
    const taskId = String(row.id)
    const owner = String(row.owner)
    const epoch = Number(row.epoch)
    taskEpochs.set(taskId, epoch)
    hasTasksByOwner.add(owner)
    const prev = maxEpochByOwner.get(owner) ?? 0
    if (epoch > prev) maxEpochByOwner.set(owner, epoch)
  }

  type OwnerScope = { taskId: string, baseId: string, expectedId: string, baseBody: string }
  const ownerScopeCache = new Map<string, Map<string, OwnerScope>>()
  const resolveOwnerScope = (owner: string, scopeHash: string): OwnerScope | undefined => {
    let map = ownerScopeCache.get(owner)
    if (!map) {
      map = new Map()
      const byTask = new Map<string, { id: string, number: number, body: string }[]>()
      for (const v of db.prepare('SELECT v.id, v.task, v.number, v.body FROM versions v JOIN tasks t ON t.id=v.task WHERE t.owner=? ORDER BY v.task, v.number').iterate(owner)) {
        const list = byTask.get(String(v.task))
        const item = { id: String(v.id), number: Number(v.number), body: String(v.body) }
        if (list) list.push(item)
        else byTask.set(String(v.task), [item])
      }
      for (const [taskId, list] of byTask) {
        for (let i = 0; i < list.length; i++) {
          const base = list[i]!
          for (let j = i; j < list.length; j++) {
            const expected = list[j]!
            map.set(sha(JSON.stringify([taskId, base.id, expected.id])), {
              taskId, baseId: base.id, expectedId: expected.id, baseBody: base.body,
            })
          }
        }
      }
      ownerScopeCache.set(owner, map)
    }
    return map.get(scopeHash)
  }

  const continueCalls = db.prepare("SELECT rowid, * FROM agent_calls WHERE operation='continue' ORDER BY rowid").all()
  const approvalsByCallId = new Map<string, Record<string, unknown>[]>()
  for (const ap of db.prepare("SELECT ap.* FROM agent_approvals ap JOIN agent_calls c ON c.call_id=ap.call_id WHERE c.operation='continue' ORDER BY ap.rowid").iterate()) {
    const cid = String(ap.call_id)
    const list = approvalsByCallId.get(cid)
    if (list) list.push(ap as Record<string, unknown>)
    else approvalsByCallId.set(cid, [ap as Record<string, unknown>])
  }

  const grantStmt = db.prepare(`SELECT g.owner, g.helper, g.task, g.permission, g.request_key, g.source_digest, g.revoked,
      p.state approvalState, p.epoch approvalEpoch, t.owner taskOwner, coalesce(a.epoch, 0) taskEpoch
    FROM grants g JOIN approvals p ON p.grant_id=g.id JOIN tasks t ON t.id=g.task LEFT JOIN assistants a ON a.task=t.id
    WHERE g.id=?`)
  const versionInfoStmt = db.prepare(`SELECT v.id, v.task, v.number, v.message, v.body, f.file_id
    FROM versions v JOIN files f ON f.version=v.id WHERE v.id=?`)
  const deliveredBodyStmt = db.prepare('SELECT v.body FROM receipts r JOIN versions v ON v.id=r.version WHERE r.id=?')
  const emptyAuthDigest = sha('{}')

  for (const row of continueCalls) {
    const callId = String(row.call_id)
    const owner = String(row.owner)
    const actor = String(row.actor)
    const requestKey = String(row.request_key)
    const grantId = row.grant_id === null ? null : String(row.grant_id)
    const requestDigest = String(row.request_digest)
    const authorityDigest = String(row.authority_digest)
    const sessionDigest = String(row.session_digest)
    const epoch = Number(row.epoch)
    const agentId = String(row.agent_id)
    const generation = Number(row.generation)
    const created = Number(row.created)
    const contextDigest = String(row.context_digest)
    const outputDigest = row.output_digest === null ? null : String(row.output_digest)
    const receipt = row.receipt === null ? null : String(row.receipt)
    const state = String(row.state)
    const previewId = row.preview_id === null ? null : String(row.preview_id)
    const expires = row.expires === null ? null : Number(row.expires)
    const proposal = row.proposal === null ? null : String(row.proposal)
    const callApprovals = approvalsByCallId.get(callId) ?? []

    assert.ok(callId.length > 0 && requestKey.length > 0 && agentId.trim().length > 0, 'invalid continue call identity')
    assert.ok(SHA256_HEX_RE.test(requestDigest), 'invalid continue call request_digest')
    assert.ok(SHA256_HEX_RE.test(authorityDigest), 'invalid continue call authority_digest')
    assert.ok(SHA256_HEX_RE.test(contextDigest), 'invalid continue call context_digest')
    assert.equal(row.citations, null, 'continue call must not carry citations')
    assert.ok(Number.isSafeInteger(created) && created >= 0, 'invalid continue call created')
    assert.ok(Number.isInteger(epoch) && epoch >= 0, 'invalid continue call epoch')
    assert.ok(Number.isInteger(generation) && generation >= 1, 'invalid continue call generation')
    assert.ok(['processing', 'unknown', 'failed', 'cancelled', 'ready', 'completed'].includes(state), 'invalid continue call state')

    const consent = consents.get(owner)
    assert.ok(consent, 'continue call missing owner agent_consent')
    assert.ok(generation <= consent.generation, 'continue call generation exceeds consent generation')
    if (state === 'processing' || state === 'unknown' || state === 'ready') {
      assert.equal(generation, consent.generation, 'active continue call generation disagrees with current consent')
      assert.ok(consent.agentId !== null && agentId === consent.agentId, 'active continue call agent_id disagrees with current consent')
    } else if (generation === consent.generation) {
      assert.ok(consent.agentId !== null && agentId === consent.agentId, 'continue call agent_id disagrees with current consent')
    }

    const expectedAuth = grantId === null ? emptyAuthDigest : sha(JSON.stringify({ grantId }))
    assert.equal(authorityDigest, expectedAuth, 'continue call authority_digest mismatch')

    const sessSegs = sessionDigest.split(':')
    let ownerScope: OwnerScope | undefined
    let grantTask: string | undefined
    if (grantId === null) {
      assert.equal(actor, owner, 'owner continue call actor mismatch')
      assert.ok(
        (sessSegs.length === 1 && SHA256_HEX_RE.test(sessSegs[0]!)) ||
        (sessSegs.length === 2 && SHA256_HEX_RE.test(sessSegs[0]!) && SHA256_HEX_RE.test(sessSegs[1]!)),
        'invalid owner continue session_digest',
      )
      const idActor = actorByIdentityDigest.get(sessSegs[0]!)
      if (idActor !== undefined) assert.equal(idActor, owner, 'owner continue session_digest belongs to another identity')
      const sessActor = actorBySessionDigest.get(sessSegs[0]!)
      if (sessActor !== undefined) assert.equal(sessActor, owner, 'owner continue session_digest belongs to another session')
      assert.equal(callApprovals.length, 0, 'owner continue call must not have agent_approvals')
      if (state !== 'completed') {
        if (sessSegs.length === 2) {
          ownerScope = resolveOwnerScope(owner, sessSegs[1]!)
          assert.ok(ownerScope, 'owner continue scope_digest does not match any owner version pair')
          assert.ok(epoch <= (taskEpochs.get(ownerScope.taskId) ?? 0), 'owner continue epoch exceeds task epoch')
        } else {
          assert.ok(hasTasksByOwner.has(owner), 'owner continue call has no owned tasks')
          assert.ok(epoch <= (maxEpochByOwner.get(owner) ?? 0), 'owner continue epoch exceeds owner task epochs')
        }
      }
    } else {
      assert.notEqual(actor, owner, 'delegated continue call actor cannot equal owner')
      assert.ok(sessSegs.length === 1 && SHA256_HEX_RE.test(sessSegs[0]!), 'delegated continue call must have 1-segment session_digest')
      assert.equal(identitiesByActor.get(actor), sessionDigest, 'delegated continue call session_digest must match helper identity')
      const g = grantStmt.get(grantId)
      assert.ok(g, 'delegated continue call missing grant, approval, or task')
      assert.equal(String(g.owner), owner, 'delegated continue grant owner mismatch')
      assert.equal(String(g.taskOwner), owner, 'delegated continue task owner mismatch')
      assert.equal(String(g.helper), actor, 'delegated continue grant helper mismatch')
      assert.equal(String(g.permission), 'continue', 'delegated continue grant permission mismatch')
      assert.equal(String(g.request_key), requestKey, 'delegated continue grant request_key mismatch')
      assert.equal(String(g.source_digest), 'v1:' + sha(JSON.stringify(['agent-network-v1', 'continue', requestDigest])), 'delegated continue grant source_digest mismatch')
      assert.ok(g.revoked === 0 || g.revoked === 1, 'invalid delegated continue grant revoked flag')
      assert.equal(String(g.approvalState), 'approved', 'delegated continue grant was not approved')
      assert.equal(Number(g.approvalEpoch), epoch, 'delegated continue call epoch disagrees with approval epoch')
      assert.ok(epoch <= Number(g.taskEpoch), 'delegated continue call epoch exceeds task epoch')
      grantTask = String(g.task)
    }

    if (expires !== null) {
      assert.ok(
        Number.isSafeInteger(expires) && (expires === -1 || (expires > created && expires <= MAX_TIMESTAMP_EXPIRES)),
        'invalid continue call expires',
      )
    }
    if (expires === -1) {
      assert.ok(
        state === 'cancelled' && grantId === null && proposal === null && receipt === null && sessSegs.length === 2,
        'expires=-1 superseded marker only allowed on cancelled 2-segment owner continue',
      )
      const displacer = continueCalls.some(other =>
        String(other.call_id) !== callId &&
        Number(other.rowid) > Number(row.rowid) &&
        Number(other.created) >= created &&
        String(other.owner) === owner &&
        String(other.actor) === actor &&
        other.grant_id === null &&
        Number(other.epoch) === epoch &&
        String(other.agent_id) === agentId &&
        Number(other.generation) === generation &&
        String(other.session_digest) === sessionDigest &&
        String(other.request_key) !== requestKey &&
        String(other.request_digest) !== requestDigest,
      )
      assert.ok(displacer, 'superseded owner continue call missing later same-scope call')
    }

    let knownProposedBody: string | undefined
    if (state === 'processing' || state === 'unknown' || state === 'failed') {
      assert.equal(receipt, null, 'unready continue call must not link receipt')
      assert.equal(outputDigest, null, 'unready continue call must not carry output_digest')
      assert.equal(proposal, null, 'unready continue call must not carry proposal')
      assert.equal(previewId, null, 'unready continue call must not carry preview_id')
      assert.equal(expires, null, 'unready continue call must not carry expires')
      assert.equal(callApprovals.length, 0, 'unready continue call must not have agent_approvals')
    } else if (state === 'ready') {
      assert.equal(receipt, null, 'ready continue call must not link receipt')
      assert.ok(outputDigest !== null && SHA256_HEX_RE.test(outputDigest), 'ready continue call missing valid output_digest')
      assert.ok(proposal !== null, 'ready continue call missing proposal')
      const parsed: unknown = JSON.parse(proposal)
      assert.ok(parsed && typeof parsed === 'object' && !Array.isArray(parsed), 'ready continue proposal must be an object')
      assert.deepEqual(Object.keys(parsed as Record<string, unknown>), ['body'], 'ready continue proposal must contain only body')
      const body = (parsed as { body: unknown }).body
      assert.ok(validDraftText(body, 8000), 'ready continue proposal body invalid')
      assert.equal(outputDigest, sha(JSON.stringify({ body })), 'ready continue proposal disagrees with output_digest')
      assert.equal(outputDigest, sha(proposal), 'ready continue raw proposal disagrees with output_digest')
      if (ownerScope) assert.notEqual(body, ownerScope.baseBody, 'ready owner continue proposal unchanged from base')
      knownProposedBody = body
      if (previewId === null) {
        assert.equal(expires, null, 'unissued ready continue call must have null expires')
        assert.equal(callApprovals.length, 0, 'unissued ready continue call must not have agent_approvals')
      } else {
        assert.ok(previewId.trim().length > 0, 'empty continue preview_id')
        assert.ok(expires !== null && expires > created && expires <= MAX_TIMESTAMP_EXPIRES, 'issued ready continue call missing valid expires')
        if (grantId !== null) assert.ok(callApprovals.length >= 1, 'issued ready delegated continue missing agent_approvals')
      }
    } else if (state === 'cancelled') {
      assert.equal(receipt, null, 'cancelled continue call must not link receipt')
      assert.equal(proposal, null, 'cancelled continue call must clear proposal')
      if (outputDigest !== null) assert.ok(SHA256_HEX_RE.test(outputDigest), 'invalid cancelled continue output_digest')
      if (previewId !== null) {
        assert.ok(previewId.trim().length > 0, 'empty cancelled continue preview_id')
        assert.ok(outputDigest !== null, 'issued cancelled continue call missing output_digest')
        assert.ok(expires !== null, 'issued cancelled continue call missing expires')
        if (grantId !== null) assert.ok(callApprovals.length >= 1, 'issued cancelled delegated continue missing agent_approvals')
      } else {
        assert.ok(expires === null || expires === -1, 'unissued cancelled continue call cannot carry positive expires')
        assert.equal(callApprovals.length, 0, 'unissued cancelled continue call must not have agent_approvals')
      }
    } else if (state === 'completed') {
      assert.ok(receipt !== null, 'completed continue call missing receipt')
      assert.equal(proposal, null, 'completed continue call must clear proposal')
      assert.ok(outputDigest !== null && SHA256_HEX_RE.test(outputDigest), 'completed continue call missing output_digest')
      assert.ok(previewId !== null && previewId.trim().length > 0, 'completed continue call missing preview_id')
      assert.ok(expires !== null && expires > created && expires <= MAX_TIMESTAMP_EXPIRES, 'completed continue call missing valid expires')
      const delivered = deliveredBodyStmt.get(receipt)
      assert.ok(delivered && typeof delivered.body === 'string', 'completed continue call missing delivered version body')
      knownProposedBody = delivered.body
      if (grantId !== null) assert.ok(callApprovals.length >= 1, 'completed delegated continue missing agent_approvals')
    }

    if (callApprovals.length > 0) {
      assert.ok(grantId !== null && grantTask !== undefined, 'non-delegated continue call cannot have agent_approvals')
      assert.ok(outputDigest !== null && previewId !== null && expires !== null && expires > 0, 'continue call with approvals missing output/preview/expires')
      let currentApprovalFound = false
      let deniedCount = 0
      const seenExpires = new Set<number>()
      let canonical: { base: string, expected: string, instruction: string } | undefined
      for (const ap of callApprovals) {
        const apPrev = String(ap.preview_id)
        const apBase = String(ap.base)
        const apExpected = String(ap.expected)
        const apInstruction = String(ap.instruction)
        const apExpires = Number(ap.expires)
        const apCandidate = String(ap.candidate_digest)
        const apDecision = String(ap.decision)
        const apDecided = ap.decided === null ? null : Number(ap.decided)

        assert.ok(apPrev.trim().length > 0 && apInstruction.length > 0, 'invalid continue approval identity or instruction')
        assert.equal(ap.start, null, 'continue approval must have null start')
        assert.equal(ap.end, null, 'continue approval must have null end')
        assert.ok(SHA256_HEX_RE.test(apCandidate), 'invalid continue approval candidate_digest')
        assert.ok(Number.isSafeInteger(apExpires) && apExpires > created && apExpires <= MAX_TIMESTAMP_EXPIRES, 'invalid continue approval expires')
        assert.ok(!seenExpires.has(apExpires), 'duplicate approval expires on same continue call')
        seenExpires.add(apExpires)
        assert.ok(apDecision === 'pending' || apDecision === 'approved' || apDecision === 'denied', 'invalid continue approval decision')
        if (apDecision === 'pending') {
          assert.equal(apDecided, null, 'pending continue approval must have null decided')
        } else {
          assert.ok(apDecided !== null && Number.isSafeInteger(apDecided) && apDecided >= created && apDecided <= apExpires,
            'decided continue approval timestamp out of range')
        }
        if (!canonical) canonical = { base: apBase, expected: apExpected, instruction: apInstruction }
        else {
          assert.equal(apBase, canonical.base, 're-issued continue approval changed base')
          assert.equal(apExpected, canonical.expected, 're-issued continue approval changed expected')
          assert.equal(apInstruction, canonical.instruction, 're-issued continue approval changed instruction')
        }

        const baseVer = versionInfoStmt.get(apBase)
        const expVer = versionInfoStmt.get(apExpected)
        assert.ok(baseVer && expVer, 'continue approval references missing version')
        assert.equal(String(baseVer.task), grantTask, 'continue approval base task mismatch')
        assert.equal(String(expVer.task), grantTask, 'continue approval expected task mismatch')
        assert.ok(Number(baseVer.number) <= Number(expVer.number), 'continue approval base version after expected version')
        const baseBody = String(baseVer.body)
        assert.equal(contextDigest, sha(JSON.stringify({ operation: 'continue', body: baseBody, instruction: apInstruction })),
          'continue call context_digest disagrees with approval base/instruction')
        assert.equal(requestDigest, sha(JSON.stringify(['continue', grantTask, apBase, String(baseVer.file_id), String(baseVer.message), apExpected, apInstruction])),
          'continue call request_digest disagrees with approval source')

        if (knownProposedBody !== undefined) {
          assert.notEqual(knownProposedBody, baseBody, 'continue candidate unchanged from base body')
          const expectedCand = candidateDigest18({
            callId, owner, actor, grantId, epoch, requestKey, requestDigest, sessionDigest,
            agentId, generation, base: apBase, expected: apExpected, previewId: apPrev,
            expires: apExpires, outputDigest, baseBody, proposedBody: knownProposedBody,
          })
          assert.equal(apCandidate, expectedCand, 'continue approval 18-tuple candidate_digest mismatch')
        }

        if (apPrev === previewId) {
          currentApprovalFound = true
          assert.equal(apExpires, expires, 'current continue approval expires disagrees with call expires')
          if (state === 'ready') assert.ok(apDecision === 'pending' || apDecision === 'approved', 'ready continue call cannot have denied approval')
          if (state === 'completed') assert.equal(apDecision, 'approved', 'completed continue call approval must be approved')
        } else {
          assert.ok(apExpires < expires, 'earlier re-signed continue approval expires must precede current preview')
          assert.ok(apDecision === 'pending' || apDecision === 'approved', 'earlier re-signed continue approval cannot be denied')
        }
        if (apDecision === 'denied') {
          deniedCount++
          assert.equal(state, 'cancelled', 'denied continue approval requires cancelled call')
          assert.equal(apPrev, previewId, 'denied continue approval must match current preview_id')
        }
      }
      assert.ok(currentApprovalFound, 'delegated continue call with approvals missing current preview_id row')
      assert.ok(deniedCount <= 1, 'multiple denied approvals on single continue call')
    }
  }
}

export function auditDatabase(db: DatabaseSync) {
  const started = !db.isTransaction
  try {
    if (started) db.exec('BEGIN')
    assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all()
    // The source release determines what can be reconciled. Missing call
    // evidence on a modern database must never select a legacy path.
    const schema = Number(db.prepare('PRAGMA user_version').get()!.user_version)
    assert.ok([6, 7, 8, 9, 10].includes(schema), 'unsupported continuation schema')
    const network = schema >= 9
    const names = tables.map(t => String(t.name))
    const required = ['approvals', 'assistants', 'draft_actions', 'files', 'grants', 'identities', 'messages',
      'progress', 'receipts', 'revision_jobs', 'revisions', 'sessions', 'site', 'tasks', 'versions']
    if (schema >= 7) required.push('reviews')
    if (schema >= 8) {
      required.push('revision_previews')
      if (names.includes('revision_recovery')) required.push('revision_recovery')
    }
    if (network) required.push('agent_approvals', 'agent_calls', 'agent_consent', 'agent_grants', 'agent_history')
    if (schema===10) required.push('device_events','device_leases','local_device')
    assert.deepEqual(names, required.sort())
    const counts: Record<string, number> = {}, hashes: Record<string, string> = {}
    const history:Record<string,string[]>={}
    for (const { name } of tables) {
      assert.match(String(name), /^\w+$/)
      const hash = createHash('sha256')
      const prefix:string[]=[]
      if (appendOnly.includes(String(name))) history[String(name)]=prefix
      let count = 0
      for (const row of db.prepare('SELECT rowid,* FROM ' + name + ' ORDER BY rowid').iterate()) {
        const bytes=JSON.stringify(row)
        hash.update(bytes)
        if (history[String(name)]) prefix.push(sha(bytes))
        count++
      }
      counts[String(name)] = count
      hashes[String(name)] = hash.digest('hex')
    }
    assert.equal(counts.files, counts.versions)
    const versions = db.prepare(`SELECT v.task,v.id,v.number,v.base,m.author,m.id AS sourceId,f.file_id AS fileId,
        f.note_id noteId,f.filename,f.note,cast(v.body AS blob) bytes,r.id receiptId
      FROM versions v JOIN tasks t ON t.id=v.task JOIN files f ON f.version=v.id
      JOIN messages m ON m.id=v.message AND m.task=v.task AND m.owner=t.owner
      LEFT JOIN receipts r ON r.version=v.id LEFT JOIN versions b ON b.id=v.base AND b.task=v.task
      WHERE (v.number=1 AND v.base IS NULL) OR (v.number>1 AND b.number<v.number)
      ORDER BY v.rowid`).all().map(({ bytes, note, filename, ...ids }) => {
        assert.ok(bytes instanceof Uint8Array)
        return { ...ids, bytes: bytes.length, sha256: sha(bytes), noteHash: sha(String(note)), nameHash: sha(String(filename)) }
      })
    assert.equal(versions.length, counts.versions)
    assert.equal(db.prepare(`SELECT count(*) n FROM tasks t WHERE
      (SELECT max(number) FROM versions WHERE task=t.id)<>(SELECT count(*) FROM versions WHERE task=t.id)
      OR (SELECT version FROM progress WHERE task=t.id ORDER BY seq DESC LIMIT 1)
        IS NOT (SELECT id FROM versions WHERE task=t.id ORDER BY number DESC LIMIT 1)`).get()!.n, 0)
    const finals = db.prepare(`SELECT task,version,generation,receipt FROM draft_actions
      WHERE generation IS NOT NULL ORDER BY rowid`).all().map(row => ({ ...row }))
    const writes = db.prepare(`SELECT r.id receiptId,r.actor,r.grant_id grantId,r.request_key,r.request_digest,
        r.task taskId,v.id versionId,v.base baseVersionId,b.message sourceId,f.file_id fileId,
        a.expected expectedLatestVersionId,a.reply replyId,m.id messageId,m.text,cast(v.body AS blob) bytes,v.number,
        b.number sourceRevision,
        ${network ? '(SELECT preview_id FROM agent_calls WHERE receipt=r.id)' : 'NULL'} preview,
        permission.source_digest,${network ? 'h.id' : 'r.id'} legacy
      FROM receipts r JOIN draft_actions a ON a.receipt=r.id AND a.task=r.task AND a.version=r.version
      JOIN versions v ON v.id=a.version AND v.message=r.message AND v.task=r.task
      JOIN tasks t ON t.id=r.task JOIN versions b ON b.id=v.base AND b.task=t.id
      JOIN versions prev ON prev.id=a.expected AND prev.task=t.id AND prev.number=v.number-1
      JOIN files f ON f.version=b.id JOIN files g ON g.version=v.id AND f.filename=g.filename AND f.note=g.note
      JOIN messages m ON m.id=r.message AND m.task=t.id AND m.owner=t.owner AND m.kind='continue' AND m.author=r.actor
      JOIN messages reply ON reply.id=a.reply AND reply.task=t.id AND reply.owner=t.owner AND reply.kind='reply'
      LEFT JOIN grants permission ON permission.id=r.grant_id LEFT JOIN approvals p ON p.grant_id=permission.id
      ${network ? "LEFT JOIN agent_history h ON h.kind='receipt' AND h.id=r.id" : ''}
      WHERE r.operation='continue' AND a.generation IS NULL AND
        ((r.grant_id IS NULL AND r.actor=t.owner) OR
        (permission.owner=t.owner AND permission.helper=r.actor AND permission.task=t.id AND permission.permission='continue'
          AND permission.request_key=r.request_key AND p.state='approved'
          AND permission.expires>m.created)) ORDER BY r.rowid`).all()
      .map(({ request_key, request_digest, text, bytes, source_digest, legacy, preview, grantId, ...row }) => {
        if (grantId) {
          const now = 'v1:' + sha(JSON.stringify(['agent-network-v1', 'continue', request_digest]))
          assert.equal(source_digest, legacy ? request_digest : now)
        }
        assert.equal(request_digest, sha(JSON.stringify(['continue', row.taskId, row.baseVersionId,
          row.fileId, row.sourceId, row.expectedLatestVersionId, text])))
        assert.ok(bytes instanceof Uint8Array)
        if (!legacy) assert.ok(typeof preview === 'string' && preview.length > 0)
        return { ...row, keyHash: sha(String(request_key)), inputHash: request_digest, bodyHash: sha(bytes),
          ...(!legacy && { previewIdHash: sha(String(preview)) }),
          ...(grantId !== null && { grantIdHash: sha(String(grantId)) }) } as Record<string, unknown>
      })
    assert.equal(writes.length, db.prepare("SELECT count(*) n FROM receipts WHERE operation='continue'").get()!.n)
    assert.equal(writes.length, db.prepare("SELECT count(*) n FROM messages WHERE kind='continue'").get()!.n)
    assert.equal(writes.length, db.prepare('SELECT count(*) n FROM draft_actions WHERE expected IS NOT NULL').get()!.n)
    if (network) {
      checkDraftCalls(db, 'continue')
      checkContinueCalls(db)
    }
    else assert.equal(db.prepare(`SELECT count(*) n FROM versions v JOIN messages m ON m.id=v.message
      WHERE m.kind='continue'`).get()!.n, writes.length)
    // A baseline can already include a call or a signed preview. Retain only
    // fingerprints, never a statement, session, grant or candidate body.
    const calls=network ? db.prepare('SELECT * FROM agent_calls ORDER BY rowid').all().map(row=>{
      const {state,receipt,proposal,preview_id,expires,output_digest,...binding}=row
      return {id:sha(String(row.call_id)),fixed:sha(JSON.stringify(binding)),full:sha(JSON.stringify(row)),operation:row.operation,
        delegated:row.grant_id!==null,
        key:sha(JSON.stringify([row.actor,sha(String(row.request_key))])),state,output:output_digest,
        preview:preview_id && sha(String(preview_id)),expires,receipt}
    }) : []
    const approvals=network ? db.prepare('SELECT * FROM agent_approvals ORDER BY rowid').all().map(row=>{
      const {decision,decided,...binding}=row
      return {call:sha(String(row.call_id)),fixed:sha(JSON.stringify(binding)),decision,decided,
        expires:Number(row.expires),preview:sha(String(row.preview_id))}
    }) : []
    return { schema, counts, hashes, history, calls, approvals, versions, finals, writes, integrity: 'ok' }
  } finally { if (started && db.isTransaction) db.exec('ROLLBACK') }
}

export function audit(file: string) {
  const db = new DatabaseSync(file, { readOnly: true, timeout: 5000 })
  try {
    return auditDatabase(db)
  } finally { db.close() }
}

type Snapshot=ReturnType<typeof audit>
type Expected={edits?:number,newCalls?:number,newApprovals?:number}
type Entry=Record<string,unknown>

function verifyJournal(writes:Snapshot['writes'],entries:Entry[]) {
  const receipts=new Map(entries.map(entry=>[entry.receiptId,entry]))
  assert.equal(receipts.size,entries.length)
  assert.equal(receipts.size,writes.length)
  for (const row of writes) {
    const entry=receipts.get(row.receiptId)
    assert.ok(entry)
    assert.ok(typeof entry.requestKey==='string' && sha(entry.requestKey)===row.keyHash,'wrong client request key')
    assert.ok(typeof entry.instruction==='string' && sha(JSON.stringify(['continue',row.taskId,row.baseVersionId,
      row.fileId,row.sourceId,row.expectedLatestVersionId,entry.instruction]))===row.inputHash,'wrong client request input')
    assert.ok(entry.author===row.actor,'wrong client author')
    assert.ok(entry.version===1 && entry.ok===true && entry.status==='completed','not a completed receipt')
    if (Object.hasOwn(row,'previewIdHash')) assert.ok(entry.previewIdHash===row.previewIdHash,'wrong or missing client preview')
    else assert.ok(!Object.hasOwn(entry,'previewIdHash'))
    if (Object.hasOwn(row,'previewIdHash') || Object.hasOwn(entry,'keyHash') || Object.hasOwn(entry,'inputHash'))
      assert.ok(entry.keyHash===row.keyHash && entry.inputHash===row.inputHash,'wrong client request digest')
    assert.ok(!Object.hasOwn(entry,'grantId'),'raw authorization is not journal evidence')
    assert.ok(Object.hasOwn(entry,'grantIdHash')===Object.hasOwn(row,'grantIdHash') &&
      entry.grantIdHash===row.grantIdHash,'wrong or missing client authorization digest')
    assert.equal(entry.sourceRevision,row.sourceRevision)
    assert.equal(entry.resultRevision,row.number)
    for (const field of ['taskId','versionId','baseVersionId','expectedLatestVersionId','messageId','replyId','actor','bodyHash'])
      assert.ok(entry[field]===row[field],'wrong client '+field)
  }
}

function validateSnapshotCalls(snap: Snapshot) {
  if (snap.schema < 9) return
  assert.equal(snap.calls.length, snap.counts.agent_calls, 'calls count disagrees with snapshot table count')
  assert.equal(snap.approvals.length, snap.counts.agent_approvals, 'approvals count disagrees with snapshot table count')
  const callsById = new Map<string, Snapshot['calls'][number]>()
  const callsByPreview = new Map<string, Snapshot['calls'][number]>()
  for (const call of snap.calls) {
    if (typeof call.id === 'string') callsById.set(call.id, call)
    if (typeof call.preview === 'string') callsByPreview.set(call.preview, call)
    if (call.operation !== 'continue') continue
    assert.ok(['processing', 'unknown', 'failed', 'cancelled', 'ready', 'completed'].includes(String(call.state)),
      'invalid continuation call state in snapshot')
    if (call.state === 'processing' || call.state === 'unknown' || call.state === 'failed') {
      assert.equal(call.output, null, 'unready snapshot call must have null output')
      assert.equal(call.preview, null, 'unready snapshot call must have null preview')
      assert.equal(call.expires, null, 'unready snapshot call must have null expires')
      assert.equal(call.receipt, null, 'unready snapshot call must have null receipt')
    } else if (call.state === 'ready') {
      assert.ok(typeof call.output === 'string' && SHA256_HEX_RE.test(call.output), 'ready snapshot call missing output')
      assert.equal(call.receipt, null, 'ready snapshot call must not bind receipt')
      if (call.preview === null) assert.equal(call.expires, null, 'unissued ready snapshot call must have null expires')
      else {
        assert.ok(typeof call.preview === 'string' && SHA256_HEX_RE.test(call.preview), 'invalid ready snapshot preview')
        assert.ok(typeof call.expires === 'number' && Number.isSafeInteger(call.expires) && call.expires > 0 && call.expires <= MAX_TIMESTAMP_EXPIRES,
          'invalid ready snapshot expires')
      }
    } else if (call.state === 'completed') {
      assert.ok(typeof call.output === 'string' && SHA256_HEX_RE.test(call.output), 'completed snapshot call missing output')
      assert.ok(typeof call.preview === 'string' && SHA256_HEX_RE.test(call.preview), 'completed snapshot call missing preview')
      assert.ok(typeof call.expires === 'number' && Number.isSafeInteger(call.expires) && call.expires > 0 && call.expires <= MAX_TIMESTAMP_EXPIRES,
        'completed snapshot call missing valid expires')
      assert.ok(typeof call.receipt === 'string' && call.receipt.length > 0, 'completed snapshot call missing receipt')
    } else if (call.state === 'cancelled') {
      assert.equal(call.receipt, null, 'cancelled snapshot call must not bind receipt')
      if (call.expires !== null) {
        assert.ok(typeof call.expires === 'number' && Number.isSafeInteger(call.expires) &&
          (call.expires === -1 || (call.expires > 0 && call.expires <= MAX_TIMESTAMP_EXPIRES)),
          'invalid cancelled snapshot expires')
      }
      if (call.preview !== null) {
        assert.ok(typeof call.preview === 'string' && SHA256_HEX_RE.test(call.preview), 'invalid cancelled snapshot preview')
        assert.ok(typeof call.output === 'string' && SHA256_HEX_RE.test(call.output), 'issued cancelled snapshot call missing output')
        assert.ok(call.expires !== null, 'issued cancelled snapshot call missing expires')
      } else {
        assert.ok(call.expires === null || call.expires === -1, 'unissued cancelled snapshot call cannot carry positive expires')
      }
    }
  }
  const seenPreviews = new Set<string>()
  const approvalsByCallId = new Map<string, Snapshot['approvals'][number][]>()
  for (const offer of snap.approvals) {
    assert.ok(typeof offer.preview === 'string' && SHA256_HEX_RE.test(offer.preview), 'invalid approval preview hash')
    assert.ok(!seenPreviews.has(offer.preview), 'duplicate approval preview hash in snapshot')
    seenPreviews.add(offer.preview)
    assert.ok(offer.decision === 'pending' || offer.decision === 'approved' || offer.decision === 'denied',
      'invalid approval decision in snapshot')
    if (offer.decision === 'pending') {
      assert.equal(offer.decided, null, 'pending snapshot approval must have null decided')
    } else {
      assert.ok(typeof offer.decided === 'number' && Number.isSafeInteger(offer.decided) && offer.decided >= 0,
        'decided snapshot approval missing valid timestamp')
    }
    if (typeof offer.expires === 'number') {
      assert.ok(Number.isSafeInteger(offer.expires) && offer.expires > 0 && offer.expires <= MAX_TIMESTAMP_EXPIRES,
        'invalid snapshot approval expires')
      if (offer.decided !== null) assert.ok(Number(offer.decided) <= offer.expires, 'snapshot approval decided after expiry')
    }
    const call = typeof offer.call === 'string' && callsById.size > 0
      ? callsById.get(offer.call)
      : callsByPreview.get(offer.preview)
    if (typeof offer.call === 'string' && callsById.size > 0) {
      assert.ok(call, 'snapshot approval references missing call')
    }
    if (!call || call.operation !== 'continue') continue
    if (typeof call.delegated === 'boolean') assert.equal(call.delegated, true, 'owner snapshot call cannot have approval')
    if (typeof offer.call === 'string') {
      const list = approvalsByCallId.get(offer.call)
      if (list) list.push(offer)
      else approvalsByCallId.set(offer.call, [offer])
    }
    if (offer.preview === call.preview) {
      if (typeof offer.expires === 'number') assert.equal(offer.expires, call.expires, 'snapshot approval expires disagrees with call')
      if (offer.decided !== null && typeof call.expires === 'number' && call.expires > 0) {
        assert.ok(Number(offer.decided) <= call.expires, 'snapshot approval decided after call expiry')
      }
      if (call.state === 'ready') assert.ok(offer.decision === 'pending' || offer.decision === 'approved', 'ready snapshot call paired with denied approval')
      if (call.state === 'completed') assert.equal(offer.decision, 'approved', 'completed snapshot call approval must be approved')
      if (offer.decision === 'denied') assert.equal(call.state, 'cancelled', 'denied snapshot approval requires cancelled call')
    } else {
      assert.ok(call.state === 'ready' || call.state === 'completed' || call.state === 'cancelled',
        'earlier re-signed snapshot approval linked to unissued call')
      assert.ok(offer.decision === 'pending' || offer.decision === 'approved',
        'earlier re-signed snapshot approval cannot be denied')
      if (typeof offer.expires === 'number' && typeof call.expires === 'number' && call.expires > 0) {
        assert.ok(offer.expires < call.expires, 'earlier re-signed snapshot approval expires must precede active call')
      }
    }
  }
  for (const call of snap.calls) {
    if (call.operation !== 'continue' || call.delegated !== true) continue
    if (call.preview !== null && (call.state === 'ready' || call.state === 'completed')) {
      assert.ok(seenPreviews.has(String(call.preview)), 'delegated snapshot call missing active approval')
    }
    if (call.preview === null && typeof call.id === 'string') {
      assert.equal((approvalsByCallId.get(call.id) ?? []).length, 0, 'unissued snapshot call must not have approvals')
    }
  }
}

// One continuation-only scope for both interfaces. Without a journal this can
// check internal consistency, not the number the client actually received.
export function reconcile(before:Snapshot,after:Snapshot,entries?:Entry[],expected:Expected={}) {
  assert.ok(before.hashes.site && before.hashes.site===after.hashes.site,'different continuation site')
  assert.equal(before.schema,after.schema)
  assert.deepEqual(Object.keys(after.counts).sort(),Object.keys(before.counts).sort())
  validateSnapshotCalls(before)
  validateSnapshotCalls(after)
  assert.deepEqual(after.writes.slice(0,before.writes.length),before.writes)
  assert.deepEqual(after.versions.slice(0,before.versions.length),before.versions)
  assert.deepEqual(after.finals,before.finals)
  const writes=after.writes.slice(before.writes.length)
  if (entries) verifyJournal(writes,entries)
  if (expected.edits!==undefined) assert.equal(writes.length,expected.edits)
  // Account for each verified receipt separately. A confirmation can consume a
  // pre-existing call, and a reissue can add an approval without a new call.
  const priorKeys=new Set(before.calls.map(r=>r.key))
  const priorOffers=new Set(before.approvals.map(r=>r.preview))
  const delivered=new Set(writes.map(row=>row.receiptId))
  const signed=new Set<string>()
  let calls=0, approvals=0
  if (before.schema>=9) for (const row of writes) {
    assert.ok(typeof row.previewIdHash==='string','new continuation cannot be historical')
    const writeKey = sha(JSON.stringify([row.actor,row.keyHash]))
    const deliveredCall = after.calls.find(c => c.receipt === row.receiptId)
    assert.ok(deliveredCall && deliveredCall.operation === 'continue' && deliveredCall.state === 'completed' &&
      deliveredCall.preview === row.previewIdHash && deliveredCall.key === writeKey,
      'delivered continuation receipt disagrees with call snapshot')
    if (!priorKeys.has(writeKey)) calls++
    if (Object.hasOwn(row,'grantIdHash')) {
      signed.add(row.previewIdHash)
      if (!priorOffers.has(row.previewIdHash)) approvals++
    }
  }
  const growth:Record<string,number>={agent_calls:expected.newCalls??calls,agent_approvals:expected.newApprovals??approvals}
  if (before.schema===10) {
    growth.device_leases=growth.agent_calls!
    growth.device_events=3*growth.agent_calls!
  }
  for (const table of appendOnly) {
    growth[table]=writes.length*(table==='messages'?2:1)
    assert.deepEqual(after.history[table]!.slice(0,before.counts[table]),before.history[table],table+' history')
  }
  for (const [table,n] of Object.entries(before.counts)) {
    assert.equal(after.counts[table],n+(growth[table]??0),table)
    if (!Object.hasOwn(growth,table)) assert.equal(after.hashes[table],before.hashes[table],table)
  }
  for (const [i,call] of after.calls.entries()) {
    const old=before.calls[i]
    if (old?.full===call.full) continue
    assert.equal(call.operation,'continue')
    if (old) {
      assert.equal(call.fixed,old.fixed)
      assert.equal(old.state,'ready')
      assert.equal(call.output,old.output)
      if (call.preview===old.preview) {
        assert.equal(call.expires,old.expires)
        assert.equal(call.state,'completed','ready continuation call mutated without preview change')
      } else if (old.preview!==null) {
        assert.ok(typeof old.expires==='number' && typeof call.expires==='number' && call.expires>old.expires,
          'reissued continuation preview deadline did not advance')
      } else {
        assert.equal(old.expires,null)
        assert.ok(typeof call.preview==='string' && typeof call.expires==='number' && call.expires>0,
          'issued continuation preview missing valid deadline')
      }
    }
    if (call.state==='completed') assert.ok(delivered.has(call.receipt))
    else {
      assert.ok(expected.newCalls!==undefined && call.state==='ready' && call.preview && !call.receipt,
        'undeclared continuation preview')
    }
  }
  for (const [i,offer] of after.approvals.entries()) {
    const old=before.approvals[i]
    if (old) {
      assert.equal(offer.fixed,old.fixed)
      if (old.decision===offer.decision) { assert.equal(offer.decided,old.decided); continue }
      assert.equal(old.decision,'pending')
      assert.equal(offer.decision,'approved','undeclared approval refusal')
    } else {
      assert.ok(offer.decision==='pending' || offer.decision==='approved','undeclared denied approval')
    }
    if (signed.has(offer.preview)) {
      assert.equal(offer.decision,'approved','delivered continuation approval must be approved')
    } else {
      assert.ok(expected.newApprovals!==undefined && after.calls.some(call=>call.operation==='continue' &&
        call.state==='ready' && call.preview===offer.preview &&
        (typeof call.id!=='string' || typeof offer.call!=='string' || call.id===offer.call)),'undeclared approval')
    }
  }
  if (!writes.length && expected.newCalls===undefined && expected.newApprovals===undefined) assert.deepEqual(after,before)
  return after
}

export function delta(before:Snapshot,after:Snapshot,edits:number,newCalls?:number,newApprovals?:number) {
  return reconcile(before,after,undefined,{edits,newCalls,newApprovals})
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const {positionals,values}=parseArgs({allowPositionals:true,options:{
    edits:{type:'string'},'new-calls':{type:'string'},'new-approvals':{type:'string'},
  }})
  const [file,before,journal]=positionals
  if (!file || positionals.length>3 || (!before && Object.keys(values).length))
    throw Error('Usage: node tests/b042-audit.ts <site.sqlite> [before.json [success.jsonl]] [--edits N --new-calls N --new-approvals N]')
  function count(raw?:string) {
    if (raw===undefined) return
    if (!/^(0|[1-9]\d*)$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw Error('invalid expected count')
    return Number(raw)
  }
  const current=audit(file)
  if (before!==undefined) {
    const prior=JSON.parse(readFileSync(before,'utf8'))
    const entries=journal===undefined?undefined:readFileSync(journal,'utf8').split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line))
    reconcile(prior,current,entries,{edits:count(values.edits),newCalls:count(values['new-calls']),newApprovals:count(values['new-approvals'])})
  }
  console.log(JSON.stringify(current))
}