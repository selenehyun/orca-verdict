// A held frame from each title, shared by the shooting proof and the finished contact sheet.
export function heldFrames(film) {
  const titles = film.titles.map((_, i) => (film.titles[i + 1]?.[0] ?? film.end[0]) - .35)
  const handoff = film.agent.visits[1].out[0] - .1, back = film.camera.at(-2)[0] + .3
  return [...titles, handoff, back, 39].sort((a, b) => a - b)
}
