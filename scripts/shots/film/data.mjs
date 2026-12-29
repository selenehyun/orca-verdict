// One invented review that holds every feature of the film, so the film scrolls through one page.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseUnifiedDiff } from '../../../src/git.ts'

/** The hunks of two texts, as git writes them. */
export function hunks(was, now, context = 3) {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-hunks-'))
  try {
    writeFileSync(join(dir, 'a'), was); writeFileSync(join(dir, 'b'), now)
    let out = ''
    try { execFileSync('git', ['diff', '--no-index', '--no-color', `-U${context}`, 'a', 'b'], { cwd: dir, encoding: 'utf8' }) } catch (e) { if (e.status !== 1) throw e; out = e.stdout }
    return parseUnifiedDiff(out)[0].hunks
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
export const change = (path, was, now, context) => ({ path, ...(was ? now ? {} : { status: 'deleted' } : { status: 'added' }), hunks: hunks(was, now, context) })
const retry = `export async function withRetry<T>(task: () => Promise<T>, retries = 3) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await task()
    } catch (error) {
      if (attempt === retries) throw error
      await sleep(200 * 2 ** attempt)
    }
  }
}
`
const checkout = (now) => `import type { Cart } from './cart'
${now ? "import { withRetry } from './retry'\n" : ''}
export async function checkout(cart: Cart) {
${now ? "  track('checkout', cart.items[0].sku)\n" : ''}
  const order = await ${now ? "withRetry(() => api.post('/orders', cart))" : "api.post('/orders', cart)"}
  return order.id
}
`
const parcel = (steps) => `/** What a parcel costs to send, by its weight. */
export function shippingCost(grams: number, zone: Zone): number {
  const rate = RATES[zone]
  const steps = Math.ceil(grams / ${steps})
  return rate.base + steps * rate.perStep
}
`
const total = `
export function total(cart: Cart, zone: Zone): number {
  return discount(cart) + shippingCost(cart.grams, zone)
}
`
const price = (r) => `export function price(cart: Cart) {
  const net = subtotal(cart.items)
${r}
}
`
const card = (ship) => `export function OrderSummary({ order }: Props) {
  return <Card title="Order summary">
    <Row label={items(order)} value={order.net} />
    <Row label="Shipping" value={${ship}} />
    <Row label="Total" value={order.total} strong />
    <Button>Pay now</Button>
  </Card>
}
`
export const movedFiles = (path) => [
  change(path, `import { discount } from './discount'\n\n${parcel(500)}${total}`, `import { discount } from './discount'\nimport { shippingCost } from './shipping'\n${total}`, 40),
  change('src/shipping.ts', '', `import { RATES, type Zone } from './rates'\n\n${parcel(1000)}`)
]
export const pictureFiles = () => [
  change('src/ui/OrderSummary.tsx', card('order.shipping'), card("order.vip ? 'Free' : order.shipping"), 40),
  { path: 'src/ui/__image_snapshots__/order-summary-test-tsx-vip-1-snap.png', hunks: [], note: 'binary' }
]
let files
const demoFiles = () => [
  change('src/checkout.ts', checkout(false), checkout(true), 40),
  change('src/retry.ts', '', retry),
  ...movedFiles('src/total.ts'),
  change('src/price.ts', price('  return net * (1 + TAX_RATE)'), price('  return net * (1 + TAX_RATE) + shipping(cart)')),
  ...pictureFiles()
]
export const review = (more) => ({ title: 'Retry failed orders', files: structuredClone(files ??= demoFiles()), version: 4, status: 'open', findings: [], notes: [], repo: { base: 'main', head: 'a'.repeat(40), headSha: 'a'.repeat(40), mergeBase: 'b'.repeat(40) }, summary: 'Checkout now retries orders that fail.', ...more })
const f = (id, file, line, severity, title, message, skill) => ({ id, file, line, severity, title, message, thread: [], confidence: 'confirmed', skill })
export const findings = () => [
  f('empty', 'src/checkout.ts', 5, 'blocking', 'An empty cart crashes the checkout', 'items[0] is undefined when the cart is empty.', 'code-review'),
  f('twice', 'src/checkout.ts', 7, 'blocking', 'A slow reply can order twice', 'The order goes through, but the reply is late. withRetry sends it again.', 'code-review')
]
/** What review_attach_fix writes without a commit: the uncommitted diff of the file. */
export const fix = (at, read) => ({ base: '7d2f4e9'.padEnd(40, '0'), at, read, notes: [{ findingId: 'twice' }], hunks: [{ header: '@@ -7,2 +7,3 @@', lines: [
  { type: 'del', oldNo: 7, text: "  const order = await withRetry(() => api.post('/orders', cart))" }, { type: 'add', newNo: 7, text: "  const run = () => api.post('/orders', cart, { id: cart.id })" },
  { type: 'add', newNo: 8, text: '  const order = await withRetry(run)' }, { type: 'ctx', oldNo: 8, newNo: 9, text: '  return order.id' }] }] })
export const SKILLS = [
  { name: 'code-review', description: 'Finds bugs in the changed code.' }, { name: 'checkout-rules', description: "Our team's rules for payments." },
  { name: 'security-review', description: 'Looks for security holes.' }, { name: 'simplify', description: 'Finds code that can go.' }]
/** The code around the wrong finding: the type and the only caller say a cart here is never empty. */
export const code = {
  'src/checkout.ts': checkout(true), 'src/retry.ts': retry, 'src/api.ts': 'export const api = { post: async (path: string, body: unknown) => ({ id: path }) }\n',
  'src/cart.ts': `export type Item = { sku: string; price: number; qty: number }
export type Cart = {
  id: string
  /** At least one: the cart page stops an empty cart. */
  items: Item[]
}
`,
  'src/CartPage.tsx': `import { checkout } from './checkout'

export function CartPage({ cart }: Props) {
  if (cart.items.length === 0) return <EmptyCart />
  return <Button onClick={() => checkout(cart)}>Pay</Button>
}
` }
const at = (o, n, ...lines) => { let a = o, b = n; return [{ header: `@@ -${o} +${n} @@`, lines: lines.map((l) => ({ type: l[0] === '+' ? 'add' : 'del', text: l.slice(1), ...(l[0] === '+' ? {} : { oldNo: a++ }), ...(l[0] === '-' ? {} : { newNo: b++ }) })) }] }
const pull = (number, title) => ({ number, title, url: `https://github.com/acme/shop/pull/${number}` }), path = 'src/price.ts'
const commit = (sha, author, date, subject, n, hunks) => ({ sha: sha.padEnd(40, '0'), author, date, subject, path, hunks, pull: pull(n, subject) })
export const history = [
  commit('4c1e9b7', 'maya', '2026-12-02T09:12:00Z', 'Round once, on the invoice', 96, at(3, 3, '-  return Math.round(net * (1 + TAX_RATE))', '+  return net * (1 + TAX_RATE)')),
  commit('9d20f3a', 'leo', '2026-10-14T15:40:00Z', 'Read the tax rate from the settings', 71, at(3, 3, '-  return Math.round(net * 1.1)', '+  return Math.round(net * (1 + TAX_RATE))'))]
export const threads = [{ id: 't1', path, subjectType: 'LINE', line: 3, startLine: null, diffSide: 'RIGHT', startDiffSide: null, originalLine: 3, originalStartLine: null, isResolved: true, isOutdated: false, viewerCanReply: false, viewerCanResolve: false, viewerCanUnresolve: false,
  comments: [{ id: 'c1', author: 'leo', body: 'Rounding here and again on the invoice loses a cent on small carts. Can we round **once**?', createdAt: '2026-12-01T10:00:00Z', url: '', state: 'SUBMITTED', viewerCanUpdate: false, viewerCanDelete: false, diffHunk: '@@ -3,1 +3,1 @@\n-  return Math.round(net * (1 + TAX_RATE))\n+  return net * (1 + TAX_RATE)' }] }]
