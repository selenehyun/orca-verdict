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
  const tap = async (x, y) => {
    await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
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
    await tap(...await center(file))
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
    await ev(`${pane}.scrollTop = 0; true`)
    await still()
    const [x, yAt] = await center(file)
    if (width === 520) await cdp('Emulation.setTouchEmulationEnabled', { enabled: true })
    await (width === 520 ? tap : click)(x, yAt)
    await sleep(120)
    if (width === 520) {
      await tap(x + 3, yAt)
      await cdp('Emulation.setTouchEmulationEnabled', { enabled: false })
    } else {
      for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: x + 3, y: yAt, button: 'left', clickCount: 2 })
    }
    await until(`Math.abs(${el(target)}.getBoundingClientRect().top - ${arrived}) <= 1`)
    await still()
    assert.ok(Math.abs(await y() - arrived) <= 1, 'two presses at the same spot arrive at the file too')
    assert.ok(await ev(`document.activeElement === ${el(target)}`), 'its second press does nothing in the code')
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
  if (width <= 520) {
    const link = '.plist a[href*="widget-05.tsx#L60"]'
    await ev(`${el(link)}.click(); true`)
    await until(collapsed)
    assert.equal(await ev('document.activeElement.ariaLabel'), 'src/widget-05.tsx', 'a link to a line goes to the code too')
    // A comment that changes while the list leaves the code no room: its card is measured there, and read at the full width.
    const change = async (word, times) => {
      await ev(`(() => {
        const thread = window.__gh.threads().find((x) => x.id === 'seed-thread')
        thread.comments.length = 1
        thread.comments[0].body = '${word} while the list was open. ' + 'Can the widget label be shorter? '.repeat(${times})
        document.querySelector('[data-anchor="btn.ghRefresh"]').click()
      })()`)
      await until(`${el('#ght-seed-thread')}?.textContent.includes('${word} while')`)
      await sleep(300)
    }
    // What each frame paints: the observer runs after everything else of the frame.
    await ev(`(() => {
      const box = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'position: fixed; top: -9px; width: 1px; height: 1px' }))
      new ResizeObserver(() => {
        const card = ${el('#ght-seed-thread')}?.closest('.zone-inner')
        if (${collapsed} && card?.checkVisibility()) window.__rooms?.push([card.parentElement, card].map((x) => x.getBoundingClientRect().height))
      }).observe(box)
      const tick = (n) => { box.style.width = 1 + n % 2 + 'px'; requestAnimationFrame(() => tick(n + 1)) }
      tick(0)
    })()`)
    const closes = async (sel, how) => {
      await ev('window.__rooms = []; true')
      await press(sel)
      await until('window.__rooms.length > 20')
      const wrong = (await ev('window.__rooms')).filter(([room, card]) => Math.abs(room - card) >= 1)
      assert.deepEqual(wrong, [], `${how}: every frame has the code right under the card: [its room, the card]`)
      assert.ok(await ev(`${el('#ght-seed-thread')}.getBoundingClientRect().bottom + 20 < ${pane}.getBoundingClientRect().bottom`), `${how}: the code under the card is on screen`)
    }
    await press(header)
    await change('Came', 8)
    await closes(thread, 'by a row')
    await press(header)
    await change('Changed', 4)
    await closes(header, 'by its button')
    await press(header)
    await change('Folded', 8)
    await ev(`${el(target + ' .file-head .name')}.click(); true`)
    await until(`!${el('#ght-seed-thread')}?.checkVisibility()`)
    await closes(thread, 'by a row of a folded file')
  }
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log(`PASS narrow-list ${width}`)
}
