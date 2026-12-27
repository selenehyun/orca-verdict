// A commit of the line history as a diff of the whole file, on the real screen. The page asks; what a clone would say is here.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const path = 'src/checkout.ts'
const was = 'src/cart/checkout.ts'
const sha = (n) => String(n).repeat(2).padEnd(40, 'c1d7')
const rest = Array.from({ length: 30 }, (_, i) => ['', `export function step${i}(cart: Cart) {`, `  return cart.items.length > ${i} ? cart.total - ${i} : cart.total`, '}']).flat()
/** The file with that line of tax, and what stands above it. */
const file = (tax, top = [], small = 1000) => [
  "import type { Cart } from './cart'", ...top, '', '// Totals are in cents.', 'export function subtotal(cart: Cart) {', '  return cart.items.reduce((n, i) => n + i.price * i.count, 0)', '}', ...rest.slice(0, 40), '',
  'export function checkout(cart: Cart) {', tax, '  return cart.total + tax', '}', '',
  'export function isSmall(cart: Cart) {', `  return cart.total < ${small}`, '}', ...rest.slice(40), ''
].join('\n')
const texts = [
  file('  const tax = flatTax(cart.total)', ["import { log } from './log'", "import { flatTax } from './billing/flat'"], 2000),
  file('  const tax = cart.total * 0.1', ["import { log } from './log'"], 2000),
  file('  const tax = Math.round(cart.total * 0.1)')
]
const at = texts.map((text) => text.split('\n').findIndex((l) => l.startsWith('  const tax')) + 1)
const hunk = (old, now, ...lines) => [{ header: `@@ -${old} +${now} @@`, lines: [
  // As git does, with all three lines that were asked about.
  { type: old ? 'ctx' : 'add', text: 'export function checkout(cart: Cart) {', ...(old ? { oldNo: old - 1 } : {}), newNo: now - 1 },
  ...lines.map((l) => ({ type: l[0] === '+' ? 'add' : 'del', text: l.slice(1), ...(l[0] === '+' ? { newNo: now } : { oldNo: old }) })),
  { type: old ? 'ctx' : 'add', text: '  return cart.total + tax', ...(old ? { oldNo: old + 1 } : {}), newNo: now + 1 }
] }]
/** Those three, by the middle one. */
const three = (n) => [n - 1, n, n + 1]
const pull = (number, title) => ({ number, title, url: `https://github.com/acme/shop/pull/${number}` })
const line = (n) => texts[n].split('\n')[at[n] - 1]
const rows = [
  { sha: sha(1), author: 'Mina Park', date: '2026-11-18T09:12:00Z', subject: 'Move the flat rate into billing (#214)', path, hunks: hunk(at[1], at[0], `-${line(1)}`, `+${line(0)}`), pull: pull(214, 'Move the flat rate into billing') },
  { sha: sha(2), author: 'Jonas Weber', date: '2026-08-02T15:40:00Z', subject: 'Round tax down for small carts', path, hunks: hunk(at[2], at[1], `-${line(2)}`, `+${line(1)}`), pull: pull(187, 'Fix totals that are off by one cent') },
  { sha: sha(3), author: 'Mina Park', date: '2025-12-11T11:05:00Z', subject: 'Add checkout', path: was, hunks: hunk(0, at[2], `+${line(2)}`) }
]
/** A commit of the file, between the first two, that did not touch the line. */
const other = { sha: sha(5), author: 'Priya Nair', date: '2026-09-20T08:00:00Z', subject: 'Say what the totals are in', path }
const listed = [rows[0], other, rows[1], rows[2]].map(({ hunks, pull, ...row }) => row)
const files = {
  [sha(5)]: { before: { shas: [sha(2)], path, text: texts[1].replace('// Totals are in cents.', '// Totals.') }, after: { shas: [sha(5)], path, text: texts[1] }, lines: { old: three(at[1]), new: three(at[1]) }, pull: pull(199, 'Say what the totals are in') },
  [sha(1)]: { before: { shas: [sha(2)], path, text: texts[1] }, after: { shas: [sha(1)], path, text: texts[0] } },
  [sha(2)]: { before: { shas: [sha(9)], path: was, text: texts[2] }, after: { shas: [sha(2)], path, text: texts[1] } },
  [sha(3)]: { before: { shas: [sha(8)], path: was, why: 'none' }, after: { shas: [sha(3)], path: was, text: texts[2] } }
}

