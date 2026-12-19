// review_create's v4 checks (basis, quote, summary, edits, soft warnings), the decision ledger, imports
// and explained fix hunks, against real throwaway git repos.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, assert, test } from 'orca/testing'
import { reduce } from '../src/decisions'
import { parseReview, serializeReview, type Review } from '../src/format'
import { makeRepo, strict } from '../src/test-repo'
import { callTool } from './tools'

const now = () => '2026-12-18T10:00:00Z'
// Run inside a Claude Code session or not, reviews here record no session of their own.
delete process.env.CLAUDE_CODE_SESSION_ID
const dirs: string[] = []
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true })
})
async function repo() {
  const r = await makeRepo() // src/a.ts on feature: one / TWO / three / four
  dirs.push(r.root)
  return r
}
type Out = Record<string, unknown> & { path: string; warnings?: string[]; dropped?: { id: string; why: string }[]; revisits?: string[] }
const call = (root: string, name: string, args: Record<string, unknown>) => callTool(name, args, { cwd: root }) as Promise<Out>
const REPO = { base: 'main', head: 'feature' }
const caps = (o: Record<string, unknown> = {}) => strict({ id: 'caps', file: 'src/a.ts', line: 2, severity: 'warning', title: '대문자 TWO가 그대로 화면에 나갑니다', shortTitle: 'TWO가 대문자', message: 'm', ...o }, 'TWO')
async function read(file: string): Promise<Review> {
  const r = parseReview(await readFile(file, 'utf8'))
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.review
}

test('create requires basis, reach, quote, summary and suggestion, and says exactly what is missing', async () => {
  const { root } = await repo()
  const bare = { id: 'caps', file: 'src/a.ts', line: 2, severity: 'warning', title: 't', message: 'm' }
  const err = await call(root, 'review_create', { id: 'r', title: 'X', repo: REPO, findings: [bare] }).then(() => '', (e: Error) => e.message)
  for (const want of ['findings[0] (caps).summary: required', '.suggestion: required', '.basis: required', '.reach: required', '.quote: required']) assert.ok(err.includes(want), `${want} in ${err}`)
  await assert.rejects(call(root, 'review_create', { id: 'r', title: 'X', repo: REPO, findings: [caps({ summary: 'x'.repeat(61) })] }), /summary: at most 60 characters/)
  await assert.rejects(call(root, 'review_create', { id: 'r', title: 'X', repo: REPO, findings: [caps({ kind: 'decide', options: ['only one'] })] }), /options: a decide finding needs at least 2/)
  await assert.rejects(call(root, 'review_create', { id: 'r', title: 'X', repo: REPO, findings: [caps({ basis: { kind: 'rule', quote: 'q' } })] }), /basis.ref: a rule needs the guide's place as path:line/)
})

test('the flagged line is checked against the file: an offset is corrected, a wrong quote is refused with the real line', async () => {
  const { root } = await repo()
  const out = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps({ line: 4, endLine: 4 })] })
  assert.ok(out.warnings?.some((w) => /line 4 corrected to 2/.test(w)), JSON.stringify(out.warnings))
  const f = (await read(out.path)).findings[0]
  assert.deepEqual([f.line, f.endLine, f.quote], [2, 2, 'TWO'])
  const err = await call(root, 'review_create', { id: 'r2', title: 'X', repo: REPO, findings: [caps({ quote: 'return TWO' })] }).then(() => '', (e: Error) => e.message)
  assert.match(err, /quote: "return TWO" is not at src\/a.ts:2 \(that line is "TWO"\) nor within 20 lines \(src\/a.ts at feature\)/)
  assert.match(err, /nothing was written/)
})

test('a rule basis is checked in the guide and its place corrected; edits whose before differs are dropped with a warning', async () => {
  const { root } = await repo()
  await writeFile(join(root, 'AGENTS.md'), '# Rules\n\nWrite constants in lower case.\n')
  const findings = [
    caps({
      basis: { kind: 'rule', quote: 'Write constants in lower case.', ref: 'AGENTS.md:1' },
      edits: [
        { path: 'src/a.ts', line: 2, before: 'TWO', after: 'two' },
        { path: 'src/a.ts', line: 3, before: 'TWO', after: 'two' }
      ]
    })
  ]
  const out = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings })
  const f = (await read(out.path)).findings[0]
  assert.deepEqual(f.basis, { kind: 'rule', quote: 'Write constants in lower case.', ref: 'AGENTS.md:3' })
  assert.deepEqual(f.edits, [{ path: 'src/a.ts', line: 2, before: 'TWO', after: 'two' }])
  assert.ok(out.warnings?.some((w) => /edits\[1\]: before does not match src\/a.ts:3 \(that line is "three"\); edit dropped/.test(w)), JSON.stringify(out.warnings))
  await assert.rejects(call(root, 'review_create', { id: 'r2', title: 'X', repo: REPO, findings: [caps({ basis: { kind: 'rule', quote: 'Use tabs.', ref: 'AGENTS.md:3' } })] }), /basis.quote: not found at AGENTS.md:3/)
})

