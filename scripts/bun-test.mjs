// Runs a test file of the jail in Bun, which is what Orca runs a plugin's worker in: `bun --preload ./scripts/bun-test.mjs <file>`.
// The tests stay as they are; this stands in for `orca/testing`, which needs Node. One after the other; a skipped one fails.
import assert from 'node:assert/strict'
import { plugin } from 'bun'

const all = []
const test = (name, options, body = options) => {
  if (!all.length) setTimeout(run, 0) // the rest of the file comes first
  all.push([name, options.skip, body])
}
process.exitCode = 1 // until they have run
plugin({
  name: 'tests',
  setup(build) {
    build.module('orca/testing', () => ({ exports: { assert, test, mockHost: () => { throw new Error('only in Node') } }, loader: 'object' }))
  }
})
async function run() {
  let failed = 0
  for (const [name, skip, body] of all) {
    const t = Date.now()
    try {
      if (skip) throw new Error(`skipped: ${skip}`)
      await Promise.race([body(), new Promise((_, no) => setTimeout(() => no(new Error('no end after 5 minutes')), 300_000).unref())])
      console.log(`✔ ${name} (${Date.now() - t}ms)`)
    } catch (e) {
      failed++
      console.log(`✖ ${name} (${Date.now() - t}ms)\n`, e)
    }
  }
  console.log(`bun ${Bun.version} ${Bun.revision}: tests ${all.length}, failed ${failed}`)
  process.exit(failed ? 1 : 0)
}
