import { checkMotion } from './review-motion.mjs'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

function seed() {
  const path = 'src/ui/Workspace.tsx'
  const story = (name, i, group, same) => ({
    path: `src/ui/Workspace.${group}.stories.tsx`, name, base: `${i}.base.png`, head: `${i}.head.png`, ...(same ? { same: true } : {})
  })
  const screens = [
    story('Toolbar', 0, 'board'),
    ...['Wide toolbar', 'Search', 'Filters', 'Empty', 'Read only'].map((name, i) => story(name, i + 3, 'board', i !== 0)),
    story('Dialog', 1, 'views'), story('Task list', 2, 'views'),
    ...['Archived', 'Mine', 'Priority', 'Loading', 'Selected', 'Overview'].map((name, i) => story(name, i + 8, 'views', name !== 'Selected'))
  ]
  if (sessionStorage.getItem('thin-picture')) screens.splice(0, screens.length, ...JSON.parse(sessionStorage.getItem('thin-picture')).map(({ name }, i) => story(name, 20 + i, 'board')))
  if (sessionStorage.getItem('broken-picture')) {
    const { base: _base, ...added } = story('Added', 14, 'board')
    screens.unshift(added)
    window.__pictureGate = new Promise((go) => { window.__releasePicture = go })
    const events = window.__pictureEvents = []
    const pane = () => {
      const box = document.querySelector('.screens[data-owner]')
      return { top: box?.getBoundingClientRect().top, scroll: document.querySelector('.diff')?.scrollTop }
    }
    const NativeObserver = window.IntersectionObserver
    window.IntersectionObserver = class extends NativeObserver {
      constructor(fn, options) {
        super((entries, observer) => {
          for (const entry of entries) if (entry.target.matches('.screens[data-owner]')) {
            events.push({ visibility: entry.isIntersecting, top: entry.boundingClientRect.top, current: entry.target.isConnected, pane: pane() })
          }
          fn(entries, observer)
        }, options)
      }
    }
    let attached
    Object.defineProperty(window, 'orca', { configurable: true, get: () => attached, set: (value) => {
      attached = value
      const request = value.plugin.request
      const signals = new WeakMap()
      const attempts = new Map()
      let sequence = 0
      value.plugin.request = (method, input, options) => {
        if (method !== 'screens.picture') return request(method, input, options)
        const signal = options?.signal
        if (signal && !signals.has(signal)) {
          const id = ++sequence
          signals.set(signal, id)
          signal.addEventListener('abort', () => events.push({ abort: id, ...pane() }), { once: true })
        }
        const [pair, side] = input.name.split('.')
        const attempt = (attempts.get(input.name) ?? 0) + 1
        attempts.set(input.name, attempt)
        events.push({ request: window.__pictureReads.length + 1, pair, side, attempt, signal: signals.get(signal) ?? null, aborted: signal?.aborted, ...pane() })
        return request(method, input, options)
      }
    } })
  }
  const make = (id, head) => {
    if (id >= 20) {
      const { size: [width, height], line } = JSON.parse(sessionStorage.getItem('thin-picture'))[id - 20]
      const canvas = Object.assign(document.createElement('canvas'), { width, height })
      const g = canvas.getContext('2d')
      g.fillStyle = '#f4f4f4'
      g.fillRect(0, 0, width, height)
      g.fillStyle = '#fff'
      for (let y = 40; y + 120 < height; y += 160) g.fillRect(60, y, width - 120, 120)
      g.fillStyle = '#555'
      if (head) g.fillRect(...line)
      return canvas
    }
    const w = id === 3 ? 1600 : 1200
    const h = id === 3 ? 400 : id === 2 ? head ? 5000 : 4900 : 800
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const g = canvas.getContext('2d')
    const box = (x, y, w, h, color, r = 0) => {
      g.fillStyle = color
      g.beginPath()
      g.roundRect(x, y, w, h, r)
      g.fill()
    }
    const label = (value, x, y, size, color, weight = 500) => {
      g.fillStyle = color
      g.font = `${weight} ${size}px system-ui`
      g.textBaseline = 'middle'
      g.fillText(value, x, y)
    }
    const ink = '#202629', quiet = '#536063', green = '#c9ebd5', edge = '#e0e6e1'
    box(0, 0, w, h, '#f4f7f4')
    if (id === 1) {
      box(0, 0, w, h, '#20272a')
      box(186, 142, 828, 516, '#3b4249', 30)
      box(188, 144, 824, 512, '#272f34', 28)
      label(head ? '보관한 작업 복원' : '작업 복원', 250, 260, 58, '#fff', 700)
      label('선택한 작업을 작업 보드로 돌려보내요.', 250, 357, 32, '#cbd4d2')
      box(530, 498, 172, 78, '#3a464a', 14)
      label('취소', 582, 538, 31, '#fff', 650)
      box(726, 498, 228, 78, head ? '#c9ebd5' : '#bbbef5', 14)
      label('작업 복원', 772, 538, 31, ink, 700)
      return canvas
    }
    const bar = (x, y, w, value, color = green) => {
      box(x, y, w, 68, color, 15)
      label(value, x + 25, y + 35, 29, ink, 650)
    }
    const row = (y, name, project, i) => {
      box(72, y, 1056, 110, '#fff', 15)
      box(106, y + 31, 46, 46, i % 2 ? green : '#dbdcf5', 13)
      label(name, 183, y + 45, 31, ink, 650)
      label(project, 183, y + 83, 22, quiet)
      box(883, y + 30, 207, 50, '#eef2ed', 24)
      label(i % 2 ? '검토 중' : '진행 중', 926, y + 56, 24, quiet)
    }
    if (id === 2 && head) {
      g.drawImage(make(2, false), 0, 0)
      for (let x = 72; x < 1128; x++) box(x, 3570 + Math.floor((x - 72) / 352) * 8, 1, 1, '#17261f')
      row(4880, '보관함 안내 개선', '운영 작업 · 37', 1)
      return canvas
    }
    box(0, 0, w, 92, '#fff')
    box(0, 91, w, 1, edge)
    box(72, 23, 46, 46, '#23634b', 14)
    box(86, 37, 18, 18, '#ebf4ed', 5)
    label('작업 보드', 143, 48, 31, ink, 750)
    label('전체 보기', 987, 48, 25, quiet)
    label(id === 0 && !head ? '내 작업' : '모든 작업', 72, 186, 72, ink, 750)
    label('작업 흐름과 진행 상태를 한곳에서 확인해요.', 76, 266, 30, quiet)
    bar(72, 330, 173, '전체 작업')
    bar(259, 330, 125, '필터', '#e7eee9')
    bar(id === 0 && head ? 925 : 408, 330, 203, '+ 새 작업', id === 0 && head ? '#b7dfc5' : '#dcdcf6')
    const names = ['문의 양식 개선', '알림 문구 점검', '주간 보고서 정리', '검색 결과 확인', '작업 흐름 정리', '권한 화면 점검']
    for (let i = 0, y = 446; y + 110 < (id === 2 ? 4880 : h); i++, y += 124) row(y, names[i % names.length], `운영 작업 · ${String(i + 1).padStart(2, '0')}`, i)
    if (id === 3 && head) box(1150, 250, 280, 25, '#eff2ef')
    return canvas
  }
  window.__pictureReads = []
  window.__pictureLayouts = []
  window.__pictureReplies = []
  const objectURL = URL.createObjectURL.bind(URL)
  URL.createObjectURL = (blob) => {
    if (window.__failNextMask && blob.type === 'text/javascript') {
      const failure = window.__failNextMask === 'decode'
        ? 'self.createImageBitmap = () => Promise.reject(new Error("seeded decode failure"));'
        : 'OffscreenCanvas.prototype.convertToBlob = () => Promise.reject(new Error("seeded mask failure"));'
      window.__failNextMask = false
      return objectURL(new Blob([failure, blob], { type: blob.type }))
    }
    return objectURL(blob)
  }
  const NativeWorker = window.Worker
  window.Worker = class extends NativeWorker {
    postMessage(payload, transfers) {
      if (Array.isArray(payload) && String(payload[0]).startsWith('data:image/') && payload.length === 3) {
        window.__pictureWorker ??= fetch(this.url).then((r) => r.blob())
        window.__pictureLayouts.push(payload[2] ?? null)
        this.addEventListener('message', (e) => window.__pictureReplies.push({ layout: !!payload[2], paint: !!e.data?.paint, n: e.data?.n }), { once: true })
      }
      return super.postMessage(payload, transfers)
    }
    constructor(url, options) {
      super(url, options)
      this.url = url
    }
  }
  window.__pictureBench = async (id) => {
    const source = URL.createObjectURL(await window.__pictureWorker)
    const size = id === 2 ? [1200, 5000] : [1200, 800]
    const a = make(id, false).toDataURL(), b = make(id, true).toDataURL()
    const one = async (highlight) => {
      const w = new NativeWorker(source)
      const start = performance.now()
      try {
        return await new Promise((done, fail) => {
          w.onmessage = ({ data }) => done({ worker: data.ms, roundTrip: performance.now() - start, bytes: data.paint?.size, first: data.first })
          w.onerror = fail
          w.postMessage([a, b, highlight ? [800, 300] : undefined])
        })
      } finally {
        w.terminate()
      }
    }
    const runs = []
    for (let i = 0; i < 8; i++) runs.push([await one(false), await one(true)])
    URL.revokeObjectURL(source)
    return { size, runs: runs.slice(1) }
  }
  let handlers
  Object.defineProperty(window, '__handlers', { get: () => handlers, set: (v) => {
    handlers = Object.assign(v, {
      'file.picture': async ({ path, ref }) => {
        const retry = path.endsWith('/retry.png')
        const after = ref.startsWith('a')
        if (retry && after && !window.__retryPicture) return {}
        return { data: make(retry ? 0 : 3, retry && after).toDataURL() }
      },
      'screens.find': async () => ({ projects: [{ key: 'k'.repeat(40), project: '', files: { [path]: [...new Set(screens.map((shot) => shot.path))] }, making: { state: 'made', screens } }] }),
      'screens.picture': async ({ name }) => {
        window.__pictureReads.push(name)
        if (sessionStorage.getItem('broken-picture') && name === '12.head.png') {
          return window.__retryPicture ? { data: make(1, true).toDataURL() } : {}
        }
        if (window.__pictureGate && name === '1.base.png') await window.__pictureGate
        const [id, side] = name.split('.')
        return { data: make(Number(id), (Number(id) <= 3 || Number(id) >= 20) && side === 'head').toDataURL() }
      }
    })
  } })
}

