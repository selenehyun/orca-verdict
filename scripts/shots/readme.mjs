// Every image in README.md and orca-plugin.json (the icon aside), drawn from seeded samples in headless Chrome.
// Run through scripts/docs.mjs: it writes them, or with --check compares them.
import { execFile, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { release } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const root = join(import.meta.dirname, '..', '..')
const out = join(root, '.shots')
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
/** The same screen draws byte for byte the same; this only forgives a few stray edge pixels. */
const MAX_PIXELS = 10

const SCENES = [
  { name: 'screenshot', file: 'examples/sample-en.orcareview', ready: 'article.card' },
  { name: 'pr', file: 'scripts/shots/readme-pr.orcareview', ready: '.gh-thread', env: { GH: 'remote', REC: 'readme-pr.rec.json' } }
]
const SHOTS = SCENES.flatMap((s) => ['dark', 'light'].map((theme) => ({ ...s, theme, path: `assets/${s.name}-${theme}.png` })))
export const IMAGES = SHOTS.map((s) => s.path)

// Only these reach the screen: main.js is the bundled editor, so a worker, MCP or docs change leaves it alone.
function inputsKey() {
  const hash = createHash('sha256').update(release()).update(execFileSync(CHROME, ['--version']))
  const vendor = readdirSync(join(root, 'vendor'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).sort()
  const harness = ['index.html', 'stub.js', 'gh-stub.js', 'drive.js', 'check.js', 'real.mjs', 'readme.mjs', 'readme-pr.rec.json'].map((f) => join(root, 'scripts/shots', f))
  for (const f of [join(out, 'main.js'), ...harness, ...SCENES.map((s) => join(root, s.file)), ...vendor]) hash.update(readFileSync(f))
  for (const p of IMAGES) try { hash.update(readFileSync(join(root, p))) } catch { hash.update('missing') }
  return hash.digest('hex')
}

async function draw(s) {
  const env = { ...process.env, W: '1440', DSF: '1', LOC: 'en', THEME: s.theme, GH: '', ...s.env }
  const shot = join(out, `readme-${s.name}-${s.theme}.png`)
  const { stdout } = await promisify(execFile)(process.execPath, [join(root, 'scripts/shots/real.mjs'), 'quiet', `../../${s.file}`, 'split', 'readme', s.ready, shot, join(root, s.path)], { env })
  const differ = Number(/DIFFER (-?\d+)/.exec(stdout)?.[1] ?? NaN)
  if (Number.isNaN(differ)) throw new Error(`${s.path}: no answer from real.mjs: ${stdout}`)
  return { path: s.path, shot, differ, stale: differ < 0 || differ > MAX_PIXELS }
}

/** Draws the images and returns a line per stale one; `write` replaces those. Skips the drawing when nothing that
 *  reaches the screen, nor the images, changed since the last clean run in this checkout. */
export async function images({ write }) {
  mkdirSync(out, { recursive: true })
  execFileSync('sh', [join(root, 'scripts/shots/build.sh')], { stdio: ['ignore', 'ignore', 'pipe'] })
  const seen = join(out, 'readme-images-ok')
  try { if (readFileSync(seen, 'utf8') === inputsKey()) return [] } catch {}
  const results = await Promise.all(SHOTS.map(async (s) => {
    const first = await draw(s)
    // Drawn again before it counts: a busy machine can catch a screen that was still loading.
    return first.stale ? draw(s) : first
  }))
  const stale = results.filter((r) => r.stale)
  if (write) for (const r of stale) copyFileSync(r.shot, join(root, r.path))
  if (write || !stale.length) writeFileSync(seen, inputsKey())
  return stale.map((r) => `${r.path} is out of date (${r.differ < 0 ? 'new or another size' : `${r.differ} pixels differ`}; now: .shots/${r.shot.split('/').at(-1)})`)
}
