import assert from 'node:assert/strict'

// Each piece reaches the document session at once. The dot follows when the pieces stop.
export async function scene({ ev, sleep, logs }) {
  const until = async (expr) => {
    for (let i = 0; i < 200; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${await ev("document.querySelector('.ac-selection')?.outerHTML")}\n${logs.slice(-15).join('\n')}`)
  }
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
  const saved = "JSON.stringify((JSON.parse(window.__ackBuffer()).selectionExplanations ?? []).map((x) => x.text))"
  const dot = (title) => `[...document.querySelectorAll('.selection-mark-gutter .selection-mark-dot')].find((x) => x.title === '${title}')`
  const select = async (text) => {
    await ev(`(async () => {
      window.__piece = undefined
      const monaco = await import('/vendor/monaco/monaco.js')
      const editor = monaco.editor.getEditors().find((x) => x.getModel()?.uri.toString() === 'review-modified:/src/cart.ts')
      const [{ range }] = editor.getModel().findMatches('${text}', false, false, true, null, false)
      editor.revealLineInCenter(range.startLineNumber)
      editor.focus()
      editor.setSelection(range, 'mouse')
    })()`)
    await until('!!window.__piece')
  }
  const piece = (text, previousTitle) => ev(`(() => {
    window.__piece('${text}')
    return { shown: ${shown}, saved: ${saved}, oldDot: !!${dot(previousTitle)} }
  })()`)

  await select('Math.max')
  await piece('First part')
  await until(`!!${dot('First part')}`)
  assert.deepEqual(await piece('Latest part', 'First part'), { shown: 'Latest part', saved: '["Latest part"]', oldDot: true })
  await ev("window.__end('The whole answer')")
  await until(`${saved} === '["The whole answer"]' && !!${dot('The whole answer')}`)
  await ev("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))")

  // Closed before its end, its dot opens the last text at once, and is named after it soon.
  await select('price')
  await piece('Begun')
  await until(`!!${dot('Begun')}`)
  assert.deepEqual(await ev(`(() => {
    window.__piece('Left here')
    const streamed = { shown: ${shown}, saved: ${saved}, oldDot: !!${dot('Begun')} }
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    const closed = !document.querySelector('${card}');
    ${dot('Begun')}.click()
    document.querySelector('main.diff').style.display = 'none'
    return { streamed, closed, shown: ${shown} }
  })()`), { streamed: { shown: 'Left here', saved: '["The whole answer","Left here"]', oldDot: true }, closed: true, shown: 'Left here' })
  await until(`!!${dot('Left here')}`)
  await ev("document.querySelector('main.diff').style.display = ''")
  // Folding already draws the latest words. The waiting redraw must not end its slide.
  await ev("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))")
  await select('discount')
  await piece('Folding first')
  await until(`!!${dot('Folding first')}`)
  await ev(`(() => {
    const timeout = window.setTimeout, clear = window.clearTimeout
    let scheduled, run
    window.setTimeout = (callback, delay, ...args) => {
      if (delay !== 500) return timeout(callback, delay, ...args)
      run = callback
      return scheduled = timeout(() => {}, 60000)
    }
    try { window.__piece('Folding latest') } finally { window.setTimeout = timeout }
    window.clearTimeout = (id) => { if (id === scheduled) run = undefined; clear(id) }
    window.__pieceDue = () => { window.clearTimeout = clear; clear(scheduled); run?.() }
    const animate = Element.prototype.animate
    Element.prototype.animate = function (frames, options) {
      const slide = animate.call(this, frames, options)
      if (this.matches('.fold-picture')) { slide.pause(); slide.currentTime = 1 }
      return slide
    }
    document.querySelector('.file[aria-label="src/cart.ts"] .file-head .name').click()
  })()`)
  await until("!!document.querySelector('.fold-picture')")
  assert.equal(await ev("window.__pieceDue(); !!document.querySelector('.fold-picture')"), true, 'the fold keeps sliding after its own redraw')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS explanation-saves')
}
