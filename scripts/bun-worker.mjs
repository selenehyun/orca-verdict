// The search for types, definitions and usages in the program Orca runs a plugin's worker in: one that Bun compiled, which runs code from
// disk and starts nothing but itself (src/symbols.ts nodeProgram). The tests run in Node, where that never shows.
// node scripts/bun-worker.mjs
import { offSettings } from './test-settings.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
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
    // And, before the real ones, a Node too old for the engine, and a gh that knows one file.
    mkdirSync(join(dir, 'old'))
    writeFileSync(join(dir, 'old/node'), `#!/bin/sh\n[ "$1" = -p ] && echo '16.13.0 ${dir}/old/node' || exit 4\n`)
    chmodSync(join(dir, 'old/node'), 0o755)
    writeFileSync(join(dir, 'old/gh'), `#!/bin/sh
printf 'HTTP/2.0 200 OK\\nX-A: 1\\n\\n'
case "$*" in
  *git/commits/*) echo '{"tree":{"sha":"t"}}' ;;
  *git/trees/*) echo '{"tree":[{"path":"vat.ts","type":"blob"}]}' ;;
  *contents/vat.ts*) echo 'export const vat = 1' ;;
  *) exit 1 ;;
esac
`)
    chmodSync(join(dir, 'old/gh'), 0o755)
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
  const mount = (tabWs = async () => ({ path: repo }), get = async () => null) => {
    const [log, rows, life] = [[], [], new AbortController()]
    const handlers = new Map()
    symbolRequests({ log: (x) => log.push(x), settings: offSettings, storage: { get, onDidChange: () => ({ dispose() {} }) }, panels: { post: (_, x) => { if (x.rows) rows.push(...x.rows) }, handle: (name, answer) => handlers.set(name, answer) } }, { tabWs, tabText: async () => '' }, life.signal)
    const find = (want, path, line, col, word, where = { ref: 'HEAD' }, tab = 'p') => within(20_000, `${want} of ${word}`, handlers.get('symbols.find')({ id: want, want, where, spot: { path, line, col, word } }, { panel: { id: tab }, signal: life.signal }))
    return { find, npm: () => handlers.get('symbols.npmTypes')({ id: 'type' }, { panel: { id: 'p' }, signal: life.signal }), log, rows, end: () => life.abort() }
  }
  const { find, log, rows, end } = mount()
  assert.deepEqual(await find('type', 'src/cart.ts', 3, 22, 'taxFor'), { state: 'type', signature: '(alias) taxFor(region: string): number\nimport taxFor', docs: 'Tax of a region.' })
  assert.deepEqual((await find('definition', 'src/cart.ts', 3, 22, 'taxFor')).places.map((p) => `${p.path}:${p.line}`), ['src/tax.ts:2'])
  assert.deepEqual((await find('definition', 'src/save.tsx', 4, 37, 'showToast')).places?.map((p) => `${p.path}:${p.line}`), ['src/save.tsx:3'])
  assert.equal((await find('usages', 'src/tax.ts', 2, 17, 'taxFor')).state, 'found')
  assert.deepEqual(rows.map((p) => `${p.path}:${p.line}`), ['src/cart.ts:1', 'src/cart.ts:3'])
  // A file that is not there: what TypeScript says all the same. No package is missing, so no reason.
  assert.deepEqual(await find('type', 'src/cart.ts', 4, 21, 'gone'), { state: 'type', signature: 'import gone', docs: '', unsure: true })
  assert.deepEqual(log, [])
  end()

  // A PR whose commit is only on GitHub, opened in a tab without a checkout and in one with it, in either order: that checkout's node is left out all the same.
  const path = process.env.PATH
  const both = () => mount(async (tab) => { if (tab === 'bare') throw new Error('no workspace'); return { path: repo } })
  let pr = both()
  const vat = (want, tab) => pr.find(want, 'vat.ts', 1, 14, 'vat', { ref: 'a'.repeat(40), github: { owner: 'o', repo: 'r', number: 1 }, files: ['vat.ts'] }, tab)
  process.env.PATH = path.slice(path.indexOf(':') + 1)
  assert.equal((await vat('type', 'bare')).signature, 'const vat: 1')
  process.env.PATH = path
  assert.equal((await vat('definition', 'p')).state, 'found')
  pr.end()
  pr = both()
  assert.equal((await vat('type', 'p')).signature, 'const vat: 1')
  assert.equal((await vat('definition', 'bare')).state, 'found')
  pr.end()

  // Exercise the hover request and the tarball together in the compiled host.
  const archive = gzipSync(Buffer.concat([
    ...[['package/package.json', '{"name":"sample","version":"1.2.3"}'],
      ['package/index.d.ts', 'export declare const total: number']].flatMap(([path, text]) => {
      const header = Buffer.alloc(512)
      header.write(path)
      header.write(Buffer.byteLength(text).toString(8).padStart(11, '0'), 124)
      header.write('0', 156)
      return [header, Buffer.from(text.padEnd(512, '\0'))]
    }),
    Buffer.alloc(1024)
  ]))
  const integrity = 'sha512-' + createHash('sha512').update(archive).digest('base64')
  let requests = 0
  const registry = createServer((_, res) => { requests++; res.end(archive) })
  await new Promise((done) => registry.listen(0, '127.0.0.1', done))
  const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args])
  writeFileSync(join(repo, 'package.json'), '{"dependencies":{"sample":"^1","@upstream/sample":"^1"}}')
  writeFileSync(join(repo, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages: Object.fromEntries(
    ['sample', '@upstream/sample'].map((name) => ['node_modules/' + name, { version: '1.2.3', integrity }])
  ) }))
  writeFileSync(join(repo, 'src/npm.ts'), "import { total } from 'sample'\nimport { total as ours } from '@upstream/sample'\nexport const one = total\nexport const two = ours\nexport const plain = 17\n")
  git('add', 'package.json', 'package-lock.json', 'src/npm.ts')
  git('commit', '-qm', 'type fixture')
  git('remote', 'add', 'origin', 'https://reader@github.com/me/fork.git')
  git('remote', 'add', 'upstream', 'git@work-alias:outer/upstream/app.git')
  const fetchBefore = globalThis.fetch
  globalThis.fetch = (_, options) => fetchBefore(`http://127.0.0.1:${registry.address().port}/sample`, options)
  let consent = { on: true, consent: 1 }
  const review = mount(undefined, async () => consent)
  const hover = (line, word) => review.find('type', 'src/npm.ts', line, 14, word)
  try {
    assert.equal((await hover(5, 'plain')).npmOffer, undefined)
    assert.equal(await review.npm(), null)
    assert.equal((await hover(3, 'one')).npmOffer, true)
    consent = null
    assert.deepEqual(await review.npm(), { reason: 'npmConsent' })
    consent = { on: true, consent: 1 }
    git('remote', 'add', 'local', '/tmp/npm-fixture')
    assert.equal((await hover(3, 'one')).npmOffer, true)
    assert.deepEqual(await review.npm(), { reason: 'npmOwner' })
    git('remote', 'remove', 'local')
    assert.equal((await hover(4, 'two')).npmOffer, true)
    assert.deepEqual(await review.npm(), { reason: 'npmExcluded' })
    assert.equal(requests, 0)
    assert.equal((await hover(3, 'one')).npmOffer, true)
    assert.equal((await review.npm())?.signature, 'const one: number')
    assert.equal(requests, 1)
  } finally {
    review.end()
    globalThis.fetch = fetchBefore
    registry.closeAllConnections()
    registry.close()
  }

  // A process that ends at once: the search ends with it, and says so.
  process.env.PATH = `${broken}:${path}`
  const other = mount()
  await assert.rejects(other.find('type', 'src/cart.ts', 3, 22, 'taxFor'), /symbols process ended: 3/)
  assert.deepEqual(other.log, ['symbols process ended: 3'])
  other.end()
  console.log(`PASS the search runs from Bun ${process.versions.bun}`)
  process.exit(0)
}
