/** @jsxImportSource ../vendor/react */
// A commit of the line history (line-history.tsx) as a diff of the whole file, in a window over the review, and on from it to the older and
// newer ones. One Monaco diff editor for as long as it is open: what it shows stays until the next one is read, compared and coloured.
import { modKey } from '../src/cursor/geometry'
import { t, text as textOf } from '../src/i18n'
import type { HistoryRow, HistorySide } from '../src/protocol'
import * as monaco from '../vendor/monaco/monaco.js'
import { useLayoutEffect, useRef } from '../vendor/react/react.js'
import { editorOptions, repaintDeleted } from './diff'
import { announce, avatarEl } from './github'
import { backToCommit, canReadOlder, CommitHead, type Open, patchOf, readOlder, repoOf, rowsOf, subjectOf } from './line-history'
import { prefersSplit } from './main'
import { whole, why } from './pending'
import { Btn, Own } from './ui'
import { drawWindow, openWindow, Window } from './window'

/** Under this the two sides are one below the other, as in the review (main.ts splitRoom). The CSS has it too. */
const SPLIT_ROOM = 720
/** As far as this a file has its colours before it shows. The rest gets them from Monaco, a moment later. */
const COLOURED = 3000

/** `lines`: the ones the history is of, as each side has them; none where that is not known. */
type Version = { before: HistorySide; after: HistorySide; lines: { old: number[]; new: number[] } }
type Read = { stop: AbortController; ended?: true; version: Promise<Version> }
type Win = {
  o: Open
  from: string
  /** The commit the person went to last, and the one on screen until that is there. */
  want: string
  shown: { row: HistoryRow; version?: Version; error?: string }
  /** Which `go` is the last one. */
  turn: object
  /** The next older commit is still being read: goes on to it then. */
  waits?: boolean
  reads: Map<string, Read>
  ed?: monaco.editor.IStandaloneDiffEditor
  opts?: string
  drop?(): void
}
let win: Win | undefined
let made = 0

export function openCommit(o: Open, row: HistoryRow) {
  const w: Win = win = { o, from: row.sha, want: row.sha, shown: { row }, turn: {}, reads: new Map() }
  openWindow({
    draw: () => <CommitWindow w={w} />, key: (e) => takeKey(w, e), outside: true,
    dropped() {
      win = undefined
      for (const read of w.reads.values()) read.stop.abort()
      w.ed?.dispose()
      w.drop?.()
    },
    back: () => backToCommit(o, w.shown.row.sha, w.from)
  })
  document.querySelector<HTMLElement>('.commit-win')?.focus()
  void go(w, row)
}

/** Its lines in the file, from the hunks: git's own are of these lines alone, GitHub's say which are surely theirs. */
async function read({ o }: Win, row: HistoryRow, signal: AbortSignal): Promise<Version> {
  const options = { signal, timeoutMs: 60_000 }
  const at = repoOf(o.source)
  const { path, hunks, on } = patchOf(o, row)?.value ?? await whole('history.patch', { ...at, path: row.path, sha: row.sha, lines: row.lines ?? [] }, options)
  const lines = row.hunks ? hunks.flatMap((x) => x.lines) : []
  const file = await whole('history.file', { ...at, sha: row.sha, path }, options)
  return { ...file, lines: { old: lines.flatMap((l) => (l.type !== 'add' && l.oldNo) || []), new: on ?? lines.flatMap((l) => (l.type !== 'del' && l.newNo) || []) } }
}
/** Once for as long as the window is open; a failure is asked again. */
function versionOf(w: Win, row: HistoryRow): Promise<Version> {
  const had = w.reads.get(row.sha)
  if (had) return had.version
  const stop = new AbortController()
  const mine: Read = { stop, version: read(w, row, stop.signal) }
  w.reads.set(row.sha, mine)
  mine.version.then(() => { mine.ended = true }, () => { if (w.reads.get(row.sha) === mine) w.reads.delete(row.sha) })
  return mine.version
}
const beside = (w: Win, step: 1 | -1): HistoryRow | undefined => {
  const rows = rowsOf(w.o)
  const at = rows.findIndex((r) => r.sha === w.want)
  return at < 0 ? undefined : rows[at + step]
}
const near = (w: Win) => [beside(w, 1), beside(w, -1)].filter((r) => !!r)

