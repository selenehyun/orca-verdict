import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The buttons of a code selection are in sight and can be pressed, wherever its last line ends. Real drags; every place is measured, as rows are
 *  18 px on Linux and 20 px on a Mac. `cards`: with the explanation card of the agent cursor. */
export async function scene({ ev, cdp, mouse, click, drag, key, sleep, OUT, logs, cards, name }) {
  const wait = async (condition) => {
    for (let i = 0; i < 150; i++) {
      if (await ev(condition)) return
      await sleep(50)
    }
    assert.fail(`${condition}\n${logs.slice(-5).join('\n')}`)
  }
  const wrong = []
  const check = (what, ok, got) => { if (!ok) wrong.push(`${what}: ${JSON.stringify(got)}`) }
  const shot = async (stage) => writeFileSync(join(OUT, `selection-place-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await wait(`document.querySelectorAll('.editor.modified .view-line').length > 8`)
  await sleep(1500)
  await ev(`import('/vendor/monaco/monaco.js').then(({ editor }) => { window.__code = () => editor.getEditors().find((e) => e.getDomNode()?.closest('.editor.modified')); return true })`)
  /** Until the code, the page and the buttons stand still. */
  const still = () => ev(`new Promise((done) => {
    let was, since = performance.now()
    const end = since + 3000
    const look = () => {
      const now = ['.editor.modified .view-lines', '.gh-sel .btn-group', '.diff .host'].map((s) => { const b = document.querySelector(s)?.getBoundingClientRect(); return [b?.x, b?.y, b?.width] }).join()
      if (now !== was) was = now, since = performance.now()
      if (performance.now() - since > 150 || performance.now() > end) done(true)
      else requestAnimationFrame(look)
    }
    look()
  })`)
  /** Where a column of the line with this text is on screen, kept inside the visible code; `0` is the line's end. */
  const spot = (has, column) => ev(`(() => {
    const ed = __code(), model = ed.getModel(), line = model.getLinesContent().findIndex((l) => l.includes(${JSON.stringify(has)})) + 1
    const p = ed.getScrolledVisiblePosition({ lineNumber: line, column: ${column} || model.getLineMaxColumn(line) })
    const b = ed.getDomNode().getBoundingClientRect(), i = ed.getLayoutInfo()
    return [Math.max(b.left + i.contentLeft + 2, Math.min(b.left + p.left, b.left + i.contentLeft + i.contentWidth - 3)), b.top + p.top + p.height / 2]
  })()`)
  const toLeft = (x) => ev(`(() => { __code().setScrollLeft(${x}); return true })()`)
  /** Nothing selected, and the middle of these lines at `y` of the window. */
  const ready = async (from, to, y = 430) => {
    await key('Escape', 'Escape')
    await ev(`(() => { __code().setPosition({ lineNumber: 1, column: 1 }); return true })()`)
    await toLeft(0)
    await still()
    const [a, b] = [await spot(...from), await spot(...to)]
    await ev(`(() => { document.querySelector('.diff').scrollBy({ top: ${(a[1] + b[1]) / 2 - y}, behavior: 'instant' }); return true })()`)
    await still()
  }
  const select = async (from, to, y) => {
    await ready(from, to, y)
    await drag(await spot(...from), await spot(...to))
    await wait(`!!document.querySelector('.editor.modified .gh-sel button')`)
    await still()
  }
  const read = () => ev(`(() => {
    const ed = __code(), d = ed.getDomNode(), all = [...d.querySelectorAll('.gh-sel button')]
    if (!all.length) return null
    const g = d.querySelector('.gh-sel .btn-group').getBoundingClientRect(), s = ed.getSelection(), b = d.getBoundingClientRect()
    const last = s.endColumn === 1 && s.endLineNumber > s.startLineNumber ? s.endLineNumber - 1 : s.endLineNumber
    const end = ed.getScrolledVisiblePosition({ lineNumber: last, column: ed.getModel().getLineMaxColumn(last) })
    const first = ed.getScrolledVisiblePosition({ lineNumber: s.startLineNumber, column: 1 })
    return {
      pressed: all.map((x) => { const r = x.getBoundingClientRect(); return [r.left + 2, r.right - 2].every((at) => [0.3, 0.7].every((part) => x.contains(document.elementFromPoint(at, r.top + r.height * part)))) }),
      names: all.map((x) => [x.ariaLabel, x.getAttribute('aria-keyshortcuts')].join()),
      x: Math.round(g.x), y: Math.round(g.y),
      // From the end of the last line's text, and in rows from the first and the last selected one.
      byEnd: [Math.round(g.x - b.left - end.left), Math.round(g.y - b.top - end.top)],
      row: g.y + g.height / 2 < b.top + first.top ? 'over' : g.y + g.height / 2 > b.top + end.top + end.height ? 'under' : 'same',
      covers: [...d.querySelectorAll('.selected-text')].map((x) => x.getBoundingClientRect()).some((q) => q.width > 1 && q.left < g.right - 1 && q.right > g.left + 1 && q.top < g.bottom - 5 && q.bottom > g.top + 5),
      selected: ed.getModel().getValueInRange(s)
    }
  })()`)
  /** All buttons can be pressed, off the selected code, in one of these rows. */
  const seen = async (what, ...rows) => {
    const got = await read()
    check(what, got?.pressed.every(Boolean) && !got.covers && (!rows.length || rows.includes(got.row)), got)
    return got
  }
  const press = async (key, code, windowsVirtualKeyCode, modifiers = 0) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers }) }
  const word = [['const first', 9], ['const first', 14]]

  if (cards) {
    // The explanation card comes after the buttons have their place: it leaves them free.
    const answered = `document.querySelector('.ac-selection:not(.ac-question):not([hidden]) [aria-busy=false]')?.checkVisibility({ visibilityProperty: true })`
    for (const [what, from, to] of [['a word on an overflowing line', ...word], ['several lines', ['void 0', 3], ['const footer', 12]], ['deleted lines under it', ['const header', 9], ['const header', 15]]]) {
      await select(from, to)
      const before = await read()
      await wait(answered)
      await sleep(600)
      const after = await seen(`${what}, with the card`)
      check(`${what}: the card moves nothing`, before.x === after.x && before.y === after.y, [before, after])
      await shot('card-' + what.replaceAll(' ', '-'))
    }
    assert.deepEqual(wrong, [])
    console.log('PASS selection-place card')
    return
  }

  await select(['void 0', 3], ['void 0', 0])
  const short = await seen('a short line', 'same')
  check('a short line has them at the end of its text', short.byEnd[0] === 16 && short.byEnd[1] === -2, short)
  check('the last characters are selected', short.selected === 'void 0', short.selected)
  check('three named buttons', short.names.length === 3 && short.names.every((x) => /^\S/.test(x) && !x.startsWith(',')), short.names)

  await select(...word)
  const one = await seen('one word on an overflowing line', 'under')
  check('the same names', String(one?.names) === String(short.names), one?.names)
  await shot('word')

  // Once chosen the place stays: on the way of the pointer, and while the code scrolls sideways under the buttons.
  for (const x of [40, 200, 9999, 0]) {
    await toLeft(x)
    await still()
    await seen(`scrolled sideways to ${x}`, 'under')
  }
  const there = await read()
  const [fromX, fromY] = await spot(...word[1])
  const to = [there.x + 12, there.y + 12]
  for (let i = 1; i <= 8; i++) {
    await mouse('mouseMoved', fromX + (to[0] - fromX) * i / 8, fromY + (to[1] - fromY) * i / 8, 1, 0)
    const now = await read()
    check('they wait for the pointer', now && now.x === there.x && now.y === there.y, now)
  }

  await select(['const first', 15], ['const first', 3])
  await seen('an overflowing line, to the left', 'under')
  await select(['const first', 3], ['const first', 0])
  await seen('an overflowing line, to the right', 'under')
  await select(['void 0', 3], ['const footer', 12])
  const down = await seen('several lines, down, the last one overflowing', 'under')
  await select(['const footer', 12], ['void 0', 3])
  const up = await seen('several lines, up, the last one overflowing', 'under')
  check('up and down select the same', up?.selected === down?.selected && up?.selected.split('\n').length === 4, [up?.selected, down?.selected])
  // At the end of the longest overflowing line, scrolled there: the text ends in sight, with no room for all of the buttons.
  await ready(['const header', 9], ['const header', 15])
  await toLeft(9999)
  await still()
  const end = await spot('const header', 0)
  await drag([end[0] - 40, end[1]], end)
  await still()
  await seen('the end of the longest overflowing line, scrolled there', 'under', 'over')

  const unified = await ev(`!document.querySelector('.monaco-diff-editor.side-by-side')`)
  await select(['const header', 9], ['const header', 15])
  await seen('deleted lines under the selection', unified ? 'over' : 'under')
  await shot('deleted')

  // The row just above the bottom bar: the window ends there.
  const width = Number(process.env.W ?? 1400)
  const size = (w, h) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
  const row = await ev(`__code().getScrolledVisiblePosition({ lineNumber: 1, column: 1 }).height`)
  const bar = () => ev(`document.querySelector('.bar-wrap').getBoundingClientRect().top`)
  await select(...word)
  const bottom = await ev(`document.querySelector('.gh-sel .btn-group').getBoundingClientRect().bottom`)
  await size(width, Math.round(bottom + 900 - await bar() - 4))
  await still()
  await seen('a resize that clips only the bottom of the buttons', 'over')
  await size(width, 900)
  await still()

  await ready(...word)
  await ev(`document.querySelector('.diff').scrollTop = 0`)
  await still()
  await size(width, Math.round((await spot(...word[0]))[1] + row / 2 + 1 + 900 - await bar()))
  await sleep(400)
  await ev(`document.querySelector('.diff').scrollTop = ${row * 2}`)
  await still()
  const p = await spot(...word[0])
  await drag(p, await spot(...word[1]))
  await still()
  await seen('buttons fit below before scrolling', 'under')
  await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: p[0], y: p[1], deltaX: 0, deltaY: -200 })
  await still()
  await seen('a vertical scroll leaves the selection just above the bottom bar', 'over')
  await shot('bar')
  await size(width, 900)
  await sleep(400)

  // By the keyboard.
  await ready(...word)
  await click(...await spot('const first', 9))
  for (let i = 0; i < 5; i++) await press('ArrowRight', 'ArrowRight', 39, 8)
  await still()
  const typed = await seen('selected by the keyboard', 'under')
  check('the keyboard selects the word', typed?.selected === 'first', typed?.selected)

  // A new size, wrapped lines and the other view: in sight again, or gone with the selection.
  await select(['void 0', 3], ['const footer', 12])
  for (const [w, h] of [[Math.max(320, width - 300), 900], [width + 200, 900], [width, 560], [width, 900]]) {
    await size(w, h)
    await sleep(300)
    await still()
    await seen(`a window of ${w} × ${h}`)
  }
  for (const wrap of ['on', 'off']) {
    await ev(`(() => { window.__on['editor.typography.changed'].forEach((f) => f({ cssFontFamily: 'Menlo, monospace', fontSize: 13, lineHeight: ${row}, fontLigatures: false, wordWrap: '${wrap}' })); return true })()`)
    await sleep(500)
    await still()
    if (await read()) await seen(`wrap ${wrap}`)
  }
  await select(...word)
  await key('s', 'KeyS')
  await sleep(900)
  await still()
  if (await read()) await seen('the other view')
  await key('s', 'KeyS')
  await sleep(900)

  // The comment button opens the box under the lines; the same lines again have no room under them.
  await select(...word)
  const button = await read()
  await mouse('mouseMoved', button.x + 12, button.y + 12, 1, 0)
  await click(button.x + 12, button.y + 12)
  await sleep(500)
  const opened = await ev(`document.activeElement.matches('.gh-compose textarea')`)
  check('a press on the comment button opens the box', opened, button)
  if (opened) {
    await ev(`(() => { document.activeElement.blur(); return true })()`)
    await select(...word)
    await seen('a box under the line', 'over', 'same')
    await shot('box')
  }

  // A double tap selects via Monaco's mouse path after pointerup.
  await ready(...word)
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  const [x, middle] = await spot('const first', 10)
  const y = middle - 4 // Chrome on Linux moves a touch within 10 px of the box left open below onto it.
  for (let i = 0; i < 2; i++) {
    await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await still()
  const tapped = await seen('double tap leaves the buttons pressable')
  check('the double tap selects the word', tapped?.selected === 'first', tapped?.selected)
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: false })

  // A box above the line and the bottom bar under it: the buttons stay near the selection, not on the far side of the box.
  await select(['void 0', 3], ['void 0', 0])
  const upper = await read()
  await click(upper.x + 12, upper.y + 12)
  await sleep(500)
  check('the box above opens', await ev(`document.activeElement.matches('.gh-compose textarea')`), upper)
  await ev(`(() => { document.activeElement.blur(); return true })()`)
  await ready(...word)
  await size(width, Math.round((await spot(...word[0]))[1] + row / 2 + 6 + 900 - await bar()))
  await sleep(400)
  await still()
  await drag(await spot(...word[0]), await spot(...word[1]))
  await still()
  const near = await read()
  check('a box above keeps the buttons near the selection', near?.pressed.every(Boolean) && near.byEnd[1] >= -4 * row, near)
  await shot('box-above')
  assert.deepEqual(wrong, [])
  console.log('PASS selection-place', name)
}
