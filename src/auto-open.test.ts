// A workspace Orca creates (its worktree palette's smart create from a PR, or any create) gets that PR's
// review: once, in the background, only for a worktree whose branch heads an open PR, and not when off.
import { REVIEW_EXT } from './build.mjs'
import type { OrcaWorkerApi } from 'orca/worker'
import { assert, test } from 'orca/testing'
import { openCreatedPr, openQuietly } from './gh-worker'

const ref = { owner: 'selenehyun', repo: 'verdict-sandbox', number: 1 }
function fake(settings: Record<string, unknown> = {}) {
  const calls: { method: string; params: unknown }[] = []
  const orca = {
    settings: { get: async (k: string) => settings[k] },
    host: { call: async (method: string, params: unknown) => (calls.push({ method, params }), { opened: true }) }
  } as unknown as OrcaWorkerApi
  const deps = { resolveWorkspace: async () => ({ id: 'ws', name: 'ws', path: '/w', branch: 'b', hostId: 'local', kind: 'worktree' }) as never, openInEditor: async () => {}, tabWs: async () => assert.fail('no tab') }
  return { orca, deps, calls }
}
const event = (over = {}) => ({ workspaceId: 'ws-new', kind: 'worktree', path: '/repo/.worktrees/fix-x', branch: 'fix/x', ...over })

test('a new worktree on an open PR branch opens that PR, once per workspace', async () => {
  const { orca, deps } = fake()
  const asked: string[][] = []
  const opened: unknown[] = []
  const seen = new Set<string>()
  const run = () => openCreatedPr(orca, deps, event(), seen, async (cwd, branch) => (asked.push([cwd, branch]), ref), async (r, path) => (opened.push([r, path]), 'rel'))
  assert.equal(await run(), 'rel')
  assert.equal(await run(), undefined)
  assert.deepEqual(asked, [['/repo/.worktrees/fix-x', 'fix/x']])
  assert.deepEqual(opened, [[ref, '/repo/.worktrees/fix-x']])
})

test('no PR, a folder, an odd branch, or the setting off: nothing, silently', async () => {
  const never = async () => (assert.fail('opened'), 'x')
  const { orca, deps } = fake()
  assert.equal(await openCreatedPr(orca, deps, event(), new Set(), async () => undefined, never), undefined)
  let asked = 0
  const count = async () => (asked++, ref)
  assert.equal(await openCreatedPr(orca, deps, event({ kind: 'folder', branch: '' }), new Set(), count, never), undefined)
  assert.equal(await openCreatedPr(orca, deps, event({ branch: '-x' }), new Set(), count, never), undefined)
  const off = fake({ autoOpenPr: false })
  assert.equal(await openCreatedPr(off.orca, off.deps, event(), new Set(), count, never), undefined)
  assert.equal(asked, 0)
})

test('the review opens without showing the workspace (no workspace.open)', async () => {
  const { orca, calls } = fake()
  await openQuietly(orca)({ id: 'ws-new' } as never, `.orca/reviews/gh-x${REVIEW_EXT}`)
  assert.deepEqual(calls, [{ method: 'editor.open', params: { workspaceId: 'ws-new', path: `.orca/reviews/gh-x${REVIEW_EXT}` } }])
})

