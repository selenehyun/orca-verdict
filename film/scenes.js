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
    titles: [[0, 'Your review, your own skills.'], [4.3, 'Your agent helps in its own tab.'], [7.1, 'You keep reading.'], [9.45, 'No IDE needed.', 'Moved code'], [12.15, 'No IDE needed.', 'Formatting, folded'], [14.2, 'No IDE needed.', 'Line history'], [16.95, 'No IDE needed.', 'Screens, before and after'],
      [19.7, 'No browser needed.', 'Reply on GitHub'], [21.85, 'Findings land on the code.'], [23.9, 'See the type right there.'], [26, 'And who calls it.'], [28.3, 'Still unsure? Ask.'], [30.9, 'Not a problem? Dismiss it.'], [33.2, 'Worth fixing? Accept it.'], [35.5, 'Your agent fixes what you accept.']],
    /** Pictures: [from, picture, seconds of the change]. The change opens or closes what differs between two rows of code; 'fade' is the jump in time. */
    states: [[0, 's1'], [.5, 's2', .3], [1.5, 's3', .12], [2.4, 's4', .12], [3.5, 's0', .22], [3.72, 't0', .5], [15.2, 't1', .55], [18.05, 't2', .55], [21.7, 'd0', .7, 'fade'], [23.8, 'd1', .5], [24.95, 'd2', .25], [26.35, 'd3', .55], [28.15, 'd4', .45], [28.8, 'd5', .4], [29.25, 'd6', .8, 'type'], [30.55, 'd7', .25], [30.85, 'd8', .5], [32.4, 'd9', .15], [33.05, 'd10', .6], [34.2, 'd11', .6], [35.15, 'd12', .5]],
    /** Camera: [end of the move, its seconds, scale, left, top of the window, how far the code is scrolled]. */
    camera: [[0, 0, 2.8, 66, 41, 0], [4.6, .95, 2, 0, 38, 0], [8.3, 1.1, 2, 0, 38, row('t0', 'withRetry<T>') - 150], [9.65, .75, FULL, 0, head, top(row('t0', 'src/total.ts') - 14)], [11.35, .75, FULL, 0, head, top(row('t0', 'src/shipping.ts') - 14)], [12.75, .75, FULL, 0, head, top(row('t0', 'src/invoice.ts') - 14)],
      [14.85, .75, FULL, 0, head, top(row('t0', 'src/price.ts') - 14)], [16, .8, FULL, 0, head, top(row('t1', 'src/price.ts') + 82)], [17.65, .65, FULL, 0, head, top(row('t1', 'OrderSummary.tsx') - 14)], [18.65, .6, FULL, 0, head, top(M.t2.spots.screens[1] - 12)], [20.45, .85, FULL, 0, head, top(thread - 62)],
      [21.75, 0, FULL, 0, 100, 0], [22.7, .95, 1.776, -300, 104, 0], [24.55, .75, 2.6, 17, 140, 0], [26.9, .55, 2.6, 17, 172, 0], [28.6, .5, 2.6, 17, 150, 0], [29.3, .6, 3, 108, M.d6.spots.box[1] - 122, 0], [31.35, .6, 3, 108, M.d8.spots.dismiss[1] - 212, 0], [33.7, .7, 3, 108, M.d10.spots.accept[1] - 215, 0], [34.9, .7, 3, 108, M.d11.spots.accept[1] - 215, 0], [35.85, .7, FULL, 0, M.d11.spots.accept[1] - 215, 0]],
    /** Pointer: [arrives, seconds of the way, [x, y] in the picture, or [x, y, 1] in the window, presses]. */
    pointer: [[0, 0, [1180, 620, 1]], [1.4, .7, spot('s2', 'a'), 1], [2.3, .55, spot('s3', 'b'), 1], [3.45, .7, spot('s4', 'run'), 1], [4.55, .75, [700, 430, 1]], [6.9, 1.2, [560, 360, 1]], [8.7, .8, [640, 470, 1]], [10.55, .65, [628, M.t0.spots.moved[1] + 14], 1], [13.4, .6, [452, M.t0.spots.form[1] + 14]], [15.15, .6, [600, row('t0', '+ shipping(cart)') + 12], 1], [16.5, .7, spot('t1', 'comment', .82, .8)], [18, .5, spot('t2', 'open', .6), 1], [19.1, .7, [1330, 330, 1]], [21.1, .7, [M.g0.spots.box[0] + 330, M.g0.spots.box[1] + 18 - G.from + G.at]],
      [23.7, .9, spot('d0', 'empty', .75, .5), 1], [24.85, .7, spot('d2', 'items')], [26.3, .7, spot('d3', 'name'), 1], [27.4, .7, [M.d3.spots.use[0] - 300 + 96, M.d3.spots.use[1] + 10]], [28.75, .5, spot('d4', 'more', .6), 1], [30.5, .5, spot('d6', 'send'), 1], [32.35, .7, spot('d8', 'dismiss'), 1], [33, .5, spot('d9', 'reason'), 1], [34.15, .6, spot('d10', 'accept'), 1], [35.1, .55, spot('d11', 'accept'), 1], [36.15, .6, 'finish', 1], [37.1, .55, 'send', 1]],
    /** The agent's tab: beside the review, then behind it. */
    agent: { in: [4.05, .65], out: [8.9, .6], tab: [9.1, .45], done: 21.75, again: 37.2, lines: [0, 5.2, 5.9, 6.6, 7.6, 8.4] },
    later: [21.8, 23.6], bar: [35.4, .5], dialog: [36.2, .35], end: [37.35, .6]
  }
})()
