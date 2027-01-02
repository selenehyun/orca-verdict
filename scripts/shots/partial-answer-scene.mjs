import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, sleep, OUT, kind }) {
  const card = '#card-negative-total'
  const find = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const row = `${card} .answer-row`
  const error = `${row} .live-error`
  const text = '수량이 음수면 합계가 0보다 작아져요.'
  const retryText = '합계를 구할 때 음수 수량을 0으로 바꿔요.'
  const wait = async (condition, what, evaluate = ev) => {
    for (let i = 0; i < 160; i++) {
      if (await evaluate(condition)) return
      await sleep(40)
    }
    assert.fail(what)
  }
  const open = async (evaluate = ev) => {
    const item = find('[data-anchor="row.negative-total"]')
    const body = find(`${card} .card-body`)
    await wait(`!!window.__gh && !!${item}`, 'the review opens', evaluate)
    await evaluate(`if (!${body}) ${item}.click()`)
    await wait(`!!${body}`, 'the finding opens', evaluate)
  }
  const hold = () => ev(`__handlers['explain.ask'] = ({ ask }) => new Promise(done => { window.__asked = { ask, done } })`)
  const tell = (piece) => ev(`__pon['explain.live'].forEach(fn => fn({ requestId: __asked.ask.requestId, ...${JSON.stringify(piece)} }))`)
  await open()
  await hold()
  await ev(`${find(`${card} [data-anchor="btn.more"]`)}.click()`)
  const why = find('.ask-more .choices [data-send$=":why"]')
  await wait(`!!${why}`, 'the quick questions open')
  await ev(`${why}.click()`)
  await wait('!!window.__asked', 'the on-the-spot explainer starts')
  await tell({ answer: text })
  await tell({ step: { id: 'guard', kind: 'code', ref: 'head', path: 'src/cart.ts', line: 5, note: '음수를 막는 곳이에요.' } })
  await wait(`!!${find(`${row} .steps button`)}`, 'the first saved step shows')
  assert.equal(await ev(`!!${find(error)}`), false, 'a writing answer has no cut mark')
  const original = await ev('__asked.ask.requestId')
  if (kind === 'timeout') {
    await ev(`__asked.done({ steps: [], error: '\\u2063i18n:live.unfinished{"s":45}' })`)
    await wait(`${find(error)}?.textContent.includes('45초 안에')`, 'the live answer shows the time limit')
  }
  const copy = 'sessionStorage.setItem("review-document", window.__ackBuffer())'
  await ev(copy)
  if (kind === 'reload') {
    const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', newWindow: true })
    const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true })
    const second = (method, params) => cdp(method, params, sessionId)
    const evaluate = async (expression) => (await second('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value
    try {
      const doc = await ev('__ackBuffer()')
      await second('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false })
      await second('Page.navigate', { url: await ev('location.href') })
      await open(evaluate)
      await evaluate(`__replace(${JSON.stringify(doc)})`)
      await wait(`!!${find(`${row} .steps button`)}`, 'the second window shows the saved step', evaluate)
      // The second window is reading the saved mark while the first window holds its lock.
      if (doc.includes('i18n:live.stopped')) {
        await wait(`navigator.locks.query().then(x => x.pending.some(lock => lock.name.endsWith(${JSON.stringify(original)})) || !!${find(error)})`, 'the second window checks the running answer', evaluate)
      }
      assert.equal(await evaluate(`!!${find(error)}`), false, 'the second window hides the cut mark while writing')
    } finally {
      await cdp('Target.closeTarget', { targetId })
    }
  }
  await cdp('Page.reload')
  await open()
  await wait(`${find(`${row} .answer-text`)}?.textContent.includes(${JSON.stringify(text)})`, 'the saved answer reopens')
  const shot = async () => {
    await ev(`(${find(error)} ?? ${find(row)}).scrollIntoView({ block: 'center' })`)
    await sleep(350)
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(OUT, `partial-answer-${kind}-${process.env.W ?? 1400}.png`), Buffer.from(data, 'base64'))
  }
  const reason = kind === 'timeout' ? '45초 안에 답변을 끝내지 못했어요.' : '중단됐어요'
  await shot()
  await wait(`${find(error)}?.textContent.includes(${JSON.stringify(`일부 답변 (1단계) · ${reason}`)})`, 'the reopened card shows one step and why the answer stopped')
  await hold()
  await ev(`${find(`${error} button`)}.click()`)
  await wait('!!window.__asked', 'Retry on the reopened card asks again')
  assert.notEqual(await ev('__asked.ask.requestId'), original)
  assert.equal(await ev('__asked.ask.choice'), 'why')
  await tell({ answer: retryText })
  await wait(`${find(`${row} .answer-text`)}?.textContent.includes(${JSON.stringify(retryText)})`, 'the retry answer arrives')
  if (kind === 'timeout') {
    await ev(`window.__mine = __ackBuffer(); __replace(JSON.stringify({ ...JSON.parse(__mine), id: 'other-review', findings: [] }))`)
    await wait(`!${find(card)}`, 'the retry continues while another review is open')
  }
  await ev(`__asked.done({ steps: [] })`)
  if (kind === 'timeout') {
    const retry = await ev('__asked.ask.requestId')
    await wait(`navigator.locks.query().then(x => !x.held.some(lock => lock.name.endsWith(${JSON.stringify(retry)})))`, 'the retry finishes while the other review is open')
    await ev('__replace(__mine)')
  }
  const requests = `JSON.parse(window.__ackBuffer()).findings.find(f => f.id === 'negative-total').explain.requests`
  await wait(`${requests}.some(q => q.retryOf === ${JSON.stringify(original)} && q.answeredLive && !q.error)`, 'the retry is saved as complete')
  await ev(copy)
  await cdp('Page.reload')
  await open()
  await wait(`!!${find(`${card} .answer-earlier button`)}`, 'the earlier answer can be opened again')
  await ev(`${find(`${card} .answer-earlier button`)}.click()`)
  await wait(`document.querySelectorAll(${JSON.stringify(row)}).length === 2`, 'both answers show')
  assert.equal(await ev(`!!${find(error)}`), false, 'a complete retry hides the old cut mark after reopening')
  console.log(`PASS partial-answer ${kind}`)
}
