import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const limited = `\u2063i18n:gh.err.rateLimited${JSON.stringify({ at: '09:42:00', until: Date.UTC(2099, 0) })}` // as src/i18n.ts codes it
const limitText = 'GitHub 요청 한도를 다 썼어요. 09:42:00 이후에 다시 시도하세요.'
const file = '.file[aria-label="docs/packing.md"]'
export const box = `${file} .md-preview`

/** Opens docs/packing.md as `before` and `after` in the preview. Its pictures (`[width, height]` by file name) come once window.__letGo() is called;
 *  'never' can never show, 'moves' is animated, for 'wait' GitHub wants us to wait, and one that is not listed fails. */
export async function open({ ev, cdp, sleep, logs, OUT }, { before, after, pictures, width }) {
  const wait = async (expression) => {
    for (let i = 0; i < 200; i++) {
      const value = await ev(expression)
      if (value) return value
      await sleep(50)
    }
    assert.fail(`Timed out: ${expression}\n${logs.slice(-8).join('\n')}`)
  }
  await wait(`document.querySelector('${file} .view-lines')`)
  await ev(`(() => {
    window.__sizes = ${JSON.stringify(pictures)}
    window.__asked = []
    window.__hold = () => { window.__held = new Promise((go) => { window.__letGo = () => { window.__held = undefined; go() } }) }
    window.__hold()
    const draw = (w, h) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = canvas.getContext('2d')
      g.fillStyle = '#f6f8fa'; g.fillRect(0, 0, w, h)
      g.fillStyle = '#0969da'; g.fillRect(0, 0, w, h / 5)
      g.fillStyle = '#57606a'; for (let y = h * .35; y < h * .9; y += h / 6) g.fillRect(w / 12, y, w * .6, h / 16)
      return canvas.toDataURL()
    }
    const read = __handlers['file.read']
    __handlers['file.read'] = async (at) => at.path !== 'docs/packing.md' ? read(at) : { text: at.ref === '${'b'.repeat(40)}' ? ${JSON.stringify(before)} : ${JSON.stringify(after)} }
    __handlers['file.picture'] = async ({ path }) => {
      window.__asked.push(path)
      await window.__held
      const size = window.__sizes[path.split('/').at(-1)]
      if (size === 'wait') throw new Error(${JSON.stringify(limited)})
      return size === 'never' ? { never: true } : size === 'moves' ? { data: draw(200, 120), moves: true } : size ? { data: draw(...size) } : {}
    }
  })()`)
  await ev(`document.querySelector('[data-anchor="file-view:preview:docs/packing.md"]').click()`)
  await wait(`document.querySelector('${box}')?.checkVisibility()`)
  return {
    wait,
    shot: async (name) => {
      const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
      writeFileSync(join(OUT, `preview-pictures-${name}-${process.env.THEME ?? 'dark'}-${width}.png`), Buffer.from(data, 'base64'))
    },
    /** [width, height] of what matches, in whole pixels. */
    size: (selector) => ev(`(({ width, height }) => [Math.round(width), Math.round(height)])(document.querySelector(${JSON.stringify(`${box} ${selector}`)}).getBoundingClientRect())`)
  }
}