test('the worker handles workspace.create.after: a repo with no PR opens nothing and Orca goes on', async () => {
  const { mockHost, mountWorker } = await import('orca/testing')
  const { makeRepo } = await import('./test-repo')
  const { rm } = await import('node:fs/promises')
  const main = await import('./worker')
  const { root } = await makeRepo()
  const host = mockHost({ results: { 'workspace.list': { workspaces: [{ id: 'ws-new', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false }, 'editor.open': { opened: true } } })
  const worker = await mountWorker(main, { host })
  try {
    const decision = await worker.hooks.fire('workspace.create.after', { workspaceId: 'ws-new', kind: 'worktree', path: root, branch: 'feature' })
    assert.equal(decision.kind, 'continue')
    await new Promise((r) => setTimeout(r, 1500)) // before a "nothing" check: load can only make it pass wrongly
    assert.deepEqual(host.callsOf('editor.open'), [])
  } finally {
    await worker.deactivate()
    await rm(root, { recursive: true, force: true })
  }
})

test('while "로컬 워크트리로 열기" creates, the auto-open waits: its workspace is skipped, any other still opens', async () => {
  const { holdAutoOpen } = await import('./pr-local')
  const { orca, deps } = fake()
  const seen = new Set<string>()
  let made!: () => void
  const create = new Promise<void>((r) => (made = () => (seen.add('ws-new'), r())))
  holdAutoOpen.add(create)
  try {
    const ours = openCreatedPr(orca, deps, event(), seen, async () => ref, async () => (assert.fail('opened twice'), 'x'))
    const other = openCreatedPr(orca, deps, event({ workspaceId: 'ws-2' }), seen, async () => ref, async () => 'rel')
    made()
    assert.deepEqual([await ours, await other], [undefined, 'rel'])
  } finally {
    holdAutoOpen.delete(create)
  }
})

test('opening a PR again: same head refreshes in place; the person’s work on another head is never rewritten', async () => {
  const { mkdtempSync, readFileSync, writeFileSync } = await import('node:fs')
  const { chmod, rm } = await import('node:fs/promises')
  const { run } = await import('./git')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { openPullRequest } = await import('./gh-worker')
  const { parseReview, serializeReview } = await import('./format')
  // A fake gh on PATH answering `gh api --include` from a state file: the PR's head, base and patch.
  const bin = mkdtempSync(join(tmpdir(), 'fake-gh-'))
  const state = join(bin, 'state.json')
  writeFileSync(join(bin, 'gh'), `#!${process.execPath}
const s = JSON.parse(require('fs').readFileSync(${JSON.stringify(state)}, 'utf8'))
const path = process.argv[process.argv.length - 1]
const body = path.includes('/files') ? [{ filename: 'a.ts', status: 'modified', additions: 1, deletions: 1, changes: 2, patch: s.patch }]
  : path.includes('/compare/') ? { merge_base_commit: { sha: '0'.repeat(40) } }
  : { title: s.title, body: null, html_url: 'https://github.com/o/r/pull/1', changed_files: 1, head: { sha: s.head }, base: { sha: s.base, ref: 'main' } }
process.stdout.write('HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n' + JSON.stringify(body))
`)
  await chmod(join(bin, 'gh'), 0o755)
  const ws = mkdtempSync(join(tmpdir(), 'pr-again-'))
  await run(ws, ['init', '-q'])
  const path0 = process.env.PATH
  process.env.PATH = `${bin}:${path0}`
  const patch = '@@ -1,3 +1,3 @@\n keep\n-old\n+new\n ctx'
  const open = async (over: Record<string, string> = {}) => {
    writeFileSync(state, JSON.stringify({ title: 'new', head: '1'.repeat(40), base: 'b'.repeat(40), patch, ...over }))
    return openPullRequest({ log: () => {} } as unknown as OrcaWorkerApi, { resolveWorkspace: async () => ({ id: 'w', name: 'w', path: ws }), openInEditor: async () => {}, tabWs: async () => assert.fail('no tab') }, { owner: 'o', repo: 'r', number: 1 }, ws)
  }
  const dir = join(ws, '.orca', 'reviews')
  const read = (rel: string) => {
    const r = parseReview(readFileSync(join(ws, rel), 'utf8'))
    if (!r.ok) throw new Error(r.errors.join('\n'))
    return r.review
  }
  const put = (edit: (r: ReturnType<typeof read>) => object) => writeFileSync(join(dir, `gh-o-r-1${REVIEW_EXT}`), serializeReview(edit(read(`.orca/reviews/gh-o-r-1${REVIEW_EXT}`)) as never))
  try {
    const first = `.orca/reviews/gh-o-r-1${REVIEW_EXT}`
    assert.deepEqual(await Promise.all([open(), open(), open()]), [first, first, first], 'opened at once: one file, the others refresh it')
    const note = { id: 'n1', file: 'a.ts', line: 2, text: 'mine', at: '2026-01-01T00:00:00Z' }
    put((r) => ({ ...r, title: '#1 old', status: 'submitted', notes: [note] }))
    assert.equal(await open(), first, 'same head and diff: refreshed in place')
    assert.deepEqual([read(first).title, read(first).status, read(first).notes.map((n) => n.text)], ['#1 new', 'submitted', ['mine']])
    assert.equal(await open({ base: 'c'.repeat(40) }), first, 'a moved base tip with the same diff refreshes in place')
    assert.deepEqual([read(first).github!.baseSha, read(first).notes.length], ['c'.repeat(40), 1])
    assert.equal(await open({ head: '2'.repeat(40) }), `.orca/reviews/gh-o-r-1-2222222${REVIEW_EXT}`, 'kept: the new head gets its own file')
    assert.equal(read(first).github!.headSha, '1'.repeat(40))
    assert.equal(await open({ patch: '@@ -1,2 +1,2 @@\n-x\n+y\n z' }), `.orca/reviews/gh-o-r-1-1111111${REVIEW_EXT}`, 'another diff on the same head is another round')
    put((r) => ({ ...r, status: 'open', notes: [], verdict: 'ok' }))
    assert.equal(await open({ head: '3'.repeat(40) }), `.orca/reviews/gh-o-r-1-3333333${REVIEW_EXT}`, 'an agent verdict is work too')
    put((r) => ({ ...r, verdict: undefined }))
    assert.equal(await open({ head: '4'.repeat(40) }), first, 'an untouched file is simply replaced')
    assert.equal(read(first).github!.headSha, '4'.repeat(40))
    writeFileSync(join(dir, `gh-o-r-1${REVIEW_EXT}`), 'not json')
    assert.equal(await open({ head: '5'.repeat(40) }), `.orca/reviews/gh-o-r-1-5555555${REVIEW_EXT}`, 'a file that does not parse is kept')
    assert.equal(readFileSync(join(dir, `gh-o-r-1${REVIEW_EXT}`), 'utf8'), 'not json')
    writeFileSync(join(dir, `gh-o-r-1${REVIEW_EXT}`), serializeReview({ ...read(`.orca/reviews/gh-o-r-1-5555555${REVIEW_EXT}`), github: undefined }))
    assert.equal(await open({ head: '6'.repeat(40) }), `.orca/reviews/gh-o-r-1-6666666${REVIEW_EXT}`, 'a local review under this name is never replaced')
  } finally {
    process.env.PATH = path0
    for (const d of [bin, ws]) await rm(d, { recursive: true, force: true })
  }
})

test('opening an existing PR from another workspace keeps the same file, including auto-open', async () => {
  const { mkdtemp, mkdir, readFile, readdir, realpath, rm, writeFile } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const { mockHost, mountWorker } = await import('orca/testing')
  const main = await import('./worker')
  const root = await realpath(await mkdtemp(join(tmpdir(), 'existing-pr-')))
  const a = join(root, 'a'), b = join(root, 'b')
  const rel = `saved${REVIEW_EXT}`
  const sample = JSON.stringify({
    version: 4, id: 'saved', title: 'Saved review', files: [{ path: 'a.ts', hunks: [] }], findings: [],
    github: { ...ref, url: `https://github.com/${ref.owner}/${ref.repo}/pull/${ref.number}`, headSha: 'a'.repeat(40), baseSha: 'b'.repeat(40) }
  })
  let worker
  try {
    await Promise.all([mkdir(a), mkdir(b)])
    await writeFile(join(a, rel), sample)
    const workspaces = [a, b].map((path, i) => ({ id: i ? 'B' : 'A', kind: 'folder', name: i ? 'B' : 'A', path, branch: '', hostId: 'local' }))
    const host = mockHost({ results: {
      'workspace.list': { workspaces, truncated: false },
      'workspace.readContext': { workspaceId: 'B', displayName: 'B', branch: '', terminals: [] },
      'workspace.open': { opened: true },
      'editor.open': { opened: true }
    } })
    worker = await mountWorker(main, { host })
    assert.equal(await worker.command('review.openPr', { url: `https://github.com/${ref.owner}/${ref.repo}/pull/${ref.number}` }), `Opened ${rel}`)
    assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'A' }])
    assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'A', path: rel }])
    assert.deepEqual(await readdir(b), [])
    assert.equal(await readFile(join(a, rel), 'utf8'), sample)
  } finally {
    await worker?.deactivate()
    await rm(root, { recursive: true, force: true })
  }

  const { orca, deps, calls } = fake()
  const target = { id: 'A', name: 'A', path: '/other' }
  Object.assign(orca, { log() {}, panels: { post() {} } })
  const auto = await openCreatedPr(orca, {
    ...deps, existingPr: async () => ({ ws: target, rel }),
    openedElsewhere: () => assert.fail('background open should not announce a move')
  }, event(), new Set(), async () => ref)
  assert.equal(auto, rel)
  assert.deepEqual(calls, [{ method: 'editor.open', params: { workspaceId: 'A', path: rel } }])
})
