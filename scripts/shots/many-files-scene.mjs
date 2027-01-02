// A review of more files than get an editor at once: what is far from the screen waits without one, at its height, and everything still reaches it.
import assert from 'node:assert/strict'

const FILES = 90
const FAR = 80
const path = (i) => `src/part${String(i).padStart(2, '0')}.ts`
const lines = (i) => Array.from({ length: 40 }, (_, k) => k % 8 === 3
  ? [{ type: 'del', oldNo: k + 1, text: `const v${k} = old(${i})` }, { type: 'add', newNo: k + 1, text: `const v${k} = made(${i})` }]
  : [{ type: 'ctx', oldNo: k + 1, newNo: k + 1, text: `export const line${k} = ${i} + ${k}` }]).flat()
const finding = (id, i) => ({ id, file: path(i), line: 20, severity: 'major', title: `Finding ${id}`, message: 'Seeded.', thread: [] })
export const seed = `window.__asked = []
sessionStorage.setItem('review-document', ${JSON.stringify(JSON.stringify({
  version: 3, id: 'many-files', title: 'Many files', summary: '', status: 'open', repo: { base: 'main', head: 'x' }, notes: [],
  files: Array.from({ length: FILES }, (_, i) => ({ path: path(i), status: 'modified', hunks: [{ header: '@@ -1,40 +1,40 @@', lines: lines(i) }] })),
  findings: [finding('near', 0), finding('far', FAR)]
}))})
{
  let orca
  Object.defineProperty(window, 'orca', { configurable: true, get: () => orca, set: (v) => {
    const { request } = v.plugin
    v.plugin.request = (name, ...a) => (window.__asked.push(name), request(name, ...a))
    orca = v
  } })
}`

export async function scene({ ev, cdp, key, sleep }) {
  const until = async (what, expr) => {
    for (let i = 0; i < 160; i++) { if (await ev(expr)) return; await sleep(50) }
    assert.fail(what)
  }
  const made = `document.querySelectorAll('.monaco-diff-editor').length`
  const diff = `document.querySelector('.diff')`
  const file = (i) => `document.querySelector('.file[aria-label="${path(i)}"]')`
  const drawn = (i) => `!!${file(i)}.querySelector('.view-line')`
  /** The code of a file is drawn, and some of it is on screen. */
  const seen = (i) => `(() => { const a = ${file(i)}.getBoundingClientRect(), b = ${diff}.getBoundingClientRect(); return ${drawn(i)} && a.top < b.bottom - 100 && a.bottom > b.top + 100 })()`
  /** With the scroll event, a frame later. `wheel`: not by the scrollbar or a jump, which send none. */
  const scroll = (top, wheel = true) => ev(`new Promise((done) => { const d = ${diff}; if (${wheel}) d.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); d.scrollTop = ${top}; requestAnimationFrame(() => requestAnimationFrame(() => done(true))) })`)
  /** No more editors for 600 ms. */
  const rest = async () => {
    for (let n = -1, same = 0; same < 6;) { const now = await ev(made); same = now === n ? same + 1 : 0; n = now; await sleep(100) }
    return ev(made)
  }

  await until('the review is drawn', `${drawn(0)} && !!document.querySelector('[data-anchor="file-fold-all"]')`)
  await ev(`document.querySelector('[data-anchor="file-fold-all"]').click()`)
  await until('every file is open', `document.querySelectorAll('.file.collapsed').length === 0`)
  const first = await rest()
  assert.ok(first >= 60 && first < 65, `60 editors, and the others wait: ${first}`)
  assert.equal(await ev(drawn(70)), false)
  await ev(`window.__asked.length = 0`)

  // Halfway at once, past all that is drawn.
  const tall = await ev(`${diff}.scrollHeight`)
  await scroll(`${file(70)}.getBoundingClientRect().top - d.getBoundingClientRect().top + d.scrollTop + 200`, false)
  assert.equal(await ev(seen(70)), true, 'what is on screen is drawn with the scroll')
  const at = await ev(`${file(70)}.getBoundingClientRect().top`)
  await rest()
  assert.equal(await ev(`${file(70)}.getBoundingClientRect().top`), at, 'the code being read stays while the files around it are drawn')
  assert.equal(await ev(drawn(69)) && await ev(drawn(71)), true, 'the files beside it are drawn ahead')
  assert.equal(await ev(`${diff}.scrollHeight`), tall, 'a waiting file had its height already')
  await until('the search for a changed name goes on while files wait', `window.__asked.includes('symbols.changed')`)
  for (let i = 0; i < 6; i++) { // up, into files that wait
    await scroll('d.scrollTop - 500')
    const label = await ev(`(() => { const f = [...document.querySelectorAll('.file')].find((f) => f.getBoundingClientRect().bottom > ${diff}.getBoundingClientRect().top + 200); window.__read = f; return f.getBoundingClientRect().bottom })()`)
    await sleep(150)
    assert.equal(await ev(`window.__read.getBoundingClientRect().bottom`), label, 'nothing moves on the way up')
  }

  // Text in a box stays, however far the person goes.
  await ev(`document.querySelector('[data-anchor="tab.findings"]').click()`)
  await ev(`document.querySelector('[data-anchor="row.near"]').click()`)
  await until('the first finding', seen(0))
  await key('c', 'KeyC')
  await until('its box', `!!document.activeElement?.matches('textarea')`)
  await cdp('Input.insertText', { text: 'kept text' })
  await scroll('d.scrollHeight')
  await until('the end is drawn', seen(FILES - 1))
  await rest()
  await scroll('0')
  await until('the text is still there', `[...document.querySelectorAll('textarea')].some((x) => x.value === 'kept text')`)
  await ev(`document.activeElement.blur()`)

  // A finding in a file that waits.
  await cdp('Page.reload')
  await until('the review is back', drawn(0))
  const back = await rest()
  assert.ok(back < 65, `also on a return: ${back}`)
  assert.equal(await ev(drawn(FAR)), false)
  await ev(`document.querySelector('[data-anchor="row.far"]').click()`)
  const card = `(() => { const c = document.getElementById('card-far')?.getBoundingClientRect(), b = ${diff}.getBoundingClientRect(); return !!c?.height && c.top >= b.top && c.top < b.bottom })()`
  await until('a finding in a waiting file is shown', `${seen(FAR)} && ${card}`)
  await sleep(600)
  assert.equal(await ev(card), true, 'and stays on screen')
  console.log('many-files: ok')
}
