// 리뷰 스킬 ▾ (src/skills.ts): the header button whose popover lists the review skills the agent session
// reported, the run's chips (queued, running, done, failed) and the finding filter by skill. The list and
// the run live in the review file (the MCP tools and the worker write them); this module only reads them.
import type { Finding, Review } from '../src/format'
import { mergeSkills, runActive, runningSkill, type Skill, type SkillSaid, type SkillStatus } from '../src/skills'
import type { PluginRequestInput } from 'orca'
import type { ReviewMdDraft, ReviewMdLook, SkillsWhere } from '../src/protocol'
import { codeOf, coded, locale, t, text as textOf } from '../src/i18n'
import { elapsed, focusSoon } from './github'
import type { hub } from './main'
import { focusTerminal, ofTab, onFrame, pendingActions, sent, tab, why, store, stored } from './pending'

export type SkillsHost = {
  review(): Review | undefined
  /** Its ledger key: one per review the tab shows, also for one without an id. */
  cost(): string
  /** The file the tab is (or was last) bound to. */
  file(): string | undefined
  /** The attached agent session (agent.attach), if any. */
  session(): { terminalId: string; agent: string } | undefined
  /** 에이전트 열기: focuses the session, or launches one. */
  openAgent(): Promise<void>
  /** A button that needs the session: off until the first look for it ends. */
  needing(): ReturnType<typeof hub.needing>
  /** 에이전트 열기 is on its way (the chip's press or this popover's). */
  opening(): boolean
  /** Why the last 에이전트 열기 failed (until the next press). */
  openFailed(): string | undefined
  /** The repository is known to have no REVIEW.md and one can be drafted in it (`new`), or to have one to add to (`add`). */
  draftable(): 'new' | 'add' | undefined
  where(): Omit<SkillsWhere, 'review'>
  /** Asks review.bind again (it failed when the review opened); `bound` is set when it finds the file. */
  rebind(): Promise<void>
  render(): void
  /** The chip filter changed: the list shows other findings. */
  filtered(): void
  flash(text: string): () => void
  toast(text: string): void
}

let host: SkillsHost
let open = false
/** The ticked skills and the run's press (its busy mark, its failure and Retry) belong to the review they were made on. */
const picks = new Map<string, Set<string>>()
const picked = () => picks.get(host.cost()) ?? picks.set(host.cost(), new Set()).get(host.cost())!
const runKey = () => `run ${host.cost()}`
/** A session that was just opened is waited for (STARTING_MS in src/handoff.ts). */
const SEND = { timeoutMs: 90_000 }
const askedSince = new Map<string, number>()
/** Asked for their list by this editor, per session, file and review: each review file gets its own answer (a refresh asks again). */
const asked = new Set<string>()
let filter: string | undefined
/** Why the last ask did not reach the session, by askOf; shown instead of the endless 받는 중. */
const askFailed = new Map<string, string>()

const draftVisible = () => document.visibilityState === 'visible' && innerWidth > 0

let presses = pendingActions(() => {})
export function mountSkills(next: SkillsHost) {
  host = next
  presses = pendingActions(() => host.render())
  addEventListener('pointerdown', (e) => {
    if (open && !(e.target as Element | null)?.closest?.('.skills-wrap')) (open = false), host.render()
  })
  onFrame('skills.draftChanged', () => void lookDraft())
  // Orca may miss an agent's last status (its terminal was closed): asked again while the draft is being written.
  const refreshDraft = () => {
    const session = host.session()
    const id = session && askOf(session)
    const since = id && askedSince.get(id)
    if (session && id && since && host.review() && !listOf(host.review()!)) {
      void tab('ask.session', { terminalId: session.terminalId, since }).then(({ ended }) => {
        if (!ended || askedSince.get(id) !== since) return
        askedSince.delete(id)
        asked.delete(id)
        host.render()
      }).catch(() => {})
    } else if (id && since) askedSince.delete(id)
    const known = draftKnown()
    if ((known?.draft?.kind === 'writing' || known?.look?.result === 'running') && draftVisible()) void lookDraft()
  }
  setInterval(refreshDraft, 15_000)
  addEventListener('resize', () => { if (open) readSuggestion() })
  document.addEventListener('visibilitychange', () => {
    if (draftVisible()) {
      if (open) readSuggestion()
      void lookDraft()
    }
  })
  return { button, chips, said, filtered, sessionLooked: (pressed?: boolean) => (void lookDraft(), sessionLooked(pressed)), notice, reviewed }
}

