import { assert, test } from 'orca/testing'
import { CueEngine } from './engine'
import { replay } from './replay'

test('the traced PR 5108 session: one deliberate cue at a time, none gone in under a second', () => {
  for (const level of ['quiet', 'normal', 'active'] as const) {
    const m = replay((now, lv) => new CueEngine(now, lv), true, level)
    assert.equal(m.shortUnasked, 0, `${level}: ${JSON.stringify(m)}`)
    assert.ok(m.burstSeconds <= 1, `${level}: ${JSON.stringify(m)}`)
  }
  const quiet = replay((now, lv) => new CueEngine(now, lv), true, 'quiet')
  const active = replay((now, lv) => new CueEngine(now, lv), true, 'active')
  assert.ok(quiet.moves <= active.moves, 'quiet moves no more than active')
})
