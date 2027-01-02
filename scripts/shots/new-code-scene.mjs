// Potential issues in new code, with an invented answer: off shows and asks nothing, a failure is said, and the marks move no code.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const marks = [
  { path: 'src/checkout.ts', line: 5, code: '  const base = discount(subtotal(items), code)', claim: '알 수 없는 코드도 오류 없이 정가로 계산돼요', evidence: '  return total', from: { path: 'src/cart.ts', line: 12 } },
  // The line of a finding.
  { path: 'src/cart.ts', line: 10, code: "  if (code === 'TEN') return Math.max(0, total - 10)", claim: '음수 가격은 막지 않아 소계가 줄어들 수 있어요', evidence: 'Prices and quantities are never negative.', from: { path: 'AGENTS.md' } },
  // The line of a changed behavior and of a saved explanation.
  { path: 'src/cart.ts', line: 11, code: "  if (code === 'VIP') return total * 0.8", claim: '할인한 금액을 반올림하지 않아요', evidence: "  if (code === 'VIP') return total * 0.8", from: { path: 'src/cart.ts', line: 11 } }
]
const gone = { path: 'src/text.ts', line: 2, code: 'return n.toFixed(2)', claim: '이 줄은 코드에 없어요', evidence: 'x', from: { path: 'src/text.ts', line: 2 } }

