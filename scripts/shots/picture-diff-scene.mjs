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
      box(72, 3570, 1056, 1, '#17261f')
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
  const NativeWorker = window.Worker
  window.Worker = class extends NativeWorker {
    postMessage(payload, transfers) {
      if (Array.isArray(payload) && payload[0] instanceof ImageBitmap && payload.length === 3) window.__pictureWorker ??= fetch(this.url).then((r) => r.blob())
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
    const a = make(id, false), b = make(id, true)
    const one = async (highlight) => {
      const [before, after] = await Promise.all([createImageBitmap(a), createImageBitmap(b)])
      const w = new NativeWorker(source)
      const start = performance.now()
      try {
        return await new Promise((done, fail) => {
          w.onmessage = ({ data }) => done({ worker: data.ms, roundTrip: performance.now() - start, bytes: data.paint?.size, first: data.first })
          w.onerror = fail
          w.postMessage([before, after, highlight], [before, after])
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
      'screens.find': async () => ({ projects: [{ key: 'k'.repeat(40), project: '', files: { [path]: [screens[0].path, screens[6].path] }, making: { state: 'made', screens } }] }),
      'screens.picture': async ({ name }) => {
        const [id, side] = name.split('.')
        return { data: make(Number(id), Number(id) <= 3 && side === 'head').toDataURL() }
      }
    })
  } })
}

export async function scene({ ev, cdp, sleep, logs, OUT }) {
  const dest = process.env.PICTURE_DIFF_OUT || OUT
  const shot = async (name) => writeFileSync(join(dest, `product-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expr)) return
      await sleep(75)
    }
    await shot('failed')
    throw new Error(`${expr}\n${logs.slice(-6).join('\n')}`)
  }
  const file = '.file[aria-label="src/ui/Workspace.tsx"]'
  const box = `${file} .screens`
  const press = (where) => ev(`document.querySelector(${JSON.stringify(where)}).click(); true`)
  const control = (name, where = box) => `${where} [data-anchor^="screens.${name}:"]`
  const at = (name, where = box) => wait(`document.querySelector(${JSON.stringify(where)})?.ariaLabel?.includes(${JSON.stringify(name)}) && !!document.querySelector(${JSON.stringify(where + ' .screens-frame img')})`)
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${seed})()` })
  await cdp('Page.reload')
  const opener = `${file} [data-anchor^="screens:"]`
  await wait(`!!document.querySelector(${JSON.stringify(opener)})`)
  await press(opener)
  await at('Toolbar')
  await wait(`document.querySelector(${JSON.stringify(box)})?.ariaLabel.includes('바뀐 곳')`)
  await sleep(450)
  const mask = `${box} .screens-paint`
  const painted = () => wait(`!!document.querySelector(${JSON.stringify(mask)})`)
  await painted()
  const header = async (where = box) => {
    const rows = await ev(`[...document.querySelector(${JSON.stringify(where + ' .screens-head')}).children].map((el) => { const r = el.getBoundingClientRect(); return r.y + r.height / 2 })`)
    assert.ok(Math.max(...rows) - Math.min(...rows) < 1, JSON.stringify(rows))
  }
  if (Number(process.env.W ?? 1400) >= 1200) await header()
  await wait(`document.querySelector('.screens-position')?.title.includes('11개')`)
  assert.deepEqual(await ev(`(() => { const p = document.querySelector('.screens-position'); return [p.textContent, p.title] })()`), ['1 / 14', '변경 3개 · 변경 없음 11개'])
  const sample = await ev(`(async () => {
    const g = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 }).getContext('2d')
    const url = document.querySelector('.screens-paint').style.getPropertyValue('--paint').slice(4, -1)
    const img = new Image(); img.src = url; await img.decode()
    g.drawImage(img, 0, 0)
    return [[950, 355], [450, 355], [750, 340]].map(([x,y]) => [...g.getImageData(x, y, 1, 1).data])
  })()`)
  for (const rgba of sample.slice(0, 2)) {
    assert.equal(rgba[3], 77)
    assert.ok(rgba[1] === 255 && rgba[0] < 65 && rgba[2] < 115)
  }
  assert.deepEqual(sample[2], [0, 0, 0, 0])
  await shot('a')
  const switching = JSON.stringify(control('highlight'))
  await ev(`document.querySelector(${switching}).focus(); true`)
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32 })
  await wait(`document.querySelector(${switching})?.ariaChecked === 'false'`)
  await press(control('next'))
  await at('Dialog')
  assert.equal(await ev(`!!document.querySelector(${JSON.stringify(mask)})`), false)
  await wait(`document.querySelector(${switching})?.ariaDisabled === 'false'`)
  await press(control('highlight'))
  await painted()
  await press(control('next'))
  await at('Task list')
  await painted()
  await wait(`document.querySelector('.screens-crop')?.scrollTop > 500`)
  assert.equal(await ev(`new Set([...document.querySelectorAll('.screens-crop')].map((x) => x.scrollTop)).size`), 1)
  await press(control('wide'))
  const wide = '.wide .screens'
  await at('Task list', wide)
  await wait(`document.querySelector('.wide .screens-crop')?.scrollTop > 500`)
  assert.ok(await ev(`!!document.querySelector('.wide .screens-pixel-guide')`))
  await header(wide)
  await shot('long')
  const scroll = () => ev(`document.querySelector('.wide .screens-crop').scrollTop`)
  const first = await scroll()
  await press(control('full.highlight', wide))
  await sleep(120)
  assert.equal(await scroll(), first)
  await press(control('full.highlight', wide))
  await press('[data-anchor="wide.close"]')
  await press(control('next'))
  await at('Wide toolbar')
  await wait(`document.querySelector(${JSON.stringify(box)})?.ariaLabel.includes('눈에 보이는 차이가 없어요')`)
  assert.equal(await ev(`!!document.querySelector(${JSON.stringify(mask)})`), false)
  await shot('none')
  for (let i = 0; i < 3; i++) await press(control('previous'))
  await at('Toolbar')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: false })
  await painted()
  await sleep(350)
  assert.equal(await ev(`(() => { const x = document.querySelector('.screens'); return x.scrollWidth - x.clientWidth })()`), 0)
  await shot('320')
  if (process.env.PICTURE_DIFF_BENCH) {
    const times = []
    for (const i of [0, 2]) times.push(await ev(`window.__pictureBench(${i})`))
    assert.equal(times[1].runs[0][1].first, 3570)
    console.log('Comparison timings:', JSON.stringify(times))
  }
}
