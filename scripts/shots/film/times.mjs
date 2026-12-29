// A held frame from each title, shared by the shooting proof and the finished contact sheet.
export function heldFrames(film) {
  return film.titles.map((_, i) => (film.titles[i + 1]?.[0] ?? film.end[0]) - .35).concat(39)
}
