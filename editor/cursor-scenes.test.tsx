import { assert, test } from 'orca/testing'
import { LOCALES, setLocale } from '../src/i18n'
import { SCENES } from './cursor-scenes'

type Box = { x: number; y: number; w: number; h: number }
type Part = { name: string; props: any; dx: number; dy: number; o: number }
const num = Number

/** Everything a picture draws at `t`, with how far its groups moved it and how much they let it show. */
function parts(node: any, dx = 0, dy = 0, o = 1): Part[] {
  if (Array.isArray(node)) return node.flatMap((n) => parts(n, dx, dy, o))
  if (!node || typeof node !== 'object') return []
  const [, x = 0, y = 0] = /translate\((\S+) (\S+)\)/.exec(node.props.transform ?? '') ?? []
  const here = { name: typeof node.type === 'function' ? node.type.name : String(node.type), props: node.props, dx, dy, o }
  if (typeof node.type === 'function') return [here, ...parts(node.type(node.props), dx, dy, o)]
  return [here, ...parts(node.props.children, dx + num(x), dy + num(y), o * num(node.props.opacity ?? 1))]
}
const draw = (of: keyof typeof SCENES, t: number) => parts(SCENES[of].draw(t))
const rects = (all: Part[]): Box[] => all.filter((p) => p.name === 'rect').map(({ props: r, dx, dy }) => ({ x: num(r.x) + dx, y: num(r.y) + dy, w: num(r.width), h: num(r.height) }))
/** The words of the code: each is a bar 8 high. */
const bars = (all: Part[]) => rects(all).filter((r) => r.h === 8)
/** The rows of a fill, from the path that is drawn (or one box for each). */
const rows = (all: Part[], fill: string): Box[] => rects(all.filter((p) => p.props.fill === fill)).concat(all.filter((p) => p.name === 'path' && p.props.fill === fill && !p.props.className).flatMap(({ props, dx, dy }) =>
  [...props.d.matchAll(/M(\S+) (\S+)H(\S+)v(\d+)/g)].map(([, x, y, to, h]) => ({ x: num(x) + dx, y: num(y) + dy, w: num(to) - num(x), h: num(h) }))))
const pointer = (all: Part[]) => { const [x, y] = all.find((p) => p.name === 'Pointer')!.props.at; return { x, y } as { x: number; y: number } }
const inside = (p: { x: number; y: number }, b: Box) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h
const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.01, `${what}: ${a}, not ${b}`)
const TIMES = Array.from({ length: 201 }, (_, i) => i / 200)
/** No page here: a letter is about as wide as in the page's font. */
const measureText = (text: string) => ({ width: [...text].reduce((w, c) => w + (c > '\u2e80' ? 10.5 : 5), 0) })
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => ({ measureText }) }) }, getComputedStyle: () => ({}) })

test('drag: the selection has no gap, holds whole words between its ends, and ends at the pointer while it is down', () => {
  let most = 0
  for (const t of TIMES) {
    const all = draw('drag', t)
    const sel = rows(all, 'var(--focus)')
    if (!sel.length) continue
    most = Math.max(most, sel.length)
    const words = bars(all)
    sel.forEach((r, i) => {
      if (i) close(r.y, sel[i - 1]!.y + sel[i - 1]!.h, `t ${t}: row ${i} begins where the one above ends`)
      const mine = words.filter((w) => w.y >= r.y && w.y < r.y + r.h)
      assert.equal(mine.length > 1, true)
      close(r.x, i ? 40 : mine[0]!.x, `t ${t}: row ${i} begins at the code's edge, the first at the press`)
      const end = Math.max(...mine.map((w) => w.x + w.w))
      if (i < sel.length - 1) close(r.x + r.w, end, `t ${t}: row ${i} holds its last word`)
      else if (t < 0.36) close(r.x + r.w, pointer(all).x, `t ${t}: the last row ends at the pointer`)
      else close(r.x + r.w, end, `t ${t}: released, it holds the line`)
    })
    if (t < 0.36) assert.ok(inside(pointer(all), sel.at(-1)!), `t ${t}: the pointer is on the last row`)
  }
  assert.equal(most, 3)
})

