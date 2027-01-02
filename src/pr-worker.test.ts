// The worker's PR requests over a real git clone and a fake `gh` on PATH: which PR, which commit, which workspace.
import { REVIEW_EXT } from './build.mjs'
import type { OrcaWorkerApi } from 'orca/worker'
import { assert, mountWorker, test } from 'orca/testing'
import { spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { workspaceForPr } from './agent-session'
import { isPrForm, parseReview, serializeReview } from './format'
import { type GhLoad, partOf, whichPrs } from './gh-model'
import { paramsOf, text } from './i18n'
import { branchPrOf, githubRequests, openCreatedPr, openPrForm, openPullRequest } from './gh-worker'
import { findPrograms, gitFetch, pathOr, run } from './git'
import { historyRequests } from './line-history'
import { pullSpec } from './pr-local'
import { GhError, ghPrChecks, prOfHead } from './github'
import { hostedTest } from './test-jail'
import { cliGone, ends, usedVerdictHost as mockHost, makeRepo, tagsOf, until } from './test-repo'
import * as main from './worker'

/** Runs `body` with an `ssh` that knows `gh-work` as github.com and `corp` as another host and is ended, as at its time limit, for `stuck`, and a `gh` whose answer is the JS `reply` (args, cwd, n = how often it ran) → [exit code, stdout, stderr]. */
async function withGh(reply: string, body: () => Promise<void>, noPack = false) {
  const bin = await mkdtemp(join(tmpdir(), 'fake-gh-'))
  await writeFile(join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs')
const args = process.argv.slice(2), cwd = process.cwd(), log = ${JSON.stringify(join(bin, 'n'))}
fs.appendFileSync(log, '.')
const n = fs.readFileSync(log, 'utf8').length
const api = (b) => [0, 'HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n' + JSON.stringify(b)]
const [code, out, err] = (() => { ${reply} })()
process.stdout.write(out ?? ''); process.stderr.write(err ?? ''); process.exitCode = code
`)
  await chmod(join(bin, 'gh'), 0o755)
  const realGit = findPrograms('git', pathOr(process.env.PATH))[0]
  if (noPack) await writeFile(join(bin, 'git'), `#!${process.execPath}
const args = process.argv.slice(2)
if (args.includes('https://github.com/o/app.git') && args.includes('--no-write-fetch-head')) process.exit(1)
const child = require('node:child_process').spawnSync(${JSON.stringify(realGit)}, args, { stdio: 'inherit' })
process.exitCode = child.status ?? 1
`, { mode: 0o755 })
  await writeFile(join(bin, 'ssh'), '#!/bin/sh\ncase "$2" in gh-work|WorkGit) h=github.com;; corp) h=git.corp.example;; stuck) kill $$;; *) h="$2";; esac\necho "hostname $h"\n', { mode: 0o755 })
  const path = process.env.PATH
  process.env.PATH = `${bin}:${path}`
  try {
    await body()
  } finally {
    process.env.PATH = path
    await cliGone()
    await rm(bin, { recursive: true, force: true })
  }
}
test('the fake gh’s folder goes only after a gh still running has ended', async () => {
  let ended = false
  await withGh('return [0]', async () => void spawn('gh', [], {}).on('exit', () => (ended = true)))
  assert.ok(ended)
})
const prApi = (owner: string, head: string, base: string) => `const path = args.at(-1)
return api(path.includes('/files') ? [{ filename: 'src/a.ts', status: 'modified', additions: 1, deletions: 0, changes: 1, patch: '@@ -1 +1,2 @@\\n one\\n+two' }]
  : path.includes('/compare/') ? { merge_base_commit: { sha: '${base}' } }
  : { title: 'T', body: null, html_url: 'https://github.com/${owner}/app/pull/3', changed_files: 1, head: { sha: '${head}' }, base: { sha: '${base}', ref: 'main' } })`
const sha = async (root: string, ref: string) => (await run(root, ['rev-parse', ref])).trim()

test('file.read uses GitHub for a pinned PR without a bound checkout', async () => {
  const head = 'a'.repeat(40), base = 'b'.repeat(40), mergeBase = 'c'.repeat(40)
  await withGh(`switch (args.at(-1)) {
    case 'repos/o/app/compare/${base}...${head}?per_page=1': return api({ merge_base_commit: { sha: '${mergeBase}' } })
    case 'repos/o/app/contents/src/a.ts?ref=${head}': return api({ type: 'file', encoding: 'base64', content: Buffer.from('pinned head').toString('base64') })
    case 'repos/o/app/contents/src/old.ts?ref=${mergeBase}': return api({ type: 'file', encoding: 'base64', content: Buffer.from('old file at merge base').toString('base64') })
    case 'repos/o/app/contents/a.png?ref=${head}': return api({ type: 'file', size: 12, encoding: 'base64', content: 'iVBORw0KGgpBQUFB' })
    default: return [1, '', 'unexpected endpoint: ' + args.at(-1)]
  }`, async () => {
    const worker = await mountWorker(main)
    try {
      const github = { owner: 'o', repo: 'app', number: 3 }
      assert.deepEqual(await worker.request('file.picture', { github, ref: head, path: 'a.png' }), { data: 'data:image/png;base64,iVBORw0KGgpBQUFB' })
      for (const bad of [{ ref: head, path: '../a.png' }, { ref: 'main', path: 'a.png' }, { ref: head, path: 'a.png', github: { ...github, repo: '../x' } }]) {
        await assert.rejects(worker.request('file.picture', { github, ...bad }), /gh\.err\.invalid/)
      }
      assert.deepEqual(await worker.request('file.read', { github, ref: head, path: 'src/a.ts' }), { text: 'pinned head' })
      assert.deepEqual(await worker.request('file.read', { github, ref: `${base}...${head}`, path: 'src/old.ts' }), { text: 'old file at merge base' })
    } finally {
      await worker.deactivate()
    }
  })
})

test('attached pictures are read four at a time, a failed read frees its place, and the last used 16 MiB are kept', async () => {
  const handlers: Record<string, (i: { id: string; asset: string }, at: object) => Promise<object>> = {}
  githubRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { tabWs: async () => { throw new Error('no workspace') } } as never)
  const read = (n: number) => handlers['gh.picture']!({ id: `c${n}`, asset: `${n}`.repeat(8) + '-1111-4111-8111-111111111111' }, { panel: { id: 'tab' } })
  const png = new Uint8Array(5 * 1024 * 1024)
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const answers: (() => void)[] = []
  let [now, most, reads, held] = [0, 0, 0, true]
  const real = globalThis.fetch
  globalThis.fetch = async (url) => {
    const n = Number(String(url).at(-1))
    most = Math.max(most, ++now)
    reads++
    if (held) await new Promise<void>((go) => answers.push(go))
    now--
    if (n < 5) throw new Error('offline')
    return new Response(n === 8 ? '<html>' : png)
  }
  try {
    await withGh(`const { id } = JSON.parse(fs.readFileSync(0, 'utf8')).variables, n = id.slice(1)
return api({ data: { node: { bodyHTML: '<img src="https://private-user-images.githubusercontent.com/' + n.repeat(8) + '-1111-4111-8111-111111111111?n=' + n + '">' } } })`, async () => {
      const all = [1, 2, 3, 4].map(read)
      await until(() => answers.length === 4, 'four are being read')
      all.push(...[5, 6, 7, 8].map(read))
      for (const go of answers.splice(0)) go()
      assert.deepEqual(await Promise.all(all.slice(0, 4)), [{}, {}, {}, {}])
      await until(() => answers.length === 4, 'the four that waited are being read')
      for (const go of answers.splice(0)) go()
      assert.deepEqual([(await Promise.all(all))[7], most, reads], [{ never: true }, 4, 8])
      held = false
      for (const n of [5, 6, 7]) await read(n) // 7 MB of text each: room for two
      reads = 0
      for (const n of [6, 7]) await read(n)
      assert.equal(reads, 0)
      await read(5)
      assert.equal(reads, 1)
    })
  } finally {
    globalThis.fetch = real
  }
})

test('while GitHub says to wait no picture asks it, and after that one is read', async () => {
  const handlers: Record<string, (i: object, at: object) => Promise<object>> = {}
  githubRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { tabWs: async () => undefined } as never)
  const at = { panel: { id: 'tab' } }, asset = '11111111-1111-4111-8111-111111111111'
  const folder = await mkdtemp(join(tmpdir(), 'asked-')), log = join(folder, 'log'), started = join(folder, 'started'), release = join(folder, 'release')
  const attached = (id = 'c1') => handlers['gh.picture']!({ id, asset }, at)
  const file = () => handlers['file.picture']!({ github: { owner: 'o', repo: 'app', number: 1 }, ref: 'a'.repeat(40), path: 'a.png' }, at)
  const asked = async () => (await readFile(log, 'utf8')).length
  const [fetched, now] = [globalThis.fetch, Date.now]
  globalThis.fetch = async () => new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]))
  try {
    await withGh(`fs.appendFileSync(${JSON.stringify(log)}, '.')
const slow = (s) => [1, 'HTTP/2.0 403 Forbidden\\nRetry-After: ' + s + '\\n\\n{"message":"slow down"}']
const id = JSON.parse(fs.readFileSync(0, 'utf8')).variables.id
if (id === 'late') {
  fs.writeFileSync(${JSON.stringify(started)}, '')
  const wait = new Int32Array(new SharedArrayBuffer(4))
  while (!fs.existsSync(${JSON.stringify(release)})) Atomics.wait(wait, 0, 0, 10)
  return slow(1)
}
if (n <= 2) return slow(600)
return api({ data: { node: { bodyHTML: '<img src="https://private-user-images.githubusercontent.com/${asset}">' } } })`, async () => {
      const late = assert.rejects(attached('late'), /gh\.err\.rateLimited/)
      try {
        await until(() => readFile(started).then(() => true, () => false), 'the short request is on its way')
        await assert.rejects(attached(), /gh\.err\.rateLimited.*until/)
      } finally {
        await writeFile(release, '')
        await late
      }
      assert.equal(await asked(), 2)
      for (const read of [attached, file, attached]) await assert.rejects(read(), /gh\.err\.rateLimited/)
      Date.now = () => now() + 30_000
      await assert.rejects(attached(), /gh\.err\.rateLimited/) // the shorter wait that came last does not end the longer one
      assert.equal(await asked(), 2, 'nothing more went out')
      Date.now = () => now() + 601_000
      assert.deepEqual(await attached(), { data: 'data:image/png;base64,iVBORw0KGgoB' })
    })
  } finally {
    globalThis.fetch = fetched
    Date.now = now
    await rm(folder, { recursive: true, force: true })
  }
})

hostedTest('names in a PR without a clone resolve through its imports, and usages say they cover its files only', async () => {
  const head = 'a'.repeat(40)
  const files = {
    'src/cart.ts': "import { taxFor } from './tax'\nexport const sum = taxFor('north')\n",
    'src/tax.ts': 'export function taxFor(region: string) {\n  return region.length\n}\n',
    'src/elsewhere.ts': "import { taxFor } from './tax'\ntaxFor('south')\n",
    'src/kit.ts': "import { make } from 'kit'\nexport const made = make()\n",
    'src/look.ts': "import './card.css'\n",
    'src/card.css': '../../outside.css',
    'package.json': '{ "dependencies": { "kit": "1" } }'
  }
  await withGh(`const files = ${JSON.stringify(files)}, path = args.at(-1)
    if (path === 'repos/o/app/git/commits/${head}') return api({ tree: { sha: 'e1' } })
    if (path === 'repos/o/app/git/trees/e1?recursive=1') return api({ tree: Object.keys(files).map((path) => ({ path, type: 'blob', mode: path.endsWith('.css') ? '120000' : '100644' })) })
    const text = files[/^repos\\/o\\/app\\/contents\\/(.*)\\?ref=${head}$/.exec(path)?.[1]]
    return text ? [0, 'HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n' + text] : [1, '', 'unexpected endpoint: ' + path]`, async () => {
    const worker = await mountWorker(main)
    try {
      const where = { ref: head, github: { owner: 'o', repo: 'app', number: 3 }, files: ['src/cart.ts'] }
      const spot = { path: 'src/cart.ts', line: 2, col: 20, word: 'taxFor' }
      const answer = await worker.request('symbols.find', { id: 'd', want: 'definition', where, spot })
      assert.deepEqual(answer.state === 'found' && answer.places?.map((p) => `${p.path}:${p.line}`), ['src/tax.ts:1'])
      const uses = await worker.request('symbols.find', { id: 'u', want: 'usages', where, spot })
      assert.equal(uses.state === 'found' && uses.scope, 'pr')
      const rows = worker.posts.flatMap((p) => (p.event === 'symbols.live' ? (p.payload as { rows: { path: string; line: number }[] }).rows : []))
      assert.deepEqual(rows.map((r) => `${r.path}:${r.line}`), ['src/cart.ts:1', 'src/cart.ts:2'])
      // A link, whose text is only a path.
      assert.deepEqual(await worker.request('symbols.find', { id: 'l', want: 'definition', where, spot: { path: 'src/look.ts', line: 1, col: 11, word: 'card' } }), { state: 'unknown' })
      // The pack could not be fetched. The API fallback cannot see the package.
      assert.deepEqual(await worker.request('symbols.find', { id: 't', want: 'type', where, spot: { path: 'src/kit.ts', line: 2, col: 14, word: 'made' } }), { state: 'type', signature: 'const made: any', docs: '', unsure: true, cause: 'fetch', passing: true })
      // Another PR from the same commit has files of its own.
      const before = worker.posts.length
      await worker.request('symbols.find', { id: 'v', want: 'usages', where: { ...where, github: { ...where.github, number: 4 }, files: ['src/elsewhere.ts'] }, spot })
      assert.ok(worker.posts.slice(before).some((p) => p.event === 'symbols.live' && (p.payload as { rows: { path: string }[] }).rows.some((r) => r.path === 'src/elsewhere.ts')))
    } finally {
      await worker.deactivate()
    }
  }, true)
})

test('deactivating ends the filter example being typed', async () => {
  const worker = await mountWorker(main)
  const typing = worker.request('prs.hintStep', { id: 1, waits: [50, 5000] })
  try {
    await until(() => worker.posts.some(({ event }) => event === 'prs.hintStep'), 'no key was posted')
  } finally { await worker.deactivate() }
  assert.equal(await Promise.race([typing, new Promise(resolve => setTimeout(resolve, 1000, 'still typing'))]), false)
})

test('usages in a PR without a clone say so when its files are more than a search may read', async () => {
  const head = 'a'.repeat(40)
  const uses = Array.from({ length: 90 }, (_, i) => `src/use${i}.ts`)
  await withGh(`const uses = ${JSON.stringify(uses)}, path = args.at(-1)
    if (path === 'repos/o/app/git/commits/${head}') return api({ tree: { sha: 'e1' } })
    if (path === 'repos/o/app/git/trees/e1?recursive=1') return api({ tree: [...uses, 'src/tax.ts'].map((path) => ({ path, type: 'blob' })) })
    return [0, 'HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n' + (path.includes('/src/tax.ts?') ? 'export function taxFor() {}\\n' : "import { taxFor } from './tax'\\ntaxFor()\\n")]`, async () => {
    const worker = await mountWorker(main)
    try {
      const where = { ref: head, github: { owner: 'o', repo: 'app', number: 3 }, files: uses }
      const answer = await worker.request('symbols.find', { id: 'u', want: 'usages', where, spot: { path: 'src/tax.ts', line: 1, col: 17, word: 'taxFor' } })
      assert.deepEqual(answer.state === 'found' && [answer.scope, answer.limit, answer.unsure], ['pr', true, 0])
    } finally {
      await worker.deactivate()
    }
  })
})

hostedTest('a hover in a PR without a clone reads 20 files at most, says so until they are enough, and goes on from there', async () => {
  const head = 'a'.repeat(40)
  const uses = Array.from({ length: 30 }, (_, i) => `src/use${i}.ts`)
  await withGh(`const uses = ${JSON.stringify(uses)}, path = args.at(-1)
    if (path === 'repos/o/app/git/commits/${head}') return api({ tree: { sha: 'e1' } })
    if (path === 'repos/o/app/git/trees/e1?recursive=1') return api({ tree: [...uses, 'src/all.ts'].map((path) => ({ path, type: 'blob' })) })
    return [0, 'HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n' + (path.includes('/src/all.ts?') ? uses.map((_, i) => "import { u" + i + " } from './use" + i + "'\\n").join('') + 'export const all = [' + uses.map((_, i) => 'u' + i) + ']\\n' : 'export const u' + /use(\\d+)/.exec(path)[1] + ': number = 1\\n')]`, async () => {
    const worker = await mountWorker(main)
    try {
      const where = { ref: head, github: { owner: 'o', repo: 'app', number: 3 }, files: ['src/all.ts'] }
      const rest = () => worker.request('symbols.find', { id: 't', want: 'type', where, spot: { path: 'src/all.ts', line: 31, col: 14, word: 'all' } })
      assert.deepEqual(await rest(), { state: 'type', signature: 'const all: any[]', docs: '', unsure: true, limit: true, cause: 'fetch' })
      assert.deepEqual(await rest(), { state: 'type', signature: 'const all: number[]', docs: '' })
    } finally {
      await worker.deactivate()
    }
  }, true)
})

hostedTest('hovers in a PR without a clone ask GitHub nothing more once they read 200 files', async () => {
  const head = 'a'.repeat(40)
  const uses = Array.from({ length: 230 }, (_, i) => `src/use${i}.ts`)
  const asked = join(await mkdtemp(join(tmpdir(), 'verdict-asked-')), 'log')
  await withGh(`fs.appendFileSync(${JSON.stringify(asked)}, args.at(-1) + '\\n')
    const uses = ${JSON.stringify(uses)}, path = args.at(-1)
    if (path.startsWith('repos/o/app/compare/')) return api({ merge_base_commit: { sha: '${head}' } })
    if (path === 'repos/o/app/git/commits/${head}') return api({ tree: { sha: 'e1' } })
    if (path === 'repos/o/app/git/trees/e1?recursive=1') return api({ tree: [...uses, 'src/all.ts'].map((path) => ({ path, type: 'blob' })) })
    return [0, 'HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n' + (path.includes('/src/all.ts?') ? uses.map((_, i) => "import { u" + i + " } from './use" + i + "'\\n").join('') + 'export const all = [' + uses.map((_, i) => 'u' + i) + ']\\n' : 'export const u' + /use(\\d+)/.exec(path)[1] + ': number = 1\\n')]`, async () => {
    const worker = await mountWorker(main)
    try {
      // The old side: finding its commit is a request of its own.
      const where = { ref: `${'b'.repeat(40)}...${'c'.repeat(40)}`, github: { owner: 'o', repo: 'app', number: 3 }, files: ['src/all.ts'] }
      const rest = () => worker.request('symbols.find', { id: 't', want: 'type', where, spot: { path: 'src/all.ts', line: 231, col: 14, word: 'all' } })
      const files = async () => (await readFile(asked, 'utf8')).split('\n').filter(Boolean)
      for (let i = 0; i < 10; i++) assert.deepEqual(await rest(), { state: 'type', signature: 'const all: any[]', docs: '', unsure: true, limit: true, cause: 'fetch' })
      const before = await files()
      assert.equal(before.filter((p) => p.includes('/contents/')).length, 200)
      assert.deepEqual(await rest(), { state: 'type', signature: 'const all: any[]', docs: '', unsure: true, limit: true, cause: 'fetch' })
      assert.deepEqual((await files()).slice(before.length), [])
    } finally {
      await worker.deactivate()
      await rm(dirname(asked), { recursive: true, force: true })
    }
  }, true)
})

test('REVIEW.md of a pinned PR comes from the base branch: one GitHub request, also with a clone', async () => {
  const github = { owner: 'o', repo: 'app', baseSha: 'b'.repeat(40), baseRef: 'release/1#x' }
  const found = (text: string) => `return api({ type: 'file', encoding: 'base64', size: ${text.length}, content: Buffer.from('${text}').toString('base64') })`
  const rules = (worker: Awaited<ReturnType<typeof mountWorker>>, about = github) => worker.request('review.rules', { github: about, ask: false })
  const hash = (answer: { hash: string; text?: string } | null) => answer && [answer.text, answer.hash.length]
  await withGh(`if (args.at(-1) !== 'repos/o/app/contents/REVIEW.md?ref=release%2F1%23x' || n > 1) return [1, '', 'unexpected: ' + args.at(-1)]
  ${found('Skim routes.')}`, async () => {
    const worker = await mountWorker(main)
    try {
      assert.deepEqual(hash(await rules(worker)), ['Skim routes.', 64])
      assert.equal(await rules(worker), null, 'a failed read says nothing of the file')
    } finally {
      await worker.deactivate()
    }
  })
  for (const [reply, expected] of [
    [`return [1, 'HTTP/2.0 404 Not Found\\n\\n{"message":"Not Found"}', '']`, { hash: '', rules: [] }],
    [`return [1, 'HTTP/2.0 404 Not Found\\nX-Fake: 1\\n\\n{"message":"No commit found for the ref release/1#x"}', '']`, null],
    [`return api({ type: 'file', encoding: 'none', size: 2000000, content: '' })`, { hash: '', rules: [] }]
  ] as const) await withGh(reply, async () => {
    const worker = await mountWorker(main)
    try {
      assert.deepEqual(await rules(worker), expected)
    } finally {
      await worker.deactivate()
    }
  })
  const { root, git } = await makeRepo()
  try {
    await git('remote', 'add', 'upstream', 'https://github.com/o/app.git')
    await git('checkout', '-q', 'main')
    await writeFile(join(root, 'REVIEW.md'), 'From the clone.')
    await git('add', '.')
    await git('commit', '-q', '-m', 'docs')
    await git('update-ref', 'refs/remotes/upstream/release', 'main')
    const baseSha = (await run(root, ['rev-parse', 'main'])).trim()
    await git('checkout', '-q', 'feature')
    const review = JSON.stringify({ version: 4, id: 't', title: 'T', files: [{ path: 'a.ts', hunks: [] }], findings: [] })
    await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
    await writeFile(join(root, '.orca', 'reviews', `t${REVIEW_EXT}`), review)
    const host = mockHost({ results: { 'workspace.list': { workspaces: [{ id: 'ws', kind: 'worktree', name: 'f', path: root, branch: 'feature', hostId: 'local' }], truncated: false } } })
    await withGh(found('From GitHub.'), async () => {
      const worker = await mountWorker(main, { host })
      try {
        await worker.request('review.bind', { title: 'T', findingIds: [], id: 't', tags: await tagsOf(join(root, '.orca', 'reviews', `t${REVIEW_EXT}`)) })
        const about = { ...github, baseSha, baseRef: 'release' }
        assert.deepEqual(hash(await rules(worker, about)), ['From GitHub.', 64], 'a clone with the PR’s base commit can still be behind')
        await withGh("return [1, '', 'offline']", async () => assert.equal(await rules(worker, about), null, 'its older file does not stand in for the one not read'))
      } finally {
        await worker.deactivate()
      }
    })
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  }
})

test('every declared editor request crosses the frame gate', async () => {
  const requestNames = async (path: string) => {
    const source = await readFile(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
    const requests = source.match(/^  interface PluginRequests \{\n([\s\S]*?)^  \}/m)
    assert.ok(requests, `Missing PluginRequests in ${path}`)
    return [...requests[1]!.matchAll(/^    '([\w.]+)': \{/gm)].map((m) => m[1])
  }
  const editorNames = await requestNames('./protocol.ts')
  const sidebarNames = await requestNames('./sidebar-prs-contract.d.ts')
  const registered = new Map<string, (input: object) => unknown>()
  const worker = await mountWorker({ ...main, default: (host: OrcaWorkerApi) => main.default({
    ...host,
    panels: {
      ...host.panels,
      handle: (name: string, handler: (input: object, context: import('orca/worker').PanelRequestContext) => unknown) => {
        registered.set(name, (input) => handler(input, {
          panel: { id: 'same-host-panel', surface: 'editor', contributionId: 'review' },
          signal: new AbortController().signal
        }))
      }
    } as OrcaWorkerApi['panels']
  }) })
  const { frameRequest } = await import('../editor/pending')
  const old = Object.getOwnPropertyDescriptor(globalThis, 'orca')
  try {
    assert.deepEqual([...registered.keys()].sort(), [...editorNames, ...sidebarNames].sort())
    Object.defineProperty(globalThis, 'orca', { configurable: true, value: { plugin: { request: async (name: string, input: { verdictFrame?: string }) => {
      assert.match(input.verdictFrame ?? '', /^[A-Za-z0-9-]{8,80}$/)
      const handle = registered.get(name)!
      assert.throws(() => handle({}), new RegExp('handoff\\.olderTab'))
      assert.throws(() => handle({ verdictFrame: '/' }), new RegExp('handoff\\.olderTab'))
    } } } })
    for (const name of editorNames) await frameRequest(name as 'delta.snap', {})
  } finally {
    if (old) Object.defineProperty(globalThis, 'orca', old)
    else Reflect.deleteProperty(globalThis, 'orca')
    await worker.deactivate()
  }
})

hostedTest('two editors sharing an Orca panel id keep the self-review question and PR line comment on their own files', async () => {
  const { root, git } = await makeRepo()
  const { root: selfRoot } = await makeRepo()
  const fixture = parseReview(await readFile(fileURLToPath(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url)), 'utf8'))
  assert.ok(fixture.ok)
  const gitHub = { owner: 'o', repo: 'app', number: 3, url: 'https://github.com/o/app/pull/3', headSha: 'a'.repeat(40), baseSha: 'b'.repeat(40) }
  const dir = join(root, '.orca', 'reviews')
  await mkdir(dir, { recursive: true })
  const self = { ...fixture.review, id: 'self-round', title: 'Self-review' }
  const pr = { ...fixture.review, id: 'gh-o-app-3', title: 'Pull request', findings: [], github: gitHub }
  const selfDir = join(selfRoot, '.orca', 'reviews')
  await mkdir(selfDir, { recursive: true })
  const selfFile = join(selfDir, `self${REVIEW_EXT}`)
  const prFile = join(dir, `gh-o-app-3${REVIEW_EXT}`)
  await writeFile(selfFile, serializeReview(self))
  await writeFile(prFile, serializeReview(pr))
  const { headSha, baseSha, url } = gitHub
  const cli = join(selfRoot, 'claude')
  const cliLog = join(selfRoot, 'director-log.jsonl')
  const stub = fileURLToPath(new URL('./fixtures/fake-claude.mjs', import.meta.url))
  await writeFile(cli, `#!/bin/sh\nexec "${process.execPath}" "${stub}" ok 20 "${cliLog}" "$@"\n`, { mode: 0o755 })
  try {
    await withGh(`const { query, variables } = JSON.parse(fs.readFileSync(0, 'utf8'))
if (query.includes('addPullRequestReviewThread')) {
  const { body, path, line, side, pullRequestReviewId } = variables.input
  return body === 'PR comment' && path === 'src/a.ts' && line === 2 && side === 'RIGHT' && pullRequestReviewId === 'DRAFT'
    ? api({ data: { addPullRequestReviewThread: { thread: { id: 'PR-LINE-2', comments: { nodes: [{ id: 'C' }] } } } } })
    : [1, '', 'unexpected thread location']
}
const empty = { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }
return api({ data: { viewer: { login: 'reviewer' }, repository: { pullRequest: {
  id: 'PR', number: 3, title: 'Pull request', body: '', url: '${url}', state: 'OPEN', isDraft: false,
  baseRefOid: '${baseSha}', headRefOid: '${headSha}', reviews: { nodes: [{ id: 'DRAFT', body: '', commit: { oid: '${headSha}' }, comments: { totalCount: 0, nodes: [] } }] },
  reviewThreads: empty, files: empty
} } } })`, async () => {
      const workspace = { id: 'same-workspace', kind: 'worktree', name: 'fixture', path: root, branch: 'feature', hostId: 'local' }
      const host = mockHost({ settings: { directorCliPath: cli, agentRunner: 'claude' }, results: {
        'workspace.list': { workspaces: [workspace, { ...workspace, id: 'self-workspace', path: selfRoot }], truncated: false },
        'workspace.readContext': { workspaceId: 'self-workspace', branch: 'feature', displayName: 'self fixture', terminals: [] },
        'agents.list': { agents: [{ terminalId: 'fixture-terminal', title: 'Claude', agent: 'claude', state: 'done', stateStartedAt: 1 }] },
        'terminal.list': { terminals: [{ id: 'fixture-terminal' }], truncated: false },
        'terminal.focus': { focused: true },
        'terminal.sendText': { accepted: true }
      } })
      const worker = await mountWorker(main, { host })
      try {
        const editor = { panel: 'shared-orca-id' }
        const selfFrame = { verdictFrame: 'self-review-frame' }
        const prFrame = { verdictFrame: 'pull-request-frame' }
        const selfTags = await tagsOf(selfFile)
        const prTags = await tagsOf(prFile)
        const findingId = 'post-not-idempotent'
        assert.equal((await worker.request('review.bind', { ...selfFrame, id: self.id, title: self.title, findingIds: self.findings.map((f) => f.id), tags: selfTags }, editor)).file, selfFile)
        assert.equal((await worker.request('review.bind', { ...prFrame, id: pr.id, title: pr.title, findingIds: [], tags: prTags }, editor)).file, prFile)
        const ask = { ...selfFrame, prompt: 'Why?', terminalId: 'fixture-terminal', review: { tags: selfTags }, findingId, request: { id: 'self-question', kind: 'question' as const, text: 'Why?', at: '2026-12-21T01:52:14Z' } }
        await worker.request('agent.ask', ask, editor)
        assert.match(await readFile(selfFile, 'utf8'), /self-question/)
        assert.equal(await readFile(prFile, 'utf8'), serializeReview(pr))
        // A new iframe can initially get the buffer from before a write by the other frame.
        const reopened = { verdictFrame: 'reopened-self-frame' }
        const bound = await worker.request('review.bind', { ...reopened, id: self.id, title: self.title, findingIds: self.findings.map((f) => f.id), tags: selfTags }, editor)
        assert.equal(bound.file, selfFile)
        assert.equal(bound.diskTag, (await tagsOf(selfFile))[0])
        await assert.rejects(worker.request('review.diskText', { ...reopened, tags: prTags }, editor), (error: unknown) => error instanceof Error && error.message.includes(selfFile))
        const { snap } = await worker.request('delta.snap', prFrame as never, editor)
        await writeFile(join(root, 'src', 'a.ts'), 'one\nTWO\nthree\nfour\nPR only\n')
        const changes = await worker.request('delta.changes', { ...prFrame, snap }, editor)
        assert.deepEqual('files' in changes && changes.files.map((file) => file.path), ['src/a.ts'])
        const selfDirector = await worker.request('director.open', { ...selfFrame, brief: { title: 'Self-review', findings: [] } }, editor)
        assert.match(selfDirector.reason ?? '', /cli\.inCheckout/)
        const director = await worker.request('director.open', { ...prFrame, brief: { title: 'Pull request', findings: [] } }, editor)
        assert.equal(director.available, true, director.reason)
        const trace = await worker.request('cursor.selectionTrace', { ...prFrame, path: 'src/a.ts', side: 'new', line: 2, endLine: 2, ref: 'HEAD' }, editor)
        assert.equal(trace.commits[0]?.sha, (await git('rev-parse', 'HEAD')).trim())
        // A git that fails once (ended at its time limit) is asked again on the next look at the same lines.
        const slow = await mkdtemp(join(tmpdir(), 'slow-git-'))
        const path = process.env.PATH
        await writeFile(join(slow, 'git'), `#!/bin/sh\ncase "$*" in *blame*) [ -e "$0.ran" ] || { : > "$0.ran"; exit 1; };; esac\nPATH='${path}' exec git "$@"\n`, { mode: 0o755 })
        process.env.PATH = `${slow}:${path}`
        try {
          const look = () => worker.request('cursor.selectionTrace', { ...prFrame, path: 'src/a.ts', side: 'new', line: 1, endLine: 1, ref: 'HEAD' }, editor).then((x) => x.commits.length)
          assert.deepEqual([await look(), await look()], [0, 1])
        } finally {
          process.env.PATH = path
          await rm(slow, { recursive: true, force: true })
        }
        await worker.request('director.close', { ...prFrame } as never, editor)
        await assert.rejects(worker.request('review.diskText', { ...prFrame, tags: selfTags }, editor), (error: unknown) => error instanceof Error && error.message.includes(prFile) && !error.message.includes(selfFile))
        assert.ok(worker.posts.some((event) => event.event === 'review.diskChanged' && event.panel === 'test-panel' && (event.payload as { verdictFrame: string }).verdictFrame === prFrame.verdictFrame), JSON.stringify(worker.posts))
        const load = { ...prFrame, github: gitHub }
        const { key, pr: meta } = await worker.request('gh.load', load, editor) as GhLoad
        const comment = {
          ...prFrame, key, id: 'fixture-comment', expectedHead: headSha, diff: { head: headSha, baseSha }, pending: meta.pending ?? null, viewer: meta.viewer,
          mutation: { op: 'thread' as const, path: 'src/a.ts', body: 'PR comment', anchor: { line: 2, side: 'RIGHT' as const } }
        }
        assert.deepEqual(await worker.request('gh.mutate', comment, editor), { pendingId: 'DRAFT', saved: { id: 'PR-LINE-2', comments: [{ id: 'C' }] } })
      } finally {
        await worker.deactivate()
      }
    })
  } finally {
    await Promise.all([root, selfRoot].map((path) => rm(path, { recursive: true, force: true, maxRetries: 5 })))
  }
})

test('an Enterprise Managed User PR (owner with _) opens: its review file is written and reads back', async () => {
  const { root } = await makeRepo()
  await withGh(prApi('jdoe_acme', '1'.repeat(40), '2'.repeat(40)), async () => {
    const opened: string[] = []
    const rel = await openPullRequest({ log: () => {} } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => ({ id: 'w', name: 'w', path: root }), openInEditor: async (_ws, r) => void opened.push(r), tabWs: async () => assert.fail('no tab') }, { owner: 'jdoe_acme', repo: 'app', number: 3 }, root)
    assert.deepEqual(opened, [`.orca/reviews/gh-jdoe_acme-app-3${REVIEW_EXT}`])
    const read = parseReview(await readFile(join(root, rel), 'utf8'))
    assert.equal(read.ok && read.review.github?.owner, 'jdoe_acme')
  })
  await rm(root, { recursive: true, force: true })
})

