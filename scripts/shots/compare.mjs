// Are two commits the same to a person and to the worker? Plays the same scenes (this checkout's) on the editors of both and
// reports what differs after a step: the picture, the accessibility tree, the focus, what is said, what is sent or saved.
// node scripts/shots/compare.mjs <old> <new> [words of a scenes.txt line, or "all"] [--size=own,light-320]
// For compare-jobs.mjs: --plan=<file>, a JSON list of what to play instead of words, each a scene at one size; --out=<folder> for the pictures.
// <old> and <new> are commits, or folders with a checkout (. for this one with its unsaved work).
import { execFile, execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { parse } from './scenes.mjs'
import { ended } from './trace.mjs'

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

/** What the plays of two sides say of one thing: nothing when all are alike, `found` when no old play is like any new one,
 * `varies` when the old side is steady and only some new plays are like it, `unsteady` when the old side varies by itself.
 * One odd old play does not excuse what every new play shows. */
function judge(olds, news, same) {
  const steady = (side) => side.every((v) => same(v, side[0]))
  const alike = olds.filter((v) => news.some((w) => same(v, w))).length
  if (!alike) return 'found'
  if (steady(olds)) return steady(news) ? undefined : 'varies'
  return alike === 1 && steady(news) ? 'found' : 'unsteady'
}

/** Where the pictures of two sides differ, by judge's words. Chrome rounds a colour now one step of 255 up, now down: that is no difference. */
export function pictureDiff(olds, news) {
  if (new Set([...olds, ...news]).size === 1) return {}
  const decoded = new Map([...olds, ...news].map((x) => [x])), all = []
  for (const x of decoded.keys()) decoded.set(x, all[all.length] = pixels(Buffer.from(x, 'base64')))
  const sides = [olds, news].map((side) => side.map((x) => decoded.get(x)))
  const [{ width, height }] = all, size = (x) => `${x.width}x${x.height}`
  const sized = judge(...sides, (a, b) => size(a) === size(b))
  if (sized) return { [sized]: `size ${[...new Set(all.map(size))].join(' or ')}` }
  const areas = {}
  for (let at = 0; at < width * height; at++) {
    const near = (a, b) => [0, 1, 2].every((c) => Math.abs(a.data[at * a.size + c] - b.data[at * b.size + c]) <= 1)
    if (all.every((x) => near(all[0], x))) continue
    let is = judge(...sides, near)
    // A mark that moves by itself is seldom twice the same: both sides vary, and one has no look that comes in half of its plays.
    const mostly = (side, part) => side.some((x) => side.filter((y) => near(x, y)).length >= side.length * part)
    if (is === 'found' && !sides.some((side) => mostly(side, 1)) && !sides.every((side) => mostly(side, 0.5))) is = 'unsteady'
    if (!is) continue
    const area = (areas[is] ??= { n: 0, left: Infinity, top: Infinity, right: 0, bottom: 0 }), x = at % width, y = (at - x) / width
    area.n++; area.left = Math.min(area.left, x); area.right = Math.max(area.right, x); area.top = Math.min(area.top, y); area.bottom = Math.max(area.bottom, y)
  }
  // Chrome draws the edge of a round corner now this way, now that: a few pixels in some plays are its own.
  if (areas.varies?.n <= 4) {
    areas.unsteady ??= areas.varies
    delete areas.varies
  }
  return Object.fromEntries(Object.entries(areas).map(([is, { n, left, right, top, bottom }]) => [is, `${n} pixels, x ${left}-${right}, y ${top}-${bottom}`]))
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
function facts({ exit, steps }) {
  const all = new Map([['end', { kind: 'how the scene ends', value: exit }]])
  const prefix = (tab) => tab > 1 ? `tab ${tab} ` : ''
  const seen = {}
  steps.forEach((s, i) => {
    if (!s.picture || !s.tree?.length) throw new Error(`No picture or tree of step ${i}: ${s.step}`)
    const step = prefix(s.tab) + s.step, n = (seen[step] = (seen[step] ?? 0) + 1)
    const where = `${step}${n > 1 ? ' #' + n : ''}`
    for (const [kind, value] of [['picture', s.picture], ['tree', s.tree], ['focus', s.focus], ['current', s.current], ['scroll', s.scroll], ['restless', s.restless]]) all.set(`${kind} after ${where}`, { kind, value, i })
  })
  // Said and sent have no exact step: a timer can carry one over to the next.
  const nameOf = (m) => m.name ?? m.split(' ', m.startsWith('settings') ? 2 : 1).join(' ')
  const tabs = Map.groupBy(steps, (s) => s.tab ?? 1)
  if (!tabs.has(1)) tabs.set(1, [])
  for (const [tab, records] of tabs) {
    all.set(prefix(tab) + 'said', { kind: 'said', value: records.flatMap((s) => s.said) })
    for (const [name, of] of Map.groupBy(records.flatMap((s) => s.sent), nameOf)) {
      // Within each tab only the last write to a key is kept.
      all.set(prefix(tab) + 'sent ' + name, { kind: 'sent', value: of[0].name ? [...new Map(of.map((m) => [m.key, m.value])).values()] : of })
    }
  }
  return all
}

/** The facts that differ, by judge's words. What is `unsteady` was not compared. */
export function differences(olds, news) {
  const [a, b] = [olds, news].map((plays) => plays.map(facts))
  const same = (x, y) => JSON.stringify(x?.value) === JSON.stringify(y?.value)
  // After the last try: no two plays of one side are alike.
  const restless = (plays) => plays.length >= TRIES && !plays.some((v, i) => plays.some((w, j) => i < j && same(v, w)))
  const all = { found: [], varies: [], unsteady: [] }
  // A record that is missing on both sides would be no difference, and what showed there was not seen. A scene that gives up has its last one.
  const cut = [olds, news].map((plays) => plays.filter(({ exit, steps }) => !ended(steps) || exit.includes('Not recorded')).length)
  if (cut.some(Boolean)) all.found.push({ name: 'the recorder', old: { value: `failed in ${cut[0]} of ${olds.length} plays` }, new: { value: `failed in ${cut[1]} of ${news.length}` } })
  for (const name of new Set([...a, ...b].flatMap((m) => [...m.keys()]))) {
    const [x, y] = [a, b].map((plays) => plays.map((m) => m.get(name)))
    if ([...x, ...y].every((v) => v?.kind === 'picture')) {
      for (const [is, where] of Object.entries(pictureDiff(...[x, y].map((plays) => plays.map((v) => v.value))))) all[is].push({ name, where, old: x[0], new: y.find((v) => !same(v, x[0])) ?? y[0] })
      continue
    }
    let is = judge(x, y, same)
    if (is === 'found' && restless(x) && restless(y)) is = 'unsteady'
    // Taken while both pages still changed: alike by chance, and what came after was not seen.
    if (!is && x[0]?.kind === 'restless' && x[0].value) is = 'unsteady'
    if (is) all[is].push({ name, old: x[0], new: y.find((v) => !same(v, x[0])) ?? y[0] })
  }
  return all
}

/** The bundled editor with the recorder told of each module that it imports only when it needs it: no page can see that by itself. */
export const told = (main) => main.replace(/\bimport\(\s*("[^"]*\/vendor\/[^"]*")\s*\)/g, '(globalThis.__trace?.module ?? ((loaded) => loaded))(import($1))')

function checkout(of, name, temp) {
  const dir = join(temp, name), folder = existsSync(join(of, 'orca-plugin.json'))
  if (!folder) execFileSync('git', ['rev-parse', '--verify', '--quiet', of + '^{commit}'], { cwd: root })
  mkdirSync(dir)
  if (folder) {
    const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: of, encoding: 'utf8' }).split('\0').filter((f) => f && existsSync(join(of, f)))
    for (const file of files) cpSync(join(of, file), join(dir, file))
  } else execFileSync('sh', ['-c', 'git archive "$1" | tar x -C "$2"', '-', of, dir], { cwd: root })
  // Its own build script (the entry's name may change), then this checkout's scenes. Only the script of an older commit, with esbuild, reads the flags.
  execFileSync('sh', ['scripts/shots/build.sh', '--external:./vendor/monaco/monaco.js', '--log-override:tsconfig.json=silent'], { cwd: dir, stdio: 'inherit', env: { ...process.env, SHOTS_DIR: '.shots' } })
  const main = join(dir, '.shots/main.js')
  writeFileSync(main, told(readFileSync(main, 'utf8')))
  rmSync(join(dir, 'scripts/shots'), { recursive: true })
  cpSync(import.meta.dirname, join(dir, 'scripts/shots'), { recursive: true })
  return dir
}

