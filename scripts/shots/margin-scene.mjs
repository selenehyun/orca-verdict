// The room left of the code (node scripts/shots/real.mjs off sample unified|split margin), on invented code: in both views the code of every file starts at
// one place. A new and a deleted file are one editor in both, with the empty column of the other side's numbers only in Unified, where every file has two;
// and a finding and an explanation on one line lie over each other instead of making the margin of their file wider.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const edit = (from) => [{ header: `@@ -${from},4 +${from},5 @@`, lines: [
  { type: 'ctx', oldNo: from, newNo: from, text: 'export const beds = [' }, { type: 'del', oldNo: from + 1, text: "  { name: 'north', rows: 4 }," }, { type: 'add', newNo: from + 1, text: "  { name: 'north', rows: 6 }," },
  { type: 'add', newNo: from + 2, text: "  { name: 'south', rows: 3 }," }, { type: 'ctx', oldNo: from + 2, newNo: from + 3, text: ']' }, { type: 'ctx', oldNo: from + 3, newNo: from + 4, text: '' }] }]
const plan = ['# Garden plan', '', '1. **Beds**: turn the soil of both beds, then rake it level and leave it for a week before the first row of beans goes in', '2. **Water**: fill the barrel', '', 'The shed stays locked.']
const shed = ["export const shed = 'old'", 'export const open = () => shed']

/** The review the page opens with. */
export const seed = () => JSON.stringify({ version: 3, title: 'Garden', summary: '', status: 'open', repo: { base: 'main', head: 'garden', headSha: 'a'.repeat(40) }, notes: [],
  selectionExplanations: [{ id: 'water', path: 'docs/plan.md', side: 'new', line: 4, endLine: 4, col: 4, endCol: 9, head: 'a'.repeat(40), code: plan[3].slice(3, 8), summary: 'Rain water', text: 'It is rain water.' }],
  files: [
    { path: 'src/beds.ts', status: 'modified', hunks: edit(3) },
    { path: 'docs/plan.md', status: 'added', hunks: [{ header: '@@ -0,0 +1,6 @@', lines: plan.map((text, i) => ({ type: 'add', newNo: i + 1, text })) }] },
    { path: 'src/shed.ts', status: 'deleted', hunks: [{ header: '@@ -1,2 +0,0 @@', lines: shed.map((text, i) => ({ type: 'del', oldNo: i + 1, text })) }] },
    { path: 'src/paths.ts', status: 'modified', hunks: edit(12000) }
  ],
  findings: [{ id: 'barrel', file: 'docs/plan.md', line: 4, severity: 'minor', title: 'Which barrel?', message: 'There are two.', thread: [] }] })

