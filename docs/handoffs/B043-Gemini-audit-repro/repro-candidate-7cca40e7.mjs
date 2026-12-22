#!/usr/bin/env node
// Strictly read-only pure-function reproducibility harness for candidate tree
// 7cca40e7a04d80a2472e488ae9d710d8327d8b0c.
// Reads ONLY Git tree objects via `git --no-optional-locks show`; never reads
// working-tree files, never opens SQLite/sites/servers, never modifies repo.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const REPO = '../../..'
const CANDIDATE_TREE = '7cca40e7a04d80a2472e488ae9d710d8327d8b0c'

const args = process.argv.slice(2)
const jsonOutIdx = args.indexOf('--json-out')
const jsonOutPath = jsonOutIdx >= 0 ? args[jsonOutIdx + 1] : undefined

const savedArgv1 = process.argv[1]
process.argv[1] = '$TMPDIR/b043-readonly-repro'

const tmpDir = mkdtempSync(join(tmpdir(), 'b043-repro-7cca40e7-'))
try {
  const show = (file) =>
    execFileSync('git', ['--no-optional-locks', 'show', `${CANDIDATE_TREE}:${file}`], {
      cwd: REPO,
      encoding: 'utf8',
    })

  const cRevSrc = show('packages/contracts/review.ts')
  const cAudSrc = show('tests/b043-audit.ts')

  writeFileSync(join(tmpDir, 'c_review.ts'), cRevSrc)
  // Export internal `judgment` only in this temp copy so we can observe both
  // `outcome` and `answer` (tests/b043-audit.ts:158-159 asserts both).
  writeFileSync(
    join(tmpDir, 'c_audit.ts'),
    cAudSrc.replace('function judgment(', 'export function judgment('),
  )

  const cRev = await import(pathToFileURL(join(tmpDir, 'c_review.ts')).href)
  const cAud = await import(pathToFileURL(join(tmpDir, 'c_audit.ts')).href)

  // Pure-function mirror of candidate src/review.ts:checkQuote + conclude()
  function prodJudge(question, focus, notes) {
    const kind = cRev.reviewIntent(question, focus)
    if (!kind) return null
    if (kind === 'opinion') {
      const length = Array.from(focus).length
      const tip =
        length > 35 ? '句子较长，可以考虑分句。' : '朗读时可结合上下文检查主语和停顿。'
      return {
        outcome: 'unverified',
        answer: '仅看措辞，原句共 ' + length + ' 个字符。' + tip + '事实未核实，原稿未改。',
        kind,
      }
    }
    const claim = cRev.normalizeClaim(focus)
    if (!claim || kind === 'uncertain') {
      return {
        outcome: 'unverified',
        answer: '未核实。无法确定问题和引用是同一项说法，请只问这句是否属实或是否已上线。',
        kind,
      }
    }
    const release = kind === 'release' || /上线|发布/u.test(claim)
    const label = release ? '上线记录' : '验证通过'
    const negative = release ? '未上线记录' : '验证未通过'
    const matches = new Set()
    for (const text of notes) {
      const parts = /^(功能说明|上线记录|未上线记录|验证通过|验证未通过)[：:]\s*(.+)$/su.exec(
        text.trim(),
      )
      if (parts && cRev.normalizeClaim(parts[2]) === claim) matches.add(parts[1])
    }
    if (matches.has(label) && matches.has(negative)) {
      return {
        outcome: 'conflict',
        answer: '未核实。所选资料中同时有“' + label + '”和“' + negative + '”，记录相互矛盾。',
        kind,
      }
    }
    if (matches.has(negative)) {
      return {
        outcome: 'contradicted',
        answer: '所选资料记录为“' + negative + '”，与所问说法不符。仅依据这次选定的本地记录。',
        kind,
      }
    }
    if (matches.has(label)) {
      return {
        outcome: 'supported',
        answer: '所选本地资料有对应的“' + label + '”记录。仅核对记录，未独立实测或联网。',
        kind,
      }
    }
    const reason = !notes.length
      ? '没有指定本地资料。'
      : matches.has('功能说明')
        ? '找到了功能说明，'
        : '在所选资料中，'
    return {
      outcome: 'unverified',
      answer: '未核实。' + reason + '没有找到与原句对应的“' + label + '”记录。',
      kind,
    }
  }

  // === EXACT ORIGINAL GENERATOR (verbatim from previous turn) ===
  const focuses = [
    ['支持离线使用', ['验证通过：支持离线使用']],
    ['预约功能已经上线', ['上线记录：预约功能已经上线']],
    ['周一开门', ['验证通过：周一开门']],
    ['下周开放', ['验证通过：下周开放']],
    ['资料', ['验证通过：资料']],
    ['上线', ['上线记录：上线']],
    ['确认', ['验证通过：确认']],
    ['查资料不收费', ['验证通过：查资料不收费']],
    ['支持离线使用。', ['验证通过：支持离线使用']],
    ['点击「离线模式」开关', ['验证通过：点击「离线模式」开关']],
    ['点击"离线模式"开关', ['验证通过：点击"离线模式"开关']],
    ['支持离线使用', []],
  ]
  const leads = [
    '',
    '请问',
    '请问。',
    '主助手！',
    '请核实一下',
    '请核实，一下',
    '请查一下',
    '请查下',
    '请查',
    '请确认',
    '请核实下',
    '你觉得',
    '到底',
    '请帮我看看',
  ]
  const seps = ['', '，', '。', '！', '？', '：', '\n']
  const bodies = (f) => [
    '这句话属实吗？',
    '这句话上线了吗？',
    '这句，这句话属实吗？',
    '这，句话属实吗？',
    `这，句「${f}」属实吗？`,
    `「${f}」属实吗？`,
    `「 ${f} 」属实吗？`,
    `「${f} 。」属实吗？`,
    `「${f}。」属实吗？`,
    `“${f}”属实吗？`,
    `"${f}"属实吗？`,
    `'${f}'属实吗？`,
    `${f}属实吗？`,
    `${f}上线了吗？`,
    `「${f}」上线了吗？`,
    `这句「${f}」属实吗？`,
    `「${f}」这句话属实吗？`,
    `「${f}」这个功能上线了吗？`,
    '资料是否支持这句话？',
    '资料，是否支持这句话？',
    '资料是否支持？这句话',
    `资料是否支持「${f}」？`,
    `资料是否支持${f}？`,
    '这句话，资料是否支持？',
    `「${f}」，资料是否支持？`,
    `这句话，资料是否支持「${f}」？`,
    `资料是否支持，请查一下这句话？`,
    `资料是否支持，主助手，这句话？`,
    `资料是否支持，到底这句话？`,
    `资料是否支持，这，句话？`,
    `资料是否支持「${f}」这句话？`,
    '这个功能是不是上线了？',
    '这句话有依据吗？',
    '这句话有没有上线记录？',
    `「${f}」和「支持在线使用」属实吗？`,
    `「支持在线使用」属实吗？`,
    `这句话在海外也属实吗？`,
  ]

  const emptyCounts = () => ({
    total: 0,
    rejectedByProduct: 0,
    acceptedByProduct: 0,
    outcomeDiff: 0,
    answerOnlyDiff: 0,
    bothSame: 0,
  })

  const raw = emptyCounts()
  const dedupTriple = emptyCounts()
  const seenTriples = new Set()
  const seenFocusQuestion = new Set()
  const duplicateSources = new Map()

  const perConfig = focuses.map(([focus, notes], idx) => ({
    configId: `CFG-${String(idx + 1).padStart(2, '0')}`,
    focus,
    notes,
    raw: emptyCounts(),
    dedup: emptyCounts(),
  }))

  const divDirectionsRaw = {}
  const divDirectionsDedup = {}

  function detectFactors(focus, lead, sep, bodyTemplate) {
    const flags = []
    const claim = focus.trim().replace(/[。.]$/u, '')
    if (lead === '请核实，一下') flags.push('M5b:punct_inside_yixia')
    if (bodyTemplate.includes('这，句「')) flags.push('M5a:punct_inside_reference_before_quote')
    if (bodyTemplate.includes(' 。」') && !focus.endsWith('。')) {
      flags.push('M5c:space_before_period_in_quote')
    }
    if (
      bodyTemplate.startsWith('资料是否支持，请查一下') ||
      bodyTemplate.startsWith('资料是否支持，主助手') ||
      bodyTemplate.startsWith('资料是否支持，到底')
    ) {
      flags.push('M3:preface_after_support')
    }
    if (bodyTemplate.startsWith('这句话，资料是否支持「')) {
      flags.push('M4:referenced_then_support_quote')
    }
    if (
      /^(?:周|星期|月|年|季度|个|旬|半)/u.test(claim) &&
      (lead === '请核实一下' || lead === '请查一下' || lead === '请核实下' || lead === '请查下') &&
      (sep === '' || sep === '\n')
    ) {
      flags.push('M1:yixia_or_quote_or_newline_timeword_guard')
    }
    if (['资料', '上线', '确认'].includes(claim)) {
      flags.push('M2:short_claim_indexOf_vs_lastIndexOf')
    }
    if (
      claim === '查资料不收费' &&
      lead === '请查' &&
      (bodyTemplate === '<F>属实吗？' || bodyTemplate === '<F>上线了吗？')
    ) {
      flags.push('M2b:greedy_chacha_crosses_sep_into_claim')
    }
    return flags.length ? flags : ['UNCLASSIFIED']
  }

  const factorCountsDedup = {}
  const singleFactorMinimal = {}

  for (let cfgIdx = 0; cfgIdx < focuses.length; cfgIdx++) {
    const [focus, notes] = focuses[cfgIdx]
    const cfg = perConfig[cfgIdx]
    const bodyList = bodies(focus)
    const bodyTemplates = bodies('<F>')

    for (const l of leads) {
      for (const s of seps) {
        if (!l && s) continue
        for (let bIdx = 0; bIdx < bodyList.length; bIdx++) {
          const b = bodyList[bIdx]
          const bt = bodyTemplates[bIdx]
          const q = l + s + b
          const p = prodJudge(q, focus, notes)
          const a = cAud.judgment(q, focus, notes)

          seenFocusQuestion.add(`${focus}\u0000${q}`)

          const tripleKey = `${focus}\u0000${q}\u0000${JSON.stringify(notes)}`
          const isNewTriple = !seenTriples.has(tripleKey)
          if (isNewTriple) {
            seenTriples.add(tripleKey)
          } else {
            const dupKey = `${l}|${s}`
            duplicateSources.set(dupKey, (duplicateSources.get(dupKey) ?? 0) + 1)
          }

          const recordInto = (bucket) => {
            bucket.total++
            if (!p) {
              bucket.rejectedByProduct++
              return 'rejected'
            }
            bucket.acceptedByProduct++
            if (p.outcome !== a.outcome) {
              bucket.outcomeDiff++
              return 'outcomeDiff'
            }
            if (p.answer !== a.answer) {
              bucket.answerOnlyDiff++
              return 'answerOnlyDiff'
            }
            bucket.bothSame++
            return 'bothSame'
          }

          const rawKind = recordInto(raw)
          recordInto(cfg.raw)

          if (rawKind === 'outcomeDiff' || rawKind === 'answerOnlyDiff') {
            const dirKey =
              rawKind === 'outcomeDiff'
                ? `outcome:${p.outcome}->${a.outcome}`
                : `answerOnly:${p.kind}->${a.answer.slice(0, 12)}`
            divDirectionsRaw[dirKey] = (divDirectionsRaw[dirKey] ?? 0) + 1
          }

          if (isNewTriple) {
            const dKind = recordInto(dedupTriple)
            recordInto(cfg.dedup)

            if (dKind === 'outcomeDiff' || dKind === 'answerOnlyDiff') {
              const dirKey =
                dKind === 'outcomeDiff'
                  ? `outcome:${p.outcome}->${a.outcome}`
                  : `answerOnly:${p.kind}->${a.answer.slice(0, 12)}`
              divDirectionsDedup[dirKey] = (divDirectionsDedup[dirKey] ?? 0) + 1

              const factors = detectFactors(focus, l, s, bt)
              const fKey = factors.join(' + ')
              factorCountsDedup[fKey] = (factorCountsDedup[fKey] ?? 0) + 1
              if (factors.length === 1 && !singleFactorMinimal[factors[0]]) {
                singleFactorMinimal[factors[0]] = {
                  configId: cfg.configId,
                  focus,
                  notes,
                  lead: l,
                  sep: s,
                  bodyTemplate: bt,
                  question: q,
                  kind: dKind,
                  product: { outcome: p.outcome, kind: p.kind, answer: p.answer },
                  audit: { outcome: a.outcome, answer: a.answer },
                }
              }
            }
          }
        }
      }
    }
  }

  // Separate report of BOTH-SAME-BUT-WRONG cases (dedup triples where both sides
  // gave identical outcome AND answer, yet misaligned with F52-A2 human judgment).
  // Explicitly excludes composite `lead === '请核实，一下'` so each count is pure.
  let gridDualWrongTotal = 0
  const gridDualWrongByClass = {}
  const gridDualWrongExamples = {}
  const addDualWrong = (cls, sample) => {
    gridDualWrongTotal++
    gridDualWrongByClass[cls] = (gridDualWrongByClass[cls] ?? 0) + 1
    if (!gridDualWrongExamples[cls]) gridDualWrongExamples[cls] = sample
  }

  const seenForDual = new Set()
  for (let cfgIdx = 0; cfgIdx < focuses.length; cfgIdx++) {
    const [focus, notes] = focuses[cfgIdx]
    const bodyList = bodies(focus)
    const bodyTemplates = bodies('<F>')
    for (const l of leads) {
      for (const s of seps) {
        if (!l && s) continue
        for (let bIdx = 0; bIdx < bodyList.length; bIdx++) {
          const b = bodyList[bIdx]
          const bt = bodyTemplates[bIdx]
          const q = l + s + b
          const tripleKey = `${focus}\u0000${q}\u0000${JSON.stringify(notes)}`
          if (seenForDual.has(tripleKey)) continue
          seenForDual.add(tripleKey)

          const p = prodJudge(q, focus, notes)
          const a = cAud.judgment(q, focus, notes)
          if (!p || p.outcome !== a.outcome || p.answer !== a.answer) continue

          // Exclude broken lead '请核实，一下' for clean single-cause dual-wrong accounting
          if (
            focus === '资料' &&
            l !== '请核实，一下' &&
            p.outcome === 'unverified' &&
            (bt === '资料是否支持这句话？' ||
              bt === '资料，是否支持这句话？' ||
              bt === '资料是否支持？这句话' ||
              bt === '这句话，资料是否支持？' ||
              bt === '资料是否支持，这，句话？')
          ) {
            const sub = p.answer.startsWith('仅看措辞') ? 'opinion_fallthrough' : 'uncertain'
            addDualWrong(`DW1_focus_ziliao_dislocated_in_support_frame:${sub}`, {
              focus,
              notes,
              question: q,
              humanExpected: 'supported',
              bothOutcome: p.outcome,
              bothAnswer: p.answer,
            })
          } else if (
            focus === '上线' &&
            l !== '请核实，一下' &&
            p.outcome === 'unverified' &&
            bt === '这句话上线了吗？'
          ) {
            const sub = p.answer.startsWith('仅看措辞') ? 'opinion_fallthrough' : 'uncertain'
            addDualWrong(`DW2_focus_shangxian_dislocated_in_predicate:${sub}`, {
              focus,
              notes,
              question: q,
              humanExpected: 'supported',
              bothOutcome: p.outcome,
              bothAnswer: p.answer,
            })
          } else if (
            l === '你觉得' &&
            p.answer.startsWith('仅看措辞') &&
            (bt.includes('支持在线使用') || bt.includes('在海外'))
          ) {
            addDualWrong('DW3_nijuide_misclassifies_mismatch_or_scope_as_opinion', {
              focus,
              notes,
              question: q,
              humanExpected: 'unverified (scope/subject mismatch, NOT opinion wording advice)',
              bothOutcome: p.outcome,
              bothAnswer: p.answer,
            })
          }
        }
      }
    }
  }

  // Verify zero false positives (outcome !== 'unverified') on all 3 negative templates
  let negativeTemplateFalsePositives = 0
  const negativeTemplateFalsePositiveSamples = []
  const seenNeg = new Set()
  for (const [focus, notes] of focuses) {
    if (!notes.length) continue
    const bodyList = bodies(focus)
    const bodyTemplates = bodies('<F>')
    for (const l of leads) {
      for (const s of seps) {
        if (!l && s) continue
        for (let bIdx = 0; bIdx < bodyList.length; bIdx++) {
          const bt = bodyTemplates[bIdx]
          if (!bt.includes('支持在线使用') && !bt.includes('在海外')) continue
          const q = l + s + bodyList[bIdx]
          const key = `${focus}\u0000${q}`
          if (seenNeg.has(key)) continue
          seenNeg.add(key)
          const p = prodJudge(q, focus, notes)
          const a = cAud.judgment(q, focus, notes)
          if ((p && p.outcome !== 'unverified') || a.outcome !== 'unverified') {
            negativeTemplateFalsePositives++
            negativeTemplateFalsePositiveSamples.push({ focus, q, p, a })
          }
        }
      }
    }
  }

  // Targeted probes illustrating dual-wrong & accidental-pass dislocation
  // (clearly tagged GRID vs EXTRA_OUTSIDE_40848)
  const targetedChecks = [
    [
      'GRID',
      '资料',
      '资料是否支持这句话？',
      ['验证通过：资料'],
      'supported',
      '原句错位双边同错：产品 indexOf 与审计 lastIndexOf 均把"资料是否支持"中的"资料"替换成指代词，双边均错判为 unverified(uncertain)',
    ],
    [
      'GRID',
      '资料',
      '请问，资料是否支持这句话？',
      ['验证通过：资料'],
      'supported',
      '同上（带礼貌前置词），双边均错判为 unverified(uncertain)',
    ],
    [
      'GRID',
      '上线',
      '这句话上线了吗？',
      ['上线记录：上线'],
      'supported',
      '原句错位双边同错：产品推进至谓词命中 suffixLength、审计 lastIndexOf 命中谓词"上线"，双边均错判为 unverified(uncertain)',
    ],
    [
      'GRID',
      '支持离线使用',
      '你觉得「支持在线使用」属实吗？',
      ['验证通过：支持离线使用'],
      'unverified(范围/对象不符，非 opinion 措辞建议)',
      '语义误归双边同错：问句引号换成了"支持在线使用"，双侧仍因原始 question 含"你觉得"误归为 opinion 点评原句措辞',
    ],
    [
      'GRID',
      '支持离线使用',
      '你觉得这句话在海外也属实吗？',
      ['验证通过：支持离线使用'],
      'unverified(范围限定不符，非 opinion 措辞建议)',
      '语义误归双边同错：问句带地域限定"在海外"，双侧均误归为 opinion 措辞建议而非范围不符',
    ],
    [
      'GRID',
      '确认',
      '请确认这句话属实吗？',
      ['验证通过：确认'],
      'supported（但实现实际发生了隐性错位）',
      '隐性错位巧合通过：双侧均把动词"确认"错当原句替换成指代词，仅因连续指代剥离巧合得出 supported；一旦改为"请确认「确认」属实吗？"立即暴露产品 unverified vs 审计 supported 崩溃',
    ],
    [
      'EXTRA_OUTSIDE_40848',
      '属实',
      '请问，这句话属实吗？',
      ['验证通过：属实'],
      'supported',
      '网格外补充：原句为"属实"，双侧均把谓词"属实"错位替换，双边同错为 unverified(uncertain)',
    ],
    [
      'EXTRA_OUTSIDE_40848',
      '可靠',
      '请问，这句话可靠吗？',
      ['验证通过：可靠'],
      'supported',
      '网格外补充：原句为"可靠"，双侧均把谓词"可靠"错位替换，双边同错为 unverified(uncertain)',
    ],
    [
      'EXTRA_OUTSIDE_40848',
      '收集用户意见',
      '「收集用户意见」在海外也属实吗？',
      ['验证通过：收集用户意见'],
      'unverified(范围限定不符，非 opinion 措辞建议)',
      '网格外补充：原句自身含"意见"，双侧在原始 question 上匹配 opinion，把地域限定事实问句误归为措辞建议',
    ],
  ].map(([source, focus, question, notes, humanExpected, explanation]) => {
    const p = prodJudge(question, focus, notes)
    const a = cAud.judgment(question, focus, notes)
    return {
      source,
      focus,
      question,
      notes,
      humanExpected,
      product: p ? { outcome: p.outcome, kind: p.kind, answer: p.answer } : null,
      audit: { outcome: a.outcome, answer: a.answer },
      sidesAgreeExact: !!p && p.outcome === a.outcome && p.answer === a.answer,
      explanation,
    }
  })

  const summary = {
    meta: {
      candidateTree: CANDIDATE_TREE,
      repo: REPO,
      nodeVersion: process.version,
      generatorStatus: 'verbatim_original_generator_preserved',
      scopeDisclaimer:
        'Pure-function read-only execution against git show blobs only. Not a live site, HTTP/CLI/MCP 3-channel, or SQLite audit run.',
    },
    dimensions: {
      focusConfigs: focuses.length,
      distinctFocusValues: new Set(focuses.map(([f]) => f)).size,
      leads: leads.length,
      seps: seps.length,
      validLeadSepPairs: 1 + (leads.length - 1) * seps.length,
      uniqueLeadSepStrings: new Set(
        leads.flatMap((l) => seps.filter((s) => l || !s).map((s) => l + s)),
      ).size,
      bodyTemplates: bodies('<F>').length,
      rawCartesianFormula: `${focuses.length} * ${1 + (leads.length - 1) * seps.length} * ${bodies('<F>').length} = ${raw.total}`,
      dedupTripleFormula: `${focuses.length} * 91 * ${bodies('<F>').length} = ${dedupTriple.total}`,
      dedupFocusQuestionFormula: `${new Set(focuses.map(([f]) => f)).size} * 91 * ${bodies('<F>').length} = ${seenFocusQuestion.size}`,
    },
    counts: {
      raw,
      rawTotalDivergence: raw.outcomeDiff + raw.answerOnlyDiff,
      dedupFocusQuestionNotes: dedupTriple,
      dedupTotalDivergence: dedupTriple.outcomeDiff + dedupTriple.answerOnlyDiff,
      dedupFocusQuestionPairs: seenFocusQuestion.size,
      duplicateTriplesRemoved: raw.total - dedupTriple.total,
      duplicateSourceBreakdown: Object.fromEntries(duplicateSources),
    },
    invariantsCheck: {
      rawPartitionMatches:
        raw.rejectedByProduct + raw.outcomeDiff + raw.answerOnlyDiff + raw.bothSame === raw.total,
      rawAcceptedMatches:
        raw.outcomeDiff + raw.answerOnlyDiff + raw.bothSame === raw.acceptedByProduct,
      dedupPartitionMatches:
        dedupTriple.rejectedByProduct +
          dedupTriple.outcomeDiff +
          dedupTriple.answerOnlyDiff +
          dedupTriple.bothSame ===
        dedupTriple.total,
      dedupAcceptedMatches:
        dedupTriple.outcomeDiff + dedupTriple.answerOnlyDiff + dedupTriple.bothSame ===
        dedupTriple.acceptedByProduct,
      unclassifiedDivergences: factorCountsDedup.UNCLASSIFIED ?? 0,
    },
    perConfig,
    divergenceDirections: {
      raw: divDirectionsRaw,
      dedup: divDirectionsDedup,
    },
    divergenceByFactorDedup: factorCountsDedup,
    singleFactorMinimalExamples: singleFactorMinimal,
    dualWrongInGrid: {
      note: 'Excludes composite lead="请核实，一下" for clean single-cause counts. Never treats either implementation as human ground truth.',
      totalPureSingleCauseFlagged: gridDualWrongTotal,
      byClass: gridDualWrongByClass,
      minimalExamples: gridDualWrongExamples,
    },
    negativeTemplateFalsePositives: {
      count: negativeTemplateFalsePositives,
      samples: negativeTemplateFalsePositiveSamples,
    },
    targetedChecks,
  }

  if (jsonOutPath) {
    writeFileSync(jsonOutPath, JSON.stringify(summary, null, 2) + '\n', 'utf8')
  }
  console.log(JSON.stringify(summary, null, 2))
} finally {
  process.argv[1] = savedArgv1
  rmSync(tmpDir, { recursive: true, force: true })
}
