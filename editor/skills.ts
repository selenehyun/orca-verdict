// 리뷰 스킬 ▾ (src/skills.ts): the header button whose popover lists the review skills the agent session
// reported, the run's chips (queued, running, done, failed) and the finding filter by skill. The list and
// the run live in the review file (the MCP tools and the worker write them); this module only reads them.
import { MCP_NAME } from '../src/build.mjs'
import type { Finding, Review } from '../src/format'
import { mergeSkills, runActive, runningSkill, type Skill, type SkillSaid, type SkillStatus } from '../src/skills'
import type { ReviewMdDraft, SkillsWhere } from '../src/protocol'
import { codeOf, coded, t, text as textOf } from '../src/i18n'
import { btn, busyBtn, failNote, focusSoon, h } from './github'
import { focusTerminal, ofTab, onFrame, pendingActions, sent, tab, why, store } from './pending'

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
  needsAgent(el: HTMLElement): HTMLElement
  /** 에이전트 열기 is on its way (the chip's press or this popover's). */
  opening(): boolean
  /** Why the last 에이전트 열기 failed (until the next press). */
  openFailed(): string | undefined
  /** The repository is known to have no REVIEW.md, and one can be drafted in it. */
  draftable(): boolean
  where(): Omit<SkillsWhere, 'review'>
  /** Asks review.bind again (it failed when the review opened); `bound` is set when it finds the file. */
  rebind(): Promise<void>
  render(): void
  /** The chip filter changed: the list shows other findings. */
  filtered(): void
  flash(text: string): void
}

let host: SkillsHost
let open = false
/** The ticked skills and the run's press (its busy mark, its failure and Retry) belong to the review they were made on. */
const picks = new Map<string, Set<string>>()
const picked = () => picks.get(host.cost()) ?? picks.set(host.cost(), new Set()).get(host.cost())!
const runKey = () => `run ${host.cost()}`
const ASK_WAIT_MS = 120_000
/** A session that was just opened is waited for (STARTING_MS in src/handoff.ts). */
const SEND = { timeoutMs: 90_000 }
const askTimers = new Map<string, ReturnType<typeof setTimeout>>()
/** Asked for their list by this editor, per session, file and review: each review file gets its own answer (a refresh asks again). */
const asked = new Set<string>()
let filter: string | undefined
/** Why the last ask did not reach the session, by askOf; shown instead of the endless 받는 중. */
const askFailed = new Map<string, string>()

