import assert from 'node:assert/strict'

// A consent form can move the list, and a removed key its row, before the second press reaches Chrome.
export async function scene({ ev, cdp, key, sleep, mouse }) {
  const until = async (expression) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expression)) return
      await sleep(50)
    }
    assert.fail(expression)
  }
  const row = (name) => `document.querySelector('[data-key="${name}"]')`
  const point = (name, edge) => ev(`(() => {
    const button = ${row(name)}
    button.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    const r = button.getBoundingClientRect()
    return [Math.round(r.left + r.width / 2), Math.floor(${{ bottom: 'r.bottom - 6', top: 'r.top + 6' }[edge] ?? 'r.top + r.height / 2'})]
  })()`)
  const press = async (x, y, count = 1) => {
    await mouse('mousePressed', x, y, count)
    await mouse('mouseReleased', x, y, count, 0)
  }
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await until(`!!document.querySelector('[data-anchor="header.settings"]')`)
  await key('Escape', 'Escape')
  await ev(`window.__handlers['symbols.server'] = async ({ action }) =>
    action === 'enable' ? { state: 'confirm', version: '1.2.3', size: 2000000, sha256: 'example' } : { state: 'off' }`)
  const dialog = `document.querySelector('.cur-set [role="alertdialog"]')`
  const focus = `document.activeElement.dataset.key`
  const switches = () => ev(`[...document.querySelectorAll('.keys-win [role="switch"]')].filter(b => b.ariaChecked === 'true').map(b => b.dataset.key)`)
  for (const width of [1200, 320]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 2, mobile: false })
    // Cover both the same button and another one after the form changes the layout.
    for (const name of ['npmTypes', 'symbolServerBeta']) for (const edge of ['bottom', 'top']) {
      await ev(`document.querySelector('[data-anchor="header.settings"]').click()
        document.querySelector('[data-anchor="cursorSet.open"]').click()`)
      await until(`${row('npmTypes')}?.ariaDisabled === 'false' && ${row('symbolServerBeta')}?.matches(':enabled')`)
      const cancel = `${name}.cancel`
      const label = `${width}px ${name} ${edge}`
      const [x, y] = await point(name, edge)
      await mouse('mouseMoved', x, y, 0, 0)
      assert.equal(await ev(`document.elementFromPoint(${x}, ${y})?.closest('button')?.dataset.key`), name, `${label} starts under the mouse`)
      const before = await switches()
      await press(x, y)
      await until(`${focus} === '${cancel}'`)
      if (width === 1200 && edge === 'top') {
        assert.equal(await ev(`document.elementFromPoint(${x}, ${y})?.closest('button')?.dataset.key`), name, `${label}: second press is on the same button`)
      }
      await press(x, y, 2)
      assert.deepEqual(await switches(), before, `${label}: a double-click changes no switch`)
      assert.equal(await ev(focus), cancel, `${label}: Cancel keeps focus`)
      assert.equal(await ev(`${dialog}.querySelector('[data-key="${cancel}"]') !== null`), true, `${label}: the same consent stays open`)

      await press(...await point('cursor.answers'))
      await until(`${row('cursor.answers')}.ariaChecked === 'false'`)
      await key(' ', 'Space')
      await until(`${row('cursor.answers')}.ariaChecked === 'true'`)
      await press(...await point(cancel))
      await until(`!${dialog}`)

      await ev(`${row(name)}.focus()`)
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
      await until(`${focus} === '${cancel}'`)
      await key('Escape', 'Escape')
      await until(`!${dialog}`)
      await key('Escape', 'Escape')
      await until(`!document.querySelector('.cur-set')`)
    }
    // A removed key shows its Reset button, about where the Remove button was.
    await ev(`document.querySelector('[data-anchor="header.settings"]').click()
      document.querySelector('[data-anchor="keys.open"]').click()`)
    const keys = `${row('keys.nextFinding')}.closest('.keys-row')`
    const center = (name) => ev(`(() => {
      const r = ${keys}.querySelector('${name}').getBoundingClientRect()
      return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]
    })()`)
    const removed = `!${keys}.querySelector('.keys-reset').hidden`
    await press(...await center('.keys-remove'))
    await until(removed)
    const reset = await center('.keys-reset')
    await press(...reset, 2)
    await sleep(100)
    assert.equal(await ev(removed), true, `${width}px: a double-click on Remove does not reset the key`)
    await press(...reset)
    await until(`!(${removed})`)
    await key('Escape', 'Escape')
    await until(`!document.querySelector('.keys-win')`)
  }
  console.log('PASS settings-double-press: consent keeps the second press from reaching another row')
}
