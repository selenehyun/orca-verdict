import { type Block, type FootnoteItem, type Inline, type ListItem, type MarkdownChange, type MarkdownMark } from './markdown'

type Pair = [before: number, after: number]

/** Pair identical values in order. A move appears as a removal and an insertion. */
function* anchors(a: string[], b: string[]): Generator<Pair> {
  let i = 0, j = 0, endA = a.length, endB = b.length
  while (i < endA && j < endB && a[i] === b[j]) yield [i++, j++]
  while (endA > i && endB > j && a[endA - 1] === b[endB - 1]) { endA--; endB-- }
  const width = endB - j + 1
  const height = endA - i + 1
  if (height * width <= 160_000) {
    const scores = new Uint16Array(height * width)
    for (let y = height - 2; y >= 0; y--) for (let x = width - 2; x >= 0; x--) {
      const at = y * width + x
      scores[at] = a[i + y] === b[j + x] ? scores[at + width + 1] + 1 : Math.max(scores[at + width], scores[at + 1])
    }
    const startA = i, startB = j
    while (i < endA && j < endB) {
      const at = (i - startA) * width + j - startB
      if (a[i] === b[j]) yield [i++, j++]
      else if (scores[at + width] >= scores[at + 1]) i++
      else j++
    }
  } else {
    // shortcut: pair nearby identical blocks in large gaps, use a linear-space diff if long moves need tighter alignment.
    while (i < endA && j < endB) {
      if (a[i] === b[j]) { yield [i++, j++]; continue }
      let found = false
      for (let ahead = 1; ahead <= 24; ahead++) {
        if (i + ahead < endA && a[i + ahead] === b[j]) { i += ahead; found = true; break }
        if (j + ahead < endB && b[j + ahead] === a[i]) { j += ahead; found = true; break }
      }
      if (!found) { i++; j++ }
    }
  }
  for (i = endA, j = endB; i < a.length; i++, j++) yield [i, j]
}

/** Pair changed neighbours between equal ones. Unpairable replacements keep both versions. */
function* align<T, U>(a: T[], b: T[], edit: (a: T, b: T) => U | undefined, show: (item: T, mark?: MarkdownChange) => U, reuse = false): Generator<U> {
  let i = 0, j = 0
  const keysA = a.map(x => JSON.stringify(x)), keysB = b.map(x => JSON.stringify(x))
  const equal = anchors(keysA, keysB)
  const recent = reuse ? new Map<string, U | undefined>() : undefined
  const pair = (x: number, y: number) => {
    if (!recent) return edit(a[x], b[y])
    const key = keysA[x] + '\0' + keysB[y]
    if (recent.has(key)) return recent.get(key)
    const result = edit(a[x], b[y])
    if (recent.size >= 32) recent.delete(recent.keys().next().value!)
    recent.set(key, result)
    return result
  }
  for (const [nextA, nextB] of [...equal, [a.length, b.length] as Pair]) {
    while (i < nextA && j < nextB) {
      const changed = pair(i, j)
      if (changed !== undefined) yield changed
      else if (nextA - i !== nextB - j) {
        const insertion = nextB - j > nextA - i
        const next = insertion ? pair(i, j + 1) : pair(i + 1, j)
        if (next === undefined) break
        yield insertion ? show(b[j++], 'added') : show(a[i++], 'removed')
        yield next
      }
      else { yield show(a[i], 'removed'); yield show(b[j], 'added') }
      i++; j++
    }
    while (i < nextA) yield show(a[i++], 'removed')
    while (j < nextB) yield show(b[j++], 'added')
    if (j < b.length) yield show(b[j++])
    i++
  }
}

let words: Intl.Segmenter | undefined
function atoms(parts: Inline[]): Inline[] {
  words ??= new Intl.Segmenter(undefined, { granularity: 'word' })
  return parts.flatMap<Inline>(part => part.t === 'text' && !part.file
    ? Array.from(words!.segment(part.text), ({ segment }) => ({ t: 'text' as const, text: segment })) : [part])
}

// shortcut: show a very long replacement together, revisit if readers need word marks over 12,000 characters.
function longInline(a: Inline[], b: Inline[]) {
  const size = (parts: Inline[]): number => parts.reduce((total, part) =>
    total + ('text' in part ? part.text.length : size(part.children)), 0)
  return size(a) + size(b) > 12_000
}

function inlineDiff(a: Inline[], b: Inline[]): Inline[] {
  if (longInline(a, b)) {
    return [{ t: 'removed', children: a }, { t: 'added', children: b }]
  }
  const parts = align(atoms(a), atoms(b), (before, after): Inline | undefined => {
    if (before.t === after.t && 'children' in before && 'children' in after && after.t !== 'link') {
      return { ...after, children: inlineDiff(before.children, after.children) }
    }
  }, (part, mark): Inline => mark ? { t: mark, children: [part] } : part)
  const groups: Inline[] = []
  for (const part of parts) {
    const last = groups.at(-1)
    if ((part.t === 'added' || part.t === 'removed') && last?.t === part.t) last.children.push(...part.children)
    else if (part.t === 'text' && !part.file && last?.t === 'text' && !last.file) last.text += part.text
    else groups.push(part)
  }
  return groups
}

