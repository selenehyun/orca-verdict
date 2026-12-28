import { assert, test } from 'orca/testing'
import { orderFindings, progress } from './decisions'
import { parseReview, type Review } from './format'
import { bulkIds, panelModel } from './panel-model'
import { levelOf, scaleOf } from './format'
import { setLocale } from './i18n'

// These tests read the Korean catalog (design/copy-v1.md wording).
setLocale('ko')

const finding = (id: string, severity: string, line = 1) => ({ id, file: 'a.ts', line, severity, title: id, message: 'm' })
const review = (findings: ReturnType<typeof finding>[], scale?: unknown): Review => {
  const r = parseReview(JSON.stringify({ title: 't', repo: { base: 'main', head: 'HEAD' }, files: [{ path: 'a.ts' }], findings, ...(scale ? { scale } : {}) }))
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.review
}
const ids = (r: Review) => orderFindings(r).map((f) => f.id)

test('an explicit scale sets order, labels, tone and the batch group', () => {
  const r = review([finding('c', 'could'), finding('m', 'must'), finding('s', 'should')], [
    { id: 'must', label: '꼭', rank: 0, tone: 'critical' },
    { id: 'should', label: '권장', rank: 1, tone: 'caution' },
    { id: 'could', label: '선택', rank: 2, tone: 'minor', batch: true }
  ])
  assert.deepEqual(ids(r), ['m', 's', 'c'])
  assert.equal(levelOf(r, 'should').label, '권장')
  const m = panelModel(r)
  assert.deepEqual(m.first.map((s) => s.level.label), ['꼭', '권장'])
  assert.deepEqual(m.batch.map((s) => s.sev), ['could'])
  assert.deepEqual(m.batch.flatMap((section) => bulkIds(section)), ['c'])
  assert.equal(progress(r).text, '판정 0/3 · 꼭 1개 남음')
})

test('no scale: Claude code-review words are inferred (important first, nit and pre_existing batched)', () => {
  const r = review([finding('p', 'pre_existing'), finding('n', 'nit'), finding('i', 'important')])
  assert.deepEqual(scaleOf(r).map((l) => [l.id, l.tone, !!l.batch]), [['important', 'critical', false], ['nit', 'minor', true], ['pre_existing', 'info', true]])
  assert.deepEqual(ids(r), ['i', 'n', 'p'])
  assert.equal(progress(r).text, '판정 0/3 · important 1개 남음')
})

test('unknown words keep their text, go neutral, after known ones in order of first use', () => {
  const r = review([finding('z', 'zebra'), finding('n', 'nit'), finding('a', 'aardvark'), finding('b', 'blocking')])
  assert.deepEqual(scaleOf(r).map((l) => [l.label, l.tone]), [['blocking', 'critical'], ['nit', 'minor'], ['zebra', 'neutral'], ['aardvark', 'neutral']])
  assert.deepEqual(panelModel(r).first.map((s) => s.sev), ['blocking', 'zebra', 'aardvark'])
})

test('a single level: one section, and no "남음" count when it is not critical', () => {
  const r = review([finding('a', 'issue'), finding('b', 'issue', 2)], [{ id: 'issue', label: '지적', rank: 0, tone: 'caution' }])
  const m = panelModel(r)
  assert.equal(m.first.length, 1)
  assert.equal(m.batch.length, 0)
  assert.equal(progress(r).text, '판정 0/2')
})

test('P0..P3 infer to critical, caution, minor, info (P3 batched)', () => {
  const r = review(['P3', 'P1', 'P0', 'P2'].map((p, i) => finding(p, p, i + 1)))
  assert.deepEqual(scaleOf(r).map((l) => [l.id, l.tone, !!l.batch]), [['P0', 'critical', false], ['P1', 'caution', false], ['P2', 'minor', false], ['P3', 'info', true]])
})

test('a bad scale is refused field by field', () => {
  const r = parseReview(JSON.stringify({ title: 't', repo: { base: 'main', head: 'HEAD' }, files: [{ path: 'a.ts' }], findings: [finding('a', 'x')], scale: [{ id: 'x', rank: 'high', tone: 'info' }, { id: 'y', rank: 1, tone: 'red' }, { id: 'z', rank: 2, tone: 'info' }, { id: 'z', rank: 3, tone: 'info' }] }))
  assert.ok(!r.ok)
  const text = r.ok ? '' : r.errors.join('\n')
  for (const part of ['scale[0].rank', 'scale[1].tone', 'scale[3].id']) assert.ok(text.includes(part), `${part} in:\n${text}`)
})
