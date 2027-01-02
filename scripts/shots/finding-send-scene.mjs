// The Ask button in the question box of a finding's card: a press sends what the key sends, once.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const WORDS = 'Which caller retries this?'

export async function scene({ ev, cdp, click, key, sleep, MOD, OUT, logs, name }) {
  const until = async (what, expr) => {
    for (let i = 0; i < 200; i++) { if (await ev(expr)) return; await sleep(50) }
    assert.fail(`${what}: ${await ev(`document.querySelector('.card')?.innerText`)}\n${logs.slice(-6).join('\n')}`)
  }
  const shot = async (what) => writeFileSync(join(OUT, `finding-send-${what}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const box = '.card .ask-more textarea', send = '.card .ask-more [data-send$=":ask"]'
  const open = async (words) => {
    await ev(`document.activeElement.blur()`)
    await key('?', 'Slash', 8)
    // The box's first frame grows the textarea. Centering its button before that frame scrolls to the one-row layout.
    await until('the question box opens at its measured height', `document.activeElement.matches('${box}') && !!document.activeElement.style.height`)
    if (words) await cdp('Input.insertText', { text: words })
  }
  /** Where `sel` stands still with nothing over it. A key in a text box that is out of view would only show the box. */
  const place = async (sel = send) => {
    await until(sel, `!!document.querySelector('${sel}')`)
    // Scroll the card body only. Scrolling Monaco's ancestors also moves the whole card when Monaco follows the diff.
    await ev(`document.querySelector('${sel}').scrollIntoView({ block: 'center', container: 'nearest' })`)
    await ev('window.__at = 0')
    await until(`${sel} stands still`, `(() => { const b = document.querySelector('${sel}'), r = b.getBoundingClientRect(), was = String(window.__at); window.__at = [r.x + r.width / 2, r.y + r.height / 2]; return was === String(window.__at) && b.contains(document.elementFromPoint(...window.__at)) })()`)
    return ev('window.__at')
  }
  /** What went out since the last look, once the box is gone. */
  const sent = async (at = box) => {
    await until('the box closes', `!document.querySelector('${at}')`)
    await until('the question goes out', 'window.__asks.length > 0')
    await sleep(500)
    return ev('window.__asks.splice(0)')
  }
  const answered = async () => {
    await ev(`window.__answer()`)
    await until('the answer', `!document.querySelector('.card .answer-row.live')`)
  }
  const decisions = () => ev(`JSON.stringify(JSON.parse(window.__ackBuffer()).findings.map((f) => f.decision ?? null))`)

  await until('the card', `!!document.querySelector('.card')`)
  await sleep(800)
  await ev(`(() => {
    window.__asks = []
    window.__handlers['explain.ask'] = ({ ask }) => new Promise((done) => {
      window.__asks.push([ask.choice, ask.text ?? ''])
      window.__answer = () => done({ answer: 'Seeded answer.', steps: [] })
    })
  })()`)
  const undecided = await decisions()

  await open(WORDS)
  const at = await place()
  await shot('box')
  // The box is no wider for it (at 320 px the choices below already are wider than the card), and the first Tab from the text goes to it.
  assert.equal(await ev(`(() => { const x = document.querySelector('.card .ask-more'), row = x.querySelector('.gh-row'), wide = x.scrollWidth; row.style.display = 'none'; const without = x.scrollWidth; row.style.display = ''; return wide - without })()`), 0, 'the button makes the box no wider')
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  assert.equal(await ev(`document.activeElement.matches('${send}')`), true, 'Tab goes from the text to the button')

  // A double click: one question, and its second press does nothing to what comes to that place.
  await click(...at)
  await sleep(150) // as a hand: the card is drawn without the box by then
  for (const [type, buttons] of [['mousePressed', 1], ['mouseReleased', 0]]) await cdp('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', buttons, clickCount: 2 })
  assert.deepEqual(await sent(), [['more', WORDS]], 'a double click sends the question once')
  assert.deepEqual([await decisions(), await ev(`!!document.querySelector('.walk')?.checkVisibility()`)], [undecided, false], 'a double click decides nothing and opens no walkthrough')
  assert.equal(await ev(`!!document.querySelector('.card .answer-row.live')`), true, 'the question is on its way')
  await shot('sent')

  // The box opens again while that one is on its way. The key sends too, once.
  await open(WORDS)
  await place(box)
  await key('Enter', 'Enter', MOD)
  assert.deepEqual(await sent(), [['more', WORDS]], 'the key sends the question once')
  await answered()

  // Empty, both ask for more detail.
  await open()
  await click(...await place())
  assert.deepEqual(await sent(), [['more', '']], 'the button of an empty box')
  await answered()
  await open()
  await place(box)
  await key('Enter', 'Enter', MOD)
  assert.deepEqual(await sent(), [['more', '']], 'the key in an empty box')
  await answered()

  // In a card made as low as it goes, the button can still be reached.
  await ev(`document.querySelector('.card .card-resize').focus()`)
  for (let i = 0; i < 40; i++) await key('ArrowUp', 'ArrowUp')
  await open(WORDS)
  const low = await place()
  await shot('low')
  await click(...low)
  assert.deepEqual(await sent(), [['more', WORDS]], 'the button in a low card')
  await answered()

  // At a step of the walkthrough, where what is wider than the pane is cut off. Not scrolled to: that would move what a person cannot.
  await ev('document.activeElement.blur()')
  await key('e', 'KeyE')
  await until('the walkthrough', `!!document.querySelector('.walk .nav')?.checkVisibility()`)
  await key('ArrowRight', 'ArrowRight')
  await key('?', 'Slash', 8)
  const step = '.walk .ask-more textarea', stepSend = '.walk .ask-more [data-send$=":ask"]'
  await until('the question box of the step opens', `document.activeElement.matches('${step}')`)
  await cdp('Input.insertText', { text: WORDS })
  await sleep(500)
  await shot('step')
  const inView = () => ev(`(() => { const b = document.querySelector('${stepSend}'), r = b.getBoundingClientRect(), n = document.querySelector('.narration').getBoundingClientRect(); return [r.left >= n.left && r.right <= n.right && r.right <= innerWidth, b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))] })()`)
  assert.deepEqual(await inView(), [true, true], 'the button at a step is on screen')
  // In a low window the wheel brings it.
  const width = await ev('innerWidth')
  await cdp('Emulation.setDeviceMetricsOverride', { width, height: 480, deviceScaleFactor: 1, mobile: false })
  await sleep(500)
  const [x, y] = await ev(`(() => { const r = document.querySelector('.narration').getBoundingClientRect(); return [r.x + 8, r.y + 8] })()`)
  for (let i = 0; i < 10 && !(await inView())[1]; i++) { await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 120 }); await sleep(150) }
  await shot('step-low')
  assert.deepEqual(await inView(), [true, true], 'the button at a step can be reached in a low window')
  await click(...await ev(`(() => { const r = document.querySelector('${stepSend}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))
  assert.deepEqual(await sent(step), [['more', WORDS]], 'the button at a step')
  console.log(`PASS finding-send ${name}`)
}
