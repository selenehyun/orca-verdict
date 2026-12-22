// review_create's v4 checks (basis, quote, summary, edits, soft warnings), the decision ledger, imports
// and explained fix hunks, against real throwaway git repos.
import { REVIEW_EXT } from '../src/build.mjs'
import { existsSync, writeFileSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, assert, test } from 'orca/testing'
import { reduce, submissionKey } from '../src/decisions'
import { parseReview, serializeReview, type Review } from '../src/format'
import { checkout, ledgerPath } from '../src/ledger-io'
import { makeRepo, strict } from '../src/test-repo'
import { callTool } from './tools'
import { importId, reportId } from '../src/ledger-io'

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
  await assert.rejects(call(root, 'review_create', { id: 'r', title: 'X', repo: REPO, findings: [caps({ basis: { kind: 'rule', quote: ' ', ref: 'AGENTS.md:42' } })] }), /findings\[0\] \(caps\)\.basis: .*path:line.*GitHub blob URL.*text citation/)
})

test('ildukm-review imports all three findings with mixed basis refs on the first call', async () => {
  const { root, git } = await repo()
  await git('remote', 'add', 'origin', 'git@github.com:example/app.git')
  await git('remote', 'add', 'upstream', 'git@github.com:example/other.git')
  const sha = '1234567890abcdef1234567890abcdef12345678'
  const refs = [
    `https://github.com/Example/app/blob/${sha}/apps/core-api/src/config/index.ts#L207-L219`,
    'persona §3.9',
    'AGENTS.md'
  ]
  const data = { findings: refs.map((ref, i) => ({
    file: 'src/a.ts', line: 2, summary: `Finding ${i + 1}`, failure_scenario: 'a → b',
    severity: 'important', basis: { kind: 'rule', quote: 'Use the configured default.', ref }
  })) }
  const { path } = await call(root, 'review_import', { repo: REPO, data })
  assert.deepEqual((await read(path)).findings.map((f) => [f.line, f.basis]), [
    [2, { kind: 'rule', quote: 'Use the configured default.', ref: 'apps/core-api/src/config/index.ts:207-219', sha }],
    [2, { kind: 'rule', quote: 'Use the configured default.', ref: 'persona §3.9' }],
    [2, { kind: 'rule', quote: 'Use the configured default.', ref: 'AGENTS.md', file: true }]
  ])
  const foreign = `https://github.com/example/other/blob/${sha}/AGENTS.md#L1`
  await mkdir(join(root, 'docs'))
  await writeFile(join(root, 'docs/C#-guide.md'), 'A rule.\n')
  const citations = [foreign, 'RFC 9110: 3', 'RFC 9110:3', 'AGENTS.md: 3 exceptions apply', 'docs/C#-guide.md']
  const findings = citations.map((ref, i) => caps({ id: `basis-${i}`, basis: { kind: 'rule', quote: 'A rule.', ref } }))
  const created = await call(root, 'review_create', { repo: REPO, title: 'Other', findings })
  assert.deepEqual((await read(created.path)).findings.map((f) => f.basis), [
    { kind: 'rule', quote: 'A rule.', ref: foreign },
    { kind: 'rule', quote: 'A rule.', ref: 'RFC 9110: 3' },
    { kind: 'rule', quote: 'A rule.', ref: 'RFC 9110:3', file: false },
    { kind: 'rule', quote: 'A rule.', ref: 'AGENTS.md: 3 exceptions apply' },
    { kind: 'rule', quote: 'A rule.', ref: 'docs/C#-guide.md', file: true }
  ])
})

test('a skill import records the failure in its review and clears it on a successful retry', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'run', title: 'X', repo: REPO, findings: [] })
  const review = await read(path)
  const skill = 'ildukm-review'
  await writeFile(path, serializeReview({ ...review, skillRun: { session: 'term-1', items: [{ name: skill, status: 'running' }] } }))
  const into = { into: path, skill }
  await assert.rejects(call(root, 'review_import', { ...into, data: {} }), /not a self-review/)
  assert.match((await read(path)).skillRun?.items[0]?.note ?? '', /skills.importFailed.*not a self-review/)
  await call(root, 'review_create', { ...into, findings: [caps({ basis: { kind: 'rule', quote: 'Use the agreed default.', ref: '#5127' } })] })
  const updated = await read(path)
  assert.equal(updated.skillRun?.items[0]?.note, undefined)
  assert.equal(updated.findings[0]?.basis?.ref, '#5127')
  await assert.rejects(call(root, 'review_import', { ...into, data: {} }), /not a self-review/)
  await call(root, 'review_skill_done', { path, name: skill, status: 'failed' })
  assert.match((await read(path)).skillRun?.items[0]?.note ?? '', /skills.importFailed.*not a self-review/)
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
  const range = (quote: string) => call(root, 'review_create', { id: 'range', title: 'X', repo: REPO, findings: [caps({ basis: { kind: 'rule', quote, ref: 'AGENTS.md:1-3' } })] })
  await assert.rejects(range('Use tabs.'), /basis.quote: not found at AGENTS.md:1-3/)
  for (const ref of ['AGENTS.md:3-1', 'AGENTS.md:3-', 'AGENTS.md:3-foo'])
    await assert.rejects(call(root, 'review_create', { title: 'X', repo: REPO, findings: [caps({ basis: { kind: 'rule', quote: 'Use tabs.', ref } })] }), /basis.ref: use positive, ordered lines/)
  assert.equal((await read((await range('Write constants in lower case.')).path)).findings[0].basis?.ref, 'AGENTS.md:1-3')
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

/** Creates review `id` with `finding`, dismissed and sent as the editor writes it, and its ledger entry recorded. */
async function dismissed(root: string, id: string, finding: ReturnType<typeof caps>, at = now()) {
  const { path } = await call(root, 'review_create', { id, title: 'X', repo: REPO, findings: [finding] })
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'dismiss', ids: [finding.id], reason: 'intended', at }).review, { type: 'submit', at }).review))
  await call(root, 'review_get_decisions', { id })
}
const PAY = 'await charge(order.id)'
const pay = (o: Record<string, unknown> = {}) => strict({ id: 'pay', file: 'src/pay.ts', line: 7, severity: 'warning', title: 'Timeout cancels the payment', shortTitle: 'Timeout cancels the payment', message: 'm', ...o }, (o.quote as string) ?? PAY)
const body = (pad: number, first = PAY) => [...Array.from({ length: pad }, (_, i) => `// ${i}`), 'l1', 'l2', 'l3', 'l4', 'l5', 'l6', first, ...Array.from({ length: 40 }, (_, i) => `const v${i} = ${i}`), 'await refund(order.id)', PAY, ''].join('\n')

test('ledger: a decision on the agent’s own files is of the commit they were read at, not of the branch when it is recorded', async () => {
  const { root, git } = await repo()
  const sha = (await git('rev-parse', 'feature')).trim()
  // Only part of the commit's diff: the review has readAt, no headSha.
  const files = [{ path: 'src/a.ts', hunks: [{ header: '@@ -2 +2 @@', lines: [{ type: 'add', newNo: 2, text: 'TWO' }] }] }]
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, files, findings: [caps()] })
  const r = await read(path)
  assert.deepEqual([r.repo!.headSha, r.repo!.readAt], [undefined, sha])
  // The branch changes the place before the decision is recorded: it was not made on that code.
  await writeFile(join(root, 'src/a.ts'), 'one\nTWO // 2\nthree\nfour\n')
  await git('commit', '-q', '-am', 'change')
  await writeFile(path, serializeReview(reduce(reduce(r, { type: 'dismiss', ids: ['caps'], reason: 'intended', at: now() }).review, { type: 'submit', at: now() }).review))
  const { entries } = await call(root, 'review_get_ledger', {})
  assert.deepEqual((entries as { commit: string }[]).map((e) => e.commit), [sha])
  assert.deepEqual((await call(root, 'review_create', { id: 'r2', title: 'X', repo: REPO, findings: [caps({ quote: 'TWO // 2' })] })).revisits, ['caps'])
})

