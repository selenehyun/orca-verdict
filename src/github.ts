/** GitHub PR review sync through the person's own `gh` CLI (`gh api`, `gh api graphql`, `gh pr view`):
 *  no token is read or stored here. Node only (the worker). Every page is fetched, rate limits are waited
 *  out (reads) or reported (writes), GraphQL errors count even on HTTP 200, and a write whose outcome is
 *  unknown is checked by re-reading GitHub, never retried blind. */
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { coded } from './i18n'
import { DIFF, execProgram, gitBytesAt, isSafeRef, lineOf as printed, parseUnifiedDiff, run } from './git'
import { bothSides, type CitedFile, type Review, type ReviewFile } from './format'
import { PICTURE } from './screens'
import { diffDiffers, fitted, parsePrUrl, samePr, remoteAt, repoOfRemote, type DiffAt, type DiffSide, type GhComment, type GhErrorCode, type GhThread, type LineAnchor, MERGE_METHODS, type MergeInfo, type MergeMethod, type PostsFailed, type PrChoice, type PrMeta, type Saved, type ViewedState, type PrStack, type StackMergeResult, type StackOffer, stackScope } from './gh-model'

export type ExecResult = { code: number; stdout: string; stderr: string; missing?: boolean }
export type Exec = (args: string[], stdin?: string, write?: boolean) => Promise<ExecResult>
export type Http = { status: number; headers: Record<string, string>; body: string }

export class GhError extends Error {
  constructor(public code: GhErrorCode, public detail: string, public extra: { retryAt?: number; /** A GraphQL answer whose only errors say its `node` does not exist. */ data?: unknown; /** A GraphQL error without a type: GitHub's own failure (a timeout), not a refusal. */ untyped?: true; url?: string; head?: string; /** whichPr: those that fit. */ prs?: PrChoice[]; /** whichPr: why a place could not be read. */ failed?: unknown; /** whichPr: the one picked before, which does not fit any more. */ gone?: string; /** whichPr: a repo with more open PRs of this branch name than were read. */ full?: string } = {}) {
    const choices = extra.prs?.slice(0, LIST)
    super(coded(`gh.err.${code}`, { ...(choices ? { detail: choices.map((p) => `${p.owner}/${p.repo}#${p.number}`).join(', ') + (detail && ` (${detail.slice(0, 200)})`), gone: extra.gone ?? 'none', ...(extra.failed ? { unread: 1 } : {}), full: extra.full ?? 'none', shown: extra.prs!.length > choices.length ? choices.length : 0, prs: JSON.stringify(choices) } : { detail: detail.slice(0, 300) }), ...(extra.url ? { url: extra.url } : {}), ...(extra.retryAt ? { at: new Date(extra.retryAt).toLocaleTimeString(), until: extra.retryAt } : {}) }))
  }
}

const GH_PATHS = process.platform === 'win32' ? ['gh'] : ['gh', '/opt/homebrew/bin/gh', '/usr/local/bin/gh']
/** Runs `gh` (on PATH, then where Homebrew puts it). A list excludes checkouts without changing the working folder. */
export function ghExec(at?: string | (string | undefined)[], timeout = 60_000, beforeWrite?: () => void, signal?: AbortSignal): Exec {
  const cwd = typeof at === 'string' ? at : undefined
  const avoid = Array.isArray(at) ? at.filter((path) => path !== undefined) : undefined
  const once = (bin: string, args: string[], stdin: string | undefined, write: boolean | undefined) =>
    new Promise<ExecResult & { failed?: string }>((resolve, reject) => {
      execProgram(bin, args, { cwd, avoid, maxBuffer: 64 * 1024 * 1024, timeout, signal, env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1', GH_PAGER: '' } }, (error, stdout, stderr) => {
        if (error instanceof GhError) return reject(error)
        const code = (error as { code?: unknown } | null)?.code
        const failed = (error as { syscall?: string } | null)?.syscall?.startsWith('spawn') ? error!.message : undefined // gh is there and did not start
        resolve({ code: typeof code === 'number' ? code : error ? -1 : 0, stdout: String(stdout), stderr: String(stderr), ...(code === 'ENOENT' && !failed ? { missing: true } : {}), ...(failed ? { failed } : {}) })
      }, stdin ?? '', write ? beforeWrite : undefined)
    })
  // PATH first on every call (no cache): a gh put on PATH later wins over Homebrew's at once.
  return async (args, stdin, write) => {
    let failed: string | undefined
    for (const bin of GH_PATHS) {
      const r = await once(bin, args, stdin, write)
      if (!r.missing && !r.failed) return r
      failed ??= r.failed
    }
    // Installed, but none of them starts (no right to run it): that, not "isn't installed". Nothing was sent, a write neither.
    if (failed) throw new GhError('network', failed)
    return { code: -1, stdout: '', stderr: '', missing: true }
  }
}

/** Local account name only. An override can authenticate as an entirely different account. */
export async function githubAccount(exec: Exec): Promise<string | undefined> {
  if (['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN', 'GH_HOST', 'GH_REPO'].some((key) => process.env[key] !== undefined)) return
  const result = await exec(['config', 'get', 'user', '--host', 'github.com']).catch(() => undefined)
  const login = result?.stdout.trim()
  if (result?.code === 0 && login && /^[a-z0-9][a-z0-9-]*$/i.test(login)) return login.toLowerCase()
}

/** The same explicit host whose local account name scopes snapshots. */
export const githubCom = (exec: Exec) => new GitHub((args, stdin, write) =>
  exec(['api', '--hostname', 'github.com', ...args.slice(1)], stdin, write))

/** GitHub's checks (`gh pr checks`) on the review's PR, with the commit they ran on. `github` names the PR of a review that
 *  is its diff already; else the PR of `head` (prOfHead). */
export async function ghPrChecks(cwd: string, head: string, github?: PrRef, expected?: PrRef, githubComOnly = false): Promise<{ available: boolean; reason?: 'noGh' | 'noPr'; json?: string; sha?: string }> {
  let ref = github
  try {
    ref ??= await prOfHead(cwd, head, { expected })
  } catch (e) {
    // A failed lookup is not "no PR": the editor keeps the last checks and reads again.
    if (e instanceof GhError && !e.extra.failed && ['noGh', 'noPr', 'whichPr', 'auth', 'sso'].includes(e.code)) return { available: false, reason: e.code === 'noGh' ? 'noGh' : 'noPr' }
    throw e
  }
  const gh = ghExec(cwd, 20_000)
  const of = [String(ref.number), '--repo', `${githubComOnly ? 'github.com/' : ''}${ref.owner}/${ref.repo}`]
  const headNow = () => gh(['pr', 'view', ...of, '--json', 'headRefOid', '--jq', '.headRefOid']).then((v) => (v.code === 0 ? v.stdout.trim() : ''))
  // gh pr checks does not say which commit it read: the head is read before and after, and a push in between reads again.
  let before = await headNow()
  for (let i = 0; i < 3; i++) {
    const r = await gh(['pr', 'checks', ...of, '--json', 'name,bucket,link'])
    if (r.missing) return { available: false, reason: 'noGh' }
    // 8 = some checks are still running; 1 with JSON = some failed; 1 without = none reported, or no PR. Anything else
    // (offline, a rate limit) is an error, so the editor keeps the last checks and reads again.
    if (!r.stdout.trim().startsWith('[')) {
      if (/no checks reported|no pull requests? found|gh auth login|not logged in|SAML|single sign-on/i.test(r.stderr)) return { available: false, reason: 'noPr' }
      throw new GhError('network', r.stderr.trim() || `gh pr checks exited ${r.code}`)
    }
    const sha = await headNow()
    if (sha && sha === before) return { available: true, json: r.stdout, sha }
    before = sha
  }
  throw new GhError('network', `the head of ${ref.owner}/${ref.repo}#${ref.number} could not be read with its checks`)
}

/** `gh api --include` output: status line, headers, blank line, body. */
function parseIncluded(out: string): Http | undefined {
  const m = /^HTTP\/[\d.]+ (\d{3})[^\n]*\n/.exec(out)
  if (!m) return undefined
  const rest = out.slice(m[0].length)
  const end = rest.search(/\r?\n\r?\n/)
  const head = end < 0 ? rest : rest.slice(0, end)
  const body = end < 0 ? '' : rest.slice(end).replace(/^\r?\n\r?\n/, '')
  const headers: Record<string, string> = {}
  for (const line of head.split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim()
  }
  return { status: Number(m[1]), headers, body }
}

/** `Link: <…?page=2>; rel="next"` → the API path of the next page (only api.github.com). */
function nextLink(link: string | undefined): string | undefined {
  const m = link && /<https:\/\/api\.github\.com\/([^>]+)>;\s*rel="next"/.exec(link)
  return m ? m[1] : undefined
}

/** When a rate-limited request may go again: Retry-After, else the reset time when nothing is left,
 *  else a minute for a secondary limit. Undefined when it is not a rate limit. */
function rateLimitUntil(r: Http, now: number): number | undefined {
  if (r.status !== 403 && r.status !== 429) return undefined
  const after = Number(r.headers['retry-after'])
  if (Number.isFinite(after) && r.headers['retry-after'] !== undefined) return now + after * 1000
  if (r.headers['x-ratelimit-remaining'] === '0' && r.headers['x-ratelimit-reset']) return Number(r.headers['x-ratelimit-reset']) * 1000
  if (/secondary rate limit|abuse/i.test(r.body)) return now + 60_000
  return r.status === 429 ? now + 60_000 : undefined
}

type Opts = { write?: boolean; cleanup?: true; accept?: string; method?: string; body?: unknown; noWait?: true; acceptStatus?: number[] }
/** Reads wait out a rate limit up to this long (each time, at most 3 times); longer ones are reported. */
const MAX_WAIT_MS = 65_000

export class GitHub {
  constructor(
    private exec: Exec,
    readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
    private now: () => number = Date.now
  ) {}

  /** One HTTP request through `gh api`. Throws GhError for anything but 2xx. */
  async request(path: string, o: Opts = {}): Promise<Http> {
    for (let attempt = 0; ; attempt++) {
      const args = ['api', '--include', '-H', 'X-GitHub-Api-Version: 2022-11-28', ...(o.accept ? ['-H', `Accept: ${o.accept}`] : []), ...(o.method ? ['-X', o.method] : []), ...(o.body !== undefined ? ['--input', '-'] : []), path]
      const res = await this.exec(args, o.body !== undefined ? JSON.stringify(o.body) : undefined, o.write && !o.cleanup)
      if (res.missing) throw new GhError('noGh', 'gh')
      const http = parseIncluded(res.stdout)
      if (!http) {
        if (/gh auth login|not logged in|authentication required/i.test(res.stderr)) throw new GhError('auth', res.stderr.trim())
        // No HTTP answer at all: the request may or may not have reached GitHub.
        throw new GhError(o.write ? 'unknownOutcome' : 'network', res.stderr.trim() || `gh exited ${res.code}`)
      }
      // A 2xx header with gh failing after it (a cut connection, the timeout): the body may be cut short. Not for
      // GraphQL: gh exits 1 on its `errors` too, graphql() reads those, and a cut GraphQL body fails its JSON parse.
      if (http.status >= 200 && http.status < 300) {
        if (res.code !== 0 && path !== 'graphql') throw new GhError(o.write ? 'unknownOutcome' : 'network', res.stderr.trim() || `gh exited ${res.code}`)
        return http
      }
      const until = rateLimitUntil(http, this.now())
      if (until !== undefined) {
        const wait = until - this.now()
        // A rate-limited write was refused, not done; still, the person decides when to send it again.
        if (o.write || o.noWait || wait > MAX_WAIT_MS || attempt >= 3) throw new GhError('rateLimited', messageOf(http), { retryAt: until })
        await this.sleep(Math.max(0, wait))
        continue
      }
      if (o.acceptStatus?.includes(http.status)) return http
      throw errorOf(http, o.write)
    }
  }

  async rest<T>(path: string, o: Opts = {}): Promise<T> {
    const r = await this.request(path, o)
    return (r.body ? JSON.parse(r.body) : undefined) as T
  }

  /** Every page of a REST list (Link rel="next"), up to `maxPages`. */
  async restAll<T>(path: string, maxPages = 30): Promise<{ items: T[]; more: boolean }> {
    const items: T[] = []
    let next: string | undefined = path
    for (let page = 0; next && page < maxPages; page++) {
      const r = await this.request(next)
      items.push(...(JSON.parse(r.body) as T[]))
      next = nextLink(r.headers.link)
    }
    return { items, more: !!next }
  }

  /** A GraphQL call; `errors` fail it even on HTTP 200 (partial data is not used). */
  async graphql<T>(query: string, variables: Record<string, unknown>, o: Pick<Opts, 'write' | 'cleanup' | 'noWait'> = {}): Promise<T> {
    const r = await this.request('graphql', { method: 'POST', body: { query, variables }, ...o })
    let json: { data?: T; errors?: { type?: string; message?: string; path?: unknown[] }[] }
    try {
      json = JSON.parse(r.body)
    } catch {
      throw new GhError(o.write ? 'unknownOutcome' : 'network', 'GraphQL answer was not JSON')
    }
    if (json.errors?.length) {
      const e = json.errors[0]
      const msg = json.errors.map((x) => x.message ?? x.type).join('; ')
      // Below the mutation itself: it ran, and only its answer could not be read.
      if (o.write && json.errors.some((x) => (x.path?.length ?? 0) > 1)) throw new GhError('unknownOutcome', msg)
      if (e.type === 'RATE_LIMITED') throw new GhError('rateLimited', msg, { retryAt: this.now() + 60_000 })
      if (/SAML|single sign-on/i.test(msg)) throw new GhError('sso', msg)
      // Names neither a field nor a kind: GitHub's own failure, which says nothing of whether the write was saved.
      if (o.write && json.errors.some((x) => !x.path?.length && !x.type)) throw new GhError('unknownOutcome', msg)
      if (e.type === 'NOT_FOUND') throw new GhError('notFound', msg, json.errors.every((x) => x.type === 'NOT_FOUND' && x.path?.length === 1 && x.path[0] === 'node') ? { data: json.data } : {})
      if (e.type === 'FORBIDDEN') throw new GhError('forbidden', msg)
      throw new GhError('graphql', msg, e.type ? {} : { untyped: true })
    }
    if (!json.data) throw new GhError(o.write ? 'unknownOutcome' : 'graphql', 'GraphQL answer had no data')
    return json.data
  }
}

