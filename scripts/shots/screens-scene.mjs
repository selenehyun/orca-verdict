// Before and after pictures under a file's header, on the real screen: invented pictures, drawn here, answered in place of the worker.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const BASE = 'b'.repeat(40)

// Installed only over the suspect pair change. Native focus and scroll anchoring can move a scroller without calling its JS setters.
function traceJump(ui, box, editor) {
  const diff = document.querySelector('.diff')
  const rows = [], undo = [], listening = new AbortController()
  const describe = el => el instanceof Element ? {
    tag: el.tagName, id: el.id, class: el.getAttribute('class'), anchor: el.closest('[data-anchor]')?.getAttribute('data-anchor')
  } : el?.nodeName
  const rect = selector => document.querySelector(selector)?.getBoundingClientRect().toJSON() ?? null
  let stopped = false
  const record = (event, detail = {}) => { if (!stopped) rows.push({ t: performance.now(), event, ...detail }) }
  const frame = () => record('frame', {
    scrollTop: diff.scrollTop, scrollHeight: diff.scrollHeight, clientHeight: diff.clientHeight,
    documentScroll: document.scrollingElement?.scrollTop, active: describe(document.activeElement),
    picture: rect(box), slider: rect(box + ' .swipe'), track: rect(ui + ' .track'), header: rect(ui + ' .file-head'),
    diff: rect('.diff'), pair: document.querySelector(box + ' .screens-name')?.textContent
  })
  const own = (object, name) => {
    while (object && !Object.hasOwn(object, name)) object = Object.getPrototypeOf(object)
    return object
  }
  const replace = (object, name, wrap) => {
    object = own(object, name)
    if (!object) return
    const descriptor = Object.getOwnPropertyDescriptor(object, name)
    Object.defineProperty(object, name, { ...descriptor, ...wrap(descriptor) })
    undo.push(() => Object.defineProperty(object, name, descriptor))
  }
  const write = (api, target, args, apply) => {
    record('write', { api, target: describe(target), args, scrollTop: diff.scrollTop, stack: new Error().stack })
    return apply()
  }
  replace(Element.prototype, 'scrollTop', ({ set }) => ({ set(value) {
    if (this !== diff && !diff.contains(this)) return set.call(this, value)
    return write('scrollTop=', this, [value], () => set.call(this, value))
  } }))
  const wrap = (object, api, targetOf) => replace(object, api, ({ value }) => ({ value(...args) {
    const target = targetOf(this)
    const call = () => value.apply(this, args)
    if (!target || (target !== diff && !diff.contains(target) && api !== 'focus' && api !== 'scrollIntoView' && api !== 'scrollIntoViewIfNeeded')) return call()
    return write(api, target, args, call)
  } }))
  for (const api of ['scroll', 'scrollTo', 'scrollBy', 'scrollIntoView', 'scrollIntoViewIfNeeded']) wrap(Element.prototype, api, el => el)
  wrap(HTMLElement.prototype, 'focus', el => el)
  const prototypes = new Set(editor.getEditors().map(ed => own(ed, 'setScrollTop')).filter(Boolean))
  for (const prototype of prototypes) wrap(prototype, 'setScrollTop', ed => ed.getDomNode())
  for (const type of ['pointerdown', 'pointerup', 'click', 'wheel', 'focusin', 'focusout', 'scroll']) {
    addEventListener(type, event => {
      const { clientX: x, clientY: y, button, buttons, deltaX, deltaY, deltaMode } = event
      record(type, { target: describe(event.target), hit: x === undefined ? undefined : describe(document.elementFromPoint(x, y)),
        x, y, button, buttons, deltaX, deltaY, deltaMode, scrollTop: diff.scrollTop, trusted: event.isTrusted })
    }, { capture: true, passive: true, signal: listening.signal })
  }
  let raf
  const tick = () => { frame(); raf = requestAnimationFrame(tick) }
  tick()
  window.__screensJump = {
    record,
    finish() {
      if (!stopped) {
        cancelAnimationFrame(raf)
        listening.abort()
        undo.reverse().forEach(restore => restore())
        frame()
        stopped = true
      }
      return rows
    }
  }
}

