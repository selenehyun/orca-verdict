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
