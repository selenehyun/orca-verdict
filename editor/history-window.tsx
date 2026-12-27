/** @jsxImportSource ../vendor/react */
// A commit of the line history (line-history.tsx) as a diff of the whole file, in a window over the review, and on from it to the older and
// newer ones. One Monaco diff editor for as long as it is open: what it shows stays until the next one is read, compared and coloured.
import { modKey } from '../src/cursor/geometry'
import { stayed } from '../src/gh-model'
import type { Review } from '../src/format'
import { t, text as textOf } from '../src/i18n'
import type { HistoryCommits, HistoryPull, HistoryRow, HistorySide } from '../src/protocol'
import * as monaco from '../vendor/monaco/monaco.js'
import { useLayoutEffect, useRef } from '../vendor/react/react.js'
import { Radios } from './cursor/settings'
import { editorOptions, repaintDeleted } from './diff'
import { announce, avatarEl } from './github'
import { backToCommit, canReadOlder, CommitHead, type Open, patchOf, readOlder, repoOf, rowsOf, subjectOf } from './line-history'
import { prefersSplit, shows } from './main'
import { whole, why } from './pending'
import { Btn, Own } from './ui'
import { whereOf } from './walk'
import { drawWindow, openWindow, Window } from './window'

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
  o: Open
  order: Order
  list: List
  from: string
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
/** What the person chose last, for as long as that review is open. */
let chose: { of: Review; order: Order } | undefined

export function openCommit(o: Open, row: HistoryRow) {
  const w: Win = win = { o, order: chose && shows(chose.of) ? chose.order : 'line', list: { rows: [], n: 0 }, from: row.sha, want: row, shown: { row }, turn: {}, stop: new AbortController(), heard: new Set(), reads: new Map() }
  openWindow({
    draw: () => <CommitWindow w={w} />, key: (e) => takeKey(w, e), outside: true,
    dropped() {
      win = undefined
      w.stop.abort()
      for (const read of w.reads.values()) read.stop.abort()
      w.ed?.dispose()
      w.drop?.()
    },
    back: () => backToCommit(o, w.shown.row.sha, w.from)
  })
  document.querySelector<HTMLElement>('.commit-win')?.focus()
  void go(w, row)
}

const orderOf = (w: Win): Order => (w.list.answer || !w.list.error ? w.order : 'line')
const same = (rows: HistoryRow[], { sha }: HistoryRow) => rows.find((r) => r.sha === sha)
const rowsIn = (w: Win) => (orderOf(w) === 'line' ? rowsOf(w.o) : w.list.rows)
/** By their places in the file's order, which is git's own; else by their dates. */
function isOlder({ list: { rows } }: Win, a: HistoryRow, than: HistoryRow) {
  const [i, j] = [a, than].map((x) => rows.findIndex((r) => r.sha === x.sha)) as [number, number]
  return i < 0 || j < 0 ? Date.parse(a.date) < Date.parse(than.date) : i > j
}

