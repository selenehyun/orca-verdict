// What an HTML preview did not load, chosen on the real screen: one file, one kind, one site, all, a site that is always allowed, and taking that back.
// The page, its sites and the worker's answers are invented: src/libraries.test.ts has what the worker keeps and lets.
import assert from 'node:assert/strict'
import { stage } from './html-modules-scene.mjs'

const FONTS = 'https://fonts.googleapis.com/css2?family=Acme+Mono', FONT = 'https://fonts.gstatic.com/s/acmemono/v1/a.woff2'
const PICTURES = ['logo.svg', 'board/cover.svg', 'team/one.svg', 'team/two.svg', 'team/three.svg'].map((x) => `https://pictures.example/${x}`)
const site = (address, type, of) => [address, { name: new URL(address).host, not: 'site', type, ...of }]
const picture = (address, color, [w, h] = [36, 36]) => site(address, 'image/svg+xml', { text: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="8" fill="${color}"/></svg>` })
/** A tenth of a second without a sound. */
const wav = Buffer.concat([Buffer.from('RIFF$\u0003\0\0WAVEfmt ', 'latin1'), Buffer.from([16, 0, 0, 0, 1, 0, 1, 0, 64, 31, 0, 0, 64, 31, 0, 0, 1, 0, 8, 0]), Buffer.from('data \u0003\0\0', 'latin1'), Buffer.alloc(800, 128)])
const SITES = Object.fromEntries([
  picture(PICTURES[0], '#1f6feb'), picture(PICTURES[1], '#a5d6ff', [320, 60]), picture(PICTURES[2], '#8250df'), picture(PICTURES[3], '#1a7f37'), picture(PICTURES[4], '#bf8700'),
  site('https://cdn.example/board.css', 'text/css', { text: 'main { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 12px } section { padding: 12px; background: #fff; border: 1px solid #d1d9e0; border-radius: 8px }' }),
  site('https://cdn.example/board.js', 'text/javascript', { text: `log('board')` }),
  site('https://chat.example/chat.js', 'text/javascript', { text: `log('chat')` }),
  [FONTS, { name: 'fonts.googleapis.com, fonts.gstatic.com', not: 'site', type: 'text/css', text: `@font-face { font-family: 'Acme Mono'; src: url(${FONT}) }` }],
  site(FONT, 'font/woff2', { text: 'a font' }),
  site('https://media.example/tour.webm', 'video/webm', { make: '__clip' }),
  site('https://media.example/ping.wav', 'audio/wav', { base64: wav.toString('base64') }),
  ['https://esm.sh/acme-scale@1.0.3', { name: 'acme-scale', version: '1.0.3', not: 'little', text: `log('scale')` }],
  picture('https://new.example/badge.svg', '#cf222e'),
  ['https://192.168.0.10/team.png', { not: 'local' }]
])
const PAGE = `<!doctype html>
<title>Team board</title>
<script>window.said = []; window.log = (what) => { said.push(what); parent.postMessage({ said }, '*') }</script>
<link rel="stylesheet" href="${FONTS}"><link rel="stylesheet" href="https://cdn.example/board.css"><script src="https://cdn.example/board.js"></script><script src="https://chat.example/chat.js"></script>
<style>body { margin: 0; padding: 20px; font: 14px/1.5 'Acme Mono', system-ui, sans-serif; color: #1f2328; background: #f6f8fa } header { display: flex; gap: 10px; align-items: center } h1 { margin: 0; font-size: 18px } img { vertical-align: middle } video { width: 160px }</style>
<header><img src="${PICTURES[0]}" alt=""><h1>Team board</h1></header>
<p><img src="${PICTURES[1]}" alt=""></p>
<main><section>${PICTURES.slice(2).map((x) => `<img src="${x}" alt="">`).join(' ')}</section><section><video muted controls src="https://media.example/tour.webm" onloadeddata="log('video ' + videoWidth)"></video><audio src="https://media.example/ping.wav" preload="auto" onloadeddata="log('sound ' + duration)"></audio></section></main>
<img src="https://192.168.0.10/team.png" alt=""><img src="old/plan.png" alt="">
<script type="module" src="https://esm.sh/acme-scale@1.0.3"></script>
<script>log('parsed')</script>`
/** In the page: a short film of one color, as no film is in the repository. */
const clip = () => {
  let made
  window.__clip = () => made ??= new Promise((go) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 160, height: 90 }), draw = canvas.getContext('2d'), film = new MediaRecorder(canvas.captureStream(20), { mimeType: 'video/webm' })
    const timer = setInterval(() => { draw.fillStyle = '#0969da'; draw.fillRect(0, 0, 160, 90) }, 30)
    film.ondataavailable = ({ data }) => {
      clearInterval(timer)
      const read = new FileReader()
      read.onload = () => go(read.result.slice(read.result.indexOf(',') + 1))
      read.readAsDataURL(data)
    }
    film.start()
    setTimeout(() => film.stop(), 400)
  })
}

export async function scene(o) {
  const { ev, cdp, key, sleep, logs } = o
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${clip})()` })
  const { shot, wait, query, press, rows, commit, page, preview } = await stage(o, 'html-sites', { 'design/board.html': PAGE }, SITES)
  const at = (name) => `[data-anchor="${name}"]`
  /** What the person let load since the last question. */
  const let_ = async () => {
    const all = await ev('window.__asked.splice(0)')
    return all.filter((x) => x.endsWith(' of its site')).map((x) => x.slice(0, -12)).toSorted()
  }
  const kept = () => ev(`JSON.parse(localStorage.getItem('allowed'))`)
  /** The sites and packages that wait, by the name of their button. */
  const waits = () => ev(`[...document.querySelectorAll('[data-anchor^="page.load:"]')].map((x) => x.dataset.anchor.slice(10)).filter((x) => !x.endsWith(':more'))`)
  const focused = () => ev('document.activeElement.dataset.anchor')
  const idle = () => wait(`!document.querySelector('.file-preview [aria-busy="true"]') && !document.querySelector('.file-preview button:disabled')`)
  /** The rows of a button's menu, or the one with `text`, pressed. */
  const menu = async (button, text) => {
    await press(at(`${button}:more`))
    const items = await wait(`document.querySelector('.gh-merge-menu:popover-open') && [...document.querySelectorAll('.gh-merge-menu [role="menuitem"]')].map((x) => x.innerText)`)
    if (!text) return items
    const i = items.findIndex((x) => x.startsWith(text))
    assert.notEqual(i, -1, `${text} is in ${items}`)
    await press(`.gh-merge-menu [role="menuitem"]:nth-child(${i + 1})`)
  }
  const fits = async () => assert.equal(await ev('document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".page-out")].every((x) => x.scrollWidth <= x.clientWidth)'), true, 'nothing is wider than its place')

  // Allowed at another time, by a page this one is not: it is in the list, to be taken back.
  await wait(query('.file .view-lines'))
  await ev(`localStorage.setItem('allowed', '{"sites":["old.example"],"versions":[]}')`)
  await preview()
  await wait(`window.__said.includes('parsed') && ${query('.page-out')}`)
  assert.deepEqual(await let_(), [], 'nothing is loaded before the person says so')
  assert.deepEqual(await waits(), ['fonts.googleapis.com, fonts.gstatic.com', 'cdn.example', 'pictures.example', 'media.example', 'chat.example', 'acme-scale 1.0.3'])
  await ev(`${query('.file')}.scrollIntoView()`)
  await sleep(300)
  await fits()
  await shot('list')

  assert.equal(await ev(`document.querySelector('.page-in').innerText`), '이 저장소에서 항상 허용한 다른 항목 1개')
  // One file. Its neighbours still wait.
  await press(at('page.fold:site:pictures.example'))
  assert.deepEqual(await menu('page.load:pictures.example'), ['불러오고 항상 허용\n이 저장소의 미리보기에서 pictures.example의 파일을 다음부터 묻지 않고 불러와요. 이 컴퓨터에만 저장돼요.'])
  await sleep(300)
  await fits()
  assert.equal(await ev(`(() => { const right = (x) => document.querySelector(x).getBoundingClientRect().right; return innerWidth < 400 || Math.abs(right('.gh-merge-menu') - right('.gh-merge-toggle[aria-expanded="true"]')) < 2 })()`), true, 'the menu is at its button')
  await shot('files')
  await key('Escape', 'Escape')
  await wait(`!${query('.gh-merge-menu')}`)
  assert.equal(await focused(), 'page.load:pictures.example:more')
  await press(at(`page.file:${PICTURES[0]}`))
  await wait(`!${query(at(`page.file:${PICTURES[0]}`))}`)
  await idle()
  assert.deepEqual(await let_(), [PICTURES[0]])
  await wait(`document.activeElement.dataset.anchor === 'page.file:${PICTURES[1]}'`) // the next one has its place
  assert.equal((await rows()).filter(([x]) => x.endsWith('.svg')).length, 4)

  // One kind, whatever its site is, with the keyboard.
  const kinds = await menu('page.loadAll')
  await sleep(300)
  await shot('kinds')
  assert.deepEqual(kinds, ['그림 4개 불러오기', '스타일시트 2개 불러오기', '스크립트 2개 불러오기', '모듈 1개 불러오기', '영상 1개 불러오기', '소리 1개 불러오기', '모두 불러오고 항상 허용\n이 저장소의 미리보기에서 지금 목록에 있는 사이트 6개의 파일을 다음부터 묻지 않고 불러와요. npm 패키지는 포함하지 않아요. 이 컴퓨터에만 저장돼요.'])
  await key('ArrowUp', 'ArrowUp')
  assert.match(await ev('document.activeElement.innerText'), /^모두/)
  await key('ArrowDown', 'ArrowDown')
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await wait(`!${query(at('page.load:pictures.example'))}`)
  await idle()
  assert.deepEqual(await let_(), PICTURES.slice(1).toSorted())
  assert.deepEqual(await waits(), ['fonts.googleapis.com, fonts.gstatic.com', 'cdn.example', 'media.example', 'chat.example', 'acme-scale 1.0.3'])
  await wait(`document.activeElement.dataset.anchor === 'page.loadAll'`)

  // One site: its film and its sound play in the page.
  await press(at('page.load:media.example'))
  await wait(`window.__said.includes('video 160') && window.__said.includes('sound 0.1')`)
  await idle()
  assert.deepEqual(await let_(), ['https://media.example/ping.wav', 'https://media.example/tour.webm'])
  assert.deepEqual(await kept(), { sites: ['old.example'], versions: [] }, 'loading allows nothing for later')

  // The choice cannot be kept: nothing is loaded by it, it says so, and the button can be pressed again.
  await ev('window.__full = true')
  await menu('page.load:cdn.example', '불러오고 항상 허용')
  await wait(query('.page-trouble'))
  await idle()
  assert.deepEqual([await let_(), await focused()], [[], 'page.load:cdn.example'])
  await ev('window.__full = false')

  // One site, for good.
  await menu('page.load:cdn.example', '불러오고 항상 허용')
  await wait(`window.__said.includes('board')`)
  await idle()
  assert.equal(await ev(`!!${query('.page-trouble')}`), false)
  assert.deepEqual(await let_(), ['https://cdn.example/board.css', 'https://cdn.example/board.js'])
  assert.deepEqual(await kept(), { sites: ['old.example', 'cdn.example'], versions: [] })
  // All sites of the list, for good. A package is not a site: it still waits.
  await menu('page.loadAll', '모두 불러오고 항상 허용')
  await wait(`!${query(at('page.load:fonts.googleapis.com, fonts.gstatic.com'))}`)
  await idle()
  assert.deepEqual(await kept(), { sites: ['old.example', 'cdn.example', 'fonts.googleapis.com', 'fonts.gstatic.com', 'chat.example'], versions: [] })
  assert.deepEqual(await waits(), ['acme-scale 1.0.3'])

  // A newer commit names one more site: that one is asked for, and the others are not.
  await let_()
  await commit('d', PAGE.replace('<title>Team', '<title>New team').replace('</header>', '<img src="https://new.example/badge.svg" alt=""></header>'))
  await idle()
  assert.deepEqual(await waits(), ['new.example', 'acme-scale 1.0.3'])
  assert.ok(!(await let_()).includes('https://new.example/badge.svg'))
  // All that waits, once.
  await press(at('page.loadAll'))
  await wait(`window.__said.includes('scale')`)
  await idle()
  assert.deepEqual([await let_(), await waits()], [['https://new.example/badge.svg'], []])
  assert.deepEqual((await kept()).sites.includes('new.example'), false)

  // After a restart, what is always allowed loads by itself, and is in the list with the way back.
  await ev('orca.storage.set("pages.sites", {})')
  await cdp('Page.reload')
  await sleep(300)
  await preview()
  await wait(`window.__said.includes('board') && ${query('.page-out')}`)
  await idle()
  assert.deepEqual(await let_(), ['https://cdn.example/board.css', 'https://cdn.example/board.js', 'https://chat.example/chat.js', FONTS, FONT].toSorted())
  await press(at('page.fold:in'))
  await ev(`${query('.page-in')}.scrollIntoView({ block: 'center' })`)
  await sleep(300)
  await fits()
  await shot('kept')
  const taken = () => ev(`[...document.querySelectorAll('[data-anchor^="page.takeBack:"]')].map((x) => x.dataset.anchor.slice(14))`)
  assert.deepEqual(await taken(), ['fonts.googleapis.com, fonts.gstatic.com', 'cdn.example', 'chat.example', 'acme-scale 1.0.3', 'old.example'])
  // Taken back: the page is made again without it, and it is asked for as before.
  await press(at('page.takeBack:cdn.example'))
  await wait(query(at('page.load:cdn.example')))
  await idle()
  assert.ok(!(await page()).includes("log('board')") && !(await page()).includes('grid-template-columns'))
  await wait(`document.activeElement.dataset.anchor === 'page.takeBack:chat.example'`)
  await press(at('page.takeBack:old.example'))
  await wait(`!${query(at('page.takeBack:old.example'))}`)
  await idle()
  await press(at('page.takeBack:acme-scale 1.0.3'))
  await wait(query(at('page.load:acme-scale 1.0.3')))
  await idle()
  assert.deepEqual(await kept(), { sites: ['fonts.googleapis.com', 'fonts.gstatic.com', 'chat.example'], versions: [] })
  assert.deepEqual(await taken(), ['fonts.googleapis.com, fonts.gstatic.com', 'chat.example'])
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS html-sites')
}
