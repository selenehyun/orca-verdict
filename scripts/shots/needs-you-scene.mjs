import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// The sign and the way to the session.
const WORDS = {
  ko: ['확인 필요', '세션에서 보기'],
  en: ['needs you', 'View in session'],
  ja: ['要対応', 'セッションで見る'], zh: ['需要你', '在会话中查看'], es: ['te necesita', 'Ver en la sesión'],
  fr: ['a besoin de vous', 'Voir dans la session'], pt: ['precisa de você', 'Ver na sessão']
}
/** A question waits while its agent asks the person something in its terminal: the card says so after Cancel, in a place it took as the question
 *  went out, so nothing in the card moves. `SIZED=1`: in a card the person made as low as it goes. `OPENED=1`: the question waited before its card opened. */
export async function scene({ ev, cdp, key, MOD, sleep, OUT, logs }) {
  const loc = process.env.LOC ?? 'ko', [needs, see] = WORDS[loc]
  const until = async (condition, what = condition) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(condition)) return
      await sleep(50)
    }
    await shot('failed')
    assert.fail(`Never: ${what}`)
  }
  const shot = async (name) => writeFileSync(join(OUT, `needs-you-${name}-${loc}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const tell = (id, terminalId) => ev(`window.__pon['ask.asking'].forEach((on) => on(${JSON.stringify({ id, terminalId })}))`)
  const tap = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }) }
  const press = async (target) => tap(...await ev(`(() => { const b = (${target}).getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`))

  await until(`!!window.__text && !!window.__pon && !!document.querySelector('[data-anchor="row.post-not-idempotent"]')`)
  await ev(`(() => {
    const workspace = { id: 'ws1', name: 'sample' }
    // Seen whole and pressable: its place is on the page from the start.
    window.__usable = (el) => {
      if (!el?.checkVisibility({ visibilityProperty: true })) return false
      const r = el.getBoundingClientRect()
      return [[r.left + 1, r.top + 2], [r.right - 1, r.bottom - 2]].every(([x, y]) => { const at = document.elementFromPoint(x, y); return !!at && (el.contains(at) || at.contains(el)) && !at.closest('[inert]') })
    }
    Object.assign(window.__handlers, {
      'agent.attach': () => ({ workspace, agent: { terminalId: 't-mine', agent: 'claude', state: 'working' } }),
      'review.focusTerminal': ({ terminalId }) => { (window.__shown ??= []).push(terminalId); if (window.__closed) throw new Error('Terminal closed'); return { focused: true } },
      'agent.ask': ({ request, findingId }) => {
        if (!findingId) return { path: 'live', agent: 'codex', terminalId: 't-code', workspace }
        const doc = JSON.parse(window.__text)
        const f = doc.findings.find((f) => f.id === findingId)
        ;(f.explain ??= { steps: [], requests: [] }).requests.push({ ...request, agent: true, recipientId: 'claude' })
        window.__replace(JSON.stringify(doc))
        return { path: 'live', agent: 'claude', terminalId: 't-mine', workspace }
      },
      // true, false, or undefined while Orca does not tell
      'ask.replies': ({ sessions }) => ({ replies: {}, ended: [], asking: window.__codeAsks === undefined ? {} : Object.fromEntries(sessions.map((x) => [x.id, x.terminalId === 't-code' && window.__codeAsks])) })
    })
    window.__said = []
    new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => window.__said.push(n.textContent)))).observe(document.querySelector('.question-status'), { childList: true })
    document.querySelector('[data-anchor="header.agent"]').click()
  })()`)
  await until(`!!document.querySelector('[data-anchor="header.agent"] .agent-dot.working')`, 'the agent is there')
  const edit = (change) => ev(`(() => { const doc = JSON.parse(window.__text), f = doc.findings.find((f) => f.id === 'post-not-idempotent'); (${change})(f, doc); window.__replace(JSON.stringify(doc)) })()`)
  const words = loc === 'ko' ? 'POST가 두 번 전송되는 경우는 언제인가요?' : loc === 'fr' ? 'Quand le POST peut-il partir deux fois ?' : 'When can the POST be sent twice?'
  const waitsSince = `new Date(Date.now() - 121_000).toISOString()`
  if (process.env.OPENED) await edit(`(f) => { f.explain = { steps: [], requests: [{ id: 'before', kind: 'question', agent: true, recipientId: 'claude', at: ${waitsSince}, text: ${JSON.stringify(words)} }] } }`)
  await ev(`document.querySelector('[data-anchor="row.post-not-idempotent"]').click()`)
  const card = `document.querySelector('#card-post-not-idempotent')`
  await until(`!!${card}`, 'the finding opens')
  await sleep(600)

  // The person asks: this press is what takes the place.
  if (process.env.SIZED) {
    await ev(`${card}.querySelector('.card-resize').focus()`)
    for (let i = 0; i < 30; i++) await key('ArrowUp', 'ArrowUp')
    await sleep(300)
    assert.ok(await ev(`${card}.matches('.finding-height-set') && ${card}.querySelector('.card-body').offsetHeight <= 50`), 'the card is as low as it goes')
  }
  if (!process.env.OPENED) {
    await key('?', 'Slash', 8)
    await until(`document.activeElement.matches('.card .ask-more textarea')`, 'the box of the card')
    await cdp('Input.insertText', { text: words })
    await key('Enter', 'Enter', MOD)
    await until(`!!${card}?.querySelector('.question-session') && JSON.parse(window.__text).findings.find((f) => f.id === 'post-not-idempotent').explain?.requests.length === 1`, 'the question waits')
  }
  const mine = await ev(`JSON.parse(window.__text).findings.find((f) => f.id === 'post-not-idempotent').explain.requests.at(-1).id`)
  await sleep(900)
  const row = (id) => `document.querySelector('.question-response[data-question="${id}"]')`
  const sign = (id) => `${row(id)}?.querySelector('.needs-you')`, way = (id) => `${row(id)}?.querySelector('.question-session button')`
  const stop = (id) => `${row(id)}?.querySelector('.question-progress > button')`
  const shows = (id) => `${sign(id)}?.textContent === ${JSON.stringify(needs)} && window.__usable(${sign(id)}) && ${way(id)}.textContent === ${JSON.stringify(see)} && window.__usable(${way(id)})`
  const hides = (id) => `!${sign(id)}?.checkVisibility({ visibilityProperty: true }) && !${way(id)}?.checkVisibility({ visibilityProperty: true })`
  await ev(`(() => { const now = Date.now(); Date.now = () => now; for (const x of document.querySelectorAll('.question-elapsed')) x.textContent = '2:01' })()`)
  /** The card's buttons in view, and its own scroll where the press left it. */
  const settle = async () => {
    await ev(`document.activeElement.blur(); document.querySelector('.diff').scrollBy(0, ${card}.getBoundingClientRect().bottom - innerHeight + 70)`)
    await sleep(700)
  }
  for (let i = 0; i < 5; i++) await ev(`document.querySelector('.workspace-toast .icon-btn')?.click()`), await sleep(100) // the note that it went out lies over the buttons
  await settle()
  /** Everything in the card that can be pressed, the card and how far it is scrolled. */
  const places = () => ev(`(() => {
    const c = ${card}, at = (x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 10) / 10) }
    return { card: at(c), body: at(c.querySelector('.card-body')), scrolled: c.querySelector('.card-body').scrollTop, buttons: [...c.querySelectorAll('button')].filter((b) => b.checkVisibility({ visibilityProperty: true }) && !b.closest('.question-session')).map((b) => [b.textContent, ...at(b)]) }
  })()`)
  const body = `${card}.querySelector('.card-body').getBoundingClientRect()`
  const inSight = (el) => ev(`(() => { const r = (${el}).getBoundingClientRect(), b = ${body}; return r.top >= b.top - .5 && r.bottom <= b.top + ${card}.querySelector('.card-body').clientHeight + .5 && r.left >= b.left && r.right <= b.right })()`)
  /** A hand on its way to a button meets that button: each old place is pressed for real, and only what it hit is kept. */
  const pressOld = async (buttons) => {
    let pressed = 0
    const from = await ev(`${body}.top`)
    await ev(`window.__trap = (e) => { e.preventDefault(); e.stopImmediatePropagation(); window.__hit = e.target.closest('button')?.textContent }; addEventListener('click', window.__trap, true)`)
    for (const [name, x, y, w, h] of buttons) {
      if (y < from || y + h > await ev('innerHeight')) continue
      for (const [px, py] of [[x + w / 2, y + 3], [x + w / 2, y + h - 3]]) {
        if (!(await ev(`!!document.elementFromPoint(${px}, ${py})?.closest('.file')`))) continue // the page's own foot is over it
        await ev('window.__hit = undefined')
        await tap(px, py)
        assert.equal(await ev('window.__hit'), name, `the old place of ${name}`)
        pressed++
      }
    }
    await ev(`removeEventListener('click', window.__trap, true)`)
    return pressed
  }
  const reopen = async () => {
    await ev(`document.querySelector('button.chip[id^="card-"]').click()`)
    await until(`${card}.matches('button.chip')`, 'another finding is open')
    await sleep(400)
    await ev(`document.querySelector('[data-anchor="row.post-not-idempotent"]').click()`)
    await until(`!!${card}?.querySelector('.card-body')`)
    await sleep(700)
    await settle()
  }
  if (process.env.OPENED) {
    // The card's edge goes through the line that waits. Opened again at that height, it shows the line whole.
    const line = () => ev(`(() => { const r = ${row(mine)}.getBoundingClientRect(), b = ${card}.querySelector('.card-body'), v = b.getBoundingClientRect(); return [b.scrollTop, r.top - v.top, r.bottom - v.top, b.clientHeight] })()`)
    await ev(`${card}.querySelector('.card-body').scrollTop = 0; ${card}.querySelector('.card-resize').focus({ preventScroll: true })`)
    let cut
    for (let i = 0; i < 40; i++) {
      await sleep(60)
      cut = await line()
      if (cut[2] > cut[3] + 2) break
      await key('ArrowUp', 'ArrowUp')
    }
    assert.ok(cut[0] === 0 && cut[1] < cut[3] && cut[2] > cut[3], `the edge cuts the line: ${cut}`)
    await reopen()
    const [, top, bottom, height] = await line()
    assert.ok(top >= -0.5 && bottom <= height + 0.5, `the line is whole: ${[top, bottom, height]}`)
  }
  let was = await places()
  if (process.env.SIZED) {
    await tell(mine, 't-mine')
    await until(shows(mine), 'the sign comes, whole')
    await sleep(300)
    assert.deepEqual(await places(), was, 'nothing moves in a card sized by hand')
    await shot('sized')
    assert.equal(await inSight(way(mine)), true, 'the way to the session is whole in sight')
    // Where the person scrolled to in the open card stays.
    await ev(`${card}.querySelector('.card-body').scrollTop = 0`)
    await tell(mine)
    await until(hides(mine))
    await tell(mine, 't-mine')
    await sleep(300)
    assert.equal(await ev(`${card}.querySelector('.card-body').scrollTop`), 0, 'the person’s own scroll stays')
    assert.ok(await ev(`${row(mine)}.getBoundingClientRect().top > ${body}.bottom`), 'the whole line lies below the card’s edge')
    await reopen()
    await until(shows(mine), 'a card opened again shows its sign')
    assert.equal(await inSight(way(mine)), true, 'and the whole way to the session')

    // An answer, a failure or Cancel leaves the buttons where they were. Opened again or sized by hand, the card is as low as the person made it.
    const feet = async () => { const now = await places(); return { card: now.card, buttons: (await ev(`[...${card}.querySelectorAll('.card-foot button')].map((b) => b.textContent)`)).map((name) => now.buttons.findLast((b) => b[0] === name)) } }
    let id = mine
    for (const [how, change] of [
      ['failure', `q.error = '\\u2063i18n:agent.questionNoSession'`],
      ['answer', `q.answeredAt = q.at; f.thread.push({ id: 'answer-' + q.id, from: 'agent', requestId: q.id, at: q.at, text: 'Yes.' })`],
      ['cancel', undefined],
      ['failure-low', `q.error = '\\u2063i18n:agent.questionNoSession'`] // in a window made lower meanwhile
    ]) {
      if (how !== 'failure') {
        id = `low-${how}`
        await edit(`(f) => { f.thread = []; f.explain.requests = [{ id: '${id}', kind: 'question', agent: true, recipientId: 'claude', at: ${waitsSince}, text: 'And now?' }] }`)
        await until(`!!${way(id)}`, `a question to end by ${how}`)
        await tell(id, 't-mine')
        await reopen()
        await until(shows(id), `its sign is on before the ${how}`)
      }
      if (how === 'failure-low') {
        await cdp('Emulation.setDeviceMetricsOverride', { width: +process.env.W, height: 660, deviceScaleFactor: 1, mobile: false })
        await sleep(600)
        await settle()
        assert.ok((await places()).card[3] <= 660 * 0.85 + 1, 'the upper limit counts while it waits')
        await ev(`${card}.querySelector('.card-body').scrollTop = 1e6`)
        assert.equal(await inSight(way(id)), true, 'the card’s own scroll gets to the way to the session')
      }
      const before = await feet()
      if (change) await edit(`(f) => { const q = f.explain.requests.at(-1); ${change} }`)
      else await press(stop(id))
      await until(`!!${row(id)} && !${way(id)}`, `the line ends by ${how}`)
      await sleep(600)
      assert.deepEqual(await feet(), before, `the buttons stay: ${how}`)
      assert.ok(await pressOld(before.buttons) >= 6, how)
      await shot(`ended-${how}`)
      if (how === 'failure-low') break // its own height is above this window's limit
      if (how === 'answer') {
        await ev(`${card}.querySelector('.card-resize').focus({ preventScroll: true })`)
        await key('ArrowUp', 'ArrowUp')
        await sleep(300)
      } else await reopen()
      const height = (await places()).card[3]
      assert.ok(height < before.card[3], `its own height counts again: ${how}: ${height}, was ${before.card[3]}`)
    }
    assert.ok(!logs.some((l) => l.startsWith('EXC')), logs.join('\n'))
    return console.log('SIZED', JSON.stringify({ loc, W: process.env.W, body: was.body[3] }))
  }
  await shot('before')
  // Before it is needed, no hand, key or screen reader gets to it.
  const named = async (name) => (await cdp('Accessibility.queryAXTree', { objectId: (await cdp('Runtime.evaluate', { expression: 'document.body' })).result.objectId, accessibleName: name, role: 'button' })).nodes.filter((n) => !n.ignored).length
  assert.equal(await ev(hides(mine)), true, 'nothing shows yet')
  const place = await ev(`(() => { const r = ${way(mine)}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  await tap(...place)
  await ev(`${stop(mine)}.focus()`)
  await key('Tab', 'Tab')
  assert.equal(await ev(`!!document.activeElement.closest('.question-session')`), false, 'Tab goes past it')
  assert.equal(await named(see), 0, 'a screen reader does not find it')
  assert.equal(await ev('window.__shown'), undefined, 'a press there does nothing')
  await tell('another', 't-another')
  await sleep(200)
  assert.equal(await ev(hides(mine)), true, 'another question’s agent is no news here')

  await settle() // Tab scrolled to what it reached
  was = await places()
  await ev('window.__said = []')
  await tell(mine, 't-mine')
  await until(shows(mine), 'the sign and the way to the session can be read and pressed')
  await sleep(300)
  assert.deepEqual(await places(), was, 'nothing in the card moves as the sign comes')
  assert.equal(await inSight(way(mine)), true, 'the way to the session is whole in sight')
  assert.equal(await named(see), 1, 'a screen reader finds it')
  assert.equal(await ev(`document.documentElement.scrollWidth <= innerWidth`), true, 'nothing runs out sideways')
  await shot('asks')
  const pressed = await pressOld(was.buttons)
  assert.ok(pressed >= 4, `old places pressed: ${pressed}`)
  if (process.env.MATRIX || process.env.OPENED) return console.log('MATRIX', JSON.stringify({ loc, W: process.env.W, pressed, body: was.body[3] }))

  await tell(mine, 't-mine') // the worker says it at each look
  await sleep(1300)
  assert.equal(await ev(`window.__said.filter((x) => x.includes(${JSON.stringify(`Claude · ${needs}`)})).length`), 1, 'it is said once')
  await press(way(mine))
  await until('window.__shown?.length === 1')
  assert.deepEqual(await ev('window.__shown'), ['t-mine'], 'the question’s own terminal opens')
  await ev('window.__closed = true')
  await press(way(mine))
  await until(`document.body.innerText.includes('Terminal closed')`, 'a closed terminal is said')
  await ev(`window.__closed = false; ${way(mine)}.focus()`)
  await tell(mine)
  await until(hides(mine), 'the sign goes as the agent goes on')
  assert.deepEqual(await places(), was, 'nothing in the card moves as it goes')
  assert.equal(await ev(`document.activeElement === ${row(mine)}`), true, 'the keyboard stays at the question')

  // What is written, selected or composed in the card stays as the sign comes and goes: the card is not drawn again.
  await key('?', 'Slash', 8)
  await until(`document.activeElement.matches('.card .ask-more textarea')`, 'the next question’s box')
  await cdp('Input.insertText', { text: 'abcdef' })
  await ev(`window.__box = document.activeElement; window.__box.setSelectionRange(2, 4); window.__card = ${card}; window.__ended = 0; window.__box.addEventListener('compositionend', () => window.__ended++)`)
  const kept = () => ev(`[window.__box === document.activeElement, window.__box.isConnected, window.__card === ${card}, window.__box.value, window.__box.selectionStart, window.__box.selectionEnd]`)
  const on = (id) => `!${sign(id)}.inert`
  await tell(mine, 't-mine')
  await until(on(mine))
  assert.deepEqual(await kept(), [true, true, true, 'abcdef', 2, 4])
  await cdp('Input.imeSetComposition', { text: 'ㅎ', selectionStart: 1, selectionEnd: 1 })
  await tell(mine)
  await until(hides(mine))
  await cdp('Input.imeSetComposition', { text: '하', selectionStart: 1, selectionEnd: 1 })
  await tell(mine, 't-mine')
  await until(on(mine))
  assert.deepEqual([await kept(), await ev('window.__ended')], [[true, true, true, 'ab하ef', 3, 3], 0], 'a syllable goes on')
  await cdp('Input.insertText', { text: '하' })
  await key('Escape', 'Escape')
  await tell(mine)

  // Two questions of the card and one about its file wait, each in a terminal of its own.
  const later = (id) => `f.explain.requests.push({ id: '${id}', kind: 'question', agent: true, recipientId: 'codex', at: ${waitsSince}, text: 'And ${id}?' })`
  await edit(`(f) => { ${later('second')} }`)
  await until(`!!${row('second')}`, 'a second question waits')
  const box = `document.querySelector('[data-anchor="ask-file:src/api/client.ts"]')`
  await ev(`${box}.scrollIntoView({ block: 'center' }); ${box}.click()`)
  await until(`document.activeElement.matches('.gh-compose textarea')`, 'the box of the file')
  await cdp('Input.insertText', { text: 'Why?' })
  await ev(`document.querySelector('.gh-compose [data-send]').click()`)
  const code = `document.querySelector('.gh-asked')`, codeSign = `${code}?.querySelector('.gh-waiting .needs-you')`
  await until(`!!${codeSign}`, 'the question card waits')
  await ev(`${code}.scrollIntoView({ block: 'center' })`)
  await sleep(1300)
  const codePlaces = () => ev(`[${code}, ...${code}.querySelectorAll('button, .gh-elapsed')].map((x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.width, r.height] })`)
  const codeWas = await codePlaces()
  const codeHides = `!!${codeSign} && !${codeSign}.checkVisibility({ visibilityProperty: true })`
  assert.equal(await ev(codeHides), true)
  await ev('window.__codeAsks = true; window.__said = []')
  await until(`window.__usable(${codeSign}) && ${codeSign}.textContent === ${JSON.stringify(needs)}`, 'the question card says it too')
  assert.deepEqual(await codePlaces(), codeWas, 'nothing in the question card moves')
  const ways = `[...${code}.querySelectorAll('button')].filter((b) => b.textContent === ${JSON.stringify(see)})`
  assert.equal(await ev(`${ways}.length`), 1, 'one way to the session')
  assert.deepEqual(await ev(`[${hides(mine)}, ${hides('second')}]`), [true, true], 'only the question whose agent asks')
  await tell('second', 't-second')
  await sleep(300)
  await shot('code-asks')
  await ev('window.__codeAsks = undefined')
  await sleep(2300)
  assert.equal(await ev(`window.__usable(${codeSign})`), true, 'not knowing is not going on')
  assert.equal(await ev(`window.__said.filter((x) => x.includes(${JSON.stringify(`Codex · ${needs}`)})).length`), 2, 'each is said once')
  await ev('window.__shown = []')
  await press(`${ways}[0]`)
  await ev(`document.querySelector('[data-anchor="row.post-not-idempotent"]').click()`) // Monaco takes a card away that is out of view
  await sleep(600)
  await ev(`${row('second')}.scrollIntoView({ block: 'center' })`)
  await sleep(500)
  await until(shows('second'), 'the second question’s sign')
  assert.equal(await ev(hides(mine)), true, 'the first question of the card shows none')
  await press(way('second'))
  await until('window.__shown.length === 2')
  assert.deepEqual(await ev('window.__shown'), ['t-code', 't-second'], 'each opens its own terminal')
  await ev('window.__codeAsks = false')
  await until(codeHides, 'the sign goes')

  // Each other end, from a sign that is on.
  for (const [how, change] of [
    ['it failed', () => `q.error = '\\u2063i18n:agent.questionNoSession'`],
    ['its answer came', (id) => `q.answeredAt = q.at; f.thread.push({ id: 'answer-${id}', from: 'agent', requestId: '${id}', at: q.at, text: 'When its response times out.' })`],
    ['it is cancelled', undefined]
  ]) {
    const id = `end-${how.split(' ').at(-1)}`
    await edit(`(f) => { f.explain.requests = []; f.thread = []; ${later(id)} }`)
    await until(`!!${row(id)}`, `a question to end: ${how}`)
    await tell(id, `t-${id}`)
    await ev(`${row(id)}.scrollIntoView({ block: 'center' })`)
    await sleep(300)
    await until(shows(id), `its sign is on before ${how}`)
    if (change) await edit(`(f) => { const q = f.explain.requests.find((q) => q.id === '${id}'); ${change(id)} }`)
    else await press(stop(id))
    await until(`!${sign(id)} && !${way(id)}`, `the sign goes: ${how}`)
  }
  assert.ok(!logs.some((l) => l.startsWith('EXC')), logs.join('\n'))
}
