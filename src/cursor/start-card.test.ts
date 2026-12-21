import { assert, test } from 'orca/testing'
import { startRows, StartGate } from './pr-signals'

const paths = ['src/gh-model.ts', 'src/worker.ts', 'src/github.test.ts', 'README.md']

test('startRows keeps real files once, three at most, reasons cut to six words', () => {
  const rows = startRows(
    [
      { path: 'src/gh-model.ts', reason: '핵심 변경, 스레드 2' },
      { path: 'src/nope.ts', reason: 'not in the PR' },
      { path: 'src/gh-model.ts', reason: 'again' },
      { path: 'src/worker.ts', reason: 'one two three four five six seven' },
      { path: 'src/github.test.ts', reason: '  ' },
      { path: 'README.md', reason: 'fourth' }
    ],
    paths
  )
  assert.deepEqual(rows, [
    { path: 'src/gh-model.ts', reason: '핵심 변경, 스레드 2' },
    { path: 'src/worker.ts', reason: 'one two three four five six…' },
    { path: 'src/github.test.ts', reason: '' }
  ])
  assert.deepEqual(startRows(undefined, paths), [])
  // Model output: junk rows are skipped, not thrown on.
  assert.deepEqual(startRows([null, { path: 3 }] as never, paths), [])
})

test('gate: idle since open shows it at 45 s, quiet at 90 s, off never', () => {
  const g = new StartGate()
  assert.equal(g.event({ kind: 'idle', seconds: 45, since: 'open' }, 'quiet'), null)
  assert.equal(g.event({ kind: 'idle', seconds: 90, since: 'open' }, 'quiet'), 'show')
  assert.ok(g.shown)
  // Once per open.
  assert.equal(new StartGate().event({ kind: 'idle', seconds: 45, since: 'open' }, 'normal'), 'show')
  assert.equal(new StartGate().event({ kind: 'idle', seconds: 45, since: 'open' }, 'off'), null)
  // Idle after reading is thinking, not being lost.
  assert.equal(new StartGate().event({ kind: 'idle', seconds: 45, since: 'activity' }, 'normal'), null)
})

test('gate: a skim shows it only before anything was read', () => {
  const g = new StartGate()
  g.event({ kind: 'hunk-dwell', path: 'a', hunk: 0, seconds: 8 }, 'quiet')
  g.event({ kind: 'rest', target: 'btn.viewed' }, 'quiet')
  assert.equal(g.event({ kind: 'skim' }, 'quiet'), 'show')
  const r = new StartGate()
  r.event({ kind: 'rest', target: 'old:L12' }, 'quiet')
  assert.equal(r.event({ kind: 'skim' }, 'quiet'), null)
  const waited = new StartGate()
  waited.event({ kind: 'idle', seconds: 45, since: 'open' }, 'quiet')
  waited.event({ kind: 'rest', target: 'L12' }, 'quiet')
  assert.equal(waited.event({ kind: 'skim' }, 'normal'), null, 'nor for an idle from before the reading')
})

test('gate: a selection or a viewed file cancels it, and hides it when up', () => {
  const g = new StartGate()
  assert.equal(g.viewed(), null)
  assert.equal(g.event({ kind: 'skim' }, 'normal'), null)
  const s = new StartGate()
  s.event({ kind: 'skim' }, 'normal')
  const sel = { how: 'drag', text: 'x', where: 'code' } as never
  assert.equal(s.event({ kind: 'select', sel }, 'normal'), 'hide')
  assert.equal(s.event({ kind: 'idle', seconds: 45, since: 'open' }, 'normal'), null)
  const v = new StartGate()
  v.event({ kind: 'skim' }, 'normal')
  assert.equal(v.viewed(), 'hide')
  const c = new StartGate()
  c.close()
  assert.equal(c.event({ kind: 'skim' }, 'normal'), null)
})

test('gate: shown stays true only until it is closed', () => {
  const g = new StartGate()
  g.event({ kind: 'skim' }, 'normal')
  assert.ok(g.shown)
  g.viewed()
  assert.ok(!g.shown)
})

test('gate: due before there was an order, it shows when the order comes, unless the person began to read', () => {
  const due = () => {
    const g = new StartGate()
    assert.equal(g.ready('quiet'), false, 'not its moment yet')
    assert.equal(g.event({ kind: 'idle', seconds: 90, since: 'open' }, 'quiet'), 'show')
    g.wait()
    assert.ok(!g.shown)
    return g
  }
  const g = due()
  assert.equal(g.ready('off'), false)
  assert.equal(g.ready('quiet'), true)
  assert.ok(g.shown)
  assert.equal(g.ready('quiet'), false, 'once')
  const up = new StartGate()
  assert.equal(up.event({ kind: 'idle', seconds: 45, since: 'open' }, 'quiet'), null)
  assert.equal(up.event({ kind: 'idle', seconds: 90, since: 'open' }, 'normal'), 'show', 'turned up in between')
  // The level changed before the order came: its own bar counts, for what was already waited.
  const down = new StartGate()
  assert.equal(down.event({ kind: 'idle', seconds: 45, since: 'open' }, 'normal'), 'show')
  down.wait()
  assert.equal(down.ready('quiet'), false)
  assert.equal(down.event({ kind: 'idle', seconds: 90, since: 'open' }, 'quiet'), 'show')
  const later = new StartGate()
  assert.equal(later.event({ kind: 'idle', seconds: 45, since: 'open' }, 'quiet'), null)
  assert.equal(later.ready('normal'), true)
  const r = due()
  r.event({ kind: 'rest', target: 'L3' }, 'quiet')
  assert.equal(r.ready('quiet'), false)
  const v = due()
  v.viewed()
  assert.equal(v.ready('quiet'), false)
})

test('a finding can be suggested after reading, once the idle threshold for the level is met', () => {
  const g = new StartGate()
  g.event({ kind: 'select', sel: { how: 'copy', text: 'x', where: 'code' } }, 'quiet', true)
  assert.equal(g.event({ kind: 'idle', seconds: 45, since: 'activity' }, 'quiet', true), null)
  assert.equal(g.event({ kind: 'idle', seconds: 90, since: 'activity' }, 'quiet', true), 'show')
  g.close()
  assert.equal(g.event({ kind: 'idle', seconds: 90, since: 'activity' }, 'quiet', true), null)
})
