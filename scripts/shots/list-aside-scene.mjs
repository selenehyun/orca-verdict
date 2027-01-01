import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// The list goes out at the left and comes in again, and the code goes along. Each motion is held at a moment of its own, never waited for.
export async function scene({ ev, cdp, sleep, key, click, MOD, OUT, logs, mode }) {
  const until = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const width = await ev('innerWidth')
  const shot = async (name) => writeFileSync(join(OUT, `list-aside-${name}-${mode}-${width}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const frames = (n) => ev(`(async () => { for (let i = 0; i < ${n}; i++) await new Promise(requestAnimationFrame); return true })()`)
  /** The page is told of it with a frame: that would end the next motion. */
  const reduce = async (on) => {
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'reduce' : 'no-preference' }] })
    await frames(2)
  }
  const motions = "document.getAnimations().filter((a) => a.constructor === Animation && a.effect.target.matches('.panel, .body > main'))"
  const B = "document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', bubbles: true }))", folded = "document.body.classList.contains('list-collapsed')"
  const at = (ms, act, read) => ev(`(async () => { ${act}; await 0; for (const a of ${motions}) { a.playbackRate = 1e-6; a.currentTime = ${ms} } return ${read} })()`)
  /** The place of the code and of the list, the code's width, and the size of the page. */
  const places = "[document.querySelector('.diff').getBoundingClientRect().x, document.querySelector('.panel').getBoundingClientRect().x, document.querySelector('.diff').clientWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight]"
  const list = "[document.querySelector('.panel').checkVisibility({ visibilityProperty: true }), document.querySelector('.panel').inert, document.querySelector('.panel').getAttribute('style') || '', document.querySelector('.body').style.overflow]"
  const settled = async () => {
    let was = ''
    for (let same = 0; same < 4;) {
      await frames(5)
      const now = JSON.stringify(await ev(`[${places}.map(Math.round), document.querySelector('.diff').scrollTop, document.querySelector('.diff').scrollHeight]`))
      same = now === was ? same + 1 : 0
      was = now
    }
  }
  const near = (a, b, what, by = 1) => assert.ok(Math.abs(a - b) < by, `${what}: ${a}, ${b}`)
  const between = (x, a, b, what) => assert.ok(x > Math.min(a, b) + 1 && x < Math.max(a, b) - 1, `${what}: ${x} is on the way from ${a} to ${b}`)
  const end = async () => {
    await ev(`${motions}.forEach((a) => a.finish()); true`)
    await until(`!${motions}.length`)
    await settled()
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await until("!!document.querySelector('.view-line') && !!document.querySelector('.panel .row')")
  await reduce(true)
  if (await ev(folded)) await ev(`${B}; true`)
  await settled()

  // Both ends, without a motion.
  assert.deepEqual(await ev(`(() => { ${B}; return [${motions}.length, ${folded}] })()`), [0, true], 'reduced motion: gone at once')
  await settled()
  const shut = await ev(places)
  assert.deepEqual(await ev(`(() => { ${B}; return [${motions}.length, ${folded}] })()`), [0, false], 'reduced motion: there at once')
  await settled()
  const open = await ev(places), wide = open[0]
  await reduce(false)
  const done = () => {
    assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
    console.log(`PASS list-aside ${mode} ${width}`)
  }
  /** Hidden and shown again: it moves both times, or never. */
  const sameBothWays = async (moves, what) => {
    for (const way of ['one way', 'the other way']) {
      const [was, now, n] = await at(20, `const was = ${places}[0]; ${B}`, `[was, ${places}[0], ${motions}.length]`)
      await end()
      const to = (await ev(places))[0]
      assert.ok(Math.abs(to - was) > 100, `${what}, ${way}: the code has another place`)
      if (moves) between(now, was, to, `${what}, ${way}: the code`)
      else assert.deepEqual([now, n], [to, 0], `${what}, ${way}: at once`)
    }
  }
  if (width <= 520) {
    for (const [px, moves] of [[521, true], [520, false]]) {
      await cdp('Emulation.setDeviceMetricsOverride', { width: px, height: 900, deviceScaleFactor: 1, mobile: false })
      await until(`innerWidth === ${px}`)
      await settled()
      await sameBothWays(moves, `${px}px`)
    }
    return done()
  }

  // The first line of code whole on screen stays there, all the way.
  await ev("document.querySelector('.diff').scrollTop = 420; true")
  await settled()
  await ev(`(() => { const edge = document.querySelector('.diff').getBoundingClientRect().top + 60, line = [...document.querySelectorAll('.diff .editor.modified .view-line')].map((e) => [e.textContent, e.getBoundingClientRect().top]).filter(([text, y]) => y > edge && text.trim().length > 8).sort((a, b) => a[1] - b[1])[0]
    window.__line = () => [...document.querySelectorAll('.diff .editor.modified .view-line')].find((e) => e.textContent === line[0])?.getBoundingClientRect().top; return true })()`)
  for (const [name, from, to] of [['goes', open, shut], ['comes', shut, open]]) {
    const y = await ev('__line()'), out = name === 'goes'
    const first = await at(0, B, `[${places}, ${folded}, ${list}]`)
    assert.deepEqual(first.slice(1), [out, [true, out, out ? 'visibility: visible;' : '', 'clip']], `${name}: the state is there at once, and what goes cannot be pressed`)
    near(first[0][0], from[0], `${name}: the code starts where it was`)
    assert.deepEqual(first[0].slice(3), open.slice(3), `${name}: the page is no larger`)
    const mid = await at(20, '', places)
    between(mid[0], from[0], to[0], `${name}: the code`)
    near(mid[1], mid[0] - wide, `${name}: the list is beside it`)
    // Its lines are laid out for their new width, and then no more.
    await settled()
    await cdp('Performance.enable')
    const layouts = async () => (await cdp('Performance.getMetrics')).metrics.find((x) => x.name === 'LayoutCount').value
    const before = await layouts()
    await at(60, '', '1')
    await frames(10)
    assert.ok(await layouts() - before <= 1, `${name}: nothing is laid out again on the way`)
    assert.equal(await ev("document.querySelector('.diff').clientWidth"), to[2], `${name}: the code has its last width`)
    near(await ev('__line()'), y, `${name}: the line that is read stays on the way`)
    await at(20, '', '1')
    await shot(name)
    await end()
    assert.deepEqual(await ev(places), to, `${name}: it ends in its place`)
    assert.deepEqual(await ev(list), [!out, false, '', ''], `${name}: nothing of the motion is left`)
    near(await ev('__line()'), y, `${name}: the line that is read stays`)
  }

  // Pressed again on the way: back from there.
  const back = async (what) => {
    const [was, now] = await at(0, `const was = ${places}[0]; ${B}`, `[was, ${places}[0]]`)
    near(was, now, what)
  }
  const y = await ev('__line()')
  await at(20, B, '1')
  await back('it comes back from where it is')
  await at(20, '', '1')
  await back('and goes again')
  await end()
  assert.deepEqual([await ev(folded), await ev(places), await ev(list)], [true, shut, [false, false, '', '']], 'three presses')
  await ev(`${B}; ${B}; ${B}; true`)
  await end()
  assert.deepEqual([await ev(folded), await ev(places), await ev(list)], [false, open, [true, false, '', '']], 'three at once')
  // Where the list folds Split into Unified, each change rounds by half a pixel, with a motion or without.
  assert.ok(Math.abs(await ev('__line()') - y) <= 4, 'the line that is read after all of them')

  // Whatever comes before it is over ends it.
  const mouse = (type, [x, y], more = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...more })
  const middle = async (selector) => ev(`(({ x, y, width, height }) => [x + width / 2, y + height / 2])(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`)
  const over = `[${motions}.length, ${places}[0], document.querySelector('.panel').inert, document.querySelector('.body').style.overflow]`
  for (const [what, act] of [
    ['a press in the code', async () => { const [x] = await middle('.diff'); await mouse('mousePressed', [x, await ev('__line()') + 4], { buttons: 1 }) }],
    ['another key', () => ev("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true })); true")],
    ['another window size', () => ev("dispatchEvent(new Event('resize')); true")],
    ['a hidden page', () => ev("document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); true")],
    ['the wheel', async () => { await mouse('mouseWheel', await middle('.diff'), { button: 'none', clickCount: 0, deltaX: 0, deltaY: 40 }); await until(`!${motions}.length`) }],
    ['reduced motion', async () => { await reduce(true); await reduce(false) }]
  ]) {
    assert.equal(await at(20, B, `${motions}.length > 0`), true, `${what}: on its way`)
    await act()
    assert.deepEqual(await ev(over), [0, await ev(folded) ? 0 : wide, false, ''], `${what} ends it`)
    if (what.startsWith('a press')) await mouse('mouseReleased', [5, 5])
    await settled()
  }
  // Drawn again on the way: it goes on, and leaves nothing either.
  await at(20, B, '1')
  await ev("(() => { const r = JSON.parse(window.__text); r.title += '.'; window.__replace(JSON.stringify(r)); return true })()")
  await frames(3)
  await end()
  assert.deepEqual(await ev(over), [0, await ev(folded) ? 0 : wide, false, ''], 'a redraw on the way')
  // The page scrolls to keep the line that is read, and is told of it a frame later. A press or Space in between still holds the motion.
  const fold = '.diff .file:has(.view-line) .file-head button[aria-expanded]'
  for (const [what, selector, event, release] of [
    ['a press', fold, "new PointerEvent('pointerdown', { pointerId: 1, buttons: 1, bubbles: true })", "new PointerEvent('pointerup', { pointerId: 1, bubbles: true })"],
    ['Space', '[data-anchor="header.list"]', "new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true })"]
  ]) {
    const [scrolled, goesOn] = await at(20, `const diff = document.querySelector('.diff'); ${B}; diff.scrollTop += 40; const away = diff.scrollTop`, `await (async () => {
      await new Promise(requestAnimationFrame)
      const scrolled = diff.scrollTop !== away, el = document.querySelector(${JSON.stringify(selector)})
      el.dispatchEvent(${event})
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
      return [scrolled, ${motions}.length > 0]
    })()`)
    assert.deepEqual([scrolled, goesOn], [true, true], `${what}: the page's own scroll does not end it`)
    if (release) await ev(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(${release}); true`)
    await end()
  }
  // A real press on a button that is on its way: it stays under the pointer, and the click gets there.
  await ev("document.querySelector('.diff').scrollTop = 0; true")
  await settled()
  const told = await ev(`document.querySelector(${JSON.stringify(fold)}).ariaExpanded`)
  await at(20, B, '1')
  await settled() // the page may still scroll to keep the line: the button would leave the place that is pressed
  const on = await middle(fold)
  await mouse('mousePressed', on, { buttons: 1 })
  // Until the press comes it goes on by a hair, however slow it is made.
  for (const [i, x] of (await middle(fold)).entries()) near(x, on[i], 'held under the pointer', 0.01)
  assert.equal(await ev(`${motions}.length > 0 && ${motions}.every((a) => a.playState === 'paused')`), true, 'held')
  await mouse('mouseReleased', on)
  assert.notEqual(await ev(`document.querySelector(${JSON.stringify(fold)}).ariaExpanded`), told, 'the click gets there')
  await end()

  // Space on its own button comes with a click on the release: back from where it is then.
  await ev("document.querySelector('.diff').scrollTop = 0; document.querySelector('[data-anchor=\"header.list\"]').focus(); true")
  await settled()
  await at(20, B, '1')
  const space = (type) => cdp('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, ...(type === 'keyDown' ? { text: ' ' } : {}) })
  const held = (await ev(places))[0]
  await ev(`addEventListener('click', () => { for (const a of ${motions}) { a.playbackRate = 1e-6; a.currentTime = 0 } window.__turned = [${motions}.length > 0, ${places}[0]] }, { once: true }); true`)
  await space('keyDown')
  near((await ev(places))[0], held, 'Space is down')
  await space('keyUp')
  await until('window.__turned')
  const [turns, from] = await ev('window.__turned')
  assert.ok(turns, 'Space turns it back')
  near(from, held, 'Space turns it back from where it is')
  await end()

  // What the agent says at a line has its place on screen, not in the code: out of sight on the way, then beside its line at once.
  const says = ".ac:not([hidden])"
  const beside = async (what) => {
    // Nothing of it moves any more.
    let was = ''
    for (let same = 0; same < 4;) {
      await frames(5)
      const now = JSON.stringify(await ev(`document.querySelector('${says}')?.getBoundingClientRect()`))
      same = now && now === was ? same + 1 : 0
      was = now
    }
    const x = `document.querySelector('${says}').getBoundingClientRect().x`, seen = `getComputedStyle(document.querySelector('${says}')).opacity`
    for (const way of ['one way', 'the other way']) {
      assert.deepEqual(await at(20, `document.querySelector('[data-anchor="header.list"]').click()`, `[${motions}.length > 0, ${seen}, getComputedStyle(document.querySelector('${says}')).pointerEvents]`), [true, '0', 'none'], `${what}, ${way}: out of sight on the way`)
      await frames(3)
      const first = await ev(`(async () => { dispatchEvent(new Event('resize')); await new Promise(requestAnimationFrame); return ${x} })()`)
      await until(`${seen} === '1'`)
      await settled()
      near(first, await ev(x), `${what}, ${way}: in its last place as soon as it is seen`)
    }
  }
  const finding = 'post-not-idempotent'
  await ev(`(() => {
    window.__handlers['agent.attach'] = async () => ({ workspace: { id: 'ws1', name: 'sample' }, agent: { terminalId: 't1', agent: 'claude', state: 'done' } })
    window.__handlers['agent.ask'] = async ({ request }) => {
      const r = JSON.parse(window.__text), f = r.findings.find((x) => x.id === '${finding}')
      f.explain ??= { steps: [], requests: [] }
      f.explain.requests.push(request)
      window.__replace(JSON.stringify(r))
      return { workspace: { id: 'ws1', name: 'sample' }, terminalId: 't1', agent: 'claude' }
    }
    document.querySelector('[data-anchor="header.agent"]').click()
  })()`)
  await until(`document.querySelector('[data-anchor="header.agent"] .agent-dot')`)
  if (await ev(folded)) await ev(`${B}; true`)
  await end()
  await click(...await middle(`[data-anchor="row.${finding}"]`))
  await settled()
  await until("document.querySelector('.card')")
  await key('?', 'Slash', 8)
  await until("document.activeElement.matches('.ask-more textarea')")
  // While something is written it rests beside the card.
  await until("document.querySelector('.ac.idle:not([hidden])')")
  await beside("the agent's cursor")
  await ev("document.querySelector('.ask-more textarea').focus(); true")
  await cdp('Input.insertText', { text: 'Does the request keep its key?' })
  await key('Enter', 'Enter', MOD)
  await until("document.querySelector('.ac-question.waiting:not([hidden])')")
  await ev('document.activeElement.blur(); true')
  await beside('a question that waits')

  // Whatever ends the motion, it is back at once: also where the focus is.
  const opacity = `Number(getComputedStyle(document.querySelector('${says}')).opacity)`
  assert.equal(await at(20, B, opacity), 0, 'out of sight before reduced motion')
  await reduce(true)
  assert.deepEqual(await ev(`[${opacity}, document.querySelector('${says}').getAnimations().length, ${motions}.length]`), [1, 0, 0], 'reduced motion on the way: all at its end at once')
  await reduce(false)
  await settled()
  // So does a scroll of the person, also where a press holds it still: just before the press, in a card or sideways. Only the page's own is not one.
  await ev(`(() => {
    const wide = document.createElement('div'), style = document.createElement('style')
    wide.id = 'wide'; wide.style.cssText = 'width: 3000px; height: 1px'
    style.textContent = '.card .card-body { max-height: 10px }'; wide.append(style)
    document.querySelector('.diff').append(wide); return true
  })()`)
  await settled()
  const wheel = "diff.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))", press = `document.querySelector(${JSON.stringify(fold)}).dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, buttons: 1, bubbles: true }))`
  const own = 'diff.scrollTop += step; await frame()', later = 'await frame(); await frame()'
  // The page has put its place back, and the event of that is still to come: it is not where its last event found it. Put back before the frame, both scrolls
  // give one event, and none is left: once more.
  const putBack = `let seen = diff.scrollTop; diff.addEventListener('scroll', () => { seen = diff.scrollTop })
      for (let tries = 0; tries < 20 && ${motions}.length && diff.scrollTop === seen; tries++) { ${own} }`
  for (const [what, act] of [
    ['the wheel, then a press', `${wheel}; move(diff, 'scrollTop', step); ${press}`],
    ["the wheel sideways after the page's own scroll, then a press", `${own}; ${wheel}; move(diff, 'scrollLeft', 20); ${press}`],
    ["the wheel sideways in the editor before the page's own event, then a press", `${putBack}; const pending = diff.scrollTop !== seen, from = seen; diff.querySelector('.editor.modified .view-line').dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaX: 20 })); ${press}; held = pending && ${motions}.length > 0; diff.addEventListener('scroll', () => { moved = diff.scrollTop !== from }, { once: true })`], // Monaco's: no scroll of its own here
    ['a press, then a scroll in a card', `${own}; ${later}; ${press}; held = ${motions}.length > 0; const card = document.querySelector('.card .card-body'); move(card, 'scrollTop', card.scrollTop ? -card.scrollTop : 20)`],
    ['a press, then a scroll sideways', `${own}; ${later}; ${press}; held = ${motions}.length > 0; move(diff, 'scrollLeft', 20)`],
    ["a press, then a scroll sideways in the same event as the page's own", `${own}; ${press}; held = ${motions}.length > 0; move(diff, 'scrollLeft', 20)`]
  ]) {
    const [out, held, moved, ...now] = await at(20, B, `await (async () => {
      const diff = document.querySelector('.diff'), step = diff.scrollTop > 40 ? -40 : 40, frame = () => new Promise(requestAnimationFrame), out = ${opacity}
      let held = true, moved = false
      const move = (el, axis, by) => {
        const was = el[axis]
        el[axis] += by
        const changed = el[axis] !== was
        el.addEventListener('scroll', () => { moved = changed }, { once: true })
      }
      ${act}
      ${later}
      return [out, held, moved, ${opacity}, ...${over}]
    })()`)
    assert.deepEqual([out, held, moved], [0, true, true], `${what}: on its way until then`)
    assert.deepEqual(now, [1, 0, await ev(folded) ? 0 : wide, false, ''], `${what}: the list and the note are back at once`)
    await ev(`document.querySelector(${JSON.stringify(fold)}).dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true })); document.querySelector('.diff').scrollLeft = document.querySelector('.card .card-body').scrollTop = 0; true`)
    await settled()
  }
  await ev("document.querySelector('#wide').remove(); true")
  await settled()
  // An answer opens beside its line while its card is out of sight.
  const height = await ev('innerHeight'), tall = async (px) => {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height: px, deviceScaleFactor: 1, mobile: false })
    await until(`innerHeight === ${px}`)
    await settled()
  }
  await tall(440)
  await ev("document.querySelector('.diff').scrollTop = 0; true")
  await settled()
  await ev(`(() => {
    const r = JSON.parse(window.__text), f = r.findings.find((x) => x.id === '${finding}'), asked = f.explain.requests.at(-1), at = new Date().toISOString()
    asked.answeredAt = at
    f.thread.push({ id: 'answer', requestId: asked.id, from: 'agent', agentId: 'claude', at, text: 'It does.' })
    window.__replace(JSON.stringify(r))
  })()`)
  const closes = "document.querySelector('.ac-question-close')"
  await until(`${closes}?.checkVisibility({ visibilityProperty: true })`)
  await settled()
  assert.deepEqual(await at(20, B, `(() => { const was = ${opacity}; document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); ${closes}.focus(); return [was, ${opacity}] })()`), [0, 1], 'a key ends it: what it brings the focus to is in sight')
  await settled()
  for (const way of ['one way', 'the other way']) {
    const was = await ev(folded)
    await ev(`(() => { ${closes}.focus(); window.__least = 1; const look = () => { window.__least = Math.min(window.__least, ${opacity}); window.__looks = requestAnimationFrame(look) }; look(); return true })()`)
    await key('b', 'KeyB')
    await frames(20)
    assert.deepEqual(await ev(`(cancelAnimationFrame(window.__looks), [${folded}, window.__least, document.activeElement === ${closes}])`), [!was, 1, true], `B in an answer, ${way}: the focus stays in sight`)
    await settled()
  }
  await ev('document.activeElement.blur(); true')
  await tall(height)

  // A hunk's title is a line too. More lines than it could move without a wait: the same both ways, whatever is drawn at either width.
  const lines = async (last) => {
    await ev(`(() => { const r = JSON.parse(window.__text)
      Object.assign(r, { findings: [], notes: [], files: Array.from({ length: 16 }, (_, k) => ({ path: 'src/part' + k + '.ts', status: 'added', hunks: [{ header: '@@ -0,0 +1 @@', lines: Array.from({ length: k < 15 ? k ? 80 : 57 : ${last} }, (_, i) => ({ type: 'add', newNo: i + 1, text: 'const part' + i + ' = 1' })) }] })) })
      window.__replace(JSON.stringify(r)); document.querySelector('#tab-files').click(); return true })()`)
    await until("document.querySelectorAll('.diff .file:not(.collapsed) .monaco-editor .view-line').length > 600 && document.querySelectorAll('.diff .file').length === 16 && [...document.querySelectorAll('.diff .file')].every((f) => f.querySelector('.view-line'))")
    await ev("document.querySelector('.diff').scrollTop = 0; true")
    await settled()
  }
  if (await ev(folded)) await ev(`${B}; true`)
  await lines(1)
  // Far more elements than lines.
  assert.ok(await ev("document.querySelector('.diff').getElementsByTagName('*').length") > 8000)
  await sameBothWays(true, '900 lines')
  await lines(2)
  await sameBothWays(false, '901 lines')
  // No cut is left at rest, whatever came before: it would keep pictures below the screen from loading ahead.
  assert.equal(await ev("getComputedStyle(document.querySelector('.body')).overflow"), 'visible')
  done()
}
