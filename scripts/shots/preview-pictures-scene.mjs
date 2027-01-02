import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const file = '.file[aria-label="docs/packing.md"]'
export const box = `${file} .md-preview`

/** Opens docs/packing.md as `before` and `after` in the preview. Its pictures (`[width, height]` by file name) come once window.__letGo() is called;
 *  'never' can never show, and one that is not listed fails. */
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
      return size === 'never' ? { never: true } : size ? { data: draw(...size) } : {}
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

export async function scene(tools) {
  const width = Number(process.env.W ?? 1400)
  await sizes(tools, width)
}
