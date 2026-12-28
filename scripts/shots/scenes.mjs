// Runs the scenes of scenes.txt: node scripts/shots/scenes.mjs [shard/shards] [--parallel]
// SCENES='last-decision,viewed' takes only the scenes whose command matches one of these regular expressions.
// `node scripts/shots/scenes.mjs plan` runs nothing: it lists the scenes, and tells the GitHub workflow how many jobs they need.
// Goes on after a failure and keeps each failed scene's log and pictures in .shots/failed/.
import { execFile, execFileSync } from 'node:child_process'
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..', '..')

export const parse = (text) => text.split('\n').filter((line) => line.trim() && !line.startsWith('#')).map((line) => {
  const [, seconds, solo, command] = /^(\d+)(!?) (.+)$/.exec(line) ?? []
  if (!command) throw new Error(`scenes.txt: put the measured seconds before the command: ${line}`)
  return { seconds: Number(seconds), command, solo: Boolean(solo) }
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

export async function runScenes(scenes, workers, run) {
  const results = []
  const queued = scenes.entries().filter(([, scene]) => !scene.solo)
  for (const [i, scene] of scenes.entries()) {
    if (workers === 1 || scene.solo) results[i] = await run(scene, i)
  }
  if (workers === 1) return results
  await Promise.all(Array.from({ length: workers }, async () => {
    for (const [i, scene] of queued) results[i] = await run(scene, i)
  }))
  return results
}

async function run({ command }, name) {
  const temp = mkdtempSync(join(tmpdir(), 'verdict-scene-'))
  const home = join(temp, 'home')
  const shots = join(temp, 'shots')
  mkdirSync(home)
  mkdirSync(shots)
  try {
    copyFileSync(join(root, '.shots/main.js'), join(shots, 'main.js'))
    const start = Date.now()
    const { error, stdout, stderr } = await new Promise((done) => execFile('sh', ['-c', `exec env ${command} 2>&1`], {
      cwd: root, encoding: 'utf8', timeout: 300_000, maxBuffer: Infinity,
      env: { ...process.env, SHOTS_DIR: shots, TMPDIR: temp, SCENE_HOME: home }
    }, (error, stdout, stderr) => done({ error, stdout, stderr })))
    const line = `${error ? 'FAIL' : 'PASS'} ${Math.ceil((Date.now() - start) / 1000)} ${command}`
    const log = `${stdout}${stderr}${line}${error ? ` (${error.signal ?? error.code})` : ''}`
    console.log(`${log}\n`)
    if (error) {
      const out = join(root, '.shots/failed', name)
      mkdirSync(out, { recursive: true })
      writeFileSync(join(out, 'log.txt'), log)
      for (const file of readdirSync(shots)) {
        if (file.endsWith('.png')) copyFileSync(join(shots, file), join(out, file))
      }
    }
    return { line, ok: !error }
  } finally {
    // shortcut: Chrome may still be writing here as it dies, so this can leave the temp folder behind.
    try { rmSync(temp, { recursive: true, force: true }) } catch {}
  }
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
  if (!shard || Number(shard) > Number(shards)) throw new Error('Usage: node scripts/shots/scenes.mjs [shard/shards | plan] [--parallel]')
  const scenes = split(chosen, Number(shards))[shard - 1]
  rmSync(join(root, '.shots/failed'), { recursive: true, force: true })
  execFileSync('sh', ['scripts/shots/build.sh'], { cwd: root, stdio: 'inherit', env: { ...process.env, SHOTS_DIR: '.shots' } })
  const results = await runScenes(scenes, process.argv[3] === '--parallel' ? 3 : 1, (scene, i) => run(scene, `${shard}-${i + 1}`))
  console.log(results.map((r) => r.line).join('\n'))
  const failed = results.filter((r) => !r.ok)
  console.log(`${results.length - failed.length} of ${results.length} scenes passed`)
  if (failed.length || !results.length) process.exitCode = 1
}
