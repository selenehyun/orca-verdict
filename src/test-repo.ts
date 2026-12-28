import { mockHost, type MockHostOptions } from 'orca/testing'
// Test helper (not loaded by Orca): a throwaway git repo with one change between `main` and `HEAD`.
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { textTag } from './format'

const git = (cwd: string, ...args: string[]) =>
  new Promise<string>((resolve, reject) =>
    execFile('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd }, (e, out) => (e ? reject(e) : resolve(out)))
  )

export async function makeRepo(): Promise<{ root: string; git: (...args: string[]) => Promise<string> }> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'review-repo-')))
  await git(root, 'init', '-q', '-b', 'main')
  await mkdir(join(root, 'src'), { recursive: true })
  await writeFile(join(root, 'src/a.ts'), 'one\ntwo\nthree\n')
  await git(root, 'add', '.')
  await git(root, 'commit', '-q', '-m', 'base')
  await git(root, 'checkout', '-q', '-b', 'feature')
  await writeFile(join(root, 'src/a.ts'), 'one\nTWO\nthree\nfour\n')
  await git(root, 'commit', '-q', '-am', 'change')
  return { root, git: (...args) => git(root, ...args) }
}

/** A finding with what review_create requires on top of the older fields (summary, suggestion, basis,
 *  reach and the flagged line's text `quote`). */
export const strict = <T extends { title: string; shortTitle?: string; suggestion?: string }>(f: T, quote: string) => ({
  summary: f.shortTitle ?? f.title.slice(0, 60),
  suggestion: f.suggestion ?? 'Change it.',
  basis: { kind: 'scenario', quote: 'this input → that wrong result' },
  reach: 'reachable',
  quote,
  ...f
})

// The real timer, kept before a test fakes the clock (node:test mock.timers replaces the global).
const realTimeout = setTimeout

/** `work`, or an error when it has not ended in 20 s of the real clock: for work that would wait for ever if it broke. */
export const ends = <T>(work: Promise<T>) => {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([work, new Promise<never>((_, no) => (timer = realTimeout(() => no(new Error('it never ended')), 20_000)))]).finally(() => clearTimeout(timer))
}

/** Waits for `ok()` to hold, polling every 10 ms on the real clock: never a fixed sleep, so a loaded
 *  machine only makes it slower. Throws `what` if it never holds (a hang guard, not a time limit: 30 s is
 *  far past any real wait here). */
export async function until(ok: () => boolean | Promise<boolean>, what: string, limitMs = 30_000): Promise<void> {
  const end = Date.now() + limitMs
  while (!(await ok())) {
    if (Date.now() > end) throw new Error(`never happened: ${what}`)
    await new Promise((r) => realTimeout(r, 10))
  }
}

/** Every CLI a test started has ended: a closed one still writes its log, into the folder about to be removed. */
export const cliGone = () => until(() => !process.getActiveResourcesInfo().includes('ProcessWrap'), 'every CLI started here has ended')

/** What an editor showing `file` sends as `tags` (editor/sync.ts diskTags): the text it has. */
export const tagsOf = async (file: string) => [textTag(await readFile(file, 'utf8'))]

/** Existing review sessions have already cleared onboarding. An agent is chosen, so no test asks this machine's Orca for its default. */
export const usedVerdictHost = (options: MockHostOptions = {}) =>
  mockHost({ ...options, settings: { fixAgent: 'claude', ...options.settings }, storage: { 'welcome.seen': true, ...options.storage } })