test('ledger: only the same problem at the same place, unchanged in the reviewed head, is left out', async () => {
  const { root, git } = await repo()
  const commit = async (text: string) => {
    await writeFile(join(root, 'src/pay.ts'), text)
    await git('add', '.')
    await git('commit', '-q', '-m', 'pay')
  }
  await commit(body(0))
  await dismissed(root, 'r1', pay())
  const create = (id: string, findings: unknown[]) => call(root, 'review_create', { id, title: 'X', repo: REPO, findings })
  const two = await create('r2', [pay({ id: 'other', title: 'A declined card is reported as paid', shortTitle: 'Declined card shown as paid' }), pay({ id: 'refund', title: 'Timeout cancels the refund', shortTitle: 'Timeout cancels the refund', line: 48, quote: 'await refund(order.id)' }), pay({ id: 'twin', line: 49 })])
  assert.deepEqual([two.findings, two.dropped, two.revisits], [3, undefined, ['pay']], 'another problem on the line (it takes the line’s id), a like title elsewhere, the same text elsewhere')
  // Merely alike on the same line, or the same one on a neighbouring line: shown with the earlier decision, as its own finding.
  const like = await create('like', [pay({ id: 'refund', title: 'Timeout cancels the payment of another customer', shortTitle: 'Another customer is not paid' }), pay({ id: 'next', line: 8, quote: 'const v0 = 0' })])
  assert.deepEqual([like.dropped, like.revisits], [undefined, ['refund', 'next']])
  assert.deepEqual((await read(like.path)).findings.map((f) => f.revisit?.similar), ['Timeout cancels the payment', 'Timeout cancels the payment'])
  // 30 lines go in above: the same finding, moved, stays hidden.
  await commit(body(30))
  assert.deepEqual((await create('r3', [pay({ line: 37 })])).dropped?.map((d) => d.id), ['pay'])
  // 42 lines go from the top: the other identical call now sits on the decided one's old line, and is not it.
  await commit(body(42))
  await dismissed(root, 'r1b', pay({ line: 49, title: 'Declined cards are charged twice', shortTitle: 'Declined cards are charged twice' }))
  await commit(body(0))
  const second = await create('second', [pay({ line: 49, title: 'Declined cards are charged twice', shortTitle: 'Declined cards are charged twice' })])
  assert.deepEqual([second.findings, second.dropped], [1, undefined])
  await commit(body(30))
  // Moved further down: shown again with the earlier decision.
  await commit(body(30, 'moved').replace('await refund', `${PAY}\nawait refund`))
  assert.deepEqual((await create('moved', [pay({ line: 78 })])).revisits, ['pay'])
  await commit(body(30))
  // The reviewed branch changes the line while another one, with the old text, is checked out.
  await git('checkout', '-q', '-b', 'old')
  await git('checkout', '-q', 'feature')
  await commit(body(30, 'await charge(order.id, { timeout: 0 })'))
  await git('checkout', '-q', 'old')
  assert.deepEqual((await create('r4', [pay({ line: 37, quote: 'await charge(order.id, { timeout: 0 })' })])).revisits, ['pay'])
  // Decided again on the changed line, which then goes back: the first dismissal does not hide it.
  await git('checkout', '-q', 'feature')
  await dismissed(root, 'r5', pay({ line: 37, quote: 'await charge(order.id, { timeout: 0 })' }), '2026-12-18T11:00:00Z')
  await commit(body(30))
  assert.deepEqual(await create('back', [pay({ line: 37 })]).then((x) => [x.dropped, x.revisits]), [undefined, ['pay']])
})

test('ledger table: only an equal title at the same place hides; any other title there shows the earlier decision', async () => {
  const SAME = 'copyUser(src, dst, -1)'
  const DECIDED = { en: ['A null source crashes the copy', 'Missing null check'], ko: ['src가 null이면 복사가 실패합니다', 'null 검사 누락'], sign: ['Returns -1 when the copy fails', 'Wrong code'], op: ['Compares src == dst by reference', 'Wrong operator'] }
  const rows: [keyof typeof DECIDED, string, string | undefined, number, 'hidden' | 'similar' | 'new'][] = [
    // same place, equal title (case and spacing aside)
    ['en', 'A NULL source  crashes the copy', undefined, 7, 'hidden'],
    ['ko', 'src가 null이면  복사가 실패합니다', undefined, 7, 'hidden'],
    // same place, any other title, whatever the summary
    ['en', 'The target user is overwritten when it is null', 'Missing null check', 7, 'similar'],
    ['ko', 'dst가 null이면 복사가 실패합니다', 'null 검사 누락', 7, 'similar'],
    ['sign', 'Returns 1 when the copy fails', 'Wrong code', 7, 'similar'],
    ['op', 'Compares src != dst by reference', 'Wrong operator', 7, 'similar'],
    ['en', 'Nobody gets a profile if the original is missing', 'Profile lost', 7, 'similar'],
    ['ko', '원본이 비어 있으면 프로필이 사라져요', '프로필 유실', 7, 'similar'],
    // a neighbouring line: an equal or alike title only, whatever the summary
    ['en', 'Order total ignores the discount of an absent customer', 'Missing null check', 12, 'new'],
    ['en', 'A null source crashes the copy', undefined, 12, 'similar'],
    ['ko', 'src가 null이면 복사가 실패합니다', undefined, 12, 'similar'],
    ['en', 'Nobody gets a profile if the original is missing', 'Profile lost', 12, 'new'],
    // further away
    ['en', 'A null source crashes the copy', undefined, 40, 'new'],
    ['ko', 'src가 null이면 복사가 실패합니다', undefined, 40, 'new']
  ]
  for (const key of Object.keys(DECIDED) as (keyof typeof DECIDED)[]) {
    const { root, git } = await repo()
    await writeFile(join(root, 'src/pay.ts'), body(0, SAME))
    await git('add', '.')
    await git('commit', '-q', '-m', 'copy')
    const [title, shortTitle] = DECIDED[key]
    await dismissed(root, 'r1', pay({ quote: SAME, title, shortTitle }))
    for (const [i, [of, t, s, line, want]] of rows.entries()) {
      if (of !== key) continue
      const out = await call(root, 'review_create', { id: `t${i}`, title: 'X', repo: REPO, findings: [pay({ id: 'n', line, quote: line === 7 ? SAME : `const v${line - 8} = ${line - 8}`, title: t, shortTitle: s ?? shortTitle })] })
      const f = out.findings ? (await read(out.path)).findings[0] : undefined
      assert.equal(out.dropped ? 'hidden' : f?.revisit?.similar === title ? 'similar' : f?.revisit ? 'changed' : 'new', want, `${t} at ${line}`)
    }
  }
})

test('ledger: an imported finding has no quote, so its line is the place; a lost decision commit makes no place', async () => {
  const { root } = await repo()
  const data = (title: string, line = 2) => [{ file: 'src/a.ts', line, summary: title, failure_scenario: 'm' }]
  const bring = (id: string, d: unknown) => call(root, 'review_import', { id, title: 'X', repo: REPO, data: d })
  const { path } = await bring('i1', data('Capitals reach the screen'))
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'dismiss', ids: [(await read(path)).findings[0].id], reason: 'intended', at: now() }).review, { type: 'submit', at: now() }).review))
  const ledger = (await call(root, 'review_get_ledger', {})).path
  assert.equal((await read((await bring('i2', data('Nobody can read this label'))).path)).findings[0].revisit?.similar, 'Capitals reach the screen')
  await rm(path)
  await writeFile(ledger, (await readFile(ledger, 'utf8')).replace(/"commit": "[0-9a-f]+"/, '"commit": "0123456789abcdef0123456789abcdef01234567"'))
  assert.equal((await read((await bring('i3', data('Nobody can read this label', 4))).path)).findings[0].revisit, undefined)
})

