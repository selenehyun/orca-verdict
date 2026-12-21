import { LEDGER_PREFIX, REVIEW_EXT } from './build.mjs'
import { execFile } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { parseReview, type Review, serializeReview } from './format'
import { addEntries, branchOf, emptyLedger, excludeReviews, ledgerBranch, type LedgerEntry, ledgerName, ledgerPath, nearbyDecisions, readLedger, recordDecisions, syncedLedger } from './ledger-io'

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
  await writeFile(join(ws, '.orca', 'reviews', `a${REVIEW_EXT}`), '{}')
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
    await writeFile(join(root, '.git', 'info', 'exclude'), `*${REVIEW_EXT}\n`)
    await excludeReviews(root)
    assert.equal(await exclude(root), `*${REVIEW_EXT}\n.orca/reviews/\n`)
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
    await writeFile(join(wt, `x${REVIEW_EXT}`), '{}')
    assert.equal(await statusWithReview(wt), `?? x${REVIEW_EXT}`)
    const sub = join(wt, 'packages', 'app')
    await mkdir(sub, { recursive: true })
    await excludeReviews(sub)
    assert.ok((await exclude(root)).endsWith('\npackages/app/.orca/reviews/\n'))
    assert.equal(await statusWithReview(sub), `?? x${REVIEW_EXT}`)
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
    assert.equal(await branchOf(root, { repo: { base: 'main', head: 'refs/heads/feature' } }), 'feature')
    const dir = join(root, '.orca', 'reviews')
    await mkdir(dir, { recursive: true })
    const review = { version: 4, id: 'r1', title: 'R', status: 'submitted', repo: { base: 'main', head: 'refs/heads/feature' }, files: [{ path: 'a.ts' }], notes: [], findings: [{ id: 'f1', severity: 'major', file: 'a.ts', line: 1, title: 'T', message: 'M', thread: [], decision: { state: 'dismissed', reason: 'false-positive', at: '2026-01-01T00:00:00.000Z', submitted: true } }] }
    await writeFile(join(dir, `r1${REVIEW_EXT}`), JSON.stringify(review))
    assert.deepEqual((await syncedLedger(root, 'feature')).entries.map((e) => e.id), ['r1/f1'])
  } finally {
    await cleanup()
  }
})

test('a branch named refs/heads/feature keeps its own decisions apart from feature', async () => {
  try {
    const root = await repo()
    await git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'a')
    await git(root, 'branch', 'feature')
    await git(root, 'update-ref', 'refs/heads/refs/heads/feature', 'HEAD')
    const dismissed = (id: string, o: object) => {
      const r = parseReview(JSON.stringify({ version: 4, id, title: 'R', status: 'submitted', files: [{ path: 'a.ts' }], notes: [], findings: [{ id: 'f1', severity: 'major', file: 'a.ts', line: 1, title: 'T', message: 'M', thread: [], decision: { state: 'dismissed', reason: 'intended', at: '2026-01-01T00:00:00Z', submitted: true } }], ...o }))
      if (!r.ok) throw new Error(r.errors.join())
      return r.review
    }
    const dir = join(root, '.orca', 'reviews')
    await mkdir(dir, { recursive: true })
    const headSha = (await git(root, 'rev-parse', 'HEAD')).trim() // feature holds it too
    const odd = dismissed('odd', { repo: { base: 'main', head: 'refs/heads/refs/heads/feature', headSha } })
    await writeFile(join(dir, `odd${REVIEW_EXT}`), serializeReview(odd))
    await recordDecisions(root, odd)
    const ids = async (branch: string) => (await syncedLedger(root, branch)).entries.map((e) => e.id)
    assert.deepEqual([await ids('feature'), await ids('refs/heads/feature')], [[], ['odd/f1']])
    await writeFile(join(dir, `own${REVIEW_EXT}`), serializeReview(dismissed('own', { repo: { base: 'main', head: 'refs/heads/feature' } })))
    assert.deepEqual(await ids('feature'), ['own/f1'])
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
    await writeFile(join(dir, `r3${REVIEW_EXT}`), JSON.stringify(r3))
    await writeFile(join(dir, `r2-release${REVIEW_EXT}`), JSON.stringify({ ...r3, id: 'r2', branch: 'release', findings: [{ ...r3.findings[0], id: 'f2' }] }))
    const l = await readLedger(root, 'feature')
    assert.deepEqual(l.entries.map((e) => `${e.id} ${e.text}`), ['r1/f1 old newer', 'r5/f5 own', 'r2/f2 old', 'r4/f4 doubled'])
    assert.deepEqual(l.migrated, ['refs/heads/feature', 'refs/heads/refs/heads/feature'])
    // Its take-back is kept with the merge: once only an older copy of r3 is left, the dismissal stays out.
    const old = parseReview(JSON.stringify({ ...r3, findings: [{ ...r3.findings[0], decision: { state: 'dismissed', reason: 'intended', at: '2026-01-01T00:00:00Z', submitted: true } }] }))
    await rm(join(dir, `r3${REVIEW_EXT}`))
    assert.ok(old.ok && (await recordDecisions(root, old.review)).added === 0)
    // Merged once: an entry dropped from the branch's ledger since does not come back from the old file.
    await writeFile(ledgerPath(root, 'feature'), JSON.stringify({ ...l, entries: l.entries.filter((e) => e.id !== 'r2/f2') }))
    assert.deepEqual((await readLedger(root, 'feature')).entries.map((e) => e.id), ['r1/f1', 'r5/f5', 'r4/f4'])
  } finally {
    await cleanup()
  }
})

