// The place one was reading (node scripts/shots/real.mjs off sample unified reading-place <what>), on invented code:
//   github  GitHub's lines above the code and its button on a card come late: the code stays where it is on screen
//   many    1,000 files with long paths: what was folded and where the code was are there on a return
//   removed Orca removes the frame right after a scroll: the place is there on a return, for each split pane its own
//   comments the comments of GitHub come after the code was put back (GH=remote LOCAL=intent-late, sandbox-pr1-finding): the code, or
//           the comment, stays where it was read, and where the person went meanwhile
//   wrapped (WRAP=on) no comments: the part of a long line that was read is on screen in a narrower window too, and a folded file is not held
//   layout  24 files, Unified to Split and back: the files on screen change before the first frame and the others after it, the code stays where
//           it is, and where a scroll or a key goes meanwhile is drawn in the new layout and stays there
//   first   24 files that were never drawn, as a review opens, as the Files tab opens them and with all of them opened at once: those on screen get
//           their editor first and the others one by one, the line that is read stays, also as new code comes, and every way to a file without one arrives
//   return  a retained tab is shown at a different height: the same line stays in every visible frame
//   walk    the file of a walkthrough's step is read again while the code glides to it: it still arrives
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const code = (n, name = 'step') => Array.from({ length: n }, (_, i) => `export const ${name}${i + 1} = ${i + 1}`)
const added = (lines) => [{ header: `@@ -0,0 +1,${lines.length} @@`, lines: lines.map((text, i) => ({ type: 'add', newNo: i + 1, text })) }]
const deep = Array.from({ length: 6 }, (_, i) => `a-rather-long-folder-name-${i}`).join('/')

/** A long line, wrapped: a new one, and a deleted one with a short new line for it. Then a file that the scene folds. */
function wrapped() {
  const words = Array.from({ length: 300 }, (_, i) => `word${i}`).join(' ')
  const lines = (n, name, from = 0) => code(n, name).map((text, i) => ({ type: 'ctx', oldNo: from + i + 1, newNo: from + i + 1, text }))
  const file = (path, changed) => ({ path, status: 'modified', hunks: [{ header: '@@ -1,81 +1,81 @@', lines: [...lines(20, 'before'), ...changed, ...lines(60, 'after', 21)] }] })
  return [
    file('src/new.ts', [{ type: 'del', oldNo: 21, text: 'short' }, { type: 'add', newNo: 21, text: words }]),
    file('src/old.ts', [{ type: 'del', oldNo: 21, text: words }, { type: 'add', newNo: 21, text: 'short' }]),
    // The long deleted line comes right under the head of the second hunk.
    { path: 'src/hunks.ts', status: 'modified', hunks: [{ header: '@@ -1,30 +1,30 @@', lines: lines(30, 'first') }, { header: '@@ -100,61 +100,60 @@', lines: [{ type: 'del', oldNo: 100, text: words }, ...lines(60, 'second', 99).map((l) => ({ ...l, oldNo: l.oldNo + 1 }))] }] },
    { path: 'src/gone.ts', status: 'deleted', hunks: [{ header: '@@ -1,30 +0,0 @@', lines: code(30, 'gone').map((text, i) => ({ type: 'del', oldNo: i + 1, text })) }] },
    { path: 'src/tail.ts', status: 'added', hunks: added(code(120, 'tail')) }
  ]
}

/** Files that are higher in Unified: in each, ten lines of thirty are changed. Two have a finding. */
function changed() {
  const files = Array.from({ length: 24 }, (_, f) => ({ path: `src/part${String(f).padStart(2, '0')}.ts`, status: 'modified', hunks: [{ header: '@@ -1,30 +1,30 @@', lines: code(30, `part${f}step`).flatMap((text, i) =>
    i % 3 ? [{ type: 'ctx', oldNo: i + 1, newNo: i + 1, text }] : [{ type: 'del', oldNo: i + 1, text: `${text} - 1` }, { type: 'add', newNo: i + 1, text }]) }] }))
  return { files, findings: [2, 19].map((f) => ({ id: `part-${f}`, file: files[f].path, line: 20, severity: 'major', title: 'A finding', message: 'Seeded.', thread: [] })) }
}

/** The review the page opens with. */
export function seed(what) {
  if (what === 'layout' || what === 'first' || what === 'return') return JSON.stringify({ version: 3, title: 'Reading place', summary: '', status: 'open', repo: { base: 'main', head: 'reading' }, notes: [], ...changed() })
  if (what === 'wrapped') return JSON.stringify({ version: 3, title: 'Reading place', summary: '', status: 'open', repo: { base: 'main', head: 'reading' }, files: wrapped(), notes: [], findings: [] })
  const many = what === 'many'
  const lines = code(160)
  const files = many
    ? Array.from({ length: 1000 }, (_, i) => ({ path: `packages/${deep}/part${String(i).padStart(4, '0')}.ts`, status: 'added', hunks: added(code(i < 2 ? 160 : 2)) }))
    : [{ path: 'src/steps.ts', status: 'added', hunks: added(lines), content: { head: lines.join('\n') + '\n' } }]
  const steps = [4, 120].map((line) => ({ id: `line-${line}`, kind: 'code', ref: 'head', path: files[0].path, line, note: 'Read this line.' }))
  return JSON.stringify({ version: 3, title: 'Reading place', summary: '', status: 'open', repo: { base: 'main', head: 'reading' }, files, notes: [],
    // Of so many files only those with a finding are open.
    findings: files.slice(0, 2).map(({ path }, i) => ({ id: ['read', 'next'][i], file: path, line: 4, severity: 'major', title: 'A finding', message: 'Seeded.', thread: [], ...(many ? {} : { explain: { steps } }) })) })
}

