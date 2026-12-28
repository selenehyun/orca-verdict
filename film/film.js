// Draws the film at t seconds. Everything comes from t, so a renderer may ask for any frame in any order.
(() => {
  const M = window.MARKS, F = window.FILM, $ = (s) => document.querySelector(s), VW = 1776, VH = 800, FULL = VW / 700
  const clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10) }, mix = (a, b, p) => a + (b - a) * p
  const part = (t, [from, len]) => ease((t - from) / len)
  const canvas = $('#code'), c = canvas.getContext('2d'); c.imageSmoothingQuality = 'high'
  const all = [...Object.values(M).flatMap((m) => m.pics ?? [m])], img = new Map()
  const load = async (p) => { const i = new Image(); i.src = 'assets/' + p.file; await i.decode(); img.set(p, await createImageBitmap(i)) }
  /** The camera at t: scale, left, top, scroll. Whole pixels while it rests. */
  function camera(t) {
    const n = F.camera.findIndex(([end]) => t < end), k = n < 0 ? F.camera.length - 1 : n, to = F.camera[k], from = F.camera[Math.max(0, k - 1)]
    const p = n < 0 || !to[1] ? (n < 0 ? 1 : 0) : ease((t - (to[0] - to[1])) / to[1])
    // The scale goes by equal factors, and the point the picture grows from stands still.
    const s = from[2] * (to[2] / from[2]) ** p, q = from[2] === to[2] ? p : (1 / s - 1 / from[2]) / (1 / to[2] - 1 / from[2])
    const v = { s, x: mix(from[3], to[3], q), y: mix(from[4], to[4], q), scroll: mix(from[5], to[5], from[2] === to[2] ? p : q) }
    if (p === 0 || p === 1) { v.x = Math.round(v.x * s) / s; v.y = Math.round(v.y * s) / s; v.scroll = Math.round(v.scroll * s) / s }
    return v
  }
  /** The rendition of a picture for a scale: the smallest that is not too small, else the largest. */
  const pick = (name, s) => { const ps = [...M[name].pics].sort((a, b) => a.s - b.s); return ps.find((p) => p.s >= s * .999) ?? ps.at(-1) }
  /** One band of a picture, y0..y1 of it, drawn with its top at `at` (css px of the review) and `h` high. */
  function band(name, v, y0, y1, at, h = y1 - y0, clip) {
    const x0 = M[name].x0, p = pick(name, v.s), h1 = Math.min(h, y1 - y0, p.h - y0)
    if (h1 <= 0) return
    const X = (p.x - x0 - v.x) * v.s, Y = (at - v.y) * v.s
    if (Y > VH || Y + h1 * v.s < 0) return
    const kx = img.get(p).width / p.w, ky = img.get(p).height / p.h
    // Only what is in the window: a long picture is not scaled as a whole.
    let a = Math.max(0, -Y / v.s - 2), b = Math.min(h1, (VH - Y) / v.s + 2); if (b <= a) return
    a = Math.floor(a * ky) / ky
    c.drawImage(img.get(p), 0, (y0 + a) * ky, p.w * kx, (b - a) * ky, X, Y + a * v.s, p.w * v.s, (b - a) * v.s)
  }
  const joins = new Map()
  /** The rows two pictures share, as [y in a, y in b], with only the places where the distance changes. */
  function shared(a, b) {
    const key = a + '>' + b; if (joins.has(key)) return joins.get(key)
    const at = new Map(M[b].rows), out = [[0, 0]]
    if (M[a].rows[0][1] !== M[b].rows[0][1]) out.push([a, b].map((x) => M[x].rows[0][1] - 51)) // the row of the map, which a new row above pushes down
    for (const [k, y] of M[a].rows) if (at.has(k) && at.get(k) >= out.at(-1)[1] && y >= out.at(-1)[0]) out.push([y, at.get(k)])
    const kept = out.filter((x, i) => !i || i === out.length - 1 || out[i + 1][0] - x[0] !== out[i + 1][1] - x[1] || x[0] - out[i - 1][0] !== x[1] - out[i - 1][1])
    joins.set(key, kept); return kept
  }
  function picture(name, v) {
    const long = name[0] === 't'
    if (!long) return band(name, v, 0, M[name].h, 0)
    c.save(); c.beginPath(); c.rect(0, (F.head - v.y) * v.s, VW, VH + 2000); c.clip()
    band(name, v, 0, name === 't2' ? F.cutAt : M[name].h, -v.scroll)
    if (name === 't2') { c.fillStyle = window.GROUND; c.fillRect(0, (F.cutAt - v.scroll - v.y) * v.s, VW, VH + 2000); band('g0', v, F.G.from, M.g0.h, F.G.at - v.scroll) }
    c.restore(); c.save(); c.beginPath(); c.rect(0, 0, VW, Math.max(0, (F.head - v.y) * v.s)); c.clip(); band(name, v, 0, F.head, 0); c.restore()
  }
  /** Between two pictures: what stands between two shared rows opens or closes, and the rows below move along. */
  function change(a, b, p, v) {
    if (a[0] === 't' && b[0] === 't') { c.save(); c.beginPath(); c.rect(0, Math.max(0, (F.head - v.y) * v.s), VW, VH); c.clip() }
    const list = shared(a, b), q = ease(p), fade = clamp(q * 1.25), dy = a[0] === 't' ? -v.scroll : 0; let y = 0
    list.forEach(([ya, yb], i) => {
      const na = list[i + 1]?.[0] ?? M[a].h, nb = list[i + 1]?.[1] ?? M[b].h, ha = na - ya, hb = nb - yb, h = i + 1 === list.length ? Math.max(ha, hb) : mix(ha, hb, q)
      c.globalAlpha = 1; band(a, v, ya, na, y + dy, h); c.globalAlpha = fade; band(b, v, yb, nb, y + dy, h); c.globalAlpha = 1; y += h
    })
    if (a[0] === 't' && b[0] === 't') c.restore()
  }
  function code(t, v) {
    c.fillStyle = window.GROUND; c.fillRect(0, 0, VW, VH)
    const k = F.states.findLastIndex(([from]) => t >= from), [from, name, len = 0, kind] = F.states[k], p = len ? (t - from) / len : 1, was = F.states[k - 1]?.[1]
    if (p >= 1) return picture(name, v)
    if (kind === 'fade') { picture(was, camera(from - .001)); c.globalAlpha = 1; const under = document.createElement('canvas'); under.width = VW; under.height = VH; const g = under.getContext('2d'); g.drawImage(canvas, 0, 0); c.fillStyle = window.GROUND; c.fillRect(0, 0, VW, VH); picture(name, v); c.globalAlpha = 1 - ease(p); c.drawImage(under, 0, 0); c.globalAlpha = 1; return }
    if (kind === 'type') { // letter by letter
      picture(was, v); const xs = M[name].spots.chars, [x, y, w, h] = M[name].spots.box, n = Math.floor(p * xs.length), x0 = M[name].x0
      if (n) { // the letters so far, and no hint of the empty box behind them
        const X = (px) => (px - x0 - v.x) * v.s, Y = (y + 5 - v.y) * v.s, H = (h - 10) * v.s
        c.save(); c.beginPath(); c.rect(X(x + 6), Y, (w - 12) * v.s, H); c.clip(); picture(name, v); c.fillStyle = under(X(x + 8), Y + 2); c.fillRect(X(xs[n - 1]), Y, w * v.s, H); c.restore() }
      return
    }
    change(was, name, p, v)
  }
  const under = (x, y) => `rgb(${c.getImageData(Math.round(x), Math.round(y), 1, 1).data.slice(0, 3).join(',')})`
  const place = (to, t) => {
    if (to === 'finish') { const f = M.bar.finish; return [(f[0] - 300 + f[2] * .7) * FULL, VH - (1500 - f[1] - f[3] * .6) * FULL] }
    if (to === 'send') { const d = M.dialog; return [VW / 2 + (d.send[0] + d.send[2] * .7 - d.x - d.w / 2) * FULL, VH / 2 + (d.send[1] + d.send[3] * .65 - d.y - d.h / 2) * FULL] }
    if (to[2]) return to
    const v = camera(t); return [(to[0] - v.x) * v.s, (to[1] - v.y - v.scroll) * v.s]
  }
  function pointer(t) {
    const n = F.pointer.findIndex(([at]) => t < at), k = n < 0 ? F.pointer.length - 1 : n, to = F.pointer[k], from = F.pointer[Math.max(0, k - 1)]
    const p = n < 0 || !to[1] ? 1 : ease((t - (to[0] - to[1])) / to[1]), a = place(from[2], from[0]), b = place(to[2], to[0])
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]), bow = Math.sin(p * Math.PI) * Math.min(26, d * .06) // a hand does not move by a ruler
    const last = F.pointer.findLast((x) => x[3] && t >= x[0] - .06), since = last ? t - last[0] : 9
    return { x: mix(a[0], b[0], p), y: mix(a[1], b[1], p) - bow, down: since < .14 ? Math.sin(clamp((since + .06) / .2) * Math.PI) : 0, ring: since >= 0 && since < .45 ? since / .45 : 0 }
  }
  const css = (e, o) => Object.assign(e.style, o)
  function titles(t) {
    const k = F.titles.findLastIndex(([from]) => t >= from), [from, words, blue = ''] = F.titles[k], [, was = '', wasBlue = ''] = F.titles[k - 1] ?? [], p = k ? t - from : 9
    const out = ease(p / .22), into = ease((p - .14) / .34), same = was === words
    const set = (e, text, o, y) => { if (e.textContent !== text) e.textContent = text; css(e, { opacity: o, transform: `translateY(${y}px)` }) }
    set($('#was'), same ? '' : was, 1 - out, -14 * out); set($('#now'), words, same ? 1 : into, same ? 0 : 16 * (1 - into))
    const x = widths.get(words) + 24, x0 = widths.get(was) + 24
    set($('#was-blue'), wasBlue, 1 - out, -14 * out); set($('#now-blue'), blue, into, 16 * (1 - into)); css($('#was-blue'), { left: x0 + 'px' }); css($('#now-blue'), { left: x + 'px' })
  }
  const widths = new Map([['', 0]])
  /** A visit of the agent's tab: it stands beside the review, then goes behind it. */
  function visit(A, t) {
    const e = $(A.el), into = part(t, A.in), out = part(t, A.out), done = A.done ? part(t, [A.done, .25]) : 0
    css(e, { transform: `translateX(${mix(mix(730, 0, into), 730, out)}px)`, visibility: into > 0 && out < 1 ? 'visible' : 'hidden' })
    // The waiting line stands below the last one that has come, and glides down as the next one comes.
    const lines = document.querySelectorAll(A.el + ' p'), wait = lines[lines.length - 1], tops = [...lines].map((x) => x.offsetTop); let y = tops[1]
    lines.forEach((x, i) => css(x, { opacity: ease((t - (A.lines[i] ?? 0)) / .3), visibility: t >= (A.lines[i] ?? 0) ? 'visible' : 'hidden' }))
    A.lines.forEach((at, i) => { if (i) y = mix(y, tops[i + 1], part(t, [at - .1, .3])) })
    css(wait, { opacity: 1 - done, visibility: 'visible', transform: `translateY(${y - tops.at(-1)}px)` }); wait.textContent = A.wait + '.'.repeat(1 + Math.floor(t * 2) % 3)
    css($(A.el + ' .working'), { opacity: 1 - done }); css($(A.el + ' .done'), { opacity: done })
  }
  /** What goes on and off again: [on, off, on…], each .4 s. */
  const toggled = (t, at) => at.reduce((x, from, i) => x + (i % 2 ? -1 : 1) * part(t, [from, .4]), 0)
  function agent(t) {
    F.agent.visits.forEach((A) => visit(A, t))
    const tab = toggled(t, F.agent.tab), done = toggled(t, F.agent.done)
    css($('#behind'), { opacity: tab, transform: `translateX(${26 * (1 - tab)}px)` })
    css($('#behind .working'), { opacity: 1 - done }); css($('#behind .done'), { opacity: done })
  }
  function draw(t) {
    t = Math.max(0, Math.min(F.length, t)); const v = camera(t); code(t, v)
    const away = ease((t - F.sent) / .3), bar = part(t, F.bar) * (1 - away), dialog = part(t, F.dialog)
    if (bar) { const h = Math.round(M.bar.h * FULL); c.drawImage(img.get(M.bar), 0, Math.round(VH - h * bar)) }
    if (dialog) { const k = dialog * (1 - away), i = img.get(M.dialog); c.globalAlpha = .62 * k; c.fillStyle = '#000'; c.fillRect(0, 0, VW, VH); c.globalAlpha = k; const w = i.width, h = i.height; c.drawImage(i, Math.round(VW / 2 - w / 2), Math.round(VH / 2 - h / 2 + 18 * (1 - dialog))); c.globalAlpha = 1 }
    titles(t); agent(t)
    const p = pointer(t), end = part(t, F.end), size = 1 - .1 * p.down
    css($('#ptr'), { transform: `translate(${p.x - 6}px, ${p.y - 6}px) scale(${size})` })
    css($('#ring'), { opacity: p.ring ? .65 * (1 - p.ring) : 0, transform: `translate(${p.x}px, ${p.y}px) scale(${.45 + .75 * p.ring})` })
    css($('#later'), { opacity: toggled(t, F.later) })
    css($('#stage'), { opacity: 1 - end, transform: `translateY(${70 * end}px)` }); css($('#title'), { opacity: 1 - clamp(end * 1.6) }); css($('#brand'), { opacity: 1 - clamp(end * 1.6) })
    const show = ease((t - F.end[0] - .5) / .55); css($('#end'), { opacity: show, transform: `translateY(${30 * (1 - show)}px)`, visibility: show ? 'visible' : 'hidden' })
  }
  let ok = false, last = 0
  const ready = (async () => {
    await Promise.all(['600 92px "Verdict Sans"', '500 42px "Verdict Sans"', '500 31px "Verdict Mono"'].map((f) => document.fonts.load(f))); await Promise.all(all.map(load))
    const probe = $('#now'); for (const [, w] of F.titles) { probe.textContent = w; widths.set(w, probe.getBoundingClientRect().width / ($('#root').getBoundingClientRect().width / 1920)) }
    for (const [, w, b] of F.titles) { probe.textContent = w; const n = $('#now-blue'); n.textContent = b ?? ''; const k = $('#root').getBoundingClientRect().width / 1920; if (72 + widths.get(w) + (b ? 24 + n.getBoundingClientRect().width / k : 0) > 1920 - 72 - 230) throw new Error('words meet the logo: ' + w + b) }
    const px = document.createElement('canvas').getContext('2d'); px.drawImage(img.get(M.t0.pics[0]), 4, 260, 1, 1, 0, 0, 1, 1); window.GROUND = `rgb(${px.getImageData(0, 0, 1, 1).data.slice(0, 3).join(',')})`; css($('#panel'), { background: window.GROUND })
    ok = true; draw(last)
  })()
  ;((window.__hf ??= {}).buildReady ??= {}).film = ready
  window.addEventListener('hf-seek', (e) => { last = e.detail.time; if (ok) draw(last); else e.detail.waitUntil?.(ready.then(() => draw(e.detail.time))) })
  window.__film = { ready, draw }
})()
