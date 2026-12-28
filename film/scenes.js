// What happens when. Seconds of the film; lengths in css px of the review. Pictures come from marks.js and can be swapped without a change here.
(() => {
  const M = window.MARKS, FULL = 1776 / 700
  const row = (pic, text) => { const r = M[pic].rows.find((x) => x[0].includes(text)); if (!r) throw new Error(`${pic}: no row ${text}`); return r[1] }
  const spot = (pic, name, fx = .7, fy = .65) => { const b = M[pic].spots[name]; if (!b) throw new Error(`${pic}: no ${name}`); return [b[0] - M[pic].x0 + b[2] * fx, b[1] + b[3] * fy] }
  // The bottom of the picture before, then the pull request's thread as the next file down.
  const cutAt = M.t2.spots.screens[1] + M.t2.spots.screens[3] + 6, G = { from: 88, at: cutAt + 26 }
  const thread = M.g0.spots.thread[1] - G.from + G.at
  const head = 112 // below the head of the review
  const top = (y) => y - head // scroll that brings y to the top of the window
  window.FILM = {
    length: 40, cutAt, G, head,
    /** Titles: [from, words, blue words]. Same words in a row stay where they are. */
    titles: [[0, 'Your review, your own skills.'], [4.7, 'Your agent helps in its own tab.'], [7.75, 'You keep reading.'], [10.25, 'No IDE needed.', 'Who calls it'], [12.85, 'No IDE needed.', 'Moved code'], [15.95, 'No IDE needed.', 'Line history'], [19.05, 'No IDE needed.', 'Images, before and after'], [22.15, 'No browser needed.', 'Reply on GitHub'],
      [24.65, 'Findings land on the code.'], [26.35, 'See the type right there.'], [28.35, 'Not a problem? Dismiss it.'], [29.85, 'Worth fixing? Accept it.'], [31.25, 'Your agent fixes what you accept.'], [34.2, 'Back in your review, ready to check.']],
    /** Pictures: [from, picture, seconds of the change]. The change opens or closes what differs between two rows of code; 'fade' is the jump in time. */
    states: [[0, 's1'], [.5, 's2', .3], [1.65, 's3', .12], [2.65, 's4', .12], [3.85, 's0', .22], [4.07, 't0', .5], [10.65, 'tu', .55], [12.4, 't0', .5], [17.1, 't1', .55], [20.25, 't2', .55], [24.45, 'd0', .7, 'fade'], [27.25, 'd2', .25], [28.35, 'd4', .25], [29.1, 'd9', .15], [29.75, 'd10', .6], [31.05, 'd12', .55], [33, 'e0', .3], [34.3, 'e1', .5], [35.55, 'e2', .6]],
    /** Camera: [end of the move, its seconds, scale, left, top of the window, how far the code is scrolled]. */
    camera: [[0, 0, 2.8, 66, 41, 0], [5, .95, 2, 0, 38, 0], [8.95, 1.1, 2, 0, 38, row('t0', 'withRetry<T>') - 150], [10.4, .8, FULL, 0, head, top(row('t0', 'src/retry.ts') - 14)], [11.3, .6, FULL, 0, head, top(row('tu', 'src/retry.ts') + 34)], [13.3, .85, FULL, 0, head, top(row('t0', 'src/total.ts') - 14)], [15.05, .8, FULL, 0, head, top(row('t0', 'src/shipping.ts') - 14)],
      [16.65, .85, FULL, 0, head, top(row('t0', 'src/price.ts') - 14)], [17.95, .85, FULL, 0, head, top(row('t1', 'src/price.ts') + 82)], [19.8, .7, FULL, 0, head, top(row('t1', 'OrderSummary.tsx') - 14)], [20.9, .65, FULL, 0, head, top(M.t2.spots.screens[1] - 12)], [22.95, .9, FULL, 0, head, top(thread - 62)],
      [24.5, 0, FULL, 0, 100, 0], [25.5, .95, 1.776, -300, 104, 0], [27.05, .8, 2.6, 17, 140, 0], [30.45, .7, 2.6, 17, M.d10.spots.accept[1] - 215, 0], [31.75, .75, FULL, 0, M.d10.spots.accept[1] - 215, 0], [34.95, .9, 1.776, -300, M.e1.spots.bar[1] - 32, 0], [36.25, .8, 2.6, 17, M.e2.spots.card[1] - 5, 0]],
    /** Pointer: [arrives, seconds of the way, [x, y] in the picture, or [x, y, 1] in the window, presses]. */
    pointer: [[0, 0, [1180, 620, 1]], [1.55, .75, spot('s2', 'a'), 1], [2.55, .6, spot('s3', 'b'), 1], [3.8, .75, spot('s4', 'run'), 1], [4.95, .8, [700, 430, 1]], [7.5, 1.2, [560, 360, 1]], [9.4, .8, [640, 470, 1]], [10.6, .7, spot('tu', 'name'), 1], [11.9, .7, [M.tu.spots.use[0] + 96, M.tu.spots.use[1] + 10]], [14.1, .7, [628, M.t0.spots.moved[1] + 14], 1], [17.05, .7, [600, row('t0', '+ shipping(cart)') + 12], 1], [18.5, .7, spot('t1', 'comment', .82, .8)], [20.2, .55, spot('t2', 'open', .6), 1], [21.4, .75, [1330, 330, 1]], [23.7, .75, [M.g0.spots.box[0] + 330, M.g0.spots.box[1] + 18 - G.from + G.at]],
      [27.15, .85, spot('d2', 'items')], [29.05, .6, spot('d4', 'dismiss'), 1], [29.7, .5, spot('d9', 'reason'), 1], [31, .65, spot('d10', 'accept'), 1], [32.1, .7, 'finish', 1], [32.95, .6, 'send', 1], [35.5, .75, spot('e1', 'next'), 1], [36.9, .75, spot('e2', 'ok', .8, .9)]],
    /** The agent's tab: beside the review, then behind it. */
    agent: { visits: [{ el: '#agent', in: [4.4, .65], out: [9.55, .65], lines: [0, 5.6, 6.3, 7, 8, 8.8], wait: 'Reviewing' }, { el: '#agent2', in: [33.05, .6], out: [34.3, .55], lines: [0, 33.3, 33.5, 33.7, 33.9], wait: 'Fixing', done: 34.05 }],
      tab: [9.8, 33.05, 34.5], done: [24.5, 33, 34.1] },
    later: [24.55, 26.4, 34.35, 35.4], bar: [31.3, .5], dialog: [32.15, .35], sent: 33, end: [37.35, .6]
  }
})()
