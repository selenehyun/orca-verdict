// Harness only: synthetic pointer input at CSS points (Monaco listens to pointer/mouse events).
window.__drive = async (steps) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const fire = (type, x, y, detail = 1) => {
    const el = document.elementFromPoint(x, y)
    const P = type.startsWith('pointer') ? PointerEvent : MouseEvent
    el.dispatchEvent(new P(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, buttons: type.endsWith('up') ? 0 : 1, detail, pointerId: 1, pointerType: 'mouse', isPrimary: true, view: window }))
  }
  for (const s of steps) {
    if (s.wait) await sleep(s.wait)
    if (s.drag) {
      let [[x1, y1], [x2, y2]] = s.drag.map((p) => (typeof p[0] === 'string' ? window.__pt(...p) : p))
      // Place the caret first: a synthetic drag otherwise extends from wherever it was. Clicking may scroll: measure again.
      fire('pointerdown', x1, y1); fire('mousedown', x1, y1); fire('pointerup', x1, y1); fire('mouseup', x1, y1)
      await sleep(600)
      ;[[x1, y1], [x2, y2]] = s.drag.map((p) => (typeof p[0] === 'string' ? window.__pt(...p) : p))
      fire('pointerdown', x1, y1); fire('mousedown', x1, y1)
      for (let i = 1; i <= 8; i++) { const x = x1 + ((x2 - x1) * i) / 8, y = y1 + ((y2 - y1) * i) / 8; fire('pointermove', x, y); fire('mousemove', x, y); await sleep(16) }
      fire('pointerup', x2, y2); fire('mouseup', x2, y2)
    }
    if (s.dbl) {
      const [x, y] = s.dbl
      for (const d of [1, 2]) { fire('pointerdown', x, y, d); fire('mousedown', x, y, d); fire('pointerup', x, y, d); fire('mouseup', x, y, d); fire('click', x, y, d) }
      fire('dblclick', x, y, 2)
    }
  }
  return document.querySelector('.ac')?.textContent
}
/** Client point of the start (or end) of the n-th visible occurrence of `text` in the code or a selector's text. */
window.__pt = (text, end = false, n = 0, root = '.monaco-editor .view-lines') => {
  for (const r of document.querySelectorAll(root)) {
    const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT)
    for (let node; (node = w.nextNode()); ) {
      const i = node.data.indexOf(text)
      if (i < 0) continue
      if (n-- > 0) continue
      const range = document.createRange()
      range.setStart(node, i)
      range.setEnd(node, i + text.length)
      const b = range.getBoundingClientRect()
      return [end ? b.right - 1 : b.left + 1, b.top + b.height / 2]
    }
  }
  return null
}
/** The first occurrence of `text` inside the code viewport (below the sticky heads). */
window.__vis = (text, end = false) => {
  for (let n = 0; n < 30; n++) {
    const p = window.__pt(text, end, n)
    if (!p) return null
    if (p[1] > 110 && p[1] < innerHeight - 60) return p
  }
  return null
}
