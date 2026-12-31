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
  const diff = q('.diff')
  const wheelTo = async (selector, y) => {
    await wait(q(selector))
    for (let i = 0; i < 4; i++) {
      const [x, wheelY, deltaY, top] = await ev(`(() => {
        const diff = ${diff}, bounds = diff.getBoundingClientRect()
        const delta = ${q(selector)}.getBoundingClientRect().top - ${y}
        return [bounds.right - 48, (bounds.top + bounds.bottom) / 2,
          Math.min(diff.scrollHeight - diff.clientHeight - diff.scrollTop, Math.max(-diff.scrollTop, delta)), diff.scrollTop]
      })()`)
      if (Math.abs(deltaY) < 4) return
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y: wheelY, deltaX: 0, deltaY })
      await wait(`${diff}.scrollTop !== ${top}`)
      await ev('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))')
    }
    await wait(`Math.abs(${q(selector)}.getBoundingClientRect().top - ${y}) < 4`)
  }
  const press = async (selector) => {
    const el = q(selector)
    const pointAt = `(() => {
      const element = ${el}
      if (!element) return false
      const b = element.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
      return element.contains(document.elementFromPoint(x, y)) && [x, y]
    })()`
    await wait(`${diff}.checkVisibility({ opacityProperty: true }) && ${el}?.getBoundingClientRect().height > 0`)
    if (!await ev(pointAt)) await wheelTo(selector, 400)
    await click(...await wait(pointAt))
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
  const reset = () => thread ? press(open) : press(`#${previous}.chip`)
  const trigger = () => press(thread ? initial : `${card}.chip`)
  const focus = thread ? `${q(open)}.contains(document.activeElement)` : 'document.activeElement === document.body'
  const step = (time) => ev(`window.__cardAnimations.forEach(a => { a.currentTime = ${time} })`)
  const finish = () => ev('window.__cardAnimations[0].finish()')
  const shot = async (name) => writeFileSync(join(OUT, `card-motion-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))

  await ev(`window.__motionAnimate = Element.prototype.animate
    window.__cardAnimations = []
    Element.prototype.animate = function(frames, timing) {
      const a = window.__motionAnimate.call(this, frames, timing)
      if (document.querySelector('.card-motion-copy') && timing?.duration === 150) {
        a.pause()
        a.currentTime = 0
        window.__cardAnimations.push(a)
      }
      return a
    }`)
  try {
    await trigger()
    await wait(copy)
    await step(75)
    const frame = await ev(`(() => {
      const layer = ${copy}, code = layer.lastElementChild
      const rect = ${q(card)}.getBoundingClientRect()
      const edge = layer.firstElementChild.getBoundingClientRect()
      return [parseFloat(getComputedStyle(code).translate.split(' ')[1]), rect.bottom - edge.top,
        layer.inert, layer.querySelectorAll('.editor').length, ${focus}, layer.querySelectorAll('[id],[data-anchor],[data-key]').length]
    })()`)
    assert.ok(frame[0] > 0 && frame[1] > 0, JSON.stringify(frame))
    assert.deepEqual(frame.slice(2), [true, 2, true, 0])
    await shot(`${thread ? 'thread' : 'finding'}-middle`)
    await step(149)
    const remaining = await ev(`${q(card)}.getBoundingClientRect().bottom - ${copy}.firstElementChild.getBoundingClientRect().top`)
    assert.ok(Math.abs(remaining) < 1, `the lower edge reaches the card: ${remaining}px away`)
    await finish()
    await wait(`!${copy}`)
    await reset()
    await ev('window.__cardAnimations.length = 0')
    await trigger()
    await wait(copy)
    await key('Tab', 'Tab')
    assert.equal(await ev(`!${copy} && !!${q(card)}`), true, 'another key ends the visual motion without closing the card')

    await reset()
    await ev('window.__cardAnimations.length = 0')
    await trigger()
    await wait(copy)
    await step(75)
    const [x, y] = await wait(`(() => {
      for (const button of ${q(card)}.querySelectorAll('button:enabled')) {
        const b = button.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
        if (!button.contains(document.elementFromPoint(x, y))) continue
        button.addEventListener('click', (e) => { e.stopPropagation(); window.__cardPress = e.isTrusted }, { once: true })
        return [x, y]
      }
    })()`)
    await ev('window.__cardAnimations.forEach(a => { a.playbackRate = 0.05; a.play() })')
    const mouse = (type) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
    await mouse('mousePressed')
    await sleep(60)
    assert.equal(await ev(`!!${copy} && window.__cardAnimations.every(a => a.playState === 'paused')`), true, 'a press on a button in the growing card holds the motion still')
    await mouse('mouseReleased')
    await wait(`window.__cardPress && !${copy}`)

    if (!thread) {
      const path = 'src/api/retry.ts'
      const near = '#card-near', above = '#card-above', below = '#card-below'
      await ev(`(() => {
        const review = JSON.parse(window.__text), file = review.files.find(f => f.path === '${path}')
        const hunk = file.hunks.at(-1)
        const old = Math.max(...hunk.lines.map(line => line.oldNo || 0)), next = Math.max(...hunk.lines.map(line => line.newNo || 0))
        for (let i = 1; i <= 5000; i++) hunk.lines.push({ type:'ctx', oldNo:old+i, newNo:next+i, text:'Fixture '+i })
        review.findings = [['above',14],['near',24],['below',30]].map(([id,line]) => ({
          id, file:'${path}', line, title:'Finding '+id, message:'Check how this retry handles a timeout.', severity:'warning', thread:[],
          ...(id === "near" && { explain: { requests: [], steps: [
            { id:"retry-code", kind:"code", path:"${path}", ref:"head", line:24, note:"Check how this retry handles a timeout." }
          ] } })
        }))
        window.__replace(JSON.stringify(review), true)
      })()`)
      const select = async (id, selector) => {
        await wait(q(`[data-anchor="row.${id}"]`))
        await ev(`${q(`[data-anchor="row.${id}"]`)}.click()`)
        await wait(q(`${selector}.card`))
      }
      await select('below', below)
      await wheelTo(near, 400)
      await ev('window.__cardAnimations.length = 0')
      await press(`${near}.chip`)
      await sleep(75)
      const firstOpeningSurvives = await ev(`!!${copy}`)
      assert.equal(await ev(focus), true, 'opening a finding by mouse restores page focus')
      if (firstOpeningSurvives) {
        await cdp('Emulation.setDeviceMetricsOverride', { width: 1199, height: 900, deviceScaleFactor: 1, mobile: false })
        await wait(`!${copy}`)
        await cdp('Emulation.clearDeviceMetricsOverride')
      }

      await select('above', above)
      await wheelTo(above, 150)
      await shot('above-before')
      const before = await ev(`${q(near)}.getBoundingClientRect().top`)
      await ev('window.__cardAnimations.length = 0')
      await press(`${near}.chip`)
      await wait(q(`${near}.card`))
      const after = await ev(`${q(near)}.getBoundingClientRect().top`)
      assert.ok(after < before - 8, 'the upper card folds and the new card opens from its final place')
      const shiftedOpeningHasCopy = await ev(`!!${copy} || window.__cardAnimations.length > 0`)
      assert.deepEqual({ firstOpeningSurvives, shiftedOpeningHasCopy }, {
        firstOpeningSurvives: true, shiftedOpeningHasCopy: false,
      }, "step checks wait for the first motion, and a shifting card opens without a copy")
      await shot('above-after')

      await select('below', below)
      await wheelTo(near, 400)
      await press(`${near}.chip`)
      await wait(copy)
      await ev(`(() => {
        const r = JSON.parse(window.__text)
        r.findings.find(f => f.id === 'near').title = 'Updated finding'
        window.__replace(JSON.stringify(r))
      })()`)
      await wait(`${q(near)}?.textContent.includes('Updated finding') && !${copy}`)
    }
  } finally {
    await ev('Element.prototype.animate = window.__motionAnimate; delete window.__motionAnimate')
  }
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  if (thread) await reset()
  else {
    const below = q('[data-anchor="row.below"]')
    await ev(`${below}.click()`)
    // Monaco can move the chip one frame after the page scrolls.
    await wait(`(async () => {
      const top = () => ${q('#card-near.chip')}?.getBoundingClientRect().top
      const was = top()
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
      return was !== undefined && top() === was
    })()`)
  }
  if (thread) await trigger()
  else await press('#card-near.chip')
  const opened = thread ? `${q(open)}.getAttribute('aria-expanded') === 'true'` : q('#card-near.card')
  assert.equal(await ev(`!!(${opened}) && !${copy} && ${focus}`), true, 'the card opens with its usual focus and without motion')
  console.log('PASS card-motion', thread ? 'thread' : 'finding')
}
