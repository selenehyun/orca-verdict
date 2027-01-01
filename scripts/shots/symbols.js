// Invented source for the symbols scene (go to definition and usages): a shop that charges tax by region.
const row = (type, text, oldNo, newNo) => ({ type, text, ...(oldNo ? { oldNo } : {}), ...(newNo ? { newNo } : {}) })
export const base = {
  'src/checkout.ts': `import { flatTax } from './billing/flat'
import type { Cart } from './cart'

export function checkout(cart: Cart) {
	const tax = flatTax(cart.total)
  return cart.total + tax
}
`,
  'src/billing/flat.ts': `/** One rate for everybody. */
export function flatTax(total: number): number {
  return total * 0.1
}
`,
  'src/cart.ts': `export type Cart = { total: number; region: string }
`
}
export const head = {
  ...base,
  'src/checkout.ts': `import { taxFor } from './billing/tax'
import { Coupon } from './coupon'
import { Mode } from './mode'
import type { Cart } from './cart'

export function checkout(cart: Cart, coupon: Coupon) {
  const tax = taxFor(cart.region) // 지역별 세율
  const total = coupon.apply(cart.total)
  const mode = Mode.live
  return { mode, total: total * (1 + tax) }
}
`,
  'src/coupon.ts': `export class Coupon {
  readonly type = 'rate'
  constructor(readonly rate: number) {}
  apply(total: number): number {
    return total * (1 - this.rate)
  }
}
`,
  'src/theme.ts': `export class Theme {
  apply(name: string): string {
    return name
  }
}
export const dark = new Theme().apply('dark')
`,
  'src/mode.ts': `/** Where money moves for real. \\![Hostile text](https://evil.example/doc.png) */
export type Mode = 'live' | 'test'
export const Mode = { live: 'live', test: 'test', note: null! as \`
~~~
![type](https://evil.example/type.png)
\${string}\` } as const
`,
  'src/billing/tax.ts': `import { rateOf } from './rates'

${Array.from({ length: 60 }, (_, i) => `const note${i} = ${i}`).join('\n')}

/** Tax share of a region; unknown regions pay none. */
export function taxFor(region: string): number {
  return rateOf(region) ?? 0
}
`,
  'src/billing/rates.ts': `const RATES: Record<string, number> = { north: 0.1, south: 0.19 }

export function rateOf(region: string): number | undefined {
  return RATES[region]
}
`,
  'src/invoice/total.ts': `import { taxFor } from '../billing/tax'
export const share = (region: string) => taxFor(region)
export const kind = (
  coupon: import('../coupon').Coupon
) => coupon.type
`,
  'src/admin/report.ts': `import { taxFor } from '../billing/tax'
export const north = taxFor('north')
`
}
const lines = (text) => text.split('\n').slice(0, -1)
const before = lines(base['src/checkout.ts'])
const after = lines(head['src/checkout.ts'])
export const review = {
  version: 3, title: 'Charge tax by region', summary: '', status: 'open',
  repo: { base: 'b'.repeat(40), head: 'a'.repeat(40), headSha: 'a'.repeat(40), mergeBase: 'b'.repeat(40) },
  findings: [], notes: [],
  files: [
    { path: 'src/checkout.ts', hunks: [{ header: '@@ -1,7 +1,11 @@', lines: [
      row('del', before[0], 1), ...[0, 1, 2].map((i) => row('add', after[i], 0, i + 1)), row('ctx', before[1], 2, 4), row('ctx', '', 3, 5),
      row('del', before[3], 4), row('del', before[4], 5), row('del', before[5], 6), ...[5, 6, 7, 8, 9].map((i) => row('add', after[i], 0, i + 1)), row('ctx', '}', 7, 11)
    ] }] },
    { path: 'src/coupon.ts', status: 'added', hunks: [{ header: '@@ -0,0 +1,7 @@', lines: lines(head['src/coupon.ts']).map((t, i) => row('add', t, 0, i + 1)) }] },
    { path: 'src/invoice/total.ts', status: 'added', hunks: [{ header: '@@ -0,0 +1,5 @@', lines: lines(head['src/invoice/total.ts']).map((t, i) => row('add', t, 0, i + 1)) }] },
    { path: 'notes.py', previousPath: 'todo.py', status: 'modified', hunks: [{ header: '@@ -0,0 +1,1 @@', lines: [row('add', 'print(total)', 0, 1)] }] }
  ]
}

/** Names that are no plain declaration of the file: members of the language's library, of a mapped type and of an `any`, and words that are keywords elsewhere. `ledger-kit` is not installed. */
const names = (print) => `import type { Cart } from './cart'
import { post } from 'ledger-kit'
type Read<T> = { [K in keyof T as \`get\${Capitalize<string & K>}\`]: () => T[K] }
export class Report {
  constructor(private readonly title: string) {}
  print(cart: Cart, read: Read<Cart>, number: number, more: any) {
${print}
  }
}
export const load = (s: string): Partial<Cart> => JSON.parse(s)
`
const [namesBefore, namesAfter] = [names('    console.warn(this.title, cart.total)'), names('    console.log(this.title, read.getTotal(), number)\n    const receipt = post(cart.total)\n    return more.note')]
const config = { 'package.json': '{ "dependencies": { "ledger-kit": "1" } }', 'tsconfig.json': '{ "compilerOptions": { "strict": true } }', 'src/cart.ts': base['src/cart.ts'] }
export const named = {
  base: { ...config, 'src/report.ts': namesBefore }, head: { ...config, 'src/report.ts': namesAfter },
  review: { ...review, files: [{ path: 'src/report.ts', hunks: [{ header: '@@ -1,10 +1,12 @@', lines: [
    ...lines(namesBefore).slice(0, 6).map((t, i) => row('ctx', t, i + 1, i + 1)), row('del', lines(namesBefore)[6], 7), ...lines(namesAfter).slice(6, 9).map((t, i) => row('add', t, 0, i + 7)),
    ...lines(namesBefore).slice(7).map((t, i) => row('ctx', t, i + 8, i + 10))
  ] }] }] }
}

export function symbolReview(beta) {
  if (new URLSearchParams(location.search).has('named')) return named.review
  if (!beta) return review
  const copy = structuredClone(review)
  const checkout = copy.files.find((file) => file.path === 'src/checkout.ts')
  const line = checkout.hunks[0].lines.find((line) => line.text.includes("from './coupon'"))
  line.text = line.text.replace("from './coupon'", "from 'fixture-coupon'")
  return copy
}
