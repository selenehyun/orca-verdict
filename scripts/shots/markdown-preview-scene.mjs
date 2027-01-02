import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, click, key, sleep, OUT, logs, name }) {
  const query = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const file = (path) => `.file[aria-label="docs/${path}"]`
  const control = (path, view) => `[data-anchor="file-view:${view}:docs/${path}"]`
  const box = (path) => `${file(path)} .md-preview`
  const wait = async (expr, until = Infinity) => {
    for (let i = 0; i < 160 && performance.now() < until; i++) {
      const value = await ev(expr)
      if (value) return value
      await sleep(Math.max(0, Math.min(50, until - performance.now())))
    }
    assert.fail(`Timed out: ${expr}\n${logs.slice(-8).join('\n')}`)
  }
  const press = async (selector) => {
    const el = query(selector)
    const until = performance.now() + 8000
    await wait(el, until)
    const at = `(async () => {
      const target = ${el};
      if (!target) return false;
      const point = () => {
        const { x, y, width, height } = target.getBoundingClientRect();
        const at = [x + width / 2, y + height / 2];
        return target.contains(document.elementFromPoint(...at)) && at;
      };
      await new Promise(requestAnimationFrame);
      const before = point();
      if (!before) { target.scrollIntoView({ block: 'center' }); return false }
      await new Promise(requestAnimationFrame);
      const after = point();
      return after && before.every((n, i) => n === after[i]) && after;
    })()`
    // Only a pointerdown that missed the moving button can be retried.
    for (let i = 0; i < 5; i++) {
      const point = await wait(at, until)
      await ev(`window.__previewDown = undefined; addEventListener('pointerdown', (e) => {
        window.__previewDown = !!${el}?.contains(e.target)
      }, { capture: true, once: true }); true`)
      assert.ok(performance.now() < until, `No press reached ${selector}`)
      await click(...point)
      const down = await ev('window.__previewDown')
      assert.notEqual(down, undefined, `No pointerdown for ${selector}`)
      if (down) return
    }
    assert.fail(`No press reached ${selector}`)
  }
  const shot = async (what) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(OUT, `markdown-${what}-${name}.png`), Buffer.from(data, 'base64'))
  }
  const packing = 'packing.md', delivery = 'delivery.markdown'
  const select = (path, view) => press(control(path, view))
  const preview = (path) => query(box(path))
  const aria = (path, view) => `${query(control(path, view))}.getAttribute('aria-checked')`
  const nextHead = async (letter) => {
    const sha = letter.repeat(40)
    await ev(`{
      const doc = JSON.parse(window.__text);
      doc.github.headSha = '${sha}';
      window.__gh.pr.headSha = '${sha}';
      window.__replace(JSON.stringify(doc));
    }`)
    return sha
  }
  await wait(query(`${file(packing)} .gh-pair [data-anchor^="comment-file:"]:not([inert])`))
  await wait(query(`${file(packing)} .view-lines`))
  assert.equal(await ev(aria(packing, 'code')), 'true')
  assert.deepEqual(await ev('window.__markdownReads ?? []'), [], 'no preview reads when Code opens')
  assert.equal(await ev(`!!${preview(packing)}`), false, 'no preview DOM when Code opens')
  const waiting = process.argv[6]
  if (waiting?.startsWith('wait-motion-')) {
    const section = query(file(packing)), diff = query('.diff')
    const track = `${section}.querySelector('.track')`, head = `${section}.querySelector('.file-head')`
    const pick = (view) => ev(`${query(control(packing, view))}.click()`)
    const hold = () => ev('window.__markdownHold = new Promise(resolve => { window.__releaseMarkdown = resolve }); true')
    const release = () => ev('window.__releaseMarkdown(); window.__markdownHold = undefined; true')
    const ready = `${preview(packing)}?.checkVisibility()`
    const scroll = () => ev(`${diff}.scrollTop`)
    if (waiting === 'wait-motion-status') {
      const before = await ev(`${track}.getBoundingClientRect().top`)
      await hold()
      await pick('preview')
      const status = `${section}.querySelector('.file-preview [role="status"]')`
      await wait(`${status}?.checkVisibility() && ${status}.getBoundingClientRect().height > 0`)
      assert.equal(await ev(`${track}.getBoundingClientRect().top`), before, 'the loading notice takes no layout space')
      await release()
      await wait(ready)
      return console.log('PASS markdown-preview wait-motion-status')
    }
    if (waiting === 'wait-motion-picture') {
      const [title, heading, image] = ['h1', 'h2', 'img'].map((tag) => query(`${box(packing)} ${tag}`))
      // `__late`: the preview's own wait for a picture is over at once; before that it never ends.
      await ev(`(() => {
        const { 'file.read': read, 'file.picture': picture } = __handlers, timeout = AbortSignal.timeout.bind(AbortSignal)
        __handlers['file.read'] = async (at) => ({ text: '# Packing guide\\n\\n![Label](./label.png)\\n\\n## Before you seal the box\\n\\n' + (await read(at)).text })
        __handlers['file.picture'] = async (at) => (await new Promise((done) => { window.__releasePicture = done }), picture(at))
        AbortSignal.timeout = () => timeout(window.__late ? 0 : 60_000)
      })()`)
      await pick('preview')
      await wait('window.__releasePicture')
      assert.equal(await ev(`${track}.checkVisibility() && !${heading}?.checkVisibility()`), true, 'the code stays until the picture in view can be drawn')
      await ev('window.__late = true; window.__releasePicture()')
      await wait(image)
      for (const [read, hover, where] of [[heading, true, 'below'], [title, true, 'above'], [heading, false, 'below, the title under the file head']]) {
        await pick('code')
        await ev(`window.__releasePicture = undefined; ${diff}.scrollTop = 0`)
        await pick('preview')
        await wait(`window.__releasePicture && ${heading}?.checkVisibility()`)
        if (!hover) await ev(`${diff}.scrollTop += ${heading}.getBoundingClientRect().top - ${diff}.getBoundingClientRect().top - ${head}.offsetHeight - 10`)
        const [x, y] = hover ? await ev(`(({ x, y, height }) => [x + 8, y + height / 2])(${read}.getBoundingClientRect())`) : [1, 1]
        await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
        const tops = await ev(`(async () => {
          const tops = [], frame = () => new Promise(requestAnimationFrame)
          for (let after = 0; after < 5; after += !!${image}) (await frame(), tops.push(${read}.getBoundingClientRect().top), tops.length === 2 && window.__releasePicture())
          return tops
        })()`)
        assert.ok(tops.every((top) => Math.abs(top - tops[0]) <= 1), `text ${where} a late picture stays in place: ${tops}`)
      }
      return console.log('PASS markdown-preview wait-motion-picture')
    }
    if (waiting === 'wait-motion-place') {
      await ev(`(() => {
        const r = JSON.parse(window.__text), file = r.files.find(f => f.path === 'docs/packing.md'), last = file.hunks.at(-1)
        const old = Math.max(...last.lines.map(l => l.oldNo || 0)), next = Math.max(...last.lines.map(l => l.newNo || 0))
        for (let i = 1; i <= 400; i++) last.lines.push({ type: 'ctx', oldNo: old + i, newNo: next + i, text: 'Fixture ' + i })
        window.__replace(JSON.stringify(r))
      })()`)
      await wait(`${track}.getBoundingClientRect().height > 3500`)
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 800, y: 600, deltaX: 0, deltaY: 900 })
      await wait(`${diff}.scrollTop === 900`)
      await hold()
      await pick('preview')
      assert.equal(await scroll(), 900, 'pressing Preview leaves the code at its current line')
      await pick('code')
      await release()
      assert.equal(await scroll(), 900, 'cancelling a pending preview also leaves the reading place alone')
      await hold()
      await pick('preview')
      const titleY = await ev(`${head}.getBoundingClientRect().top`)
      await release()
      await wait(ready)
      assert.ok(Math.abs((await ev(`${head}.getBoundingClientRect().top`)) - titleY) <= 1, 'the title stays at the same screen position on the swap')
      assert.ok(await scroll() < 900, 'the correction happens when the preview takes over')
      return console.log('PASS markdown-preview wait-motion-place')
    }
    const input = `${section}.querySelector('textarea.gh-input')`
    await wait(`${input}?.checkVisibility()`)
    for (const cancelled of [true, false]) {
      await hold()
      await pick('preview')
      await ev(`${input}.focus({ preventScroll: true }); window.__previewBox = ${input}`)
      assert.equal(await ev('document.activeElement === window.__previewBox'), true)
      await cdp('Input.insertText', { text: 'please ' })
      if (cancelled) {
        await pick('code')
        await release()
        assert.equal(await ev(`${track}.checkVisibility() && document.activeElement === window.__previewBox`), true)
      } else {
        await release()
        // Markdown completes well before the first loading notice in this fixture.
        await sleep(500)
        assert.equal(await ev(`!${ready} && ${track}.checkVisibility() && document.activeElement === window.__previewBox`), true, 'a ready preview leaves a focused reply in place')
        await cdp('Input.insertText', { text: 'ad' })
        assert.match(await ev('window.__previewBox.value'), /please ad$/)
        await ev(`${query(control(packing, 'preview'))}.focus({preventScroll:true})`)
        await wait(ready)
        assert.equal(await ev(`!${track}.checkVisibility()`), true)
      }
    }
    await pick('code')
    await hold()
    const findHead = await nextHead('e')
    await pick('preview')
    await wait(`window.__markdownReads.some(read => read.ref === '${findHead}' && read.path === 'docs/packing.md')`)
    assert.equal(await ev(`(async () => {
      const { editor } = await import('/vendor/monaco/monaco.js')
      const code = editor.getEditors().find(ed => ${track}.contains(ed.getDomNode()) && !ed.getDomNode().closest('.editor.original'))
      const find = code?.getAction('actions.find')
      if (!find) return false
      code.focus()
      await find.run()
      return true
    })()`), true, 'the real Monaco find action opened while the new commit was still reading')
    await wait(`document.activeElement?.closest('.find-widget') && ${track}.contains(document.activeElement)`)
    await release()
    await sleep(500)
    assert.equal(await ev(`!${ready} && !!document.activeElement.closest('.find-widget')`), true, 'a ready preview also waits for the find box')
    await ev(`${query(control(packing, 'preview'))}.focus({preventScroll:true})`)
    await wait(ready)
    console.log('PASS markdown-preview wait-motion-focus')
    return
  }
  if (process.argv[6] === 'motion') {
    const track = query(`${file(packing)} .track`), copy = query(`${file(packing)} .preview-fade`)
    const source = query(control(packing, 'code')), target = query(control(packing, 'preview'))
    const hold = () => ev('window.__markdownHold = new Promise(resolve => { window.__releaseMarkdown = resolve }); true')
    const open = async () => {
      await ev(`${source}.focus()`)
      await key('ArrowRight', 'ArrowRight')
    }
    await hold()
    await open()
    await wait('window.__markdownReads?.length')
    assert.deepEqual(await ev(`[${track}.checkVisibility(), document.activeElement === ${target}]`), [true, true], 'code stays while the new view reads, with focus on Preview')
    await shot('motion-before')
    await cdp('Animation.setPlaybackRate', { playbackRate: 0 })
    try {
      await ev(`(() => {
        const outgoing = ${track}.querySelector('.host')
        for (const name of ['id', 'data-anchor', 'data-key', 'data-kept']) outgoing.setAttribute(name, 'preview-motion-fixture')
        window.__releaseMarkdown()
      })()`)
      await wait(`${copy} && ${preview(packing)}?.checkVisibility()`)
      assert.equal(await ev(`(() => {
        const original = ${track}.querySelector('.host'), copy = ${copy}
        return ${track}.nextElementSibling === copy && ${query(file(packing))}.querySelector('.host') === original
          && ![copy, ...copy.querySelectorAll('*')].some(el => ['id','data-anchor','data-key','data-kept'].some(name => el.hasAttribute(name)))
      })()`), true, 'the inert copy follows real code and carries no identifiers')
      assert.equal(await ev(`(() => {
        const copy = ${copy}, clip = copy.style.clipPath.match(/-?[0-9.]+px/g).map(parseFloat)
        const bottom = clip.length > 2 ? clip[2] : clip[0]
        return copy.getBoundingClientRect().bottom - bottom <= ${query(file(packing))}.getBoundingClientRect().bottom + 1
      })()`), true, 'the copy is clipped at the bottom of its file')
      const frame = await ev(`(() => {
        const copy = ${copy}, animation = copy.getAnimations()[0]
        animation.pause()
        animation.currentTime = animation.effect.getTiming().duration / 4
        return [Number(getComputedStyle(copy).opacity), copy.inert, ${track}.checkVisibility()]
      })()`)
      assert.ok(frame[0] > 0 && frame[0] < 1)
      assert.deepEqual(frame.slice(1), [true, false])
      await shot('motion-middle')
      await ev(`${copy}.getAnimations()[0].finish()`)
      await wait(`!${copy}`)
    } finally {
      await cdp('Animation.setPlaybackRate', { playbackRate: 1 })
    }
    await shot('motion-after')
    await key('ArrowLeft', 'ArrowLeft')
    await wait(`${track}.checkVisibility()`)
    await cdp('Animation.setPlaybackRate', { playbackRate: 0 })
    try {
      await open()
      await wait(copy)
      const [x, y] = await wait(`(() => {
        const over = ${copy}.getBoundingClientRect()
        for (const control of ${preview(packing)}.querySelectorAll('a, button, summary')) {
          const b = control.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
          if (y < over.top || y > over.bottom || !control.contains(document.elementFromPoint(x, y))) continue
          control.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); window.__fadePress = e.isTrusted }, { once: true })
          return [x, y]
        }
      })()`)
      const mouse = (type) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
      await mouse('mousePressed')
      await sleep(60)
      assert.equal(await ev(`${copy}?.getAnimations()[0].playState`), 'paused', 'a press on a control under the fade holds it still')
      await mouse('mouseReleased')
      await wait(`window.__fadePress && !${copy}`)
    } finally {
      await cdp('Animation.setPlaybackRate', { playbackRate: 1 })
    }
    await select(packing, 'code')
    await wait(`${track}.checkVisibility()`)
    await hold()
    await open()
    await key('ArrowLeft', 'ArrowLeft')
    await ev('window.__releaseMarkdown()')
    assert.deepEqual(await ev(`[${track}.checkVisibility(), !!${preview(packing)}, !!${copy}, document.activeElement === ${source}]`), [true, false, false, true], 'returning early cancels the pending view')
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await open()
    await wait(`${preview(packing)}?.checkVisibility()`)
    assert.deepEqual(await ev(`[!!${copy}, ${track}.checkVisibility(), document.activeElement === ${target}]`), [false, false, true])
    return console.log('PASS markdown-preview motion')
  }
  if (process.argv[6] === 'counts') {
    const [counts, turn] = ['.counts', '.forms-turn'].map((x) => query(`${file('spacing.md')} .file-head ${x}`))
    const said = `${counts}.textContent.match(/\\d+/g).join()`
    await wait(turn)
    assert.equal(await ev(said), '0', 'Code leaves the hidden lines out')
    await select('spacing.md', 'preview')
    await wait(`${aria('spacing.md', 'preview')} === 'true' && !${turn}`)
    assert.equal(await ev(said), '1,1', 'Preview counts the whole diff')
    await shot('counts')
    await select('spacing.md', 'code')
    await wait(turn)
    assert.equal(await ev(said), '0')
    return console.log('PASS markdown-preview counts')
  }
  const head = query(`${file(packing)} .file-head`)
  const headerHeight = await ev(`${head}.offsetHeight`)
  const headerTop = await ev(`${head}.getBoundingClientRect().top`)
  await shot('code')
  await ev(`${query(control(packing, 'code'))}.focus()`)
  await key('ArrowRight', 'ArrowRight')
  await wait(query(`${box(packing)} .md-alert`))
  assert.equal(await ev(aria(packing, 'preview')), 'true')
  assert.equal(await ev(`${head}.offsetHeight`), headerHeight)
  assert.ok(Math.abs((await ev(`${head}.getBoundingClientRect().top`)) - headerTop) <= 1, 'switch keeps the header in place')
  assert.deepEqual(await ev(`[...document.querySelectorAll('${box(packing)} > p :is(del, ins)')].map(el => el.lastChild.textContent)`), ['outside', 'inside'])
  assert.equal(await ev(`!${query(`${file(packing)} .track`)}.checkVisibility()`), true)
  assert.equal(await ev(`${preview(packing)}.scrollWidth <= ${preview(packing)}.clientWidth`), true)
  await shot('changed')
  await ev('window.__on.theme.forEach(fn => fn())')
  assert.equal(await ev(aria(packing, 'preview')), 'true', 'theme redraw keeps the view')
  if (name.endsWith('-1400')) {
    const next = await nextHead('c')
    const link = query(`${box(packing)} a[href$="/docs/checklist.md"]`)
    await wait(link)
    assert.equal(await ev(`${link}.href`), `https://github.com/fixture/packing/blob/${next}/docs/checklist.md`)
    assert.equal(await ev(aria(packing, 'preview')), 'true', 'a new commit keeps the view and reloads its document')
    await press(`${box(packing)} a[href$="-packing-guide"]`)
    assert.equal(await ev('document.activeElement.tagName'), 'H1')
    await ev(`${query(`${box(packing)} a[href$="/docs/label.png"]`)}.scrollIntoView()`)
    await wait(query(`${box(packing)} img[alt="Label"]`))
    assert.deepEqual(await ev('window.__markdownPictures'), [[next, 'docs/label.png']])
    assert.equal(await ev(`${preview(packing)}.querySelectorAll('img').length`), 1)
    assert.equal(await ev(`${preview(packing)}.querySelectorAll('script, iframe, [onerror], a[href^="javascript:"], img[src^="http"]').length`), 0)
    const noteLink = `${box(packing)} sup a`
    await press(noteLink)
    assert.equal(await ev('document.activeElement.tagName'), 'LI')
    assert.match(await ev('document.activeElement.textContent'), /Save one copy.*Check its number/s)
    assert.equal(await ev(`!!${query(`${box(packing)} .md-code pre code`)} && [...document.querySelectorAll('${box(packing)} .md-code pre code')].some(el => el.textContent.startsWith('flowchart LR'))`), true)
    assert.equal(await ev(`!!${query(`${box(packing)} .answer-diagram`)}`), false, 'an oversized Mermaid diagram stays code')
    const picture = query(`${box(packing)} a[href$="/docs/label.png"]`)
    const reading = query(`${box(packing)} .md-footnotes li`)
    await ev(`${picture}.focus({ preventScroll: true }); ${reading}.scrollIntoView({ block: 'center' })`)
    await ev(`window.__keptPreview = ${preview(packing)}; window.__keptTop = document.querySelector('.diff').scrollTop;
      window.__keptTextY = ${reading}.getBoundingClientRect().top; window.__keptImage = ${picture}.firstElementChild; window.__keptSrc = window.__keptImage.src;
      window.__markdownHold = new Promise(resolve => { window.__releaseMarkdown = resolve }); true`)
    const unchanged = await nextHead('d')
    await wait(`window.__markdownReads.some(read => read.ref === '${unchanged}' && read.path === 'docs/packing.md')`)
    assert.equal(await ev(`${preview(packing)} === window.__keptPreview`), true, 'previous document stays on screen during a read')
    await ev('window.__releaseMarkdown()')
    await wait('window.__releasePicture')
    assert.equal(await ev(`${picture}.firstElementChild === window.__keptImage`), true, 'the old picture keeps its room until the new one is read')
    assert.equal(await ev(`${reading}.getBoundingClientRect().top - window.__keptTextY`), 0)
    await ev('window.__releasePicture()')
    await wait(`${picture}.firstElementChild?.src && ${picture}.firstElementChild.src !== window.__keptSrc`)
    assert.equal(await ev(`${picture}.firstElementChild.alt`), 'Label')
    assert.deepEqual(await ev('window.__markdownPictures'), [[next, 'docs/label.png'], [unchanged, 'docs/label.png']])
    const place = await ev(`({
      scroll: document.querySelector('.diff').scrollTop - window.__keptTop,
      text: Math.round(${reading}.getBoundingClientRect().top - window.__keptTextY),
      focused: document.activeElement === ${picture}
    })`)
    assert.deepEqual(place, { scroll: 0, text: 0, focused: true })
    console.log('Markdown picture refresh', place)
    const deleted = await nextHead('8')
    await wait(`${picture}?.href.includes('/blob/${deleted}/')`)
    await ev(`${picture}.scrollIntoView({ block: 'center' })`)
    await wait(`window.__markdownPictures.some(([ref, path]) => ref === '${deleted}' && path === 'docs/label.png')`)
    await wait(`!${picture}.querySelector('img') && ${picture}.textContent === 'Label'`)
    await press('[data-anchor="row.label-location"]')
    await wait(`${aria(packing, 'code')} === 'true'`)
    await select(packing, 'preview')
    await wait(query(`${box(packing)} .md-alert`))
    await press('[data-anchor="tab.conversation"]')
    await press('[data-anchor="ghrow.label-thread"]')
    await wait(`${aria(packing, 'code')} === 'true'`)
  }
  await press(`${file(packing)} .name[aria-expanded="true"]`)
  await select(delivery, 'preview')
  await wait(query(`${box(delivery)} .md-alert`))
  await ev(`${query(file(delivery))}.scrollIntoView({ block: 'start' })`)
  assert.equal(await ev(`${preview(delivery)}.querySelectorAll('ins, del').length`), 0, 'a wholly new file keeps its plain document')
  await shot('new')

  const long = 'labels.md'
  const last = query(`${box(long)} p:last-child`)
  const measure = async (all) => {
    const want = `Label ${all ? 'batch' : 'number'} 2500.`
    await ev(`window.__previewTimes = null;
      document.addEventListener('click', () => {
        const start = performance.now();
        let previous = start, maxGap = 0;
        const tick = now => {
          maxGap = Math.max(maxGap, now - previous);
          previous = now;
          const p = ${last};
          if (p && (${all} ? p.querySelector('ins')?.lastChild?.textContent === 'batch' : p.textContent.includes('${want}'))) requestAnimationFrame(settled => {
          window.__previewTimes = { completeMs: Math.round(settled - start), maxFrameGapMs: Math.round(Math.max(maxGap, settled - now)) };
        });
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, { once: true, capture: true })`)
    await select(long, 'preview')
    const timings = await wait('window.__previewTimes')
    assert.equal(await ev(`${preview(long)}.querySelectorAll('p').length`), 2500)
    assert.equal(await ev(`${preview(long)}.querySelectorAll('p[data-md-change="edited"]').length`), all ? 2500 : 2)
    assert.ok(timings.maxFrameGapMs < 1000, 'rendering a manual must not leave the review stalled for seconds')
    console.log('Markdown preview 5,000 lines', all ? 'all paragraphs changed' : 'two changed lines', timings)
  }
  await measure(false)
  if (name.endsWith('-1400')) {
    if (!process.env.TRACE) {
      await select(long, 'code')
      // Force slices even on a fast computer, then fail near the end of the document.
      await ev(`{
        const now = performance.now.bind(performance), make = document.createElement
        let calls = 0, paragraphs = 0
        window.__failedMarkdownParagraphs = 0
        window.__restoreMarkdownDraw = () => { delete performance.now; document.createElement = make }
        performance.now = () => now() + 0.1 * calls++
        document.createElement = function (tag, ...args) {
          if (tag === 'p' && ++paragraphs >= 2495 && window.__failedMarkdownParagraphs < 2) {
            window.__failedMarkdownParagraphs++
            throw new Error('fixture: later Markdown slice failed')
          }
          return make.call(this, tag, ...args)
        }
      }`)
      const retry = `${file(long)} .preview-error button`
      try {
        await select(long, 'preview')
        await wait(query(retry))
        assert.equal(await ev('window.__failedMarkdownParagraphs'), 2)
      } finally {
        await ev('window.__restoreMarkdownDraw()')
      }
      await press(retry)
      await wait(`${preview(long)}?.querySelectorAll('p').length === 2500`)
    }
    await select(long, 'code')
    await nextHead('e')
    await measure(true)
    await nextHead('f')
    const limit = `${file(long)} .preview-status .link`
    await wait(query(limit))
    await press(limit)
    await wait(`${aria(long, 'code')} === 'true'`)
    await select('spacing.md', 'preview')
    const banner = query(`${file('spacing.md')} .preview-status`)
    await wait(banner)
    assert.match(await ev(`${banner}.textContent`), /코드 보기에서만|only in Code/)
    await ev(`window.__keptSpacing = ${preview('spacing.md')}; window.__markdownFail = 'docs/spacing.md'`)
    await nextHead('7')
    const retry = `${file('spacing.md')} .preview-error button`
    await wait(query(retry))
    await ev('window.__markdownFail = undefined')
    await press(retry)
    await wait(`!${query(retry)}`)
    assert.equal(await ev(`${preview('spacing.md')} === window.__keptSpacing`), true, 'successful retry clears the error without replacing identical text')

  }
  assert.deepEqual(logs.filter(line => line.startsWith('EXC ')), [])
  console.log('PASS markdown-preview')
}