const messageOf = (h: Http) => {
  try {
    return String((JSON.parse(h.body) as { message?: unknown }).message ?? `HTTP ${h.status}`)
  } catch {
    return `HTTP ${h.status}`
  }
}
function errorOf(h: Http, write?: boolean): GhError {
  const msg = messageOf(h)
  const sso = h.headers['x-github-sso']
  if (h.status === 401) return new GhError('auth', msg)
  if (h.status === 403 && sso) return new GhError('sso', msg, { url: /url=(https:\/\/\S+)/.exec(sso)?.[1] })
  if (h.status === 403) return new GhError('forbidden', msg)
  if (h.status === 404) return new GhError('notFound', msg)
  if (h.status === 422) return new GhError('invalid', msg)
  // A server error on a write may have happened anyway.
  return new GhError(write && h.status >= 500 ? 'unknownOutcome' : 'network', msg)
}

// ---- reads ----
const COMMENT = 'id body createdAt url state viewerCanUpdate viewerCanDelete diffHunk publishedAt isMinimized minimizedReason author { __typename login avatarUrl(size: 40) }'
const THREAD_ONLY = 'id path subjectType line startLine diffSide startDiffSide originalLine originalStartLine isResolved isOutdated viewerCanReply viewerCanResolve viewerCanUnresolve'
const THREAD = `${THREAD_ONLY} comments(first: 50) { nodes { ${COMMENT} } pageInfo { hasNextPage endCursor } }`
/** A thread just made: it has one comment. */
const NEW_THREAD = `${THREAD_ONLY} comments(first: 1) { nodes { ${COMMENT} } }`
type Page<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }
/** Every node of a paged list: `read` gives the page after a cursor (null: the first), `first` a page read already. */
async function* nodesOf<T>(read: (after: string | null) => Promise<Page<T>>, first?: Page<T>): AsyncGenerator<T> {
  const seen = new Set<string>()
  for (let page = first ?? (await read(null)); ; ) {
    yield* page.nodes
    const { hasNextPage, endCursor } = page.pageInfo
    if (!hasNextPage) return
    if (!endCursor || seen.has(endCursor)) throw new GhError('graphql', 'a page did not advance')
    seen.add(endCursor)
    page = await read(endCursor)
  }
}
type RawAuthor = { login: string; avatarUrl?: string; __typename?: string } | null
type RawPost = { id: string; body: string; url: string; author: RawAuthor; isMinimized?: boolean; minimizedReason?: string | null }
type RawComment = Omit<GhComment, 'author' | 'avatarUrl' | 'diffHunk' | 'publishedAt'> & RawPost & { diffHunk?: string | null; publishedAt?: string | null }
type RawThread = Omit<GhThread, 'comments'> & { comments: Page<RawComment> }
const said = (c: RawPost) => ({ id: c.id, ...(c.author ? { author: c.author.login } : {}), ...(c.author?.avatarUrl ? { avatarUrl: c.author.avatarUrl } : {}), ...(c.author?.__typename === 'Bot' ? { bot: true as const } : {}), ...(c.isMinimized ? { hidden: c.minimizedReason ?? '' } : {}), body: c.body, url: c.url })
const comment = (c: RawComment): GhComment => ({ ...said(c), createdAt: c.createdAt, state: c.state, viewerCanUpdate: c.viewerCanUpdate, viewerCanDelete: c.viewerCanDelete, ...(c.diffHunk ? { diffHunk: c.diffHunk } : {}), ...(c.publishedAt && c.publishedAt !== c.createdAt ? { publishedAt: c.publishedAt } : {}) })

/** What the editor frame shows of a picture (its CSP allows only 'self' and data: images); `moves`: it can be animated. */
export type Picture = { data: string; moves?: true }
/** The picture in an answer: png, jpeg, gif or webp by its first bytes, whatever the server calls it. Reading stops past `max` bytes.
 *  null: it can never show (another kind of file, too large); undefined: it could not be read now. */
export async function pictureIn(r: Response, max: number): Promise<Picture | null | undefined> {
  if (!r.ok || !r.body) return void (await r.body?.cancel())
  let bin = ''
  for await (const part of r.body) {
    if (bin.length + part.length > max) return null // leaving the loop ends the download
    bin += Buffer.from(part).toString('latin1')
  }
  const head = bin.slice(0, 4096)
  const type = head.startsWith('\x89PNG\r\n\x1a\n') ? 'png' : head.startsWith('\xff\xd8\xff') ? 'jpeg' : /^GIF8[79]a/.test(head) ? 'gif' : /^RIFF[^]{4}WEBP/.test(head) ? 'webp' : undefined
  if (!type) return null
  const moves = type === 'gif' || (type === 'webp' && head.includes('ANIM')) || (type === 'png' && head.includes('acTL'))
  return { data: `data:image/${type};base64,${btoa(bin)}`, ...(moves ? { moves } : {}) }
}

/** An author's avatar as a data URI. Only GitHub's avatar host, at most 256 KiB; anything else is undefined and the
 *  editor shows the initial. */
export async function fetchAvatar(url: string, get: (url: string) => Promise<Response> = (u) => fetch(u, { signal: AbortSignal.timeout(10_000) })): Promise<string | undefined> {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' || u.hostname !== 'avatars.githubusercontent.com') return undefined
    return (await pictureIn(await get(u.href), 256 * 1024))?.data
  } catch {
    return undefined
  }
}

/** A picture attached to the comment `id`, at most 5 MiB; null or undefined without one, as pictureIn says. It throws only what says how long to wait. GitHub's HTML of the comment
 *  has an address for it that works five minutes without a token. That address is used here once, never kept or logged. */
export async function fetchPicture(gh: GitHub, id: string, asset: string, get: (url: string, init: RequestInit) => Promise<Response> = fetch): Promise<Picture | null | undefined> {
  if (typeof id !== 'string' || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(asset)) return undefined
  try {
    const { node } = await gh.graphql<{ node: { bodyHTML?: string } | null }>('query($id: ID!) { node(id: $id) { ... on Comment { bodyHTML } } }', { id }, { noWait: true })
    for (const [, src] of (node?.bodyHTML ?? '').matchAll(/\ssrc="([^"]+)"/g)) {
      if (!src!.includes(asset) || !URL.canParse(src!)) continue
      const u = new URL(src!.replaceAll('&amp;', '&'))
      if (u.origin !== 'https://private-user-images.githubusercontent.com' || u.username || u.password || !u.pathname.includes(asset)) continue
      return await pictureIn(await get(u.href, { redirect: 'error', signal: AbortSignal.timeout(30_000) }), PICTURE_BYTES)
    }
  } catch (e) {
    if (e instanceof GhError && e.code === 'rateLimited') throw e
  }
  return undefined
}
/** What Verdict shows of a picture at most. */
export const PICTURE_BYTES = 5 * 1024 * 1024
type From = { cwd?: string; gh?: { gh: GitHub; pr: PrRef } }
/** A picture file at a commit; null: it can never show, as pictureIn says. */
export async function pictureFile(from: From, path: string, ref: string): Promise<Picture | null> {
  const bytes = await bytesAt(from, path, ref, PICTURE_BYTES)
  return bytes && bytes !== 'link' && (await pictureIn(new Response(bytes as Uint8Array<ArrayBuffer>), PICTURE_BYTES)) || null
}
/** A file at a commit, or at the merge base for `base...head`: from the checkout `cwd` when it has the commit, else from GitHub.
 *  null: it is no file, or over `most` bytes. `link`: it is one, which GitHub follows without `plain`. `signal`: nothing more is read after it. */
export async function bytesAt({ cwd, gh }: From, path: string, ref: string, most: number, plain?: true, signal?: AbortSignal): Promise<Uint8Array | 'link' | null> {
  let bytes = cwd ? await gitBytesAt(cwd, ref, path, most, signal).catch((e) => { if (!gh) throw e }) : undefined
  if (bytes === undefined && gh) {
    signal?.throwIfAborted()
    const [base, head] = ref.split('...')
    const at = head ? await mergeBaseOf(gh.gh, gh.pr, base!, head) : ref
    if (plain) {
      const { repository } = await gh.gh.graphql<{ repository: { object: { file: { mode: number; type: string } | null } | null } | null }>('query($owner: String!, $repo: String!, $at: GitObjectID!, $path: String!) { repository(owner: $owner, name: $repo) { object(oid: $at) { ... on Commit { file(path: $path) { mode type } } } } }', { owner: gh.pr.owner, repo: gh.pr.repo, at, path })
      const file = repository?.object?.file
      if (!file) throw new GhError('notFound', path)
      if (file.type !== 'blob') return null
      if ([0o120000, 120000].includes(file.mode)) return 'link'
      signal?.throwIfAborted()
    }
    const entry = await gh.gh.rest<{ type?: string; encoding?: string; content?: string; size?: number; sha: string }>(contentsAt(gh.pr, path, at), { accept: 'application/vnd.github.object+json' })
    if (entry.type !== 'file' || (entry.size ?? 0) > most) return null
    signal?.throwIfAborted()
    // GitHub leaves the content of a file over 1 MiB to its blob.
    const { content } = entry.encoding === 'base64' && entry.content ? entry : await gh.gh.rest<{ content: string }>(`repos/${gh.pr.owner}/${gh.pr.repo}/git/blobs/${entry.sha}`)
    bytes = Uint8Array.from(atob(content!), (c) => c.charCodeAt(0))
  }
  return bytes ?? null
}

export type PrRef = { owner: string; repo: string; number: number }
const PR_ARGS = '$owner: String!, $repo: String!, $number: Int!'
const PR_AT = 'repository(owner: $owner, name: $repo) { pullRequest(number: $number) {'

const DRAFTS = 'totalCount nodes { id updatedAt body } pageInfo { hasPreviousPage startCursor }'
type Draft = { id: string; updatedAt: string; body: string }
/** A draft review's own text and every comment of it, in one short text: with the words, as two edits in one second have the same time. */
const markOf = (body: string, drafts: Draft[]) => createHash('sha256').update(JSON.stringify([body, ...drafts.map((c) => [c.id, c.updatedAt, c.body])])).digest('hex')
/** The PR now. `body` (the description, up to 65k chars) only when asked: write checks call this often and need none of it.
 *  `pending.mark` covers every draft: past 100 the older ones are paged first and the PR is read again, so its state is
 *  always the last thing read. `ids`: also the ids of the draft's comments and of `thread`'s, paged the same way. */
export async function prMeta(gh: GitHub, ref: PrRef, o: { body?: boolean; comment?: string; ids?: boolean; thread?: string } = {}): Promise<PrMeta & { comment?: CommentNow | null; ids?: Set<string>; updatedAt?: string }> {
  type Drafts = { totalCount: number; nodes?: Draft[]; pageInfo?: { hasPreviousPage: boolean; startCursor: string | null } }
  type R = { viewer: { login: string }; comment?: CommentNow | null; thread?: { comments: { nodes: { id: string }[]; pageInfo: { hasPreviousPage: boolean } } } | null; repository: { databaseId?: number | null; defaultBranchRef?: { name: string } | null; pullRequest: { id: string; number: number; url: string; title: string; body?: string | null; updatedAt?: string; state: string; isCrossRepository?: boolean; isDraft: boolean; reviewDecision: string | null; author: { login: string } | null; baseRefOid: string; baseRefName: string; headRefOid: string; headRefName: string; reviews: { nodes: { id: string; body?: string; commit?: { oid: string } | null; comments: Drafts }[] } } | null } | null }
  const now = () => gh.graphql<R>(
    `query(${PR_ARGS}${o.comment ? ', $cid: ID!' : ''}${o.thread ? ', $tid: ID!' : ''}) { viewer { login } ${o.comment ? 'comment: node(id: $cid) { ... on PullRequestReviewComment { body state } } ' : ''}${o.thread ? 'thread: node(id: $tid) { ... on PullRequestReviewThread { comments(last: 100) { nodes { id } pageInfo { hasPreviousPage } } } } ' : ''}${PR_AT.replace('{', '{ databaseId defaultBranchRef { name }')} id number url title ${o.body ? 'body updatedAt ' : ''}state isDraft isCrossRepository reviewDecision author { login } baseRefOid baseRefName headRefOid headRefName reviews(first: 1, states: PENDING) { nodes { id body commit { oid } comments(last: 100) { ${DRAFTS} } } } } } }`,
    { ...ref, ...(o.comment ? { cid: o.comment } : {}), ...(o.thread ? { tid: o.thread } : {}) }
  )
  let d = await now()
  const older: Draft[] = []
  const draft = d.repository?.pullRequest?.reviews.nodes[0]
  let page = draft?.comments.pageInfo
  while (page?.hasPreviousPage) {
    const { node } = await pageAs<{ node: { comments: Drafts } | null }>(gh, `query($id: ID!, $before: String) { viewer { login } node(id: $id) { ... on PullRequestReview { comments(last: 100, before: $before) { ${DRAFTS} } } } }`, { id: draft!.id, before: page.startCursor }, d.viewer.login)
    older.push(...(node?.comments.nodes ?? []))
    page = node?.comments.pageInfo
  }
  const ids = new Set<string>()
  if (d.thread?.comments.pageInfo.hasPreviousPage) for await (const c of nodesOf<{ id: string }>(commentsOf(gh, o.thread!, 'id', d.viewer.login))) ids.add(c.id)
  if (older.length || ids.size) {
    const next = await now()
    if (next.viewer.login !== d.viewer.login) throw new GhError('account', next.viewer.login)
    d = next
  }
  const p = d.repository?.pullRequest
  if (!p) throw new GhError('notFound', `${ref.owner}/${ref.repo}#${ref.number}`)
  const pend = p.reviews.nodes[0]
  const drafts = pend?.comments.nodes ?? []
  if (o.ids) for (const c of [...older, ...drafts, ...(d.thread?.comments.nodes ?? [])]) ids.add(c.id)
  return { id: p.id, owner: ref.owner, repo: ref.repo, ...(d.repository?.databaseId ? { repoId: d.repository.databaseId } : {}), number: p.number, url: p.url, title: p.title, ...(p.body ? { body: p.body } : {}), ...(p.updatedAt ? { updatedAt: p.updatedAt } : {}), state: p.state, isDraft: p.isDraft, reviewDecision: p.reviewDecision, ...(p.author ? { author: p.author.login } : {}), baseSha: p.baseRefOid, ...(p.baseRefName ? { baseRef: p.baseRefName } : {}), headSha: p.headRefOid, ...(d.repository?.defaultBranchRef?.name ? { defaultRef: d.repository.defaultBranchRef.name } : {}), ...(p.isCrossRepository ? { crossRepo: true } : {}), ...(p.headRefName ? { headRef: p.headRefName } : {}), viewer: d.viewer.login, ...(o.comment ? { comment: d.comment ?? null } : {}), ...(o.ids ? { ids } : {}), ...(pend ? { pending: { id: pend.id, count: pend.comments.totalCount, ...(pend.commit?.oid ? { commit: pend.commit.oid } : {}), ...(pend.body ? { body: pend.body } : {}), ...(drafts.length || pend.body ? { mark: markOf(pend.body ?? '', [...older, ...drafts]) } : {}) } } : {}) }
}