test('a workspace below the repo’s top: a changed place is decided again, uncommitted fixes and new files are read', async () => {
  const { root, git } = await repo()
  const ws = join(root, 'src')
  await dismissed(ws, 'r1', caps())
  await writeFile(join(root, 'src/a.ts'), 'one\nTWO // 2\nthree\nfour\n')
  await git('commit', '-q', '-am', 'change')
  assert.deepEqual((await call(ws, 'review_create', { id: 'r2', title: 'X', repo: REPO, findings: [caps({ quote: 'TWO // 2' })] })).revisits, ['caps'])
  await writeFile(join(root, 'src/new.ts'), 'fresh line\n')
  const files = [{ path: 'src/a.ts', hunks: [{ header: '@@ -3,0 +4 @@', lines: [{ type: 'add', newNo: 4, text: 'four' }] }] }, { path: 'src/new.ts' }]
  const { path } = await call(ws, 'review_create', { id: 'r3', title: 'X', files, repo: REPO, findings: [caps({ id: 'a', line: 4, title: 'x y z', shortTitle: 'x y z', quote: 'four' }), caps({ id: 'n', file: 'src/new.ts', line: 1, quote: 'fresh line' })] })
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'accept', ids: ['a', 'n'], at: now() }).review, { type: 'submit', at: now() }).review))
  await writeFile(join(root, 'src/a.ts'), 'one\nTWO // 2\nthree\nFOUR\n')
  // Part of the accepted findings is not the round.
  const a = { findingId: 'a', changes: [{ line: 4, findingId: 'a' }] }
  await assert.rejects(call(ws, 'review_attach_fix', { read: now(), id: 'r3', fixes: [a], status: 'done' }), /accepted findings still need an answer: n\./)
  await call(ws, 'review_attach_fix', { read: now(), id: 'r3', fixes: [a, { findingId: 'n', changes: [{ line: 1, findingId: 'n' }] }], status: 'done' })
  assert.deepEqual((await read(path)).findings.map((f) => f.fix?.hunks[0].lines.map((l) => l.text)), [['one', 'TWO // 2', 'three', 'four', 'FOUR'], ['fresh line']])
  // The person rejects a fix and the agent takes it back: no diff is left, and the round can still end.
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'fixVerdict', id: 'a', verdict: 'reopened', at: now() }).review, { type: 'submit', at: now() }).review))
  await git('checkout', '-q', '--', 'src/a.ts')
  await assert.rejects(call(ws, 'review_attach_fix', { read: now(), id: 'r3', fixes: [], status: 'done' }), /accepted findings still need an answer: a \(sent back/)
  await call(ws, 'review_attach_fix', { read: now(), id: 'r3', fixes: [{ findingId: 'a', noChange: 'The line was right; taken back.' }], status: 'done' })
  const back = (await read(path)).findings[0].fix!
  assert.deepEqual([back.hunks, back.noChange, back.verdict], [[], 'The line was right; taken back.', undefined])
})

test('paths given from a workspace below the repo’s top are kept from the top, so a fix finds them', async () => {
  const { root } = await repo()
  const ws = join(root, 'src')
  await writeFile(join(root, 'src/rel.ts'), 'fresh line\n')
  await writeFile(join(root, 'src/GUIDE.md'), 'Be brief.\n')
  const files = [{ path: 'rel.ts', hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'fresh line' }] }] }]
  const { path } = await call(ws, 'review_create', { id: 'r1', title: 'X', files, findings: [caps({ id: 'n', file: 'rel.ts', line: 1, quote: 'fresh line', basis: { kind: 'rule', quote: 'Be brief.', ref: 'GUIDE.md:1' } })] })
  const r = await read(path)
  assert.deepEqual([r.files[0].path, r.findings[0].file, r.findings[0].basis?.ref], ['src/rel.ts', 'src/rel.ts', 'src/GUIDE.md:1'])
  await writeFile(path, serializeReview(reduce(reduce(r, { type: 'accept', ids: ['n'], at: now() }).review, { type: 'submit', at: now() }).review))
  await call(ws, 'review_attach_fix', { read: now(), id: 'r1', fixes: [{ findingId: 'n', changes: [{ line: 1, findingId: 'n' }] }], status: 'done' })
  assert.equal((await read(path)).findings[0].fix?.hunks.length, 1)
  // Both folders have a guide of that name: the one that holds the quote.
  await writeFile(join(root, 'GUIDE.md'), 'Another rule.\n')
  const both = await call(ws, 'review_create', { id: 'r2', title: 'X', files, findings: [caps({ id: 'n', file: 'rel.ts', line: 1, quote: 'fresh line', basis: { kind: 'rule', quote: 'Be brief.', ref: 'GUIDE.md:1' } })] })
  assert.equal((await read(both.path)).findings[0].basis?.ref, 'src/GUIDE.md:1')
  // So for a flagged file of that name; and an older review's path from the workspace still finds its diff.
  await writeFile(join(root, 'rel.ts'), 'another file\n')
  const twin = await call(ws, 'review_create', { id: 'r3', title: 'X', files, findings: [caps({ id: 'n', file: 'rel.ts', line: 1, quote: 'fresh line', explain: { steps: [{ kind: 'code', path: 'rel.ts', line: 1, ref: 'head', snippet: 'fresh line', note: 'here' }] } })] })
  const t = await read(twin.path)
  assert.deepEqual([t.files[0].path, t.findings[0].file, t.findings[0].explain?.steps.map((s) => (s as { path?: string }).path)], ['src/rel.ts', 'src/rel.ts', ['src/rel.ts']])
  await rm(join(root, 'rel.ts'))
  const old = reduce(reduce(await read(twin.path), { type: 'accept', ids: ['n'], at: now() }).review, { type: 'submit', at: now() }).review
  await writeFile(twin.path, serializeReview({ ...old, files: old.files.map((f) => ({ ...f, path: 'rel.ts' })), findings: old.findings.map((f) => ({ ...f, file: 'rel.ts' })) }))
  await call(ws, 'review_attach_fix', { read: now(), id: 'r3', fixes: [{ findingId: 'n', changes: [{ line: 1, findingId: 'n' }] }], status: 'done' })
  assert.equal((await read(twin.path)).findings[0].fix?.hunks.length, 1)
})

test('attach_fix: a finding that needs no change says why and the round ends; leaving it out, or no reason, is refused', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps(), caps({ id: 'four', line: 4, title: 'x y z', shortTitle: 'x y z', quote: 'four' })] })
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'accept', ids: ['caps', 'four'], at: now() }).review, { type: 'submit', at: now() }).review))
  const hunks = [{ header: '@@ -2 +2 @@', lines: [{ type: 'del', oldNo: 2, text: 'TWO' }, { type: 'add', newNo: 2, text: 'two' }] }]
  const caps1 = { findingId: 'caps', hunks, changes: [{ line: 2, findingId: 'caps' }] }
  const attach = (fixes: unknown[]) => call(root, 'review_attach_fix', { read: now(), id: 'r1', fixes, status: 'done' })
  await assert.rejects(attach([caps1]), /accepted findings still need an answer: four\./)
  await assert.rejects(attach([caps1, { findingId: 'four', hunks: [], changes: [] }]), /no change to src\/a.ts for four/)
  await assert.rejects(attach([caps1, { findingId: 'four', noChange: ' ' }]), /noChange: one line/)
  await attach([caps1, { findingId: 'four', noChange: 'Left for the next PR, as you wrote.' }])
  const r = await read(path)
  assert.deepEqual([r.status, r.findings[1].fix?.noChange, r.findings[1].fix?.hunks], ['done', 'Left for the next PR, as you wrote.', []])
})