test('an account change while opening a pull request leaves no kept account', async () => {
  const { root } = await makeRepo()
  const checked = join(root, 'account-checked')
  const ready = join(root, 'workspace-ready')
  const storage = new Map<string, unknown>()
  try {
    await withGh(`if (args[0] === 'config') {
  const user = fs.existsSync(${JSON.stringify(ready)}) ? 'bob' : 'alice'
  fs.writeFileSync(${JSON.stringify(checked)}, '')
  return [0, user]
}
${prApi('o', '1'.repeat(40), '2'.repeat(40))}`, async () => {
      const orca = {
        log: () => {},
        storage: { get: async (key: string) => storage.get(key), set: async (key: string, value: unknown) => void storage.set(key, value) }
      } as unknown as OrcaWorkerApi
      const rel = await openPullRequest(orca, {
        resolveWorkspace: async () => {
          // Leave the workspace pending while the initial account is available.
          await until(() => readFile(checked).then(() => true, () => false), 'account read before workspace', 3000)
          await writeFile(ready, '')
          return { id: 'w', name: 'review', path: root }
        },
        openInEditor: async () => {},
        tabWs: async () => assert.fail('no tab')
      }, { owner: 'o', repo: 'app', number: 3 }, root)
      assert.equal(parseReview(await readFile(join(root, rel), 'utf8')).ok, true)
      assert.equal(await readFile(checked, 'utf8'), '')
      assert.deepEqual(storage.get('prs.kept'), {})
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('refresh reads the pull request with and without a checkout', async () => {
  if (process.platform === 'win32') return
  const { root } = await makeRepo()
  try {
    const [head, base] = await Promise.all([sha(root, 'HEAD'), sha(root, 'main')])
    const bin = join(root, 'bin')
    await mkdir(bin)
    await writeFile(join(bin, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    const handlers: Record<string, (input: object, context: object) => Promise<{ review: { title: string } }>> = {}
    const posted: string[] = []
    let bound = false
    const orca = {
      log: () => {},
      panels: { handle: (name: string, fn: never) => void (handlers[name] = fn), post: (name: string) => void posted.push(name) }
    } as unknown as OrcaWorkerApi
    githubRequests(orca, {
      resolveWorkspace: async () => assert.fail('no focused workspace'),
      openInEditor: async () => {},
      tabWs: async (_panel, tell = true) => {
        if (bound) return { id: 'w', name: 'review', path: root }
        if (tell) orca.panels.post('review.rebind', {})
        throw new Error('no workspace')
      }
    })
    await withGh(prApi('o', head, base), async () => {
      const github = { owner: 'o', repo: 'app', number: 3 }
      const refresh = (checkout?: true) => handlers['gh.fresh']!({ github, checkout }, { panel: { id: 'tab' } })
      assert.equal((await refresh()).review.title, '#3 T')
      assert.deepEqual(posted, [])
      bound = true
      process.env.PATH = `${bin}:${process.env.PATH}`
      assert.equal((await refresh(true)).review.title, '#3 T')
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

const historyAt = (path?: string) => {
  const handlers: Record<string, (i: object, at: object) => Promise<object>> = {}
  historyRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f), post: () => {} } } as unknown as OrcaWorkerApi, async () => path ? { path } : Promise.reject(new Error('no workspace')), new AbortController().signal)
  return (name: string, input: object) => handlers[name]!(input, { panel: { id: 'tab' }, signal: new AbortController().signal })
}

test('without a clone, line history is the last commit of each line, its PR and its diff, all from GitHub', async () => {
  const at = '3'.repeat(40)
  const [first, second] = ['4'.repeat(40), '5'.repeat(40)]
  const pulls = (n: number, mergedAt: string | null) => ({ nodes: [{ number: n, title: `PR ${n}`, url: `https://github.com/o/app/pull/${n}`, mergedAt }] })
  const commit = (oid: string, day: string) => ({ oid, messageHeadline: `commit ${oid[0]}`, authoredDate: `2026-01-${day}T00:00:00Z`, author: { name: 'Ada' } })
  const blame = { data: { repository: { object: { file: { object: { text: 'one\ntwo\nthree\nfour' } }, blame: { ranges: [
    { startingLine: 1, endingLine: 2, commit: commit(first, '01') },
    { startingLine: 3, endingLine: 3, commit: commit(second, '05') },
    { startingLine: 4, endingLine: 4, commit: commit('6'.repeat(40), '09') }
  ] } } } } }
  const [none, merged] = [pulls(8, null), pulls(7, '2026-01-02T00:00:00Z')].map((associatedPullRequests) => ({ associatedPullRequests }))
  await withGh(`if (args.at(-1) === 'graphql') {
  const { query } = JSON.parse(fs.readFileSync(0, 'utf8'))
  if (!query.includes('blame')) return api({ data: { repository: Object.fromEntries([...query.matchAll(/(c\\d+): object\\(oid: "(\\w+)"/g)].map(([, c, oid]) => [c, oid === '${first}' ? ${JSON.stringify(merged)} : ${JSON.stringify(none)}])) } })
  // Whatever lines are asked about later: a file is blamed once.
  if (fs.existsSync(log + 'blamed')) return [1, '', 'asked for the file again']
  fs.writeFileSync(log + 'blamed', '')
  // What GitHub does with both in one request, for a long file.
  return query.includes('associatedPullRequests') ? [1, 'HTTP/2.0 502 Bad Gateway\\n\\n', 'gh: HTTP 502'] : api(${JSON.stringify(blame)})
}
if (args.at(-1) === 'repos/o/app/commits/${first}') return api({ files: [{ filename: 'src/was.ts', patch: '@@ -1 +1,2 @@\\n one\\n+two' }] })
return [1, '', 'unexpected ' + args]`, async () => {
    const handlers: Record<string, (i: object, at: object) => Promise<object>> = {}
    const live: { rows: { sha: string; pull?: object }[] }[] = []
    historyRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f), post: (_: string, x: never) => void live.push(x) } } as unknown as OrcaWorkerApi, () => Promise.reject(new Error('no workspace')), new AbortController().signal)
    const ask = (name: string, input: object) => handlers[name]!({ github: { owner: 'o', repo: 'app' }, path: 'src/a.ts', ...input }, { panel: { id: 'tab' }, signal: new AbortController().signal })
    assert.deepEqual(await ask('history.find', { id: 'h', line: 2, endLine: 3, ref: at }), { older: 'noClone', rows: [
      { sha: second, author: 'Ada', date: '2026-01-05T00:00:00Z', subject: 'commit 5', path: 'src/a.ts', lines: ['three'] },
      { sha: first, author: 'Ada', date: '2026-01-01T00:00:00Z', subject: 'commit 4', path: 'src/a.ts', lines: ['two'], pull: { number: 7, title: 'PR 7', url: 'https://github.com/o/app/pull/7' } }
    ] })
    assert.deepEqual(live.map((x) => x.rows.map((r) => [r.sha, r.pull])), [[[second, undefined], [first, undefined]]], 'the commits show before their PRs are known')
    assert.deepEqual(await ask('history.line', { line: 1, endLine: 2, ref: at }), { row: { sha: first, author: 'Ada', date: '2026-01-01T00:00:00Z', subject: 'commit 4', path: 'src/a.ts', lines: ['one', 'two'], pull: { number: 7, title: 'PR 7', url: 'https://github.com/o/app/pull/7' } } })
    assert.deepEqual(await ask('history.line', { line: 4, endLine: 4, ref: at }), { row: { sha: '6'.repeat(40), author: 'Ada', date: '2026-01-09T00:00:00Z', subject: 'commit 6', path: 'src/a.ts', lines: ['four'] } })
    assert.deepEqual(await ask('history.patch', { sha: first, lines: ['two'] }), { path: 'src/was.ts', on: [2], hunks: [{ header: '@@ -1 +1,2 @@', lines: [{ type: 'ctx', oldNo: 1, newNo: 1, text: 'one' }, { type: 'add', newNo: 2, text: 'two' }] }] })
  })
})

test('without a PR of its own, a review’s line history has the PRs of where its clone comes from, asked for once', async () => {
  const { root, git } = await makeRepo()
  try {
    await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
    const pull = { number: 7, title: 'PR 7', url: 'https://github.com/o/app/pull/7' }
    await withGh(`if (n > 2) return [1, '', 'asked again']
return api({ data: { repository: { c0: { associatedPullRequests: { nodes: [${JSON.stringify({ ...pull, mergedAt: '2026-01-02T00:00:00Z' })}] } } } } })`, async () => {
      const ask = historyAt(root)
      const at = { path: 'src/a.ts', line: 2, endLine: 2, ref: 'feature' }
      assert.deepEqual((await ask('history.find', { id: 'h', ...at }) as { rows: { pull?: object }[] }).rows.map((r) => r.pull), [pull, undefined])
      for (let i = 0; i < 2; i++) assert.deepEqual((await ask('history.line', at) as { row: { pull?: object } }).row.pull, pull)
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a file GitHub could not blame is not asked for again by the next line, but by the history; a PR it did not tell is said to be unknown', async () => {
  const commit = { oid: '4'.repeat(40), messageHeadline: 'first', authoredDate: '2026-01-01T00:00:00Z', author: { name: 'Ada' } }
  const blame = { data: { repository: { object: { file: { object: { text: 'one' } }, blame: { ranges: [{ startingLine: 1, endingLine: 1, commit }] } } } } }
  await withGh(`return n > 1 && fs.readFileSync(0, 'utf8').includes('blame') ? api(${JSON.stringify(blame)}) : [1, '', 'offline ' + n]`, async () => {
    const ask = historyAt()
    const at = { github: { owner: 'o', repo: 'app' }, path: 'src/a.ts', line: 1, endLine: 1, ref: '3'.repeat(40) }
    for (let i = 0; i < 2; i++) await assert.rejects(ask('history.line', at), /offline 1/)
    const row = { sha: commit.oid, author: 'Ada', date: commit.authoredDate, subject: 'first', path: 'src/a.ts', lines: ['one'] }
    assert.deepEqual(await ask('history.find', { id: 'h', ...at }), { older: 'noClone', rows: [row] })
    assert.deepEqual(await ask('history.line', at), { row, late: true })
    assert.deepEqual(await ask('history.line', { ...at, line: 9, endLine: 9 }), {}, 'Orca refuses an answer with undefined in it')
  })
})

test('a review and the tab of its commit ask GitHub once for the same comments, also when the one that asked first is gone', async () => {
  const threads = { data: { repository: { pullRequest: { reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } } } } }
  await withGh(`if (n > 1) return [1, '', 'asked again']
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200)
return api(${JSON.stringify(threads)})`, async () => {
    const handlers: Record<string, (i: object, at: object) => Promise<object>> = {}
    historyRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, () => Promise.reject(new Error('no workspace')), new AbortController().signal)
    const gone = new AbortController()
    const ask = (id: string, signal = new AbortController().signal) => handlers['history.threads']!({ github: { owner: 'o', repo: 'app' }, number: 7, path: 'src/a.ts' }, { panel: { id }, signal })
    const first = ask('review', gone.signal)
    const second = ask('tab')
    setTimeout(() => gone.abort(new Error('left')), 50)
    await assert.rejects(first, /left/)
    assert.deepEqual(await second, { threads: [] })
    assert.deepEqual(await ask('review'), { threads: [] })
  })
})

test('a gh that does not say its account after a read is a failed read, not another account', async () => {
  const { root } = await makeRepo()
  try {
    const handlers: Record<string, (i: object, at: object) => Promise<unknown>> = {}
    const ws = { id: 'w', name: 'w', path: root }
    githubRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => ws, openInEditor: async () => {}, tabWs: async () => ws })
    const github = { owner: 'o', repo: 'app', number: 3, url: 'https://github.com/o/app/pull/3', headSha: '1'.repeat(40), baseSha: '2'.repeat(40) }
    const codes: (string | undefined)[] = []
    for (const [later, viewer] of [["[1, '', 'killed']", 'me'], ["[0, 'other']", 'me'], ["[1, '', 'killed']", 'other']])
      await withGh(`const none = { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }
if (args[0] === 'config') { const again = fs.existsSync(log + 'c'); fs.writeFileSync(log + 'c', ''); return again ? ${later} : [0, 'me'] }
return api(args.includes('graphql') ? { data: { viewer: { login: '${viewer}' }, repository: { pullRequest: { id: 'P', number: 3, url: '${github.url}', title: 'T', state: 'OPEN', isDraft: false, reviewDecision: null, author: null, baseRefOid: '${github.baseSha}', headRefOid: '${github.headSha}', reviews: { nodes: [] }, reviewThreads: none, files: none, comments: none } } } } : [])`, async () => {
        codes.push(await handlers['gh.load']!({ github, mode: 'force' }, { panel: { id: 'tab' } }).then(() => 'read', (e: Error) => /gh\.err\.\w+/.exec(e.message)?.[0] ?? e.message))
      })
    assert.deepEqual(codes, ['gh.err.network', 'gh.err.account', 'gh.err.account'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a GitHub snapshot recognizes its PR branch even when the worktree is ahead', async () => {
  const { root, git } = await makeRepo()
  try {
    const headSha = await sha(root, 'feature')
    const baseSha = await sha(root, 'main')
    const github = { owner: 'o', repo: 'app', number: 3, url: 'https://github.com/o/app/pull/3', headSha, baseSha }
    const handlers: Record<string, (i: object, at: object) => Promise<{ ok: boolean }>> = {}
    const ws = { id: 'w', name: 'w', path: root }
    githubRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => ws, openInEditor: async () => {}, tabWs: async () => ws })
    await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
    await git('config', 'branch.feature.remote', 'origin')
    await git('config', 'branch.feature.merge', 'refs/pull/3/head')
    await git('commit', '--allow-empty', '-m', 'local commit')
    await withGh(`if (args[0] === 'pr') return [0, JSON.stringify(args[1] === 'view' ? { url: '${github.url}', state: 'OPEN' } : [])]
return api({ full_name: 'o/app' })`, async () => {
      const load = () => handlers['gh.checkout']!({ github }, { panel: { id: 'tab' } })
      await git('switch', 'main')
      assert.equal((await load()).ok, false)
      await git('switch', 'feature')
      assert.equal((await load()).ok, true)
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("a PR typed in another case is the same PR: its earlier file is opened again with the person's notes, and a new one has GitHub's casing", async () => {
  const { root } = await makeRepo()
  const open = (owner: string, repo: string) => openPullRequest({ log: () => {} } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => ({ id: 'w', name: 'w', path: root }), openInEditor: async () => {}, tabWs: async () => assert.fail('no tab') }, { owner, repo, number: 3 }, root)
  await withGh(prApi('Owner', '1'.repeat(40), '2'.repeat(40)), async () => {
    // GitHub's own casing is Owner/app; an earlier build named the file as it was typed then.
    assert.equal(await open('owner', 'APP'), `.orca/reviews/gh-Owner-app-3${REVIEW_EXT}`)
    const text = JSON.parse(await readFile(join(root, `.orca/reviews/gh-Owner-app-3${REVIEW_EXT}`), 'utf8'))
    await rm(join(root, `.orca/reviews/gh-Owner-app-3${REVIEW_EXT}`))
    await writeFile(join(root, `.orca/reviews/gh-OWNER-App-3${REVIEW_EXT}`), JSON.stringify({ ...text, id: 'gh-OWNER-App-3', notes: [{ id: 'n', file: 'src/a.ts', line: 2, text: 'mine', at: 't' }] }))
    for (const [owner, repo] of [['owner', 'app'], ['Owner', 'app']]) assert.equal(await open(owner!, repo!), `.orca/reviews/gh-OWNER-App-3${REVIEW_EXT}`)
    const read = parseReview(await readFile(join(root, `.orca/reviews/gh-OWNER-App-3${REVIEW_EXT}`), 'utf8'))
    assert.deepEqual(read.ok && [read.review.id, read.review.notes.map((n) => n.text)], ['gh-OWNER-App-3', ['mine']])
  })
  await rm(root, { recursive: true, force: true })
})

test('opening a new PR head keeps a round with only a saved selection explanation', async () => {
  const { root } = await makeRepo()
  const open = () => openPullRequest({ log: () => {} } as unknown as OrcaWorkerApi, {
    resolveWorkspace: async () => ({ id: 'w', name: 'w', path: root }),
    openInEditor: async () => {}, tabWs: async () => assert.fail('no tab')
  }, { owner: 'o', repo: 'app', number: 3 }, root)
  const head = '1'.repeat(40)
  const base = '2'.repeat(40)
  try {
    await withGh(prApi('o', head, base), async () => {
      const file = join(root, await open())
      const r = JSON.parse(await readFile(file, 'utf8'))
      r.selectionExplanations = [{ id: 'sel', path: 'src/a.ts', side: 'new', line: 2, endLine: 2, col: 1, endCol: 4,
        head, code: 'two', summary: 'Adds two', text: 'Adds two to the file.' }]
      await writeFile(file, JSON.stringify(r))
    })
    await withGh(prApi('o', '3'.repeat(40), base), async () => {
      assert.equal(await open(), `.orca/reviews/gh-o-app-3-3333333${REVIEW_EXT}`)
    })
    const original = parseReview(await readFile(join(root, `.orca/reviews/gh-o-app-3${REVIEW_EXT}`), 'utf8'))
    assert.equal(original.ok && original.review.selectionExplanations?.[0]?.text, 'Adds two to the file.')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

for (const change of ['title', 'head', 'other PR', 'focus'] as const) {
  test(`sidebar reopens a PR after a change to its ${change}`, async () => {
    const { root, git } = await makeRepo()
    const { root: other } = await makeRepo()
    const head = '1'.repeat(40), base = '2'.repeat(40), next = '3'.repeat(40)
    const note = { id: 'keep', file: 'src/a.ts', line: 1, text: 'Keep my note', at: '2026-12-21T10:00:00Z' }
    const workspace = { id: 'original', projectId: 'app', kind: 'worktree', name: 'App', path: root, branch: 'main', hostId: 'local' }
    const host = mockHost({ results: {
      'workspace.open': { opened: true }, 'editor.open': { opened: true },
      'project.list': { projects: [{ ...workspace, id: 'app', kind: 'git' }], truncated: false },
      'workspace.list': { workspaces: [workspace, { ...workspace, id: 'other', path: other }], truncated: false },
      'workspace.readContext': { workspaceId: workspace.id, displayName: workspace.name, branch: 'main', terminals: [] }
    } })
    const fixture = (sha: string, title: string) => `if (args[1] !== '--hostname' || args[2] !== 'github.com') throw new Error('expected github.com')
if (args.at(-1) === 'graphql') return api({ data: { viewer: { login: 'dev' } } })
${prApi('o', sha, base).replace("title: 'T'", 'title: ' + JSON.stringify(title))}`
    try {
      await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
      const worker = await mountWorker(main, { host })
      try {
        const input = { account: 'dev', key: 'o/app', number: 3 }
        const open = async (sha: string, title: string) => {
          await withGh(fixture(sha, title), async () => {
            assert.deepEqual(await worker.request('prs.open', input), { ok: true, value: 'o/app#3' })
          })
          const opened = host.callsOf('editor.open').at(-1)
          assert.ok(opened && typeof opened === 'object' && 'path' in opened && typeof opened.path === 'string')
          assert.deepEqual(opened, { workspaceId: workspace.id, path: opened.path })
          return join(root, opened.path)
        }
        const first = await open(head, 'T')
        const initial = parseReview(await readFile(first, 'utf8'))
        assert.ok(initial.ok && initial.review.github)
        const saved = serializeReview({ ...initial.review, notes: [note], ...(change === 'other PR' ? {
          github: { ...initial.review.github, number: 4, url: 'https://github.com/o/app/pull/4' }
        } : {}) })
        await writeFile(first, saved)
        if (change === 'focus') {
          host.respond('workspace.readContext', { workspaceId: 'other', displayName: workspace.name, branch: 'main', terminals: [] })
        }
        const second = await open(change === 'head' ? next : head, 'Renamed on GitHub')
        const latest = parseReview(await readFile(second, 'utf8'))
        assert.ok(latest.ok)
        assert.equal(latest.review.github?.number, 3)
        assert.equal(latest.review.github?.headSha, change === 'head' ? next : head)
        assert.equal(latest.review.title, '#3 Renamed on GitHub')
        if (change === 'head' || change === 'other PR') {
          assert.notEqual(second, first)
          assert.equal(await readFile(first, 'utf8'), saved)
        } else {
          assert.equal(second, first)
          assert.deepEqual(latest.review.notes, [note])
        }
      } finally {
        await worker.deactivate()
      }
    } finally {
      await Promise.all([root, other].map(path => rm(path, { recursive: true, force: true })))
    }
  })
}

hostedTest('새로고침 of a checkout review brings the PR head into its clone before the review is pinned to it, and refuses when it cannot', async () => {
  const origin = await makeRepo()
  const clone = await mkdtemp(join(tmpdir(), 'clone-'))
  await run(clone, ['clone', '-q', '--no-local', '--single-branch', '-b', 'main', origin.root, '.'])
  await origin.git('update-ref', 'refs/pull/3/head', 'feature')
  const head = await sha(origin.root, 'feature')
  // Every SSH remote would answer with this repo, whatever its host; the hosts asked are kept.
  const asked = join(clone, 'asked')
  await writeFile(join(clone, 'ssh.sh'), `#!/bin/sh\n[ "$1" = -G ] && exit 1\necho "$*" >> '${asked}'\nexec git upload-pack '${origin.root}'\n`, { mode: 0o755 })
  await run(clone, ['config', 'core.sshCommand', join(clone, 'ssh.sh')])
  await run(clone, ['remote', 'set-url', 'origin', 'git@github.com:o/app.git'])
  type Fresh = (i: { github: object; checkout?: true }, at: { panel: { id: string } }) => Promise<{ review: { github: { headSha: string } } }>
  const handlers: Record<string, Fresh> = {}
  githubRequests({ log: () => {}, panels: { handle: (n: string, f: Fresh) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => assert.fail('not the focused workspace'), openInEditor: async () => {}, tabWs: async () => ({ id: 'w', name: 'w', path: clone }) })
  const github = { owner: 'o', repo: 'app', number: 3 }
  const has = (c: string) => run(clone, ['cat-file', '-e', `${c}^{commit}`]).then(() => true, () => false)
  await withGh(prApi('o', head, await sha(origin.root, 'main')), async () => {
    assert.equal(await has(head), false)
    assert.equal((await handlers['gh.fresh']!({ github, checkout: true }, { panel: { id: 'tab' } })).review.github.headSha, head)
    assert.equal(await has(head), true)
  })
  await withGh(prApi('o', 'd'.repeat(40), await sha(origin.root, 'main')), async () => {
    await assert.rejects(handlers['gh.fresh']!({ github, checkout: true }, { panel: { id: 'tab' } }))
    await handlers['gh.fresh']!({ github }, { panel: { id: 'tab' } }) // a PR opened by URL reads no clone
  })
  // The PR's repo is a remote whose URL does not say so (an SSH host alias); origin, the person's fork, has no such PR.
  const pushed = await sha(origin.root, 'feature')
  await run(clone, ['update-ref', '-d', 'refs/verdict/pull/origin/3/head'])
  await run(clone, ['remote', 'rename', 'origin', 'upstream'])
  await run(clone, ['remote', 'set-url', 'upstream', 'git@gh-work:o/app.git'])
  // Never asked for this PR, though each would answer: a fork, another repo, another host by its name or an alias, a file.
  const others = { origin: 'git@github.com:me/app.git', another: 'git@github.com:x/app.git', mirror: 'ssh://git@git.corp.example/o/app.git', work: 'git@corp:o/app.git', disk: `file://${origin.root}` }
  for (const [name, url] of Object.entries(others)) await run(clone, ['remote', 'add', name, url])
  const push = async (message: string) => {
    await origin.git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', message)
    await origin.git('update-ref', 'refs/pull/3/head', 'feature')
    return sha(origin.root, 'feature')
  }
  const next = await push('next')
  await withGh(prApi('o', next, await sha(origin.root, 'main')), async () => {
    assert.equal((await handlers['gh.fresh']!({ github, checkout: true }, { panel: { id: 'tab' } })).review.github.headSha, next)
    assert.equal(await has(next), true)
  })
  const fetched = async () => (await run(clone, ['for-each-ref', '--format=%(refname)', 'refs/verdict/pull'])).trim().split('\n')
  assert.deepEqual(await fetched(), ['refs/verdict/pull/upstream/3/head'])
  // No remote is known to be the PR's repo: an alias ssh knows nothing of may be, the others are known not to be.
  await run(clone, ['remote', 'set-url', 'upstream', 'git@mystery:o/app.git'])
  const third = await push('third')
  await writeFile(asked, '')
  await withGh(prApi('o', third, await sha(origin.root, 'main')), async () => void (await handlers['gh.fresh']!({ github, checkout: true }, { panel: { id: 'tab' } })))
  assert.deepEqual((await readFile(asked, 'utf8')).match(/git@\S+/g), ['git@mystery'])
  // One ssh did not answer for in time is not such an alias, and the refusal names it.
  await run(clone, ['remote', 'set-url', 'upstream', 'git@stuck:o/app.git'])
  const late = await push('late')
  await writeFile(asked, '')
  await withGh(prApi('o', late, await sha(origin.root, 'main')), async () => void (await assert.rejects(handlers['gh.fresh']!({ github, checkout: true }, { panel: { id: 'tab' } }), /in time.*upstream/)))
  assert.deepEqual([await readFile(asked, 'utf8'), await has(late)], ['', false])
  await run(clone, ['remote', 'remove', 'upstream'])
  const unseen = await push('unseen')
  await writeFile(asked, '')
  await withGh(prApi('o', unseen, await sha(origin.root, 'main')), async () => void (await assert.rejects(handlers['gh.fresh']!({ github, checkout: true }, { panel: { id: 'tab' } }))))
  assert.deepEqual([await readFile(asked, 'utf8'), await has(unseen)], ['', false])
  // A repo that is the PR's under its old name is.
  const last = await push('last')
  await withGh(`if (args.at(-1) === 'repos/x/app') return api({ full_name: 'O/app' })\n${prApi('o', last, await sha(origin.root, 'main'))}`, async () => {
    await handlers['gh.fresh']!({ github, checkout: true }, { panel: { id: 'tab' } })
    assert.equal(await sha(clone, 'refs/verdict/pull/another/3/head'), last)
  })
  // gh.lines: a file's own diff between two commits, from the clone; what it cannot read is left out.
  await withGh(`return [1, 'HTTP/2.0 404 Not Found\\nX-Fake: 1\\n\\n{}']`, async () => {
    const at = (c: string, path: string) => ({ sha: c, path })
    const main = await sha(origin.root, 'main')
    const asks = { 'head:src/a.ts': { from: at(main, 'src/a.ts'), to: at(pushed, 'src/a.ts') }, 'head:gone.ts': { from: at(main, 'gone.ts'), to: at(pushed, 'gone.ts') } }
    const { maps } = (await (handlers['gh.lines'] as unknown as (i: object, at: object) => Promise<{ maps: Record<string, { hunks: { header: string }[] }> }>)({ github, checkout: true, asks }, { panel: { id: 'tab' } }))
    assert.deepEqual(Object.entries(maps).map(([k, f]) => [k, f.hunks.map((h) => h.header)]), [['head:src/a.ts', ['@@ -1,3 +1,4 @@']]])
  })
  for (const d of [origin.root, clone]) await rm(d, { recursive: true, force: true })
})

test('a refresh that joins a fetch from before the push gets the new head, and one remote’s failure does not hide that another still brings data', async () => {
  const origin = await makeRepo()
  await origin.git('update-ref', 'refs/pull/3/head', 'feature')
  const [clone, stale] = [await mkdtemp(join(tmpdir(), 'clone-')), await mkdtemp(join(tmpdir(), 'stale-'))]
  await run(clone, ['clone', '-q', '--no-local', '--single-branch', '-b', 'main', origin.root, '.'])
  await run(stale, ['clone', '-q', '--mirror', origin.root, '.'])
  // The first answer of o/app waits and is from before the push; none/app has no answer, and slow/app waits.
  const go = join(clone, 'go')
  const wait = `while [ ! -e '${go}' ]; do sleep 0.05; done`
  await writeFile(join(clone, 'ssh.sh'), `#!/bin/sh\n[ "$1" = -G ] && exit 1\ncase "$*" in *slow/app*) ${wait}; exit 1;; *none/app*) exit 1;; esac\nif mkdir '${clone}/first' 2>/dev/null; then ${wait}; exec git upload-pack '${stale}'; fi\nexec git upload-pack '${origin.root}'\n`, { mode: 0o755 })
  await run(clone, ['config', 'core.sshCommand', join(clone, 'ssh.sh')])
  await run(clone, ['remote', 'set-url', 'origin', 'git@github.com:o/app.git'])
  type Fresh = (i: { github: object; checkout?: true }, at: { panel: { id: string } }) => Promise<{ review: { github: { headSha: string } } }>
  const handlers: Record<string, Fresh> = {}
  githubRequests({ log: () => {}, panels: { handle: (n: string, f: Fresh) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => assert.fail('not the focused workspace'), openInEditor: async () => {}, tabWs: async () => ({ id: 'w', name: 'w', path: clone }) })
  const refresh = () => ends(handlers['gh.fresh']!({ github: { owner: 'o', repo: 'app', number: 3 }, checkout: true }, { panel: { id: 'tab' } }))
  const [real, now] = [setTimeout, Date.now]
  let waiting = 0 // for a fetch, by the time a press waits for one
  globalThis.setTimeout = ((f: () => void, ms?: number) => (ms! > 95_000 && ms! <= 100_000 && waiting++, real(f, ms))) as typeof setTimeout
  try {
    const before = gitFetch(clone, ['--no-tags', 'origin', pullSpec('origin', 3)])
    await origin.git('commit', '-q', '--allow-empty', '-m', 'pushed meanwhile')
    await origin.git('update-ref', 'refs/pull/3/head', 'feature')
    const [head, base] = [await sha(origin.root, 'feature'), await sha(origin.root, 'main')]
    await withGh(prApi('o', head, base), async () => {
      const joined = refresh()
      await until(() => waiting === 2, 'the refresh waits for that fetch')
      await writeFile(go, '')
      assert.equal((await joined).review.github.headSha, head)
      await before
    })
    await rm(go)
    await run(clone, ['remote', 'set-url', 'origin', 'git@github.com:none/app.git'])
    await run(clone, ['remote', 'add', 'second', 'git@github.com:slow/app.git'])
    await withGh(`if (/^repos\\/(none|slow)\\/app$/.test(args.at(-1))) return api({ full_name: 'o/app' })\n${prApi('o', 'd'.repeat(40), base)}`, async () => {
      const pressed = refresh()
      Date.now = () => now() + 99_000
      await assert.rejects(pressed, /gh\.fetching/).finally(() => writeFile(go, ''))
    })
  } finally {
    globalThis.setTimeout = real
    Date.now = now
    await writeFile(go, '')
    for (const d of [origin.root, clone, stale]) await rm(d, { recursive: true, force: true })
  }
})

test("a review's checks are its own branch's PR's, with the commit they ran on", async () => {
  const { root, git } = await makeRepo()
  await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
  await git('branch', '2024', 'main') // gh would read it as PR #2024
  await git('branch', 'pr-12', 'main')
  await git('config', 'branch.pr-12.remote', 'origin')
  await git('config', 'branch.pr-12.merge', 'refs/pull/12/head')
  // The head moves from a1 to b2 while the first checks are read.
  await withGh(`const at = args[args.indexOf('checks') + 1]
if (args[1] === 'list') return [0, JSON.stringify(args[3] === '2024' ? [{ url: 'https://github.com/o/app/pull/7', state: 'OPEN', isCrossRepository: false }] : [])]
if (args[1] === 'view' && args.includes('headRefOid')) return [0, n < 4 ? 'a1' : 'b2']
if (args[1] === 'view') return [0, JSON.stringify({ url: 'https://github.com/o/app/pull/' + args[2] })]
if (args[1] !== 'checks') return api({ full_name: 'o/app' })
return [0, JSON.stringify([{ name: 'ci of ' + at, bucket: n < 4 ? 'pass' : 'fail' }])]`, async () => {
    assert.deepEqual(await ghPrChecks(root, '2024'), { available: true, json: '[{"name":"ci of 7","bucket":"fail"}]', sha: 'b2' })
    assert.deepEqual(await ghPrChecks(root, '2024', undefined, { owner: 'o', repo: 'app', number: 5 }), { available: false, reason: 'noPr' })
    assert.deepEqual(await ghPrChecks(root, 'pr-12'), { available: true, json: '[{"name":"ci of 12","bucket":"fail"}]', sha: 'b2' })
    assert.deepEqual(await ghPrChecks(root, 'feature', { owner: 'o', repo: 'app', number: 5 }), { available: true, json: '[{"name":"ci of 5","bucket":"fail"}]', sha: 'b2' })
  })
  await rm(root, { recursive: true, force: true })
})

test('a question about a PR goes to its own worktree, not to a pr-12 branch of something else', async () => {
  const repos = await Promise.all([makeRepo(), makeRepo()])
  for (const r of repos) await r.git('remote', 'add', 'origin', 'git@github.com:o/app.git')
  await repos[0]!.git('switch', '-q', '-c', 'pr-12')
  await repos[1]!.git('switch', '-q', '-c', 'fix/timeout')
  const [byHand, real] = repos.map((r) => r.root) as [string, string]
  const workspaces = [{ id: 'hand', name: 'hand', path: byHand, branch: 'refs/heads/pr-12', hostId: 'local' }, { id: 'real', name: 'real', path: real, branch: 'refs/heads/fix/timeout', hostId: 'local' }]
  const orca = { host: { call: async () => ({ workspaces }) } } as unknown as OrcaWorkerApi
  await withGh(`if (args[0] === 'api') return api({ full_name: 'o/app' })
return [0, JSON.stringify(args.join(' ').includes('--repo o/app') && args[3] === 'fix/timeout' ? [{ url: 'https://github.com/O/app/pull/12', state: 'OPEN', isCrossRepository: false }] : [])]`, async () => {
    assert.equal((await workspaceForPr(orca, 'o/app', 'fix/timeout', 12))?.id, 'real')
  })
  // Only the checkout just found to be another PR's is left: none, rather than that one.
  await withGh(`if (args[0] === 'api') return api({ full_name: 'o/app' })
return [0, '[]']`, async () => {
    assert.equal((await workspaceForPr(orca, 'o/app', 'fix/timeout', 12))?.id, undefined)
    assert.equal((await workspaceForPr(orca, 'o/app', 'elsewhere', 12))?.id, undefined)
  })
  // Another remote of it that could not be read may have the PR: not ruled out.
  await repos[1]!.git('remote', 'add', 'locked', 'https://github.com/locked/app.git')
  for (const [k, v] of [['remote', 'origin'], ['merge', 'refs/heads/fix/timeout']]) await repos[1]!.git('config', `branch.fix/timeout.${k}`, v!)
  await withGh(`if (args.join(' ').includes('locked/app')) return [1, '', 'Resource protected by organization SAML enforcement']
if (args[0] === 'api') return api({ full_name: 'o/app' })
return [0, JSON.stringify(args[3] === 'fix/timeout' ? [{ url: 'https://github.com/o/app/pull/9', state: 'OPEN', isCrossRepository: false }] : [])]`, async () => assert.equal((await workspaceForPr(orca, 'o/app', 'fix/timeout', 12))?.id, 'real'))
  // Nor taken before one that is surely its checkout.
  await repos[0]!.git('remote', 'add', 'locked', 'https://github.com/locked/app.git')
  for (const [k, v] of [['remote', 'origin'], ['merge', 'refs/heads/pr-12']]) await repos[0]!.git('config', `branch.pr-12.${k}`, v!)
  await repos[1]!.git('remote', 'remove', 'locked')
  await withGh(`if (args.join(' ').includes('locked/app')) return [1, '', 'Resource protected by organization SAML enforcement']
if (args[0] === 'api') return api({ full_name: 'o/app' })
return [0, JSON.stringify([{ url: 'https://github.com/o/app/pull/' + (args[3] === 'pr-12' ? 9 : 12), state: 'OPEN', isCrossRepository: false }])]`, async () => assert.equal((await workspaceForPr(orca, 'o/app', 'fix/timeout', 12))?.id, 'real'))
  // gh that says nothing about it: the branch name stands.
  await withGh(`return [4, '', 'gh auth login']`, async () => assert.equal((await workspaceForPr(orca, 'o/app', 'fix/timeout', 12))?.id, 'hand'))
  for (const d of [byHand, real]) await rm(d, { recursive: true, force: true })
})

test("a branch's PR is the one its own remote's repo has, never one of another repo with the same name, number or commit", async () => {
  const { root, git } = await makeRepo()
  // origin, gh's default here, is the person's fork; every branch name below is in both repos, at the same commit.
  const urls = { origin: 'git@github.com:me/app.git', upstream: 'https://github.com/o/app.git', 'team/fork': 'git@WorkGit:team/app.git', corp: 'https://git.corp.example/o/app.git', alias: 'git@corp:o/app.git' }
  for (const [name, url] of Object.entries(urls)) await git('remote', 'add', name, url)
  for (const r of ['origin/fix', 'upstream/fix', 'team/fork/fix', 'corp/fix', 'alias/fix', 'upstream/mine', 'origin/fix\u00a0']) await git('update-ref', `refs/remotes/${r}`, 'main')
  await git('symbolic-ref', 'refs/remotes/upstream/HEAD', 'refs/remotes/upstream/main')
  const on = async (branch: string, config: Record<string, string>) => {
    await git('branch', branch, 'main')
    for (const [k, v] of Object.entries(config)) await git('config', `branch.${branch}.${k}`, v)
  }
  await on('theirs', { remote: 'git@github.com:team/app.git', merge: 'refs/heads/fix' }) // as gh pr checkout writes a fork's
  await on('pr-12', { remote: 'upstream', merge: 'refs/pull/12/head' })
  await on('pr-1', { remote: 'corp', merge: 'refs/pull/12/head' })
  await on('fix', { remote: 'origin', merge: 'refs/heads/fix' })
  await on('fix\u00a0', { remote: 'origin', merge: 'refs/heads/fix\u00a0' })
  await git('update-ref', 'refs/remotes/upstream/develop', 'main')
  await on('started', { remote: 'upstream', merge: 'refs/heads/develop' }) // a branch that heads a PR itself
  await on('inside', { remote: 'corp', merge: 'refs/heads/fix' })
  await on('topic', { remote: 'upstream', merge: 'refs/heads/main' }) // started from main, not pushed
  const pr = (repo: string, n: number, head: string, cross = false) => ({ url: `https://github.com/${repo}/pull/${n}`, state: 'OPEN', isCrossRepository: cross, headRepositoryOwner: { login: head.split('/')[0] }, headRepository: { name: 'app' } })
  const lists = { 'o/app fix': [pr('o/app', 30, 'stranger/app', true), pr('o/app', 16, 'team/app', true), pr('o/app', 9, 'o/app')], 'me/app fix': [pr('me/app', 4, 'me/app')], 'o/app main': [pr('o/app', 2, 'o/app')], 'o/app develop': [pr('o/app', 8, 'o/app')] }
  const views = { 'o/app 12': pr('o/app', 12, 'o/app'), 'me/app 12': pr('me/app', 12, 'me/app') }
  await withGh(`const repo = args[args.indexOf('--repo') + 1]
if (args[0] === 'api') return api({ full_name: args.at(-1).replace('repos/', '') })
if (args[1] === 'view') { const p = ${JSON.stringify(views)}[repo + ' ' + args[2]]; return p ? [0, JSON.stringify(p)] : [1, '', 'GraphQL: Could not resolve to a PullRequest'] }
return [0, JSON.stringify(${JSON.stringify(lists)}[repo + ' ' + args[3]] ?? [])]`, async () => {
    const is = (x: { owner: string; repo: string; number: number }) => `${x.owner}/${x.repo}#${x.number}`
    const of = (head?: string) => prOfHead(root, head).then(is, (e: { code: string }) => e.code)
    assert.deepEqual([await of('origin/fix'), await of('upstream/fix'), await of('team/fork/fix'), await of('theirs'), await of('upstream/mine')], ['me/app#4', 'o/app#9', 'o/app#16', 'o/app#16', 'noPr'])
    assert.deepEqual([await of('pr-12'), await of('fix'), await of('topic')], ['o/app#12', 'me/app#4', 'noPr'])
    assert.deepEqual([await of('corp/fix'), await of('alias/fix'), await of('inside'), await of('pr-1')], ['noPr', 'noPr', 'noPr', 'noPr'], "another host's repo is none of GitHub's")
    assert.deepEqual([await of('fix\u00a0'), await of('origin/fix\u00a0'), await of('@'), await of('@{-1}')], ['noPr', 'noPr', 'noPr', 'noPr'])
    // The checked-out branch is asked the same way, also by the open after a worktree is made.
    for (const [branch, expected, now] of [['pr-12', 'o/app#12'], ['fix', 'me/app#4'], ['inside', undefined], ['theirs', 'o/app#16'], ['started', undefined, 'whichPr']] as const) {
      await git('switch', '-q', branch)
      assert.equal(await of(), now ?? expected ?? 'noPr', branch)
      const opened: string[] = []
      await openCreatedPr({ settings: { get: async () => true } } as unknown as OrcaWorkerApi, {} as never, { workspaceId: branch, kind: 'worktree', path: root, branch }, new Set(), undefined, async (r) => (opened.push(is(r)), 'rel'), async (which) => (opened.push(...whichPrs(which).map((x) => `? ${is(x)}`)), 'form'))
      assert.deepEqual(opened, now ? ['? o/app#8'] : expected ? [expected] : [], branch)
    }
  })
  await rm(root, { recursive: true, force: true })
})

test('where a branch may have more than one PR, every lookup says which fit and takes only the one the person picks; a renamed branch keeps its own', async () => {
  const { root, git } = await makeRepo()
  for (const [name, url] of [['origin', 'https://github.com/me/old.git'], ['upstream', 'https://github.com/o/app.git']]) await git('remote', 'add', name!, url!)
  for (const r of ['origin/fix', 'upstream/fix', 'upstream/solo', 'upstream/develop', 'origin/inside']) await git('update-ref', `refs/remotes/${r}`, 'main')
  const on = async (branch: string, remote: string, merge: string) => {
    await git('branch', branch, 'main')
    await git('config', `branch.${branch}.remote`, remote)
    await git('config', `branch.${branch}.merge`, `refs/heads/${merge}`)
  }
  await on('fix', 'upstream', 'fix')
  await on('solo', 'upstream', 'solo')
  await on('develop', 'upstream', 'develop')
  await git('branch', '-m', 'develop', 'renamed') // git moves its config along
  await on('started', 'upstream', 'develop')
  await on('inside', 'origin', 'inside')
  await git('config', 'remote.pushDefault', 'origin')
  // origin was me/old and is me/new now, a fork of o/app.
  const pr = (repo: string, n: number, head: string, state = 'OPEN') => ({ url: `https://github.com/${repo}/pull/${n}`, state, isCrossRepository: head !== repo, headRepositoryOwner: { login: head.split('/')[0] }, headRepository: { name: head.split('/')[1] } })
  const lists = { 'o/app fix': [pr('o/app', 9, 'o/app')], 'me/new fix': [pr('me/new', 4, 'me/new')], 'me/old fix': [pr('me/new', 4, 'me/new')], 'o/app solo': [pr('o/app', 5, 'o/app')], 'o/app develop': [pr('o/app', 8, 'o/app')], 'o/app inside': [pr('o/app', 7, 'me/new')], 'me/new inside': [pr('me/new', 3, 'me/new')], 'me/old inside': [pr('me/new', 3, 'me/new')] }
  await withGh(`const repo = args[args.indexOf('--repo') + 1]
if (args[0] === 'api') return api(args.at(-1) === 'repos/me/old' ? { full_name: 'me/new', parent: { full_name: 'o/app' } } : { full_name: args.at(-1).replace('repos/', '') })
return [0, JSON.stringify(${JSON.stringify(lists)}[repo + ' ' + args[3]] ?? [])]`, async () => {
    const is = (x: { owner: string; repo: string; number: number }) => `${x.owner}/${x.repo}#${x.number}`
    const told = (e: { code: string; extra: { prs?: Parameters<typeof is>[0][] } }) => [e.code, ...(e.extra.prs ?? []).map(is)].join(' ')
    const of = (head: string, o: object = {}) => prOfHead(root, head, o).then(is, told)
    // It follows upstream/fix and is pushed to origin/fix: a PR of each.
    assert.equal(await of('fix'), 'whichPr o/app#9 me/new#4')
    assert.equal(await of('solo'), 'o/app#5')
    // The renamed fork's branch: a PR to the parent, and one inside the fork.
    assert.equal(await of('inside'), 'whichPr o/app#7 me/new#3')
    // Renamed here, git knows which it was; only started there, the person tells.
    assert.equal(await of('renamed'), 'o/app#8')
    assert.equal(await of('started'), 'whichPr o/app#8')
    const auto = async (branch: string) => {
      const opened: string[] = []
      await openCreatedPr({ settings: { get: async () => true } } as unknown as OrcaWorkerApi, {} as never, { workspaceId: branch, kind: 'worktree', path: root, branch }, new Set(), undefined, async (r) => (opened.push(is(r)), 'rel'), async (which) => (opened.push(...whichPrs(which).map((x) => `? ${is(x)}`)), 'form'))
      return opened
    }
    assert.deepEqual([await auto('renamed'), await auto('started'), await auto('fix')], [['o/app#8'], ['? o/app#8'], ['? o/app#9', '? me/new#4']])
    await git('switch', '-q', 'fix')
    assert.equal(await branchPrOf(root).then(() => 'found', told), 'whichPr o/app#9 me/new#4')
    // One that does not fit is not taken; one that does is, and stays picked for the next lookups.
    const about = { owner: 'O', repo: 'App', number: 9 }
    assert.deepEqual([await of('fix', { pick: { owner: 'x', repo: 'y', number: 1 } }), await of('fix', { about }), await of('fix')], ['whichPr o/app#9 me/new#4', 'o/app#9', 'whichPr o/app#9 me/new#4'])
    assert.deepEqual([await of('fix', { pick: { owner: 'me', repo: 'new', number: 4 } }), await of('fix'), is((await branchPrOf(root))!)], ['me/new#4', 'me/new#4', 'me/new#4'])
  })
  // The place it is pushed to cannot be read: the PR of the other is not known to be the only one.
  await withGh(`if (args.at(-1).startsWith('repos/me/')) return [1, '', 'Resource protected by organization SAML enforcement']
if (args[0] === 'api') return api({ full_name: 'o/app' })
return [0, JSON.stringify(args[args.indexOf('--repo') + 1] === 'o/app' ? ${JSON.stringify([pr('o/app', 5, 'o/app')])} : [])]`, async () => {
    assert.equal(await prOfHead(root, 'solo').then(() => 'taken', (e: { code: string }) => e.code), 'whichPr')
  })
  await rm(root, { recursive: true, force: true })
})

test('one PR found while another repo it may be in cannot be read is named, not taken; with none found it is a failure, not no PR', async () => {
  const { root, git } = await makeRepo()
  for (const [name, url] of [['origin', 'https://github.com/o/app.git'], ['old', 'https://github.com/locked/app.git']]) await git('remote', 'add', name!, url!)
  for (const b of ['fix', 'none']) await git('update-ref', `refs/remotes/origin/${b}`, 'main')
  for (const [error, code] of [['HTTP 403: Forbidden', 'network'], ['Resource protected by organization SAML enforcement', 'sso']]) {
    await withGh(`if (args[0] === 'api') return api({ full_name: 'o/app' })
if (args.includes('locked/app')) return [1, '', ${JSON.stringify(error)}]
return [0, JSON.stringify(args[3] === 'fix' ? [{ url: 'https://github.com/o/app/pull/7', title: 'Fix', state: 'OPEN', isCrossRepository: false }] : [])]`, async () => {
      const said = await prOfHead(root, 'origin/fix').then(() => '', (e: Error) => e.message)
      assert.deepEqual(whichPrs(said), [{ owner: 'o', repo: 'app', number: 7, title: 'Fix', state: 'OPEN' }])
      assert.ok(text(said).includes(error!), text(said))
      assert.equal(await prOfHead(root, 'origin/none').then(() => 'found', (e: { code: string }) => e.code), code)
    })
  }
  await rm(root, { recursive: true, force: true })
})

test('past the 30 newest PRs of a branch name the open ones are read too; too many of those is said', async () => {
  const { root, git } = await makeRepo()
  await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
  await git('update-ref', 'refs/remotes/origin/fix', 'main')
  const pr = (n: number, state: string, cross: boolean) => ({ url: `https://github.com/o/app/pull/${n}`, title: `T${n}`, state, isCrossRepository: cross })
  const reply = (open: object[]) => `if (args[0] === 'api') return api({ full_name: 'o/app' })
return [0, JSON.stringify(args.includes('open') ? ${JSON.stringify(open)} : ${JSON.stringify(Array.from({ length: 30 }, (_, i) => pr(200 - i, 'CLOSED', i > 0)))})]`
  await withGh(reply([pr(5, 'OPEN', false)]), async () => assert.equal((await prOfHead(root, 'origin/fix')).number, 5))
  await withGh(reply([pr(5, 'OPEN', false), ...Array.from({ length: 99 }, (_, i) => pr(100 + i, 'OPEN', true))]), async () => {
    const said = await prOfHead(root, 'origin/fix').then(() => '', (e: Error) => e.message)
    assert.deepEqual([whichPrs(said).map((x) => x.number), text(said).includes('o/app has too many open pull requests')], [[5], true])
  })
  await withGh(reply(Array.from({ length: 31 }, (_, i) => pr(200 - i, 'OPEN', false))), async () => {
    const said = await prOfHead(root, 'origin/fix').then(() => '', (e: Error) => e.message)
    assert.deepEqual([whichPrs(said).length, text(said).includes('Showing the first 30 choices.')], [30, true])
  })
  await withGh(reply([]).replace('return [0', "if (args.includes('open')) return [1, '', 'HTTP 503: Unavailable']\nreturn [0"), async () => {
    const said = await prOfHead(root, 'origin/fix').then(() => '', (e: Error) => e.message)
    assert.deepEqual([whichPrs(said).map((x) => x.number), text(said).includes('HTTP 503: Unavailable')], [[200], true])
  })
  await rm(root, { recursive: true, force: true })
})

test('the PR a person picked is looked for again each time: closed since, they are asked again and never moved to the one left', async () => {
  const { root, git } = await makeRepo()
  for (const [name, url] of [['origin', 'https://github.com/me/app.git'], ['upstream', 'https://github.com/o/app.git']]) await git('remote', 'add', name!, url!)
  await git('branch', 'fix', 'main')
  for (const [k, v] of [['branch.fix.remote', 'upstream'], ['branch.fix.merge', 'refs/heads/fix'], ['remote.pushDefault', 'origin']]) await git('config', k!, v!)
  const sha = (await git('rev-parse', 'fix')).trim()
  const handlers: Record<string, (input: object, ctx: object) => Promise<{ key: string; unpushed?: number }>> = {}
  const heldChoices: string[] = []
  githubRequests({ log: () => {}, panels: { post: (_: string, event: { id: string }) => heldChoices.push(event.id), handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { tabWs: async () => ({ id: 'w', name: 'w', path: root }) } as never)
  const tab = { panel: { id: 'tab' }, signal: new AbortController().signal }
  let key: string
  const open = (theirs: boolean) => `if (args.at(-1) === 'graphql') {
  const { query, variables } = JSON.parse(fs.readFileSync(0, 'utf8'))
  if (query.startsWith('mutation') && fs.existsSync(cwd + '/hold-read')) fs.writeFileSync(cwd + '/sent', '')
  if (variables.number === 9 && fs.existsSync(cwd + '/hold-read')) {
    fs.writeFileSync(cwd + '/reading', '')
    const wait = new Int32Array(new SharedArrayBuffer(4))
    while (!fs.existsSync(cwd + '/release-read')) Atomics.wait(wait, 0, 0, 20)
  }
  const viewer = { login: 'me' }, none = { nodes: [], pageInfo: {} }
  const pullRequest = { id: 'P9', number: 9, state: 'OPEN', headRefOid: '${sha}', baseRefOid: 'b', reviews: none, reviewThreads: none, files: none }
  return api({ data: { viewer, repository: { pullRequest } } })
}
if (args[0] === 'api') return api({ full_name: args.at(-1).replace('repos/', '') })
const repo = args[args.indexOf('--repo') + 1]
return [0, JSON.stringify(repo === 'o/app' ? [{ url: 'https://github.com/o/app/pull/9', state: '${theirs ? 'OPEN' : 'CLOSED'}', isCrossRepository: false }] : [{ url: 'https://github.com/me/app/pull/4', state: 'OPEN', isCrossRepository: false }])]`
  const pick = { owner: 'o', repo: 'app', number: 9 }
  const of = (o: object = {}) => prOfHead(root, 'fix', o).then((x) => `${x.owner}/${x.repo}#${x.number}`, (e: Error) => [...whichPrs(e.message).map((x) => `? ${x.number} ${x.state}`), text(e.message).includes('o/app#9, is no longer')].join())
  await withGh(open(true), async () => {
    assert.deepEqual([await of({ pick }), await of(), await of({ ask: true })], ['o/app#9', 'o/app#9', '? 9 OPEN,? 4 OPEN,false'])
    let resume!: () => void
    const wait = new Promise<void>((resolve) => { resume = resolve })
    const earlier = of({ pick: { owner: 'me', repo: 'app', number: 4 }, git: async (args: string[]) => (await wait, run(root, args)) })
    assert.equal(await of({ pick }), 'o/app#9')
    resume()
    assert.equal(await earlier, 'me/app#4')
    assert.equal(await of(), 'o/app#9')
    key = (await handlers['gh.load']!({ repo: { head: 'fix', base: 'main' }, pick }, tab)).key
  })
  await withGh(open(false), async () => {
    const said = await handlers['gh.mutate']!({ key, id: 'write', viewer: 'me', expectedHead: sha, diff: { baseSha: 'b' }, pending: null, mutation: { op: 'resolve', threadId: 'T' } }, tab).then(() => '', (e: Error) => e.message)
    assert.deepEqual(whichPrs(said).map((p) => p.number), [4])
    assert.deepEqual([await of({ pick }), await of()], ['? 4 OPEN,true', '? 4 OPEN,true'])
    assert.deepEqual([await of({ pick: { owner: 'me', repo: 'app', number: 4 } }), await of()], ['me/app#4', 'me/app#4'])
  })
  await withGh(open(true), async () => {
    const github = { ...pick, url: 'https://github.com/o/app/pull/9', headSha: sha, baseSha: 'b' }
    const pinned = await handlers['gh.load']!({ github, repo: { head: 'fix', base: 'main' } }, tab)
    assert.deepEqual(await handlers['gh.mutate']!({ key: pinned.key, id: 'pinned', viewer: 'me', expectedHead: sha, diff: { baseSha: 'b' }, pending: null, mutation: { op: 'resolve', threadId: 'T' } }, tab), {})
    assert.equal(await of(), 'me/app#4')
    const branch = await handlers['gh.load']!({ repo: { head: 'fix', base: 'main' }, pick }, tab)
    const ownerTab = new AbortController()
    const held = handlers['gh.checkChoice']!({ key: branch.key, hold: { id: 'apply', deadline: Date.now() + 120_000 } }, { ...tab, signal: ownerTab.signal })
    assert.deepEqual(heldChoices, ['apply'])
    const other = { owner: 'me', repo: 'app', number: 4 }
    await assert.rejects(prOfHead(root, 'fix', { pick: other }), /gh.err.busy/)
    ownerTab.abort()
    await held
    const heldAgain = handlers['gh.checkChoice']!({ key: branch.key, hold: { id: 'again', deadline: Date.now() + 120_000 } }, { ...tab, signal: new AbortController().signal })
    assert.deepEqual(heldChoices, ['apply', 'again'])
    await handlers['gh.checkChoice']!({ key: branch.key, release: 'again' }, tab)
    await heldAgain
    await writeFile(join(root, 'hold-read'), '')
    const write = handlers['gh.mutate']!({ key: branch.key, id: 'race', viewer: 'me', expectedHead: sha, diff: { baseSha: 'b' }, pending: null, mutation: { op: 'resolve', threadId: 'T' } }, tab).then(() => '', (e: Error) => e.message)
    try {
      await until(() => readFile(join(root, 'reading'), 'utf8').then(() => true, () => false), 'the old PR state read')
      assert.equal(await of({ pick: { owner: 'me', repo: 'app', number: 4 } }), 'me/app#4')
      for (const input of [{ key: branch.key }, { key: branch.key, hold: { id: 'stale', deadline: Date.now() + 120_000 } }]) {
        await assert.rejects(async () => handlers['gh.checkChoice']!(input, tab), /gh.err.changed/)
      }
      await assert.rejects(handlers['gh.lines']!({ key: branch.key, github, asks: {} }, tab), /gh.err.changed/)
      await assert.rejects(handlers['gh.fresh']!({ key: branch.key, github }, tab), /gh.err.changed/)
    } finally {
      await writeFile(join(root, 'release-read'), '')
    }
    assert.match(await write, /gh.err.changed/)
    await assert.rejects(readFile(join(root, 'sent'), 'utf8'), /ENOENT/)
    await git('switch', 'fix')
    await git('commit', '--allow-empty', '-m', 'not pushed')
    assert.equal((await handlers['gh.load']!({ github, repo: { head: 'fix', base: 'main' } }, tab)).unpushed, undefined)
  })
  await rm(root, { recursive: true, force: true })
})

test('a server that never answers git: a refresh says why within its time, and the PR loads without the count of local commits', async () => {
  const { root, git } = await makeRepo()
  const server = createServer(() => {})
  const held: { destroy(): void }[] = []
  /** The fetch goes on after its answer: it ends with its connection. */
  const drop = async () => {
    await until(() => held.length > 0, 'git asked the server')
    for (const socket of held.splice(0)) socket.destroy()
  }
  server.on('connect', (_, socket) => void held.push(socket))
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  const now = Date.now
  await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
  await git('config', 'http.proxy', `http://127.0.0.1:${(server.address() as { port: number }).port}`)
  const handlers: Record<string, (i: object, c: { panel: { id: string } }) => Promise<any>> = {}
  githubRequests({ log: () => {}, storage: { get: async () => null }, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { tabWs: async () => ({ id: 'w', path: root }) } as never)
  const tab = { panel: { id: 'tab' } }
  /** The request, with most of its time gone right after it started. */
  const late = (name: string, input: object) => {
    const answer = ends(handlers[name]!(input, tab))
    Date.now = () => now() + 99_000
    return answer.finally(() => (Date.now = now))
  }
  const head = 'a'.repeat(40)
  try {
    await withGh(prApi('o', head, 'b'.repeat(40)), async () => {
      const e = await late('gh.fresh', { github: { owner: 'o', repo: 'app', number: 3 }, checkout: true }).catch((x: Error) => x) as Error
      assert.equal(text(e.message), 'Git is still fetching. It goes on in the background: try again in a few minutes.')
      await drop()
    })
    await withGh(`if (args[0] === 'pr') return [0, JSON.stringify([{ url: 'https://github.com/o/app/pull/3', state: 'OPEN', isCrossRepository: false }])]
if (args.at(-1) !== 'graphql') return api({ merge_base_commit: { sha: 'c' } })
const none = { nodes: [], pageInfo: {} }
return api({ data: { viewer: { login: 'me' }, repository: { pullRequest: { id: 'P', number: 3, state: 'OPEN', headRefOid: '${head}', baseRefOid: 'b', reviews: none, reviewThreads: none, files: none } } } })`, async () => {
      const got = await late('gh.load', { repo: { head: 'feature', base: 'main' } })
      assert.deepEqual([got.pr.headSha, got.unpushed], [head, undefined])
      await drop()
    })
  } finally {
    for (const socket of held) socket.destroy()
    server.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('one picked of those a branch only may belong to is found again, though its own name has an old PR', async () => {
  const { root, git } = await makeRepo()
  await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
  await git('branch', 'fix', 'main')
  for (const [k, v] of [['branch.fix.remote', 'origin'], ['branch.fix.merge', 'refs/heads/feature']]) await git('config', k!, v!)
  const reply = (state: string) => `if (args[0] === 'api') return api({ full_name: 'o/app' })
return [0, JSON.stringify([args[3] === 'feature' ? { url: 'https://github.com/o/app/pull/8', state: '${state}', isCrossRepository: false } : { url: 'https://github.com/o/app/pull/3', state: 'CLOSED', isCrossRepository: false }])]`
  const of = (o: object = {}) => prOfHead(root, 'fix', o).then((x) => x.number, (e: Error) => whichPrs(e.message).map((x) => x.number))
  await withGh(reply('OPEN'), async () => {
    assert.deepEqual([await of(), await of({ ask: true }), await of({ pick: { owner: 'o', repo: 'app', number: 8 } }), await of()], [3, [3, 8], 8, 8])
  })
  await withGh(reply('MERGED'), async () => assert.equal(await of(), 8)) // merged since: still the one picked
  await rm(root, { recursive: true, force: true })
})

test("a branch's PR is looked for where git pushes it: the remote's push URL and the name its push refspec gives", async () => {
  const { root, git } = await makeRepo()
  await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
  await git('branch', 'fix', 'main')
  for (const [k, v] of [['branch.fix.remote', 'origin'], ['branch.fix.merge', 'refs/heads/main']]) await git('config', k!, v!)
  const lists = { 'o/app fix': 1, 'me/app fix': 2, 'me/app review/fix': 3, 'me/app tim/fix': 4, 'me/app ignored/fix': 5 }
  await withGh(`if (args[0] === 'api') return api({ full_name: args.at(-1).replace('repos/', '') })
const repo = args[args.indexOf('--repo') + 1], n = ${JSON.stringify(lists)}[repo + ' ' + args[3]]
return [0, JSON.stringify(n ? [{ url: 'https://github.com/' + repo + '/pull/' + n, state: 'OPEN', isCrossRepository: false }] : [])]`, async () => {
    const of = () => prOfHead(root, 'fix').then((x) => x.number, (e: { code: string }) => e.code)
    const got = [await of()]
    await git('remote', 'set-url', '--push', 'origin', 'https://github.com/me/app.git')
    got.push(await of())
    for (const spec of ['refs/heads/fix:refs/heads/review/fix', 'fix:review/fix', 'heads/fix:refs/heads/review/fix', '+refs/heads/*:refs/heads/tim/*', 'refs/heads/*:refs/for/*']) {
      await git('config', 'remote.origin.push', spec)
      got.push(await of())
    }
    assert.deepEqual(got, [1, 2, 3, 3, 3, 4, 'noPr'])
    await git('switch', '-q', 'fix')
    await git('config', 'remote.origin.push', 'HEAD:review/fix')
    assert.equal(await of(), 3)
    await git('config', '--add', 'remote.origin.push', '+refs/heads/*:refs/heads/tim/*')
    await git('config', '--add', 'remote.origin.push', '+refs/heads/*:refs/heads/ignored/*')
    const said = await prOfHead(root, 'fix').then(() => '', (e: Error) => e.message)
    assert.deepEqual(whichPrs(said).map((p) => p.number).sort(), [3, 4])
    await git('config', 'branch.fix.merge', 'refs/heads/fix')
    await git('remote', 'set-url', '--push', 'origin', 'git@unresolved:me/app.git')
    const unknown = await prOfHead(root, 'fix').then(() => '', (e: Error) => e.message)
    assert.deepEqual([whichPrs(unknown).map((p) => p.number), text(unknown).includes('unresolved')], [[1], true])
  })
  await rm(root, { recursive: true, force: true })
})

test('a new workspace whose PR is not certain gets the form with those it may be, with their titles', async () => {
  const { root, git } = await makeRepo()
  await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
  await git('branch', 'two', 'main')
  const calls: unknown[] = []
  const orca = { settings: { get: async () => true }, log: () => {}, host: { call: async (...a: unknown[]) => void calls.push(a) } } as unknown as OrcaWorkerApi
  await withGh(`if (args[0] === 'api') return api({ full_name: 'o/app' })
return [0, JSON.stringify([7, 8].map((n) => ({ url: 'https://github.com/o/app/pull/' + n, title: 'Title ' + n, state: 'OPEN', isCrossRepository: false })))]`, async () => {
    await openCreatedPr(orca, { resolveWorkspace: async () => ({ id: 'w', name: 'w', path: root }) } as never, { workspaceId: 'w', kind: 'worktree', path: root, branch: 'two' }, new Set())
  })
  const form = JSON.parse(await readFile(join(root, `.orca/reviews/open-pull-request${REVIEW_EXT}`), 'utf8')) as { verdict: string; which: string; workspacePath?: string }
  assert.deepEqual([form.verdict, form.workspacePath, whichPrs(form.which).map((x) => [x.number, x.title])], ['open-pull-request', root, [[7, 'Title 7'], [8, 'Title 8']]])
  assert.equal(isPrForm(JSON.stringify(form)), true)
  assert.deepEqual(calls, [['editor.open', { workspaceId: 'w', path: `.orca/reviews/open-pull-request${REVIEW_EXT}` }]])
  await git('switch', '-q', 'two')
  type Open = (input: { url: string; picked: true; focused: true; workspacePath?: string }, context: { panel: { id: string } }) => Promise<{ file: string }>
  const handlers: Record<string, Open> = {}
  let focused = tmpdir()
  githubRequests({ log: () => {}, panels: { handle: (n: string, f: Open) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => ({ id: 'w', name: 'w', path: focused }), openInEditor: async () => assert.fail('the stale choice opened a review'), tabWs: async () => assert.fail('not a bound review') })
  const pick = (number: number) => handlers['gh.openPr']!({ url: `o/app#${number}`, focused: true, picked: true, workspacePath: form.workspacePath }, { panel: { id: 'form' } })
  await assert.rejects(pick(8), (error) => error instanceof Error && error.message.includes('handoff.reopen') && paramsOf(error.message).files === join(root, '.orca', 'reviews'))
  focused = root
  await withGh(`if (args[0] === 'api') return api({ full_name: 'o/app' })
return [0, JSON.stringify([{ url: 'https://github.com/o/app/pull/8', title: 'Title 8', state: 'OPEN', isCrossRepository: false }])]`, async () => {
    const said = await pick(7).then(() => '', (e: Error) => e.message)
    assert.deepEqual(whichPrs(said).map((x) => x.number), [8])
  })
  await rm(root, { recursive: true, force: true })
})

test('changing PR choices reuses one picker file', async () => {
  const { root } = await makeRepo()
  try {
    const ws = { id: 'w', name: 'w', path: root }
    const orca = { log: () => {} } as unknown as OrcaWorkerApi
    const dir = join(root, '.orca', 'reviews')
    const name = `open-pull-request${REVIEW_EXT}`
    for (const numbers of [[7, 8], [7, 8, 9], [9]]) {
      const which = new GhError('whichPr', '', { prs: numbers.map((number) => ({ owner: 'o', repo: 'app', number, title: `PR ${number}`, state: 'OPEN' })) })
      assert.equal(await openPrForm(orca, async () => {}, ws, which.message), join('.orca', 'reviews', name))
      const form = JSON.parse(await readFile(join(dir, name), 'utf8'))
      assert.deepEqual(whichPrs(form.which).map((pr) => pr.number), numbers)
    }
    assert.deepEqual(await readdir(dir), [name])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('Viewed and review writes pass the real worker checks independently', async () => {
  const root = await mkdtemp(join(tmpdir(), 'verdict-state-'))
  const held = join(root, 'held'), release = join(root, 'release')
  const replyHeld = join(root, 'reply-held'), releaseReply = join(root, 'release-reply')
  const handlers: Record<string, (input: object, ctx: object) => Promise<{ key: string }>> = {}
  const ws = { path: root, id: 'state-ws', name: 'state-ws' }
  githubRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, {
    resolveWorkspace: async () => ws, openInEditor: async () => {}, tabWs: async () => ws
  })
  const panel = { panel: { id: 'tab' } }
  const replied = { saved: { id: 'T', comments: [{ id: 'C', body: 'comment', createdAt: '', url: '', state: 'PENDING', viewerCanUpdate: true, viewerCanDelete: true }] } }
  const headSha = 'a'.repeat(40), baseSha = 'b'.repeat(40)
  const github = { owner: 'o', repo: 'app', number: 3, url: 'https://github.com/o/app/pull/3', headSha, baseSha }
  try {
    await withGh(`const { query, variables } = JSON.parse(fs.readFileSync(0, 'utf8'))
if (query.startsWith('mutation') && query.includes('markFileAsViewed')) {
  fs.writeFileSync(${JSON.stringify(held)}, '')
  const wait = new Int32Array(new SharedArrayBuffer(4))
  for (let i = 0; i < 100 && !fs.existsSync(${JSON.stringify(release)}); i++) Atomics.wait(wait, 0, 0, 100)
  if (!fs.existsSync(${JSON.stringify(release)})) return [1, '', 'fixture did not release Viewed']
  return api({ data: { markFileAsViewed: { clientMutationId: null } } })
}
if (query.startsWith('mutation') && query.includes('addPullRequestReviewThreadReply')) {
  if (variables.body === 'blocking reply') {
    fs.writeFileSync(${JSON.stringify(replyHeld)}, '')
    const wait = new Int32Array(new SharedArrayBuffer(4))
    for (let i = 0; i < 100 && !fs.existsSync(${JSON.stringify(releaseReply)}); i++) Atomics.wait(wait, 0, 0, 100)
  }
  return api({ data: { addPullRequestReviewThreadReply: { comment: { id: 'C', body: 'comment', createdAt: '', url: '', state: 'PENDING', viewerCanUpdate: true, viewerCanDelete: true } } } })
}
if (query.startsWith('mutation') && query.includes('addPullRequestReview')) return api({ data: { addPullRequestReview: { pullRequestReview: { id: 'S' } } } })
const viewer = { login: 'alice' }
const empty = { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }
return api({ data: { viewer, repository: { pullRequest: {
  id: 'P', number: 3, url: '${github.url}', title: 'T', state: 'OPEN', isDraft: false,
  headRefOid: '${headSha}', baseRefOid: '${baseSha}', reviews: empty, reviewThreads: empty, files: empty
} } } })`, async () => {
      const { key } = await handlers['gh.load']!({ github }, panel)
      const seen = { key, expectedHead: headSha, diff: { head: headSha, baseSha }, pending: null, viewer: 'alice' }
      const viewed = handlers['gh.mutate']!({ ...seen, id: 'viewed', mutation: { op: 'viewed', path: 'a.ts', viewed: true } }, panel)
      try {
        await until(() => readFile(held, 'utf8').then(() => true, () => false), 'Viewed reached the fake GitHub')
        const reply = { ...seen, id: 'reply', mutation: { op: 'reply', threadId: 'T', body: 'comment' } }
        await assert.rejects(handlers['gh.mutate']!({ ...reply, id: 'wrong-head', expectedHead: 'c'.repeat(40) }, panel), /gh.err.stale/)
        await assert.rejects(handlers['gh.mutate']!({ ...reply, id: 'wrong-account', viewer: 'bob' }, panel), /gh.err.account/)
        assert.deepEqual(await handlers['gh.mutate']!(reply, panel), replied)
        assert.deepEqual(await handlers['gh.mutate']!({ ...seen, id: 'submit', mutation: { op: 'submit', event: 'COMMENT', body: 'Summary' } }, panel), {})
      } finally {
        await writeFile(release, '')
        assert.deepEqual(await viewed, {})
      }
      const reply = handlers['gh.mutate']!({ ...seen, id: 'blocking-reply',
        mutation: { op: 'reply', threadId: 'T', body: 'blocking reply' } }, panel)
      try {
        await until(() => readFile(replyHeld, 'utf8').then(() => true, () => false), 'Reply reached the fake GitHub')
        assert.deepEqual(await handlers['gh.mutate']!({ ...seen, id: 'second-viewed',
          mutation: { op: 'viewed', path: 'b.ts', viewed: true } }, panel), {})
        await assert.rejects(handlers['gh.mutate']!({ ...seen, id: 'resolve',
          mutation: { op: 'resolve', threadId: 'T' } }, panel), /gh.err.busy/)
      } finally {
        await writeFile(releaseReply, '')
        assert.deepEqual(await reply, replied)
      }
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("a PR read straddling an account change is discarded, during the pages or after them", async () => {
  const handlers: Record<string, (i: object, at: object) => Promise<{ pr: { viewer: string }; first: { viewed: { items: unknown[] } } }>> = {}
  githubRequests({ storage: { get: async () => null, set: async () => {} }, log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => assert.fail('no workspace'), openInEditor: async () => {}, tabWs: async () => assert.fail('no tab') })
  const github = { owner: 'o', repo: 'app', number: 3, url: 'https://github.com/o/app/pull/3', headSha: 'a', baseSha: 'b' }
  const read = `const body = JSON.parse(fs.readFileSync(0, 'utf8')), q = body.query
const last = q === 'query { viewer { login } }'
if (q.includes('headRefOid') && !q.includes('viewerViewedState')) fs.appendFileSync(log + '.reads', '.') // each read of the PR starts with this
const read = fs.readFileSync(log + '.reads', 'utf8').length
const viewer = { login: SWITCHED ? 'bob' : 'alice' }
if (last) return api({ data: { viewer } })
const pr = (x) => api({ data: { viewer, repository: { pullRequest: x } } }), none = { hasNextPage: false, endCursor: null }
if (q.includes('reviewThreads')) return pr({ reviewThreads: { nodes: [], pageInfo: none } })
if (q.includes('viewerViewedState')) return pr({ files: { nodes: [{ path: 'a.ts', viewerViewedState: read === 1 ? 'VIEWED' : 'UNVIEWED' }], pageInfo: none } })
return pr({ id: 'P', number: 3, url: '', title: 'T', state: 'OPEN', isDraft: false, reviewDecision: null, author: null, baseRefOid: 'b', baseRefName: 'main', headRefOid: 'a', headRefName: 'f', reviews: { nodes: [] } })`
  // The pages can disagree with the final account even when they agreed with the first one.
  for (const changed of ["q.includes('viewerViewedState') && read === 1", 'last && read === 1']) await withGh(read.replace('SWITCHED', changed), async () => {
    const got = await handlers['gh.load']!({ github }, { panel: { id: 'tab' } })
    assert.deepEqual([got.pr.viewer, got.first.viewed.items], ['alice', [['a.ts', 'UNVIEWED']]])
  })
})

test("a big PR's next page survives 60 other reads, and expires when old or over the cap", async () => {
  const handlers: Record<string, (input: object, ctx: object) => Promise<any>> = {}
  githubRequests({ storage: { get: async () => null }, log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { tabWs: async () => { throw new Error('no file') } } as never)
  const load = (number: number) => handlers['gh.load']!({ github: { owner: 'o', repo: 'app', number, url: `https://github.com/o/app/pull/${number}`, headSha: 'a', baseSha: 'b' } }, { panel: { id: `tab-${number}` } })
  // Every PR has 300 files: with paths this long the first answer cannot hold them.
  await withGh(`if (args[0] === 'config') return [0, 'me']
const { variables } = JSON.parse(fs.readFileSync(0, 'utf8')), none = { nodes: [], pageInfo: { hasNextPage: false } }, from = Number(variables?.after ?? 0)
const files = { nodes: Array.from({ length: 100 }, (_, i) => ({ path: 'folder/'.repeat(100) + (from + i), viewerViewedState: 'UNVIEWED' })), pageInfo: { hasNextPage: from < 200, endCursor: String(from + 100) } }
return api({ data: { viewer: { login: 'me' }, repository: { pullRequest: { id: 'P', number: variables?.number, state: 'OPEN', headRefOid: 'a', baseRefOid: 'b', reviews: none, reviewThreads: none, files, comments: none } } } })`, async () => {
    const [big, left] = [await load(1), await load(2)]
    const offset = big.first.viewed.next
    assert.ok(offset > 0 && offset < 300)
    for (let n = 100; n < 160; n += 6) await Promise.all([0, 1, 2, 3, 4, 5].map((i) => load(n + i)))
    const rest = await handlers['gh.page']!({ snap: big.snap, kind: 'viewed', offset }, {})
    assert.deepEqual([rest.items.length, rest.items.at(-1)[0].endsWith('/299'), rest.next], [300 - offset, true, undefined])
    const more = await Promise.all([load(3), load(4)])
    const keep = await load(5)
    const firstOfMore = more[0]
    await Promise.all([load(6), load(7)])
    await assert.rejects(async () => handlers['gh.page']!({ snap: left.snap, kind: 'viewed', offset }, {}), /gh.err.notFound/)
    const next = await handlers['gh.page']!({ snap: firstOfMore.snap, kind: 'viewed', offset }, {})
    assert.equal(next.items.length, 300 - offset)
    const now = performance.now()
    Object.defineProperty(performance, 'now', { configurable: true, value: () => now + 5 * 60_000 + 1 })
    try {
      await assert.rejects(async () => handlers['gh.page']!({ snap: keep.snap, kind: 'viewed', offset }, {}), /gh.err.notFound/)
    } finally {
      Reflect.deleteProperty(performance, 'now')
    }
  })
})

test('a failed, repeated or changed GitHub file page is never returned as a complete read', async () => {
  const handlers: Record<string, (input: object, ctx: object) => Promise<unknown>> = {}
  githubRequests({ storage: { get: async () => null }, log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { tabWs: async () => { throw new Error('no file') } } as never)
  await withGh(`if (args[0] === 'config') return [0, 'me']
const { query, variables } = JSON.parse(fs.readFileSync(0, 'utf8'))
const { number, after } = variables
const next = query.includes('viewerViewedState') && after
if (next && number === 1) return [1, '', 'connection closed']
const none = { nodes: [], pageInfo: { hasNextPage: false } }
let files = { nodes: [{ path: after ? 'two.ts' : 'one.ts', viewerViewedState: 'VIEWED' }], pageInfo: { hasNextPage: !after, endCursor: 'cursor' } }
if (next && number === 2 && !fs.existsSync(log + '.repeat')) {
  fs.writeFileSync(log + '.repeat', '')
  files.pageInfo.hasNextPage = true
}
return api({ data: { viewer: { login: 'me' }, repository: { pullRequest: { id: 'P', number, state: 'OPEN', headRefOid: next && number === 3 ? 'b' : 'a', baseRefOid: 'c', reviews: none, reviewThreads: none, files, comments: none } } } })`, async () => {
    for (const [number, error] of [[1, /gh.err.network/], [2, /gh.err.graphql/], [3, /gh.err.changed/]] as const) {
      const github = { owner: 'o', repo: 'app', number, url: `https://github.com/o/app/pull/${number}`, headSha: 'a', baseSha: 'c' }
      await assert.rejects(handlers['gh.load']!({ github }, { panel: { id: 'tab' } }), error)
    }
  })
})

test('a remounted PR reads the worker snapshot, scoped to its head, review and active account', async () => {
  const handlers: Record<string, (input: object, ctx: object) => Promise<{ key: string; pr: { title: string }; view?: unknown } | null>> = {}
  const reads: string[] = []
  const dir = await mkdtemp(join(tmpdir(), 'snapshot-'))
  try {
    const ws = { path: dir, id: 'snapshot-test', name: 'snapshot-test' }
    githubRequests({ storage: { get: async () => null }, log: (line: string) => { if (line.startsWith('gh.load ')) reads.push(line) }, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, {
      tabWs: async (panel: string) => {
        if (panel === 'unbound') throw new Error('no file')
        return { ...ws, id: panel === 'other-workspace' ? 'other' : ws.id }
      },
      tabPath: async (panel: string) => panel === 'copy' ? '/copy' : '/original'
    } as never)
    const github = { owner: 'o', repo: 'app', number: 31, url: 'https://github.com/o/app/pull/31', headSha: 'a', baseSha: 'b' }
    const fixture = `if (args[0] === 'auth') throw new Error('no authentication subcommand belongs in a PR read')
if (args.join(' ') === 'config get user --host github.com') return [0, 'LOCAL_ACCOUNT'];
const { query, variables } = JSON.parse(fs.readFileSync(0, 'utf8'))
const none = { nodes: [], pageInfo: { hasNextPage: false } }
const viewer = { login: 'SYNTHETIC_ACCOUNT' }
if (query.startsWith('mutation')) {
  fs.writeFileSync(log + '.written', '')
  return api({ data: {} })
}
const title = fs.existsSync(log + '.written') ? 'Updated review' : 'Seeded review'
const pr = { id: 'PR', number: variables?.number, title, state: 'OPEN', headRefOid: 'a', baseRefOid: 'b', reviews: none, reviewThreads: none, files: none }
return api({ data: { viewer, repository: { pullRequest: pr } } })`
    const peek = (panel: string, target = github) => handlers['gh.peek']!({ github: target }, { panel: { id: panel } })
    const early = { github, review: 'fixture', tag: 'fixture-tag' }
    const unbound = { panel: { id: 'unbound' } }
    await withGh(fixture.replace('LOCAL_ACCOUNT', 'alice').replace('SYNTHETIC_ACCOUNT', 'alice'), async () => {
      const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => handlers['gh.load']!({ github, mode: 'restore' }, { panel: { id: `frame-${i}` } })))
      assert.deepEqual(responses.map((value) => value?.pr.title), Array(10).fill('Seeded review'))
      assert.equal(reads.length, 1)
      assert.equal((await peek('next-frame'))?.pr.title, 'Seeded review')
      assert.equal(await peek('other-workspace'), null)
      assert.equal(await peek('next-frame', { ...github, headSha: 'c' }), null)
      assert.equal(await peek('next-frame', { ...github, number: 32 }), null)
      const bound = { panel: { id: 'original' } }
      const saved = await handlers['gh.load']!(early, bound)
      const view = { resolved: [], more: ['c1'], picker: false, drafts: [['reply:T', 'Local draft']] }
      await handlers['gh.view']!({ key: saved!.key, review: early.review, view, at: 1 }, bound)
      const warm = await handlers['gh.peek']!(early, unbound)
      assert.equal(warm?.pr.title, 'Seeded review')
      assert.equal(warm?.view, undefined)
      assert.equal(await handlers['gh.peek']!({ ...early, tag: 'different' }, unbound), null)
      assert.deepEqual((await handlers['gh.load']!(early, bound))?.view, view)
      assert.equal((await handlers['gh.load']!(early, { panel: { id: 'copy' } }))?.view, undefined)
      // A tab that went to another workspace, still with the first one's load: its view is not saved over anything there.
      const moved = { panel: { id: 'other-workspace' } }, stray = { ...view, drafts: [['q:a.ts:RIGHT-1', 'Not of this workspace']] }
      assert.deepEqual(await handlers['gh.view']!({ key: saved!.key, review: early.review, view: stray, at: 2 }, moved), { ok: false })
      assert.deepEqual((await handlers['gh.asks']!({ review: early.review }, moved) as unknown as { view: typeof view }).view.drafts, [])
      const next = await handlers['gh.load']!({ github, mode: 'force' }, { panel: { id: 'next-frame' } })
      assert.equal(reads.length, 2)
      await handlers['gh.mutate']!({ key: next!.key, id: 'resolve-cached', viewer: 'alice', expectedHead: 'a', diff: { baseSha: 'b' }, pending: null, mutation: { op: 'resolve', threadId: 'T' } }, { panel: { id: 'next-frame' } })
      assert.equal(await peek('next-frame'), null)
      const updated = await handlers['gh.load']!({ github, mode: 'restore' }, { panel: { id: 'after-write' } })
      assert.equal(updated?.pr.title, 'Updated review')
    })
    await withGh(fixture.replace('LOCAL_ACCOUNT', 'bob').replace('SYNTHETIC_ACCOUNT', 'bob'), async () => {
      assert.equal(await peek('next-frame'), null)
      assert.equal(await handlers['gh.peek']!(early, unbound), null)
    })
    // gh does not say whose its token is: the account that read the PR counts.
    const bound = { panel: { id: 'token' } }, unnamed = fixture.replace("[0, 'LOCAL_ACCOUNT']", "[1, '']")
    await withGh(unnamed.replace('SYNTHETIC_ACCOUNT', 'alice'), async () => {
      const { key } = (await handlers['gh.load']!(early, bound))!
      await handlers['gh.view']!({ key, review: early.review, at: 3, view: { resolved: [], picker: false, drafts: [['submit', 'For Alice']] } }, bound)
      assert.deepEqual((await handlers['gh.load']!(early, bound))?.view, { resolved: [], picker: false, drafts: [['submit', 'For Alice']] })
    })
    await withGh(unnamed.replace('SYNTHETIC_ACCOUNT', 'bob'), async () => assert.equal((await handlers['gh.load']!(early, bound))?.view, undefined))
    const other = { ...github, number: 33 }
    await withGh(fixture.replace('LOCAL_ACCOUNT', 'alice').replace('SYNTHETIC_ACCOUNT', 'bob'), async () => {
      const at = { panel: { id: 'next-frame' } }
      await assert.rejects(handlers['gh.load']!({ github: other, mode: 'restore' }, at), /gh.err.account/)
      assert.equal(await peek('next-frame', other), null)
      for (const name of ['GH_TOKEN', 'GITHUB_TOKEN']) {
        const before = process.env[name]
        process.env[name] = 'synthetic-env-override'
        try {
          assert.equal(await peek('next-frame'), null)
          assert.equal((await handlers['gh.load']!({ github, mode: 'restore' }, at))?.pr.title, 'Seeded review')
        } finally {
          if (before === undefined) delete process.env[name]
          else process.env[name] = before
        }
      }
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('what a tab has unsent is there again after 30 other PR tabs, and another window on the same review neither drops nor changes it', async () => {
  const handlers: Record<string, (input: object, ctx: object) => Promise<{ key: string; pr: { number: number }; view?: { drafts: string[][]; submit?: string } }>> = {}
  const dir = await mkdtemp(join(tmpdir(), 'unsent-'))
  githubRequests({ storage: { get: async () => null }, log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, {
    tabWs: async () => ({ id: 'w', path: dir, name: 'w' }), tabPath: async (panel: string) => `/${panel}`
  } as never)
  const github = (number: number) => ({ owner: 'o', repo: 'app', number, url: `https://github.com/o/app/pull/${number}`, headSha: 'a', baseSha: 'b' })
  const load = (number: number, tab?: string) => handlers['gh.load']!({ github: github(number), review: 'round', tab }, { panel: { id: `pr-${number}` } })
  const save = (number: number, key: string | undefined, tab: string | undefined, at: number, view: object) =>
    handlers['gh.view']!({ key, review: 'round', tab, at, view: { resolved: [], picker: false, drafts: [], ...view } }, { panel: { id: `pr-${number}` } })
  const [first, second, later] = ['tab-first', 'tab-second', 'tab-later']
  const draft = [['submit', 'Twenty minutes of work']]
  await withGh(`if (args[0] === 'config') return [0, 'me']
const { variables } = JSON.parse(fs.readFileSync(0, 'utf8')), none = { nodes: [], pageInfo: { hasNextPage: false } }
return api({ data: { viewer: { login: 'me' }, repository: { pullRequest: { id: 'P', number: variables?.number, state: 'OPEN', headRefOid: 'a', baseRefOid: 'b', reviews: none, reviewThreads: none, files: none, comments: none } } } })`, async () => {
    const { key } = await load(1, first)
    await load(1, second)
    await save(1, key, second, 1, {})
    await save(1, key, first, 2, { drafts: draft, submit: 'APPROVE' })
    await save(1, key, second, 3, { focus: 'header.github' })
    assert.deepEqual((await load(1, first)).view, { resolved: [], picker: false, drafts: draft, submit: 'APPROVE' })
    assert.deepEqual((await load(1, second)).view?.drafts, [])

    for (let n = 100; n < 130; n += 6) await Promise.all([0, 1, 2, 3, 4, 5].map(async (i) => {
      const other = await load(n + i, `tab-other-${n + i}`)
      assert.equal(other.pr.number, n + i)
      await save(n + i, other.key, `tab-other-${n + i}`, 4, { resolved: ['T'] })
    }))
    assert.deepEqual((await load(1, first)).view?.drafts, draft)
    assert.deepEqual((await load(1, second)).view?.drafts, [])

    // Both write, and each has its own; what one sends is gone for it alone.
    await save(1, key, second, 5, { drafts: [['submit', 'Mine']] })
    assert.deepEqual((await load(1, first)).view?.drafts, draft)
    await save(1, key, first, 6, {})
    assert.deepEqual([(await load(1, first)).view?.drafts, (await load(1, second)).view?.drafts], [[], [['submit', 'Mine']]])
    // A save from before that, on its way until now, does not bring it back.
    await save(1, key, second, 6.5, { drafts: [['submit', 'Mine']] })
    await save(1, key, first, 5.5, { drafts: draft })
    assert.deepEqual((await load(1, first)).view?.drafts, [])

    // Without a read of the PR (offline) a question's text is kept the same way.
    await save(1, undefined, first, 7, { drafts: [['q:a.ts:RIGHT-1', 'Why?']] })
    await save(1, undefined, second, 8, {})
    const asks = (tab: string) => handlers['gh.asks']!({ review: 'round', tab }, { panel: { id: 'pr-1' } })
    assert.deepEqual((await asks(first)).view?.drafts, [['q:a.ts:RIGHT-1', 'Why?']])

    // A review closed and opened again is a new tab: it has the last view saved, also after many other PRs and when its page goes before it saved.
    await save(1, key, second, 9, { drafts: [['submit', 'Left open']] })
    for (let n = 200; n < 270; n += 7) await Promise.all([0, 1, 2, 3, 4, 5, 6].map((i) => load(n + i, 'tab-many')))
    for (const _ of ['first page', 'next page']) assert.deepEqual((await load(1, later)).view?.drafts, [['submit', 'Left open']])
    await save(1, key, undefined, 10, { drafts: [['submit', 'Older Orca']] })
    assert.deepEqual((await load(1)).view?.drafts, [['submit', 'Older Orca']])

    // Bounded: of 90 tabs with 390,000 characters each, the ones used longest ago go.
    for (let n = 0; n < 90; n++) await save(1, key, `tab-long-${n}`, 11 + n, { drafts: [['submit', `${n}`.padEnd(390_000, '.')]] })
    assert.notEqual((await load(1, 'tab-long-0')).view?.drafts[0]![1]!.slice(0, 2), '0.')
    assert.equal((await load(1, 'tab-long-20')).view?.drafts[0]![1]!.slice(0, 3), '20.')
  }).finally(() => rm(dir, { recursive: true, force: true }))
})

test('a sent text leaves the view that names its write and no other; refused, unknown, typed again or written in another tab or account, it stays', async () => {
  const handlers: Record<string, (input: object, ctx: object) => Promise<{ key: string; view?: { drafts: string[][]; submit?: string } }>> = {}
  const dir = await mkdtemp(join(tmpdir(), 'sent-'))
  githubRequests({ storage: { get: async () => null }, log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, {
    tabWs: async () => ({ id: 'w', path: dir, name: 'w' }), tabPath: async () => '/review'
  } as never)
  const at = { panel: { id: 'p' } }, github = { owner: 'o', repo: 'sent', number: 7, url: 'https://github.com/o/sent/pull/7', headSha: 'a', baseSha: 'b' }
  const as = async <T>(viewer: string, run: () => Promise<T>) => {
    process.env.TEST_VIEWER = viewer
    return run().finally(() => delete process.env.TEST_VIEWER)
  }
  const load = (tab: string, review = 'round') => handlers['gh.load']!({ github, review, tab }, at)
  const left = async (tab: string) => (await load(tab)).view?.drafts
  const save = (key: string, tab: string, time: number, drafts: string[][], more = {}, review = 'round') => handlers['gh.view']!({ key, review, tab, at: time, view: { resolved: [], picker: false, drafts, ...more } }, at)
  const text = 'Please rename this.', mine = [['submit', text], ['reply:T', 'Not yet']]
  const send = (key: string, id: string, body = text) => handlers['gh.mutate']!({ key, id, viewer: 'me', expectedHead: 'a', diff: { head: 'a', baseSha: 'b' }, pending: null, mutation: { op: 'submit', event: 'COMMENT', body } }, at)
  const named = (id: string) => ({ submit: 'COMMENT', write: { id, key: 'submit' } })
  await withGh(`const me = process.env.TEST_VIEWER ?? 'me'
if (args[0] === 'config') return [0, me]
const { query, variables } = JSON.parse(fs.readFileSync(0, 'utf8')), none = { nodes: [], pageInfo: { hasNextPage: false } }
if (query.startsWith('mutation')) return variables.body === 'REFUSED' ? api({ data: null, errors: [{ type: 'FORBIDDEN', message: 'no' }] }) : api({ data: variables.body === 'UNKNOWN' ? {} : { addPullRequestReview: { pullRequestReview: { id: 'R', state: 'COMMENTED' } } } })
return api({ data: { viewer: { login: me }, repository: { pullRequest: { id: 'P', number: 7, state: 'OPEN', headRefOid: 'a', baseRefOid: 'b', reviews: none, reviewThreads: none, files: none, comments: none } } } })`, async () => {
    const { key } = await load('tab-sender')
    await save(key, 'tab-sender', 1, mine)
    await load('tab-with-copy')
    await save(key, 'tab-independent', 2, [['submit', text]])
    await as('other', async () => save((await load('tab-of-other')).key, 'tab-of-other', 3, [['submit', text]]))

    for (const [id, time] of [['REFUSED', 4], ['UNKNOWN', 5]] as const) {
      await save(key, 'tab-sender', time, mine, named(id))
      await assert.rejects(send(key, id, id), id === 'UNKNOWN' ? /unknownOutcome/ : /forbidden/)
      assert.deepEqual(await left('tab-sender'), mine)
    }

    // The page goes before the answer: the next one waits for it.
    await save(key, 'tab-sender', 6, mine, named('TAKEN'))
    assert.deepEqual(await left('tab-copy-before-dispatch'), mine)
    const sent = send(key, 'TAKEN')
    await new Promise(setImmediate)
    const { view } = await load('tab-sender')
    assert.deepEqual([view?.drafts, view?.submit], [[['reply:T', 'Not yet']], undefined])
    await sent
    assert.deepEqual(await left('tab-copy-before-dispatch'), mine)
    assert.deepEqual(await left('tab-copy-after-success'), [['reply:T', 'Not yet']])
    assert.deepEqual([await left('tab-with-copy'), await left('tab-independent'), await as('other', () => left('tab-of-other'))], [mine, [['submit', text]], [['submit', text]]])
    // What the old page saved while it waited comes only now.
    await save(key, 'tab-sender', 7, mine, named('TAKEN'))
    assert.deepEqual(await left('tab-sender'), [['reply:T', 'Not yet']])
    await save(key, 'tab-sender', 8, [['submit', text]])
    assert.deepEqual(await left('tab-sender'), [['submit', text]], 'the same words typed again')

    // A new tab starts from the last view of its own PR and account, also when that is empty.
    await as('other', async () => save((await load('tab-of-other')).key, 'tab-of-other', 9, [['submit', 'For the other account']]))
    assert.deepEqual(await left('tab-opened-again'), [['submit', text]])
    await save(key, 'tab-sender', 10, [])
    assert.deepEqual(await left('tab-opened-later'), [])

    // A write is no use of the other tabs: the one used longest ago still goes first.
    await save(key, 'tab-oldest', 11, [['submit', 'oldest'.padEnd(390_000, '.')]])
    await save(key, 'tab-sender', 12, [])
    for (let n = 0; n < 84; n++) await save(key, `tab-long-${n}`, 13, [['submit', 'x'.repeat(390_000)]], {}, 'another round')
    await send(key, 'TAKEN TOO')
    for (let n = 84; n < 87; n++) await save(key, `tab-long-${n}`, 13, [['submit', 'x'.repeat(390_000)]], {}, 'another round')
    assert.equal(await left('tab-oldest'), undefined)
  }).finally(() => rm(dir, { recursive: true, force: true }))
})

test('a PR open in one editor still reloads after 200 other PRs have been opened', async () => {
  const handlers: Record<string, (i: object, at: object) => Promise<{ key: string; pr: { number: number } }>> = {}
  githubRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { tabWs: async () => assert.fail('a pinned PR needs no workspace') } as never)
  await withGh(`const { variables } = JSON.parse(fs.readFileSync(0, 'utf8')), none = { nodes: [], pageInfo: { hasNextPage: false } }
const pr = { id: 'PR', number: variables.number, state: 'OPEN', headRefOid: 'a', baseRefOid: 'b', reviews: none, reviewThreads: none, files: none }
return api({ data: { viewer: { login: 'me' }, repository: { pullRequest: pr } } })`, async () => {
    const at = { panel: { id: 'tab' } }
    const load = (number: number) => handlers['gh.load']!({ github: { owner: 'o', repo: 'app', number } }, at)
    const first = await load(1)
    for (let start = 2; start <= 201; start += 10) await Promise.all(Array.from({ length: 10 }, (_, i) => load(start + i)))
    assert.equal((await handlers['gh.reload']!({ key: first.key }, at)).pr.number, 1)
  })
})

test('comments that are slow to come do not hold the threads back, and the next read takes them up unless something was written since', async () => {
  const handlers: Record<string, (i: object, at: object) => Promise<{ key: string; first: { threads: { items: unknown[] }; posts: { items: { id: string }[] } }; postsFailed?: object }>> = {}
  const dir = await mkdtemp(join(tmpdir(), 'slow-posts-'))
  githubRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { tabWs: async () => ({ id: 'ws', path: dir }) } as never)
  const go = (k: number) => writeFile(join(dir, `go${k}`), '')
  try {
    // The first three requests for the comments answer once `go1` to `go3` are there; the fourth has one comment more.
    await withGh(`const { query, variables } = JSON.parse(fs.readFileSync(0, 'utf8')), page = (nodes) => ({ nodes, pageInfo: { hasNextPage: false } })
let k = 0
if (query.includes('isMinimized') && query.includes('comments(first: 100')) {
  fs.appendFileSync('${dir}/asked', '.')
  k = fs.readFileSync('${dir}/asked', 'utf8').length
  for (const end = Date.now() + 30_000; k < 4 && !fs.existsSync('${dir}/go' + k) && Date.now() < end;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
}
const thread = { id: 'T', path: 'a.ts', comments: page([]) }
const pr = { id: 'PR', number: variables.number, state: 'OPEN', headRefOid: 'a', baseRefOid: 'b', reviews: page([]), reviewThreads: page([thread]), files: page([]),
  comments: page(['late', 'mine'].slice(0, k > 3 ? 2 : 1).map((id) => ({ id, body: id, url: '', createdAt: '2026-12-18T00:00:00Z', author: null }))) }
return api({ data: { markFileAsViewed: { pullRequest: { id: 'PR' } }, resolveReviewThread: { thread: { id: 'T', isResolved: true } }, viewer: { login: 'me' }, repository: { pullRequest: pr } } })`, async () => {
      const load = () => handlers['gh.load']!({ github: { owner: 'o', repo: 'app', number: 9 } }, { panel: { id: 'tab' } })
      const first = await load()
      assert.equal(first.first.threads.items.length, 1)
      assert.deepEqual([first.first.posts.items, Object.keys(first.postsFailed ?? {})], [[], ['comments']])
      await go(1)
      const second = await load()
      assert.deepEqual([second.first.posts.items.map((c) => c.id), second.postsFailed], [['late'], undefined])
      assert.deepEqual(Object.keys((await load()).postsFailed ?? {}), ['comments'])
      const write = (id: string, mutation: object) => handlers['gh.mutate']!({ key: first.key, id, mutation, expectedHead: 'a', diff: { head: 'a', baseSha: 'b' }, pending: null, viewer: 'me' }, { panel: { id: 'tab' } })
      // Viewed changes no comment: what is being read stays good.
      await write('v', { op: 'viewed', path: 'a.ts', viewed: true })
      await go(2)
      const viewed = await load()
      assert.deepEqual([viewed.first.posts.items.map((c) => c.id), viewed.postsFailed], [['late'], undefined])
      assert.deepEqual(Object.keys((await load()).postsFailed ?? {}), ['comments'])
      await write('w', { op: 'resolve', threadId: 'T' })
      await go(3)
      assert.deepEqual((await load()).first.posts.items.map((c) => c.id), ['late', 'mine'])
    })
  } finally {
    await Promise.all([go(1), go(2), go(3)])
    await rm(dir, { recursive: true, force: true })
  }
})

test("새로고침 keeps the lines of the files it is told something is on, when not all of the PR's fit", async () => {
  const handlers: Record<string, (i: object, at: object) => Promise<{ parts: string }>> = {}
  githubRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => assert.fail('no workspace'), openInEditor: async () => {}, tabWs: async () => assert.fail('no tab') })
  // Two files of 3 and 5 million characters: 8 MiB holds one of them.
  await withGh(`const path = args.at(-1), patch = (k) => '@@ -0,0 +1,' + k + ' @@\\n' + Array(k).fill('+' + 'x'.repeat(999)).join('\\n')
return api(path.includes('/files') ? [{ filename: 'small.ts', status: 'added', additions: 1, deletions: 0, changes: 1, patch: patch(3000) }, { filename: 'new.ts', previous_filename: 'old.ts', status: 'renamed', additions: 1, deletions: 0, changes: 1, patch: patch(5000) }]
  : path.includes('/compare/') ? { merge_base_commit: { sha: 'b' } }
  : { title: 'T', body: null, html_url: 'https://github.com/o/app/pull/3', changed_files: 2, head: { sha: 'a' }, base: { sha: 'b', ref: 'main' } })`, async () => {
    const left = async (keep?: string[]) => {
      const { parts } = await handlers['gh.fresh']!({ github: { owner: 'o', repo: 'app', number: 3 }, ...(keep ? { keep } : {}) }, { panel: { id: 'tab' } })
      let all = ''
      for (let offset: number | undefined = 0; offset !== undefined; ) {
        const p: { text: string; next?: number } = partOf(parts, offset)
        all += p.text
        offset = p.next
      }
      return (JSON.parse(all) as { review: { files: { path: string; note?: string }[] } }).review.files.filter((f) => f.note === 'missing').map((f) => f.path)
    }
    assert.deepEqual([await left(), await left(['new.ts']), await left(['old.ts'])], [['new.ts'], ['small.ts'], ['small.ts']])
  })
})

/** A sidebar over a fake gh that reads its answers from `state` at each call and, while `held` exists, answers no GitHub request. */
async function keptSidebar(body: (at: {
  worker: Awaited<ReturnType<typeof mountWorker>>; host: ReturnType<typeof mockHost>; root: string
  set: (now: object) => Promise<void>; hold: () => Promise<void>; release: () => Promise<void>
  press: (account?: string) => Promise<unknown>; opened: () => string[]; asked: (path: string) => Promise<number>; files: () => Promise<string[]>
}) => Promise<void>) {
  const { root, git } = await makeRepo()
  const dir = await mkdtemp(join(tmpdir(), 'kept-'))
  const [state, held, log] = ['state', 'held', 'log'].map((x) => join(dir, x)) as [string, string, string]
  const workspace = { id: 'w', projectId: 'app', kind: 'worktree', name: 'App', path: root, branch: 'main', hostId: 'local' }
  const host = mockHost({ results: {
    'workspace.open': { opened: true }, 'editor.open': { opened: true }, 'notifications.show': { delivered: true },
    'project.list': { projects: [{ ...workspace, id: 'app', kind: 'git' }], truncated: false },
    'workspace.list': { workspaces: [workspace], truncated: false },
    'workspace.readContext': { workspaceId: 'w', displayName: 'App', branch: 'main', terminals: [] }
  } })
  const now = { login: 'dev', title: 'First', head: '1'.repeat(40), fail: false }
  // In one step: a gh of the last press may be reading it.
  const set = async (over: object) => {
    await writeFile(`${state}.new`, JSON.stringify(Object.assign(now, over)))
    await rename(`${state}.new`, state)
  }
  await set({})
  await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
  try {
    await withGh(`const s = JSON.parse(fs.readFileSync(${JSON.stringify(state)}, 'utf8')), path = args.at(-1)
if (args[0] === 'config') return [0, s.login]
fs.appendFileSync(${JSON.stringify(log)}, path + '\\n')
for (let i = 0; i < 60 && fs.existsSync(${JSON.stringify(held)}); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
if (path === 'graphql') return api({ data: { viewer: { login: s.login } } })
if (s.fail) return [1, '', 'no route to GitHub']
return api(path.includes('/files') ? [{ filename: 'src/a.ts', status: 'modified', additions: 1, deletions: 0, changes: 1, patch: '@@ -1 +1,2 @@\\n one\\n+two' }]
  : path.includes('/compare/') ? { merge_base_commit: { sha: '${'2'.repeat(40)}' } }
  : { title: s.title, body: null, html_url: 'https://github.com/o/app/pull/3', changed_files: 1, head: { sha: s.head }, base: { sha: '${'2'.repeat(40)}', ref: 'main' } })`, async () => {
      const worker = await mountWorker(main, { host })
      try {
        await body({
          worker, host, root, set, hold: () => writeFile(held, ''), release: () => rm(held, { force: true }),
          press: (account = 'dev') => worker.request('prs.open', { account, key: 'o/app', number: 3 }),
          opened: () => host.callsOf('editor.open').map((x) => (x as { path: string }).path),
          asked: async (path) => (await readFile(log, 'utf8')).split('\n').filter((x) => x.endsWith(path)).length,
          files: async () => (await readdir(join(root, '.orca/reviews'))).filter((x) => x.endsWith(REVIEW_EXT))
        })
      } finally {
        await rm(held, { force: true })
        await worker.deactivate()
      }
    })
  } finally {
    await Promise.all([root, dir].map((x) => rm(x, { recursive: true, force: true })))
  }
}
const KEPT = `.orca/reviews/gh-o-app-3${REVIEW_EXT}`
const ok = { ok: true, value: 'o/app#3' }

test('a PR opened before opens from its kept file before GitHub answers, and is read again once behind it', async () => {
  await keptSidebar(async ({ root, set, hold, release, press, opened, asked, files }) => {
    assert.deepEqual(await press(), ok)
    await set({ title: 'Renamed' })
    const before = await asked('/files?per_page=100')
    await hold()
    assert.deepEqual([await press(), await press()], [ok, ok])
    assert.deepEqual(opened(), [KEPT, KEPT, KEPT])
    assert.match(await readFile(join(root, KEPT), 'utf8'), /#3 First/)
    await release()
    await until(() => readFile(join(root, KEPT), 'utf8').then((x) => x.includes('#3 Renamed')), 'the kept file is refreshed')
    assert.equal(await asked('/files?per_page=100') - before, 1)
    assert.deepEqual([opened().length, await files()], [3, [`gh-o-app-3${REVIEW_EXT}`]])
  })
})

test('a review kept for another account waits for GitHub, and is not opened when the sidebar still has the earlier account', async () => {
  await keptSidebar(async ({ host, set, hold, release, press, opened, asked }) => {
    assert.deepEqual(await press(), ok)
    await set({ login: 'bob' })
    assert.match(JSON.stringify(await press('dev')), /prs\.account/)
    assert.equal(opened().length, 1)
    const before = await asked('graphql')
    await hold()
    const second = press('bob')
    await until(async () => await asked('graphql') > before, 'the account is asked')
    assert.equal(opened().length, 1)
    await set({ login: 'dev' }) // switched while bob's build is on its way: the file is noted for neither
    await release()
    assert.deepEqual(await second, ok)
    assert.equal(opened().length, 2)
    assert.deepEqual(host.data().storage['prs.kept'], {})
  })
})

test('a newer commit found behind a kept review leaves the file and its tab as they are', async () => {
  await keptSidebar(async ({ host, root, set, press, opened, asked, files }) => {
    assert.deepEqual(await press(), ok)
    const text = await readFile(join(root, KEPT), 'utf8')
    await set({ head: '3'.repeat(40), title: 'Pushed' })
    const before = await asked('/pulls/3')
    assert.deepEqual(await press(), ok)
    await until(async () => await asked('/pulls/3') - before === 2, 'the PR is read behind it')
    await new Promise((r) => setTimeout(r, 500)) // before a "nothing" check: load can only make it pass wrongly
    assert.equal(await readFile(join(root, KEPT), 'utf8'), text)
    assert.deepEqual([opened(), await files()], [[KEPT, KEPT], [`gh-o-app-3${REVIEW_EXT}`]])
    assert.deepEqual(host.callsOf('notifications.show'), [])
  })
})

test('behind a kept review, GitHub failing is left to its tab and a file that cannot be written is told; one that does not parse is built from GitHub first', async () => {
  await keptSidebar(async ({ worker, host, root, set, press, opened }) => {
    const failed = (n: number) => until(async () => worker.logs.filter((x) => x.includes('o/app#3 not refreshed')).length === n, `failure ${n}`)
    assert.deepEqual(await press(), ok)
    assert.deepEqual(worker.posts.filter((x) => x.event === 'gh.reopened'), [], 'a first open has no tab to tell')
    await set({ fail: true })
    assert.deepEqual(await press(), ok)
    assert.deepEqual(worker.posts.filter((x) => x.event === 'gh.reopened').map((x) => x.payload), [{ owner: 'o', repo: 'app', number: 3 }])
    await failed(1)
    assert.deepEqual(host.callsOf('notifications.show'), [])
    await set({ fail: false, title: 'Renamed' })
    await chmod(join(root, '.orca/reviews'), 0o500)
    try {
      assert.deepEqual(await press(), ok)
      await until(async () => host.callsOf('notifications.show').length > 0, 'the failure is told')
    } finally {
      await chmod(join(root, '.orca/reviews'), 0o700)
    }
    assert.match(JSON.stringify(host.callsOf('notifications.show')), /^\[\{"title":"Could not refresh this pull request\. The information shown may be out of date\.","body":"o\/app#3 · EACCES/)
    await writeFile(join(root, KEPT), '{')
    assert.deepEqual(await press(), ok)
    assert.equal(opened().at(-1), `.orca/reviews/gh-o-app-3-1111111${REVIEW_EXT}`)
  })
})

test('a first open reads the account with the PR, and the merge base with the file list', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'together-'))
  const { root } = await makeRepo()
  try {
    // Each of a pair answers only once the other one has been asked.
    await withGh(`if (args[0] === 'config') return [0, 'dev']
const path = args.at(-1), kind = path === 'graphql' ? 'account' : path.includes('/files') ? 'files' : path.includes('/compare/') ? 'base' : 'pr'
fs.writeFileSync(${JSON.stringify(dir)} + '/' + kind, '')
const other = ${JSON.stringify(dir)} + '/' + { account: 'pr', pr: 'account', files: 'base', base: 'files' }[kind]
for (let i = 0; i < 100 && !fs.existsSync(other); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
if (!fs.existsSync(other)) return [1, '', kind + ' was asked alone']
if (kind === 'account') return api({ data: { viewer: { login: 'dev' } } })
return (() => { ${prApi('o', '1'.repeat(40), '2'.repeat(40))} })()`, async () => {
      const host = mockHost({ results: {
        'workspace.open': { opened: true }, 'editor.open': { opened: true },
        'project.list': { projects: [{ id: 'app', name: 'App', kind: 'git', path: root, hostId: 'local' }], truncated: false },
        'workspace.list': { workspaces: [{ id: 'w', projectId: 'app', kind: 'worktree', name: 'App', path: root, branch: 'main', hostId: 'local' }], truncated: false },
        'workspace.readContext': { workspaceId: 'w', displayName: 'App', branch: 'main', terminals: [] }
      } })
      await run(root, ['remote', 'add', 'origin', 'https://github.com/o/app.git'])
      const worker = await mountWorker(main, { host })
      try {
        assert.deepEqual(await worker.request('prs.open', { account: 'dev', key: 'o/app', number: 3 }), ok)
      } finally {
        await worker.deactivate()
      }
    })
  } finally {
    await Promise.all([root, dir].map((x) => rm(x, { recursive: true, force: true })))
  }
})

test("a write drops only its own PR's kept data, its reread is kept, and a read from before a write never is", async () => {
  type Loaded = { key: string; pr: { title: string } } | null
  const handlers: Record<string, (input: object, ctx: object) => Promise<Loaded>> = {}
  const { root, git } = await makeRepo()
  for (const [k, v] of [['remote.origin.url', 'https://github.com/o/app.git'], ['branch.feature.remote', 'origin'], ['branch.feature.merge', 'refs/pull/43/head']]) await git('config', k!, v!)
  const ws = { path: root, id: 'kept-data', name: 'kept-data' }
  githubRequests({ storage: { get: async () => null }, log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, {
    tabWs: async () => ws, tabPath: async () => '/review'
  } as never)
  const dir = await mkdtemp(join(tmpdir(), 'kept-data-'))
  const [held, reached, title] = ['held', 'reached', 'title'].map((x) => join(dir, x)) as [string, string, string]
  const tab = { panel: { id: 'tab' } }
  const of = (number: number) => ({ github: { owner: 'o', repo: 'app', number, url: `https://github.com/o/app/pull/${number}`, headSha: 'a', baseSha: 'b' }, review: `r${number}`, tag: `t${number}` })
  const load = async (n: number) => (await handlers['gh.load']!({ ...of(n), mode: 'force' }, tab))!
  const peek = async (n: number) => (await handlers['gh.peek']!(of(n), tab))?.pr.title
  let id = 0
  const write = (key: string, mutation: object) => handlers['gh.mutate']!({ key, id: `kept-${++id}`, viewer: 'dev', expectedHead: 'a', diff: { head: 'a', baseSha: 'b' }, pending: null, mutation }, tab)
  const viewed = { op: 'viewed', path: 'a.ts', viewed: true }, resolve = { op: 'resolve', threadId: 'T' }
  try {
    await writeFile(title, 'One')
    await withGh(`if (args[0] === 'config') return [0, 'dev']
if (args[0] === 'pr') return [0, JSON.stringify(args[1] === 'view' ? { url: 'https://github.com/o/app/pull/43', state: 'OPEN' } : [])]
if (args.at(-1) !== 'graphql' && !args.includes('--input')) return api({ full_name: 'o/app' })
const { query, variables } = JSON.parse(fs.readFileSync(0, 'utf8'))
if (query.startsWith('mutation')) return api({ data: {} })
const none = { nodes: [], pageInfo: { hasNextPage: false } }, title = fs.readFileSync(${JSON.stringify(title)}, 'utf8')
if (query.includes('reviewThreads') && fs.existsSync(${JSON.stringify(held)})) {
  fs.writeFileSync(${JSON.stringify(reached)}, '')
  for (let i = 0; i < 60 && fs.existsSync(${JSON.stringify(held)}); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
}
return api({ data: { viewer: { login: 'dev' }, repository: { pullRequest: { id: 'P' + variables?.number, number: variables?.number, title, state: 'OPEN', headRefOid: 'a', baseRefOid: 'b', reviews: none, reviewThreads: none, files: none } } } })`, async () => {
      const { key } = await load(41)
      await load(42)
      for (const mutation of [viewed, resolve]) {
        await write(key, mutation)
        assert.deepEqual([await peek(41), await peek(42)], [undefined, 'One'])
        await writeFile(title, mutation.op)
        await handlers['gh.reload']!({ key }, tab)
        assert.deepEqual([await peek(41), await peek(42)], [mutation.op, 'One'])
      }
      for (const read of [() => load(41), () => handlers['gh.reload']!({ key }, tab)]) for (const mutation of [viewed, resolve]) {
        await writeFile(held, '')
        const old = read().catch((e: Error) => e)
        await until(() => readFile(reached, 'utf8').then(() => true, () => false), 'the read is on its way')
        await write(key, mutation)
        await Promise.all([rm(held), rm(reached)])
        await old
        assert.deepEqual([await peek(41), await peek(42)], [undefined, 'One'])
      }
      // A branch's read does not say yet whose it is: this one is of the PR marked Viewed meanwhile.
      const branch = { repo: { head: 'feature', base: 'main', workspacePath: root }, review: 'branch', tag: 'branch' }
      const { key: own } = await load(43)
      await writeFile(held, '')
      const read = handlers['gh.load']!({ ...branch, mode: 'force' }, tab)
      await until(() => readFile(reached, 'utf8').then(() => true, () => false), 'the branch read is on its way')
      await write(own, viewed)
      await Promise.all([rm(held), rm(reached)])
      assert.equal((await read)?.pr.title, 'resolve')
      assert.equal(await handlers['gh.peek']!(branch, tab), null)
      await handlers['gh.load']!({ ...branch, mode: 'force' }, tab)
      assert.equal((await handlers['gh.peek']!(branch, tab))?.pr.title, 'resolve')
    })
  } finally {
    await Promise.all([dir, root].map((x) => rm(x, { recursive: true, force: true })))
  }
})

test('새로고침 with new commits reads the threads once: the new diff takes the ones just read, unless a write came between', async () => {
  const handlers: Record<string, (input: object, ctx: object) => Promise<{ key: string; pr: { headSha: string; mergeBase?: string }; threads: number; first: { threads: { items: { id: string }[] } } }>> = {}
  const dir = await mkdtemp(join(tmpdir(), 'carry-'))
  const log = join(dir, 'reads')
  const ws = { path: dir, id: 'carry', name: 'carry' }
  githubRequests({ storage: { get: async () => null }, log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f) } } as unknown as OrcaWorkerApi, { tabWs: async () => ws, tabPath: async () => '/review' } as never)
  const tab = { panel: { id: 'tab' } }
  const [was, head] = ['a'.repeat(40), 'c'.repeat(40)] as [string, string]
  const of = (headSha: string, more: object = {}) => ({ github: { owner: 'o', repo: 'app', number: 51, url: 'https://github.com/o/app/pull/51', headSha, baseSha: 'b' }, review: 'r51', tag: 't51', ...more })
  const reads = async (run: () => Promise<unknown>) => {
    await writeFile(log, '')
    const out = await run()
    return [await readFile(log, 'utf8'), out] as const
  }
  try {
    await withGh(`if (args[0] === 'config') return [0, 'dev']
const { query, variables } = JSON.parse(fs.readFileSync(0, 'utf8'))
if (query.startsWith('mutation')) return api({ data: { markFileAsViewed: { clientMutationId: null } } })
if (query.includes('reviewThreads')) fs.appendFileSync(${JSON.stringify(log)}, 'T')
const page = (nodes) => ({ nodes, pageInfo: { hasNextPage: false } })
return api({ data: { viewer: { login: 'dev' }, repository: { pullRequest: { id: 'P', number: 51, title: 'T', state: 'OPEN', headRefOid: '${head}', baseRefOid: 'b', reviews: page([]), reviewThreads: page([{ id: 'T1', path: 'a.ts', comments: page([]) }]), files: page([]) } } } })`, async () => {
      const press = () => handlers['gh.load']!(of(was, { mode: 'force' }), tab)
      const { key } = await press()
      const [read, next] = await reads(() => handlers['gh.load']!(of(head, { mode: 'restore', carry: key }), tab))
      const loaded = next as Awaited<ReturnType<typeof press>>
      assert.deepEqual([read, loaded.threads, loaded.first.threads.items[0]!.id, loaded.pr.headSha], ['', 1, 'T1', head])
      assert.notEqual(loaded.key, key, 'the new diff has a load of its own: its writes and its tab state go by it')
      // Kept for the tab's next draw like any other load.
      assert.equal((await handlers['gh.peek']!(of(head), tab))?.pr.headSha, head)
      // A write in between: they are read again.
      const again = await press()
      await handlers['gh.mutate']!({ key: again.key, id: 'between', viewer: 'dev', expectedHead: head, diff: { head, baseSha: 'b' }, pending: null, mutation: { op: 'viewed', path: 'a.ts', viewed: true } }, tab)
      assert.equal((await reads(() => handlers['gh.load']!(of(head, { mode: 'restore', carry: again.key }), tab)))[0], 'T')
      // Of another head than the new diff's: read again too.
      const third = await press()
      assert.equal((await reads(() => handlers['gh.load']!(of('d'.repeat(40), { mode: 'restore', carry: third.key }), tab)))[0], 'T')
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a PR opened from the sidebar, by URL or for a new workspace makes its project the most recent', async () => {
  const { root, git } = await makeRepo()
  const workspace = { id: 'w', projectId: 'app', kind: 'worktree', name: 'App', path: root, branch: 'main', hostId: 'local' }
  const host = mockHost({ results: {
    'workspace.open': { opened: true }, 'editor.open': { opened: true },
    'project.list': { projects: [{ ...workspace, id: 'app', kind: 'git' }], truncated: false },
    'workspace.list': { workspaces: [workspace], truncated: false },
    'workspace.readContext': { workspaceId: 'w', displayName: 'App', branch: 'main', terminals: [] }
  } })
  try {
    await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
    const worker = await mountWorker(main, { host })
    try {
      const recent = async () => (await worker.request('prs.order', {})).recent
      await withGh(`if (args.at(-1) === 'graphql') return api({ data: { viewer: { login: 'dev' } } })
${prApi('o', '1'.repeat(40), '2'.repeat(40))}`, async () => {
        assert.deepEqual(await worker.request('prs.open', { account: 'dev', key: 'o/app', number: 3 }), { ok: true, value: 'o/app#3' })
        assert.deepEqual(await recent(), ['o/app'])
        await worker.command('review.openPr', 'https://github.com/O/lib/pull/3')
        assert.deepEqual(await recent(), ['o/lib', 'o/app'])
        const opened: string[] = []
        await openCreatedPr({ log: () => {}, settings: { get: async () => true }, host: { call: async () => ({ opened: true }) } } as unknown as OrcaWorkerApi, {
          resolveWorkspace: async () => ({ id: 'w', name: 'w', path: root }), openInEditor: async () => {}, tabWs: async () => assert.fail('no tab'),
          opened: ref => void opened.push(`${ref.owner}/${ref.repo}`)
        }, { workspaceId: 'new', kind: 'worktree', path: root, branch: 'feature' }, new Set(), async () => ({ owner: 'o', repo: 'auto', number: 3 }))
        assert.deepEqual(opened, ['o/auto'])
      })
    } finally {
      await worker.deactivate()
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a PR opened again from its kept file makes its project the most recent', async () => {
  await keptSidebar(async ({ worker, press, opened }) => {
    assert.deepEqual(await press(), ok)
    await worker.command('review.openPr', 'https://github.com/o/lib/pull/3')
    assert.deepEqual((await worker.request('prs.order', {})).recent, ['o/lib', 'o/app'])
    assert.deepEqual(await press(), ok)
    assert.equal(opened().at(-1), KEPT)
    assert.equal(worker.posts.filter((x) => x.event === 'gh.reopened').length, 1)
    assert.deepEqual((await worker.request('prs.order', {})).recent, ['o/app', 'o/lib'])
  })
})
