export const opinion = /怎么样|怎么看|意见|通顺|自然吗|合适吗|顺口|看法|你觉得/u

const edit = /^(?:请)?(?:把这句|将这句|这句)?(?:改为|改成|替换为|换成)[：:]?\s*([\s\S]+)$/u
const quoted = /^(?:「([^「」]+)」|『([^『』]+)』|“([^“”]+)”|"([^"]+)")$/u

// Undefined means a different intent. Empty means an incomplete or ambiguous
// command. A question inside a single pair of delimiters is literal copy.
export function replacementCommand(instruction: string) {
  const words = edit.exec(instruction.trim())?.[1]
  if (!words) return
  const literal = quoted.exec(words)?.slice(1).find(value => value !== undefined)
  if (literal !== undefined) return literal
  if (opinion.test(words) || /^[「『“"]|[?？]|是否|吗|么[。！!]*$|还是|(\p{Script=Han})[不没]\1|怎样|怎么样|如何|请查|核查|核对|核实|查一下|查证|复核|真假|属实|对不对|你觉得/u.test(words)) return ''
  return words
}

// Route fact questions separately from revision commands and the existing
// word-count / meaning shortcuts. A mixed request needs a separate decision.
export function isReviewQuestion(value: string) {
  if (replacementCommand(value) !== undefined || /字数|多少个?字|原意|什么意思/u.test(value)) return false
  return opinion.test(value) || /属实|真假|真实|真的|准确|正确|可靠|可信|上线|发布|核查|核对|查一下|查证|复核|依据|证据|资料|是否支持|事实|核实(?!原意)/u.test(value)
}
