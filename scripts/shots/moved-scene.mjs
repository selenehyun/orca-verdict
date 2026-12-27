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
  /** The label of one end: on screen, in its box, inside the code, not hidden from a screen reader, and what a press there meets. */
  const label = (side, place) => `(() => {
    const b = document.querySelector('[data-anchor="moved.${side}.${place}"]')
    if (!b?.checkVisibility({ visibilityProperty: true })) return
    const at = b.getBoundingClientRect(), host = b.closest('.host').getBoundingClientRect(), x = at.left + 12, y = at.top + at.height / 2
    if (!b.contains(document.elementFromPoint(x, y))) return
    return { text: b.textContent, name: b.ariaLabel, x, y, inside: at.right <= host.right + 1 && at.width >= 24, read: !b.closest('[aria-hidden="true"]'), focused: b === document.activeElement }
  })()`
  /** The background behind a line of code, and whether its margin has the dashed line. \`text\`: a part of it. */
  const line = (path, text, side) => ev(`(() => {
    const file = [...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}')
    const seen = [...file.querySelectorAll('.view-line')].filter((x) => x.checkVisibility() && x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}) && !!x.closest('.line-delete, .editor.original') === ${side === 'old'})
    const row = seen.find((x) => x.closest('.line-delete')) ?? seen[0]
    if (!row) return
    const box = row.getBoundingClientRect(), y = box.top + box.height / 2
    const under = [...row.closest('.editor').querySelectorAll('.view-overlays > div > div, .line-delete, .line-delete > .view-line')].filter((x) => { const b = x.getBoundingClientRect(); return b.top < y && b.bottom > y })
    const colors = under.map((x) => getComputedStyle(x).backgroundColor).filter((x) => !/, 0\\)$| 0\\)$/.test(x))
    const edge = [...file.querySelectorAll('.moved-edge')].some((x) => { const b = x.getBoundingClientRect(); return b.top < y && b.bottom > y && b.width })
    return { colors: [...new Set(colors)].length, moved: under.some((x) => x.classList.contains('moved-line')), edge }
  })()`)
  const total = 'src/checkout/total.ts:10', rates = 'src/shipping/rates.ts:12'

  await wait(`(() => { const tab = document.querySelector('[data-anchor="tab.files"]'); tab?.click(); return tab })()`) // every file open
  await sleep(700)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await wait(label('old', total))
  await sleep(500)
  const out = await ev(label('old', total))
  assert.deepEqual([out.text, out.name, out.inside, out.read], ['Moved to src/shipping/rates.ts:12', 'Moved to src/shipping/rates.ts:12', true, true])
  await capture('from')
  assert.deepEqual(await line('src/checkout/total.ts', 'const weight = lines', 'old'), { colors: 1, moved: true, edge: true }, 'a moved line is grey alone')
  assert.deepEqual(await line('src/checkout/total.ts', 'Math.ceil(weight / 500)', 'old').then((x) => [x.moved, x.edge]), [false, true], 'a line changed on the way keeps its colour')
  assert.deepEqual(await line('src/checkout/total.ts', 'const FREE_FROM = 50', 'old').then((x) => [x.moved, x.edge]), [false, false], 'another removed line too')

  // There and back, by pointer and by key.
  const top = await ev(`document.querySelector('main.diff').scrollTop`)
  await click(out.x, out.y)
  const there = await wait(`(() => { const x = ${label('new', rates)}; return x?.focused && x })()`)
  assert.equal(there.text, 'Moved from src/checkout/total.ts:10')
  await sleep(500)
  await capture('to')
  assert.deepEqual(await line('src/shipping/rates.ts', 'const weight = lines', 'new'), { colors: 1, moved: true, edge: true })
  assert.deepEqual(await line('src/shipping/rates.ts', 'Math.ceil(weight / 1000)', 'new').then((x) => [x.moved, x.edge]), [false, true])
  const back = () => (process.platform === 'darwin' ? key('-', 'Minus', 2) : key('ArrowLeft', 'ArrowLeft', 1))
  await back()
  await wait(`(${label('old', total)})?.focused`)
  assert.equal(await ev(`document.querySelector('main.diff').scrollTop`), top, 'back at the same place')
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  await wait(`(${label('new', rates)})?.focused`)

  // In one file, and from a deleted file into a new one, with another indentation.
  const go = async (side, place, text) => {
    await ev(`[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${place.split(':')[0]}').scrollIntoView(); true`)
    const at = await wait(label(side, place))
    assert.equal(at.text, text)
    await sleep(300)
    const now = await wait(label(side, place))
    await click(now.x, now.y)
  }
  await go('old', 'src/checkout/cart.ts:4', 'Moved to L32')
  assert.equal((await wait(`(() => { const x = ${label('new', 'src/checkout/cart.ts:32')}; return x?.focused && x })()`)).text, 'Moved from L4')
  await capture('one-file')
  await go('old', 'src/legacy/money.ts:4', 'Moved to src/format/money.ts:7')
  await wait(`(${label('new', 'src/format/money.ts:7')})?.focused`)
  await sleep(500)
  await capture('new-file')
  // A finding on moved lines keeps its tint: it is painted last there. (In a narrow window the jump went past its card, to the label.)
  const wide = await ev('innerWidth > 600')
  if (wide) assert.deepEqual(await ev(`(() => {
    const file = [...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === 'src/format/money.ts')
    const row = [...file.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes('const sign = SIGNS') && !x.closest('.line-delete')).getBoundingClientRect(), y = row.top + row.height / 2
    const over = [...file.querySelectorAll('.editor.modified .view-overlays > div > div')].filter((x) => { const b = x.getBoundingClientRect(); return b.top < y && b.bottom > y && b.width && !/, 0\\)$| 0\\)$/.test(getComputedStyle(x).backgroundColor) })
    return over.map((x) => ['moved-line', 'hot-line'].find((c) => x.classList.contains(c)) ?? x.className)
  })()`), ['moved-line', 'hot-line'])
  assert.deepEqual(await line('src/format/money.ts', 'const grouped', 'new'), { colors: 1, moved: true, edge: true })
  if (wide) assert.deepEqual(await line('src/format/money.ts', 'class Money', 'new').then((x) => [x.moved, x.edge]), [false, false])
  assert.deepEqual(await ev(`[...document.querySelectorAll('.file-head')].map((x) => x.querySelector('.plus').textContent + x.querySelector('.minus').textContent)`),
    ['+3−12', '+13−0', '+9−9', '+0−8', '+12−0'], 'the counts stay')
  assert.deepEqual(logs.filter((x) => x.startsWith('EXC')), [])
  console.log(`PASS moved ${name}`)
  process.exit(0)
}
