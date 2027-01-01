import '../register.mjs'
import { sameForm } from '../../../../src/forms.mjs'
import { Finder } from '../../../../src/symbols-thread.mjs'
import ts from '../../../../vendor/typescript/typescript.cjs'
import { readFileSync } from 'node:fs'
import { REVIEW_EXT } from '../../../../src/build.mjs'
import { orderImages } from '../order-images.mjs'
const { change, movedFiles, pictureFiles, history, threads } = await import('../data.mjs')
const review = (title, files, more = {}) => ({ version: 4, title, files, findings: [], notes: [], status: 'open',
  repo: { head: 'a'.repeat(40), headSha: 'a'.repeat(40), base: 'b'.repeat(40), mergeBase: 'b'.repeat(40) }, ...more })

const file = (path) => `[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}')`
/** The row of code with that text, for an edge of a piece. */
const row = (text, which = 0) => `[...document.querySelectorAll('.view-line')].filter((e) => e.checkVisibility() && e.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)})).at(${which})`
const openAll = async (p, { until, press }) => { await press(`document.querySelector('[data-anchor="tab.files"]')`); await until(`document.querySelector('.view-line')`) }

/** What the worker says of the lines it was asked about. */
const proved = async (p, t, was, now) => {
  await t.until('window.__asked.length')
  for (const [i, { now: { path }, spans }] of (await p.ev('__asked.map((x) => x.input)')).entries()) await p.ev(`__asked[${i}].done(${JSON.stringify({ same: sameForm(() => ts, path, was, now, spans) })})`)
  await t.until(`document.querySelector('.form-why')?.textContent.startsWith('Only')`)
}

/* 3 */
const cartFile = (total) => `export function checkout(cart: Cart) {
  const net = subtotal(cart.items)
${total}
}
`
const path = 'src/checkout.ts'
const HISTORY = () => {
  const rows = history.map((x) => ({ ...x, path }))
  rows.push({ sha: '1b77c05'.padEnd(40, '0'), author: 'maya', date: '2026-06-18T11:05:00Z', subject: 'Add checkout', path,
    hunks: [{ header: '@@ -0 +3 @@', lines: [{ type: 'add', text: '  return Math.round(net * 1.1)', newNo: 3 }] }],
    pull: { number: 12, title: 'Add checkout', url: 'https://github.com/acme/shop/pull/12' } })
  return `window.__extra = () => ({
  'history.find': async (input) => ({ rows: ${JSON.stringify(rows)} }),
  'history.line': async () => ({ row: ${JSON.stringify(rows[0])} }),
  'history.patch': async () => ({ path: '${path}', on: [3], hunks: [] }),
  'history.threads': async (input) => ({ threads: input.number === 96 ? ${JSON.stringify(threads.map((x) => ({ ...x, path })))} : [] })
});`
}

const shop = {
  'src/cart.ts': `export type Item = { sku: string; price: number; qty: number }
export type Cart = { items: Item[]; region: string }
`,
  'src/tax.ts': `const RATES: Record<string, number> = { north: 0.1, south: 0.19 }

/**
 * The tax share of a region. Unknown regions pay none.
 * @param region where the parcel goes
 */
export function taxFor(region: string): number {
  return RATES[region] ?? 0
}
`,
  'src/checkout.ts': `import type { Cart } from './cart'
import { subtotal } from './subtotal'
import { taxFor } from './tax'

export function checkout(cart: Cart): number {
  const net = subtotal(cart.items)
  const tax = net * taxFor(cart.region)
  return net + tax
}

export function isFree(cart: Cart): boolean {
  return checkout(cart) === 0
}
`,
  'src/subtotal.ts': `import type { Item } from './cart'
export const subtotal = (items: Item[]) => items.reduce((sum, item) => sum + item.price * item.qty, 0)
`
}
const flat = shop['src/checkout.ts'].replace("import { taxFor } from './tax'\n", '').replace('net * taxFor(cart.region)', 'net * 0.1')
const finder = () => new Finder({ tree: async () => Object.keys(shop), read: async (paths) => paths.map((p) => shop[p]), grep: async (names) => Object.keys(shop).filter((p) => names.some((n) => shop[p].includes(n))) }, { types: true })

/** The type of what the pointer rests on, from the real finder. */
const typed = async (p, t) => {
  await t.until(`window.__asked.some((a) => a.input.want === 'type')`)
  const i = await p.ev(`__asked.findIndex((a) => a.input.want === 'type')`)
  const answer = await finder().type(await p.ev(`__asked[${i}].input.spot`))
  await p.ev(`__asked[${i}].done(${JSON.stringify(answer)})`)
  await t.until(`[...document.querySelectorAll('.monaco-hover')].some((x) => x.innerText.includes('Unknown regions'))`)
}

