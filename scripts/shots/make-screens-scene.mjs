// Pictures made with the project's Storybook, on the real screen: the worker's answers and invented pictures stand in for a run.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Runs in the page before anything else. `__runs`: what was asked of the worker; `__say`: how far a run is. */
function worker() {
  const card = (rows, note) => {
    const c = Object.assign(document.createElement('canvas'), { width: 640, height: 320 }), g = c.getContext('2d')
    g.fillStyle = '#f6f6f7'
    g.fillRect(0, 0, 640, 320)
    g.fillStyle = '#fff'
    g.fillRect(120, 30, 400, 260)
    g.fillStyle = '#1c1c1f'
    g.font = '600 20px sans-serif'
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
    g.fillRect(144, 236, 352, 36)
    g.fillStyle = '#fff'
    g.fillText(note ?? 'Pay now', 286, 260)
    return { data: c.toDataURL('image/png') }
  }
  const rows = (vip) => [['2 items', '$48.00'], ...(vip ? [['VIP discount', '-$4.80', '#1a7f37']] : []), ['Shipping', '$4.00'], ['Total', vip ? '$47.20' : '$52.00']]
  const of = { '0.base.png': () => card(rows(false)), '1.base.png': () => card(rows(false)), '1.head.png': () => card(rows(true)), '2.base.png': () => card(rows(false), '12:04'), '2.head.png': () => card(rows(false), '12:05') }
  window.__runs = []
  window.__say = (making, key = 'k'.repeat(40)) => { for (const tell of window.__pon['screens.live']) tell({ key, making }) }
  let handlers
  Object.defineProperty(window, '__handlers', { get: () => handlers, set: (v) => {
    handlers = Object.assign(v, {
      'screens.find': async (input) => {
        window.__found = input
        await window.__held
        if (sessionStorage.getItem('automatic')) await window.orca.settings.set('screenPictures', 'automatic')
        const story = (name) => [`src/ui/${name}.stories.tsx`]
        return { projects: [{ key: 'k'.repeat(40), project: '', files: { 'src/ui/OrderSummary.tsx': story('OrderSummary'), 'src/ui/Receipt.tsx': story('Receipt') }, making: { state: 'none' }, setup: { id: 's'.repeat(40), build: { command: 'yarn turbo run build-storybook --filter=web', output: 'apps/web/storybook-static', ran: true } } }, ...(sessionStorage.getItem('two') ? [{ key: 'm'.repeat(40), project: 'web', files: { 'src/cart.ts': story('cart') }, making: { state: 'none' }, setup: { id: 's'.repeat(40), build: { command: 'yarn turbo run build-storybook --filter=web', output: 'apps/web/storybook-static', ran: true } } }] : [])], mac: true, ...(sessionStorage.getItem('lacks') ? { lacks: sessionStorage.getItem('lacks') } : {}) }
      },
      'screens.make': async (input) => { window.__first = input.paths[0]; window.__runs.push(['make', input.key.length, !!input.auto].join(' ')); return { making: { state: 'running', step: 'files' } } },
      'screens.stop': async () => { window.__runs.push('stop'); window.__say({ state: 'stopped' }); return { ok: true } },
      'screens.picture': async ({ name }) => of[name === '0.head.png' ? '0.base.png' : name]()
    })
  } })
}

