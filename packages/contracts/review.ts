export const opinion = /怎么样|怎么看|意见|通顺|自然吗|合适吗|顺口|看法|你觉得/u

const edit = /^(?:请)?(?:把这句|将这句|这句)?(?:改为|改成|替换为|换成)[：:]?\s*([\s\S]+)$/u
const quoted = /^(?:「([^「」]+)」|『([^『』]+)』|“([^“”]+)”|"([^"]+)")$/u

const shortcut = /字数|多少个?字|原意|什么意思/u
const checkRequest = /核查|核对|核实|核验|复核|查证|查查|查一查|查一下|查下|查清|请查|求证|问问|问一下|确认|验证|检查|比对|对照|判断|真假|属实|看看|看一看|看一下|看下|顺便|帮我|能否|可否|对不对/u
const query = /[?？]|是否|吗|么[。！!]*$|还是|(\p{Script=Han})[不没]\1|了没|有没有|怎样|如何|何时|什么时候|(?:准确?|可靠|真的|对|行|可以?|好|真|靠谱)不[。！!]*$/u
const secondRequest = /(?:并且?|然后|再|先|接着|同时|还要|另外|以及|顺手|麻烦|请)(?:先|再|帮忙)?(?:查|看|问|核|验证|确认|了解|检索|搜索|找|评估|判断|对照|给出|列出|说明|说说|告诉)/u
const editVerb = /改为|改成|改写|重写|改一下|改一改|修正|删掉|删除|替换|换成|修改|缩短|润色|另存|定稿|追加|补一句|发送|外发/u

// Keep the existing contract: undefined for other intents, empty for ambiguity,
// or literal copy. A noun like “资料” or “上线” alone is not another request.
export function replacementCommand(instruction: string, focus = '') {
  const words = edit.exec(instruction.trim())?.[1]
  const request = words ?? questionText(instruction, focus)
  if (!words && !editVerb.test(request)) return
  if (words) {
    const literal = quoted.exec(words)?.slice(1).find(value => value !== undefined)
    if (literal !== undefined) return literal
    if (/^[「『“"]/u.test(words)) return ''
  }
  if (query.test(request) || opinion.test(request) || checkRequest.test(request) ||
      secondRequest.test(request) || shortcut.test(request)) return ''
  return words
}

export const normalizeClaim = (value: string) => value.trim().replace(/[。.]$/u, '')

// Strip only a matching quotation. A different subject must survive for
// the evidence check, even if it contains the selected text as a substring.
export function questionText(value: string, focus: string) {
  const claim = normalizeClaim(focus)
  const question = value.trim()
  // Before scope selection this is only a routing hint. Bound requests must
  // match the actual claim below, including the subject of the quotation.
  if (!focus) return question.replace(/^(?:「[^「」]+」|『[^『』]+』|“[^“”]+”|"[^"]+")/u, '这句')
  if (!claim) return question
  for (const [left, right] of [['「', '」'], ['『', '』'], ['“', '”'], ['"', '"']] as const) {
    for (const ending of ['', '。', '.']) {
      const quoted = left + claim + ending + right
      if (question.includes(quoted)) return question.replace(quoted, '这句')
    }
  }
  return question.startsWith(claim) ? '这句' + question.slice(claim.length) : question
}

// Route fact questions separately from revision commands and the existing
// word-count / meaning shortcuts. A mixed request needs a separate decision.
export function isReviewQuestion(value: string, focus = '') {
  if (replacementCommand(value, focus) !== undefined) return false
  const words = questionText(value, focus)
  if (editVerb.test(words) || shortcut.test(words)) return false
  return opinion.test(words) || /属实|真假|真实|真的|准确|正确|可靠|可信|对不对|对吗|上线|发布|核查|核对|查一下|查证|复核|依据|证据|资料|材料|是否支持|事实|核实/u.test(words)
}
