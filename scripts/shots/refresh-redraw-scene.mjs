import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { REVIEW_EXT } from '../../src/build.mjs'

/** The sample PR with its finding in a file that no comment is on. */
export const seed = () => {
  const review = JSON.parse(readFileSync(new URL(`./sandbox-pr1-finding${REVIEW_EXT}`, import.meta.url)))
  Object.assign(review.findings[0], { file: 'src/text.ts', line: 2, endLine: 2 })
  return JSON.stringify(review)
}

// A new commit that changes one file: Refresh draws that file again and leaves alone the ones without comments that did not change, with a finding too.
export async function scene({ ev, sleep, logs }) {
  const until = async (expr) => {
    for (let i = 0; i < 200; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const files = ['src/cart.ts', 'src/legacy.ts', 'src/text.ts']
  const open = (path) => `document.querySelector('.file[aria-label="${path}"]:not(.collapsed) .monaco-diff-editor')`
  await until("!!document.querySelector('.file .view-line')")
  for (const path of files) if (!await ev(`!!${open(path)}`)) await ev(`document.querySelector('.file[aria-label="${path}"] .file-head .name').click()`)
  await until(files.map((path) => `!!${open(path)}`).join(' && '))
  await until("!!document.querySelector('.file[aria-label=\"src/text.ts\"] .card')")
  await sleep(1000)
  // Each redraw of a file's editor sets its decorations again.
  await ev(`(async () => {
    const monaco = await import('/vendor/monaco/monaco.js')
    window.drawn = {}
    for (const model of monaco.editor.getModels()) model.onDidChangeDecorations(() => (drawn[model.uri.path.slice(1)] ??= 0, drawn[model.uri.path.slice(1)]++))
    const head = window.__gh.pr.headSha = 'e'.repeat(40)
    window.__handlers['gh.fresh'] = async () => {
      const next = JSON.parse(window.__ackBuffer())
      next.github.headSha = head
      next.files.find((f) => f.path === 'src/cart.ts').hunks[0].lines.find((l) => l.type === 'add').text += ' // pushed'
      return { review: { ...next, findings: [], notes: [] } }
    }
    document.querySelector('[data-anchor="btn.ghRefresh"]').click()
  })()`)
  await until(`window.__doc?.review.github.headSha[0] === 'e' && !document.querySelector('.gh-pr [aria-busy="true"]')`)
  await until("document.querySelector('.file[aria-label=\"src/cart.ts\"]').textContent.replaceAll('\\u00a0', ' ').includes('// pushed')")
  await sleep(1000)
  const drawn = await ev('drawn')
  console.log('drawn', JSON.stringify(drawn))
  assert.ok(drawn['src/cart.ts'] > 0, 'the changed file is drawn again')
  for (const path of files.slice(1)) assert.equal(drawn[path] ?? 0, 0, `${path} did not change and is left alone`)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS refresh-redraw')
}
