// The left panel: one list in sections (handed-over findings stay in place with a badge; `batch` levels
// last, each with an accept-all / dismiss-all line),
// one folded 판단 완료 line, and the finding-free files at the end. It only draws src/panel-model.ts and
// asks the editor (PanelHost) to focus, decide and scroll; the document is never touched here. Its width
// lives in orca.storage; "seen" is the editor's opened files.
import { DISMISS_REASONS, type Finding, type Review, levelOf, type Level } from '../../src/format'
import { reasonLabel } from '../../src/decisions'
import { inPopup } from '../../src/cursor/geometry'
import { t } from '../../src/i18n'
import { store } from '../pending'
import { bulkIds, cleanFiles, groupTargets, latestAgentAnswer, listTitle, panelModel, rowAt, stepRow, turnOf, undecidedAfter, TURN_GLYPH, type Group, type PanelModel, type SevSection } from '../../src/panel-model'

// The left panel's CSS (v5). Colours from --orca-* and the editor's --sev-* / --focus; the 3px severity
// stripe on each row is the same colour as the open card's left rail.
const css = String.raw`
body .body { grid-template-columns: var(--panel-w, 340px) minmax(0, 1fr); }
/* A narrow editor keeps most of its width for the diff: the list gets at most 30% of it, never under 240px,
   until the person drags the handle in this tab. */
@media (max-width: 1100px) { body:not(.list-sized, .list-collapsed) .body { grid-template-columns: min(var(--panel-w, 340px), max(240px, 30vw)) minmax(0, 1fr); } }
body.list-collapsed .panel { visibility: hidden; }
/* As wide as in the open list (less its edge): the list's place counts the box's height, also while the list is folded. */
body.list-collapsed .invite { width: calc(var(--panel-w, 340px) - 1px); }
@media (max-width: 1100px) { body.list-collapsed:not(.list-sized) .invite { width: calc(min(var(--panel-w, 340px), max(240px, 30vw)) - 1px); } }
.panel { position: relative; display: flex; flex-direction: column; min-height: 0; min-width: 0; background: var(--orca-card); color: var(--orca-card-foreground); box-shadow: 1px 0 0 var(--orca-border); }
.panel kbd { height: 16px; min-width: 16px; font-size: 10px; }

.ph { padding: 14px 16px 12px; box-shadow: 0 1px 0 var(--orca-border); }
.ph .big { display: flex; align-items: baseline; gap: 8px; }
.ph .big b { font-size: 26px; line-height: 1; font-weight: 700; font-variant-numeric: tabular-nums; }
.ph .big span { color: var(--orca-muted-foreground); }

.plist { flex: 1; min-height: 0; overflow: auto; padding: 4px 0 8px; }
.plist.with-changed-behavior { overflow-x: hidden; }
.sec { display: flex; align-items: center; gap: 8px; padding: 12px 16px 4px; font-size: 12px; color: var(--orca-muted-foreground); }
.sec .name { font-weight: 600; }
.sec .cnt { color: var(--orca-foreground); font-weight: 600; }
.sec .sp { flex: 1; }
.panel .row { position: relative; display: grid; grid-template-columns: 16px 1fr auto; column-gap: 8px; width: calc(100% - 12px); margin: 0 6px; padding: 5px 14px 5px 16px; border-radius: 6px; text-align: left; }
.panel .row::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--sev); }
.panel .row:hover { background: var(--ctl-hover); }
.panel .row .g { color: var(--orca-muted-foreground); font-size: 12px; line-height: 19px; text-align: center; }
.panel .row .t { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 19px; }
.panel .row .x { color: var(--orca-muted-foreground); font-size: 12px; line-height: 19px; }
.panel .row .m { grid-column: 2 / 4; display: flex; gap: 8px; font-size: 11px; color: var(--orca-muted-foreground); }
.panel .row .m .verify { color: var(--orca-foreground); }
/* A handed-over finding stays in place: the badge says it waits on the agent; an answer is news. */
.panel .row .m .badge { white-space: nowrap; }
.panel .row .m .badge.waiting { color: #7c3aed; }
html.dark .panel .row .m .badge.waiting { color: #a78bfa; }
.panel .row .m .badge.answered { color: var(--orca-foreground); font-weight: 600; }
.panel .row .m .badge.unverified { color: var(--tone-caution); }
.panel .row .m .badge.revisit { color: var(--tone-caution); font-weight: 600; }
.panel .row .m .badge.agreed { font: 11px var(--code-font); padding: 0 4px; border-radius: 3px; box-shadow: inset 0 0 0 1px var(--ctl-line); }
.panel .row.outside::before { background: var(--orca-muted-foreground); opacity: .4; }
.panel .row.outside .m { grid-column: 3; font: 11px var(--code-font); }
.panel .row[aria-current="true"] { background: color-mix(in srgb, var(--focus) 14%, var(--orca-card)); box-shadow: inset 0 0 0 1px var(--focus); }
.panel .row[aria-current="true"] .m .badge:is(.unverified, .revisit) { color: color-mix(in srgb, var(--tone-caution) 80%, var(--orca-foreground)); }
.panel .row.dup .x { color: var(--orca-foreground); font-weight: 600; }
.panel .row.mute .t { color: var(--orca-muted-foreground); }
.panel .row.compact { padding: 4px 12px 4px 16px; }
.panel .row.compact .t { -webkit-line-clamp: 1; }
.panel .row.compact .x { font: 11px var(--code-font); }
.panel .row.clean::before { background: var(--orca-muted-foreground); opacity: .4; }
.panel .sub { margin: 0 6px 4px 36px; padding-left: 10px; border-left: 1px dashed var(--ctl-line); display: grid; }
.panel .sub .loc { text-align: left; padding: 2px 0; font: 12px var(--code-font); color: var(--orca-muted-foreground); }
.panel .sub .loc:hover, .sub .loc[aria-current="true"] { color: var(--orca-foreground); }
.fold { display: flex; align-items: center; gap: 8px; margin: 2px 6px; padding: 0 8px 0 0; border-radius: 6px; border: 1px solid var(--line); background: var(--ctl); min-width: 0; }
.fold-toggle { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 8px 0 8px 12px; text-align: left; }
.fold-toggle::before { content: '▸'; color: var(--orca-muted-foreground); font-size: 10px; }
.fold.open .fold-toggle::before { content: '▾'; }
.fold-toggle .n { font-weight: 600; white-space: nowrap; }
.fold-toggle .d { flex: 1; min-width: 0; color: var(--orca-muted-foreground); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.done-line { padding: 6px 16px; font-size: 12px; color: var(--add); }

.pfoot { flex: none; }
.cov { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 16px; box-shadow: 0 -1px 0 var(--orca-border); text-align: left; }
.cov:hover { background: var(--ctl-hover); }
.cov .tx { font-size: 12px; color: var(--orca-muted-foreground); white-space: nowrap; }
.cov .covbar { flex: 1; height: 4px; min-width: 24px; border-radius: 2px; background: var(--orca-muted); overflow: hidden; display: block; }
.cov .covbar i { display: block; height: 100%; background: var(--add); }
.resize { position: absolute; right: -3px; top: 0; bottom: 0; width: 6px; cursor: col-resize; z-index: 3; }
.resize::after { content: ''; position: absolute; left: 2px; top: 50%; height: 28px; margin-top: -14px; width: 2px; border-radius: 1px; background: var(--ctl-line); }
/* A 24px press area: into the diff's own margin, not over the list's rows. */
.resize::before { content: ''; position: absolute; inset: 0 -18px 0 0; }
.resize:hover::after { background: var(--focus); }

.bulk { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 2px 12px 8px 26px; }
.bulk .d { flex: 1 1 100%; font-size: 12px; color: var(--orca-muted-foreground); }
/* Sub-headings under a section (a folder) and the conversation's own words: one size, on the rows' left edge. */
.conv .gh-sub, .plist > .gh-sub, .files .dir { padding: 8px 16px 2px; font-size: 11px; color: var(--orca-muted-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 10px; }
.tab { display: inline-flex; align-items: center; height: var(--ctl-h-sm); padding: 0 var(--ctl-px); border-radius: var(--ctl-radius); font-size: var(--ctl-font); color: var(--orca-muted-foreground); }
.tab:hover { color: var(--orca-foreground); }
.tab[aria-selected="true"] { background: var(--orca-accent); color: var(--orca-accent-foreground); font-weight: 600; }
.files .dir { font-family: var(--orca-font-mono); }
.frow { display: flex; align-items: center; gap: 4px; padding: 0 12px 0 11px; }
.frow.cur { background: var(--orca-accent); }
.frow.mute .t { color: var(--orca-muted-foreground); }
/* The checkbox sits in a 24px label so the hit target is not just the 14px box. */
.frow .cb { display: inline-grid; place-items: center; width: 24px; height: 24px; flex: none; border-radius: var(--ctl-radius); cursor: pointer; }
.frow .cb:hover { background: var(--ctl-hover); }
.frow > .g { width: 24px; text-align: center; flex: none; color: var(--orca-muted-foreground); }
.frow .fname { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--ctl-gap); min-height: var(--ctl-h); line-height: 18px; padding: 0 0 0 2px; text-align: left; font-size: 12px; }
.frow .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--orca-font-mono); }
.frow .sp { flex: 1; }
.frow .plus { color: #1a7f37; font-size: 11px; } .frow .minus { color: var(--orca-destructive); font-size: 11px; }
.frow .plus, .frow .minus { font-variant-numeric: tabular-nums; white-space: nowrap; }
html.dark .frow .plus { color: #3fb950; }
html .frow.cur .plus { color: color-mix(in srgb, var(--add) 70%, var(--orca-foreground)); } .frow.cur .minus { color: color-mix(in srgb, var(--del) 70%, var(--orca-foreground)); }
.frow .badge { display: inline-flex; align-items: center; gap: 4px; flex: none; height: var(--chip-h); font-size: var(--chip-font); line-height: 1; color: var(--orca-muted-foreground); white-space: nowrap; }
.frow .badge .ic { display: inline-flex; width: 12px; height: 12px; } .frow .badge .ic svg { width: 100%; height: 100%; fill: currentColor; }
.frow .badge.warn { padding: 0 var(--chip-px); border-radius: var(--chip-radius); color: var(--tone-caution); border: 1px solid color-mix(in srgb, var(--tone-caution) 50%, transparent); }
`

