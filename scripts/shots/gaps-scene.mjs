// The lines a diff skips, opened by the edges and the button of the `@@` row (PERSIST=1 node scripts/shots/real.mjs off sample unified|split gaps, and GH=remote with quiet sandbox-pr1 for a
// pull request without a checkout: while it loads, and what it takes no comment on): invented code. src/checkout.ts skips 8 lines before its first hunk, then 3, then 53, with a line more on the new
// side from the second hunk on; docs/notes.txt is below the screen, where the colours of the code do not read it yet.
// With kept behind it (GH=remote): what stands on the row, and a text being written in a card, over a drag.
// With card behind it: an edge dragged over cards uncovers them by the pixel, and a release leaves them whole.
// With late behind it: what Monaco's comparisons do in an order set by hand, and a drag that begins too early or ends too soon. There the last line on show is an empty one.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const steps = ['reserve', 'charge', 'receipt', 'ship', 'thank', 'close']
const checkout = `import { post } from './http'
import { ratesFor } from './rates'
import { log } from './log'
import type { Cart, Order } from './types'

const RETRIES = 2
const PAUSE = 200

/** Turns a cart into a paid order. */
export async function checkout(id: string, currency: string) {
  const cart = await loadCart(id)
  const total = cart.items.reduce(sum, 0)
  if (!total) return empty(cart)
  const rate = await ratesFor(currency)
  const tax = total * rate.tax
  const shipping = shippingOf(cart, rate)
  const coupon = cart.coupon ?? none
  log('checkout', cart.id)
  log('total', total)
  log('tax', tax)
  const order = await createOrder(cart)
  return pay(order, total)
}
${steps.map((name) => `
/** One step after the payment, tried again when it fails. */
export async function ${name}(order: Order) {
  for (let i = 0; i <= RETRIES; i++) {
    const done = await post('/${name}', { order: order.id })
    if (done.ok) return done
    log('${name} again', i)
  }
  throw new Error('${name}')
}`).join('\n')}

export const all = [${steps.join(', ')}]
export const last = 'close'
`.split('\n')
const limits = Array.from({ length: 34 }, (_, i) => `Limit ${i + 1}: ${(i + 1) * 100} orders an hour`)
const edits = { 'src/checkout.ts': { 12: ['  const total = sumOf(cart.items, currency)'], 22: ['  const paid = await pay(order, total + tax)', '  return paid'], 82: ["  throw new Error('close failed')"] }, 'docs/limits.txt': Object.fromEntries([2, 11, 20, 29].map((no) => [no, [`Limit ${no}: ${no * 125} orders an hour`]])), 'docs/notes.txt': { 2: ['Note two'], 20: ['Note twenty'], 36: ['Note thirty-six'] } }

/** The new text and the hunks of some lines replaced, with three lines around each as they are. */
function change(path, base, changes = edits[path]) {
  const head = []
  const hunks = []
  let end = 0
  base.forEach((text, i) => {
    const no = i + 1
    const now = changes[no]
    if (Object.keys(changes).some((at) => Math.abs(at - no) <= 3)) {
      if (no !== end + 1 || !hunks.length) hunks.push({ lines: [] })
      end = no
      hunks.at(-1).lines.push(...(now ? [{ type: 'del', oldNo: no, text }, ...now.map((line, k) => ({ type: 'add', newNo: head.length + 1 + k, text: line }))] : [{ type: 'ctx', oldNo: no, newNo: head.length + 1, text }]))
    }
    head.push(...(now ?? [text]))
  })
  for (const hunk of hunks) {
    const [was, is] = ['oldNo', 'newNo'].map((side) => hunk.lines.filter((l) => l[side]))
    hunk.header = `@@ -${was[0].oldNo},${was.length} +${is[0].newNo},${is.length} @@`
  }
  return { file: { path, status: 'modified', hunks }, base: base.join('\n'), head: head.join('\n') }
}
const files = [change('src/checkout.ts', checkout), change('docs/limits.txt', limits), change('docs/notes.txt', Array.from({ length: 40 }, (_, i) => `Note ${i + 1}${i === 8 ? ' is long, and says at some length what the others leave out'.repeat(3) : ''}`))]

const told = { kind: 'pre-existing', severity: 'warning', thread: [] }
const CARDS = [
  { ...told, id: 'tall', file: 'src/checkout.ts', line: 29, title: '실패한 결제를 설명하지 않습니다', message: ['예약이 끝나면 결과만 돌려주고, 몇 번 만에 됐는지는 남기지 않습니다.', '다시 시도한 횟수를 함께 돌려주면 느린 예약을 찾을 수 있습니다.', '호출하는 쪽은 지금 성공과 실패만 구분합니다.'].join('\n\n') },
  { ...told, id: 'second', file: 'src/checkout.ts', line: 29, title: '예약 결과를 확인하지 않습니다', message: '두 번째 지적입니다.' },
  { ...told, id: 'range', file: 'src/checkout.ts', line: 33, endLine: 36, title: '마지막 오류를 잃습니다', message: '네 줄에 걸친 지적입니다.' },
  { ...told, id: 'low', file: 'src/checkout.ts', line: 77, title: '종료 단계도 같습니다', message: '아래쪽 가장자리에서 여는 줄입니다.' },
]

/** The review the page opens with, and what the worker reads of its files. */
export function seed(github, late) {
  const [blank, card] = ['blank', 'card'].map((x) => process.argv[6] === x)
  const shown = late || blank ? structuredClone(files) : files
  if (blank) shown[0] = change('src/checkout.ts', checkout, { 11: ['  const cart = await findCart(id)'], 22: edits['src/checkout.ts'][22], 82: edits['src/checkout.ts'][82] })
  if (late) for (const text of ['base', 'head']) shown[2][text] = shown[2][text].replace(/^Note 39$/m, '')
  if (late) shown[2].file.hunks.at(-1).lines.at(-1).text = ''
  const review = { version: 3, title: 'Charge the tax with the order', summary: '', status: 'open', files: shown.map((x) => x.file), findings: late ? [{ id: 'f', file: 'src/checkout.ts', line: 82, kind: 'pre-existing', severity: 'warning', title: 'Nothing tells why it failed', message: 'Seeded.', thread: [] }] : card ? CARDS : [], notes: [], ...(github
    ? { github: { url: 'https://github.com/selenehyun/verdict-sandbox/pull/1', owner: 'selenehyun', repo: 'verdict-sandbox', number: 1, headSha: 'b2b6a19efede89fc0a0c473b46cc38c4828a4d1b', baseSha: 'be5bdf9b0471079676c50ed16a21e412bd9c4fe4' } }
    : { repo: { base: 'b'.repeat(40), head: 'a'.repeat(40), headSha: 'a'.repeat(40), mergeBase: 'b'.repeat(40) } }) }
  return `${github ? `sessionStorage.setItem('seed', '{"hold":true}')` : ''}
  { // Monaco compares in a worker: while __held is a list, its answers wait there for the scene to call them
    const own = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage'), send = Worker.prototype.postMessage, asked = new Set()
    Worker.prototype.postMessage = function (x, ...more) { if (x.method === '$computeDiff' || x.args?.[0] === '$computeDiff') asked.add(x.req); return send.call(this, x, ...more) }
    Object.defineProperty(Worker.prototype, 'onmessage', { ...own, set(f) { own.set.call(this, (e) => (asked.delete(e.data.seq) && window.__held ? void __held.push(() => f(e)) : f(e))) } })
  }
  sessionStorage.setItem('review-document', ${JSON.stringify(JSON.stringify(review))})
  window.__texts = ${JSON.stringify(Object.fromEntries(shown.map((x) => [x.file.path, [x.base, x.head]])))}
  window.__reads = []
  ${blank ? "window.__gapRead = new Promise((resolve) => window.__readGap = resolve); window.__late = new Promise((resolve) => window.__arrive = resolve)" : ""}
  Object.defineProperty(window, '__handlers', { configurable: true, set(handlers) {
    Object.defineProperty(window, '__handlers', { value: handlers, writable: true, configurable: true })
    handlers['file.read'] = async ({ path, ref }) => {
      __reads.push(path)
      if (path === 'src/checkout.ts' && window.__gapRead && (!window.__gapBase || ref === window.__gapBase)) await window.__gapRead
      if (path === 'docs/notes.txt') await window.__late
      if (window.__failRead && path === 'docs/notes.txt') throw new Error(__failRead)
      return { text: __texts[path][ref.includes('...') || /^(b{40}|d{40}|9{40}|be5b)/.test(ref)${blank ? ' || ref === window.__gapBase || /^[ac-f]{40}$/.test(ref)' : ''} ? 0 : 1] }
    }
    handlers['history.open'] = async () => (sessionStorage.commitOpened = '1', { ok: true })
    handlers['history.find'] = async ({ line }) => {
      sessionStorage.historyOf = JSON.stringify([...JSON.parse(sessionStorage.historyOf ?? '[]'), line])
      return { rows: [{ sha: '1f'.repeat(20), author: 'Mina Park', date: '2026-11-18T09:12:00Z', subject: 'Add checkout', path: 'src/checkout.ts', hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'x' }] }] }] }
    }
  } })`
}

