// The switches over what the cursor does: off, nothing of that one shows and nothing is asked for it; the others are as before.
import { assert, test } from 'orca/testing'
import { setLocale } from '../i18n'
import { type Cue, type Feature, type AnchorRef } from './cue'
import { COALESCE_MS, CueEngine } from './engine'
import { instantFor, type Selected } from './interact'
import { type CursorEvent, featureOf, rulesFor, type RuleContext } from './screen'

setLocale('ko')

const target: AnchorRef = { kind: 'lines', path: 'src/a.ts', side: 'new', line: 2, endLine: 2 }
const ctx: RuleContext = { level: 'active', finding: { id: 'f1', file: 'src/a.ts', line: 2 }, hunk: { key: 'h', target, summary: '재시도를 5번으로 늘려요' }, walk: { path: 'src/a.ts', side: 'new', line: 2, note: '여기서 다시 불러요', at: 0, total: 2 } }
const plays = (cues: Cue[], off: Feature[], source: 'rule' | 'walk' | 'director' = 'rule') => {
  let t = 1_000_000
  const e = new CueEngine(() => t, 'active')
  e.setOff(new Set(off))
  e.offer(cues, source)
  t += COALESCE_MS
  return e.update().cue?.form
}
const decision = (remaining: number, decided: number): CursorEvent => ({ kind: 'decision', id: 'f1', state: 'accepted', decided, remaining })

test('each switch stops the cues of its own events and no other', () => {
  const events: [Feature, CursorEvent, Cue['form']][] = [
    ['evidence', { kind: 'finding-focused', id: 'f1' }, 'highlight'],
    ['evidence', { kind: 'evidence-offscreen', edge: 'top' }, 'scroll-hint'],
    ['evidence', { kind: 'dwell', seconds: 8 }, 'highlight'],
    ['evidence', { kind: 'dwell', seconds: 20 }, 'pointer'],
    ['summary', { kind: 'hunk-dwell', path: 'src/a.ts', hunk: 0, seconds: 8 }, 'label'],
    ['next', { kind: 'rest', target: 'btn.accept' }, 'label'],
    ['next', decision(2, 1), 'pointer'],
    ['next', decision(3, 3), 'label'],
    ['next', decision(0, 5), 'pointer']
  ]
  for (const [feature, e, form] of events) {
    const others = (['drag', 'names', 'answers', 'evidence', 'summary', 'next'] as const).filter((f) => f !== feature)
    assert.equal(plays(rulesFor(e, ctx), []), form, `${e.kind}: all on`)
    assert.equal(plays(rulesFor(e, ctx), [...others]), form, `${e.kind}: the others off`)
    assert.equal(plays(rulesFor(e, ctx), [feature]), undefined, `${e.kind}: ${feature} off`)
  }
})

test('what the model is asked about has the switch of what it is for; the walkthrough has none', () => {
  const sel: Selected = { how: 'drag', text: 'retries', where: 'code', path: 'src/a.ts', side: 'new', line: 2 }
  assert.equal(featureOf({ kind: 'select', sel }), 'drag')
  assert.equal(featureOf({ kind: 'hunk-dwell', path: 'src/a.ts', hunk: 0, seconds: 8 }), 'summary')
  assert.equal(featureOf({ kind: 'rest', target: 'L2', at: { path: 'src/a.ts', side: 'new', line: 2 } }), 'summary')
  const step: CursorEvent = { kind: 'walk-step', findingId: 'f1', at: 0, total: 2 }
  assert.equal(plays(rulesFor(step, ctx), ['drag', 'names', 'answers', 'evidence', 'summary', 'next'], 'walk'), 'pointer')
})

test('names off: no uses, no definition, no value before and after', () => {
  const files = [{ path: 'src/a.ts', hunks: [{ header: '@@ -1,2 +1,2 @@', lines: [
    { type: 'ctx' as const, oldNo: 1, newNo: 1, text: 'const retries = read()' },
    { type: 'del' as const, oldNo: 2, text: 'call(retries, 3)' },
    { type: 'add' as const, newNo: 2, text: 'call(retries, 5)' }
  ] }] }]
  const pick = (text: string, off: Feature[]) => {
    const r = instantFor({ how: 'double', text, where: 'code', path: 'src/a.ts', side: 'new', line: 2, endLine: 2 }, { level: 'active', files, findings: [], off: new Set(off) })
    return [r.occurrences.length, r.cues.map((c) => c.text)]
  }
  assert.deepEqual(pick('retries', ['drag']), [2, ['사용처 2곳 · 정의로 이동']])
  assert.deepEqual(pick('5', ['drag']), [0, ['변경 전 3 → 변경 후 5']])
  assert.deepEqual(pick('retries', ['names']), [0, []])
  assert.deepEqual(pick('5', ['names']), [0, []])
})

test('turned off, what is on screen goes now, also a walkthrough-sourced one and one that waits', () => {
  let t = 1_000_000
  const e = new CueEngine(() => t, 'active')
  const cue = (id: string, feature: Feature): Cue => ({ id, form: 'label', target, text: id, durationMs: 5000, priority: 40, feature })
  e.offer([cue('waiting for an answer', 'answers')], 'walk')
  e.offer([cue('summary', 'summary')], 'director')
  t += COALESCE_MS
  assert.equal(e.update().cue?.id, 'waiting for an answer')
  e.setOff(new Set<Feature>(['answers', 'summary']))
  assert.equal(e.update().cue, null)
  assert.equal(e.waiting, false)
  e.setOff(new Set())
  e.offer([cue('again', 'summary')], 'director')
  t += 60_000
  assert.equal(e.update().cue?.id, 'again')
})
