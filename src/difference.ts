type Change = { kind: 'same' | 'insert' | 'delete' | 'replace', before: string, after: string }

// A line owns its terminator. There is no synthetic empty line at EOF.
// Joining each column, including unchanged runs, recovers the original bytes.
const lines = (value: string) => value.match(/[^\r\n]*(?:\r\n?|\n)|[^\r\n]+$/gu) ?? []

export function difference(original: string, current: string): Change[] {
  if (original === current) return [{ kind: 'same', before: original, after: current }]
  const a = lines(original), b = lines(current)
  const changes: Change[] = []
  function emit(before: string, after: string) {
    if (!before && !after) return
    const kind = before === after ? 'same' : !before ? 'insert' : !after ? 'delete' : 'replace'
    const last = changes.at(-1)
    if (kind === 'same' && last?.kind === kind) {
      last.before += before
      last.after += after
    } else changes.push({ kind, before, after })
  }
  let start = 0, endA = a.length, endB = b.length
  while (start < endA && a[start] === b[start]) start++
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB-- }
  const prefix = a.slice(0, start).join(''), suffix = a.slice(endA).join('')
  emit(prefix, prefix)
  // Bound memory even for a long chain of 8k appends. In a very large
  // unmatched middle use one lossless block instead of a quadratic matrix.
  const width = endB - start + 1, cells = (endA - start + 1) * width
  if (cells > 1_000_000) emit(a.slice(start, endA).join(''), b.slice(start, endB).join(''))
  else {
    const lcs = new Uint32Array(cells)
    const at = (i: number, j: number) => (i - start) * width + j - start
    for (let i = endA - 1; i >= start; i--) for (let j = endB - 1; j >= start; j--) {
      lcs[at(i,j)] = a[i] === b[j] ? 1 + lcs[at(i+1,j+1)]! : Math.max(lcs[at(i+1,j)]!, lcs[at(i,j+1)]!)
    }
    let i = start, j = start
    while (i < endA || j < endB) {
      if (i < endA && j < endB && a[i] === b[j]) {
        emit(a[i++]!, b[j++]!)
        continue
      }
      const fromA = i, fromB = j
      while (i < endA || j < endB) {
        if (i < endA && j < endB && a[i] === b[j]) break
        if (j === endB || (i < endA && lcs[at(i+1,j)]! >= lcs[at(i,j+1)]!)) i++
        else j++
      }
      for (let k = 0; k < Math.max(i - fromA, j - fromB); k++) {
        emit(fromA + k < i ? a[fromA + k]! : '', fromB + k < j ? b[fromB + k]! : '')
      }
    }
  }
  emit(suffix, suffix)
  return changes
}
