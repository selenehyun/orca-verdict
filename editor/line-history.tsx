/** @jsxImportSource ../vendor/react */
// The history of the selected lines, under them as the usages are (symbols.ts): one timeline, each commit with its diff of these lines
// and its PR's review comments on them. src/line-history.ts reads them. One is open at a time, in an element that stays over redraws,
// as high from the start as it will be: what arrives moves no code.
import type { Hunk, Review, ReviewFile } from '../src/format'
import { agoTime, anchorLine, around, changeBlocks, changedWords, type GhThread, historyLines, type LineAnchor, oldAnchor, threadOn } from '../src/gh-model'
import { t, text as textOf } from '../src/i18n'
import { selectionHead } from '../src/cursor/interact'
import type { CommitTab, HistoryAnswer, HistoryRow } from '../src/protocol'
import { sameReview } from '../src/merge'
import { stillness } from '../src/diff-model'
import { memo, useEffect, useMemo, useState } from '../vendor/react/react.js'
import { h, newId, onRowColours, type RowColours, rowRuns, showOpened } from './diff'
import { shownFile } from './forms'
import { openedFile } from './gaps'
import { announce, copyText, fullTime } from './github'
import { ExtIcon } from './header'
import { FoldArrow, Icon } from './icons'
import { codeViews, keepHistory, readingPlace, prefersSplit, render, review } from './main'
import { onFrame, tab, whole, why } from './pending'
import { commentCard } from './thread'
import { apartByKey, drawSlot, dropSlot } from './review-root'
import { Btn, Own, type ReactElement, type ReactNode } from './ui'
import { whereOf } from './walk'

/** Its key among the cards of a line. */
export const HISTORY = 'line-history'
/** Read once for as long as the history is open; a failure stays until it is asked again. */
type Read<T> = { value?: T; error?: string }
/** A commit's diff of the lines, the name its file had, and, where the diff has other lines too, which of its new ones they are. */
type Patch = { hunks: Hunk[]; path: string; on?: number[] }
/** The commits of some lines, as far as they are read: for the box, and for a commit's tab (commit-tab.tsx). */
export type Lines = {
  id: string
  /** What the worker is asked for. */
  ask: CommitTab['lines']
  /** From answers that ended, in order, and where the next one goes on: a failed one is asked again. */
  placed: HistoryRow[]
  /** Known, with others between them and the placed ones that may still come. */
  loose: HistoryRow[]
  next?: number
  end?: HistoryAnswer | { error: string }
  stop: AbortController
}
/** Where the box was left for a commit's tab: it opens again there. `y`: the commit's place in the box. */
export type LeftHistory = { path: string; anchor: LineAnchor; head: string; sha: string; y: number }
type Open = Lines & {
  path: string
  anchor: LineAnchor
  /** The lines it is of. `head`: new ones, so only this change's own commits. */
  of: ReturnType<typeof historyLines>
  source: Review
  head: string
  /** The shas of the commits in view: only what they need is read. */
  seen: Set<string>
  view: IntersectionObserver
  /** The commits whose diff is drawn: those near what is in view. A long history of long hunks is a second of work. */
  drawn: Set<string>
  near: IntersectionObserver
  /** And of those whose comments are open. */
  said: Set<string>
  patches: Map<string, Read<Patch>>
  threads: Map<string, Read<GhThread[]>>
  /** The commit whose tab is on its way, or could not be opened. */
  tab?: { sha: string; error?: string }
  /** It was a timeline when it was left: as high from the start. */
  listed?: boolean
  el: HTMLElement
  /** Puts the keyboard back on the lines. */
  back(): void
}
let open: Open | undefined
/** Not on the page yet: new lines, whose box is one sentence or a timeline, wait for the answer. */
let waiting = false

