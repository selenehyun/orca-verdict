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
      assert.deepEqual(parseMarkdown(`Before${newline}${gap}${table}${newline}${gap}After`), [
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
  assert.deepEqual(parseMarkdown(`HTML | Link\n:--- | ---\n${body} | ${link}`), [{
    kind: 'table', align: ['left', null],
    header: [[{ t: 'text', text: 'HTML' }], [{ t: 'text', text: 'Link' }]],
    rows: [[[{ t: 'text', text: body }], [{ t: 'text', text: link }]]]
  }])
  assert.deepEqual(parseMarkdown('A | B\n--- | --- | ---').map(b => b.kind), ['p'])
})
