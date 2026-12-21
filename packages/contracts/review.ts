export const normalizeClaim = (value: string) => value.trim().replace(/[。.]$/u, '')

const delimiters = new Map([['「', '」'], ['『', '』'], ['“', '”'], ['"', '"'], ['‘', '’'], ["'", "'"]])

// Only one balanced, complete quotation can turn an instruction into literal copy.
// Keep the user's UTF-16 indices and all characters inside it untouched.
function quotation(text: string) {
  const left = text[0] ?? ''
  const right = delimiters.get(left)
  if (!right) return
  let depth = 1
  for (let i = 1; i < text.length; i++) {
    if (text[i] === right && --depth === 0) return { content: text.slice(1, i), tail: text.slice(i + 1) }
    if (text[i] === left) depth++
  }
}

// Only these framing tokens tolerate spaces between characters. The factual
// subject is still compared to the original, including its inner whitespace.
const phrases = (words: string) => words.split(' ').map(word => [...word].join('\\s*')).join('|')
const reference = new RegExp('^(?:这|该|那)\\s*(?:' +
  phrases('一句话 句话 句 一项 项功能 项 个功能 功能 个说法 说法 件事 个 段话 段') + ')[\\s、，,：:；;]*', 'u')
const address = phrases('请问 麻烦 劳烦 劳驾 请 你觉得 你认为 主助手 助手 用Codex Codex 你 帮我 帮忙')
const check = phrases('查证 查 核实 核对 核查 确认 复核 核验')
const preface = new RegExp('^(?:' + address + '|(?:' + check + ')(?:\\s*一?\\s*下)?)[\\s、，,：:；;]*', 'iu')
const support = /^(?:资\s*料|材\s*料|证\s*据|依\s*据)\s*(?:是\s*否|能\s*否|能)?\s*支\s*持[\s、，,：:；;]*/u
const compact = (text: string) => text.replace(/[\s、，,。.?？!！：:；;]/gu, '')

// A mention must begin at a subject boundary. Match before removing punctuation
// or addressing the assistant so that a title may itself contain those words.
export function questionText(value: string, focus: string) {
  const claim = normalizeClaim(focus)
  let rest = value.trim()
  let prefix = ''
  let referenced = false
  for (;;) {
    if (claim && rest.startsWith(claim)) return prefix + '这句' + compact(rest.slice(claim.length))
    const close = delimiters.get(rest[0] ?? '')
    if (close) {
      // Symmetric quotes can occur inside the known title. Match the entire
      // bound span before treating an interior mark as its closing delimiter.
      const body = rest.slice(1).trimStart()
      if (claim && body.startsWith(claim)) {
        const end = body.slice(claim.length).replace(/^[。.]?\s*/u, '')
        if (end.startsWith(close)) return prefix + '这句' + compact(end.slice(1))
      }
      const quoted = quotation(rest)
      if (quoted) return prefix + (focus ? '「」' : '这句') + compact(quoted.tail)
    }
    if (referenced) return prefix + '这句' + compact(rest)
    const lead = !prefix && preface.exec(rest)
    if (lead) {
      rest = rest.slice(lead[0].length)
      continue
    }
    const evidence = !prefix && support.exec(rest)
    if (evidence) {
      prefix = '资料是否支持'
      rest = rest.slice(evidence[0].length)
      continue
    }
    const noun = reference.exec(rest)
    if (!noun) return prefix + compact(rest)
    referenced = true
    rest = rest.slice(noun[0].length)
  }
}

const opinion = /怎么样|怎么看|意见|通顺|自然吗|合适吗|顺口|看法|你觉得|你认为/u
const shortcut = /字数|多少个?字|原意|什么意思/u
const editVerb = /改为|改成|改写|重写|改一下|改一改|修正|删掉|删除|替换|换成|修改|缩短|润色|另存|定稿|追加|补一句|发送|外发/u
const edit = /^(?:请\s*)?(?:(?:把|将)?这句(?:话)?\s*)?(?:改为|改成|替换[成为]|换成)\s*[：:]?\s*/u

// Recognize a question or another action in the unquoted remainder. Whitespace
// and connective punctuation do not determine whether it is a second request.
const question = /[?？]|是否|吗|[么呢没不][，,。！!\s]*$|还是|(\p{Script=Han})[不没]\1|了没|有无|有没有|没有[。！!\s]*$|真假|真的是?假|真是(?:否)?假|怎样|如何|何[时处在日人]|什么|为何|哪[里天条个]|在哪|几[号点月日时]|多少|能否|可否|属实/u
const verify = /核查|核对|核实|核验|复核|查证|查查|查一查|查一下|查下|查清|求证|问问|问一下|确认|验证|检查|比对|对照|判断|看看|看一看|看一下|看下|评估|顺便|帮我|帮忙|麻烦|劳驾|劳烦|主助手/u
const action = /查|看|问|核|搜|找|读|翻|检索|了解|说明|对比|评估|判断|给|说|告诉|列出|提供|出示|展示/u
const evidence = /原文|出处|资料|材料|依据|证据|记录|结论|真假|真伪|事实|情况|来源|上线|发布|原意|准确性|真实性|可行性|附件|可信度/u
const imperative = new RegExp('^(?:请|先|再)?(?:' + action.source + ')', 'u')
const nextAction = new RegExp('(?:助手|然后|接着|再|先|并且?|另外|还要|顺带|同时|一起|以及|顺手|请)' +
  '(?:先|再|帮忙|帮我)?(?:' + action.source + ')', 'u')