test('attach_fix: a fix names the option it applied; one for an option changed meanwhile is still owed', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps({ kind: 'decide', options: ['Lower it', 'Keep it'] })] })
  const pick = async (choice: string) => writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'choose', ids: ['caps'], choice, at: now() }).review, { type: 'submit', at: now() }).review))
  const attach = (choice?: string, status = 'done') => call(root, 'review_attach_fix', { read: now(), id: 'r1', fixes: [{ findingId: 'caps', noChange: 'As picked.', ...(choice ? { choice } : {}) }], status })
  await pick('Lower it')
  await assert.rejects(attach(), /caps: pass the option you applied, picked now: "Lower it"/)
  await pick('Keep it')
  await assert.rejects(attach('Lower it'), /still need an answer: caps \(picked now: "Keep it"; the fix was made for "Lower it"\)/)
  // Not an option: refused with the ones that are; another option than the picked one: kept, and said.
  await assert.rejects(attach('Keep', 'fixing'), /caps: "Keep" is not one of its options; pass the one you applied verbatim: "Lower it" or "Keep it" \(picked now: "Keep it"\)/)
  assert.match(((await attach('Lower it', 'fixing')) as { warnings?: string[] }).warnings![0], /caps: picked now: "Keep it", so this fix for "Lower it" is kept/)
  const shown = (await call(root, 'review_get_decisions', { id: 'r1' })) as unknown as { findings: { fixVerdict?: string }[] }
  assert.equal(shown.findings[0].fixVerdict, 'reopened')
  await attach('Keep it')
  assert.equal((await read(path)).status, 'done')
  // A late fix for the option picked before never replaces the answer to the one picked now.
  const late = (await call(root, 'review_attach_fix', { read: now(), id: 'r1', fixes: [{ findingId: 'caps', noChange: 'As picked.', choice: 'Lower it' }], status: 'fixing', checks: [{ name: 'tsc', status: 'fail' }] })) as unknown as { fixed: string[]; status: string; warnings?: string[] }
  assert.deepEqual([late.fixed, late.status], [[], 'done'])
  assert.match(late.warnings![0], /caps: picked now: "Keep it" and already answered for it/)
  const kept = await read(path)
  assert.deepEqual([kept.findings[0].fix?.choice, kept.status, kept.checks], ['Keep it', 'done', undefined])
  // Dismissed later: no fixVerdict asks for an answer that would be refused.
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'dismiss', ids: ['caps'], reason: 'intended', at: now() }).review, { type: 'submit', at: now() }).review))
  const gone = (await call(root, 'review_get_decisions', { id: 'r1' })) as unknown as { findings: { state: string; fixVerdict?: string }[] }
  assert.deepEqual([gone.findings[0].state, gone.findings[0].fixVerdict], ['dismissed', undefined])
})

test('attach_fix: a fix that read the decisions before the person sent its fix back does not end the round', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps()] })
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'accept', ids: ['caps'], at: now() }).review, { type: 'submit', at: now() }).review))
  const { read: first } = (await call(root, 'review_get_decisions', { id: 'r1' })) as unknown as { read: string }
  const answer = (read: string) => call(root, 'review_attach_fix', { id: 'r1', fixes: [{ findingId: 'caps', noChange: 'Right as it is.' }], status: 'done', read })
  await answer(first)
  // Sent back and sent again after that read: a second answer from the same read is the earlier send's.
  const again = '2099-01-01T00:00:00.000Z'
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'fixVerdict', id: 'caps', verdict: 'reopened', at: again }).review, { type: 'submit', at: again }).review))
  await assert.rejects(answer(first), /still need an answer: caps \(sent again after the decisions its fix read\)/)
  // An agent that says nothing of what it read may be answering the earlier send: it cannot close or replace this one.
  await assert.rejects(call(root, 'review_attach_fix', { id: 'r1', fixes: [{ findingId: 'caps', noChange: 'Right as it is.' }], status: 'done' }), /read: required for caps/)
  // Its checks ran for the earlier send too: kept out of the header, even where the call itself is taken.
  await call(root, 'review_attach_fix', { id: 'r1', fixes: [{ findingId: 'caps', noChange: 'Right as it is.' }], status: 'fixing', read: first, checks: [{ name: 'tsc', status: 'fail' }] })
  assert.equal((await read(path)).checks, undefined)
  assert.equal(((await call(root, 'review_get_decisions', { id: 'r1' })) as unknown as { findings: { fixVerdict?: string }[] }).findings[0].fixVerdict, 'reopened')
  const { read: second } = (await call(root, 'review_get_decisions', { id: 'r1' })) as unknown as { read: string }
  await answer(second)
  assert.equal((await read(path)).status, 'done')
  // Checks alone, with nothing said of what they ran for: refused, not dropped.
  await assert.rejects(call(root, 'review_attach_fix', { id: 'r1', fixes: [], status: 'done', checks: [{ name: 'tsc', status: 'pass' }] }), /read: required for checks/)
})

test('attach_fix: a single option an older build let the person pick can still be answered', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps()] })
  const sent = reduce(reduce(await read(path), { type: 'choose', ids: ['caps'], choice: 'Only', at: now() }).review, { type: 'submit', at: now() }).review
  await writeFile(path, JSON.stringify({ ...sent, findings: [{ ...sent.findings[0], options: ['Only'] }] }))
  await call(root, 'review_attach_fix', { read: now(), id: 'r1', fixes: [{ findingId: 'caps', noChange: 'As picked.', choice: 'Only' }], status: 'done' })
  assert.equal((await read(path)).status, 'done')
})

test('a decision changed and put back to what was sent is still handed over: owed, and its fix is taken', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps(), caps({ id: 'four', line: 4, title: 'x y z', shortTitle: 'x y z', quote: 'four' })] })
  const sent = reduce(reduce(await read(path), { type: 'accept', ids: ['caps', 'four'], at: now() }).review, { type: 'submit', at: now() }).review
  const handoff = { at: now(), path: 'live' as const, agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(sent) }
  const away = reduce({ ...sent, handoff }, { type: 'dismiss', ids: ['caps'], reason: 'intended', at: now() }).review
  const four = { findingId: 'four', noChange: 'Right as it is.' }
  const back = reduce(away, { type: 'accept', ids: ['caps'], at: now() }).review
  // As saved by this build, and by one that left it unmarked.
  for (const r of [back, { ...back, findings: back.findings.map((f) => ({ ...f, decision: { state: 'accepted' as const, at: now(), ...(f.id === 'four' ? { submitted: true as const } : {}) } })) }]) {
    await writeFile(path, serializeReview(r))
    await assert.rejects(call(root, 'review_attach_fix', { read: now(), id: 'r1', fixes: [four], status: 'done' }), /still need an answer: caps\./)
    await call(root, 'review_attach_fix', { read: now(), id: 'r1', fixes: [four, { findingId: 'caps', noChange: 'Right too.' }], status: 'done' })
  }
  // Changed and not put back: not the agent's to answer, and it is told what to send.
  await writeFile(path, serializeReview(away))
  await assert.rejects(call(root, 'review_attach_fix', { read: now(), id: 'r1', fixes: [four, { findingId: 'caps', noChange: 'x' }], status: 'done' }), /not: caps\. Leave them out/)
})

