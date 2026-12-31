import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const seed = `{
  let host
  Object.defineProperty(window, 'orca', { configurable: true, get: () => host, set(value) {
    host = value
    const { request } = host.plugin
    const state = JSON.parse(sessionStorage.featureGuide ?? '{"firstSeen":true,"mapSeen":true,"seen":[]}')
    window.__featureClaims = []
    host.plugin.request = async (name, input) => {
      if (name === 'guide.state') return { state }
      if (name === 'guide.claim' || name === 'guide.used') {
        const feature = input.feature
        if (!feature) return { state, accepted: false }
        const day = new Date()
        const today = day.getFullYear() * 10000 + (day.getMonth() + 1) * 100 + day.getDate()
        const accepted = !state.seen.includes(feature) && (name === 'guide.used' || state.day !== today)
        if (name === 'guide.claim') {
          __featureClaims.push(feature)
          if (accepted && !sessionStorage.featureGuide) await new Promise(resolve => { window.__grantFeature = resolve })
        }
        if (accepted) {
          state.seen.push(feature)
          if (name === 'guide.claim') state.day = today
          sessionStorage.featureGuide = JSON.stringify(state)
          if (name === 'guide.used') for (const tell of __pon['guide.claimed'] ?? []) tell({ owner: 'frame', state, used: feature })
        }
        return { state, accepted }
      }
      return request(name, input)
    }
  } })
}`