/** The size the text gives a picture, kept from before it is read, and a picture in a sentence. */
async function sizes(tools, width) {
  const { ev, sleep } = tools
  const same = ['# 포장 안내', '',
    '<img src="./label.png" width="400" height="200" alt="라벨">', '',
    '상자 윗면에 ![로고](./logo.png) 로고가 보이게 놓으세요.', '',
    '옆면에 <img src="./mark.png" width="83" height="83" alt="표시"> 스티커를 붙이세요.', '']
  const before = [...same, '<img src="./box.png" width="320" alt="상자">', ''].join('\n')
  const after = [...same, '<img src="./box.png" width="160" alt="상자">', '', '## 나머지', '',
    '<img src="./tall.png" height="100" alt="높이만">', '',
    '<img src="./share.png" width="50%" height="0" alt="비율">', '',
    '<img src="./wide.png" width="9000" height="1500" alt="넓음">', '',
    '| 이전 | 이후 |', '| --- | --- |', '| ![왼쪽](./left.png) | <img src="./right.png" width="700" height="350" alt="오른쪽"> |', '',
    '<img src="./drawing.svg" width="300" height="150" alt="도면">', ''].join('\n')
  const { wait, size, shot } = await open(tools, { before, after, width, pictures: { 'label.png': [800, 400], 'logo.png': [60, 16], 'mark.png': [83, 83], 'box.png': [800, 400], 'tall.png': [800, 400], 'share.png': [300, 150], 'wide.png': [900, 150], 'left.png': [800, 400], 'right.png': [800, 400], 'drawing.svg': 'never' } })
  const img = (alt) => `img[alt="${alt}"]`
  const top = () => ev(`document.querySelector('${box} p:nth-of-type(2)').getBoundingClientRect().top`)
  await wait('window.__asked.length')
  await sleep(300)
  const place = await top()
  await ev('window.__letGo()')
  await wait(`document.querySelectorAll('${box} img').length >= 6`)
  await sleep(300)
  await shot('sizes')
  assert.ok(Math.abs(await top() - place) <= 1, 'the text below a picture with a size stays where it was before it came')
  /** As wide as `w`, or as its paragraph leaves room, in proportion. */
  const fits = async (selector, w, h, why) => {
    const room = await ev(`(() => { const p = document.querySelector(${JSON.stringify(`${box} ${selector}`)}).closest('p'), { paddingLeft, paddingRight } = getComputedStyle(p); const own = getComputedStyle(document.querySelector(${JSON.stringify(`${box} ${selector}`)}).closest('.pic') ?? p); return p.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - 2 * parseFloat(own.marginLeft) })()`)
    const got = await size(selector), want = Math.min(w, room)
    assert.ok(Math.abs(got[0] - want) <= 1 && Math.abs(got[1] - want * h / w) <= 1, `${why}: ${got}, in ${room}`)
  }
  await fits(img('라벨'), 400, 200, 'both numbers')
  await fits(`del ${img('상자')}`, 320, 160, 'the width alone: the height is its own')
  assert.notEqual(...await ev(`['del', 'ins'].map((word) => getComputedStyle(document.querySelector('${box} ' + word + ' .pic')).boxShadow)`), 'the old and the new one have the colours of their change')
  assert.deepEqual(await size(`ins ${img('상자')}`), [160, 80], 'a change of the size alone shows the picture in both sizes')
  assert.deepEqual(await size(img('높이만')), [200, 100], 'the height alone')
  await fits(img('비율'), 300, 150, 'a percentage and a zero leave it its own size')
  await fits(img('넓음'), 9000, 1500, 'wider than the text, it shrinks in proportion')
  assert.deepEqual(await ev(`(() => { const a = document.querySelector('${box} a[href$="/drawing.svg"]'); return [a.textContent, a.className, a.getAttribute('style') ?? ''] })()`), ['도면', '', ''], 'one that can never show is a link, without the room')
  const line = await ev(`(() => { const p = document.querySelector('${box} ${img('로고')}').closest('p'); return [p.getBoundingClientRect().height, parseFloat(getComputedStyle(p).lineHeight)] })()`)
  assert.ok(line[0] <= line[1] * (width < 500 ? 2 : 1) + 2, `a small picture stays in its sentence: ${line}`)
  const beside = await ev(`(() => { const img = document.querySelector('${box} ${img('표시')}'), range = document.createRange(); range.selectNode(img.closest('p').lastChild); return [img, range].map((x) => x.getBoundingClientRect()).map((r) => r.top + r.height / 2) })()`)
  assert.ok(Math.abs(beside[0] - beside[1]) <= 8, `the words stand beside the middle of a tall picture: ${beside}`)
  const table = await ev(`(() => { const t = document.querySelector('${box} .md-table'); return [t.scrollWidth, t.clientWidth, ...['왼쪽', '오른쪽'].map((alt) => t.querySelector('img[alt="' + alt + '"]').getBoundingClientRect()).flatMap((r) => [Math.round(r.width), Math.round(r.height)])] })()`)
  assert.ok(table[0] <= table[1] && table[2] > 60 && table[4] > 60 && Math.abs(table[2] - 2 * table[3]) <= 2 && Math.abs(table[4] - 2 * table[5]) <= 2, `pictures in a table shrink with their cells: ${table}`)
  assert.ok(await ev(`document.querySelector('${box}').scrollWidth <= document.querySelector('${box}').clientWidth`), 'nothing runs out sideways')
  console.log('PASS preview-pictures sizes', width)
}

