// Invented files for the real Markdown preview screen. The texts are held by file.read, like a PR checkout.
const base = 'b'.repeat(40)
const head = 'a'.repeat(40)
const path = 'docs/packing.md'
const next = 'docs/delivery.markdown'
const long = 'docs/labels.md'

const packing = (after) => [
  '# Packing guide', '',
  `Keep the label ${after ? 'inside' : 'outside'} the box.`, '',
  '- Check the address',
  '- Fold the label',
  ...(after ? ['- Add a return address'] : []), '',
  '| Box | Limit |', '| --- | --- |',
  `| Small | ${after ? '3 kg' : '2 kg'} |`, '| Medium | 8 kg |', '',
  '```sh', `pack --label ${after ? 'inside' : 'outside'}`, '```', '',
  '> [!NOTE]', '> Keep one copy of the label.',
].join('\n')
const delivery = [
  '# Delivery guide', '', 'Keep the receipt until the box arrives.', '',
  '- Confirm the address', '- Save the tracking number', '',
  '| Service | Delivery |', '| --- | --- |', '| Standard | 3 days |', '| Express | Next day |', '',
  '```sh', 'track --latest', '```', '',
  '> [!NOTE]', '> Tracking starts after pickup.',
].join('\n')
const length = 5000
const labels = (after, all = false) => Array.from({ length: length / 2 }, (_, i) =>
  `Label ${after && (all || i === 0 || i === 2400) ? 'batch' : 'number'} ${i + 1}. Keep a copy of the shipping receipt and a printed return label.`).join('\n\n') + '\n\n'
const patch = (before, after, snippet = Infinity) => {
  const a = before?.split('\n').slice(0, snippet) ?? []
  const b = after?.split('\n').slice(0, snippet) ?? []
  return [{ header: `@@ -${a.length ? 1 : 0},${a.length} +1,${b.length} @@`, lines: [
    ...a.map((text, i) => ({ type: 'del', oldNo: i + 1, text })), ...b.map((text, i) => ({ type: 'add', newNo: i + 1, text })),
  ] }]
}
const packingEdits = new Map([
  ['Keep the label outside the box.', 'Keep the label inside the box.'],
  ['| Small | 2 kg |', '| Small | 3 kg |'],
  ['pack --label outside', 'pack --label inside'],
])
let newNo = 0
const packingLines = packing(false).split('\n').flatMap((text, i) => {
  const oldNo = i + 1
  const replacement = packingEdits.get(text)
  if (replacement) return [{ type: 'del', oldNo, text }, { type: 'add', newNo: ++newNo, text: replacement }]
  const unchanged = { type: 'ctx', oldNo, newNo: ++newNo, text }
  return text === '- Fold the label' ? [unchanged, { type: 'add', newNo: ++newNo, text: '- Add a return address' }] : [unchanged]
})
export const review = {
  version: 4, id: 'sample-markdown-preview', title: 'Packing and delivery guides', status: 'open',
  github: { owner: 'fixture', repo: 'packing', number: 42, url: 'https://github.com/fixture/packing/pull/42', baseSha: base, headSha: head, mergeBase: base },
  files: [
    { path, hunks: [{ header: '@@ -1,18 +1,19 @@', lines: packingLines }] },
    { path: next, status: 'added', hunks: patch(undefined, delivery) },
    { path: long, hunks: patch(labels(false), labels(true), 1) },
    { path: 'docs/spacing.md', hunks: patch('Keep the label.', 'Keep the label.', 1) },
  ],
  findings: [{ id: 'label-location', file: path, line: 3, severity: 'minor', title: 'Confirm the label location', message: 'Check the new instructions.' }],
  notes: [],
}
export const recording = {
  pr: { ...review.github, title: review.title, state: 'OPEN', isDraft: false, id: 'seed-packing', viewer: 'reviewer', author: 'contributor' },
  viewed: Object.fromEntries(review.files.map(file => [file.path, 'UNVIEWED'])),
  threads: [{
    id: 'label-thread', path, subjectType: 'LINE', diffSide: 'RIGHT', startDiffSide: 'RIGHT',
    line: 3, startLine: 3, originalLine: 3, originalStartLine: 3, isResolved: false, viewerCanReply: true,
    comments: [{
      id: 'label-comment', body: 'Check the address first.', author: 'contributor', createdAt: '2026-12-19T09:00:00Z', url: review.github.url,
      state: 'SUBMITTED', commitSha: head, path, diffHunk: '@@ -1,3 +1,3 @@\n+Keep the label inside the box.',
    }],
  }],
}
export function read({ ref, path: name }) {
  if (name === path) return packing(ref !== base) + (ref === head || ref === base ? '' : [
    '', '', '[Inside the guide](#packing-guide) and [Checklist](./checklist.md).', '',
    '<img src="./label.png" alt="Label">', '', '![External picture](https://example.com/label.png)', '',
    '## Note 1', '', 'About the label.[^label]', '', '[^label]: Save one copy.', '', '    Check its number.', '',
    '```mermaid', 'flowchart LR', `A[${'Packing label '.repeat(300)}] --> B`, '```', '',
    '<script>sample()</script>', '', '<iframe src="https://example.com"></iframe>', '',
    '[Unsafe](javascript:void(0)) ![Unsafe picture](data:image/png,contents)', '',
    '<img src="https://example.com/box.png" onerror="sample()" alt="Box">',
  ].join('\n'))
  if (name === next) return delivery
  if (name === long) {
    if (ref === 'f'.repeat(40)) return labels(true, true).repeat(2)
    return labels(ref !== base, ref === 'e'.repeat(40))
  }
  if (name === 'docs/spacing.md') return ref === base ? 'Keep the label.\n' : 'Keep the label.'
  return ''
}