/** The review names a place its history can be read from. */
export const hasHistory = (path: string) => !!review && !!whereOf('base', path, review).where
export const historySig = (path: string) => (placed()?.path === path ? open!.id : undefined)
const placed = () => waiting ? undefined : open
/** The selected lines belong to one review and head, even while layout detaches their box. */
export function followHistory(next: Review) {
  if (!open) return
  const { path, head, source, stop } = open
  if (sameReview(source, next) && selectionHead(next) === head) {
    const file = next.files.find((f) => f.path === path)
    if (file && (file.hunks?.length || (file.note !== 'binary' && file.note !== 'renamed'))) return
    keepHistory()
  }
  open = undefined
  waiting = false
  stop.abort()
}

export function openHistory(path: string, anchor: LineAnchor, back: () => void, left?: LeftHistory) {
  const source = review
  const file = source?.files.find((f) => f.path === path)
  if (!source || !file || !hasHistory(path)) return
  open?.stop.abort()
  if (!left) keepHistory()
  const of = historyLines(openedFile(file), anchor.side, anchor.startLine ?? anchor.line, anchor.line)
  const el = h('div', { class: 'line-history', role: 'group', 'aria-label': t('history.title') })
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.isComposing) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) closeHistory()
  })
  const view = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) o.seen[isIntersecting ? 'add' : 'delete']((target as HTMLElement).dataset.sha!)
    readSeen(o)
  })
  const near = new IntersectionObserver((entries) => {
    const from = o.drawn.size
    for (const { target, isIntersecting } of entries) if (isIntersecting) o.drawn.add((target as HTMLElement).dataset.sha!)
    if (o.drawn.size > from && open === o) draw()
  }, { scrollMargin: '600px' } as IntersectionObserverInit)
  const { path: name, ref } = whereOf(of.ref, path, source).where!
  const since = of.ref === 'head' ? whereOf('base', path, source).where?.ref : undefined
  const ask = { path: name, line: of.line, endLine: of.endLine, ref, ...(since ? { since } : {}), ...repoOf(source) }
  const o: Open = open = { id: newId(), path, anchor, of, ask, source, head: selectionHead(source), listed: !!left, placed: [], loose: [], seen: new Set(), view, drawn: new Set(), near, said: new Set(), patches: new Map(), threads: new Map(), stop: new AbortController(), el, back }
  // What they still had to say would keep the next box from reading.
  o.stop.signal.onabort = () => {
    view.disconnect()
    near.disconnect()
    if (!el.isConnected) return dropSlot(el)
    // The old zone stays visible if a held press or composition defers the next draw.
    const removed = new MutationObserver(() => {
      if (el.isConnected) return
      removed.disconnect()
      dropSlot(el)
    })
    removed.observe(document.body, { childList: true, subtree: true })
  }
  waiting = of.ref === 'head' && !left
  if (left) return void comeBack(o, left)
  const request = readingPlace()
  o.stop.signal.addEventListener('abort', request.done, { once: true })
  const slow = waiting && setTimeout(() => {
    if (open !== o) return
    document.documentElement.classList.add('symbols-busy')
    announce(t('history.reading'))
  }, 150)
  if (!waiting) show(o, request)
  void read(o).then(() => {
    if (slow) clearTimeout(slow), document.documentElement.classList.remove('symbols-busy')
    if (open !== o || !waiting) return
    waiting = false
    // They went on to something else, such as a comment: it keeps the keyboard and its place.
    if (request.here()) return show(o, request)
    draw()
    render()
    announce(noteOf(o))
  })
}
function show(o: Open, request: ReturnType<typeof readingPlace>) {
  draw()
  render()
  showOpened(() => open === o ? commitsOf(o)[0] ?? o.el.querySelector<HTMLElement>('[role="feed"]') ?? o.el.querySelector('button') : undefined,
    0, (field) => field.focus({ preventScroll: true }), request)
}
/** The box as it was left for a commit's tab, before the review is drawn again (main.ts). False: these lines are another version's, or not on the page. */
export function reopenHistory(left: LeftHistory): boolean {
  if (!review || selectionHead(review) !== left.head) return false
  const { path, anchor: { side, line, startLine = line } } = left
  const file = review.files.find((f) => f.path === path)
  // Skipped lines that were opened (gaps.ts) are closed again: the box would have no place, and ask about other lines.
  if (file?.hunks && ![startLine, line].every((n) => anchorLine(file, side, n))) return false
  openHistory(path, left.anchor, () => {
    const view = codeViews().find((x) => x.path === path && x.side === (side === 'LEFT' ? 'old' : 'new'))
    const at = view?.toModel(line)
    if (at) view!.editor.setPosition({ lineNumber: at, column: 1 }), view!.editor.focus()
  }, left)
  return true
}
async function comeBack(o: Open, { sha, y }: LeftHistory) {
  draw()
  const known = () => rowsOf(o).some((r) => r.sha === sha)
  do await read(o, false)
  while (open === o && !known() && o.end && 'next' in o.end && o.end.next !== undefined)
  // The box comes on the page with its file's editor, which takes it off once more as it settles: that puts its scroll to 0. Until the person acts.
  let mine = true
  for (const type of ['wheel', 'pointerdown', 'keydown']) addEventListener(type, () => { mine = false }, { capture: true, once: true, passive: true })
  const still = stillness(300, 2000)
  for (let i = 0, focused = false; i < 600 && mine && open === o; i++) {
    const el = commitsOf(o).find((x) => x.dataset.sha === sha)
    if (!el) return
    if (el.offsetHeight) {
      const body = el.parentElement!
      const was = body.scrollTop
      body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - y
      // Not when they went on to something else.
      if (!focused && (document.activeElement === document.body || o.el.contains(document.activeElement))) el.focus({ preventScroll: true })
      focused = true
      if (still(`${was} ${body.scrollTop} ${body.scrollHeight}`, performance.now())) return
    }
    await new Promise((go) => requestAnimationFrame(go))
  }
}
export function closeHistory(): boolean {
  if (!open) return false
  keepHistory()
  const { back, stop } = open
  const seen = !waiting
  stop.abort()
  open = undefined
  waiting = false
  if (seen) render()
  back()
  return true
}

