import assert from 'node:assert/strict'

export async function scene({ ev, cdp, key, sleep }) {
  const until = async expression => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expression)) return
      await sleep(30)
    }
    assert.fail(expression)
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 500, deviceScaleFactor: 1, mobile: false })
  const opener = `document.querySelector('[data-anchor="btn.ghMerge"]')`
  await until(`!!${opener}`)
  await ev(`${opener}.focus(); ${opener}.click(); true`)
  await until("document.activeElement.dataset.anchor === 'merge.cancel'")
  const active = () => ev('document.activeElement.dataset.anchor ?? document.activeElement.tagName')
  await key('Tab', 'Tab')
  assert.equal(await active(), 'merge.go')
  await key('Tab', 'Tab')
  const wrapped = await active()
  await key('Escape', 'Escape')
  const closed = await ev("!document.querySelector('.gh-merge')")
  assert.deepEqual([wrapped, closed], ['merge.cancel', true], 'Tab stays in the dialog so Escape reaches it')
  await until(`document.activeElement === ${opener}`)
  await ev(`${opener}.click(); true`)
  await until("document.activeElement.dataset.anchor === 'merge.cancel'")
  await key('Tab', 'Tab', 8)
  assert.equal(await active(), 'merge.go', 'Shift+Tab wraps the other way')
  await key('Escape', 'Escape')
  await until(`document.activeElement === ${opener}`)
  console.log('PASS merge-escape')
}
