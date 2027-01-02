// The agent cursor's six switches on the real screen, over the sample review.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkMark, moveMark } from './settings-preview-mark.mjs'

/** Before the page: what is turned off as it opens (`cursorDrag`, …), so nothing of it can come first. */
export const turnedOff = (keys) => `Object.defineProperty(window, 'orca', { configurable: true, set(v) {
  Object.defineProperty(window, 'orca', { value: v, configurable: true, writable: true })
  for (const k of ${JSON.stringify(keys)}) v.settings.set(k, false)
} })`
/** What the page counts for the usage record, as it sends it. */
export const keepUsed = "window.__handlers['cursor.use'] = async ({ events }) => ((window.__used ??= []).push(...events), { ok: true }); true"
/** Nothing on that asks the model. */
export const AI = ['cursorDrag', 'cursorSummary', 'cursorNext']

export async function scene({ ev, cdp, mouse, click, drag, key, sleep, MOD, OUT, only }) {
  const wait = async (expr, what) => {
    for (let i = 0; i < 100; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(50)
    }
    assert.fail(`${what}: ${await ev('document.body.innerText.slice(0, 800)')}`)
  }
  const shot = async (name) => writeFileSync(join(OUT, `cursor-off-${name}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const set = (name, on) => ev(`orca.settings.set('${name}', ${JSON.stringify(on)})`)
  const plans = (kind) => ev(`window.__log.filter((x) => x.plan === '${kind}').length`)
  const card = "!!document.querySelector('.ac-selection:not(.ac-question):not([hidden])')"
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await wait("document.querySelector('.diff .view-line') && document.querySelector('.ac-gear') && true", 'the review is drawn')

  if (only === 'window') {
    const run = () => settingsWindow({ ev, cdp, mouse, click, key, sleep, wait, shot, set })
    // The preview loops until the window closes, so its frames never settle.
    return cdp.together?.('cursor settings window', run) ?? run()
  }
  if (only === 'use') return usageRecord({ ev, click, key, sleep, wait, shot })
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
    // A rounded box would bend the line under a use up at both ends.
    assert.deepEqual(await ev("[...new Set([...document.querySelectorAll('.ac-use')].map((x) => getComputedStyle(x).borderRadius))]"), ['0px'], 'the line under a use is straight')
    await shot('names')
    await set('cursorNames', false)
    await wait("!document.querySelector('.ac-use')", 'turned off: the paint goes at once')

    // On again: at once, with a model to ask.
    await set('cursorDrag', true)
    await wait('window.__opens === 1', 'the model is opened')
    await sleep(2500) // a hunk held for 2 s is asked about ahead
    assert.equal(await plans('hunk-dwell'), 0, 'open for the explanations, the model is asked for no summary')
    // Also right after a click on the very word, which says less than a drag over it.
    await ends('lastError = error', 'lastError')
    await sleep(400)
    const [start] = await ends('lastError = error', 'lastError')
    await click(...start)
    await wait("window.__log.some((x) => x.plan === 'select')", 'the click is asked about')
    await select('lastError = error', 'lastError')
    await wait(card, 'the explanation card')
    await wait("document.querySelector('.ac-selection:not(.ac-question):not([hidden]) [aria-busy=false]')?.textContent.includes('수량을 0 이상으로')", 'its answer')
    assert.equal(await plans('select'), 2, 'one call for the click, one for the drag')
    // Closed by a click on the word, the same drag brings it back, from the saved answer: right after the click, and once it has settled.
    for (const pause of [100, 700]) {
      const [from, to] = await ends('lastError = error', 'lastError')
      await click(from[0] + 20, from[1])
      await wait(`!(${card})`, 'the click closes it')
      await sleep(pause)
      await drag(from, to, false)
      await wait(card, `the explanation is back, ${pause} ms after the click`)
    }
    assert.equal(await plans('select'), 2, 'no new call')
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
    assert.equal(await plans('select'), 2, 'no call for a selection')
    assert.ok(await plans('hunk-dwell'), 'while the summary of the hunk is asked for')

    // The usage record: a question from the selection's own button follows the explanation, and what is counted goes out as the page closes.
    await ev(keepUsed)
    await set('cursorDrag', true)
    await select('lastError = error', 'lastError')
    await wait(card, 'its card')
    await wait("document.querySelector('.ac-selection:not(.ac-question):not([hidden]) [aria-busy=false]')?.textContent.includes('수량을 0 이상으로')", 'the explanation')
    const askButton = await ev(`(() => { const r = [...document.querySelectorAll('.gh-sel button[aria-keyshortcuts="?"]')].find((e) => e.checkVisibility({ visibilityProperty: true })).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
    await click(...askButton)
    await wait("document.activeElement.matches('textarea')", 'the question box opens')
    await ev("dispatchEvent(new Event('pagehide')); true")
    await wait("window.__used?.some((e) => e.kind === 'drag' && e.outcome === 'shown')", 'the counts are sent')
    assert.equal(await ev("window.__used.filter((e) => e.kind === 'drag' && e.outcome === 'followed').length"), 1, 'the question counts as followed')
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
  // A person's wheel, which ends the app's own scroll to the opened card: one set from here could come before it.
  const [x, y] = await ev(`(() => { const r = document.querySelector('.diff').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: -20000 })
  await wait("document.querySelector('.diff').scrollTop === 0", 'the page is at the top')
  await sleep(300)
  assert.equal(await ev("document.querySelector('.diff').scrollTop"), 0, 'and stays there')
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

/** The window that turns them on and off. */
async function settingsWindow({ ev, cdp, mouse, click, key, sleep, wait, shot, set }) {
  const middle = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  const row = (f) => `[data-key="cursor.${f}"]`
  const showing = () => ev("[...document.querySelectorAll('.cur-stage')].map((e) => e.dataset.of).join()")
  const at = () => ev('document.activeElement.dataset.key')
  const checked = () => ev("[...document.querySelectorAll('.cur-set [role=switch]')].map((e) => [e.dataset.key, e.ariaChecked === 'true'])")
  const switches = (...off) => ['cursor.drag', 'cursor.names', 'npmTypes', 'cursor.answers', 'cursor.evidence', 'cursor.summary', 'cursor.next', 'newCodeMarks']
    .map((key) => [key, !['npmTypes', 'newCodeMarks'].includes(key) && !off.includes(key)])
  const chosen = switches('cursor.drag', 'cursor.names', 'cursor.next')
  const picture = () => ev("document.querySelector('.cur-stage').innerHTML")
  const place = () => ev(`JSON.stringify([document.querySelector('.keys-win').offsetHeight, document.querySelector('${row('next')}').getBoundingClientRect().top])`)
  const open = async () => {
    await click(...await middle('.ac-gear'))
    await wait("!document.querySelector('.ac-menu').hidden", 'View settings opens')
    await click(...await middle('[data-anchor="cursorSet.open"]'))
    await wait("!!document.querySelector('.cur-set')", 'the window opens')
    await sleep(100)
  }

  await open()
  assert.equal(await ev("document.querySelector('.ac-menu').hidden"), true, 'the menu closes')
  assert.equal(await at(), 'cursor.drag', 'the keyboard is on the first switch')
  assert.equal(await showing(), 'drag', 'and one picture shows it')
  await checkMark(ev, row('drag'))
  assert.deepEqual(await checked(), switches(), 'the six cursor features are on; npm type downloads and the lines worth checking are off')
  const first = await picture()
  await sleep(500)
  assert.notEqual(await picture(), first, 'the picture moves')

  // Keyboard.
  const before = await place()
  await key('Tab', 'Tab')
  assert.deepEqual([await at(), await showing()], ['cursor.names', 'names'], 'Tab goes to the next and shows it')
  const focusRing = () => ev("document.activeElement.matches(':focus-visible') && getComputedStyle(document.activeElement).outlineStyle === 'solid'")
  assert.equal(await focusRing(), true)
  await checkMark(ev, row('names'))
  assert.equal(await place(), before, 'nothing moves for a longer text')
  await key(' ', 'Space')
  await wait("orca.settings.get('cursorNames').then((v) => v === false)", 'Space turns it off, and that is saved')
  assert.deepEqual(await checked(), switches('cursor.names'))

  // Pointer.
  await mouse('mouseMoved', ...await middle(row('next')), 0, 0)
  await sleep(100)
  assert.equal(await showing(), 'next', 'the pointer shows the row it is on')
  const paint = () => ev(`(() => {
    const { backgroundColor, boxShadow } = getComputedStyle(document.querySelector('${row('next')}'))
    return [backgroundColor, boxShadow]
  })()`)
  const [hoverFill] = await paint()
  await mouse('mouseMoved', ...await middle('.cur-stage'), 0, 0)
  await sleep(2000)
  await checkMark(ev, row('next'))
  assert.equal(await focusRing(), true)
  await shot('window')
  assert.equal(await showing(), 'next', 'the example stays when the pointer leaves the row')
  assert.deepEqual(await paint(), ['rgba(0, 0, 0, 0)', 'none'], 'the row loses its fill and has no shadow')
  assert.notEqual(hoverFill, 'rgba(0, 0, 0, 0)', 'the row has a fill under the pointer')
  await click(...await middle(row('next')))
  await click(...await middle(row('drag')))
  await sleep(300)
  assert.deepEqual(await checked(), chosen, 'two in a row are both kept')

  // The keyboard is on "drag" still, the pointer shows another: a key brings the picture back.
  await mouse('mouseMoved', ...await middle(row('next')), 0, 0)
  await sleep(100)
  assert.deepEqual([await at(), await showing()], ['cursor.drag', 'next'])
  await key('Shift', 'ShiftLeft')
  await sleep(100)
  assert.equal(await showing(), 'drag', 'the picture is of the row that the keyboard acts on')

  // Orca refuses to save: the switch goes back, and the window says so until the next one is saved.
  const status = () => ev("document.querySelector('.cur-list [role=status]').textContent")
  const said = await status()
  await ev("window.__set = orca.settings.set; orca.settings.set = async () => { throw new Error('refused') }; true")
  await click(...await middle(row('summary')))
  await sleep(300)
  assert.deepEqual(await checked(), chosen, 'not saved, it is on again')
  assert.notEqual(await status(), said, 'the window says that it was not saved')
  await shot('window-not-saved')
  await ev('orca.settings.set = window.__set; true')
  await click(...await middle(row('summary')))
  await click(...await middle(row('summary')))
  await sleep(300)
  assert.deepEqual([await status(), await checked()], [said, chosen], 'saved, there is nothing to say')

  // With the guide off the window says so, and the switches keep their state.
  const note = () => ev("document.querySelector('.cur-list [role=status]').textContent")
  const often = await note()
  await set('cursorLevel', 'off')
  await sleep(200)
  assert.notEqual(await note(), often, 'the window says that the guide is off')
  assert.deepEqual(await checked(), chosen)
  await shot('window-guide-off')
  await set('cursorLevel', 'normal')
  await sleep(200)
  assert.equal(await note(), often)

  await ev("window.__stage = document.querySelector('.cur-stage'); true")
  await key('Escape', 'Escape')
  await sleep(200)
  const left = await ev('__stage.innerHTML')
  await sleep(300)
  assert.equal(await ev('__stage.innerHTML'), left, 'a closed window draws no more')
  assert.deepEqual(await ev("[!!document.querySelector('.cur-set'), document.activeElement.className]"), [false, await ev("document.querySelector('.ac-gear').className")], 'Esc closes it, and the focus is on the gear')

  // The agent's cursor rests on the finding's card, under the window, and goes while that is open. Not at the first opening: as a review
  // opens, a timer of the cursor's own would hide it anyway.
  const cursor = "[...document.querySelectorAll('.ac')].some((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }))"
  await wait(cursor, 'the cursor is back once the window is closed')
  await sleep(1000)
  await open()
  await wait(`!${cursor}`, 'the cursor leaves the window')
  await key('Escape', 'Escape')
  await wait(cursor, 'and is back again')

  // Narrow, with less motion.
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'forced-colors', value: 'active' }] })
  for (const [width, height] of [[500, 800], [320, 560]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(500)
    await open()
    assert.deepEqual(await checked(), chosen, 'opened again, it shows what was chosen')
    const still = await picture()
    await sleep(500)
    assert.equal(await picture(), still, 'the picture is still')
    const box = await ev(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), w = r('.keys-win'); return { above: r('.cur-stage').bottom <= r('.cur-list').top, inside: w.left >= 0 && w.right <= innerWidth && w.top >= 0 && w.bottom <= innerHeight, wide: document.querySelector('.cur-list').scrollWidth > document.querySelector('.cur-list').clientWidth, rows: r('.cur-list').height } })()`)
    await shot(`window-${width}`)
    assert.deepEqual([box.above, box.inside, box.wide], [true, true, false], JSON.stringify(box))
    assert.ok(box.rows >= 115, `room for the list: ${box.rows}`)
    await ev(`document.querySelector('${row('next')}').scrollIntoView({ block: 'center', behavior: 'instant' })`)
    await moveMark(ev, row('next'), true)
    await checkMark(ev, row('next'), true)
    assert.ok(await ev(`(() => { const r = document.querySelector('${row('next')}').getBoundingClientRect(), hit = document.elementFromPoint(r.left + 20, r.top + r.height / 2); return !!hit?.closest('${row('next')}') })()`), 'the last switch can be reached')
    await key('Escape', 'Escape')
    await sleep(200)
  }
  await open()
  for (const feature of ['answers', 'evidence', 'summary']) await click(...await middle(row(feature)))
  await sleep(300)
  assert.deepEqual(await checked(), switches('cursor.drag', 'cursor.names', 'cursor.answers', 'cursor.evidence', 'cursor.summary', 'cursor.next'), 'all cursor features can be turned off at 320 px')
  for (const feature of ['drag', 'names', 'answers', 'evidence', 'summary', 'next']) await click(...await middle(row(feature)))
  await sleep(300)
  assert.deepEqual(await checked(), switches(), 'turning all cursor features on leaves npm type downloads off')
  await key('Escape', 'Escape')
  console.log('PASS cursor-off window')
}

/** The usage record: what is done with a guide is counted by the page, sent, and shown in the window; off deletes it. */
async function usageRecord({ ev, click, key, sleep, wait, shot }) {
  // The worker's side (its own rules: src/worker.test.ts): adds what the page sends to one day, and deletes it when the switch goes off.
  await ev(`(() => {
    const told = []
    const on = orca.storage.onDidChange
    orca.storage.onDidChange = (fn) => (told.push(fn), on(fn))
    const changed = () => told.forEach((fn) => fn({ key: 'cursor.use' }))
    const now = new Date(), day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
    window.__handlers['cursor.use'] = async ({ events }) => {
      const kept = await orca.storage.get('cursor.use') ?? { v: 1, days: { [day]: {} } }
      for (const { kind, outcome, ms = 0 } of events) {
        const n = kept.days[day][kind] ??= [0, 0, 0, 0, 0]
        n[['shown', 'followed', 'closed', 'passed'].indexOf(outcome)]++
        n[4] += Math.round(ms)
      }
      if (await orca.settings.get('cursorUse') !== false) await orca.storage.set('cursor.use', kept)
      changed()
      return { ok: true }
    }
    orca.settings.onDidChange(async ({ key }) => {
      if (key !== 'cursorUse' || await orca.settings.get(key) !== false) return
      await orca.storage.delete('cursor.use')
      changed()
    })
  })()`)
  const middle = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  /** What the window shows of the guide to a finding's lines: its numbers by outcome. */
  const numbers = () => ev("JSON.stringify(Object.fromEntries([...document.querySelectorAll('.cur-use .cur-about > :not([hidden]) [data-of]')].map((e) => [e.dataset.of, Number(e.querySelector('dd').textContent)])))").then(JSON.parse)
  const open = async () => {
    await click(...await middle('.ac-gear'))
    await wait("!document.querySelector('.ac-menu').hidden", 'View settings opens')
    await click(...await middle('[data-anchor="cursorSet.open"]'))
    await wait("!!document.querySelector('.cur-set')", 'the window opens')
    await ev(`document.querySelector('[data-key="cursor.evidence"]').focus()`)
    await sleep(300)
  }
  const close = async () => (await key('Escape', 'Escape'), await wait("!document.querySelector('.cur-set')", 'the window closes'))
  const guide = "document.querySelector('.ac.go')?.checkVisibility({ visibilityProperty: true, opacityProperty: true })"
  /** Opens a finding and leaves its lines behind, until the guide says which way they are. */
  const guided = async (id) => {
    await click(...await middle(`[data-anchor="row.${id}"]`))
    await sleep(1500)
    await ev('document.activeElement.blur()')
    await ev("(() => { const d = document.querySelector('.diff'); d.scrollTop = d.scrollTop > d.scrollHeight / 2 ? 0 : d.scrollHeight })()")
    await wait(guide, `the guide to the lines of ${id}`)
  }

  await guided('post-not-idempotent')
  await key('Enter', 'Enter')
  await sleep(800)
  await open()
  const first = await numbers()
  assert.equal(first.followed, 1, `Enter followed the guide: ${JSON.stringify(first)}`)
  assert.ok(first.shown >= 1)
  assert.match(await ev("document.querySelector('.cur-use .cur-about > :not([hidden]) p').textContent"), /\d/, 'with the time it took')
  await sleep(1500)
  await shot('use')
  await close()

  await guided('post-not-idempotent')
  await key('Escape', 'Escape')
  await sleep(300)
  await open()
  const second = await numbers()
  assert.deepEqual([second.followed, second.closed, second.shown > first.shown], [1, 1, true], `Esc closed the next: ${JSON.stringify(second)}`)

  // Its own finding opened again does not pass the guide by.
  await close()
  await guided('post-not-idempotent')
  await click(...await middle('[data-anchor="row.post-not-idempotent"]'))
  await sleep(500)
  await open()
  const third = await numbers()
  assert.deepEqual([third.passed, third.shown > second.shown], [0, true], `the same finding again: ${JSON.stringify(third)}`)

  // Off: nothing is left, and nothing comes back.
  const record = '[data-key="cursor.use"]'
  await click(...await middle(record))
  await wait(`document.querySelector('${record}').ariaChecked === 'false'`, 'the switch is off')
  await wait("orca.storage.get('cursor.use').then((v) => v === null)", 'what was kept is deleted')
  await sleep(200)
  assert.deepEqual(await numbers(), { shown: 0, followed: 0, closed: 0, passed: 0 })
  await shot('use-off')
  await close()
  await guided('post-not-idempotent')
  await key('Enter', 'Enter')
  await sleep(800)
  await open()
  assert.deepEqual(await numbers(), { shown: 0, followed: 0, closed: 0, passed: 0 }, 'off, a followed guide leaves no number')

  // Orca refuses to save: the switch stays off, and the window says so.
  await ev("orca.settings.set = async () => { throw new Error('refused') }; true")
  await click(...await middle(record))
  await wait("document.querySelector('.cur-keep [role=status]').textContent", 'the window says that it was not saved')
  assert.equal(await ev(`document.querySelector('${record}').ariaChecked`), 'false')
  await shot('use-not-saved')
  console.log('PASS cursor-off use')
}
