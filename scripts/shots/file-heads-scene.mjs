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
  await ev(`window.__heads = ${heads}; document.querySelector('.file[aria-label="src/cart.ts"] .file-head-actions > .btn').focus(); window.__focus = document.activeElement; window.__draws = ${draws}`)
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

  // A head follows what it shows, also what comes from outside its file, and keeps its elements then too.
  const theme = `window.__on.theme.forEach((fn) => fn())`
  const cart = `document.querySelector('.file[aria-label="src/cart.ts"] .file-head')`
  const change = (code) => ev(`(() => { const r = JSON.parse(window.__text), cart = r.files.find((f) => f.path === 'src/cart.ts'); ${code}; window.__replace(JSON.stringify(r)); return true })()`)
  const kept = async (why) => assert.equal(await ev(`window.__heads.every((head) => head.every((el) => el.isConnected))`), true, `${why}: the elements stay`)
  const opens = `[...document.querySelectorAll('.diff .file-head .btn[aria-keyshortcuts]')]`
  await ev(`window.__heads = ${heads}; true`)
  await ev(`orca.locale = 'en'; ${theme}`)
  await until('every head is in the other language', `${opens}.length === window.__heads.length && ${opens}.every((el) => el.firstChild.data === '↗ Open file')`)
  await kept('another language')
  await ev(`orca.settings.set('keyOpenFile', 'Y')`)
  await until('every head has the new key', `${opens}.every((el) => el.ariaKeyShortcuts === 'Y' && el.querySelector('kbd').textContent === 'Y')`)
  await kept('another key')
  await ev(`window.__changed = new Set(); window.__watch = new MutationObserver((all) => all.forEach(({ target }) => window.__changed.add((target.closest ? target : target.parentElement).closest('.file').ariaLabel)))
    document.querySelectorAll('.diff .file-head').forEach((head) => window.__watch.observe(head, { subtree: true, childList: true, attributes: true, characterData: true })); true`)
  await change(`cart.previousPath = 'src/basket.ts'`)
  await until('the head has the old name', `${cart}.querySelector('.renamed')?.title === 'src/basket.ts'`)
  await sleep(300)
  assert.deepEqual(await ev(`window.__watch.disconnect(); [...window.__changed]`), ['src/cart.ts'], 'no other head changes')

  // A press takes what is true then, also what the head does not show: the text of an explanation whose dot is in the head of a folded file.
  if (await folded() === 'true') await press(name)
  await change(`r.selectionExplanations = [{ id: 'dot', path: 'src/cart.ts', side: 'new', line: 5, endLine: 5, col: 3, endCol: 4, head: r.github?.headSha ?? '',
    code: cart.hunks.flatMap((h) => h.lines).find((x) => x.newNo === 5).text[2], summary: 'Saved', text: 'The first text' }]`)
  const dot = '.file[aria-label="src/cart.ts"] .file-head .selection-mark-dot'
  await until('the dot is in the head', `!!document.querySelector('${dot}')`)
  await change(`r.selectionExplanations[0].text = 'The second text'`)
  await sleep(500)
  await press(dot)
  const explained = (text) => `[...document.querySelectorAll('.ac-selection:not([hidden])')].some((el) => el.innerText.includes('${text}'))`
  await until('the explanation opens as it is now', explained('The second text'))
  await key('Escape', 'Escape')
  await change('r.selectionExplanations = []')
  await until('the dot is gone', `!document.querySelector('${dot}')`)

  // A head that throws leaves the others, and the page, in use. It is drawn again at the next draw.
  logs.length = 0
  await ev(`(() => {
    const { setAttribute } = Element.prototype
    Element.prototype.setAttribute = function (...args) { if (${cart}.contains(this)) throw new Error('seeded head failure'); return setAttribute.apply(this, args) }
    window.__mend = () => { Element.prototype.setAttribute = setAttribute }
    orca.locale = 'ko'; ${theme}
  })()`)
  await sleep(300)
  assert.deepEqual(await ev(`[${cart}.childElementCount, ${opens}.length, ${opens}.every((el) => el.firstChild.data === '↗ 파일 열기'), document.querySelector('.panel').textContent.includes('cart.ts')]`), [0, await ev('window.__heads.length') - 1, true, true], 'only the head that threw is empty')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [], 'its failure is caught')
  await ev(`window.__mend(); ${theme}`)
  await until('the head is back', `${cart}.querySelector('.name')?.textContent === 'src/cart.ts' && ${opens}.length === window.__heads.length`)

  // The parts of a head are also called to compare it. One that throws there keeps its head as it was, and every other head and the code of every file are drawn.
  logs.length = 0
  await ev(`(() => {
    const { get } = Map.prototype
    Map.prototype.get = function (key) { if (key === 'src/cart.ts' && new Error().stack.includes('ScreensButton')) throw new Error('seeded part failure'); return get.call(this, key) }
    window.__mend = () => { Map.prototype.get = get }
    orca.locale = 'en'; ${theme}
  })()`)
  const code = (path) => `[...document.querySelectorAll('.file[aria-label="${path}"] .view-line')].some((el) => el.textContent.includes('seededLine'))`
  await change(`for (const f of r.files) for (const line of f.hunks.flatMap((h) => h.lines)) if (line.type === 'add') line.text = 'seededLine'; cart.previousPath = 'src/bag.ts'`)
  await until('every file has its new code, and every other head the other language', `${code('src/cart.ts')} && ${code('src/text.ts')} && ${opens}.filter((el) => el.firstChild.data === '↗ Open file').length === window.__heads.length - 1`)
  assert.equal(await ev(`${cart}.querySelector('.renamed')?.title`), 'src/basket.ts', 'the head with the part that threw is as before')
  assert.ok(logs.length && logs.every((line) => line.startsWith('EXC Error: seeded part failure')), `the failure is reported: ${logs.join('\n')}`)
  await ev(`window.__mend(); ${theme}`)
  await until('the head follows again', `${cart}.querySelector('.renamed')?.title === 'src/bag.ts' && ${opens}.every((el) => el.firstChild.data === '↗ Open file')`)

  // The head of a file that left the review is let go of, and a new one stands there when it is back.
  await ev(`window.__gone = ${cart}; window.__full = window.__text; true`)
  await change(`r.files = r.files.filter((f) => f !== cart); r.findings = r.findings.filter((f) => f.file !== 'src/cart.ts'); r.notes = []`)
  await until('the file is gone', `!${cart}`)
  assert.equal(await ev('window.__gone.childElementCount'), 0)
  await ev('window.__replace(window.__full)')
  await until('the file is back', `${cart}?.querySelector('.name')?.textContent === 'src/cart.ts'`)
  console.log('PASS file-heads')
}