export async function scene({ ev, cdp, key, sleep, OUT, logs, name }) {
  const wait = async (what, expr) => {
    for (let i = 0; i < 120; i++) { if (await ev(expr)) return; await sleep(50) }
    await capture('timeout')
    assert.fail(`${what}\n${await ev(`document.querySelector('.plist')?.innerText`)}\n${logs.slice(-6).join('\n')}`)
  }
  const capture = async (stage) => writeFileSync(join(OUT, `new-code-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const visible = (selector) => `[...document.querySelectorAll('${selector}')].filter((x) => x.checkVisibility({ visibilityProperty: true }))`
  const anything = `document.querySelector('[class*="risk-"]')?.className ?? null`
  /** Every line of code, its number and each file's head: their place and height. */
  const places = () => ev(`[...document.querySelectorAll('.host .view-line, .host .line-numbers, .file-head')].filter((x) => x.checkVisibility()).map((x) => { const b = x.getBoundingClientRect(); return [x.matches('.file-head') ? 'head' : x.textContent, Math.round(b.top * 10), Math.round(b.left * 10), Math.round(b.height * 10)].join('|') }).sort()`)
  const still = async () => { for (let was, now = await places(); String(was) !== String(now); was = now, now = await places()) await sleep(200) }
  const set = (on) => ev(`orca.settings.set('newCodeMarks', ${on}).then(() => true)`)

  /** A press of Enter that a button takes. */
  const enter = async () => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' && { text: '\r' }) }) }

  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await wait('the code is on screen', `document.querySelector('.host .view-line')`)
  await ev(`(() => {
    window.__asked = []
    window.__handlers['explain.changedBehavior'] = async () => ({ checks: [{ hunk: 'src/cart.ts#0', basis: "  if (code === 'VIP') return total * 0.8", text: 'VIP 코드로 20% 할인해요.', before: '할인이 없었어요.', after: '20% 할인해요.' }] })
    window.__handlers['explain.newCode'] = (input) => new Promise((done, fail) => __asked.push({ input, done, fail }))
  })()`)
  if (await ev(`document.body.classList.contains('list-collapsed')`)) await ev(`document.querySelector('[data-anchor="header.list"]').click()`)
  await wait('the list is open', `document.querySelector('[data-anchor="tab.findings"]')?.checkVisibility()`)
  await ev(`document.querySelector('[data-anchor="tab.findings"]').click()`)
  await ev(`orca.settings.set('changedBehavior', false).then(() => orca.settings.set('changedBehavior', true)).then(() => true)`)
  await ev(`(() => {
    const r = JSON.parse(window.__text)
    r.selectionExplanations = [{ id: 'dot', path: 'src/cart.ts', side: 'new', line: 11, endLine: 11, col: 3, endCol: 5, head: r.github.headSha, code: 'if', summary: 'VIP', text: 'VIP' }]
    window.__replace(JSON.stringify(r))
  })()`)
  await wait('the changed behavior and the dot of the explanation are there', `document.querySelector('.changed-behavior-row') && document.querySelector('.selection-mark-dot')`)
  await still()
  await sleep(500)
  assert.deepEqual([await ev('__asked.length'), await ev(anything)], [0, null], 'off: nothing is asked or shown')
  const before = await places()

  await set(true)
  await wait('it is asked', '__asked.length === 1')
  assert.deepEqual(await ev(`[...new Set(__asked[0].input.hunks.map((x) => x.hunk.replace(/#\\d+$/, '')))]`), ['src/cart.ts', 'src/checkout.ts', 'src/legacy.ts', 'src/text.ts'])
  await wait('the list says it runs', `document.querySelector('.risk-say .spin')`)
  await ev(`__asked[0].done({ reason: '\\u2063i18n:newCode.failed' + JSON.stringify({ why: '\\u2063i18n:newCode.late' }) })`)
  await wait('the list says it failed', `document.querySelector('[data-anchor="risk.retry"]')`)
  await ev(`document.querySelector('.risk-list').scrollIntoView({ block: 'nearest' })`)
  await capture('failed')
  await still()
  assert.deepEqual(await places(), before, 'nothing in the code moved')
  await ev(`document.querySelector('[data-anchor="risk.retry"]').click()`)
  await wait('it is asked again', '__asked.length === 2')
  await ev(`__asked[1].done({ marks: ${JSON.stringify([gone, ...marks])} })`)
  await wait('the marks are there', `document.querySelectorAll('.risk-list .row').length === 3`)
  await sleep(600)
  await still()
  assert.deepEqual(await places(), before, 'the marks move no code and no head')
  assert.deepEqual(await ev(`${visible('.risk-count')}.map((x) => [x.closest('.file').ariaLabel, x.querySelector('b').textContent])`), [['src/cart.ts', '2'], ['src/checkout.ts', '1']], 'not the line that is not in the code')
  await capture('marks')
  assert.deepEqual(await ev(`${visible('.risk-count')}.flatMap((x) => {
    const a = x.getBoundingClientRect(), head = x.closest('.file-head'), all = head.getBoundingClientRect(), file = head.querySelector('.name')
    const hit = [...head.querySelectorAll('button, .gh-viewed')].filter((o) => o !== x && o.checkVisibility()).map((o) => [o, o.getBoundingClientRect()]).filter(([, b]) => b.left < a.right - 1 && b.right > a.left + 1 && b.top < a.bottom && b.bottom > a.top)
    return a.left < all.left || a.right > all.right || file.clientWidth < Math.min(file.scrollWidth, all.width < 240 ? 30 : 70) || hit.length ? [[x.textContent, hit.map(([o]) => o.className)]] : []
  })`), [], 'the count fits in the head of its file, and leaves the name its room')
  // The marks of others stay as they were: the finding's dot, the explanation's, and the name of the changed behavior.
  const cart = '[aria-label="src/cart.ts"]'
  assert.deepEqual(await ev(`[...document.querySelectorAll('${cart} :is(.gm, .selection-mark-dot), ${cart} .risk-sign')].map((x) => ['gm', 'selection-mark-dot', 'risk-sign'].find((name) => x.classList.contains(name))).sort()`), ['gm', 'selection-mark-dot'], 'no sign in the place of a dot')
  const covers = await ev(`(() => {
    const box = (x) => x.getBoundingClientRect()
    const others = ${visible('.changed-behavior-inline, .reach-note, .line-note')}.map(box)
    return ${visible('.risk-note > :last-child')}.map(box).some((a) => others.some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom - 2 && a.bottom > b.top + 2))
  })()`)
  assert.equal(covers, false, 'no reason over another label')
  if (Number(name.split('-')[2]) >= 1200 && name.includes('unified')) assert.equal(await ev(`${visible(`${cart} .risk-note`)}.length`), 2, 'after the name of the changed behavior there is room for the reason')
  const room = await ev(`[...document.querySelectorAll('.risk-note')].every((x) => x.getBoundingClientRect().right <= x.closest('.editor').getBoundingClientRect().right + 1)`)
  assert.ok(room, 'the reason ends with the code')

  // A line with a dot and no room at its end: what the card says is in the hover of its code.
  if (name.includes('split') && Number(name.split('-')[2]) >= 1200) {
    assert.equal(await ev(`${visible(`${cart} .risk-note`)}.length`), 0, 'no room for a reason here')
    const at = await ev(`(() => { const b = [...document.querySelectorAll('${cart} .editor.modified .view-line')].find((x) => x.textContent.includes("'TEN'")).getBoundingClientRect(); return { x: b.left + 20, y: b.top + b.height / 2 } })()`)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at })
    await wait('the hover is there', `${visible('.monaco-hover')}.some((x) => x.innerText.includes(${JSON.stringify(marks[1].claim)}))`)
    await sleep(400)
    const said = await ev(`${visible('.monaco-hover')}.map((x) => x.innerText).join('\\n')`)
    for (const text of ['잠재적 문제', 'AGENTS.md', marks[1].evidence, 'AI']) assert.ok(name.startsWith('light') || said.includes(text), `the hover says ${text}: ${said}`)
    assert.match(await ev(`getComputedStyle(${visible('.monaco-hover')}[0]).backgroundColor`), /^rgb\(/, 'no code shows through it')
    await capture('hover')
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
  }

  // From the title: to the line, and its card.
  await ev(`document.querySelector('[aria-label="src/checkout.ts"] .risk-count').focus()`)
  await enter()
  await wait('the card of the line opens', `document.querySelector('.risk-card:popover-open')`)
  await sleep(300)
  await capture('pressed')
  const card = await ev(`document.querySelector('.risk-card').innerText`)
  for (const said of [marks[0].claim, 'src/cart.ts:12', 'return total', 'AI']) assert.ok(card.includes(said), `the card says ${said}: ${card}`)
  await key('Escape', 'Escape')
  await wait('Esc closes it', `!document.querySelector('.risk-card')`)
  // From the sign, which has the focus again after it.
  await ev(`document.querySelector('[aria-label="src/checkout.ts"] .risk-sign').focus()`)
  await enter()
  await wait('the sign opens it', `document.querySelector('.risk-card:popover-open')`)
  await key('Escape', 'Escape')
  await wait('and it closes', `!document.querySelector('.risk-card')`)
  assert.ok(await ev(`document.activeElement.matches('.risk-sign')`), 'the focus is back on the sign')
  await sleep(300)
  assert.equal(await ev(`window.__text.includes(${JSON.stringify(marks[0].claim)}) || JSON.stringify(window.__gh?.writes ?? []).includes('checkout')`), false, 'nothing of it is in the review or sent')

  if (await ev('innerWidth <= 520')) {
    await ev(`document.querySelector('.risk-list .row').focus()`)
    await enter()
    await wait('a row of the list opens its card', `document.querySelector('.risk-card:popover-open')?.textContent.includes(${JSON.stringify(marks[0].claim)})`)
    assert.ok(await ev(`document.body.classList.contains('list-collapsed')`), 'the list makes room for the code in a narrow window')
    await key('Escape', 'Escape')
    await wait('and Esc closes it', `!document.querySelector('.risk-card')`)
  }

  await set(false)
  // The list that closed above is drawn again as it opens.
  if (await ev(`document.body.classList.contains('list-collapsed')`)) await ev(`document.querySelector('[data-anchor="header.list"]').click()`)
  const left = `[...document.querySelectorAll('.risk-count, .risk-list, .risk-line, .risk-sign, .risk-note, .risk-ticks > i')].map((x) => x.className || 'tick').join()`
  for (let i = 0; i < 60 && await ev(left); i++) await sleep(50)
  assert.equal(await ev(left), '', 'off takes all of it away')
  await sleep(300)
  assert.equal(await ev('__asked.length'), 2)

  // On and off at once: the answer to the first read comes last, and does not turn it on again.
  await ev(`(() => {
    const { settings } = orca, get = settings.get
    let first = true
    settings.get = async (key) => { const value = await get.call(settings, key); if (key === 'newCodeMarks' && first) { first = false; await new Promise((done) => setTimeout(done, 300)) } return value }
    setTimeout(() => { settings.get = get }, 1000)
  })()`)
  await set(true)
  await set(false)
  await sleep(600)
  assert.deepEqual([await ev('__asked.length'), await ev(left)], [2, ''], 'it stays off')
  await sleep(500)

  // Its switch, beside the other helps of AI.
  await ev(`document.querySelector('.ac-gear').click()`)
  await wait('View settings opens', `document.querySelector('[data-anchor="cursorSet.open"]')?.checkVisibility()`)
  await ev(`document.querySelector('[data-anchor="cursorSet.open"]').click()`)
  const row = `document.querySelector('.cur-set [data-key="newCodeMarks"]')`
  await wait('its row is there', `${row}?.ariaChecked === 'false' && !${row}.disabled`)
  await ev(`${row}.focus()`)
  await sleep(400)
  await capture('settings')
  await ev(`${row}.click()`)
  await wait('it is on, and asks', `${row}.ariaChecked === 'true' && __asked.length === 3`)
}
