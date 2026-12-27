// The history of selected lines on the real screen, over the invented shop of the symbols scene. The page asks; what a clone and GitHub would say is here.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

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

export async function scene({ ev, cdp, click, key, sleep, OUT, logs, name, narrow }) {
  const wait = async (expr) => {
    for (let i = 0; i < 80; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(50)
    }
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(OUT, `line-history-${name}-${stage}.png`), Buffer.from(data, 'base64'))
  }
  const real = async (key, windowsVirtualKeyCode, text) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode, ...(text && type === 'keyDown' ? { text } : {}) }) }
  /** The middle of a line of code on screen, and of its end. */
  const line = (text) => wait(`(() => {
    for (const row of document.querySelectorAll('.view-line')) {
      if (!row.checkVisibility() || !row.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)})) continue
      const b = row.querySelector('span').getBoundingClientRect(), y = b.y + b.height / 2
      if (b.width && row.contains(document.elementFromPoint(b.x + 30, y))) return [b.x + 30, y, b.x + Math.min(b.width, 200) - 4]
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
    window.__handlers['history.patch'] = async () => (${JSON.stringify(patch)})
    window.__said = Promise.resolve()
    window.__fail = 0
    window.__handlers['history.threads'] = async (input) => (__asked.push(input), await __said, __fail === input.number && (await (__fail = 0, Promise.reject(new Error('offline')))), { threads: input.number === 187 ? ${JSON.stringify(threads)} : [] })
  })()`)
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (narrow) await wait(`(() => { const list = document.querySelector('header .icon-btn[aria-expanded]'); if (list?.ariaExpanded === 'true') list.click(); return list?.ariaExpanded === 'false' })()`)
  await line('taxFor(cart.region)')
  await sleep(500)

  // The button at the end of a selection. The first commit is there at once, and what comes later moves nothing.
  await select('taxFor(cart.region)')
  await wait(`!!${button}`)
  assert.match(await ev(`${button}.title`), /\(T\)$/)
  await capture('before')
  const [x, y] = await ev(`(() => { const b = ${button}.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
  // The end of a long line, and its buttons, can be past the edge of a narrow window.
  if (narrow) await key('t', 'KeyT')
  else await click(x, y)
  await wait(`${chosen} === ${JSON.stringify(rows[0].subject)}`) // its PR is not known yet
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
  assert.match(await ev(`document.querySelector('${box} .lh-commit .lh-what').textContent`), /Mina Park · .+(ago|전) · 1f1f1f1#214/)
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
  await into(said)
  await capture('comments')
  assert.deepEqual(await ev(`(() => { const b = document.querySelector('${box}'), { right } = b.getBoundingClientRect(); return [...b.querySelectorAll('button')].filter((x) => x.getBoundingClientRect().right > Math.min(right, innerWidth)).map((x) => x.ariaLabel ?? x.textContent) })()`), [], 'no button is cut at the side')

  await ev(`document.querySelectorAll('${box} .lh-what .gh-badge')[1].click()`)
  assert.deepEqual(await ev('__opened'), [rows[1].pull.url])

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
  assert.match(await ev(`document.activeElement.querySelector('.lh-meta > span').textContent`), /^Jonas Weber · 4/)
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
  assert.deepEqual(await ev('[__asked.at(-1).line, __asked.at(-1).endLine]'), [4, 6])
  await real('Escape', 27)
  await closed()

  // New lines have no history: that is said, without an empty list.
  await ev(`document.querySelector('.diff').scrollTop += 200`)
  await sleep(300)
  await select('apply(total: number)')
  await wait(`!!${button}`)
  await key('t', 'KeyT')
  await wait(`document.querySelector('${box}.lh-only-note [role=status]')?.textContent.length > 20`)
  assert.equal(await ev(`document.querySelectorAll('${box} [role=feed]').length`), 0)
  assert.equal(await ev('__asked.at(-1).since.slice(0, 40)'), 'b'.repeat(40))
  await capture('new')
  await real('Escape', 27)
  await closed()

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
  for (let i = 0; i < 8; i++) {
    const before = await ev('__asked.filter((x) => x.number === 301).length')
    await real('Escape', 27)
    await closed()
    await key('t', 'KeyT')
    await wait(`__asked.filter((x) => x.number === 301).length > ${before}`)
  }
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC ')), [], 'uncaught browser errors')
  console.log(`PASS line-history ${name}`)
}
