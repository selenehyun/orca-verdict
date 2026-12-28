// The colours of .vue and .svg files on the real screen (node scripts/shots/real.mjs off markup unified markup): made-up code in the review `markup`.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, sleep, OUT, logs, name }) {
  /** The colours a line of the file has; none before it is drawn. */
  const colours = (file, text) => ev(`(() => {
    const line = [...document.querySelectorAll('.file[aria-label="${file}"] .view-line')].find((x) => x.textContent.includes(${JSON.stringify(text)}))
    return [...new Set([...(line?.querySelectorAll('span > span') ?? [])].filter((x) => x.textContent.trim()).map((x) => getComputedStyle(x).color))]
  })()`)
  for (const [file, text] of [['src/Total.vue', 'defineProps({'], ['src/Total.vue', ':title='], ['src/Total.vue', '#205080'], ['src/logo.svg', '#205080']]) {
    let seen = []
    for (let i = 0; i < 80 && seen.length < 2; i++) await sleep(100), (seen = await colours(file, text))
    assert.ok(seen.length > 1, `${file}, ${text}: ${seen.join() || 'not drawn'}`)
  }
  writeFileSync(join(OUT, `markup-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  assert.deepEqual(logs.filter((x) => x.startsWith('EXC')), [])
  console.log(`PASS markup ${name}`)
}
