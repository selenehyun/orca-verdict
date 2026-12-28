import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const path = 'src/steps.ts'
const code = (name) => `const ${name} = 1`
const before = ['start', 'early', 'middle', 'target', 'next', 'after', 'last']

export function seed(mode, side, fresh = false) {
  if (side === 'github' || side === 'gap') return draftSeed(side, fresh)
  const left = side === 'left'
  const deleted = left && mode === 'unified'
  const names = fresh ? (left ? ['start', 'next', 'after', 'last'] : ['start', 'early', 'middle', 'extra', 'more', 'next', 'after', 'last']) : before
  const other = ['first', 'second', 'third'].map(code)
  const base = left ? names.map(code) : other
  const head = left ? (deleted ? [] : other) : names.map(code)
  const file = {
    path, status: deleted ? 'deleted' : 'modified',
    hunks: [{ header: `@@ -1,${base.length} +${deleted ? 0 : 1},${head.length} @@`, lines: [
      ...base.map((text, i) => ({ type: 'del', oldNo: i + 1, text })),
      ...head.map((text, i) => ({ type: 'add', newNo: i + 1, text }))
    ] }]
  }
  return JSON.stringify({ version: 3, title: 'Comment return', summary: '', status: 'open',
    repo: { base: 'main', head: 'steps', mergeBase: (fresh && left ? 'c' : 'a').repeat(40), headSha: (fresh ? 'd' : 'b').repeat(40) },
    files: [file], notes: [], findings: [{ id: 'steps', file: path, line: 1, severity: 'major', title: 'Review the steps', message: 'Check the order.', thread: [] }] })
}

function draftSeed(kind, stage) {
  const r = JSON.parse(seed('unified', 'right'))
  const file = r.files[0]
  const names = !stage ? before : stage === 1 ? ['start', 'early', 'middle', 'extra', 'more', 'next', 'after', 'last']
    : ['start', 'early', 'middle', 'extra', 'more', 'moreAgain', 'stillMore', 'next', 'after', 'last']
  r.repo.headSha = (stage === 2 ? 'e' : stage ? 'd' : 'b').repeat(40)
  if (kind === 'github') {
    const { owner, repo, number, url, headSha, baseSha } = JSON.parse(readFileSync(new URL('./sandbox-pr1.rec.json', import.meta.url))).pr
    r.github = { owner, repo, number, url, headSha: stage ? r.repo.headSha : headSha, baseSha }
    delete r.repo
    names.push('next', 'different')
    file.hunks[0].header = `@@ -1,3 +1,${names.length} @@`
    file.hunks[0].lines = [...file.hunks[0].lines.filter((l) => l.type === 'del'), ...names.map((name, i) => ({ type: 'add', newNo: i + 1, text: code(name) }))]
  } else {
    const base = [...before, ...Array.from({ length: 13 }, (_, i) => `later${i}`)]
    const ctx = (oldNo, newNo = oldNo) => ({ type: 'ctx', oldNo, newNo, text: code(base[oldNo - 1]) })
    file.content = { base: base.map(code).join('\n') }
    file.hunks = [{ header: '@@ -1,1 +1,1 @@', lines: [ctx(1)] }]
    if (stage) file.hunks.push({ header: '@@ -4,4 +4,5 @@', lines: [
      { type: 'del', oldNo: 4, text: code('target') },
      { type: 'add', newNo: 4, text: code('extra') }, { type: 'add', newNo: 5, text: code('more') },
      ctx(5, 6), ctx(6, 7), ctx(7, 8)
    ] })
    const end = 20 + Number(stage)
    file.hunks.push({ header: `@@ -20,1 +${end},1 @@`, lines: [ctx(20, end)] })
  }
  return JSON.stringify(r)
}

export async function scene({ ev, cdp, click, key, sleep, logs, mode, side }) {
  const wait = async (expr) => {
    for (let i = 0; i < 160; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(50)
    }
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  const pane = `.editor.${mode === 'split' && side === 'left' ? 'original' : 'modified'}`
  const line = (name) => `[...document.querySelectorAll('${pane} .view-line')].find((el) => el.textContent.replaceAll('\u00a0', ' ') === 'const ${name} = 1' && el.checkVisibility())`
  const point = (name) => `(() => {
    const line = ${line(name)}
    const rect = line?.querySelector('span span')?.getBoundingClientRect()
    if (!rect) return
    const x = rect.left + 15, y = rect.top + rect.height / 2
    return line.contains(document.elementFromPoint(x, y)) && [x, y, document.querySelector('main.diff').scrollTop]
  })()`
  const caret = (name) => `(() => {
    const editor = document.activeElement.closest('[data-caret]')
    if (!editor?.closest('${pane}')) return false
    const cursor = editor?.querySelector('.cursors-layer .cursor')?.getBoundingClientRect()
    const at = (${line(name)})?.getBoundingClientRect()
    return !!(at && cursor?.height && cursor.top + cursor.height / 2 >= at.top && cursor.top + cursor.height / 2 < at.bottom)
  })()`
  const focused = "document.activeElement.matches('.gh-compose textarea')"
  const where = "document.querySelector('.gh-compose .gh-where')?.textContent"
  const about = async () => {
    await wait(focused)
    return Number((await ev(where)).match(/\d+$/)?.[0])
  }
  const github = side === 'github', gap = side === 'gap', draft = github || gap
  await wait(`!document.body.innerText.includes('loading the PR')`)
  if (gap) {
    await wait(`document.querySelector('[data-anchor="gap.src/steps.ts.1.all"]')`)
    await ev(`document.querySelector('[data-anchor="gap.src/steps.ts.1.all"]').click()`)
  }
  let prior, steady = 0
  for (let attempt = 0; steady < 8 && attempt < 100; attempt++) {
    const at = await ev(point('target'))
    const now = at && JSON.stringify(at)
    steady = now && now === prior ? steady + 1 : 0
    prior = now
    await sleep(50)
  }
  assert.equal(steady, 8, 'the target and the diff scroll settled')
  await click(...(await wait(point('target'))).slice(0, 2))
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 })
  await wait(caret('target'))
  await key('c', 'KeyC')
  assert.equal(await about(), 4)
  const text = 'Check the order of these steps.'
  if (draft) {
    assert.match(await ev("document.activeElement.dataset.key"), github ? /^new:/ : /^q:/)
    await cdp('Input.insertText', { text })
  }
  for (const stage of github ? [1, 2] : [1]) {
    const next = seed(mode, side, stage)
    await ev(`(() => {
      if (${github}) __gh.pr.headSha = ${JSON.stringify(JSON.parse(next).github?.headSha)}
      __replace(${JSON.stringify(next)})
    })()`)
    if (github) await wait(`!!(${line(stage === 1 ? 'extra' : 'stillMore')})`)
    await wait(`${where} === ${JSON.stringify(github ? `New comment · ${path} · file` : path)} && !!document.querySelector('.gh-top .gh-compose')`)
    await wait(focused)
    if (draft) assert.equal(await ev('document.activeElement.value'), text, `draft after update ${stage}`)
  }
  await key('Escape', 'Escape')
  await wait(`!document.querySelector('.gh-compose') && document.activeElement.closest('${pane}')`)
  await key('c', 'KeyC')
  assert.equal(await about(), github ? 8 : side === 'left' ? 2 : 6, `replacement line in ${mode} on the ${side}`)
  console.log(`PASS comment-return ${mode} ${side}`)
}