/** Runs in the page before anything else: answers file.picture. `__asked`: what was read; `__held`: a promise the answers wait for; `__broken`: the paths that fail, or one side of one. */
function pictures(BASE) {
  const draw = (w, h, paint, ground = '#f6f6f7') => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d')
    g.fillStyle = ground
    g.fillRect(0, 0, w, h)
    paint(g)
    return { data: c.toDataURL('image/png') }
  }
  const order = (rows, h, ground) => draw(640, h, (g) => {
    g.fillStyle = '#fff'
    g.fillRect(120, 30, 400, h - 60)
    g.font = '600 20px sans-serif'
    g.fillStyle = '#1c1c1f'
    g.fillText('Order summary', 144, 70)
    rows.forEach(([label, value, color], i) => {
      g.font = `${label === 'Total' ? 600 : 400} 18px sans-serif`
      g.fillStyle = color ?? '#1c1c1f'
      g.fillText(label, 144, 110 + i * 34)
      g.fillText(value, 420, 110 + i * 34)
    })
    g.fillStyle = '#1f6feb'
    g.fillRect(144, h - 84, 352, 36)
    g.fillStyle = '#fff'
    g.fillText('Pay now', 286, h - 60)
  }, ground)
  const icon = (color) => draw(96, 96, (g) => { g.fillStyle = color; g.fillRect(24, 24, 48, 48) })
  const rows = (vip) => [['2 items', '$48.00'], ...(vip ? [['VIP discount', '-$4.80', '#1a7f37']] : []), ['Shipping', '$4.00'], ['Total', vip ? '$47.20' : '$52.00']]
  const of = {
    'vip-1-snap.png': (old) => order(rows(!old), 320), 'default-1-snap.png': (old) => old ? order(rows(false), 320) : order(rows(false), 352, '#dbe7ff'), 'default-chromium-linux.png': () => order(rows(false), 320),
    'grip-icon.png': (old) => draw(16, 16, () => {}, old ? '#8250df' : '#1a7f37'),
    'grip-banner.png': (old) => draw(1600, 64, () => {}, old ? '#8250df' : '#1a7f37'),
    'empty-cart.png': () => icon('#8250df'), 'old-logo.png': () => icon('#bf3989'), 'poster.png': () => ({ never: true }),
    'badge-old.png': () => icon('#8250df'), 'badge-new.png': () => icon('#1a7f37'), 'seal-old.png': () => icon('#1a7f37'), 'seal-new.png': () => icon('#1a7f37'),
    // Two frames, only the second differs; and a grey anyone can see, within what a JPEG may differ.
    'spinner.gif': (old) => ({ data: `data:image/gif;base64,R0lGODlhKAAoAPAAAP///wAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQAMgAAACwAAAAAKAAoAAACJ4SPqcvtD6OctNqLs968+w+G4kiW5omm6sq27gvH8kzX9o3n+s4jBQAh+QQAMgAAACwAAAAAKAAoA${old ? 'AACJ4SPqcvtD6OctNqLs968+w+G4kiW5omm6sq27gvH8kzX9o3n+s4jBQA7' : 'ID/AAAAAAACJ4SPqcvtD6OctNqLs968+w+G4kiW5omm6sq27gvH8kzX9o3n+s4jBQA7'}`, moves: true }),
    'photo.jpg': (old) => { const c = Object.assign(document.createElement('canvas'), { width: 96, height: 96 }), g = c.getContext('2d'); g.fillStyle = old ? '#f6f6f7' : '#e4e4e7'; g.fillRect(0, 0, 96, 96); return { data: c.toDataURL('image/jpeg', 1) } }
  }
  window.__picture = (end, old) => of[end](old).data
  window.__asked = []
  window.__sizes = { 'default-chromium-linux.png head': 250880, 'old-logo.png base': 18944, 'empty-cart.png base': 4096, 'empty-cart.png head': 7956, 'badge-old.png base': 3000, 'badge-new.png head': 3000 }
  window.__broken = JSON.parse(sessionStorage.getItem('broken') ?? '[]')
  let handlers
  Object.defineProperty(window, '__handlers', { get: () => handlers, set: (v) => {
    handlers = Object.assign(v, { 'file.picture': async ({ path, ref }) => {
      window.__asked.push([path.split('/').at(-1), ref.startsWith(BASE) ? 'base' : 'head'].join(' '))
      await window.__held
      if (window.__broken.some((x) => `${path} ${ref.startsWith(BASE) ? 'base' : 'head'}`.includes(x))) return {}
      const answer = Object.entries(of).find(([end]) => path.endsWith(end))[1](ref.startsWith(BASE))
      // Bytes after a picture's end, which are not drawn, give it a known size.
      const size = window.__sizes[`${path.split('/').at(-1)} ${ref.startsWith(BASE) ? 'base' : 'head'}`]
      return size ? { data: `data:image/png;base64,${btoa(atob(answer.data.split(',')[1]).padEnd(size, '\0'))}` } : answer
    } })
  } })
}

