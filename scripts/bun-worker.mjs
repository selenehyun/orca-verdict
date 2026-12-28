// The search for types, definitions and usages in the program Orca runs a plugin's worker in: one that Bun compiled, which runs code from
// disk and starts nothing but itself (src/symbols.ts nodeProgram). The tests run in Node, where that never shows.
// node scripts/bun-worker.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The one in Orca 1.4.324. */
const BUN = '1.5.0'
const within = (ms, what, promise) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(`no answer in ${ms} ms: ${what}`)), ms))])

if (!process.versions.bun) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'verdict-bun-')))
  try {
    writeFileSync(join(dir, 'host.mjs'), 'await import(process.argv[2])\n')
    execFileSync('npx', ['-y', `bun@${BUN}`, 'build', '--compile', '--aot', '--aot-allow-code-from-disk', 'host.mjs', '--outfile', 'host'], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] })
    const repo = join(dir, 'repo')
    mkdirSync(join(repo, 'src'), { recursive: true })
    writeFileSync(join(repo, 'src/tax.ts'), '/** Tax of a region. */\nexport function taxFor(region: string) {\n  return region.length\n}\n')
    writeFileSync(join(repo, 'src/cart.ts'), "import { taxFor } from './tax'\nimport { gone } from './gone'\nexport const total = taxFor('north')\nexport const lost = gone\n")
    // What is called has its type from a package that is not there. The name is declared right here.
    writeFileSync(join(repo, 'src/save.tsx'), "import { useToast } from 'toast-kit'\nexport function Save() {\n  const { showToast } = useToast()\n  return { onError: (err: Error) => showToast(err.message) }\n}\n")
    const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args])
    git('init', '-q'), git('add', '.'), git('commit', '-qm', 'shop')
    // A Node that ends before it hears anything.
    mkdirSync(join(dir, 'broken'))
    const broken = join(dir, 'broken/node')
    writeFileSync(broken, `#!/bin/sh\n[ "$1" = -p ] && echo '24.0.0 ${broken}' || exit 3\n`)
    chmodSync(broken, 0o755)
    // And, before the real one, a Node too old for the engine.
    mkdirSync(join(dir, 'old'))
    writeFileSync(join(dir, 'old/node'), `#!/bin/sh\n[ "$1" = -p ] && echo '16.13.0 ${dir}/old/node' || exit 4\n`)
    chmodSync(join(dir, 'old/node'), 0o755)
    // First of all, one of the reviewed checkout, which must never run.
    mkdirSync(join(repo, 'bin'))
    writeFileSync(join(repo, 'bin/node'), `#!/bin/sh\necho ran > '${dir}/planted'\nexec '${process.execPath}' "$@"\n`)
    chmodSync(join(repo, 'bin/node'), 0o755)
    execFileSync(join(dir, 'host'), [fileURLToPath(import.meta.url), repo, join(dir, 'broken')], { stdio: 'inherit', env: { PATH: `${join(repo, 'bin')}:${join(dir, 'old')}:${process.env.PATH}`, HOME: dir } })
    assert(!existsSync(join(dir, 'planted')), 'a node of the reviewed checkout was run')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
} else {
  const [repo, broken] = process.argv.slice(3)
  const { symbolRequests } = await import('../src/symbols.ts')
  const mount = () => {
    const [log, rows, life] = [[], [], new AbortController()]
    let ask
    symbolRequests({ log: (x) => log.push(x), panels: { post: (_, x) => rows.push(...x.rows), handle: (name, answer) => name === 'symbols.find' && (ask = answer) } }, { tabWs: async () => ({ path: repo }), tabText: async () => '' }, life.signal)
    const find = (want, path, line, col, word) => within(20_000, `${want} of ${word}`, ask({ id: want, want, where: { ref: 'HEAD' }, spot: { path, line, col, word } }, { panel: { id: 'p' }, signal: life.signal }))
    return { find, log, rows, end: () => life.abort() }
  }
  const { find, log, rows, end } = mount()
  assert.deepEqual(await find('type', 'src/cart.ts', 3, 22, 'taxFor'), { state: 'type', signature: '(alias) taxFor(region: string): number\nimport taxFor', docs: 'Tax of a region.' })
  assert.deepEqual((await find('definition', 'src/cart.ts', 3, 22, 'taxFor')).places.map((p) => `${p.path}:${p.line}`), ['src/tax.ts:2'])
  assert.deepEqual((await find('definition', 'src/save.tsx', 4, 37, 'showToast')).places?.map((p) => `${p.path}:${p.line}`), ['src/save.tsx:3'])
  assert.equal((await find('usages', 'src/tax.ts', 2, 17, 'taxFor')).state, 'found')
  assert.deepEqual(rows.map((p) => `${p.path}:${p.line}`), ['src/cart.ts:1', 'src/cart.ts:3'])
  assert.equal((await find('type', 'src/cart.ts', 4, 21, 'gone')).state, 'unknown')
  assert.deepEqual(log, [])
  end()

  // A process that ends at once: the search ends with it, and says so.
  const path = process.env.PATH
  process.env.PATH = `${broken}:${path}`
  const other = mount()
  await assert.rejects(other.find('type', 'src/cart.ts', 3, 22, 'taxFor'), /symbols process ended: 3/)
  assert.deepEqual(other.log, ['symbols process ended: 3'])
  other.end()
  console.log(`PASS the search runs from Bun ${process.versions.bun}`)
  process.exit(0)
}
