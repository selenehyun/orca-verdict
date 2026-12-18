// A workspace Orca creates (its worktree palette's smart create from a PR, or any create) gets that PR's
// review: once, in the background, only for a worktree whose branch heads an open PR, and not when off.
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
  const deps = { resolveWorkspace: async () => ({ id: 'ws', name: 'ws', path: '/w', branch: 'b', hostId: 'local', kind: 'worktree' }) as never, openInEditor: async () => {} }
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
  await openQuietly(orca)({ id: 'ws-new' } as never, '.orca/reviews/gh-x.orcareview')
  assert.deepEqual(calls, [{ method: 'editor.open', params: { workspaceId: 'ws-new', path: '.orca/reviews/gh-x.orcareview' } }])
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
    await new Promise((r) => setTimeout(r, 1500))
    assert.deepEqual(host.callsOf('editor.open'), [])
  } finally {
    await worker.deactivate()
    await rm(root, { recursive: true, force: true })
  }
})

test('while "로컬 워크트리로 열기" creates, the auto-open stands back (it opens the review itself)', async () => {
  const { holdAutoOpen } = await import('./pr-local')
  const { orca, deps } = fake()
  holdAutoOpen.n++
  try {
    assert.equal(await openCreatedPr(orca, deps, event(), new Set(), async () => ref, async () => (assert.fail('opened twice'), 'x')), undefined)
  } finally {
    holdAutoOpen.n--
  }
})

test('opening a PR again: same head refreshes in place; the person’s work on another head is never rewritten', async () => {
  const { nextRound } = await import('./gh-worker')
  const { patchHunks } = await import('./github')
  const { serializeReview } = await import('./format')
  const gh = { url: 'https://github.com/o/r/pull/1', owner: 'o', repo: 'r', number: 1, headSha: '1'.repeat(40), baseSha: 'b'.repeat(40) }
  const fresh = { version: 4, id: 'gh-o-r-1', title: '#1 new', summary: '', status: 'open', files: [{ path: 'a.ts', hunks: patchHunks('@@ -1,3 +1,3 @@\n keep\n-old\n+new\n ctx') }, { path: 'img.png', status: 'added', hunks: [], note: 'binary' }], findings: [], notes: [], github: gh } as never as import('./format').Review
  const note = { id: 'n1', file: 'a.ts', line: 2, text: 'mine', at: '2026-01-01T00:00:00Z' }
  const old = serializeReview({ ...fresh, title: '#1 old', status: 'submitted', notes: [note] })
  const same = nextRound(fresh, old)!
  assert.equal(same.title, '#1 new')
  assert.equal(same.status, 'submitted')
  assert.deepEqual(same.notes.map((n) => n.text), ['mine'])
  const pushed = { ...fresh, github: { ...gh, headSha: '2'.repeat(40) } }
  assert.equal(nextRound(pushed, old), undefined, 'kept: the new head gets its own file')
  assert.equal(nextRound(pushed, serializeReview(fresh)), pushed, 'an untouched file is simply replaced')
  const baseMoved = nextRound({ ...fresh, github: { ...gh, baseSha: 'c'.repeat(40) } }, old)!
  assert.deepEqual([baseMoved.github!.baseSha, baseMoved.notes.length], ['c'.repeat(40), 1], 'a moved base tip with the same diff refreshes in place')
  assert.equal(nextRound({ ...fresh, files: [{ path: 'b.ts', hunks: [] }] }, old), undefined, 'a retarget that changes the diff is another round')
  const relabelled = nextRound({ ...fresh, files: fresh.files.map((f) => (f.note ? { ...f, note: 'renamed' as const } : f)) }, old)!
  assert.deepEqual([relabelled.files[1].note, relabelled.notes.length], ['renamed', 1], 'a label the build changes is not another diff, and it is taken')
  const unread = nextRound({ ...fresh, files: [{ path: 'a.ts', hunks: [], note: 'missing' as const }, fresh.files[1]] }, old)!
  assert.deepEqual([unread.files[0].hunks!.length, unread.notes.length], [1, 1], 'a file not read this time keeps its lines; the work stays in place')
  assert.equal(nextRound(pushed, serializeReview({ ...fresh, verdict: 'ok' })), undefined, 'an agent verdict is work too')
  assert.equal(nextRound(fresh, 'not json'), undefined, 'a file that does not parse is kept')
  assert.equal(nextRound(fresh), fresh)
})
