// When Verdict looks for repeated remarks to add to a REVIEW.md, and what it hands the agent: counted and collected here by code, so an
// agent is started only where it can find something. The worktree and the agent are src/pr-local.ts reviewMdDrafts.
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { type Exec, githubAccount, githubCom, viewerNow } from './github'
import { excludeReviews, NO_ADDITIONS, ownRemarks, realReviewsDir } from './ledger-io'
import type { ReviewMdLook } from './protocol'

/** The last look in one repository. `at`: its start; `done`: the start of the last one that came to a result. */
export type Look = Pick<ReviewMdLook, 'at' | 'result' | 'why' | 'found' | 'read' | 'reviewed' | 'noAgent' | 'started' | 'due'> & {
  done?: number
  /** When `reviewed` was last counted, and when the person put the offer away. */
  counted?: number
  away?: number
  /** An agent was started here without a press before: the person was told what that uses. */
  told?: true
}
type Reviews = { submittedAt: string | null; state: string; body: string; comments: { nodes: { replyTo: object | null }[] } }[]
export type Reviewed = { url: string; reviews: { nodes: Reviews } }

/** So many more pull requests of other people, and at most one look by itself a day. */
export const EVERY = 10
const DAY_MS = 86_400_000
/** A habit is a remark in so many pull requests or branches (skills/init-review-md/SKILL.md). */
const HABIT = 3
/** Handed to the agent at most, newest first. */
const MOST_CHARS = 60_000
export const REMARKS_FILE = 'own-remarks.txt'

/** GitHub stores a reply in a thread as a review of its own, with nothing but the reply. */
const isReview = (x: Reviews[number]) => x.state !== 'COMMENTED' || !!x.body.trim() || x.comments.nodes.some((c) => !c.replyTo)
/** The pull requests with a review sent after `since`. GitHub can search by the last update only, which may be anyone's. */
export const reviewedSince = (prs: Reviewed[], since = 0) => prs.filter((p) => p.reviews.nodes.some((x) => x.submittedAt && Date.parse(x.submittedAt) > since && isReview(x))).map((p) => p.url)
/** `n`: how many were reviewed since the last look. */
export const isDue = (look: Look, n: number, now: number) => n >= EVERY && (look.at === undefined || now - look.at >= DAY_MS)
/** A clock that was set back: a look in the future would hold back every next one until then. */
export const inPast = (look: Look, now: number): Look => {
  const back = (t?: number) => (t === undefined ? undefined : Math.min(t, now))
  return { ...look, at: back(look.at), done: back(look.done), away: back(look.away), counted: look.counted !== undefined && look.counted > now ? undefined : look.counted }
}

