import { REVIEW_EXT } from './build.mjs'
import { randomUUID } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { reduce, roundState, submissionKey } from './decisions'
import { parseReview, serializeReview, type Review } from './format'
import {
  agentQuestionError,
  waitingForAgent,
  bulkIds,
  cleanFiles,
  groupTargets,
  listTitle,
  navOrder,
  panelModel,
  panelTurns,
  stepRow,
  turnOf,
  undecidedAfter
} from './panel-model'

const load = (name: string): Review => {
  const r = parseReview(readFileSync(new URL(`../examples/${name}`, import.meta.url), 'utf8'))
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.review
}
const at = '2026-12-17T10:00:00Z'
const decide = (r: Review, ids: string[]) => reduce(r, { type: 'accept', ids, at }).review

const delivered = (r: Review): Review => {
  const sent = reduce(r, { type: 'submit', at }).review
  return { ...sent, handoff: { at, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(sent), send: 'first' } }
}

test('sections: blocking and warning first, nit and info folded; handed-over findings stay in place; decided last', () => {
  const m = panelModel(delivered(load(`sample-30${REVIEW_EXT}`)))
  assert.deepEqual(m.counts, { open: 30, agent: 2, done: 0, total: 30, left: { blocking: 2, warning: 8, nit: 15, info: 5 } })
  assert.deepEqual(m.first.map((s) => [s.sev, s.open]), [['blocking', 2], ['warning', 8]])
  assert.deepEqual(m.batch.map((s) => [s.sev, s.open]), [['nit', 15], ['info', 5]]) // scale rank order: nit (3) before info (4)
  // w8 and i2 wait on the agent: no section of their own, they stay in their level.
  const ids = (s: { groups: { members: { id: string }[] }[] }) => s.groups.flatMap((g) => g.members.map((f) => f.id))
  assert.ok(ids(m.first[1]).includes('w8'))
  assert.ok(ids(m.batch[1]).includes('i2'))
  assert.equal(turnOf(m.first[1].groups.find((g) => g.lead.id === 'w1')!.lead), 'verify') // w1 has a fix and no decision
})

test('an answered finding goes to the top of its section; a waiting one keeps its place', () => {
  const r = load(`sample-30${REVIEW_EXT}`)
  const last = (s: { groups: { lead: { id: string } }[] }) => s.groups.at(-1)!.lead.id
  const before = panelModel(r).first[1]
  const tail = last(before)
  const answered = { ...r, findings: r.findings.map((f) => (f.id === tail ? { ...f, thread: [...f.thread, { id: 'a1', from: 'agent' as const, text: 'yes', at }] } : f)) }
  assert.equal(panelModel(answered).first[1].groups[0].lead.id, tail)
  const order = (x: Review) => panelModel(x).first[1].groups.map((g) => g.lead.id)
  const w8 = order(r).indexOf('w8')
  assert.ok(w8 > 0, 'w8 waits on the agent and is not moved')
})

test('a request answered on the spot keeps the finding mine; an open one waits on the agent', () => {
  const r = load(`sample-30${REVIEW_EXT}`)
  const f = r.findings.find((x) => x.id === 'b1')!
  const ask = { id: 'q1', kind: 'more' as const, at }
  assert.equal(turnOf({ ...f, explain: { steps: [], requests: [ask] } }), 'agent')
  assert.equal(turnOf({ ...f, explain: { steps: [], requests: [{ ...ask, answeredLive: at }] } }), 'todo')
})

test('deciding a finding moves it out; a fully decided severity is empty', () => {
  let r = load(`sample-30${REVIEW_EXT}`)
  r = decide(r, ['b1', 'b2', 'w2'])
  const m = panelModel(r)
  assert.equal(m.counts.open, 27)
  assert.equal(m.counts.done, 3)
  assert.deepEqual(m.first[0], { sev: 'blocking', level: { id: 'blocking', label: 'blocking', rank: 0, tone: 'critical' }, groups: [], open: 0, total: 2, decided: 2 })
  assert.equal(m.first[1].decided, 1)
  assert.deepEqual(m.decided.map((f) => f.id), ['b1', 'b2', 'w2'])
})

test('same title in one severity is one group; A/D take the whole group', () => {
  const m = panelModel(load(`sample-30${REVIEW_EXT}`))
  const leak = m.first[1].groups.find((g) => g.members.length > 1)!
  assert.deepEqual(leak.members.map((f) => f.id), ['w3', 'w5', 'w4']) // file order, then line
  assert.deepEqual(groupTargets(m, 'w5'), ['w3', 'w5', 'w4'])
  assert.deepEqual(groupTargets(m, 'b1'), ['b1'])
  assert.equal(m.first[1].groups.length, 6) // 8 warnings (w8 waits on the agent, in place), 3 of them one row
  // J/K go through every group lead, the batch levels (nit, info) last: nothing is hidden in a fold.
  assert.ok(!navOrder(m).includes('w5'))
  assert.equal(navOrder(m).length, 8 + 5 + 15)
  assert.deepEqual(navOrder(m).slice(0, 2), ['b1', 'b2'])
})