export async function scene({ ev, cdp, click, drag, mouse, key, sleep, MOD, OUT, logs, kind }) {
  const wait = async (condition) => {
    for (let i = 0; i < 120; i++) {
      const result = await ev(condition)
      if (result) return result
      await sleep(50)
    }
    assert.fail(`${kind}: ${condition}\n${await ev('document.body.innerText.slice(0, 900)')}\n${logs.join('\n')}`)
  }
  const card = '.feature-guide'
  const any = `!!document.querySelector('${card}')`
  const shown = `!!document.querySelector('${card}[data-feature="${kind}"]')`
  const readingPlace = `[document.querySelector('.diff').scrollTop, document.activeElement?.outerHTML.split('>')[0]]`
  const place = () => ev(readingPlace)
  const hit = (selector) => wait(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(el => {
    const r = el.getBoundingClientRect()
    return [el, r.left + r.width / 2, r.top + r.height / 2]
  }).find(([el, x, y]) => el.contains(document.elementFromPoint(x, y)))?.slice(1)`)
  const settled = () => wait('!window.__featureScrolling')
  const setup = async () => {
    await wait("!!document.querySelector('.diff .view-line')")
    await ev(`(() => {
      const pane = document.querySelector('.diff')
      pane.addEventListener('scroll', () => { window.__featureScrolling = true })
      pane.addEventListener('scrollend', () => {
        window.__featureScrolling = false
        window.__featureScrollEnds = (window.__featureScrollEnds ?? 0) + 1
      })
    })()`)
  }
  const target = '[data-move-side=new] .moved-place'
  const edge = '.gap-edge[data-anchor="gap.src/checkout.ts.2.bottom"]'
  const position = async () => {
    const selector = kind === 'moved' ? target : kind === 'gap' ? edge : '.editor.modified .view-line'
    await wait(`!!document.querySelector(${JSON.stringify(selector)})`)
    if (kind === 'moved' || kind === 'gap') {
      await ev(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: 'center', behavior: 'instant' })`)
      await sleep(220)
      await settled()
    }
  }
  const namePoint = async (word = 'cart', direction, point) => {
    await ev(`__handlers['symbols.find'] = async ({ want, quiet, spot }) => {
      if (want === 'type') (window.__typedNames ??= []).push(spot.word)
      if (want === 'type') return spot.word === 'cart' ? { state: 'type', signature: 'cart: Cart', docs: 'A seeded value.' } : { state: 'none' }
      if (quiet) (window.__quietDefinitions ??= []).push(spot.word)
      if (quiet && window.__holdDefinition) await new Promise(done => { window.__finishDefinition = done })
      if (window.__definitionKind === 'library') return { state: 'library', name: 'typescript' }
      return { state: 'found', places: [{ path: 'src/cart.ts', line: 3, col: 1, name: 'cart', text: 'const cart' }],
        ...(window.__definitionKind === 'self' ? { self: true } : {}) }
    }`)
    if (word === 'cart') return wait(`[...document.querySelectorAll('.editor.modified .view-line span')].filter(el => el.textContent === 'cart').map(el => {
      const r = el.getBoundingClientRect()
      return [el, r.left + r.width / 2, r.top + r.height / 2]
    }).find(([el, x, y]) => el.contains(document.elementFromPoint(x, y)))?.slice(1)`)
    return wait(`(() => {
      const word = ${JSON.stringify(word)}
      const direction = ${JSON.stringify(direction)}
      const origin = ${JSON.stringify(point)}
      const hits = []
      for (const row of document.querySelectorAll('.editor.modified .view-line')) {
        const nodes = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
        for (let node; node = nodes.nextNode();) {
          const at = node.textContent.indexOf(word)
          if (at < 0 || /[\\w$]/.test(node.textContent[at - 1] ?? '') || /[\\w$]/.test(node.textContent[at + word.length] ?? '')) continue
          const range = document.createRange()
          range.setStart(node, at)
          range.setEnd(node, at + word.length)
          const r = range.getBoundingClientRect()
          const x = r.left + r.width / 2, y = r.top + r.height / 2
          if (!row.contains(document.elementFromPoint(x, y))) continue
          if (origin && !(direction === 'down' ? y > origin[1] : direction === 'up' ? y < origin[1]
            : direction === 'left' ? x < origin[0] : x > origin[0])) continue
          hits.push([x, y])
        }
      }
      if (!origin) return hits[0]
      const distance = ([x, y]) => Math.hypot(x - origin[0], y - origin[1])
      return hits.sort((a, b) => distance(a) - distance(b))[0]
    })()`)
  }
  const movePath = async (from, to) => {
    for (let step = 1; step <= 6; step++) {
      const [x, y] = from.map((at, i) => at + (to[i] - at) * step / 6)
      await mouse('mouseMoved', x, y, 0, 0)
      await sleep(12)
    }
  }
  const definition = async (crossing, endpoint) => {
    const point = await namePoint()
    await mouse('mouseMoved', point[0], point[1] + 1, 0, 0)
    await mouse('mouseMoved', ...point, 0, 0)
    await wait("[...document.querySelectorAll('.monaco-hover')].some(el => el.checkVisibility({visibilityProperty:true}) && el.textContent.includes('cart: Cart'))")
    assert.equal(await ev(any), false, 'no guide while the type box is open')
    const bottom = await ev("document.querySelector('.diff').getBoundingClientRect().bottom")
    if (crossing) await movePath(point, crossing)
    await movePath(crossing ?? point, endpoint ?? [point[0], bottom + 4])
    await wait("![...document.querySelectorAll('.monaco-hover')].some(el => el.checkVisibility({visibilityProperty:true}) && el.textContent.includes('cart: Cart'))")
  }
  const pending = async () => {
    await wait('!!document.querySelector(\'[data-anchor="btn.ghSubmit"]\')')
    await ev(`(async () => {
      const bundle = performance.getEntriesByType('resource').find(e => new URL(e.name).pathname === '/.shots/main.js').name
      const main = await import(bundle)
      main.hub.compose(main.review.files.find(f => f.path === 'src/cart.ts').path)
    })()`)
    await wait("document.activeElement?.matches('.gh-compose textarea')")
    assert.equal(await ev(any), false, 'no guide while the comment box is open')
    await cdp('Input.insertText', { text: 'A seeded pending comment' })
    const button = await wait(`[...document.querySelectorAll('.gh-compose button')].find(el => el.textContent.includes('리뷰 시작') && !el.disabled)?.textContent`)
    await ev(`[...document.querySelectorAll('.gh-compose button')].find(el => el.textContent === ${JSON.stringify(button)}).click()`)
    await wait('!document.querySelector(".gh-compose textarea")')
  }
  const trigger = async () => {
    await position()
    if (kind === 'gap') await click(...await hit(edge + ' > i'))
    if (kind === 'definition') await definition()
    if (kind === 'pending') await pending()
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await setup()
  if (kind === 'moved') {
    // The manual first guide has priority, even with the moved title in view.
    await key('h', 'KeyH')
    await wait(`!!document.querySelector('${card}[data-first-step]')`)
    await position()
    await sleep(1100)
    assert.deepEqual(await ev('__featureClaims'), [])
    await key('Escape', 'Escape')
    await wait(`!document.querySelector('${card}[data-first-step]')`)
  }
  if (kind === 'definition') {
    const fresh = async () => {
      await ev('sessionStorage.clear()')
      await cdp('Page.reload')
      await setup()
      await sleep(250)
    }
    if (await ev('innerWidth >= 1000')) {
      const offered = []
      for (const [direction, word] of [['down', 'taxFor'], ['up', 'Mode'], ['left', 'checkout'], ['right', 'Cart']]) {
        const point = await namePoint()
        const crossing = await namePoint(word, direction, point)
        const bounds = await ev(`(() => {
          const r = document.querySelector('.diff').getBoundingClientRect()
          return [r.left + 4, r.top - 4, r.right - 4, r.bottom + 4]
        })()`)
        const endpoint = direction === 'down' ? [crossing[0], bounds[3]] : direction === 'up' ? [crossing[0], bounds[1]]
          : [bounds[direction === 'left' ? 0 : 2], crossing[1]]
        assert.ok(direction === 'down' ? crossing[1] > point[1] : direction === 'up' ? crossing[1] < point[1]
          : direction === 'left' ? crossing[0] < point[0] : crossing[0] > point[0], direction)
        await definition(crossing, endpoint)
        // The pointer crosses the second name without waiting for its type.
        assert.deepEqual(await ev('__typedNames'), ['cart'], direction)
        if (await wait("typeof window.__grantFeature === 'function'").catch(() => false)) {
          await ev('window.__grantFeature()')
          await wait(shown)
          offered.push(direction)
        }
        await fresh()
      }
      assert.deepEqual(offered, ['down', 'up', 'left', 'right'], 'passing over a name does not cancel the guide')
    }
    for (const switchName of [false, true]) {
      await ev('window.__holdDefinition = true; window.__finishDefinition = undefined')
      await definition()
      await wait("typeof window.__finishDefinition === 'function'")
      if (switchName) {
        const another = await namePoint('Coupon')
        await mouse('mouseMoved', ...another, 0, 0)
        await wait("__typedNames.includes('Coupon')")
        await ev('window.__finishDefinition()')
        await sleep(250)
        assert.equal(await ev(any), false, 'moving to a different name cancels the first definition')
        assert.deepEqual(await ev('__featureClaims'), [])
      }
      await ev("document.querySelector('.diff').scrollTop += 40")
      await settled()
      await ev('window.__finishDefinition()')
      await sleep(350)
      assert.equal(await ev(any), false, 'scrolling must not show a card at the old name')
      assert.deepEqual(await ev('__featureClaims'), [], 'scrolling must not offer the old name')
      await fresh()
    }
    for (const candidate of ['library', 'self']) {
      const prior = (await ev('window.__quietDefinitions?.length')) ?? 0
      await ev(`window.__definitionKind = '${candidate}'`)
      await definition()
      await wait(`window.__quietDefinitions?.length === ${prior + 1}`)
      await sleep(150)
      assert.equal(await ev(any), false, candidate)
      assert.deepEqual(await ev('__featureClaims'), [], candidate)
      await fresh()
    }
  }
  await trigger()
  await settled()
  await wait("typeof window.__grantFeature === 'function'")
  let before = await place()
  await ev('window.__grantFeature()')
  await wait(shown)
  assert.equal(await ev(`document.querySelectorAll('${card}').length`), 1)
  assert.deepEqual(await place(), before, 'showing the card leaves the reading place and focus alone')
  assert.equal(await ev(`(() => {
    const r = document.querySelector('${card}').getBoundingClientRect()
    return r.left >= 12 && r.right <= innerWidth - 12 && r.top >= 0 && r.bottom <= innerHeight &&
      ![...document.querySelectorAll('.changed-behavior-inline,.behavior-under,.reach-note,.line-note')].some(el => {
        const label = el.getBoundingClientRect()
        return label.width && label.height && label.left < r.right && label.right > r.left && label.top < r.bottom && label.bottom > r.top
      })
  })()`), true, 'card fits without covering a line label')
  if (kind === 'gap') {
    assert.equal(await ev(`document.querySelector('${card}').getBoundingClientRect().top >
      document.querySelector(${JSON.stringify(edge)}).getBoundingClientRect().bottom`), true, 'the added lines above the lower edge stay uncovered')
  }
  writeFileSync(join(OUT, `${kind}-${process.env.W}-${process.env.THEME}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  if (kind === 'gap') {
    const [x, y] = await hit(card)
    await ev(`document.querySelector('${card}').addEventListener('wheel', (event) => {
      window.__featureWheelCanceled = event.defaultPrevented
    }, { once: true, passive: true })`)
    const [top, ends] = await ev(`[document.querySelector('.diff').scrollTop, window.__featureScrollEnds ?? 0]`)
    const deltaY = 40
    await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY })
    // The forwarded wheel can scroll synchronously, before the browser dispatches its scroll events.
    before = await wait(`window.__featureScrollEnds > ${ends} && new Promise(done => requestAnimationFrame(() => {
      const top = document.querySelector('.diff').scrollTop
      requestAnimationFrame(() => {
        const place = ${readingPlace}
        done(!window.__featureScrolling && place[0] === top && top > ${top} && place)
      })
    }))`)
    assert.equal(before[0] - top, deltaY, 'one wheel over the card moves the code by its delta')
    assert.equal(await ev('window.__featureWheelCanceled'), true, 'the forwarded wheel cannot also scroll natively')
  }
  await key('Escape', 'Escape')
  await wait(`!(${any})`)
  await sleep(300)
  assert.deepEqual(await place(), before, 'closing the card leaves the reading place and focus alone')
  assert.deepEqual(await ev('__featureClaims'), [kind])

  const reload = async ({ reset, nextDay }) => {
    await ev(`(() => {
      const state = JSON.parse(sessionStorage.featureGuide)
      if (${nextDay}) delete state.day
      if (${reset}) state.seen = []
      sessionStorage.clear()
      sessionStorage.featureGuide = JSON.stringify(state)
    })()`)
    await cdp('Page.reload')
    await setup()
  }
  const notOffered = async (reason) => {
    if (kind === 'gap') {
      await position()
      // The separator's accessible press runs the same partial-open path.
      await ev(`document.querySelector(${JSON.stringify(edge)}).click()`)
      await wait(`Number(document.querySelector(${JSON.stringify(edge)})?.ariaValueNow) > 0`)
    } else await trigger()
    await sleep(1300)
    assert.equal(await ev(any), false, reason)
    assert.deepEqual(await ev('__featureClaims'), [])
    if (kind === 'definition') {
      await definition()
      await sleep(150)
      assert.deepEqual(await ev('window.__quietDefinitions ?? []'), [], 'there is no definition lookup until replay is requested')
    }
  }
  // Another day can offer a different card, but it cannot give this one back.
  await reload({ reset: false, nextDay: true })
  await notOffered('already seen')
  await ev(`(() => {
    const state = JSON.parse(sessionStorage.featureGuide)
    const today = new Date()
    state.day = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate()
    sessionStorage.featureGuide = JSON.stringify(state)
  })()`)
  await reload({ reset: true, nextDay: false })
  await position()
  if (kind === 'moved') await click(...await hit(target))
  if (kind === 'gap') {
    const opened = `Number(document.querySelector(${JSON.stringify(edge)})?.ariaValueNow)`
    // The priming click opens lines and can move the handle before the drag starts.
    await click(...await hit(edge + ' > i'))
    const beforeDrag = await wait(`${opened} > 0 && ${opened}`)
    await position()
    const point = await hit(edge + ' > i')
    await drag(point, [point[0], point[1] + 44], false)
    await wait(`${opened} > ${beforeDrag}`)
  }
  if (kind === 'definition') {
    const [x, y] = await namePoint()
    for (const type of ['mousePressed', 'mouseReleased']) {
      await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, modifiers: MOD })
    }
  }
  if (kind === 'pending') {
    await pending()
    await click(...await hit('[data-anchor="btn.ghSubmit"]'))
    await wait("!!document.querySelector('.gh-submit textarea')?.getBoundingClientRect().width")
    await ev("document.querySelector('.gh-submit textarea').focus()")
    await cdp('Input.insertText', { text: 'A seeded review summary' })
    await click(...await hit('.gh-submit button.primary:enabled'))
  }
  await wait(`JSON.parse(sessionStorage.featureGuide).seen.includes('${kind}')`)
  await reload({ reset: false, nextDay: true })
  await notOffered('already used')
  console.log('PASS feature-guide', kind)
}