const whereOf = (tags: string[]): SkillsWhere => ({ ...host.where(), review: { tags } })
/** The file and the review on screen. What types into the session is sent for the pair it was made for, at every try: for
 *  another one it would be a wrong message. */
const shownNow = () => ({ file: host.file(), cost: host.cost() })
/** A file not known at the press (the tab's first bind was on its way) is the one that bind found. */
const still = (at: ReturnType<typeof shownNow>) => !!host.review() && at.cost === host.cost() && (at.file === undefined || at.file === host.file())
const askOf = (s: { terminalId: string }) => `${s.terminalId}\n${host.file() ?? ''}\n${host.cost()}`
/** The session's own list: one another session reported does not count. */
const listOf = (r: Review) => {
  const s = host.session()
  return s && r.skills?.session === s.terminalId ? r.skills.list : undefined
}

/** `pressed`: the person just opened the session. Otherwise (a review opening) Orca's focus is left alone. */
async function ask(force = false, pressed = false) {
  const r = host.review()
  const s = host.session()
  if (!r || !s || (!force && (asked.has(askOf(s)) || listOf(r)))) return
  const id = askOf(s)
  const at = shownNow()
  askFailed.delete(id)
  asked.add(id)
  askedSince.delete(id)
  const since = Date.now()
  await ofTab((tags) => {
    if (!still(at)) throw new Error(coded('skills.otherReview'))
    return tab('skills.ask', { ...whereOf(tags), session: s.terminalId, ...(force ? { force } : {}), ...(pressed ? { pressed } : {}) }, SEND)
  }).then((out) => {
    // Not sent (asked a moment ago): no answer of its own to wait for, so refresh shows.
    if (out.skipped) {
      if (asked.delete(id)) host.render()
    } else if (out.terminalId) askedSince.set(id, since)
  }).catch((e: Error) => {
    asked.delete(id) // the next open asks again
    if (!still(at)) return // about a review no longer on screen: the one there now asks for itself
    const failed = textOf(why(e))
    askFailed.set(id, failed)
    if (force || pressed || codeOf(why(e)) !== 'handoff.retryInWorkspace') host.flash(failed) // unfocused: the popover says it
    host.render()
  })
}
// The list is ready before the popover opens: the last one reported for this workspace and agent (plugin
// storage) shows at once, while the linked session is asked again or, with none, a one-shot claude -p is.
type Cache = Record<string, { list: Skill[]; at: string }>
/** One workspace's lists, as stored under its key (`cache` once read), and its background call. An answer goes to the workspace
 *  it was asked for, whatever the tab is bound to by then. */
type Place = { key: string; cache?: Cache; /** What is stored could not be read: nothing is saved over it. */ unread?: true; loading?: Promise<void>; bg?: 'running' | 'done'; failed?: string }
const places = new Map<string, Place>()
const home = () => host.where().home
function place(): Place {
  const key = home() ? `skills:${home()}` : ''
  if (!places.has(key)) places.set(key, { key })
  return places.get(key)!
}
/** Once per workspace; callers meanwhile wait for the same read. */
const loadCache = (p: Place): Promise<void> =>
  (p.loading ??= (p.key ? stored(p.key) : Promise.resolve(undefined)).then(
    (v) => {
      p.cache = v && typeof v === 'object' && !Array.isArray(v) ? (v as Cache) : {}
      host.render()
    },
    () => void ((p.cache = {}), (p.unread = true))
  ))
