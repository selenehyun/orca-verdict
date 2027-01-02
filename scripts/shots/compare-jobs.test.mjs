import assert from 'node:assert/strict'
import test from 'node:test'
import { jobs, report, units } from './compare-jobs.mjs'

const text = '9 W=900 node scripts/shots/real.mjs off sample unified a\n5 node scripts/shots/real.mjs off sample unified b\n4 node scripts/other.mjs b'

test('each scene is played once at each size in each run, and the base with itself only when asked', () => {
  const key = (u) => `${u.of} ${u.run} ${/THEME=(\S+) W=(\S+)/.exec(u.command).slice(1).join('-')} ${u.command.at(-1)}`
  assert.deepEqual(units(text, { scenes: 'a$', runs: 2 }).all.map(key), [
    'head 1 dark-900 a', 'head 1 dark-1400 a', 'head 1 light-1400 a', 'head 1 dark-320 a', 'head 1 light-320 a',
    'head 2 dark-900 a', 'head 2 dark-1400 a', 'head 2 light-1400 a', 'head 2 dark-320 a', 'head 2 light-320 a'
  ])
  // Its own size is one of the four others.
  assert.deepEqual(units(text, { scenes: 'b$', runs: 1, baseToo: true }).all.map(key), [
    'head 1 dark-1400 b', 'head 1 light-1400 b', 'head 1 dark-320 b', 'head 1 light-320 b',
    'base 1 dark-1400 b', 'base 1 light-1400 b', 'base 1 dark-320 b', 'base 1 light-320 b'
  ])
})

test('each requested pattern must have a recording, and mixed matches name the scenes left out', () => {
  const scenes = '9@ node scripts/shots/real.mjs off sample unified finish-command\n5 node scripts/shots/real.mjs off sample unified refresh-pinned worker'
  assert.throws(() => units(scenes, { scenes: 'finish-command$,refresh-pinned worker$', runs: 1 }), /same-screen can record matches: refresh-pinned worker\$/)
  const { all, skipped } = units(scenes, { scenes: 'finish-command|refresh-pinned', runs: 1 })
  assert.deepEqual(skipped, ['node scripts/shots/real.mjs off sample unified refresh-pinned worker'])
  assert.equal(all.length, 4)
  const results = all.map((play) => ({ ...play, is: 'same', bad: false, records: 1, different: [], skipped: [] }))
  assert.match(report(all, results, [], skipped).text, /cannot record these scenes:\n\n- `node scripts\/shots\/real\.mjs off sample unified refresh-pinned worker`/)
})

test('the report names what differs beside the base itself, and fails for a difference or a play that is missing', () => {
  const command = 'THEME=dark W=320 node scripts/shots/real.mjs off sample unified a'
  const all = [{ of: 'head', run: 1, command }, { of: 'base', run: 1, command }]
  const result = (of, more) => ({ of, run: 1, command, is: 'same', bad: false, records: 7, different: [], skipped: [], ...more })
  const skipped = [{ name: 'picture after key j', where: '3 pixels, x 1-2, y 3-4' }]
  assert.equal(report(all, [result('head'), result('base')]).ok, true)
  const same = report(all, [result('head', { skipped }), result('base', { skipped })])
  assert.equal(same.ok, true)
  assert.match(same.text, /dark 320 \| picture after key j \| not compared 3 pixels, x 1-2, y 3-4 \| not compared 3 pixels, x 1-2, y 3-4 \|/)
  const bad = report(all, [result('head', { is: 'DIFFERENT', bad: true, different: skipped }), result('base')])
  assert.equal(bad.ok, false)
  assert.match(bad.text, /picture after key j \| \*\*different\*\* 3 pixels, x 1-2, y 3-4 \| – \|/)
  const lost = report(all, [result('head')])
  assert.equal(lost.ok, false)
  assert.match(lost.text, /NOT PLAYED/)
})

test('a few comparisons share one job, and many leave room for a full check', () => {
  assert.equal(jobs(Array(5).fill({})), 2)
  assert.equal(jobs(Array(700).fill({})), 6)
})