/** What the panel needs from the editor. */
export type PanelHost = {
  behavior?(): { path: string; line: number; side: 'old' | 'new'; text: string; open: boolean; id: string }[]
  focusBehavior?(place: { path: string; line: number; side: 'old' | 'new'; text: string }): void
  review(): Review | undefined
  currentId(): string | undefined
  /** The X selection; a level's "accept all / dismiss all" sets it to that level's findings. */
  selected(): Set<string>
  setSelected(ids: Set<string>): void
  focus(id: string): void
  /** The keyboard goes to the open walkthrough or the current card; false when there is neither. */
  focusCurrent(): boolean
  newAnswer(id: string): boolean
  /** Opens a file's section; opening a finding-free file is what marks it seen. */
  showFile(path: string): void
  /** The review with only the findings the list shows (a skill chip's filter). */
  filtered(r: Review): Review
  /** The files the person opened (seen). */
  opened(): readonly string[]
  /** The editor's own A and D, so "accept all / dismiss all" do exactly what they do on a selection. */
  accept(): void
  dismiss(): void
  mode(): string
  render(): void
  /** The PR's comments and threads, when the review is linked to one: how many once it is read, and the list. */
  conversation?(): { count?: number; el(): HTMLElement } | undefined
  /** GitHub's Viewed files, when linked: then they, not the opened files, count as seen. */
  fileGroups?(rows: FileRow[], tree: (rows: FileRow[], directories?: boolean) => HTMLElement): HTMLElement
  /** The box above the files, for a repository without a REVIEW.md. */
  invite?(): HTMLElement | undefined
  viewed?(): string[] | undefined
  /** 지적 / 파일 / 대화: which list shows. Files is the default while there is nothing to decide. */
  tab(): ListTab
  setTab(tab: ListTab): void
  /** Every changed file, in review order, for the files tab. */
  files(): FileRow[]
  /** Sets GitHub Viewed for a file (only an explicit check does); undefined when the review is not linked. */
  viewedToggle?(path: string): (checked: boolean) => void
  /** Its Viewed box, off until the PR's first read ends. */
  needsPr?(el: HTMLElement): void
}
export type ListTab = 'findings' | 'files' | 'conversation'
export type FileRow = { path: string; plus: number; minus: number; status?: string; threads: number; viewed?: 'VIEWED' | 'UNVIEWED' | 'DISMISSED'; seen: boolean; current: boolean }

