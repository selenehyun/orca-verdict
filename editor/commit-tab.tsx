/** @jsxImportSource ../vendor/react */
// A commit of the line history (line-history.tsx) as a diff of the whole file, in an Orca tab of its own, and on from it to the older and
// newer ones. Its file (src/history-tab.ts) names the lines and the commit, and is never edited: where the person is stays in the tab's view
// state. One Monaco diff editor for as long as the tab shows: its code stays until the next one is read, compared and coloured.
import { stayed } from '../src/gh-model'
import { t, text as textOf } from '../src/i18n'
import type { CommitTab, HistoryCommits, HistoryPull, HistoryRow, HistorySide } from '../src/protocol'
import type { JsonValue } from 'orca/host'
import * as monaco from '../vendor/monaco/monaco.js'
import { useLayoutEffect, useRef } from '../vendor/react/react.js'
import { Radios } from './cursor/settings'
import { editorOptions, h, newId, repaintDeleted } from './diff'
import { announce, avatarEl } from './github'
import { Icon } from './icons'
import { CommitHead, type Lines, readLines, rowsOf, subjectOf } from './line-history'
import { frameRequest, onFrame, whole, why } from './pending'
import { drawSlot } from './review-root'
import { Btn, Own } from './ui'

/** Under this the two sides are one below the other, as in the review (main.ts splitRoom). The CSS has it too. */
const SPLIT_ROOM = 720
/** As far as this a file has its colours before it shows. The rest gets them from Monaco, a moment later. */
const COLOURED = 3000
/** Commits of the file read at a time. */
const PAGE = 50
/** As long as this a commit of the file waits for the history of the line, which says whether it changed that. */
const LINE_MS = 3000

/** `lines`: the ones the history is of, as each side has them; none where that is not known. `still`: of a commit that is none of theirs, whether it surely left them alone. */
type Version = { before: HistorySide; after: HistorySide; lines: { old: number[]; new: number[] }; still?: boolean; pull?: HistoryPull }
/** `other`: read as none of the line's commits. */
type Read = { stop: AbortController; ended?: true; other?: boolean; version: Promise<Version> }
/** What older and newer go through: the commits that changed the line, or all that changed the file. */
const ORDERS = ['line', 'file'] as const
type Order = (typeof ORDERS)[number]
/** The commits of the file. `error` without an `answer`: there is no such order. */
type List = { rows: HistoryRow[]; n: number; reading?: boolean; answer?: HistoryCommits; error?: string }
type Win = {
  /** What its file says. */
  file: CommitTab
  o: Lines
  order: Order
  list: List
  /** How far down the tab was left at that commit. */
  left?: { sha: string; top: number }
  /** The commit the person went to last, and the one on screen until that is there. */
  want: HistoryRow
  shown: { row: HistoryRow; version?: Version; error?: string }
  /** Which `go` is the last one. */
  turn: object
  /** The commit on that side is still being read: goes on to it then. */
  waits?: 1 | -1 | undefined
  stop: AbortController
  /** Called when more commits are known. */
  heard: Set<() => void>
  reads: Map<string, Read>
  ed?: monaco.editor.IStandaloneDiffEditor
  opts?: string
  drop?(): void
}
let win: Win | undefined
let made = 0
/** Made with the first draw: Orca loads the modules one by one, and what comes from a cycle of imports may not be there yet while this one loads. */
let root: HTMLElement

/** The text Orca gave the tab: while there is one, it is no review's. */
let text: string | undefined
let asked = {}
let failure = ''
/** Draws the tab, if it is one: its element. The worker says what its file holds now, as Orca may still have an older text. */
export function commitTab(now: string): HTMLElement {
  text = now
  root ??= h('div', { class: 'gh commit-tab', role: 'main', tabindex: '-1' })
  void load(now)
  return root
}
async function load(now: string) {
  const mine = asked = {}
  failure = ''
  drawTab()
  try {
    const file = await frameRequest('history.tab', { text: now.slice(0, 20_000) }, { timeoutMs: 30_000 })
    if (mine === asked && file.at !== win?.file.at) begin(file)
  } catch (e) {
    // What is on screen stays: a press on it says what is wrong.
    if (mine === asked) failure = textOf(why(e))
  }
  drawTab()
}
/** Bound again after the worker started anew. */
const again = () => void (text !== undefined && load(text))
/** Called once by main.ts. */
export function wireCommitTab() {
  onFrame('review.rebind', again)
  onFrame('worker.started', again)
  // Before Monaco, which takes every key in the code. Esc does nothing: a frame cannot close its tab.
  addEventListener('keydown', takeKey, true)
}

