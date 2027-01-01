import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// What goes from one place to the next: the mark of the current row, the rows a skill leaves in the list, the chosen option in View settings, the card
// of the first steps, a toast that is closed. Each is held at a moment of its own motion, never waited for.
export async function scene({ ev, cdp, sleep, OUT, logs }) {
  /** `left`: what to name when it does not come. */
  const until = async (expr, left) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${left ? `${JSON.stringify(await ev(left))}\n` : ''}${logs.join('\n')}`)
  }
  const shot = async (name) => writeFileSync(join(OUT, `marks-motion-${name}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const reduce = (on) => cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'reduce' : 'no-preference' }] })
  const find = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const press = (selector) => `${find(selector)}.click()`
  const key = (letter, more = '') => `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '${letter}', code: 'Key${letter.toUpperCase()}', bubbles: true, ${more} }))`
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
  /** Where the mark of `el` is painted, [x, y]: its own background at rest, a box of its own on the way. */
  const mark = (el) => `(() => { const el = ${find(el)}, { x, y } = el.getBoundingClientRect(), box = el.querySelector(':scope > .mark'), { e, f } = new DOMMatrix(box ? getComputedStyle(box).transform : 'none'); return [x + e, y + f] })()`
  /** At rest there is no box, and the element has its own look. */
  const bare = async (what) => assert.deepEqual(await ev("[document.querySelectorAll('.mark, .marking').length, document.querySelectorAll('.ac-mark').length]"), [0, 0], `${what}: no box is left at rest`)
  /** What comes before a motion is over and moves the page ends it. `act` starts it; `left` is what may not be there after. */
  const ends = async (what, act, undo, left = `${motions}.length`) => {
    for (const [why, event] of [
      ['a scroll', "document.dispatchEvent(new Event('scroll'))"],
      ['another window size', "dispatchEvent(new Event('resize'))"],
      ['a hidden page', "document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))"]
    ]) {
      assert.ok(await at(40, act, left) > 0, `${what}, ${why}: on its way`)
      assert.equal(await ev(`(async () => { ${event}; await 0; return ${left} })()`), 0, `${what} ends with ${why}`)
      await undo()
    }
  }
  /** The pixels painted in a part of the page, as a list of channels. `name`: of the file it is kept in. */
  const painted = async (clip, name) => {
    const { data } = await cdp('Page.captureScreenshot', { clip: { ...clip, scale: 1 } })
    if (name) writeFileSync(join(OUT, `marks-motion-${name}.png`), Buffer.from(data, 'base64'))
    return ev(`(async () => { const img = new Image(); img.src = 'data:image/png;base64,${data}'; await img.decode(); const el = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }), pen = el.getContext('2d'); pen.drawImage(img, 0, 0); return [...pen.getImageData(0, 0, img.width, img.height).data] })()`)
  }
  /** Presses a choice, up to where it is the chosen one: the layout takes a moment. */
  const choose = (selector) => `(async () => { ${press(selector)}; while (${find(selector)}.ariaChecked !== 'true') await new Promise((ok) => setTimeout(ok)) })()`
  /** `go` and `back` choose one and the other. `axis`: 0 across, 1 down. */
  const slides = async (name, el, axis, go, back) => {
    const read = mark(el)
    const from = (await ev(read))[axis], way = (await at(40, `await ${go}`, read))[axis]
    await shot(name)
    // The other one pressed in the middle: from there.
    await goesOn(`await ${back}`, `${read}[${axis}]`, `${name}: a press on the way goes on from there`)
    near((await end(read))[axis], from, `${name}: and back`)
    await bare(name)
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
  // The mark is the row's own background, and it is what is painted there: not at the same place of a row that is not the current one.
  await bare('the row')
  const [spot, plain] = await ev(`(() => { const at = (x) => { const r = x.getBoundingClientRect(); return { x: Math.round(r.x) + 3, y: Math.round(r.y + r.height / 2), width: 1, height: 1 } }; return [at(${find(row)}), at([...document.querySelectorAll('.panel .row:not([aria-current="true"])')].find((x) => x.getBoundingClientRect().y > 0))] })()`)
  const marked = await painted(spot)
  assert.notDeepEqual(marked, await painted(plain), 'the mark of the row is seen')
  const from = (await ev(now))[1], way = (await at(40, key('j'), now))[1]
  await shot('row')
  // On the way a box has that look, as large as the row, and the row has none.
  const look = `(({ backgroundColor, boxShadow, borderRadius }) => [backgroundColor, boxShadow, borderRadius])`
  const [box, own, size, room] = await ev(`(() => { const el = ${find(row)}, box = el.querySelector(':scope > .mark'); return [${look}(getComputedStyle(box)), ${look}(getComputedStyle(el)), [box.offsetWidth, box.offsetHeight], [el.offsetWidth, el.offsetHeight]] })()`)
  assert.deepEqual([own, size], [['rgba(0, 0, 0, 0)', 'none', '0px'], room], 'on the way the mark is a box as large as its row')
  // Back and down twice, in one go: however slow the machine, the last key comes soon after the one before.
  assert.deepEqual(await ev(`(() => { ${key('k')}; ${key('j')}; ${key('j')}; const el = ${find(row)}; return [${now}[1] - el.getBoundingClientRect().y, ${motions}.length, ...${look}(getComputedStyle(el))] })()`), [0, 0, ...box], 'a key pressed again soon moves nothing, and the mark has all its corners')
  await bare('a key pressed again')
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
  await calm()
  const moving = `${motions}.filter((a) => a.effect.target.matches('.mark')).length`
  await ends('the mark', key('k'), async () => (await calm(), await ev(key('j')), await end('true'), await calm()), moving)
  // Held down: the first repeat comes long after the press.
  await ev(key('k'))
  await end('true')
  await sleep(330)
  assert.equal(await ev(`(() => { ${key('j', 'repeat: true')}; return ${moving} })()`), 0, 'a held key moves no mark')
  await calm()
  // Not by a press: the review changed, and another row is the current one.
  const other = `${find(row)}.dataset.anchor`, gone = await ev(other)
  await ev(`window.__whole = window.__text; (() => { const r = JSON.parse(window.__text); r.findings = r.findings.filter((f) => 'row.' + f.id !== ${JSON.stringify(gone)}); window.__replace(JSON.stringify(r)); return true })()`)
  let most = 0
  for (let i = 0; i < 40 && await ev(`${find(row)}?.dataset.anchor`) === gone; i++) most = Math.max(most, await ev(moving))
  assert.notEqual(await ev(other), gone, 'another row is the current one')
  assert.equal(Math.max(most, await ev(moving)), 0, 'a changed review moves no mark')
  await ev('window.__replace(window.__whole); true')
  await calm()
  // A row that is cut by the list's edge: the mark would be cut on its way.
  await ev(`(() => { const list = document.querySelector('.plist'), el = ${find(row)}; list.style.cssText = 'flex: none; height: 160px; padding-bottom: 900px'; list.scrollTop += el.getBoundingClientRect().y - list.getBoundingClientRect().y + 10; return true })()`)
  await calm()
  assert.deepEqual(await ev(`(() => { const cut = document.querySelector('.plist').getBoundingClientRect().y - ${find(row)}.getBoundingClientRect().y; ${key('j')}; return [Math.round(cut), ${moving}] })()`), [10, 0], 'a mark never comes from under the edge of the list')
  // The list goes to the side, and takes the mark's row along.
  await ev("document.querySelector('.plist').style.cssText = ''; document.querySelector('.plist').scrollTop = 0; true")
  await calm()
  assert.equal(await at(40, key('k'), moving), 1, 'the mark goes back')
  await ev("document.querySelector('.plist').append(Object.assign(document.createElement('i'), { style: 'display: block; width: 3000px; height: 1px' })); document.querySelector('.plist').scrollLeft = 30; true")
  await until(`!${moving} /* the list went to the side */`)
  await ev(key('j'))
  await ev("document.querySelector('.plist').scrollLeft = 0; true")
  await calm()

  // A file that is pressed gets the mark in the same way.
  await ev(press('#tab-files'))
  await calm()
  assert.equal(await at(40, press('.plist .frow:not(.cur) .fname'), moving), 1, 'the mark goes to a pressed file')
  await end('true')
  await ev(press('#tab-findings'))
  await calm()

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
  await ends('the chosen level', press(`${level}:last-child`), async () => (await ev(press(`${level}:first-child`)), await end('true')))
  await ev(press('[data-anchor="header.settings"]'))

  // The card of the first steps. The button that was pressed keeps the focus.
  await ev(key('h'))
  await until(`!!${find('.feature-guide[data-first-step="1"] .btn')}`)
  const card = `(() => { const { x, y } = ${find('.feature-guide')}.getBoundingClientRect(); return [x, y] })()`
  await ev(`${find('.feature-guide .btn')}.focus(); true`)
  const one = await ev(card), going = await at(60, press('.feature-guide .btn'), card)
  await shot('guide')
  assert.deepEqual(await ev(`[document.querySelectorAll('.feature-guide').length, document.activeElement === ${find('.feature-guide .btn')}]`), [1, true])
  const two = await end(card)
  for (const i of [0, 1]) between(going[i], one[i], two[i], `the card, ${'xy'[i]}`)
  // Its place is 10 px under, or over, a changed line, from where that begins.
  const [line, focus] = await ev(`(() => { const { x, y, bottom } = ${find('.feature-guide')}.getBoundingClientRect(); return [[...document.querySelectorAll('.diff .view-overlays :is(.line-insert, .line-delete), .diff .view-zones .line-delete')].some((el) => { const r = el.getBoundingClientRect(); return r.width && (Math.abs(r.bottom + 10 - y) < 1 || Math.abs(r.top - 10 - bottom) < 1) && x >= r.left - 1 && x < r.right }), document.activeElement === ${find('.feature-guide .btn')}] })()`)
  assert.deepEqual([line, focus], [true, true], 'the card is at the second step, and its button keeps the focus')
  await reduce(true)
  await ev(press('.feature-guide .btn'))
  assert.equal(await ev(`${motions}.length`), 0, 'the card with reduced motion')
  await reduce(false)
  await ev(press('.feature-guide .icon-btn'))
  // A real press on its button on the way: the card holds still under it, and the click gets there.
  await until(`!${find('.feature-guide')}`)
  await ev(key('h'))
  await until(`!!${find('.feature-guide[data-first-step="1"] .btn')}`)
  const [px, py] = await at(60, press('.feature-guide .btn'), `(({ x, y, width, height }) => [x + width / 2, y + height / 2])(${find('.feature-guide .btn')}.getBoundingClientRect())`)
  const mouse = (type) => cdp('Input.dispatchMouseEvent', { type, x: px, y: py, button: 'left', clickCount: 1 })
  await mouse('mousePressed')
  await sleep(60)
  assert.deepEqual(await ev(`[${motions}.map((a) => a.playState), ${find('.feature-guide')}.dataset.firstStep]`), [['paused'], '2'], 'a press holds the card still')
  await mouse('mouseReleased')
  await until(`!!${find('.feature-guide[data-first-step="3"]')}`)
  await end('true')
  await ev(press('.feature-guide .icon-btn'))

  // A closed toast: what leaves is a picture that nothing finds and nobody can press.
  const picture = '.workspace-toast-slot > [inert]'
  const accept = async () => {
    await ev(key('a'))
    await until(`!!${find('.workspace-toast .icon-btn')} && !${find('.workspace-toast')}.getAnimations().length`) // it has come in
  }
  await accept()
  // The page under it is at rest too, as is all that the decision moved. A spinner never ends.
  const onWay = "document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().endTime < Infinity)"
  await until(`!${onWay}.length`, `${onWay}.map((a) => [a.effect.target.className?.baseVal ?? a.effect.target.className, a.effect.pseudoElement, a.transitionProperty ?? a.animationName ?? a.id].filter(Boolean).join(' '))`)
  const close = press('.workspace-toast .icon-btn'), left = `document.querySelectorAll(${JSON.stringify(picture)}).length`
  const place = `(({ x, y }) => [x, y])(${find('.workspace-toast')}.getBoundingClientRect())`, leaving = place.replace('.workspace-toast', picture)
  const was = await ev(place)
  const toast = await ev(`(({ x, y, width, height }) => ({ x: x + 1, y: y + 1, width: width - 2, height: height - 2 }))(${find('.workspace-toast')}.getBoundingClientRect())`), whole = await painted(toast, 'toast-before')
  // Chrome on Linux smooths some words in colour at rest and in grey in what moves, as those on the button. So the picture is compared at rest too: its
  // motion is off it from before its first frame.
  const rests = `(window.__going = ${motions}[0], __going.pause(), window.__way = __going.effect, __going.effect = null, 1)`
  assert.deepEqual(await at(0, close, `[document.querySelectorAll('.workspace-toast, .workspace-toast-slot button:not([inert] *)').length, ${left}, ${leaving}, ${rests}]`), [0, 1, was, 1], 'closed at once, and a picture of it goes from where it was')
  // Save for the soft edge of a ring.
  assert.equal((await painted(toast, 'toast-picture')).filter((x, i) => Math.abs(x - whole[i]) > 32).length, 0, 'the picture looks as the toast did')
  await ev('__going.effect = __way; __going.play(); true')
  /** Where it is at `ms`. */
  const later = (ms) => ev(`(() => { ${motions}[0].currentTime = ${ms}; return [...${leaving}, innerWidth, document.documentElement.scrollWidth] })()`)
  const [x, y] = await later(100)
  await shot('toast')
  const [last, , edge, wide] = await later(199.99)
  between(x, was[0], edge, 'the toast')
  assert.deepEqual([y, wide], [was[1], edge], 'to the side, and the page gets no wider')
  assert.ok(last >= edge - 1, `out of the window at its end: ${last}, ${edge}`)
  await end('true')
  await until(`!${find(picture)}`)
  await accept()
  await ends('the toast', close, accept, left)
  assert.equal(await at(40, close, `(window.__leaving = ${find(picture)}.getAnimations()[0], dispatchEvent(new Event('resize')), __leaving.playState)`), 'idle', 'nothing of it goes on without its picture')
  await accept()
  assert.deepEqual(await at(40, close, `(${key('Shift')}, ${left})`), 1, 'a key leaves it alone')
  await ev(`${find(picture)}.getAnimations().forEach((a) => a.cancel()); true`)
  await until(`!${find(picture)}`)
  await accept()
  await reduce(true)
  assert.equal(await ev(`(() => { ${press('.workspace-toast .icon-btn')}; return document.querySelector('.workspace-toast-slot').childElementCount })()`), 0, 'the toast with reduced motion')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS marks-motion')
}
