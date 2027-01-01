import assert from 'node:assert/strict'

/** 300 findings in one file. */
export const seed = () => JSON.stringify({ version: 3, title: 'Many findings', summary: '', status: 'open', repo: { base: 'main', head: 'many' }, notes: [],
  files: [{ path: 'src/many.ts', hunks: [{ header: '@@ -0,0 +1,300 @@', lines: Array.from({ length: 300 }, (_, i) => ({ type: 'add', newNo: i + 1, text: `export const n${i} = ${i}` })) }] }],
  findings: Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, file: 'src/many.ts', line: i + 1, severity: 'major', title: `Check n${i}`, message: `Seeded ${i}.`, thread: [] })) })

/** Reads `expr` in the page with the list open, as a closed one is not redrawn, and leaves the list as it was, all in one frame. */
export const inOpenList = (expr) => `(() => {
  const press = () => document.querySelector('[data-anchor="header.list"]').click() // drawn anew by each press
  const closed = document.body.classList.contains('list-collapsed')
  if (closed) press()
  const read = ${expr}
  if (closed) press()
  return read
})()`

export async function scene({ ev, key, sleep }) {
  const ready = async (condition) => {
    for (let i = 0; i < 200; i++) {
      if (await ev(condition)) return
      await sleep(50)
    }
    assert.fail(condition)
  }
  const toggle = `document.querySelector('[data-anchor="header.list"]').click()`
  const panel = "document.querySelector('.panel')"
  const list = `${panel}.querySelector('.plist')`
  const closed = "document.body.classList.contains('list-collapsed')"
  const card = "document.querySelector('article.card')?.id"
  await ready(`${card} === 'card-n0' && !!document.querySelector('.diff .view-line')`)
  if (await ev(closed)) await ev(toggle)
  const top = await ev(`(${list}.scrollTop = 90, ${list}.scrollTop)`)
  assert.equal(top, 90)
  await ev(toggle)
  await ready(`getComputedStyle(${panel}).visibility === 'hidden'`)
  await key('j', 'KeyJ')
  await ready(`${card} === 'card-n1'`)
  await key('k', 'KeyK')
  await ready(`${card} === 'card-n0'`)
  await ev(`window.oldRow = ${list}.querySelector('.row'); document.querySelector('[data-anchor="btn.ask"]').click()`)
  await ready("!!document.querySelector('.compose textarea')")
  assert.equal(await ev(`window.oldRow === ${list}.querySelector('.row')`), true, 'opening a comment keeps the closed list')
  await key('Escape', 'Escape')
  await ready("!document.querySelector('.compose textarea')")
  await key('a', 'KeyA')
  await ready(`${card} === 'card-n1' && JSON.parse(window.__ackBuffer()).findings[0].decision?.state === 'accepted'`)
  assert.deepEqual(await ev(`(() => {
    ${toggle}
    return [getComputedStyle(${panel}).visibility, ${list}.scrollTop, ${list}.querySelectorAll('.row').length,
      ${list}.querySelector('.row[aria-current="true"]')?.dataset.anchor, ${list}.getAnimations({ subtree: true }).length]
  })()`), ['visible', top, 299, 'row.n1', 0])
  const replace = `(change) => { const r = JSON.parse(window.__ackBuffer()); change(r); window.__replace(JSON.stringify(r)) }`
  await ev(`(${replace})(r => { r.findings[1].explain = { steps: [{ id: "step", kind: "code", ref: "head", path: "src/many.ts", line: 2, note: "Read this line." }] } })`)
  await key("e", "KeyE")
  await ready(`!!document.querySelector(".walk:not([hidden]) .walk-note")`)
  const closing = await ev(`(() => {
    ${toggle}
    const state = () => {
      const panel = ${panel}
      const tab = panel.querySelector(".ph .tab[aria-selected=true]")
      return [getComputedStyle(panel).visibility, panel.inert, document.querySelector("main.diff").hidden, Number(tab.textContent.match(/[0-9]+/)?.[0])]
    }
    const before = state()
    const update = ${replace}
    update(r => { r.findings.push({ id: "late", file: "src/many.ts", line: 10, severity: "major", title: "Late finding", message: "Seeded.", thread: [] }) })
    return [before, state()]
  })()`)
  assert.deepEqual(closing, [["visible", true, true, 300], ["visible", true, true, 301]])
  console.log('PASS closed-list')
}
