// Runs the scenes of scenes.txt one after another: node scripts/shots/scenes.mjs [shard/shards]
// SCENES='last-decision,viewed' takes only the scenes whose command matches one of these regular expressions.
// `node scripts/shots/scenes.mjs plan` runs nothing: it lists the scenes, and tells the GitHub workflow how many jobs they need.
// Goes on after a failure and keeps each failed scene's log and pictures in .shots/failed/.
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..', '..')

export const parse = (text) => text.split('\n').filter((line) => line.trim() && !line.startsWith('#')).map((line) => {
  const [, seconds, command] = /^(\d+) (.+)$/.exec(line) ?? []
  if (!command) throw new Error(`scenes.txt: put the measured seconds before the command: ${line}`)
  return { seconds: Number(seconds), command }
})

/** The scenes that match one of the comma-separated patterns, or all without any. Each pattern must match, so a typo never passes as a green run. */
export function choose(scenes, patterns) {
  if (!patterns) return scenes
  const wanted = patterns.split(',').map((pattern) => pattern.trim())
  if (wanted.includes('')) throw new Error(`An empty scene pattern in "${patterns}"`)
  const lost = wanted.filter((pattern) => !scenes.some((scene) => new RegExp(pattern).test(scene.command)))
  if (lost.length) throw new Error(`No scene in scenes.txt matches: ${lost.join(', ')}`)
  return scenes.filter((scene) => wanted.some((pattern) => new RegExp(pattern).test(scene.command)))
}

/** About five minutes of scenes per job, in 12 jobs at most. */
export const jobs = (scenes) => Math.min(12, Math.ceil(scenes.reduce((sum, scene) => sum + scene.seconds, 0) / 300))

/** Longest first, each to the shard with the least work so far. */
export function split(scenes, shards) {
  const all = Array.from({ length: shards }, () => ({ seconds: 0, scenes: [] }))
  for (const scene of scenes.toSorted((a, b) => b.seconds - a.seconds)) {
    const least = all.reduce((a, b) => (b.seconds < a.seconds ? b : a))
    least.seconds += scene.seconds
    least.scenes.push(scene)
  }
  return all.map((shard) => shard.scenes)
}

function run({ command }, name) {
  const temp = mkdtempSync(join(tmpdir(), 'verdict-scene-'))
  const home = join(temp, 'home')
  mkdirSync(home)
  const start = Date.now()
  const { status, signal, stdout } = spawnSync('sh', ['-c', `exec env ${command} 2>&1`], {
    cwd: root, encoding: 'utf8', timeout: 300_000, maxBuffer: Infinity,
    env: { ...process.env, SHOTS_DIR: '.shots', TMPDIR: temp, SCENE_HOME: home }
  })
  const line = `${status === 0 ? 'PASS' : 'FAIL'} ${Math.ceil((Date.now() - start) / 1000)} ${command}`
  console.log(`${stdout}${line}${signal ? ` (${signal})` : ''}\n`)
  if (status !== 0) {
    const out = join(root, '.shots/failed', name)
    mkdirSync(out, { recursive: true })
    writeFileSync(join(out, 'log.txt'), stdout + line)
    for (const file of readdirSync(join(root, '.shots'))) {
      const path = join(root, '.shots', file)
      if (file.endsWith('.png') && statSync(path).mtimeMs >= start) copyFileSync(path, join(out, file))
    }
  }
  // shortcut: Chrome may still be writing here as it dies, so this can leave the temp folder behind.
  try { rmSync(temp, { recursive: true, force: true }) } catch {}
  return { line, ok: status === 0 }
}

if (import.meta.main === undefined) throw new Error('scenes.mjs needs Node 24.2 or later')
if (import.meta.main) {
  const all = parse(readFileSync(join(import.meta.dirname, 'scenes.txt'), 'utf8'))
  const chosen = choose(all, process.env.SCENES)
  if (process.argv[2] === 'plan') {
    const list = `${chosen.length} of ${all.length} scenes in ${jobs(chosen)} job(s):\n\n\`\`\`\n${chosen.map((scene) => scene.command).join('\n')}\n\`\`\`\n`
    console.log(list)
    if (process.env.GITHUB_ACTIONS) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, list)
      appendFileSync(process.env.GITHUB_OUTPUT, `shards=${JSON.stringify(Array.from({ length: jobs(chosen) }, (_, i) => i + 1))}\n`)
    }
    process.exit()
  }
  const [, shard, shards] = /^([1-9]\d*)\/([1-9]\d*)$/.exec(process.argv[2] ?? '1/1') ?? []
  if (!shard || Number(shard) > Number(shards)) throw new Error('Usage: node scripts/shots/scenes.mjs [shard/shards | plan]')
  const scenes = split(chosen, Number(shards))[shard - 1]
  rmSync(join(root, '.shots/failed'), { recursive: true, force: true })
  // External imports must resolve from the browser's /.shots/ URL.
  execFileSync('sh', ['scripts/shots/build.sh', '--external:./vendor/monaco/monaco.js'], { cwd: root, stdio: 'inherit', env: { ...process.env, SHOTS_DIR: '.shots' } })
  const results = scenes.map((scene, i) => run(scene, `${shard}-${i + 1}`))
  console.log(results.map((r) => r.line).join('\n'))
  const failed = results.filter((r) => !r.ok)
  console.log(`${results.length - failed.length} of ${results.length} scenes passed`)
  if (failed.length || !results.length) process.exitCode = 1
}