test('a stale copy of a review never brings back a dismissal the person took back, nor drops a newer one', async () => {
  try {
    const root = await repo()
    await git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'a')
    await git(root, 'branch', 'feature')
    const dir = join(root, '.orca', 'reviews')
    await mkdir(dir, { recursive: true })
    const review = (o: object) => JSON.stringify({ version: 4, id: 'r1', title: 'R', status: 'submitted', repo: { base: 'main', head: 'feature' }, files: [{ path: 'a.ts' }], notes: [], findings: [{ id: 'f1', severity: 'major', file: 'a.ts', line: 1, title: 'T', message: 'M', thread: [], ...o }] })
    const dismissed = (day: number) => ({ decision: { state: 'dismissed', reason: 'intended', at: `2026-01-0${day}T00:00:00Z`, submitted: true } })
    const accepted = (day: number) => ({ decision: { state: 'accepted', at: `2026-01-0${day}T00:00:00Z`, submitted: true } })
    const put = async (now: object, copy: object) => {
      await writeFile(join(dir, `r1${REVIEW_EXT}`), review(now))
      await writeFile(join(dir, `a-copy${REVIEW_EXT}`), review(copy))
    }
    const ids = async () => (await syncedLedger(root, 'feature')).entries.map((e) => `${e.id} ${e.at.slice(8, 10)}`)
    await put(dismissed(1), dismissed(1))
    assert.deepEqual(await ids(), ['r1/f1 01'])
    await put(accepted(2), dismissed(1))
    const before = await readFile(ledgerPath(root, 'feature'), 'utf8')
    await chmod(dir, 0o555)
    try {
      const view = await syncedLedger(root, 'feature')
      assert.deepEqual(view.entries, [])
      assert.ok(view.unread?.length)
      assert.equal(await readFile(ledgerPath(root, 'feature'), 'utf8'), before)
    } finally {
      await chmod(dir, 0o755)
    }
    assert.deepEqual(await ids(), [])
    assert.deepEqual(await ids(), [], 'nor on the next sync, with both files already read')
    await rm(join(dir, `r1${REVIEW_EXT}`))
    assert.deepEqual(await ids(), [], 'nor once only the old copy is left')
    // The first sync ever already keeps the take-back, with no entry of it to drop.
    await put(accepted(2), dismissed(1))
    await rm(ledgerPath(root, 'feature'))
    assert.deepEqual(await ids(), [])
    await rm(join(dir, `r1${REVIEW_EXT}`))
    assert.deepEqual(await ids(), [])
    // Three copies: one never decided does not hide when the decision was taken back.
    await rm(ledgerPath(root, 'feature'))
    assert.deepEqual(await ids(), ['r1/f1 01'])
    await put({}, accepted(2))
    await writeFile(join(dir, `z-old${REVIEW_EXT}`), review(dismissed(1)))
    assert.deepEqual(await ids(), [])
    await rm(join(dir, `a-copy${REVIEW_EXT}`))
    assert.deepEqual(await ids(), [])
    await rm(join(dir, `z-old${REVIEW_EXT}`))
    // Put back to undecided by undo: the time of the undo counts.
    await put({ undoneAt: '2026-01-04T00:00:00Z' }, dismissed(3))
    assert.deepEqual(await ids(), [])
    // The stale copy is the one that was accepted, or never decided.
    await put(dismissed(6), accepted(5))
    assert.deepEqual(await ids(), ['r1/f1 06'])
    await put(dismissed(6), {})
    assert.deepEqual(await ids(), ['r1/f1 06'])
    for (const copy of [accepted(5), {}]) {
      const stale = parseReview(review(copy))
      assert.ok(stale.ok && (await recordDecisions(root, stale.review)).added === 0)
      assert.deepEqual(await ids(), ['r1/f1 06'])
    }
    // The same dismissal put back by undo is still of the commit it was made on.
    const made = (await syncedLedger(root, 'feature')).entries[0].commit
    const renamed = join(dir, `renamed${REVIEW_EXT}`)
    await rm(join(dir, `r1${REVIEW_EXT}`))
    await writeFile(renamed, '{"id":"r1",')
    const undecided = parseReview(review({}))
    assert.ok(undecided.ok)
    assert.deepEqual(await ids(), [])
    assert.equal((await recordDecisions(root, undecided.review)).added, 0)
    assert.deepEqual((await readLedger(root, 'feature')).entries.map((e) => e.id), ['r1/f1'])
    await rm(renamed)
    await rm(join(dir, `a-copy${REVIEW_EXT}`))
    assert.deepEqual(await ids(), ['r1/f1 06'])
    await git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'b')
    await git(root, 'branch', '-f', 'feature')
    await put({ ...dismissed(6), undoneAt: '2026-01-08T00:00:00Z' }, accepted(7))
    const [back] = (await syncedLedger(root, 'feature')).entries
    assert.deepEqual([back.at, back.undoneAt, back.commit === made], ['2026-01-06T00:00:00Z', '2026-01-08T00:00:00Z', true])
  } finally {
    await cleanup()
  }
})