async function play(dir, command, to, ownHome) {
  const temp = mkdtempSync(join(tmpdir(), 'verdict-play-'))
  const home = join(temp, 'home')
  mkdirSync(home)
  mkdirSync(to, { recursive: true })
  const { status, signal, stdout } = await new Promise((done) => {
    const child = execFile('sh', ['-c', `exec env ${command} 2>&1`], {
      cwd: dir, encoding: 'utf8', timeout: 1_800_000, maxBuffer: Infinity,
      env: { ...process.env, TRACE: to, SHOTS_DIR: '.shots', TMPDIR: temp, SCENE_HOME: home, npm_config_cache: process.env.npm_config_cache ?? join(homedir(), '.npm'), ...(ownHome && { HOME: home }) }
    }, (_, stdout) => done({ status: child.exitCode, signal: child.signalCode, stdout }))
  })
  try { rmSync(temp, { recursive: true, force: true }) } catch {}
  const file = join(to, 'steps.json')
  const steps = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  steps.forEach((s, i) => { s.picture = existsSync(join(to, i + '.png')) ? readFileSync(join(to, i + '.png')).toString('base64') : undefined })
  const error = /^(?:\w*Error.*|FAIL.*|Timed out.*)$/m.exec(stdout)?.[0].replaceAll(dir, '').replace(/[\d.]+/g, 'N')
  return { exit: status === 0 ? 'passes' : `fails: ${signal ?? error ?? 'exit ' + status}`, steps, to, log: stdout }
}

