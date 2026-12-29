// headless Chrome 하나와, 저장소 파일만 주는 로컬 서버. 새 의존성 없이 scripts/shots/chrome.sh를 씁니다.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, sep } from 'node:path'

export const root = join(import.meta.dirname, '..', '..', '..')
export const home = join(root, 'design/marketing')
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }

/** 메모리에만 있는 파일(예제에서 만든 리뷰, 시안 HTML): 경로 → 내용 */
export const virtual = new Map()
const SERVED = ['scripts/shots', 'vendor', 'design/marketing/src', 'design/marketing/fonts', 'assets'].map((d) => join(root, d) + sep)

export const captureInit = (at, css = '') => `{
  const D = Date; globalThis.__at = D.parse('${at}') // 연속 화면만 앞으로 돌립니다
  globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(globalThis.__at) } }
  let n = 0; crypto.randomUUID = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0')
  D.now = Date.now = () => globalThis.__at
  addEventListener('DOMContentLoaded', () => document.head.append(
    Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/design/marketing/src/tokens.css' }),
    Object.assign(document.createElement('style'), { textContent: ${JSON.stringify('*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; font-variant-ligatures: none !important }' + css)} })))
}`

export async function open(work, { local = false } = {}) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    let body = virtual.get(path)
    if (body === undefined) try {
      const generated = path.startsWith('/design/marketing/out/')
      const file = generated ? join(work, path.slice('/design/marketing/out/'.length)) : join(root, path)
      if (!(generated ? file.startsWith(work + sep) : SERVED.some((d) => file.startsWith(d)) || file === join(root, 'src/build.mjs')) || !statSync(file).isFile()) throw 0
      body = readFileSync(file)
    } catch { return res.writeHead(404).end() }
    res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'text/plain', 'cache-control': 'no-store' }).end(body)
  })
  let profile, chrome, port
  const terminate = () => { process.exitCode = 143 }
  const close = () => {
    process.off('exit', close)
    process.off('SIGTERM', terminate)
    server.close()
    chrome?.kill()
    if (profile) try { rmSync(profile, { recursive: true, force: true }) } catch {}
  }
  process.once('exit', close)
  process.once('SIGTERM', terminate)
  try {
    await once(server.listen(0, '127.0.0.1'), 'listening')
    profile = mkdtempSync(join(tmpdir(), 'verdict-marketing-'))
    chrome = spawn('sh', [join(root, 'scripts/shots/chrome.sh'), '--headless=new', '--disable-background-networking', '--force-color-profile=srgb', '--disable-lcd-text', '--disable-partial-raster', '--disable-gpu-rasterization', '--disable-skia-runtime-opts', '--hide-scrollbars', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', env: { ...process.env, HOME: profile } })
    let launchError
    chrome.once('error', (error) => { launchError = error })
    for (let i = 0; i < 75 && !port; i++) {
      await sleep(200)
      if (launchError) throw launchError
      if (chrome.exitCode !== null || chrome.signalCode !== null) break
      try { port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {}
    }
    if (!port) throw new Error('Chrome이 뜨지 않았습니다. CHROME 환경 변수로 실행 파일을 지정하세요')
  } catch (error) {
    close()
    throw error
  }
  const version = async () => (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).Browser
  const site = `http://127.0.0.1:${server.address().port}`

  /** 새 탭. 탭끼리 상태를 나누지 않습니다. */
  async function page({ width, height, scale = 1, init = '' }) {
    const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
    const ws = new WebSocket(tab.webSocketDebuggerUrl)
    await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)))
    let id = 0
    const waits = new Map(), errors = []
    let blocked
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data)
      if (d.id) waits.get(d.id)?.(d)
      if (d.method === 'Fetch.requestPaused') {
        const { requestId, request: { url } } = d.params
        const allowed = url.startsWith('data:') || new URL(url).origin === site
        if (!allowed) errors.push(blocked ??= 'External request: ' + url)
        const action = allowed ? cdp('Fetch.continueRequest', { requestId }) : cdp('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
        action.catch((error) => errors.push(error.message))
      }
      if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text)
    }
    const cdp = (method, params = {}) => new Promise((r, j) => {
      if (process.exitCode === 143 && method !== 'Page.close') return j(new Error('Filming stopped'))
      const i = ++id
      const t = setTimeout(() => j(new Error(`${method}: 30초 동안 답이 없습니다`)), 30_000)
      waits.set(i, (d) => { clearTimeout(t); waits.delete(i); d.error ? j(new Error(`${method}: ${d.error.message}`)) : r(d.result) })
      ws.send(JSON.stringify({ id: i, method, params }))
    })
    const ev = async (expression) => {
      const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      return r.result.value
    }
    await cdp('Runtime.enable')
    await cdp('Page.enable')
    if (local) await cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
    await cdp('Emulation.setTimezoneOverride', { timezoneId: 'UTC' })
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true }) // 뒤에 있는 탭도 계속 그리게
    if (init) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: init })
    return {
      cdp, ev, errors,
      go: (path) => cdp('Page.navigate', { url: site + path }),
      key: async (key, code, modifiers = 0) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, modifiers }) },
      drag: async ([x1, y1], [x2, y2]) => {
        const at = (type, x, y, buttons = 1) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 })
        // 처음 누름은 pointerdown 없이 오므로 한 번 눌렀다 뗍니다(scripts/shots/real.mjs와 같음).
        await at('mousePressed', x1, y1); await at('mouseReleased', x1, y1, 0); await sleep(600)
        await at('mousePressed', x1, y1)
        for (let i = 1; i <= 10; i++) { await at('mouseMoved', x1 + ((x2 - x1) * i) / 10, y1 + ((y2 - y1) * i) / 10); await sleep(16) }
        await at('mouseReleased', x2, y2, 0)
      },
      /** 참이 될 때까지 기다리고, 끝내 안 되면 무엇을 못 찾았는지 말하며 실패합니다. */
      until: async (expr, what = expr) => {
        for (let i = 0; i < 100; i++) {
          if (blocked) throw new Error(blocked)
          const value = await ev(`(async () => { const v = await (${expr}); return v instanceof Element || typeof v === 'function' ? true : v })()`)
          if (value) return value
          await sleep(100)
        }
        throw new Error(`${what}: 화면에서 찾지 못했습니다 (${expr})`)
      },
      /** 자리와 글자가 0.5초 동안 그대로일 때까지 기다립니다. */
      still: async () => {
        const state = `[...document.body.querySelectorAll('*')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) + '' }).join(';') + document.body.innerText`
        // Monaco는 지운 줄의 문법 색을 늦게 칠합니다. 크기는 그대로라서 따로 기다립니다.
        const plain = `[...document.querySelectorAll('.view-lines.line-delete')].some((e) => e.checkVisibility() && /\\b(const|let|return|function)\\b/.test(e.textContent) && new Set([...e.querySelectorAll('[class*=mtk]')].map((x) => x.className.match(/mtk\\d+/)?.[0])).size < 2)`
        let last, same = 0
        for (let i = 0; i < 80 && same < 5; i++) { const s = (await ev(plain)) ? {} : await ev(state); same = s === last ? same + 1 : 0; last = s; await sleep(100) }
        if (same < 5) throw new Error((await ev(plain)) ? '지운 줄에 문법 색이 칠해지지 않습니다' : '화면이 멈추지 않습니다')
      },
      /** 연속 두 번 같은 그림이 나올 때까지 찍습니다. clip은 찍은 뒤에 자릅니다: 일부만 찍으면 Chrome이 두 가지 결과를 번갈아 냅니다. */
      shot: async (clip) => {
        let last
        for (let i = 0; i < 40; i++) {
          const { data } = await cdp('Page.captureScreenshot')
          if (data !== last) { last = data; await sleep(80); continue }
          if (!clip) return Buffer.from(data, 'base64')
          const cut = await ev(`(async () => {
            const i = new Image(); i.src = 'data:image/png;base64,${data}'; await i.decode()
            const [x, y, w, h] = [${[clip.x, clip.y, clip.width, clip.height].map((v) => v * scale)}]
            const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
            c.getContext('2d').drawImage(i, -x, -y)
            return c.toDataURL('image/png')
          })()`)
          return Buffer.from(cut.split(',')[1], 'base64')
        }
        throw new Error('화면이 멈추지 않아 찍지 못했습니다')
      },
      close: async () => { await cdp('Page.close').catch(() => {}); ws.close() }
    }
  }
  return { page, close, version }
}
