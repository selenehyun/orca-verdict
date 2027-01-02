import { assert, test } from 'orca/testing'
import { MarkdownPreviewLimit, markdownRelative, parseMarkdown, safeHref } from './markdown'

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

test('links and images without visible labels show their safe destination', () => {
  const href = 'https://example.com/open'
  for (const markdown of [`![](${href})`, `[](${href})`, `[ \t ](${href})`, `[&nbsp;](${href})`,
    `[![](https://example.com/shot.png)](${href})`]) {
    const [block] = parseMarkdown(markdown)
    assert.ok(block.kind === 'p')
    assert.deepEqual(block.inline, [{ t: 'link', href, title: undefined, children: [{ t: 'text', text: href }] }], markdown)
  }
  assert.equal(visible(parseMarkdown('![](javascript:void(0))')).trim(), '![](javascript:void(0))')
})

test('a picture GitHub writes as HTML is a link, and never its tag', () => {
  const src = 'https://github.com/user-attachments/assets/0b7f3c52-1111-4222-8333-944445555666'
  const img = `<img width="1512" height="982" alt="image" src="${src}" />`
  const asset = '0b7f3c52-1111-4222-8333-944445555666'
  const plain = (text: string, href: string) => ({ t: 'link', href, title: undefined, children: [{ t: 'text', text }] })
  // What is attached on GitHub names its picture, with the size when the tag gives one.
  const small = (text: string, href = src) => ({ ...plain(text, href), picture: { asset } })
  const link = (text: string, href = src) => ({ ...plain(text, href), picture: { asset, width: 1512, height: 982 } })
  const p = (...inline: unknown[]) => ({ kind: 'p', inline })
  const text = (value: string) => ({ t: 'text', text: value })
  const literal = (value: string) => ({ kind: 'literal', text: value })
  for (const [source, expected] of [
    [img, [p(link('image'))]],
    [`Now:\n${img}\nBetter.`, [p(text('Now:\n'), link('image'), text('\nBetter.'))]],
    [`<img src='${src}'>`, [p(small('image'))]],
    [`<IMG alt="a > b &amp; c" src=${src}>`, [p(small('a > b & c'))]],
    [`<img alt="src=https://example.com/other" src="${src}">`, [p(small('src=https://example.com/other'))]],
    [`${img}\nThe **menu**`, [p(link('image')), literal('The **menu**')]],
    [`<a href="${src}"><img src="${src}" alt="Menu" style="max-width: 100%;"></a>`, [p(small('Menu'))]],
    [`<a href="https://example.com/run"><img alt="Run" src="${src}"></a>`, [p(small('Run', 'https://example.com/run'))]],
    [`<a href="javascript:void(0)"><img alt="Run" src="${src}"></a>`, [p(small('Run'))]],
    [`<p align="center">\n  <a href="${src}">${img}</a>\n  ${img}\n</p>`, [p(link('image')), p(link('image'))]],
    [`<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="https://example.com/dark.png">\n  <img alt="Logo" src="${src}">\n</picture>`, [p(small('Logo'))]],
    [`<picture><source srcset="https://example.com/dark.png"><img alt="Logo" src="${src}"></picture> here`, [p(small('Logo'), text(' here'))]],
    [`<table><tr><td>${img}</td></tr></table>`, [literal('<table><tr><td>'), p(link('image')), literal('</td></tr></table>')]],
    [`<a href="https://example.com">${img}</a> https://example.com/next`, [p(link('image', 'https://example.com/'), text(' '), plain('https://example.com/next', 'https://example.com/next'))]],
    [`![Menu](${src})`, [p(small('Menu'))]],
    [`[![Menu](${src})](https://example.com/run)`, [p(small('Menu', 'https://example.com/run'))]],
    // A video is pasted as its bare address; a picture from elsewhere is not GitHub's, even in a link to one that is.
    [src, [p(plain(src, src))]],
    [`[Menu](${src})`, [p(plain('Menu', src))]],
    ['![Menu](https://example.com/a.png)', [p(plain('Menu', 'https://example.com/a.png'))]],
    [`<a href="${src}"><img alt="Menu" src="https://example.com/a.png"></a>`, [p(plain('Menu', src))]],
    // Code, comments and unsafe addresses stay as written.
    ['`' + img + '`', [p({ t: 'code', text: img })]],
    ['```html\n' + img + '\n```', [{ kind: 'code', lang: 'html', text: img }]],
    [`Use <code>${img}</code>`, [p(text('Use '), text('<code>'), text(img), text('</code>'))]],
    ...[`<pre>${img}</pre>`, `<p><code>${img}</code></p>`, `<!-- ${img} -->`, '<img src="javascript:void(0)">', '<img src="http://example.com/a.png">',
      '<img src="data:image/png;base64,AAAA">', '<img src="/a.png">', '<img alt="No address">'].map(html => [html, [literal(html)]])
  ] as [string, unknown][]) assert.deepEqual(parseMarkdown(source), expected, source)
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
  const [result] = parseMarkdown(table + '\n' + image)
  assert.ok(result.kind === 'table')
  assert.deepEqual(result.rows[1][0], [{ t: 'link', href: 'https://example.com/shot.png', title: undefined, children: [{ t: 'text', text: 'Before | After' }] }])
  for (const html of ['<div> A | B\n--- | ---', '<ul> entire | tail\n</ul>']) {
    const blocks = parseMarkdown(html)
    assert.equal(blocks.length, 1)
    assert.ok(blocks[0].kind === 'literal' && blocks[0].text.includes(html))
  }
})