test('a ledger that cannot be read is never replaced; a review that cannot be written says why', async () => {
  const { root } = await repo()
  await dismissed(root, 'r1', caps())
  const file = (await call(root, 'review_get_ledger', {})).path
  await writeFile(file, '{"schema": "orca-review-dec')
  assert.match((await call(root, 'review_get_decisions', { id: 'r1' })).warnings![0], /not added to the branch's ledger/)
  assert.match((await call(root, 'review_get_ledger', {})).warnings!.join(), /decision ledger .* cannot be read/)
  const out = await call(root, 'review_create', { id: 'r2', title: 'X', repo: REPO, findings: [caps()] })
  assert.match(out.warnings![0], /decided before may not be left out: the decision ledger/)
  assert.equal(await readFile(file, 'utf8'), '{"schema": "orca-review-dec')
  await chmod(dirname(file), 0o500)
  const err = await call(root, 'review_create', { id: 'r3', title: 'X', repo: REPO, findings: [caps()] }).then(() => '', (e: Error) => e.message)
  await chmod(dirname(file), 0o700)
  assert.match(err, new RegExp(`r3${REVIEW_EXT.replace('.', '\\.')} could not be written: EACCES`))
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
        n: 7, section: 'fix', basis: null, severity: 'yellow', title: 'TWO가 대문자로 나갑니다', isVerified: true, agreement: { codex: true, claudeCode: false, isFocusArea: false },
        locations: [{ path: 'src/a.ts', line: 2 }], background: '배경', what: '무슨 일', consequence: '결과',
        fix: { text: '소문자로', edits: [{ path: 'src/a.ts', line: 2, before: 'TWO', after: 'two' }] }, ids: ['VF-1']
      },
      { n: 8, section: 'decide', severity: null, title: '상수 이름 규칙을 정할지', isVerified: true, agreement: { codex: false, claudeCode: false, isFocusArea: false }, locations: [{ path: 'src/a.ts', line: 4 }], what: '', fix: { text: '', edits: [] }, options: ['대문자 유지', '소문자로 통일'], ids: [] },
      { n: 11, section: 'decide', severity: 'red', title: '선택지가 하나뿐', isVerified: true, locations: [{ path: 'src/a.ts', line: 2 }], what: '', options: ['하나'] },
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
  assert.deepEqual(r.findings.map((f) => [f.id, f.kind, f.severity]), [['n7', 'defect', 'yellow'], ['n8', 'decide', 'none'], ['n11', 'defect', 'red']])
  assert.equal(r.findings[2].options, undefined, 'one option is no choice: accept and dismiss stay')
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
    { file: 'src/a.ts', line: 2, summary: 'TWO is shouted', basis: null, failure_scenario: 'rendering → TWO in caps', severity: 'important', verdict: 'CONFIRMED', category: 'correctness' },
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

test('import: a place is taken by the parser\'s rule, the first one the diff shows; none is dropped with the reason', async () => {
  const { root } = await repo()
  const item = (n: number, locations: unknown[]) => ({ n, section: 'fix', severity: 'yellow', title: `item ${n}`, what: 'w', locations })
  const report = { schema: 'self-review-report/1', target: 'pr-9', base: 'main', head: 'feature', items: [item(1, [{ path: 'README.md', line: 1 }, { path: 'src/a.ts', line: 2 }]), item(2, [{ path: 'src/a.ts', line: 0 }]), item(3, [{ path: 'src/a.ts', line: 2, endLine: 9 }, { path: 'src/a.ts', line: 4 }]), item(4, [{ path: 'src/a.ts', line: 2, endLine: null }, { path: 'src/a.ts', line: 4 }]), item(5, [{ path: 'src/a.ts', line: 2, endLine: null }])] }
  const out = await call(root, 'review_import', { data: report })
  // A range must end on a shown line too (line 9 is not): the next place is taken instead of the import failing.
  assert.deepEqual((await read(out.path)).findings.map((f) => [f.id, f.file, f.line, f.endLine]), [['n1', 'src/a.ts', 2, undefined], ['n3', 'src/a.ts', 4, undefined], ['n4', 'src/a.ts', 4, undefined], ['n5', 'src/a.ts', 2, undefined]])
  assert.deepEqual(out.dropped?.map((d) => d.id), ['n2'])
  // Claude Code findings: a line 0 is no place either.
  const cc = await call(root, 'review_import', { data: [{ file: 'src/a.ts', line: 0, summary: 'zero', failure_scenario: 'a → b', severity: 'important' }, { file: 'src/a.ts', line: 2, summary: 'two', failure_scenario: 'a → b', severity: 'important' }], repo: REPO })
  assert.deepEqual([(await read(cc.path)).findings.map((f) => f.line), cc.dropped?.map((d) => d.id)], [[2], ['cc1']])
})

test('attach_fix: every hunk needs the finding it serves or a reason; a reason alone is kept and marked', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps()] })
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'accept', ids: ['caps'], at: now() }).review, { type: 'submit', at: now() }).review))
  const hunks = [
    { header: '@@ -2 +2 @@', lines: [{ type: 'del', oldNo: 2, text: 'TWO' }, { type: 'add', newNo: 2, text: 'two' }] },
    { header: '@@ -4,0 +5 @@', lines: [{ type: 'add', newNo: 5, text: 'ten' }] }
  ]
  const err = await call(root, 'review_attach_fix', { read: now(), id: 'r1', fixes: [{ findingId: 'caps', hunks, changes: [{ line: 2, findingId: 'caps' }] }] }).then(() => '', (e: Error) => e.message)
  assert.match(err, /explain every changed hunk/)
  assert.match(err, /fix of caps: src\/a.ts @@ -4,0 \+5 @@ \(new lines 5-5\)/)
  const out = await call(root, 'review_attach_fix', { read: now(), id: 'r1', fixes: [{ findingId: 'caps', hunks, changes: [{ line: 2, findingId: 'caps' }, { line: 5, reason: 'ten을 미리 추가' }] }] })
  assert.match(out.warnings![0], /serves no finding/)
  const fix = (await read(join(root, `.orca/reviews/r1${REVIEW_EXT}`))).findings[0].fix!
  assert.deepEqual(fix.notes, [{ findingId: 'caps' }, { reason: 'ten을 미리 추가' }])
  const { looseHunks } = await import('../src/decisions')
  assert.deepEqual(looseHunks(fix), [1])
  await assert.rejects(call(root, 'review_attach_fix', { read: now(), id: 'r1', fixes: [{ findingId: 'caps', hunks, changes: [{ line: 2, findingId: 'nope' }, { line: 5, reason: 'r' }] }] }), /no finding nope/)
})

test('an id of the previous review goes only to its own finding: a new finding that brings it gets a suffix, even when the old one is not in this call', async () => {
  const { root } = await repo()
  await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps({ id: 'n1' })] })
  const four = caps({ id: 'n1', line: 4, title: 'An unrelated thing on four', shortTitle: 'four', quote: 'four' })
  const out = await call(root, 'review_create', { id: 'r2', previous: 'r1', title: 'X', repo: REPO, findings: [four] })
  assert.deepEqual((await read(out.path)).findings.map((f) => f.id), ['n1-2'])
  // Named by the id in it, which its file name is not (updateReview gave it one), on another head.
  const named = await read(out.path)
  await writeFile(out.path, JSON.stringify({ ...named, id: 'gen-1', repo: { ...named.repo, head: 'main' } }))
  const next = await call(root, 'review_create', { id: 'r3', previous: 'gen-1', title: 'X', repo: REPO, findings: [caps({ id: 'mine', line: 4, title: 'An unrelated thing on four', shortTitle: 'four', quote: 'four' })] })
  assert.deepEqual((await read(next.path)).findings.map((f) => f.id), ['n1-2'])
})

test('import: a report header over review_create’s limits is cut, never half an emoji; another report or target is another review', async () => {
  const { root } = await repo()
  const report = (o: object) => ({ schema: 'self-review-report/1', target: '결제', base: 'main', head: 'feature', items: [{ n: 1, section: 'fix', severity: 'yellow', title: `${'a'.repeat(58)}😀b`, what: 'w', locations: [{ path: 'src/a.ts', line: 2 }] }], ...o })
  const r = await read((await call(root, 'review_import', { data: report({ summary: `one\n${'s'.repeat(2500)}`, ildukm: { verdict: 'hold', reason: 'r'.repeat(310) } }) })).path)
  assert.deepEqual([r.summary.length, r.summary.slice(0, 5), r.verdict?.length, r.findings[0].shortTitle], [2000, 'one\ns', 300, `${'a'.repeat(58)}…`])
  const ids = [report({}), report({ target: '정산' }), report({ summary: 'again' })].map((x) => importId(x, JSON.stringify(x)))
  assert.equal(new Set(ids).size, 3)
  assert.equal(importId(report({}), JSON.stringify(report({}))), ids[0])
  // `Bf` and `EA` had one fingerprint before SHA-256; a line moved into the next file is another report too.
  assert.notEqual(reportId('t', [{ name: '01_a.md', text: 'Bf' }], ''), reportId('t', [{ name: '01_a.md', text: 'EA' }], ''))
  assert.notEqual(reportId('t', [{ name: '01_a.md', text: 'x\ny' }, { name: '02_b.md', text: 'z' }], ''), reportId('t', [{ name: '01_a.md', text: 'x' }, { name: '02_b.md', text: 'y\nz' }], ''))
})

