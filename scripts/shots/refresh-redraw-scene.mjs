import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { REVIEW_EXT } from '../../src/build.mjs'

/** The sample PR with its finding in a file that no comment is on. */
export const seed = () => {
  const review = JSON.parse(readFileSync(new URL(`./sandbox-pr1-finding${REVIEW_EXT}`, import.meta.url)))
  Object.assign(review.findings[0], { file: 'src/text.ts', line: 2, endLine: 2 })
  return JSON.stringify(review)
}

// A new commit that changes one file: Refresh draws that file again and leaves one without comments alone, and the button of the finding in it still works.
export async function scene({ ev, sleep, logs }) {
  const until = async (expr) => {
    for (let i = 0; i < 200; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const file = '.file[aria-label="src/text.ts"]'
  const button = `document.querySelector('${file} [data-anchor="btn.toPr"]')`
  await until(`!!${button}`)
  // A redraw of the file puts its cards in new zones.
  await ev(`(() => {
    ${button}.closest('.zone-inner').dataset.same = ''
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
  await until("!!document.querySelector('[data-anchor=\"comment-file:src/text.ts\"]:not([inert])')") // the PR is read again for its new head
  assert.ok(await ev(`!!${button}?.closest('[data-same]')`), 'src/text.ts did not change and is not drawn again')
  await ev(`${button}.click()`)
  await until(`!!document.querySelector('${file} .gh-compose')`)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS refresh-redraw')
}