test('two entries made in the same millisecond: the same one stays in either order, and a take-back beats both; times compare as times', () => {
  const entry = (text: string, at: string): LedgerEntry => ({ id: 'r1/f1', findingId: 'f1', file: 'a.ts', line: 1, title: 'T', state: 'dismissed', text, commit: 'HEAD', at })
  const fold = (...list: LedgerEntry[]) => addEntries(emptyLedger('b'), list).ledger.entries.map((e) => e.text)
  const [a, b] = [entry('a', '2026-01-01T10:00:00Z'), entry('b', '2026-01-01T10:00:00.000Z')]
  assert.deepEqual([fold(a, b), fold(b, a)], [['b'], ['b']])
  assert.deepEqual([fold(b, entry('later', '2026-01-01T10:00:00.100Z')), fold(entry('later', '2026-01-01T10:00:00.100Z'), a)], [['later'], ['later']])
  assert.deepEqual(addEntries(emptyLedger('b'), [a, b], [{ id: 'r1/f1', at: '2026-01-01T10:00:00Z' }]).ledger.entries, [])
})

test('one decision in two copies at two places keeps the one it was made on, in whatever order the copies come', async () => {
  try {
    const root = await repo()
    const commit = async (message: string, day: number) => {
      const date = `2026-01-0${day}T00:00:00Z`
      await new Promise<void>((ok, no) => execFile('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', message], { env: { ...process.env, GIT_COMMITTER_DATE: date } }, (e) => (e ? no(e) : ok())))
      return (await git(root, 'rev-parse', 'HEAD')).trim()
    }
    // Made on line 1 of `a`; 새로고침 moved the finding to line 5 of `b`.
    const places = [[await commit('a', 1), 1], [await commit('b', 3), 5]] as const
    await git(root, 'branch', 'feature')
    const dir = join(root, '.orca', 'reviews')
    await mkdir(dir, { recursive: true })
    const review = ([headSha, line]: readonly [string, number], o: object = {}) => JSON.stringify({ version: 4, id: 'r1', title: 'R', status: 'submitted', repo: { base: 'main', head: 'feature', headSha }, files: [{ path: 'a.ts' }], notes: [], findings: [{ id: 'f1', severity: 'major', file: 'a.ts', line, title: 'T', message: 'M', thread: [], decision: { state: 'dismissed', reason: 'intended', at: '2026-01-02T00:00:00Z', submitted: true }, ...o }] })
    const kept = async () => (await syncedLedger(root, 'feature')).entries.map((e) => [e.line, e.commit, e.undoneAt])
    const [made, moved] = places
    const undone = { undoneAt: '2026-01-04T00:00:00Z' }
    for (const [first, second] of [[review(made), review(moved)], [review(moved), review(made)], [review(made), review(moved, undone)], [review(moved, undone), review(made)], [review(made, undone), review(moved)], [review([made[0], 5]), review(made)]]) {
      const want = [[1, made[0], (first! + second!).includes('undoneAt') ? '2026-01-04T00:00:00Z' : undefined]]
      // Both in one look, then one copy after the other was recorded.
      for (const together of [true, false]) {
        await rm(ledgerPath(root, 'feature'), { force: true })
        await rm(join(dir, `z${REVIEW_EXT}`), { force: true })
        await writeFile(join(dir, `a${REVIEW_EXT}`), first!)
        if (!together) await syncedLedger(root, 'feature')
        await writeFile(join(dir, `z${REVIEW_EXT}`), second!)
        assert.deepEqual(await kept(), want)
        assert.deepEqual(await kept(), want, 'and stays so')
      }
    }
    await rm(ledgerPath(root, 'feature'))
    await rm(join(dir, `z${REVIEW_EXT}`))
    await writeFile(join(dir, `a${REVIEW_EXT}`), review(moved))
    assert.deepEqual(await kept(), [[5, moved[0], undefined]])
    await writeFile(join(dir, `z${REVIEW_EXT}`), review(['', 1], undone))
    assert.deepEqual(await kept(), [[5, moved[0], '2026-01-04T00:00:00Z']])
  } finally {
    await cleanup()
  }
})

