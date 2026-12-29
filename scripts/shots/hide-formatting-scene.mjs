// Formatting changes hidden, or folded by kind, on the real screen (PERSIST=1 FORMS='<stored settings>' real.mjs off formatting unified|split
// formatting hide|kinds|gaps|window; window: the settings themselves, in Editor settings): the code and the answers of formatting-scene.mjs. The stored settings come back after a reload.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { REVIEW_EXT } from '../../src/build.mjs'
import { sameForm } from '../../src/forms.mjs'
import ts from '../../vendor/typescript/typescript.cjs'

export async function scene({ ev, cdp, click, drag, key, sleep, OUT, name, logs, kind }) {
  const { files } = JSON.parse(readFileSync(new URL(`./formatting${REVIEW_EXT}`, import.meta.url), 'utf8'))
  const split = name.includes('split')
  const wait = async (expr) => {
    for (let i = 0; i < 80; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(100)
    }
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 2500)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => writeFileSync(join(OUT, `formatting-${kind}-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const press = async (key, code, windowsVirtualKeyCode, text) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, ...(text && type === 'keyDown' ? { text } : {}) }) }
  /** Proves what was asked since the last time, as the worker does. */
  let done = 0
  const answer = async () => {
    for (const { now, spans } of (await ev('__asked.map((x) => x.input)')).slice(done)) {
      const { content } = files.find((f) => f.path === now.path)
      await ev(`__asked[${done++}].done(${JSON.stringify({ same: sameForm(() => ts, now.path, content.base, content.head, spans) })})`)
    }
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  const section = (path) => `[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}')`
  /** A drawn line of a side: where it is, and whether it has the colour of a change. */
  const line = (text, side = 'modified') => ev(`(() => {
    const l = [...document.querySelectorAll('.editor.${side} .view-lines:not(.line-delete) .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}) && x.checkVisibility())
    if (!l) return
    const at = l.getBoundingClientRect(), word = l.querySelector('span span').getBoundingClientRect()
    const changed = [...l.closest('.editor').querySelectorAll('.view-overlays :is(.line-insert, .line-delete, .char-insert, .char-delete)')].some((x) => { const b = x.getBoundingClientRect(); return b.height && b.top < at.bottom - 2 && b.bottom > at.top + 2 })
    return { x: word.left + 12, y: at.top + at.height / 2, top: at.top, changed }
  })()`)
  const seen = async (text, side) => { for (let i = 0; i < 40; i++) { const at = await line(text, side); if (at) return at; await sleep(100) } throw new Error(`Not drawn: ${text}`) }
  const gone = (text) => ev(`[...document.querySelectorAll('${split ? '.editor.original .view-line' : '.view-lines.line-delete .view-line'}')].some((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}))`)
  const counts = (path) => ev(`[...${section(path)}.querySelector('.file-head').querySelectorAll('.plus, .minus')].map((x) => x.textContent)`)
  const turn = (path) => `document.querySelector('[data-anchor="forms.turn.${path}"]')`
  const listed = (path) => ev(`[...document.querySelectorAll('[data-anchor="file.${path}"] :is(.plus, .minus, .form)')].map((x) => x.textContent)`)
  const scrollTo = async (text, to = 90) => {
    for (let i = 0; i < 40; i++) {
      const at = await line(text)
      await ev(`document.querySelector('main.diff').scrollTop += ${at ? at.top - to : 120}`)
      await sleep(80)
      if (at && Math.abs(at.top - to) < 2) break
    }
    await sleep(400)
  }
  if (kind === 'window') {
    const real = async (sel) => { const [x, y] = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`); await click(x, y); await sleep(300) }
    const anchor = (name) => `[data-anchor="${name}"]`
    const stage = () => ev(`(() => { const s = document.querySelector('.ed-stage'); return [s.dataset.of, s.querySelectorAll('.ed-fold').length, s.querySelectorAll('.add').length, s.querySelectorAll('.del').length] })()`)
    const stored = () => ev(`Promise.all(['foldForms', 'hideForms', 'formKindsOff'].map((k) => orca.storage.get(k)))`)
    const open = async () => { await real(anchor('header.settings')); await real(anchor('editorSet.open')); await wait("document.querySelector('.ed-set')") }
    await wait("document.querySelector('.form-row')")
    await answer()
    await sleep(500)
    await real(anchor('header.settings'))
    await capture('menu')
    assert.equal(await ev(`document.querySelectorAll('.ac-menu :is([data-anchor^="settings."], [role="switch"])').length`), 0, 'no control in two places')
    await real(anchor('editorSet.open'))
    // The first press goes to what is chosen, and the sample folds as the code behind it.
    assert.equal(await ev('document.activeElement.dataset.anchor'), 'settings.forms.fold')
    assert.deepEqual(await stage(), ['forms.fold', 4, 1, 1])
    await capture('fold')
    const fits = () => ev(`(() => { const w = document.querySelector('.keys-win'), b = w.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && [w, ...w.querySelectorAll('.cur-set, .cur-list, .cur-show, .ed-stage')].every((x) => x.scrollWidth <= x.clientWidth) })()`)
    assert.equal(await fits(), true, 'nothing is cut off')
    // Against the sample: at 320 px the window scrolls.
    const at = () => ev(`document.querySelector('${anchor('settings.forms.fold')}').getBoundingClientRect().top - document.querySelector('.ed-stage').getBoundingClientRect().top`)
    const top = await at()
    // Without commas the block with one is a normal change, in the sample and in the code.
    const rows = await ev("document.querySelectorAll('.host .form-row').length")
    await real('[data-key="form.commas"]')
    assert.deepEqual(await stage(), ['forms.fold', 3, 5, 2])
    assert.ok(await ev("document.querySelectorAll('.host .form-row').length") < rows)
    assert.deepEqual(await stored(), ['lines', false, ['commas']])
    await capture('commas')
    await real(anchor('settings.forms.code'))
    assert.match(await ev("document.querySelector('.ed-fold').textContent"), /log\(tax\)/)
    await ev(`document.querySelector('${anchor('settings.forms.fold')}').focus()`)
    await press('ArrowRight', 'ArrowRight', 39)
    await sleep(300)
    assert.deepEqual(await stage(), ['forms.hide', 0, 5, 2])
    assert.equal(await ev(`!!document.querySelector('${anchor('settings.forms.code')}')`), false, 'the look of the row goes with it')
    assert.deepEqual(await stored(), ['code', true, ['commas']], 'an older version goes on folding')
    assert.equal(await at(), top, 'the choices stay where they are')
    await capture('hide')
    await ev(`document.querySelector('${anchor('settings.forms.hide')}').focus()`)
    await press('Home', 'Home', 36)
    await sleep(300)
    assert.deepEqual(await stage(), ['forms.off', 0, 8, 5])
    assert.equal(await ev("document.querySelectorAll('.ed-set input').length"), 0)
    // The code behind the window, too: a line that only moved sideways is a change like any other.
    await scrollTo('const due = dueDate', 300)
    assert.equal((await seen('const due = dueDate')).changed, true)
    await capture('as-is')
    await press('ArrowRight', 'ArrowRight', 39)
    assert.deepEqual(await stored(), ['code', false, ['commas']], 'the look from before')
    await real(anchor('settings.forms.hide'))
    // What helps to read: each with its sample, and its key works in the window.
    for (const [name, sel] of [['focus', anchor('settings.focus')], ['notes', anchor('settings.notes')], ['marks', anchor('settings.marks.highlight')]]) {
      await real(sel)
      assert.equal((await stage())[0], name)
      await capture(name)
    }
    assert.deepEqual(await ev("[document.querySelectorAll('.ed-stage .selection-mark-ink').length, document.querySelector('[data-anchor=\"settings.focus\"]').ariaChecked]"), [1, 'true'])
    await press('f', 'KeyF', 70)
    await press('m', 'KeyM', 77)
    await sleep(300)
    assert.deepEqual(await ev(`['settings.focus', 'settings.marks.off'].map((x) => document.querySelector('[data-anchor="' + x + '"]').ariaChecked)`), ['false', 'true'])
    await press('Escape', 'Escape', 27)
    await sleep(300)
    assert.equal(await ev(`!document.querySelector('.ed-set') && document.activeElement.matches('.ac-gear')`), true)
    await cdp('Page.reload')
    await sleep(1500)
    await wait("document.querySelector('.diff .view-line')")
    await open()
    assert.deepEqual(await stage(), ['forms.hide', 0, 5, 2], 'kept')
    assert.equal(await ev(`document.querySelector('[data-key="form.commas"]').checked`), false)
    assert.ok(logs.every((x) => !/error|exception/i.test(x)), logs.join('\n'))
    console.log(`PASS formatting window ${name}`)
    process.exit(0)
  }

  if (kind === 'gaps') {
    // Lines the diff skips, right beside lines of form only: opened, they and the row or the hidden lines keep their numbers and looks.
    const hide = process.env.FORMS.includes('hideForms')
    const edit = (change) => ev(`(() => { const r = JSON.parse(window.__text); (${change})(r); window.__replace(JSON.stringify(r)) })()`)
    // Monaco throws when the text changes under its first comparison.
    for (let i = 0; i < 80 && !(await line('currency: invoice.currency,'))?.changed; i++) await sleep(100)
    await edit(`(r) => {
      const f = r.files.find((x) => x.path === 'src/send.ts'), { lines } = f.hunks[0]
      const at = lines.findIndex((l) => l.newNo === 12)
      f.hunks = [{ header: '@@ -1,8 +1,11 @@', lines: lines.slice(0, at) }, { header: '@@ -13,31 +16,33 @@', lines: lines.slice(at + 4) }]
    }`)
    await wait(`${section('src/send.ts')}.querySelector('.gap-btn')`)
    await sleep(500)
    await answer()
    await sleep(900)
    const row = '[data-anchor="form.src/send.ts:8"]', all = '[data-anchor="gap.src/send.ts.1.all"]'
    const nos = async (side = 'modified') => (await ev(`[...${section('src/send.ts')}.querySelectorAll('.editor.${side} .margin .line-numbers')].map((x) => [x.getBoundingClientRect().top, x.textContent]).sort((a, b) => a[0] - b[0]).map(([, no]) => no).filter(Boolean)`)).join()
    /** The block of form only stands as it did. */
    const same = async () => {
      if (!hide) return assert.equal(await ev(`!!document.querySelector('${row}')`), true)
      assert.equal((await seen('currency: invoice.currency,')).changed, false)
      assert.equal(await gone('render(invoice, { currency'), false)
    }
    const block = hide ? '7,8,9,10,11,' : '7,8–11,'
    const press = (sel) => ev(`document.querySelector('${sel}').click()`)
    await same()
    assert.ok((await nos()).includes(`${block}16,17`), await nos())
    // Only what is under the row between the hunks moves.
    const { top } = await seen('const PAUSE')
    await press(all)
    await wait(`document.querySelector('${all}')?.ariaLabel === 'Fold 4 lines'`)
    await sleep(900)
    await same()
    assert.equal((await seen('const PAUSE')).top, top)
    assert.ok((await nos()).includes(`${block}12,13,14,15,16,17`), await nos())
    if (split) for (const text of ['const sent', 'return sent', 'const PAUSE']) assert.equal((await seen(text, 'original')).top, (await seen(text)).top, text)
    if (split) assert.ok((await nos('original')).includes('9,10,11,12,13'), await nos('original'))
    assert.equal((await seen('const sent')).changed, false)
    await capture('opened')

    // Read below both: the code stands still while the list folds and opens (B), and while the skipped lines close.
    const height = async (px) => (await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: px, deviceScaleFactor: 1, mobile: false }), await sleep(500))
    await height(420)
    const still = async (text, act, why) => {
      for (let i = 0; i < 20; i++) {
        const at = await line(text)
        await ev(`document.querySelector('main.diff').scrollTop += ${at ? at.top - 150 : 80}`)
        await sleep(80)
        if (at && Math.abs(at.top - 150) < 2) break
      }
      await sleep(700)
      const was = await seen(text)
      await act()
      await sleep(1000)
      const now = await seen(text)
      assert.ok(Math.abs(now.top - was.top) <= 1, `${why}: ${was.top} ${now.top}`)
    }
    for (let i = 0; i < 2; i++) await still('return sent', () => key('b', 'KeyB'), 'the code stood still at B')
    // A new state of the review leaves both as they were.
    await still('return sent', () => edit("(r) => r.files.find((x) => x.path === 'src/query.ts').hunks[0].lines.push({ type: 'add', newNo: 90, text: '// more' })"), 'the code stood still when the review was written again')
    await height(900)
    await ev(`document.querySelector('main.diff').scrollTop = 0`)
    await sleep(700)
    await same()
    assert.equal(await ev(`document.querySelector('${all}').ariaLabel`), 'Fold 4 lines')
    // The changed lines come back above the opened ones, which stay.
    await press(hide ? '[data-anchor="forms.turn.src/send.ts"]' : row)
    await sleep(1000)
    assert.equal((await seen('currency: invoice.currency,')).changed, true)
    assert.equal(await gone('render(invoice, { currency'), true)
    assert.ok((await nos()).includes('8,9,10,11,12,13,14,15,16'), await nos())
    await capture('shown')
    // And close again, without the lines around them.
    await press(all)
    await sleep(900)
    assert.ok((await nos()).includes('8,9,10,11,16,17'), await nos())
    assert.deepEqual(logs.filter((x) => x.startsWith('EXC') && !x.startsWith('EXC Error: Soft Assertion Failed')), [])
    console.log(`PASS formatting gaps ${name}`)
    process.exit(0)
  }
  // With indentation off too, nothing is left that may fold.
  if (!process.env.FORMS.includes('indent')) await wait('window.__asked?.length')
  else await seen('currency: invoice.currency,')
  await sleep(700)

  if (kind === 'kinds') {
    // Commas are off: the call with a new trailing comma is a change like any other from the first draw on, the lines below it fold. In the
    // scenes with indentation off too, those are one as well, in colours.
    const indent = !process.env.FORMS.includes('indent')
    const call = () => ev(`!!document.querySelector('[data-anchor="form.src/send.ts:8"]')`)
    assert.equal(await call(), false)
    const before = await seen('export function schedule')
    await answer()
    if (indent) await wait(`document.querySelector('[data-anchor="form.src/send.ts:28"] .form-why')?.textContent === 'Only indentation changed'`)
    await sleep(500)
    if (!indent) {
      assert.equal(await ev(`document.querySelectorAll('.form-row').length`), 0)
      assert.equal((await seen('const due = dueDate')).changed, true)
    }
    assert.equal(await call(), false)
    assert.equal((await seen('currency: invoice.currency,')).changed, true)
    assert.equal(await gone('render(invoice, { currency'), true)
    assert.equal((await seen('export function schedule')).top, before.top, 'the code stood still')
    assert.deepEqual(await counts('src/send.ts'), ['+22', '−17'])
    await capture('commas')
    console.log(`PASS formatting kinds ${name}`)
    process.exit(0)
  }

  // Not proven yet: a normal change.
  assert.equal((await seen('currency: invoice.currency,')).changed, true)
  assert.equal(await ev(`!!${turn('src/send.ts')}`), false)
  assert.deepEqual(await counts('src/send.ts'), ['+22', '−17'])
  // Read below the first of them: its old line goes above the screen's top, and the code stays.
  await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 500, deviceScaleFactor: 1, mobile: false })
  await scrollTo('daysLate(', 300) // below the headers at 320 px too
  const read = await seen('daysLate(')
  await answer()
  await wait(`${turn('src/send.ts')}?.textContent === '13 formatting lines hidden'`)
  await sleep(700)
  assert.ok(Math.abs((await seen('daysLate(')).top - read.top) <= 1, 'the code being read stood still when the proof came')
  await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 900, deviceScaleFactor: 1, mobile: false })
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(500)

  // The new lines stand as unchanged ones, the old ones and the counts are gone, and a real change stays.
  const hidden = async (is) => {
    assert.equal((await seen('currency: invoice.currency,')).changed, !is)
    assert.equal(await gone('render(invoice, { currency'), !is)
    assert.deepEqual(await counts('src/send.ts'), is ? ['+14', '−12'] : ['+22', '−17'])
    assert.deepEqual(await listed('src/send.ts'), is ? ['+14', '−12'] : ['+22', '−17'])
  }
  /** A line that only moved sideways, further down: it has the colours of a change once it is shown. */
  const sideways = async (changed) => {
    await scrollTo('const due = dueDate', 300)
    assert.equal((await seen('const due = dueDate')).changed, changed, 'a line that only moved sideways')
    if (!changed) assert.ok((await nos('modified')).includes('28') && (await nos('original')).includes('23'))
    await capture(changed ? 'shown' : 'hidden-below')
    await ev(`document.querySelector('main.diff').scrollTop = 0`)
    await sleep(500)
  }
  await hidden(true)
  assert.equal(await ev(`${turn('src/send.ts')}.title`), 'Only indentation, line breaks, commas, semicolons changed. Show them in this file')
  assert.equal((await seen('RETRIES = 5')).changed, true)
  assert.equal(await gone('RETRIES = 3'), true)
  // The numbers are those of the file: a line that is one line on both sides keeps its old one.
  const nos = (side) => ev(`[...${section('src/send.ts')}.querySelectorAll('.editor.${side} .line-numbers')].map((x) => x.textContent)`)
  for (const no of ['8', '9', '11']) assert.ok((await nos('modified')).includes(no), no)
  assert.equal((await nos('original')).includes('8'), false)
  // In Split both sides stand level.
  if (split) for (const text of ['currency: invoice.currency,', 'const sent', 'const due = dueDate']) assert.equal((await seen(text, 'original')).top, (await seen(text)).top, text)
  await capture('hidden')
  await sideways(false)

  // The history of a hidden line is that of the changed line it is.
  await ev("window.__of = []; window.__handlers['history.find'] = async (input) => (__of.push([input.path, input.line, input.endLine]), { rows: [] })")
  const history = async (text) => {
    const at = await seen(text)
    await click(at.x, at.y)
    await press('t', 'KeyT', 84)
    await wait("document.querySelector('.line-history button')")
    await ev("document.querySelector('.line-history button').focus({ preventScroll: true })")
    await press('Escape', 'Escape', 27)
    await wait("!document.querySelector('.line-history')")
  }
  await history('locale: invoice.locale,')

  // The word in the title shows them in this file only, and hides them again; the title stays where it is, and the keyboard on it.
  await answer()
  const head = `${section('src/send.ts')}.querySelector('.file-head').getBoundingClientRect().top`
  await ev(`${turn('src/send.ts')}.focus()`) // which can scroll by itself
  await sleep(300)
  const top = await ev(head)
  await press('Enter', 'Enter', 13, '\r')
  await wait(`${turn('src/send.ts')}?.textContent === '13 formatting lines shown'`)
  await sleep(500)
  await hidden(false)
  assert.equal(await ev(head), top)
  assert.equal(await ev(`document.activeElement === ${turn('src/send.ts')}`), true)
  assert.match(await ev(`${turn('src/labels.ts')}?.textContent ?? 'not near yet'`), /hidden|not near yet/)
  await history('locale: invoice.locale,')
  assert.deepEqual(...await ev('__of'), 'the same question')
  await sideways(true)
  await ev(`${turn('src/send.ts')}.click()`)
  await wait(`${turn('src/send.ts')}?.textContent === '13 formatting lines hidden'`)
  await sleep(500)
  await hidden(true)

  // A finding on one of them: that block is a normal change, the others stay hidden.
  const edit = (change) => ev(`(() => { const r = JSON.parse(window.__text); (${change})(r); window.__replace(JSON.stringify(r)) })()`)
  await edit(`(r) => r.findings.push({ id: 'f1', file: 'src/send.ts', line: 10, severity: 'warning', title: 'Wrong locale', message: 'Seeded.', thread: [] })`)
  await wait(`${turn('src/send.ts')}?.textContent === '8 formatting lines hidden'`)
  await sleep(700)
  assert.equal((await seen('currency: invoice.currency,')).changed, true)
  assert.equal(await gone('render(invoice, { currency'), true)
  await capture('finding')
  await edit('(r) => (r.findings = [])')
  await wait(`${turn('src/send.ts')}?.textContent === '13 formatting lines hidden'`)
  await sleep(700)

  // A question on a hidden line is asked about the line itself, which stays in its place and is a change from then on.
  const asked = await seen('locale: invoice.locale,')
  await drag([asked.x, asked.y], [asked.x + 60, asked.y])
  await wait(`document.querySelector('.gh-sel button[aria-keyshortcuts="?"]')?.checkVisibility()`)
  await ev(`document.querySelector('.gh-sel button[aria-keyshortcuts="?"]').click()`)
  await wait(`/\\b10\\b/.test(document.querySelector('.gh-compose .gh-where')?.textContent)`)
  await sleep(700)
  const now = await seen('locale: invoice.locale,')
  assert.equal(now.changed, true)
  assert.ok(Math.abs(now.top - asked.top) <= 1, `the line stood still: ${asked.top} ${now.top}`)
  await wait("document.activeElement.closest('.gh-compose textarea')")
  await press('Escape', 'Escape', 27)
  await wait("!document.querySelector('.gh-compose')")

  // The old side of Split: a selection gets the file's own lines, never the new ones that stood for them.
  if (split) {
    await edit('(r) => (r.findings = [])')
    for (let i = 0; i < 2 && !(await ev(`${turn('src/send.ts')}?.textContent === '13 formatting lines hidden'`)); i++) { await ev(`${turn('src/send.ts')}.click()`); await sleep(600) }
    await wait(`${turn('src/send.ts')}?.textContent === '13 formatting lines hidden'`)
    await ev(`document.querySelector('main.diff').scrollTop = 0`)
    await sleep(500)
    const [from, to] = [await seen('currency: invoice.currency,', 'original'), await seen('locale: invoice.locale,', 'original')]
    // Copied with only the caret on it, a hidden line gives its text, not nothing.
    await click(from.x, from.y)
    await ev(`window.__copied = undefined; addEventListener('copy', (e) => { window.__copied = [e.clipboardData.getData('text/plain')] }, { once: true })`)
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67, modifiers: process.platform === 'darwin' ? 4 : 2, commands: ['copy'] })
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67 })
    assert.match((await wait('window.__copied'))[0], /^ *currency: invoice\.currency,\r?\n$/)
    await drag([from.x, from.y], [to.x + 40, to.y])
    await wait(`[...document.querySelectorAll('.editor.original .view-line')].some((x) => x.textContent.replaceAll('\\u00a0', ' ').includes('render(invoice, { currency'))`)
    await wait(`document.querySelector('.editor.original .gh-sel button[aria-keyshortcuts="?"]')?.checkVisibility()`)
    await ev(`document.querySelector('.editor.original .gh-sel button[aria-keyshortcuts="?"]').click()`)
    await wait(`/\\b8\\b/.test(document.querySelector('.gh-compose .gh-where')?.textContent)`)
    await wait("document.activeElement.closest('.gh-compose textarea')")
    await press('Escape', 'Escape', 27)
  }

  // A file with nothing else says so, in its title and in the list, and still shows its code.
  await edit(`(r) => { r.findings = []; r.notes = []; r.files.find((f) => f.path === 'src/labels.ts').hunks[0].lines.splice(7) }`)
  await ev(`${section('src/labels.ts')}.scrollIntoView({ block: 'center', behavior: 'instant' })`)
  await sleep(500)
  await answer()
  await wait(`${turn('src/labels.ts')}?.textContent === 'Only formatting changes · 6 lines hidden'`)
  await sleep(500)
  assert.deepEqual(await listed('src/labels.ts'), ['Only formatting changes'])
  assert.equal((await seen('paid: "Paid"')).changed, false)
  await capture('only')

  // Opened again, they are hidden as before.
  await cdp('Page.reload')
  await sleep(1500)
  done = 0
  await wait('window.__asked?.length')
  await answer()
  await wait(`/hidden/.test(${turn('src/send.ts')}?.textContent)`)
  console.log(`PASS formatting hide ${name}`)
  process.exit(0)
}
