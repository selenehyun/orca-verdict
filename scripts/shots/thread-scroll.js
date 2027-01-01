// Invented PR with enough diff content to keep the target zone outside Monaco's viewport.
const params = new URLSearchParams(location.search)
const mode = params.get('local')
const path = (index) => `src/widget-${String(index).padStart(2, '0')}.tsx`
const added = (newNo) => ({ type: 'add', newNo, text: `const widget${newNo} = "Example ${newNo}";` })
const files = Array.from({ length: 28 }, (_, index) => ({
  path: path(index),
  hunks: [{ header: '@@ -1,0 +1,140 @@', lines: Array.from({ length: 140 }, (_, i) => added(i + 1)) }]
}))
files[24].hunks.push({
  header: '@@ -154,6 +154,32 @@',
  lines: [
    ...Array.from({ length: 3 }, (_, i) => ({ type: 'ctx', oldNo: 154 + i, newNo: 154 + i, text: `// Before ${i}` })),
    ...Array.from({ length: 26 }, (_, i) => added(157 + i)),
    ...Array.from({ length: 3 }, (_, i) => ({ type: 'ctx', oldNo: 157 + i, newNo: 183 + i, text: `// After ${i}` }))
  ]
})
if (['left-zone', 'conversation', 'title-line', 'far-targets'].includes(mode)) {
  const hunk = files[24].hunks[1]
  hunk.header = '@@ -154,12 +154,32 @@'
  hunk.lines.splice(3, 0, ...Array.from({ length: 6 }, (_, i) => ({ type: 'del', oldNo: 157 + i, text: `// Removed ${i}` })))
  for (const line of hunk.lines.slice(-3)) line.oldNo += 6
}
if (mode === 'interrupt-wheel-scrollbar' || mode === 'scrollbar-end') {
  files.splice(25)
  const hunk = files[24].hunks[1]
  hunk.header = '@@ -154,8 +154,32 @@'
  hunk.lines.splice(22, 1, { type: 'ctx', oldNo: 157, newNo: 176, text: '// Before the deletion' },
    { type: 'del', oldNo: 158, text: `// ${'Long deleted line. '.repeat(100)}` })
  for (const line of hunk.lines.slice(-3)) line.oldNo += 2
}
// Shorter than the pane, with room to scroll below it.
if (mode === 'title-line') files[25].hunks[0] = { header: '@@ -1,1 +1,8 @@', lines: [{ type: 'del', oldNo: 1, text: '// Removed' }, ...files[25].hunks[0].lines.slice(0, 8)] }
// LOCAL=viewed (scene viewed-fold): what GitHub says and which file a push changed, kept by the scene over a reload.
const seed = JSON.parse(sessionStorage.getItem('seed') ?? '{}')
if (seed.short) files.splice(3)
if (mode === 'file-fold-all') {
  files.splice(0, files.length, ...Array.from({ length: 61 }, (_, i) => ({
    path: path(i),
    hunks: [{ header: '@@ -1,0 +1,2 @@', lines: [added(1), added(2)] }]
  })))
  seed.finding = true
  seed.viewed = { [path(1)]: 'VIEWED' }
}
// Three short files, one of 5,000 lines, and three longer than half a screen; or as many lines as the scene says.
if (mode === 'fold-slide') files.splice(0, files.length, ...(seed.sizes ?? [12, 10, 8, 5000, 40, 40, 40]).map((n, i) => ({ path: path(i), hunks: [{ header: `@@ -1,0 +1,${n} @@`, lines: Array.from({ length: n }, (_, k) => added(k + 1)) }] })))
for (const file of files) if (seed.pushed?.includes(file.path)) file.hunks[0].lines[0].text = '// Pushed since'
// LOCAL=screens (screens-scene.mjs): UI files with changed snapshots, and pictures of their own.
if (mode === 'screens') {
  const code = (n) => [...Array.from({ length: n }, (_, i) => added(i + 1)), { type: 'add', newNo: n + 1, text: '<Row label="VIP discount" value={-discount} />' }]
  const picture = (path, status) => ({ path, hunks: [], note: 'binary', ...(status ? { status } : {}) })
  files.splice(0, 28,
    { path: 'src/ui/OrderSummary.tsx', hunks: [{ header: '@@ -1,0 +1,61 @@', lines: code(60) }] },
    { path: 'src/ui/Receipt.tsx', hunks: [{ header: '@@ -1,0 +1,41 @@', lines: code(40) }] },
    picture('assets/empty-cart.png'), picture('assets/old-logo.png', 'deleted'), picture('assets/poster.png'), picture('assets/spinner.gif'), picture('assets/photo.jpg'),
    picture('src/ui/Receipt.spec.tsx-snapshots/default-chromium-linux.png', 'added'),
    picture('src/ui/__image_snapshots__/order-summary-test-tsx-default-1-snap.png'),
    picture('src/ui/__image_snapshots__/order-summary-test-tsx-vip-1-snap.png'),
    // As buildRemoteReview makes them of GitHub's list: renamed, also when it changed, and a file with no patch.
    { ...picture('assets/badge-new.png'), note: 'renamed', previousPath: 'assets/badge-old.png' }, { ...picture('assets/seal-new.png'), note: 'renamed', previousPath: 'assets/seal-old.png' },
    { path: 'data/prices.csv', hunks: [], note: 'missing' })
  if (window.__swipeGripScene) files.push(picture('assets/grip-icon.png'), picture('assets/grip-banner.png'))
}
// LOCAL=make-screens (make-screens-scene.mjs): UI files that have stories and no snapshots.
if (mode === 'picture-diff') {
  files.splice(0, 28, { path: 'src/ui/Workspace.tsx', hunks: [{ header: '@@ -8,4 +8,4 @@', lines: [
    { type: 'ctx', oldNo: 8, newNo: 8, text: 'export function Workspace() {' },
    { type: 'del', oldNo: 9, text: '  return <Board title="내 작업" toolbar="inline" />' },
    { type: 'add', newNo: 9, text: '  return <Board title="모든 작업" toolbar="right" />' },
    { type: 'ctx', oldNo: 10, newNo: 10, text: '}' }
  ] }] })
  if (sessionStorage.getItem('broken-picture')) {
    files.push({ path: 'src/ui/WorkspaceNotes.ts', hunks: [{ header: '@@ -1,0 +1,160 @@', lines: Array.from({ length: 160 }, (_, i) => added(i + 1)) }] })
  }
  if (sessionStorage.getItem('shared-picture')) for (const name of ['same', 'retry'])
    files.push({ path: `src/ui/Workspace.spec.tsx-snapshots/${name}.png`, note: 'binary', hunks: [] })
}
// LOCAL=changed-pictures (changed-pictures-scene.mjs): three UI files whose stories have pictures, with a picture of its own between them.
if (mode === 'changed-pictures') {
  const ui = (name, n) => ({ path: `src/${name}.tsx`, hunks: [{ header: `@@ -1,0 +1,${n} @@`, lines: Array.from({ length: n }, (_, i) => added(i + 1)) }] })
  files.splice(0, 28, ui('OrderSummary', 60), ui('Receipt', 40), { path: 'assets/empty-cart.png', note: 'binary', hunks: [] }, ui('ProductCard', 60))
}
if (mode === 'make-screens') {
  const code = (n, last) => [...Array.from({ length: n }, (_, i) => added(i + 1)), { type: 'add', newNo: n + 1, text: last }]
  files.splice(0, 28,
    { path: 'src/ui/OrderSummary.tsx', hunks: [{ header: '@@ -1,0 +1,81 @@', lines: code(80, '<Row label="VIP discount" value={-discount} />') }] },
    { path: 'src/ui/Receipt.tsx', hunks: [{ header: '@@ -1,0 +1,61 @@', lines: code(60, '<Row label="Paid" value={total} />') }] },
    { path: 'src/cart.ts', hunks: [{ header: '@@ -1,0 +1,41 @@', lines: code(40, 'export const vip = true') }] })
}
const github = { owner: 'fixture', repo: 'widgets', number: 42, url: 'https://github.com/fixture/widgets/pull/42', headSha: 'a'.repeat(40), baseSha: 'b'.repeat(40) }
const findings = seed.finding || ['undrawn', 'slow-diff', 'walk'].includes(mode) ? [{
  id: 'seed', file: path(0), line: 2, severity: 'blocking', title: 'Check the seeded widget', message: 'Review the first file.', thread: [],
  explain: { steps: [{ id: 'seed-line', kind: 'code', ref: 'head', path: path(0), line: 2, note: 'Read this widget.' }] }
}] : []
if (mode === 'far-targets') findings.push(...[120, 124, 128, 132].map((line, i) => ({
  id: 'move-' + i, file: path(0), line, severity: 'blocking',
  title: 'Check widget ' + line, message: 'Review the displayed label.', thread: []
})))
if (mode === 'far-targets') findings.push({
  id: 'first-far', file: path(12), line: 120, severity: 'warning',
  title: 'Check the distant widget', message: 'Review the label in the other file.', thread: []
})
if (mode === 'stacked') findings.push({
  id: 'stacked', file: path(24), line: 184, endLine: 185, severity: 'blocking', title: 'Check the widget footer',
  message: 'Review the footer. '.repeat(60), thread: []
})
const source = params.get('gh') === 'checkout'
  ? { repo: { base: github.baseSha, head: github.headSha, headSha: github.headSha, mergeBase: github.baseSha } }
  : { github }
