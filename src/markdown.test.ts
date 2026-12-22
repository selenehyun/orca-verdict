import { assert, test } from 'orca/testing'
import { inline, parseMarkdown, safeHref } from './markdown'

test('raw HTML stays text and only https links become links', () => {
  assert.deepEqual(inline('<img src=x onerror=alert(1)> hi'), [{ t: 'text', text: '<img src=x onerror=alert(1)> hi' }])
  assert.deepEqual(inline('[x](javascript:alert(1))'), [{ t: 'text', text: '[x](javascript:alert(1))' }])
  assert.deepEqual(inline('[x](http://a.b)'), [{ t: 'text', text: '[x](http://a.b)' }])
  assert.deepEqual(inline('see [docs](https://docs.github.com/a)'), [{ t: 'text', text: 'see ' }, { t: 'link', text: 'docs', href: 'https://docs.github.com/a' }])
  assert.deepEqual(inline('go https://github.com/o/r.'), [{ t: 'text', text: 'go ' }, { t: 'link', text: 'https://github.com/o/r', href: 'https://github.com/o/r' }, { t: 'text', text: '.' }])
  assert.equal(safeHref('https://user:pw@evil.com'), undefined)
  assert.equal(safeHref('data:text/html,x'), undefined)
  assert.deepEqual(inline('clone https://u:t@github.com/o/r.git first'), [{ t: 'text', text: 'clone https://u:t@github.com/o/r.git first' }], 'a refused address stays as text')
})

test('inline code, bold and italic', () => {
  assert.deepEqual(inline('a `b*c*` **d** *e*'), [
    { t: 'text', text: 'a ' },
    { t: 'code', text: 'b*c*' },
    { t: 'text', text: ' ' },
    { t: 'b', text: 'd' },
    { t: 'text', text: ' ' },
    { t: 'i', text: 'e' }
  ])
})

test('blocks: paragraphs, headings, lists, quotes and fences (a suggestion block is code)', () => {
  const md = '## Title\n\nline one\nline two\n\n- a\n- b\n1. c\n> quoted\n```suggestion\nconst x = 1 <b>\n```\ntail'
  assert.deepEqual(
    parseMarkdown(md).map((b) => b.kind),
    ['h', 'p', 'list', 'list', 'quote', 'code', 'p']
  )
  const code = parseMarkdown(md).find((b) => b.kind === 'code')
  assert.deepEqual(code, { kind: 'code', lang: 'suggestion', text: 'const x = 1 <b>' })
  assert.deepEqual(parseMarkdown('```\nunclosed'), [{ kind: 'code', lang: '', text: 'unclosed' }])
})

test('tables preserve empty headings, aligned inline cells and adjacent paragraphs', () => {
  for (const newline of ['\n', '\r\n']) {
    for (const gap of ['', newline]) {
      const table = ['| | Keyboard | Button |', '| --- | :---: | ---: |', '| 1 | `left\\|right` | [Run](https://example.com/run) |', '| 2 | left\\|right |'].join(newline)
      assert.deepEqual(parseMarkdown(`Before${newline}${gap}${table}${newline}${newline}After`), [
        { kind: 'p', inline: [{ t: 'text', text: 'Before' }] },
        {
          kind: 'table', align: [null, 'center', 'right'],
          header: [[], [{ t: 'text', text: 'Keyboard' }], [{ t: 'text', text: 'Button' }]],
          rows: [
            [[{ t: 'text', text: '1' }], [{ t: 'code', text: 'left|right' }], [{ t: 'link', text: 'Run', href: 'https://example.com/run' }]],
            [[{ t: 'text', text: '2' }], [{ t: 'text', text: 'left|right' }], []]
          ]
        },
        { kind: 'p', inline: [{ t: 'text', text: 'After' }] }
      ])
    }
  }
})

test('table cells pass through the same text and link checks as paragraphs', () => {
  const body = '<script>window.tableRan = true</script>'
  const link = '[Run](javascript:void(0))'
  assert.deepEqual(parseMarkdown(`HTML | Link\n:--- | ---\n| ${body} | ${link} |`), [{
    kind: 'table', align: ['left', null],
    header: [[{ t: 'text', text: 'HTML' }], [{ t: 'text', text: 'Link' }]],
    rows: [[[{ t: 'text', text: body }], [{ t: 'text', text: link }]]]
  }])
  assert.deepEqual(parseMarkdown('A | B\n--- | --- | ---').map(b => b.kind), ['p'])
})

test('large sparse tables bound the expanded cell count and keep the overflow as text', () => {
  const header = 'a|'.repeat(1000)
  const separator = '---|'.repeat(1000)
  const rows = Array.from({ length: 5000 }, (_, i) => `| row ${i} |`)
  const blocks = parseMarkdown([header, separator, ...rows].join('\n'))
  const table = blocks.find(b => b.kind === 'table')
  assert.ok(table)
  assert.equal(table.header.length + table.rows.reduce((sum, row) => sum + row.length, 0), 10000)
  assert.deepEqual(blocks[1], { kind: 'p', inline: [{ t: 'text', text: rows.slice(9).join('\n') }] })
})

test('four-space indentation and Setext rules retain their previous display', () => {
  for (const text of ['    | A | B |\n    | --- | --- |', '| A | B |\n    | --- | --- |', 'A |\n---']) {
    assert.deepEqual(parseMarkdown(text), [{ kind: 'p', inline: [{ t: 'text', text }] }])
  }
})

test('tables consume pipe-free and excess cells until another block begins', () => {
  const start = 'a | b\n--- | ---\none\nx | y | z\n'
  for (const [end, kind] of [['\nTail', 'p'], ['# Title', 'h'], ['> Quote', 'quote'], ['- Item', 'list'], ['```\nx\n```', 'code'], ['---', 'p']]) {
    const blocks = parseMarkdown(start + end)
    const table = blocks[0]
    assert.equal(blocks[1]?.kind, kind)
    assert.ok(table.kind === 'table')
    assert.deepEqual(table.rows, [
      [[{ t: 'text', text: 'one' }], []],
      [[{ t: 'text', text: 'x' }], [{ t: 'text', text: 'y' }]]
    ])
  }
})

test('block quotes contain tables while list items keep their existing display', () => {
  assert.deepEqual(parseMarkdown('> | A | B |\n> | --- | --- |\n> | x | y |'), [{
    kind: 'quote',
    blocks: [{
      kind: 'table', align: [null, null],
      header: [[{ t: 'text', text: 'A' }], [{ t: 'text', text: 'B' }]],
      rows: [[[{ t: 'text', text: 'x' }], [{ t: 'text', text: 'y' }]]]
    }]
  }])
  assert.deepEqual(parseMarkdown('- | A | B |\n  | --- | --- |'), [
    { kind: 'list', ordered: false, items: [[{ t: 'text', text: '| A | B |' }]] },
    { kind: 'p', inline: [{ t: 'text', text: '  | --- | --- |' }] }
  ])
  assert.deepEqual(parseMarkdown('- A list item\n  | A | B |\n  | --- | --- |').map(b => b.kind), ['list', 'p'])
})

test('table cells preserve backslashes except when escaping a pipe', () => {
  const cell = '`C:\\\\temp\\file\\|name`'
  const table = parseMarkdown(`| Single |\n| --- |\n| ${cell} |`)[0]
  assert.ok(table.kind === 'table')
  assert.deepEqual(table.rows, [[[{ t: 'code', text: 'C:\\\\temp\\file|name' }]]])
})
