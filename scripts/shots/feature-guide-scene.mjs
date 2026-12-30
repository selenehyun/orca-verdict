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
  const place = () => ev(`[document.querySelector('.diff').scrollTop, document.activeElement?.outerHTML.split('>')[0]]`)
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
      pane.addEventListener('scrollend', () => { window.__featureScrolling = false })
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
  const namePoint = async () => {
    await ev(`__handlers['symbols.find'] = async ({ want }) => want === 'type' ?
      { state: 'type', signature: 'cart: Cart', docs: 'A seeded value.' } : { state: 'found', places: [] }`)
    return wait(`[...document.querySelectorAll('.editor.modified .view-line span')].filter(el => el.textContent === 'cart').map(el => {
      const r = el.getBoundingClientRect()
      return [el, r.left + r.width / 2, r.top + r.height / 2]
    }).find(([el, x, y]) => el.contains(document.elementFromPoint(x, y)))?.slice(1)`)
  }
  const definition = async () => {
    const point = await namePoint()
    await mouse('mouseMoved', point[0], point[1] + 1, 0, 0)
    await mouse('mouseMoved', ...point, 0, 0)
    await wait("[...document.querySelectorAll('.monaco-hover')].some(el => el.checkVisibility({visibilityProperty:true}) && el.textContent.includes('cart: Cart'))")
    assert.equal(await ev(any), false, 'no guide while the type box is open')
    await key('Escape', 'Escape')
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
  await trigger()
  await settled()
  await wait("typeof window.__grantFeature === 'function'")
  const before = await place()
  await ev('window.__grantFeature()')
  await wait(shown)
  assert.equal(await ev(`document.querySelectorAll('${card}').length`), 1)
  assert.deepEqual(await place(), before, 'showing the card leaves the reading place and focus alone')
  assert.equal(await ev(`(() => {
    const r = document.querySelector('${card}').getBoundingClientRect()
    return r.left >= 12 && r.right <= innerWidth - 12 && r.top >= 0 && r.bottom <= innerHeight &&
      ![...document.querySelectorAll('.changed-behavior-inline,.reach-note,.line-note')].some(el => {
        const label = el.getBoundingClientRect()
        return label.width && label.height && label.left < r.right && label.right > r.left && label.top < r.bottom && label.bottom > r.top
      })
  })()`), true, 'card fits without covering a line label')
  writeFileSync(join(OUT, `${kind}-${process.env.W}-${process.env.THEME}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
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
    const point = await hit(edge + ' > i')
    await drag(point, [point[0], point[1] + 44])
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
