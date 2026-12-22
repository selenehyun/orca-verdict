import { REVIEW_EXT } from '../../src/build.mjs'
// Draws assets/screenshot-{dark,light}.png and assets/pr-{dark,light}.png from seeded samples in headless Chrome.
// Run through scripts/docs.mjs: it writes them, or with --check compares them.
import { execFile, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { release } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

const root = join(import.meta.dirname, '..', '..')
// A relative SHOTS_DIR is the checkout's, as build.sh reads it.
const out = resolve(root, process.env.SHOTS_DIR || '.shots')
/** The same screen draws byte for byte the same; this only forgives a few stray edge pixels. */
const MAX_PIXELS = 10

const SCENES = [
  { name: 'screenshot', file: `examples/sample-en${REVIEW_EXT}`, ready: 'article.card', walk: true },
  { name: 'pr', file: `scripts/shots/readme-pr${REVIEW_EXT}`, ready: '.gh-thread', env: { GH: 'remote', REC: 'readme-pr.rec.json' } }
]
const SHOTS = SCENES.flatMap((s) => ['dark', 'light'].map((theme) => ({ ...s, theme, path: `assets/${s.name}-${theme}.png` })))
export const IMAGES = SHOTS.map((s) => s.path)

// Only these reach the screen: main.js is the bundled editor, so a worker, MCP or docs change leaves it alone.
function inputsKey() {
  const hash = createHash('sha256').update(release()).update(execFileSync('sh', [join(import.meta.dirname, 'chrome.sh'), '--version']))
  const vendor = readdirSync(join(root, 'vendor'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).sort()
  const harness = ['index.html', 'stub.js', 'gh-stub.js', 'chrome.sh', 'real.mjs', 'readme.mjs', 'readme-pr.rec.json'].map((f) => join(root, 'scripts/shots', f))
  for (const f of [join(out, 'main.js'), ...harness, ...SCENES.map((s) => join(root, s.file)), ...vendor]) hash.update(readFileSync(f))
  for (const p of IMAGES) try { hash.update(readFileSync(join(root, p))) } catch { hash.update('missing') }
  return hash.digest('hex')
}

async function draw(s) {
  // Not the caller's whole environment: real.mjs reads names such as DEBUG, WRAP and COLOR from it.
  const { PATH, HOME, TMPDIR, CHROME } = process.env
  const env = { PATH, HOME, TMPDIR, SHOTS_DIR: out, CHROME, W: '1440', DSF: '1', LOC: 'en', THEME: s.theme, GH: '', ...s.env }
  const shot = join(out, `readme-${s.name}-${s.theme}.png`)
  const args = [join(root, 'scripts/shots/real.mjs'), 'active', `../../${s.file}`, 'split', 'readme', s.ready, shot, join(root, s.path)]
  if (s.walk) args.push('walk')
  const { stdout } = await promisify(execFile)(process.execPath, args, { env })
  const differ = Number(/DIFFER (-?\d+)/.exec(stdout)?.[1] ?? NaN)
  if (Number.isNaN(differ)) throw new Error(`${s.path}: no answer from real.mjs: ${stdout}`)
  return { path: s.path, shot, differ, stale: differ < 0 || differ > MAX_PIXELS, bytes: readFileSync(shot) }
}

/** A difference counts only once two draws in a row agree: a busy machine can fail one or catch it still loading. */
async function settled(s) {
  let last, error
  for (let i = 0; i < 4; i++) {
    const r = await draw(s).catch((e) => ((error = e), undefined))
    if (r && (!r.stale || last?.bytes.equals(r.bytes))) return r
    last = r
  }
  throw error ?? new Error(`${s.path}: no two draws came out the same`)
}

/** Draws the images and returns a line per stale one; `write` replaces those. Skips the drawing when nothing that
 *  reaches the screen, nor the images, changed since the last clean run in this checkout. */
export async function images({ write }) {
  mkdirSync(out, { recursive: true })
  execFileSync('sh', [join(root, 'scripts/shots/build.sh')], { stdio: ['ignore', 'ignore', 'pipe'] })
  const seen = join(out, 'readme-images-ok')
  try { if (readFileSync(seen, 'utf8') === inputsKey()) return [] } catch {}
  const results = await Promise.all(SHOTS.map(settled))
  const stale = results.filter((r) => r.stale)
  if (write) for (const r of stale) copyFileSync(r.shot, join(root, r.path))
  if (write || !stale.length) writeFileSync(seen, inputsKey())
  return stale.map((r) => `${r.path} is out of date (${r.differ < 0 ? 'new or another size' : `${r.differ} pixels differ`}; now: ${r.shot})`)
}
