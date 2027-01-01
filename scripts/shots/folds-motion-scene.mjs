import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// What opens in its place: the folds in View settings, a long comment in the conversation, and an entry of it that grows over the code. Each is held at a
// moment of its own motion, never waited for.
export async function scene({ ev, cdp, sleep, OUT, logs }) {
  const until = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const shot = async (name) => writeFileSync(join(OUT, `folds-motion-${name}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  /** The page is told of it with a frame: that would end the next motion. */
  const reduce = async (on) => {
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'reduce' : 'no-preference' }] })
    await ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
  }
  const find = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const motions = `document.getAnimations().filter((a) => a.effect.target.closest('.panel, .ac-menu, .wide') && a.constructor === Animation)`
  /** What is on its way out: the picture of a fold or of an entry. */
  const pictures = "document.querySelectorAll('body > .ac-menu[inert], .panel > [inert], .body > .wide[inert]')"
  /** `act`, then the motions it started all but stopped at `ms`: what `read` says there. */
  const at = (ms, act, read) => ev(`(async () => { ${act}; await 0; for (const a of ${motions}) { a.playbackRate = 1e-6; a.currentTime = ${ms} } return ${read} })()`)
  /** `act` in the middle of a motion: it goes on from where it is. */
  const goesOn = async (act, read, what) => {
    const [before, after] = await at(0, `window.__before = ${read}; ${act}`, `[__before, ${read}]`)
    before.forEach((x, i) => near(x, after[i], what))
  }
  const end = async (read) => {
    await ev(`${motions}.forEach((a) => a.finish()); true`)
    await until(`!${motions}.length && !${pictures}.length`)
    return ev(read)
  }
  const between = (x, a, b, what) => assert.ok(x > Math.min(a, b) + 1 && x < Math.max(a, b) - 1, `${what}: ${x} is on the way from ${a} to ${b}`)
  const near = (a, b, what, by = 1) => assert.ok(Math.abs(a - b) < by, `${what}: ${a}, ${b}`)
  const nameless = async (what) => assert.equal(await ev(`[...${pictures}].flatMap((x) => [x, ...x.querySelectorAll('*')]).filter((x) => !(x instanceof SVGElement) && x.matches('[id], [role], [name], [aria-current], [data-id], [data-anchor], [data-key], [data-send]')).length`), 0, `${what}: nothing finds the picture`)
  /** Whatever comes before a motion is over ends it, and no picture stays. `start` begins it, `undo` goes back to where it can begin. */
  const ends = async (what, start, undo) => {
    for (const [why, act] of [
      ['a scroll', "document.querySelector('.plist').scrollTop += 20; document.dispatchEvent(new Event('scroll'))"],
      ['another window size', "dispatchEvent(new Event('resize'))"],
      ['a hidden page', "document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))"],
      ['a key', "document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }))"],
      ['a click elsewhere', "document.querySelector('header.top h1, header.top').click()"],
      ['reduced motion']
    ]) {
      assert.ok(await at(40, start, `${motions}.length`) > 0, `${what}, ${why}: on its way`)
      act ? await ev(`${act}; true`) : await reduce(true)
      await until(`!${motions}.length && !${pictures}.length /* ${what}, ${why} */`) // it would take days by itself
      await reduce(false)
      await ev("document.querySelector('.plist').scrollTop = 0; true")
      await undo()
    }
  }
  /** A real press on what is on its way: it stays under the pointer, and the click finds it. */
  const pressed = async (what, start, button, reached) => {
    const middle = `(({ x, y, width, height }) => [x + width / 2, y + height / 2])(${find(button)}.getBoundingClientRect())`
    const mouse = (type, [x, y]) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 })
    const on = await at(40, start, middle)
    await mouse('mousePressed', on)
    const [held, still] = await ev(`[${middle}, ${motions}.length > 0 && ${motions}.every((a) => a.playState === 'paused')]`)
    await mouse('mouseReleased', on)
    assert.equal(still, true, `${what}: held`)
    // Until the press comes it goes on by a hair, however slow it is made.
    held.forEach((x, i) => near(x, on[i], `${what}: held under the pointer`, 0.01))
    assert.equal(await ev(reached), true, `${what}: the click gets there`)
    await end('true')
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await reduce(false)
  await until(`!!${find('#tab-conversation')}`)
  if (await ev("document.body.classList.contains('list-collapsed')")) await ev(`${find('[data-anchor="header.list"]')}.click()`)
  await until("document.querySelector('.panel').checkVisibility({ visibilityProperty: true })")
  await ev(`${find('#tab-conversation')}.click()`)
  await until(`!!${find('.conv-cut.over')}`)
  await end('true')

  /** `button` opens `part` of `box`; `below` stands under both. */
  const fold = async (name, button, box, part, below, scroller) => {
    const enter = `{ const el = ${find(button)}; el.focus({ preventScroll: true }); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); el.click() }`
    /** How far down the part is uncovered: in the picture, while there is one. */
    const edge = `(() => { const el = document.querySelector('body > .ac-menu[inert], .panel > [inert] .conv-item')?.querySelector('${part}') ?? ${find(`${box} ${part}`)}; return [el.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(el).clipPath.split(' ')[2]) || 0)] })()`
    const top = `${find(below)}.getBoundingClientRect().top`, high = `${find(box)}.offsetHeight`, long = `${find(scroller)}.scrollHeight`
    const state = `[${top}, ${high}, ${long}, ${find(button)}.ariaExpanded, document.activeElement === ${find(button)}, ...${edge}, ${pictures}.length]`
    await ev(`${find(button)}.focus({ preventScroll: true }); true`)
    const shut = await ev(state), opening = await at(30, enter, state)
    await shot(`${name}-opening`)
    const open = await end(state)
    assert.deepEqual(opening.slice(1, 5), [...open.slice(1, 3), 'true', true], `${name}: open at once, with its last size and the focus in its place`)
    between(opening[0], shut[0], open[0], `${name}: what stands below`)
    between(opening[5], open[5] - (open[0] - shut[0]), open[5], `${name} is uncovered`)
    const folding = await at(30, enter, state)
    await shot(`${name}-folding`)
    await nameless(name)
    assert.deepEqual([...folding.slice(1, 5), folding[6]], [...shut.slice(1, 3), 'false', true, 1], `${name}: shut at once, and a picture goes`)
    between(folding[5], open[5] - (open[0] - shut[0]), open[5], `${name} is covered`)
    // Pressed in the middle, both ways: on from there.
    await goesOn(enter, edge, `${name} opens again`)
    await at(30, '', '1')
    await goesOn(enter, edge, `${name} folds again`)
    near(await end(top), shut[0], `${name}: it ends in its place`)
    await reduce(true)
    assert.deepEqual(await ev(`(() => { ${enter}; return [${top}, ${motions}.length, ${pictures}.length] })()`), [open[0], 0, 0], `${name}: at once with reduced motion`)
    await ev(enter)
    await reduce(false)
    await ends(`${name} opens`, enter, async () => (await ev(enter), await end('true')))
    await ev(enter)
    await end('true')
    await ends(`${name} folds`, enter, async () => (await ev(enter), await end('true')))
    await ev(enter)
    await end('true')
  }
  const comment = '.conv-item[data-id="general"]', next = `${comment} + .conv-item`
  await ev("document.querySelector('.plist').scrollTop = 0; true")
  await fold('comment', `${comment} .conv-more`, comment, '.conv-cut', next, '.plist')
  const width = await ev('innerWidth'), narrow = width < 520 // there the button goes out of the window
  if (!narrow) await pressed('the button of a comment that opens', `${find(`${comment} .conv-more`)}.click()`, `${comment} .conv-more`, `${find(`${comment} .conv-more`)}.ariaExpanded === 'false'`)
  // The arrows of a drawing go by its ids: no second one of them is made, and nothing moves.
  const drawing = (on, into) => `${on ? `${find(into)}.insertAdjacentHTML('afterbegin', '<svg width="9" height="9"><g id="drawn"></g></svg>')` : "document.querySelectorAll('svg:has(#drawn)').forEach((x) => x.remove())"}; true`
  await ev(`${find(`${comment} .conv-more`)}.click(); true`)
  await end('true')
  await ev(drawing(true, `${comment} .conv-cut`))
  assert.deepEqual(await ev(`(() => { ${find(`${comment} .conv-more`)}.click(); return [document.querySelectorAll('[id="drawn"], [inert] svg:has(> g)').length, ${motions}.length, ${find(`${comment} .conv-more`)}.ariaExpanded] })()`), [1, 0, 'false'], 'a comment with a drawing folds at once')
  await ev(drawing(false))
  // In a list that is just too long for its place: no longer than it is at the end, from the first frame.
  await ev(`(() => { const list = document.querySelector('.plist'); list.style.cssText = 'flex: none; height: 0'; list.style.height = list.scrollHeight - 20 + 'px'; return true })()`)
  const long = "document.querySelector('.plist').scrollHeight", more = `${find(`${comment} .conv-more`)}.click()`, short = await ev(long)
  await ev(more)
  await end('true')
  assert.equal(await at(0, more, long), short, 'the comment: the list is as long as at the end')
  await end('true')
  await ev("document.querySelector('.plist').style.cssText = ''; true")

  await ev(`${find('[data-anchor="header.settings"]')}.click()`)
  await until(`!!${find('.ac-menu:not([hidden])')} && !${find('.ac-menu')}.getAnimations().length`)
  const settings = '.ac-ctl .ac-menu', button = (id) => `${settings} [aria-controls="${id}"]`
  await fold('levels', button('ac-levels'), settings, '.ac-levels', `${settings} [data-anchor="cursorSet.open"]`, settings)
  await fold('guides', button('ac-guides'), settings, '.ac-guides', `${settings} [data-anchor="keys.open"]`, settings)
  await pressed('what stands below a fold', `${find(button('ac-levels'))}.click()`, button('ac-guides'), `${find(button('ac-guides'))}.ariaExpanded === 'true'`)
  // In a low window the menu scrolls: a scrollbar comes, and its edge stays.
  const resize = (height) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const high = await ev('innerHeight')
  await resize(300)
  await until('innerHeight === 300')
  await sleep(50)
  for (const id of ['ac-levels', 'ac-guides']) for (const what of ['one way', 'and back']) {
    assert.deepEqual(await ev(`(() => { ${find(button(id))}.click(); return [${motions}.length, ${pictures}.length] })()`), [0, 0], `${id} in a low window, ${what}: at once`)
  }
  await resize(high)
  await until(`innerHeight === ${high}`)
  await sleep(50)
  await ev(`${find('[data-anchor="header.settings"]')}.click()`)

  // An entry at full width. The page under it is laid out once: only the entry moves.
  const go = `${find(`${comment} .conv-wide`)}.click()`, esc = "document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))"
  const back = `${find('.wide:not([inert]) [data-anchor="wide.close"]')}.click()`
  /** Where the entry is painted, or its picture. */
  const place = `(({ x, y, width }) => [x, y, width])((document.querySelector('.body > .wide[inert]') ?? document.querySelector('.wide')).getBoundingClientRect())`
  const row = await ev(`(({ x, y, width }) => [x, y, width])(${find(comment)}.getBoundingClientRect())`), code = "[document.querySelector('.diff').clientWidth, document.querySelector('.plist').clientWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight]"
  const room = await ev(code)
  if (narrow) {
    // The entry is wider in the list than over the code.
    for (const [what, act] of [['opens', go], ['closes', back]]) assert.deepEqual(await ev(`(() => { ${act}; return [${motions}.length, ${pictures}.length, ...${code}] })()`), [0, 0, ...room], `a narrow window: it ${what} at once`)
    assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
    return console.log('PASS folds-motion')
  }
  assert.deepEqual(await at(0, go, `[document.activeElement.className, document.querySelector('.diff').inert, document.querySelector('.wide').hidden]`), ['wide', true, false], 'wide: open at once, with the focus')
  for (const [i, x] of (await ev(place)).entries()) near(x, row[i], 'it starts as its entry in the list')
  assert.deepEqual(await ev(code), room, 'nothing gets another size for it')
  // Nor for one that starts low on the screen.
  await ev(`document.querySelector('.wide').getAnimations()[0].effect.setKeyframes([{ transform: 'translateY(600px)' }, {}]); true`)
  assert.deepEqual(await ev(code), room, 'the page gets no longer')
  await end('true')
  await ev(`${back}; true`)
  await end('true')
  await at(0, go, '1')
  const growing = await at(30, '', place)
  await shot('wide-opening')
  const full = await end(place)
  for (const i of [0, 2]) between(growing[i], row[i], full[i], 'the entry grows')
  assert.deepEqual(await at(0, back, `[document.querySelector('.wide').hidden, document.querySelector('.diff').inert, document.activeElement === ${find(`${comment} .conv-wide`)}, ${pictures}.length, ...${code}]`), [true, false, true, 1, ...room], 'back: the code is there at once, with the focus on the button')
  for (const [i, x] of (await ev(place)).entries()) near(x, full[i], 'the picture starts at full width')
  await nameless('wide')
  const shrinking = await at(100, '', place)
  await shot('wide-closing')
  assert.equal(await ev(`(() => { const x = document.body.appendChild(document.createElement('div')); x.className = 'ac'; const seen = getComputedStyle(x).visibility; x.remove(); return seen })()`), 'visible', 'the cursor is there again with the code')
  for (const i of [0, 2]) between(shrinking[i], row[i], full[i], 'the entry shrinks')
  assert.deepEqual(await ev(`(() => { const el = document.querySelector('.body > .wide[inert]'), { x, y, width, height } = el.getBoundingClientRect()
    el.inert = false
    el.style.pointerEvents = 'auto'
    const over = [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((i) => Array.from({ length: 60 }, (_, j) => document.elementFromPoint(x + width * i, Math.min(y + height * (j + 0.5) / 60, innerHeight - 1)))).filter((top) => top?.closest('.diff')).map((top) => top.className)
    el.inert = true
    el.style.pointerEvents = 'none'
    return over })()`), [], 'nothing of the code is in front of it')
  for (const [i, x] of (await at(199.99, '', place)).entries()) near(x, row[i], 'it ends as its entry in the list')
  await at(100, '', '1')
  await goesOn(go, place, 'opened again on its way back')
  assert.equal(await ev(`${pictures}.length`), 0, 'it is not there twice')
  await at(30, '', '1')
  await goesOn(esc, place, 'Escape on its way')
  await end('true')
  await reduce(true)
  assert.deepEqual(await ev(`(() => { ${go}; const there = [${place}, ${motions}.length]; ${back}; return [...there, ${motions}.length, ${pictures}.length] })()`), [full, 0, 0, 0], 'wide with reduced motion')
  await reduce(false)
  // The entry and the list on their way at once. Any press ends what moves, so both start without one. The page stays cut until both are over.
  const calls = (el) => `((el) => el[Object.keys(el).find((x) => x.startsWith('__reactProps'))].onClick({ currentTarget: el, target: el, preventDefault() {}, stopPropagation() {} }))(${el})`
  const cut = "document.querySelector('.body').style.overflow"
  // The list moves beside a few open files only.
  await ev("[...document.querySelectorAll('.diff .file:not(.collapsed) .file-head button[aria-expanded]')].slice(3).forEach((b) => b.click()); true")
  await until("document.querySelectorAll('.diff .file:not(.collapsed)').length <= 3")
  for (const [first, then] of [[180, 240], [240, 180]]) {
    const took = (ms) => `document.getAnimations().filter((a) => a.constructor === Animation && a.effect.getTiming().duration === ${ms})`
    await ev(`(() => { ${calls(find('[data-anchor="header.list"]'))}; ${calls(find(`${comment} .conv-wide`))}; for (const a of document.getAnimations()) a.playbackRate = 1e-6; return true })()`)
    assert.deepEqual(await ev(`[${took(180)}.length > 0, ${took(240)}.length > 0, ${cut}]`), [true, true, 'clip'], 'both are on their way')
    await ev(`${took(first)}.forEach((a) => a.finish()); true`)
    await until(`!${took(first)}.length`)
    assert.deepEqual(await ev(`[${took(then)}.length > 0, ${cut}]`), [true, 'clip'], 'one is over')
    await ev(`${took(then)}.forEach((a) => a.finish()); true`)
    await until(`!${took(then)}.length`)
    assert.equal(await ev(cut), '', 'both are over')
    await ev(`${back}; true`)
    await end('true')
    assert.equal(await ev(cut), '', 'the way back is over')
  }
  await pressed('the way back in an entry that grows', go, '.wide:not([inert]) [data-anchor="wide.close"]', "document.querySelector('.wide').hidden")
  await ends('the entry that grows', go, async () => { await ev(`if (!document.querySelector('.wide').hidden) ${back}; true`); await end('true') })
  await ev(go)
  await end('true')
  await ends('the entry that shrinks', back, async () => { await ev(`${go}; true`); await end('true') })
  await ev(drawing(true, '.wide'))
  assert.deepEqual(await ev(`(() => { ${back}; return [${motions}.length, ${pictures}.length] })()`), [0, 0], 'an entry with a drawing goes back at once')
  // What arrives from GitHub meanwhile is there without the rest of the motion.
  await ev(`window.__reloadHeld = new Promise((done) => { window.__release = done }); __gh.posts.find((x) => x.id === 'general').body += '\\n\\nOne more line.'; document.querySelector('.gh-pr button:last-child').click(); true`)
  assert.equal(await at(30, go, `${motions}.length`), 1, 'it grows while the page asks')
  await ev('__release(); delete window.__reloadHeld; true')
  await until("document.querySelector('.wide').textContent.includes('One more line.')")
  assert.equal(await ev(`${motions}.length`), 0, 'new content ends the motion')
  // Its entry is out of sight: there is nothing it could go back into.
  await ev("document.querySelector('.plist').style.paddingBottom = '3000px'; document.querySelector('.plist').scrollTop = 2500; true")
  await sleep(50)
  assert.equal(await ev(`(() => { ${back}; return ${pictures}.length })()`), 0, 'no picture goes to an entry out of sight')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS folds-motion')
}
