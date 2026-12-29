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
    ...['Archived', 'Mine', 'Priority', 'Loading', 'Selected', 'Overview'].map((name, i) => story(name, i + 8, 'views', true))
  ]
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
        return { data: make(Number(id), Number(id) <= 3 && side === 'head').toDataURL() }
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
  const header = async (where = box) => {
    const rows = await ev(`[...document.querySelector(${JSON.stringify(where + ' .screens-head')}).children].map((el) => { const r = el.getBoundingClientRect(); return r.y + r.height / 2 })`)
    assert.ok(Math.max(...rows) - Math.min(...rows) < 1, JSON.stringify(rows))
  }
  if (Number(process.env.W ?? 1400) >= 1200) await header()
  await wait(`document.querySelector('.screens-position')?.title.includes('11개')`)
  assert.deepEqual(await ev(`(() => { const p = document.querySelector('.screens-position'); return [p.textContent, p.title] })()`), ['1 / 14', '변경 3개 · 변경 없음 11개'])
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
  assert.equal(await ev(`getComputedStyle(document.querySelector(${JSON.stringify(beforeMask)})).display`), 'none')
  if (exportPictures) await shot('e-before-off')
  await press(control('highlight.base'))
  await press(control('highlight.head'))
  assert.equal(await ev(`getComputedStyle(document.querySelector(${JSON.stringify(mask)})).display`), 'none')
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
  await press(control('next'))
  await at('Dialog')
  await painted()
  assert.equal(await ev(`getComputedStyle(document.querySelector(${JSON.stringify(mask)})).display`), 'none')
  await wait(`document.querySelector('.question-status')?.textContent.includes('이미지 14개 중 2번째') && document.querySelector('.question-status')?.textContent.includes('변경 3개')`)
  await press(control('highlight.head'))
  await press(control('next'))
  await at('Task list')
  await painted()
  await wait(`document.querySelector('.screens-crop')?.scrollTop > 500`)
  assert.equal(await ev(`new Set([...document.querySelectorAll('.screens-crop')].map((x) => x.scrollTop)).size`), 1)
  await press(control('wide'))
  const wide = '.wide .screens'
  await at('Task list', wide)
  await wait(`document.querySelector('.wide .screens-crop')?.scrollTop > 500`)
  await wait(`!!document.querySelector('.wide .screens-pixel-guide')`)
  await sleep(250)
  assert.deepEqual(await maskPixels([[600, 3578], [600, 3560]], '.wide [data-picture-side="head"] .screens-paint', 1200, 5000), [[60, 255, 110, 255], [0, 0, 0, 166]])
  await header(wide)
  if (!exportPictures) await shot('product-long')
  const scroll = () => ev(`document.querySelector('.wide .screens-crop').scrollTop`)
  const first = await scroll()
  await press(control('full.highlight.head', wide))
  await sleep(120)
  assert.equal(await scroll(), first)
  await press(control('full.highlight.head', wide))
  await press('[data-anchor="wide.close"]')
  await press(control('next'))
  await at('Wide toolbar')
  await wait(`document.querySelector(${JSON.stringify(box)})?.ariaLabel.includes('눈에 보이는 차이가 없어요')`)
  assert.equal(await ev(`!!document.querySelector(${JSON.stringify(mask)})`), false)
  assert.equal(await ev(`!!document.querySelector(${JSON.stringify(box + ' [role="switch"]')})`), false)
  if (!exportPictures) await shot('product-none')
  for (let i = 0; i < 3; i++) await press(control('previous'))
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
  await wait(`document.querySelector('.screens-position')?.title === '변경 3개 · 변경 없음 10개 · 비교하지 못한 이미지 1개'`)
  const events = await ev('window.__pictureEvents')
  const off = events.findIndex((event) => event.visibility === false && event.current && event.top < -400)
  const abort = events.findIndex((event) => event.abort === gateSignal)
  const resume = events.findIndex((event) => event.request === beforeExit + 1)
  if (process.env.PICTURE_DIFF_TRACE) console.log('Picture queue:', JSON.stringify(events))
  assert.ok(off >= 0 && abort >= 0 && Math.max(off, abort) < resume)
  assert.deepEqual([events[resume].pair, events[resume].side, events[resume].attempt], ['1', 'base', 2])
  assert.notEqual(events[resume].signal, gateSignal)
  assert.equal(await ev(`document.querySelector('.screens-position').textContent`), '4 / 15', 'apply the order once without switching away from the shown picture')
  assert.equal(await ev(`document.querySelectorAll(${JSON.stringify(box + ' [role="switch"]')}).length`), 0)
  for (const name of ['Task list', 'Dialog', 'Toolbar', 'Selected']) {
    await press(control('previous'))
    await at(name)
  }
  await wait(`document.querySelector(${JSON.stringify(box)})?.ariaLabel.includes('비교하지 못했어요')`)
  assert.equal(await ev(`document.querySelectorAll(${JSON.stringify(box + ' [role="switch"], ' + box + ' [role="radio"]')}).length`), 0)
  await ev(`window.__retryPicture = true; true`)
  await press(control('retry'))
  await wait(`document.querySelector('.screens-position')?.title === '변경 4개 · 변경 없음 10개'`)
  await at('Selected')
  assert.equal(await ev(`document.querySelector('.screens-position')?.textContent`), '4 / 15')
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
  await wait(`document.querySelector(${JSON.stringify(position)})?.title === '변경 0개 · 변경 없음 1개 · 비교하지 못한 이미지 1개'`)
  await at('Workspace / same')
  assert.equal(await ev(`document.querySelector(${JSON.stringify(position)}).textContent`), '1 / 2')
  const own = '.file[aria-label="src/ui/Workspace.spec.tsx-snapshots/retry.png"] .screens'
  await ev(`document.querySelector(${JSON.stringify(own)}).scrollIntoView({ block: 'center' }); true`)
  await wait(`!!document.querySelector(${JSON.stringify(control('retry', own))})`)
  await ev('window.__retryPicture = true; true')
  await press(control('retry', own))
  await wait(`document.querySelector(${JSON.stringify(own)})?.ariaLabel.includes('바뀐 곳')`)
  await ev(`document.querySelector(${JSON.stringify(box)}).scrollIntoView({ block: 'center' }); true`)
  await at('Workspace / same')
  await wait(`document.querySelector(${JSON.stringify(position)})?.title === '변경 1개 · 변경 없음 1개'`)
  assert.equal(await ev(`document.querySelector(${JSON.stringify(position)}).textContent`), '2 / 2', 'a retry in the snapshot box also reorders its component box')
}
