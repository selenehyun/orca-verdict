import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// What moves in the list and the header: rows make room for a fold, the progress bars fill on, the line under the tabs slides. Each press is held at a
// moment of its own motion, never waited for. `conversation`: the folds of the resolved comments and of the files in reading order, on a pull request.
export async function scene({ ev, cdp, sleep, OUT, logs, mode }) {
  const until = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const shot = async (name) => writeFileSync(join(OUT, `list-motion-${name}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const reduce = (on) => cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'reduce' : 'no-preference' }] })
  const find = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const motions = `document.getAnimations().filter((a) => a.effect.target.closest('.panel, .meter') && !(a instanceof CSSAnimation) && !(a instanceof CSSTransition))`
  /** `act`, then the motions it started all but stopped at `ms`: what `read` says there. They start once the page has drawn for it. */
  const at = (ms, act, read) => ev(`(async () => { ${act}; await 0; for (const a of ${motions}) { a.playbackRate = 1e-6; a.currentTime = ${ms} } return ${read} })()`)
  /** `act` in the middle of a motion: it goes on from where it is. */
  const goesOn = async (act, read, what) => {
    const [before, after] = await at(0, `window.__before = ${read}; ${act}`, `[__before, ${read}]`)
    assert.ok(Math.abs(before - after) < 1e-3 * Math.max(1, before), `${what}: from ${before}, not ${after}`)
  }
  /** All motions over: what `read` says, with nothing left on its way. */
  const end = async (read) => {
    await ev(`${motions}.forEach((a) => a.finish()); true`)
    await until(`!${motions}.length && !document.querySelector('.panel > [inert]')`) // no picture of a row is left
    return ev(read)
  }
  const between = (x, a, b, what) => assert.ok(x > Math.min(a, b) + 1 && x < Math.max(a, b) - 1, `${what}: ${x} is on the way from ${a} to ${b}`)
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1, `${what}: ${a}, ${b}`)
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await reduce(false)
  await until("!!document.querySelector('.panel .tab')")
  if (await ev("document.body.classList.contains('list-collapsed')")) await ev(`${find('[data-anchor="header.list"]')}.click()`)
  await until("document.querySelector('.panel').checkVisibility({ visibilityProperty: true })")

  const long = "document.querySelector('.plist').scrollHeight", pictures = "document.querySelectorAll('.panel > [inert]').length"
  /** As a pointer does it: no redraw comes while it is down. */
  const tap = (el) => `{ const el = ${el}; for (const type of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(type, { bubbles: true })); el.click() }`
  /** Presses a fold's button: `below` is what stands under what it opens, `inside` a row in it. */
  const fold = async (name, button, below, inside) => {
    const press = tap(find(button)), top = `${find(below)}.getBoundingClientRect().top`
    const state = `[${top}, ${find(button)}.ariaExpanded, ${long}, !!${find(inside)}, ${pictures}]`
    const [shut, , short] = await ev(state)
    const [opening, said, tall, there] = await at(40, press, state)
    await shot(`${name}-opening`)
    assert.deepEqual([said, there], ['true', true], `${name}: open at once`)
    const [open, , height] = await end(state)
    assert.equal(tall, height, `${name}: the list has its length at once`)
    between(opening, shut, open, `${name} opens`)
    const [closing, saidShut, less, gone, leaving] = await at(40, press, state)
    await shot(`${name}-folding`)
    assert.deepEqual([saidShut, less, gone], ['false', short, false], `${name}: shut at once`)
    assert.ok(leaving > 0, `${name}: its rows go`)
    assert.equal(await ev("document.querySelectorAll('.panel > [inert] :is([id], [role], [aria-current], [data-now], [data-now-row], [data-id], [data-anchor], [data-key])').length"), 0, `${name}: nothing finds a picture for the row`)
    between(closing, open, shut, `${name} folds`)
    // Pressed in the middle: on from there, and what had left is not there twice.
    await goesOn(press, top, `${name}: a press on the way`)
    assert.equal(await ev(pictures), 0, `${name}: no row twice`)
    // Drawn again in the middle: the same.
    await at(40, '', top)
    await goesOn('window.__on.theme.forEach((fn) => fn())', top, `${name}: a redraw on the way`)
    near(await end(top), open, `${name}: it ends in its place`)
    await ev(press)
    near(await end(top), shut, `${name}: and back`)
    await reduce(true)
    assert.deepEqual(await ev(`(() => { ${press}; return [${top}, ${motions}.length, ${pictures}] })()`), [open, 0, 0], `${name}: at once with reduced motion`)
    await ev(press)
    await reduce(false)

    // In a list that is just too long for its place: no longer than it is at the end, from the first frame, and the focus stays.
    await ev(`(() => { const list = document.querySelector('.plist'); list.style.cssText = 'flex: none; height: 0'; list.style.height = list.scrollHeight - 20 + 'px'; return true })()`)
    const end0 = await ev(long)
    const enter = `{ const el = ${find(button)}; el.focus({ preventScroll: true }); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); el.click() }`
    await ev(enter)
    await end('true')
    await ev("document.querySelector('.plist').scrollTop = 0; true")
    await sleep(50)
    assert.deepEqual(await at(0, enter, `[${long}, (window.__focus = document.activeElement) !== document.body]`), [end0, true], `${name}: its first frame`)
    assert.ok(await end('document.activeElement === __focus'), `${name}: the focus is in its place from the first frame`)
    await ev("document.querySelector('.plist').style.cssText = 'padding-bottom: 900px'; document.querySelector('.plist').insertAdjacentHTML('beforeend', '<i id=\"wide\" style=\"display: block; width: 3000px; height: 1px\"></i>'); true")

    // Whatever comes before it is over ends it: no picture stays over the rows.
    const other = `[...document.querySelectorAll('.tab')].find((tab) => tab.ariaSelected !== 'true').click()`, here = `#${await ev(`${find('.tab[aria-selected="true"]')}.id`)}`
    const list = `${find('[data-anchor="header.list"]')}.click()`
    for (const [what, act, undo] of [
      ['a scroll', "document.querySelector('.plist').scrollTop += 20", "document.querySelector('.plist').scrollTop = 0"],
      ['another tab', other, `${find(here)}.click()`],
      ['a key', "document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }))"],
      ['a press', "for (const type of ['pointerdown', 'pointerup']) document.querySelector('header.top').dispatchEvent(new PointerEvent(type, { bubbles: true }))"],
      ['a click without a press', "document.querySelector('header.top').click()"],
      ['a scroll to the side', "document.querySelector('.plist').scrollLeft += 20", "document.querySelector('.plist').scrollLeft = 0"],
      ['a hidden page', "document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))"],
      ['the list hidden', list, list],
      ['reduced motion'],
      ...(mode ? [] : [['other rows', "{ const r = JSON.parse(window.__text); r.findings.push({ ...r.findings.find((f) => !f.decision), id: 'late', title: 'Late' }); window.__replace(JSON.stringify(r)) }"]])
    ]) {
      await ev(press)
      await end('true')
      assert.ok(await at(40, press, pictures) > 0, `${name}, ${what}: on its way`)
      act ? await ev(`${act}; true`) : await reduce(true)
      await until(`!${pictures} && !${motions}.some((a) => a.effect.target.closest('.plist'))`)
      if (undo) await ev(`${undo}; true`)
      await reduce(false)
      await end('true')
    }
    await ev("document.querySelector('.plist').style.cssText = ''; document.getElementById('wide').remove(); true")
  }
  /** The line under the tabs and where it is painted. */
  const line = `(() => { const tab = ${find('.tab[aria-selected="true"]')}; return tab.getBoundingClientRect().x + new DOMMatrix(getComputedStyle(tab, '::after').transform).e })()`

  if (mode === 'conversation') {
    await until(`!!${find('#tab-conversation')}`)
    await ev(`${find('#tab-conversation')}.click()`)
    await until(`!!${find('[data-anchor="conversation.resolved"]')}`)
    await end('true')
    await ev(`document.querySelector('.conv').append(Object.assign(document.createElement('div'), { className: 'conv-item', id: 'below', textContent: 'Below' })); document.getElementById('below').dataset.id = 'below'; document.querySelector('.plist').scrollTop = 1e6; true`)
    await fold('resolved', '[data-anchor="conversation.resolved"]', '#below', '.conv > :nth-child(4) .conv-item')
    // Two that go by the same name stand still: they never change places.
    await ev(`for (let i = 0; i < 2; i++) { const twin = document.getElementById('below').cloneNode(true); twin.id = ''; twin.dataset.id = 'twin'; document.querySelector('.conv').append(twin) }; true`)
    const twins = `Array.from(document.querySelectorAll('.conv [data-id="twin"]'), (x) => x.getBoundingClientRect().top)`
    const still = await at(40, `${find('[data-anchor="conversation.resolved"]')}.click()`, twins)
    assert.deepEqual(await end(twins), still, 'two with the same name')
    await ev(`${find('[data-anchor="conversation.resolved"]')}.click()`)
    await end('true')
    // An entry with a box to write in only goes: its picture would show another text.
    const resolved = `${find('[data-anchor="conversation.resolved"]')}.click()`, seen = "[...document.querySelectorAll('.conv > :nth-child(4) .conv-item')]"
    await ev(resolved)
    await end('true')
    await ev(`${find('.conv > :nth-child(4) .conv-item')}.scrollIntoView(); ${find('.conv > :nth-child(4) .conv-item')}.append(document.createElement('textarea')); true`)
    await sleep(50)
    const shown = await ev(`${seen}.filter((x) => { const a = x.getBoundingClientRect(), b = document.querySelector('.plist').getBoundingClientRect(); return a.bottom > b.top && a.top < b.bottom }).length`)
    assert.equal(await at(40, resolved, pictures), shown - 1, 'no picture of an entry that is being written in')
    await end('true')
    await ev(`${find('#tab-files')}.click()`)
    const group = '.review-order-groups > :first-child > '
    if (await ev(`${find(group + 'button')}.ariaExpanded`) === 'true') await ev(`${find(group + 'button')}.click()`)
    await end('true')
    await fold('group', group + 'button', '.review-order-groups > :nth-child(2) > button', group + ':nth-child(2)')
  } else {
    await fold('decided', '[data-anchor="fold.decided"] button', '[data-anchor="fold.clean"]', '[data-anchor="section.decided"] .row')

    // A real press on what slides: it stays under the pointer, and the click finds it.
    const clean = find('[data-anchor="fold.clean"] button'), middle = `(({ x, y, width, height }) => [x + width / 2, y + height / 2])(${clean}.getBoundingClientRect())`
    const mouse = (type, [x, y]) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 })
    const shut = await ev(`${clean}.ariaExpanded`), on = await at(10, tap(find('[data-anchor="fold.decided"] button')), middle)
    await mouse('mousePressed', on)
    const held = await ev(`[${middle}, ${motions}.filter((a) => a.effect.target.closest('.plist')).every((a) => a.playState === 'paused')]`)
    await mouse('mouseReleased', on)
    assert.notEqual(await ev(`${clean}.ariaExpanded`), shut, 'a press on a fold that slides')
    assert.ok(held[1] === true && on.every((at, i) => Math.abs(at - held[0][i]) < 0.01), `it is held under the pointer: ${JSON.stringify(held)}, pressed at ${on}`)
    await end(`${clean}.click()`)
    await end(`${find('[data-anchor="fold.decided"] button')}.click()`)
    await end('true')

    // Low rows, many in sight: each one that was there goes on from where it was, down to the last.
    await ev(`(() => {
      const r = JSON.parse(window.__text)
      for (let i = 0; i < 40; i++) r.files.push({ path: 'src/low/' + i + '.ts', status: 'added', hunks: [] })
      window.__replace(JSON.stringify(r))
      document.head.append(Object.assign(document.createElement('style'), { id: 'low', textContent: '.plist { flex: none !important; height: 500px } .plist :is(.row, .fold) { height: 18px; min-height: 0; margin-block: 0; padding-block: 0; border: 0; overflow: hidden }' }))
    })()`)
    await until("document.querySelector('[data-anchor=\"fold.clean\"] .n').textContent.includes('41')")
    await ev(`${find('[data-anchor="fold.clean"] button')}.click()`)
    await end(`${find('[data-anchor="fold.decided"] button')}.click()`)
    await end(`${find('[data-anchor="fold.decided"]')}.scrollIntoView()`)
    await sleep(50)
    const rows = `(() => { const list = document.querySelector('.plist').getBoundingClientRect(); return Object.fromEntries([...document.querySelectorAll('.plist .row.clean')].map((x) => [x.dataset.anchor, x.getBoundingClientRect()]).filter(([, a]) => a.bottom > list.top && a.top < list.bottom).map(([name, a]) => [name, Math.round(a.top)])) })()`
    const before = await ev(rows), after = await at(0, `${find('[data-anchor="fold.decided"] button')}.click()`, rows)
    assert.ok(Object.keys(before).length > 20, 'many are in sight')
    assert.deepEqual(Object.fromEntries(Object.keys(before).map((name) => [name, after[name]])), before, 'low rows')
    await end("document.getElementById('low').remove()")

    const share = (bar) => `${find(bar)}.getBoundingClientRect().width / ${find(bar)}.parentElement.getBoundingClientRect().width`
    const meter = share('.meter span')
    const accept = "document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', bubbles: true }))"
    const was = await ev(meter), filling = await at(60, accept, meter)
    await goesOn(accept, meter, 'the progress bar, decided again on the way')
    const full = await end(meter)
    assert.ok(full > was, 'a decision counts')
    between(filling * 1000, was * 1000, full * 1000, 'the progress bar')
    near(1000 * full, 10 * await ev(`parseFloat(${find('.meter span')}.style.width)`), 'it ends at its length')
    await reduce(true)
    assert.deepEqual(await ev(`(() => { ${accept}; return [Math.abs(${meter} - parseFloat(${find('.meter span')}.style.width) / 100) < .001, ${motions}.length] })()`), [true, 0], 'the bar with reduced motion')
    await reduce(false)

    const from = await ev(line), way = await at(40, `${find('#tab-files')}.click()`, line)
    await shot('tabs')
    between(way, from, await ev(`${find('#tab-files')}.getBoundingClientRect().x`), 'the line under the tabs')
    await goesOn(`${find('#tab-findings')}.click()`, line, 'the line, a tab pressed on the way')
    near(await end(line), from, 'the line ends under its tab')
    await reduce(true)
    assert.deepEqual(await ev(`(() => { ${find('#tab-files')}.click(); return [${line} - ${find('#tab-files')}.getBoundingClientRect().x, ${motions}.length] })()`), [0, 0], 'the line with reduced motion')
    await reduce(false)
    const seen = share('.covbar i')
    await ev(`${find('.frow:not(.mute) .fname')}.click()`) // there is no bar before the first one
    await end('true')
    const had = await ev(seen), next = await at(60, `${find('.frow:not(.mute) .fname')}.click()`, seen)
    await goesOn(`${find('.frow:not(.mute) .fname')}.click()`, seen, 'the opened-files progress bar, on the way')
    between(next * 1000, had * 1000, 1000 * await end(seen), 'the opened-files progress bar')
  }
  assert.deepEqual(logs.filter((x) => x.startsWith('EXC ')), [])
  console.log(`PASS list-motion ${mode ?? ''}`)
}
