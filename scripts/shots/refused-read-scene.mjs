// Orca refuses a call when the plugin makes too many at once. A refused read is not an empty one: what was saved stays, and a cursor
// that is off asks no model.
import assert from 'node:assert/strict'

const PATHS = ['a.ts', 'b.ts', 'c.ts']
const lines = (path) => Array.from({ length: 60 }, (_, i) => i % 9 === 3
  ? [{ type: 'del', oldNo: i + 1, text: `old ${path} ${i}` }, { type: 'add', newNo: i + 1, text: `new ${path} ${i}` }]
  : [{ type: 'ctx', oldNo: i + 1, newNo: i + 1, text: `const a${i} = '${path}'` }]).flat()
const review = JSON.stringify({
  version: 3, id: 'refused-read', title: 'Refused read', summary: '', status: 'open', repo: { base: 'main', head: 'x' }, notes: [],
  files: PATHS.map((path) => ({ path, hunks: [{ header: '@@ -1,60 +1,60 @@', lines: lines(path) }] })),
  findings: [{ id: 'f', file: 'a.ts', line: 4, severity: 'major', title: 'A finding', message: 'Seeded.', thread: [] }]
})
/** `refuse` in sessionStorage: which reads fail, and with which code. A rate limit refuses each once; anything else, always. */
export const seed = `sessionStorage.setItem('review-document', ${JSON.stringify(review)})
window.__asked = []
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
    if (code === 'rate_limited') window.__refuse.keys = keys.filter((k) => k !== hit)
    throw Object.assign(new Error('seeded refusal'), { code, ...(code === 'rate_limited' ? { retryAfterMs: 200 } : {}) })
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
  console.log('refused-read: ok')
}
