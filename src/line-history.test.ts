import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { assert, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import type { ReviewFile } from './format'
import { agoTime, changedWords, type GhThread, historyLines, stayed, threadOn } from './gh-model'
import { historyRequests, hunksWith } from './line-history'
import type { HistoryAnswer, HistoryAsk, HistoryCommits, HistoryRow, HistorySide } from './protocol'
import { hostedTest } from './test-jail'
import { cliGone, makeRepo } from './test-repo'

const line = (type: 'add' | 'del' | 'ctx', text: string, oldNo?: number, newNo?: number) => ({ type, text, ...(oldNo ? { oldNo } : {}), ...(newNo ? { newNo } : {}) })
/** Line 2 became two lines, 4 became another one, and 6 is new. */
const file: ReviewFile = { path: 'a.ts', hunks: [{ header: '@@ -1,5 +1,7 @@', lines: [
  line('ctx', 'one', 1, 1), line('del', 'two', 2), line('add', 'TWO', undefined, 2), line('add', 'two and a half', undefined, 3), line('ctx', 'three', 3, 4),
  line('del', 'four', 4), line('add', 'FOUR', undefined, 5), line('ctx', 'five', 5, 6), line('add', 'six', undefined, 7)
] }] }

test('changed lines have the history of the lines they took the place of, new ones none', () => {
  assert.deepEqual(historyLines(file, 'RIGHT', 3, 3), { ref: 'base', line: 2, endLine: 2 })
  assert.deepEqual(historyLines(file, 'RIGHT', 5, 7), { ref: 'base', line: 4, endLine: 5 })
  assert.deepEqual(historyLines(file, 'LEFT', 4, 4), { ref: 'base', line: 4, endLine: 4 })
  assert.deepEqual(historyLines(file, 'RIGHT', 7, 7), { ref: 'head', line: 7, endLine: 7 })
})

test('of two versions of a line, only the words that differ are marked', () => {
  const marked = (was: string, is: string) => changedWords(was, is).map((side, i) => side.map(([from, to]) => (i ? is : was).slice(from, to)))
  assert.deepEqual(marked('const tax = Math.round(cart.total * 0.1)', 'const tax = cart.total * 0.1'), [['Math.round(', ')'], []])
  assert.deepEqual(marked('지역별 세율 = 옛값', '지역별 세율 = 새값'), [['옛값'], ['새값']])
  // Not letter by letter, nor with the unchanged sign between them left out.
  assert.deepEqual(marked('config.old.one', 'config.new.two'), [['old.one'], ['new.two']])
  // Little is equal: the lines are another, not some of their words. A line that only grew is still marked.
  assert.deepEqual(marked('const total = coupon.apply(cart.total)', 'return { mode, total: rate * (1 + tax) }'), [[], []])
  assert.deepEqual(marked('pay(cart)', 'pay(cart, { currency, region, coupon })'), [[], [', { currency, region, coupon }']])
  // Over lines, a break is never part of a mark; only added lines have none.
  assert.deepEqual(marked('const one\nconst two', 'const ONE\nconst TWO'), [['one', 'two'], ['ONE', 'TWO']])
  assert.deepEqual(marked('', 'new'), [[], []])
})

test('the age of a commit stays an age after a month and after a year', () => {
  const now = Date.parse('2026-12-21T12:00:00Z')
  assert.deepEqual(['2026-12-20T12:00:00Z', '2026-11-20T12:00:00Z', '2026-08-02T12:00:00Z', '2025-12-22T12:00:00Z', '2025-12-11T12:00:00Z', '2023-01-01T00:00:00Z'].map((x) => agoTime(x, now)), ['yesterday', '1 month ago', '4 months ago', '11 months ago', '1 year ago', '3 years ago'])
})

test('of a PR, only the threads that are surely on the lines a commit wrote', () => {
  const thread = (diffHunk: string, originalLine: number, isOutdated = false) => ({ originalLine, originalStartLine: null, diffSide: 'RIGHT', startDiffSide: null, isOutdated, comments: [{ diffHunk }] }) as unknown as GhThread
  const hunks = [{ header: '', lines: [line('add', '  const rate = 2', undefined, 38), line('add', '  const base = 3', undefined, 39), line('add', '  return null', undefined, 40), line('add', '}', undefined, 41)] }]
  assert.equal(threadOn(thread('@@ -39,0 +40,1 @@\n+  return null', 40), hunks), true)
  assert.equal(threadOn(thread('@@ -299,0 +300,1 @@\n+  return null', 300), hunks), false, 'the same text far away')
  assert.equal(threadOn(thread('@@ -39,0 +40,1 @@\n+import x', 40, true), hunks), false, 'the number alone, of other code')
  assert.equal(threadOn(thread('@@ -40,0 +41,1 @@\n+}', 41), hunks), false, 'a brace is on every line')
  // Moved down by what others added above it.
  assert.equal(threadOn(thread('@@ -49,0 +50,3 @@\n+  const rate = 2\n+  const base = 3\n+  return null', 52), hunks), true)
  assert.equal(threadOn(thread('@@ -49,0 +50,3 @@\n+  const rate = 2\n+  const other = 3\n+  return null', 52), hunks), false)
  assert.equal(threadOn(thread('@@ -37,0 +38,3 @@\n+  const rate = 2\n+  const base = 3\n+  return null', 38), hunks, [40]), false, 'shown around the lines, not one of them')
})

test('without a clone, a commit shows its diff of these lines, not of the rest it wrote', () => {
  const long = Array.from({ length: 500 }, (_, i) => i % 10 === 9 ? '}' : `line ${i + 1}`)
  const born = [{ filename: 'new.ts', patch: `@@ -0,0 +1,500 @@\n${long.map((x) => `+${x}`).join('\n')}` }]
  const texts = (x: ReturnType<typeof hunksWith>) => x.hunks.map((h) => h.lines.map((l) => l.text))
  const one = hunksWith(born, 'new.ts', ['line 403'])
  assert.deepEqual([texts(one), one.on], [[['}', 'line 401', 'line 402', 'line 403', 'line 404', 'line 405', 'line 406']], [403]])
  // The brace next to a line it surely is, and no other.
  assert.deepEqual(hunksWith(born, 'new.ts', ['line 409', '}']).on, [409, 410])
  // Twice in the commit: both show, and neither is surely the one.
  const twice = [{ filename: 'a.ts', patch: '@@ -1 +1,2 @@\n x\n+return null\n@@ -50 +51,2 @@\n y\n+return null' }]
  assert.deepEqual([texts(hunksWith(twice, 'a.ts', ['return null'])), hunksWith(twice, 'a.ts', ['return null']).on], [[['x', 'return null'], ['y', 'return null']], []])
  // As many out as in: with the line it took the place of.
  const swapped = [{ filename: 'a.ts', patch: `@@ -1,9 +1,9 @@\n${[...'abcdefghi'].map((x) => `-${x}`).join('\n')}\n${[...'ABCDEFGHI'].map((x) => `+${x}`).join('\n')}` }]
  assert.deepEqual(texts(hunksWith(swapped, 'a.ts', ['I'])), [['f', 'g', 'h', 'i', 'A', 'B', 'C'], ['F', 'G', 'H', 'I']])
})

test('a file renamed since is found by its lines, and named as the commit had it', () => {
  const files = [{ filename: 'other.ts', patch: '@@ -1 +1 @@\n-x\n+y' }, { filename: 'old.ts', patch: '@@ -1 +1,2 @@\n one\n+tax\n@@ -9 +10 @@\n-p\n+q' }]
  const found = hunksWith(files, 'new.ts', ['tax', ''])
  assert.deepEqual([found.path, found.on, found.hunks.map((h) => h.lines.map((l) => l.text))], ['old.ts', [2], [['one', 'tax']]])
  // In two files alike, either may be the one.
  assert.deepEqual(hunksWith([...files, { filename: 'copy.ts', patch: '@@ -1 +1,2 @@\n one\n+tax' }], 'new.ts', ['tax']).on, [])
})

const handlersAt = (path: string, live: (rows: HistoryRow[]) => void = () => {}) => {
  const handlers: Record<string, (input: HistoryAsk, at: object) => Promise<HistoryAnswer>> = {}
  historyRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f), post: (_: string, { rows }: { rows: HistoryRow[] }) => live(rows) } } as unknown as OrcaWorkerApi, async () => ({ path }), new AbortController().signal)
  return (ask: Omit<HistoryAsk, 'id'>, signal = new AbortController().signal, name = 'history.find') => handlers[name]!({ id: 'h', ...ask }, { panel: { id: 'tab' }, signal })
}