function remember(p: Place, agent: string, list: Skill[]) {
  if (!p.key || !p.cache || JSON.stringify(p.cache[agent]?.list) === JSON.stringify(list)) return
  p.cache = { ...p.cache, [agent]: { list, at: new Date().toISOString() } }
  if (!p.unread) void store(p.key, p.cache).catch(() => null)
}
/** No session: the background call reports what claude can invoke in the review's workspace. */
async function background(force = false) {
  const p = place()
  // Only once the tab is bound: a list refused before that would count as asked for.
  if (!host.where().bound || p.bg === 'running' || (p.bg === 'done' && !force)) return
  p.bg = 'running'
  p.failed = ''
  host.render()
  await tab('skills.list', { locale: orca.locale, cost: host.cost(), ...(force ? { force: true as const } : {}) })
    .then(async ({ list, agent }) => (await loadCache(p), remember(p, agent, list)))
    .catch((e: Error) => (p.failed = textOf(why(e))))
  p.bg = 'done'
  host.render()
}
/** Every session lookup (on open, 에이전트 열기): the session is asked, or the background call runs. */
function sessionLooked(pressed = false) {
  const p = place()
  // With a session and nothing cached for its agent yet, the background list fills in until it reports.
  void loadCache(p).then(() => {
    if (place() !== p) return sessionLooked(pressed) // bound elsewhere meanwhile
    const s = host.session()
    if (s) void ask(false, pressed)
    if (!s || (s.agent === 'claude' && !p.cache?.claude)) void background()
  })
  void scan()
}
/** The skill folders' review skills for this workspace and agent, user-only ones included (once each). */
let scanned: Skill[] = []
let scannedFor = ''
const scanOf = () => `${home() ?? ''}|${host.session()?.agent ?? 'claude'}`
async function scan() {
  const agent = host.session()?.agent ?? 'claude'
  const key = scanOf()
  if (!home() || scannedFor === key) return
  scannedFor = key
  scanned = [] // another workspace's or agent's skills never show here
  const out = await tab('skills.scan', { agent }).catch(() => undefined)
  if (scannedFor !== key) return
  if (!out) scannedFor = '' // asked again on the next look
  else (scanned = out.list), host.render()
}
/** What the popover shows: the session's own report, else the cached or background list (refreshing while a newer one is on its way). */
function shown(r: Review): { list?: Skill[]; refreshing: boolean } {
  const s = host.session()
  const fresh = listOf(r)
  const p = place()
  const found = scannedFor === scanOf() ? scanned : []
  if (s && fresh) {
    remember(p, s.agent, fresh)
    return { list: mergeSkills(fresh, found), refreshing: false }
  }
  const list = p.cache?.[s?.agent ?? 'claude']?.list
  const pending = s ? asked.has(askOf(s)) : p.bg === 'running'
  return list || found.length ? { list: mergeSkills(list, found), refreshing: pending } : { refreshing: false }
}

/** 실행: the button shows it is sending at once; opening the agent and the send run behind it. */
function run() {
  const r = host.review()
  if (!r) return
  const list = shown(r).list ?? []
  const mine = picked()
  const names = list.map((x) => x.name).filter((n) => mine.has(n))
  const typed = list.filter((x) => x.userOnly && mine.has(x.name)).map((x) => x.name)
  if (!names.length) return
  const at = shownNow()
  const key = runKey()
  if (presses.busy(key)) return // one result, said once
  const check = () => {
    if (!still(at)) throw new Error(coded('skills.otherReview'))
  }
  void presses.run(key, async () => {
    // A list from the background call (claude's): the session the skills run in opens first.
    const had = !!host.session()
    if (!had) await host.openAgent()
    check()
    const s = host.session()
    if (!s) throw new Error(host.openFailed() ?? coded('skills.noSession'))
    // Another agent opened (the runner setting): its own list must come first, the skills may differ.
    if (!had && s.agent !== 'claude' && !listOf(r)) return void (await ask(false, true), check(), host.flash(t('skills.loading')))
    const out = await ofTab((tags) => {
      check()
      return sent('skills.run', { ...whereOf(tags), session: s.terminalId, names, ...(typed.length ? { typed } : {}) }, SEND)
    })
    mine.clear()
    if (!still(at)) return
    host.toast(t('skills.sent', { agent: out.agent, name: names[0] }))
    open = false
  }).then((ok) => !ok && !open && still(at) && presses.error(key) !== host.openFailed() && host.flash(textOf(presses.error(key) ?? '')))
}