/** A commit's whole file, in a tab. Orca drops the review's frame for it: where the box is goes first. */
async function openCommit(o: Open, row: HistoryRow, el: HTMLElement) {
  if (o.tab && !o.tab.error) return
  const { sha, path, author, date, subject } = row
  const mine = o.tab = { sha } as NonNullable<Open['tab']>
  const read = patchOf(o, row)?.value?.path
  keepHistory({ path: o.path, anchor: o.anchor, head: o.head, sha, y: Math.round(el.getBoundingClientRect().top - el.parentElement!.getBoundingClientRect().top) })
  draw()
  try {
    await tab('history.open', { lines: o.ask, row: { sha, path, author, date, subject }, split: prefersSplit(o.path), ...(read ? { read } : {}) }, { timeoutMs: 30_000 })
    delete o.tab
  } catch (e) {
    mine.error = textOf(why(e))
  }
  if (open === o) draw()
}

export const repoOf = ({ github }: Review) => (github ? { github: { owner: github.owner, repo: github.repo } } : {})
/** The first commits, or those after the ones known. */
export async function readLines(o: Lines) {
  const { next: skip } = o
  delete o.end
  const end = await whole('history.find', { id: o.id, ...o.ask, ...(skip ? { skip } : {}) }, { signal: o.stop.signal, timeoutMs: 90_000 })
    .catch((e: unknown) => ({ error: textOf(why(e)) }))
  o.end = end
  if ('error' in end) return
  o.placed = [...o.placed, ...end.rows]
  const last = end.last ?? []
  o.loose = [...o.loose.filter((r) => skip && !last.some((x) => x.sha === r.sha)), ...last]
  if (end.next === undefined) delete o.next
  else o.next = end.next
}
/** `asked`: by the person, at the end of the timeline. */
async function read(o: Open, asked = true) {
  const was = o.end
  delete o.end
  if (was && asked) {
    draw()
    // The button that asked is gone while it reads.
    ;(commitsOf(o).at(-1) ?? o.el.querySelector<HTMLElement>('[role="feed"]'))?.focus({ preventScroll: true })
  }
  const { repo } = o.source
  // Lines no commit has yet are new, and that is all there is to say.
  if (o.of.ref === 'head' && repo && !repo.headSha && !o.source.github) return void (o.end = { rows: [] })
  await readLines(o)
  if (open === o) draw()
}
/** Commits found so far; their PRs come with the answer. */
function receive({ id, rows }: { id: string; rows: HistoryRow[] }) {
  if (open?.id !== id || open.end) return
  open.loose = rows
  draw()
}

