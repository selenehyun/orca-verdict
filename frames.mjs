// The frames to look at, from the film's own times.
import { readFileSync, writeFileSync } from 'node:fs'
const window = {}; new Function('window', readFileSync('../film/marks.js', 'utf8') + ';' + readFileSync('../film/scenes.js', 'utf8'))(window)
const F = window.FILM, n = (t) => Math.round(t * 60), pick = (ts) => ts.map((t) => `eq(n\\,${n(t)})`).join('+')
// A transition lasts from the first to the last thing that moves around a change of the title.
const titles = [...F.titles.slice(1).map((x) => x[0]), F.end[0]]
titles.forEach((t, i) => {
  const moves = [...F.states.filter((s) => s[2] >= .4).map((s) => [s[0], s[0] + s[2]]), ...F.camera.filter((c) => c[1]).map((c) => [c[0] - c[1], c[0]]), [t, t + .5]].filter(([a, b]) => b > t - .5 && a < t + .7)
  const a = Math.min(...moves.map((m) => m[0])), b = Math.max(...moves.map((m) => m[1]))
  writeFileSync(`frames/${String(i + 1).padStart(2, '0')}.txt`, pick(Array.from({ length: 10 }, (_, k) => a + (b - a) * k / 9)))
})
writeFileSync('frames/holds.txt', pick(F.titles.map((x, i) => (F.titles[i + 1]?.[0] ?? F.end[0]) - .35).concat(39, F.agent.visits[1].out[0] - .1, 35.1).sort((a, b) => a - b)))
// From the hand-off to the end card, closely.
for (const [i, from] of [31.8, 33.5, 35.2].entries()) writeFileSync(`frames/end-${i + 1}.txt`, pick(Array.from({ length: 10 }, (_, k) => from + k * .17)))
