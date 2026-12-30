// Where a package with another version, or one that is gone, is imported outside the pull request: the text and the box of the reach scene, at
// the lines of a package.json, answered by the real engine over invented files (packages.js).
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { base, head } from './packages.js'
import { answering } from './reach-scene.mjs'

export async function scene({ ev, cdp, key, sleep, OUT, logs, name }) {
  const capture = async (stage) => writeFileSync(join(OUT, `packages-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(50)
    }
    await capture('timeout')
    throw new Error(`Timed out: ${expr}\nasked: ${await ev('JSON.stringify(__asked.map((x) => x.input))')}\n${logs.join('\n')}`)
  }
  await answering({ ev, sleep, wait, logs, head, base })
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  const texts = `[...document.querySelectorAll('.reach-note')].filter((x) => x.checkVisibility({ visibilityProperty: true })).map((x) => x.textContent)`
  const places = () => ev(`[...document.querySelectorAll('.host .view-line, .file-head')].filter((x) => x.checkVisibility()).map((x) => { const b = x.getBoundingClientRect(); return [x.textContent.slice(0, 40), Math.round(b.top * 10), Math.round(b.height * 10)].join('|') }).sort()`)
  /** The code of the line a text is on. */
  const lineOf = (text) => ev(`(() => {
    const note = [...document.querySelectorAll('.reach-note')].find((x) => x.textContent.startsWith(${JSON.stringify(text)}))
    const at = note.getBoundingClientRect()
    return [...note.closest('.editor').querySelectorAll('.view-line')].filter((x) => { const b = x.getBoundingClientRect(); return b.height && Math.abs(b.top - at.top) < 3 && b.left < at.left }).map((x) => x.textContent.replaceAll('\\u00a0', ' ').trim())
  })()`)

  // Only once the review was there for a while.
  await wait('__asked.length > 0')
  assert.deepEqual(await ev('__asked.map((x) => [x.name, x.input.now.path])'), [['symbols.changed', 'package.json']])
  await sleep(300)
  const before = await places()
  await capture('before')
  await ev('window.__hold = undefined, true')
  await wait(`${texts}.length === 2 && __asked.every((x) => !x.open)`)
  await sleep(1300)
  // Not at the new package, nor at the one that only a tool uses: nothing says that nobody uses that.
  assert.deepEqual((await ev(texts)).sort(), ['버전 변경 · 이 PR 밖 4곳에서 import', '패키지 삭제 · 이 PR 밖 1곳에서 import'])
  assert.deepEqual(await ev(`__asked.filter((x) => x.input.spot?.path === 'package.json').map((x) => [x.input.spot.word, x.input.where.ref[0]].join(' ')).sort()`), ['date-kit a', 'lint-kit a', 'slugs a'], 'all at the new side')
  assert.ok(await ev(`__asked.filter((x) => x.input.spot?.path === 'package.json').every((x) => x.input.where.files.includes('src/checkout.ts'))`), 'told which files come last')
  assert.deepEqual(await places(), before, 'no line changed its height or place')
  assert.ok((await lineOf('버전 변경')).includes('"date-kit": "^4.0.0",'))
  assert.ok((await lineOf('패키지 삭제')).includes('"slugs": "^1.4.0"'), 'at the removed line')
  await capture('texts')

  // The usages box: the files outside first. A workspace with a version of its own is not among them.
  const peek = '.peekview-widget'
  const files = `[...document.querySelectorAll('${peek} .reference-file')].map((x) => [x.closest('.monaco-tl-row').dataset.heading, ...['.label-name', '.count'].map((c) => x.querySelector(c)?.textContent)].join(' ').trim())`
  const open = async (text, count) => {
    await ev(`[...document.querySelectorAll('.reach-note')].find((x) => x.textContent.startsWith(${JSON.stringify(text)})).click(), true`)
    await wait(`${files}.length === ${count} && !!document.querySelector('${peek} .monaco-list-row.selected')`)
    await sleep(500)
  }
  const close = async () => {
    await key('Escape', 'Escape')
    await wait(`!document.querySelector('${peek}')`)
    await sleep(500)
  }
  await open('버전 변경', 4)
  const listed = await ev(files)
  assert.deepEqual([listed[0].startsWith('이 PR에 없는 파일 '), listed.slice(0, 3).map((x) => x.replace('이 PR에 없는 파일 ', '')).sort(), listed[3]], [true, ['invoice.ts 2', 'report.ts 1', 'sent.ts 1'], '이 PR에서 바뀐 파일 checkout.ts 1'])
  await capture('box')
  await close()
  await open('패키지 삭제', 1)
  assert.deepEqual(await ev(files), ['이 PR에 없는 파일 link.ts 1'])
  await capture('removed')
  await close()

  // A limit cut the count: the number says so, and the box goes on from there.
  await ev(`(() => {
    window.__answer = (input) => (input.quiet && input.spot ? { state: 'found', more: true, resume: 7 } : undefined)
    const r = JSON.parse(__text); r.github.headSha = 'c'.repeat(40); __replace(JSON.stringify(r))
  })(), true`)
  await wait(`${texts}.includes('버전 변경 · 이 PR 밖 4곳 이상에서 import')`)
  await wait(`__asked.every((x) => !x.open)`)
  const foot = `document.querySelector('${peek} .peek-note')`, again = `${foot}.querySelector('button')`
  if (!process.env.TRACE) {
    // What is under the list fails alone: the list and the page work, the next draw brings it back, and closing leaves nothing in it.
    await ev(`(() => {
      const set = Element.prototype.setAttribute
      Element.prototype.setAttribute = function (key, value) {
        if (key === 'class' && value === 'btn sm') throw new Error('seeded note failure')
        return set.call(this, key, value)
      }
      window.__restoreNote = () => { Element.prototype.setAttribute = set }
    })()`)
    await open('버전 변경', 4)
    assert.deepEqual(await ev(`[${foot}.childNodes.length, ${texts}.length]`), [0, 2], 'only the note is empty')
    await ev('window.__restoreNote()')
    await close()
  }
  await open('버전 변경', 4)
  await capture('more')
  assert.equal(await ev(`${foot}.innerText.trim().length > 0 && ${again}.type`), 'button')
  // The keyboard gets to it, and Enter is a press.
  await ev(`window.__foot = ${foot}, ${again}.focus(), true`)
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  await wait('__asked.some((x) => x.input.resume === 7 && !x.open)') // the next file may be looked at by now
  await wait(`!document.querySelector('${peek} .peek-note button')`)
  assert.equal(await ev(`${files}.length`), 4)
  await close()
  if (!process.env.TRACE) assert.equal(await ev('window.__foot.isConnected || window.__foot.hasChildNodes()'), false, 'the note is released with its box')

  // Another package.json is changed too, here in the name of a group: whose import it was isn't clear, so nothing is said of it.
  await ev(`(() => {
    window.__answer = undefined
    const r = JSON.parse(__text); r.github.headSha = 'd'.repeat(40)
    r.files.push({ path: 'packages/mail/package.json', hunks: [{ header: '@@ -3,2 +3,2 @@', lines: [{ type: 'del', oldNo: 3, text: '  "dependencies": {' }, { type: 'add', newNo: 3, text: '  "overrides": {' }, { type: 'ctx', oldNo: 4, newNo: 4, text: '    "slugs": "^1.4.0"' }] }] })
    __replace(JSON.stringify(r))
  })(), true`)
  await wait(`__asked.some((x) => x.input.spot?.word === 'slugs' && x.input.where.ref[0] === 'd' && !x.open)`)
  await wait(`${texts}.includes('버전 변경 · 이 PR 밖 4곳에서 import')`)
  await sleep(300)
  assert.deepEqual(await ev(texts), ['버전 변경 · 이 PR 밖 4곳에서 import'])
  console.log(`PASS packages ${name}`)
}
