import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const file = (path, parts) => {
  let old = 1, now = 1
  const lines = parts.flatMap(([type, texts]) => texts.map((text) => ({
    type, ...(type === 'add' ? {} : { oldNo: old++ }), ...(type === 'del' ? {} : { newNo: now++ }), text
  })))
  return { path, status: 'modified', hunks: [{ header: `@@ -1,${old - 1} +1,${now - 1} @@`, lines }] }
}
const rows = (n, name) => Array.from({ length: n }, (_, i) => `const ${name}${i + 1} = readEntry(${i + 1})`)
const block = [
  'export function shippingQuote(order, region) {',
  '  const subtotal = itemTotal(order.items)',
  '  const weight = parcelWeight(order.items)',
  '  const rate = rateFor(region, weight)',
  '  const discount = subtotal >= 80 ? rate : 0',
  '  return { subtotal, shipping: rate - discount }',
  '}'
]
const edited = block.map((line) => line.replace('>= 80', '>= 95'))
const source = 'src/checkout.ts', target = 'src/shipping.ts'
const fixture = (kind) => {
  const same = kind === 'same', far = !same && kind !== 'near'
  const moved = kind === 'largest' ? [block[0], ...rows(11, 'part').map(row => '  ' + row), ...block.slice(1)] : kind === 'long' ? [block[0], ...rows(60, 'part').map(row => '  ' + row), ...block.slice(1)] : [...block]
  if (process.env.WRAP === 'on') moved[2] = '\tconst weight = parcelWeight(order.items, region.defaultContainer, order.packaging, order.extraPadding)'
  const arrived = moved.map(line => line.replace('>= 80', '>= 95'))
  const from = file(source, [['ctx', rows(14, 'cart')], ['del', moved], ['ctx', rows(same ? 18 : 6, 'total')],
    ...(same ? [['add', edited], ['ctx', rows(70, 'coupon')]] : [])])
  const between = far ? [file('src/catalog.ts', [['ctx', rows(4999, 'product')], ['add', ['export const catalog = readCatalog()']]]),
    ...(kind === 'many' ? Array.from({ length: 97 }, (_, i) => `warehouse${i}`) : ['inventory', 'orders', 'receipts']).map(name => file(`src/${name}.ts`, [['ctx', rows(kind === 'many' ? 3 : 66, name)], ['add', [`export const ${name} = refresh()`]]]))] : []
  return same ? [from] : [from, ...between, file(target, [['ctx', rows(12, 'zone')], ['add', arrived], ['ctx', kind === 'tail' ? rows(2500, 'rate').map(row => row + ' + readEntry(7)'.repeat(90)) : rows(kind === 'bottom' ? 1 : 75, 'rate')]])]
}