// A recorded sample pull request with the thread list closed.
const read = (name) => JSON.parse(readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8'))
const pr = () => read('readme-pr' + REVIEW_EXT)
const quietRec = () => {
  const rec = read('readme-pr.rec.json')
  return { ...rec, pr: { ...rec.pr, pending: undefined }, threads: [], viewed: { 'src/cart.ts': 'UNVIEWED' } }
}
const ANSWERS = `window.__asked = []; window.__extra = () => ({
  'agent.attach': async () => ({ workspace: { id: 'ws1', name: 'shop' }, agent: { terminalId: 't1', agent: 'claude', state: 'done' } }),
  'agent.ask': async (input) => (window.__asked.push(input), { path: 'live', agent: 'claude', terminalId: 't1', workspace: { id: 'ws1', name: 'shop' } })
});`
const soldFile = (code) => `export type Item = { sku: string; price: number; qty: number }

export function subtotal(items: Item[]): number {
${code}
}

export function count(items: Item[]): number {
  return items.reduce((n, item) => n + item.qty, 0)
}
`
const QUESTION = 'Can a quantity be below zero?'
/** From the start of the first new line to the end of the second one. */
const sold = async (t) => { const a = await t.word('const sold', 'const'), b = await t.word('return sold.reduce', '0'); return [[a[2] + 1, a[1]], [b[3] + 60, b[1]]] }
const answer = async (p, t) => {
  await p.ev(`__handlers['ask.replies'] = async ({ ids }) => ({ replies: Object.fromEntries(ids.map((id) => [id, { text: 'Only from a broken import. Refunds are lines of their own, with a price below zero.', at: '', agentId: 'claude' }])) }), 1`)
  await t.until(`document.querySelector('.gh-asked')?.innerText.includes('broken import')`)
}
const said3 = (id, line, title, summary, message, quote, ref) => ({ id, file: 'REVIEW.md', line, severity: 'minor', title, summary, message, basis: { kind: 'scenario', quote, ref }, thread: [] })
export const seeds = {
  moved: { title: ['See what only moved.', 'Moved code turns blue. Only the lines that changed stay red and green.'], review: () => review('Move shipping out of the checkout', movedFiles(path)) },
  formatting: { title: ['Skip what a formatter did.', 'Formatting folds into one row. The real change stays open.'], init: `window.__asked = []; window.__extra = () => ({ 'forms.prove': (input) => new Promise((done) => __asked.push({ input, done })) });` },
  history: { title: ['See how a line came to be.', 'Every commit that changed it, and what reviewers said about it.'],
    review: () => review('Add shipping to the total', [change(path, cartFile('  return net * (1 + TAX_RATE)'), cartFile('  return net * (1 + TAX_RATE) + shipping(cart)'))]),
    init: HISTORY
  },
  hover: { title: ['See what a name is.', 'Rest the pointer on it: its type and doc comment, right in the diff.'],
    review: () => review('Charge tax by region', [change(path, flat, shop[path])]),
    init: `window.__asked = []; window.__extra = () => ({ 'symbols.find': (input) => new Promise((done) => __asked.push({ input, done })) });`
  },
  pictures: { title: ['See the change, not only the code.', 'Original and modified, side by side. What changed is outlined.'],
    review: () => review('Free shipping for VIP customers', pictureFiles(),
      { repo: { base: 'main', head: 'a'.repeat(40), headSha: 'a'.repeat(40), mergeBase: 'b'.repeat(40) } }),
    prepare: async (browser, theme) => {
      const data = await orderImages(browser, theme, 2)
      return `window.__extra = () => ({ 'file.picture': async ({ ref }) => ({ data: ${JSON.stringify(data)}[/^(b|main)/.test(ref) ? 0 : 1] }) });`
    }
  },
  ask: { title: ['Ask about the code you see.', 'Select lines or take the whole file. The answer opens right there.'],
    review: () => ({ ...pr(), files: [change('src/cart.ts', soldFile('  return items.reduce((sum, item) => sum + item.price * item.qty, 0)'), soldFile("  const sold = items.filter((item) => item.qty > 0)\n  return sold.reduce((sum, item) => sum + item.price * item.qty, 0)"), 40)] }),
    rec: quietRec, init: ANSWERS
  },
  'review-md': { title: ['No REVIEW.md yet?', 'Your agent drafts one from the code and past reviews.'], review: pr, rec: quietRec }
}
export { change, review, row, file, openAll, proved, typed, answer, sold, QUESTION, said3 }