export async function scene({ ev, cdp, click, drag, key, sleep, OUT, name, logs, github, late }) {
  const split = name.includes('split')
  const wait = async (expr) => {
    for (let i = 0; i < 80; i++) {
      const got = await ev(expr)
      if (got) return got
      await sleep(100)
    }
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => writeFileSync(join(OUT, `gaps-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const section = (path) => `[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}')`
  const file = 'src/checkout.ts', plain = 'docs/notes.txt'
  /** The names of the buttons of a gap, those that show and take a press. In Split both sides have them. */
  const own = (path, k) => ev(`[...${section(path)}.querySelectorAll('.gap-btn[data-anchor]')].filter((b) => b.dataset.anchor.startsWith('gap.${path}.${k}.')).filter((b) => { const at = b.getBoundingClientRect(); return document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2)?.closest('button') === b }).map((b) => b.ariaLabel)`)
  /** The same of the old side: only the new side's button is for the keyboard and a screen reader. */
  const beside = (path, k) => ev(`[...${section(path)}.querySelectorAll('[data-anchor="gap.${path}.${k}.all"] + .gap-btn')].filter((b) => { const at = b.getBoundingClientRect(); return at.width && at.right < innerWidth / 2 + 120 && b.tabIndex < 0 && b.ariaHidden === 'true' && document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2)?.closest('button') === b }).map((b) => b.ariaLabel)`)
  const buttons = async (path, k) => {
    const names = await own(path, k)
    if (split) assert.deepEqual(await beside(path, k), names, `the same button on both sides of gap ${k}`)
    return names
  }
  const move = (x, y, down) => cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: down ? 'left' : 'none', buttons: down ? 1 : 0 })
  const hand = (type, [x, y]) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 })
  const press = async (path, k, side = 'modified') => {
    const at = await wait(`(() => { const b = document.querySelector('[data-anchor="gap.${path}.${k}.all"]${side === 'original' ? ' + .gap-btn' : ''}')?.getBoundingClientRect(); return b?.width && [b.x + b.width / 2, b.y + b.height / 2] })()`)
    await move(...at)
    await click(...at)
    await sleep(700)
  }
  /** Where an edge of a gap's row takes the pointer, over the code of a side. */
  const edge = async (path, k, which, side = 'modified') => {
    const at = await ev(`(() => { const bar = document.querySelector('[data-anchor="gap.${path}.${k}.${which}"]')?.getBoundingClientRect(), code = ${section(path)}.querySelector('.editor.${side} .lines-content > .view-lines').getBoundingClientRect(); return bar?.width && [code.x + 200, bar.y + bar.height / 2] })()`)
    assert.ok(at, `gap ${k} has its ${which} edge`)
    const hit = await ev(`(() => { const x = document.elementFromPoint(${at}); return x?.closest('[role=separator]')?.dataset.anchor ?? x?.outerHTML.slice(0, 200) })()`)
    assert.equal(hit, `gap.${path}.${k}.${which}`, `${at} is on ${hit}`)
    return at
  }
  let row // the height of a line
  /** Drags an edge by so many rows, a few at a time, and lets go unless told not to. Gives where the pointer is. */
  const pull = async (path, k, which, rows, { side, hold } = {}) => {
    const [x, y] = await edge(path, k, which, side)
    await move(x, y)
    await hand('mousePressed', [x, y])
    for (let i = 1; i <= 8; i++) { await move(x, y + rows * row * i / 8, true); await sleep(40) }
    await sleep(100)
    if (!hold) await letGo([x, y + rows * row])
    return [x, y + rows * row]
  }
  const letGo = async (at) => { await hand('mouseReleased', at); await sleep(400) }
  /** What a side shows, top to bottom: each line's number and text. */
  const lineRows = (path, side) => `(() => {
    const on = ${section(path)}.querySelector('.editor.${side}')
    const top = (x) => Math.round(x.getBoundingClientRect().top)
    const nos = new Map([...on.querySelectorAll('.margin .line-numbers')].map((x) => [top(x), x.textContent]))
    return [...on.querySelectorAll('.lines-content > .view-lines > .view-line')].sort((a, b) => top(a) - top(b)).map((x) => [nos.get(top(x)) ?? '', x.textContent.replaceAll('\\u00a0', ' ')]).filter(([no, text]) => no || /^(@@|Fold|Lines not)/.test(text)) // without the rest of a wrapped line
  })()`
  const lines = (path, side = 'modified') => ev(lineRows(path, side))
  const numbers = async (path, side) => (await lines(path, side)).map(([no]) => Number(no))
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const at = (text) => ev(`(() => { const x = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}) && !x.closest('.line-delete'))?.getBoundingClientRect(); return x && [x.left + 30, x.top + x.height / 2] })()`)
  const tall = (height) => cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height, deviceScaleFactor: 1, mobile: false })
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await wait(`document.querySelectorAll('.gap-btn').length > 4`)
  row = await ev(`document.querySelector('.gap-btn[data-anchor]').offsetHeight`)
  await sleep(1500)

  /** What a drag over cards shows at each of its steps. */
  async function cards() {
    const anchor = (which) => `document.querySelector('[data-anchor="gap.${file}.2.${which}"]')`
    /** `blank`: the tallest piece without code, a card or the band around the gap. `off`: from the pointer to the edge's mark. `shows`: how much of the
     *  cards at `id`. `uneven`: how far a line of one side is from the same line of the other. */
    const state = (which, id, pointer) => ev(`(() => {
      const s = ${section(file)}, bar = ${anchor(which)}, box = (x) => x.getBoundingClientRect()
      const rows = (side) => [...s.querySelectorAll('.editor.' + side + ' .lines-content > .view-lines > .view-line')].filter((x) => box(x).height)
      const text = (x) => x.textContent.replaceAll('\\u00a0', ' ')
      const band = box(bar.parentElement), card = document.querySelector('#card-${id}'), inner = card.closest('.zone-inner'), zone = box(inner.closest('.zone')), whole = box(inner)
      const parts = [band, ...[...rows('modified'), ...s.querySelectorAll('.editor.modified .view-zones > .line-delete')].map(box), ...[...s.querySelectorAll('.zone-inner')].map((x) => { const [a, b] = [box(x), box(x.closest('.zone'))]; return { top: Math.max(a.top, b.top), bottom: Math.min(a.bottom, b.bottom) } })]
        .filter((x) => x.bottom > Math.max(x.top, 100)).sort((a, b) => a.top - b.top)
      const tops = (side) => { const out = new Map(); for (const x of rows(side)) out.set(text(x), out.has(text(x)) ? NaN : box(x).top); return out }
      const [old, now] = [tops('original'), tops('modified')]
      const at = (part) => [...now].find(([x]) => x.includes(part))?.[1]
      const [above, below, r] = [at('return paid'), at('close failed'), box(bar)]
      let [end, blank] = [parts[0].top, 0]
      for (const x of parts) { if (x.top > (above ?? 0) && x.top <= Math.min(innerHeight, (below ?? Infinity) - ${split ? 1 : 2} * ${row})) blank = Math.max(blank, x.top - end); end = Math.max(end, x.bottom) }
      return {
        blank: Math.round(blank * 10) / 10, off: ${pointer} - (r.y + r.height / 2 + new DOMMatrix(getComputedStyle(bar, '::after').transform).m42),
        shows: Math.max(0, Math.min(zone.bottom, whole.bottom) - Math.max(zone.top, whole.top)), whole: whole.height, first: whole.top - zone.top,
        uneven: ${split} ? Math.max(0, ...[...now].map(([x, top]) => Math.abs(top - (old.get(x) ?? NaN))).filter((x) => x)) : 0,
        near: ${which === 'top'} ? zone.top < band.top + 1 && zone.top > band.top - whole.height - 500 && whole.width > 0 && zone.bottom <= band.top + 1 : zone.top >= band.bottom - 1 && zone.top < below, same: card === window.__card, band: band.top, lines: Number(bar.ariaValueNow), above, below,
      }
    })()`)
    const H = 1300 // room for the card that stands at the end of the file: a press takes the focus of a box out of view
    await tall(H)
    const card = (id) => `document.querySelector('#card-${id}')`
    const box = `${card('tall')}.querySelector('textarea')`
    const scrollTo = async (which, y) => { await ev(`document.querySelector('main.diff').scrollTop += ${anchor(which)}.getBoundingClientRect().top - ${y}`); await sleep(300) }
    const typed = () => ev(`(() => { const b = ${box}; return [b.value, b.selectionStart, document.activeElement === b, b === window.__box, __ends] })()`)
    let written
    /** Notes each frame that is drawn with a line of one side beside another height of the same line. A size observer runs after all that changes the page for
     *  a frame and before it is drawn, so its element has another size in each. */
    const watchFrames = (which) => ev(`(() => {
      const s = ${section(file)}, probe = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position: fixed; width: 1px; height: 1px' }))
      const tops = (side) => { const out = new Map(); for (const x of s.querySelectorAll('.editor.' + side + ' .lines-content > .view-lines > .view-line')) { const at = x.getBoundingClientRect(); if (at.height) out.set(x.textContent, out.has(x.textContent) ? NaN : at.top) } return out }
      let frames = 0, uneven = []
      const sizes = new ResizeObserver(() => {
        const old = tops('original'), px = Math.max(0, ...[...tops('modified')].map(([x, top]) => Math.abs(top - (old.get(x) ?? NaN))).filter((x) => x))
        frames++
        if (px > 1) uneven.push({ frame: frames, px, lines: Number(${anchor(which)}.ariaValueNow) })
      })
      sizes.observe(probe)
      const next = () => { probe.style.width = 1 + frames % 2 + 'px'; frame = requestAnimationFrame(next) }
      let frame = requestAnimationFrame(next)
      window.__watched = () => { cancelAnimationFrame(frame); sizes.disconnect(); probe.remove(); return { frames, uneven } }
    })()`)
    /** Drags an edge by `by` px at a time over the cards at `id`. Each step: no room without code or a card, the edge under the pointer, both sides level, also in every frame between. */
    const over = async (which, id, by, steps, { scrolls } = {}) => {
      const [x, y] = await edge(file, 2, which)
      const seen = []
      await ev(`window.__card = ${card(id)}; 0`)
      await move(x, y)
      await hand('mousePressed', [x, y])
      if (split) await watchFrames(which)
      for (let i = 1; i <= steps; i++) {
        const pointer = Math.max(140, Math.min(H - 40, y + i * by))
        await move(x, pointer, true)
        await sleep(30)
        const now = await state(which, id, pointer)
        const what = `${name}, ${which} by ${i * by}: ${JSON.stringify(now)}`
        now.cut = now.lines > 0 && now.near && now.shows > 1 && now.shows < now.whole - 1
        // Between two lines of code the edge goes to the nearer one, or leaves the part of a row, as it always did.
        assert.ok(now.blank <= (now.cut ? 1 : row), `no empty room, ${what}`)
        assert.ok(Math.abs(now.off) <= (now.cut ? 1 : row / 2 + 1), `the edge is under the pointer, ${what}`)
        assert.ok(now.uneven <= 1, `both sides are level, ${what}`)
        assert.ok(now.near === false || Math.abs(now.first) <= 1, `the card begins at its top, ${what}`)
        // The cards of closed lines stand together at the end of the file: of those the one with the focus moves, another can be made anew as it comes.
        if (!written && now.near && !seen.at(-1)?.near) await ev(`window.__card = ${card(id)}; 0`)
        else assert.ok(now.same, `the same card, ${what}`)
        if (written) assert.deepEqual(await typed(), written, what)
        seen.push(now)
      }
      if (split) {
        const { frames, uneven } = await ev('__watched()')
        assert.ok(frames > 1, `${name}, ${which}: ${frames} frames were watched`)
        assert.deepEqual(uneven, [], `${name}, ${which} at ${id}: both sides are level in every frame that is drawn`)
      }
      return { at: [x, Math.max(140, Math.min(H - 40, y + steps * by))], seen }
    }
    /** Lets go, or ends the drag otherwise: the cards are whole or gone, and the code moved by half of them at most, a line more where that closes too. */
    const ends = async (which, id, { at, seen }, open, how = () => hand('mouseReleased', at)) => {
      const was = seen.at(-1)
      assert.ok(was.cut, `${name}, ${which}: the drag ends inside the card: ${JSON.stringify(was)}`)
      await how()
      await sleep(400)
      const now = await state(which, id, at[1])
      const what = `${name}, ${which}, ${open ? 'open' : 'closed'}: ${JSON.stringify([was, now])}`
      assert.equal(now.near && now.shows >= now.whole - 1, open, what)
      assert.equal(await ev(`document.querySelectorAll('.zone.cut').length`), 0, what)
      const [beside, other] = which === 'top' ? ['above', 'below'] : ['below', 'above']
      assert.ok(Math.abs(now[beside] - was[beside]) <= 1, `the code beside the edge stays, ${what}`)
      assert.ok(Math.abs(now[other] - was[other]) <= was.whole / 2 + (open ? 1 : row + 1), `the code moves by half of the card at most, ${what}`)
      assert.ok(now.same, what)
      if (written) assert.deepEqual(await typed(), written, what)
    }
    /** A new title and an answer for the tall card, as an agent writes them. */
    const arrive = (title) => ev(`(() => { const r = JSON.parse(__text), f = r.findings.find((x) => x.id === 'tall'); f.title = '${title}'; f.thread.push({ id: '${title}', from: 'agent', text: '${title}: 답변', at: '2026-12-18T09:00:00Z' }); __replace(JSON.stringify(r)) })()`)
    const arrived = async (title, what) => {
      await sleep(400)
      assert.deepEqual(await ev(`(() => { const c = ${card('tall')}; return [c.querySelector('h3').textContent, c.textContent.includes('${title}: 답변'), c === __card, document.querySelectorAll('.zone.cut').length] })()`), [title, true, true, 0], `${name}: what came ${what} shows in the same card`)
      assert.deepEqual(await typed(), written, `${name}: the box after what came ${what}`)
    }
    /** What Tab and a screen reader find in the tall card, and whether anything in it is inert. */
    const reach = async () => {
      const { result } = await cdp('Runtime.evaluate', { expression: card('tall') })
      const { nodes } = await cdp('Accessibility.queryAXTree', { objectId: result.objectId })
      const heard = nodes.filter((x) => !x.ignored && ['button', 'textbox', 'separator', 'heading'].includes(x.role?.value)).map((x) => `${x.role.value} ${x.name?.value}`)
      return { heard, tabs: await ev(`[...${card('tall')}.querySelectorAll('button, textarea, [tabindex="0"]')].filter((x) => x.tabIndex >= 0 && !x.disabled && !x.closest('[inert]')).map((x) => x.tagName)`), inert: await ev(`${card('tall')}.closest('.zone').querySelectorAll('[inert]').length`) }
    }
    const home = async (which) => {
      await ev(`${anchor(which)}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))`) // the box keeps the focus
      await sleep(300)
    }
    await ev(`${card('tall')}.click()`)
    await wait(`!!${card('tall')}.querySelector('.card-foot')`)
    await sleep(900)
    await ev(`[...${card('tall')}.querySelectorAll('button')].find((b) => b.dataset.anchor === 'btn.ask').click()`)
    await wait(`!!${box}`)
    await sleep(500)
    await ev(`${box}.focus()`)
    await cdp('Input.insertText', { text: '왜 ' })
    await cdp('Input.imeSetComposition', { text: '하', selectionStart: 1, selectionEnd: 1 })
    await ev(`window.__box = ${box}, window.__ends = 0, __box.addEventListener('compositionend', () => __ends++); 0`)
    written = ['왜 하', 3, true, true, 0]
    assert.deepEqual(await typed(), written)

    await scrollTo('top', 300)
    const whole = await reach()
    assert.ok(whole.heard.length > 5 && whole.tabs.length > 3 && !whole.inert, `the whole card is within reach: ${JSON.stringify(whole)}`)
    let drag = await over('top', 'tall', 12, 12)
    await capture('card-cut')
    // Of a card that is cut only the box that has the keyboard is left: it keeps it, and what an input method composes.
    const { heard, tabs } = await reach()
    assert.deepEqual([heard.map((x) => x.split(' ')[0]), tabs], [['textbox'], ['TEXTAREA']], `${name}: nothing else of a cut card is within reach: ${heard}`)
    assert.ok(drag.seen.filter((x) => x.cut).length > 5)
    await ends('top', 'tall', drag, false)
    drag = await over('top', 'tall', 14, 24)
    await ends('top', 'tall', drag, true)
    assert.deepEqual(await reach(), whole, `${name}: an open card is within reach again`)
    await capture('card-open')
    // What comes while the card is cut, or while an edge is only pressed, shows once the edge is let go.
    await home('top')
    drag = await over('top', 'tall', 14, 24)
    await arrive('첫 번째 새 제목')
    await hand('mouseReleased', drag.at)
    await arrived('첫 번째 새 제목', 'while it was cut')
    await cdp('Input.insertText', { text: '하' }) // a key would end the composition, as something waits for it
    await home('top')
    written = ['왜 하', 3, true, true, 1]
    const still = await edge(file, 2, 'top')
    await hand('mousePressed', still)
    await arrive('두 번째 새 제목')
    await hand('mouseReleased', still)
    await arrived('두 번째 새 제목', 'while an edge was pressed')
    const high = () => ev(`${card('tall')}.offsetHeight`)
    const was = await high()
    await ev(`${card('tall')}.querySelector('.card-resize').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))`)
    assert.equal(await high() - was, 24, 'one press of a key makes the card one step higher')
    await ev(`${card('tall')}.querySelector('.card-resize').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`)
    // The keyboard leaves the box while the card is cut, and does not come back into it.
    await home('top')
    drag = await over('top', 'tall', 14, 24)
    for (const [modifiers, way] of [[0, 'Tab'], [8, 'Shift+Tab']]) {
      for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers })
      assert.equal(await ev(`!!document.activeElement.closest('.zone.cut')`), false, `${name}: ${way} finds nothing in a cut card`)
    }
    await hand('mouseReleased', drag.at)
    await sleep(400)
    await ev(`${box}.focus()`)
    await home('top')
    drag = await over('top', 'tall', 14, 24)
    await ends('top', 'tall', drag, true)
    // Back over the open card: Escape and a pointer that is lost leave it whole too.
    await scrollTo('top', 700)
    drag = await over('top', 'tall', -14, 8)
    await ev(`${box}.focus()`)
    await cdp('Input.insertText', { text: '한' })
    written = ['왜 하한', 4, true, true, 1]
    await ends('top', 'tall', drag, true, () => key('Escape', 'Escape'))
    await hand('mouseReleased', [5, 5])
    await ev(`addEventListener('pointerdown', (e) => { window.__pointer = [e.target, e.pointerId] }, { once: true, capture: true })`)
    await ends('top', 'tall', await over('top', 'tall', -14, 20), false, async () => { await ev('__pointer[0].releasePointerCapture(__pointer[1])'); await move(5, 300, true) }) // it is told with the next event
    await hand('mouseReleased', [5, 5])
    await home('top')
    // Away from the row: the code above goes up with the pointer.
    await scrollTo('top', 700)
    await ends('top', 'tall', await over('top', 'tall', -14, 12), false)
    await home('top')
    await scrollTo('top', 700)
    await ends('top', 'tall', await over('top', 'tall', -14, 22), true)
    await capture('card-outward')
    await home('top')
    // At the end of the pane the code scrolls under an edge that stays with the pointer.
    await scrollTo('top', H - 120)
    drag = await over('top', 'tall', 40, 26)
    assert.ok(drag.seen.filter((x) => x.cut).length > 5, 'the card is uncovered as the code scrolls')
    await hand('mouseReleased', drag.at)
    await sleep(400)
    await home('top')
    written = undefined
    // To a popover the edge is a place outside it, pressed or dragged.
    await ev(`__replace(JSON.stringify({ ...JSON.parse(__text), checks: { at: '2026-12-18T10:00:00Z', items: [{ name: 'unit', status: 'pass' }] } }))`)
    await wait(`!!document.querySelector('.checks')`)
    await scrollTo('top', 300)
    for (const by of [0, 3]) {
      await ev(`document.querySelector('.checks').click()`)
      await wait(`!!document.querySelector('.checks-pop')`)
      await letGo(await pull(file, 2, 'top', by, { hold: true }))
      assert.equal(await ev(`!!document.querySelector('.checks-pop')`), false, `${name}: an edge ${by ? 'dragged' : 'pressed'} closes the open checks`)
      await home('top')
    }
    await ev(`${card('low')}.click()`)
    await wait(`!!${card('low')}.querySelector('.card-foot')`)
    await sleep(900)
    // The finding on lines 33 to 36 goes along to the last of them that shows, whole.
    await scrollTo('top', 300)
    drag = await over('top', 'range', 11, 40)
    assert.ok(drag.seen.at(-1).lines > 10, 'past the last line of the finding')
    await hand('mouseReleased', drag.at)
    await sleep(400)
    // The card of several lines, as the file goes to Unified and back: Monaco's room for it and ours never both stand, nor neither.
    if (split) for (const now of ['Unified', 'Split']) {
      await watchFrames('top')
      await key('s', 'KeyS')
      await sleep(500)
      const { frames, uneven } = await ev('__watched()')
      assert.equal(await ev(`!!${section(file)}.querySelector('.monaco-diff-editor.side-by-side')`), now === 'Split')
      assert.ok(frames > 1, `${name}, to ${now}: ${frames} frames were watched`)
      assert.deepEqual(uneven, [], `${name}, to ${now}: both sides are level in every frame that is drawn`)
    }
    await home('top')
    for (const [y, by, steps] of [[700, -14, 8], [300, 14, 8]]) {
      await scrollTo('bottom', y)
      await ends('bottom', 'low', await over('bottom', 'low', by, steps), false)
      drag = await over('bottom', 'low', by, 14)
      await capture(`card-low${by}`)
      await ends('bottom', 'low', drag, true)
      await home('bottom')
    }
    await capture('card-end')
    // The file leaves the review while its card closes: nothing is thrown (the end of this scene).
    drag = await over('bottom', 'low', 14, 8)
    await hand('mouseReleased', drag.at)
    await ev(`(() => { const r = JSON.parse(__text); r.files.shift(); r.findings = []; __replace(JSON.stringify(r)) })()`)
    await sleep(600)
  }

  const type = async (code) => { for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: code, code, windowsVirtualKeyCode: { PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowUp: 38, ArrowDown: 40 }[code] }); await sleep(250) }
  const enter = async () => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) }) }
  if (process.argv[6] === 'card') {
    await cards()
    assert.deepEqual(logs.filter((x) => x.startsWith('EXC') && !x.startsWith('EXC Error: Soft Assertion Failed')), [])
    console.log(`PASS gaps ${name} card`)
    process.exit(0)
  }
  if (process.argv[6] === 'kept') {
    // What stands on the row stays the same elements, and a text being written in a card stays as it is, while lines open and close.
    await ev('__loadPr()')
    await wait("!document.body.innerText.includes('loading the PR')")
    await tall(2600)
    await sleep(500)
    const [x, y] = await at('const total = sumOf')
    await move(x + 20, y)
    await click(...await wait(`(() => { const b = document.querySelector('.editor.modified .gh-plus')?.getBoundingClientRect(); return b && Math.abs(b.top + b.height / 2 - ${y}) < 8 && [b.left + b.width / 2, b.top + b.height / 2] })()`))
    const box = `${section(file)}.querySelector('.gh-compose textarea')`
    await wait(`!!${box}`)
    await sleep(600)
    await ev(`${box}.focus()`)
    await cdp('Input.insertText', { text: 'Why this sum? ' })
    await cdp('Input.imeSetComposition', { text: '하', selectionStart: 1, selectionEnd: 1 })
    await ev(`window.__box = ${box}, window.__ends = 0, __box.addEventListener('compositionend', () => __ends++); 0`)
    const parts = (path, k) => `[...document.querySelector('[data-anchor="gap.${path}.${k}.all"]').parentElement.querySelectorAll('*')].filter((x) => !x.closest('svg'))`
    const state = () => ev(`(() => { const b = ${box}; return [b.value, b.selectionStart, document.activeElement === b, b === __box, __ends] })()`)
    const top = (text) => ev(`[...${section(file)}.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)})).getBoundingClientRect().top`)
    let written = ['Why this sum? 하', 15, true, true, 0]
    assert.deepEqual(await state(), written)
    for (const [path, k, which, rows, still] of [[plain, 1, 'top', 3, 'const total = sumOf'], [file, 2, 'top', 3, 'const total = sumOf'], [file, 2, 'bottom', -2, 'close failed']]) {
      const name = `${path} ${which}`
      if (which === 'bottom') { // the page needs room to scroll: that keeps the code below
        await tall(1200)
        await ev(`document.querySelector('main.diff').scrollTop = 100`)
        await sleep(500)
      }
      await ev(`window.__parts = ${parts(path, k)}; 0`)
      const before = await top(still)
      const to = await pull(path, k, which, rows, { hold: true })
      for (const when of ['held', 'released']) {
        // A note that comes meanwhile draws the cards anew, around the box.
        if (when === 'held' && which === 'top' && path === file) await ev(`(() => { const r = JSON.parse(__text); r.notes.push({ id: 'n', file: '${file}', line: 82, text: 'A note meanwhile', at: '2026-12-18T09:00:00Z' }); __replace(JSON.stringify(r)) })()`)
        if (when === 'released') await letGo(to)
        assert.deepEqual(await state(), written, `${name}, ${when}: the text, its caret, the focus and the open composition`)
        assert.equal(await ev(`${parts(path, k)}.every((x, i) => x === __parts[i]) && __parts.length`), 12, `${name}, ${when}: the same elements`)
        assert.equal(await ev(`document.querySelector('[data-anchor="gap.${path}.${k}.${which}"]').matches('.dragging')`), when === 'held', `${name}, ${when}`)
        assert.equal(await top(still), before, `${name}, ${when}: the code beside it stands still`)
      }
      if (path === plain) {
        await cdp('Input.imeSetComposition', { text: '한', selectionStart: 1, selectionEnd: 1 })
        assert.deepEqual(await state(), written = ['Why this sum? 한', 15, true, true, 0], 'the composition goes on')
      }
    }
    await capture('kept')
    assert.deepEqual(logs.filter((x) => x.startsWith('EXC') && !x.startsWith('EXC Error: Soft Assertion Failed')), [])
    console.log(`PASS gaps ${name} kept`)
    process.exit(0)
  }
  if (process.argv[6] === 'blank') {
    await ev('__loadPr()')
    await wait("!document.body.innerText.includes('loading the PR')")
    await cdp('Emulation.setDeviceMetricsOverride', { width: Number(process.env.W ?? 1250), height: 2800, deviceScaleFactor: Number(process.env.DSF ?? 2), mobile: false })
    await ev(`window.__pon['worker.started']?.forEach((f) => f({ gen: 'restarted-test-worker' }))`)
    await sleep(300)
    const issues = []
    const bring = (path, band, which) => ev(`document.querySelector('[data-anchor="gap.${path}.${band}.${which}"]').scrollIntoView({ block: 'center' })`)
    const busy = async (path, k, which) => ev(`(() => {
      const a = document.querySelector('[data-anchor="gap.${path}.${k}.${which}"]')
      return a.ariaBusy === 'true' && getComputedStyle(a).opacity === '0.5'
        && a.parentElement.querySelector('.gap-btn').ariaBusy === 'true'
    })()`)
    const firstEdge = await edge(file, 0, 'bottom')
    await click(...firstEdge)
    if (!await busy(file, 0, 'bottom')) issues.push('an edge click marks the edge and button busy')
    await move(firstEdge[0], firstEdge[1] + 3)
    await sleep(200)
    const before = await Promise.all(['original', 'modified'].map((side) => lines(file, side)))
    const opened = (rows) => rows.filter(([no]) => Number(no) >= 1 && Number(no) <= 7)
    console.log('Before file reply:', JSON.stringify(before.map(opened)))
    await capture('blank-wait')
    assert.deepEqual(before.map(opened), [[], []], 'the first gap stays folded until it has code')
    await ev('__readGap()')
    await sleep(500)
    if (opened(await lines(file)).length !== 7) {
      issues.push('a released click stays a click')
      await press(file, 0)
    }
    const shown = async (from, to, rightAt = from) => {
      const expected = checkout.slice(from - 1, to)
      for (const [side, at] of [['original', from], ['modified', rightAt]]) {
        const actual = new Map(await lines(file, side))
        assert.deepEqual(expected.map((_, i) => actual.get(String(at + i))), expected, `${side} lines ${at} to ${at + expected.length - 1}`)
      }
    }
    const keyAt = async (path, k, side, code) => {
      await ev(`document.querySelector('[data-anchor="gap.${path}.${k}.${side}"]').focus()`)
      await type(code)
    }
    await shown(1, 7)
    await capture('blank-ready')
    console.log('First gap reopened with source')
    await press(file, 0, 'original')
    await keyAt(file, 0, 'bottom', 'ArrowUp')
    await shown(7, 7)
    await press(file, 0)
    await shown(1, 7)
    await press(file, 0)

    console.log('First gap passed button and keys')
    const middleButton = `document.querySelector('[data-anchor="gap.${file}.1.all"]')`
    await ev(`${middleButton}.focus()`)
    const held = await pull(file, 1, 'top', 1.4, { side: 'original', hold: true })
    await shown(15, 15)
    await ev(`(() => {
      const button = ${middleButton}
      button.addEventListener('click', () => { window.__heldButton = [button.ariaLabel, document.activeElement === button] }, { once: true })
    })()`)
    await enter()
    const whileHeld = await ev('window.__heldButton')
    const heldLines = (await numbers(file)).filter((no) => no >= 15 && no <= 18)
    await hand('mouseReleased', held)
    assert.deepEqual(whileHeld, ['Show 3 skipped lines', true], 'Enter leaves the held edge and button focus alone')
    assert.deepEqual(heldLines, [15], 'the edge keeps its one opened line')
    await enter()
    await wait(`${middleButton}.ariaLabel === 'Fold 4 lines'`)
    await shown(15, 18)
    console.log('Whole button during and after drag:', whileHeld, await ev(`${middleButton}.ariaLabel`))
    await press(file, 1)
    await pull(file, 1, 'bottom', -1.4)
    await shown(18, 18)
    await press(file, 1)
    await shown(15, 18)
    console.log('Middle gap passed both drags and the button')
    await keyAt(file, 2, 'bottom', 'End')
    await shown(26, 78, 27)

    const folded = async () => {
      for (const side of ['original', 'modified']) {
        assert.equal((await lines(plain, side)).some(([no]) => Number(no) === 6), false, `${side} has no placeholder line`)
      }
    }
    console.log('Last gap has text')
    await ev(`window.__failRead = 'Orca is busy'`)
    const pending = await pull(plain, 1, 'top', 1.4, { hold: true })
    await folded()
    await ev('__arrive()')
    await wait(`${section(plain)}.textContent.replaceAll('\\u00a0', ' ').includes('Lines not shown')`)
    await letGo(pending)
    await folded()
    await ev(`(() => {
      window.__failRead = undefined
      const read = __handlers['file.read']
      __handlers['file.read'] = async (input) => input.path === '${plain}' ? { text: '' } : read(input)
      window.__restoreRead = () => { __handlers['file.read'] = read }
    })()`)
    await keyAt(plain, 1, 'top', 'ArrowDown')
    await folded()
    console.log('Empty source stayed folded')
    await ev('__restoreRead()')
    const cold = async (sha, path = plain, newHead = false) => {
      await ev(`(() => {
        const r = JSON.parse(__text)
        r.findings = []
        r.github.mergeBase = window.__gapBase = '${sha}'.repeat(40)
        if (${newHead}) r.github.headSha = '2'.repeat(40)
        window.${path === plain ? '__late' : '__gapRead'} = new Promise((resolve) => window.__arrive = resolve)
        __replace(JSON.stringify(r))
      })()`)
      await sleep(650)
    }
    await cold('c')
    await keyAt(plain, 1, 'top', 'ArrowDown')
    if (!await busy(plain, 1, 'top')) issues.push('an edge key marks the edge and button busy')
    await ev('__arrive()')
    await sleep(500)
    for (const [sha, path, band, which, by] of [
      ['d', plain, 1, 'top', 6], ['e', plain, 1, 'top', 15], ['7', file, 0, 'bottom', 6], ['8', file, 2, 'bottom', -15],
    ]) {
      await cold(sha, path)
      await bring(path, band, which)
      const [x, y] = await edge(path, band, which)
      await move(x, y)
      await hand('mousePressed', [x, y])
      await ev(`addEventListener('pointermove', (e) => { window.__markerPointer = e.clientY }, { once: true, capture: true })`)
      await move(x, y + by, true)
      if (!await busy(path, band, which)) issues.push('an edge drag marks the edge and button busy')
      const { actual, ready } = await ev(`new Promise((resolve) => {
        const bar = document.querySelector('[data-anchor="gap.${path}.${band}.${which}"]')
        const at = () => {
          const r = bar.getBoundingClientRect()
          return r.y + r.height / 2 + new DOMMatrix(getComputedStyle(bar, '::after').transform).m42
        }
        const end = performance.now() + 2500
        const frame = () => {
          const ready = bar.ariaBusy !== 'true'
          if (ready || performance.now() >= end) resolve({ actual: at(), ready })
          else requestAnimationFrame(frame)
        }
        __arrive()
        requestAnimationFrame(frame)
      })`)
      const pointer = await ev('window.__markerPointer')
      console.log('First marker frame:', JSON.stringify({ path, band, which, by, pointer, actual }))
      if (!ready || actual !== pointer) issues.push(`${by}px pull: marker ${actual}, pointer ${pointer}, ready ${ready}`)
      await letGo([x, y + by])
    }
    await cold('f')
    const [x, y] = await edge(plain, 1, 'top')
    await move(x, y)
    await hand('mousePressed', [x, y])
    await move(x, y + row, true)
    await hand('mouseReleased', [x, y + row])
    await move(x, y + 2)
    await ev('__arrive()')
    await sleep(500)
    if (!(await numbers(plain)).includes(6)) issues.push('a released drag keeps its distance')
    const useEdge = async (path, band, which) => {
      await bring(path, band, which)
      await click(...await edge(path, band, which))
    }
    const openCount = (path, band) => ev(`[...document.querySelector('[data-anchor="gap.${path}.${band}.all"]').parentElement.querySelectorAll('.gap-edge')].reduce((n, edge) => n + Number(edge.ariaValueNow), 0)`)
    await cold('9', file)
    await useEdge(file, 2, 'top') // a click would open 20 of the 53 skipped lines
    await press(file, 2)
    await ev(`(() => {
      const bar = document.querySelector('[data-anchor="gap.${file}.2.top"]')
      window.__openedWhole = []
      const watch = new MutationObserver((changes) => changes.forEach(({ oldValue }) => __openedWhole.push(Number(oldValue))))
      watch.observe(bar, { attributes: true, attributeFilter: ['aria-valuenow'], attributeOldValue: true })
      __arrive()
    })()`)
    await sleep(550)
    const whole = await openCount(file, 2)
    const intermediate = await ev('__openedWhole.some((count) => count > 0 && count < 53)')
    console.log('Edge click then whole band:', whole, { intermediate })
    if (whole !== 53 || intermediate) issues.push('the whole button replaces the earlier edge input')
    else await shown(26, 78, 27)

    await cold('a', file)
    await useEdge(file, 0, 'bottom')
    await keyAt(file, 1, 'top', 'ArrowDown')
    const waiting = await Promise.all([busy(file, 0, 'bottom'), busy(file, 1, 'top')])
    await ev('__arrive()')
    await sleep(550)
    const counts = await Promise.all([openCount(file, 0), openCount(file, 1)])
    console.log('Two bands before and after one reply:', waiting, counts)
    if (!waiting.every(Boolean) || counts[0] !== 7 || counts[1] !== 1) issues.push('two bands wait and open independently')
    else { await shown(1, 7); await shown(15, 15) }

    await cold('b', file)
    await useEdge(file, 2, 'top')
    await ev('window.__oldArrive = __arrive')
    await cold('1', file, true)
    const busyAfterCommit = await busy(file, 2, 'top')
    await press(file, 2)
    const busyAfterPress = await busy(file, 2, 'top')
    await ev('__arrive()')
    await sleep(550)
    const afterCommit = await openCount(file, 2)
    await ev('__oldArrive()')
    await sleep(350)
    console.log('New commit while the old answer waits:', busyAfterCommit, busyAfterPress, afterCommit, await openCount(file, 2))
    if (busyAfterCommit || !busyAfterPress || afterCommit !== 53 || await openCount(file, 2) !== 53) issues.push('a new commit is neither busy nor locked by the old read')
    else await shown(26, 78, 27)
    const reads = () => ev(`__reads.filter((path) => path === '${plain}').length`)
    const beforeRetry = await reads()
    const plainButton = `document.querySelector('[data-anchor="gap.${plain}.1.all"]')`
    await ev(`(() => {
      const r = JSON.parse(__text)
      r.github.mergeBase = window.__gapBase = '4'.repeat(40)
      const read = __handlers['file.read']
      let wrong = true
      __handlers['file.read'] = async (input) => {
        if (wrong && input.path === '${plain}' && input.ref === window.__gapBase) {
          wrong = false
          return { text: 'wrong version' }
        }
        return read(input)
      }
      __replace(JSON.stringify(r))
    })()`)
    await wait(`${plainButton}.title === 'Show 11 skipped lines'`)
    await ev(`${plainButton}.click()`)
    await wait(`${plainButton}.title.includes('another file version')`)
    await folded()
    // A finding validates a base citation through the same cache before the reader retries the gap.
    await ev(`(() => {
      const r = JSON.parse(__text)
      r.findings.push({ id: 'note', file: '${file}', line: 10, kind: 'defect', severity: 'warning', title: 'Check the note',
        message: 'Seeded.', thread: [], explain: { steps: [{ id: 'base', kind: 'code', ref: 'base', path: '${plain}', line: 10, note: 'Read the note.' }] } })
      __replace(JSON.stringify(r))
    })()`)
    await wait(`document.querySelector('[data-anchor="row.note"]')`)
    await ev(`document.querySelector('[data-anchor="row.note"]').click()`)
    await wait(`document.querySelector('#card-note [data-anchor="btn.explain"]')`)
    await ev(`document.querySelector('#card-note [data-anchor="btn.explain"]').click()`)
    await wait(`document.querySelector('.walk-host')?.textContent.includes('Note\\u00a010')`)
    await key('Escape', 'Escape')
    await wait(`!document.querySelector('main.diff').hidden`)
    await ev(`${section(plain)}.querySelector('.file-head .name[aria-expanded=false]')?.click()`)
    await wait(plainButton)
    await bring(plain, 1, 'all')
    // A file can have its final layout while its opening slide still clips the button.
    const firstFrame = async (read) => {
      const found = await ev(`new Promise((resolve) => {
        const until = performance.now() + 2500
        const frame = () => {
          const ready = (${read})()
          if (ready || performance.now() >= until) resolve(ready)
          else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      })`)
      assert.ok(found, `No frame matched ${read}`)
      return found
    }
    const retryAt = await firstFrame(`() => {
      const button = ${plainButton}
      if (button?.ariaLabel !== "Show 11 skipped lines") return false
      const { x, y, width, height } = button.getBoundingClientRect()
      const at = [x + width / 2, y + height / 2]
      return button.contains(document.elementFromPoint(...at)) && at
    }`)
    await move(...retryAt)
    await click(...retryAt)
    const retriedLines = await firstFrame(`() => {
      if (${plainButton}?.ariaLabel !== "Fold 11 lines") return false
      const notes = [${lineRows(plain, "original")}, ${lineRows(plain, "modified")}].map((rows) => rows.find(([no]) => no === "6"))
      return notes.every(Boolean) && notes
    }`)
    const retryReads = await reads() - beforeRetry
    console.log('Requests after mismatch, including the citation:', retryReads)
    if (retryReads !== 1) issues.push('a retry uses the correct cached answer')
    assert.deepEqual(retriedLines, [['6', 'Note 6'], ['6', 'Note 6']])
    assert.deepEqual(issues, [])
    console.log('PASS skipped lines have their text')
    process.exit(0)
  }
  if (github) {
    // No checkout: the review file has the hunks, so the buttons are there while the pull request is read, after it, and with other hunks.
    const all = async () => [await buttons(file, 0), await buttons(file, 1), await buttons(file, 2)]
    const three = [['Show 8 skipped lines'], ['Show 3 skipped lines'], ['Show 53 skipped lines']]
    const loading = `document.body.innerText.includes('loading the PR')`
    assert.equal(await ev(loading), true, 'still loading')
    assert.deepEqual(await all(), three, 'while the pull request loads')
    await ev('__loadPr()')
    await wait(`!${loading}`)
    await sleep(500)
    assert.deepEqual(await all(), three, 'once it is loaded')
    await ev(`(() => { window.__first = __text; const r = JSON.parse(__text); r.files[0].hunks.shift(); __replace(JSON.stringify(r)) })()`)
    await sleep(900)
    assert.deepEqual([await buttons(file, 0), await buttons(file, 1)], [['Show 18 skipped lines'], three[2]], 'with other hunks')
    await ev('__replace(__first)')
    await sleep(900)
    assert.deepEqual(await all(), three)
    // Its lines open under the pointer too.
    await pull(file, 2, 'top', 2)
    assert.deepEqual(await numbers(file), [0, ...range(9, 15), 0, ...range(19, 28), 0, ...range(80, 86)])
    await pull(file, 2, 'top', -2)
    // GitHub takes no comment on an opened line: none is offered, the "+" says why, and a question can still be asked.
    await press(file, 1)
    const select = async (from, to) => {
      await drag(await at(from), [(await at(to))[0] + 60, (await at(to))[1]])
      await wait(`document.querySelector('.gh-sel button')?.checkVisibility()`)
      return ev(`[...document.querySelectorAll('.gh-sel button')].map((b) => b.ariaLabel)`)
    }
    // The explanation has its own Ask where the selection's button is out of sight, as past the end of a long line. An opened line has none there: it would ask about another finding.
    await ev(`window.__handlers['director.plan'] = async ({ selectionId }) => (selectionId ? { cues: [{ form: 'label', text: 'Explained.' }], dropped: [], source: 'director', ms: 1 } : { cues: [], dropped: [], source: 'director', ms: 0 })`)
    const card = ".ac-selection:not(.ac-question):not([hidden])"
    const asks = async () => {
      await wait(`document.querySelector('${card} [aria-busy=false]')?.textContent.includes('Explained.')`)
      await ev(`document.querySelectorAll('.gh-sel').forEach((x) => (x.style.visibility = 'hidden')); window.dispatchEvent(new Event('resize'))`)
      await sleep(400)
      return ev(`!!document.querySelector('${card} .ac-selection-actions .primary')?.checkVisibility()`)
    }
    assert.ok((await select('const cart = await', 'const total = sumOf')).includes('Comment'))
    assert.equal(await asks(), true)
    await key('Escape', 'Escape')
    await sleep(500)
    assert.ok(!(await select('const coupon', "log('checkout'")).includes('Comment'))
    assert.equal(await asks(), false, 'no Ask for an opened line')
    await capture('explained')
    await key('Escape', 'Escape')
    await sleep(500)
    const [x, y] = await at("log('checkout'")
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 20, y })
    const [left, top] = await wait(`(() => { const b = document.querySelector('.editor.modified .gh-plus')?.getBoundingClientRect(); return b && Math.abs(b.top + b.height / 2 - ${y}) < 8 && [b.left + b.width / 2, b.top + b.height / 2] })()`)
    await click(left, top)
    await wait(`document.body.innerText.includes('GitHub takes no comment on lines outside its diff')`)
    await wait(`document.querySelector('.gh-compose .gh-where')?.textContent.includes('18')`)
    assert.equal(await ev(`!!document.querySelector('.gh-compose [data-send="comment"]')`), false)
    await ev(`document.querySelector('.gh-compose textarea').focus()`)
    await cdp('Input.insertText', { text: 'Why is this logged?' })
    await sleep(300)
    await capture('ask')
    // Folded under the box, its text stays at hand under the file's header.
    await press(file, 1)
    assert.equal(await ev(`${section(file)}.querySelector('.gh-top .gh-compose textarea')?.value`), 'Why is this logged?')
    await press(file, 1)
    assert.equal(await ev(`${section(file)}.querySelector('.track .gh-compose textarea')?.value`), 'Why is this logged?')
    // An edge does the same, while it is dragged and by every way it comes to rest: the box is there once, on its line or under the header.
    const box = (path = file) => ev(`[...${section(path)}.querySelectorAll('.gh-compose textarea')].filter((x) => x.checkVisibility()).map((x) => [x.closest('.gh-top') ? 'header' : 'line', x.value])`)
    const [onLine, inHeader] = ['line', 'header'].map((x) => [[x, 'Why is this logged?']])
    await ev(`addEventListener('pointerdown', (e) => (window.__pointer = e.pointerId), true)`)
    await press(file, 1)
    assert.deepEqual(await box(), inHeader)
    const out = await pull(file, 1, 'bottom', -6, { hold: true }) // over the box too: a line opens once its half is passed
    assert.deepEqual(await box(), onLine, 'dragged over its line')
    const belowLine = await ev(`(() => {
      const s = ${section(file)}, code = s.querySelector('.editor.modified')
      const bottom = (no) => [...code.querySelectorAll('.line-numbers')].find((x) => x.textContent === no)?.getBoundingClientRect().bottom
      const y = s.querySelector('.track .gh-compose').closest('.zone-inner').getBoundingClientRect().top
      return Math.abs(y - bottom('18')) <= 1
    })()`)
    assert.equal(belowLine, true, 'the question is directly under line 18')
    await letGo(out)
    assert.deepEqual(await box(), onLine, 'let go there')
    const back = await pull(file, 1, 'bottom', 20, { hold: true })
    assert.deepEqual(await box(), inHeader, 'dragged back over it')
    await letGo(back)
    assert.deepEqual(await box(), inHeader, 'let go there')
    await capture('ask-hidden')
    await ev(`document.querySelector('[data-anchor="gap.${file}.1.bottom"]').focus()`)
    for (const [code, where] of [['ArrowUp', onLine], ['ArrowDown', inHeader], ['ArrowUp', onLine]]) {
      await type(code)
      assert.deepEqual(await box(), where, code)
      assert.equal(await ev('document.activeElement.dataset.anchor'), `gap.${file}.1.bottom`, 'the edge keeps the focus')
    }
    const lost = await pull(file, 1, 'bottom', -20, { hold: true }) // opened by a key, so pulling towards the row folds it
    await ev(`document.querySelector('.gap-edge.dragging > :hover').releasePointerCapture(window.__pointer)`)
    await move(lost[0], lost[1] + 2, true) // the browser tells of it with the next event
    await sleep(300)
    assert.equal(await ev(`document.querySelectorAll('.gap-edge.dragging').length`), 0, 'the pointer is lost')
    assert.deepEqual(await box(), inHeader, 'the pointer is lost')
    await letGo(lost)
    assert.deepEqual(await box(), inHeader)
    // Pending or failed source never makes an empty line available to ask about.
    await ev(`window.__failRead = 'Orca is busy'; window.__late = new Promise((r) => (window.__arrive = r)); 0`)
    await tall(2600)
    await sleep(700)
    await ev(`document.querySelector('[data-anchor="gap.${plain}.1.top"]').focus()`)
    await type('ArrowDown')
    assert.ok(!(await numbers(plain)).includes(6), 'the source is still pending')
    await ev(`__arrive()`)
    await wait(`${section(plain)}.textContent.replaceAll('\u00a0', ' ').includes('Lines not shown')`)
    assert.ok(!(await numbers(plain)).includes(6), 'the source failed')
    // A new commit closes the gaps, also of a file it leaves as it was: the same hunks from the same merge base.
    const commit = async (sha) => {
      await ev(`(() => { const r = JSON.parse(__first); r.github.mergeBase = 'd'.repeat(40); r.github.headSha = '${sha}'.repeat(40); r.files[1].hunks[0].lines[0].text += '${sha}'; __replace(JSON.stringify(r)) })()`)
      await sleep(900)
    }
    await commit('a')
    await press(file, 1)
    assert.deepEqual(await buttons(file, 1), ['Fold 3 lines'])
    await commit('c')
    assert.deepEqual(await buttons(file, 1), ['Show 3 skipped lines'], 'a commit that changes another file')
    assert.deepEqual(logs.filter((x) => x.startsWith('EXC') && !x.startsWith('EXC Error: Soft Assertion Failed')), [])
    console.log(`PASS gaps ${name} github`)
    process.exit(0)
  }

  if (late) {
    const scrolled = () => ev(`document.querySelector('main.diff').scrollTop`)
    const open = (k, path = file) => ev(`['top', 'bottom'].map((x) => Number(document.querySelector('[data-anchor="gap.${path}.${k}.' + x + '"]').ariaValueNow))`)
    // The review has just opened and still goes to its finding while cards settle. An edge that is held ends that.
    await tall(900)
    await ev(`(() => { const r = JSON.parse(__text); r.title = 'Another review'; r.findings[0].id = 'g'; document.querySelector('.card').id = 'old'; __replace(JSON.stringify(r)) })()`)
    await wait(`document.querySelector('.card:not(#old)') && document.querySelector('[data-anchor="gap.${file}.2.top"]')?.getBoundingClientRect().top > 100`)
    let early
    for (let last; !early || `${early}` !== last;) (last = `${early}`, early = await edge(file, 2, 'top').catch(() => undefined)) // the first draws move it
    await hand('mousePressed', early)
    await move(early[0], early[1] + 5 * row, true)
    const held = []
    for (let i = 0; i < 8; i++) { await sleep(100); held.push([await scrolled(), ...await open(2), Math.round((await edge(file, 2, 'top'))[1] - early[1])]) }
    await letGo([early[0], early[1] + 5 * row])
    assert.deepEqual(held, held.map(() => held[0]), 'held while the opening settles: scroll place, lines open, way of the edge')
    assert.ok(Math.abs(held[0][3] - 5 * row) <= row, `the edge is at the pointer: ${held[0]}`)
    await sleep(1500)

    /** How far the green row, and the red one in Split, is from the line it belongs to. */
    const colours = async (when) => {
      await sleep(200)
      const off = await ev(`(() => {
        const s = ${section(file)}
        return [['modified', 'close failed', 'insert'], ...(${split} ? [['original', "Error('close')", 'delete']] : [])].map(([side, text, kind]) => {
          const top = [...s.querySelectorAll('.editor.' + side + ' .lines-content > .view-lines > .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(text)).getBoundingClientRect().top
          return Math.min(...[...s.querySelectorAll('.editor.' + side + ' .line-' + kind)].map((x) => Math.abs(x.getBoundingClientRect().top - top)))
        })
      })()`)
      assert.ok(off.every((x) => x < 2), `${when}: the coloured rows are ${off} px from their lines`)
    }
    const answers = (n) => wait(`__held.length === ${n}`)
    const answer = (i) => ev(`__held.splice(${i}, 1)[0]()`)
    const focus = (which, k = 2) => ev(`document.querySelector('[data-anchor="gap.${file}.${k}.${which}"]').focus()`)
    await tall(2600)
    await sleep(700)
    await colours('at rest')
    // Two comparisons, and the older one ends last.
    await ev('window.__held = []')
    await focus('top')
    await type('ArrowDown')
    await answers(1)
    await type('ArrowDown')
    await answers(2)
    await answer(1)
    await colours('the newer comparison is in')
    await answer(0)
    await colours('the older one after it')
    // The same over a new commit, which gives the editor another text.
    await type('ArrowDown')
    await answers(1)
    await ev(`(() => { window.__first = __text; const r = JSON.parse(__text); r.repo.headSha = r.repo.head = 'f'.repeat(40); r.files[0].hunks.shift(); __replace(JSON.stringify(r)) })()`)
    await answers(2)
    await answer(1)
    await colours('the comparison of a new commit')
    await answer(0)
    await colours('that of the commit before, after it')
    await ev('window.__held = undefined; __replace(__first)')
    await sleep(900)
    await capture('late')

    // In Focus view the person folds other lines while a comparison is on its way: they stay folded.
    await key('f', 'KeyF')
    await sleep(900)
    const folded = () => ev(`${section(file)}.querySelectorAll('.editor.modified .diff-hidden-lines .center').length`)
    for (let i = 0; i < 8 && await folded(); i++) {
      await click(...await ev(`(() => { const a = ${section(file)}.querySelector('.editor.modified .diff-hidden-lines .center a').getBoundingClientRect(); return [a.x + a.width / 2, a.y + a.height / 2] })()`))
      await sleep(400)
    }
    assert.equal(await folded(), 0)
    await ev('window.__held = []')
    await focus('top')
    await type('ArrowDown')
    await answers(1)
    await click(...await ev(`(() => { const b = ${section(file)}.querySelector('.editor.modified .fold-unchanged').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`))
    await sleep(300)
    assert.equal(await folded(), 1, 'folded by hand')
    await answer(0)
    await sleep(400)
    assert.equal(await folded(), 1, 'still folded once the comparison is in')
    await ev('window.__held = undefined')
    await type('Home')
    await key('f', 'KeyF')
    await sleep(900)

    // The text of the files is shorter than the page. The room that a drag made to scroll goes with it, however it ends, and another finger is not its pointer.
    await ev(`(() => { const r = JSON.parse(__first); r.findings = []; __replace(JSON.stringify(r)) })()`) // all files are open then
    await tall(3000)
    await sleep(900)
    const room = () => ev(`(({ scrollTop, scrollHeight, clientHeight, style }) => [scrollTop, scrollHeight - clientHeight, style.getPropertyValue('--room'), style.marginTop])(document.querySelector('main.diff'))`)
    await ev(`addEventListener('pointerdown', (e) => (window.__pointer = e.pointerId), true)`)
    await ev(`(() => { const d = document.querySelector('main.diff'); d.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); d.style.removeProperty('--room') })()`) // files that opened hold the page, with room of their own
    await sleep(100)
    const bare = await room()
    assert.deepEqual(bare.slice(0, 2), [0, 0], 'nothing to scroll')
    const lost = await pull(plain, 1, 'bottom', -4, { hold: true })
    assert.ok((await room())[1] > 0, 'room to scroll while it is dragged')
    await ev(`document.querySelector('.gap-edge.dragging > :hover').dispatchEvent(new PointerEvent('pointerup', { pointerId: __pointer + 7 }))`)
    assert.equal(await ev(`document.querySelectorAll('.gap-edge.dragging').length`), 1, 'another finger lets go')
    await ev(`document.querySelector('.gap-edge.dragging > :hover').releasePointerCapture(__pointer)`)
    await move(lost[0], lost[1] + 2, true)
    await sleep(300)
    assert.equal(await ev(`document.querySelectorAll('.gap-edge.dragging').length`), 0)
    assert.deepEqual(await room(), bare, 'a lost pointer leaves no room behind')
    await letGo(lost)
    assert.deepEqual(await open(1, plain), [0, 4])
    await pull(plain, 1, 'bottom', -2)
    assert.deepEqual(await open(1, plain), [0, 6], 'the next drag')

    // What the lines look like changes while an edge is held in front of a line that wraps. With word wrap switched, the drag ends and its lines stay.
    const wrap = (on) => ev(`window.__on['editor.typography.changed'].forEach((f) => f({ cssFontFamily: 'Menlo, monospace', fontSize: 13, lineHeight: 20, fontLigatures: false, wordWrap: '${on}' }))`)
    const dragging = () => ev(`document.querySelectorAll('.gap-edge.dragging').length`)
    const home = async (path, k) => { for (const which of ['top', 'bottom']) { await ev(`document.querySelector('[data-anchor="gap.${path}.${k}.${which}"]').focus()`); await type('Home') } }
    await wrap('on')
    await home(plain, 1)
    await press(plain, 1)
    const wrapped = await ev(`(() => { const y = (no) => [...${section(plain)}.querySelectorAll('.editor.modified .margin .line-numbers')].find((x) => x.textContent === no).getBoundingClientRect().top; return y('10') - y('9') })()`)
    assert.ok(wrapped >= 2 * row, `the ninth note wraps: ${wrapped}`)
    await press(plain, 1)
    const before = await pull(plain, 1, 'top', 3 + 0.375 * wrapped / row, { hold: true })
    assert.deepEqual(await open(1, plain), [3, 0], 'nearer without the high line')
    await wrap('off')
    await sleep(300)
    assert.equal(await dragging(), 0, 'word wrap ends the drag')
    await move(before[0], before[1] + 3 * row, true)
    await sleep(100)
    await letGo(before)
    assert.deepEqual(await open(1, plain), [3, 0], 'its lines stay open')
    // With another width the edge goes on to the pointer, as that line is no longer high. Monaco learns of the width some frames after the drag.
    await wrap('on')
    await sleep(500)
    await home(plain, 1)
    const wide = await pull(plain, 1, 'top', 3 + 0.375 * wrapped / row, { hold: true })
    assert.deepEqual(await open(1, plain), [3, 0])
    await ev(`import('/vendor/monaco/monaco.js').then(({ editor }) => {
      const held = editor.getDiffEditors().map((ed) => { // all of them, as a file above would move the edge
        const { layout } = ed
        let last
        ed.layout = (size) => void (last = size)
        return { own: ${section(plain)}.contains(ed.getContainerDomNode()), go() { ed.layout = layout; if (last) ed.layout(last) } }
      })
      window.__layOut = (own) => held.forEach((x) => x.own === own && x.go())
    })`)
    await cdp('Emulation.setDeviceMetricsOverride', { width: 3800, height: 3000, deviceScaleFactor: 1, mobile: false })
    await sleep(600)
    assert.equal(await dragging(), 1)
    assert.deepEqual(await open(1, plain), [3, 0], 'wide, but Monaco still wraps the line')
    await ev(`__layOut(true)`)
    await sleep(300)
    const off = Math.abs((await edge(plain, 1, 'top'))[1] - wide[1])
    assert.ok(off <= row / 2 + 1, `a wide window: the edge is ${off} px from the pointer, ${await open(1, plain)} open`)
    await ev(`__layOut(false)`)
    await tall(3000)
    await letGo(wide)
    if (split) {
      // One pixel more can go to the old side alone. Where the line wraps once less there, it is lower on both sides.
      const midpoint = await ev(`import('/vendor/monaco/monaco.js').then(async ({ editor }) => {
        const ed = editor.getDiffEditors().find((x) => ${section(plain)}.contains(x.getContainerDomNode())), host = ed.getContainerDomNode()
        const size = (width) => ed.layout({ width, height: host.clientHeight })
        const waitLayout = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const [old, now] = [ed.getOriginalEditor(), ed.getModifiedEditor()].map((x) => {
          const no = x.getModel().getLinesContent().findIndex((text) => text.startsWith('Note 9 ')) + 1
          return () => [x.getLayoutInfo().viewportColumn, x.getBottomForLineNumber(no) - x.getTopForLineNumber(no)]
        })
        for (let width = host.clientWidth; width > 600; width--) {
          size(width)
          const [oldColumns, low] = old(), [newColumns, newHeight] = now()
          size(width - 1)
          const [left, high] = old(), [right, sameHeight] = now()
          if (left === oldColumns || right !== newColumns || high <= low || newHeight > low || newHeight !== sameHeight) continue
          host.style.width = width - 1 + 'px'
          await waitLayout()
          if (old()[1] !== high || now()[1] !== newHeight) continue
          window.__pixel = () => { host.style.width = width + 'px'; size(width) }
          return (high + low) / 4
        }
      })`)
      assert.ok(midpoint, 'a width where one pixel changes the old side alone')
      await home(plain, 1)
      const [x] = await pull(plain, 1, 'top', 3, { hold: true })
      assert.deepEqual(await open(1, plain), [3, 0])
      const [, y] = await edge(plain, 1, 'top')
      const pixel = [x, y + midpoint]
      await move(...pixel, true)
      await sleep(300)
      assert.deepEqual(await open(1, plain), [3, 0], 'nearer without the wrapped line')
      await ev(`__pixel()`)
      await wait(`document.querySelector('[data-anchor="gap.${plain}.1.top"]').ariaValueNow === '4'`)
      assert.deepEqual(await open(1, plain), [4, 0], 'one pixel more for the old side')
      await letGo(pixel)
      await ev(`${section(plain)}.querySelector('.monaco-diff-editor').parentElement.style.width = ''`)
    }
    await wrap('off')
    await sleep(500)
    // Focus view folds the held row away.
    const hiding = await pull(file, 1, 'top', 0.75, { hold: true }) // a drag past half of a regular line opens it
    assert.deepEqual(await open(1), [1, 0])
    await key('f', 'KeyF')
    await sleep(400)
    assert.equal(await dragging(), 0, 'Focus view ends the drag')
    assert.equal(await ev(`document.querySelector('[data-anchor="gap.${file}.1.top"]').checkVisibility()`), false, 'its row is folded away')
    await move(hiding[0], hiding[1] + 3 * row, true)
    await sleep(100)
    await letGo(hiding)
    await key('f', 'KeyF')
    await sleep(900)
    assert.deepEqual(await open(1), [1, 0], 'its line stays open')

    // Held until its comparison is in and then let go, the text stays the same: Monaco compares nothing, so nothing may wait for it. While the
    // code on screen is not settled, a press on a gap would hold the page where it is, for ten seconds.
    const resting = await pull(plain, 1, 'top', 2, { hold: true })
    await sleep(900)
    await letGo(resting)
    await tall(1500)
    await ev(`(() => { const d = document.querySelector('main.diff'); d.scrollTop = d.scrollHeight })()`)
    await sleep(500)
    await press('docs/limits.txt', 3)
    await sleep(1500)
    const from = await scrolled()
    await ev(`document.querySelector('main.diff').scrollTop -= 60`)
    await sleep(300)
    assert.equal(await scrolled(), from - 60, 'the page scrolls again after a press')
    assert.deepEqual(logs.filter((x) => x.startsWith('EXC') && !x.startsWith('EXC Error: Soft Assertion Failed')), [])
    console.log(`PASS gaps ${name} late`)
    process.exit(0)
  }

  const tab = async () => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }) }
  const readsOf = (path) => ev(`__reads.filter((x) => x === '${path}').length`)
  const rowOf = async (path, text) => (await lines(path)).find(([, x]) => x.includes(text))?.[1]

  const shut = [0, ...range(9, 15), 0, ...range(19, 26), 0, ...range(80, 86)]
  // Closed: the row is as it was, and nothing was read for it.
  assert.equal(await ev(`${section(plain)}.querySelectorAll('.gap-btn[data-anchor]').length`), 2, 'drawn a screen ahead')
  assert.equal(await readsOf(plain), 0, 'nothing is read for the buttons')
  await ev(`window.__failRead = 'git merge-base failed: Command failed: git merge-base ${'b'.repeat(40)} ${'a'.repeat(40)}\\nfatal: Not a valid commit name ${'b'.repeat(40)}'`)
  await tall(2600)
  await sleep(700)
  assert.deepEqual(await buttons(file, 0), ['Show 8 skipped lines'])
  assert.deepEqual(await buttons(file, 1), ['Show 3 skipped lines'])
  assert.deepEqual(await buttons(file, 2), ['Show 53 skipped lines'])
  assert.deepEqual(await buttons(plain, 1), ['Show 11 skipped lines'])
  assert.deepEqual(await numbers(file), shut)
  const reads = await readsOf(file)
  assert.equal(reads, 2, 'each side once, for its colours')
  await capture('closed')

  // The row of skipped lines is one band over both columns and their numbers. A row that skips nothing stays grey, and only at its code.
  /** The colours at the left end of the numbers, and at the right end of the code, of the row with this text on a side, and at the numbers above and below it. */
  const painted = async (path, text, side) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    return ev(`(async () => {
      const on = ${section(path)}.querySelector('.editor.${side}'), box = on.getBoundingClientRect()
      const row = [...on.querySelectorAll('.lines-content > .view-lines > .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').startsWith(${JSON.stringify(text)})).getBoundingClientRect()
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob())
      const pen = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')
      pen.drawImage(image, 0, 0)
      const at = (x, y) => [...pen.getImageData(x, y, 1, 1).data].slice(0, 3)
      const y = row.top + 3
      return { numbers: at(box.left + 4, y), code: at(box.right - 12, y), above: at(box.left + 4, row.top - 5), below: at(box.left + 4, row.bottom + 5) }
    })()`)
  }
  const light = (rgb) => rgb.map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
  const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)
  const colour = (sel) => ev(`getComputedStyle(document.querySelector('${sel}')).color.match(/\\d+/g).slice(0, 3).map(Number)`)
  const icon = `[data-anchor="gap.${file}.1.all"]`
  const BAND = 1.15, ICON = 7, TEXT = 4.5 // the least contrast: of the band with the code around it (the grey row had 1.1), and on the band
  const band = async (text) => {
    for (const side of split ? ['original', 'modified'] : ['modified']) {
      const { numbers, code, above } = await painted(file, text, side)
      assert.deepEqual(numbers, code, `${side}: one band from the numbers to the end of the code`)
      assert.ok(contrast(numbers, above) >= BAND, `${side}: the band shows: ${contrast(numbers, above)}`)
      assert.ok(numbers[2] > numbers[0], `${side}: it is blue: ${numbers}`)
      assert.ok(contrast(await colour(icon), numbers) >= ICON, `the icon on it: ${contrast(await colour(icon), numbers)}`)
      assert.ok(contrast(await colour('.hunk-text'), numbers) >= TEXT, `the words on it: ${contrast(await colour('.hunk-text'), numbers)}`)
    }
  }
  await band('@@ -19,7')
  const none = await painted(plain, '@@ -1,', 'modified')
  assert.deepEqual(none.numbers, none.below, 'no band where nothing is skipped')
  assert.notDeepEqual(none.code, (await painted(file, '@@ -19,7', 'modified')).code, 'that row stays grey')

  // Focus view folds most rows away, and their buttons with them. They come back with the hidden lines.
  const astray = () => ev(`[...document.querySelectorAll('.gap-btn')].filter((b) => b.getBoundingClientRect().width).filter((b) => {
    const y = b.getBoundingClientRect().top + b.offsetHeight / 2
    return ![...b.closest('section').querySelectorAll('.view-line')].some((x) => /^(@@|Fold|Lines not)/.test(x.textContent) && Math.abs(x.getBoundingClientRect().top + 10 - y) < 8)
  }).map((b) => b.ariaLabel)`)
  assert.deepEqual(await astray(), [])
  await key('f', 'KeyF')
  await sleep(900)
  assert.deepEqual(await astray(), [], 'no button away from its row in Focus view')
  assert.ok((await buttons(file, 0)).length, 'a row that stays keeps its button')
  assert.deepEqual(await buttons(file, 1), [], 'a row folded away has none')
  await capture('focus')
  for (let i = 0; i < 6 && !(await buttons(file, 1)).length; i++) {
    const [x, y] = await ev(`(() => { const a = ${section(file)}.querySelector('.editor.modified .diff-hidden-lines .center a')?.getBoundingClientRect(); return a ? [a.x + a.width / 2, a.y + a.height / 2] : [0, 0] })()`)
    assert.ok(x, 'hidden lines to show')
    await click(x, y)
    await sleep(500)
  }
  assert.deepEqual(await buttons(file, 1), ['Show 3 skipped lines'])
  assert.deepEqual(await astray(), [], 'nor once hidden lines are shown')
  await key('f', 'KeyF')
  await sleep(900)
  assert.deepEqual(await buttons(file, 2), ['Show 53 skipped lines'])

  // One gap opens under its row, with the numbers of both sides, and closes again. The text read for the colours is used.
  await press(file, 1, split ? 'original' : 'modified')
  assert.deepEqual(await numbers(file), [0, ...range(9, 15), 0, ...range(16, 26), 0, ...range(80, 86)])
  assert.equal(await ev(`!!document.activeElement.closest('[aria-hidden=true]')`), false, 'the old side takes no focus')
  assert.equal(await rowOf(file, 'Fold'), 'Fold 3 lines')
  assert.deepEqual(await buttons(file, 1), ['Fold 3 lines'])
  assert.deepEqual((await lines(file)).find(([no]) => no === '17'), ['17', '  const coupon = cart.coupon ?? none'])
  await band('Fold 3')
  const opened = await painted(file, 'Fold 3', 'modified')
  assert.notDeepEqual(opened.below, opened.above, 'the opened lines are tinted')
  await capture('opened')
  await press(file, 1)
  assert.deepEqual(await numbers(file), shut)

  // An edge is dragged line by line, from either side in Split, and back. In every frame all of it fits together: the row and the rest of the
  // code in both columns, and the red, green and blank rows below. Monaco leaves those behind for 200 ms (moveDiff in editor/diff.ts, which
  // reaches into it): with a new Monaco that names its parts otherwise, frames are torn. And the edge stays with the pointer, to half a line.
  const mid = (top, bottom) => [0, ...range(9, 15), 0, ...range(19, 26 + top), 0, ...range(80 - bottom, 86)]
  const open = (k = 2, path = file) => ev(`['top', 'bottom'].map((x) => Number(document.querySelector('[data-anchor="gap.${path}.${k}.' + x + '"]').ariaValueNow))`)
  const fits = async () => { const now = await open(), seen = (await numbers(file)).join(); assert.ok(seen && `,${mid(...now).join()},`.includes(`,${seen},`), `${now} open, but shown: ${seen}`); return now } // a small window has a part of the lines
  const view = () => ev(`(() => { const d = document.querySelector('main.diff').getBoundingClientRect(), head = ${section(file)}.querySelector('.file-head').getBoundingClientRect(); return [Math.max(d.top, head.bottom), d.bottom] })()`)
  await ev(`addEventListener('pointermove', (e) => (window.__at = e.clientY), true)`)
  /** The frames of a drag as they are painted. */
  const watch = (path, k, which) => ev(`(() => {
    const s = ${section(path)}, frames = (window.__frames = []), d = document.querySelector('main.diff')
    const all = (side) => [...s.querySelectorAll('.editor.' + side + ' .view-line')]
    const top = (side, text) => all(side).find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(text))?.getBoundingClientRect().top
    const near = (sel, y) => y === undefined || [...s.querySelectorAll(sel)].some((x) => Math.abs(x.getBoundingClientRect().top - y) < 2)
    const box = s.querySelector('[data-anchor="gap.${path}.${k}.all"]').parentElement
    window.addEventListener('pointerdown', (e) => {
      const rect = box.getBoundingClientRect()
      window.__gapGrip = e.clientY - (${which === 'top'} ? rect.top : rect.bottom)
    }, { once: true, capture: true })
    const handle = s.querySelector('[data-anchor="gap.${path}.${k}.${which}"]')
    const bar = () => Number(handle.ariaValueNow)
    let turns = 0
    window.addEventListener('wheel', () => turns++, { passive: true, capture: true })
    const look = () => {
      if (window.__frames !== frames) return
      const at = window.__at, turned = turns
      setTimeout(() => { // after the paint of this frame, before the pointer moves on or the wheel turns
        if (window.__at !== at || turns !== turned) return
        const { top: y, bottom } = box.getBoundingClientRect(), head = s.querySelector('.file-head').getBoundingClientRect().bottom, end = d.getBoundingClientRect().bottom
        const row = ${path === file} ? top('modified', '@@ -79,7') : undefined, old = top('original', '@@ -79,7'), last = top('modified', 'close failed'), lastOld = top('original', "Error('close')")
        const seen = y > head && y < end - 60
        const grip = handle.getBoundingClientRect()
        const marker = grip.top + grip.height / 2 + (parseFloat(handle.style.getPropertyValue('--grip')) || 0)
        const code = ${path === file && k === 2 && which === 'top'} ? top('modified', 'export async function reserve') : undefined
        frames.push({ at, marker, code, edge: ${which === 'top'} ? y : bottom, n: bar(), scroll: d.scrollTop, below: top('modified', "log('close again'"), view: [head, end],
          torn: seen && row !== undefined && (Math.abs(row - y) > 2 || ${split} && old !== undefined && Math.abs(row - old) > 2 || last < end - 60 && !near('.editor.modified .line-insert', last) || ${split} && lastOld < end - 60 && !near('.editor.original .line-delete', lastOld)) })
      })
      requestAnimationFrame(look)
    }
    look()
  })()`)
  /** The rows each opened line takes, a card under it too, by its place in the gap. */
  const heights = new Map()
  const distances = []
  /** A drag by way of these places, in pixels from its start, one move each. In every frame the edge is where the pointer has it, to half the
   *  height of the line beside it, unless nothing is left to open or fold, or the pointer is out of the code. Gives the frames. */
  const follow = async (name, which, places, { path = file, k = 2, side, pause = 40, hold, during, pinBand, waitForText } = {}) => {
    const [x, y] = await edge(path, k, which, side)
    await move(x, y)
    await sleep(60)
    await watch(path, k, which)
    await hand('mousePressed', [x, y])
    const end = y + places.at(-1)
    for (const [i, by] of places.entries()) {
      await move(x, y + by, true)
      if (!pinBand || i < places.length - 1) await sleep(pause)
      await during?.(i)
    }
    if (pinBand) await wait(`(() => {
      const pinned = __frames.filter(({ at }) => Math.abs(at - ${end}) < 1)
      return pinned.some(({ n, scroll }) => n > 0 && n !== pinned[0].n && scroll !== pinned[0].scroll)
    })()`)
    else await sleep(120)
    const frames = await ev('(() => { const x = __frames; window.__frames = 0; return x })()')
    if (!hold) await letGo([x, end])
    assert.deepEqual(frames.filter((x) => x.torn), [], `${name}: torn frames`)
    if (pinBand) {
      const pinned = frames.filter(({ at }) => Math.abs(at - end) < 1)
      assert.ok(pinned.some((x) => x.n > 0), `${name}: lines are open while it scrolls`)
      assert.deepEqual(pinned.filter(({ at, edge, view: [top, bottom] }) => edge !== Math.max(top, Math.min(bottom, at))), [],
        `${name}: painted band under the pointer in the view`)
    }
    const [grip, other] = [await ev('window.__gapGrip'), (await open(k, path))[which === 'top' ? 1 : 0]]
    assert.ok(Number.isFinite(grip), `${name}: the pointer took the edge`)
    const high = heights.get(path + k) ?? []
    const size = high.length
    const first = waitForText ? frames.findIndex(({ n }) => n > 0) : 0
    assert.ok(first >= 0, `${name}: the source arrived during the drag`)
    const far = frames.slice(first).map(({ at, edge, n, view }) => {
      const goal = at - grip, off = Math.abs(goal - edge), away = which === 'top' ? goal - edge : edge - goal
      if (goal < view[0] || goal > view[1] || (n === 0 && away < 0) || (n === size - other && away > 0)) return [0, 1]
      const beside = which === 'top' ? [high[n - 1], high[n]] : [high[size - n], high[size - n - 1]]
      return [off, Math.max(row, ...beside.filter(Boolean)), n]
    })
    const worst = far.reduce((a, b) => (b[0] > a[0] ? b : a))
    distances.push(`${name}: ${Math.round(worst[0] * 10) / 10} px`)
    const bad = far.filter(([off, height]) => off > height / 2 + 1)
    assert.deepEqual(bad, [], `${name}: the edge left the pointer (${bad.length} of ${far.length} frames; distance, height of the line, lines open)`)
    return frames
  }
  /** Notes how high each line of a gap is, while all of it is open. */
  const measure = async (path, k, size) => {
    await press(path, k)
    heights.set(path + k, await ev(`import('/vendor/monaco/monaco.js').then(({ editor }) => {
      const ed = editor.getDiffEditors().find((x) => ${section(path)}.contains(x.getContainerDomNode())).getModifiedEditor()
      const label = document.querySelector('[data-anchor="gap.${path}.${k}.all"]').ariaLabel
      const header = ed.getModel().getLinesContent().indexOf(label) + 1
      if (!header) throw new Error('Cannot measure the opened gap: ' + label)
      return Array.from({ length: ${size} }, (_, i) => ed.getTopForLineNumber(header + i + 2) - ed.getTopForLineNumber(header + i + 1))
    })`))
    assert.ok(heights.get(path + k).every((x) => x >= row), 'every line measured')
    await press(path, k)
  }
  const steps = (...ends) => ends.flatMap((to, i) => { const from = ends[i - 1] ?? 0; return Array.from({ length: 12 }, (_, j) => from + (to - from) * (j + 1) / 12) }).map((x) => x * row)
  const rowTo = async (height, y, k = 2) => { // the row of a gap at a height of the window
    await tall(height)
    await sleep(300)
    for (let i = 0; i < 3; i++) { await ev(`(() => { const d = document.querySelector('main.diff'); d.scrollTop += document.querySelector('[data-anchor="gap.${file}.${k}.all"]').getBoundingClientRect().top - ${y} })()`); await sleep(150) }
  }
  // A closed edge takes the first direction. Only its opened lines keep that direction after release.
  const bandY = (path = file, k = 2) => ev(`Math.round(${section(path)}.querySelector('[data-anchor="gap.${path}.${k}.all"]').parentElement.getBoundingClientRect().top)`)
  const gripDrag = async (which, offsets, { path = file, k = 2, watching = false } = {}) => {
    const [x, y] = await edge(path, k, which)
    const start = await bandY(path, k)
    await move(x, y)
    if (watching) await watch(path, k, which)
    await hand('mousePressed', [x, y])
    const samples = []
    for (const offset of offsets) {
      await move(x, y + offset, true)
      await sleep(45)
      const grip = await ev(`(() => {
        const b = document.querySelector('[data-anchor="gap.${path}.${k}.${which}"]')
        const r = b.getBoundingClientRect()
        return r.top + r.height / 2 + (parseFloat(b.style.getPropertyValue('--grip')) || 0)
      })()`)
      samples.push([await open(k, path), await bandY(path, k) - start, Math.abs(grip - y - offset)])
      if (watching && path === file && samples.length === 1) await capture('outward')
      if (watching && path !== file && offset === 100) {
        // A card can gain height asynchronously with no pointer event.
        await ev(`(() => {
          const inner = document.querySelector('#card-terminal-card').closest('.zone-inner')
          inner.style.minHeight = (inner.offsetHeight + 64) + 'px'
        })()`)
        await sleep(220)
      }
    }
    if (watching && path !== file) {
      await sleep(220)
      const frames = await ev('(() => { const frames = __frames; window.__frames = 0; return frames })()')
      const opening = frames.filter(({ at, n }) => at > y && n < 8)
      assert.ok(opening.some(({ n }) => n > 0), 'painted frames include opened lines during the card layout')
      const largest = Math.max(...opening.map(({ at, marker }) => Math.abs(at - marker)))
      console.log('Largest painted card drag distance:', largest, JSON.stringify(opening.filter(({ at, marker }) => Math.abs(at - marker) > 1).slice(0, 6)))
      assert.ok(largest <= 1, `the edge follows the pointer through the card layout: ${largest}px`)
    }
    await letGo([x, y + offsets.at(-1)])
    return samples
  }
  const geometry = await ev(`[innerHeight, document.querySelector('main.diff').scrollTop]`)
  await rowTo(900, 400)
  await measure(file, 2, 53)
  await rowTo(900, 400)
  const sizes = heights.get(file + 2)
  const [first, second, third] = sizes
  const three = first + second + third + 1, two = first + second + 1
  const topAnchor = `[data-anchor="gap.${file}.2.top"]`
  await ev(`document.querySelector('${topAnchor}').focus({ preventScroll: true })`)
  const outward = await gripDrag('top', [-three, 0, three, 0], { watching: true })
  const paintedOutward = await ev('(() => { const frames = __frames; window.__frames = 0; return frames })()')
  const opening = paintedOutward.filter(({ n, code }) => n > 0 && code !== undefined)
  assert.ok(opening.length, 'painted frames contain the opening code')
  const torn = opening.filter(({ code, marker, torn }) => torn || Math.abs(code - marker) > row / 2)
  assert.deepEqual(outward.map(([shown, band]) => [shown, band]), [[[3, 0], 0], [[0, 0], 0], [[0, 0], 0], [[0, 0], 0]])
  assert.ok(outward[0][2] <= row / 2, 'outward, the grabbed code follows the pointer')
  assert.equal(await ev(`document.activeElement.matches('${topAnchor}')`), true, 'a drag keeps the keyboard focus')
  const inward = await gripDrag('top', [three, two])
  assert.deepEqual(inward.map(([shown, band]) => [shown, band]), [[[3, 0], three], [[2, 0], two]])
  assert.ok(inward.every((sample) => sample[2] <= row / 2), 'inward, the gap follows the pointer')
  assert.deepEqual([...await gripDrag('top', [-second]), ...await gripDrag('top', [second])].map(([shown]) => shown), [[1, 0], [2, 0]], 'grabbed again and pulled the other way first, it folds')
  const again = await gripDrag('top', [third, -two])
  assert.deepEqual(again.map(([shown]) => shown), [[3, 0], [0, 0]], 're-grabbing remembers the opening direction')
  await type('ArrowDown')
  assert.deepEqual(await open(), [1, 0])
  assert.deepEqual((await gripDrag('top', [-second, first + 1])).map(([shown]) => shown), [[2, 0], [0, 0]], 'keyboard opening uses the outward default')
  assert.deepEqual((await gripDrag('bottom', [sizes.at(-1) + sizes.at(-2) + 1, 0])).map(([shown, band]) => [shown, band]), [[[0, 2], 0], [[0, 0], 0]])
  const focusSeen = async () => {
    const [top, bottom] = await view()
    return ev(`(() => { const r = document.activeElement.getBoundingClientRect(); return r.height > 0 && r.top >= ${top} - 1 && r.bottom <= ${bottom} + 1 })()`)
  }
  await rowTo(500, 280)
  await ev(`document.querySelector('${topAnchor}').focus({ preventScroll: true })`)
  const focused = []
  for (const [code, count] of [['PageDown', 20], ['PageDown', 40], ['End', 53]]) {
    await type(code)
    assert.deepEqual(await open(), [count, 0])
    if (code === 'End') assert.equal(await ev('document.activeElement.dataset.anchor'), `gap.${file}.2.all`)
    focused.push(await focusSeen())
  }
  await rowTo(900, 400)
  await press(file, 2)
  // The band is the last modified line if nothing follows it but a deletion.
  const deletion = 'docs/deleted-end.txt'
  await ev(`(() => {
    window.__beforeDeletion = __text
    const r = JSON.parse(__text)
    r.files.splice(1, 0, { path: '${deletion}', status: 'modified', hunks: [
      { header: '@@ -1,1 +1,1 @@', lines: [{ type: 'ctx', oldNo: 1, newNo: 1, text: 'First' }] },
      { header: '@@ -10,1 +9,0 @@', lines: [{ type: 'del', oldNo: 10, text: 'Last' }] }
    ] })
    const kept = ['First', ...Array.from({ length: 8 }, (_, i) => 'Skipped ' + (i + 2) + (i === 6 ? ' with a long line to wrap'.repeat(8) : ''))]
    __texts['${deletion}'] = [[...kept, 'Last'].join('\\n'), kept.join('\\n')]
    __replace(JSON.stringify(r))
  })()`)
  await wait(`(() => { const d = document.querySelector('main.diff'), s = ${section(deletion)}; if (!s) return false; d.scrollTop += s.getBoundingClientRect().top - 220; return !!s.querySelector('[data-anchor="gap.${deletion}.1.bottom"]') })()`)
  await sleep(200)
  const terminal = []
  for (const offset of [5, -5]) {
    const [sample] = await gripDrag('bottom', [offset, 0], { path: deletion, k: 1 })
    terminal.push(sample[1])
  }
  const checks = { terminal, focused, torn: torn.length }
  console.log('Gap review checks:', JSON.stringify(checks))
  assert.deepEqual(checks, { terminal: [0, -5], focused: [true, true, true], torn: 0 })
  // Opening the final skipped line moves its card from the band to the line.
  await ev(`(() => {
    const r = JSON.parse(__text)
    r.findings = [
      { id: 'before-terminal', file: '${file}', line: 12, kind: 'pre-existing', severity: 'warning', title: 'Keep the earlier file open', message: 'Seeded.', thread: [] },
      { id: 'terminal-card', file: '${deletion}', line: 9, kind: 'pre-existing', severity: 'warning', title: 'Check the final skipped line', message: 'Seeded card on the line next to the deletion.', thread: [] },
      { id: 'after-terminal', file: '${plain}', line: 20, kind: 'pre-existing', severity: 'warning', title: 'Keep the later file open', message: 'Seeded.', thread: [] },
    ]
    __replace(JSON.stringify(r))
  })()`)
  await tall(700)
  await wait(`(() => {
    const d = document.querySelector('main.diff'), s = ${section(deletion)}
    if (!s) return false
    d.scrollTop += s.getBoundingClientRect().top - 180
    return !!s.querySelector('#card-terminal-card')
  })()`)
  await sleep(300)
  await ev(`(() => {
    const d = document.querySelector('main.diff')
    d.scrollTop += document.querySelector('[data-anchor="gap.${deletion}.1.bottom"]').getBoundingClientRect().top - 235
  })()`)
  await sleep(300)
  assert.ok(await ev(`(() => { const d = document.querySelector('main.diff'); return d.scrollTop > 50 && d.scrollTop + d.clientHeight < d.scrollHeight - 50 })()`), 'terminal drag starts in the middle of the page')
  const withCard = await gripDrag('bottom', split ? Array.from({ length: 34 }, (_, i) => (i + 1) * 5) : [5, row + 6, 100, 170, 0],
    { path: deletion, k: 1, watching: split })
  console.log('Terminal outward with card:', JSON.stringify(withCard))
  assert.ok(withCard.some(([[, n]]) => n > 0 && n < 8), 'the terminal drag opens at least one whole line')
  assert.deepEqual(withCard.map(([, band]) => band), withCard.map(() => 0), 'the terminal band stays in place as the card moves onto the opened line')
  await ev('__replace(__beforeDeletion)')
  await sleep(200)
  await ev('document.activeElement.blur()')
  await tall(geometry[0])
  await ev(`document.querySelector('main.diff').scrollTop = ${geometry[1]}`)
  await sleep(200)

  await measure(file, 2, 53)
  if (split) assert.ok(heights.get(file + 2).some((x) => x > row), 'some lines wrap')
  const down = await follow('upper edge, slow, down and back', 'top', steps(9, 2, 6), { side: split ? 'original' : 'modified' })
  assert.ok(new Set(down.map((x) => x.n)).size >= 6, 'line by line')
  if (split) assert.deepEqual((await numbers(file, 'original')).filter((n) => n > 25 && n < 79), range(26, 25 + (await open())[0]))
  assert.ok((await fits())[0] >= 3)
  await follow('upper edge, fast', 'top', [25, 3, 30, 0].map((x) => x * row), { pause: 130 })
  await fits()
  // A comparison that began before the drag ends in the middle of it: it knows nothing of the lines since.
  await ev('window.__held = []')
  await ev(`document.querySelector('[data-anchor="gap.${file}.2.top"]').focus()`)
  await type('ArrowDown')
  await wait('__held.length === 1')
  await follow('a late comparison', 'top', steps(9), { during: async (i) => { if (i === 6) await ev('__held.shift()()') } })
  await ev('(__held.forEach((x) => x()), window.__held = undefined)')
  await sleep(500)
  await follow('upper edge, back over the start', 'top', steps(-20, 2, -20))
  assert.deepEqual(await fits(), [0, 0])
  // The lower edge leaves the code below it where it is: the page scrolls instead, also where it has nothing left to scroll.
  // A shorter viewport can take width for a scrollbar. Measure wrapping at this height too.
  await rowTo(900, 600)
  await measure(file, 2, 53)
  await rowTo(900, 600)
  const up = await follow('lower edge, slow, up and back', 'bottom', steps(-9, -2, -6))
  assert.equal(new Set(up.map((x) => Math.round(x.below))).size, 1, 'the code below stands still')
  await fits()
  await follow('lower edge, fast', 'bottom', [-15, 2, -18, 3].map((x) => x * row), { pause: 130 })
  await fits()
  await press(file, 2)
  await press(file, 2)
  // Over the whole gap: the edge waits at the end for the pointer. The row stays between until it is let go; then it stands above its lines, which stay.
  await tall(2600)
  await sleep(500)
  const all = heights.get(file + 2).reduce((a, b) => a + b, 0) / row
  await follow('past the end and back', 'top', steps(all + 12, all - 6, all + 12), { hold: true })
  assert.deepEqual(await numbers(file), mid(53, 0))
  const [ex, ey] = await edge(file, 2, 'top')
  const lastLine = () => ev(`[...${section(file)}.querySelectorAll('.editor.modified .margin .line-numbers')].find((x) => x.textContent === '79').getBoundingClientRect().top`)
  const stood = await lastLine()
  await letGo([ex, ey + 12 * row])
  assert.ok(Math.abs(await lastLine() - stood) <= 1, 'the lines stay when the row goes above them')
  assert.deepEqual(await numbers(file), [0, ...range(9, 15), 0, ...range(19, 26), 0, ...range(27, 86)])
  assert.deepEqual(await buttons(file, 2), ['Fold 53 lines'])
  assert.equal(await ev(`[...document.querySelectorAll('[data-anchor^="gap.${file}.2."][role=separator]')].some((x) => x.checkVisibility())`), false, 'no edge once all is open')
  await press(file, 2)
  assert.deepEqual(await numbers(file), shut)
  // At the end of the view the code scrolls along and lines keep coming, then go again.
  await rowTo(700, 400)
  const [head, foot] = await view()
  const [, gy] = await edge(file, 2, 'top')
  const room = (foot - gy) / row
  await follow('at the bottom of the view', 'top', [(foot - 8 - gy) / 2, foot - 8 - gy], {
    pause: 500,
    pinBand: true,
    during: async (i) => {
      if (i !== 1) return
      // Auto-scroll advances per frame, and wrapping changes how many frames a line takes.
      const [before] = await open()
      await wait(`Number(document.querySelector('${topAnchor}').ariaValueNow) > ${room}`)
      console.log('Gap auto-scroll:', JSON.stringify({ before, after: (await open())[0], room }))
    },
  })
  assert.ok((await fits())[0] > room, 'more lines than the view had room for')
  // Leave lines for the auto-scroll to close after the pointer reaches the top.
  await rowTo(700, head + 8 + 6 * row)
  const [, hy] = await edge(file, 2, 'top')
  await follow('at the top of the view', 'top', [(head + 8 - hy) / 2, head + 8 - hy], { pinBand: true })
  if ((await open())[0]) {
    await rowTo(700, 400)
    await follow('back', 'top', steps(-60))
  }
  assert.deepEqual(await fits(), [0, 0])
  // The wheel turns meanwhile: the lines make up for it.
  await rowTo(700, 400)
  await follow('the wheel during a drag', 'top', steps(8), { during: async (i) => { if (i % 3 === 2) { await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 900, y: 400, deltaX: 0, deltaY: i % 2 ? 45 : -30, buttons: 1 }); await sleep(120) } } })
  await fits()
  await follow('back', 'top', steps(-60))
  // Before the first hunk there is nothing above to go on from. A press on the edge shows 20 lines, here all.
  await tall(2600)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(500)
  assert.deepEqual(await numbers(file), shut)
  assert.equal(await ev(`document.querySelector('[data-anchor="gap.${file}.0.top"]').checkVisibility()`), false)
  await click(...await edge(file, 0, 'bottom'))
  await sleep(500)
  assert.deepEqual((await numbers(file)).slice(0, 10), [0, ...range(1, 9)])
  await press(file, 0)

  // By keyboard, one set of stops for both columns: the edge keeps the focus while it moves, and the button takes it once all is open.
  assert.equal(await ev(`[...document.querySelector('[data-anchor="gap.${file}.2.all"]').parentElement.querySelectorAll('*')].filter((x) => x.tabIndex >= 0 && x.checkVisibility()).length`), 3)
  const on = () => ev(`(({ dataset, ariaValueNow, ariaValueMax }) => [dataset.anchor?.split('.').at(-1), Number(ariaValueNow), Number(ariaValueMax)])(document.activeElement)`)
  await ev(`document.querySelector('[data-anchor="gap.${file}.2.top"]').focus()`)
  assert.ok(await ev('document.activeElement.ariaLabel'), 'the edge has a name')
  for (const [code, n] of [['ArrowDown', 1], ['PageDown', 21], ['ArrowUp', 20], ['PageUp', 0], ['ArrowDown', 1], ['Home', 0]]) {
    await type(code)
    assert.deepEqual(await on(), ['top', n, 53], code)
    assert.deepEqual(await numbers(file), mid(n, 0), code)
  }
  await ev(`document.querySelector('[data-anchor="gap.${file}.2.bottom"]').focus()`)
  await type('ArrowUp')
  assert.deepEqual(await on(), ['bottom', 1, 53])
  assert.deepEqual(await numbers(file), mid(0, 1))
  await type('End')
  assert.equal(await ev('document.activeElement.ariaLabel'), 'Fold 53 lines')
  await enter()
  await sleep(700)
  assert.deepEqual(await numbers(file), shut)

  // A screen reader's press comes without a pointer: 20 lines, as a press by mouse.
  await ev(`document.querySelector('[data-anchor="gap.${file}.2.top"]').click()`)
  await sleep(300)
  assert.deepEqual(await open(), [20, 0])
  await ev(`document.querySelector('[data-anchor="gap.${file}.2.top"]').focus()`)
  await type('Home')

  // In Focus view the lines are quiet ones that Monaco folds again after each diff: an edge that is held still leaves the code and the page as they are.
  await tall(1600)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await key('f', 'KeyF')
  await sleep(900)
  for (let i = 0; i < 6 && !(await buttons(file, 2)).length; i++) {
    await click(...await ev(`(() => { const a = [...${section(file)}.querySelectorAll('.editor.modified .diff-hidden-lines .center a')].at(-1).getBoundingClientRect(); return [a.x + a.width / 2, a.y + a.height / 2] })()`))
    await sleep(500)
  }
  const still = async () => [await open(), await ev(`document.querySelector('main.diff').scrollTop`), Math.round((await edge(file, 2, 'top'))[1])]
  const kept = await pull(file, 2, 'top', 5, { hold: true })
  const rest = await still()
  assert.ok(rest[0][0] >= 3, `lines open in Focus view: ${rest}`)
  await sleep(1000)
  assert.deepEqual(await still(), rest, 'after a second of rest in Focus view: lines open, scroll place, edge')
  await letGo(kept)
  assert.deepEqual(await still(), rest)
  await ev(`document.querySelector('[data-anchor="gap.${file}.2.top"]').focus()`)
  await type('ArrowDown')
  await sleep(500)
  assert.deepEqual((await still()).slice(0, 2), [[rest[0][0] + 1, 0], rest[1]], 'a key moves the edge alone')
  await capture('focus-drag')
  await type('Home')
  await key('f', 'KeyF')
  await sleep(900)
  await tall(2600)
  await sleep(500)
  assert.deepEqual(await numbers(file), shut)

  // A press on an edge without a drag shows 20 lines, until what is left opens at once. The old side is one line behind there.
  for (const which of ['top', 'bottom']) {
    const at = await edge(file, 2, which)
    await click(...at)
    await sleep(500)
  }
  const twenty = [0, ...range(9, 15), 0, ...range(19, 46), 0, ...range(60, 86)]
  assert.deepEqual(await numbers(file), twenty)
  if (split) assert.deepEqual(await numbers(file, 'original'), [0, ...range(9, 15), 0, ...range(19, 45), 0, ...range(59, 85)])
  assert.deepEqual(await buttons(file, 2), ['Show 13 skipped lines'])
  assert.equal(await readsOf(file), reads, 'a version is read once')
  await capture('steps')

  // The review is written again, as for an answer: the lines stay open. The change itself is what it was.
  await ev(`(() => { const r = JSON.parse(window.__text); r.findings.push({ id: 'f', file: '${file}', line: 31, kind: 'pre-existing', severity: 'warning', title: 'Nothing tells which step failed', message: 'Seeded.', thread: [] }); window.__replace(JSON.stringify(r)) })()`)
  await wait(`!!document.querySelector('.card')`)
  await sleep(700)
  assert.deepEqual(await numbers(file), twenty)
  assert.deepEqual(await ev(`[...${section(file)}.querySelectorAll('.plus, .minus')].slice(0, 2).map((x) => x.textContent).sort()`), ['+4', '−3'])
  // Its history is asked about by the number the line had.
  await ev("window.__of = []; window.__handlers['history.find'] = async (input) => (__of.push(input.line), { rows: [] })")
  const reserve = await ev(`import('/vendor/monaco/monaco.js').then(({ editor }) => {
    const ed = editor.getDiffEditors().find((x) => ${section(file)}.contains(x.getContainerDomNode())).getModifiedEditor()
    const lineNumber = ed.getModel().getLinesContent().findIndex((line) => line.includes("post('/reserve'")) + 1
    if (!lineNumber) return false
    ed.setPosition({ lineNumber, column: 1 })
    ed.focus()
    return true
  })`)
  assert.ok(reserve, 'the opened line can take the keyboard')
  for (let i = 0; i < 5 && !(await ev('__of.length')); i++) { // the new card can still move the lines
    await sleep(400)
    await key('t', 'KeyT')
    await sleep(600)
  }
  assert.deepEqual(await ev('__of'), [28])
  await key('Escape', 'Escape')

  // A card stands on a line of the gap: the edge passes it as one high line, and it is under the pointer again behind it.
  for (let i = 0; i < 2; i++) { await ev(`document.querySelector('[data-anchor="gap.${file}.2.${i ? 'bottom' : 'top'}"]').focus()`); await type('Home') }
  await measure(file, 2, 53)
  assert.ok(heights.get(file + 2)[4] > 3 * row, 'the card counts with its line')
  const card = heights.get(file + 2).slice(0, 9).reduce((a, b) => a + b, 0) / row
  await follow('upper edge over a card and back', 'top', steps(card, 0.5, card))
  assert.ok((await fits())[0] > 6)
  await ev(`document.querySelector('[data-anchor="gap.${file}.2.top"]').focus()`)
  await type('Home')
  for (const which of ['top', 'bottom']) { await click(...await edge(file, 2, which)); await sleep(500) }

  // Focus view keeps what the person opened, and the row moves over the lines when all are open: the code being read stands still.
  await key('f', 'KeyF')
  await sleep(900)
  assert.deepEqual((await numbers(file)).filter((n) => n > 26 && n < 80), [...range(27, 46), ...range(60, 79)])
  await key('f', 'KeyF')
  await sleep(900)
  await tall(500)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await wait(`(() => { const d = document.querySelector('main.diff'), b = document.querySelector('[data-anchor="gap.${file}.2.all"]')?.getBoundingClientRect(); if (b?.width && b.top < 420) return true; d.scrollTop += 60; return false })()`)
  await sleep(700)
  const place = await ev(`(() => { const x = [...document.querySelectorAll('.editor.modified .view-line')].map((x) => [x.textContent, x.getBoundingClientRect().top]).filter(([, y]) => y > 200).sort((a, b) => a[1] - b[1])[0]; return x })()`)
  assert.ok(place)
  await press(file, 2)
  const now = await ev(`[...document.querySelectorAll('.editor.modified .view-line')].filter((x) => x.textContent === ${JSON.stringify(place[0])}).map((x) => x.getBoundingClientRect().top)`)
  assert.ok(now.some((y) => Math.abs(y - place[1]) <= 1), `the code being read stood still: ${place} ${now}`)

  // Without a finding all files are open again.
  await ev(`(() => { const r = JSON.parse(window.__text); r.findings = []; window.__replace(JSON.stringify(r)) })()`)

  // The file is read when the edge is used. Only after it arrives can the lines open under the pointer.
  await tall(2600)
  await sleep(500)
  const shutPlain = [...range(1, 5), ...range(17, 23), ...range(33, 39)]
  const note = () => ev(`${section(plain)}.querySelector('.view-lines').textContent.includes('Note\\u00a07')`)
  await ev(`window.__late = new Promise((r) => (window.__arrive = r)); 0`)
  const failed = await pull(plain, 1, 'top', 3, { hold: true })
  assert.deepEqual((await numbers(plain)).filter(Boolean), shutPlain)
  assert.equal(await note(), false)
  await ev(`__arrive()`)
  await wait(`${section(plain)}.textContent.replaceAll('\\u00a0', ' ').includes('Lines not shown')`)
  assert.deepEqual((await numbers(plain)).filter(Boolean), shutPlain, 'a read that fails ends the drag')
  await move(failed[0], failed[1] + 40, true)
  await sleep(150)
  await letGo(failed)
  assert.deepEqual((await numbers(plain)).filter(Boolean), shutPlain)
  await ev(`window.__wasFailing = __failRead; window.__failRead = undefined; window.__late = new Promise((r) => (window.__arrive = r)); 0`)
  heights.set(plain + 1, Array(11).fill(row).map((x, i) => (i === 3 && split ? 4 * x : x))) // the ninth note wraps, once its text is there
  await follow('the text comes in late', 'top', [1, 2, 3, 4, 5, 6, 6, 6, 6, 5].map((x) => x * row), { path: plain, k: 1, pause: 80, waitForText: true, during: async (i) => {
    if (i === 5) { assert.equal(await note(), false); assert.equal((await open(1, plain))[0], 0) }
    if (i === 6) await ev(`__arrive()`)
    if (i === 8) assert.equal(await note(), true, 'under the pointer')
  } })
  // Another commit: closed, and to be read again.
  await ev(`(() => { window.__failRead = __wasFailing; const r = JSON.parse(window.__text); r.repo.headSha = r.repo.head = 'e'.repeat(40); r.repo.base = r.repo.mergeBase = '9'.repeat(40); window.__replace(JSON.stringify(r)) })()`)
  await sleep(900)

  // Why a gap does not open stands in its row, and another press tries again. A text of another version never shows.
  await tall(2600)
  await sleep(500)
  await press(plain, 1)
  assert.deepEqual((await numbers(plain)).filter(Boolean), shutPlain)
  assert.match(await rowOf(plain, 'Lines not shown'), /^Lines not shown: commit not found here\. /) // the rest can be on a wrapped line
  assert.match(await ev(`(({ title, ariaDescription }) => title || ariaDescription)(document.querySelector('[data-anchor="gap.${plain}.1.all"]'))`), /^Show 11 skipped lines\nLines not shown: commit not found here\. Run git fetch\.\ngit merge-base failed: .*\nfatal: Not a valid commit name b+$/)
  await capture('failed')
  await ev(`window.__failRead = undefined; window.__kept = __texts['${plain}']; __texts['${plain}'] = __kept.map((x) => 'One more\\n' + x)`)
  await press(plain, 1)
  assert.match(await rowOf(plain, 'Lines not shown'), /another file version/)
  assert.deepEqual((await numbers(plain)).filter(Boolean), shutPlain)

  // By keyboard: Tab reaches the button, Enter opens, and the first opened line has the focus. A later commit closes everything.
  await ev(`${section(plain)}.querySelector('.file-head button:last-of-type').focus()`)
  for (let i = 0; i < 12 && !(await ev(`!!document.activeElement.closest('.gap-btn')`)); i++) { await tab(); await sleep(60) }
  assert.equal(await ev('document.activeElement.ariaLabel'), 'Show 11 skipped lines')
  await ev(`(() => { __texts['${plain}'] = __kept; window.__failRead = 'Orca is busy'; const r = JSON.parse(window.__text); r.repo.headSha = r.repo.head = 'c'.repeat(40); r.repo.base = r.repo.mergeBase = 'd'.repeat(40); window.__replace(JSON.stringify(r)) })()`)
  await sleep(900)
  assert.deepEqual(await numbers(file), shut, 'a new commit closes the gaps')
  // A file that can't be read says so once, at both of its gaps. Once it is read for one of them, neither says so.
  const cannot = async () => (await lines(plain)).filter(([, x]) => x.startsWith('Lines not shown')).length
  await press(plain, 2)
  await press(plain, 1)
  assert.equal(await cannot(), 2)
  assert.deepEqual(await ev(`[...document.querySelectorAll('.question-status > *')].map((x) => x.textContent).filter((x) => x.includes('not shown'))`), ["Lines not shown: Couldn't read the file. Try again."])
  await ev(`window.__failRead = undefined`)
  await ev(`document.querySelector('[data-anchor="gap.${plain}.1.all"]').focus()`)
  await enter()
  await wait(`${section(plain)}.querySelector('.view-lines').textContent.includes('Note\\u00a010')`)
  await sleep(500)
  assert.deepEqual(await numbers(plain), [0, ...range(1, 5), 0, ...range(6, 23), 0, ...range(33, 39)])
  assert.equal(await cannot(), 0, 'the other gap no longer says that the file could not be read')
  assert.equal(await ev(`!!document.activeElement.closest('.editor.modified') && !document.activeElement.closest('.gap-btn')`), true)

  // Orca drops the frame when another file tab is shown. Back, the gaps are closed, and the line that was read is where it was; one that is hidden now gives way to the next.
  for (const [no, below] of [[83, -20], [50, 60]]) {
    await tall(2600)
    await sleep(500)
    await press(file, 2)
    assert.deepEqual((await numbers(file)).slice(-60), range(27, 86))
    await sleep(1200) // the press holds the code where it is for a while
    await ev(`document.querySelector('main.diff').scrollTop = 0`)
    await sleep(300)
    const top = () => ev(`[...${section(file)}.querySelectorAll('.editor.modified .margin .line-numbers')].map((x) => [Number(x.textContent), Math.round(x.getBoundingClientRect().top)])`)
    const down = await wait(`[...${section(file)}.querySelectorAll('.editor.modified .margin .line-numbers')].find((x) => Number(x.textContent) === ${no})?.getBoundingClientRect().top`)
    await tall(500)
    await ev(`(() => { const d = document.querySelector('main.diff'); d.scrollTop = ${down} - d.getBoundingClientRect().top - ${below} })()`)
    await sleep(800)
    const was = (await top()).find(([n]) => n === no)[1]
    await capture(`left-${no}`)
    await ev('window.__left = true')
    await cdp('Page.reload')
    await wait(`!window.__left && document.querySelectorAll('.gap-btn').length > 1`)
    await sleep(2000)
    await capture(`back-${no}`)
    const now = (n) => top().then((all) => all.find((x) => x[0] === n)?.[1])
    if (no === 83) assert.ok(Math.abs(await now(83) - was) <= 1, `line 83 is where it was: ${await now(83)} ${was}`)
    else assert.ok(await now(80) <= was && await now(80) >= was - below, `line 80 is where the first line on screen was: ${await now(80)} ${was}`)
  }

  // Back from a commit's tab, the history of a line in the diff is open again. That of an opened line is not: its line is folded, and it would be asked about as a new line of this change.
  // After the reloads above: they put the first review back, and a history of the later commit would stay closed for that reason.
  const historyOf = () => ev(`JSON.parse(sessionStorage.historyOf ?? '[]')`)
  for (const [text, skipped, asked] of [['const paid = await pay', false, 22], ["post('/reserve'", true, 28]]) {
    await tall(2600)
    await sleep(500)
    if (skipped) await press(file, 2)
    await sleep(1200)
    await ev(`sessionStorage.removeItem('historyOf'), sessionStorage.removeItem('commitOpened')`)
    await click(...await at(text))
    await sleep(400)
    await key('t', 'KeyT')
    await wait(`!!document.querySelector('.line-history .lh-commit')`)
    assert.deepEqual(await historyOf(), [asked])
    await wait(`document.querySelector('.line-history .lh-file')?.checkVisibility()`)
    await sleep(500)
    await click(...await ev(`(() => { const b = document.querySelector('.line-history .lh-file').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`))
    await wait('sessionStorage.commitOpened')
    await ev(`sessionStorage.removeItem('historyOf'), window.__left = true`)
    await cdp('Page.reload')
    await wait(`!window.__left && document.querySelectorAll('.gap-btn').length > 1`)
    await sleep(2000)
    await capture(`history-${skipped ? 'skipped' : 'diff'}`)
    assert.deepEqual(await historyOf(), skipped ? [] : [asked], skipped ? 'asks nothing' : 'asks about the same line')
    assert.equal(await ev(`!!document.querySelector('.line-history')`), !skipped)
    if (!skipped) await key('Escape', 'Escape')
  }
  assert.deepEqual(logs.filter((x) => x.startsWith('EXC') && !x.startsWith('EXC Error: Soft Assertion Failed')), [])
  console.log(`The farthest the edge was from the pointer (a line is ${row} px): ${distances.join('; ')}`)
  console.log(`PASS gaps ${name}`)
  process.exit(0)
}
