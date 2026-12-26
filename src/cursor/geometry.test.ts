import { assert, test } from 'orca/testing'
import { distanceText, labelBox, LABEL_H, LABEL_MAX_W, overlaps, placeBeside, placeClear, distanceTo, edgeOf, followStep, reached, towards, isSettled, linesRect, placeLabel, shapeFor, SPRING, stepSpring, type SpringState } from './geometry'
import { setLocale } from '../i18n'

// These tests read the Korean catalog (design/copy-v1.md wording).
setLocale('ko')

const view = { x: 0, y: 0, w: 1600, h: 1000 }

test('code lines: editor box + scrolled tops, from the text column to the right edge', () => {
  // Lines 40-42 of an editor at (300, 120), 19px lines, the editor scrolled so line 40's top is 57.
  assert.deepEqual(linesRect({ x: 300, y: 120, w: 900, h: 2000 }, 57, 95, 19, 62), { x: 362, y: 177, w: 830, h: 57 })
  // One line.
  assert.deepEqual(linesRect({ x: 0, y: 0, w: 500, h: 100 }, 20, 20, 18, 50), { x: 50, y: 20, w: 442, h: 18 })
})

test('off screen means entirely above or below the viewport', () => {
  const v = { x: 0, y: 100, w: 800, h: 600 }
  assert.equal(edgeOf({ x: 0, y: 40, w: 10, h: 60 }, v), 'top')
  assert.equal(edgeOf({ x: 0, y: 41, w: 10, h: 60 }, v), null)
  assert.equal(edgeOf({ x: 0, y: 700, w: 10, h: 20 }, v), 'bottom')
  assert.equal(edgeOf({ x: 0, y: 699, w: 10, h: 20 }, v), null)
})

test('a label sits above its target with its sharp corner on the point, below when there is no room, flipped at the right edge', () => {
  assert.deepEqual(placeLabel({ x: 400, y: 300, w: 200, h: 30 }, 240, view), { x: 424, y: 262, flip: false })
  assert.deepEqual(placeLabel({ x: 400, y: 10, w: 200, h: 30 }, 240, view), { x: 424, y: 48, flip: false })
  assert.deepEqual(placeLabel({ x: 1500, y: 300, w: 80, h: 30 }, 240, view), { x: 1284, y: 262, flip: true })
  const l = shapeFor('label', { x: 1500, y: 300, w: 80, h: 30 }, view, { labelWidth: 240 })
  assert.deepEqual([l.r1, l.r2, l.h], [15, 3, 30])
})

test('every form is the same eight values', () => {
  const t = { x: 100, y: 200, w: 300, h: 40 }
  assert.deepEqual(shapeFor('pointer', t, view), { x: 140, y: 234, w: 18, h: 18, r1: 3, r2: 9, r3: 9, r4: 9, fill: 1, op: 1 })
  assert.deepEqual(shapeFor('ring', t, view), { x: 94, y: 194, w: 312, h: 52, r1: 10, r2: 10, r3: 10, r4: 10, fill: 0, op: 1 })
  assert.deepEqual(shapeFor('highlight', t, view), { x: 98, y: 201, w: 6, h: 38, r1: 3, r2: 3, r3: 3, r4: 3, fill: 0.35, op: 1 })
  assert.deepEqual(shapeFor('idle', t, view), { x: 82, y: 210, w: 10, h: 10, r1: 5, r2: 5, r3: 5, r4: 5, fill: 0.75, op: 1 })
  assert.deepEqual(shapeFor('scroll-hint', t, { x: 0, y: 50, w: 1000, h: 800 }, { edge: 'top' }).y, 60)
  assert.deepEqual(shapeFor('scroll-hint', t, { x: 0, y: 50, w: 1000, h: 800 }, { edge: 'bottom' }).y, 792)
})

test('springs: position settles fast without overshoot, shape overshoots a little and settles later', () => {
  const run = (p: { k: number; c: number }) => {
    const s: SpringState = { v: 0, vel: 0, t: 100 }
    let max = 0
    let ms = 0
    while (!isSettled(s) && ms < 3000) {
      stepSpring(s, p, 1 / 120)
      max = Math.max(max, s.v)
      ms += 1000 / 120
    }
    return { max, ms }
  }
  const pos = run(SPRING.position)
  const shape = run(SPRING.shape)
  assert.ok(pos.max < 101, `position overshoot ${pos.max}`)
  assert.ok(shape.max > 104 && shape.max < 109, `shape overshoot ${shape.max}`)
  assert.ok(pos.ms < shape.ms, `${pos.ms} < ${shape.ms}`)
  assert.ok(shape.ms < 1500)
})