test('non-breaking spaces keep their text and table formatting inside containers', () => {
  const source = '| Plan | Result |\n| --- | --- |\n| Build | Passed\u00a0 |'
  for (const input of [source, source.replace(/^/gm, '> '), '- ' + source.replace(/\n/g, '\n  ')]) {
    const [block] = parseMarkdown(input)
    const table = block.kind === 'quote' ? block.blocks[0] : block.kind === 'list' ? block.items[0].blocks[0] : block
    assert.ok(table.kind === 'table')
    assert.deepEqual(table.rows[0][1], [{ t: 'text', text: 'Passed\u00a0' }])
  }
  for (const row of ['\u00a0| Build | Passed |', '| Build | Passed |\u00a0', '\u2003| Build | Passed | Verified |']) {
    const [table] = parseMarkdown('| Plan | Result |\n| --- | --- |\n' + row)
    assert.ok(table.kind === 'table')
    assert.deepEqual(visible(table.rows).match(/[a-z]+/gi), row.match(/[a-z]+/gi))
  }
})

test('HTML blocks after a table retain pipe-separated text', () => {
  const [result] = parseMarkdown(table + '\n<kbd>\nCtrl | Shift\n</kbd>')
  assert.ok(result.kind === 'table')
  assert.equal(result.rows[2][0].map(p => 'text' in p ? p.text : '').join(''), 'Ctrl | Shift')
})

test('indented code, Setext, short rows and quoted tables keep surplus cells in the last column', () => {
  const result = parseMarkdown('    | A | B |\n    | --- | --- |\n\nA |\n---\n\nA | B\n--- | ---\none\nx | y | extra\n > quoted\n\n   > ' + table.replace(/\n/g, '\n   > '))
  assert.deepEqual(result.map(b => b.kind), ['code', 'h', 'table', 'quote', 'quote'])
  assert.ok(result[2].kind === 'table')
  assert.deepEqual(result[2].rows.map(row => row.map(p => p.map(x => 'text' in x && x.text).join(''))), [['one', ''], ['x', 'y | extra']])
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
    else {
      const body = block.blocks[0]
      assert.ok(body.kind === 'table')
      assert.deepEqual(body.rows[1][0], [{ t: 'text', text: 'Output' }, { t: 'text', text: ' | artifact' }])
    }
  }
  const compact = parseMarkdown('<details open><summary>Notes</summary>**Fixture** only</details>')[0]
  assert.ok(compact.kind === 'details' && compact.open)
  for (const html of ['<details><summary>Unclosed</summary>Keep', '<details onclick="alert(1)">bad</details>']) {
    assert.deepEqual(parseMarkdown(html), [{ kind: 'literal', text: html }])
  }
  const fenced = parseMarkdown('<details>\n\n```html\n</details>\n```\n</details>')
  assert.deepEqual(fenced.find(block => block.kind === 'code'), { kind: 'code', lang: 'html', text: '</details>' })
})

