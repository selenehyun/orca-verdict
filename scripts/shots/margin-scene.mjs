// The room left of the code (node scripts/shots/real.mjs off sample unified|split margin), on invented code: a new and a deleted file are one editor in
// both views, and had an empty column for the numbers of the side they do not have, beside files with one column a side in Split.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const edit = (from) => [{ header: `@@ -${from},4 +${from},5 @@`, lines: [
  { type: 'ctx', oldNo: from, newNo: from, text: 'export const beds = [' }, { type: 'del', oldNo: from + 1, text: "  { name: 'north', rows: 4 }," }, { type: 'add', newNo: from + 1, text: "  { name: 'north', rows: 6 }," },
  { type: 'add', newNo: from + 2, text: "  { name: 'south', rows: 3 }," }, { type: 'ctx', oldNo: from + 2, newNo: from + 3, text: ']' }, { type: 'ctx', oldNo: from + 3, newNo: from + 4, text: '' }] }]
const plan = ['# Garden plan', '', '1. **Beds**: turn the soil of both beds, then rake it level and leave it for a week before the first row of beans goes in', '2. **Water**: fill the barrel', '', 'The shed stays locked.']
const shed = ["export const shed = 'old'", 'export const open = () => shed']

/** The review the page opens with. */
export const seed = () => JSON.stringify({ version: 3, title: 'Garden', summary: '', status: 'open', repo: { base: 'main', head: 'garden' }, notes: [],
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
  await wait(`(() => { const tab = document.querySelector('[data-anchor="tab.files"]'); tab?.click(); return tab })()`)
  await wait(`document.querySelectorAll('section.file .monaco-diff-editor').length === 4`)
  await type(13, 20)
  await sleep(500)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await starts()
  writeFileSync(join(OUT, `margin-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))

  const same = async (split, what) => {
    const [beds, plan, shed, paths] = await starts()
    assert.equal(paths, beds, `${what}: two changed files start at the same place`)
    assert.equal(shed, plan, `${what}: a new and a deleted file start at the same place`)
    if (split) assert.equal(plan, beds, `${what}: a file with one side starts where the left side of the others does`)
    else assert.ok(plan < beds - 30, `${what}: a file with one side has no empty column (${plan}, ${beds})`)
  }
  const split = mode === 'split'
  await same(split, 'opened')
  await type(17, 26)
  await same(split, 'larger letters')
  await type(13, 20)
  await key('f', 'KeyF')
  await same(split, 'Focus view')
  await key('f', 'KeyF')
  await key('s', 'KeyS')
  await same(!split, 'the other view')
  await key('s', 'KeyS')
  await same(split, 'and back')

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
  assert.ok(await ev(`(() => { const el = ${file('docs/plan.md')}.querySelector('.gm'), at = el.getBoundingClientRect(); return at.width > 8 && at.left >= ${file('docs/plan.md')}.querySelector('.host').getBoundingClientRect().left })()`), 'the dot of the finding shows whole')
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC ')), [], 'uncaught browser errors')
  console.log(`PASS margin ${name}`)
}
