import { assert, test } from 'orca/testing'
import type { Planned } from './engine'
import { guideFrame, isJumpKey, jumpHint } from './geometry'
import { setLocale } from '../i18n'

// These tests read the Korean catalog (design/copy-v1.md wording).
setLocale('ko')

const view = { x: 300, y: 50, w: 1000, h: 800 }
const g = (phase: Planned['phase'], extra: Partial<Planned> = {}): Planned => ({
  id: 'g', form: 'scroll-hint', target: { kind: 'lines', path: 'a.ts', side: 'new', line: 20, endLine: 28 }, arrive: 'highlight', text: '근거: a.ts:20', priority: 60, source: 'rule', screen: 1, batch: 1, phase, ...extra
})
// Nine lines of 21px.
const at = (y: number) => ({ x: 360, y, w: 900, h: 189 })

test('off screen: pinned at the edge toward the target with the distance and the words, Enter offered', () => {
  const r = guideFrame(g('hint'), at(1690), null, view)
  assert.equal(r.arrived, false)
  assert.equal(r.px, 880)
  assert.deepEqual(r.frame, { form: 'scroll-hint', rect: view, edge: 'bottom', text: '↓ 42줄 · 근거: a.ts:20', aside: jumpHint() })
  // The person scrolls: the distance counts down.
  assert.equal(guideFrame(g('hint'), at(1060), null, view).frame?.text, '↓ 12줄 · 근거: a.ts:20')
  // With the target's file in view the count is real file lines (wrapping and note rows do not inflate it).
  assert.equal(guideFrame(g('hint'), at(1690), null, view, 0, { from: 1, to: 12 }).frame?.text, '↓ 8줄 · 근거: a.ts:20')
  // A visible range that does not fit the direction (another side of a fold) falls back to pixels.
  assert.equal(guideFrame(g('hint'), at(1690), null, view, 0, { from: 345, to: 369 }).frame?.text, '↓ 42줄 · 근거: a.ts:20')
  assert.equal(guideFrame(g('hint', { target: { kind: 'lines', path: 'a.ts', side: 'new', line: 270, endLine: 272 } }), at(-500), null, view, 0, { from: 345, to: 369 }).frame?.text, '↑ 75줄 · 근거: a.ts:20')
  // Overshoot: the target went past the top, the arrow flips.
  const o = guideFrame(g('hint'), at(-160), null, view)
  assert.deepEqual([o.frame?.edge, o.frame?.text, o.px], ['top', '↑ 10줄 · 근거: a.ts:20', 210])
})

test('arrival: once the start is in view the frame is the arrival form on the target, then its words', () => {
  const r = guideFrame(g('hint'), at(600), null, view)
  assert.equal(r.arrived, true)
  assert.deepEqual(r.frame, { form: 'highlight', rect: at(600) })
  assert.deepEqual(guideFrame(g('arrive', { arrive: 'pointer' }), at(600), null, view).frame, { form: 'pointer', rect: at(600) })
  assert.deepEqual(guideFrame(g('say'), at(600), null, view).frame, { form: 'label', rect: at(600), text: '근거: a.ts:20' })
})

test('lazy target: not built yet, its file stands in for direction only (never arrived at), files away shown', () => {
  const section = { x: 300, y: 2400, w: 1000, h: 60 }
  const r = guideFrame(g('hint'), null, section, view, 2)
  assert.equal(r.arrived, false)
  assert.deepEqual([r.frame?.edge, r.frame?.text], ['bottom', '↓ 파일 2개 아래 · 근거: a.ts:20'])
  // Its section scrolled into view but the editor is not there yet: still a hint, not an arrival.
  assert.equal(guideFrame(g('hint'), null, { ...section, y: 400 }, view, 0).arrived, false)
  // Nothing at all to aim at: nothing to show.
  assert.deepEqual(guideFrame(g('hint'), null, null, view), { frame: null, arrived: false, px: null })
  // Once built, it arrives like any other.
  assert.equal(guideFrame(g('hint'), at(500), section, view).arrived, true)
})

test('Enter jumps; with a modifier or while composing Korean it does not', () => {
  const k = { key: 'Enter', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false }
  assert.equal(isJumpKey(k), true)
  assert.equal(isJumpKey({ ...k, metaKey: true }), false)
  assert.equal(isJumpKey({ ...k, shiftKey: true }), false)
  assert.equal(isJumpKey({ ...k, isComposing: true }), false)
  assert.equal(isJumpKey({ ...k, key: 'e' }), false)
})
