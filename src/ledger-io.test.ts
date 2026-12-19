import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { excludeReviews, ledgerBranch, ledgerPath, readLedger, syncedLedger } from './ledger-io'

const git = (cwd: string, ...args: string[]) =>
  new Promise<string>((resolve, reject) => execFile('git', ['-C', cwd, ...args], (e, out) => (e ? reject(e) : resolve(out))))
const temps: string[] = []
const temp = async (name: string) => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), `verdict-${name}-`)))
  temps.push(dir)
  return dir
}
const repo = async () => {
  const root = await temp('exclude')
  await git(root, 'init', '-q')
  return root
}
const exclude = (root: string) => readFile(join(root, '.git', 'info', 'exclude'), 'utf8')
/** What `git status` lists once a review file is written in `ws`. */
const statusWithReview = async (ws: string) => {
  await mkdir(join(ws, '.orca', 'reviews'), { recursive: true })
  await writeFile(join(ws, '.orca', 'reviews', 'a.orcareview'), '{}')
  return (await git(ws, 'status', '--porcelain', '-uall')).trim()
}
const cleanup = () => Promise.all(temps.splice(0).map((d) => rm(d, { recursive: true, force: true })))

test('excludeReviews: creates info/ and the exclude file when absent', async () => {
  try {
    const root = await repo()
    await rm(join(root, '.git', 'info'), { recursive: true, force: true })
    await excludeReviews(root)
    assert.equal(await exclude(root), '.orca/reviews/\n')
    assert.equal(await statusWithReview(root), '')
  } finally {
    await cleanup()
  }
})

test('excludeReviews: keeps other content, adds a trailing newline, and adds nothing when already ignored', async () => {
  try {
    const root = await repo()
    await writeFile(join(root, '.git', 'info', 'exclude'), '# mine\n*.log')
    await excludeReviews(root)
    assert.equal(await exclude(root), '# mine\n*.log\n.orca/reviews/\n')
    for (const line of ['/.orca/reviews\n', '.orca/\n']) {
      const other = await repo()
      await writeFile(join(other, '.git', 'info', 'exclude'), line)
      await excludeReviews(other)
      assert.equal(await exclude(other), line)
    }
  } finally {
    await cleanup()
  }
})

test('excludeReviews: a rule for review files only does not cover the ledger beside them', async () => {
  try {
    const root = await repo()
    await writeFile(join(root, '.git', 'info', 'exclude'), '*.orcareview\n')
    await excludeReviews(root)
    assert.equal(await exclude(root), '*.orcareview\n.orca/reviews/\n')
  } finally {
    await cleanup()
  }
})

test('excludeReviews: a linked worktree writes the shared exclude; a subfolder gets its path; a plain folder is skipped', async () => {
  try {
    const root = await repo()
    await git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init')
    const wt = join(await temp('wt'), 'wt')
    await git(root, 'worktree', 'add', '-q', wt)
    await excludeReviews(wt)
    assert.ok((await exclude(root)).split('\n').includes('.orca/reviews/'))
    await writeFile(join(wt, 'x.orcareview'), '{}')
    assert.equal(await statusWithReview(wt), '?? x.orcareview')
    const sub = join(wt, 'packages', 'app')
    await mkdir(sub, { recursive: true })
    await excludeReviews(sub)
    assert.ok((await exclude(root)).endsWith('\npackages/app/.orca/reviews/\n'))
    assert.equal(await statusWithReview(sub), '?? x.orcareview')
    await git(root, 'worktree', 'remove', '--force', wt)
    const plain = await temp('plain')
    await excludeReviews(plain, () => assert.fail('a plain folder logs nothing'))
  } finally {
    await cleanup()
  }
})

test('a review of refs/heads/feature uses the feature ledger, also for a review submitted on it and synced later', async () => {
  try {
    const root = await repo()
    await git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'a')
    await git(root, 'branch', 'feature')
    assert.equal(await ledgerBranch(root, { head: 'refs/heads/feature' }), 'feature')
    const dir = join(root, '.orca', 'reviews')
    await mkdir(dir, { recursive: true })
    const review = { version: 4, id: 'r1', title: 'R', status: 'submitted', repo: { base: 'main', head: 'refs/heads/feature' }, files: [{ path: 'a.ts' }], notes: [], findings: [{ id: 'f1', severity: 'major', file: 'a.ts', line: 1, title: 'T', message: 'M', thread: [], decision: { state: 'dismissed', reason: 'false-positive', at: '2026-01-01T00:00:00.000Z', submitted: true } }] }
    await writeFile(join(dir, 'r1.orcareview'), JSON.stringify(review))
    assert.deepEqual((await syncedLedger(root, 'feature')).entries.map((e) => e.id), ['r1/f1'])
  } finally {
    await cleanup()
  }
})

test('an older full-name and doubled-prefix ledger merge into the branch’s own once: newer wins, a taken-back decision stays out', async () => {
  try {
    const root = await repo()
    await git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'a')
    await git(root, 'branch', 'feature')
    const dir = join(root, '.orca', 'reviews')
    await mkdir(dir, { recursive: true })
    const entry = (id: string, at: string, text: string) => ({ id, findingId: id.split('/')[1], file: 'a.ts', line: 1, title: 'T', state: 'dismissed', text, commit: 'HEAD', at })
    const ledger = (branch: string, entries: unknown[]) => writeFile(ledgerPath(root, branch), JSON.stringify({ schema: 'orca-review-decisions/1', branch, entries }))
    await ledger('feature', [entry('r1/f1', '2026-01-01T00:00:00Z', 'own'), entry('r5/f5', '2026-01-03T00:00:00Z', 'own')])
    await ledger('refs/heads/feature', [entry('r1/f1', '2026-01-02T00:00:00Z', 'old newer'), entry('r2/f2', '2026-01-01T00:00:00Z', 'old'), entry('r3/f3', '2026-01-01T00:00:00Z', 'old'), entry('r5/f5', '2026-01-01T00:00:00Z', 'old older')])
    await ledger('refs/heads/refs/heads/feature', [entry('r4/f4', '2026-01-01T00:00:00Z', 'doubled')])
    // r3's review was since accepted and sent: its dismissal was taken back.
    const r3 = { version: 4, id: 'r3', title: 'R', status: 'submitted', repo: { base: 'main', head: 'feature' }, files: [{ path: 'a.ts' }], notes: [], findings: [{ id: 'f3', severity: 'major', file: 'a.ts', line: 1, title: 'T', message: 'M', thread: [], decision: { state: 'accepted', at: '2026-01-02T00:00:00.000Z', submitted: true } }] }
    await writeFile(join(dir, 'r3.orcareview'), JSON.stringify(r3))
    const l = await readLedger(root, 'feature')
    assert.deepEqual(l.entries.map((e) => `${e.id} ${e.text}`), ['r1/f1 old newer', 'r5/f5 own', 'r2/f2 old', 'r4/f4 doubled'])
    assert.deepEqual(l.migrated, ['refs/heads/feature', 'refs/heads/refs/heads/feature'])
    // Merged once: an entry dropped from the branch's ledger since does not come back from the old file.
    await writeFile(ledgerPath(root, 'feature'), JSON.stringify({ ...l, entries: l.entries.filter((e) => e.id !== 'r2/f2') }))
    assert.deepEqual((await readLedger(root, 'feature')).entries.map((e) => e.id), ['r1/f1', 'r5/f5', 'r4/f4'])
  } finally {
    await cleanup()
  }
})
