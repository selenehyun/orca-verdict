// Changes of form only on the real screen (node scripts/shots/real.mjs off formatting unified|split formatting), answered by the real
// comparison (src/forms.mjs): invented code in the review `formatting`, with a reformatted call, a body indented for a new `if`, which shows, one with another
// indentation beside a real change, a file with
// nothing but formatting and a note on it, a query whose white space is text, and YAML.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { REVIEW_EXT } from '../../src/build.mjs'
import { sameForm } from '../../src/forms.mjs'
import ts from '../../vendor/typescript/typescript.cjs'

export async function scene({ ev, cdp, click, sleep, OUT, name, logs }) {
  const { files } = JSON.parse(readFileSync(new URL(`./formatting${REVIEW_EXT}`, import.meta.url), 'utf8'))
  const wait = async (expr) => {
    for (let i = 0; i < 80; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(100)
    }
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => writeFileSync(join(OUT, `formatting-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (await ev('innerWidth < 600')) await wait(`(() => { const list = document.querySelector('header .icon-btn[aria-expanded]'); if (list?.ariaExpanded === 'true') list.click(); return list?.ariaExpanded === 'false' })()`)
  /** Each row of a file: its text, and whether it lies whole in the file's box, on one line, open to a screen reader. */
  const rows = (path) => ev(`[...[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}').querySelectorAll('.form-row')].filter((b) => b.checkVisibility({ visibilityProperty: true })).map((b) => {
    const at = b.getBoundingClientRect(), host = b.closest('.host').getBoundingClientRect()
    return [b.textContent, at.left >= host.left && at.height >= 24 && !b.closest('[aria-hidden="true"]')]
  })`)
  const code = (path) => ev(`[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}').querySelector('.host').innerText.replaceAll('\\u00a0', ' ')`)
  const box = (sel) => ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: b.left + Math.min(40, b.width / 2), y: b.top + b.height / 2, top: b.top } })()`)
  const call = '[data-anchor="form.src/send.ts:7"]', body = '[data-anchor="form.src/send.ts:27"]'

  // There from the first draw, before anything is proven, so that nothing moves later.
  await wait(`document.querySelector('${call}')?.textContent.startsWith('Checking')`)
  await wait('window.__asked?.length')
  await sleep(700)
  const before = await box(body)
  const paths = []
  const answer = async () => {
    for (const { now, spans } of (await ev('__asked.map((x) => x.input)')).slice(paths.length)) {
      const { content } = files.find((f) => f.path === now.path)
      await ev(`__asked[${paths.length}].done(${JSON.stringify({ same: sameForm(() => ts, now.path, content.base, content.head, spans) })})`)
      paths.push(now.path)
    }
  }
  await answer()
  await wait(`document.querySelector('${call}')?.textContent === '4 lines with only formatting changes'`)
  await sleep(700)
  assert.deepEqual(await rows('src/send.ts'), [['4 lines with only formatting changes', true], ['3 lines with only formatting changes', true]])
  assert.equal((await box(body)).top, before.top, 'the code stood still')
  assert.match(await code('src/send.ts'), /RETRIES = 5/, 'a real change shows')
  assert.match(await code('src/send.ts'), /if \(!invoice\.paid\)/)
  assert.match(await code('src/send.ts'), /daysLate/, 'so do lines that stand under a condition now')
  assert.doesNotMatch(await code('src/send.ts'), /dueDate|currency/)
  await capture('folded')
  // A file is asked about once it is near the screen.
  await ev(`document.querySelector('main.diff').scrollTop = 1e6`)
  await wait('__asked.length === 3')
  await answer()
  await sleep(500)
  assert.deepEqual(paths.sort(), ['src/labels.ts', 'src/query.ts', 'src/send.ts'], 'only files with such lines, once')
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(300)
  assert.deepEqual(await rows('src/labels.ts'), [['5 lines with only formatting changes', true]], 'lines with a note never fold')
  assert.match(await code('src/labels.ts'), /return labels\[state\];/)
  assert.deepEqual(await rows('src/query.ts'), [], 'white space inside a text is a change')
  assert.deepEqual(await rows('config/mail.yaml'), [], 'so it is in YAML')
  assert.deepEqual(await ev(`[...document.querySelectorAll('.file-head')].map((x) => x.querySelector('.file-status')?.textContent ?? '')`), ['', 'Only formatting changes', '', ''])
  const counts = files.map((f) => ['add', 'del'].map((type) => f.hunks.flatMap((h) => h.lines).filter((l) => l.type === type).length))
  assert.deepEqual(await ev(`[...document.querySelectorAll('.file-head')].map((x) => [Number(x.querySelector('.plus').textContent.slice(1)), Number(x.querySelector('.minus').textContent.slice(1))])`), counts, 'the counts stay')

  // A press opens a row where it stands; so does Enter, and the first line has the keyboard then.
  const at = await box(call)
  await click(at.x, at.y)
  await wait(`!document.querySelector('${call}')`)
  await sleep(700)
  assert.match(await code('src/send.ts'), /currency: invoice\.currency,/)
  assert.equal((await rows('src/send.ts')).length, 1)
  await capture('opened')
  await ev(`document.querySelector('${body}').focus()`)
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  await wait(`!document.querySelector('${body}')`)
  await sleep(500)
  assert.match(await code('src/send.ts'), /dueDate/)
  assert.equal(await ev(`document.activeElement.closest('section.file')?.ariaLabel`), 'src/send.ts')

  // The switch in View settings: off shows every line, on again leaves what was opened open.
  const flip = async () => { await ev(`document.querySelector('[data-anchor="settings.forms"]').click()`); await sleep(500) }
  await ev(`document.querySelector('[data-anchor="header.settings"]').click()`)
  await wait(`document.querySelector('[data-anchor="settings.forms"]')?.ariaChecked === 'true'`)
  await capture('settings')
  // The code below the rows stays where it is on screen.
  const low = `(() => { const l = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.includes('limit')); return Math.round(l.getBoundingClientRect().top) })()`
  await cdp('Emulation.setDeviceMetricsOverride', { width: await ev('innerWidth'), height: 420, deviceScaleFactor: 1, mobile: false })
  await sleep(300)
  await ev(`(() => { const d = document.querySelector('main.diff'), l = ${low}; d.scrollTop += l - d.getBoundingClientRect().top - 90 })()`)
  await sleep(700)
  const still = await ev(low)
  await flip()
  assert.equal(await ev(low), still, 'the code below stood still')
  assert.equal(await ev(`document.querySelectorAll('.form-row').length`), 0)
  await ev(`[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === 'src/labels.ts').scrollIntoView({ behavior: 'instant' })`)
  await sleep(300)
  assert.match(await code('src/labels.ts'), /paid: "Paid"/)
  await flip()
  assert.deepEqual([(await rows('src/send.ts')).length, (await rows('src/labels.ts')).length], [0, 1])

  // Going to a definition that is in a row opens it.
  await ev(`window.__handlers['symbols.find'] = async () => ({ state: 'found', places: [{ path: 'src/labels.ts', line: 3, col: 3, name: 'open', text: 'open: "Open",' }] })`)
  await ev(`document.querySelector('[data-anchor="header.settings"]').click()`)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(500)
  const word = await ev(`(() => { const l = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.includes('RETRIES') && !x.closest('.line-delete')); const n = [...l.querySelectorAll('span span')].find((x) => x.textContent.includes('RETRIES')).getBoundingClientRect(); return { x: n.left + 20, y: n.top + n.height / 2 } })()`)
  await click(word.x, word.y)
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'F12', code: 'F12', windowsVirtualKeyCode: 123 })
  await wait(`!document.querySelector('.form-row')`)
  await wait(`[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === 'src/labels.ts').innerText.replaceAll('\\u00a0', ' ').includes('open: "Open",')`)
  assert.deepEqual(logs.filter((x) => x.startsWith('EXC')), [])
  console.log(`PASS formatting ${name}`)
  process.exit(0)
}