/** The lines as a commit that changed them has them, from the hunks: git's own are of these lines alone, GitHub's say which are surely theirs. */
async function linesOf(o: Open, row: HistoryRow, signal: AbortSignal) {
  const { path, hunks, on } = patchOf(o, row)?.value ?? await whole('history.patch', { ...repoOf(o.source), path: row.path, sha: row.sha, lines: row.lines ?? [] }, { signal, timeoutMs: 60_000 })
  const lines = row.hunks ? hunks.flatMap((x) => x.lines) : []
  return { path, lines: { old: lines.flatMap((l) => (l.type !== 'add' && l.oldNo) || []), new: on ?? lines.flatMap((l) => (l.type !== 'del' && l.newNo) || []) } }
}
async function read(w: Win, row: HistoryRow, signal: AbortSignal): Promise<Version> {
  const { o } = w
  const options = { signal, timeoutMs: 60_000 }
  const at = repoOf(o.source)
  const file = { ...at, sha: row.sha }
  const until = Date.now() + LINE_MS
  const mine = () => same(rowsOf(o), row)
  /** The line's history, further on: not to its end where that is slow. */
  const readLine = async (enough: () => unknown) => {
    while (!enough() && (!o.end || (!('error' in o.end) && o.end.next !== undefined)) && Date.now() < until && !signal.aborted) {
      readOlder(o)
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
  const still = stayed(sent, lines, o.of.endLine - o.of.line + 1)
  // Commits of two branches: this one may come later in the line's history than an older one.
  if (!still) await readLine(mine)
  its = mine()
  return its ? ofLine(its) : { ...rest, lines, still }
}
/** Once for as long as the window is open; a failure is asked again. */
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
    const { path, ref } = whereOf(o.of.ref, o.path, o.source).where!
    list.answer = await whole('history.commits', { ...repoOf(o.source), path, ref, n, until: w.want.sha }, { signal: w.stop.signal, timeoutMs: 90_000 })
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
  drawWindow()
  let next: Win['shown']
  let put: (() => void) | undefined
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
  drawWindow()
  // What had the keyboard may be gone, or lie behind the message.
  if (document.activeElement === document.body || document.activeElement?.closest('.commit-win [inert]')) document.querySelector<HTMLElement>('.commit-win')?.focus()
  put?.()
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
  if (orderOf(w) === 'line' && !beside(w, 1)) readOlder(w.o)
}
function choose(w: Win, order: Order) {
  if (order === orderOf(w)) return
  if (!w.list.answer) w.list.error = undefined // tries again
  chose = { of: w.o.source, order }
  w.order = order
  w.waits = undefined
  dropUnwanted(w)
  drawWindow()
  if (w.shown.row.sha === w.want.sha) readAhead(w)
}
/** The history has other commits now, or could not be read on (line-history.tsx). */
export function historyRead(o: Open) {
  const w = win
  if (w?.o === o) moreRead(w)
}
function moreRead(w: Win) {
  const next = w.waits && beside(w, w.waits)
  for (const go of w.heard) w.heard.delete(go), go()
  if (next) return void go(w, next)
  if (orderOf(w) === 'line' ? w.o.end : !w.list.reading) w.waits = undefined
  drawWindow()
  for (const row of near(w)) versionOf(w, row).catch(() => {})
}
function step(w: Win, by: 1 | -1) {
  const row = beside(w, by)
  if (row) return void go(w, row)
  if (!mayRead(w, by)) return
  w.waits = by
  if (orderOf(w) === 'line') readOlder(w.o, true)
  else void readList(w, w.list.n + PAGE)
  drawWindow()
}

/** Compares and colours both texts; what it returns shows them, at once. */
async function prepare(w: Win, { before, after, lines, still }: Version, late: () => boolean): Promise<(() => void) | undefined> {
  const n = ++made
  const [original, modified] = ([['before', before], ['after', after]] as const).map(([name, side]) =>
    monaco.editor.createModel('text' in side ? side.text : '', undefined, monaco.Uri.parse(`history-${name}:/${n}/${side.path.split('/').map(encodeURIComponent).join('/')}`))) as [monaco.editor.ITextModel, monaco.editor.ITextModel]
  const view = w.ed!.createViewModel({ original, modified })
  const drop = () => [view, original, modified].forEach((x) => x.dispose())
  await Promise.all([view.waitForDiff(), ...[original, modified].map((m) => monaco.editor.colorize('', m.getLanguageId()))]) // its grammar, the first time
  if (late()) return void drop()
  for (const [model, nos] of [[original, lines.old], [modified, lines.new]] as const) {
    const to = Math.min(model.getLineCount(), Math.max(0, ...nos) + 100)
    if (to <= COLOURED) model.tokenization.forceTokenization(to)
  }
  return () => {
    const ed = w.ed!
    const [old, now] = [ed.getOriginalEditor(), ed.getModifiedEditor()]
    const inCode = !!document.activeElement?.closest('.hw-code') || document.activeElement?.matches('.commit-win')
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
    now.revealLinesInCenter(from, to, 1)
    for (const side of [old, now]) side.render(true) // in this frame, not in the next one: nothing blank between
    if (inCode) now.focus()
  }
}
const isSplit = (w: Win) => prefersSplit(w.o.path) && (document.querySelector<HTMLElement>('.hw-code')?.offsetWidth ?? 0) > SPLIT_ROOM

/** The options that differ from the review's editors: this one scrolls by itself, and nothing is folded. */
function setOptions(w: Win, box: HTMLElement) {
  const file = w.shown.version ?? { before: w.shown.row, after: w.shown.row }
  const options = {
    ...editorOptions({ path: file.after.path }),
    originalAriaLabel: `${file.before.path}, ${t('side.base')}`, modifiedAriaLabel: `${file.after.path}, ${t('side.head')}`,
    renderSideBySide: prefersSplit(w.o.path), useInlineViewWhenSpaceIsLimited: true, renderSideBySideInlineBreakpoint: SPLIT_ROOM, automaticLayout: true,
    scrollbar: { vertical: 'auto', horizontal: 'auto', useShadows: false, handleMouseWheel: true }, renderOverviewRuler: innerWidth > 520, glyphMargin: false,
    renderGutterMenu: false, // it reads its keys once more after the window has closed, and throws
    hideUnchangedRegions: { enabled: false }, ignoreTrimWhitespace: false
  } satisfies monaco.editor.IDiffEditorOptions
  const { overflowWidgetsDomNode: _, ...said } = options
  const opts = JSON.stringify(said)
  if (w.opts === opts) return
  w.opts = opts
  if (w.ed) w.ed.updateOptions(options)
  else w.ed = monaco.editor.createDiffEditor(box, { ...options, theme: 'orca' })
  w.ed.getOriginalEditor().updateOptions({ scrollbar: { ...options.scrollbar, vertical: 'hidden' } }) // both scroll as one
}

/** Plain keys: Alt with the arrows is the browser's and Orca's. */
const OLDER = ','
const NEWER = '.'
const MOVES: Record<string, string> = { ArrowUp: 'cursorUp', ArrowDown: 'cursorDown', ArrowLeft: 'cursorLeft', ArrowRight: 'cursorRight', PageUp: 'cursorPageUp', PageDown: 'cursorPageDown', Home: 'cursorHome', End: 'cursorEnd' }
/** The window hears every key first and no other handler does (window.tsx), Monaco neither: the keys that read code are passed on here. */
function takeKey(w: Win, e: KeyboardEvent): boolean {
  if (e.isComposing || e.altKey) return false
  const mod = modKey(e)
  const placed = /^[\x20-\x7e]$/.test(e.key) ? e.key : { Comma: OLDER, Period: NEWER }[e.shiftKey ? '' : e.code] // with another script on, the key's place
  const ed = [w.ed?.getOriginalEditor(), w.ed?.getModifiedEditor()].find((x) => x?.hasTextFocus())
  const move = MOVES[e.key]
  if ((e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') && document.activeElement?.closest('.hw-order')) {
    choose(w, e.key === 'Home' || (e.key !== 'End' && orderOf(w) === 'file') ? 'line' : 'file')
    document.querySelector<HTMLElement>('.hw-order [aria-checked="true"]')?.focus()
  } else if (!mod && (placed === OLDER || placed === NEWER)) step(w, placed === OLDER ? 1 : -1)
  else if (ed && mod && e.key.toLowerCase() === 'a') ed.trigger('keyboard', 'editor.action.selectAll', null)
  else if (ed && move) {
    const far = mod && { ArrowUp: 'cursorTop', ArrowDown: 'cursorBottom', ArrowLeft: e.metaKey ? 'cursorHome' : 'cursorWordLeft', ArrowRight: e.metaKey ? 'cursorEnd' : 'cursorWordEndRight', Home: 'cursorTop', End: 'cursorBottom' }[e.key]
    ed.trigger('keyboard', `${far || move}${e.shiftKey ? 'Select' : ''}`, {})
  } else return false
  e.preventDefault()
  return true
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
function CommitWindow({ w }: { w: Win }) {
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
      {by > 0 && <span aria-hidden="true">‹</span>}<span className="hw-name">{name}</span>{by < 0 && <span aria-hidden="true">›</span>}
    </Btn>
  }
  const known = order === 'file' ? list.answer?.older : o.end && 'older' in o.end && o.end.older
  const noList = !list.answer && list.error && t('history.noList', { name: t('history.order.file'), error: list.error })
  return <Window id="commit" className="commit-win" title={version?.after.path ?? row.path} head={
    <div className="hw-moves">
      {move(1, !older && !mayRead(w, 1), known ? t(`history.${known}`) : undefined)}
      <span className="hw-at"><span className="spin" hidden={!busy} aria-hidden="true" />{!!at && `${at} / ${of}`}</span>
      {move(-1, !newer && !mayRead(w, -1))}
    </div>
  }>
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
      <div className={`hw-sides${prefersSplit(o.path) ? ' split' : ''}`}>{version && <>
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
  </Window>
}