test('soft warnings come back but the review is written: defect-name title, Never Review, line numbers in sentences', async () => {
  const { root } = await repo()
  const out = await call(root, 'review_create', {
    id: 'r1',
    title: 'X',
    repo: REPO,
    findings: [caps({ title: 'null 체크 누락', message: 'Formatting: the indentation is off at a.ts:2.' })]
  })
  const w = (out.warnings ?? []).join('\n')
  assert.match(w, /names the defect/)
  assert.match(w, /formatting \(the formatter fixes it\).*Never Review/)
  assert.match(w, /message has a line number in a sentence/)
  assert.equal(out.findings, 1)
})

test('ledger: a dismissal is recorded per branch; the same symptom is dropped on the next review unless its place changed, then decided again', async () => {
  const { root, git } = await repo()
  const first = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps()] })
  // The person dismisses it and finishes, as the editor writes it.
  let r = reduce(await read(first.path), { type: 'dismiss', ids: ['caps'], reason: 'intended', text: '상수라서 대문자', at: now() }).review
  r = reduce(r, { type: 'submit', at: now() }).review
  await writeFile(first.path, serializeReview(r))
  await call(root, 'review_get_decisions', { id: 'r1' })
  const ledger = await call(root, 'review_get_ledger', {})
  assert.equal(ledger.branch, 'feature')
  assert.match(ledger.path as string, /\.orca\/reviews\/feature\.[0-9a-f]{12}\.decisions\.json$/)
  const entries = ledger.entries as { id: string; state: string; reason: string; commit: string; file: string }[]
  assert.deepEqual(entries.map((e) => [e.id, e.state, e.reason, e.file]), [['r1/caps', 'dismissed', 'intended', 'src/a.ts']])
  assert.match(entries[0].commit, /^[0-9a-f]{40}$/)

  // Same symptom, other words for the id and a line offset: dropped.
  const again = await call(root, 'review_create', { id: 'r2', title: 'X', repo: REPO, findings: [caps({ id: 'upper', line: 3 })] })
  assert.equal(again.findings, 0)
  assert.match(again.dropped![0].why, /decided before \(dismissed as intended: 상수라서 대문자\)/)

  // The place changes after the decision: kept, marked to decide again, with the earlier id.
  await writeFile(join(root, 'src/a.ts'), 'one\nzero\nTWO\nthree\nfour\n')
  await git('commit', '-q', '-am', 'move it')
  const third = await call(root, 'review_create', { id: 'r3', title: 'X', repo: REPO, findings: [caps({ id: 'upper', line: 3 })] })
  assert.deepEqual(third.revisits, ['caps'])
  const f = (await read(third.path)).findings[0]
  assert.equal(f.id, 'caps', 'a re-review keeps the finding id')
  assert.deepEqual([f.revisit?.state, f.revisit?.reason, f.revisit?.text], ['dismissed', 'intended', '상수라서 대문자'])

  // Changed to accepted and sent again: the dismissal leaves the ledger.
  await writeFile(first.path, serializeReview(reduce(reduce(r, { type: 'accept', ids: ['caps'], at: now() }).review, { type: 'submit', at: now() }).review))
  await call(root, 'review_get_decisions', { id: 'r1' })
  assert.deepEqual((await call(root, 'review_get_ledger', {})).entries, [])
})

test('a re-review keeps the previous review’s id for the same finding', async () => {
  const { root } = await repo()
  await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps({ id: 'n1' })] })
  const out = await call(root, 'review_create', { id: 'r2', title: 'X', repo: REPO, findings: [caps({ id: 'other', title: '대문자 TWO가 그대로 화면에 나갑니다' })] })
  assert.equal((await read(out.path)).findings[0].id, 'n1')
  assert.ok(out.warnings?.some((w) => /id other → n1/.test(w)))
})

