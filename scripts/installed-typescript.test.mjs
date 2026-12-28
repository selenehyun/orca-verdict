// The search (src/symbols-thread.mjs) over a project with a real TypeScript of its own, from npm. Needs the network.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { Finder } from '../src/symbols-thread.mjs'

const disk = mkdtempSync(join(tmpdir(), 'verdict-installed-'))
after(() => rmSync(disk, { recursive: true, force: true }))
const CODE = 'const v = [1, undefined].filter((x) => x !== undefined)\nexport {}\n'

async function ask(range, spot = { path: 'm.ts', line: 1, col: 7, word: 'v' }) {
  const files = { 'package.json': JSON.stringify({ devDependencies: { typescript: range } }), 'tsconfig.json': '{ "compilerOptions": { "strict": true, "target": "es2022" } }', 'm.ts': CODE, 'n.ts': "import './m'\n" }
  const log = []
  const finder = new Finder({ tree: async () => Object.keys(files), read: async (paths) => paths.map((p) => files[p]), grep: async () => [], log: (text) => log.push(text) }, { disk, types: true })
  const { state, signature } = await finder.type(spot)
  finder.dispose()
  return { told: signature ?? state, log }
}

test("a project's own TypeScript tells its types, and only with the bytes npm has", async () => {
  execFileSync('npm', ['install', '--prefix', disk, '--ignore-scripts', '--no-audit', '--no-fund', '--silent', 'typescript@5.4.5'], { shell: process.platform === 'win32' })
  // Before 5.5 this callback narrowed nothing.
  assert.deepEqual(await ask('~5.4.5'), { told: 'const v: (number | undefined)[]', log: [] })
  assert.equal((await ask('~5.4.5', { path: 'n.ts', line: 1, col: 11, word: 'm' })).told, 'module "m"')
  // The commit asks for another one than is installed.
  assert.deepEqual(await ask('~5.6.2'), { told: 'const v: number[]', log: [] })
  // One byte of the program, then of a declaration, is another one: Verdict's own does not tell what 5.4 would.
  for (const name of ['typescript.js', 'lib.es5.d.ts']) {
    const at = join(disk, 'node_modules/typescript/lib', name)
    const bytes = readFileSync(at)
    const changed = Buffer.from(bytes)
    changed[changed.length - 1] ^= 1
    writeFileSync(at, changed)
    assert.deepEqual(await ask('~5.4.5'), { told: 'unknown', log: ["the project's TypeScript is not one Verdict knows the bytes of: Verdict's own is used"] }, name)
    writeFileSync(at, bytes)
  }
  assert.equal((await ask('~5.4.5')).told, 'const v: (number | undefined)[]')
})
