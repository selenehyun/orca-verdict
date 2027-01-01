import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, key, sleep, mouse, OUT, upper }) {
  const until = async (expression) => {
    for (let i = 0; i < 100; i++) {
      const result = await ev(expression)
      if (result) return result
      await sleep(30)
    }
    assert.fail(expression)
  }
  const row = key => `document.querySelector('[data-key="${key}"]')`
  const keyAtPointer = upper ? 'cursor.drag' : 'npmTypes'
  const shown = row(keyAtPointer)
  await until("!!document.querySelector('[data-anchor=\"header.settings\"]')")
  await key('Escape', 'Escape')
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await ev(`__handlers['symbols.server'] = () => new Promise(resolve => { window.__releaseServer = resolve }); true`)
  const open = () => ev(`document.querySelector('[data-anchor="header.settings"]').click();
    document.querySelector('[data-anchor="cursorSet.open"]').click(); true`)
  const shot = async (name) => writeFileSync(join(OUT, `settings-server-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await open()
  await until(`!!window.__releaseServer && ${shown}?.checkVisibility()`)
  assert.equal(await ev('document.activeElement.dataset.key'), 'cursor.drag', 'the list opens with its first switch focused')
  const [x, y] = await ev(`(() => {
    ${shown}.scrollIntoView({ block: 'center', behavior: 'instant' })
    const b = ${shown}.getBoundingClientRect()
    return [Math.floor(b.x + b.width / 2), Math.floor(b.y + b.height / 2)]
  })()`)
  const target = () => ev(`document.elementFromPoint(${x}, ${y})?.closest('button')?.dataset.key`)
  await mouse('mouseMoved', x, y, 0, 0)
  assert.equal(await target(), keyAtPointer)
  const top = () => ev(`${shown}.getBoundingClientRect().top`)
  const before = await top()
  const reply = "{state:'ready', installed:true, version:'1.2.3', update:true}"
  await ev(`window.__releaseServer(${reply}); window.__releaseServer = undefined; true`)
  await until(`!!${row('symbolServerBeta.update')}`)
  await shot(upper ? 'late-upper' : 'late')
  assert.equal(await target(), keyAtPointer, 'the server reply keeps the switch under the pointer')
  assert.ok(Math.abs(await top() - before) < 1, 'the switch stays at its original height')
  await key('Escape', 'Escape')
  await open()
  assert.equal(await ev(`!!${row('symbolServerBeta.update')}?.checkVisibility()`), true, 'reopen starts with the last answer')
  await until('!!window.__releaseServer')
  await ev(`window.__releaseServer(${reply}); true`)
  await shot(upper ? 'reopen-upper' : 'reopen')
  console.log('PASS settings-server-rows')
}