test('a decision in two copies on commits of one second keeps the place of the earlier commit in history', async () => {
  try {
    const root = await repo()
    const date = '2026-01-01T00:00:00Z'
    const commit = async (message: string) => {
      await new Promise<void>((ok, no) => execFile('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', message], { env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } }, (e) => (e ? no(e) : ok())))
      return (await git(root, 'rev-parse', 'HEAD')).trim()
    }
    // A line of commits: whichever hash sorts first, some child of it or parent is the wrong one by hash alone.
    const line: string[] = []
    for (const m of ['a', 'b', 'c', 'd', 'e', 'f']) line.push(await commit(m))
    await git(root, 'branch', 'feature')
    const dir = join(root, '.orca', 'reviews')
    await mkdir(dir, { recursive: true })
    const review = (headSha: string, at: number) => JSON.stringify({ version: 4, id: 'r1', title: 'R', status: 'submitted', repo: { base: 'main', head: 'feature', headSha }, files: [{ path: 'a.ts' }], notes: [], findings: [{ id: 'f1', severity: 'major', file: 'a.ts', line: at, title: 'T', message: 'M', thread: [], decision: { state: 'dismissed', reason: 'intended', at: '2026-01-02T00:00:00Z', submitted: true } }] })
    const child = line.findIndex((c, i) => i > 0 && c < line[i - 1]!)
    assert.ok(child > 0, 'a child whose hash sorts before its parent')
    await writeFile(join(dir, `a${REVIEW_EXT}`), review(line[child]!, 5))
    await writeFile(join(dir, `z${REVIEW_EXT}`), review(line[child - 1]!, 1))
    assert.deepEqual((await syncedLedger(root, 'feature')).entries.map((e) => [e.line, e.commit]), [[1, line[child - 1]]])

    const branches = []
    for (const name of ['side one', 'side two']) {
      await git(root, 'checkout', '-q', '--detach', line[0]!)
      const parent = await commit(name)
      branches.push({ parent, tip: await commit(name + ' tip') })
    }
    branches.sort((a, b) => a.tip.localeCompare(b.tip))
    const [first, second] = branches
    await rm(ledgerPath(root, 'feature'), { force: true })
    await writeFile(join(dir, `a${REVIEW_EXT}`), review(second!.tip, 5))
    await writeFile(join(dir, `z${REVIEW_EXT}`), review(first!.tip, 1))
    await writeFile(join(dir, `x${REVIEW_EXT}`), review(first!.parent, 2).replace('"id":"r1"', '"id":"r2"'))
    await writeFile(join(dir, `y${REVIEW_EXT}`), review(first!.tip, 3).replace('"id":"r1"', '"id":"r2"'))
    assert.deepEqual((await syncedLedger(root, 'feature')).entries.filter((e) => e.id === 'r1/f1').map((e) => [e.line, e.commit]), [[1, first!.tip]])
  } finally {
    await cleanup()
  }
})

