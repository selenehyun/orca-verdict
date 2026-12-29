// Check the rendered frames before publishing. The approved cut has no hard cuts.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { heldFrames } from './times.mjs'

const work = '.shots/film'
const window = {}
for (const file of ['marks.js', 'scenes.js']) vm.runInNewContext(readFileSync(`${work}/composition/${file}`, 'utf8'), { window })
const film = window.FILM, fps = 60
const count = film.length * fps
const { streams: [stream] } = JSON.parse(readFileSync(`${work}/stream.json`, 'utf8'))
assert.deepEqual(stream, { width: 1920, height: 1080, avg_frame_rate: '60/1', nb_frames: String(count) }, 'Demo: expected a 1920×1080 film at 60 fps for the full duration')

function opacity(t, [start, length]) {
  const x = Math.min(1, Math.max(0, (t - start) / length))
  return x ** 3 * (x * (x * 6 - 15) + 10)
}

function check(frames, expected) {
  assert.equal(frames.length, expected, 'Demo: incomplete frame scan')
  let peak = 0
  for (const [i, frame] of frames.entries()) {
    const t = i / fps
    const name = t >= film.end[0] ? 'End card' : film.titles.findLast(([at]) => at <= t).slice(1).join(' ')
    const label = `${name} at ${t.toFixed(3)}s (frame ${i})`
    assert(frame && [frame.min, frame.max, frame.diff].every(Number.isFinite), `${label}: no pixel stats`)
    // For the darkest frames of the end-card fade, the authored near-black canvas still has luma above black.
    const dim = 1 - opacity(t, film.end) < .1 && opacity(t, film.endCard) < .1
    assert(frame.max - frame.min >= 12 || (dim && frame.min < frame.max && frame.avg >= 22 && frame.avg <= 29), `${label}: blank frame (luma ${frame.min}–${frame.max})`)
    // Fast pans change many pixels on consecutive frames. A jump stands out above both neighbors.
    const spike = frame.diff - Math.max(frames[i - 1]?.diff ?? 0, frames[i + 1]?.diff ?? 0)
    assert(spike < 1.8, `${label}: jumps from the previous frame (luma spike ${spike.toFixed(2)})`)
    peak = Math.max(peak, spike)
  }
  return peak
}

assert.throws(() => check([{ min: 15, max: 15, diff: 0 }], 1), /Your review, your own skills.*blank frame/)
assert.throws(() => check([{ min: 15, max: 220, diff: 6 }], 1), /Your review, your own skills.*jumps/)
assert.doesNotThrow(() => check([3, 6, 7, 6, 3].map((diff) => ({ min: 15, max: 220, diff })), 5))
const frames = readFileSync(`${work}/frames.log`, 'utf8').split(/^frame:/m).slice(1).map((block) => {
  const value = (field) => Number(block.match(new RegExp(`^lavfi.signalstats.${field}=(.+)$`, 'm'))?.[1])
  return { min: value('YMIN'), max: value('YMAX'), diff: value('YDIF'), avg: value('YAVG') }
})
const peak = check(frames, count)
console.error(`Checked ${count} frames. Largest luma spike: ${peak.toFixed(2)}`)
console.log(heldFrames(film).map((t) => `eq(n\\,${Math.round(t * fps)})`).join('+'))
