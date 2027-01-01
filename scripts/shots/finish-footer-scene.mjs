import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, sleep, key, mouse, OUT, mode }) {
  const until = async expression => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expression)) return
      await sleep(30)
    }
    assert.fail(expression)
  }
  const at = key => `document.querySelector('[data-anchor="${key}"]')`
  const box = ".summary"
  const corners = () => ev(`['finish.cancel','finish.send'].flatMap(key => { const {right, bottom} = document.querySelector('[data-anchor="' + key + '"]').getBoundingClientRect(); return [right, bottom] }).slice(1)`) // Cancel's right end follows the other button's weight
  await until(`!!${at('bar.send')}`)
  await cdp('Emulation.setEmulatedMedia', { features: [{name:'prefers-reduced-motion', value:'reduce'}] })
  await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 500, deviceScaleFactor: 1, mobile: false })
  await key('Escape', 'Escape')
  await ev(`${at('bar.send')}.click(); true`)
  await until(`!!document.querySelector('${box}')`)
  assert.ok(await ev(`(() => {const b = document.querySelector('${box}').getBoundingClientRect(); return Math.abs((b.top + b.bottom) / 2 - innerHeight / 2) < 1})()`), 'the first opening is centred')
  assert.ok(await ev("(() => { const box = document.querySelector('.summary'); return box.scrollHeight === box.clientHeight && box.scrollWidth === box.clientWidth })()"), 'nothing scrolls while it fits')
  if (mode === 'failed') {
    await ev(`__handlers['review.diskText'] = async () => ({text:window.__text});
      __handlers['review.handoff'] = () => new Promise((_, reject) => {
        window.__deliveryError = () => reject(new Error('The seeded terminal could not deliver this review. Open the terminal and check its status before trying again.'))
      });
      ${at('finish.send')}.click(); true`)
    await until('!!window.__deliveryError')
  }
  const [x, y] = await ev(`(() => { const b = ${at('finish.cancel')}.getBoundingClientRect(); return [Math.floor(b.x + b.width / 2), Math.floor(b.y + b.height / 2)] })()`)
  await mouse('mouseMoved', x, y, 0, 0)
  const was = await corners()
  if (mode === 'failed') {
    await ev('__deliveryError(); true')
    await until("!!document.querySelector('.summary [role=alert]')")
  } else {
    await ev(`const review = JSON.parse(window.__text);
      for (const finding of review.findings) finding.decision ??= {state:'accepted', at:'2026-12-18T10:00:00Z'};
      window.__replace(JSON.stringify(review)); true`)
    await until(`!${at('finish.finding')}`)
  }
  const {data} = await cdp('Page.captureScreenshot')
  writeFileSync(join(OUT, `finish-footer-${mode ?? 'decided'}.png`), Buffer.from(data, 'base64'))
  const now = await corners()
  assert.ok(was.every((y, i) => Math.abs(y - now[i]) < 1), `footer moved: ${was} → ${now}`)
  assert.equal(await ev(`document.elementFromPoint(${x}, ${y})?.closest('button')?.dataset.anchor`), 'finish.cancel')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 520, height: 900, deviceScaleFactor: 1, mobile: false })
  assert.ok(await ev("(() => {const b = document.querySelector('.summary').getBoundingClientRect(); return b.top > 100 && b.bottom < 800})()"), 'it follows a resized window')
  const inset = await ev("document.querySelector('.summary').getBoundingClientRect().right - document.querySelector('.summary .actions').getBoundingClientRect().right")
  assert.ok(Math.abs(inset - 17) < 1, `the footer respects the dialog padding: ${inset}`)
  console.log('PASS finish-footer')
}