test('springs: with slow frames the cursor arrives in the same time', () => {
  for (const ms of [50, 100]) {
    const s: SpringState = { v: 0, vel: 0, t: 400 }
    for (let at = 0; at < 300; at += ms) stepSpring(s, SPRING.position, ms / 1000)
    assert.ok(Math.abs(s.v - 400) < 10, `${ms} ms frames: at ${s.v} after 300 ms`)
  }
})

test('distance to a box edge, zero inside', () => {
  const r = { x: 100, y: 100, w: 20, h: 20 }
  assert.equal(distanceTo(110, 110, r), 0)
  assert.equal(distanceTo(150, 110, r), 30)
  assert.equal(distanceTo(80, 80, r), Math.hypot(20, 20))
})

test('a guide: reached once the target\'s start shows, otherwise which way and how far', () => {
  const v = { x: 0, y: 100, w: 800, h: 600 }
  assert.equal(reached({ x: 0, y: 650, w: 10, h: 80 }, v), true) // start in, 40px showing
  assert.equal(reached({ x: 0, y: 690, w: 10, h: 80 }, v), false) // a sliver at the bottom edge
  assert.equal(reached({ x: 0, y: 90, w: 10, h: 80 }, v), false) // start scrolled past the top
  assert.deepEqual(towards({ x: 0, y: 1500, w: 10, h: 80 }, v), { edge: 'bottom', px: 840 })
  // Overshoot: the same target now above the view points up.
  assert.deepEqual(towards({ x: 0, y: -300, w: 10, h: 80 }, v), { edge: 'top', px: 400 })
  assert.equal(distanceText('bottom', 840, 21), '↓ 40줄')
  assert.equal(distanceText('top', 5, 21), '↑ 1줄')
  assert.equal(distanceText('bottom', 3000, 21, 2), '↓ 파일 2개 아래')
  assert.equal(distanceText('top', 3000, 21, 1), '↑ 파일 1개 위')
})

test('a guide with words is a pill pinned at the edge, inside the view', () => {
  const v = { x: 300, y: 50, w: 1000, h: 800 }
  const b = shapeFor('scroll-hint', v, v, { edge: 'bottom', labelWidth: 320 })
  assert.deepEqual([b.x, b.y, b.w, b.h], [640, 806, 320, 30])
  assert.equal(shapeFor('scroll-hint', v, v, { edge: 'top', labelWidth: 5000 }).w, 976)
})

test('follow on layout: a moved target shifts the cue along; only a new form, size or words places it again', () => {
  const was = { form: 'highlight' as const, rect: { x: 10, y: 200, w: 600, h: 40 } }
  assert.equal(followStep(was, { ...was, rect: { ...was.rect, y: -340 } }), 'shift') // scrolled
  assert.equal(followStep(was, { ...was, rect: { ...was.rect, x: 11, w: 600.5 } }), 'shift') // sub-pixel layout
  assert.equal(followStep(was, { ...was, rect: { ...was.rect, h: 60 } }), 'present') // wrapped to more lines
  assert.equal(followStep(was, { ...was, form: 'label' }), 'present') // a guide arrived
  assert.equal(followStep({ ...was, text: '아래로 12줄' }, { ...was, text: '아래로 3줄' }), 'present')
})

// The shots' layouts (css px): a 19px line selected between a deleted line above and a card right
// below; the offer goes first, the label after it; neither may cover the code, a card or a row.
test('beside: the offer and the label sit after the line end, clear of the code, the card and each other', () => {
  const view = { x: 340, y: 45, w: 840, h: 665 }
  const line = 19
  const text = { x: 445, y: 331, w: 80, h: line } // `retries: 5,`
  const near = { x: 445, y: 312, w: 125, h: line } // the removed `timeout: '10s',` right above, longer than it
  const card = { x: 445, y: 357, w: 730, h: 235 } // the card opens right under the line
  const header = { x: 463, y: 370, w: 400, h: 24 }
  const offer = placeBeside({ text, line, avoid: [near, card, header] }, 126, 22, view)
  const offerBox = { ...offer, w: 126, h: 22 }
  for (const r of [near, card, header]) assert.ok(!overlaps(offerBox, r), `offer ${JSON.stringify(offerBox)} hits ${JSON.stringify(r)}`)
  assert.ok(offer.x >= text.x + text.w, 'offer after the line end')
  const label = shapeFor('label', text, view, { labelWidth: 110, beside: { text, line, avoid: [near, card, header, offerBox] } })
  const labelBox = { x: label.x, y: label.y, w: label.w, h: label.h }
  for (const r of [near, card, header, offerBox]) assert.ok(!overlaps(labelBox, r), `label ${JSON.stringify(labelBox)} hits ${JSON.stringify(r)}`)
  assert.ok(label.y < text.y + line && label.y + label.h > text.y, 'the label shares the selected line')
})