test('import: a self-review 10_report.json maps into the fields, outside-the-diff items are dropped, nothing is retyped', async () => {
  const { root, git } = await repo()
  const head = (await git('rev-parse', 'feature')).trim()
  const report = {
    schema: 'self-review-report/1',
    target: 'feature',
    root,
    base: 'main',
    head,
    summary: '대문자 상수를 추가한 변경입니다. 하나만 고치면 됩니다.',
    items: [
      {
        n: 7, section: 'fix', severity: 'yellow', title: 'TWO가 대문자로 나갑니다', isVerified: true, agreement: { codex: true, claudeCode: false, isFocusArea: false },
        locations: [{ path: 'src/a.ts', line: 2 }], background: '배경', what: '무슨 일', consequence: '결과',
        fix: { text: '소문자로', edits: [{ path: 'src/a.ts', line: 2, before: 'TWO', after: 'two' }] }, ids: ['VF-1']
      },
      { n: 8, section: 'decide', severity: null, title: '상수 이름 규칙을 정할지', isVerified: true, agreement: { codex: false, claudeCode: false, isFocusArea: false }, locations: [{ path: 'src/a.ts', line: 4 }], what: '', fix: { text: '', edits: [] }, options: ['대문자 유지', '소문자로 통일'], ids: [] },
      { n: 9, section: 'note', severity: 'green', title: '범위 밖', isVerified: false, agreement: { codex: false, claudeCode: true, isFocusArea: false }, locations: [{ path: 'src/b.ts', line: 1 }], what: 'x', fix: { text: 'y', edits: [] }, ids: [] },
      { n: 10, section: 'note', severity: 'green', title: 'PR 코멘트', isVerified: true, agreement: { codex: false, claudeCode: false, isFocusArea: false }, locations: [], what: 'x', fix: { text: 'y', edits: [] }, ids: [] }
    ]
  }
  await mkdir(join(root, '_workspace/code-review/feature'), { recursive: true })
  const path = join(root, '_workspace/code-review/feature/10_report.json')
  await writeFile(path, JSON.stringify(report))
  const out = await call(root, 'review_import', { path })
  assert.equal(out.source, 'self-review')
  const r = await read(out.path)
  assert.deepEqual([r.title, r.repo?.head, r.summary], ['self-review — feature', head, report.summary])
  assert.deepEqual(r.findings.map((f) => [f.id, f.kind, f.severity]), [['n7', 'defect', 'yellow'], ['n8', 'decide', 'none']])
  const [a, b] = r.findings
  assert.deepEqual([a.background, a.message, a.consequence, a.suggestion, a.confidence, a.agreedBy], ['배경', '무슨 일', '결과', '소문자로', 'confirmed', ['codex']])
  assert.deepEqual(a.edits, [{ path: 'src/a.ts', line: 2, before: 'TWO', after: 'two' }])
  assert.deepEqual(b.options, ['대문자 유지', '소문자로 통일'])
  assert.deepEqual(out.dropped?.map((d) => d.id), ['n9'], 'src/b.ts is not in the diff')
  assert.ok(out.warnings?.some((w) => /skipped item 10: no location/.test(w)))
})

test('import: Claude Code code-review findings map severity, verdict and the scenario; refs are required', async () => {
  const { root } = await repo()
  const data = [
    { file: 'src/a.ts', line: 2, summary: 'TWO is shouted', failure_scenario: 'rendering → TWO in caps', severity: 'important', verdict: 'CONFIRMED', category: 'correctness' },
    { file: 'src/a.ts', line: 4, summary: 'four is new', failure_scenario: 'x → y', severity: 'nit', verdict: 'PLAUSIBLE', category: 'style' },
    { file: 'src/a.ts', line: 1, summary: 'one was odd', failure_scenario: 'a → b', severity: 'pre_existing', verdict: 'CONFIRMED', category: 'correctness' }
  ]
  await assert.rejects(call(root, 'review_import', { data }), /repo: code-review findings carry no base\/head/)
  const out = await call(root, 'review_import', { data, repo: REPO })
  const r = await read(out.path)
  assert.deepEqual(r.findings.map((f) => [f.id, f.kind, f.severity, f.confidence, f.basis?.kind]), [
    ['cc1', 'defect', 'important', 'confirmed', 'scenario'],
    ['cc2', 'defect', 'nit', 'plausible', 'scenario'],
    ['cc3', 'pre-existing', 'pre_existing', 'confirmed', 'scenario']
  ])
  assert.equal(r.findings[0].message, 'rendering → TWO in caps')
})

test('attach_fix: every hunk needs the finding it serves or a reason; a reason alone is kept and marked', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps()] })
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'accept', ids: ['caps'], at: now() }).review, { type: 'submit', at: now() }).review))
  const hunks = [
    { header: '@@ -2 +2 @@', lines: [{ type: 'del', oldNo: 2, text: 'TWO' }, { type: 'add', newNo: 2, text: 'two' }] },
    { header: '@@ -4,0 +5 @@', lines: [{ type: 'add', newNo: 5, text: 'ten' }] }
  ]
  const err = await call(root, 'review_attach_fix', { id: 'r1', fixes: [{ findingId: 'caps', hunks, changes: [{ line: 2, findingId: 'caps' }] }] }).then(() => '', (e: Error) => e.message)
  assert.match(err, /explain every changed hunk/)
  assert.match(err, /fix of caps: src\/a.ts @@ -4,0 \+5 @@ \(new lines 5-5\)/)
  const out = await call(root, 'review_attach_fix', { id: 'r1', fixes: [{ findingId: 'caps', hunks, changes: [{ line: 2, findingId: 'caps' }, { line: 5, reason: 'ten을 미리 추가' }] }] })
  assert.match(out.warnings![0], /serves no finding/)
  const fix = (await read(join(root, '.orca/reviews/r1.orcareview'))).findings[0].fix!
  assert.deepEqual(fix.notes, [{ findingId: 'caps' }, { reason: 'ten을 미리 추가' }])
  const { looseHunks } = await import('../src/decisions')
  assert.deepEqual(looseHunks(fix), [1])
  await assert.rejects(call(root, 'review_attach_fix', { id: 'r1', fixes: [{ findingId: 'caps', hunks, changes: [{ line: 2, findingId: 'nope' }, { line: 5, reason: 'r' }] }] }), /no finding nope/)
})
