// Harness only: do the label and the ask offer cover code, removed lines, the selection, a card, a card title or a row?
window.__check = () => {
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } }
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  const ask = document.querySelector('.ac-ask:not([hidden])')
  const lab = [...document.querySelectorAll('.ac')].find((e) => e.textContent.trim() && getComputedStyle(e).opacity > 0.5)
  const boxes = { ask: ask && ask.style.visibility !== 'hidden' ? box(ask) : null, label: lab ? box(lab) : null }
  const obstacles = [...document.querySelectorAll('article.card, .chip, [data-anchor="card.title"]')].map((e) => ({ what: e.matches('.chip') ? 'row' : e.matches('h3') ? 'card title' : 'card', ...box(e) })).filter((r) => r.w)
  for (const sp of document.querySelectorAll('.monaco-editor .view-line span span')) if (sp.textContent.trim()) obstacles.push({ what: 'code ' + JSON.stringify(sp.textContent.slice(0, 20)), ...box(sp) })
  for (const s of document.querySelectorAll('.monaco-editor .selected-text, .monaco-editor .ac-use')) obstacles.push({ what: 'selection/use', ...box(s) })
  const out = {}
  for (const [k, b] of Object.entries(boxes)) out[k] = b ? { box: b, hits: obstacles.filter((o) => hit(b, o)).map((o) => o.what) } : null
  out.eachOther = !!(boxes.ask && boxes.label && hit(boxes.ask, boxes.label))
  out.labelText = lab?.textContent
  return out
}
// Harness only: hold the screen still for a screenshot (the capture lands seconds later).
window.__freeze = () => {
  const t = performance.now(), d = Date.now()
  performance.now = () => t
  Date.now = () => d
  window.setTimeout = () => 0
  window.setInterval = () => 0
}
