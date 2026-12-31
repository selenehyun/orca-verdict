import assert from 'node:assert/strict'

export async function scene({ ev, cdp, key, sleep }, order) {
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
  await prepare()
  const active = order ? undefined : await wait("document.querySelector('.card')?.id.slice(5)")
  const row = `document.querySelector('[data-anchor="row.${active}"]')`
  if (!order) {
    await ev(`(() => {
      const r = JSON.parse(window.__ackBuffer())
      const current = r.findings.find(f => f.id === ${JSON.stringify(active)})
      const next = r.findings.find(f => f.id !== current.id && !f.decision)
      const decided = r.findings.find(f => f.decision)
      r.findings = [{ ...current, decision: undefined }, next, decided].filter(Boolean)
      window.__replace(JSON.stringify(r), true)
    })()`)
    await wait("document.querySelectorAll('.plist [data-anchor^=\"row.\"]').length < 4")
    await wait(`${row}?.checkVisibility()`)
    await ev(`${row}.scrollIntoView({block:'nearest'})`)
  }
  await ev(`window.__glideAnimate = Element.prototype.animate
    Element.prototype.animate = function(frames, options) {
      const animation = window.__glideAnimate.call(this, frames, options)
      if (animation.id === 'glide') { animation.pause(); animation.currentTime = 0 }
      return animation
    }`)
  try {
    if (order) await release()
    else await ev("document.querySelector('.card [data-anchor=\"btn.accept\"]').click()")
    const relevant = order
      ? "a.effect.target.closest('.plist') && a.effect.target.dataset.anchor?.startsWith('file.')"
      : "a.effect.target.closest('[inert]') && a.effect.getKeyframes().some(k => k.transform?.includes('scale(0.9)'))"
    await wait(`${moves}.some(a => ${relevant})`)
    assert.equal(await ev(`(() => {
      const a = ${moves}.find(a => ${relevant}), el = a.effect.target, start = el.getBoundingClientRect().y
      a.currentTime = a.effect.getTiming().duration / 2
      return el.getBoundingClientRect().y !== start
    })()`), true)
    if (!order) {
      await wait("document.querySelector('.workspace-toast-action button')")
      await ev("document.querySelector('.workspace-toast-action button').click()")
      await wait(`${row}?.checkVisibility()`)
    }
    await ev(`${moves}.forEach(a => a.finish())`)
    await wait(`!${moves}.length`)
    await wait("!document.querySelector('.panel > [inert][aria-hidden=true]')")
  } finally {
    await ev('Element.prototype.animate = window.__glideAnimate; delete window.__glideAnimate')
  }
  await prepare(true)
  if (order) {
    await release()
    await wait("!!document.querySelector('.plist [data-order-group=\"step:-1\"]')")
  } else {
    await ev("document.querySelector('.card [data-anchor=\"btn.accept\"]').click()")
    await wait(`!${row} || ${row}.closest('.section')?.dataset.anchor === 'section.decided'`)
  }
  assert.equal(await ev(`${moves}.length`), 0)
  console.log('PASS list-motion', order ? 'order' : 'decision')
}