/** Whether every play of the new side drew its first diff later than every one of the old: one slow play is the machine. */
export const later = (olds, news) => {
  const [a, b] = [Math.max(...olds), Math.min(...news)]
  return Number.isFinite(b - a) && b > a * 1.3 && b - a > 100
}

/** The scenes with these words, or all; `refresh-pinned worker` ends before there is a page. */
export const choose = (scenes, words) => scenes.filter(({ command }) => command.includes('real.mjs') &&
  !command.endsWith('refresh-pinned worker') && (words[0] === 'all' || words.every((word) => command.split(/\s+/).includes(word))))

const at = (command, theme, width) => command.replace(/\b(?:THEME|W)=\S+ /g, '').replace(/\bnode /, `THEME=${theme} W=${width} node `)
/** `own` is the theme and width scenes.txt gives, real.mjs's defaults without. Many scenes hold only at that width. */
export const atOwn = (command) => at(command, /\bTHEME=(\S+)/.exec(command)?.[1] ?? 'dark', /\bW=(\S+)/.exec(command)?.[1] ?? 1400)
/** Each scene at each size, once. */
export const atSizes = (scenes, sizes = ['own', 'dark-1400', 'light-1400', 'dark-320', 'light-320']) =>
  [...new Set(sizes.flatMap((size) => scenes.map((command) => size === 'own' ? atOwn(command) : at(command, ...size.split('-')))))]

export const summary = ({ bad, short, of, skipped }) => `${bad ? `${bad} differences` : 'No difference in what was compared'}; ${short} of ${of} scenes cut short, ${skipped} facts not compared`

/** 2: nothing differs, but not all was compared. */
export const exitCode = ({ bad, short, skipped }) => (bad ? 1 : short || skipped ? 2 : 0)

const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1]

