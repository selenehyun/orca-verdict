// PR-mode digest (src/pr-digest.ts): hunk lines, static risk tags with verbatim basis, test gaps, skips, cap.
import { assert, test } from 'orca/testing'
import type { DiffLine, ReviewFile } from './format'
import { prDigest } from './pr-digest'

const add = (text: string): DiffLine => ({ type: 'add', text })
const del = (text: string): DiffLine => ({ type: 'del', text })
const ctx = (text: string): DiffLine => ({ type: 'ctx', text })

const files: ReviewFile[] = [
  {
    path: 'src/pay.ts',
    hunks: [
      { header: '@@ -10,3 +10,5 @@ export async function charge(id: string) {', lines: [ctx('  const r = await db.get(id)'), add('  try { await api.post(r) } catch (e) { log(e) }'), add('  await Promise.all(jobs)'), del('  await api.post(r)')] },
      { header: '@@ -40,1 +42,2 @@', lines: [del('export function refund(id) {'), add('export function refund(id: string, why: string) {'), add('  return exec(`refund ${id}`)')] },
    ],
  },
  { path: 'src/util.ts', hunks: [{ header: '@@ -1 +1 @@', lines: [del('const pad = (s) => s'), add('const pad = (s: string) => s.trim()')] }] },
  { path: 'src/util.test.ts', hunks: [{ header: '@@ -1 +1 @@', lines: [add("test('pad', () => {})")] }] },
  { path: 'db/migrations/002.sql', hunks: [{ header: '@@ -0,0 +1 @@', lines: [add('ALTER TABLE users ADD COLUMN plan text;')] }] },
  { path: 'package-lock.json', hunks: [{ header: '@@ -1 +1 @@', lines: [add('"x": 1')] }] },
  { path: '.env.local', hunks: [{ header: '@@ -1 +1 @@', lines: [add('SECRET=1')] }] },
]

test('digest: a line per hunk with symbols and risk tags; lockfiles and env files skipped', () => {
  const d = prDigest(files)
  assert.deepEqual(d.skipped, ['package-lock.json', '.env.local'])
  assert.equal(d.hunks.length, 5)
  const [charge, refund] = d.hunks
  assert.deepEqual(charge.symbols, ['charge'])
  assert.deepEqual(charge.risks.map((r) => r.tag), ['error', 'concurrency'])
  assert.deepEqual(refund.risks.map((r) => r.tag), ['security', 'api'])
  assert.deepEqual(d.hunks[4].risks.map((r) => r.tag), ['migration'])
  assert.ok(d.text.includes('src/pay.ts#0 @@ -10,3 +10,5 @@ +2 −1 · charge [error, concurrency]'), d.text)
  assert.ok(!d.text.includes('SECRET'), 'skipped file contents never reach the digest')
})

test('digest: every basis is a changed line of its hunk, verbatim after trimming', () => {
  const d = prDigest(files)
  for (const h of d.hunks) {
    const lines = files.find((f) => f.path === h.path)!.hunks![h.index].lines.filter((l) => l.type !== 'ctx').map((l) => l.text.trim())
    for (const r of h.risks) assert.ok(lines.includes(r.basis), `${h.path}#${h.index} ${r.tag}: ${r.basis}`)
  }
})

test('test gap: changed functions with no matching test change; a changed sibling test covers its file', () => {
  const d = prDigest(files)
  assert.deepEqual(d.gaps, [
    { path: 'src/pay.ts', index: 0, symbol: 'charge' },
    { path: 'src/pay.ts', index: 1, symbol: 'refund' },
  ])
  assert.ok(d.text.includes('test gap: src/pay.ts#1 changed refund, no matching test change'))
  const covered = prDigest([...files, { path: 'test/billing.spec.ts', hunks: [{ header: '@@ -1 +1 @@', lines: [add('expect(await charge("1")).ok')] }] }])
  assert.deepEqual(covered.gaps.map((g) => g.symbol), ['refund'], 'a test hunk naming the symbol covers it')
})

test('digest: plain changes get no tags; the text stays under the cap and says how much was cut', () => {
  const plain = prDigest([{ path: 'README.md', hunks: [{ header: '@@ -1 +1 @@', lines: [del('Old'), add('New')] }] }])
  assert.deepEqual(plain.hunks[0].risks, [])
  assert.deepEqual(plain.gaps, [])
  const many: ReviewFile[] = Array.from({ length: 400 }, (_, i) => ({ path: `src/f${i}.md`, hunks: [{ header: '@@ -1 +1 @@', lines: [add('x')] }] }))
  const d = prDigest(many, 2000)
  assert.ok(d.text.length <= 2000, String(d.text.length))
  assert.ok(/… \d+ more lines$/.test(d.text), d.text.slice(-40))
  assert.equal(d.hunks.length, 400, 'structured hunks are not capped')
})
