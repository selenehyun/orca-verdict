import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function headerCount({ ev, wait, click, key, cdp, out }) {
  const head = '.file[aria-label="src/cart.ts"] .file-head'
  const count = `${head} .behavior-count`
  const viewed = `${head} .gh-viewed`
  const narrow = Number(process.env.W) < 800
  const rect = (selector) => ev(`(() => {
    const { x, y, width, height } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect()
    return { x, y, width, height }
  })()`)
  const geometry = async () => Promise.all([rect(head), rect(viewed), rect(`${head} .gh-pair`), rect(`${head} [aria-keyshortcuts]`)])
  const shot = async (state) => writeFileSync(join(out, `header-count-${process.env.LOC}-${process.env.W}-${state}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))

  await wait(`!!window.__finishBehavior && document.querySelector('${viewed} input:not(:disabled)') && getComputedStyle(document.querySelector('main.diff')).opacity === '1'`)
  await key('Escape', 'Escape')
  await wait("!document.querySelector('.ac-start.in:not([hidden])')")
  if (process.env.LOC === 'es') {
    await ev(`document.querySelector('${head} .name').textContent = 'src/very/long/path/to/a/very-long-cart-file-name.ts'`)
  }
  const before = await geometry()
  await shot('before')
  await ev('window.__finishBehavior()')
  await wait(`!!document.querySelector('${count}')`)
  const after = await geometry()
  await shot('after')
  if (process.env.SHOT_ONLY) return
  const label = await rect(count)
  const name = await rect(`${head} .name`)
  assert.deepEqual(after, before, 'the header, Viewed and file buttons stay in place')
  assert.equal(after[3].height, after[2].height, 'the Open file button stays on one line')
  if (narrow) {
    assert.equal(label.x, name.x - 4)
    assert.ok(label.y >= name.y + name.height && label.y + label.height <= after[2].y + after[2].height, 'the count is under the name, on the button row or the one above it')
    assert.ok(label.x + label.width <= after[2].x || label.y + label.height <= after[2].y, 'the count cannot overlap the buttons')
    assert.ok(await ev(`(() => {
      const button = document.querySelector('${count}')
      const text = button.firstChild
      const number = document.createRange()
      number.setStart(text, text.textContent.search(/\\d/))
      number.setEnd(text, number.startOffset + 1)
      return number.getBoundingClientRect().bottom <= button.getBoundingClientRect().bottom + 1
    })()`), 'the number stays visible in the longest translation')
  } else {
    assert.ok(Math.abs(label.y - name.y) < 4, 'the wide header keeps the count beside the name')
  }
  await click(label.x + label.width / 2, label.y + label.height / 2)
  await wait(`document.querySelector('${count}').ariaExpanded === 'true'`)
  await key('Escape', 'Escape')
  await wait(`document.querySelector('${count}').ariaExpanded === 'false'`)
  await ev(`document.querySelector('${count}').focus({ preventScroll: true })`)
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await wait(`document.querySelector('${count}').ariaExpanded === 'true'`)
}
