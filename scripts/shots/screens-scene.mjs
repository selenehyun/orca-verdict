// Before and after pictures under a file's header, on the real screen: invented pictures, drawn here, answered in place of the worker.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inOpenList } from './closed-list-scene.mjs'

const BASE = 'b'.repeat(40)
/** Runs in the page before anything else: answers file.picture. `__asked`: what was read; `__held`: a promise the answers wait for; `__broken`: the paths that fail, or one side of one. */
export function pictures(BASE) {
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
    // One changed amount column regardless of the system font's glyph spacing.
    if (rows.some(([label]) => label === 'VIP discount')) {
      g.fillStyle = '#c9eed3'
      g.fillRect(412, 128, 70, 92)
    }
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
      if (path.endsWith('/default-chromium-linux.png')) await window.__heldAdded
      if (path.includes('/badge-') && ref.endsWith('c'.repeat(40))) await window.__heldBadge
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
    console.log('comparison timeout', await ev(`(() => { const e = document.querySelector('${box}'); return [e?.ariaLabel, e?.querySelectorAll('img').length, e?.querySelector('[role="alert"]')?.textContent] })()`))
    await shot('timeout')
    throw new Error(`Timed out: ${expr}\n${logs.slice(-5).join('\n')}`)
  }
  const shot = async (stage) => writeFileSync(join(OUT, `screens-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const file = (path) => `.file[aria-label="${path}"]`
  const ui = file('src/ui/OrderSummary.tsx')
  const button = `${ui} [data-anchor^="screens:"]`
  const box = `${ui} .screens`
  const narrow = Number(process.env.W ?? 1400) < 718
  const comparisonHeight = (path) => ev(`document.querySelector('${file(path)} .screens-compare').getBoundingClientRect().height`)
  const press = async (selector) => {
    const at = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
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
    const [x, y, width, height, scale] = await ev(`(() => { const r = ${frame}.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, devicePixelRatio] })()`)
    // A CDP clip temporarily changes the viewport and can make the next range focus scroll.
    const left = Math.floor(x * scale), top = Math.floor(y * scale)
    const right = Math.ceil((x + width) * scale), bottom = Math.ceil((y + height) * scale)
    const crop = [left, top, right - left, bottom - top]
    const picture = async () => `data:image/png;base64,${(await cdp('Page.captureScreenshot')).data}`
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
      await mouse('mousePressed', from)
      for (let i = 1; i <= 5; i++) await mouse('mouseMoved', from + ((percent - from) * i) / 5)
      await mouse('mouseReleased', percent)
      await sleep(100)
      from = percent
      await ev(`${frame}.classList.add('pixel-check'); true`)
      const found = await ev(`(async () => {
        const pictures = await Promise.all(${JSON.stringify([await picture(), ...alone])}.map(async (src) => {
          const x = new Image(); x.src = src; await x.decode()
          if (${left} < 0 || ${top} < 0 || ${right} > x.naturalWidth || ${bottom} > x.naturalHeight) {
            return 'Swipe crop [${crop.join(', ')}] lies outside PNG [0, 0, ' + x.naturalWidth + ', ' + x.naturalHeight + '] (x, y, width, height)'
          }
          const g = Object.assign(document.createElement('canvas'), { width: x.width, height: x.height }).getContext('2d')
          g.drawImage(x, 0, 0)
          return g.getImageData(${crop.join(', ')})
        }))
        const outside = pictures.find((picture) => typeof picture === 'string')
        if (outside) return outside
        const [now, old, late] = pictures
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
      assert.ok(typeof found !== 'string', found)
      await ev(`${frame}.classList.remove('pixel-check'); true`)
      if (percent !== 40) await shot(`swipe-${where.startsWith('.wide') ? 'wide-' : ''}${end.split('-')[0]}-${percent}`)
      if (percent === 40) await ev(`${frame}.querySelector('input').style.outline = ''; true`)
      assert.deepEqual([found.left.wrong, found.right.wrong], [0, 0], `${where} ${end} at ${percent} %: ${JSON.stringify(found)}`)
      // Only one of the pairs differs over its whole width.
      if (end.startsWith('default')) assert.ok(found.left.differ && found.right.differ, `nothing to tell the sides by at ${percent} %: ${JSON.stringify(found)}`)
    }
  }

  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__swipeGripScene = ${!!process.env.SWIPE_GRIP}; (${pictures})(${JSON.stringify(BASE)})` })
  await cdp('Page.reload')
  await wait(`!!document.querySelector('${button}') && !!document.querySelector('${ui} .view-line')`)
  await sleep(500)
  await ev(`document.head.append(Object.assign(document.createElement('style'), { textContent: '.pixel-check :is(.swipe-grip, .swipe-label) { visibility: hidden !important }' })); true`)
  if (process.env.SCREENS_HEADER) {
    const open = async () => {
      if (await ev(`document.querySelector('${button}').ariaExpanded === 'false'`)) await press(button)
    }
    const header = (where) => ev(`(() => {
      const h = document.querySelector('${where} .screens-compare')
      return { height: h.offsetHeight, title: h.querySelector('b').offsetWidth, ways: [...h.querySelectorAll('.seg')].map(b => [b.innerText, b.scrollWidth, b.clientWidth, b.scrollHeight, b.clientHeight]) }
    })()`)
    await open()
    await wait(`document.querySelectorAll('${box} img').length === 2 && !!document.querySelector('${box} .screens-switch')`)
    const reference = Number(process.env.W) >= 370
    if (reference) {
      await ev(`document.querySelector('${box} [data-anchor^="screens.swipe"]').click(); true`)
      await wait(`document.querySelectorAll('${box} .swipe img').length === 2`)
    }
    await ev(`document.querySelector('${ui}').scrollIntoView({block:'start'}); true`)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
    const normal = await header(box)
    if (!reference) for (const [name, width, room] of await ev(`[...document.querySelectorAll('${box} .screens-caption > span:first-child')].map((x) => [x.innerText, x.scrollWidth, x.clientWidth])`)) assert.ok(width <= room, `${name} is whole: ${width} in ${room}`)
    await shot(`header-${process.env.LOC ?? 'ko'}-normal`)
    await ev(`document.querySelector('${box} [data-anchor^="screens.wide"]').click(); true`)
    await wait(reference ? `document.querySelectorAll('.wide .swipe img').length === 2`
      : `document.querySelectorAll('.wide .screens img').length === 2 && !!document.querySelector('.wide .screens-switch')`)
    const wide = await header('.wide .screens')
    await shot(`header-${process.env.LOC ?? 'ko'}-wide`)
    if (process.env.SCREENS_HEADER === 'shots') return
    const title = '.wide .screens-name > b'
    const full = await ev(`document.querySelector('${title}').textContent`)
    const tip = `[...document.querySelectorAll('[role="tooltip"]')].some(n => n.textContent === ${JSON.stringify(full)})`
    const keyboardTitle = async () => {
      await ev(`document.querySelector('.wide').focus(); true`)
      await key('Tab', 'Tab')
      assert.equal(await ev(`document.activeElement.matches('${title}')`), true, 'the title is reachable by Tab')
      await wait(tip)
    }
    await keyboardTitle()
    // The review draws the header under the pointer again, also while the pointer stays: the text of the control with the focus stays too.
    await ev(`{
      const cover = window.__cover = Object.assign(document.createElement('i'), { style: 'position: fixed; inset: 0; z-index: 99999' })
      cover.addEventListener('pointerover', () => { window.__covered = true })
      document.body.append(cover)
    }`)
    await wait('window.__covered')
    await sleep(500) // a text that is closed stays for its motion
    assert.equal(await ev(tip), true, 'the title stays readable when something else comes under a pointer that does not move')
    await ev('window.__cover.remove()')
    for (const { ways, title } of [normal, wide]) {
      assert.equal(ways.length, 4)
      for (const [name, width, room, height, tall] of ways) assert.ok(width <= room && height <= tall, `${name}: ${width}×${height} in ${room}×${tall}`)
      assert.ok(title > 0)
    }
    await key('Escape', 'Escape')
    const narrowTitle = `${box} .screens-name > b`
    const clipped = await ev(`(() => { const e = document.querySelector('${narrowTitle}'); return e.scrollWidth > e.clientWidth })()`)
    if (process.env.W === '300' && process.env.LOC === 'es') assert.ok(clipped, 'the Spanish title is truncated for the touch check')
    if (clipped) {
      const point = await ev(`(() => {
        const e = document.querySelector('${narrowTitle}')
        e.scrollIntoView({ block: 'center' })
        const r = e.getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      })()`)
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
      await wait(tip)
      await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
      await wait(`!(${tip})`)
      await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await wait(tip)
    }
    for (const [broken, n] of [['default-1-snap.png head', 1], ['default-1-snap.png', 0]]) {
      await ev(`sessionStorage.setItem('broken', ${JSON.stringify(JSON.stringify([broken]))}); true`)
      await cdp('Page.reload')
      await wait(`!!document.querySelector('${button}')`)
      await open()
      await wait(`!!document.querySelector('${box} [role="alert"]') && document.querySelectorAll('${box} img').length === ${n}`)
      assert.equal((await header(box)).height, normal.height)
      assert.ok((await header(box)).title > 0)
      await ev(`document.querySelector('${box} [data-anchor^="screens.wide"]').click(); true`)
      await wait(`!!document.querySelector('.wide .screens [role="alert"]')`)
      assert.equal((await header('.wide .screens')).height, wide.height)
      assert.ok((await header('.wide .screens')).title > 0)
      await keyboardTitle()
    }
    await key('Escape', 'Escape')
    const added = file('src/ui/Receipt.spec.tsx-snapshots/default-chromium-linux.png') + ' .screens'
    await ev(`document.querySelector('${added}').scrollIntoView(); true`)
    await wait(`document.querySelectorAll('${added} img').length === 1`)
    assert.equal((await header(added)).height, Number(process.env.W) <= 620 ? 73 : normal.height, 'one image has no choice and no arrows, which take a row each in a narrow box')
    await ev(`document.querySelector('${added} [data-anchor^="screens.wide"]').click(); true`)
    await wait(`document.querySelectorAll('.wide .screens img').length === 1`)
    assert.equal((await header('.wide .screens')).height, wide.height)
    return
  }
  if (process.env.SWIPE_GRIP) {
    await press(button)
    await wait(`document.querySelectorAll('${box} img').length === 2`)
    await press(`${box} [data-anchor^="screens.next"]`)
    const inspect = async (where, name) => {
      const found = `document.querySelector(${JSON.stringify(where + ' .swipe')})`
      const result = `document.querySelector(${JSON.stringify(where + ' .screens-name > .gh-hint:last-child')})?.textContent`
      await wait(`!!(${result})?.trim()`)
      await press(`${where} [data-anchor^="screens.swipe"]`)
      await wait(`!!${found}?.querySelector('input')`)
      await ev(`${found}.scrollIntoView({block:'center', behavior:'instant'}); true`)
      await wait(`(() => { const box = ${found}.getBoundingClientRect(); return box.top >= document.querySelector('.diff').getBoundingClientRect().top && box.bottom <= document.querySelector('.bar-wrap').getBoundingClientRect().top })()`)
      const language = process.env.LOC ?? 'ko'
      const named = name === 'vip' && Number(process.env.W ?? 1400) >= 1400
      const values = named && language === 'es' ? [0, 4, 50, 85, 86, 96, 100] : [0, 4, 50, 96, 100]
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
        assert.deepEqual(actual.visible, [named && value >= 50, named && value <= 85])
        const [[beforeLeft, beforeRight], [afterLeft, afterRight]] = actual.bounds
        if (actual.visible[0]) assert.ok(beforeLeft >= 7.95 && beforeRight <= actual.line - 7.95)
        if (actual.visible[1]) assert.ok(afterLeft >= actual.line + 7.95 && afterRight <= width - 7.95)
        assert.deepEqual(actual.words, actual.captions)
        if (language === 'en' || language === 'ko') assert.deepEqual(actual.words, language === 'en' ? ['Original', 'Modified'] : ['원본', '수정본'])
        if (named && language === 'es') assert.deepEqual(actual.words, ['Original', 'Modificado'])
        if (named && value === 50) {
          const chips = [beforeRight - beforeLeft, afterRight - afterLeft]
          assert.ok(Math.max(...chips) + 16 <= 89, JSON.stringify({ language, chips }))
          console.log('Swipe label widths:', language, ...chips)
        }
        // Between two stops of the slider: 88.25 px is under what Modificado needs, so a limit of 88 px fails here.
        if (named && language === 'es' && value === 86) assert.equal(await ev(`(() => {
          const frame = ${found};
          frame.style.setProperty('--split', 1 - 88.25 / frame.getBoundingClientRect().width);
          return getComputedStyle(frame.querySelectorAll('.swipe-label')[1]).opacity;
        })()`), '0', 'no room for the name at 88.25 px')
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
    assert.deepEqual([await inHead(path), await ev(`[...document.querySelectorAll('${file(path)} .screens-size')].filter((x) => x.offsetWidth).map((x) => x.textContent).join()`)], narrow ? ['BIN', size] : [`BIN ${size}`, ''])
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
  await ev(`window.__firstGallery = document.querySelector('${box}')`)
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
  assert.equal(await ev(`document.querySelectorAll('${box}').length === 1 && document.querySelector('${box}') === window.__firstGallery`), true, 'arriving pictures keep the one gallery')
  const headerHeight = await comparisonHeight('src/ui/OrderSummary.tsx')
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
  assert.equal(await text(`${box} .screens-name`), 'OrderSummary / vip 바뀐 곳 2')
  assert.equal(await text(`${box} .screens-position`), '2 / 2')
  await shot('side')
  await ev(`document.querySelector('${button}').focus()`)
  await tab('screens.side')
  await key('ArrowRight', 'ArrowRight')
  await wait(`!!document.querySelector('${box} .swipe')`)
  assert.equal(await focused(), 'screens.swipe:src/ui/OrderSummary.tsx')
  if (!narrow) assert.equal(await top(`${ui} .track`), code, 'another view moves no code') // narrow, both sides stand one over the other
  await tab('screens.split')
  for (let i = 0; i < 10; i++) await key('ArrowLeft', 'ArrowLeft')
  assert.deepEqual(await ev(`[document.querySelector('${box} input').value, document.querySelector('${box} .swipe').style.getPropertyValue('--split')]`), ['40', '0.4'])
  await shot('swipe')
  await swipes(box, 'vip-1-snap.png')
  await press(`${box} [data-anchor^="screens.previous"]`)
  await swipes(box, 'default-1-snap.png') // of two sizes
  await press(`${box} [data-anchor^="screens.next"]`)
  await press(`${box} [data-anchor^="screens.side"]`)
  await wait(`!!document.querySelector('${box} .screens-paint')`)
  await shot('painted')
  if (name === 'dark-1400') {
    const beforeSwitch = `${box} [data-anchor^="screens.highlight.base:"]`
    const place = () => ev(`({
      scroll: document.querySelector('.diff').scrollTop,
      box: document.querySelector('${box}')?.getBoundingClientRect().toJSON()
    })`)
    const before = await place()
    await ev(`document.addEventListener('pointerdown', (event) => {
      window.__beforePress = (event.target.closest('button') ?? event.target).outerHTML;
    }, { capture: true, once: true }); true`)
    try {
      await press(beforeSwitch)
      assert.equal(await ev(`document.querySelector('${beforeSwitch}')?.ariaChecked`), 'false', 'Before toggles its highlight')
      assert.equal((await place()).scroll, before.scroll, 'Before moves no code')
    } catch (error) {
      console.log('Before press', JSON.stringify({ element: await ev('window.__beforePress ?? null'), before, after: await place() }))
      throw error
    }
    await press(beforeSwitch)
  }

  // At full width, and back to the button that opened it.
  await press(`${box} [data-anchor^="screens.wide"]`)
  await wait(`!document.querySelector('.wide').hidden && !!document.querySelector('.wide .screens-paint')`)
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
  await ev(`window.__wideGallery = document.querySelector('.wide .screens')`)
  await key('Escape', 'Escape')
  await wait(`document.querySelector('.wide').hidden && document.activeElement.dataset.anchor === 'screens.wide:src/ui/OrderSummary.tsx'`)
  await press(`${box} [data-anchor^="screens.side"]`)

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
  if (!process.env.TRACE) assert.deepEqual(await ev('[window.__firstGallery, window.__wideGallery].map((el) => [el.isConnected, el.childElementCount])'), [[false, 0], [false, 0]], 'a closed box is let go')
  const place = await ev(`({ scroll: document.querySelector('.diff').scrollTop, code: document.querySelector('${ui} .track').getBoundingClientRect().top, lines: [...document.querySelectorAll('${ui} .view-line')].map((x) => [x.textContent, Math.round(x.getBoundingClientRect().top)]) })`)
  assert.ok(Math.abs(await at(words) - was) <= 1, `closed, the code stays: ${words} ${was} ${await at(words)}, before ${JSON.stringify(before)}, after ${JSON.stringify(place)}`)
  await press(button)
  await sleep(300)
  assert.ok(await ev(`(() => { const r = document.querySelector('${box}').getBoundingClientRect(), d = document.querySelector('.diff').getBoundingClientRect(); return r.top >= d.top && document.querySelector('${box}${narrow ? ' figure' : ''}').getBoundingClientRect().bottom <= d.bottom })()`), 'opened, the box shows, narrow as far as its first image')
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
  await ev('window.__heldAdded = new Promise((go) => { window.__showAdded = go }); true')
  await go(added)
  await wait(`document.querySelector('${file(added)} .screens').innerText.includes('이미지를 읽는 중')`)
  const addedCode = await top(`${file(added)} .track`)
  const addedHeight = await comparisonHeight(added)
  await ev('window.__showAdded(); true')
  await wait(`document.querySelectorAll('${file(added)} img').length === 1`)
  assert.equal(await top(`${file(added)} .track`), addedCode, 'one image arriving moves no code')
  assert.equal(await comparisonHeight(added), addedHeight, 'one image arriving keeps the header height')
  assert.match(await text(`${file(added)} .screens`), /새 이미지라 원본이 없어요/)
  await isSized(added, '+245 KB')
  await shot('added')
  assert.equal(await ev(`document.querySelector('${file(added)} [role="radio"]')`), null)
  await go('assets/old-logo.png')
  assert.match(await text(`${file('assets/old-logo.png')} .screens`), /삭제된 이미지라 수정본이 없어요/)
  await wait(`document.querySelectorAll('${file('assets/old-logo.png')} img').length === 1`)
  await isSized('assets/old-logo.png', '−18.5 KB')
  await shot('deleted')
  await go('assets/poster.png')
  await wait(`document.querySelector('${file('assets/poster.png')} .screens').innerText.includes('여기에 표시할 수 없는 이미지')`)
  // A size that never comes leaves no room: BIN stands right before what follows it, in as many lines as a text file has.
  assert.deepEqual([await inHead('assets/poster.png'), await headTall('assets/poster.png')], ['BIN', unsized])
  const emptyRoom = (path) => ev(`document.querySelector('${file(path)} .counts').getBoundingClientRect().width - document.querySelector('${file(path)} .bin').getBoundingClientRect().width`)
  assert.ok(await emptyRoom('assets/poster.png') < 4, 'no empty room')
  if (Number(process.env.W) === 320) assert.equal(unsized, 80)
  await shot('never')
  // What the comparison left out is said: never "no difference" for one it could not see.
  for (const [path, said] of [['assets/spinner.gif', '첫 장면만 비교했고 같아요'], ['assets/photo.jpg', '바뀐 곳 1']]) {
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
  await ev(`sessionStorage.setItem('broken', '["empty-cart.png head","poster.png head","vip-1-snap.png head"]')`)
  await cdp('Page.reload')
  await wait(`Math.abs((document.querySelector('${file('assets/poster.png')}')?.getBoundingClientRect().top ?? 9999) - ${poster}) <= 1`)
  await sleep(1600) // an opening holds its place for 1.5 s
  // One side can never be shown, the other failed this time: Retry can't bring the size either.
  await wait(`!!document.querySelector('${file('assets/poster.png')} .screens [role="alert"] button')`)
  assert.match(await text(`${file('assets/poster.png')} .screens`), /여기에 표시할 수 없는 이미지/)
  assert.ok(await emptyRoom('assets/poster.png') < 4, 'no empty room beside a side that failed')
  await ev(`document.querySelector('.diff').scrollTop = 0; true`)
  await wait(`!!document.querySelector('${box} [role="alert"] button') && document.querySelectorAll('${box} img').length === 1`)
  const retry = `${box} [role="alert"] button`
  await ev('window.__held = new Promise((go) => { window.__letGo = go }); true')
  await ev(`document.querySelector('${retry}').click(); true`)
  await wait(`document.querySelector('${box}').innerText.includes('이미지를 읽는 중')`)
  const failedCode = await top(`${ui} .track`)
  const loadingHeight = await comparisonHeight('src/ui/OrderSummary.tsx')
  await ev('window.__letGo(); true')
  await wait(`!!document.querySelector('${retry}') && document.querySelectorAll('${box} img').length === 1`)
  assert.deepEqual([await comparisonHeight('src/ui/OrderSummary.tsx'), await top(`${ui} .track`)], [loadingHeight, failedCode], 'a failed read keeps the header height and moves no code')
  assert.equal(headerHeight - addedHeight, narrow ? 64 : 0, 'one image has no choice and no arrows, which take a row each in a narrow box')
  await ev(`window.__broken = ['empty-cart.png head', 'poster.png head']; true`)
  await ev(`document.querySelector('${retry}').click(); true`)
  await wait(`document.querySelectorAll('${box} img').length === 2`)
  assert.equal(await ev(`document.querySelector('${box} .screens-views [aria-checked="true"]').innerText`), '나란히', 'as it was left')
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
  for (const name of ['훑어봐도 되는 것', 'assets/']) await ev(inOpenList(`(() => { const b = [...document.querySelectorAll('.review-order-disclosure')].find((x) => x.textContent.includes(${JSON.stringify(name)})); if (b.ariaExpanded === 'false') b.click() })()`))
  await wait(`!!document.querySelector('[data-anchor="file.assets/old-logo.png"]')`)
  const inList = (path) => ev(inOpenList(`[...document.querySelectorAll('[data-anchor="file.${path}"] :is(.bin, .zero, .plus, .minus)')].map((x) => x.textContent).join(' ')`))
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
  // Hold only the older badge pair. The host can keep reading after the frame has cancelled its requests.
  const heading = `document.querySelector('${file(renamed)} .file-head .name')`
  const push = (sha) => ev(`(() => { window.__heading = ${heading}; const r = JSON.parse(window.__text); r.github.headSha = ${JSON.stringify(sha)}.repeat(40); window.__replace(JSON.stringify(r)) })(); true`)
  /** What GitHub answers for the pushed head is drawn: a new heading, and at 320 px a notice above the files that moves it 30 px down. */
  const answered = () => wait(`${heading} !== window.__heading`)
  /** Presses the heading, which must do it: at 320 px the row reads the same folded and open. */
  const fold = async (open) => {
    // At 320 px reading the list moves the code, and the page holds that place for a while: until the heading stays where a press meets it.
    await wait(`(() => { const e = ${heading}, r = e.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.name') === e || void e.scrollIntoView({ block: 'center' }) })()`)
    await press(`${file(renamed)} .file-head .name`)
    await wait(`${heading}.ariaExpanded === '${open}'`)
  }
  const reads = async () => (await asked()).filter((x) => x.startsWith('badge-')).length
  const had = await reads()
  await ev(`{
    window.__heldBadge = new Promise((go) => { window.__letGo = go })
    window.__badgeAborts = 0
    const { request } = orca.plugin
    orca.plugin.request = (name, input, options) => {
      const pending = request(name, input, options)
      const signal = options?.signal
      if (name !== 'file.picture' || !input.path.includes('/badge-') || !input.ref.endsWith('c'.repeat(40)) || !signal) return pending
      return Promise.race([pending, new Promise((_, reject) => signal.addEventListener('abort', () => {
        window.__badgeAborts++
        reject(signal.reason)
      }, { once: true }))])
    }
    true
  }`)
  await push('c')
  await wait(`window.__asked.filter((x) => x.startsWith('badge-')).length === ${had + 2}`)
  await push('d')
  await wait(`!!document.querySelector('${file(renamed)} .file-head .bin')`)
  assert.equal(await ev('window.__badgeAborts'), 2)
  await answered()
  await fold(false)
  const newer = [await inHead(renamed), await inList(renamed)]
  assert.deepEqual(newer, [narrow ? 'BIN' : 'BIN +0바이트 (100%)', 'BIN'])
  await ev('window.__letGo(); true')
  await sleep(400)
  assert.deepEqual([await inHead(renamed), await inList(renamed)], newer, 'the read of an older head changes nothing')
  // Back to the head before, whose pictures are kept: the row is right from its first frame, folded and open, and nothing is read again.
  const all = await reads()
  const back = async (sha, row) => {
    await ev(`window.__blanks = 0; (function look() { if (!document.querySelector('${file(renamed)} .file-head .bin')) window.__blanks++; window.__look = requestAnimationFrame(look) })(); true`)
    await push(sha)
    await answered()
    await sleep(400)
    assert.deepEqual([await ev('cancelAnimationFrame(window.__look), window.__blanks'), await inHead(renamed), await inList(renamed), await reads()], [0, ...newer, all], `${row}, back to a head already read`)
  }
  await back('a', 'folded')
  await fold(true)
  await wait(`document.querySelectorAll('${file(renamed)} img').length === 2`)
  await back('d', 'open')
  assert.deepEqual(await ev(`[...document.querySelectorAll('.screens')].filter((x) => x.scrollWidth > x.clientWidth).length`), 0, 'nothing runs out sideways')
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC') || l.includes('not compared')), [])
  if (!process.env.TRACE) {
    await wait(`document.querySelector('${box}')?.firstChild`)
    // Folding empties the slot. A failed removal must leave the rest of the review mounted.
    await ev(`{
      const replace = Element.prototype.replaceWith
      window.__restoreScreensRemoval = () => { Element.prototype.replaceWith = replace }
      window.__barBeforeFold = document.querySelector('.bar-wrap button')
      window.__screensRemovalThrew = false
      Element.prototype.replaceWith = function (...args) {
        if (this.matches('.screens') && !window.__screensRemovalThrew) {
          window.__screensRemovalThrew = true
          throw new Error('fixture: screens removal failed')
        }
        return replace.apply(this, args)
      }
    }`)
    try {
      await ev(`document.querySelector('${ui} .name').click()`)
      await wait('window.__screensRemovalThrew')
      assert.equal(await ev('window.__barBeforeFold.isConnected'), true, 'a failed removal leaves the review mounted')
    } finally {
      await ev('window.__restoreScreensRemoval()')
    }
  }
}
