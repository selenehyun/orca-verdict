// The search (src/symbols-thread.mjs) over a project with a real TypeScript of its own, from npm. Needs the network.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { Finder } from '../src/symbols-thread.mjs'

const disk = mkdtempSync(join(tmpdir(), 'verdict-installed-'))
after(() => rmSync(disk, { recursive: true, force: true }))
const CODE = 'const v = [1, undefined].filter((x) => x !== undefined)\nexport {}\n'

async function ask(range, spot = { path: 'm.ts', line: 1, col: 7, word: 'v' }, more = {}) {
  const files = { 'package.json': JSON.stringify({ devDependencies: { typescript: range } }), 'tsconfig.json': '{ "compilerOptions": { "strict": true, "target": "es2022" } }', 'm.ts': CODE, 'n.ts': "import './m'\n", ...more }
  const log = []
  const finder = new Finder({ tree: async () => Object.keys(files), read: async (paths) => paths.map((p) => files[p]), grep: async () => [], log: (text) => log.push(text) }, { disk, types: true })
  const { state, signature, unsure } = await finder.type(spot)
  finder.dispose()
  return { told: signature ?? state, ...(unsure ? { unsure } : {}), log }
}

test("a project's own TypeScript tells its types, and only with the bytes npm has", async () => {
  execFileSync('npm', ['install', '--prefix', disk, '--ignore-scripts', '--no-audit', '--no-fund', '--silent', 'typescript@5.4.5'], { shell: process.platform === 'win32' })
  // Before 5.5 this callback narrowed nothing.
  assert.deepEqual(await ask('~5.4.5'), { told: 'const v: (number | undefined)[]', log: [] })
  assert.equal((await ask('~5.4.5', { path: 'n.ts', line: 1, col: 11, word: 'm' })).told, 'module "m"')
  // The commit asks for another one than is installed.
  assert.deepEqual(await ask('~5.6.2'), { told: 'const v: number[]', log: [] })
  // So does one package of a workspace, whatever the root says: 6 with its own meaning of a missing `target`, a 5 that narrows, and
  // one that is content with what is there.
  for (const [asked, options, want] of [['^6.0.3', { strict: true }, 'const v: number[]'], ['~5.6.2', { strict: true, target: 'es2022' }, 'const v: number[]'], ['^6.0.0 || ^5.0.0', { strict: true }, 'const v: (number | undefined)[]']]) {
    const part = { 'p/package.json': JSON.stringify({ devDependencies: { typescript: asked } }), 'p/tsconfig.json': JSON.stringify({ compilerOptions: options }), 'p/m.ts': CODE }
    assert.deepEqual(await ask('~5.4.5', { path: 'p/m.ts', line: 1, col: 7, word: 'v' }, part), { told: want, log: [] }, asked)
  }
  // A config that is not here: this one has no declarations of ES2024 yet.
  const unread = { 'q/package.json': '{}', 'q/tsconfig.json': '{ "extends": "@tsconfig/node22/tsconfig.json" }', 'q/m.ts': "const v = ['a'].toSorted().length\nexport {}\n" }
  assert.equal((await ask('~5.4.5', { path: 'q/m.ts', line: 1, col: 7, word: 'v' }, unread)).told, 'const v: number')
  // One byte of the program, then of a declaration, is another one: Verdict's own does not tell what 5.4 would.
  for (const name of ['typescript.js', 'lib.es5.d.ts']) {
    const at = join(disk, 'node_modules/typescript/lib', name)
    const bytes = readFileSync(at)
    const changed = Buffer.from(bytes)
    changed[changed.length - 1] ^= 1
    writeFileSync(at, changed)
    assert.deepEqual(await ask('~5.4.5'), { told: 'const v: number[]', unsure: true, log: ["the project's TypeScript is not one Verdict knows the bytes of: Verdict's own is used"] }, name)
    writeFileSync(at, bytes)
  }
  assert.equal((await ask('~5.4.5')).told, 'const v: (number | undefined)[]')
})

test('its package.json is read only as a normal file of a normal size', { skip: process.platform === 'win32' }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'verdict-pipe-'))
  after(() => rmSync(folder, { recursive: true, force: true }))
  const manifest = join(folder, 'node_modules/typescript/package.json')
  mkdirSync(join(folder, 'node_modules/typescript'), { recursive: true })
  /** Whether a search read the version there, and so went on to look at the program. */
  const looked = async () => {
    const log = []
    const finder = new Finder({ tree: async () => ['m.ts'], read: async () => ['const v = 1\nv\n'], grep: async () => [], log: (text) => log.push(text) }, { disk: folder })
    assert.equal((await finder.definition({ path: 'm.ts', line: 2, col: 1, word: 'v' })).state, 'found')
    finder.dispose()
    return log.length > 0
  }
  writeFileSync(manifest, '{ "version": "5.9.3" }')
  assert.equal(await looked(), true)
  writeFileSync(manifest, `{ "version": "5.9.3" }${' '.repeat(2_000_000)}`)
  assert.equal(await looked(), false, 'too large')
  rmSync(manifest)
  execFileSync('mkfifo', [manifest])
  // It gives the version to whoever reads, and ends by itself.
  const pipe = spawn('sh', ['-c', 'exec 3<>"$0"; echo \'{ "version": "5.9.3" }\' >&3; echo ready; sleep 2', manifest], { stdio: ['ignore', 'pipe', 'ignore'] })
  const ended = once(pipe, 'exit')
  await once(pipe.stdout, 'data')
  assert.equal(await looked(), false, 'a pipe')
  await ended
})