test('attach_fix: given hunks need no diff of the file; a finding named twice or gone by the save is refused; the first commit is a fix too', async () => {
  const { root, git } = await repo()
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps()] })
  const sent = reduce(reduce(await read(path), { type: 'accept', ids: ['caps'], at: now() }).review, { type: 'submit', at: now() }).review
  await writeFile(path, serializeReview(sent))
  // Over git's 16 MiB read limit.
  await writeFile(join(root, 'src/a.ts'), 'x'.repeat(17 * 1024 * 1024))
  const caps1 = { findingId: 'caps', hunks: [{ header: '@@ -2 +2 @@', lines: [{ type: 'add', newNo: 2, text: 'two' }] }], changes: [{ line: 2, findingId: 'caps' }] }
  await assert.rejects(call(root, 'review_attach_fix', { id: 'r1', read: now(), fixes: [caps1, { ...caps1, path: 'src/b.ts' }] }), /caps is given twice/)
  assert.deepEqual((await call(root, 'review_attach_fix', { id: 'r1', read: now(), fixes: [caps1] })).fixed, ['caps'])
  assert.equal((await read(path)).findings[0].fix?.base, (await git('rev-parse', 'HEAD')).trim())
  // Deleted by another writer while this call reads git.
  const racing = call(root, 'review_attach_fix', { id: 'r1', read: now(), fixes: [{ ...caps1, get changes() { return writeFileSync(path, serializeReview({ ...sent, findings: [{ ...sent.findings[0], id: 'other' }] })), caps1.changes } }] })
  await assert.rejects(racing, /finding caps is gone; nothing was written/)
  // Its id is another finding's by then, or the one its explanation names is gone.
  const two = { ...sent, findings: [...sent.findings, { ...sent.findings[0], id: 'why', title: 'another one' }] }
  const swap = async (findings: Review['findings']) => {
    await writeFile(path, serializeReview(two))
    return call(root, 'review_attach_fix', { id: 'r1', read: now(), fixes: [{ ...caps1, get changes() { return writeFileSync(path, serializeReview({ ...two, findings })), [{ line: 2, findingId: 'why' }] } }] })
  }
  await assert.rejects(swap([{ ...two.findings[0], title: 'a new problem' }, two.findings[1]]), /caps has another title now/)
  await assert.rejects(swap([two.findings[0]]), /finding why is gone/)
  await writeFile(path, serializeReview(sent))
  const first = (await git('rev-list', '--max-parents=0', 'HEAD')).trim()
  await call(root, 'review_attach_fix', { id: 'r1', read: now(), commit: first, fixes: [{ findingId: 'caps', changes: [{ line: 1, findingId: 'caps' }] }] })
  assert.deepEqual((await read(path)).findings[0].fix?.hunks[0].lines.map((l) => l.text), ['one', 'two', 'three'])
})

test('a guide path with spaces is a rule’s place; an edit whose before ends in a newline is kept; a question on a decided finding is pending', async () => {
  const { root } = await repo()
  await mkdir(join(root, ' docs'))
  await writeFile(join(root, ' docs/Code Style.md'), '# S\nNo capitals.\n')
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps({ basis: { kind: 'rule', quote: 'No capitals.', ref: ' docs/Code Style.md:2' }, edits: [{ path: 'src/a.ts', line: 2, before: 'TWO\n', after: 'two\n' }] })] })
  const r = await read(path)
  assert.deepEqual([r.findings[0].basis?.ref, r.findings[0].edits], [' docs/Code Style.md:2', [{ path: 'src/a.ts', line: 2, before: 'TWO', after: 'two' }]])
  const asked = reduce(reduce(r, { type: 'accept', ids: ['caps'], at: now() }).review, { type: 'ask', id: 'caps', entryId: 'q1', text: 'why?', at: now(), handoff: true }).review
  const noted = reduce(asked, { type: 'ask', id: 'caps', entryId: 'n1', text: 'by the way', at: now(), handoff: false }).review
  await writeFile(path, serializeReview(noted))
  assert.deepEqual((await call(root, 'review_get_decisions', { id: 'r1' })).pendingQuestions, [{ findingId: 'caps', question: 'why?' }])
  await call(root, 'review_answer', { id: 'r1', findingId: 'caps', text: 'because' })
  assert.deepEqual((await call(root, 'review_get_decisions', { id: 'r1' })).pendingQuestions, [])
})

test('outside git, and into a review with no id of its own: an answer that changes nothing and added findings are still taken', async () => {
  const root = await mkdtemp(join(tmpdir(), 'verdict-plain-'))
  dirs.push(root)
  const { path } = await call(root, 'review_create', { id: 'p1', title: 'P', files: [{ path: 'a.ts', hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'TWO' }] }] }], findings: [{ ...caps(), file: 'a.ts', line: 1 }] })
  const { id: _id, ...noId } = await read(path)
  await writeFile(path, serializeReview(noId))
  const into = await call(root, 'review_create', { into: path, findings: [{ ...caps({ id: 'more', title: 'another thing here' }), file: 'a.ts', line: 1 }] })
  assert.deepEqual(into.added, ['more'])
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'accept', ids: ['caps'], at: now() }).review, { type: 'submit', at: now() }).review))
  await call(root, 'review_attach_fix', { id: 'p1', read: now(), fixes: [{ findingId: 'caps', noChange: 'fine as is' }] })
  const fix = (await read(path)).findings[0].fix
  assert.deepEqual([fix?.noChange, fix?.base, fix?.commit], ['fine as is', undefined, undefined])
  // With no commit to be against, given hunks are against git's empty tree.
  await call(root, 'review_attach_fix', { id: 'p1', read: now(), fixes: [{ findingId: 'caps', hunks: [{ header: '@@ -1 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'two' }] }], changes: [{ line: 1, findingId: 'caps' }] }] })
  assert.equal((await read(path)).findings[0].fix?.base, '4b825dc642cb6eb9a060e54bf8d69288fbee4904')
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'dismiss', ids: ['more'], reason: 'intended', at: now() }).review, { type: 'submit', at: now() }).review))
  const ledger = await call(root, 'review_get_ledger', {})
  const storedId = (await read(path)).id
  assert.match(storedId ?? '', /^review-\d{14}-[a-f0-9]{6}$/)
  assert.deepEqual((ledger.entries as { id: string }[]).map((e) => e.id), [`${storedId}/more`])
  assert.equal((await call(root, 'review_get_decisions', { path })).warnings, undefined)
})

/** The review on disk, finished by the person with `caps` dismissed. */
const finish = async (path: string, o: Partial<Review> = {}) => writeFile(path, serializeReview({ ...reduce(reduce(await read(path), { type: 'dismiss', ids: ['caps'], reason: 'intended', at: now() }).review, { type: 'submit', at: now() }).review, ...o }))

test('findings checked against one review never join another that took its file meanwhile, nor another PR’s', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'a', title: 'X', repo: REPO, findings: [caps()] })
  const a = await read(path)
  // The file changes while the call checks its findings.
  const into = (was: Review, next: Review) => {
    writeFileSync(path, serializeReview(was))
    return call(root, 'review_create', { into: path, findings: [{ ...caps({ id: 'late', message: 'another one' }), get title() { return writeFileSync(path, serializeReview(next)), 'late' } }] })
  }
  const b: Review = { ...a, id: 'b', title: 'Next round' }
  await assert.rejects(into(a, b), /another review now \("b", not "a"/)
  assert.deepEqual((await read(path)).findings.map((f) => f.id), ['caps'])
  const pr = (number: number): Review => ({ ...a, repo: undefined, github: { url: `https://github.com/o/r/pull/${number}`, owner: 'o', repo: 'r', number, headSha: 'a'.repeat(40), baseSha: 'b'.repeat(40) } })
  await assert.rejects(into(pr(1), pr(2)), /another review now/)
  assert.deepEqual((await read(path)).findings.map((f) => f.id), ['caps'])
  await assert.rejects(into(a, { ...a, branch: 'release' }), /the review is of release now, not of feature/)
  // A refresh that brought the checkout's PR: still the same review.
  assert.deepEqual((await into(a, { ...a, github: pr(1).github })).added, ['late'])
})

