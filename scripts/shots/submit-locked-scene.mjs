import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, click, key, sleep, OUT }) {
  const at = (name) => `document.querySelector('[data-anchor="${name}"]')`
  const press = async (el) => click(...await ev(`(() => { const r = ${el}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))
  const until = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}`)
  }
  const field = at('submit.text')
  const submit = "document.querySelector('.gh-submit button.primary')"
  const selected = "document.querySelector('.gh-radios input:checked')?.value"
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await until(`!!${at('btn.ghSubmit')}`)
  await ev(`window.__handlers['gh.mutate'] = ({ mutation }) => new Promise((_, reject) => {
    window.__submission = mutation
    window.__rejectSubmit = () => reject(new Error('\\u2063i18n:gh.err.forbidden{"detail":"Seeded review refusal"}'))
  })`)
  await press(at('btn.ghSubmit'))
  await until(`document.activeElement === ${field}`)
  await cdp('Input.insertText', { text: 'Sample review' })
  await press(submit)
  await until('!!window.__submission')
  await until(`${submit}?.textContent.includes('GitHub에 보내는 중')`)
  await until(`getComputedStyle(${at('submit.cancel')}).opacity === '0.5' && getComputedStyle(${submit}).opacity === '0.5'`)
  writeFileSync(join(OUT, 'submit-sending.png'), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  assert.equal(await ev(`document.activeElement === ${submit}`), true, 'Submit keeps focus when locked')
  assert.deepEqual(await ev('window.__submission'), { op: 'submit', event: 'COMMENT', body: 'Sample review' })
  await press(at('submit.APPROVE'))
  await key('ArrowRight', 'ArrowRight')
  assert.equal(await ev(selected), 'COMMENT', 'mouse and keyboard leave the sent choice selected')
  await press(field)
  await cdp('Input.insertText', { text: 'Too late' })
  assert.equal(await ev(`${field}.value`), 'Sample review')
  await key('Escape', 'Escape')
  assert.equal(await ev(`!!${field}`), true, 'Escape keeps the dialog open')
  await click(4, 4)
  assert.equal(await ev(`!!${field}`), true, 'the backdrop keeps the dialog open')
  await press(at('submit.cancel'))
  assert.equal(await ev(`document.activeElement === ${at('submit.cancel')}`), true, 'Cancel stays in the dialog and keeps focus')
  await ev('window.__rejectSubmit()')
  await until("document.querySelector('.gh-submit [role=alert]')?.textContent.includes('Seeded review refusal')")
  assert.deepEqual(await ev(`[document.activeElement === ${at('submit.cancel')}, ${selected}, ${field}.value]`), [true, 'COMMENT', 'Sample review'])
  await press(at('submit.REQUEST_CHANGES'))
  assert.equal(await ev(selected), 'REQUEST_CHANGES')
  await press(field)
  await cdp('Input.insertText', { text: 'New text' })
  assert.match(await ev(`${field}.value`), /New text/)
  await ev('window.__rejectSubmit = undefined')
  await press(submit)
  await until('!!window.__rejectSubmit')
  await ev('window.__rejectSubmit()')
  await until("document.querySelector('.gh-submit [role=alert]')?.textContent.includes('Seeded review refusal')")
  assert.equal(await ev(`document.activeElement === ${submit}`), true, 'Submit keeps focus when unlocked')
  // Sent from the text: the caret stays in it, also when the answer comes while the person is in another pane.
  for (const away of [false, true]) {
    await ev(`${field}.focus(); ${field}.setSelectionRange(3, 3); window.__rejectSubmit = undefined`)
    await key('Enter', 'Enter', process.platform === 'darwin' ? 4 : 2)
    await until(`!!window.__rejectSubmit && ${field}.readOnly`)
    if (away) await ev(`document.hasFocus = () => false; dispatchEvent(new Event('blur'))`)
    await ev('window.__rejectSubmit()')
    await until(`!${field}.readOnly`)
    if (away) await ev(`delete document.hasFocus; dispatchEvent(new Event('focus'))`)
    await sleep(200)
    assert.deepEqual(await ev(`[document.activeElement === ${field}, ${field}.selectionStart]`), [true, 3], away ? 'back from another pane' : 'refused')
  }
  await press(at('submit.cancel'))
  assert.equal(await ev(`!!${field}`), false)
  console.log('PASS submit-locked')
}
