import { offSettings } from '../scripts/test-settings.mjs'
import type { OrcaWorkerApi } from 'orca/worker'
import { assert } from 'orca/testing'
import { appendFile, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { DATA_DIR } from './build.mjs'
import { findPrograms, pathOr, run } from './git'
import type { SymbolAnswer, SymbolSpot, SymbolWhere } from './protocol'
import { objectStores } from './symbol-objects'
import { symbolRequests } from './symbols'
import { hostedTest } from './test-jail'
import { until } from './test-repo'

async function filesAt(dir: string): Promise<unknown[]> {
  return Promise.all((await readdir(dir, { withFileTypes: true })).map(async (e) => {
    const path = join(dir, e.name)
    if (e.isDirectory()) return [e.name, await filesAt(path)]
    const { size, mtimeMs } = await stat(path)
    return [e.name, size, mtimeMs]
  }))
}

/** GitHub gives this file before the commit is here, and not what it imports. */
const RISE = "import { late } from './late'\nexport const rise = [late]\n"

async function prove({ cloned = false, held = false, absent = false, partial = false, present = false, limit = false, account = false, shared = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'pinned-symbols-'))
  const seed = join(root, 'seed')
  const clone = join(root, 'clone')
  const release = join(root, 'release')
  const bin = join(root, "reader's bin")
  const activity = join(root, 'activity')
  const diagnostics = join(root, 'diagnostics')
  const parent = process.env.PATH
  const real = findPrograms('git', pathOr(parent))[0]
  const git = async (cwd: string, ...args: string[]) => (await run(cwd, args)).trim()
  const stop = new AbortController()
  try {
    await mkdir(seed)
    await mkdir(bin)
    await git(seed, 'init', '-q')
    await writeFile(join(seed, 'total.ts'), 'export const total = 7\n')
    await writeFile(join(seed, 'late.ts'), 'export const late = 5\n')
    if (!absent) await writeFile(join(seed, 'rise.ts'), RISE)
    await writeFile(join(seed, 'look.ts'), "import './card.css'\n")
    await symlink('total.ts', join(seed, 'card.css'))
    await git(seed, 'add', '.')
    await git(seed, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'seed')
    if (cloned) {
      if (partial) {
        const origin = join(root, 'origin.git')
        await git(root, 'clone', '-q', '--bare', '--no-local', seed, origin)
        await git(origin, 'config', 'uploadpack.allowFilter', 'true')
        await git(root, 'clone', '-q', '--no-checkout', '--filter=blob:none', 'file://' + origin, clone)
        await git(clone, 'remote', 'add', 'github', 'https://github.com/demo/shop.git')
      } else {
        await git(root, 'clone', '-q', '--no-local', seed, clone)
        await git(clone, 'remote', 'set-url', 'origin', 'https://github.com/demo/shop.git')
      }
    }
    await writeFile(join(seed, 'total.ts'), 'export const total = 42\n')
    await git(seed, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qam', 'change')
    const ref = await git(seed, 'rev-parse', 'HEAD')
    if (present) {
      await git(seed, 'config', 'uploadpack.allowFilter', 'true')
      await git(clone, 'remote', 'set-url', 'origin', 'file://' + seed)
      await git(clone, 'fetch', '-q', '--filter=blob:none', 'origin', ref)
      await git(clone, 'cat-file', '-p', `${ref}:look.ts`)
      const blob = await git(seed, 'rev-parse', `${ref}:total.ts`)
      assert.ok((await git(clone, 'rev-list', '--objects', '--missing=print', ref)).split('\n').includes(`?${blob}`))
    }
    const before = cloned ? await filesAt(clone) : undefined
    await writeFile(join(bin, 'gh'), `#!${process.execPath}
const path = process.argv.at(-1)
const args = process.argv.slice(2)
if (${account} && args[0] === 'auth') {
  const get = args.join(' ') === 'auth git-credential get'
  require('node:fs').appendFileSync(${JSON.stringify(diagnostics)}, (get ? 'helper get' : 'unexpected helper arguments') + '\\n')
  if (get) console.log('username=reader\\npassword=test-token')
  else process.exitCode = 1
  return
}
const responses = {
  ['repos/demo/shop/git/commits/' + ${JSON.stringify(ref)}]: { tree: { sha: 'tree' } },
  'repos/demo/shop/git/trees/tree?recursive=1': { tree: [{ type: 'blob', path: 'sure.ts' }, { type: 'blob', path: 'rise.ts' }, { type: 'blob', path: 'total.ts' }] }
}
const raw = { 'sure.ts': 'export const sure = 1\\n', 'rise.ts': ${JSON.stringify(RISE)} }[path.match(/^repos\\/demo\\/shop\\/contents\\/(.*)\\?ref=/)?.[1]]
if (raw || responses[path]) process.stdout.write('HTTP/2.0 200 OK\\nX-Test: yes\\n\\n' + (raw ?? JSON.stringify(responses[path])))
else process.exitCode = 1
`, { mode: 0o755 })
    await writeFile(join(bin, 'git'), `#!${process.execPath}
const { appendFileSync, existsSync, writeFileSync, truncateSync } = require('node:fs')
const { spawnSync } = require('node:child_process')
const args = process.argv.slice(2)
const url = args.indexOf('https://github.com/demo/shop.git')
const trace = (step, detail) => {
  if (${account}) appendFileSync(${JSON.stringify(diagnostics)}, JSON.stringify({ step, ...detail }) + '\\n')
}
const status = (child) => ({
  exit: child.status, signal: child.signal, spawnError: child.error?.code,
  stderr: child.stderr?.split('\\n').filter(Boolean).map(line =>
    line.match(/not found|No such file or directory|Permission denied|cannot exec|cannot run|bad interpreter|command not found|terminal prompts disabled|unable to get password from user|could not read Username|could not read Password|transport 'file' not allowed|not our ref|not a git repository|invalid credential line|SyntaxError|unable to fork|git-upload-pack/i)?.[0] ?? '[unrecognized stderr redacted]')
})
const real = ${JSON.stringify(real)}
const stage = url >= 0 ? 'fetch' : args[0] === '-C' && ['init', 'cat-file', 'rev-parse'].includes(args[2]) ? args[2] : 'other'
trace(stage + ' entered')
if (url >= 0) {
  appendFileSync(${JSON.stringify(activity)}, JSON.stringify([process.cwd(), args.slice(url + 1), process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES]) + '\\n')
  if (${limit} && !process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES) {
    const file = 'objects/pack/pack-size-check';
    writeFileSync(file, '');
    truncateSync(file, 65 * 1024 * 1024);
    process.exit(0);
  }
  args[url] = ${JSON.stringify('file://' + seed)}
  if (${account}) {
    const index = args.findIndex((a) => a.startsWith('credential.helper=!'))
    if (index < 1 || args[index - 1] !== '-c') {
      trace('unexpected credential helper argument form')
      process.exit(1)
    }
    const env = { ...process.env, PATH: '/nonexistent' }
    const shell = spawnSync(real, ['var', 'GIT_SHELL_PATH'], { env, encoding: 'utf8' }).stdout?.trim()
    const got = spawnSync(real, ['-c', 'credential.helper=', '-c', args[index], 'credential', 'fill'], {
      env, input: 'protocol=https\\nhost=github.com\\n\\n', encoding: 'utf8'
    })
    const lines = got.stdout?.split('\\n') ?? []
    const passwordMatches = lines.includes('password=test-token')
    trace('credential fill', {
      ...status(got),
      shell: ['/bin/sh', '/bin/bash', '/usr/bin/sh', '/usr/bin/bash', '/bin/dash', '/usr/bin/dash'].includes(shell) ? shell : shell ? '<other>' : '<unavailable>',
      usernameMatches: lines.includes('username=reader'), passwordMatches,
      hasPassword: lines.some(line => line.startsWith('password=')),
      hasCredential: lines.some(line => line.startsWith('credential='))
    })
    if (got.status !== 0 || !passwordMatches) process.exit(1)
    args.splice(index - 1, 2)
  }
}
const run = () => {
  const child = spawnSync(real, args, { stdio: ['inherit', 'inherit', ${account} ? 'pipe' : 'inherit'], encoding: 'utf8' })
  trace(stage + ' returned', status(child))
  process.exitCode = child.status ?? 1
}
if (url >= 0 && ${held}) {
  const timer = setInterval(() => {
    if (!existsSync(${JSON.stringify(release)})) return
    clearInterval(timer)
    run()
  }, 20)
} else run()
`, { mode: 0o755 })
    process.env.PATH = `${bin}:${parent}`
    if (account) {
      const stores = objectStores(stop.signal, () => false)
      const mark = (step: string) => appendFile(diagnostics, step + '\n')
      const store = await stores.start('demo/shop', ref, undefined, async () => {
        await mark('account provided')
        return 'reviewer'
      }, async () => mark('commit and tree verified'))
      assert.ok(store && typeof store === 'object',
        `Git could not prepare the store (${store ?? 'no result'}):\n${await readFile(diagnostics, 'utf8').catch(() => 'fixture was never reached')}`)
      assert.equal(store.account, 'reviewer')
      return
    }
    if (shared) {
      const stores = objectStores(stop.signal, () => false)
      const tab = new AbortController()
      const get = (sha: string, signal?: AbortSignal) => stores.start('demo/shop', sha, undefined, async () => undefined, async () => {}, signal)
      const first = get(ref, tab.signal)
      await until(async () => !!await readFile(activity, 'utf8').catch(() => ''), 'the pack is being fetched')
      const other = get(ref), queued = get('f'.repeat(40), tab.signal)
      tab.abort()
      await writeFile(release, '')
      assert.equal(typeof await other, 'object')
      assert.equal(await first, await other)
      assert.equal(await queued, undefined)
      const preparing = new AbortController()
      assert.equal(await stores.start('demo/shop', 'b'.repeat(40), undefined, async () => { preparing.abort(); return undefined }, async () => {}, preparing.signal), undefined)
      assert.equal((await readFile(activity, 'utf8')).trim().split('\n').length, 1)
      return
    }
    if (limit) {
      const stores = objectStores(stop.signal, () => false)
      const get = (top?: string) => stores.start('demo/shop', ref, top, async () => undefined, async () => {})
      assert.equal(await get(), 'limit')
      assert.equal(await get(), 'limit')
      const borrowed = await get(clone)
      assert.equal(typeof borrowed, 'object')
      const calls = (await readFile(activity, 'utf8')).trim().split('\n')
      assert.equal(calls.length, 2)
      return
    }
    type Find = (input: { want: string; id: string; where: SymbolWhere; spot: SymbolSpot; loaded?: true; quiet?: true }, context: { panel: { id: string }; signal: AbortSignal }) => Promise<SymbolAnswer>
    let changed!: (input: { was: SymbolWhere & { path: string }; now: SymbolWhere & { path: string } }, context: Parameters<Find>[1]) => Promise<unknown>
    let find!: Find
    const host = { log() {}, settings: offSettings, storage: offSettings, panels: { post() {}, handle(name: string, fn: Find | typeof changed) { if (name === 'symbols.find') find = fn as Find; if (name === 'symbols.changed') changed = fn as typeof changed } } }
    symbolRequests(host as unknown as OrcaWorkerApi, { tabWs: async () => { if (cloned) return { path: clone }; throw new Error('no checkout') }, tabText: async () => '' }, stop.signal)
    const context = { panel: { id: 'review' }, signal: stop.signal }
    const input = { id: 'hover', where: { ref, github: { owner: 'demo', repo: 'shop', number: 3 } }, spot: { path: 'total.ts', line: 1, col: 14, word: 'total' } }
    if (present) {
      const now = { ...input.where, path: 'total.ts' }
      assert.deepEqual(await changed({ was: now, now }, context), { missing: true })
      const local = { ...input.where, path: 'look.ts' }
      assert.deepEqual(await changed({ was: local, now: local }, context), { changes: [] })
      const blob = await git(seed, 'rev-parse', `${ref}:total.ts`)
      assert.ok((await git(clone, 'rev-list', '--objects', '--missing=print', ref)).split('\n').includes(`?${blob}`))
    }
    const open = await find({ ...input, want: 'definition', loaded: true }, context)
    assert.deepEqual(open, { state: 'gone' })
    for (const want of ['type', 'definition', 'usages']) await find({ ...input, want, quiet: true }, context).catch(() => undefined)
    assert.deepEqual(await readFile(activity, 'utf8').catch(() => ''), '', 'what nobody asked for fetches nothing')
    if (held) {
      const moved = new AbortController()
      const first = find({ ...input, want: 'type' }, { ...context, signal: moved.signal }).catch(() => undefined)
      await until(async () => !!await readFile(activity, 'utf8').catch(() => ''), 'the pack is being fetched')
      moved.abort()
      await first
      assert.deepEqual(await find({ ...input, want: 'type', spot: { path: 'sure.ts', line: 1, col: 14, word: 'sure' } }, context), { state: 'type', signature: 'const sure: 1', docs: '' })
      assert.deepEqual(await find({ ...input, want: 'type', spot: { path: 'absent.ts', line: 1, col: 1, word: 'absent' } }, context), { state: 'none' })
      // A type that is not sure waits for the commit and is asked again there; without a better one it stays.
      const rise = find({ ...input, want: 'type', spot: { path: 'rise.ts', line: 2, col: 14, word: 'rise' } }, context)
      await find({ ...input, want: 'type', quiet: true, spot: { path: 'rise.ts', line: 2, col: 14, word: 'rise' } }, context)
      await writeFile(release, '')
      assert.deepEqual(await rise, { state: 'type', signature: `const rise: ${absent ? 'any' : 'number'}[]`, docs: '', ...(absent ? { unsure: true } : {}) })
    }
    assert.deepEqual(await find({ ...input, want: 'type' }, context), { state: 'type', signature: 'const total: 42', docs: '' })
    if (present) {
      const now = { ...input.where, path: 'total.ts' }
      assert.deepEqual(await changed({ was: now, now }, context), { changes: [] })
      assert.equal(await readFile(activity, 'utf8').catch(() => ''), '', 'the reader already has the commit')
      return
    }
    // A link, whose text is only a path.
    assert.deepEqual(await find({ ...input, want: 'definition', spot: { path: 'look.ts', line: 1, col: 11, word: 'card' } }, context), { state: 'unknown' })
    const calls = (await readFile(activity, 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
    assert.equal(calls.length, 1)
    const [[path, refs, alternate]] = calls
    assert.equal(path.startsWith(join(homedir(), DATA_DIR, 'symbol-objects', 'pack-')), true)
    assert.deepEqual(refs, [ref])
    assert.deepEqual(await readdir(join(path, 'refs', 'heads')), [])
    if (cloned) {
      assert.equal(alternate, partial ? null : join(clone, '.git', 'objects'))
      assert.deepEqual(await filesAt(clone), before)
    }
    if (held) {
      await rm(release)
      const incomplete = find({ ...input, want: 'type', where: { ...input.where, ref: 'f'.repeat(40) } }, context).catch(() => undefined)
      let staging = ''
      await until(async () => {
        const lines = (await readFile(activity, 'utf8')).trim().split('\n')
        if (lines.length < 2) return false
        staging = JSON.parse(lines[1])[0]
        return true
      }, 'another pack is in progress')
      stop.abort()
      await incomplete
      await until(async () => await stat(staging).then(() => false, () => true), 'the incomplete pack is removed')
    }
    stop.abort()
    await until(async () => await stat(path).then(() => false, () => true), 'the pack is removed when the worker stops')
  } finally {
    stop.abort()
    process.env.PATH = parent
    await rm(root, { recursive: true, force: true })
  }
}

hostedTest('the pinned commit borrows from a clone without changing its files', () => prove({ cloned: true }))
hostedTest('moving off a name leaves one fetch for the next lookup and worker shutdown removes it', () => prove({ held: true }))
hostedTest('a running fetch goes on for others when who asked for it leaves, and what that one had queued is not started', () => prove({ held: true, shared: true }))
hostedTest('a type that was told before the commit came stays where the commit has none', () => prove({ held: true, absent: true }))

hostedTest('a partial clone reads a pinned commit it already has', () => prove({ cloned: true, partial: true, present: true }))
hostedTest('a partial clone fetches a missing pinned commit without borrowing objects', () => prove({ cloned: true, partial: true }))
hostedTest('a remembered size limit allows a new lookup with a clone', () => prove({ cloned: true, limit: true }))

hostedTest('the commit download uses the same program lookup for its credential helper', () => prove({ account: true }))
