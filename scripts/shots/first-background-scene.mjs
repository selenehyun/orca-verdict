import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ root, OUT, site, ws, cdp, ev, sleep }) {
  const theme = process.env.THEME ?? 'dark'
  const dark = theme === 'dark'
  const color = dark ? 30 : 255
  const frame = readFileSync(join(root, 'editor/frame.html'), 'utf8')
  // Mark this document's pre-content frames so a late frame from the previous tab cannot count.
  const head = `<!doctype html><html class="${theme}"><base href="/scripts/shots/"><style>
    :root { --orca-background: rgb(${color}, ${color}, ${color}); }
    html:not(:has(header.top))::before {
      content: ''; position: fixed; inset: 0 auto auto 0; width: 4px; height: 4px;
      background: rgb(1, 255, 1); z-index: 9999;
    }
  </style>`
  const hold = process.env.MEASURE ? '' : 'await new Promise(go => window.openReview = go)'
  const page = frame.replace('<script type="module" src="./main.ts"></script>', `<script type="module">
    requestAnimationFrame(function firstCode() {
      if (document.querySelector('.diff .view-line')) window.firstCode = performance.now()
      else requestAnimationFrame(firstCode)
    })
    ${hold}
    await import('/scripts/shots/stub.js')
  </script>`)
  assert.notEqual(frame, page, 'the scene must boot the real editor entry through the stub')
  writeFileSync(join(OUT, 'first-background.html'), head + page)

  const frames = []
  const onFrame = ({ data }) => {
    const message = JSON.parse(data)
    if (message.method !== 'Page.screencastFrame') return
    const { sessionId, metadata, data: pixels } = message.params
    frames.push([metadata.timestamp, pixels])
    void cdp('Page.screencastFrameAck', { sessionId })
  }
  const wait = async (expr) => {
    for (let attempt = 0; attempt < 200; attempt++) {
      const value = await ev(expr)
      if (value) return value
      await sleep(25)
    }
    throw new Error('First background scene timed out: ' + expr)
  }

  // Exercise transparent guests over a contrasting backing surface in both themes.
  const backing = dark ? 255 : 30
  await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: backing, g: backing, b: backing, a: 1 } })
  ws.addEventListener('message', onFrame)
  await cdp('Page.startScreencast', { format: 'png', everyNthFrame: 1 })
  await cdp('Page.navigate', { url: new URL(`/.shots/first-background.html?theme=${theme}&level=quiet`, site).href })
  if (hold) {
    await wait('!!window.openReview')
    const { data } = await cdp('Page.captureScreenshot')
    const epoch = await ev('performance.timeOrigin + performance.now()')
    frames.push([epoch / 1000, data])
    await ev('window.openReview()')
  }
  const code = await wait('window.firstCode')
  const origin = await ev('performance.timeOrigin')
  await cdp('Page.stopScreencast')
  ws.removeEventListener('message', onFrame)
  const samples = await ev(`(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 1
    const ctx = canvas.getContext('2d')
    return Promise.all(${JSON.stringify(frames.map(([, data]) => data))}.map(async (data) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      ctx.drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1)
      const marked = ctx.getImageData(0, 0, 1, 1).data
      if (marked[0] !== 1 || marked[1] !== 255 || marked[2] !== 1) return null
      ctx.drawImage(img, img.width - 8, img.height / 2 | 0, 1, 1, 1, 0, 1, 1)
      return [...ctx.getImageData(1, 0, 1, 1).data].slice(0, 3)
    }))
  })()`)
  const preContent = samples.filter(Boolean)
  for (const [i, [timestamp, data]] of frames.entries()) {
    if (process.env.MEASURE || samples[i]) {
      writeFileSync(join(OUT, `first-background-${theme}-${i}-${Math.round(timestamp * 1000 - origin)}ms.png`), Buffer.from(data, 'base64'))
    }
  }
  console.log('first background', JSON.stringify({ theme, preContent, codeMs: Math.round(code) }))
  if (hold) {
    assert.ok(preContent.length, 'captured at least one frame before the review')
    assert.ok(preContent.every(rgb => rgb.every(channel => channel === color)), `${theme} pre-content colors: ${JSON.stringify(preContent)}`)
  }
}
