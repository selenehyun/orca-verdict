import { assert, test } from 'orca/testing'
import type { ReviewFile } from './format'
import { setLocale } from './i18n'
import { changedAreas, type Found, isPicture, pastRoom, roundOf, screensOf, seek, sizeChange, storiesOf } from './screens'

const code = (path: string): ReviewFile => ({ path, hunks: [{ header: '@@ -1 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'x' }] }] })
const picture = (path: string): ReviewFile => ({ path, hunks: [], note: 'binary' })
const found = (ui: string[], ...pictures: string[]) => [...screensOf([...ui.map(code), ...pictures.map(picture)])].map(([path, list]) => [path, ...list.map((x) => x.name)])

test('a changed snapshot belongs to the UI file its folder and name say, for each tool', () => {
  const ui = ['web/src/ui/OrderSummary.tsx', 'web/src/ui/Receipt.vue', 'web/src/cart.ts']
  const of = (path: string) => found(ui, path)
  const order = (name: string) => [['web/src/ui/OrderSummary.tsx', name]]
  assert.deepEqual(of('web/src/ui/OrderSummary.spec.tsx-snapshots/vip-chromium-linux.png'), order('vip-chromium-linux'), 'Playwright')
  assert.deepEqual(of('web/src/ui/__screenshots__/OrderSummary.test.tsx/vip-chromium-darwin.png'), order('vip-chromium-darwin'), 'Vitest')
  assert.deepEqual(of('web/src/ui/__image_snapshots__/order-summary-test-tsx-vip-order-1-snap.png'), order('vip-order'), 'Jest')
  assert.deepEqual(of('web/src/ui/__tests__/__image_snapshots__/order-summary-stories-tsx-vip-2-snap.png'), order('vip-2'), 'Jest, in __tests__')
  assert.deepEqual(of('web/__snapshots__/ui-ordersummary--vip-snap.png'), order('vip'), 'Storybook, at the root of its package')
  assert.deepEqual(of('web/src/ui/__snapshots__/ui-ordersummary--vip.png'), order('vip'), 'Storybook, beside the component')
  assert.deepEqual(found(['src/Button/Button.tsx'], '__snapshots__/button--primary.png'), [['src/Button/Button.tsx', 'primary']], 'Button/Button is the title Button')
})

test('a picture that is not surely of one UI file is of none', () => {
  const ui = ['src/ui/OrderSummary.tsx']
  for (const path of [
    'e2e/OrderSummary.spec.ts-snapshots/vip-chromium-linux.png', // another folder
    'src/ui/OrderSummaryList.spec.tsx-snapshots/a.png', 'src/ui/__image_snapshots__/order-summary-list-test-tsx-a-1-snap.png', // another file
    '__snapshots__/checkout-ordersummary--vip.png', 'other/__snapshots__/ui-ordersummary--vip.png', // another title, another package
    'src/ui/__image_snapshots__/__diff_output__/order-summary-test-tsx-vip-1-diff.png', 'src/ui/OrderSummary.png'
  ]) assert.deepEqual(found(ui, path), [], path)
  assert.deepEqual(found([...ui, 'src/ui/OrderSummary.vue'], 'src/ui/OrderSummary.spec.tsx-snapshots/vip.png'), [], 'two files of that name')
  // A Git LFS pointer has lines: they are shown, as before.
  assert.equal(screensOf([code(ui[0]!), code('src/ui/OrderSummary.spec.tsx-snapshots/vip.png')]).size, 0)
})

test('a UI file has a story when its own is beside it, or one in its folder imports it', async () => {
  const texts: Record<string, string> = { 'web/src/ui/Cart.stories.tsx': "import { CartRow } from './CartRow'\nimport { Cart } from './Cart'", 'web/src/ui/Old.stories.tsx': "import { Row } from '../other/CartTotal'" }
  const tree = ['web/.storybook/main.ts', 'docs/.storybook/preview.ts', 'web/src/ui/Cart.tsx', 'web/src/ui/CartRow.tsx', 'web/src/ui/CartTotal.tsx', 'web/src/other/Page.tsx', 'docs/Page.tsx', 'docs/Page.stories.tsx', 'web/src/ui/Cart.test.tsx', ...Object.keys(texts)]
  const read: string[] = []
  const of = (...paths: string[]) => storiesOf(tree, paths, async (some) => (read.push(...some), some.map((p) => texts[p])))
  const cart = { project: 'web', stories: ['web/src/ui/Cart.stories.tsx'] }
  assert.deepEqual(await of('web/src/ui/Cart.tsx'), [{ path: 'web/src/ui/Cart.tsx', ...cart }])
  assert.deepEqual(read, [], 'its own story needs no look')
  assert.deepEqual(await of('web/src/ui/CartRow.tsx', 'web/src/ui/CartTotal.tsx', 'web/src/other/Page.tsx', 'web/src/ui/Cart.test.tsx', 'web/src/ui/Gone.tsx'), [{ path: 'web/src/ui/CartRow.tsx', ...cart }])
  assert.equal(read.length, 2, 'each story file is read once')
  assert.deepEqual(await of('docs/Page.tsx'), [], 'no Storybook holds it')
})

/** `paint` gives a pixel's grey on each side. */
const areas = (width: number, height: number, paint: (x: number, y: number) => [number, number], hit = (_x: number, _y: number) => {}, sizes: [[number, number], [number, number]] = [[width, height], [width, height]]) => changedAreas(...sizes, (top, rows) => {
  const common = Math.min(sizes[0][0], sizes[1][0])
  const sides = [new Uint8ClampedArray(common * rows * 4), new Uint8ClampedArray(common * rows * 4)] as [Uint8ClampedArray, Uint8ClampedArray]
  for (let i = 0; i < common * rows; i++) paint(i % common, top + Math.floor(i / common)).forEach((grey, side) => {
    sides[side]!.fill(grey, i * 4, i * 4 + 3)
    sides[side]![i * 4 + 3] = 255
  })
  return sides
}, hit)

test('a renamed picture is one to compare: GitHub calls it unchanged also when it is not', () => {
  assert.equal(isPicture({ path: 'new.png', previousPath: 'old.png', hunks: [], note: 'renamed' }), true)
  assert.equal(isPicture({ path: 'new.ts', previousPath: 'old.ts', hunks: [], note: 'renamed' }), false)
})

test('pictures past the room are forgotten, never the newest 20: those near the screen would be read again without end', () => {
  const big = (n: number) => Array.from({ length: n }, () => ({ img: { src: '7 chars' } }))
  assert.deepEqual(pastRoom(big(20), 64), [])
  assert.deepEqual(pastRoom(big(23), 64), [20, 21, 22])
  assert.deepEqual(pastRoom(big(23), 1000), [])
  assert.deepEqual(pastRoom(big(42), 1000), [40, 41])
  // With less motion the first frame is kept beside what was read, and can be the longer one.
  assert.deepEqual(pastRoom(big(21).map((x) => ({ ...x, data: 'gif' })), 200), [20])
})

test('changed pixels become boxes: near ones one box, far ones their own, cut at the edge', () => {
  assert.deepEqual(areas(300, 600, () => [9, 9]), [])
  const at = (...points: [number, number][]) => areas(300, 600, (x, y) => [0, points.some(([a, b]) => a === x && b === y) ? 255 : 0])
  assert.deepEqual(at([10, 10], [25, 10], [100, 500]), [{ x: 10, y: 10, width: 16, height: 1 }, { x: 100, y: 500, width: 1, height: 1 }])
  assert.deepEqual(at([299, 599]), [{ x: 299, y: 599, width: 1, height: 1 }])
})

test('the mask and its areas use the same perceptual threshold and leave blended edges out', () => {
  assert.deepEqual(areas(8, 8, () => [100, 115]), [])
  assert.deepEqual(areas(8, 8, () => [100, 118]), [{ x: 0, y: 0, width: 8, height: 8 }])
  const marked: number[][] = []
  assert.deepEqual(areas(7, 260, (x, y) => x < 3 ? [0, 0] : x > 3 ? [255, 255] : [90, y === 255 ? 160 : 90], (x, y) => marked.push([x, y])), [])
  assert.equal(marked.length, 0)
  assert.deepEqual(areas(3, 260, (_, y) => [255, y === 256 ? 0 : 255], (x, y) => marked.push([x, y])), [{ x: 0, y: 256, width: 3, height: 1 }])
  assert.deepEqual(marked, [[0, 256], [1, 256], [2, 256]])
})

test('white to transparent changes on the darker checker square', () => {
  const a = Uint8ClampedArray.of(255, 255, 255, 255)
  const b = Uint8ClampedArray.of(0, 0, 0, 0)
  assert.deepEqual(changedAreas([1, 1], [1, 1], () => [a, b], () => {}), [{ x: 0, y: 0, width: 1, height: 1 }])
})

test('a continuous one-pixel stripe beside an existing boundary is real', () => {
  assert.deepEqual(areas(9, 12, (x) => x < 4 ? [0, 0] : x === 4 ? [255, 0] : [255, 255]), [{ x: 4, y: 0, width: 1, height: 12 }])
})

test('a smoothed edge on either side alone is ignored', () => {
  for (const [before, after] of [[255, 120], [120, 255]] as const) {
    assert.deepEqual(areas(9, 12, (x) => x < 4 ? [0, 0] : x === 4 ? [before, after] : [255, 255]), [])
  }
})

test('the same blended edge is ignored on either side of the strip cut', () => {
  for (const at of [254, 255, 256]) assert.deepEqual(areas(3, 260, (_, y) => y < at ? [0, 1] : y === at ? [90, 160] : [255, 255]), [])
})

test('a two-row staircase spanning two grid cells keeps its true thickness', () => {
  assert.deepEqual(areas(50, 20, (x, y) => [255, y === (x < 25 ? 7 : 8) ? 0 : 255]), [{ x: 0, y: 7, width: 50, height: 2 }])
})

test('padding is changed even when the input pixels match, and empty corners on both sides are skipped', () => {
  const marked: number[][] = []
  areas(3, 2, () => [255, 255], (x, y) => marked.push([x, y]), [[3, 1], [1, 2]])
  assert.deepEqual(marked, [[1, 0], [2, 0], [0, 1]])
})

test('noise all over is a few boxes, not thousands', () => {
  const noisy = areas(2000, 2000, (x, y) => [0, x % 40 === 0 && y % 40 === 0 ? 255 : 0])
  assert.ok(noisy.length >= 1 && noisy.length <= 50, String(noisy.length))
})

test('the size of a binary file is written as GitHub writes it, in the language of the screen', () => {
  // Bytes and texts of merged pull requests on GitHub: SkillfulAgents/Gamut 1695, voaneves/brand 5, elastic/kibana 263827, marodriguezd/Zen 55, jenkinsci/unique-id-plugin 28, arnab0403/killobyte 14.
  const said = (before?: number, after?: number) => sizeChange({ same: false, before, after })
  assert.equal(said(74448, 78308), '+3.77 KB (110%)')
  assert.equal(said(2072, 1475), '−597 Bytes (71%)')
  assert.equal(said(111668, 103100), '−8.37 KB (92%)')
  assert.equal(said(269793, 483612), '+209 KB (180%)')
  assert.equal(said(14274, 14435), '+161 Bytes (100%)')
  assert.equal(said(15086, 15086), '+0 Bytes (100%)')
  assert.equal(said(undefined, 1174405), '+1.12 MB')
  assert.equal(said(undefined, 1023), '+1023 Bytes')
  assert.equal(said(18944, undefined), '−18.5 KB')
  try {
    setLocale('fr')
    assert.equal(said(74448, 78308).replace(/\s/g, ' '), '+3,77 Ko (110 %)')
    assert.equal(said(0, 1), '+1 octet')
  } finally { setLocale('en') }
})

test('the changed pictures leave out what is the same and what differs by itself, never one that could hide a change', () => {
  const found: Found[] = ['same', 'changed', 'unstable', 'alone', 'failed', 'waiting', 'same']
  const walk = (from: number, by: 1 | -1, all = false) => Array.from({ length: 4 }, () => (from = seek(found, from + by, by, all)))
  assert.deepEqual(walk(0, 1), [1, 3, 4, 5])
  assert.deepEqual(walk(4, 1), [5, 1, 3, 4], 'round the end')
  assert.deepEqual(walk(1, -1), [5, 4, 3, 1], 'round the start')
  assert.deepEqual(walk(5, 1, true), [6, 0, 1, 2], 'all of them')
  assert.equal(seek(['same', 'unstable'], 1), -1)
})

test('full width goes on over the files in their order, each picture once', () => {
  const pictures: Record<string, { path: string; name: string }[]> = {
    'src/Cart.tsx': [{ path: 'b.png', name: 'full' }, { path: 'a.png', name: 'empty' }],
    'src/Row.tsx': [{ path: 'a.png', name: 'empty' }, { path: 'c.png', name: 'one' }]
  }
  const files = ['a.png', 'logo.png', 'src/Row.tsx', 'notes.md', 'src/Cart.tsx'].map((path) => ({ path }))
  const round = roundOf(files, (path) => pictures[path], (path) => path.endsWith('.png'))
  assert.deepEqual(round.map((x) => [x.owner, x.shot.path, x.shot.name]), [
    ['logo.png', 'logo.png', ''], // a.png belongs to a UI file: it comes there
    ['src/Row.tsx', 'a.png', 'empty'], ['src/Row.tsx', 'c.png', 'one'], ['src/Cart.tsx', 'b.png', 'full']
  ])
})
