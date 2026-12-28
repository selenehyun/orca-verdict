// A press while the review still opens: a key that only moves is done once the review is there, and one that decides is not, and says why.
import assert from 'node:assert/strict'

/** Before the page: with `hold` in the session's storage, the opening waits for `__openNow`. With `empty` the file has no text yet
 *  (`__text` is the real one), and the question whether it is a PR's form waits for `__noForm`. */
export const holding = `Object.defineProperty(window, 'orca', { configurable: true, set(orca) {
  const { get } = orca.storage
  orca.storage.get = async (k) => { if (k.startsWith('cost:') && sessionStorage.getItem('hold')) await new Promise((done) => (window.__openNow = done)); return get(k) }
  if (sessionStorage.getItem('empty')) {
    const session = orca.document.session.bind(orca.document)
    let first = true
    orca.document.session = (o) => session({ ...o, decode: (c) => { if (!first) return o.decode(c); first = false; window.__text = c.text; return o.decode({ ...c, text: '' }) } })
  }
  Object.defineProperty(window, 'orca', { value: orca, writable: true, configurable: true })
} })
Object.defineProperty(window, '__handlers', { configurable: true, set(handlers) {
  Object.defineProperty(window, '__handlers', { value: handlers, writable: true, configurable: true })
  if (sessionStorage.getItem('empty')) handlers['gh.isPrLauncher'] = () => new Promise((done) => (window.__noForm = () => done(false)))
} })`

export async function scene({ ev, cdp, key, sleep, OUT, logs }) {
  const { writeFileSync } = await import('node:fs')
  const until = async (what, expr) => {
    for (let i = 0; i < 200; i++) { if (await ev(expr)) return; await sleep(50) }
    assert.fail(`${what}: ${await ev('document.body.innerText.slice(0, 600)')}\n${logs.slice(-6).join('\n')}`)
  }
  const current = `document.querySelector('.panel .row[aria-current="true"]')?.dataset.anchor`
  const rows = `[...document.querySelectorAll('.panel .row')].map((row) => row.dataset.anchor)`
  const said = `document.querySelector('[data-anchor="bar.message"]')?.textContent ?? ''`
  const decided = `document.body.innerText.match(/판정 (\\d+\\/\\d+)/)?.[1]`
  await until('opened', current)
  const [first, second] = await ev(rows)
  assert.equal(await ev(current), first)

  const opening = async (press) => {
    await ev("sessionStorage.setItem('hold', '1'), window.__left = true")
    await cdp('Page.reload')
    await until('still opening', '!window.__left && window.__openNow')
    await press()
    await ev('window.__openNow()')
    await until('opened again', current)
  }
  await opening(() => key('j', 'KeyJ'))
  await until('J is done once the review is there', `${current} === ${JSON.stringify(second)}`)
  await sleep(500)
  assert.equal(await ev(current), second, 'once')

  // The page is empty until then, so it is said with the first drawing, however late that comes.
  await opening(async () => { await key('a', 'KeyA'); await sleep(4300) })
  await until('the true reason', `(${said}).includes('리뷰를 여는 중이었어요')`)
  writeFileSync(`${OUT}/opening-press.png`, Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await sleep(500)
  assert.equal(await ev(decided), '2/7', 'A decided nothing')
  await key('a', 'KeyA')
  await until('A decides now', `${decided} === '3/7'`)
  // A press while the page finds out that there is no review is not one for the review that comes later.
  await ev("sessionStorage.removeItem('hold'), sessionStorage.setItem('empty', '1'), window.__left = true")
  await cdp('Page.reload')
  await until('asks for a form', '!window.__left && window.__noForm')
  const before = await ev(`document.body.innerText`)
  await key('j', 'KeyJ')
  await ev('window.__noForm()')
  await until('says there is no review', `document.body.innerText !== ${JSON.stringify(before)}`)
  await ev('window.__replace(window.__text)')
  await until('the review came', current)
  await sleep(700)
  assert.equal(await ev(current), first, 'nothing was pressed in this review')
  // A click still held when the review gets ready: said once it ends, and not in the review that comes after.
  await ev("sessionStorage.removeItem('empty'), sessionStorage.setItem('text', window.__text)")
  const mouse = (type) => cdp('Input.dispatchMouseEvent', { type, x: 500, y: 400, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 })
  await ev("sessionStorage.setItem('hold', '1'), window.__left = true")
  await cdp('Page.reload')
  await until('still opening', '!window.__left && window.__openNow')
  await mouse('mousePressed')
  await ev('window.__openNow()')
  await sleep(500)
  assert.equal(await ev(current), undefined, 'the drawing waits for the release')
  await mouse('mouseReleased')
  await until('the reason after the release', `(${said}).includes('리뷰를 여는 중이었어요')`)
  await until('the message goes', `!(${said}).includes('리뷰를 여는 중이었어요')`)
  await ev("window.__replace(JSON.stringify({ ...JSON.parse(sessionStorage.getItem('text')), id: 'another-review', title: 'Another' }))")
  await until('another review', "document.title === 'Another'")
  await sleep(500)
  assert.ok(!await ev(`(${said}).includes('리뷰를 여는 중이었어요')`), 'nothing was pressed while this one opened')
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC ')), [])
  console.log('PASS opening-press')
}
