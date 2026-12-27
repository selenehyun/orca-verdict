// The heads of the files over their code: a redraw keeps their elements, and a press on Viewed does what it was pressed for.
import assert from 'node:assert/strict'

const BOX = '[data-anchor="header.viewed.src/cart.ts"]'
const VIEWED = `document.querySelector('${BOX}')`

export async function scene({ ev, cdp, mouse, key, sleep, logs }) {
  const until = async (what, expr) => {
    for (let i = 0; i < 200; i++) { if (await ev(expr)) return; await sleep(50) }
    assert.fail(`${what}: ${await ev(`document.querySelector('.bar-wrap')?.innerText`)}\n${logs.slice(-6).join('\n')}`)
  }
  const heads = `[...document.querySelectorAll('.diff .file-head')].map((head) => [...head.querySelectorAll('*')])`
  const draws = 'window.__verdict.renders'
  await until('Viewed can be pressed', `${VIEWED} && !${VIEWED}.disabled && !${VIEWED}.hasAttribute('aria-disabled')`)
  await sleep(500)

  // New elements for every file would make the browser lay out the whole page: with 1,000 files that took most of a redraw.
  await ev(`window.__heads = ${heads}; document.querySelector('.file[aria-label="src/cart.ts"] .file-head > .btn').focus(); window.__focus = document.activeElement; window.__draws = ${draws}`)
  await ev(`window.__on.theme.forEach((fn) => fn())`)
  await key('j', 'KeyJ')
  await until('J draws', `${draws} > window.__draws`)
  assert.equal(await ev(`${heads}.every((head, i) => head.length === window.__heads[i].length && head.every((el, j) => el === window.__heads[i][j]))`), true, 'a redraw keeps the elements of every head')
  assert.equal(await ev('window.__focus.isConnected'), true)

  const press = async (selector, during = () => {}) => {
    // Once it stands still with nothing over it: J may still be scrolling.
    await ev('window.__at = undefined')
    await until(`${selector} stands still`, `(() => { const el = document.querySelector('${selector}'), r = el.getBoundingClientRect(), was = String(window.__at); window.__at = [r.x + r.width / 2, r.y + r.height / 2]; const free = el.contains(document.elementFromPoint(...window.__at)); if (!free) el.scrollIntoView({ block: 'center' }); return free && was === String(window.__at) })()`)
    const [x, y] = await ev('window.__at')
    await mouse('mousePressed', x, y, 1)
    await during()
    await mouse('mouseReleased', x, y, 1, 0)
    await sleep(500)
  }
  // After a click the next key is the review's: it does not press the button in the head again.
  const name = '.file[aria-label="src/cart.ts"] .file-head .name'
  const folded = () => ev(`document.querySelector('${name}').ariaExpanded`)
  const was = await folded()
  await press(name)
  assert.notEqual(await folded(), was, 'the click folds the file, or opens it')
  await key('j', 'KeyJ')
  await sleep(300)
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, ...(type === 'keyDown' && { text: ' ' }) })
  await sleep(300)
  assert.notEqual(await folded(), was, 'Space after J leaves the file as the click made it')
  await press(name)
  assert.equal(await folded(), was)

  const said = `document.querySelector('[data-anchor="bar.message"]').textContent`
  const state = () => ev(`({ writes: window.__gh.writes.map(({ op, path, viewed }) => [op, path, viewed]), checked: ${VIEWED}.checked })`)

  await press(BOX, () => ev(`window.__on.theme.forEach((fn) => fn())`)) // a redraw comes with the release
  assert.deepEqual(await state(), { writes: [['viewed', 'src/cart.ts', true]], checked: true }, 'a redraw during the press loses nothing')
  await press(BOX)
  assert.deepEqual(await state(), { writes: [['viewed', 'src/cart.ts', true], ['viewed', 'src/cart.ts', false]], checked: false })
  // A box that was pressed follows what is set elsewhere.
  await press('[data-anchor="tab.files"]')
  for (const checked of [true, false]) {
    await press('[data-anchor="file.viewed.src/cart.ts"]')
    assert.equal((await state()).checked, checked, 'the box in the head follows the one in the list')
  }

  // Held while the pull request gets another head: nothing is sent, and the box is empty again.
  await press(BOX, async () => {
    await ev(`window.__old = window.__gh.pr.headSha; window.__gh.pr.headSha = 'c0ffee' + window.__old.slice(6); document.querySelector('[data-anchor="btn.ghRefresh"]').click()`)
    await sleep(900)
  })
  assert.equal((await state()).writes.length, 4, 'nothing is sent about a head that nobody saw')
  assert.equal((await state()).checked, false, 'and the box does not look checked')
  assert.match(await ev(said), /^PR에 새 커밋/)
  console.log('PASS file-heads')
}
