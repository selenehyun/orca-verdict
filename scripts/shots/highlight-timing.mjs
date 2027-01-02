export function highlightTiming(frames) {
  let first, start, best = 0
  for (const { n, t } of frames) {
    if (n > 0) {
      first ??= t
      start ??= t
      best = Math.max(best, t - start)
    } else start = undefined
  }
  return { first, best }
}
