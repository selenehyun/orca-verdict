import assert from 'node:assert/strict'

// Check the rows as the pointer crosses their borders and then rests. The preview must never move its own hit target.
export async function scene({ ev, cdp, key, sleep, mouse }) {
  const until = async (expression) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expression)) return
      await sleep(50)
    }
    assert.fail(expression)
  }
  const anchor = (name) => `document.querySelector('[data-anchor="${name}"]')`
  const press = (name) => ev(`${anchor(name)}.click(); true`)
  const move = (x, y) => mouse('mouseMoved', x, y, 0, 0)
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await until(`!!${anchor('header.settings')}`)
  await key('Escape', 'Escape')
  await ev(`window.__handlers['symbols.server'] = async () => ({ state: 'ready', installed: true, version: '1.2.3' }); true`)
  for (const [width, height, name, selector] of [
    [1200, 900, 'cursorSet', '.cur-list button[role="switch"]'],
    [1200, 420, 'cursorSet', '.cur-list button[role="switch"]'],
    [320, 900, 'cursorSet', '.cur-list button[role="switch"]'],
    [320, 900, 'editorSet', '.ed-part']
  ]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
    await move(2, 2)
    await press('header.settings')
    await press(name + '.open')
    await until(name === 'cursorSet'
      ? `!!document.querySelector('[data-key="symbolPackageBeta"]:enabled') && !document.querySelector('[data-key="cursor.use"]')?.disabled`
      : `!!document.querySelector('.ed-part')`)
    const rows = `[...document.querySelectorAll(${JSON.stringify(selector)})]`
    const snapshot = (count) => ev(`new Promise((done) => {
      const frames = [], rows = ${rows}
      const rect = (el) => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y, width, height] }
      function frame() {
        const scroll = [...document.querySelectorAll('.cur-set, .cur-list')].map(el => el.scrollTop)
        frames.push({ box: rect(document.querySelector('.keys-win')), rows: rows.map(rect), scroll, hovered: rows.findIndex(el => el.matches(':hover')) })
        if (frames.length === ${count}) done(frames)
        else requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })`)
    const count = await ev(`${rows}.length`)
    assert.ok(count >= 6)
    for (let i = 0; i < count - 1; i++) {
      await ev(`${rows}[${i}].scrollIntoView({ block: 'center', behavior: 'instant' }); true`)
      const { box, rows: places, scroll } = (await snapshot(2)).at(-1)
      const [left, top, rowWidth, rowHeight] = places[i]
      const below = places[i + 1][1]
      const x = Math.floor(left + rowWidth / 2)
      const label = `${width}×${height} ${name}, rows ${i + 1} and ${i + 2}`
      for (const [y, hovered] of [[Math.ceil(top + rowHeight) - 2, i], [Math.ceil(below) + 2, i + 1]]) {
        await move(x, y)
        const frames = await snapshot(5)
        assert.deepEqual(frames, Array(5).fill({ box, rows: places, scroll, hovered }), `${label}, pointer at ${x},${y}`)
      }
    }
    await key('Escape', 'Escape')
  }
  console.log('PASS settings-hover: the window, rows and hit target stay still')
}
