import { assert, test } from 'orca/testing'
import { parseMarkdown, safeHref } from './markdown'

const table = '| A |\n| --- |\n| item |'
const image = '<img alt="Before | After" src="https://example.com/shot.png" />'

test('HTML stays text, dangerous links are refused and entities are decoded once', () => {
  const block = parseMarkdown('A &amp; &#38; &amp;lt; &CounterClockwiseContourIntegral; `&amp;` [Run](https://example.com/?a=1&amp;b=2 "A &amp; B") [Unsafe](javascript:void(0)) <img src=x>')[0]
  assert.ok(block.kind === 'p')
  assert.deepEqual(block.inline.filter(p => p.t === 'link' || p.t === 'code'), [
    { t: 'code', text: '&amp;' },
    { t: 'link', href: 'https://example.com/?a=1&b=2', title: 'A & B', children: [{ t: 'text', text: 'Run' }] }
  ])
  const text = block.inline.flatMap(p => p.t === 'text' ? [p.text] : []).join('')
  for (const fragment of ['A & & &lt; &CounterClockwiseContourIntegral;', '[Unsafe](javascript:void(0))', '<img src=x>']) assert.ok(text.includes(fragment))
  assert.equal(safeHref('https://user:pw@evil.com'), undefined)
  assert.equal(safeHref('data:text/html,x'), undefined)
  assert.equal(safeHref('http://example.com'), undefined)
})

test('tables keep empty headings, align cells, and preserve code backslashes', () => {
  const src = ['Before', '', '| | Keyboard | Button |', '| --- | :---: | ---: |', '| 1 | `key\\|tap C:\\\\file` | [Run](https://example.com/run) |', '', 'After'].join('\r\n')
  const result = parseMarkdown(src)
  assert.deepEqual(result.map(b => b.kind), ['p', 'table', 'p'])
  const b = result[1]
  assert.ok(b.kind === 'table')
  assert.deepEqual(b.align, [null, 'center', 'right'])
  assert.deepEqual(b.header[0], [])
  assert.deepEqual(b.rows[0][1], [{ t: 'code', text: 'key|tap C:\\\\file' }])
})

test('a table keeps the whole lone HTML tag that follows it', () => {
  const result = parseMarkdown(table + '\n' + image)
  assert.equal(result[0].kind, 'table')
  assert.deepEqual(result[1], { kind: 'literal', text: image })
  for (const html of ['<div> A | B\n--- | ---', '<ul> entire | tail\n</ul>']) {
    const blocks = parseMarkdown(html)
    assert.equal(blocks.length, 1)
    assert.ok(blocks[0].kind === 'literal' && blocks[0].text.includes(html))
  }
})

test('indented code, Setext, short rows, extra cells and quoted tables follow GFM', () => {
  const result = parseMarkdown('    | A | B |\n    | --- | --- |\n\nA |\n---\n\nA | B\n--- | ---\none\nx | y | extra\n > quoted\n\n   > ' + table.replace(/\n/g, '\n   > '))
  assert.deepEqual(result.map(b => b.kind), ['code', 'h', 'table', 'quote', 'quote'])
  assert.ok(result[2].kind === 'table')
  assert.deepEqual(result[2].rows.map(row => row.map(p => p.map(x => 'text' in x && x.text).join(''))), [['one', ''], ['x', 'y']])
  assert.ok(result[4].kind === 'quote' && result[4].blocks[0].kind === 'table')
})

test('check lists preserve state and nested ordered lists keep blocks in their item', () => {
  const result = parseMarkdown('- [x] Done\n- [ ] Pending\n\n3. Start\n\n   - Nested\n\n   | A |\n   | --- |\n   | value |\n\n   ```txt\n   code\n   ```')
  assert.equal(result.length, 2)
  const [check, ordered] = result
  assert.ok(check.kind === 'list' && ordered.kind === 'list')
  assert.deepEqual(check.items.map(item => item.checked), [true, false])
  assert.equal(ordered.start, 3)
  assert.deepEqual(ordered.items[0].blocks.map(b => b.kind), ['p', 'list', 'table', 'code'])
})

