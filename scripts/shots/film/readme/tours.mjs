import { answer, change, file, openAll, proved, QUESTION, review, row, said3, sold, typed } from './seeds.mjs'

const W = 1060, H = 559
const SCREEN = { w: W, h: H, view: async () => [0, 0, W], start: [.62, .8] }
const el = (s) => `document.querySelector('${s}')`
/** The middle of what one or more elements take, on screen. */
const mid = (p, ...list) => p.ev(`(() => { const r = [${list.join(', ')}].map((e) => e.getBoundingClientRect()); const x = Math.min(...r.map((b) => b.left)), y = Math.min(...r.map((b) => b.top)); return [(x + Math.max(...r.map((b) => b.right))) / 2, (y + Math.max(...r.map((b) => b.bottom))) / 2] })()`)

/** A file a formatter went over, with one real change in the middle of it. */
const noisyWas = `import { mail } from "./mail"
import { money } from "./money"

export async function sendInvoice(invoice: Invoice) {
  const body = render(invoice, { locale: 'en', tax: true })
  await mail.send(invoice.email, body)
}

export function reminder(invoice: Invoice) {
  const days = daysLate(invoice.dueDate)
  if (days > 14) return 'final'
  return days > 0 ? 'first' : 'none'
}

export function subject(invoice: Invoice) {
  return "Invoice " + invoice.number
}
`
const noisyNow = noisyWas.replace("render(invoice, { locale: 'en', tax: true })", "render(invoice, {\n    locale: 'en',\n    tax: true,\n  });").replaceAll('"', "'").replace('days > 14', 'days > 7')
/** A name, its definition and its uses in two short files. */
const short = {
  was: `import { subtotal } from './subtotal'

export function checkout(cart: Cart): number {
  const net = subtotal(cart.items)
  return net + net * 0.1
}

export function taxOnly(cart: Cart): number {
  return subtotal(cart.items) * 0.1
}
`,
  tax: `export function taxFor(region: string): number {
  return RATES[region] ?? 0
}
`
}
short.now = short.was.replace("import", "import { taxFor } from './tax'\nimport").replaceAll('* 0.1', '* taxFor(cart.region)')
/** The proposal an agent wrote: a new REVIEW.md, each entry with its evidence. */
const written = `# Reviewing this repository

## Read first
- \`src/checkout/\`: it decides what people pay.

## Skim
- \`src/ui/icons/\`: generated.

## Ask
- Is every amount in cents until the invoice?
`
const draft = () => review('REVIEW.md for acme/shop', [change('REVIEW.md', '', written)], { findings: [
  { ...said3('first', 4, 'Read the checkout first', 'It decides what people pay.', 'Seven of the last ten fixes changed it.', 'Every refund bug started in checkout.', 'https://github.com/acme/shop/pull/84'), severity: 'minor' },
  said3('money', 10, 'Ask whether amounts stay in cents', 'Is every amount in cents until the invoice?', 'You asked this in three pull requests: #71, #96 and #112.', 'Please keep cents here. Rounding twice loses one.', 'https://github.com/acme/shop/pull/96')] })

