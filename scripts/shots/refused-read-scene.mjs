// Orca refuses a call when the plugin makes too many at once. A refused read is not an empty one: what was saved stays, and a cursor
// that is off asks no model.
import assert from 'node:assert/strict'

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
 *  the keys are cleared, 'hold' answers once `__release` is called, with what was stored when it was asked. Anything else, always. */
export const seed = `sessionStorage.setItem('review-document', sessionStorage.getItem('unnamed') ? ${JSON.stringify(unnamed)} : ${JSON.stringify(review)})
window.__asked = []
window.__unhandled = []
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
    if (!hit) return get(key)
    window.__refused.push(hit)
    if (code === 'rate_limited' || code === 'hold') window.__refuse.keys = keys.filter((k) => k !== hit)
    if (code === 'hold') {
      const value = await get(key)
      await new Promise((done) => (window.__release = done))
      return value
    }
    throw Object.assign(new Error('seeded refusal'), code === 'limit' || code === 'rate_limited' ? { code: 'rate_limited', retryAfterMs: 200 } : { code })
  }
  Object.defineProperty(window, 'orca', { configurable: true, get: () => orca, set: (v) => {
    v.storage.get = guard(v.storage.get)
    v.settings.get = guard(v.settings.get)
    const { request } = v.plugin
    v.plugin.request = (name, ...a) => (window.__asked.push(name), request(name, ...a))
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
  await ev(`orca.settings.set('cursorLevel', 'normal')`)
  await back(['cursorLevel'], 'hold')
  await until('the older level is held', '!!window.__release')
  await ev(`orca.settings.set('cursorLevel', 'off')`)
  await sleep(200)
  await ev('window.__release()')
  await sleep(800)
  assert.deepEqual(await ev(`window.__asked.filter((x) => x === 'director.open')`), [], 'an older answer does not turn the cursor on')

  // The seen state cannot be read, but the one of the round before can: that one shows, and is not saved over the other.
  const seen = () => ev(`JSON.stringify(${mem}['seen:refused-read'])`)
  const before = await seen()
  await ev(`orca.storage.set('seen:older', { at: '2026-11-30T00:00:00Z', findings: {}, hunks: [] })`)
  await back(['seen:refused-read'], 'unavailable')
  await until('the answer since the round before shows', `!!document.querySelector('.delta .link')`)
  await ev(`document.querySelector('.delta .link').click()`)
  await until('it was looked at', `!document.querySelector('.delta .link')`)
  assert.equal(await seen(), before, 'the seen state of the round before is not saved over one that was not read')

  // Refused on and on: the review opens all the same, and the view that comes later keeps what the person did meanwhile.
  const folds = (key) => `Object.keys(${mem}['${key}']?.folds ?? {}).length`
  const one = await ev(folds('view:refused-read'))
  await back(['view:', 'cost:'], 'limit')
  await press('tab.files')
  await drawn('111')
  await press('file-name.c.ts')
  await drawn('110')
  await sleep(600)
  assert.equal(await ev(folds('view:refused-read')), one, 'nothing is saved before the view is read')
  await ev('window.__refuse = { keys: [] }')
  await drawn('100')
  await until('both are saved', `${folds('view:refused-read')} === ${one + 1}`)

  // One setting of changed lines could not be read: changing another does not save a default over it.
  await ev(`(orca.storage.set('foldMoves', 'fold'), orca.storage.set('formKindsOff', ['indent']))`)
  await back(['foldMoves', 'formKindsOff'], 'unavailable')
  await ev('window.__refuse = { keys: [] }')
  await press('header.settings')
  await until('the menu', `!!document.querySelector('[data-anchor="editorSet.open"]')`)
  await press('editorSet.open')
  await until('the settings', `!!document.querySelector('[data-key="form.quotes"]')`)
  await ev(`document.querySelector('[data-key="form.quotes"]').click()`)
  await until('the kind is saved', `${mem}.formKindsOff.includes('quotes')`)
  assert.deepEqual(await ev(`[${mem}.formKindsOff, ${mem}.foldMoves]`), [['indent', 'quotes'], 'fold'])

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
  await ev(`sessionStorage.setItem('unnamed', '1')`)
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
  assert.deepEqual(await ev(`Object.keys(${mem}).filter((k) => /^view:/.test(k) && !/:(named|refused-read)$/.test(k))`), [], 'nothing is saved under the old name')
  // Another review takes the tab, and its question cards cannot be read.
  await ev(`(window.__refuse = { keys: ['asks:'], code: 'unavailable' }, window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'next', title: 'Next' })))`)
  await until('the question cards were asked for', `window.__refused.includes('asks:')`)
  await sleep(200)
  assert.deepEqual(await ev('window.__unhandled'), [])
  console.log('refused-read: ok')
}