/** What stands in the places of pictures, by their names: [box or line, or what shows, width, height]. */
const placesIn = (root) => `Object.fromEntries([...document.querySelectorAll('${root} .picture-at')].map((at) => {
  const link = at.querySelector('a, [data-preview-picture]'), { width, height } = (at.dataset.unread ? at : link).getBoundingClientRect()
  return [link.querySelector('img')?.alt ?? link.textContent, [at.dataset.unread ?? (link.querySelector('img') ? 'picture' : 'link'), Math.round(width), Math.round(height)]]
}))`
const spoken = `[...document.querySelectorAll('.question-status > *')].map((e) => e.textContent).filter((text) => text === '이미지를 읽지 못했어요.').length`
const frameSpins = (retry) => `[...document.querySelector(${JSON.stringify(retry)}).parentElement.querySelectorAll('.spin, .unread-said > :last-child')].map((e) => getComputedStyle(e).visibility).join() === 'visible,visible'`

/** The frames of pictures that could not be read, and their retry, in the preview. */
async function unread(tools, width) {
  const { ev, cdp, key, sleep, logs } = tools
  const banner = '물류 센터에서 상자를 받은 뒤 라벨을 붙이고 다시 실을 때까지의 순서를 한 줄로 보여 주는 아주 긴 그림'
  const text = ['# 포장 안내', '',
    '<img src="./label.png" width="640" height="260" alt="상자 윗면에 붙인 배송 라벨">', '',
    `<img src="./banner.png" width="1000" height="90" alt="${banner}">`, '',
    '- [ ] 윗면에 ![로고](./logo.png) 로고가 보이게 놓고 테이프를 붙이세요.', '', '주소를 한 번 더 확인하세요.', '',
    '![빌드](./build.png) ![테스트](./tests.png)', '',
    '| 부품 | 그림 |', '| --- | --- |', '| 상자 | ![표 그림](./cell.png) |', '',
    '![라벨 프린터 설정 화면](./printer.png)', '',
    '<img src="./icon.png" width="16" height="16" alt="작은 그림">', '',
    '![도면](./drawing.svg)', '', '![움직임](./moves.gif)', '',
    ...Array.from({ length: 50 }, (_, i) => [`${i + 1}번째 상자를 확인하세요.`, '']).flat(),
    '![먼 그림](./far.png)', ''].join('\n')
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  const { wait, shot } = await open(tools, { before: text, after: text.replace('번 더', '번 더 꼭'), width, pictures: { 'drawing.svg': 'never', 'moves.gif': 'moves' } })
  const places = () => ev(placesIn(box)), asked = () => ev('window.__asked.map((path) => path.split("/").at(-1))')
  const retry = (name) => `${box} button[aria-label="다시 시도, ${name}"]`
  const rect = (selector) => ev(`(({ x, y, width, height }) => [x, y, width, height].map(Math.round))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`)
  const focused = (selector) => ev(`document.activeElement === document.querySelector(${JSON.stringify(selector)})`)
  const label = '상자 윗면에 붙인 배송 라벨', printer = '라벨 프린터 설정 화면'
  await wait('window.__asked.length')
  await ev('window.__letGo()')
  await ev(`document.querySelector(${JSON.stringify(box)}).querySelector('table').scrollIntoView({ block: 'center' })`)
  await wait(`document.querySelectorAll('${box} [data-unread]').length >= 8`)
  await wait(`window.__asked.some((path) => path.endsWith('moves.gif'))`)
  await sleep(500)
  const { root } = await cdp('DOM.getDocument')
  const { nodeId: task } = await cdp('DOM.querySelector', { nodeId: root.nodeId, selector: `${box} .md-task input` })
  const { nodes } = await cdp('Accessibility.getPartialAXTree', { nodeId: task, fetchRelatives: false })
  assert.equal(nodes.find((node) => node.role?.value === 'checkbox')?.name?.value, '윗면에 로고 로고가 보이게 놓고 테이프를 붙이세요.', 'a picture that failed adds nothing to the name of its task')
  assert.deepEqual(await ev(`(({ title, ariaLabel }) => [title || document.querySelector('${box} .md-task button').getAttribute('aria-label'), ariaLabel])(document.querySelector('${box} .md-task button'))`), ['다시 시도, 로고', '다시 시도, 로고'], 'the tooltip of the icon says what its name says')
  const first = await places()
  assert.deepEqual(Object.entries(first).map(([name, [kind]]) => [name, kind]), [[label, 'box'], [banner, width < 800 ? 'line' : 'box'], ['로고', 'line'], ['빌드', 'line'], ['테스트', 'line'], ['표 그림', 'line'], [printer, 'box'], ['작은 그림', 'line'], ['도면', 'link'], ['움직임', 'link'], ['먼 그림', 'link']],
    'alone on its line a picture has a frame; in a sentence, a row or a table, or small, a few signs; one that can never show or moves is a link')
  const room = Math.min(640, await ev(`document.querySelector('${box} h1').clientWidth`))
  assert.ok(Math.abs(first[label][1] - room) <= 1 && Math.abs(first[label][2] - room * 260 / 640) <= 1, `the frame has the room of the picture: ${first[label]}`)
  assert.equal(await ev(`[...document.querySelectorAll('${box} .picture-at > button')].filter((b) => b.checkVisibility()).length`), 7, 'one retry for the pictures of one paragraph')
  assert.deepEqual(await ev(`[...document.querySelectorAll('${box} [data-unread="box"]')].flatMap((at) => { const frame = at.getBoundingClientRect(); return [...at.children].map((x) => x.getBoundingClientRect()).filter((x) => x.width > 1 && (x.top < frame.top || x.bottom > frame.bottom || x.right > frame.right)) }).length`), 0, 'a low frame holds its name and retry too')
  assert.equal(await ev(spoken), 0, 'a first failure is not spoken')
  assert.ok(await ev(`document.querySelector('${box}').scrollWidth <= document.querySelector('${box}').clientWidth`), 'nothing runs out sideways')
  const before = await asked()
  assert.equal(new Set(before).size, before.length, 'each is read once')
  assert.deepEqual(await ev('[document.scrollingElement.scrollTop, document.scrollingElement.scrollHeight - innerHeight, document.body.scrollTop, document.body.scrollHeight - document.body.clientHeight]'), [0, 0, 0, 0], 'the page itself stays')
  await ev(`document.querySelector('.diff').scrollTop = 0`)
  await sleep(300)
  await shot('unread')
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'forced-colors', value: 'active' }] })
  await shot('contrast')
  assert.notEqual(...await ev(`[document.querySelector('${box} [data-unread="box"]'), document.body].map((e, i) => getComputedStyle(e)[i ? 'backgroundColor' : 'borderTopColor'])`), 'the frame shows in high contrast')
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })

  // Pressed twice, it reads once; nothing moves, and the focus stays. All have failed again at the end, and that is spoken once.
  await ev(`window.__hold(); window.__asked = []; document.querySelector(${JSON.stringify(retry(label))}).focus()`)
  const still = async () => [await rect(retry(label)), await places()]
  const was = await still()
  for (const _ of [1, 2]) { await key('Enter', 'Enter'); await cdp('Input.dispatchKeyEvent', { type: 'char', text: '\r' }) }
  await ev(`document.querySelector(${JSON.stringify(retry(label))}).click()`)
  assert.equal(await ev(`document.querySelector(${JSON.stringify(retry(label))}).getAttribute('aria-disabled')`), 'true', 'the press shows at once')
  await wait(frameSpins(retry(label)))
  assert.deepEqual([await still(), await focused(retry(label))], [was, true], 'the frame stays as it is while it is read again')
  await shot('again')
  await ev('window.__letGo()')
  await wait(`${spoken} === 1`)
  await wait(`!document.querySelector('${box} [data-again]')`)
  await sleep(300)
  assert.deepEqual([await still(), await focused(retry(label)), await ev(spoken)], [was, true, 1], 'it failed again: the same frame, said once')
  const again = await asked()
  assert.ok(new Set(again).size === again.length && again.includes('label.png') && again.includes('logo.png') && !again.includes('far.png') && !again.includes('drawing.svg') && !again.includes('moves.gif'), `one press reads each failed one near the screen once: ${again}`)

  // GitHub wants us to wait: the frame and the message line say until when, and it can be pressed again.
  await ev(`window.__sizes['label.png'] = 'wait'; document.querySelector(${JSON.stringify(retry(label))}).click()`)
  await wait(`document.querySelector(${JSON.stringify(retry(label))}).parentElement.textContent.includes('${limitText}') && !document.querySelector('${box} [data-again]')`)
  await sleep(300)
  assert.deepEqual([await places(), await ev(`document.querySelector(${JSON.stringify(retry(label))}).getAttribute('aria-disabled')`), await ev(`document.querySelector('.bar').textContent.includes('${limitText}')`)], [was[1], null, true])
  await shot('wait')

  // One comes, the others fail again.
  await ev(`window.__sizes['label.png'] = [1280, 520]; document.querySelector(${JSON.stringify(retry(label))}).click()`)
  await wait(`document.querySelector('${box} img[alt="${label}"]')`)
  await sleep(500)
  const partly = await places()
  assert.deepEqual([partly[label], partly['로고'][0]], [['picture', ...was[1][label].slice(1)], 'line'], 'the picture takes the room of its frame, and the other keeps its signs')
  assert.ok(await ev(`document.activeElement.querySelector('img')?.alt === '${label}'`), 'the focus goes from the retry to the picture')

  // A new commit with the same text while it is read again: the frame and the focus stay, and the answer counts.
  await ev(`window.__hold(); document.querySelector(${JSON.stringify(retry('로고'))}).focus(); document.querySelector(${JSON.stringify(retry('로고'))}).click(); window.__old = document.activeElement`)
  await ev(`{ const doc = JSON.parse(window.__text), sha = 'e'.repeat(40); doc.github.headSha = sha; window.__gh.pr.headSha = sha; window.__replace(JSON.stringify(doc)) }`)
  await wait('!window.__old.isConnected')
  assert.deepEqual([(await places())['로고'][0], await focused(retry('로고'))], ['line', true], 'drawn again, the signs and the focus are there')
  await ev(`window.__sizes['logo.png'] = [60, 16]; window.__letGo()`)
  await wait(`document.querySelector('${box} img[alt="로고"]')`)
  assert.ok(await ev(`document.activeElement.querySelector('img')?.alt === '로고'`), 'and the focus goes to the picture')

  // Back to the code while it is read: nothing is drawn or thrown, and the next preview starts with the frames.
  await ev(`document.querySelector(${JSON.stringify(retry(printer))}).scrollIntoView({ block: 'center' })`)
  await wait(`!document.querySelector('${box} [data-again]')`)
  await ev(`window.__hold(); document.querySelector(${JSON.stringify(retry(printer))}).click()`)
  await ev(`document.querySelector('[data-anchor="file-view:code:docs/packing.md"]').click(); window.__letGo()`)
  await sleep(300)
  await ev(`window.__hold(); document.querySelector('[data-anchor="file-view:preview:docs/packing.md"]').click()`)
  await wait(`document.querySelector('${box}')?.checkVisibility()`)
  assert.equal((await places())[printer][0], 'box', 'a preview opened again starts with the frame')
  await wait(`document.querySelector(${JSON.stringify(retry(banner))}).parentElement.dataset.unread === '${first[banner][0]}'`)
  await ev(`window.__sizes['printer.png'] = [700, 300]; window.__letGo()`)
  await ev(`document.querySelector('${box} table').scrollIntoView({ block: 'center' })`)
  await wait(`document.querySelector('${box} img[alt="${printer}"]')`)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC')), [], 'no exceptions')
  console.log('PASS preview-pictures unread', width)
}

