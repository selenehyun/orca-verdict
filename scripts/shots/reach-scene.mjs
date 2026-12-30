// Where a changed export is used outside the pull request, on the real screen, answered by the real engine over invented files (reach.js).
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { changedExports } from '../../src/changed-exports.mjs'
import { changedPackages } from '../../src/changed-packages.mjs'
import { Finder, take } from '../../src/symbols-thread.mjs'
import { base, head } from './reach.js'

const NEXT_BASE = '6'
const ts = createRequire(import.meta.url)('../../vendor/typescript/typescript.cjs')
const finder = (files) => new Finder({
  tree: async () => Object.keys(files), read: async (paths) => paths.map((p) => files[p]),
  grep: async (names, within) => Object.keys(files).filter((p) => /\.[cm]?[jt]sx?$/.test(p) === (within !== false) && names.some((n) => files[p].includes(n)) && (!within || (Array.isArray(within) ? within.includes(p) : p.startsWith(within + '/'))))
})
/** Also for packages-scene.mjs. */
export async function answering({ ev, wait, logs, head, base }) {
  const files = { a: head, b: base, [NEXT_BASE]: base }
  // The page asks; the engine here answers one after the other, as the worker does. `__hold`: answers wait.
  await wait('!!window.__handlers')
  await ev(`(() => {
    const files = ${JSON.stringify(files)}
    window.__asked = []
    window.__hold = () => true
    window.__handlers['file.read'] = async ({ ref, path }) => ({ text: (files[ref[0]] ?? files.a)[path] })
    const request = orca.plugin.request
    orca.plugin.request = (name, input, options) => {
      if (name !== 'symbols.find' && name !== 'symbols.changed') return request(name, input, options)
      const ask = { name, input, at: performance.now(), open: true }
      __asked.push(ask)
      const engine = Promise.withResolvers()
      window.__trace?.outside?.(engine.promise)
      options?.signal?.addEventListener('abort', () => { ask.aborted = true })
      return new Promise((done, fail) => {
        options?.signal?.addEventListener('abort', () => (ask.open = false, fail(new Error('aborted'))))
        ask.answer = async ({ answer, rows = [] }) => {
          engine.resolve()
          while (ask.open && (((input.quiet || name === 'symbols.changed') && window.__hold?.(input)) || window.__holdReader?.(input))) await new Promise((go) => setTimeout(go, 20))
          if (!ask.open) return
          ask.open = false
          for (const batch of rows) for (const tell of __pon['symbols.live']) tell({ id: input.id, ...batch })
          try { done(window.__answer?.(input, answer) ?? answer) } catch (e) { fail(e) }
        }
      })
    }
  })()`)
  const engine = Object.fromEntries(Object.entries(files).map(([ref, source]) => [ref, finder(source)]))
  let answered = 0
  const serve = (async () => {
    for (;;) {
      const ask = await ev(`(({ name, input } = {}) => name && { name, input })(__asked[${answered}])`)
      if (!ask) { await pause(30); continue } // not the scene's wait, which moves the clock of a record (TRACE)
      const n = answered++
      const { was, now, where, want, spot } = ask.input
      const rows = []
      const at = engine[where?.ref[0]] ?? engine.a // the later heads reuse the head tree
      const compare = now?.path.endsWith('package.json') ? changedPackages : changedExports
      const answer = ask.name === 'symbols.changed' ? { changes: compare(ts, [was.path, base[was.path]], [now.path, head[now.path]]) }
        : ask.input.resume ? { state: 'found' }
        : want === 'usages' ? await take(at.usages(spot, where.files), (x) => rows.push(x)) : want === 'type' ? await at.type(spot) : await at.definition(spot)
      if (rows.length) answer.sent = rows.flatMap((x) => x.rows).length
      await ev(`__asked[${n}].answer(${JSON.stringify({ answer, rows })}), true`)
    }
  })()
  void serve.catch((e) => logs.push(`engine: ${e.stack}`))
}
export async function scene({ ev, cdp, key, sleep, OUT, logs, mode, name }) {
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(50)
    }
    await capture('timeout')
    throw new Error(`Timed out: ${expr}\nasked: ${await ev(`__asked.map((x) => (x.input.want ?? 'changed') + ' ' + (x.input.spot?.word ?? x.input.now.path)).join()`)}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => writeFileSync(join(OUT, `reach-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  await ev(`(() => {
    const look = () => [...document.querySelectorAll('.view-line')].some((x) => x.textContent.includes('taxFor(region:')) ? (window.__drawn = performance.now()) : requestAnimationFrame(look)
    look()
    // The rest before a search starts at the draw. The editor paints its lines later, on a slow computer by hundreds of ms.
    new MutationObserver((_, seen) => { if (document.querySelector('.diff .file')) (window.__filesAt = performance.now(), seen.disconnect()) }).observe(document, { childList: true, subtree: true })
  })()`)
  await answering({ ev, wait, logs, head, base })
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })

  const split = mode === 'split'
  const texts = `[...document.querySelectorAll('.reach-note')].filter((x) => x.checkVisibility({ visibilityProperty: true })).map((x) => x.textContent)`
  /** Every line of code and its number, with its place. */
  const places = () => ev(`[...document.querySelectorAll('.host .view-line, .host .line-numbers, .file-head')].filter((x) => x.checkVisibility()).map((x) => { const b = x.getBoundingClientRect(); return [x.textContent.slice(0, 40), Math.round(b.top * 10), Math.round(b.height * 10)].join('|') }).filter((x) => !/^[|]/.test(x)).sort()`)
  /** The lines are at rest: a box that closes moves them for some frames. */
  const still = async () => { for (let was, now = await places(); String(was) !== String(now); was = now, now = await places()) await sleep(150) }
  const quiet = () => ev(`__asked.filter((x) => x.input.quiet).map((x) => x.input.spot.word)`)

  // The review is there first. Nothing is looked for until it has been still, and what is on its way shows nothing.
  await wait('__asked.length > 0')
  assert.ok(await ev('__asked[0].at > __drawn'), 'the code is on screen before anything is looked for')
  assert.ok(await ev('__asked[0].at - __filesAt') > 700, 'the review is drawn a while before anything is looked for')
  assert.deepEqual(await ev('__asked.map((x) => x.name)'), ['symbols.changed'], 'one at a time')
  await sleep(300)
  const before = await places()
  assert.deepEqual(await ev(texts), [])
  await capture('before')
  // Left on its way: the search ends, and starts again back there.
  await ev(`(document.querySelector('.diff').style.maxHeight = '200px', document.querySelector('.diff').scrollTop = 1e6, true)`)
  await wait('__asked[0].aborted')
  await wait('__asked.length === 2')
  assert.equal(await ev('__asked[1].input.now.path'), 'src/checkout.ts', 'the file being read')
  await ev(`(document.querySelector('.diff').style.maxHeight = '', document.querySelector('.diff').scrollTop = 0, true)`)
  // The keyboard is on the first text while the others come, one after the other.
  await ev(`window.__hold = (input) => !!input.spot && !['taxFor', 'total'].includes(input.spot.word), true`)
  await wait(`${texts}.length === 1`)
  await ev(`window.__first = document.querySelector('.reach-note'), __first.focus(), true`)
  await ev('window.__hold = undefined, true')

  // At the lines of what changed for its users; not where the body alone did, nor where nobody outside uses it, nor for another taxFor.
  // What moved to another file is not said to be removed, and a number is not exact when a place could not be told. Two on a line say their names.
  const said = ['codeOf: export 삭제 · 이 PR 밖 2곳에서 사용', 'nameOf: export 삭제 · 이 PR 밖 2곳에서 사용', '이 PR 밖 2곳 이상에서 사용', 'export 삭제 · 이 PR 밖 2곳에서 사용', '매개변수 추가 · 이 PR 밖 4곳에서 사용', '타입 변경 · 이 PR 밖 2곳에서 사용']
  await wait(`${texts}.length === 6`)
  assert.ok(await ev('document.activeElement === __first'), 'the keyboard stays where it was')
  await wait(`__asked.every((x) => !x.open)`)
  await sleep(1300)
  assert.deepEqual((await ev(texts)).sort(), said.sort())
  assert.deepEqual((await quiet()).filter((x) => x !== 'total').sort(), ['Rate', 'codeOf', 'feeFor', 'flatTax', 'nameOf', 'onlyHere', 'taxFor'], 'once each, and not the one whose body changed')
  assert.deepEqual(await places(), before, 'no line changed its height or place')
  /** The code of the line a text is on. */
  const lineOf = (text) => ev(`(() => {
    const note = [...document.querySelectorAll('.reach-note')].find((x) => x.textContent.startsWith(${JSON.stringify(text)}))
    const at = note.getBoundingClientRect()
    const row = [...note.closest('.editor').querySelectorAll('.view-line')].filter((x) => { const b = x.getBoundingClientRect(); return b.height && Math.abs(b.top - at.top) < 3 && b.left < at.left })
    return row.map((x) => x.textContent.replaceAll('\\u00a0', ' ').trim())
  })()`)
  assert.ok((await lineOf('매개변수 추가')).includes('export function taxFor(region: string, date: Date): number {'))
  assert.ok((await lineOf('타입 변경')).includes('since: Date'), 'at the member that is new')
  assert.ok((await lineOf('codeOf')).includes("export { codeOf, nameOf } from './region'"))
  assert.ok((await lineOf('이 PR 밖')).includes('export function feeFor(total: number): number {'))
  assert.ok((await lineOf('export 삭제')).includes('export function flatTax(total: number): number {'), 'at the removed line')
  assert.deepEqual(await ev(`[...document.querySelectorAll('.reach-note')].map((x) => x.closest('[aria-hidden="true"]')?.className).filter((x) => x !== undefined)`), [], 'open to a screen reader')
  await capture('texts')

  // Who last changed the line stays away from it: one text for a line.
  await ev(`window.__handlers['history.line'] = async () => ({ row: { sha: '1'.repeat(40), author: 'Mina Park', date: '2026-01-01T00:00:00Z', subject: 'Add tax', path: 'src/tax.ts', hunks: [] } }), true`)
  const point = await ev(`(() => {
    const row = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.checkVisibility() && x.textContent.replaceAll('\\u00a0', ' ').includes('taxFor(region: string, date'))
    const b = row.querySelector('span').getBoundingClientRect()
    return [b.left + 60, b.top + b.height / 2]
  })()`)
  const press = async ([x, y]) => { for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }) }
  await press(point)
  await wait(`!!document.querySelector('.line-note')`)
  await sleep(200)
  assert.equal(await ev(`document.querySelector('.line-note').checkVisibility({ visibilityProperty: true })`), false)
  assert.equal((await ev(texts)).length, 6)

  // The keyboard gets from the code to the text, and it opens the box: the files outside first, each kind under its heading.
  const peek = '.peekview-widget'
  const onText = `document.activeElement?.closest('.reach-note')?.textContent`
  for (let i = 0; i < 12 && !(await ev(onText))?.includes('매개변수'); i++) { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await sleep(30) }
  assert.match(await ev(onText) ?? '', /매개변수 추가/)
  assert.equal(await ev(`document.activeElement.ariaLabel`), 'taxFor: 매개변수 추가 · 이 PR 밖 4곳에서 사용')
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  const files = `[...document.querySelectorAll('${peek} .reference-file')].map((x) => [x.closest('.monaco-tl-row').dataset.heading, ...['.label-name', '.count'].map((c) => x.querySelector(c)?.textContent)].join(' ').trim())`
  await wait(`${files}.length === 3 && !!document.querySelector('${peek} .monaco-list-row.selected')`)
  assert.deepEqual(await ev(files), ['이 PR에 없는 파일 invoice.ts 2', 'report.ts 2', '이 PR에서 바뀐 파일 checkout.ts 2'])
  assert.match(await ev(`document.querySelector('${peek} .peekview-title').innerText.replace(/\\s+/g, ' ')`), /^invoice\.ts src .*\(6\)$/)
  assert.match(await ev(`document.querySelector('${peek} .peek-headed').ariaLabel`), /^이 PR에 없는 파일: /)
  await sleep(500)
  await capture('box')
  // The keys step over the headings.
  for (let i = 0; i < 2; i++) { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 }); await sleep(50) }
  assert.match(await ev(`document.querySelector('${peek} .monaco-list-row.focused').innerText`), /report\.ts/)
  await key('Escape', 'Escape')
  await wait(`!document.querySelector('${peek}')`)
  await still()

  // The removed export: its places are those of the base commit. One kind of file has its heading too.
  await ev(`[...document.querySelectorAll('.reach-note')].find((x) => x.textContent.startsWith('export 삭제')).click(), true`)
  await wait(`${files}.length === 1 && !!document.querySelector('${peek} .monaco-list-row.selected')`)
  assert.deepEqual(await ev(files), ['이 PR에 없는 파일 export.ts 2'])
  await sleep(500)
  await capture('removed')
  await key('Escape', 'Escape')
  await wait(`!document.querySelector('${peek}')`)
  await still()

  // None at all is said only when everything was looked at.
  const spoken = `document.querySelector('.monaco-editor-overlaymessage:not(.fadeOut)')?.innerText.trim()`
  for (const [answer, words] of [[{ state: 'found' }, "'taxFor'의 사용처가 없어요."], [{ state: 'found', limit: true }, "확인한 범위에서는 'taxFor'의 사용처를 찾지 못했어요."], [{ state: 'found', unsure: 2 }, "확인한 범위에서는 'taxFor'의 사용처를 찾지 못했어요."], [{ state: 'found', elsewhere: true }, "확인한 범위에서는 'taxFor'의 사용처를 찾지 못했어요."]]) {
    await ev(`window.__plain = orca.plugin.request, orca.plugin.request = async (name, input, options) => (name === 'symbols.find' ? ${JSON.stringify(answer)} : __plain(name, input, options)), true`)
    await press(await ev(`(() => {
      const row = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.checkVisibility() && x.textContent.replaceAll('\\u00a0', ' ').includes('taxFor(region: string, date'))
      const b = row.querySelector('span').getBoundingClientRect()
      return [b.left + 130, b.top + b.height / 2]
    })()`))
    await key('F12', 'F12', 8)
    await wait(`${spoken}?.startsWith(${JSON.stringify(words)})`)
    if (answer.limit) await capture('none-checked')
    await key('Escape', 'Escape')
    await wait(`!${spoken}`)
    await ev('orca.plugin.request = __plain, true')
  }

  // Kept for the head: gone and back, nothing is asked again. Off with the usages of a name, and back.
  const down = async () => { await ev(`document.querySelector('.diff').scrollTop = 1e6, true`); await sleep(1300) }
  await down()
  await wait(`__asked.some((x) => x.input.spot?.word === 'total' && !x.open)`)
  const asked = await ev('__asked.length')
  await ev(`document.querySelector('.diff').scrollTop = 0, true`)
  await sleep(1300)
  await down()
  await ev(`document.querySelector('.diff').scrollTop = 0, true`)
  await wait(`${texts}.length === 6`)
  await sleep(1300)
  assert.equal(await ev('__asked.length'), asked)
  await ev(`orca.settings.set('cursorNames', false), true`)
  await wait(`!document.querySelector('.reach-note')`)
  await ev(`orca.settings.set('cursorNames', true), true`)
  await wait(`${texts}.length === 6`)
  assert.equal(await ev('__asked.length'), asked)

  // A changed behavior has the end of its line first, and the text is back once it is gone.
  await ev(`window.__handlers['explain.changedBehavior'] = async () => ({ checks: [{ hunk: 'src/tax.ts#0', basis: 'export function taxFor(region: string, date: Date): number {', text: '전에는 날짜를 보지 않았지만 이제 2025년까지는 19%예요.', before: '날짜를 보지 않았어요.', after: '2025년까지는 19%예요.' }] }), orca.settings.set('changedBehavior', true), true`)
  await wait(`!!document.querySelector('.changed-behavior-inline')`)
  await wait(`${texts}.length === 5`)
  assert.ok(!(await ev(texts)).some((x) => x.includes('매개변수')))
  await capture('behavior')
  await ev(`orca.settings.set('changedBehavior', false), true`)
  await wait(`${texts}.length === 6`)

  // In little room what changed is cut before the number is, and the title has it all.
  const cut = await ev(`(() => {
    const note = [...document.querySelectorAll('.reach-note')].find((x) => x.textContent.startsWith('매개변수'))
    const room = note.parentElement.style.maxWidth
    note.parentElement.style.maxWidth = '150px'
    const parts = [...note.children].map((x) => x.scrollWidth > x.clientWidth)
    note.parentElement.style.maxWidth = room
    return parts
  })()`)
  assert.deepEqual(cut, [false, true, false])
  assert.equal(await ev(`[...document.querySelectorAll('.reach-note')].find((x) => x.textContent.startsWith('매개변수')).title`), 'taxFor: 매개변수 추가 · 이 PR 밖 4곳에서 사용')

  const to = (sha) => ev(`(() => { const r = JSON.parse(__text); r.github.headSha = '${sha}'.repeat(40); __replace(JSON.stringify(r)); return __asked.length })()`)
  // A definition can lead to usages as part of the same F12 search.
  for (const [sha, outcome] of [['7', 'base'], ['3', 'stopped'], ['2', 'head'], ['e', 'complete'], ['4', 'limit'], ['f', 'cancel'], ['1', 'fail']]) {
    await ev(`window.__missing = true; window.__waitForUsages = true; window.__hold = undefined
      window.__holdReader = input => __waitForUsages && !input.quiet && input.want === 'usages' && input.spot.word === 'taxFor'
      window.__answer = (input, answer) => {
        if (input.now?.path === 'src/tax.ts' && __missing) return { missing: true }
        if (input.spot?.word !== 'taxFor' || input.quiet) return
        if (input.want === 'type') return { state: 'unknown' }
        if (input.want === 'definition') return { state: 'found', self: true }
        if ('${outcome}' === 'fail') throw new Error('the usages search failed')
        if (['base', 'head'].includes('${outcome}')) return
        if ('${outcome}' === 'stopped') return { ...answer, limit: true, stopped: true }
        __missing = false
        if ('${outcome}' === 'limit') return { ...answer, limit: true }
      }`)
    const missing = await to(sha)
    await wait(`document.querySelector('.msg-line').textContent === '파일을 읽을 수 없어요.'`)
    await down()
    await wait(`__asked.slice(${missing}).some(x => x.input.spot?.word === 'total' && !x.open)`)
    await ev(`document.querySelector('.diff').scrollTop = 0`)
    await sleep(400)
    await press(await ev(`(() => {
      const row = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.checkVisibility() && x.textContent.replaceAll('\\u00a0', ' ').includes('taxFor(region: string, date'))
      const b = row.querySelector('span').getBoundingClientRect()
      return [b.left + 130, b.top + b.height / 2]
    })()`))
    const comparisons = () => ev(`__asked.slice(${missing}).filter(x => x.input.now?.path === 'src/tax.ts').length`)
    if (outcome === 'complete') {
      for (let i = 0; i < 2; i++) {
        const from = await ev('__asked.length')
        await ev(`import('/vendor/monaco/monaco.js').then(({ editor }) => {
          editor.getEditors().find((ed) => ed.hasTextFocus()).trigger('keyboard', 'editor.action.showHover', null)
          return true
        })`)
        await wait(`__asked.slice(${from}).some(x => x.input.want === 'type' && !x.open)`)
        await key('Escape', 'Escape')
        await sleep(1300)
      }
      assert.equal(await comparisons(), 1, 'type lookups leave the comparison alone')
    }
    await key('F12', 'F12')
    const search = `__asked.findLast(x => x.input.want === 'usages' && !x.input.quiet)`
    await wait(`${search}?.open`)
    await sleep(1300)
    assert.equal(await comparisons(), 1, 'the definition answer does not restart comparison while usages are pending')
    const completes = outcome === 'complete' || outcome === 'limit'
    const changedSide = outcome === 'base' || outcome === 'head'
    if (changedSide) {
      const from = outcome === 'head' ? await to('5') : await ev(`(() => {
        const r = JSON.parse(__text)
        r.github.mergeBase = '${NEXT_BASE}'.repeat(40)
        __replace(JSON.stringify(r))
        return __asked.length
      })()`)
      await wait(`__asked.slice(${from}).some(x => x.input.now?.path === 'src/tax.ts' && !x.open)`)
    }
    if (outcome === 'cancel') {
      await key('Escape', 'Escape')
      await wait(`${search}?.aborted`)
    } else {
      await ev('window.__waitForUsages = false; true')
      await wait(`!${search}?.open`)
      if (completes || outcome === 'stopped') {
        await wait(`${files}.length === 3`)
        await key('Escape', 'Escape')
        if (completes) await wait(`${texts}.length === 6`)
      }
    }
    await sleep(1300)
    assert.equal(await comparisons(), completes || changedSide ? 2 : 1, `comparison count after a ${outcome} search`)
    await key('Escape', 'Escape')
  }
  await ev('window.__answer = window.__holdReader = undefined, true')

  // Another head: what was on its way for the last one ends. A failure is not the end of it for the session, only for a while.
  await ev('window.__hold = () => true, true')
  const first = await to('c')
  await wait(`__asked.length === ${first + 1}`)
  assert.equal(await ev('__asked.at(-1).input.now.ref[0]'), 'c')
  const second = await to('d')
  await wait(`__asked[${first}].aborted`)
  await wait(`__asked.length === ${second + 1}`)
  await ev(`window.__answer = () => { throw new Error('timed out') }, window.__hold = undefined, true`)
  await wait(`!__asked.at(-1).open`)
  await sleep(1300)
  const failed = await ev('__asked.length')
  await ev(`(() => { const now = Date.now; Date.now = () => now() + 61_000; window.__answer = () => ({ changes: null }); document.querySelector('.diff').dispatchEvent(new Event('scroll')) })(), true`)
  await wait(`__asked.length === ${failed + 1}`)
  // Without a clone nothing is looked for: no text, and no more questions.
  await sleep(1300)
  await ev(`document.querySelector('.diff').dispatchEvent(new Event('scroll')), true`)
  await sleep(1300)
  assert.equal(await ev('__asked.length'), failed + 1)
  assert.deepEqual(await ev(texts), [])
  console.log(`PASS reach ${name}`)
}
