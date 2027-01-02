// Orca holds 1,024 keys and 5 MiB for a plugin and refuses every write past that. Verdict keeps several records per review, so
// the ones of the reviews not used for longest go together, long before that. This file is the one place that knows which
// records belong to a review. Not here: change-send, change-desk and asks (gh-worker.ts sweepChanges), draft and sent (what a person
// wrote; editor/sync.ts ends them after 14 days) and the settings-like keys. None of those is ever deleted to make room.
import type { OrcaWorkerApi } from 'orca/worker'
import type { JsonValue } from 'orca/host'
import { ledgerKey } from './cost'
import { openQuestion } from './decisions'
import { parseReview, type Review } from './format'
import { waitingForAgent } from './panel-model'
import { runActive } from './skills'

type StorageApi = OrcaWorkerApi['storage']
const KEYS = 1024
const BYTES = 5 * 1024 * 1024
/** Records go once this share of either limit is used, down to the lower one. */
const [HIGH, LOW] = [0.75, 0.5]
const DAY = 24 * 3600_000
/** A review used again within this is not noted again: opening a tab is no write each time. */
export const NOTED_MS = 3600_000
/** The shared records one review names at most; the ones it used last stay. */
const ALSO = 40

/** When a review was last open in a tab, from which files, and the records it shares with others (`also`; one that ends in `:`
 *  names all that start with it). A key per review, so two workers never write over each other's. */
type Used = { at: number; files: string[]; also: string[] }
const USED = 'used:'
/** Records named by their review. */
const OWN = /^(?:used|view|view-migrated|cost|seen|cursor-start:(?:finding|files):cost):([^@]+)/
/** Records named by something else: a PR head, a diff, a workspace, a title. Theirs is the review whose `also` names them. */
const SHARED = /^(?:pr-start|review-order-v1|changed-behavior|new-code-marks|skills|card-height):/

const json = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
const nameOf = (r: Review) => ledgerKey(r).slice('cost:'.length)
const nameIn = (key: string) => {
  const height = /^card-height:\[("(?:[^"\\]|\\.)*"),/.exec(key)
  return height ? (json(height[1]!) as string | undefined) : OWN.exec(key)?.[1]
}
const asUsed = (v: unknown): Used | undefined => {
  const u = v as Partial<Used> | null
  return u && Number.isFinite(u.at) && Array.isArray(u.files) && Array.isArray(u.also) ? (u as Used) : undefined
}
const names = (u: Used, key: string) => u.also.some((a) => a === key || (a.endsWith(':') && key.startsWith(a)))
/** Which review a card's kept height is of. */
export const heightScope = (r: Review) => JSON.stringify([
  r.id ?? null, r.id ? null : r.title, r.branch, r.github?.owner.toLowerCase(), r.github?.repo.toLowerCase(), r.github?.number
])
/** An agent still owes this review something. */
const busy = (r: Review) => runActive(r) || r.findings.some((f) => openQuestion(f) || f.explain?.requests.some(waitingForAgent))

/** Orca refused the write for want of room. It gives no code of its own, only this message. */
const isFull = (e: unknown) => /\bstorage exceeds /.test(String((e as Error | undefined)?.message ?? e))
/** `set`, with room made once and the write tried again when storage is full. `say`: it is still full. */
export const setWithRoom = (set: StorageApi['set'], free: () => Promise<unknown>, say: () => void): StorageApi['set'] => {
  const newest = new Map<string, object>()
  return async (key, value) => {
    const mine = {}
    newest.set(key, mine)
    try {
      await set(key, value)
    } catch (e) {
      if (!isFull(e)) throw e
      await free().catch(() => undefined) // a worker from before this has no such request
      if (newest.get(key) !== mine) return // written again meanwhile: this value is the older one
      await set(key, value).catch((again: unknown) => {
        if (isFull(again)) say()
        throw again
      })
    } finally {
      if (newest.get(key) === mine) newest.delete(key)
    }
  }
}

