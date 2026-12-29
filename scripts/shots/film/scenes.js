// What happens when. Seconds of the film; lengths in css px of the review. Pictures come from marks.js and can be swapped without a change here.
(() => {
  const M = window.MARKS, FULL = 1776 / 700
  const row = (pic, text) => { const r = M[pic].rows.find((x) => x[0].includes(text)); if (!r) throw new Error(`${pic}: no row ${text}`); return r[1] }
  const spot = (pic, name, fx = .7, fy = .65) => { const b = M[pic].spots[name]; if (!b) throw new Error(`${pic}: no ${name}`); return [b[0] - M[pic].x0 + b[2] * fx, b[1] + b[3] * fy] }
  // The bottom of the picture before, then the pull request's thread as the next file down.
  const cutAt = M.t2.spots.screens[1] + M.t2.spots.screens[3] + 6, G = { from: M.g0.spots.file[1] - 8, at: cutAt + 26 }
  const thread = M.g0.spots.thread[1] - G.from + G.at
  const head = M.t0.head // below the head of the review
  const menu = M.s1.spots.pop
  const deskTop = M.d0.spots.file[1] + M.d0.spots.file[3] - 1
  const fileLeft = M.d0.spots.file[0] - M.d0.x0 - 7
  const top = (y) => y - head // scroll that brings y to the top of the window
  window.FILM = {
    length: 40, cutAt, G, head,
    /** Titles: [from, words, blue words]. Same words in a row stay where they are. */
    titles: [[0, 'Your review, your own skills.'], [4.7, 'Your agent helps in its own tab.'], [7.75, 'You keep reading.'], [10.25, 'No IDE needed.', 'Who calls it'], [12.85, 'No IDE needed.', 'Moved code'], [15.8, 'No IDE needed.', 'Line history'], [18.8, 'No IDE needed.', 'Images, before and after'], [21.8, 'No browser needed.', 'Reply on GitHub'],
      [24.3, 'Findings land on the code.'], [25.95, 'See the type right there.'], [28.05, 'Not a problem? Dismiss it.'], [29.6, 'Worth fixing? Accept it.'], [31.05, 'Your agent fixes what you accept.'], [34.05, 'Back in your review, ready to check.']],
    /** Pictures: [from, picture, seconds of the change]. The change opens or closes what differs between two rows of code; 'fade' is the jump in time. */
    states: [[0, 's1'], [.5, 's2', .3], [1.65, 's3', .12], [2.65, 's4', .12], [3.85, 's0', .22], [4.07, 't0', .5], [10.65, 'tu', .55], [12.4, 't0', .5], [16.95, 't1', .55], [20, 't2', .55], [24.1, 'd0', .7, 'fade'], [26.7, 'd2', .25], [28.1, 'd4', .25], [28.85, 'd9', .15], [29.5, 'd10', .6], [30.85, 'd12', .55], [32.75, 'e0', .3], [34.15, 'e1', .5], [35.5, 'e2', .6]],
    /** Camera: [end of the move, its seconds, scale, left, top of the window, how far the code is scrolled]. */
    camera: [[0, 0, 2.8, menu[0] + menu[2] + 12 - 1776 / 2.8, menu[1] - 7, 0], [5, .95, 2, 0, M.t0.spots.chip[1] - 9, 0], [8.95, 1.1, 2, 0, M.t0.spots.chip[1] - 9, row('t0', 'withRetry<T>') - 150], [10.4, .8, FULL, 0, head, top(row('t0', 'src/retry.ts') - 14)], [11.3, .6, FULL, 0, head, top(M.tu.spots.peek[1] - 57)], [13.3, .85, FULL, 0, head, top(row('t0', 'src/total.ts') - 14)], [14.85, .8, FULL, 0, head, top(row('t0', 'src/shipping.ts') - 14)],
      [16.5, .85, FULL, 0, head, top(row('t0', 'src/price.ts') - 14)], [17.8, .85, FULL, 0, head, top(M.t1.spots.history[1] - 66)], [19.55, .7, FULL, 0, head, top(row('t1', 'OrderSummary.tsx') - 14)], [20.65, .65, FULL, 0, head, top(M.t2.spots.screens[1] - 12)], [22.6, .9, FULL, 0, head, top(thread - 62)],
      [24.15, 0, 2.6, fileLeft, deskTop, 0], [30.2, .7, 2.6, fileLeft, M.d10.spots.accept[1] - 215, 0], [31.55, .75, FULL, 0, M.d10.spots.accept[1] - 215, 0], [34.8, .9, 1.776, -M.e1.x0, M.e1.spots.bar[1] - 32, 0], [36.2, .8, 2.6, fileLeft, M.e2.spots.card[1] - 5, 0]],
    /** Pointer: [arrives, seconds of the way, [x, y] in the picture, or [x, y, 1] in the window, presses]. */
    pointer: [[0, 0, [1180, 620, 1]], [1.55, .75, spot('s2', 'a'), 1], [2.55, .6, spot('s3', 'b'), 1], [3.8, .75, spot('s4', 'run'), 1], [4.95, .8, [700, 430, 1]], [7.5, 1.2, [560, 360, 1]], [9.4, .8, [640, 470, 1]], [10.6, .7, spot('tu', 'name'), 1], [11.9, .7, spot('tu', 'use', .335, .625)], [13.95, .7, spot('t0', 'move'), 1], [16.9, .7, spot('t0', 'tax'), 1], [18.35, .7, spot('t1', 'comment', .82, .8)], [19.95, .55, spot('t2', 'open', .6), 1], [21.15, .75, [1330, 330, 1]], [23.35, .75, spot('g0', 'box', .64, .64).map((n, i) => i ? n - G.from + G.at : n)],
      [26.6, .85, spot('d2', 'items')], [28.8, .6, spot('d4', 'dismiss'), 1], [29.45, .5, spot('d9', 'reason'), 1], [30.8, .65, spot('d10', 'accept'), 1], [31.9, .7, 'finish', 1], [32.7, .6, 'send', 1], [35.45, .75, spot('e1', 'next'), 1], [36.9, .75, spot('e2', 'ok', .8, .9)]],
    /** The agent's tab: beside the review, then behind it. */
    agent: { visits: [{ el: '#agent', in: [4.4, .65], out: [9.55, .65], lines: [0, 5.6, 6.3, 7, 8, 8.8], wait: 'Reviewing' }, { el: '#agent2', in: [32.8, .6], out: [34.15, .55], lines: [0, 33, 33.2, 33.4, 33.6], wait: 'Fixing', done: 33.85 }],
      tab: [9.8, 32.8, 34.35], done: [24.15, 32.75, 33.9] },
    later: [24.2, 25.9, 34.2, 35.3], bar: [31.1, .5], dialog: [31.95, .35], sent: 32.75, end: [37.35, .6], endCard: [37.85, .55]
  }
})()
