// How the Storybook of a repository is built: the command and the folder it writes, kept on this computer in the plugin's storage, by
// repository and Storybook. The person types it, or an agent reads the repository and proposes it; nothing here runs it.
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import type { OrcaWorkerApi } from 'orca/worker'
import { takeReplies } from './ask-reply'
import { MCP_NAME } from './build.mjs'
import { isTreePath } from './format'
import { agentWaiter, inWorkspace, launch, sessionIn, STARTING_MS } from './handoff'
import { MOST_GB } from './jail'
import type { ScreenBuild, ScreenSetup } from './protocol'
import { ASKS, IDLE } from './skills'

/** Characters nobody sees in the box where they allow the command. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{DI}]/u
/** A build as Verdict takes it, from the person and from an agent: one line of shell, and a folder inside the repository. */
export function buildOf(value: unknown): ScreenBuild | undefined {
  const { command, output } = (value ?? {}) as Partial<Record<keyof ScreenBuild, unknown>>
  if (typeof command !== 'string' || typeof output !== 'string') return
  const [line, dir] = [command.trim(), output.trim().replace(/^(\.\/+)+|\/+$/g, '')]
  if (!line || line.length > 1000 || UNSEEN.test(line) || dir.length > 300 || UNSEEN.test(dir) || !isTreePath(dir) || dir.includes('\\') || dir.split('/').some((x) => !x || x === '.' || x === '.git')) return
  return { command: line, output: dir }
}
export const sameBuild = (a?: ScreenBuild, b?: ScreenBuild) => !!a && a.command === b?.command && a.output === b.output
/** An agent's answer: the JSON alone, or in a code block. */
function answerOf(text: string) {
  try {
    return buildOf(JSON.parse(text.trim().replace(/^```\w*\n([\s\S]*)\n```$/, '$1')))
  } catch {
    return undefined
  }
}

/** Fixed text: of the repository only the folder's name is in it, quoted. */
export const BUILD_PROMPT = (project: string, id: string) => [
  `Find out how this repository builds its Storybook, for the code review tool Verdict. It is the Storybook whose .storybook folder is in this folder of the repository: ${JSON.stringify(project || '.')}.`,
  'Only read: package.json files (scripts, packageManager), turbo.json or nx.json, the .storybook folder, the CI workflows. Change no file, install nothing and do not run the build.',
  'Give one shell command, on one line. /bin/sh runs it in the root of the repository after the packages are installed, and it writes the built Storybook into a folder. If the Storybook needs other packages of the repository built first, the command builds them too: use the repository\'s own task for it when there is one.',
  `It runs in a sandbox: no network, no git repository, ${MOST_GB} GB of memory for everything together, and no programs but Node.js, npm, yarn, pnpm and those of the installed packages. So no global tools, no remote cache, no sign-in, no server and no watch mode. A script that sets NODE_OPTIONS itself fails there: call the tools it calls instead.`,
  `Answer with the ${MCP_NAME} MCP tool review_reply, with id "${id}" and as text only this JSON: {"command": "<the command>", "output": "<the folder that then holds index.json and iframe.html, as a path from the root of the repository>"}. If there is no such command, the text says why in one or two sentences instead. If you do not have that tool, stop and tell the person.`
].join(' ')

type Search = { reply: string; workspaceId: string; terminalId: string; at: number }
/** `ran`: the person has run it by hand, just as it is. `search`: goes on after a restart of the worker. */
type Kept = { build?: ScreenBuild & { by: 'person' | 'agent'; ran?: true }; found?: ScreenBuild; search?: Search }

