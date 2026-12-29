// What the frame asks about pictures made with Storybook (src/screen-maker.ts): which changed files have a story, a run, its end.
import type { OrcaWorkerApi } from 'orca/worker'
import { remotesOf } from './agent-session'
import { isTreePath } from './format'
import { partsOf, repoOfRemote } from './gh-model'
import { run } from './git'
import { ghExec, githubCom, PICTURE_BYTES, pictureIn } from './github'
import { localWorkspaces } from './handoff'
import { canJail, MOST_GB } from './jail'
import type { Making, ScreenProject, SymbolWhere } from './protocol'
import { fromCheckout, fromGithub, keyOf, lacks, made, make, MakeError, pictureBytes, tidy } from './screen-maker'
import { sameBuild, screenSetups } from './screen-setup'
import { storiesOf } from './screens'
import type { Source } from './symbols'

export const SCREENS_SETTING = 'screenPictures'
const temporary = /^(?:\/private)?\/(?:(?:var\/)?tmp\/|var\/folders\/[^/]+\/[^/]+\/T\/)/

export function screenRequests(orca: OrcaWorkerApi, sourceOf: (panel: string, where: SymbolWhere) => Promise<Source>, life: AbortSignal, checkoutOf?: (panel: string) => Promise<string | undefined>) {
  /** The runs of this worker, by key; one goes on at a time. */
  const runs = new Map<string, { making: Making; stop: AbortController }>()
  /** The end of the last run. One that was stopped can take some seconds more to end what it started. */
  let ending: Promise<unknown> = Promise.resolve()
  const setups = screenSetups(orca, life)
  void tidy().catch((e: Error) => orca.log(`pictures not tidied: ${e.message}`))

  async function look(panel: string, base: string, where: SymbolWhere, paths: unknown) {
    const head = await sourceOf(panel, where)
    if (!head.sha) return []
    const tree = await head.tree()
    const found = await storiesOf(tree, (Array.isArray(paths) ? paths : []).filter(isTreePath).slice(0, 1000), (p) => head.read(p))
    if (!found.length) return []
    const old = await sourceOf(panel, { ...where, ref: base })
    return [...new Set(found.map((f) => f.project))].map((project) => ({
      key: keyOf(old.sha!, head.sha!, project), project, files: Object.fromEntries(found.filter((f) => f.project === project).map((f) => [f.path, f.stories])), head, old, tree
    }))
  }
  const making = async (key: string): Promise<Making> => {
    const now = runs.get(key)?.making
    if (now?.state === 'running') return now
    // Those of an earlier run are still there when a later one was stopped or failed.
    const screens = await made(key)
    return screens ? { state: 'made', screens } : now ?? { state: 'none' }
  }
  /** A pull request of the repository's own branch, at the commit under review. Unknown is a fork. */
  const isOwn = async ({ ref, github }: SymbolWhere, checkout?: string) => {
    if (!github) return false
    const pr = await githubCom(ghExec([checkout])).rest<{ head: { sha: string; repo: { full_name: string } | null }; base: { repo: { full_name: string } } }>(`repos/${github.owner}/${github.repo}/pulls/${github.number}`)
    return pr.head.sha === ref && !!pr.head.repo && pr.head.repo.full_name === pr.base.repo.full_name
  }
  /** Where packages of this repository may be installed: its worktrees, and Orca's other checkouts of it. */
  async function checkoutsOf(disk: string | undefined, github: SymbolWhere['github']) {
    const repo = github && `${github.owner}/${github.repo}`.toLowerCase()
    const all = await localWorkspaces(orca).catch(() => [])
    const same = repo ? (await Promise.all(all.map(async (w) => ((await remotesOf(w.path)).some(([, url]) => repoOfRemote(url!) === repo) ? [w.path] : [])))).flat() : []
    const near = [...(disk ? [disk] : []), ...same]
    const trees = near[0] ? await run(near[0], ['worktree', 'list', '--porcelain']).catch(() => '') : ''
    return [...new Set([...near, ...trees.split('\n').flatMap((l) => (l.startsWith('worktree ') ? [l.slice(9)] : []))])]
  }

  /** By repository, not by folder: a pull request and every checkout of it share what is known. */
  async function setupId(disk: string | undefined, github: SymbolWhere['github'], project: string) {
    const remotes = github || !disk ? [] : (await remotesOf(disk)).sort(([a], [b]) => Number(b === 'origin') - Number(a === 'origin'))
    const repo = github ? `${github.owner}/${github.repo}`.toLowerCase() : remotes.map(([, url]) => repoOfRemote(url!)).find(Boolean) ?? (disk && (await run(disk, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim())
    if (!repo) throw new Error('no such repository')
    return keyOf(repo, project)
  }

  orca.panels.handle('screens.find', async ({ base, where, paths }, { panel }) => {
    if (process.platform === 'win32') return { projects: [] } // no sandbox there
    const found = await look(panel.id, base, where, paths)
    const projects: ScreenProject[] = await Promise.all(found.map(async ({ key, project, files, head }) => ({ key, project, files, making: await making(key), setup: await setups.now(await setupId(head.disk, where.github, project)) })))
    const checkouts = [...new Set(found.flatMap(({ head, old }) => [head.disk ?? head.top, old.disk ?? old.top]).filter((path) => path !== undefined))]
    const lack = !projects.length ? undefined : (await canJail(checkouts)) ? await lacks(checkouts) : 'sandbox' as const
    return { projects, ...(lack ? { lacks: lack } : {}), ...(process.platform === 'darwin' ? { mac: true as const } : {}) }
  })
  orca.panels.handle('screens.make', async ({ base, where, paths, key, build, auto }, { panel }): Promise<{ making: Making }> => {
    if (auto && !((await orca.settings.get(SCREENS_SETTING).catch(() => undefined)) === 'automatic' && (await isOwn(where, await checkoutOf?.(panel.id))))) return { making: await making(key) }
    if (auto && (await making(key)).state !== 'none') return { making: await making(key) }
    const now = runs.get(key)
    if (now?.making.state === 'running') return { making: now.making }
    if ([...runs.values()].some((x) => x.making.state === 'running')) return { making: auto ? { state: 'none' } : { state: 'failed', why: 'busy' } }
    // Known from the press on: a Stop can come while the files are looked for.
    const stop = new AbortController()
    const mine = { making: { state: 'running', step: 'files' } as Making, stop }
    runs.set(key, mine)
    const say = (next: Making) => {
      if (stop.signal.aborted) return // said by the Stop itself
      mine.making = next
      orca.panels.post('screens.live', { key, making: next })
    }
    let p: Awaited<ReturnType<typeof look>>[number] | undefined
    try {
      p = (await look(panel.id, base, where, paths)).find((x) => x.key === key)
      if (!stop.signal.aborted) {
        if (!p) throw new Error('no such Storybook')
        const id = await setupId(p.head.disk, where.github, p.project)
        const known = await setups.now(id)
        // Only what the person sees and runs by hand; by itself, only what they ran before, just as it is.
        if (auto ? !known.build?.ran || !sameBuild(known.build, build) : !(await setups.ran(id, build))) {
          runs.delete(key)
          orca.panels.post('screens.setup', known)
          return { making: await making(key) }
        }
        if (!(await canJail([p.head.disk ?? p.head.top].filter((path) => path !== undefined)))) throw new Error('no sandbox')
      }
    } catch (e) {
      runs.delete(key)
      throw e
    }
    if (!p || stop.signal.aborted) return { making: mine.making }
    const github = where.github
    const before = ending
    ending = (async () => {
      await before
      stop.signal.throwIfAborted()
      const checkouts = (await checkoutsOf(p.head.disk, github)).sort((a, b) => Number(temporary.test(a)) - Number(temporary.test(b)))
      const workspace = p.head.top ?? p.old.top
      const avoid = workspace ? [...new Set([...checkouts, workspace])] : checkouts
      const from = (s: Source) => (s.disk ? fromCheckout(s.disk, s.sha!, avoid) : fromGithub(`${github!.owner}/${github!.repo}`, s.sha!, avoid))
      const order = { key, project: p.project, build: { command: build.command, output: build.output }, stories: [...new Set(Object.values(p.files).flat())], scripts: !auto, checkouts, avoid, signal: AbortSignal.any([stop.signal, life]), say }
      return make({ ...order, head: { files: p.tree, write: from(p.head) }, base: { files: await p.old.tree(), write: from(p.old) } })
    })().then((screens) => {
      if (runs.get(key) === mine) runs.delete(key) // they are on the disk
      orca.panels.post('screens.live', { key, making: { state: 'made', screens } })
    }, (e: Error) => {
      if (stop.signal.aborted) return
      if (life.aborted) return say({ state: 'stopped' })
      orca.log(`pictures of ${p.project || '.'}: ${e.message}`)
      say({ state: 'failed', why: e instanceof MakeError ? e.why : 'other', ...(e instanceof MakeError && e.side ? { side: e.side } : {}), ...(e instanceof MakeError && e.why === 'memory' ? { gb: MOST_GB } : {}), build: { command: build.command, output: build.output }, out: (e instanceof MakeError ? e.out : e.message).replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').trim().slice(-4000) })
    })
    return { making: mine.making }
  })
  orca.panels.handle('screens.stop', ({ key }) => {
    const x = runs.get(key)
    if (x?.making.state !== 'running') return { ok: true as const }
    x.stop.abort(new Error('stopped'))
    x.making = { state: 'stopped' } // at once: what it started ends behind it
    orca.panels.post('screens.live', { key, making: x.making })
    return { ok: true as const }
  })
  orca.panels.handle('screens.build', ({ id, build }) => setups.save(id, build))
  orca.panels.handle('screens.stopSearch', ({ id }) => setups.stop(id))
  orca.panels.handle('screens.search', ({ id, project, where }, { panel }) => setups.search(id, project, async () => {
    const trees = await checkoutsOf((await sourceOf(panel.id, where)).disk, where.github)
    const all = await localWorkspaces(orca)
    return trees.map((tree) => all.find((w) => w.path === tree || w.path.startsWith(`${tree}/`))).find(Boolean)?.id
  }))
  orca.panels.handle('screens.picture', async ({ key, name }) => {
    if (!/^[\da-f]{40}$/.test(key) || !/^\d{1,3}\.(?:base|head)\.png$/.test(name)) throw new Error('expected a picture of a run')
    const bytes = await pictureBytes(key, name)
    const got = bytes && (await pictureIn(new Response(bytes as Uint8Array<ArrayBuffer>), PICTURE_BYTES))
    return got ? partsOf(got) : got === null ? { never: true as const } : {}
  })
}
