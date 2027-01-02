// The history of selected lines on the real screen, over the invented shop of the symbols scene. The page asks; what a clone and GitHub would say is here.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { REVIEW_EXT } from '../../src/build.mjs'

const hunk = (at, ...lines) => {
  const [oldNo, newNo] = at
  let [o, n] = at
  return [{ header: `@@ -${oldNo} +${newNo} @@`, lines: lines.map((l) => ({ type: l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : 'ctx', text: l.slice(1), ...(l[0] === '+' ? {} : { oldNo: o++ }), ...(l[0] === '-' ? {} : { newNo: n++ }) })) }]
}
const pull = (number, title) => ({ number, title, url: `https://github.com/acme/shop/pull/${number}` })
const path = 'src/checkout.ts'
const rows = [
  { sha: '1f'.repeat(20), author: 'Mina Park', date: '2026-11-18T09:12:00Z', subject: 'Move the flat rate into billing (#214)', path, hunks: hunk([4, 4], ' export function checkout(cart: Cart) {', '-  const tax = cart.total * 0.1', '+\tconst tax = flatTax(cart.total)', '   return cart.total + tax'), pull: pull(214, 'Move the flat rate into billing') },
  { sha: '2e'.repeat(20), author: 'Jonas Weber', date: '2026-08-02T15:40:00Z', subject: 'Round tax down for small carts', path, hunks: hunk([4, 4], ' export function checkout(cart: Cart) {', '-  const tax = Math.round(cart.total * 0.1)', '+  const tax = cart.total * 0.1', '   return cart.total + tax'), pull: pull(187, 'Fix totals that are off by one cent') },
  { sha: '3d'.repeat(20), author: 'Mina Park', date: '2025-12-11T11:05:00Z', subject: 'Add checkout', path, lines: ['  return cart.total + tax'], pull: pull(12, 'Add checkout') }
]
/** From GitHub, where the file had another name. */
const patch = { path: 'src/cart/checkout.ts', on: [3], hunks: hunk([0, 2], '+  const tax = Math.round(cart.total * 0.1)', '+  return cart.total + tax') }
const comment = (id, author, body, createdAt, diffHunk) => ({ id, author, body, createdAt, url: '', state: 'SUBMITTED', viewerCanUpdate: false, viewerCanDelete: false, ...(diffHunk ? { diffHunk } : {}) })
const thread = (id, diffHunk, comments) => ({ id, path, subjectType: 'LINE', line: 5, startLine: null, diffSide: 'RIGHT', startDiffSide: null, originalLine: 5, originalStartLine: null, isResolved: true, isOutdated: false, viewerCanReply: false, viewerCanResolve: false, viewerCanUnresolve: false, comments: comments(diffHunk) })
const threads = [
  thread('t1', '@@ -5,1 +5,1 @@\n-  const tax = Math.round(cart.total * 0.1)\n+  const tax = cart.total * 0.1', (at) => [
    comment('c1', 'priya-n', 'Rounding here loses a cent on small carts, and the invoice rounds again. Can we round **once**, on the invoice?', '2026-08-01T10:00:00Z', at),
    comment('c2', 'jonas-w', 'Yes. `checkout` keeps the exact amount now.', '2026-08-01T11:30:00Z')
  ]),
  thread('t2', '@@ -5,1 +5,1 @@\n+  const elsewhere = 1', (at) => [comment('c3', 'priya-n', 'Not about these lines.', '2026-08-01T10:00:00Z', at)])
]

