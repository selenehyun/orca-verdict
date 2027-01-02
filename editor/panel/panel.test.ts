// The panel as the keys use it: what A, J/K and the next focus take, and when its own keys act. Node has no page, so `document`
// is the least the module touches; what a real page does with focus is in scripts/shots/real.mjs (scene popup).
import type { Review } from '../../src/format'
import { assert, test } from 'orca/testing'

let popover = false
const listeners: ((e: unknown) => void)[] = []
const el = (): unknown => new Proxy(() => {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : el()), set: () => true, apply: () => el() })
Object.assign(globalThis, {
  document: {
    createElement: el,
    head: { append() {} },
    body: el(),
    addEventListener: (_: string, f: (e: unknown) => void) => listeners.push(f),
    querySelector: (selector: string) => (popover && selector.includes('[role="dialog"]') ? {} : null)
  },
  HTMLElement: class {},
  ResizeObserver: class { observe() {} },
  orca: { storage: { get: async () => null, set: async () => {} } }
})
const { mountPanel } = await import('./panel')

const finding = (id: string, title: string, skill: string) => ({ id, file: 'src/a.ts', line: 1, severity: 'warning', title, message: 'm', thread: [], skill })
const review = {
  version: 3,
  title: 't',
  status: 'in-review',
  files: [{ path: 'src/a.ts' }],
  findings: [finding('a', 'same', 'one'), finding('b', 'same', 'two'), finding('c', 'other', 'two'), finding('d', 'same', 'one')]
} as unknown as Review
let filter: string | undefined
let renders = 0
const panel = mountPanel({
  review: () => review,
  currentId: () => 'a',
  mode: () => 'none',
  render: () => renders++,
  filtered: (r: Review) => (filter ? { ...r, findings: r.findings.filter((f) => f.skill === filter) } : r)
} as unknown as Parameters<typeof mountPanel>[0], el() as HTMLElement)

test('with a skill chip on, A, J/K and the next focus take only the rows shown', () => {
  assert.deepEqual(panel.targets('a'), ['a', 'b', 'd'])
  filter = 'one'
  assert.deepEqual(panel.targets('a'), ['a', 'd'])
  assert.deepEqual(panel.after('a').map((f) => f.id), ['d', 'a'])
  filter = 'two'
  assert.equal(panel.step('b', 1), 'c')
  assert.equal(panel.step('c', 1), 'b') // wraps among the two shown
  filter = undefined
})

test('a key pressed while a popover is open never reaches the list, also with the focus on the page', () => {
  const press = (repeat = false) => listeners.forEach((f) => f({ key: 'Enter', repeat, target: { closest: () => null, matches: () => false, classList: { contains: () => false } }, preventDefault() {}, stopPropagation() {} }))
  popover = true
  press()
  assert.equal(renders, 0)
  popover = false
  press()
  assert.equal(renders, 1) // the group folds open
  press(true)
  assert.equal(renders, 1) // held: once
})
