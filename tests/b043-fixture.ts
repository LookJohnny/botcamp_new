import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { DatabaseSync } from 'node:sqlite'
import { execute } from '../src/service.ts'
import { digest, initSite, openSite } from '../src/site.ts'
import type { RequestFor } from '../packages/contracts/index.ts'

// The same local actions available to a user, including notes and personal V3.
export function example(db: DatabaseSync, dir: string, owner = 'a', index = 0) {
  const token = readFileSync(join(dir, owner + '.token'), 'utf8')
  const key = (type: string) => type + '-' + index
  const original = execute(db, token, 'task.submit', { action: 'save', title:'宣传片口播',
    text: '宣传片口播\n🎬 场次 ' + index + '。', requestKey: key('draft') })
  assert.ok(original.ok)
  const { taskId } = original
  const focus = '支持离线使用'
  let versionId = original.versionId
  for (const [i, text] of [focus + '。', '☕ 明天见。\n' + focus + '。'].entries()) {
    const next = execute(db, token, 'task.append', { taskId, baseVersionId: versionId, expectedLatestVersionId: versionId,
      text, instruction: '追加一句', requestKey: key('append' + i) })
    assert.ok(next.ok)
    versionId = next.versionId
  }
  const choice = execute(db, token, 'task.finalize', { taskId, versionId, confirmed:true, expectedGeneration: 0,
    instruction: '第三版定稿', requestKey: key('mark') })
  assert.ok(choice.ok && choice.status === 'completed')
  const materials = ['功能说明：', '验证通过：', '验证未通过：', '上线记录：', '未上线记录：', '验证通过：只在周末'].map((prefix, i) => {
    const note = execute(db, token, 'task.note', { taskId, text: prefix + focus, requestKey: key('note' + i) })
    assert.ok(note.ok)
    return note.messageId
  })
  const read = execute(db, token, 'task.read', { taskId })
  assert.ok(read.ok && read.personalFinal?.number === 3)
  const body = read.history[2]!.body
  const start = body.lastIndexOf(focus)
  const fileId = read.files[2]!.fileId
  const scope = { kind: 'selection', start, end: start + focus.length, excerpt: focus } as const
  const ask = { taskId, versionId, fileId, scope, materialIds: [materials[1]!], focus,
    question: '这句话属实吗？', requestKey: key('verify') } satisfies RequestFor<'task.review'>
  const whole = { ...ask, scope: { kind: 'whole', bodyDigest: digest(body) } as const,
    question: '这个功能上线了吗？', materialIds: [materials[0]!], requestKey: key('whole') }
  const edit = { taskId, baseVersionId: versionId, expectedLatestVersionId: versionId,
    fileId, filename: read.files[2]!.filename, start, end: scope.end, excerpt: focus,
    literal:true as const, instruction: '计划支持离线使用', requestKey: key('edit') }
  return { owner, taskId, body, ask, whole, edit, materials }
}

export function seed(dir: string, perOwner = 2) {
  initSite(dir)
  const { db } = openSite(dir)
  try {
    return ['a', 'b'].flatMap(owner => Array.from({ length: perOwner }, (_, i) => example(db, dir, owner, i)))
  } finally { db.close() }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1]!)).href) {
  const [, , dir, count = '2'] = process.argv
  if (!dir || !/^[1-9]\d{0,2}$/.test(count)) throw Error('Usage: node tests/b043-fixture.ts <new-dir> [per-owner]')
  console.log(JSON.stringify(seed(dir, Number(count))))
}
