import { assert, test } from 'orca/testing'
import { isSafeRef, parseUnifiedDiff } from './git'

test('parses a unified diff into files, hunks and line numbers', () => {
  const diff = [
    'diff --git a/a.ts b/a.ts',
    'index 1..2 100644',
    '--- a/a.ts',
    '+++ b/a.ts',
    '@@ -1,3 +1,3 @@ fn',
    ' keep',
    '-old',
    '+new',
    ' --- not a header',
    'diff --git a/gone.ts b/gone.ts',
    'deleted file mode 100644',
    '--- a/gone.ts',
    '+++ /dev/null',
    '@@ -1 +0,0 @@',
    '-bye',
    '\\ No newline at end of file',
    'diff --git a/new.ts b/new.ts',
    'new file mode 100644',
    '--- /dev/null',
    '+++ b/new.ts',
    '@@ -0,0 +1 @@',
    '+hi',
    ''
  ].join('\n')
  const files = parseUnifiedDiff(diff)
  assert.deepEqual(files.map((f) => f.path), ['a.ts', 'gone.ts', 'new.ts'])
  assert.deepEqual(files.map((f) => f.status), [undefined, 'deleted', 'added'])
  assert.deepEqual(files[0].hunks![0], {
    header: '@@ -1,3 +1,3 @@ fn',
    lines: [
      { type: 'ctx', oldNo: 1, newNo: 1, text: 'keep' },
      { type: 'del', oldNo: 2, text: 'old' },
      { type: 'add', newNo: 2, text: 'new' },
      { type: 'ctx', oldNo: 3, newNo: 3, text: '--- not a header' }
    ]
  })
  assert.deepEqual(files[1].hunks![0].lines, [{ type: 'del', oldNo: 1, text: 'bye' }])
})

test('decodes quoted and spaced paths, and keeps files without text hunks', () => {
  const diff = [
    'diff --git a/b.bin b/b.bin',
    'Binary files a/b.bin and b/b.bin differ',
    'diff --git a/old.ts b/new.ts',
    'rename from old.ts',
    'rename to new.ts',
    'diff --git a/my file.ts b/my file.ts',
    '--- a/my file.ts\t',
    '+++ b/my file.ts\t',
    '@@ -1 +1 @@',
    '+x',
    'diff --git "a/\\355\\225\\234.ts" "b/\\355\\225\\234.ts"',
    '--- "a/\\355\\225\\234.ts"',
    '+++ "b/\\355\\225\\234.ts"',
    '@@ -1 +1 @@',
    '+y'
  ].join('\n')
  assert.deepEqual(parseUnifiedDiff(diff).map((f) => [f.path, f.previousPath, f.hunks!.length]), [['b.bin', undefined, 0], ['new.ts', 'old.ts', 0], ['my file.ts', undefined, 1], ['한.ts', undefined, 1]])
})

test('a blank context line printed without its space (diff.suppressBlankEmpty) keeps the numbering', () => {
  const diff = ['diff --git a/f b/f', '--- a/f', '+++ b/f', '@@ -1,4 +1,4 @@', ' a', '', ' b', '-c', '+C', ''].join('\n')
  assert.deepEqual(parseUnifiedDiff(diff)[0].hunks![0].lines.map((l) => [l.type, l.oldNo, l.newNo, l.text]), [
    ['ctx', 1, 1, 'a'],
    ['ctx', 2, 2, ''],
    ['ctx', 3, 3, 'b'],
    ['del', 4, undefined, 'c'],
    ['add', undefined, 4, 'C']
  ])
})

test('only plain refs reach git', () => {
  for (const ok of ['main', 'HEAD~1', 'feature/x', 'a1b2c3d', 'v1.2.0']) assert.ok(isSafeRef(ok), ok)
  for (const bad of ['--output=/tmp/x', '-p', 'a..b', 'a b', '', 'x;rm', 42]) assert.ok(!isSafeRef(bad), String(bad))
})

test('a kept file emptied, or an empty one filled, is not a deleted nor an added one', () => {
  const diff = ['diff --git a/a.ts b/a.ts', '--- a/a.ts', '+++ b/a.ts', '@@ -1 +0,0 @@', '-last', 'diff --git a/b.ts b/b.ts', '--- a/b.ts', '+++ b/b.ts', '@@ -0,0 +1 @@', '+first', ''].join('\n')
  assert.deepEqual(parseUnifiedDiff(diff).map((f) => [f.path, f.status, f.note]), [['a.ts', undefined, 'emptied'], ['b.ts', 'modified', undefined]])
})