export function screenSetups(orca: OrcaWorkerApi, life: AbortSignal) {
  /** The searches of this worker; `end` wakes the wait. */
  const searches = new Map<string, { reply: string; terminalId?: string; stop?: true; end?(): void }>()
  /** Searches that ended here: a record of one that is still being removed starts none again. */
  const over = new Set<string>()
  const failed = new Map<string, NonNullable<ScreenSetup['failed']>>()
  const keyOf = (id: string) => {
    if (!/^[\da-f]{40}$/.test(id)) throw new Error('expected the id of a Storybook')
    return `screens-build:${id}`
  }
  const read = async (id: string) => ((await orca.storage.get(keyOf(id))) ?? {}) as Kept
  let last: Promise<unknown> = Promise.resolve()
  /** One after the other: an answer and what the person types can come at once. */
  const change = (id: string, next: (was: Kept) => Kept) => (last = last.catch(() => undefined).then(async () => orca.storage.set(keyOf(id), JSON.parse(JSON.stringify(next(await read(id)))))))

  async function now(id: string): Promise<ScreenSetup> {
    const { build, found, search } = await read(id)
    if (search && !searches.has(id) && !over.has(search.reply)) void watch(id, search, true)
    const [on, why] = [searches.get(id), failed.get(id)]
    return {
      id, ...(build ? { build: { command: build.command, output: build.output, ...(build.ran ? { ran: true as const } : {}) } } : {}), ...(found ? { found } : {}),
      ...(on ? { finding: on.terminalId ? { terminalId: on.terminalId } : {} } : why ? { failed: why } : {})
    }
  }
  const tell = async (id: string) => {
    const setup = await now(id)
    orca.panels.post('screens.setup', setup)
    return setup
  }
  async function end(id: string, why?: NonNullable<ScreenSetup['failed']>, answer?: ScreenBuild) {
    over.add(searches.get(id)!.reply)
    if (why) failed.set(id, why)
    // What the person typed stays: the answer stands beside it.
    await change(id, ({ search: _, ...was }) => !answer || sameBuild(was.build, answer) ? was : was.build?.by === 'person' ? { ...was, found: answer } : { build: { ...answer, by: 'agent' } })
    searches.delete(id)
    await tell(id)
  }
  /** Until the answer is there, or its agent has ended without one. */
  async function watch(id: string, s: Search, again?: true) {
    const waiter = agentWaiter(orca, inWorkspace(s.workspaceId, s.terminalId))
    const mine = { reply: s.reply, terminalId: s.terminalId, end: waiter.dispose }
    searches.set(id, mine)
    life.addEventListener('abort', waiter.dispose, { once: true })
    try {
      for (let worked = !!again; !life.aborted && searches.get(id) === mine; await waiter.next(3000)) {
        // Before the answer: one given in between is there then.
        const at = await sessionIn(orca, s.workspaceId, s.terminalId).catch(() => undefined)
        const reply = (await takeReplies(homedir(), [s.reply]))[s.reply]
        if (life.aborted || searches.get(id) !== mine) return
        if (reply) {
          const build = answerOf(reply.text)
          return await end(id, build ? undefined : { why: 'answer', out: reply.text.trim().slice(0, 2000) }, build)
        }
        const state = typeof at === 'object' ? at.state : at
        worked ||= state === 'working' || ASKS.has(state!)
        // An agent that has just been opened can be idle, or not there yet: it may ask the person whether it trusts the folder.
        if (state === 'gone' || (state === 'starting' && worked) || (IDLE.has(state!) && (worked || Date.now() - s.at > STARTING_MS))) return await end(id, { why: 'ended' })
      }
    } catch (e) {
      orca.log(`search for the build ended: ${String(e)}`)
      if (searches.get(id) === mine) searches.delete(id)
    } finally {
      life.removeEventListener('abort', waiter.dispose)
      waiter.dispose()
    }
  }
  /** Verdict's own terminal: Orca closes it. One it does not let us close gets the key that stops the agent. */
  const close = (terminalId: string) => orca.host.call('terminal.close', { terminalId }).catch(() => orca.host.call('terminal.sendText', { terminalId, text: '\x1b' })).catch((e: unknown) => orca.log(`the agent's terminal is still open: ${String(e)}`))

  return {
    now,
    /** What the person typed, or took over from an agent. */
    async save(id: string, value: unknown) {
      const build = buildOf(value)
      if (!build) return { ...(await now(id)), refused: true as const }
      failed.delete(id)
      await change(id, ({ build: was, found: _, ...rest }) => ({ ...rest, build: { ...build, by: 'person', ...(sameBuild(was, build) && was!.ran ? { ran: true } : {}) } }))
      return tell(id)
    },
    /** Whether `build` is what is kept, now marked as run by hand. */
    async ran(id: string, build: ScreenBuild | undefined) {
      const is = sameBuild((await read(id)).build, build)
      if (is) await change(id, (was) => sameBuild(was.build, build) ? { ...was, build: { ...was.build!, ran: true } } : was)
      return is
    },
    /** `where`: the workspace to read in; none, and there is nothing an agent could read. */
    async search(id: string, project: string, where: () => Promise<string | undefined>) {
      keyOf(id)
      if (project && !isTreePath(project)) throw new Error('expected a folder of the repository')
      if (searches.has(id) || (await now(id)).finding) return now(id)
      failed.delete(id)
      const mine: { reply: string; terminalId?: string; stop?: true } = { reply: `build-${randomUUID()}` }
      searches.set(id, mine)
      void (async () => {
        const workspaceId = await where()
        if (mine.stop) return
        if (!workspaceId) return end(id, { why: 'checkout' })
        const search = { reply: mine.reply, workspaceId, at: Date.now() }
        const { terminalId } = await launch(orca, workspaceId, BUILD_PROMPT(project, search.reply))
        if (mine.stop) return void close(terminalId)
        mine.terminalId = terminalId // from here on a Stop closes it
        await change(id, (was) => ({ ...was, search: { ...search, terminalId } }))
        if (mine.stop) return
        void watch(id, { ...search, terminalId })
        await tell(id)
      })().catch((e: Error) => { if (!mine.stop) return end(id, { why: 'start', out: e.message }) }).catch((e: unknown) => orca.log(`search for the build: ${String(e)}`))
      return tell(id)
    },
    async stop(id: string) {
      const on = searches.get(id)
      if (on) {
        on.stop = true
        over.add(on.reply)
        searches.delete(id)
        on.end?.()
        if (on.terminalId) void close(on.terminalId)
        await change(id, ({ search: _, ...was }) => was)
      }
      return tell(id)
    }
  }
}
