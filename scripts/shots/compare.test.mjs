import assert from 'node:assert/strict'
import test from 'node:test'
import { deflateSync } from 'node:zlib'
import { differences, later, pictureDiff } from './compare.mjs'

// An RGB picture, 2 pixels wide: each row is its filter and 6 values.
const part = (type, data) => { const head = Buffer.alloc(8); head.writeUInt32BE(data.length); head.write(type, 4); return Buffer.concat([head, data, Buffer.alloc(4)]) }
const png = (...rows) => {
  const size = Buffer.alloc(13); size.writeUInt32BE(2, 0); size.writeUInt32BE(rows.length, 4); size[8] = 8; size[9] = 2
  return Buffer.concat([Buffer.alloc(8), part('IHDR', size), part('IDAT', deflateSync(Buffer.from(rows.flat())))]).toString('base64')
}
const dark = png([0, 10, 10, 10, 10, 10, 10]), light = png([0, 90, 90, 90, 90, 90, 90])

const step = (over = {}) => ({ step: 'key j', picture: dark, tree: ['button "Accept"'], focus: 'button Accept', scroll: '0', said: [], sent: ['review.status {}'], ...over })
const play = (...steps) => ({ exit: 'passes', steps })

test('a difference in every play is found, one that a commit has with itself is not', () => {
  assert.deepEqual(differences([play(step())], [play(step())]), { found: [], unsteady: [] })
  for (const [name, over] of [
    ['picture after key j', { picture: light }], ['tree after key j', { tree: ['button ""'] }], ['focus after key j', { focus: 'nothing' }],
    ['sent review.status', { sent: ['review.status {}', 'review.status {}'] }], ['said', { said: ['Saved'] }]
  ]) assert.deepEqual(differences([play(step())], [play(step(over)), play(step(over))]).found.map((d) => d.name), [name])
  const blink = play(step({ picture: light }))
  assert.deepEqual(differences([play(step()), blink], [blink]), { found: [], unsteady: ['picture after key j (2 pixels, x 0-1, y 0-0)'] })
})

test('a mark that never looks the same twice hides no difference beside it', () => {
  const mark = (n, beside) => play(step({ picture: png([0, n, n, n, beside, beside, beside]), tree: [`text "${n}"`] }))
  const plays = (from, beside) => [0, 1, 2, 3].map((n) => mark(from + n * 9, beside))
  assert.deepEqual(differences(plays(10, 50), plays(100, 50)), { found: [], unsteady: ['picture after key j (1 pixels, x 0-0, y 0-0)', 'tree after key j'] })
  assert.deepEqual(differences(plays(10, 50), plays(100, 60)).found.map((d) => [d.name, d.where]), [['picture after key j', '1 pixels, x 1-1, y 0-0']])
})

test('a step that is missing is a difference', () => {
  assert.ok(differences([play(step(), step())], [play(step())]).found.some((d) => d.name === 'focus after key j #2'))
})

test('a slower first diff counts only when every play is slower', () => {
  assert.equal(later([500, 520], [700, 720]), true)
  assert.equal(later([500, 900], [700, 920]), false)
  assert.equal(later([500], []), false)
})

test('says where two pictures differ, through each row filter', () => {
  // The same 2 x 5 grey picture, once as it is and once with the filters sub, up, average and Paeth.
  const plain = png([0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20])
  const filtered = png([0, 10, 10, 10, 20, 20, 20], [1, 10, 10, 10, 10, 10, 10], [2, 0, 0, 0, 0, 0, 0], [3, 5, 5, 5, 5, 5, 5], [4, 0, 0, 0, 0, 0, 0])
  assert.equal(pictureDiff([plain], [filtered]).found, undefined)
  const moved = png([0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 22, 20], [0, 10, 10, 10, 20, 20, 20], [0, 10, 10, 10, 20, 20, 20])
  assert.equal(pictureDiff([plain], [moved]).found, '1 pixels, x 1-1, y 2-2')
  assert.deepEqual(pictureDiff([dark], [png([0, 11, 10, 9, 10, 10, 10])]), { found: undefined, moving: undefined })
})