export async function scene({ ev, cdp, click, key, sleep, OUT, logs, mode, name, narrow }) {
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(50)
    }
    writeFileSync(join(OUT, `history-window-${name}-failed.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => writeFileSync(join(OUT, `history-window-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const real = async (key, code, windowsVirtualKeyCode, text) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, ...(text && type === 'keyDown' ? { text } : {}) }) }
  const esc = () => real('Escape', 'Escape', 27)
  const enter = () => real('Enter', 'Enter', 13, '\r')
  const older = () => real(',', 'Comma', 188, ',')
  const newer = () => real('.', 'Period', 190, '.')
  const middle = (el) => ev(`(() => { const b = ${el}.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
  const twice = async (x, y) => { for (const clickCount of [1, 2]) for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount }) }
  const box = '.line-history'
  const win = `document.querySelector('.commit-win')`
  const chosen = `document.activeElement?.closest('${box} .lh-commit')?.dataset.sha`
  const commit = (n) => `document.querySelectorAll('${box} .lh-commit')[${n}]`
  const subject = `${win}?.querySelector('.lh-what b').textContent`
  const subjects = rows.map((r) => r.subject.replace(' (#214)', ''))
  /** It shows that commit, with its code and its line in view. */
  const shows = async (n) => {
    await wait(`${subject} === ${JSON.stringify(subjects[n])} && !!${win}.querySelector('.hw-sides').textContent`)
    const code = JSON.stringify(line(n).trim())
    await wait(`[...${win}.querySelectorAll('.modified .view-line')].some((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(${code}))`)
  }
  const place = `${win}.querySelector('.hw-at').textContent`
  const closed = () => wait(`!${win}`)
  const split = mode === 'split' && !narrow

  await wait('!!window.__handlers')
  await ev(`(() => {
    const rows = ${JSON.stringify(rows)}, files = ${JSON.stringify(files)}
    window.__list = async () => ({ rows: ${JSON.stringify(listed)} })
    window.__handlers['history.commits'] = (input) => (window.__asked = input, __list(input))
    window.__from = {}
    window.__files = []
    window.__stopped = []
    window.__held = undefined
    window.__answer = {}
    const { request } = orca.plugin
    orca.plugin.request = (name, input, options) => {
      if (name === 'history.file') options.signal.addEventListener('abort', () => __stopped.push(input.sha))
      return request(name, input, options)
    }
    window.__handlers['history.find'] = async (input) => {
      if (!input.skip) return { rows: rows.slice(0, 2), next: 2 }
      if (window.__older) await new Promise((go) => { window.__goOlder = go })
      return { rows: rows.slice(2) }
    }
    window.__handlers['history.threads'] = async () => ({ threads: [] })
    window.__handlers['history.line'] = async () => ({})
    window.__handlers['history.file'] = async ({ sha, path, from }) => {
      __from[sha] = from
      __files.push([sha, path])
      if (window.__held) await new Promise((go) => { __held[sha] = go })
      const other = __answer[sha]
      if (other === 'fails') throw new Error('offline')
      return other ?? files[sha]
    }
  })()`)
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (narrow) await wait(`(() => { const list = document.querySelector('header .icon-btn[aria-expanded]'); if (list?.ariaExpanded === 'true') list.click(); return list?.ariaExpanded === 'false' })()`)
  const code = () => wait(`(() => {
    for (const row of document.querySelectorAll('.view-line')) {
      if (!row.checkVisibility() || !row.textContent.replaceAll('\\u00a0', ' ').includes('taxFor(cart.region)')) continue
      const b = row.querySelector('span').getBoundingClientRect(), y = b.y + b.height / 2
      if (b.width && row.contains(document.elementFromPoint(b.x + 30, y))) return [b.x + 30, y]
    }
  })()`)
  // The page may still be taking its places: a press that lands before that puts the caret nowhere.
  for (let i = 0; i < 20 && !(await ev(`!!document.activeElement?.closest('.monaco-editor')`)); i++) {
    const [was, now] = [await code(), (await sleep(150), await code())]
    if (`${was}` === `${now}`) await click(...now), await sleep(100)
  }
  await key('t', 'KeyT')
  await wait(`document.querySelectorAll('${box} .lh-diff .row').length === 8 && ${chosen} === '${sha(1)}'`)
  await sleep(400)
  assert.deepEqual(await ev('__files'), [], 'nothing of a whole file is read before it is asked for')
  await capture('box')

  // Two presses on code take a word, on a control they are its own.
  await twice(...await ev(`(() => { const b = [...${commit(0)}.querySelectorAll('.code')].at(-1).getBoundingClientRect(); return [b.x + 36, b.y + b.height / 2] })()`))
  assert.ok(await ev('getSelection().toString().trim()'), 'a word is selected')
  await twice(...await middle(`${commit(0)}.querySelector('.lh-hash')`))
  await sleep(100)
  assert.equal(await ev(`!!${win}`), false)

  // Two presses on the commit. Its line is marked at its own number on each side, in view, and the words that changed are.
  await twice(...await middle(`${commit(0)}.querySelector('b')`))
  await shows(0)
  assert.equal(await ev(`!!${win}.querySelector('.monaco-diff-editor.side-by-side')`), split)
  assert.equal(await ev(place), '1 / 2+')
  assert.match(await ev(`${win}.querySelector('.hw-sides').innerText.replaceAll('\\n', ' ')`), new RegExp(`${sha(2).slice(0, 7)} .+${sha(1).slice(0, 7)}`))
  const marked = (side) => ev(`(() => {
    const ed = ${win}.querySelector('.editor.${side}'), box = ed.getBoundingClientRect()
    return [...ed.querySelectorAll('.margin-view-overlays > div')].filter((x) => x.querySelector('.hw-line') || [...ed.querySelectorAll('.margin-view-overlays .hw-line, .hw-line')].some((m) => Math.abs(m.getBoundingClientRect().top - x.getBoundingClientRect().top) < 1))
      .filter((x) => x.getBoundingClientRect().top >= box.top && x.getBoundingClientRect().bottom <= box.bottom).map((x) => x.querySelector('.line-numbers')?.textContent.trim())
  })()`)
  assert.deepEqual(await marked('modified'), three(at[0]).map(String))
  if (split) assert.deepEqual(await marked('original'), three(at[1]).map(String))
  await wait(`!!${win}.querySelector('.modified .char-insert')`)
  await wait(`document.activeElement.closest('.hw-code .modified')`)
  const still = () => wait('!document.getAnimations().some((x) => x.effect.target?.matches(".overlay, .commit-win"))') // it comes in smaller
  await still()
  assert.ok(await ev(`(() => { const b = ${win}.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && ${win}.scrollWidth <= ${win}.clientWidth })()`), 'inside the screen')
  assert.deepEqual(await ev(`[...${win}.querySelectorAll('button')].filter((x) => { const b = x.getBoundingClientRect(), w = ${win}.getBoundingClientRect(); return b.right > w.right || b.left < w.left || b.height < 24 }).map((x) => x.ariaLabel)`), [])
  await capture('window')

  // Unchanged code is there from the first line to the last, and the keyboard reads it. No key is the review's.
  const top = `[...${win}.querySelectorAll('.modified .line-numbers')].map((x) => Number(x.textContent)).filter(Boolean)`
  await real('PageDown', 'PageDown', 34)
  for (let i = 0; i < 10; i++) await real('PageDown', 'PageDown', 34)
  await wait(`${top}.includes(${texts[0].split('\n').length})`)
  for (let i = 0; i < 14; i++) await real('PageUp', 'PageUp', 33)
  await wait(`${top}.includes(1)`)
  await key('b', 'KeyB')
  assert.equal(await ev(`document.body.classList.contains('list-collapsed')`), narrow)

  // On to the older one, which was read ahead. The code on screen is never away, and the first picture of the next one is at its place.
  await wait(`__files.some(([x]) => x === '${sha(2)}')`)
  const watched = `(() => {
    window.__seen = []
    window.__watch = true
    const look = () => {
      if (!window.__watch) return
      const lines = [...${win}.querySelectorAll('.modified .view-line')].map((x) => x.textContent.replaceAll('\\u00a0', ' '))
      __seen.push([${subject}, lines.length, lines.filter((x) => x.includes('const tax =')).at(-1)?.trim() ?? '', !!${win}.querySelector('.modified .view-line [class*=mtk]:not(.mtk1)')])
      requestAnimationFrame(look)
    }
    look()
  })()`
  await newer() // at its end: nothing
  assert.equal(await ev(`${win}.querySelector('[data-key="commit.newer"]').ariaDisabled`), 'true')
  await ev(watched)
  await older()
  await shows(1)
  await sleep(200)
  const seen = await ev('(window.__watch = false, __seen)')
  assert.ok(seen.every(([, n, , coloured]) => n > 3 && coloured), `no empty or uncoloured picture: ${JSON.stringify(seen)}`)
  assert.ok(seen.filter(([x]) => x === subjects[1]).every(([, , tax]) => tax === line(1).trim()), `its line is there from its first picture: ${JSON.stringify(seen)}`)
  assert.deepEqual(await marked('modified'), three(at[1]).map(String))
  if (split) assert.deepEqual(await marked('original'), three(at[2]).map(String))
  // The names it had, and its place: the next page was read ahead, and is the last.
  assert.ok((await ev(`${win}.querySelector('.hw-sides').textContent`)).includes(was))
  await wait(`${place} === '2 / 3'`)
  await capture('renamed')

  // The commit that made the file has nothing before it.
  await ev(`${win}.querySelector('[data-key="commit.older"]').click()`)
  await shows(2)
  assert.deepEqual([await ev(place), await ev(`${win}.querySelector('h2').textContent`), await ev(`${win}.querySelector('[data-key="commit.older"]').ariaDisabled`)], ['3 / 3', was, 'true'])
  assert.match(await ev(`${win}.querySelector('.hw-sides').textContent`), /No file|파일 없음/)
  assert.equal(await ev(`${win}.querySelectorAll('.modified .line-insert').length > 3`), true)
  await capture('first')
  assert.deepEqual(await ev(`(() => { const all = __files.map(([x]) => x); return all.length - new Set(all).size })()`), 0, 'each is read once')
  // Esc: the keyboard is on the commit shown last.
  await esc()
  await closed()
  assert.equal(await ev(chosen), sha(3))

  // Enter on a commit, its answers held: the next ones asked for come in the wrong order.
  await ev('(window.__held = {}, __files.length = 0, __stopped.length = 0)')
  await real('Home', 'Home', 36)
  await enter()
  await wait(`!!__held['${sha(1)}']`)
  assert.ok(await ev(`!!${win}.querySelector('.hw-none [role=status]').textContent`), 'says that it reads')
  await ev(`__held['${sha(1)}']()`)
  await shows(0)
  await wait(`!!__held['${sha(2)}']`)
  await older()
  await older()
  await wait(`!!__held['${sha(3)}'] && ${place} === '3 / 3'`)
  assert.equal(await ev(subject), subjects[0], 'the old one stays until the next is there')
  await ev(`__held['${sha(3)}']()`)
  await shows(2)
  await ev(`__held['${sha(2)}']()`)
  await sleep(300)
  assert.equal(await ev(subject), subjects[2], 'a late answer replaces nothing')
  await newer()
  await shows(1)
  // A press beside it closes it, one inside does not.
  await click(...await middle(`${win}.querySelector('.hw-commit')`))
  assert.equal(await ev(`!!${win}`), true)
  await click(3, 3)
  await closed()
  assert.equal(await ev(chosen), sha(2))

  // The button. Closed while it reads: that ends, and the keyboard is where it was.
  await ev('(window.__held = {}, __stopped.length = 0)')
  await ev(`${commit(1)}.querySelector('.lh-file').click()`)
  await wait(`!!__held['${sha(2)}']`)
  await ev(`${win}.querySelector('[data-key="commit.close"]').click()`)
  await closed()
  assert.deepEqual([await ev(chosen), await ev('__stopped')], [sha(2), [sha(2)]])
  await ev('window.__held = undefined')

  // What cannot be shown says why, and a failure is asked again.
  await ev(`(__answer['${sha(1)}'] = { before: { shas: ['${sha(2)}'], path: '${was}', why: 'binary' }, after: { shas: ['${sha(1)}'], path: '${path}', why: 'binary' } }, __answer['${sha(2)}'] = 'fails')`)
  await enter()
  await wait(`/offline/.test(${win}?.querySelector('.hw-none')?.textContent)`)
  await capture('failed')
  await ev(`delete __answer['${sha(2)}']`)
  assert.equal(await ev(`${win}.querySelector('.hw-code').inert`), true, 'what is behind the message is out of reach')
  await ev(`${win}.querySelector('.hw-none button').focus()`)
  await enter()
  await shows(1)
  const inCode = `!!document.activeElement.closest('.hw-code .modified')`
  await wait(inCode) // the button is gone, the keyboard is in the code
  // On a French keyboard a full stop has Shift.
  for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: '.', code: 'Comma', windowsVirtualKeyCode: 188, modifiers: 8 })
  await wait(`/binary|바이너리/.test(${win}.querySelector('.hw-none')?.textContent)`)
  assert.equal(await ev(`(() => { const [a, b] = ['.hw-sides', '.hw-none'].map((x) => ${win}.querySelector(x).getBoundingClientRect()); return b.top >= a.bottom - 1 })()`), true, 'the names stay in view')
  await older()
  await shows(1)
  assert.equal(await ev(`!!${win}.querySelector('.hw-none')`), false)
  await wait(inCode)
  // The platform's key with an arrow: a word, on a Mac the whole line.
  const caret = `${win}.querySelector('.modified .cursor').getBoundingClientRect().left`
  await wait('!document.getAnimations().some((x) => x.effect.target?.matches(".overlay, .commit-win"))') // it comes in smaller
  const from = await ev(caret)
  const mac = await ev(`/Mac/.test(navigator.platform)`)
  for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, modifiers: mac ? 4 : 2 })
  await wait(`${caret} > ${from}`)
  const moved = (await ev(caret) - from) / await ev(`(() => { const x = [...${win}.querySelectorAll('.modified .view-line span span')].find((x) => x.textContent.length > 3), b = x.getBoundingClientRect(); return b.width / x.textContent.length })()`)
  if (!narrow) assert.equal(Math.round(moved), mac ? 'export function checkout(cart: Cart) {'.length : 'export'.length)
  await esc()
  await closed()

  // All commits of the file. The one on screen stays when the order changes, and is not read again.
  const part = (n) => `${win}.querySelectorAll('.hw-order [role=radio]')[${n}]`
  const said = `${win}.querySelector('.hw-order .gh-hint').textContent`
  const at5 = async () => {
    await wait(`${subject} === ${JSON.stringify(other.subject)}`)
    await wait(`[...${win}.querySelectorAll('.modified .view-line')].some((x) => x.textContent.replaceAll('\\u00a0', ' ').includes('// Totals are in cents.'))`)
  }
  await ev(`(delete __answer['${sha(1)}'])`)
  await real('Home', 'Home', 36)
  await enter()
  await shows(0)
  await wait(`${place} === '1 / 3'`)
  await ev('__files.length = 0')
  await ev(`${part(1)}.click()`)
  await wait(`${place} === '1 / 4' && ${part(1)}.ariaChecked === 'true'`)
  assert.equal(await ev(subject), subjects[0])
  assert.equal(await ev('__asked.path'), path)
  await wait(`__files.length === 1`)
  assert.deepEqual(await ev('[__files, __from[__files[0][0]]]'), [[[sha(5), path]], { sha: sha(2), path, lines: three(at[1]) }], 'only the next one is read, with the lines as the commit before it left them')
  await ev(watched)
  await older()
  await at5()
  await sleep(200)
  const on = await ev('(window.__watch = false, __seen)')
  assert.ok(on.every(([, n, , coloured]) => n > 3 && coloured), `no empty picture: ${JSON.stringify(on)}`)
  assert.match(await ev(said), /did not change|바뀌지 않았어요/)
  assert.deepEqual(await ev(`[[...document.querySelectorAll('[data-kind="message"]')].at(-1)?.textContent.endsWith(${said}), ${win}.querySelector('.hw-order [role=status]').textContent]`), [true, ''], 'spoken with the commit, so for the next such one too')
  assert.deepEqual([await ev(place), await ev(`${win}.querySelector('.gh-badge').textContent.trim()`)], ['2 / 4', '#199'])
  assert.ok(await ev(`(() => { const w = ${win}.getBoundingClientRect(); return [...${win}.querySelectorAll('.hw-order *')].every((x) => x.getBoundingClientRect().right <= w.right) })()`))
  await sleep(300)
  assert.deepEqual(await ev(`[...${win}.querySelectorAll('.wordHighlightText')].map((x) => getComputedStyle(x).backgroundColor).filter((x) => x !== 'rgba(0, 0, 0, 0)')`), [], 'no word is marked that nobody asked for')
  await capture('file-order')
  await older()
  await shows(1)
  assert.deepEqual([await ev(place), await ev(said), await ev(`${win}.querySelector('.gh-badge')?.textContent.trim()`)], ['3 / 4', '', '#187'])
  await newer()
  await at5()
  // The other way with the keyboard: it stays though it is none of the line's, and older and newer are those around it.
  await ev(`${part(1)}.focus()`)
  await real('ArrowLeft', 'ArrowLeft', 37)
  await wait(`document.activeElement === ${part(0)} && ${part(0)}.ariaChecked === 'true'`)
  assert.deepEqual([await ev(subject), await ev(place)], [other.subject, ''])
  await older()
  await shows(1)
  assert.equal(await ev(place), '2 / 3')
  await real('ArrowRight', 'ArrowRight', 39)
  await wait(`${place} === '3 / 4'`)
  await newer()
  await at5()
  // It is not in the box: the keyboard is on the commit it was opened from.
  await esc()
  await closed()
  assert.equal(await ev(chosen), sha(1))
  // Remembered, and still being read: older goes on once it is there.
  await ev('(window.__good = __list, __list = async (x) => { await new Promise((go) => { window.__goList = go }); return __good(x) })')
  await enter()
  await shows(0)
  await wait(`!!window.__goList && ${part(1)}.ariaChecked === 'true'`)
  await older()
  assert.equal(await ev(subject), subjects[0])
  await ev('__goList()')
  await at5()
  await esc()
  await closed()
  // It cannot be had: that half is off and says why.
  await ev(`(__list = async () => { throw new Error('rate limit') })`)
  await enter()
  await wait(`${win} && ${part(0)}.ariaChecked === 'true' && ${said}.includes('rate limit')`)
  await shows(0)
  assert.equal(await ev(place), '1 / 3')
  assert.ok(await ev(`${win}.querySelector('.hw-order [role=status]').textContent.includes(${part(1)}.textContent)`), 'names what to press')
  await still()
  await capture('no-file-order')
  // A press tries again: it fails once more, then it is there.
  await ev(`(__list = async () => { throw new Error('still offline') })`)
  await ev(`${part(1)}.click()`)
  await wait(`${part(0)}.ariaChecked === 'true' && ${said}.includes('still offline')`)
  await ev('__list = __good')
  await ev(`${part(1)}.click()`)
  await wait(`${place} === '1 / 4' && ${part(1)}.ariaChecked === 'true' && ${said} === ''`)
  await ev(`${part(1)}.focus()`)
  await real('Home', 'Home', 36)
  await wait(`${place} === '1 / 3' && document.activeElement === ${part(0)}`)
  await real('End', 'End', 35)
  await wait(`${place} === '1 / 4' && document.activeElement === ${part(1)}`)
  await ev(`${part(0)}.click()`)
  await wait(`${place} === '1 / 3'`)
  await esc()
  await closed()

  // Older ones that are not read yet: it goes on to them once they are.
  await esc()
  await wait(`!document.querySelector('${box}')`)
  await ev('window.__older = true')
  await key('t', 'KeyT')
  await wait(`${chosen} === '${sha(1)}'`)
  await real('End', 'End', 35)
  await enter()
  await shows(1)
  await older()
  await wait(`!!window.__goOlder && ${place} === '2 / 2+'`)
  await ev('__goOlder()')
  await shows(2)
  await esc()
  await closed()
  assert.equal(await ev(chosen), sha(3))
  await esc()
  await wait(`!document.querySelector('${box}') && document.activeElement?.closest('.monaco-editor')`)

  assert.deepEqual(logs.filter((l) => l.startsWith('EXC ')), [], 'uncaught browser errors')
  console.log(`PASS history-window ${name}`)
}
