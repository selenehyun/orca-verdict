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
  /** `act`, then the motions it started all but stopped at `ms`: what `read` says there. */
  const at = (ms, act, read) => ev(`(() => { ${act}; for (const a of ${motions}) { a.playbackRate = 1e-6; a.currentTime = ${ms} } return ${read} })()`)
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

  /** Presses a fold's button: `below` is what stands under what it opens, `inside` a row in it. */
  const fold = async (name, button, below, inside) => {
    const press = `${find(button)}.click()`, top = `${find(below)}.getBoundingClientRect().top`, long = "document.querySelector('.plist').scrollHeight"
    const state = `[${top}, ${find(button)}.ariaExpanded, ${long}, !!${find(inside)}, document.querySelectorAll('.panel > [inert]').length]`
    const [shut, , short] = await ev(state)
    const [opening, said, tall, there] = await at(40, press, state)
    await shot(`${name}-opening`)
    assert.deepEqual([said, there], ['true', true], `${name}: open at once`)
    const [open, , height] = await end(state)
    assert.equal(tall, height, `${name}: the list has its length at once`)
    between(opening, shut, open, `${name} opens`)
    const [closing, saidShut, less, gone, pictures] = await at(40, press, state)
    await shot(`${name}-folding`)
    assert.deepEqual([saidShut, less, gone], ['false', short, false], `${name}: shut at once`)
    assert.ok(pictures > 0, `${name}: its rows go`)
    between(closing, open, shut, `${name} folds`)
    // Pressed in the middle: on from there, and what had left is not there twice.
    const [again, , , , left] = await at(0, press, state)
    near(again, closing, `${name}: a press on the way goes on from there`)
    assert.equal(left, 0, `${name}: no row twice`)
    // Drawn again in the middle: the same.
    const half = await at(40, '', top)
    near(await at(0, 'window.__on.theme.forEach((fn) => fn())', top), half, `${name}: a redraw on the way goes on from there`)
    near(await end(top), open, `${name}: it ends in its place`)
    await ev(press)
    near(await end(top), shut, `${name}: and back`)
    await reduce(true)
    assert.deepEqual(await ev(`(() => { ${press}; return [${top}, ${motions}.length, document.querySelectorAll('.panel > [inert]').length] })()`), [open, 0, 0], `${name}: at once with reduced motion`)
    await ev(press)
    await reduce(false)
  }
  /** The line under the tabs and where it is painted. */
  const line = `(() => { const tab = ${find('.tab[aria-selected="true"]')}; return tab.getBoundingClientRect().x + new DOMMatrix(getComputedStyle(tab, '::after').transform).e })()`

  if (mode === 'conversation') {
    await until(`!!${find('#tab-conversation')}`)
    await ev(`${find('#tab-conversation')}.click()`)
    await until(`!!${find('[data-anchor="conversation.resolved"]')}`)
    await end('true')
    await ev(`document.querySelector('.conv').append(Object.assign(document.createElement('div'), { className: 'conv-item', id: 'below', textContent: 'Below' })); document.querySelector('.plist').scrollTop = 1e6; true`)
    await fold('resolved', '[data-anchor="conversation.resolved"]', '#below', '.conv > :nth-child(4) .conv-item')
    await ev(`${find('#tab-files')}.click()`)
    const group = '.review-order-groups > :first-child > '
    if (await ev(`${find(group + 'button')}.ariaExpanded`) === 'true') await ev(`${find(group + 'button')}.click()`)
    await end('true')
    await fold('group', group + 'button', '.review-order-groups > :nth-child(2) > button', group + ':nth-child(2)')
  } else {
    await fold('decided', '[data-anchor="fold.decided"] button', '[data-anchor="fold.clean"]', '[data-anchor="section.decided"] .row')

    const share = (bar) => `${find(bar)}.getBoundingClientRect().width / ${find(bar)}.parentElement.getBoundingClientRect().width`
    const meter = share('.meter span')
    const accept = "document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', bubbles: true }))"
    const was = await ev(meter), filling = await at(60, accept, meter), full = await end(meter)
    assert.ok(full > was, 'a decision counts')
    between(filling * 1000, was * 1000, full * 1000, 'the progress bar')
    near(1000 * full, 10 * await ev(`parseFloat(${find('.meter span')}.style.width)`), 'it ends at its length')
    await reduce(true)
    assert.deepEqual(await ev(`(() => { ${accept}; return [Math.abs(${meter} - parseFloat(${find('.meter span')}.style.width) / 100) < .001, ${motions}.length] })()`), [true, 0], 'the bar with reduced motion')
    await reduce(false)

    const from = await ev(line), way = await at(40, `${find('#tab-files')}.click()`, line)
    await shot('tabs')
    between(way, from, await ev(`${find('#tab-files')}.getBoundingClientRect().x`), 'the line under the tabs')
    near(await at(0, `${find('#tab-findings')}.click()`, line), way, 'a tab pressed on the way: the line goes on from there')
    near(await end(line), from, 'the line ends under its tab')
    await reduce(true)
    assert.deepEqual(await ev(`(() => { ${find('#tab-files')}.click(); return [${line} - ${find('#tab-files')}.getBoundingClientRect().x, ${motions}.length] })()`), [0, 0], 'the line with reduced motion')
    await reduce(false)
    const seen = share('.covbar i')
    await ev(`${find('.frow:not(.mute) .fname')}.click()`) // there is no bar before the first one
    await end('true')
    const had = await ev(seen), next = await at(60, `${find('.frow:not(.mute) .fname')}.click()`, seen)
    between(next * 1000, had * 1000, 1000 * await end(seen), 'the bar of the seen files')
  }
  assert.deepEqual(logs.filter((x) => x.startsWith('EXC ')), [])
  console.log(`PASS list-motion ${mode ?? ''}`)
}