const draftKey = () => `review-md ${host.cost()}`
const draftRepo = () => {
  const { owner, repo } = host.review()?.github ?? {}
  return owner && repo ? { github: { owner, repo } } : {}
}
/** How the REVIEW.md draft of the review `of` stands. Undefined: not known, so the row says nothing. */
let drafts: { of: string; draft?: ReviewMdDraft; notice?: { project: string; name?: string; found?: number }; away?: true; local?: true; look?: ReviewMdLook } | undefined
let draftMessage: { of: string; clear: () => void } | undefined
const draftWorking = (known: typeof drafts) => known?.draft ? known.draft.kind === 'writing' : known?.look?.result === 'running'
let draftLooks = 0
type LookInput = NonNullable<PluginRequestInput<'skills.draft'>['look']>
function readSuggestion(known = draftKnown()) {
  const look = known?.look
  if (!draftVisible() || !draftState('skills-md', known)?.unread || look?.at === undefined) return
  look.unread = undefined
  void tab('skills.draft', { ...draftRepo(), look: { seen: look.at } }).catch(() => {})
}
async function lookDraft(look?: LookInput) {
  const of = host.cost()
  const turn = ++draftLooks
  if (!host.review()) return
  const out = await tab('skills.draft', { ...draftRepo(), ...(look ? { look } : {}) }).catch(() => undefined)
  if (turn !== draftLooks || !out) return // a read that failed changes nothing that is known
  const now = of === host.cost() ? { of, ...out } : undefined
  if (draftMessage && (draftMessage.of !== now?.of || !draftWorking(now))) {
    draftMessage.clear()
    draftMessage = undefined
  }
  if (open && now) readSuggestion(now)
  if (JSON.stringify(now) === JSON.stringify(drafts)) return
  drafts = now
  host.render()
}
const draftKnown = () => (drafts?.of === host.cost() ? drafts : undefined)
/** The person handed a review over (`pr`: on that pull request of someone else): only now may a look for repeated remarks start. */
function reviewed(pr?: string) {
  if (host.draftable() === 'add') void lookDraft({ reviewed: true, ...(pr ? { pr } : {}) })
}
const tellLook = (look: LookInput) => {
  const key = `look ${host.cost()}`
  void presses.run(key, () => tab('skills.draft', { ...draftRepo(), look })).then((ok) => (ok ? void lookDraft() : host.flash(textOf(presses.error(key) ?? ''))))
}
/** The draft row in the Review skills menu, and in the box above the file list. */
export type RowId = 'skills-md' | 'invite-md'
/** Where the draft of a review (draftKey) was last asked for: only that row says why it failed. */
const draftIn = new Map<string, RowId>()
/** REVIEW.md 초안 만들기, or 내 리뷰에서 추가할 내용 제안받기: an agent in a new worktree. The review stays as it is. */
export function draft(id: RowId) {
  const at = shownNow()
  const key = draftKey()
  if (presses.busy(key)) return
  draftMessage?.clear()
  draftMessage = undefined
  draftIn.set(key, id)
  const inList = !!document.querySelector('.invite :focus-visible') // after a click the next key is the review's (backOn)
  const adds = host.draftable() === 'add'
  void presses.run(key, async () => {
    const { workspace, ready, none } = await tab('skills.draftReviewMd', { ...draftRepo(), ...(adds ? { adds: true } : {}) }, { timeoutMs: 120_000 })
    // Before the look, which takes it away again when the work has ended by then.
    if (!ready && !none && !(adds && open && still(at))) {
      const clear = host.flash(t('skills.draftStarted', { workspace: workspace! }))
      if (still(at)) draftMessage = { of: at.cost, clear }
    }
    await lookDraft()
    if (ready || none) return none && !open ? host.flash(t('skills.lookResult.none')) : undefined // the row says so, and for one that is ready the notice
    if (adds || !open || !still(at)) return
    open = false
    focusSoon(() => document.querySelector<HTMLElement>('.skills-btn')?.focus())
  }).then((ok) => {
    // The pressed button is gone from the box: its next one has the focus, unless the person went elsewhere.
    if (ok && inList && (document.activeElement === document.body || document.activeElement?.closest('.plist'))) (document.querySelector<HTMLElement>('.invite .skills-foot button') ?? document.querySelector<HTMLElement>('.plist button:not(.invite *)'))?.focus({ preventScroll: true })
    if (ok) return
    const note = still(at) ? document.querySelector(`[aria-labelledby="${id}"] [role=alert]`) : null
    if (id === 'skills-md') note?.scrollIntoView({ block: 'nearest' }) // it makes the row taller
    // Said once: in the row, or in the bottom bar when the row is folded, scrolled away or covered.
    const r = note?.getBoundingClientRect()
    if (!r || !note!.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) host.flash(textOf(presses.error(key) ?? ''))
  })
}
/** Goes to the draft (`go`), or puts its notice away. */
export const seenDraft = (project: string, go?: true) =>
  void presses.run(`draft ${project}`, () => tab('skills.draftSeen', { project, ...(go ? { open: go } : {}) })).then((ok) => {
    if (!ok) return host.flash(textOf(presses.error(`draft ${project}`) ?? ''))
    if (go) (open = false), host.render() // seen before: the look below changes nothing
    void lookDraft()
  })