/** Older versions of Orca have none, nor their types. */
const viewState: () => { getViewState?(): JsonValue; setViewState?(state: JsonValue): void } = () => orca.document ?? {}
type View = { at: number; order: Order; row: HistoryRow; top: number }
/** Where it is, for the tab when it comes back: Orca keeps it while it runs. */
function keepView(w: Win) {
  const { shown: { row: { hunks: _, lines: _lines, ...row }, version }, order, file: { at } } = w
  if (!version || win !== w) return
  viewState().setViewState?.({ at, order, row: { ...row, subject: row.subject.slice(0, 500) }, top: w.ed?.getModifiedEditor().getScrollTop() ?? 0 } satisfies View as unknown as JsonValue)
}
function begin(file: CommitTab) {
  const was = win
  was?.stop.abort()
  for (const read of was?.reads.values() ?? []) read.stop.abort()
  const view = (viewState().getViewState?.() ?? null) as View | null
  // Asked for again since: that commit, in the order chosen here.
  const left = view?.at === file.at ? view : undefined
  const row = left?.row ?? file.row
  const stop = new AbortController()
  const o: Lines = { id: newId(), ask: file.lines, placed: [], loose: [], stop }
  const w: Win = win = { file, o, order: view?.order ?? was?.order ?? 'line', list: { rows: [], n: 0 }, want: row, shown: { row }, turn: {}, stop, heard: new Set(), reads: new Map(), ...(left ? { left: { sha: row.sha, top: left.top } } : {}), ...(was?.ed ? { ed: was.ed } : {}), ...(was?.drop ? { drop: was.drop } : {}) }
  void readOn(w)
  drawTab()
  if (document.activeElement === document.body && isDrawn()) root.focus()
  void go(w, row)
}
async function readOn(w: Win) {
  await readLines(w.o)
  if (win === w) moreRead(w)
}
/** Older commits of the line may come: the search goes on, or can. */
const canReadOlder = ({ end }: Lines) => !end || 'error' in end || end.next !== undefined
/** `again`: also after a failure. */
const readOlder = (w: Win, again = false) => { if (w.o.end && canReadOlder(w.o) && (again || !('error' in w.o.end))) void readOn(w) }

const orderOf = (w: Win): Order => (w.list.answer || !w.list.error ? w.order : 'line')
const same = (rows: HistoryRow[], { sha }: HistoryRow) => rows.find((r) => r.sha === sha)
const rowsIn = (w: Win) => (orderOf(w) === 'line' ? rowsOf(w.o) : w.list.rows)
/** By their places in the file's order, which is git's own; else by their dates. */
function isOlder({ list: { rows } }: Win, a: HistoryRow, than: HistoryRow) {
  const [i, j] = [a, than].map((x) => rows.findIndex((r) => r.sha === x.sha)) as [number, number]
  return i < 0 || j < 0 ? Date.parse(a.date) < Date.parse(than.date) : i > j
}