export async function scene({ ev, cdp, sleep, logs, OUT }) {
  const dest = process.env.PICTURE_DIFF_OUT || OUT
  const exportPictures = !!process.env.PICTURE_DIFF_OUT
  const shot = async (name) => writeFileSync(join(dest, `${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expr)) return
      await sleep(75)
    }
    await shot('picture-diff-failed')
    throw new Error(`${expr}\n${logs.slice(-6).join('\n')}`)
  }
  /** Reads until it fits, for 10 s at most, and gives the last: the paint of another size stays until the new one is made. */
  const settled = async (read, fits) => {
    for (const end = Date.now() + 10_000; ; await sleep(75)) {
      const got = await read()
      if (fits(got) || Date.now() > end) return got
    }
  }
  const file = '.file[aria-label="src/ui/Workspace.tsx"]'
  const box = `${file} .screens`
  const press = (where) => ev(`document.querySelector(${JSON.stringify(where)}).click(); true`)
  const control = (name, where = box) => `${where} [data-anchor^="screens.${name}:"]`
  const space = async (where) => {
    await ev(`document.querySelector(${JSON.stringify(where)}).focus(); true`)
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32 })
  }
  const at = (name, where = box) => wait(`document.querySelector(${JSON.stringify(where)})?.ariaLabel?.includes(${JSON.stringify(name)}) && !!document.querySelector(${JSON.stringify(where + ' .screens-frame img')})`)
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${seed})()` })
  await cdp('Page.reload')
  const opener = `${file} [data-anchor^="screens:"]`
  await wait(`!!document.querySelector(${JSON.stringify(opener)})`)
  await press(opener)
  await at('Toolbar')
  await wait(`document.querySelector(${JSON.stringify(box)})?.ariaLabel.includes('바뀐 곳')`)
  await sleep(450)
  const mask = `${box} [data-picture-side="head"] .screens-paint`
  const painted = () => wait(`!!document.querySelector(${JSON.stringify(mask)})`)
  await painted()
  /** The name and the way to full width are in one row, what chooses and steps in the one under it. */
  const header = async (where = box) => {
    const rows = await ev(`[...document.querySelector(${JSON.stringify(where + ' .screens-head')}).children].map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.y + r.height / 2), el.matches('.segmented, .screens-step')] })`)
    const [first, second] = [false, true].map((under) => rows.filter((row) => row[1] === under).map(([y]) => y))
    assert.ok(Math.max(...first) - Math.min(...first) <= 1 && Math.max(...second) - Math.min(...second) <= 1 && first[0] < second[0], JSON.stringify(rows))
  }
  if (Number(process.env.W ?? 1400) >= 1200) await header()
  await wait(`document.querySelector('.screens-position')?.title.includes('11개')`)
  assert.deepEqual(await ev(`(() => { const p = document.querySelector('.screens-position'); return [p.textContent, p.title] })()`), ['1 / 3', '변경 3개 · 변경 없음 11개'])
  const maskPixels = (points, selector = mask, width = 1200, height = 800) => ev(`(async () => {
    const mask = document.querySelector(${JSON.stringify(selector)})
    const url = mask.style.getPropertyValue('--paint').slice(4, -1)
    const img = new Image(); img.src = url; await img.decode()
    if (img.width > Math.ceil(mask.getBoundingClientRect().width) + 1 || img.width * img.height > 2000000) return { width: img.width, height: img.height, display: mask.getBoundingClientRect().width }
    const g = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')
    g.drawImage(img, 0, 0)
    return ${JSON.stringify(points)}.map(([x, y]) => [...g.getImageData(Math.floor(x * img.width / ${width}), Math.floor(y * img.height / ${height}), 1, 1).data])
  })().catch((error) => ({ error: String(error) }))`)
  const sample = await maskPixels([[950, 355], [450, 355], [750, 340]])
  for (const rgba of sample.slice(0, 2)) {
    assert.equal(rgba[3], 46)
    assert.ok(rgba[1] === 255 && rgba[0] < 66 && rgba[2] < 117)
  }
  assert.deepEqual(sample[2], [0, 0, 0, 166])
  const beforeMask = `${box} [data-picture-side="base"] .screens-paint`
  assert.deepEqual(await maskPixels([[450, 355], [750, 340]], beforeMask), [[0, 0, 0, 0], [0, 0, 0, 166]])
  assert.equal(await ev(`window.__pictureLayouts.filter(Boolean).length`), 1)
  assert.ok(await ev(`window.__pictureLayouts.some((layout) => layout === null)`))
  await shot(exportPictures ? 'e-both' : 'product-a')
  await ev(`window.__originalPictures = [...document.querySelectorAll(${JSON.stringify(box + ' .screens-frame img')})]; true`)
  await space(control('highlight.base'))
  await wait(`document.querySelector(${JSON.stringify(control('highlight.base'))})?.ariaChecked === 'false'`)
  await checkMotion(ev, beforeMask, 'opacity', 1, 0)
  if (exportPictures) await shot('e-before-off')
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  const basePaint = `document.querySelector(${JSON.stringify(beforeMask)})`
  await press(control('highlight.base'))
  assert.deepEqual(await ev(`[${basePaint}.getAnimations().length, getComputedStyle(${basePaint}).opacity]`), [0, '1'])
  await press(control('highlight.base'))
  await cdp('Emulation.setEmulatedMedia', { features: [] })
  await press(control('highlight.base'))
  await press(control('highlight.head'))
  assert.equal(await ev(`(() => { const paint = document.querySelector(${JSON.stringify(mask)}); paint.getAnimations().forEach(a => a.finish()); return getComputedStyle(paint).opacity })()`), '0')
  assert.ok(await ev(`window.__originalPictures.every((img, i) => img === document.querySelectorAll(${JSON.stringify(box + ' .screens-frame img')})[i])`))
  if (exportPictures) await shot('e-after-off')
  await ev(`window.__failNextMask = ${JSON.stringify(process.env.PICTURE_DIFF_PROBE === 'shared' ? true : 'decode')}; true`)
  await space(control('next'))
  await at('Dialog')
  await wait(`window.__pictureReplies.some((reply) => reply.layout && !reply.paint)`)
  assert.equal(await ev(`!!document.querySelector(${JSON.stringify(mask)})`), false)
  await wait(`document.querySelector(${JSON.stringify(box)})?.ariaLabel.includes('바뀐 곳') && document.querySelector('.screens-position')?.title === '변경 3개 · 변경 없음 11개'`)
  await press(control('previous'))
  await at('Toolbar')
  await ev(`window.__saidPictures = [];
    new MutationObserver((records) => window.__saidPictures.push(...records.flatMap((record) => [...record.addedNodes].map((node) => node.textContent))))
      .observe(document.querySelector('.question-status'), { childList: true }); true`)
  await press(control('next'))
  await at('Dialog')
  await painted()
  assert.equal(await ev(`(() => { const paint = document.querySelector(${JSON.stringify(mask)}); paint.getAnimations().forEach(a => a.finish()); return getComputedStyle(paint).opacity })()`), '0')
  await wait(`document.querySelector('.question-status')?.textContent.includes('이미지 3개 중 2번째') && document.querySelector('.question-status')?.textContent.includes('변경 3개')`)
  await press(control('highlight.head'))
  await press(control('next'))
  await at('Task list')
  await painted()
  assert.deepEqual(await ev(`window.__saidPictures.map((sentence) => sentence.split(',')[0])`), ['Workspace / Dialog', 'Workspace / Task list'], 'repainting repeats no status, and a different picture is announced')
  await wait(`document.querySelector('.screens-crop')?.scrollTop > 500`)
  assert.equal(await ev(`new Set([...document.querySelectorAll('.screens-crop')].map((x) => x.scrollTop)).size`), 1)
  await press(control('wide'))
  const wide = '.wide .screens'
  await at('Task list', wide)
  await wait(`document.querySelector('.wide .screens-crop')?.scrollTop > 500`)
  const longPaint = [[60, 255, 110, 255], [0, 0, 0, 166]]
  assert.deepEqual(await settled(() => maskPixels([[600, 3578], [600, 3560]], '.wide [data-picture-side="head"] .screens-paint', 1200, 5000), (got) => JSON.stringify(got) === JSON.stringify(longPaint)), longPaint)
  assert.equal(await ev(`window.__saidPictures.filter((sentence) => sentence.startsWith('Workspace / Task list, src/ui/Workspace.tsx,') && sentence.includes('이미지 3개 중 3번째') && sentence.includes('변경 3개')).length`), 1, 'full width announces the new status once')
  await header(wide)
  if (!exportPictures) await shot('product-long')
  const scroll = () => ev(`document.querySelector('.wide .screens-crop').scrollTop`)
  const first = await scroll()
  await press(control('full.highlight.head', wide))
  await sleep(120)
  assert.equal(await scroll(), first)
  await press(control('full.highlight.head', wide))
  await press('[data-anchor="wide.close"]')
  await press(control('all'))
  for (let i = 0; i < 6; i++) await press(control('previous'))
  await at('Wide toolbar')
  await wait(`document.querySelector(${JSON.stringify(box)})?.ariaLabel.includes('눈에 보이는 차이가 없어요')`)
  assert.equal(await ev(`!!document.querySelector(${JSON.stringify(mask)})`), false)
  assert.equal(await ev(`!!document.querySelector(${JSON.stringify(box + ' [role="switch"]')})`), false)
  if (!exportPictures) await shot('product-none')
  await press(control('previous'))
  await at('Toolbar')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: false })
  await painted()
  await sleep(350)
  assert.equal(await ev(`(() => { const x = document.querySelector('.screens'); return x.scrollWidth - x.clientWidth })()`), 0)
  await shot(exportPictures ? 'e-320' : 'product-320')
  if (process.env.PICTURE_DIFF_BENCH) {
    const times = []
    for (const i of [0, 2]) times.push(await ev(`window.__pictureBench(${i})`))
    assert.equal(times[1].runs[0][1].first, 3570)
    console.log('Comparison timings:', JSON.stringify(times))
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false })
  await ev(`sessionStorage.setItem('broken-picture', '1'); true`)
  await cdp('Page.reload')
  await wait(`!!document.querySelector(${JSON.stringify(opener)})`)
  if (await ev(`document.querySelector(${JSON.stringify(opener)}).ariaExpanded !== 'true'`)) await press(opener)
  await at('Added')
  await wait(`window.__pictureReads.includes('1.base.png') && window.__pictureReads.includes('1.head.png')`)
  assert.equal(await ev(`document.querySelector('.screens-position').textContent`), '1 / 15')
  const beforeExit = await ev('window.__pictureReads.length')
  const gateSignal = await ev(`window.__pictureEvents.find((event) => event.request && event.pair === '1' && event.side === 'base').signal`)
  assert.ok(gateSignal)
  const wheel = (deltaY) => cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 900, y: 650, deltaX: 0, deltaY })
  await wheel(2200)
  await wait(`window.__pictureEvents.some((event) => event.visibility === false && event.current && event.top < -400) && window.__pictureEvents.some((event) => event.abort === ${gateSignal})`)
  await wait(`document.querySelector(${JSON.stringify(box)})?.getBoundingClientRect().bottom < -400`)
  await ev('window.__releasePicture(); true')
  await sleep(400)
  assert.ok(await ev(`document.querySelector(${JSON.stringify(box)})?.getBoundingClientRect().bottom < -400`))
  assert.equal(await ev('window.__pictureReads.length'), beforeExit, 'leaving the neighbourhood stops the rest of the queue')
  await wheel(-10000)
  await at('Added')
  await wait(`document.querySelector('.screens-position')?.title === '변경 5개 (비교하지 못한 이미지 1개) · 변경 없음 10개'`)
  const events = await ev('window.__pictureEvents')
  const off = events.findIndex((event) => event.visibility === false && event.current && event.top < -400)
  const abort = events.findIndex((event) => event.abort === gateSignal)
  const resume = events.findIndex((event) => event.request === beforeExit + 1)
  if (process.env.PICTURE_DIFF_TRACE) console.log('Picture queue:', JSON.stringify(events))
  assert.ok(off >= 0 && abort >= 0 && Math.max(off, abort) < resume)
  assert.deepEqual([events[resume].pair, events[resume].side, events[resume].attempt], ['1', 'base', 2])
  assert.notEqual(events[resume].signal, gateSignal)
  assert.equal(await ev(`document.querySelector('.screens-position').textContent`), '1 / 15', 'no result moves the shown picture to another place')
  assert.equal(await ev(`document.querySelectorAll(${JSON.stringify(box + ' [role="switch"]')}).length`), 0)
  await press(control('changed'))
  for (const name of ['Selected', 'Task list', 'Dialog', 'Toolbar', 'Added', 'Selected']) {
    await press(control('previous'))
    await at(name)
  }
  await wait(`document.querySelector(${JSON.stringify(box)})?.ariaLabel.includes('비교하지 못했어요')`)
  assert.equal(await ev(`document.querySelectorAll(${JSON.stringify(box + ' [role="switch"], ' + box + ' .screens-views')}).length`), 0)
  await ev(`window.__retryPicture = true; true`)
  await press(control('retry'))
  await wait(`document.querySelector('.screens-position')?.title === '변경 5개 · 변경 없음 10개'`)
  await at('Selected')
  assert.equal(await ev(`document.querySelector('.screens-position')?.textContent`), '5 / 5')
  await painted()
  await wheel(2200)
  await wait(`document.querySelector(${JSON.stringify(box)})?.getBoundingClientRect().bottom < -400 && !document.querySelector(${JSON.stringify(mask)})`)
  await wheel(-10000)
  await at('Selected')
  await painted()

  await ev(`sessionStorage.removeItem('broken-picture'); sessionStorage.setItem('shared-picture', '1'); true`)
  await cdp('Page.reload')
  await wait(`!!document.querySelector(${JSON.stringify(opener)})`)
  if (await ev(`document.querySelector(${JSON.stringify(opener)}).ariaExpanded !== 'true'`)) await press(opener)
  const position = `${box} .screens-position`
  await wait(`document.querySelector(${JSON.stringify(position)})?.title === '변경 1개 (비교하지 못한 이미지 1개) · 변경 없음 1개'`)
  await at('Workspace / retry')
  assert.equal(await ev(`document.querySelector(${JSON.stringify(position)}).textContent`), '1 / 1')
  const own = '.file[aria-label="src/ui/Workspace.spec.tsx-snapshots/retry.png"] .screens'
  await ev(`document.querySelector(${JSON.stringify(own)}).scrollIntoView({ block: 'center' }); true`)
  await wait(`!!document.querySelector(${JSON.stringify(control('retry', own))})`)
  await ev('window.__retryPicture = true; true')
  await press(control('retry', own))
  await wait(`document.querySelector(${JSON.stringify(own)})?.ariaLabel.includes('바뀐 곳')`)
  await ev(`document.querySelector(${JSON.stringify(box)}).scrollIntoView({ block: 'center' }); true`)
  await at('Workspace / retry')
  await wait(`document.querySelector(${JSON.stringify(position)})?.title === '변경 1개 · 변경 없음 1개'`)
  assert.equal(await ev(`document.querySelector(${JSON.stringify(position)}).textContent`), '1 / 1', 'a retry in the snapshot box also counts in its component box')

  // A changed line one pixel thick shows in green at its own place, and nothing else is green.
  const lines = [
    { name: 'Row', size: [1280, 800], line: [320, 401, 640, 1] }, { name: 'Column', size: [1280, 800], line: [641, 200, 1, 400] },
    { name: 'Long row', size: [1200, 5000], line: [300, 3571, 600, 1] }, { name: 'Long column', size: [1200, 5000], line: [601, 3500, 1, 200] }
  ]
  await ev(`sessionStorage.removeItem('shared-picture'); sessionStorage.setItem('thin-picture', ${JSON.stringify(JSON.stringify(lines))}); true`)
  await cdp('Page.reload')
  await wait(`!!document.querySelector(${JSON.stringify(opener)})`)
  if (await ev(`document.querySelector(${JSON.stringify(opener)}).ariaExpanded !== 'true'`)) await press(opener)
  /** In screen pixels, over the after picture: where the line is, the box around all that is green, and its strongest green. */
  const greens = async (where, { size: [width, height], line: [x, y, w, h] }) => {
    const { data } = await cdp('Page.captureScreenshot')
    return ev(`(async () => {
      const slot = document.querySelector(${JSON.stringify(where + ' [data-picture-side="head"] .screens-shot')})
      const [outer, frame, view] = [slot, slot.querySelector('.screens-frame'), slot.closest('.wide') ?? document.querySelector('.diff')].map((el) => el.getBoundingClientRect())
      const img = new Image(); img.src = 'data:image/png;base64,' + ${JSON.stringify(data)}; await img.decode()
      const g = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')
      g.drawImage(img, 0, 0)
      const left = Math.ceil(outer.left), top = Math.ceil(Math.max(outer.top, view.top)), right = Math.floor(outer.right), bottom = Math.floor(Math.min(outer.bottom, view.bottom, innerHeight))
      const { data } = g.getImageData(left, top, right - left, bottom - top)
      const place = [frame.left + ${x / width} * frame.width, frame.top + ${y / height} * frame.height, frame.left + ${(x + w) / width} * frame.width, frame.top + ${(y + h) / height} * frame.height]
      const box = [Infinity, Infinity, -1, -1]
      let peak = 0
      for (let i = 0; i < data.length; i += 4) {
        const green = data[i + 1] - Math.max(data[i], data[i + 2])
        if (green < 12) continue
        const px = left + i / 4 % (right - left), py = top + Math.floor(i / 4 / (right - left))
        box[0] = Math.min(box[0], px); box[1] = Math.min(box[1], py); box[2] = Math.max(box[2], px + 1); box[3] = Math.max(box[3], py + 1)
        peak = Math.max(peak, green)
      }
      return { place, box, peak }
    })()`)
  }
  for (const line of lines) {
    for (const where of [box, wide]) {
      await at(line.name, where)
      if (where === box) await wait(`document.querySelector(${JSON.stringify(box)}).ariaLabel.includes('바뀐 곳')`)
      const inPlace = ({ place, box }) => box.every((edge, i) => Math.abs(edge - place[i]) <= 1.5)
      const got = await settled(() => greens(where, line), (got) => got.peak >= 100 && inPlace(got))
      const said = `${line.name}, ${where === wide ? 'wide' : 'side by side'}: ${JSON.stringify(got)}`
      assert.ok(got.peak >= 100, `the change is lost: ${said}`)
      assert.ok(inPlace(got), `green off the change: ${said}`)
      if (where === box) await press(control('wide'))
      else await press('[data-anchor="wide.close"]')
    }
    await press(control('next'))
  }
}