/** Over the review, until the person goes there or puts it away: a finished draft they have not been told of, else that Verdict began to
 *  look for repeated remarks by itself here, else the offer to look. */
function notice() {
  const known = draftKnown()
  const n = known?.notice
  if (n) return { said: `${n.name ? `${n.name}: ` : ''}${n.found ? t('skills.lookFound', { n: n.found }) : t('skills.draftReady')}`, busy: presses.busy(`draft ${n.project}`), label: t('skills.viewDraft'), press: () => seenDraft(n.project, true), close: () => seenDraft(n.project) }
  if (host.draftable() !== 'add') return
  const close = () => tellLook({ later: true })
  if (known?.look?.started) return { said: t('skills.lookStarted'), busy: false, label: t('skills.lookSetting'), press: () => (close(), showLook()), close }
  if (known?.look?.due && !['writing', 'ready'].includes(known.draft?.kind ?? '')) return { said: t('skills.lookDue'), busy: presses.busy(draftKey()), label: t('skills.addReviewMd'), press: () => draft('skills-md'), close }
}
/** Opens the menu at the choice of what happens after ten more reviews. */
function showLook() {
  open = true
  readSuggestion()
  host.render()
  focusSoon(() => {
    const at = document.querySelector<HTMLElement>('.skills-md [role=radio][aria-checked=true]')
    at?.focus()
    at?.scrollIntoView({ block: 'nearest' })
  })
}
/** The box above the file list shows until the person puts it away for this repository. The notice says the same, so never both. */
export const invited = () => {
  const known = draftKnown()
  return !!known && host.draftable() === 'new' && !known.away && !known.notice && !!draftState('invite-md')
}
export function putAway() {
  const key = `away ${host.cost()}`
  const known = draftKnown() // of the review it was pressed in
  let focused = false
  void presses.run(key, async () => {
    await tab('skills.draft', { ...draftRepo(), away: true })
    if (known) known.away = true
    // Out before the redraw: the list holds no room for a box the person sent away. Hidden, as React takes it off the page.
    const box = document.querySelector<HTMLElement>('.invite')
    focused = document.activeElement === document.body || !!box?.contains(document.activeElement) // on nothing after a click (backOn)
    if (box) box.hidden = true
  }).then((ok) => {
    if (!ok) return host.flash(textOf(presses.error(key) ?? ''))
    if (focused) document.querySelector<HTMLElement>('.plist button:not(.invite *)')?.focus({ preventScroll: true })
  })
}
const dayOf = (at: number) => new Date(at).toLocaleDateString(locale(), { month: 'long', day: 'numeric' })
/** The row where the repository has a REVIEW.md: what a look finds and costs, how the last one ended, and what happens by itself. */
function lookState(look: ReviewMdLook | undefined, running: boolean, ready: boolean) {
  const { mode, at, result, why, found, read, reviewed, noAgent, left, elapsed: took } = look ?? { mode: 'auto' as const }
  const ended = result === 'found' && found ? t('skills.lookResult.found', { n: found }) : result === 'none' ? t('skills.lookResult.none') : result === 'stopped' ? t('skills.lookResult.stopped') : ''
  const checked = at !== undefined && read !== undefined ? t('skills.lookRead', { n: read }) : ''
  const since = reviewed === undefined ? '' : t(at === undefined ? 'skills.lookReviewed' : 'skills.lookSince', { n: reviewed })
  return {
    lines: running ? [] : ready ? [[ended, checked, took === undefined ? '' : t('skills.lookTook', { time: elapsed(0, took) })].filter(Boolean).join(' · '), since].filter(Boolean) : [
      at === undefined ? t('skills.lookNever') : [t('skills.lookLast', { day: dayOf(at) }), ended].filter(Boolean).join(' · '),
      [checked, since].filter(Boolean).join(' · '),
      result === 'stopped' && why ? textOf(why) : '',
      left ? t('skills.lookLeft', { workspace: left }) : '',
      noAgent ? t('skills.lookNoAgent') : ''
    ].filter(Boolean),
    mode: { chosen: () => mode, choose: (mode: ReviewMdLook['mode']) => tellLook({ mode }) }
  }
}
function lookProgress(look?: ReviewMdLook, draft?: ReviewMdDraft) {
  if (look?.at === undefined || look.result !== 'running' || !look.phase || draft?.asks) return
  const { at, phase, read } = look
  const current = phase === 'collect' ? 0 : phase === 'open' ? 1 : 2
  const steps = [
    [t('skills.lookCollect'), read === undefined ? t('skills.lookNoCount') : t('skills.lookCollected', { n: read })],
    [t('skills.lookOpenNext'), t('skills.lookOpened'), t('skills.lookOpen')],
    [t('skills.addReviewMd'), '', t('skills.lookRunning')]
  ]
  return { at, current: current - Number(!!look.localOnly), steps: steps.flatMap(([next, done, now], i) => i === 0 && look.localOnly ? [] : [{
    state: i > current ? 'next' : i === current ? 'now' : i === 0 && read === undefined ? 'unavailable' : 'done',
    label: i > current ? next : i === current ? now ?? next : done
  }]) }
}
/** How the draft row stands: not where the change under review touches REVIEW.md. */
export function draftState(id: RowId, known = draftKnown()) {
  const adds = host.draftable() === 'add'
  if (!known || !host.draftable() || (adds && !known.local) || host.review()?.files.some((f) => f.path === 'REVIEW.md')) return
  const { kind, project, terminalId, asks, starting } = known.draft ?? {}
  // Only while it can be true: an agent that works after all is no failure.
  const fails = (!kind || kind === 'stopped' || starting) && draftIn.get(draftKey()) === id
  const running = adds ? known.look?.result === 'running' || (kind === 'writing' && !starting) : kind === 'writing'
  const progress = adds ? lookProgress(known.look, known.draft) : undefined
  const ready = kind === 'ready' && !progress
  const failed = fails && !presses.busy(draftKey()) ? textOf(presses.error(draftKey()) ?? '') : ''
  return {
    title: adds ? t(ready ? 'skills.draftReady' : 'skills.addTitle') : asks ? t('agent.blocked', { agent: asks }) : t(kind === 'writing' ? 'skills.draftWriting' : kind === 'ready' ? 'skills.draftReady' : kind === 'stopped' ? 'skills.draftStopped' : 'skills.noReviewMd'),
    look: adds ? lookState(known.look, running, ready) : undefined,
    progress,
    running: adds && running && !asks,
    unread: adds && ready && !!known.look?.unread,
    step: progress?.steps[progress.current]?.label,
    /** Where the title stays the same: what the agent does now. */
    now: !adds || progress ? '' : asks ? t('agent.blocked', { agent: asks }) : running ? t('skills.lookRunning') : '',
    why: adds ? (!running && !ready ? t('skills.addWhy') : '') : !kind ? t('skills.noReviewMdWhy') : starting && !failed.includes(t('skills.draftStarting')) ? t('skills.draftStarting') : '',
    fails, presses, key: draftKey(),
    /** The failure has a Retry of its own. */
    again: !!starting,
    showTerminal: terminalId && !ready && (!progress || known.look?.phase === 'search') ? () => focusTerminal(terminalId, host.flash) : undefined,
    /** The finished draft, to go to. */
    ready: ready ? { project: project!, busy: presses.busy(`draft ${project}`) } : undefined,
    /** The button that asks for a draft. */
    make: adds ? (running || kind === 'ready' ? undefined : t('skills.addReviewMd')) : kind === 'stopped' ? t('action.retry') : kind ? undefined : t('skills.draftReviewMd'),
    busy: presses.busy(draftKey())
  }
}
/** What the popover of 리뷰 스킬 ▾ (header.tsx) shows. */
function popover(r: Review) {
  const s = host.session()
  const { list, refreshing } = shown(r)
  const mine = picked() // of the review drawn here: the next one's may be current before it is drawn
  const pending = s ? asked.has(askOf(s)) : place().bg === 'running'
  return {
    list, refreshing, refresh: () => void (s ? ask(true) : background(true)).then(() => host.render()),
    pending, failed: (s && askFailed.get(askOf(s))) || place().failed, session: !!s,
    openFailed: host.openFailed(), opening: host.opening(), openAgent: () => void host.openAgent(), needs: host.needing(),
    running: runActive(r), sending: presses.busy(runKey()), run, presses, runKey: runKey(),
    ticked: (name: string) => mine.has(name), tick: (name: string, on: boolean) => void (on ? mine.add(name) : mine.delete(name))
  }
}