let presses = pendingActions(() => {})
export function mountSkills(next: SkillsHost) {
  host = next
  presses = pendingActions(() => host.render())
  addEventListener('pointerdown', (e) => {
    if (open && !(e.target as Element | null)?.closest?.('.skills-wrap')) (open = false), host.render()
  })
  onFrame('skills.draftChanged', () => void lookDraft())
  // Orca may miss an agent's last status (its terminal was closed): asked again while the draft is being written.
  setInterval(() => {
    if (drafts?.draft?.kind === 'writing' && document.visibilityState === 'visible' && innerWidth > 0) void lookDraft()
  }, 15_000)
  return { button, chips, said, filtered, sessionLooked: (pressed?: boolean) => (void lookDraft(), sessionLooked(pressed)), notice }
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
  // A session that never reports (busy, or it ignored the ask) stops counting as on its way: refresh shows again.
  clearTimeout(askTimers.get(id))
  askTimers.set(id, setTimeout(() => {
    if (asked.delete(id)) host.render()
  }, ASK_WAIT_MS))
  await ofTab((tags) => {
    if (!still(at)) throw new Error(coded('skills.otherReview'))
    return tab('skills.ask', { ...whereOf(tags), session: s.terminalId, ...(force ? { force } : {}), ...(pressed ? { pressed } : {}) }, SEND)
  }).then((out) => {
    // Not sent (asked a moment ago): no answer of its own to wait for, so refresh shows.
    if (out.skipped) {
      clearTimeout(askTimers.get(id))
      askTimers.delete(id)
      if (asked.delete(id)) host.render()
    }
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
type Place = { key: string; cache?: Cache; loading?: Promise<void>; bg?: 'running' | 'done'; failed?: string }
const places = new Map<string, Place>()
const home = () => host.where().home
function place(): Place {
  const key = home() ? `skills:${home()}` : ''
  if (!places.has(key)) places.set(key, { key })
  return places.get(key)!
}
/** Once per workspace; callers meanwhile wait for the same read. */
const loadCache = (p: Place): Promise<void> =>
  (p.loading ??= (p.key ? orca.storage.get(p.key) : Promise.resolve(undefined)).then(
    (v) => {
      p.cache = v && typeof v === 'object' && !Array.isArray(v) ? (v as Cache) : {}
      host.render()
    },
    () => void (p.cache = {})
  ))
function remember(p: Place, agent: string, list: Skill[]) {
  if (!p.key || !p.cache || JSON.stringify(p.cache[agent]?.list) === JSON.stringify(list)) return
  p.cache = { ...p.cache, [agent]: { list, at: new Date().toISOString() } }
  void store(p.key, p.cache).catch(() => null)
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
    host.flash(t('skills.sent', { agent: out.agent, name: names[0] }))
    open = false
  }).then((ok) => !ok && !open && still(at) && presses.error(key) !== host.openFailed() && host.flash(textOf(presses.error(key) ?? '')))
}

const draftKey = () => `review-md ${host.cost()}`
const draftRepo = () => {
  const { owner, repo } = host.review()?.github ?? {}
  return owner && repo ? { github: { owner, repo } } : {}
}
/** How the REVIEW.md draft of the review `of` stands. Undefined: not known, so the row says nothing. */
let drafts: { of: string; draft?: ReviewMdDraft; notice?: { project: string; name?: string }; away?: true } | undefined
let draftLooks = 0
async function lookDraft() {
  const of = host.cost()
  const turn = ++draftLooks
  if (!host.review()) return
  const out = await tab('skills.draft', draftRepo()).catch(() => undefined)
  if (turn !== draftLooks) return
  const now = out && of === host.cost() ? { of, ...out } : undefined
  if (JSON.stringify(now) === JSON.stringify(drafts)) return
  drafts = now
  host.render()
}
const draftKnown = () => (drafts?.of === host.cost() ? drafts : undefined)
/** The draft row in the Review skills menu, and in the box above the file list. */
type RowId = 'skills-md' | 'invite-md'
/** Where the draft of a review (draftKey) was last asked for: only that row says why it failed. */
const draftIn = new Map<string, RowId>()
/** REVIEW.md 초안 만들기: an agent in a new worktree. The review stays as it is. */
export function draft(id: RowId) {
  const at = shownNow()
  const key = draftKey()
  if (presses.busy(key)) return
  draftIn.set(key, id)
  const inList = !!document.querySelector('.invite :focus-visible') // after a click the next key is the review's (backOn)
  void presses.run(key, async () => {
    const { workspace, ready } = await tab('skills.draftReviewMd', draftRepo(), { timeoutMs: 120_000 })
    await lookDraft()
    if (ready) return // it was there already: the row and the notice say so
    host.flash(t('skills.draftStarted', { workspace }))
    if (!open || !still(at)) return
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
const viewDraft = (project: string) => busyBtn(t('skills.viewDraft'), { class: 'btn sm' }, presses.busy(`draft ${project}`), () => seenDraft(project, true))
/** Over the review: a finished draft the person has not been told of, until they go there or put it away. */
function notice(): HTMLElement[] {
  const n = draftKnown()?.notice
  const said = `${n?.name ? `${n.name}: ` : ''}${t('skills.draftReady')}`
  return n ? [h('div', { class: 'hintbar draft-ready', 'data-say': said }, said, ' ', viewDraft(n.project), btn('×', { class: 'icon-btn', 'aria-label': t('action.close') }, () => seenDraft(n.project)))] : []
}
/** The box above the file list (invite.tsx): the menu's last row, until the person puts it away for this repository. The notice says the same, so never both. */
export const inviteState = () => {
  const known = draftKnown()
  return known && !known.away && !known.notice ? draftState('invite-md') : undefined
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
/** How the draft row stands: only where the repository has no REVIEW.md and the change under review adds none. */
function draftState(id: RowId) {
  const known = draftKnown()
  if (!known || !host.draftable() || host.review()?.files.some((f) => f.path === 'REVIEW.md')) return
  const { kind, project, terminalId, asks, starting } = known.draft ?? {}
  // Only while it can be true: an agent that works after all is no failure.
  const error = (!kind || kind === 'stopped' || starting) && draftIn.get(draftKey()) === id && !presses.busy(draftKey()) ? presses.error(draftKey()) : undefined
  const failed = error && textOf(error)
  return {
    title: asks ? t('agent.blocked', { agent: asks }) : t(kind === 'writing' ? 'skills.draftWriting' : kind === 'ready' ? 'skills.draftReady' : kind === 'stopped' ? 'skills.draftStopped' : 'skills.noReviewMd'),
    why: !kind ? t('skills.noReviewMdWhy') : starting && !failed?.includes(t('skills.draftStarting')) ? t('skills.draftStarting') : '',
    failed,
    /** The failure has a Retry of its own. */
    again: !!starting,
    showTerminal: terminalId && kind !== 'ready' ? () => focusTerminal(terminalId, host.flash) : undefined,
    /** The finished draft, to go to. */
    ready: kind === 'ready' ? { project: project!, busy: presses.busy(`draft ${project}`) } : undefined,
    /** The button that asks for a draft. */
    make: kind === 'stopped' ? t('action.retry') : kind ? undefined : t('skills.draftReviewMd'),
    busy: presses.busy(draftKey())
  }
}
/** The menu's last row: the button, or how the draft stands. The box above the file list is the same row under its own `id`, as both can show at once. */
function draftRow() {
  const id = 'skills-md'
  const s = draftState(id)
  if (!s) return ''
  return h('div', { class: 'skills-md', role: 'group', 'aria-labelledby': id },
    h('b', { id }, s.title),
    s.why ? h('p', { class: 'hint', id: `${id}-why` }, s.why) : null,
    h('div', { class: 'skills-foot' }, s.failed ? failNote(presses, draftKey(), s.again ? () => draft(id) : undefined) : null, h('span', { class: 'spacer' }),
      s.showTerminal ? btn(t('handoff.showTerminal'), { class: 'btn sm' }, s.showTerminal) : null,
      s.ready ? viewDraft(s.ready.project) : s.make ? busyBtn(s.make, { class: 'btn sm', 'aria-describedby': s.why ? `${id}-why` : undefined }, s.busy, () => draft(id)) : null))
}

function popover(r: Review): HTMLElement {
  const s = host.session()
  const { list, refreshing } = shown(r)
  const pop = h('div', { class: 'skills-pop', role: 'dialog', tabindex: '-1', 'aria-label': t('skills.aria') })
  pop.addEventListener('keydown', (e) => {
    e.stopPropagation() // the review's own keys (A, D, J, ...) stay out of the popover
  })
  const refresh = refreshing
    ? h('span', { class: 'hint', 'data-say': t('skills.refreshing') }, h('span', { class: 'spin', 'aria-hidden': 'true' }), ' ', t('skills.refreshing'))
    : btn(t('skills.refresh'), { class: 'link' }, () => void (s ? ask(true) : background(true)).then(() => host.render()))
  pop.append(h('div', { class: 'skills-head' }, h('b', {}, t('skills.button')), refresh))
  if (!list) {
    const pending = s ? asked.has(askOf(s)) : place().bg === 'running'
    const failed = (s && askFailed.get(askOf(s))) || place().failed
    if (failed && !pending) pop.append(h('p', { class: 'hint', role: 'alert' }, failed))
    else if (pending) pop.append(h('p', { class: 'hint', 'data-say': t('skills.loading') }, h('span', { class: 'spin', 'aria-hidden': 'true' }), ' ', t('skills.loading')))
    if (s) pop.append(h('p', { class: 'hint' }, t('skills.mcpHelp', { server: MCP_NAME })))
    // Nothing to list and nothing on its way (no workspace for the background call): open the agent.
    const openFailed = host.openFailed()
    if (!s && !pending)
      pop.append(
        h('p', { class: 'hint' }, t('skills.noSession')),
        h('div', { class: 'skills-foot' }, openFailed ? h('span', { class: 'hint fail-note', role: 'alert' }, textOf(openFailed)) : null, h('span', { class: 'spacer' }), host.needsAgent(busyBtn(t(openFailed ? 'action.retry' : 'agent.open'), { class: 'btn sm primary' }, host.opening(), () => void host.openAgent())))
      )
    pop.append(draftRow())
    return pop
  }
  if (!list.length) pop.append(h('p', { class: 'hint' }, t('skills.empty')))
  const sending = presses.busy(runKey())
  const runBtn = host.needsAgent(busyBtn(h('span', {}), { class: 'btn sm primary', title: runActive(r) ? t('skills.running') : undefined }, sending, run)) as HTMLButtonElement
  const mine = picked() // of the review drawn here: the next one's may be current before it is drawn
  const paint = () => {
    const n = list.filter((x) => mine.has(x.name)).length
    runBtn.lastElementChild!.textContent = t('skills.run', { n })
    runBtn.disabled = !n || sending || runActive(r)
  }
  const ul = h('ul', { class: 'skills-list' })
  for (const sk of list) {
    const box = h('input', { type: 'checkbox', checked: mine.has(sk.name) }) as HTMLInputElement
    box.addEventListener('change', () => (box.checked ? mine.add(sk.name) : mine.delete(sk.name), paint()))
    // A user-only skill: Verdict types /name into the session, as the person would.
    const typedMark = sk.userOnly ? h('span', { class: 'skills-typed', title: t('skills.typedTitle'), 'aria-label': t('skills.typedTitle') }, t('skills.typed')) : null
    ul.append(h('li', {}, h('label', {}, box, h('span', { class: 'skills-name' }, sk.name, typedMark), sk.description ? h('span', { class: 'skills-desc' }, sk.description) : null)))
  }
  paint()
  pop.append(ul, h('div', { class: 'skills-foot' }, runActive(r) ? h('span', { class: 'hint' }, t('skills.running')) : !s ? h('span', { class: 'hint' }, t('skills.opensAgent')) : null, h('span', { class: 'spacer' }), failNote(presses, runKey(), run), runBtn), draftRow())
  return pop
}

/** 리뷰 스킬 ▾, next to 에이전트 열기. */
function button(): HTMLElement | null {
  const r = host.review()
  if (!r) return null
  const b = btn([t('skills.button'), ' ▾'], { class: 'btn skills-btn', 'aria-haspopup': 'dialog', 'aria-expanded': String(open), title: t('skills.title') }, () => {
    open = !open
    if (open) void lookDraft(), sessionLooked()
    host.render()
    const field = open && document.querySelector<HTMLElement>('.skills-pop input, .skills-pop button')
    if (field) focusSoon(() => { if (field.isConnected && host.review() === r) field.focus() })
  })
  return h('span', { class: 'skills-wrap' }, b, open ? popover(r) : null)
}

const ICON: Record<SkillStatus, string> = { queued: '·', running: '', done: '✓', failed: '!', cancelled: '–' }
/** The run's chips: a press shows only that skill's findings (again: all). Cancel drops what still waits. */
function chips(): HTMLElement | null {
  const r = host.review()
  if (!r) return null
  // The run's skills, then those whose tagged findings an earlier run left (still filterable).
  const items = [...(r.skillRun?.items ?? [])]
  for (const f of r.findings) if (f.skill && !items.some((x) => x.name === f.skill)) items.push({ name: f.skill, status: 'done' })
  if (!items.length) return null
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
  const showIn = held ? r.skillRun!.session : failedIn
  const shows = items.map((x) => {
    const status = codeOf(x.note) === 'skills.importFailed' ? 'failed' : x.status
    const none = status === 'done' && !!x.none && !r.findings.some((f) => f.skill === x.name)
    return { x, status, none, label: t(`skills.status.${none ? 'none' : status}`) }
  })
  return h(
    'span',
    { class: 'skill-chips', role: 'group', 'aria-label': t('skills.chipsAria'), 'data-say': r.skillRun && !queued ? shows.filter(({ x }) => r.skillRun!.items.includes(x)).map(({ x, label }) => `${x.name} · ${label}`).join(', ') : undefined },
    ...shows.map(({ x, status, none, label }) =>
      btn(
        [status === 'running' && x !== held ? h('span', { class: 'spin', 'aria-hidden': 'true' }) : h('span', { class: 'ic', 'aria-hidden': 'true' }, x === held ? ICON.queued : ICON[status]), none ? `${x.name} · ${label}` : x.name],
        { class: `skill-chip ${status}`, 'aria-pressed': String(filter === x.name), title: [t('skills.chipTitle', { name: x.name, status: label }), textOf(x.note)].filter(Boolean).join('\n') },
        () => ((filter = filter === x.name ? undefined : x.name), host.filtered())
      )
    ),
    statusNote ? h('span', { class: 'hint', 'data-say': true }, textOf(statusNote)) : null,
    queued ? busyBtn(t('skills.cancel'), { class: 'btn sm' }, presses.busy('cancel'), cancel) : null,
    // A failed skill: its chip's tooltip says why (with the session's last lines); its terminal shows the rest.
    showIn ? btn(t('handoff.showTerminal'), { class: 'btn sm' }, () => focusTerminal(showIn, host.flash)) : null,
    queued ? failNote(presses, 'cancel', cancel) : null
  )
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
