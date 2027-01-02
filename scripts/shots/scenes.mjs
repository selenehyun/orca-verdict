// Runs the scenes of scenes.txt: node scripts/shots/scenes.mjs [shard/shards] [--parallel]
// SCENES='last-decision,viewed' takes only the scenes whose command matches one of these regular expressions.
// `node scripts/shots/scenes.mjs plan` runs nothing: it lists the scenes, and tells the GitHub workflow how many jobs they need.
// Goes on after a failure and keeps each failed scene's log and pictures in .shots/failed/.
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, closeSync, copyFileSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..', '..')

export const parse = (text) => text.split('\n').filter((line) => line.trim() && !line.startsWith('#')).map((line) => {
  const [, seconds, solo, ownHome, command] = /^(\d+)(!?)(@?) (.+)$/.exec(line) ?? []
  if (!command) throw new Error(`scenes.txt: put the measured seconds before the command: ${line}`)
  return { seconds: Number(seconds), command, solo: Boolean(solo), ownHome: Boolean(ownHome) }
})

/** The scenes that match one of the comma-separated patterns, or all without any. Each pattern must match, so a typo never passes as a green run. */
export function choose(scenes, patterns, where = 'in scenes.txt') {
  if (!patterns) return scenes
  const wanted = patterns.split(',').map((pattern) => pattern.trim())
  if (wanted.includes('')) throw new Error(`An empty scene pattern in "${patterns}"`)
  const matches = (pattern, { command }) => new RegExp(pattern).test(command)
  const lost = wanted.filter((pattern) => !scenes.some((scene) => matches(pattern, scene)))
  if (lost.length) throw new Error(`No scene ${where} matches: ${lost.join(', ')}`)
  return scenes.filter((scene) => wanted.some((pattern) => matches(pattern, scene)))
}

/** About five minutes of scenes per job, in 12 jobs at most. */
export const jobs = (scenes) => Math.min(12, Math.ceil(scenes.reduce((sum, scene) => sum + scene.seconds, 0) / 300))

export function sceneBudget(value, now = Date.now()) {
  if (value === undefined) return Infinity
  const deadline = Number(value)
  if (!Number.isSafeInteger(deadline)) throw new Error('Invalid SCENES_DEADLINE')
  const remaining = deadline - now
  if (remaining <= 0) throw new Error('Shard deadline passed during setup')
  if (remaining > 2_147_483_647) throw new Error('SCENES_DEADLINE exceeds the maximum timer delay')
  return remaining
}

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

export async function runScenes(scenes, workers, run, deadline = Infinity) {
  const results = []
  const solo = ([, scene]) => workers > 1 && scene.solo
  for (const [i, scene] of scenes.entries().filter(solo)) {
    if (Date.now() >= deadline) break
    results[i] = await run(scene, i)
  }
  const queued = scenes.entries().filter((entry) => !solo(entry))
  await Promise.all(Array.from({ length: workers }, async () => {
    for (const [i, scene] of queued) {
      if (Date.now() >= deadline) break
      results[i] = await run(scene, i)
    }
  }))
  return results
}

export async function runScene({ command, ownHome }, name, output, timeout = 300_000, deadline = Infinity) {
  const temp = mkdtempSync(join(tmpdir(), 'verdict-scene-'))
  const home = join(temp, 'home')
  const shots = join(output, 'failed', name)
  const log = join(shots, 'log.txt')
  mkdirSync(home)
  mkdirSync(shots, { recursive: true })
  try {
    console.log(`START ${name} ${command}`)
    copyFileSync(join(output, 'main.js'), join(shots, 'main.js'))
    const start = Date.now()
    const fd = openSync(log, 'w')
    const child = spawn('sh', ['-c', `exec env ${command}`], {
      cwd: root, stdio: ['ignore', fd, fd],
      env: { ...process.env, SHOTS_DIR: shots, TMPDIR: temp, SCENE_HOME: home, npm_config_cache: process.env.npm_config_cache ?? join(homedir(), '.npm'), ...(ownHome && { HOME: home }) }
    })
    closeSync(fd)
    let timedOut = false
    let endedByDeadline = false
    let force
    const cutoff = Number.isFinite(deadline) ? setTimeout(() => {
      endedByDeadline = true
      child.kill()
      force = setTimeout(() => child.kill('SIGKILL'), 5000)
    }, Math.max(0, deadline - Date.now())) : undefined
    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, timeout)
    const reason = await new Promise((done) => {
      child.once('error', (error) => done(error.message))
      child.once('exit', (code, signal) => done(signal ?? (code === 0 ? '' : String(code))))
    })
    clearTimeout(timer)
    clearTimeout(cutoff)
    clearTimeout(force)
    const ok = !endedByDeadline && !timedOut && !reason
    const line = `${ok ? 'PASS' : 'FAIL'} ${Math.ceil((Date.now() - start) / 1000)} ${command}`
    appendFileSync(log, `\n${line}${ok ? '' : ` (${endedByDeadline ? 'shard deadline' : timedOut ? 'timeout' : reason})`}\n`)
    console.log(readFileSync(log, 'utf8'))
    if (ok) rmSync(shots, { recursive: true, force: true })
    return { line, ok }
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
  const name = (i) => `${shard}-${i + 1}`
  scenes.forEach(({ command }, i) => console.log(`PLAN ${name(i)} ${command}`))
  const now = Date.now()
  const remaining = sceneBudget(process.env.SCENES_DEADLINE, now)
  const deadline = now + remaining
  const output = join(root, '.shots')
  rmSync(join(output, 'failed'), { recursive: true, force: true })
  execFileSync('sh', ['scripts/shots/build.sh'], {
    cwd: root, stdio: 'inherit', env: { ...process.env, SHOTS_DIR: output },
    ...(Number.isFinite(remaining) && { timeout: remaining, killSignal: 'SIGKILL' })
  })
  const results = (await runScenes(scenes, process.argv[3] === '--parallel' ? 3 : 1, (scene, i) => runScene(scene, name(i), output, undefined, deadline), deadline)).filter(Boolean)
  console.log(results.map((r) => r.line).join('\n'))
  const failed = results.filter((r) => !r.ok)
  console.log(`${results.length - failed.length} of ${scenes.length} scenes passed`)
  if (results.length !== scenes.length) console.error(`Expected ${scenes.length} scene results, got ${results.length}`)
  if (failed.length || !scenes.length || results.length !== scenes.length) process.exitCode = 1
}
