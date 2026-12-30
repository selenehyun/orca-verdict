import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const seed = `{
  let host
  Object.defineProperty(window, 'orca', { configurable: true, get: () => host, set(value) {
    host = value
    const request = host.plugin.request
    const today = new Date()
    const day = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate()
    const state = { firstSeen: true, mapSeen: true, seen: ['pending', 'moved', 'gap', 'definition'], day }
    window.__guideWrites = []
    host.plugin.request = (name, input) => {
      if (name === 'guide.state') return Promise.resolve({ state })
      if (name === 'guide.claim' || name === 'guide.used') {
        __guideWrites.push([name, input])
        return Promise.resolve({ state, accepted: false })
      }
      return request(name, input)
    }
  } })
}`

export const farGap = `{
  const review = JSON.parse(sessionStorage.getItem('review-document'))
  review.files.unshift({ path: 'src/aaa.ts', status: 'added', hunks: [{
    header: '@@ -0,0 +1,140 @@',
    lines: Array.from({ length: 140 }, (_, i) => ({ type: 'add', newNo: i + 1, text: '// Seeded line ' + (i + 1) }))
  }] })
  sessionStorage.setItem('review-document', JSON.stringify(review))
}`

export async function scene({ ev, cdp, click, key, sleep, OUT, logs, kind }) {
  const wait = async (expr) => {
    for (let i = 0; i < 120; i++) {
      const result = await (typeof expr === 'function' ? expr() : ev(expr))
      if (result) return result
      await sleep(50)
    }
    assert.fail(`${expr}\n${await ev('document.body.innerText.slice(0, 900)')}\n${logs.join('\n')}`)
  }
  const press = async (selector) => click(...await wait(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)}), r = el?.getBoundingClientRect()
    if (!r?.width) return
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2]
    if (el.contains(document.elementFromPoint(x, y))) return [x, y]
  })()`))
  const shot = async (name) => writeFileSync(join(OUT, `guide-menu-${name}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}.png`),
    Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const gear = '.ac-gear'
  const disclosure = '[aria-controls="ac-guides"]'
  const row = (id) => `[data-anchor="guide.replay.${id}"]`
  const card = '.feature-guide'
  const close = () => key('Escape', 'Escape')
  const open = async () => {
    await press(gear)
    if (!(await ev(`document.querySelector('${disclosure}')?.ariaExpanded === 'true'`))) await press(disclosure)
  }
  const url = new URL(await ev('location.href'))
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (!kind) url.searchParams.set('order', 'many')
  await cdp('Page.navigate', { url: url.href })
  await wait("!!document.querySelector('.diff:not([hidden]) .view-line')")
  await sleep(350)
  await press(gear)
  await sleep(240)
  if (process.env.GUIDE_BEFORE) await shot('before')
  await press(disclosure)
  assert.equal(await ev("document.querySelectorAll('#ac-guides button').length"), 6)
  for (const id of ['pending', 'definition']) {
    assert.equal(await ev(`document.querySelector('${row(id)}').disabled`), true)
    if (id === 'pending') assert.match(await ev(`document.querySelector('${row(id)}').textContent`), /이 리뷰에 없음/)
    await press(row(id))
    assert.equal(await ev("document.querySelector('.ac-menu').hidden"), false)
    assert.equal(await ev(`!!document.querySelector('${card}')`), false)
  }

  const { root } = await cdp('DOM.getDocument')
  const { nodeId } = await cdp('DOM.querySelector', { nodeId: root.nodeId, selector: row('pending') })
  const { nodes } = await cdp('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })
  assert.match(nodes[0].name.value, /이 리뷰에 없음/, 'the disabled button exposes the reason to assistive technology')
  assert.ok(nodes[0].properties.some(({ name, value }) => name === 'disabled' && value.value))

  if (kind === 'moved') {
    const moved = `${card}[data-feature="moved"]`
    const cue = "!!document.querySelector('.ac.go:not([hidden])')?.checkVisibility({visibilityProperty:true, opacityProperty:true})"
    await press(row('moved'))
    await wait(`!!document.querySelector('${moved}')`)
    await close()
    await wait(cue)
    await open()
    await press(row('moved'))
    await wait(`!!document.querySelector('${moved}')`)
    assert.equal(await ev(cue), false)
  } else if (kind === 'definition') {
    const why = await ev(`document.querySelector('${row('definition')} small').textContent`)
    await shot('definition-unavailable')
    await close()
    const narrow = process.env.W === '320'
    if (narrow) {
      // Use a fully visible Split name for the F12 check after the narrow menu shot.
      await cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false })
    } else {
      // Capture a type before the guide list has been opened in this frame.
      await cdp('Page.reload')
      await wait("!!document.querySelector('.diff:not([hidden]) .view-line')")
    }
    await ev(`__handlers['symbols.find'] = async ({ want }) => {
      if (want === 'type') return { state: 'type', signature: 'cart: Cart', docs: '' }
      if (want !== 'definition') return { state: 'none' }
      window.__foundDefinition = true
      if (window.__checkDefinitionFocus) window.__definitionFocus = document.activeElement.matches('.ac-gear')
      return { state: 'found', places: [{ path: 'src/cart.ts', line: 3, col: 1, name: 'cart', text: 'const cart' }] }
    }`)
    const name = `[...document.querySelectorAll('.editor.modified .view-line span')].find(el => el.textContent === 'cart' && (() => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })())?.getBoundingClientRect().toJSON()`
    let previous
    const at = narrow ? await wait(async () => {
      const rect = await ev(name)
      // The new column puts the name beyond the old viewport. Wait for two matching positions there.
      const position = rect?.x > 320 ? [rect.x, rect.y, rect.width, rect.height].join() : undefined
      const settled = position && position === previous
      previous = position
      return settled && rect
    }) : await wait(name)
    if (narrow) {
      await click(at.x + at.width / 2, at.y + at.height / 2)
      await key('F12', 'F12')
    } else {
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x + at.width / 2, y: at.y + at.height / 2 })
      const hover = "[...document.querySelectorAll('.monaco-hover')].some(el => el.checkVisibility({visibilityProperty:true}) && el.textContent.includes('cart: Cart'))"
      await wait(hover)
      const painted = () => ev('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
      await painted()
      const bottom = await ev("document.querySelector('.diff').getBoundingClientRect().bottom")
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x + at.width / 2, y: bottom + 4 })
      await wait(`!(${hover})`)
      await painted()
      assert.equal(await ev('!!window.__foundDefinition'), false, 'hovering alone does not look up a definition for a seen guide')
      assert.equal(why, '정의를 확인한 이름 없음')
    }
    if (narrow) {
      await wait('window.__foundDefinition')
      await sleep(650)
    }
    await open()
    await wait(`document.querySelector('${row('definition')}')?.disabled === false`)
    await press(row('definition'))
    await wait(`!!document.querySelector('${card}[data-feature="definition"]')`)
    if (narrow) {
      await click(at.x + at.width / 2, at.y + at.height / 2)
      await wait("!!document.activeElement?.closest('.monaco-editor')")
      await ev('window.__checkDefinitionFocus = true')
      await key('F12', 'F12')
      await wait('window.__definitionFocus !== undefined')
      await wait(`!document.querySelector('${card}')`)
      assert.equal(await ev('window.__definitionFocus'), false, 'F12 in the code leaves focus away from View settings')
      assert.deepEqual(await ev('window.__guideWrites'), [])
      assert.equal(why, '정의를 확인한 이름 없음')
      console.log('PASS guide-menu definition')
      return
    }
  } else if (kind === 'gap') {
    const edge = '[data-anchor="gap.src/checkout.ts.0.bottom"]'
    await close()
    const last = await ev("document.querySelector('.diff').scrollTop")
    assert.equal(await ev(`document.querySelector('[data-anchor="code-file.src/checkout.ts"]').getBoundingClientRect().top
      > document.querySelector('.diff').getBoundingClientRect().bottom + document.querySelector('.diff').clientHeight`), true, 'the gap starts more than a screen away')
    assert.equal(await ev(`!!document.querySelector('${edge}')`), false, 'the far gap has not been drawn yet')
    await open()
    await press(row('gap'))
    await wait(`!!document.querySelector('${card}[data-feature="gap"]')`)
    assert.equal(await ev(`(() => {
      const end = document.querySelector('${edge}')?.getBoundingClientRect()
      return end?.height > 0 && end.bottom < document.querySelector('${card}').getBoundingClientRect().top
        && document.querySelector('.diff').scrollTop > ${last}
    })()`), true, 'replay went to the actual edge')
    await shot('gap')
  } else {
    await shot('list')
    await press(row('first'))
    await wait(`!!document.querySelector('${card}[data-first-step="1"]')`)
    await open()
    await press(row('map'))
    await wait(`!!document.querySelector('${card}:not([data-first-step], [data-feature])')`)
    assert.equal(await ev(`document.querySelectorAll('${card}').length`), 1, 'the map replaced the first guide')
    assert.equal(await ev("document.querySelector('.ac-menu').hidden"), true)
    await shot('map')
    await close()
    await press('[data-order-focus="toggle"]')
    await wait("__guideWrites.some(([name]) => name === 'guide.used')")
    await press('[data-order-focus="toggle"]')
    await ev('__guideWrites.length = 0')
    await open()
    await press(row('map'))
    await wait(`!!document.querySelector('${card}:not([data-first-step], [data-feature])')`)
  }
  await press(`${card} .icon-btn`)
  await wait(`!document.querySelector('${card}')`)
  assert.equal(await ev(`document.activeElement === document.querySelector('${gear}')`), true)
  assert.deepEqual(await ev('window.__guideWrites'), [], 'manual replay changes no guide state')
  if (!kind && process.env.W === '1200') {
    const glossary = readFileSync(new URL('../../src/i18n/GLOSSARY.md', import.meta.url), 'utf8')
    const words = glossary.split('\n').find(line => line.startsWith('| jump from a name to its declaration |')).split('|').map(cell => cell.trim())
    const names = []
    for (const lang of ['ja', 'fr']) {
      url.searchParams.set('locale', lang)
      await cdp('Page.navigate', { url: url.href })
      await wait("!!document.querySelector('.diff:not([hidden]) .view-line')")
      await open()
      names.push(await ev(`document.querySelector('${row('definition')} span').textContent`))
    }
    assert.deepEqual(names, [words[4], words[7]], 'Japanese and French use the glossary name')
  } else if (!kind) {
    await open()
    await press(row('map'))
    await wait(`!!document.querySelector('${card}')`)
    await press('[data-order-focus="toggle"]')
    await wait(`!document.querySelector('${card}')`)
    assert.deepEqual(await ev('window.__guideWrites'), [])
  }
  console.log('PASS guide-menu', kind ?? 'map')
}
