// Orca refuses a call when the plugin makes too many at once. A refused read is not an empty one: what was saved stays, and a cursor
// that is off asks no model.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PATHS = ['a.ts', 'b.ts', 'c.ts']
const lines = (path) => Array.from({ length: 60 }, (_, i) => i % 9 === 3
  ? [{ type: 'del', oldNo: i + 1, text: `old ${path} ${i}` }, { type: 'add', newNo: i + 1, text: `new ${path} ${i}` }]
  : [{ type: 'ctx', oldNo: i + 1, newNo: i + 1, text: `const a${i} = '${path}'` }]).flat()
const review = JSON.stringify({
  version: 3, id: 'refused-read', previous: 'older', title: 'Refused read', summary: '', status: 'open', repo: { base: 'main', head: 'x' }, notes: [],
  files: PATHS.map((path) => ({ path, hunks: [{ header: '@@ -1,60 +1,60 @@', lines: lines(path) }] })),
  findings: [{ id: 'f', file: 'a.ts', line: 4, severity: 'major', title: 'A finding', message: 'Seeded.', thread: [{ id: 'answer', from: 'agent', at: '2026-12-01T00:00:00Z', text: 'An answer' }] }]
})
const unnamed = JSON.stringify({ ...JSON.parse(review), id: undefined, previous: undefined, title: 'Unnamed' })
/** `refuse` in sessionStorage: which reads fail, and with which code. 'rate_limited' refuses each once, 'limit' (the same code) until
 *  the keys are cleared (a cost never answers then), 'hold' answers once `__release` is called, with what was stored when it was asked. Anything else, always.
 *  A request to the worker named in `keys` is answered once `__answer` is called. */
export const seed = `{
  const id = sessionStorage.getItem('unnamed')
  sessionStorage.setItem('review-document', id ? JSON.stringify({ ...${unnamed}, ...(id === 'no' ? {} : { id }) }) : ${JSON.stringify(review)})
}
window.__asked = []
window.__unhandled = []
window.__read = []
new MutationObserver((_, o) => document.querySelector('.file') && (o.disconnect(), window.__drawnAt = performance.now())).observe(document, { childList: true, subtree: true })
addEventListener('unhandledrejection', (e) => window.__unhandled.push(String(e.reason)))
{
  let orca
  const wanted = JSON.parse(sessionStorage.getItem('refuse') ?? 'null')
  sessionStorage.removeItem('refuse')
  window.__refuse = wanted ?? { keys: [] }
  window.__refused = []
  const guard = (get) => async (key) => {
    const { keys, code } = window.__refuse
    const hit = key && keys.find((k) => key.startsWith(k))
    window.__read.push(key)
    if (!hit) return get(key)
    window.__firstRefused ??= performance.now()
    window.__refused.push(hit)
    if (code === 'rate_limited' || code === 'hold') window.__refuse.keys = keys.filter((k) => k !== hit)
    if (code === 'hold') {
      const value = await get(key)
      await new Promise((done) => (window.__release = done))
      return value
    }
    if (code === 'limit' && hit === 'cost:') await new Promise(() => {})
    throw Object.assign(new Error('seeded refusal'), code === 'limit' || code === 'rate_limited' ? { code: 'rate_limited', retryAfterMs: 200 } : { code })
  }
  Object.defineProperty(window, 'orca', { configurable: true, get: () => orca, set: (v) => {
    if (sessionStorage.getItem('level')) void v.settings.set('cursorLevel', sessionStorage.getItem('level')) // the stub starts with its own
    v.storage.get = guard(v.storage.get)
    v.settings.get = guard(v.settings.get)
    const { request } = v.plugin
    v.plugin.request = (name, ...a) => (window.__asked.push(name), window.__refuse.keys.includes(name) ? new Promise((go) => (window.__answer = go)).then(() => request(name, ...a)) : request(name, ...a))
    orca = v
  } })
}`

