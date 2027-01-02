import { assert, test } from 'orca/testing'
import { diffMarkdown } from './markdown-diff'
import { parseMarkdown, type Inline } from './markdown'

const diff = (before: string, after: string) => diffMarkdown(parseMarkdown(before, true), parseMarkdown(after, true))
const text = (p: Inline): string => 'text' in p ? p.text : p.children.map(text).join('')
const edits = (parts: Inline[]) => parts.flatMap(p => p.t === 'added' || p.t === 'removed' ? [[p.t, text(p)]] : [])

test('a changed word and a Korean word are marked within the rendered paragraph', () => {
  const [english, korean] = diff('Send your request today.\n\n상자를 먼저 열어요.', 'Send your reply today.\n\n상자를 나중에 열어요.')
  assert.ok(english.kind === 'p' && korean.kind === 'p')
  assert.deepEqual(edits(english.inline), [['removed', 'request'], ['added', 'reply']])
  assert.deepEqual(edits(korean.inline), [['removed', '먼저'], ['added', '나중에']])
})

test('list movement has both ends and a nested list keeps its structure', () => {
  const [list] = diff(
    '- Start\n  - Check the address\n- Pack\n- Deliver\n- Finish',
    '- Start\n  - Check the label\n- Deliver\n- Pack\n- Finish',
  )
  assert.ok(list.kind === 'list')
  assert.deepEqual(list.items.map(item => {
    const [p] = item.blocks
    return [item.mark, p.kind === 'p' && p.inline.map(text).join('')]
  }), [['edited', 'Start'], ['removed', 'Pack'], [undefined, 'Deliver'], ['added', 'Pack'], [undefined, 'Finish']])
  const inner = list.items[0].blocks[1]
  assert.ok(inner.kind === 'list')
  const p = inner.items[0].blocks[0]
  assert.ok(p.kind === 'p')
  assert.deepEqual(edits(p.inline), [['removed', 'address'], ['added', 'label']])
})

test('a table keeps changed cells in their column and shows a new row', () => {
  const [table] = diff('| Step | State |\n| --- | --- |\n| Pack | Almost ready |\n| Send | Waiting |',
    '| Step | State |\n| --- | --- |\n| Pack | Fully ready |\n| Send | Waiting |\n| Track | Ready |')
  assert.ok(table.kind === 'table')
  assert.deepEqual(table.rowMarks, [undefined, 'edited', undefined, 'added'])
  assert.deepEqual(edits(table.rows[0][1]), [['removed', 'Almost'], ['added', 'Fully']])
  assert.deepEqual(table.rows[2].map(cell => cell.map(text).join('')), ['Track', 'Ready'])
})

test('incompatible tables and fenced code blocks render as complete before and after blocks', () => {
  const result = diff('| Item |\n| --- |\n| A |\n\n```sh\necho one\n```',
    '| Item | Count |\n| --- | --- |\n| B | 1 |\n\n```sh\necho two\n```')
  assert.deepEqual(result.map(b => [b.kind, b.mark]), [
    ['table', 'removed'], ['table', 'added'], ['code', 'removed'], ['code', 'added'],
  ])
  assert.deepEqual(result.filter(b => b.kind === 'code').map(b => b.text), ['echo one', 'echo two'])
})

test('a substantially replaced list keeps each version together', () => {
  const result = diff('- Walk west\n- Turn left\n- Take stairs', '- Cycle north\n- Turn right\n- Use elevator')
  assert.deepEqual(result.map(b => [b.kind, b.mark]), [['list', 'removed'], ['list', 'added']])
})

test('an edited footnote keeps one destination when new paragraphs are added before it', () => {
  const out = diff('Ship it.[^box]\n\n[^box]: Small box.', 'Ship it.[^box]\n\nKeep the receipt.\n\n[^box]: Large box.')
  assert.deepEqual(out.map(b => b.kind), ['p', 'p', 'footnotes'])
  const notes = out[2]
  assert.ok(notes.kind === 'footnotes')
  assert.deepEqual(notes.items.map(item => item.id), ['box'])
  const first = notes.items[0].blocks[0]
  assert.ok(first.kind === 'p')
  assert.deepEqual(edits(first.inline), [['removed', 'Small'], ['added', 'Large']])
})

test('an unrelated insertion does not split the changed sentence into a word salad', () => {
  const result = diff('The box ships on Monday to the shop.', 'Every order has a unique identifier.\n\nThe box ships on Friday to the shop.')
  assert.deepEqual(result.map(block => [block.kind, block.mark]), [['p', 'added'], ['p', 'edited']])
  const p = result[1]
  assert.ok(p.kind === 'p')
  assert.deepEqual(edits(p.inline), [['removed', 'Monday'], ['added', 'Friday']])
  assert.deepEqual(diff('The box ships on Monday.', 'Every rider has a bicycle.').map(block => block.mark), ['removed', 'added'])
})

test('rewrapping a paragraph leaves its visible words unchanged', () => {
  const [p] = diff('The quick brown\nfox jumps.', 'The quick brown fox\njumps.')
  assert.deepEqual(p, { kind: 'p', inline: [{ t: 'text', text: 'The quick brown fox jumps.' }] })
})

test('pairing insertions through twenty nested quotes keeps each change', () => {
  function document(after: boolean) {
    let text = after ? 'Keep the blue label.' : 'Keep the white label.'
    for (let level = 1; level <= 20; level++) {
      const contents = after ? `Read instruction ${level}.\n\n${text}` : text
      text = contents.split('\n').map(line => `> ${line}`).join('\n')
    }
    return text
  }
  let [quote] = diff(document(false), document(true))
  for (let level = 20; level >= 1; level--) {
    assert.ok(quote.kind === 'quote')
    const [added, nested] = quote.blocks
    assert.deepEqual(added, { kind: 'p', inline: [{ t: 'text', text: `Read instruction ${level}.` }], mark: 'added' })
    quote = nested
  }
  assert.ok(quote.kind === 'p')
  assert.deepEqual(edits(quote.inline), [['removed', 'white'], ['added', 'blue']])
})

test('a picture whose size alone changed shows before and after', () => {
  const [p] = diff('<img src="./label.png" width="640" alt="Label">', '<img src="./label.png" width="320" alt="Label">')
  assert.ok(p.kind === 'p')
  assert.deepEqual(p.inline.map(part => part.t !== 'removed' && part.t !== 'added' ? part.t : [part.t, part.children.map(child => child.t === 'link' && child.size)]),
    [['removed', [{ width: 640 }]], ['added', [{ width: 320 }]]])
})