const repoOf = ({ ask: { github } }: Lines) => (github ? { github } : {})
/** The lines as a commit that changed them has them, from the hunks: git's own are of these lines alone, GitHub's say which are surely theirs. */
async function linesOf(o: Lines, row: HistoryRow, signal: AbortSignal) {
  const { path, hunks, on } = row.hunks ? { path: row.path, hunks: row.hunks, on: undefined } : await whole('history.patch', { ...repoOf(o), path: row.path, sha: row.sha, lines: row.lines ?? [] }, { signal, timeoutMs: 60_000 })
  const lines = row.hunks ? hunks.flatMap((x) => x.lines) : []
  return { path, lines: { old: lines.flatMap((l) => (l.type !== 'add' && l.oldNo) || []), new: on ?? lines.flatMap((l) => (l.type !== 'del' && l.newNo) || []) } }
}
async function read(w: Win, row: HistoryRow, signal: AbortSignal): Promise<Version> {
  const { o } = w
  const options = { signal, timeoutMs: 60_000 }
  const file = { ...repoOf(o), sha: row.sha }
  const until = Date.now() + LINE_MS
  const mine = () => same(rowsOf(o), row)
  /** The line's history, further on: not to its end where that is slow. */
  const readLine = async (enough: () => unknown) => {
    while (!enough() && (!o.end || (!('error' in o.end) && o.end.next !== undefined)) && Date.now() < until && !signal.aborted) {
      readOlder(w)
      await new Promise<void>((go) => { w.heard.add(go); setTimeout(go, until - Date.now()) })
    }
  }
  const ofLine = async (mine: HistoryRow) => {
    const { path, lines } = await linesOf(o, mine, signal)
    return { ...await whole('history.file', { ...file, path }, options), lines }
  }
  /** The older one that wrote the line, as it may have been then. */
  const by = () => rowsOf(o).find((r) => isOlder(w, r, row))
  await readLine(() => mine() ?? by())
  let its = mine()
  if (its) return ofLine(its)
  const writer = by()
  const wrote = writer && await linesOf(o, writer, signal).catch(() => undefined)
  const sent = wrote?.lines.new ?? []
  const { lines = { old: [], new: [] }, ...rest } = await whole('history.file', { ...file, path: row.path, pull: true, ...(sent.length ? { from: { sha: writer!.sha, path: wrote!.path, lines: sent } } : {}) }, options)
  const still = stayed(sent, lines, o.ask.endLine - o.ask.line + 1)
  // Commits of two branches: this one may come later in the line's history than an older one.
  if (!still) await readLine(mine)
  its = mine()
  return its ? ofLine(its) : { ...rest, lines, still }
}
/** Once for as long as the tab shows; a failure is asked again. */
function versionOf(w: Win, row: HistoryRow): Promise<Version> {
  const had = w.reads.get(row.sha)
  if (had && !(had.other && same(rowsOf(w.o), row))) return had.version
  const stop = new AbortController()
  const mine: Read = { stop, version: read(w, row, stop.signal) }
  w.reads.set(row.sha, mine)
  mine.version.then(({ still }) => { mine.ended = true; mine.other = still !== undefined }, () => { if (w.reads.get(row.sha) === mine) w.reads.delete(row.sha) })
  return mine.version
}
const beside = (w: Win, step: 1 | -1): HistoryRow | undefined => {
  const rows = rowsIn(w)
  const at = rows.findIndex((r) => r.sha === w.want.sha)
  if (at >= 0) return rows[at + step]
  // It is only in the other order: the ones around it.
  return step > 0 ? rows.find((r) => isOlder(w, r, w.want)) : rows.filter((r) => isOlder(w, w.want, r)).at(-1)
}
/** There may be one on that side that is not read yet. */
const mayRead = (w: Win, step: 1 | -1) =>
  orderOf(w) === 'line' ? step > 0 && canReadOlder(w.o) : !w.list.answer || (step > 0 && !!w.list.answer.more)
/** The commits of the file, `n` of them or down to the one the person is on. */
async function readList(w: Win, n: number) {
  const { o, list } = w
  if (list.reading) return
  list.reading = true
  list.error = undefined
  try {
    const { path, ref } = o.ask
    list.answer = await whole('history.commits', { ...repoOf(o), path, ref, n, until: w.want.sha }, { signal: w.stop.signal, timeoutMs: 90_000 })
    list.rows = list.answer.rows
    list.n = Math.max(n, list.rows.length)
  } catch (e) {
    list.error = textOf(why(e))
  }
  list.reading = false
  if (win === w) moreRead(w)
}
const near = (w: Win) => [beside(w, 1), beside(w, -1)].filter((r) => !!r)