if (import.meta.main) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--')), [old, next, ...words] = args
  const option = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3), list = option('plan')
  if (!next || !(words.length || list)) throw new Error('Usage: node scripts/shots/compare.mjs <old> <new> <words of a scene | all> [--size=own,dark-1400,light-1400,dark-320,light-320]')
  const entries = parse(readFileSync(join(import.meta.dirname, 'scenes.txt'), 'utf8'))
  const scenes = choose(entries, list ? ['all'] : words).map(({ command }) => command)
  const own = scenes.map(atOwn), plan = list ? JSON.parse(readFileSync(list, 'utf8')) : atSizes(scenes, option('size')?.split(','))
  if (!plan.length) throw new Error('No scene has all of: ' + words.join(' '))
  const temp = mkdtempSync(join(tmpdir(), 'verdict-compare-')), out = resolve(root, option('out') ?? '.shots/compare')
  process.on('exit', () => rmSync(temp, { recursive: true, force: true }))
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const dirs = [old, next].map((of, i) => checkout(existsSync(of) && statSync(of).isDirectory() ? resolve(of) : of, ['old', 'new'][i], temp))
  const drawn = [[], []], ownSteps = new Map(), scene = (command) => command.replace(/\b(?:THEME|W)=\S+ /g, '')
  const ownHomes = new Set(entries.filter(({ ownHome }) => ownHome).map(({ command }) => scene(command)))
  const results = []
  let bad = 0, short = 0, skipped = 0
  for (const [i, command] of plan.entries()) {
    const plays = [[], []], start = Date.now()
    const again = async (side) => plays[side].push(await play(dirs[side], command, join(temp, `${i}-${side}-${plays[side].length}`), ownHomes.has(scene(command))))
    let result, late
    const compare = () => {
      result = differences(...plays)
      late = later(...plays.map((list) => list.flatMap(({ steps }) => steps.find((s) => s.drawn)?.drawn ?? [])))
      return result.found.length || result.varies.length || late
    }
    // A difference counts when it comes back every time. Both sides at once: half the time, and the machine is as busy for each.
    for (let n = 0; n < TRIES && (!n || compare()); n++) await Promise.all([again(0), again(1)])
    // Does the old side do it too, only more seldom?
    while (compare() && plays[0].length < TRIES * 2) await again(0)
    plays.forEach((list, side) => list.forEach(({ steps }) => { const at = steps.find((s) => s.drawn)?.drawn; if (at) drawn[side].push(at) }))
    const first = plays[0].find((p) => p.exit === 'passes') ?? plays[0][0], ends = first.exit === 'passes', { found, varies, unsteady } = result
    if (own.includes(command)) ownSteps.set(scene(command), first.steps.length)
    const restless = Math.max(...plays.flat().map(({ steps }) => steps.filter((s) => s.restless).length))
    const is = found.length ? 'DIFFERENT' : varies.length ? 'NOW VARIES' : late ? 'LATER' : ends ? 'same' : 'CUT SHORT'
    console.log(`${is.padEnd(10)} ${command} (${[
      ends ? `${first.steps.length} records` : `${first.steps.length} of ${ownSteps.get(scene(command)) ?? 'an unknown number of'} records`, first.exit,
      ...(restless ? [`${restless} records taken while the page still changed`] : []),
      ...(unsteady.length ? ['not compared, it varies on the old side too: ' + unsteady.map(({ name, where }) => name + (where ? ` (${where})` : '')).join(', ')] : [])
    ].join('; ')})`)
    // On the old side a scene must hold where scenes.txt runs it; at another width it may give up, and is the same only until then.
    const broken = !first.steps.length || (!ends && own.includes(command))
    if (broken) {
      bad++
      console.log('  the scene does not hold on the old side; the end of what it printed:\n' + first.log.trim().split('\n').slice(-30).map((l) => '    ' + l.slice(0, 300)).join('\n'))
      if (first.steps.length) writeFileSync(join(out, `${i}-last-old.png`), first.steps.at(-1).picture, 'base64')
    }
    else if (!ends) short++
    if (found.length || varies.length || late) bad++
    if (late) console.log('  the first diff is drawn later in every play')
    skipped += unsteady.length
    const entries = (list) => list.map(({ name, where }) => ({ name, where }))
    results.push({ command, is: broken ? 'DOES NOT HOLD' : is, bad: Boolean(broken || found.length || varies.length || late), records: first.steps.length, exit: first.exit, seconds: Math.round((Date.now() - start) / 1000), plays: plays.flat().length, different: entries([...found, ...varies]), skipped: entries(unsteady) })
    writeFileSync(join(out, 'results.json'), JSON.stringify(results))
    for (const [is, list] of [['', found], ['only in some plays, ', varies], ['not compared, ', unsteady.filter(({ where }) => !where)]]) {
      for (const { name, old: a, new: b, where } of list.slice(0, 12)) {
        let what = `${JSON.stringify(a?.value)?.slice(0, 300) ?? 'absent'} is now ${JSON.stringify(b?.value)?.slice(0, 300) ?? 'absent'}`
        if (where) {
          const file = `${i}-${a.i}`
          writeFileSync(join(out, file + '-old.png'), a.value, 'base64')
          writeFileSync(join(out, file + '-new.png'), b.value, 'base64')
          what = `${where} (${relative(root, out)}/${file}-old.png, -new.png)`
        } else if ((a ?? b)?.kind === 'picture') what = 'not in every play'
        else if (Array.isArray(a?.value) && Array.isArray(b?.value)) what = '\n      ' + lines(a.value, b.value)
        console.log(`  ${is}${name}: ${what}`)
      }
      if (list.length > 12) console.log(`  and ${list.length - 12} more`)
    }
    for (const { to } of plays.flat()) rmSync(to, { recursive: true, force: true })
  }
  const time = (list) => (list.length ? Math.round(median(list)) + ' ms' : 'not measured')
  console.log(`First drawn diff, median of ${drawn[0].length} and ${drawn[1].length} plays: ${time(drawn[0])}, now ${time(drawn[1])}`)
  console.log(summary({ bad, short, of: plan.length, skipped }))
  process.exitCode = exitCode({ bad, short, skipped })
}