async function go(w: Win, row: HistoryRow) {
  const turn = w.turn = {}
  const late = () => win !== w || w.turn !== turn
  w.want = row.sha
  w.waits = false
  const wanted = new Set([row, ...near(w)].map((r) => r.sha))
  for (const [sha, { stop, ended }] of w.reads) if (!ended && !wanted.has(sha)) w.reads.delete(sha), stop.abort()
  drawWindow()
  let next: Win['shown']
  let put: (() => void) | undefined
  try {
    const version = await versionOf(w, row)
    if (late()) return
    if ('text' in version.before || 'text' in version.after) put = await prepare(w, version, late)
    next = { row, version }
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
  announce([subjectOf(row), at && t('history.place', { at, of })].filter(Boolean).join(', '))
  readAhead(w)
}
/** The commits beside it, and the next page of them where it is the last one. */
function readAhead(w: Win) {
  for (const row of near(w)) versionOf(w, row).catch(() => {}) // said when they go there
  if (!beside(w, 1)) readOlder(w.o)
}
/** The history has other commits now, or could not be read on (line-history.tsx). */
export function historyRead(o: Open) {
  const w = win
  if (w?.o !== o) return
  const next = w.waits && beside(w, 1)
  if (next) return void go(w, next)
  if (o.end) w.waits = false
  drawWindow()
  for (const row of near(w)) versionOf(w, row).catch(() => {})
}
function step(w: Win, by: 1 | -1) {
  const row = beside(w, by)
  if (row) return void go(w, row)
  if (by < 0 || !canReadOlder(w.o)) return
  w.waits = true
  readOlder(w.o, true)
  drawWindow()
}

/** Compares and colours both texts; what it returns shows them, at once. */
async function prepare(w: Win, { before, after, lines }: Version, late: () => boolean): Promise<(() => void) | undefined> {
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
    // The first change where the lines are not known, or are only on the side before it.
    const changes = ed.getLineChanges() ?? []
    const change = changes.find((c) => lines.old.some((n) => n >= c.originalStartLineNumber && n <= c.originalEndLineNumber)) ?? changes[0]
    const from = lines.new.length ? Math.min(...lines.new) : Math.max(1, change?.modifiedStartLineNumber ?? 1)
    const to = lines.new.length ? Math.max(...lines.new) : from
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
  if (!mod && (placed === OLDER || placed === NEWER)) step(w, placed === OLDER ? 1 : -1)
  else if (ed && mod && e.key.toLowerCase() === 'a') ed.trigger('keyboard', 'editor.action.selectAll', null)
  else if (ed && move) {
    const far = mod && { ArrowUp: 'cursorTop', ArrowDown: 'cursorBottom', ArrowLeft: e.metaKey ? 'cursorHome' : 'cursorWordLeft', ArrowRight: e.metaKey ? 'cursorEnd' : 'cursorWordEndRight', Home: 'cursorTop', End: 'cursorBottom' }[e.key]
    ed.trigger('keyboard', `${far || move}${e.shiftKey ? 'Select' : ''}`, {})
  } else return false
  e.preventDefault()
  return true
}

/** The place of the commit gone to, and of how many: `10+` while there may be more. */
function placeOf({ o, want }: Win) {
  const rows = rowsOf(o)
  const { end } = o
  const all = end && 'rows' in end && end.next === undefined && !end.cut && !end.older
  return { at: rows.findIndex((r) => r.sha === want) + 1, of: `${rows.length}${all ? '' : '+'}` }
}
const short = (sha: string) => sha.slice(0, 7)
const Side = ({ name, side, other }: { name: string; side: HistorySide; other: HistorySide }) => <div>
  <b>{name}</b> <code>{side.shas.map(short).join(' + ')}</code>
  {'why' in side && side.why === 'none' ? <span>{t('history.noFile')}</span> : side.path !== other.path && <span className="where" title={side.path}>{side.path}</span>}
</div>
function CommitWindow({ w }: { w: Win }) {
  const code = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => setOptions(w, code.current!))
  const { o, shown: { version, error } } = w
  const row = rowsOf(o).find((r) => r.sha === w.shown.row.sha) ?? w.shown.row // its PR may come later
  const [older, newer] = [beside(w, 1), beside(w, -1)]
  const { at, of } = placeOf(w)
  const busy = (w.waits && canReadOlder(o)) || w.want !== row.sha
  const none = version && [version.before, version.after].flatMap((x) => ('why' in x && x.why !== 'none' ? [x.why] : []))[0]
  const failed = !older && !!o.end && 'error' in o.end && o.end.error
  // Focusable at an end too: the keyboard stays on it.
  const move = (by: 1 | -1, off: boolean, reason?: string) => {
    const name = t(by > 0 ? 'history.older' : 'history.newer')
    const key = by > 0 ? OLDER : NEWER
    return <Btn className="btn" title={off && reason ? reason : `${name} (${key})`} aria-label={name} aria-disabled={off || undefined} aria-keyshortcuts={key} data-key={by > 0 ? 'commit.older' : 'commit.newer'} onClick={() => off || step(w, by)}>
      {by > 0 && <span aria-hidden="true">‹</span>}<span className="hw-name">{name}</span>{by < 0 && <span aria-hidden="true">›</span>}
    </Btn>
  }
  const known = o.end && 'older' in o.end && o.end.older
  return <Window id="commit" className="commit-win" title={version?.after.path ?? row.path} head={
    <div className="hw-moves">
      {move(1, !older && !canReadOlder(o), known ? t(`history.${known}`) : undefined)}
      <span className="hw-at"><span className="spin" hidden={!busy} aria-hidden="true" />{!!at && `${at} / ${of}`}</span>
      {move(-1, !newer)}
    </div>
  }>
    <div className="hw-commit"><Own key={row.author} el={avatarEl(row.author, undefined)} /><CommitHead row={row} /></div>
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