const withdrawn = /(?:别|不要|不用|暂缓|停止|取消|不必|不许|不准|暂不)(?:再|直接|急着|马上|现在|立刻)?(?:改|修|写|生成|保存|替换|发送|动)/u
const advice = /(?:给|听|说|提|你|您).*(?:建议|想法|评价|看法)/u

function asksForMore(copy: string) {
  const words = compact(copy)
  if (question.test(copy) || question.test(words) || opinion.test(words) || shortcut.test(words) ||
      withdrawn.test(words) || advice.test(words) || nextAction.test(words)) return true

  // A later clause can itself be an imperative, even with an unfamiliar object.
  const clauses = copy.split(/[、，,。！!；;：:\n]/u)
  if (clauses.slice(1).some(clause => imperative.test(compact(clause)))) return true

  // Exclude nominal compounds and descriptions of a capability from action
  // detection, without discarding anything following the statement.
  const actions = words
    .replace(/(?:调查|普查|抽查|排查|勘查)/gu, '')
    .replace(/(?:可(?:以)?|能够|支持|允许)(?:查看|查阅|查询|检索|搜索|阅读|翻阅)/gu, '')
    .replace(/(?:核查|核验|核对|核实|确认|验证|检查|复核)(?=(?:窗口|地点|地址|入口|流程|部门|系统|服务|时间|日期|人员|功能)(?:位于|设在|在|是|为|已|将))/gu, '')
  if (verify.test(actions)) return true
  // Both verb–object and topicalized object–verb requests need clarification.
  return (action.test(actions) && evidence.test(actions)) || /(?:查|搜|检索|列出|找出|查找|翻阅).+/u.test(actions)
}

// Keep the existing contract: undefined for other intents, empty for ambiguity,
// or literal copy. A quoted draft is not itself an instruction.
export function replacementCommand(instruction: string, focus = '') {
  const text = instruction.trim()
  const request = questionText(text, focus)
  const command = edit.exec(text)
  if (command && !(focus && text.startsWith(normalizeClaim(focus)) && questionKind(request))) {
    const copy = text.slice(command[0].length)
    if (delimiters.has(copy[0] ?? '')) {
      const quote = quotation(copy)
      return quote && !quote.tail.trim() ? quote.content : ''
    }
    return asksForMore(copy) ? '' : copy
  }
  if (editVerb.test(request) && (asksForMore(text) || evidence.test(request))) return ''
}

// Only a complete predicate about this subject can inherit evidence for it.
export function questionKind(words: string, original = words) {
  const subject = words.replace(support, '')
  const rest = subject.replace(reference, '').replace(reference, '')
  if (subject !== words) return rest !== subject && /^(?:吗|呢|么)?$/u.test(rest) ? 'fact' : undefined
  const predicate = rest.replace(/^到底/u, '')
  if (/^(?:是否|已经|已|真的|有没有|是否已经|是否已)?(?:上线|发布)(?:记录|情况|了吗|了没有|了没|吗|了|没有)?$/u.test(predicate) ||
      /^(?:有|是否有|有没有)(?:上线|发布)记录(?:吗|呢|么)?$/u.test(predicate)) return 'release'
  if (/^(?:是否|是|真的|是不是)?(?:属实|真实|真的|准确|正确|可靠|靠谱|可信|真假|对不对|对|事实)(?:吗|么|呢)?$/u.test(predicate) ||
      /^(?:是否有|有|有没有)?(?:依据|证据|资料|材料)(?:吗|么|呢)?$/u.test(predicate)) return 'fact'
  if (opinion.test(original)) return 'opinion'
}

export function isReviewQuestion(value: string, focus = '') {
  if (replacementCommand(value, focus) !== undefined) return false
  const words = questionText(value, focus)
  if (editVerb.test(words) || shortcut.test(words)) return false
  return !!questionKind(words) || opinion.test(value) || /属实|真假|真实|真的|准确|正确|可靠|靠谱|可信|对不对|对吗|上线|发布|核查|核对|查一下|查证|复核|依据|证据|资料|材料|是否支持|事实|核实/u.test(value)
}
