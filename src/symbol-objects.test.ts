import type { OrcaWorkerApi } from 'orca/worker'
import { assert } from 'orca/testing'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { DATA_DIR } from './build.mjs'
import { findPrograms, pathOr, run } from './git'
import type { SymbolAnswer, SymbolSpot, SymbolWhere } from './protocol'
import { symbolRequests } from './symbols'
import { hostedTest } from './test-jail'

hostedTest('only a requested pinned name brings the commit into the private object store', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pinned-symbols-'))
  const seed = join(root, 'seed')
  const bin = join(root, 'bin')
  const activity = join(root, 'activity')
  const parent = process.env.PATH
  const real = findPrograms('git', pathOr(parent))[0]
  const git = async (cwd: string, ...args: string[]) => (await run(cwd, args)).trim()
  const stop = new AbortController()
  try {
    await mkdir(seed)
    await mkdir(bin)
    await git(seed, 'init', '-q')
    await writeFile(join(seed, 'total.ts'), 'export const total = 42\n')
    await git(seed, 'add', 'total.ts')
    await git(seed, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'seed')
    const ref = await git(seed, 'rev-parse', 'HEAD')
    await writeFile(join(bin, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    await writeFile(join(bin, 'git'), `#!${process.execPath}
const { appendFileSync } = require('node:fs')
const { spawnSync } = require('node:child_process')
const args = process.argv.slice(2)
const url = args.indexOf('https://github.com/demo/shop.git')
if (url >= 0) {
  appendFileSync(${JSON.stringify(activity)}, JSON.stringify([process.cwd(), args.slice(url + 1)]) + '\\n')
  args[url] = ${JSON.stringify('file://' + seed)}
}
const child = spawnSync(${JSON.stringify(real)}, args, { stdio: 'inherit' })
process.exitCode = child.status ?? 1
`, { mode: 0o755 })
    process.env.PATH = `${bin}:${parent}`
    type Find = (input: { want: string; id: string; where: SymbolWhere; spot: SymbolSpot; loaded?: true }, context: { panel: { id: string }; signal: AbortSignal }) => Promise<SymbolAnswer>
    let find!: Find
    const host = { log() {}, panels: { post() {}, handle(name: string, fn: Find) { if (name === 'symbols.find') find = fn } } }
    symbolRequests(host as unknown as OrcaWorkerApi, { tabWs: async () => { throw new Error('no checkout') }, tabText: async () => '' }, stop.signal)
    const context = { panel: { id: 'review' }, signal: stop.signal }
    const input = { id: 'hover', where: { ref, github: { owner: 'demo', repo: 'shop', number: 3 } }, spot: { path: 'total.ts', line: 1, col: 14, word: 'total' } }
    const open = await find({ ...input, want: 'definition', loaded: true }, context)
    assert.deepEqual(open, { state: 'gone' })
    assert.deepEqual(await readFile(activity, 'utf8').catch(() => ''), '')
    assert.deepEqual(await find({ ...input, want: 'type' }, context), { state: 'type', signature: 'const total: 42', docs: '' })
    const [[path, refs]] = (await readFile(activity, 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
    assert.equal(path.startsWith(join(homedir(), DATA_DIR, 'symbol-objects', 'pack-')), true)
    assert.deepEqual(refs, [ref])
    assert.deepEqual(await readdir(join(path, 'refs', 'heads')), [])
    assert.equal(await git(seed, 'status', '--porcelain'), '')
  } finally {
    stop.abort()
    process.env.PATH = parent
    await rm(root, { recursive: true, force: true })
  }
})
