// Invented source. The omitted prefixes on the two sides open different lexical constructs.
const filler = Array.from({ length: 19_900 }, () => 'const gap = 0;')
const row = (type, text, no) => ({ type, text, ...(type !== 'add' ? { oldNo: no } : {}), ...(type !== 'del' ? { newNo: no } : {}) })
const path = 'lantern.ts'
const first = filler.length + 6
export const source = {
  base: ['const low = 2;', '', '', ...filler, 'const label = `', '', 'warm glow', '`;', 'const watts = 3;', '', 'const later = 7;'].join('\n'),
  head: ['const low = 4;', '', '', ...filler, '/*', '', 'soft glow', '*/', 'const watts = 5;', '', 'const later = 9;'].join('\n')
}
export const review = {
  version: 3, title: 'Adjust lantern brightness', summary: '', status: 'open',
  repo: { base: 'b'.repeat(40), head: 'a'.repeat(40) },
  findings: [], notes: [],
  files: [{ path, hunks: [
    { header: '@@ -1 +1 @@ const label = `;', lines: [row('del', 'const low = 2;', 1), row('add', 'const low = 4;', 1)] },
    { header: '@@ -' + first + ',3 +' + first + ',3 @@ /*', lines: [
      row('del', 'warm glow', first), row('del', '`;', first + 1), row('del', 'const watts = 3;', first + 2),
      row('add', 'soft glow', first), row('add', '*/', first + 1), row('add', 'const watts = 5;', first + 2)
    ] },
    { header: '@@ -' + (first + 4) + ' +' + (first + 4) + ' @@', lines: [row('del', 'const later = 7;', first + 4), row('add', 'const later = 9;', first + 4)] }
  ] }, {
    path: 'settings.json', status: 'added',
    hunks: [{ header: '@@ -0,0 +1,2 @@ /*', lines: [row('add', '{ "light":', 1), row('add', '  true }', 2)] }]
  }]
}

export const many = {
  ...review, files: Array.from({ length: 60 }, (_, i) => ({ ...review.files[0], path: `lantern-${String(i).padStart(2, '0')}.ts` }))
}

// A tall deleted block and a foldable run above the restored lines, and a finding whose card takes text.
export const deleted = {
  ...review,
  findings: [{ id: 'lantern-finding', file: path, line: first + 2, title: 'Brighter lamp', severity: 'minor', message: 'Check the wattage.' }],
  files: [{ path, hunks: [review.files[0].hunks[0],
    { header: '@@ -4,120 +3,0 @@', lines: Array.from({ length: 120 }, (_, i) => row('del', 'const gap = 0;', i + 4)) },
    { header: '@@ -200,30 +200,30 @@', lines: Array.from({ length: 30 }, (_, i) => row('ctx', 'const gap = 0;', i + 200)) },
    ...review.files[0].hunks.slice(1)] }, review.files[1]]
}

const jsonLines = ['/*', ...Array(155).fill('    ' + 'lantern '.repeat(250)), '    last line', '*/']
export const jump = {
  ...review, files: [{
    path: 'jump.json', status: 'added',
    hunks: [{ header: '@@ -0,0 +1,158 @@', lines: jsonLines.map((line, i) => row('add', line, i + 1)) }]
  }]
}
const thread = {
  id: 'PRRT_syntax', path, subjectType: 'LINE', diffSide: 'RIGHT', line: null, originalLine: first,
  isOutdated: true, isResolved: false,
  comments: [{ id: 'PRRC_syntax', author: 'seed', state: 'SUBMITTED', createdAt: '2026-12-01T00:00:00Z',
    body: 'Earlier rendering', originalCommit: 'a'.repeat(40),
    diffHunk: ['@@ -19906,3 +19906,3 @@ /*', '-warm glow', '-`;', '-const watts = 3;', '+soft glow', '+*/', '+const watts = 5;'].join('\n') }]
}
export const threadReview = {
  ...review,
  files: [{ path, hunks: [review.files[0].hunks[0]] }],
  repo: { ...review.repo, headSha: review.repo.head }
}
export const recording = {
  pr: { id: 'PR_syntax', owner: 'sample', repo: 'test', number: 42, url: 'https://github.com/sample/test/pull/42',
    title: review.title, state: 'OPEN', baseSha: review.repo.base, headSha: review.repo.head, viewer: 'seed' },
  threads: [thread], viewed: { [path]: 'UNVIEWED' }
}