test('the ledger takes only what was handed over: a decision an older tab marked submitted while another is on its way is neither an entry nor a take-back', async () => {
  try {
    const root = await repo()
    await git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'a')
    await git(root, 'branch', 'feature')
    const decided = (state: string, day: number, o: object = {}) => {
      const r = parseReview(JSON.stringify({ version: 4, id: 'r1', title: 'R', status: 'submitted', repo: { base: 'main', head: 'feature' }, files: [{ path: 'a.ts' }], notes: [], findings: [{ id: 'f1', severity: 'major', file: 'a.ts', line: 1, title: 'T', message: 'M', thread: [], decision: { state, ...(state === 'dismissed' ? { reason: 'intended' } : {}), at: `2026-01-0${day}T00:00:00Z`, submitted: true } }], ...o }))
      if (!r.ok) throw new Error(r.errors.join())
      return r.review
    }
    const ids = async (r: Review) => (await recordDecisions(root, r), (await readLedger(root, 'feature')).entries.map((e) => `${e.id} ${e.at.slice(8, 10)}`))
    assert.deepEqual(await ids(decided('dismissed', 2, { delivering: { key: 'v6;f1:accepted', gen: 'g' } })), [])
    assert.deepEqual(await ids(decided('dismissed', 2)), ['r1/f1 02'])
    assert.deepEqual(await ids(decided('accepted', 3, { delivering: { key: 'v6;f1:dismissed:why@intended/', gen: 'g' } })), ['r1/f1 02'])
    assert.deepEqual(await ids(decided('accepted', 3)), [])
  } finally {
    await cleanup()
  }
})

/** A review of `repo` with one finding, as an older build left it. */
const older = (id: string, status: string, o: object, decision?: object, f: object = {}): Review => {
  const r = parseReview(JSON.stringify({ version: 4, id, title: 'R', status, files: [{ path: 'a.ts' }], notes: [], findings: [{ id: 'f1', severity: 'major', file: 'a.ts', line: 1, title: 'T', message: 'M', thread: [], ...(decision ? { decision } : {}), ...f }], ...o }))
  if (!r.ok) throw new Error(r.errors.join())
  return r.review
}
const DISMISSED = { state: 'dismissed', reason: 'intended', at: '2026-01-01T00:00:00Z', submitted: true }

