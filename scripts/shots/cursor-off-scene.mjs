// The agent cursor's six switches on the real screen, over the sample review.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Before the page: what is turned off as it opens (`cursorDrag`, …), so nothing of it can come first. */
export const turnedOff = (keys) => `Object.defineProperty(window, 'orca', { configurable: true, set(v) {
  Object.defineProperty(window, 'orca', { value: v, configurable: true, writable: true })
  for (const k of ${JSON.stringify(keys)}) v.settings.set(k, false)
} })`
/** Nothing on that asks the model. */
export const AI = ['cursorDrag', 'cursorSummary', 'cursorNext']

export async function scene({ ev, cdp, click, drag, key, sleep, MOD, OUT, only }) {
  const wait = async (expr, what) => {
    for (let i = 0; i < 100; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(50)
    }
    assert.fail(`${what}: ${await ev('document.body.innerText.slice(0, 800)')}`)
  }
  const shot = async (name) => writeFileSync(join(OUT, `cursor-off-${name}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const set = (name, on) => ev(`orca.settings.set('${name}', ${on})`)
  const plans = (kind) => ev(`window.__log.filter((x) => x.plan === '${kind}').length`)
  const card = "!!document.querySelector('.ac-selection:not(.ac-question):not([hidden])')"
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await wait("document.querySelector('.diff .view-line') && document.querySelector('.ac-gear')", 'the review is drawn')

  if (only === 'drag') {
    /** The two ends of `token` on the new side's line that has `line`. */
    const ends = (line, token) => wait(`(() => {
      const row = [...document.querySelectorAll('.editor.modified .view-line')].find((e) => e.checkVisibility() && e.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(line)}))
      if (!row) return null
      const r = row.getBoundingClientRect(), view = document.querySelector('.diff').getBoundingClientRect()
      if (r.top < view.top + 80 || r.bottom > view.bottom - 160) return void row.scrollIntoView({ block: 'center' })
      const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
      for (let n; (n = walk.nextNode()); ) {
        const i = n.data.indexOf(${JSON.stringify(token)})
        if (i < 0) continue
        const range = new Range()
        range.setStart(n, i), range.setEnd(n, i + ${token.length})
        const b = range.getBoundingClientRect()
        return [[b.left + 1, b.top + b.height / 2], [b.right, b.top + b.height / 2]]
      }
    })()`, `${token} is on screen`)
    const select = async (line, token) => {
      await ends(line, token)
      await sleep(400) // the scroll that brought it here
      await drag(...await ends(line, token))
      await wait("!!document.querySelector('.gh-sel button')?.checkVisibility()", 'the ask button is beside the selection')
    }

    // Off from the start, with the other two that ask: the model is never opened.
    await sleep(2500)
    assert.equal(await ev('window.__opens ?? 0'), 0, 'nothing that asks the model is on: no side process, no warm-up')

    await select('lastError = error', 'lastError')
    await sleep(2200) // the stub answers a selection in 1.3 s
    await shot('drag')
    assert.equal(await ev(card), false, 'no explanation card')
    assert.equal(await plans('select'), 0, 'no call')

    // The names are a switch of their own: every use is painted.
    const name = (await ends('return await task()', 'task'))[0]
    await click(name[0] + 4, name[1], 2)
    await wait("document.querySelectorAll('.ac-use').length > 1", 'the uses are painted')
    await shot('names')
    await set('cursorNames', false)
    await wait("!document.querySelector('.ac-use')", 'turned off: the paint goes at once')

    // On again: at once, with a model to ask.
    await set('cursorDrag', true)
    await wait('window.__opens === 1', 'the model is opened')
    await sleep(2500) // a hunk held for 2 s is asked about ahead
    assert.equal(await plans('hunk-dwell'), 0, 'open for the explanations, the model is asked for no summary')
    await select('lastError = error', 'lastError')
    await wait(card, 'the explanation card')
    await wait("document.querySelector('.ac-selection:not(.ac-question) [aria-busy=false]')?.textContent.includes('수량을 0 이상으로')", 'its answer')
    assert.equal(await plans('select'), 1)
    assert.equal(await ev("!!document.querySelector('.ac-use')"), false, 'and the uses stay off')
    await set('cursorDrag', false)
    await wait(`!(${card})`, 'turned off: the open card goes at once')
    assert.equal(await ev("!!document.querySelector('.gh-sel button')?.checkVisibility()"), true, 'the buttons stay')

    // And open for the summaries, it is asked for no explanation.
    await set('cursorSummary', true)
    await wait('window.__opens === 2', 'the model is opened again')
    await click(name[0] + 4, name[1], 2)
    await wait("getSelection().toString() || document.querySelector('.gh-sel button')?.checkVisibility()", 'a name is picked')
    await sleep(1500)
    assert.equal(await plans('select'), 1, 'no call for a selection')
    assert.ok(await plans('hunk-dwell'), 'while the summary of the hunk is asked for')
    console.log('PASS cursor-off drag')
    return
  }

  // Answers: the waiting dots and the bubble are the cursor's. The answer is in its card all the same.
  await ev(`(() => {
    const edit = (change) => { const r = JSON.parse(window.__text); change(r.findings.find((f) => f.id === 'post-not-idempotent')); window.__replace(JSON.stringify(r)) }
    window.__edit = edit
    window.__handlers['agent.attach'] = async () => ({ workspace: { id: 'ws1', name: 'sample' }, agent: { terminalId: 't1', agent: 'claude', state: 'done' } })
    window.__handlers['agent.ask'] = async ({ request }) => { edit((f) => { f.explain ??= { steps: [], requests: [] }; f.explain.requests.push(request) }); return { workspace: { id: 'ws1', name: 'sample' }, terminalId: 't1', agent: 'claude' } }
  })()`)
  const dots = "!!document.querySelector('.ac-question.waiting:not([hidden])')?.checkVisibility({ visibilityProperty: true })"
  const bubble = "!!document.querySelector('.ac-question:not(.waiting):not([hidden])')?.checkVisibility({ visibilityProperty: true })"
  const row = await ev(`document.querySelector('[data-anchor="row.post-not-idempotent"]').getBoundingClientRect().toJSON()`)
  await click(row.left + 30, row.top + row.height / 2)
  await ev(`document.querySelector('[data-anchor="header.agent"]').click()`)
  await wait(`document.querySelector('[data-anchor="header.agent"] .agent-dot')`, 'the agent is attached')
  await ev('document.activeElement.blur()')
  await key('?', 'Slash', 8)
  await wait(`document.activeElement.matches('.ask-more textarea')`, 'the question box opens')
  await cdp('Input.insertText', { text: '왜 같은 키를 써야 하나요?' })
  await key('Enter', 'Enter', MOD)
  await wait(dots, 'the dots wait at the line')
  await ev('document.activeElement.blur()')
  await set('cursorAnswers', false)
  await wait(`!(${dots})`, 'turned off: the dots go at once')
  await set('cursorAnswers', true)
  await wait(dots, 'on again: they are back')
  await set('cursorAnswers', false)
  await wait(`!(${dots})`, 'and off')
  await ev(`document.querySelector('.diff').scrollTop = 0`)
  await sleep(300)
  await ev(`window.__edit((f) => {
    const q = f.explain.requests.at(-1)
    q.answeredAt = new Date().toISOString()
    f.thread.push({ id: 'answer-1', requestId: q.id, from: 'agent', agentId: 'claude', at: new Date().toISOString(), text: '재시도할 때도 같은 키를 보냅니다.' })
  })`)
  await wait(`document.querySelector('[data-anchor="row.post-not-idempotent"] .badge.answered')`, 'the answer is marked unread in the list')
  await sleep(1200)
  await shot('answers')
  assert.equal(await ev(bubble), false, 'no bubble opens')
  assert.ok(await ev("[...document.querySelectorAll('.card')].some((c) => c.textContent.includes('같은 키를 보냅니다'))"), 'the answer is in its card')
  await set('cursorAnswers', true)
  await sleep(800)
  assert.equal(await ev(bubble), false, 'one that came while it was off does not open later')
  console.log('PASS cursor-off answers')
}