async function go(w: Win, row: HistoryRow) {
  const turn = w.turn = {}
  const late = () => win !== w || w.turn !== turn
  w.want = row
  w.waits = undefined
  dropUnwanted(w)
  drawTab()
  let next: Win['shown']
  let put: { show(): void; drop(): void } | undefined
  try {
    const version = await versionOf(w, row)
    if (late()) return
    if ('text' in version.before || 'text' in version.after) put = await prepare(w, version, late)
    next = { row: version.pull ? { ...row, pull: version.pull } : row, version }
  } catch (e) {
    next = { row, error: textOf(why(e)) }
  }
  if (late()) return
  w.shown = next
  drawTab()
  if (!isDrawn()) return put?.drop()
  // What had the keyboard may be gone, or lie behind the message.
  if (document.activeElement === document.body || document.activeElement?.closest('.commit-tab [inert]')) root.focus()
  put?.show()
  keepView(w)
  const { at, of } = placeOf(w)
  announce([subjectOf(row), at && t('history.place', { at, of }), next.version?.still && t('history.still')].filter(Boolean).join(', '))
  readAhead(w)
}
function dropUnwanted(w: Win) {
  const wanted = new Set([w.want, ...near(w)].map((r) => r.sha))
  for (const [sha, { stop, ended }] of w.reads) if (!ended && !wanted.has(sha)) w.reads.delete(sha), stop.abort()
}
/** The commits beside it, the next page of them where it is the last one, and once the other order: the switch says at once whether there is one. */
function readAhead(w: Win) {
  const { list } = w
  for (const row of near(w)) versionOf(w, row).catch(() => {}) // said when they go there
  if (!list.answer) { if (!list.error) void readList(w, PAGE) }
  else if (orderOf(w) === 'file' && list.answer.more && !list.error && (!beside(w, 1) || !same(list.rows, w.want))) void readList(w, list.n + PAGE)
  if (orderOf(w) === 'line' && !beside(w, 1)) readOlder(w)
}
function choose(w: Win, order: Order) {
  if (order === orderOf(w)) return
  if (!w.list.answer) w.list.error = undefined // tries again
  w.order = order
  w.waits = undefined
  keepView(w)
  dropUnwanted(w)
  drawTab()
  if (w.shown.row.sha === w.want.sha) readAhead(w)
}
/** There are other commits now, or they could not be read on. */
function moreRead(w: Win) {
  const next = w.waits && beside(w, w.waits)
  for (const go of w.heard) w.heard.delete(go), go()
  if (next) return void go(w, next)
  if (orderOf(w) === 'line' ? w.o.end : !w.list.reading) w.waits = undefined
  drawTab()
  for (const row of near(w)) versionOf(w, row).catch(() => {})
}
function step(w: Win, by: 1 | -1) {
  const row = beside(w, by)
  if (row) return void go(w, row)
  if (!mayRead(w, by)) return
  w.waits = by
  if (orderOf(w) === 'line') readOlder(w, true)
  else void readList(w, w.list.n + PAGE)
  drawTab()
}

/** Compares and colours both texts; what it returns shows them, at once. */
async function prepare(w: Win, { before, after, lines, still }: Version, late: () => boolean): Promise<{ show(): void; drop(): void } | undefined> {
  if (!w.ed) throw new Error('no editor') // its first draw failed: before the models, which nobody would drop
  const n = ++made
  const [original, modified] = ([['before', before], ['after', after]] as const).map(([name, side]) =>
    monaco.editor.createModel('text' in side ? side.text : '', undefined, monaco.Uri.parse(`history-${name}:/${n}/${side.path.split('/').map(encodeURIComponent).join('/')}`))) as [monaco.editor.ITextModel, monaco.editor.ITextModel]
  const view = w.ed.createViewModel({ original, modified })
  const drop = () => [view, original, modified].forEach((x) => x.dispose())
  await Promise.all([view.waitForDiff(), ...[original, modified].map((m) => monaco.editor.colorize('', m.getLanguageId()))]) // its grammar, the first time
  if (late()) return void drop()
  for (const [model, nos] of [[original, lines.old], [modified, lines.new]] as const) {
    const to = Math.min(model.getLineCount(), Math.max(0, ...nos) + 100)
    if (to <= COLOURED) model.tokenization.forceTokenization(to)
  }
  const show = () => {
    const ed = w.ed!
    const [old, now] = [ed.getOriginalEditor(), ed.getModifiedEditor()]
    const inCode = !!document.activeElement?.closest('.hw-code') || document.activeElement === root
    ed.setModel(view)
    w.drop?.()
    w.drop = drop
    repaintDeleted(ed, original, () => isSplit(w))
    for (const [side, nos] of [[old, lines.old], [now, lines.new]] as const)
      side.createDecorationsCollection(nos.map((line) => ({ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, marginClassName: 'hw-line' } })))
    // The first change where the lines are not known, are only on the side before it, or are no part of what this commit did.
    const changes = ed.getLineChanges() ?? []
    const change = changes.find((c) => lines.old.some((n) => n >= c.originalStartLineNumber && n <= c.originalEndLineNumber)) ?? changes[0]
    const known = lines.new.length > 0 && !(still !== undefined && change)
    const from = known ? Math.min(...lines.new) : Math.max(1, change?.modifiedStartLineNumber ?? 1)
    const to = known ? Math.max(...lines.new) : from
    now.setPosition({ lineNumber: from, column: 1 })
    if (w.left?.sha === w.shown.row.sha) now.setScrollTop(w.left.top)
    else now.revealLinesInCenter(from, to, 1)
    delete w.left // the next one opens at its line
    for (const side of [old, now]) side.render(true) // in this frame, not in the next one: nothing blank between
    if (inCode) now.focus()
  }
  return { show, drop }
}
const isSplit = (w: Win) => w.file.split && (document.querySelector<HTMLElement>('.hw-code')?.offsetWidth ?? 0) > SPLIT_ROOM

