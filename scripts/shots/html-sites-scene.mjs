// What an HTML preview did not load, chosen on the real screen: one file, one kind, one site, all, a site that is always allowed, and taking that back.
// The page, its sites and the worker's answers are invented: src/libraries.test.ts has what the worker keeps and lets.
import assert from 'node:assert/strict'
import { stage } from './html-modules-scene.mjs'

const FONTS = 'https://fonts.googleapis.com/css2?family=Acme+Mono', FONT = 'https://fonts.gstatic.com/s/acmemono/v1/a.woff2'
const BOARD = 'https://cdn.example/board.js', CHAT = 'https://chat.example/chat.js'
const REJECTED = 'https://widget.example/widget.js', EXTRA = 'https://details.example/details.js'
const PICTURES = ['logo.svg', 'board/cover.svg', 'team/one.svg', 'team/two.svg', 'team/three.svg'].map((x) => `https://pictures.example/${x}`)
const site = (address, type, of) => [address, { name: new URL(address).host, not: 'site', type, ...of }]
const picture = (address, color, [w, h] = [36, 36]) => site(address, 'image/svg+xml', { text: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="8" fill="${color}"/></svg>` })
/** A tenth of a second without a sound. */
const wav = Buffer.concat([Buffer.from('RIFF$\u0003\0\0WAVEfmt ', 'latin1'), Buffer.from([16, 0, 0, 0, 1, 0, 1, 0, 64, 31, 0, 0, 64, 31, 0, 0, 1, 0, 8, 0]), Buffer.from('data \u0003\0\0', 'latin1'), Buffer.alloc(800, 128)])
// A 160×90 blue clip, captured once so the buffered range is fixed.
const tour =
  'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAAQ6EU2bdLlNu4tTq4QVSalmU6yBbk27i1OrhBZU' +
  'rmtTrIGTTbuLU6uEH0O2dVOsgdRNu4xTq4QcU7trU6yCBCjsrgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAVSalmoCrXsYMPQkBEiYREldAATYCGQ2hyb21lV0GGQ2hyb21lFlSua7yuuteBAXPFh8p1Evgf52CDgQFV7oEBhoVW' +
  'X1ZQOOCdsIGguoFaU8CBAVWwkFWxgQFVuYECVbqBDVW7gQEfQ7Z1AQAAAAAAA0jngQCgQJ2h2IEAAABQBgCdASqgAFoAAAcIhYWI' +
  'mYSIASQQE61QH8Af0BA2VLUnPXoy8Rz16MvEc9ejLxHPXoy8Rz16MvEcoAD++2iX/9USwyjhT/6om//j+Uztum/8eeB1ocCmvu6B' +
  'AaW5UAUAnQEqoABaAABHCIWFiJmEiAICAAYoDwh1VJruIdVSa7iHVUmu4h1VJruIdVSa7iG8AP7/uoMAoLuhmIEATgARAgAAEAkg' +
  'AMAAwsF/oABEBAgAAHWhm6aZ7oEBpZQRAgABEBgAGAAYWC/0AAiAgQAAAPuBAKC7oZiBAJQAEQIAABAJIADAAMLBf6AARAQIAAB1' +
  'oZumme6BAaWUEQIAARAQABgAGFgv9AAIgIEAAAD7gU6gu6GYgQD1ABECAAAQCSAAwADCwX+gAEQECAAAdaGbppnugQGllBECAAEQ' +
  'CSAAwADCwX+gAEQECAAA+4GUoLuhmIEBjgARAgAAEAkgAMAAwsF/oABEBAgAAHWhm6aZ7oEBpZQRAgABEAkgAMAAwsF/oABEBAgA' +
  'APuB9aC8oZiBAiQAEQIAABAJIADAAMLBf6AARAQIAAB1oZumme6BAaWUEQIAARAJIADAAMLBf6AARAQIAAD7ggGOoLyhmIEClgAR' +
  'AgAAEAkgAMAAwsF/oABEBAgAAHWhm6aZ7oEBpZQRAgABEAkgAMAAwsF/oABEBAgAAPuCAiSgu6GYgQLbABECAAAQCSCjAAMLBf6A' +
  'ARAQIAAAdaGappjugQGlk/EBAAEQEBRgAGFgv9AAIgIEAAD7ggKWoLyhmIEDUAARAgAAEAkgAMAAwsF/oABEBAgAAHWhm6aZ7oEB' +
  'pZQRAgABEAkgAMAAwsF/oABEBAgAAPuCAtugvKGYgQOCABECAAAQCSAAwADCwX+gAEQECAAAdaGbppnugQGllBECAAEQCSAAwADC' +
  'wX+gAEQECAAA+4IDUKC8oZiBA/cAEQIAABAJIADAAMLBf6AARAQIAAB1oZumme6BAaWUEQIAARAJIADAAMLBf6AARAQIAAD7ggOC' +
  'oLyhmIEErgARAgAAEAkgAMAAwsF/oABEBAgAAHWhm6aZ7oEBpZQRAgABEAkgAMAAwsF/oABEBAgAAPuCA/ccU7trjbuLs4EAt4b3' +
  'gQHxgdQ='
const SITES = Object.fromEntries([
  picture(PICTURES[0], '#1f6feb'), picture(PICTURES[1], '#a5d6ff', [320, 60]), picture(PICTURES[2], '#8250df'), picture(PICTURES[3], '#1a7f37'), picture(PICTURES[4], '#bf8700'),
  site('https://cdn.example/board.css', 'text/css', { text: 'main { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 12px } section { padding: 12px; background: #fff; border: 1px solid #d1d9e0; border-radius: 8px }' }),
  site('https://cdn.example/sans', 'font/woff2', { text: 'a font without an ending' }),
  site(BOARD, 'text/javascript', { text: `log('board')` }),
  site(CHAT, 'text/javascript', { via: ['chat.example', 'middle.example', 'end.example'], text: `log('chat')` }),
  site(REJECTED, 'text/javascript', { text: `log('widget')` }),
  site(EXTRA, 'text/javascript', { text: `log('details')` }),
  [FONTS, { name: 'fonts.googleapis.com, fonts.gstatic.com', not: 'site', type: 'text/css', text: `@font-face { font-family: 'Acme Mono'; src: url(${FONT}) }` }],
  site(FONT, 'font/woff2', { text: 'a font' }),
  site('https://media.example/tour.webm', 'video/webm', { base64: tour }),
  site('https://media.example/ping.wav', 'audio/wav', { base64: wav.toString('base64') }),
  ['https://esm.sh/acme-scale@1.0.3', { name: 'acme-scale', version: '1.0.3', not: 'little', text: `log('scale')` }],
  picture('https://new.example/badge.svg', '#cf222e'),
  ['https://192.168.0.10/team.png', { not: 'local' }]
])
// Show native controls when the fixed clip has buffered, so their loading animation does not depend on the replay speed.
const PAGE = `<!doctype html>
<title>Team board</title>
<script>window.said = []; window.log = (what) => { said.push(what); parent.postMessage({ said }, '*') }</script>
<link rel="stylesheet" href="${FONTS}"><link rel="stylesheet" href="https://cdn.example/board.css"><script src="https://cdn.example/board.js"></script><script src="https://chat.example/chat.js"></script>
<style>@font-face { font-family: 'Acme Sans'; src: url(https://cdn.example/sans) } body { margin: 0; padding: 20px; font: 14px/1.5 'Acme Mono', system-ui, sans-serif; color: #1f2328; background: #f6f8fa } header { display: flex; gap: 10px; align-items: center } h1 { margin: 0; font-size: 18px } img { vertical-align: middle } video { width: 160px }</style>
<header><img src="${PICTURES[0]}" alt=""><h1>Team board</h1></header>
<p><img src="${PICTURES[1]}" alt=""></p>
<main><section>${PICTURES.slice(2).map((x) => `<img src="${x}" alt="">`).join(' ')}</section><section><video muted width="160" height="90" src="https://media.example/tour.webm" oncanplaythrough="this.controls = true; log('video ' + videoWidth)"></video><audio src="https://media.example/ping.wav" preload="auto" onloadeddata="log('sound ' + duration)"></audio></section></main>
<img src="https://192.168.0.10/team.png" alt=""><img src="old/plan.png" alt="">
<script type="module" src="https://esm.sh/acme-scale@1.0.3"></script>
<script>log('parsed'); const ready = () => document.fonts.ready.then(() => log('paint ready')); if (document.readyState === 'complete') ready(); else addEventListener('load', ready)</script>`

/** The recorder's parent page cannot see an opaque frame's fonts and media loading. */
function waitForFrames() {
  const waiting = new Map()
  const seen = new WeakSet()
  new MutationObserver(() => {
    for (const [frame, done] of waiting) if (!frame.isConnected) { waiting.delete(frame); done() }
    for (const frame of document.querySelectorAll('.page-frames iframe')) {
      if (seen.has(frame) || !frame.srcdoc.includes('paint ready')) continue
      seen.add(frame)
      void window.__trace?.outside?.(new Promise((done) => waiting.set(frame, done)))
    }
  }).observe(document, { childList: true, subtree: true })
  addEventListener('message', ({ source, data }) => {
    if (!Array.isArray(data?.said)) return
    for (const [frame, done] of waiting) {
      if (frame.contentWindow !== source || !data.said.includes('paint ready')) continue
      if (frame.srcdoc.includes('data:video/webm;') && !data.said.includes('video 160')) continue
      if (frame.srcdoc.includes('data:audio/wav;') && !data.said.includes('sound 0.1')) continue
      waiting.delete(frame)
      done()
    }
  })
}
export async function scene(o) {
  const { ev, cdp, key, sleep, logs } = o
  if (process.env.TRACE) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${waitForFrames})()` })
  const { shot, wait, query, press, rows, commit, page, preview } = await stage(o, 'html-sites', { 'design/board.html': PAGE }, SITES)
  const at = (name) => `[data-anchor="${name}"]`
  const frame = query('.page-frames iframe')
  const parsed = `window.__speaking === ${frame}?.contentWindow && window.__said.includes('parsed')`
  /** What the person let load since the last question. */
  const let_ = async () => {
    const all = await ev('window.__asked.splice(0)')
    return all.filter((x) => x.endsWith(' of its site')).map((x) => x.slice(0, -12)).toSorted()
  }
  const kept = async () => { const { sites, versions } = await ev(`JSON.parse(localStorage.getItem('allowed'))`); return { sites, versions } }
  const told = () => ev(`document.querySelector('.page-told')?.innerText`)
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
  await ev(`window.__unknown = true; localStorage.setItem('allowed', '{"loads":[],"sites":["old.example"],"versions":[]}')`)
  await preview()
  await wait(`window.__said.includes('parsed') && ${query('.page-out')}`)
  assert.deepEqual(await let_(), [], 'nothing is loaded before the person says so')
  assert.deepEqual(await waits(), ['fonts.googleapis.com, fonts.gstatic.com', 'cdn.example', 'pictures.example', 'media.example', 'chat.example', 'acme-scale 1.0.3'])
  // The worker can't say yet which repository this is: nothing can be allowed for it, and nothing that is stored counts.
  assert.deepEqual(await ev(`[document.querySelectorAll('[data-anchor$=":more"]').length, !!document.querySelector('.page-in')]`), [1, false])
  assert.ok(!(await menu('page.loadAll')).some((x) => x.includes('항상')))
  await key('Escape', 'Escape')
  await wait(`!${query('.gh-merge-menu')}`)
  await ev('window.__unknown = false; window.__tell()')
  await wait(query('.page-in'))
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
  assert.equal(await ev(`(() => { const right = (x) => document.querySelector(x).getBoundingClientRect().right; return innerWidth < 400 || Math.abs(right('.gh-merge-menu') - right('.page-out [aria-haspopup][aria-expanded="true"]')) < 2 })()`), true, 'the menu is at its button')
  await shot('files')
  assert.ok(await ev(`(() => { const list = document.querySelector('.page-out > ul'); return list.offsetHeight <= 280 && list.scrollHeight > list.offsetHeight })()`), 'a long list scrolls, so the page stays near')
  await key('Escape', 'Escape')
  await wait(`!${query('.gh-merge-menu')}`)
  assert.equal(await focused(), 'page.load:pictures.example:more')
  // Tab goes on from its button, as without a menu.
  await menu('page.load:pictures.example')
  await key('Tab', 'Tab')
  await wait(`!${query('.gh-merge-menu')}`)
  assert.equal(await focused(), `page.file:${PICTURES[0]}`)
  await press(at(`page.file:${PICTURES[0]}`))
  await wait(`!${query(at(`page.file:${PICTURES[0]}`))}`)
  await idle()
  assert.deepEqual([await let_(), await told()], [[PICTURES[0]], '불러온 항목: pictures.example'])
  await wait(`document.activeElement.dataset.anchor === 'page.file:${PICTURES[1]}'`) // the next one has its place
  assert.equal((await rows()).filter(([x]) => x.endsWith('.svg')).length, 4)

  // One kind, whatever its site is, with the keyboard.
  const kinds = await menu('page.loadAll')
  await sleep(300)
  await shot('kinds')
  assert.deepEqual(kinds, ['이미지 4개 불러오기', '스타일시트 2개 불러오기', '폰트 1개 불러오기', '스크립트 2개 불러오기', '모듈 1개 불러오기', '영상 1개 불러오기', '소리 1개 불러오기', '모두 불러오고 항상 허용\n이 저장소의 미리보기에서 지금 목록에 있는 사이트 6개의 파일을 다음부터 묻지 않고 불러와요. npm 패키지는 포함하지 않아요. 이 컴퓨터에만 저장돼요.'])
  // In a low window all of it can still be reached. In a narrow one the header leaves no room for the page then.
  const [w, h] = await ev('[innerWidth, innerHeight]')
  if (w > 400) {
    await key('Escape', 'Escape')
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 360, deviceScaleFactor: 1, mobile: false })
    await menu('page.loadAll')
    await sleep(300)
    assert.deepEqual(await ev(`(() => { const menu = document.querySelector('.gh-merge-menu'), { top, bottom } = menu.getBoundingClientRect(); return [top >= 0 && bottom <= innerHeight, menu.scrollHeight > menu.clientHeight] })()`), [true, true])
    await key('Escape', 'Escape')
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
    await wait(`!${query('.gh-merge-menu')} && innerHeight === ${h}`)
    await menu('page.loadAll')
  }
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
  for (const [trouble, says] of [['full', '항상 허용 목록이 가득 차서 바뀐 것이 없어요. 먼저 다른 항목의 허용을 취소하세요.'], ['error', '선택을 저장하지 못해서 바뀐 것이 없어요. 다시 시도하세요.']]) {
    await ev(`window.__trouble = '${trouble}'`)
    await menu('page.load:cdn.example', '불러오고 항상 허용')
    await wait(`${query('.page-told[role="alert"]')}?.innerText === '${says}'`)
    await idle()
    assert.deepEqual([await let_(), await focused()], [[], 'page.load:cdn.example'])
  }
  // Loaded once, and not kept: it is there, and the row says what holds.
  await press(at('page.load:chat.example'))
  await wait(`window.__said.includes('chat')`)
  await idle()
  assert.deepEqual([await let_(), await told()], [['https://chat.example/chat.js'], '불러온 항목: chat.example · 선택을 저장하지 못해서 다음에 이 페이지를 열면 다시 물어요.'])
  await ev(`window.__trouble = ''`)

  // One site, for good.
  await menu('page.load:cdn.example', '불러오고 항상 허용')
  await wait(`window.__said.includes('board')`)
  await idle()
  assert.equal(await ev(`!!${query('.page-told[role="alert"]')}`), false)
  assert.deepEqual(await let_(), ['https://cdn.example/board.css', 'https://cdn.example/board.js', 'https://cdn.example/sans'])
  assert.deepEqual(await kept(), { sites: ['old.example', 'cdn.example'], versions: [] })
  // The row of Google's fonts names both hosts it would store.
  assert.deepEqual(await menu('page.load:fonts.googleapis.com, fonts.gstatic.com'), ['불러오고 항상 허용\n이 저장소의 미리보기에서 fonts.googleapis.com, fonts.gstatic.com의 파일을 다음부터 묻지 않고 불러와요. 이 컴퓨터에만 저장돼요.'])
  await sleep(300)
  await fits()
  await shot('fonts')
  await key('Escape', 'Escape')
  await wait(`!${query('.gh-merge-menu')}`)
  // All sites of the list, for good. A package is not a site: it still waits.
  await menu('page.loadAll', '모두 불러오고 항상 허용')
  await wait(`!${query(at('page.load:fonts.googleapis.com, fonts.gstatic.com'))}`)
  await idle()
  assert.deepEqual(await kept(), { sites: ['old.example', 'cdn.example', 'fonts.googleapis.com', 'fonts.gstatic.com'], versions: [] })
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
  await ev(`{ const now = JSON.parse(localStorage.getItem('allowed')); localStorage.setItem('allowed', JSON.stringify({ ...now, loads: [], sites: [...now.sites, 'chat.example'] })) }`)
  await cdp('Page.reload')
  await sleep(300)
  await preview()
  await wait(`window.__said.includes('board') && ${query('.page-out')}`)
  await idle()
  assert.deepEqual(await let_(), ['https://cdn.example/board.css', 'https://cdn.example/board.js', 'https://cdn.example/sans', 'https://chat.example/chat.js', FONTS, FONT].toSorted())
  await press(at('page.fold:in'))
  await ev(`${query('.page-in')}.scrollIntoView({ block: 'center' })`)
  await sleep(300)
  await fits()
  await shot('kept')
  const taken = () => ev(`[...document.querySelectorAll('[data-anchor^="page.takeBack:"]')].map((x) => x.dataset.anchor.slice(14))`)
  assert.deepEqual(await taken(), ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.example', 'chat.example', 'acme-scale@1.0.3', 'old.example'])
  // Taken back: the page is made again without it, and it is asked for as before.
  await press(at('page.takeBack:cdn.example'))
  await wait(query(at('page.load:cdn.example')))
  await idle()
  assert.ok(!(await page()).includes("log('board')") && !(await page()).includes('grid-template-columns'))
  await wait(`document.activeElement.dataset.anchor === 'page.takeBack:chat.example'`)
  await ev(`window.__was = ${frame}`)
  await press(at('page.takeBack:old.example'))
  await wait(`!${query(at('page.takeBack:old.example'))}`)
  await idle()
  assert.equal(await ev(`window.__was === ${frame}`), true, 'the page did not use this permission')
  await press(at('page.takeBack:acme-scale@1.0.3'))
  await wait(query(at('page.load:acme-scale 1.0.3')))
  await idle()
  assert.deepEqual(await kept(), { sites: ['fonts.googleapis.com', 'fonts.gstatic.com', 'chat.example'], versions: [] })
  assert.deepEqual(await taken(), ['fonts.googleapis.com', 'fonts.gstatic.com', 'chat.example'])
  // Google's two hosts are two: the font waits by itself, its style sheet stays.
  await press(at('page.takeBack:fonts.gstatic.com'))
  await wait(query(at('page.load:fonts.gstatic.com')))
  await idle()
  assert.ok((await page()).includes('Acme Mono') && !(await page()).includes('data:font/woff2'))
  assert.deepEqual(await taken(), ['fonts.googleapis.com', 'chat.example'])
  // Taken back in another tab: what came by it leaves this page too, what was loaded once does not.
  await press(at('page.load:fonts.gstatic.com'))
  await wait(`!${query(at('page.load:fonts.gstatic.com'))}`)
  await idle()
  await wait(`${parsed} && ${frame}.srcdoc.includes('data:font/woff2')`)
  await ev(`{
    window.__was = ${frame}
    const now = JSON.parse(localStorage.getItem('allowed'))
    localStorage.setItem('allowed', JSON.stringify({ ...now, sites: [...now.sites, 'fonts.gstatic.com'] }))
    window.__tell()
  }`)
  await wait(query(at('page.takeBack:fonts.gstatic.com')))
  await ev(`{
    const now = JSON.parse(localStorage.getItem('allowed'))
    localStorage.setItem('allowed', JSON.stringify({ ...now, sites: now.sites.filter((x) => x !== 'fonts.gstatic.com') }))
    window.__tell('fonts.gstatic.com')
  }`)
  await wait(`!${query(at('page.takeBack:fonts.gstatic.com'))}`)
  assert.equal(await ev(`window.__was === ${frame}`), true, 'the file loaded once does not depend on the site permission')
  // Keep the replacement waiting. The old page must lose its browsing context as soon as the stop is read.
  await press(at('screens.wide:design/board.html'))
  await wait(query('.page-wide iframe'))
  await ev(`{
    window.__was.focus()
    window.__hold = new Promise((go) => { window.__go = go })
    const now = JSON.parse(localStorage.getItem('allowed'))
    localStorage.setItem('allowed', JSON.stringify({ ...now, sites: ['fonts.googleapis.com'] }))
    window.__tell('chat.example')
  }`)
  await wait('!!window.__holding')
  await shot('taking-back')
  assert.deepEqual(await ev(`[window.__was.isConnected, window.__was.contentWindow === null, !!${query('.page-wide .page-frames [role="status"]')}, document.activeElement.dataset.anchor]`),
    [false, true, true, 'wide.close'], 'the frame cannot run scripts while the replacement waits')
  await ev('window.__hold = window.__holding = undefined; window.__go()')
  await wait(query(at('page.load:chat.example')))
  await wait(parsed)
  assert.ok(!(await ev('window.__said')).includes('chat') && (await page()).includes('data:font/woff2'))
  await press(at('wide.close'))
  // It came by way of another site: when that one is taken back, it is asked for again.
  const allow = (sites) => ev(`{ window.__said = []; window.__asked = []; localStorage.setItem('allowed', JSON.stringify({ loads: [], versions: [], sites: ${JSON.stringify(sites)} })); window.__tell() }`)
  await allow(['fonts.googleapis.com', 'chat.example', 'middle.example'])
  await wait(`window.__said.includes('chat')`)
  await allow(['fonts.googleapis.com', 'chat.example'])
  await wait(`window.__asked.includes('https://chat.example/chat.js of its site')`) // the page is the same one, so it runs on
  // Told of a change, and what is stored can't be read: nothing is always allowed any more.
  await ev(`{ window.__said = []; window.__unread = true; window.__tell() }`)
  await wait(query(at('page.load:chat.example')))
  await wait(parsed)
  assert.ok(!(await ev('window.__said')).includes('chat') && !(await page()).includes('Acme Mono\';'))
  // The repository is not known: a package loads, and it says that it asks again.
  await ev(`{ window.__unread = false; window.__unknown = true }`)
  await press(at('page.load:acme-scale 1.0.3'))
  await wait(`window.__said.includes('scale')`)
  await idle()
  assert.equal(await told(), '불러온 항목: acme-scale 1.0.3 · 선택을 저장하지 못해서 다음에 이 페이지를 열면 다시 물어요.')
  // A choice is on its way when a newer commit comes: it ends with the old one, as Orca ends a request by its signal.
  await ev(`{ window.__unknown = false; window.__tell(); const { request } = orca.plugin; orca.plugin.request = (name, input, o) => name !== 'page.allowed' || !o?.signal ? request(name, input, o) : Promise.race([request(name, input, o), new Promise((_, no) => o.signal.addEventListener('abort', () => { window.__ended ||= !!input.takeBack; no(o.signal.reason) }))]) }`)
  await wait(query(at('page.takeBack:chat.example')))
  await idle()
  // It says so, and can be made again.
  const says = (text) => wait(`document.body.innerText.includes(${JSON.stringify(text)})`)
  const again = '리뷰가 바뀌었어요. 다시 눌러 주세요.'
  const warning = `document.querySelector('[data-anchor="bar.message"]')?.textContent.includes(${JSON.stringify(again)})`
  const cut = async (trouble, choice, sha, title, other) => {
    await wait(`!(${warning})`) // of the case before
    await ev(`window.__trouble = '${trouble}'; window.__ended = false`)
    await choice()
    if (other) await ev(`localStorage.setItem('other', '${JSON.stringify({ loads: other.length ? Object.keys(SITES).filter((x) => x.startsWith('https://cdn.example/')) : [], sites: other, versions: [] })}'); window.__other = true`)
    await commit(sha, PAGE.replace('<title>Team', `<title>${title}`))
  }
  const allowed = async (name) => (await kept()).sites.includes(name)
  await cut('held', () => press(at('page.takeBack:chat.example')), 'f', 'Newest team')
  await wait(warning)
  await idle()
  assert.deepEqual([await ev('window.__ended'), await allowed('chat.example')], [true, true])
  assert.ok(await ev(query(at('page.takeBack:chat.example'))))
  await cut('held', () => menu('page.load:cdn.example', '불러오고 항상 허용'), 'e', 'Other team')
  await wait(warning)
  await idle()
  assert.deepEqual([await allowed('cdn.example'), (await waits()).includes('cdn.example')], [false, true])
  // The new commit goes by another list: what that one has says nothing of the one the choice was made in. Nor does a file that was let once.
  const back = async () => {
    await wait(warning)
    await idle()
    await ev('window.__other = false; window.__tell()')
    await wait(query(at('page.takeBack:chat.example')))
    await idle()
  }
  await cut('held', () => press(at('page.takeBack:chat.example')), 'b', 'Own team', [])
  await back()
  assert.equal(await allowed('chat.example'), true)
  await cut('held', () => menu('page.load:cdn.example', '불러오고 항상 허용'), 'a', 'Our team', ['cdn.example'])
  await back()
  assert.equal(await allowed('cdn.example'), false)
  // It was stored already when the commit came: that is what is said, and what holds.
  await cut('late', () => press(at('page.takeBack:chat.example')), 'd', 'Late team')
  await says('허용을 취소했어요: chat.example')
  await idle()
  assert.deepEqual([await allowed('chat.example'), (await waits()).includes('chat.example')], [false, true])
  await cut('late', () => menu('page.load:chat.example', '불러오고 항상 허용'), 'c', 'Last team')
  await wait(`window.__said.includes('chat')`)
  await idle()
  assert.equal(await ev(`document.body.innerText.includes('${again}')`), false)
  // The answer came that it is stored, and only the page is still being made when the commit comes: that is said, whatever the new list has.
  await ev(`{ const { request } = orca.plugin; orca.plugin.request = (name, input, o) => (name === 'page.stop' && !input.page && window.__go?.(), request(name, input, o)) }`)
  /** `now`: the button that the page of the new commit has for the site. */
  const stored = async (choice, sha, title, other, text, now) => {
    await ev('window.__holding = undefined; window.__hold = new Promise((go) => { window.__go = () => { window.__hold = window.__go = undefined; go() } }); 0')
    await cut('', async () => {
      await choice()
      await wait('!!window.__holding')
    }, sha, title, other)
    await says(text)
    await idle()
    await wait(parsed)
    // Together: what was done, and how it stands by the new list.
    assert.deepEqual([await told(), await ev(`['page.load:cdn.example', 'page.takeBack:cdn.example'].filter((x) => document.querySelector('[data-anchor="' + x + '"]'))`), await ev(`window.__said.includes('board')`)], [text, [now], now === 'page.takeBack:cdn.example'])
    assert.equal(await ev(`document.body.innerText.includes('${again}')`), false)
    await ev('window.__other = false; window.__tell()')
    await wait(query(at('page.takeBack:chat.example')))
    await idle()
  }
  await stored(() => menu('page.load:cdn.example', '불러오고 항상 허용'), '1', 'Allowed team', [], '항상 허용했어요: cdn.example', 'page.load:cdn.example')
  assert.equal(await allowed('cdn.example'), true)
  await stored(() => press(at('page.takeBack:cdn.example')), '2', 'Taken team', ['cdn.example'], '허용을 취소했어요: cdn.example', 'page.takeBack:cdn.example')
  assert.equal(await allowed('cdn.example'), false)

  // This preview never read that the site is allowed, though its page has a file by it. Taken back in another tab, the file leaves it.
  await cdp('Page.reload')
  await sleep(300)
  await wait(query('.file .view-lines'))
  await ev(`{
    const doc = JSON.parse(window.__text), read = window.__handlers['page.file']
    doc.files[0].status = 'modified'
    window.__handlers['page.file'] = (input) => input.ref === doc.github.baseSha && input.path === 'design/board.html'
      ? { data: btoa('<title>Earlier board</title><p>Earlier board</p>') } : read(input)
    window.__unlisted = true
    window.__replace(JSON.stringify(doc))
  }`)
  await preview()
  await wait(`window.__said.includes('chat')`)
  await idle()
  const before = query('.page-frames iframe[data-side="base"]'), after = query('.page-frames iframe[data-side="head"]')
  await press(at('page.side:design/board.html'))
  await wait(before)
  await ev(`{
    window.__before = ${before}
    window.__after = ${after}
    window.__hold = new Promise((go) => { window.__go = go })
    const now = JSON.parse(localStorage.getItem('allowed'))
    localStorage.setItem('allowed', JSON.stringify({ ...now, sites: now.sites.filter((x) => x !== 'chat.example') }))
    window.__tell('chat.example')
  }`)
  await wait('!!window.__holding')
  assert.deepEqual(await ev(`[${before} === window.__before, window.__after.contentWindow === null]`), [true, true])
  await ev('window.__hold = window.__holding = undefined; window.__go()')
  await wait(query(at('page.load:chat.example')))
  assert.deepEqual(await ev(`[${before} === window.__before, ${after}.srcdoc.includes("log('chat')")]`), [true, false])

  // A file that fails its integrity check did not become part of the page.
  const draft = `<!doctype html><title>Draft board</title>
<input id="draft">
<script>
window.said = []; window.log = (what) => { said.push(what); parent.postMessage({ said }, '*') }
addEventListener('message', ({ data }) => {
  const input = document.getElementById('draft')
  if (data === 'write draft') input.value = 'Keep this draft'
  if (data === 'write draft' || data === 'read draft') log(data + ': ' + input.value)
})
</script>
<script src="${REJECTED}" integrity="sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="></script>
<script src="${BOARD}"></script><script src="${CHAT}"></script><script src="${EXTRA}"></script>
<script>log('parsed')</script>`
  await cdp('Page.reload')
  await wait(query('.file .view-lines'))
  await ev(`{
    window.__files['design/board.html'] = ${JSON.stringify(draft)}
    localStorage.setItem('allowed', '{"loads":[],"versions":[],"sites":["widget.example","old.example"]}')
  }`)
  await preview()
  await wait(parsed)
  assert.ok((await let_()).includes(REJECTED) && !(await page()).includes("log('widget')"))
  await press(at('page.fold:in'))
  const take = async (host, shown = host) => {
    await ev(`{
      const now = JSON.parse(localStorage.getItem('allowed'))
      localStorage.setItem('allowed', JSON.stringify({ ...now, sites: now.sites.filter((x) => !${JSON.stringify([host, shown])}.includes(x)) }))
      window.__tell(${JSON.stringify(host)})
    }`)
    await wait(`!${query(at(`page.takeBack:${shown}`))}`)
  }
  await wait(query(at('page.takeBack:widget.example')))
  await ev(`window.__was = ${frame}; window.__was.contentWindow.postMessage('write draft', '*')`)
  await wait(`window.__said.includes('write draft: Keep this draft')`)
  await take('widget.example')
  await wait(parsed)
  await ev(`${frame}.contentWindow.postMessage('read draft', '*')`)
  const readDraft = await wait(`window.__said.find((x) => x.startsWith('read draft: '))`)
  assert.deepEqual([await ev(`window.__was === ${frame}`), readDraft], [true, 'read draft: Keep this draft'])

  /** Withholds the first completed reply for this address. It can arrive as the worker's aborted read. */
  const holdReply = (address, aborted = false) => ev(`{
    window.__releaseReply = undefined
    const read = window.__handlers['page.library']
    window.__handlers['page.library'] = async (input) => {
      if (input.address !== ${JSON.stringify(address)}) return read(input)
      window.__handlers['page.library'] = read
      const answer = await read(input)
      await new Promise((go) => { window.__releaseReply = go })
      return ${aborted ? "{ not: 'offline' }" : 'answer'}
    }
  }`)
  // The worker can end a plain Load when the permission taken back belongs to a different site.
  await holdReply(BOARD, true)
  await press(at('page.load:cdn.example'))
  await wait('!!window.__releaseReply')
  await take('old.example')
  await ev('window.__releaseReply()')
  await idle()
  assert.ok((await page()).includes("log('board')"), 'the same plain Load comes through after the worker ends its first read')

  // The old answer already has bytes, but arrives only after the stop has been read.
  await ev(`localStorage.setItem('allowed', JSON.stringify({ ...JSON.parse(localStorage.getItem('allowed')), sites: ['old.example'] })); window.__tell()`)
  await wait(query(at('page.takeBack:old.example')))
  await ev(`localStorage.setItem('allowed', JSON.stringify({ ...JSON.parse(localStorage.getItem('allowed')), sites: ['old.example', 'chat.example'] }))`)
  await holdReply(CHAT)
  await press(at('page.load:details.example'))
  await wait('!!window.__releaseReply')
  await take('chat.example', 'old.example')
  await ev('window.__releaseReply()')
  await wait(`${parsed} && window.__said.includes('details')`)
  assert.ok(!(await ev('window.__said')).includes('chat') && !(await page()).includes("log('chat')"), 'the completed reply cannot put a stopped file in the new page')

  // One element used these bytes, even though the other still lists an integrity failure.
  await ev(`localStorage.setItem('allowed', JSON.stringify({ ...JSON.parse(localStorage.getItem('allowed')), sites: ['widget.example'] }))`)
  await commit('3', draft.replace('<title>Draft board</title>', '<title>Updated draft board</title>') + `<script src="${REJECTED}"></script>`)
  await wait(`${parsed} && window.__said.includes('widget')`)
  await wait(query(at('page.takeBack:widget.example')))
  await ev(`window.__was = ${frame}; window.__hold = new Promise((go) => { window.__go = go }); 0`)
  await take('widget.example')
  assert.equal(await ev('window.__was.contentWindow === null'), true, 'the accepted use ends when its permission is taken back')
  await wait('!!window.__holding')
  await ev('window.__hold = window.__holding = undefined; window.__go()')
  await wait(parsed)
  assert.ok(!(await ev('window.__said')).includes('widget'))
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS html-sites')
}
