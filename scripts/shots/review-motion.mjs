import assert from 'node:assert/strict'

export async function checkMotion(ev, selector, property, start, end, progress = 0.5) {
  const result = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    const read = () => {
      const value = getComputedStyle(el)[${JSON.stringify(property)}]
      return value === 'none' && ${JSON.stringify(property)} === 'rotate' ? 0 : parseFloat(value)
    }
    const motion = el.getAnimations()[0]
    if (!motion) return { middle: null, final: read() }
    motion.pause()
    motion.currentTime = motion.effect.getTiming().duration * ${progress}
    const middle = read()
    motion.finish()
    return { middle, final: read() }
  })()`)
  assert.ok(result.middle > Math.min(start, end) && result.middle < Math.max(start, end), JSON.stringify({ selector, ...result }))
  assert.equal(result.final, end)
}
