// Formatting changes hidden, or folded by kind, on the real screen (PERSIST=1 FORMS='<stored settings>' real.mjs off formatting unified|split
// formatting hide|kinds|gaps|window; window: the settings themselves, in Editor settings): the code and the answers of formatting-scene.mjs. The stored settings come back after a reload.
// `real.mjs off white-space unified|split formatting space`: a realigned Markdown table, a Python block that went into a `with`, and a YAML line.
// `real.mjs active white-space unified formatting point`: the agent's cursor points into one of its rows.
import assert from 'node:assert/strict'
import { checkMark, moveMark } from './settings-preview-mark.mjs'
import { inOpenList } from './closed-list-scene.mjs'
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
  if (kind === 'wrapped' || kind === 'gaps') {
    // Record the checkout's PR lookup in the same order on fast and slow machines.
    await wait("window.__releaseFormattingPr && document.querySelector('.gh-pr.muted')")
    await ev('window.__releaseFormattingPr()')
    await wait("!document.querySelector('.gh-pr.muted')")
  }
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
  const scrollTo = async (text, to = 90) => {
    for (let i = 0; i < 40; i++) {
      const at = await line(text)
      await ev(`document.querySelector('main.diff').scrollTop += ${at ? at.top - to : 120}`)
      await sleep(80)
      if (at && Math.abs(at.top - to) < 2) break
    }
    await sleep(400)
  }
  const gone = (text) => ev(`[...document.querySelectorAll('${split ? '.editor.original .view-line' : '.view-lines.line-delete .view-line'}')].some((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}))`)
  const counts = (path) => ev(`[...${section(path)}.querySelector('.file-head').querySelectorAll('.plus, .minus')].map((x) => x.textContent)`)
  const turn = (path) => `document.querySelector('[data-anchor="forms.turn.${path}"]')`
  const listed = (path) => ev(inOpenList(`[...document.querySelectorAll('[data-anchor="file.${path}"] :is(.plus, .minus, .form)')].map((x) => x.textContent)`))
  if (kind === 'wrapped') {
    const file = '.file[aria-label="src/send.ts"]'
    const call = '[data-anchor="form.src/send.ts:8"]'
    const selectAll = async () => {
      for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: process.platform === 'darwin' ? 4 : 2, commands: type === 'keyDown' ? ['selectAll'] : [] })
    }
    const reading = 'const reading = 1'
    const long = 'const wrapped = "' + 'long piece '.repeat(24) + 'Z9"'
    const resize = (height) => cdp('Emulation.setDeviceMetricsOverride', { width: 320, height, deviceScaleFactor: 1, mobile: false })
    await wait("window.__text && window.__on?.['editor.typography.changed']?.length")
    await ev("window.__on['editor.typography.changed'].forEach((fn) => fn({ cssFontFamily: 'monospace', fontSize: 13, lineHeight: 18, fontLigatures: false, wordWrap: 'on' }))")
    const geometry = `(async () => {
      const { editor } = await import('/vendor/monaco/monaco.js')
      const ed = editor.getDiffEditors().find((diff) => diff.getModifiedEditor().getDomNode().closest(${JSON.stringify(file)}))?.getModifiedEditor()
      const model = ed?.getModel()
      if (!model) return
      const lines = model.getLinesContent()
      const line = lines.findIndex((text) => text.includes('const wrapped =')) + 1
      if (!line) return
      const track = ed.getDomNode().closest('.track'), page = document.querySelector('main.diff'), bounds = page.getBoundingClientRect()
      const column = model.getLineMaxColumn(line)
      const y = (line, column) => track.getBoundingClientRect().top + ed.getTopForPosition(line, column)
      return { ed, page, line, column, first: y(line, 1), caret: y(line, column),
        read: y(lines.findIndex((text) => text.includes(${JSON.stringify(reading)})) + 1, 1),
        top: bounds.top + track.closest('.file').querySelector('.file-head').offsetHeight, bottom: Math.min(bounds.bottom, innerHeight) }
    })()`
    const place = (where) => ev(`(async () => {
      const g = await ${geometry}
      g.page.scrollTop += (g.${where} - g.top - 10)
    })()`)
    const measure = () => ev(`(async () => {
      const { first, caret, read, top, bottom } = await ${geometry}
      return { first, caret, read, top, bottom }
    })()`)
    for (const kind of ['below', 'visible', 'cut']) {
      await resize(900)
      const base = ['export function example() {', reading, ...Array.from({ length: 5 }, (_, i) => '  ping(' + i + ')'),
        '  ping(5, ' + kind + ')', long, '  ping(6, ' + kind + ')', ...Array.from({ length: 45 }, (_, i) => '  ping(' + (i + 7) + ')'), '}']
      const head = base.map((line, i) => i === 7 || i === 9 ? '  ' + line : line)
      const review = JSON.parse(await ev('window.__text'))
      review.findings = []
      review.notes = []
      review.files = [{ path: 'src/send.ts', status: 'modified', content: { base: base.join('\n') + '\n', head: head.join('\n') + '\n' },
        hunks: [{ header: '@@ -1,' + base.length + ' +1,' + head.length + ' @@', lines: base.flatMap((text, i) => text === head[i]
          ? [{ type: 'ctx', oldNo: i + 1, newNo: i + 1, text }]
          : [{ type: 'del', oldNo: i + 1, text }, { type: 'add', newNo: i + 1, text: head[i] }]) }] }]
      await ev(`window.__replace(${JSON.stringify(JSON.stringify(review))})`)
      await wait(`(async () => !!(await ${geometry}) && document.querySelector('${call}')?.ariaExpanded === 'false' && !document.querySelector('.rediffing-forms'))()`)
      // Release the reading hold from replacing the fixture before positioning the caret.
      await press('Shift', 'ShiftLeft', 16)
      await ev(`(async () => {
        const { ed, line, column } = await ${geometry}
        ed.setPosition({ lineNumber: line, column })
        ed.focus()
      })()`)
      await place(kind === 'visible' ? 'caret' : 'read')
      if (kind !== 'visible') {
        await sleep(250)
        const { caret, bottom } = await measure()
        await resize(Math.round(caret + (kind === 'cut' ? 9 : -12) + await ev('innerHeight') - bottom))
        await sleep(250)
        await place('read')
      }
      await sleep(150)
      const before = await measure()
      if (kind === 'visible') assert.ok(before.first < before.top && before.caret >= before.top && before.caret + 18 <= before.bottom, JSON.stringify({ kind, before }))
      else assert.ok(before.read >= before.top && before.first < before.bottom && (kind === 'cut'
        ? before.caret < before.bottom && before.caret + 18 > before.bottom : before.caret >= before.bottom), JSON.stringify({ kind, before }))
      const text = kind === 'visible' ? 'Z9' : reading
      const { top: stood } = await seen(text)
      assert.ok(stood >= before.top && stood + 18 <= before.bottom, JSON.stringify({ kind, before, stood }))
      if (kind === 'visible') assert.equal(stood, before.caret)
      await selectAll()
      await wait(`document.querySelector('${call}')?.ariaExpanded === 'true'`)
      await wait("!document.querySelector('.rediffing-forms')")
      const after = (await line(text))?.top
      assert.ok(after !== undefined && Math.abs(after - stood) <= 1, `Select All kept ${text} still with the caret ${kind}: ${stood} → ${after}`)
    }
    console.log(`PASS formatting wrapped ${name}`)
    process.exit(0)
  }
  if (kind === 'point') {
    // The agent's cursor points at a line in a row, which opens for it: nobody pressed anything, so the code being read stays.
    await seen('retry_statuses')
    await ev(`window.__handlers['director.plan'] = async ({ screen }) => ({ dropped: [], source: 'director', ms: 5, cues: [
      { id: 'remark', form: 'label', target: { kind: 'lines', path: 'jobs/clean_up.py', side: 'new', line: 11, endLine: 11 }, text: 'Seeded remark', durationMs: 6000, priority: 90, kind: 'compat', hunk: screen.hunk?.key }] })`)
    await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 244, deviceScaleFactor: 1, mobile: false })
    await sleep(700)
    await scrollTo('kept += 1', 112) // at the middle: the code being read, and the first line below the title
    const row = `!!document.querySelector('[data-anchor="form.jobs/clean_up.py:7"][aria-expanded="false"]')`
    assert.equal(await ev(row), true)
    const { top } = await seen('kept += 1')
    await capture('before')
    for (let i = 0; i < 160 && await ev(row); i++) await sleep(100) // it speaks once the same code was read for 8 s
    assert.equal(await ev(row), false, 'the row opened')
    await sleep(900)
    await capture('pointed')
    const now = (await line('kept += 1'))?.top
    assert.ok(Math.abs(now - top) <= 1, `the code being read stood still: ${top} ${now}`)
    console.log(`PASS formatting point ${name}`)
    process.exit(0)
  }
  if (kind === 'space') {
    // White space alone needs no proof, in any language: the rows are there at once, and nothing is asked.
    const [hide, indent] = [process.env.FORMS.includes('hideForms'), !process.env.FORMS.includes('indent')]
    await seen('retry_statuses')
    await sleep(700)
    const rows = await ev(`[...document.querySelectorAll('button.form-row')].map((x) => [x.dataset.anchor, x.querySelector('.form-why').textContent])`)
    const table = [['form.docs/settings.md:3', 'Only spaces changed'], ['form.docs/settings.md:8', 'Only spaces changed']]
    // With indentation off the Python block is a change like any other, and the rest still folds.
    assert.deepEqual(rows, hide ? [] : [...table, ...(indent ? [['form.jobs/clean_up.py:7', 'Only indentation changed']] : []), ['form.config/jobs.yaml:3', 'Only spaces changed']])
    assert.equal(await ev('(window.__asked ?? []).length'), 0)
    // Dashes that came with the wider table are said.
    if (!hide) assert.deepEqual(await ev(`[3, 8].map((no) => document.querySelector('[data-anchor="form.docs/settings.md:' + no + '"]').ariaDescription.includes('dashes'))`), [true, false])
    // Of the table one row changed.
    assert.equal((await seen('retry_statuses')).changed, true)
    assert.deepEqual(await counts('docs/settings.md'), hide ? ['+1', '−0'] : ['+7', '−6'])
    if (hide) {
      for (const text of ['What it does', 'timeout', 'Jobs taken at once', 'store.delete(job.id)', 'schedule:']) assert.equal((await seen(text)).changed, false, text)
      assert.equal((await seen('with store.lock()')).changed, true)
      assert.deepEqual(await counts('jobs/clean_up.py'), ['+1', '−0'])
      assert.equal(await ev(`${turn('config/jobs.yaml')}.textContent`), 'Only formatting changes · 2 lines hidden')
      if (split) for (const text of ['timeout', 'Jobs taken at once', 'store.delete(job.id)']) assert.equal((await seen(text, 'original')).top, (await seen(text)).top, text)
    } else {
      // The lines beside the new `with` stay open, as they explain it.
      await seen('for job in store.finished')
      assert.equal(!!(await line('store.compact()')), !indent)
      if (!indent) assert.equal((await seen('store.compact()')).changed, true)
    }
    await capture(hide ? 'hidden' : indent ? 'folded' : 'indent-off')
    /** Lines of white space alone in a block that needs a proof: a change to its last statement. */
    const mix = () => ev(`(() => {
      const r = JSON.parse(window.__text), was = ['  one()', '  two()', '  three()', '  send(b, c)'], now = ['one()', 'two()', 'three()', 'send(', '  b,', '  c', ')']
      r.files.unshift({ path: 'src/mix.ts', status: 'modified', hunks: [{ header: '@@ -1 +1 @@', lines: [...was.map((text, i) => ({ type: 'del', oldNo: i + 1, text })), ...now.map((text, i) => ({ type: 'add', newNo: i + 1, text }))] }] })
      window.__replace(JSON.stringify(r))
    })()`)
    const finding = (file = 'config/jobs.yaml', line = 3) => ev(`(() => { const r = JSON.parse(window.__text); r.findings.push({ id: 'f1', file: '${file}', line: ${line}, severity: 'warning', title: 'Too early', message: 'Seeded.', thread: [] }); window.__replace(JSON.stringify(r)) })()`)
    if (!hide && indent) {
      // An opened row shows what moved in its colours.
      const row = async (sel) => { await wait(`!!document.querySelector('${sel}')`); await ev(`document.querySelector('${sel}').click()`); await sleep(700) }
      const { top } = await seen('kept += 1')
      await row('[data-anchor="form.jobs/clean_up.py:7"]')
      assert.ok(Math.abs((await seen('kept += 1')).top - top) <= 1, 'the code above the row stood still')
      assert.equal((await seen('store.compact()')).changed, true)
      await capture('opened')
      // Opened while it was still checked, a block stays open when the answer is no: its white-space lines do not fold again by themselves.
      await mix()
      await row('[data-anchor="form.src/mix.ts:1"]')
      await wait('window.__asked?.length')
      await ev('__asked[0].done({ same: [false] })')
      await sleep(700)
      assert.equal(await ev(`document.querySelectorAll('[data-anchor^="form.src/mix.ts"]').length`), 0)
      assert.equal((await seen('three()')).changed, true)
    }
    const box = async () => {
      await wait("document.activeElement.closest('.gh-compose textarea')")
      await sleep(900) // a hold can take back what brought the box into view
    }
    if (hide) {
      // Opened while the rest of its block was still checked, a line stays a change when the answer is yes.
      await mix()
      await ev(`document.querySelector('main.diff').scrollTop = 0`)
      await wait('window.__asked?.length')
      await sleep(700)
      const at = await seen('three()')
      assert.equal(at.changed, false)
      await drag([at.x - 8, at.y], [at.x + 30, at.y])
      await wait(`document.querySelector('.gh-sel button[aria-keyshortcuts="?"]')?.checkVisibility()`)
      await ev(`document.querySelector('.gh-sel button[aria-keyshortcuts="?"]').click()`)
      await box()
      await press('Escape', 'Escape', 27)
      await wait("!document.querySelector('.gh-compose')")
      assert.equal((await seen('three()')).changed, true)
      await ev('__asked[0].done({ same: [true] })')
      await sleep(900)
      assert.equal((await seen('three()')).changed, true, 'the opened line is a change after the proof as well')
    }
    // A finding on such a line keeps it a change.
    await finding()
    await wait(`!document.querySelector('[data-anchor="form.config/jobs.yaml:3"]') && !${turn('config/jobs.yaml')}`)
    await sleep(500)
    assert.equal((await seen('schedule:')).changed, true)
    if (!hide && indent) {
      // The code stands still however little there is below it to scroll to.
      const fresh = async (height) => {
        await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height, deviceScaleFactor: 1, mobile: false })
        await cdp('Page.reload')
        await sleep(1500)
        await wait(`!!document.querySelector('[data-anchor="form.jobs/clean_up.py:7"]')`)
        await sleep(700)
      }
      // All of it fits: the list folds and opens (B) without a scrollbar on any frame. From the top, as a place that was scrolled to comes back with room below it.
      await ev(`document.querySelector('main.diff').scrollTop = 0`)
      await sleep(500)
      await fresh(1000)
      for (let i = 0; i < 2; i++) {
        await press('b', 'KeyB', 66, 'b')
        const over = await ev(`new Promise((done) => {
          const pane = document.querySelector('main.diff'), seen = []
          const look = () => (seen.push(pane.scrollHeight - pane.clientHeight), seen.length < 60 ? requestAnimationFrame(look) : done(seen))
          requestAnimationFrame(look)
        })`)
        assert.equal(over.join(' '), Array(60).fill(0).join(' '), 'a review that fits has no scrollbar after B')
      }
      for (const height of [960, 1000, 1100]) {
        await fresh(height)
        const { top } = await seen('kept += 1')
        await ev(`document.querySelector('[data-anchor="form.jobs/clean_up.py:7"]').click()`)
        await sleep(900)
        assert.equal((await seen('store.compact()')).changed, true)
        assert.ok(Math.abs((await seen('kept += 1')).top - top) <= 1, `the code above the row stood still at ${height}: ${top} ${(await seen('kept += 1')).top}`)
      }
      // The "+" dragged over a row: the page stays, and moves only for a box that would not be in view.
      for (const height of [1100, 640]) {
        await fresh(height)
        await finding('jobs/clean_up.py', 1) // the "+" needs one to ask about
        await wait("document.querySelector('.card')")
        await sleep(900)
        await ev(`document.querySelector('main.diff').scrollTop = 0`)
        await scrollTo('with store.lock()', 300)
        const [from, to] = [await seen('with store.lock()'), await seen('return freed')]
        const mouse = (type, x, y, buttons) => cdp('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: 1 })
        await mouse('mouseMoved', from.x + 20, from.y, 0)
        const [x, y] = await wait(`(() => { const b = document.querySelector('.editor.modified .gh-plus')?.getBoundingClientRect(); return b && Math.abs(b.top + b.height / 2 - ${from.y}) < 8 && [b.left + b.width / 2, b.top + b.height / 2] })()`)
        await mouse('mousePressed', x, y, 1)
        for (const part of [0.5, 1]) await mouse('mouseMoved', x, y + (to.y - y) * part, 1)
        await mouse('mouseReleased', x, to.y, 0)
        await box()
        assert.deepEqual(await ev("document.querySelector('.gh-compose .gh-where').textContent.match(/\\d+/g).map(Number)"), [3, 13])
        const { top, bottom } = await ev("(({ top, bottom }) => ({ top, bottom }))(document.querySelector('.gh-compose').getBoundingClientRect())")
        const { top: now } = await seen('with store.lock()')
        await capture(`drag-${height}`)
        assert.ok(top > 0 && bottom <= height, `the box is in view at ${height}: ${top} ${bottom}`)
        if (height === 1100) assert.ok(Math.abs(now - from.top) <= 1, `the first line stood still: ${from.top} ${now}`)
      }
    }
    console.log(`PASS formatting space ${name}`)
    process.exit(0)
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
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 })
    const group = (name) => `.ed-part:has(${anchor('settings.' + name)})`
    if (Number(process.env.W) === 320) await ev(`document.querySelector('${group('forms.fold')}').scrollIntoView({ block: 'nearest' })`)
    await checkMark(ev, group('forms.fold'))
    await capture('fold')
    assert.deepEqual(await ev(`(() => {
      const { backgroundColor, boxShadow } = getComputedStyle(document.activeElement.closest('.ed-part'))
      return [backgroundColor, boxShadow]
    })()`), ['rgba(0, 0, 0, 0)', 'none'], 'the group shown in the example has no fill or shadow')
    const fits = () => ev(`(() => { const w = document.querySelector('.keys-win'), b = w.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && [w, ...w.querySelectorAll('.cur-set, .cur-list, .cur-show, .ed-stage')].every((x) => x.scrollWidth <= x.clientWidth) })()`)
    assert.equal(await fits(), true, 'nothing is cut off')
    await moveMark(ev, anchor('settings.notes'))
    assert.equal((await stage())[0], 'notes')
    if (Number(process.env.W) === 320) await ev(`document.querySelector('${group('notes')}').scrollIntoView({ block: 'nearest' })`)
    await checkMark(ev, group('notes'))
    await capture('notes-preview')
    await ev(`document.querySelector('${anchor('settings.forms.fold')}').focus()`)
    // Against the sample: at 320 px the window scrolls.
    const at = () => ev(`document.querySelector('${anchor('settings.forms.fold')}').getBoundingClientRect().top - document.querySelector('.ed-stage').getBoundingClientRect().top`)
    const top = await at()
    // Without commas the block with one is a normal change, in the sample and in the code.
    const rows = await ev("document.querySelectorAll('.host .form-row').length")
    await real('[data-key="form.commas"]')
    assert.deepEqual(await stage(), ['forms.fold', 3, 5, 2])
    assert.ok(await ev("document.querySelectorAll('.host .form-row').length") < rows)
    assert.deepEqual(await stored(), [null, null, ['commas']], 'only what was changed is saved')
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
    await ev("document.documentElement.style.setProperty('--orca-foreground', '#b69aef')")
    await checkMark(ev, group('forms.hide'))
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }, { name: 'prefers-reduced-motion', value: 'reduce' }] })
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: false })
    await ev(`document.querySelector('${group('notes')}').scrollIntoView({ block: 'nearest' })`)
    await moveMark(ev, anchor('settings.notes'), true)
    await checkMark(ev, group('notes'), true)
    assert.ok(logs.every((x) => !/error|exception/i.test(x)), logs.join('\n'))
    console.log(`PASS formatting window ${name}`)
    process.exit(0)
  }

  if (kind === 'marks') {
    const row = '[data-anchor="form.src/send.ts:8"]'
    await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 1400, deviceScaleFactor: 1, mobile: false })
    await wait(`document.querySelector(${JSON.stringify(row)})?.ariaExpanded === "false"`)
    await answer()
    await seen('const RETRIES = 5')
    await scrollTo('const RETRIES = 5', 150)
    await wait(`${section('src/send.ts')}.querySelector('.line-delete-selectable')`)
    await capture('settled')
    const results = []
    for (let i = 0; i < 6; i++) {
      results.push(await ev(`new Promise((done) => {
        const file = ${section('src/send.ts')}, start = performance.now()
        let frames = 0, missing = 0, misplaced = 0
        const sample = (now) => {
          const pending = file.querySelector('.rediffing-forms')
          if ((!pending && frames) || now - start > 2000) return done({ frames, missing, misplaced, ms: Math.round(now - start) })
          if (!pending) return requestAnimationFrame(sample)
          const deleted = [...file.querySelectorAll('.line-delete-selectable .view-line')]
            .filter((line) => getComputedStyle(line).visibility === 'visible')
            .map((line) => line.textContent.replaceAll('\\u00a0', ' '))
          frames++
          if (!['RETRIES = 3', 'if (invoice.paid)'].every((text) => deleted.some((line) => line.includes(text)))) missing++
          if (deleted.some((line) => line.includes('render(invoice, { currency'))) misplaced++
          requestAnimationFrame(sample)
        }
        document.querySelector(${JSON.stringify(row)}).click()
        requestAnimationFrame(sample)
      })`))
      await wait(`document.querySelector(${JSON.stringify(row)})?.ariaExpanded === ${JSON.stringify(String(i % 2 === 0))}`)
    }
    console.log('FORM MARKS', JSON.stringify(results))
    assert.ok(results.every(({ frames, missing, misplaced }) => frames && !missing && !misplaced),
      'deleted lines above and below the formatting row keep their marks while its own changes are compared')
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
  // With commas off, nothing is left that needs a proof.
  if (kind === 'hide') await wait('window.__asked?.length')
  else await seen('currency: invoice.currency,')
  await sleep(700)

  if (kind === 'kinds') {
    // Commas are off: the call with a new trailing comma is a change like any other from the first draw on, the lines below it fold. In the
    // scenes with indentation off too, those are one as well, in colours.
    const indent = !process.env.FORMS.includes('indent')
    const call = () => ev(`!!document.querySelector('[data-anchor="form.src/send.ts:8"]')`)
    assert.equal(await call(), false)
    const before = await seen('export function schedule')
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

  // Not proven yet: a normal change. White space alone is hidden already.
  assert.equal((await seen('currency: invoice.currency,')).changed, true)
  assert.equal(await ev(`${turn('src/send.ts')}.textContent`), '26 formatting lines hidden')
  assert.deepEqual(await counts('src/send.ts'), ['+9', '−4'])
  // Read below the first of them: its old line goes above the screen's top, and the code stays.
  await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 500, deviceScaleFactor: 1, mobile: false })
  await scrollTo('daysLate(', 300) // below the headers at 320 px too
  const read = await seen('daysLate(')
  await answer()
  await wait(`${turn('src/send.ts')}?.textContent === '31 formatting lines hidden'`)
  await sleep(700)
  assert.ok(Math.abs((await seen('daysLate(')).top - read.top) <= 1, 'the code being read stood still when the proof came')
  await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 900, deviceScaleFactor: 1, mobile: false })
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(500)

  // The new lines stand as unchanged ones, the old ones and the counts are gone, and a real change stays.
  const hidden = async (is) => {
    assert.equal((await seen('currency: invoice.currency,')).changed, !is)
    assert.equal(await gone('render(invoice, { currency'), !is)
    assert.deepEqual(await counts('src/send.ts'), is ? ['+5', '−3'] : ['+22', '−17'])
  }
  /** The same in the list. Apart, as at 320 px reading it moves the code: before what scrolls anyway. */
  const inList = async (is) => assert.deepEqual(await listed('src/send.ts'), is ? ['+5', '−3'] : ['+22', '−17'])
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
  await inList(true)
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
  await wait(`${turn('src/send.ts')}?.textContent === '31 formatting lines shown'`)
  await sleep(500)
  await hidden(false)
  assert.equal(await ev(head), top)
  assert.equal(await ev(`document.activeElement === ${turn('src/send.ts')}`), true)
  assert.match(await ev(`${turn('src/labels.ts')}?.textContent ?? 'not near yet'`), /hidden|not near yet/)
  await history('locale: invoice.locale,')
  assert.deepEqual(...await ev('__of'), 'the same question')
  await inList(false)
  await sideways(true)
  await ev(`${turn('src/send.ts')}.click()`)
  await wait(`${turn('src/send.ts')}?.textContent === '31 formatting lines hidden'`)
  await sleep(500)
  await hidden(true)
  await inList(true)

  // A finding on one of them: that block is a normal change, the others stay hidden.
  const edit = (change) => ev(`(() => { const r = JSON.parse(window.__text); (${change})(r); window.__replace(JSON.stringify(r)) })()`)
  await edit(`(r) => r.findings.push({ id: 'f1', file: 'src/send.ts', line: 10, severity: 'warning', title: 'Wrong locale', message: 'Seeded.', thread: [] })`)
  await wait(`${turn('src/send.ts')}?.textContent === '26 formatting lines hidden'`)
  await sleep(700)
  assert.equal((await seen('currency: invoice.currency,')).changed, true)
  assert.equal(await gone('render(invoice, { currency'), true)
  await capture('finding')
  await edit('(r) => (r.findings = [])')
  await wait(`${turn('src/send.ts')}?.textContent === '31 formatting lines hidden'`)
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
    for (let i = 0; i < 2 && !(await ev(`${turn('src/send.ts')}?.textContent === '31 formatting lines hidden'`)); i++) { await ev(`${turn('src/send.ts')}.click()`); await sleep(600) }
    await wait(`${turn('src/send.ts')}?.textContent === '31 formatting lines hidden'`)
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
