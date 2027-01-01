import assert from 'node:assert/strict'

/** The first text of an answer makes the finding's card anew: what is read in it must not jump, not even for one frame. */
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
  const row = query('[data-anchor="row.negative-total"]')
  await wait(`!!window.__gh && !!${row}`)
  await ev(`${row}.click()`)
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
    __asked.done({ steps: [] })
    return places
  })()`)
  assert.ok(places.every((top) => top === 30), `the card stays where it is read: ${places}`)
  console.log('PASS answer-stream', places.join())
}
