// Spreads compare.mjs over the jobs of .github/workflows/same-screen.yml, one play of a scene at one size at a time.
// node scripts/shots/compare-jobs.mjs plan | run <job>/<jobs> | summary <folder with every job's results>
// SCENES as in scenes.mjs, RUNS, BASE and HEAD (commits), BASE_TOO=true: the base against itself as well.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { atOwn, atSizes, choose as recorded } from './compare.mjs'
import { choose, parse, split } from './scenes.mjs'

const root = join(import.meta.dirname, '..', '..')
// Comparisons at once in a job, each of two plays: GitHub's machines have four processors.
const LANES = 2

/** Everything to play: `of` is the head or the base, each against the base. */
export function units(text, { scenes, runs, baseToo }) {
  const can = recorded(text, ['all']), seconds = new Map()
  for (const scene of choose(parse(text), scenes)) if (can.includes(scene.command)) for (const command of atSizes([scene.command])) seconds.set(command, scene.seconds)
  if (!seconds.size) throw new Error('compare.mjs can play none of these scenes')
  return (baseToo ? ['head', 'base'] : ['head']).flatMap((of) => Array.from({ length: runs }, (_, i) => i + 1).flatMap((run) => [...seconds].map(([command, s]) => ({ of, run, command, seconds: s }))))
}

/** Few enough for GitHub's limit of 256, and enough that a long one does not hold up the others: the free machine takes the next. */
export const jobs = (all) => Math.min(60, Math.ceil(all.length / LANES))

const nameOf = (command) => command.replace(/\b(?:THEME|W)=\S+ /g, '').replace('node scripts/shots/real.mjs ', '')
const sizeOf = (command) => `${/\bTHEME=(\S+)/.exec(command)[1]} ${/\bW=(\S+)/.exec(command)[1]}`

/** The summary of the run in Markdown, and whether everything was played without a difference. */
export function report(all, results, own = []) {
  const find = (u) => results.find((r) => r.of === u.of && r.run === u.run && r.command === u.command)
  const runs = [...new Set(all.map((u) => u.run))], sides = [...new Set(all.map((u) => u.of))], commands = [...new Set(all.map((u) => u.command))]
  const heads = sides.flatMap((of) => runs.map((run) => ({ of, run })))
  const row = (cells) => `| ${cells.map((c) => String(c).replaceAll('|', '\\|').replaceAll('\n', ' ')).join(' | ')} |`
  const table = (first, rows) => [row([...first, ...heads.map(({ of, run }) => (of === 'base' ? 'base itself, run ' : 'run ') + run)]), row([...first, ...heads].map(() => '---')), ...rows].join('\n')
  const most = (command) => Math.max(0, ...results.filter((r) => nameOf(r.command) === nameOf(command)).map((r) => r.records))
  const cell = (r) => !r ? '**NOT PLAYED**' : r.bad ? `**${r.is}**` : r.is === 'CUT SHORT' ? `cut short, ${r.records} of ${most(r.command)} records` : r.skipped.length ? `same, ${r.skipped.length} not compared` : 'same'
  const scenes = commands.map((command) => row([`\`${nameOf(command)}\``, sizeOf(command) + (own.includes(command) ? ' (own)' : ''), ...heads.map((h) => cell(find({ ...h, command })))]))
  const steps = commands.flatMap((command) => {
    const of = heads.map((h) => find({ ...h, command }))
    return [...new Set(of.flatMap((r) => (r ? [...r.different, ...r.skipped] : []).map((e) => e.name)))].map((name) => row([`\`${nameOf(command)}\``, sizeOf(command), name, ...of.map((r) => {
      const [d, s] = [r?.different, r?.skipped].map((list) => list?.filter((e) => e.name === name) ?? [])
      return [...d.map((e) => `**different** ${e.where ?? ''}`), ...s.map((e) => `not compared ${e.where ?? ''}`)].join('; ').trim() || '–'
    })]))
  })
  const played = all.map(find), bad = played.filter((r) => r?.bad).length, missing = played.filter((r) => !r).length
  const partial = played.filter((r) => r && !r.bad && (r.is === 'CUT SHORT' || r.skipped.length)).length
  const text = [
    `**${bad ? `${bad} plays with a difference (exit 1)` : missing ? 'Not complete' : partial ? 'No difference in what was compared (exit 2)' : 'All the same (exit 0)'}**: ${all.length} plays, ${partial} not compared in full, ${missing} not played.`,
    table(['Scene', 'Size'], scenes),
    ...(steps.length ? ['### Steps that differ or were not compared', table(['Scene', 'Size', 'Step'], steps)] : [])
  ].join('\n\n') + '\n'
  return { text, ok: !bad && !missing }
}

