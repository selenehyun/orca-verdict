import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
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
  const between = far ? [file('src/catalog.ts', [['ctx', rows(process.env.TRAVEL_PERF ? 4999 : 8999, 'product')], ['add', ['export const catalog = readCatalog()']]]),
    ...(kind === 'many' ? Array.from({ length: 97 }, (_, i) => `warehouse${i}`) : ['inventory', 'orders', 'receipts']).map(name => file(`src/${name}.ts`, [['ctx', rows(kind === 'many' ? 3 : 66, name)], ['add', [`export const ${name} = refresh()`]]]))] : []
  return same ? [from] : [from, ...between, file(target, [['ctx', rows(12, 'zone')], ['add', arrived], ['ctx', rows(kind === 'bottom' ? 1 : 75, 'rate')]])]
}

export async function scene({ ev, cdp, click, key, sleep, OUT, listen, mode, logs }) {
  const width = Number(process.env.W ?? 1400)
  const kind = process.env.KIND ?? 'far'
  const perf = !!process.env.TRAVEL_PERF
  const proof = kind === 'far' && process.env.TRAVEL_JPEG !== '1' && !perf
  const dest = join(OUT, ['travel', process.env.THEME, mode, kind, process.env.WRAP, process.env.TRAVEL_JPEG === '1' && 'film'].filter(Boolean).join('-'))
  mkdirSync(dest, { recursive: true })
  const wait = async (expr) => {
    for (let i = 0; i < 150; i++) {
      const value = await ev(expr)
      if (value) return value
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const shot = async (name) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(dest, name + '.png'), Buffer.from(data, 'base64'))
    return data
  }
  let handover
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (perf) await cdp('Emulation.setCPUThrottlingRate', { rate: Number(process.env.TRAVEL_CPU ?? 1) })
  if (kind === 'reduced') await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await wait('window.__text && document.querySelector("main.diff")')
  const existing = JSON.parse(await ev('window.__text'))
  await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...existing, findings: [], files: fixture(kind) }))})`)
  const pane = 'document.querySelector("main.diff")'
  const old = `document.querySelector('[data-anchor="moved.old.src/checkout.ts:15"]')`
  const next = `document.querySelector('[data-anchor="moved.new.${kind === 'same' ? source + ':33' : target + ':13'}"]')`
  const [from, to] = kind === 'up' ? [next, old] : [old, next]
  if (kind === 'up') {
    await wait(`${pane}.scrollHeight > 1000`)
    await ev(`${pane}.scrollTop = ${pane}.scrollHeight - 1000`)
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
  const targetFile = `document.querySelector('.file[aria-label="src/shipping.ts"]')`
  const cold = kind === 'same' ? false : await ev(`!${targetFile}?.querySelector('.monaco-diff-editor') || !!${targetFile}?.querySelector('.host')?.hidden`)
  const start = await ev(`(() => {
    const b = ${from}, line = b.closest('.moved-title'), d = ${pane}
    d.scrollTop += line.getBoundingClientRect().top - d.getBoundingClientRect().top - ${kind === 'top' ? 68 : 250}
    return d.scrollTop
  })()`)
  await sleep(300)
  const press = async (where) => {
    const point = await wait(`(() => {
      const b = ${where}
      if (!b) return
      const go = b.matches('.moved-place') ? b.closest('.moved-title')?.querySelector('.moved-go') : undefined
      const r = (go?.checkVisibility() ? go : b).getBoundingClientRect()
      const x = r.left + r.width / 2, y = r.top + r.height / 2
      if ((go?.checkVisibility() ? go : b).contains(document.elementFromPoint(x, y))) return { x, y }
    })()`)
    await click(point.x, point.y)
  }
  const crop = await ev(`(() => { const r = ${pane}.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) })()`)
  const blockRect = (anchor) => ev(`(() => {
    const el = ${anchor}.closest('.moved-title')
    const r = el.getBoundingClientRect(), view = ${pane}.getBoundingClientRect(), host = el.closest('.host').getBoundingClientRect()
    return [r.left, r.top, r.width, Math.min(parseFloat(el.style.getPropertyValue('--block')), view.bottom-r.top, host.bottom-r.top)].map(Math.round)
  })()`)
  const sourceRect = await blockRect(from)
  await shot('start')
  const frames = []
  const unlisten = listen(({ data, metadata, sessionId }) => {
    void cdp('Page.screencastFrameAck', { sessionId })
    frames.push({ data, time: metadata.timestamp })
  })
  const record = !process.env.STILL_ONLY && !perf && !proof
  const jpeg = process.env.TRAVEL_JPEG === '1'
  if (record) await cdp('Page.startScreencast', { format: jpeg ? 'jpeg' : 'png', ...(jpeg ? { quality: 90 } : {}), everyNthFrame: 1 })
  await ev(`(() => {
    const pane = ${pane}
    window.__travelFrames = []
    addEventListener('click', () => {
      const start = performance.now()
      window.__travelPress = performance.timeOrigin + start
      const step = () => {
        const time = performance.now() - start
        window.__travelFrames.push([time, pane.scrollTop, document.activeElement?.dataset.anchor ?? '', !!document.querySelector('.moved-flight'), !!document.querySelector('.moved-peek'), document.querySelector('.moved-flight')?.style.opacity ?? null, document.querySelector('.moved-flight')?.style.translate ?? null, document.querySelectorAll('.moved-morph .moved-strip').length,
          (${proof} ? [...document.querySelectorAll('.moved-morph .moved-strip')] : []).filter(x => x.style.opacity !== '0').map(x => { const r = (window.__travelRect ?? Element.prototype.getBoundingClientRect).call(x); return [r.top, r.bottom] })])
        if (time < 1600) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    }, { capture: true, once: true })
  })()`)
  if (proof) await ev(`(() => {
    const schedule = requestAnimationFrame
    const held = []
    window.requestAnimationFrame = (callback) => {
      if (!document.querySelector('.moved-settled[style*="opacity: 1"]')) return schedule(time => {
        window.__auditMove = callback.name === 'step' && document.querySelector('.moved-settled')?.style.opacity === '0'
        try { callback(time) } finally { window.__auditMove = false }
      })
      return held.push(callback)
    }
    window.__releaseMoved = () => {
      window.requestAnimationFrame = schedule
      held.forEach(callback => schedule(callback))
    }
  })()`)
  const rendering = []
  let traceDone
  const stopTrace = perf && listen(({ value }) => {
    for (const { name, ts, args } of value) if (['Layout', 'UpdateLayoutTree', 'moved copy started', 'moved copy ended', 'moved press', 'moved settled'].includes(name)) rendering.push({ name, ts, forced: name === 'Layout' && !!args?.beginData?.stackTrace?.length })
  }, 'Tracing.dataCollected')
  const stopComplete = perf && listen(() => traceDone?.(), 'Tracing.tracingComplete')
  if (perf) await cdp('Tracing.start', { categories: 'devtools.timeline,blink.user_timing', transferMode: 'ReportEvents' })
  if (perf || proof) await ev(`(() => {
    window.__profile = { shifts: [], tasks: [], frames: [], reads: 0 }
    const info = window.__profile
    for (const [type, key] of [['layout-shift','shifts'], ['longtask','tasks']]) new PerformanceObserver(list => {
      for (const e of list.getEntries()) info[key].push([e.startTime, e.duration, e.value ?? null, e.hadRecentInput ?? null, e.sources?.map(s => [s.node?.className, s.previousRect.toJSON(), s.currentRect.toJSON()])])
    }).observe({ type })
    const rect = window.__travelRect = Element.prototype.getBoundingClientRect
    Element.prototype.getBoundingClientRect = function () {
      if (window.__auditMove) info.reads++
      return rect.call(this)
    }
    addEventListener('click', () => {
      info.press = performance.now()
      performance.mark('moved press')
      const rim = [document.querySelector('header'), document.querySelector('main.diff'), document.querySelector('body')].filter(Boolean)
      let copied = false, ended = false
      const profile = (time) => {
        const flight = document.querySelector('.moved-settled')
        const moving = flight && Number(document.querySelector('.moved-context')?.style.opacity) < 1
        if (!copied && moving) { copied = true; performance.mark('moved copy started') }
        if (copied && !ended && (!flight || flight.style.opacity === '1')) { ended = true; performance.mark('moved copy ended') }
        const points = rim.map(node => { const r = rect.call(node); return [r.x, r.y, r.width, r.height] })
        info.frames.push([time, document.querySelector('main.diff').scrollTop, flight?.style.opacity ?? null, points])
        if (time < info.press + 1050) requestAnimationFrame(profile)
      }
      requestAnimationFrame(profile)
    }, { capture:true, once:true })
  })()`)
  const sourceY = await ev(`${from}.closest('.moved-title').getBoundingClientRect().top`)
  await press(from)
  if (['escape', 'wheel', 'key', 'click', 'resize', 'hidden', 'again', 'revision'].includes(kind)) {
    await wait(`${pane}.scrollTop > ${start} + 100`)
    if (kind === 'wheel') await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: crop[0] + 20, y: crop[1] + 200, deltaX: 0, deltaY: -100 })
    else if (kind === 'resize') await cdp('Emulation.setDeviceMetricsOverride', { width: width - 30, height: 900, deviceScaleFactor: 1, mobile: false })
    else if (kind === 'hidden') await ev("Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
    else if (kind === 'revision') {
      const updated = { ...existing, findings: [], files: fixture(kind), repo: { ...existing.repo, head: 'b'.repeat(40), headSha: 'b'.repeat(40) } }
      await ev(`window.__replace(${JSON.stringify(JSON.stringify(updated))})`)
    } else if (kind === 'click' || kind === 'again') await ev(`(${kind === 'again' ? from : pane}).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`)
    else await key(kind === 'escape' ? 'Escape' : 'q', kind === 'escape' ? 'Escape' : 'KeyQ')
    await wait(`${pane}.style.overflowAnchor === '' && !document.querySelector('.moved-flight')`)
    if (record) await cdp('Page.stopScreencast')
    unlisten()
    await sleep(500)
    if (kind !== 'revision') await wait(`${to} === document.activeElement`)
    assert.equal(await ev(`${pane}.style.overflowAnchor`), '')
    console.log(`${kind}: animation ended at the real destination`)
    return
  }
  if (proof) {
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 10 })
    await wait(`document.querySelector('.moved-settled')?.style.opacity === '1'`)
    handover = await shot('handover-before')
    await ev('window.__releaseMoved()')
  }
  await wait(`${to} === document.activeElement`)
  if (perf) await ev("performance.mark('moved settled')")
  await sleep(250)
  const landedImage = await shot('end')
  if (record) await cdp('Page.stopScreencast')
  unlisten()
  await sleep(850)
  if (stopTrace && stopComplete) {
    const complete = new Promise(resolve => { traceDone = resolve })
    await cdp('Tracing.end')
    await complete
    stopTrace()
    stopComplete()
  }
  const profile = (perf || proof) && await ev('window.__profile')
  if (perf) writeFileSync(join(dest, 'profile.json'), JSON.stringify({ ...profile, rendering }))
  const page = await ev('({ press: window.__travelPress, frames: window.__travelFrames })')
  writeFileSync(join(dest, 'timing.json'), JSON.stringify(page))
  assert.ok(page.frames.length > 10)
  const end = await ev(`${pane}.scrollTop`)
  const targetY = await ev(`${to}.closest('.moved-title').getBoundingClientRect().top`)
  assert.ok(targetY > crop[1] && targetY < crop[1] + crop[3], `target is visible at ${targetY}`)
  if (!perf && !['reduced', 'bottom', 'up'].includes(kind)) assert.ok(Math.abs(targetY - sourceY) <= 2, `handoff: ${sourceY} to ${targetY}`)
  if (kind === 'reduced') {
    assert.ok(!page.frames.some((f) => f[3]), 'no travelling copy')
    assert.ok(page.frames.every((f) => f[1] === start || f[1] === end), 'no intermediate scroll')
  }
  const targetRect = await blockRect(to)
  if (proof) {
    assert.equal(profile.reads, 0, 'no layout read while the copy animates')
    assert.deepEqual(profile.shifts.filter(x => x[0] >= profile.press), [], 'no layout shift including recent input')
    assert.ok(profile.frames.every(f => JSON.stringify(f[3]) === JSON.stringify(profile.frames[0][3])), 'the viewport and surrounding controls stay fixed')
    assert.ok(page.frames.some(f => f[7] > 2), 'native row bands travel')
    assert.equal(await ev('document.querySelectorAll(".symbols-said[role=status]").length'), 1, 'one live announcement')
    assert.match(await ev('document.querySelector(".symbols-said").textContent'), /shipping\.ts:13/, 'the status names the real arrival')
    const bands = page.frames.filter(f => f[7] > 2).map(f => f[8].sort((a,b) => a[0] - b[0]))
    assert.ok(bands.every(rows => rows.slice(1).every((r,i) => Math.abs(r[0] - rows[i][1]) < 1)), 'travelling bands remain contiguous and never overlap')
    assert.equal(await ev(`(async () => {
      const [left, top, width, height] = ${JSON.stringify(targetRect)}
      async function pixels(encoded) {
        const image = new Image()
        image.src = 'data:image/png;base64,' + encoded
        await image.decode()
        const canvas = Object.assign(document.createElement('canvas'), { width, height })
        const ctx = canvas.getContext('2d')
        ctx.drawImage(image, left, top, width, height, 0, 0, width, height)
        return ctx.getImageData(0, 0, width, height).data
      }
      const a = await pixels(${JSON.stringify(handover)}), b = await pixels(${JSON.stringify(landedImage)})
      return a.reduce((n, x, i) => n + (x !== b[i]), 0)
    })()`), 0, 'the real block and last travelling frame match')
  }
  const trace = { start, end, sourceRect, targetRect, sourceY, targetY, cold, crop, ...page, samples: frames.map((f) => f.time) }
  writeFileSync(join(dest, 'trace.json'), JSON.stringify(trace))
  for (const [i, frame] of frames.entries()) writeFileSync(join(dest, `frame-${i.toString().padStart(3, '0')}.${jpeg ? 'jpg' : 'png'}`), Buffer.from(frame.data, 'base64'))
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC')), [])
  console.log(dest)
}