export async function scene({ ev, cdp, sleep }) {
  const until = async (what, expr) => {
    for (let i = 0; i < 200; i++) { if (await ev(expr)) return; await sleep(50) }
    assert.fail(what)
  }
  const press = (anchor) => ev(`document.querySelector('[data-anchor="${anchor}"]').click()`)
  const mem = `JSON.parse(sessionStorage.getItem('mem') ?? '{}')`
  const kept = () => ev(`(({ scroll, ...view }) => JSON.stringify([view, ${mem}['seen:refused-read']]))(${mem}['view:refused-read'])`)
  const open = `[...document.querySelectorAll('.file')].map((f) => +!!f.querySelector('.host')?.offsetHeight).join('')`
  const drawn = (files) => until(`the files as they were left (${files})`, `${open} === '${files}'`)
  const back = async (keys, code) => {
    await ev(`sessionStorage.setItem('refuse', ${JSON.stringify(JSON.stringify({ keys, code }))})`)
    await cdp('Page.reload')
    await until('the review is drawn', `!!document.querySelector('.file .host')?.offsetHeight`)
    await until('every read was refused', `${JSON.stringify(keys)}.every((k) => window.__refused.includes(k))`)
  }
  /** What a person does first; it saves the view. */
  const scrolled = async (top) => {
    await ev(`(() => { const d = document.querySelector('.diff'); d.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); d.scrollTop = ${top} })()`)
    await sleep(1200)
  }

  await until('the review is drawn', `!!document.querySelector('.file .host')?.offsetHeight`)
  await press('tab.files')
  // The second file is folded, which marks it as read.
  await press('file-name.b.ts')
  const files = '101'
  await drawn(files)
  await until('the view and what was seen are saved', `${mem}['view:refused-read']?.tab === 'files' && !!${mem}['seen:refused-read']`)
  await sleep(600)
  const left = await kept()

  await back(['view:', 'seen:', 'cursorLevel'], 'rate_limited')
  await drawn(files)
  await scrolled(120)
  assert.equal(await kept(), left, 'a refused read goes again, and what was saved stays')
  await sleep(2500)
  assert.deepEqual(await ev(`window.__asked.filter((x) => /^(director|explain)\\./.test(x))`), [], 'the cursor is off: no model is asked')

  await back(['view:', 'seen:'], 'unavailable')
  await scrolled(160)
  assert.equal(await kept(), left, 'a read that fails for good saves nothing over what it did not read')
  await back([], '')
  await drawn(files)

  // Turned on and off again while the review is open, and Orca refuses that last read.
  await ev(`orca.settings.set('cursorLevel', 'normal')`)
  await until('the director opens', `window.__asked.includes('director.open')`)
  await ev(`(window.__refuse = { keys: ['cursorLevel'], code: 'rate_limited' }, orca.settings.set('cursorLevel', 'off'))`)
  await until('the director ends', `window.__refused.includes('cursorLevel') && window.__asked.includes('director.close')`)
  // The director ends while the level is still unknown, not only once it is read.
  await ev(`(window.__refuse = { keys: [] }, orca.settings.set('cursorLevel', 'normal'), window.__asked = [])`)
  await until('the director opens again', `window.__asked.includes('director.open')`)
  await ev(`(window.__asked = [], window.__refuse = { keys: ['cursorLevel'], code: 'limit' }, orca.settings.set('cursorLevel', 'off'))`)
  await until('the director ends before the level is read', `window.__asked.includes('director.close')`)
  await ev('window.__refuse = { keys: [] }')
  await sleep(400)
  // An older answer ('normal') comes after the newer one ('off').
  await ev(`sessionStorage.setItem('level', 'normal')`)
  await back(['cursorLevel'], 'hold')
  await until('the older level is held', '!!window.__release')
  await ev(`orca.settings.set('cursorLevel', 'off')`)
  await sleep(200)
  await ev('window.__release()')
  await sleep(800)
  assert.deepEqual(await ev(`window.__asked.filter((x) => x === 'director.open')`), [], 'an older answer does not turn the cursor on')

  await back([], '')
  await until('a cursor that is on starts with the review', `window.__asked.includes('director.open')`)

  // A level that cannot be read for another reason is asked for once, and the cursor stays off.
  await back(['cursorLevel'], 'unavailable')
  await sleep(2500)
  assert.deepEqual(await ev(`[window.__refused.length, window.__asked.includes('director.open')]`), [1, false], 'no retry on a lasting error')
  await ev(`sessionStorage.removeItem('level')`)

  // The seen state cannot be read, but the one of the round before can: that one shows, and is not saved over the other.
  const seen = () => ev(`JSON.stringify(${mem}['seen:refused-read'])`)
  const before = await seen()
  await ev(`orca.storage.set('seen:older', { at: '2026-11-30T00:00:00Z', findings: {}, hunks: [] })`)
  await back(['seen:refused-read'], 'unavailable')
  await until('the answer since the round before shows', `!!document.querySelector('.delta .link')`)
  await ev(`document.querySelector('.delta .link').click()`)
  await until('it was looked at', `!document.querySelector('.delta .link')`)
  assert.equal(await seen(), before, 'the seen state of the round before is not saved over one that was not read')

  // Refused on and on, and one read that never ends: the review opens in time. What comes later changes nothing on the page, and what
  // was kept stays whole for the next time.
  const folds = (key) => `Object.keys(${mem}['${key}']?.folds ?? {}).length`
  /** The limit is 5 s from the first read; the rest is for drawing. */
  const inTime = async () => {
    const took = await ev('window.__drawnAt - window.__firstRefused')
    assert.ok(took < 5600, `the review opens by one deadline, not after ${took} ms`)
  }
  const whole = await ev(`JSON.stringify(${mem}['view:refused-read'])`)
  await back(['view:', 'cost:'], 'limit')
  await inTime()
  await press('tab.files')
  await drawn('111')
  await press('file-name.c.ts')
  await drawn('110')
  await ev('window.__refuse = { keys: [] }')
  await scrolled(80)
  await drawn('110')
  assert.equal(await ev(`JSON.stringify(${mem}['view:refused-read'])`), whole, 'a view that was not read is not written')
  await back([], '')
  await drawn(files)

  // Two settings of changed lines could not be read: only what is changed is saved, and a list is read at the press.
  await ev(`(orca.storage.set('foldMoves', 'fold'), orca.storage.set('formKindsOff', ['indent']))`)
  await back(['foldMoves', 'formKindsOff'], 'unavailable')
  await press('header.settings')
  await until('the menu', `!!document.querySelector('[data-anchor="editorSet.open"]')`)
  await press('editorSet.open')
  await until('the settings', `!!document.querySelector('[data-key="form.quotes"]')`)
  const tick = async (kind) => { await ev(`document.querySelector('[data-key="form.${kind}"]').click()`); await sleep(200) }
  const kinds = () => ev(`[${mem}.formKindsOff, ${mem}.foldMoves]`)
  await tick('quotes')
  assert.deepEqual(await kinds(), [['indent'], 'fold'], 'nothing is saved over a list that was not read')
  await ev('window.__refuse = { keys: [] }')
  await tick('commas')
  assert.deepEqual(await kinds(), [['indent', 'commas', 'quotes'], 'fold'])
  await tick('indent')
  await tick('indent')
  assert.deepEqual(await kinds(), [['commas', 'quotes'], 'fold'], 'what was ticked last counts')

  // Another tab changes a kind already saved here. A different checkbox must leave that change alone.
  await ev(`orca.storage.set('formKindsOff', ['quotes'])`)
  await tick('indent')
  assert.deepEqual(await kinds(), [['indent', 'quotes'], 'fold'])

  // The list's width comes after the person sized it.
  await ev(`orca.storage.set('panelWidth', 500)`)
  await back(['panelWidth'], 'hold')
  const width = () => ev(`document.querySelector('[data-anchor="panel.resize"]').parentElement.getBoundingClientRect().width`)
  await ev(`document.querySelector('[data-anchor="panel.resize"]').focus()`)
  for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 })
  await sleep(100)
  const sized = await width()
  assert.equal(sized, 240)
  await ev('window.__release()')
  await sleep(200)
  assert.equal(await width(), sized, 'a width read late does not undo the one just chosen')

  // A review that gets its id while it is on screen: what is done before its view is read under that id stays.
  await ev(`sessionStorage.setItem('unnamed', 'no')`)
  await back([], '')
  await press('tab.files')
  await press('file-name.b.ts')
  await drawn('101')
  await sleep(600)
  // First: it gets the id while it still opens, and the worker does not answer. The deadline stays the same, the settings do not
  // wait for the move, and the kept view moves along for the next time.
  await ev(`sessionStorage.setItem('refuse', JSON.stringify({ keys: ['view:', 'gh.peek', 'agent.peek'], code: 'limit' }))`)
  await cdp('Page.reload')
  await until('the page asks', `window.__refused?.includes('view:') && !!window.__replace`)
  await sleep(2000)
  await ev(`window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'early' }))`)
  await sleep(500)
  assert.equal(await ev(`window.__read.filter((k) => k === 'focusMode').length`), 2, 'the settings are read at once')
  await until('the review is drawn', `!!document.querySelector('.file .host')?.offsetHeight`)
  await inTime()
  await ev('window.__refuse = { keys: [] }')
  await until('the view moved', `${folds('view-migrated:early')} === 1`)
  await sleep(600)
  assert.equal(await ev(`${mem}['view:early'] === undefined`), true)
  await ev(`sessionStorage.setItem('unnamed', 'early')`)
  await back([], '')
  await drawn('101')
  await ev(`sessionStorage.setItem('unnamed', 'no')`)
  await back([], '')
  await press('tab.files')
  await press('file-name.b.ts')
  await drawn('101')
  await sleep(600)
  await ev(`(window.__refuse = { keys: ['view-migrated:'], code: 'hold' }, window.__release = undefined, window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'named' })))`)
  await until('the view is read under the new id', '!!window.__release')
  await press('file-name.c.ts')
  await drawn('100')
  await sleep(600)
  await ev(`window.__release()`)
  await until('it is saved under the new id', `${folds('view:named')} === 2`)
  await drawn('100')
  assert.deepEqual(await ev(`Object.keys(${mem}).filter((k) => /^view:/.test(k) && !/:(named|early|refused-read)$/.test(k))`), [], 'nothing is saved under the old name')
  // The next round draws before the move, but needs the older seen state for its change list.
  await ev(`sessionStorage.setItem('unnamed', 'no')`)
  await back([], '')
  await until('the unnamed seen state was saved', `Object.keys(${mem}).some((k) => k.startsWith('seen:t-'))`)
  const oldSeen = await ev(`Object.keys(${mem}).find((k) => k.startsWith('seen:t-'))`)
  await ev(`orca.storage.set(${JSON.stringify(oldSeen)}, { at: '2026-11-30T00:00:00Z', findings: {}, hunks: [] })`)
  await ev(`(window.__refuse = { keys: [${JSON.stringify(oldSeen)}], code: 'hold' }, window.__release = undefined, window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'previous-round' })))`)
  await until('the earlier seen state is still moving', '!!window.__release')
  await ev(`window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'next-round', previous: 'previous-round', title: 'Next round' }))`)
  await until('the next round is drawn', `document.title === 'Next round'`)
  await sleep(1000)
  await ev('window.__release()')
  await until('the previous round moved', `!!${mem}['seen:previous-round']`)
  await until('the next round shows what changed since the previous one', `!!document.querySelector('.delta .link')`)

  // A move that is refused on and on holds no other review that takes the tab, and ends.
  await ev(`sessionStorage.setItem('unnamed', 'no')`)
  await back([], '')
  await press('tab.files')
  await press('file-name.b.ts')
  await sleep(600)
  const old = await ev(`Object.keys(${mem}).find((k) => /^view:/.test(k) && !/:(named|early|refused-read|previous-round|next-round)$/.test(k))`)
  await ev(`(window.__refuse = { keys: [${JSON.stringify(old)}], code: 'limit' }, window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'stuck' })))`)
  await until('the move is refused', `window.__refused.includes(${JSON.stringify(old)})`)
  await ev(`(window.__from = performance.now(), window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'after', title: 'After' })))`)
  await until('the other review keeps its seen state', `!!${mem}['seen:after'] && !!document.querySelector('.file')`)
  assert.ok(await ev('performance.now() - window.__from') < 3000, 'it does not wait for the move')
  await sleep(5000)
  const refusals = await ev('window.__refused.length')
  await sleep(1000)
  assert.equal(await ev('window.__refused.length'), refusals, 'the move ends')
  // Another review takes the tab, and its question cards cannot be read.
  await ev(`(window.__refuse = { keys: ['asks:'], code: 'unavailable' }, window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'next', title: 'Next' })))`)
  await until('the question cards were asked for', `window.__refused.includes('asks:')`)
  await sleep(200)
  assert.deepEqual(await ev('window.__unhandled'), [])
  console.log('refused-read: ok')
}