export async function scene({ ev, cdp, click, key, sleep, OUT, logs, name, narrow, orcaColors }) {
  // The fixture commits are dated. Keep their relative ages while letting time advance within the scene.
  await ev(`(() => {
    const now = Date.now
    const offset = Date.parse('2026-12-31T12:00:00Z') - now()
    Date.now = () => now() + offset
  })()`)
  const wait = async (expr) => {
    for (let i = 0; i < 80; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(50)
    }
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  const painted = () => ev('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
  const capture = async (stage) => {
    await painted()
    await ev(`Promise.allSettled([...document.querySelectorAll('[data-slot="tooltip-content"]')].flatMap(el => el.getAnimations().map(a => a.finished))).then(() => true)`)
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(OUT, `line-history-${name}-${stage}.png`), Buffer.from(data, 'base64'))
  }
  const real = async (key, windowsVirtualKeyCode, text) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode, ...(text && type === 'keyDown' ? { text } : {}) }) }
  /** The middle of a line of code on screen, and of its end. */
  const line = (text) => wait(`(() => {
    for (const row of document.querySelectorAll('.view-line')) {
      if (!row.checkVisibility() || !row.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)})) continue
      const b = row.querySelector('span').getBoundingClientRect(), y = b.y + b.height / 2
      const edge = Math.min(innerWidth, row.closest('.monaco-scrollable-element')?.getBoundingClientRect().right ?? innerWidth)
      if (b.width && row.contains(document.elementFromPoint(b.x + 30, y))) return [b.x + 30, y, Math.min(b.x + Math.min(b.width, 200) - 4, edge - 16)]
    }
  })()`)
  const select = async (text) => {
    const [x, y, end] = await line(text)
    for (const [type, at] of [['mousePressed', x], ['mouseMoved', end], ['mouseReleased', end]]) await cdp('Input.dispatchMouseEvent', { type, x: at, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
  }
  const box = '.line-history'
  const closed = () => wait(`!document.querySelector('${box}')`)
  /** The commit the keyboard is on. Its PR's number is on the chip, not in the subject. */
  const chosen = `document.activeElement?.closest('${box} .lh-commit')?.querySelector('b').textContent`
  const subjects = rows.map((r) => r.subject.replace(' (#214)', ''))
  /** Scrolls the timeline alone: scrollIntoView moves the editor around it too. */
  const into = (el) => ev(`(() => { const b = document.querySelector('${box} .lh-body'); b.scrollTop += ${el}.getBoundingClientRect().top - b.getBoundingClientRect().top - 40 })()`)
  const count = (n) => wait(`document.querySelectorAll('${box} .lh-commit').length === ${n}`)
  const height = () => ev(`document.querySelector('${box}').offsetHeight`)
  const button = `document.querySelector('.gh-sel button:last-child')`

  /** Who last changed a line, at its end. */
  const notes = async () => {
    const note = `document.querySelector('.line-note')`
    const card = `document.querySelector('.line-card:popover-open')`
    const none = () => wait(`!${note} || !${note}.checkVisibility({ visibilityProperty: true })`)
    const at = (el) => ev(`(() => { const b = ${el}.getBoundingClientRect(); return [b.x + 20, b.y + b.height / 2] })()`)
    const move = (x, y) => cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    // The pointer alone asks nothing.
    // In split the new line fills its side; the one it took the place of has room.
    const split = name.includes('split')
    const code = split ? 'flatTax(cart.total)' : 'taxFor(cart.region)'
    const [x, y] = await line(code)
    await move(x, y)
    await sleep(600)
    assert.equal(await ev('__lines.length'), 0)
    await click(x, y)
    if (narrow) {
      // No room beside the code: left out.
      await wait('__lines.length === 1')
      await sleep(300)
      assert.equal(await ev(`${note}?.getBoundingClientRect().width || 0`), 0)
      await real('Escape', 27)
      return
    }
    await wait(`${note}?.checkVisibility({ visibilityProperty: true })`)
    assert.match(await ev(`${note}.textContent`), /^Mina Park, (1 month ago|1개월 전) · Move the flat rate into billing \(#214\)$/)
    // The lines the new ones took the place of, before the change.
    assert.deepEqual(await ev('[__lines[0].path, __lines[0].line, __lines[0].endLine]'), [path, ...(split ? [5, 5] : [4, 6])])
    assert.deepEqual((await line(code)).slice(0, 2), [x, y], 'the code stays where it is')
    assert.ok(await ev(`(() => {
      const row = [...document.querySelectorAll('.view-line')].find((el) => el.textContent.replaceAll('\\u00a0', ' ').includes('${code}'))
      return ${note}.getBoundingClientRect().left > row.querySelector('span').getBoundingClientRect().right + 8 && ${note}.getBoundingClientRect().right <= row.closest('.editor').getBoundingClientRect().right
    })()`), 'after the code, inside the file')
    await capture('note')

    // The pointer on it: the card, which stays while the pointer goes into it.
    await move(...await at(note))
    await wait(`!!${card}`)
    assert.deepEqual(await ev(`[...${card}.querySelectorAll('mark')].map((x) => x.textContent)`), ['  ', ' * 0.1', '\t', 'flatTax(', ')'])
    await wait(`!!${card}.querySelector('[class^=mtk]')`)
    await capture('card')
    const chip = '.line-card .gh-badge'
    const hoverChip = async () => {
      const b = await ev(`document.querySelector('${chip}').getBoundingClientRect().toJSON()`)
      await move(b.x + b.width / 2, b.y + b.height / 2)
      await wait(`document.querySelector('${chip}').matches(':hover')`)
    }
    if (name.startsWith('dark')) {
      await readable('the PR number in the line card at rest', chip)
      await hoverChip()
      await readable('the PR number in the line card under the pointer', chip)
    }
    await move(...await at(`${card}.querySelector('.lh-diff')`))
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] })
    const decoration = () => ev(`getComputedStyle(document.querySelector('${chip}')).textDecorationLine`)
    assert.equal(await decoration(), 'none')
    await hoverChip()
    assert.equal(await decoration(), 'underline', 'the PR chip responds to the pointer in forced colours')
    await cdp('Emulation.setEmulatedMedia', { features: [] })
    await move(...await at(`${card}.querySelector('.lh-diff')`))
    await sleep(500)
    assert.equal(await ev(`!!${card}`), true)
    await move(x, y)
    await wait(`!${card}`)

    // By the keyboard: Tab goes from the code to the text, and on into the card. Esc is back in the code.
    await ev(`${note}.closest('.monaco-editor').querySelector('.inputarea, .native-edit-context').focus()`)
    for (let i = 0; i < 12 && !await ev(`document.activeElement === ${note}`); i++) await real('Tab', 9)
    await wait(`document.activeElement === ${note} && !!${card} && ${note}.ariaExpanded === 'true'`)
    await real('Tab', 9)
    await wait(`document.activeElement.matches('.line-card .gh-badge')`)
    await real('Escape', 27)
    await wait(`!${card} && document.activeElement.matches('.monaco-editor :is(.inputarea, .native-edit-context)')`)

    // Another line has it instead, and one of the same change is known by now.
    await ev(`window.__previousNote = ${note}`)
    await real('ArrowDown', 40)
    await wait('!window.__previousNote.isConnected')
    await wait(`${note}?.checkVisibility({ visibilityProperty: true })`)
    assert.deepEqual(await ev(`[__lines.length, document.querySelectorAll('.line-note').length]`), [split ? 2 : 1, 1])

    // The agent cursor's label on the line comes first.
    await ev(`document.querySelector('.ac') ?? document.body.append(Object.assign(document.createElement('div'), { className: 'ac', hidden: true }))`)
    await ev(`window.__previousNote = ${note}`)
    await real('ArrowUp', 38)
    await wait('!window.__previousNote.isConnected')
    await wait(`${note}?.checkVisibility({ visibilityProperty: true })`)
    const was = await ev(`(() => { const ac = document.querySelector('.ac'), b = ${note}.getBoundingClientRect(), was = [ac.className, ac.style.cssText, ac.hidden]; ac.hidden = false; ac.className = 'ac lbl'; ac.style.cssText = 'position: fixed; left: ' + b.left + 'px; top: ' + b.top + 'px; width: 80px; height: 20px'; return was })()`)
    await none()
    await ev(`(() => { const ac = document.querySelector('.ac'); [ac.className, ac.style.cssText, ac.hidden] = ${JSON.stringify(was)} })()`)
    await wait(`${note}.checkVisibility({ visibilityProperty: true })`)

    // A line that is new has none, and is not asked about.
    const asks = await ev('__lines.length')
    await click(...(await line('apply(total: number)')).slice(0, 2))
    await none()
    await sleep(500)
    assert.deepEqual([await ev(`!!${note}`), await ev('__lines.length')], [false, asks])

    // A removed line has it too; a press opens its history.
    await click(...(await line('flatTax(cart.total)')).slice(0, 2))
    await wait(`${note}?.checkVisibility({ visibilityProperty: true })`)
    if (!split) assert.deepEqual(await ev('[__lines.at(-1).line, __lines.at(-1).endLine]'), [5, 5])
    await capture('note-removed')
    await click(...await at(note))
    await wait(`!!document.querySelector('${box}') && !${note}`)
    assert.deepEqual(await ev('[__asked[0].line, __asked[0].endLine]'), [5, 5])
    await wait(chosen)
    await real('Escape', 27)
    await closed()

    // An answer that comes after the person went on shows at neither line.
    await ev('window.__held = {}')
    await click(...(await line('import type { Cart }')).slice(0, 2))
    await wait('!!__held[2]')
    await click(...(await line(split ? "'./billing/flat'" : "'./billing/tax'")).slice(0, 2))
    await wait('!!__held[1]')
    await ev(`__held[2]('Too Late')`)
    await sleep(400)
    assert.equal(await ev(`document.querySelectorAll('.line-note').length`), 0)
    await ev(`__held[1]('Jonas Weber')`)
    await wait(`${note}?.checkVisibility({ visibilityProperty: true })`)
    assert.deepEqual(await ev(`[...document.querySelectorAll('.line-note')].map((x) => x.textContent.split(',')[0])`), ['Jonas Weber'])
    // A late patch leaves the keyboard on the same author button and the code in place.
    const where = () => ev(`${note}.getBoundingClientRect().top`)
    const top = await where()
    await ev(`window.__authorButton = ${note}`)
    await real('Tab', 9)
    for (let i = 0; i < 12 && !await ev(`document.activeElement === ${note}`); i++) await real('Tab', 9)
    await wait(`!!window.__failNotePatch && document.activeElement === ${note}`)
    await ev('__failNotePatch()')
    await wait(`${card}?.querySelector('.gh-hint')?.textContent.includes('offline')`)
    assert.deepEqual([await ev('document.activeElement === __authorButton'), await where()], [true, top])
    await real('Escape', 27)
    await wait(`!${card}`)
    // Its card says that the diff could not be read, not that there is none.
    await ev('window.__notePatchFailed = true')
    await move(...await at(note))
    await wait(`${card}?.querySelector('.gh-hint')?.textContent.includes('offline')`)
    await move(x, y)
    await wait(`!${card}`)
    // In a narrower window it is cut again, or left out.
    const size = await ev('[innerWidth, innerHeight]')
    const wide = (width) => cdp('Emulation.setDeviceMetricsOverride', { width, height: size[1], deviceScaleFactor: 1, mobile: false })
    await wide(split ? 1250 : 760)
    await sleep(600)
    assert.ok(await ev(`(() => { const b = ${note}?.getBoundingClientRect(); return !b?.width || b.right <= ${note}.closest('.editor').getBoundingClientRect().right })()`), 'inside the file')
    await wide(size[0])
    await sleep(600)
    await ev('window.__held = undefined')

    // Off in Editor settings, a click shows none.
    await ev(`document.querySelector('[data-anchor="editorSet.open"]').click()`)
    await sleep(400)
    await capture('settings')
    await ev(`document.querySelector('[data-anchor="settings.notes"]').click()`)
    assert.equal(await ev(`document.querySelector('[data-anchor="settings.notes"]').ariaChecked`), 'false')
    await real('Escape', 27)
    await click(x, y)
    await sleep(600)
    assert.equal(await ev(`!!${note}`), false)
    await ev(`document.querySelector('[data-anchor="editorSet.open"]').click()`)
    await ev(`document.querySelector('[data-anchor="settings.notes"]').click()`)
    await real('Escape', 27)
    await ev('__asked.length = 0')
  }

  await wait('!!window.__handlers')
  await ev(`(() => {
    const rows = ${JSON.stringify(rows)}
    window.__asked = []
    window.__opened = []
    orca.shell = { openExternal: async (url) => (__opened.push(url), { opened: true }) }
    const { request } = orca.plugin
    orca.plugin.request = (name, input, options) => {
      if (name === 'history.find') options.signal.addEventListener('abort', () => (window.__closed = true))
      return request(name, input, options)
    }
    window.__handlers['history.find'] = async (input) => {
      __asked.push(input)
      if (window.__ten) return { rows: __ten }
      if (window.__cut === 'rows') return input.skip ? { rows: [rows[1]] } : { rows: [rows[0]], last: [rows[2]], cut: true, next: 1 }
      if (window.__cut) return { rows: [], cut: true }
      if (input.since) return window.__late ? new Promise((go) => { window.__go = () => go({ rows: rows.slice(0, 1) }) }) : { rows: rows.slice(0, 1) }
      if (input.skip) return { rows: rows.slice(2) }
      const { pull, ...first } = rows[0]
      for (const tell of __pon['history.live']) tell({ id: input.id, rows: [first] })
      await new Promise((go) => { window.__go = go })
      return { rows: rows.slice(0, 2), next: 2 }
    }
    const { hunks, ...bare } = rows[0]
    window.__lines = []
    window.__handlers['history.line'] = async (input) => (__lines.push(input), window.__held ? new Promise((go) => { __held[input.line] = (author) => go({ row: { ...bare, lines: ['x'], author } }) }) : { row: rows[0] })
    window.__handlers['history.patch'] = async () => window.__held
      ? new Promise((_, reject) => {
        const fail = () => reject(new Error('offline'))
        if (window.__notePatchFailed) fail()
        else window.__failNotePatch = fail
      })
      : (${JSON.stringify(patch)})
    window.__said = Promise.resolve()
    window.__fail = 0
    window.__handlers['history.threads'] = async (input) => (__asked.push(input), await __said, __fail === input.number && (await (__fail = 0, Promise.reject(new Error('offline')))), { threads: input.number === 187 ? ${JSON.stringify(threads)} : [] })
  })()`)
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (narrow) {
    const list = "document.querySelector('header .icon-btn[aria-expanded]')"
    await wait(list)
    if (await ev(`${list}.ariaExpanded === 'true'`)) await ev(`${list}.click()`)
    await wait(`${list}.ariaExpanded === 'false'`)
  }
  await line('taxFor(cart.region)')
  await sleep(500)

  const readable = !narrow && name.startsWith('dark') && await orcaColors((ok, message) => assert.ok(ok, message), false)
  await notes()

  // The button at the end of a selection. The first commit is there at once, and what comes later moves nothing.
  await select('taxFor(cart.region)')
  await wait(`!!${button}`)
  assert.match(await ev(`${button}.title`), /\(T\)$/)
  await capture('before')
  await ev(`import('/vendor/monaco/monaco.js').then(({ editor }) => {
    const colour = editor.colorize
    editor.colorize = async (text, ...args) => {
      if (text.includes('const tax = flatTax(cart.total)')) {
        await new Promise(resolve => { window.__releaseAdded = resolve })
      }
      return colour(text, ...args)
    }
    window.__restoreColour = () => { editor.colorize = colour }
  })`)
  const [x, y] = await ev(`(() => { const b = ${button}.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
  // In a narrow window this can be an overflowing line, with its buttons past the edge.
  if (narrow) await key('t', 'KeyT')
  else await click(x, y)
  await wait(`${chosen} === ${JSON.stringify(rows[0].subject)}`) // its PR is not known yet
  await wait('!!window.__releaseAdded')
  const deletion = `document.querySelector('${box} .lh-commit:first-of-type .row.del .code [class^=mtk]')`
  for (let i = 0; i < 20 && !await ev(`!!${deletion}`); i++) await sleep(25)
  assert.equal(await ev(`!!${deletion}`), true, 'deletion is coloured while the addition is held')
  await ev('window.__restoreColour(); window.__releaseAdded()')
  const asked = await ev('__asked[0]')
  // The three lines the new ones took the place of, on the old side.
  assert.deepEqual([asked.path, asked.line, asked.endLine, asked.ref.slice(0, 40), asked.since], [path, 4, 6, 'b'.repeat(40), undefined])
  // Opening scrolls it into view; from then on the code stands still.
  const tall = await height()
  let top
  for (let same = 0; same < 5; await sleep(50)) {
    const now = (await line('taxFor(cart.region)'))[1]
    same = now === top ? same + 1 : 0
    top = now
  }
  await ev('(window.__said = new Promise((go) => (window.__say = go))), __go()')
  await count(2)
  assert.deepEqual([await height(), (await line('taxFor(cart.region)'))[1]], [tall, top], 'the code stays where it is')
  assert.match(await ev(`document.querySelector('${box} .lh-commit .lh-what').textContent`), /Mina Park · .+(ago|전) · 1f1f1f1(Open the whole file's diff|전체 파일 diff 열기)#214/)
  // Each has its diff open: numbers, colours, and only the changed words marked.
  await wait(`document.querySelectorAll('${box} .lh-diff').length === 2 && !!document.querySelector('${box} .lh-diff [class^=mtk]')`)
  assert.deepEqual(await ev(`[...document.querySelectorAll('${box} .lh-commit:first-of-type .row')].map((x) => [x.querySelector('.no').textContent, x.querySelector('.code').textContent.trim(), [...x.querySelectorAll('mark')].map((m) => m.textContent)])`), [
    ['4', 'export function checkout(cart: Cart) {', []],
    ['5', 'const tax = cart.total * 0.1', ['  ', ' * 0.1']],
    ['5', 'const tax = flatTax(cart.total)', ['\t', 'flatTax(', ')']],
    ['6', 'return cart.total + tax', []]
  ])

  // Its comments come later: nothing moves.
  await wait(`__asked.some((x) => x.number === 187)`)
  const tops = () => ev(`[...document.querySelectorAll('${box} :is(.lh-commit, .lh-diff${narrow ? '' : ', .lh-more'})')].map((x) => x.getBoundingClientRect().top)`)
  const before = await tops()
  await ev('__say()')
  await wait(`!!document.querySelector('${box} .lh-of [aria-expanded]')`)
  assert.deepEqual(await tops(), before, 'the comments move nothing')
  if (narrow) assert.ok(await ev(`(() => { const b = document.querySelector('${box}').getBoundingClientRect(), file = document.querySelector('${box}').closest('.host').getBoundingClientRect(); return Math.abs(b.left - file.left) <= 1 && Math.abs(b.right - file.right) <= 1 })()`), 'as wide as the file')
  assert.deepEqual(await ev(`[...document.querySelectorAll('${box} button')].filter((x) => { const text = document.createRange(); text.selectNodeContents(x); const a = text.getBoundingClientRect(), b = x.getBoundingClientRect(); return a.left < b.left || a.right > b.right || a.top < b.top || a.bottom > b.bottom }).map((x) => x.textContent)`), [], 'no text leaves its button')

  // ↓ goes to the next one. What was said of these lines waits behind its number, without the PR's other threads.
  await real('ArrowDown', 40)
  await wait(`${chosen} === ${JSON.stringify(subjects[1])}`)
  const said = `document.querySelector('${box} .lh-of [aria-expanded]')`
  await wait(`!!${said}`)
  assert.match(await ev(`${said}.textContent`), /2/)
  assert.equal(await ev(`document.querySelectorAll('${box} .gh-c').length`), 0)
  assert.match(await ev(`${said}.parentElement.innerText`), /1 review comment|댓글 1개/, 'one that may be about other lines is told, not shown')
  await capture('open')
  await ev(`${said}.click()`)
  await wait(`document.querySelectorAll('${box} .gh-c').length === 2 && ${said}.ariaExpanded === 'true'`)
  if (!process.env.TRACE) {
    await ev(`(() => {
      const r = JSON.parse(window.__text)
      r.notes.push({ id: 'history-agent-note', file: '${path}', line: 5, text: 'Agent history note', at: '2026-12-30T00:00:00Z' })
      window.__historyBeforeWrite = document.querySelector('${box}')
      ${said}.focus()
      window.__replace(JSON.stringify(r))
    })()`)
    await wait(`document.querySelector('.diff').textContent.includes('Agent history note')`)
    assert.equal(await ev(`window.__historyBeforeWrite === document.querySelector('${box}') && ${said}.ariaExpanded === 'true'`), true, 'an agent write keeps line history and its expanded comments')
    await wait(`document.activeElement === ${said}`)
  }
  await into(said)
  await capture('comments')
  assert.deepEqual(await ev(`(() => { const b = document.querySelector('${box}'), { right } = b.getBoundingClientRect(); return [...b.querySelectorAll('button')].filter((x) => x.getBoundingClientRect().right > Math.min(right, innerWidth)).map((x) => x.ariaLabel ?? x.textContent) })()`), [], 'no button is cut at the side')

  await ev(`document.querySelectorAll('${box} .lh-what .gh-badge')[1].click()`)
  assert.deepEqual(await ev('__opened'), [rows[1].pull.url])
  const link = `document.querySelectorAll('${box} .lh-what .gh-badge')[1]`
  const failed = `/링크를 열지|open the link/.test(document.querySelector('.workspace-toast')?.textContent)`
  await ev(`orca.shell.openExternal = async () => ({ opened: false, reason: 'cancelled' }); ${link}.click()`)
  assert.equal(await ev(failed), false)
  await ev(`orca.shell.openExternal = async () => ({ opened: false, reason: 'consent-unavailable' }); ${link}.click()`)
  await wait(failed)
  if (process.env.LOC === 'ko') {
    await ev("Promise.all(document.querySelector('.workspace-toast').getAnimations().map(animation => animation.finished)).then(() => true)")
    await capture('browser-refused')
  }

  // A press on the hash copies all of it.
  await into(`document.querySelectorAll('${box} .lh-hash')[1]`)
  await click(...await ev(`(() => { const b = document.querySelectorAll('${box} .lh-hash')[1].getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`))
  await wait(`/Copied|복사했어요/.test(document.body.innerText)`)

  // The next ones on demand, at the end of the timeline. From their button the arrows go to the commit beside it. Esc goes back to the code.
  await ev(`document.querySelector('${box} .lh-more').focus()`)
  await real('ArrowDown', 40)
  assert.equal(await ev(chosen), subjects[1])
  await ev(`document.querySelector('${box} .lh-more').click()`)
  await count(3)
  assert.equal(await ev(chosen), subjects[1])
  // What a screen reader hears of a commit, and its place: the last answer ended the history.
  assert.deepEqual(await ev(`(() => { const x = document.activeElement; return [x.ariaPosInSet, x.ariaSetSize, x.getAttribute('aria-describedby').split(' ').map((id) => document.getElementById(id)?.ariaLabel ?? document.getElementById(id)?.textContent)] })()`), ['2', '3', [await ev(`document.activeElement.querySelector('.lh-meta > span').textContent`), await ev(`document.activeElement.querySelector('.gh-badge').ariaLabel`)]])
  assert.match(await ev(`document.activeElement.querySelector('.lh-meta > span').textContent`), /^Jonas Weber · (4 months ago|4개월 전)$/)
  // Its PR's comments are on the name the file had then.
  await real('End', 35)
  await wait(`__asked.at(-1).number === 12`)
  assert.equal(await ev('__asked.at(-1).path'), patch.path)
  assert.equal(await ev(chosen), subjects[2])
  await wait(`(() => { const a = document.activeElement.getBoundingClientRect(), b = document.querySelector('${box} .lh-body').getBoundingClientRect(); return a.top >= b.top - 1 && a.top < b.bottom - 40 })()`)
  await capture('oldest')
  await real('Escape', 27)
  await closed()
  assert.equal(await ev('window.__closed'), true, 'closing ends the search')
  await wait(`document.activeElement?.closest('.monaco-editor') && !document.activeElement.closest('${box}')`)

  // The key does the same from the line the keyboard is on, and Esc there closes it too.
  await key('t', 'KeyT')
  await wait(`${chosen} === ${JSON.stringify(rows[0].subject)}`)
  // Esc and the key again before the next frame, the code's lines out of view: the caret's way back does not take the keyboard from the new history.
  await ev(`(async () => {
    const pane = document.querySelector('.diff'), spacer = document.createElement('div')
    spacer.style.height = '1600px'
    pane.append(spacer)
    pane.scrollTop += document.querySelector('${box}').getBoundingClientRect().top - pane.getBoundingClientRect().top
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
    const frame = window.requestAnimationFrame, held = []
    window.requestAnimationFrame = (go) => held.push(go)
    window.__frames = () => { window.requestAnimationFrame = frame; held.forEach((go) => frame(go)) }
    window.__spacer = spacer
  })()`)
  await real('Escape', 27)
  await closed()
  await wait(`document.activeElement?.closest('.monaco-editor')`)
  assert.ok(await ev(`document.activeElement.getBoundingClientRect().bottom < document.querySelector('.diff').getBoundingClientRect().top`), 'the caret is out of view')
  await key('t', 'KeyT')
  await wait(`!!document.querySelector('${box}')`)
  await ev('__frames()')
  await wait(`${chosen} === ${JSON.stringify(rows[0].subject)}`)
  await ev('__spacer.remove()')
  assert.deepEqual(await ev('[__asked.at(-1).line, __asked.at(-1).endLine]'), [4, 6])
  await real('Escape', 27)
  await closed()

  // New lines have no history: that is said, without an empty list.
  await ev(`(() => {
    const pane = document.querySelector('.diff'), file = pane.querySelector('[aria-label="src/coupon.ts"]')
    pane.scrollTop += file.getBoundingClientRect().top - pane.getBoundingClientRect().top - 80
  })()`)
  await painted()
  await select('apply(total: number)')
  await wait(`!!${button}`)
  await key('t', 'KeyT')
  await wait(`document.querySelector('${box}.lh-only-note [role=status]')?.textContent.length > 20`)
  assert.equal(await ev(`document.querySelectorAll('${box} [role=feed]').length`), 0)
  assert.equal(await ev('__asked.at(-1).since.slice(0, 40)'), 'b'.repeat(40))
  await wait(`document.activeElement === document.querySelector('${box} .lh-head button')`)
  if (narrow) {
    // The whole note fits in several places: the picture takes one.
    await ev(`(() => {
      const pane = document.querySelector('.diff'), note = document.querySelector('${box}')
      pane.scrollTop += note.getBoundingClientRect().top - pane.getBoundingClientRect().top - 80
    })()`)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
    await wait(`[...document.querySelectorAll('.scrollbar.horizontal')].every(x => !x.offsetHeight || getComputedStyle(x).opacity === '0')`)
  }
  await capture('new')
  await real('Escape', 27)
  await closed()

  // Scrolling while the answer is on its way leaves the keyboard on the original control.
  await ev('window.__late = true; window.__go = undefined')
  await key('t', 'KeyT')
  await wait('!!window.__go')
  assert.equal(await ev(`(async () => {
    const pane = document.querySelector('.diff'), spacer = document.createElement('div');
    spacer.style.height = '1600px';
    pane.append(spacer);
    window.__historyPlace = { from: document.activeElement, top: pane.scrollTop, spacer };
    const scrolled = () => new Promise(done => pane.addEventListener('scroll', done, { once: true }));
    let moved = scrolled();
    pane.scrollTop += 300;
    const by = pane.scrollTop - __historyPlace.top;
    await moved;
    moved = scrolled();
    pane.scrollTop = __historyPlace.top;
    await moved;
    __go();
    return by;
  })()`), 300)
  await wait(`!!document.querySelector('${box}')`)
  await ev(`new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`)
  assert.equal(await ev('document.activeElement === __historyPlace.from'), true, 'going away and back keeps the original focus')
  await ev(`document.querySelector('${box} .icon-btn').click();
    const pane = document.querySelector('.diff');
    pane.scrollTop = __historyPlace.top;
    __historyPlace.spacer.remove();
    window.__go = undefined`)
  await closed()

  const selectCoupon = () => ev(`(async () => {
    const { editor } = await import('/vendor/monaco/monaco.js');
    const pane = document.querySelector('.diff'), file = pane.querySelector('.file[aria-label="src/coupon.ts"]');
    const ed = editor.getEditors().find(e => file.querySelector('.editor.modified').contains(e.getDomNode()));
    const number = ed.getModel().getLinesContent().findIndex(text => text.includes('apply(total: number)')) + 1;
    pane.scrollTop += file.querySelector('.track').getBoundingClientRect().top + ed.getTopForLineNumber(number) - pane.getBoundingClientRect().top - 150;
    ed.setSelection({ startLineNumber: number, endLineNumber: number, startColumn: 3, endColumn: 8 });
    ed.focus();
  })()`)
  for (const move of ['key', 'mouse', 'away']) {
    await selectCoupon()
    await real('ArrowLeft', 37)
    await key('t', 'KeyT')
    await wait('!!window.__go')
    const [caretLine, pageTop] = await ev(`(async () => {
      const { editor } = await import('/vendor/monaco/monaco.js');
      __historyPlace.editor = editor.getEditors().find(ed => ed.hasTextFocus());
      __historyPlace.from = document.activeElement;
      __historyPlace.caret = __historyPlace.editor.getPosition();
      return [__historyPlace.caret.lineNumber, document.querySelector('.diff').scrollTop];
    })()`)
    if (move === 'mouse') await click(...(await line('return total * (1 - this.rate)')).slice(0, 2))
    if (move === 'key') await real('ArrowDown', 40)
    assert.equal(await ev('__historyPlace.editor.getPosition().lineNumber'), caretLine + (move === 'away' ? 0 : 1))
    assert.equal(await ev(`document.querySelector('.diff').scrollTop`), pageTop, 'the page did not need to scroll')
    const kept = await ev(`(async () => {
      const now = Date.now;
      if (${move === 'away'}) {
        Object.defineProperty(document, 'hidden', { value: true, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
        Date.now = () => now() + 31_000;
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      }
      try {
        __go();
        const until = performance.now() + 2000;
        while (!document.querySelector('${box}') && performance.now() < until) await new Promise(requestAnimationFrame);
        if (!document.querySelector('${box}')) throw new Error('the history did not open');
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        return document.activeElement === __historyPlace.from;
      } finally { Date.now = now }
    })()`)
    assert.equal(kept, true, move === 'away' ? 'an old line history request cannot take the keyboard on return' : 'the new caret line keeps the keyboard')
    if (move === 'away') assert.equal(await ev(`document.querySelector('.diff').scrollTop`), pageTop, 'old history leaves the page in place')
    await ev(`document.querySelector('${box} .icon-btn').click(); window.__go = undefined`)
    await closed()
  }
  await selectCoupon()
  await select('apply(total: number)')

  // An answer that comes late leaves the keyboard where they write by then.
  await ev('window.__late = true')
  await key('t', 'KeyT')
  await sleep(300)
  assert.match(await ev(`document.querySelector('.question-status').textContent`), /Reading the history|히스토리를 읽는 중/)
  await key('?', 'Slash', 8)
  await wait(`document.activeElement?.matches('.gh-compose textarea')`)
  await cdp('Input.insertText', { text: 'Why' })
  await ev(`document.addEventListener('focusin', (e) => { if (e.target.closest('${box}')) window.__took = true })`)
  await ev('__go()')
  await wait(`!!document.querySelector('${box}')`)
  await sleep(200)
  assert.equal(await ev('window.__took'), undefined, 'the box did not take the keyboard')
  await cdp('Input.insertText', { text: ' this?' })
  assert.deepEqual(await ev(`[document.activeElement.matches('.gh-compose textarea'), document.querySelector('.gh-compose textarea').value]`), [true, 'Why this?'])
  await ev(`document.querySelector('${box} .icon-btn').click()`)
  await closed()

  // The limit is said as that, not as no history.
  await ev('window.__cut = true')
  await ev(`document.querySelector('.diff').scrollTop = 0`)
  await sleep(300)
  await select('taxFor(cart.region)')
  await wait(`!!${button}`)
  await key('t', 'KeyT')
  await wait(`document.querySelector('${box} [role=feed]')?.ariaBusy === 'false'`)
  assert.match(await ev(`document.querySelector('${box} [role=status]').textContent`), /^(Stopped at the limit|한도에 도달해)/)
  assert.equal(await ev(`document.querySelector('${box} .peek-note button, ${box} .lh-more')`), null)
  await real('Escape', 27)
  await closed()

  // What came before the limit stays, and the next ones go in between, the keyboard where it was.
  await ev(`window.__cut = 'rows'`)
  await key('t', 'KeyT')
  await count(2)
  await wait(`${chosen} === ${JSON.stringify(subjects[0])}`)
  await real('End', 35)
  await wait(`${chosen} === ${JSON.stringify(subjects[2])}`)
  await ev(`document.querySelector('${box} .lh-more').click()`)
  await count(3)
  assert.deepEqual(await ev(`[...document.querySelectorAll('${box} .lh-commit b')].map((x) => x.textContent)`), subjects)
  assert.equal(await ev(chosen), subjects[2])
  await real('Escape', 27)
  await closed()

  // Ten long ones: only what is in view is read, and what is far from it is not drawn yet. The first one's comments fail once.
  const ten = Array.from({ length: 10 }, (_, i) => ({ sha: String(i).repeat(40), author: 'Mina Park', date: '2026-01-01T00:00:00Z', subject: `Commit ${i}`, path, pull: pull(301 + i, `Change ${i}`),
    hunks: hunk([1, 1], '+/**', "+ * Tax isn't due for new carts", '+ */', ...Array.from({ length: 60 }, (_, k) => `+const v${k} = ${i}\r`)) }))
  delete ten[8].hunks
  delete ten[5].hunks
  await ev(`[window.__ten, window.__fail] = [${JSON.stringify(ten)}, 301]`)
  await key('t', 'KeyT')
  await count(10)
  const commit = (n) => `document.querySelectorAll('${box} .lh-commit')[${n}]`
  await wait(`[...${commit(0)}.querySelectorAll('.link')].some((x) => /Try again|Retry|다시/.test(x.textContent))`)
  assert.deepEqual(await ev(`__asked.filter((x) => x.number > 300).map((x) => x.number)`), [301], 'the others are out of view')
  assert.equal(await ev(`${commit(9)}.querySelectorAll('.row').length`), 0, 'far from view: not drawn yet')
  const high = `${commit(9)}.getBoundingClientRect().height`
  const undrawn = await ev(high)
  // A line of a comment is one also where it does not begin.
  await wait(`!!${commit(0)}.querySelector('[class^=mtk]')`)
  assert.deepEqual(await ev(`(() => { const [a, b, c] = [...${commit(0)}.querySelectorAll('.code')].map((x) => [...new Set([...x.querySelectorAll('[class^=mtk]')].map((y) => y.className))].join()); return [b === a, c === a, a.split(',').length] })()`), [true, true, 1])
  assert.ok(await ev(`[...${commit(0)}.querySelectorAll('.code')].every((x) => x.querySelector('[class^=mtk]'))`), 'lines that end as on Windows have their colours')
  // Trying again takes its button away, not the keyboard.
  await ev(`(() => { const x = [...${commit(0)}.querySelectorAll('.link')].find((x) => /Try again|Retry|다시/.test(x.textContent)); x.focus(); x.click() })()`)
  assert.equal(await ev(chosen), 'Commit 0')
  await wait(`__asked.filter((x) => x.number === 301).length === 2`)
  await real('End', 35)
  await wait(`${commit(9)}.querySelectorAll('.row').length === 63 && __asked.at(-1).number === 310`)
  if (!narrow) assert.equal(await ev(high), undrawn, 'as high as it was before it was drawn') // a narrow one gets a scrollbar
  assert.equal(await ev(chosen), 'Commit 9')
  assert.ok(await ev(`Math.abs(${commit(9)}.getBoundingClientRect().top - document.querySelector('${box} .lh-body').getBoundingClientRect().top) < 3`), 'the diffs drawn around it leave it in place')
  // What is read for the one above it, once in view, does not push it away.
  const lastTop = `${commit(9)}.getBoundingClientRect().top`
  const lower = await ev(`(document.querySelector('${box} .lh-body').scrollTop -= 60, ${lastTop})`)
  await wait(`!!${commit(8)}.querySelector('.row')`)
  assert.ok(Math.abs(await ev(lastTop) - lower) < 1)
  // Nor does one with the keyboard hold its place once it is out of view: the first in view does.
  const firstTop = `${commit(4)}.getBoundingClientRect().top`
  const read = await ev(`(() => { const body = document.querySelector('${box} .lh-body'); body.scrollTop += ${commit(5)}.getBoundingClientRect().top - body.getBoundingClientRect().top - 60; return ${firstTop} })()`)
  await wait(`!!${commit(5)}.querySelector('.row')`)
  assert.equal(await ev(chosen), 'Commit 9')
  assert.ok(Math.abs(await ev(firstTop) - read) < 1, `what is read stays: ${read}, ${await ev(firstTop)}`)
  // A box opened right after another one closed reads too. Without that the race is lost about every third time.
  await ev(`{
    let started
    window.__historyOpenMs = []
    addEventListener('keydown', (e) => { if (e.code === 'KeyT') started = performance.now() }, true)
    new MutationObserver(() => {
      if (started === undefined || !document.querySelector('.line-history .lh-head')) return
      window.__historyOpenMs.push(performance.now() - started)
      started = undefined
    }).observe(document.body, { childList: true, subtree: true })
  }`)
  for (let i = 0; i < 8; i++) {
    const before = await ev('__asked.filter((x) => x.number === 301).length')
    await real('Escape', 27)
    await closed()
    await key('t', 'KeyT')
    await wait(`__asked.filter((x) => x.number === 301).length > ${before}`)
  }
  console.log('HISTORY OPEN MS', JSON.stringify(await ev('window.__historyOpenMs')))
  // Under a toast the history still keeps its wheel: at its end the code behind it stands still. Only a tab with a file (HOME_WS) shows this toast.
  if (process.env.HOME_WS) {
    await ev(`window.__pon['gh.openedElsewhere'].forEach(f => f({ file: '/Users/me/work/sample/.orca/reviews/sample${REVIEW_EXT}', workspace: 'feature-a', expires: Date.now() + 30000 })); true`)
    await wait(`!!document.querySelector('.workspace-toast')`)
    await wait(`!document.querySelector('.workspace-toast').getAnimations().length`)
    // How tall the history is depends on the font, and near the top of the page the code cannot scroll it down to the toast: a lower window brings the toast up to it.
    const [width, height] = await ev('[innerWidth, innerHeight]')
    const windowHeight = (h) => cdp('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: 1, mobile: false }).then(painted)
    await ev(`window.__wheelPlace = [document.querySelector('.diff').scrollTop, document.querySelector('${box} .lh-body').scrollTop]`)
    /** Where the two boxes overlap, once the history reaches below the whole toast. */
    const overlap = () => ev(`(() => {
      const pane = document.querySelector('.diff'), body = document.querySelector('${box} .lh-body'), toast = document.querySelector('.workspace-toast').getBoundingClientRect()
      pane.scrollTop += body.getBoundingClientRect().bottom - toast.bottom - 20
      body.scrollTop = body.scrollHeight
      const b = body.getBoundingClientRect(), left = Math.max(b.left, toast.left), right = Math.min(b.right, toast.right), top = Math.max(b.top, toast.top), bottom = Math.min(b.bottom, toast.bottom)
      return { short: Math.ceil(toast.bottom - b.bottom), at: right > left && bottom > top && [(left + right) / 2, (top + bottom) / 2] }
    })()`)
    let over = await overlap()
    for (let i = 0, h = height; i < 5 && over.short > 0; i++) {
      await windowHeight(h -= over.short + 20)
      over = await overlap()
    }
    assert.ok(over.short <= 0 && over.at, `the history reaches under the toast: ${JSON.stringify(over)}`)
    const [wheelX, wheelY] = over.at
    assert.deepEqual(await ev(`document.elementsFromPoint(${wheelX}, ${wheelY}).flatMap((x) => ['workspace-toast', 'lh-body'].filter((c) => x.classList.contains(c)))`), ['workspace-toast', 'lh-body'], 'the toast lies over the history')
    const turned = async (deltaY) => {
      const places = `[document.querySelector('.diff').scrollTop, document.querySelector('${box} .lh-body').scrollTop]`
      const from = await ev(places)
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wheelX, y: wheelY, deltaX: 0, deltaY })
      await sleep(300)
      return (await ev(places)).map((at, i) => at - from[i])
    }
    assert.ok(await ev(`(() => { const pane = document.querySelector('.diff'); return pane.scrollTop + pane.clientHeight < pane.scrollHeight - 40 })()`), 'the code could scroll on')
    assert.deepEqual(await turned(40), [0, 0], 'the wheel at the end of the history does not reach the code')
    assert.deepEqual(await turned(-40), [0, -40], 'the wheel over the toast scrolls the history')
    await windowHeight(height)
    await ev(`document.querySelector('.workspace-toast .icon-btn').click(); [document.querySelector('.diff').scrollTop, document.querySelector('${box} .lh-body').scrollTop] = window.__wheelPlace; true`)
  }

  // A listed file with a missing patch keeps the same history while the checkout read is pending.
  await ev(`(() => {
    const old = JSON.parse(window.__text)
    const file = old.files.find(f => f.path === ${JSON.stringify(path)})
    window.__waitingHistory = document.querySelector('.line-history')
    window.__handlers['review.refreshDiff'] = () => new Promise(done => {
      window.__givePatch = () => done({ files: old.files })
    })
    window.__replace(JSON.stringify({ ...old, files: old.files.map(f => f === file ? { ...f, note: 'missing', hunks: undefined } : f) }))
  })()`)
  await wait('!!window.__givePatch')
  assert.ok(await ev('window.__waitingHistory.childElementCount > 0'), 'missing patch keeps the open history while it is read')
  await ev('window.__givePatch()')
  await wait(`document.querySelector('.file[aria-label="${path}"] .host:not([hidden]) .view-line')`)
  assert.equal(await ev('document.querySelector(".line-history") === window.__waitingHistory'), true, 'reading the patch back keeps the same history')

  // Removing the file at the same review and head leaves no code editor to check its old history.
  await real('Escape', 27)
  await closed()
  await ev(`(() => {
    window.__ten = ${JSON.stringify([rows[0], { ...rows[1], hunks: undefined }])}
    const request = orca.plugin.request
    orca.plugin.request = (name, input, options) => {
      if (name === 'history.patch') window.__patchSignal = options.signal
      return request(name, input, options)
    }
    window.__handlers['history.patch'] = () => new Promise(resolve => { window.__replyToOldPatch = resolve })
  })()`)
  // Split keeps the original review-switch case. Unified also checks same-head file removal.
  const another = name.includes('-split-')
  await key('t', 'KeyT')
  await count(2)
  await wait(`!!${deletion}`)
  await real('End', 35)
  await wait('!!window.__replyToOldPatch')
  await ev(`import('/vendor/monaco/monaco.js').then(({ editor }) => {
    const colour = window.__originalColour ??= editor.colorize
    window.__oldColourCalls = 0
    editor.colorize = (text, ...args) => {
      if (text.includes('export function checkout(cart: Cart)')) window.__oldColourCalls++
      return colour(text, ...args)
    }
    const old = JSON.parse(window.__text)
    window.__retiredHistory = document.querySelector('.line-history')
    window.__retiredHistory.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, isPrimary: true }))
    window.__replace(JSON.stringify(${another}
      ? { ...old, id: 'binary-review', title: 'Binary review', findings: [], notes: [], files: [{ path: 'sample.bin', note: 'binary' }] }
      : { ...old, findings: [], notes: [], files: old.files.filter(f => f.path !== ${JSON.stringify(path)}) }))
  })`)
  await wait('window.__patchSignal.aborted')
  assert.equal(await ev('window.__retiredHistory.isConnected && !!window.__retiredHistory.querySelector(".lh-head")'), true, 'the held press keeps the retiring zone drawn')
  await ev(`window.__retiredHistory.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, isPrimary: true }))`)
  await wait(`!document.querySelector('.file[aria-label="${path}"]')`)
  await closed()
  assert.equal(await ev('window.__patchSignal.aborted'), true, another ? 'replacing the review aborts the pending history patch' : 'removing the file at the same head aborts the pending history patch')
  await ev(`window.__replyToOldPatch(${JSON.stringify(patch)}); window.__on.theme.forEach(tell => tell())`)
  await ev('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))')
  assert.equal(await ev('window.__retiredHistory.childElementCount'), 0, 'the removed file releases its history root')
  assert.equal(await ev('window.__oldColourCalls'), 0, 'the replaced history stops receiving colour callbacks')
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC ')), [], 'uncaught browser errors')
  console.log(`PASS line-history ${name}`)
}
