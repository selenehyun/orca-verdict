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

test('only plain refs reach git', () => {
  for (const ok of ['main', 'HEAD~1', 'feature/x', 'a1b2c3d', 'v1.2.0']) assert.ok(isSafeRef(ok), ok)
  for (const bad of ['--output=/tmp/x', '-p', 'a..b', 'a b', '', 'x;rm', 42]) assert.ok(!isSafeRef(bad), String(bad))
})