test('an escaped pipe inside details stays inside its table cell', () => {
  const [details] = parseMarkdown('<details>\n\n' + table + '\n| `a\\|b` |\n| next |\n\n</details>')
  assert.ok(details.kind === 'details')
  const [body] = details.blocks
  assert.ok(body.kind === 'table')
  assert.deepEqual(body.rows[1][0], [{ t: 'code', text: 'a|b' }])
  assert.deepEqual(body.rows[2][0], [{ t: 'text', text: 'next' }])
})

test('size guards preserve source while letting ordinary long answers through', () => {
  const sparse = '| h'.repeat(1000) + '|\n' + '|---'.repeat(1000) + '|\n' + '| x |\n'.repeat(5000)
  for (const src of [sparse, '**_a '.repeat(6400), '> '.repeat(4000) + 'deep content']) {
    assert.deepEqual(parseMarkdown(src), [{ kind: 'literal', text: src }])
  }
  const normal = '# Title\n\n```\n' + '|'.repeat(40) + '\n```\n\n' + 'Line of explanation.\n'.repeat(294)
  assert.deepEqual(parseMarkdown(normal).map(b => b.kind), ['h', 'code', 'p'])
  const noisy = '**_a '.repeat(6400)
  const [fence, fallback, tail] = parseMarkdown('```\n' + noisy + '\n```\n\n' + noisy + '\n\n**Formatted tail**')
  assert.deepEqual(fence, { kind: 'code', lang: '', text: noisy })
  assert.ok(fallback.kind === 'literal' && fallback.text.trimEnd() === noisy.trimEnd())
  assert.ok(tail.kind === 'p' && tail.inline[0].t === 'b')
  const heading = '## Title\n\n'
  assert.deepEqual(parseMarkdown(heading + '🧪'.repeat(65_536 - heading.length)).map(block => block.kind), ['h', 'p'])
})

function longMarkdownSamples() {
  const paragraphs = Array.from({ length: 40 }, (_, section) => Array.from({ length: 10 }, (_, item) =>
    `**Finding ${section + 1}.${item + 1}** The check for widget_result_${section}_${item} compares the cached value with the seeded result.`
  ).join(' '))
  const code = Array.from({ length: 10 }, (_, block) =>
    '```ts\n' + Array.from({ length: 12 }, (_, row) => `const widget_result_${block}_${row} = expected_result_${row}`).join('\n') + '\n```')
  const rows = Array.from({ length: 200 }, (_, row) => `| Widget ${row} | Ready | 42 ms | pass | local | checked |`)
  const review = [
    '## Widget review', ...paragraphs, '## Examples', ...code, '## Measurements',
    ['| Widget | State | Time | Result | Scope | Notes |', '| --- | --- | --- | --- | --- | --- |', ...rows].join('\n'),
    '## Follow-up',
    '- [x] Verify numbers\n- [ ] Repeat after the next change',
    '<details>\n<summary>Build notes</summary>\n\nThe fixture uses **seeded widgets**.\n</details>'
  ].join('\n\n')
  const answer = '## Answer\n\nThe **trace** follows the seeded worker.\n\n```ts\n' +
    'const worker_result = await next_widget(expected_widget_result)\n'.repeat(640)
  return {
    review: review + '\n\n' + 'Review complete. '.repeat(1600).slice(0, 60 * 1024 - review.length - 2),
    answer: answer.slice(0, 40 * 1024 - 4) + '\n```'
  }
}

