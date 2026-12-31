import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, click, key, sleep, OUT }, thread) {
  const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const wait = async (expression) => {
    for (let i = 0; i < 100; i++) {
      const value = await ev(expression)
      if (value) return value
      await sleep(35)
    }
    assert.fail(`${expression} (focus: ${await ev('document.activeElement?.outerHTML.slice(0, 140)')})`)
  }
  const press = async (selector) => {
    const el = q(selector)
    await wait(el)
    const point = await wait(`(() => {
      const element = ${el}, b = element.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
      if (element.contains(document.elementFromPoint(x,y))) return [x,y]
      element.scrollIntoView({block:'center'})
    })()`)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point[0], y: point[1] })
    await ev('(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); return true })()')
    await click(...point)
  }
  if (thread) {
    await wait('window.__gh?.threads().some(x => x.id === "label-thread")')
    await ev('window.__gh.threads().find(x => x.id === "label-thread").isResolved = true')
    await press('.gh-pr button:last-child')
  }
  const initial = thread ? '#ght-label-thread .gh-disclosure' : '.diff .chip:not(.muted)'
  const id = thread ? 'ght-label-thread' : await wait(`${q(initial)}?.id`)
  const card = `#${id}`, open = thread ? initial : card
  const previous = thread ? undefined : await wait("document.querySelector('.diff .card')?.id")
  const copy = q('.card-motion-copy')
  const activate = async (selector) => {
    const el = q(selector)
    await wait(el)
    await ev(`${el}.focus({preventScroll:true})`)
    await press(selector)
  }
  const reset = () => thread ? activate(open) : activate(`#${previous}.chip`)
  const trigger = () => activate(thread ? initial : `${card}.chip`)

  await ev(`window.__motionAnimate = Element.prototype.animate
    Element.prototype.animate = function(frames, timing) {
      const a = window.__motionAnimate.call(this, frames, timing)
      if (Array.isArray(frames) && Object.hasOwn(frames[0] ?? {}, '--review-card-growth')) {
        a.pause()
        a.currentTime = 0
      }
      return a
    }`)
  try {
    await trigger()
    await wait(copy)
    const frame = await ev(`(() => {
      const layer = ${copy}, track = layer.parentElement
      const a = track.getAnimations()[0]
      a.pause(); a.currentTime = a.effect.getTiming().duration / 2
      const delta = parseFloat(getComputedStyle(track).getPropertyValue('--review-card-growth'))
      const rect = ${q(card)}.getBoundingClientRect()
      const edge = layer.lastElementChild.getBoundingClientRect()
      return [delta, rect.bottom - edge.bottom, layer.inert,
        layer.querySelectorAll('.editor').length, ${q(open)}.contains(document.activeElement)]
    })()`)
    assert.ok(frame[0] > 0 && frame[1] > 0, JSON.stringify(frame))
    assert.deepEqual(frame.slice(2), [true, 2, true])
    writeFileSync(join(OUT, `card-motion-${thread ? 'thread' : 'finding'}-middle.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
    await ev(`${copy}.parentElement.getAnimations()[0].finish()`)
    await wait(`!${copy}`)
    assert.equal(await ev(`!${q(card)}.closest('.host').style.clipPath`), true)
    await reset()
    await trigger()
    await wait(copy)
    await key('Tab', 'Tab')
    assert.equal(await ev(`!${copy} && !!${q(card)}`), true, 'another key ends the visual motion without closing the card')
  } finally {
    await ev('Element.prototype.animate = window.__motionAnimate; delete window.__motionAnimate')
  }
  await reset()
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await trigger()
  assert.equal(await ev(`!${copy} && ${q(open)}.contains(document.activeElement)`), true)
  console.log('PASS card-motion', thread ? 'thread' : 'finding')
}
