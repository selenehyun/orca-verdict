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
  assert.equal(await ev(`(async () => {
    const at = () => ${row('.answer-text')}.getBoundingClientRect().top
    let still = 0, was
    for (let tries = 0; still < 5 && tries < 300; tries++) {
      await new Promise(requestAnimationFrame)
      const now = at()
      still = now === was ? still + 1 : 0
      was = now
    }
    return still
  })()`), 5, 'what Tab scrolled to comes to rest')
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

/** From its text to its end, an answer moves neither that text nor what stands below it by more than its Follow button and its steps add.
 *  Spanish has the longest status. */
export async function stays({ ev, cdp, key, sleep }) {
  const ko = process.env.LOC === 'ko', said = ko ? '답변 작성 중' : 'respuesta en camino', counted = ko ? '· 2단계' : '· 2 pasos'
  const wait = async (condition) => {
    for (let i = 0; i < 200; i++) {
      if (await ev(condition)) return
      await sleep(30)
    }
    assert.fail(`Never reached ${condition}`)
  }
  await wait(`!!window.__gh && !!document.querySelector('[data-anchor="row.negative-total"]')`)
  await ev(`(() => {
    window.__in = (selector) => document.querySelector('#card-negative-total ' + selector)
    window.__fit = document.head.appendChild(document.createElement('style'))
    window.__seen = (selector) => !!__in(selector)?.checkVisibility({ visibilityProperty: true })
    const tall = (x) => x ? x.getBoundingClientRect().height + parseFloat(getComputedStyle(__in('.answer-row')).rowGap) : 0
    window.__at = () => ({
      text: __in('.answer-text').getBoundingClientRect().top,
      below: __in('.sugg').getBoundingClientRect().top,
      foot: __in('.card-foot').getBoundingClientRect().top,
      added: tall(__in('.answer-row .btn.sm')) + tall(__in('.answer-row .steps'))
    })
    window.__tell = (piece) => __pon['explain.live'].forEach((tell) => tell({ requestId: __asked.id, ...piece }))
    /** Every place in every frame from \`start\` until \`there\` has held for eight frames. */
    window.__watch = async (start, there) => {
      const was = __at(), moved = []
      start()
      let held = 0
      for (let tries = 0; held < 8 && tries < 300; tries++) {
        await new Promise(requestAnimationFrame)
        const now = __at(), added = now.added - was.added
        const by = { text: now.text - was.text, below: now.below - was.below - added, foot: Math.max(0, Math.abs(now.foot - was.foot) - added) }
        if (Object.values(by).some((x) => Math.abs(x) > .1)) moved.push(JSON.stringify(by))
        held = there() ? held + 1 : 0
      }
      return { moved: [...new Set(moved)], there: held === 8 }
    }
    __handlers['explain.ask'] = ({ ask }) => new Promise((done) => { window.__asked = { id: ask.requestId, done } })
  })()`)
  const still = () => ev(`__watch(() => {}, () => true).then(({ moved }) => !moved.length)`)
  const settle = async () => {
    for (let i = 0; i < 20; i++) if (await still()) return
    assert.fail('The card never came to rest')
  }
  const open = async () => {
    await ev(`document.querySelector('[data-anchor="row.negative-total"]').click()`)
    await wait(`!!__in('.card-foot')`)
  }
  await open()
  let asked = 0
  // `tight`: the head as wide as its text with the status, less so many pixels. At 0 one more word wraps it, at 1 one word less unwraps it.
  const answer = async (width, { tight, late } = {}) => {
    const what = `${width} px${tight === undefined ? '' : `, head tight by ${tight}`}${late ? ', back on the review' : ''}`, n = ++asked, text = `Answer ${n} keeps the total above zero.`
    await cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await ev(`__fit.textContent = ''; window.__asked = undefined; document.querySelector('#card-negative-total').focus({ preventScroll: true })`)
    await key('?', 'Slash', 8)
    await wait('document.activeElement.matches(".ask-more textarea")')
    await cdp('Input.insertText', { text: '할인?' })
    await ev(`document.querySelector('.ask-more [data-send$=":ask"]').click()`)
    await wait('!!window.__asked')
    await ev(`__tell({ answer: '${text}' })`)
    await wait(`__in('.answer-text')?.textContent === '${text}'`)
    if (late) {
      await wait(`__ackBuffer().includes('${text}')`)
      await ev(`(() => { window.__mine = __ackBuffer(); __replace(JSON.stringify({ ...JSON.parse(__mine), id: 'another', findings: [] })) })()`)
      await wait(`!__in('')`)
      await ev('__replace(__mine)')
      await wait(`!!document.querySelector('[data-anchor="row.negative-total"]')`)
      await open()
      await wait(`__in('.answer-text')?.textContent === '${text}'`)
      // The count fits its line to the pixel: the head must have kept the place of more than that.
      await ev(`__fit.textContent = '.answer-head { width: max-content }'; __fit.textContent = '.answer-head { width: ' + Math.ceil(__in('.answer-head').getBoundingClientRect().width) + 'px }'`)
    } else {
      assert.ok((await ev(`__in('.answer-head').innerText`)).includes(said), `${what}: the status shows`)
      if (tight !== undefined) await ev(`__fit.textContent = '.answer-head { width: max-content }'; __fit.textContent = '.answer-head { width: ' + (Math.ceil(__in('.answer-head').getBoundingClientRect().width) - ${tight}) + 'px }'`)
    }
    // Only a real scroll tells the page that the person took over from the place it goes back to.
    await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: width - 20, y: 600, deltaX: 0, deltaY: 40 })
    await settle()
    const wrong = []
    const check = async (when, start, there) => {
      const { moved, there: came } = await ev(`__watch(() => { ${start} }, () => ${there})`)
      if (moved.length || !came) wrong.push(`${what}, ${when}: ${came ? '' : 'never came '}${moved.join(' ')}`)
    }
    for (const [i, line] of [[1, 5], [2, 9]]) {
      await check(`step ${i}`, `__tell({ step: { id: 'guard-${n}-${i}', kind: 'code', ref: 'head', path: 'src/cart.ts', line: ${line}, note: 'Guard ${i}.' } })`, `__in('.answer-row .steps')?.children.length === ${i}`)
    }
    if (!late) assert.ok(!await ev(`__seen('.more-row .link')`), `${what}: asking waits while the answer is written`)
    await check('the end', '__asked.done({ steps: [] })', `!__seen('.more-coming') && __seen('.more-row .link')`)
    const head = await ev(`__in('.answer-head').innerText`)
    if (!head.includes(counted) || head.includes(said)) wrong.push(`${what}: the finished head says ${head}`)
    return wrong
  }
  const wrong = []
  for (const width of [320, 1200]) for (const how of [{}, { tight: 0 }, { tight: 1 }, { late: true }]) wrong.push(...await answer(width, how))
  assert.deepEqual(wrong, [])
  console.log('PASS answer-stream stays', process.env.LOC)
}
