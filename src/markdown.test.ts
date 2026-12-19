import { assert, test } from 'orca/testing'
import { inline, parseMarkdown, safeHref } from './gh-model'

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