test('groupId groups first: different titles join, and a same-titled finding with another groupId stays apart', () => {
  const r = load(`sample-30${REVIEW_EXT}`)
  const ids = new Map([['w1', 'retry'], ['w2', 'retry'], ['w3', 'other']])
  const m = panelModel({ ...r, findings: r.findings.map((f) => (ids.has(f.id) ? { ...f, groupId: ids.get(f.id) } : f)) })
  const of = (id: string) => m.first[1].groups.find((g) => g.members.some((f) => f.id === id))!.members.map((f) => f.id).sort()
  assert.deepEqual(of('w1'), ['w1', 'w2'])
  assert.deepEqual(of('w3'), ['w3'], 'its title-mates w4/w5 have no groupId')
  assert.deepEqual(of('w5'), ['w4', 'w5'])
})

test('a batch level offers its remaining findings at once: every member of each row, not those waiting on the agent; one undo', () => {
  let r = delivered(load(`sample-30${REVIEW_EXT}`))
  const m = panelModel(r)
  const nit = m.batch.find((s) => s.sev === 'nit')!
  const info = m.batch.find((s) => s.sev === 'info')!
  assert.equal(bulkIds(nit).length, 15)
  assert.ok(!bulkIds(info, panelTurns(r)).includes('i2'), 'i2 waits on the agent')
  assert.equal(bulkIds(info, panelTurns(r)).length, 4)
  assert.deepEqual(bulkIds(m.first[0]), ['b1', 'b2'])
  const { review: after, undo } = reduce(r, { type: 'dismiss', ids: bulkIds(nit), reason: 'intended', at })
  assert.equal(bulkIds(panelModel(after).batch.find((s) => s.sev === 'nit')!).length, 0)
  r = reduce(after, { ...undo!, at }).review
  assert.equal(bulkIds(panelModel(r).batch.find((s) => s.sev === 'nit')!).length, 15, 'U puts all 15 back')
})

test('finding-free files: listed last in review order; seen means opened', () => {
  const r = load(`sample-30${REVIEW_EXT}`)
  const none = cleanFiles(r, [])
  assert.ok(none.total > 0 && none.seen === 0)
  assert.ok(none.files.every((f) => !r.findings.some((x) => x.file === f.path)))
  const one = cleanFiles(r, [none.files[0].path, r.findings[0].file])
  assert.deepEqual([one.seen, one.total], [1, none.total], 'a file with findings does not count')
})

test('shortTitle: shown in the list when present, title otherwise; old files still load', () => {
  const r = load(`sample-30${REVIEW_EXT}`)
  const b1 = r.findings.find((f) => f.id === 'b1')!
  assert.equal(listTitle(b1), 'POST 재시도에 멱등 키 없음')
  assert.equal(b1.title, 'POST is retried without an idempotency key')
  const old = load(`../src/fixtures/v3${REVIEW_EXT}`)
  assert.ok(old.findings.every((f) => f.shortTitle === undefined && listTitle(f) === f.title))
  // Round trip keeps it.
  const again = parseReview(serializeReview(r))
  assert.ok(again.ok && again.review.findings[0].shortTitle === r.findings[0].shortTitle)
  // A wrong type is an error, not dropped silently.
  const doc = JSON.parse(serializeReview(r))
  doc.findings[0].shortTitle = 3
  const bad = parseReview(JSON.stringify(doc))
  assert.ok(!bad.ok && bad.errors.includes('findings[0].shortTitle: expected a string'))
})

function reopenOld(r: Review, key: string): Review {
  const file = join(tmpdir(), `verdict-old-review-${randomUUID()}${REVIEW_EXT}`)
  try {
    writeFileSync(file, serializeReview({ ...r, handoff: { at, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key } }))
    const read = parseReview(readFileSync(file, 'utf8'))
    if (!read.ok) throw new Error(read.errors.join('\n'))
    return read.review
  } finally {
    rmSync(file, { force: true })
  }
}

test('an old delivered question waits in the header, row and count and is excluded from bulk decisions', () => {
  const r = load(`sample-30${REVIEW_EXT}`)
  const f = r.findings.find((x) => x.id === 'i2')!
  const human = { id: 'q', from: 'human' as const, text: 'Why?', at }
  const draft: Review = { ...r, status: 'submitted', findings: [{ ...f, thread: [human] }] }
  assert.equal(panelTurns(draft)(draft.findings[0]), 'todo')
  for (const version of ['v4', 'v3', 'v5', 'v6']) {
    const sent = reopenOld(draft, `${version};i2:open:ask@q`)
    const turn = panelTurns(sent)
    const model = panelModel(sent, turn)
    assert.deepEqual({
      header: roundState(sent),
      row: turn(sent.findings[0]),
      waiting: model.counts.agent,
      bulk: bulkIds(model.batch.find((s) => s.sev === 'info')!, turn)
    }, { header: { changed: 0, now: 'working' }, row: 'agent', waiting: 1, bulk: [] }, version)
  }
  const note = delivered({ ...draft, findings: [{ ...f, thread: [{ ...human, handoff: false }] }] })
  assert.equal(panelTurns(note)(note.findings[0]), 'todo')
})

