import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const WORDS = { ko: ['확인 필요', '세션에서 보기', '취소'], en: ['needs you', 'View in session', 'Cancel'] }
/** A question waits while its agent asks the person something in its terminal: the card says so after Cancel, which stays where it is. */
export async function scene({ ev, cdp, sleep, OUT, logs }) {
  const loc = process.env.LOC ?? 'ko', [needs, see, cancel] = WORDS[loc]
  const until = async (condition, what = condition) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(condition)) return
      await sleep(50)
    }
    assert.fail(`Never: ${what}`)
  }
  const shot = async (name) => writeFileSync(join(OUT, `needs-you-${name}-${loc}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const line = `document.querySelector('.question-response[data-question="mine"] .question-progress')`
  const button = (text) => `[...(${line}?.querySelectorAll('button') ?? [])].find((b) => b.textContent === ${JSON.stringify(text)})`
  const place = () => ev(`(() => { const b = ${button(cancel)}.getBoundingClientRect(); return [b.left, b.top, b.width].map(Math.round) })()`)
  const tell = (payload) => ev(`window.__pon['ask.asking'].forEach((on) => on(${JSON.stringify(payload)}))`)
  const press = async (target) => {
    const at = await ev(`(() => { const b = (${target}).getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`)
    for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 })
  }
  await until(`!!window.__text && !!window.__pon && !!document.querySelector('[data-anchor="row.post-not-idempotent"]')`)
  // The header has no agent at all. Everything a screen reader hears is kept.
  await ev(`(() => {
    Object.assign(window.__handlers, {
      'review.focusTerminal': ({ terminalId }) => { (window.__shown ??= []).push(terminalId); if (window.__closed) throw new Error('Terminal closed'); return { focused: true } },
      'agent.ask': () => ({ path: 'live', agent: 'codex', terminalId: 't-code', workspace: { id: 'ws1', name: 'sample' } }),
      'ask.replies': ({ sessions }) => ({ replies: {}, ended: [], asking: window.__codeAsks ? sessions.filter((x) => x.terminalId === 't-code').map((x) => x.id) : [] })
    })
    window.__said = []
    new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => window.__said.push(n.textContent)))).observe(document.querySelector('.question-status'), { childList: true })
    document.querySelector('[data-anchor="row.post-not-idempotent"]').click()
  })()`)
  await sleep(600)
  const saved = JSON.parse(await ev('window.__text'))
  const finding = saved.findings.find((f) => f.id === 'post-not-idempotent')
  const question = { id: 'mine', kind: 'question', agent: true, recipientId: 'claude', at: await ev('new Date(Date.now() - 121_000).toISOString()'), text: loc === 'en' ? 'When can the POST be sent twice?' : 'POST가 두 번 전송되는 경우는 언제인가요?' }
  finding.explain = { steps: [], requests: [question] }
  const replace = () => ev(`window.__replace(${JSON.stringify(JSON.stringify(saved))})`)
  await replace()
  await until(`!!${button(cancel)}`, 'the question waits')
  await ev(`${line}.scrollIntoView({ block: 'center' })`)
  await sleep(600)
  await ev('(() => { const now = Date.now(); Date.now = () => now })()') // the time's width may not move anything
  await sleep(1100)
  const was = await place()
  await shot('before')

  await tell({ id: 'another', terminalId: 't-another' })
  await sleep(200)
  assert.equal(await ev(`!!document.querySelector('.needs-you')`), false, 'another question’s agent is no news here')
  await ev('window.__said = []')
  await tell({ id: 'mine', terminalId: 't-mine' })
  await until(`${line}?.querySelector('.needs-you')?.textContent === ${JSON.stringify(needs)} && !!${button(see)}`, 'the card says that the agent needs the person')
  await sleep(300)
  assert.deepEqual(await place(), was, 'Cancel stays under the pointer')
  assert.equal(await ev(`${line}.scrollWidth <= ${line}.closest('.card-body').clientWidth && document.documentElement.scrollWidth <= innerWidth`), true, 'nothing runs out sideways')
  assert.equal(await ev(`${button(see)}.getBoundingClientRect().bottom <= ${line}.closest('.card-body').getBoundingClientRect().bottom`), true, 'the way to the session is not cut off')
  await shot('asks')
  await tell({ id: 'mine', terminalId: 't-mine' }) // the worker says it at each look
  await sleep(2300)
  assert.equal(await ev(`window.__said.filter((x) => x.includes(${JSON.stringify(`Claude · ${needs}`)})).length`), 1, 'it is said once')
  await press(button(see))
  await until('window.__shown?.length === 1')
  assert.deepEqual(await ev('window.__shown'), ['t-mine'], 'the question’s own terminal opens')
  await ev('window.__closed = true')
  await press(button(see))
  await until(`document.body.innerText.includes('Terminal closed')`, 'a closed terminal is said')
  await tell({ id: 'mine' })
  await until(`!!${line} && !document.querySelector('.needs-you') && !${button(see)}`, 'the sign goes as the agent goes on')
  assert.deepEqual(await place(), was, 'and Cancel stays')

  // The answer, a failure and Cancel end it too.
  const gone = async (how) => {
    await until(`!document.querySelector('.needs-you')`, `the sign goes: ${how}`)
    assert.equal(await ev(`!!${button(see)}`), false, how)
  }
  await tell({ id: 'mine', terminalId: 't-mine' })
  await until(`!!${button(see)}`)
  question.error = '\u2063i18n:agent.questionNoSession'
  await replace()
  await gone('it failed')
  delete question.error
  await replace()
  await until(`!!${button(see)}`)
  await press(button(cancel))
  await gone('it is cancelled')
  delete question.error
  question.answeredAt = question.at
  finding.thread.push({ id: 'answer', from: 'agent', requestId: 'mine', at: question.at, text: 'When its response times out.' })
  await replace()
  await gone('its answer came')

  // A question card of code: its button to the session is there already.
  const box = `document.querySelector('[data-anchor^="ask-file:"]')`
  await until(`!!${box}`, 'the question button of a file')
  await ev(`${box}.scrollIntoView({ block: 'center' }); ${box}.click()`)
  await until(`document.activeElement.matches('.gh-compose textarea')`, 'its box')
  await cdp('Input.insertText', { text: 'Why?' })
  await ev(`document.querySelector('.gh-compose [data-send]').click()`)
  const card = `document.querySelector('.gh-asked .gh-waiting')`
  await until(`!!${card}`, 'the question card waits')
  await sleep(1200)
  assert.equal(await ev(`!!${card}.querySelector('.needs-you')`), false)
  await ev('window.__codeAsks = true; window.__said = []')
  await until(`${card}?.querySelector('.needs-you')?.textContent === ${JSON.stringify(needs)}`, 'the question card says it too')
  assert.equal(await ev(`[...${card}.closest('.gh-asked').querySelectorAll('button')].filter((b) => b.textContent === ${JSON.stringify(see)}).length`), 1, 'one way to the session')
  await ev(`${card}.scrollIntoView({ block: 'center' })`)
  await sleep(1300)
  assert.equal(await ev(`window.__said.filter((x) => x.includes(${JSON.stringify(`Codex · ${needs}`)})).length`), 1, 'it is said once')
  await shot('code-asks')
  await ev('window.__codeAsks = false')
  await until(`!!${card} && !${card}.querySelector('.needs-you')`, 'the sign goes')
  assert.ok(!logs.some((l) => l.startsWith('EXC')), logs.join('\n'))
}
