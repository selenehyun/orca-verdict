// What the screen says and does when a file cannot be read, when Orca keeps nothing, and when another review takes the tab.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ID = 'negative-total'
const REASON = 'Seeded read failure'
const UNSEEN = 'GitHub에 없거나 gh 계정이 볼 수 없어요: Not Found'
const READ_ONLY = 'Orca가 이 리뷰를 읽기 전용으로 열어서 저장하지 않았어요.'
const TEXT = Array.from({ length: 30 }, (_, i) => `const line${i + 1} = ${i + 1}`).join('\n')

export async function scene({ ev, cdp, click, key, sleep, MOD, OUT, logs, name }) {
  const until = async (what, expr) => {
    for (let i = 0; i < 200; i++) { if (await ev(expr)) return; await sleep(50) }
    assert.fail(`${what}: ${await ev(`document.querySelector('.card')?.innerText + '\\n' + document.querySelector('.bar-wrap')?.innerText`)}\n${logs.slice(-6).join('\n')}`)
  }
  const shot = async (what) => writeFileSync(join(OUT, `failed-read-${what}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const press = (selector) => ev(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const finding = `JSON.parse(window.__ackBuffer()).findings.find((f) => f.id === '${ID}')`
  const card = `document.querySelector('#card-${ID}')`
  const ask = async () => {
    await ev('document.activeElement.blur()')
    await key('?', 'Slash', 8)
    await until('the question box opens', `!!document.querySelector('.ask-more .choices button')`)
    await press('.ask-more .choices button')
  }
  /** A read-only document: the bar says that nothing was saved, then lets it go. */
  const message = `document.querySelector('[data-anchor="bar.message"]')?.textContent`
  const refused = async (what) => {
    await until(`${what}: the bar says that nothing was saved`, `${message} === '${READ_ONLY}'`)
    await until(`${what}: the message goes`, `${message} !== '${READ_ONLY}'`)
  }
  /** Another write of the review file: this one with changes, or another review with this id. */
  const write = (change) => ev(`(() => {
    const r = JSON.parse(window.__ackBuffer())
    const f = r.findings.find((f) => f.id === '${ID}')
    ${change}
    window.__replace(JSON.stringify(r))
  })()`)

  await until('the PR loads', `!!document.querySelector('[data-anchor="btn.ghRefresh"]') && !!window.__session`)
  await ev(`(() => {
    window.__reads = 0
    window.__broken = '\u2063i18n:gh.err.notFound{"detail":"Not Found"}'
    window.__asks = []
    window.__handlers['file.read'] = async ({ path }) => {
      window.__reads++
      if (window.__broken || path === 'src/other.ts') throw new Error(window.__broken || '${REASON}')
      return { path, text: ${JSON.stringify(TEXT)} }
    }
    window.__handlers['explain.ask'] = async ({ ask }) => {
      window.__asks.push(ask.files)
      return { answer: 'Answer ' + window.__asks.length, steps: [{ id: 'step-' + window.__asks.length, kind: 'code', path: window.__asks.length === 2 ? 'src/other.ts' : 'src/cart.ts', ref: 'head', line: 3, note: 'Step ' + window.__asks.length }] }
    }
  })()`)

  // A step whose file could not be read says so, and the PR's refresh reads it again.
  await write(`f.explain = { steps: [{ id: 'cited', kind: 'code', path: 'src/cart.ts', ref: 'head', line: 10, snippet: 'const line10 = 10', note: 'Seeded step.' }], requests: [] }`)
  await press(`[data-anchor="row.${ID}"]`)
  await until('the step says why', `!!${card}?.querySelector('.unverified-why')`)
  assert.equal(await ev(`${card}.querySelector('.unverified-why').textContent`), `검증 실패: ${UNSEEN}`)
  // GitHub gives this for a lost commit or account too: a question about code that nobody sees is not sent.
  await ask()
  await until('the question about unseen code ends', `!!${card}.querySelector('.live-error') || window.__asks.length`)
  assert.equal(await ev('window.__asks.length'), 0, 'nothing was asked about code that GitHub does not show')
  assert.ok((await ev(`${card}.querySelector('.live-error').textContent`)).includes(UNSEEN))
  await ev(`window.__broken = '${REASON}'`)
  await press('[data-anchor="btn.ghRefresh"]')
  await until('the step says the new reason', `${card}.querySelector('.unverified-why')?.textContent === '검증 실패: ${REASON}'`)

  // A question without its code is not sent. It says why, and Retry sends it with the code.
  await ev('window.__session.readOnly = true')
  await press(`#card-${ID} .live-error button`)
  await refused('a retry')
  assert.ok((await ev(`${card}.querySelector('.live-error').textContent`)).includes(UNSEEN), 'the question stays as it was')
  await ev('window.__session.readOnly = false')
  await press(`#card-${ID} .live-error button`)
  await until('the question ends', `${card}.querySelector('.live-error')?.textContent.includes('${REASON}') || window.__asks.length`)
  assert.equal(await ev('window.__asks.length'), 0, 'nothing was asked about code that nobody could read')
  await shot('question')
  await ev('window.__broken = false')
  await press('[data-anchor="btn.ghRefresh"]')
  await until('the step is checked again', `!${card}.querySelector('.unverified-why')`)
  await press(`#card-${ID} .live-error button`)
  await until('Retry sends the question', 'window.__asks.length === 1')
  assert.ok((await ev('window.__asks[0]')).some((f) => f.path === 'src/cart.ts' && f.text.includes('const line10 = 10')), 'with the code')
  await until('the answer lands', `${finding}.explain.answers?.at(-1)?.steps.length === 1`)
  await press(`#card-${ID} .answer-row .btn.sm`)
  await until('the walkthrough shows the code', `!!document.querySelector('.walk-host .view-line')`)

  // One piece of an answer that fails leaves the next one and the end of the question alone.
  await key('Escape', 'Escape')
  await ev(`(() => {
    let doc = window.__doc
    Object.defineProperty(window, '__doc', { configurable: true, get: () => doc, set: (v) => {
      doc = v
      if (!JSON.stringify(v).includes('Answer 2')) return
      Object.defineProperty(window, '__doc', { value: v, writable: true, configurable: true })
      throw new Error('Seeded write failure')
    } })
  })()`)
  await ask()
  await until('the second question is sent', 'window.__asks.length === 2')
  await until('the step after the failed piece lands', `${finding}.explain.answers.some((a) => a.steps.some((s) => s.note === 'Step 2'))`)
  await until('the question ends', `!document.querySelector('.answer-row.live')`)
  assert.ok(logs.some((l) => l.includes('Seeded write failure')), 'the failure is reported')
  await until('that step says why its file could not be checked', `[...document.querySelectorAll('.step.unverified')].at(-1)?.title === '검증 실패: ${REASON}'`)

  // Orca keeps nothing of a read-only document: no decision, undo or question looks saved, and the bar says why.
  await key('Escape', 'Escape')
  await ev('document.activeElement.blur(); window.__session.readOnly = true')
  await key('a', 'KeyA')
  await until('the bar says that nothing was saved', `${message} === '${READ_ONLY}'`)
  assert.equal(await ev(`${finding}.decision`), undefined)
  assert.equal(await ev(`document.querySelector('.decided, .decision')?.textContent`), undefined, 'the finding looks undecided')
  await shot('read-only')
  await refused('a decision')
  // The card's box keeps the question.
  await key('?', 'Slash', 8)
  await until('the question box opens', `!!document.querySelector('.ask-more textarea')`)
  await ev(`document.querySelector('.ask-more textarea').focus()`)
  await cdp('Input.insertText', { text: 'Why here?' })
  await press('.ask-more .choices button')
  await refused('a question')
  assert.equal(await ev('window.__asks.length'), 2, 'nothing was asked')
  assert.equal(await ev(`document.querySelector('.ask-more textarea')?.value`), 'Why here?')
  await key('Escape', 'Escape')
  // So does the box at the finding's own line.
  await key('Escape', 'Escape')
  await until('the diff is back', `[...document.querySelectorAll('.file[aria-label="src/cart.ts"] .editor.modified .view-line')].some((l) => l.checkVisibility() && l.textContent.includes('total'))`)
  await sleep(300) // the scroll back to the finding
  const word = await ev(`(() => {
    const line = [...document.querySelectorAll('.file[aria-label="src/cart.ts"] .editor.modified .view-line')].find((l) => l.textContent.replace(/\\u00a0/g, ' ').includes('Math.max(0, total'))
    const span = [...line.querySelectorAll('span span')].find((x) => x.textContent.trim().length > 3) ?? line
    const r = span.getBoundingClientRect()
    return [r.left + r.width / 2, r.top + r.height / 2]
  })()`)
  await click(...word, 2)
  await until('the word is selected', `!!document.querySelector('.gh-sel [aria-keyshortcuts="?"]')?.checkVisibility()`)
  await press('.gh-sel [aria-keyshortcuts="?"]')
  await until('the box at the line opens', `!!document.querySelector('.gh-compose textarea')`)
  await ev(`document.querySelector('.gh-compose textarea').focus()`)
  await cdp('Input.insertText', { text: 'And this line?' })
  await key('Enter', 'Enter', MOD)
  await refused('a question at a line')
  assert.equal(await ev('window.__asks.length'), 2, 'nothing was asked')
  assert.equal(await ev(`document.querySelector('.gh-compose textarea')?.value`), 'And this line?')
  await key('Escape', 'Escape')
  // A decision from before stays decided.
  await ev('document.activeElement.blur(); window.__session.readOnly = false')
  await key('a', 'KeyA')
  await until('the finding is decided', `!!${finding}.decision`)
  await ev('window.__session.readOnly = true')
  await key('u', 'KeyU')
  await refused('an undo')
  assert.ok(await ev(`!!${finding}.decision`), 'the decision was not taken back')
  await ev('window.__session.readOnly = false')
  await key('u', 'KeyU')
  await until('the undo works once it is kept', `!${finding}.decision`)

  // Another review takes the tab: the files of this one are let go, and read again on the way back.
  const models = `import('/vendor/monaco/monaco.js').then(({ editor }) => editor.getModels().filter((m) => m.uri.scheme.startsWith('walk-')).length)`
  assert.ok(await ev(models) > 0, 'the walkthrough holds its file')
  // The second review's cost is still being read when the third one takes the tab.
  await ev(`(() => {
    const { get } = orca.storage
    const cost = (usd) => ({ v: 1, by: { explain: { seeded: { calls: 1, warm: 0, costUsd: usd, warmUsd: 0, input: 0, output: 0, cacheRead: 0, cacheCreation: 0, ms: 0 } } } })
    orca.storage.get = (k) => k === 'cost:second' ? new Promise((go) => (window.__secondCost ??= []).push(() => go(cost(9)))) : k === 'cost:third' ? Promise.resolve(cost(1)) : get(k)
  })()`)
  await write(`r.id = 'second'; r.title = 'Second'`)
  await until('the cost of the second review is asked for', 'window.__secondCost?.length === 1')
  await ev(`window.__costChanged({ key: 'cost:second' })`)
  await until('and once more after a call', 'window.__secondCost.length === 2')
  assert.equal(await ev(models), 0, 'the files of the review before are let go')
  await write(`r.id = 'third'; r.title = 'Third'`)
  const cost = `(document.querySelector('[data-anchor="bar.cost"]')?.textContent ?? '')`
  await until('the third review shows its cost', `${cost}.includes('$1')`)
  for (const n of [0, 1]) {
    await ev(`window.__secondCost[${n}]()`)
    await sleep(200)
    await press(`[data-anchor="row.${ID}"]`) // draws the bar
    await sleep(200)
    assert.ok((await ev(cost)).includes('$1'), `the cost of the second review shows in the third: ${await ev(cost)}`)
  }
  const before = await ev('window.__reads')
  await ev('document.activeElement.blur()')
  await key('e', 'KeyE')
  await until('the walkthrough opens again', `!!document.querySelector('.walk-host .view-line')`)
  assert.ok(await ev('window.__reads') > before, 'its files are read again')
  console.log('PASS failed-read')
}