if (import.meta.main) {
  const [what, arg] = process.argv.slice(2), { SCENES, RUNS, BASE, HEAD, BASE_TOO, GITHUB_STEP_SUMMARY, GITHUB_OUTPUT } = process.env
  if (!SCENES || !/^[1-9]$/.test(RUNS ?? '')) throw new Error('Set SCENES, and RUNS from 1 to 9')
  const text = readFileSync(join(import.meta.dirname, 'scenes.txt'), 'utf8')
  const all = units(text, { scenes: SCENES, runs: Number(RUNS), baseToo: BASE_TOO === 'true' })
  if (what === 'plan') {
    const count = jobs(all)
    console.log(`${all.length} plays in ${count} jobs:\n${[...new Set(all.map((u) => u.command))].join('\n')}`)
    if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `jobs=${JSON.stringify(Array.from({ length: count }, (_, i) => i + 1))}\n`)
  } else if (what === 'run') {
    const [job, count] = arg.split('/').map(Number), lanes = split(all, count * LANES), out = join(root, '.shots/jobs')
    rmSync(out, { recursive: true, force: true })
    mkdirSync(join(out, 'results'), { recursive: true })
    await Promise.all(Array.from({ length: LANES }, async (_, i) => {
      const lane = job + i * count
      for (const of of ['head', 'base']) {
        const list = lanes[lane - 1].filter((u) => u.of === of), plan = join(out, `plan-${lane}.json`), pictures = join(out, 'pictures', `${lane}-${of}`), made = join(pictures, 'results.json')
        if (!list.length) continue
        writeFileSync(plan, JSON.stringify(list.map((u) => u.command)))
        const status = await new Promise((done, fail) => spawn(process.execPath, [join(import.meta.dirname, 'compare.mjs'), BASE, of === 'head' ? HEAD : BASE, `--plan=${plan}`, `--out=${pictures}`], { cwd: root, stdio: 'inherit' }).on('error', fail).on('exit', done))
        if (status !== 0 && status !== 2) process.exitCode = 1
        // In the order of the plan, and fewer when it broke off.
        const results = existsSync(made) ? JSON.parse(readFileSync(made, 'utf8')).map((r, n) => ({ ...r, of, run: list[n].run })) : []
        writeFileSync(join(out, 'results', `${lane}-${of}.json`), JSON.stringify(results))
      }
    }))
  } else if (what === 'summary') {
    const results = readdirSync(arg).flatMap((file) => JSON.parse(readFileSync(join(arg, file), 'utf8')))
    const { text: markdown, ok } = report(all, results, recorded(text, ['all']).map(atOwn))
    console.log(markdown + results.toSorted((a, b) => b.seconds - a.seconds).map((r) => `${r.seconds} s, ${r.plays} plays, ${r.records} records: ${r.of} ${r.run} ${r.command}`).join('\n'))
    // GitHub drops a summary over 1 MiB.
    if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `\`${BASE}\` against \`${HEAD}\`\n\n` + (markdown.length < 900_000 ? markdown : markdown.slice(0, 900_000) + '\n\nCut here: the log of this job has all.\n'))
    if (!ok) process.exitCode = 1
  } else throw new Error('Usage: node scripts/shots/compare-jobs.mjs plan | run <job>/<jobs> | summary <folder>')
}