function mixed(marked: { mark?: MarkdownMark }[], before: number, after: number) {
  const paired = marked.filter(item => item.mark !== 'added' && item.mark !== 'removed').length
  return paired * 2 >= Math.max(before, after) && (paired > 0 || before === 0 || after === 0)
}

function terms(parts: Inline[]): string[] {
  return atoms(parts).flatMap(part =>
    'children' in part ? terms(part.children) : /[\p{L}\p{N}]/u.test(part.text) ? [part.text] : [])
}

function sharesWord(a: Inline[], b: Inline[]) {
  if (longInline(a, b)) return false
  const old = new Set(terms(a))
  return terms(b).some(word => old.has(word))
}

function similarParagraph(a: Inline[], b: Inline[]) {
  if (longInline(a, b)) return false
  const old = terms(a), next = terms(b)
  const counts = new Map<string, number>()
  for (const word of old) counts.set(word, (counts.get(word) ?? 0) + 1)
  let same = 0
  for (const word of next) {
    const count = counts.get(word) ?? 0
    if (count) { same++; counts.set(word, count - 1) }
  }
  return same > 0 && same * 2 >= Math.max(old.length, next.length)
}

function itemDiff(before: ListItem, after: ListItem): ListItem | undefined {
  const [a] = before.blocks, [b] = after.blocks
  if (before.checked !== after.checked || !a || !b ||
    (JSON.stringify(a) !== JSON.stringify(b) && !(a.kind === 'p' && b.kind === 'p' && sharesWord(a.inline, b.inline)))) return
  return { ...after, blocks: diffMarkdown(before.blocks, after.blocks), mark: 'edited' }
}

function blockDiff(a: Block, b: Block): Block | undefined {
  if (b.kind === 'p' && a.kind === 'p' || b.kind === 'h' && a.kind === 'h' && a.depth === b.depth) {
    if (b.kind === 'p' && !similarParagraph(a.inline, b.inline)) return
    return { ...b, inline: inlineDiff(a.inline, b.inline), mark: 'edited' }
  }
  if ((b.kind === 'quote' && a.kind === 'quote') || (b.kind === 'alert' && a.kind === 'alert' && a.alert === b.alert)) {
    return { ...b, blocks: diffMarkdown(a.blocks, b.blocks), mark: 'edited' }
  }
  if (b.kind === 'list' && a.kind === 'list' && a.ordered === b.ordered && a.start === b.start) {
    const items = [...align(a.items, b.items, itemDiff, (item, mark) => mark ? { ...item, mark } : item)]
    if (mixed(items, a.items.length, b.items.length)) return { ...b, items }
  }
  if (b.kind === 'table' && a.kind === 'table' && JSON.stringify(a.align) === JSON.stringify(b.align)) {
    const cells = (prev: Inline[][], next: Inline[][]) => next.map((cell, i) =>
      JSON.stringify(prev[i]) === JSON.stringify(cell) ? cell : inlineDiff(prev[i], cell))
    const sameHeader = JSON.stringify(a.header) === JSON.stringify(b.header)
    const rows = [...align(a.rows, b.rows, (prev, next) =>
      (sameHeader && a.rows.length === 1 && b.rows.length === 1 || prev.some((cell, i) =>
        JSON.stringify(cell) === JSON.stringify(next[i]) || sharesWord(cell, next[i]))) ? { cells: cells(prev, next), mark: 'edited' as const } : undefined,
    (cells, mark): { cells: Inline[][]; mark?: MarkdownMark } => ({ cells, mark }))]
    if (mixed(rows, a.rows.length, b.rows.length) || (!a.rows.length || !b.rows.length) && sameHeader) {
      const header = cells(a.header, b.header)
      return { ...b, header, rows: rows.map(row => row.cells), rowMarks: [sameHeader ? undefined : 'edited', ...rows.map(row => row.mark)] }
    }
  }
}

export function diffMarkdown(before: Block[], after: Block[]): Block[] {
  return [...diffMarkdownBlocks(before, after)]
}

export function* diffMarkdownBlocks(before: Block[], after: Block[]): Generator<Block> {
  const oldNotes = before.at(-1), newNotes = after.at(-1)
  const a = oldNotes?.kind === 'footnotes' ? before.slice(0, -1) : before
  const b = newNotes?.kind === 'footnotes' ? after.slice(0, -1) : after
  yield* align(a, b, blockDiff, (block, mark) => mark ? { ...block, mark } : block, true)
  if (oldNotes?.kind === 'footnotes' || newNotes?.kind === 'footnotes') {
    const previous = new Map((oldNotes?.kind === 'footnotes' ? oldNotes.items : []).map(item => [item.id, item.blocks]))
    const items: FootnoteItem[] = []
    for (const item of newNotes?.kind === 'footnotes' ? newNotes.items : []) {
      const old = previous.get(item.id)
      items.push(old ? { ...item, blocks: diffMarkdown(old, item.blocks) } : { ...item, mark: 'added' })
      previous.delete(item.id)
    }
    for (const [id, blocks] of previous) items.push({ id, blocks, mark: 'removed' })
    yield { kind: 'footnotes', items }
  }
}