export async function scene({ ev, cdp, click, key, sleep, OUT, logs, name }) {
  const shot = async (stage) => writeFileSync(join(OUT, `make-screens-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    console.log('comparison timeout', await ev(`(() => { const e = document.querySelector('${box}'); return [e?.ariaLabel, e?.querySelectorAll('img').length, e?.querySelector('[role="alert"]')?.textContent] })()`))
    await shot('timeout')
    throw new Error(`Timed out: ${expr}\n${logs.slice(-5).join('\n')}`)
  }
  const file = (path) => `.file[aria-label="${path}"]`
  const ui = file('src/ui/OrderSummary.tsx'), other = file('src/ui/Receipt.tsx')
  const button = `${ui} [data-anchor^="screens:"]`
  const box = `${ui} .screens`
  const text = (selector) => ev(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, ' ').trim()`)
  const has = (selector, words) => wait(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, ' ').includes(${JSON.stringify(words)})`)
  const top = (selector) => ev(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().top`)
  const focused = () => ev('document.activeElement.dataset.anchor')
  const runs = () => ev('window.__runs')
  const say = (making) => ev(`window.__say(${JSON.stringify(making)}); true`)
  const enter = async () => {
    await key('Enter', 'Enter')
    await cdp('Input.dispatchKeyEvent', { type: 'char', text: '\r' })
    await sleep(150)
  }
  const open = async () => {
    await cdp('Page.reload')
    await wait(`!!document.querySelector('${ui} .view-line')`)
  }

  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${worker})(); if (!sessionStorage.getItem('go')) window.__held = new Promise((go) => { window.__letGo = go })` })
  await open()
  // The button comes by itself, while code is read: that stays where it is.
  await wait('!!window.__found')
  assert.deepEqual(await ev('[window.__found.paths, window.__found.base[0], window.__found.where.ref[0]]'), [['src/ui/OrderSummary.tsx', 'src/ui/Receipt.tsx'], 'b', 'a'], 'the UI files alone')
  await sleep(1600) // an opening holds its place for 1.5 s
  await ev(`document.querySelector('.diff').scrollTop += document.querySelector('${ui} .track').getBoundingClientRect().top + 200; true`)
  await sleep(300)
  const reading = await top(`${ui} .track`)
  await ev('window.__letGo(); true')
  await wait(`!!document.querySelector('${button}')`)
  assert.ok(Math.abs(await top(`${ui} .track`) - reading) <= 1, 'the button moves no code')
  assert.equal(await ev(`!!document.querySelector('${file('src/cart.ts')} [data-anchor^="screens:"]')`), false, 'no story, no button')
  await ev(`document.querySelector('${ui}').scrollIntoView(); true`)
  await sleep(300)
  assert.equal(await text(button), '원본/수정본 이미지 만들기')
  await shot('button')

  // The first press only says what a run does.
  await ev(`document.querySelector('${button}').focus(); true`)
  await enter()
  await has(box, '이 PR의 코드를 이 컴퓨터에서 실행해요')
  await has(box, '설치 스크립트')
  await has(box, '끝난 뒤에도 프로세스가 샌드박스 안에')
  assert.ok(await ev(`document.getElementById(document.querySelector('${box} [data-anchor^="screens.make"]').getAttribute('aria-describedby')).innerText.includes('이 PR의 코드를 이 컴퓨터에서 실행해요')`), 'the button is read with what it does')
  assert.deepEqual(await runs(), [], 'nothing runs before the note is answered')
  await shot('note')
  assert.ok(await ev(`(() => { const r = document.querySelector('${box}').getBoundingClientRect(), d = document.querySelector('.diff').getBoundingClientRect(); return r.top >= d.top && r.top < d.bottom - 300 })()`), 'opened, the box shows')
  const code = await top(`${ui} .track`)
  // Cancel: closed, back at the button.
  await ev(`document.querySelector('${box} [data-anchor^="screens.cancel"]').focus(); true`)
  await enter()
  assert.deepEqual([await ev(`!!document.querySelector('${box}')`), await focused(), await runs()], [false, 'screens:src/ui/OrderSummary.tsx', []])
  await enter()
  for (let i = 0; i < 20 && !(await focused())?.startsWith('screens.make'); i++) await key('Tab', 'Tab')
  assert.equal(await text(`${box} [data-anchor^="screens.make"]`), '실행하고 만들기')
  await enter()
  assert.deepEqual(await runs(), ['make 40 false'])

  // How far it is, in the same room, with the focus on Stop.
  await say({ state: 'running', step: 'build', side: 'before' })
  await has(box, '원본: Storybook 빌드 중')
  await ev(`window.__said = []; new MutationObserver((all) => window.__said.push(...all.flatMap((x) => [...x.addedNodes].map((n) => n.textContent)))).observe(document.querySelector('.question-status[role="status"]'), { childList: true }); true`)
  for (const done of [0, 1, 2]) await say({ state: 'running', step: 'pictures', side: 'after', done, of: 8 })
  await say({ state: 'running', step: 'pictures', side: 'after', done: 3, of: 8 })
  await has(box, '수정본: 이미지 캡처 중 3 / 8')
  assert.deepEqual(await ev('window.__said'), ['수정본: 이미지 캡처 중'], 'said once, not for every picture')
  assert.deepEqual([await text(`${box} [data-anchor^="screens.make"]`), await focused()], ['중지', 'screens.make:src/ui/OrderSummary.tsx'])
  assert.equal(await text(`${other} [data-anchor^="screens:"]`), '이미지 만드는 중…', 'one run for all files of the Storybook')
  assert.equal(await top(`${ui} .track`), code, 'progress moves no code')
  await shot('running')
  await enter()
  await has(box, '중지했어요')
  assert.deepEqual([await runs(), await focused()], [['make 40 false', 'stop'], 'screens.make:src/ui/OrderSummary.tsx'])
  await enter()
  await say({ state: 'failed', why: 'build', side: 'before', out: `${'line\n'.repeat(60)}src/ui/OrderSummary.tsx: Unexpected token (12:4)` })
  await has(`${box} [role="alert"]`, '원본: Storybook을 빌드하지 못했어요')
  assert.ok(await ev(`(() => { const e = document.querySelector('${box} pre'), r = document.createRange(); r.selectNodeContents(e); return e.scrollHeight > e.clientHeight && r.getBoundingClientRect().bottom <= e.getBoundingClientRect().bottom + 1 })()`), 'the end of the output shows')
  await has(`${box} pre`, 'Unexpected token')
  assert.equal(await top(`${ui} .track`), code, 'a failure moves no code')
  await shot('failed')
  await enter()
  assert.deepEqual((await runs()).slice(2), ['make 40 false', 'make 40 false'])

  // The pictures, and one that differs from itself is not compared.
  const story = (n, name, more) => ({ path: 'src/ui/OrderSummary.stories.tsx', name, base: `${n}.base.png`, head: `${n}.head.png`, ...more })
  await ev(`window.__makingGallery = document.querySelector('${box}')`)
  await say({ state: 'made', screens: [story(1, 'Vip'), story(2, 'With clock', { unstable: true }), story(0, 'Default', { same: true })] })
  await wait(`document.querySelectorAll('${box} img').length === 2 && document.querySelector('${box}').ariaLabel === 'OrderSummary / Vip, 바뀐 곳 2'`)
  assert.deepEqual([await text(button), await focused()], ['이미지 3', 'screens:src/ui/OrderSummary.tsx'])
  assert.equal(await top(`${ui} .track`), code, 'the pictures move no code')
  assert.equal(await ev(`!!document.querySelector('${other} [data-anchor^="screens:"]')`), true, 'a file whose story made no picture keeps its button')
  if (!process.env.TRACE) assert.deepEqual(await ev('[window.__makingGallery.isConnected, window.__makingGallery.childElementCount]'), [false, 0], 'the box the pictures took the place of is let go')
  await shot('made')
  // The file whose story made none says so, and a press there takes it first. What comes then is read again, under the same names.
  await ev(`document.querySelector('${other} [data-anchor^="screens:"]').click(); true`)
  await has(`${other} .screens`, '이번 실행에서는 이 파일의 이미지를 만들지 못했어요')
  await ev(`document.querySelector('${other}').scrollIntoView(); true`)
  await sleep(300)
  await shot('none')
  await ev(`document.querySelector('${other} [data-anchor^="screens.make"]').focus(); true`)
  await enter()
  assert.equal(await ev('window.__first'), 'src/ui/Receipt.tsx')
  // Those that are there stay while it runs, and when it is stopped.
  await has(`${other} .screens`, '작업 폴더에 쓰는 중')
  assert.deepEqual([await ev(`document.querySelectorAll('${box} img').length`), await text(button)], [2, '이미지 3'], 'a run for another file')
  await enter()
  await has(`${other} .screens`, '중지했어요')
  assert.deepEqual([await ev(`document.querySelectorAll('${box} img').length`), await text(button)], [2, '이미지 3'], 'that run was stopped')
  await enter()
  await ev(`window.__read = 0; { const get = window.__handlers['screens.picture']; window.__handlers['screens.picture'] = (x) => (window.__read++, get(x)) }; true`)
  await say({ state: 'made', screens: [story(1, 'Vip'), story(2, 'With clock', { unstable: true }), story(0, 'Default', { same: true })] })
  await has(`${other} .screens`, '이번 실행에서는 이 파일의 이미지를 만들지 못했어요')
  assert.equal(await focused(), 'screens.make:src/ui/Receipt.tsx', 'the button is still there')
  await ev(`document.querySelector('${other} [data-anchor^="screens:"]').click(); document.querySelector('${ui}').scrollIntoView(); true`)
  await wait('window.__read >= 2')
  await wait(`document.querySelectorAll('${box} img').length === 2 && document.querySelector('${box}').ariaLabel === 'OrderSummary / Vip, 바뀐 곳 2'`)
  assert.equal(await text(`${box} .screens-foot`), '실행마다 결과가 다른 이미지 1개는 ‘전체’에서 볼 수 있어요.')
  await ev(`document.querySelector('${box} [data-anchor^="screens.all"]').click(); document.querySelector('${box} [data-anchor^="screens.next"]').click(); true`)
  await wait(`document.querySelectorAll('${box} img').length === 2 && document.querySelector('${box}').ariaLabel === 'OrderSummary / With clock, 실행마다 다른 결과'`)
  assert.equal(await ev(`document.querySelector('${box} .screens-views')`), null, 'nothing to compare')
  await shot('unstable')
  await ev(`document.querySelector('${box} [data-anchor^="screens.next"]').click(); true`)
  await wait(`document.querySelector('${box}').ariaLabel === 'OrderSummary / Default, 눈에 보이는 차이가 없어요'`)
  await say({ state: 'made', screens: [story(1, 'Vip'), story(2, 'With clock', { unstable: true }), story(0, 'Default', { head: undefined, errors: { head: 'freeze' } })] })
  await has(`${box} [role="alert"]`, '이미지를 읽지 못했어요.')
  await wait(`document.querySelectorAll('${box} img').length === 1`)
  assert.equal(await ev(`document.querySelector('${box} .screens-views')`), null, 'a failed capture cannot be compared')
  await wait(`document.querySelector('${box} .screens-position').title.includes('비교하지 못한 이미지 1개')`)

  // Opened again: nothing runs without a press, unless the setting says so.
  await sleep(500)
  await ev(`sessionStorage.setItem('go', '1'); true`)
  await open()
  await wait(`!!document.querySelector('${button}')`)
  await sleep(300)
  assert.deepEqual(await runs(), [])
  await ev(`sessionStorage.setItem('automatic', '1'); true`)
  await open()
  await wait('window.__runs.length > 0')
  await say({ state: 'failed', why: 'scripts', out: '' })
  await has(box, '설치 스크립트 없이는 빌드가 실패했어요')
  assert.deepEqual(await runs(), ['make 40 true'], 'once, and named as automatic')
  // A new commit: the run of the old one is stopped, as nobody could stop it any more.
  await ev(`sessionStorage.removeItem('automatic'); true`)
  await open()
  await ev(`window.orca.settings.set('screenPictures', 'press'); true`)
  await wait(`!!document.querySelector('${box} [data-anchor^="screens.make"]')`)
  await ev(`document.querySelector('${box} [data-anchor^="screens.make"]').click(); true`)
  await has(box, '작업 폴더에 쓰는 중')
  const asked = await runs()
  await ev(`(() => { const r = JSON.parse(window.__ackBuffer()); r.github.headSha = 'f'.repeat(40); window.__replace(JSON.stringify(r), true) })(); true`)
  await wait(`window.__runs.length > ${asked.length}`)
  assert.deepEqual((await runs()).slice(asked.length), ['stop'])
  // Stopped, the run of a second Storybook does not begin by itself.
  await ev(`sessionStorage.setItem('automatic', '1'); sessionStorage.setItem('two', '1'); true`)
  await open()
  await wait('window.__runs.length > 0')
  await say({ state: 'stopped' })
  await sleep(500)
  assert.deepEqual(await runs(), ['make 40 true'])
  // What the computer lacks is said, and nothing can be pressed or runs.
  await ev(`sessionStorage.setItem('lacks', 'browser'); true`)
  await open()
  await has(box, 'Chrome, Edge, Brave')
  assert.deepEqual([await ev(`!!document.querySelector('${box} [data-anchor^="screens.make"]')`), await runs()], [false, []])
  assert.deepEqual(await ev(`[...document.querySelectorAll('.screens, .screens-make')].filter((x) => x.scrollWidth > x.clientWidth).length`), 0, 'nothing runs out sideways')
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC') || l.includes('not compared')), [])
}
