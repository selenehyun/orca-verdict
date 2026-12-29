// Turn the current shots and their measured rectangles into a self-contained composition.
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const work = '.shots/film', out = join(work, 'composition'), assets = join(out, 'assets')
const full = 1776 / 700, wide = 1776 / 1000
mkdirSync(assets, { recursive: true })
for (const name of ['index.html', 'scenes.js', 'film.js']) copyFileSync(join(import.meta.dirname, name), join(out, name))
cpSync('design/marketing/fonts', join(out, 'fonts'), { recursive: true })
copyFileSync('assets/icon.png', join(assets, 'icon.png'))

const tab = join(import.meta.dirname, 'orca-tab.png')
if (existsSync(tab)) {
  const size = execFileSync('identify', ['-format', '%wx%h', tab], { encoding: 'utf8' })
  if (size !== '1776x68') throw new Error(`Orca tab strip: expected 1776x68, got ${size}`)
  const date = execFileSync('git', ['log', '-1', '--format=%cs', '--', tab], { encoding: 'utf8' }).trim()
  console.log(`Orca tab picture: ${date || 'uncommitted'}${date ? ` (${Math.floor((Date.now() - Date.parse(date)) / 86400000)} days old)` : ''}`)
  copyFileSync(tab, join(assets, 'orca-tab.png'))
} else console.log('Orca tab strip: drawn stand-in')

const read = (name) => JSON.parse(readFileSync(join(work, 'pics', name + '.json'), 'utf8'))
const marks = {}
const cut = (name, shot, [x, y, w, h], scale, file) => {
  if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > shot.w || y + h > shot.h) throw new Error(`${name}: crop is outside the shot (${[x, y, w, h]})`)
  const box = [x, y, w, h].map((n) => Math.round(n * shot.scale))
  const [a, b, width, height] = box
  const size = `${Math.round(w * scale)}x${Math.round(h * scale)}`
  const contrast = execFileSync('convert', [join(work, 'pics', name + '.png'), '-crop', `${width}x${height}+${a}+${b}`, '+repage', '-filter', 'Lanczos', '-resize', size + '!', '-format', '%[fx:standard_deviation]', '-write', 'info:', '-define', 'webp:lossless=true', '-define', 'webp:method=0', join(assets, file)], { encoding: 'utf8' })
  if (!(Number(contrast) > .01)) throw new Error(`${name}: blank screenshot in ${file}`)
  return { file, x, y, w, h, s: scale }
}

// Render at the approved resting magnifications. Crop to the current editor column.
const scales = {
  s0: [2.8], s1: [2.8], s2: [2.8], s3: [2.8], s4: [2.8],
  t0: [2, full], tu: [full], t1: [full], t2: [full], g0: [full],
  d0: [wide, 2.6], d2: [2.6], d4: [2.6], d9: [2.6], d10: [2.6],
  d12: [wide, full], e0: [wide, full], e1: [wide, 2.6], e2: [wide, 2.6]
}
for (const [name, sizes] of Object.entries(scales)) {
  const shot = read(name)
  const [x0, head, width] = shot.diff.map(Math.round)
  // Keep all measured rows through the last film target, plus room for the camera to land.
  const bottom = Math.max(0, ...Object.entries(shot.spots).filter(([k]) => k !== 'bar' && k !== 'finish').map(([, r]) => r[1] + r[3]))
  const visible = name[0] === 't' ? shot.rows.at(-1)?.[1] : name[0] === 's' ? head : head + 800
  const h = Math.min(shot.h, Math.ceil(Math.max(420, visible + 90, bottom + 100)))
  if (!shot.rows.length) throw new Error(`${name}: no code rows`)
  marks[name] = { x0, head, width, h, spots: shot.spots, rows: shot.rows, pics: sizes.map((s) => {
    const wideShot = s === wide || (sizes.includes(wide) && s === full)
    return cut(name, shot, [wideShot ? 0 : x0, 0, wideShot ? shot.w : width, h], s, `${name}-${Math.round(s * 1000)}.webp`)
  }) }
}
const d = read('d13'), f = read('d12')
const [barX, barY, , barH] = f.spots.bar
marks.dialog = { ...cut('d13', d, d.spots.dialog.map(Math.round), full, 'dialog.webp'), send: d.spots.send }
marks.bar = { ...cut('d12', f, [f.diff[0], Math.round(barY), Math.min(f.diff[2], barX + f.spots.bar[2] - f.diff[0]), Math.round(barH)], full, 'bar.webp'), finish: f.spots.finish }
writeFileSync(join(out, 'marks.js'), `window.MARKS = ${JSON.stringify(marks)}; window.ORCA_TAB = ${existsSync(tab)}\n`)
