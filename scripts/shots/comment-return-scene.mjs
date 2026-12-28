import assert from 'node:assert/strict'

const path = 'src/steps.ts'
const before = ['start', 'early', 'middle', 'target', 'next', 'after', 'last']

export function seed(mode, side, fresh = false) {
  const left = side === 'left'
  const deleted = left && mode === 'unified'
  const names = fresh ? (left ? ['start', 'next', 'after', 'last'] : ['start', 'early', 'middle', 'extra', 'more', 'next', 'after', 'last']) : before
  const code = (name) => `const ${name} = 1`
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
  const point = (name) => wait(`(() => {
    const line = [...document.querySelectorAll('${pane} .view-line')].find((el) => el.textContent.replaceAll('\u00a0', ' ') === 'const ${name} = 1' && el.checkVisibility())
    const rect = line?.querySelector('span span')?.getBoundingClientRect()
    if (!rect) return
    const x = rect.left + 15, y = rect.top + rect.height / 2
    return line.contains(document.elementFromPoint(x, y)) && [x, y]
  })()`)
  const focused = "document.activeElement.matches('.gh-compose textarea')"
  const where = "document.querySelector('.gh-compose .gh-where')?.textContent"
  const about = async () => {
    await wait(focused)
    return Number((await ev(where)).match(/\d+$/)?.[0])
  }
  await wait(`!document.body.innerText.includes('loading the PR')`)
  await point('target')
  await sleep(1600) // The opening can still scroll to its finding while Monaco lays out both sides.
  await click(...await point('target'))
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 })
  await wait(`document.activeElement.closest('[data-caret]')`)
  await key('c', 'KeyC')
  assert.equal(await about(), 4)
  const was = await ev(where)
  await ev(`__replace(${JSON.stringify(seed(mode, side, true))})`)
  await wait(`${where} && ${where} !== ${JSON.stringify(was)}`)
  await wait(focused)
  await key('Escape', 'Escape')
  await wait(`!document.querySelector('.gh-compose') && document.activeElement.closest('${pane}')`)
  await key('c', 'KeyC')
  assert.equal(await about(), side === 'left' ? 2 : 6, `replacement line in ${mode} on the ${side}`)
  console.log(`PASS comment-return ${mode} ${side}`)
}