/** 리뷰 스킬 ▾, next to 에이전트 열기. */
function button() {
  const r = host.review()
  if (!r) return
  if (open) readSuggestion()
  const draft = draftState('skills-md')
  return { open: open ? popover(r) : undefined, running: draft?.running, unread: !open && draft?.unread, step: draft?.step, press() {
    open = !open
    if (open) readSuggestion(), void lookDraft(host.draftable() === 'add' ? { count: true } : undefined), sessionLooked()
    host.render()
    const field = open && document.querySelector<HTMLElement>('.skills-pop input, .skills-pop button')
    if (field) focusSoon(() => { if (field.isConnected && host.review() === r) field.focus() })
  } }
}

const ICON: Record<SkillStatus, string> = { queued: '·', running: '', done: '✓', failed: '!', cancelled: '–' }
/** The run's chips: a press shows only that skill's findings (again: all). Cancel drops what still waits. */
function chips() {
  const r = host.review()
  if (!r) return
  // The run's skills, then those whose tagged findings an earlier run left (still filterable).
  const items = [...(r.skillRun?.items ?? [])]
  for (const f of r.findings) if (f.skill && !items.some((x) => x.name === f.skill)) items.push({ name: f.skill, status: 'done' })
  if (!items.length) return
  if (filter && !items.some((x) => x.name === filter)) filter = undefined
  const queued = runActive(r)
  // Not for a session that is gone: its terminal can't be opened.
  const failedIn = r.skillRun?.items.some((x) => x.status === 'failed' && codeOf('note' in x ? x.note : undefined) !== 'skills.fail.gone') ? r.skillRun.session : undefined
  // A run whose next text waits for the session's workspace to be in focus: said beside the chips, with the way there.
  const active = runningSkill(r)
  const note = active ? active.note : r.skillRun?.items.slice().reverse().find((x) => codeOf(x.note) === 'skills.importFailed')?.note
  const code = codeOf(note)
  const held = code === 'skills.waitFocus' ? active : undefined
  const statusNote = held || code === 'skills.importing' || code === 'skills.importFailed' ? note : undefined
  // A failed skill: its chip's tooltip says why (with the session's last lines); its terminal shows the rest.
  const showIn = held ? r.skillRun!.session : failedIn
  const shows = items.map((x) => {
    const status = codeOf(x.note) === 'skills.importFailed' ? 'failed' : x.status
    const none = status === 'done' && !!x.none && !r.findings.some((f) => f.skill === x.name)
    const label = t(`skills.status.${none ? 'none' : status}`)
    return {
      x, status, label, text: none ? `${x.name} · ${label}` : x.name,
      /** None: it spins. */
      icon: x === held ? ICON.queued : status === 'running' ? undefined : ICON[status],
      pressed: filter === x.name, title: [t('skills.chipTitle', { name: x.name, status: label }), textOf(x.note)].filter(Boolean).join('\n'),
      press: () => ((filter = filter === x.name ? undefined : x.name), host.filtered())
    }
  })
  return {
    say: r.skillRun && !queued ? shows.filter(({ x }) => r.skillRun!.items.includes(x)).map(({ x, label }) => `${x.name} · ${label}`).join(', ') : undefined,
    shows, note: statusNote && textOf(statusNote), queued, cancel, presses, terminal: showIn ? () => focusTerminal(showIn, host.flash) : undefined
  }
}

