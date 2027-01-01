import assert from 'node:assert/strict'

export async function scene({ ev, cdp, key, sleep, click }) {
  const until = async expression => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expression)) return
      await sleep(30)
    }
    assert.fail(expression)
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 500, deviceScaleFactor: 1, mobile: false })
  const active = () => ev('document.activeElement.dataset.anchor ?? document.activeElement.className')
  for (const [name, box, first, last] of [['btn.ghMerge', '.gh-merge', 'merge.cancel', 'merge.go'], ['btn.ghSubmit', '.gh-submit', 'submit.text', 'btn primary']]) {
    const opener = `document.querySelector('[data-anchor="${name}"]')`
    const open = async () => {
      await until(`!!${opener}`)
      await ev(`${opener}.focus(); ${opener}.click(); true`)
      await until(`document.activeElement.dataset.anchor === '${first}'`)
    }
    await open()
    await key('Tab', 'Tab', 8)
    assert.equal(await active(), last, 'Shift+Tab wraps')
    await key('Tab', 'Tab')
    assert.equal(await active(), first, 'Tab wraps')
    await key('Escape', 'Escape')
    await until(`!document.querySelector('${box}') && document.activeElement === ${opener}`)
    await open()
    await click(...await ev(`(() => { const b = document.querySelector('${box} h2').getBoundingClientRect(); return [b.x + 9, b.y + 9] })()`))
    await key('Escape', 'Escape')
    assert.ok(await ev(`!document.querySelector('${box}')`), 'Escape closes it after a press on its title')
  }
  console.log('PASS merge-escape')
}
