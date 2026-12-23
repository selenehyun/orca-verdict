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
if (mode === 'left-zone') {
  const hunk = files[24].hunks[1]
  hunk.header = '@@ -154,12 +154,32 @@'
  hunk.lines.splice(3, 0, ...Array.from({ length: 6 }, (_, i) => ({ type: 'del', oldNo: 157 + i, text: `// Removed ${i}` })))
  for (const line of hunk.lines.slice(-3)) line.oldNo += 6
}
const github = { owner: 'fixture', repo: 'widgets', number: 42, url: 'https://github.com/fixture/widgets/pull/42', headSha: 'a'.repeat(40), baseSha: 'b'.repeat(40) }
const findings = ['undrawn', 'slow-diff', 'walk'].includes(mode) ? [{
  id: 'seed', file: path(0), line: 2, severity: 'blocking', title: 'Check the seeded widget', message: 'Review the first file.', thread: [],
  explain: { steps: [{ id: 'seed-line', kind: 'code', ref: 'head', path: path(0), line: 2, note: 'Read this widget.' }] }
}] : []
if (mode === 'stacked') findings.push({
  id: 'stacked', file: path(24), line: 184, endLine: 185, severity: 'blocking', title: 'Check the widget footer',
  message: 'Review the footer. '.repeat(60), thread: []
})
const source = params.get('gh') === 'checkout'
  ? { repo: { base: github.baseSha, head: github.headSha, headSha: github.headSha, mergeBase: github.baseSha } }
  : { github }
export const review = { version: 4, title: 'Widget cleanup', status: 'open', ...source, files, findings, notes: [] }
export const recording = {
  pr: { ...github, mergeBase: github.baseSha, id: 'seed-pr', title: review.title, state: 'OPEN', isDraft: false, viewer: 'reviewer', author: 'contributor' },
  viewed: Object.fromEntries(files.map(f => [f.path, 'UNVIEWED'])),
  threads: [{
    id: 'seed-thread', path: path(24), subjectType: 'LINE', diffSide: 'RIGHT', startDiffSide: 'RIGHT',
    startLine: 169, line: 175, originalStartLine: 169, originalLine: 175, isResolved: !['unresolved', 'outdated', 'markdown'].includes(mode), isOutdated: mode === 'outdated',
    viewerCanReply: true, viewerCanResolve: true, viewerCanUnresolve: true,
    comments: ['Can the widget label be shorter?', 'Shortened the label.', 'The new label reads well.', 'Thanks.'].map((body, i) => ({
      id: `seed-comment-${i}`, author: i % 2 ? 'contributor' : 'reviewer', body, state: 'SUBMITTED', createdAt: '2026-01-01T00:00:00Z'
    }))
  }]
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
      '<details open><summary>Fixture defaults</summary>Seeded defaults.</details>'
    ].join('\r\n')
  }]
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
if (mode === 'apart-fold') {
  const thread = recording.threads[0]
  thread.isOutdated = true
  recording.threads.unshift(...Array.from({ length: 9 }, (_, i) => ({
    ...thread, id: `earlier-thread-${i}`, isResolved: false,
    comments: [{ ...thread.comments[0], id: `earlier-comment-${i}`, body: 'Earlier feedback.' }]
  })))
}

if (mode === 'steady') {
  const thread = recording.threads[0]
  Object.assign(thread, { isResolved: false, startLine: 170, line: 170 })
  thread.comments[0].body = 'Long feedback.\n\n'.repeat(60)
  for (const [id, line] of [['above-thread', 158], ['below-thread', 182]]) recording.threads.push({
    ...thread, id, startLine: line, line, comments: [{ ...thread.comments[1], id: `${id}-comment` }]
  })
  for (let i = 0; i < 6; i++) recording.threads.push({
    ...thread, id: `apart-${i}`, isOutdated: true, comments: [{ ...thread.comments[1], id: `apart-comment-${i}` }]
  })
}