export async function scene({ ev, cdp, click, key, sleep, OUT, logs, name }) {
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    await shot('timeout')
    throw new Error(`Timed out: ${expr}\n${logs.slice(-5).join('\n')}`)
  }
  const shot = async (stage) => writeFileSync(join(OUT, `screens-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const file = (path) => `.file[aria-label="${path}"]`
  const ui = file('src/ui/OrderSummary.tsx')
  const button = `${ui} [data-anchor^="screens:"]`
  const box = `${ui} .screens`
  const tracing = name === 'dark-1400' && process.argv[4] === 'unified'
  const press = async (selector) => {
    const at = await ev(`(() => { const selector = ${JSON.stringify(selector)}, r = document.querySelector(selector).getBoundingClientRect()
      const at = [r.x + r.width / 2, r.y + r.height / 2]
      window.__screensJump?.record('press', { selector, at })
      return at
    })()`)
    await click(...at)
    await sleep(200)
  }
  const text = (selector) => ev(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, ' ').trim()`)
  const top = (selector) => ev(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().top`)
  const focused = () => ev('document.activeElement.dataset.anchor')
  const asked = () => ev('window.__asked')
  const tab = async (name) => {
    for (let i = 0; i < 20; i++) {
      await key('Tab', 'Tab')
      if ((await focused())?.startsWith(name)) return
    }
    throw new Error(`Tab does not reach ${name}: ${await focused()}`)
  }

  /** Drags the line of Swipe by hand: left of it are the pixels of the old picture, right of it those of the new one. Leaves it at 40 %. */
  const swipes = async (where, end) => {
    const frame = `document.querySelector('${where} .swipe')`
    const [x, y, width, height] = await ev(`(() => { const r = ${frame}.getBoundingClientRect(), clip = [r.x, r.y, r.width, r.height]
      window.__screensJump?.record('clip', { pair: ${JSON.stringify(end)}, clip })
      return clip
    })()`)
    const picture = async () => `data:image/png;base64,${(await cdp('Page.captureScreenshot', { clip: { x, y, width, height, scale: 1 } })).data}`
    const mouse = (type, percent) => cdp('Input.dispatchMouseEvent', { type, x: x + (width * percent) / 100, y: y + height / 2, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
    // What to expect: each picture alone, from its source and not from the product's sides.
    const alone = []
    for (const old of [true, false]) {
      await ev(`(async () => {
        const [all, one] = await Promise.all([[true, false], [${old}]].map((sides) => Promise.all(sides.map(async (old) => { const x = new Image(); x.src = window.__picture('${end}', old); await x.decode(); return x }))))
        const cover = Object.assign(document.createElement('div'), { className: 'screens-frame', id: 'alone' })
        cover.style.cssText = 'position: absolute; inset: 0; z-index: 2; width: auto; aspect-ratio: auto; clip-path: none'
        one[0].style.cssText = 'width: 100%; height: ' + one[0].naturalHeight / Math.max(...all.map((x) => x.naturalHeight)) * 100 + '%'
        cover.append(one[0])
        ${frame}.append(cover)
      })()`)
      await sleep(100)
      alone.push(await picture())
      await ev(`document.getElementById('alone').remove()`)
    }
    // The ring of the focus lies over both pictures.
    let from = await ev(`(() => { const line = ${frame}.querySelector('input'); line.style.outline = 'none'; return line.valueAsNumber })()`)
    for (const percent of [10, 50, 95, 40]) {
      if (tracing && where === box && end === 'vip-1-snap.png' && percent === 40) {
        await ev(`import('/vendor/monaco/monaco.js').then(({ editor }) => (${traceJump.toString()})(${JSON.stringify(ui)}, ${JSON.stringify(box)}, editor))`)
      }
      await mouse('mousePressed', from)
      for (let i = 1; i <= 5; i++) await mouse('mouseMoved', from + ((percent - from) * i) / 5)
      await mouse('mouseReleased', percent)
      await sleep(100)
      from = percent
      await ev(`${frame}.classList.add('pixel-check'); window.__screensJump?.record('pixel-check', { pair: ${JSON.stringify(end)}, percent: ${percent} }); true`)
      const found = await ev(`(async () => {
        const [now, old, late] = await Promise.all(${JSON.stringify([await picture(), ...alone])}.map(async (src) => {
          const x = new Image(); x.src = src; await x.decode()
          const g = Object.assign(document.createElement('canvas'), { width: x.width, height: x.height }).getContext('2d')
          g.drawImage(x, 0, 0)
          return g.getImageData(0, 0, x.width, x.height)
        }))
        // Without a GPU, Chrome weighs the pixels of a scaled picture in 16 steps, and a cut can move an edge by one: up to 16 of 255. The grounds of the default pair differ by 27 in red.
        const near = (a, b, i) => [0, 1, 2].every((c) => Math.abs(a.data[i + c] - b.data[i + c]) <= 16)
        const line = now.width * ${percent / 100}, beside = 3 * now.width / ${width}
        const sides = { left: { wrong: 0, differ: 0 }, right: { wrong: 0, differ: 0 } }
        for (let i = 0; i < now.data.length; i += 4) {
          const x = i / 4 % now.width, y = Math.floor(i / 4 / now.width)
          // Not the line, nor the outermost pixels: the frame starts between two of them.
          if (Math.abs(x - line) <= beside || !x || !y || x === now.width - 1 || y === now.height - 1) continue
          const side = x < line ? sides.left : sides.right
          if (!near(now, x < line ? old : late, i)) side.wrong++, side.at ??= [x, y, ...[now, old, late].map((picture) => picture.data.slice(i, i + 3).join())]
          side.differ += !near(old, late, i)
        }
        return sides
      })()`)
      await ev(`${frame}.classList.remove('pixel-check'); true`)
      if (percent !== 40) await shot(`swipe-${where.startsWith('.wide') ? 'wide-' : ''}${end.split('-')[0]}-${percent}`)
      if (percent === 40) await ev(`${frame}.querySelector('input').style.outline = ''; true`)
      assert.deepEqual([found.left.wrong, found.right.wrong], [0, 0], `${where} ${end} at ${percent} %: ${JSON.stringify(found)}`)
      // Only one of the pairs differs over its whole width.
      if (end.startsWith('default')) assert.ok(found.left.differ && found.right.differ, `nothing to tell the sides by at ${percent} %: ${JSON.stringify(found)}`)
      if (tracing && where === box && end === 'default-1-snap.png' && percent === 10) await ev('window.__screensJump?.finish(); true')
    }
  }

  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__swipeGripScene = ${!!process.env.SWIPE_GRIP}; (${pictures})(${JSON.stringify(BASE)})` })
  await cdp('Page.reload')
  await wait(`!!document.querySelector('${button}') && !!document.querySelector('${ui} .view-line')`)
  await sleep(500)
  await ev(`document.head.append(Object.assign(document.createElement('style'), { textContent: '.pixel-check :is(.swipe-grip, .swipe-label) { visibility: hidden !important }' })); true`)
  if (process.env.SWIPE_GRIP) {
    await press(button)
    await wait(`document.querySelectorAll('${box} img').length === 2`)
    await press(`${box} [data-anchor^="screens.next"]`)
    const inspect = async (where, name) => {
      const found = `document.querySelector(${JSON.stringify(where + ' .swipe')})`
      const result = `document.querySelector(${JSON.stringify(where + ' .screens-name > .gh-hint:last-child')})?.textContent`
      await wait(`!!(${result})${name === 'vip' ? '?.includes(" · ")' : '?.trim()'}`)
      await press(`${where} [data-anchor^="screens.swipe"]`)
      await wait(`!!${found}?.querySelector('input')`)
      await ev(`${found}.scrollIntoView({block:'center', behavior:'instant'}); true`)
      await wait(`(() => { const box = ${found}.getBoundingClientRect(); return box.top >= document.querySelector('.diff').getBoundingClientRect().top && box.bottom <= document.querySelector('.bar-wrap').getBoundingClientRect().top })()`)
      const language = process.env.LOC ?? 'ko'
      const named = name === 'vip' && Number(process.env.W ?? 1400) >= 1400
      const values = named && language === 'es' ? [0, 4, 50, 87, 88, 96, 100] : [0, 4, 50, 96, 100]
      for (const value of values) {
        const actual = await ev(`(async () => {
          const range = ${found}.querySelector('input');
          range.value = ${value};
          range.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          const frame = ${found};
          const grip = frame.querySelector('.swipe-grip');
          if (!grip) return null;
          const b = frame.getBoundingClientRect(), h = grip.getBoundingClientRect();
          const labels = [...frame.querySelectorAll('.swipe-label')];
          const overlay = frame.querySelector('.swipe-ornament');
          const line = parseFloat(getComputedStyle(overlay, '::before').left) + 1;
          const visible = (el) => { const c = getComputedStyle(el); return c.display !== 'none' && Number(c.opacity) > 0 };
          return {
            line, frame: [b.width, b.height],
            grip: visible(grip) ? { x: h.left - b.left, y: h.top - b.top, w: h.width, h: h.height } : null,
            hidden: overlay.ariaHidden === 'true',
            visible: labels.map(visible),
            bounds: labels.map(e => {
              const { left, right } = e.getBoundingClientRect();
              return [left - b.left, right - b.left];
            }),
            words: labels.map(e => e.textContent),
            captions: [...frame.closest('figure').querySelectorAll('figcaption > span')].map(e => e.firstChild.textContent.trim())
          };
        })()`)
        assert.ok(actual?.hidden, JSON.stringify(actual))
        const [width, height] = actual.frame
        assert.ok(Math.abs(actual.line - width * value / 100) < 1, JSON.stringify(actual))
        assert.equal(!!actual.grip, width >= 36 && height >= 36)
        if (actual.grip) {
          const { x, y, w, h } = actual.grip
          const at = Math.max(w / 2, Math.min(width - w / 2, actual.line))
          assert.ok(Math.abs(x + w / 2 - at) < 1 && Math.abs(y + h / 2 - height / 2) < 1, JSON.stringify(actual))
          assert.ok(x >= -.05 && y >= -.05 && x + w <= width + .05 && y + h <= height + .05, JSON.stringify(actual))
        }
        assert.deepEqual(actual.visible, [named && value >= 50, named && value <= 87])
        const [[beforeLeft, beforeRight], [afterLeft, afterRight]] = actual.bounds
        if (actual.visible[0]) assert.ok(beforeLeft >= 7.95 && beforeRight <= actual.line - 7.95)
        if (actual.visible[1]) assert.ok(afterLeft >= actual.line + 7.95 && afterRight <= width - 7.95)
        assert.deepEqual(actual.words, actual.captions)
        if (language === 'en' || language === 'ko') assert.deepEqual(actual.words, language === 'en' ? ['Before', 'After'] : ['이전', '이후'])
        if (named && language === 'es') assert.deepEqual(actual.words, ['Antes', 'Después'])
        if (named && value === 50) {
          const chips = [beforeRight - beforeLeft, afterRight - afterLeft]
          assert.ok(Math.max(...chips) + 16 <= 76, JSON.stringify({ language, chips }))
          console.log('Swipe label widths:', language, ...chips)
        }
        await shot(`grip-${name}-${process.env.LOC ?? 'ko'}-${value}`)
      }
    }
    await inspect(box, 'vip')
    for (const name of ['icon', 'banner']) {
      const where = file(`assets/grip-${name}.png`)
      await ev(`document.querySelector('${where}').scrollIntoView({block:'start', behavior:'instant'}); true`)
      const body = `${where} .screens`
      await wait(`document.querySelectorAll('${body} img').length === 2`)
      await inspect(body, name)
    }
    return
  }
  await shot('closed')
  // A binary file has GitHub's BIN where a text file has its line counts.
  const inHead = (path) => ev(`[...document.querySelectorAll('${file(path)} .file-head :is(.bin, .zero, .plus, .minus)')].filter((x) => x.offsetWidth).map((x) => x.textContent).join(' ')`)
  /** In a narrow row the size is in the picture's box. */
  const isSized = async (path, size) => {
    assert.deepEqual([await inHead(path), await ev(`[...document.querySelectorAll('${file(path)} .screens-size')].filter((x) => x.offsetWidth).map((x) => x.textContent).join()`)], process.env.W ? ['BIN', size] : [`BIN ${size}`, ''])
    // Exact widths: a part of a pixel too little already cuts the text, and scrollWidth rounds it away.
    assert.equal(await ev(`[...document.querySelectorAll('${file(path)} .screens-size')].some((x) => { const text = document.createRange(); text.selectNodeContents(x); return text.getBoundingClientRect().width > x.getBoundingClientRect().width + .02 })`), false, 'the size is not cut')
  }
  const headTall = (path) => ev(`document.querySelector('${file(path)} .file-head').offsetHeight`)
  assert.equal(await inHead('src/ui/OrderSummary.tsx'), '+61 −0')
  assert.equal(await inHead('assets/poster.png'), 'BIN', 'no size where it is not known')
  assert.equal(await ev(`document.querySelector('${file('assets/poster.png')} .file-head .bin').ariaLabel`), '바이너리 파일')
  // What GitHub's list can't tell says no counts.
  for (const path of ['data/prices.csv', 'assets/badge-new.png', 'assets/seal-new.png']) assert.equal(await inHead(path), '', path)
  const unsized = await headTall('assets/poster.png')
  const unknown = await headTall('assets/badge-new.png')
  assert.equal(await text(button), '이미지 2')
  assert.deepEqual([await ev(`document.querySelectorAll('.screens').length > 0 && !document.querySelector('${box}')`), (await asked()).filter((x) => /snap|chromium/.test(x))], [true, []], 'the pictures of a UI file wait for its button')

  // Its box opens above the code at once, in the room its pictures will take.
  await ev('window.__held = new Promise((go) => { window.__letGo = go }); true')
  await press(button)
  await wait(`document.querySelector('${box}').innerText.includes('이미지를 읽는 중')`)
  // Another redraw does not make the line blink.
  await ev(`window.__blinks = 0; (function look() { if (!document.querySelector('${box}')?.innerText.includes('이미지를 읽는 중')) window.__blinks++; window.__look = requestAnimationFrame(look) })(); true`)
  for (let i = 0; i < 2; i++) await ev(`document.querySelector('${file('src/ui/Receipt.tsx')} [data-anchor^="screens:"]').click(); true`), await sleep(60)
  await sleep(400)
  assert.equal(await ev('cancelAnimationFrame(window.__look), window.__blinks'), 0)
  await ev(`document.querySelector('${button}').focus({ preventScroll: true }); true`)
  const code = await top(`${ui} .track`)
  assert.deepEqual((await asked()).filter((x) => x.includes('snap')).sort(), ['order-summary-test-tsx-default-1-snap.png base', 'order-summary-test-tsx-default-1-snap.png head'], 'only the picture shown is read')
  await ev('window.__letGo(); true')
  await wait(`document.querySelectorAll('${box} img').length === 2 && document.querySelector('${box}').ariaLabel.includes('바뀐 곳')`)
  assert.equal(await top(`${ui} .track`), code, 'what arrives moves no code')
  assert.equal(await ev(`document.querySelector('${button}').ariaExpanded`), 'true')
  // Another size: both at one scale.
  const widths = await ev(`[...document.querySelectorAll('${box} img')].map((x) => Math.round(x.getBoundingClientRect().width))`)
  assert.equal(widths[0], widths[1])

  // By keyboard: the next picture, then the views.
  await tab('screens.next')
  await key('Enter', 'Enter')
  await cdp('Input.dispatchKeyEvent', { type: 'char', text: '\r' })
  await wait(`document.querySelector('${box}').ariaLabel === 'OrderSummary / vip, 바뀐 곳 2'`)
  assert.equal(await focused(), 'screens.next:src/ui/OrderSummary.tsx', 'the focus stays')
  assert.equal(await text(`${box} .screens-name`), 'OrderSummary / vip 2 / 2 · 바뀐 곳 2')
  await shot('side')
  await ev(`document.querySelector('${button}').focus()`)
  await tab('screens.side')
  await key('ArrowRight', 'ArrowRight')
  await wait(`!!document.querySelector('${box} .swipe')`)
  assert.equal(await focused(), 'screens.swipe:src/ui/OrderSummary.tsx')
  if (!process.env.W) assert.equal(await top(`${ui} .track`), code, 'another view moves no code') // narrow, both sides stand one over the other
  await tab('screens.split')
  for (let i = 0; i < 10; i++) await key('ArrowLeft', 'ArrowLeft')
  assert.deepEqual(await ev(`[document.querySelector('${box} input').value, document.querySelector('${box} .swipe').style.getPropertyValue('--split')]`), ['40', '0.4'])
  await shot('swipe')
  try {
    await swipes(box, 'vip-1-snap.png')
    await press(`${box} [data-anchor^="screens.previous"]`)
    await swipes(box, 'default-1-snap.png') // of two sizes
  } finally {
    if (tracing) {
      const rows = await ev('(() => { const rows = window.__screensJump?.finish(); delete window.__screensJump; return rows ?? [] })()')
      for (const row of rows) console.log(JSON.stringify(row))
    }
  }
  await press(`${box} [data-anchor^="screens.next"]`)
  await press(`${box} [data-anchor^="screens.changes"]`)
  await wait(`document.querySelectorAll('${box} .screens-area').length === 2`)
  // The discount row and what moved below it, then the total: inside the card, not all of it.
  assert.ok(await ev(`(() => { const card = document.querySelector('${box} .screens-frame').getBoundingClientRect(); return [...document.querySelectorAll('${box} .screens-area')].every((a) => { const r = a.getBoundingClientRect(); return r.height < card.height * .6 && r.left > card.left && r.right < card.right }) })()`))
  await shot('changes')

  // At full width, and back to the button that opened it.
  await press(`${box} [data-anchor^="screens.wide"]`)
  await wait(`!document.querySelector('.wide').hidden && document.querySelectorAll('.wide .screens-area').length === 2`)
  await shot('wide')
  await press('.wide [data-anchor^="screens.full.swipe"]')
  await swipes('.wide', 'vip-1-snap.png')
  await press('.wide [data-anchor^="screens.full.previous"]')
  await swipes('.wide', 'default-1-snap.png')
  await press('.wide [data-anchor^="screens.full.next"]')
  // The line of Swipe has its arrows; every other key is the review's.
  await ev(`document.querySelector('.wide input[type="range"]').focus(); true`)
  await key('ArrowRight', 'ArrowRight')
  assert.equal(await ev(`document.querySelector('.wide input[type="range"]').value`), '41')
  await key('Escape', 'Escape')
  await wait(`document.querySelector('.wide').hidden && document.activeElement.dataset.anchor === 'screens.wide:src/ui/OrderSummary.tsx'`)
  await press(`${box} [data-anchor^="screens.changes"]`)

  // Read on, then close it from the header that sticks: the code stays. Opened from there, the box is what shows.
  await ev(`document.querySelector('.diff').scrollTop += document.querySelector('${ui} .track').getBoundingClientRect().top + 200`)
  await sleep(300)
  // The first line that shows: under the header that sticks.
  const line = `[...document.querySelectorAll('${ui} .view-line')].map((x) => [x.textContent, Math.round(x.getBoundingClientRect().top)]).find(([, y]) => y > document.querySelector('${button}').closest('header, .file-head').getBoundingClientRect().bottom)`
  const [words] = await ev(line)
  const at = (words) => ev(`Math.round([...document.querySelectorAll('${ui} .view-line')].find((x) => x.textContent === ${JSON.stringify(words)})?.getBoundingClientRect().top)`)
  const was = await at(words)
  const before = await ev(`[document.querySelector('.diff').scrollTop, document.querySelector('${ui} .track').getBoundingClientRect().top]`)
  await press(button)
  await sleep(300)
  assert.equal(await ev(`!!document.querySelector('${box}')`), false)
  const place = await ev(`({ scroll: document.querySelector('.diff').scrollTop, code: document.querySelector('${ui} .track').getBoundingClientRect().top, lines: [...document.querySelectorAll('${ui} .view-line')].map((x) => [x.textContent, Math.round(x.getBoundingClientRect().top)]) })`)
  assert.ok(Math.abs(await at(words) - was) <= 1, `closed, the code stays: ${words} ${was} ${await at(words)}, before ${JSON.stringify(before)}, after ${JSON.stringify(place)}`)
  await press(button)
  await sleep(300)
  assert.ok(await ev(`(() => { const r = document.querySelector('${box}').getBoundingClientRect(), d = document.querySelector('.diff').getBoundingClientRect(); return r.top >= d.top && r.bottom <= d.bottom })()`), 'opened, the box shows')
  // The same from a header that came to the top just now and sticks to nothing yet: it stays, and the box opens under it.
  await press(button)
  await ev(`document.querySelector('.diff').scrollTop += document.querySelector('${ui}').getBoundingClientRect().top - document.querySelector('.diff').getBoundingClientRect().top; true`)
  await sleep(300)
  const header = await top(ui)
  await press(button)
  await sleep(300)
  const [boxTop, headBottom, now] = await ev(`[document.querySelector('${box}').getBoundingClientRect().top, document.querySelector('${button}').closest('header, .file-head').getBoundingClientRect().bottom, document.querySelector('${ui}').getBoundingClientRect().top]`)
  assert.ok(Math.abs(now - header) <= 1 && boxTop >= headBottom - 1, `the header stays and the box shows under it: ${header} ${now}, ${headBottom} ${boxTop}`)

  // Pictures under their own headers: a pair, a new one, a deleted one, one that cannot show, one that could not be read.
  const go = async (path) => { await ev(`document.querySelector('${file(path)}').scrollIntoView({ block: 'center' })`); await sleep(400) }
  const added = 'src/ui/Receipt.spec.tsx-snapshots/default-chromium-linux.png'
  await go(added)
  await wait(`document.querySelectorAll('${file(added)} img').length === 1`)
  assert.match(await text(`${file(added)} .screens`), /새 이미지라 이전 이미지가 없어요/)
  await isSized(added, '+245 KB')
  await shot('added')
  assert.equal(await ev(`document.querySelector('${file(added)} [role="radio"]')`), null)
  await go('assets/old-logo.png')
  assert.match(await text(`${file('assets/old-logo.png')} .screens`), /삭제된 이미지라 이후 이미지가 없어요/)
  await wait(`document.querySelectorAll('${file('assets/old-logo.png')} img').length === 1`)
  await isSized('assets/old-logo.png', '−18.5 KB')
  await shot('deleted')
  await go('assets/poster.png')
  await wait(`document.querySelector('${file('assets/poster.png')} .screens').innerText.includes('여기에 표시할 수 없는 이미지')`)
  // A size that never comes leaves no room: BIN stands right before what follows it, in as many lines as a text file has.
  assert.deepEqual([await inHead('assets/poster.png'), await headTall('assets/poster.png')], ['BIN', unsized])
  const emptyRoom = (path) => ev(`document.querySelector('${file(path)} .counts').getBoundingClientRect().width - document.querySelector('${file(path)} .bin').getBoundingClientRect().width`)
  assert.ok(await emptyRoom('assets/poster.png') < 4, 'no empty room')
  if (process.env.W) assert.equal(unsized, 80)
  await shot('never')
  // What the comparison left out is said: never "no difference" for one it could not see.
  for (const [path, said] of [['assets/spinner.gif', '첫 장면만 비교했고 같아요'], ['assets/photo.jpg', '작은 색 차이를 빼면 같아요']]) {
    await go(path)
    await wait(`document.querySelector('${file(path)} .screens').ariaLabel.endsWith(${JSON.stringify(said)})`)
    assert.ok((await text(`${file(path)} .screens-name`)).endsWith(said))
  }
  // Renamed: its two pictures tell whether it changed too, also at the same length.
  await go('assets/badge-new.png')
  await wait(`document.querySelectorAll('${file('assets/badge-new.png')} img').length === 2 && !!document.querySelector('${file('assets/badge-new.png')} .file-head .bin')`)
  await isSized('assets/badge-new.png', '+0바이트 (100%)')
  assert.equal(await headTall('assets/badge-new.png'), unknown)
  await go('assets/seal-new.png')
  await wait(`!!document.querySelector('${file('assets/seal-new.png')} .file-head .zero')`)
  assert.equal(await inHead('assets/seal-new.png'), '0')
  // A clear part of a picture stands on the same ground in both themes.
  assert.match(await ev(`getComputedStyle(document.querySelector('${file('assets/photo.jpg')} .screens-frame')).backgroundImage`), /conic-gradient/)
  await go('assets/poster.png')
  assert.equal(await ev(`[...document.querySelectorAll('.file .loose')].some((x) => x.innerText.includes('바이너리'))`), false, 'a picture is not only a binary file')
  await shot('own')

  // Back after a reload: the same place, and the box is open as it was left.
  const poster = await top(file('assets/poster.png'))
  await sleep(500) // the place is saved 300 ms after a change
  await ev(`sessionStorage.setItem('broken', '["empty-cart.png","poster.png head"]')`)
  await cdp('Page.reload')
  await wait(`Math.abs((document.querySelector('${file('assets/poster.png')}')?.getBoundingClientRect().top ?? 9999) - ${poster}) <= 1`)
  await sleep(1600) // an opening holds its place for 1.5 s
  // One side can never be shown, the other failed this time: Retry can't bring the size either.
  await wait(`!!document.querySelector('${file('assets/poster.png')} .screens [role="alert"] button')`)
  assert.match(await text(`${file('assets/poster.png')} .screens`), /여기에 표시할 수 없는 이미지/)
  assert.ok(await emptyRoom('assets/poster.png') < 4, 'no empty room beside a side that failed')
  await ev(`document.querySelector('.diff').scrollTop = 0; true`)
  await wait(`document.querySelectorAll('${box} img').length === 1`)
  assert.equal(await ev(`document.querySelector('${box} [aria-checked="true"]').innerText`), '바뀐 곳', 'as it was left')
  await go('assets/empty-cart.png')
  const own = `${file('assets/empty-cart.png')} .screens`
  await wait(`!!document.querySelector('${own} [role="alert"] button')`)
  const tall = await headTall('assets/empty-cart.png')
  await ev('window.__broken = []; true')
  await press(`${own} [role="alert"] button`)
  await wait(`document.querySelectorAll('${own} img').length === 2 && document.querySelector('${own}').ariaLabel.includes('눈에 보이는 차이가 없어요')`)
  await isSized('assets/empty-cart.png', '+3.77 KB (190%)')
  assert.equal(await headTall('assets/empty-cart.png'), tall, 'the size makes the header no taller')
  // In the files list too, in a folded group of a folded step.
  for (const name of ['훑어봐도 되는 것', 'assets/']) await ev(`(() => { const b = [...document.querySelectorAll('.review-order-disclosure')].find((x) => x.textContent.includes(${JSON.stringify(name)})); if (b.ariaExpanded === 'false') b.click() })()`)
  await wait(`!!document.querySelector('[data-anchor="file.assets/old-logo.png"]')`)
  const inList = (path) => ev(`[...document.querySelectorAll('[data-anchor="file.${path}"] :is(.bin, .zero, .plus, .minus)')].map((x) => x.textContent).join(' ')`)
  assert.equal(await inList('assets/old-logo.png'), 'BIN')
  await shot('changed')
  // Gone to from the list, from above and from below: the size shows whole, under a title row of four lines too.
  const renamed = 'assets/badge-new.png'
  for (const from of ['0', '1e6']) {
    await ev(`document.querySelector('.diff').scrollTop = ${from}; true`)
    await sleep(200)
    await ev(`document.querySelector('[data-anchor="file.${renamed}"] .fname').click(); true`)
    await wait(`!!document.querySelector('${file(renamed)} .file-head .bin')`)
    await sleep(1600) // a far jump
    await isSized(renamed, '+0바이트 (100%)')
    const covered = await ev(`(() => { const el = [...document.querySelectorAll('${file(renamed)} :is(.size, .screens-size)')].find((x) => x.offsetWidth), r = el.getBoundingClientRect(); return [[r.left + 1, r.top + 1], [r.right - 1, r.top + 1], [r.left + 1, r.bottom - 1], [r.right - 1, r.bottom - 1]].map((at) => document.elementFromPoint(...at)).filter((x) => x !== el).map((x) => x?.className ?? 'off screen') })()`)
    assert.deepEqual(covered, [], `nothing covers the size, from ${from}`)
  }
  await shot('renamed')
  // A new head comes while the one before is still read, and is read sooner; its row is folded, so nothing reads it again.
  const push = (sha) => ev(`(() => { const r = JSON.parse(window.__text); r.github.headSha = ${JSON.stringify(sha)}.repeat(40); window.__replace(JSON.stringify(r)) })(); true`)
  const reads = async () => (await asked()).filter((x) => x.startsWith('badge-')).length
  const had = await reads()
  await ev('window.__held = new Promise((go) => { window.__letGo = go }); true')
  await push('c')
  await wait(`window.__asked.filter((x) => x.startsWith('badge-')).length === ${had + 2}`)
  await ev('window.__held = undefined; true')
  await push('d')
  await wait(`!!document.querySelector('${file(renamed)} .file-head .bin')`)
  await press(`${file(renamed)} .file-head .name`)
  const newer = [await inHead(renamed), await inList(renamed)]
  assert.deepEqual(newer, [process.env.W ? 'BIN' : 'BIN +0바이트 (100%)', 'BIN'])
  await ev('window.__letGo(); true')
  await sleep(400)
  assert.deepEqual([await inHead(renamed), await inList(renamed)], newer, 'the read of an older head changes nothing')
  // Back to the head before, whose pictures are kept: the row is right from its first frame, folded and open, and nothing is read again.
  const all = await reads()
  const back = async (sha, row) => {
    await ev(`window.__blanks = 0; (function look() { if (!document.querySelector('${file(renamed)} .file-head .bin')) window.__blanks++; window.__look = requestAnimationFrame(look) })(); true`)
    await push(sha)
    await sleep(400)
    assert.deepEqual([await ev('cancelAnimationFrame(window.__look), window.__blanks'), await inHead(renamed), await inList(renamed), await reads()], [0, ...newer, all], `${row}, back to a head already read`)
  }
  await back('c', 'folded')
  await press(`${file(renamed)} .file-head .name`)
  await wait(`document.querySelectorAll('${file(renamed)} img').length === 2`)
  await back('d', 'open')
  assert.deepEqual(await ev(`[...document.querySelectorAll('.screens')].filter((x) => x.scrollWidth > x.clientWidth).length`), 0, 'nothing runs out sideways')
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC') || l.includes('not compared')), [])
}