test('a 60 KiB review and a 40 KiB code-heavy answer keep their Markdown', () => {
  const { review, answer } = longMarkdownSamples()
  assert.equal(review.length, 60 * 1024)
  assert.equal(answer.length, 40 * 1024)
  const result = parseMarkdown(review)
  assert.deepEqual(result.filter(block => block.kind !== 'p').map(block => block.kind),
    ['h', 'h', ...Array(10).fill('code'), 'h', 'table', 'h', 'list', 'details'])
  assert.equal(result.filter(block => block.kind === 'p').flatMap(block => block.inline).filter(part => part.t === 'b').length, 400)
  const bigTable = result.find(block => block.kind === 'table')
  assert.ok(bigTable?.kind === 'table')
  assert.equal(bigTable.rows.length, 200)
  assert.equal(bigTable.header.length, 6)
  assert.deepEqual(parseMarkdown(answer).map(block => block.kind), ['h', 'p', 'code'])
})

test('10,000 rendered cells fit with room for non-table content', () => {
  const source = ['| A | B | C | D |', '|---|---|---|---|', ...Array(2499).fill('| 1 | 2 | 3 | 4 |'), '', '## Tail'].join('\n')
  const [full, tail] = parseMarkdown(source)
  assert.ok(full.kind === 'table' && tail.kind === 'h')
  assert.equal(full.header.length * (full.rows.length + 1), 10_000)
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

test('Markdown keeps visible text in reference, footnote and empty-marker edge cases', () => {
  const samples = [
    ['[Named][ref]\n\n[ref]: https://example.com/ "Reference title"', ['Named', 'Reference title']],
    ['[unused]: https://example.com/defined', ['https://example.com/defined']],
    ['Here[^note]\n\n[^note]: Footnote payload', ['Here', 'Footnote payload']],
    ['<!-- hidden note -->', ['<!-- hidden note -->']],
    ['#', ['#']],
    ['-', ['-']],
    ['1.', ['1.']],
    ['[Visible](https://example.com/ "Tooltip")', ['Visible']],
    ['Before  \nAfter', ['Before', 'After']],
    ['Before\\\nAfter', ['Before', 'After']]
  ] as const
  for (const [source, expected] of samples) {
    const text = visible(parseMarkdown(source))
    for (const fragment of expected) assert.ok(text.includes(fragment), source)
  }
  const [details] = parseMarkdown('<details><summary></summary>Body</details>')
  assert.ok(details.kind === 'details' && details.summary === undefined, 'a blank summary is no title')
  assert.equal(visible(details.blocks).trim(), 'Body')
  const [link] = parseMarkdown('[Visible](https://example.com/ "Tooltip")')
  assert.ok(link.kind === 'p' && link.inline[0].t === 'link' && link.inline[0].title === 'Tooltip')
  const [breaks] = parseMarkdown('Before  \nAfter\\\nEnd')
  assert.ok(breaks.kind === 'p')
  assert.deepEqual(breaks.inline.map(part => part.t), ['text', 'br', 'text', 'br', 'text'])
  assert.deepEqual(parseMarkdown('---'), [{ kind: 'hr' }])
})

test('short, surplus, escaped and HTML table rows keep every source word', () => {
  for (const row of ['| Solo |', '| First | Second | Third | Fourth |', '| Escaped\\|Pipe | More | Last |',
    '| Even\\\\| Split | Surplus |', '<kbd>\nCtrl | Shift | Option\n</kbd>', '<img alt="Before | After | Middle" />']) {
    const source = '| Left | Right |\n| --- | --- |\n' + row
    const output = visible(parseMarkdown(source))
    assert.deepEqual(output.match(/[a-z]+/gi), source.match(/[a-z]+/gi), row)
  }
})

test('mixed content, deep lists and long token runs keep source words once', () => {
  const nested = Array.from({ length: 60 }, (_, i) => '  '.repeat(i) + '- Depth' + String(i).padStart(2, '0')).join('\n')
  const long = Array.from({ length: 6100 }, (_, i) => 'Word' + String(i).padStart(4, '0')).join('\n\n')
  const sample = '## Heading\n\n- [x] Checked\n  - Nested\n\n~~Strike~~\n\n<details>\n<summary>Label</summary>\nBody\n</details>\n\n' + table + '\n' + image
  const mixed = visible(parseMarkdown(sample))
  for (const word of ['Heading', 'Checked', 'Nested', 'Strike', 'Label', 'Body', 'item', 'Before', 'After']) {
    assert.equal(mixed.split(word).length, 2, word)
  }
  assert.deepEqual(visible(parseMarkdown(nested)).match(/Depth\d\d/g), nested.match(/Depth\d\d/g))
  const overflow = parseMarkdown(long)
  assert.equal(overflow.at(-1)?.kind, 'literal')
  assert.deepEqual(visible(overflow).match(/Word\d{4}/g), long.match(/Word\d{4}/g))
})
test('documents render headings, metadata, alerts, footnotes and harmless inline tags', () => {
  const doc = parseMarkdown([
    '---', 'title: Shipping', '---', '', '## Pack', '',
    '> [!NOTE]', '> Bring **a label**.', '', 'Press <kbd>Enter</kbd><br>H<sub>2</sub>O and m<sup>2</sup>.[^label]',
    '', '[^label]: Printable label.',
  ].join('\n'), true)
  assert.deepEqual(doc.map(b => b.kind), ['frontMatter', 'h', 'alert', 'p', 'footnotes'])
  assert.ok(doc[1].kind === 'h' && doc[1].depth === 2)
  assert.ok(doc[2].kind === 'alert' && doc[2].blocks[0].kind === 'p')
  assert.deepEqual(doc[2].blocks[0].inline, [
    { t: 'text', text: 'Bring ' }, { t: 'b', children: [{ t: 'text', text: 'a label' }] }, { t: 'text', text: '.' },
  ])
  assert.ok(doc[3].kind === 'p')
  assert.deepEqual(doc[3].inline.map(p => p.t), ['text', 'kbd', 'br', 'text', 'sub', 'text', 'sup', 'text', 'footnote'])
  assert.ok(doc[4].kind === 'footnotes')
  assert.deepEqual(doc[4].items[0].blocks, [{ kind: 'p', inline: [{ t: 'text', text: 'Printable label.' }] }])
})

test('document URLs resolve inside the repository and executable markup stays text', () => {
  assert.deepEqual(markdownRelative('../assets/box%20icon.png', 'guides/pack.md'), { path: 'assets/box icon.png', hash: '' })
  assert.deepEqual(markdownRelative('#포장', 'guides/pack.md'), { path: 'guides/pack.md', hash: '포장' })
  for (const href of ['javascript:void(0)', 'data:image/png,contents', '//example.com/a.png', '..%2fsecret']) {
    assert.equal(markdownRelative(href, 'guides/pack.md'), undefined, href)
  }
  const doc = parseMarkdown([
    '<script>sample()</script>', '', '<style>p {color:red}</style>', '', '<iframe src="https://example.com"></iframe>', '',
    '[link](javascript:void(0)) ![picture](data:image/png,contents)', '',
    '<img src="https://example.com/box.png" onerror="sample()" alt="Box">',
  ].join('\n'), true)
  assert.deepEqual(doc.slice(0, 3).map(b => b.kind), ['literal', 'literal', 'literal'])
  assert.ok(doc[3].kind === 'p' && doc[3].inline.every(p => p.t === 'text'))
  assert.ok(doc[4].kind === 'p')
  assert.deepEqual(doc[4].inline, [{
    t: 'link', href: 'https://example.com/box.png', title: undefined, children: [{ t: 'text', text: 'Box' }], image: true,
  }])
})

test('documents keep linked and relative HTML picture addresses', () => {
  const [linked, tag] = parseMarkdown('[![Label](./old.png)](https://example.com)\n\n<img src="./logo.png" onerror="sample()" alt="Logo">', true)
  assert.ok(linked.kind === 'p' && tag.kind === 'p')
  const [badge] = linked.inline, [logo] = tag.inline
  assert.ok(badge.t === 'link' && logo.t === 'link')
  assert.equal(badge.href, 'https://example.com/')
  assert.equal(badge.imageSource, './old.png')
  assert.equal(logo.href, './logo.png')
  assert.equal(logo.relative, true)
})

test('a picture of a document has the size its tag gives, and one that makes no sense counts as none', () => {
  const size = (attributes: string) => {
    const [p] = parseMarkdown(`<img src="./label.png" ${attributes}>`, true)
    return p.kind === 'p' && p.inline[0].t === 'link' && p.inline[0].size
  }
  assert.deepEqual(size('width="640" height="260"'), { width: 640, height: 260 })
  assert.deepEqual(size('width=640px'), { width: 640 })
  assert.deepEqual(size('height="24"'), { height: 24 })
  for (const none of ['', 'width="100%"', 'width="0" height="-4"', 'width="wide" height="1e9"', 'width="99999999999"', 'width="6.4.0"']) assert.equal(size(none), undefined, none)
  const [linked] = parseMarkdown('<a href="https://example.com"><img src="./label.png" width="90%" height="40"></a>', true)
  assert.ok(linked.kind === 'p' && linked.inline[0].t === 'link')
  assert.deepEqual(linked.inline[0].size, { height: 40 })
})

test('an indented second footnote paragraph stays with its first paragraph', () => {
  const result = parseMarkdown('A label.[^label]\n\n[^label]: Print it.\n\n    Keep a copy.', true)
  assert.deepEqual(result.map(block => block.kind), ['p', 'footnotes'])
  const notes = result[1]
  assert.ok(notes.kind === 'footnotes')
  assert.deepEqual(notes.items[0].blocks, [
    { kind: 'p', inline: [{ t: 'text', text: 'Print it.' }] },
    { kind: 'p', inline: [{ t: 'text', text: 'Keep a copy.' }] },
  ])
})

test('nested definitions resolve and unused definitions remain visible as source', () => {
  const [p, , notes, unused] = parseMarkdown('Read this.[^list]\n\n- Item\n\n  [^list]: A nested note.\n\n[^unused]: Keep this source.', true)
  assert.ok(p.kind === 'p' && unused.kind === 'literal' && notes.kind === 'footnotes')
  assert.equal(p.inline.at(-1)?.t, 'footnote')
  assert.equal(unused.text.trim(), '[^unused]: Keep this source.')
  assert.equal(notes.items[0].id, 'list')
})

test('document preview parses a full manual made of ordinary short paragraphs', () => {
  const manual = Array.from({ length: 2500 }, (_, i) => `## Section ${i + 1}\n\nKeep a copy of the shipping receipt with the printed return label.`).join('\n\n')
  const blocks = parseMarkdown(manual, true)
  assert.equal(blocks.length, 5000)
  assert.deepEqual(blocks.at(-1), {
    kind: 'p', inline: [{ t: 'text', text: 'Keep a copy of the shipping receipt with the printed return label.' }],
  })
})

test('a long illustrated guide renders its final section', () => {
  const text = Array.from({ length: 1050 }, (_, n) => [
    `## Step ${n + 1}`, '',
    'Keep **one** [printed copy](./labels.md) beside the `label` and tick each item.', '',
    '- Check the address', '- File the receipt', '- Mark the box',
  ].join('\n')).join('\n\n')
  const result = parseMarkdown(text, true)
  assert.equal(result.length, 3150)
  assert.equal(result.at(-1)?.kind, 'list')
})

test('a document over the rendering budget reports the limit', () => {
  const section = '# Supplies\n\n**A** *B* `C` [D](a)\n\n'
  assert.throws(() => parseMarkdown(section.repeat(5500), true), error => error instanceof MarkdownPreviewLimit)
})
