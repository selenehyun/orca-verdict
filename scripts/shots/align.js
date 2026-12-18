// Harness only: in-page alignment probe. For each row, the visual atoms (text runs by their glyph box,
// boxed elements like chips/checkboxes/buttons/svg by their border box) and their vertical centers.
window.__alignRows = [
  ['top-bar', 'header.top'],
  ['top-pr', 'header.top .gh-pr'],
  ['tabs', '.panel .tabs'],
  ['section', '.panel .sec'],
  ['file-row', '.files .frow'],
  ['folder-row', '.files .dir'],
  ['thread-sub', '.gh-list .gh-sub'],
  ['thread-row', '.gh-list .row'],
  ['finding-row', '.plist .row:not(.gh-list .row)'],
  ['file-head', '.file-head'],
  ['card-head', '.gh-th-head'],
  ['card-author', '.gh-meta'],
  ['panel-foot', '.pfoot .cov'],
  ['footer', 'footer .bar']
]
window.__align = () => {
  const out = []
  const boxed = (e) => {
    if (/^(svg|img|input|kbd|textarea|select)$/i.test(e.tagName)) return true
    const s = getComputedStyle(e)
    const bg = s.backgroundColor.match(/[\d.]+/g)
    const hasBg = bg && (bg.length < 4 || Number(bg[3]) > 0)
    const hasBorder = parseFloat(s.borderTopWidth) > 0 && !/transparent|rgba\(\d+, \d+, \d+, 0\)/.test(s.borderTopColor)
    const ring = /inset 0px 0px 0px 1px|0px 0px 0px 1px/.test(s.boxShadow)
    return hasBg || hasBorder || ring
  }
  const name = (e) => (e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : ''))
  for (const [label, sel] of window.__alignRows) {
    let i = 0
    for (const row of document.querySelectorAll(sel)) {
      const rb = row.getBoundingClientRect()
      if (!rb.width || rb.bottom < 0 || rb.top > innerHeight) continue
      const atoms = []
      const walk = (el, depth) => {
        for (const n of el.childNodes) {
          if (n.nodeType === 3) {
            if (!n.textContent.trim()) continue
            const r = document.createRange(); r.selectNodeContents(n)
            const rs = [...r.getClientRects()].filter((x) => x.width)
            if (!rs.length) continue
            if (rs.length > 1 && Math.abs(rs[rs.length - 1].top - rs[0].top) > 4) continue // wrapped text: not a single-line atom
            atoms.push({ what: `"${n.textContent.trim().slice(0, 14)}" in ${name(el)}`, c: rs[0].top + rs[0].height / 2, h: rs[0].height })
          } else if (n.nodeType === 1) {
            const b = n.getBoundingClientRect()
            if (!b.width || !b.height || getComputedStyle(n).visibility === 'hidden' || getComputedStyle(n).position === 'absolute') continue // absolute: decoration off the row's line (the progress meter)
            if (n.matches('.m, .md, .spacer, .sp, .covbar i, .monaco-editor, .gh-c, .gh-reply, textarea')) continue
            if (n !== row && depth > 0 && b.height > rb.height + 1) continue
            if (n.tagName.toLowerCase() !== 'path' && boxed(n)) atoms.push({ what: name(n), c: b.top + b.height / 2, h: b.height })
            if (!/^(svg|input)$/i.test(n.tagName)) walk(n, depth + 1)
          }
        }
      }
      walk(row, 0)
      // A wrapped flex row (narrow widths) has several lines: atoms whose vertical ranges overlap share a line.
      const lines = []
      for (const a of atoms.sort((x, y) => x.c - y.c)) {
        const l = lines.find((l) => a.c - a.h / 2 < l.bottom && a.c + a.h / 2 > l.top)
        if (l) { l.atoms.push(a); l.top = Math.min(l.top, a.c - a.h / 2); l.bottom = Math.max(l.bottom, a.c + a.h / 2) } else lines.push({ top: a.c - a.h / 2, bottom: a.c + a.h / 2, atoms: [a] })
      }
      const id = `${label}#${i++}`
      lines.forEach((l, k) => {
        if (l.atoms.length < 2) return
        const cs = l.atoms.map((a) => a.c).sort((a, b) => a - b)
        const med = cs[Math.floor(cs.length / 2)]
        const spread = cs[cs.length - 1] - cs[0]
        out.push({ row: id + (lines.length > 1 ? `/line${k + 1}` : ''), rect: [rb.left, rb.top, rb.width, rb.height], spread: Math.round(spread * 10) / 10, off: l.atoms.filter((a) => Math.abs(a.c - med) > 0.5).map((a) => `${a.what} ${a.c - med > 0 ? '+' : ''}${Math.round((a.c - med) * 10) / 10}px`) })
      })
    }
  }
  return out
}
