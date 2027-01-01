import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, click, mouse, key, sleep, OUT }) {
  const query = selector => `document.querySelector(${JSON.stringify(selector)})`
  const frames = (n) => ev(`new Promise(done => {
    let left = ${n}
    const next = () => --left ? requestAnimationFrame(next) : done(true)
    requestAnimationFrame(next)
  })`)
  const wait = async (condition) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(condition)) return
      await sleep(30)
    }
    assert.fail(`Never reached ${condition}`)
  }
  const press = async (selector) => {
    const el = query(selector)
    await wait(el)
    await ev(`${el}.scrollIntoView({block:'center'})`)
    await frames(4)
    const point = await ev(`(() => {
      const e = ${el}, r = e.getBoundingClientRect()
      const point = [r.x + r.width / 2, r.y + r.height / 2]
      return e.contains(document.elementFromPoint(...point)) && point
    })()`)
    assert.ok(point, selector)
    await click(...point)
  }
  const shot = async (name) => {
    if (!process.env.SHOT_LAYOUT) return
    const { data } = await cdp('Page.captureScreenshot')
    writeFileSync(join(OUT, `settled-layout-${name}.png`), Buffer.from(data, 'base64'))
  }
  const sample = (expression) => ev(`{
    window.__layout = []
    window.__watchLayout = true
    requestAnimationFrame(function sample() {
      if (!window.__watchLayout) return
      const place = ${expression}
      if (place) window.__layout.push(place)
      requestAnimationFrame(sample)
    })
  }`)
  const stable = async (why) => {
    const seen = await ev('window.__watchLayout = false; window.__layout')
    assert.ok(seen.length >= 2, why)
    for (const [axis, initial] of seen[0].entries()) {
      assert.ok(seen.every(box => Math.abs(box[axis] - initial) <= 1), `${why}: ${JSON.stringify(seen)}`)
    }
  }

  await (await import('./settled-layout-' + process.argv[6] + '.mjs')).run({ ev, cdp, mouse, key, query, wait, press, frames, shot, sample, stable })
}
