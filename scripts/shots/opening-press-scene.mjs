// A press while the review still opens: a key that only moves is done once the review is there, and one that decides is not, and says why.
import assert from 'node:assert/strict'

/** Before the page: with `hold` in the session's storage, the opening waits for `__openNow`. */
export const holding = `Object.defineProperty(window, 'orca', { configurable: true, set(orca) {
  const { get } = orca.storage
  orca.storage.get = async (k) => { if (k.startsWith('cost:') && sessionStorage.getItem('hold')) await new Promise((done) => (window.__openNow = done)); return get(k) }
  Object.defineProperty(window, 'orca', { value: orca, writable: true, configurable: true })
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

  await opening(() => key('a', 'KeyA'))
  // The page is empty until then, so it is said with the first drawing.
  await until('the true reason', `(${said}).includes('리뷰를 여는 중이었어요')`)
  writeFileSync(`${OUT}/opening-press.png`, Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await sleep(500)
  assert.equal(await ev(decided), '2/7', 'A decided nothing')
  await key('a', 'KeyA')
  await until('A decides now', `${decided} === '3/7'`)
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC ')), [])
  console.log('PASS opening-press')
}
