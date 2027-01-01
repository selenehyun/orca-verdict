import assert from 'node:assert/strict'

// An explanation that comes in pieces: each one shows, but only the first and the last save the review and draw it again. What was seen is saved
// however the answer goes: closed, closed from its dot, or with the tab hidden.
export async function scene({ ev, cdp, key, drag, sleep, logs }) {
  const until = async (expr) => {
    for (let i = 0; i < 200; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${await ev("document.querySelector('.ac-selection')?.outerHTML")}\n${logs.slice(-15).join('\n')}`)
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await until("!!document.querySelector('.file[aria-label=\"src/cart.ts\"] .editor.modified .view-line')")
  await ev(`(() => {
    window.__handlers['director.plan'] = (input) => input.selectionId ? new Promise((resolve) => {
      window.__piece = (text) => { for (const on of window.__pon['cursor.selectionAnswer']) on({ id: input.selectionId, text, verdictFrame: input.verdictFrame }) }
      window.__end = (text) => resolve({ cues: [{ form: 'label', text }], dropped: [], source: 'director', ms: 30 })
    }) : { cues: [], dropped: [], source: 'director', ms: 5 }
    window.__handlers['cursor.selectionTrace'] = async () => ({ commits: [], decisions: [], notes: [] })
  })()`)
  const card = '.ac-selection:not([hidden])'
  const shown = `document.querySelector('${card} [role=status]')?.textContent`
  const dots = "document.querySelectorAll('.selection-mark-gutter .selection-mark-dot').length"
  const saved = "JSON.stringify((JSON.parse(window.__ackBuffer()).selectionExplanations ?? []).map((x) => x.text))"
  const spot = (text, end) => ev(`(() => {
    const line = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.includes('Math.max'))
    line.scrollIntoView({ block: 'center' })
    const nodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
    for (let n; (n = nodes.nextNode());) {
      const i = n.data.indexOf(${JSON.stringify(text)})
      if (i < 0) continue
      const range = document.createRange()
      range.setStart(n, i), range.setEnd(n, i + ${text.length})
      const r = range.getBoundingClientRect()
      return [${end} ? r.right : r.left + 1, r.top + r.height / 2]
    }
  })()`)
  const select = async (from, to) => {
    await ev('window.__piece = undefined')
    await spot(from, false)
    await sleep(500)
    await drag(await spot(from, false), await spot(to, true))
    await until('!!window.__piece')
  }
  const piece = async (text) => {
    await ev(`window.__piece(${JSON.stringify(text)})`)
    await until(`${shown} === ${JSON.stringify(text)}`)
  }

  await select('Math', 'max')
  await sleep(1000)
  await ev('window.was = window.__verdict.renders')
  const count = Number(await ev(dots))
  await piece('Part 1')
  await until(`${dots} === ${count + 1}`)
  await until(`${saved} === '["Part 1"]'`)
  const first = await ev('window.__verdict.renders - window.was')
  const later = await ev(`(() => {
    const was = window.__verdict.renders
    for (let i = 2; i <= 12; i++) window.__piece('Part ' + i)
    return { shown: ${shown}, draws: window.__verdict.renders - was }
  })()`)
  await ev("window.__end('The whole answer')")
  await until(`${saved} === '["The whole answer"]'`)
  await sleep(300)
  const all = await ev('window.__verdict.renders - window.was')
  console.log('draws', JSON.stringify({ first, later: later.draws, all }))
  assert.equal(later.shown, 'Part 12', 'each piece shows at once')

  // Closed from the keyboard while it is written again: the text seen last is saved, and the focus goes back to the dot.
  await key('Escape', 'Escape')
  await until(`!document.querySelector('${card}')`)
  await ev("document.querySelector('.selection-mark-gutter .selection-mark-dot').click()")
  await until(`${shown} === 'The whole answer'`)
  await ev(`window.__piece = undefined; document.querySelector('${card} .ac-selection-actions button:last-child').click()`)
  await until('!!window.__piece')
  await piece('Again 1')
  await piece('Again 2')
  await ev(`document.querySelector('${card} button:not(:disabled)').focus()`)
  await key('Escape', 'Escape')
  await until(`!document.querySelector('${card}') && ${saved} === '["Again 2"]'`)
  await sleep(500)
  assert.ok(await ev("document.activeElement.matches('.selection-mark-dot')"), 'the focus is on the dot: ' + await ev('document.activeElement.outerHTML.slice(0, 200)'))

  // The tab is hidden.
  await select('qty', 'qty')
  await piece('Other 1')
  await piece('Other 2')
  await ev("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden")
  await until(`${saved} === '["Again 2","Other 2"]'`)
  // Nobody says anything: Orca may take the frame away.
  await piece('Other 3')
  await until(`${saved} === '["Again 2","Other 3"]'`)
  // Another selection takes its place.
  await piece('Other 4')
  await select('Math', 'Math')
  await until(`${saved} === '["Again 2","Other 4"]'`)

  assert.deepEqual({ first, later: later.draws, all }, { first: 1, later: 0, all: 2 }, 'the review is drawn for the first text and for the whole one')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS explanation-saves')
}