export async function scene({ ev, cdp, click, mouse, key, sleep, OUT, logs, mode, name }) {
  const wait = async (expr) => {
    for (let i = 0; i < 200; i++) {
      const got = await ev(expr)
      if (got) return got
      await sleep(50)
    }
    throw new Error(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const file = (path) => `document.querySelector('section.file[aria-label="${path}"]')`
  /** Where the code of each file starts, from the edge of its box, and in Split that of its left side; once it stood still for ten frames. */
  const starts = async () => {
    const now = `JSON.stringify([...document.querySelectorAll('section.file')].map((s) => {
      const pane = s.querySelector('.side-by-side') ? '.original' : '.modified'
      return Math.round(s.querySelector('.editor' + pane + ' .view-lines')?.getBoundingClientRect().left - s.querySelector('.host').getBoundingClientRect().left)
    }))`
    for (let last; ;) {
      const at = await ev(`new Promise((done) => { let n = 10; const next = () => n-- ? requestAnimationFrame(next) : done(${now}); next() })`)
      if (at === last) return JSON.parse(at)
      last = at
    }
  }
  const type = (fontSize, lineHeight) => ev(`window.__on['editor.typography.changed'].forEach((f) => f({ cssFontFamily: 'Menlo, monospace', fontSize: ${fontSize}, lineHeight: ${lineHeight}, fontLigatures: false, wordWrap: 'on' }))`)
  // One press, once the tab is there: a record (TRACE) of each try would leave as many as the machine is slow.
  await wait(`!!document.querySelector('[data-anchor="tab.files"]')`)
  await ev(`document.querySelector('[data-anchor="tab.files"]').click()`)
  await wait(`document.querySelectorAll('section.file .monaco-diff-editor').length === 4`)
  await type(13, 20)
  await sleep(500)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await starts()
  const shot = async (what, clip) => writeFileSync(join(OUT, `${what}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png', ...(clip && { clip }) })).data, 'base64'))
  await shot('margin')
  await shot('margin-dots', await ev(`(() => {
    const row = [...${file('docs/plan.md')}.querySelectorAll('.editor.modified .line-numbers')].find((x) => x.textContent === '4').getBoundingClientRect()
    return { x: ${file('docs/plan.md')}.querySelector('.host').getBoundingClientRect().left - 8, y: row.top - 24, width: 320, height: 68, scale: 2 }
  })()`))

  /** Every file starts at one place; `own`: the new one, which has the other view for itself, does not. */
  const same = async (what, own = false) => {
    const [beds, plan, shed, paths] = await starts()
    assert.deepEqual([shed, paths], [beds, beds], `${what}: every file starts at the same place`)
    if (own) assert.ok(Math.abs(plan - beds) > 30, `${what}: the file with a view of its own has its margin (${plan}, ${beds})`)
    else assert.equal(plan, beds, `${what}: the new file starts at the same place`)
    return beds
  }
  const head = () => ev(`${file('docs/plan.md')}.querySelector('.file-head').getBoundingClientRect().top`)
  const start = await same('opened')
  await type(17, 26)
  await same('larger letters')
  await type(13, 20)
  await key('f', 'KeyF')
  await same('Focus view')
  await key('f', 'KeyF')
  await key('s', 'KeyS')
  assert.ok(Math.abs(await same('the other view') - start) > 30, 'the views have one and two columns')
  await key('s', 'KeyS')
  assert.equal(await same('and back'), start)
  // The view of one file: the page stays where it is.
  const at = await head()
  await key('S', 'KeyS', 8)
  await same('one file in the other view', true)
  assert.equal(await head(), at, 'the page does not move')
  await key('S', 'KeyS', 8)
  await same('and back')
  assert.equal(await head(), at, 'nor on the way back')

  // What lies in the room left of the code: the finding's dot, the numbers, the + and the edge of the lines.
  await ev(`${file('docs/plan.md')}.scrollIntoView()`)
  await starts()
  const number = (path, no) => `(() => {
    const el = [...${file(path)}.querySelectorAll('.editor.modified .line-numbers')].find((x) => x.textContent === '${no}'), at = el?.getBoundingClientRect(), box = ${file(path)}.querySelector('.host').getBoundingClientRect()
    return at && { x: at.right - 6, y: at.top + 8, plus: at.right + 4, inside: at.left >= box.left && el.contains(document.elementFromPoint(at.right - 6, at.top + 8)) }
  })()`
  for (const [path, no, text] of [['docs/plan.md', 1, plan[0]], ['src/shed.ts', 2, shed[1]]]) {
    const at = await wait(number(path, no))
    assert.equal(at.inside, true, `${path}: the number can be seen and pressed`)
    await click(at.x, at.y)
    assert.equal(await ev(`(async () => {
      const { editor } = await import('/vendor/monaco/monaco.js')
      const ed = editor.getEditors().find((e) => ${file(path)}.querySelector('.editor.modified').contains(e.getDomNode()))
      return ed.getModel().getValueInRange(ed.getSelection()).trimEnd()
    })()`), text, `${path}: a press on the number selects its line`)
    await mouse('mouseMoved', at.x, at.y, 1, 0)
    assert.ok(await wait(`(() => { const el = ${file(path)}.querySelector('.gh-plus'), at = el?.getBoundingClientRect(); return at && el.contains(document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2)) })()`), `${path}: the + can be pressed`)
  }
  // The finding and the explanation of line 4: each shows, has a name and can be pressed.
  const dots = await wait(`(() => {
    const [box, ...all] = ['.with-finding', '.with-finding > .gm', '.with-finding > .selection-mark-dot'].map((q) => ${file('docs/plan.md')}.querySelector(q))
    if (!box || !box.offsetHeight) return
    const { left, right, top, height } = box.getBoundingClientRect(), y = top + height / 2
    return all.map((b, i) => {
      const x = i ? right - 4 : left + 4
      return { x, y, name: b.ariaLabel, read: !b.closest('[aria-hidden="true"]'), hit: document.elementFromPoint(x, y) === b, inside: b.getBoundingClientRect().left >= left && b.getBoundingClientRect().right <= right + .5 }
    })
  })()`)
  assert.deepEqual(dots.map(({ name, read, hit, inside }) => [name.split(' · ').slice(0, 2), read, hit, inside]),
    [[['minor: Which barrel?'], true, true, true], [['설명 1개', 'Rain water'], true, true, true]])
  await click(dots[1].x, dots[1].y)
  await wait(`document.querySelector('.ac-selection:not(.ac-question)')?.checkVisibility({ visibilityProperty: true })`)
  await key('Escape', 'Escape')
  // A second finding there, with an answer nobody read: the one dot shows that too, and a press opens the first, also when it is open.
  await ev(`(() => {
    const review = JSON.parse(window.__ackBuffer()), at = new Date().toISOString()
    review.findings.push({ ...review.findings[0], id: 'lid', title: 'Has it a lid?', thread: [{ id: 'yes', from: 'agent', requestId: 'lid', at, text: 'It has.' }],
      explain: { steps: [], requests: [{ id: 'lid', kind: 'question', agent: true, at, answeredAt: at, text: 'A lid?' }] } })
    window.__replace(JSON.stringify(review))
  })()`)
  for (const time of ['first', 'second']) {
    await wait(`document.querySelector('.with-finding > .gm')?.ariaLabel.includes('Has it a lid?') && document.querySelector('.with-finding').offsetHeight`)
    await starts()
    assert.ok(await ev(`document.querySelector('.with-finding > .gm').matches('.question-new')`), `${time} press: the dot shows the new answer`)
    const [x, y] = await ev(`(() => { const box = document.querySelector('.with-finding > .gm').getBoundingClientRect(); return [box.left + 4, box.top + box.height / 2] })()`)
    await click(x, y)
    await wait(`document.querySelector('#card-barrel .card-body')`)
    assert.equal(await ev(`!!document.querySelector('#card-lid .card-body')`), false, `${time} press: the first finding`)
  }
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC ')), [], 'uncaught browser errors')
  console.log(`PASS margin ${name}`)
}