export async function scene({ ev, cdp, click, key, sleep, OUT, logs, what }) {
  const wait = async (expr) => {
    for (let i = 0; i < 300; i++) {
      const got = await ev(expr)
      if (got) return got
      await sleep(50)
    }
    throw new Error(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const shot = async (name) => writeFileSync(join(OUT, `reading-place-${what}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  /** Where a line of code is on screen, once it is at the same place ten frames later. */
  const lineAt = async (text) => {
    const at = `(() => { const x = [...document.querySelectorAll('.diff .editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ') === ${JSON.stringify(text)}); return x && Math.round(x.getBoundingClientRect().top) })()`
    const later = `new Promise((done) => { let n = 10; const next = () => n-- ? requestAnimationFrame(next) : done(); next() })`
    for (let last; ;) {
      const now = await ev(`${later}.then(() => ${at})`)
      if (now === last) return now
      last = now
    }
  }
  const scrollBy = (px) => ev(`document.querySelector('.diff').scrollTop += ${px}`)
  const top = () => ev("document.querySelector('.diff').scrollTop")
  await wait(`!!document.querySelector('.diff .editor.modified .view-line')`)

  if (what === 'github') {
    const card = `document.querySelector('.diff #card-read')`
    await wait(`!!${card}`)
    await sleep(2000) // the opening settles on the finding first
    // The card's buttons just fit on one row, in any font: the one GitHub adds wraps them.
    await ev(`(() => {
      const foot = ${card}.querySelector('.card-foot')
      document.head.append(Object.assign(document.createElement('style'), { textContent: '#card-read .card-foot { box-sizing: border-box; width: ' + (foot.offsetWidth - foot.querySelector('.spacer').offsetWidth + 4) + 'px }' }))
    })()`)
    await sleep(300)
    const rows = `new Set([...${card}.querySelectorAll('.card-foot button')].map((x) => x.offsetTop)).size`, edge = () => ev("document.querySelector('.diff').getBoundingClientRect().top")
    const was = await edge()
    await scrollBy(900)
    const line = 'export const step60 = 60', y = await lineAt(line)
    assert.ok(y > 100 && y < 800, `the line is on screen: ${y}`)
    await shot('before')
    await ev('window.__loadPr()')
    await wait(`!!document.querySelector('[data-anchor="header.github"]')`)
    assert.ok(await edge() > was + 20, 'a line of GitHub came above the code')
    assert.equal(await lineAt(line), y, 'the code stays as GitHub comes')
    await shot('after')
    const refuse = async () => {
      await ev(`window.__load = window.__handlers['gh.load']; window.__handlers['gh.load'] = async () => { throw new Error('\\u2063i18n:gh.err.auth') }
        ;[...document.querySelectorAll('button')].find((x) => x.title === 'GitHub에서 새로고침').click()`)
      await wait(`!!document.querySelector('.gh-banner.err') && !document.querySelector('[data-anchor="header.github"]')`)
    }
    const again = async () => {
      await ev(`window.__handlers['gh.load'] = window.__load; document.querySelector('.gh-banner.err .btn').click()`)
      await wait(`!!document.querySelector('[data-anchor="header.github"]')`)
    }
    await refuse()
    assert.equal(await lineAt(line), y, 'the code stays as GitHub goes')
    await again()
    assert.equal(await lineAt(line), y, 'and as it comes again')
    await scrollBy(-900)
    await wait(`!!${card}?.offsetHeight`)
    assert.equal(await ev(rows), 2, "the card's buttons are in two rows")
    await scrollBy(900)
    await sleep(300)
    await scrollBy(await lineAt(line) - y)
    // Each return starts without GitHub's lines: the code must not creep away by their height.
    for (const time of ['first', 'second']) {
      await sleep(500)
      await ev('window.__left = true')
      await cdp('Page.reload')
      await wait(`!window.__left && !!document.querySelector('.diff .editor.modified .view-line')`)
      await sleep(1500)
      assert.equal(await lineAt(line), y, `the ${time} return, before GitHub comes`)
      await ev('window.__loadPr()')
      await wait(`!!document.querySelector('[data-anchor="header.github"]')`)
      assert.equal(await lineAt(line), y, `the ${time} return`)
    }
    await scrollBy(-5000)
    await sleep(300)
    await refuse()
    await again()
    await sleep(300)
    assert.equal(await top(), 0, 'the top of the page stays the top')
  }

  if (what === 'return') {
    const diff = "document.querySelector('.diff')"
    const file = `${diff}.querySelector('.file[aria-label="src/part02.ts"]')`
    const text = 'export const part2step17 = 17'
    const code = `Array.from(${file}.querySelectorAll('.modified .view-line')).find((line) => line.textContent.replaceAll('\\u00a0', ' ') === ${JSON.stringify(text)})`
    const mark = `Math.round(${code}?.getBoundingClientRect().top ?? -1)`
    // A reader's scroll ends the opening jump. Let the wheel finish before placing the line.
    await ev(`window.__wheelDone = new Promise((done) => ${diff}.addEventListener('wheel', () => {
      const scroller = ${diff}, from = scroller.scrollTop;
      scroller.addEventListener('scrollend', function end() {
        if (scroller.scrollTop <= from) return;
        scroller.removeEventListener('scrollend', end);
        done();
      });
    }, { once: true, capture: true })); true`)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 850, y: 300, deltaX: 0, deltaY: 30 })
    await ev('window.__wheelDone')
    await ev(`${diff}.scrollTop += ${file}.getBoundingClientRect().top - ${diff}.getBoundingClientRect().top + 359; true`)
    await wait(`${mark} > 120`)
    const y = await lineAt(text)
    assert.ok(y > 120 && y < 500, `the line starts in view: ${y}`)
    await shot('before-hide')
    await ev(`
      window.__returnWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 0 });
      document.documentElement.style.display = 'none';
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    `)
    assert.deepEqual(await ev(`[innerWidth, ${diff}.clientWidth]`), [0, 0], 'the retained frame has no layout while away')
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 760, deviceScaleFactor: 1, mobile: false })
    const watch = `new Promise((done) => {
      const channel = new MessageChannel(), seen = [];
      const next = () => requestAnimationFrame(() => channel.port2.postMessage(0));
      channel.port1.onmessage = () => {
        seen.push(${mark});
        if (seen.length < 16) next();
        else { channel.port1.close(); channel.port2.close(); done(seen) }
      };
      next()
    })`
    const positions = await ev(`(() => {
      Object.defineProperty(window, 'innerWidth', window.__returnWidth);
      document.documentElement.style.display = '';
      return ${watch}
    })()`)
    await shot('after-return')
    assert.deepEqual([...new Set(positions)], [y], 'the same line stays in every frame after the shorter tab is shown')
    // A hidden webview keeps its width and only draws no frames: its new height is all the page sees as it returns.
    await ev(`window.__seen = ${watch}; true`)
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false })
    const kept = await ev(`window.__seen.then((seen) => [innerHeight, [...new Set(seen)]])`)
    assert.deepEqual(kept, [900, [y]], 'nor does it move in a tab that kept its width')
  }

  if (what === 'first') {
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
    const diff = "document.querySelector('.diff')", file = (i) => `src/part${String(i).padStart(2, '0')}.ts`, line = (i, n) => `export const part${i}step${n} = ${n}`
    // In every page from its start: the editors as the first code is there (before another task runs), then each frame: how many there are and the open files on screen without one.
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
      const files = () => [...document.querySelectorAll('.diff .file:not(.collapsed)')].map((x) => ({ x, made: !!x.querySelector('.monaco-diff-editor'), box: x.querySelector('.track').getBoundingClientRect() }))
      const screen = () => document.querySelector('.diff').getBoundingClientRect()
      window.__made = () => files().filter((f) => f.made).length
      window.__open = () => files().length
      window.__bare = () => files().filter((f) => !f.made && f.box.height && f.box.bottom > screen().top && f.box.top < screen().bottom).length
      window.__at = (text) => { const x = [...document.querySelectorAll('.diff .editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ') === text); return x && Math.round(x.getBoundingClientRect().top) }
      window.__press = (key, shiftKey = false) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: shiftKey ? key.toUpperCase() : key, code: 'Key' + key.toUpperCase(), shiftKey, bubbles: true }))
      window.__frame = () => new Promise((done) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => done(); c.port2.postMessage(0) }))
      // While held, no file off screen gets its editor by itself: what a press goes to is surely without one.
      const later = window.setTimeout
      window.__hold = !!sessionStorage.getItem('hold')
      window.setTimeout = (fn, ...rest) => later(function go(...args) { if (window.__hold && String(fn).includes('drawNext(')) return void later(go, 50, ...args); fn(...args) }, ...rest)
      /** From now on, each frame: files on screen without an editor, and where a line is. */
      window.__watch = (text) => { const me = window.__seen = { bare: 0, at: [] }; const next = () => { if (window.__seen === me) { me.bare += __bare(); if (text) me.at.push(__at(text)); requestAnimationFrame(next) } }; requestAnimationFrame(next) }
      new MutationObserver((_, watch) => { if (document.querySelector('.diff .monaco-diff-editor')) (watch.disconnect(), window.__start = { made: __made(), open: __open(), bare: __bare() }, __watch()) }).observe(document, { subtree: true, childList: true })` })
    const quiet = async () => {
      for (let last, same = 0; same < 10; await sleep(50)) {
        const now = await ev(`${diff}.scrollTop + ':' + ${diff}.scrollHeight + ':' + __made()`)
        same = now === last ? same + 1 : 0
        last = now
      }
    }
    /** The page anew, with these findings. */
    const open = async (findings) => {
      await ev(`sessionStorage.setItem('anew', '1'); window.__left = true`)
      await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if (sessionStorage.getItem('anew')) (sessionStorage.removeItem('anew'), sessionStorage.removeItem('mem')); { const r = JSON.parse(sessionStorage.getItem('review-document')); r.findings = ${JSON.stringify(findings)}; r.title = 'Reading place ${findings.length}'; sessionStorage.setItem('review-document', JSON.stringify(r)) }` })
      await cdp('Page.reload')
      await wait('!window.__left && !!window.__start')
    }
    const finding = (i) => ({ id: `part-${i}`, file: file(i), line: 20, severity: 'major', title: `Finding ${i}`, message: 'Seeded.', thread: [] })

    // Nothing was found: every file is open from the start.
    await open([])
    const start = await ev('__start')
    assert.equal(start.open, 24, 'every file counts as open')
    assert.ok(start.made < 12, `a review opens with the editors of the files on screen, not with ${start.made} of 24`)
    assert.equal(start.bare, 0, 'and with no file on screen without one')
    await wait('__made() === 24')
    assert.equal(await ev('__seen.bare'), 0, 'nor while the others follow')

    // A place saved by an earlier version counts pixels through every file above it.
    const readingFile = `[...${diff}.querySelectorAll(':scope > .file')].find(f => f.getBoundingClientRect().bottom > ${diff}.getBoundingClientRect().top + 50)?.ariaLabel`
    await ev(`${diff}.scrollTop += document.querySelector('.file[aria-label="${file(18)}"]').getBoundingClientRect().top - ${diff}.getBoundingClientRect().top + 80`)
    await quiet()
    const saved = await ev(`${diff}.scrollTop`)
    assert.equal(await ev(readingFile), file(18))
    await wait(`Object.entries(JSON.parse(sessionStorage.mem)).some(([key, value]) => key.startsWith('view:') && value.scroll?.diff === ${saved})`)
    await ev("window.__left = true; sessionStorage.setItem('old-pixels', '1'); sessionStorage.setItem('hold', '1')")
    const { identifier } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
      if (sessionStorage.getItem('old-pixels')) {
        sessionStorage.removeItem('old-pixels')
        const mem = JSON.parse(sessionStorage.mem)
        for (const [key, value] of Object.entries(mem)) if (key.startsWith('view:') && value.scroll) {
          delete value.scroll.read
          delete value.scroll.tall
        }
        sessionStorage.mem = JSON.stringify(mem)
        const first = () => {
          if (window.__start && ${diff}.style.opacity !== '0') window.__legacyFirst = [${readingFile}, ${diff}.scrollTop]
          else requestAnimationFrame(first)
        }
        requestAnimationFrame(first)
      }` })
    await cdp('Page.reload')
    await wait('!window.__left && window.__legacyFirst')
    await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier })
    assert.deepEqual(await ev('__legacyFirst'), [file(18), saved], 'a return saved in pixels shows the same file on its first visible frame')
    await ev("__hold = false; sessionStorage.removeItem('hold')")

    // The Files tab opens the files that have no finding, also above the code that is read.
    const fold = `document.querySelector('[data-anchor="file-fold-all"]').click()`, tab = "document.getElementById('tab-files').click()"
    for (const [name, press] of [['the Files tab', tab], ['all files opened', fold]]) {
      await open([finding(2), finding(19)])
      await quiet()
      assert.equal(await ev('__made()'), 2, `${name}: two files are open before`)
      await ev(`${diff}.scrollTop += __at(${JSON.stringify(line(2, 12))}) - ${diff}.getBoundingClientRect().top - 60`)
      await quiet()
      const at = await ev(`__at(${JSON.stringify(line(2, 12))})`)
      const [made, opened, bare] = await ev(`(() => { ${press}; const now = [__made(), __open(), __bare()]; __watch(${JSON.stringify(line(2, 12))}); return now })()`)
      assert.equal(opened, 24, `${name}: every file counts as open at once`)
      assert.ok(made < 12, `${name}: the others get their editor later, not ${made} of 24 with the press`)
      assert.equal(bare, 0, `${name}: the files on screen have theirs`)
      await wait('__made() === 24')
      await quiet()
      const seen = await ev('__seen')
      assert.equal(seen.bare, 0, `${name}: no file is seen without its code`)
      assert.deepEqual([...new Set(seen.at)], [at], `${name}: the line that is read stays where it is while the others follow`)
      await shot(name.replaceAll(' ', '-'))
    }

    // Each way to a file that has no editor yet: it arrives with the code there, without waiting for the other files, and stays as those follow.
    const has = (i) => `!!document.querySelector('.file[aria-label="${file(i)}"] .monaco-diff-editor')`
    const head = (i) => `Math.round(document.querySelector('.file[aria-label="${file(i)}"] .file-head').getBoundingClientRect().top)`
    const real = async (name, code, number, modifiers = 0) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode: number, modifiers }) }
    const inFile = "document.activeElement.closest('.file')?.getAttribute('aria-label')"
    const ways = [
      ['J', 19, () => ev("__press('j'); true"), "Math.round(document.getElementById('card-part-19')?.getBoundingClientRect().top)"],
      ['the next file', 3, () => ev("__press('j', true); true"), head(3)],
      ['the file list', 15, () => ev(`document.querySelector('.frow[data-anchor="file.${file(15)}"] .fname').click(); true`), head(15)],
      ['the end', 23, async () => {
        const distance = `${diff}.scrollHeight - ${diff}.clientHeight - ${diff}.scrollTop`
        await ev(`${diff}.tabIndex = -1; ${diff}.focus({ preventScroll: true }); addEventListener('keydown', () => { window.__endAtPress = ${distance} }, { once: true }); true`)
        await real('End', 'End', 35)
        assert.ok(Math.abs(await ev('__endAtPress')) <= 1, 'End lands without scrolling through the waiting files')
      }, `Math.round(${diff}.scrollHeight - ${diff}.clientHeight - ${diff}.scrollTop)`],
      ['the scrollbar', 12, () => ev(`${diff}.scrollTop += document.querySelector('.file[aria-label="${file(12)}"]').getBoundingClientRect().top - 200; true`), head(12)],
      ['a question box', 3, () => ev(`import(performance.getEntriesByType('resource').find((e) => new URL(e.name).pathname === '/.shots/main.js').name).then(({ hub }) => void hub.compose('${file(3)}', { side: 'RIGHT', line: 5 }, undefined, undefined, 'ask'))`), "Math.round(document.querySelector('.diff .gh-compose')?.getBoundingClientRect().top)"],
      ['Unified to Split', undefined, () => ev("__press('s'); true"), head(2)]
    ]
    for (const [name, i, go, place] of ways) {
      await ev("sessionStorage.setItem('hold', '1')") // from the start: the file J goes to opens with the review
      await open([finding(2), finding(19)])
      await quiet()
      await ev(`__hold = true; ${i === 15 ? tab : fold}; true`)
      if (i !== undefined) assert.equal(await ev(has(i)), false, `${name}: the file has no editor yet`)
      await ev('__watch(); true')
      await go()
      await wait(`(() => { const y = ${place}; return ${i === undefined ? 'true' : has(i)} && y >= 0 && y < ${diff}.clientHeight })()`)
      await quiet()
      assert.ok(await ev('__made()') < 24, `${name}: the press does not wait for the other files`)
      assert.equal(await ev('__seen.bare'), 0, `${name}: no file is seen without its code`)
      const at = await ev(place)
      const high = await ev(`${diff}.getBoundingClientRect().height`)
      assert.ok(at >= 0 && at < high, `${name}: it is on screen, at ${at}`)
      await ev('__hold = false; true')
      await wait('__made() === 24')
      await quiet()
      assert.ok(Math.abs(await ev(place) - at) <= 1, `${name}: it stays at ${at} as the others follow, not at ${await ev(place)}`)
      if (i === undefined) assert.equal(await ev("document.querySelectorAll('.diff .monaco-diff-editor.side-by-side').length"), 24, `${name}: all files come in the new layout`)
    }

    // New code comes while files wait, with a line above the diff: a file above the line gets longer, and the file that is read changes below it.
    await open([])
    await quiet()
    await ev(`${diff}.scrollTop += document.querySelector('.file[aria-label="${file(12)}"]').getBoundingClientRect().top - 200; true`)
    await quiet()
    const read = JSON.stringify(line(12, 12))
    await ev(`${diff}.scrollTop += __at(${read}) - ${diff}.getBoundingClientRect().top - 60`)
    await quiet()
    const stays = await ev(`__at(${read})`)
    assert.ok(stays > 0, 'the line is on screen')
    assert.deepEqual([await ev(has(5)), await ev(has(12))], [false, true], 'the file above still waits')
    await ev(`(() => { const r = JSON.parse(__text)
      for (const [i, n] of [[5, 6], [12, 1]]) for (let k = 1; k <= n; k++) r.files[i].hunks[0].lines.push({ type: 'add', newNo: 30 + k, text: 'export const pushed' + k + ' = ' + k })
      r.whatItDoes = 'Adds more parts.'
      __replace(JSON.stringify(r)) })()`)
    await quiet()
    assert.deepEqual([await ev(has(5)), await ev(`__at(${read})`)], [false, stays], 'the line that is read stays as new code comes above it')
    await ev('__hold = false; true')
    await wait('__made() === 24')
    await quiet()
    assert.equal(await ev(`__at(${read})`), stays, 'and as the others follow')

    await ev("sessionStorage.removeItem('hold')")

    // Tab goes on in the order of the page: from a file's head into its code, and back from the next head into the code before it.
    await open([finding(2), finding(19)])
    await quiet()
    await ev(`__hold = true; ${fold}; true`)
    const last = (i) => ev(`(() => { const all = [...document.querySelectorAll('.file[aria-label="${file(i)}"] .file-head :is(button, a, [tabindex="0"])')].filter((x) => x.checkVisibility() && !x.disabled && x.tabIndex >= 0); all.at(-1).focus({ preventScroll: true }); return true })()`)
    assert.equal(await ev(has(11)), false)
    await last(11)
    await real('Tab', 'Tab', 9)
    assert.deepEqual(await ev(`[${inFile}, !!document.activeElement.closest('.host')]`), [file(11), true], 'Tab goes from the head of a file into its code')
    assert.equal(await ev(has(16)), false)
    await ev(`document.querySelector('.file[aria-label="${file(17)}"] .file-head :is(button, a, [tabindex="0"])').focus({ preventScroll: true }); true`)
    await real('Tab', 'Tab', 9, 8)
    assert.deepEqual(await ev(`[${inFile}, !!document.activeElement.closest('.host')]`), [file(16), true], 'Shift+Tab goes back into the code of the file before')
    // End in a list of its own in the diff, as the history of a line, is not for the page.
    assert.equal(await ev(has(23)), false)
    // The removed lines of the files that the Tabs drew come in later, and Chrome adds those above the screen to the scroll: first each such file has all its 40 rows.
    await wait(`files().every((f) => !f.made || f.box.height >= 40 * parseFloat(getComputedStyle(${diff}.querySelector('.editor.modified .view-line')).lineHeight))`)
    await ev('__frame()')
    const before = await top()
    await ev("document.activeElement.closest('.file').addEventListener('keydown', (e) => e.preventDefault(), { once: true }); document.activeElement.closest('.file').querySelector('.file-head .name').focus({ preventScroll: true }); true")
    await real('End', 'End', 35)
    await ev('__frame()')
    assert.deepEqual([await ev(has(23)), await top()], [false, before], 'End that something in the diff takes leaves the page alone')
    await ev('__hold = false; true')

    // A comment that is not sent and a selection stay while files open around them, and while they open again.
    await open([finding(2), finding(19)])
    await quiet()
    await ev("__press('c'); true")
    await wait("document.activeElement.matches('textarea') || undefined")
    await cdp('Input.insertText', { text: 'Not sent' })
    await ev(`document.activeElement.blur(); ${fold}; true`)
    await wait('__made() === 24')
    await quiet()
    assert.equal(await ev(`[...document.querySelectorAll('.diff textarea')].some((x) => x.value === 'Not sent')`), true, 'the text is there')
    // Folded and opened once more: the editors are kept, and those off screen are laid out after the ones on it.
    await ev(`${fold}; true`)
    await quiet()
    const waiting = await ev(`(() => { ${fold}; return [__made(), document.querySelectorAll('.diff .host.waits').length, files().filter((f) => f.x.querySelector('.host.waits') && f.box.bottom > screen().top && f.box.top < screen().bottom).length] })()`)
    assert.ok(waiting[0] === 24 && waiting[1] > 12 && waiting[2] === 0, `opened again, the files on screen are laid out first: ${waiting}`)
    await wait(`!document.querySelector('.diff .host.waits')`)
    assert.equal(await ev(`[...document.querySelectorAll('.diff textarea')].some((x) => x.value === 'Not sent')`), true, 'the text is there once more')
  }

  if (what === 'layout') {
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
    await ev(`(() => {
      const diff = document.querySelector('.diff')
      const files = () => [...diff.querySelectorAll('.file')].map((x) => ({ x, box: x.querySelector('.track').getBoundingClientRect(), split: !!x.querySelector('.monaco-diff-editor.side-by-side') }))
      const seen = ({ box }) => box.bottom > diff.getBoundingClientRect().top && box.top < diff.getBoundingClientRect().bottom
      /** How many files are in the layout, and how many on screen are not. */
      window.__layout = (split) => [files().filter((f) => f.split === split).length, files().filter((f) => seen(f) && f.split !== split).length]
      window.__press = (key, shiftKey = false) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: shiftKey ? key.toUpperCase() : key, code: 'Key' + key.toUpperCase(), shiftKey, bubbles: true }))
      window.__at = (text) => { const x = [...diff.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ') === text); return x && Math.round(x.getBoundingClientRect().top) }
      // Monaco draws in a frame of its own: what is there once that frame has been drawn.
      window.__frame = () => new Promise((done) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => done(); c.port2.postMessage(0) }))
      /** The first line that is whole under the head of its file: the one being read. */
      window.__read = () => [...diff.querySelectorAll('.editor.modified .view-line')].map((x) => [x, x.getBoundingClientRect().top]).filter(([x, top]) => /step\\d+ = \\d+$/.test(x.textContent.replaceAll('\\u00a0', ' ')) && top > diff.getBoundingClientRect().top && top >= x.closest('.file').querySelector('.file-head').getBoundingClientRect().bottom - 1)
        .sort((a, b) => a[1] - b[1])[0][0].textContent.replaceAll('\\u00a0', ' ')
      /** From now on, each frame: the files on screen in the other layout. */
      window.__watch = (split) => { window.__wrong = 0; const me = window.__watching = {}; const next = () => { if (window.__watching === me) (window.__wrong += window.__layout(split)[1], requestAnimationFrame(next)) }; requestAnimationFrame(next) }
      return true
    })()`)
    const all = async (split) => {
      await wait(`__layout(${split})[0] === 24 || undefined`)
      for (let last, same = 0; same < 10; await sleep(50)) {
        const now = await ev(`document.querySelector('.diff').scrollTop + ':' + document.querySelector('.diff').scrollHeight`)
        same = now === last ? same + 1 : 0
        last = now
      }
    }
    await ev(`document.querySelector('[data-anchor="file-fold-all"]').click(); true`)
    await wait("document.querySelectorAll('.diff .monaco-diff-editor').length === 24 || undefined")
    await wait("document.querySelector('.card') ? true : undefined")
    // A comment that is not sent, in the second file with a finding.
    await ev("__press('j'); true")
    await all(false)
    if (await ev("document.querySelector('.card')?.id") !== 'card-part-19') await ev("__press('j'); true")
    await all(false)
    await ev("__press('c'); true")
    await wait("document.activeElement.matches('textarea') || undefined")
    await cdp('Input.insertText', { text: 'Not sent' })
    await ev('document.activeElement.blur(); true')
    const draft = `[...document.querySelectorAll('.diff textarea')].some((x) => x.value === 'Not sent')`
    assert.equal(await ev(draft), true, 'the text is there')

    await ev(`document.querySelector('.file[aria-label="src/part09.ts"]').scrollIntoView(); true`)
    await all(false)
    await scrollBy(390)
    await all(false)
    // The box is out of sight: keys work again after a press on the page.
    await click(...await ev("(() => { const r = document.querySelector('header.top').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 3] })()"))
    for (const split of [true, false]) {
      const name = split ? 'Split' : 'Unified'
      const line = await ev('__read()'), y = await ev(`__at('${line}')`)
      const [done, wrong, lookedForOverlaps] = await ev(`(async () => {
        const query = document.querySelectorAll
        let lookedForOverlaps = false
        document.querySelectorAll = function (selector) {
          if (selector.includes('.changed-behavior-inline') && selector.includes('.ac-selection')) lookedForOverlaps = true
          return query.call(this, selector)
        }
        try {
          __press('s')
          await __frame()
          const at = __layout(${split})
          __watch(${split})
          return [...at, lookedForOverlaps]
        } finally { delete document.querySelectorAll }
      })()`)
      assert.equal(lookedForOverlaps, false, `${name}: without a line-end label, there is no reason to look for overlaps in the whole document`)
      assert.equal(wrong, 0, `${name}: the files on screen change in the first frame`)
      assert.ok(done < 12, `${name}: the others come after it, not ${done} of 24 with it`)
      // A key that goes nowhere does not wait for them.
      assert.ok(await ev(`(async () => { __press('Shift'); await __frame(); return __layout(${split})[0] })()`) < 24, `${name}: nor does a key draw them all`)
      await all(split)
      const now = await ev(`__at('${line}')`)
      assert.ok(Math.abs(now - y) <= 1, `${name}: ${line} stays where it is (${y}), not ${now}`)
      assert.equal(await ev(draft), true, `${name}: a text that was not sent stays`)
      assert.equal(await ev('__wrong'), 0, `${name}: no file on screen in the other layout`)
      await shot(name.toLowerCase())
    }

    // Orca hides the tab right after the press (display:none, 0 wide), or only the diff has no width: the others wait, and it shows again as it was left.
    for (const tab of [true, false]) {
      const [before, hidden, back, after] = await ev(`(async () => {
        const el = ${tab ? 'document.documentElement' : "document.querySelector('.diff')"}, wait = (ms) => new Promise((done) => setTimeout(done, ms))
        __press('s'); await __frame()
        const before = __layout(true)[0]
        el.style.display = 'none'
        const width = Object.getOwnPropertyDescriptor(window, 'innerWidth')
        if (${tab}) Object.defineProperty(window, 'innerWidth', { configurable: true, value: 0 })
        await wait(500)
        const hidden = __layout(true)[0]
        el.style.display = ''
        if (${tab}) Object.defineProperty(window, 'innerWidth', width)
        await __frame()
        const back = __layout(true)
        __watch(true)
        await wait(100)
        return [before, hidden, back[1], __layout(true)[0]]
      })()`)
      const name = tab ? 'a hidden tab' : 'a diff without width'
      assert.equal(hidden, before, `${name}: nothing is drawn`)
      assert.equal(back, 0, `${name}: its first frame is in the new layout`)
      assert.ok(after < 24, `${name}: the others come after it`)
      await all(true)
      assert.equal(await ev('__wrong'), 0, `${name}: no file on screen in the other layout`)
      await ev("__press('s'); true")
      await all(false)
    }

    // Right after the press the person goes on: to the files below, to a finding, to the next file.
    const diff = "document.querySelector('.diff')"
    await ev(`(async () => { __press('s'); await __frame(); __watch(true) })()`)
    for (const to of [3000, 9000, 1e6, 0]) {
      await ev(`${diff}.scrollTop = ${to}; true`)
      await ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))')
    }
    await all(true)
    assert.equal(await ev('__wrong'), 0, 'a scroll meets no file in the other layout')
    // The files are higher in Unified: End goes to the end they have there.
    await ev(`${diff}.tabIndex = -1; ${diff}.focus({ preventScroll: true }); __press('s'); true`)
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'End', code: 'End', windowsVirtualKeyCode: 35 }) // with its number, or nothing scrolls
    await all(false)
    assert.ok(await ev(`${diff}.scrollHeight - ${diff}.clientHeight - ${diff}.scrollTop`) <= 1, 'End goes to the end')
    // And Home to the top, also when a file above changes its height on the way: Chrome can then stop its scroll that much below the top.
    // Only when the change reaches it before the scroll is over, so more than once.
    for (const [i, split] of [true, false, true, false, true, false, true, false].entries()) {
      await ev(`${diff}.scrollTop = ${i < 6 ? 1e7 : i === 6 ? 40 : 0}; true`)
      await sleep(200)
      await ev(`(() => {
        const diff = ${diff}, from = diff.scrollTop
        __press('s')
        diff.focus({ preventScroll: true })
        window.__home = { waits: 24 - __layout(${split})[0] }
        diff.addEventListener('scroll', window.__home.on = function on() {
          if (diff.scrollTop > from - 300 || diff.scrollTop < 50) return
          diff.removeEventListener('scroll', on)
          setTimeout(() => {
            __home.met = true
            diff.querySelector('.file').style.marginTop = '108px'
            for (const end = performance.now() + 150; performance.now() < end;);
          })
        })
      })()`)
      for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 })
      await wait(`__home.met || ${diff}.scrollTop === 0`)
      assert.ok(await ev('__home.waits > 0'), 'files wait as Home is pressed')
      await all(split) // the scroll stands still too
      assert.equal(await ev(`${diff}.scrollTop`), 0, 'Home goes to the top')
      await ev(`${diff}.removeEventListener('scroll', __home.on); ${diff}.querySelector('.file').style.marginTop = ''; true`)
    }
    // After a press outside the diff, with the focus nowhere, Home is not for the diff: it can be for the list.
    await ev(`${diff}.scrollTop = 9000; true`)
    await click(...await ev("(() => { const r = document.querySelector('header.top').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 3] })()"))
    assert.ok(await ev(`(() => { __press('s'); return document.activeElement === document.body && __layout(true)[0] < 24 })()`), 'files wait, and nothing has the focus')
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 })
    await all(true)
    assert.ok(await ev(`${diff}.scrollTop`) > 1000, 'the diff stays after a press outside it')
    await ev("__press('s'); true")
    await all(false)
    // In the code End moves the caret: the next scroll is not sent to the end.
    await ev(`(async () => { ${diff}.scrollTop = 0; await new Promise((done) => setTimeout(done, 300)); __press('s'); ${diff}.querySelector('.editor.modified :is(textarea.inputarea, .native-edit-context)').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', code: 'End', bubbles: true })); ${diff}.scrollTop = 200 })()`)
    await sleep(300)
    assert.ok(await ev(`${diff}.scrollTop`) < 1000, 'End in the code does not move the page')
    await ev(`${diff}.scrollTop = 0; true`)
    await all(true)
    for (const [what, go, place] of [
      ['a finding', "__press('j')", "Math.round(document.querySelector('.card').getBoundingClientRect().top)"],
      ['a file', "document.querySelector('.frow[data-anchor=\"file.src/part15.ts\"] .fname').click()", "Math.round(document.querySelector('.file[aria-label=\"src/part15.ts\"]').getBoundingClientRect().top)"]
    ]) {
      const from = async () => { await ev(`__press('k'); true`); await sleep(1700); await ev(`${diff}.scrollTop = 0; true`) }
      if (what === 'a file') { await ev("document.getElementById('tab-files').click(); true"); await wait("document.querySelector('.frow') ? true : undefined") }
      await from()
      await all(true)
      await ev(`${go}; true`)
      await sleep(1700)
      await all(true)
      const want = await ev(place)
      assert.ok(want > 0 && want < 900, `${what}: on screen, at ${want}`)
      await from()
      await ev(`__press('s'); true`)
      await all(false)
      await ev(`(() => { __press('s'); ${go}; return true })()`)
      await sleep(1700)
      await all(true)
      assert.ok(Math.abs(await ev(place) - want) <= 2, `${what}: it is where it goes without a change of the layout (${want}), not ${await ev(place)}`)
    }
  }

  if (what === 'many') {
    const path = (i) => `packages/${deep}/part${String(i).padStart(4, '0')}.ts`
    const file = (i) => `document.querySelector('.file[aria-label="${path(i)}"]')`
    const folded = (i) => ev(`${file(i)}.classList.contains('collapsed')`)
    // On the next load, a review whose files were all opened and which was refreshed since. And Orca's own limit: a message over 64 KiB
    // is refused, here by its JSON, which is about as long.
    await scrollBy(10)
    await wait(`Object.keys(JSON.parse(sessionStorage.getItem('mem') ?? '{}')).some((x) => x.startsWith('view:'))`)
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1')
      const mem = JSON.parse(sessionStorage.getItem('mem')), paths = Array.from({ length: 1000 }, (_, i) => 'packages/${deep}/part' + String(i).padStart(4, '0') + '.ts')
      Object.assign(mem[Object.keys(mem).find((x) => x.startsWith('view:'))], { opened: paths, orderSeen: paths })
      sessionStorage.setItem('mem', JSON.stringify(mem))
    }
    Object.defineProperty(window, 'orca', { configurable: true, set(v) {
      Object.defineProperty(window, 'orca', { value: v, writable: true })
      const { set } = v.storage
      v.storage.set = async (k, value) => {
        if (new TextEncoder().encode(JSON.stringify([k, value])).length > 65_536) throw new Error('message is too large')
        return set(k, value)
      }
    } })` })
    const reload = async () => {
      await ev('window.__left = true')
      await cdp('Page.reload')
      await wait(`!window.__left && !!document.querySelector('.diff .editor.modified .view-line')`)
      await sleep(1500)
    }
    await reload()
    await ev(`${file(0)}.querySelector('.file-head .name').click()`)
    await wait(`${file(0)}.classList.contains('collapsed') || undefined`)
    await scrollBy(700)
    await sleep(600)
    const [line, y] = await ev(`(() => {
      const x = [...${file(1)}.querySelectorAll('.editor.modified .view-line')].find((x) => x.getBoundingClientRect().top > 300)
      return [x.textContent.replaceAll('\\u00a0', ' '), Math.round(x.getBoundingClientRect().top)]
    })()`)
    await reload()
    assert.equal(await folded(0), true, 'the file stays folded')
    assert.equal(await lineAt(line), y, 'the code is where it was')
    const kept = await ev(`(() => { const mem = JSON.parse(sessionStorage.getItem('mem')); return mem[Object.keys(mem).find((x) => x.startsWith('view:'))].opened.length })()`)
    assert.equal(kept, 1000, 'every file opened counts as opened')
  }

  if (what === 'removed') {
    // Orca's view state, as its frame shell and host do it (Orca PR 43144): JSON text, kept as soon as it is set, refused over
    // 16,384 characters or with a number JSON has not, one per tab and pane, there before the first document of the next frame.
    // Only the wait of a burst over 20 a second is left out: Orca commits the newest one before the frame goes.
    // `__cut`: the page gets no word that it goes. A listener from before the page's own.
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
      for (const type of ['pagehide', 'visibilitychange']) addEventListener(type, (e) => window.__cut && e.stopImmediatePropagation(), { capture: true })
      window.__seen = []
      const look = () => {
        const diff = document.querySelector('.diff')
        const x = diff && diff.style.opacity !== '0' && [...diff.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ') === sessionStorage.getItem('look'))
        if (x) window.__seen.push(Math.round(x.getBoundingClientRect().top))
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
      if (sessionStorage.getItem('title')) sessionStorage.setItem('review-document', JSON.stringify({ ...JSON.parse(sessionStorage.getItem('review-document')), title: sessionStorage.getItem('title') }))
      Object.defineProperty(window, 'orca', { configurable: true, set(v) {
        Object.defineProperty(window, 'orca', { value: v, writable: true })
        if (sessionStorage.getItem('old-orca')) return
        const slot = 'view-state:' + (sessionStorage.getItem('pane') ?? 'left')
        let view = JSON.parse(sessionStorage.getItem(slot) ?? 'null')
        v.document.getViewState = () => view
        v.document.setViewState = (state) => {
          const json = state == null ? 'null' : JSON.stringify(state, (_, x) => { if (typeof x === 'number' && !isFinite(x)) throw new TypeError('view state must be JSON'); return x })
          if (json.length > Number(sessionStorage.getItem('limit') ?? 16_384)) throw new RangeError('view state is too long')
          view = JSON.parse(json)
          sessionStorage.setItem(slot, json)
        }
      } })` })
    /** Orca removes the frame in the scroll's own frame, or `later` ms after it, and the tab opens again with `next` set. */
    const remove = async (px, { later = 0, look = '', next = {} } = {}) => {
      await ev(`(async () => {
        document.querySelector('.diff').scrollTop += ${px}
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        await new Promise((done) => setTimeout(done, ${later}))
        window.__left = window.__cut = true
        sessionStorage.setItem('look', ${JSON.stringify(look)})
        for (const [k, v] of Object.entries(${JSON.stringify(next)})) v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v)
      })()`)
      await cdp('Page.reload')
      await wait(`!window.__left && !!document.querySelector('.diff .editor.modified .view-line')`)
      await sleep(1500)
    }
    const line = (n) => `export const step${n} = ${n}`
    await remove(0, { later: 500 }) // from here on with the host above
    await scrollBy(900)
    const y = await lineAt(line(60))
    assert.ok(y > 100 && y < 800, `the line is on screen: ${y}`)
    await sleep(500)
    await remove(100, { look: line(60) })
    assert.equal(await lineAt(line(60)), y - 100, 'the last scroll before the frame went is kept')
    assert.deepEqual(await ev('[...new Set(window.__seen)]'), [y - 100], 'the code shows once, in place')
    await shot('returned')

    // A second pane of the same file: it opens at the stored place, and its later scrolls are the newest in storage.
    await remove(0, { later: 500, next: { pane: 'right' } })
    assert.equal(await lineAt(line(60)), y - 100, 'a new pane opens at the stored place')
    await scrollBy(600)
    const right = await lineAt(line(90))
    assert.ok(right > 100 && right < 800, `the line is on screen: ${right}`)
    await remove(0, { later: 500, next: { pane: 'left' } })
    assert.equal(await lineAt(line(60)), y - 100, 'the left pane has its own place')
    await remove(0, { later: 500, next: { pane: 'right' } })
    assert.equal(await lineAt(line(90)), right, 'and the right one its own')

    // Another review in this tab does not take this one's place, and this one has it again after that.
    await remove(0, { later: 500, next: { title: 'Another review' } })
    assert.equal(await lineAt(line(90)), undefined, 'another review opens at its own place')
    await remove(0, { later: 500, next: { title: null } })
    assert.equal(await lineAt(line(90)), right, 'the first review has its place again')

    // A place Orca refuses: the stored one counts, not the last one Orca took.
    await ev(`sessionStorage.setItem('limit', '10')`)
    await remove(-100, { later: 500 })
    assert.equal(await lineAt(line(90)), right + 100, 'a refused view leaves the stored place')

    // An Orca from before it has the methods.
    await remove(0, { later: 500, next: { 'old-orca': '1' } })
    assert.equal(await ev(`'setViewState' in orca.document`), false)
    await remove(-100, { later: 500 })
    assert.equal(await lineAt(line(90)), right + 200, 'an older Orca has the stored place')
  }

  if (what === 'comments') {
    const wrong = []
    const same = (got, want, about) => { if (!got || Math.abs(got - want) > 1) wrong.push(`${about}: ${got}, not ${want}`) }
    const diff = "document.querySelector('.diff')"
    /** Until neither the scroll nor any height changed in 12 frames in a row, of 600 at most. */
    const still = async () => assert.ok(await ev(`new Promise((done) => {
      let last, same = 0, left = 600
      const next = () => {
        const now = ${diff}.scrollTop + ':' + ${diff}.scrollHeight
        same = now === last ? same + 1 : 0
        last = now
        if (same >= 12 || !left--) done(same >= 12)
        else requestAnimationFrame(next)
      }
      next()
    })`), 'the diff comes to rest')
    const threads = "[...document.querySelectorAll('.diff .gh-thread')].filter((x) => x.offsetHeight).length"
    const come = async () => { await ev('window.__loadPr()'); await wait(`${threads} >= 2`); await still() }
    const file = (path) => `document.querySelector('.file[aria-label="${path}"]')`
    const folded = (path) => ev(`${file(path)}.classList.contains('collapsed')`)
    const fold = (path) => ev(`${file(path)}.querySelector('.file-head .name').click()`)
    const thread = async () => await ev("Math.round(document.querySelector('.file[aria-label=\"src/cart.ts\"] .gh-thread').getBoundingClientRect().top)")
    /** The first whole line of code on screen. Without a file: in any that stays open. */
    const seen = (path = '') => ev(`(() => {
      const { top, bottom } = ${diff}.getBoundingClientRect()
      const x = [...document.querySelectorAll('.file${path && `[aria-label="${path}"]`} .editor.modified .view-line')].find((x) => {
        const y = x.getBoundingClientRect().top
        return /export|return|const|import/.test(x.textContent) && y > top + 50 && y < bottom - 30
      })
      return x && [x.textContent.replaceAll('\\u00a0', ' '), Math.round(x.getBoundingClientRect().top)]
    })()`)
    const to = async (px) => { await ev(`${diff}.scrollTop = ${px}`); await still(); await sleep(500) }
    const open = async () => {
      await ev('window.__left = true')
      await cdp('Page.reload')
      await wait(`!window.__left && !!document.querySelector('.diff .file') && ${diff}.style.opacity !== '0'`)
    }
    /** The tab is opened again: the place is put back, and that is over. GitHub has not answered. */
    const back = async () => {
      await open()
      await sleep(1000)
      await still()
    }
    const stored = () => ev(`(() => { const mem = JSON.parse(sessionStorage.getItem('mem')); return mem[Object.keys(mem).find((x) => x.startsWith('view:'))].scroll.read })()`)
    const held = () => ev(`${diff}.style.overflowAnchor === 'none'`)
    /** The stored place once it is another one than `was`, for three seconds at most: it is stored a moment after the diff is still. */
    const next = async (was) => {
      for (let i = 0; i < 60 && JSON.stringify(await stored()) === JSON.stringify(was); i++) await sleep(50)
      return stored()
    }
    await sleep(1500)
    await come()
    if (await folded('src/checkout.ts')) await fold('src/checkout.ts')
    await still()

    for (const px of [500, 700, 800, 871]) {
      await to(px)
      const [line, y] = await seen()
      await back()
      await come()
      same(await lineAt(line), y, `${px}: ${line}`)
      if (px === 871) await shot('returned')
    }
    // Left again before they came: the place is not lost.
    await to(871)
    const [line, y] = await seen()
    await back()
    await sleep(500)
    await back()
    await come()
    same(await lineAt(line), y, 'after two returns, the first one without an answer')
    // A comment that was read: the top of the diff goes through it.
    await ev(`${diff}.scrollTop += ${await thread()} - ${diff}.getBoundingClientRect().top + 90`)
    await still()
    await sleep(500)
    const card = await thread()
    await back()
    await come()
    same(await thread(), card, 'the comment that was read')
    assert.deepEqual(wrong, []) // the next cases need a kept place
    // A picture in a comment comes later still.
    const comePicture = async (path) => {
      await ev(`(() => {
        const asset = '11111111-1111-4111-8111-111111111111', c = Object.assign(document.createElement('canvas'), { width: 400, height: 160 })
        c.getContext('2d').fillRect(0, 0, 400, 160)
        window.__pictures = { [asset]: { data: c.toDataURL('image/png') } }
        window.__pictureHeld = new Promise((go) => { window.__letGo = go })
        window.__gh.threads().find((x) => x.path === '${path}' && !x.isResolved).comments[0].body = '![picture](https://github.com/user-attachments/assets/' + asset + ')'
      })()`)
      await come()
      await wait('window.__pictureAsks?.length')
      await ev('window.__letGo()')
      await wait("document.querySelector('.diff .gh-thread .pic img')?.naturalWidth")
      await still()
    }
    // In a comment on a line, and in one on the whole file, which is above the code.
    for (const [path, text] of [['src/cart.ts', '  return total'], ['src/checkout.ts', '  const total = base + tax(base)']]) {
      await to(700)
      await back()
      await comePicture(path)
      await ev(`${diff}.scrollTop += ${await lineAt(text)} - 143`)
      await still()
      await sleep(500)
      const under = await lineAt(text)
      await back()
      await comePicture(path)
      same(await lineAt(text), under, `under a comment with a picture: ${path}`)
    }
    // A line of that file, which is folded until the comments open it, is held by its head. Not any more once the person scrolls or opens it.
    for (const [how, move] of [
      ['the wheel', (x, y) => cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: -60 })],
      ['a click on its head', (x, y) => click(x, y)],
      ['a click without a press, as from a screen reader', () => fold('src/checkout.ts')]
    ]) {
      await back()
      const kept = await stored()
      assert.ok(await folded('src/checkout.ts') && kept.file === 'src/checkout.ts' && kept.no, `a line of the folded file is saved: ${JSON.stringify(kept)}`)
      const [x, y] = await ev(`(({ x, y, height }) => [x + 20, y + height / 2])(${file('src/checkout.ts')}.querySelector('.file-head .name').getBoundingClientRect())`)
      assert.ok(await held(), `the line of a folded file is held before ${how}`)
      const mem = await ev("sessionStorage.getItem('mem')")
      await move(x, y)
      await still()
      const now = await next(kept)
      if (now?.file === kept.file && now.no === kept.no && now.y === kept.y) wrong.push(`the line of a folded file is still held after ${how}`)
      await ev(`sessionStorage.setItem('mem', ${JSON.stringify(mem)})`)
    }
    // Marked viewed on GitHub meanwhile: the file that was read folds under its head.
    await to(500)
    await back()
    await ev("window.__gh.viewed['src/cart.ts'] = 'VIEWED'")
    await ev('window.__loadPr()')
    await wait(`${threads} >= 1`)
    await still()
    assert.ok(await folded('src/cart.ts'), 'the viewed file folds')
    const stuck = await ev(`${file('src/cart.ts')}.querySelector('.file-head').getBoundingClientRect().top - ${diff}.getBoundingClientRect().top`)
    if (stuck < -5 || stuck > 60) wrong.push(`its head is at the top: ${stuck}`)
    await back()
    await come()
    if (await folded('src/cart.ts')) await fold('src/cart.ts')
    await still()
    // Scrolled without input, as by a screen reader: the first place Orca gets is already the new one.
    await to(871)
    await back()
    const [first, settled] = await ev(`new Promise((done) => {
      const places = []
      orca.document.setViewState = ({ scroll }) => { if (scroll.diff === Math.round(${diff}.scrollTop)) places.push(JSON.stringify(scroll.read)) }
      setTimeout(() => done([places[0], places.at(-1)]), 800)
      ${diff}.scrollTop -= 200
    })`)
    assert.ok(first, 'Orca gets the place')
    if (first !== settled) wrong.push(`the place after a scroll without input: ${first}, then ${settled}`)
    await come()
    const [width, height] = await ev('[innerWidth, innerHeight]')
    const wide = async (width) => { await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await sleep(300); await still() }
    // The line stays while Orca hides the tab for a moment before the comments come, and in a narrower window (unified: a card above gets taller).
    await to(620)
    await to(620 + await lineAt('  return total') - 143)
    const [shown, shownY] = await seen()
    await back()
    for (const display of ['none', '']) await ev(`document.documentElement.style.display = '${display}'; new Promise((done) => setTimeout(done, 300))`)
    await come()
    same(await lineAt(shown), shownY, `after the tab was hidden: ${shown}`)
    for (const w of [1100, width]) {
      await wide(w)
      same(await lineAt(shown), shownY, `${w} wide: ${shown}`)
    }
    // The worker's quick copy brings the comments, a failed read takes them away (at the end of a diff that got shorter, the
    // line goes down), a later one brings them again: the line is back.
    await sleep(500)
    await ev("sessionStorage.setItem('seed', JSON.stringify({ copy: true }))")
    await back()
    await ev("sessionStorage.removeItem('seed')")
    same(await lineAt(shown), shownY, `with the quick copy: ${shown}`)
    await ev("window.__handlers['gh.load'] = async () => { throw new Error('\\u2063i18n:gh.err.auth') }; window.__loadPr(window.__handlers['gh.load']()); 0")
    await wait(`${threads} === 0`)
    await still()
    await ev("window.__handlers['gh.load'] = window.__handlers['gh.reload']; dispatchEvent(new Event('focus'))")
    await wait(`${threads} >= 1`)
    await still()
    same(await lineAt(shown), shownY, `after a later read: ${shown}`)
    // Inside a long comment no line is on screen to hold: the code that shows without it stays, also as the comment comes.
    const was = JSON.parse(await ev('window.__text')), cart = was.files.find((x) => x.path === 'src/cart.ts')
    const long = { path: 'src/long.ts', status: 'added', hunks: [{ header: '@@ -0,0 +1,200 @@', lines: Array.from({ length: 200 }, (_, i) => ({ type: 'add', newNo: i + 1, text: `export const long${i + 1} = ${i + 1}` })) }] }
    const text = (files) => JSON.stringify({ ...was, files, findings: files.map((x) => { const line = x.hunks[0].lines.find((l) => l.newNo).newNo; return { ...was.findings[0], id: x.path, file: x.path, line, endLine: line } }) })
    const longer = () => ev("window.__gh.threads().find((x) => x.path === 'src/cart.ts' && !x.isResolved).comments[0].body = Array.from({ length: 80 }, (_, i) => 'Paragraph ' + i).join('\\n\\n'); 0")
    const long1 = "[...document.querySelectorAll('.diff .gh-thread')].find((x) => x.textContent.includes('Paragraph 0'))"
    await ev(`sessionStorage.setItem('review-document', ${JSON.stringify(text([cart, long]))})`)
    await open()
    await longer()
    await ev('window.__loadPr()')
    await wait(`!!${long1}`)
    await ev(`${diff}.scrollTop += ${long1}.getBoundingClientRect().top - ${diff}.getBoundingClientRect().top + 900`)
    await still()
    await sleep(500)
    await back()
    assert.ok(!(await held()), 'a place inside a long comment is not held')
    const [other, otherY] = await seen(long.path)
    await longer()
    await ev('window.__loadPr()')
    await wait(`${file(cart.path)}.querySelector('.gh-thread')`)
    await still()
    same(await lineAt(other), otherY, `as the long comment comes: ${other}`)
    // The agent writes the review again without the file, or the line, that is held: it is let go, and not the stored place any more.
    const shorter = { ...cart, hunks: [{ ...cart.hunks[0], header: '@@ -1 +1 @@', lines: cart.hunks[0].lines.filter((x) => x.type === 'ctx').slice(0, 1) }] }
    for (const [what, files] of [['file', [long]], ['line', [shorter, long]]]) {
      await open()
      await to(620)
      await to(620 + await lineAt('  return total') - 143)
      const read = await stored(), { file: path, no } = read
      assert.ok(path === cart.path && no > 1, `a line of the file is read: ${path}:${no}`)
      await back()
      await ev(`window.__replace(${JSON.stringify(text(files))})`)
      await still()
      const kept = await next(read)
      if (await held() || (kept?.file === path && kept.no === no)) wrong.push(`the ${what} is gone, but kept: ${JSON.stringify(kept)}`)
    }
    await ev("sessionStorage.removeItem('review-document')")
    await open()
    await come()
    // Another review in the same tab.
    await to(871)
    await back()
    await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...was, id: 'another', title: 'Another review' }))})`)
    if (await held()) wrong.push('another review is still held at the place of the one before')
    await open()
    await come()
    assert.deepEqual(wrong, [])
    // Where the person went meanwhile.
    const { x, top } = await ev(`(({ x, y: top, width }) => ({ x: x + width / 2, top }))(${diff}.getBoundingClientRect())`)
    const wheel = (deltaY) => cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y: top + 300, deltaX: 0, deltaY })
    for (const [how, move] of [
      ['the wheel', () => wheel(-330)],
      ['a key', async () => { await key('K', 'KeyK', 8); await sleep(600) }],
      ['a click', async () => { const [, y] = await seen(); await click(x, y + 8) }]
    ]) {
      await to(how === 'a click' ? 300 : 871)
      await back()
      const was = await ev(`${diff}.scrollTop`)
      await move()
      await still()
      if (how !== 'a click') assert.notEqual(await ev(`${diff}.scrollTop`), was, `${how} scrolls`)
      // The key goes to a file's head: that one stays.
      const head = (path) => ev(`(() => {
        const edge = ${diff}.getBoundingClientRect().top - 10
        const x = [...document.querySelectorAll('.diff .file')].find((x) => ${path ? `x.ariaLabel === '${path}'` : 'x.getBoundingClientRect().top > edge'})
        return [x.ariaLabel, Math.round(x.getBoundingClientRect().top)]
      })()`)
      const [is, y] = how === 'a key' ? await head() : await seen()
      await sleep(500)
      await come()
      same(how === 'a key' ? (await head(is))[1] : await lineAt(is), y, `after ${how}: ${is}`)
    }
    // The file above folded.
    await to(0)
    await fold('src/cart.ts')
    await still()
    await ev(`${diff}.scrollTop += ${file('src/checkout.ts')}.getBoundingClientRect().top - ${diff}.getBoundingClientRect().top + 60`)
    await still()
    await sleep(500)
    const [below, at] = await seen('src/checkout.ts')
    await back()
    await ev('window.__loadPr()')
    await wait(`${threads} >= 1`)
    await still()
    assert.ok(await folded('src/cart.ts'), 'the file stays folded')
    same(await lineAt(below), at, `under a folded file: ${below}`)
    assert.deepEqual(wrong, [])
  }

  if (what === 'wrapped') {
    const diff = "document.querySelector('.diff')", file = (path) => `document.querySelector('.file[aria-label="${path}"]')`
    const wide = async (width) => { await cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(800) }
    /** The words of the long line on screen, first to last. */
    const words = (path) => ev(`(() => {
      const { top, bottom } = ${diff}.getBoundingClientRect(), edge = top + ${file(path)}.querySelector('.file-head').offsetHeight, all = []
      const texts = document.createTreeWalker(${file(path)}, NodeFilter.SHOW_TEXT)
      for (let text; text = texts.nextNode();) for (const m of text.data.matchAll(/\\bword\\d+\\b/g)) {
        const range = document.createRange()
        range.setStart(text, m.index)
        range.setEnd(text, m.index + m[0].length)
        const y = range.getBoundingClientRect().top
        if (y >= edge && y < bottom - 20) all.push(Number(m[0].slice(4)))
      }
      return all.sort((a, b) => a - b)
    })()`)
    const back = async () => {
      // The frame that is left has saved its place, and does not see the new width.
      const mem = await ev("sessionStorage.getItem('mem')")
      return async (width) => {
        await wide(width)
        await ev(`sessionStorage.setItem('mem', ${JSON.stringify(mem)}), window.__left = true`)
        await cdp('Page.reload')
        await wait(`!window.__left && !!document.querySelector('.diff .file') && ${diff}.style.opacity !== '0'`)
        await sleep(1200)
      }
    }
    const held = () => ev(`${diff}.style.overflowAnchor === 'none'`)
    const wrong = []
    await sleep(1500)
    for (const path of ['src/new.ts', 'src/old.ts']) {
      await wide(1400)
      await ev(`${file(path)}.scrollIntoView()`)
      await sleep(500)
      await scrollBy(700)
      await sleep(800)
      const [read] = await words(path)
      assert.ok(read > 20, `inside the long line: ${path} from word ${read}`)
      await shot(`${path.slice(4, 7)}-left`)
      await (await back())(900)
      const now = await words(path)
      if (!now.includes(read)) wrong.push(`${path}: word ${read} was read, but ${now[0]} to ${now.at(-1)} are on screen`)
      if (await held()) wrong.push(`${path}: held inside a long line`)
      await shot(`${path.slice(4, 7)}-returned`)
    }
    // The last line of the first hunk is half under the file's head: the first whole row is the head of the second hunk.
    await wide(1400)
    await ev(`${file('src/hunks.ts')}.scrollIntoView()`)
    await sleep(500)
    await scrollBy(await lineAt('export const first30 = 30') - await ev(`${diff}.getBoundingClientRect().top + ${file('src/hunks.ts')}.querySelector('.file-head').offsetHeight`) + 9)
    await sleep(800)
    assert.equal((await words('src/hunks.ts'))[0], 0, 'the long line starts on screen')
    await (await back())(900)
    const [first] = await words('src/hunks.ts')
    if (first !== 0) wrong.push(`src/hunks.ts: the long line was read from its start, but starts at word ${first}`)
    if (await held()) wrong.push('src/hunks.ts: held at a hunk')
    // The folded file is the first thing on screen.
    await wide(1400)
    await ev(`${file('src/gone.ts')}.classList.contains('collapsed') || ${file('src/gone.ts')}.querySelector('.file-head .name').click()`)
    await wait(`${file('src/gone.ts')}.classList.contains('collapsed')`)
    await sleep(500)
    const head = `Math.round(${file('src/gone.ts')}.getBoundingClientRect().top)`
    await scrollBy(await ev(`${head} - ${diff}.getBoundingClientRect().top - 8`))
    await sleep(800)
    const y = await ev(head)
    await (await back())(1400)
    if (await ev(head) !== y) wrong.push(`the folded file: ${await ev(head)}, not ${y}`)
    if (await held()) wrong.push('the head of a folded file is held')
    assert.deepEqual(wrong, [])
  }

  if (what === 'walk') {
    await wait(`!!document.querySelector('.diff #card-read')`)
    await sleep(1000)
    await ev('document.activeElement.blur()')
    await key('e', 'KeyE')
    await wait(`[...document.querySelectorAll('.walk-host .view-line')].some((x) => x.textContent.includes('step4'))`)
    await sleep(1200)
    const place = `(() => { const host = document.querySelector('.walk-host').getBoundingClientRect(), x = document.querySelector('.walk-host .walk-line')?.getBoundingClientRect(); return x && Math.round(100 * (x.top - host.top) / host.height) })()`
    const next = (then = '') => ev(`(async () => {
      const { editor } = await import('/vendor/monaco/monaco.js')
      const ed = editor.getEditors().find((x) => x.getDomNode().closest('.walk-host'))
      const moving = ed.onDidScrollChange(() => {
        moving.dispose()
        // Not in this event: the scroll goes on after it.
        setTimeout(() => { ${then} })
      })
      document.querySelector('[data-anchor="walk.next"]').click()
    })()`)
    await next()
    await sleep(1300)
    const arrives = await ev(place)
    assert.ok(arrives > 20 && arrives < 80, `the step is in the middle: ${arrives}`)
    await ev(`document.querySelector('.narration [aria-keyshortcuts="ArrowLeft"]').click()`)
    await sleep(1300)
    // The agent writes the review again just then.
    await next(`const r = JSON.parse(window.__text)
        r.files[0].content.head += '// Written again\\n'
        window.__replace(JSON.stringify(r))`)
    await sleep(1300)
    await shot('arrived')
    assert.ok(await ev(`(async () => (await import('/vendor/monaco/monaco.js')).editor.getEditors().find((x) => x.getDomNode().closest('.walk-host')).getModel().getValue().includes('Written again'))()`), 'the new text is shown')
    assert.equal(await ev(place), arrives, 'the step arrives all the same')
  }
  assert.deepEqual(logs.filter((x) => x.startsWith('EXC ')), [], 'uncaught browser errors')
  console.log(`PASS reading-place ${what}`)
}
