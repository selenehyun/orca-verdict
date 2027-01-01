import assert from 'node:assert/strict'

export async function scene({ ev, key, sleep, logs, gallery }) {
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    throw new Error(`Timed out: ${expr}\n${logs.slice(-5).join('\n')}`)
  }
  const press = async (anchor) => {
    const at = `document.querySelector('[data-anchor="${anchor}"]')`
    await wait(`!!${at}`)
    await ev(`${at}.click()`)
  }
  await wait("!!document.querySelector('.diff .view-line')")
  await ev(`(() => {
    const layers = ['ac', 'ac-dim', 'ac-tag in', 'ac-cap in', 'ac-det in', 'ac-ask'].map((className) => {
      const el = document.createElement('div')
      el.className = className
      el.setAttribute('aria-hidden', 'true')
      return el
    })
    const nested = document.createElement('div')
    nested.append(layers.at(-1))
    document.body.append(...layers.slice(0, -1), nested)
    window.wideCursor = () => [document.body.classList.contains('wide-open'), ...layers.map((el) => getComputedStyle(el).visibility)]
  })()`)
  const check = async (open) => {
    await wait(`document.querySelector('.wide').hidden === ${!open}`)
    assert.deepEqual(await ev('wideCursor()'), [open, ...Array(6).fill(open ? 'hidden' : 'visible')])
  }
  await check(false)
  if (gallery) {
    await press('screens:src/ui/OrderSummary.tsx')
    await press('screens.wide:src/ui/OrderSummary.tsx')
  } else {
    await press('tab.conversation')
    await press('convwide.general')
    await check(true)
    await press('convwide.bot')
  }
  await check(true)
  await key('Escape', 'Escape')
  await check(false)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS wide-cursor')
}
