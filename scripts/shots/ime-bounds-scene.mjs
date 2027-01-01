import assert from 'node:assert/strict'

export async function scene({ ev, cdp, logs }) {
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await ev(`(async () => {
    const { editor } = await import('/vendor/monaco/monaco.js')
    const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    while (!document.querySelector('.diff .editor.modified .view-line')) await frame()
    const sent = { updateSelectionBounds: new Map(), updateControlBounds: new Map() }
    for (const [name, last] of Object.entries(sent)) {
      const send = EditContext.prototype[name]
      EditContext.prototype[name] = function (rect) { last.set(this, rect); return send.call(this, rect) }
    }
    const diff = document.querySelector('.diff')
    const views = editor.getEditors().filter((view) => diff.contains(view.getDomNode()))
    const redraw = async () => { for (const view of views) view.render(true); await frame() }
    window.unfocusedBounds = async () => {
      document.activeElement.blur()
      await redraw()
      return [views.length >= 2, ...Object.values(sent).map((last) => last.size)]
    }
    window.focusedBounds = async (side) => {
      const view = views.find((view) => view.getDomNode().closest('.editor.' + side) && view.getModel().getLineCount() > 8)
      const atCaret = () => {
        const rects = Object.values(sent).map((last) => last.get(document.activeElement.editContext)) // first: asking for the position draws
        const at = view.getScrolledVisiblePosition(view.getPosition()), box = view.getDomNode().getBoundingClientRect()
        return rects.every((rect) => !!rect && Math.abs(rect.left - box.left - at.left) < 2 && Math.abs(rect.top - box.top - at.top) < 2 && rect.height === at.height)
      }
      view.setPosition({ lineNumber: 6, column: 5 })
      await frame()
      view.focus()
      await frame()
      const focused = atCaret()
      view.setPosition({ lineNumber: 3, column: 2 })
      await frame()
      return [focused, atCaret()]
    }
  })()`)
  assert.deepEqual(await ev('unfocusedBounds()'), [true, 0, 0], 'unfocused Split editors skip bounds writes when redrawn')
  for (const side of ['original', 'modified']) assert.deepEqual(await ev(`focusedBounds('${side}')`), [true, true], `${side}: the bounds stand at the caret on focus and after a move`)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS ime-bounds')
}