type Deps = {
  log: (text: string) => void
  /** Storage is full and nothing more may go. */
  say: () => void
  /** The files of the review tabs used last. */
  tabs: () => Promise<string[]>
  read: (file: string) => Promise<string>
}
export function reviewRecords(storage: StorageApi, deps: Deps) {
  const reviewIn = async (file: string) => {
    const r = parseReview(await deps.read(file).catch(() => ''))
    return r.ok ? r.review : undefined
  }
  /** The reviews that stay whatever their age: in a tab used last, or with an unsent text, a question card or a running skill. */
  async function held(keys: string[]) {
    const kept = new Set<string>()
    const files = new Set(await deps.tabs())
    for (const file of Object.keys((await storage.get('skills.drives')) ?? {})) files.add(file.split('\n')[0]!)
    for (const key of keys) {
      if (key.startsWith('sent:')) {
        const at = json(/^sent:(\[.*\])@/.exec(key)?.[1] ?? '')
        if (Array.isArray(at)) files.add(String(at[1]))
        else kept.add(key.slice('sent:'.length).split('@')[0]!) // an older one, by the review's name
      } else if (key.startsWith('change-desk:')) {
        const card = json(key.slice('change-desk:'.length))
        if (Array.isArray(card)) files.add(String(card[0])), kept.add(String(card[1]))
      } else if (key.startsWith('asks:cost:')) kept.add(key.slice('asks:cost:'.length))
      else if (key.startsWith('draft:')) {
        const scope = ((await storage.get(key)) as { scope?: unknown } | null)?.scope
        const box = json(String(scope).replace(/^box:/, ''))
        if (!Array.isArray(box)) continue
        kept.add(String(box[1]))
        const at = json(String(box[0]))
        if (Array.isArray(at)) files.add(String(at[1]))
      }
    }
    for (const file of files) {
      const r = await reviewIn(file)
      if (r) kept.add(nameOf(r))
    }
    return kept
  }

  async function sweep(weigh: boolean) {
    const keys = await storage.keys()
    let count = keys.length
    if (!weigh && count <= KEYS * HIGH) return
    const sizes = new Map<string, number>()
    // As Orca counts them: the whole store as JSON with an indent of 2.
    if (weigh) for (const key of keys) sizes.set(key, new TextEncoder().encode(JSON.stringify({ [key]: await storage.get(key) }, null, 2)).length - 2)
    let bytes = [...sizes.values()].reduce((sum, n) => sum + n, 0)
    const over = (share: number) => count > KEYS * share || bytes > BYTES * share
    if (!over(HIGH)) return
    const before = count
    const readUsed = async (from: string[]) => {
      const found = new Map<string, Used>()
      for (const key of from) {
        const u = key.startsWith(USED) && asUsed(await storage.get(key))
        if (u) found.set(key.slice(USED.length), u)
      }
      return found
    }
    let used = await readUsed(keys)
    const named = (key: string) => [...used.values()].some((u) => names(u, key))
    const shared = new Set(keys.filter((key) => SHARED.test(key) && nameIn(key) === undefined))
    // Records from before `used` have no time: Orca lists keys in the order they were made, so those go first, the first made
    // before the others.
    const groups = new Map<string, string[]>()
    for (const key of keys) {
      const name = nameIn(key)
      if (name !== undefined) groups.set(name, [...(groups.get(name) ?? []), key])
    }
    const remove = async (key: string) => {
      await storage.delete(key)
      count--
      bytes -= sizes.get(key) ?? 0
    }
    const stay = await held(keys)
    const at = (name: string) => used.get(name)?.at ?? 0
    for (const [name, own] of [...groups].sort(([a], [b]) => at(a) - at(b))) {
      if (!over(LOW)) break
      const u = used.get(name)
      if (stay.has(name) || Date.now() - at(name) < DAY) continue
      if (u && (await Promise.all(u.files.map(reviewIn))).some((r) => r && nameOf(r) === name && busy(r))) continue
      // Opened since, maybe by another worker.
      if ((asUsed(await storage.get(USED + name))?.at ?? 0) !== at(name)) continue
      used.delete(name)
      for (const key of own) if (key !== USED + name) await remove(key)
      if (!u) continue
      for (const key of shared) if (names(u, key) && !named(key)) shared.delete(key), await remove(key)
      await remove(USED + name) // last: a sweep cut short leaves the review to the next one
    }
    // A shared record no review names may be of one that is open, and a model call was paid for it: only once no review may go,
    // and not when a tab has named it since. Few reviews are left by then, so reading theirs each time is cheap.
    for (const key of shared) {
      if (!over(LOW)) break
      if (named(key)) continue
      used = await readUsed(await storage.keys())
      if (!named(key)) await remove(key)
    }
    deps.log(`storage: ${before - count} old records removed, ${count} left`)
    return before - count
  }
  let sweeping: Promise<unknown> | undefined
  let stuckAt = 0
  /** One at a time. `weigh`: counts the bytes too, which reads every record. */
  const free = (weigh = true) => (sweeping ??= sweep(weigh)
    .then((gone) => void (weigh && gone === 0 && (stuckAt = Date.now())), (e: unknown) => deps.log(`storage not swept: ${String(e)}`))
    .catch(() => undefined) // the log failed too: nobody waits for every sweep
    .finally(() => { sweeping = undefined }))
  /** For a refused write. Nothing could go a moment ago: every record is not read again for each write that fails. */
  const room = async () => void (Date.now() - stuckAt > 60_000 && (await free()))
  let said = false
  const set = setWithRoom((key, value) => storage.set(key, value), room, () => {
    if (!said) deps.say()
    said = true
  })

  let notes: Promise<unknown> = Promise.resolve()
  /** The review was used now: from `file`, with these shared records. */
  const note = (name: string, file: string | undefined, also: string[]) =>
    (notes = notes.then(async () => {
      const old = asUsed(await storage.get(USED + name))
      if (old && Date.now() - old.at < NOTED_MS && (!file || old.files.includes(file)) && also.every((a) => old.also.includes(a))) return
      await set(USED + name, {
        at: Date.now(),
        files: [...new Set([...(old?.files ?? []), ...(file ? [file] : [])])],
        also: [...(old?.also ?? []).filter((a) => !also.includes(a)), ...also].slice(-ALSO)
      } satisfies JsonValue)
      if (!old) void free(false) // not awaited: the notes behind this one tell the sweep what was opened since
    }).catch((e: unknown) => deps.log(`review use not noted: ${String(e)}`)))
  return {
    set, free, room,
    opened: (r: Review, file: string, also: string[]) => note(nameOf(r), file, [...also, ...(r.id ? [] : [`card-height:${heightScope(r)}:`])]),
    /** A cached answer of the review with this ledger. */
    shares: (ledger: string | undefined, key: string) => {
      const name = ledger && nameIn(ledger)
      if (name) void note(name, undefined, [key])
    }
  }
}
