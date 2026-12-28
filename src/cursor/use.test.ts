import { assert, test } from 'orca/testing'
import type { Planned } from './engine'
import { addUse, asUse, kindOf, passedBy, tells, useOf, type Use, type Used } from './use'

const cue = (c: Partial<Planned>) => ({ id: 'x', form: 'label', target: { kind: 'element', id: 'card' }, priority: 1, source: 'rule', feature: 'summary', batch: 1, screen: 1, ...c }) as Planned
const NOON = new Date(2026, 11, 27, 12)

test('usage record: 30 days stay, the day before them goes', () => {
  const use: Use = { v: 1, days: { '2026-11-27': { drag: [9, 0, 0, 0, 0] }, '2026-11-28': { drag: [1, 0, 0, 0, 0] } } }
  assert.deepEqual(addUse(use, [{ kind: 'drag', outcome: 'shown' }], NOON), {
    v: 1, days: { '2026-11-28': { drag: [1, 0, 0, 0, 0] }, '2026-12-27': { drag: [1, 0, 0, 0, 0] } }
  })
})

test('usage record: a kind, an outcome or a text that is not one of its own never gets in', () => {
  const events = [
    { kind: 'src/pay.ts', outcome: 'shown' }, { kind: 'constructor', outcome: 'shown' }, { kind: 'drag', outcome: 'secret' },
    { kind: 'evidence.mark', outcome: 'followed', ms: 5 }, // no one can tell that
    { kind: 'names', outcome: 'followed', ms: 'secret', text: 'secret' }, { kind: 'names', outcome: 'followed', ms: 1e9 }
  ] as unknown as Used[]
  assert.deepEqual(addUse(asUse(null), events, NOON).days, { '2026-12-27': { names: [0, 2, 0, 0, 60_000] } })
})

test('selection answers count by the agent that answered without changing cue totals', () => {
  const kept = addUse(asUse(null), [{ kind: 'drag', outcome: 'shown' }, { agentId: 'codex' }, { agentId: 'claude' }, { agentId: 'codex' }], NOON)
  assert.deepEqual(kept.selectionAnswers, { '2026-12-27': { claude: 1, codex: 2 } })
  assert.deepEqual(kept.days['2026-12-27'].drag, [1, 0, 0, 0, 0])
  assert.equal(addUse(kept, [], new Date(2027, 0, 26, 12)).selectionAnswers, undefined)
})

test('usage record: a mark and the guide it turns into count apart; what the person started counts as nothing', () => {
  const evidence = { feature: 'evidence' } as const
  assert.equal(kindOf(cue({ ...evidence, form: 'highlight' })), 'evidence.mark')
  assert.equal(kindOf(cue({ ...evidence, form: 'scroll-hint' })), 'evidence.away')
  assert.equal(kindOf(cue({ ...evidence, target: { kind: 'element', id: 'btn.ask' } })), 'evidence.stuck')
  assert.equal(kindOf(cue({ kind: 'test-gap' })), 'summary.test-gap')
  assert.equal(kindOf(cue({ source: 'tutorial' })), undefined)
  assert.equal(kindOf(cue({ id: 'start-finding', feature: 'next' })), undefined)
})

test('usage record: a remark of a kind without a place here is not counted, and asking about it throws nothing', () => {
  const kind = kindOf(cue({ kind: 'compat' as never }))!
  assert.deepEqual([tells(kind, 'shown'), tells(kind, 'followed'), tells('constructor', 'closed')], [false, false, false])
})

test('usage record: scrolling away from a guide passes it by, Esc does not; a summary only when it went before it could be read', () => {
  const guide = cue({ feature: 'evidence', form: 'scroll-hint', phase: 'hint' })
  assert.equal(passedBy(guide, 'away', 5000), true)
  assert.equal(passedBy(guide, 'dismissed', 5000), false)
  const summary = cue({ text: 'Keeps the amount at zero or above after the discount' })
  assert.equal(passedBy(summary, 'input', 100), true)
  assert.equal(passedBy(summary, 'input', 60_000), false)
  assert.equal(passedBy(summary, 'done', 100), false)
})

test('usage record: a feature adds up its kinds and days, without the days that are over', () => {
  const use: Use = { v: 1, days: {
    '2026-11-27': { 'evidence.away': [100, 100, 0, 0, 100] },
    '2026-12-01': { 'evidence.away': [3, 1, 1, 0, 2400], 'evidence.mark': [5, 0, 0, 0, 0], drag: [7, 7, 0, 0, 7] },
    '2026-12-27': { 'evidence.away': [2, 1, 0, 1, 600] }
  } }
  assert.deepEqual(useOf(use, 'evidence', NOON), { counts: [10, 2, 1, 1, 3000], rest: 1, told: ['shown', 'followed', 'closed', 'passed'] })
  assert.deepEqual(useOf(use, 'names', NOON), { counts: [0, 0, 0, 0, 0], rest: 0, told: ['shown', 'followed'] })
})