/** Asks once, and draws when it is there. */
function ask<T>(o: Open, into: Map<string, Read<T>>, key: string, get: () => Promise<T>) {
  if (into.has(key)) return
  const read: Read<T> = {}
  into.set(key, read)
  void get().then((value) => { read.value = value }, (e: unknown) => { read.error = textOf(why(e)) }).then(() => open === o && draw())
}
let resting: ReturnType<typeof setTimeout> | undefined
/** What the commits in view still need. Not while they pass by. */
function readSeen(o: Open) {
  clearTimeout(resting)
  const at = repoOf(o.source)
  const options = { signal: o.stop.signal, timeoutMs: 60_000 }
  resting = setTimeout(() => {
    if (open === o) for (const row of rowsOf(o).filter((r) => o.seen.has(r.sha))) {
      if (!row.hunks) ask(o, o.patches, row.sha, () => whole('history.patch', { ...at, path: row.path, sha: row.sha, lines: row.lines ?? [] }, options))
      const path = patchOf(o, row)?.value?.path
      if (row.pull && path) ask(o, o.threads, threadsKey(row, path), () => whole('history.threads', { ...at, path, number: row.pull!.number }, options).then((x) => x.threads))
    }
  }, 200)
}
const patchOf = (o: Open, { sha, hunks, path }: HistoryRow): Read<Patch> | undefined => (hunks ? { value: { hunks, path } } : o.patches.get(sha))
/** The threads are on the file as the PR named it. */
const threadsKey = ({ pull }: HistoryRow, path: string) => `${pull?.number} ${path}`

export const rowsOf = ({ placed, loose }: Lines) => [...placed, ...loose.filter((r) => !placed.some((x) => x.sha === r.sha))]

const commitsOf = (o: Open) => [...o.el.querySelectorAll<HTMLElement>('.lh-commit')]
function draw() {
  const o = open
  if (!o) return
  // Those that are surely in view, now; the rest as they come near.
  let room = 60
  for (const { sha, hunks = [] } of rowsOf(o)) {
    if (room <= 0) break
    o.drawn.add(sha)
    room -= hunks.reduce((n, x) => n + x.lines.length, 4)
  }
  // What arrives for one commit moves none that the person looks at: the one the keys are on while it is in view, or the pointer, else the first in view.
  const body = o.el.querySelector('.lh-body')
  const { top: from = 0, bottom: to = 0 } = body?.getBoundingClientRect() ?? {}
  const inView = commitsOf(o).filter((el) => el.getBoundingClientRect().bottom > from && el.getBoundingClientRect().top < to)
  const looked = inView.find((el) => el.matches(':focus-visible, :has(:focus-visible)')) ?? inView.find((el) => el.matches(':hover')) ?? inView[0]
  const top = looked?.getBoundingClientRect().top
  drawSlot(o.el, <History o={o} />)
  if (looked?.isConnected) body!.scrollTop += looked.getBoundingClientRect().top - top!
  const commits = commitsOf(o)
  for (const el of commits) o.view.observe(el), o.near.observe(el)
  // Waited on before there were any.
  if (document.activeElement?.matches('.lh-body')) commits[0]?.focus({ preventScroll: true })
  readSeen(o)
}