/** The options that differ from the review's editors: this one scrolls by itself, and nothing is folded. */
function setOptions(w: Win, box: HTMLElement) {
  const file = w.shown.version ?? { before: w.shown.row, after: w.shown.row }
  const options = {
    ...editorOptions({ path: file.after.path }),
    originalAriaLabel: `${file.before.path}, ${t('side.base')}`, modifiedAriaLabel: `${file.after.path}, ${t('side.head')}`,
    renderSideBySide: w.file.split, useInlineViewWhenSpaceIsLimited: true, renderSideBySideInlineBreakpoint: SPLIT_ROOM, automaticLayout: true,
    scrollbar: { vertical: 'auto', horizontal: 'auto', useShadows: false, handleMouseWheel: true }, renderOverviewRuler: innerWidth > 520, glyphMargin: false,
    hideUnchangedRegions: { enabled: false }, ignoreTrimWhitespace: false
  } satisfies monaco.editor.IDiffEditorOptions
  const { overflowWidgetsDomNode: _, ...said } = options
  const opts = JSON.stringify(said)
  // A draw that failed took its box away.
  if (w.ed && !box.contains(w.ed.getModifiedEditor().getContainerDomNode())) w.ed.dispose(), delete w.ed, delete w.opts
  if (w.opts === opts) return
  w.opts = opts
  if (w.ed) w.ed.updateOptions(options)
  else {
    w.ed = monaco.editor.createDiffEditor(box, { ...options, theme: 'orca' })
    w.ed.getModifiedEditor().onDidScrollChange(() => win && keepView(win))
  }
  w.ed.getOriginalEditor().updateOptions({ scrollbar: { ...options.scrollbar, vertical: 'hidden' } }) // both scroll as one
}

const OLDER = ','
const NEWER = '.'
function takeKey(e: KeyboardEvent) {
  const w = win
  if (!w || e.isComposing || e.altKey || e.metaKey || e.ctrlKey) return
  const placed = /^[\x20-\x7e]$/.test(e.key) ? e.key : { Comma: OLDER, Period: NEWER }[e.shiftKey ? '' : e.code] // with another script on, the key's place
  if (placed !== OLDER && placed !== NEWER) return
  step(w, placed === OLDER ? 1 : -1)
  e.preventDefault()
  e.stopImmediatePropagation()
}

/** The place of the commit gone to, and of how many: `10+` while there may be more. */
function placeOf(w: Win) {
  const { o: { end }, list: { answer }, want } = w
  const rows = rowsIn(w)
  const all = orderOf(w) === 'line' ? end && 'rows' in end && end.next === undefined && !end.cut && !end.older : answer && !answer.more && !answer.cut && !answer.older
  return { at: rows.findIndex((r) => r.sha === want.sha) + 1, of: `${rows.length}${all ? '' : '+'}` }
}
const short = (sha: string) => sha.slice(0, 7)
const Side = ({ name, side, other }: { name: string; side: HistorySide; other: HistorySide }) => <div>
  <b>{name}</b> <code>{side.shas.map(short).join(' + ')}</code>
  {'why' in side && side.why === 'none' ? <span>{t('history.noFile')}</span> : side.path !== other.path && <span className="where" title={side.path}>{side.path}</span>}