type Child = Node | string | false | undefined | null
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | undefined> = {}, ...children: Child[]) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue
    if (k === 'class') el.className = String(v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children) if (c !== false && c !== undefined && c !== null) el.append(c)
  return el
}
function btn(children: Child[], attrs: Record<string, string | boolean | undefined>, onClick: (e: MouseEvent) => void) {
  const b = h('button', { type: 'button', ...attrs }, ...children)
  b.addEventListener('click', onClick)
  return b
}
const dot = (l: Level) => h('span', { class: 'dot', style: `--sev: var(--tone-${l.tone})`, 'aria-hidden': 'true' })
const levelFor = (f: Finding) => (host?.review() ? levelOf(host.review()!, f.severity) : { id: f.severity, label: f.severity, rank: 0, tone: 'neutral' as const })
const short = (p: string) => p.split('/').pop() ?? p
const WIDTH_KEY = 'panelWidth'
// min: the narrow-editor cap's floor (css above), so a width set by hand is never wider than the capped one it starts from.
const WIDTH = { min: 240, max: 640, initial: 340 }

const style = document.createElement('style')
style.textContent = css
document.head.append(style)

let host: PanelHost | undefined
const openGroups = new Set<string>()
let shownTab: ListTab | undefined
const scrolls: Partial<Record<ListTab, number>> = {}
/** The invitation's height when the files tab was left, and whether a change of it waits for the pointer to leave the list. */
let inviteLeft = 0
let inviteWaits = false
/** Folds the person opened (true) or closed (false). */
const openFolds: Record<string, boolean | undefined> = {}