function noteOf(o: Open): string {
  const { end, of, source } = o
  const rows = rowsOf(o)
  if (!end) return t('history.reading')
  if ('error' in end) return t('history.failed', { error: end.error })
  const pr = source.github ? 'yes' : 'no'
  // One commit of its own is the diff they are looking at.
  const said = of.ref === 'head' ? t(rows.length > 1 ? 'history.own' : 'history.new', { pr }) : rows.length || end.older || end.cut || end.next !== undefined ? '' : t('history.none')
  return [said, end.cut && t('history.cut'), end.older && of.ref === 'base' && t(`history.${end.older}`)].filter(Boolean).join(' ')
}
function History({ o }: { o: Open }) {
  const { end, of } = o
  const rows = rowsOf(o)
  const listed = of.ref === 'base' || rows.length > 1 || (!!o.listed && !end)
  const note = noteOf(o)
  const failed = end && 'error' in end
  const lines = `${of.line}${of.endLine > of.line ? `–${of.endLine}` : ''}`
  o.el.classList.toggle('lh-only-note', !listed)
  return <>
    <div className="lh-head">
      <b>{t('history.title')}</b>
      <span className="where">{`${o.path.slice(o.path.lastIndexOf('/') + 1)}:${lines} · ${t(of.ref === 'base' ? 'side.base' : 'side.head')}`}</span>
      {listed && end && !!rows.length && <span className="lh-count">{t('history.count', { n: rows.length })}</span>}
      <span className="spacer" />
      <Btn className="icon-btn" title={t('action.close')} aria-label={t('action.close')} onClick={() => closeHistory()}><Icon name="close" /></Btn>
    </div>
    {listed && <div className="lh-body" role="feed" tabIndex={rows.length ? -1 : 0} aria-label={t('history.title')} aria-busy={!end} onKeyDown={(e) => {
      const commits = commitsOf(o)
      const at = commits.findIndex((el) => el.contains(document.activeElement))
      const to = { ArrowDown: at < 0 ? commits.length - 1 : at + 1, ArrowUp: at < 0 ? commits.length - 1 : at - 1, Home: 0, End: commits.length - 1 }[e.key]
      if (to === undefined || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      e.preventDefault()
      const next = commits[Math.max(0, Math.min(to, commits.length - 1))]
      if (!next) return
      next.focus({ preventScroll: true })
      e.currentTarget.scrollTop = next.offsetTop
    }}>
      {apartByKey(rows.map((r, i) => <Commit key={r.sha} o={o} row={r} at={i + 1} of={end && !failed && end.next === undefined ? rows.length : -1} />))}
      {end && !failed && end.next !== undefined && <Btn className="btn sm lh-more" onClick={() => void read(o)}>{t('history.more')}</Btn>}
    </div>}
    <div className="peek-note" hidden={!note}>
      <span role="status">{note}</span>
      {failed && <Btn className="btn sm" onClick={() => void read(o)}>{t('action.retry')}</Btn>}
    </div>
  </>
}
/** One commit: what it was, its diff of these lines, and what was said of them. */
function Commit({ o, row, at, of }: { o: Open; row: HistoryRow; /** Its place, of how many: -1 while there may be more. */ at: number; of: number }) {
  const { pull, sha } = row
  const patch = patchOf(o, row)
  const { hunks, path = row.path, on } = patch?.value ?? {}
  const read = o.threads.get(threadsKey(row, path))
  const threads = (hunks && read?.value?.filter((x) => threadOn(x, hunks, on))) ?? []
  const count = (of: GhThread[] = []) => of.reduce((n, x) => n + x.comments.length, 0)
  const others = count(read?.value) - count(threads)
  const retry = (from: Map<string, unknown>, key: string) => <Btn className="link inline" onClick={(e) => { e.currentTarget.closest('article')!.focus({ preventScroll: true }); from.delete(key); draw() }}>{t('action.retry')}</Btn>
  const isOpen = o.said.has(sha)
  const opening = o.tab?.sha === sha ? o.tab : undefined
  return <article className="lh-commit" data-sha={sha} tabIndex={0} aria-labelledby={`lh-${sha}`} aria-describedby={`lh-by-${sha} lh-pr-${sha}`} aria-posinset={at} aria-setsize={of} aria-keyshortcuts="Enter" onDoubleClick={(e) => {
    // On code it takes a word, on a control or a comment it is theirs.
    if (!(e.target as Element).closest('button, a, .lh-diff, .lh-thread')) void openCommit(o, row, e.currentTarget)
  }} onKeyDown={(e) => {
    if (e.key !== 'Enter' || e.target !== e.currentTarget || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    e.preventDefault()
    void openCommit(o, row, e.currentTarget)
  }}>
    <HistoryAuthor author={row.author} />
    <CommitHead row={row} id={sha}><Btn className="btn sm lh-file" title={t('history.fileTab')} aria-busy={opening && !opening.error} onClick={(e) => void openCommit(o, row, e.currentTarget.closest('article')!)}>{t('history.file')}</Btn></CommitHead>
    <div className="gh lh-of">
      {/* Always there: React cannot put one before the diff, which is not its own. */}
      <p className="gh-hint" role="alert" hidden={!opening?.error}>{opening?.error && t('history.openFailed', { error: opening.error, button: t('history.file') })}</p>
      {hunks?.length ? <LinesDiff hunks={hunks} path={path} drawn={o.drawn.has(sha)} signal={o.stop.signal} /> : <p className="gh-hint">{patch?.error ? <>{t('history.diffFailed', { error: patch.error })} {retry(o.patches, sha)}</> : t(hunks ? 'history.noDiff' : 'history.diffReading')}</p>}
      {/* As high while they are read, and with none. */}
      <div className="lh-comments">
        {!!threads.length && <Btn className="btn sm" aria-expanded={isOpen} onClick={() => { o.said[isOpen ? 'delete' : 'add'](sha); draw() }}><FoldArrow />{t('history.said', { n: count(threads) })}</Btn>}
        {read?.error && <span className="gh-hint">{t('history.commentsFailed', { error: read.error })} {retry(o.threads, threadsKey(row, path))}</span>}
        {!!others && <span className="gh-hint">{t('history.otherComments', { n: others })}</span>}
      </div>
      {isOpen && threads.map((x) => <div key={x.id} className="lh-thread">{x.comments.map((c) => commentCard(c, true, { twice: true }))}</div>)}
    </div>
  </article>
}
export function HistoryAuthor({ author }: { author: string }) {
  const name = author ?? t('gh.ghost')
  return <span className="gh-avatar" role="img" aria-label={name}>{name.slice(0, 1).toUpperCase()}</span>
}
/** What a commit was. `id`: ends the ids of its parts. */
export const CommitHead = ({ row, id, children }: { row: HistoryRow; id?: string; children?: ReactNode }) => {
  const { sha, author, date, pull } = row
  const named = (part: string) => id && `lh-${part}${id}`
  return <div className="lh-what">
    <b id={named('')}>{subjectOf(row)}</b>
    <span className="lh-meta"><span id={named('by-')}>{author} · <time dateTime={date} title={fullTime(date)}>{agoTime(date)}</time></span> · <Btn className="lh-hash" title={t('history.copyHash')} aria-label={`${t('history.copyHash')}: ${sha.slice(0, 7)}`} onClick={() => copyText(sha)}>{sha.slice(0, 7)}</Btn></span>
    {children}
    <PullChip pull={pull} id={named('pr-')} />
  </div>
}
export const PullChip = ({ pull, id }: Pick<HistoryRow, 'pull'> & { id?: string }) => pull && <Btn id={id} className="gh-badge" title={`${t('history.openPr', { n: pull.number })}: ${pull.title}`} aria-label={`${t('history.openPr', { n: pull.number })}: ${pull.title}`} onClick={() => void orca.shell?.openExternal(pull.url).catch(() => null)}>#{pull.number} <ExtIcon /></Btn>
/** Without the PR's number GitHub puts at its end: the chip says it. */
export const subjectOf = ({ subject, pull }: HistoryRow) => (pull ? subject.replace(` (#${pull.number})`, '') : subject)

/** What a commit changed, with three lines around. Monaco supplies colours, while React keeps the text and marks. */
export const LinesDiff = memo(({ hunks, path, drawn, signal }: { hunks: Hunk[]; path: string; drawn: boolean; signal?: AbortSignal }) => {
  const changed = new Set(hunks.flatMap((x) => x.lines).filter((l) => l.type !== 'ctx'))
  const shown = around(hunks, changed, 3)
  // As high as it will be: the browser cuts each row's height to 1/64 px.
  return <div className="lh-diff">{shown.map(({ lines }, i) => drawn
    ? <HistoryRows key={i} lines={lines} path={path} signal={signal} />
    : <div key={i} className="rows" style={{ height: `calc(${lines.length} * round(down, 1lh, .015625px))` }} />)}</div>
})

export function HistoryRows({ lines, path, signal }: { lines: Hunk['lines']; path: string; signal?: AbortSignal }) {
  const [painted, setPainted] = useState<{ lines: Hunk['lines']; path: string; colours: RowColours }>()
  const colours = painted?.lines === lines && painted.path === path ? painted.colours : []
  useEffect(() => {
    if (signal?.aborted) return
    let last = 0
    const draw = () => {
      const id = ++last
      void rowRuns(lines, path, (colours) => {
        if (last !== id) return false
        setPainted((was) => last !== id ? was : ({
          lines, path,
          colours: Object.assign(was?.lines === lines && was.path === path ? [...was.colours] : [], colours)
        }))
        return true
      })
    }
    const off = onRowColours(draw)
    const stop = () => { last++; off() }
    signal?.addEventListener('abort', stop, { once: true })
    draw()
    return () => { signal?.removeEventListener('abort', stop); stop() }
  }, [lines, path, signal])
  // As many out as in: line for line.
  const marks = useMemo(() => new Map(changeBlocks(lines).flatMap(({ dels, adds }) => dels.length === adds.length ? dels.map((l, i) => ({ dels: [l], adds: [adds[i]!] })) : [{ dels, adds }]).flatMap(({ dels, adds }) => {
    const words = changedWords(dels.map((l) => l.text).join('\n'), adds.map((l) => l.text).join('\n'))
    return [dels, adds].flatMap((of, side) => {
      let at = 0
      return of.map((l) => {
        const [from, to] = [at, at += l.text.length + 1]
        return [l, words[side]!.filter(([a, b]) => a < to && b > from).map(([a, b]) => [Math.max(0, a - from), Math.min(l.text.length, b - from)] as const)] as const
      })
    })
  })), [lines])
  return <div className="rows">{lines.map((l, i) => {
    const runs = colours[i]
    let run = 0, end = runs?.[0]?.n ?? 0
    const words = (from: number, to: number): ReactNode => {
      if (!runs) return l.text.slice(from, to)
      const parts: ReactNode[] = []
      while (from < to) {
        while (end <= from) end += runs[++run]!.n
        const stop = Math.min(end, to)
        const text = l.text.slice(from, stop)
        parts.push(runs[run]!.of ? <span key={from} className={runs[run]!.of}>{text}</span> : text)
        from = stop
      }
      return parts
    }
    let at = 0
    const marked = (marks.get(l) ?? []).flatMap(([from, to], key) => [words(at, from), <mark key={key}>{words(from, at = to)}</mark>])
    return <div className={`row ${l.type}`} key={i}><span className="no">{l.newNo ?? l.oldNo ?? ''}</span><span className="sign">{l.type === 'add' ? '+' : l.type === 'del' ? '−' : ' '}</span><code className="code">{marked}{words(at, l.text.length)}</code></div>
  })}</div>
}

/** Under its last line, as a comment being written there. */
export function historyZone(file: ReviewFile): { afterLine: number; oldLine?: number; own: true; node: ReactElement }[] {
  const o = placed()
  if (o?.path !== file.path) return []
  const { side, line } = o.anchor
  const afterLine = anchorLine(shownFile(file), side, line)
  const oldLine = oldAnchor(shownFile(file), side, line)
  return afterLine ? [{ afterLine, ...(oldLine ? { oldLine } : {}), own: true, node: <Own key={HISTORY} el={o.el} /> }] : []
}
/** An element put in another place loses its scroll: gives it back once it is laid out. */
export function keepHistoryScroll() {
  const at = [...(open?.el.querySelectorAll('.lh-body, .lh-diff') ?? [])].map((el) => [el, el.scrollTop, el.scrollLeft] as const)
  return () => { for (const [el, top, left] of at) el.scrollTo(left, top) }
}
export const wireHistory = () => void onFrame('history.live', receive)