</div>
/** Not when the last draw threw: its slot is empty then (review-root.tsx). */
const isDrawn = () => root.hasChildNodes()
/** For main.ts too: another language, theme or font. */
export const drawTab = () => void (text !== undefined && drawSlot(root, win ? <Commit w={win} /> : <div className="hw-none">
  <p className="gh-hint" role={failure ? 'alert' : 'status'}>{failure || t('history.fileReading')}</p>
  {failure && <Btn className="btn sm" onClick={again}>{t('action.retry')}</Btn>}
</div>))
function Commit({ w }: { w: Win }) {
  const code = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => setOptions(w, code.current!))
  const { o, list, shown: { version, error } } = w
  const row = same(rowsOf(o), w.shown.row) ?? w.shown.row // its PR may come later
  const order = orderOf(w)
  const [older, newer] = [beside(w, 1), beside(w, -1)]
  const { at, of } = placeOf(w)
  const busy = (w.waits && mayRead(w, w.waits)) || w.want.sha !== row.sha
  const none = version && [version.before, version.after].flatMap((x) => ('why' in x && x.why !== 'none' ? [x.why] : []))[0]
  const failed = !older && (order === 'file' ? list.error : o.end && 'error' in o.end && o.end.error)
  // Focusable at an end too: the keyboard stays on it.
  const move = (by: 1 | -1, off: boolean, reason?: string) => {
    const name = t(by > 0 ? 'history.older' : 'history.newer')
    const key = by > 0 ? OLDER : NEWER
    return <Btn className="btn" title={off && reason ? reason : `${name} (${key})`} aria-label={name} aria-disabled={off || undefined} aria-keyshortcuts={key} data-key={by > 0 ? 'commit.older' : 'commit.newer'} onClick={() => off || step(w, by)}>
      {by > 0 && <Icon name="left" size={14} />}<span className="hw-name">{name}</span>{by < 0 && <Icon name="right" size={14} />}
    </Btn>
  }
  const known = order === 'file' ? list.answer?.older : o.end && 'older' in o.end && o.end.older
  const noList = !list.answer && list.error && t('history.noList', { name: t('history.order.file'), error: list.error })
  return <>
    <div className="hw-head">
      <h1>{version?.after.path ?? row.path}</h1>
      <div className="hw-moves">
        {move(1, !older && !mayRead(w, 1), known ? t(`history.${known}`) : undefined)}
        <span className="hw-at"><span className="spin" hidden={!busy} aria-hidden="true" />{!!at && `${at} / ${of}`}</span>
        {move(-1, !newer && !mayRead(w, -1))}
      </div>
    </div>
    <div className="hw-commit"><Own key={row.author} el={avatarEl(row.author, undefined)} /><CommitHead row={row} /></div>
    <div className="hw-order">
      <Radios className="segmented" label={t('history.order')} values={ORDERS} chosen={() => order} choose={(v) => choose(w, v)} item={(v) => ({ className: 'seg', children: t(`history.order.${v}`), ...(v === 'file' && noList ? { 'aria-describedby': 'hw-said', title: noList } : {}) })} />
      <div className="gh-hint">
        <span id="hw-said" role="status">{noList}</span>
        {!noList && version?.still && <span>{t('history.still')}</span>}
      </div>
    </div>
    {failed && <p className="gh-hint hw-failed" role="status">{t('history.failed', { error: failed })}</p>}
    <div className="hw-box">
      <div className={`hw-sides${w.file.split ? ' split' : ''}`}>{version && <>
        <Side name={t('side.base')} side={version.before} other={version.after} />
        <Side name={t('side.head')} side={version.after} other={version.before} />
      </>}</div>
      <div className="hw-area">
        <div className={`host hw-code${version && 'why' in version.before ? ' born' : ''}${version && 'why' in version.after ? ' gone' : ''}`} inert={!version || !!none} ref={code} />
        {(!version || none) && <div className="hw-none">
          <p className="gh-hint" role="status">{error ? t('history.fileFailed', { error }) : none ? t(`history.${none}`) : t('history.fileReading')}</p>
          {error && <Btn className="btn sm" onClick={() => void go(w, row)}>{t('action.retry')}</Btn>}
        </div>}
      </div>
    </div>
  </>
}