async function pageAs<T>(gh: GitHub, query: string, vars: Record<string, unknown>, viewer?: string, o?: { noWait: true }): Promise<T> {
  const d = await gh.graphql<T & { viewer?: { login: string } }>(query, vars, o)
  if (viewer && d.viewer?.login !== viewer) throw new GhError('account', d.viewer?.login ?? '')
  return d
}

const commentsOf = (gh: GitHub, thread: string, fields: string, viewer?: string, o?: { noWait: true }) => async (after: string | null) =>
  (await pageAs<{ node: { comments: Page<never> } }>(gh, `query($id: ID!, $after: String) { ${viewer ? 'viewer { login }' : ''} node(id: $id) { ... on PullRequestReviewThread { comments(first: 100, after: $after) { nodes { ${fields} } pageInfo { hasNextPage endCursor } } } } }`, { id: thread, after }, viewer, o)).node.comments
/** One of the PR's lists, page by page. */
type PrRevision = Pick<PrMeta, 'headSha' | 'baseSha'>
const prList = <T>(gh: GitHub, ref: PrRef, list: string, args: string, fields: string, viewer?: string, o?: { noWait: true }, revision?: PrRevision) =>
  nodesOf<T>(async (after) => {
    const d = await pageAs<{ repository: { pullRequest: { headRefOid: string; baseRefOid: string } & Record<string, Page<T>> } }>(gh, `query(${PR_ARGS}, $after: String) { ${viewer ? 'viewer { login }' : ''} ${PR_AT} ${revision ? 'headRefOid baseRefOid ' : ''}${list}(${args}, after: $after) { nodes { ${fields} } pageInfo { hasNextPage endCursor } } } } }`, { ...ref, after }, viewer, o)
    const pr = d.repository.pullRequest
    if (revision && (after !== null || pr[list]!.pageInfo.hasNextPage) && (pr.headRefOid !== revision.headSha || pr.baseRefOid !== revision.baseSha)) throw new GhError('changed', 'the pull request revision')
    return pr[list]!
  })

/** Every review thread, with every comment (a thread's own comment pages fetched by its node id). */
export async function listThreads(gh: GitHub, ref: PrRef, viewer?: string, o?: { noWait: true }): Promise<GhThread[]> {
  const out: GhThread[] = []
  for await (const { comments: first, ...t } of prList<RawThread>(gh, ref, 'reviewThreads', 'first: 50', THREAD, viewer, o)) {
    const comments: GhComment[] = []
    for await (const c of nodesOf<RawComment>(commentsOf(gh, t.id, COMMENT, viewer, o), first)) comments.push(comment(c))
    out.push({ ...t, comments })
  }
  return out
}

/** How long the comments may take once the threads are in. */
const POSTS_GRACE_MS = 3_000
/** The one read of each PR, account and kind that nobody has shown yet, with the PR's `updatedAt` as it began. Whoever asks joins it,
 *  running or done, so a PR with thousands of comments gets there; one from before a change of the PR is left for a new one. */
const postReads = new Map<string, { at?: string; read: Promise<GhComment[]> }>()
const postsOf = (ref: PrRef) => `${ref.owner}/${ref.repo}#${ref.number} `.toLowerCase()
/** After a write from here, which GitHub may count into `updatedAt` a second late. */
export const forgetPosts = (ref: PrRef) => { for (const key of postReads.keys()) if (key.startsWith(postsOf(ref))) postReads.delete(key) }
const POST = 'id body url isMinimized minimizedReason author { __typename login avatarUrl(size: 40) }'
/** The PR's general comments and the text of its submitted reviews (the viewer's pending one is not among them). A kind that
 *  cannot be read is told in `failed`, at once also for a rate limit, and soon after `others` (the threads, read beside it) when it
 *  is slow: they do not wait. Read only: neither can be edited here. */
export async function listPosts(gh: GitHub, ref: PrRef, viewer?: string, others: Promise<unknown> = new Promise(() => {}), updatedAt?: string): Promise<{ posts: GhComment[]; failed?: PostsFailed }> {
  const failed: PostsFailed = {}
  const readOnly = { viewerCanUpdate: false, viewerCanDelete: false }
  const late = others.then(() => new Promise<undefined>((r) => setTimeout(r, POSTS_GRACE_MS)))
  const read = async <T extends RawPost>(kind: keyof PostsFailed, args: string, fields: string, post: (raw: T) => Pick<GhComment, 'createdAt' | 'state' | 'review'>) => {
    const all = async () => {
      const out: GhComment[] = []
      for await (const raw of prList<T>(gh, ref, kind, `first: 100${args}`, `${POST} ${fields}`, viewer, { noWait: true })) if (raw.body.trim()) out.push({ ...said(raw), ...readOnly, ...post(raw) })
      return out
    }
    const key = `${postsOf(ref)}${viewer} ${kind}`
    const known = postReads.get(key)
    const reading = known && known.at === updatedAt ? known : { at: updatedAt, read: all() }
    const drop = () => { if (postReads.get(key) === reading) postReads.delete(key) }
    if (reading !== known) (postReads.set(key, reading), reading.read.catch(drop))
    try {
      const read = await Promise.race([reading.read, late])
      if (read) return drop(), read
      failed[kind] = coded('gh.unread.slow')
      return []
    } catch (e) {
      // Another account now: all of the PR is read again (readPr).
      if (e instanceof GhError && e.code === 'account') throw e
      failed[kind] = (e as Error).message
      return []
    }
  }
  const posts = await Promise.all([
    read<RawPost & { createdAt: string }>('comments', '', 'createdAt', (c) => ({ createdAt: c.createdAt, state: 'SUBMITTED' })),
    read<RawPost & { submittedAt: string; state: NonNullable<GhComment['review']> }>('reviews', ', states: [COMMENTED, APPROVED, CHANGES_REQUESTED, DISMISSED]', 'submittedAt state', (x) => ({ createdAt: x.submittedAt, state: 'SUBMITTED', review: x.state }))
  ])
  return { posts: posts.flat(), ...(Object.keys(failed).length ? { failed } : {}) }
}

/** Every review comment's id, and nothing else of them: before a single comment, which tells its own by not being here. */
async function commentIds(gh: GitHub, ref: PrRef): Promise<Set<string>> {
  type Id = { id: string }
  const ids = new Set<string>()
  for await (const t of prList<Id & { comments: Page<Id> }>(gh, ref, 'reviewThreads', 'first: 100', 'id comments(first: 100) { nodes { id } pageInfo { hasNextPage endCursor } }'))
    for await (const c of nodesOf<Id>(commentsOf(gh, t.id, 'id'), t.comments)) ids.add(c.id)
  return ids
}

/** Every changed file's Viewed state for the viewer. */
export async function listViewed(gh: GitHub, ref: PrRef, viewer?: string, revision?: PrRevision): Promise<Record<string, ViewedState>> {
  // No prototype: a file named __proto__ keeps its state.
  const out: Record<string, ViewedState> = Object.create(null)
  for await (const f of prList<{ path: string; viewerViewedState: ViewedState }>(gh, ref, 'files', 'first: 100', 'path viewerViewedState', viewer, undefined, revision)) out[f.path] = f.viewerViewedState
  return out
}

type Submitted = { id: string; author: { login: string } | null; body: string; state: string; commit: { oid: string } | null }
/** Every review sent on the PR (the viewer's draft is not one). */
async function submittedReviews(gh: GitHub, ref: PrRef): Promise<Submitted[]> {
  const out: Submitted[] = []
  for await (const r of prList<Submitted>(gh, ref, 'reviews', 'first: 100, states: [COMMENTED, APPROVED, CHANGES_REQUESTED, DISMISSED]', 'id author { login } body state commit { oid }')) out.push(r)
  return out
}

// ---- merge ----
const CHECKS = `nodes { __typename ... on CheckRun { name status conclusion startedAt isRequired(pullRequestNumber: $number) checkSuite { workflowRun { event workflow { name } } } } ... on StatusContext { context state createdAt isRequired(pullRequestNumber: $number) } } pageInfo { hasNextPage endCursor }`
const OPEN_THREADS = 'nodes { isResolved } pageInfo { hasNextPage endCursor }'
/** Classic protection: `refUpdateRule` is what a viewer without admin rights reads of it. */
const PROTECTION = '{ requiresLinearHistory requiresConversationResolution requiredStatusCheckContexts }'
/** Whether merging is offered at all, and with `more` how. */
const offer = (repo = '', pr = '') => `query(${PR_ARGS}) { viewer { login } repository(owner: $owner, name: $repo) { viewerPermission isArchived ${repo} pullRequest(number: $number) { state isDraft reviewDecision headRefOid latestOpinionatedReviews(first: 100, writersOnly: true) { nodes { state author { login } commit { oid } } } ${pr} } } }`
const MERGE = offer('viewerDefaultMergeMethod mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed', `mergeable mergeStateStatus isMergeQueueEnabled isInMergeQueue baseRefName baseRef { refUpdateRule ${PROTECTION} branchProtectionRule ${PROTECTION} rules(first: 100) { totalCount nodes { type repositoryRuleset { databaseId } parameters { ... on PullRequestParameters { allowedMergeMethods requiredReviewThreadResolution } ... on RequiredStatusChecksParameters { requiredStatusChecks { context } } } } } } reviewThreads(first: 100) { ${OPEN_THREADS} } statusCheckRollup { contexts(first: 100) { ${CHECKS} } }`)
type RawCheck = { name?: string; context?: string; status?: string; conclusion?: string | null; state?: string; startedAt?: string | null; createdAt?: string; isRequired: boolean; checkSuite?: { workflowRun: { event: string; workflow: { name: string } } | null } | null }
type Protection = { requiresLinearHistory: boolean; requiresConversationResolution: boolean; requiredStatusCheckContexts: (string | null)[] | null }
type RawRule = { type: string; repositoryRuleset: { databaseId: number } | null; parameters: { allowedMergeMethods?: MergeMethod[] | null; requiredReviewThreadResolution?: boolean; requiredStatusChecks?: { context: string }[] } | null }
type RawPr = { state: string; isDraft: boolean; reviewDecision: string | null; mergeable: string; mergeStateStatus: string; isMergeQueueEnabled: boolean; isInMergeQueue: boolean; baseRefName: string; headRefOid: string; baseRef: { refUpdateRule: Protection | null; branchProtectionRule: Protection | null; rules: { totalCount: number; nodes: RawRule[] } | null } | null; latestOpinionatedReviews: { nodes: { state: string; author: { login: string } | null; commit: { oid: string } | null }[] } | null; reviewThreads: Page<{ isResolved: boolean }>; statusCheckRollup: { contexts: Page<RawCheck> } | null }
type RawMerge = { repository: { viewerPermission: string | null; isArchived: boolean; viewerDefaultMergeMethod: MergeMethod; mergeCommitAllowed: boolean; squashMergeAllowed: boolean; rebaseMergeAllowed: boolean; pullRequest: RawPr | null } | null }

const checkState = (c: RawCheck): 'passed' | 'skipped' | 'running' | 'failed' =>
  c.context !== undefined
    ? c.state === 'SUCCESS' ? 'passed' : c.state === 'PENDING' || c.state === 'EXPECTED' ? 'running' : 'failed'
    : c.status !== 'COMPLETED' ? 'running' : c.conclusion === 'SKIPPED' ? 'skipped' : c.conclusion === 'SUCCESS' || c.conclusion === 'NEUTRAL' ? 'passed' : 'failed'

const RULES_MET = ['CLEAN', 'HAS_HOOKS', 'UNSTABLE']
const approvals = (pr: Pick<RawPr, 'latestOpinionatedReviews'>) => (pr.latestOpinionatedReviews?.nodes ?? []).filter((x) => x.state === 'APPROVED')
/** Where no review is required there is no decision: the standing reviews are it. */
const changesAsked = (pr: Pick<RawPr, 'reviewDecision' | 'latestOpinionatedReviews'>) => pr.reviewDecision === 'CHANGES_REQUESTED' || (!pr.reviewDecision && !!pr.latestOpinionatedReviews?.nodes.some((x) => x.state === 'CHANGES_REQUESTED'))
/** Why merging is not offered at all. */
function notOffered(ref: PrRef, { repository: repo }: RawMerge, viewer: string) {
  const pr = repo?.pullRequest
  if (!pr) throw new GhError('notFound', `${ref.owner}/${ref.repo}#${ref.number}`)
  if (pr.state === 'MERGED') return 'merged'
  if (pr.state !== 'OPEN' || pr.isDraft) return 'closed'
  if (repo.isArchived || !['ADMIN', 'MAINTAIN', 'WRITE'].includes(repo.viewerPermission ?? '')) return 'forbidden'
  // With a decision still open, only the viewer who approved this head is told what else it waits for.
  if (pr.reviewDecision !== 'APPROVED' && !approvals(pr).some((x) => !pr.reviewDecision || (x.author?.login === viewer && x.commit?.oid === pr.headRefOid))) return 'unapproved'
  return undefined
}

/** Whether and how this PR can be merged now, from GitHub alone; a policy that cannot be read whole is an error, never a guess.
 *  A word instead says why merging is not offered: the PR is not open, the viewer cannot write, or nobody who counts approved it. */
