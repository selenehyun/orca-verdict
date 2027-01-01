import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, key, sleep, mouse, OUT }) {
  const until = async (expression) => {
    for (let i = 0; i < 100; i++) {
      const result = await ev(expression)
      if (result) return result
      await sleep(30)
    }
    assert.fail(expression)
  }
  const row = key => `document.querySelector('[data-key="${key}"]')`
  const shown = row('npmTypes')
  await until("!!document.querySelector('[data-anchor=\"header.settings\"]')")
  await key('Escape', 'Escape')
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await ev(`__handlers['symbols.server'] = () => new Promise(resolve => { window.__releaseServer = resolve }); true`)
  const open = () => ev(`document.querySelector('[data-anchor="header.settings"]').click();
    document.querySelector('[data-anchor="cursorSet.open"]').click();
    [document.querySelector('.keys-win').checkVisibility({ visibilityProperty: true }), !!document.querySelector('.cur-list').checkVisibility()]`)
  const shot = async (name) => writeFileSync(join(OUT, `settings-server-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  assert.deepEqual(await open(), [false, false], 'no window without its list')
  await until(`!!window.__releaseServer && ${shown}?.checkVisibility()`)
  assert.equal(await ev('document.activeElement.dataset.key'), 'cursor.drag', 'the list opens with its first switch focused')
  const [x, y] = await ev(`(() => {
    ${shown}.scrollIntoView({ block: 'center', behavior: 'instant' })
    const b = ${shown}.getBoundingClientRect()
    return [Math.floor(b.x + b.width / 2), Math.floor(b.y + b.height / 2)]
  })()`)
  const target = () => ev(`document.elementFromPoint(${x}, ${y})?.closest('button')?.dataset.key`)
  await mouse('mouseMoved', x, y, 0, 0)
  assert.equal(await target(), 'npmTypes')
  // The switch, and the window around it.
  const places = () => ev(`[${shown}, document.querySelector('.keys-win')].flatMap((x) => { const b = x.getBoundingClientRect(); return [b.top, b.bottom] })`)
  const before = await places()
  const reply = "{state:'ready', installed:true, version:'1.2.3', update:true}"
  await ev(`window.__releaseServer(${reply}); window.__releaseServer = undefined; true`)
  await until(`!!${row('symbolServerBeta.update')}`)
  await shot('late')
  assert.equal(await target(), 'npmTypes', 'the server reply keeps the switch under the pointer')
  const after = await places()
  assert.ok(before.every((y, i) => Math.abs(y - after[i]) < 1), `moved: ${before} → ${after}`)
  await key('Escape', 'Escape')
  assert.deepEqual(await open(), [true, true])
  assert.equal(await ev(`!!${row('symbolServerBeta.update')}?.checkVisibility()`), true, 'reopen starts with the last answer')
  assert.equal(await ev('document.activeElement.dataset.key'), 'cursor.drag', 'and with its first switch focused')
  await until('!!window.__releaseServer')
  await ev(`window.__releaseServer(${reply}); true`)
  await shot('reopen')
  console.log('PASS settings-server-rows')
}
