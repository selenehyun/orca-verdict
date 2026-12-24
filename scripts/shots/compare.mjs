// Are two commits the same to a person and to the worker? Plays the same scenes (this checkout's) on the editors of both and
// reports what differs after a step: the picture, the accessibility tree, the focus, what is said, what is sent or saved.
// node scripts/shots/compare.mjs <old> <new> [words of a scenes.txt line, or "all"] [--size=own,light-320]
// <old> and <new> are commits, or folders with a checkout (. for this one with its unsaved work).
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { parse } from './scenes.mjs'

const root = join(import.meta.dirname, '..', '..')
const TRIES = 4

/** RGBA or RGB rows of an 8-bit PNG, as Chrome writes them. */
export function pixels(png) {
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20), size = png[25] === 6 ? 4 : 3
  const parts = []
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)))
  const raw = inflateSync(Buffer.concat(parts)), stride = width * size, data = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x, a = x >= size ? data[i - size] : 0, b = y ? data[i - stride] : 0, c = x >= size && y ? data[i - stride - size] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      data[i] = raw[y * (stride + 1) + 1 + x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]
    }
  }
  return { width, height, size, data }
}

/** Where the pictures of two sides differ, and where one side differs from itself (a moving mark: not compared), in words.
 * Chrome rounds a colour now one step of 255 up, now down: that is no difference. */
export function pictureDiff(olds, news) {
  if (new Set([...olds, ...news]).size === 1) return {}
  const sides = [olds, news].map((side) => [...new Set(side)].map((x) => pixels(Buffer.from(x, 'base64'))))
  const [p, q] = sides.map((side) => side[0]), { width, height } = p
  const other = sides.flat().find((x) => x.width !== width || x.height !== height)
  if (other) return { [q.width === width && q.height === height ? 'moving' : 'found']: `size ${width}x${height} is now ${other.width}x${other.height}` }
  const near = (a, b, at) => [0, 1, 2].every((c) => Math.abs(a.data[at * a.size + c] - b.data[at * b.size + c]) <= 1)
  const area = () => ({ n: 0, left: Infinity, top: Infinity, right: 0, bottom: 0 }), found = area(), moving = area()
  for (let at = 0; at < width * height; at++) {
    const into = !sides.every((side) => side.every((x) => near(side[0], x, at))) ? moving : near(p, q, at) ? undefined : found
    if (!into) continue
    const x = at % width, y = (at - x) / width
    into.n++; into.left = Math.min(into.left, x); into.right = Math.max(into.right, x); into.top = Math.min(into.top, y); into.bottom = Math.max(into.bottom, y)
  }
  const words = ({ n, left, right, top, bottom }) => n ? `${n} pixels, x ${left}-${right}, y ${top}-${bottom}` : undefined
  return { found: words(found), moving: words(moving) }
}

/** The lines only one side has. */
function lines(a, b) {
  const rest = [...b], gone = a.filter((line) => { const at = rest.indexOf(line); if (at >= 0) rest.splice(at, 1); return at < 0 })
  if (!gone.length && !rest.length) return 'the order changed'
  // A sent review is one long line: shown from shortly before the first difference.
  const [x, y] = [gone[0] ?? '', rest[0] ?? ''], same = [...x].findIndex((c, i) => c !== y[i]), from = same > 200 ? same - 80 : 0
  const cut = (sign) => (l) => sign + (from ? '…' : '') + l.slice(from).trim().slice(0, 240)
  return [...gone.slice(0, 4).map(cut('- ')), ...rest.slice(0, 4).map(cut('+ '))].join('\n      ')
}

/** One played scene as named facts: what each step showed, said and sent. */
export function facts({ exit, steps }) {
  const all = new Map([['end', { kind: 'how the scene ends', value: exit }]])
  const seen = {}
  steps.forEach((s, i) => {
    const n = (seen[s.step] = (seen[s.step] ?? 0) + 1)
    const where = `${s.step}${n > 1 ? ' #' + n : ''}`
    for (const [kind, value] of [['picture', s.picture], ['tree', s.tree], ['focus', s.focus], ['scroll', s.scroll]]) all.set(`${kind} after ${where}`, { kind, value, i })
  })
  // Said and sent have no exact step: a timer can carry one over to the next.
  all.set('said', { kind: 'said', value: steps.flatMap((s) => s.said) })
  const sent = steps.flatMap((s) => s.sent)
  for (const name of new Set(sent.map((m) => m.split(' ', m.startsWith('storage') ? 2 : 1).join(' ')))) {
    const of = sent.filter((m) => m.startsWith(name + ' '))
    // Saves wait for the person to stop, so how many there are depends on time: the last one is what comes back.
    all.set('sent ' + name, { kind: 'sent', value: name.startsWith('storage') ? of.slice(-1) : of })
  }
  return all
}

