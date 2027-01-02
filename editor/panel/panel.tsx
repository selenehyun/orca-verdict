/** @jsxImportSource ../../vendor/react */
// The left panel: one list in sections (handed-over findings stay in place with a badge; `batch` levels
// last, each with an accept-all / dismiss-all line),
// one folded 판단 완료 line, and the finding-free files at the end. It only draws src/panel-model.ts and
// asks the editor (PanelHost) to focus, decide and scroll; the document is never touched here. Its width
// lives in orca.storage; "seen" is the editor's opened files.
import { createRef, type CSSProperties, Fragment, type PointerEvent as Press, type ReactNode, useLayoutEffect } from '../../vendor/react/react.js'
import { type countsOf, type ExplainRequest, type Finding, type Review, levelOf } from '../../src/format'
import { inPopup } from '../../src/cursor/geometry'
import { t, text as textOf } from '../../src/i18n'
import { sameReview } from '../../src/merge'
import { endGlide, fills, glide, glideOn, slideMark } from '../appear'
import type { BehaviorPlace } from '../github'
import { FoldArrow } from '../icons'
import { openWait, store, stored } from '../pending'
import { bulkIds, cleanFiles, groupTargets, latestAgentAnswer, listTitle, panelModel, panelTurns, rowAt, stepRow, undecidedAfter, TURN_GLYPH, type Group, type PanelModel, type SevSection, type Turn } from '../../src/panel-model'
import { drawSlot } from '../review-root'
import { FilesViewToggle } from './files-view-toggle'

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
/* Keep the rows at their open width while hidden, so wrapping cannot change the scroll place. */
body.list-collapsed .panel { width: var(--panel-w, 340px); }
@media (max-width: 1100px) { body.list-collapsed:not(.list-sized) .panel { width: min(var(--panel-w, 340px), max(240px, 30vw)); } }
.panel { container-type: inline-size; position: relative; display: flex; flex-direction: column; min-height: 0; min-width: 0; background: var(--orca-card); color: var(--orca-card-foreground); box-shadow: 1px 0 0 var(--orca-border); }
.panel kbd { height: 16px; min-width: 16px; font-size: 10px; }

.ph { position: relative; padding: 14px 16px 12px; box-shadow: 0 1px 0 var(--orca-border); }