if (mode === 'viewed') findings.push({ id: 'seed', file: path(2), line: 70, severity: 'blocking', title: 'Check the seeded widget', message: 'Review this widget.', thread: [] })
if (seed.options) findings.push({ id: 'choice', file: path(3), line: 5, severity: 'minor', title: 'Pick a label', message: 'Pick one.', thread: [], options: ['First', 'Second'] })
if (seed.fix) Object.assign(findings[0], { decision: { state: 'accepted', submitted: true, at: '2026-01-01T00:00:00Z' }, fix: { hunks: [], noChange: 'Already so.' } })
export const review = { version: 4, title: 'Widget cleanup', status: 'open', ...source, files, findings, notes: [] }
export const recording = {
  pr: { ...github, mergeBase: github.baseSha, id: 'seed-pr', title: review.title, state: 'OPEN', isDraft: false, viewer: 'reviewer', author: 'contributor' },
  viewed: { ...Object.fromEntries(files.map(f => [f.path, 'UNVIEWED'])), ...seed.viewed },
  threads: mode === 'screens' ? [] : [{
    id: 'seed-thread', path: path(24), subjectType: 'LINE', diffSide: 'RIGHT', startDiffSide: 'RIGHT',
    startLine: 169, line: 175, originalStartLine: 169, originalLine: 175, isResolved: !['unresolved', 'outdated', 'markdown', 'viewed'].includes(mode), isOutdated: mode === 'outdated',
    viewerCanReply: true, viewerCanResolve: true, viewerCanUnresolve: true,
    comments: ['Can the widget label be shorter?', 'Shortened the label.', 'The new label reads well.', 'Thanks.'].map((body, i) => ({
      id: `seed-comment-${i}`, author: i % 2 ? 'contributor' : 'reviewer', body, state: 'SUBMITTED', createdAt: '2026-01-01T00:00:00Z'
    }))
  }]
}
if (mode === 'far-targets') {
  recording.threads[0].isResolved = false
  recording.threads[0].comments[0].body = `[Compare the widget](https://github.com/fixture/widgets/blob/${github.headSha}/${path(24)}#L175)

[Compare the removed line](https://github.com/fixture/widgets/pull/42/files#diff-7ad9daada777ccb698d39d571acf07c454b631488fcecbfcbbbcfd051a226d3bL157)

[Compare another file](https://github.com/fixture/widgets/blob/${github.headSha}/${path(12)}#L120)`
}
if (mode === 'markdown') {
  files.splice(1)
  files[0].hunks[0] = {
    header: '@@ -1,34 +1,35 @@',
    lines: files[0].hunks[0].lines.slice(0, 35).map((line, i) =>
      i === 7 ? line : { ...line, type: 'ctx', oldNo: i < 7 ? i + 1 : i })
  }
  Object.assign(recording.threads[0], {
    path: path(0), startLine: 8, line: 8, originalStartLine: 8, originalLine: 8
  })
  recording.threads[0].comments = [{
    ...recording.threads[0].comments[0],
    body: [
      'The fixture shows the widget timings.',
      '| | Keyboard | Button |',
      '| --- | :---: | ---: |',
      '| 1 | `key\\|tap` | [Run](https://example.com/run) |',
      '| 2 | 15 ms | 20 ms |',
      '',
      'Both runs use the same fixture.',
      '',
      '| Environment | Result note | Configuration | Sample size |',
      '| --- | --- | --- | ---: |',
      '| Local | <img src=x onerror="window.tableRan=true"><script>window.tableRan=true</script> | [Unsafe](javascript:void(0)) | 10 |',
      '',
      '## Follow-up',
      '- [x] Measured',
      '  - Nested item',
      '- [ ] Compare again',
      '> Recorded on the test machine.',
      '',
      '```js',
      'const sample = 42',
      '```',
      '',
      '~~Old results~~',
      '![Widget](https://example.com/widget.png)',
      '![](https://example.com/preview.png)',
      'https://example.com/report',
      '',
      '<img width="1512" height="982" alt="Pasted" src="https://example.com/pasted.png" />',
      '',
      '```suggestion',
      'return sample',
      '```',
      '',
      '<details>',
      '<summary>More about the fixture</summary>',
      'Each run uses a **seeded widget**.',
      '',
      'The reply is below these notes.',
      '</details>',
      '',
      '<details open><summary>Fixture defaults</summary>Seeded defaults.</details>',
      '',
      '<details>No title of its own.</details>'
    ].join('\r\n')
  }]
}
if (mode === 'refresh-wheel-gap') {
  const first = recording.threads[0]
  first.isResolved = false
  recording.threads.push({ ...structuredClone(first), id: 'earlier-thread', path: path(23), startLine: 130, line: 135, originalStartLine: 130, originalLine: 135 })
}
if (mode === 'interrupt-thread') {
  const thread = recording.threads[0]
  recording.threads.push({
    ...thread, id: 'other-thread', path: path(0), startLine: 8, line: 10, isResolved: false,
    comments: [{ ...thread.comments[0], id: 'other-comment', body: 'Check this other widget.' }]
  })
}
if (mode === 'stacked') {
  recording.threads[0].line = 185
}
if (mode === 'title-line') recording.threads.push({ ...recording.threads[0], id: 'file-thread', path: path(26), subjectType: 'FILE', line: null, startLine: null, isResolved: false })
if (mode === 'left-zone') {
  const thread = recording.threads[0]
  recording.threads.push({
    ...thread, id: 'right-thread', isResolved: false,
    comments: [{ ...thread.comments[0], id: 'right-comment', body: 'Long feedback.\n\n'.repeat(50) }]
  })
  Object.assign(thread, { diffSide: 'LEFT', startDiffSide: 'LEFT', startLine: 157, line: 162 })
  thread.comments[0].body = '- Can the widget label be shorter?'
}
if (mode === 'focus') {
  files[24].hunks[1] = {
    header: '@@ -141,60 +141,61 @@',
    lines: [...Array.from({ length: 60 }, (_, i) => ({ type: 'ctx', oldNo: 141 + i, newNo: 141 + i, text: `// Shared widget ${141 + i}` })), added(201)]
  }
  const thread = recording.threads[0]
  recording.threads.unshift({
    ...thread, id: 'earlier-thread', startLine: 151, line: 155, isResolved: false,
    comments: [{ ...thread.comments[0], id: 'earlier-comment', body: 'Long feedback.\n\n'.repeat(50) }]
  })
}
if (mode === 'steady') {
  const thread = recording.threads[0]
  Object.assign(thread, { isResolved: false, startLine: 170, line: 170 })
  thread.comments[0].body = 'Long feedback.\n\n'.repeat(60)
  recording.threads.push({ ...thread, id: 'below-thread', startLine: 182, line: 182, comments: [{ ...thread.comments[1], id: 'below-comment' }] })
}
// A long file whose two threads are most of its height, and a short one below it.
if (mode === 'held') {
  files.splice(2)
  files[0].hunks[0].lines.length = 40
  files[1].hunks[0].lines.length = 6
  recording.viewed = Object.fromEntries(files.map((f) => [f.path, 'UNVIEWED']))
  const thread = recording.threads[0]
  recording.threads = [8, 20].map((line) => ({
    ...thread, id: `held-${line}`, path: path(0), isResolved: false, startLine: line, line, originalStartLine: line, originalLine: line,
    comments: Array.from({ length: 5 }, (_, i) => ({ ...thread.comments[0], id: `held-${line}-${i}`, body: 'Long feedback.\n\n'.repeat(8) }))
  }))
}
if (mode === 'conversation') {
  const at = (day, hour = 9) => `2026-12-${day}T0${hour}:00:00Z`
  const post = (id, author, createdAt, body, more = {}) => ({ id, ...(author ? { author } : {}), createdAt, body, url: `${github.url}#${id}`, state: 'SUBMITTED', viewerCanUpdate: false, viewerCanDelete: false, ...more })
  const hashOf = async (name) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name)))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const [hash, deleted] = await Promise.all([hashOf(path(7)), hashOf(path(24))])
  const [thread] = recording.threads
  Object.assign(thread, { isResolved: false, comments: thread.comments.map((c, i) => ({ ...c, createdAt: at(12, i + 1) })) })
  const apart = (id, createdAt, over, body) => ({
    ...thread, id, path: path(3), line: null, startLine: null, startDiffSide: null, originalStartLine: null, originalLine: 90, isOutdated: true, ...over,
    comments: [{ ...thread.comments[0], id: `${id}-comment`, body, createdAt, diffHunk: ['@@ -0,0 +60,31 @@', ...Array.from({ length: 31 }, (_, i) => `+const widget${60 + i} = "Example ${60 + i}";`)].join('\n') }]
  })
  recording.threads.push(
    ...Array.from({ length: 9 }, (_, i) => apart(`apart-${i}`, at(13, i + 1), {}, ['Is this label still used?', 'This one repeats the label above.', 'Could the two share a name?'][i % 3])),
    apart('gone-file', at(14, 1), { path: 'src/old-widget.tsx' }, 'This file can go.'),
    apart('done', at(12), { isResolved: true }, '<img width="600" alt="Typo in the label" src="https://example.com/typo.png" />')
  )
  // The same words as a line there now, below other ones: not certainly that line.
  const elsewhere = recording.threads.find((x) => x.id === 'apart-1').comments[0]
  elsewhere.diffHunk = elsewhere.diffHunk.replace('Example 89', 'Another 89')
  recording.posts = [
    post('general', 'contributor', at(10), ['The labels read well now. What changed since the last round:', '', ...Array.from({ length: 9 }, (_, i) => `- Widget ${i + 1} takes its label from the shared list`), '', '```ts', `export const labels = { ${Array.from({ length: 12 }, (_, i) => `widget${i}: 'Example ${i}'`).join(', ')} }`, '```'].join('\n')),
    post('ghost', undefined, at(15), ['I tried this on a small screen and the labels fit.', '', '<a href="https://example.com/small.png"><img width="390" height="844" alt="Small screen" src="https://example.com/small.png" /></a>'].join('\n')),
    post('hidden', 'visitor', at(14), 'First!', { hidden: 'OFF_TOPIC' }),
    post('bot', 'widget-checks', at(11, 1), ['### Bundle report', '', '| File | Before | After | Change | Compressed | Notes |', '| --- | ---: | ---: | ---: | ---: | --- |', ...Array.from({ length: 8 }, (_, i) => `| src/widget-0${i}.tsx | 12.4 kB | 12.1 kB | -0.3 kB | 4.2 kB | no change in its exports |`)].join('\n'), { bot: true }),
    post('links', 'reviewer', at(17), ['Places to look at:', `- [The label here](https://github.com/fixture/widgets/blob/${github.headSha}/src/widget-05.tsx#L60)`, `- [and in the diff](${github.url}/files#diff-${hash}R130)`, `- [as it was before](https://github.com/fixture/widgets/blob/${'c'.repeat(40)}/src/widget-05.tsx#L60)`, '- [the report](https://example.com/report)', `- [the line it replaces](${github.url}/files#diff-${deleted}L161)`].join('\n')),
    post('review', 'reviewer', at(11, 2), 'Two things before this can go in: the label length, and the old file.', { review: 'CHANGES_REQUESTED' }),
    post('approved', 'maintainer', at(16), 'Good to go once the threads are closed.', { review: 'APPROVED' })
  ]
}
if (mode === 'pictures') {
  const at = (hour) => `2026-12-10T${String(hour).padStart(2, '0')}:00:00Z`
  const url = (n) => `https://github.com/user-attachments/assets/${String(n).repeat(8)}-1111-4111-8111-111111111111`
  const post = (id, hour, body) => ({ id, author: hour % 2 ? 'contributor' : 'reviewer', createdAt: at(hour), body, url: `${github.url}#${id}`, state: 'SUBMITTED', viewerCanUpdate: false, viewerCanDelete: false })
  const words = (n) => Array.from({ length: n }, (_, i) => `Widget ${i + 1} takes its label from the shared list.`).join('\n\n')
  recording.posts = [
    post('plain', 1, `The list now:\n\n![The widget list](${url(1)})`),
    post('sized', 2, `Before the change:\n\n<img width="1200" height="800" alt="The old list" src="${url(2)}" />`),
    post('failed', 3, `This one is gone:\n\n![A lost picture](${url(3)})\n\n![Not a picture](${url(9)})`),
    post('video', 4, `A recording:\n\n${url(4)}`),
    post('moving', 5, `And it moves:\n\n![A short loop](${url(5)})`),
    post('elsewhere', 6, '![From elsewhere](https://example.com/shot.png)'),
    ...Array.from({ length: 6 }, (_, i) => post(`words-${i}`, 7 + i, words(4))),
    post('far', 14, `![Far below](${url(6)})`)
  ]
  const thread = recording.threads[0]
  Object.assign(thread, { isResolved: false, comments: [`The label is cut off here:\n\n![The cut label](${url(7)})`, `As it should be:\n\n<img width="600" height="400" alt="The whole label" src="${url(8)}" />`, words(12), words(12)]
    .map((body, i) => ({ ...thread.comments[i], body, createdAt: at(15 + i) })) })
}
if (mode === 'diagrams') {
  const at = (hour) => `2026-12-10T${String(hour).padStart(2, '0')}:00:00Z`
  const post = (id, hour, body, more = {}) => ({ id, author: hour % 2 ? 'contributor' : 'reviewer', createdAt: at(hour), body, url: `${github.url}#${id}`, state: 'SUBMITTED', viewerCanUpdate: false, viewerCanDelete: false, ...more })
  const words = (n) => Array.from({ length: n }, (_, i) => `Widget ${i + 1} takes its label from the shared list.`).join('\n\n')
  const drawn = (...lines) => ['```mermaid', ...lines, '```'].join('\n')
  const flow = drawn('flowchart TD', '  A[Load the labels] --> B{Is it in the list?}', '  B -->|yes| C[Show the short label]', '  B -->|no| D[Ask src/widget-05.tsx:60]', '  D --> E[Keep the answer]', '  E --> C')
  const evil = '/evil.png'
  recording.posts = [
    post('flow', 1, `How a widget gets its label:\n\n${flow}`),
    post('cannot', 2, `The shares:\n\n${drawn('pie title Labels', '  "Short" : 7', '  "Long" : 3')}`),
    post('sequence', 3, `In time:\n\n${drawn('sequenceDiagram', '  Widget->>List: label for 5?', '  List-->>Widget: Example 5', '  Note over Widget: shown at once')}`, { review: 'COMMENTED' }),
    post('icon', 4, drawn('sequenceDiagram', '  participant A', `  properties A: {"\\u0069con": "${evil}?1"}`, '  A->>A: hi')),
    post('paint', 5, drawn('sequenceDiagram', `  rect u\\72l(${evil}?2)`, '  A->>B: hi', '  end')),
    post('page', 6, `- [ ] {"properties": {"icon": "${evil}?3"}}\n\n${drawn('sequenceDiagram', '  participant A', ...Array.from({ length: 9 }, (_, i) => `  details A: md-task-${i}`), '  A->>A: hi')}`),
    post('click', 7, drawn('flowchart LR', '  A[Press me] --> B["<script>window.evil=1</script><img src=x onerror=window.evil=1>"]')),
    post('link', 8, drawn('flowchart LR', '  A[Press me] --> B["<b>bold</b>"]', '  click A href "https://example.com/evil" _blank', '  click B href "#gone"')),
    post('tag', 8, drawn('flowchart LR', '  A[Press me] --> B["<b onclick=window.evil=1>bold</b>"]')),
    post('quoted', 8, drawn('flowchart LR', `  A@{ "img": "${evil}?4", "w": 60, "h": 60 }`)),
    post('spelled', 8, drawn('flowchart LR', `  A@{ "\\u0069mg": "${evil}?5", "w": 60, "h": 60 }`)),
    post('huge', 9, drawn('flowchart LR', `  A["${'a<br>'.repeat(12000)}"]`)),
    ...Array.from({ length: 6 }, (_, i) => post(`words-${i}`, 10 + i, words(4))),
    post('far', 16, drawn('flowchart LR', '  A[Far] --> B[Below]'))
  ]
  const thread = recording.threads[0]
  Object.assign(thread, { isResolved: false, comments: [`This is the way it goes now:\n\n${flow}`, `And the shares:\n\n${drawn('pie title Labels', '  "Short" : 7')}`, words(12), words(12)]
    .map((body, i) => ({ ...thread.comments[i], body, createdAt: at(17 + i) })) })
}
const some = (n, text) => Array.from({ length: n }, (_, i) => text + (i + 1))
const long = 'a line with so many words that it takes three rows on its own side of the split view, while the line next to it needs just one of them'
// One file per place a box can have in split view. `rows` is how many rows the two sides need side by side, header included.
export const boxCases = mode === 'covers' ? [
  // The line that wraps is on one side only (WRAP=on).
  { name: 'old-wraps', lines: [' a', `-${long}`, '-o2', '+n1', '+n2', ' c'], finding: 3 },
  { name: 'new-wraps', lines: [' a', '-o1', '-o2', `+${long}`, '+n2', ' c'], thread: ['LEFT', 2] },
  { name: 'one-old-wraps', lines: [' a', `-${long}`, '+n1', '+n2', '+n3', ' c'], comment: ['RIGHT', 3] },
  { name: 'both-boxes', lines: [' a', '-o1', `-${long}`, '-o3', '+n1', '+n2', '+n3', ' c'], ask: ['RIGHT', 4], thread: ['LEFT', 3] },
  { name: 'shared-line', lines: [' a', ' b', ' c'], ask: ['RIGHT', 2] },
  // The finding is in the new side's own column.
  { name: 'finding-beside', lines: [' a', '-o1', '-o2', '+n1', '+n2', ' c'], finding: 2, thread: ['LEFT', 2] },
  { name: 'finding-above', lines: [' a', '-o1', '-o2', '-o3', '+n1', '+n2', '+n3', ' c'], finding: 2, thread: ['LEFT', 3] },
  { name: 'finding-below', lines: [' a', '-o1', '-o2', '-o3', '+n1', '+n2', '+n3', ' c'], finding: 3, thread: ['LEFT', 2] },
  { name: 'finding-shared', lines: [' a', ' b', ' c', ' d'], finding: 2, to: 3, ask: ['RIGHT', 3] },
  // Only indented: Monaco takes these for shared lines, the hunk has them as deleted and added.
  { name: 'indented-range', lines: [' a', '-x one', '-y two', '+  x one', '+  y two', ' c'], finding: 2, to: 3, thread: ['LEFT', 3] },
  { name: 'indented-line', lines: [' a', '-x one', '-y two', '+  x one', '+  y two', ' c'], finding: 2, thread: ['LEFT', 2] }
] : mode !== 'boxes' ? [] : [
  // First, so that there is page to scroll below it.
  { name: 'below-removed', lines: [' a', ...some(30, '-o'), ' a line that both sides have', '+n1', '+n2', ' c', ' d'], rows: 37, ask: ['RIGHT', 4] },
  { name: 'added', lines: [' a', ' b', '+n1', '+n2', '+n3', '+n4', '+n5', '+n6', ' c'], rows: 10, ask: ['RIGHT', 5] },
  { name: 'two-in-added', lines: [' a', ' b', '+n1', '+n2', '+n3', '+n4', ' c'], rows: 8, ask: ['RIGHT', 4], thread: ['RIGHT', 6] },
  { name: 'deleted', lines: [' a', ' b', '-o1', '-o2', '-o3', '-o4', ' c'], rows: 8, ask: ['LEFT', 4], thread: ['LEFT', 6] },
  { name: 'above-deleted', lines: [' a', ' b', '-o1', '-o2', '-o3', ' c'], rows: 7, ask: ['RIGHT', 2], thread: ['RIGHT', 2] },
  { name: 'more-added', lines: [' a', '-o1', '-o2', '+n1', '+n2', '+n3', '+n4', '+n5', ' c'], rows: 8, ask: ['RIGHT', 2], thread: ['RIGHT', 6] },
  { name: 'more-deleted', lines: [' a', '-o1', '-o2', '-o3', '-o4', '-o5', '+n1', '+n2', ' c'], rows: 8, ask: ['LEFT', 5], thread: ['RIGHT', 3] },
  // Monaco lines up the last two rows by the words they share, not by their place in the change.
  { name: 'words-match', lines: [' a', '-const total = sum(items)', '+first()', '+second()', '+third()', '+const total = sum(items, tax)', ' c'], rows: 7, ask: ['RIGHT', 3] },
  // Monaco takes an indented line for the same line; the hunk has it as deleted and added.
  { name: 'indented', lines: [' a', '-call(item)', '+if (item) {', '+  call(item)', '+}', ' c'], rows: 6, ask: ['RIGHT', 2] },
  { name: 'unchanged', lines: [' a', ' b', ' c', ' d'], rows: 5, ask: ['RIGHT', 2], thread: ['LEFT', 3] },
  { name: 'first-line', lines: ['+n1', '+n2', ' a', ' b'], rows: 5, ask: ['RIGHT', 1] },
  { name: 'last-line', lines: [' a', ' b', '+n1', '+n2'], rows: 5, ask: ['RIGHT', 4] },
  { name: 'last-deleted', lines: [' a', ' b', '-o1', '-o2'], rows: 5, ask: ['LEFT', 4] },
  { name: 'finding', lines: [' a', ' b', '+n1', '+n2', '+n3', ' c'], rows: 7, finding: 5 },
  { name: 'note', lines: [' a', ' b', '+n1', '+n2', '+n3', ' c'], rows: 7, note: 5 },
  // A refresh makes these two shorter on one side; the files after them have to change too.
  { name: 'old-shrinks', lines: [' a', ...some(30, '-o'), ...some(3, '+n'), ' c'], rows: 33, note: 3 },
  { name: 'new-shrinks', lines: [' a', ...some(3, '-o'), ...some(30, '+n'), ' c'], rows: 33, ask: ['LEFT', 3] },
  { name: 'comment', lines: [' a', ' b', '+n1', '+n2', '+n3', ' c'], rows: 7, comment: ['RIGHT', 4] },
  { name: 'folds', lines: [...Array.from({ length: 12 }, (_, i) => ` before ${i}`), '+n1', '+n2', '+n3', ...Array.from({ length: 12 }, (_, i) => ` after ${i}`)], rows: 28, ask: ['RIGHT', 14] }
]
if (boxCases.length) {
  const thread = recording.threads[0]
  files.length = findings.length = recording.threads.length = 0
  recording.view = { resolved: [], apart: false, picker: false, drafts: [], questions: [] }
  recording.plan = { pr: github.url, viewer: 'reviewer', projects: [{ id: 'widgets', name: 'Widgets' }], branch: 'topic/widgets', push: 'fixture/widgets' }
  for (const { name, lines, ask, thread: at, comment, finding, to, note } of boxCases) {
    const file = `${name}.yaml`
    let oldNo = 0, newNo = 0
    files.push({ path: file, hunks: [{
      header: `@@ -1,${lines.filter((l) => l[0] !== '+').length} +1,${lines.filter((l) => l[0] !== '-').length} @@`,
      lines: lines.map((l) => ({ type: { ' ': 'ctx', '+': 'add', '-': 'del' }[l[0]], ...(l[0] !== '+' ? { oldNo: ++oldNo } : {}), ...(l[0] !== '-' ? { newNo: ++newNo } : {}), text: l.slice(1) }))
    }] })
    if (ask) recording.view.questions.push({
      review: { title: review.title, github: { owner: github.owner, repo: github.repo, number: github.number }, findings: [] },
      path: file, anchor: { side: ask[0], line: ask[1] }, title: file, context: '',
      turns: [{ id: `ask-${name}`, q: 'Can this be shorter?', since: 1, sent: true, answer: 'Yes, two lines are enough.', agentId: 'claude',
        ...(name === 'added' ? { prHead: github.headSha, choice: { id: 'claude' }, proposal: { changes: ['Shorten the block'], commit: true, push: true } } : {}) }]
    })
    if (at) recording.threads.push({ ...thread, id: `thread-${name}`, path: file, isResolved: false, diffSide: at[0], startDiffSide: at[0],
      startLine: at[1], line: at[1], originalStartLine: at[1], originalLine: at[1], comments: [{ ...thread.comments[0], id: `comment-${name}` }] })
    if (comment) recording.view.composer = `new:${file}:${comment[0]}-${comment[1]}`
    if (finding) findings.push({ id: `box-finding-${name}`, file, line: finding, ...(to ? { endLine: to } : {}), severity: 'minor', title: 'Check this line', message: 'Review it.', thread: [] })
    if (note) review.notes.push({ id: `box-note-${name}`, file, line: note, text: 'A note on this line.', at: '2026-01-01T00:00:00Z' })
  }
  recording.viewed = Object.fromEntries(files.map((f) => [f.path, 'UNVIEWED']))
}