test('selection history keeps readable decisions and respects take-backs without repairing the ledger', async () => {
  try {
    const root = await repo()
    const dir = join(root, '.orca', 'reviews')
    await mkdir(dir, { recursive: true })
    const file = ledgerPath(root, 'main')
    const entry = { file: 'a.ts', line: 1, state: 'dismissed', at: '2026-01-01T00:00:00Z', commit: 'HEAD' }
    const raw = JSON.stringify({ ...emptyLedger('main'), dropped: { 'archived/f1': '2026-01-02T00:00:00Z' }, entries: [
      { ...entry, id: 'kept/f1', title: 'Kept decision', undoneAt: '2026-01-03T00:00:00Z' },
      { ...entry, id: 'legacy/f1', title: 'Latest effective decision', commit: undefined, undoneAt: '2026-01-05T00:00:00Z', endLine: { toString: null, valueOf: null } },
      { ...entry, id: 'withdrawn/f1', title: 'Withdrawn decision' },
      { ...entry, id: 'broken/f1', title: null, commit: undefined }
    ] })
    await writeFile(file, raw)
    const old = { branch: 'main', repo: { base: 'main', head: 'main' } }
    await writeFile(join(dir, `old${REVIEW_EXT}`), serializeReview(older('withdrawn', 'submitted', old, DISMISSED)))
    await writeFile(join(dir, `withdrawn${REVIEW_EXT}`), serializeReview(older('withdrawn', 'submitted', old, undefined, { undoneAt: '2026-01-02T00:00:00Z' })))
    await writeFile(join(dir, `archived-old${REVIEW_EXT}`), serializeReview(older('archived', 'submitted', { ...old, branch: undefined }, DISMISSED)))
    const restored = { ...DISMISSED, at: '2026-01-02T00:00:00Z' }
    await writeFile(join(dir, `restored${REVIEW_EXT}`), serializeReview(older('kept', 'submitted', old, restored, { title: 'Restored decision', undoneAt: '2026-01-04T00:00:00Z' })))
    await assert.rejects(readLedger(root, 'main'), /cannot be read/)
    assert.deepEqual((await nearbyDecisions(root, 'a.ts', 1, 1)).map((x) => [x.title, x.date]), [
      ['Latest effective decision', '2026-01-01T00:00:00Z'], ['Restored decision', '2026-01-02T00:00:00Z']
    ])
    assert.equal(await readFile(file, 'utf8'), raw)
  } finally {
    await cleanup()
  }
})

