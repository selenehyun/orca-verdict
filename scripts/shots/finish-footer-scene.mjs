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
  const bottom = () => ev(`['finish.cancel','finish.send'].map(key => document.querySelector('[data-anchor="' + key + '"]').getBoundingClientRect().bottom)`)
  await until(`!!${at('bar.send')}`)
  await cdp('Emulation.setEmulatedMedia', { features: [{name:'prefers-reduced-motion', value:'reduce'}] })
  await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 500, deviceScaleFactor: 1, mobile: false })
  await key('Escape', 'Escape')
  await ev(`${at('bar.send')}.click(); true`)
  await until(`!!document.querySelector('${box}')`)
  assert.ok(await ev(`(() => {const b = document.querySelector('${box}').getBoundingClientRect(); return Math.abs((b.top + b.bottom) / 2 - innerHeight / 2) < 1})()`), 'the first opening is centred')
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
  const was = await bottom()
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
  const now = await bottom()
  assert.ok(was.every((y, i) => Math.abs(y - now[i]) < 1), `footer moved: ${was} → ${now}`)
  assert.equal(await ev(`document.elementFromPoint(${x}, ${y})?.closest('button')?.dataset.anchor`), 'finish.cancel')
  if (mode === 'failed') assert.equal(await ev("document.querySelector('.summary-body').scrollHeight > document.querySelector('.summary-body').clientHeight"), true)
  console.log('PASS finish-footer')
}