test('strikethrough includes inline formatting', () => {
  const block = parseMarkdown('Keep ~~old **value**~~')[0]
  assert.ok(block.kind === 'p')
  assert.deepEqual(block.inline[1], { t: 'del', children: [
    { t: 'text', text: 'old ' }, { t: 'b', children: [{ t: 'text', text: 'value' }] }
  ] })
})

test('details parse a Markdown body and keep unusual tags as text', () => {
  for (const gap of ['\n', '\n\n']) {
    const block = parseMarkdown('<details>\n<summary>Notes</summary>' + gap + table + gap + 'Output | artifact\n</details>')[0]
    assert.ok(block.kind === 'details' && !block.open)
    assert.deepEqual(block.summary, [{ t: 'text', text: 'Notes' }])
    assert.equal(block.blocks[0].kind, 'table')
    if (gap === '\n\n') assert.deepEqual(block.blocks[1], { kind: 'p', inline: [{ t: 'text', text: 'Output | artifact' }] })
    else assert.deepEqual(block.blocks[1], { kind: 'literal', text: 'Output | artifact' })
  }
  const compact = parseMarkdown('<details open><summary>Notes</summary>**Fixture** only</details>')[0]
  assert.ok(compact.kind === 'details' && compact.open)
  for (const html of ['<details><summary>Unclosed</summary>Keep', '<details onclick="alert(1)">bad</details>']) {
    assert.deepEqual(parseMarkdown(html), [{ kind: 'literal', text: html }])
  }
  const fenced = parseMarkdown('<details>\n\n```html\n</details>\n```\n</details>')
  assert.deepEqual(fenced.find(block => block.kind === 'code'), { kind: 'code', lang: 'html', text: '</details>' })
})

test('size guards preserve source while letting ordinary long answers through', () => {
  const sparse = '| h'.repeat(1000) + '|\n' + '|---'.repeat(1000) + '|\n' + '| x |\n'.repeat(5000)
  for (const src of [sparse, '**_a '.repeat(6400), '> '.repeat(4000) + 'deep content']) {
    assert.deepEqual(parseMarkdown(src), [{ kind: 'literal', text: src }])
  }
  const normal = '# Title\n\n```\n' + '|'.repeat(40) + '\n```\n\n' + 'Line of explanation.\n'.repeat(294)
  assert.deepEqual(parseMarkdown(normal).map(b => b.kind), ['h', 'code', 'p'])
})

test('the rendered cell limit retains the raw table and the following block', () => {
  const text = '| h'.repeat(20) + '|\n' + '|---'.repeat(20) + '|\n' + '| x |\n'.repeat(510)
  const result = parseMarkdown(text + '\n## Tail')
  assert.ok(result[0].kind === 'literal')
  assert.equal(result[0].text.trimEnd(), text.trimEnd())
  assert.equal(result[1].kind, 'h')
})

function visible(value: unknown): string {
  if (!value || typeof value !== 'object') return ''
  if (Array.isArray(value)) return value.map(visible).join(' ')
  if ('text' in value && typeof value.text === 'string') return value.text
  return Object.values(value).map(visible).join(' ')
}

test('mixed content, deep lists and long token runs keep source words once', () => {
  const nested = Array.from({ length: 60 }, (_, i) => '  '.repeat(i) + '- Depth' + String(i).padStart(2, '0')).join('\n')
  const long = Array.from({ length: 4200 }, (_, i) => 'Word' + String(i).padStart(4, '0')).join('\n\n')
  const sample = '## Heading\n\n- [x] Checked\n  - Nested\n\n~~Strike~~\n\n<details>\n<summary>Label</summary>\nBody\n</details>\n\n' + table + '\n' + image
  const mixed = visible(parseMarkdown(sample))
  for (const word of ['Heading', 'Checked', 'Nested', 'Strike', 'Label', 'Body', 'item', 'Before', 'After']) {
    assert.equal(mixed.split(word).length, 2, word)
  }
  for (const [source, words] of [[nested, /Depth\d\d/g], [long, /Word\d{4}/g]] as const) {
    assert.deepEqual(visible(parseMarkdown(source)).match(words), source.match(words))
  }
})