test('an older review of a commit or of HEAD resolves a unique owner at submission', async () => {
  try {
    const root = await repo()
    const commit = () => git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'a')
    await git(root, 'symbolic-ref', 'HEAD', 'refs/heads/main')
    await commit()
    await git(root, 'branch', 'release')
    const both = (await git(root, 'rev-parse', 'HEAD')).trim()
    await commit()
    const mine = (await git(root, 'rev-parse', 'HEAD')).trim()
    const dir = join(root, '.orca', 'reviews')
    await mkdir(dir, { recursive: true })
    const reviews = [older('both', 'submitted', { repo: { base: 'x', head: both } }, DISMISSED), older('sha', 'submitted', { repo: { base: 'x', head: mine } }, DISMISSED), older('head', 'submitted', { repo: { base: 'x', head: 'HEAD', headSha: mine } }, DISMISSED, { id: 'group/f1' })]
    for (const r of reviews) await writeFile(join(dir, `${r.id}${REVIEW_EXT}`), serializeReview(r))
    const ids = async (branch: string) => (await syncedLedger(root, branch)).entries.map((e) => e.id).sort()
    const copies = [`unrelated1${REVIEW_EXT}`, `unrelated2${REVIEW_EXT}`].map((name) => join(dir, name))
    for (const file of copies) await writeFile(file, '{"id":"unrelated","findings":null}')
    assert.deepEqual([await ids('main'), await ids('release')], [[], []])
    for (const file of copies) await rm(file)
    await assert.rejects(recordDecisions(root, reviews[0]!), /does not say which branch/)
    for (const r of reviews.slice(1)) await recordDecisions(root, { ...r, branch: (await branchOf(root, r, 'submit'))! })
    // A read does not reassign a review after the branch moves.
    await git(root, 'branch', 'later')
    await git(root, 'reset', '-q', '--hard', both)
    assert.deepEqual([await branchOf(root, reviews[1]!), await ids('later')], [undefined, []])
    await git(root, 'reset', '-q', '--hard', mine)
    await git(root, 'branch', '-D', 'later')
    // A remote's name is no branch of its own here: the branch that holds the commit.
    await git(root, 'update-ref', 'refs/remotes/origin/main', mine)
    assert.equal(await branchOf(root, { repo: { base: 'x', head: 'origin/main', headSha: mine } }, 'submit'), 'main')
    // A HEAD ledger that cannot be read is named, and stops no other.
    await writeFile(ledgerPath(root, 'HEAD'), '{')
    const prefix = String(LEDGER_PREFIX)
    const foreign = prefix ? ledgerName('HEAD').slice(prefix.length) : `.dev-${ledgerName('HEAD')}`
    await writeFile(join(dir, foreign), '{')
    const broken = join(dir, `broken${REVIEW_EXT}`)
    await writeFile(broken, '{')
    const l = await syncedLedger(root, 'main')
    assert.deepEqual(l.entries.map((e) => e.id).sort(), ['head/group/f1', 'sha/f1'])
    assert.ok(l.unread!.some((warning) => warning.includes(`broken${REVIEW_EXT} cannot be read`)))
    assert.equal(l.unread!.length, 1)
    await writeFile(broken, '{"id":"head","branch":"release","findings":null}')
    assert.deepEqual((await syncedLedger(root, 'main')).entries.map((e) => e.id).sort(), ['head/group/f1', 'sha/f1'])
    await writeFile(broken, '{"id":"head","branch":"main","findings":null}')
    assert.deepEqual((await syncedLedger(root, 'main')).entries.map((e) => e.id), ['sha/f1'])
    await rm(broken)
    await rm(ledgerPath(root, 'HEAD'))
    // The unrecorded review can be assigned at submission once there is a unique holder.
    await git(root, 'branch', '-D', 'release')
    assert.equal(await branchOf(root, reviews[0]!, 'submit'), 'main')
    assert.deepEqual(await ids('main'), ['head/group/f1', 'sha/f1'])
  } finally {
    await cleanup()
  }
})

test('refs/heads/x is the branch x for every reader and writer, also beside a branch called refs/heads/x', async () => {
  try {
    const root = await repo()
    await git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'a')
    await git(root, 'update-ref', 'refs/heads/x', 'HEAD')
    await git(root, 'update-ref', 'refs/heads/refs/heads/x', 'HEAD')
    assert.deepEqual([await ledgerBranch(root, 'refs/heads/x'), await branchOf(root, { repo: { base: 'main', head: 'refs/heads/x' } }), await ledgerBranch(root, 'refs/heads/refs/heads/x')], ['x', 'x', 'refs/heads/x'])
    await git(root, 'symbolic-ref', 'HEAD', 'refs/heads/refs/heads/x')
    assert.equal(await ledgerBranch(root), 'refs/heads/x')
  } finally {
    await cleanup()
  }
})

test('excludeReviews: a workspace folder with glob characters or a leading # is hidden as itself', async () => {
  try {
    const root = await repo()
    for (const name of ['[app]', '#x', '!y']) {
      const ws = join(root, name)
      await mkdir(ws)
      await excludeReviews(ws)
      assert.equal(await statusWithReview(ws), '', name)
    }
  } finally {
    await cleanup()
  }
})