/** What the agent said at a skill's end: of the pressed chip's skill, else of the last one that left a line. Named when it could be taken for another's. */
function said(r: Review): (SkillSaid & { name?: string }) | undefined {
  const items = r.skillRun?.items ?? []
  const x = items.slice().reverse().find((x) => (filter ? x.name === filter : x.verdict || x.notChecked))
  return x && { verdict: x.verdict, notChecked: x.notChecked, ...(items.length > 1 || r.verdict || r.notChecked ? { name: x.name } : {}) }
}

const cancel = () => {
  const r = host.review()
  // A run written before runs had ids has none: '' names it, in the bound file only.
  if (r?.skillRun)
    void presses.run('cancel', async () => {
      if (!host.where().bound) await host.rebind() // the bind failed on open: a press asks again (the kept file only)
      if (!host.where().bound) return // refused: the tab says why; never a cancel on an unbound tab
      // The run shown at the press, also when asked again (ofTab): another run since is refused by the worker (skills.running).
      const run = r.skillRun?.id ?? ''
      await ofTab((tags) => tab('skills.cancel', { ...whereOf(tags), run }))
    })
}

/** The review the finding list shows: only the chosen skill's findings while a chip is pressed. */
function filtered(r: Review): Review {
  return filter ? { ...r, findings: r.findings.filter((f: Finding) => f.skill === filter) } : r
}
