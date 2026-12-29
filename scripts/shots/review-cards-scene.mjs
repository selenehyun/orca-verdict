// The cards above the code of a file and in its place, and the entries of the conversation: text being typed, the focus and the place stay over
// redraws, what comes from outside a card draws it, and one that throws leaves the others.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, sleep, OUT, logs, mode }) {
  const until = async (expr) => {
    for (let i = 0; i < 160; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${await ev('document.activeElement.outerHTML.slice(0, 300)')}\n${logs.slice(-6).join('\n')}`)
  }
  const press = (selector) => ev(`document.querySelector(${JSON.stringify(selector)}).click(); true`)
  const refresh = async (code) => {
    await ev(`(() => { const [one, two, apart] = window.__gh.threads(); ${code} })()`)
    await press('[data-anchor="btn.ghRefresh"]')
  }
  const above = '.file[aria-label="src/checkout.ts"] .gh-top', instead = '.file[aria-label="src/elsewhere.ts"] .loose', list = '.conv'
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await until(`!!document.querySelector('[data-anchor="btn.ghRefresh"]')`)
  await sleep(800)
  // Two threads on a whole file, one on earlier code, which is read in the conversation, and findings and a note on a file outside the change, which has no lines here.
  await refresh(`for (const [i, x] of [one, two].entries()) Object.assign(x, { subjectType: 'FILE', path: 'src/checkout.ts', line: null, startLine: null, isResolved: false, isOutdated: false }), x.comments[0].body = 'Whole file ' + i
    Object.assign(apart, { subjectType: 'LINE', isOutdated: true, isResolved: false }); apart.comments[0].body = 'Earlier code'`)
  await until(`document.querySelectorAll('${above} .gh-thread').length === 2`)
  await ev(`(() => {
    const r = JSON.parse(window.__text), path = 'src/elsewhere.ts'
    r.findings = [0, 1].map((i) => ({ id: 'loose-' + i, kind: 'pre-existing', file: path, line: 1, severity: 'major', title: 'Loose ' + i, message: 'Seeded.', thread: [] }))
    r.notes = [{ id: 'note', at: '2026-01-01T00:00:00Z', file: path, line: 9, text: 'A loose note' }]
    window.__replace(JSON.stringify(r))
  })()`)
  await press('[data-anchor="tab.conversation"]')
  const all = `[document.querySelectorAll('${above} .gh-thread').length, document.querySelectorAll('${instead} :is(.card, .chip)').length, document.querySelectorAll('${instead} .note').length, document.querySelectorAll('${list} .conv-item').length]`
  await until(`String(${all}) === '2,2,1,3'`)
  await sleep(1200)
  const picture = async (name) => {
    await sleep(500)
    const file = join(OUT, `review-cards-${name}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}`)
    writeFileSync(`${file}.png`, Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
    const ax = (await cdp('Accessibility.getFullAXTree')).nodes.filter((n) => !n.ignored && (n.name?.value || n.description?.value)).map((n) => [n.role.value, n.name?.value, n.description?.value])
    writeFileSync(`${file}.json`, JSON.stringify(ax, null, 2))
  }
  for (const [name, at] of [['above', above], ['instead', instead]]) {
    await ev(`document.querySelector('${at}').scrollIntoView({ block: 'center' }); true`)
    await picture(name)
  }
  if (mode === 'picture') {
    await press(`${list} .conv-item:has(.gh-thread) .conv-wide`)
    await picture('wide')
  }
  if (mode === 'picture') return console.log('PASS review-cards picture')

  const theme = `window.__on.theme.forEach((fn) => fn())`
  const flip = `const page = document.documentElement; const dark = page.classList.toggle('dark'); page.style.setProperty('--orca-background', dark ? '#1e1e1e' : '#ffffff'); ${theme}`
  const compose = (text) => cdp('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 })
  for (const [what, at, other] of [['a thread on a whole file', `${above} .gh-thread`, 'two'], ['an entry of the conversation', `${list} .conv-item:has(.gh-thread)`, 'one'], ['an entry at full width', '.wide .gh-thread', 'apart']]) {
    if (at.startsWith('.wide')) await press(`${list} .conv-item:has(.gh-thread) .conv-wide`)
    const box = `document.querySelector('${at} .gh-reply textarea')`
    await ev(`${box}.scrollIntoView({ block: 'center' }); ${box}.focus(); true`)
    await cdp('Input.insertText', { text: 'Sample reply' })
    await ev(`${box}.setSelectionRange(6, 6); true`)
    await sleep(400)
    const state = () => ev(`(() => { const now = ${box}; return [now.value, now.selectionStart, now === document.activeElement, Math.round(now.getBoundingClientRect().top)] })()`)
    const was = await state()
    assert.deepEqual(was.slice(0, 3), ['Sample reply', 6, true], what)
    let n = 0
    for (const [why, change, shown] of [
      ['a comment that comes in another thread', () => refresh(`${other}.comments[0].body = 'Changed from outside'`), `document.body.innerText.includes('Changed from outside')`],
      ['an outside write', () => ev(`(() => { const r = JSON.parse(window.__text); r.findings[1].title = 'Loose, renamed'; window.__replace(JSON.stringify(r)) })()`), `document.querySelector('${instead}').textContent.includes('Loose, renamed')`],
      ['another language', () => ev(`orca.locale = 'en'; ${theme}`), `${box}.placeholder.startsWith('Reply')`],
      ['another theme', () => ev(`(() => { ${flip} })()`), 'true'],
      ['back', () => ev(`(() => { orca.locale = 'ko'; ${flip} })()`), `!${box}.placeholder.startsWith('Reply')`]
    ]) {
      await ev(`window.__ended = 0; ${box}.addEventListener('compositionend', () => { window.__ended++ }); true`)
      await compose('ㅎ')
      await change()
      await sleep(300)
      assert.deepEqual([(await state()).slice(0, 3), await ev('window.__ended')], [['Sampleㅎ reply', 7, true], 0], `${what}, ${why}: a redraw waits for the syllable`)
      await compose('한')
      await cdp('Input.insertText', { text: '한' })
      await until(shown)
      await sleep(400)
      assert.deepEqual((await state()).slice(0, 3), ['Sample한 reply', 7, true], `${what}, ${why}: the text, the caret and the focus stay`)
      for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
      n++
    }
    assert.equal(n, 5)
    const now = await state()
    assert.deepEqual(now.slice(0, 3), was.slice(0, 3))
    assert.ok(Math.abs(now[3] - was[3]) <= 1, `${what}: it stands where it stood: ${was[3]} ${now[3]}`)
    await ev(`document.activeElement.select(); document.execCommand('delete'); document.activeElement.blur(); true`)
    await refresh(`one.comments[0].body = 'Whole file 0'; two.comments[0].body = 'Whole file 1'; apart.comments[0].body = 'Earlier code'`)
    await sleep(500)
  }

  // At full width a press and the pointer are heard, and what throws there leaves the page in use.
  await press('.wide .gh-thread [data-anchor^="ask:"]')
  await until(`!!document.querySelector('.wide .gh-ask textarea')`)
  await press('.wide .gh-thread [data-anchor^="ask:"]')
  await until(`!document.querySelector('.wide .gh-ask')`)
  const marked = (at) => ev(`document.querySelector('${at}').dispatchEvent(new MouseEvent('mouseenter')); [...document.querySelectorAll('style')].find((el) => el.textContent.startsWith('.host .monaco-editor .gh-range.')).textContent`)
  assert.notEqual(await marked(`${above} .gh-thread`), await marked('.wide .gh-thread'), 'its lines are the ones marked under the pointer')
  const wide = `document.querySelector('.wide .gh-thread')`
  for (const [how, seed, left] of [
    ['in React', `const make = document.createTextNode; document.createTextNode = function (x) { if (String(x).includes('Seeded')) throw new Error('seeded card failure'); return make.call(this, x) }
      const text = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent'); Object.defineProperty(Node.prototype, 'textContent', { ...text, set(x) { if (String(x).includes('Seeded')) throw new Error('seeded card failure'); text.set.call(this, x) } })
      window.__mend = () => { document.createTextNode = make; Object.defineProperty(Node.prototype, 'textContent', text) }`, 0],
    ['outside React', `const { split } = String.prototype; String.prototype.split = function (...args) { if (String(this).includes('Seeded') && new Error().stack.includes('elementOf')) throw new Error('seeded early failure'); return split.apply(this, args) }
      window.__mend = () => { String.prototype.split = split }`, 1]
  ]) {
    await ev(`(() => { ${seed} })()`)
    await refresh(`one.comments[0].body = 'Drawn after it'; apart.comments[0].body = 'Seeded: ${how}'`)
    await until(`document.querySelector('${above}').textContent.includes('Drawn after it')`)
    assert.equal(await ev(`Math.sign(${wide}.childElementCount)`), left, how)
    await ev(`window.__mend(); ${theme}`)
    await until(`${wide}.textContent.includes('Seeded: ${how}')`)
    await refresh(`one.comments[0].body = 'Whole file 0'; apart.comments[0].body = 'Earlier code'`)
    await until(`${wide}.textContent.includes('Earlier code')`)
  }
  await ev(`window.__left = [${wide}]; true`)
  await press('[data-anchor="wide.close"]')
  await until(`document.querySelector('.wide').hidden && window.__left.every((x) => !x.isConnected && !x.childElementCount)`)

  // One card of each place throws.
  const broken = 'Seeded failure'
  await ev(`(() => {
    const text = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent'), make = document.createTextNode
    const check = (x) => { if (String(x).includes('${broken}')) throw new Error('seeded card failure'); return x }
    Object.defineProperty(Node.prototype, 'textContent', { ...text, set(x) { text.set.call(this, check(x)) } })
    document.createTextNode = function (x) { return make.call(this, check(x)) }
    window.__mend = () => { Object.defineProperty(Node.prototype, 'textContent', text); document.createTextNode = make }
  })()`)
  logs.length = 0
  await ev(`(() => { const r = JSON.parse(window.__text); r.findings[1].title = '${broken}'; window.__replace(JSON.stringify(r)) })()`)
  await until(`String(${all}).startsWith('2,1,1')`)
  await refresh(`one.comments[0].body = '${broken}'; apart.comments[0].body = '${broken}'`)
  await until(`document.querySelectorAll('${above} .gh-thread').length === 1`)
  await sleep(300)
  assert.deepEqual(await ev(`[${all}, document.querySelector('${above}').textContent.includes('Whole file 1'), [...document.querySelectorAll('${list} .conv-item')].filter((x) => !x.childElementCount).length, document.querySelectorAll('.diff .file-head .name').length, !!document.querySelector('[data-anchor="bar.send"]')]`),
    [[1, 1, 1, 3], true, 2, 6, true], 'only the cards that threw are missing')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [], 'the failures are caught')
  await ev(`window.__mend(); ${theme}`)
  await until(`String(${all}) === '2,2,1,3' && [...document.querySelectorAll('${list} .conv-item')].every((x) => x.childElementCount)`)

  // What makes the cards of a file is also called outside React. One file that throws there leaves the others.
  logs.length = 0
  await ev(`(() => {
    const { map } = Array.prototype
    Array.prototype.map = function (...args) { if (new Error().stack.includes('fileCards')) throw new Error('seeded early failure'); return map.apply(this, args) }
    window.__mend = () => { Array.prototype.map = map }
    const r = JSON.parse(window.__text); r.findings[1].title = 'After the threads'; window.__replace(JSON.stringify(r))
  })()`)
  await until(`document.querySelector('${instead}').textContent.includes('After the threads')`)
  assert.ok(logs.length && logs.every((line) => line.startsWith('EXC Error: seeded early failure')), `the failure is reported: ${logs.join('\n')}`)
  await ev(`window.__mend(); ${theme}`)

  // What left the review is let go of.
  await ev(`window.__left = [document.querySelector('${instead}'), document.querySelector('${list} .conv-item:has(.gh-thread)')]; true`)
  await ev(`(() => { const r = JSON.parse(window.__text); r.findings = []; r.notes = []; window.__replace(JSON.stringify(r)) })()`)
  await refresh('window.__gh.threads().splice(2, 1)')
  await until(`window.__left.every((x) => !x.isConnected && !x.childElementCount)`)
  console.log('PASS review-cards')
}