test('old completed findings still finish with their stored status and fix', () => {
  const r = load(`sample-30${REVIEW_EXT}`)
  const f = r.findings.find((x) => x.id === 'i2')!
  const findings: Review['findings'] = [{
    ...f, thread: [], decision: { state: 'accepted', at, submitted: true }, fix: { hunks: [], noChange: 'Already right.' }
  }]
  for (const key of ['i2:accepted', 'v2;i2:accepted', 'v3;i2:accepted', 'v4;i2:accepted', 'v5;i2:accepted', 'v6;i2:accepted']) {
    for (const status of ['done', 'fixing'] as const) {
      assert.deepEqual(roundState(reopenOld({ ...r, status, findings }, key)), { changed: 0, now: 'done' }, `${key}, ${status}`)
    }
  }
  const replied: Review['findings'] = [{ ...findings[0], thread: [
    { id: 'q', from: 'human', at, text: 'Why?' },
    { id: 'a', from: 'agent', at: '2026-12-17T11:00:00Z', text: 'Already right.' }
  ] }]
  assert.deepEqual(roundState(reopenOld({ ...r, status: 'submitted', findings: replied }, 'v4;i2:accepted:ask@q')), { changed: 0, now: 'done' })
})

test('focus and J/K follow the rows as drawn: by action in a v4 review, from a decided finding, and only among the rows shown', () => {
  const f = (id: string, over: object) => ({ id, file: 'a.ts', line: 1, title: id, message: 'm', severity: 'warning', thread: [], kind: 'introduced', basis: { kind: 'scenario', quote: 'x' }, reach: 'reachable', ...over })
  // Drawn: to fix (fix, fix2), then notes (note). By severity alone the note would come before fix2.
  const r = { version: 4, title: 'T', files: [{ path: 'a.ts' }], findings: [f('fix', { suggestion: 's' }), f('note', { kind: 'improvement' }), f('fix2', { severity: 'nit', suggestion: 's' })] } as unknown as Review
  assert.deepEqual(undecidedAfter(panelModel(r), 'fix').map((x) => x.id), ['fix2', 'note', 'fix'])
  assert.equal(stepRow(panelModel(r), 'fix', 1), 'fix2')
  const some = decide(r, ['fix'])
  assert.equal(stepRow(panelModel(some), 'fix', 1), 'fix2', 'J from a decided finding: the first row')
  assert.equal(stepRow(panelModel(some), 'fix', -1), 'note', 'K from a decided finding: the last row')
  const all = decide(r, ['fix', 'note', 'fix2'])
  assert.deepEqual(undecidedAfter(panelModel(all), 'fix'), [])
  assert.equal(stepRow(panelModel(all), 'fix', 1), 'note', 'all decided: through the decided rows')
})

test('the panel waits on a question after delivery and ignores inline answers to other requests', () => {
  const f = load(`sample-30${REVIEW_EXT}`).findings[0]
  const question = { id: 'q', from: 'human' as const, text: 'Why?', at: '2026-12-17T10:00:00Z', handoff: true }
  const inline = { id: 'a', from: 'agent' as const, text: 'Two callers.', at: '2026-12-17T11:00:00Z', requestId: 'inline' }
  const draft = { ...load(`sample-30${REVIEW_EXT}`), status: 'submitted' as const, findings: [{ ...f, thread: [question, inline] }] }
  assert.equal(panelModel(draft).counts.agent, 0)
  const sent = delivered(draft)
  assert.equal(panelModel(sent).counts.agent, 1)
  const dismissed = reduce(draft, { type: 'dismiss', ids: [f.id], reason: 'intended', at }).review
  assert.equal(panelTurns(dismissed)(dismissed.findings[0]), 'draft')
  const done = delivered(dismissed)
  assert.equal(panelTurns(done)(done.findings[0]), 'agent')
  assert.equal(panelModel(done).counts.agent, 1, 'a decided finding still waits on its unanswered question')
})

test('an old finding question keeps waiting until its saved answer or error', () => {
  const question = { id: 'q', kind: 'question' as const, at: '2020-01-01T00:00:00Z', agent: true as const }
  assert.equal(waitingForAgent(question), true)
  assert.equal(waitingForAgent({ ...question, answeredAt: '2020-01-01T01:00:00Z' }), false)
  assert.equal(agentQuestionError({ ...question, error: '\u2063i18n:live.unfinished{"s":45}' }), '\u2063i18n:live.unfinished{"s":45}')
})

test('a finding question that no session got ends after a minute', () => {
  const question = { id: 'q', kind: 'question' as const, at: new Date(Date.now() - 61_000).toISOString() }
  assert.equal(agentQuestionError(question), '\u2063i18n:live.timeout{"s":60}')
  assert.equal(waitingForAgent(question), false)
  assert.equal(waitingForAgent({ ...question, at: new Date(Date.now() - 30_000).toISOString() }), true)
})
