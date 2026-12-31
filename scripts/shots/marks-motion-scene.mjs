import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// What goes from one place to the next: the mark of the current row, the rows a skill leaves in the list, the chosen option in View settings, the card
// of the first steps, a toast that is closed. Each is held at a moment of its own motion, never waited for.
export async function scene({ ev, cdp, sleep, OUT, logs }) {
  const until = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const shot = async (name) => writeFileSync(join(OUT, `marks-motion-${name}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const reduce = (on) => cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'reduce' : 'no-preference' }] })
  const find = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const press = (selector) => `${find(selector)}.click()`
  const key = (letter) => `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '${letter}', code: 'Key${letter.toUpperCase()}', bubbles: true }))`
  const motions = `document.getAnimations().filter((a) => a.effect.target.closest('.plist, .ac-menu .segmented, .ac-levels, .feature-guide, .workspace-toast-slot > [inert]') && a.constructor === Animation)`
  /** `act`, then the motions it started all but stopped at `ms`: what `read` says there. */
  const at = (ms, act, read) => ev(`(async () => { ${act}; await 0; for (const a of ${motions}) { a.playbackRate = 1e-6; a.currentTime = ${ms} } return ${read} })()`)
  /** `act` in the middle of a motion: it goes on from where it is. */
  const goesOn = async (act, read, what) => {
    const [before, after] = await at(0, `window.__before = ${read}; ${act}`, `[__before, ${read}]`)
    near(before, after, what)
  }
  const end = async (read) => {
    await ev(`${motions}.forEach((a) => a.finish()); true`)
    await until(`!${motions}.length`)
    return ev(read)
  }
  const between = (x, a, b, what) => assert.ok(x > Math.min(a, b) + 1 && x < Math.max(a, b) - 1, `${what}: ${x} is on the way from ${a} to ${b}`)
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1, `${what}: ${a}, ${b}`)
  /** Where the mark of `el`, its pseudo-element, is painted: [x, y] of its box. */
  const mark = (el) => `(() => { const el = ${find(el)}, { x, y } = el.getBoundingClientRect(), { e, f } = new DOMMatrix(getComputedStyle(el, '::after').transform); return [x + e, y + f] })()`
  /** Presses a choice, up to where it is the chosen one: the layout takes a moment. */
  const choose = (selector) => `(async () => { ${press(selector)}; while (${find(selector)}.ariaChecked !== 'true') await new Promise((ok) => setTimeout(ok)) })()`
  /** `go` and `back` choose one and the other. `axis`: 0 across, 1 down. */
  const slides = async (name, el, axis, go, back) => {
    const read = `(() => { const { x, y } = ${find(`${el} .ac-mark`)}.getBoundingClientRect(); return [x, y] })()`
    const from = (await ev(read))[axis], way = (await at(40, `await ${go}`, read))[axis]
    await shot(name)
    // The other one pressed in the middle: from there.
    await goesOn(`await ${back}`, `${read}[${axis}]`, `${name}: a press on the way goes on from there`)
    near((await end(read))[axis], from, `${name}: and back`)
    await ev(go)
    const to = (await end(read))[axis]
    between(way, from, to, name)
    await reduce(true)
    assert.deepEqual(await ev(`(async () => { await ${back}; return [${read}[${axis}], ${motions}.length] })()`), [from, 0], `${name}: at once with reduced motion`)
    await reduce(false)
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await reduce(false)
  await until(`!!${find('.panel .row[aria-current="true"]')}`)
  if (await ev("document.body.classList.contains('list-collapsed')")) await ev(press('[data-anchor="header.list"]'))
  await until("document.querySelector('.panel').checkVisibility({ visibilityProperty: true })")

  // The current row, by key: pressed again at once, the mark is there at once.
  const row = '.panel .row[aria-current="true"]', now = mark(row), calm = () => sleep(260)
  await calm()
  const from = (await ev(now))[1], way = (await at(40, key('j'), now))[1]
  await shot('row')
  assert.deepEqual(await ev(`(() => { ${key('j')}; const el = ${find(row)}; return [${now}[1] - el.getBoundingClientRect().y, ${motions}.length, getComputedStyle(el, '::after').borderRadius, getComputedStyle(el, '::after').clipPath] })()`), [0, 0, '0px', 'none'], 'a key pressed again soon moves nothing, and the mark has all its corners')
  await ev(key('k'))
  between(way, from, (await ev(now))[1], 'the mark of the row')
  await calm()
  const third = (await ev(now))[1]
  await at(40, key('k'), now)
  // Drawn again in the middle: on from there.
  const half = (await ev(now))[1]
  between(half, third, from, 'the mark goes back')
  await goesOn('window.__on.theme.forEach((fn) => fn())', `${now}[1]`, 'a redraw on the way goes on from there')
  near((await end(now))[1], from, 'the mark ends on its row')
  await calm()
  await reduce(true)
  assert.deepEqual(await ev(`(() => { ${key('j')}; return [${now}[1] - ${find(row)}.getBoundingClientRect().y, ${motions}.length] })()`), [0, 0], 'the mark with reduced motion')
  await reduce(false)

  // Only the findings of one skill: the rows that stay close up.
  await ev(`(() => { const r = JSON.parse(window.__text), open = r.findings.filter((f) => !f.decision); open.forEach((f, i) => { if (i === open.length - 1) f.skill = 'code-review' }); window.__last = 'row.' + open.at(-1).id; window.__replace(JSON.stringify(r)); return true })()`)
  await until(`!!${find('.skill-chip')}`)
  await end('true')
  const kept = "document.querySelector(`[data-anchor=\"${CSS.escape(__last)}\"]`).getBoundingClientRect().y"
  const all = await ev(kept), closing = await at(40, press('.skill-chip'), kept)
  await shot('skill')
  await goesOn(press('.skill-chip'), kept, 'the skill pressed again on the way')
  near(await end(kept), all, 'all the rows are back')
  await ev(press('.skill-chip'))
  between(closing, all, await end(kept), 'the row of the skill')
  await ev(press('.skill-chip'))
  await end('true')

  await ev(press('[data-anchor="header.settings"]'))
  await until(`!!${find('.ac-menu:not([hidden])')} && !${find('.ac-menu')}.getAnimations().length`)
  if (await ev(`${find('.ac-levels')}.hidden`)) await ev(press('.ac-menu [aria-controls="ac-levels"]'))
  const seg = '.ac-menu .segmented .seg'
  const [first, second] = await ev(`${find(seg)}.ariaChecked`) === 'true' ? ['first', 'last'] : ['last', 'first']
  await slides('layout', `${seg}[aria-checked="true"]`, 0, choose(`${seg}:${second}-child`), choose(`${seg}:${first}-child`))
  const level = '.ac-levels button'
  await ev(press(`${level}:first-child`))
  await end('true')
  await slides('level', `${level}[aria-checked="true"]`, 1, choose(`${level}:last-child`), choose(`${level}:first-child`))
  await ev(press('[data-anchor="header.settings"]'))

  // The card of the first steps. The button that was pressed keeps the focus.
  await ev(key('h'))
  await until(`!!${find('.feature-guide[data-first-step="1"] .btn')}`)
  const card = `(() => { const { x, y } = ${find('.feature-guide')}.getBoundingClientRect(); return Math.hypot(x, y) })()`
  await ev(`${find('.feature-guide .btn')}.focus(); true`)
  const one = await ev(card), going = await at(60, press('.feature-guide .btn'), card)
  await shot('guide')
  assert.deepEqual(await ev(`[document.querySelectorAll('.feature-guide').length, document.activeElement === ${find('.feature-guide .btn')}]`), [1, true])
  const two = await end(card)
  between(going, one, two, 'the card')
  near(two, await ev(card), 'the card stays')
  await reduce(true)
  await ev(press('.feature-guide .btn'))
  assert.equal(await ev(`${motions}.length`), 0, 'the card with reduced motion')
  await reduce(false)
  await ev(press('.feature-guide .icon-btn'))

  // A closed toast: what leaves is a picture that nothing finds and nobody can press.
  const picture = '.workspace-toast-slot > [inert]'
  const accept = async () => {
    await ev(key('a'))
    await until(`!!${find('.workspace-toast .icon-btn')} && !${find('.workspace-toast')}.getAnimations().length`) // it has come in
  }
  await accept()
  const was = await ev(`${find('.workspace-toast')}.getBoundingClientRect().x`)
  const [gone, x, wide] = await at(100, press('.workspace-toast .icon-btn'), `[document.querySelectorAll('.workspace-toast, .workspace-toast-slot button:not([inert] *)').length, ${find(picture)}.getBoundingClientRect().x, document.documentElement.scrollWidth > innerWidth]`)
  await shot('toast')
  assert.deepEqual([gone, wide], [0, false], 'closed at once, and the page gets no wider')
  assert.ok(x > was + 1, `the toast leaves to the right: ${was}, ${x}`)
  await end('true')
  await until(`!${find(picture)}`)
  await accept()
  await reduce(true)
  assert.equal(await ev(`(() => { ${press('.workspace-toast .icon-btn')}; return document.querySelector('.workspace-toast-slot').childElementCount })()`), 0, 'the toast with reduced motion')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS marks-motion')
}