hostedTest('a clone tells every commit of the lines, through a rename, ten at a time; a shallow one says where it ends', async () => {
  const { root, git } = await makeRepo()
  const shallow = await mkdtemp(join(tmpdir(), 'shallow-'))
  try {
    await rename(join(root, 'src/a.ts'), join(root, 'src/b.ts'))
    await git('add', '-A')
    await git('commit', '-q', '-m', 'rename')
    await writeFile(join(root, 'src/b.ts'), 'zero\none\n2\nthree\nfour\n')
    await git('commit', '-q', '-am', 'number')
    const find = handlersAt(root)
    const found = await find({ path: 'src/b.ts', line: 3, endLine: 3, ref: 'feature' })
    assert.deepEqual(found.rows.map((r) => [r.subject, r.path, r.hunks!.flatMap((h) => h.lines.map((l) => `${l.type} ${l.text}`))]), [
      ['number', 'src/b.ts', ['del TWO', 'add 2']], ['change', 'src/a.ts', ['del two', 'add TWO']], ['base', 'src/a.ts', ['add two']]
    ])
    assert.equal(found.next, undefined)
    // The text at the end of a line: its last commit alone.
    assert.deepEqual(await find({ path: 'src/b.ts', line: 3, endLine: 3, ref: 'feature' }, undefined, 'history.line'), { row: found.rows[0] })
    // New lines: this change's own commits only.
    assert.deepEqual((await find({ path: 'src/b.ts', line: 3, endLine: 3, ref: 'feature', since: 'main' })).rows.map((r) => r.subject), ['number', 'change'])

    for (let i = 0; i < 9; i++) {
      await writeFile(join(root, 'src/b.ts'), `zero\none\n${i} times\nthree\nfour\n`)
      await git('commit', '-q', '-am', `times ${i}`)
    }
    const first = await find({ path: 'src/b.ts', line: 3, endLine: 3, ref: 'feature' })
    assert.deepEqual([first.rows.length, first.next, first.rows.at(-1)?.subject], [10, 10, 'number'])
    const rest = await find({ path: 'src/b.ts', line: 3, endLine: 3, ref: 'feature', skip: 10 })
    assert.deepEqual([rest.rows.map((r) => r.subject), rest.next], [['change', 'base'], undefined])

    await git('clone', '-q', '--depth', '3', '--branch', 'feature', `file://${root}`, shallow)
    const cut = await handlersAt(shallow)({ path: 'src/b.ts', line: 3, endLine: 3, ref: 'feature' })
    assert.deepEqual([cut.rows.map((r) => r.subject), cut.older], [['times 8', 'times 7'], 'shallow'], 'its last commit is no author of the lines')

    const stop = new AbortController()
    const closed = find({ path: 'src/b.ts', line: 3, endLine: 3, ref: 'feature' }, stop.signal)
    stop.abort()
    await assert.rejects(closed)
    await assert.rejects(find({ path: '../b.ts', line: 1, endLine: 1, ref: 'feature' }), /expected lines/)
    await assert.rejects(find({ path: 'src/b.ts', line: 1, endLine: 1, ref: '--output=x' }), /expected lines/)
  } finally {
    await Promise.all([root, shallow].map((path) => rm(path, { recursive: true, force: true })))
  }
})