/** The same in comments: the list, a card between the lines of code, and the wide view. */
async function comments({ ev, cdp, sleep, logs, OUT }, width) {
  const wait = async (expression) => { for (let i = 0; i < 200; i++) { if (await ev(expression)) return; await sleep(50) } assert.fail(`Timed out: ${expression}\n${logs.slice(-8).join('\n')}`) }
  const shot = async (name) => writeFileSync(join(OUT, `preview-pictures-${name}-${process.env.THEME ?? 'dark'}-${width}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const asset = (n) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`, url = (n) => `https://github.com/user-attachments/assets/${asset(n)}`
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await wait(`document.querySelector('[data-anchor="tab.conversation"]') && document.querySelector('.diff .view-lines')`)
  await ev(`(() => {
    const draw = (w, h) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d'); g.fillStyle = '#8250df'; g.fillRect(0, 0, w, h); return { data: c.toDataURL() } }
    window.__draw = draw
    window.__pictures = { '${asset(4)}': { never: true }, '${asset(5)}': { ...draw(200, 120), moves: true } }
    const post = (id, author, body, i) => ({ id, author, body, createdAt: '2026-12-2' + i + 'T09:00:00Z', url: 'https://github.com/fixture/packing/pull/42#' + id, state: 'SUBMITTED', viewerCanUpdate: false, viewerCanDelete: false })
    window.__gh.posts.splice(0, Infinity,
      post('moved', 'contributor', ${JSON.stringify(`라벨을 윗면으로 옮겼어요.

<img width="1200" height="600" alt="옮긴 뒤의 라벨" src="${url(1)}" />

한 번 봐 주세요.`)}, 1),
      post('icon', 'reviewer', ${JSON.stringify(`이 아이콘 <img width="16" height="16" alt="경고" src="${url(2)}" /> 은 그대로 두나요?

![도면](${url(4)})

![움직임](${url(5)})`)}, 2))
    const thread = window.__gh.threads().find((thread) => thread.id === 'seed-thread')
    thread.isResolved = false
    thread.comments[0].body = ${JSON.stringify(`여기서 라벨이 잘려요.

<img width="600" height="240" alt="잘린 라벨" src="${url(3)}" />

폭을 늘릴까요?`)}
  })()`)
  if (await ev(`!!document.querySelector('.top .icon-btn[aria-expanded="false"]')`)) await ev(`document.querySelector('.top .icon-btn[aria-expanded="false"]').click()`)
  await sleep(300)
  await ev(`document.querySelector('[data-anchor="tab.conversation"]').click()`)
  await ev(`document.querySelector('.gh-pr button:last-child').click()`)
  const at = (root, name) => `${root} button[aria-label="다시 시도, ${name}"]`
  const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  await wait(`${q(at('.conv', '옮긴 뒤의 라벨'))} && ${q(at('.conv', '경고'))}`)
  await wait(`window.__pictureAsks.some(([, asset]) => asset === '${asset(5)}')`)
  await sleep(400)
  const list = await ev(placesIn('.conv'))
  assert.deepEqual(['옮긴 뒤의 라벨', '경고', '도면', '움직임'].map((name) => list[name]?.[0]), ['box', 'line', 'link', 'link'], `the frames of the list: ${JSON.stringify(list)}`)
  assert.ok(Math.abs(list['옮긴 뒤의 라벨'][1] - 2 * list['옮긴 뒤의 라벨'][2]) <= 2, 'the frame has the proportions of the picture')
  const seen = await ev(`(() => { const b = ${q(at('.conv', '옮긴 뒤의 라벨'))}.getBoundingClientRect(), cut = ${q(at('.conv', '옮긴 뒤의 라벨'))}.closest('.conv-cut').getBoundingClientRect(); return cut.bottom - b.bottom })()`)
  assert.ok(seen >= 20, `the retry stands above where the list fades a long comment out: ${seen}`)
  assert.deepEqual(await ev(`[...document.querySelectorAll('.plist, .conv-item')].map((e) => e.scrollWidth - e.clientWidth).filter((over) => over > 0)`), [], 'nothing runs out sideways')
  await shot('comments')

  /** Presses the retry of `name` in `root`: first it fails again, then it comes. */
  const retries = async (root, name, n, size) => {
    const button = at(root, name)
    const rect = () => ev(`(({ x, y, width, height }) => [x, y, width, height].map(Math.round))(${q(button)}.getBoundingClientRect())`)
    const asks = () => ev(`window.__pictureAsks.filter(([, asset]) => asset === '${asset(n)}').length`)
    await ev(`window.__pictureHeld = new Promise((go) => { window.__letGo = go }); document.querySelector('.question-status').replaceChildren(); ${q(button)}.focus({ preventScroll: true })`)
    const [before, asked] = [await rect(), await asks()]
    await ev(`${q(button)}.click(); ${q(button)}.click()`)
    await wait(frameSpins(button))
    assert.deepEqual([await rect(), await asks()], [before, asked + 1], `${root}: pressed twice, it is read once, and stays in place`)
    await ev('window.__letGo()')
    await wait(`${spoken} === 1`)
    await wait(`!${q(button)}.hasAttribute('aria-disabled')`)
    await sleep(300)
    assert.deepEqual([await rect(), await ev(`document.activeElement === ${q(button)}`), await ev(spoken)], [before, true, 1], `${root}: it failed again, and that is said once`)
    // GitHub wants us to wait: that is said, and the retry can be pressed when the wait is over.
    await ev(`window.__read = __handlers['gh.picture']; __handlers['gh.picture'] = async () => { throw new Error(${JSON.stringify(limited)}) }; ${q(button)}.click()`)
    await wait(`${q(button)}.parentElement.textContent.includes('${limitText}') && !${q(button)}.hasAttribute('aria-disabled')`)
    assert.ok(await ev(`document.querySelector('.bar').textContent.includes('${limitText}')`), `${root}: the message line says it in full`)
    await shot(`wait-${root.split(' ').at(-1).slice(1)}`)
    await ev(`__handlers['gh.picture'] = window.__read; window.__pictures['${asset(n)}'] = window.__draw(${size}); ${q(button)}.click()`)
    await wait(`${q(`${root} .pic img[alt="${name}"]`)}`)
    await sleep(300)
    assert.ok(await ev(`document.activeElement === ${q(`${root} .pic:has(img[alt="${name}"])`)}`), `${root}: the focus goes to the picture`)
  }
  await retries('.conv', '경고', 2, [16, 16])

  // The list is drawn again while one is read: the answer goes to the new frame, and the old one is left alone.
  await ev(`window.__pictureHeld = new Promise((go) => { window.__letGo = go }); window.__old = ${q(at('.conv', '옮긴 뒤의 라벨'))}; window.__old.click()`)
  await ev(`window.__gh.posts.find((post) => post.id === 'moved').body += '\\n\\n고마워요.'; document.querySelector('.gh-pr button:last-child').click()`)
  await wait(`!window.__old.isConnected && ${q(at('.conv', '옮긴 뒤의 라벨'))}`)
  await ev('window.__letGo()')
  await sleep(500)
  assert.ok(await ev(`!document.querySelector('.conv [data-again]')`), 'the new frame has the answer')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC')), [], 'the old frame throws nothing')

  // Between the lines of code.
  await ev(`document.querySelector('[data-anchor="ghrow.seed-thread"]').click()`)
  await wait(`${q(at('.diff .gh-thread', '잘린 라벨'))}?.checkVisibility()`)
  await sleep(800)
  assert.equal((await ev(placesIn('.diff .gh-thread')))['잘린 라벨'][0], 'box')
  await shot('card')
  /** Waits until the room in the code is as high as the card. Not their difference: -0 comes back from Chrome as no value. */
  const fits = async (when) => {
    let room, card
    for (let i = 0; i < 200; i++) {
      [room, card] = await ev(`(() => { const card = document.querySelector('.diff .gh-thread').closest('.zone-inner'); return [card.parentElement, card].map((e) => e.getBoundingClientRect().height) })()`)
      if (card && Math.abs(room - card) < 1) return
      await sleep(50)
    }
    assert.fail(`the card keeps its room in the code, ${when}: ${room} for ${card}`)
  }
  await fits('with the frame')
  await retries('.diff .gh-thread', '잘린 라벨', 3, [1200, 480])
  await fits('with the picture')

  // Wide.
  await ev(`document.querySelector('.conv-item[data-id="moved"] .conv-wide').click()`)
  await wait(q(at('.wide', '옮긴 뒤의 라벨')))
  await sleep(300)
  assert.equal((await ev(placesIn('.wide')))['옮긴 뒤의 라벨'][0], width < 800 ? 'line' : 'box', 'beside the list a narrow window leaves no room for a frame')
  await shot('wide')
  await retries('.wide', '옮긴 뒤의 라벨', 1, [1200, 600])
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC')), [], 'no exceptions')
  console.log('PASS preview-pictures comments', width)
}

export async function scene(tools) {
  const width = Number(process.env.W ?? 1400)
  await { sizes, unread, comments }[process.argv[6]](tools, width)
}