test('an explanation is refused when its finding, its request or the review is not the one read; nothing is written then', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'a', title: 'X', repo: REPO, findings: [caps()] })
  const a = reduce(await read(path), { type: 'request', id: 'caps', request: { id: 'q1', kind: 'more', at: now() } }).review
  const [f] = a.findings
  const answer = (next: Review, answers = ['q1']) => {
    writeFileSync(path, serializeReview(a))
    let reads = 0 // the first is the size check, before the review is read
    return call(root, 'review_add_explain_steps', { path, findingId: 'caps', answers, steps: [{ kind: 'code', path: 'src/a.ts', ref: 'head', line: 2, get note() { return ++reads === 2 && writeFileSync(path, serializeReview(next)), 'here' } }] })
  }
  for (const [next, why] of [
    [{ ...a, findings: [] }, /no finding caps any more/],
    [{ ...a, id: 'b' }, /another review now/],
    [{ ...a, findings: [{ ...f, explain: { steps: [], requests: [] } }] }, /no request q1 on caps/]
  ] as [Review, RegExp][]) {
    await assert.rejects(answer(next), why)
    assert.equal(await readFile(path, 'utf8'), serializeReview(next))
  }
  // Retitled meanwhile: the request still says what it answers. Without one, the title is all there is.
  const retitled = { ...a, findings: [{ ...f, title: 'a new title' }] }
  await assert.rejects(answer(retitled, []), /caps has another title now \("a new title"\); nothing was written/)
  assert.deepEqual((await answer(retitled)).answered, ['q1'])
  // The answer to a question the file does not hold is another review's.
  const was = await readFile(path, 'utf8')
  await assert.rejects(call(root, 'review_answer', { path, findingId: 'caps', requestId: 'q2', text: 'yes' }), /no request q2 on caps; nothing was written/)
  assert.equal(await readFile(path, 'utf8'), was)
})

test('attach_fix refuses a review replaced after the fix was read', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'a', title: 'X', repo: REPO, findings: [caps()] })
  const a = reduce(reduce(await read(path), { type: 'accept', ids: ['caps'], at: now() }).review, { type: 'submit', at: now() }).review
  await writeFile(path, serializeReview(a))
  const b = serializeReview({ ...a, id: 'b' })
  let checks = 0
  const fixes = [{ findingId: 'caps', get noChange() { if (++checks === 2) writeFileSync(path, b); return 'No change needed.' } }]
  await assert.rejects(call(root, 'review_attach_fix', { path, read: now(), fixes, status: 'done' }), /another review now/)
  assert.equal(await readFile(path, 'utf8'), b)
})

test('a review’s dismissals stay with the branch it was made on, whatever is checked out when they are read; an older file that cannot say records nothing', async () => {
  const { root, git } = await repo()
  const sha = (await git('rev-parse', 'HEAD')).trim()
  const files = [{ path: 'src/a.ts', hunks: [{ header: '@@ -2 +2 @@', lines: [{ type: 'add', newNo: 2, text: 'TWO' }] }] }]
  const made = []
  for (const [id, o] of [['head', { repo: { base: 'main', head: 'HEAD' } }], ['sha', { repo: { base: 'main', head: sha } }], ['plain', { files }]] as const) {
    const { path } = await call(root, 'review_create', { id, title: id, ...o, findings: [caps({ id: 'caps', title: `${id} says` })] })
    await finish(path)
    made.push(path)
  }
  await git('checkout', '-q', '-b', 'other') // holds feature's commit too
  const ledger = async (branch: string) => ((await call(root, 'review_get_ledger', { branch })).entries as { id: string }[]).map((e) => e.id).sort()
  for (const path of made) assert.equal((await call(root, 'review_get_decisions', { path })).warnings, undefined)
  assert.deepEqual([await ledger('feature'), await readFile(ledgerPath(root, 'other'), 'utf8').catch(() => 'none')], [['head/caps', 'plain/caps', 'sha/caps'], 'none'])
  // Written before the branch was kept.
  await rm(ledgerPath(root, 'feature'))
  await finish(made[0]!, { branch: undefined })
  assert.match((await call(root, 'review_get_decisions', { path: made[0]! })).warnings![0]!, /does not say which branch it was made on \(its head is HEAD\)/)
  assert.deepEqual(await ledger('other'), [])
  // A read does not assign an older review, even when there is now only one holder.
  await git('checkout', '-q', '--detach', 'main')
  await git('branch', '-D', 'other')
  assert.ok(!(await ledger('feature')).includes('head/caps'))
  assert.equal((await read(made[0]!)).branch, undefined)
})

test('a re-review follows the round it names, by its file wherever that is, else by its id; another review of the branch never stands in', async () => {
  const { root } = await repo()
  const id = '_round' // an older file’s id, which review_create refuses for a new review
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'X', repo: REPO, findings: [caps({ id: 'mine' })] })
  const first = serializeReview({ ...(await read(path)), id })
  await rm(path)
  await mkdir(join(root, 'archive'))
  const moved = join(root, 'archive', `renamed${REVIEW_EXT}`)
  await writeFile(moved, first)
  await call(root, 'review_create', { id: 'newer', title: 'Another', repo: REPO, findings: [caps({ id: 'theirs' })] })
  const round = async (n: string, o: object) => {
    const out = await call(root, 'review_create', { id: n, title: 'X', repo: REPO, findings: [caps({ id: 'new' })], ...o })
    const r = await read(out.path)
    return [r.previous, r.findings[0].id, out.warnings?.some((w) => /earlier round .* was not found/.test(w)) ?? false]
  }
  assert.deepEqual(await round('n1', { previous: id, previousPath: moved }), [id, 'mine', false])
  assert.deepEqual(await round('n2', { previous: id }), [id, 'new', true])
  // A link in the folder is not followed, wherever it leads.
  const outside = join(await mkdtemp(join(tmpdir(), 'verdict-out-')), `x${REVIEW_EXT}`)
  await writeFile(outside, first)
  await symlink(outside, join(root, `.orca/reviews/link${REVIEW_EXT}`))
  assert.deepEqual(await round('n2b', { previous: id }), [id, 'new', true])
  // The file holds another review by now.
  assert.deepEqual(await round('n3', { previous: id, previousPath: join(root, `.orca/reviews/newer${REVIEW_EXT}`) }), [id, 'new', true])
  await writeFile(join(root, `.orca/reviews/renamed${REVIEW_EXT}`), first)
  assert.deepEqual(await round('n4', { previous: id }), [id, 'mine', false])
  const legacy = join(root, `.orca/reviews/legacy round${REVIEW_EXT}`)
  await writeFile(legacy, serializeReview({ ...(await read(moved)), id: undefined }))
  assert.deepEqual(await round('n5', { previousPath: legacy }), ['legacy round', 'mine', false])
})

test('reviews of HEAD on two branches are not rounds of each other', async () => {
  const { root, git } = await repo()
  const head = { base: 'main', head: 'HEAD' }
  await call(root, 'review_create', { id: 'r1', title: 'X', repo: head, findings: [caps({ id: 'first' })] })
  await git('checkout', '-q', '-b', 'other')
  const id = async (n: string) => (await read((await call(root, 'review_create', { id: n, title: 'X', repo: head, findings: [caps({ id: n })] })).path)).findings[0].id
  assert.equal(await id('second'), 'second')
  await git('checkout', '-q', 'feature')
  assert.equal(await id('third'), 'first')
})