/** What could not be read is said once, by a toast no other one covers for good. */
export async function told({ ev, cdp, drag, sleep, OUT }) {
  const until = async (what, expr) => {
    for (let i = 0; i < 200; i++) { if (await ev(expr)) return; await sleep(50) }
    assert.fail(what)
  }
  const name = `${process.env.LOC ?? 'ko'}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}`
  const toasts = `[...document.querySelectorAll('.workspace-toast-copy')].map((x) => x.textContent)`
  const opened = async (keys) => {
    await ev(`sessionStorage.setItem('refuse', ${JSON.stringify(JSON.stringify({ keys, code: 'unavailable' }))})`)
    await cdp('Page.reload')
    await until('the review is drawn', `!!document.querySelector('.file .host')?.offsetHeight`)
  }
  const shown = async (picture) => {
    await until(`${picture} is told`, `${toasts}.length > 0`)
    await sleep(700)
    writeFileSync(join(OUT, `unread-${picture}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
    const at = await ev(`(({ left, right, top }) => [left >= 0 && right <= innerWidth && top >= 0])(document.querySelector('.workspace-toast').getBoundingClientRect())`)
    assert.deepEqual(at, [true], 'the toast is on the page')
    return ev(toasts)
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: Number(process.env.W ?? 1400), height: 800, deviceScaleFactor: 2, mobile: false })
  await ev(`sessionStorage.setItem('level', 'normal')`)
  await opened([])
  await until('the director opens at the saved level', "window.__asked.includes('director.open')")
  await ev('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  assert.deepEqual(await ev(toasts), [], 'nothing is told when all was read')

  await opened(['view:', 'review.bind'])
  const view = await shown('view')
  assert.equal(view.length, 1)
  await until('the bind is held', "typeof window.__answer === 'function'")
  await ev('window.__answer()')
  await until('the tab reports its status after binding', "window.__asked.includes('review.status')")
  assert.deepEqual(await ev(toasts), view, 'the tab that gets its file keeps it')

  await opened(['cursorLevel'])
  const cursor = await shown('cursor')
  assert.equal(cursor.length, 1)
  assert.notEqual(cursor[0], view[0])
  // The guide is really off: the order takes the rules without a model, and a drag explains nothing. Nothing of it is saved.
  const card = `!!document.querySelector('.ac-selection:not([hidden])')`
  const select = async () => drag(...await ev(`(() => {
    const line = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.checkVisibility() && x.textContent.replaceAll('\\u00a0', ' ').includes('const a1 '))
    const range = new Range()
    range.selectNodeContents(line.querySelector('span'))
    const { left, top, height } = range.getBoundingClientRect()
    return [[left + 2, top + height / 2], [left + 70, top + height / 2]]
  })()`))
  await until('the rules are read', `window.__asked.includes('review.rules')`)
  await select()
  await sleep(2200) // the stub answers a selection in 1.3 s
  assert.equal(await ev(card), false, 'no explanation card')
  assert.deepEqual(await ev(`window.__asked.filter((x) => /^(director\\.|explain\\.|review\\.order$)/.test(x))`), [], 'no model is asked')
  await ev('window.__refuse = { keys: [] }')
  assert.equal(await ev(`orca.settings.get('cursorLevel')`), 'normal', 'what was saved stays')
  // Another tab saves it, and this time it is read: the guide is back by itself.
  await ev(`orca.settings.set('cursorLevel', 'normal')`)
  await until('the guide is back', `window.__asked.includes('director.open')`)
  await select()
  await until('a drag is explained again', card)
  // And off again when a later read fails.
  await ev(`(window.__asked = [], window.__refuse = { keys: ['cursorLevel'], code: 'unavailable' }, orca.settings.set('cursorLevel', 'normal'))`)
  await until('the guide is off again', `window.__asked.includes('director.close') && !(${card})`)
  // It can be turned on where the text says, also at the default level.
  const checked = `document.querySelector('.ac-levels [aria-checked="true"]')`
  const levels = `[...document.querySelectorAll('.ac-levels [role="radio"]')]`
  await ev(`document.querySelector('[data-anchor="header.settings"]').click()`)
  assert.equal(await ev(`${levels}.indexOf(${checked})`), 0, 'the guide shows as off')
  await ev('window.__asked = []; window.__refuse = { keys: [] }')
  await ev(`${levels}[2].click()`)
  await until('the guide is on', `window.__asked.includes('director.open')`)
  assert.equal(await ev(`${levels}.indexOf(${checked})`), 2)

  await opened(['view:', 'cursorLevel'])
  const both = await shown('both')
  assert.equal(both.length, 1, 'both in one toast')
  assert.ok(both[0] !== view[0] && both[0] !== cursor[0])
  // New results still go in front and end on their own time.
  const key = async (key, code, windowsVirtualKeyCode) => {
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, text: type === 'keyDown' && key.length === 1 ? key : undefined, windowsVirtualKeyCode })
  }
  const front = `document.querySelector('.workspace-toast[data-front="true"]')`
  const undo = `${front}?.querySelector('.workspace-toast-action button')`
  const spoken = `[...document.querySelectorAll('.question-status [data-kind^="toast-"]')].map((line) => line.textContent)`
  assert.equal(await ev(`${spoken}.filter((text) => text === ${JSON.stringify(both[0])}).length`), 1)
  await ev(`document.querySelector('.diff').focus()`)
  await key('s', 'KeyS', 83)
  await until('another toast is in front', `${toasts}.length === 2`)
  assert.equal(await ev(`${toasts}[1]`), both[0])
  await until('the view toast expires on its own', `${toasts}.length === 1`)
  assert.deepEqual(await ev(toasts), both, 'the unread toast stays past the old deadline')
  assert.equal(await ev(`${spoken}.filter((text) => text === ${JSON.stringify(both[0])}).length`), 1, 'showing it again does not speak it again')

  await key('a', 'KeyA', 65)
  await until('Undo is in front', `!!(${undo})`)
  assert.equal(await ev(`${toasts}[1]`), both[0])
  await ev(`${undo}.focus()`)
  await key(' ', 'Space', 32)
  await until('the decision was undone', `!JSON.parse(window.__ackBuffer()).findings[0].decision && !(${undo})`)
  await until('the Undo result expires on its own', `${toasts}.length === 1`)
  assert.deepEqual(await ev(toasts), both)

  await ev(`${front}.querySelector('.icon-btn').focus()`)
  await key(' ', 'Space', 32)
  assert.deepEqual(await ev(toasts), [], 'the unread toast closes by keyboard')
  console.log('refused-read told: ok')
}