.plist { isolation: isolate; flex: 1; min-height: 0; overflow: auto; padding: 4px 0 8px; }
.plist.with-changed-behavior { overflow-x: hidden; }
.sec { display: flex; align-items: center; gap: 8px; padding: 12px 16px 4px; font-size: 12px; color: var(--orca-muted-foreground); }
.sec .name { font-weight: 600; }
.sec .cnt { color: var(--orca-foreground); font-weight: 600; }
.sec .sp { flex: 1; }
.panel .row { position: relative; display: grid; grid-template-columns: 16px 1fr auto; column-gap: 8px; width: calc(100% - 12px); margin: 0 6px; padding: 5px 14px 5px 16px; border-radius: var(--btn-radius); text-align: left; }
.panel .row::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: var(--sev); }
.panel .row:hover { background: var(--ctl-hover); }
.panel .row.settling-decision { background: var(--orca-card); }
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
:is(.panel .row[aria-current="true"], .panel .row > .mark) { border-radius: 0; background: color-mix(in srgb, var(--focus) 14%, var(--orca-card)); box-shadow: inset 0 0 0 1px var(--focus); }
/* While the mark slides it is a box of its own, under the words of every row (slideMark). */
:is(.panel .row, .frow).marking { position: relative; background: none; box-shadow: none; }
:is(.row, .frow) > .mark { position: absolute; inset: 0; z-index: -1; transform-origin: 0 0; }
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
.fold-toggle > .fold-arrow { color: var(--orca-muted-foreground); }
.fold-toggle .n { font-weight: 600; white-space: nowrap; }
.fold-toggle .d { flex: 1; min-width: 0; color: var(--orca-muted-foreground); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.done-line { padding: 6px 16px; font-size: 12px; color: var(--add); }

.pfoot { flex: none; min-height: 38px; }
.cov { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 16px; box-shadow: 0 -1px 0 var(--orca-border); text-align: left; }
.cov:hover { background: var(--ctl-hover); }
.cov .tx { font-size: 12px; color: var(--focus); font-variant-numeric: tabular-nums; white-space: nowrap; line-height: 18px; }
.cov .covbar { flex: 1; height: 4px; min-width: 24px; border-radius: 2px; background: var(--orca-muted); overflow: hidden; display: block; }
.cov .covbar i { display: block; height: 100%; transform-origin: 0 0; background: var(--add); }
.resize { position: absolute; right: -3px; top: 0; bottom: 0; width: 6px; cursor: col-resize; z-index: 3; }
/* On the panel's own edge, which is its line at rest. A border: high contrast drops backgrounds. */
.resize::after { content: ''; position: absolute; inset: 0 auto 0 3px; border-left: 1px solid transparent; }
/* A 24px press area: into the diff's own margin, not over the list's rows. */
.resize::before { content: ''; position: absolute; inset: 0 -18px 0 0; }
.resize:hover::after { border-color: color-mix(in oklab, var(--focus) 50%, transparent); }

.bulk { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 2px 12px 8px 26px; }
.bulk .d { flex: 1 1 100%; font-size: 12px; color: var(--orca-muted-foreground); }
/* Sub-headings under a section (a folder) and the conversation's own words: one size, on the rows' left edge. */
.conv .gh-sub, .plist > .gh-sub, .files .dir { padding: 8px 16px 2px; font-size: 11px; color: var(--orca-muted-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* The switch takes space from the first line. Each later line can use the whole width. */
.tabs { font-size: 0; line-height: 0; word-spacing: 4px; margin-bottom: -4px; }
.ph::before { content: ''; float: right; width: var(--ctl-h-sm); height: var(--ctl-h-sm); margin: 0 -6px 0 4px; }
.files-view-slot { position: absolute; top: 14px; right: 10px; }
@container (max-width: 250px) {
  .ph:lang(ja) .tab { padding-inline: 6px; }
  .ph:lang(ja) .tabs { word-spacing: 0; }
  .ph:lang(zh)::before { margin-left: 2px; }
}
@container (330px <= width <= 375px) {
  .ph:is(:lang(fr), :lang(pt)) .tab { padding-inline: 5px; }
  .ph:is(:lang(fr), :lang(pt)) .tabs { word-spacing: 1px; }
}
/* Orca's Tabs, its line variant. The chosen one has the same weight, so that no tab moves. */
.tab { position: relative; display: inline-grid; vertical-align: top; align-items: center; margin-bottom: 4px; line-height: 1.5; word-spacing: normal; height: var(--ctl-h-sm); padding: 0 8px; border-radius: var(--ctl-radius); font-size: var(--ctl-font); font-weight: 500; font-variant-numeric: tabular-nums; color: var(--orca-muted-foreground); }
/* Keep the neighbouring controls still when a count disappears or gains a digit. */
.tab > span, .tab::before { grid-area: 1 / 1; }
.tab::before { content: attr(data-count-space); visibility: hidden; }
.tab:hover { color: var(--orca-foreground); }
.tab[aria-selected="true"] { color: var(--orca-foreground); }
.tab[aria-selected="true"]::after { content: ''; position: absolute; inset: auto 0 -4px; border-bottom: 2px solid; transform-origin: 0 0; }
.file-tree { --tree-indent: 12px; }
@media (max-width: 520px) { .file-tree { --tree-indent: 8px; } }
.review-order-group .file-tree { margin-inline: -6px; }
.file-tree :is(.frow, .tree-folder) { --indent: calc(min(var(--depth), 5) * var(--tree-indent)); }
.file-tree .frow { margin: 0; padding-inline: calc(11px + var(--indent)) 12px; }
.file-tree .frow.cur, .file-tree .frow > .mark { background: color-mix(in srgb, var(--focus) 14%, var(--orca-card)); box-shadow: inset 0 0 0 1px var(--focus); }
.file-tree .tree-folder { padding-inline: calc(12px + var(--indent)) 14px; min-height: var(--ctl-h-sm); color: var(--orca-muted-foreground); font-family: var(--orca-font-mono); font-weight: 400; }
.file-tree .tree-folder:focus-visible { outline-offset: -2px; }
.file-tree .tree-folder small { font: var(--chip-font) var(--orca-font-sans); font-variant-numeric: tabular-nums; }
.files .dir { font-family: var(--orca-font-mono); }
.frow { display: flex; align-items: center; gap: 4px; margin: 0 6px; padding: 0 6px 0 5px; border-radius: var(--btn-radius); }
.panel .frow:hover:not(.cur) { background: var(--ctl-hover); }
.frow.cur, .frow > .mark { border-radius: 0; background: var(--orca-accent); }
.frow.mute .t { color: var(--orca-muted-foreground); }
/* The checkbox sits in a 24px label so the hit target is not just the 14px box. */
.frow .cb { display: inline-grid; place-items: center; width: 24px; height: 24px; flex: none; border-radius: var(--ctl-radius); cursor: pointer; }
.frow .cb:hover { background: var(--ctl-hover); }
.frow > .g { width: 24px; text-align: center; flex: none; color: var(--orca-muted-foreground); }
.frow .fname { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--ctl-gap); min-height: var(--ctl-h); line-height: 18px; padding: 0 0 0 2px; text-align: left; font-size: 12px; }
.frow .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--orca-font-mono); }
.frow .sp { flex: 1; }
.frow .plus { color: #1a7f37; font-size: 11px; } .frow .minus { color: var(--orca-destructive); font-size: 11px; }
.frow .form { flex: 0 1 auto; min-width: 5ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: var(--orca-muted-foreground); }
.frow :is(.bin, .zero) { color: var(--orca-muted-foreground); font-size: 11px; }
.frow .plus, .frow .minus { font-variant-numeric: tabular-nums; white-space: nowrap; }
html.dark .frow .plus { color: #3fb950; }
html .frow.cur .plus { color: color-mix(in srgb, var(--add) 70%, var(--orca-foreground)); } .frow.cur .minus { color: color-mix(in srgb, var(--del) 70%, var(--orca-foreground)); }
.frow .badge { display: inline-flex; align-items: center; gap: 4px; flex: none; height: var(--chip-h); font-size: var(--chip-font); line-height: 1; color: var(--orca-muted-foreground); white-space: nowrap; }
.frow .badge .ic { display: inline-flex; width: 12px; height: 12px; } .frow .badge .ic svg { width: 100%; height: 100%; fill: currentColor; }
.frow .badge.warn { padding: 0 var(--chip-px); border-radius: var(--chip-radius); color: var(--tone-caution); border: 1px solid color-mix(in srgb, var(--tone-caution) 50%, transparent); }
`

/** What the panel needs from the editor. */
export type PanelHost = {
  behavior?(): (BehaviorPlace & { id: string })[]
  behaviorReason?(): string | undefined
  /** The potential issues. */
  newCode?(): ReactNode
  focusBehavior?(place: BehaviorPlace): void
  review(): Review | undefined
  waiting?(request: ExplainRequest): boolean
  /** The places of an earlier visit are being put back. */
  restoring?(): boolean
  currentId(): string | undefined
  /** The X selection; a level's "accept all / dismiss all" sets it to that level's findings. */
  selected(): Set<string>
  setSelected(ids: Set<string>): void
  focus(id: string): void
  readFromList(path: string, go: () => void): void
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
  conversation?(): { status: string; count?: never } | { el(): HTMLElement; count: number } | undefined
  /** GitHub's Viewed files, when linked: then they, not the opened files, count as seen. */
  fileGroups?(rows: FileRow[], list: (rows: FileRow[], directories?: boolean) => ReactNode, file: (row: FileRow, depth: number) => ReactNode, keep?: string): ReactNode
  filesTree(): boolean
  setFilesTree(tree: boolean): void
  /** What the box above the files says, for a repository without a REVIEW.md. */
  invite?(): ReactNode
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
export type FileRow = { path: string; counts: ReturnType<typeof countsOf> | /** All its changes are hidden, as formatting or as moved code. */ 'form' | 'moved'; status?: string; threads: number; viewed?: 'VIEWED' | 'UNVIEWED' | 'DISMISSED'; seen: boolean; current: boolean }

const levelFor = (f: Finding) => (host?.review() ? levelOf(host.review()!, f.severity) : { id: f.severity, label: f.severity, rank: 0, tone: 'neutral' as const })
const sev = (tone: string) => ({ '--sev': `var(--tone-${tone})` }) as CSSProperties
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
/** The review in the last draw that the closed list was part of, and whether it has missed a draw since. */
let shutWith: Review | undefined
let missed = false
const scrolls: Partial<Record<ListTab, number>> = {}
/** The invitation's height when the files tab was left, and whether a change of it waits for the pointer to leave the list. */
let inviteLeft = 0
let inviteWaits = false
/** Folds the person opened (true) or closed (false). */
const openFolds: Record<string, boolean | undefined> = {}

let at: HTMLElement
let made = 0
let slide: ReturnType<typeof glide>
let decisionSlide: ReturnType<typeof glide>
/** The rows of the next draw come from where they are now: for one that folds, never for one that only moves the current row. `by`: what was pressed. */
export function moveRows(by?: string, tab = shownTab) {
  const box = list.current
  if (!box || shownTab !== tab || host?.tab() !== tab || document.body.classList.contains('list-collapsed')) return
  const next = slide = glide(box, ROWS, rowName, by)
  if (!by && next) queueMicrotask(() => { if (slide === next) { slide = undefined; endGlide() } })
}
/** The next finding can be focused in a second draw of the same decision. */
export function moveDecision(id: string) {
  // shortcut: skip at 100 findings, revisit when glide reads only visible rows.
  if ((host?.review()?.findings.length ?? 0) >= 100 || shownTab !== 'findings' || host?.tab() !== 'findings') return
  if (!list.current || document.body.classList.contains('list-collapsed')) return
  const start = glide(list.current, ROWS, rowName, undefined, false, (name) => name === `row.${id}` || name === `group.${id}` ? 'fold.decided' : undefined)
  if (!start) return
  decisionSlide = start
  queueMicrotask(() => {
    if (decisionSlide === start) {
      decisionSlide = undefined
      start()?.()
    } else if (slide === start) {
      slide = undefined
      endGlide()
    }
  })
}
/** Install the animation before the last draw reads layout. */
export function drawDecisionMotion() {
  if (decisionSlide) (slide = decisionSlide, decisionSlide = undefined)
}
/** The same without a draw. */
export const rowsMove = (by: string) => list.current ? glide(list.current, ROWS, rowName, by) : undefined
/** Runs now: a draw in the middle of it goes on from there. */
let lining: Animation | undefined
let marking: Animation | undefined
/** What the mark of the current row was on in the last draw, and when the input was that last took it to another. */
let marked: string | undefined
let markedAt = -1e9
const ROWS = '.row, .sub, .frow, .dir, .sec, .fold, .bulk, .done-line, .changed-behavior-head, .review-order-disclosure, .review-order-group > p, .conv-item'
const rowName = (el: HTMLElement) => {
  if (el.matches('.review-order-disclosure:not(.tree-folder)')) return `order:${el.parentElement!.dataset.orderGroup}`
  // A folder and a reason stand for the first file under them: two may read the same.
  const next = el.matches('.dir, p') ? el.nextElementSibling : undefined
  const first = next?.matches('.frow') ? next : next?.querySelector('.frow')
  return el.dataset.anchor ?? el.dataset.id ?? (el.matches('.changed-behavior-head') ? `behavior:${el.role}` : undefined) ?? (first ? `${el.className}:${(first as HTMLElement).dataset.anchor}` : undefined)
}
const panel = createRef<HTMLElement>()
const head = createRef<HTMLDivElement>()
const list = createRef<HTMLDivElement>()
const handle = createRef<HTMLDivElement>()
/** The height of the REVIEW.md box above the files. */
export const inviteRoom = () => list.current?.querySelector<HTMLElement>('.invite')?.offsetHeight ?? 0
void stored(WIDTH_KEY, openWait()).catch(() => null).then((w) => {
  if (!document.body.style.getPropertyValue('--panel-w')) setWidth(typeof w === 'number' ? w : WIDTH.initial) // else the person sized it meanwhile
})
function setWidth(px: number) {
  const w = Math.round(Math.min(WIDTH.max, Math.max(WIDTH.min, px)))
  document.body.style.setProperty('--panel-w', `${w}px`)
  return w
}
/** `slot`: the element the panel is drawn in. */
export function mountPanel(next: PanelHost, slot: HTMLElement) {
  host = next
  at = slot
  return { render: paint, targets, after, step, place }
}

/** The list as the person sees it (a skill chip's filter applied): what A/D, J/K and the next focus go by. */
const drawn = () => {
  const r = host?.review()
  if (!r) return
  const filtered = host!.filtered(r)
  return panelModel(filtered, panelTurns(filtered, filtered.handoff, host!.waiting))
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
/** Brings a row into view within the panel alone. */
export function revealListRow(row: Element, offset?: number) {
  const box = list.current
  if (!box || !box.contains(row)) return
  const rect = row.getBoundingClientRect()
  const y = rect.top - box.getBoundingClientRect().top
  box.scrollTop += offset !== undefined ? y - offset : y < 0 ? y : Math.max(0, y + rect.height - box.clientHeight)
}

function paint(r: Review, handoff = r.handoff, keep?: { path: string; offset: number }) {
  const tab = host!.tab()
  // The closing motion still shows the list. What the keys and the counts go by is read from the review
  // (drawn). The conversation is left out, as its entries also show at full width, and so is a list whose place is still put back.
  const shut = document.body.classList.contains('list-collapsed')
  if (shut && panel.current?.style.visibility !== "visible" && shutWith && shownTab === tab && tab !== 'conversation' && !host!.restoring?.() && (shutWith === r || sameReview(shutWith, r))) return void (missed = true)
  shutWith = shut ? r : undefined
  const late = missed // what changed meanwhile is there at once, without a motion
  missed = false
  // Before anything is drawn: the conversation draws its own entries.
  let go = slide
  slide = undefined
  if (shownTab !== tab || shut) endGlide()
  else if (!decisionSlide) go ??= glideOn()
  const line = shownTab && (shownTab !== tab || lining?.playState === 'running') ? slideMark(() => head.current?.querySelector<HTMLElement>('.tab[aria-selected="true"]') ?? null, '::after') : undefined
  const files = host!.files()
  // The mark of the current row slides to the next one when a press takes it there. For a key pressed again soon, or held down, and for a review that
  // opens or changes, it is there at once.
  const now = tab === 'files' ? files.find((f) => f.current)?.path : host!.currentId()
  const input = window.event, went = now !== marked
  const calm = !!input && (input.type === 'click' || (input.type === 'keydown' && !(input as KeyboardEvent).repeat)) && input.timeStamp - markedAt > 220
  const mark = !late && shownTab === tab && tab !== 'conversation' && !go && !decisionSlide && (went ? calm : marking?.playState === 'running') ? slideMark(() => list.current?.querySelector<HTMLElement>('.row[aria-current="true"], .frow.cur') ?? null, undefined, true, list.current) : undefined
  if (went) markedAt = input?.timeStamp ?? performance.now()
  marked = now
  const fill = late ? undefined : fills(() => at.querySelector<HTMLElement>('.covbar i'))
  const rows = host!.filtered(r)
  const turn = panelTurns(r, handoff, host!.waiting)
  const m = panelModel(r, turn)
  const talk = host!.conversation?.()
  // Each list keeps its own place while another one shows.
  if (shownTab && shownTab !== tab && list.current) scrolls[shownTab] = list.current.scrollTop
  if (shownTab === 'files' && shownTab !== tab) inviteLeft = inviteRoom()
  let scroll = shownTab === tab ? list.current?.scrollTop ?? 0 : scrolls[tab] ?? 0
  const places = tab === 'findings' ? host!.behavior?.() ?? [] : []
  const behaviorReason = tab === 'findings' ? host!.behaviorReason?.() : undefined
  const draw = ++made
  let content: ReactNode
  let kept: HTMLElement | undefined
  let settle = () => {}
  // The same element each time, its entries too: only what changed is drawn, and the browser keeps the place around it.
  if (tab === 'conversation' && talk) {
    if ('status' in talk) content = <p className="gh-sub" data-say="">{talk.status}</p>
    else kept = talk.el()
  }
  else if (tab === 'files') {
    const was = shownTab === tab ? inviteRoom() : inviteLeft
    const wanted = host!.invite?.()
    // No row moves under the pointer. At the top, an invitation that comes waits until the pointer leaves the list, and one that
    // goes or shrinks leaves its room until then; further down, the scroll makes up for it. One that goes while the pointer is on it
    // leaves none: no row is under the pointer, and the empty room would look like lost files.
    const onBox = !!list.current?.querySelector('.invite:not(:empty):hover') // empty: only the room it left
    const hold = shownTab === tab && scroll <= was && !!list.current?.matches(':hover') && (!!wanted || !onBox)
    const onRows = hold && !onBox
    inviteWaits = hold && !was && !!wanted
    content = <Fragment key={draw}>
      {(hold ? was > 0 : wanted) && <div className="invite">{wanted}</div>}
      {host!.fileGroups?.(files, (rows, directories) => fileList(rows, !!r.github, directories), (f, depth) => <FileLine key={f.path} f={f} pr={!!r.github} depth={depth} />, keep?.path) ?? fileList(files, !!r.github)}
    </Fragment>
    settle = () => {
      if (hold && was && inviteRoom() < was) {
        list.current!.querySelector<HTMLElement>('.invite')!.style.minHeight = `${was}px`
        inviteWaits = true
      }
      // Also when it got smaller half scrolled away: the browser stops at the top.
      if (onRows || scroll > was || inviteRoom() < was) scroll += inviteRoom() - was
    }
  } else content = <Fragment key={draw}>
    <Findings m={rows === r ? m : panelModel(rows, turn)} turn={turn} cur={host!.currentId()} />
    {(places.length > 0 || behaviorReason) && (
      <div className="section changed-behavior-list">
        <div className="changed-behavior-head" role="heading" aria-level={2}>{t('behavior.title')}</div>
        {behaviorReason && <div className="changed-behavior-head" role="status">{textOf(behaviorReason)}</div>}
        {places.map((p) => (
          <button key={p.id} type="button" className="row changed-behavior-row" title={p.text} aria-expanded={p.open} data-anchor={`row:${p.id}`} data-now-row={p.id} onClick={() => host!.focusBehavior?.(p)}>
            <span className="tx">{p.text}</span><small>{`${p.path.split('/').at(-1)}:${p.side === 'old' ? '−' : ''}${p.line}`}</small>
          </button>
        ))}
      </div>
    )}
    {host!.newCode?.()}
    <CleanFiles r={r} />
  </Fragment>
  const switchView = () => {
    const current = list.current?.querySelector('.frow.cur')
    const box = list.current?.getBoundingClientRect()
    const rect = current?.getBoundingClientRect()
    const keep = now && rect && box && rect.top >= box.top && rect.bottom <= box.bottom ? { path: now, offset: rect.top - box.top } : undefined
    host!.setFilesTree(!host!.filesTree())
    paint(r, handoff, keep)
  }
  drawSlot(at, <Panel switchView={switchView} draw={draw} tab={tab} changed={places.length > 0} kept={kept} top={<Tabs r={r} cur={tab} talk={talk} />} foot={<Coverage files={files} pr={!!r.github} />}>{content}</Panel>)
  if (!list.current) {
    scrolls[tab] = scroll
    shownTab = undefined
    return
  }
  const place = go?.(), lined = line?.(), moved = mark?.()
  lining = lined?.motion
  marking = moved?.motion
  settle()
  if (tab !== 'conversation' || shownTab !== tab) list.current!.scrollTop = scroll
  shownTab = tab
  if (keep) {
    const row = list.current.querySelector('.frow.cur')
    if (row) revealListRow(row, keep.offset)
  }
  fill?.()
  place?.()
  lined?.from()
  moved?.from()
}

/** The panel's own elements stay: the list keeps its scroll and the handle its drag. What is in them is new at each draw (the key). */
function Panel({ draw, tab, changed, kept, top, foot, children, switchView }: { switchView(): void; draw: number; tab: ListTab; changed: boolean; /** The conversation's element, which conversation.ts keeps: the list's only child then. */ kept?: HTMLElement; top: ReactNode; foot: ReactNode; children: ReactNode }) {
  useLayoutEffect(() => {
    // Not React's onPointerLeave: it goes by the element the pointer was on, which a redraw may have taken away.
    const rows = list.current!
    const leave = () => inviteWaits && host?.render()
    rows.addEventListener('pointerleave', leave)
    // The width shown (the narrow-editor cap may hold it under the saved one), also after the window alone changed. 0: hidden.
    const size = new ResizeObserver(() => ((w) => w && handle.current!.setAttribute('aria-valuenow', String(w)))(Math.round(panel.current!.getBoundingClientRect().width)))
    size.observe(panel.current!)
    return () => {
      rows.removeEventListener('pointerleave', leave)
      size.disconnect()
    }
  }, [])
  // Here, not in a component inside the list: that one's effect would run before `list` is set at the first draw.
  useLayoutEffect(() => {
    if (!kept) return
    list.current!.append(kept)
    return () => kept.remove()
  }, [kept])
  return (
    <aside ref={panel} className="panel" data-anchor="list" aria-label={t('tabs.aria')}>
      <div ref={head} className="ph">
        <Fragment key={draw}>{top}</Fragment>
        {tab === 'files' && <div className="files-view-slot"><FilesViewToggle tree={host!.filesTree()} toggle={switchView} /></div>}
      </div>
      <div ref={list} className={`plist${changed ? ' with-changed-behavior' : ''}`} id="list-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>{children}</div>
      <div className="pfoot"><Fragment key={draw}>{foot}</Fragment></div>
      <div ref={handle} className="resize" role="separator" tabIndex={0} aria-orientation="vertical" aria-keyshortcuts="ArrowLeft ArrowRight Home End Enter" data-anchor="panel.resize" aria-valuemin={WIDTH.min} aria-valuemax={WIDTH.max} aria-label={t('panel.widthAria')} title={t('panel.widthTitle')} onPointerDown={drag} onDoubleClick={resetWidth} />
    </aside>
  )
}
const fileSeen = (f: FileRow, pr: boolean) => pr ? f.viewed === 'VIEWED' : f.seen

function Coverage({ files, pr }: { files: FileRow[]; pr: boolean }) {
  const total = files.length
  const count = files.filter((f) => fileSeen(f, pr)).length
  if (!count) return null
  const label = pr ? `${t('gh.viewed')} ${count}/${total}` : t('panel.seenFiles', { seen: count, total })
  const openFiles = t('panel.openFiles', { status: label })
  return (
    <button type="button" className="cov" data-anchor="panel.progress" aria-label={openFiles} title={openFiles} onClick={() => host?.setTab('files')}>
      <span className="tx">{label}</span>
      <span className="covbar" aria-hidden="true"><i style={{ width: `${(100 * count) / total}%` }} /></span>
    </button>
  )
}

/** 지적 n | 파일 n | 대화 n: the lists. */
function Tabs({ r, cur, talk }: { r: Review; cur: ListTab; talk: ReturnType<NonNullable<PanelHost['conversation']>> }) {
  const tab = (id: ListTab, count: number) => {
    const key = `tabs.${id}` as const
    const label = id === 'conversation' && !count ? t('gh.conversation') : t(key, { n: count })
    return (
      <button type="button" className="tab" role="tab" id={`tab-${id}`} aria-controls="list-panel" tabIndex={cur === id ? 0 : -1} aria-selected={cur === id} data-anchor={`tab.${id}`} data-count-space={t(key, { n: 99 })} onClick={() => host!.setTab(id)}>
        <span>{label}</span>
      </button>
    )
  }
  return (
    <div className="tabs" role="tablist" aria-label={t('tabs.aria')}>
      {tab('findings', r.findings.length)}{' '}{tab('files', r.files.length)}
      {talk && <>{' '}{tab('conversation', talk.count ?? 0)}</>}
    </div>
  )
}

/** A file's line counts, GitHub's own word for a binary file, read out in full, or 0; nothing where they are not known. A file whose changes are all hidden says so instead. */
export function Counts({ of }: { of: FileRow['counts'] }) {
  if (of === 'form' || of === 'moved') {
    const only = t(of === 'form' ? 'forms.file' : 'moved.file')
    return <span className="form" title={only}>{only}</span>
  }
  if (of === 'binary') return <span className="bin" role="img" aria-label={t('file.binary')} title={t('file.binary')}>BIN</span>
  if (!of) return null
  return of.plus || of.minus ? <><span className="plus">{`+${of.plus}`}</span><span className="minus">{`−${of.minus}`}</span></> : <span className="zero">0</span>
}
const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
/** The files tab: like a "Files changed" list, by folder, each with its counts, threads and Viewed box. */
const fileList = (rows: FileRow[], pr: boolean, directories = true) => (
  <div className="section files" role="list" data-anchor="section.files">
    {rows.map((f, i) => (
      <Fragment key={f.path}>
        {directories && dirOf(f.path) && (!i || dirOf(rows[i - 1]!.path) !== dirOf(f.path)) && <div className="dir">{dirOf(f.path)}</div>}
        <FileLine f={f} pr={pr} />
      </Fragment>
    ))}
  </div>
)
function FileLine({ f, pr, depth }: { f: FileRow; pr: boolean; depth?: number }) {
  return (
    <div className={`frow${f.current ? ' cur' : ''}${fileSeen(f, pr) ? ' mute' : ''}`} style={depth === undefined ? undefined : { '--depth': depth } as CSSProperties} role="listitem" data-anchor={`file.${f.path}`}>
      {pr && f.viewed && host?.viewedToggle ? <ViewedBox f={f} toggle={host.viewedToggle(f.path)} /> : <span className="g" aria-hidden="true">{pr && !f.viewed ? '' : fileSeen(f, pr) ? '✓' : '○'}</span>}
      <button type="button" className="fname" aria-description={pr ? (!f.viewed ? t('files.viewedUnknown') : undefined) : t(f.seen ? 'clean.seen' : 'files.unseen')} aria-current={f.current} onClick={() => host!.readFromList(f.path, () => host!.showFile(f.path))}>
        <span className="t" title={f.path}>{short(f.path)}</span>
        {f.viewed === 'DISMISSED' && <span className="badge warn" title={t('gh.dismissedTitle')}>{t('gh.dismissed')}</span>}
        {f.threads > 0 && <span className="badge" title={t('files.threads', { n: f.threads })}><CommentIcon />{f.threads}</span>}
        <span className="sp" />
        <Counts of={f.counts} />
      </button>
    </div>
  )
}
function ViewedBox({ f, toggle }: { f: FileRow; toggle: (checked: boolean) => void }) {
  return (
    <label className="cb">
      <input type="checkbox" data-anchor={`file.viewed.${f.path}`} aria-label={t('files.viewedAria', { path: f.path })} title={t('files.viewedAria', { path: f.path })} defaultChecked={f.viewed === 'VIEWED'} ref={(box) => {
        if (!box) return
        // Not React's onChange: it runs in the click, before the browser has taken the check.
        box.addEventListener('change', () => toggle(box.checked))
        host!.needsPr?.(box)
      }} />
    </label>
  )
}

/** Octicons comment-16 (MIT): an SVG sized to the line box, where the 💬 emoji sat on its own baseline. */
const CommentIcon = () => <span className="ic" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z" /></svg></span>

type Turns = (f: Finding) => Turn
type Badge = { cls: string; text: string }
/** Handed over: a badge in place (no section of its own); answered: a badge, and the section puts it first. */
function badgeOf(x: Finding, turn: Turn): Badge | undefined {
  if (turn === 'agent') return { cls: 'badge waiting', text: t('row.waiting') }
  const answer = latestAgentAnswer(x)
  if (host?.newAnswer(x.id) || (answer && !answer.requestId && !x.decision)) return { cls: 'badge answered', text: t('row.answered') }
  return turn === 'verify' ? { cls: 'verify', text: t('row.verify') } : undefined
}
function Row({ f, cur, group, turn }: { f: Finding; cur: string | undefined; group?: Group; turn: Turns }) {
  const g = group && group.members.length > 1 ? group : undefined
  const isCur = g ? g.members.some((x) => x.id === cur) : f.id === cur
  const open = !!g && openGroups.has(g.key)
  const badges = (g?.members ?? [f]).map((x) => badgeOf(x, turn(x))).filter((b, i, all): b is Badge => !!b && all.findIndex((x) => x?.text === b.text) === i)
  return (
    <>
      <button type="button" className={`row${g ? ' dup' : ''}${f.decision ? ' mute' : ''}`} style={sev(levelFor(f).tone)} aria-current={isCur} data-now-row={isCur ? `card:${cur}` : undefined} aria-expanded={g ? open : undefined} aria-description={g ? levelFor(f).label : `${levelFor(f).label}, ${f.file}`} data-anchor={g ? `group.${g.lead.id}` : `row.${f.id}`} onClick={() => {
        if (g && isCur) (toggleGroup(g), host!.focus(f.id))
        else host!.readFromList(f.file, () => host!.focus(f.id))
      }}>
        <span className="g" aria-hidden="true">{TURN_GLYPH[turn(f)]}</span>
        <span className="t" title={f.title} data-anchor={isCur ? 'list.current' : undefined}>{listTitle(f)}</span>
        <span className="x">{g ? `×${g.members.length}` : ''}</span>
        <span className="m">
          {g ? t('row.places', { n: g.members.length, files: [...new Set(g.members.map((x) => short(x.file)))].join(', ') }) : <span>{`${short(f.file)}:${f.line}`}</span>}
          {badges.map((b) => <span key={b.text} className={b.cls}>{b.text}</span>)}
          {/* v4 marks: not verified, raised by other reviewers too, decided before and to decide again. */}
          {f.revisit && <span className="badge revisit">{t(f.revisit.similar ? 'revisit.similarHead' : 'row.revisit')}</span>}
          {f.confidence === 'plausible' && <span className="badge unverified">{t('conf.plausible')}</span>}
          {!!f.agreedBy?.length && <span className="badge agreed" title={t('agreed.title', { who: f.agreedBy.join(', ') })}>{`+${f.agreedBy.length}`}</span>}
        </span>
      </button>
      {open && (
        <div className="sub" data-anchor={`group.${g.lead.id}.places`}>
          {g.members.map((x) => <button key={x.id} type="button" className="loc" aria-current={x.id === cur} data-now-row={`card:${x.id}`} data-anchor={`row.${x.id}`} onClick={() => host!.readFromList(x.file, () => host!.focus(x.id))}>{`${short(x.file)}:${x.line}`}</button>)}
        </div>
      )}
    </>
  )
}
function toggleGroup({ key, lead }: Group) {
  moveRows(`[data-anchor=${JSON.stringify(`group.${lead.id}`)}]`)
  openGroups.has(key) ? openGroups.delete(key) : openGroups.add(key)
}

/** A level's rows under its heading, or one line once all of it is decided. */
function Level({ s, cur, bulk, turn }: { s: SevSection; cur: string | undefined; bulk?: boolean; turn: Turns }) {
  if (!s.total) return null
  if (!s.open) return <div className="done-line" data-anchor={`section.${s.sev}`}>{t('sec.allDone', { level: s.level.label, n: s.total })}</div>
  return (
    <>
      <div className="sec" role="heading" aria-level={2} data-anchor={`section.${s.sev}`}>
        <span className="dot" style={sev(s.level.tone)} aria-hidden="true" />
        <span className="name" style={{ color: `var(--tone-${s.level.tone})` }}>{s.level.label}</span>
        <span className="cnt">{s.open}</span>
        <span className="sp" />
        {s.decided > 0 && <span>{t('sec.done', { n: s.decided })}</span>}
      </div>
      {bulk && <BulkLine s={s} turn={turn} />}
      {s.groups.map((g) => <Row key={g.lead.id} f={g.lead} cur={cur} group={g} turn={turn} />)}
    </>
  )
}

/** A fold is as the person left it; untouched, the decided one is open while it holds the current finding. */
function isOpen(key: string): boolean {
  return openFolds[key] ?? (key === 'decided' && !!host?.review()?.findings.find((x) => x.id === host?.currentId())?.decision)
}
/** A batch level's one line: what accepting or dismissing all of it does, with the count, before any click.
 *  Dismiss opens the card's usual reason choice for all of them; U undoes either at once. */
function BulkLine({ s, turn }: { s: SevSection; turn: Turns }) {
  const ids = bulkIds(s, turn)
  if (ids.length < 2) return null
  const pick = () => {
    host!.focus(ids[0])
    host!.setSelected(new Set(ids))
  }
  return (
    <div className="bulk" data-anchor={`bulk.${s.sev}`}>
      <span className="d">{s.level.tone === 'info' ? t('bulk.descInfo') : t('bulk.desc')}</span>
      <button type="button" className="btn sm" data-anchor="btn.bulkAccept" onClick={() => (pick(), host!.accept())}>{t('bulk.accept', { n: ids.length })}</button>
      <button type="button" className="btn sm" data-anchor="btn.bulkDismiss" onClick={() => (pick(), host!.dismiss())}>{t('bulk.dismiss', { n: ids.length })}</button>
    </div>
  )
}
function Fold({ id, label, n, desc }: { id: string; label: string; n: number; desc: string }) {
  const open = isOpen(id)
  return (
    <div className={`fold${open ? ' open' : ''}`} data-anchor={`fold.${id}`}>
      <button type="button" className="fold-toggle" aria-expanded={open} onClick={() => {
        openFolds[id] = !open
        moveRows(`[data-anchor="fold.${id}"]`)
        host?.render()
      }}><FoldArrow /><span className="n">{`${label} ${n}`}</span><span className="d">{desc}</span></button>
    </div>
  )
}

function Findings({ m, cur, turn }: { m: PanelModel; cur: string | undefined; turn: Turns }) {
  const drafts = m.decided.filter((f) => !f.decision?.submitted).length
  return (
    <>
      <div className="section" data-anchor="section.first">{m.first.map((s) => <Level key={s.sev} s={s} cur={cur} turn={turn} />)}</div>
      {/* `batch` levels: the same rows, after the others, each headed by its accept-all / dismiss-all line. */}
      {m.batch.some((s) => s.total) && <div className="section" data-anchor="section.batch">{m.batch.map((s) => <Level key={s.sev} s={s} cur={cur} turn={turn} bulk />)}</div>}
      {/* Seen outside the change: listed for the record, never decided. */}
      {m.outside.length > 0 && (
        <div className="section" data-anchor="section.outside">
          <Fold id="outside" label={t('section.outside')} n={m.outside.length} desc={t('outside.desc')} />
          {isOpen('outside') && m.outside.map((f) => (
            <div key={f.id} className="row compact outside" title={f.message} data-anchor={`row.${f.id}`}><span className="g" aria-hidden="true">·</span><span className="t">{listTitle(f)}</span><span className="m">{`${short(f.file)}:${f.line}`}</span></div>
          ))}
        </div>
      )}
      {m.decided.length > 0 && (
        <div className="section" data-anchor="section.decided">
          <Fold id="decided" label={t('fold.decided')} n={m.decided.length} desc={drafts ? t('fold.drafts', { n: drafts }) : ''} />
          {isOpen('decided') && m.decided.map((f) => <Row key={f.id} f={f} cur={cur} turn={turn} />)}
        </div>
      )}
    </>
  )
}

/** Files without findings, last: one plain row each, folded by default. */
function CleanFiles({ r }: { r: Review }) {
  const viewed = host?.viewed?.()
  const cov = cleanFiles(r, viewed ?? host?.opened() ?? [])
  return cov.total > 0 && (
    <div className="section" data-anchor="section.clean">
      <Fold id="clean" label={t('fold.clean')} n={cov.total} desc={cov.seen < cov.total ? t(viewed ? 'clean.notViewed' : 'clean.unseen', { n: cov.total - cov.seen }) : t(viewed ? 'clean.allViewed' : 'clean.allSeen')} />
      {isOpen('clean') && cov.files.map((f) => (
        <button key={f.path} type="button" className={`row compact clean${f.seen ? ' mute' : ''}`} aria-description={f.path} data-anchor={`file.${f.path}`} onClick={() => host!.readFromList(f.path, () => host!.showFile(f.path))}>
          <span className="g" aria-hidden="true">{f.seen ? '✓' : '○'}</span><span className="t" title={f.path}>{short(f.path)}</span><span className="x">{f.seen ? t(viewed ? 'gh.viewed' : 'clean.seen') : ''}</span>
        </button>
      ))}
    </div>
  )
}

// ---- resize: the handle on the border; width saved per person ----
function drag(e: Press<HTMLElement>) {
  e.preventDefault()
  const handle = e.currentTarget
  handle.setPointerCapture(e.pointerId)
  const startX = e.clientX
  const startW = panel.current!.getBoundingClientRect().width
  document.body.classList.add('list-sized') // a width dragged here wins over the narrow-editor cap
  // Only the width: main.ts draws when the diff's new width asks for it (diffResize), and a draw per move is slow in a large review.
  const move = (ev: PointerEvent) => void setWidth(startW + ev.clientX - startX)
  const up = () => {
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', up)
    handle.removeEventListener('pointercancel', up)
    void store(WIDTH_KEY, panel.current!.getBoundingClientRect().width).catch((err: unknown) => console.warn('panel width not saved', err))
    host?.render()
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', up)
  handle.addEventListener('pointercancel', up) // the drag is over: the width stays as it was last shown
}
function resetWidth() {
  document.body.classList.remove('list-sized')
  setWidth(WIDTH.initial)
  void store(WIDTH_KEY, WIDTH.initial).catch(() => {})
  host?.render()
}
/** The focused handle: ←/→ by 20 px, Home/End to the ends, Enter back to the default (as a double-click); saved like a drag. */
function sizeByKey(key: string) {
  if (key === 'Enter') return resetWidth()
  const w = panel.current!.getBoundingClientRect().width
  document.body.classList.add('list-sized')
  const set = setWidth(key === 'Home' ? WIDTH.min : key === 'End' ? WIDTH.max : w + (key === 'ArrowLeft' ? -20 : 20))
  void store(WIDTH_KEY, set).catch((err: unknown) => console.warn('panel width not saved', err))
  host?.render()
}

/** The arrows, Home and End choose a list as a click does; the keyboard stays on its tab, which is drawn again. */
function tabByKey(from: HTMLElement, key: string) {
  const all = [...head.current!.querySelectorAll<HTMLElement>('.tab')]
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
    else if (t === handle.current && ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'].includes(e.key)) sizeByKey(e.key)
    else if (t.matches('.tab') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) tabByKey(t, e.key)
    else if (!idle) return
    else if (e.key === 'Enter' && !t.closest('button, a, summary')) {
      const cur = host.currentId()
      const m = cur ? drawn() : undefined
      const g = m && m.first.concat(m.batch).flatMap((s) => s.groups).find((x) => x.members.length > 1 && x.members.some((f) => f.id === cur))
      if (!g) return
      if (!e.repeat) (toggleGroup(g), host.render())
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