test('names: one name, marked wherever it stands, from its first letter to its last', () => {
  const all = draw('names', 0.6)
  const marked = rows(all, 'rgb(var(--agent))').filter((m) => m.h > 2) // not the line under it
  assert.equal(marked.length, 3)
  assert.equal(new Set(marked.map((m) => m.w)).size, 1, 'the same name is as wide in every place')
  for (const m of marked) assert.ok(bars(all).some((w) => w.x === m.x && w.w === m.w && w.y > m.y && w.y + w.h < m.y + m.h), JSON.stringify(m))
})

test('evidence, answers and summary: the marks lie on whole lines, also while the code moves', () => {
  for (const [of, fill, n] of [['evidence', 'var(--tone-critical)', 2], ['answers', 'rgb(var(--agent-line))', 2], ['summary', 'var(--add)', 3]] as const) for (const t of TIMES) {
    const all = draw(of, t)
    const marked = rows(all, fill)
    assert.equal(marked.length, n, `${of} ${t}`)
    for (const m of marked) assert.ok(bars(all).some((w) => Math.abs(w.y + w.h / 2 - m.y - m.h / 2) <= 0.01), `${of} ${t}: ${JSON.stringify(m)}`)
    if (of === 'evidence') assert.deepEqual(rows(all, 'rgb(var(--agent))').map((r) => r.y), marked.map((r) => r.y), `${t}: the highlighter is on the finding's lines`)
  }
})

test('every press is on its target, in every language, and a label stays in the picture', () => {
  try {
    for (const loc of LOCALES) {
      setLocale(loc)
      const at = (of: keyof typeof SCENES, target: (all: Part[], press: { x: number; y: number }) => Box | undefined) => {
        const clicks: number[] = draw(of, 0).find((p) => p.name === 'Pointer')!.props.clicks
        assert.ok(clicks.length)
        for (const click of clicks) for (const t of [click, click + 0.025, click + 0.05]) {
          const all = draw(of, t)
          const box = target(all, pointer(all))
          assert.ok(box && inside(pointer(all), box), `${loc} ${of} ${t}`)
        }
      }
      const label = (all: Part[]): Box => { const { props: { at: [x, y], w, h }, dx, dy } = all.find((p) => p.name === 'Agent')!; return { x: x + dx, y: y + dy, w, h } }
      at('names', (all, p) => bars(all).find((w) => inside(p, { ...w, y: w.y - 5, h: 18 }) && w.w === 44))
      at('answers', (all) => rects(all).find((r) => r.w === 24 && r.h === 16))
      at('evidence', label)
      at('next', (all) => rects(all).filter((r) => r.h === 20 && r.w < 320)[0]) // the row under the pointer, which is drawn only there
      for (const [of, t] of [['names', 0.8], ['evidence', 0.35], ['summary', 0.85]] as const) {
        const b = label(draw(of, t))
        assert.ok(b.x >= 0 && b.x + b.w <= 320 && b.y >= 0 && b.y + b.h <= 180, `${loc} ${of}: ${JSON.stringify(b)}`)
      }
    }
  } finally {
    setLocale('en')
  }
})

test('a round ends as it began: the pointer does not jump', () => {
  for (const of of Object.keys(SCENES) as (keyof typeof SCENES)[]) {
    if (of === 'newCode') continue // its marks need no press, so it draws no pointer
    let last = pointer(draw(of, 1))
    for (const t of TIMES) {
      const now = pointer(draw(of, t))
      assert.ok(Math.hypot(now.x - last.x, now.y - last.y) < 16, `${of} ${t}: ${JSON.stringify([last, now])}`)
      last = now
    }
  }
})

test('the code is there through the whole round, and at its end it is back where it began', () => {
  for (const of of Object.keys(SCENES) as (keyof typeof SCENES)[]) {
    const code = (t: number) => draw(of, t).filter((p) => p.name === 'rect' && num(p.props.height) === 8)
    let last = code(1)
    for (const t of TIMES) {
      const now = code(t)
      const seen = now.filter((p) => p.o === 1 && num(p.props.opacity) >= 0.2 && num(p.props.y) + p.dy >= 0 && num(p.props.y) + p.dy <= 172)
      assert.ok(seen.length >= 12, `${of} ${t}: ${seen.length} words of code`)
      now.forEach((p, i) => assert.ok(Math.abs(p.dy - last[i]!.dy) < 16, `${of} ${t}: the code jumps from ${last[i]!.dy} to ${p.dy}`))
      last = now
    }
  }
})