/** Facts that no play of one side shares with any play of the other. Those that vary by themselves are `unsteady`. */
export function differences(olds, news) {
  const [a, b] = [olds, news].map((plays) => plays.map(facts))
  const same = (x, y) => JSON.stringify(x?.value) === JSON.stringify(y?.value)
  // After the last try: no two plays of one side are alike.
  const restless = (plays) => plays.length === TRIES && !plays.some((v, i) => plays.some((w, j) => i < j && same(v, w)))
  const found = [], unsteady = []
  for (const name of new Set([...a, ...b].flatMap((m) => [...m.keys()]))) {
    const [x, y] = [a, b].map((plays) => plays.map((m) => m.get(name)))
    if ([...x, ...y].every((v) => v?.kind === 'picture' && v.value)) {
      const diff = pictureDiff(...[x, y].map((plays) => plays.map((v) => v.value)))
      if (diff.found) found.push({ name, old: x[0], new: y[0], where: diff.found })
      else if (diff.moving) unsteady.push(`${name} (${diff.moving})`)
    } else if (!x.some((v) => y.some((w) => same(v, w))) && !(restless(x) && restless(y))) found.push({ name, old: x[0], new: y[0] })
    else if (![...x, ...y].every((v) => same(v, x[0]))) unsteady.push(name)
  }
  return { found, unsteady }
}

function checkout(of, name, temp) {
  const dir = join(temp, name)
  mkdirSync(dir)
  if (existsSync(join(of, 'orca-plugin.json'))) {
    const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: of, encoding: 'utf8' }).split('\0').filter((f) => f && existsSync(join(of, f)))
    for (const file of files) cpSync(join(of, file), join(dir, file))
  } else execFileSync('sh', ['-c', 'git archive "$1" | tar x -C "$2"', '-', of, dir], { cwd: root })
  // Its own build script (the entry's name may change), then this checkout's scenes.
  execFileSync('sh', ['scripts/shots/build.sh', '--external:./vendor/monaco/monaco.js', '--log-override:tsconfig.json=silent'], { cwd: dir, stdio: 'inherit', env: { ...process.env, SHOTS_DIR: '.shots' } })
  rmSync(join(dir, 'scripts/shots'), { recursive: true })
  cpSync(import.meta.dirname, join(dir, 'scripts/shots'), { recursive: true })
  return dir
}

function play(dir, command, to) {
  const temp = mkdtempSync(join(tmpdir(), 'verdict-play-'))
  mkdirSync(join(temp, 'home'))
  mkdirSync(to, { recursive: true })
  const { status, signal, stdout } = spawnSync('sh', ['-c', `exec env ${command} 2>&1`], {
    cwd: dir, encoding: 'utf8', timeout: 900_000, maxBuffer: Infinity,
    env: { ...process.env, TRACE: to, SHOTS_DIR: '.shots', TMPDIR: temp, SCENE_HOME: join(temp, 'home') }
  })
  try { rmSync(temp, { recursive: true, force: true }) } catch {}
  const file = join(to, 'steps.json')
  const steps = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  steps.forEach((s, i) => { s.picture = existsSync(join(to, i + '.png')) ? readFileSync(join(to, i + '.png')).toString('base64') : undefined })
  const error = /^(?:\w*Error.*|FAIL.*|Timed out.*)$/m.exec(stdout)?.[0].replaceAll(dir, '').replace(/[\d.]+/g, 'N')
  return { exit: status === 0 ? 'passes' : `fails: ${signal ?? error ?? 'exit ' + status}`, steps, to }
}

/** Whether every play of the new side drew its first diff later than every one of the old: one slow play is the machine. */
export const later = (olds, news) => {
  const [a, b] = [Math.max(...olds), Math.min(...news)]
  return Number.isFinite(b - a) && b > a * 1.3 && b - a > 100
}

const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1]