test('beside: a finding row right under the selected line pushes the offer up, still on the line', () => {
  const view = { x: 340, y: 45, w: 840, h: 665 }
  const text = { x: 445, y: 433, w: 470, h: 19 }
  const near = { x: 445, y: 414, w: 300, h: 19 }
  const row = { x: 445, y: 459, w: 730, h: 26 }
  const p = placeBeside({ text, line: 19, avoid: [near, row] }, 126, 22, view)
  assert.ok(!overlaps({ ...p, w: 126, h: 22 }, row))
  assert.ok(!overlaps({ ...p, w: 126, h: 22 }, near))
  assert.ok(p.y < 452 && p.y + 22 > 433, 'still beside the selected line')
})

test('beside: a line too long for the view goes above the code at the right edge, never on it', () => {
  const view = { x: 0, y: 0, w: 800, h: 600 }
  const text = { x: 100, y: 300, w: 650, h: 19 }
  const above = { x: 100, y: 281, w: 300, h: 19 }
  const below = { x: 100, y: 319, w: 650, h: 19 }
  const p = placeBeside({ text, line: 19, avoid: [above, below] }, 126, 22, view)
  for (const r of [text, above, below]) assert.ok(!overlaps({ ...p, w: 126, h: 22 }, r))
  assert.ok(p.y + 22 <= text.y, 'above the selected line')
})

test('beside: with nothing clear of everything, still off its own lines on the side with room, also in a pane it fills', () => {
  const view = { x: 248, y: 349, w: 444, h: 195 }
  const text = { x: 300, y: 353, w: 380, h: 40 } // no room above, 151 px below
  const code = { x: 300, y: 349, w: 380, h: 195 } // the other lines on screen
  assert.deepEqual(placeBeside({ text, line: 20, avoid: [code] }, 420, 140, view, 8), { x: 260, y: 397 })
  assert.deepEqual(placeBeside({ text, line: 20, avoid: [code] }, 444, 140, view, 8), { x: 248, y: 397 })
})

test('placeClear: no clear spot falls back to the first one, pulled into the view', () => {
  assert.deepEqual(placeClear([{ x: 790, y: 10 }], 50, 20, { x: 0, y: 0, w: 800, h: 600 }, [{ x: 0, y: 0, w: 800, h: 600 }]), { x: 750, y: 10 })
})

test('beside: a label taller than the line slides past a longer removed line above, staying on the row (the ask open, no offer)', () => {
  const view = { x: 340, y: 45, w: 900, h: 665 }
  const text = { x: 470, y: 351, w: 102, h: 20 } // `retries: 5,`
  const above = { x: 470, y: 331, w: 133, h: 20 } // removed `timeout: '10s',`
  const card = { x: 470, y: 379, w: 771, h: 320 }
  const label = shapeFor('label', text, view, { labelWidth: 116, beside: { text, line: 20, avoid: [above, card] } })
  const box = { x: label.x, y: label.y, w: label.w, h: label.h }
  for (const r of [text, above, card]) assert.ok(!overlaps(box, r), `label ${JSON.stringify(box)} hits ${JSON.stringify(r)}`)
  assert.equal(label.x, 615)
  assert.ok(label.y < 371 && label.y + label.h > 351, 'on the selected row')
  const offer = placeBeside({ text, line: 20, avoid: [above, card] }, 126, 26, view)
  assert.deepEqual(offer, { x: 584, y: 351 }, 'the shorter offer fits right after the text, top-aligned')
})

test('a label is one line up to its max width, then wraps by words up to 4 lines', () => {
  const measure = (s: string) => s.length * 7
  assert.deepEqual(labelBox('짧은 말', measure), { w: Math.ceil(4 * 7 + 28), h: LABEL_H, lines: 1 })
  const two = labelBox('word '.repeat(12).trim(), measure)
  assert.equal(two.w, LABEL_MAX_W)
  assert.equal(two.lines, 2)
  assert.equal(two.h, 2 * 17 + 12)
  assert.equal(labelBox('word '.repeat(200).trim(), measure).lines, 4)
  // A run without spaces (CJK) still wraps.
  assert.equal(labelBox('가'.repeat(90), measure).lines, 3)
  // A taller label is placed by its own height: above the target, clear of it.
  const s = shapeFor('label', { x: 200, y: 300, w: 300, h: 20 }, view, { labelWidth: LABEL_MAX_W, labelHeight: 80 })
  assert.equal(s.h, 80)
  assert.ok(s.y + s.h <= 300)
})