test('a review made on a detached HEAD, or before the first commit, is kept in the ledger its next round reads', async () => {
  const { root, git } = await repo()
  const entries = async (args = {}) => ((await call(root, 'review_get_ledger', args)).entries as { id: string }[]).map((e) => e.id).sort()
  await git('checkout', '-q', '--detach')
  await git('commit', '-q', '--allow-empty', '-m', 'on no branch')
  await finish((await call(root, 'review_create', { id: 'l', title: 'L', repo: { base: 'main', head: 'HEAD' }, findings: [caps()] })).path)
  await git('checkout', '-q', '-b', 'later') // its commits get their branch only now
  assert.equal((await call(root, 'review_get_decisions', { id: 'l' })).warnings, undefined)
  assert.deepEqual([await entries(), await entries({ branch: 'HEAD' })], [[], ['l/caps']])
  await git('checkout', '-q', 'HEAD~1')
  await git('branch', 'other') // two branches hold the commit
  const detached = await call(root, 'review_create', { id: 'd', title: 'D', repo: { base: 'main', head: 'HEAD' }, findings: [caps({ title: 'd says' })] })
  await finish(detached.path)
  assert.equal((await call(root, 'review_get_decisions', { id: 'd' })).warnings, undefined)
  assert.deepEqual([await entries(), await entries({ branch: 'other' })], [['d/caps', 'l/caps'], []])
  await git('checkout', '-q', '-b', 'fix;x')
  await git('commit', '-q', '--allow-empty', '-m', 'only here')
  await git('checkout', '-q', '--detach')
  await finish((await call(root, 'review_create', { id: 's', title: 'S', repo: { base: 'main', head: 'HEAD' }, findings: [caps({ title: 's says' })] })).path)
  await git('checkout', '-q', 'fix;x')
  assert.equal((await call(root, 'review_get_decisions', { id: 's' })).warnings, undefined)
  assert.deepEqual(await entries(), [])
  await git('checkout', '-q', '--detach')
  await git('commit', '-q', '--allow-empty', '-m', 'on no branch')
  const named = await call(root, 'review_create', { id: 'n', title: 'N', repo: { base: 'main', head: 'origin/gone' }, files: [{ path: 'src/a.ts', hunks: [{ header: '@@ -2 +2 @@', lines: [{ type: 'add', newNo: 2, text: 'TWO' }] }] }], findings: [caps()] })
  assert.equal((JSON.parse(await readFile(named.path as string, 'utf8')) as { branch?: string }).branch, 'origin/gone')
  await git('checkout', '-q', '--orphan', 'unborn')
  const files = [{ path: 'src/a.ts', hunks: [{ header: '@@ -2 +2 @@', lines: [{ type: 'add', newNo: 2, text: 'TWO' }] }] }]
  await finish((await call(root, 'review_create', { id: 'u', title: 'U', files, findings: [caps()] })).path)
  assert.equal((await call(root, 'review_get_decisions', { id: 'u' })).warnings, undefined)
  assert.deepEqual(await entries(), ['u/caps'])
})

test('a review keeps one ledger for good: accepted once branches hold its commit, its dismissal comes back on none of them', async () => {
  const { root, git } = await repo()
  const entries = async () => ((await call(root, 'review_get_ledger', { branch: 'HEAD' })).entries as { id: string }[]).map((e) => e.id)
  await git('checkout', '-q', '--detach')
  await git('commit', '-q', '--allow-empty', '-m', 'on no branch')
  const { path } = await call(root, 'review_create', { id: 'd', title: 'D', repo: { base: 'main', head: 'HEAD' }, findings: [caps()] })
  await finish(path)
  await call(root, 'review_get_decisions', { id: 'd' })
  const dismissed = await readFile(path, 'utf8')
  await git('checkout', '-q', '-b', 'later')
  assert.deepEqual(await entries(), ['d/caps'])
  const at = new Date(Date.now() + 1000).toISOString()
  await writeFile(path, serializeReview(reduce(reduce(await read(path), { type: 'accept', ids: ['caps'], at }).review, { type: 'submit', at }).review))
  await call(root, 'review_get_decisions', { id: 'd' })
  assert.deepEqual(await entries(), [])
  // Only `second` holds the commit by now, and only an old copy of the review is left.
  await git('branch', 'second')
  await git('reset', '-q', '--hard', 'HEAD~1')
  await writeFile(path, dismissed)
  await call(root, 'review_get_decisions', { id: 'd' })
  for (const to of ['second', 'later', '--detach']) {
    await git('checkout', '-q', to)
    assert.deepEqual(await entries(), [], to)
  }
  assert.deepEqual((await readdir(join(root, '.orca/reviews'))).filter((n) => n.endsWith('.decisions.json')), [basename(ledgerPath(root, 'HEAD'))])
})

test('a detached review and a named branch read only their own ledgers', async () => {
  const { root, git } = await repo()
  const head = { base: 'main', head: 'HEAD' }
  const earlier = (await git('rev-parse', 'HEAD')).trim()
  const dismiss = async (id: string, input: object) => {
    const { path } = await call(root, 'review_create', { id, title: id, findings: [caps({ title: id })], ...input })
    await finish(path)
    await call(root, 'review_get_decisions', { id })
    await rm(path)
  }
  await git('commit', '-q', '--allow-empty', '-m', 'later')
  await dismiss('later', { repo: head })
  await git('checkout', '-q', '--detach', earlier)
  await dismiss('plain', { files: [{ path: 'src/a.ts', hunks: [{ header: '@@ -2 +2 @@', lines: [{ type: 'add', newNo: 2, text: 'TWO' }] }] }] })
  const ids = async () => ((await call(root, 'review_get_ledger', {})).entries as { id: string }[]).map((e) => e.id)
  assert.deepEqual(await ids(), ['plain/caps'])
  const path = join(root, '.orca', 'reviews', `legacy${REVIEW_EXT}`)
  await writeFile(path, JSON.stringify({ version: 4, id: 'legacy', title: 'Legacy', branch: 'HEAD', repo: { ...head, head: earlier }, status: 'open', files: [{ path: 'src/a.ts', hunks: [{ header: '@@ -2 +2 @@', lines: [{ type: 'add', newNo: 2, text: 'TWO' }] }] }], findings: [], notes: [] }))
  await git('checkout', '-q', '--detach', 'feature')
  assert.deepEqual((await call(root, 'review_create', { into: path, findings: [caps({ title: 'later' })] })).added, ['caps'])
  await git('checkout', '-q', 'feature')
  assert.deepEqual(await ids(), ['later/caps'])
  const detachedOnly = await call(root, 'review_get_ledger', { branch: 'HEAD' })
  assert.deepEqual((detachedOnly.entries as { id: string }[]).map((e) => e.id), ['plain/caps'])
})

test('a review is of the branch its commit was read on, also when the checkout moves between the two reads', async () => {
  const { root, git } = await repo()
  const feature = (await git('rev-parse', 'HEAD')).trim()
  await git('branch', 'release', 'main')
  const release = (await git('rev-parse', 'release')).trim()
  const bin = await mkdtemp(join(tmpdir(), 'verdict-bin-'))
  dirs.push(bin)
  const path = process.env.PATH
  const real = path!.split(':').map((d) => join(d, 'git')).find((f) => existsSync(f))
  // Another program checks out `release` right after the branch was read.
  await writeFile(join(bin, 'git'), `#!/bin/sh\n"${real}" "$@"\nrc=$?\ncase "$*" in *"symbolic-ref -q HEAD") [ -e "${bin}/moved" ] || { : > "${bin}/moved"; echo 'ref: refs/heads/release' > "${root}/.git/HEAD"; } ;; esac\nexit $rc\n`)
  await chmod(join(bin, 'git'), 0o755)
  process.env.PATH = `${bin}:${path}`
  try {
    const out = await call(root, 'review_create', { id: 'm', title: 'M', repo: { base: 'main', head: 'HEAD' }, findings: [caps()] })
    const r = await read(out.path)
    assert.deepEqual([existsSync(join(bin, 'moved')), r.branch, (out.ledger as { branch: string }).branch, r.repo?.headSha], [true, 'feature', 'feature', feature])
    await git('checkout', '-q', '--detach', feature)
    await rm(join(bin, 'moved'))
    assert.deepEqual(await checkout(root), { branch: 'release', commit: release })
    await finish(out.path)
    await call(root, 'review_get_decisions', { id: 'm' })
    await writeFile(join(bin, 'git'), `#!/bin/sh\ncase "$*" in *"symbolic-ref -q HEAD") exit 128;; esac\nexec "${real}" "$@"\n`)
    const fresh = await call(root, 'review_create', { id: 'fresh', title: 'Fresh', previous: 'm', repo: { base: 'main', head: feature }, findings: [caps()] })
    assert.equal(fresh.findings, 1)
    assert.match(fresh.warnings!.join(), /git symbolic-ref failed/)
  } finally {
    process.env.PATH = path
  }
})