export const tours = {
  moved: { ...SCREEN, as: 'moved',
    before: async (p, t) => { await openAll(p, t); await t.until(`document.querySelectorAll('.moved-title').length >= 2`) },
    steps: async (p, t, r) => {
      const go = `${file('src/checkout.ts')}.querySelector('.moved-title .btn, .moved-title button:last-of-type')`
      r.hold(1100)
      r.look(await mid(p, `${file('src/checkout.ts')}.querySelector('.moved-title')`, row('return rate.base')), 720, 750)
      r.hold(1300)
      await r.glide(await t.middle(go)); await r.tap(() => t.until(`(() => {
        const target = ${file('src/shipping.ts')}?.querySelector('.moved-title')
        const box = target?.getBoundingClientRect()
        return box && target.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
      })()`, 'moved code at its new place'))
      r.hold(500)
      r.look(await mid(p, `${file('src/shipping.ts')}.querySelector('.moved-title')`, row('return rate.base', -1)), 720, 600)
      r.hold(2400, true)
      r.look(undefined, undefined, 750)
    } },

  formatting: { ...SCREEN, as: 'formatting', review: () => review('Remind sooner', [change('src/invoice.ts', noisyWas, noisyNow, 40)]),
    before: async (p, t) => { await openAll(p, t); await proved(p, t, noisyWas, noisyNow) },
    steps: async (p, t, r) => {
      r.hold(1000)
      r.look(await mid(p, row('export async function sendInvoice'), row('return days > 0')), 640)
      r.hold(1700, true)
      await r.glide(await t.middle(`[...document.querySelectorAll('.form-row .form-why')].find((e) => e.textContent.includes('line breaks'))`)); await r.tap(() => t.until(row('tax: true,')))
      r.hold(2600)
      r.look()
    } },

  history: { ...SCREEN, as: 'line-history', anchor: row('+ shipping(cart)'),
    before: openAll,
    steps: async (p, t, r) => {
      const a = await t.word('shipping(cart)', 'return'), b = await t.word('shipping(cart)', 'cart'), clock = el('.gh-sel [aria-keyshortcuts="T"]')
      const from = [a[2] + 1, a[1]], to = [b[3] + 6, b[1]]
      r.hold(900)
      r.look([a[0] + 250, a[1] + 90], 660)
      await r.glide(from, 400)
      await t.mouse('mousePressed', from)
      await r.drag(to, 8, 560); await t.mouse('mouseReleased', to)
      await t.until(clock); await r.snap(); r.hold(300)
      await r.glide(await t.middle(clock), 400); r.hold(300)
      await r.tap(() => t.until(`document.querySelectorAll('.line-history .lh-commit').length === 3`))
      r.hold(1300)
      await r.glide(await t.middle(el('.line-history .lh-of [aria-expanded]')), 480); await r.tap(() => t.until(el('.line-history .gh-c')))
      r.hold(2200, true)
      r.look()
    } },

  hover: { ...SCREEN, as: 'type',
    before: openAll,
    steps: async (p, t, r) => {
      const name = await t.word('taxFor(cart.region)', 'taxFor')
      r.hold(1000)
      r.look([name[0] + 60, name[1] - 40], 560)
      r.hold(300)
      await r.glide(name); await typed(p, t); r.hold(300); await r.snap()
      r.hold(3000, true)
      r.look()
    } },

  pictures: { ...SCREEN, as: 'screens',
    before: openAll,
    steps: async (p, t, r) => {
      const go = (view) => t.middle(el(`[data-anchor^="screens.${view}"]`)), button = el('[data-anchor^="screens:"]')
      r.hold(700)
      await r.glide(await t.middle(button), 560); await r.tap(() => t.until(`document.querySelectorAll('.screens')[0]?.querySelectorAll('img').length === 2 && ${el('.screens')}.innerText.includes('changed area')`))
      r.hold(500)
      const [sx, sy] = await mid(p, el('.screens')); r.look([sx, sy - 24], 720, 700)
      r.hold(900)
      await r.glide(await go('swipe'), 400); await r.tap(() => t.until(el('.swipe input')))
      const [x, y, w] = await p.ev(`(() => { const b = ${el('.swipe input')}.getBoundingClientRect(); return [b.x, b.y + b.height / 2, b.width] })()`)
      await r.glide([x + w / 2, y], 400)
      await t.mouse('mousePressed', [x + w / 2, y])
      for (const [end, steps, ms] of [[.2, 7, 480], [.8, 11, 800]]) {
        await r.drag([x + w * end, y], steps, ms, () => t.until(`(() => {
          const line = ${el('.swipe-ornament')}, b = line.getBoundingClientRect()
          const style = getComputedStyle(line, '::before'), at = parseFloat(style.left) + parseFloat(style.width) / 2
          if (!(Math.abs(at / b.width - ${end}) < .08)) return false
          const images = line.parentElement.children, frame = line.closest('.screens-shot').getBoundingClientRect()
          const top = Math.max(b.top, frame.top, 0), bottom = Math.min(b.bottom, frame.bottom, innerHeight)
          return [top + 2, (top + bottom) / 2, bottom - 2].every((y) => [-2, 2].every((dx, i) => {
            const hits = document.elementsFromPoint(b.x + at + dx, y)
            return hits.includes(images[i]) && !hits.includes(images[1 - i])
          }))
        })()`, `Image split line and clipped edges differ at ${end * 100}%`))
      }
      await t.mouse('mouseReleased', [x + w * .8, y])
      await r.glide(await go('changes'), 400); await r.tap(() => t.until(el('.screens-area')))
      r.hold(1600, true)
      r.look()
    } },

  ask: { ...SCREEN, as: 'ask-code', anchor: row('export function subtotal'),
    before: openAll,
    steps: async (p, t, r) => {
      const [a, b] = await sold(t), button = el('.gh-sel [aria-keyshortcuts="?"]')
      r.hold(800)
      r.look([a[0] + 290, a[1] + 60], 660)
      await r.glide(a, 400)
      for (const type of ['mousePressed', 'mouseReleased']) await t.mouse(type, a)
      await new Promise((go) => setTimeout(go, 600))
      await t.mouse('mousePressed', a)
      await r.drag(b, 8, 560); await t.mouse('mouseReleased', b)
      await t.until(button); await r.snap(); r.hold(200)
      await r.glide(await t.middle(button), 400); await r.tap(() => t.until(`document.activeElement.matches('.gh-compose textarea')`))
      for (const part of QUESTION.match(/.{1,4}/g)) { await t.type(part); await r.snap(false); r.hold(80) }
      const send = `[...document.querySelectorAll('.gh-compose button')].find((b) => b.textContent.startsWith('Ask'))`
      await r.glide(await t.middle(send), 400); await r.tap(() => t.until('window.__asked.length'))
      await answer(p, t); await r.snap()
      r.hold(2500, true)
      r.look()
    } },

  'review-md': { ...SCREEN, as: 'review-md',
    query: '&persist=1&start=1',
    init: () => `if (location.search.includes('start')) sessionStorage.setItem('rules-answer', ${JSON.stringify(JSON.stringify({ hash: '', rules: [], draftable: true }))}); else sessionStorage['review-document'] = ${JSON.stringify(JSON.stringify(draft()))};
      window.__extra = () => ({ 'skills.draftReviewMd': async () => (window.__draftRequested = true, { workspace: 'review-md' }), 'skills.draftSeen': async () => (window.__seen = true, { ok: true }) });`,
    before: async (p, t) => { await openAll(p, t); await t.until(el('.invite .skills-foot button, .plist .skills-md button')) },
    steps: async (p, t, r) => {
      const box = el('.invite'), said = (answer) => p.ev(`(sessionStorage.setItem('draft-answer', ${JSON.stringify(JSON.stringify(answer))}), window.__pon['skills.draftChanged'].forEach((f) => f({})), 1)`)
      const kept = { project: 'shop', terminalId: 't-draft' }
      r.hold(600)
      r.look(await mid(p, box), 560, 700)
      r.hold(1000, true)
      await r.glide(await t.middle(`[...document.querySelectorAll('.invite button')].find((b) => b.textContent === 'Draft REVIEW.md')`), 480)
      await r.tap(async () => { await t.until('window.__draftRequested', 'Draft REVIEW.md request'); await said({ draft: { ...kept, kind: 'writing' } }); await t.until(`${box}?.innerText.includes('working on REVIEW.md')`) })
      r.hold(600)
      await said({ draft: { ...kept, kind: 'ready' }, notice: { project: 'shop' } }); await t.until(el('.draft-ready')); await r.snap()
      r.look(await mid(p, el('.draft-ready')), 660, 600); r.hold(400)
      await r.glide(await t.middle(el('.draft-ready .btn')), 480)
      await r.tap(async () => {
        await t.until('window.__seen')
        await p.ev(`sessionStorage.removeItem('draft-answer')`)
        // Orca opens the proposal in a tab of its own: here the same page takes its file.
        await p.go((await p.ev('location.pathname + location.search')).replace('&start=1', '').replace('gh=remote', 'gh='))
        await t.until(`!location.search.includes('start') && document.querySelector('.chip, .card, [data-anchor^="finding."]')`)
        await p.ev(`document.querySelector('[data-anchor="chip.money"], [data-anchor="finding.money"], #card-money')?.click()`)
        await t.until(el('article#card-money'))
      })
      r.hold(200)
      r.look(await mid(p, el('article.card')), 700, 600)
      r.hold(2100)
      r.look(undefined, undefined, 650)
    } },

  usages: { ...SCREEN, as: 'usages', title: ['Follow a name through the code.', 'Its definition and its usages, without leaving the diff.'], level: 'active', director: 'on',
    review: () => review('Charge tax by region', [change('src/tax.ts', '', short.tax), change('src/total.ts', short.was, short.now, 40)]),
    init: `window.__extra = () => ({ 'director.plan': async (i) => ({ cues: i.selectionId ? [{ form: 'label', text: 'The share of tax for a region. A region it does not know pays none.' }] : [], dropped: [], source: 'director', ms: 1 }) });`,
    before: openAll,
    steps: async (p, t, r) => {
      const name = await t.word('taxFor(cart.region)', 'taxFor')
      r.hold(900)
      r.look(await mid(p, row('export function taxFor'), row('* taxFor(cart.region)', 1)), 780)
      await r.glide(name, 560); r.hold(200)
      await r.tap(() => t.until(`document.querySelectorAll('.ac-use').length > 1`, 'highlighted usages'), 2)
      r.hold(3000, true)
      r.look()
    } }
}