test('a merge that brought both sides together is no change of the lines', async () => {
  const { root, git } = await makeRepo()
  const at = join(root, 'src/a.ts')
  const text = (second: string, ninth: string) => ['1', second, '3', '4', '5', '6', '7', '8', ninth, '10', ''].join('\n')
  try {
    await writeFile(at, text('2', '9'))
    await git('commit', '-q', '-am', 'ten')
    await git('checkout', '-q', '-b', 'pr')
    await writeFile(at, text('two', '9'))
    await git('commit', '-q', '-am', 'of the PR')
    await git('checkout', '-q', 'feature')
    await writeFile(at, text('2', 'nine'))
    await git('commit', '-q', '-am', 'of main')
    await git('merge', '-q', '--no-ff', '-m', 'Merge pull request #1', 'pr')
    const { rows } = await handlersAt(root)({ path: 'src/a.ts', line: 1, endLine: 10, ref: 'feature' })
    assert.deepEqual(rows.slice(0, 2).map((r) => r.subject).sort(), ['of main', 'of the PR'])
    assert.ok(rows.every((r) => r.hunks!.length))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a merge resolved by hand is a commit of the lines it wrote', async () => {
  const { root, git } = await makeRepo()
  const name = 'src/값.ts' // git quotes such a name
  const write = async (fifth: string, message: string) => {
    await writeFile(join(root, name), ['1', '2', '3', '4', fifth, '6', '7', '8', '9', ''].join('\n'))
    await git('add', '-A')
    await git('commit', '-q', '-m', message)
  }
  try {
    await write('5', 'nine')
    await git('checkout', '-q', '-b', 'pr')
    await write('five of the PR', 'of the PR')
    await git('checkout', '-q', 'feature')
    await write('five of main', 'of main')
    await assert.rejects(git('merge', '-q', 'pr'))
    await write('resolved by hand', 'Merge pull request #1')
    const live: HistoryRow[][] = []
    const find = handlersAt(root, (rows) => live.push(rows))
    const { rows, next } = await find({ path: name, line: 4, endLine: 6, ref: 'feature' })
    assert.deepEqual([rows[0]!.subject, rows[0]!.path, rows[0]!.hunks!.map((h) => h.lines)], ['Merge pull request #1', name, [[{ type: 'del', text: 'five of main' }, { type: 'del', text: 'five of the PR' }, { type: 'add', text: 'resolved by hand', newNo: 5 }]]])
    assert.deepEqual([rows.slice(1).map((r) => r.subject).sort(), next], [['nine', 'of main', 'of the PR'], undefined])
    // Only on the lines it wrote.
    assert.ok(!(await find({ path: name, line: 1, endLine: 4, ref: 'feature' })).rows.some((r) => r.subject.startsWith('Merge')))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a history cut at its limit still has the last commit of each line, told at once', async () => {
  const { root, git } = await makeRepo()
  const bin = await mkdtemp(join(tmpdir(), 'slow-git-'))
  const path = process.env.PATH
  try {
    process.env.GIT_COMMITTER_DATE = '2040-01-01T00:00:00Z' // not in the same second as the first
    await git('commit', '-q', '--amend', '--no-edit').finally(() => delete process.env.GIT_COMMITTER_DATE)
    // The long search says more than is taken, and no commit. The blame says its first commit, and later too much as well. Every other call is git's own.
    const real = (await promisify(execFile)('sh', ['-c', 'command -v git'])).stdout.trim()
    const much = 'exec head -c 17000000 /dev/zero'
    await writeFile(join(bin, 'git'), `#!/bin/sh\ncase "$*" in\n*"--skip="*) sleep 1; ${much};;\n*" blame "*) '${real}' "$@" | sed '/^filename /q'; sleep 2; touch '${bin}/late'; ${much};;\n*) exec '${real}' "$@";; esac\n`, { mode: 0o755 })
    process.env.PATH = `${bin}:${path}`
    const live: [string[], boolean][] = []
    const find = handlersAt(root, (rows) => live.push([rows.map((r) => r.subject), existsSync(join(bin, 'late'))]))
    const whole = { path: 'src/a.ts', line: 1, endLine: 4, ref: 'feature' }
    const found = await find(whole)
    assert.deepEqual(live, [[['change'], false]], 'told while the blame still looks for the rest')
    assert.deepEqual([found.rows, found.last?.map((r) => r.subject), found.cut, found.next], [[], ['change'], true, undefined])
    assert.deepEqual(await find({ ...whole, skip: 10 }), { rows: [], cut: true })
  } finally {
    process.env.PATH = path
    await Promise.all([root, bin].map((x) => rm(x, { recursive: true, force: true })))
  }
})

test('a failure of git says why, without its command line', async () => {
  const { root } = await makeRepo()
  try {
    await assert.rejects(handlersAt(root)({ path: 'src/none.ts', line: 1, endLine: 1, ref: 'feature' }), (e) => /^fatal: /.test((e as Error).message) && !(e as Error).message.includes(root))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

const swap = (lines: string[], i: number, text: string) => lines.map((l, k) => (k === i ? text : l))
const fileOf = (path: string) => (sha: string, name: string, more: object = {}) => handlersAt(path)({ sha: sha.trim(), path: name, ...more } as unknown as HistoryAsk, undefined, 'history.file') as unknown as Promise<{ before: HistorySide; after: HistorySide; lines?: { old: number[]; new: number[] }; pull?: object }>

test('a commit has the whole file before and after it: renamed, new, gone, and too much to show', async () => {
  const { root, git } = await makeRepo()
  const file = fileOf(root)
  const sha = async (ref: string) => (await git('rev-parse', ref)).trim()
  const long = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`)
  const [old, now] = ['src/long name.ts', 'src/값.ts'] // git quotes such a name
  try {
    await writeFile(join(root, old), `${long.join('\n')}\n`)
    await git('add', '-A')
    await git('commit', '-q', '-m', 'long')
    await rename(join(root, old), join(root, now))
    await writeFile(join(root, now), `${swap(long, 20, 'another').join('\n')}\n`)
    await writeFile(join(root, 'picture.ts'), 'a\0b')
    await writeFile(join(root, 'large.ts'), 'x'.repeat(1_000_001))
    await git('add', '-A')
    await git('commit', '-q', '-m', 'rename')
    await rm(join(root, now))
    await git('commit', '-q', '-am', 'gone')
    const [made, renamed, gone] = await Promise.all(['HEAD~2', 'HEAD~1', 'HEAD'].map(sha))
    assert.deepEqual(await file(renamed!, now), {
      before: { shas: [made], path: old, text: `${long.join('\n')}\n` },
      after: { shas: [renamed], path: now, text: `${swap(long, 20, 'another').join('\n')}\n` }
    })
    // The line's own commits, each under the name it had then.
    const { rows } = await handlersAt(root)({ path: now, line: 21, endLine: 21, ref: renamed! })
    assert.deepEqual(await Promise.all(rows.map(async (r) => { const { before, after } = await file(r.sha, r.path); return [before.path, 'text' in before, after.path] })), [[old, true, now], [old, false, old]])
    assert.deepEqual((await file(gone!, now)).after, { shas: [gone], path: now, why: 'none' })
    // One made from another that is still there took no name: it is new.
    await writeFile(join(root, 'src/orig.ts'), `${long.join('\n')}\n`)
    await git('add', '-A')
    await git('commit', '-q', '-m', 'orig')
    await writeFile(join(root, 'src/copy.ts'), `${long.join('\n')}\none more\n`)
    await git('add', '-A')
    await git('commit', '-q', '-m', 'copy')
    const [orig, copy] = await Promise.all(['HEAD~1', 'HEAD'].map(sha))
    assert.deepEqual((await file(copy!, 'src/copy.ts')).before, { shas: [orig], path: 'src/copy.ts', why: 'none' })
    // Of many files renamed at once too: git's own limit would call each a new one.
    await git('config', 'diff.renameLimit', '1')
    const many = async (end: string, more: string) => {
      for (const n of [1, 2]) await writeFile(join(root, `src/f${n}.${end}`), `${long.map((l) => `${n} ${l}`).join('\n')}\n${more}`)
      await git('add', '-A')
      await git('commit', '-q', '-m', end)
    }
    await many('js', '')
    await Promise.all([1, 2].map((n) => rm(join(root, `src/f${n}.js`))))
    await many('ts', 'typed\n')
    assert.equal((await file(await sha('HEAD'), 'src/f2.ts')).before.path, 'src/f2.js')
    // The repository's first commit has none before it, whatever the person's git says of such.
    await git('config', 'log.showRoot', 'false')
    const first = await sha('main')
    assert.deepEqual(await file(first, 'src/a.ts'), { before: { shas: [], path: 'src/a.ts', why: 'none' }, after: { shas: [first], path: 'src/a.ts', text: 'one\ntwo\nthree\n' } })
    assert.deepEqual([(await file(renamed!, 'picture.ts')).after, (await file(renamed!, 'large.ts')).after], [{ shas: [renamed], path: 'picture.ts', why: 'binary' }, { shas: [renamed], path: 'large.ts', why: 'large' }])
    // A commit that did not touch it, and what is no commit or no path.
    await assert.rejects(file(gone!, 'src/a.ts'), /git\.noPath/)
    await assert.rejects(file('--output=x', 'src/a.ts'), /expected a commit/)
    await assert.rejects(file(gone!, '../a.ts'), /expected a commit/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a merge has as its change only what someone wrote in it', async () => {
  const { root, git } = await makeRepo()
  const write = async (lines: string[], message: string) => {
    await writeFile(join(root, 'src/a.ts'), `${lines.join('\n')}\n`)
    await git('commit', '-q', '-am', message)
    return (await git('rev-parse', 'HEAD')).trim()
  }
  const base = Array.from({ length: 20 }, (_, i) => `${i + 1}`)
  try {
    await write(base, 'twenty')
    await git('checkout', '-q', '-b', 'pr')
    const pr = await write(swap(base, 4, 'five of the PR').filter((l) => l !== '10'), 'of the PR')
    await git('checkout', '-q', 'feature')
    const main = await write(swap(swap(base, 4, 'five of main'), 14, 'fifteen of main'), 'of main')
    await assert.rejects(git('merge', '-q', 'pr'))
    // By hand: line 5. The rest is of one side: 10 is gone and 15 is another.
    const both = swap(base, 14, 'fifteen of main').filter((l) => l !== '10')
    const merge = await write(swap(both, 4, 'by hand'), 'merge')
    assert.deepEqual(await fileOf(root)(merge, 'src/a.ts'), {
      before: { shas: [main, pr], path: 'src/a.ts', text: `${swap(both, 4, 'five of main\nfive of the PR').join('\n')}\n` },
      after: { shas: [merge], path: 'src/a.ts', text: `${swap(both, 4, 'by hand').join('\n')}\n` }
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

const commitsAt = (path: string) => (ask: object) => handlersAt(path)(ask as unknown as HistoryAsk, undefined, 'history.commits') as unknown as Promise<HistoryCommits>

test('the commits of a file, under all its names, and where a line stood in each', async () => {
  const { root, git } = await makeRepo()
  const shallow = await mkdtemp(join(tmpdir(), 'shallow-'))
  const [old, now] = ['src/long name.ts', 'src/값.ts'] // git quotes such a name
  const long = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`)
  const commit = async (path: string, lines: string[], message: string) => {
    await writeFile(join(root, path), `${lines.join('\n')}\n`)
    await git('add', '-A')
    await git('commit', '-q', '-m', message)
    return (await git('rev-parse', 'HEAD')).trim()
  }
  try {
    const made = await commit(old, long, 'made')
    const above = await commit(old, ['top', ...long], 'two above')
    await commit('src/a.ts', ['other'], 'another file')
    const line = await commit(old, ['top', ...swap(long, 19, 'TWENTY')], 'the line')
    await rename(join(root, old), join(root, now))
    const renamed = await commit(now, ['top', ...swap(long, 19, 'TWENTY').filter((l) => l !== 'line 5')], 'renamed')
    const last = await commit(now, ['top', 'more', ...swap(long, 19, 'TWENTY').filter((l) => l !== 'line 5')], 'last')
    const find = commitsAt(root)
    const found = await find({ path: now, ref: 'feature', n: 50 })
    assert.deepEqual([found.rows.map((r) => [r.sha, r.subject, r.path]), found.more], [
      [[last, 'last', now], [renamed, 'renamed', now], [line, 'the line', old], [above, 'two above', old], [made, 'made', old]], undefined
    ])
    const page = await find({ path: now, ref: 'feature', n: 2 })
    assert.deepEqual([page.rows.length, page.more], [2, true])
    assert.ok((await find({ path: now, ref: 'feature', n: 2, until: above })).rows.some((r) => r.sha === above), 'goes on as far as the commit on screen')

    // The line is the 21st where it was written last.
    const file = fileOf(root)
    const from = { sha: line, path: old, lines: [21] }
    assert.deepEqual((await file(renamed, now, { from })).lines, { old: [21], new: [20] })
    assert.deepEqual((await file(last, now, { from })).lines, { old: [20], new: [21] })
    assert.deepEqual((await file(above, old, { from })).lines, { old: [], new: [] }, 'another line stood there')
    assert.deepEqual((await file(last, now, { from: { ...from, sha: 'e'.repeat(40) } })).lines, { old: [], new: [] }, 'never guessed')

    await assert.rejects(find({ path: now, ref: '--output=x', n: 5 }), /expected lines/)
    await assert.rejects(find({ path: now, ref: 'feature', n: 5, until: '--all' }), /expected a number/)
    await assert.rejects(file(last, now, { from: { ...from, path: '../x' } }), /expected lines/)

    // One made from another that is still there begins with that commit, also where git's settings hide a first commit.
    await git('config', 'log.showRoot', 'false')
    await commit('src/copy.ts', ['top', 'more', ...swap(long, 19, 'TWENTY').filter((l) => l !== 'line 5'), 'one more'], 'copy')
    const own = async (path: string) => (await find({ path, ref: 'feature', n: 50 })).rows.map((r) => [r.subject, r.path])
    assert.deepEqual([await own('src/copy.ts'), (await own('src/a.ts')).at(-1)], [[['copy', 'src/copy.ts']], ['base', 'src/a.ts']])
    await git('reset', '-q', '--hard', 'HEAD~1')

    // Nothing but the clone: as far as it goes, and it says so.
    await git('clone', '-q', '--depth', '3', '--branch', 'feature', `file://${root}`, shallow)
    const cut = await commitsAt(shallow)({ path: now, ref: 'feature', n: 50 })
    assert.deepEqual([cut.rows.map((r) => r.subject), cut.older], [['last', 'renamed'], 'shallow'])
  } finally {
    await Promise.all([root, shallow].map((path) => rm(path, { recursive: true, force: true })))
  }
})

test('of the merges, only one that someone wrote in is a commit of the file', async () => {
  const { root, git } = await makeRepo()
  const base = Array.from({ length: 20 }, (_, i) => `${i + 1}`)
  const write = async (lines: string[], message: string) => {
    await writeFile(join(root, 'src/a.ts'), `${lines.join('\n')}\n`)
    await git('commit', '-q', '-am', message)
  }
  try {
    await write(base, 'twenty')
    await git('checkout', '-q', '-b', 'pr')
    await write(swap(base, 1, 'two'), 'of the PR')
    await git('checkout', '-q', 'feature')
    await write(swap(base, 17, 'eighteen'), 'of main')
    await git('merge', '-q', '--no-ff', '-m', 'by git', 'pr')
    await git('checkout', '-q', 'pr')
    await write(swap(base, 1, 'zwei'), 'again of the PR')
    await git('checkout', '-q', 'feature')
    await write(swap(swap(base, 17, 'eighteen'), 1, 'deux'), 'again of main')
    await assert.rejects(git('merge', '-q', 'pr'))
    await write(swap(swap(base, 17, 'eighteen'), 1, 'by hand'), 'by hand')
    const { rows } = await commitsAt(root)({ path: 'src/a.ts', ref: 'feature', n: 50 })
    assert.deepEqual([rows[0]!.subject, rows.map((r) => r.subject).sort()], ['by hand', ['again of main', 'again of the PR', 'base', 'by hand', 'change', 'of main', 'of the PR', 'twenty']])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a commit is said to leave a line alone only where its text shows that', async () => {
  const { root, git } = await makeRepo()
  const lines = Array.from({ length: 12 }, (_, i) => `${i + 1}`)
  const write = async (second: string, last: string) => {
    await writeFile(join(root, 'src/a.ts'), `${swap(swap(lines, 1, second), 11, last).join('\n')}\n`)
    await git('commit', '-q', '-am', `${second}, ${last}`)
    return (await git('rev-parse', 'HEAD')).trim()
  }
  const leaves = async (sha: string, by: string, lines = [2]) => stayed(lines, (await fileOf(root)(sha, 'src/a.ts', { from: { sha: by, path: 'src/a.ts', lines } })).lines!, lines.length)
  try {
    await write('2', '12')
    await git('checkout', '-q', '-b', 'pr')
    const other = await write('of the PR', '12')
    await git('checkout', '-q', 'feature')
    const main = await write('of main', '12')
    const alone = await write('of main', 'twelve')
    // On the other branch too, where the line's history may be read no further than this one.
    const next = await write('of main again', 'twelve')
    await assert.rejects(git('merge', '-q', 'pr'))
    const merge = await write('by hand', 'twelve')
    const later = await write('later', 'twelve')
    // Another merge by hand: a line above the chosen ones moves them, one between them is a change of them.
    await git('checkout', '-q', '-b', 'pr2')
    await write('later', 'zwölf')
    await git('checkout', '-q', 'feature')
    await write('later', 'douze')
    await assert.rejects(git('merge', '-q', 'pr2'))
    const between = await write('later\nbetween', '12 by hand')
    const above = await write('above\nlater\nbetween', '12 by hand')
    assert.equal(await leaves(alone, main), true)
    assert.equal(await leaves(merge, next), false, 'someone wrote the line in the merge')
    assert.equal(await leaves(next, other), false, 'the older commit is of the other branch')
    assert.equal(await leaves(next, main), false)
    assert.equal(await leaves(between, later, [1, 2, 3]), false, 'a line was put between them')
    assert.equal(await leaves(above, between, [2, 3, 4]), true, 'they only moved down')
    // Of two lines asked about, the older commit wrote one: it says nothing of the other.
    assert.equal(stayed([2], { old: [2], new: [2] }, 2), false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('without the commit in the clone, GitHub has the file at the commit and at its parent', async () => {
  const { root } = await makeRepo()
  const bin = await mkdtemp(join(tmpdir(), 'fake-gh-'))
  const path = process.env.PATH
  const [sha, parent] = ['c'.repeat(40), 'd'.repeat(40)]
  const texts = { [`src/new.ts?ref=${sha}`]: 'one\n2\n', [`src/old.ts?ref=${parent}`]: 'one\ntwo\n', [`src/born.ts?ref=${sha}`]: 'born\n' }
  const entry = (sha: string, message: string) => ({ sha, commit: { message, author: { name: 'Mina', date: '2026-01-01T00:00:00Z' } } })
  const lists = { [`src/new.ts ${'a'.repeat(40)}`]: [entry('b'.repeat(40), 'Later\n\nMore of it'), entry(sha, 'Rename')], [`src/old.ts ${parent}`]: [entry(parent, 'Make it')] }
  const commit = { parents: [{ sha: parent }], files: [{ filename: 'src/new.ts', previous_filename: 'src/old.ts', status: 'renamed' }, { filename: 'src/born.ts', status: 'added' }, { filename: 'src/huge.ts', status: 'modified' }, { filename: 'src/copy.ts', previous_filename: 'src/old.ts', status: 'copied' }] }
  try {
    await writeFile(join(bin, 'gh'), `#!${process.execPath}
const path = process.argv.at(-1), name = path.split('/contents/')[1], texts = ${JSON.stringify(texts)}
const listed = new URL('https://x/' + path).searchParams
const body = path === 'repos/acme/shop/commits/${sha}' ? ${JSON.stringify(commit)}
  : path.startsWith('repos/acme/shop/commits?') ? (${JSON.stringify(lists)})[listed.get('path') + ' ' + listed.get('sha')]
  : path === 'graphql' ? ${JSON.stringify({ data: { repository: { c0: { associatedPullRequests: { nodes: [{ number: 7, title: 'Rename', url: 'https://github.com/acme/shop/pull/7', mergedAt: '2026-01-01T00:00:00Z' }] } } } } })}
  : name in texts ? { type: 'file', encoding: 'base64', size: texts[name].length, content: Buffer.from(texts[name]).toString('base64') } : { type: 'file', encoding: 'none', content: '', size: 2000000 }
process.stdout.write('HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n' + JSON.stringify(body))
`, { mode: 0o755 })
    process.env.PATH = `${bin}:${path}`
    const file = (name: string) => fileOf(root)(sha, name, { github: { owner: 'acme', repo: 'shop' } })
    assert.deepEqual(await file('src/new.ts'), { before: { shas: [parent], path: 'src/old.ts', text: 'one\ntwo\n' }, after: { shas: [sha], path: 'src/new.ts', text: 'one\n2\n' } })
    assert.deepEqual(await file('src/born.ts'), { before: { shas: [parent], path: 'src/born.ts', why: 'none' }, after: { shas: [sha], path: 'src/born.ts', text: 'born\n' } })
    assert.deepEqual((await file('src/copy.ts')).before, { shas: [parent], path: 'src/copy.ts', why: 'none' })
    assert.deepEqual((await file('src/huge.ts')).after, { shas: [sha], path: 'src/huge.ts', why: 'large' })
    await assert.rejects(file('src/other.ts'), /git\.noPath/)
    // The order of the file, on under the name before, and where a line is: with the PR it came with.
    const github = { owner: 'acme', repo: 'shop' }
    assert.deepEqual((await commitsAt(root)({ github, path: 'src/new.ts', ref: 'a'.repeat(40), n: 50 })).rows.map((r) => [r.subject, r.path, r.author]), [['Later', 'src/new.ts', 'Mina'], ['Rename', 'src/new.ts', 'Mina'], ['Make it', 'src/old.ts', 'Mina']])
    const { lines, pull } = await fileOf(root)(sha, 'src/new.ts', { github, from: { sha: parent, path: 'src/old.ts', lines: [1, 2] }, pull: true })
    assert.deepEqual([lines, pull], [{ old: [1, 2], new: [1] }, { number: 7, title: 'Rename', url: 'https://github.com/acme/shop/pull/7' }])
  } finally {
    process.env.PATH = path
    await cliGone()
    await Promise.all([root, bin].map((x) => rm(x, { recursive: true, force: true })))
  }
})
