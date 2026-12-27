// Moved code on the real screen (node scripts/shots/real.mjs off moved unified|split moved): invented code in the review `moved`, where one function
// went to another file with one line changed on the way, one to another place of its file, and one from a deleted file into a new one.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, click, key, sleep, OUT, mode, name, logs }) {
  const wait = async (expr) => {
    for (let i = 0; i < 80; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(100)
    }
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => writeFileSync(join(OUT, `moved-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (await ev('innerWidth < 600')) await wait(`(() => { const list = document.querySelector('header .icon-btn[aria-expanded]'); if (list?.ariaExpanded === 'true') list.click(); return list?.ariaExpanded === 'false' })()`)
  /** The title of one end: on screen, its place in the box, not hidden from a screen reader, and what a press there meets. */
  const title = (side, place) => `(() => {
    const b = document.querySelector('[data-anchor="moved.${side}.${place}"]')
    if (!b?.checkVisibility({ visibilityProperty: true })) return
    const row = b.closest('.moved-title'), go = row.querySelector('.moved-go')
    const [at, end, all, host] = [b, go.checkVisibility() ? go : b, row, b.closest('.host')].map((x) => x.getBoundingClientRect())
    const [x, y] = [at.left + at.width / 2, at.top + at.height / 2]
    if (!b.contains(document.elementFromPoint(x, y))) return
    const seen = (q) => { const el = row.querySelector(q); return el?.checkVisibility() ? el.textContent : null }
    return { text: [seen('b'), seen('.moved-what'), b.textContent, [...row.querySelectorAll('.moved-count > span')].filter((x) => x.checkVisibility()).map((x) => x.textContent).join('|'), seen('.moved-go > span')], name: b.ariaLabel, x, y, go: { x: end.left + end.width / 2, y: end.top + end.height / 2 }, top: all.top, height: all.height,
      inside: b.lastChild.getBoundingClientRect().right <= at.right && at.width >= 24 && end.width >= 24 && end.right <= host.right + 1 && [...row.children].every((x, i, list) => !x.checkVisibility() || x.getBoundingClientRect().height <= 24.5 && (!i || !list[i - 1].checkVisibility() || x.getBoundingClientRect().left >= list[i - 1].getBoundingClientRect().right)),
      read: !b.closest('[aria-hidden="true"]'), focused: b === document.activeElement }
  })()`
  /** The colours a person sees on a line of code: at the bar, beside the numbers (twice, as Unified has two columns) and at the line's end. \`text\`: a part of it. */
  const line = async (path, text, side) => {
    const at = await ev(`(() => {
      const file = [...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}')
      const seen = [...file.querySelectorAll('.view-line')].filter((x) => x.checkVisibility() && x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}) && !!x.closest('.line-delete, .editor.original') === ${side === 'old'})
      const row = seen.find((x) => x.closest('.line-delete')) ?? seen[0]
      if (!row) return
      const pane = document.querySelector('.side-by-side') && !file.matches('.one-sided') ? row.closest('.editor') : file.querySelector('.host')
      const [box, all, code] = [row, pane, row.closest('.view-lines, .view-zones')].map((x) => x.getBoundingClientRect())
      return { y: box.top + 2, xs: [all.left + 2, all.left + 7, code.left - 12, all.right - 16] }
    })()`)
    if (!at) return
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    return ev(`(async () => {
      const image = new Image()
      image.src = 'data:image/png;base64,${data}'
      await image.decode()
      const to = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')
      to.drawImage(image, 0, 0)
      return ${JSON.stringify(at.xs)}.map((x) => {
        const [r, g, b] = to.getImageData(Math.round(x), Math.round(${at.y}), 1, 1).data
        return b - r > 8 && b >= g ? 'blue' : r - g > 5 && r - b > 5 ? 'red' : g - r > 5 && g - b > 5 ? 'green' : 'plain'
      })
    })()`)
  }
  const blue = ['blue', 'blue', 'blue', 'blue'], changed = (color) => ['blue', 'plain', 'plain', color], other = (color) => ['plain', 'plain', 'plain', color]
  const total = 'src/checkout/total.ts:10', rates = 'src/shipping/rates.ts:12'

  await wait(`(() => { const tab = document.querySelector('[data-anchor="tab.files"]'); tab?.click(); return tab })()`) // every file open
  await sleep(700)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await wait(title('old', total))
  await sleep(500)
  const [wide, split] = [await ev('innerWidth > 600'), name.includes('split')]
  // What gives way in half a window is the text of the button, and in a narrow one the words, for an arrow. Never the name or the count.
  const words = (what, name, place, count, go, short = '0/8 changed', half = split) => [name, wide ? what : null, place, wide ? count : short, wide && !half ? go : null]
  const out = await ev(title('old', total))
  assert.deepEqual([out.text, out.name, out.inside, out.read], [words('Moved to another file', 'shippingCost', 'src/shipping/rates.ts:12', '1 of 9 lines changed', 'View new place', '1/9 changed'), 'Moved to src/shipping/rates.ts:12', true, true])
  await capture('from')
  const lines = (kept, side, path, changedLine, color) => async () => {
    for (const text of kept) assert.deepEqual(await line(path, text, side), blue, `a moved line is blue from end to end: ${text}`)
    if (changedLine) assert.deepEqual(await line(path, changedLine, side), changed(color), 'a line changed on the way keeps its colour, beside the bar')
  }
  const body = ['What a parcel costs', 'function shippingCost', 'const weight = lines', 'const rate = REGION', 'if (weight === 0)', 'const cost = rate', 'return roundTo']
  await lines(body, 'old', 'src/checkout/total.ts', 'Math.ceil(weight / 500)', 'red')()
  assert.deepEqual(await line('src/checkout/total.ts', 'const FREE_FROM = 50', 'old'), other('red'), 'another removed line has no bar')
  // The row is as high as a line of the code and stands right above the block, so both sides stay level.
  const rowOf = (path, text, side) => ev(`(() => { const x = [...[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}').querySelectorAll('.view-line')].find((x) => x.checkVisibility() && x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}) && !!x.closest('.line-delete, .editor.original') === ${side === 'old'}); return Math.round(x?.getBoundingClientRect().top) })()`)
  assert.equal(await rowOf('src/checkout/total.ts', 'What a parcel costs', 'old') - Math.round(out.top), Math.round(out.height), 'right above its block')
  if (split) assert.equal(await rowOf('src/checkout/total.ts', 'function total', 'old'), await rowOf('src/checkout/total.ts', 'function total', 'new'), 'both sides are level below it')

  // There and back, by pointer and by key. The row itself is no button.
  const top = await ev(`document.querySelector('main.diff').scrollTop`)
  const focused = (side, place) => wait(`(() => { const x = ${title(side, place)}; return x?.focused && x })()`)
  await click(out.x, out.y)
  const there = await focused('new', rates)
  assert.deepEqual([there.text, there.inside], [words('Moved from another file', 'shippingCost', 'src/checkout/total.ts:10', '1 of 9 lines changed', 'View old place', '1/9 changed'), true])
  await sleep(500)
  await capture('to')
  await lines(body, 'new', 'src/shipping/rates.ts', 'Math.ceil(weight / 1000)', 'green')()
  // A selection that takes the title in is one of the lines around it, for a comment, a question and the clipboard.
  const from = await ev(`(() => { const x = [...[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === 'src/shipping/rates.ts').querySelectorAll('.editor.modified .view-line')].find((x) => x.checkVisibility() && x.textContent.trim() === '}').getBoundingClientRect(); return { x: x.left + 40, y: x.top + 10 } })()`)
  await click(from.x, from.y)
  for (let i = 0; i < 4; i++) for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40, modifiers: 8 })
  await wait(`document.querySelector('.gh-sel')?.checkVisibility() && !document.querySelector('.gh-sel-why')`)
  await capture('selected')
  await ev(`addEventListener('copy', (e) => { window.__copied = e.clipboardData.getData('text/plain') }, { once: true }); document.execCommand('copy')`)
  assert.equal(await ev('__copied'), '\n\n/** What a parcel costs, by its weight and where it goes. */\ne', 'the title is no code')
  const back = () => (process.platform === 'darwin' ? key('-', 'Minus', 2) : key('ArrowLeft', 'ArrowLeft', 1))
  await back()
  await focused('old', total)
  assert.equal(await ev(`document.querySelector('main.diff').scrollTop`), top, 'back at the same place')
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  await focused('new', rates)
  await back()
  const again = await focused('old', total)
  await click(again.go.x, again.go.y)
  await focused('new', rates)

  // In one file, and from a deleted file into a new one, with another indentation.
  const go = async (side, place, text) => {
    await ev(`[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${place.split(':')[0]}').scrollIntoView(); true`)
    const at = await wait(title(side, place))
    assert.deepEqual([at.text, at.inside], [text, true])
    await sleep(300)
    const now = await wait(title(side, place))
    await click(now.x, now.y)
  }
  await go('old', 'src/checkout/cart.ts:4', words('Moved to another place in this file', 'mergeLines', 'L32', 'No lines changed', 'View new place'))
  assert.deepEqual((await focused('new', 'src/checkout/cart.ts:32')).text, words('Moved from another place in this file', 'mergeLines', 'L4', 'No lines changed', 'View old place'))
  await capture('one-file')
  // Read further down, the code stays where it is when code above it stops being a move and when it is one again.
  const text = await ev('window.__text')
  const other2 = JSON.parse(text)
  const hunk = other2.files.find((f) => f.path === 'src/shipping/rates.ts').hunks[1]
  hunk.lines = hunk.lines.map((l) => (l.type === 'add' ? { ...l, text: l.text && `// ${l.text}` } : l))
  // A title takes a line of its file. Far from the screen that is all there is of it.
  const height = `document.querySelector('.file[aria-label="src/checkout/total.ts"]').offsetHeight`
  const tall = await ev(height)
  await sleep(900) // the jump has come to rest
  for (const [file, code] of [['src/checkout/cart.ts', 'const byId = new Map'], ['src/checkout/total.ts', 'const goods = subtotal']]) {
    const reading = () => rowOf(file, code, 'new')
    // In the file with the title, just below its block, which is over the top of the screen.
    if (file.includes('total')) {
      await ev(`document.querySelector('.file[aria-label="${file}"]').scrollIntoView()`)
      await sleep(400)
      await ev(`(() => { const d = document.querySelector('.diff'); d.scrollTop += ${await reading()} - d.getBoundingClientRect().top - 70 })()`)
      await sleep(400)
    }
    const was = await reading()
    for (const [next, titles] of [[JSON.stringify(other2), 0], [text, 1]]) {
      await ev(`window.__replace(${JSON.stringify(next)})`)
      await wait(titles ? `${height} === ${tall}` : `${height} < ${tall}`)
      await sleep(900)
      assert.equal(await reading(), was, `the code being read in ${file} stands still, moves above: ${titles}`)
    }
  }
  await go('old', 'src/legacy/money.ts:4', words('Moved to another file', null, 'src/format/money.ts:7', 'No lines changed', 'View new place', '0/5 changed', false))
  await focused('new', 'src/format/money.ts:7')
  await sleep(500)
  await capture('new-file')
  // A finding on moved lines keeps its tint: it is painted last there.
  assert.deepEqual(await ev(`(() => {
    const file = [...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === 'src/format/money.ts')
    const row = [...file.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes('const sign = SIGNS') && !x.closest('.line-delete')).getBoundingClientRect(), y = row.top + row.height / 2
    const over = [...file.querySelectorAll('.editor.modified .view-overlays > div > div')].filter((x) => { const b = x.getBoundingClientRect(); return b.top < y && b.bottom > y && b.width && !/, 0\\)$| 0\\)$/.test(getComputedStyle(x).backgroundColor) })
    return over.map((x) => ['moved-line', 'hot-line'].find((c) => x.classList.contains(c)) ?? x.className)
  })()`), ['moved-line', 'hot-line'])
  if (wide) assert.deepEqual(await line('src/format/money.ts', 'const grouped', 'new'), blue)
  if (wide) assert.deepEqual(await line('src/format/money.ts', 'class Money', 'new'), other('green'))
  assert.deepEqual(await ev(`[...document.querySelectorAll('.file-head')].map((x) => x.querySelector('.plus').textContent + x.querySelector('.minus').textContent)`),
    ['+3−12', '+13−0', '+9−9', '+0−8', '+12−0'], 'the counts stay')
  assert.deepEqual(logs.filter((x) => x.startsWith('EXC')), [])
  console.log(`PASS moved ${name}`)
  process.exit(0)
}
