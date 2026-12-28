// The place one was reading (node scripts/shots/real.mjs off sample unified reading-place <what>), on invented code:
//   github  GitHub's lines above the code and its button on a card come late: the code stays where it is on screen
//   many    1,000 files with long paths: what was folded and where the code was are there on a return
//   removed Orca removes the frame right after a scroll: the place is there on a return, for each split pane its own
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

export async function scene({ ev, cdp, key, sleep, OUT, logs, what }) {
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