export async function scene({ ev, cdp, click, key, sleep, mode, OUT, logs }) {
  const width = Number(process.env.W ?? 1400)
  const kind = process.env.KIND ?? 'far'
  const wait = async (expr) => {
    for (let i = 0; i < 150; i++) {
      const value = await ev(expr)
      if (value) return value
      await sleep(30)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (kind === 'reduced') await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await wait('window.__text && document.querySelector("main.diff")')
  const existing = JSON.parse(await ev('window.__text'))
  // A busy page: Monaco colours in idle time the lines that were not on screen yet. Until `exact` lets it, the code to go to has no colours.
  if (['far', 'up', 'tail'].includes(kind)) await ev(`(() => {
    const native = requestIdleCallback, held = []
    window.requestIdleCallback = callback => held.push(callback)
    window.__idle = () => { window.requestIdleCallback = native; held.splice(0).forEach(callback => native(callback)) }
  })()`)
  await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...existing, findings: [], files: fixture(kind) }))})`)
  const pane = 'document.querySelector("main.diff")'
  const old = `document.querySelector('[data-anchor="moved.old.src/checkout.ts:15"]')`
  const next = `document.querySelector('[data-anchor="moved.new.${kind === 'same' ? source + ':33' : target + ':13'}"]')`
  const [from, to] = kind === 'up' ? [next, old] : [old, next]
  if (kind === 'up') {
    // Again until it stays: the opening keeps its own place until it has settled.
    await wait(`(document.querySelector('.file[aria-label="${target}"]')?.scrollIntoView(), ${from}?.checkVisibility({ visibilityProperty: true }))`)
  }
  if (kind === 'many') {
    await wait(`document.querySelector('.file[aria-label="src/checkout.ts"] button[aria-expanded]')`)
    await ev(`document.querySelector('.file[aria-label="src/checkout.ts"] button[aria-expanded="false"]')?.click()`)
  }
  await wait(`${from}?.checkVisibility({ visibilityProperty: true })`)
  if (width < 600) await ev('document.querySelector(\'header .icon-btn[aria-expanded="true"]\')?.click()')
  if (kind === 'folded') {
    await wait('document.querySelector(\'.file[aria-label="src/shipping.ts"] button[aria-expanded="true"]\')')
    await ev('document.querySelector(\'.file[aria-label="src/shipping.ts"] button[aria-expanded="true"]\').click()')
  }
  await sleep(500)
  if (kind === 'sideways') {
    const r = await ev(`${pane}.getBoundingClientRect().toJSON()`)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: r.left + 170, y: r.top + 320, deltaX: 85, deltaY: 0 })
  }
  const place = (where) => ev(`(() => {
    const line = ${where}.closest('.moved-title'), d = ${pane}
    d.scrollTop += line.getBoundingClientRect().top - d.getBoundingClientRect().top - ${kind === 'top' ? 68 : 250}
  })()`)
  await place(from)
  await sleep(300)
  await ev(`(() => {
    const native = requestAnimationFrame
    const now = window.__now = performance.now.bind(performance)
    let move
    // Only the prepared picture uses a scene-driven clock. Input deadlines in the fallback use real time.
    // With a long tail the colouring is what may use up the time to start: until the code moves, the clock counts that alone, so a slow computer changes nothing.
    performance.now = () => move && !move.slow && !move.animating && (${kind === 'tail'} || document.querySelector('.moved-settled')) ? (move.clock ??= now()) : now()
    addEventListener('click', event => {
      if (!event.target.closest('.moved-title')) return
      move = window.__nextMove
      if (move.slow) {
        native(() => {
          const until = now() + 125
          while (now() < until) {}
        })
      } else if (${kind === 'tail'}) {
        move.clock = event.timeStamp
        move.calls = []
      } else {
        // Exercise the prepared picture independently of the host's preparation speed.
        Object.defineProperty(event, 'timeStamp', { value: now() + 1000 })
      }
    }, { capture: true })
    new MutationObserver(records => {
      if (!move) return
      move.connected ||= records.some(r => [...r.addedNodes].some(node => node.querySelector?.('.moved-flight')))
      if (!move.hold || move.started) return
      const context = document.querySelector('.moved-context')
      if (document.querySelector('.moved-flight')?.inert && Number(context.style.opacity) < 1
        && Number(document.querySelector('.moved-context-wash').style.opacity) > 0) move.started = true
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] })
    // Keep the first moving frame until the test can deliver its interruption.
    window.requestAnimationFrame = callback => native(time => {
      if (callback.name === 'move') {
        if (move.hold && move.started) return
        move.animating = true
        move.clock += 42
        callback(move.clock)
      } else callback(time)
    })
  })()`)
  const press = async (where, hold = false, slow = false) => {
    const point = await wait(`(() => {
      const b = ${where}
      if (!b) return
      const go = b.matches('.moved-place') ? b.closest('.moved-title')?.querySelector('.moved-go') : undefined
      const r = (go?.checkVisibility() ? go : b).getBoundingClientRect()
      const x = r.left + r.width / 2, y = r.top + r.height / 2
      if ((go?.checkVisibility() ? go : b).contains(document.elementFromPoint(x, y))) return { x, y }
    })()`)
    await ev(`window.__nextMove = { hold: ${hold}, slow: ${slow} }`)
    await click(point.x, point.y)
  }
  const moving = 'document.querySelector(".moved-flight")'

  const clean = async (focus) => {
    await wait(`!${moving} && !document.querySelector('.moved-context, .moved-context-wash, .moved-travel-ground')
      && !${pane}.style.overflowAnchor && !${pane}.style.opacity ${focus ? `&& ${focus} === document.activeElement` : ''}`)
  }
  const back = () => process.platform === 'darwin' ? key('-', 'Minus', 2) : key('ArrowLeft', 'ArrowLeft', 1)
  const shot = async () => (await cdp('Page.captureScreenshot', { format: 'png' })).data
  const pixelDifference = (before, after, bounds) => ev(`(async () => {
    const [x, y, width, height] = ${JSON.stringify(bounds)}
    const pixels = async encoded => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + encoded
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width, height })
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, x, y, width, height, 0, 0, width, height)
      return ctx.getImageData(0, 0, width, height).data
    }
    const a = await pixels(${JSON.stringify(before)}), b = await pixels(${JSON.stringify(after)})
    return a.reduce((n, x, i) => n + (x !== b[i]), 0)
  })()`)
  /** Holds the last frame of the moving code, and compares it with the real code once that has all its colours. */
  const exact = async (from, to) => {
    await ev(`(() => {
      const next = requestAnimationFrame, held = []
      window.requestAnimationFrame = callback => document.querySelector('.moved-settled[style*="opacity: 1"]')
        ? (window.__landing = held.push(callback)) : next(callback)
      window.__land = () => {
        window.requestAnimationFrame = next
        window.__landing = 0
        held.forEach(callback => next(callback))
      }
    })()`)
    await press(from)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 10 })
    await wait('window.__landing')
    const bounds = await ev(`(() => {
      const title = ${to}.closest('.moved-title'), r = title.getBoundingClientRect()
      return [r.left, r.top, r.width, parseFloat(title.style.getPropertyValue('--block'))].map(Math.round)
    })()`)
    const moving = await shot()
    await ev('window.__land(); window.__idle()')
    await clean(to)
    await wait(`import('/vendor/monaco/monaco.js').then(({ editor }) => editor.getModels()
      .filter(m => ['${source}', '${target}'].some(path => m.uri.path === '/' + path))
      .every(m => m.tokenization.hasAccurateTokensForLine(${kind === 'tail' ? 'Math.min(40, m.getLineCount())' : 'm.getLineCount()'})))`)
    await ev('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    const landed = await shot()
    const different = await pixelDifference(moving, landed, bounds)
    if (different) for (const [name, data] of Object.entries({ moving, landed })) writeFileSync(join(OUT, `moved-travel-${name}.png`), Buffer.from(data, 'base64'))
    assert.equal(different, 0, 'exact hand-over to the real block')
  }
  if (kind === 'plain') {
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 10 })
    const departed = await ev(`${pane}.scrollTop`)
    const bounds = await ev(`(() => {
      const r = ${pane}.getBoundingClientRect()
      return [r.left + 24, r.top + 44, r.width - 48, r.height - 48].map(Math.round)
    })()`)
    const before = await shot()
    await ev(`(() => {
      const values = []
      const observer = new PerformanceObserver(list => values.push(...list.getEntries()))
      const onFocus = event => {
        if (event.target !== ${to}) return
        removeEventListener('focusin', onFocus)
        requestAnimationFrame(() => { window.__afterArrival = performance.now() })
      }
      addEventListener('focusin', onFocus)
      observer.observe({ type: 'layout-shift' })
      window.__plainShifts = () => {
        values.push(...observer.takeRecords())
        observer.disconnect()
        return values.map(entry => ({ time: entry.startTime, value: entry.value }))
      }
    })()`)
    await press(from, false, true)
    await clean(to)
    await wait(`window.__afterArrival && ${to}.checkVisibility({ visibilityProperty: true })`)
    assert.equal(await ev('!!window.__nextMove.connected'), false, 'an expired press arrives without attaching a picture')
    assert.equal(await ev(`${to}.closest('.moved-title').classList.contains('shown-line')`), true, 'plain arrival marks the real destination')
    const arrived = await shot()
    assert.ok(await pixelDifference(before, arrived, bounds) > 0, 'plain arrival changes the code area')
    for (let i = 0; i < 3; i++) {
      await ev('new Promise(resolve => requestAnimationFrame(resolve))')
      assert.equal(await pixelDifference(arrived, await shot(), bounds), 0, 'the code area stays identical after plain arrival')
    }
    const afterArrival = await ev('window.__afterArrival')
    const shifts = await ev('window.__plainShifts()')
    // The arrival jump itself is reported; only shifts after its frame fail.
    console.log('Plain arrival shifts:', shifts.filter(entry => entry.time < afterArrival))
    assert.deepEqual(shifts.filter(entry => entry.time >= afterArrival), [], 'no layout shifts after the arrival frame')
    await back()
    await clean(from)
    assert.equal(await ev(`${pane}.scrollTop`), departed, 'Back restores the plain departure scroll')
    return
  }
  if (kind === 'wheel') {
    // Reuse the reverse journey between interruptions so each uses a real button.
    for (const action of ['error', 'wheel', 'again', 'key', 'click', 'resize', 'hidden', 'hidden-wait', 'hidden-focus', 'revision']) {
      if (action === 'error') await ev(`(() => {
        const replace = Element.prototype.replaceChildren
        Element.prototype.replaceChildren = function (...nodes) {
          if (this.matches('.moved-flight')) {
            Element.prototype.replaceChildren = replace
            window.__travelError = this.isConnected && ${pane}.style.opacity === '0'
            throw Error('Interrupted while preparing the connected copy')
          }
          return replace.apply(this, nodes)
        }
      })()`)
      const { left, top } = await ev(`${pane}.getBoundingClientRect().toJSON()`)
      if (action === 'hidden-wait') await ev(`${from}.focus({ preventScroll: true })`)
      const departed = action === 'hidden-wait' ? await ev(`${pane}.scrollTop`) : undefined
      await press(from, action !== 'error')
      if (action !== 'error') await wait('window.__nextMove.started')
      if (action === 'wheel') await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: left + 20, y: top + 200, deltaX: 0, deltaY: -100 })
      if (action === 'key') await key('Escape', 'Escape')
      if (action === 'click') await click(left + 20, top + 200)
      if (action === 'again') await press(to)
      if (action === 'resize') await cdp('Emulation.setDeviceMetricsOverride', { width: width - 30, height: 900, deviceScaleFactor: 1, mobile: false })
      if (action === 'hidden-wait' || action === 'hidden-focus') {
        await ev(`(() => {
          ${pane}.style.display = 'none'
          Object.defineProperty(document, 'hidden', { value: true, configurable: true })
          ${pane}.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
          document.dispatchEvent(new Event('visibilitychange'))
        })()`)
        await clean()
        assert.deepEqual(await ev(`[${pane}.clientWidth, ${pane}.clientHeight, ${to} === document.activeElement]`), [0, 0, false])
        if (action === 'hidden-focus') await ev(`(() => {
          const elsewhere = document.createElement('button')
          elsewhere.id = 'other-focus'
          elsewhere.style.position = 'fixed'
          document.body.append(elsewhere)
          elsewhere.focus()
        })()`)
        if (action === 'hidden-focus') assert.equal(await ev('document.activeElement.id'), 'other-focus')
        await ev(`${pane}.style.display = ''; delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))`)
        if (action === 'hidden-focus') {
          await wait(`${pane}.clientHeight && ${to}?.getBoundingClientRect().height`)
          await ev('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
          assert.equal(await ev('document.activeElement.id'), 'other-focus', 'a parked move leaves newer focus alone')
          await ev('document.querySelector("#other-focus").remove()')
          await place(from)
          await sleep(120)
          continue
        }
      }
      if (action === 'hidden') await ev("Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
      if (action === 'revision') await ev(`window.__replace(${JSON.stringify(JSON.stringify({
        ...existing, findings: [], files: fixture(kind), repo: { ...existing.repo, head: 'b'.repeat(40), headSha: 'b'.repeat(40) }
      }))})`)
      if (action === 'revision') {
        await clean()
        assert.notEqual(await ev('document.activeElement?.dataset.anchor'), 'moved.new.src/shipping.ts:13')
        break
      }
      try { await clean(action === 'again' ? from : to) } catch (error) {
        throw new Error(`Interrupted move did not land after ${action}`, { cause: error })
      }
      if (action === 'error') assert.equal(await ev('window.__travelError'), true)
      if (action === 'hidden') await ev("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
      if (action === 'hidden-wait') {
        await back()
        await clean(from)
        assert.equal(await ev(`${pane}.scrollTop`), departed, 'Back restores the scroll before the interrupted move')
      } else if (action !== 'again') {
        await press(to)
        await clean(from)
      }
      await place(from)
      await sleep(120)
    }
    return
  }
  if (kind === 'tail') await ev(`import('/vendor/monaco/monaco.js').then(({ editor }) => {
    const proto = Object.getPrototypeOf(editor.getModels()[0].tokenization), force = proto.forceTokenization, now = window.__now
    proto.forceTokenization = function (line) {
      const move = window.__nextMove, start = now()
      force.call(this, line)
      if (!move?.calls || move.animating) return
      move.clock += now() - start
      move.calls.push([line, now() - start])
    }
  })`)
  if (['up', 'tail'].includes(kind)) {
    await exact(from, to)
    if (kind === 'tail') console.log('Colouring calls, last line and ms:', JSON.stringify(await ev('window.__nextMove.calls')))
    return
  }
  if (kind !== 'far') {
    await press(from)
    await clean(to)
    return
  }
  await ev(`(() => {
    const rect = Element.prototype.getBoundingClientRect
    const points = [document.querySelector('header'), ${pane}, document.body].filter(Boolean)
    const box = node => { const r = rect.call(node); return [r.x, r.y, r.width, r.height] }
    const result = window.__movedCheck = { frames: [], counts: [], shifts: [], reads: 0, writes: [] }
    const shift = new PerformanceObserver(list => result.shifts.push(...list.getEntries().map(e => e.value)))
    const writes = new MutationObserver(records => result.writes.push(...records.filter(r => ${pane}.contains(r.target)).map(r => r.attributeName ?? r.type)))
    const schedule = requestAnimationFrame
    let audit = false
    Element.prototype.getBoundingClientRect = function () {
      if (audit) result.reads++
      return rect.call(this)
    }
    for (const property of ['offsetHeight', 'offsetWidth', 'offsetTop', 'offsetLeft']) {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, property)
      Object.defineProperty(HTMLElement.prototype, property, { ...descriptor, get() {
        if (audit) result.reads++
        return descriptor.get.call(this)
      } })
    }
    window.requestAnimationFrame = callback => {
      const trace = time => {
        audit = callback.name === 'move'
        if (audit) writes.observe(${pane}, { subtree: true, attributes: true, childList: true, characterData: true })
        try { callback(time) } finally {
          if (audit) {
            result.writes.push(...writes.takeRecords().filter(r => ${pane}.contains(r.target)).map(r => r.attributeName ?? r.type))
            writes.disconnect()
            const flight = ${moving}
            if (flight && !flight.querySelector('.moved-settled[style*="opacity: 1"]')) {
              const strips = [...flight.querySelectorAll('.moved-strip:not(.moved-settled)')].filter(x => x.style.opacity === '1')
              const bands = strips.map(strip => ({ strip, box: rect.call(strip) }))
              const matched = bands.flatMap(({ strip, box: piece }) => [...strip.querySelectorAll('.view-line')].filter(row => {
                if (row.textContent.trim().replace(/\\s+/g, ' ') !== 'return { subtotal, shipping: rate - discount }'
                  || (!${mode === 'split'} && row.closest('.editor.original')) || !row.checkVisibility({ visibilityProperty: true })) return false
                const r = rect.call(row)
                return r.top < piece.bottom - 0.5 && r.bottom > piece.top + 0.5 && r.left < piece.right && r.right > piece.left
              }))
              result.counts.push(matched.length)
              result.frames.push({ row: matched.length === 1 ? box(matched[0]).slice(0, 2) : null, points: points.map(box),
                bands: bands.map(({ box }) => [box.top, box.bottom]).sort((a,b) => a[0] - b[0]) })
            }
          }
          audit = false
        }
      }
      return schedule(Object.defineProperty(trace, 'name', { value: callback.name }))
    }
    addEventListener('click', () => shift.observe({ type: 'layout-shift' }), { capture: true, once: true })
  })()`)
  await exact(from, to)
  const result = await ev('window.__movedCheck')
  assert.deepEqual(result.shifts, [], 'no layout shift even after recent input')
  assert.deepEqual(result.writes, [], 'no mutation of the real diff inside a movement frame')
  assert.equal(result.reads, 0, 'no layout read inside a movement frame')
  assert.ok(result.frames.length >= 3, 'the code moved through intermediate pictures')
  assert.ok(result.counts.every(n => n === 1), `matched return row visible exactly once in each frame: ${result.counts}`)
  const first = result.frames[0], last = result.frames.at(-1)
  assert.ok(result.frames.every(f => JSON.stringify(f.points) === JSON.stringify(first.points)), 'controls and pane stay fixed')
  if (mode === 'unified') assert.ok(last.row[1] > first.row[1], 'the return row makes space for the edited line')
  if (mode === 'split') assert.ok(last.row[0] > first.row[0], 'the return row crosses to the new column')
  assert.ok(result.frames.slice(1).every((f, i) => f.row.every((axis, j) => axis >= result.frames[i].row[j] - 1)), 'the same return row never reverses')
  assert.ok(result.frames.every(f => f.bands.length > 2 && f.bands.slice(1).every((r, i) => Math.abs(r[0] - f.bands[i][1]) < 1)), 'visible bands have no gaps or overlaps')
  assert.equal(await ev('document.querySelectorAll(".symbols-said[role=status]").length'), 1, 'one live announcement')
  assert.match(await ev('document.querySelector(".symbols-said").textContent'), /shipping\.ts:13/)
  if (mode === 'split') {
    await press(to, true)
    await wait('window.__nextMove.started')
    await cdp('Emulation.setDeviceMetricsOverride', { width: 680, height: 900, deviceScaleFactor: 1, mobile: false })
    await clean(from)
    assert.equal(await ev(`${from}.closest('.moved-layer').classList.contains('split')`), false)
    assert.ok(await ev(`(() => {
      const b = ${from}.getBoundingClientRect(), view = ${pane}.getBoundingClientRect()
      return b.top >= view.top && b.bottom <= view.bottom
    })()`), 'the real heading has focus in Unified after crossing the split threshold')
  }
  assert.deepEqual(logs.filter(line => line.startsWith('EXC')), [])
}
