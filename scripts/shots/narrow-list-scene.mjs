import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, sleep, click, key, OUT, logs }) {
  const width = await ev('innerWidth')
  const collapsed = "document.body.classList.contains('list-collapsed')"
  const pane = "document.querySelector('main.diff')"
  const list = "document.querySelector('.plist')"
  const header = '[data-anchor="header.list"]'
  const files = '[data-anchor="tab.files"]'
  const target = '.file[aria-label="src/widget-24.tsx"]'
  const file = '[data-anchor="file.src/widget-24.tsx"] .fname'
  const thread = '.plist [data-anchor="ghrow.seed-thread"]'
  const el = (sel) => `document.querySelector(${JSON.stringify(sel)})`
  const until = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const center = (sel) => ev(`(() => {
    const r = ${el(sel)}.getBoundingClientRect()
    return [(r.left + r.right) / 2, (r.top + r.bottom) / 2]
  })()`)
  const press = async (sel) => click(...await center(sel))
  const still = () => ev(`(async () => {
    const pane = ${pane}
    for (let i = 0, same = 0, last; i < 180 && same < 15; i++) {
      await new Promise(requestAnimationFrame)
      same = pane.scrollTop === last ? same + 1 : 0
      last = pane.scrollTop
    }
  })()`)
  const onScreen = (sel) => `(() => {
    const r = ${el(sel)}?.getBoundingClientRect(), d = ${pane}.getBoundingClientRect()
    return !!r?.height && r.top >= d.top - 1 && r.top + 30 < d.bottom
  })()`
  const shot = async () => {
    if (width !== 400) return
    const { data } = await cdp('Page.captureScreenshot')
    writeFileSync(join(OUT, 'narrow-list-400-dark.png'), Buffer.from(data, 'base64'))
  }
  await until(`!!${el(files)} && !!document.querySelector('.diff .view-line') && !${pane}.style.opacity`)
  if (await ev(collapsed)) await press(header)
  await press(files)
  await until(`!!${el(file)}`)
  const viewed = '[data-anchor="file.viewed.src/widget-00.tsx"]'
  await until(`!!${el(viewed)}`)
  const checked = await ev(`${el(viewed)}.checked`)
  await press(viewed)
  await until(`${el(viewed)}.checked === ${!checked}`)
  assert.ok(!await ev(collapsed), 'checking Viewed keeps the list open')
  await ev(`${el(files)}.focus(); true`)
  await key('ArrowLeft', 'ArrowLeft')
  assert.ok(!await ev(collapsed), 'arrow navigation keeps the list open')
  await press(files)
  await ev(`${el(file)}.scrollIntoView({ block: 'center' }); true`)
  const scroll = await ev(`${list}.scrollTop`)
  assert.ok(scroll > 0, 'the chosen file starts below the first screen of the list')
  if (width === 320) {
    await ev(`${el(file)}.focus({ preventScroll: true }); true`)
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' && { text: '\r' }) })
  } else if (width === 520) {
    await cdp('Emulation.setTouchEmulationEnabled', { enabled: true })
    const [x, y] = await center(file)
    await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp('Emulation.setTouchEmulationEnabled', { enabled: false })
  } else await press(file)
  await until(`!!${el(file)}?.matches('[aria-current="true"]')`)
  await until(onScreen('[data-anchor="file-name.src/widget-24.tsx"]'))
  await still()
  await shot()
  assert.equal(await ev(collapsed), width <= 520, 'only the tiny window closes its list on file activation')
  if (width <= 520) {
    assert.equal(await ev(`${pane}.offsetWidth`), width)
    assert.ok(await ev(`document.activeElement === ${el(target)}`), 'focus goes to the chosen file')
    const y = () => ev(`${el(target)}.getBoundingClientRect().top`)
    const arrived = await y()
    await press(header)
    await still()
    await ev(`${pane}.scrollTop += 60; true`)
    await press(file)
    await still()
    assert.ok(Math.abs(await y() - arrived) <= 1, 'scrolling with the list open does not change the selected file’s destination')
    await press(header)
  }
  assert.equal(await ev(`${el(files)}.getAttribute('aria-selected')`), 'true')
  assert.equal(await ev(`${list}.scrollTop`), scroll)
  assert.equal(await ev(`${el(file)}.getAttribute('aria-current')`), 'true')
  await press('[data-anchor="tab.conversation"]')
  await until(`!!${el(thread)}`)
  await ev(`${el(thread)}.scrollIntoView({ block: 'nearest' }); true`)
  const conversationScroll = await ev(`${list}.scrollTop`)
  await press(thread)
  assert.equal(await ev(collapsed), width <= 520, 'the conversation location goes to the thread')
  await until(onScreen('#ght-seed-thread .gh-c'))
  if (width <= 520) {
    assert.ok(await ev(`document.activeElement === ${el(target)}`), 'focus goes to the thread’s file')
    await press(header)
    assert.equal(await ev(`${el('[data-anchor="tab.conversation"]')}.getAttribute('aria-selected')`), 'true')
  }
  assert.equal(await ev(`${list}.scrollTop`), conversationScroll)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log(`PASS narrow-list ${width}`)
}
