import assert from 'node:assert/strict'

/** The first text of an answer makes the finding's card anew: what is read in it must not jump, not even for one frame.
 *  Its code steps leave the page where it is read too, until the person presses Follow. */
export async function scene({ ev, cdp, key, sleep }) {
  const card = '#card-negative-total', query = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const body = query(`${card} .card-body`)
  const wait = async (condition) => {
    for (let i = 0; i < 150; i++) {
      if (await ev(condition)) return
      await sleep(30)
    }
    assert.fail(`Never reached ${condition}`)
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 700, height: 500, deviceScaleFactor: 1, mobile: false })
  const inList = query('[data-anchor="row.negative-total"]')
  await wait(`!!window.__gh && !!${inList}`)
  await ev(`${inList}.click()`)
  await wait(`${body}?.scrollHeight > ${body}?.clientHeight`)
  await ev(`__handlers['explain.ask'] = ({ ask }) => new Promise((done) => { window.__asked = { id: ask.requestId, done } }); ${query(card)}.focus({ preventScroll: true })`)
  await key('?', 'Slash', 8)
  await wait('document.activeElement.matches(".ask-more textarea")')
  await cdp('Input.insertText', { text: 'How do the updated guards work?' })
  await ev(`${query('.ask-more .choices [data-send$=":why"]')}.click()`)
  await wait(`!!window.__asked && !${query('.ask-more')}`)
  const places = await ev(`(async () => {
    const places = [], frame = () => new Promise(requestAnimationFrame)
    ${body}.scrollTop = 30
    for (let after = 0; after < 5; after += !!${query(`${card} .answer-row`)}?.textContent.includes('above zero')) {
      await frame()
      places.push(${body}.scrollTop)
      if (places.length === 2) __pon['explain.live'].forEach((tell) => tell({ requestId: __asked.id, answer: 'The updated guard keeps the total above zero.' }))
    }
    return places
  })()`)
  assert.ok(places.every((top) => top === 30), `the card stays where it is read: ${places}`)

  const row = (selector) => query(`${card} .answer-row ${selector}`)
  const follow = row('.btn.sm'), chips = `document.querySelectorAll('${card} .answer-row .steps button').length`
  const focused = `document.activeElement === ${follow}`
  // The head of the answer fits its line to the pixel: one more word in it would wrap and push the text down.
  await ev(`(() => {
    const fit = document.head.appendChild(document.createElement('style'))
    fit.textContent = '.answer-head { width: max-content }'
    fit.textContent = \`.answer-head { width: \${Math.ceil(${row('.answer-head')}.getBoundingClientRect().width)}px }\`
    window.__said = []
    new MutationObserver((all) => all.forEach((x) => x.addedNodes.forEach((line) => __said.push(line.textContent)))).observe(document.querySelector('.question-status'), { childList: true })
  })()`)
  const step = (n, line) => ev(`(async () => {
    const frame = () => new Promise(requestAnimationFrame), top = () => ${row('.answer-text')}.getBoundingClientRect().top
    const was = top(), moved = []
    __pon['explain.live'].forEach((tell) => tell({ requestId: __asked.id, step: { id: 'guard-${n}', kind: 'code', ref: 'head', path: 'src/cart.ts', line: ${line}, note: 'Guard ${n}.' } }))
    for (let after = 0, tries = 0; after < 5 && tries < 300; after += ${chips} === ${n}, tries++) {
      await frame()
      const by = top() - was
      if (by || !document.querySelector('.walk').hidden) moved.push(by)
    }
    return { moved, chips: ${chips} }
  })()`)
  assert.deepEqual(await step(1, 5), { moved: [], chips: 1 }, 'the first code step leaves the text where it is read, and opens nothing')
  await ev(`${query('.diff')}.focus()`)
  for (let i = 0; i < 60 && !await ev(focused); i++) await key('Tab', 'Tab')
  assert.equal(await ev(focused), true, 'Tab reaches Follow')
  // What Tab scrolled to has to be at rest, or its own move would count as the step's.
  await ev(`(async () => {
    const at = () => ${row('.answer-text')}.getBoundingClientRect().top
    for (let still = 0, was; still < 5;) {
      await new Promise(requestAnimationFrame)
      const now = at()
      still = now === was ? still + 1 : 0
      was = now
    }
  })()`)
  assert.deepEqual(await step(2, 9), { moved: [], chips: 2 }, 'nor does the next one')
  assert.equal(await ev(focused), true, 'Follow keeps the keyboard as a step comes')
  assert.deepEqual(await ev("__said.filter((text) => text.includes('Follow'))"), ['Explanation steps · Follow walkthrough'], 'the steps are said once')

  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  const place = `${query('.walk:not([hidden]) .walk-location')}?.textContent`
  await wait(`${place}?.includes('1/2')`)
  await ev(`__asked.done({ steps: [{ id: 'guard-3', kind: 'code', ref: 'head', path: 'src/cart.ts', line: 10, note: 'Guard 3.' }] })`)
  await wait(`${place}?.includes('1/3')`)
  await key('ArrowRight', 'ArrowRight')
  await key('ArrowRight', 'ArrowRight')
  await wait(`${query('.walk-note')}?.textContent.includes('Guard 3.')`)
  await key('Escape', 'Escape')
  await wait(`${query('.walk')}.hidden && ${row('.answer-head')}?.textContent.includes('3 steps')`)
  console.log('PASS answer-stream', places.join())
}