const LOOKS_KEY = 'reviewMd.looks'
const MODE_KEY = 'reviewMd.mode'
/** The stored looks, by repository. Every change is made on what the storage holds then, one after another. */
export function lookStore(orca: OrcaWorkerApi) {
  let last: Promise<unknown> = Promise.resolve()
  const all = async () => {
    const v = await orca.storage.get(LOOKS_KEY)
    return (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, Look>
  }
  const get = async (key: string) => inPast((await all())[key] ?? {}, Date.now())
  return {
    get,
    change(key: string, to: (look: Look) => Partial<Look>): Promise<Look> {
      const job = last.catch(() => {}).then(async () => {
        const looks = await all()
        const old = inPast(looks[key] ?? {}, Date.now())
        const next = { ...old, ...to(old) }
        await orca.storage.set(LOOKS_KEY, JSON.parse(JSON.stringify({ ...looks, [key]: next })))
        return next
      })
      last = job
      return job
    },
    mode: async (): Promise<ReviewMdLook['mode']> => (await orca.storage.get(MODE_KEY)) === 'tell' ? 'tell' : 'auto',
    setMode: (mode: ReviewMdLook['mode']) => orca.storage.set(MODE_KEY, mode)
  }
}

const search = <T>(gh: ReturnType<typeof githubCom>, me: string, q: string, reviews: string) =>
  gh.graphql<{ search: { nodes: T[] } }>(`query($q: String!, $me: String!) { search(query: $q, type: ISSUE, first: 100) { nodes { ... on PullRequest { url headRefName ${reviews} } } } }`, { q, me }).then((d) => d.search.nodes)
const theirs = (repo: string) => `repo:${repo} is:pr reviewed-by:@me -author:@me sort:updated-desc`
const viewer = async (exec: Exec) => (await githubAccount(exec)) ?? viewerNow(githubCom(exec))

/** Pull requests of other people in `repo` (owner/repo) that the person reviewed, updated since then: one search. */
export const reviewedPrs = async (exec: Exec, repo: string, since?: number) =>
  search<Reviewed>(githubCom(exec), await viewer(exec), `${theirs(repo)}${since === undefined ? '' : ` updated:>=${new Date(since).toISOString()}`}`, 'reviews(last: 20, author: $me) { nodes { submittedAt state body comments(first: 5) { nodes { replyTo { id } } } } }')

type RemarksPr = { url: string; headRefName: string; reviews: { nodes: { submittedAt: string | null; body: string; comments: { nodes: { url: string; path: string; body: string; replyTo: object | null }[] } }[] } }
/** The person's own remarks as the text the agent reads: on GitHub on the 100 pull requests of other people they reviewed last, and in
 *  Verdict in the worktrees of `root`. `read`: pull requests looked through. `fresh`: some came after `since`. `changes`: how many pull
 *  requests and branches have any. */
export async function collectRemarks(exec: Exec, root: string, repo: string, since = 0) {
  const prs = await search<RemarksPr>(githubCom(exec), await viewer(exec), theirs(repo), 'reviews(first: 50, author: $me) { nodes { submittedAt body comments(first: 20) { nodes { url path body replyTo { id } } } } }')
  const inVerdict = (await ownRemarks(root, new Set([repo]))).filter((x) => x.said?.length)
  // As JSON: the author of a pull request names its branch and files, and a line break in a name must not pose as a line of the person's.
  const quoted = (body: string) => JSON.stringify(body.slice(0, 500))
  const parts: string[] = []
  const changes = new Set<string>()
  let fresh = false
  let read = 0
  let room = MOST_CHARS
  const put = (change: string, text: string, at: string) => {
    if (text.length + 2 > room) return false
    room -= text.length + 2
    parts.push(text)
    changes.add(change)
    fresh ||= Date.parse(at) > since
    return true
  }
  for (const pr of prs) {
    // A review not submitted yet is still the person's draft.
    const reviews = pr.reviews.nodes.filter((r) => r.submittedAt)
    const lines = reviews.flatMap((r) => [
      ...(r.body.trim() ? [quoted(r.body)] : []),
      ...r.comments.nodes.filter((c) => !c.replyTo).map((c) => `${c.url.replace(pr.url, '')} ${JSON.stringify(c.path)}: ${quoted(c.body)}`)
    ])
    const newest = reviews.filter((r) => r.body.trim() || r.comments.nodes.some((c) => !c.replyTo)).map((r) => r.submittedAt!).sort().at(-1)
    if (lines.length && !put(pr.url, [`== ${pr.url} ${JSON.stringify(pr.headRefName)}`, ...lines].join('\n'), newest!)) break
    read++
  }
  for (const { change, at, file, finding, state, reason, said } of inVerdict) put(change, `== In Verdict: ${JSON.stringify({ change, file, finding, state, reason, said })}`, at)
  return { text: parts.join('\n\n'), read, fresh, changes: changes.size, enough: changes.size >= HABIT }
}

/** Puts the remarks where git does not see them, in the worktree the agent reads them in. What an earlier look left there goes. */
export async function writeRemarks(worktree: string, text: string | undefined) {
  await excludeReviews(worktree)
  const dir = await realReviewsDir(worktree)
  await Promise.all([NO_ADDITIONS, REMARKS_FILE].map((name) => rm(join(dir, name), { force: true })))
  if (text !== undefined) await writeFile(join(dir, REMARKS_FILE), text, { mode: 0o600 })
}
/** The agent is done with them. */
export const dropRemarks = async (worktree: string) => rm(join(await realReviewsDir(worktree), REMARKS_FILE), { force: true })
