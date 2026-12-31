import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// The list goes out at the left and comes in again, and the code goes along. Each motion is held at a moment of its own, never waited for.
export async function scene({ ev, cdp, sleep, OUT, logs, mode }) {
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
  const list = "[document.querySelector('.panel').checkVisibility({ visibilityProperty: true }), document.querySelector('.panel').inert, document.querySelector('.panel').getAttribute('style') || '']"
  const settled = async () => {
    let was = ''
    for (let same = 0; same < 4;) {
      await frames(5)
      const now = JSON.stringify(await ev(`[${places}.map(Math.round), document.querySelector('.diff').scrollTop, document.querySelector('.diff').scrollHeight]`))
      same = now === was ? same + 1 : 0
      was = now
    }
  }
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1, `${what}: ${a}, ${b}`)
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
  if (width <= 520) {
    for (const to of [true, false]) assert.deepEqual(await ev(`(() => { ${B}; return [${motions}.length, ${folded}] })()`), [0, to], 'a narrow window: at once')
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
    assert.deepEqual(first.slice(1), [out, [true, out, out ? 'visibility: visible;' : '']], `${name}: the state is there at once, and what goes cannot be pressed`)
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
    assert.deepEqual(await ev(list), [!out, false, ''], `${name}: nothing of the motion is left`)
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
  assert.deepEqual([await ev(folded), await ev(places), await ev(list)], [true, shut, [false, false, '']], 'three presses')
  await ev(`${B}; ${B}; ${B}; true`)
  await end()
  assert.deepEqual([await ev(folded), await ev(places), await ev(list)], [false, open, [true, false, '']], 'three at once')
  // Where the list folds Split into Unified, each change rounds by half a pixel, with a motion or without.
  assert.ok(Math.abs(await ev('__line()') - y) <= 4, 'the line that is read after all of them')

  // Whatever comes before it is over ends it.
  const mouse = (type, [x, y], more = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...more })
  const middle = async (selector) => ev(`(({ x, y, width, height }) => [x + width / 2, y + height / 2])(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`)
  const over = `[${motions}.length, ${places}[0], document.querySelector('.panel').inert]`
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
    assert.deepEqual(await ev(over), [0, await ev(folded) ? 0 : wide, false], `${what} ends it`)
    if (what.startsWith('a press')) await mouse('mouseReleased', [5, 5])
    await settled()
  }
  // A real press on a button that is on its way: it stays under the pointer, and the click gets there.
  const fold = '.diff .file:has(.view-line) .file-head button[aria-expanded]'
  await ev("document.querySelector('.diff').scrollTop = 0; true")
  await settled()
  const told = await ev(`document.querySelector(${JSON.stringify(fold)}).ariaExpanded`)
  await at(20, B, '1')
  const on = await middle(fold)
  await mouse('mousePressed', on, { buttons: 1 })
  assert.deepEqual([await middle(fold), await ev(`${motions}.length > 0 && ${motions}.every((a) => a.playState === 'paused')`)], [on, true], 'held under the pointer')
  await mouse('mouseReleased', on)
  assert.notEqual(await ev(`document.querySelector(${JSON.stringify(fold)}).ariaExpanded`), told, 'the click gets there')
  await end()

  // More code than it could move without a wait.
  await ev("document.querySelector('.diff').append(Object.assign(document.createElement('div'), { hidden: true, innerHTML: '<i></i>'.repeat(8000) })); true")
  assert.equal(await ev(`(() => { ${B}; return ${motions}.length })()`), 0, 'a large review: at once')
  done()
}
