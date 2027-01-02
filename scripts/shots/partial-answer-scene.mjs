import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, key, MOD, sleep, OUT, kind }) {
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
  // A check goes on behind the next question: waited for past a minute, and once it ended without an answer it can be tried again.
  if (kind === 'replaced') {
    const ask = async (text, sent) => {
      await key('?', 'Slash', 8)
      await wait(`document.activeElement.matches('.ask-more textarea')`, 'the question box opens')
      await cdp('Input.insertText', { text })
      await key('Enter', 'Enter', MOD)
      await wait(sent, `${text} is asked`)
    }
    await ev(`__handlers['explain.investigate'] = ({ ask }) => new Promise(done => { window.__check = { ask, done } })`)
    await ask('이 테스트를 실제로 실행해서 확인해줘', '!!window.__check')
    await ask('왜 음수가 되나요?', '!!window.__asked')
    await ev('window.__firstCheck = __check.ask.requestId')
    const response = `[...document.querySelectorAll('${card} .question-response')].find(x => x.dataset.question === __firstCheck)`
    const retry = `${response}?.querySelector('button')?.textContent`
    await ev(`window.__realNow = Date.now; Date.now = () => __realNow() + 61_000`)
    await tell({ answer: text })
    await wait(`${find(`${row} .answer-text`)}?.textContent.includes(${JSON.stringify(text)})`, 'the card is drawn again')
    await sleep(1200) // the questions' clock ticks each second
    assert.equal(await ev(retry), undefined, 'a check at work has not timed out')
    assert.ok(await ev("!!document.querySelector('.review-numbers .waiting')"), 'a check at work is still counted as waiting')
    await ev('Date.now = __realNow')
    await ev(`__check.done({ started: true, result: { evidence: [], ms: 0, error: '\\u2063i18n:live.noVerdict' } })`)
    await wait(`${retry} === '다시 시도'`, 'a check that ended without an answer offers a retry')
    assert.match(await ev(`${response}.textContent`), /판정이 나오기 전에 응답이 끝났어요/)
    await ev(`${response}.querySelector('button').click()`)
    await wait('__check.ask.requestId !== __firstCheck', 'retry starts another check')
    assert.equal(await ev(retry), undefined, 'the earlier retry button is hidden while the check runs again')
    return
  }
  await ev(`${find(`${card} [data-anchor="btn.more"]`)}.click()`)
  const why = find('.ask-more .choices [data-send$=":why"]')
  await wait(`!!${why}`, 'the quick questions open')
  await ev(`${why}.click()`)
  await wait('!!window.__asked', 'the on-the-spot explainer starts')
  if (kind === 'waiting') {
    await ev(`__handlers['question.wait'] = () => new Promise(done => { window.__finishAnswer = done })`)
    const old = process.env.WAIT_BEFORE === '1'
    await ev(old
      ? `__asked.done({ steps: [], error: '\\u2063i18n:live.unfinished{"s":45}' })`
      : `__asked.done({ pending: true, quiet: true })`)
    const expected = old ? '45초 안에 답변을 끝내지 못했어요' : '답변에 시간이 더 걸리고 있어요'
    const status = find(old ? `${card} .live-error` : `${row} .progress`)
    await wait(`${status}?.textContent.includes(${JSON.stringify(expected)})`, 'shows the result of a long wait')
    if (!old) assert.match(await ev(`${status}.textContent`), /취소/)
    await ev(`${status}.scrollIntoView({ block: 'center' })`)
    await sleep(350)
    if (!old) assert.equal(await ev(`[...document.querySelectorAll('.ac.lbl')].some(label => label.checkVisibility() && label.textContent.includes('설명 생성 중'))`), false, 'the long wait is only shown in the card')
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(OUT, `wait-answer-${old ? 'before' : 'after'}.png`), Buffer.from(data, 'base64'))
    if (!old) {
      await wait('!!window.__finishAnswer', 'the same question waits through another host request')
      await ev(`__finishAnswer({ pending: false, result: { answer: ${JSON.stringify(text)}, steps: [] } })`)
      await wait(`${find(`${row} .answer-text`)}?.textContent.includes(${JSON.stringify(text)})`, 'the delayed answer lands on the card')
    }
    return
  }
  await tell({ answer: text })
  await tell({ step: { id: 'guard', kind: 'code', ref: 'head', path: 'src/cart.ts', line: 5, note: '음수를 막는 곳이에요.' } })
  await wait(`!!${find(`${row} .steps button`)}`, 'the first saved step shows')
  assert.equal(await ev(`!!${find(error)}`), false, 'a writing answer has no cut mark')
  const original = await ev('__asked.ask.requestId')
  if (kind === 'timeout') {
    await ev(`__asked.done({ steps: [], error: '\\u2063i18n:live.unfinished{"s":45}' })`)
    await wait(`${find(error)}?.textContent.includes('45초 안에')`, 'the live answer shows the time limit')
  }
  let other
  // The other window's file still has the stopped reason: only the lock tells it that the writer is there.
  const unmarked = async (id, what) => {
    const doc = await ev('__ackBuffer()')
    return async () => {
      await other(`__replace(${JSON.stringify(doc)})`)
      await wait(`!!${find(`${row} .answer-text`)}`, 'the second window shows the saved answer', other)
      if (doc.includes('i18n:live.stopped')) {
        await wait(`navigator.locks.query().then(x => x.pending.some(lock => lock.name.endsWith(${JSON.stringify(id)})) || !!${find(error)})`, 'the second window checks the answer', other)
      }
      assert.equal(await other(`!!${find(error)}`), false, what)
    }
  }
  const copy = 'sessionStorage.setItem("review-document", window.__ackBuffer())'
  await ev(copy)
  if (kind === 'reload') {
    const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', newWindow: true })
    const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true })
    const second = (method, params) => cdp(method, params, sessionId)
    other = async (expression) => (await second('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value
    await second('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false })
    await second('Page.navigate', { url: await ev('location.href') })
    await open(other)
    await (await unmarked(original, 'the second window hides the cut mark while writing'))()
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
  assert.equal(await ev(`!!${find(error)}`), false, 'the old cut mark goes while the retry is being written')
  if (kind === 'timeout') {
    await ev(`__asked.done({ steps: [], error: '\\u2063i18n:live.timeout{"s":20}' })`)
    const again = `[...document.querySelectorAll('${card} .live-error button')].filter(b => b.textContent === '다시 시도')`
    await wait(`${again}.length > 0`, 'the failed retry can be tried again')
    assert.equal(await ev(`${again}.length`), 1, 'a failed retry has one Retry')
    await hold()
    await ev(`window.__asked = undefined; ${again}[0].click()`)
    await wait('!!window.__asked', 'the second retry asks')
  }
  await tell({ answer: retryText })
  await wait(`${find(`${row} .answer-text`)}?.textContent.includes(${JSON.stringify(retryText)})`, 'the retry answer arrives')
  if (kind === 'timeout') {
    await ev(`window.__mine = __ackBuffer(); __replace(JSON.stringify({ ...JSON.parse(__mine), id: 'other-review', findings: [] }))`)
    await wait(`!${find(card)}`, 'the retry continues while another review is open')
  }
  const finished = other && await unmarked(await ev('__asked.ask.requestId'), 'a finished answer has no cut mark in a window that read the file before its last save')
  await ev(`__asked.done({ steps: [] })`)
  if (kind === 'timeout') {
    await sleep(100) // the retry finishes while the other review is open
    await ev('__replace(__mine)')
  }
  const requests = `JSON.parse(window.__ackBuffer()).findings.find(f => f.id === 'negative-total').explain.requests`
  await wait(`${requests}.some(q => q.retryOf === ${JSON.stringify(original)} && q.answeredLive && !q.error)`, 'the retry is saved as complete')
  await finished?.()
  await ev(copy)
  await cdp('Page.reload')
  await open()
  await wait(`!!${find(`${card} .answer-earlier button`)}`, 'the earlier answer can be opened again')
  await ev(`${find(`${card} .answer-earlier button`)}.click()`)
  await wait(`document.querySelectorAll(${JSON.stringify(row)}).length === 2`, 'both answers show')
  assert.equal(await ev(`!!${find(error)}`), false, 'a complete retry hides the old cut mark after reopening')
  console.log(`PASS partial-answer ${kind}`)
}
