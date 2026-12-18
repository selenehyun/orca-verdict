// `orca plugin validate` must stay at 0 warnings: a warning there (e.g. the editor reaching a
// worker-only host call such as terminal.sendText) is how a frame-breaking import shows first.
import { execFile } from 'node:child_process'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { assert, test } from 'orca/testing'

const root = resolve(new URL('../', import.meta.url).pathname)

test('orca plugin validate reports no errors and no warnings', async () => {
  const orca = process.env.ORCA_CLI_COMMAND || 'orca'
  const { stdout } = await promisify(execFile)(orca, ['plugin', 'validate', root, '--json'], { timeout: 60_000 })
  const r = JSON.parse(stdout).result
  assert.deepEqual({ valid: r.valid, errors: r.errors ?? [], warnings: r.warnings ?? [] }, { valid: true, errors: [], warnings: [] })
})
