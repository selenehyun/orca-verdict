// The place one was reading (node scripts/shots/real.mjs off sample unified reading-place <what>), on invented code:
//   github  GitHub's lines above the code and its button on a card come late: the code stays where it is on screen
//   many    1,000 files with long paths: what was folded and where the code was are there on a return
//   removed Orca removes the frame right after a scroll: the place is there on a return, for each split pane its own
//   comments the comments of GitHub come after the code was put back (GH=remote LOCAL=intent-late, sandbox-pr1-finding): the code, or
//           the comment, stays where it was read, and where the person went meanwhile
//   walk    the file of a walkthrough's step is read again while the code glides to it: it still arrives
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const code = (n, name = 'step') => Array.from({ length: n }, (_, i) => `export const ${name}${i + 1} = ${i + 1}`)
const added = (lines) => [{ header: `@@ -0,0 +1,${lines.length} @@`, lines: lines.map((text, i) => ({ type: 'add', newNo: i + 1, text })) }]
const deep = Array.from({ length: 6 }, (_, i) => `a-rather-long-folder-name-${i}`).join('/')

/** The review the page opens with. */
export function seed(what) {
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
    /** The first read of GitHub, which waits for this, fails, and so do the next ones. */
    const fail = (code) => ev(`window.__handlers['gh.load'] = async () => { throw new Error('\\u2063i18n:gh.err.${code}') }; window.__loadPr(window.__handlers['gh.load']()); 0`)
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
    /** The tab is opened again: the place is put back and held (the browser's own anchoring is off from then on). GitHub has not answered. */
    const back = async () => {
      await open()
      await wait(`${diff}.style.overflowAnchor === 'none'`)
      await still()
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
    // The agent writes the review again without the file (its cards can stay), or the lines, being read: that place is not kept, nor gone
    // back to. The code on screen then stays when they come back. The place is held after a return, or since another file folded.
    const stored = () => ev(`(() => { const mem = JSON.parse(sessionStorage.getItem('mem')); return mem[Object.keys(mem).find((x) => x.startsWith('view:'))].scroll.read })()`)
    /** The line that was read is not the stored one any more, 3 seconds later at most. */
    const dropped = async (about, last = 1) => {
      let kept
      for (let i = 0; i < 60 && (kept = await stored())?.file === 'src/cart.ts' && kept.no > last; i++) await sleep(50)
      if (kept?.file === 'src/cart.ts' && kept.no > last) wrong.push(`${about}, but kept: ${JSON.stringify(kept)}`)
    }
    const was = JSON.parse(await ev('window.__text')), cart = was.files.find((x) => x.path === 'src/cart.ts')
    const shorter = { ...cart, hunks: [{ ...cart.hunks[0], header: '@@ -1 +1 @@', lines: cart.hunks[0].lines.filter((x) => x.type === 'ctx').slice(0, 1) }] }
    const long = { path: 'src/long.ts', status: 'added', hunks: [{ header: '@@ -0,0 +1,200 @@', lines: Array.from({ length: 200 }, (_, i) => ({ type: 'add', newNo: i + 1, text: `export const long${i + 1} = ${i + 1}` })) }] }
    const text = (files, notes = []) => JSON.stringify({ ...was, files, notes, findings: files.map((x) => { const line = x.hunks[0].lines.find((l) => l.newNo).newNo; return { ...was.findings[0], id: x.path, file: x.path, line, endLine: line } }) })
    const write = async (...review) => {
      await ev(`window.__replace(${JSON.stringify(text(...review))})`)
      await wait(`!!${file(long.path)}`)
      await still()
      await sleep(500)
    }
    for (const [what, ...left] of [['file', [long]], ['code', [long], [{ id: 'note', file: cart.path, line: 1, text: 'A note.', at: '2026-01-01T00:00:00Z' }]], ['line', [shorter, long]], ['file after a fold', [long]]]) {
      await to(871)
      const { file: path, no } = await stored()
      assert.ok(path === cart.path && no > 1, `a line of the file is read: ${path}:${no}`)
      const mem = await ev("sessionStorage.getItem('mem')")
      await (what.endsWith('fold') ? fold('src/checkout.ts') : back())
      await write(...left)
      await dropped(`the ${what} is gone`)
      const [line, y] = await seen(long.path)
      await write([cart, long])
      same(await lineAt(line), y, `the ${what} comes back: ${line}`)
      await ev(`sessionStorage.setItem('mem', ${JSON.stringify(mem)})`) // the next cases need a file that opens by itself
      await open()
      await come()
    }
    // The held line stays, but its file ends above the screen now, with nothing scrolled: the next file's code is drawn at its place all the same.
    await ev(`sessionStorage.setItem('review-document', ${JSON.stringify(text([cart, long]))})`)
    await open()
    await to(620)
    await back()
    await write([shorter, long])
    const [next, nextY] = await seen(long.path)
    await ev(`${diff}.dispatchEvent(new Event('scroll'))`)
    same(await lineAt(next), nextY, `drawn at its place: ${next}`)
    await ev("sessionStorage.removeItem('review-document')")
    await open()
    await come()
    // Orca hides the tab for a moment before the comments come: the diff has no size and no scroll meanwhile.
    await to(871)
    const [shown, shownY] = await seen()
    await back()
    for (const display of ['none', '']) await ev(`document.documentElement.style.display = '${display}'; new Promise((done) => setTimeout(done, 300))`)
    await come()
    same(await lineAt(shown), shownY, `after the tab was hidden: ${shown}`)
    // A long comment was read, the line it is on far above the screen. It is deleted on GitHub while away, or once it is back: the place waits for
    // the comments, and then a line on screen is the stored one. So it is once the read of them failed, but the comment's place is still gone back to
    // when a later read brings it.
    const long1 = "[...document.querySelectorAll('.diff .gh-thread')].find((x) => x.textContent.includes('Paragraph 0'))"
    const longer = () => ev("window.__gh.threads().find((x) => x.path === 'src/cart.ts' && !x.isResolved).comments[0].body = Array.from({ length: 80 }, (_, i) => 'Paragraph ' + i).join('\\n\\n'); 0")
    const deleted = () => ev("window.__gh.threads().splice(0, 2); 0") // both of src/cart.ts
    await ev(`sessionStorage.setItem('review-document', ${JSON.stringify(text([cart, was.files.find((x) => x.path === 'src/checkout.ts'), long]))})`)
    for (const when of ['away', 'copy away', 'back', 'auth', 'network', 'copy']) {
      await open()
      await longer()
      await come()
      await ev(`${diff}.scrollTop += ${long1}.getBoundingClientRect().top - ${diff}.getBoundingClientRect().top + 900`)
      await still()
      await sleep(500)
      const read = await stored()
      assert.ok(read.file === 'src/cart.ts' && read.y < -600, `the comment is read: ${JSON.stringify(read)}`)
      const commentTop = () => ev(`Math.round(${long1}.getBoundingClientRect().top)`), before = await commentTop()
      if (when.startsWith('copy')) await ev("sessionStorage.setItem('seed', JSON.stringify({ copy: true }))") // the worker's quick copy, without that comment, comes first
      await back()
      await ev("sessionStorage.removeItem('seed')")
      const waits = async (about) => { await sleep(500); assert.deepEqual(await stored(), read, about) }
      await waits('it waits for the comments')
      const onScreen = async (about) => {
        await sleep(1000)
        const kept = await stored()
        const [from, to, height] = await ev(`(() => { const x = ${file(kept.file)}.getBoundingClientRect(), y = ${diff}.getBoundingClientRect(); return [x.top - y.top, x.bottom - y.top, y.height] })()`)
        if ((kept.file === read.file && kept.no === read.no) || to <= 0 || from >= height || kept.y < -100) wrong.push(`${about}, but kept: ${JSON.stringify(kept)}, its file at ${from} to ${to}`)
      }
      const code = (await seen(long.path))[0].replace(/\d+/g, (n) => +n + 5), at = await lineAt(code) // the message of a failure can cover the first ones
      const again = () => ev("window.__pon['gh.reopened'].forEach((fn) => fn({ owner: 'selenehyun', repo: 'verdict-sandbox', number: 1 }))")
      if (['auth', 'network', 'copy'].includes(when)) {
        await longer()
        await fail(when === 'network' ? when : 'auth')
        await onScreen(`the comments were not read (${when})`)
        same(await lineAt(code), at, `the code on screen, as the read fails (${when})`)
        assert.ok(!(await ev(`!!${long1}`)), 'no comment came')
        // A narrower window makes a card above taller (unified): the code stays, and so it does as the window is wide again.
        const [width, height] = await ev('[innerWidth, innerHeight]')
        for (const w of [1100, width]) {
          await cdp('Emulation.setDeviceMetricsOverride', { width: w, height, deviceScaleFactor: 1, mobile: false })
          await sleep(500)
          await still()
          same(await lineAt(code), at, `the code on screen, ${w} wide after a failed read (${when})`)
        }
        await ev("window.__handlers['gh.load'] = window.__handlers['gh.reload']; 0")
        if (when !== 'network') await ev("dispatchEvent(new Event('focus'))") // that one is read again by itself, 3 seconds after it failed
        await wait(`!!${long1}`)
        await still()
        same(await commentTop(), before, `the comment that was read, after a failed read (${when})`)
        await waits('its place is the stored one again')
        continue
      }
      await (when === 'back' ? longer() : deleted())
      await ev('window.__loadPr()')
      await wait(`${threads} >= 1`)
      await still()
      if (when === 'back') {
        await waits('the comment is there')
        await deleted()
        await again()
        await wait(`!${long1}`)
        await still()
      }
      await onScreen(`the comment was deleted (${when})`)
      if (when !== 'back') {
        assert.ok(await ev(`!${file('src/cart.ts')}.querySelector('.gh-thread')`), 'its comments are gone')
        same(await lineAt(code), at, `the code on screen, as the comments come without it (${when})`)
      }
    }
    await ev("sessionStorage.removeItem('review-document')")
    await open()
    await come()
    // Only the number of the line goes, and every height stays: nothing scrolls or changes size.
    const later = { ...cart, hunks: [{ header: '@@ -101,16 +101,14 @@', lines: cart.hunks[0].lines.map((x) => ({ ...x, ...(x.oldNo ? { oldNo: x.oldNo + 100 } : {}), ...(x.newNo ? { newNo: x.newNo + 100 } : {}) })) }] }
    await ev(`sessionStorage.setItem('review-document', ${JSON.stringify(text([later, long]))})`)
    await open()
    await to(560) // the last case ended at 620: no new place would be stored
    await to(620)
    assert.ok((await stored()).no > 100, 'a line of the later hunk is read')
    await back()
    await write([cart, long])
    await dropped('the number is gone', 14)
    // The file goes as something scrolls the diff without input, just after or just before: the hold ends all the same.
    for (const order of [['go', 'scroll'], ['scroll', 'go']]) {
      await ev(`sessionStorage.setItem('review-document', ${JSON.stringify(text([cart, long]))})`)
      await open()
      await to(620)
      await back()
      await ev(`(() => { const go = () => window.__replace(${JSON.stringify(text([long]))}), scroll = () => { ${diff}.scrollTop -= 100 }; ${order.map((x) => `${x}()`).join('; ')} })()`)
      await still()
      if (await ev(`${diff}.style.overflowAnchor`) === 'none') wrong.push(`still held after ${order.join(', then ')}`)
    }
    // The file goes while only its head is held, since it folded or after a return: the diff does not follow it below the new one.
    for (const how of ['fold', 'return']) {
      const mem = await ev("sessionStorage.getItem('mem')")
      await open()
      await to(30)
      await fold(cart.path)
      await still()
      await sleep(500)
      if (how === 'return') await back()
      await write([long])
      const top = await ev(`${diff}.scrollTop`)
      if (top > 100) wrong.push(`the file went with its head held after a ${how}: scrolled to ${top}`)
      await ev(`sessionStorage.setItem('mem', ${JSON.stringify(mem)})`)
    }
    // Saved before the scroll event comes, as when the frame goes at once: the new place, not the held line.
    await open()
    await to(620)
    await back()
    const left = await ev(`(() => {
      ${diff}.dispatchEvent(new Event('scroll')) // a save is on its way: only then does the frame save as it goes
      const reads = []
      orca.document.setViewState = (x) => { reads.push(x.scroll.read) }
      ${diff}.scrollTop = 1500
      dispatchEvent(new Event('pagehide'))
      return reads
    })()`)
    if (!left.length || left.some((x) => x?.file !== long.path)) wrong.push(`left at once after a scroll, but Orca got: ${JSON.stringify(left)}`)
    await ev("sessionStorage.removeItem('review-document')")
    await open()
    await come()
    // Gone before the tab is opened again, and another review in the same tab.
    await to(871)
    await ev(`sessionStorage.setItem('review-document', ${JSON.stringify(JSON.stringify({ ...was, files: was.files.filter((x) => x.path !== 'src/cart.ts'), findings: [] }))})`)
    await open()
    await dropped('the file was gone on the return')
    await ev("sessionStorage.removeItem('review-document')")
    await open()
    await come()
    await to(871)
    await back()
    if (await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...was, id: 'another', title: 'Another review' }))}); ${diff}.style.overflowAnchor`) === 'none') wrong.push('another review is still held at the place of the one before')
    await open()
    await come()
    assert.deepEqual(wrong, [])
    // Where the person went meanwhile.
    const { x, top, width, height } = await ev(`(({ x, y: top, width }) => ({ x: x + width / 2, top, width: innerWidth, height: innerHeight }))(${diff}.getBoundingClientRect())`)
    const wheel = (deltaY) => cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y: top + 300, deltaX: 0, deltaY })
    for (const [how, move] of [
      ['the wheel', () => wheel(-330)],
      // The last lines of a file at the top of the diff: its comment comes above them.
      ['the wheel to the end of a file', async () => wheel(await ev(`${file('src/cart.ts')}.getBoundingClientRect().bottom`) - top - 44)],
      ['a key', async () => { await key('K', 'KeyK', 8); await sleep(600) }],
      ['a click', async () => { const [, y] = await seen(); await click(x, y + 8) }]
    ]) {
      // In a low window the page is long enough to go to the end of the file.
      await cdp('Emulation.setDeviceMetricsOverride', { width, height: how.endsWith('file') ? 480 : height, deviceScaleFactor: 1, mobile: false })
      await still()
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
      const [is, y] = how === 'a key' ? await head() : how.endsWith('file') ? ['  return total', await lineAt('  return total')] : await seen()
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
