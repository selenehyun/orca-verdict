import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import type { ReviewFile } from './format'
import { type GhThread, historyLines, threadOn } from './gh-model'
import { historyRequests, hunksWith } from './line-history'
import type { HistoryAnswer, HistoryAsk, HistoryRow } from './protocol'
import { makeRepo } from './test-repo'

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

test('of a PR, the threads on the lines a commit wrote', () => {
  const thread = (diffHunk: string, originalLine: number, isOutdated = false) => ({ originalLine, originalStartLine: null, diffSide: 'RIGHT', startDiffSide: null, isOutdated, comments: [{ diffHunk }] }) as unknown as GhThread
  const hunks = [{ header: '', lines: [line('add', '  const tax = 1', undefined, 40), line('add', '}', undefined, 41)] }]
  assert.equal(threadOn(thread('@@ -7,0 +8,2 @@\n+const rate = 2\n+const tax = 1', 9), hunks), true)
  assert.equal(threadOn(thread('@@ -7,0 +8,2 @@\n+const tax = 1\n+const rate = 2', 9), hunks), false)
  assert.equal(threadOn(thread('@@ -7,0 +8,1 @@\n+}', 8), hunks), false, 'a brace is on every line')
  assert.equal(threadOn(thread('@@ -39,0 +40,1 @@\n+const tax = 0', 40, true), hunks), true, 'the line as it was before the PR changed it')
  assert.equal(threadOn(thread('@@ -49,0 +50,1 @@\n+const tax = 0', 50, true), hunks), false)
})

test('without the file of that name, the hunks come from the one the lines were written in', () => {
  const files = [{ filename: 'other.ts', patch: '@@ -1 +1 @@\n-x\n+y' }, { filename: 'old.ts', patch: '@@ -1 +1,2 @@\n one\n+tax\n@@ -9 +10 @@\n-p\n+q' }]
  assert.deepEqual(hunksWith(files, 'new.ts', ['tax', '']).map((h) => h.lines.map((l) => l.text)), [['one', 'tax']])
})

const handlersAt = (path: string, live: HistoryRow[][] = []) => {
  const handlers: Record<string, (input: HistoryAsk, at: object) => Promise<HistoryAnswer>> = {}
  historyRequests({ log: () => {}, panels: { handle: (n: string, f: never) => void (handlers[n] = f), post: (_: string, { rows }: { rows: HistoryRow[] }) => live.push(rows) } } as unknown as OrcaWorkerApi, async () => ({ path }), new AbortController().signal)
  return (ask: Omit<HistoryAsk, 'id'>, signal = new AbortController().signal) => handlers['history.find']!({ id: 'h', ...ask }, { panel: { id: 'tab' }, signal })
}

test('a clone tells every commit of the lines, through a rename, ten at a time; a shallow one says where it ends', async () => {
  const { root, git } = await makeRepo()
  const shallow = await mkdtemp(join(tmpdir(), 'shallow-'))
  try {
    await rename(join(root, 'src/a.ts'), join(root, 'src/b.ts'))
    await git('add', '-A')
    await git('commit', '-q', '-m', 'rename')
    await writeFile(join(root, 'src/b.ts'), 'zero\none\n2\nthree\nfour\n')
    await git('commit', '-q', '-am', 'number')
    const live: HistoryRow[][] = []
    const find = handlersAt(root, live)
    const found = await find({ path: 'src/b.ts', line: 3, endLine: 3, ref: 'feature' })
    assert.deepEqual(found.rows.map((r) => [r.subject, r.path, r.hunks!.flatMap((h) => h.lines.map((l) => `${l.type} ${l.text}`))]), [
      ['number', 'src/b.ts', ['del TWO', 'add 2']], ['change', 'src/a.ts', ['del two', 'add TWO']], ['base', 'src/a.ts', ['add two']]
    ])
    assert.equal(found.next, undefined)
    assert.equal(live.flat()[0]?.subject, 'number')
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
