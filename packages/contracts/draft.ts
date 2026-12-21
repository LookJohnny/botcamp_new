// Shared by the task composer and the service. Never search for an embedded
// command in a question, quotation, negation or a longer instruction.
export function finalNumber(instruction: string) {
  const match = /^(?:请)?(?:第([一二三四五六七八九十]+|[1-9]\d*)版|[Vv]([1-9]\d*))\s*(?:就)?定稿(?:吧)?[。！!]?$/u.exec(instruction.trim())
  if (!match) return
  const value = match[1] ?? match[2]!
  if (/^\d+$/.test(value)) return Number.isSafeInteger(Number(value)) ? Number(value) : undefined
  const digit = (s: string) => '一二三四五六七八九'.indexOf(s) + 1
  if (/^[一二三四五六七八九]$/.test(value)) return digit(value)
  const tens = /^([二三四五六七八九]?)十([一二三四五六七八九]?)$/.exec(value)
  if (tens) return (tens[1] ? digit(tens[1]) : 1) * 10 + (tens[2] ? digit(tens[2]) : 0)
}

export function isShortening(instruction: string) {
  return /^(?:请)?(?:帮我)?(?:把|将)?(?:这篇|这份|这段|这个)?(?:稿件|文稿|口播|稿子|正文|文字|内容)?(?:再)?(?:(?:缩短|精简|改短|写短)(?:一下|一些|一点儿?|点|些)?|短(?:一些|一点儿?|点|些))(?:文稿|稿件|口播|稿子|正文|内容)?(?:吧)?[。！!]?$/u.test(instruction.trim())
}