if (import.meta.main) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--')), [old, next, ...words] = args
  if (!next || !words.length) throw new Error('Usage: node scripts/shots/compare.mjs <old> <new> <words of a scene | all> [--size=own,dark-1400,light-1400,dark-320,light-320]')
  const sizes = (process.argv.find((a) => a.startsWith('--size='))?.slice(7) ?? 'own,dark-1400,light-1400,dark-320,light-320').split(',')
  const at = (command, theme, width) => command.replace(/\b(?:THEME|W)=\S+ /g, '').replace(/\bnode /, `THEME=${theme} W=${width} node `)
  const scenes = parse(readFileSync(join(import.meta.dirname, 'scenes.txt'), 'utf8')).map(({ command }) => command)
    .filter((command) => command.includes('real.mjs') && (words[0] === 'all' || words.every((word) => command.split(/\s+/).includes(word))))
  // `own` is the theme and width scenes.txt gives, real.mjs's defaults without. Many scenes hold only at that width.
  const own = scenes.map((command) => at(command, /\bTHEME=(\S+)/.exec(command)?.[1] ?? 'dark', /\bW=(\S+)/.exec(command)?.[1] ?? 1400))
  const plan = [...new Set(sizes.flatMap((size) => size === 'own' ? own : scenes.map((command) => at(command, ...size.split('-')))))]
  if (!scenes.length) throw new Error('No scene has all of: ' + words.join(' '))
  const temp = mkdtempSync(join(tmpdir(), 'verdict-compare-')), out = join(root, '.shots/compare')
  process.on('exit', () => rmSync(temp, { recursive: true, force: true }))
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const dirs = [old, next].map((of, i) => checkout(existsSync(of) && statSync(of).isDirectory() ? resolve(of) : of, ['old', 'new'][i], temp))
  const drawn = [[], []]
  let bad = 0, short = 0
  for (const [i, command] of plan.entries()) {
    const plays = [[], []]
    let result, late
    // A difference counts when it comes back every time; what varies on one commit alone does not.
    for (let n = 0; n < TRIES && (!n || result.found.length || late); n++) {
      for (const side of n % 2 ? [1, 0] : [0, 1]) plays[side].push(play(dirs[side], command, join(temp, `${i}-${side}-${n}`)))
      result = differences(...plays)
      late = later(...plays.map((list) => list.flatMap(({ steps }) => steps[0]?.drawn ?? [])))
    }
    plays.forEach((list, side) => list.forEach(({ steps }) => { if (steps[0]?.drawn) drawn[side].push(steps[0].drawn) }))
    const first = plays[0].find((p) => p.exit === 'passes') ?? plays[0][0], ends = first.exit === 'passes'
    console.log(`${result.found.length ? 'DIFFERENT' : ends ? 'same     ' : 'CUT SHORT'} ${command} (${first.steps.length} steps, ${first.exit}${result.unsteady.length ? `; not compared, it varies by itself: ${result.unsteady.join(', ')}` : ''})`)
    // On the old side a scene must hold where scenes.txt runs it; at another width it may give up, and is the same only until then.
    if (!first.steps.length || (!ends && own.includes(command))) { bad++; console.log('  the scene does not hold on the old side') }
    else if (!ends) short++
    if (result.found.length) bad++
    if (late) { bad++; console.log('  DIFFERENT the first diff is drawn later in every play') }
    for (const { name, old: a, new: b, where } of result.found.slice(0, 12)) {
      let what = `${JSON.stringify(a?.value)?.slice(0, 300) ?? 'absent'} is now ${JSON.stringify(b?.value)?.slice(0, 300) ?? 'absent'}`
      if (where) {
        const file = `${i}-${a.i}`
        writeFileSync(join(out, file + '-old.png'), a.value, 'base64')
        writeFileSync(join(out, file + '-new.png'), b.value, 'base64')
        what = `${where} (.shots/compare/${file}-old.png, -new.png)`
      } else if (Array.isArray(a?.value) && Array.isArray(b?.value)) what = '\n      ' + lines(a.value, b.value)
      console.log(`  ${name}: ${what}`)
    }
    if (result.found.length > 12) console.log(`  and ${result.found.length - 12} more`)
    for (const { to } of plays.flat()) rmSync(to, { recursive: true, force: true })
  }
  const [a, b] = drawn.map(median)
  console.log(`First drawn diff, median of ${drawn[0].length} and ${drawn[1].length} plays: ${Math.round(a)} ms, now ${Math.round(b)} ms`)
  if (short) console.log(`${short} scenes gave up at a width that is not theirs: compared until then`)
  console.log(bad ? `${bad} differences` : 'No difference')
  if (bad) process.exitCode = 1
}
