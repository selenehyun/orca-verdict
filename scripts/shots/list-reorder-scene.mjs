import assert from 'node:assert/strict'

export async function scene({ ev, cdp, key, sleep }, order, decisionCase) {
  const wait = async (expr) => {
    for (let i = 0; i < 120; i++) {
      const value = await ev(expr)
      if (value) return value
      await sleep(40)
    }
    assert.fail(expr)
  }
  const prepare = async (reduced = false) => {
    if (order) {
      await ev(`(() => {
        const url = new URL(location.href)
        url.searchParams.set('order', 'review-md')
        history.replaceState(null, '', url)
        sessionStorage.clear()
        sessionStorage.setItem('hold-rules', '1')
        sessionStorage.setItem('first-pattern', 'apps/shop-admin/src/views/**')
      })()`)
      await cdp('Page.reload')
      await wait("typeof window.__releaseRules === 'function'")
    }
    if (reduced) await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await wait("document.querySelector('.plist')")
    if (await ev("document.body.classList.contains('list-collapsed')")) await key('b', 'KeyB')
    if (order) await ev("document.querySelector('[data-anchor=\"tab.files\"]').click()")
  }
  const release = () => ev("sessionStorage.removeItem('hold-rules'); window.__releaseRules()")
  const moves = "document.getAnimations().filter(a => a.id === 'glide')"
  const copies = "document.querySelectorAll('.panel > [inert][aria-hidden=true]')"
  const range = "[document.querySelector('.plist').scrollHeight, document.querySelector('.plist').scrollWidth]"
  const accept = "document.querySelector('.card [data-anchor=\"btn.accept\"]').click()"
  await prepare()
  const active = order ? undefined : await wait("document.querySelector('.card')?.id.slice(5)")
  const row = `document.querySelector('[data-anchor="row.${active}"]')`
  if (!order) {
    await ev(`(() => {
      const r = JSON.parse(window.__ackBuffer())
      const current = r.findings.find(f => f.id === ${JSON.stringify(active)})
      const next = r.findings.find(f => f.id !== current.id && !f.decision)
      const decided = r.findings.find(f => f.decision)
      if (${decisionCase === 'steps'}) {
        current.explain = undefined
        next.explain = { steps: [
          { id: 'claim', kind: 'claim', text: next.message },
          { id: 'late-check', kind: 'code', path: 'fixture/decision-step.ts', ref: 'head', line: 2, note: 'Missing line' }
        ] }
      } else current.explain = next.explain = undefined // checked steps draw the page again 250 ms later, which ends what is held here
      const extra = ${decisionCase === 'long'}
        ? Array.from({ length: 50 }, (_, i) => ({ ...current, id: 'list-extra-' + i, title: 'Finding ' + (i + 1), explain: undefined, thread: undefined, decision: undefined }))
        : []
      r.findings = [{ ...current, decision: undefined }, next, ...extra, decided].filter(Boolean)
      window.__replace(JSON.stringify(r), true)
    })()`)
    await wait(decisionCase === 'long' ? "document.querySelector('[data-anchor=\"row.list-extra-49\"]')" : "document.querySelectorAll('.plist [data-anchor^=\"row.\"]').length < 4")
    await wait(`${row}?.checkVisibility()`)
    await ev(`${row}.scrollIntoView({block:'nearest'})`)
  }
  if (decisionCase === 'steps') {
    const warning = "document.querySelector('.card .steps .step.unverified')"
    assert.equal(await ev(`!!${warning}`), false, 'the next card has not been checked yet')
    await ev(`(() => {
      const read = window.__handlers['file.read']
      window.__handlers['file.read'] = input => input.path === 'fixture/decision-step.ts'
        ? new Promise(resolve => { window.__releaseStep = () => resolve({ text: 'const example = 1' }) })
        : read(input)
      window.__glideAnimate = Element.prototype.animate
      Element.prototype.animate = function(frames, options) {
        const animation = window.__glideAnimate.call(this, frames, options)
        if (animation.id === 'glide' && this.closest('[inert]')) {
          animation.pause()
          animation.currentTime = 0
          window.__decisionFlight = animation
        }
        return animation
      }
    })()`)
    try {
      await ev(accept)
      await wait('window.__releaseStep && window.__decisionFlight?.playState === "paused"')
      const inFlight = await ev(`(async () => {
        const flight = window.__decisionFlight
        window.__releaseStep()
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
        const inFlight = flight.playState === 'paused' && !${warning}
        if (inFlight) flight.finish()
        return inFlight
      })()`)
      assert.ok(inFlight, 'the next step check lets the decision flight finish')
      await wait(`!!${warning}`)
    } finally {
      await ev('Element.prototype.animate = window.__glideAnimate; delete window.__glideAnimate')
    }
    console.log('PASS list-motion decision steps')
    return
  }
  await ev(`window.__glideAnimate = Element.prototype.animate
    Element.prototype.animate = function(frames, options) {
      const animation = window.__glideAnimate.call(this, frames, options)
      if (animation.id === 'glide') { animation.pause(); animation.currentTime = 0 }
      return animation
    }`)
  try {
    if (decisionCase === 'long') {
      assert.ok(await ev(`document.querySelector('[data-anchor="fold.decided"]').getBoundingClientRect().top >= document.querySelector('.plist').getBoundingClientRect().bottom`), 'Decided is below the list viewport')
      await ev(accept)
      assert.equal(await ev(`${copies}.length`), 1, 'the visible row flies even when Decided is off screen')
      assert.equal(await ev(`${moves}.some(a => a.effect.target.closest('[inert]') && a.effect.getKeyframes().some(k => k.opacity === '0'))`), true)
      await ev(`${moves}.forEach(a => a.finish())`)
      await wait(`!${copies}.length`)
      // A real press on a row that moves after a decision: it holds still under the pointer, and its card opens.
      await ev(accept)
      const spot = `(() => {
        for (const a of ${moves}) {
          a.currentTime = 40
          const row = a.effect.target, { x, y, width, height } = row.getBoundingClientRect(), at = [x + width / 2, y + height / 2]
          if (row.dataset.anchor?.startsWith('row.list-extra-') && row.ariaCurrent !== 'true' && new DOMMatrix(getComputedStyle(row).transform).f && row.contains(document.elementFromPoint(...at))) return [...at, row.dataset.anchor.slice(4)]
        }
      })()`
      const [x, y, id] = await wait(spot)
      const top = `document.querySelector('[data-anchor="row.${id}"]').getBoundingClientRect().top`, before = await ev(top)
      const mouse = (type) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
      await ev(`${moves}.forEach(a => { a.playbackRate = 1e-6; a.play() })`) // on their way again, as good as still
      await mouse('mousePressed')
      await sleep(60)
      assert.deepEqual(await ev(`[...new Set(${moves}.map(a => a.playState))]`), ['paused'], 'a press holds every row')
      // Until the press comes it goes on by a hair, however slow it is made.
      const held = await ev(top)
      assert.ok(Math.abs(held - before) < 0.01, `a press holds the row still: ${held}, ${before}`)
      await mouse('mouseReleased')
      await wait(`document.querySelector('.card')?.id === 'card-${id}' && !${moves}.length`)
      console.log('PASS list-motion decision long')
      return
    }
    if (order) await release()
    else await ev(accept)
    const relevant = order
      ? "a.effect.target.closest('.plist') && a.effect.target.dataset.anchor?.startsWith('file.')"
      : "a.effect.target.closest('[inert]') && a.effect.getKeyframes().some(k => k.transform?.includes('scale(0.9)'))"
    await wait(`${moves}.some(a => ${relevant})`)
    const during = await ev(range)
    assert.equal(await ev(`(() => {
      const a = ${moves}.find(a => ${relevant}), el = a.effect.target, start = el.getBoundingClientRect().y
      a.currentTime = a.effect.getTiming().duration / 2
      return el.getBoundingClientRect().y !== start
    })()`), true)
    if (!order) {
      assert.equal(await ev(`${copies}.length`), 1, 'only the decided finding is copied')
      assert.equal(await ev(`${copies}[0].querySelectorAll('[id], [name], [data-anchor], [data-now], [data-now-row], [data-key], [data-kept]').length`), 0)
      await wait("document.querySelector('.workspace-toast-action button')")
      await ev("document.querySelector('.workspace-toast-action button').click()")
      await wait(`${row}?.checkVisibility()`)
      await wait(`${moves}.length`)
      await ev("document.querySelector('.plist').style.height = '100px'; document.querySelector('.plist').style.flex = 'none'")
    } else {
      await ev("window.__on.theme.forEach(fn => fn())")
    }
    await wait(`!${moves}.length`)
    assert.equal(await ev(`${copies}.length`), 0)
    if (order) assert.deepEqual(await ev(range), during, 'sorting never extends the scroll range')
    else await ev("document.querySelector('.plist').style.cssText = ''")
  } finally {
    await ev('Element.prototype.animate = window.__glideAnimate; delete window.__glideAnimate')
  }
  await prepare(true)
  if (order) {
    await release()
    await wait("!!document.querySelector('.plist [data-order-group=\"step:-1\"]')")
  } else {
    await ev(accept)
    await wait(`!${row} || ${row}.closest('.section')?.dataset.anchor === 'section.decided'`)
  }
  assert.equal(await ev(`${moves}.length`), 0)
  console.log('PASS list-motion', order ? 'order' : 'decision')
}