export async function readMerge(gh: GitHub, ref: PrRef, viewer: string): Promise<MergeInfo | 'merged' | 'closed' | 'forbidden' | 'unapproved'> {
  let got: RawMerge
  try {
    got = await pageAs<RawMerge>(gh, MERGE, { ...ref }, viewer)
  } catch (e) {
    // The rules may be what cannot be read: that is said only where merging would be offered.
    const no = await pageAs<RawMerge>(gh, offer(), { ...ref }, viewer).then((x) => notOffered(ref, x, viewer)).catch(() => undefined)
    if (no) return no
    throw e
  }
  const no = notOffered(ref, got, viewer)
  if (no) return no
  const repo = got.repository!
  const pr = repo.pullRequest!

  const rules = pr.baseRef?.rules
  const allowed = { MERGE: repo.mergeCommitAllowed, SQUASH: repo.squashMergeAllowed, REBASE: repo.rebaseMergeAllowed }
  const pulls = rules?.nodes.filter((x) => x.type === 'PULL_REQUEST') ?? []
  if (!pr.baseRef || !rules || rules.totalCount > rules.nodes.length || pulls.some((x) => !x.parameters?.allowedMergeMethods) || Object.values(allowed).some((x) => typeof x !== 'boolean'))
    throw new GhError('mergePolicy', pr.baseRefName)
  const classic = [pr.baseRef.refUpdateRule, pr.baseRef.branchProtectionRule].filter((x) => x !== null)
  const linear = classic.some((x) => x.requiresLinearHistory) || rules.nodes.some((x) => x.type === 'REQUIRED_LINEAR_HISTORY')
  const methods = MERGE_METHODS.filter((x) => allowed[x] && !(linear && x === 'MERGE') && pulls.every((p) => p.parameters!.allowedMergeMethods!.includes(x)))
  const queue = pr.isInMergeQueue ? 'in' as const : pr.isMergeQueueEnabled || rules.nodes.some((x) => x.type === 'MERGE_QUEUE') ? 'required' as const : undefined

  // A rerun leaves the earlier run in the list: the newest of one name, workflow and event counts (as in `gh pr checks`). An optional one of that name is another check.
  const latest = new Map<string, RawCheck>()
  const morePages = async (after: string | null) => (await pageAs<{ repository: { pullRequest: { statusCheckRollup: { contexts: Page<RawCheck> } } } }>(gh, `query(${PR_ARGS}, $after: String) { viewer { login } ${PR_AT} statusCheckRollup { contexts(first: 100, after: $after) { ${CHECKS} } } } } }`, { ...ref, after }, viewer)).repository.pullRequest.statusCheckRollup.contexts
  if (pr.statusCheckRollup) for await (const c of nodesOf(morePages, pr.statusCheckRollup.contexts)) {
    const run = c.checkSuite?.workflowRun
    const key = JSON.stringify([c.context, c.name, run?.workflow.name, run?.event, c.isRequired])
    const old = latest.get(key)
    if (!old || (c.startedAt ?? c.createdAt ?? '') >= (old.startedAt ?? old.createdAt ?? '')) latest.set(key, c)
  }
  const checks = [...latest.values()].map((c) => ({ name: c.context ?? c.name!, required: c.isRequired, state: checkState(c) }))
  const count = (state: string, required: boolean) => checks.filter((c) => c.state === state && c.required === required).length
  const failed = count('failed', true)
  // A required check that has not reported yet is in no list of runs.
  const expected = new Set([...classic.flatMap((x) => x.requiredStatusCheckContexts ?? []), ...rules.nodes.flatMap((x) => x.parameters?.requiredStatusChecks?.map((c) => c.context) ?? [])])
  const waiting = count('running', true) + [...expected].filter((name) => name && !checks.some((c) => c.required && c.name === name)).length

  let open = 0
  if (classic.some((x) => x.requiresConversationResolution) || rules.nodes.some((x) => x.type === 'REQUIRED_REVIEW_THREAD_RESOLUTION' || x.parameters?.requiredReviewThreadResolution))
    for await (const x of nodesOf(async (after) => (await pageAs<{ repository: { pullRequest: { reviewThreads: Page<{ isResolved: boolean }> } } }>(gh, `query(${PR_ARGS}, $after: String) { viewer { login } ${PR_AT} reviewThreads(first: 100, after: $after) { ${OPEN_THREADS} } } } }`, { ...ref, after }, viewer)).repository.pullRequest.reviewThreads, pr.reviewThreads)) if (!x.isResolved) open++

  // mergeStateStatus only says "blocked": the facts name the reason, and hold for a viewer who could bypass the rule too.
  const block = ((): MergeInfo['block'] => {
    if (pr.mergeable === 'CONFLICTING' || pr.mergeStateStatus === 'DIRTY') return { why: 'conflicts' }
    if (changesAsked(pr)) return { why: 'changes' }
    if (pr.reviewDecision === 'REVIEW_REQUIRED') return { why: 'approvals' }
    if (failed) return { why: 'failed', n: failed }
    if (waiting) return { why: 'running', n: waiting }
    if (open) return { why: 'threads', n: open }
    if (pr.mergeStateStatus === 'BEHIND') return { why: 'behind' }
    if (pr.mergeable !== 'MERGEABLE' || pr.mergeStateStatus === 'UNKNOWN') return { why: 'checking' }
    if (!RULES_MET.includes(pr.mergeStateStatus)) return { why: 'blocked' }
  })()
  // The status counts classic protection for an administrator too. For whoever may bypass a ruleset GitHub does not say so, and its API merges past the rule without a word: not from here.
  if (!block && !queue) {
    const rulesets = new Set(rules.nodes.filter((x) => !['CREATION', 'DELETION', 'NON_FAST_FORWARD'].includes(x.type)).map((x) => x.repositoryRuleset?.databaseId))
    if (rulesets.has(undefined)) throw new GhError('mergePolicy', pr.baseRefName)
    for (const id of rulesets) if ((await gh.rest<{ current_user_can_bypass?: string }>(`repos/${ref.owner}/${ref.repo}/rulesets/${id}`)).current_user_can_bypass !== 'never') throw new GhError('mergeBypass', pr.baseRefName)
  }
  const method = methods.find((x) => x === repo.viewerDefaultMergeMethod) ?? methods[0]
  return {
    head: pr.headRefOid, base: pr.baseRefName, methods, ...(method ? { method } : {}), ...(queue ? { queue } : {}), ...(block ? { block } : {}), approvals: approvals(pr).length, ...(approvals(pr).length && approvals(pr).every((x) => x.commit?.oid !== pr.headRefOid) ? { older: true } : {}),
    checks: { passed: count('passed', true) + count('passed', false), running: count('running', false), failing: checks.filter((c) => c.state === 'failed' && !c.required).map((c) => c.name.slice(0, 200)).slice(0, 50) }
  }
}

