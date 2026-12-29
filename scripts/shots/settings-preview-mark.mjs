import assert from 'node:assert/strict'

export async function checkMark(ev, selector, forced = false) {
  assert.deepEqual(await ev(`(async () => {
    const dialog = document.querySelector('.keys-win')
    const marks = dialog.querySelectorAll('.settings-preview-mark')
    if (marks.length !== 1) return { count: marks.length }
    const [mark] = marks
    await Promise.all([...mark.getAnimations(), ...dialog.getAnimations(), ...dialog.parentElement.getAnimations()]
      .map((animation) => animation.finished.catch(() => {})))
    const setting = dialog.querySelector(${JSON.stringify(selector)})
    const r = mark.getBoundingClientRect(), s = setting.getBoundingClientRect(), w = dialog.getBoundingClientRect()
    const style = getComputedStyle(mark)
    const swatch = document.createElement('span')
    swatch.style.color = ${forced} ? 'CanvasText' : 'var(--orca-foreground)'
    dialog.append(swatch)
    const rightColor = style.borderLeftColor === getComputedStyle(swatch).color
    swatch.remove()
    const scroller = dialog.querySelector('.cur-set').getBoundingClientRect()
    const list = mark.parentElement.getBoundingClientRect()
    const offset = [r.top - s.top, r.height - s.height, r.left - w.left].map((distance) => Number(distance.toFixed(2)) + 0)
    const top = Math.max(scroller.top, list.top, w.top), bottom = Math.min(scroller.bottom, list.bottom, w.bottom)
    return { count: marks.length, square: style.borderRadius === '0px', width: r.width, offset,
      visible: ${forced} ? r.top >= top && r.bottom <= bottom : r.bottom > top && r.top < bottom, rightColor }
  })()`), { count: 1, square: true, width: 2, offset: [0, 0, 1], visible: true, rightColor: true }, `the mark belongs to ${selector}`)
}

export async function moveMark(ev, selector, reduced = false) {
  const result = await ev(`(async () => {
    const mark = document.querySelector('.settings-preview-mark')
    const target = document.querySelector(${JSON.stringify(selector)})
    const start = mark.getBoundingClientRect()
    const top = target.closest('.ed-part')?.getBoundingClientRect().top ?? target.getBoundingClientRect().top
    let animation
    const animate = mark.animate
    mark.animate = (...args) => {
      animation = animate.apply(mark, args)
      animation.pause()
      animation.currentTime = animation.effect.getTiming().duration / 2
      return animation
    }
    try {
      target.focus({ preventScroll: true })
      await new Promise(requestAnimationFrame)
    } finally {
      delete mark.animate
    }
    const middle = mark.getBoundingClientRect()
    const same = mark === document.querySelector('.settings-preview-mark')
    if (animation) {
      animation.play()
      await animation.finished
    }
    const end = mark.getBoundingClientRect()
    return { same, moved: Math.abs(start.top - end.top) > 1, atTarget: Math.abs(end.top - top) < 0.02, animated: !!animation,
      between: middle.top > Math.min(start.top, end.top) && middle.top < Math.max(start.top, end.top),
      heightCorrect: ${reduced} ? middle.height === end.height : start.height === end.height || (middle.height > Math.min(start.height, end.height) && middle.height < Math.max(start.height, end.height)) }
  })()`)
  assert.deepEqual(result, { same: true, moved: true, atTarget: true, animated: !reduced, between: !reduced, heightCorrect: true })
}
