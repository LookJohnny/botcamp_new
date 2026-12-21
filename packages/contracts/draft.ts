// Match the complete command. A quotation, a question or an additional
// instruction outside the delimiters is never draft text.
export function newEnding(instruction: string) {
  const match = /^(?:请)?(?:把|将)?结尾(?:改为|改成|换成|替换为)[：:]?\s*(?:『([^『』\r\n]+)』|「([^「」\r\n]+)」|“([^“”\r\n]+)”|"([^"\r\n]+)")[。！!]?$/u.exec(instruction.trim())
  const line = match?.slice(1).find(value => value !== undefined)
  return line?.trim() ? line : undefined
}

// The same range drives the confirmation preview and the local edit. A
// trailing emoji or closing quote belongs to the preceding sentence.
export function endingRange(body: string) {
  const value = body.trimEnd()
  const line = Math.max(value.lastIndexOf('\n'), value.lastIndexOf('\r')) + 1
  let start = line, boundary = line
  for (const part of value.slice(line).matchAll(/([。！？!?；;]+[”’」』）"]*)|[\p{L}\p{N}]+/gu)) {
    if (part[1]) boundary = line + part.index + part[0].length
    else start = boundary
  }
  const prefix = value.slice(start).match(start === line ? /^\s*(?:\d+\.\s+)?/u : /^\s*/u)![0]
  start += prefix.length
  return { start, end: value.length, excerpt: value.slice(start) }
}

// Keep the instruction separate from the task selector, including when
// the requested number is absent from the current task.
export function fromVersion(text: string) {
  if (/[\r\n]/u.test(text)) return
  const match = /^(?:请)?(?:从|修改|继续修改|改)?\s*(?:[「《“]([^」》”\n]+)[」》”]|([^「」《》“”\n]*?))\s*(?:的)?(?:第([一二三四五六七八九十]+|[1-9]\d*)版|[Vv]([1-9]\d*))(?:继续修改|继续改|修改|改起)?[\s，,：:。]*(.*)$/u.exec(text.trim())
  if (!match || (!newEnding(match[5]!) && /定稿|补一句|加一句|追加/u.test(match[5]!))) return
  return { title: (match[1] ?? match[2])?.trim() || undefined, number: versionNumber(match[3] ?? match[4]!),
    instruction: match[5]! }
}

// Shared by the task composer and the service. Never search for an embedded
// command in a question, quotation, negation or a longer instruction.
export function finalNumber(instruction: string) {
  const match = /^(?:请)?(?:第([一二三四五六七八九十]+|[1-9]\d*)版|[Vv]([1-9]\d*))\s*(?:就)?定稿(?:吧)?[。！!]?$/u.exec(instruction.trim())
  if (!match) return
  return versionNumber(match[1] ?? match[2]!)
}

function versionNumber(value: string) {
  if (/^\d+$/.test(value)) return Number.isSafeInteger(Number(value)) ? Number(value) : undefined
  const digit = (s: string) => '一二三四五六七八九'.indexOf(s) + 1
  if (/^[一二三四五六七八九]$/.test(value)) return digit(value)
  const tens = /^([二三四五六七八九]?)十([一二三四五六七八九]?)$/.exec(value)
  if (tens) return (tens[1] ? digit(tens[1]) : 1) * 10 + (tens[2] ? digit(tens[2]) : 0)
}

export function isShortening(instruction: string) {
  return /^(?:请)?(?:帮我)?(?:把|将)?(?:这篇|这份|这段|这个)?(?:稿件|文稿|口播|稿子|正文|文字|内容)?(?:再)?(?:(?:缩短|精简|改短|写短)(?:一下|一些|一点儿?|点|些)?|短(?:一些|一点儿?|点|些))(?:文稿|稿件|口播|稿子|正文|内容)?(?:吧)?[。！!]?$/u.test(instruction.trim())
}
