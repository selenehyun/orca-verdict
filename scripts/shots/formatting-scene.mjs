// Changes of form only on the real screen (node scripts/shots/real.mjs off formatting unified|split formatting), answered by the real
// comparison (src/forms.mjs): invented code in the review `formatting`, with a reformatted call, a body indented for a new `if`, which stands beside it and shows, one with another
// indentation beside a real change, the same line under a changed condition and under an unchanged one, a file with nothing but formatting and a
// note on it, a query whose white space is text, and YAML. White space alone folds in all of them, without a proof.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { REVIEW_EXT } from '../../src/build.mjs'
import { sameForm } from '../../src/forms.mjs'
import ts from '../../vendor/typescript/typescript.cjs'

export async function scene({ ev, cdp, click, drag, sleep, OUT, name, logs }) {
  const { files } = JSON.parse(readFileSync(new URL(`./formatting${REVIEW_EXT}`, import.meta.url), 'utf8'))
  const wait = async (expr, tries = 80) => {
    for (let i = 0; i < tries; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(100)
    }
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => writeFileSync(join(OUT, `formatting-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (await ev('innerWidth < 600')) {
    await wait(`document.querySelector('section.file .view-line') &&
      (${process.argv[6] === 'again'} || // there the bind is held, and the look for an agent waits for it
        document.querySelector('[data-anchor="header.agent"]:not([aria-disabled="true"])') && !document.querySelector('.starting'))`)
    await ev(`document.querySelector('header .icon-btn[aria-expanded="true"]')?.click()`)
    await wait(`document.querySelector('header .icon-btn[aria-expanded="false"]')`)
  }
  /** Each row of a file: its text, and whether it lies whole in the file's box, on one line, open to a screen reader. */
  const rows = (path) => ev(`[...[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}').querySelectorAll('button.form-row')].filter((b) => b.checkVisibility({ visibilityProperty: true })).map((b) => {
    const at = b.getBoundingClientRect(), host = b.closest('.host').getBoundingClientRect()
    return [b.textContent, at.left >= host.left && at.right <= host.right && at.height >= 24 && !b.closest('[aria-hidden="true"]')]
  })`)
  const codeAt = (file) => `${file}.querySelector('.host').innerText.replaceAll('\\u00a0', ' ')`
  const code = (path) => ev(codeAt(`document.querySelector('section.file[aria-label="${path}"]')`))
  const box = (sel) => ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: b.left + Math.min(40, b.width / 2), y: b.top + b.height / 2, top: b.top } })()`)
  const call = '[data-anchor="form.src/send.ts:8"]', body = '[data-anchor="form.src/send.ts:28"]', twin = '[data-anchor="form.src/send.ts:46"]'

  // The same lines are asked about again when they are to be read elsewhere, though the file stays on screen; what gets no answer opens.
  if (process.argv[6] === 'again') {
    const why = `document.querySelector('${call} .form-why')?.textContent`
    const checking = () => wait(`${why}?.startsWith('Checking 4 changed lines')`)
    let done = 0
    const answered = async () => {
      for (let i = 0; i < 80 && (await ev(why)) !== 'Only line breaks, commas, semicolons changed'; i++) {
        for (const { now, spans } of (await ev('__asked.map((x) => x.input)')).slice(done)) {
          const { content } = files.find((f) => f.path === now.path)
          await ev(`__asked[${done++}].done(${JSON.stringify({ same: sameForm(() => ts, now.path, content.base, content.head, spans) })})`)
        }
        await sleep(100)
      }
      assert.equal(await ev(why), 'Only line breaks, commas, semicolons changed')
    }
    /** Changes the review, in one of the lines around the rows too when `line`. */
    const commit = (sha, line = false) => ev(`(() => {
      const r = JSON.parse(window.__text)
      r.repo.head = r.repo.headSha = '${sha}'.repeat(40)
      if (${line}) r.files[0].hunks[0].lines[0].text += ' '
      window.__replace(JSON.stringify(r))
    })()`)
    const asked = async (n) => { await wait(`__asked.length > ${n}`); await sleep(300) }
    // Orca tells where the tab's file is only once the review shows.
    await checking()
    await sleep(700)
    await ev(`__bind({ file: '/ws/sample/.orca/reviews/formatting${REVIEW_EXT}', workspacePath: '/ws/sample' })`)
    await answered()
    // Another commit, then other lines, each while the question before it has no answer yet.
    for (const [first, sha, line] of [['c', 'd', false], ['f', 'f', true]]) {
      const before = await ev('__asked.length')
      await commit(first)
      await asked(before)
      await commit(sha, line)
      await answered()
    }
    // The worker says nothing: the lines show.
    await ev(`{ const later = window.setTimeout; window.setTimeout = (f, ms, ...a) => later(f, ms === 40_000 ? 1500 : ms, ...a) }`)
    await commit('e')
    await checking()
    await wait(`!document.querySelector('${call}')`)
    assert.match(await code('src/send.ts'), /currency: invoice\.currency,/)
    assert.deepEqual(logs.filter((x) => x.startsWith('EXC')), [])
    console.log(`PASS formatting again ${name}`)
    process.exit(0)
  }

  const split = name.includes('split')
  const look = process.env.LOOK ?? 'lines'
  // There from the first draw, before anything is proven, so that nothing moves later.
  await wait(`document.querySelector('${call} .form-why')?.textContent.startsWith('Checking 4 changed lines')`)
  await wait('window.__asked?.length')
  await sleep(700)
  const before = await box(body)
  const paths = []
  const answer = async () => {
    for (const { now, spans } of (await ev('__asked.map((x) => x.input)')).slice(paths.length)) {
      const { content } = files.find((f) => f.path === now.path)
      await ev(`__asked[${paths.length}].done(${JSON.stringify({ same: sameForm(() => ts, now.path, content.base, content.head, spans) })})`)
      paths.push(now.path)
    }
  }
  if (split && look === 'lines' && !process.argv[6] && !process.env.TRACE) {
    await ev(`{
      const set = Element.prototype.setAttribute
      window.__restoreFormAttribute = () => { Element.prototype.setAttribute = set }
      Element.prototype.setAttribute = function (key, value) {
        if (key === 'data-anchor' && value === 'form.src/send.ts:8') {
          window.__formRowThrew = true
          throw new Error('fixture: formatting row failed')
        }
        return set.call(this, key, value)
      }
    }`)
    try {
      await answer()
      await wait(`window.__formRowThrew && !document.querySelector('${call}') && document.querySelector('${body} .form-why')?.textContent === 'Only indentation changed'`)
    } finally {
      await ev('window.__restoreFormAttribute()')
    }
    // The theme redraw leaves the file, layout and proof unchanged.
    await ev('window.__on.theme.forEach(fn => fn())')
  } else await answer()
  await wait(`document.querySelector('${call} .form-why')?.textContent === 'Only line breaks, commas, semicolons changed'`)
  await sleep(700)
  // The third one, further down, is there when the screen has room for it.
  assert.deepEqual((await rows('src/send.ts')).slice(0, 2), [[`${split ? '' : '−1'}+4Only line breaks, commas, semicolons changed`, true], [`${split ? '' : '−3'}+3Only indentation changed`, true]])
  assert.equal((await box(body)).top, before.top, 'the code stood still')
  assert.match(await code('src/send.ts'), /RETRIES = 5/, 'a real change shows')
  assert.match(await code('src/send.ts'), /if \(!invoice\.paid\)/)
  assert.match(await code('src/send.ts'), /daysLate/, 'so do lines beside a new condition')
  assert.match(await code('src/send.ts'), /'planned'/, 'and the three lines beside a real change')
  assert.doesNotMatch(await code('src/send.ts'), /dueDate|currency/)
  // Told without colours too: the name, the numbers, the signs.
  assert.equal(await ev(`document.querySelector('${call}').ariaLabel`), 'Removed lines: 1, added lines: 4. Only line breaks, commas, semicolons changed')
  const margin = await ev(`[...document.querySelectorAll('.host')].slice(0, 1).flatMap((host) => ['original', 'modified'].map((side) => [...host.querySelectorAll('.editor.' + side + ' .line-numbers')].map((x) => x.textContent).filter((x) => x.includes('–') || x === '8')))`)
  assert.deepEqual(margin.map((x) => x.sort()), [['23–25', '8'], ['28–30', '8–11']])
  await capture('folded')
  // The whole reason, and that the code does the same, as a tooltip for the keyboard too.
  await ev(`document.querySelector('.file-head .btn:last-of-type').focus()`)
  for (let i = 0; i < 12 && !(await ev(`document.activeElement.matches('${call}')`)); i++) { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await sleep(60) }
  await wait(`document.querySelector('[role="tooltip"]')?.textContent === 'Only line breaks, commas, semicolons changed. Folded because the code does the same. Press to open.'`)
  // The name has the reason, so the description doesn't repeat it, also while the tooltip is open.
  assert.deepEqual(await ev(`['aria-description', 'aria-describedby'].map((x) => document.querySelector('${call}').getAttribute(x))`), ['Folded because the code does the same. Press to open.', null])
  await capture('tooltip')
  await ev(`document.activeElement.blur()`)
  // Focus view folds the unchanged lines around the rows and never a row.
  const focusView = async () => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70, ...(type === 'keyDown' ? { text: 'f' } : {}) }); await sleep(900) }
  const height = async (px) => { await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: px, deviceScaleFactor: 1, mobile: false }); await sleep(300) }
  await height(1600) // room for all four rows, also at 320 px
  await focusView()
  assert.ok(await ev(`document.querySelectorAll('section.file .editor.modified .diff-hidden-lines').length > 0`), 'unchanged lines are folded')
  assert.deepEqual((await rows('src/send.ts')).map(([, whole]) => whole), [true, true, true, true])
  await capture('focus')
  await focusView()
  await height(900)
  await ev(`[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === 'src/labels.ts').scrollIntoView({ block: 'end', behavior: 'instant' })`)
  await wait(`document.querySelector('${twin}')?.textContent.endsWith('Only indentation changed')`)
  assert.equal(await ev(`!!document.querySelector('[data-anchor="form.src/send.ts:42"]')`), true, 'the same line under a changed condition too')
  await capture('twins')
  // A file is asked about once it is near the screen, and never for white space alone.
  await ev(`document.querySelector('main.diff').scrollTop = 1e6`)
  await wait('__asked.length === 2')
  await answer()
  await sleep(500)
  assert.deepEqual(paths.sort(), ['src/labels.ts', 'src/send.ts'], 'only files with such lines, once')
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(300)
  assert.deepEqual(await rows('src/labels.ts'), [[`${split ? '' : '−1'}+5Only line breaks, commas, semicolons, other formatting changed`, true]], 'lines with a note never fold')
  assert.match(await code('src/labels.ts'), /return labels\[state\];/)
  assert.deepEqual(await rows('src/query.ts'), [[`${split ? '' : '−2'}+2Only indentation changed`, true]], 'white space inside a text folds')
  assert.deepEqual(await rows('config/mail.yaml'), [[`${split ? '' : '−1'}+1Only indentation changed`, true]], 'so it does in YAML')
  assert.deepEqual(await ev(`[...document.querySelectorAll('.file-head')].map((x) => x.querySelector('.file-status')?.textContent ?? '')`), ['', ...Array(3).fill('Only formatting changes')])
  assert.equal(await ev(`document.querySelector('.file-head .file-status').title`), 'Only line breaks, commas, semicolons, quotes changed')
  const counts = files.map((f) => ['add', 'del'].map((type) => f.hunks.flatMap((h) => h.lines).filter((l) => l.type === type).length))
  assert.deepEqual(await ev(`[...document.querySelectorAll('.file-head')].map((x) => [Number(x.querySelector('.plus').textContent.slice(1)), Number(x.querySelector('.minus').textContent.slice(1))])`), counts, 'the counts stay')

  const expanded = (sel, value) => wait(`document.querySelector(${JSON.stringify(sel)})?.ariaExpanded === "${value}"`)
  const painted = `(() => {
    const root = document.querySelector(${JSON.stringify(call)}).closest('.host')
    const lines = [...root.querySelectorAll('.editor .view-line')]
      .sort((a, b) => a.closest('.editor').classList.contains('modified') - b.closest('.editor').classList.contains('modified')
        || a.getBoundingClientRect().top - b.getBoundingClientRect().top)
    return lines.flatMap((line) => {
      const rect = line.getBoundingClientRect()
      if (!rect.width || !line.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return []
      const ed = line.closest('.editor')
      const at = (sel) => [...ed.querySelectorAll(sel)].find((x) => Math.abs(x.getBoundingClientRect().top - rect.top) < 1)
      const change = line.closest('.line-delete') ?? at('.view-overlays :is(.line-delete, .line-insert)')
      const visibleChange = change?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && change
      return [[visibleChange && visibleChange.classList.contains('line-delete') ? 'removed' : visibleChange ? 'added' : 'context',
        at('.margin .line-numbers')?.textContent ?? '', line.textContent.replaceAll(String.fromCharCode(160), ' ').trim()]]
    })
  })()`
  const contextOnly = new Set(files[0].hunks.flatMap((h) => h.lines.filter((l) => l.type === 'ctx').map((l) => l.text.trim())))
  for (const { lines } of files[0].hunks) for (const l of lines) if (l.type !== 'ctx') contextOnly.delete(l.text.trim())
  const beforeToggle = () => ev(`(() => {
    window.__formFramesDone = new Promise((done) => {
      document.querySelector(${JSON.stringify(call)}).addEventListener('pointerdown', () => {
        const start = performance.now(), frames = []
        const frame = () => {
          frames.push(${painted})
          if (performance.now() - start < 400) requestAnimationFrame(frame)
          else done(frames)
        }
        requestAnimationFrame(frame)
      }, { once: true, capture: true })
    })
    return true
  })()`)
  const checkFrames = async () => {
    const frames = await ev('window.__formFramesDone')
    for (const lines of frames) assert.deepEqual(lines.filter(([kind, , text]) => kind !== 'context' && contextOnly.has(text)), [],
      'an unchanged line never looks removed or added during a frame')
  }
  const folded = await ev(painted)
  const at = await box(call)
  await beforeToggle()
  await click(at.x, at.y)
  await expanded(call, true)
  await wait(`[...document.querySelectorAll('.editor.modified .${split ? 'view-lines' : 'line-delete'} .view-line')].some((line) => line.textContent.includes(${JSON.stringify(split ? 'currency:' : 'locale:')}))`)
  await checkFrames()
  await wait("!document.querySelector('.rediffing-forms')")
  assert.equal((await box(call)).top, at.top)
  assert.match(await code("src/send.ts"), /currency: invoice\.currency,/)
  await capture("opened")
  await beforeToggle()
  await click(at.x, at.y)
  await expanded(call, false)
  await checkFrames()
  await wait("!document.querySelector('.rediffing-forms')")
  assert.deepEqual(await ev(painted), folded, 'the settled kind, number and text match before opening')
  if (!split && await ev("innerWidth >= 600")) {
    const sample = await ev(`(async () => {
      const { editor } = await import("/vendor/monaco/monaco.js")
      const diff = editor.getDiffEditors().find(ed => ed.getContainerDomNode().closest('section[aria-label="src/send.ts"]'))
      const original = diff.getOriginalEditor(), model = original.getModel()
      await editor.colorize("", model.getLanguageId(), {})
      const change = original.changeViewZones
      const later = window.setTimeout, cancel = window.clearTimeout
      const alignments = new Map()
      let repainted = false
      original.changeViewZones = function (update) {
        repainted = true
        // Late alignment runs after the frame's render callbacks, with no time to draw a second time.
        window.setTimeout = (fn, delay, ...args) => {
          if (delay !== 0) return later(fn, delay, ...args)
          const frame = requestAnimationFrame(() => fn(...args))
          const id = later(() => {}, 0)
          alignments.set(id, frame)
          return id
        }
        try { return change.call(this, update) }
        finally { window.setTimeout = later }
      }
      window.clearTimeout = (id) => {
        if (alignments.has(id)) cancelAnimationFrame(alignments.get(id))
        cancel(id)
      }
      const { port1, port2 } = new MessageChannel()
      try {
        model.tokenization.resetTokenization()
        model.tokenization.forceTokenization(model.getLineCount())
        await Promise.resolve()
        // This task reads the frame after all its render callbacks have run.
        await new Promise(resolve => {
          port1.onmessage = resolve
          requestAnimationFrame(() => port2.postMessage(0))
        })
        const removed = [...diff.getModifiedEditor().getDomNode().querySelectorAll(".line-delete .view-line")]
          .filter(line => line.getBoundingClientRect().width && line.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
          .map(line => line.textContent.replaceAll(String.fromCharCode(160), " ").trim())
        return { repainted, removed }
      } finally {
        port1.close()
        port2.close()
        for (const id of alignments.keys()) window.clearTimeout(id)
        window.clearTimeout = cancel
        original.changeViewZones = change
      }
    })()`)
    assert.deepEqual(sample, { repainted: true, removed: ["const RETRIES = 3", "return early", "if (invoice.paid) {"] },
      "the first frame after retokenizing still shows all deleted lines")
  }
  assert.equal((await box(call)).top, at.top)
  assert.doesNotMatch(await code("src/send.ts"), /currency: invoice\.currency,/)
  await sleep(300)
  await ev(`document.querySelector(${JSON.stringify(body)}).focus({ preventScroll: true })`)
  assert.equal(await ev(`document.activeElement.matches(${JSON.stringify(body)})`), true)
  const keyboardTop = (await box(body)).top
  for (const [key, keyCode, state] of [["Enter", 13, true], [" ", 32, false]]) {
    await ev(`(() => {
      const selector = ${JSON.stringify(body)}
      const host = document.querySelector(selector).closest('.host')
      window.__formReady = undefined
      const drawn = new MutationObserver((changes) => {
        if (host.classList.contains('rediffing-forms') || !changes.some((change) => change.oldValue?.split(' ').includes('rediffing-forms'))) return
        drawn.disconnect()
        window.__formReady = { top: document.querySelector(selector).getBoundingClientRect().top }
      })
      drawn.observe(host, { attributeFilter: ['class'], attributeOldValue: true })
    })()`)
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code: keyCode === 13 ? 'Enter' : 'Space', windowsVirtualKeyCode: keyCode, ...(type === 'keyDown' ? { text: keyCode === 13 ? '\r' : ' ' } : {}) })
    await expanded(body, state)
    await wait("!document.querySelector('.rediffing-forms')")
    assert.equal((await wait('window.__formReady')).top, keyboardTop, 'the row is in place when comparison markers return')
    assert.equal((await box(body)).top, keyboardTop)
    assert.equal(await ev(`document.activeElement.matches(${JSON.stringify(body)})`), true)
  }
  await capture("refolded")

  // send.ts also deletes "return early", well below the formatting row. Finish opening
  // while the tab has no frames, then load a new commit whose worker never answers.
  assert.ok((await ev(painted)).some(([kind, , text]) => kind === 'removed' && text === 'return early'))
  const file = '.file[aria-label="src/send.ts"]'
  await ev(`(() => {
    const post = Worker.prototype.postMessage
    const raf = window.requestAnimationFrame
    const frames = []
    window.__heldFormDiffs = 0
    window.__formDiffReply = false
    window.__resumeFormDiffs = () => { Worker.prototype.postMessage = post }
    window.__resumeFormFrames = () => {
      delete document.visibilityState
      window.requestAnimationFrame = raf
      for (const frame of frames) raf(frame)
    }
    Worker.prototype.postMessage = function (message, ...rest) {
      if (message.method === '$computeDiff' && message.args[0].includes('src/send.ts')) {
        if (window.__holdNewCommit) { window.__heldFormDiffs++; return }
        const received = ({ data }) => {
          if (data.seq !== message.req) return
          this.removeEventListener('message', received)
          window.__formDiffReply = true
        }
        this.addEventListener('message', received)
      }
      return post.call(this, message, ...rest)
    }
    document.querySelector(${JSON.stringify(call)}).click()
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    window.requestAnimationFrame = (frame) => frames.push(frame)
  })()`)
  await expanded(call, true)
  await wait('window.__formDiffReply')
  await sleep(3600)
  await ev(`(() => {
    window.__holdNewCommit = true
    const r = JSON.parse(window.__text)
    const file = r.files.find(f => f.path === 'src/send.ts')
    file.content.head = file.content.head.replace('const RETRIES = 5', 'const RETRIES = 6')
    for (const hunk of file.hunks) for (const line of hunk.lines) line.text = line.text.replace('const RETRIES = 5', 'const RETRIES = 6')
    window.__handlers['review.reload'] = async () => ({ text: JSON.stringify(r) })
    window.__pon['review.reloadDisk'].forEach(fn => fn({}))
  })()`)
  await wait('window.__heldFormDiffs > 0')
  await ev('window.__resumeFormFrames()')
  const failed = `document.querySelector(${JSON.stringify(file)}).querySelector('[role="alert"] .link')`
  await wait(`${failed}?.checkVisibility()`, 175)
  assert.equal(await ev('window.__heldFormDiffs'), 2, 'one automatic retry')
  assert.ok(await ev(`${failed}.closest('[role="alert"]').getBoundingClientRect().bottom <= document.querySelector(${JSON.stringify(file + ' .host')}).getBoundingClientRect().top`),
    'the file alert does not cover the code')
  await ev(`window.__resumeFormDiffs(); ${failed}.focus(); ${failed}.click()`)
  assert.equal(await ev(`document.activeElement.matches(${JSON.stringify(file + ' .file-head .name')})`), true)
  await wait("!document.querySelector('.rediffing-forms')")
  // The retry focuses the file head. Give the deleted line below it room to paint.
  await height(1200)
  await wait(`${painted}.some(([kind, , text]) => kind === 'removed' && text === 'return early')`)
  await height(900)
  if (await ev(`document.querySelector(${JSON.stringify(call)}).ariaExpanded`) === 'true') {
    await ev(`document.querySelector(${JSON.stringify(call)}).click()`)
    await expanded(call, false)
    await wait("!document.querySelector('.rediffing-forms')")
  }
  // The rest of the scene expects the original seeded commit.
  await ev(`window.__handlers['review.reload'] = async () => ({ text: ${JSON.stringify(JSON.stringify(JSON.parse(readFileSync(new URL(`./formatting${REVIEW_EXT}`, import.meta.url), 'utf8'))))} });
    window.__pon['review.reloadDisk'].forEach(fn => fn({}))`)
  await wait(`document.querySelector(${JSON.stringify(file)}).innerText.includes('RETRIES\\u00a0=\\u00a05')`)

  {
    // Start with a long, previewable file. The next commit changes a word, never its length.
    const originalReview = await ev('window.__text')
    const long = '.file[aria-label="notes.md"]'
    const inFile = (sel) => `document.querySelector(${JSON.stringify(long + ' ' + sel)})`
    const tail = Array.from({ length: 160 }, (_, i) => `Reading tail ${i + 1}`)
    const before = ['# Notes', '', ...tail, 'Release pending']
    const after = ['# Notes', '', ...tail, 'Release ready']
    const review = JSON.parse(originalReview)
    review.files = [{ path: 'notes.md', status: 'modified', content: { base: before.join('\n') + '\n', head: after.join('\n') + '\n' },
      hunks: [{ header: '@@ -1,163 +1,163 @@', lines: [
        ...before.slice(0, -1).map((text, i) => ({ type: 'ctx', oldNo: i + 1, newNo: i + 1, text })),
        { type: 'del', oldNo: 163, text: before.at(-1) }, { type: 'add', newNo: 163, text: after.at(-1) },
      ] }] }]
    await ev(`window.__replace(${JSON.stringify(JSON.stringify(review))})`)
    const track = inFile('.track'), title = inFile('.file-head .name')
    await wait(title)
    await ev(`if (${track}.hidden) ${title}.click()`)
    const row = `[...${track}.querySelectorAll('.editor.modified .view-line')].find(x => x.textContent.replaceAll(String.fromCharCode(160), ' ') === 'Reading tail 147')`
    await wait(`(() => {
      const diff = document.querySelector('main.diff'), at = ${row}
      const by = at ? at.getBoundingClientRect().bottom - diff.getBoundingClientRect().bottom + 80 : 300
      if (Math.abs(by) > 2) diff.scrollTop += by
      return !!at && Math.abs(by) <= 2
    })()`)
    await ev(`(() => {
      const post = Worker.prototype.postMessage
      window.__restoreLongDiff = () => { Worker.prototype.postMessage = post }
      Worker.prototype.postMessage = function (message, ...rest) {
        if (message.method !== '$computeDiff' || !message.args[0].endsWith('/notes.md')) post.call(this, message, ...rest)
      }
      const r = JSON.parse(window.__text), f = r.files[0]
      f.content.head = f.content.head.replace('Release ready', 'Release confirmed')
      f.hunks[0].lines.at(-1).text = 'Release confirmed'
      window.__replace(JSON.stringify(r))
    })()`)
    const y = await wait(`${row}?.getBoundingClientRect().top`)
    const note = inFile('[role="alert"]'), retry = inFile('[role="alert"] .link')
    await wait(`${retry}?.checkVisibility()`, 175)
    await sleep(50) // The code follows the taller header in the page's next frame, which a record's clock has still to run.
    assert.ok(await ev(`[${note}, ${retry}].every(el => {
      const main = document.querySelector('main.diff').getBoundingClientRect(), r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && r.top >= main.top && r.bottom <= main.bottom && r.left >= main.left && r.right <= main.right
    })`), 'the alert and retry stay in view near the end of a long file')
    assert.equal(await ev(`${row}?.getBoundingClientRect().top`), y, 'the code being read does not move when the alert appears')
    await ev(`${title}.click()`)
    assert.equal(await ev(`${retry}?.checkVisibility()`), false, 'no alert for a folded file')
    await ev(`${title}.click()`)
    assert.equal(await ev(`${retry}?.checkVisibility()`), true, 'the unfolded file shows the alert again')
    await ev(`${inFile('[data-anchor="file-view:preview:notes.md"]')}.click()`)
    await wait(`${inFile('.file-preview h1')}?.textContent === 'Notes'`)
    assert.equal(await ev(`${retry}?.checkVisibility()`), false, 'no alert in the Markdown preview')
    await ev(`${inFile('[data-anchor="file-view:code:notes.md"]')}.click()`)
    assert.equal(await ev(`${retry}?.checkVisibility()`), true, 'returning to code shows the same alert')
    await ev(`(async () => {
      const { editor } = await import('/vendor/monaco/monaco.js')
      const diff = editor.getDiffEditors().find(ed => ${inFile('.host')}.contains(ed.getModifiedEditor().getDomNode()))
      const { original, modified } = diff.getModel()
      const view = diff._diffModel.get()
      const provider = view._diffProvider.get().diffProvider
      window.__lateComparison = () => provider.computeDiff(original, modified, {}, view._cancellationTokenSource.token)
      const head = ${inFile('.file-head')}
      window.__removedHeadDraws = 0
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches('.name') || node.querySelector('.name'))) window.__removedHeadDraws++
        }
      }).observe(head, { childList: true })
      window.__restoreLongDiff()
      window.__replace(${JSON.stringify(originalReview)})
    })()`)
    await wait(`!${inFile('.file-head')}`)
    assert.equal(await ev('window.__removedHeadDraws'), 0, 'removing a warned file does not mount its title again')
    assert.deepEqual(await ev('window.__lateComparison().then(result => result.changes)'), [], 'a late comparison skips the disposed pair')
    await ev('delete window.__lateComparison')
    await wait(`document.querySelector(${JSON.stringify(call)})`)
  }

  // Editor settings: as they are shows every line, on again folds them all, also what was opened.
  const choose = async (anchor) => { await ev(`document.querySelector('[data-anchor="${anchor}"]').click()`); await sleep(500) }
  const flip = async (to) => {
    if (to !== 'off') await choose('settings.forms.fold')
    await choose(`settings.forms.${to}`)
  }
  const openSettings = () => choose('editorSet.open')
  const closeSettings = async () => { await ev(`document.querySelector('[data-key="editor-set.close"]').click()`); await sleep(300) }
  await openSettings()
  await wait(`document.querySelector('[data-anchor="settings.forms.lines"]')?.ariaChecked === 'true'`)
  await capture('settings')
  // The code below the rows stays where it is on screen, here right under the file's header, with a row above it.
  const low = `(() => { const l = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.includes('limit')); return Math.round(l.getBoundingClientRect().top) })()`
  await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 420, deviceScaleFactor: 1, mobile: false })
  await sleep(300)
  await ev(`(() => { const d = document.querySelector('main.diff'), l = ${low}; d.scrollTop += l - d.getBoundingClientRect().top - [...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === 'src/query.ts').querySelector('.file-head').offsetHeight - 2 })()`)
  await sleep(700)
  const still = await ev(low)
  await flip('off')
  assert.equal(await ev(low), still, 'the code below stood still')
  assert.equal(await ev(`document.querySelectorAll('.form-row').length`), 0)
  // Monaco draws the lines near the viewport in the next frame: read after that one is painted.
  assert.match(await ev(`(async () => {
    const { port1, port2 } = new MessageChannel()
    const file = document.querySelector('section.file[aria-label="src/labels.ts"]')
    file.scrollIntoView({ behavior: 'instant' })
    await new Promise((done) => { port1.onmessage = done; requestAnimationFrame(() => port2.postMessage(0)) })
    return ${codeAt('file')}
  })()`), /paid: "Paid"/)
  await flip('lines')
  assert.equal((await rows('src/labels.ts')).length, 1)
  // The other look: the first line of the code, on each side in Split, as it stands in the text, with its colours.
  if (look === 'code') {
    await flip('code')
    await ev(`document.querySelector('main.diff').scrollTop = 0`)
    await sleep(300)
    await closeSettings()
    await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 900, deviceScaleFactor: 1, mobile: false })
    await sleep(700)
    assert.deepEqual((await rows('src/send.ts')).slice(0, 2), [['  const body = render(invoice, {4 lines · Only line breaks, commas, semicolons changed', true], ['  const due = dueDate(invoice)3 lines · Only indentation changed', true]])
    assert.equal(await ev(`document.querySelector('${body}').getAttribute('aria-description')`), 'Removed lines: 3, added lines: 3. Folded because only white space changed. Press to open.')
    if (split) assert.deepEqual(await ev(`[...document.querySelectorAll('.editor.original .form-row')].slice(0, 2).map((x) => x.textContent)`), ['  const body = render(invoice, { currency: invoice.currency, locale: invoice.locale })', '    const due = dueDate(invoice)'])
    const [indent, ...same] = await ev(`(() => {
      const row = document.querySelector('${body}'), word = [...row.querySelectorAll('code [class^="mtk"]')].find((x) => x.textContent.includes('const'))
      const line = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes('queue(invoice.email, text, early)')).querySelector('span span')
      const style = getComputedStyle(row.querySelector('code')), beside = getComputedStyle(line)
      return [word.getBoundingClientRect().left - line.getBoundingClientRect().left, style.fontSize === beside.fontSize, style.fontFamily === beside.fontFamily, getComputedStyle(word).color !== style.color]
    })()`)
    assert.ok(Math.abs(indent - 2 * 7.83) < 1, `two letters in, as the code around: ${indent}`)
    assert.deepEqual(same, [true, true, true])
    assert.equal(await ev(`getComputedStyle(document.querySelector('.form-row code.more')).marginTop`), '2px', 'the code of several lines stands where it did')
    await capture('code')
    await openSettings()
  }

  // A selection over a row, by drag or by key, opens it and goes on over the code in it. The end that was moved stays where it is.
  await closeSettings()
  await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 900, deviceScaleFactor: 1, mobile: false })
  const point = (text, end = false, side = 'modified', visible = false) => wait(`(() => {
    const l = [...document.querySelectorAll('.editor.${side} .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}) && x.checkVisibility())
    if (!l) return
    const spans = [...l.querySelectorAll('span span')].map((x) => x.getBoundingClientRect())
    const x = ${end} ? Math.min(spans.at(-1).right, innerWidth - 24) : Math.max(spans[0].left + 1, l.closest('.editor-scrollable').getBoundingClientRect().left + 1)
    const y = spans[0].top + spans[0].height / 2
    return (!${visible} || document.elementFromPoint(x, y)?.closest('.view-line') === l) && [x, y]
  })()`)
  const refold = async () => {
    await openSettings()
    await wait(`document.querySelector('[data-anchor="settings.forms.off"]')`)
    await flip('off')
    await flip(look)
    await closeSettings()
    await ev(`document.querySelector('main.diff').scrollTop = 0`)
    await wait(`document.querySelector('${call}')`)
    await sleep(400)
  }
  /** The editor draws a scroll of the page one frame later: until then its lines are measured where they no longer are. */
  const drawn = () => ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))')
  const press = async (key, code, windowsVirtualKeyCode, modifiers = 0) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers }) }
  const asked = async (from, to) => {
    await wait(`[...document.querySelectorAll('.gh-compose .gh-where')].some((x) => /\\b${from}\\b.*\\b${to}\\b/.test(x.textContent))`)
    await wait(`document.activeElement.closest('.gh-compose textarea')`)
    await sleep(400)
    await press('Escape', 'Escape', 27)
    await wait(`!document.querySelector('.gh-compose')`)
  }
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await wait(`document.querySelector('${call}')`)
  await sleep(500)
  const below = await point('const sent', true)
  const select = async () => drag(await point('export async function send'), below)
  // Keep the priming click and the drag on the same clock as when played without the recorder.
  await (cdp.together?.('select across the folded row', select) ?? select())
  await expanded(call, true)
  await wait(`document.querySelector('.gh-sel button[aria-keyshortcuts="?"]')?.checkVisibility()`)
  await sleep(700)
  assert.ok(Math.abs((await point('const sent', true))[1] - below[1]) <= 1, 'the line under the pointer stood still')
  assert.equal(await ev(`document.querySelector('.gh-sel-why')`), null)
  await capture('selected')
  // With the cursor on, it explains the selection: the code goes to it, once, and never the row.
  if (process.argv[2] === 'active') {
    await sleep(1500)
    const code = files[0].content.head.split('\n').slice(6, 12).join('\n')
    assert.deepEqual(await ev(`__log.filter((x) => x.plan === 'select').map((x) => x.sel.text)`), [code])
    console.log(`PASS formatting explain ${name}`)
    process.exit(0)
  }
  await ev(`document.querySelector('.gh-sel button[aria-keyshortcuts="?"]').click()`)
  await asked(7, 12)
  await refold()
  await click(...await point('export async function send'))
  await press('Home', 'Home', 36)
  const stood = (await point('const sent'))[1]
  for (let i = 0; i < 3; i++) { await press('ArrowDown', 'ArrowDown', 40, 8); await sleep(30) }
  await expanded(call, true)
  await wait(`document.querySelector('.gh-sel button[aria-keyshortcuts="?"]')?.checkVisibility()`)
  await sleep(700)
  assert.ok(Math.abs((await point('const sent'))[1] - stood) <= 1, 'the line stood still under quick keys')
  await press('?', 'Slash', 191, 8)
  await asked(7, 12)
  // At an edge of the screen the page follows the caret instead, on each side.
  // The removed lines of the opened row can come after the last key (late): the page follows once more, unless it was scrolled since.
  await ev(`(() => {
    const post = Worker.prototype.postMessage, held = []
    window.__late = (on) => { window.__holdDiffs = on; if (!on) for (const send of held.splice(0)) send() }
    Worker.prototype.postMessage = function (message, ...rest) {
      if (window.__holdDiffs && message.method === '$computeDiff') held.push(() => post.call(this, message, ...rest))
      else post.call(this, message, ...rest)
    }
  })()`)
  const edges = (name.includes('split') ? ['modified', 'original'] : ['modified']).flatMap((side) => [[side, 'ArrowDown', 40], [side, 'ArrowUp', 38]])
  for (const [side, key, code, late] of [...edges, ...edges.map((x) => [...x, 'late']), ['modified', 'ArrowDown', 40, 'late, scrolled']]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 900, deviceScaleFactor: 1, mobile: false })
    await refold()
    await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 420, deviceScaleFactor: 1, mobile: false })
    await sleep(300)
    await ev(`(() => {
      const d = document.querySelector('main.diff'), box = d.getBoundingClientRect(), row = document.querySelector('${body}').getBoundingClientRect()
      d.scrollTop += ${key === 'ArrowDown'} ? row.top - Math.min(box.bottom, innerHeight) + 50 : row.bottom - box.top - document.querySelector('.file-head').offsetHeight - 50
    })()`)
    await drawn()
    await click(...await point(key === 'ArrowDown' ? 'export function schedule' : 'queue(invoice.email, text, early)', false, side, true))
    if (late) await ev('__late(true)')
    for (let i = 0; i < 4; i++) { await press(key, key, code, 8); await sleep(35) }
    await expanded(body, true)
    if (late) await sleep(300)
    const scrolled = late?.endsWith('scrolled') && await ev(`(() => { const d = document.querySelector('main.diff'); d.scrollTop -= 60; return d.scrollTop })()`)
    if (late) await ev('__late(false)')
    await sleep(900)
    if (scrolled) {
      assert.equal(await ev(`document.querySelector('main.diff').scrollTop`), scrolled, 'late removed lines do not take back a scroll')
      continue
    }
    assert.ok(await ev(`(() => {
      const d = document.querySelector('main.diff').getBoundingClientRect(), caret = document.querySelector('.editor.${side} .cursors-layer .cursor').getBoundingClientRect()
      return caret.height > 0 && caret.top >= d.top - 1 && caret.bottom <= Math.min(d.bottom, innerHeight) + 1 // the page scrolls by a rounded height
    })()`), `the caret is in view after ${key} past the edge, ${side} side${late ? ', removed lines late' : ''}`)
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 900, deviceScaleFactor: 1, mobile: false })
  // Select all opens the rows above the screen as well, and scrolls nothing.
  await refold()
  await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 420, deviceScaleFactor: 1, mobile: false })
  await sleep(300)
  await ev(`(() => { const d = document.querySelector('main.diff'); d.scrollTop += document.querySelector('${body}').getBoundingClientRect().bottom - d.getBoundingClientRect().top })()`)
  await drawn()
  await click(...await point("log('close'", false, 'modified', true))
  await sleep(300)
  const read = (await point("log('close'"))[1]
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: process.platform === 'darwin' ? 4 : 2, commands: type === 'keyDown' ? ['selectAll'] : [] })
  await expanded(body, true)
  await sleep(900)
  assert.ok(Math.abs((await point("log('close'"))[1] - read) <= 1, 'the code being read stood still under select all')
  await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 900, deviceScaleFactor: 1, mobile: false })
  // A row for one line, which leaves the selection as it was, and in Split a row that is one line on the old side.
  await refold()
  await ev(`[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === 'src/labels.ts').scrollIntoView({ block: 'end', behavior: 'instant' })`)
  await wait(`document.querySelector('${twin}')`)
  await sleep(400)
  await drag(await point("log('test'"), [...await point("log('test'")].map((x, i) => x + (i && 40)))
  await expanded(twin, true)
  await wait(`document.querySelector('.gh-sel button[aria-keyshortcuts="?"]')?.checkVisibility()`)
  await ev(`document.querySelector('.gh-sel button[aria-keyshortcuts="?"]').click()`)
  await asked(45, 46)
  if (name.includes('split')) {
    await refold()
    await drag(await point('export async function send', false, 'original'), await point('const sent', true, 'original'))
    await expanded(call, true)
    await wait(`document.querySelector('.editor.original .gh-sel button[aria-keyshortcuts="?"]')?.checkVisibility()`)
    await capture('selected-old')
    await press('?', 'Slash', 191, 8)
    await asked(7, 9)
  }

  // Going to a definition that is in a row opens it.
  await ev(`window.__handlers['symbols.find'] = async () => ({ state: 'found', places: [{ path: 'src/labels.ts', line: 3, col: 3, name: 'open', text: 'open: "Open",' }] })`)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(500)
  const word = await ev(`(() => { const l = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.includes('RETRIES') && !x.closest('.line-delete')); const n = [...l.querySelectorAll('span span')].find((x) => x.textContent.includes('RETRIES')).getBoundingClientRect(); return { x: n.left + 20, y: n.top + n.height / 2 } })()`)
  await click(word.x, word.y)
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'F12', code: 'F12', windowsVirtualKeyCode: 123 })
  await wait(`[...document.querySelectorAll('.form-row[aria-expanded="true"]')].some((x) => x.closest('section.file').ariaLabel === 'src/labels.ts')`)
  await wait(`[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === 'src/labels.ts').innerText.replaceAll('\\u00a0', ' ').includes('open: "Open",')`)

  // A row above that opens meanwhile moves the lines: closing a history or a box goes back to its own line, and Shift goes on from the one before.
  const openAbove = async () => {
    const at = await box(call)
    await click(at.x, at.y)
    await expanded(call, true)
    await sleep(700)
  }
  const close = async (sel, inside) => {
    await ev(`document.querySelector('${sel} ${inside}').focus({ preventScroll: true })`)
    await press('Escape', 'Escape', 27)
    await wait(`!document.querySelector('${sel}')`)
    await sleep(400)
  }
  const history = async () => {
    await press('t', 'KeyT', 84)
    await wait("document.querySelector('.line-history button')")
    await sleep(400)
  }
  /** The lines the box that just opened is about. */
  const about = async () => {
    await wait("document.activeElement.closest('.gh-compose textarea')")
    await sleep(400)
    return ev("document.querySelector('.gh-compose .gh-where').textContent.match(/\\d+/g).map(Number)")
  }
  const plus = async (text, modifiers = 0) => {
    const [x, y] = await point(text)
    const mouse = (type, x, y, buttons) => cdp('Input.dispatchMouseEvent', { type, x, y, modifiers, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: 1 })
    await mouse('mouseMoved', x + 20, y, 0)
    const [left, top] = await wait(`(() => { const b = document.querySelector('.editor.modified .gh-plus')?.getBoundingClientRect(); return b && Math.abs(b.top + b.height / 2 - ${y}) < 8 && [b.left + b.width / 2, b.top + b.height / 2] })()`)
    await mouse('mousePressed', left, top, 1)
    await mouse('mouseReleased', left, top, 0)
    return about()
  }
  const were = {}
  await ev("window.__of = []; window.__handlers['history.find'] = async (input) => (__of.push(input.line), { rows: [] })")
  await refold()
  await click(...await point('const sent'))
  await history()
  await openAbove()
  await close('.line-history', 'button')
  await history()
  await close('.line-history', 'button')
  were.history = await ev('__of') // as the base numbers it
  // Without a pull request a box needs a finding to ask about.
  await ev(`(() => { const r = JSON.parse(window.__text); r.findings.push({ id: 'late', file: 'src/query.ts', line: 2, severity: 'warning', title: 'No index', message: 'This reads the whole table.', thread: [] }); window.__replace(JSON.stringify(r)) })()`)
  await wait("document.querySelector('.card')")
  await sleep(700)
  await refold()
  await click(...await point('const sent'))
  for (const [key, code] of [['ArrowDown', 40], ['ArrowUp', 38]]) await press(key, key, code)
  await press('c', 'KeyC', 67)
  were.box = await about()
  await openAbove()
  await close('.gh-compose', 'textarea')
  await press('c', 'KeyC', 67)
  were.again = await about()
  await close('.gh-compose', 'textarea')
  await refold()
  await plus('const sent')
  await close('.gh-compose', 'textarea')
  await openAbove()
  were.shift = await plus("log('sent'", 8)
  await close('.gh-compose', 'textarea')
  assert.deepEqual(were, { history: [9, 9], box: [12], again: [12], shift: [12, 13] })
  // A new commit moves the box with its code: closing it goes to where that is now, here from line 31, which is in a row then, to 32.
  await refold()
  await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 640, deviceScaleFactor: 1, mobile: false })
  /** Down to a line, which is drawn only near the screen, and a press on it. */
  const goTo = async (text) => {
    await wait(`(() => {
      const l = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes('${text}') && x.checkVisibility())
      document.querySelector('main.diff').scrollTop += l ? l.getBoundingClientRect().top - 300 : 100
      return !!l
    })()`)
    await sleep(400)
    await click(...await point(text))
  }
  await goTo('export function schedule')
  for (let i = 0; i < 2; i++) await press('ArrowDown', 'ArrowDown', 40)
  await press('c', 'KeyC', 67)
  assert.deepEqual(await about(), [31])
  /** A new commit with these lines more, from line `no` on, and without the line `gone`. */
  const commit = (sha, no, texts, gone = 1e6) => ev(`(() => {
    const r = JSON.parse(window.__text), file = r.files.find((f) => f.path === 'src/send.ts'), { lines } = file.hunks[0]
    for (const l of lines) if (l.newNo >= ${no}) l.newNo += ${texts.length}
    lines.splice(lines.findIndex((l) => l.newNo === ${no - 1}) + 1, 0, ...${JSON.stringify(texts.map((text, i) => ({ type: 'add', newNo: no + i, text })))})
    const at = lines.findIndex((l) => l.newNo === ${gone})
    if (at >= 0) lines.splice(at, 1)
    for (const l of lines) if (l.newNo > ${gone}) l.newNo--
    const now = lines.filter((l) => l.newNo)
    file.hunks[0].header = '@@ -1,43 +1,' + now.length + ' @@'
    r.repo.headSha = '${sha}'.repeat(40)
    file.content.head = now.map((l) => l.text + '\\n').join('')
    window.__replace(JSON.stringify(r))
  })()`)
  /** Closes the box: the code stands still, as this line above it tells, and the keyboard is on line `no`. */
  const backOn = async (no, above) => {
    await sleep(700)
    const [, y] = await point(above)
    await close('.gh-compose', 'textarea')
    assert.ok(Math.abs((await point(above))[1] - y) <= 1, `the code stood still, back on ${no}`)
    await press('c', 'KeyC', 67)
    assert.deepEqual(await about(), [no])
  }
  await commit('c', 6, ['const LIMIT = 9'])
  await wait("/\\b32\\b/.test(document.querySelector('.gh-compose .gh-where')?.textContent)")
  await backOn(32, 'export function schedule')
  await close('.gh-compose', 'textarea')
  // One that takes line 39 away leaves the box on the file: closing it goes to the line now in its place.
  await goTo('if (invoice.late)')
  for (const [key, code] of [['ArrowDown', 40], ['ArrowUp', 38]]) await press(key, key, code)
  await press('c', 'KeyC', 67)
  assert.deepEqual(await about(), [39])
  const onFile = () => wait("document.querySelector('.gh-compose .gh-where')?.textContent.includes('send.ts')")
  await commit('d', 7, [], 39)
  await onFile()
  await backOn(39, 'export function close')
  // With nine more above, the old number is in a row. Return past it to the replacement line.
  await commit('e', 7, Array.from({ length: 9 }, (_, i) => `const MOST${i} = ${i}`), 48)
  await onFile()
  assert.ok(await ev(`!!document.querySelector('[data-anchor="form.src/send.ts:38"]')`), 'line 39 is in a row')
  await backOn(48, 'export function close')
  await close('.gh-compose', 'textarea')
  // Monaco's own note, when a part it shows whole gets shorter than it was: it goes on with the right number.
  assert.deepEqual(logs.filter((x) => x.startsWith('EXC') && !x.startsWith('EXC Error: Soft Assertion Failed')), [])
  console.log(`PASS formatting ${name}`)
  process.exit(0)
}