const root = h('aside', { class: 'panel', 'data-anchor': 'list' })
const head = h('div', { class: 'ph' })
const list = h('div', { class: 'plist', id: 'list-panel', role: 'tabpanel' })
const foot = h('div', { class: 'pfoot' })
const handle = h('div', { class: 'resize', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-keyshortcuts': 'ArrowLeft ArrowRight Home End Enter', 'data-anchor': 'panel.resize' })
root.append(head, list, foot, handle)
/** The height of the REVIEW.md box above the files. */
export const inviteRoom = () => list.querySelector<HTMLElement>('.invite')?.offsetHeight ?? 0
list.addEventListener('pointerleave', () => inviteWaits && host?.render())
/** Labels on the panel's fixed elements, set on every paint so a language switch reaches them. */
function labelFixed() {
  root.setAttribute('aria-label', t('tabs.aria'))
  handle.setAttribute('aria-label', t('panel.widthAria'))
  handle.title = t('panel.widthTitle')
}
// The width shown (the narrow-editor cap may hold it under the saved one), also after the window alone changed. 0: hidden.
new ResizeObserver(() => ((w) => w && handle.setAttribute('aria-valuenow', String(w)))(Math.round(root.getBoundingClientRect().width))).observe(root)

void orca.storage.get(WIDTH_KEY).then(
  (w) => setWidth(typeof w === 'number' ? w : WIDTH.initial),
  () => setWidth(WIDTH.initial)
)
function setWidth(px: number) {
  const w = Math.round(Math.min(WIDTH.max, Math.max(WIDTH.min, px)))
  document.body.style.setProperty('--panel-w', `${w}px`)
  return w
}
handle.setAttribute('aria-valuemin', String(WIDTH.min))
handle.setAttribute('aria-valuemax', String(WIDTH.max))

export function mountPanel(next: PanelHost) {
  host = next
  return { render: paint, targets, after, step, place }
}

/** The list as the person sees it (a skill chip's filter applied): what A/D, J/K and the next focus go by. */
const drawn = () => {
  const r = host?.review()
  return r && panelModel(host!.filtered(r))
}
/** A/D on a grouped row decide the whole group (the X selection wins when there is one). */
function targets(id: string): string[] {
  const m = drawn()
  return m ? groupTargets(m, id) : [id]
}
/** J and K (editor/cards.ts). */
function step(id: string | undefined, by: 1 | -1): string | undefined {
  const m = drawn()
  return m && stepRow(m, id, by)
}
/** The row's number among those J and K go through, as "3/7, "; '' for a finding in none of them. */
function place(id: string): string {
  const m = drawn()
  const { order, at } = m ? rowAt(m, id) : { order: [], at: -1 }
  return at < 0 ? '' : `${at + 1}/${order.length}, `
}
/** The undecided findings from the row after `id` on, as drawn. */
function after(id: string | undefined): Finding[] {
  const m = drawn()
  return m ? undecidedAfter(m, id) : []
}

// ---- drawing ----

/** Only the rows follow a skill chip's filter; counts and coverage stay the review's. */
function paint(r: Review): HTMLElement {
  const rows = host!.filtered(r)
  const m = panelModel(r)
  const cur = host?.currentId()
  labelFixed()
  const talk = host?.conversation?.()
  const tab = host!.tab()
  list.setAttribute('aria-labelledby', `tab-${tab}`)
  head.replaceChildren(...header(m), tabs(r, talk))
  // Each list keeps its own place while another one shows.
  if (shownTab && shownTab !== tab) scrolls[shownTab] = list.scrollTop
  if (shownTab === 'files' && shownTab !== tab) inviteLeft = inviteRoom()
  let scroll = shownTab && shownTab !== tab ? scrolls[tab] ?? 0 : list.scrollTop
  const places = tab === 'findings' ? host!.behavior?.() ?? [] : []
  list.classList.toggle('with-changed-behavior', !!places.length)
  if (tab === 'conversation' && talk) {
    // The same element each time, its entries too: only what changed is drawn, and the browser keeps the place around it.
    const el = talk.el()
    if (list.firstElementChild !== el) list.replaceChildren(el)
  }
  else if (tab === 'files') {
    const rows = host!.files()
    const was = shownTab === tab ? inviteRoom() : inviteLeft
    let invite = host!.invite?.()
    // No row moves under the pointer. At the top, an invitation that comes waits until the pointer leaves the list, and one that
    // goes or shrinks leaves its room until then; further down, the scroll makes up for it.
    const hold = shownTab === tab && scroll <= was && list.matches(':hover')
    const onRows = hold && !list.querySelector('.invite:hover')
    inviteWaits = hold && !was && !!invite
    if (hold) invite = was ? invite ?? h('div', { class: 'invite' }) : undefined
    list.replaceChildren(...(invite ? [invite] : []), host!.fileGroups?.(rows, fileTree) ?? fileTree(rows))
    if (hold && invite && inviteRoom() < was) {
      invite.style.minHeight = `${was}px`
      inviteWaits = true
    }
    // Also when it got smaller half scrolled away: the browser stops at the top.
    if (onRows || scroll > was || inviteRoom() < was) scroll += inviteRoom() - was
  }
  else {
    const behavior = places.length && h('div', { class: 'section changed-behavior-list' },
      h('div', { class: 'changed-behavior-head', role: 'heading', 'aria-level': '2' }, t('behavior.title')),
      ...places.map((p) => btn([h('span', { class: 'tx' }, p.text), h('small', {}, `${p.path.split('/').at(-1)}:${p.side === 'old' ? '−' : ''}${p.line}`)], {
        class: 'row changed-behavior-row', title: p.text, 'aria-expanded': String(p.open), 'data-anchor': `row:${p.id}`, 'data-now-row': p.id
      }, () => host?.focusBehavior?.(p))))
    list.replaceChildren(...findingRows(rows === r ? m : panelModel(rows), cur), ...(behavior ? [behavior] : []), ...cleanRows(r))
  }
  if (tab !== 'conversation' || shownTab !== tab) list.scrollTop = scroll
  shownTab = tab
  const cov = cleanFiles(r, seenPaths())
  const covLine = cov.total
    ? btn(
        [
          h('span', { class: cov.seen < cov.total ? 'tx unseen' : 'tx' }, t('panel.seenFiles', { seen: cov.seen, total: cov.total })),
          h('span', { class: 'covbar', 'aria-hidden': 'true' }, h('i', { style: `width: ${(100 * cov.seen) / cov.total}%` }))
        ],
        { class: 'cov', 'data-anchor': 'panel.progress', title: t('panel.cleanOpen') },
        () => {
          openFolds.clean = true
          host?.render()
          requestAnimationFrame(() => list.querySelector('[data-anchor="fold.clean"]')?.scrollIntoView({ block: 'nearest' }))
        }
      )
    : null
  foot.replaceChildren(...(covLine ? [covLine] : []))
  return root
}

function header(m: PanelModel): HTMLElement[] {
  const { open, agent, done } = m.counts
  return [h('div', { class: 'big', 'data-anchor': 'panel.count' }, h('b', {}, String(open)), h('span', {}, t('panel.count', { agent, done })))]
}

/** 지적 n | 파일 n | 대화 n: the lists. */
function tabs(r: Review, talk: ReturnType<NonNullable<PanelHost['conversation']>>): HTMLElement {
  const cur = host!.tab()
  const tab = (id: ListTab, label: string) =>
    btn([label], { class: 'tab', role: 'tab', id: `tab-${id}`, 'aria-controls': 'list-panel', tabindex: cur === id ? '0' : '-1', 'aria-selected': String(cur === id), 'data-anchor': `tab.${id}` }, () => host!.setTab(id))
  return h('div', { class: 'tabs', role: 'tablist', 'aria-label': t('tabs.aria') }, tab('findings', t('tabs.findings', { n: r.findings.length })), tab('files', t('tabs.files', { n: r.files.length })), talk && tab('conversation', talk.count === undefined ? t('gh.conversation') : t('tabs.conversation', { n: talk.count })))
}

/** The files tab: like a "Files changed" list, by folder, each with its counts, threads and Viewed box. */
function fileTree(rows: FileRow[], directories = true): HTMLElement {
  const box = h('div', { class: 'section files', role: 'list', 'data-anchor': 'section.files' })
  let dir: string | undefined
  for (const f of rows) {
    const at = f.path.lastIndexOf('/')
    const d = at < 0 ? '' : f.path.slice(0, at + 1)
    if (d !== dir) {
      dir = d
      if (d && directories) box.append(h('div', { class: 'dir' }, d))
    }
    const viewedBox = f.viewed && host?.viewedToggle
      ? (() => {
          const c = h('input', { type: 'checkbox', 'data-anchor': `file.viewed.${f.path}`, 'aria-label': t('files.viewedAria', { path: f.path }), title: t('files.viewedAria', { path: f.path }) }) as HTMLInputElement
          c.checked = f.viewed === 'VIEWED'
          const toggle = host.viewedToggle!(f.path)
          c.addEventListener('change', () => toggle(c.checked))
          host.needsPr?.(c)
          return h('label', { class: 'cb' }, c)
        })()
      : h('span', { class: 'g', 'aria-hidden': 'true' }, f.seen ? '✓' : '○')
    box.append(
      h(
        'div',
        { class: `frow${f.current ? ' cur' : ''}${f.viewed === 'VIEWED' || (!f.viewed && f.seen) ? ' mute' : ''}`, role: 'listitem', 'data-anchor': `file.${f.path}` },
        viewedBox,
        btn(
          [
            h('span', { class: 't', title: f.path }, short(f.path)),
            f.viewed === 'DISMISSED' ? h('span', { class: 'badge warn', title: t('gh.dismissedTitle') }, t('gh.dismissed')) : null,
            f.threads ? h('span', { class: 'badge', title: t('files.threads', { n: f.threads }) }, commentIcon(), String(f.threads)) : null,
            h('span', { class: 'sp' }),
            h('span', { class: 'plus' }, `+${f.plus}`),
            h('span', { class: 'minus' }, `−${f.minus}`)
          ],
          { class: 'fname', 'aria-current': String(f.current) },
          () => host!.showFile(f.path)
        )
      )
    )
  }
  return box
}

/** Octicons comment-16 (MIT): an SVG sized to the line box, where the 💬 emoji sat on its own baseline. */
function commentIcon() {
  const el = h('span', { class: 'ic', 'aria-hidden': 'true' })
  el.innerHTML = '<svg viewBox="0 0 16 16"><path d="M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"/></svg>'
  return el
}

function row(f: Finding, cur: string | undefined, opts: { group?: Group } = {}) {
  const g = opts.group && opts.group.members.length > 1 ? opts.group : undefined
  const isCur = g ? g.members.some((x) => x.id === cur) : f.id === cur
  const turn = turnOf(f)
  const files = g ? [...new Set(g.members.map((x) => short(x.file)))].join(', ') : ''
  // Handed over: a badge in place (no section of its own); answered: a badge, and the section puts it first.
  const badge = (x: Finding) => {
    const tx = turnOf(x)
    if (tx === 'agent') return h('span', { class: 'badge waiting' }, t('row.waiting'))
    const answer = latestAgentAnswer(x)
    if (host?.newAnswer(x.id) || (answer && !answer.requestId && !x.decision)) return h('span', { class: 'badge answered' }, t('row.answered'))
    return tx === 'verify' ? h('span', { class: 'verify' }, t('row.verify')) : null
  }
  // v4 marks: not verified, raised by other reviewers too, decided before and to decide again.
  const marks = (x: Finding) => [
    x.revisit ? h('span', { class: 'badge revisit' }, t(x.revisit.similar ? 'revisit.similarHead' : 'row.revisit')) : null,
    x.confidence === 'plausible' ? h('span', { class: 'badge unverified' }, t('conf.plausible')) : null,
    x.agreedBy?.length ? h('span', { class: 'badge agreed', title: t('agreed.title', { who: x.agreedBy.join(', ') }) }, `+${x.agreedBy.length}`) : null
  ]
  const meta = g
    ? h('span', { class: 'm' }, t('row.places', { n: g.members.length, files }), ...g.members.map(badge).filter((b, i, a) => b && a.findIndex((x) => x?.textContent === b.textContent) === i), ...marks(f))
    : h('span', { class: 'm' }, h('span', {}, `${short(f.file)}:${f.line}`), badge(f), ...marks(f))
  const el = btn(
    [
      h('span', { class: 'g', 'aria-hidden': 'true' }, TURN_GLYPH[turn]),
      h('span', { class: 't', title: f.title, 'data-anchor': isCur ? 'list.current' : undefined }, listTitle(f)),
      h('span', { class: 'x' }, g ? `×${g.members.length}` : ''),
      meta
    ],
    {
      class: `row${g ? ' dup' : ''}${f.decision ? ' mute' : ''}`,
      style: `--sev: var(--tone-${levelFor(f).tone})`,
      'aria-current': String(isCur),
      'data-now-row': isCur ? `card:${cur}` : undefined,
      'aria-expanded': g ? String(openGroups.has(g.key)) : undefined,
      'aria-description': g ? levelFor(f).label : `${levelFor(f).label}, ${f.file}`,
      'data-anchor': g ? `group.${g.lead.id}` : `row.${f.id}`
    },
    () => {
      if (g && isCur) toggleGroup(g.key)
      host!.focus(f.id)
    }
  )
  if (!g || !openGroups.has(g.key)) return [el]
  return [
    el,
    h(
      'div',
      { class: 'sub', 'data-anchor': `group.${g.lead.id}.places` },
      ...g.members.map((x) => btn([`${short(x.file)}:${x.line}`], { class: 'loc', 'aria-current': String(x.id === cur), 'data-now-row': `card:${x.id}`, 'data-anchor': `row.${x.id}` }, () => host!.focus(x.id)))
    )
  ]
}
function toggleGroup(key: string) {
  openGroups.has(key) ? openGroups.delete(key) : openGroups.add(key)
}

function sevHead(s: SevSection) {
  return h(
    'div',
    { class: 'sec', role: 'heading', 'aria-level': '2', 'data-anchor': `section.${s.sev}` },
    dot(s.level),
    h('span', { class: 'name', style: `color: var(--tone-${s.level.tone})` }, s.level.label),
    h('span', { class: 'cnt' }, String(s.open)),
    h('span', { class: 'sp' }),
    s.decided ? h('span', {}, t('sec.done', { n: s.decided })) : null
  )
}
const doneLine = (s: SevSection) => h('div', { class: 'done-line', 'data-anchor': `section.${s.sev}` }, t('sec.allDone', { level: s.level.label, n: s.total }))

/** A fold is as the person left it; untouched, the decided one is open while it holds the current finding. */
function isOpen(key: string): boolean {
  return openFolds[key] ?? (key === 'decided' && !!host?.review()?.findings.find((x) => x.id === host?.currentId())?.decision)
}
/** A batch level's one line: what accepting or dismissing all of it does, with the count, before any click.
 *  Dismiss opens the card's usual reason choice for all of them; U undoes either at once. */
function bulkLine(s: SevSection) {
  const ids = bulkIds(s)
  if (ids.length < 2) return null
  const pick = () => {
    host!.focus(ids[0])
    host!.setSelected(new Set(ids))
  }
  return h(
    'div',
    { class: 'bulk', 'data-anchor': `bulk.${s.sev}` },
    h('span', { class: 'd' }, s.level.tone === 'info' ? t('bulk.descInfo') : t('bulk.desc')),
    btn([t('bulk.accept', { n: ids.length })], { class: 'btn sm', 'data-anchor': 'btn.bulkAccept' }, () => (pick(), host!.accept())),
    btn([t('bulk.dismiss', { n: ids.length })], { class: 'btn sm', 'data-anchor': 'btn.bulkDismiss' }, () => (pick(), host!.dismiss()))
  )
}
function fold(key: string, label: string, n: number, desc: string) {
  const open = isOpen(key)
  const wrap = h('div', { class: `fold${open ? ' open' : ''}`, 'data-anchor': `fold.${key}` })
  wrap.append(
    btn([h('span', { class: 'n' }, `${label} ${n}`), h('span', { class: 'd' }, desc)], { class: 'fold-toggle', 'aria-expanded': String(open) }, () => {
      openFolds[key] = !open
      host?.render()
    })
  )
  return wrap
}

function findingRows(m: PanelModel, cur: string | undefined): HTMLElement[] {
  const out: HTMLElement[] = []
  const first = h('div', { class: 'section', 'data-anchor': 'section.first' })
  m.first.forEach((s) => {
    if (!s.total) return
    if (!s.open) return first.append(doneLine(s))
    first.append(sevHead(s))
    for (const g of s.groups) first.append(...row(g.lead, cur, { group: g }))
  })
  out.push(first)
  // `batch` levels: the same rows, after the others, each headed by its accept-all / dismiss-all line.
  const later = h('div', { class: 'section', 'data-anchor': 'section.batch' })
  for (const s of m.batch) {
    if (!s.total) continue
    if (!s.open) {
      later.append(doneLine(s))
      continue
    }
    const bulk = bulkLine(s)
    later.append(sevHead(s))
    if (bulk) later.append(bulk)
    for (const g of s.groups) later.append(...row(g.lead, cur, { group: g }))
  }
  if (later.childElementCount) out.push(later)
  // Seen outside the change: listed for the record, never decided.
  if (m.outside.length) {
    const sec = h('div', { class: 'section', 'data-anchor': 'section.outside' }, fold('outside', t('section.outside'), m.outside.length, t('outside.desc')))
    if (isOpen('outside'))
      for (const f of m.outside)
        sec.append(h('div', { class: 'row compact outside', title: f.message, 'data-anchor': `row.${f.id}` }, h('span', { class: 'g', 'aria-hidden': 'true' }, '·'), h('span', { class: 't' }, listTitle(f)), h('span', { class: 'm' }, `${short(f.file)}:${f.line}`)))
    out.push(sec)
  }
  if (!m.decided.length) return out
  const drafts = m.decided.filter((f) => !f.decision?.submitted).length
  const decided = h('div', { class: 'section', 'data-anchor': 'section.decided' }, fold('decided', t('fold.decided'), m.decided.length, drafts ? t('fold.drafts', { n: drafts }) : ''))
  if (isOpen('decided')) for (const f of m.decided) decided.append(...row(f, cur))
  out.push(decided)
  return out
}

/** Files without findings, last: one plain row each, folded by default; opening one marks it seen. */
function cleanRows(r: Review): HTMLElement[] {
  const cov = cleanFiles(r, seenPaths())
  if (!cov.total) return []
  const sec = h('div', { class: 'section', 'data-anchor': 'section.clean' }, fold('clean', t('fold.clean'), cov.total, cov.seen < cov.total ? t('clean.unseen', { n: cov.total - cov.seen }) : t('clean.allSeen')))
  if (isOpen('clean'))
    for (const f of cov.files)
      sec.append(
        btn([h('span', { class: 'g', 'aria-hidden': 'true' }, f.seen ? '✓' : '○'), h('span', { class: 't', title: f.path }, short(f.path)), h('span', { class: 'x' }, f.seen ? t('clean.seen') : '')], { class: `row compact clean${f.seen ? ' mute' : ''}`, 'aria-description': f.path, 'data-anchor': `file.${f.path}` }, () => host!.showFile(f.path))
      )
  return [sec]
}

// ---- resize: the handle on the border; width saved per person ----
handle.addEventListener('pointerdown', (e) => {
  e.preventDefault()
  handle.setPointerCapture(e.pointerId)
  const startX = e.clientX
  const startW = root.getBoundingClientRect().width
  document.body.classList.add('list-sized') // a width dragged here wins over the narrow-editor cap
  const move = (ev: PointerEvent) => {
    setWidth(startW + ev.clientX - startX)
    host?.render()
  }
  const up = () => {
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', up)
    handle.removeEventListener('pointercancel', up)
    void store(WIDTH_KEY, root.getBoundingClientRect().width).catch((err: unknown) => console.warn('panel width not saved', err))
    host?.render()
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', up)
  handle.addEventListener('pointercancel', up) // the drag is over: the width stays as it was last shown
})
function resetWidth() {
  document.body.classList.remove('list-sized')
  setWidth(WIDTH.initial)
  void store(WIDTH_KEY, WIDTH.initial).catch(() => {})
  host?.render()
}
handle.addEventListener('dblclick', resetWidth)
/** The focused handle: ←/→ by 20 px, Home/End to the ends, Enter back to the default (as a double-click); saved like a drag. */
function sizeByKey(key: string) {
  if (key === 'Enter') return resetWidth()
  const w = root.getBoundingClientRect().width
  document.body.classList.add('list-sized')
  const set = setWidth(key === 'Home' ? WIDTH.min : key === 'End' ? WIDTH.max : w + (key === 'ArrowLeft' ? -20 : 20))
  void store(WIDTH_KEY, set).catch((err: unknown) => console.warn('panel width not saved', err))
  host?.render()
}

/** The arrows, Home and End choose a list as a click does; the keyboard stays on its tab, which is drawn again. */
function tabByKey(from: HTMLElement, key: string) {
  const all = [...head.querySelectorAll<HTMLElement>('.tab')]
  const next = all.at(key === 'Home' ? 0 : key === 'End' ? -1 : (all.indexOf(from) + (key === 'ArrowLeft' ? -1 : 1)) % all.length)!
  next.click()
  document.getElementById(next.id)?.focus()
}

// ---- keys: registered before the editor's own listener, so these win; the rest pass through ----
document.addEventListener(
  'keydown',
  (e) => {
    const r = host?.review()
    if (!host || !r || e.defaultPrevented || e.altKey || inPopup(e)) return
    const t = (document.activeElement ?? e.target) as HTMLElement // Tab on a remark's quote gives the focus back first
    if (t.matches('textarea, input') && !t.classList.contains('inputarea')) return
    const mod = e.metaKey || e.ctrlKey
    const idle = host.mode() === 'none'
    if (mod) return
    else if (t === handle && ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'].includes(e.key)) sizeByKey(e.key)
    else if (t.matches('.tab') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) tabByKey(t, e.key)
    else if (!idle) return
    else if (e.key === 'Enter' && !t.closest('button, a, summary')) {
      const cur = host.currentId()
      const m = cur ? drawn() : undefined
      const g = m && m.first.concat(m.batch).flatMap((s) => s.groups).find((x) => x.members.length > 1 && x.members.some((f) => f.id === cur))
      if (!g) return
      if (!e.repeat) (toggleGroup(g.key), host.render())
    } else if (e.key === 'Escape' && t.closest('.card')) t.blur()
    // Only from nowhere (the page), the start card's end or read-only code before the card: Tab on any other control goes on to the next one, and
    // from code after the card (a later file, the walkthrough) it would go round for ever.
    else if (e.key === 'Tab' && !e.shiftKey && (t === document.body || t.matches('.inputarea, .native-edit-context, .ac-start li:last-child button'))) {
      const start = t === document.body && document.querySelector<HTMLElement>('.ac-start:not([hidden]) button')
      const card = document.getElementById(`card-${host.currentId()}`)
      if (t.closest('.editor.original [data-caret]')) return // by keyboard: the new side is next
      if (t !== document.body && !(card && t.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING)) return
      if (start) start.focus()
      else if (!host.focusCurrent()) return
    } else return
    e.preventDefault()
    e.stopPropagation()
  },
  true
)

/** Seen files: GitHub's Viewed when the review is linked to a PR (only an explicit check sets it), else the opened ones. */
const seenPaths = () => host?.viewed?.() ?? host?.opened() ?? []