const noStackField = (e: unknown) => e instanceof GhError && e.code === 'graphql' && /(?:field|selection).*['"\x60]stack['"\x60].*(?:doesn.t exist|not defined|not found)/i.test(e.detail)
type StackPr = Pick<RawPr, 'state' | 'isDraft' | 'mergeStateStatus' | 'reviewDecision' | 'headRefOid' | 'isInMergeQueue' | 'isMergeQueueEnabled'> & {
  number: number; title: string; headRefName: string; baseRefName: string
}

export async function readStack(gh: GitHub, ref: PrRef, viewer: string): Promise<PrStack | null | undefined> {
  type Repo = NonNullable<RawMerge['repository']>
  type Stack = { number: number; baseRefName: string; size: number; entries: { nodes: { position: number; pullRequest: StackPr | null }[] } }
  const query = offer('viewerDefaultMergeMethod mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed', `
    baseRefName stack {
      number baseRefName size
      entries(first: 100) { nodes { position pullRequest {
        number title headRefOid headRefName baseRefName state isDraft mergeStateStatus reviewDecision isInMergeQueue isMergeQueueEnabled
      } } }
    }
  `)
  const found = await pageAs<{ repository: Repo & { pullRequest: { baseRefName: string; stack: Stack | null } | null } }>(gh, query, { ...ref }, viewer, { noWait: true }).catch((e: unknown) => {
    if (noStackField(e)) return undefined
    throw e
  })
  if (!found) return undefined
  const repo = found.repository
  const pr = repo?.pullRequest
  if (!pr || !Object.hasOwn(pr, 'stack')) throw new GhError('mergePolicy', String(ref.number))
  const raw = pr.stack
  if (raw === null) return null
  const ordered = [...raw.entries.nodes].sort((a, b) => a.position - b.position)
  const layer = ordered.findIndex((entry) => entry.pullRequest?.number === ref.number)
  if (layer < 0 || ordered.length !== raw.size || ordered.some((entry, index) => !entry.pullRequest || entry.position !== index + 1)) throw new GhError('mergePolicy', raw.baseRefName)
  const current = ordered[layer]!.pullRequest!
  const baseLayer = ordered.find(({ pullRequest }) => pullRequest?.state === 'OPEN' && pullRequest.baseRefName === raw.baseRefName)?.pullRequest
  const queue = baseLayer?.isMergeQueueEnabled === true
  const allowed = { MERGE: repo.mergeCommitAllowed, SQUASH: repo.squashMergeAllowed, REBASE: repo.rebaseMergeAllowed }
  const methods = queue ? [] : MERGE_METHODS.filter((method) => allowed[method] === true)
  const method = methods.find((method) => method === repo.viewerDefaultMergeMethod) ?? methods[0]
  const blocked = ordered.slice(0, layer + 1).flatMap(({ pullRequest: item }) => item?.state === 'OPEN' && item.mergeStateStatus === 'BLOCKED' ? [item.number] : [])
  // The check field needs the number of its own PR, so only blocked rows need this follow-up.
  const contexts = blocked.length ? await pageAs<{ repository: Record<string, { statusCheckRollup: { contexts: Page<RawCheck> } | null } | null> }>(gh,
    `query($owner: String!, $repo: String!) { viewer { login } repository(owner: $owner, name: $repo) {
      ${blocked.map((n) => `p${n}: pullRequest(number: ${n}) { statusCheckRollup { contexts(first: 100) { ${CHECKS.replaceAll('$number', String(n))} } } }`).join(' ')}
    } }`, { owner: ref.owner, repo: ref.repo }, viewer, { noWait: true }).then((x) => x.repository).catch(() => undefined) : undefined
  const entries = ordered.map(({ pullRequest }) => {
    const p = pullRequest!
    const checks = contexts?.[`p${p.number}`]?.statusCheckRollup?.contexts.nodes
    const reason: PrStack['entries'][number]['reason'] = p.state === 'MERGED' ? undefined : p.state !== 'OPEN' ? 'closed'
      : p.isDraft ? 'draft' : p.mergeStateStatus === 'DIRTY' ? 'conflicts'
      : p.mergeStateStatus === 'BLOCKED' && p.reviewDecision === 'REVIEW_REQUIRED' ? 'approvals'
      : checks?.some((check) => check.isRequired && !['passed', 'skipped'].includes(checkState(check))) ? 'checks'
      : !RULES_MET.includes(p.mergeStateStatus) || typeof baseLayer?.isMergeQueueEnabled !== 'boolean' || (!queue && !method) ? 'blocked' : undefined
    return { number: p.number, title: p.title, branch: p.headRefName, head: p.headRefOid, state: p.state as PrStack['entries'][number]['state'], ...(reason ? { reason } : {}) }
  })
  const first = entries.slice(0, layer + 1).find((item) => item.reason)
  return { number: raw.number, base: raw.baseRefName, target: pr.baseRefName, entries, methods, queue, ...(method ? { method } : {}),
    readOnly: repo.isArchived || !['ADMIN', 'MAINTAIN', 'WRITE'].includes(repo.viewerPermission ?? ''), queued: current.isInMergeQueue,
    ...(first?.reason ? { block: { pr: first.number, reason: first.reason } } : {}) }
}

type AsyncStackAnswer = { status?: string; details?: { uuid?: string; message?: string } }
const STACK_UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const asyncStackPath = (ref: PrRef) => `repos/${ref.owner}/${ref.repo}/pulls/${ref.number}/merge-async`
function stackResult(answer?: AsyncStackAnswer): StackMergeResult {
  if (answer?.status === 'pending' && answer.details?.uuid && STACK_UUID.test(answer.details.uuid)) return { status: 'pending', uuid: answer.details.uuid }
  if (answer?.status === 'merged' || answer?.status === 'enqueued') return { status: answer.status }
  if (answer?.status === 'failed') return { status: 'failed', ...(answer.details?.message ? { message: answer.details.message.slice(0, 300) } : {}) }
  return { status: 'unknown' }
}
export async function pollStackMerge(gh: GitHub, ref: PrRef, uuid: string): Promise<StackMergeResult> {
  if (!STACK_UUID.test(uuid)) throw new GhError('invalid', 'merge UUID')
  const answer = await gh.request(`${asyncStackPath(ref)}/${uuid}`, { noWait: true, acceptStatus: [404] })
  if (answer.status === 404) return { status: 'unknown' }
  const body = JSON.parse(answer.body) as AsyncStackAnswer
  if (body?.status === 'pending') return { status: 'pending', uuid }
  const next = stackResult(body)
  if (next.status === 'unknown') throw new GhError('unknownOutcome', 'merge')
  return next
}

/** Send once. The calling tab follows the accepted UUID. */
export async function mergeStack(gh: GitHub, ref: PrRef, viewer: string, head: string, shown: PrStack, method = shown.method): Promise<StackMergeResult | { changed: PrStack | null }> {
  const latest = await readStack(gh, ref, viewer)
  if (!latest || JSON.stringify(latest) !== JSON.stringify(shown)) return { changed: latest ?? null }
  if (latest.readOnly || latest.block || latest.queued || (!latest.queue && (!method || !latest.methods?.includes(method))) ||
      latest.entries.find((entry) => entry.number === ref.number)?.head !== head || !stackScope(latest, ref.number).length) throw new GhError('mergeChanged', '')
  try {
    const answer = await gh.request(asyncStackPath(ref), { method: 'PUT', write: true, acceptStatus: [400, 409], body: {
      sha: head, merge_action: latest.queue ? 'merge_queue' : 'direct_merge',
      ...(!latest.queue && method ? { merge_method: method.toLowerCase() } : {})
    } })
    const result = stackResult(JSON.parse(answer.body) as AsyncStackAnswer)
    return answer.status === 409 ? { ...result, existing: true } : result
  } catch (e) {
    if (e instanceof GhError && !['unknownOutcome', 'network'].includes(e.code)) throw e
    return { status: 'unknown' }
  }
}

type Candidate = {
  number: number; title: string; headRefOid: string; headRefName: string; baseRefName: string; isCrossRepository: boolean
  stack: { number: number; size: number } | null
  stackEntry: { position: number } | null
}

export async function readStackOffer(gh: GitHub, ref: PrRef, viewer: string): Promise<StackOffer | undefined> {
  type Data = { repository: { viewerPermission: string; isArchived: boolean; defaultBranchRef: { name: string } | null; pullRequests: Page<Candidate> } | null }
  const read = (after: string | null) => pageAs<Data>(gh, `query($owner: String!, $repo: String!, $after: String) {
    viewer { login } repository(owner: $owner, name: $repo) {
      viewerPermission isArchived defaultBranchRef { name }
      pullRequests(states: OPEN, first: 100, after: $after) {
        nodes { number title headRefOid headRefName baseRefName isCrossRepository stack { number size } stackEntry { position } }
        pageInfo { hasNextPage endCursor }
      }
    }
  }`, { owner: ref.owner, repo: ref.repo, after }, viewer, { noWait: true }).then((data) => data.repository)
  const repo = await read(null)
  if (!repo || repo.isArchived || !['ADMIN', 'MAINTAIN', 'WRITE'].includes(repo.viewerPermission)) return
  const open: Candidate[] = []
  let scanned = 0
  for await (const item of nodesOf(async (cursor) => (await read(cursor))!.pullRequests, repo.pullRequests)) {
    if (!item.isCrossRepository) open.push(item)
    // shortcut: an incomplete search cannot rule out a fork, allow larger searches if such repositories need a preview.
    if (++scanned > 1000) return
  }
  const current = open.find((item) => item.number === ref.number)
  if (!current || current.stack) return
  const make = (item: Candidate) => ({ number: item.number, title: item.title, branch: item.headRefName, head: item.headRefOid, state: 'OPEN' as const })
  const below: Candidate[] = []
  const above: Candidate[] = []
  const seen = new Set([current.number])
  let item = current
  while (item.baseRefName !== repo.defaultBranchRef?.name) {
    const parents = open.filter((other) => other.headRefName === item.baseRefName)
    if (!parents.length) break
    if (parents.length !== 1) return
    const parent = parents[0]!
    if (seen.has(parent.number) || open.filter((other) => other.baseRefName === parent.headRefName).length !== 1) return
    seen.add(parent.number)
    below.unshift(parent)
    item = parent
    if (item.stack) break
  }
  for (let top = current; ;) {
    const children = open.filter((other) => other.baseRefName === top.headRefName)
    if (!children.length) break
    if (children.length !== 1 || seen.has(children[0]!.number) || children[0]!.stack) return
    top = children[0]!
    seen.add(top.number)
    above.push(top)
  }
  const chain = [...below, current, ...above]
  if (chain.length < 2 || chain.length > 100 || chain.some((part) => open.filter((other) => other.headRefName === part.headRefName).length !== 1)) return
  if (item.stack && item.stackEntry?.position !== item.stack.size) return
  const supported = await gh.request(`repos/${ref.owner}/${ref.repo}/stacks?pull_request=${ref.number}&per_page=1`, { noWait: true })
    .then(() => true, (error: unknown) => {
      if (error instanceof GhError && error.code === 'notFound') return false
      throw error
    })
  if (!supported) return
  if (!item.stack) return { base: item.baseRefName, entries: chain.map(make) }
  const existing = await readStack(gh, { ...ref, number: item.number }, viewer)
  const top = existing?.entries.at(-1)
  if (!existing || existing.number !== item.stack.number || top?.number !== item.number || top.branch !== item.headRefName || top.head !== item.headRefOid || existing.entries.length + chain.length - 1 > 100) return
  return { base: existing.base, entries: [...existing.entries, ...chain.slice(1).map(make)], existing: { number: existing.number, count: existing.entries.length } }
}

async function createStack(gh: GitHub, ref: PrRef, viewer: string, head: string, shown: StackOffer, through: number): Promise<Applied> {
  const current = await readStack(gh, ref, viewer)
  if (current) return { stackChanged: current }
  if (current === undefined) return { stackOffer: null }
  const fresh = await readStackOffer(gh, ref, viewer)
  if (!fresh || JSON.stringify(fresh) !== JSON.stringify(shown)) return { stackOffer: fresh ?? null }
  const end = fresh.entries.findIndex((part) => part.number === through) + 1
  const start = fresh.existing?.count ?? 0
  const selected = fresh.entries.slice(start, end)
  if (selected.length < (start ? 1 : 2) || selected.find((part) => part.number === ref.number)?.head !== head) return { stackOffer: fresh }
  const path = `repos/${ref.owner}/${ref.repo}/stacks${fresh.existing ? `/${fresh.existing.number}/add` : ''}`
  let failure: GhError | undefined
  let made: { number?: number; pull_requests?: ({ number: number } | null)[] } | undefined
  try {
    made = await gh.rest(path, { method: 'POST', write: true, body: { pull_requests: selected.map((part) => part.number) } })
  } catch (error) {
    if (error instanceof SyntaxError) failure = new GhError('unknownOutcome', 'create stack')
    else if (error instanceof GhError && ['invalid', 'unknownOutcome'].includes(error.code)) failure = error
    else throw error
  }
  if (!failure && ((fresh.existing && fresh.existing.number !== made?.number) || !Number.isInteger(made?.number) ||
      !Array.isArray(made?.pull_requests) || made.pull_requests.some((part) => !Number.isInteger(part?.number)) ||
      !selected.every((part) => made!.pull_requests!.some((entry) => entry?.number === part.number))))
    failure = new GhError('unknownOutcome', 'create stack')
  const expected = fresh.existing?.number ?? made?.number
  const stack = await readStack(gh, ref, viewer).catch(() => undefined)
  if (stack && (expected === undefined || expected === stack.number) &&
      selected.every((part) => stack.entries.some((entry) => entry.number === part.number))) return { stackChanged: stack }
  throw failure ?? new GhError('unknownOutcome', 'create stack')
}

/** The account gh uses now. */
export const viewerNow = (gh: GitHub, options?: { noWait: true }) => gh.graphql<{ viewer: { login: string } }>('query { viewer { login } }', {}, options).then((d) => d.viewer.login)

// ---- writes ----
export type Mutation =
  | { op: 'thread'; path: string; body: string; anchor?: LineAnchor }
  /** Add single comment: posted at once (a COMMENT review holding one thread); only with no pending review. */
  | { op: 'single'; path: string; body: string; anchor: LineAnchor }
  | { op: 'reply'; threadId: string; body: string }
  | { op: 'resolve' | 'unresolve'; threadId: string }
  /** `was`: the comment as the person saw it; changed on GitHub since (its text, or submitted) refuses the write. */
  | { op: 'edit'; commentId: string; body: string; was: CommentNow }
  | { op: 'delete'; commentId: string; was: CommentNow }
  | { op: 'viewed'; path: string; viewed: boolean }
  | { op: 'submit'; event: 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES'; body: string }
  | { op: 'discard' }
  /** `base`, `methods`: the target and the allowed methods as the person saw them. */
  | { op: 'merge'; method: MergeMethod; base: string; methods: MergeMethod[] }
  | { op: 'mergeStack'; stack: PrStack; method?: MergeMethod }
  | { op: 'createStack'; offer: StackOffer; through: number }
type CommentNow = { body: string; state: string }

/** What the person's screen showed when they pressed: every write carries it, and GitHub's state now must still match. */
export type Seen = { expectedHead: string; diff: DiffAt; /** The pending review shown (null: none). */ pending: PrMeta['pending'] | null; /** The account the PR was read with. */ viewer: string }
/** Read right before a write is sent: the comments or reviews already there where it goes (after a lost answer, only a new one can be
 *  this write's), and the comment an edit or delete is about (null: gone). */
type Before = { ids: Set<string>; comment?: CommentNow | null }
async function readBefore(gh: GitHub, ref: PrRef, seen: Seen, m: Mutation): Promise<Before> {
  if (m.op === 'single') return { ids: await commentIds(gh, ref) }
  // A shown draft review is read back by its id: no list to compare with.
  if (m.op === 'submit' && !seen.pending) return { ids: new Set((await submittedReviews(gh, ref)).map((r) => r.id)) }
  return { ids: new Set() }
}

const M = {
  addReview: 'mutation($pr: ID!, $commit: GitObjectID!) { addPullRequestReview(input: {pullRequestId: $pr, commitOID: $commit}) { pullRequestReview { id } } }',
  submitNew: 'mutation($pr: ID!, $commit: GitObjectID!, $event: PullRequestReviewEvent!, $body: String) { addPullRequestReview(input: {pullRequestId: $pr, commitOID: $commit, event: $event, body: $body}) { pullRequestReview { id state } } }',
  // No event: the review stays pending. The answer's newest threads hold the one it made.
  withThread: `mutation($pr: ID!, $commit: GitObjectID!, $event: PullRequestReviewEvent, $threads: [DraftPullRequestReviewThread]) { addPullRequestReview(input: {pullRequestId: $pr, commitOID: $commit, event: $event, threads: $threads}) { pullRequestReview { id comments(first: 1) { nodes { id } } pullRequest { reviewThreads(last: 5) { nodes { ${NEW_THREAD} } } } } } }`,
  thread: `mutation($input: AddPullRequestReviewThreadInput!) { addPullRequestReviewThread(input: $input) { thread { ${NEW_THREAD} } } }`,
  reply: `mutation($thread: ID!, $review: ID, $body: String!) { addPullRequestReviewThreadReply(input: {pullRequestReviewThreadId: $thread, pullRequestReviewId: $review, body: $body}) { comment { ${COMMENT} } } }`,
  resolve: 'mutation($id: ID!) { resolveReviewThread(input: {threadId: $id}) { thread { id isResolved viewerCanResolve viewerCanUnresolve } } }',
  unresolve: 'mutation($id: ID!) { unresolveReviewThread(input: {threadId: $id}) { thread { id isResolved viewerCanResolve viewerCanUnresolve } } }',
  edit: 'mutation($id: ID!, $body: String!) { updatePullRequestReviewComment(input: {pullRequestReviewCommentId: $id, body: $body}) { pullRequestReviewComment { id } } }',
  delete: 'mutation($id: ID!) { deletePullRequestReviewComment(input: {id: $id}) { clientMutationId } }',
  viewed: 'mutation($pr: ID!, $path: String!) { markFileAsViewed(input: {pullRequestId: $pr, path: $path}) { clientMutationId } }',
  unviewed: 'mutation($pr: ID!, $path: String!) { unmarkFileAsViewed(input: {pullRequestId: $pr, path: $path}) { clientMutationId } }',
  submit: 'mutation($review: ID!, $event: PullRequestReviewEvent!, $body: String) { submitPullRequestReview(input: {pullRequestReviewId: $review, event: $event, body: $body}) { pullRequestReview { id state } } }',
  merge: 'mutation($pr: ID!, $head: GitObjectID!, $method: PullRequestMergeMethod!) { mergePullRequest(input: {pullRequestId: $pr, expectedHeadOid: $head, mergeMethod: $method}) { pullRequest { state } } }',
  discard: 'mutation($review: ID!) { deletePullRequestReview(input: {pullRequestReviewId: $review}) { pullRequestReview { id } } }'
}
const SUBMITTED = { COMMENT: 'COMMENTED', APPROVE: 'APPROVED', REQUEST_CHANGES: 'CHANGES_REQUESTED' } as const

/** GitHub right before the write. */
type Now = { before: Before; pr: PrMeta }
/** Writes that speak about the diff shown: line writes, submit, merge, and marking a file Viewed (clearing one says nothing of it). */
const onDiff = (m: Mutation) => m.op === 'thread' || m.op === 'single' || m.op === 'reply' || m.op === 'submit' || m.op === 'merge' || m.op === 'mergeStack' || m.op === 'createStack' || (m.op === 'viewed' && m.viewed)
/** The PR now; for edit and delete with the comment in the same query, so its text, the account and the head are one read. For a
 *  reply and a thread, with the ids of the comments where it goes: its own thread's, the draft's. */
async function prNow(gh: GitHub, ref: PrRef, m: Mutation): Promise<{ pr: PrMeta; comment?: CommentNow | null; ids?: Set<string> }> {
  if (m.op === 'reply' || m.op === 'thread') {
    const { ids, ...pr } = await prMeta(gh, ref, { ids: true, ...(m.op === 'reply' ? { thread: m.threadId } : {}) })
    return { pr, ids }
  }
  if (m.op !== 'edit' && m.op !== 'delete') return { pr: await prMeta(gh, ref) }
  // A deleted comment fails the whole query (NOT_FOUND): the PR alone then says whether it was the comment.
  const got = await prMeta(gh, ref, { comment: m.commentId }).catch(async (e: unknown) => (e instanceof GhError && e.code === 'notFound' ? { ...(await prMeta(gh, ref)), comment: null } : Promise.reject(e)))
  const { comment, ...pr } = got
  return { pr, comment: comment ?? null }
}
/** Reads everything a write is checked against, the PR's state last: whatever else took long to read (a list of many
 *  pages, the merge base), a push, a draft or an account switch made meanwhile is seen. Only mutate calls it, for every
 *  write, for the second write inside one (a thread after the draft it opened) and for the cleanup of that draft. */
async function readNow(gh: GitHub, ref: PrRef, seen: Seen, m: Mutation): Promise<Now> {
  const before = await readBefore(gh, ref, seen, m)
  let { pr, comment, ids } = await prNow(gh, ref, m)
  if (ids) before.ids = ids
  if (comment !== undefined) before.comment = comment
  // Moved base tip: the merge base (the diff's old side, LEFT line numbers) may have moved with it. Again when it moved during the read.
  let base: { tip: string; mergeBase: string } | undefined
  while (onDiff(m) && pr.headSha === seen.expectedHead && seen.diff.mergeBase && pr.baseSha !== seen.diff.baseSha && pr.baseSha !== base?.tip) {
    base = { tip: pr.baseSha, mergeBase: await mergeBaseOf(gh, ref, pr.baseSha, pr.headSha) }
    pr = await prMeta(gh, ref)
  }
  return { before, pr: base?.tip === pr.baseSha ? { ...pr, mergeBase: base.mergeBase } : pr }
}

/** The one check of what the person saw (`seen`) against GitHub now, for every write:
 *  - the account gh writes as, for all of them (`gh auth switch` since the PR was read);
 *  - the PR head, for all of them;
 *  - the review's diff (head and base), for a write that speaks about it (onDiff);
 *  - the pending review, where it decides what is published or lost: whole for submit and discard, which one it is (id and
 *    commit) for a thread or a reply (they join it); a thread, a reply or a submit only into a draft on the head shown;
 *  - the comment itself, for edit and delete. */
function changedSince({ expectedHead, diff, pending: saw, viewer }: Seen, { pr, before }: Now, m: Mutation): GhError | undefined {
  if (pr.viewer !== viewer) return new GhError('account', pr.viewer)
  if (pr.headSha !== expectedHead) return new GhError('stale', pr.headSha.slice(0, 7), { head: pr.headSha })
  if (onDiff(m)) {
    const off = diffDiffers(diff, pr)
    if (off === 'head') return new GhError('localAhead', `${diff.head?.slice(0, 7) ?? '?'} ≠ ${pr.headSha.slice(0, 7)}`)
    if (off) return new GhError('invalid', `the PR's base moved (${pr.baseRef ?? pr.baseSha.slice(0, 7)}): refresh first`)
  }
  const draft = pr.pending
  const sameReview = draft?.id === saw?.id && draft?.commit === saw?.commit
  const whole = sameReview && draft?.count === saw?.count && draft?.mark === saw?.mark
  if (m.op === 'reply' || m.op === 'thread' ? !sameReview : (m.op === 'submit' || m.op === 'discard') && !whole) return new GhError('changed', 'the pending review')
  // Its last read holds the newest 100 comments only: an older page, read before it, may be edited meanwhile on the web.
  if ((m.op === 'submit' || m.op === 'discard') && draft && draft.count > 100) return new GhError('draftLarge', String(draft.count))
  // A draft on another commit, or on one GitHub does not name: a thread would take this diff's lines there, and submit would
  // approve that commit. Discarding it (as shown) stays the way out.
  if (draft && (m.op === 'thread' || m.op === 'reply' || m.op === 'submit')) {
    if (!draft.commit) return new GhError('draftCommit', draft.id)
    if (draft.commit !== expectedHead) return new GhError('oldDraft', draft.commit.slice(0, 7))
  }
  if (m.op === 'edit' || m.op === 'delete') {
    const now = before.comment
    if (now?.body !== m.was.body || now.state !== m.was.state) return new GhError('changed', 'the comment')
  }
  return undefined
}

/** `saved`: what GitHub answered with, to draw at once; without it the PR has to be read again to show the write. */
export type Applied = { reconciled?: boolean; pendingId?: string; saved?: Saved; stackResult?: StackMergeResult; stackChanged?: PrStack | null; stackOffer?: StackOffer | null }
type NewThread = Omit<GhThread, 'comments'> & { comments: { nodes: RawComment[] } }
const threadSaved = (x?: NewThread): Saved | undefined => (x ? { ...x, comments: x.comments.nodes.map(comment) } : undefined)

/** Runs one write from what the person saw, once GitHub reads the same (readNow, changedSince). On an unknown outcome it reads
 *  GitHub back once: found counts as done, anything else stays unknown (the text stays with the person). Never sends the
 *  write a second time. */
export async function mutate(gh: GitHub, ref: PrRef, seen: Seen, m: Mutation): Promise<Applied> {
  const checked = async (as: Seen, op: Mutation) => {
    const now = await readNow(gh, ref, as, op)
    const changed = changedSince(as, now, op)
    if (changed) throw changed
    return now
  }
  const first = await checked(seen, m)
  const { pr } = first
  if (m.op === 'createStack') return createStack(gh, ref, seen.viewer, seen.expectedHead, m.offer, m.through)
  if (m.op === 'mergeStack') {
    const result = await mergeStack(gh, ref, seen.viewer, seen.expectedHead, m.stack, m.method)
    return 'changed' in result ? { stackChanged: result.changed } : { stackResult: result }
  }
  // The comments there right before the write itself: a second write inside this call reads them again (see thread).
  let { before } = first
  // Every read that tells a lost write's outcome: as the account that wrote it, in the same answer (asViewer).
  const as = asViewer(gh, pr.viewer)
  // The pending review this call itself opened, as the screen would show it: what the thread after it and its cleanup are checked against.
  let created: string | undefined
  const ours = (): Seen => ({ ...seen, pending: { id: created!, count: 0, commit: seen.expectedHead } })
  // A draft this call opened for a thread GitHub then refused is deleted again, not left empty: only once it reads back
  // as it was made (empty, on this head, this account's). Unreadable or changed, it stays: an empty draft costs nothing, lost web drafts do.
  const refused = async (e: unknown) => {
    if (!created) return e
    const discard: Mutation = { op: 'discard' }
    if (await checked(ours(), discard).then(() => true, () => false)) await gh.graphql(M.discard, { review: created }, { write: true, cleanup: true }).catch(() => undefined)
    return e
  }
  const unnamed = (): never => { throw new GhError('unknownOutcome', 'GitHub did not say what it saved') }
  /** What a write of the person's words made. An answer with neither that nor an error is no proof: GitHub is read back, the words stay until then. */
  const made = async <T>(query: string, variables: Record<string, unknown>): Promise<T> => {
    const answer = Object.values(await gh.graphql<Record<string, Record<string, T | null> | null>>(query, variables, { write: true }))[0]
    return Object.values(answer ?? {})[0] ?? unnamed()
  }
  /** This write's comment: the person's, with its text, and not there before it was sent. */
  const sent = (c: GhComment) => c.author === pr.viewer && c.body === (m as { body?: string }).body && !before.ids.has(c.id) && (m.op !== 'thread' || c.state === 'PENDING') // a thread's ids are the draft's only
  // A lost answer's thread is found by its place too: the same text may be on another line of the file.
  const placed = (t: GhThread, path: string, a?: LineAnchor) => t.path === path && (a ? t.line === a.line && t.diffSide === a.side && (t.startLine ?? t.line) === (a.startLine ?? a.line) : t.subjectType === 'FILE')
  const lineOf = (a: LineAnchor) => ({ line: a.line, side: a.side, ...(a.startLine !== undefined ? { startLine: a.startLine, startSide: a.startSide } : {}) })
  const posted = (path: string, a?: LineAnchor) => async () => (await listThreads(as, ref)).some((t) => placed(t, path, a) && t.comments.some(sent))
  /** A review's state and body, null once it is gone: told by one answer that also shows the account and the PR, as a review that
   *  account cannot see is not found either. */
  const reviewAt = async (id: string) => {
    type Told = { repository?: { pullRequest: { id: string } | null } | null; node?: { state: string; body?: string | null } | null }
    const d = await as.graphql<Told>(`query(${PR_ARGS}, $id: ID!) { ${PR_AT} id } } node(id: $id) { ... on PullRequestReview { state body } } }`, { ...ref, id })
    if (!d.repository?.pullRequest || (d.node !== null && !d.node?.state)) throw new GhError('notFound', 'the PR')
    return d.node
  }
  let check: () => Promise<boolean>
  let run: () => Promise<unknown>
  let saved: Saved | undefined
  let review: string | undefined
  /** The comment and the review that holds it in one write: sent at once, or without `event` the start of a pending review. */
  const withThread = async (path: string, body: string, a: LineAnchor, event?: 'COMMENT') => {
    type Made = { id: string; comments: { nodes: { id: string }[] }; pullRequest: { reviewThreads: { nodes: NewThread[] } } }
    const got = await made<Made>(M.withThread, { pr: pr.id, commit: seen.expectedHead, event, threads: [{ path, body, ...lineOf(a) }] })
    if (!event) review = got.id
    const id = got.comments.nodes[0]?.id ?? unnamed()
    saved = threadSaved(got.pullRequest.reviewThreads.nodes.find((t) => t?.comments.nodes[0]?.id === id))
  }
  switch (m.op) {
    case 'thread': {
      const a = m.anchor
      check = posted(m.path, a)
      if (!pr.pending && a) {
        run = () => withThread(m.path, m.body, a)
        break
      }
      if (!pr.pending) {
        // Lost, it is never taken for a draft found afterwards: that one may be the person's own from the web.
        created = (await made<{ id: string }>(M.addReview, { pr: pr.id, commit: seen.expectedHead })).id
        // The second write goes through the same check, against the draft just made.
        before = (await checked(ours(), m).catch(async (e: unknown) => Promise.reject(await refused(e)))).before
      }
      review = pr.pending?.id ?? created!
      const input = { pullRequestReviewId: review, path: m.path, body: m.body, ...(a ? { subjectType: 'LINE', ...lineOf(a) } : { subjectType: 'FILE' }) }
      run = async () => {
        const thread = await made<NewThread>(M.thread, { input })
        saved = threadSaved(thread.comments.nodes[0] ? thread : unnamed())
      }
      break
    }
    case 'single': {
      // GitHub keeps one pending review per person: with one open, the comment belongs in it.
      if (pr.pending) throw new GhError('changed', 'a pending review is open')
      run = () => withThread(m.path, m.body, m.anchor, 'COMMENT')
      check = posted(m.path, m.anchor)
      break
    }
    case 'reply':
      review = pr.pending?.id
      run = async () => {
        saved = { id: m.threadId, comments: [comment(await made<RawComment>(M.reply, { thread: m.threadId, review: review ?? null, body: m.body }))] }
      }
      check = async () => !!(await listThreads(as, ref)).find((t) => t.id === m.threadId)?.comments.some(sent)
      break
    case 'resolve':
    case 'unresolve':
      run = async () => (saved = Object.values(await gh.graphql<Record<string, { thread?: Saved } | undefined>>(M[m.op], { id: m.threadId }, { write: true }))[0]?.thread)
      check = async () => (await listThreads(as, ref)).find((t) => t.id === m.threadId)?.isResolved === (m.op === 'resolve')
      break
    case 'edit':
      run = () => made(M.edit, { id: m.commentId, body: m.body })
      check = async () => (await listThreads(as, ref)).some((t) => t.comments.some((c) => c.id === m.commentId && c.body === m.body))
      break
    case 'delete':
      run = () => gh.graphql(M.delete, { id: m.commentId }, { write: true })
      check = async () => !(await listThreads(as, ref)).some((t) => t.comments.some((c) => c.id === m.commentId))
      break
    case 'viewed':
      run = () => gh.graphql(m.viewed ? M.viewed : M.unviewed, { pr: pr.id, path: m.path }, { write: true })
      check = async () => ((await listViewed(as, ref))[m.path] === 'VIEWED') === m.viewed
      break
    case 'submit': {
      const state = SUBMITTED[m.event]
      const normalize = (body: string) => body.replace(/\r\n?/g, '\n').trim()
      const summary = normalize(m.body)
      // Without a summary, GitHub may keep the text the pending review already had.
      const bodies = [summary, ...(summary ? [] : [normalize(pr.pending?.body ?? '')])]
      const matches = (r: { state: string; body?: string | null } | null | undefined) =>
        r?.state === state && (r.body === null || typeof r.body === 'string') && bodies.includes(normalize(r.body ?? ''))
      if (pr.pending) {
        const id = pr.pending.id
        run = () => made(M.submit, { review: id, event: m.event, body: m.body || null })
        check = async () => matches(await reviewAt(id))
      } else {
        run = () => made(M.submitNew, { pr: pr.id, commit: seen.expectedHead, event: m.event, body: m.body || null })
        check = async () => (await submittedReviews(as, ref)).some((r) => r.author?.login === pr.viewer && !before.ids.has(r.id) && matches(r) && r.commit?.oid === seen.expectedHead)
      }
      break
    }
    case 'merge': {
      // Refused here: GitHub's API lets an administrator merge what the rules block.
      const now = await readMerge(gh, ref, pr.viewer)
      if (now === 'forbidden') throw new GhError('forbidden', 'merging needs write access')
      if (typeof now === 'string' || now.queue || now.block || now.base !== m.base || now.methods.join() !== m.methods.join() || !now.methods.includes(m.method)) throw new GhError('mergeChanged', '')
      if (now.head !== seen.expectedHead) throw new GhError('stale', now.head.slice(0, 7), { head: now.head })
      // readMerge may read more pages and rulesets after these: read them again as the last thing before the write. The write itself names only the head.
      const last = await pageAs<{ repository: { pullRequest: (RawPr & { stack: { number: number } | null }) | null } | null } & RawMerge>(
        gh, offer('', 'mergeStateStatus baseRefName stack { number }'), { ...ref }, pr.viewer
      ).then((answer) => {
        if (answer.repository?.pullRequest?.stack !== null) throw new GhError('mergeChanged', '')
        return answer
      }).catch((e: unknown) => {
        if (!noStackField(e)) throw e
        return pageAs<RawMerge>(gh, offer('', 'mergeStateStatus baseRefName'), { ...ref }, pr.viewer)
      })
      const lastPr = last.repository?.pullRequest
      if (notOffered(ref, last, pr.viewer) || !lastPr || changesAsked(lastPr) || lastPr.baseRefName !== m.base || !RULES_MET.includes(lastPr.mergeStateStatus)) throw new GhError('mergeChanged', '')
      run = async () => {
        const d = await gh.graphql<{ mergePullRequest: { pullRequest: { state: string } | null } | null }>(M.merge, { pr: pr.id, head: seen.expectedHead, method: m.method }, { write: true })
          .catch((e: unknown) => Promise.reject(e instanceof GhError && e.extra.untyped ? new GhError('unknownOutcome', e.detail) : e))
        if (d.mergePullRequest?.pullRequest?.state !== 'MERGED') throw new GhError('unknownOutcome', 'mergePullRequest')
      }
      // GitHub may still be merging when the answer is lost: a PR that stays open proves nothing.
      check = async () => {
        for (let reads = 1; ; reads++) {
          const { state } = await prMeta(as, ref)
          if (state === 'MERGED') return true
          if (state !== 'OPEN') throw new GhError('mergeChanged', '')
          if (reads === 3) return false
          await gh.sleep(2_000)
        }
      }
      break
    }
    case 'discard': {
      const id = pr.pending?.id
      if (!id) return {}
      run = () => gh.graphql(M.discard, { review: id }, { write: true })
      // Done means it is gone: no longer a draft may also be published, from the web.
      check = async () => {
        const found = await reviewAt(id)
        if (found !== null && found?.state !== 'PENDING') throw new GhError('changed', 'the pending review')
        return found === null
      }
      break
    }
  }
  try {
    // shortcut: the account is checked in the last read, a separate gh process; a `gh auth switch` in the moment between that read and this write still writes as the new account. Pin one identity per write if gh ever offers one without handling its token.
    await run()
    return { ...(review ? { pendingId: review } : {}), ...(saved ? { saved } : {}) }
  } catch (e) {
    if (e instanceof GhError && e.code !== 'unknownOutcome') throw await refused(e)
    const done = await check().catch((told: unknown) => (told instanceof GhError && (told.code === 'changed' || told.code === 'mergeChanged') ? Promise.reject(told) : false))
    // Not found is no proof either: the read can be behind the write. So the outcome stays unknown, and a review opened for it stays too.
    if (!done) throw e
    return { reconciled: true, ...(review ? { pendingId: review } : {}) }
  }
}

/** `gh` whose every GraphQL read also returns the account it ran as, and fails unless that is `viewer`: what another account
 *  sees (its own drafts, its own Viewed marks, none of the first one's) says nothing of a write the first one made. */
function asViewer(gh: GitHub, viewer: string): GitHub {
  const as = Object.create(gh) as GitHub
  as.graphql = async <T>(query: string, variables: Record<string, unknown>, o?: { write?: boolean }) => {
    // A `node` that does not exist is an answer too (null), once the same answer shows the account; any other error is none.
    const d = await gh.graphql<T & { viewer?: { login: string } }>(query.replace('{', '{ viewer { login } '), variables, o).catch((e: unknown) => (e instanceof GhError && e.extra.data ? (e.extra.data as T & { viewer?: { login: string } }) : Promise.reject(e)))
    if (d.viewer?.login !== viewer) throw new GhError('account', d.viewer?.login ?? '?')
    return d
  }
  return as
}

/** The commit GitHub diffs a PR against (the merge base of its base tip and head). */
export async function mergeBaseOf(gh: GitHub, ref: PrRef, base: string, head: string): Promise<string> {
  return (await gh.rest<{ merge_base_commit: { sha: string } }>(`repos/${ref.owner}/${ref.repo}/compare/${base}...${head}?per_page=1`)).merge_base_commit.sha
}

// ---- a PR as a review file, without a checkout ----
type RestFile = { filename: string; previous_filename?: string; status: string; additions: number; deletions: number; changes: number; patch?: string }
export const FILES_CAP = 3000
/** How many files without a patch are rebuilt from their blobs (each two contents reads). */
const REBUILD_MAX = 60
const REBUILD_BYTES = 1024 * 1024

/** A REST `patch` (hunks only, no file headers) → hunks with real line numbers. */
export function patchHunks(patch: string) {
  return parseUnifiedDiff(`--- a/x\n+++ b/x\n${patch}`)[0]?.hunks ?? []
}

/** Two texts → hunks, with git's own diff on temp files (no repository needed). */
export async function diffTexts(base: string, head: string, checkout?: string) {
  const dir = await mkdtemp(join(tmpdir(), 'verdict-'))
  try {
    await writeFile(join(dir, 'a'), base)
    await writeFile(join(dir, 'b'), head)
    // Exit 1 is "they differ"; anything else is git failing, never an empty diff.
    const out = await new Promise<string>((resolve, fail) => execProgram('git', [...DIFF, '--no-index', '-U3', '--', join(dir, 'a'), join(dir, 'b')], { maxBuffer: 16 * 1024 * 1024, avoid: checkout ? [checkout] : [] }, (e, stdout) => (e && (e as { code?: unknown }).code !== 1 ? fail(e) : resolve(String(stdout)))))
    const hunks = parseUnifiedDiff(out)[0]?.hunks ?? []
    // Texts that differ with no hunk: git failed (exit 1 with nothing printed) or called them binary; never "equal".
    if (base !== head && !hunks.length) throw new Error('no text diff')
    return hunks
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** A file's text at a commit, from GitHub. */
const contentsAt = (ref: PrRef, path: string, sha: string) => `repos/${ref.owner}/${ref.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${sha}`
export const fileAt = (gh: GitHub, ref: PrRef, path: string, sha: string) =>
  gh.request(contentsAt(ref, path, sha), { accept: 'application/vnd.github.raw' }).then((r) => r.body)

/** A file at the tip of a branch (or at a commit) in one request that waits for no rate limit. Undefined where there is none, '' for a folder. A branch that is gone is an error: it says nothing of the file. */
export async function smallFileAt(gh: GitHub, repo: Pick<PrRef, 'owner' | 'repo'>, path: string, ref: string, max: number): Promise<string | undefined | 'tooLarge'> {
  type Entry = { type?: string; encoding?: string; content?: string; size?: number }
  const entry = await gh.rest<Entry>(contentsAt({ ...repo, number: 0 }, path, encodeURIComponent(ref)), { accept: 'application/vnd.github.object+json', noWait: true })
    .catch((e: unknown) => { if (e instanceof GhError && e.code === 'notFound' && !/no commit found/i.test(e.detail)) return undefined; throw e })
  if (!entry) return
  if (entry.type !== 'file') return ''
  if ((entry.size ?? 0) > max || entry.encoding !== 'base64' || typeof entry.content !== 'string') return 'tooLarge'
  return new TextDecoder().decode(Uint8Array.from(atob(entry.content), (c) => c.charCodeAt(0)))
}

/** Read the exact path first, then as gitFileAt does, in the tree at the same commit. */
export async function citedFileAt(gh: GitHub, ref: PrRef, path: string, sha: string, resolveSuffix: boolean): Promise<CitedFile> {
  try {
    const entry = await gh.rest<{ type?: string; encoding?: string; content?: string; submodule_git_url?: string }>(contentsAt(ref, path, sha), { accept: 'application/vnd.github.object+json' })
    if (entry?.type !== 'file' || entry.submodule_git_url) {
      if (resolveSuffix) throw new GhError('notFound', `${path} is not a file`)
      throw new Error(coded('git.notFile', { path }))
    }
    const text = entry.encoding === 'base64' && typeof entry.content === 'string'
      ? new TextDecoder('utf-8', { ignoreBOM: true }).decode(Uint8Array.from(atob(entry.content), (c) => c.charCodeAt(0)))
      : await fileAt(gh, ref, path, sha)
    return { path, text }
  } catch (e) {
    if (!resolveSuffix || !(e instanceof GhError) || e.code !== 'notFound') throw e
    const repo = `repos/${ref.owner}/${ref.repo}/git`
    const commit = await gh.rest<{ tree: { sha: string } }>(`${repo}/commits/${sha}`)
    const tree = await gh.rest<{ truncated: boolean; tree: { path: string; type: string }[] }>(`${repo}/trees/${encodeURIComponent(commit.tree.sha)}?recursive=1`)
    const matches = tree.tree.flatMap((item) => item.type === 'blob' && item.path.endsWith('/' + path) ? [item.path] : [])
    if (tree.truncated) return { path, text: '', matches, partial: true }
    if (!matches.length) throw new Error(coded('cited.none', { path }))
    if (matches.length > 1) return { path, text: '', matches }
    const at = matches[0]
    return { path: at, text: await fileAt(gh, ref, at, sha) }
  }
}

/** A failure about the whole account, not one read: the build stops. */
const stopsAll = (e: unknown) => e instanceof GhError && ['auth', 'sso', 'rateLimited'].includes(e.code)

/** `keep`: files whose lines are kept before others' when not all fit (fitted); those a review that takes this diff has something on. */
export async function buildRemoteReview(gh: GitHub, ref: PrRef, keep: string[] = [], checkout?: string): Promise<Review> {
  type Pull = { title: string; body: string | null; html_url: string; changed_files: number; head: { sha: string; repo?: { owner?: { login?: string } } }; base: { sha: string; ref?: string } }
  const at = `repos/${ref.owner}/${ref.repo}/pulls/${ref.number}`
  // GitHub's PR diff is against the merge base, not base's tip: rebuilt files read their old side there (unknown:
  // they are `missing`, as base's tip would show base's own changes as the PR's), and line writes check it has not moved.
  const baseOf = (p: Pull) => mergeBaseOf(gh, ref, p.base.sha, p.head.sha).catch((e) => {
    if (stopsAll(e)) throw e
    return undefined
  })
  const diffOf = (p: Pull) => Promise.all([gh.restAll<RestFile>(`${at}/files?per_page=100`, FILES_CAP / 100), baseOf(p)])
  // The file list has no commit of its own: read the PR again after it, so a push in between is not labelled with the old head.
  let pull = await gh.rest<Pull>(at)
  let [list, mergeBase] = await diffOf(pull)
  for (let tries = 1; ; tries++) {
    const now = await gh.rest<Pull>(at)
    if (now.head.sha === pull.head.sha && now.base.ref === pull.base.ref) {
      if (now.base.sha === pull.base.sha) break
      // A moved base tip moves the diff only with the merge base (base merged some of the head): else the list holds.
      if (mergeBase && mergeBase === await baseOf(now)) {
        pull = now
        break
      }
    }
    if (tries >= 3) throw new GhError('stale', now.head.sha.slice(0, 7), { head: now.head.sha })
    pull = now
    ;[list, mergeBase] = await diffOf(pull)
  }
  const { items, more } = list
  if (!items.length) throw new GhError('invalid', 'the pull request changes no files')
  const contents = (path: string, sha: string) => fileAt(gh, ref, path, sha)
  const files: ReviewFile[] = []
  const rebuilds: (() => Promise<void>)[] = []
  items.forEach((f, i) => {
    const status = f.status === 'added' ? 'added' : f.status === 'removed' ? 'deleted' : undefined
    const base = { path: f.filename, ...(status ? { status } : {}), ...(f.previous_filename ? { previousPath: f.previous_filename } : {}) } as ReviewFile
    if (f.patch) return void (files[i] = { ...base, hunks: patchHunks(f.patch) })
    // GitHub gives a binary file no patch and 0 changes: only its blobs tell it from a pure rename, or its name when it is a picture's.
    if (f.status === 'renamed' && f.changes === 0) return void (files[i] = { ...base, hunks: [], note: 'renamed' })
    if (f.changes === 0 && PICTURE.test(f.filename)) return void (files[i] = { ...base, hunks: [], note: 'binary' })
    files[i] = { ...base, hunks: [], note: 'missing' }
    if (rebuilds.length >= REBUILD_MAX || (!mergeBase && status !== 'added')) return
    rebuilds.push(async () => {
      try {
        const [a, b] = await Promise.all([status === 'added' ? '' : contents(f.previous_filename ?? f.filename, mergeBase!), status === 'deleted' ? '' : contents(f.filename, pull.head.sha)])
        if (a.includes('\0') || b.includes('\0')) files[i] = { ...base, hunks: [], note: 'binary' }
        else if (a.length <= REBUILD_BYTES && b.length <= REBUILD_BYTES) files[i] = { ...base, hunks: await diffTexts(a, b, checkout), note: 'rebuilt' }
      } catch (e) {
        if (stopsAll(e)) throw e
      }
    })
  })
  // Six at a time, as gh.lines reads.
  for (let i = 0; i < rebuilds.length; i += 6) await Promise.all(rebuilds.slice(i, i + 6).map((rebuild) => rebuild()))
  const url = parsePrUrl(pull.html_url)
  const named = url && samePr(url, ref) ? url : ref
  // One that fits no file even so is refused where it is written (mcp/tools.ts save).
  const review: Review = {
    version: 4,
    title: `#${ref.number} ${pull.title}`,
    summary: (pull.body ?? '').slice(0, 2000),
    status: 'open',
    files: files.map(bothSides),
    findings: [],
    notes: [],
    // The number survives the 80-char cap: a cut one would give two PRs one file. In GitHub's own casing, whatever was typed.
    id: `gh-${named.owner}-${named.repo}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 79 - String(ref.number).length) + `-${ref.number}`,
    github: { url: pull.html_url, owner: named.owner, repo: named.repo, number: ref.number, headSha: pull.head.sha, baseSha: pull.base.sha, ...(pull.head.repo?.owner?.login ? { headOwner: pull.head.repo.owner.login } : {}), ...(mergeBase ? { mergeBase } : {}), ...(pull.base.ref ? { baseRef: pull.base.ref } : {}), ...(more || pull.changed_files > items.length ? { filesCapped: pull.changed_files } : {}) }
  }
  return fitted(review, keep) ?? review
}

/** The GitHub repo gh resolves for this folder (its remote), for a bare PR number. */
export async function repoOf(exec: Exec): Promise<{ owner: string; repo: string } | undefined> {
  const r = await exec(['repo', 'view', '--json', 'owner,name'])
  if (r.missing) throw new GhError('noGh', 'gh')
  if (r.code !== 0) return undefined
  const j = JSON.parse(r.stdout) as { owner?: { login?: string }; name?: string }
  return j.owner?.login && j.name ? { owner: j.owner.login, repo: j.name } : undefined
}

/** The GitHub repo a remote's URL is of, an SSH alias by the host ssh itself resolves it to (as gh does). `unknown`: an alias
 *  ssh knows nothing of, which says nothing; `unread`: ssh was ended before it answered (its time limit); a URL on any other
 *  host is simply not GitHub's. */
export async function githubRepoAt(cwd: string, url: string): Promise<{ repo?: string; unknown?: true; unread?: true }> {
  const repo = repoOfRemote(url)
  const at = remoteAt(url)
  if (repo || !at?.ssh) return repo ? { repo } : {}
  const out = await new Promise<string | undefined>((ok) => execProgram('ssh', ['-G', at.host], { cwd, timeout: 10_000 }, (e, o) => ok((e as { signal?: string } | null)?.signal ? undefined : e ? '' : String(o))))
  if (out === undefined) return { unread: true }
  const host = /^hostname (\S+)/m.exec(out)?.[1]?.toLowerCase() ?? at.host.toLowerCase()
  if (host === 'github.com' || host === 'ssh.github.com') return { repo: at.repo }
  return host.includes('.') ? {} : { unknown: true }
}

type Listed = { url?: string; title?: string; isDraft?: boolean; state?: string; isCrossRepository?: boolean; headRepository?: { name?: string } | null; headRepositoryOwner?: { login?: string } | null }
const LISTED = 'url,title,isDraft,state,isCrossRepository,headRepository,headRepositoryOwner'
/** How many PRs of a branch name are read in one repo, and how many open ones once those are not all. */
const LIST = 30
const LIST_OPEN = 100
/** `gh pr …` in a repo named by its own name; a repo or PR that is not there is an empty list. */
async function prsIn(exec: Exec, repo: string, args: string[]): Promise<Listed[]> {
  const r = await exec(['pr', ...args, '--repo', repo, '--json', LISTED])
  if (r.missing) throw new GhError('noGh', 'gh')
  if (r.code === 0) return [JSON.parse(r.stdout) as Listed[]].flat()
  if (/no pull requests? found|could not resolve to a/i.test(r.stderr)) return []
  if (/gh auth login|not logged in/i.test(r.stderr)) throw new GhError('auth', r.stderr.trim())
  if (/SAML|single sign-on/i.test(r.stderr)) throw new GhError('sso', r.stderr.trim())
  // Offline, a rate limit, a server error: not "no PR".
  throw new GhError('network', r.stderr.trim() || `gh ${r.code}`)
}

/** Per checkout and branch, the PR the person picked where more than one fits (gh.load). For the worker's life. */
const picks = new Map<string, { ref: PrRef; order: number }>()
let pickOrder = 0
const choiceHolds = new Map<string, string>()
export type PrChoiceGuard = {
  version: number
  check(): void
  hold(id: string): void
  release(id: string): void
}
/** The PR of a branch: `head` (a checkout review's), else the checked-out one. The only lookup of a PR by branch or by the
 *  number its config pulls, by one rule for every caller; none is a `noPr` error. The branch's remote is read first and its
 *  repo named in every question: an equal name, number or commit in another repo is another PR.
 *
 *  Where git itself says a branch lives, in its order:
 *    it follows  branch.<name>.remote and .merge (`@{upstream}`), read from the remote's fetch URL
 *    it goes to  what `git push` takes (`%(push:remotename)`: branch.<name>.pushRemote, remote.pushDefault, branch.<name>.remote),
 *                at each of that remote's push URLs (pushurl, pushInsteadOf), as the branch its push refspec names; without
 *                one under its own name (push.default `upstream`: the followed one's)
 *  Both are asked, neither before the other. A followed branch of another name is this one when git says so: a renamed branch
 *  (its reflog), `pr-<n>` and a fork's URL (as gh pr checkout and src/pr-local.ts write them), push.default `upstream`. Else
 *  it may only be where this one was started: the remote's default branch is never it, another is for the person to tell.
 *
 *  One open PR is the answer; with none open, the newest closed one. More than one, one that only may be, or one while another
 *  place could not be read: `whichPr` names them and the person picks (`pick`, kept for later lookups). What was picked is
 *  looked for among those that fit at every lookup: gone from them, the person is asked again, though only one is left.
 *  `open`: only an open one. `about`: the PR the caller has in mind, taken when it fits. `ask`: the person wants to pick
 *  again, so `whichPr` whatever fits. */
export async function prOfHead(cwd: string, head?: string, o: { open?: boolean; pick?: PrRef; about?: PrRef; expected?: PrRef; guard?: (guard: PrChoiceGuard) => void; ask?: boolean; git?: (args: string[]) => Promise<string>; gh?: Exec } = {}): Promise<PrRef> {
  const order = o.pick ? ++pickOrder : 0
  const none = () => new GhError('noPr', '')
  const git = (...args: string[]) => (o.git ?? ((a: string[]) => run(cwd, a)))(args).then(printed, () => '')
  // A head that names no branch (a SHA, a tag, a detached HEAD) has no PR to find: never the checked-out branch's.
  const full = head === undefined ? await git('rev-parse', '--symbolic-full-name', 'HEAD') : isSafeRef(head) ? await git('rev-parse', '--symbolic-full-name', head) : ''
  const [, kind, rest] = /^refs\/(heads|remotes)\/(.+)$/.exec(full) ?? []
  if (!rest) throw none()
  const remotes = (await git('remote')).split('\n').filter(Boolean)
  type Place = [url: string, name: string]
  const fetches = (r: string) => git('ls-remote', '--get-url', '--', r)
  const pushes = async (r: string) => (remotes.includes(r) ? (await git('remote', 'get-url', '--push', '--all', r)).split('\n') : [await fetches(r)])
  /** Where the branch lives, and where it only may. */
  const places: Place[] = []
  const maybe: Place[] = []
  let pull: string | undefined
  if (kind === 'remotes') {
    // A remote's name may hold a `/`: the longest one it starts with.
    const remote = remotes.filter((x) => rest.startsWith(`${x}/`)).sort((a, b) => b.length - a.length)[0]
    if (remote) places.push([await fetches(remote), rest.slice(remote.length + 1)])
  } else {
    const has = async (r: string, name = rest) => !!(await git('rev-parse', '--verify', '-q', `refs/remotes/${r}/${name}`))
    const cfg = (key: string) => git('config', `branch.${rest}.${key}`)
    const merge = await cfg('merge')
    pull = /^refs\/pull\/(\d+)\/head$/.exec(merge)?.[1]
    const tracked = /^refs\/heads\/(.+)$/.exec(merge)?.[1]
    const from = (await cfg('remote')).replace(/^\.$/, '') // a name, or a fork's URL as gh pr checkout writes it
    if (pull) from && places.push([await fetches(from), rest])
    else {
      const [goes = '', ref = ''] = (await git('for-each-ref', '--format=%(push:remotename)%00%(push:remoteref)', full)).split('\0')
      const unsaid = remotes.length === 1 ? remotes[0]! : 'origin' // git's own, when no config names one
      const specs = (await git('config', '--get-all', `remote.${goes || unsaid}.push`)).split('\n').map((l) => l.replace(/^\+/, '').split(':'))
      const sources = await Promise.all(specs.map(([src]) => src && !src.includes('*') && git('rev-parse', '--symbolic-full-name', '--verify', '--end-of-options', src)))
      let wildcard = false
      const targets = specs.flatMap(([src, dest], i) => {
        if (sources[i] === full) return [dest || full]
        if (wildcard || !src?.includes('*') || !dest?.includes('*')) return []
        const [before = '', after = ''] = src.split('*')
        if (full.length < before.length + after.length || !full.startsWith(before) || !full.endsWith(after)) return []
        wildcard = true
        return [dest.replace('*', full.slice(before.length, full.length - after.length))]
      })
      if (ref) targets.unshift(ref)
      const dst = targets[0]
      const to = (goes || (dst ? unsaid : '')).replace(/^\.$/, '')
      /** Its name there; none when it is sent to a ref that is no branch. */
      const names = dst ? [...new Set(targets.flatMap((target) => /^(?:refs\/heads\/|(?!refs\/))(.+)$/.exec(target)?.[1] ?? []))] : [rest]
      const as = names[0]
      const follows = from && tracked && tracked !== rest ? tracked : undefined
      const isIt =
        !!follows &&
        (!remotes.includes(from) ||
          /^pr-\d+(-\d+)?$/.test(rest) ||
          (!dst && to === from && /^(upstream|tracking)$/.test(await git('config', 'push.default'))) ||
          (await git('reflog', 'show', '--format=%gs', full)).includes(`renamed refs/heads/${follows} to refs/heads/`))
      if (from && tracked === rest) places.push([await fetches(from), rest])
      if (follows && isIt) places.push([await fetches(from), follows])
      // Its own name on the remote it goes to; beside a followed branch that is it, only where that remote has one.
      const own = !!to && !!as && (!!dst || !isIt || to !== from || (await has(to, as)))
      if (own) for (const url of await pushes(to)) for (const name of names) places.push([url, name])
      if (follows && !isIt && !(to && as && (await has(to, as))) && (await git('symbolic-ref', '-q', `refs/remotes/${from}/HEAD`)) !== `refs/remotes/${from}/${follows}`) maybe.push([await fetches(from), follows])
      // Nothing says whose it is: the only remote, or the one that has the branch.
      if (!to) {
        const yes = await Promise.all(remotes.map((r) => has(r)))
        const having = remotes.length > 1 ? remotes.filter((_, i) => yes[i]) : remotes
        for (const r of having) (having.length === 1 ? places : maybe).push(...[await fetches(r), ...(await pushes(r))].map((url): Place => [url, rest]))
      }
    }
  }
  let failed: unknown
  const repoAt = async (url: string) => {
    const found = await githubRepoAt(cwd, url)
    if (found.unknown || found.unread) failed ??= new GhError('network', `could not resolve the GitHub SSH host for ${remoteAt(url)?.host}`)
    return found.repo
  }
  const exec = o.gh ?? ghExec(cwd)
  let crowded: string | undefined
  const uniq = (prs: PrChoice[]) => prs.filter((p, i) => prs.findIndex((q) => samePr(q, p)) === i)
  /** The PRs that fit these places: the open ones, else the newest of each repo. */
  const fits = async (at: Place[]) => {
    const repos = await Promise.all(at.map(async ([url, name]) => ({ from: await repoAt(url), name })))
    const others = async () => Promise.all(remotes.map(async (r) => repoAt(await fetches(r))))
    const found = await Promise.all(
      repos.map(async ({ from, name }, i) => {
        if (!from || repos.findIndex((x) => x.from === from && x.name === name) !== i) return []
        const { prs, ...left } = await (pull ? prsIn(exec, from, ['view', pull]).then((prs) => ({ prs }) as BranchPrs) : branchPrs(exec, from, name, await others())).catch((e: unknown): BranchPrs => ({ prs: [], failed: e }))
        failed ??= left.failed
        crowded ??= left.full
        return prs.flatMap((p) => {
          const pr = parsePrUrl(p.url ?? '')
          return pr ? [{ ...pr, title: (p.title ?? '').slice(0, 120), state: p.state ?? '', ...(p.isDraft ? { isDraft: true as const } : {}) }] : []
        })
      })
    )
    const open = found.flat().filter((p) => p.state === 'OPEN')
    const last = found.flatMap((l) => l.filter((p, i) => l.findIndex((q) => q.owner === p.owner && q.repo === p.repo) === i))
    return { open: open.length > 0, prs: uniq(open.length || o.open ? open : last) }
  }
  const sure = await fits(places)
  const key = `${cwd}\0${full}`
  const remembered = picks.get(key)
  const picked = o.pick ?? remembered?.ref
  // One picked of those it only may be is looked for there again.
  const wanted = o.about ?? picked
  const may = sure.prs.length && !o.ask && (!wanted || sure.prs.some((p) => samePr(wanted, p))) ? undefined : await fits(maybe)
  const prs = uniq([...sure.prs, ...(may?.prs.filter((p) => may.open || samePr(wanted, p)) ?? [])])
  if (!prs.length) throw failed ?? (crowded ? new GhError('network', `${crowded} has ${LIST_OPEN}+ open PRs from a branch of this name, and not all were read`) : none())
  const one = (x?: PrRef) => x && prs.find((p) => samePr(x, p))
  // Another place could not be read, or not to the end: the one found is not known to be the only one.
  const only = sure.prs.length === 1 && !failed && !crowded ? sure.prs[0] : undefined
  // What the person picked is never swapped for the one that is left.
  const told = o.ask ? undefined : (one(o.about) ?? (picked ? one(picked) : only))
  if (!told || (o.expected && !samePr(o.expected, told))) {
    const gone = !o.ask && picked && !one(picked) && !failed && !crowded ? `${picked.owner}/${picked.repo}#${picked.number}` : undefined
    throw new GhError('whichPr', failed instanceof Error ? (failed instanceof GhError ? failed.detail : failed.message) : '', { prs, ...(failed ? { failed } : {}), ...(gone ? { gone } : {}), ...(crowded ? { full: crowded } : {}) })
  }
  const { owner, repo, number } = told
  if (o.pick && samePr(o.pick, told) && order > (picks.get(key)?.order ?? 0)) {
    if (choiceHolds.has(key)) throw new GhError('busy', 'applying the branch PR refresh')
    picks.set(key, { ref: { owner, repo, number }, order })
  }
  if (o.guard) {
    if (o.pick ? picks.get(key)?.order !== order : picks.get(key) !== remembered) throw new GhError('changed', 'the branch PR choice')
    const version = picks.get(key)?.order ?? 0
    const check = () => {
      if ((picks.get(key)?.order ?? 0) !== version) throw new GhError('changed', 'the branch PR choice')
    }
    o.guard({
      version,
      check,
      hold(id) {
        check()
        if (choiceHolds.has(key)) throw new GhError('busy', 'applying the branch PR refresh')
        choiceHolds.set(key, id)
      },
      release(id) {
        if (choiceHolds.get(key) === id) choiceHolds.delete(key)
      }
    })
  }
  return { owner, repo, number }
}

/** Those found, with what could not be read: a repo that failed, or one that lists more open ones than were read. */
type BranchPrs = { prs: Listed[]; failed?: unknown; full?: string }
/** The PRs whose head is branch `name` of repo `from`: in that repo, or (a fork's) in another remote's repo or its parent. */
async function branchPrs(exec: Exec, from: string, name: string, remotes: (string | undefined)[]): Promise<BranchPrs> {
  let full: string | undefined
  let failed: unknown
  // Through pr list: gh pr view reads an all-digit branch name as a PR number.
  const read = (repo: string, state: string, limit: number) => prsIn(exec, repo, ['list', '--head', name, '--state', state, '--limit', String(limit)])
  const list = async (repo: string) => {
    const all = await read(repo, 'all', LIST)
    if (all.length < LIST) return all
    // The newest 30, strangers' forks with a branch of this name among them: an older one may still be open, so those are read too.
    const open = await read(repo, 'open', LIST_OPEN).catch((e: unknown) => {
      failed ??= e
      return undefined
    })
    if (!open) return all
    if (open.length >= LIST_OPEN) full = repo
    return [...open, ...all.filter((p) => p.state !== 'OPEN')]
  }
  // A renamed repo is listed under its new name, so that is read first.
  const repo = await new GitHub(exec).rest<{ full_name?: string; parent?: { full_name: string } }>(`repos/${from}`).catch((e: unknown) => (e instanceof GhError && ['notFound', 'forbidden'].includes(e.code) ? undefined : Promise.reject(e)))
  const [now, parent] = [repo?.full_name?.toLowerCase() ?? from, repo?.parent?.full_name.toLowerCase()]
  const others = [...new Set([...remotes, parent])].filter((x): x is string => !!x && x !== from && x !== now)
  const [own, ...theirs] = await Promise.all([now, ...others].map((r) => list(r).catch((e: unknown) => ((failed ??= e), []))))
  const prs = [...theirs.flat().filter((p) => `${p.headRepositoryOwner?.login}/${p.headRepository?.name}`.toLowerCase() === now), ...own!.filter((p) => !p.isCrossRepository)]
  // A repo that could not be read (another sign-on, offline) may have one too: said with those found.
  return { prs, ...(failed ? { failed } : {}), ...(full ? { full } : {}) }
}
