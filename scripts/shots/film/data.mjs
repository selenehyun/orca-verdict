// Shared sample diffs and line history for the README films.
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
const at = (o, n, ...lines) => { let a = o, b = n; return [{ header: `@@ -${o} +${n} @@`, lines: lines.map((l) => ({ type: l[0] === '+' ? 'add' : 'del', text: l.slice(1), ...(l[0] === '+' ? {} : { oldNo: a++ }), ...(l[0] === '-' ? {} : { newNo: b++ }) })) }] }
const pull = (number, title) => ({ number, title, url: `https://github.com/acme/shop/pull/${number}` }), path = 'src/price.ts'
const commit = (sha, author, date, subject, n, hunks) => ({ sha: sha.padEnd(40, '0'), author, date, subject, path, hunks, pull: pull(n, subject) })
export const history = [
  commit('4c1e9b7', 'maya', '2026-12-02T09:12:00Z', 'Round once, on the invoice', 96, at(3, 3, '-  return Math.round(net * (1 + TAX_RATE))', '+  return net * (1 + TAX_RATE)')),
  commit('9d20f3a', 'leo', '2026-10-14T15:40:00Z', 'Read the tax rate from the settings', 71, at(3, 3, '-  return Math.round(net * 1.1)', '+  return Math.round(net * (1 + TAX_RATE))'))]
export const threads = [{ id: 't1', path, subjectType: 'LINE', line: 3, startLine: null, diffSide: 'RIGHT', startDiffSide: null, originalLine: 3, originalStartLine: null, isResolved: true, isOutdated: false, viewerCanReply: false, viewerCanResolve: false, viewerCanUnresolve: false,
  comments: [{ id: 'c1', author: 'leo', body: 'Rounding here and again on the invoice loses a cent on small carts. Can we round **once**?', createdAt: '2026-12-01T10:00:00Z', url: '', state: 'SUBMITTED', viewerCanUpdate: false, viewerCanDelete: false, diffHunk: '@@ -3,1 +3,1 @@\n-  return Math.round(net * (1 + TAX_RATE))\n+  return net * (1 + TAX_RATE)' }] }]
